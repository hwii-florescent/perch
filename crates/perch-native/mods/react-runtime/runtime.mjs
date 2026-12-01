function Bc(n, a) {
  for (var r = 0; r < a.length; r++) {
    const i = a[r];
    if (typeof i != "string" && !Array.isArray(i)) {
      for (const s in i)
        if (s !== "default" && !(s in n)) {
          const c = Object.getOwnPropertyDescriptor(i, s);
          c && Object.defineProperty(n, s, c.get ? c : {
            enumerable: !0,
            get: () => i[s]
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
const ab = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active", "disabled", "enabled", "checked"]), lb = /* @__PURE__ */ new Set(["not", "is", "where", "has", "nth-child"]), rb = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "root", ...ab]);
function sc(n) {
  return n.replace(/\\(?:([0-9a-fA-F]{1,6})\s?|([\s\S]))/g, (a, r, i) => r ? String.fromCodePoint(parseInt(r, 16)) : i);
}
function tr(n, a) {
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
  return [sc(n.slice(a, r)), r];
}
function ib(n, a) {
  let r = 1;
  for (let i = a; i < n.length; i++) {
    const s = n[i];
    if (s === "\\") {
      i++;
      continue;
    }
    if (s === '"' || s === "'") {
      if (i = n.indexOf(s, i + 1), i < 0) break;
      continue;
    }
    if (s === "(") r++;
    else if (s === ")" && --r === 0) return i;
  }
  throw new he(`unbalanced parenthesis in ${JSON.stringify(n)}`);
}
function Hc(n) {
  const a = [];
  let r = 0, i = 0;
  for (let s = 0; s < n.length; s++) {
    const c = n[s];
    if (c === "\\") {
      s++;
      continue;
    }
    if (c === '"' || c === "'") {
      if (s = n.indexOf(c, s + 1), s < 0) break;
      continue;
    }
    c === "(" || c === "[" ? r++ : c === ")" || c === "]" ? r-- : c === "," && r === 0 && (a.push(n.slice(i, s).trim()), i = s + 1);
  }
  return a.push(n.slice(i).trim()), a.filter(Boolean);
}
function sb(n, a) {
  const r = { tag: null, id: null, classes: [], attrs: [], pseudos: [], pseudoElement: null };
  let i = !1;
  for (; a < n.length; ) {
    const s = n[a];
    if (s === "*") {
      r.tag = "*", a++, i = !0;
      continue;
    }
    if (s === ".") {
      const [c, f] = tr(n, a + 1);
      r.classes.push(c), a = f, i = !0;
      continue;
    }
    if (s === "#") {
      const [c, f] = tr(n, a + 1);
      r.id = c, a = f, i = !0;
      continue;
    }
    if (s === "[") {
      const c = n.indexOf("]", a);
      if (c < 0) throw new he(`unclosed [ in ${JSON.stringify(n)}`);
      const f = n.slice(a + 1, c).trim(), d = /^([^\s~^$*|=]+)\s*(?:([~^$*|]?=)\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^\s"'\]]+)))?\s*(i)?$/.exec(f);
      if (!d) throw new he(`cannot read the attribute selector [${f}]`);
      const p = d[3] ?? d[4] ?? d[5];
      r.attrs.push({ name: sc(d[1]).toLowerCase(), op: d[2] ?? null, value: p === void 0 ? null : sc(p) }), a = c + 1, i = !0;
      continue;
    }
    if (s === ":") {
      if (n[a + 1] === ":") {
        const [p, b] = tr(n, a + 2), v = p.toLowerCase();
        if (v !== "before" && v !== "after") throw new he(`::${v} is not supported`);
        if (r.pseudoElement = v, a = b, i = !0, a < n.length && !/[\s>]/.test(n[a])) throw new he(`nothing may follow ::${v} in ${JSON.stringify(n)}`);
        break;
      }
      const [c, f] = tr(n, a + 1);
      a = f;
      const d = c.toLowerCase();
      if ((d === "before" || d === "after") && n[a] !== "(") {
        if (r.pseudoElement = d, i = !0, a < n.length && !/[\s>]/.test(n[a])) throw new he(`nothing may follow :${d} in ${JSON.stringify(n)}`);
        break;
      }
      if (n[a] === "(") {
        if (!lb.has(d)) throw new he(`:${d}() is not supported`);
        const p = ib(n, a + 1), b = n.slice(a + 1, p).trim();
        if (a = p + 1, d === "nth-child") {
          if (!/^\d+$/.test(b)) throw new he(`:nth-child(${b}) is not supported (only a number)`);
          r.pseudos.push({ name: d, n: Number(b) });
        } else {
          const v = Hc(b).map(Uc);
          if (d === "has" && v.some((g) => g.length !== 1)) throw new he(`:has(${b}) is not supported (only a compound selector)`);
          r.pseudos.push({ name: d, list: v });
        }
      } else {
        if (!rb.has(d)) throw new he(`:${d} is not supported`);
        r.pseudos.push({ name: d });
      }
      i = !0;
      continue;
    }
    if (/[A-Za-z_\-\\]/.test(s) && !i) {
      const [c, f] = tr(n, a);
      r.tag = c.toLowerCase(), a = f, i = !0;
      continue;
    }
    break;
  }
  if (!i) throw new he(`empty compound selector at ${a} in ${JSON.stringify(n)}`);
  return [r, a];
}
function Uc(n) {
  const a = [];
  let r = 0, i = null;
  for (n = n.trim(); r < n.length; ) {
    const [s, c] = sb(n, r);
    if (a.at(-1)?.compound.pseudoElement) throw new he(`::${a.at(-1).compound.pseudoElement} must end ${JSON.stringify(n)}`);
    a.push({ compound: s, combinator: i }), r = c;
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
const Bf = /* @__PURE__ */ new Map();
function ls(n) {
  let a = Bf.get(n);
  return a || (a = Hc(n).map(Uc), Bf.set(n, a)), a;
}
function np(n) {
  const a = [0, 0, 0], r = (i) => {
    a[0] += i[0], a[1] += i[1], a[2] += i[2];
  };
  for (const { compound: i } of n) {
    i.id && a[0]++, a[1] += i.classes.length + i.attrs.length, i.tag && i.tag !== "*" && a[2]++, i.pseudoElement && a[2]++;
    for (const s of i.pseudos)
      if (s.name !== "where")
        if (s.list) {
          const c = s.list.map(np).sort((f, d) => d[0] - f[0] || d[1] - f[1] || d[2] - f[2])[0];
          r(c);
        } else a[1]++;
  }
  return a;
}
function ob(n, { name: a, op: r, value: i }) {
  const s = n.getAttribute(a);
  if (s == null) return !1;
  if (r === null) return !0;
  switch (r) {
    case "=":
      return s === i;
    case "^=":
      return i !== "" && s.startsWith(i);
    case "$=":
      return i !== "" && s.endsWith(i);
    case "*=":
      return i !== "" && s.includes(i);
    case "~=":
      return s.split(/\s+/).includes(i);
    case "|=":
      return s === i || s.startsWith(`${i}-`);
    default:
      return !1;
  }
}
function ki(n) {
  return n.parentElement ? n.parentElement.children : [n];
}
function ap(n, a) {
  for (const r of n.children) if (a(r) || ap(r, a)) return !0;
  return !1;
}
function lp(n, a, r, i) {
  if ((a.pseudoElement ?? null) !== (i ? r.pseudo ?? null : null) || a.tag && a.tag !== "*" && n.tagName !== a.tag || a.id && n.getAttribute("id") !== a.id) return !1;
  if (a.classes.length) {
    const s = n.classSet ?? new Set(n.classList ?? []);
    for (const c of a.classes) if (!s.has(c)) return !1;
  }
  for (const s of a.attrs) if (!ob(n, s)) return !1;
  for (const s of a.pseudos)
    switch (s.name) {
      case "first-child":
        if (ki(n)[0] !== n) return !1;
        break;
      case "only-child":
        if (ki(n).length !== 1) return !1;
        break;
      case "last-child": {
        const c = ki(n);
        if (c[c.length - 1] !== n) return !1;
        break;
      }
      case "nth-child":
        if (ki(n).indexOf(n) !== s.n - 1) return !1;
        break;
      case "root":
        if (!n.isDocumentRoot) return !1;
        break;
      case "not":
        if (s.list.some((c) => pl(n, c, r, i))) return !1;
        break;
      case "has":
        if (n.watchesDescendants = !0, !s.list.some(([{ compound: c }]) => ap(n, (f) => lp(f, c, r, !1)))) return !1;
        break;
      case "is":
      case "where":
        if (!s.list.some((c) => pl(n, c, r, i))) return !1;
        break;
      default:
        if (!r.state || !r.state(n, s.name, i)) return !1;
    }
  return !0;
}
function pl(n, a, r, i = !0) {
  const s = (c, f, d) => {
    const { compound: p, combinator: b } = a[f];
    if (!lp(c, p, r, d)) return !1;
    if (f === 0) return !0;
    if (b === ">") return !!c.parentElement && s(c.parentElement, f - 1, !1);
    for (let v = c.parentElement; v; v = v.parentElement) if (s(v, f - 1, !1)) return !0;
    return !1;
  };
  return s(n, a.length - 1, i);
}
function cb(n, a, r = {}) {
  return (typeof a == "string" ? ls(a) : a).some((s) => pl(n, s, r));
}
function oc(n, a, r = {}) {
  return pl(n, a, r);
}
function pr(n, a, r = {}) {
  const i = ls(a), s = [], c = (f) => {
    for (const d of f.children)
      i.some((p) => pl(d, p, r)) && s.push(d), c(d);
  };
  return c(n), s;
}
function rp(n, a, r = {}) {
  const i = ls(a);
  for (let s = n; s; s = s.parentElement) if (i.some((c) => pl(s, c, r))) return s;
  return null;
}
//! The DOM, as much of it as a stock screen's source touches (the web reference's findings, section 9) and no more.
//! The renderer's host instances are `HostElement`s, so a `ref`, `event.currentTarget` and `event.target` are these
//! objects: `closest`, `contains`, `parentElement`, `children`, `dataset`, `getAttribute`, `getBoundingClientRect`.
//! `document` (with `body`, the portal target) and `window` keep listeners for the capture and bubble phases the
//! source registers; `localStorage`, timers, `window.location` and `navigator.clipboard` go to the `perch` host.
//!
//! `installGlobals(perch)` puts `window`, `document`, `localStorage`, `HTMLElement`, `DOMRect`, `getComputedStyle`
//! and (where the engine has none) `Event`/`setTimeout`/`clearTimeout`/`queueMicrotask` on `globalThis`, so a module that
//! names them as globals runs unchanged. `window`, `document`, `localStorage` and `HTMLElement` read the record at
//! `globalThis[GLOBALS]`, which each mount sets to its own and a host running several screens in one script context
//! sets to the running screen's.
let ub = 1;
class cc {
  constructor(a = 0, r = 0, i = 0, s = 0) {
    this.x = a, this.y = r, this.width = i, this.height = s;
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
class qc {
  constructor() {
    this.listeners = [];
  }
  addEventListener(a, r, i) {
    const s = i === !0 || !!i?.capture;
    this.listeners.some((c) => c.type === a && c.listener === r && c.capture === s) || this.listeners.push({ type: a, listener: r, capture: s });
  }
  removeEventListener(a, r, i) {
    const s = i === !0 || !!i?.capture;
    this.listeners = this.listeners.filter((c) => !(c.type === a && c.listener === r && c.capture === s));
  }
}
let db = 0;
const Bi = () => ++db;
class rs {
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
class se extends qc {
  constructor(a, r = {}, i = null) {
    super(), this.nodeType = 1, this.id = `n${ub++}`, this.tagName = a.toLowerCase(), this.props = r, this.childNodes = [], this.parentNode = null, this.ownerDocument = i, this.hidden = !1, this.state = { hover: !1, focus: !1, active: !1 }, this.bounds = null, this.version = 0, this.attrStamp = 0, this.stamp = 0;
  }
  /** Its props, attributes or state changed. */
  touch() {
    this.version++, this.attrStamp = Bi(), this.mark();
  }
  /** Its interaction `states` changed (`focus`, `hover`, ...): it is styled again, and what lies below it only when a
   * rule may read those states on it (`readsStateAbove`, given by the renderer). A focus moving into a long list
   * then restyles the few elements on its way, not every row that reads an ancestor's class. */
  touchState(a) {
    this.version++, (!dc || dc(this, a)) && (this.attrStamp = Bi()), this.mark();
  }
  /** Its subtree changed: it and its ancestors are described again (their styles are kept unless they changed). */
  mark() {
    const a = Bi();
    for (let r = this; r instanceof se; r = r.parentNode) r.stamp = a;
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
    return this.parentNode instanceof se ? this.parentNode : null;
  }
  get children() {
    return this.childNodes.filter((a) => a instanceof se);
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
      r.startsWith("data-") && i != null && i !== !1 && (a[r.slice(5).replace(/-([a-z])/g, (s, c) => c.toUpperCase())] = String(i));
    return a;
  }
  /** The DOM attribute React would write for `name`, or null. */
  getAttribute(a) {
    const r = this.props;
    if (a === "class") return this.className || null;
    if (a === "id") return r.id != null ? String(r.id) : null;
    if (a === "style") return null;
    if (a === "open" && this.tagName === "details") return this.open ? "" : null;
    const s = r[a === "for" ? "htmlFor" : a === "tabindex" ? "tabIndex" : a];
    return s == null || typeof s == "function" ? null : typeof s == "boolean" ? a.startsWith("aria-") || a.startsWith("data-") ? String(s) : s ? "" : null : String(s);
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
    return cb(this, a);
  }
  closest(a) {
    return rp(this, a);
  }
  querySelectorAll(a) {
    return pr(this, a);
  }
  querySelector(a) {
    return pr(this, a)[0] ?? null;
  }
  /** Where the engine last laid this element out (`HostDocument.measure`); else, before its first layout, a box the
   * engine reported another way (the direct children of a scroll area, a pressed element); else a zero box. */
  getBoundingClientRect() {
    const a = this.ownerDocument?.measure?.(this) ?? this.ownerDocument?.itemBounds?.(this.id) ?? this.bounds;
    return a ? new cc(a.x, a.y, a.width, a.height) : new cc();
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
    this.tagName === "textarea" && this.getBoundingClientRect();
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
  /** A file input's `click()` opens the window's file picker (`chooseFiles`), as a browser's does; its `change` event
   * then finds the chosen files in `target.files`. Any other element's `click()` does nothing. */
  click() {
    this.tagName === "input" && this.props.type === "file" && this.ownerDocument?.chooseFiles?.(this);
  }
  /** The files the picker last chose for a file input, during the `change` event they cause. */
  get files() {
    return this.picked ?? [];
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
    }, s = (f) => a.inline && f in a.inline ? a.inline[f] : i(f), c = (f, d) => {
      const p = d == null ? "" : String(d);
      s(f) !== p && (a.inline ??= {}, p === i(f) ? delete a.inline[f] : a.inline[f] = p, a.touch(), a.ownerDocument?.restyled());
    };
    return this.styleView = new Proxy({}, {
      get: (f, d) => {
        if (typeof d == "string")
          return d === "setProperty" ? (p, b) => c(r(p), b) : d === "removeProperty" ? (p) => {
            const b = s(r(p));
            return c(r(p), ""), b;
          } : d === "getPropertyValue" ? (p) => s(r(p)) : s(d);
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
    return Hf(this);
  }
  /** `outerHTML` without the attributes named in `omit` (by their DOM names), as the web's drag strips its copy. */
  copyMarkup(a = []) {
    return Hf(this, a);
  }
}
const ip = Symbol("perch.stale-layout"), sp = 3;
let Hi = !1;
function op(n) {
  return () => {
    let a, r = !1;
    const i = (s) => {
      const c = Hi;
      Hi = s < sp;
      try {
        a = n();
      } catch (f) {
        const d = f?.[ip];
        if (!d) throw f;
        d.retries.push(() => {
          r || i(s + 1);
        });
      } finally {
        Hi = c;
      }
    };
    return i(0), () => {
      r = !0, typeof a == "function" && a();
    };
  };
}
const uc = "perch-dom:", fb = /* @__PURE__ */ new Set(["children", "key", "ref", "dangerouslySetInnerHTML"]), mb = { class: "className", for: "htmlFor", tabindex: "tabIndex" };
function Hf(n, a = []) {
  const r = new Set(a.map((s) => mb[s] ?? s)), i = (s) => {
    if (!(s instanceof se)) return { x: s.data, ...s.hidden ? { h: 1 } : {} };
    const c = {};
    for (const [f, d] of Object.entries(s.props))
      fb.has(f) || r.has(f) || d == null || typeof d == "function" || typeof d == "symbol" || (c[f] = d);
    return { t: s.tagName, p: c, c: s.childNodes.map(i), ...s.hidden ? { h: 1 } : {} };
  };
  return uc + JSON.stringify(i(n));
}
function pb(n, a) {
  if (typeof n != "string" || !n.startsWith(uc)) return null;
  let r;
  try {
    r = JSON.parse(n.slice(uc.length));
  } catch {
    return null;
  }
  const i = (c) => !!c && typeof c == "object" && !Array.isArray(c), s = (c) => {
    if (!i(c)) throw new Error("not a node");
    let f;
    if (typeof c.x == "string") f = new rs(c.x);
    else {
      if (typeof c.t != "string" || !/^[a-z][a-z0-9-]*$/i.test(c.t) || !i(c.p) || !Array.isArray(c.c)) throw new Error("not an element");
      f = new se(c.t, c.p, a);
      for (const d of c.c) f.appendChild(s(d));
    }
    return f.hidden = c.h === 1, f;
  };
  try {
    return [s(r)];
  } catch {
    return null;
  }
}
class hb {
  observe() {
  }
  unobserve() {
  }
  disconnect() {
  }
}
class gb {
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
let dc = null;
function bb(n) {
  dc = n;
}
function Uf(n) {
  n.touchState(["focus", "focus-visible", "focus-within"]);
  for (let a = n.parentElement; a; a = a.parentElement) a.touchState(["focus-within"]);
}
class vb extends qc {
  constructor(a) {
    super(), this.perch = a, this.documentElement = new se("html", {}, this), this.body = new se("body", {}, this), this.documentElement.appendChild(this.body), this.activeElement = this.body, this.retries = [];
  }
  createElement(a) {
    return new se(a, {}, this);
  }
  /** `element`'s box as the engine last laid it out, or null before its first layout or without an engine that
   * reports boxes (`perch.bounds`). The first ask marks the element to be measured from the next frame on. Inside an
   * effect (`measured`) a box older than the tree, or none yet, puts the effect off until the next frame. */
  measure(a) {
    const r = this.perch?.bounds;
    if (typeof r != "function" || !this.measureKey) return null;
    a.measured || (a.measured = !0, a.touch(), this.restyled());
    const i = r(this.measureKey(a));
    if (Hi && (!i || this.stale?.())) throw { [ip]: this };
    return i ?? null;
  }
  /** An element's `style` was written: the tree is described again once the writing script is done. */
  restyled() {
    this.restyling || (this.restyling = !0, queueMicrotask(() => {
      this.restyling = !1, this.afterCommit?.();
    }));
  }
  focus(a) {
    (this.activeElement !== a || !a.state.focus) && (this.activeElement && this.activeElement !== a && this.blur(this.activeElement), this.activeElement = a, a.state.focus = !0, a.state.pointerFocus = !1, Uf(a), this.restyled()), this.perch?.focused?.(a);
  }
  blur(a) {
    a.state.focus = !1, Uf(a), this.restyled(), this.activeElement === a && (this.activeElement = this.body);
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
    return pr(this.documentElement, a);
  }
  querySelector(a) {
    return this.querySelectorAll(a)[0] ?? null;
  }
  /** The element whose `id` prop is `id` (React's `useId` ids are not selectors). */
  getElementById(a) {
    return pr(this.documentElement, "*").find((r) => r.props?.id === a) ?? null;
  }
}
class yb extends qc {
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
  /** The source's own events on the window (`new Event(name)`), to its listeners in the order they were added. */
  dispatchEvent(a) {
    for (const { type: r, listener: i } of [...this.listeners]) r === a.type && i.call(this, a);
    return !0;
  }
  setTimeout(a, r, ...i) {
    return globalThis.setTimeout(a, r, ...i);
  }
  clearTimeout(a) {
    return globalThis.clearTimeout(a);
  }
}
function cp(n) {
  return {
    setTimeout: (a, r = 0, ...i) => n.setTimeout(() => a(...i), Math.max(0, Number(r) || 0)),
    clearTimeout: (a) => {
      a != null && n.clearTimeout(a);
    }
  };
}
let xb = class {
  constructor(a) {
    this.type = String(a);
  }
};
const qf = Symbol.for("perch.react.globals");
function We(n, a, r) {
  Object.defineProperty(n, a, { value: r, configurable: !0, writable: !0, enumerable: !1 });
}
function wb(n, a = globalThis) {
  const r = new vb(n), i = new yb(n, r);
  r.defaultView = i;
  const s = n.storage ?? new gb();
  if (typeof a.setTimeout != "function") {
    if (typeof n.setTimeout != "function") throw new Error("the engine has no setTimeout and the perch host gives none (perch.setTimeout)");
    const d = cp(n);
    We(a, "setTimeout", d.setTimeout), We(a, "clearTimeout", d.clearTimeout);
  }
  typeof a.queueMicrotask != "function" && We(a, "queueMicrotask", (d) => {
    Promise.resolve().then(d);
  }), We(a, "requestAnimationFrame", (d) => a.setTimeout(() => d(Date.now()), 0)), We(a, "cancelAnimationFrame", (d) => a.clearTimeout(d));
  const c = { document: r, window: i, localStorage: s, HTMLElement: se, Element: se };
  for (const d of Object.keys(c))
    Object.defineProperty(a, d, { get: () => a[qf]?.[d], configurable: !0, enumerable: !1 });
  a[qf] = c, We(a, "DOMRect", cc), We(a, "getComputedStyle", kb), typeof a.CSS?.escape != "function" && We(a, "CSS", { escape: _b }), typeof a.Event != "function" && We(a, "Event", xb), typeof a.ResizeObserver != "function" && We(a, "ResizeObserver", hb);
  const f = a.navigator && typeof a.navigator == "object" ? a.navigator : {};
  if (!f.clipboard && n.clipboard)
    try {
      We(f, "clipboard", n.clipboard);
    } catch {
    }
  return a.navigator || We(a, "navigator", f), { document: r, window: i, globals: c };
}
function _b(n) {
  const a = String(n);
  let r = "";
  for (let i = 0; i < a.length; i++) {
    const s = a.charCodeAt(i);
    s === 0 ? r += "�" : s >= 1 && s <= 31 || s === 127 || s >= 48 && s <= 57 && (i === 0 || i === 1 && a[0] === "-") ? r += `\\${s.toString(16)} ` : i === 0 && a === "-" ? r += "\\-" : s >= 128 || s === 45 || s === 95 || s >= 48 && s <= 57 || s >= 65 && s <= 90 || s >= 97 && s <= 122 ? r += a[i] : r += `\\${a[i]}`;
  }
  return r;
}
function kb(n) {
  const a = n?.ownerDocument?.computed?.(n) ?? {}, r = (i) => {
    const s = a[i];
    return typeof s == "string" || typeof s == "number" ? String(s) : "";
  };
  return new Proxy({}, {
    get: (i, s) => {
      if (typeof s == "string")
        return s === "getPropertyValue" ? (c) => r(String(c)) : r(s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));
    }
  });
}
function fc(n, a = !1) {
  if (!(a ? n?.tagName === "input" && up(n) : n?.tagName === "button" && !/^(button|reset)$/.test(String(n.props.type ?? "submit")) && !n.props.disabled)) return null;
  for (let i = n.parentElement; i; i = i.parentElement) if (i.tagName === "form") return i;
  return null;
}
const up = (n) => n?.tagName === "textarea" || n?.tagName === "input" && /^(text|search|url|email|tel|password|number|)$/.test(String(n.props.type ?? ""));
//! Evaluated before anything else in the runtime bundle: React's scheduler reads `setTimeout` and `queueMicrotask`
//! once, when it loads, so an engine without them (QuickJS) gets the host's (`perch.setTimeout`) first.
const Lf = globalThis.perch;
if (typeof globalThis.setTimeout != "function" && typeof Lf?.setTimeout == "function") {
  const n = cp(Lf);
  globalThis.setTimeout = n.setTimeout, globalThis.clearTimeout = n.clearTimeout;
}
typeof globalThis.queueMicrotask != "function" && (globalThis.queueMicrotask = (n) => {
  Promise.resolve().then(n);
});
function Lc(n) {
  return n && n.__esModule && Object.prototype.hasOwnProperty.call(n, "default") ? n.default : n;
}
function Sb(n) {
  if (Object.prototype.hasOwnProperty.call(n, "__esModule")) return n;
  var a = n.default;
  if (typeof a == "function") {
    var r = function i() {
      return this instanceof i ? Reflect.construct(a, arguments, this.constructor) : a.apply(this, arguments);
    };
    r.prototype = a.prototype;
  } else r = {};
  return Object.defineProperty(r, "__esModule", { value: !0 }), Object.keys(n).forEach(function(i) {
    var s = Object.getOwnPropertyDescriptor(n, i);
    Object.defineProperty(r, i, s.get ? s : {
      enumerable: !0,
      get: function() {
        return n[i];
      }
    });
  }), r;
}
var Qo = { exports: {} }, yt = {};
/**
 * @license React
 * react.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Gf;
function Eb() {
  if (Gf) return yt;
  Gf = 1;
  var n = Symbol.for("react.transitional.element"), a = Symbol.for("react.portal"), r = Symbol.for("react.fragment"), i = Symbol.for("react.strict_mode"), s = Symbol.for("react.profiler"), c = Symbol.for("react.consumer"), f = Symbol.for("react.context"), d = Symbol.for("react.forward_ref"), p = Symbol.for("react.suspense"), b = Symbol.for("react.memo"), v = Symbol.for("react.lazy"), g = Symbol.for("react.activity"), y = Symbol.iterator;
  function k(A) {
    return A === null || typeof A != "object" ? null : (A = y && A[y] || A["@@iterator"], typeof A == "function" ? A : null);
  }
  var T = {
    isMounted: function() {
      return !1;
    },
    enqueueForceUpdate: function() {
    },
    enqueueReplaceState: function() {
    },
    enqueueSetState: function() {
    }
  }, z = Object.assign, C = {};
  function G(A, F, tt) {
    this.props = A, this.context = F, this.refs = C, this.updater = tt || T;
  }
  G.prototype.isReactComponent = {}, G.prototype.setState = function(A, F) {
    if (typeof A != "object" && typeof A != "function" && A != null)
      throw Error(
        "takes an object of state variables to update or a function which returns an object of state variables."
      );
    this.updater.enqueueSetState(this, A, F, "setState");
  }, G.prototype.forceUpdate = function(A) {
    this.updater.enqueueForceUpdate(this, A, "forceUpdate");
  };
  function S() {
  }
  S.prototype = G.prototype;
  function Q(A, F, tt) {
    this.props = A, this.context = F, this.refs = C, this.updater = tt || T;
  }
  var Y = Q.prototype = new S();
  Y.constructor = Q, z(Y, G.prototype), Y.isPureReactComponent = !0;
  var J = Array.isArray;
  function I() {
  }
  var w = { H: null, A: null, T: null, S: null }, h = Object.prototype.hasOwnProperty;
  function x(A, F, tt) {
    var lt = tt.ref;
    return {
      $$typeof: n,
      type: A,
      key: F,
      ref: lt !== void 0 ? lt : null,
      props: tt
    };
  }
  function N(A, F) {
    return x(A.type, F, A.props);
  }
  function E(A) {
    return typeof A == "object" && A !== null && A.$$typeof === n;
  }
  function M(A) {
    var F = { "=": "=0", ":": "=2" };
    return "$" + A.replace(/[=:]/g, function(tt) {
      return F[tt];
    });
  }
  var B = /\/+/g;
  function X(A, F) {
    return typeof A == "object" && A !== null && A.key != null ? M("" + A.key) : F.toString(36);
  }
  function W(A) {
    switch (A.status) {
      case "fulfilled":
        return A.value;
      case "rejected":
        throw A.reason;
      default:
        switch (typeof A.status == "string" ? A.then(I, I) : (A.status = "pending", A.then(
          function(F) {
            A.status === "pending" && (A.status = "fulfilled", A.value = F);
          },
          function(F) {
            A.status === "pending" && (A.status = "rejected", A.reason = F);
          }
        )), A.status) {
          case "fulfilled":
            return A.value;
          case "rejected":
            throw A.reason;
        }
    }
    throw A;
  }
  function R(A, F, tt, lt, rt) {
    var ft = typeof A;
    (ft === "undefined" || ft === "boolean") && (A = null);
    var St = !1;
    if (A === null) St = !0;
    else
      switch (ft) {
        case "bigint":
        case "string":
        case "number":
          St = !0;
          break;
        case "object":
          switch (A.$$typeof) {
            case n:
            case a:
              St = !0;
              break;
            case v:
              return St = A._init, R(
                St(A._payload),
                F,
                tt,
                lt,
                rt
              );
          }
      }
    if (St)
      return rt = rt(A), St = lt === "" ? "." + X(A, 0) : lt, J(rt) ? (tt = "", St != null && (tt = St.replace(B, "$&/") + "/"), R(rt, F, tt, "", function(on) {
        return on;
      })) : rt != null && (E(rt) && (rt = N(
        rt,
        tt + (rt.key == null || A && A.key === rt.key ? "" : ("" + rt.key).replace(
          B,
          "$&/"
        ) + "/") + St
      )), F.push(rt)), 1;
    St = 0;
    var Wt = lt === "" ? "." : lt + ":";
    if (J(A))
      for (var bt = 0; bt < A.length; bt++)
        lt = A[bt], ft = Wt + X(lt, bt), St += R(
          lt,
          F,
          tt,
          ft,
          rt
        );
    else if (bt = k(A), typeof bt == "function")
      for (A = bt.call(A), bt = 0; !(lt = A.next()).done; )
        lt = lt.value, ft = Wt + X(lt, bt++), St += R(
          lt,
          F,
          tt,
          ft,
          rt
        );
    else if (ft === "object") {
      if (typeof A.then == "function")
        return R(
          W(A),
          F,
          tt,
          lt,
          rt
        );
      throw F = String(A), Error(
        "Objects are not valid as a React child (found: " + (F === "[object Object]" ? "object with keys {" + Object.keys(A).join(", ") + "}" : F) + "). If you meant to render a collection of children, use an array instead."
      );
    }
    return St;
  }
  function j(A, F, tt) {
    if (A == null) return A;
    var lt = [], rt = 0;
    return R(A, lt, "", "", function(ft) {
      return F.call(tt, ft, rt++);
    }), lt;
  }
  function V(A) {
    if (A._status === -1) {
      var F = A._result;
      F = F(), F.then(
        function(tt) {
          (A._status === 0 || A._status === -1) && (A._status = 1, A._result = tt);
        },
        function(tt) {
          (A._status === 0 || A._status === -1) && (A._status = 2, A._result = tt);
        }
      ), A._status === -1 && (A._status = 0, A._result = F);
    }
    if (A._status === 1) return A._result.default;
    throw A._result;
  }
  var H = typeof reportError == "function" ? reportError : function(A) {
    if (typeof window == "object" && typeof window.ErrorEvent == "function") {
      var F = new window.ErrorEvent("error", {
        bubbles: !0,
        cancelable: !0,
        message: typeof A == "object" && A !== null && typeof A.message == "string" ? String(A.message) : String(A),
        error: A
      });
      if (!window.dispatchEvent(F)) return;
    } else if (typeof process == "object" && typeof process.emit == "function") {
      process.emit("uncaughtException", A);
      return;
    }
    console.error(A);
  }, q = {
    map: j,
    forEach: function(A, F, tt) {
      j(
        A,
        function() {
          F.apply(this, arguments);
        },
        tt
      );
    },
    count: function(A) {
      var F = 0;
      return j(A, function() {
        F++;
      }), F;
    },
    toArray: function(A) {
      return j(A, function(F) {
        return F;
      }) || [];
    },
    only: function(A) {
      if (!E(A))
        throw Error(
          "React.Children.only expected to receive a single React element child."
        );
      return A;
    }
  };
  return yt.Activity = g, yt.Children = q, yt.Component = G, yt.Fragment = r, yt.Profiler = s, yt.PureComponent = Q, yt.StrictMode = i, yt.Suspense = p, yt.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = w, yt.__COMPILER_RUNTIME = {
    __proto__: null,
    c: function(A) {
      return w.H.useMemoCache(A);
    }
  }, yt.cache = function(A) {
    return function() {
      return A.apply(null, arguments);
    };
  }, yt.cacheSignal = function() {
    return null;
  }, yt.cloneElement = function(A, F, tt) {
    if (A == null)
      throw Error(
        "The argument must be a React element, but you passed " + A + "."
      );
    var lt = z({}, A.props), rt = A.key;
    if (F != null)
      for (ft in F.key !== void 0 && (rt = "" + F.key), F)
        !h.call(F, ft) || ft === "key" || ft === "__self" || ft === "__source" || ft === "ref" && F.ref === void 0 || (lt[ft] = F[ft]);
    var ft = arguments.length - 2;
    if (ft === 1) lt.children = tt;
    else if (1 < ft) {
      for (var St = Array(ft), Wt = 0; Wt < ft; Wt++)
        St[Wt] = arguments[Wt + 2];
      lt.children = St;
    }
    return x(A.type, rt, lt);
  }, yt.createContext = function(A) {
    return A = {
      $$typeof: f,
      _currentValue: A,
      _currentValue2: A,
      _threadCount: 0,
      Provider: null,
      Consumer: null
    }, A.Provider = A, A.Consumer = {
      $$typeof: c,
      _context: A
    }, A;
  }, yt.createElement = function(A, F, tt) {
    var lt, rt = {}, ft = null;
    if (F != null)
      for (lt in F.key !== void 0 && (ft = "" + F.key), F)
        h.call(F, lt) && lt !== "key" && lt !== "__self" && lt !== "__source" && (rt[lt] = F[lt]);
    var St = arguments.length - 2;
    if (St === 1) rt.children = tt;
    else if (1 < St) {
      for (var Wt = Array(St), bt = 0; bt < St; bt++)
        Wt[bt] = arguments[bt + 2];
      rt.children = Wt;
    }
    if (A && A.defaultProps)
      for (lt in St = A.defaultProps, St)
        rt[lt] === void 0 && (rt[lt] = St[lt]);
    return x(A, ft, rt);
  }, yt.createRef = function() {
    return { current: null };
  }, yt.forwardRef = function(A) {
    return { $$typeof: d, render: A };
  }, yt.isValidElement = E, yt.lazy = function(A) {
    return {
      $$typeof: v,
      _payload: { _status: -1, _result: A },
      _init: V
    };
  }, yt.memo = function(A, F) {
    return {
      $$typeof: b,
      type: A,
      compare: F === void 0 ? null : F
    };
  }, yt.startTransition = function(A) {
    var F = w.T, tt = {};
    w.T = tt;
    try {
      var lt = A(), rt = w.S;
      rt !== null && rt(tt, lt), typeof lt == "object" && lt !== null && typeof lt.then == "function" && lt.then(I, H);
    } catch (ft) {
      H(ft);
    } finally {
      F !== null && tt.types !== null && (F.types = tt.types), w.T = F;
    }
  }, yt.unstable_useCacheRefresh = function() {
    return w.H.useCacheRefresh();
  }, yt.use = function(A) {
    return w.H.use(A);
  }, yt.useActionState = function(A, F, tt) {
    return w.H.useActionState(A, F, tt);
  }, yt.useCallback = function(A, F) {
    return w.H.useCallback(A, F);
  }, yt.useContext = function(A) {
    return w.H.useContext(A);
  }, yt.useDebugValue = function() {
  }, yt.useDeferredValue = function(A, F) {
    return w.H.useDeferredValue(A, F);
  }, yt.useEffect = function(A, F) {
    return w.H.useEffect(A, F);
  }, yt.useEffectEvent = function(A) {
    return w.H.useEffectEvent(A);
  }, yt.useId = function() {
    return w.H.useId();
  }, yt.useImperativeHandle = function(A, F, tt) {
    return w.H.useImperativeHandle(A, F, tt);
  }, yt.useInsertionEffect = function(A, F) {
    return w.H.useInsertionEffect(A, F);
  }, yt.useLayoutEffect = function(A, F) {
    return w.H.useLayoutEffect(A, F);
  }, yt.useMemo = function(A, F) {
    return w.H.useMemo(A, F);
  }, yt.useOptimistic = function(A, F) {
    return w.H.useOptimistic(A, F);
  }, yt.useReducer = function(A, F, tt) {
    return w.H.useReducer(A, F, tt);
  }, yt.useRef = function(A) {
    return w.H.useRef(A);
  }, yt.useState = function(A) {
    return w.H.useState(A);
  }, yt.useSyncExternalStore = function(A, F, tt) {
    return w.H.useSyncExternalStore(
      A,
      F,
      tt
    );
  }, yt.useTransition = function() {
    return w.H.useTransition();
  }, yt.version = "19.2.8", yt;
}
var Yf;
function Nb() {
  return Yf || (Yf = 1, Qo.exports = Eb()), Qo.exports;
}
var D = Nb();
const dp = /* @__PURE__ */ Lc(D), zb = /* @__PURE__ */ Bc({
  __proto__: null,
  default: dp
}, [D]);
//! "react" as the runtime bundles it, for its own code, the stock screens and every screen's `react` import: React
//! itself, with `useEffect` and `useLayoutEffect` run through `measured` (`dom.mjs`), so an effect that measures a
//! box the engine has not laid out yet runs again once it has (layout readback).
const Tb = dp ?? zb;
function ht(n, a) {
  return D.useEffect(op(n), a);
}
function _l(n, a) {
  return D.useLayoutEffect(op(n), a);
}
const Cb = /* @__PURE__ */ Bc({
  __proto__: null,
  default: Tb,
  useEffect: ht,
  useLayoutEffect: _l
}, [D]);
var Xo = { exports: {} }, er = {};
/**
 * @license React
 * react-jsx-runtime.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Vf;
function Mb() {
  if (Vf) return er;
  Vf = 1;
  var n = Symbol.for("react.transitional.element"), a = Symbol.for("react.fragment");
  function r(i, s, c) {
    var f = null;
    if (c !== void 0 && (f = "" + c), s.key !== void 0 && (f = "" + s.key), "key" in s) {
      c = {};
      for (var d in s)
        d !== "key" && (c[d] = s[d]);
    } else c = s;
    return s = c.ref, {
      $$typeof: n,
      type: i,
      key: f,
      ref: s !== void 0 ? s : null,
      props: c
    };
  }
  return er.Fragment = a, er.jsx = r, er.jsxs = r, er;
}
var Kf;
function Ab() {
  return Kf || (Kf = 1, Xo.exports = Mb()), Xo.exports;
}
var L = Ab();
const jb = /* @__PURE__ */ Lc(L), u_ = /* @__PURE__ */ Bc({
  __proto__: null,
  default: jb
}, [L]);
var Zo = { exports: {} }, Jo = { exports: {} };
const Ob = /* @__PURE__ */ Sb(Cb);
var $o = { exports: {} }, Wo = {};
/**
 * @license React
 * scheduler.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Qf;
function Rb() {
  return Qf || (Qf = 1, (function(n) {
    function a(R, j) {
      var V = R.length;
      R.push(j);
      t: for (; 0 < V; ) {
        var H = V - 1 >>> 1, q = R[H];
        if (0 < s(q, j))
          R[H] = j, R[V] = q, V = H;
        else break t;
      }
    }
    function r(R) {
      return R.length === 0 ? null : R[0];
    }
    function i(R) {
      if (R.length === 0) return null;
      var j = R[0], V = R.pop();
      if (V !== j) {
        R[0] = V;
        t: for (var H = 0, q = R.length, A = q >>> 1; H < A; ) {
          var F = 2 * (H + 1) - 1, tt = R[F], lt = F + 1, rt = R[lt];
          if (0 > s(tt, V))
            lt < q && 0 > s(rt, tt) ? (R[H] = rt, R[lt] = V, H = lt) : (R[H] = tt, R[F] = V, H = F);
          else if (lt < q && 0 > s(rt, V))
            R[H] = rt, R[lt] = V, H = lt;
          else break t;
        }
      }
      return j;
    }
    function s(R, j) {
      var V = R.sortIndex - j.sortIndex;
      return V !== 0 ? V : R.id - j.id;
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
    var p = [], b = [], v = 1, g = null, y = 3, k = !1, T = !1, z = !1, C = !1, G = typeof setTimeout == "function" ? setTimeout : null, S = typeof clearTimeout == "function" ? clearTimeout : null, Q = typeof setImmediate < "u" ? setImmediate : null;
    function Y(R) {
      for (var j = r(b); j !== null; ) {
        if (j.callback === null) i(b);
        else if (j.startTime <= R)
          i(b), j.sortIndex = j.expirationTime, a(p, j);
        else break;
        j = r(b);
      }
    }
    function J(R) {
      if (z = !1, Y(R), !T)
        if (r(p) !== null)
          T = !0, I || (I = !0, M());
        else {
          var j = r(b);
          j !== null && W(J, j.startTime - R);
        }
    }
    var I = !1, w = -1, h = 5, x = -1;
    function N() {
      return C ? !0 : !(n.unstable_now() - x < h);
    }
    function E() {
      if (C = !1, I) {
        var R = n.unstable_now();
        x = R;
        var j = !0;
        try {
          t: {
            T = !1, z && (z = !1, S(w), w = -1), k = !0;
            var V = y;
            try {
              e: {
                for (Y(R), g = r(p); g !== null && !(g.expirationTime > R && N()); ) {
                  var H = g.callback;
                  if (typeof H == "function") {
                    g.callback = null, y = g.priorityLevel;
                    var q = H(
                      g.expirationTime <= R
                    );
                    if (R = n.unstable_now(), typeof q == "function") {
                      g.callback = q, Y(R), j = !0;
                      break e;
                    }
                    g === r(p) && i(p), Y(R);
                  } else i(p);
                  g = r(p);
                }
                if (g !== null) j = !0;
                else {
                  var A = r(b);
                  A !== null && W(
                    J,
                    A.startTime - R
                  ), j = !1;
                }
              }
              break t;
            } finally {
              g = null, y = V, k = !1;
            }
            j = void 0;
          }
        } finally {
          j ? M() : I = !1;
        }
      }
    }
    var M;
    if (typeof Q == "function")
      M = function() {
        Q(E);
      };
    else if (typeof MessageChannel < "u") {
      var B = new MessageChannel(), X = B.port2;
      B.port1.onmessage = E, M = function() {
        X.postMessage(null);
      };
    } else
      M = function() {
        G(E, 0);
      };
    function W(R, j) {
      w = G(function() {
        R(n.unstable_now());
      }, j);
    }
    n.unstable_IdlePriority = 5, n.unstable_ImmediatePriority = 1, n.unstable_LowPriority = 4, n.unstable_NormalPriority = 3, n.unstable_Profiling = null, n.unstable_UserBlockingPriority = 2, n.unstable_cancelCallback = function(R) {
      R.callback = null;
    }, n.unstable_forceFrameRate = function(R) {
      0 > R || 125 < R ? console.error(
        "forceFrameRate takes a positive int between 0 and 125, forcing frame rates higher than 125 fps is not supported"
      ) : h = 0 < R ? Math.floor(1e3 / R) : 5;
    }, n.unstable_getCurrentPriorityLevel = function() {
      return y;
    }, n.unstable_next = function(R) {
      switch (y) {
        case 1:
        case 2:
        case 3:
          var j = 3;
          break;
        default:
          j = y;
      }
      var V = y;
      y = j;
      try {
        return R();
      } finally {
        y = V;
      }
    }, n.unstable_requestPaint = function() {
      C = !0;
    }, n.unstable_runWithPriority = function(R, j) {
      switch (R) {
        case 1:
        case 2:
        case 3:
        case 4:
        case 5:
          break;
        default:
          R = 3;
      }
      var V = y;
      y = R;
      try {
        return j();
      } finally {
        y = V;
      }
    }, n.unstable_scheduleCallback = function(R, j, V) {
      var H = n.unstable_now();
      switch (typeof V == "object" && V !== null ? (V = V.delay, V = typeof V == "number" && 0 < V ? H + V : H) : V = H, R) {
        case 1:
          var q = -1;
          break;
        case 2:
          q = 250;
          break;
        case 5:
          q = 1073741823;
          break;
        case 4:
          q = 1e4;
          break;
        default:
          q = 5e3;
      }
      return q = V + q, R = {
        id: v++,
        callback: j,
        priorityLevel: R,
        startTime: V,
        expirationTime: q,
        sortIndex: -1
      }, V > H ? (R.sortIndex = V, a(b, R), r(p) === null && R === r(b) && (z ? (S(w), w = -1) : z = !0, W(J, V - H))) : (R.sortIndex = q, a(p, R), T || k || (T = !0, I || (I = !0, M()))), R;
    }, n.unstable_shouldYield = N, n.unstable_wrapCallback = function(R) {
      var j = y;
      return function() {
        var V = y;
        y = j;
        try {
          return R.apply(this, arguments);
        } finally {
          y = V;
        }
      };
    }, n.unstable_recoverFromCut = function() {
      !k && !I || (k = !1, g = null, T = !1, I = !1, r(p) !== null && (T = !0, I = !0, M()));
    };
  })(Wo)), Wo;
}
var Xf;
function fp() {
  return Xf || (Xf = 1, $o.exports = Rb()), $o.exports;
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
var Zf;
function Db() {
  return Zf || (Zf = 1, (function(n) {
    n.exports = function(a) {
      function r(t, e, l, o) {
        return new og(t, e, l, o);
      }
      function i() {
      }
      function s(t) {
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
          throw Error(s(188));
      }
      function d(t) {
        var e = t.alternate;
        if (!e) {
          if (e = c(t), e === null) throw Error(s(188));
          return e !== t ? null : t;
        }
        for (var l = t, o = e; ; ) {
          var u = l.return;
          if (u === null) break;
          var m = u.alternate;
          if (m === null) {
            if (o = u.return, o !== null) {
              l = o;
              continue;
            }
            break;
          }
          if (u.child === m.child) {
            for (m = u.child; m; ) {
              if (m === l) return f(u), t;
              if (m === o) return f(u), e;
              m = m.sibling;
            }
            throw Error(s(188));
          }
          if (l.return !== o.return) l = u, o = m;
          else {
            for (var _ = !1, O = u.child; O; ) {
              if (O === l) {
                _ = !0, l = u, o = m;
                break;
              }
              if (O === o) {
                _ = !0, o = u, l = m;
                break;
              }
              O = O.sibling;
            }
            if (!_) {
              for (O = m.child; O; ) {
                if (O === l) {
                  _ = !0, l = m, o = u;
                  break;
                }
                if (O === o) {
                  _ = !0, o = m, l = u;
                  break;
                }
                O = O.sibling;
              }
              if (!_) throw Error(s(189));
            }
          }
          if (l.alternate !== o) throw Error(s(190));
        }
        if (l.tag !== 3) throw Error(s(188));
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
      function b(t) {
        var e = t.tag;
        if (e === 5 || e === 26 || e === 27 || e === 6) return t;
        for (t = t.child; t !== null; ) {
          if (t.tag !== 4 && (e = b(t), e !== null))
            return e;
          t = t.sibling;
        }
        return null;
      }
      function v(t) {
        return t === null || typeof t != "object" ? null : (t = tf && t[tf] || t["@@iterator"], typeof t == "function" ? t : null);
      }
      function g(t) {
        if (t == null) return null;
        if (typeof t == "function")
          return t.$$typeof === mg ? null : t.displayName || t.name || null;
        if (typeof t == "string") return t;
        switch (t) {
          case Ka:
            return "Fragment";
          case uo:
            return "Profiler";
          case Id:
            return "StrictMode";
          case mo:
            return "Suspense";
          case po:
            return "SuspenseList";
          case go:
            return "Activity";
        }
        if (typeof t == "object")
          switch (t.$$typeof) {
            case Va:
              return "Portal";
            case Jn:
              return t.displayName || "Context";
            case Pd:
              return (t._context.displayName || "Context") + ".Consumer";
            case fo:
              var e = t.render;
              return t = t.displayName, t || (t = e.displayName || e.name || "", t = t !== "" ? "ForwardRef(" + t + ")" : "ForwardRef"), t;
            case ho:
              return e = t.displayName || null, e !== null ? e : g(t.type) || "Memo";
            case $n:
              e = t._payload, t = t._init;
              try {
                return g(t(e));
              } catch {
              }
          }
        return null;
      }
      function y(t) {
        return { current: t };
      }
      function k(t) {
        0 > Za || (t.current = _o[Za], _o[Za] = null, Za--);
      }
      function T(t, e) {
        Za++, _o[Za] = t.current, t.current = e;
      }
      function z(t) {
        return t >>>= 0, t === 0 ? 32 : 31 - (G0(t) / Y0 | 0) | 0;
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
        var o = t.pendingLanes;
        if (o === 0) return 0;
        var u = 0, m = t.suspendedLanes, _ = t.pingedLanes;
        t = t.warmLanes;
        var O = o & 134217727;
        return O !== 0 ? (o = O & ~m, o !== 0 ? u = C(o) : (_ &= O, _ !== 0 ? u = C(_) : l || (l = O & ~t, l !== 0 && (u = C(l))))) : (O = o & ~m, O !== 0 ? u = C(O) : _ !== 0 ? u = C(_) : l || (l = o & ~t, l !== 0 && (u = C(l)))), u === 0 ? 0 : e !== 0 && e !== u && (e & m) === 0 && (m = u & -u, l = e & -e, m >= l || m === 32 && (l & 4194048) !== 0) ? e : u;
      }
      function S(t, e) {
        return (t.pendingLanes & ~(t.suspendedLanes & ~t.pingedLanes) & e) === 0;
      }
      function Q(t, e) {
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
      function Y() {
        var t = li;
        return li <<= 1, (li & 62914560) === 0 && (li = 4194304), t;
      }
      function J(t) {
        for (var e = [], l = 0; 31 > l; l++) e.push(t);
        return e;
      }
      function I(t, e) {
        t.pendingLanes |= e, e !== 268435456 && (t.suspendedLanes = 0, t.pingedLanes = 0, t.warmLanes = 0);
      }
      function w(t, e, l, o, u, m) {
        var _ = t.pendingLanes;
        t.pendingLanes = l, t.suspendedLanes = 0, t.pingedLanes = 0, t.warmLanes = 0, t.expiredLanes &= l, t.entangledLanes &= l, t.errorRecoveryDisabledLanes &= l, t.shellSuspendCounter = 0;
        var O = t.entanglements, $ = t.expirationTimes, P = t.hiddenUpdates;
        for (l = _ & ~l; 0 < l; ) {
          var at = 31 - He(l), et = 1 << at;
          O[at] = 0, $[at] = -1;
          var st = P[at];
          if (st !== null)
            for (P[at] = null, at = 0; at < st.length; at++) {
              var xt = st[at];
              xt !== null && (xt.lane &= -536870913);
            }
          l &= ~et;
        }
        o !== 0 && h(t, o, 0), m !== 0 && u === 0 && t.tag !== 0 && (t.suspendedLanes |= m & ~(_ & ~e));
      }
      function h(t, e, l) {
        t.pendingLanes |= e, t.suspendedLanes &= ~e;
        var o = 31 - He(e);
        t.entangledLanes |= e, t.entanglements[o] = t.entanglements[o] | 1073741824 | l & 261930;
      }
      function x(t, e) {
        var l = t.entangledLanes |= e;
        for (t = t.entanglements; l; ) {
          var o = 31 - He(l), u = 1 << o;
          u & e | t[o] & e && (t[o] |= e), l &= ~u;
        }
      }
      function N(t, e) {
        var l = e & -e;
        return l = (l & 42) !== 0 ? 1 : E(l), (l & (t.suspendedLanes | e)) !== 0 ? 0 : l;
      }
      function E(t) {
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
      function M(t) {
        return t &= -t, 2 < t ? 8 < t ? (t & 134217727) !== 0 ? 32 : 268435456 : 8 : 2;
      }
      function B(t) {
        if (typeof Z0 == "function" && J0(t), Ue && typeof Ue.setStrictMode == "function")
          try {
            Ue.setStrictMode(Yl, t);
          } catch {
          }
      }
      function X(t, e) {
        return t === e && (t !== 0 || 1 / t === 1 / e) || t !== t && e !== e;
      }
      function W(t) {
        if (Eo === void 0)
          try {
            throw Error();
          } catch (l) {
            var e = l.stack.trim().match(/\n( *(at )?)/);
            Eo = e && e[1] || "", zf = -1 < l.stack.indexOf(`
    at`) ? " (<anonymous>)" : -1 < l.stack.indexOf("@") ? "@unknown:0:0" : "";
          }
        return `
` + Eo + t + zf;
      }
      function R(t, e) {
        if (!t || No) return "";
        No = !0;
        var l = Error.prepareStackTrace;
        Error.prepareStackTrace = void 0;
        try {
          var o = {
            DetermineComponentFrameRoot: function() {
              try {
                if (e) {
                  var et = function() {
                    throw Error();
                  };
                  if (Object.defineProperty(et.prototype, "props", {
                    set: function() {
                      throw Error();
                    }
                  }), typeof Reflect == "object" && Reflect.construct) {
                    try {
                      Reflect.construct(et, []);
                    } catch (xt) {
                      var st = xt;
                    }
                    Reflect.construct(t, [], et);
                  } else {
                    try {
                      et.call();
                    } catch (xt) {
                      st = xt;
                    }
                    t.call(et.prototype);
                  }
                } else {
                  try {
                    throw Error();
                  } catch (xt) {
                    st = xt;
                  }
                  (et = t()) && typeof et.catch == "function" && et.catch(function() {
                  });
                }
              } catch (xt) {
                if (xt && st && typeof xt.stack == "string")
                  return [xt.stack, st.stack];
              }
              return [null, null];
            }
          };
          o.DetermineComponentFrameRoot.displayName = "DetermineComponentFrameRoot";
          var u = Object.getOwnPropertyDescriptor(
            o.DetermineComponentFrameRoot,
            "name"
          );
          u && u.configurable && Object.defineProperty(
            o.DetermineComponentFrameRoot,
            "name",
            { value: "DetermineComponentFrameRoot" }
          );
          var m = o.DetermineComponentFrameRoot(), _ = m[0], O = m[1];
          if (_ && O) {
            var $ = _.split(`
`), P = O.split(`
`);
            for (u = o = 0; o < $.length && !$[o].includes("DetermineComponentFrameRoot"); )
              o++;
            for (; u < P.length && !P[u].includes(
              "DetermineComponentFrameRoot"
            ); )
              u++;
            if (o === $.length || u === P.length)
              for (o = $.length - 1, u = P.length - 1; 1 <= o && 0 <= u && $[o] !== P[u]; )
                u--;
            for (; 1 <= o && 0 <= u; o--, u--)
              if ($[o] !== P[u]) {
                if (o !== 1 || u !== 1)
                  do
                    if (o--, u--, 0 > u || $[o] !== P[u]) {
                      var at = `
` + $[o].replace(" at new ", " at ");
                      return t.displayName && at.includes("<anonymous>") && (at = at.replace("<anonymous>", t.displayName)), at;
                    }
                  while (1 <= o && 0 <= u);
                break;
              }
          }
        } finally {
          No = !1, Error.prepareStackTrace = l;
        }
        return (l = t ? t.displayName || t.name : "") ? W(l) : "";
      }
      function j(t, e) {
        switch (t.tag) {
          case 26:
          case 27:
          case 5:
            return W(t.type);
          case 16:
            return W("Lazy");
          case 13:
            return t.child !== e && e !== null ? W("Suspense Fallback") : W("Suspense");
          case 19:
            return W("SuspenseList");
          case 0:
          case 15:
            return R(t.type, !1);
          case 11:
            return R(t.type.render, !1);
          case 1:
            return R(t.type, !0);
          case 31:
            return W("Activity");
          default:
            return "";
        }
      }
      function V(t) {
        try {
          var e = "", l = null;
          do
            e += j(t, l), l = t, t = t.return;
          while (t);
          return e;
        } catch (o) {
          return `
Error generating stack: ` + o.message + `
` + o.stack;
        }
      }
      function H(t, e) {
        if (typeof t == "object" && t !== null) {
          var l = Tf.get(t);
          return l !== void 0 ? l : (e = {
            value: t,
            source: e,
            stack: V(e)
          }, Tf.set(t, e), e);
        }
        return {
          value: t,
          source: e,
          stack: V(e)
        };
      }
      function q(t, e) {
        $a[Wa++] = Vl, $a[Wa++] = ii, ii = t, Vl = e;
      }
      function A(t, e, l) {
        Qe[Xe++] = pn, Qe[Xe++] = hn, Qe[Xe++] = Wn, Wn = t;
        var o = pn;
        t = hn;
        var u = 32 - He(o) - 1;
        o &= ~(1 << u), l += 1;
        var m = 32 - He(e) + u;
        if (30 < m) {
          var _ = u - u % 5;
          m = (o & (1 << _) - 1).toString(32), o >>= _, u -= _, pn = 1 << 32 - He(e) + u | l << u | o, hn = m + t;
        } else
          pn = 1 << m | l << u | o, hn = t;
      }
      function F(t) {
        t.return !== null && (q(t, 1), A(t, 1, 0));
      }
      function tt(t) {
        for (; t === ii; )
          ii = $a[--Wa], $a[Wa] = null, Vl = $a[--Wa], $a[Wa] = null;
        for (; t === Wn; )
          Wn = Qe[--Xe], Qe[Xe] = null, hn = Qe[--Xe], Qe[Xe] = null, pn = Qe[--Xe], Qe[Xe] = null;
      }
      function lt(t, e) {
        Qe[Xe++] = pn, Qe[Xe++] = hn, Qe[Xe++] = Wn, pn = e.id, hn = e.overflow, Wn = t;
      }
      function rt(t, e) {
        T(Fn, e), T(Kl, t), T(fe, null), t = gg(e), k(fe), T(fe, t);
      }
      function ft() {
        k(fe), k(Kl), k(Fn);
      }
      function St(t) {
        t.memoizedState !== null && T(si, t);
        var e = fe.current, l = bg(e, t.type);
        e !== l && (T(Kl, t), T(fe, l));
      }
      function Wt(t) {
        Kl.current === t && (k(fe), k(Kl)), si.current === t && (k(si), Mn ? Sa._currentValue = Qa : Sa._currentValue2 = Qa);
      }
      function bt(t) {
        var e = Error(
          s(
            418,
            1 < arguments.length && arguments[1] !== void 0 && arguments[1] ? "text" : "HTML",
            ""
          )
        );
        throw pa(H(e, t)), zo;
      }
      function on(t, e) {
        if (!xe) throw Error(s(175));
        b0(
          t.stateNode,
          t.type,
          t.memoizedProps,
          e,
          t
        ) || bt(t, !0);
      }
      function cn(t) {
        for (me = t.return; me; )
          switch (me.tag) {
            case 5:
            case 31:
            case 13:
              Ze = !1;
              return;
            case 27:
            case 3:
              Ze = !0;
              return;
            default:
              me = me.return;
          }
      }
      function Ee(t) {
        if (!xe || t !== me) return !1;
        if (!Ct) return cn(t), Ct = !0, !1;
        var e = t.tag;
        if (le ? e !== 3 && e !== 27 && (e !== 5 || pf(t.type) && !ei(t.type, t.memoizedProps)) && Yt && bt(t) : e !== 3 && (e !== 5 || pf(t.type) && !ei(t.type, t.memoizedProps)) && Yt && bt(t), cn(t), e === 13) {
          if (!xe) throw Error(s(316));
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(s(317));
          Yt = _0(t);
        } else if (e === 31) {
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(s(317));
          Yt = w0(t);
        } else
          Yt = le && e === 27 ? s0(
            t.type,
            Yt
          ) : me ? mf(t.stateNode) : null;
        return !0;
      }
      function Ne() {
        xe && (Yt = me = null, Ct = !1);
      }
      function je() {
        var t = In;
        return t !== null && (Ae === null ? Ae = t : Ae.push.apply(
          Ae,
          t
        ), In = null), t;
      }
      function pa(t) {
        In === null ? In = [t] : In.push(t);
      }
      function un(t, e, l) {
        Mn ? (T(oi, e._currentValue), e._currentValue = l) : (T(oi, e._currentValue2), e._currentValue2 = l);
      }
      function Ie(t) {
        var e = oi.current;
        Mn ? t._currentValue = e : t._currentValue2 = e, k(oi);
      }
      function qt(t, e, l) {
        for (; t !== null; ) {
          var o = t.alternate;
          if ((t.childLanes & e) !== e ? (t.childLanes |= e, o !== null && (o.childLanes |= e)) : o !== null && (o.childLanes & e) !== e && (o.childLanes |= e), t === l) break;
          t = t.return;
        }
      }
      function Sl(t, e, l, o) {
        var u = t.child;
        for (u !== null && (u.return = t); u !== null; ) {
          var m = u.dependencies;
          if (m !== null) {
            var _ = u.child;
            m = m.firstContext;
            t: for (; m !== null; ) {
              var O = m;
              m = u;
              for (var $ = 0; $ < e.length; $++)
                if (O.context === e[$]) {
                  m.lanes |= l, O = m.alternate, O !== null && (O.lanes |= l), qt(
                    m.return,
                    l,
                    t
                  ), o || (_ = null);
                  break t;
                }
              m = O.next;
            }
          } else if (u.tag === 18) {
            if (_ = u.return, _ === null) throw Error(s(341));
            _.lanes |= l, m = _.alternate, m !== null && (m.lanes |= l), qt(_, l, t), _ = null;
          } else _ = u.child;
          if (_ !== null) _.return = u;
          else
            for (_ = u; _ !== null; ) {
              if (_ === t) {
                _ = null;
                break;
              }
              if (u = _.sibling, u !== null) {
                u.return = _.return, _ = u;
                break;
              }
              _ = _.return;
            }
          u = _;
        }
      }
      function dn(t, e, l, o) {
        t = null;
        for (var u = e, m = !1; u !== null; ) {
          if (!m) {
            if ((u.flags & 524288) !== 0) m = !0;
            else if ((u.flags & 262144) !== 0) break;
          }
          if (u.tag === 10) {
            var _ = u.alternate;
            if (_ === null) throw Error(s(387));
            if (_ = _.memoizedProps, _ !== null) {
              var O = u.type;
              qe(u.pendingProps.value, _.value) || (t !== null ? t.push(O) : t = [O]);
            }
          } else if (u === si.current) {
            if (_ = u.alternate, _ === null) throw Error(s(387));
            _.memoizedState.memoizedState !== u.memoizedState.memoizedState && (t !== null ? t.push(Sa) : t = [Sa]);
          }
          u = u.return;
        }
        t !== null && Sl(
          e,
          t,
          l,
          o
        ), e.flags |= 262144;
      }
      function Ha(t) {
        for (t = t.firstContext; t !== null; ) {
          var e = t.context;
          if (!qe(
            Mn ? e._currentValue : e._currentValue2,
            t.memoizedValue
          ))
            return !0;
          t = t.next;
        }
        return !1;
      }
      function xn(t) {
        Ea = t, jn = null, t = t.dependencies, t !== null && (t.firstContext = null);
      }
      function Pt(t) {
        return ga(Ea, t);
      }
      function ha(t, e) {
        return Ea === null && xn(t), ga(t, e);
      }
      function ga(t, e) {
        var l = Mn ? e._currentValue : e._currentValue2;
        if (e = { context: e, memoizedValue: l, next: null }, jn === null) {
          if (t === null) throw Error(s(308));
          jn = e, t.dependencies = { lanes: 0, firstContext: e }, t.flags |= 524288;
        } else jn = jn.next = e;
        return l;
      }
      function wn() {
        return {
          controller: new W0(),
          data: /* @__PURE__ */ new Map(),
          refCount: 0
        };
      }
      function ze(t) {
        t.refCount--, t.refCount === 0 && F0(I0, function() {
          t.controller.abort();
        });
      }
      function _n() {
      }
      function Oe(t) {
        t !== Fa && t.next === null && (Fa === null ? ci = Fa = t : Fa = Fa.next = t), ui = !0, To || (To = !0, cs());
      }
      function Gn(t, e) {
        if (!Co && ui) {
          Co = !0;
          do
            for (var l = !1, o = ci; o !== null; ) {
              if (t !== 0) {
                var u = o.pendingLanes;
                if (u === 0) var m = 0;
                else {
                  var _ = o.suspendedLanes, O = o.pingedLanes;
                  m = (1 << 31 - He(42 | t) + 1) - 1, m &= u & ~(_ & ~O), m = m & 201326741 ? m & 201326741 | 1 : m ? m | 2 : 0;
                }
                m !== 0 && (l = !0, zr(o, m));
              } else
                m = Tt, m = G(
                  o,
                  o === Bt ? m : 0,
                  o.cancelPendingCommit !== null || o.timeoutHandle !== ka
                ), (m & 3) === 0 || S(o, m) || (l = !0, zr(o, m));
              o = o.next;
            }
          while (l);
          Co = !1;
        }
      }
      function Sr() {
        kn();
      }
      function kn() {
        ui = To = !1;
        var t = 0;
        Na !== 0 && Ng() && (t = Na);
        for (var e = Ce(), l = null, o = ci; o !== null; ) {
          var u = o.next, m = Er(o, e);
          m === 0 ? (o.next = null, l === null ? ci = u : l.next = u, u === null && (Fa = l)) : (l = o, (t !== 0 || (m & 3) !== 0) && (ui = !0)), o = u;
        }
        re !== 0 && re !== 5 || Gn(t), Na !== 0 && (Na = 0);
      }
      function Er(t, e) {
        for (var l = t.suspendedLanes, o = t.pingedLanes, u = t.expirationTimes, m = t.pendingLanes & -62914561; 0 < m; ) {
          var _ = 31 - He(m), O = 1 << _, $ = u[_];
          $ === -1 ? ((O & l) === 0 || (O & o) !== 0) && (u[_] = Q(O, e)) : $ <= e && (t.expiredLanes |= O), m &= ~O;
        }
        if (e = Bt, l = Tt, l = G(
          t,
          t === e ? l : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== ka
        ), o = t.callbackNode, l === 0 || t === e && (Rt === 2 || Rt === 9) || t.cancelPendingCommit !== null)
          return o !== null && o !== null && ko(o), t.callbackNode = null, t.callbackPriority = 0;
        if ((l & 3) === 0 || S(t, l)) {
          if (e = l & -l, e === t.callbackPriority) return e;
          switch (o !== null && ko(o), M(l)) {
            case 2:
            case 8:
              l = Q0;
              break;
            case 32:
              l = So;
              break;
            case 268435456:
              l = X0;
              break;
            default:
              l = So;
          }
          return o = Nr.bind(null, t), l = ri(l, o), t.callbackPriority = e, t.callbackNode = l, e;
        }
        return o !== null && o !== null && ko(o), t.callbackPriority = 2, t.callbackNode = null, 2;
      }
      function Nr(t, e) {
        if (re !== 0 && re !== 5)
          return t.callbackNode = null, t.callbackPriority = 0, null;
        var l = t.callbackNode;
        if (Ul() && t.callbackNode !== l)
          return null;
        var o = Tt;
        return o = G(
          t,
          t === Bt ? o : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== ka
        ), o === 0 ? null : (zd(t, o, e), Er(t, Ce()), t.callbackNode != null && t.callbackNode === l ? Nr.bind(null, t) : null);
      }
      function zr(t, e) {
        if (Ul()) return null;
        zd(t, e, !0);
      }
      function cs() {
        Og ? Rg(function() {
          (Nt & 6) !== 0 ? ri(
            Ef,
            Sr
          ) : kn();
        }) : ri(
          Ef,
          Sr
        );
      }
      function El() {
        if (Na === 0) {
          var t = Ia;
          t === 0 && (t = ni, ni <<= 1, (ni & 261888) === 0 && (ni = 256)), Na = t;
        }
        return Na;
      }
      function us(t, e) {
        if (Ql === null) {
          var l = Ql = [];
          Mo = 0, Ia = El(), Pa = {
            status: "pending",
            value: void 0,
            then: function(o) {
              l.push(o);
            }
          };
        }
        return Mo++, e.then(Tr, Tr), e;
      }
      function Tr() {
        if (--Mo === 0 && Ql !== null) {
          Pa !== null && (Pa.status = "fulfilled");
          var t = Ql;
          Ql = null, Ia = 0, Pa = null;
          for (var e = 0; e < t.length; e++) (0, t[e])();
        }
      }
      function ds(t, e) {
        var l = [], o = {
          status: "pending",
          value: null,
          reason: null,
          then: function(u) {
            l.push(u);
          }
        };
        return t.then(
          function() {
            o.status = "fulfilled", o.value = e;
            for (var u = 0; u < l.length; u++) (0, l[u])(e);
          },
          function(u) {
            for (o.status = "rejected", o.reason = u, u = 0; u < l.length; u++)
              (0, l[u])(void 0);
          }
        ), o;
      }
      function Nl() {
        var t = za.current;
        return t !== null ? t : Bt.pooledCache;
      }
      function Ua(t, e) {
        e === null ? T(za, za.current) : T(za, e.pool);
      }
      function Cr() {
        var t = Nl();
        return t === null ? null : {
          parent: Mn ? Vt._currentValue : Vt._currentValue2,
          pool: t
        };
      }
      function ba(t, e) {
        if (qe(t, e)) return !0;
        if (typeof t != "object" || t === null || typeof e != "object" || e === null)
          return !1;
        var l = Object.keys(t), o = Object.keys(e);
        if (l.length !== o.length) return !1;
        for (o = 0; o < l.length; o++) {
          var u = l[o];
          if (!$0.call(e, u) || !qe(t[u], e[u]))
            return !1;
        }
        return !0;
      }
      function it(t) {
        return t = t.status, t === "fulfilled" || t === "rejected";
      }
      function _t(t, e, l) {
        switch (l = t[l], l === void 0 ? t.push(e) : l !== e && (e.then(_n, _n), e = l), e.status) {
          case "fulfilled":
            return e.value;
          case "rejected":
            throw t = e.reason, Sn(t), t;
          default:
            if (typeof e.status == "string") e.then(_n, _n);
            else {
              if (t = Bt, t !== null && 100 < t.shellSuspendCounter)
                throw Error(s(482));
              t = e, t.status = "pending", t.then(
                function(o) {
                  if (e.status === "pending") {
                    var u = e;
                    u.status = "fulfilled", u.value = o;
                  }
                },
                function(o) {
                  if (e.status === "pending") {
                    var u = e;
                    u.status = "rejected", u.reason = o;
                  }
                }
              );
            }
            switch (e.status) {
              case "fulfilled":
                return e.value;
              case "rejected":
                throw t = e.reason, Sn(t), t;
            }
            throw Ta = e, tl;
        }
      }
      function vt(t) {
        try {
          var e = t._init;
          return e(t._payload);
        } catch (l) {
          throw l !== null && typeof l == "object" && typeof l.then == "function" ? (Ta = l, tl) : l;
        }
      }
      function Gt() {
        if (Ta === null) throw Error(s(459));
        var t = Ta;
        return Ta = null, t;
      }
      function Sn(t) {
        if (t === tl || t === di)
          throw Error(s(483));
      }
      function Zt(t) {
        var e = Xl;
        return Xl += 1, el === null && (el = []), _t(el, t, e);
      }
      function Pe(t, e) {
        e = e.props.ref, t.ref = e !== void 0 ? e : null;
      }
      function Mr(t, e) {
        throw e.$$typeof === dg ? Error(s(525)) : (t = Object.prototype.toString.call(e), Error(
          s(
            31,
            t === "[object Object]" ? "object with keys {" + Object.keys(e).join(", ") + "}" : t
          )
        ));
      }
      function Ic(t) {
        function e(K, U) {
          if (t) {
            var Z = K.deletions;
            Z === null ? (K.deletions = [U], K.flags |= 16) : Z.push(U);
          }
        }
        function l(K, U) {
          if (!t) return null;
          for (; U !== null; )
            e(K, U), U = U.sibling;
          return null;
        }
        function o(K) {
          for (var U = /* @__PURE__ */ new Map(); K !== null; )
            K.key !== null ? U.set(K.key, K) : U.set(K.index, K), K = K.sibling;
          return U;
        }
        function u(K, U) {
          return K = Cn(K, U), K.index = 0, K.sibling = null, K;
        }
        function m(K, U, Z) {
          return K.index = Z, t ? (Z = K.alternate, Z !== null ? (Z = Z.index, Z < U ? (K.flags |= 67108866, U) : Z) : (K.flags |= 67108866, U)) : (K.flags |= 1048576, U);
        }
        function _(K) {
          return t && K.alternate === null && (K.flags |= 67108866), K;
        }
        function O(K, U, Z, nt) {
          return U === null || U.tag !== 6 ? (U = io(Z, K.mode, nt), U.return = K, U) : (U = u(U, Z), U.return = K, U);
        }
        function $(K, U, Z, nt) {
          var pt = Z.type;
          return pt === Ka ? at(
            K,
            U,
            Z.props.children,
            nt,
            Z.key
          ) : U !== null && (U.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === $n && vt(pt) === U.type) ? (U = u(U, Z.props), Pe(U, Z), U.return = K, U) : (U = Ir(
            Z.type,
            Z.key,
            Z.props,
            null,
            K.mode,
            nt
          ), Pe(U, Z), U.return = K, U);
        }
        function P(K, U, Z, nt) {
          return U === null || U.tag !== 4 || U.stateNode.containerInfo !== Z.containerInfo || U.stateNode.implementation !== Z.implementation ? (U = so(Z, K.mode, nt), U.return = K, U) : (U = u(U, Z.children || []), U.return = K, U);
        }
        function at(K, U, Z, nt, pt) {
          return U === null || U.tag !== 7 ? (U = _a(
            Z,
            K.mode,
            nt,
            pt
          ), U.return = K, U) : (U = u(U, Z), U.return = K, U);
        }
        function et(K, U, Z) {
          if (typeof U == "string" && U !== "" || typeof U == "number" || typeof U == "bigint")
            return U = io(
              "" + U,
              K.mode,
              Z
            ), U.return = K, U;
          if (typeof U == "object" && U !== null) {
            switch (U.$$typeof) {
              case Pr:
                return Z = Ir(
                  U.type,
                  U.key,
                  U.props,
                  null,
                  K.mode,
                  Z
                ), Pe(Z, U), Z.return = K, Z;
              case Va:
                return U = so(
                  U,
                  K.mode,
                  Z
                ), U.return = K, U;
              case $n:
                return U = vt(U), et(K, U, Z);
            }
            if (ti(U) || v(U))
              return U = _a(
                U,
                K.mode,
                Z,
                null
              ), U.return = K, U;
            if (typeof U.then == "function")
              return et(K, Zt(U), Z);
            if (U.$$typeof === Jn)
              return et(
                K,
                ha(K, U),
                Z
              );
            Mr(K, U);
          }
          return null;
        }
        function st(K, U, Z, nt) {
          var pt = U !== null ? U.key : null;
          if (typeof Z == "string" && Z !== "" || typeof Z == "number" || typeof Z == "bigint")
            return pt !== null ? null : O(K, U, "" + Z, nt);
          if (typeof Z == "object" && Z !== null) {
            switch (Z.$$typeof) {
              case Pr:
                return Z.key === pt ? $(K, U, Z, nt) : null;
              case Va:
                return Z.key === pt ? P(K, U, Z, nt) : null;
              case $n:
                return Z = vt(Z), st(K, U, Z, nt);
            }
            if (ti(Z) || v(Z))
              return pt !== null ? null : at(K, U, Z, nt, null);
            if (typeof Z.then == "function")
              return st(
                K,
                U,
                Zt(Z),
                nt
              );
            if (Z.$$typeof === Jn)
              return st(
                K,
                U,
                ha(K, Z),
                nt
              );
            Mr(K, Z);
          }
          return null;
        }
        function xt(K, U, Z, nt, pt) {
          if (typeof nt == "string" && nt !== "" || typeof nt == "number" || typeof nt == "bigint")
            return K = K.get(Z) || null, O(U, K, "" + nt, pt);
          if (typeof nt == "object" && nt !== null) {
            switch (nt.$$typeof) {
              case Pr:
                return K = K.get(
                  nt.key === null ? Z : nt.key
                ) || null, $(U, K, nt, pt);
              case Va:
                return K = K.get(
                  nt.key === null ? Z : nt.key
                ) || null, P(U, K, nt, pt);
              case $n:
                return nt = vt(nt), xt(
                  K,
                  U,
                  Z,
                  nt,
                  pt
                );
            }
            if (ti(nt) || v(nt))
              return K = K.get(Z) || null, at(U, K, nt, pt, null);
            if (typeof nt.then == "function")
              return xt(
                K,
                U,
                Z,
                Zt(nt),
                pt
              );
            if (nt.$$typeof === Jn)
              return xt(
                K,
                U,
                Z,
                ha(U, nt),
                pt
              );
            Mr(U, nt);
          }
          return null;
        }
        function pe(K, U, Z, nt) {
          for (var pt = null, Kt = null, gt = U, At = U = 0, ue = null; gt !== null && At < Z.length; At++) {
            gt.index > At ? (ue = gt, gt = null) : ue = gt.sibling;
            var jt = st(
              K,
              gt,
              Z[At],
              nt
            );
            if (jt === null) {
              gt === null && (gt = ue);
              break;
            }
            t && gt && jt.alternate === null && e(K, gt), U = m(jt, U, At), Kt === null ? pt = jt : Kt.sibling = jt, Kt = jt, gt = ue;
          }
          if (At === Z.length)
            return l(K, gt), Ct && q(K, At), pt;
          if (gt === null) {
            for (; At < Z.length; At++)
              gt = et(K, Z[At], nt), gt !== null && (U = m(
                gt,
                U,
                At
              ), Kt === null ? pt = gt : Kt.sibling = gt, Kt = gt);
            return Ct && q(K, At), pt;
          }
          for (gt = o(gt); At < Z.length; At++)
            ue = xt(
              gt,
              K,
              At,
              Z[At],
              nt
            ), ue !== null && (t && ue.alternate !== null && gt.delete(
              ue.key === null ? At : ue.key
            ), U = m(
              ue,
              U,
              At
            ), Kt === null ? pt = ue : Kt.sibling = ue, Kt = ue);
          return t && gt.forEach(function(la) {
            return e(K, la);
          }), Ct && q(K, At), pt;
        }
        function Pl(K, U, Z, nt) {
          if (Z == null) throw Error(s(151));
          for (var pt = null, Kt = null, gt = U, At = U = 0, ue = null, jt = Z.next(); gt !== null && !jt.done; At++, jt = Z.next()) {
            gt.index > At ? (ue = gt, gt = null) : ue = gt.sibling;
            var la = st(K, gt, jt.value, nt);
            if (la === null) {
              gt === null && (gt = ue);
              break;
            }
            t && gt && la.alternate === null && e(K, gt), U = m(la, U, At), Kt === null ? pt = la : Kt.sibling = la, Kt = la, gt = ue;
          }
          if (jt.done)
            return l(K, gt), Ct && q(K, At), pt;
          if (gt === null) {
            for (; !jt.done; At++, jt = Z.next())
              jt = et(K, jt.value, nt), jt !== null && (U = m(
                jt,
                U,
                At
              ), Kt === null ? pt = jt : Kt.sibling = jt, Kt = jt);
            return Ct && q(K, At), pt;
          }
          for (gt = o(gt); !jt.done; At++, jt = Z.next())
            jt = xt(
              gt,
              K,
              At,
              jt.value,
              nt
            ), jt !== null && (t && jt.alternate !== null && gt.delete(jt.key === null ? At : jt.key), U = m(jt, U, At), Kt === null ? pt = jt : Kt.sibling = jt, Kt = jt);
          return t && gt.forEach(function(nb) {
            return e(K, nb);
          }), Ct && q(K, At), pt;
        }
        function ja(K, U, Z, nt) {
          if (typeof Z == "object" && Z !== null && Z.type === Ka && Z.key === null && (Z = Z.props.children), typeof Z == "object" && Z !== null) {
            switch (Z.$$typeof) {
              case Pr:
                t: {
                  for (var pt = Z.key; U !== null; ) {
                    if (U.key === pt) {
                      if (pt = Z.type, pt === Ka) {
                        if (U.tag === 7) {
                          l(
                            K,
                            U.sibling
                          ), nt = u(
                            U,
                            Z.props.children
                          ), nt.return = K, K = nt;
                          break t;
                        }
                      } else if (U.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === $n && vt(pt) === U.type) {
                        l(
                          K,
                          U.sibling
                        ), nt = u(U, Z.props), Pe(nt, Z), nt.return = K, K = nt;
                        break t;
                      }
                      l(K, U);
                      break;
                    } else e(K, U);
                    U = U.sibling;
                  }
                  Z.type === Ka ? (nt = _a(
                    Z.props.children,
                    K.mode,
                    nt,
                    Z.key
                  ), nt.return = K, K = nt) : (nt = Ir(
                    Z.type,
                    Z.key,
                    Z.props,
                    null,
                    K.mode,
                    nt
                  ), Pe(nt, Z), nt.return = K, K = nt);
                }
                return _(K);
              case Va:
                t: {
                  for (pt = Z.key; U !== null; ) {
                    if (U.key === pt)
                      if (U.tag === 4 && U.stateNode.containerInfo === Z.containerInfo && U.stateNode.implementation === Z.implementation) {
                        l(
                          K,
                          U.sibling
                        ), nt = u(
                          U,
                          Z.children || []
                        ), nt.return = K, K = nt;
                        break t;
                      } else {
                        l(K, U);
                        break;
                      }
                    else e(K, U);
                    U = U.sibling;
                  }
                  nt = so(Z, K.mode, nt), nt.return = K, K = nt;
                }
                return _(K);
              case $n:
                return Z = vt(Z), ja(
                  K,
                  U,
                  Z,
                  nt
                );
            }
            if (ti(Z))
              return pe(
                K,
                U,
                Z,
                nt
              );
            if (v(Z)) {
              if (pt = v(Z), typeof pt != "function")
                throw Error(s(150));
              return Z = pt.call(Z), Pl(
                K,
                U,
                Z,
                nt
              );
            }
            if (typeof Z.then == "function")
              return ja(
                K,
                U,
                Zt(Z),
                nt
              );
            if (Z.$$typeof === Jn)
              return ja(
                K,
                U,
                ha(K, Z),
                nt
              );
            Mr(K, Z);
          }
          return typeof Z == "string" && Z !== "" || typeof Z == "number" || typeof Z == "bigint" ? (Z = "" + Z, U !== null && U.tag === 6 ? (l(K, U.sibling), nt = u(U, Z), nt.return = K, K = nt) : (l(K, U), nt = io(Z, K.mode, nt), nt.return = K, K = nt), _(K)) : l(K, U);
        }
        return function(K, U, Z, nt) {
          try {
            Xl = 0;
            var pt = ja(
              K,
              U,
              Z,
              nt
            );
            return el = null, pt;
          } catch (gt) {
            if (gt === tl || gt === di) throw gt;
            var Kt = r(29, gt, null, K.mode);
            return Kt.lanes = nt, Kt.return = K, Kt;
          } finally {
          }
        };
      }
      function Ar() {
        for (var t = nl, e = jo = nl = 0; e < t; ) {
          var l = Je[e];
          Je[e++] = null;
          var o = Je[e];
          Je[e++] = null;
          var u = Je[e];
          Je[e++] = null;
          var m = Je[e];
          if (Je[e++] = null, o !== null && u !== null) {
            var _ = o.pending;
            _ === null ? u.next = u : (u.next = _.next, _.next = u), o.pending = u;
          }
          m !== 0 && Pc(l, u, m);
        }
      }
      function jr(t, e, l, o) {
        Je[nl++] = t, Je[nl++] = e, Je[nl++] = l, Je[nl++] = o, jo |= o, t.lanes |= o, t = t.alternate, t !== null && (t.lanes |= o);
      }
      function fs(t, e, l, o) {
        return jr(t, e, l, o), Or(t);
      }
      function va(t, e) {
        return jr(t, null, null, e), Or(t);
      }
      function Pc(t, e, l) {
        t.lanes |= l;
        var o = t.alternate;
        o !== null && (o.lanes |= l);
        for (var u = !1, m = t.return; m !== null; )
          m.childLanes |= l, o = m.alternate, o !== null && (o.childLanes |= l), m.tag === 22 && (t = m.stateNode, t === null || t._visibility & 1 || (u = !0)), t = m, m = m.return;
        return t.tag === 3 ? (m = t.stateNode, u && e !== null && (u = 31 - He(l), t = m.hiddenUpdates, o = t[u], o === null ? t[u] = [e] : o.push(e), e.lane = l | 536870912), m) : null;
      }
      function Or(t) {
        if (50 < Il)
          throw Il = 0, Ko = null, Error(s(185));
        for (var e = t.return; e !== null; )
          t = e, e = t.return;
        return t.tag === 3 ? t.stateNode : null;
      }
      function ms(t) {
        t.updateQueue = {
          baseState: t.memoizedState,
          firstBaseUpdate: null,
          lastBaseUpdate: null,
          shared: { pending: null, lanes: 0, hiddenCallbacks: null },
          callbacks: null
        };
      }
      function ps(t, e) {
        t = t.updateQueue, e.updateQueue === t && (e.updateQueue = {
          baseState: t.baseState,
          firstBaseUpdate: t.firstBaseUpdate,
          lastBaseUpdate: t.lastBaseUpdate,
          shared: t.shared,
          callbacks: null
        });
      }
      function Yn(t) {
        return { lane: t, tag: 0, payload: null, callback: null, next: null };
      }
      function Vn(t, e, l) {
        var o = t.updateQueue;
        if (o === null) return null;
        if (o = o.shared, (Nt & 2) !== 0) {
          var u = o.pending;
          return u === null ? e.next = e : (e.next = u.next, u.next = e), o.pending = e, e = Or(t), Pc(t, null, l), e;
        }
        return jr(t, o, e, l), Or(t);
      }
      function zl(t, e, l) {
        if (e = e.updateQueue, e !== null && (e = e.shared, (l & 4194048) !== 0)) {
          var o = e.lanes;
          o &= t.pendingLanes, l |= o, e.lanes = l, x(t, l);
        }
      }
      function hs(t, e) {
        var l = t.updateQueue, o = t.alternate;
        if (o !== null && (o = o.updateQueue, l === o)) {
          var u = null, m = null;
          if (l = l.firstBaseUpdate, l !== null) {
            do {
              var _ = {
                lane: l.lane,
                tag: l.tag,
                payload: l.payload,
                callback: null,
                next: null
              };
              m === null ? u = m = _ : m = m.next = _, l = l.next;
            } while (l !== null);
            m === null ? u = m = e : m = m.next = e;
          } else u = m = e;
          l = {
            baseState: o.baseState,
            firstBaseUpdate: u,
            lastBaseUpdate: m,
            shared: o.shared,
            callbacks: o.callbacks
          }, t.updateQueue = l;
          return;
        }
        t = l.lastBaseUpdate, t === null ? l.firstBaseUpdate = e : t.next = e, l.lastBaseUpdate = e;
      }
      function Tl() {
        if (Oo) {
          var t = Pa;
          if (t !== null) throw t;
        }
      }
      function Cl(t, e, l, o) {
        Oo = !1;
        var u = t.updateQueue;
        Pn = !1;
        var m = u.firstBaseUpdate, _ = u.lastBaseUpdate, O = u.shared.pending;
        if (O !== null) {
          u.shared.pending = null;
          var $ = O, P = $.next;
          $.next = null, _ === null ? m = P : _.next = P, _ = $;
          var at = t.alternate;
          at !== null && (at = at.updateQueue, O = at.lastBaseUpdate, O !== _ && (O === null ? at.firstBaseUpdate = P : O.next = P, at.lastBaseUpdate = $));
        }
        if (m !== null) {
          var et = u.baseState;
          _ = 0, at = P = $ = null, O = m;
          do {
            var st = O.lane & -536870913, xt = st !== O.lane;
            if (xt ? (Tt & st) === st : (o & st) === st) {
              st !== 0 && st === Ia && (Oo = !0), at !== null && (at = at.next = {
                lane: 0,
                tag: O.tag,
                payload: O.payload,
                callback: null,
                next: null
              });
              t: {
                var pe = t, Pl = O;
                st = e;
                var ja = l;
                switch (Pl.tag) {
                  case 1:
                    if (pe = Pl.payload, typeof pe == "function") {
                      et = pe.call(
                        ja,
                        et,
                        st
                      );
                      break t;
                    }
                    et = pe;
                    break t;
                  case 3:
                    pe.flags = pe.flags & -65537 | 128;
                  case 0:
                    if (pe = Pl.payload, st = typeof pe == "function" ? pe.call(ja, et, st) : pe, st == null) break t;
                    et = co({}, et, st);
                    break t;
                  case 2:
                    Pn = !0;
                }
              }
              st = O.callback, st !== null && (t.flags |= 64, xt && (t.flags |= 8192), xt = u.callbacks, xt === null ? u.callbacks = [st] : xt.push(st));
            } else
              xt = {
                lane: st,
                tag: O.tag,
                payload: O.payload,
                callback: O.callback,
                next: null
              }, at === null ? (P = at = xt, $ = et) : at = at.next = xt, _ |= st;
            if (O = O.next, O === null) {
              if (O = u.shared.pending, O === null)
                break;
              xt = O, O = xt.next, xt.next = null, u.lastBaseUpdate = xt, u.shared.pending = null;
            }
          } while (!0);
          at === null && ($ = et), u.baseState = $, u.firstBaseUpdate = P, u.lastBaseUpdate = at, m === null && (u.shared.lanes = 0), ea |= _, t.lanes = _, t.memoizedState = et;
        }
      }
      function tu(t, e) {
        if (typeof t != "function")
          throw Error(s(191, t));
        t.call(e);
      }
      function eu(t, e) {
        var l = t.callbacks;
        if (l !== null)
          for (t.callbacks = null, t = 0; t < l.length; t++)
            tu(l[t], e);
      }
      function nu(t, e) {
        t = Dn, T(mi, t), T(al, e), Dn = t | e.baseLanes;
      }
      function gs() {
        T(mi, Dn), T(al, al.current);
      }
      function bs() {
        Dn = mi.current, k(al), k(mi);
      }
      function Kn(t) {
        var e = t.alternate;
        T(It, It.current & 1), T(Le, t), $e === null && (e === null || al.current !== null || e.memoizedState !== null) && ($e = t);
      }
      function vs(t) {
        T(It, It.current), T(Le, t), $e === null && ($e = t);
      }
      function au(t) {
        t.tag === 22 ? (T(It, It.current), T(Le, t), $e === null && ($e = t)) : Qn();
      }
      function Qn() {
        T(It, It.current), T(Le, Le.current);
      }
      function Re(t) {
        k(Le), $e === t && ($e = null), k(It);
      }
      function Rr(t) {
        for (var e = t; e !== null; ) {
          if (e.tag === 13) {
            var l = e.memoizedState;
            if (l !== null && (l = l.dehydrated, l === null || yo(l) || xo(l)))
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
        throw Error(s(321));
      }
      function ys(t, e) {
        if (e === null) return !1;
        for (var l = 0; l < e.length && l < t.length; l++)
          if (!qe(t[l], e[l])) return !1;
        return !0;
      }
      function xs(t, e, l, o, u, m) {
        return On = m, wt = e, e.memoizedState = null, e.updateQueue = null, e.lanes = 0, mt.H = t === null || t.memoizedState === null ? Af : Ro, Ma = !1, m = l(o, u), Ma = !1, ll && (m = ru(
          e,
          l,
          o,
          u
        )), lu(t), m;
      }
      function lu(t) {
        mt.H = Jl;
        var e = Dt !== null && Dt.next !== null;
        if (On = 0, te = Dt = wt = null, pi = !1, Zl = 0, rl = null, e) throw Error(s(300));
        t === null || ee || (t = t.dependencies, t !== null && Ha(t) && (ee = !0));
      }
      function ru(t, e, l, o) {
        wt = t;
        var u = 0;
        do {
          if (ll && (rl = null), Zl = 0, ll = !1, 25 <= u) throw Error(s(301));
          if (u += 1, te = Dt = null, t.updateQueue != null) {
            var m = t.updateQueue;
            m.lastEffect = null, m.events = null, m.stores = null, m.memoCache != null && (m.memoCache.index = 0);
          }
          mt.H = jf, m = e(l, o);
        } while (ll);
        return m;
      }
      function Gh() {
        var t = mt.H, e = t.useState()[0];
        return e = typeof e.then == "function" ? Ml(e) : e, t = t.useState()[0], (Dt !== null ? Dt.memoizedState : null) !== t && (wt.flags |= 1024), e;
      }
      function ws() {
        var t = hi !== 0;
        return hi = 0, t;
      }
      function _s(t, e, l) {
        e.updateQueue = t.updateQueue, e.flags &= -2053, t.lanes &= ~l;
      }
      function ks(t) {
        if (pi) {
          for (t = t.memoizedState; t !== null; ) {
            var e = t.queue;
            e !== null && (e.pending = null), t = t.next;
          }
          pi = !1;
        }
        On = 0, te = Dt = wt = null, ll = !1, Zl = hi = 0, rl = null;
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
            throw wt.alternate === null ? Error(s(467)) : Error(s(310));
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
      function Dr() {
        return { lastEffect: null, events: null, stores: null, memoCache: null };
      }
      function Ml(t) {
        var e = Zl;
        return Zl += 1, rl === null && (rl = []), t = _t(rl, t, e), e = wt, (te === null ? e.memoizedState : te.next) === null && (e = e.alternate, mt.H = e === null || e.memoizedState === null ? Af : Ro), t;
      }
      function Br(t) {
        if (t !== null && typeof t == "object") {
          if (typeof t.then == "function") return Ml(t);
          if (t.$$typeof === Jn) return Pt(t);
        }
        throw Error(s(438, String(t)));
      }
      function Ss(t) {
        var e = null, l = wt.updateQueue;
        if (l !== null && (e = l.memoCache), e == null) {
          var o = wt.alternate;
          o !== null && (o = o.updateQueue, o !== null && (o = o.memoCache, o != null && (e = {
            data: o.data.map(function(u) {
              return u.slice();
            }),
            index: 0
          })));
        }
        if (e == null && (e = { data: [], index: 0 }), l === null && (l = Dr(), wt.updateQueue = l), l.memoCache = e, l = e.data[e.index], l === void 0)
          for (l = e.data[e.index] = Array(t), o = 0; o < t; o++)
            l[o] = fg;
        return e.index++, l;
      }
      function En(t, e) {
        return typeof e == "function" ? e(t) : e;
      }
      function Hr(t) {
        var e = Ft();
        return Es(e, Dt, t);
      }
      function Es(t, e, l) {
        var o = t.queue;
        if (o === null) throw Error(s(311));
        o.lastRenderedReducer = l;
        var u = t.baseQueue, m = o.pending;
        if (m !== null) {
          if (u !== null) {
            var _ = u.next;
            u.next = m.next, m.next = _;
          }
          e.baseQueue = u = m, o.pending = null;
        }
        if (m = t.baseState, u === null) t.memoizedState = m;
        else {
          e = u.next;
          var O = _ = null, $ = null, P = e, at = !1;
          do {
            var et = P.lane & -536870913;
            if (et !== P.lane ? (Tt & et) === et : (On & et) === et) {
              var st = P.revertLane;
              if (st === 0)
                $ !== null && ($ = $.next = {
                  lane: 0,
                  revertLane: 0,
                  gesture: null,
                  action: P.action,
                  hasEagerState: P.hasEagerState,
                  eagerState: P.eagerState,
                  next: null
                }), et === Ia && (at = !0);
              else if ((On & st) === st) {
                P = P.next, st === Ia && (at = !0);
                continue;
              } else
                et = {
                  lane: 0,
                  revertLane: P.revertLane,
                  gesture: null,
                  action: P.action,
                  hasEagerState: P.hasEagerState,
                  eagerState: P.eagerState,
                  next: null
                }, $ === null ? (O = $ = et, _ = m) : $ = $.next = et, wt.lanes |= st, ea |= st;
              et = P.action, Ma && l(m, et), m = P.hasEagerState ? P.eagerState : l(m, et);
            } else
              st = {
                lane: et,
                revertLane: P.revertLane,
                gesture: P.gesture,
                action: P.action,
                hasEagerState: P.hasEagerState,
                eagerState: P.eagerState,
                next: null
              }, $ === null ? (O = $ = st, _ = m) : $ = $.next = st, wt.lanes |= et, ea |= et;
            P = P.next;
          } while (P !== null && P !== e);
          if ($ === null ? _ = m : $.next = O, !qe(m, t.memoizedState) && (ee = !0, at && (l = Pa, l !== null)))
            throw l;
          t.memoizedState = m, t.baseState = _, t.baseQueue = $, o.lastRenderedState = m;
        }
        return u === null && (o.lanes = 0), [t.memoizedState, o.dispatch];
      }
      function Ns(t) {
        var e = Ft(), l = e.queue;
        if (l === null) throw Error(s(311));
        l.lastRenderedReducer = t;
        var o = l.dispatch, u = l.pending, m = e.memoizedState;
        if (u !== null) {
          l.pending = null;
          var _ = u = u.next;
          do
            m = t(m, _.action), _ = _.next;
          while (_ !== u);
          qe(m, e.memoizedState) || (ee = !0), e.memoizedState = m, e.baseQueue === null && (e.baseState = m), l.lastRenderedState = m;
        }
        return [m, o];
      }
      function iu(t, e, l) {
        var o = wt, u = Ft(), m = Ct;
        if (m) {
          if (l === void 0)
            throw Error(s(407));
          l = l();
        } else l = e();
        var _ = !qe(
          (Dt || u).memoizedState,
          l
        );
        if (_ && (u.memoizedState = l, ee = !0), u = u.queue, Cs(cu.bind(null, o, u, t), [
          t
        ]), u.getSnapshot !== e || _ || te !== null && te.memoizedState.tag & 1) {
          if (o.flags |= 2048, qa(
            9,
            { destroy: void 0 },
            ou.bind(
              null,
              o,
              u,
              l,
              e
            ),
            null
          ), Bt === null) throw Error(s(349));
          m || (On & 127) !== 0 || su(o, e, l);
        }
        return l;
      }
      function su(t, e, l) {
        t.flags |= 16384, t = { getSnapshot: e, value: l }, e = wt.updateQueue, e === null ? (e = Dr(), wt.updateQueue = e, e.stores = [t]) : (l = e.stores, l === null ? e.stores = [t] : l.push(t));
      }
      function ou(t, e, l, o) {
        e.value = l, e.getSnapshot = o, uu(e) && du(t);
      }
      function cu(t, e, l) {
        return l(function() {
          uu(e) && du(t);
        });
      }
      function uu(t) {
        var e = t.getSnapshot;
        t = t.value;
        try {
          var l = e();
          return !qe(t, l);
        } catch {
          return !0;
        }
      }
      function du(t) {
        var e = va(t, 2);
        e !== null && Te(e, t, 2);
      }
      function zs(t) {
        var e = _e();
        if (typeof t == "function") {
          var l = t;
          if (t = l(), Ma) {
            B(!0);
            try {
              l();
            } finally {
              B(!1);
            }
          }
        }
        return e.memoizedState = e.baseState = t, e.queue = {
          pending: null,
          lanes: 0,
          dispatch: null,
          lastRenderedReducer: En,
          lastRenderedState: t
        }, e;
      }
      function fu(t, e, l, o) {
        return t.baseState = l, Es(
          t,
          Dt,
          typeof o == "function" ? o : En
        );
      }
      function Yh(t, e, l, o, u) {
        if (Lr(t)) throw Error(s(485));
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
            then: function(_) {
              m.listeners.push(_);
            }
          };
          mt.T !== null ? l(!0) : m.isTransition = !1, o(m), l = e.pending, l === null ? (m.next = e.pending = m, mu(e, m)) : (m.next = l.next, e.pending = l.next = m);
        }
      }
      function mu(t, e) {
        var l = e.action, o = e.payload, u = t.state;
        if (e.isTransition) {
          var m = mt.T, _ = {};
          mt.T = _;
          try {
            var O = l(u, o), $ = mt.S;
            $ !== null && $(_, O), pu(t, e, O);
          } catch (P) {
            Ts(t, e, P);
          } finally {
            m !== null && _.types !== null && (m.types = _.types), mt.T = m;
          }
        } else
          try {
            m = l(u, o), pu(t, e, m);
          } catch (P) {
            Ts(t, e, P);
          }
      }
      function pu(t, e, l) {
        l !== null && typeof l == "object" && typeof l.then == "function" ? l.then(
          function(o) {
            hu(t, e, o);
          },
          function(o) {
            return Ts(t, e, o);
          }
        ) : hu(t, e, l);
      }
      function hu(t, e, l) {
        e.status = "fulfilled", e.value = l, gu(e), t.state = l, e = t.pending, e !== null && (l = e.next, l === e ? t.pending = null : (l = l.next, e.next = l, mu(t, l)));
      }
      function Ts(t, e, l) {
        var o = t.pending;
        if (t.pending = null, o !== null) {
          o = o.next;
          do
            e.status = "rejected", e.reason = l, gu(e), e = e.next;
          while (e !== o);
        }
        t.action = null;
      }
      function gu(t) {
        t = t.listeners;
        for (var e = 0; e < t.length; e++) (0, t[e])();
      }
      function bu(t, e) {
        return e;
      }
      function vu(t, e) {
        if (Ct) {
          var l = Bt.formState;
          if (l !== null) {
            t: {
              var o = wt;
              if (Ct) {
                if (Yt) {
                  var u = r0(
                    Yt,
                    Ze
                  );
                  if (u) {
                    Yt = mf(u), o = i0(u);
                    break t;
                  }
                }
                bt(o);
              }
              o = !1;
            }
            o && (e = l[0]);
          }
        }
        l = _e(), l.memoizedState = l.baseState = e, o = {
          pending: null,
          lanes: 0,
          dispatch: null,
          lastRenderedReducer: bu,
          lastRenderedState: e
        }, l.queue = o, l = Bu.bind(
          null,
          wt,
          o
        ), o.dispatch = l, o = zs(!1);
        var m = Os.bind(
          null,
          wt,
          !1,
          o.queue
        );
        return o = _e(), u = {
          state: e,
          dispatch: null,
          action: t,
          pending: null
        }, o.queue = u, l = Yh.bind(
          null,
          wt,
          u,
          m,
          l
        ), u.dispatch = l, o.memoizedState = t, [e, l, !1];
      }
      function yu(t) {
        var e = Ft();
        return xu(e, Dt, t);
      }
      function xu(t, e, l) {
        if (e = Es(
          t,
          e,
          bu
        )[0], t = Hr(En)[0], typeof e == "object" && e !== null && typeof e.then == "function")
          try {
            var o = Ml(e);
          } catch (_) {
            throw _ === tl ? di : _;
          }
        else o = e;
        e = Ft();
        var u = e.queue, m = u.dispatch;
        return l !== e.memoizedState && (wt.flags |= 2048, qa(
          9,
          { destroy: void 0 },
          Vh.bind(null, u, l),
          null
        )), [o, m, t];
      }
      function Vh(t, e) {
        t.action = e;
      }
      function wu(t) {
        var e = Ft(), l = Dt;
        if (l !== null)
          return xu(e, l, t);
        Ft(), e = e.memoizedState, l = Ft();
        var o = l.queue.dispatch;
        return l.memoizedState = t, [e, o, !1];
      }
      function qa(t, e, l, o) {
        return t = { tag: t, create: l, deps: o, inst: e, next: null }, e = wt.updateQueue, e === null && (e = Dr(), wt.updateQueue = e), l = e.lastEffect, l === null ? e.lastEffect = t.next = t : (o = l.next, l.next = t, t.next = o, e.lastEffect = t), t;
      }
      function _u() {
        return Ft().memoizedState;
      }
      function Ur(t, e, l, o) {
        var u = _e();
        wt.flags |= t, u.memoizedState = qa(
          1 | e,
          { destroy: void 0 },
          l,
          o === void 0 ? null : o
        );
      }
      function qr(t, e, l, o) {
        var u = Ft();
        o = o === void 0 ? null : o;
        var m = u.memoizedState.inst;
        Dt !== null && o !== null && ys(o, Dt.memoizedState.deps) ? u.memoizedState = qa(e, m, l, o) : (wt.flags |= t, u.memoizedState = qa(
          1 | e,
          m,
          l,
          o
        ));
      }
      function ku(t, e) {
        Ur(8390656, 8, t, e);
      }
      function Cs(t, e) {
        qr(2048, 8, t, e);
      }
      function Kh(t) {
        wt.flags |= 4;
        var e = wt.updateQueue;
        if (e === null)
          e = Dr(), wt.updateQueue = e, e.events = [t];
        else {
          var l = e.events;
          l === null ? e.events = [t] : l.push(t);
        }
      }
      function Su(t) {
        var e = Ft().memoizedState;
        return Kh({ ref: e, nextImpl: t }), function() {
          if ((Nt & 2) !== 0)
            throw Error(s(440));
          return e.impl.apply(void 0, arguments);
        };
      }
      function Eu(t, e) {
        return qr(4, 2, t, e);
      }
      function Nu(t, e) {
        return qr(4, 4, t, e);
      }
      function zu(t, e) {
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
      function Tu(t, e, l) {
        l = l != null ? l.concat([t]) : null, qr(
          4,
          4,
          zu.bind(null, e, t),
          l
        );
      }
      function Ms() {
      }
      function Cu(t, e) {
        var l = Ft();
        e = e === void 0 ? null : e;
        var o = l.memoizedState;
        return e !== null && ys(e, o[1]) ? o[0] : (l.memoizedState = [t, e], t);
      }
      function Mu(t, e) {
        var l = Ft();
        e = e === void 0 ? null : e;
        var o = l.memoizedState;
        if (e !== null && ys(e, o[1]))
          return o[0];
        if (o = t(), Ma) {
          B(!0);
          try {
            t();
          } finally {
            B(!1);
          }
        }
        return l.memoizedState = [o, e], o;
      }
      function As(t, e, l) {
        return l === void 0 || (On & 1073741824) !== 0 && (Tt & 261930) === 0 ? t.memoizedState = e : (t.memoizedState = l, t = Nd(), wt.lanes |= t, ea |= t, l);
      }
      function Au(t, e, l, o) {
        return qe(l, e) ? l : al.current !== null ? (t = As(t, l, o), qe(t, e) || (ee = !0), t) : (On & 42) === 0 || (On & 1073741824) !== 0 && (Tt & 261930) === 0 ? (ee = !0, t.memoizedState = l) : (t = Nd(), wt.lanes |= t, ea |= t, e);
      }
      function ju(t, e, l, o, u) {
        var m = An();
        oe(
          m !== 0 && 8 > m ? m : 8
        );
        var _ = mt.T, O = {};
        mt.T = O, Os(t, !1, e, l);
        try {
          var $ = u(), P = mt.S;
          if (P !== null && P(O, $), $ !== null && typeof $ == "object" && typeof $.then == "function") {
            var at = ds(
              $,
              o
            );
            Al(
              t,
              e,
              at,
              De(t)
            );
          } else
            Al(
              t,
              e,
              o,
              De(t)
            );
        } catch (et) {
          Al(
            t,
            e,
            { then: function() {
            }, status: "rejected", reason: et },
            De()
          );
        } finally {
          oe(m), _ !== null && O.types !== null && (_.types = O.types), mt.T = _;
        }
      }
      function Ou(t) {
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
            lastRenderedReducer: En,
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
            lastRenderedReducer: En,
            lastRenderedState: l
          },
          next: null
        }, t.memoizedState = e, t = t.alternate, t !== null && (t.memoizedState = e), e;
      }
      function js() {
        return Pt(Sa);
      }
      function Ru() {
        return Ft().memoizedState;
      }
      function Du() {
        return Ft().memoizedState;
      }
      function Qh(t) {
        for (var e = t.return; e !== null; ) {
          switch (e.tag) {
            case 24:
            case 3:
              var l = De();
              t = Yn(l);
              var o = Vn(e, t, l);
              o !== null && (Te(o, e, l), zl(o, e, l)), e = { cache: wn() }, t.payload = e;
              return;
          }
          e = e.return;
        }
      }
      function Xh(t, e, l) {
        var o = De();
        l = {
          lane: o,
          revertLane: 0,
          gesture: null,
          action: l,
          hasEagerState: !1,
          eagerState: null,
          next: null
        }, Lr(t) ? Hu(e, l) : (l = fs(t, e, l, o), l !== null && (Te(l, t, o), Uu(l, e, o)));
      }
      function Bu(t, e, l) {
        var o = De();
        Al(t, e, l, o);
      }
      function Al(t, e, l, o) {
        var u = {
          lane: o,
          revertLane: 0,
          gesture: null,
          action: l,
          hasEagerState: !1,
          eagerState: null,
          next: null
        };
        if (Lr(t)) Hu(e, u);
        else {
          var m = t.alternate;
          if (t.lanes === 0 && (m === null || m.lanes === 0) && (m = e.lastRenderedReducer, m !== null))
            try {
              var _ = e.lastRenderedState, O = m(_, l);
              if (u.hasEagerState = !0, u.eagerState = O, qe(O, _))
                return jr(t, e, u, 0), Bt === null && Ar(), !1;
            } catch {
            } finally {
            }
          if (l = fs(t, e, u, o), l !== null)
            return Te(l, t, o), Uu(l, e, o), !0;
        }
        return !1;
      }
      function Os(t, e, l, o) {
        if (o = {
          lane: 2,
          revertLane: El(),
          gesture: null,
          action: o,
          hasEagerState: !1,
          eagerState: null,
          next: null
        }, Lr(t)) {
          if (e) throw Error(s(479));
        } else
          e = fs(
            t,
            l,
            o,
            2
          ), e !== null && Te(e, t, 2);
      }
      function Lr(t) {
        var e = t.alternate;
        return t === wt || e !== null && e === wt;
      }
      function Hu(t, e) {
        ll = pi = !0;
        var l = t.pending;
        l === null ? e.next = e : (e.next = l.next, l.next = e), t.pending = e;
      }
      function Uu(t, e, l) {
        if ((l & 4194048) !== 0) {
          var o = e.lanes;
          o &= t.pendingLanes, l |= o, e.lanes = l, x(t, l);
        }
      }
      function Rs(t, e, l, o) {
        e = t.memoizedState, l = l(o, e), l = l == null ? e : co({}, e, l), t.memoizedState = l, t.lanes === 0 && (t.updateQueue.baseState = l);
      }
      function qu(t, e, l, o, u, m, _) {
        return t = t.stateNode, typeof t.shouldComponentUpdate == "function" ? t.shouldComponentUpdate(o, m, _) : e.prototype && e.prototype.isPureReactComponent ? !ba(l, o) || !ba(u, m) : !0;
      }
      function Lu(t, e, l, o) {
        t = e.state, typeof e.componentWillReceiveProps == "function" && e.componentWillReceiveProps(l, o), typeof e.UNSAFE_componentWillReceiveProps == "function" && e.UNSAFE_componentWillReceiveProps(l, o), e.state !== t && Do.enqueueReplaceState(e, e.state, null);
      }
      function ya(t, e) {
        var l = e;
        if ("ref" in e) {
          l = {};
          for (var o in e)
            o !== "ref" && (l[o] = e[o]);
        }
        if (t = t.defaultProps) {
          l === e && (l = co({}, l));
          for (var u in t)
            l[u] === void 0 && (l[u] = t[u]);
        }
        return l;
      }
      function Gr(t, e) {
        try {
          var l = t.onUncaughtError;
          l(e.value, { componentStack: e.stack });
        } catch (o) {
          setTimeout(function() {
            throw o;
          });
        }
      }
      function Gu(t, e, l) {
        try {
          var o = t.onCaughtError;
          o(l.value, {
            componentStack: l.stack,
            errorBoundary: e.tag === 1 ? e.stateNode : null
          });
        } catch (u) {
          setTimeout(function() {
            throw u;
          });
        }
      }
      function Ds(t, e, l) {
        return l = Yn(l), l.tag = 3, l.payload = { element: null }, l.callback = function() {
          Gr(t, e);
        }, l;
      }
      function Yu(t) {
        return t = Yn(t), t.tag = 3, t;
      }
      function Vu(t, e, l, o) {
        var u = l.type.getDerivedStateFromError;
        if (typeof u == "function") {
          var m = o.value;
          t.payload = function() {
            return u(m);
          }, t.callback = function() {
            Gu(e, l, o);
          };
        }
        var _ = l.stateNode;
        _ !== null && typeof _.componentDidCatch == "function" && (t.callback = function() {
          Gu(e, l, o), typeof u != "function" && (na === null ? na = /* @__PURE__ */ new Set([this]) : na.add(this));
          var O = o.stack;
          this.componentDidCatch(o.value, {
            componentStack: O !== null ? O : ""
          });
        });
      }
      function Zh(t, e, l, o, u) {
        if (l.flags |= 32768, o !== null && typeof o == "object" && typeof o.then == "function") {
          if (e = l.alternate, e !== null && dn(
            e,
            l,
            u,
            !0
          ), l = Le.current, l !== null) {
            switch (l.tag) {
              case 31:
              case 13:
                return $e === null ? Wr() : l.alternate === null && $t === 0 && ($t = 3), l.flags &= -257, l.flags |= 65536, l.lanes = u, o === fi ? l.flags |= 16384 : (e = l.updateQueue, e === null ? l.updateQueue = /* @__PURE__ */ new Set([o]) : e.add(o), lo(t, o, u)), !1;
              case 22:
                return l.flags |= 65536, o === fi ? l.flags |= 16384 : (e = l.updateQueue, e === null ? (e = {
                  transitions: null,
                  markerInstances: null,
                  retryQueue: /* @__PURE__ */ new Set([o])
                }, l.updateQueue = e) : (l = e.retryQueue, l === null ? e.retryQueue = /* @__PURE__ */ new Set([o]) : l.add(o)), lo(t, o, u)), !1;
            }
            throw Error(s(435, l.tag));
          }
          return lo(t, o, u), Wr(), !1;
        }
        if (Ct)
          return e = Le.current, e !== null ? ((e.flags & 65536) === 0 && (e.flags |= 256), e.flags |= 65536, e.lanes = u, o !== zo && (t = Error(s(422), { cause: o }), pa(
            H(t, l)
          ))) : (o !== zo && (e = Error(s(423), {
            cause: o
          }), pa(
            H(e, l)
          )), t = t.current.alternate, t.flags |= 65536, u &= -u, t.lanes |= u, o = H(o, l), u = Ds(
            t.stateNode,
            o,
            u
          ), hs(t, u), $t !== 4 && ($t = 2)), !1;
        var m = Error(s(520), { cause: o });
        if (m = H(m, l), Wl === null ? Wl = [m] : Wl.push(m), $t !== 4 && ($t = 2), e === null) return !0;
        o = H(o, l), l = e;
        do {
          switch (l.tag) {
            case 3:
              return l.flags |= 65536, t = u & -u, l.lanes |= t, t = Ds(l.stateNode, o, t), hs(l, t), !1;
            case 1:
              if (e = l.type, m = l.stateNode, (l.flags & 128) === 0 && (typeof e.getDerivedStateFromError == "function" || m !== null && typeof m.componentDidCatch == "function" && (na === null || !na.has(
                m
              ))))
                return l.flags |= 65536, u &= -u, l.lanes |= u, u = Yu(u), Vu(
                  u,
                  t,
                  l,
                  o
                ), hs(l, u), !1;
          }
          l = l.return;
        } while (l !== null);
        return !1;
      }
      function de(t, e, l, o) {
        e.child = t === null ? Mf(e, null, l, o) : Ca(
          e,
          t.child,
          l,
          o
        );
      }
      function Ku(t, e, l, o, u) {
        l = l.render;
        var m = e.ref;
        if ("ref" in o) {
          var _ = {};
          for (var O in o)
            O !== "ref" && (_[O] = o[O]);
        } else _ = o;
        return xn(e), o = xs(
          t,
          e,
          l,
          _,
          m,
          u
        ), O = ws(), t !== null && !ee ? (_s(t, e, u), Nn(t, e, u)) : (Ct && O && F(e), e.flags |= 1, de(t, e, o, u), e.child);
      }
      function Qu(t, e, l, o, u) {
        if (t === null) {
          var m = l.type;
          return typeof m == "function" && !ro(m) && m.defaultProps === void 0 && l.compare === null ? (e.tag = 15, e.type = m, Xu(
            t,
            e,
            m,
            o,
            u
          )) : (t = Ir(
            l.type,
            null,
            o,
            e,
            e.mode,
            u
          ), t.ref = e.ref, t.return = e, e.child = t);
        }
        if (m = t.child, !Ys(t, u)) {
          var _ = m.memoizedProps;
          if (l = l.compare, l = l !== null ? l : ba, l(_, o) && t.ref === e.ref)
            return Nn(
              t,
              e,
              u
            );
        }
        return e.flags |= 1, t = Cn(m, o), t.ref = e.ref, t.return = e, e.child = t;
      }
      function Xu(t, e, l, o, u) {
        if (t !== null) {
          var m = t.memoizedProps;
          if (ba(m, o) && t.ref === e.ref)
            if (ee = !1, e.pendingProps = o = m, Ys(t, u))
              (t.flags & 131072) !== 0 && (ee = !0);
            else
              return e.lanes = t.lanes, Nn(t, e, u);
        }
        return Bs(
          t,
          e,
          l,
          o,
          u
        );
      }
      function Zu(t, e, l, o) {
        var u = o.children, m = t !== null ? t.memoizedState : null;
        if (t === null && e.stateNode === null && (e.stateNode = {
          _visibility: 1,
          _pendingMarkers: null,
          _retryCache: null,
          _transitions: null
        }), o.mode === "hidden") {
          if ((e.flags & 128) !== 0) {
            if (m = m !== null ? m.baseLanes | l : l, t !== null) {
              for (o = e.child = t.child, u = 0; o !== null; )
                u = u | o.lanes | o.childLanes, o = o.sibling;
              o = u & ~m;
            } else o = 0, e.child = null;
            return Ju(
              t,
              e,
              m,
              l,
              o
            );
          }
          if ((l & 536870912) !== 0)
            e.memoizedState = { baseLanes: 0, cachePool: null }, t !== null && Ua(
              e,
              m !== null ? m.cachePool : null
            ), m !== null ? nu(e, m) : gs(), au(e);
          else
            return o = e.lanes = 536870912, Ju(
              t,
              e,
              m !== null ? m.baseLanes | l : l,
              l,
              o
            );
        } else
          m !== null ? (Ua(e, m.cachePool), nu(e, m), Qn(), e.memoizedState = null) : (t !== null && Ua(e, null), gs(), Qn());
        return de(t, e, u, l), e.child;
      }
      function jl(t, e) {
        return t !== null && t.tag === 22 || e.stateNode !== null || (e.stateNode = {
          _visibility: 1,
          _pendingMarkers: null,
          _retryCache: null,
          _transitions: null
        }), e.sibling;
      }
      function Ju(t, e, l, o, u) {
        var m = Nl();
        return m = m === null ? null : {
          parent: Mn ? Vt._currentValue : Vt._currentValue2,
          pool: m
        }, e.memoizedState = {
          baseLanes: l,
          cachePool: m
        }, t !== null && Ua(e, null), gs(), au(e), t !== null && dn(t, e, o, !0), e.childLanes = u, null;
      }
      function Yr(t, e) {
        return e = Kr(
          { mode: e.mode, children: e.children },
          t.mode
        ), e.ref = t.ref, t.child = e, e.return = t, e;
      }
      function $u(t, e, l) {
        return Ca(e, t.child, null, l), t = Yr(
          e,
          e.pendingProps
        ), t.flags |= 2, Re(e), e.memoizedState = null, t;
      }
      function Jh(t, e, l) {
        var o = e.pendingProps, u = (e.flags & 128) !== 0;
        if (e.flags &= -129, t === null) {
          if (Ct) {
            if (o.mode === "hidden")
              return t = Yr(e, o), e.lanes = 536870912, jl(null, t);
            if (vs(e), (t = Yt) ? (t = h0(
              t,
              Ze
            ), t !== null && (e.memoizedState = {
              dehydrated: t,
              treeContext: Wn !== null ? { id: pn, overflow: hn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = Xd(t), l.return = e, e.child = l, me = e, Yt = null)) : t = null, t === null) throw bt(e);
            return e.lanes = 536870912, null;
          }
          return Yr(e, o);
        }
        var m = t.memoizedState;
        if (m !== null) {
          var _ = m.dehydrated;
          if (vs(e), u)
            if (e.flags & 256)
              e.flags &= -257, e = $u(
                t,
                e,
                l
              );
            else if (e.memoizedState !== null)
              e.child = t.child, e.flags |= 128, e = null;
            else throw Error(s(558));
          else if (ee || dn(
            t,
            e,
            l,
            !1
          ), u = (l & t.childLanes) !== 0, ee || u) {
            if (o = Bt, o !== null && (_ = N(o, l), _ !== 0 && _ !== m.retryLane))
              throw m.retryLane = _, va(t, _), Te(o, t, _), Bo;
            Wr(), e = $u(
              t,
              e,
              l
            );
          } else
            t = m.treeContext, xe && (Yt = u0(_), me = e, Ct = !0, In = null, Ze = !1, t !== null && lt(e, t)), e = Yr(e, o), e.flags |= 4096;
          return e;
        }
        return t = Cn(t.child, {
          mode: o.mode,
          children: o.children
        }), t.ref = e.ref, e.child = t, t.return = e, t;
      }
      function Vr(t, e) {
        var l = e.ref;
        if (l === null)
          t !== null && t.ref !== null && (e.flags |= 4194816);
        else {
          if (typeof l != "function" && typeof l != "object")
            throw Error(s(284));
          (t === null || t.ref !== l) && (e.flags |= 4194816);
        }
      }
      function Bs(t, e, l, o, u) {
        return xn(e), l = xs(
          t,
          e,
          l,
          o,
          void 0,
          u
        ), o = ws(), t !== null && !ee ? (_s(t, e, u), Nn(t, e, u)) : (Ct && o && F(e), e.flags |= 1, de(t, e, l, u), e.child);
      }
      function Wu(t, e, l, o, u, m) {
        return xn(e), e.updateQueue = null, l = ru(
          e,
          o,
          l,
          u
        ), lu(t), o = ws(), t !== null && !ee ? (_s(t, e, m), Nn(t, e, m)) : (Ct && o && F(e), e.flags |= 1, de(t, e, l, m), e.child);
      }
      function Fu(t, e, l, o, u) {
        if (xn(e), e.stateNode === null) {
          var m = Ja, _ = l.contextType;
          typeof _ == "object" && _ !== null && (m = Pt(_)), m = new l(o, m), e.memoizedState = m.state !== null && m.state !== void 0 ? m.state : null, m.updater = Do, e.stateNode = m, m._reactInternals = e, m = e.stateNode, m.props = o, m.state = e.memoizedState, m.refs = {}, ms(e), _ = l.contextType, m.context = typeof _ == "object" && _ !== null ? Pt(_) : Ja, m.state = e.memoizedState, _ = l.getDerivedStateFromProps, typeof _ == "function" && (Rs(
            e,
            l,
            _,
            o
          ), m.state = e.memoizedState), typeof l.getDerivedStateFromProps == "function" || typeof m.getSnapshotBeforeUpdate == "function" || typeof m.UNSAFE_componentWillMount != "function" && typeof m.componentWillMount != "function" || (_ = m.state, typeof m.componentWillMount == "function" && m.componentWillMount(), typeof m.UNSAFE_componentWillMount == "function" && m.UNSAFE_componentWillMount(), _ !== m.state && Do.enqueueReplaceState(
            m,
            m.state,
            null
          ), Cl(e, o, m, u), Tl(), m.state = e.memoizedState), typeof m.componentDidMount == "function" && (e.flags |= 4194308), o = !0;
        } else if (t === null) {
          m = e.stateNode;
          var O = e.memoizedProps, $ = ya(l, O);
          m.props = $;
          var P = m.context, at = l.contextType;
          _ = Ja, typeof at == "object" && at !== null && (_ = Pt(at));
          var et = l.getDerivedStateFromProps;
          at = typeof et == "function" || typeof m.getSnapshotBeforeUpdate == "function", O = e.pendingProps !== O, at || typeof m.UNSAFE_componentWillReceiveProps != "function" && typeof m.componentWillReceiveProps != "function" || (O || P !== _) && Lu(
            e,
            m,
            o,
            _
          ), Pn = !1;
          var st = e.memoizedState;
          m.state = st, Cl(e, o, m, u), Tl(), P = e.memoizedState, O || st !== P || Pn ? (typeof et == "function" && (Rs(
            e,
            l,
            et,
            o
          ), P = e.memoizedState), ($ = Pn || qu(
            e,
            l,
            $,
            o,
            st,
            P,
            _
          )) ? (at || typeof m.UNSAFE_componentWillMount != "function" && typeof m.componentWillMount != "function" || (typeof m.componentWillMount == "function" && m.componentWillMount(), typeof m.UNSAFE_componentWillMount == "function" && m.UNSAFE_componentWillMount()), typeof m.componentDidMount == "function" && (e.flags |= 4194308)) : (typeof m.componentDidMount == "function" && (e.flags |= 4194308), e.memoizedProps = o, e.memoizedState = P), m.props = o, m.state = P, m.context = _, o = $) : (typeof m.componentDidMount == "function" && (e.flags |= 4194308), o = !1);
        } else {
          m = e.stateNode, ps(t, e), _ = e.memoizedProps, at = ya(l, _), m.props = at, et = e.pendingProps, st = m.context, P = l.contextType, $ = Ja, typeof P == "object" && P !== null && ($ = Pt(P)), O = l.getDerivedStateFromProps, (P = typeof O == "function" || typeof m.getSnapshotBeforeUpdate == "function") || typeof m.UNSAFE_componentWillReceiveProps != "function" && typeof m.componentWillReceiveProps != "function" || (_ !== et || st !== $) && Lu(
            e,
            m,
            o,
            $
          ), Pn = !1, st = e.memoizedState, m.state = st, Cl(e, o, m, u), Tl();
          var xt = e.memoizedState;
          _ !== et || st !== xt || Pn || t !== null && t.dependencies !== null && Ha(t.dependencies) ? (typeof O == "function" && (Rs(
            e,
            l,
            O,
            o
          ), xt = e.memoizedState), (at = Pn || qu(
            e,
            l,
            at,
            o,
            st,
            xt,
            $
          ) || t !== null && t.dependencies !== null && Ha(t.dependencies)) ? (P || typeof m.UNSAFE_componentWillUpdate != "function" && typeof m.componentWillUpdate != "function" || (typeof m.componentWillUpdate == "function" && m.componentWillUpdate(o, xt, $), typeof m.UNSAFE_componentWillUpdate == "function" && m.UNSAFE_componentWillUpdate(
            o,
            xt,
            $
          )), typeof m.componentDidUpdate == "function" && (e.flags |= 4), typeof m.getSnapshotBeforeUpdate == "function" && (e.flags |= 1024)) : (typeof m.componentDidUpdate != "function" || _ === t.memoizedProps && st === t.memoizedState || (e.flags |= 4), typeof m.getSnapshotBeforeUpdate != "function" || _ === t.memoizedProps && st === t.memoizedState || (e.flags |= 1024), e.memoizedProps = o, e.memoizedState = xt), m.props = o, m.state = xt, m.context = $, o = at) : (typeof m.componentDidUpdate != "function" || _ === t.memoizedProps && st === t.memoizedState || (e.flags |= 4), typeof m.getSnapshotBeforeUpdate != "function" || _ === t.memoizedProps && st === t.memoizedState || (e.flags |= 1024), o = !1);
        }
        return m = o, Vr(t, e), o = (e.flags & 128) !== 0, m || o ? (m = e.stateNode, l = o && typeof l.getDerivedStateFromError != "function" ? null : m.render(), e.flags |= 1, t !== null && o ? (e.child = Ca(
          e,
          t.child,
          null,
          u
        ), e.child = Ca(
          e,
          null,
          l,
          u
        )) : de(t, e, l, u), e.memoizedState = m.state, t = e.child) : t = Nn(
          t,
          e,
          u
        ), t;
      }
      function Iu(t, e, l, o) {
        return Ne(), e.flags |= 256, de(t, e, l, o), e.child;
      }
      function Hs(t) {
        return { baseLanes: t, cachePool: Cr() };
      }
      function Us(t, e, l) {
        return t = t !== null ? t.childLanes & ~l : 0, e && (t |= Ye), t;
      }
      function Pu(t, e, l) {
        var o = e.pendingProps, u = !1, m = (e.flags & 128) !== 0, _;
        if ((_ = m) || (_ = t !== null && t.memoizedState === null ? !1 : (It.current & 2) !== 0), _ && (u = !0, e.flags &= -129), _ = (e.flags & 32) !== 0, e.flags &= -33, t === null) {
          if (Ct) {
            if (u ? Kn(e) : Qn(), (t = Yt) ? (t = g0(
              t,
              Ze
            ), t !== null && (e.memoizedState = {
              dehydrated: t,
              treeContext: Wn !== null ? { id: pn, overflow: hn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = Xd(t), l.return = e, e.child = l, me = e, Yt = null)) : t = null, t === null) throw bt(e);
            return xo(t) ? e.lanes = 32 : e.lanes = 536870912, null;
          }
          var O = o.children;
          return o = o.fallback, u ? (Qn(), u = e.mode, O = Kr(
            { mode: "hidden", children: O },
            u
          ), o = _a(
            o,
            u,
            l,
            null
          ), O.return = e, o.return = e, O.sibling = o, e.child = O, o = e.child, o.memoizedState = Hs(l), o.childLanes = Us(
            t,
            _,
            l
          ), e.memoizedState = Ho, jl(null, o)) : (Kn(e), qs(e, O));
        }
        var $ = t.memoizedState;
        if ($ !== null && (O = $.dehydrated, O !== null)) {
          if (m)
            e.flags & 256 ? (Kn(e), e.flags &= -257, e = Ls(
              t,
              e,
              l
            )) : e.memoizedState !== null ? (Qn(), e.child = t.child, e.flags |= 128, e = null) : (Qn(), O = o.fallback, u = e.mode, o = Kr(
              { mode: "visible", children: o.children },
              u
            ), O = _a(
              O,
              u,
              l,
              null
            ), O.flags |= 2, o.return = e, O.return = e, o.sibling = O, e.child = o, Ca(
              e,
              t.child,
              null,
              l
            ), o = e.child, o.memoizedState = Hs(l), o.childLanes = Us(
              t,
              _,
              l
            ), e.memoizedState = Ho, e = jl(null, o));
          else if (Kn(e), xo(O))
            _ = a0(O).digest, o = Error(s(419)), o.stack = "", o.digest = _, pa({ value: o, source: null, stack: null }), e = Ls(
              t,
              e,
              l
            );
          else if (ee || dn(
            t,
            e,
            l,
            !1
          ), _ = (l & t.childLanes) !== 0, ee || _) {
            if (_ = Bt, _ !== null && (o = N(
              _,
              l
            ), o !== 0 && o !== $.retryLane))
              throw $.retryLane = o, va(t, o), Te(_, t, o), Bo;
            yo(O) || Wr(), e = Ls(
              t,
              e,
              l
            );
          } else
            yo(O) ? (e.flags |= 192, e.child = t.child, e = null) : (t = $.treeContext, xe && (Yt = d0(
              O
            ), me = e, Ct = !0, In = null, Ze = !1, t !== null && lt(e, t)), e = qs(
              e,
              o.children
            ), e.flags |= 4096);
          return e;
        }
        return u ? (Qn(), O = o.fallback, u = e.mode, $ = t.child, m = $.sibling, o = Cn($, {
          mode: "hidden",
          children: o.children
        }), o.subtreeFlags = $.subtreeFlags & 65011712, m !== null ? O = Cn(
          m,
          O
        ) : (O = _a(
          O,
          u,
          l,
          null
        ), O.flags |= 2), O.return = e, o.return = e, o.sibling = O, e.child = o, jl(null, o), o = e.child, O = t.child.memoizedState, O === null ? O = Hs(l) : (u = O.cachePool, u !== null ? ($ = Mn ? Vt._currentValue : Vt._currentValue2, u = u.parent !== $ ? { parent: $, pool: $ } : u) : u = Cr(), O = {
          baseLanes: O.baseLanes | l,
          cachePool: u
        }), o.memoizedState = O, o.childLanes = Us(
          t,
          _,
          l
        ), e.memoizedState = Ho, jl(t.child, o)) : (Kn(e), l = t.child, t = l.sibling, l = Cn(l, {
          mode: "visible",
          children: o.children
        }), l.return = e, l.sibling = null, t !== null && (_ = e.deletions, _ === null ? (e.deletions = [t], e.flags |= 16) : _.push(t)), e.child = l, e.memoizedState = null, l);
      }
      function qs(t, e) {
        return e = Kr(
          { mode: "visible", children: e },
          t.mode
        ), e.return = t, t.child = e;
      }
      function Kr(t, e) {
        return t = r(22, t, null, e), t.lanes = 0, t;
      }
      function Ls(t, e, l) {
        return Ca(e, t.child, null, l), t = qs(
          e,
          e.pendingProps.children
        ), t.flags |= 2, e.memoizedState = null, t;
      }
      function td(t, e, l) {
        t.lanes |= e;
        var o = t.alternate;
        o !== null && (o.lanes |= e), qt(t.return, e, l);
      }
      function Gs(t, e, l, o, u, m) {
        var _ = t.memoizedState;
        _ === null ? t.memoizedState = {
          isBackwards: e,
          rendering: null,
          renderingStartTime: 0,
          last: o,
          tail: l,
          tailMode: u,
          treeForkCount: m
        } : (_.isBackwards = e, _.rendering = null, _.renderingStartTime = 0, _.last = o, _.tail = l, _.tailMode = u, _.treeForkCount = m);
      }
      function ed(t, e, l) {
        var o = e.pendingProps, u = o.revealOrder, m = o.tail;
        o = o.children;
        var _ = It.current, O = (_ & 2) !== 0;
        if (O ? (_ = _ & 1 | 2, e.flags |= 128) : _ &= 1, T(It, _), de(t, e, o, l), o = Ct ? Vl : 0, !O && t !== null && (t.flags & 128) !== 0)
          t: for (t = e.child; t !== null; ) {
            if (t.tag === 13)
              t.memoizedState !== null && td(t, l, e);
            else if (t.tag === 19)
              td(t, l, e);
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
              t = l.alternate, t !== null && Rr(t) === null && (u = l), l = l.sibling;
            l = u, l === null ? (u = e.child, e.child = null) : (u = l.sibling, l.sibling = null), Gs(
              e,
              !1,
              u,
              l,
              m,
              o
            );
            break;
          case "backwards":
          case "unstable_legacy-backwards":
            for (l = null, u = e.child, e.child = null; u !== null; ) {
              if (t = u.alternate, t !== null && Rr(t) === null) {
                e.child = u;
                break;
              }
              t = u.sibling, u.sibling = l, l = u, u = t;
            }
            Gs(
              e,
              !0,
              l,
              null,
              m,
              o
            );
            break;
          case "together":
            Gs(
              e,
              !1,
              null,
              null,
              void 0,
              o
            );
            break;
          default:
            e.memoizedState = null;
        }
        return e.child;
      }
      function Nn(t, e, l) {
        if (t !== null && (e.dependencies = t.dependencies), ea |= e.lanes, (l & e.childLanes) === 0)
          if (t !== null) {
            if (dn(
              t,
              e,
              l,
              !1
            ), (l & e.childLanes) === 0)
              return null;
          } else return null;
        if (t !== null && e.child !== t.child)
          throw Error(s(153));
        if (e.child !== null) {
          for (t = e.child, l = Cn(t, t.pendingProps), e.child = l, l.return = e; t.sibling !== null; )
            t = t.sibling, l = l.sibling = Cn(t, t.pendingProps), l.return = e;
          l.sibling = null;
        }
        return e.child;
      }
      function Ys(t, e) {
        return (t.lanes & e) !== 0 ? !0 : (t = t.dependencies, !!(t !== null && Ha(t)));
      }
      function $h(t, e, l) {
        switch (e.tag) {
          case 3:
            rt(
              e,
              e.stateNode.containerInfo
            ), un(e, Vt, t.memoizedState.cache), Ne();
            break;
          case 27:
          case 5:
            St(e);
            break;
          case 4:
            rt(
              e,
              e.stateNode.containerInfo
            );
            break;
          case 10:
            un(
              e,
              e.type,
              e.memoizedProps.value
            );
            break;
          case 31:
            if (e.memoizedState !== null)
              return e.flags |= 128, vs(e), null;
            break;
          case 13:
            var o = e.memoizedState;
            if (o !== null)
              return o.dehydrated !== null ? (Kn(e), e.flags |= 128, null) : (l & e.child.childLanes) !== 0 ? Pu(
                t,
                e,
                l
              ) : (Kn(e), t = Nn(
                t,
                e,
                l
              ), t !== null ? t.sibling : null);
            Kn(e);
            break;
          case 19:
            var u = (t.flags & 128) !== 0;
            if (o = (l & e.childLanes) !== 0, o || (dn(
              t,
              e,
              l,
              !1
            ), o = (l & e.childLanes) !== 0), u) {
              if (o)
                return ed(
                  t,
                  e,
                  l
                );
              e.flags |= 128;
            }
            if (u = e.memoizedState, u !== null && (u.rendering = null, u.tail = null, u.lastEffect = null), T(It, It.current), o) break;
            return null;
          case 22:
            return e.lanes = 0, Zu(
              t,
              e,
              l,
              e.pendingProps
            );
          case 24:
            un(e, Vt, t.memoizedState.cache);
        }
        return Nn(t, e, l);
      }
      function nd(t, e, l) {
        if (t !== null)
          if (t.memoizedProps !== e.pendingProps)
            ee = !0;
          else {
            if (!Ys(t, l) && (e.flags & 128) === 0)
              return ee = !1, $h(
                t,
                e,
                l
              );
            ee = (t.flags & 131072) !== 0;
          }
        else
          ee = !1, Ct && (e.flags & 1048576) !== 0 && A(e, Vl, e.index);
        switch (e.lanes = 0, e.tag) {
          case 16:
            t: {
              var o = e.pendingProps;
              if (t = vt(e.elementType), e.type = t, typeof t == "function")
                ro(t) ? (o = ya(t, o), e.tag = 1, e = Fu(
                  null,
                  e,
                  t,
                  o,
                  l
                )) : (e.tag = 0, e = Bs(
                  null,
                  e,
                  t,
                  o,
                  l
                ));
              else {
                if (t != null) {
                  var u = t.$$typeof;
                  if (u === fo) {
                    e.tag = 11, e = Ku(
                      null,
                      e,
                      t,
                      o,
                      l
                    );
                    break t;
                  } else if (u === ho) {
                    e.tag = 14, e = Qu(
                      null,
                      e,
                      t,
                      o,
                      l
                    );
                    break t;
                  }
                }
                throw e = g(t) || t, Error(s(306, e, ""));
              }
            }
            return e;
          case 0:
            return Bs(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 1:
            return o = e.type, u = ya(
              o,
              e.pendingProps
            ), Fu(
              t,
              e,
              o,
              u,
              l
            );
          case 3:
            t: {
              if (rt(
                e,
                e.stateNode.containerInfo
              ), t === null) throw Error(s(387));
              var m = e.pendingProps;
              u = e.memoizedState, o = u.element, ps(t, e), Cl(e, m, null, l);
              var _ = e.memoizedState;
              if (m = _.cache, un(e, Vt, m), m !== u.cache && Sl(
                e,
                [Vt],
                l,
                !0
              ), Tl(), m = _.element, xe && u.isDehydrated)
                if (u = {
                  element: m,
                  isDehydrated: !1,
                  cache: _.cache
                }, e.updateQueue.baseState = u, e.memoizedState = u, e.flags & 256) {
                  e = Iu(
                    t,
                    e,
                    m,
                    l
                  );
                  break t;
                } else if (m !== o) {
                  o = H(
                    Error(s(424)),
                    e
                  ), pa(o), e = Iu(
                    t,
                    e,
                    m,
                    l
                  );
                  break t;
                } else
                  for (xe && (Yt = c0(
                    e.stateNode.containerInfo
                  ), me = e, Ct = !0, In = null, Ze = !0), l = Mf(
                    e,
                    null,
                    m,
                    l
                  ), e.child = l; l; )
                    l.flags = l.flags & -3 | 4096, l = l.sibling;
              else {
                if (Ne(), m === o) {
                  e = Nn(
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
            if (an)
              return Vr(t, e), t === null ? (l = gf(
                e.type,
                null,
                e.pendingProps,
                null
              )) ? e.memoizedState = l : Ct || (e.stateNode = B0(
                e.type,
                e.pendingProps,
                Fn.current,
                e
              )) : e.memoizedState = gf(
                e.type,
                t.memoizedProps,
                e.pendingProps,
                t.memoizedState
              ), null;
          case 27:
            if (le)
              return St(e), t === null && le && Ct && (o = e.stateNode = _f(
                e.type,
                e.pendingProps,
                Fn.current,
                fe.current,
                !1
              ), me = e, Ze = !0, Yt = f0(
                e.type,
                o,
                Yt
              )), de(
                t,
                e,
                e.pendingProps.children,
                l
              ), Vr(t, e), t === null && (e.flags |= 4194304), e.child;
          case 5:
            return t === null && Ct && (O0(
              e.type,
              e.pendingProps,
              fe.current
            ), (u = o = Yt) && (o = m0(
              o,
              e.type,
              e.pendingProps,
              Ze
            ), o !== null ? (e.stateNode = o, me = e, Yt = o0(o), Ze = !1, u = !0) : u = !1), u || bt(e)), St(e), u = e.type, m = e.pendingProps, _ = t !== null ? t.memoizedProps : null, o = m.children, ei(u, m) ? o = null : _ !== null && ei(u, _) && (e.flags |= 32), e.memoizedState !== null && (u = xs(
              t,
              e,
              Gh,
              null,
              null,
              l
            ), Mn ? Sa._currentValue = u : Sa._currentValue2 = u), Vr(t, e), de(t, e, o, l), e.child;
          case 6:
            return t === null && Ct && (R0(
              e.pendingProps,
              fe.current
            ), (t = l = Yt) && (l = p0(
              l,
              e.pendingProps,
              Ze
            ), l !== null ? (e.stateNode = l, me = e, Yt = null, t = !0) : t = !1), t || bt(e)), null;
          case 13:
            return Pu(t, e, l);
          case 4:
            return rt(
              e,
              e.stateNode.containerInfo
            ), o = e.pendingProps, t === null ? e.child = Ca(
              e,
              null,
              o,
              l
            ) : de(t, e, o, l), e.child;
          case 11:
            return Ku(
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
            return o = e.pendingProps, un(e, e.type, o.value), de(
              t,
              e,
              o.children,
              l
            ), e.child;
          case 9:
            return u = e.type._context, o = e.pendingProps.children, xn(e), u = Pt(u), o = o(u), e.flags |= 1, de(t, e, o, l), e.child;
          case 14:
            return Qu(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 15:
            return Xu(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 19:
            return ed(
              t,
              e,
              l
            );
          case 31:
            return Jh(t, e, l);
          case 22:
            return Zu(
              t,
              e,
              l,
              e.pendingProps
            );
          case 24:
            return xn(e), o = Pt(Vt), t === null ? (u = Nl(), u === null && (u = Bt, m = wn(), u.pooledCache = m, m.refCount++, m !== null && (u.pooledCacheLanes |= l), u = m), e.memoizedState = {
              parent: o,
              cache: u
            }, ms(e), un(e, Vt, u)) : ((t.lanes & l) !== 0 && (ps(t, e), Cl(e, null, null, l), Tl()), u = t.memoizedState, m = e.memoizedState, u.parent !== o ? (u = { parent: o, cache: o }, e.memoizedState = u, e.lanes === 0 && (e.memoizedState = e.updateQueue.baseState = u), un(e, Vt, o)) : (o = m.cache, un(e, Vt, o), o !== u.cache && Sl(
              e,
              [Vt],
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
        throw Error(s(156, e.tag));
      }
      function tn(t) {
        t.flags |= 4;
      }
      function Qr(t) {
        mn && (t.flags |= 8);
      }
      function ad(t, e) {
        if (t !== null && t.child === e.child) return !1;
        if ((e.flags & 16) !== 0) return !0;
        for (t = e.child; t !== null; ) {
          if ((t.flags & 8218) !== 0 || (t.subtreeFlags & 8218) !== 0)
            return !0;
          t = t.sibling;
        }
        return !1;
      }
      function Vs(t, e, l, o) {
        if (ye)
          for (l = e.child; l !== null; ) {
            if (l.tag === 5 || l.tag === 6)
              bo(t, l.stateNode);
            else if (!(l.tag === 4 || le && l.tag === 27) && l.child !== null) {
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
              l && o && (m = df(
                m,
                u.type,
                u.memoizedProps
              )), bo(t, m);
            } else if (u.tag === 6)
              m = u.stateNode, l && o && (m = ff(
                m,
                u.memoizedProps
              )), bo(t, m);
            else if (u.tag !== 4) {
              if (u.tag === 22 && u.memoizedState !== null)
                m = u.child, m !== null && (m.return = u), Vs(t, u, !0, !0);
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
      function ld(t, e, l, o) {
        var u = !1;
        if (mn)
          for (var m = e.child; m !== null; ) {
            if (m.tag === 5) {
              var _ = m.stateNode;
              l && o && (_ = df(
                _,
                m.type,
                m.memoizedProps
              )), cf(t, _);
            } else if (m.tag === 6)
              _ = m.stateNode, l && o && (_ = ff(
                _,
                m.memoizedProps
              )), cf(t, _);
            else if (m.tag !== 4) {
              if (m.tag === 22 && m.memoizedState !== null)
                u = m.child, u !== null && (u.return = m), ld(t, m, !0, !0), u = !0;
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
      function rd(t, e) {
        if (mn && ad(t, e)) {
          t = e.stateNode;
          var l = t.containerInfo, o = of();
          ld(o, e, !1, !1), t.pendingChildren = o, tn(e), n0(l, o);
        }
      }
      function Ks(t, e, l, o) {
        if (ye)
          t.memoizedProps !== o && tn(e);
        else if (mn) {
          var u = t.stateNode, m = t.memoizedProps;
          if ((t = ad(t, e)) || m !== o) {
            var _ = fe.current;
            m = e0(
              u,
              l,
              m,
              o,
              !t,
              null
            ), m === u ? e.stateNode = u : (Qr(e), nf(
              m,
              l,
              o,
              _
            ) && tn(e), e.stateNode = m, t && Vs(m, e, !1, !1));
          } else e.stateNode = u;
        }
      }
      function Qs(t, e, l, o, u) {
        if ((t.mode & 32) !== 0 && (l === null ? Tg(e, o) : Cg(e, l, o))) {
          if (t.flags |= 16777216, (u & 335544128) === u || vo(e, o))
            if (lf(t.stateNode, e, o))
              t.flags |= 8192;
            else if (Ad()) t.flags |= 8192;
            else
              throw Ta = fi, Ao;
        } else t.flags &= -16777217;
      }
      function id(t, e) {
        if (U0(e)) {
          if (t.flags |= 16777216, !wf(e))
            if (Ad()) t.flags |= 8192;
            else
              throw Ta = fi, Ao;
        } else t.flags &= -16777217;
      }
      function Xr(t, e) {
        e !== null && (t.flags |= 4), t.flags & 16384 && (e = t.tag !== 22 ? Y() : 536870912, t.lanes |= e, ol |= e);
      }
      function Ol(t, e) {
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
              for (var o = null; l !== null; )
                l.alternate !== null && (o = l), l = l.sibling;
              o === null ? e || t.tail === null ? t.tail = null : t.tail.sibling = null : o.sibling = null;
          }
      }
      function Ht(t) {
        var e = t.alternate !== null && t.alternate.child === t.child, l = 0, o = 0;
        if (e)
          for (var u = t.child; u !== null; )
            l |= u.lanes | u.childLanes, o |= u.subtreeFlags & 65011712, o |= u.flags & 65011712, u.return = t, u = u.sibling;
        else
          for (u = t.child; u !== null; )
            l |= u.lanes | u.childLanes, o |= u.subtreeFlags, o |= u.flags, u.return = t, u = u.sibling;
        return t.subtreeFlags |= o, t.childLanes = l, e;
      }
      function Wh(t, e, l) {
        var o = e.pendingProps;
        switch (tt(e), e.tag) {
          case 16:
          case 15:
          case 0:
          case 11:
          case 7:
          case 8:
          case 12:
          case 9:
          case 14:
            return Ht(e), null;
          case 1:
            return Ht(e), null;
          case 3:
            return l = e.stateNode, o = null, t !== null && (o = t.memoizedState.cache), e.memoizedState.cache !== o && (e.flags |= 2048), Ie(Vt), ft(), l.pendingContext && (l.context = l.pendingContext, l.pendingContext = null), (t === null || t.child === null) && (Ee(e) ? tn(e) : t === null || t.memoizedState.isDehydrated && (e.flags & 256) === 0 || (e.flags |= 1024, je())), rd(t, e), Ht(e), null;
          case 26:
            if (an) {
              var u = e.type, m = e.memoizedState;
              return t === null ? (tn(e), m !== null ? (Ht(e), id(
                e,
                m
              )) : (Ht(e), Qs(
                e,
                u,
                null,
                o,
                l
              ))) : m ? m !== t.memoizedState ? (tn(e), Ht(e), id(
                e,
                m
              )) : (Ht(e), e.flags &= -16777217) : (m = t.memoizedProps, ye ? m !== o && tn(e) : Ks(
                t,
                e,
                u,
                o
              ), Ht(e), Qs(
                e,
                u,
                m,
                o,
                l
              )), null;
            }
          case 27:
            if (le) {
              if (Wt(e), l = Fn.current, u = e.type, t !== null && e.stateNode != null)
                ye ? t.memoizedProps !== o && tn(e) : Ks(t, e, u, o);
              else {
                if (!o) {
                  if (e.stateNode === null)
                    throw Error(s(166));
                  return Ht(e), null;
                }
                t = fe.current, Ee(e) ? on(e, t) : (t = _f(
                  u,
                  o,
                  l,
                  t,
                  !0
                ), e.stateNode = t, tn(e));
              }
              return Ht(e), null;
            }
          case 5:
            if (Wt(e), u = e.type, t !== null && e.stateNode != null)
              Ks(t, e, u, o);
            else {
              if (!o) {
                if (e.stateNode === null)
                  throw Error(s(166));
                return Ht(e), null;
              }
              if (m = fe.current, Ee(e))
                on(e, m), z0(
                  e.stateNode,
                  u,
                  o,
                  m
                ) && (e.flags |= 64);
              else {
                var _ = xg(
                  u,
                  o,
                  Fn.current,
                  m,
                  e
                );
                Qr(e), Vs(_, e, !1, !1), e.stateNode = _, nf(
                  _,
                  u,
                  o,
                  m
                ) && tn(e);
              }
            }
            return Ht(e), Qs(
              e,
              e.type,
              t === null ? null : t.memoizedProps,
              e.pendingProps,
              l
            ), null;
          case 6:
            if (t && e.stateNode != null)
              l = t.memoizedProps, ye ? l !== o && tn(e) : mn && (l !== o ? (t = Fn.current, l = fe.current, Qr(e), e.stateNode = af(
                o,
                t,
                l,
                e
              )) : e.stateNode = t.stateNode);
            else {
              if (typeof o != "string" && e.stateNode === null)
                throw Error(s(166));
              if (t = Fn.current, l = fe.current, Ee(e)) {
                if (!xe) throw Error(s(176));
                if (t = e.stateNode, l = e.memoizedProps, o = null, u = me, u !== null)
                  switch (u.tag) {
                    case 27:
                    case 5:
                      o = u.memoizedProps;
                  }
                v0(
                  t,
                  l,
                  e,
                  o
                ) || bt(e, !0);
              } else
                Qr(e), e.stateNode = af(
                  o,
                  t,
                  l,
                  e
                );
            }
            return Ht(e), null;
          case 31:
            if (l = e.memoizedState, t === null || t.memoizedState !== null) {
              if (o = Ee(e), l !== null) {
                if (t === null) {
                  if (!o) throw Error(s(318));
                  if (!xe) throw Error(s(556));
                  if (t = e.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(s(557));
                  y0(t, e);
                } else
                  Ne(), (e.flags & 128) === 0 && (e.memoizedState = null), e.flags |= 4;
                Ht(e), t = !1;
              } else
                l = je(), t !== null && t.memoizedState !== null && (t.memoizedState.hydrationErrors = l), t = !0;
              if (!t)
                return e.flags & 256 ? (Re(e), e) : (Re(e), null);
              if ((e.flags & 128) !== 0)
                throw Error(s(558));
            }
            return Ht(e), null;
          case 13:
            if (o = e.memoizedState, t === null || t.memoizedState !== null && t.memoizedState.dehydrated !== null) {
              if (u = Ee(e), o !== null && o.dehydrated !== null) {
                if (t === null) {
                  if (!u) throw Error(s(318));
                  if (!xe) throw Error(s(344));
                  if (u = e.memoizedState, u = u !== null ? u.dehydrated : null, !u) throw Error(s(317));
                  x0(u, e);
                } else
                  Ne(), (e.flags & 128) === 0 && (e.memoizedState = null), e.flags |= 4;
                Ht(e), u = !1;
              } else
                u = je(), t !== null && t.memoizedState !== null && (t.memoizedState.hydrationErrors = u), u = !0;
              if (!u)
                return e.flags & 256 ? (Re(e), e) : (Re(e), null);
            }
            return Re(e), (e.flags & 128) !== 0 ? (e.lanes = l, e) : (l = o !== null, t = t !== null && t.memoizedState !== null, l && (o = e.child, u = null, o.alternate !== null && o.alternate.memoizedState !== null && o.alternate.memoizedState.cachePool !== null && (u = o.alternate.memoizedState.cachePool.pool), m = null, o.memoizedState !== null && o.memoizedState.cachePool !== null && (m = o.memoizedState.cachePool.pool), m !== u && (o.flags |= 2048)), l !== t && l && (e.child.flags |= 8192), Xr(e, e.updateQueue), Ht(e), null);
          case 4:
            return ft(), rd(t, e), t === null && Sg(e.stateNode.containerInfo), Ht(e), null;
          case 10:
            return Ie(e.type), Ht(e), null;
          case 19:
            if (k(It), o = e.memoizedState, o === null) return Ht(e), null;
            if (u = (e.flags & 128) !== 0, m = o.rendering, m === null)
              if (u) Ol(o, !1);
              else {
                if ($t !== 0 || t !== null && (t.flags & 128) !== 0)
                  for (t = e.child; t !== null; ) {
                    if (m = Rr(t), m !== null) {
                      for (e.flags |= 128, Ol(o, !1), t = m.updateQueue, e.updateQueue = t, Xr(e, t), e.subtreeFlags = 0, t = l, l = e.child; l !== null; )
                        Qd(l, t), l = l.sibling;
                      return T(
                        It,
                        It.current & 1 | 2
                      ), Ct && q(e, o.treeForkCount), e.child;
                    }
                    t = t.sibling;
                  }
                o.tail !== null && Ce() > Fl && (e.flags |= 128, u = !0, Ol(o, !1), e.lanes = 4194304);
              }
            else {
              if (!u)
                if (t = Rr(m), t !== null) {
                  if (e.flags |= 128, u = !0, t = t.updateQueue, e.updateQueue = t, Xr(e, t), Ol(o, !0), o.tail === null && o.tailMode === "hidden" && !m.alternate && !Ct)
                    return Ht(e), null;
                } else
                  2 * Ce() - o.renderingStartTime > Fl && l !== 536870912 && (e.flags |= 128, u = !0, Ol(o, !1), e.lanes = 4194304);
              o.isBackwards ? (m.sibling = e.child, e.child = m) : (t = o.last, t !== null ? t.sibling = m : e.child = m, o.last = m);
            }
            return o.tail !== null ? (t = o.tail, o.rendering = t, o.tail = t.sibling, o.renderingStartTime = Ce(), t.sibling = null, l = It.current, T(
              It,
              u ? l & 1 | 2 : l & 1
            ), Ct && q(e, o.treeForkCount), t) : (Ht(e), null);
          case 22:
          case 23:
            return Re(e), bs(), o = e.memoizedState !== null, t !== null ? t.memoizedState !== null !== o && (e.flags |= 8192) : o && (e.flags |= 8192), o ? (l & 536870912) !== 0 && (e.flags & 128) === 0 && (Ht(e), e.subtreeFlags & 6 && (e.flags |= 8192)) : Ht(e), l = e.updateQueue, l !== null && Xr(e, l.retryQueue), l = null, t !== null && t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), o = null, e.memoizedState !== null && e.memoizedState.cachePool !== null && (o = e.memoizedState.cachePool.pool), o !== l && (e.flags |= 2048), t !== null && k(za), null;
          case 24:
            return l = null, t !== null && (l = t.memoizedState.cache), e.memoizedState.cache !== l && (e.flags |= 2048), Ie(Vt), Ht(e), null;
          case 25:
            return null;
          case 30:
            return null;
        }
        throw Error(s(156, e.tag));
      }
      function Fh(t, e) {
        switch (tt(e), e.tag) {
          case 1:
            return t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 3:
            return Ie(Vt), ft(), t = e.flags, (t & 65536) !== 0 && (t & 128) === 0 ? (e.flags = t & -65537 | 128, e) : null;
          case 26:
          case 27:
          case 5:
            return Wt(e), null;
          case 31:
            if (e.memoizedState !== null) {
              if (Re(e), e.alternate === null)
                throw Error(s(340));
              Ne();
            }
            return t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 13:
            if (Re(e), t = e.memoizedState, t !== null && t.dehydrated !== null) {
              if (e.alternate === null)
                throw Error(s(340));
              Ne();
            }
            return t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 19:
            return k(It), null;
          case 4:
            return ft(), null;
          case 10:
            return Ie(e.type), null;
          case 22:
          case 23:
            return Re(e), bs(), t !== null && k(za), t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 24:
            return Ie(Vt), null;
          case 25:
            return null;
          default:
            return null;
        }
      }
      function sd(t, e) {
        switch (tt(e), e.tag) {
          case 3:
            Ie(Vt), ft();
            break;
          case 26:
          case 27:
          case 5:
            Wt(e);
            break;
          case 4:
            ft();
            break;
          case 31:
            e.memoizedState !== null && Re(e);
            break;
          case 13:
            Re(e);
            break;
          case 19:
            k(It);
            break;
          case 10:
            Ie(e.type);
            break;
          case 22:
          case 23:
            Re(e), bs(), t !== null && k(za);
            break;
          case 24:
            Ie(Vt);
        }
      }
      function Rl(t, e) {
        try {
          var l = e.updateQueue, o = l !== null ? l.lastEffect : null;
          if (o !== null) {
            var u = o.next;
            l = u;
            do {
              if ((l.tag & t) === t) {
                o = void 0;
                var m = l.create, _ = l.inst;
                o = m(), _.destroy = o;
              }
              l = l.next;
            } while (l !== u);
          }
        } catch (O) {
          Mt(e, e.return, O);
        }
      }
      function Xn(t, e, l) {
        try {
          var o = e.updateQueue, u = o !== null ? o.lastEffect : null;
          if (u !== null) {
            var m = u.next;
            o = m;
            do {
              if ((o.tag & t) === t) {
                var _ = o.inst, O = _.destroy;
                if (O !== void 0) {
                  _.destroy = void 0, u = e;
                  var $ = l, P = O;
                  try {
                    P();
                  } catch (at) {
                    Mt(
                      u,
                      $,
                      at
                    );
                  }
                }
              }
              o = o.next;
            } while (o !== m);
          }
        } catch (at) {
          Mt(e, e.return, at);
        }
      }
      function od(t) {
        var e = t.updateQueue;
        if (e !== null) {
          var l = t.stateNode;
          try {
            eu(e, l);
          } catch (o) {
            Mt(t, t.return, o);
          }
        }
      }
      function cd(t, e, l) {
        l.props = ya(
          t.type,
          t.memoizedProps
        ), l.state = t.memoizedState;
        try {
          l.componentWillUnmount();
        } catch (o) {
          Mt(t, e, o);
        }
      }
      function Dl(t, e) {
        try {
          var l = t.ref;
          if (l !== null) {
            switch (t.tag) {
              case 26:
              case 27:
              case 5:
                var o = ql(t.stateNode);
                break;
              case 30:
                o = t.stateNode;
                break;
              default:
                o = t.stateNode;
            }
            typeof l == "function" ? t.refCleanup = l(o) : l.current = o;
          }
        } catch (u) {
          Mt(t, e, u);
        }
      }
      function fn(t, e) {
        var l = t.ref, o = t.refCleanup;
        if (l !== null)
          if (typeof o == "function")
            try {
              o();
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
      function ud(t) {
        var e = t.type, l = t.memoizedProps, o = t.stateNode;
        try {
          Kg(o, e, l, t);
        } catch (u) {
          Mt(t, t.return, u);
        }
      }
      function Xs(t, e, l) {
        try {
          Qg(
            t.stateNode,
            t.type,
            l,
            e,
            t
          );
        } catch (o) {
          Mt(t, t.return, o);
        }
      }
      function dd(t) {
        return t.tag === 5 || t.tag === 3 || (an ? t.tag === 26 : !1) || (le ? t.tag === 27 && Xa(t.type) : !1) || t.tag === 4;
      }
      function Zs(t) {
        t: for (; ; ) {
          for (; t.sibling === null; ) {
            if (t.return === null || dd(t.return)) return null;
            t = t.return;
          }
          for (t.sibling.return = t.return, t = t.sibling; t.tag !== 5 && t.tag !== 6 && t.tag !== 18; ) {
            if (le && t.tag === 27 && Xa(t.type) || t.flags & 2 || t.child === null || t.tag === 4) continue t;
            t.child.return = t, t = t.child;
          }
          if (!(t.flags & 2)) return t.stateNode;
        }
      }
      function Js(t, e, l) {
        var o = t.tag;
        if (o === 5 || o === 6)
          t = t.stateNode, e ? Zg(l, t, e) : Yg(l, t);
        else if (o !== 4 && (le && o === 27 && Xa(t.type) && (l = t.stateNode, e = null), t = t.child, t !== null))
          for (Js(t, e, l), t = t.sibling; t !== null; )
            Js(t, e, l), t = t.sibling;
      }
      function Zr(t, e, l) {
        var o = t.tag;
        if (o === 5 || o === 6)
          t = t.stateNode, e ? Xg(l, t, e) : Gg(l, t);
        else if (o !== 4 && (le && o === 27 && Xa(t.type) && (l = t.stateNode), t = t.child, t !== null))
          for (Zr(t, e, l), t = t.sibling; t !== null; )
            Zr(t, e, l), t = t.sibling;
      }
      function fd(t, e, l) {
        t = t.containerInfo;
        try {
          uf(t, l);
        } catch (o) {
          Mt(e, e.return, o);
        }
      }
      function md(t) {
        var e = t.stateNode, l = t.memoizedProps;
        try {
          L0(
            t.type,
            l,
            e,
            t
          );
        } catch (o) {
          Mt(t, t.return, o);
        }
      }
      function Ih(t, e) {
        for (vg(t.containerInfo), ce = e; ce !== null; )
          if (t = ce, e = t.child, (t.subtreeFlags & 1028) !== 0 && e !== null)
            e.return = t, ce = e;
          else
            for (; ce !== null; ) {
              t = ce;
              var l = t.alternate;
              switch (e = t.flags, t.tag) {
                case 0:
                  if ((e & 4) !== 0 && (e = t.updateQueue, e = e !== null ? e.events : null, e !== null))
                    for (var o = 0; o < e.length; o++) {
                      var u = e[o];
                      u.ref.impl = u.nextImpl;
                    }
                  break;
                case 11:
                case 15:
                  break;
                case 1:
                  if ((e & 1024) !== 0 && l !== null) {
                    e = void 0, o = t, u = l.memoizedProps, l = l.memoizedState;
                    var m = o.stateNode;
                    try {
                      var _ = ya(
                        o.type,
                        u
                      );
                      e = m.getSnapshotBeforeUpdate(
                        _,
                        l
                      ), m.__reactInternalSnapshotBeforeUpdate = e;
                    } catch (O) {
                      Mt(o, o.return, O);
                    }
                  }
                  break;
                case 3:
                  (e & 1024) !== 0 && ye && t0(t.stateNode.containerInfo);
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
                    throw Error(s(163));
              }
              if (e = t.sibling, e !== null) {
                e.return = t.return, ce = e;
                break;
              }
              ce = t.return;
            }
      }
      function pd(t, e, l) {
        var o = l.flags;
        switch (l.tag) {
          case 0:
          case 11:
          case 15:
            zn(t, l), o & 4 && Rl(5, l);
            break;
          case 1:
            if (zn(t, l), o & 4)
              if (t = l.stateNode, e === null)
                try {
                  t.componentDidMount();
                } catch (_) {
                  Mt(l, l.return, _);
                }
              else {
                var u = ya(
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
                } catch (_) {
                  Mt(
                    l,
                    l.return,
                    _
                  );
                }
              }
            o & 64 && od(l), o & 512 && Dl(l, l.return);
            break;
          case 3:
            if (zn(t, l), o & 64 && (o = l.updateQueue, o !== null)) {
              if (t = null, l.child !== null)
                switch (l.child.tag) {
                  case 27:
                  case 5:
                    t = ql(l.child.stateNode);
                    break;
                  case 1:
                    t = l.child.stateNode;
                }
              try {
                eu(o, t);
              } catch (_) {
                Mt(l, l.return, _);
              }
            }
            break;
          case 27:
            le && e === null && o & 4 && md(l);
          case 26:
          case 5:
            if (zn(t, l), e === null) {
              if (o & 4) ud(l);
              else if (o & 64) {
                t = l.type, e = l.memoizedProps, u = l.stateNode;
                try {
                  k0(
                    u,
                    t,
                    e,
                    l
                  );
                } catch (_) {
                  Mt(l, l.return, _);
                }
              }
            }
            o & 512 && Dl(l, l.return);
            break;
          case 12:
            zn(t, l);
            break;
          case 31:
            zn(t, l), o & 4 && gd(t, l);
            break;
          case 13:
            zn(t, l), o & 4 && bd(t, l), o & 64 && (o = l.memoizedState, o !== null && (o = o.dehydrated, o !== null && (l = rg.bind(
              null,
              l
            ), l0(o, l))));
            break;
          case 22:
            if (o = l.memoizedState !== null || Rn, !o) {
              e = e !== null && e.memoizedState !== null || ne, u = Rn;
              var m = ne;
              Rn = o, (ne = e) && !m ? Tn(
                t,
                l,
                (l.subtreeFlags & 8772) !== 0
              ) : zn(t, l), Rn = u, ne = m;
            }
            break;
          case 30:
            break;
          default:
            zn(t, l);
        }
      }
      function hd(t) {
        var e = t.alternate;
        e !== null && (t.alternate = null, hd(e)), t.child = null, t.deletions = null, t.sibling = null, t.tag === 5 && (e = t.stateNode, e !== null && zg(e)), t.stateNode = null, t.return = null, t.dependencies = null, t.memoizedProps = null, t.memoizedState = null, t.pendingProps = null, t.stateNode = null, t.updateQueue = null;
      }
      function en(t, e, l) {
        for (l = l.child; l !== null; )
          $s(
            t,
            e,
            l
          ), l = l.sibling;
      }
      function $s(t, e, l) {
        if (Ue && typeof Ue.onCommitFiberUnmount == "function")
          try {
            Ue.onCommitFiberUnmount(Yl, l);
          } catch {
          }
        switch (l.tag) {
          case 26:
            if (an) {
              ne || fn(l, e), en(
                t,
                e,
                l
              ), l.memoizedState ? vf(l.memoizedState) : l.stateNode && xf(l.stateNode);
              break;
            }
          case 27:
            if (le) {
              ne || fn(l, e);
              var o = ae, u = Me;
              Xa(l.type) && (ae = l.stateNode, Me = !1), en(
                t,
                e,
                l
              ), kf(l.stateNode), ae = o, Me = u;
              break;
            }
          case 5:
            ne || fn(l, e);
          case 6:
            if (ye) {
              if (o = ae, u = Me, ae = null, en(
                t,
                e,
                l
              ), ae = o, Me = u, ae !== null)
                if (Me)
                  try {
                    $g(ae, l.stateNode);
                  } catch (m) {
                    Mt(
                      l,
                      e,
                      m
                    );
                  }
                else
                  try {
                    Jg(ae, l.stateNode);
                  } catch (m) {
                    Mt(
                      l,
                      e,
                      m
                    );
                  }
            } else
              en(
                t,
                e,
                l
              );
            break;
          case 18:
            ye && ae !== null && (Me ? M0(
              ae,
              l.stateNode
            ) : C0(ae, l.stateNode));
            break;
          case 4:
            ye ? (o = ae, u = Me, ae = l.stateNode.containerInfo, Me = !0, en(
              t,
              e,
              l
            ), ae = o, Me = u) : (mn && fd(
              l.stateNode,
              l,
              of()
            ), en(
              t,
              e,
              l
            ));
            break;
          case 0:
          case 11:
          case 14:
          case 15:
            Xn(2, l, e), ne || Xn(4, l, e), en(
              t,
              e,
              l
            );
            break;
          case 1:
            ne || (fn(l, e), o = l.stateNode, typeof o.componentWillUnmount == "function" && cd(
              l,
              e,
              o
            )), en(
              t,
              e,
              l
            );
            break;
          case 21:
            en(
              t,
              e,
              l
            );
            break;
          case 22:
            ne = (o = ne) || l.memoizedState !== null, en(
              t,
              e,
              l
            ), ne = o;
            break;
          default:
            en(
              t,
              e,
              l
            );
        }
      }
      function gd(t, e) {
        if (xe && e.memoizedState === null && (t = e.alternate, t !== null && (t = t.memoizedState, t !== null))) {
          t = t.dehydrated;
          try {
            E0(t);
          } catch (l) {
            Mt(e, e.return, l);
          }
        }
      }
      function bd(t, e) {
        if (xe && e.memoizedState === null && (t = e.alternate, t !== null && (t = t.memoizedState, t !== null && (t = t.dehydrated, t !== null))))
          try {
            N0(t);
          } catch (l) {
            Mt(e, e.return, l);
          }
      }
      function Ph(t) {
        switch (t.tag) {
          case 31:
          case 13:
          case 19:
            var e = t.stateNode;
            return e === null && (e = t.stateNode = new Of()), e;
          case 22:
            return t = t.stateNode, e = t._retryCache, e === null && (e = t._retryCache = new Of()), e;
          default:
            throw Error(s(435, t.tag));
        }
      }
      function Jr(t, e) {
        var l = Ph(t);
        e.forEach(function(o) {
          if (!l.has(o)) {
            l.add(o);
            var u = ig.bind(null, t, o);
            o.then(u, u);
          }
        });
      }
      function ve(t, e) {
        var l = e.deletions;
        if (l !== null)
          for (var o = 0; o < l.length; o++) {
            var u = l[o], m = t, _ = e;
            if (ye) {
              var O = _;
              t: for (; O !== null; ) {
                switch (O.tag) {
                  case 27:
                    if (le) {
                      if (Xa(O.type)) {
                        ae = O.stateNode, Me = !1;
                        break t;
                      }
                      break;
                    }
                  case 5:
                    ae = O.stateNode, Me = !1;
                    break t;
                  case 3:
                  case 4:
                    ae = O.stateNode.containerInfo, Me = !0;
                    break t;
                }
                O = O.return;
              }
              if (ae === null) throw Error(s(160));
              $s(m, _, u), ae = null, Me = !1;
            } else $s(m, _, u);
            m = u.alternate, m !== null && (m.return = null), u.return = null;
          }
        if (e.subtreeFlags & 13886)
          for (e = e.child; e !== null; )
            vd(e, t), e = e.sibling;
      }
      function vd(t, e) {
        var l = t.alternate, o = t.flags;
        switch (t.tag) {
          case 0:
          case 11:
          case 14:
          case 15:
            ve(e, t), ke(t), o & 4 && (Xn(3, t, t.return), Rl(3, t), Xn(5, t, t.return));
            break;
          case 1:
            ve(e, t), ke(t), o & 512 && (ne || l === null || fn(l, l.return)), o & 64 && Rn && (t = t.updateQueue, t !== null && (o = t.callbacks, o !== null && (l = t.shared.hiddenCallbacks, t.shared.hiddenCallbacks = l === null ? o : l.concat(o))));
            break;
          case 26:
            if (an) {
              var u = ln;
              if (ve(e, t), ke(t), o & 512 && (ne || l === null || fn(l, l.return)), o & 4) {
                o = l !== null ? l.memoizedState : null;
                var m = t.memoizedState;
                l === null ? m === null ? t.stateNode === null ? t.stateNode = D0(
                  u,
                  t.type,
                  t.memoizedProps,
                  t
                ) : yf(
                  u,
                  t.type,
                  t.stateNode
                ) : t.stateNode = bf(
                  u,
                  m,
                  t.memoizedProps
                ) : o !== m ? (o === null ? l.stateNode !== null && xf(l.stateNode) : vf(o), m === null ? yf(
                  u,
                  t.type,
                  t.stateNode
                ) : bf(
                  u,
                  m,
                  t.memoizedProps
                )) : m === null && t.stateNode !== null && Xs(
                  t,
                  t.memoizedProps,
                  l.memoizedProps
                );
              }
              break;
            }
          case 27:
            if (le) {
              ve(e, t), ke(t), o & 512 && (ne || l === null || fn(l, l.return)), l !== null && o & 4 && Xs(
                t,
                t.memoizedProps,
                l.memoizedProps
              );
              break;
            }
          case 5:
            if (ve(e, t), ke(t), o & 512 && (ne || l === null || fn(l, l.return)), ye) {
              if (t.flags & 32) {
                u = t.stateNode;
                try {
                  sf(u);
                } catch (et) {
                  Mt(t, t.return, et);
                }
              }
              o & 4 && t.stateNode != null && (u = t.memoizedProps, Xs(
                t,
                u,
                l !== null ? l.memoizedProps : u
              )), o & 1024 && (Uo = !0);
            } else
              mn && t.alternate !== null && (t.alternate.stateNode = t.stateNode);
            break;
          case 6:
            if (ve(e, t), ke(t), o & 4 && ye) {
              if (t.stateNode === null)
                throw Error(s(162));
              o = t.memoizedProps, l = l !== null ? l.memoizedProps : o, u = t.stateNode;
              try {
                Vg(u, l, o);
              } catch (et) {
                Mt(t, t.return, et);
              }
            }
            break;
          case 3:
            if (an ? (H0(), u = ln, ln = wo(e.containerInfo), ve(e, t), ln = u) : ve(e, t), ke(t), o & 4) {
              if (ye && xe && l !== null && l.memoizedState.isDehydrated)
                try {
                  S0(e.containerInfo);
                } catch (et) {
                  Mt(t, t.return, et);
                }
              if (mn) {
                o = e.containerInfo, l = e.pendingChildren;
                try {
                  uf(o, l);
                } catch (et) {
                  Mt(t, t.return, et);
                }
              }
            }
            Uo && (Uo = !1, yd(t));
            break;
          case 4:
            an ? (l = ln, ln = wo(
              t.stateNode.containerInfo
            ), ve(e, t), ke(t), ln = l) : (ve(e, t), ke(t)), o & 4 && mn && fd(
              t.stateNode,
              t,
              t.stateNode.pendingChildren
            );
            break;
          case 12:
            ve(e, t), ke(t);
            break;
          case 31:
            ve(e, t), ke(t), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, Jr(t, o)));
            break;
          case 13:
            ve(e, t), ke(t), t.child.flags & 8192 && t.memoizedState !== null != (l !== null && l.memoizedState !== null) && (wi = Ce()), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, Jr(t, o)));
            break;
          case 22:
            u = t.memoizedState !== null;
            var _ = l !== null && l.memoizedState !== null, O = Rn, $ = ne;
            if (Rn = O || u, ne = $ || _, ve(e, t), ne = $, Rn = O, ke(t), o & 8192 && (e = t.stateNode, e._visibility = u ? e._visibility & -2 : e._visibility | 1, u && (l === null || _ || Rn || ne || xa(t)), ye)) {
              t: if (l = null, ye)
                for (e = t; ; ) {
                  if (e.tag === 5 || an && e.tag === 26) {
                    if (l === null) {
                      _ = l = e;
                      try {
                        m = _.stateNode, u ? Wg(m) : Ig(
                          _.stateNode,
                          _.memoizedProps
                        );
                      } catch (et) {
                        Mt(_, _.return, et);
                      }
                    }
                  } else if (e.tag === 6) {
                    if (l === null) {
                      _ = e;
                      try {
                        var P = _.stateNode;
                        u ? Fg(P) : Pg(P, _.memoizedProps);
                      } catch (et) {
                        Mt(_, _.return, et);
                      }
                    }
                  } else if (e.tag === 18) {
                    if (l === null) {
                      _ = e;
                      try {
                        var at = _.stateNode;
                        u ? A0(at) : j0(_.stateNode);
                      } catch (et) {
                        Mt(_, _.return, et);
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
            o & 4 && (o = t.updateQueue, o !== null && (l = o.retryQueue, l !== null && (o.retryQueue = null, Jr(t, l))));
            break;
          case 19:
            ve(e, t), ke(t), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, Jr(t, o)));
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
            for (var l, o = t.return; o !== null; ) {
              if (dd(o)) {
                l = o;
                break;
              }
              o = o.return;
            }
            if (ye) {
              if (l == null) throw Error(s(160));
              switch (l.tag) {
                case 27:
                  if (le) {
                    var u = l.stateNode, m = Zs(t);
                    Zr(t, m, u);
                    break;
                  }
                case 5:
                  var _ = l.stateNode;
                  l.flags & 32 && (sf(_), l.flags &= -33);
                  var O = Zs(t);
                  Zr(t, O, _);
                  break;
                case 3:
                case 4:
                  var $ = l.stateNode.containerInfo, P = Zs(t);
                  Js(
                    t,
                    P,
                    $
                  );
                  break;
                default:
                  throw Error(s(161));
              }
            }
          } catch (at) {
            Mt(t, t.return, at);
          }
          t.flags &= -3;
        }
        e & 4096 && (t.flags &= -4097);
      }
      function yd(t) {
        if (t.subtreeFlags & 1024)
          for (t = t.child; t !== null; ) {
            var e = t;
            yd(e), e.tag === 5 && e.flags & 1024 && jg(e.stateNode), t = t.sibling;
          }
      }
      function zn(t, e) {
        if (e.subtreeFlags & 8772)
          for (e = e.child; e !== null; )
            pd(t, e.alternate, e), e = e.sibling;
      }
      function xa(t) {
        for (t = t.child; t !== null; ) {
          var e = t;
          switch (e.tag) {
            case 0:
            case 11:
            case 14:
            case 15:
              Xn(4, e, e.return), xa(e);
              break;
            case 1:
              fn(e, e.return);
              var l = e.stateNode;
              typeof l.componentWillUnmount == "function" && cd(
                e,
                e.return,
                l
              ), xa(e);
              break;
            case 27:
              le && kf(e.stateNode);
            case 26:
            case 5:
              fn(e, e.return), xa(e);
              break;
            case 22:
              e.memoizedState === null && xa(e);
              break;
            case 30:
              xa(e);
              break;
            default:
              xa(e);
          }
          t = t.sibling;
        }
      }
      function Tn(t, e, l) {
        for (l = l && (e.subtreeFlags & 8772) !== 0, e = e.child; e !== null; ) {
          var o = e.alternate, u = t, m = e, _ = m.flags;
          switch (m.tag) {
            case 0:
            case 11:
            case 15:
              Tn(
                u,
                m,
                l
              ), Rl(4, m);
              break;
            case 1:
              if (Tn(
                u,
                m,
                l
              ), o = m, u = o.stateNode, typeof u.componentDidMount == "function")
                try {
                  u.componentDidMount();
                } catch (P) {
                  Mt(o, o.return, P);
                }
              if (o = m, u = o.updateQueue, u !== null) {
                var O = o.stateNode;
                try {
                  var $ = u.shared.hiddenCallbacks;
                  if ($ !== null)
                    for (u.shared.hiddenCallbacks = null, u = 0; u < $.length; u++)
                      tu($[u], O);
                } catch (P) {
                  Mt(o, o.return, P);
                }
              }
              l && _ & 64 && od(m), Dl(m, m.return);
              break;
            case 27:
              le && md(m);
            case 26:
            case 5:
              Tn(
                u,
                m,
                l
              ), l && o === null && _ & 4 && ud(m), Dl(m, m.return);
              break;
            case 12:
              Tn(
                u,
                m,
                l
              );
              break;
            case 31:
              Tn(
                u,
                m,
                l
              ), l && _ & 4 && gd(u, m);
              break;
            case 13:
              Tn(
                u,
                m,
                l
              ), l && _ & 4 && bd(u, m);
              break;
            case 22:
              m.memoizedState === null && Tn(
                u,
                m,
                l
              ), Dl(m, m.return);
              break;
            case 30:
              break;
            default:
              Tn(
                u,
                m,
                l
              );
          }
          e = e.sibling;
        }
      }
      function Ws(t, e) {
        var l = null;
        t !== null && t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), t = null, e.memoizedState !== null && e.memoizedState.cachePool !== null && (t = e.memoizedState.cachePool.pool), t !== l && (t != null && t.refCount++, l != null && ze(l));
      }
      function Fs(t, e) {
        t = null, e.alternate !== null && (t = e.alternate.memoizedState.cache), e = e.memoizedState.cache, e !== t && (e.refCount++, t != null && ze(t));
      }
      function nn(t, e, l, o) {
        if (e.subtreeFlags & 10256)
          for (e = e.child; e !== null; )
            xd(
              t,
              e,
              l,
              o
            ), e = e.sibling;
      }
      function xd(t, e, l, o) {
        var u = e.flags;
        switch (e.tag) {
          case 0:
          case 11:
          case 15:
            nn(
              t,
              e,
              l,
              o
            ), u & 2048 && Rl(9, e);
            break;
          case 1:
            nn(
              t,
              e,
              l,
              o
            );
            break;
          case 3:
            nn(
              t,
              e,
              l,
              o
            ), u & 2048 && (t = null, e.alternate !== null && (t = e.alternate.memoizedState.cache), e = e.memoizedState.cache, e !== t && (e.refCount++, t != null && ze(t)));
            break;
          case 12:
            if (u & 2048) {
              nn(
                t,
                e,
                l,
                o
              ), t = e.stateNode;
              try {
                var m = e.memoizedProps, _ = m.id, O = m.onPostCommit;
                typeof O == "function" && O(
                  _,
                  e.alternate === null ? "mount" : "update",
                  t.passiveEffectDuration,
                  -0
                );
              } catch ($) {
                Mt(e, e.return, $);
              }
            } else
              nn(
                t,
                e,
                l,
                o
              );
            break;
          case 31:
            nn(
              t,
              e,
              l,
              o
            );
            break;
          case 13:
            nn(
              t,
              e,
              l,
              o
            );
            break;
          case 23:
            break;
          case 22:
            m = e.stateNode, _ = e.alternate, e.memoizedState !== null ? m._visibility & 2 ? nn(
              t,
              e,
              l,
              o
            ) : Bl(
              t,
              e
            ) : m._visibility & 2 ? nn(
              t,
              e,
              l,
              o
            ) : (m._visibility |= 2, La(
              t,
              e,
              l,
              o,
              (e.subtreeFlags & 10256) !== 0 || !1
            )), u & 2048 && Ws(_, e);
            break;
          case 24:
            nn(
              t,
              e,
              l,
              o
            ), u & 2048 && Fs(e.alternate, e);
            break;
          default:
            nn(
              t,
              e,
              l,
              o
            );
        }
      }
      function La(t, e, l, o, u) {
        for (u = u && ((e.subtreeFlags & 10256) !== 0 || !1), e = e.child; e !== null; ) {
          var m = t, _ = e, O = l, $ = o, P = _.flags;
          switch (_.tag) {
            case 0:
            case 11:
            case 15:
              La(
                m,
                _,
                O,
                $,
                u
              ), Rl(8, _);
              break;
            case 23:
              break;
            case 22:
              var at = _.stateNode;
              _.memoizedState !== null ? at._visibility & 2 ? La(
                m,
                _,
                O,
                $,
                u
              ) : Bl(
                m,
                _
              ) : (at._visibility |= 2, La(
                m,
                _,
                O,
                $,
                u
              )), u && P & 2048 && Ws(
                _.alternate,
                _
              );
              break;
            case 24:
              La(
                m,
                _,
                O,
                $,
                u
              ), u && P & 2048 && Fs(_.alternate, _);
              break;
            default:
              La(
                m,
                _,
                O,
                $,
                u
              );
          }
          e = e.sibling;
        }
      }
      function Bl(t, e) {
        if (e.subtreeFlags & 10256)
          for (e = e.child; e !== null; ) {
            var l = t, o = e, u = o.flags;
            switch (o.tag) {
              case 22:
                Bl(l, o), u & 2048 && Ws(
                  o.alternate,
                  o
                );
                break;
              case 24:
                Bl(l, o), u & 2048 && Fs(
                  o.alternate,
                  o
                );
                break;
              default:
                Bl(l, o);
            }
            e = e.sibling;
          }
      }
      function wa(t, e, l) {
        if (t.subtreeFlags & il)
          for (t = t.child; t !== null; )
            wd(
              t,
              e,
              l
            ), t = t.sibling;
      }
      function wd(t, e, l) {
        switch (t.tag) {
          case 26:
            if (wa(
              t,
              e,
              l
            ), t.flags & il)
              if (t.memoizedState !== null)
                q0(
                  l,
                  ln,
                  t.memoizedState,
                  t.memoizedProps
                );
              else {
                var o = t.stateNode, u = t.type;
                t = t.memoizedProps, ((e & 335544128) === e || vo(u, t)) && rf(l, o, u, t);
              }
            break;
          case 5:
            wa(
              t,
              e,
              l
            ), t.flags & il && (o = t.stateNode, u = t.type, t = t.memoizedProps, ((e & 335544128) === e || vo(u, t)) && rf(l, o, u, t));
            break;
          case 3:
          case 4:
            an ? (o = ln, ln = wo(
              t.stateNode.containerInfo
            ), wa(
              t,
              e,
              l
            ), ln = o) : wa(
              t,
              e,
              l
            );
            break;
          case 22:
            t.memoizedState === null && (o = t.alternate, o !== null && o.memoizedState !== null ? (o = il, il = 16777216, wa(
              t,
              e,
              l
            ), il = o) : wa(
              t,
              e,
              l
            ));
            break;
          default:
            wa(
              t,
              e,
              l
            );
        }
      }
      function _d(t) {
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
              var o = e[l];
              ce = o, Sd(
                o,
                t
              );
            }
          _d(t);
        }
        if (t.subtreeFlags & 10256)
          for (t = t.child; t !== null; )
            kd(t), t = t.sibling;
      }
      function kd(t) {
        switch (t.tag) {
          case 0:
          case 11:
          case 15:
            Hl(t), t.flags & 2048 && Xn(9, t, t.return);
            break;
          case 3:
            Hl(t);
            break;
          case 12:
            Hl(t);
            break;
          case 22:
            var e = t.stateNode;
            t.memoizedState !== null && e._visibility & 2 && (t.return === null || t.return.tag !== 13) ? (e._visibility &= -3, $r(t)) : Hl(t);
            break;
          default:
            Hl(t);
        }
      }
      function $r(t) {
        var e = t.deletions;
        if ((t.flags & 16) !== 0) {
          if (e !== null)
            for (var l = 0; l < e.length; l++) {
              var o = e[l];
              ce = o, Sd(
                o,
                t
              );
            }
          _d(t);
        }
        for (t = t.child; t !== null; ) {
          switch (e = t, e.tag) {
            case 0:
            case 11:
            case 15:
              Xn(8, e, e.return), $r(e);
              break;
            case 22:
              l = e.stateNode, l._visibility & 2 && (l._visibility &= -3, $r(e));
              break;
            default:
              $r(e);
          }
          t = t.sibling;
        }
      }
      function Sd(t, e) {
        for (; ce !== null; ) {
          var l = ce;
          switch (l.tag) {
            case 0:
            case 11:
            case 15:
              Xn(8, l, e);
              break;
            case 23:
            case 22:
              if (l.memoizedState !== null && l.memoizedState.cachePool !== null) {
                var o = l.memoizedState.cachePool.pool;
                o != null && o.refCount++;
              }
              break;
            case 24:
              ze(l.memoizedState.cache);
          }
          if (o = l.child, o !== null) o.return = l, ce = o;
          else
            t: for (l = t; ce !== null; ) {
              o = ce;
              var u = o.sibling, m = o.return;
              if (hd(o), o === l) {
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
      function Is(t) {
        var e = kg(t);
        if (e != null) {
          if (typeof e.memoizedProps["data-testname"] != "string")
            throw Error(s(364));
          return e;
        }
        if (t = Dg(t), t === null) throw Error(s(362));
        return t.stateNode.current;
      }
      function Ps(t, e) {
        var l = t.tag;
        switch (e.$$typeof) {
          case gi:
            if (t.type === e.value) return !0;
            break;
          case bi:
            t: {
              for (e = e.value, t = [t, 0], l = 0; l < t.length; ) {
                var o = t[l++], u = o.tag, m = t[l++], _ = e[m];
                if (u !== 5 && u !== 26 && u !== 27 || !Gl(o)) {
                  for (; _ != null && Ps(o, _); )
                    m++, _ = e[m];
                  if (m === e.length) {
                    e = !0;
                    break t;
                  } else
                    for (o = o.child; o !== null; )
                      t.push(o, m), o = o.sibling;
                }
              }
              e = !1;
            }
            return e;
          case vi:
            if ((l === 5 || l === 26 || l === 27) && Ug(t.stateNode, e.value))
              return !0;
            break;
          case xi:
            if ((l === 5 || l === 6 || l === 26 || l === 27) && (t = Hg(t), t !== null && 0 <= t.indexOf(e.value)))
              return !0;
            break;
          case yi:
            if ((l === 5 || l === 26 || l === 27) && (t = t.memoizedProps["data-testname"], typeof t == "string" && t.toLowerCase() === e.value.toLowerCase()))
              return !0;
            break;
          default:
            throw Error(s(365));
        }
        return !1;
      }
      function to(t) {
        switch (t.$$typeof) {
          case gi:
            return "<" + (g(t.value) || "Unknown") + ">";
          case bi:
            return ":has(" + (to(t) || "") + ")";
          case vi:
            return '[role="' + t.value + '"]';
          case xi:
            return '"' + t.value + '"';
          case yi:
            return '[data-testname="' + t.value + '"]';
          default:
            throw Error(s(365));
        }
      }
      function Ed(t, e) {
        var l = [];
        t = [t, 0];
        for (var o = 0; o < t.length; ) {
          var u = t[o++], m = u.tag, _ = t[o++], O = e[_];
          if (m !== 5 && m !== 26 && m !== 27 || !Gl(u)) {
            for (; O != null && Ps(u, O); )
              _++, O = e[_];
            if (_ === e.length) l.push(u);
            else
              for (u = u.child; u !== null; )
                t.push(u, _), u = u.sibling;
          }
        }
        return l;
      }
      function eo(t, e) {
        if (!Ll) throw Error(s(363));
        t = Is(t), t = Ed(t, e), e = [], t = Array.from(t);
        for (var l = 0; l < t.length; ) {
          var o = t[l++], u = o.tag;
          if (u === 5 || u === 26 || u === 27)
            Gl(o) || e.push(o.stateNode);
          else
            for (o = o.child; o !== null; )
              t.push(o), o = o.sibling;
        }
        return e;
      }
      function De() {
        return (Nt & 2) !== 0 && Tt !== 0 ? Tt & -Tt : mt.T !== null ? El() : Eg();
      }
      function Nd() {
        if (Ye === 0)
          if ((Tt & 536870912) === 0 || Ct) {
            var t = ai;
            ai <<= 1, (ai & 3932160) === 0 && (ai = 262144), Ye = t;
          } else Ye = 536870912;
        return t = Le.current, t !== null && (t.flags |= 32), Ye;
      }
      function Te(t, e, l) {
        (t === Bt && (Rt === 2 || Rt === 9) || t.cancelPendingCommit !== null) && (Ga(t, 0), Zn(
          t,
          Tt,
          Ye,
          !1
        )), I(t, l), ((Nt & 2) === 0 || t !== Bt) && (t === Bt && ((Nt & 2) === 0 && (Aa |= l), $t === 4 && Zn(
          t,
          Tt,
          Ye,
          !1
        )), Oe(t));
      }
      function zd(t, e, l) {
        if ((Nt & 6) !== 0) throw Error(s(327));
        var o = !l && (e & 127) === 0 && (e & t.expiredLanes) === 0 || S(t, e), u = o ? ng(t, e) : ao(t, e, !0), m = o;
        do {
          if (u === 0) {
            sl && !o && Zn(t, e, 0, !1);
            break;
          } else {
            if (l = t.current.alternate, m && !tg(l)) {
              u = ao(t, e, !1), m = !1;
              continue;
            }
            if (u === 2) {
              if (m = e, t.errorRecoveryDisabledLanes & m)
                var _ = 0;
              else
                _ = t.pendingLanes & -536870913, _ = _ !== 0 ? _ : _ & 536870912 ? 536870912 : 0;
              if (_ !== 0) {
                e = _;
                t: {
                  var O = t;
                  u = Wl;
                  var $ = xe && O.current.memoizedState.isDehydrated;
                  if ($ && (Ga(O, _).flags |= 256), _ = ao(
                    O,
                    _,
                    !1
                  ), _ !== 2) {
                    if (qo && !$) {
                      O.errorRecoveryDisabledLanes |= m, Aa |= m, u = 4;
                      break t;
                    }
                    m = Ae, Ae = u, m !== null && (Ae === null ? Ae = m : Ae.push.apply(
                      Ae,
                      m
                    ));
                  }
                  u = _;
                }
                if (m = !1, u !== 2) continue;
              }
            }
            if (u === 1) {
              Ga(t, 0), Zn(t, e, 0, !0);
              break;
            }
            t: {
              switch (o = t, m = u, m) {
                case 0:
                case 1:
                  throw Error(s(345));
                case 4:
                  if ((e & 4194048) !== e) break;
                case 6:
                  Zn(
                    o,
                    e,
                    Ye,
                    !ta
                  );
                  break t;
                case 2:
                  Ae = null;
                  break;
                case 3:
                case 5:
                  break;
                default:
                  throw Error(s(329));
              }
              if ((e & 62914560) === e && (u = wi + 300 - Ce(), 10 < u)) {
                if (Zn(
                  o,
                  e,
                  Ye,
                  !ta
                ), G(o, 0, !0) !== 0) break t;
                Bn = e, o.timeoutHandle = wg(
                  Td.bind(
                    null,
                    o,
                    l,
                    Ae,
                    _i,
                    Go,
                    e,
                    Ye,
                    Aa,
                    ol,
                    ta,
                    m,
                    "Throttled",
                    -0,
                    0
                  ),
                  u
                );
                break t;
              }
              Td(
                o,
                l,
                Ae,
                _i,
                Go,
                e,
                Ye,
                Aa,
                ol,
                ta,
                m,
                null,
                -0,
                0
              );
            }
          }
          break;
        } while (!0);
        Oe(t);
      }
      function Td(t, e, l, o, u, m, _, O, $, P, at, et, st, xt) {
        if (t.timeoutHandle = ka, et = e.subtreeFlags, et & 8192 || (et & 16785408) === 16785408) {
          et = Mg(), wd(
            e,
            m,
            et
          );
          var pe = (m & 62914560) === m ? wi - Ce() : (m & 4194048) === m ? Rf - Ce() : 0;
          if (pe = Ag(
            et,
            pe
          ), pe !== null) {
            Bn = m, t.cancelPendingCommit = pe(
              Hd.bind(
                null,
                t,
                e,
                m,
                l,
                o,
                u,
                _,
                O,
                $,
                at,
                et,
                null,
                st,
                xt
              )
            ), Zn(t, m, _, !P);
            return;
          }
        }
        Hd(
          t,
          e,
          m,
          l,
          o,
          u,
          _,
          O,
          $
        );
      }
      function tg(t) {
        for (var e = t; ; ) {
          var l = e.tag;
          if ((l === 0 || l === 11 || l === 15) && e.flags & 16384 && (l = e.updateQueue, l !== null && (l = l.stores, l !== null)))
            for (var o = 0; o < l.length; o++) {
              var u = l[o], m = u.getSnapshot;
              u = u.value;
              try {
                if (!qe(m(), u)) return !1;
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
      function Zn(t, e, l, o) {
        e &= ~Lo, e &= ~Aa, t.suspendedLanes |= e, t.pingedLanes &= ~e, o && (t.warmLanes |= e), o = t.expirationTimes;
        for (var u = e; 0 < u; ) {
          var m = 31 - He(u), _ = 1 << m;
          o[m] = -1, u &= ~_;
        }
        l !== 0 && h(t, l, e);
      }
      function Cd() {
        return (Nt & 6) === 0 ? (Gn(0), !1) : !0;
      }
      function no() {
        if (zt !== null) {
          if (Rt === 0)
            var t = zt.return;
          else
            t = zt, jn = Ea = null, ks(t), el = null, Xl = 0, t = zt;
          for (; t !== null; )
            sd(t.alternate, t), t = t.return;
          zt = null;
        }
      }
      function Ga(t, e) {
        var l = t.timeoutHandle;
        l !== ka && (t.timeoutHandle = ka, _g(l)), l = t.cancelPendingCommit, l !== null && (t.cancelPendingCommit = null, l()), Bn = 0, no(), Bt = t, zt = l = Cn(t.current, null), Tt = e, Rt = 0, Ge = null, ta = !1, sl = S(t, e), qo = !1, ol = Ye = Lo = Aa = ea = $t = 0, Ae = Wl = null, Go = !1, (e & 8) !== 0 && (e |= e & 32);
        var o = t.entangledLanes;
        if (o !== 0)
          for (t = t.entanglements, o &= e; 0 < o; ) {
            var u = 31 - He(o), m = 1 << u;
            e |= t[u], o &= ~m;
          }
        return Dn = e, Ar(), l;
      }
      function Md(t, e) {
        wt = null, mt.H = Jl, e === tl || e === di ? (e = Gt(), Rt = 3) : e === Ao ? (e = Gt(), Rt = 4) : Rt = e === Bo ? 8 : e !== null && typeof e == "object" && typeof e.then == "function" ? 6 : 1, Ge = e, zt === null && ($t = 1, Gr(
          t,
          H(e, t.current)
        ));
      }
      function Ad() {
        var t = Le.current;
        return t === null ? !0 : (Tt & 4194048) === Tt ? $e === null : (Tt & 62914560) === Tt || (Tt & 536870912) !== 0 ? t === $e : !1;
      }
      function jd() {
        var t = mt.H;
        return mt.H = Jl, t === null ? Jl : t;
      }
      function Od() {
        var t = mt.A;
        return mt.A = tb, t;
      }
      function Wr() {
        $t = 4, ta || (Tt & 4194048) !== Tt && Le.current !== null || (sl = !0), (ea & 134217727) === 0 && (Aa & 134217727) === 0 || Bt === null || Zn(
          Bt,
          Tt,
          Ye,
          !1
        );
      }
      function ao(t, e, l) {
        var o = Nt;
        Nt |= 2;
        var u = jd(), m = Od();
        (Bt !== t || Tt !== e) && (_i = null, Ga(t, e)), e = !1;
        var _ = $t;
        t: do
          try {
            if (Rt !== 0 && zt !== null) {
              var O = zt, $ = Ge;
              switch (Rt) {
                case 8:
                  no(), _ = 6;
                  break t;
                case 3:
                case 2:
                case 9:
                case 6:
                  Le.current === null && (e = !0);
                  var P = Rt;
                  if (Rt = 0, Ge = null, Ya(t, O, $, P), l && sl) {
                    _ = 0;
                    break t;
                  }
                  break;
                default:
                  P = Rt, Rt = 0, Ge = null, Ya(t, O, $, P);
              }
            }
            eg(), _ = $t;
            break;
          } catch (at) {
            Md(t, at);
          }
        while (!0);
        return e && t.shellSuspendCounter++, jn = Ea = null, Nt = o, mt.H = u, mt.A = m, zt === null && (Bt = null, Tt = 0, Ar()), _;
      }
      function eg() {
        for (; zt !== null; ) Rd(zt);
      }
      function ng(t, e) {
        var l = Nt;
        Nt |= 2;
        var o = jd(), u = Od();
        Bt !== t || Tt !== e ? (_i = null, Fl = Ce() + 500, Ga(t, e)) : sl = S(
          t,
          e
        );
        t: do
          try {
            if (Rt !== 0 && zt !== null) {
              e = zt;
              var m = Ge;
              e: switch (Rt) {
                case 1:
                  Rt = 0, Ge = null, Ya(t, e, m, 1);
                  break;
                case 2:
                case 9:
                  if (it(m)) {
                    Rt = 0, Ge = null, Dd(e);
                    break;
                  }
                  e = function() {
                    Rt !== 2 && Rt !== 9 || Bt !== t || (Rt = 7), Oe(t);
                  }, m.then(e, e);
                  break t;
                case 3:
                  Rt = 7;
                  break t;
                case 4:
                  Rt = 5;
                  break t;
                case 7:
                  it(m) ? (Rt = 0, Ge = null, Dd(e)) : (Rt = 0, Ge = null, Ya(t, e, m, 7));
                  break;
                case 5:
                  var _ = null;
                  switch (zt.tag) {
                    case 26:
                      _ = zt.memoizedState;
                    case 5:
                    case 27:
                      var O = zt, $ = O.type, P = O.pendingProps;
                      if (_ ? wf(_) : lf(O.stateNode, $, P)) {
                        Rt = 0, Ge = null;
                        var at = O.sibling;
                        if (at !== null) zt = at;
                        else {
                          var et = O.return;
                          et !== null ? (zt = et, Fr(et)) : zt = null;
                        }
                        break e;
                      }
                  }
                  Rt = 0, Ge = null, Ya(t, e, m, 5);
                  break;
                case 6:
                  Rt = 0, Ge = null, Ya(t, e, m, 6);
                  break;
                case 8:
                  no(), $t = 6;
                  break t;
                default:
                  throw Error(s(462));
              }
            }
            ag();
            break;
          } catch (st) {
            Md(t, st);
          }
        while (!0);
        return jn = Ea = null, mt.H = o, mt.A = u, Nt = l, zt !== null ? 0 : (Bt = null, Tt = 0, Ar(), $t);
      }
      function ag() {
        for (; zt !== null && !V0(); )
          Rd(zt);
      }
      function Rd(t) {
        var e = nd(
          t.alternate,
          t,
          Dn
        );
        t.memoizedProps = t.pendingProps, e === null ? Fr(t) : zt = e;
      }
      function Dd(t) {
        var e = t, l = e.alternate;
        switch (e.tag) {
          case 15:
          case 0:
            e = Wu(
              l,
              e,
              e.pendingProps,
              e.type,
              void 0,
              Tt
            );
            break;
          case 11:
            e = Wu(
              l,
              e,
              e.pendingProps,
              e.type.render,
              e.ref,
              Tt
            );
            break;
          case 5:
            ks(e);
          default:
            sd(l, e), e = zt = Qd(e, Dn), e = nd(l, e, Dn);
        }
        t.memoizedProps = t.pendingProps, e === null ? Fr(t) : zt = e;
      }
      function Ya(t, e, l, o) {
        jn = Ea = null, ks(e), el = null, Xl = 0;
        var u = e.return;
        try {
          if (Zh(
            t,
            u,
            e,
            l,
            Tt
          )) {
            $t = 1, Gr(
              t,
              H(l, t.current)
            ), zt = null;
            return;
          }
        } catch (m) {
          if (u !== null) throw zt = u, m;
          $t = 1, Gr(
            t,
            H(l, t.current)
          ), zt = null;
          return;
        }
        e.flags & 32768 ? (Ct || o === 1 ? t = !0 : sl || (Tt & 536870912) !== 0 ? t = !1 : (ta = t = !0, (o === 2 || o === 9 || o === 3 || o === 6) && (o = Le.current, o !== null && o.tag === 13 && (o.flags |= 16384))), Bd(e, t)) : Fr(e);
      }
      function Fr(t) {
        var e = t;
        do {
          if ((e.flags & 32768) !== 0) {
            Bd(
              e,
              ta
            );
            return;
          }
          t = e.return;
          var l = Wh(
            e.alternate,
            e,
            Dn
          );
          if (l !== null) {
            zt = l;
            return;
          }
          if (e = e.sibling, e !== null) {
            zt = e;
            return;
          }
          zt = e = t;
        } while (e !== null);
        $t === 0 && ($t = 5);
      }
      function Bd(t, e) {
        do {
          var l = Fh(t.alternate, t);
          if (l !== null) {
            l.flags &= 32767, zt = l;
            return;
          }
          if (l = t.return, l !== null && (l.flags |= 32768, l.subtreeFlags = 0, l.deletions = null), !e && (t = t.sibling, t !== null)) {
            zt = t;
            return;
          }
          zt = t = l;
        } while (t !== null);
        $t = 6, zt = null;
      }
      function Hd(t, e, l, o, u, m, _, O, $) {
        t.cancelPendingCommit = null;
        do
          Ul();
        while (re !== 0);
        if ((Nt & 6) !== 0) throw Error(s(327));
        if (e !== null) {
          if (e === t.current)
            throw Error(s(177));
          if (m = e.lanes | e.childLanes, m |= jo, w(
            t,
            l,
            m,
            _,
            O,
            $
          ), t === Bt && (zt = Bt = null, Tt = 0), cl = e, aa = t, Bn = l, Yo = m, Vo = u, Df = o, (e.subtreeFlags & 10256) !== 0 || (e.flags & 10256) !== 0 ? (t.callbackNode = null, t.callbackPriority = 0, sg(So, function() {
            return Yd(), null;
          })) : (t.callbackNode = null, t.callbackPriority = 0), o = (e.flags & 13878) !== 0, (e.subtreeFlags & 13878) !== 0 || o) {
            o = mt.T, mt.T = null, u = An(), oe(2), _ = Nt, Nt |= 4;
            try {
              Ih(t, e, l);
            } finally {
              Nt = _, oe(u), mt.T = o;
            }
          }
          re = 1, Ud(), qd(), Ld();
        }
      }
      function Ud() {
        if (re === 1) {
          re = 0;
          var t = aa, e = cl, l = (e.flags & 13878) !== 0;
          if ((e.subtreeFlags & 13878) !== 0 || l) {
            l = mt.T, mt.T = null;
            var o = An();
            oe(2);
            var u = Nt;
            Nt |= 4;
            try {
              vd(e, t), yg(t.containerInfo);
            } finally {
              Nt = u, oe(o), mt.T = l;
            }
          }
          t.current = e, re = 2;
        }
      }
      function qd() {
        if (re === 2) {
          re = 0;
          var t = aa, e = cl, l = (e.flags & 8772) !== 0;
          if ((e.subtreeFlags & 8772) !== 0 || l) {
            l = mt.T, mt.T = null;
            var o = An();
            oe(2);
            var u = Nt;
            Nt |= 4;
            try {
              pd(t, e.alternate, e);
            } finally {
              Nt = u, oe(o), mt.T = l;
            }
          }
          re = 3;
        }
      }
      function Ld() {
        if (re === 4 || re === 3) {
          re = 0, K0();
          var t = aa, e = cl, l = Bn, o = Df;
          (e.subtreeFlags & 10256) !== 0 || (e.flags & 10256) !== 0 ? re = 5 : (re = 0, cl = aa = null, Gd(t, t.pendingLanes));
          var u = t.pendingLanes;
          if (u === 0 && (na = null), M(l), e = e.stateNode, Ue && typeof Ue.onCommitFiberRoot == "function")
            try {
              Ue.onCommitFiberRoot(
                Yl,
                e,
                void 0,
                (e.current.flags & 128) === 128
              );
            } catch {
            }
          if (o !== null) {
            e = mt.T, u = An(), oe(2), mt.T = null;
            try {
              for (var m = t.onRecoverableError, _ = 0; _ < o.length; _++) {
                var O = o[_];
                m(O.value, {
                  componentStack: O.stack
                });
              }
            } finally {
              mt.T = e, oe(u);
            }
          }
          (Bn & 3) !== 0 && Ul(), Oe(t), u = t.pendingLanes, (l & 261930) !== 0 && (u & 42) !== 0 ? t === Ko ? Il++ : (Il = 0, Ko = t) : Il = 0, xe && T0(), Gn(0);
        }
      }
      function Gd(t, e) {
        (t.pooledCacheLanes &= e) === 0 && (e = t.pooledCache, e != null && (t.pooledCache = null, ze(e)));
      }
      function Ul() {
        return Ud(), qd(), Ld(), Yd();
      }
      function Yd() {
        if (re !== 5) return !1;
        var t = aa, e = Yo;
        Yo = 0;
        var l = M(Bn), o = 32 > l ? 32 : l;
        l = mt.T;
        var u = An();
        try {
          oe(o), mt.T = null, o = Vo, Vo = null;
          var m = aa, _ = Bn;
          if (re = 0, cl = aa = null, Bn = 0, (Nt & 6) !== 0)
            throw Error(s(331));
          var O = Nt;
          if (Nt |= 4, kd(m.current), xd(
            m,
            m.current,
            _,
            o
          ), Nt = O, Gn(0, !1), Ue && typeof Ue.onPostCommitFiberRoot == "function")
            try {
              Ue.onPostCommitFiberRoot(Yl, m);
            } catch {
            }
          return !0;
        } finally {
          oe(u), mt.T = l, Gd(t, e);
        }
      }
      function Vd(t, e, l) {
        e = H(l, e), e = Ds(t.stateNode, e, 2), t = Vn(t, e, 2), t !== null && (I(t, 2), Oe(t));
      }
      function Mt(t, e, l) {
        if (t.tag === 3)
          Vd(t, t, l);
        else
          for (; e !== null; ) {
            if (e.tag === 3) {
              Vd(
                e,
                t,
                l
              );
              break;
            } else if (e.tag === 1) {
              var o = e.stateNode;
              if (typeof e.type.getDerivedStateFromError == "function" || typeof o.componentDidCatch == "function" && (na === null || !na.has(o))) {
                t = H(l, t), l = Yu(2), o = Vn(e, l, 2), o !== null && (Vu(
                  l,
                  o,
                  e,
                  t
                ), I(o, 2), Oe(o));
                break;
              }
            }
            e = e.return;
          }
      }
      function lo(t, e, l) {
        var o = t.pingCache;
        if (o === null) {
          o = t.pingCache = new eb();
          var u = /* @__PURE__ */ new Set();
          o.set(e, u);
        } else
          u = o.get(e), u === void 0 && (u = /* @__PURE__ */ new Set(), o.set(e, u));
        u.has(l) || (qo = !0, u.add(l), t = lg.bind(null, t, e, l), e.then(t, t));
      }
      function lg(t, e, l) {
        var o = t.pingCache;
        o !== null && o.delete(e), t.pingedLanes |= t.suspendedLanes & l, t.warmLanes &= ~l, Bt === t && (Tt & l) === l && ($t === 4 || $t === 3 && (Tt & 62914560) === Tt && 300 > Ce() - wi ? (Nt & 2) === 0 && Ga(t, 0) : Lo |= l, ol === Tt && (ol = 0)), Oe(t);
      }
      function Kd(t, e) {
        e === 0 && (e = Y()), t = va(t, e), t !== null && (I(t, e), Oe(t));
      }
      function rg(t) {
        var e = t.memoizedState, l = 0;
        e !== null && (l = e.retryLane), Kd(t, l);
      }
      function ig(t, e) {
        var l = 0;
        switch (t.tag) {
          case 31:
          case 13:
            var o = t.stateNode, u = t.memoizedState;
            u !== null && (l = u.retryLane);
            break;
          case 19:
            o = t.stateNode;
            break;
          case 22:
            o = t.stateNode._retryCache;
            break;
          default:
            throw Error(s(314));
        }
        o !== null && o.delete(e), Kd(t, l);
      }
      function sg(t, e) {
        return ri(t, e);
      }
      function og(t, e, l, o) {
        this.tag = t, this.key = l, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.refCleanup = this.ref = null, this.pendingProps = e, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = o, this.subtreeFlags = this.flags = 0, this.deletions = null, this.childLanes = this.lanes = 0, this.alternate = null;
      }
      function ro(t) {
        return t = t.prototype, !(!t || !t.isReactComponent);
      }
      function Cn(t, e) {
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
      function Qd(t, e) {
        t.flags &= 65011714;
        var l = t.alternate;
        return l === null ? (t.childLanes = 0, t.lanes = e, t.child = null, t.subtreeFlags = 0, t.memoizedProps = null, t.memoizedState = null, t.updateQueue = null, t.dependencies = null, t.stateNode = null) : (t.childLanes = l.childLanes, t.lanes = l.lanes, t.child = l.child, t.subtreeFlags = 0, t.deletions = null, t.memoizedProps = l.memoizedProps, t.memoizedState = l.memoizedState, t.updateQueue = l.updateQueue, t.type = l.type, e = l.dependencies, t.dependencies = e === null ? null : {
          lanes: e.lanes,
          firstContext: e.firstContext
        }), t;
      }
      function Ir(t, e, l, o, u, m) {
        var _ = 0;
        if (o = t, typeof t == "function") ro(t) && (_ = 1);
        else if (typeof t == "string")
          _ = an && le ? hf(t, l, fe.current) ? 26 : Sf(t) ? 27 : 5 : an ? hf(
            t,
            l,
            fe.current
          ) ? 26 : 5 : le && Sf(t) ? 27 : 5;
        else
          t: switch (t) {
            case go:
              return t = r(31, l, e, u), t.elementType = go, t.lanes = m, t;
            case Ka:
              return _a(
                l.children,
                u,
                m,
                e
              );
            case Id:
              _ = 8, u |= 24;
              break;
            case uo:
              return t = r(12, l, e, u | 2), t.elementType = uo, t.lanes = m, t;
            case mo:
              return t = r(13, l, e, u), t.elementType = mo, t.lanes = m, t;
            case po:
              return t = r(19, l, e, u), t.elementType = po, t.lanes = m, t;
            default:
              if (typeof t == "object" && t !== null)
                switch (t.$$typeof) {
                  case Jn:
                    _ = 10;
                    break t;
                  case Pd:
                    _ = 9;
                    break t;
                  case fo:
                    _ = 11;
                    break t;
                  case ho:
                    _ = 14;
                    break t;
                  case $n:
                    _ = 16, o = null;
                    break t;
                }
              _ = 29, l = Error(
                s(
                  130,
                  t === null ? "null" : typeof t,
                  ""
                )
              ), o = null;
          }
        return e = r(_, l, e, u), e.elementType = t, e.type = o, e.lanes = m, e;
      }
      function _a(t, e, l, o) {
        return t = r(7, t, o, e), t.lanes = l, t;
      }
      function io(t, e, l) {
        return t = r(6, t, null, e), t.lanes = l, t;
      }
      function Xd(t) {
        var e = r(18, null, null, 0);
        return e.stateNode = t, e;
      }
      function so(t, e, l) {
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
      function cg(t, e, l, o, u, m, _, O, $) {
        this.tag = 1, this.containerInfo = t, this.pingCache = this.current = this.pendingChildren = null, this.timeoutHandle = ka, this.callbackNode = this.next = this.pendingContext = this.context = this.cancelPendingCommit = null, this.callbackPriority = 0, this.expirationTimes = J(-1), this.entangledLanes = this.shellSuspendCounter = this.errorRecoveryDisabledLanes = this.expiredLanes = this.warmLanes = this.pingedLanes = this.suspendedLanes = this.pendingLanes = 0, this.entanglements = J(0), this.hiddenUpdates = J(null), this.identifierPrefix = o, this.onUncaughtError = u, this.onCaughtError = m, this.onRecoverableError = _, this.pooledCache = null, this.pooledCacheLanes = 0, this.formState = $, this.incompleteTransitions = /* @__PURE__ */ new Map();
      }
      function Zd(t, e, l, o, u, m, _, O, $, P, at, et) {
        return t = new cg(
          t,
          e,
          l,
          _,
          $,
          P,
          at,
          et,
          O
        ), e = 1, m === !0 && (e |= 24), m = r(3, null, null, e), t.current = m, m.stateNode = t, e = wn(), e.refCount++, t.pooledCache = e, e.refCount++, m.memoizedState = {
          element: o,
          isDehydrated: l,
          cache: e
        }, ms(m), t;
      }
      function Jd(t) {
        return t ? (t = Ja, t) : Ja;
      }
      function $d(t) {
        var e = t._reactInternals;
        if (e === void 0)
          throw typeof t.render == "function" ? Error(s(188)) : (t = Object.keys(t).join(","), Error(s(268, t)));
        return t = d(e), t = t !== null ? p(t) : null, t === null ? null : ql(t.stateNode);
      }
      function Wd(t, e, l, o, u, m) {
        u = Jd(u), o.context === null ? o.context = u : o.pendingContext = u, o = Yn(e), o.payload = { element: l }, m = m === void 0 ? null : m, m !== null && (o.callback = m), l = Vn(t, o, e), l !== null && (Te(l, t, e), zl(l, t, e));
      }
      function Fd(t, e) {
        if (t = t.memoizedState, t !== null && t.dehydrated !== null) {
          var l = t.retryLane;
          t.retryLane = l !== 0 && l < e ? l : e;
        }
      }
      function oo(t, e) {
        Fd(t, e), (t = t.alternate) && Fd(t, e);
      }
      var Et = {}, ug = Ob, Be = fp(), co = Object.assign, dg = Symbol.for("react.element"), Pr = Symbol.for("react.transitional.element"), Va = Symbol.for("react.portal"), Ka = Symbol.for("react.fragment"), Id = Symbol.for("react.strict_mode"), uo = Symbol.for("react.profiler"), Pd = Symbol.for("react.consumer"), Jn = Symbol.for("react.context"), fo = Symbol.for("react.forward_ref"), mo = Symbol.for("react.suspense"), po = Symbol.for("react.suspense_list"), ho = Symbol.for("react.memo"), $n = Symbol.for("react.lazy"), go = Symbol.for("react.activity"), fg = Symbol.for("react.memo_cache_sentinel"), tf = Symbol.iterator, mg = Symbol.for("react.client.reference"), ti = Array.isArray, mt = ug.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, pg = a.rendererVersion, hg = a.rendererPackageName, ef = a.extraDevToolsConfig, ql = a.getPublicInstance, gg = a.getRootHostContext, bg = a.getChildHostContext, vg = a.prepareForCommit, yg = a.resetAfterCommit, xg = a.createInstance;
      a.cloneMutableInstance;
      var bo = a.appendInitialChild, nf = a.finalizeInitialChildren, ei = a.shouldSetTextContent, af = a.createTextInstance;
      a.cloneMutableTextInstance;
      var wg = a.scheduleTimeout, _g = a.cancelTimeout, ka = a.noTimeout, Mn = a.isPrimaryRenderer;
      a.warnsIfNotActing;
      var ye = a.supportsMutation, mn = a.supportsPersistence, xe = a.supportsHydration, kg = a.getInstanceFromNode;
      a.beforeActiveInstanceBlur;
      var Sg = a.preparePortalMount;
      a.prepareScopeUpdate, a.getInstanceFromScope;
      var oe = a.setCurrentUpdatePriority, An = a.getCurrentUpdatePriority, Eg = a.resolveUpdatePriority;
      a.trackSchedulerEvent, a.resolveEventType, a.resolveEventTimeStamp;
      var Ng = a.shouldAttemptEagerTransition, zg = a.detachDeletedInstance;
      a.requestPostPaintCallback;
      var Tg = a.maySuspendCommit, Cg = a.maySuspendCommitOnUpdate, vo = a.maySuspendCommitInSyncRender, lf = a.preloadInstance, Mg = a.startSuspendingCommit, rf = a.suspendInstance;
      a.suspendOnActiveViewTransition;
      var Ag = a.waitForCommitToBeReady;
      a.getSuspendedCommitReason;
      var Qa = a.NotPendingTransition, Sa = a.HostTransitionContext, jg = a.resetFormInstance;
      a.bindToConsole;
      var Og = a.supportsMicrotasks, Rg = a.scheduleMicrotask, Ll = a.supportsTestSelectors, Dg = a.findFiberRoot, Bg = a.getBoundingRect, Hg = a.getTextContent, Gl = a.isHiddenSubtree, Ug = a.matchAccessibilityRole, qg = a.setFocusIfFocusable, Lg = a.setupIntersectionObserver, Gg = a.appendChild, Yg = a.appendChildToContainer, Vg = a.commitTextUpdate, Kg = a.commitMount, Qg = a.commitUpdate, Xg = a.insertBefore, Zg = a.insertInContainerBefore, Jg = a.removeChild, $g = a.removeChildFromContainer, sf = a.resetTextContent, Wg = a.hideInstance, Fg = a.hideTextInstance, Ig = a.unhideInstance, Pg = a.unhideTextInstance;
      a.cancelViewTransitionName, a.cancelRootViewTransitionName, a.restoreRootViewTransitionName, a.cloneRootViewTransitionContainer, a.removeRootViewTransitionClone, a.measureClonedInstance, a.hasInstanceChanged, a.hasInstanceAffectedParent, a.startViewTransition, a.startGestureTransition, a.stopViewTransition, a.getCurrentGestureOffset, a.createViewTransitionInstance;
      var t0 = a.clearContainer;
      a.createFragmentInstance, a.updateFragmentInstanceFiber, a.commitNewChildToFragmentInstance, a.deleteChildFromFragmentInstance;
      var e0 = a.cloneInstance, of = a.createContainerChildSet, cf = a.appendChildToContainerChildSet, n0 = a.finalizeContainerChildren, uf = a.replaceContainerChildren, df = a.cloneHiddenInstance, ff = a.cloneHiddenTextInstance, yo = a.isSuspenseInstancePending, xo = a.isSuspenseInstanceFallback, a0 = a.getSuspenseInstanceFallbackErrorDetails, l0 = a.registerSuspenseInstanceRetry, r0 = a.canHydrateFormStateMarker, i0 = a.isFormStateMarkerMatching, mf = a.getNextHydratableSibling, s0 = a.getNextHydratableSiblingAfterSingleton, o0 = a.getFirstHydratableChild, c0 = a.getFirstHydratableChildWithinContainer, u0 = a.getFirstHydratableChildWithinActivityInstance, d0 = a.getFirstHydratableChildWithinSuspenseInstance, f0 = a.getFirstHydratableChildWithinSingleton, m0 = a.canHydrateInstance, p0 = a.canHydrateTextInstance, h0 = a.canHydrateActivityInstance, g0 = a.canHydrateSuspenseInstance, b0 = a.hydrateInstance, v0 = a.hydrateTextInstance, y0 = a.hydrateActivityInstance, x0 = a.hydrateSuspenseInstance, w0 = a.getNextHydratableInstanceAfterActivityInstance, _0 = a.getNextHydratableInstanceAfterSuspenseInstance, k0 = a.commitHydratedInstance, S0 = a.commitHydratedContainer, E0 = a.commitHydratedActivityInstance, N0 = a.commitHydratedSuspenseInstance, z0 = a.finalizeHydratedChildren, T0 = a.flushHydrationEvents;
      a.clearActivityBoundary;
      var C0 = a.clearSuspenseBoundary;
      a.clearActivityBoundaryFromContainer;
      var M0 = a.clearSuspenseBoundaryFromContainer, A0 = a.hideDehydratedBoundary, j0 = a.unhideDehydratedBoundary, pf = a.shouldDeleteUnhydratedTailInstances;
      a.diffHydratedPropsForDevWarnings, a.diffHydratedTextForDevWarnings, a.describeHydratableInstanceForDevWarnings;
      var O0 = a.validateHydratableInstance, R0 = a.validateHydratableTextInstance, an = a.supportsResources, hf = a.isHostHoistableType, wo = a.getHoistableRoot, gf = a.getResource, bf = a.acquireResource, vf = a.releaseResource, D0 = a.hydrateHoistable, yf = a.mountHoistable, xf = a.unmountHoistable, B0 = a.createHoistableInstance, H0 = a.prepareToCommitHoistables, U0 = a.mayResourceSuspendCommit, wf = a.preloadResource, q0 = a.suspendResource, le = a.supportsSingletons, _f = a.resolveSingletonInstance, L0 = a.acquireSingletonInstance, kf = a.releaseSingletonInstance, Sf = a.isHostSingletonType, Xa = a.isSingletonScope, _o = [], Za = -1, Ja = {}, He = Math.clz32 ? Math.clz32 : z, G0 = Math.log, Y0 = Math.LN2, ni = 256, ai = 262144, li = 4194304, ri = Be.unstable_scheduleCallback, ko = Be.unstable_cancelCallback, V0 = Be.unstable_shouldYield, K0 = Be.unstable_requestPaint, Ce = Be.unstable_now, Ef = Be.unstable_ImmediatePriority, Q0 = Be.unstable_UserBlockingPriority, So = Be.unstable_NormalPriority, X0 = Be.unstable_IdlePriority, Z0 = Be.log, J0 = Be.unstable_setDisableYieldValue, Yl = null, Ue = null, qe = typeof Object.is == "function" ? Object.is : X, Nf = typeof reportError == "function" ? reportError : function(t) {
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
      }, $0 = Object.prototype.hasOwnProperty, Eo, zf, No = !1, Tf = /* @__PURE__ */ new WeakMap(), $a = [], Wa = 0, ii = null, Vl = 0, Qe = [], Xe = 0, Wn = null, pn = 1, hn = "", fe = y(null), Kl = y(null), Fn = y(null), si = y(null), me = null, Yt = null, Ct = !1, In = null, Ze = !1, zo = Error(s(519)), oi = y(null), Ea = null, jn = null, W0 = typeof AbortController < "u" ? AbortController : function() {
        var t = [], e = this.signal = {
          aborted: !1,
          addEventListener: function(l, o) {
            t.push(o);
          }
        };
        this.abort = function() {
          e.aborted = !0, t.forEach(function(l) {
            return l();
          });
        };
      }, F0 = Be.unstable_scheduleCallback, I0 = Be.unstable_NormalPriority, Vt = {
        $$typeof: Jn,
        Consumer: null,
        Provider: null,
        _currentValue: null,
        _currentValue2: null,
        _threadCount: 0
      }, ci = null, Fa = null, To = !1, ui = !1, Co = !1, Na = 0, Ql = null, Mo = 0, Ia = 0, Pa = null, Cf = mt.S;
      mt.S = function(t, e) {
        Rf = Ce(), typeof e == "object" && e !== null && typeof e.then == "function" && us(t, e), Cf !== null && Cf(t, e);
      };
      var za = y(null), tl = Error(s(460)), Ao = Error(s(474)), di = Error(s(542)), fi = { then: function() {
      } }, Ta = null, el = null, Xl = 0, Ca = Ic(!0), Mf = Ic(!1), Je = [], nl = 0, jo = 0, Pn = !1, Oo = !1, al = y(null), mi = y(0), Le = y(null), $e = null, It = y(0), On = 0, wt = null, Dt = null, te = null, pi = !1, ll = !1, Ma = !1, hi = 0, Zl = 0, rl = null, P0 = 0, Jl = {
        readContext: Pt,
        use: Br,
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
      Jl.useEffectEvent = Jt;
      var Af = {
        readContext: Pt,
        use: Br,
        useCallback: function(t, e) {
          return _e().memoizedState = [
            t,
            e === void 0 ? null : e
          ], t;
        },
        useContext: Pt,
        useEffect: ku,
        useImperativeHandle: function(t, e, l) {
          l = l != null ? l.concat([t]) : null, Ur(
            4194308,
            4,
            zu.bind(null, e, t),
            l
          );
        },
        useLayoutEffect: function(t, e) {
          return Ur(4194308, 4, t, e);
        },
        useInsertionEffect: function(t, e) {
          Ur(4, 2, t, e);
        },
        useMemo: function(t, e) {
          var l = _e();
          e = e === void 0 ? null : e;
          var o = t();
          if (Ma) {
            B(!0);
            try {
              t();
            } finally {
              B(!1);
            }
          }
          return l.memoizedState = [o, e], o;
        },
        useReducer: function(t, e, l) {
          var o = _e();
          if (l !== void 0) {
            var u = l(e);
            if (Ma) {
              B(!0);
              try {
                l(e);
              } finally {
                B(!1);
              }
            }
          } else u = e;
          return o.memoizedState = o.baseState = u, t = {
            pending: null,
            lanes: 0,
            dispatch: null,
            lastRenderedReducer: t,
            lastRenderedState: u
          }, o.queue = t, t = t.dispatch = Xh.bind(
            null,
            wt,
            t
          ), [o.memoizedState, t];
        },
        useRef: function(t) {
          var e = _e();
          return t = { current: t }, e.memoizedState = t;
        },
        useState: function(t) {
          t = zs(t);
          var e = t.queue, l = Bu.bind(
            null,
            wt,
            e
          );
          return e.dispatch = l, [t.memoizedState, l];
        },
        useDebugValue: Ms,
        useDeferredValue: function(t, e) {
          var l = _e();
          return As(l, t, e);
        },
        useTransition: function() {
          var t = zs(!1);
          return t = ju.bind(
            null,
            wt,
            t.queue,
            !0,
            !1
          ), _e().memoizedState = t, [!1, t];
        },
        useSyncExternalStore: function(t, e, l) {
          var o = wt, u = _e();
          if (Ct) {
            if (l === void 0)
              throw Error(s(407));
            l = l();
          } else {
            if (l = e(), Bt === null)
              throw Error(s(349));
            (Tt & 127) !== 0 || su(o, e, l);
          }
          u.memoizedState = l;
          var m = { value: l, getSnapshot: e };
          return u.queue = m, ku(cu.bind(null, o, m, t), [
            t
          ]), o.flags |= 2048, qa(
            9,
            { destroy: void 0 },
            ou.bind(
              null,
              o,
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
            var l = hn, o = pn;
            l = (o & ~(1 << 32 - He(o) - 1)).toString(32) + l, e = "_" + e + "R_" + l, l = hi++, 0 < l && (e += "H" + l.toString(32)), e += "_";
          } else
            l = P0++, e = "_" + e + "r_" + l.toString(32) + "_";
          return t.memoizedState = e;
        },
        useHostTransitionStatus: js,
        useFormState: vu,
        useActionState: vu,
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
          return e.queue = l, e = Os.bind(
            null,
            wt,
            !0,
            l
          ), l.dispatch = e, [t, e];
        },
        useMemoCache: Ss,
        useCacheRefresh: function() {
          return _e().memoizedState = Qh.bind(
            null,
            wt
          );
        },
        useEffectEvent: function(t) {
          var e = _e(), l = { impl: t };
          return e.memoizedState = l, function() {
            if ((Nt & 2) !== 0)
              throw Error(s(440));
            return l.impl.apply(void 0, arguments);
          };
        }
      }, Ro = {
        readContext: Pt,
        use: Br,
        useCallback: Cu,
        useContext: Pt,
        useEffect: Cs,
        useImperativeHandle: Tu,
        useInsertionEffect: Eu,
        useLayoutEffect: Nu,
        useMemo: Mu,
        useReducer: Hr,
        useRef: _u,
        useState: function() {
          return Hr(En);
        },
        useDebugValue: Ms,
        useDeferredValue: function(t, e) {
          var l = Ft();
          return Au(
            l,
            Dt.memoizedState,
            t,
            e
          );
        },
        useTransition: function() {
          var t = Hr(En)[0], e = Ft().memoizedState;
          return [
            typeof t == "boolean" ? t : Ml(t),
            e
          ];
        },
        useSyncExternalStore: iu,
        useId: Ru,
        useHostTransitionStatus: js,
        useFormState: yu,
        useActionState: yu,
        useOptimistic: function(t, e) {
          var l = Ft();
          return fu(l, Dt, t, e);
        },
        useMemoCache: Ss,
        useCacheRefresh: Du
      };
      Ro.useEffectEvent = Su;
      var jf = {
        readContext: Pt,
        use: Br,
        useCallback: Cu,
        useContext: Pt,
        useEffect: Cs,
        useImperativeHandle: Tu,
        useInsertionEffect: Eu,
        useLayoutEffect: Nu,
        useMemo: Mu,
        useReducer: Ns,
        useRef: _u,
        useState: function() {
          return Ns(En);
        },
        useDebugValue: Ms,
        useDeferredValue: function(t, e) {
          var l = Ft();
          return Dt === null ? As(l, t, e) : Au(
            l,
            Dt.memoizedState,
            t,
            e
          );
        },
        useTransition: function() {
          var t = Ns(En)[0], e = Ft().memoizedState;
          return [
            typeof t == "boolean" ? t : Ml(t),
            e
          ];
        },
        useSyncExternalStore: iu,
        useId: Ru,
        useHostTransitionStatus: js,
        useFormState: wu,
        useActionState: wu,
        useOptimistic: function(t, e) {
          var l = Ft();
          return Dt !== null ? fu(l, Dt, t, e) : (l.baseState = t, [t, l.queue.dispatch]);
        },
        useMemoCache: Ss,
        useCacheRefresh: Du
      };
      jf.useEffectEvent = Su;
      var Do = {
        enqueueSetState: function(t, e, l) {
          t = t._reactInternals;
          var o = De(), u = Yn(o);
          u.payload = e, l != null && (u.callback = l), e = Vn(t, u, o), e !== null && (Te(e, t, o), zl(e, t, o));
        },
        enqueueReplaceState: function(t, e, l) {
          t = t._reactInternals;
          var o = De(), u = Yn(o);
          u.tag = 1, u.payload = e, l != null && (u.callback = l), e = Vn(t, u, o), e !== null && (Te(e, t, o), zl(e, t, o));
        },
        enqueueForceUpdate: function(t, e) {
          t = t._reactInternals;
          var l = De(), o = Yn(l);
          o.tag = 2, e != null && (o.callback = e), e = Vn(t, o, l), e !== null && (Te(e, t, l), zl(e, t, l));
        }
      }, Bo = Error(s(461)), ee = !1, Ho = {
        dehydrated: null,
        treeContext: null,
        retryLane: 0,
        hydrationErrors: null
      }, Rn = !1, ne = !1, Uo = !1, Of = typeof WeakSet == "function" ? WeakSet : Set, ce = null, ae = null, Me = !1, ln = null, il = 8192, tb = {
        getCacheForType: function(t) {
          var e = Pt(Vt), l = e.data.get(t);
          return l === void 0 && (l = t(), e.data.set(t, l)), l;
        },
        cacheSignal: function() {
          return Pt(Vt).controller.signal;
        }
      }, gi = 0, bi = 1, vi = 2, yi = 3, xi = 4;
      if (typeof Symbol == "function" && Symbol.for) {
        var $l = Symbol.for;
        gi = $l("selector.component"), bi = $l("selector.has_pseudo_class"), vi = $l("selector.role"), yi = $l("selector.test_id"), xi = $l("selector.text");
      }
      var eb = typeof WeakMap == "function" ? WeakMap : Map, Nt = 0, Bt = null, zt = null, Tt = 0, Rt = 0, Ge = null, ta = !1, sl = !1, qo = !1, Dn = 0, $t = 0, ea = 0, Aa = 0, Lo = 0, Ye = 0, ol = 0, Wl = null, Ae = null, Go = !1, wi = 0, Rf = 0, Fl = 1 / 0, _i = null, na = null, re = 0, aa = null, cl = null, Bn = 0, Yo = 0, Vo = null, Df = null, Il = 0, Ko = null;
      return Et.attemptContinuousHydration = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var e = va(t, 67108864);
          e !== null && Te(e, t, 67108864), oo(t, 67108864);
        }
      }, Et.attemptHydrationAtCurrentPriority = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var e = De();
          e = E(e);
          var l = va(t, e);
          l !== null && Te(l, t, e), oo(t, e);
        }
      }, Et.attemptSynchronousHydration = function(t) {
        switch (t.tag) {
          case 3:
            if (t = t.stateNode, t.current.memoizedState.isDehydrated) {
              var e = C(t.pendingLanes);
              if (e !== 0) {
                for (t.pendingLanes |= 2, t.entangledLanes |= 2; e; ) {
                  var l = 1 << 31 - He(e);
                  t.entanglements[1] |= l, e &= ~l;
                }
                Oe(t), (Nt & 6) === 0 && (Fl = Ce() + 500, Gn(0));
              }
            }
            break;
          case 31:
          case 13:
            e = va(t, 2), e !== null && Te(e, t, 2), Cd(), oo(t, 2);
        }
      }, Et.batchedUpdates = function(t, e) {
        return t(e);
      }, Et.createComponentSelector = function(t) {
        return { $$typeof: gi, value: t };
      }, Et.createContainer = function(t, e, l, o, u, m, _, O, $, P) {
        return Zd(
          t,
          e,
          !1,
          null,
          l,
          o,
          m,
          null,
          _,
          O,
          $,
          P
        );
      }, Et.createHasPseudoClassSelector = function(t) {
        return { $$typeof: bi, value: t };
      }, Et.createHydrationContainer = function(t, e, l, o, u, m, _, O, $, P, at, et, st, xt) {
        return t = Zd(
          l,
          o,
          !0,
          t,
          u,
          m,
          O,
          xt,
          $,
          P,
          at,
          et
        ), t.context = Jd(null), l = t.current, o = De(), o = E(o), u = Yn(o), u.callback = e ?? null, Vn(l, u, o), e = o, t.current.lanes = e, I(t, e), Oe(t), t;
      }, Et.createPortal = function(t, e, l) {
        var o = 3 < arguments.length && arguments[3] !== void 0 ? arguments[3] : null;
        return {
          $$typeof: Va,
          key: o == null ? null : "" + o,
          children: t,
          containerInfo: e,
          implementation: l
        };
      }, Et.createRoleSelector = function(t) {
        return { $$typeof: vi, value: t };
      }, Et.createTestNameSelector = function(t) {
        return { $$typeof: yi, value: t };
      }, Et.createTextSelector = function(t) {
        return { $$typeof: xi, value: t };
      }, Et.defaultOnCaughtError = function(t) {
        console.error(t);
      }, Et.defaultOnRecoverableError = function(t) {
        Nf(t);
      }, Et.defaultOnUncaughtError = function(t) {
        Nf(t);
      }, Et.deferredUpdates = function(t) {
        var e = mt.T, l = An();
        try {
          return oe(32), mt.T = null, t();
        } finally {
          oe(l), mt.T = e;
        }
      }, Et.discreteUpdates = function(t, e, l, o, u) {
        var m = mt.T, _ = An();
        try {
          return oe(2), mt.T = null, t(e, l, o, u);
        } finally {
          oe(_), mt.T = m, Nt === 0 && (Fl = Ce() + 500);
        }
      }, Et.findAllNodes = eo, Et.findBoundingRects = function(t, e) {
        if (!Ll) throw Error(s(363));
        e = eo(t, e), t = [];
        for (var l = 0; l < e.length; l++)
          t.push(Bg(e[l]));
        for (e = t.length - 1; 0 < e; e--) {
          l = t[e];
          for (var o = l.x, u = o + l.width, m = l.y, _ = m + l.height, O = e - 1; 0 <= O; O--)
            if (e !== O) {
              var $ = t[O], P = $.x, at = P + $.width, et = $.y, st = et + $.height;
              if (o >= P && m >= et && u <= at && _ <= st) {
                t.splice(e, 1);
                break;
              } else if (o !== P || l.width !== $.width || st < m || et > _) {
                if (!(m !== et || l.height !== $.height || at < o || P > u)) {
                  P > o && ($.width += P - o, $.x = o), at < u && ($.width = u - P), t.splice(e, 1);
                  break;
                }
              } else {
                et > m && ($.height += et - m, $.y = m), st < _ && ($.height = _ - et), t.splice(e, 1);
                break;
              }
            }
        }
        return t;
      }, Et.findHostInstance = $d, Et.findHostInstanceWithNoPortals = function(t) {
        return t = d(t), t = t !== null ? b(t) : null, t === null ? null : ql(t.stateNode);
      }, Et.findHostInstanceWithWarning = function(t) {
        return $d(t);
      }, Et.flushPassiveEffects = Ul, Et.flushSyncFromReconciler = function(t) {
        var e = Nt;
        Nt |= 1;
        var l = mt.T, o = An();
        try {
          if (oe(2), mt.T = null, t)
            return t();
        } finally {
          oe(o), mt.T = l, Nt = e, (Nt & 6) === 0 && Gn(0);
        }
      }, Et.flushSyncWork = Cd, Et.focusWithin = function(t, e) {
        if (!Ll) throw Error(s(363));
        for (t = Is(t), e = Ed(t, e), e = Array.from(e), t = 0; t < e.length; ) {
          var l = e[t++], o = l.tag;
          if (!Gl(l)) {
            if ((o === 5 || o === 26 || o === 27) && qg(l.stateNode))
              return !0;
            for (l = l.child; l !== null; )
              e.push(l), l = l.sibling;
          }
        }
        return !1;
      }, Et.getFindAllNodesFailureDescription = function(t, e) {
        if (!Ll) throw Error(s(363));
        var l = 0, o = [];
        t = [Is(t), 0];
        for (var u = 0; u < t.length; ) {
          var m = t[u++], _ = m.tag, O = t[u++], $ = e[O];
          if ((_ !== 5 && _ !== 26 && _ !== 27 || !Gl(m)) && (Ps(m, $) && (o.push(to($)), O++, O > l && (l = O)), O < e.length))
            for (m = m.child; m !== null; )
              t.push(m, O), m = m.sibling;
        }
        if (l < e.length) {
          for (t = []; l < e.length; l++)
            t.push(to(e[l]));
          return `findAllNodes was able to match part of the selector:
  ` + (o.join(" > ") + `

No matching component was found for:
  `) + t.join(" > ");
        }
        return null;
      }, Et.getPublicRootInstance = function(t) {
        if (t = t.current, !t.child) return null;
        switch (t.child.tag) {
          case 27:
          case 5:
            return ql(t.child.stateNode);
          default:
            return t.child.stateNode;
        }
      }, Et.injectIntoDevTools = function() {
        var t = {
          bundleType: 0,
          version: pg,
          rendererPackageName: hg,
          currentDispatcherRef: mt,
          reconcilerVersion: "19.2.0"
        };
        if (ef !== null && (t.rendererConfig = ef), typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u") t = !1;
        else {
          var e = __REACT_DEVTOOLS_GLOBAL_HOOK__;
          if (e.isDisabled || !e.supportsFiber) t = !0;
          else {
            try {
              Yl = e.inject(t), Ue = e;
            } catch {
            }
            t = !!e.checkDCE;
          }
        }
        return t;
      }, Et.isAlreadyRendering = function() {
        return (Nt & 6) !== 0;
      }, Et.observeVisibleRects = function(t, e, l, o) {
        if (!Ll) throw Error(s(363));
        t = eo(t, e);
        var u = Lg(
          t,
          l,
          o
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
      }, Et.startHostTransition = function(t, e, l, o) {
        if (t.tag !== 5) throw Error(s(476));
        var u = Ou(t).queue;
        ju(
          t,
          u,
          e,
          Qa,
          l === null ? i : function() {
            var m = Ou(t);
            return m.next === null && (m = t.alternate.memoizedState), Al(
              t,
              m.next.queue,
              {},
              De()
            ), l(o);
          }
        );
      }, Et.updateContainer = function(t, e, l, o) {
        var u = e.current, m = De();
        return Wd(
          u,
          m,
          t,
          e,
          l,
          o
        ), m;
      }, Et.updateContainerSync = function(t, e, l, o) {
        return Wd(
          e.current,
          2,
          t,
          e,
          l,
          o
        ), 2;
      }, Et;
    }, n.exports.default = n.exports, Object.defineProperty(n.exports, "__esModule", { value: !0 });
  })(Jo)), Jo.exports;
}
var Jf;
function Bb() {
  return Jf || (Jf = 1, Zo.exports = Db()), Zo.exports;
}
var Hb = Bb();
const mp = /* @__PURE__ */ Lc(Hb);
var Ub = fp(), Fo = { exports: {} }, Hn = {};
/**
 * @license React
 * react-reconciler-constants.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var $f;
function qb() {
  return $f || ($f = 1, Hn.ConcurrentRoot = 1, Hn.ContinuousEventPriority = 8, Hn.DefaultEventPriority = 32, Hn.DiscreteEventPriority = 2, Hn.IdleEventPriority = 268435456, Hn.LegacyRoot = 0, Hn.NoEventPriority = 0), Hn;
}
var Wf;
function Lb() {
  return Wf || (Wf = 1, Fo.exports = qb()), Fo.exports;
}
var hl = Lb();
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
const pp = ["accent", "panel-bg", "surface-0", "surface-1", "surface-dim", "overlay-0", "overlay-1", "text", "subtext-0", "mauve", "green", "yellow", "red", "blue", "teal", "peach", "backdrop", "card-bg"], mc = 16, vr = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active"]), Gb = [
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
], Ff = {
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
}, Yb = /* @__PURE__ */ new Set([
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
]), hp = {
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
}, gp = {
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
}, pc = ["font-size", "color", ...new Set([...Object.keys(hp), ...Object.keys(gp)].filter((n) => n !== "font-size" && n !== "color"))], Vb = new Set(pc);
function ge(n, a = " ") {
  const r = [];
  let i = 0, s = "";
  for (let c = 0; c < n.length; c++) {
    const f = n[c];
    if (f === "(" ? i++ : f === ")" && i--, i === 0 && (a === " " ? /\s/.test(f) : f === a)) {
      (s.trim() || a !== " ") && r.push(s.trim()), s = "";
      continue;
    }
    s += f;
  }
  return (s.trim() || a !== " " && r.length) && r.push(s.trim()), r;
}
function hc(n, a, r = 0) {
  if (r > 32) return null;
  let i = "", s = 0;
  for (; ; ) {
    const c = n.indexOf("var(", s);
    if (c < 0)
      return i += n.slice(s), i;
    i += n.slice(s, c);
    let f = 1, d = c + 4;
    for (; d < n.length && f; d++)
      n[d] === "(" ? f++ : n[d] === ")" && f--;
    const p = n.slice(c + 4, d - 1), b = ge(p, ","), v = b[0].trim(), g = b.length > 1 ? p.slice(p.indexOf(",") + 1).trim() : null;
    let y = a(v);
    if ((y == null || y === "initial") && (y = g), y == null) return null;
    const k = hc(y, a, r + 1);
    if (k === null) return null;
    i += k, s = d;
  }
}
function Kb(n) {
  const a = [], r = /\s*(?:(-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|[a-z]+)?|([a-z-]+)\(|(infinity)|([()+*/,])|(-)(?=\s))/giy;
  let i, s = 0;
  for (; s < n.length; ) {
    if (r.lastIndex = s, i = r.exec(n), !i || i.index !== s) {
      if (/^\s+$/.test(n.slice(s))) break;
      return null;
    }
    s = r.lastIndex, i[1] !== void 0 ? a.push({ num: parseFloat(i[1]), unit: (i[2] ?? "").toLowerCase() }) : i[3] ? a.push({ fn: i[3].toLowerCase() }) : i[4] ? a.push({ num: 1 / 0, unit: "" }) : a.push({ op: i[5] ?? i[6] });
  }
  return a;
}
function da(n, a) {
  const r = Kb(n.trim().replace(/env\(\s*safe-area-inset-(?:top|right|bottom|left)\s*(?:,[^()]*)?\)/gi, "0px"));
  if (!r) return null;
  let i = 0;
  const s = ({ num: y, unit: k }) => {
    switch (k) {
      case "":
        return { px: 0, pct: 0, num: y, unitless: !0 };
      case "px":
        return { px: y, pct: 0, num: 0 };
      case "rem":
        return { px: y * mc, pct: 0, num: 0 };
      case "em":
        return { px: y * (a.fontSize ?? mc), pct: 0, num: 0 };
      case "%":
        return { px: 0, pct: y, num: 0 };
      case "vh":
      case "dvh":
      case "svh":
      case "lvh":
        return { px: y / 100 * (a.viewport?.height ?? 800), pct: 0, num: 0 };
      case "vw":
      case "dvw":
      case "svw":
      case "lvw":
        return { px: y / 100 * (a.viewport?.width ?? 1e3), pct: 0, num: 0 };
      case "pt":
        return { px: y * (4 / 3), pct: 0, num: 0 };
      default:
        return null;
    }
  }, c = (y, k, T) => y && k ? { px: y.px + T * k.px, pct: y.pct + T * k.pct, num: y.num + T * k.num, unitless: y.unitless && k.unitless } : null, f = (y, k) => y ? { px: y.px * k, pct: y.pct * k, num: y.num * k, unitless: y.unitless } : null, d = (y) => y && y.unitless;
  function p() {
    const y = r[i++];
    if (!y) return null;
    if (y.num !== void 0) return s(y);
    if (y.op === "(") {
      const k = v();
      return r[i]?.op !== ")" ? null : (i++, k);
    }
    if (y.op === "-" || y.op === "+") {
      const k = p();
      return y.op === "-" ? f(k, -1) : k;
    }
    if (y.fn) {
      const k = [];
      for (; ; ) {
        k.push(v());
        const C = r[i++];
        if (!C) return null;
        if (C.op === ")") break;
        if (C.op !== ",") return null;
      }
      if (k.some((C) => !C)) return null;
      if (y.fn === "calc") return k[0];
      if (!(k.every((C) => !C.pct) || k.every((C) => !C.px && !C.num))) return null;
      const z = (C) => C.px + C.pct + C.num;
      return y.fn === "min" ? k.reduce((C, G) => z(G) < z(C) ? G : C) : y.fn === "max" ? k.reduce((C, G) => z(G) > z(C) ? G : C) : y.fn === "clamp" && k.length === 3 ? z(k[1]) < z(k[0]) ? k[0] : z(k[1]) > z(k[2]) ? k[2] : k[1] : null;
    }
    return null;
  }
  function b() {
    let y = p();
    for (; r[i] && (r[i].op === "*" || r[i].op === "/"); ) {
      const k = r[i++].op, T = p();
      if (!y || !T) return null;
      k === "*" ? y = d(T) ? f(y, T.num) : d(y) ? f(T, y.num) : null : y = d(T) && T.num !== 0 ? f(y, 1 / T.num) : null;
    }
    return y;
  }
  function v() {
    let y = b();
    for (; r[i] && (r[i].op === "+" || r[i].op === "-"); ) {
      const k = r[i++].op;
      y = c(y, b(), k === "-" ? -1 : 1);
    }
    return y;
  }
  const g = v();
  return i !== r.length || !g ? null : g;
}
function gc(n, a) {
  const r = n.trim().toLowerCase();
  if (/^(auto|none|normal|fit-content|max-content|min-content|medium|thin|thick)$/.test(r))
    return r === "thin" ? { px: 1 } : r === "medium" ? { px: 3 } : r === "thick" ? { px: 5 } : r;
  const i = da(r, a);
  return i ? i.unitless ? i.num === 0 ? { px: 0 } : { expr: n.trim() } : i.pct && (i.px || i.num) ? { expr: n.trim() } : i.pct ? { pct: i.pct } : { px: Qb(i.px) } : { expr: n.trim() };
}
const Qb = (n) => Number.isFinite(n) ? n : n > 0 ? 34e37 : -34e37, Si = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0"), Xb = ([n, a, r, i]) => `#${Si(n)}${Si(a)}${Si(r)}${Si(i * 255)}`;
function If(n) {
  const a = n.slice(1), r = a.length <= 4 ? a.split("").map((s) => s + s).join("") : a;
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(r)) return null;
  const i = (s) => parseInt(r.slice(s, s + 2), 16);
  return [i(0), i(2), i(4), r.length === 8 ? i(6) / 255 : 1];
}
function Qi(n, a) {
  const r = n.trim().toLowerCase();
  if (r === "currentcolor") return "currentcolor";
  const i = /^perchtoken\(([a-z0-9-]+)\)$/.exec(r);
  if (i) {
    const b = a(i[1]), v = b && If(b);
    return v ? { rgba: v, token: i[1] } : null;
  }
  if (r.startsWith("#")) {
    const b = If(r);
    return b ? { rgba: b, token: null } : null;
  }
  if (Ff[r]) return { rgba: [...Ff[r]], token: null };
  const s = /^(rgba?|color-mix)\((.*)\)$/s.exec(r);
  if (!s) return null;
  if (s[1] === "color-mix") {
    const b = ge(s[2], ",");
    if (b.length !== 3 || !/^in\s+(srgb|srgb-linear|oklab|lab|oklch|lch|hsl|xyz)/.test(b[0])) return null;
    const v = (B) => {
      const X = ge(B), W = X.findIndex((V) => /%$/.test(V)), R = W >= 0 ? parseFloat(X[W]) / 100 : null;
      return { color: Qi(X.filter((V, H) => H !== W).join(" "), a), pct: R };
    }, g = v(b[1]), y = v(b[2]);
    if (!g.color || !y.color || g.color === "currentcolor" || y.color === "currentcolor") return null;
    let k = g.pct, T = y.pct;
    k === null && T === null ? (k = 0.5, T = 0.5) : k === null ? k = 1 - T : T === null && (T = 1 - k);
    const z = k + T, C = z < 1 ? z : 1;
    k /= z, T /= z;
    const [G, S, Q, Y] = g.color.rgba, [J, I, w, h] = y.color.rgba, x = Y * k + h * T, N = (B, X) => x === 0 ? 0 : (B * Y * k + X * h * T) / x, E = [N(G, J), N(S, I), N(Q, w), x * C], M = h === 0 ? g.color.token : Y === 0 ? y.color.token : null;
    return { rgba: E, token: M };
  }
  const c = s[2].includes(",") ? ge(s[2], ",") : ge(s[2].replace("/", " / ")).filter((b) => b !== "/");
  if (c.length < 3) return null;
  const f = (b) => b.endsWith("%") ? parseFloat(b) / 100 * 255 : parseFloat(b), d = c[3] === void 0 ? 1 : c[3].endsWith("%") ? parseFloat(c[3]) / 100 : parseFloat(c[3]), p = [f(c[0]), f(c[1]), f(c[2]), d];
  return p.some((b) => Number.isNaN(b)) ? null : { rgba: p, token: null };
}
const sr = ["top", "right", "bottom", "left"], Zb = ["top-left", "top-right", "bottom-right", "bottom-left"], Ei = (n) => [n[0], n[1] ?? n[0], n[2] ?? n[0], n[3] ?? n[1] ?? n[0]], Pf = /* @__PURE__ */ new Set(["none", "hidden", "solid", "dashed", "dotted", "double", "groove", "ridge", "inset", "outset"]);
function bc(n, a) {
  const r = a.trim(), i = () => ge(r);
  switch (n) {
    case "padding":
    case "margin": {
      const s = Ei(i());
      return sr.map((c, f) => [`${n}-${c}`, s[f]]);
    }
    case "padding-inline":
    case "margin-inline": {
      const s = i(), c = n.split("-")[0];
      return [[`${c}-left`, s[0]], [`${c}-right`, s[1] ?? s[0]]];
    }
    case "padding-block":
    case "margin-block": {
      const s = i(), c = n.split("-")[0];
      return [[`${c}-top`, s[0]], [`${c}-bottom`, s[1] ?? s[0]]];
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
      const s = Ei(i());
      return sr.map((c, f) => [c, s[f]]);
    }
    case "inset-inline": {
      const s = i();
      return [["left", s[0]], ["right", s[1] ?? s[0]]];
    }
    case "inset-block": {
      const s = i();
      return [["top", s[0]], ["bottom", s[1] ?? s[0]]];
    }
    case "inset-inline-start":
      return [["left", r]];
    case "inset-inline-end":
      return [["right", r]];
    case "border-width":
    case "border-style":
    case "border-color": {
      const s = n.split("-")[1], c = Ei(i());
      return sr.map((f, d) => [`border-${f}-${s}`, c[d]]);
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
      const s = n === "border" ? sr : n === "border-inline" ? ["left", "right"] : n === "border-block" ? ["top", "bottom"] : n === "border-inline-start" ? ["left"] : n === "border-inline-end" ? ["right"] : [n.slice(7)];
      let c = "medium", f = "none", d = "currentcolor";
      if (r !== "none" && r !== "0")
        for (const p of i())
          Pf.has(p) ? f = p : /^(thin|medium|thick|-?[\d.]|calc\()/.test(p) ? c = p : d = p;
      else r === "0" && (c = "0");
      return s.flatMap((p) => [[`border-${p}-width`, c], [`border-${p}-style`, f], [`border-${p}-color`, d]]);
    }
    case "border-inline-width": {
      const s = i();
      return [["border-left-width", s[0]], ["border-right-width", s[1] ?? s[0]]];
    }
    case "border-block-width": {
      const s = i();
      return [["border-top-width", s[0]], ["border-bottom-width", s[1] ?? s[0]]];
    }
    case "border-inline-style": {
      const s = i();
      return [["border-left-style", s[0]], ["border-right-style", s[1] ?? s[0]]];
    }
    case "border-inline-color": {
      const s = i();
      return [["border-left-color", s[0]], ["border-right-color", s[1] ?? s[0]]];
    }
    case "border-radius": {
      const s = Ei(ge(r.split("/")[0]));
      return Zb.map((c, f) => [`border-${c}-radius`, s[f]]);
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
      return r === "none" ? [["background-color", "transparent"], ["background-image", "none"]] : Qi(r, () => "#000000") ? [["background-color", r], ["background-image", "none"]] : [["background-color", "transparent"], ["background-image", r]];
    // ponytail: only the CSS-wide keywords (`[font:inherit]` on a button); a full `font` value is kept unexpanded.
    case "font":
      return /^(inherit|initial|unset|revert|revert-layer)$/.test(r) ? ["font-family", "font-size", "font-weight", "font-style", "line-height"].map((s) => [s, r]) : [[n, r]];
    case "overflow": {
      const s = i();
      return [["overflow-x", s[0]], ["overflow-y", s[1] ?? s[0]]];
    }
    case "gap": {
      const s = i();
      return [["row-gap", s[0]], ["column-gap", s[1] ?? s[0]]];
    }
    case "grid-gap":
      return bc("gap", r);
    case "place-items": {
      const s = i();
      return [["align-items", s[0]], ["justify-items", s[1] ?? s[0]]];
    }
    case "place-self": {
      const s = i();
      return [["align-self", s[0]], ["justify-self", s[1] ?? s[0]]];
    }
    case "place-content": {
      const s = i();
      return [["align-content", s[0]], ["justify-content", s[1] ?? s[0]]];
    }
    case "flex": {
      if (r === "none") return [["flex-grow", "0"], ["flex-shrink", "0"], ["flex-basis", "auto"]];
      if (r === "auto") return [["flex-grow", "1"], ["flex-shrink", "1"], ["flex-basis", "auto"]];
      if (r === "initial") return [["flex-grow", "0"], ["flex-shrink", "1"], ["flex-basis", "auto"]];
      const s = i(), c = s.filter((d) => /^[\d.]+$/.test(d)), f = s.find((d) => !/^[\d.]+$/.test(d));
      return [["flex-grow", c[0] ?? "1"], ["flex-shrink", c[1] ?? "1"], ["flex-basis", f ?? (c.length ? "0%" : "auto")]];
    }
    case "flex-flow": {
      const s = [];
      for (const c of i()) s.push(/wrap/.test(c) ? ["flex-wrap", c] : ["flex-direction", c]);
      return s;
    }
    case "outline": {
      if (r === "none" || r === "0") return [["outline-style", "none"], ["outline-width", "medium"], ["outline-color", "currentcolor"]];
      let s = "medium", c = "none", f = "currentcolor";
      for (const d of i())
        Pf.has(d) || d === "auto" ? c = d : /^(thin|medium|thick|-?[\d.]|calc\()/.test(d) ? s = d : f = d;
      return [["outline-width", s], ["outline-style", c], ["outline-color", f]];
    }
    case "transition": {
      if (r === "none") return [["transition-property", "none"], ["transition-duration", "0s"]];
      const s = ge(r, ","), c = s.map((d) => ge(d).find((p) => !/^[\d.]+m?s$/.test(p) && !/^(ease|linear|step|cubic)/.test(p)) ?? "all"), f = s.map((d) => ge(d).find((p) => /^[\d.]+m?s$/.test(p)) ?? "0s");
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
function Jb(n, a) {
  return n ? ge(n, ",").some((r) => {
    let i = r.trim().toLowerCase(), s = !1;
    i.startsWith("not ") && (s = !0, i = i.slice(4)), i.startsWith("only ") && (i = i.slice(5));
    const c = i.split(/\s+and\s+/).every((f) => {
      if (f = f.trim(), f === "all" || f === "screen") return !0;
      if (f === "print") return !1;
      const d = /^\((.+)\)$/.exec(f);
      if (!d) return !1;
      const p = d[1].trim(), b = /^([a-z-]+)\s*:\s*(.+)$/.exec(p);
      if (b) {
        const [, g, y] = b, k = (T) => {
          const z = gc(T, { viewport: a });
          return typeof z == "object" && "px" in z ? z.px : NaN;
        };
        switch (g) {
          case "min-width":
            return a.width >= k(y);
          case "max-width":
            return a.width <= k(y);
          case "min-height":
            return a.height >= k(y);
          case "max-height":
            return a.height <= k(y);
          case "hover":
          case "any-hover":
            return y.trim() === "hover";
          case "pointer":
          case "any-pointer":
            return y.trim() === "fine";
          case "prefers-reduced-motion":
            return y.trim() === "no-preference";
          case "prefers-color-scheme":
            return y.trim() === (a.dark === !1 ? "light" : "dark");
          default:
            return !1;
        }
      }
      const v = /^(width|height)\s*(>=|<=|>|<|=)\s*(.+)$/.exec(p);
      if (v) {
        const g = v[1] === "width" ? a.width : a.height, y = gc(v[3], { viewport: a }), k = typeof y == "object" && "px" in y ? y.px : NaN;
        switch (v[2]) {
          case ">=":
            return g >= k;
          case "<=":
            return g <= k;
          case ">":
            return g > k;
          case "<":
            return g < k;
          default:
            return g === k;
        }
      }
      return !1;
    });
    return s ? !c : c;
  }) : !0;
}
function $b(n, a) {
  const r = a[a.length - 1].compound;
  return is(r)[0] ?? n;
}
function Wb(n) {
  const a = (r) => r.some((i) => vr.has(i.name) || (i.list ?? []).some((s) => s.some(({ compound: c }) => a(c.pseudos))));
  return a(n[n.length - 1].compound.pseudos);
}
function Fb(n) {
  const a = /* @__PURE__ */ new Set(), r = /* @__PURE__ */ new Set(), i = (s, c) => {
    s.forEach(({ compound: f }, d) => {
      const p = c && d === s.length - 1;
      for (const b of f.pseudos)
        if (vr.has(b.name) && (p ? a : r).add(b.name), b.list && b.name !== "not") for (const v of b.list) i(v, p);
    });
  };
  return i(n, !0), { subject: a, ancestor: r };
}
function is(n) {
  const a = [...n.classes];
  for (const r of n.pseudos)
    if (!(r.name !== "is" && r.name !== "where"))
      for (const i of r.list) i.length === 1 && a.push(...is(i[0].compound));
  return a;
}
function Ib(n, a) {
  const r = (i, s) => {
    i.forEach(({ compound: c }, f) => {
      const d = s && f === i.length - 1, p = c.pseudos.filter((b) => vr.has(b.name)).map((b) => b.name);
      if (!d) for (const b of p) for (const v of is(c)) a.add(`${b}:${v}`);
      for (const b of c.pseudos) if (b.list && b.name !== "not") for (const v of b.list) r(v, d);
    });
  };
  r(n, !0);
}
function Pb(n, a) {
  const r = (s, c = /* @__PURE__ */ new Set()) => {
    for (const f of s.pseudos) {
      vr.has(f.name) && c.add(f.name);
      for (const d of f.list ?? []) for (const p of d) r(p.compound, c);
    }
    return c;
  }, i = (s, c) => {
    s.forEach(({ compound: f }, d) => {
      if (d === s.length - 1) {
        for (const b of f.pseudos) for (const v of b.list ?? []) i(v);
        return;
      }
      const p = is(f);
      for (const b of r(f)) for (const v of p.length ? p : ["*"]) a.add(`${b}:${v}`);
    });
  };
  i(n);
}
class tv {
  constructor(a) {
    this.properties = a.properties ?? {}, this.rules = [], this.skipped = 0, this.index = /* @__PURE__ */ new Map(), this.trackedStates = /* @__PURE__ */ new Set(), this.stateReads = /* @__PURE__ */ new Set(), this.dependsCache = /* @__PURE__ */ new Map(), this.candidateCache = /* @__PURE__ */ new Map(), this.selectorAttrs = /* @__PURE__ */ new Set(), this.subjectAttrs = /* @__PURE__ */ new Set();
    const r = (c, f) => {
      const d = f[f.length - 1].compound;
      for (const b of d.attrs) this.subjectAttrs.add(b.name);
      const p = d.classes.length ? `.${d.classes[0]}` : d.tag && d.tag !== "*" ? d.tag : "*";
      this.index.has(p) || this.index.set(p, []), this.index.get(p).push(c);
    };
    let i = 0;
    const s = (c, f) => {
      for (const [d, p, b, v] of c)
        for (const g of Hc(d)) {
          let y;
          try {
            y = Uc(g);
          } catch (C) {
            if (C instanceof he) {
              this.skipped++;
              continue;
            }
            throw C;
          }
          const k = Fb(y);
          yp(y, this.selectorAttrs), Ib(y, this.trackedStates), Pb(y, this.stateReads);
          const T = y[y.length - 1].compound.pseudoElement, z = { steps: y, media: p, layer: b, origin: f, order: i++, specificity: np(y), decls: v, states: k, pseudo: T, own: lv(y), assumed: Wb(y), above: nv(y), source: f === 0 ? `ua:${y[y.length - 1].compound.tag ?? "*"}` : $b(g, y) };
          this.rules.push(z), r(z, y);
        }
    };
    s(Gb.map(([c, f]) => [c, null, 0, Object.entries(f)]), 0), s(a.rules, 1);
  }
  /** Rules that may match `element` (by its classes, its tag, and the universal ones), or its `pseudo` box
   * (`before`, `after`). */
  candidates(a, r = null, i = null) {
    const s = `${a.tagName} ${a.className}|${r ?? ""}|${i ?? ""}`, c = this.candidateCache.get(s);
    if (c) return c;
    if (i !== null) {
      const v = this.candidates(a, r).filter((g) => {
        const y = g.reads ??= vc(g.steps);
        return (y.has || y.focusWithin) === i;
      });
      return this.candidateCache.set(s, v), v;
    }
    const f = [], d = /* @__PURE__ */ new Set(), p = new Set(a.classList), b = (v) => {
      if (v) for (const g of v) !d.has(g) && g.pseudo === r && (d.add(g), bp(g.steps[g.steps.length - 1].compound, a.tagName, p) && f.push(g));
    };
    for (const v of a.classList) b(this.index.get(`.${v}`));
    return b(this.index.get(a.tagName)), b(this.index.get("*")), this.candidateCache.set(s, f), f;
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
    let s = this.dependsCache.get(i);
    if (s) return s;
    s = { anc: !1, pos: !1, nth: !1, ancPos: !1, has: !1, focusWithin: !1 };
    const c = /* @__PURE__ */ new Set(), f = (d) => {
      for (const p of d ?? []) {
        if (c.has(p) || !p.steps[p.steps.length - 1].compound.attrs.every((v) => r(v.name))) continue;
        c.add(p);
        const b = p.reads ??= vc(p.steps);
        s.anc ||= b.anc, s.pos ||= b.pos, s.nth ||= b.nth, s.ancPos ||= b.ancPos, s.has ||= b.has, s.focusWithin ||= b.focusWithin;
      }
    };
    for (const d of a.classList) f(this.index.get(`.${d}`));
    return f(this.index.get(a.tagName)), f(this.index.get("*")), this.dependsCache.set(i, s), s;
  }
  /** Whether a rule that may match `element` reads interaction `state` on one of its ancestors (`group-hover:`). */
  readsAncestor(a, r) {
    return this.candidates(a).some((i) => i.states.ancestor.has(r));
  }
  /** Whether a rule may read one of the interaction `states` of `element` from another element (an ancestor's
   * `group-hover:`, `group-focus-within:`): only then does a change of them restyle what lies below it. */
  readsStateAbove(a, r) {
    for (const i of r) {
      if (this.stateReads.has(`${i}:*`)) return !0;
      for (const s of a.classList) if (this.stateReads.has(`${i}:${s}`)) return !0;
    }
    return !1;
  }
  /** Whether `element` carries a class whose interaction state some rule reads on an ancestor. */
  tracks(a, r) {
    for (const i of a.classList) if (this.trackedStates.has(`${r}:${i}`)) return !0;
    return !1;
  }
}
function bp(n, a, r) {
  if (n.tag && n.tag !== "*" && n.tag !== a) return !1;
  for (const i of n.classes) if (!r.has(i)) return !1;
  for (const i of n.pseudos) {
    if (i.name === "has") return !0;
    if (i.name === "root" && a !== "html" || (i.name === "where" || i.name === "is") && i.list.every((s) => s.length === 1 && !bp(s[0].compound, a, r))) return !1;
  }
  return !0;
}
const ev = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "nth-child"]);
function nv(n) {
  const a = [];
  for (let r = n.length - 1; r > 0 && !(n[r].combinator !== " " && n[r].combinator !== ">"); r--)
    a.push(...n[r - 1].compound.classes);
  return a;
}
function vp(n) {
  const a = n.parentElement;
  if (!a) return av;
  const r = vp(a), i = n.aboveCache;
  if (i && i.parent === a && i.name === a.className && i.base === r) return i.set;
  const s = a.classSet, c = s.size === 0 ? r : /* @__PURE__ */ new Set([...r, ...s]);
  return n.aboveCache = { parent: a, name: a.className, base: r, set: c }, c;
}
const av = /* @__PURE__ */ new Set();
function lv(n) {
  if (n.length !== 1) return !1;
  const { compound: a } = n[0];
  return !a.id && !a.attrs.length && a.pseudos.every((r) => vr.has(r.name) && r.name !== "focus-within");
}
function yp(n, a) {
  for (const { compound: r } of n) {
    for (const i of r.attrs) a.add(i.name);
    for (const i of r.pseudos) for (const s of i.list ?? []) yp(s, a);
  }
}
function vc(n, a = !0, r = { anc: !1, pos: !1, nth: !1, ancPos: !1, has: !1, focusWithin: !1 }) {
  return n.forEach((i, s) => {
    const c = a && s === n.length - 1;
    c || (r.anc = !0);
    for (const f of i.compound.pseudos)
      if (ev.has(f.name) && (c ? r.pos = !0 : r.ancPos = !0, f.name === "nth-child" && c && (r.nth = !0)), f.name === "has" && (r.has = !0), f.name === "focus-within" && (r.focusWithin = !0), f.list && f.name !== "has") for (const d of f.list) vc(d, c, r);
  }), r;
}
const rv = /* @__PURE__ */ new Set(["opacity", "z-index", "flex-grow", "flex-shrink", "font-weight", "line-height", "flex", "order", "-webkit-line-clamp", "zoom"]);
function tm(n) {
  if (!n || typeof n != "object") return [];
  const a = [];
  for (const [r, i] of Object.entries(n)) {
    if (i == null || i === "" || typeof i == "boolean") continue;
    const s = r.startsWith("--") ? r : r.replace(/[A-Z]/g, (f) => `-${f.toLowerCase()}`).replace(/^(webkit|moz|ms)-/, "-$1-"), c = typeof i == "number" && i !== 0 && !rv.has(s) && !s.startsWith("--") ? `${i}px` : String(i);
    a.push([s, c]);
  }
  return a;
}
const iv = { className: "class", htmlFor: "for", tabIndex: "tabindex" };
function em(n) {
  if (n.tagName !== "svg") return [];
  const a = [];
  for (const r of ["width", "height"]) {
    const i = n.getAttribute(r);
    i !== null && a.push([r, /^[\d.]+$/.test(i) ? `${i}px` : i]);
  }
  return a;
}
const sv = (n, a) => n.important - a.important || n.origin - a.origin || n.layer - a.layer || n.specificity[0] - a.specificity[0] || n.specificity[1] - a.specificity[1] || n.specificity[2] - a.specificity[2] || n.order - a.order;
class ov {
  constructor(a, { theme: r, viewport: i }) {
    this.sheet = a, this.theme = r, this.viewport = i, this.parsed = /* @__PURE__ */ new Map(), this.computed = /* @__PURE__ */ new WeakMap(), this.rootComputed = /* @__PURE__ */ new Map(), this.media = /* @__PURE__ */ new Map(), this.ownMatches = /* @__PURE__ */ new Map(), this.pass = null, this.matched = /* @__PURE__ */ new Map(), this.signatures = /* @__PURE__ */ new Map(), this.nextSignature = 0;
  }
  mediaHolds(a) {
    if (!a.media) return !0;
    for (const r of a.media) {
      let i = this.media.get(r);
      if (i === void 0 && this.media.set(r, i = Jb(r, this.viewport)), !i) return !1;
    }
    return !0;
  }
  themeHex(a) {
    return this.theme?.[a] ?? null;
  }
  /** Rules matching `element`; `assume` is the set of interaction states assumed on the element itself
   * (`"*"`: any, for finding variant rules). Ancestors use their real state. */
  matching(a, r, i = null, s = null) {
    if (!this.pass) return this.match(a, r, i, s);
    const c = `${this.signature(a)}|${i ?? ""}|${r === "*" ? "*" : [...r].sort().join(",")}`;
    let f = this.matched.get(c);
    f || (this.matched.size > 2e4 && (this.matched.clear(), this.signatures.clear()), this.matched.set(c, f = this.match(a, r, i, s, !1)));
    const d = this.match(a, r, i, s, !0);
    return d.length ? [...f, ...d] : f;
  }
  /** A number for what a selector can read of `element` and its ancestors (tag, classes, id, the attributes some
   * selector reads, state, position among its siblings, being the root): equal numbers match the same rules. Worked
   * out once per element per describe pass. */
  signature(a) {
    if (!a) return -1;
    const r = a.signatureIn;
    if (r && r.pass === this.pass) return r.id;
    const i = a.parentElement, s = this.sheet.depends(a), c = (y) => {
      let k = y.parentElement.kidsIn;
      return (!k || k.pass !== this.pass) && (y.parentElement.kidsIn = k = { pass: this.pass, list: y.parentElement.children }), `${k.list.indexOf(y)}/${k.list.length}.`;
    };
    let f = s.pos && i ? c(a) : "";
    if (s.ancPos) for (let y = i; y?.parentElement; y = y.parentElement) f += c(y);
    let d = "";
    for (const y in a.props ?? {}) {
      const k = iv[y] ?? y;
      if (!this.sheet.selectorAttrs.has(k)) continue;
      const T = a.getAttribute(k);
      T !== null && (d += `${k}=${T}`);
    }
    a.tagName === "details" && !("open" in (a.props ?? {})) && this.sheet.selectorAttrs.has("open") && a.getAttribute("open") !== null && (d += "open=");
    const p = a.state, b = a.props ?? {}, v = `${this.signature(i)}\0${a.tagName} ${a.className}#${a.getAttribute?.("id") ?? ""}[${d}]${+!!p?.hover}${+!!p?.focus}${+!!p?.active}${+!!p?.pointerFocus}${+!!b.disabled}${+!!b.checked}${+!!a.isDocumentRoot}@${f}`;
    let g = this.signatures.get(v);
    return g === void 0 && this.signatures.set(v, g = this.nextSignature++), a.signatureIn = { pass: this.pass, id: g }, g;
  }
  /** Everything of `element` its own style is computed from, its parent's style aside (`signature`, presentational
   * attributes, inline style, `hidden`): elements with equal keys under one parent style compute alike. */
  partKey(a) {
    const r = em(a), i = tm(a.inlineStyle ?? a.props?.style);
    return `${this.signature(a)}|${r.length ? JSON.stringify(r) : ""}|${i.length ? JSON.stringify(i) : ""}|${+!!a.hidden}`;
  }
  /** `matching` without the memo; with `live` true only the rules that read descendants or focus, false the others. */
  match(a, r, i = null, s = null, c = null) {
    const d = { state: (z, C, G) => {
      if (C === "disabled") return !!z.props?.disabled && ["button", "input", "select", "textarea", "fieldset"].includes(z.tagName);
      if (C === "enabled") return !z.props?.disabled && ["button", "input", "select", "textarea"].includes(z.tagName);
      if (C === "checked") return !!z.props?.checked;
      if (r === "*") return !0;
      if (C === "focus-within") {
        const S = z.ownerDocument?.activeElement;
        return !!S && S !== z.ownerDocument.body && typeof z.contains == "function" && z.contains(S);
      }
      return G ? r.has(C) : C === "focus-visible" ? !!z.state?.focus && !z.state?.pointerFocus : !!z.state?.[C];
    }, pseudo: i }, p = c === null ? this.sheet.candidates(a, i) : this.sheet.candidates(a, i, c), b = `${a.tagName} ${a.className}|${i ?? ""}|${c ?? ""}|${r === "*" ? "*" : [...r].sort().join(",")}`;
    let v = this.ownMatches.get(b);
    v || (v = new Set(p.filter((z) => z.own && this.mediaHolds(z) && oc(a, z.steps, d))), this.ownMatches.set(b, v));
    let g = null;
    const y = (z) => z.above.length ? (g ??= vp(a), z.above.every((C) => g.has(C))) : !0, k = s && r !== "*" ? s[i ?? ""] ??= /* @__PURE__ */ new Map() : null, T = (z) => this.mediaHolds(z) && y(z) && oc(a, z.steps, d);
    return p.filter((z) => {
      if (z.own) return v.has(z);
      if (!k || z.assumed) return T(z);
      let C = k.get(z);
      return C === void 0 && k.set(z, C = T(z)), C;
    });
  }
  /** `element`'s computed style, or with `pseudo` (`before`, `after`) that of its pseudo-element's box, whose parent
   * is the element (pass the element's own computed style as `parent`). */
  compute(a, r, i = /* @__PURE__ */ new Set(), s = null, c = null) {
    const f = this.matching(a, i, s, c), d = s ? [] : em(a), p = s ? [] : tm(a.inlineStyle ?? a.props?.style);
    let b = this.rootComputed;
    r && (b = this.computed.get(r.values), b || this.computed.set(r.values, b = /* @__PURE__ */ new Map()));
    const v = `${f.map((y) => y.order).join(",")}|${d.length ? JSON.stringify(d) : ""}|${p.length ? JSON.stringify(p) : ""}`;
    let g = b.get(v);
    return g || b.set(v, g = this.cascade(f, d, p, r)), { ...g, rules: f, element: a, shared: g };
  }
  /** The computed style from the matched `rules`, presentational `attrs`, `inline` declarations and the parent's. */
  cascade(a, r, i, s) {
    const c = [];
    for (const w of a)
      for (const [h, x, N] of w.decls) c.push({ prop: h, value: x, important: N ? 1 : 0, origin: w.origin === 0 ? 0 : 2, layer: w.layer, specificity: w.specificity, order: w.order, source: w.source });
    for (const [w, h] of r) c.push({ prop: w, value: h, important: 0, origin: 1, layer: 0, specificity: [0, 0, 0], order: 0, source: `attr:${w}` });
    for (const [w, h] of i) c.push({ prop: w, value: h, important: 0, origin: 3, layer: 0, specificity: [1, 0, 0], order: 0, source: "style" });
    c.sort(sv);
    const f = this.sheet.properties, d = Object.create(s?.customs ?? null), p = /* @__PURE__ */ new Map(), b = /* @__PURE__ */ new Map();
    for (const w of c) w.prop.startsWith("--") && b.set(w.prop, w.value);
    if (!s && this.theme) for (const w of pp) this.theme[w] && b.set(`--${w}`, `perchtoken(${w})`);
    const v = (w) => {
      if (p.has(w)) return p.get(w);
      const h = f[w];
      return h && !h.inherits ? h.initial ?? null : w in d ? d[w] : h?.initial ?? null;
    }, g = /* @__PURE__ */ new Set(), y = (w) => {
      if (!b.has(w)) return v(w);
      if (g.has(w)) return null;
      g.add(w);
      const h = hc(b.get(w), y);
      return g.delete(w), b.delete(w), p.set(w, h), (!f[w] || f[w].inherits) && (d[w] = h), h;
    };
    for (const w of [...b.keys()]) y(w);
    const k = /* @__PURE__ */ new Map();
    for (const w of c) {
      if (w.prop.startsWith("--")) continue;
      const h = hc(w.value, v);
      if (h === null) {
        for (const [x] of bc(w.prop, "unset")) k.set(x, { value: "unset", source: w.source, origin: w.origin });
        continue;
      }
      for (const [x, N] of bc(w.prop, h)) k.set(x, { value: N, source: w.source, origin: w.origin });
    }
    const T = {}, z = {}, C = /* @__PURE__ */ new Set(), G = /* @__PURE__ */ new Set(), S = s?.values, Q = { fontSize: S?.["font-size"] ?? mc, viewport: this.viewport }, Y = (w, h) => {
      if (/currentcolor/i.test(h)) return this.parseValue(w, h, Q, T, S);
      const x = `${w}\0${h}\0${Q.fontSize}`;
      let N = this.parsed.get(x);
      return N === void 0 && this.parsed.set(x, N = this.parseValue(w, h, Q, T, S)), N;
    }, J = k.size ? [...pc, ...[...k.keys()].filter((w) => !Vb.has(w))] : pc;
    for (const w of J) {
      const h = k.get(w);
      let x = h?.value;
      const N = Yb.has(w);
      if ((x === void 0 || x === "unset" || x === "revert" || x === "revert-layer") && (x = N ? "inherit" : "initial"), h && (z[w] = h.source, h.origin !== 0 && C.add(w)), x === "inherit" && S && w in S) {
        T[w] = S[w], G.add(w);
        continue;
      }
      (x === "inherit" || x === "initial") && (x = N ? gp[w] : hp[w]), T[w] = Y(w, x), w === "font-size" && (Q.fontSize = T["font-size"]);
    }
    for (const w of sr) {
      const h = T[`border-${w}-style`];
      (h === "none" || h === "hidden") && (T[`border-${w}-width`] = { px: 0 });
    }
    T["outline-style"] === "none" && (T["outline-width"] = { px: 0 });
    const I = S?.display;
    return (I === "flex" || I === "inline-flex" || I === "grid" || I === "inline-grid") && T.position !== "absolute" && T.position !== "fixed" && (T.display = nm(T.display)), (T.position === "absolute" || T.position === "fixed") && (T.display = nm(T.display)), { values: T, sources: z, own: C, inherited: G, customs: d };
  }
  parseValue(a, r, i, s, c) {
    const f = String(r).trim();
    switch (a) {
      case "font-size": {
        const d = f.toLowerCase(), p = { "xx-small": 9, "x-small": 10, small: 13, medium: 16, large: 18, "x-large": 24, "xx-large": 32 };
        if (p[d]) return p[d];
        if (d === "smaller") return i.fontSize / 1.2;
        if (d === "larger") return i.fontSize * 1.2;
        const b = da(d, { fontSize: i.fontSize, viewport: i.viewport });
        return !b || b.num ? i.fontSize : b.px + b.pct / 100 * i.fontSize;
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
        const p = da(d, { fontSize: i.fontSize, viewport: i.viewport });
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
        const d = Qi(f, (p) => this.themeHex(p));
        return d === "currentcolor" || !d ? c?.color ?? { rgba: [0, 0, 0, 1], token: null } : d;
      }
      case "background-color":
      case "border-top-color":
      case "border-right-color":
      case "border-bottom-color":
      case "border-left-color":
      case "outline-color": {
        const d = Qi(f, (p) => this.themeHex(p));
        return d === "currentcolor" ? s.color : d ?? { rgba: [0, 0, 0, 0], token: null, unreadable: f };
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
        return gc(f, i);
      default:
        return f.toLowerCase().startsWith("var(") ? f : /^[a-z-]+$/i.test(f) ? f.toLowerCase() : f;
    }
  }
}
function nm(n) {
  return n === "inline" || n === "inline-block" || n === "contents" ? "block" : n === "inline-flex" ? "flex" : n === "inline-grid" ? "grid" : n;
}
const Xi = (n) => n && n.rgba ? { value: Xb(n.rgba), token: n.token ?? null } : null, cv = { 9.28: 11, 9.92: 12, 10.4: 12, 10.88: 13, 11: 13, 11.2: 13, 11.52: 13, 12: 15, 12.5: 15, 13: 16, 14: 17, 16: 19 };
function uv(n, a) {
  const r = a?.(n);
  if (Number.isFinite(r)) return r;
  const i = Math.round(n * 100) / 100;
  return cv[i] ?? Math.round(n * 1.2);
}
function cr(n, a) {
  const r = n["line-height"], i = n["font-size"];
  return r.normal ? uv(i, a) : r.factor !== void 0 ? r.factor * i : r.px;
}
const dv = (n) => ge(n, ",").map((a) => a.trim().replace(/^["']|["']$/g, "")).join(", ");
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
const fv = "perch-native-description/1", Ve = Symbol("display"), Zi = {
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
}, mv = ["w", "h", "min_w", "min_h", "max_w", "max_h", "top", "right", "bottom", "left", "pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "gap_x", "gap_y", "border_t", "border_r", "border_b", "border_l", "rounded_tl", "rounded_tr", "rounded_br", "rounded_bl"];
for (const n of mv) Zi[n] = /^(w|h|min_|max_|top|right|bottom|left)/.test(n) ? "auto" : 0;
Zi.rounded = 0;
const pv = /* @__PURE__ */ new Set([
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
]), hv = /(-apple-system|blinkmacsystemfont|system-ui|segoe ui|sans-serif|times)/i, gv = /(ui-monospace|sfmono|sf mono|menlo|monospace)/i, bv = /^\s*["']?(ui-monospace|sfmono-regular|sf mono)["']?\s*(,|$)/i, vv = (n) => bv.test(n ?? "") ? ".AppleSystemUIFontMonospaced" : gv.test(n) ? "Menlo" : /^\s*system-ui\s*$/i.test(n ?? "") ? ".AppleSystemUIFont" : hv.test(n) ? ".SystemUIFont" : dv(n).split(",")[0].trim(), xp = {
  click: ["onClick", "onClickCapture"],
  double_click: ["onDoubleClick"],
  context_menu: ["onContextMenu"],
  mouse_down: ["onPointerDown", "onMouseDown", "onPointerDownCapture", "onMouseDownCapture"],
  mouse_up: ["onPointerUp", "onMouseUp", "onPointerCancel"],
  mouse_move: ["onPointerMove", "onMouseMove"],
  key_down: ["onKeyDown", "onKeyUp"],
  focus: ["onFocus", "onBlur"],
  input: ["onChange", "onInput"],
  scroll: ["onScroll"],
  drop: ["onDrop"],
  hover: ["onMouseEnter", "onMouseLeave", "onPointerEnter", "onPointerLeave"]
}, am = Object.keys(xp), lm = Object.fromEntries(Object.entries(xp).flatMap(([n, a], r) => a.map((i) => [i, 1 << r]))), rm = { pointerdown: "mouse_down", mousedown: "mouse_down", click: "click", keydown: "key_down", pointerup: "mouse_up", mouseup: "mouse_up" }, yr = (n) => {
  const a = n.props["data-testid"];
  if (a) return `${n.tagName}[data-testid="${a}"]`;
  if (n.props.id) return `${n.tagName}#${n.props.id}`;
  const r = n.classList.find((s) => !s.includes(":") && !s.includes("[")) ?? n.classList[0];
  if (r) return `${n.tagName}.${r}`;
  const i = n.parentElement;
  return i && i.tagName !== "body" ? `${yr(i)} > ${n.tagName}` : n.tagName;
};
class yv {
  constructor() {
    this.map = /* @__PURE__ */ new Map();
  }
  add(a, r, i, s, c, f = "") {
    const d = `${a}|${r}|${i}|${s}`, p = this.map.get(d);
    if (p) {
      !p.elements.includes(c) && p.elements.length < 4 && p.elements.push(c), p.count++;
      return;
    }
    this.map.set(d, { kind: a, property: r, value: String(i), class: s ?? null, elements: [c], count: 1, ...f ? { note: f } : {} });
  }
  list() {
    return [...this.map.values()].sort((a, r) => a.kind < r.kind ? -1 : a.kind > r.kind ? 1 : a.property < r.property ? -1 : a.property > r.property ? 1 : 0);
  }
}
const qn = (n) => {
  if (n != null) {
    if (typeof n == "string") return n === "auto" || n === "none" || n === "normal" ? "auto" : void 0;
    if ("px" in n) return Math.round(Math.min(Math.max(n.px, -9999), 9999) * 100) / 100;
    if ("pct" in n) return `${Math.round(n.pct * 1e3) / 1e3}%`;
  }
}, Io = /^(text|search|url|email|tel|password|number)$/, xv = 162.13 / 12.8;
function wv(n, a) {
  const r = typeof n == "object" && /^min\((.*)\)$/.exec(String(n?.expr ?? "").trim());
  if (!r) return;
  const i = ge(r[1], ",").map((s) => da(s.trim(), { fontSize: a })).filter((s) => s && !s.pct && !s.num).map((s) => s.px);
  return i.length ? Math.min(...i) : void 0;
}
function _v(n, a) {
  if (typeof n != "object" || !n?.expr) return !1;
  const r = da(n.expr, { fontSize: a["font-size"] }), i = (a["margin-left"]?.px ?? NaN) + (a["margin-right"]?.px ?? NaN);
  return !!r && !r.num && r.pct === 100 && Math.abs(r.px + i) < 0.01;
}
function wp(n) {
  const a = n.transform;
  if (a && a !== "none") {
    const i = /^\s*translate(X|Y)?\(([^]*)\)\s*$/.exec(a), s = i && ge(i[2], ",").map((c) => c.trim());
    return !s || s.length > (i[1] ? 1 : 2) ? null : i[1] === "X" ? [s[0], "0"] : i[1] === "Y" ? ["0", s[0]] : [s[0], s[1] ?? "0"];
  }
  const r = n.translate;
  if (r && r !== "none") {
    const i = ge(String(r).trim(), " ").filter(Boolean);
    return i.length > 3 || i[2] !== void 0 && da(i[2], {})?.px ? null : [i[0], i[1] ?? "0"];
  }
  return [];
}
function im(n, a, r, i = !1) {
  const s = n.values, c = wp(s);
  if (c?.length === 0) return;
  const f = s.transform && s.transform !== "none" ? "transform" : "translate", d = { fontSize: s["font-size"] }, p = (g, y) => {
    const k = da(g, d);
    if (!(!k || k.unitless && k.num))
      return k.pct ? typeof y == "number" ? k.px + k.pct / 100 * y : void 0 : k.px;
  }, b = c ? p(c[0], a.w) : void 0, v = c ? p(c[1], a.h) : void 0;
  if (b === void 0 || v === void 0) {
    const g = !i && c ? c.map((y) => da(y, d)) : null;
    if (g?.every((y) => y && !(y.unitless && y.num))) {
      a[_p] = g.map((y) => [y.px, y.pct ?? 0]);
      return;
    }
    r("unsupported", f, s[f], n.sources[f]);
    return;
  }
  if (i) {
    b && (a.left = b), v && (a.top = v);
    return;
  }
  b && (a.ml = (a.ml ?? 0) + b), v && (a.mt = (a.mt ?? 0) + v);
}
const _p = Symbol("perch.shift");
function kv(n, a, r) {
  const i = n.ownerDocument, s = i?.measure?.(n) ?? null;
  if (s) {
    const [[f, d], [p, b]] = r, v = f + d / 100 * s.width, g = p + b / 100 * s.height;
    v && (a.ml = (typeof a.ml == "number" ? a.ml : 0) + v), g && (a.mt = (typeof a.mt == "number" ? a.mt : 0) + g);
  }
  const c = s ? `${s.width}x${s.height}` : "";
  c === n.shiftSeen ? n.shiftTries = 0 : (n.shiftTries ?? 0) < sp && i?.retries && (n.shiftSeen = c, n.shiftTries = (n.shiftTries ?? 0) + 1, i.retries.push(() => i.afterCommit?.()));
}
function Ji(n, a, r = null) {
  const i = n.values, s = {}, c = (Y) => n.sources[Y], f = (Y) => n.sources[Y] !== void 0, d = i.display;
  d === "none" ? s.display = "hidden" : d === "flex" || d === "inline-flex" ? s.display = "flex" : (d === "grid" || d === "inline-grid") && (s.display = "flex", s.flex_direction = "col", a("approximated", "display", d, c("display"), "one-column flex column"), i["grid-template-columns"] && i["grid-template-columns"] !== "none" && a("unsupported", "grid-template-columns", i["grid-template-columns"], c("grid-template-columns"))), n.element.hidden && (s.display = "hidden");
  const p = s.display === "flex";
  if (p && s.flex_direction !== "col") {
    const Y = { row: "row", column: "col", "row-reverse": "row_reverse", "column-reverse": "col_reverse" }[i["flex-direction"]] ?? "row";
    s.flex_direction = Y;
  }
  if (p) {
    (i["flex-wrap"] === "wrap" || i["flex-wrap"] === "wrap-reverse") && (s.flex_wrap = "wrap");
    const Y = d === "grid" || d === "inline-grid", J = { "flex-start": "start", start: "start", "self-start": "start", "flex-end": "end", end: "end", "self-end": "end", center: "center", baseline: "baseline", "first baseline": "baseline" }[i["align-items"]];
    J && (s.items = J);
    let I = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", "space-between": "between", "space-around": "around", "space-evenly": "evenly" }[i["justify-content"]];
    if (Y) {
      const x = { center: "center", end: "end", "flex-end": "end", start: "start", "flex-start": "start" }[i["justify-items"]];
      x && (s.items = x), i["align-items"] === "center" && (I = "center");
    }
    I && (s.justify = I);
    const w = qn(i["row-gap"]), h = qn(i["column-gap"]);
    typeof w == "number" && w && (s.gap_y = w), typeof h == "number" && h && !Y && (s.gap_x = h);
  }
  i["flex-grow"] && (s.flex_grow = i["flex-grow"]), i["flex-shrink"] !== 1 && (s.flex_shrink = i["flex-shrink"]);
  const b = qn(i["flex-basis"]);
  b !== void 0 && b !== "auto" && (s.flex_basis = b);
  const v = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", baseline: "baseline", stretch: "stretch" }[i["align-self"]];
  v && (s.self = v);
  for (const [Y, J] of [["w", "width"], ["h", "height"], ["min_w", "min-width"], ["min_h", "min-height"], ["max_w", "max-width"], ["max_h", "max-height"]]) {
    const I = i[J], w = qn(I);
    if (w === void 0 && J === "width" && _v(I, i)) {
      s.self = "stretch", a("approximated", J, I.expr, c(J), "stretched across its parent, inside its margins");
      continue;
    }
    const h = w === void 0 && /^max-/.test(J) ? wv(I, i["font-size"]) : void 0;
    if (h !== void 0) {
      s[Y] = h, a("approximated", J, I.expr, c(J), "the fixed bound of min()");
      continue;
    }
    if (w === void 0) {
      typeof I == "object" && I.expr ? a("unsupported", J, I.expr, c(J), "no calc() in the engine") : typeof I == "string" && !["auto", "none"].includes(I) && a("unsupported", J, I, c(J));
      continue;
    }
    w !== "auto" && (s[Y] = w);
  }
  typeof s.h == "number" && typeof s.max_h == "number" && s.h > s.max_h && (s.h = s.max_h);
  const g = ["top", "right", "bottom", "left"];
  for (const Y of g) {
    const J = Y[0];
    for (const [I, w] of [["p", "padding"], ["m", "margin"]]) {
      const h = i[`${w}-${Y}`], x = qn(h);
      if (x === void 0) {
        h?.expr && a("unsupported", `${w}-${Y}`, h.expr, c(`${w}-${Y}`), "no calc() in the engine");
        continue;
      }
      x !== 0 && (s[`${I}${J}`] = x);
    }
  }
  const y = i.position;
  if (y === "absolute" || y === "fixed") {
    s.position = "absolute", y === "fixed" && a("approximated", "position", "fixed", c("position"), "absolute in the overlay layer");
    for (const Y of g) {
      const J = qn(i[Y]);
      J !== void 0 && J !== "auto" && (s[Y] = J);
    }
    if (y === "fixed" && r && s.w === void 0 && s.right === void 0 && typeof s.left == "number") {
      const Y = r.width - s.left - (typeof s.ml == "number" ? s.ml : 0) - (typeof s.mr == "number" ? s.mr : 0);
      s.max_w = typeof s.max_w == "number" ? Math.min(s.max_w, Y) : Y;
    }
    im(n, s, a);
  } else y === "sticky" ? a("unsupported", "position", "sticky", c("position")) : wp(i)?.length !== 0 && (s.position = "relative", im(n, s, a, !0));
  i["z-index"] !== "auto" && f("z-index") && a("unsupported", "z-index", i["z-index"], c("z-index"), "paint order is tree order");
  for (const [Y, J] of [["overflow_x", "overflow-x"], ["overflow_y", "overflow-y"]]) {
    const I = i[J];
    I === "hidden" || I === "clip" ? s[Y] = "hidden" : (I === "auto" || I === "scroll") && (s[Y] = "scroll");
  }
  const k = (Y) => Y === "hidden" || Y === "auto" || Y === "scroll";
  k(i["overflow-x"]) && !s.overflow_y && (s.overflow_y = "hidden"), k(i["overflow-y"]) && !s.overflow_x && (s.overflow_x = "hidden"), (i.visibility === "hidden" || i.visibility === "collapse") && (s.visibility = "invisible");
  const T = i["background-color"];
  T?.unreadable ? a("unsupported", "background-color", T.unreadable, c("background-color")) : T?.rgba && T.rgba[3] > 0 && (s.bg = Xi(T)), i["background-image"] && i["background-image"] !== "none" && a("unsupported", "background-image", i["background-image"], c("background-image"));
  const z = g.map((Y) => qn(i[`border-${Y}-width`]) || 0), C = [];
  g.forEach((Y, J) => {
    if (!z[J]) return;
    s[`border_${Y[0]}`] = z[J];
    const I = i[`border-${Y}-style`];
    I !== "solid" && a("approximated", `border-${Y}-style`, I, c(`border-${Y}-style`), "drawn solid");
    const w = Xi(i[`border-${Y}-color`]);
    w && C.push(w);
  }), C.length && (s.border_color = C[0], C.some((Y) => Y.value !== C[0].value) && a("approximated", "border-color", C.map((Y) => Y.value).join(" "), c("border-top-color"), "one border colour"));
  const G = (Y) => {
    const J = qn(i[`border-${Y}-radius`]) || 0;
    if (typeof J != "string") return J;
    const I = parseFloat(J) / 100, w = [s.w, s.h].filter((h) => typeof h == "number");
    return J === "auto" || !(I > 0) ? 0 : w.length ? Math.round(Math.min(I, 0.5) * Math.min(...w) * 100) / 100 : 9999;
  }, S = ["top-left", "top-right", "bottom-right", "bottom-left"].map(G);
  S.every((Y) => Y === S[0]) ? S[0] && (s.rounded = S[0]) : ["tl", "tr", "br", "bl"].forEach((Y, J) => {
    S[J] && (s[`rounded_${Y}`] = S[J]);
  }), i.opacity !== 1 && (s.opacity = Math.round(i.opacity * 1e3) / 1e3);
  const Q = i["box-shadow"];
  if (Q && Q !== "none" && ge(Q, ",").some((Y) => !/^0(px)?\s+0(px)?\s+(0(px)?\s+)?(0(px)?\s+)?(#0000|transparent|rgba?\(0,\s*0,\s*0,\s*0\))/.test(Y.trim())) && (s.shadow = "lg", a("approximated", "box-shadow", Q, c("box-shadow"), "the engine's large shadow preset")), i.cursor && i.cursor !== "auto" && !n.inherited.has("cursor")) {
    const Y = { pointer: "pointer", default: "default", text: "text", move: "move", "not-allowed": "not_allowed", grab: "move", grabbing: "move" }[i.cursor];
    Y ? s.cursor = Y : a("unsupported", "cursor", i.cursor, c("cursor"));
  }
  return i["text-overflow"] === "ellipsis" && (s.text_ellipsis = !0), i["text-decoration-line"] === "underline" ? s.underline = !0 : i["text-decoration-line"] && i["text-decoration-line"] !== "none" && a("unsupported", "text-decoration-line", i["text-decoration-line"], c("text-decoration-line")), s;
}
const Sv = { "tabular-nums": "tnum", "proportional-nums": "pnum", "lining-nums": "lnum", "oldstyle-nums": "onum", "slashed-zero": "zero", "diagonal-fractions": "frac", "stacked-fractions": "afrc", ordinal: "ordn" };
function kp(n) {
  if (!n || n === "normal") return "";
  const a = String(n).trim().split(/\s+/).map((r) => Sv[r]);
  return a.every(Boolean) ? a.join(",") : null;
}
function $i(n, a) {
  const r = n.values, i = r["line-height"];
  return {
    text_color: Xi(r.color),
    text_size: Math.round(r["font-size"] * 1e3) / 1e3,
    font_features: kp(r["font-variant-numeric"]) ?? "",
    font_weight: r["font-weight"],
    line_height: i.factor !== void 0 ? { factor: i.factor } : { px: Math.round(cr(r, a) * 1e3) / 1e3 },
    font_family: vv(r["font-family"]),
    italic: r["font-style"] === "italic" || r["font-style"] === "oblique",
    whitespace: r["white-space"] === "nowrap" || r["white-space"] === "pre" ? "nowrap" : "normal",
    text_align: { center: "center", right: "right", end: "right" }[r["text-align"]] ?? "left"
  };
}
const sm = (n, a) => n.factor !== void 0 ? n.factor * a : n.px, Gc = (n, a) => JSON.stringify(n) === JSON.stringify(a);
function Wi(n, a, r) {
  const i = {}, s = (d, p) => p.some((b) => !n.inherited.has(b));
  for (const [d, p] of [["text_color", ["color"]], ["text_size", ["font-size"]], ["font_weight", ["font-weight"]], ["font_family", ["font-family"]], ["italic", ["font-style"]], ["whitespace", ["white-space"]], ["text_align", ["text-align"]], ["font_features", ["font-variant-numeric"]]])
    (s(d, p) || !Gc(a[d], r[d])) && (i[d] = a[d]);
  const c = sm(a.line_height, a.text_size), f = r.line_height ? sm(r.line_height, a.text_size) : NaN;
  return (s("line_height", ["line-height"]) || !(Math.abs(c - f) <= 1e-3)) && (i.line_height = a.line_height), i;
}
const Ev = (n, a) => ({ ...n, ...a });
function Fi(n, a) {
  const r = {};
  for (const [i, s] of Object.entries(n))
    s && typeof s == "object" && "value" in s ? (r[i] = s.value, s.token && (a[i] = s.token)) : i === "line_height" ? r[i] = s.factor !== void 0 ? Math.round(s.factor * 1e3) / 1e3 : `${s.px}px` : i === "italic" ? s && (r.italic = !0) : r[i] = s;
  return r.italic === !1 && delete r.italic, r;
}
function Sp(n, a) {
  const r = {};
  for (const i of /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)])) {
    const s = n[i], c = a[i];
    Gc(s, c) || (r[i] = c === void 0 ? i in Zi ? Zi[i] : null : c);
  }
  return r;
}
function om(n, a) {
  const r = n.values;
  for (const [i, s] of Object.entries(n.sources)) {
    if (i.startsWith("--") || pv.has(i) || s.startsWith("ua:")) continue;
    const c = r[i];
    switch (i) {
      case "letter-spacing":
        c !== "normal" && c?.px !== 0 && a("approximated", i, c?.px !== void 0 ? `${Math.round(c.px * 1e3) / 1e3}px` : c, s, c?.px < 0 ? "the run's box is as wide as with the spacing (the glyphs reach past it; where the element clips, the run is drawn smaller to fit)" : "the run is as wide as with the spacing (room after it), the letters are not spread");
        break;
      case "font-variant-numeric":
        c !== "normal" && kp(c) === null && a("unsupported", i, c, s);
        break;
      case "text-transform":
        c !== "none" && a("approximated", i, c, s, "applied to the text in JS");
        break;
      case "transition-property":
      case "transition-duration": {
        const f = r["transition-duration"];
        i === "transition-property" && f && ge(f, ",").some((d) => parseFloat(d) > 0) && r["transition-property"] !== "none" && a("unsupported", "transition", `${r["transition-property"]} ${f}`, s, "changes are instant (the engine animates only opacity and size)");
        break;
      }
      case "-webkit-line-clamp":
        c !== "none" && a("unsupported", i, c, s, "no line clamp in the engine");
        break;
      case "-webkit-box-orient":
      case "overflow-wrap":
        i === "overflow-wrap" && c !== "normal" && a("approximated", i, c, s, "lines broken by the translator where the box's width is known (`break_anywhere`)");
        break;
      case "outline-style":
      case "outline-width":
      case "outline-color":
        r["outline-style"] !== "none" && i === "outline-style" && a("unsupported", "outline", `${qn(r["outline-width"])}px ${r["outline-style"]} ${Xi(r["outline-color"])?.value ?? ""}`.trim(), s, "no outline in the engine (no focus ring)");
        break;
      case "object-fit":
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
        c && c !== "none" && c !== "auto" && c !== "normal" && c !== "initial" && a("unsupported", i, c, s);
        break;
    }
  }
}
function Nv(n, a, r, i) {
  const s = i.cascade.sheet.depends(n), c = n.ownerDocument?.activeElement, f = !!c && c !== n.ownerDocument.body;
  if (s.has || s.focusWithin && f || !i.cascade.pass) {
    const y = um(n, a, r, i), k = cm(n);
    return y.meta = k.meta, k.events.length && (y.extra.events = k.events), y;
  }
  const d = i.cascade.parts ??= /* @__PURE__ */ new Map(), p = `${i.cascade.partKey(n)}|${a ? ur(a.values) : ""}|${r ? ur(r) : ""}`;
  let b = d.get(p);
  b || (d.size > 2e4 && d.clear(), b = um(n, a, r, i), b.computed = { ...b.computed, element: { hidden: !!n.hidden } }, d.set(p, b));
  const v = { ...b.extra };
  v.group && (v.group = Ii(n)), v.group_hover && (v.group_hover = v.group_hover.map((y, k) => {
    let T = n;
    for (let z = 0; z < b.groupsUp[k]; z++) T = T.parentNode;
    return { ...y, group: Ii(T) };
  }));
  const g = cm(n);
  return g.events.length && (v.events = g.events), {
    ...b,
    extra: v,
    meta: g.meta,
    reports: b.reports.length ? b.reports.map(([y, k, T, z, , C]) => [y, k, T, z, yr(n), C]) : b.reports
  };
}
function cm(n) {
  const a = n.props, r = {};
  let i = 0;
  for (const c in a) {
    const f = a[c];
    if (typeof f == "function") {
      i |= lm[c] ?? 0;
      continue;
    }
    if (zp.has(c) || f === void 0 || f === null || typeof f == "object") continue;
    const d = c.startsWith("aria-") || c.startsWith("data-");
    if (f === !1 && !d) continue;
    const p = c === "htmlFor" ? "for" : c === "tabIndex" ? "tabindex" : c;
    r[p] = typeof f == "boolean" ? d ? String(f) : "" : String(f);
  }
  const s = [];
  if (i) for (let c = 0; c < am.length; c++) i & 1 << c && s.push(am[c]);
  return !(i & lm.onClick) && (fc(n) || n.tagName === "summary" && n.parentElement?.tagName === "details") && s.push("click"), { meta: { tag: n.tagName, get classes() {
    return n.classList;
  }, attrs: r }, events: s };
}
function um(n, a, r, i) {
  const s = yr(n), c = {}, f = i.cascade.compute(n, a, /* @__PURE__ */ new Set(), null, c), d = i.cascade.matching(n, "*").filter((S) => S.states.subject.size), p = [];
  for (const [S, Q] of zv)
    d.some((Y) => Q.some((J) => Y.states.subject.has(J))) && p.push([S, i.cascade.compute(n, a, new Set(Q), null, c)]);
  const b = `${ur(f.shared)}|${ur(r)}|${+!!f.element.hidden}|${p.map(([S, Q]) => `${S}${ur(Q.shared)}`).join(",")}`;
  let v = (i.cascade.styled ??= /* @__PURE__ */ new Map()).get(b);
  v || i.cascade.styled.set(b, v = Cv(f, p, r, i));
  const { style: g, tokens: y, shift: k, childText: T } = v, z = v.reports.map(([S, Q, Y, J, I]) => [S, Q, Y, J, s, I]), C = { ...v.extra }, G = [];
  if (i.cascade.sheet.tracks(n, "hover") && (C.group = Ii(n), C.track_hover = !0), i.cascade.sheet.readsAncestor(n, "hover"))
    for (let S = n.parentNode, Q = 1; S?.state; S = S.parentNode, Q++) {
      if (!i.cascade.sheet.tracks(S, "hover")) continue;
      const Y = S.state.hover;
      S.state.hover = !0;
      let J;
      const I = i.cascade.pass;
      i.cascade.pass = null;
      try {
        J = i.cascade.compute(n, a);
      } finally {
        S.state.hover = Y, i.cascade.pass = I;
      }
      const w = {}, h = Fi({ ...Ji(J, () => {
      }), ...Wi(J, $i(J, i.measure), r) }, w), x = Sp(g, h);
      if (!Object.keys(x).length) continue;
      const N = Object.fromEntries(Object.entries(w).filter(([E]) => E in x));
      (C.group_hover ??= []).push({ group: Ii(S), style: x, ...Object.keys(N).length ? { tokens: N } : {} }), G.push(Q);
    }
  if (/tabular/.test(String(f.values["font-variant-numeric"] ?? "")) && (C.tabular = !0), /^(anywhere|break-word)$/.test(String(f.values["overflow-wrap"] ?? "")) && (C.break_anywhere = !0), v.scrolls) {
    const S = Number.parseFloat(f.customs?.["--scrollbar-size"] ?? "");
    S > 0 && (C.scrollbar = S);
  }
  return f.values["pointer-events"] !== "none" && a?.values["pointer-events"] === "none" && (C.blocks_pointer = !0), f.values["pointer-events"] === "none" && (C.pointer_none = !0), { computed: f, style: g, tokens: y, extra: C, reports: z, childText: T, shift: k, groupsUp: G };
}
const zv = [["hover", ["hover"]], ["focus", ["focus", "focus-visible"]], ["active", ["active", "hover"]]], dm = /* @__PURE__ */ new WeakMap();
let Tv = 0;
function ur(n) {
  let a = dm.get(n);
  return a === void 0 && dm.set(n, a = ++Tv), a;
}
function Cv(n, a, r, i) {
  const s = [], c = (k, T, z, C, G) => s.push([k, T, z, C ?? "(user agent)", G]), f = {}, d = Ji(n, c, i.viewport);
  om(n, c);
  const p = $i(n, i.measure), b = Wi(n, p, r), v = Fi({ ...d, ...b }, f), g = {}, y = {};
  for (const [k, T] of a) {
    const z = {}, C = Fi({ ...Ji(T, () => {
    }), ...Wi(T, $i(T, i.measure), r) }, z);
    k === "focus" && om(T, c), y[k] = C;
    const G = Sp(k === "active" && y.hover ? y.hover : v, C);
    if (Object.keys(G).length) {
      g[k] = G;
      const S = Object.fromEntries(Object.entries(z).filter(([Q]) => Q in G));
      Object.keys(S).length && (g[`${k}_tokens`] = S);
    }
  }
  return { style: v, tokens: f, shift: d[_p], childText: Ev(r, b), extra: g, scrolls: d.overflow_y === "scroll", reports: s };
}
function Mv(n, a, r, i) {
  const s = { before: null, after: null };
  for (const c of ["before", "after"]) {
    if (!i.cascade.matching(n, /* @__PURE__ */ new Set(), c).length) continue;
    const f = i.cascade.compute(n, a, /* @__PURE__ */ new Set(), c), d = String(f.values.content ?? "none").trim();
    if (d === "none" || d === "normal") continue;
    const p = /^(["'])(.*)\1$/.exec(d)?.[2] ?? "", b = (T, z, C, G, S) => i.add(T, z, C, G ?? "(user agent)", `${yr(n)}::${c}`, S), v = {}, g = Ji(f, b, i.viewport), k = { kind: "div", style: Fi({ ...g, ...Wi(f, $i(f, i.measure), r) }, v), tokens: v, children: p ? [{ kind: "text", text: p }] : [] };
    Object.defineProperty(k, Ve, { value: f.values.display }), s[c] = k;
  }
  return s;
}
function Av(n, a, r) {
  if (!r.cascade.matching(n, /* @__PURE__ */ new Set(), "before").length) return null;
  const i = r.cascade.compute(n, a, /* @__PURE__ */ new Set(), "before").values;
  if (["none", "normal", void 0].includes(String(i.content).trim())) return null;
  const s = (C) => i[C]?.px ?? 0, c = /^rotate\((-?[\d.]+)deg\)$/.exec(String(i.transform ?? "").trim()), f = s("width"), d = s("border-right-width");
  if (!c || !f || !d || d !== s("border-bottom-width") || s("border-top-width") || s("border-left-width")) return null;
  const p = f / 2, b = p - d / 2, v = Number(c[1]) * Math.PI / 180, g = [[b, -b], [b, b], [-b, b]].map(([C, G]) => [C * Math.cos(v) - G * Math.sin(v), C * Math.sin(v) + G * Math.cos(v)]), y = p * Math.SQRT2 + d, k = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-y} ${-y} ${2 * y} ${2 * y}" fill="none" stroke="currentColor" stroke-width="${d}" stroke-linejoin="miter"><polyline points="${g.map(([C, G]) => `${+C.toFixed(3)},${+G.toFixed(3)}`).join(" ")}"/></svg>`, T = y - p, z = { kind: "svg", markup: k, tokens: {}, meta: { tag: "::before", classes: [], attrs: {} }, style: { w: 2 * y, h: 2 * y, ml: -T, mr: -T, flex_shrink: 0 } };
  return Object.defineProperty(z, Ve, { value: "block" }), z;
}
const Ii = (n) => `~g${n.id}`, jv = ["pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "border_t", "border_r", "border_b", "border_l", "bg"];
function Ov(n) {
  return n.kind === "div" && n[Ve] === "inline" && !n.events?.length && !n.meta?.attrs?.["data-testid"] && !jv.some((a) => n.style?.[a]) && n.children?.every((a) => a.kind === "text");
}
function Ni(n, a) {
  const r = n[a], i = { ...r, style: { ...r.style } };
  return Object.defineProperty(i, Ve, { value: r[Ve] }), n[a] = i, i;
}
function Rv(n) {
  const a = [];
  for (let r = n.parentElement; r?.parentElement; r = r.parentElement) {
    const i = r.parentElement.children;
    a.push(`${+(i[0] === r)}${+(i[i.length - 1] === r)}`);
  }
  return a.join("");
}
function Ep(n, a, r, i, s = 0, c = !0, f = !0, d = 0) {
  const p = i.cascade.sheet.depends(n), b = p.pos ? `${+c}${+f}${p.nth ? `:${d}` : ""}` : "", v = p.ancPos ? Rv(n) : "";
  let g = i.cache.get(n);
  const y = g && g.version === n.version && g.parentValues === a?.values && g.inheritedText === r && g.pos === b && g.ancPos === v && (!p.anc || s <= g.at);
  if (y && g.node && g.stamp === n.stamp && !g.volatile && (!g.subAnc || s <= g.subAt)) {
    for (const C of g.log) i.add(...C);
    return g.node;
  }
  if (!y) {
    const C = Nv(n, a, r, i);
    g && Gc(g.part.childText, C.childText) && (C.childText = g.part.childText), g = { version: n.version, parentValues: a?.values, inheritedText: r, pos: b, ancPos: v, at: i.now, part: C }, i.cache.set(n, g);
  }
  const k = i.log.length, T = { volatile: !!g.part.shift || p.ancPos, subAnc: p.anc }, z = Dv(n, g, i, Math.max(s, n.attrStamp), T);
  return Object.assign(g, { node: z, stamp: n.stamp, subAt: i.now, log: i.log.slice(k), volatile: T.volatile, subAnc: T.subAnc }), z;
}
function Dv(n, a, r, i, s) {
  const { computed: c, tokens: f, extra: d, reports: p, childText: b } = a.part;
  for (const E of p) r.add(...E);
  const v = (E, M, B, X, W) => r.add(E, M, B, X, yr(n), W), g = { ...a.part.style };
  a.part.shift && kv(n, g, a.part.shift);
  const y = { kind: "div", id: n.id, style: g, tokens: f, meta: a.part.meta, ...d };
  Object.defineProperty(y, Ve, { value: c.values.display }), n.measured && n.ownerDocument?.measureKey && (y.measure = n.ownerDocument.measureKey(n));
  const k = n.tagName;
  if (n.props["data-perch-engine"] != null)
    return y.kind = "engine", y.engine = String(n.props["data-perch-engine"]), y.key = String(n.props["data-perch-key"] ?? ""), y;
  if (k === "svg")
    return y.kind = n.props["data-perch-image"] ? "image" : "svg", y.markup = qv(n), y;
  if (k === "input" || k === "textarea" || k === "select") {
    y.kind = "input", y.input_type = k === "input" ? String(n.props.type ?? "text") : k;
    for (const B of ["placeholder", "checked", "disabled"]) n.props[B] !== void 0 && (y[B] = n.props[B]);
    if (/^(checkbox|radio)$/.test(y.input_type) && (y.checked = n.checked), k !== "select" && (y.value = n.value), g.cursor === void 0 && !n.props.disabled && (k === "textarea" || Io.test(y.input_type)) && (g.cursor = "text"), n.state.focus && (k === "textarea" || Io.test(y.input_type)) && !n.props.disabled && !n.props.readOnly && (y.caret = !0), k === "input" && Io.test(y.input_type) && (y.field_w = xv * c.values["font-size"]), k === "textarea" && g.h === void 0) {
      const B = c.values, X = (j) => j && typeof j == "object" && "px" in j ? j.px : 0, W = (j) => B[`border-${j}-style`] === "none" ? 0 : X(B[`border-${j}-width`]), R = Number(n.props.rows) > 0 ? Math.floor(Number(n.props.rows)) : 2;
      g.h = R * cr(B, r.measure) + X(B["padding-top"]) + X(B["padding-bottom"]) + W("top") + W("bottom");
    }
    const { before: E, after: M } = Mv(n, c, b, r);
    return E || M ? y.children = [E, M].filter(Boolean) : y.checked && /^(checkbox|radio)$/.test(y.input_type) && (y.children = [{ kind: "div", style: { w: 12, text_size: 10, font_weight: 700, text_align: "center", line_height: "12px" }, tokens: {}, children: [{ kind: "text", text: "✓" }] }]), y;
  }
  if (k === "img") {
    y.kind = "image", y.src = n.props.src ?? null;
    const E = String(c.values["object-fit"] ?? "");
    /^(cover|contain|none|scale-down)$/.test(E) && (y.object_fit = E);
    for (const [M, B] of [["width", "w"], ["height", "h"]]) {
      const X = Number(n.props[M]);
      g[B] === void 0 && n.props[M] != null && Number.isFinite(X) && (g[B] = X);
    }
    return y;
  }
  const T = c.values["text-transform"], z = [];
  let C = !1, G = !1;
  const S = n.childNodes.reduce((E, M) => E + (M instanceof se ? 1 : 0), 0);
  let Q = 0;
  const Y = k === "details" && !n.open ? n.children.find((E) => E.tagName === "summary") ?? null : void 0;
  for (const E of n.childNodes) {
    if (Y !== void 0 && E !== Y) continue;
    if (E instanceof rs) {
      if (E.hidden || E.data === "") continue;
      C = !0;
      const W = z[z.length - 1];
      if (W?.kind === "text")
        W.source = (W.source ?? W.text) + E.data, W.text = mm(W.source, T), W.text === W.source && delete W.source;
      else {
        const R = mm(E.data, T);
        z.push(R === E.data ? { kind: "text", text: R } : { kind: "text", text: R, source: E.data });
      }
      continue;
    }
    if (!(E instanceof se)) continue;
    const M = Ep(E, c, b, r, i, Q === 0, Q === S - 1, Q);
    Q++;
    const B = r.cache.get(E);
    s.volatile ||= B.volatile, s.subAnc ||= B.subAnc;
    const X = M[Ve];
    X === "inline" || X === "inline-block" || X === "inline-flex" ? C = !0 : X !== "none" && (G = !0), z.push(M);
  }
  if (k === "summary" && c.values.display === "list-item" && !/\bnone\b/.test(String(c.values["list-style-type"] ?? c.values["list-style"] ?? ""))) {
    const E = c.values["font-size"], M = { kind: "div", style: { w: Math.round((hr * E * 2 / 3 + 1) / 2 * 100) / 100 + 9, flex_shrink: 0, text_size: E * 0.6 }, tokens: {}, children: [{ kind: "text", text: n.parentElement?.open ? "▼" : "▶" }] };
    Object.defineProperty(M, Ve, { value: "inline-block" }), z.unshift(M), C = !0;
  }
  if (k === "summary") {
    const E = Av(n, c, r);
    E && z.unshift(E);
  }
  if (/(^|\s)inline-flex(\s|$)/.test(String(n.props?.className ?? "")) && g.w === void 0) {
    for (let E = 0; E < z.length; E++)
      if (z[E].style?.flex_grow && z[E].style.min_w === 0 && z[E].style.overflow_x === "hidden") {
        const M = Ni(z, E);
        delete M.style.flex_grow, delete M.style.flex_basis;
      }
  }
  const J = g.whitespace === "nowrap" || g.flex_shrink === 0, I = (E) => Ov(E) && !(J && E.style?.text_color !== void 0);
  if (!g.display && C && z.some((E) => E.kind !== "text") && z.every((E) => E.kind === "text" || I(E))) {
    const E = z.map((M) => M.kind === "text" ? M.text : M.children.map((B) => B.text).join("")).join("");
    v("approximated", "display", "inline text elements in a line of text", "(inline formatting)", "their text joined to the line, in its font"), z.splice(0, z.length, { kind: "text", text: E });
  }
  const w = z.some((E) => E.kind !== "text");
  let h = z.length === 1 && z[0].kind !== "text" && /^inline-(block|flex)$/.test(z[0][Ve]) ? z[0] : null;
  if (!g.display && h) {
    h = Ni(z, 0);
    const E = r.cache.get(n.childNodes.find((B) => B.id === h.id))?.part.computed, M = E ? dr(c.values, r.measure) - fm(E.values, r.measure, h) : 0;
    g.display = "flex", g.flex_direction = "col", g.items = "start", M > 0 && (h.style.mt = Math.round(((h.style.mt ?? 0) + M) * 100) / 100), v("approximated", "display", `${c.values.display} holding one ${h[Ve]} box`, "(inline formatting)", "a column, the box lowered to the line's baseline");
  } else if (!g.display && z.length === 1 && (z[0].kind === "svg" || z[0].kind === "image") && z[0][Ve] === "inline" && typeof z[0].style.h == "number") {
    const E = Ni(z, 0), M = dr(c.values, r.measure), B = cr(c.values, r.measure) - M, X = (W) => Math.round(W * 100) / 100;
    g.display = "flex", g.flex_direction = "col", g.items = "start", M > E.style.h && (E.style.mt = X((E.style.mt ?? 0) + M - E.style.h)), B > 0 && (E.style.mb = X((E.style.mb ?? 0) + B)), v("approximated", "display", `${c.values.display} holding one inline image`, "(inline formatting)", "a column, the image on the line's baseline");
  } else if (!g.display && C && w) {
    if (g.display = "flex", g.flex_direction = G ? "col" : "row", !G) g.items = "baseline";
    else {
      const E = (M) => z[M] && (z[M].kind === "text" || !/^(block|flex|grid|table|list-item)$/.test(z[M][Ve] ?? "block"));
      for (let M = 0; M < z.length; M++) {
        if (z[M].kind === "text" || !/^inline-(block|flex)$/.test(z[M][Ve])) continue;
        const B = Ni(z, M);
        if (B.style.self ??= "start", E(M - 1) || E(M + 1)) continue;
        const X = r.cache.get(n.childNodes.find((R) => R.id === B.id))?.part.computed, W = X ? dr(c.values, r.measure) - fm(X.values, r.measure, B) : 0;
        W > 0 && (B.style.mt = Math.round(((B.style.mt ?? 0) + W) * 100) / 100);
      }
    }
    v("approximated", "display", `${c.values.display} with inline content`, "(inline formatting)", G ? "a column of its children" : "a row on the text baseline");
  }
  const x = c.values["letter-spacing"]?.px, N = c.values["overflow-x"] !== "visible";
  if (x)
    for (let E = 0; E < z.length; E++) {
      const M = z[E];
      if (M.kind !== "text") continue;
      const B = Math.round(x * [...M.text].length * 1e3) / 1e3;
      if (x > 0 || !N) {
        z[E] = { kind: "div", style: { pr: B }, tokens: {}, children: [M] };
        continue;
      }
      const X = c.values["font-size"], W = Math.max(0.8, 1 + x / (0.55 * X)), R = Math.round(cr(c.values, r.measure) * 1e3) / 1e3;
      z[E] = { kind: "div", style: { text_size: Math.round(X * W * 1e3) / 1e3, line_height: `${R}px` }, tokens: {}, children: [M] };
    }
  return k === "button" && !g.display && z.length > 0 && z.every((E) => E.kind === "text") && (g.h !== void 0 || g.min_h !== void 0) && (g.display = "flex", g.flex_direction = "col", g.justify = "center"), y.children = z, y;
}
function Bv(n, a) {
  if (!a) return null;
  let i = (a.self ? n : a.closest ? rp(n, a.closest) : a.find ? pr(n, a.find)[0] : null)?.getAttribute(a.attr) ?? null;
  return i && a.strip && i.startsWith(a.strip) && (i = i.slice(a.strip.length)), i;
}
function Hv(n, a, r) {
  const i = a.map((f) => [f, ls(f.selector)]), s = /* @__PURE__ */ new Map(), c = (f) => {
    for (const d of f.children) {
      const p = r.get(d.id);
      if (p)
        for (const [b, v] of i) {
          const g = b.textRange ? "range_name" : "name";
          if (b.textRange && p[g] != null || !v.some((z) => oc(d, z))) continue;
          const y = Bv(d, b.key), k = y == null ? s.get(b.name) ?? 0 : 0;
          y == null && s.set(b.name, k + 1);
          const T = y != null ? `${b.name}:${y}` : k ? `${b.name}@${k}` : b.name;
          p[g] == null ? p[g] = T : (p.also ??= []).push(T);
        }
      c(d);
    }
  };
  c(n.documentElement);
}
const hr = 0.9521, Np = 0.2256, dr = (n, a) => (cr(n, a) - (hr + Np) * n["font-size"]) / 2 + hr * n["font-size"];
function fm(n, a, r) {
  const i = (p) => p && typeof p == "object" && "px" in p ? p.px : 0, s = n["border-top-style"] === "none" ? 0 : i(n["border-top-width"]), c = r?.children ?? [], f = c.length === 1 && (c[0].kind === "svg" || c[0].kind === "image") && typeof c[0].style.h == "number" ? c[0] : null, d = f ? Math.max(dr(n, a), (f.style.mt ?? 0) + f.style.h) : dr(n, a);
  return i(n["padding-top"]) + s + d;
}
const mm = (n, a) => a === "uppercase" ? n.toUpperCase() : a === "lowercase" ? n.toLowerCase() : a === "capitalize" ? n.replace(/\b\p{L}/gu, (r) => r.toUpperCase()) : n, zp = /* @__PURE__ */ new Set(["children", "style", "className", "key", "ref", "dangerouslySetInnerHTML"]), Uv = (n) => n === "className" ? "class" : /^(viewBox|preserveAspectRatio|gradientUnits|gradientTransform|patternUnits|xmlns)$/.test(n) ? n : n.replace(/[A-Z]/g, (a) => `-${a.toLowerCase()}`), pm = (n) => String(n).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
function qv(n) {
  if (n.props["data-perch-markup"]) return String(n.props["data-perch-markup"]);
  const a = (r) => {
    const i = [];
    for (const [c, f] of Object.entries(r.props))
      zp.has(c) || typeof f == "function" || f === void 0 || f === null || f === !1 || typeof f == "object" || c.startsWith("data-") || c.startsWith("aria-") || c === "focusable" || c === "role" || c === "title" || i.push(`${Uv(c)}="${pm(f === !0 ? "" : f)}"`);
    r.tagName === "svg" && !r.props.xmlns && i.unshift('xmlns="http://www.w3.org/2000/svg"');
    const s = r.childNodes.map((c) => c instanceof rs ? pm(c.data) : a(c)).join("");
    return `<${r.tagName}${i.length ? ` ${i.join(" ")}` : ""}>${s}</${r.tagName}>`;
  };
  return a(n);
}
function Lv(n) {
  const a = n.theme?.() ?? {}, r = {};
  for (const i of pp) a[i] && (r[i] = a[i]);
  return r;
}
const Gv = { font_features: "" }, hm = /* @__PURE__ */ new WeakMap();
function Yv(n, a, r, i) {
  const s = hm.get(n);
  if (s?.look === a) return s.cascade;
  const c = new ov(n, { theme: r, viewport: i });
  return hm.set(n, { look: a, cascade: c }), c;
}
function Vv(n, a, r, i = {}, s = null) {
  const c = Lv(a), f = a.viewport?.() ?? { width: 1e3, height: 800 }, d = JSON.stringify([c, f]);
  (i.look !== d || i.sheet !== r) && Object.assign(i, { look: d, sheet: r, cache: /* @__PURE__ */ new WeakMap(), cascade: Yv(r, d, c, f), top: null });
  const { cascade: p, cache: b } = i, v = new yv(), g = [], k = { cascade: p, cache: b, viewport: f, findings: v, log: g, add: (...C) => {
    g.push(C), v.add(...C);
  }, now: Bi(), measure: a.lineHeight ? (C) => a.lineHeight(C) : null };
  i.top ??= p.compute(n.body, p.compute(n.documentElement, null));
  const T = n.body.children;
  p.pass = {};
  let z;
  try {
    z = T.map((C, G) => Ep(C, i.top, Gv, k, 0, G === 0, G === T.length - 1, G));
  } finally {
    p.pass = null;
  }
  if (s?.length) {
    const C = /* @__PURE__ */ new Map(), G = (S) => {
      S.id && (C.set(S.id, S), delete S.name, delete S.range_name, delete S.also);
      for (const Q of S.children ?? []) G(Q);
    };
    z.forEach(G), Hv(n, s, C);
  }
  return { schema: fv, root: z[0] ?? null, overlays: z.slice(1), document_events: Tp(n), unsupported: k.findings.list() };
}
function Tp(n) {
  const a = /* @__PURE__ */ new Set();
  for (const r of [n, n.defaultView])
    for (const { type: i } of r?.listeners ?? []) rm[i] && a.add(rm[i]);
  return [...a].sort();
}
const ul = { layers: ["properties", "theme", "base", "utilities"], properties: { "--tw-translate-x": { inherits: !1, initial: "0" }, "--tw-translate-y": { inherits: !1, initial: "0" }, "--tw-translate-z": { inherits: !1, initial: "0" }, "--tw-rotate-x": { inherits: !1, initial: null }, "--tw-rotate-y": { inherits: !1, initial: null }, "--tw-rotate-z": { inherits: !1, initial: null }, "--tw-skew-x": { inherits: !1, initial: null }, "--tw-skew-y": { inherits: !1, initial: null }, "--tw-space-y-reverse": { inherits: !1, initial: "0" }, "--tw-border-style": { inherits: !1, initial: "solid" }, "--tw-leading": { inherits: !1, initial: null }, "--tw-font-weight": { inherits: !1, initial: null }, "--tw-tracking": { inherits: !1, initial: null }, "--tw-ordinal": { inherits: !1, initial: null }, "--tw-slashed-zero": { inherits: !1, initial: null }, "--tw-numeric-figure": { inherits: !1, initial: null }, "--tw-numeric-spacing": { inherits: !1, initial: null }, "--tw-numeric-fraction": { inherits: !1, initial: null }, "--tw-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-shadow-color": { inherits: !1, initial: null }, "--tw-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-inset-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-inset-shadow-color": { inherits: !1, initial: null }, "--tw-inset-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-ring-color": { inherits: !1, initial: null }, "--tw-ring-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-inset-ring-color": { inherits: !1, initial: null }, "--tw-inset-ring-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-ring-inset": { inherits: !1, initial: null }, "--tw-ring-offset-width": { inherits: !1, initial: "0" }, "--tw-ring-offset-color": { inherits: !1, initial: "#fff" }, "--tw-ring-offset-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-outline-style": { inherits: !1, initial: "solid" }, "--tw-blur": { inherits: !1, initial: null }, "--tw-brightness": { inherits: !1, initial: null }, "--tw-contrast": { inherits: !1, initial: null }, "--tw-grayscale": { inherits: !1, initial: null }, "--tw-hue-rotate": { inherits: !1, initial: null }, "--tw-invert": { inherits: !1, initial: null }, "--tw-opacity": { inherits: !1, initial: null }, "--tw-saturate": { inherits: !1, initial: null }, "--tw-sepia": { inherits: !1, initial: null }, "--tw-drop-shadow": { inherits: !1, initial: null }, "--tw-drop-shadow-color": { inherits: !1, initial: null }, "--tw-drop-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-drop-shadow-size": { inherits: !1, initial: null }, "--tw-backdrop-blur": { inherits: !1, initial: null }, "--tw-backdrop-brightness": { inherits: !1, initial: null }, "--tw-backdrop-contrast": { inherits: !1, initial: null }, "--tw-backdrop-grayscale": { inherits: !1, initial: null }, "--tw-backdrop-hue-rotate": { inherits: !1, initial: null }, "--tw-backdrop-invert": { inherits: !1, initial: null }, "--tw-backdrop-opacity": { inherits: !1, initial: null }, "--tw-backdrop-saturate": { inherits: !1, initial: null }, "--tw-backdrop-sepia": { inherits: !1, initial: null }, "--tw-duration": { inherits: !1, initial: null }, "--tw-ease": { inherits: !1, initial: null }, "--tw-content": { inherits: !1, initial: '""' } }, rules: [[":root, :host", null, 2, [["--spacing", ".25rem"], ["--text-xs", ".75rem"], ["--text-xs--line-height", "calc(1 / .75)"], ["--text-sm", ".875rem"], ["--text-sm--line-height", "calc(1.25 / .875)"], ["--font-weight-normal", "400"], ["--font-weight-medium", "500"], ["--font-weight-semibold", "600"], ["--font-weight-bold", "700"], ["--tracking-wide", ".025em"], ["--leading-tight", "1.25"], ["--leading-relaxed", "1.625"], ["--ease-out", "cubic-bezier(0, 0, .2, 1)"], ["--animate-pulse", "pulse 2s cubic-bezier(.4, 0, .6, 1) infinite"], ["--blur-xl", "24px"], ["--default-transition-duration", ".15s"], ["--default-transition-timing-function", "cubic-bezier(.4, 0, .2, 1)"], ["--animate-toast-in", "toast-in .2s cubic-bezier(.22, 1, .36, 1)"], ["--animate-host-pulse", "host-connecting-pulse 1.4s ease-in-out infinite"], ["--animate-drop-zone", "drop-zone-in .14s ease-out, drop-zone-pulse 1.2s ease-in-out .14s infinite"]]], ["::selection", null, 3, [["background", "var(--accent)"], ["color", "var(--panel-bg)"]]], [":where(input, textarea)::placeholder", null, 3, [["color", "var(--subtext-0)"], ["opacity", "1"]]], [":where(button, input, select, textarea)", null, 3, [["border", "0"]]], [':where(button, a[href], select, summary, [role="button"], [role="menuitem"]):focus-visible', null, 3, [["outline", "2px solid var(--accent)"], ["outline-offset", "-2px"]]], ["::-webkit-scrollbar", null, 3, [["width", "var(--scrollbar-size)"], ["height", "var(--scrollbar-size)"]]], ["::-webkit-scrollbar-track", null, 3, [["background", "none"]]], ["::-webkit-scrollbar-corner", null, 3, [["background", "none"]]], ["::-webkit-scrollbar-thumb", null, 3, [["background", "var(--text)"]]], ["::-webkit-scrollbar-thumb", null, 3, [["background", "color-mix(in srgb, var(--text) 20%, transparent)"]]], ["::-webkit-scrollbar-thumb", null, 3, [["border-radius", "var(--scrollbar-size)"]]], ["::-webkit-scrollbar-thumb:hover", null, 3, [["background", "var(--text)"]]], ["::-webkit-scrollbar-thumb:hover", null, 3, [["background", "color-mix(in srgb, var(--text) 40%, transparent)"]]], [".xterm .xterm-scrollable-element > .xterm-scrollbar > .xterm-slider", null, 3, [["border-radius", "var(--scrollbar-size)"]]], [".\\@container, .\\[container-type\\:inline-size\\]", null, 4, [["container-type", "inline-size"]]], [".pointer-events-auto", null, 4, [["pointer-events", "auto"]]], [".pointer-events-none", null, 4, [["pointer-events", "none"]]], [".collapse", null, 4, [["visibility", "collapse"]]], [".invisible", null, 4, [["visibility", "hidden"]]], [".visible", null, 4, [["visibility", "visible"]]], [".sr-only", null, 4, [["clip-path", "inset(50%)"], ["white-space", "nowrap"], ["border-width", "0"], ["width", "1px"], ["height", "1px"], ["margin", "-1px"], ["padding", "0"], ["position", "absolute"], ["overflow", "hidden"]]], [".absolute", null, 4, [["position", "absolute"]]], [".fixed", null, 4, [["position", "fixed"]]], [".relative", null, 4, [["position", "relative"]]], [".static", null, 4, [["position", "static"]]], [".sticky", null, 4, [["position", "sticky"]]], [".inset-0", null, 4, [["inset", "0"]]], [".inset-x-0", null, 4, [["inset-inline", "0"]]], [".inset-x-2", null, 4, [["inset-inline", "calc(var(--spacing) * 2)"]]], [".inset-y-0", null, 4, [["inset-block", "0"]]], [".-top-1", null, 4, [["top", "calc(var(--spacing) * -1)"]]], [".-top-1\\.5", null, 4, [["top", "calc(var(--spacing) * -1.5)"]]], [".top-0", null, 4, [["top", "0"]]], [".top-1", null, 4, [["top", "var(--spacing)"]]], [".top-1\\.5", null, 4, [["top", "calc(var(--spacing) * 1.5)"]]], [".top-1\\/2", null, 4, [["top", "50%"]]], [".top-2", null, 4, [["top", "calc(var(--spacing) * 2)"]]], [".top-3", null, 4, [["top", "calc(var(--spacing) * 3)"]]], [".top-4", null, 4, [["top", "calc(var(--spacing) * 4)"]]], [".top-\\[0\\.1rem\\]", null, 4, [["top", ".1rem"]]], [".top-\\[7px\\]", null, 4, [["top", "7px"]]], [".top-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-top\\)\\)\\]", null, 4, [["top", "max(.75rem, env(safe-area-inset-top))"]]], [".top-full", null, 4, [["top", "100%"]]], [".top-px", null, 4, [["top", "1px"]]], [".-right-1", null, 4, [["right", "calc(var(--spacing) * -1)"]]], [".-right-1\\.5", null, 4, [["right", "calc(var(--spacing) * -1.5)"]]], [".right-0", null, 4, [["right", "0"]]], [".right-1", null, 4, [["right", "var(--spacing)"]]], [".right-3", null, 4, [["right", "calc(var(--spacing) * 3)"]]], [".right-4", null, 4, [["right", "calc(var(--spacing) * 4)"]]], [".right-\\[0\\.8rem\\]", null, 4, [["right", ".8rem"]]], [".right-\\[0\\.25rem\\]", null, 4, [["right", ".25rem"]]], [".right-\\[1\\.6rem\\]", null, 4, [["right", "1.6rem"]]], [".right-\\[3px\\]", null, 4, [["right", "3px"]]], [".right-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-right\\)\\)\\]", null, 4, [["right", "max(.75rem, env(safe-area-inset-right))"]]], [".right-full", null, 4, [["right", "100%"]]], [".-bottom-\\[4px\\]", null, 4, [["bottom", "-4px"]]], [".bottom-0", null, 4, [["bottom", "0"]]], [".bottom-2", null, 4, [["bottom", "calc(var(--spacing) * 2)"]]], [".bottom-3", null, 4, [["bottom", "calc(var(--spacing) * 3)"]]], [".bottom-\\[0\\.8rem\\]", null, 4, [["bottom", ".8rem"]]], [".bottom-full", null, 4, [["bottom", "100%"]]], [".-left-8", null, 4, [["left", "calc(var(--spacing) * -8)"]]], [".-left-\\[2px\\]", null, 4, [["left", "-2px"]]], [".-left-\\[3px\\]", null, 4, [["left", "-3px"]]], [".-left-px", null, 4, [["left", "-1px"]]], [".left-0", null, 4, [["left", "0"]]], [".left-2", null, 4, [["left", "calc(var(--spacing) * 2)"]]], [".left-\\[0\\.1rem\\]", null, 4, [["left", ".1rem"]]], [".left-\\[3px\\]", null, 4, [["left", "3px"]]], [".left-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["left", "max(.75rem, env(safe-area-inset-left))"]]], [".left-full", null, 4, [["left", "100%"]]], [".left-px", null, 4, [["left", "1px"]]], [".isolate", null, 4, [["isolation", "isolate"]]], [".z-4", null, 4, [["z-index", "4"]]], [".z-5", null, 4, [["z-index", "5"]]], [".z-10", null, 4, [["z-index", "10"]]], [".z-20", null, 4, [["z-index", "20"]]], [".z-30", null, 4, [["z-index", "30"]]], [".z-40", null, 4, [["z-index", "40"]]], [".z-50", null, 4, [["z-index", "50"]]], [".z-\\[2\\]", null, 4, [["z-index", "2"]]], [".z-\\[3\\]", null, 4, [["z-index", "3"]]], [".z-\\[5\\]", null, 4, [["z-index", "5"]]], [".z-\\[1000\\]", null, 4, [["z-index", "1000"]]], [".z-\\[2000\\]", null, 4, [["z-index", "2000"]]], [".z-\\[2100\\]", null, 4, [["z-index", "2100"]]], [".z-\\[2200\\]", null, 4, [["z-index", "2200"]]], [".z-\\[3000\\]", null, 4, [["z-index", "3000"]]], [".z-\\[3100\\]", null, 4, [["z-index", "3100"]]], [".z-\\[4000\\]", null, 4, [["z-index", "4000"]]], [".z-\\[9998\\]", null, 4, [["z-index", "9998"]]], [".z-\\[9999\\]", null, 4, [["z-index", "9999"]]], [".z-\\[10000\\]", null, 4, [["z-index", "10000"]]], [".z-\\[10001\\]", null, 4, [["z-index", "10001"]]], [".z-auto", null, 4, [["z-index", "auto"]]], [".order-last", null, 4, [["order", "9999"]]], [".col-\\[1\\/-1\\]", null, 4, [["grid-column", "1 / -1"]]], [".container", null, 4, [["width", "100%"]]], [".container", ["(min-width: 40rem)"], 4, [["max-width", "40rem"]]], [".container", ["(min-width: 48rem)"], 4, [["max-width", "48rem"]]], [".container", ["(min-width: 64rem)"], 4, [["max-width", "64rem"]]], [".container", ["(min-width: 80rem)"], 4, [["max-width", "80rem"]]], [".container", ["(min-width: 96rem)"], 4, [["max-width", "96rem"]]], [".m-0", null, 4, [["margin", "0"]]], [".m-2", null, 4, [["margin", "calc(var(--spacing) * 2)"]]], [".m-auto", null, 4, [["margin", "auto"]]], [".mx-0", null, 4, [["margin-inline", "0"]]], [".mx-0\\.5", null, 4, [["margin-inline", "calc(var(--spacing) * .5)"]]], [".mx-2", null, 4, [["margin-inline", "calc(var(--spacing) * 2)"]]], [".mx-3", null, 4, [["margin-inline", "calc(var(--spacing) * 3)"]]], [".mx-\\[0\\.3rem\\]", null, 4, [["margin-inline", ".3rem"]]], [".mx-\\[0\\.5rem\\]", null, 4, [["margin-inline", ".5rem"]]], [".mx-\\[0\\.7rem\\]", null, 4, [["margin-inline", ".7rem"]]], [".mx-\\[0\\.65rem\\]", null, 4, [["margin-inline", ".65rem"]]], [".mx-\\[3px\\]", null, 4, [["margin-inline", "3px"]]], [".mx-\\[11px\\]", null, 4, [["margin-inline", "11px"]]], [".mx-auto", null, 4, [["margin-inline", "auto"]]], [".my-0\\.5", null, 4, [["margin-block", "calc(var(--spacing) * .5)"]]], [".my-1", null, 4, [["margin-block", "var(--spacing)"]]], [".my-2", null, 4, [["margin-block", "calc(var(--spacing) * 2)"]]], [".my-\\[0\\.2rem\\]", null, 4, [["margin-block", ".2rem"]]], [".my-\\[0\\.3rem\\]", null, 4, [["margin-block", ".3rem"]]], [".my-\\[0\\.6rem\\]", null, 4, [["margin-block", ".6rem"]]], [".my-\\[0\\.28rem\\]", null, 4, [["margin-block", ".28rem"]]], [".my-\\[0\\.45rem\\]", null, 4, [["margin-block", ".45rem"]]], [".my-\\[0\\.55rem\\]", null, 4, [["margin-block", ".55rem"]]], [".my-\\[3px\\]", null, 4, [["margin-block", "3px"]]], [".-mt-\\[2px\\]", null, 4, [["margin-top", "-2px"]]], [".mt-0", null, 4, [["margin-top", "0"]]], [".mt-0\\.5", null, 4, [["margin-top", "calc(var(--spacing) * .5)"]]], [".mt-1", null, 4, [["margin-top", "var(--spacing)"]]], [".mt-1\\.5", null, 4, [["margin-top", "calc(var(--spacing) * 1.5)"]]], [".mt-2", null, 4, [["margin-top", "calc(var(--spacing) * 2)"]]], [".mt-3", null, 4, [["margin-top", "calc(var(--spacing) * 3)"]]], [".mt-4", null, 4, [["margin-top", "calc(var(--spacing) * 4)"]]], [".mt-\\[0\\.1rem\\]", null, 4, [["margin-top", ".1rem"]]], [".mt-\\[0\\.2rem\\]", null, 4, [["margin-top", ".2rem"]]], [".mt-\\[0\\.3rem\\]", null, 4, [["margin-top", ".3rem"]]], [".mt-\\[0\\.4rem\\]", null, 4, [["margin-top", ".4rem"]]], [".mt-\\[0\\.15rem\\]", null, 4, [["margin-top", ".15rem"]]], [".mt-\\[0\\.35rem\\]", null, 4, [["margin-top", ".35rem"]]], [".-mr-1", null, 4, [["margin-right", "calc(var(--spacing) * -1)"]]], [".mr-1", null, 4, [["margin-right", "var(--spacing)"]]], [".mr-1\\.5", null, 4, [["margin-right", "calc(var(--spacing) * 1.5)"]]], [".mr-\\[0\\.3rem\\]", null, 4, [["margin-right", ".3rem"]]], [".mr-\\[0\\.7rem\\]", null, 4, [["margin-right", ".7rem"]]], [".mr-auto", null, 4, [["margin-right", "auto"]]], [".mb-0", null, 4, [["margin-bottom", "0"]]], [".mb-0\\.5", null, 4, [["margin-bottom", "calc(var(--spacing) * .5)"]]], [".mb-1", null, 4, [["margin-bottom", "var(--spacing)"]]], [".mb-1\\.5", null, 4, [["margin-bottom", "calc(var(--spacing) * 1.5)"]]], [".mb-2", null, 4, [["margin-bottom", "calc(var(--spacing) * 2)"]]], [".mb-3", null, 4, [["margin-bottom", "calc(var(--spacing) * 3)"]]], [".mb-4", null, 4, [["margin-bottom", "calc(var(--spacing) * 4)"]]], [".mb-8", null, 4, [["margin-bottom", "calc(var(--spacing) * 8)"]]], [".mb-\\[0\\.2rem\\]", null, 4, [["margin-bottom", ".2rem"]]], [".mb-\\[0\\.3rem\\]", null, 4, [["margin-bottom", ".3rem"]]], [".mb-\\[0\\.4rem\\]", null, 4, [["margin-bottom", ".4rem"]]], [".mb-\\[0\\.6rem\\]", null, 4, [["margin-bottom", ".6rem"]]], [".mb-\\[0\\.7rem\\]", null, 4, [["margin-bottom", ".7rem"]]], [".mb-\\[0\\.9rem\\]", null, 4, [["margin-bottom", ".9rem"]]], [".mb-\\[0\\.15rem\\]", null, 4, [["margin-bottom", ".15rem"]]], [".mb-\\[0\\.35rem\\]", null, 4, [["margin-bottom", ".35rem"]]], [".mb-\\[0\\.45rem\\]", null, 4, [["margin-bottom", ".45rem"]]], [".mb-\\[0\\.55rem\\]", null, 4, [["margin-bottom", ".55rem"]]], [".mb-\\[1\\.1rem\\]", null, 4, [["margin-bottom", "1.1rem"]]], [".-ml-0\\.5", null, 4, [["margin-left", "calc(var(--spacing) * -.5)"]]], [".-ml-1", null, 4, [["margin-left", "calc(var(--spacing) * -1)"]]], [".-ml-2", null, 4, [["margin-left", "calc(var(--spacing) * -2)"]]], [".ml-1", null, 4, [["margin-left", "var(--spacing)"]]], [".ml-2", null, 4, [["margin-left", "calc(var(--spacing) * 2)"]]], [".ml-4", null, 4, [["margin-left", "calc(var(--spacing) * 4)"]]], [".ml-\\[0\\.3rem\\]", null, 4, [["margin-left", ".3rem"]]], [".ml-\\[0\\.4rem\\]", null, 4, [["margin-left", ".4rem"]]], [".ml-\\[0\\.5rem\\]", null, 4, [["margin-left", ".5rem"]]], [".ml-\\[0\\.9rem\\]", null, 4, [["margin-left", ".9rem"]]], [".ml-\\[0\\.35rem\\]", null, 4, [["margin-left", ".35rem"]]], [".ml-\\[0\\.55rem\\]", null, 4, [["margin-left", ".55rem"]]], [".ml-\\[1\\.45rem\\]", null, 4, [["margin-left", "1.45rem"]]], [".ml-\\[1\\.375rem\\]", null, 4, [["margin-left", "1.375rem"]]], [".ml-\\[2\\.025rem\\]", null, 4, [["margin-left", "2.025rem"]]], [".ml-\\[2\\.375rem\\]", null, 4, [["margin-left", "2.375rem"]]], [".ml-\\[6\\.1rem\\]", null, 4, [["margin-left", "6.1rem"]]], [".ml-auto", null, 4, [["margin-left", "auto"]]], [".box-border", null, 4, [["box-sizing", "border-box"]]], [".\\!hidden", null, 4, [["display", "none", 1]]], [".\\[display\\:-webkit-box\\]", null, 4, [["display", "-webkit-box"]]], [".\\[display\\:var\\(--pane-grip\\,flex\\)\\]", null, 4, [["display", "var(--pane-grip, flex)"]]], [".block", null, 4, [["display", "block"]]], [".contents", null, 4, [["display", "contents"]]], [".flex", null, 4, [["display", "flex"]]], [".grid", null, 4, [["display", "grid"]]], [".hidden", null, 4, [["display", "none"]]], [".inline", null, 4, [["display", "inline"]]], [".inline-block", null, 4, [["display", "inline-block"]]], [".inline-flex", null, 4, [["display", "inline-flex"]]], [".table", null, 4, [["display", "table"]]], [".size-1", null, 4, [["width", "var(--spacing)"], ["height", "var(--spacing)"]]], [".size-1\\.5", null, 4, [["width", "calc(var(--spacing) * 1.5)"], ["height", "calc(var(--spacing) * 1.5)"]]], [".size-2", null, 4, [["width", "calc(var(--spacing) * 2)"], ["height", "calc(var(--spacing) * 2)"]]], [".size-3", null, 4, [["width", "calc(var(--spacing) * 3)"], ["height", "calc(var(--spacing) * 3)"]]], [".size-5", null, 4, [["width", "calc(var(--spacing) * 5)"], ["height", "calc(var(--spacing) * 5)"]]], [".size-6", null, 4, [["width", "calc(var(--spacing) * 6)"], ["height", "calc(var(--spacing) * 6)"]]], [".size-7", null, 4, [["width", "calc(var(--spacing) * 7)"], ["height", "calc(var(--spacing) * 7)"]]], [".size-8", null, 4, [["width", "calc(var(--spacing) * 8)"], ["height", "calc(var(--spacing) * 8)"]]], [".size-11", null, 4, [["width", "calc(var(--spacing) * 11)"], ["height", "calc(var(--spacing) * 11)"]]], [".size-14", null, 4, [["width", "calc(var(--spacing) * 14)"], ["height", "calc(var(--spacing) * 14)"]]], [".size-20", null, 4, [["width", "calc(var(--spacing) * 20)"], ["height", "calc(var(--spacing) * 20)"]]], [".size-\\[0\\.6rem\\]", null, 4, [["width", ".6rem"], ["height", ".6rem"]]], [".size-\\[1\\.2rem\\]", null, 4, [["width", "1.2rem"], ["height", "1.2rem"]]], [".size-\\[5px\\]", null, 4, [["width", "5px"], ["height", "5px"]]], [".size-\\[14px\\]", null, 4, [["width", "14px"], ["height", "14px"]]], [".size-\\[calc\\(14px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["width", "calc(14px * var(--zoom, 1))"], ["height", "calc(14px * var(--zoom, 1))"]]], [".size-full", null, 4, [["width", "100%"], ["height", "100%"]]], [".h-1", null, 4, [["height", "var(--spacing)"]]], [".h-1\\.5", null, 4, [["height", "calc(var(--spacing) * 1.5)"]]], [".h-2", null, 4, [["height", "calc(var(--spacing) * 2)"]]], [".h-3", null, 4, [["height", "calc(var(--spacing) * 3)"]]], [".h-4", null, 4, [["height", "calc(var(--spacing) * 4)"]]], [".h-5", null, 4, [["height", "calc(var(--spacing) * 5)"]]], [".h-6", null, 4, [["height", "calc(var(--spacing) * 6)"]]], [".h-7", null, 4, [["height", "calc(var(--spacing) * 7)"]]], [".h-8", null, 4, [["height", "calc(var(--spacing) * 8)"]]], [".h-9", null, 4, [["height", "calc(var(--spacing) * 9)"]]], [".h-11", null, 4, [["height", "calc(var(--spacing) * 11)"]]], [".h-12", null, 4, [["height", "calc(var(--spacing) * 12)"]]], [".h-20", null, 4, [["height", "calc(var(--spacing) * 20)"]]], [".h-44", null, 4, [["height", "calc(var(--spacing) * 44)"]]], [".h-\\[1\\.1rem\\]", null, 4, [["height", "1.1rem"]]], [".h-\\[1\\.3rem\\]", null, 4, [["height", "1.3rem"]]], [".h-\\[1\\.4rem\\]", null, 4, [["height", "1.4rem"]]], [".h-\\[1\\.25rem\\]", null, 4, [["height", "1.25rem"]]], [".h-\\[2px\\]", null, 4, [["height", "2px"]]], [".h-\\[5px\\]", null, 4, [["height", "5px"]]], [".h-\\[14px\\]", null, 4, [["height", "14px"]]], [".h-\\[18px\\]", null, 4, [["height", "18px"]]], [".h-\\[26px\\]", null, 4, [["height", "26px"]]], [".h-\\[29px\\]", null, 4, [["height", "29px"]]], [".h-\\[43px\\]", null, 4, [["height", "43px"]]], [".h-\\[calc\\(100\\%-max\\(0\\.5rem\\,env\\(safe-area-inset-top\\)\\)\\)\\]", null, 4, [["height", "calc(100% - max(.5rem, env(safe-area-inset-top)))"]]], [".h-full", null, 4, [["height", "100%"]]], [".h-px", null, 4, [["height", "1px"]]], [".max-h-24", null, 4, [["max-height", "calc(var(--spacing) * 24)"]]], [".max-h-40", null, 4, [["max-height", "calc(var(--spacing) * 40)"]]], [".max-h-48", null, 4, [["max-height", "calc(var(--spacing) * 48)"]]], [".max-h-56", null, 4, [["max-height", "calc(var(--spacing) * 56)"]]], [".max-h-72", null, 4, [["max-height", "calc(var(--spacing) * 72)"]]], [".max-h-\\[8rem\\]", null, 4, [["max-height", "8rem"]]], [".max-h-\\[13rem\\]", null, 4, [["max-height", "13rem"]]], [".max-h-\\[16rem\\]", null, 4, [["max-height", "16rem"]]], [".max-h-\\[30\\%\\]", null, 4, [["max-height", "30%"]]], [".max-h-\\[30vh\\]", null, 4, [["max-height", "30vh"]]], [".max-h-\\[35vh\\]", null, 4, [["max-height", "35vh"]]], [".max-h-\\[40\\%\\]", null, 4, [["max-height", "40%"]]], [".max-h-\\[40vh\\]", null, 4, [["max-height", "40vh"]]], [".max-h-\\[50dvh\\]", null, 4, [["max-height", "50dvh"]]], [".max-h-\\[50vh\\]", null, 4, [["max-height", "50vh"]]], [".max-h-\\[60\\%\\]", null, 4, [["max-height", "60%"]]], [".max-h-\\[70\\%\\]", null, 4, [["max-height", "70%"]]], [".max-h-\\[85vh\\]", null, 4, [["max-height", "85vh"]]], [".max-h-\\[90\\%\\]", null, 4, [["max-height", "90%"]]], [".max-h-\\[190px\\]", null, 4, [["max-height", "190px"]]], [".max-h-\\[240px\\]", null, 4, [["max-height", "240px"]]], [".max-h-\\[260px\\]", null, 4, [["max-height", "260px"]]], [".max-h-\\[calc\\(85vh-4rem\\)\\]", null, 4, [["max-height", "calc(85vh - 4rem)"]]], [".max-h-\\[calc\\(100dvh_-_2rem\\)\\]", null, 4, [["max-height", "calc(100dvh - 2rem)"]]], [".max-h-\\[calc\\(100dvh_-_4rem\\)\\]", null, 4, [["max-height", "calc(100dvh - 4rem)"]]], [".max-h-\\[min\\(420px\\,calc\\(100dvh_-_16vh_-_2rem\\)\\)\\]", null, 4, [["max-height", "min(420px, 100dvh - 16vh - 2rem)"]]], [".max-h-\\[min\\(480px\\,calc\\(100dvh_-_16vh_-_2rem\\)\\)\\]", null, 4, [["max-height", "min(480px, 100dvh - 16vh - 2rem)"]]], [".max-h-full", null, 4, [["max-height", "100%"]]], [".min-h-0", null, 4, [["min-height", "0"]]], [".min-h-6", null, 4, [["min-height", "calc(var(--spacing) * 6)"]]], [".min-h-7", null, 4, [["min-height", "calc(var(--spacing) * 7)"]]], [".min-h-8", null, 4, [["min-height", "calc(var(--spacing) * 8)"]]], [".min-h-9", null, 4, [["min-height", "calc(var(--spacing) * 9)"]]], [".min-h-10", null, 4, [["min-height", "calc(var(--spacing) * 10)"]]], [".min-h-11", null, 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".min-h-12", null, 4, [["min-height", "calc(var(--spacing) * 12)"]]], [".min-h-20", null, 4, [["min-height", "calc(var(--spacing) * 20)"]]], [".min-h-40", null, 4, [["min-height", "calc(var(--spacing) * 40)"]]], [".min-h-\\[1\\.5em\\]", null, 4, [["min-height", "1.5em"]]], [".min-h-\\[1\\.7rem\\]", null, 4, [["min-height", "1.7rem"]]], [".min-h-\\[1\\.8rem\\]", null, 4, [["min-height", "1.8rem"]]], [".min-h-\\[2\\.5rem\\]", null, 4, [["min-height", "2.5rem"]]], [".min-h-\\[3\\.2rem\\]", null, 4, [["min-height", "3.2rem"]]], [".min-h-\\[3\\.25rem\\]", null, 4, [["min-height", "3.25rem"]]], [".min-h-\\[6rem\\]", null, 4, [["min-height", "6rem"]]], [".min-h-\\[8rem\\]", null, 4, [["min-height", "8rem"]]], [".min-h-\\[10rem\\]", null, 4, [["min-height", "10rem"]]], [".min-h-\\[12rem\\]", null, 4, [["min-height", "12rem"]]], [".min-h-\\[13rem\\]", null, 4, [["min-height", "13rem"]]], [".min-h-\\[32px\\]", null, 4, [["min-height", "32px"]]], [".min-h-\\[44px\\]", null, 4, [["min-height", "44px"]]], [".min-h-\\[60px\\]", null, 4, [["min-height", "60px"]]], [".min-h-\\[100dvh\\]", null, 4, [["min-height", "100dvh"]]], [".min-h-\\[calc\\(22px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["min-height", "calc(22px * var(--zoom, 1))"]]], [".min-h-full", null, 4, [["min-height", "100%"]]], [".w-2", null, 4, [["width", "calc(var(--spacing) * 2)"]]], [".w-2\\.5", null, 4, [["width", "calc(var(--spacing) * 2.5)"]]], [".w-3", null, 4, [["width", "calc(var(--spacing) * 3)"]]], [".w-3\\.5", null, 4, [["width", "calc(var(--spacing) * 3.5)"]]], [".w-4", null, 4, [["width", "calc(var(--spacing) * 4)"]]], [".w-5", null, 4, [["width", "calc(var(--spacing) * 5)"]]], [".w-7", null, 4, [["width", "calc(var(--spacing) * 7)"]]], [".w-8", null, 4, [["width", "calc(var(--spacing) * 8)"]]], [".w-9", null, 4, [["width", "calc(var(--spacing) * 9)"]]], [".w-10", null, 4, [["width", "calc(var(--spacing) * 10)"]]], [".w-11", null, 4, [["width", "calc(var(--spacing) * 11)"]]], [".w-20", null, 4, [["width", "calc(var(--spacing) * 20)"]]], [".w-40", null, 4, [["width", "calc(var(--spacing) * 40)"]]], [".w-44", null, 4, [["width", "calc(var(--spacing) * 44)"]]], [".w-60", null, 4, [["width", "calc(var(--spacing) * 60)"]]], [".w-\\[0\\.7rem\\]", null, 4, [["width", ".7rem"]]], [".w-\\[0\\.9rem\\]", null, 4, [["width", ".9rem"]]], [".w-\\[1\\.1rem\\]", null, 4, [["width", "1.1rem"]]], [".w-\\[1\\.4rem\\]", null, 4, [["width", "1.4rem"]]], [".w-\\[1\\.5rem\\]", null, 4, [["width", "1.5rem"]]], [".w-\\[1\\.6rem\\]", null, 4, [["width", "1.6rem"]]], [".w-\\[1\\.25rem\\]", null, 4, [["width", "1.25rem"]]], [".w-\\[2\\.4rem\\]", null, 4, [["width", "2.4rem"]]], [".w-\\[2\\.25rem\\]", null, 4, [["width", "2.25rem"]]], [".w-\\[6rem\\]", null, 4, [["width", "6rem"]]], [".w-\\[11rem\\]", null, 4, [["width", "11rem"]]], [".w-\\[13px\\]", null, 4, [["width", "13px"]]], [".w-\\[15rem\\]", null, 4, [["width", "15rem"]]], [".w-\\[16rem\\]", null, 4, [["width", "16rem"]]], [".w-\\[18px\\]", null, 4, [["width", "18px"]]], [".w-\\[100cqi\\]", null, 4, [["width", "100cqi"]]], [".w-\\[300px\\]", null, 4, [["width", "300px"]]], [".w-\\[calc\\(\\(100\\%-0\\.875rem\\)\\/8\\)\\]", null, 4, [["width", "calc(12.5% - .109375rem)"]]], [".w-\\[calc\\(100\\%_-_0\\.6rem\\)\\]", null, 4, [["width", "calc(100% - .6rem)"]]], [".w-\\[calc\\(100\\%_-_1rem\\)\\]", null, 4, [["width", "calc(100% - 1rem)"]]], [".w-\\[min\\(22rem\\,calc\\(100vw-3rem\\)\\)\\]", null, 4, [["width", "min(22rem, 100vw - 3rem)"]]], [".w-\\[min\\(26rem\\,80vw\\)\\]", null, 4, [["width", "min(26rem, 80vw)"]]], [".w-\\[min\\(26rem\\,100\\%\\)\\]", null, 4, [["width", "min(26rem, 100%)"]]], [".w-\\[min\\(28rem\\,calc\\(100vw-2\\.5rem\\)\\)\\]", null, 4, [["width", "min(28rem, 100vw - 2.5rem)"]]], [".w-\\[min\\(30rem\\,92vw\\)\\]", null, 4, [["width", "min(30rem, 92vw)"]]], [".w-\\[min\\(32rem\\,100\\%\\)\\]", null, 4, [["width", "min(32rem, 100%)"]]], [".w-\\[min\\(340px\\,calc\\(100vw-16px\\)\\)\\]", null, 4, [["width", "min(340px, 100vw - 16px)"]]], [".w-\\[min\\(360px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(360px, 100vw - 2rem)"]]], [".w-\\[min\\(420px\\,calc\\(100vw_-_16px\\)\\)\\]", null, 4, [["width", "min(420px, 100vw - 16px)"]]], [".w-\\[min\\(480px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(480px, 100vw - 2rem)"]]], [".w-\\[min\\(560px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(560px, 100vw - 2rem)"]]], [".w-\\[var\\(--sidebar-width\\,240px\\)\\]", null, 4, [["width", "var(--sidebar-width, 240px)"]]], [".w-\\[var\\(--tools-width\\)\\]", null, 4, [["width", "var(--tools-width)"]]], [".w-auto", null, 4, [["width", "auto"]]], [".w-full", null, 4, [["width", "100%"]]], [".w-px", null, 4, [["width", "1px"]]], [".max-w-24", null, 4, [["max-width", "calc(var(--spacing) * 24)"]]], [".max-w-32", null, 4, [["max-width", "calc(var(--spacing) * 32)"]]], [".max-w-\\[9rem\\]", null, 4, [["max-width", "9rem"]]], [".max-w-\\[10rem\\]", null, 4, [["max-width", "10rem"]]], [".max-w-\\[11rem\\]", null, 4, [["max-width", "11rem"]]], [".max-w-\\[12rem\\]", null, 4, [["max-width", "12rem"]]], [".max-w-\\[14rem\\]", null, 4, [["max-width", "14rem"]]], [".max-w-\\[16rem\\]", null, 4, [["max-width", "16rem"]]], [".max-w-\\[18rem\\]", null, 4, [["max-width", "18rem"]]], [".max-w-\\[24rem\\]", null, 4, [["max-width", "24rem"]]], [".max-w-\\[25\\%\\]", null, 4, [["max-width", "25%"]]], [".max-w-\\[26rem\\]", null, 4, [["max-width", "26rem"]]], [".max-w-\\[28rem\\]", null, 4, [["max-width", "28rem"]]], [".max-w-\\[35\\%\\]", null, 4, [["max-width", "35%"]]], [".max-w-\\[38\\%\\]", null, 4, [["max-width", "38%"]]], [".max-w-\\[40\\%\\]", null, 4, [["max-width", "40%"]]], [".max-w-\\[45\\%\\]", null, 4, [["max-width", "45%"]]], [".max-w-\\[46rem\\]", null, 4, [["max-width", "46rem"]]], [".max-w-\\[50\\%\\]", null, 4, [["max-width", "50%"]]], [".max-w-\\[55\\%\\]", null, 4, [["max-width", "55%"]]], [".max-w-\\[56rem\\]", null, 4, [["max-width", "56rem"]]], [".max-w-\\[85\\%\\]", null, 4, [["max-width", "85%"]]], [".max-w-\\[140px\\]", null, 4, [["max-width", "140px"]]], [".max-w-\\[320px\\]", null, 4, [["max-width", "320px"]]], [".max-w-\\[min\\(22rem\\,calc\\(100\\%-1\\.5rem\\)\\)\\]", null, 4, [["max-width", "min(22rem, 100% - 1.5rem)"]]], [".max-w-\\[min\\(30rem\\,calc\\(100\\%-1\\.6rem\\)\\)\\]", null, 4, [["max-width", "min(30rem, 100% - 1.6rem)"]]], [".max-w-\\[min\\(34rem\\,calc\\(100\\%-1\\.5rem\\)\\)\\]", null, 4, [["max-width", "min(34rem, 100% - 1.5rem)"]]], [".max-w-\\[min\\(42rem\\,calc\\(100cqi-6\\.9rem\\)\\)\\]", null, 4, [["max-width", "min(42rem, 100cqi - 6.9rem)"]]], [".max-w-\\[min\\(320px\\,calc\\(100vw_-_24px\\)\\)\\]", null, 4, [["max-width", "min(320px, 100vw - 24px)"]]], [".max-w-full", null, 4, [["max-width", "100%"]]], [".max-w-none", null, 4, [["max-width", "none"]]], [".min-w-0", null, 4, [["min-width", "0"]]], [".min-w-6", null, 4, [["min-width", "calc(var(--spacing) * 6)"]]], [".min-w-8", null, 4, [["min-width", "calc(var(--spacing) * 8)"]]], [".min-w-11", null, 4, [["min-width", "calc(var(--spacing) * 11)"]]], [".min-w-12", null, 4, [["min-width", "calc(var(--spacing) * 12)"]]], [".min-w-24", null, 4, [["min-width", "calc(var(--spacing) * 24)"]]], [".min-w-36", null, 4, [["min-width", "calc(var(--spacing) * 36)"]]], [".min-w-\\[1\\.25rem\\]", null, 4, [["min-width", "1.25rem"]]], [".min-w-\\[3\\.5rem\\]", null, 4, [["min-width", "3.5rem"]]], [".min-w-\\[4\\.5rem\\]", null, 4, [["min-width", "4.5rem"]]], [".min-w-\\[4\\.75rem\\]", null, 4, [["min-width", "4.75rem"]]], [".min-w-\\[5\\.5rem\\]", null, 4, [["min-width", "5.5rem"]]], [".min-w-\\[7rem\\]", null, 4, [["min-width", "7rem"]]], [".min-w-\\[8rem\\]", null, 4, [["min-width", "8rem"]]], [".min-w-\\[9rem\\]", null, 4, [["min-width", "9rem"]]], [".min-w-\\[14px\\]", null, 4, [["min-width", "14px"]]], [".min-w-\\[200px\\]", null, 4, [["min-width", "200px"]]], [".min-w-max", null, 4, [["min-width", "max-content"]]], [".flex-1", null, 4, [["flex", "1"]]], [".flex-\\[0_0_5rem\\]", null, 4, [["flex", "0 0 5rem"]]], [".flex-\\[0_0_8px\\]", null, 4, [["flex", "0 0 8px"]]], [".flex-\\[0_1_40\\%\\]", null, 4, [["flex", "0 40%"]]], [".flex-\\[1_1_9rem\\]", null, 4, [["flex", "9rem"]]], [".flex-\\[1_1_100\\%\\]", null, 4, [["flex", "100%"]]], [".flex-\\[2\\]", null, 4, [["flex", "2"]]], [".flex-initial", null, 4, [["flex", "0 auto"]]], [".flex-none", null, 4, [["flex", "none"]]], [".shrink", null, 4, [["flex-shrink", "1"]]], [".shrink-0", null, 4, [["flex-shrink", "0"]]], [".shrink-\\[0\\.001\\]", null, 4, [["flex-shrink", ".001"]]], [".shrink-\\[2\\]", null, 4, [["flex-shrink", "2"]]], [".grow", null, 4, [["flex-grow", "1"]]], [".basis-0", null, 4, [["flex-basis", "0"]]], [".basis-\\[14rem\\]", null, 4, [["flex-basis", "14rem"]]], [".-translate-y-1\\/2", null, 4, [["--tw-translate-y", "calc(calc(1 / 2 * 100%) * -1)"], ["translate", "var(--tw-translate-x) var(--tw-translate-y)"]]], [".\\[transform\\:translateY\\(-50\\%\\)\\]", null, 4, [["transform", "translateY(-50%)"]]], [".transform", null, 4, [["transform", "var(--tw-rotate-x, ) var(--tw-rotate-y, ) var(--tw-rotate-z, ) var(--tw-skew-x, ) var(--tw-skew-y, )"]]], [".animate-drop-zone", null, 4, [["animation", "var(--animate-drop-zone)"]]], [".animate-host-pulse", null, 4, [["animation", "var(--animate-host-pulse)"]]], [".animate-pulse", null, 4, [["animation", "var(--animate-pulse)"]]], [".animate-toast-in", null, 4, [["animation", "var(--animate-toast-in)"]]], [".cursor-col-resize", null, 4, [["cursor", "col-resize"]]], [".cursor-crosshair", null, 4, [["cursor", "crosshair"]]], [".cursor-default", null, 4, [["cursor", "default"]]], [".cursor-grab", null, 4, [["cursor", "grab"]]], [".cursor-grabbing", null, 4, [["cursor", "grabbing"]]], [".cursor-pointer", null, 4, [["cursor", "pointer"]]], [".cursor-row-resize", null, 4, [["cursor", "row-resize"]]], [".touch-none", null, 4, [["touch-action", "none"]]], [".resize", null, 4, [["resize", "both"]]], [".resize-none", null, 4, [["resize", "none"]]], [".resize-y", null, 4, [["resize", "vertical"]]], [".\\[scrollbar-width\\:none\\]", null, 4, [["scrollbar-width", "none"]]], [".list-decimal", null, 4, [["list-style-type", "decimal"]]], [".list-disc", null, 4, [["list-style-type", "disc"]]], [".list-none", null, 4, [["list-style-type", "none"]]], [".appearance-none", null, 4, [["appearance", "none"]]], [".grid-cols-8", null, 4, [["grid-template-columns", "repeat(8, minmax(0, 1fr))"]]], [".grid-cols-\\[1fr_auto_1fr\\]", null, 4, [["grid-template-columns", "1fr auto 1fr"]]], [".grid-cols-\\[2\\.5rem_2\\.5rem_0\\.9rem_minmax\\(0\\,1fr\\)\\]", null, 4, [["grid-template-columns", "2.5rem 2.5rem .9rem minmax(0, 1fr)"]]], [".grid-cols-\\[auto_minmax\\(0\\,1fr\\)\\]", null, 4, [["grid-template-columns", "auto minmax(0, 1fr)"]]], [".grid-cols-\\[minmax\\(4rem\\,10rem\\)_1fr_auto\\]", null, 4, [["grid-template-columns", "minmax(4rem, 10rem) 1fr auto"]]], [".grid-cols-\\[repeat\\(2\\,minmax\\(0\\,1fr\\)\\)\\]", null, 4, [["grid-template-columns", "repeat(2, minmax(0, 1fr))"]]], [".grid-cols-\\[repeat\\(auto-fit\\,minmax\\(8rem\\,1fr\\)\\)\\]", null, 4, [["grid-template-columns", "repeat(auto-fit, minmax(8rem, 1fr))"]]], [".flex-col", null, 4, [["flex-direction", "column"]]], [".flex-row", null, 4, [["flex-direction", "row"]]], [".flex-wrap", null, 4, [["flex-wrap", "wrap"]]], [".place-items-center", null, 4, [["place-items", "center"]]], [".content-center", null, 4, [["align-content", "center"]]], [".items-baseline", null, 4, [["align-items", "baseline"]]], [".items-center", null, 4, [["align-items", "center"]]], [".items-end", null, 4, [["align-items", "flex-end"]]], [".items-start", null, 4, [["align-items", "flex-start"]]], [".items-stretch", null, 4, [["align-items", "stretch"]]], [".justify-between", null, 4, [["justify-content", "space-between"]]], [".justify-center", null, 4, [["justify-content", "center"]]], [".justify-end", null, 4, [["justify-content", "flex-end"]]], [".justify-start", null, 4, [["justify-content", "flex-start"]]], [".justify-items-center", null, 4, [["justify-items", "center"]]], [".justify-items-start", null, 4, [["justify-items", "start"]]], [".gap-0", null, 4, [["gap", "0"]]], [".gap-0\\.5", null, 4, [["gap", "calc(var(--spacing) * .5)"]]], [".gap-1", null, 4, [["gap", "var(--spacing)"]]], [".gap-1\\.5", null, 4, [["gap", "calc(var(--spacing) * 1.5)"]]], [".gap-2", null, 4, [["gap", "calc(var(--spacing) * 2)"]]], [".gap-3", null, 4, [["gap", "calc(var(--spacing) * 3)"]]], [".gap-4", null, 4, [["gap", "calc(var(--spacing) * 4)"]]], [".gap-6", null, 4, [["gap", "calc(var(--spacing) * 6)"]]], [".gap-\\[0\\.1rem\\]", null, 4, [["gap", ".1rem"]]], [".gap-\\[0\\.2rem\\]", null, 4, [["gap", ".2rem"]]], [".gap-\\[0\\.3rem\\]", null, 4, [["gap", ".3rem"]]], [".gap-\\[0\\.4rem\\]", null, 4, [["gap", ".4rem"]]], [".gap-\\[0\\.05rem\\]", null, 4, [["gap", ".05rem"]]], [".gap-\\[0\\.6rem\\]", null, 4, [["gap", ".6rem"]]], [".gap-\\[0\\.8rem\\]", null, 4, [["gap", ".8rem"]]], [".gap-\\[0\\.15rem\\]", null, 4, [["gap", ".15rem"]]], [".gap-\\[0\\.16rem\\]", null, 4, [["gap", ".16rem"]]], [".gap-\\[0\\.32rem\\]", null, 4, [["gap", ".32rem"]]], [".gap-\\[0\\.35rem\\]", null, 4, [["gap", ".35rem"]]], [".gap-\\[0\\.45rem\\]", null, 4, [["gap", ".45rem"]]], [".gap-\\[0\\.55rem\\]", null, 4, [["gap", ".55rem"]]], [".gap-\\[0\\.65rem\\]", null, 4, [["gap", ".65rem"]]], [".gap-\\[0\\.85rem\\]", null, 4, [["gap", ".85rem"]]], [".gap-\\[2px\\]", null, 4, [["gap", "2px"]]], [".gap-\\[3px\\]", null, 4, [["gap", "3px"]]], [".gap-\\[7px\\]", null, 4, [["gap", "7px"]]], [".gap-\\[13px\\]", null, 4, [["gap", "13px"]]], [":where(.space-y-0\\.5 > :not(:last-child))", null, 4, [["--tw-space-y-reverse", "0"], ["margin-block-start", "calc(calc(var(--spacing) * .5) * var(--tw-space-y-reverse))"], ["margin-block-end", "calc(calc(var(--spacing) * .5) * calc(1 - var(--tw-space-y-reverse)))"]]], [".gap-x-2", null, 4, [["column-gap", "calc(var(--spacing) * 2)"]]], [".gap-x-3", null, 4, [["column-gap", "calc(var(--spacing) * 3)"]]], [".gap-x-4", null, 4, [["column-gap", "calc(var(--spacing) * 4)"]]], [".gap-x-\\[0\\.4rem\\]", null, 4, [["column-gap", ".4rem"]]], [".gap-x-\\[0\\.6rem\\]", null, 4, [["column-gap", ".6rem"]]], [".gap-y-1", null, 4, [["row-gap", "var(--spacing)"]]], [".gap-y-2", null, 4, [["row-gap", "calc(var(--spacing) * 2)"]]], [".gap-y-\\[0\\.3rem\\]", null, 4, [["row-gap", ".3rem"]]], [".self-center", null, 4, [["align-self", "center"]]], [".self-end", null, 4, [["align-self", "flex-end"]]], [".self-start", null, 4, [["align-self", "flex-start"]]], [".self-stretch", null, 4, [["align-self", "stretch"]]], [".justify-self-start", null, 4, [["justify-self", "flex-start"]]], [".truncate", null, 4, [["text-overflow", "ellipsis"], ["white-space", "nowrap"], ["overflow", "hidden"]]], [".overflow-auto", null, 4, [["overflow", "auto"]]], [".overflow-hidden", null, 4, [["overflow", "hidden"]]], [".overflow-visible", null, 4, [["overflow", "visible"]]], [".overflow-x-auto", null, 4, [["overflow-x", "auto"]]], [".overflow-x-hidden", null, 4, [["overflow-x", "hidden"]]], [".overflow-y-auto", null, 4, [["overflow-y", "auto"]]], [".overflow-y-hidden", null, 4, [["overflow-y", "hidden"]]], [".overscroll-contain", null, 4, [["overscroll-behavior", "contain"]]], [".overscroll-x-contain", null, 4, [["overscroll-behavior-x", "contain"]]], [".rounded, .rounded-\\[0\\.25rem\\]", null, 4, [["border-radius", ".25rem"]]], [".rounded-\\[1\\.5rem\\]", null, 4, [["border-radius", "1.5rem"]]], [".rounded-\\[2px\\]", null, 4, [["border-radius", "2px"]]], [".rounded-\\[3px\\]", null, 4, [["border-radius", "3px"]]], [".rounded-\\[6px\\]", null, 4, [["border-radius", "6px"]]], [".rounded-\\[12px\\]", null, 4, [["border-radius", "12px"]]], [".rounded-\\[50\\%\\]", null, 4, [["border-radius", "50%"]]], [".rounded-\\[999px\\]", null, 4, [["border-radius", "999px"]]], [".rounded-\\[calc\\(var\\(--radius\\)\\*2\\)\\]", null, 4, [["border-radius", "calc(var(--radius) * 2)"]]], [".rounded-\\[var\\(--card-radius\\,8px\\)\\]", null, 4, [["border-radius", "var(--card-radius, 8px)"]]], [".rounded-\\[var\\(--card-radius\\,12px\\)\\]", null, 4, [["border-radius", "var(--card-radius, 12px)"]]], [".rounded-full", null, 4, [["border-radius", "3.40282e38px"]]], [".rounded-none", null, 4, [["border-radius", "0"]]], [".rounded-soft", null, 4, [["border-radius", "var(--radius-pane)"]]], [".rounded-ui", null, 4, [["border-radius", "var(--radius)"]]], [".rounded-t-\\[12px\\]", null, 4, [["border-top-left-radius", "12px"], ["border-top-right-radius", "12px"]]], [".rounded-t-none", null, 4, [["border-top-left-radius", "0"], ["border-top-right-radius", "0"]]], [".rounded-br-\\[3px\\]", null, 4, [["border-bottom-right-radius", "3px"]]], [".rounded-bl-\\[3px\\]", null, 4, [["border-bottom-left-radius", "3px"]]], [".rounded-bl-\\[6px\\]", null, 4, [["border-bottom-left-radius", "6px"]]], [".border", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "1px"]]], [".border-0", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "0"]]], [".border-\\[1\\.5px\\]", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "1.5px"]]], [".border-t", null, 4, [["border-top-style", "var(--tw-border-style)"], ["border-top-width", "1px"]]], [".border-r", null, 4, [["border-right-style", "var(--tw-border-style)"], ["border-right-width", "1px"]]], [".border-b", null, 4, [["border-bottom-style", "var(--tw-border-style)"], ["border-bottom-width", "1px"]]], [".border-l", null, 4, [["border-left-style", "var(--tw-border-style)"], ["border-left-width", "1px"]]], [".border-l-\\[3px\\]", null, 4, [["border-left-style", "var(--tw-border-style)"], ["border-left-width", "3px"]]], [".border-solid", null, 4, [["--tw-border-style", "solid"], ["border-style", "solid"]]], [".border-accent", null, 4, [["border-color", "var(--accent)"]]], [".border-overlay-0", null, 4, [["border-color", "var(--overlay-0)"]]], [".border-overlay-1", null, 4, [["border-color", "var(--overlay-1)"]]], [".border-red", null, 4, [["border-color", "var(--red)"]]], [".border-subtext-0", null, 4, [["border-color", "var(--subtext-0)"]]], [".border-surface-0", null, 4, [["border-color", "var(--surface-0)"]]], [".border-surface-1", null, 4, [["border-color", "var(--surface-1)"]]], [".border-teal", null, 4, [["border-color", "var(--teal)"]]], [".border-yellow", null, 4, [["border-color", "var(--yellow)"]]], [".border-l-accent", null, 4, [["border-left-color", "var(--accent)"]]], [".border-l-green", null, 4, [["border-left-color", "var(--green)"]]], [".border-l-red", null, 4, [["border-left-color", "var(--red)"]]], [".border-l-yellow", null, 4, [["border-left-color", "var(--yellow)"]]], [".bg-\\[\\#161616\\]", null, 4, [["background-color", "#161616"]]], [".bg-\\[\\#fff\\]", null, 4, [["background-color", "#fff"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_8\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_8\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 8%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 12%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 15%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_22\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_22\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 22%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--blue\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--blue)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--blue\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--blue) 15%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--green\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--green)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--green\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--green) 9%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_7\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--red)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_7\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--red) 7%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--red)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--red) 9%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_42\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_42\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--surface-1) 42%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_70\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_70\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--surface-1) 70%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--text)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--text) 10%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_8\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--yellow)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_8\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--yellow) 8%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--yellow)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--yellow) 15%,transparent)"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["background-color", "#00000080"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.7\\)\\]", null, 4, [["background-color", "#000000b3"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.55\\)\\]", null, 4, [["background-color", "#0000008c"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.62\\)\\]", null, 4, [["background-color", "#0000009e"]]], [".bg-\\[var\\(--accent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[var\\(--backdrop\\)\\]", null, 4, [["background-color", "var(--backdrop)"]]], [".bg-\\[var\\(--bg\\)\\]", null, 4, [["background-color", "var(--bg)"]]], [".bg-\\[var\\(--card-bg\\)\\]", null, 4, [["background-color", "var(--card-bg)"]]], [".bg-\\[var\\(--picker-bg\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--picker-bg, var(--panel-bg))"]]], [".bg-\\[var\\(--surface-1\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[var\\(--workspace-tools-bg\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--workspace-tools-bg, var(--panel-bg))"]]], [".bg-accent, .bg-accent\\/10", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/10", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 10%, transparent)"]]], [".bg-accent\\/15", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 15%, transparent)"]]], [".bg-accent\\/35", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/35", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 35%, transparent)"]]], [".bg-fg", null, 4, [["background-color", "var(--text)"]]], [".bg-green, .bg-green\\/15", null, 4, [["background-color", "var(--green)"]]], [".bg-green\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--green) 15%, transparent)"]]], [".bg-overlay-0", null, 4, [["background-color", "var(--overlay-0)"]]], [".bg-overlay-1", null, 4, [["background-color", "var(--overlay-1)"]]], [".bg-panel-bg", null, 4, [["background-color", "var(--panel-bg)"]]], [".bg-red, .bg-red\\/15", null, 4, [["background-color", "var(--red)"]]], [".bg-red\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--red) 15%, transparent)"]]], [".bg-subtext-0", null, 4, [["background-color", "var(--subtext-0)"]]], [".bg-surface-0", null, 4, [["background-color", "var(--surface-0)"]]], [".bg-surface-1, .bg-surface-1\\/30", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/30", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 30%, transparent)"]]], [".bg-surface-1\\/60", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/60", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 60%, transparent)"]]], [".bg-surface-1\\/70", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/70", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 70%, transparent)"]]], [".bg-transparent", null, 4, [["background-color", "#0000"]]], [".bg-yellow", null, 4, [["background-color", "var(--yellow)"]]], [".object-contain", null, 4, [["object-fit", "contain"]]], [".object-cover", null, 4, [["object-fit", "cover"]]], [".p-0", null, 4, [["padding", "0"]]], [".p-0\\.5", null, 4, [["padding", "calc(var(--spacing) * .5)"]]], [".p-1", null, 4, [["padding", "var(--spacing)"]]], [".p-2", null, 4, [["padding", "calc(var(--spacing) * 2)"]]], [".p-3", null, 4, [["padding", "calc(var(--spacing) * 3)"]]], [".p-4", null, 4, [["padding", "calc(var(--spacing) * 4)"]]], [".p-5", null, 4, [["padding", "calc(var(--spacing) * 5)"]]], [".p-6", null, 4, [["padding", "calc(var(--spacing) * 6)"]]], [".p-\\[0\\.2rem\\]", null, 4, [["padding", ".2rem"]]], [".p-\\[0\\.4rem\\]", null, 4, [["padding", ".4rem"]]], [".p-\\[0\\.5rem\\]", null, 4, [["padding", ".5rem"]]], [".p-\\[0\\.9rem\\]", null, 4, [["padding", ".9rem"]]], [".p-\\[0\\.35rem\\]", null, 4, [["padding", ".35rem"]]], [".p-\\[0\\.45rem\\]", null, 4, [["padding", ".45rem"]]], [".p-\\[0\\.55rem\\]", null, 4, [["padding", ".55rem"]]], [".p-\\[0\\.65rem\\]", null, 4, [["padding", ".65rem"]]], [".px-0", null, 4, [["padding-inline", "0"]]], [".px-1", null, 4, [["padding-inline", "var(--spacing)"]]], [".px-1\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 1.5)"]]], [".px-2", null, 4, [["padding-inline", "calc(var(--spacing) * 2)"]]], [".px-2\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 2.5)"]]], [".px-3", null, 4, [["padding-inline", "calc(var(--spacing) * 3)"]]], [".px-3\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 3.5)"]]], [".px-4", null, 4, [["padding-inline", "calc(var(--spacing) * 4)"]]], [".px-8", null, 4, [["padding-inline", "calc(var(--spacing) * 8)"]]], [".px-\\[0\\.2rem\\]", null, 4, [["padding-inline", ".2rem"]]], [".px-\\[0\\.3rem\\]", null, 4, [["padding-inline", ".3rem"]]], [".px-\\[0\\.4rem\\]", null, 4, [["padding-inline", ".4rem"]]], [".px-\\[0\\.5rem\\]", null, 4, [["padding-inline", ".5rem"]]], [".px-\\[0\\.6rem\\]", null, 4, [["padding-inline", ".6rem"]]], [".px-\\[0\\.7rem\\]", null, 4, [["padding-inline", ".7rem"]]], [".px-\\[0\\.8rem\\]", null, 4, [["padding-inline", ".8rem"]]], [".px-\\[0\\.9rem\\]", null, 4, [["padding-inline", ".9rem"]]], [".px-\\[0\\.26rem\\]", null, 4, [["padding-inline", ".26rem"]]], [".px-\\[0\\.28rem\\]", null, 4, [["padding-inline", ".28rem"]]], [".px-\\[0\\.35rem\\]", null, 4, [["padding-inline", ".35rem"]]], [".px-\\[0\\.42rem\\]", null, 4, [["padding-inline", ".42rem"]]], [".px-\\[0\\.45rem\\]", null, 4, [["padding-inline", ".45rem"]]], [".px-\\[0\\.48rem\\]", null, 4, [["padding-inline", ".48rem"]]], [".px-\\[0\\.55rem\\]", null, 4, [["padding-inline", ".55rem"]]], [".px-\\[0\\.65rem\\]", null, 4, [["padding-inline", ".65rem"]]], [".px-\\[0\\.75rem\\]", null, 4, [["padding-inline", ".75rem"]]], [".px-\\[0\\.85rem\\]", null, 4, [["padding-inline", ".85rem"]]], [".px-\\[1\\.4rem\\]", null, 4, [["padding-inline", "1.4rem"]]], [".px-\\[3px\\]", null, 4, [["padding-inline", "3px"]]], [".px-\\[10px\\]", null, 4, [["padding-inline", "10px"]]], [".px-\\[11px\\]", null, 4, [["padding-inline", "11px"]]], [".py-0", null, 4, [["padding-block", "0"]]], [".py-0\\.5", null, 4, [["padding-block", "calc(var(--spacing) * .5)"]]], [".py-1", null, 4, [["padding-block", "var(--spacing)"]]], [".py-1\\.5", null, 4, [["padding-block", "calc(var(--spacing) * 1.5)"]]], [".py-2", null, 4, [["padding-block", "calc(var(--spacing) * 2)"]]], [".py-3", null, 4, [["padding-block", "calc(var(--spacing) * 3)"]]], [".py-4", null, 4, [["padding-block", "calc(var(--spacing) * 4)"]]], [".py-8", null, 4, [["padding-block", "calc(var(--spacing) * 8)"]]], [".py-\\[0\\.1rem\\]", null, 4, [["padding-block", ".1rem"]]], [".py-\\[0\\.2rem\\]", null, 4, [["padding-block", ".2rem"]]], [".py-\\[0\\.3rem\\]", null, 4, [["padding-block", ".3rem"]]], [".py-\\[0\\.4rem\\]", null, 4, [["padding-block", ".4rem"]]], [".py-\\[0\\.05rem\\]", null, 4, [["padding-block", ".05rem"]]], [".py-\\[0\\.6rem\\]", null, 4, [["padding-block", ".6rem"]]], [".py-\\[0\\.8rem\\]", null, 4, [["padding-block", ".8rem"]]], [".py-\\[0\\.12rem\\]", null, 4, [["padding-block", ".12rem"]]], [".py-\\[0\\.14rem\\]", null, 4, [["padding-block", ".14rem"]]], [".py-\\[0\\.15rem\\]", null, 4, [["padding-block", ".15rem"]]], [".py-\\[0\\.18rem\\]", null, 4, [["padding-block", ".18rem"]]], [".py-\\[0\\.28rem\\]", null, 4, [["padding-block", ".28rem"]]], [".py-\\[0\\.32rem\\]", null, 4, [["padding-block", ".32rem"]]], [".py-\\[0\\.35rem\\]", null, 4, [["padding-block", ".35rem"]]], [".py-\\[0\\.42rem\\]", null, 4, [["padding-block", ".42rem"]]], [".py-\\[0\\.45rem\\]", null, 4, [["padding-block", ".45rem"]]], [".py-\\[0\\.55rem\\]", null, 4, [["padding-block", ".55rem"]]], [".py-\\[0\\.65rem\\]", null, 4, [["padding-block", ".65rem"]]], [".py-\\[2px\\]", null, 4, [["padding-block", "2px"]]], [".py-\\[3px\\]", null, 4, [["padding-block", "3px"]]], [".py-\\[6px\\]", null, 4, [["padding-block", "6px"]]], [".py-px", null, 4, [["padding-block", "1px"]]], [".pt-1", null, 4, [["padding-top", "var(--spacing)"]]], [".pt-2", null, 4, [["padding-top", "calc(var(--spacing) * 2)"]]], [".pt-2\\.5", null, 4, [["padding-top", "calc(var(--spacing) * 2.5)"]]], [".pt-3", null, 4, [["padding-top", "calc(var(--spacing) * 3)"]]], [".pt-4", null, 4, [["padding-top", "calc(var(--spacing) * 4)"]]], [".pt-5", null, 4, [["padding-top", "calc(var(--spacing) * 5)"]]], [".pt-\\[0\\.2rem\\]", null, 4, [["padding-top", ".2rem"]]], [".pt-\\[0\\.4rem\\]", null, 4, [["padding-top", ".4rem"]]], [".pt-\\[0\\.6rem\\]", null, 4, [["padding-top", ".6rem"]]], [".pt-\\[0\\.85rem\\]", null, 4, [["padding-top", ".85rem"]]], [".pt-\\[2px\\]", null, 4, [["padding-top", "2px"]]], [".pt-\\[12vh\\]", null, 4, [["padding-top", "12vh"]]], [".pt-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-top\\)\\)\\]", null, 4, [["padding-top", "max(.5rem, env(safe-area-inset-top))"]]], [".pr-0\\.5", null, 4, [["padding-right", "calc(var(--spacing) * .5)"]]], [".pr-1", null, 4, [["padding-right", "var(--spacing)"]]], [".pr-1\\.5", null, 4, [["padding-right", "calc(var(--spacing) * 1.5)"]]], [".pr-2", null, 4, [["padding-right", "calc(var(--spacing) * 2)"]]], [".pr-3", null, 4, [["padding-right", "calc(var(--spacing) * 3)"]]], [".pr-12", null, 4, [["padding-right", "calc(var(--spacing) * 12)"]]], [".pr-\\[0\\.6rem\\]", null, 4, [["padding-right", ".6rem"]]], [".pr-\\[0\\.7rem\\]", null, 4, [["padding-right", ".7rem"]]], [".pr-\\[0\\.35rem\\]", null, 4, [["padding-right", ".35rem"]]], [".pr-\\[0\\.45rem\\]", null, 4, [["padding-right", ".45rem"]]], [".pr-\\[0\\.55rem\\]", null, 4, [["padding-right", ".55rem"]]], [".pr-\\[3px\\]", null, 4, [["padding-right", "3px"]]], [".pr-\\[env\\(safe-area-inset-right\\)\\]", null, 4, [["padding-right", "env(safe-area-inset-right)"]]], [".pr-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-right\\)\\)\\]", null, 4, [["padding-right", "max(.5rem, env(safe-area-inset-right))"]]], [".pb-1", null, 4, [["padding-bottom", "var(--spacing)"]]], [".pb-1\\.5", null, 4, [["padding-bottom", "calc(var(--spacing) * 1.5)"]]], [".pb-2", null, 4, [["padding-bottom", "calc(var(--spacing) * 2)"]]], [".pb-3", null, 4, [["padding-bottom", "calc(var(--spacing) * 3)"]]], [".pb-4", null, 4, [["padding-bottom", "calc(var(--spacing) * 4)"]]], [".pb-8", null, 4, [["padding-bottom", "calc(var(--spacing) * 8)"]]], [".pb-\\[0\\.3rem\\]", null, 4, [["padding-bottom", ".3rem"]]], [".pb-\\[0\\.4rem\\]", null, 4, [["padding-bottom", ".4rem"]]], [".pb-\\[0\\.25rem\\]", null, 4, [["padding-bottom", ".25rem"]]], [".pb-\\[0\\.55rem\\]", null, 4, [["padding-bottom", ".55rem"]]], [".pb-\\[1\\.4rem\\]", null, 4, [["padding-bottom", "1.4rem"]]], [".pb-\\[calc\\(1\\.5rem\\+env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "calc(1.5rem + env(safe-area-inset-bottom))"]]], [".pb-\\[calc\\(1rem\\+env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "calc(1rem + env(safe-area-inset-bottom))"]]], [".pb-\\[env\\(safe-area-inset-bottom\\)\\]", null, 4, [["padding-bottom", "env(safe-area-inset-bottom)"]]], [".pb-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "max(.5rem, env(safe-area-inset-bottom))"]]], [".pl-1", null, 4, [["padding-left", "var(--spacing)"]]], [".pl-2", null, 4, [["padding-left", "calc(var(--spacing) * 2)"]]], [".pl-3", null, 4, [["padding-left", "calc(var(--spacing) * 3)"]]], [".pl-4", null, 4, [["padding-left", "calc(var(--spacing) * 4)"]]], [".pl-5", null, 4, [["padding-left", "calc(var(--spacing) * 5)"]]], [".pl-6", null, 4, [["padding-left", "calc(var(--spacing) * 6)"]]], [".pl-\\[0\\.45rem\\]", null, 4, [["padding-left", ".45rem"]]], [".pl-\\[0\\.75rem\\]", null, 4, [["padding-left", ".75rem"]]], [".pl-\\[0\\.85rem\\]", null, 4, [["padding-left", ".85rem"]]], [".pl-\\[1\\.2rem\\]", null, 4, [["padding-left", "1.2rem"]]], [".pl-\\[1\\.55rem\\]", null, 4, [["padding-left", "1.55rem"]]], [".pl-\\[1\\.075rem\\]", null, 4, [["padding-left", "1.075rem"]]], [".pl-\\[1\\.525rem\\]", null, 4, [["padding-left", "1.525rem"]]], [".pl-\\[1\\.875rem\\]", null, 4, [["padding-left", "1.875rem"]]], [".pl-\\[85px\\]", null, 4, [["padding-left", "85px"]]], [".pl-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["padding-left", "max(.5rem, env(safe-area-inset-left))"]]], [".pl-\\[max\\(0\\.25rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["padding-left", "max(.25rem, env(safe-area-inset-left))"]]], [".text-center", null, 4, [["text-align", "center"]]], [".text-left", null, 4, [["text-align", "left"]]], [".text-right", null, 4, [["text-align", "right"]]], [".\\[font-family\\:inherit\\]", null, 4, [["font-family", "inherit"]]], [".\\[font-family\\:ui-monospace\\,SFMono-Regular\\,Menlo\\,monospace\\]", null, 4, [["font-family", "ui-monospace, SFMono-Regular, Menlo, monospace"]]], [".\\[font-family\\:var\\(--font-mono\\)\\], .font-mono", null, 4, [["font-family", "var(--font-mono)"]]], [".text-sm", null, 4, [["font-size", "var(--text-sm)"], ["line-height", "var(--tw-leading, var(--text-sm--line-height))"]]], [".text-xs", null, 4, [["font-size", "var(--text-xs)"], ["line-height", "var(--tw-leading, var(--text-xs--line-height))"]]], [".\\[font-size\\:inherit\\]", null, 4, [["font-size", "inherit"]]], [".text-\\[0\\.6rem\\]", null, 4, [["font-size", ".6rem"]]], [".text-\\[0\\.7rem\\]", null, 4, [["font-size", ".7rem"]]], [".text-\\[0\\.8em\\]", null, 4, [["font-size", ".8em"]]], [".text-\\[0\\.8rem\\]", null, 4, [["font-size", ".8rem"]]], [".text-\\[0\\.9em\\]", null, 4, [["font-size", ".9em"]]], [".text-\\[0\\.9rem\\]", null, 4, [["font-size", ".9rem"]]], [".text-\\[0\\.54rem\\]", null, 4, [["font-size", ".54rem"]]], [".text-\\[0\\.58rem\\]", null, 4, [["font-size", ".58rem"]]], [".text-\\[0\\.62rem\\]", null, 4, [["font-size", ".62rem"]]], [".text-\\[0\\.63rem\\]", null, 4, [["font-size", ".63rem"]]], [".text-\\[0\\.64rem\\]", null, 4, [["font-size", ".64rem"]]], [".text-\\[0\\.65rem\\]", null, 4, [["font-size", ".65rem"]]], [".text-\\[0\\.66rem\\]", null, 4, [["font-size", ".66rem"]]], [".text-\\[0\\.66rem\\]\\!", null, 4, [["font-size", ".66rem", 1]]], [".text-\\[0\\.68rem\\]", null, 4, [["font-size", ".68rem"]]], [".text-\\[0\\.72rem\\]", null, 4, [["font-size", ".72rem"]]], [".text-\\[0\\.74rem\\]", null, 4, [["font-size", ".74rem"]]], [".text-\\[0\\.75rem\\]", null, 4, [["font-size", ".75rem"]]], [".text-\\[0\\.76rem\\]", null, 4, [["font-size", ".76rem"]]], [".text-\\[0\\.77rem\\]", null, 4, [["font-size", ".77rem"]]], [".text-\\[0\\.78rem\\]", null, 4, [["font-size", ".78rem"]]], [".text-\\[0\\.82rem\\]", null, 4, [["font-size", ".82rem"]]], [".text-\\[0\\.83rem\\]", null, 4, [["font-size", ".83rem"]]], [".text-\\[0\\.85rem\\]", null, 4, [["font-size", ".85rem"]]], [".text-\\[0\\.88rem\\]", null, 4, [["font-size", ".88rem"]]], [".text-\\[0\\.95rem\\]", null, 4, [["font-size", ".95rem"]]], [".text-\\[0\\.875rem\\]", null, 4, [["font-size", ".875rem"]]], [".text-\\[1\\.1rem\\]", null, 4, [["font-size", "1.1rem"]]], [".text-\\[1\\.4em\\]", null, 4, [["font-size", "1.4em"]]], [".text-\\[1\\.6rem\\]", null, 4, [["font-size", "1.6rem"]]], [".text-\\[1\\.15rem\\]", null, 4, [["font-size", "1.15rem"]]], [".text-\\[1rem\\]", null, 4, [["font-size", "1rem"]]], [".text-\\[2\\.4rem\\]", null, 4, [["font-size", "2.4rem"]]], [".text-\\[9px\\]", null, 4, [["font-size", "9px"]]], [".text-\\[10px\\]", null, 4, [["font-size", "10px"]]], [".text-\\[11px\\]", null, 4, [["font-size", "11px"]]], [".text-\\[12\\.5px\\]", null, 4, [["font-size", "12.5px"]]], [".text-\\[12px\\]", null, 4, [["font-size", "12px"]]], [".text-\\[13px\\]", null, 4, [["font-size", "13px"]]], [".text-\\[14px\\]", null, 4, [["font-size", "14px"]]], [".text-\\[calc\\(0\\.95rem\\*var\\(--chat-font-scale\\,1\\)\\)\\]", null, 4, [["font-size", "calc(.95rem * var(--chat-font-scale, 1))"]]], [".text-\\[length\\:calc\\(13px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["font-size", "calc(13px * var(--zoom, 1))"]]], [".leading-4", null, 4, [["--tw-leading", "calc(var(--spacing) * 4)"], ["line-height", "calc(var(--spacing) * 4)"]]], [".leading-\\[1\\.1\\]", null, 4, [["--tw-leading", "1.1"], ["line-height", "1.1"]]], [".leading-\\[1\\.2\\]", null, 4, [["--tw-leading", "1.2"], ["line-height", "1.2"]]], [".leading-\\[1\\.3\\]", null, 4, [["--tw-leading", "1.3"], ["line-height", "1.3"]]], [".leading-\\[1\\.4\\]", null, 4, [["--tw-leading", "1.4"], ["line-height", "1.4"]]], [".leading-\\[1\\.5\\]", null, 4, [["--tw-leading", "1.5"], ["line-height", "1.5"]]], [".leading-\\[1\\.6\\]", null, 4, [["--tw-leading", "1.6"], ["line-height", "1.6"]]], [".leading-\\[1\\.45\\]", null, 4, [["--tw-leading", "1.45"], ["line-height", "1.45"]]], [".leading-\\[18px\\]", null, 4, [["--tw-leading", "18px"], ["line-height", "18px"]]], [".leading-none", null, 4, [["--tw-leading", "1"], ["line-height", "1"]]], [".leading-relaxed", null, 4, [["--tw-leading", "var(--leading-relaxed)"], ["line-height", "var(--leading-relaxed)"]]], [".leading-tight", null, 4, [["--tw-leading", "var(--leading-tight)"], ["line-height", "var(--leading-tight)"]]], [".\\[line-height\\:inherit\\]", null, 4, [["line-height", "inherit"]]], [".font-bold", null, 4, [["--tw-font-weight", "var(--font-weight-bold)"], ["font-weight", "var(--font-weight-bold)"]]], [".font-medium", null, 4, [["--tw-font-weight", "var(--font-weight-medium)"], ["font-weight", "var(--font-weight-medium)"]]], [".font-normal", null, 4, [["--tw-font-weight", "var(--font-weight-normal)"], ["font-weight", "var(--font-weight-normal)"]]], [".font-semibold", null, 4, [["--tw-font-weight", "var(--font-weight-semibold)"], ["font-weight", "var(--font-weight-semibold)"]]], [".\\[font-weight\\:inherit\\]", null, 4, [["font-weight", "inherit"]]], [".tracking-\\[-0\\.02em\\]", null, 4, [["--tw-tracking", "-.02em"], ["letter-spacing", "-.02em"]]], [".tracking-\\[0\\.03em\\]", null, 4, [["--tw-tracking", ".03em"], ["letter-spacing", ".03em"]]], [".tracking-\\[0\\.04em\\]", null, 4, [["--tw-tracking", ".04em"], ["letter-spacing", ".04em"]]], [".tracking-\\[0\\.06em\\]", null, 4, [["--tw-tracking", ".06em"], ["letter-spacing", ".06em"]]], [".tracking-\\[0\\.08em\\]", null, 4, [["--tw-tracking", ".08em"], ["letter-spacing", ".08em"]]], [".tracking-\\[0\\.09em\\]", null, 4, [["--tw-tracking", ".09em"], ["letter-spacing", ".09em"]]], [".tracking-\\[0\\.22em\\]", null, 4, [["--tw-tracking", ".22em"], ["letter-spacing", ".22em"]]], [".tracking-wide", null, 4, [["--tw-tracking", "var(--tracking-wide)"], ["letter-spacing", "var(--tracking-wide)"]]], [".\\[overflow-wrap\\:anywhere\\]", null, 4, [["overflow-wrap", "anywhere"]]], [".break-words", null, 4, [["overflow-wrap", "break-word"]]], [".\\[word-break\\:break-word\\]", null, 4, [["word-break", "break-word"]]], [".text-ellipsis", null, 4, [["text-overflow", "ellipsis"]]], [".whitespace-normal", null, 4, [["white-space", "normal"]]], [".whitespace-nowrap", null, 4, [["white-space", "nowrap"]]], [".whitespace-pre", null, 4, [["white-space", "pre"]]], [".whitespace-pre-wrap", null, 4, [["white-space", "pre-wrap"]]], [".\\[tab-size\\:2\\]", null, 4, [["tab-size", "2"]]], [".text-\\[color\\:var\\(--git-muted\\)\\]", null, 4, [["color", "var(--git-muted)"]]], [".text-\\[var\\(--subtext-0\\)\\]", null, 4, [["color", "var(--subtext-0)"]]], [".text-\\[var\\(--text\\)\\]", null, 4, [["color", "var(--text)"]]], [".text-accent", null, 4, [["color", "var(--accent)"]]], [".text-blue", null, 4, [["color", "var(--blue)"]]], [".text-current", null, 4, [["color", "currentColor"]]], [".text-fg", null, 4, [["color", "var(--text)"]]], [".text-green", null, 4, [["color", "var(--green)"]]], [".text-inherit", null, 4, [["color", "inherit"]]], [".text-mauve", null, 4, [["color", "var(--mauve)"]]], [".text-overlay-0", null, 4, [["color", "var(--overlay-0)"]]], [".text-overlay-1", null, 4, [["color", "var(--overlay-1)"]]], [".text-panel-bg", null, 4, [["color", "var(--panel-bg)"]]], [".text-peach", null, 4, [["color", "var(--peach)"]]], [".text-red", null, 4, [["color", "var(--red)"]]], [".text-red\\!", null, 4, [["color", "var(--red)", 1]]], [".text-subtext-0", null, 4, [["color", "var(--subtext-0)"]]], [".text-yellow", null, 4, [["color", "var(--yellow)"]]], [".capitalize", null, 4, [["text-transform", "capitalize"]]], [".uppercase", null, 4, [["text-transform", "uppercase"]]], [".italic", null, 4, [["font-style", "italic"]]], [".not-italic", null, 4, [["font-style", "normal"]]], [".tabular-nums", null, 4, [["--tw-numeric-spacing", "tabular-nums"], ["font-variant-numeric", "var(--tw-ordinal, ) var(--tw-slashed-zero, ) var(--tw-numeric-figure, ) var(--tw-numeric-spacing, ) var(--tw-numeric-fraction, )"]]], [".\\[font-variant-numeric\\:tabular-nums\\]", null, 4, [["font-variant-numeric", "tabular-nums"]]], [".line-through", null, 4, [["text-decoration-line", "line-through"]]], [".no-underline", null, 4, [["text-decoration-line", "none"]]], [".underline", null, 4, [["text-decoration-line", "underline"]]], [".underline-offset-2", null, 4, [["text-underline-offset", "2px"]]], [".opacity-0", null, 4, [["opacity", "0"]]], [".opacity-40", null, 4, [["opacity", ".4"]]], [".opacity-60", null, 4, [["opacity", ".6"]]], [".opacity-70", null, 4, [["opacity", ".7"]]], [".opacity-75", null, 4, [["opacity", ".75"]]], [".opacity-80", null, 4, [["opacity", ".8"]]], [".opacity-100", null, 4, [["opacity", "1"]]], [".opacity-\\[0\\.72\\]", null, 4, [["opacity", ".72"]]], [".shadow", null, 4, [["--tw-shadow", "0 1px 3px 0 var(--tw-shadow-color, #0000001a), 0 1px 2px -1px var(--tw-shadow-color, #0000001a)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_1px_4px_rgba\\(0\\,0\\,0\\,0\\.4\\)\\]", null, 4, [["--tw-shadow", "0 1px 4px var(--tw-shadow-color, #0006)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_2px_8px_rgba\\(0\\,0\\,0\\,0\\.4\\)\\]", null, 4, [["--tw-shadow", "0 2px 8px var(--tw-shadow-color, #0006)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_2px_8px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 2px 8px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_6px_20px_rgba\\(0\\,0\\,0\\,0\\.3\\)\\]", null, 4, [["--tw-shadow", "0 6px 20px var(--tw-shadow-color, #0000004d)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_24px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 8px 24px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_24px_rgba\\(0\\,0\\,0\\,0\\.45\\)\\]", null, 4, [["--tw-shadow", "0 8px 24px var(--tw-shadow-color, #00000073)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_32px_rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["--tw-shadow", "0 8px 32px var(--tw-shadow-color, #00000080)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_32px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 8px 32px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_12px_32px_rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["--tw-shadow", "0 12px 32px var(--tw-shadow-color, #00000080)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_16px_48px_rgba\\(0\\,0\\,0\\,0\\.55\\)\\]", null, 4, [["--tw-shadow", "0 16px 48px var(--tw-shadow-color, #0000008c)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[inset_0_0_24px_var\\(--accent\\)\\]", null, 4, [["--tw-shadow", "inset 0 0 24px var(--tw-shadow-color, var(--accent))"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-lg", null, 4, [["--tw-shadow", "0 10px 15px -3px var(--tw-shadow-color, #0000001a), 0 4px 6px -4px var(--tw-shadow-color, #0000001a)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".ring", null, 4, [["--tw-ring-shadow", "var(--tw-ring-inset, ) 0 0 0 calc(1px + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".\\[box-shadow\\:0_1px_2px_rgba\\(0\\,0\\,0\\,0\\.3\\)\\]", null, 4, [["box-shadow", "0 1px 2px #0000004d"]]], [".\\[box-shadow\\:0_4px_14px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["box-shadow", "0 4px 14px #00000059"]]], [".\\[box-shadow\\:none\\]", null, 4, [["box-shadow", "none"]]], [".\\[outline\\:none\\]", null, 4, [["outline", "none"]]], [".outline, .outline-1", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".outline-2", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "2px"]]], [".outline-accent", null, 4, [["outline-color", "var(--accent)"]]], [".blur", null, 4, [["--tw-blur", "blur(8px)"], ["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".\\!filter", null, 4, [["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )", 1]]], [".\\[filter\\:drop-shadow\\(0_6px_10px_rgba\\(0\\,0\\,0\\,0\\.45\\)\\)\\]", null, 4, [["filter", "drop-shadow(0 6px 10px #00000073)"]]], [".filter", null, 4, [["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".backdrop-blur-xl", null, 4, [["--tw-backdrop-blur", "blur(var(--blur-xl))"], ["-webkit-backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"], ["backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"]]], [".backdrop-saturate-150", null, 4, [["--tw-backdrop-saturate", "saturate(150%)"], ["-webkit-backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"], ["backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"]]], [".transition", null, 4, [["transition-property", "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from, --tw-gradient-via, --tw-gradient-to, opacity, box-shadow, transform, translate, scale, rotate, filter, -webkit-backdrop-filter, backdrop-filter, display, content-visibility, overlay, pointer-events"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".transition-\\[left\\,top\\,width\\,height\\]", null, 4, [["transition-property", "left, top, width, height"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".transition-opacity", null, 4, [["transition-property", "opacity"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".duration-150", null, 4, [["--tw-duration", ".15s"], ["transition-duration", ".15s"]]], [".ease-out", null, 4, [["--tw-ease", "var(--ease-out)"], ["transition-timing-function", "var(--ease-out)"]]], [".outline-none", null, 4, [["--tw-outline-style", "none"], ["outline-style", "none"]]], [".outline-solid", null, 4, [["--tw-outline-style", "solid"], ["outline-style", "solid"]]], [".select-none", null, 4, [["-webkit-user-select", "none"], ["user-select", "none"]]], [".select-text", null, 4, [["-webkit-user-select", "text"], ["user-select", "text"]]], [".\\[--panel-bg\\:var\\(--surface-dim\\)\\]", null, 4, [["--panel-bg", "var(--surface-dim)"]]], [".\\[--picker-bg\\:var\\(--surface-0\\)\\]", null, 4, [["--picker-bg", "var(--surface-0)"]]], [".\\[--radius\\:var\\(--radius-pane\\)\\]", null, 4, [["--radius", "var(--radius-pane)"]]], [".\\[--workspace-tools-bg\\:transparent\\]", null, 4, [["--workspace-tools-bg", "transparent"]]], [".\\[-webkit-box-orient\\:vertical\\]", null, 4, [["-webkit-box-orient", "vertical"]]], [".\\[-webkit-line-clamp\\:3\\]", null, 4, [["-webkit-line-clamp", "3"]]], [".\\[-webkit-touch-callout\\:none\\]", null, 4, [["-webkit-touch-callout", "none"]]], [".\\[background\\:none\\]", null, 4, [["background", "none"]]], [".\\[border-bottom\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-bottom", "1px solid var(--git-border)"]]], [".\\[border-right\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-right", "1px solid var(--git-border)"]]], [".\\[border-top\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-top", "1px solid var(--git-border)"]]], [".\\[border\\:0\\]", null, 4, [["border", "0"]]], [".\\[border\\:none\\]", null, 4, [["border", "none"]]], [".\\[font\\:1\\.15rem\\/1_var\\(--font-mono\\)\\]", null, 4, [["font", "1.15rem/1 var(--font-mono)"]]], [".\\[font\\:1rem\\/1\\.2_var\\(--font-mono\\)\\]", null, 4, [["font", "1rem/1.2 var(--font-mono)"]]], [".\\[font\\:inherit\\]", null, 4, [["font", "inherit"]]], [".\\[transition\\:background_0\\.1s_ease\\]", null, 4, [["transition", "background .1s"]]], [".\\[transition\\:background_0\\.12s_ease\\]", null, 4, [["transition", "background .12s"]]], [".\\[transition\\:background_0\\.15s_ease\\]", null, 4, [["transition", "background .15s"]]], [".\\[transition\\:color_0\\.1s_ease\\,background_0\\.1s_ease\\]", null, 4, [["transition", "color .1s, background .1s"]]], [".\\[transition\\:color_0\\.12s_ease\\,background_0\\.12s_ease\\]", null, 4, [["transition", "color .12s, background .12s"]]], [".\\[transition\\:color_0\\.15s_ease\\]", null, 4, [["transition", "color .15s"]]], [".\\[transition\\:opacity_0\\.12s_ease\\]", null, 4, [["transition", "opacity .12s"]]], [".\\[transition\\:transform_0\\.15s_ease\\,background_0\\.15s_ease\\]", null, 4, [["transition", "transform .15s, background .15s"]]], [".not-has-\\[\\[data-setting-row\\]\\]\\:hidden:not(:has([data-setting-row]))", null, 4, [["display", "none"]]], [".group-focus-within\\:flex:is(:where(.group):focus-within *)", null, 4, [["display", "flex"]]], [".group-focus-within\\/act\\:opacity-100:is(:where(.group\\/act):focus-within *), .group-focus-within\\/ph\\:opacity-100:is(:where(.group\\/ph):focus-within *)", null, 4, [["opacity", "1"]]], [".group-focus-within\\/row\\:opacity-0:is(:where(.group\\/row):focus-within *)", null, 4, [["opacity", "0"]]], [".group-focus-within\\/row\\:opacity-100:is(:where(.group\\/row):focus-within *)", null, 4, [["opacity", "1"]]], [".group-hover\\:flex:is(:where(.group):hover *)", null, 4, [["display", "flex"]]], [".group-hover\\:opacity-100:is(:where(.group):hover *), .group-hover\\/act\\:opacity-100:is(:where(.group\\/act):hover *), .group-hover\\/frow\\:opacity-100:is(:where(.group\\/frow):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/line\\:opacity-90:is(:where(.group\\/line):hover *)", null, 4, [["opacity", ".9"]]], [".group-hover\\/oh\\:opacity-100:is(:where(.group\\/oh):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/ph\\:text-fg:is(:where(.group\\/ph):hover *)", null, 4, [["color", "var(--text)"]]], [".group-hover\\/ph\\:opacity-100:is(:where(.group\\/ph):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/row\\:text-fg:is(:where(.group\\/row):hover *)", null, 4, [["color", "var(--text)"]]], [".group-hover\\/row\\:opacity-0:is(:where(.group\\/row):hover *)", null, 4, [["opacity", "0"]]], [".group-hover\\/row\\:opacity-100:is(:where(.group\\/row):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/submenu\\:block:is(:where(.group\\/submenu):hover *)", null, 4, [["display", "block"]]], [".group-hover\\/tab\\:opacity-0:is(:where(.group\\/tab):hover *)", null, 4, [["opacity", "0"]]], [".group-hover\\/tab\\:opacity-100:is(:where(.group\\/tab):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/ws\\:text-fg:is(:where(.group\\/ws):hover *)", null, 4, [["color", "var(--text)"]]], [".group-focus\\/tree\\:ring-1:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-shadow", "var(--tw-ring-inset, ) 0 0 0 calc(1px + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".group-focus\\/tree\\:ring-overlay-1:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-color", "var(--overlay-1)"]]], [".group-focus\\/tree\\:ring-inset:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-inset", "inset"]]], ['.group-aria-checked\\:\\[transform\\:translateX\\(1\\.1rem\\)\\]:is(:where(.group)[aria-checked="true"] *)', null, 4, [["transform", "translateX(1.1rem)"]]], ['.group-aria-checked\\:border-accent:is(:where(.group)[aria-checked="true"] *)', null, 4, [["border-color", "var(--accent)"]]], ['.group-aria-checked\\:bg-accent:is(:where(.group)[aria-checked="true"] *)', null, 4, [["background-color", "var(--accent)"]]], ['.group-aria-checked\\:bg-panel-bg:is(:where(.group)[aria-checked="true"] *)', null, 4, [["background-color", "var(--panel-bg)"]]], ['.group-aria-checked\\:text-accent:is(:where(.group)[aria-checked="true"] *), .group-aria-\\[checked\\=false\\]\\:text-accent:is(:where(.group)[aria-checked="false"] *)', null, 4, [["color", "var(--accent)"]]], [".placeholder\\:text-subtext-0::placeholder", null, 4, [["color", "var(--subtext-0)"]]], [".before\\:absolute:before", null, 4, [["content", "var(--tw-content)"], ["position", "absolute"]]], [".before\\:top-\\[calc\\(0\\.15rem-1px\\)\\]:before", null, 4, [["content", "var(--tw-content)"], ["top", "calc(.15rem - 1px)"]]], [".before\\:left-\\[calc\\(0\\.15rem-1px\\)\\]:before", null, 4, [["content", "var(--tw-content)"], ["left", "calc(.15rem - 1px)"]]], [".before\\:h-\\[0\\.95rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["height", ".95rem"]]], [".before\\:w-\\[0\\.95rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["width", ".95rem"]]], [".before\\:rounded-full:before", null, 4, [["content", "var(--tw-content)"], ["border-radius", "3.40282e38px"]]], [".before\\:bg-fg:before", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--text)"]]], [".before\\:content-\\[\\'\\'\\]:before", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".before\\:\\[transition\\:transform_0\\.12s_ease\\]:before", null, 4, [["content", "var(--tw-content)"], ["transition", "transform .12s"]]], [".after\\:absolute:after", null, 4, [["content", "var(--tw-content)"], ["position", "absolute"]]], [".after\\:inset-0:after", null, 4, [["content", "var(--tw-content)"], ["inset", "0"]]], [".after\\:inset-x-0:after", null, 4, [["content", "var(--tw-content)"], ["inset-inline", "0"]]], [".after\\:-inset-y-2:after", null, 4, [["content", "var(--tw-content)"], ["inset-block", "calc(var(--spacing) * -2)"]]], [".after\\:m-auto:after", null, 4, [["content", "var(--tw-content)"], ["margin", "auto"]]], [".after\\:h-8:after", null, 4, [["content", "var(--tw-content)"], ["height", "calc(var(--spacing) * 8)"]]], [".after\\:h-12:after", null, 4, [["content", "var(--tw-content)"], ["height", "calc(var(--spacing) * 12)"]]], [".after\\:h-\\[3px\\]:after", null, 4, [["content", "var(--tw-content)"], ["height", "3px"]]], [".after\\:w-8:after", null, 4, [["content", "var(--tw-content)"], ["width", "calc(var(--spacing) * 8)"]]], [".after\\:w-\\[3px\\]:after", null, 4, [["content", "var(--tw-content)"], ["width", "3px"]]], [".after\\:rounded-full:after", null, 4, [["content", "var(--tw-content)"], ["border-radius", "3.40282e38px"]]], [".after\\:bg-transparent:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "#0000"]]], [".after\\:content-\\[\\'\\'\\]:after", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".checked\\:border-accent:checked", null, 4, [["border-color", "var(--accent)"]]], [".checked\\:bg-accent:checked", null, 4, [["background-color", "var(--accent)"]]], [".checked\\:before\\:translate-x-\\[1rem\\]:checked:before", null, 4, [["content", "var(--tw-content)"], ["--tw-translate-x", "1rem"], ["translate", "var(--tw-translate-x) var(--tw-translate-y)"]]], [".checked\\:before\\:bg-panel-bg:checked:before", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--panel-bg)"]]], [".focus-within\\:bg-surface-1:focus-within", null, 4, [["background-color", "var(--surface-1)"]]], [".focus-within\\:outline:focus-within, .focus-within\\:outline-1:focus-within", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus-within\\:outline-fg:focus-within", null, 4, [["outline-color", "var(--text)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 12%,transparent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 15%,transparent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]:hover", null, 4, [["background-color", "var(--text)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--text) 10%,var(--panel-bg))"]]], [".hover\\:bg-\\[var\\(--surface-0\\)\\]:hover", null, 4, [["background-color", "var(--surface-0)"]]], [".hover\\:bg-accent:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-overlay-0:hover", null, 4, [["background-color", "var(--overlay-0)"]]], [".hover\\:bg-panel-bg:hover", null, 4, [["background-color", "var(--panel-bg)"]]], [".hover\\:bg-surface-0:hover", null, 4, [["background-color", "var(--surface-0)"]]], [".hover\\:bg-surface-1:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".hover\\:bg-transparent:hover", null, 4, [["background-color", "#0000"]]], [".hover\\:text-accent:hover", null, 4, [["color", "var(--accent)"]]], [".hover\\:text-fg:hover", null, 4, [["color", "var(--text)"]]], [".hover\\:text-inherit:hover", null, 4, [["color", "inherit"]]], [".hover\\:text-overlay-0:hover", null, 4, [["color", "var(--overlay-0)"]]], [".hover\\:text-panel-bg:hover", null, 4, [["color", "var(--panel-bg)"]]], [".hover\\:text-red:hover", null, 4, [["color", "var(--red)"]]], [".hover\\:text-subtext-0:hover", null, 4, [["color", "var(--subtext-0)"]]], [".hover\\:text-yellow:hover", null, 4, [["color", "var(--yellow)"]]], [".hover\\:underline:hover", null, 4, [["text-decoration-line", "underline"]]], [".hover\\:opacity-60:hover", null, 4, [["opacity", ".6"]]], [".hover\\:opacity-100\\!:hover", null, 4, [["opacity", "1", 1]]], [".hover\\:opacity-\\[0\\.85\\]:hover", null, 4, [["opacity", ".85"]]], [".hover\\:brightness-110:hover", null, 4, [["--tw-brightness", "brightness(110%)"], ["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".hover\\:\\[filter\\:brightness\\(1\\.08\\)\\]:hover", null, 4, [["filter", "brightness(1.08)"]]], [".hover\\:after\\:bg-overlay-1:hover:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--overlay-1)"]]], [".focus\\:\\[outline\\:1px_solid_var\\(--accent\\)\\]:focus", null, 4, [["outline", "1px solid var(--accent)"]]], [".focus\\:outline-none:focus", null, 4, [["--tw-outline-style", "none"], ["outline-style", "none"]]], [".focus-visible\\:bg-accent:focus-visible", null, 4, [["background-color", "var(--accent)"]]], [".focus-visible\\:bg-surface-0:focus-visible", null, 4, [["background-color", "var(--surface-0)"]]], [".focus-visible\\:bg-surface-1:focus-visible", null, 4, [["background-color", "var(--surface-1)"]]], [".focus-visible\\:text-accent:focus-visible", null, 4, [["color", "var(--accent)"]]], [".focus-visible\\:text-fg:focus-visible", null, 4, [["color", "var(--text)"]]], [".focus-visible\\:text-panel-bg:focus-visible", null, 4, [["color", "var(--panel-bg)"]]], [".focus-visible\\:text-red:focus-visible", null, 4, [["color", "var(--red)"]]], [".focus-visible\\:text-yellow:focus-visible", null, 4, [["color", "var(--yellow)"]]], [".focus-visible\\:underline:focus-visible", null, 4, [["text-decoration-line", "underline"]]], [".focus-visible\\:opacity-100:focus-visible", null, 4, [["opacity", "1"]]], [".focus-visible\\:\\[outline\\:1px_solid_var\\(--accent\\)\\]:focus-visible", null, 4, [["outline", "1px solid var(--accent)"]]], [".focus-visible\\:\\[outline\\:1px_solid_var\\(--overlay-1\\)\\]:focus-visible", null, 4, [["outline", "1px solid var(--overlay-1)"]]], [".focus-visible\\:\\[outline\\:2px_solid_var\\(--accent\\)\\]:focus-visible", null, 4, [["outline", "2px solid var(--accent)"]]], [".focus-visible\\:outline:focus-visible, .focus-visible\\:outline-1:focus-visible", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus-visible\\:\\[outline-offset\\:-1px\\]:focus-visible", null, 4, [["outline-offset", "-1px"]]], [".focus-visible\\:\\[outline-offset\\:-2px\\]:focus-visible", null, 4, [["outline-offset", "-2px"]]], [".focus-visible\\:\\[outline-offset\\:2px\\]:focus-visible", null, 4, [["outline-offset", "2px"]]], [".focus-visible\\:outline-offset-1:focus-visible", null, 4, [["outline-offset", "1px"]]], [".focus-visible\\:outline-fg:focus-visible", null, 4, [["outline-color", "var(--text)"]]], [".focus-visible\\:after\\:bg-accent:focus-visible:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--accent)"]]], [".active\\:cursor-grabbing:active", null, 4, [["cursor", "grabbing"]]], [".active\\:bg-surface-1:active", null, 4, [["background-color", "var(--surface-1)"]]], [".active\\:text-fg:active", null, 4, [["color", "var(--text)"]]], [".active\\:after\\:bg-accent:active:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--accent)"]]], [".enabled\\:hover\\:bg-surface-1:enabled:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".enabled\\:hover\\:text-fg:enabled:hover", null, 4, [["color", "var(--text)"]]], [".disabled\\:cursor-default:disabled", null, 4, [["cursor", "default"]]], [".disabled\\:cursor-not-allowed:disabled", null, 4, [["cursor", "not-allowed"]]], [".disabled\\:cursor-not-allowed\\!:disabled", null, 4, [["cursor", "not-allowed", 1]]], [".disabled\\:cursor-wait:disabled", null, 4, [["cursor", "wait"]]], [".disabled\\:bg-transparent:disabled", null, 4, [["background-color", "#0000"]]], [".disabled\\:text-fg:disabled", null, 4, [["color", "var(--text)"]]], [".disabled\\:opacity-40:disabled", null, 4, [["opacity", ".4"]]], [".disabled\\:opacity-50:disabled", null, 4, [["opacity", ".5"]]], [".disabled\\:opacity-60:disabled", null, 4, [["opacity", ".6"]]], [".disabled\\:opacity-\\[0\\.45\\]:disabled", null, 4, [["opacity", ".45"]]], [".disabled\\:opacity-\\[0\\.55\\]:disabled", null, 4, [["opacity", ".55"]]], [":where(.app--mac-desktop) .in-\\[\\.app--mac-desktop\\]\\:pl-\\[84px\\]", null, 4, [["padding-left", "84px"]]], [".has-\\[\\:checked\\]\\:bg-surface-0:has(:checked)", null, 4, [["background-color", "var(--surface-0)"]]], [".has-\\[\\:checked\\]\\:text-fg:has(:checked)", null, 4, [["color", "var(--text)"]]], [".has-\\[\\:focus-visible\\]\\:bg-surface-0:has(:focus-visible)", null, 4, [["background-color", "var(--surface-0)"]]], ['.aria-disabled\\:cursor-not-allowed[aria-disabled="true"]', null, 4, [["cursor", "not-allowed"]]], ['.aria-disabled\\:opacity-40[aria-disabled="true"]', null, 4, [["opacity", ".4"]]], ['.aria-expanded\\:bg-surface-1[aria-expanded="true"]', null, 4, [["background-color", "var(--surface-1)"]]], ['.aria-expanded\\:opacity-100[aria-expanded="true"]', null, 4, [["opacity", "1"]]], [".motion-reduce\\:animate-none", ["(prefers-reduced-motion: reduce)"], 4, [["animation", "none"]]], [".max-\\[900px\\]\\:hidden", ["not all and (min-width: 900px)"], 4, [["display", "none"]]], [".max-\\[700px\\]\\:static", ["not all and (min-width: 700px)"], 4, [["position", "static"]]], [".max-\\[700px\\]\\:hidden", ["not all and (min-width: 700px)"], 4, [["display", "none"]]], [".max-\\[700px\\]\\:size-11", ["not all and (min-width: 700px)"], 4, [["width", "calc(var(--spacing) * 11)"], ["height", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:h-9", ["not all and (min-width: 700px)"], 4, [["height", "calc(var(--spacing) * 9)"]]], [".max-\\[700px\\]\\:h-12", ["not all and (min-width: 700px)"], 4, [["height", "calc(var(--spacing) * 12)"]]], [".max-\\[700px\\]\\:min-h-11", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:w-24", ["not all and (min-width: 700px)"], 4, [["width", "calc(var(--spacing) * 24)"]]], [".max-\\[700px\\]\\:min-w-11", ["not all and (min-width: 700px)"], 4, [["min-width", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:flex-1", ["not all and (min-width: 700px)"], 4, [["flex", "1"]]], [".max-\\[700px\\]\\:flex-\\[1_1_6rem\\]", ["not all and (min-width: 700px)"], 4, [["flex", "6rem"]]], [".max-\\[700px\\]\\:flex-\\[1_1_100\\%\\]", ["not all and (min-width: 700px)"], 4, [["flex", "100%"]]], [".max-\\[700px\\]\\:basis-56", ["not all and (min-width: 700px)"], 4, [["flex-basis", "calc(var(--spacing) * 56)"]]], [".max-\\[700px\\]\\:basis-full", ["not all and (min-width: 700px)"], 4, [["flex-basis", "100%"]]], [".max-\\[700px\\]\\:flex-wrap", ["not all and (min-width: 700px)"], 4, [["flex-wrap", "wrap"]]], [".max-\\[700px\\]\\:gap-y-2", ["not all and (min-width: 700px)"], 4, [["row-gap", "calc(var(--spacing) * 2)"]]], [".max-\\[700px\\]\\:bg-transparent", ["not all and (min-width: 700px)"], 4, [["background-color", "#0000"]]], [".min-\\[701px\\]\\:top-\\[10px\\]", ["(min-width: 701px)"], 4, [["top", "10px"]]], [".min-\\[701px\\]\\:left-auto", ["(min-width: 701px)"], 4, [["left", "auto"]]], [".min-\\[701px\\]\\:my-\\[3px\\]", ["(min-width: 701px)"], 4, [["margin-block", "3px"]]], [".min-\\[701px\\]\\:block", ["(min-width: 701px)"], 4, [["display", "block"]]], [".min-\\[701px\\]\\:hidden", ["(min-width: 701px)"], 4, [["display", "none"]]], [".min-\\[701px\\]\\:min-h-6", ["(min-width: 701px)"], 4, [["min-height", "calc(var(--spacing) * 6)"]]], [".min-\\[701px\\]\\:min-h-7", ["(min-width: 701px)"], 4, [["min-height", "calc(var(--spacing) * 7)"]]], [".min-\\[701px\\]\\:w-80", ["(min-width: 701px)"], 4, [["width", "calc(var(--spacing) * 80)"]]], [".min-\\[701px\\]\\:rounded-ui", ["(min-width: 701px)"], 4, [["border-radius", "var(--radius)"]]], [".min-\\[701px\\]\\:px-4", ["(min-width: 701px)"], 4, [["padding-inline", "calc(var(--spacing) * 4)"]]], [".min-\\[701px\\]\\:py-0", ["(min-width: 701px)"], 4, [["padding-block", "0"]]], [".min-\\[701px\\]\\:pr-\\[3px\\]", ["(min-width: 701px)"], 4, [["padding-right", "3px"]]], [".min-\\[701px\\]\\:pl-\\[11px\\]", ["(min-width: 701px)"], 4, [["padding-left", "11px"]]], [".min-\\[701px\\]\\:text-\\[12\\.5px\\]", ["(min-width: 701px)"], 4, [["font-size", "12.5px"]]], [".min-\\[701px\\]\\:text-\\[12px\\]", ["(min-width: 701px)"], 4, [["font-size", "12px"]]], [".min-\\[701px\\]\\:font-medium", ["(min-width: 701px)"], 4, [["--tw-font-weight", "var(--font-weight-medium)"], ["font-weight", "var(--font-weight-medium)"]]], [".min-\\[701px\\]\\:text-subtext-0", ["(min-width: 701px)"], 4, [["color", "var(--subtext-0)"]]], [".min-\\[900px\\]\\:inline", ["(min-width: 900px)"], 4, [["display", "inline"]]], [".\\@max-\\[600px\\]\\:h-\\[45\\%\\]", ["not (min-width: 600px)"], 4, [["height", "45%"]]], [".\\@max-\\[600px\\]\\:w-full", ["not (min-width: 600px)"], 4, [["width", "100%"]]], [".\\@max-\\[600px\\]\\:flex-col", ["not (min-width: 600px)"], 4, [["flex-direction", "column"]]], [".\\@max-\\[460px\\]\\:mx-1", ["not (min-width: 460px)"], 4, [["margin-inline", "var(--spacing)"]]], [".\\@max-\\[460px\\]\\:hidden", ["not (min-width: 460px)"], 4, [["display", "none"]]], [".\\@min-\\[461px\\]\\:flex", ["(min-width: 461px)"], 4, [["display", "flex"]]], [".pointer-coarse\\:opacity-100", ["(pointer: coarse)"], 4, [["opacity", "1"]]], [".max-\\[700px\\]\\:\\[\\&_button\\]\\:min-h-11 button", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".\\[\\&_pre\\]\\:m-\\[0\\.2rem_0_0\\.3rem_1\\.2rem\\] pre", null, 4, [["margin", ".2rem 0 .3rem 1.2rem"]]], [".\\[\\&_pre\\]\\:max-h-72 pre", null, 4, [["max-height", "calc(var(--spacing) * 72)"]]], [".\\[\\&_pre\\]\\:overflow-auto pre", null, 4, [["overflow", "auto"]]], [".\\[\\&_pre\\]\\:rounded-ui pre", null, 4, [["border-radius", "var(--radius)"]]], [".\\[\\&_pre\\]\\:bg-surface-0 pre", null, 4, [["background-color", "var(--surface-0)"]]], [".\\[\\&_pre\\]\\:p-2 pre", null, 4, [["padding", "calc(var(--spacing) * 2)"]]], [".\\[\\&_pre\\]\\:text-\\[0\\.78rem\\] pre", null, 4, [["font-size", ".78rem"]]], [".\\[\\&_pre\\]\\:\\[overflow-wrap\\:anywhere\\] pre", null, 4, [["overflow-wrap", "anywhere"]]], [".\\[\\&_pre\\]\\:whitespace-pre-wrap pre", null, 4, [["white-space", "pre-wrap"]]], [".\\[\\&_pre\\]\\:text-fg pre, .\\[\\&_strong\\]\\:text-fg strong", null, 4, [["color", "var(--text)"]]], [".\\[\\&_summary\\]\\:cursor-pointer summary", null, 4, [["cursor", "pointer"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:bg-surface-1:hover:not(:disabled)", null, 4, [["background-color", "var(--surface-1)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-accent:hover:not(:disabled)", null, 4, [["color", "var(--accent)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-fg:hover:not(:disabled)", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-red:hover:not(:disabled)", null, 4, [["color", "var(--red)"]]], [".\\[\\&\\:not\\(\\:has\\(\\[data-setting-row\\]\\)\\)\\>\\[data-none\\]\\]\\:block:not(:has([data-setting-row])) > [data-none]", null, 4, [["display", "block"]]], [".\\[\\&\\>\\*\\]\\:min-h-0 > *", null, 4, [["min-height", "0"]]], [".\\[\\&\\>\\*\\]\\:min-w-0 > *", null, 4, [["min-width", "0"]]], [".\\[\\&\\>\\*\\]\\:flex-1 > *", null, 4, [["flex", "1"]]], [".\\[\\&\\>\\*\\]\\:shrink-0 > *", null, 4, [["flex-shrink", "0"]]], [".\\[\\&\\>li\\]\\:text-\\[0\\.85rem\\] > li", null, 4, [["font-size", ".85rem"]]], [".\\[\\&\\>li\\]\\:leading-\\[1\\.5\\] > li", null, 4, [["--tw-leading", "1.5"], ["line-height", "1.5"]]], [".\\[\\&\\>li\\]\\:text-fg > li", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\>summary\\]\\:flex > summary", null, 4, [["display", "flex"]]], [".\\[\\&\\>summary\\]\\:cursor-pointer > summary", null, 4, [["cursor", "pointer"]]], [".\\[\\&\\>summary\\]\\:list-none > summary", null, 4, [["list-style-type", "none"]]], [".\\[\\&\\>summary\\]\\:items-center > summary", null, 4, [["align-items", "center"]]], [".\\[\\&\\>summary\\]\\:gap-\\[0\\.4rem\\] > summary", null, 4, [["gap", ".4rem"]]], [".\\[\\&\\>summary\\]\\:rounded-ui > summary", null, 4, [["border-radius", "var(--radius)"]]], [".\\[\\&\\>summary\\]\\:px-\\[0\\.4rem\\] > summary", null, 4, [["padding-inline", ".4rem"]]], [".\\[\\&\\>summary\\]\\:py-\\[0\\.25rem\\] > summary", null, 4, [["padding-block", ".25rem"]]], [".\\[\\&\\>summary\\]\\:select-none > summary", null, 4, [["-webkit-user-select", "none"], ["user-select", "none"]]], [".\\[\\&\\>summary\\]\\:before\\:inline-block > summary:before", null, 4, [["content", "var(--tw-content)"], ["display", "inline-block"]]], [".\\[\\&\\>summary\\]\\:before\\:size-\\[0\\.4rem\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["width", ".4rem"], ["height", ".4rem"]]], [".\\[\\&\\>summary\\]\\:before\\:shrink-0 > summary:before", null, 4, [["content", "var(--tw-content)"], ["flex-shrink", "0"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[transform\\:rotate\\(-45deg\\)\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transform", "rotate(-45deg)"]]], [".\\[\\&\\>summary\\]\\:before\\:content-\\[\\'\\'\\] > summary:before", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[border-bottom\\:1\\.3px_solid_currentColor\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["border-bottom", "1.3px solid"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[border-right\\:1\\.3px_solid_currentColor\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["border-right", "1.3px solid"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[transition\\:transform_0\\.15s_ease\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transition", "transform .15s"]]], [".\\[\\&\\>summary\\:hover\\]\\:bg-surface-1 > summary:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".\\[\\&\\>summary\\:hover\\]\\:text-fg > summary:hover", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\[open\\]\\>summary\\]\\:before\\:\\[transform\\:rotate\\(45deg\\)\\][open] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transform", "rotate(45deg)"]]], [".app--mobile .\\[\\.app--mobile_\\&\\]\\:min-h-11", null, 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".app--mobile .\\[\\.app--mobile_\\&\\]\\:min-h-\\[44px\\]", null, 4, [["min-height", "44px"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-h-11", ["(max-width: 460px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-h-\\[2\\.5rem\\]", ["(max-width: 460px)"], 4, [["min-height", "2.5rem"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-\\[1_1_100\\%\\]", ["(max-width: 460px)"], 4, [["flex", "100%"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:grid-cols-\\[1fr\\]", ["(max-width: 460px)"], 4, [["grid-template-columns", "1fr"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-col", ["(max-width: 460px)"], 4, [["flex-direction", "column"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:items-start", ["(max-width: 460px)"], 4, [["align-items", "flex-start"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:\\[border-right\\:none\\]", ["(max-width: 460px)"], 4, [["border-right", "none"]]], [".\\[\\@container\\(max-width\\:700px\\)\\]\\:ml-\\[5\\.2rem\\]", ["(max-width: 700px)"], 4, [["margin-left", "5.2rem"]]], [".\\[\\@container\\(max-width\\:700px\\)\\]\\:grid-cols-\\[2\\.1rem_2\\.1rem_0\\.8rem_minmax\\(0\\,1fr\\)\\]", ["(max-width: 700px)"], 4, [["grid-template-columns", "2.1rem 2.1rem .8rem minmax(0, 1fr)"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:static", ["(hover: none)"], 4, [["position", "static"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:bg-transparent", ["(hover: none)"], 4, [["background-color", "#0000"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:opacity-60", ["(hover: none)"], 4, [["opacity", ".6"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:opacity-100", ["(hover: none)"], 4, [["opacity", "1"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:h-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["height", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:min-h-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["min-height", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:w-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["width", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:min-w-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["min-width", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:px-\\[0\\.65rem\\]", ["(max-width: 700px)"], 4, [["padding-inline", ".65rem"]]], ["div:hover > .\\[div\\:hover\\>\\&\\]\\:opacity-100", null, 4, [["opacity", "1"]]], [":root", null, 1e3, [["color-scheme", "dark"], ["--scrollbar-size", "6px"], ["--accent", "#c8c8c8"], ["--panel-bg", "#161616"], ["--surface-0", "#262626"], ["--surface-1", "#333"], ["--surface-dim", "#1c1c1c"], ["--backdrop", "#050505"], ["--overlay-0", "#3a3a3a"], ["--overlay-1", "#9b9b9b"], ["--text", "#d8d8d8"], ["--subtext-0", "#9b9b9b"], ["--mauve", "#a993c9"], ["--green", "#7fb685"], ["--yellow", "#d3b46a"], ["--red", "#df8c8c"], ["--blue", "#7aa2d7"], ["--teal", "#7fb8b8"], ["--peach", "#d39a6a"], ["--bg", "var(--panel-bg)"], ["--surface", "var(--surface-0)"], ["--surface-alt", "var(--surface-1)"], ["--border", "var(--overlay-0)"], ["--muted", "var(--subtext-0)"], ["--danger", "var(--red)"], ["--radius", "8px"], ["--radius-pane", "8px"], ["accent-color", "var(--accent)"], ["--font-ui", '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'], ["--font-mono", `ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono",
    monospace`], ["font-family", "var(--font-ui)"]]], ["code, pre, kbd, samp", null, 1e3, [["font-family", "var(--font-mono)"]]], ["*", null, 1e3, [["box-sizing", "border-box"]]], ["html, body, #root", null, 1e3, [["height", "100%"], ["margin", "0"]]], ["html", null, 1e3, [["overscroll-behavior", "none"], ["--shell-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--shell-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--shell-bg", "color-mix(in srgb, var(--panel-bg) 86%, transparent)"]]], ["html", null, 1e3, [["--backdrop-bg", "var(--backdrop)"], ["--card-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--backdrop-bg", "var(--backdrop)"]]], ["html[data-glass]", null, 1e3, [["--backdrop-bg", "color-mix(in srgb, var(--backdrop) 86%, transparent)"]]], ["html[data-glass]", null, 1e3, [["--card-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--card-bg", "color-mix(in srgb, var(--panel-bg) 86%, transparent)"]]], ['body:has(.app--cards, .app--mobile), .app--cards .dock-area:has([data-testid="split-canvas"]:not([data-split="0"]))', null, 1e3, [["background", "var(--backdrop-bg)"]]], ["body", null, 1e3, [["background", "var(--shell-bg)"], ["color", "var(--text)"], ["overscroll-behavior", "none"], ["-webkit-tap-highlight-color", "transparent"], ["line-height", "1.3"]]], [".app", null, 1e3, [["flex-direction", "column"], ["height", "100dvh"], ["display", "flex"]]], [".app--mobile", null, 1e3, [["inset", "var(--visible-top, 0px) 0 auto 0"], ["height", "var(--visible-height, 100dvh)"], ["position", "fixed"]]], [".mobile-drawer-backdrop", null, 1e3, [["animation", ".15s ease-out mobile-fade"]]], [".mobile-drawer--left", null, 1e3, [["animation", ".2s cubic-bezier(.2, .8, .2, 1) mobile-slide-left"]]], [".mobile-drawer--right", null, 1e3, [["animation", ".2s cubic-bezier(.2, .8, .2, 1) mobile-slide-right"]]], [".mobile-sheet", null, 1e3, [["animation", ".22s cubic-bezier(.2, .8, .2, 1) mobile-rise"]]], [".mobile-drawer-backdrop, .mobile-drawer, .mobile-sheet", ["(prefers-reduced-motion: reduce)"], 1e3, [["animation", "none"]]], [".layout-drawer", null, 1e3, [["transform", "translateX(var(--float-hide, 0))"], ["transition", "transform .18s"]]], [".layout-drawer:hover, .layout-drawer:focus-within", null, 1e3, [["--float-hide", "0px"]]], [".dockview-theme-perch", null, 1e3, [["--dv-color-abyss-dark", "var(--panel-bg)"], ["--dv-color-abyss", "var(--surface-0)"], ["--dv-color-abyss-light", "var(--surface-1)"], ["--dv-color-abyss-lighter", "var(--overlay-0)"], ["--dv-color-abyss-accent", "var(--accent)"], ["--dv-color-abyss-primary-text", "var(--text)"], ["--dv-color-abyss-secondary-text", "var(--subtext-0)"], ["--dv-group-view-background-color", "var(--panel-bg)"], ["--dv-tabs-and-actions-container-background-color", "var(--surface-0)"], ["--dv-activegroup-visiblepanel-tab-background-color", "var(--panel-bg)"], ["--dv-activegroup-hiddenpanel-tab-background-color", "var(--surface-0)"], ["--dv-inactivegroup-visiblepanel-tab-background-color", "var(--panel-bg)"], ["--dv-inactivegroup-hiddenpanel-tab-background-color", "var(--surface-0)"], ["--dv-tab-divider-color", "var(--overlay-0)"], ["--dv-activegroup-visiblepanel-tab-color", "var(--text)"], ["--dv-activegroup-hiddenpanel-tab-color", "var(--subtext-0)"], ["--dv-inactivegroup-visiblepanel-tab-color", "var(--subtext-0)"], ["--dv-inactivegroup-hiddenpanel-tab-color", "var(--subtext-0)"], ["--dv-separator-border", "var(--overlay-0)"], ["--dv-paneview-header-border-color", "var(--overlay-0)"], ["--dv-tabs-and-actions-container-font-size", ".82rem"], ["--dv-tabs-and-actions-container-height", "2.1rem"]]], [".dockview-theme-perch .dv-tabs-and-actions-container", null, 1e3, [["z-index", "1"], ["position", "relative"]]], [".pane-tab", null, 1e3, [["align-items", "center"], ["width", "100%"], ["height", "100%"], ["display", "flex"]]], [".pane-tab__agent-badge", null, 1e3, [["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["flex-shrink", "0"], ["margin-right", ".4rem"], ["font-size", ".78em"]]], ['.pane-tab[data-testid="pane-tab-chat"] .dv-default-tab-action', null, 1e3, [["display", "none"]]], [".dockview-group-action", null, 1e3, [["border-radius", "var(--radius)"], ["width", "1.5rem"], ["height", "1.5rem"], ["color", "var(--subtext-0)"], ["cursor", "pointer"], ["background", "none"], ["border", "none"], ["justify-content", "center"], ["align-self", "center"], ["align-items", "center"], ["margin", "0 .15rem"], ["font-size", "1rem"], ["line-height", "1"], ["transition", "color .1s, background .1s"], ["display", "flex"]]], [".dockview-group-action:hover", null, 1e3, [["color", "var(--text)"], ["background", "var(--surface-1)"]]], [".dockview-theme-perch .dv-view-container > .dv-view:has(.dv-inactive-group)", ["(max-width: 700px)"], 1e3, [["display", "none"]]], [".dockview-theme-perch .dv-view-container > .dv-view:has(.dv-active-group)", ["(max-width: 700px)"], 1e3, [["width", "100%", 1], ["left", "0", 1]]], [".chat", null, 1e3, [["isolation", "isolate"], ["flex-direction", "column"], ["flex", "1"], ["height", "100%"], ["min-height", "0"], ["display", "flex"]]], [".message__markdown p", null, 1e3, [["margin", "0 0 .5em"]]], [".message__markdown p:last-child", null, 1e3, [["margin-bottom", "0"]]], [".message__markdown h1, .message__markdown h2, .message__markdown h3, .message__markdown h4", null, 1e3, [["margin", ".6em 0 .3em"], ["line-height", "1.25"]]], [".message__markdown h1", null, 1e3, [["font-size", "1.25em"]]], [".message__markdown h2", null, 1e3, [["font-size", "1.12em"]]], [".message__markdown h3", null, 1e3, [["font-size", "1em"]]], [".message__markdown > * + *", null, 1e3, [["margin-top", ".5em"]]], [".message__markdown table, .md-table", null, 1e3, [["border-collapse", "separate"], ["border-spacing", "0"], ["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["max-width", "100%"], ["margin", ".5em 0"], ["font-size", ".92em"], ["display", "block"], ["overflow-x", "auto"]]], [".md-table", null, 1e3, [["width", "100%"], ["margin", "0"], ["display", "table"]]], [".message__markdown th, .message__markdown td, .md-table th, .md-table td", null, 1e3, [["text-align", "left"], ["vertical-align", "top"], ["border-bottom", "1px solid var(--surface-1)"], ["padding", ".35em .75em"]]], [".message__markdown th, .md-table th", null, 1e3, [["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["background", "var(--surface-1)"], ["font-weight", "600"]]], [".message__markdown tbody tr:last-child td, .md-table tbody tr:last-child td", null, 1e3, [["border-bottom", "0"]]], [".message__markdown tbody tr:hover td, .md-table tbody tr:hover td", null, 1e3, [["background", "var(--surface-1)"]]], [".md-table caption", null, 1e3, [["text-align", "left"], ["color", "var(--subtext-0)"], ["padding", ".4em .75em"]]], [".md-code", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["overflow", "hidden"]]], [".md-code__bar", null, 1e3, [["color", "var(--subtext-0)"], ["background", "var(--surface-1)"], ["justify-content", "space-between"], ["align-items", "center"], ["padding", ".1rem .4rem .1rem .75rem"], ["font-size", ".75em"], ["display", "flex"]]], [".message__markdown .md-code pre", null, 1e3, [["background", "none"], ["border-radius", "0"], ["margin", "0"]]], [".hl-keyword", null, 1e3, [["color", "var(--mauve)"]]], [".hl-string", null, 1e3, [["color", "var(--green)"]]], [".hl-number", null, 1e3, [["color", "var(--peach)"]]], [".hl-function", null, 1e3, [["color", "var(--blue)"]]], [".hl-type", null, 1e3, [["color", "var(--yellow)"]]], [".hl-tag", null, 1e3, [["color", "var(--teal)"]]], [".hl-comment", null, 1e3, [["color", "var(--overlay-1)"], ["font-style", "italic"]]], [".message__markdown ul, .message__markdown ol", null, 1e3, [["margin", ".3em 0 .5em 1.3em"], ["padding", "0"]]], [".message__markdown li", null, 1e3, [["margin-bottom", ".2em"]]], [".message__markdown code", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", ".25rem"], ["padding", ".1em .35em"], ["font-family", "ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace"], ["font-size", ".88em"]]], [".message__markdown pre", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["margin", ".4em 0"], ["padding", ".6rem .75rem"], ["position", "relative"], ["overflow-x", "auto"]]], [".message__markdown pre code", null, 1e3, [["background", "none"], ["border", "none"], ["padding", "0"], ["font-size", ".85em"]]], [".message__markdown a", null, 1e3, [["color", "var(--accent)"], ["text-decoration", "underline"]]], [".message__markdown blockquote", null, 1e3, [["border-left", "3px solid var(--overlay-0)"], ["color", "var(--subtext-0)"], ["margin", ".4em 0"], ["padding", ".1em .6em"]]], [".message__markdown hr", null, 1e3, [["border", "none"], ["border-top", "1px solid var(--overlay-0)"], ["margin", ".75em 0"]]], [".file-markdown", null, 1e3, [["overflow-wrap", "anywhere"]]], [".file-markdown img", null, 1e3, [["max-width", "100%"]]], [".file-markdown table", null, 1e3, [["border-collapse", "collapse"], ["margin", ".4em 0"], ["display", "block"], ["overflow-x", "auto"]]], [".file-markdown th, .file-markdown td", null, 1e3, [["border", "1px solid var(--overlay-0)"], ["padding", ".2em .5em"]]], [".file-markdown .md-placeholder", null, 1e3, [["color", "var(--subtext-0)"], ["border", "1px dashed var(--overlay-0)"], ["border-radius", ".25rem"], ["padding", ".05em .35em"], ["font-size", ".9em"]]], [".terminal", null, 1e3, [["min-width", "0"], ["min-height", "0"], ["padding", "var(--terminal-padding, 0)"], ["opacity", "var(--terminal-opacity, 1)"], ["flex", "1"], ["display", "flex"], ["position", "relative"]]], [".terminal__surface", null, 1e3, [["flex", "1"], ["min-width", "0"], ["min-height", "0"], ["overflow", "hidden"]]], [".terminal__surface .xterm", null, 1e3, [["height", "100%"]]], [".terminal__surface .xterm:not(.allow-transparency) .xterm-viewport", null, 1e3, [["background-color", "#0000"]]], [".terminal__surface .xterm-scrollable-element", null, 1e3, [["position", "static", 1]]], [".terminal__surface .xterm-decoration-overview-ruler, .no-pane-scrollbars .terminal__surface .xterm-scrollable-element > .xterm-scrollbar", null, 1e3, [["display", "none"]]], [".terminal--persistent", null, 1e3, [["flex-direction", "column"]]], [".terminal__toolbar", null, 1e3, [["color", "var(--subtext-0)"], ["align-items", "center"], ["gap", ".5rem"], ["padding", ".25rem 1.5rem .25rem .5rem"], ["font-size", ".8rem"], ["display", "flex"]]], [".terminal__toolbar button", null, 1e3, [["border-radius", "var(--radius)"], ["min-height", "32px"], ["color", "var(--text)"], ["background", "var(--surface-0)"], ["border", "0"], ["padding", ".25rem .5rem"]]], [".terminal__toolbar--overlay", null, 1e3, [["z-index", "2"], ["border-radius", "var(--radius)"], ["background", "var(--surface-1)"], ["padding", ".2rem .3rem .2rem .6rem"], ["position", "absolute"], ["top", ".4rem"], ["right", ".9rem"], ["box-shadow", "0 2px 8px #00000040"]]], [".terminal__connection", null, 1e3, [["margin-right", "auto"]]], [".terminal__toolbar button:disabled", null, 1e3, [["opacity", ".5"]]], [".terminal__notice", null, 1e3, [["color", "var(--subtext-0)"], ["padding", ".75rem"], ["font-size", ".85rem"]]], [".app--mobile .terminal__toolbar button", null, 1e3, [["min-height", "44px"]]], [".app--mobile .terminal__connection", null, 1e3, [["display", "none"]]], [".app--mobile .terminal__toolbar", null, 1e3, [["padding-right", ".5rem"]]], [".terminal__exited", null, 1e3, [["background", "var(--surface-1)"], ["border-radius", "var(--radius)"], ["color", "var(--subtext-0)"], ["padding", ".35rem .75rem"], ["font-size", ".85rem"], ["position", "absolute"], ["bottom", ".75rem"], ["left", "50%"], ["transform", "translateX(-50%)"]]], [".terminal__exited--cli", null, 1e3, [["background", "var(--panel-bg)"], ["flex-direction", "column"], ["align-items", "center"], ["gap", ".6rem"], ["padding", ".9rem 1.1rem"], ["display", "flex"], ["top", "50%"], ["bottom", "auto"], ["transform", "translate(-50%, -50%)"], ["box-shadow", "0 6px 24px #00000059"]]], [".terminal__exited-actions", null, 1e3, [["gap", ".5rem"], ["display", "flex"]]], [".terminal__cli-error", null, 1e3, [["background", "var(--red)"], ["position", "absolute"], ["bottom", ".75rem"], ["left", "50%"], ["transform", "translateX(-50%)"]]], [".terminal__cli-error", null, 1e3, [["background", "color-mix(in srgb, var(--red) 20%, var(--panel-bg))"]]], [".terminal__cli-error", null, 1e3, [["border-radius", "var(--radius)"], ["color", "var(--red)"], ["text-align", "center"], ["white-space", "pre-wrap"], ["word-break", "break-word"], ["max-width", "90%"], ["padding", ".35rem .75rem"], ["font-size", ".85rem"]]], [".mobile-pane-shell__content > .chat, .mobile-pane-shell__content > .terminal, .mobile-pane-shell__content > .workspace-files, .mobile-pane-shell__content > .workspace-git", null, 1e3, [["flex", "1"], ["width", "100%"], ["min-width", "0"], ["height", "100%"], ["min-height", "0"]]], [".terminal__host", null, 1e3, [["width", "100%"], ["height", "100%"], ["overflow", "hidden"]]], [".workspace-git", null, 1e3, [["--git-border", "var(--overlay-0)"]]], [".workspace-git", null, 1e3, [["--git-border", "color-mix(in srgb, var(--overlay-0) 72%, transparent)"]]], [".workspace-git", null, 1e3, [["--git-muted", "var(--subtext-0)"], ["width", "100%"], ["min-width", "0"], ["height", "100%"], ["min-height", "0"], ["color", "var(--text)"], ["background", "var(--workspace-tools-bg, var(--panel-bg))"], ["flex-direction", "column"], ["font-size", ".78rem"], ["display", "flex"], ["position", "relative"], ["overflow", "hidden"], ["container-type", "inline-size"]]], [".workspace-git button, .workspace-git input, .workspace-git textarea", null, 1e3, [["font", "inherit"]]], [".workspace-git button", null, 1e3, [["cursor", "pointer"]]], ['.workspace-git button:focus-visible, .workspace-git input:focus-visible, .workspace-git textarea:focus-visible, .workspace-git [role="button"]:focus-visible', null, 1e3, [["outline", "2px solid var(--accent)"], ["outline-offset", "1px"]]], [".workspace-git__diff", null, 1e3, [["container-type", "inline-size"]]], [".workspace-git__line-comment-thread", null, 1e3, [["max-width", "max(0px, min(42rem, 100cqi - 6.9rem))"], ["position", "sticky"], ["left", "0"]]], [".workspace-git__comment-composer", null, 1e3, [["max-width", "max(0px, 100cqi - 1.4rem)"], ["position", "sticky"], ["left", "0"]]], [".workspace-git__line-comment-thread", ["(max-width: 700px)"], 1e3, [["max-width", "max(0px, 100cqi - 5.6rem)"]]], [".dockview-group-action--split-session", null, 1e3, [["font-size", "13px"]]], [".session-split-popover", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["background", "var(--surface-1)"], ["border-radius", "var(--radius)"], ["box-shadow", "0 8px 24px rgba(0, 0, 0, 0.45)"], ["padding", "4px"], ["font-size", "12.5px"], ["color", "var(--text)"], ["overflow", "hidden"]]], [".session-split-popover__header", null, 1e3, [["padding", "6px 8px 4px"], ["font-size", "11px"], ["text-transform", "uppercase"], ["letter-spacing", "0.04em"], ["color", "var(--subtext-0)"]]], [".session-split-popover__empty", null, 1e3, [["padding", "8px"], ["color", "var(--subtext-0)"]]], [".session-split-popover__list", null, 1e3, [["overflow-y", "auto"]]], [".session-split-popover__item", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["align-items", "flex-start"], ["gap", "1px"], ["width", "100%"], ["padding", "6px 8px"], ["border", "none"], ["border-radius", "4px"], ["background", "transparent"], ["color", "inherit"], ["text-align", "left"], ["cursor", "grab"]]], [".session-split-popover__item:hover", null, 1e3, [["background", "var(--surface-0)"]]], [".session-split-popover__item-title", null, 1e3, [["font-weight", "500"], ["white-space", "nowrap"], ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["max-width", "100%"]]], [".session-split-popover__item-cwd", null, 1e3, [["font-size", "11px"], ["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["max-width", "100%"]]], [".session-split-popover__item-badge", null, 1e3, [["align-self", "flex-end"], ["font-size", "10px"], ["color", "var(--accent)"], ["margin-top", "-14px"]]], [".inactive-session-pane", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["align-items", "center"], ["justify-content", "center"], ["gap", "10px"], ["height", "100%"], ["padding", "24px"], ["text-align", "center"], ["color", "var(--subtext-0)"]]], [".inactive-session-pane__title", null, 1e3, [["font-size", "14px"], ["font-weight", "500"], ["color", "var(--text)"]]], [".inactive-session-pane__cwd", null, 1e3, [["font-size", "12px"], ["color", "var(--subtext-0)"], ["word-break", "break-all"]]], [".inactive-session-pane__note", null, 1e3, [["font-size", "12px"], ["max-width", "320px"], ["line-height", "1.5"]]], [".inactive-session-pane__switch", null, 1e3, [["margin-top", "4px"], ["padding", "6px 14px"], ["border-radius", "var(--radius)"], ["border", "0"], ["background", "var(--surface-0)"], ["color", "var(--text)"], ["cursor", "pointer"], ["font-size", "12.5px"]]], [".inactive-session-pane__switch:hover", null, 1e3, [["background", "var(--surface-1)"]]]], skipped: { "@supports evaluated false": 2, "@keyframes": 9 }, digest: "4691786dd20a9d34" };
//! The app's compiled stylesheet as a table (`build.mjs` writes it from Vite + Tailwind's output and bundles it as
//! `virtual:perch-css-table`), parsed once on first use.
const dl = globalThis[Symbol.for("perch.styleSheets")] ??= /* @__PURE__ */ new Map();
let nr = null;
function Cp() {
  return nr || (nr = ul.digest && dl.get(ul.digest) || new tv(ul), ul.digest && !dl.has(ul.digest) && (dl.size >= 4 && dl.delete(dl.keys().next().value), dl.set(ul.digest, nr)), nr);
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
bb((n, a) => Cp().readsStateAbove(n, a));
let ua = hl.NoEventPriority;
function Kv(n, a) {
  const r = /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)]);
  for (const i of r) {
    if (i === "children") continue;
    const s = n[i], c = a[i];
    if (!(s === c || typeof s == "function" && typeof c == "function") && !(i === "style" && s && c && typeof s == "object" && typeof c == "object" && [.../* @__PURE__ */ new Set([...Object.keys(s), ...Object.keys(c)])].every((d) => s[d] === c[d])))
      return !0;
  }
  return !1;
}
const Qv = (n) => !n.props.disabled && (/^(button|input|select|textarea)$/.test(n.tagName) || n.tagName === "a" && n.props.href != null || n.props.tabIndex != null);
function gm(n, a) {
  for (const r of pb(a.dangerouslySetInnerHTML?.__html, n.ownerDocument) ?? []) n.appendChild(r);
  return n;
}
const Mp = {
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
  createInstance: (n, a, r) => gm(new se(n, a, r.ownerDocument), a),
  createTextInstance: (n, a) => new rs(n),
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
    if (n.props = i, n.inline) for (const s of Object.keys(n.inline)) r.style?.[s] !== i.style?.[s] && delete n.inline[s];
    if (r.dangerouslySetInnerHTML?.__html !== i.dangerouslySetInnerHTML?.__html) {
      for (const s of [...n.childNodes]) n.removeChild(s);
      gm(n, i);
    }
    r.open !== i.open && delete n.opened, Kv(r, i) && n.touch();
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
    ua = n;
  },
  getCurrentUpdatePriority: () => ua,
  resolveUpdatePriority: () => ua !== hl.NoEventPriority ? ua : hl.DefaultEventPriority,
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
let Se = mp(Mp), yc = 0;
function bm() {
  Se.isAlreadyRendering() && (Ub.unstable_recoverFromCut?.(), Se = mp(Mp), yc += 1, ua = hl.NoEventPriority);
}
const xr = (n, a, r = null) => Se.createPortal(n, a, null, r), Xv = {
  click: "onClick",
  dblclick: "onDoubleClick",
  contextmenu: "onContextMenu",
  mousedown: "onMouseDown",
  mouseup: "onMouseUp",
  mousemove: "onMouseMove",
  mouseenter: "onMouseEnter",
  mouseleave: "onMouseLeave",
  pointerdown: "onPointerDown",
  pointerup: "onPointerUp",
  pointermove: "onPointerMove",
  pointercancel: "onPointerCancel",
  pointerenter: "onPointerEnter",
  pointerleave: "onPointerLeave",
  keydown: "onKeyDown",
  keyup: "onKeyUp",
  focus: "onFocus",
  blur: "onBlur",
  input: "onInput",
  change: "onChange",
  submit: "onSubmit",
  scroll: "onScroll",
  paste: "onPaste",
  drop: "onDrop"
}, vm = (n, a) => ({
  files: n,
  items: n.map((r) => ({ kind: "file", type: r.type, getAsFile: () => r })),
  types: [...n.length ? ["Files"] : [], ...a ? ["text/plain"] : []],
  getData: (r) => /^text(\/plain)?$/i.test(r) ? a : ""
}), Zv = /* @__PURE__ */ new Set(["click", "dblclick", "mousedown", "mouseup"]), Jv = /* @__PURE__ */ new Set(["scroll", "mouseenter", "mouseleave", "pointerenter", "pointerleave"]), $v = /* @__PURE__ */ new Set(["button", "input", "select", "textarea", "fieldset"]), Wv = (n) => {
  for (let a = n; a instanceof se; a = a.parentNode) if (a.props.disabled && $v.has(a.tagName)) return !0;
  return !1;
};
class ym {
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
function ra(n, a, r) {
  a.currentTarget = n;
  for (const { type: i, listener: s, capture: c } of [...n.listeners ?? []])
    i === a.type && c === r && s.call(n, a);
  if (n instanceof se) {
    const i = Xv[a.type], s = i && n.props[r ? `${i}Capture` : i];
    typeof s == "function" && s(a);
  }
}
function d_(n, a, r = {}) {
  const { document: i, window: s, globals: c } = wb(n), f = new se("div", { id: "root", style: r.container ?? {} }, i);
  i.body.appendChild(f);
  const d = [];
  let p = null;
  const b = () => [i, s].map((h) => h.listeners.map((x) => `${x.type}:${x.capture}`).sort().join(",")).join("|");
  let v = "";
  const g = {}, y = `m${Math.random().toString(36).slice(2, 10)}:`;
  let k = 0, T = -1;
  i.measureKey = (h) => y + h.id, i.stale = () => T !== k, i.computed = (h) => {
    if (!g.cascade || !g.top) return null;
    const x = [];
    for (let E = h; E instanceof se && E !== i.body; E = E.parentNode) x.unshift(E);
    let N = g.top;
    for (const E of x) N = g.cascade.compute(E, N);
    return N.values;
  };
  const z = () => (k += 1, p = Vv(i, n, Cp(), g, r.names), v = b(), n.render?.(p), p);
  bm();
  const C = yc, G = () => (bm(), C === yc), S = () => {
    G() && (Se.flushPassiveEffects(), Se.flushSyncWork(), b() !== v && (v = b(), p.document_events = Tp(i)));
  };
  i.afterCommit = z, i.chooseFiles = (h) => {
    h.props.disabled || Promise.resolve(i.perch?.pickFiles?.(!!h.props.multiple)).then((x) => {
      if (!(!x?.length || !G())) {
        h.picked = x;
        try {
          w.dispatch(h, "change", {});
        } finally {
          delete h.picked;
        }
      }
    }, (x) => {
      G() && n.error?.(x);
    });
  };
  const Q = (h) => {
    d.push(h), n.error?.(h);
  }, Y = Se.createContainer(f, hl.ConcurrentRoot, null, !1, null, "", Q, Q, Q, null);
  Se.updateContainerSync(D.createElement(a, r.props ?? {}), Y, null, null), Se.flushSyncWork(), S();
  const J = (h) => {
    const x = (N) => {
      if (N.id === h) return N;
      for (const E of N.children) {
        const M = x(E);
        if (M) return M;
      }
      return null;
    };
    return x(i.documentElement);
  }, I = (h) => {
    if (!G()) return;
    const x = ua;
    ua = hl.DiscreteEventPriority;
    try {
      return h();
    } finally {
      ua = x, Se.flushSyncWork(), S();
    }
  }, w = {
    document: i,
    window: s,
    /** What `window`, `document` and `localStorage` read while this screen runs (`dom.mjs`'s `GLOBALS`). */
    globals: c,
    container: f,
    errors: d,
    /** The latest description (after the last commit or state change). */
    get description() {
      return p;
    },
    describe: z,
    /** Runs a DOM event of `type` at node `id`; false when the node is gone. */
    dispatch(h, x, N = {}) {
      const E = typeof h == "string" ? J(h) : h;
      if (!E || Zv.has(x) && Wv(E)) return !1;
      const M = new ym(x, N, E), B = [];
      for (let R = E; R; R = Jv.has(x) ? null : R.parentNode) B.push(R);
      const X = [...B, i, s];
      I(() => {
        for (let R = X.length - 1; R > 0 && !M.propagationStopped; R--) ra(X[R], M, !0);
        M.propagationStopped || (ra(E, M, !0), M.propagationStopped || ra(E, M, !1));
        for (let R = 1; R < X.length && !M.propagationStopped; R++) ra(X[R], M, !1);
      });
      const W = x === "click" && !M.defaultPrevented ? fc(E) : null;
      if (W && w.dispatch(W, "submit", {}), x === "click" && !M.defaultPrevented) {
        const R = E.closest?.("summary"), j = R?.parentElement;
        j?.tagName === "details" && j.children.find((V) => V.tagName === "summary") === R && (j.opened = !j.open, j.touch(), z());
      }
      if (x === "click" && !M.defaultPrevented)
        for (let R = E; R; R = R.parentNode) {
          if (R.tagName !== "a") continue;
          const j = R.props?.href;
          typeof j == "string" && /^https:\/\/\S+$/.test(j) && n.openLink?.(j);
          break;
        }
      return !M.defaultPrevented;
    },
    /** A press outside an overlay, as the page's document and window hear it: `id` (else the body) is the event's
     * target, but only listeners on `document` and `window` run. The element's own handlers wait for its own press,
     * which follows (GPUI calls an outside listener first), so they run once. */
    dispatchOutside(h, x, N = {}) {
      const E = new ym(x, N, (typeof h == "string" ? J(h) : h) ?? i.body);
      I(() => {
        ra(s, E, !0), E.propagationStopped || ra(i, E, !0), E.propagationStopped || ra(i, E, !1), E.propagationStopped || ra(s, E, !1);
      });
    },
    /** Whether the source listens for `type` on `window` or `document` (a page recording a key press does). */
    listensFor: (h) => [i, s].some((x) => x.listeners.some((N) => N.type === h)),
    /** A key pressed while the screen has the keyboard (`init`: the DOM's `key`, modifiers, `repeat`), at the
     * focused element. When nothing prevented it and that element is a text field, the key edits the field as a
     * browser would: a character is typed at the end (or replaces the text when all of it is selected), Backspace
     * deletes the last one, and the field gets `input` and `change` events with its new `value`. Returns whether the
     * source took the key (prevented it, or a field changed). */
    key(h) {
      const x = i.activeElement && i.activeElement !== i.body ? i.activeElement : i.body;
      if (!w.dispatch(x, "keydown", h)) return !0;
      const E = h.key === "Enter" && !h.isComposing ? fc(x, !0) : null;
      if (E)
        return w.dispatch(E, "submit", {}), !0;
      if (!up(x) || x.props.disabled || x.props.readOnly) return !1;
      if ((h.ctrlKey || h.metaKey) && !h.altKey && !h.shiftKey && h.key.toLowerCase() === "a")
        return x.selectedAll = !0, !0;
      const M = (h.ctrlKey || h.metaKey) && !h.altKey && !h.shiftKey && h.key.toLowerCase() === "v", B = M ? i.perch?.pasteData?.() : null;
      if (M && !B) return !1;
      if (B && (!w.dispatch(x, "paste", { clipboardData: vm(B.files ?? [], B.text ?? "") }) || !B.text)) return !0;
      if (!B && (h.ctrlKey || h.metaKey)) return !1;
      const X = x.selectedAll;
      x.selectedAll = !1;
      const W = x.value, R = h.key === "Backspace" || X && h.key === "Delete", j = B ? x.tagName === "textarea" ? B.text : B.text.replace(/\r?\n/g, "") : [...h.key].length === 1 ? h.key : null, V = R ? X ? "" : W.slice(0, -1) : j !== null ? (X ? "" : W) + j : W;
      return V === W ? !1 : (x.value = V, w.dispatch(x, "input", { data: j ?? h.key }), w.dispatch(x, "change", {}), x.props.value !== void 0 && delete x.edit, x.touch(), z(), !0);
    },
    /** Files dropped from outside on node `id` (absolute `paths`): a `drop` event whose `dataTransfer` holds them as
     * `File`s (`perch.droppedFiles`). */
    drop(h, x) {
      const N = i.perch?.droppedFiles?.(x) ?? [];
      N.length && w.dispatch(h, "drop", { dataTransfer: vm(N, "") });
    },
    /** The id of the innermost element whose last known box (measured, or recorded at a press) holds the window
     * point (`x`, `y`), or null. A press outside an overlay reaches the document before the element beneath it is
     * pressed (GPUI calls an outside listener first), so this is how the document's press names its target. */
    targetAt(h, x) {
      let N = null, E = 1 / 0;
      const M = i.perch?.bounds, B = (W) => (W.measured && typeof M == "function" && i.measureKey ? M(i.measureKey(W)) : null) ?? W.bounds, X = (W) => {
        const R = B(W);
        R && R.width > 0 && R.height > 0 && h >= R.x && h < R.x + R.width && x >= R.y && x < R.y + R.height && R.width * R.height <= E && (N = W, E = R.width * R.height);
        for (const j of W.children ?? []) X(j);
      };
      return X(i.documentElement), N?.id ?? null;
    },
    /** The engine's box for node `id` (window coordinates, logical px), for `getBoundingClientRect`. */
    setBounds(h, x) {
      const N = J(h);
      N && (N.bounds = { x: x.x, y: x.y, width: x.width, height: x.height });
    },
    /** A click on a check box or radio button (`id`): the `click` event, then, unless the source prevented it, the
     * box ticked as a browser ticks it (a radio button only on), with `input` and `change` events. */
    toggle(h) {
      const x = J(h);
      if (!x || x.props.disabled || !w.dispatch(h, "click", { button: 0, detail: 1 })) return;
      const N = x.props.type === "radio";
      N && x.checked || (x.checked = N ? !0 : !x.checked, w.dispatch(h, "input", {}), w.dispatch(h, "change", {}), x.props.checked !== void 0 && delete x.ticked, x.touch(), z());
    },
    /** A left click as the engine reports one: press then release on the same node. */
    click(h, x = {}) {
      const N = { button: 0, buttons: 1, pointerType: "mouse", ...x };
      for (const E of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) w.dispatch(h, E, N);
    },
    /** The pointer entered (`on`) or left node `id` (one the description marks `track_hover`): its `:hover` state,
     * which a descendant's group variant reads. The element's own `hover:` styles are the engine's hover style. */
    /** Whether the pointer is over node `id`, as `hover` last said. */
    hovered: (h) => !!J(h)?.state.hover,
    hover(h, x) {
      const N = J(h);
      !N || N.state.hover === x || (N.state.hover = x, N.touchState(["hover"]), z());
    },
    focus(h) {
      const x = J(h);
      x && (I(() => {
        const N = i.activeElement;
        N && N !== x && N !== i.body && w.dispatch(N, "blur"), i.focus(x), w.dispatch(x, "focus");
      }), z());
    },
    /** The keyboard left the screen (a press on a terminal): its focused element loses the focus and gets `blur`, as
     * a page's field does when the focus moves out of it, so a field that ends on blur (a rename) ends. */
    blur() {
      const h = i.activeElement;
      !h || h === i.body || (I(() => {
        w.dispatch(h, "blur"), i.blur(h);
      }), z());
    },
    /** A press at node `id` that nothing prevented: the browser's default focuses the element pressed. Only an element
     * that listens for keys (`onKeyDown`) is focused, so a press elsewhere leaves the keyboard where it was; the focus
     * is not `:focus-visible`, as after a pointer press in a browser. */
    // ponytail: a browser focuses every focusable element pressed; here only one with its own key handler, so a
    // screen's ordinary buttons do not take the keyboard from a terminal.
    pressFocus(h) {
      let N = typeof h == "string" ? J(h) : h;
      for (; N && !(N instanceof se && typeof N.props.onKeyDown == "function" && Qv(N)); ) N = N.parentNode;
      !N || N === i.activeElement || (w.focus(N.id), N.state.pointerFocus = !0, N.touchState(["focus-visible"]), z());
    },
    /** The engine is drawing the latest description: the boxes measured in this frame's layout are the tree's.
     * Returns whether effects wait for that layout (`measured`); run them with `retry` once the frame is drawn. */
    drawing() {
      return T = k, i.retries.length > 0;
    },
    /** Runs the effects that waited for a fresh layout. */
    retry() {
      const h = i.retries.splice(0);
      for (const x of h) x();
    },
    /** Runs effects React has scheduled (the engine calls it after a frame). */
    flush: S,
    /** React was replaced since this tree was mounted (`fresh`): the tree is to be mounted again. */
    dead: () => !G(),
    update(h) {
      G() && (Se.updateContainerSync(D.createElement(a, h ?? {}), Y, null, null), Se.flushSyncWork(), S());
    },
    unmount() {
      G() && (Se.updateContainerSync(null, Y, null, null), Se.flushSyncWork(), Se.flushPassiveEffects()), i.afterCommit = null, i.retries.length = 0, n.forgetBounds?.(y);
    }
  };
  return w;
}
//! `react-dom` for a screen on the native renderer: `createPortal` (into `document.body`, the overlay layer) and
//! `flushSync`. Nothing of the browser renderer.
const ss = (n) => Se.flushSyncFromReconciler(n), Fv = { createPortal: xr, flushSync: ss }, f_ = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  createPortal: xr,
  default: Fv,
  flushSync: ss
}, Symbol.toStringTag, { value: "Module" }));
function Ap(n) {
  var a, r, i = "";
  if (typeof n == "string" || typeof n == "number") i += n;
  else if (typeof n == "object") if (Array.isArray(n)) {
    var s = n.length;
    for (a = 0; a < s; a++) n[a] && (r = Ap(n[a])) && (i && (i += " "), i += r);
  } else for (r in n) n[r] && (i && (i += " "), i += r);
  return i;
}
function jp() {
  for (var n, a, r = 0, i = "", s = arguments.length; r < s; r++) (n = arguments[r]) && (a = Ap(n)) && (i && (i += " "), i += a);
  return i;
}
const Iv = (n, a) => {
  const r = new Array(n.length + a.length);
  for (let i = 0; i < n.length; i++)
    r[i] = n[i];
  for (let i = 0; i < a.length; i++)
    r[n.length + i] = a[i];
  return r;
}, Pv = (n, a) => ({
  classGroupId: n,
  validator: a
}), Op = (n = /* @__PURE__ */ new Map(), a = null, r) => ({
  nextPart: n,
  validators: a,
  classGroupId: r
}), Pi = "-", xm = [], t1 = "arbitrary..", e1 = (n) => {
  const a = a1(n), {
    conflictingClassGroups: r,
    conflictingClassGroupModifiers: i
  } = n;
  return {
    getClassGroupId: (f) => {
      if (f.startsWith("[") && f.endsWith("]"))
        return n1(f);
      const d = f.split(Pi), p = d[0] === "" && d.length > 1 ? 1 : 0;
      return Rp(d, p, a);
    },
    getConflictingClassGroupIds: (f, d) => {
      if (d) {
        const p = i[f], b = r[f];
        return p ? b ? Iv(b, p) : p : b || xm;
      }
      return r[f] || xm;
    }
  };
}, Rp = (n, a, r) => {
  if (n.length - a === 0)
    return r.classGroupId;
  const s = n[a], c = r.nextPart.get(s);
  if (c) {
    const b = Rp(n, a + 1, c);
    if (b) return b;
  }
  const f = r.validators;
  if (f === null)
    return;
  const d = a === 0 ? n.join(Pi) : n.slice(a).join(Pi), p = f.length;
  for (let b = 0; b < p; b++) {
    const v = f[b];
    if (v.validator(d))
      return v.classGroupId;
  }
}, n1 = (n) => n.slice(1, -1).indexOf(":") === -1 ? void 0 : (() => {
  const a = n.slice(1, -1), r = a.indexOf(":"), i = a.slice(0, r);
  return i ? t1 + i : void 0;
})(), a1 = (n) => {
  const {
    theme: a,
    classGroups: r
  } = n;
  return l1(r, a);
}, l1 = (n, a) => {
  const r = Op();
  for (const i in n) {
    const s = n[i];
    Yc(s, r, i, a);
  }
  return r;
}, Yc = (n, a, r, i) => {
  const s = n.length;
  for (let c = 0; c < s; c++) {
    const f = n[c];
    r1(f, a, r, i);
  }
}, r1 = (n, a, r, i) => {
  if (typeof n == "string") {
    i1(n, a, r);
    return;
  }
  if (typeof n == "function") {
    s1(n, a, r, i);
    return;
  }
  o1(n, a, r, i);
}, i1 = (n, a, r) => {
  const i = n === "" ? a : Dp(a, n);
  i.classGroupId = r;
}, s1 = (n, a, r, i) => {
  if (c1(n)) {
    Yc(n(i), a, r, i);
    return;
  }
  a.validators === null && (a.validators = []), a.validators.push(Pv(r, n));
}, o1 = (n, a, r, i) => {
  const s = Object.entries(n), c = s.length;
  for (let f = 0; f < c; f++) {
    const [d, p] = s[f];
    Yc(p, Dp(a, d), r, i);
  }
}, Dp = (n, a) => {
  let r = n;
  const i = a.split(Pi), s = i.length;
  for (let c = 0; c < s; c++) {
    const f = i[c];
    let d = r.nextPart.get(f);
    d || (d = Op(), r.nextPart.set(f, d)), r = d;
  }
  return r;
}, c1 = (n) => "isThemeGetter" in n && n.isThemeGetter === !0, u1 = (n) => {
  if (n < 1)
    return {
      get: () => {
      },
      set: () => {
      }
    };
  let a = 0, r = /* @__PURE__ */ Object.create(null), i = /* @__PURE__ */ Object.create(null);
  const s = (c, f) => {
    r[c] = f, a++, a > n && (a = 0, i = r, r = /* @__PURE__ */ Object.create(null));
  };
  return {
    get(c) {
      let f = r[c];
      if (f !== void 0)
        return f;
      if ((f = i[c]) !== void 0)
        return s(c, f), f;
    },
    set(c, f) {
      c in r ? r[c] = f : s(c, f);
    }
  };
}, xc = "!", wm = ":", d1 = [], _m = (n, a, r, i, s) => ({
  modifiers: n,
  hasImportantModifier: a,
  baseClassName: r,
  maybePostfixModifierPosition: i,
  isExternal: s
}), f1 = (n) => {
  const {
    prefix: a,
    experimentalParseClassName: r
  } = n;
  let i = (s) => {
    const c = [];
    let f = 0, d = 0, p = 0, b;
    const v = s.length;
    for (let z = 0; z < v; z++) {
      const C = s[z];
      if (f === 0 && d === 0) {
        if (C === wm) {
          c.push(s.slice(p, z)), p = z + 1;
          continue;
        }
        if (C === "/") {
          b = z;
          continue;
        }
      }
      C === "[" ? f++ : C === "]" ? f-- : C === "(" ? d++ : C === ")" && d--;
    }
    const g = c.length === 0 ? s : s.slice(p);
    let y = g, k = !1;
    g.endsWith(xc) ? (y = g.slice(0, -1), k = !0) : (
      /**
       * In Tailwind CSS v3 the important modifier was at the start of the base class name. This is still supported for legacy reasons.
       * @see https://github.com/dcastil/tailwind-merge/issues/513#issuecomment-2614029864
       */
      g.startsWith(xc) && (y = g.slice(1), k = !0)
    );
    const T = b && b > p ? b - p : void 0;
    return _m(c, k, y, T);
  };
  if (a) {
    const s = a + wm, c = i;
    i = (f) => f.startsWith(s) ? c(f.slice(s.length)) : _m(d1, !1, f, void 0, !0);
  }
  if (r) {
    const s = i;
    i = (c) => r({
      className: c,
      parseClassName: s
    });
  }
  return i;
}, m1 = (n) => {
  const a = /* @__PURE__ */ new Map();
  return n.orderSensitiveModifiers.forEach((r, i) => {
    a.set(r, 1e6 + i);
  }), (r) => {
    const i = [];
    let s = [];
    for (let c = 0; c < r.length; c++) {
      const f = r[c], d = f[0] === "[", p = a.has(f);
      d || p ? (s.length > 0 && (s.sort(), i.push(...s), s = []), i.push(f)) : s.push(f);
    }
    return s.length > 0 && (s.sort(), i.push(...s)), i;
  };
}, p1 = (n) => ({
  cache: u1(n.cacheSize),
  parseClassName: f1(n),
  sortModifiers: m1(n),
  postfixLookupClassGroupIds: h1(n),
  ...e1(n)
}), h1 = (n) => {
  const a = /* @__PURE__ */ Object.create(null), r = n.postfixLookupClassGroups;
  if (r)
    for (let i = 0; i < r.length; i++)
      a[r[i]] = !0;
  return a;
}, g1 = /\s+/, b1 = (n, a) => {
  const {
    parseClassName: r,
    getClassGroupId: i,
    getConflictingClassGroupIds: s,
    sortModifiers: c,
    postfixLookupClassGroupIds: f
  } = a, d = [], p = n.trim().split(g1);
  let b = "";
  for (let v = p.length - 1; v >= 0; v -= 1) {
    const g = p[v], {
      isExternal: y,
      modifiers: k,
      hasImportantModifier: T,
      baseClassName: z,
      maybePostfixModifierPosition: C
    } = r(g);
    if (y) {
      b = g + (b.length > 0 ? " " + b : b);
      continue;
    }
    let G = !!C, S;
    if (G) {
      const w = z.substring(0, C);
      S = i(w);
      const h = S && f[S] ? i(z) : void 0;
      h && h !== S && (S = h, G = !1);
    } else
      S = i(z);
    if (!S) {
      if (!G) {
        b = g + (b.length > 0 ? " " + b : b);
        continue;
      }
      if (S = i(z), !S) {
        b = g + (b.length > 0 ? " " + b : b);
        continue;
      }
      G = !1;
    }
    const Q = k.length === 0 ? "" : k.length === 1 ? k[0] : c(k).join(":"), Y = T ? Q + xc : Q, J = Y + S;
    if (d.indexOf(J) > -1)
      continue;
    d.push(J);
    const I = s(S, G);
    for (let w = 0; w < I.length; ++w) {
      const h = I[w];
      d.push(Y + h);
    }
    b = g + (b.length > 0 ? " " + b : b);
  }
  return b;
}, v1 = (...n) => {
  let a = 0, r, i, s = "";
  for (; a < n.length; )
    (r = n[a++]) && (i = Bp(r)) && (s && (s += " "), s += i);
  return s;
}, Bp = (n) => {
  if (typeof n == "string")
    return n;
  let a, r = "";
  for (let i = 0; i < n.length; i++)
    n[i] && (a = Bp(n[i])) && (r && (r += " "), r += a);
  return r;
}, y1 = (n, ...a) => {
  let r, i, s, c;
  const f = (p) => {
    const b = a.reduce((v, g) => g(v), n());
    return r = p1(b), i = r.cache.get, s = r.cache.set, c = d, d(p);
  }, d = (p) => {
    const b = i(p);
    if (b)
      return b;
    const v = b1(p, r);
    return s(p, v), v;
  };
  return c = f, (...p) => c(v1(...p));
}, x1 = [], ie = (n) => {
  const a = (r) => r[n] || x1;
  return a.isThemeGetter = !0, a.themeKey = n, a;
}, Hp = /^\[(?:(\w[\w-]*):)?(.+)\]$/i, Up = /^\((?:(\w[\w-]*):)?(.+)\)$/i, w1 = /^\d+(?:\.\d+)?\/\d+(?:\.\d+)?$/, _1 = /^(\d+(\.\d+)?)?(xs|sm|md|lg|xl)$/, k1 = /\d+(%|px|r?em|[sdl]?v([hwib]|min|max)|pt|pc|in|cm|mm|cap|ch|ex|r?lh|cq(w|h|i|b|min|max))|\b(calc|min|max|clamp)\(.+\)|^0$/, S1 = /^(rgba?|hsla?|hwb|(ok)?(lab|lch)|color-mix|color|light-dark)\(.+\)$/, E1 = /^(inset_)?-?((\d+)?\.?(\d+)[a-z]+|0)_-?((\d+)?\.?(\d+)[a-z]+|0)/, N1 = /^(url|image|image-set|cross-fade|element|(repeating-)?(linear|radial|conic)-gradient)\(.+\)$/, ia = (n) => w1.test(n), kt = (n) => !!n && !Number.isNaN(Number(n)), gn = (n) => !!n && Number.isInteger(Number(n)), Po = (n) => n.endsWith("%") && kt(n.slice(0, -1)), Un = (n) => _1.test(n), qp = () => !0, z1 = (n) => (
  // `colorFunctionRegex` check is necessary because color functions can have percentages in them which which would be incorrectly classified as lengths.
  // For example, `hsl(0 0% 0%)` would be classified as a length without this check.
  // I could also use lookbehind assertion in `lengthUnitRegex` but that isn't supported widely enough.
  k1.test(n) && !S1.test(n)
), Vc = () => !1, T1 = (n) => E1.test(n), C1 = (n) => N1.test(n), M1 = (n) => !ot(n) && !ct(n), A1 = (n) => n.startsWith("@container") && (n[10] === "/" && n[11] !== void 0 || n[11] === "s" && n[16] !== void 0 && n.startsWith("-size/", 10) || n[11] === "n" && n[18] !== void 0 && n.startsWith("-normal/", 10)), j1 = (n) => fa(n, Yp, Vc), ot = (n) => Hp.test(n), Oa = (n) => fa(n, Vp, z1), km = (n) => fa(n, L1, kt), O1 = (n) => fa(n, Qp, qp), R1 = (n) => fa(n, Kp, Vc), Sm = (n) => fa(n, Lp, Vc), D1 = (n) => fa(n, Gp, C1), zi = (n) => fa(n, Xp, T1), ct = (n) => Up.test(n), ar = (n) => Ba(n, Vp), B1 = (n) => Ba(n, Kp), Em = (n) => Ba(n, Lp), H1 = (n) => Ba(n, Yp), U1 = (n) => Ba(n, Gp), Ti = (n) => Ba(n, Xp, !0), q1 = (n) => Ba(n, Qp, !0), fa = (n, a, r) => {
  const i = Hp.exec(n);
  return i ? i[1] ? a(i[1]) : r(i[2]) : !1;
}, Ba = (n, a, r = !1) => {
  const i = Up.exec(n);
  return i ? i[1] ? a(i[1]) : r : !1;
}, Lp = (n) => n === "position" || n === "percentage", Gp = (n) => n === "image" || n === "url", Yp = (n) => n === "length" || n === "size" || n === "bg-size", Vp = (n) => n === "length", L1 = (n) => n === "number", Kp = (n) => n === "family-name", Qp = (n) => n === "number" || n === "weight", Xp = (n) => n === "shadow", G1 = () => {
  const n = ie("color"), a = ie("font"), r = ie("text"), i = ie("font-weight"), s = ie("tracking"), c = ie("leading"), f = ie("breakpoint"), d = ie("container"), p = ie("spacing"), b = ie("radius"), v = ie("shadow"), g = ie("inset-shadow"), y = ie("text-shadow"), k = ie("drop-shadow"), T = ie("blur"), z = ie("perspective"), C = ie("aspect"), G = ie("ease"), S = ie("animate"), Q = () => ["auto", "avoid", "all", "avoid-page", "page", "left", "right", "column"], Y = () => [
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
  ], J = () => [...Y(), ct, ot], I = () => ["auto", "hidden", "clip", "visible", "scroll"], w = () => ["auto", "contain", "none"], h = () => [ct, ot, p], x = () => [ia, "full", "auto", ...h()], N = () => [gn, "none", "subgrid", ct, ot], E = () => ["auto", {
    span: ["full", gn, ct, ot]
  }, gn, ct, ot], M = () => [gn, "auto", ct, ot], B = () => ["auto", "min", "max", "fr", ct, ot], X = () => ["start", "end", "center", "between", "around", "evenly", "stretch", "baseline", "center-safe", "end-safe"], W = () => ["start", "end", "center", "stretch", "center-safe", "end-safe"], R = () => ["auto", ...h()], j = () => [ia, "auto", "full", "dvw", "dvh", "lvw", "lvh", "svw", "svh", "min", "max", "fit", ...h()], V = () => [d, ia, "screen", "full", "dvw", "lvw", "svw", "min", "max", "fit", ...h()], H = () => [ia, "screen", "full", "lh", "dvh", "lvh", "svh", "min", "max", "fit", ...h()], q = () => [n, ct, ot], A = () => [...Y(), Em, Sm, {
    position: [ct, ot]
  }], F = () => ["no-repeat", {
    repeat: ["", "x", "y", "space", "round"]
  }], tt = () => ["auto", "cover", "contain", H1, j1, {
    size: [ct, ot]
  }], lt = () => [Po, ar, Oa], rt = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    "full",
    b,
    ct,
    ot
  ], ft = () => ["", kt, ar, Oa], St = () => ["solid", "dashed", "dotted", "double"], Wt = () => ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"], bt = () => [kt, Po, Em, Sm], on = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    T,
    ct,
    ot
  ], cn = () => ["none", kt, ct, ot], Ee = () => ["none", kt, ct, ot], Ne = () => [kt, ct, ot], je = () => [ia, "full", ...h()];
  return {
    cacheSize: 500,
    theme: {
      animate: ["spin", "ping", "pulse", "bounce"],
      aspect: ["video"],
      blur: [Un],
      breakpoint: [Un],
      color: [qp],
      container: [Un],
      "drop-shadow": [Un],
      ease: ["in", "out", "in-out"],
      font: [M1],
      "font-weight": ["thin", "extralight", "light", "normal", "medium", "semibold", "bold", "extrabold", "black"],
      "inset-shadow": [Un],
      leading: ["none", "tight", "snug", "normal", "relaxed", "loose"],
      perspective: ["dramatic", "near", "normal", "midrange", "distant", "none"],
      radius: [Un],
      shadow: [Un],
      spacing: ["px", kt],
      text: [Un],
      "text-shadow": [Un],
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
        aspect: ["auto", "square", ia, ot, ct, C]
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
        "@container": ["", "normal", "size", ct, ot]
      }],
      /**
       * Container Name
       * @see https://tailwindcss.com/docs/responsive-design#named-containers
       */
      "container-named": [A1],
      /**
       * Columns
       * @see https://tailwindcss.com/docs/columns
       */
      columns: [{
        columns: [kt, "auto", ot, ct, d]
      }],
      /**
       * Break After
       * @see https://tailwindcss.com/docs/break-after
       */
      "break-after": [{
        "break-after": Q()
      }],
      /**
       * Break Before
       * @see https://tailwindcss.com/docs/break-before
       */
      "break-before": [{
        "break-before": Q()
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
        overflow: I()
      }],
      /**
       * Overflow X
       * @see https://tailwindcss.com/docs/overflow
       */
      "overflow-x": [{
        "overflow-x": I()
      }],
      /**
       * Overflow Y
       * @see https://tailwindcss.com/docs/overflow
       */
      "overflow-y": [{
        "overflow-y": I()
      }],
      /**
       * Overscroll Behavior
       * @see https://tailwindcss.com/docs/overscroll-behavior
       */
      overscroll: [{
        overscroll: w()
      }],
      /**
       * Overscroll Behavior X
       * @see https://tailwindcss.com/docs/overscroll-behavior
       */
      "overscroll-x": [{
        "overscroll-x": w()
      }],
      /**
       * Overscroll Behavior Y
       * @see https://tailwindcss.com/docs/overscroll-behavior
       */
      "overscroll-y": [{
        "overscroll-y": w()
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
        z: [gn, "auto", ct, ot]
      }],
      // ------------------------
      // --- Flexbox and Grid ---
      // ------------------------
      /**
       * Flex Basis
       * @see https://tailwindcss.com/docs/flex-basis
       */
      basis: [{
        basis: [ia, "full", "auto", d, ...h()]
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
        flex: [kt, ia, "auto", "initial", "none", ot]
      }],
      /**
       * Flex Grow
       * @see https://tailwindcss.com/docs/flex-grow
       */
      grow: [{
        grow: ["", kt, ct, ot]
      }],
      /**
       * Flex Shrink
       * @see https://tailwindcss.com/docs/flex-shrink
       */
      shrink: [{
        shrink: ["", kt, ct, ot]
      }],
      /**
       * Order
       * @see https://tailwindcss.com/docs/order
       */
      order: [{
        order: [gn, "first", "last", "none", ct, ot]
      }],
      /**
       * Grid Template Columns
       * @see https://tailwindcss.com/docs/grid-template-columns
       */
      "grid-cols": [{
        "grid-cols": N()
      }],
      /**
       * Grid Column Start / End
       * @see https://tailwindcss.com/docs/grid-column
       */
      "col-start-end": [{
        col: E()
      }],
      /**
       * Grid Column Start
       * @see https://tailwindcss.com/docs/grid-column
       */
      "col-start": [{
        "col-start": M()
      }],
      /**
       * Grid Column End
       * @see https://tailwindcss.com/docs/grid-column
       */
      "col-end": [{
        "col-end": M()
      }],
      /**
       * Grid Template Rows
       * @see https://tailwindcss.com/docs/grid-template-rows
       */
      "grid-rows": [{
        "grid-rows": N()
      }],
      /**
       * Grid Row Start / End
       * @see https://tailwindcss.com/docs/grid-row
       */
      "row-start-end": [{
        row: E()
      }],
      /**
       * Grid Row Start
       * @see https://tailwindcss.com/docs/grid-row
       */
      "row-start": [{
        "row-start": M()
      }],
      /**
       * Grid Row End
       * @see https://tailwindcss.com/docs/grid-row
       */
      "row-end": [{
        "row-end": M()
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
        "auto-cols": B()
      }],
      /**
       * Grid Auto Rows
       * @see https://tailwindcss.com/docs/grid-auto-rows
       */
      "auto-rows": [{
        "auto-rows": B()
      }],
      /**
       * Gap
       * @see https://tailwindcss.com/docs/gap
       */
      gap: [{
        gap: h()
      }],
      /**
       * Gap X
       * @see https://tailwindcss.com/docs/gap
       */
      "gap-x": [{
        "gap-x": h()
      }],
      /**
       * Gap Y
       * @see https://tailwindcss.com/docs/gap
       */
      "gap-y": [{
        "gap-y": h()
      }],
      /**
       * Justify Content
       * @see https://tailwindcss.com/docs/justify-content
       */
      "justify-content": [{
        justify: [...X(), "normal"]
      }],
      /**
       * Justify Items
       * @see https://tailwindcss.com/docs/justify-items
       */
      "justify-items": [{
        "justify-items": [...W(), "normal"]
      }],
      /**
       * Justify Self
       * @see https://tailwindcss.com/docs/justify-self
       */
      "justify-self": [{
        "justify-self": ["auto", ...W()]
      }],
      /**
       * Align Content
       * @see https://tailwindcss.com/docs/align-content
       */
      "align-content": [{
        content: ["normal", ...X()]
      }],
      /**
       * Align Items
       * @see https://tailwindcss.com/docs/align-items
       */
      "align-items": [{
        items: [...W(), {
          baseline: ["", "last"]
        }]
      }],
      /**
       * Align Self
       * @see https://tailwindcss.com/docs/align-self
       */
      "align-self": [{
        self: ["auto", ...W(), {
          baseline: ["", "last"]
        }]
      }],
      /**
       * Place Content
       * @see https://tailwindcss.com/docs/place-content
       */
      "place-content": [{
        "place-content": X()
      }],
      /**
       * Place Items
       * @see https://tailwindcss.com/docs/place-items
       */
      "place-items": [{
        "place-items": [...W(), "baseline"]
      }],
      /**
       * Place Self
       * @see https://tailwindcss.com/docs/place-self
       */
      "place-self": [{
        "place-self": ["auto", ...W()]
      }],
      // Spacing
      /**
       * Padding
       * @see https://tailwindcss.com/docs/padding
       */
      p: [{
        p: h()
      }],
      /**
       * Padding Inline
       * @see https://tailwindcss.com/docs/padding
       */
      px: [{
        px: h()
      }],
      /**
       * Padding Block
       * @see https://tailwindcss.com/docs/padding
       */
      py: [{
        py: h()
      }],
      /**
       * Padding Inline Start
       * @see https://tailwindcss.com/docs/padding
       */
      ps: [{
        ps: h()
      }],
      /**
       * Padding Inline End
       * @see https://tailwindcss.com/docs/padding
       */
      pe: [{
        pe: h()
      }],
      /**
       * Padding Block Start
       * @see https://tailwindcss.com/docs/padding
       */
      pbs: [{
        pbs: h()
      }],
      /**
       * Padding Block End
       * @see https://tailwindcss.com/docs/padding
       */
      pbe: [{
        pbe: h()
      }],
      /**
       * Padding Top
       * @see https://tailwindcss.com/docs/padding
       */
      pt: [{
        pt: h()
      }],
      /**
       * Padding Right
       * @see https://tailwindcss.com/docs/padding
       */
      pr: [{
        pr: h()
      }],
      /**
       * Padding Bottom
       * @see https://tailwindcss.com/docs/padding
       */
      pb: [{
        pb: h()
      }],
      /**
       * Padding Left
       * @see https://tailwindcss.com/docs/padding
       */
      pl: [{
        pl: h()
      }],
      /**
       * Margin
       * @see https://tailwindcss.com/docs/margin
       */
      m: [{
        m: R()
      }],
      /**
       * Margin Inline
       * @see https://tailwindcss.com/docs/margin
       */
      mx: [{
        mx: R()
      }],
      /**
       * Margin Block
       * @see https://tailwindcss.com/docs/margin
       */
      my: [{
        my: R()
      }],
      /**
       * Margin Inline Start
       * @see https://tailwindcss.com/docs/margin
       */
      ms: [{
        ms: R()
      }],
      /**
       * Margin Inline End
       * @see https://tailwindcss.com/docs/margin
       */
      me: [{
        me: R()
      }],
      /**
       * Margin Block Start
       * @see https://tailwindcss.com/docs/margin
       */
      mbs: [{
        mbs: R()
      }],
      /**
       * Margin Block End
       * @see https://tailwindcss.com/docs/margin
       */
      mbe: [{
        mbe: R()
      }],
      /**
       * Margin Top
       * @see https://tailwindcss.com/docs/margin
       */
      mt: [{
        mt: R()
      }],
      /**
       * Margin Right
       * @see https://tailwindcss.com/docs/margin
       */
      mr: [{
        mr: R()
      }],
      /**
       * Margin Bottom
       * @see https://tailwindcss.com/docs/margin
       */
      mb: [{
        mb: R()
      }],
      /**
       * Margin Left
       * @see https://tailwindcss.com/docs/margin
       */
      ml: [{
        ml: R()
      }],
      /**
       * Space Between X
       * @see https://tailwindcss.com/docs/margin#adding-space-between-children
       */
      "space-x": [{
        "space-x": h()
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
        "space-y": h()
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
        size: j()
      }],
      /**
       * Inline Size
       * @see https://tailwindcss.com/docs/inline-size
       */
      "inline-size": [{
        inline: ["auto", ...V()]
      }],
      /**
       * Min-Inline Size
       * @see https://tailwindcss.com/docs/min-inline-size
       */
      "min-inline-size": [{
        "min-inline": ["auto", ...V()]
      }],
      /**
       * Max-Inline Size
       * @see https://tailwindcss.com/docs/max-inline-size
       */
      "max-inline-size": [{
        "max-inline": ["none", ...V()]
      }],
      /**
       * Block Size
       * @see https://tailwindcss.com/docs/block-size
       */
      "block-size": [{
        block: ["auto", ...H()]
      }],
      /**
       * Min-Block Size
       * @see https://tailwindcss.com/docs/min-block-size
       */
      "min-block-size": [{
        "min-block": ["auto", ...H()]
      }],
      /**
       * Max-Block Size
       * @see https://tailwindcss.com/docs/max-block-size
       */
      "max-block-size": [{
        "max-block": ["none", ...H()]
      }],
      /**
       * Width
       * @see https://tailwindcss.com/docs/width
       */
      w: [{
        w: [d, "screen", ...j()]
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
          ...j()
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
          ...j()
        ]
      }],
      /**
       * Height
       * @see https://tailwindcss.com/docs/height
       */
      h: [{
        h: ["screen", "lh", ...j()]
      }],
      /**
       * Min-Height
       * @see https://tailwindcss.com/docs/min-height
       */
      "min-h": [{
        "min-h": ["screen", "lh", "none", ...j()]
      }],
      /**
       * Max-Height
       * @see https://tailwindcss.com/docs/max-height
       */
      "max-h": [{
        "max-h": ["screen", "lh", "none", ...j()]
      }],
      // ------------------
      // --- Typography ---
      // ------------------
      /**
       * Font Size
       * @see https://tailwindcss.com/docs/font-size
       */
      "font-size": [{
        text: ["base", r, ar, Oa]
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
        font: [i, q1, O1]
      }],
      /**
       * Font Stretch
       * @see https://tailwindcss.com/docs/font-stretch
       */
      "font-stretch": [{
        "font-stretch": ["ultra-condensed", "extra-condensed", "condensed", "semi-condensed", "normal", "semi-expanded", "expanded", "extra-expanded", "ultra-expanded", Po, ot]
      }],
      /**
       * Font Family
       * @see https://tailwindcss.com/docs/font-family
       */
      "font-family": [{
        font: [B1, R1, a]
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
        tracking: [s, ct, ot]
      }],
      /**
       * Line Clamp
       * @see https://tailwindcss.com/docs/line-clamp
       */
      "line-clamp": [{
        "line-clamp": [kt, "none", ct, km]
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
          ...h()
        ]
      }],
      /**
       * List Style Image
       * @see https://tailwindcss.com/docs/list-style-image
       */
      "list-image": [{
        "list-image": ["none", ct, ot]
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
        list: ["disc", "decimal", "none", ct, ot]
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
        placeholder: q()
      }],
      /**
       * Text Color
       * @see https://tailwindcss.com/docs/text-color
       */
      "text-color": [{
        text: q()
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
        decoration: [kt, "from-font", "auto", ct, Oa]
      }],
      /**
       * Text Decoration Color
       * @see https://tailwindcss.com/docs/text-decoration-color
       */
      "text-decoration-color": [{
        decoration: q()
      }],
      /**
       * Text Underline Offset
       * @see https://tailwindcss.com/docs/text-underline-offset
       */
      "underline-offset": [{
        "underline-offset": [kt, "auto", ct, ot]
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
        indent: h()
      }],
      /**
       * Tab Size
       * @see https://tailwindcss.com/docs/tab-size
       */
      "tab-size": [{
        tab: [gn, ct, ot]
      }],
      /**
       * Vertical Alignment
       * @see https://tailwindcss.com/docs/vertical-align
       */
      "vertical-align": [{
        align: ["baseline", "top", "middle", "bottom", "text-top", "text-bottom", "sub", "super", ct, ot]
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
        content: ["none", ct, ot]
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
        bg: A()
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
        bg: tt()
      }],
      /**
       * Background Image
       * @see https://tailwindcss.com/docs/background-image
       */
      "bg-image": [{
        bg: ["none", {
          linear: [{
            to: ["t", "tr", "r", "br", "b", "bl", "l", "tl"]
          }, gn, ct, ot],
          radial: ["", ct, ot],
          conic: ["", gn, ct, ot]
        }, U1, D1]
      }],
      /**
       * Background Color
       * @see https://tailwindcss.com/docs/background-color
       */
      "bg-color": [{
        bg: q()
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
        from: q()
      }],
      /**
       * Gradient Color Stops Via
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-via": [{
        via: q()
      }],
      /**
       * Gradient Color Stops To
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-to": [{
        to: q()
      }],
      // ---------------
      // --- Borders ---
      // ---------------
      /**
       * Border Radius
       * @see https://tailwindcss.com/docs/border-radius
       */
      rounded: [{
        rounded: rt()
      }],
      /**
       * Border Radius Start
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-s": [{
        "rounded-s": rt()
      }],
      /**
       * Border Radius End
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-e": [{
        "rounded-e": rt()
      }],
      /**
       * Border Radius Top
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-t": [{
        "rounded-t": rt()
      }],
      /**
       * Border Radius Right
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-r": [{
        "rounded-r": rt()
      }],
      /**
       * Border Radius Bottom
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-b": [{
        "rounded-b": rt()
      }],
      /**
       * Border Radius Left
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-l": [{
        "rounded-l": rt()
      }],
      /**
       * Border Radius Start Start
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-ss": [{
        "rounded-ss": rt()
      }],
      /**
       * Border Radius Start End
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-se": [{
        "rounded-se": rt()
      }],
      /**
       * Border Radius End End
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-ee": [{
        "rounded-ee": rt()
      }],
      /**
       * Border Radius End Start
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-es": [{
        "rounded-es": rt()
      }],
      /**
       * Border Radius Top Left
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-tl": [{
        "rounded-tl": rt()
      }],
      /**
       * Border Radius Top Right
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-tr": [{
        "rounded-tr": rt()
      }],
      /**
       * Border Radius Bottom Right
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-br": [{
        "rounded-br": rt()
      }],
      /**
       * Border Radius Bottom Left
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-bl": [{
        "rounded-bl": rt()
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
        border: q()
      }],
      /**
       * Border Color Inline
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-x": [{
        "border-x": q()
      }],
      /**
       * Border Color Block
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-y": [{
        "border-y": q()
      }],
      /**
       * Border Color Inline Start
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-s": [{
        "border-s": q()
      }],
      /**
       * Border Color Inline End
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-e": [{
        "border-e": q()
      }],
      /**
       * Border Color Block Start
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-bs": [{
        "border-bs": q()
      }],
      /**
       * Border Color Block End
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-be": [{
        "border-be": q()
      }],
      /**
       * Border Color Top
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-t": [{
        "border-t": q()
      }],
      /**
       * Border Color Right
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-r": [{
        "border-r": q()
      }],
      /**
       * Border Color Bottom
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-b": [{
        "border-b": q()
      }],
      /**
       * Border Color Left
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-l": [{
        "border-l": q()
      }],
      /**
       * Divide Color
       * @see https://tailwindcss.com/docs/divide-color
       */
      "divide-color": [{
        divide: q()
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
        "outline-offset": [kt, ct, ot]
      }],
      /**
       * Outline Width
       * @see https://tailwindcss.com/docs/outline-width
       */
      "outline-w": [{
        outline: ["", kt, ar, Oa]
      }],
      /**
       * Outline Color
       * @see https://tailwindcss.com/docs/outline-color
       */
      "outline-color": [{
        outline: q()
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
          v,
          Ti,
          zi
        ]
      }],
      /**
       * Box Shadow Color
       * @see https://tailwindcss.com/docs/box-shadow#setting-the-shadow-color
       */
      "shadow-color": [{
        shadow: q()
      }],
      /**
       * Inset Box Shadow
       * @see https://tailwindcss.com/docs/box-shadow#adding-an-inset-shadow
       */
      "inset-shadow": [{
        "inset-shadow": ["none", g, Ti, zi]
      }],
      /**
       * Inset Box Shadow Color
       * @see https://tailwindcss.com/docs/box-shadow#setting-the-inset-shadow-color
       */
      "inset-shadow-color": [{
        "inset-shadow": q()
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
        ring: q()
      }],
      /**
       * Ring Offset Width
       * @see https://v3.tailwindcss.com/docs/ring-offset-width
       * @deprecated since Tailwind CSS v4.0.0
       * @see https://github.com/tailwindlabs/tailwindcss/blob/v4.0.0/packages/tailwindcss/src/utilities.ts#L4158
       */
      "ring-offset-w": [{
        "ring-offset": [kt, Oa]
      }],
      /**
       * Ring Offset Color
       * @see https://v3.tailwindcss.com/docs/ring-offset-color
       * @deprecated since Tailwind CSS v4.0.0
       * @see https://github.com/tailwindlabs/tailwindcss/blob/v4.0.0/packages/tailwindcss/src/utilities.ts#L4158
       */
      "ring-offset-color": [{
        "ring-offset": q()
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
        "inset-ring": q()
      }],
      /**
       * Text Shadow
       * @see https://tailwindcss.com/docs/text-shadow
       */
      "text-shadow": [{
        "text-shadow": ["none", y, Ti, zi]
      }],
      /**
       * Text Shadow Color
       * @see https://tailwindcss.com/docs/text-shadow#setting-the-shadow-color
       */
      "text-shadow-color": [{
        "text-shadow": q()
      }],
      /**
       * Opacity
       * @see https://tailwindcss.com/docs/opacity
       */
      opacity: [{
        opacity: [kt, ct, ot]
      }],
      /**
       * Mix Blend Mode
       * @see https://tailwindcss.com/docs/mix-blend-mode
       */
      "mix-blend": [{
        "mix-blend": [...Wt(), "plus-darker", "plus-lighter"]
      }],
      /**
       * Background Blend Mode
       * @see https://tailwindcss.com/docs/background-blend-mode
       */
      "bg-blend": [{
        "bg-blend": Wt()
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
        "mask-linear-from": bt()
      }],
      "mask-image-linear-to-pos": [{
        "mask-linear-to": bt()
      }],
      "mask-image-linear-from-color": [{
        "mask-linear-from": q()
      }],
      "mask-image-linear-to-color": [{
        "mask-linear-to": q()
      }],
      "mask-image-t-from-pos": [{
        "mask-t-from": bt()
      }],
      "mask-image-t-to-pos": [{
        "mask-t-to": bt()
      }],
      "mask-image-t-from-color": [{
        "mask-t-from": q()
      }],
      "mask-image-t-to-color": [{
        "mask-t-to": q()
      }],
      "mask-image-r-from-pos": [{
        "mask-r-from": bt()
      }],
      "mask-image-r-to-pos": [{
        "mask-r-to": bt()
      }],
      "mask-image-r-from-color": [{
        "mask-r-from": q()
      }],
      "mask-image-r-to-color": [{
        "mask-r-to": q()
      }],
      "mask-image-b-from-pos": [{
        "mask-b-from": bt()
      }],
      "mask-image-b-to-pos": [{
        "mask-b-to": bt()
      }],
      "mask-image-b-from-color": [{
        "mask-b-from": q()
      }],
      "mask-image-b-to-color": [{
        "mask-b-to": q()
      }],
      "mask-image-l-from-pos": [{
        "mask-l-from": bt()
      }],
      "mask-image-l-to-pos": [{
        "mask-l-to": bt()
      }],
      "mask-image-l-from-color": [{
        "mask-l-from": q()
      }],
      "mask-image-l-to-color": [{
        "mask-l-to": q()
      }],
      "mask-image-x-from-pos": [{
        "mask-x-from": bt()
      }],
      "mask-image-x-to-pos": [{
        "mask-x-to": bt()
      }],
      "mask-image-x-from-color": [{
        "mask-x-from": q()
      }],
      "mask-image-x-to-color": [{
        "mask-x-to": q()
      }],
      "mask-image-y-from-pos": [{
        "mask-y-from": bt()
      }],
      "mask-image-y-to-pos": [{
        "mask-y-to": bt()
      }],
      "mask-image-y-from-color": [{
        "mask-y-from": q()
      }],
      "mask-image-y-to-color": [{
        "mask-y-to": q()
      }],
      "mask-image-radial": [{
        "mask-radial": [ct, ot]
      }],
      "mask-image-radial-from-pos": [{
        "mask-radial-from": bt()
      }],
      "mask-image-radial-to-pos": [{
        "mask-radial-to": bt()
      }],
      "mask-image-radial-from-color": [{
        "mask-radial-from": q()
      }],
      "mask-image-radial-to-color": [{
        "mask-radial-to": q()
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
        "mask-radial-at": Y()
      }],
      "mask-image-conic-pos": [{
        "mask-conic": [kt]
      }],
      "mask-image-conic-from-pos": [{
        "mask-conic-from": bt()
      }],
      "mask-image-conic-to-pos": [{
        "mask-conic-to": bt()
      }],
      "mask-image-conic-from-color": [{
        "mask-conic-from": q()
      }],
      "mask-image-conic-to-color": [{
        "mask-conic-to": q()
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
        mask: A()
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
        mask: tt()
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
        mask: ["none", ct, ot]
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
          ct,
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
        brightness: [kt, ct, ot]
      }],
      /**
       * Contrast
       * @see https://tailwindcss.com/docs/contrast
       */
      contrast: [{
        contrast: [kt, ct, ot]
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
          k,
          Ti,
          zi
        ]
      }],
      /**
       * Drop Shadow Color
       * @see https://tailwindcss.com/docs/filter-drop-shadow#setting-the-shadow-color
       */
      "drop-shadow-color": [{
        "drop-shadow": q()
      }],
      /**
       * Grayscale
       * @see https://tailwindcss.com/docs/grayscale
       */
      grayscale: [{
        grayscale: ["", kt, ct, ot]
      }],
      /**
       * Hue Rotate
       * @see https://tailwindcss.com/docs/hue-rotate
       */
      "hue-rotate": [{
        "hue-rotate": [kt, ct, ot]
      }],
      /**
       * Invert
       * @see https://tailwindcss.com/docs/invert
       */
      invert: [{
        invert: ["", kt, ct, ot]
      }],
      /**
       * Saturate
       * @see https://tailwindcss.com/docs/saturate
       */
      saturate: [{
        saturate: [kt, ct, ot]
      }],
      /**
       * Sepia
       * @see https://tailwindcss.com/docs/sepia
       */
      sepia: [{
        sepia: ["", kt, ct, ot]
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
          ct,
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
        "backdrop-brightness": [kt, ct, ot]
      }],
      /**
       * Backdrop Contrast
       * @see https://tailwindcss.com/docs/backdrop-contrast
       */
      "backdrop-contrast": [{
        "backdrop-contrast": [kt, ct, ot]
      }],
      /**
       * Backdrop Grayscale
       * @see https://tailwindcss.com/docs/backdrop-grayscale
       */
      "backdrop-grayscale": [{
        "backdrop-grayscale": ["", kt, ct, ot]
      }],
      /**
       * Backdrop Hue Rotate
       * @see https://tailwindcss.com/docs/backdrop-hue-rotate
       */
      "backdrop-hue-rotate": [{
        "backdrop-hue-rotate": [kt, ct, ot]
      }],
      /**
       * Backdrop Invert
       * @see https://tailwindcss.com/docs/backdrop-invert
       */
      "backdrop-invert": [{
        "backdrop-invert": ["", kt, ct, ot]
      }],
      /**
       * Backdrop Opacity
       * @see https://tailwindcss.com/docs/backdrop-opacity
       */
      "backdrop-opacity": [{
        "backdrop-opacity": [kt, ct, ot]
      }],
      /**
       * Backdrop Saturate
       * @see https://tailwindcss.com/docs/backdrop-saturate
       */
      "backdrop-saturate": [{
        "backdrop-saturate": [kt, ct, ot]
      }],
      /**
       * Backdrop Sepia
       * @see https://tailwindcss.com/docs/backdrop-sepia
       */
      "backdrop-sepia": [{
        "backdrop-sepia": ["", kt, ct, ot]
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
        "border-spacing": h()
      }],
      /**
       * Border Spacing X
       * @see https://tailwindcss.com/docs/border-spacing
       */
      "border-spacing-x": [{
        "border-spacing-x": h()
      }],
      /**
       * Border Spacing Y
       * @see https://tailwindcss.com/docs/border-spacing
       */
      "border-spacing-y": [{
        "border-spacing-y": h()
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
        transition: ["", "all", "colors", "opacity", "shadow", "transform", "none", ct, ot]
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
        duration: [kt, "initial", ct, ot]
      }],
      /**
       * Transition Timing Function
       * @see https://tailwindcss.com/docs/transition-timing-function
       */
      ease: [{
        ease: ["linear", "initial", G, ct, ot]
      }],
      /**
       * Transition Delay
       * @see https://tailwindcss.com/docs/transition-delay
       */
      delay: [{
        delay: [kt, ct, ot]
      }],
      /**
       * Animation
       * @see https://tailwindcss.com/docs/animation
       */
      animate: [{
        animate: ["none", S, ct, ot]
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
        perspective: [z, ct, ot]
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
        rotate: cn()
      }],
      /**
       * Rotate X
       * @see https://tailwindcss.com/docs/rotate
       */
      "rotate-x": [{
        "rotate-x": cn()
      }],
      /**
       * Rotate Y
       * @see https://tailwindcss.com/docs/rotate
       */
      "rotate-y": [{
        "rotate-y": cn()
      }],
      /**
       * Rotate Z
       * @see https://tailwindcss.com/docs/rotate
       */
      "rotate-z": [{
        "rotate-z": cn()
      }],
      /**
       * Scale
       * @see https://tailwindcss.com/docs/scale
       */
      scale: [{
        scale: Ee()
      }],
      /**
       * Scale X
       * @see https://tailwindcss.com/docs/scale
       */
      "scale-x": [{
        "scale-x": Ee()
      }],
      /**
       * Scale Y
       * @see https://tailwindcss.com/docs/scale
       */
      "scale-y": [{
        "scale-y": Ee()
      }],
      /**
       * Scale Z
       * @see https://tailwindcss.com/docs/scale
       */
      "scale-z": [{
        "scale-z": Ee()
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
        skew: Ne()
      }],
      /**
       * Skew X
       * @see https://tailwindcss.com/docs/skew
       */
      "skew-x": [{
        "skew-x": Ne()
      }],
      /**
       * Skew Y
       * @see https://tailwindcss.com/docs/skew
       */
      "skew-y": [{
        "skew-y": Ne()
      }],
      /**
       * Transform
       * @see https://tailwindcss.com/docs/transform
       */
      transform: [{
        transform: [ct, ot, "", "none", "gpu", "cpu"]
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
        translate: je()
      }],
      /**
       * Translate X
       * @see https://tailwindcss.com/docs/translate
       */
      "translate-x": [{
        "translate-x": je()
      }],
      /**
       * Translate Y
       * @see https://tailwindcss.com/docs/translate
       */
      "translate-y": [{
        "translate-y": je()
      }],
      /**
       * Translate Z
       * @see https://tailwindcss.com/docs/translate
       */
      "translate-z": [{
        "translate-z": je()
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
        zoom: [gn, ct, ot]
      }],
      // ---------------------
      // --- Interactivity ---
      // ---------------------
      /**
       * Accent Color
       * @see https://tailwindcss.com/docs/accent-color
       */
      accent: [{
        accent: q()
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
        caret: q()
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
        cursor: ["auto", "default", "pointer", "wait", "text", "move", "help", "not-allowed", "none", "context-menu", "progress", "cell", "crosshair", "vertical-text", "alias", "copy", "no-drop", "grab", "grabbing", "all-scroll", "col-resize", "row-resize", "n-resize", "e-resize", "s-resize", "w-resize", "ne-resize", "nw-resize", "se-resize", "sw-resize", "ew-resize", "ns-resize", "nesw-resize", "nwse-resize", "zoom-in", "zoom-out", ct, ot]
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
        "scrollbar-thumb": q()
      }],
      /**
       * Scrollbar Track Color
       * @see https://tailwindcss.com/docs/scrollbar-color
       */
      "scrollbar-track-color": [{
        "scrollbar-track": q()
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
        "scroll-m": h()
      }],
      /**
       * Scroll Margin Inline
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mx": [{
        "scroll-mx": h()
      }],
      /**
       * Scroll Margin Block
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-my": [{
        "scroll-my": h()
      }],
      /**
       * Scroll Margin Inline Start
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-ms": [{
        "scroll-ms": h()
      }],
      /**
       * Scroll Margin Inline End
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-me": [{
        "scroll-me": h()
      }],
      /**
       * Scroll Margin Block Start
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mbs": [{
        "scroll-mbs": h()
      }],
      /**
       * Scroll Margin Block End
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mbe": [{
        "scroll-mbe": h()
      }],
      /**
       * Scroll Margin Top
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mt": [{
        "scroll-mt": h()
      }],
      /**
       * Scroll Margin Right
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mr": [{
        "scroll-mr": h()
      }],
      /**
       * Scroll Margin Bottom
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mb": [{
        "scroll-mb": h()
      }],
      /**
       * Scroll Margin Left
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-ml": [{
        "scroll-ml": h()
      }],
      /**
       * Scroll Padding
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-p": [{
        "scroll-p": h()
      }],
      /**
       * Scroll Padding Inline
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-px": [{
        "scroll-px": h()
      }],
      /**
       * Scroll Padding Block
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-py": [{
        "scroll-py": h()
      }],
      /**
       * Scroll Padding Inline Start
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-ps": [{
        "scroll-ps": h()
      }],
      /**
       * Scroll Padding Inline End
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pe": [{
        "scroll-pe": h()
      }],
      /**
       * Scroll Padding Block Start
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pbs": [{
        "scroll-pbs": h()
      }],
      /**
       * Scroll Padding Block End
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pbe": [{
        "scroll-pbe": h()
      }],
      /**
       * Scroll Padding Top
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pt": [{
        "scroll-pt": h()
      }],
      /**
       * Scroll Padding Right
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pr": [{
        "scroll-pr": h()
      }],
      /**
       * Scroll Padding Bottom
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pb": [{
        "scroll-pb": h()
      }],
      /**
       * Scroll Padding Left
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pl": [{
        "scroll-pl": h()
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
        "will-change": ["auto", "scroll", "contents", "transform", ct, ot]
      }],
      // -----------
      // --- SVG ---
      // -----------
      /**
       * Fill
       * @see https://tailwindcss.com/docs/fill
       */
      fill: [{
        fill: ["none", ...q()]
      }],
      /**
       * Stroke Width
       * @see https://tailwindcss.com/docs/stroke-width
       */
      "stroke-w": [{
        stroke: [kt, ar, Oa, km]
      }],
      /**
       * Stroke
       * @see https://tailwindcss.com/docs/stroke
       */
      stroke: [{
        stroke: ["none", ...q()]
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
}, Y1 = /* @__PURE__ */ y1(G1);
function Ot(...n) {
  return Y1(jp(n));
}
function V1(n, a, r) {
  return n.filter((i, s) => s !== a && (i.start + i.end) / 2 < r).length;
}
function K1(n, a, r, i) {
  const s = n.map(() => 0), c = n[a];
  if (!c) return s;
  const f = n[a + 1], d = n[a - 1], p = c.end - c.start + (f ? f.start - c.end : d ? c.start - d.end : 0);
  return n.forEach((b, v) => {
    a < r && v > a && v <= r ? s[v] = -p : r < a && v >= r && v < a && (s[v] = p);
  }), s[a] = Math.min(Math.max(i, n[0].start - c.start), n[n.length - 1].end - c.end), s;
}
const Nm = ["transform", "transition", "zIndex", "filter", "pointerEvents", "position"];
function Q1(n, a) {
  for (let r = n.parentElement; r; r = r.parentElement) {
    const i = getComputedStyle(r)[a === "x" ? "overflowX" : "overflowY"];
    if ((i === "auto" || i === "scroll") && (a === "x" ? r.scrollWidth > r.clientWidth : r.scrollHeight > r.clientHeight)) return r;
  }
  return null;
}
function X1(n, a, r, i) {
  const s = n[a] ? Q1(n[a], r) : null, c = () => s ? r === "x" ? s.scrollLeft : s.scrollTop : 0, f = (C) => (r === "x" ? C.clientX : C.clientY) + c(), d = f(i), p = c(), b = n.map((C) => {
    const G = C.getBoundingClientRect();
    return r === "x" ? { start: G.left + p, end: G.right + p } : { start: G.top + p, end: G.bottom + p };
  }), v = n.map((C) => Nm.map((G) => C.style[G])), g = typeof matchMedia == "function" && matchMedia("(prefers-reduced-motion: reduce)").matches, y = r === "x" ? "translateX" : "translateY";
  let k = !1;
  const T = { to: a };
  n.forEach((C, G) => {
    if (C.style.pointerEvents = "none", G !== a) {
      g || (C.style.transition = "transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)");
      return;
    }
    getComputedStyle(C).position === "static" && (C.style.position = "relative"), C.style.zIndex = "30", C.style.filter = "drop-shadow(0 6px 10px rgba(0, 0, 0, 0.45))";
  });
  const z = (C, G) => {
    T.to = C, K1(b, a, C, G).forEach((S, Q) => {
      n[Q].style.transform = S ? `${y}(${S}px)` : "";
    });
  };
  return {
    from: a,
    get to() {
      return T.to;
    },
    slot: (C) => V1(b, a, f(C)),
    apply: (C, G) => {
      k || z(C, f(G) - d);
    },
    rest: () => {
      k || z(a, 0);
    },
    end: () => {
      k || (k = !0, n.forEach((C, G) => Nm.forEach((S, Q) => {
        C.style[S] = v[G][Q];
      })));
    }
  };
}
const Z1 = 5;
let tc = !1;
function J1(n, a) {
  if (n.button !== 0 || tc) return;
  const r = { clientX: n.clientX, clientY: n.clientY }, i = n.currentTarget, s = n.pointerId;
  let c = null, f, d = !1;
  const p = { cursor: document.body.style.cursor, userSelect: document.body.style.userSelect }, b = (T) => {
    if (d) return;
    d = !0, window.removeEventListener("pointermove", v), window.removeEventListener("pointerup", g), window.removeEventListener("pointercancel", y), window.removeEventListener("keydown", k, !0), window.removeEventListener("blur", y), i.removeEventListener("lostpointercapture", y);
    try {
      i.releasePointerCapture(s);
    } catch {
    }
    if (!c) return;
    tc = !1, document.body.style.cursor = p.cursor, document.body.style.userSelect = p.userSelect, c.end();
    const z = (C) => C.stopPropagation();
    window.addEventListener("click", z, { capture: !0, once: !0 }), setTimeout(() => window.removeEventListener("click", z, !0), 0), f?.(), a.onEnd(T, c);
  }, v = (T) => {
    if (!c) {
      if (Math.hypot(T.clientX - r.clientX, T.clientY - r.clientY) < Z1) return;
      const z = a.items();
      c = X1(z, a.from(z), a.axis, r), tc = !0, document.body.style.cursor = "grabbing", document.body.style.userSelect = "none";
      try {
        i.setPointerCapture(s);
      } catch {
      }
      i.addEventListener("lostpointercapture", y);
      const C = a.onStart?.();
      f = typeof C == "function" ? C : void 0;
    }
    a.onMove(T, c);
  }, g = () => b(!0), y = () => b(!1), k = (T) => {
    T.key === "Escape" && (T.stopPropagation(), b(!1));
  };
  window.addEventListener("pointermove", v), window.addEventListener("pointerup", g), window.addEventListener("pointercancel", y), window.addEventListener("keydown", k, !0), window.addEventListener("blur", y);
}
const Zp = typeof navigator < "u" && /Mac/i.test(navigator.platform), ts = {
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
for (let n = 1; n <= 12; n++) ts[`f${n}`] = `F${n}`;
const $1 = Object.fromEntries(Object.entries(ts).map(([n, a]) => [a, n])), W1 = {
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
function F1(n) {
  const a = /^Key([A-Z])$/.exec(n) ?? /^Digit(\d)$/.exec(n);
  return a ? a[1].toLowerCase() : $1[n];
}
const zm = /* @__PURE__ */ new Map();
function Jp(n, a = Zp) {
  const r = `${a}|${n}`, i = zm.get(r);
  if (i) return i;
  const s = { cmd: !1, ctrl: !1, shift: !1, alt: !1, code: "" };
  for (const c of n.split("+"))
    if (c === "mod")
      a ? s.cmd = !0 : (s.ctrl = !0, s.shift = !0);
    else if (c === "cmd" || c === "ctrl" || c === "shift" || c === "alt") s[c] = !0;
    else if (/^[a-z]$/.test(c))
      s.code = `Key${c.toUpperCase()}`, s.letter = c;
    else if (/^[0-9]$/.test(c)) s.code = `Digit${c}`;
    else if (ts[c]) s.code = ts[c];
    else throw new Error(`unknown key "${c}" in "${n}"`);
  if (!s.code) throw new Error(`no key in "${n}"`);
  return zm.set(r, s), s;
}
new Set(["cmd+q", "cmd+h", "cmd+alt+h", "cmd+m", "cmd+ctrl+f", "cmd+z", "cmd+shift+z", "cmd+x", "cmd+c", "cmd+v", "cmd+a"].map((n) => {
  const a = Jp(n, !0);
  return [a.cmd && "cmd", a.ctrl && "ctrl", a.alt && "alt", a.shift && "shift", a.code].filter(Boolean).join("+");
}));
function I1(n, a = Zp) {
  const r = Jp(n, a), i = P1(F1(r.code) ?? "");
  return a ? `${r.ctrl ? "⌃" : ""}${r.alt ? "⌥" : ""}${r.shift ? "⇧" : ""}${r.cmd ? "⌘" : ""}${i}` : [r.ctrl && "Ctrl", r.alt && "Alt", r.shift && "Shift", i].filter(Boolean).join("+");
}
const P1 = (n) => W1[n] ?? n.toUpperCase(), Tm = (n) => typeof n == "boolean" ? `${n}` : n === 0 ? "0" : n, Cm = jp, os = (n, a) => (r) => {
  var i;
  if (a?.variants == null) return Cm(n, r?.class, r?.className);
  const { variants: s, defaultVariants: c } = a, f = Object.keys(s).map((b) => {
    const v = r?.[b], g = c?.[b];
    if (v === null) return null;
    const y = Tm(v) || Tm(g);
    return s[b][y];
  }), d = r && Object.entries(r).reduce((b, v) => {
    let [g, y] = v;
    return y === void 0 || (b[g] = y), b;
  }, {}), p = a == null || (i = a.compoundVariants) === null || i === void 0 ? void 0 : i.reduce((b, v) => {
    let { class: g, className: y, ...k } = v;
    return Object.entries(k).every((T) => {
      let [z, C] = T;
      return Array.isArray(C) ? C.includes({
        ...c,
        ...d
      }[z]) : {
        ...c,
        ...d
      }[z] === C;
    }) ? [
      ...b,
      g,
      y
    ] : b;
  }, []);
  return Cm(n, f, p, r?.class, r?.className);
}, ty = os(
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
), ey = os(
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
function ny({ className: n, ...a } = {}) {
  return Ot(ey(a), n);
}
const $p = "shrink-0 cursor-pointer rounded-ui bg-transparent px-[0.2rem] py-[0.1rem] text-[0.8rem] leading-none text-subtext-0 [font-family:inherit] [border:none] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-accent", wr = "cursor-pointer rounded-ui bg-transparent text-subtext-0 [border:0] [font-family:inherit] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg disabled:cursor-not-allowed disabled:opacity-40", ay = os(`${wr} shrink-0 focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:-2px]`, {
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
function ly({ className: n, ...a } = {}) {
  return Ot(ay(a), n);
}
const _r = "overflow-hidden rounded-ui bg-surface-1 py-[0.3rem] shadow-[0_8px_24px_rgba(0,0,0,0.45)]", wc = os(
  "pane-context-menu__item block w-full cursor-pointer bg-transparent px-[0.9rem] py-[0.45rem] text-left text-[0.82rem] [border:none] [font-family:inherit] [transition:background_0.1s_ease] hover:bg-surface-0 disabled:cursor-not-allowed disabled:bg-transparent disabled:opacity-40",
  { variants: { danger: { true: "text-red", false: "text-fg" } }, defaultVariants: { danger: !1 } }
), ry = "my-1 h-px bg-overlay-0";
function iy({ size: n = 14, className: a }) {
  return /* @__PURE__ */ L.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true", children: [
    /* @__PURE__ */ L.jsx("circle", { cx: "3.5", cy: "8", r: "1.1" }),
    /* @__PURE__ */ L.jsx("circle", { cx: "8", cy: "8", r: "1.1" }),
    /* @__PURE__ */ L.jsx("circle", { cx: "12.5", cy: "8", r: "1.1" })
  ] });
}
function sy({ size: n = 16, className: a }) {
  return /* @__PURE__ */ L.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ L.jsx("path", { d: "M6.6 1.8h2.8l.4 1.6 1.1.6 1.5-.6 1.4 2.4-1.2 1.1v1.3l1.2 1.1-1.4 2.4-1.5-.6-1.1.6-.4 1.6H6.6l-.4-1.6-1.1-.6-1.5.6-1.4-2.4 1.2-1.1V7.3L2.2 6.2l1.4-2.4 1.5.6 1.1-.6z" }),
    /* @__PURE__ */ L.jsx("circle", { cx: "8", cy: "8", r: "2" })
  ] });
}
function oy({ size: n = 14, className: a }) {
  return /* @__PURE__ */ L.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ L.jsx("path", { d: "M3.5 3.5l9 9M12.5 3.5l-9 9" }) });
}
function Wp({ size: n = 14, className: a }) {
  return /* @__PURE__ */ L.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ L.jsx("path", { d: "M8 2.5v11M2.5 8h11" }) });
}
function cy({ size: n = 14, className: a }) {
  return /* @__PURE__ */ L.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ L.jsx("rect", { x: "5.5", y: "5.5", width: "8", height: "8", rx: "1.5" }),
    /* @__PURE__ */ L.jsx("path", { d: "M10.5 3.5V3A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" })
  ] });
}
function uy({ size: n = 14, className: a }) {
  return /* @__PURE__ */ L.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ L.jsx("path", { d: "M3 8.5l3.2 3.2L13 4.5" }) });
}
const Mm = {
  connected: "host-state--connected bg-accent",
  connecting: "host-state--connecting animate-host-pulse bg-yellow",
  error: "host-state--error bg-red",
  disabled: "host-state--disabled bg-subtext-0"
};
function dy({ state: n, error: a }) {
  return /* @__PURE__ */ L.jsx(
    "span",
    {
      className: Ot("host-state inline-block h-2 w-2 shrink-0 rounded-[50%]", Mm[n] ?? Mm.disabled),
      title: n === "error" && a ? a : n
    }
  );
}
function fy({ title: n, onClose: a, children: r, testId: i }) {
  return xr(
    /* @__PURE__ */ L.jsx(
      "div",
      {
        className: "fixed inset-0 z-[2100] flex items-center justify-center bg-[rgba(0,0,0,0.55)]",
        onMouseDown: (s) => {
          s.target === s.currentTarget && a();
        },
        onKeyDown: (s) => {
          s.key === "Escape" && a();
        },
        children: /* @__PURE__ */ L.jsxs(
          "div",
          {
            className: "grid max-h-[85vh] w-[min(30rem,92vw)] gap-[0.6rem] overflow-y-auto rounded-ui bg-panel-bg p-4 shadow-[0_8px_32px_rgba(0,0,0,0.5)]",
            role: "dialog",
            "aria-modal": "true",
            "aria-label": n,
            "data-testid": i,
            children: [
              /* @__PURE__ */ L.jsx("h2", { className: "m-0 text-[0.9rem] font-semibold text-fg", children: n }),
              r
            ]
          }
        )
      }
    ),
    document.body
  );
}
const my = ["claude", "codex", "pi", "omp"].map((n) => ({ value: n, label: n })), Fp = "rounded-ui bg-surface-1 px-2 py-1 text-inherit [border:0] [font:inherit]", py = "Another view holds this terminal's input. Take control of the terminal to answer these.";
function hy(n) {
  return [n.projectId ? `in ${n.projectName ?? "a Project that is gone"}` : void 0, n.agent, n.model, n.effort ? `effort ${n.effort}` : void 0, n.worktree ? "own worktree" : void 0].filter(Boolean).join(" · ");
}
function gy(n) {
  return [n.fromProvider, n.fromLabel && `“${n.fromLabel}”`].filter(Boolean).join(" ") || "another session";
}
const by = { telegram: "Telegram", slack: "Slack", schedule: "Schedule", github: "GitHub", linear: "Linear", fake: "Test source" };
function vy(n) {
  return [by[n.source] ?? n.source, n.senderName].filter(Boolean).join(" · ");
}
function yy(n) {
  return n.task.trim().split(`
`)[0] || "Task";
}
function xy(n) {
  return n.flatMap((a) => a.items.filter((r) => r.state === "pending").map((r) => ({ card: a, item: r })));
}
function wy({ card: n, item: a, canAct: r, back: i, run: s, here: c }) {
  const f = n.efforts ?? {}, [d, p] = D.useState(a.agent), [b, v] = D.useState(a.model ?? ""), [g, y] = D.useState(a.effort ?? ""), [k, T] = D.useState(a.worktree);
  return /* @__PURE__ */ L.jsxs("div", { className: "grid gap-2 text-[0.8rem]", "data-testid": "native-cli-suggestion-details", children: [
    /* @__PURE__ */ L.jsx("div", { className: "max-h-48 overflow-y-auto whitespace-pre-wrap rounded-ui bg-surface-0 p-2", "data-testid": "native-cli-suggestion-task", children: a.task }),
    /* @__PURE__ */ L.jsxs("div", { className: "flex flex-wrap items-center gap-2", "data-testid": "native-cli-suggestion-options-form", children: [
      /* @__PURE__ */ L.jsxs("label", { className: "flex items-center gap-1", children: [
        "Agent",
        /* @__PURE__ */ L.jsx(Mc, { value: d, ariaLabel: "Agent", testId: "native-cli-suggestion-agent", onChange: p, options: my })
      ] }),
      /* @__PURE__ */ L.jsxs("label", { className: "flex items-center gap-1", children: [
        "Model",
        /* @__PURE__ */ L.jsx("input", { type: "text", value: b, placeholder: "the agent's default", "aria-label": "Model", "data-testid": "native-cli-suggestion-model", onChange: (z) => v(z.target.value), className: Ot(Fp, "w-40") })
      ] }),
      f[d] ? /* @__PURE__ */ L.jsxs("label", { className: "flex items-center gap-1", children: [
        "Effort",
        /* @__PURE__ */ L.jsx(
          Mc,
          {
            value: f[d].includes(g) ? g : "",
            ariaLabel: "Effort",
            testId: "native-cli-suggestion-effort",
            onChange: y,
            options: [{ value: "", label: "the agent's default" }, ...f[d].map((z) => ({ value: z, label: z }))]
          }
        )
      ] }) : /* @__PURE__ */ L.jsxs("span", { className: "text-subtext-0", "data-testid": "native-cli-suggestion-no-effort", children: [
        d,
        " has no effort setting"
      ] }),
      /* @__PURE__ */ L.jsxs("label", { className: "flex items-center gap-1", children: [
        /* @__PURE__ */ L.jsx("input", { type: "checkbox", checked: k, "aria-label": "Own git worktree", "data-testid": "native-cli-suggestion-worktree", onChange: (z) => T(z.target.checked) }),
        "Own worktree"
      ] })
    ] }),
    /* @__PURE__ */ L.jsxs("div", { className: "flex justify-end gap-2", children: [
      /* @__PURE__ */ L.jsx("button", { type: "button", "data-testid": "native-cli-suggestion-back", onClick: i, className: be({ size: "sm" }), children: "Back" }),
      c && /* @__PURE__ */ L.jsx("button", { type: "button", disabled: !r, "data-testid": "native-cli-suggestion-here", onClick: c, className: be({ size: "sm" }), children: "Do it here" }),
      /* @__PURE__ */ L.jsx("button", { type: "button", disabled: !r, "data-testid": "native-cli-suggestion-cancel", onClick: () => s({ action: "dismiss" }), className: be({ size: "sm" }), children: "Cancel" }),
      /* @__PURE__ */ L.jsx("button", { type: "button", disabled: !r, "data-testid": "native-cli-suggestion-approve", onClick: () => s({ action: "start", agent: d, model: b.trim(), effort: f[d]?.includes(g) ? g : "", worktree: k }), className: be({ size: "sm", variant: "soft" }), children: "Approve" })
    ] })
  ] });
}
function _y({ posts: n, canAct: a, act: r }) {
  const [i, s] = D.useState(!1), [c, f] = D.useState(""), [d, p] = D.useState({}), b = !a || i, v = async (g) => {
    s(!0), f("");
    try {
      const y = await r(g);
      if (y.outcome === "refused") f(y.reason || "Perch refused");
      else if ("postId" in g) {
        const k = g.postId;
        p((T) => {
          const z = { ...T };
          return delete z[k], z;
        });
      }
    } finally {
      s(!1);
    }
  };
  return /* @__PURE__ */ L.jsxs("section", { "aria-label": "Replies waiting to be posted", className: "grid gap-1", "data-testid": "native-cli-outbox", children: [
    /* @__PURE__ */ L.jsx("h3", { className: "m-0 text-[0.8rem] font-semibold text-subtext-0", children: "Replies waiting to be posted" }),
    /* @__PURE__ */ L.jsx("ul", { className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0", children: n.map((g) => {
      const y = d[g.id];
      return /* @__PURE__ */ L.jsxs("li", { className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]", "data-testid": "native-cli-outbox-post", "data-post": g.id, children: [
        /* @__PURE__ */ L.jsxs("div", { className: "flex items-center gap-2", children: [
          /* @__PURE__ */ L.jsxs("span", { className: "min-w-0 flex-1 truncate text-subtext-0", "data-testid": "native-cli-outbox-to", children: [
            g.kind === "report" ? "Report to " : "Reply to ",
            vy(g)
          ] }),
          /* @__PURE__ */ L.jsx("button", { type: "button", disabled: b, "data-testid": "native-cli-outbox-post-button", onClick: () => void v(y === void 0 ? { action: "post", postId: g.id } : { action: "post", postId: g.id, text: y }), className: be({ size: "sm", variant: "soft" }), children: "Post" }),
          /* @__PURE__ */ L.jsx("button", { type: "button", disabled: b || y !== void 0, "data-testid": "native-cli-outbox-edit", onClick: () => p((k) => ({ ...k, [g.id]: g.text })), className: be({ size: "sm" }), children: "Edit" }),
          /* @__PURE__ */ L.jsx("button", { type: "button", disabled: b, "data-testid": "native-cli-outbox-discard", onClick: () => void v({ action: "discard_post", postId: g.id }), className: be({ size: "sm" }), children: "Discard" })
        ] }),
        y === void 0 ? /* @__PURE__ */ L.jsx("p", { className: "m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]", "data-testid": "native-cli-outbox-text", children: g.text }) : /* @__PURE__ */ L.jsx("textarea", { "aria-label": "Reply text", "data-testid": "native-cli-outbox-editor", value: y, rows: 4, onChange: (k) => p((T) => ({ ...T, [g.id]: k.target.value })), className: Ot(Fp, "w-full resize-y") }),
        g.file && /* @__PURE__ */ L.jsxs("span", { className: "text-subtext-0", children: [
          "File: ",
          /* @__PURE__ */ L.jsx("code", { children: g.file })
        ] })
      ] }, g.id);
    }) }),
    c && /* @__PURE__ */ L.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-outbox-note", children: c })
  ] });
}
function ky({ held: n, canAct: a, act: r, onOpen: i }) {
  const [s, c] = D.useState(!1), [f, d] = D.useState(""), p = !a || s, b = async (v) => {
    c(!0), d("");
    try {
      const g = await r(v);
      g.outcome === "refused" && d(g.reason || "Perch refused");
    } finally {
      c(!1);
    }
  };
  return /* @__PURE__ */ L.jsxs("section", { "aria-label": "Messages waiting for you", className: "grid gap-1", "data-testid": "native-cli-inbound", children: [
    /* @__PURE__ */ L.jsx("h3", { className: "m-0 text-[0.8rem] font-semibold text-subtext-0", children: "Messages waiting for you" }),
    /* @__PURE__ */ L.jsx("ul", { className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0", children: n.map((v) => /* @__PURE__ */ L.jsxs("li", { className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]", "data-testid": "native-cli-held", "data-held": v.id, children: [
      /* @__PURE__ */ L.jsxs("div", { className: "flex items-center gap-2", children: [
        /* @__PURE__ */ L.jsx("span", { className: "min-w-0 flex-1 truncate text-subtext-0", "data-testid": "native-cli-held-from", children: gy(v) }),
        /* @__PURE__ */ L.jsx("button", { type: "button", "data-testid": "native-cli-held-open", onClick: () => i(v.fromSessionId), className: be({ size: "sm" }), children: "Open" }),
        /* @__PURE__ */ L.jsx("button", { type: "button", disabled: p, "data-testid": "native-cli-held-deliver", onClick: () => void b({ action: "deliver", messageId: v.id }), className: be({ size: "sm", variant: "soft" }), children: "Deliver" }),
        /* @__PURE__ */ L.jsx("button", { type: "button", disabled: p, "data-testid": "native-cli-held-discard", onClick: () => void b({ action: "discard", messageId: v.id }), className: be({ size: "sm" }), children: "Discard" })
      ] }),
      /* @__PURE__ */ L.jsxs("p", { className: "m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]", "data-testid": "native-cli-held-text", children: [
        v.text,
        v.truncated ? " …" : ""
      ] })
    ] }, v.id)) }),
    f && /* @__PURE__ */ L.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-inbound-note", children: f }),
    n.length > 1 && /* @__PURE__ */ L.jsxs("div", { className: "flex justify-end gap-2", children: [
      /* @__PURE__ */ L.jsx("button", { type: "button", disabled: p, "data-testid": "native-cli-held-discard-all", onClick: () => void b({ action: "discard_all" }), className: be({ size: "sm" }), children: "Discard all" }),
      /* @__PURE__ */ L.jsxs("button", { type: "button", disabled: p, "data-testid": "native-cli-held-deliver-all", onClick: () => void b({ action: "deliver_all" }), className: be({ size: "sm", variant: "soft" }), children: [
        "Deliver all (",
        n.length,
        ")"
      ] })
    ] })
  ] });
}
function Sy({ cards: n, canAct: a, onAct: r, onClose: i, inbound: s, onSendHere: c }) {
  const [f, d] = D.useState(!1), [p, b] = D.useState({}), [v, g] = D.useState(null), y = D.useRef([]), k = xy(n), T = k.find((w) => w.item.id === v), z = s?.state.held ?? [], C = (s?.state.posts ?? []).filter((w) => w.state === "held"), G = k.length + z.length + C.length;
  ht(() => {
    G || i();
  }, [G, i]);
  const S = !a || f, Q = (w, h) => {
    const x = h.outcome === "started" || h.outcome === "dismissed" || h.outcome === "handed";
    b((N) => ({ ...N, [w]: x ? "" : h.reason || (h.outcome === "partial" ? "Some tasks were not started" : "Perch refused") }));
  }, Y = async (w, h, x) => {
    d(!0);
    try {
      Q(w, await r(h, x));
    } finally {
      d(!1);
    }
  }, J = async (w) => {
    d(!0);
    try {
      let h = "";
      for (const x of new Set(k.map((N) => N.card))) {
        const N = await r(x.id, w);
        !(N.outcome === "started" || N.outcome === "dismissed" || N.outcome === "handed") && !h && (h = N.reason || "Perch refused");
      }
      b((x) => ({ ...x, all: h }));
    } finally {
      d(!1);
    }
  }, I = async (w, h) => {
    if (c) {
      d(!0);
      try {
        const x = await c(h.task);
        x.ok ? Q(h.id, await r(w, { action: "handed", suggestionId: h.id })) : b((N) => ({ ...N, [h.id]: x.reason || "The message was not sent" }));
      } finally {
        d(!1);
      }
    }
  };
  return /* @__PURE__ */ L.jsxs(Eh, { title: T ? "Pending decision" : `Pending decisions (${G})`, onClose: i, testId: "terminal-decisions", children: [
    !a && /* @__PURE__ */ L.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-lease", children: py }),
    T ? /* @__PURE__ */ L.jsxs(L.Fragment, { children: [
      p[T.item.id] && /* @__PURE__ */ L.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: p[T.item.id] }),
      /* @__PURE__ */ L.jsx(
        wy,
        {
          card: T.card,
          item: T.item,
          canAct: !S,
          back: () => g(null),
          run: (w) => void Y(T.item.id, T.card.id, { ...w, suggestionId: T.item.id }),
          here: c ? () => void I(T.card.id, T.item) : void 0
        },
        T.item.id
      )
    ] }) : /* @__PURE__ */ L.jsxs(L.Fragment, { children: [
      k.length > 0 && /* @__PURE__ */ L.jsxs(L.Fragment, { children: [
        /* @__PURE__ */ L.jsx("ul", { className: "m-0 grid max-h-[50vh] list-none gap-1 overflow-y-auto p-0", "aria-label": "Pending decisions", children: k.map(({ card: w, item: h }, x) => /* @__PURE__ */ L.jsxs(
          "li",
          {
            ref: (N) => {
              y.current[x] = N;
            },
            tabIndex: 0,
            autoFocus: x === 0,
            "data-testid": "native-cli-suggestion",
            "data-suggestion": h.id,
            className: "flex items-center gap-2 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem] focus-visible:outline focus-visible:outline-1 focus-visible:outline-fg",
            onKeyDown: (N) => {
              N.nativeEvent.isComposing || (N.key === "Enter" && N.target === N.currentTarget && !S ? (N.preventDefault(), Y(h.id, w.id, { action: "start", suggestionId: h.id })) : N.key === "ArrowDown" ? (N.preventDefault(), y.current[x + 1]?.focus()) : N.key === "ArrowUp" && (N.preventDefault(), y.current[x - 1]?.focus()));
            },
            children: [
              /* @__PURE__ */ L.jsxs("button", { type: "button", title: h.task, "data-testid": "native-cli-suggestion-open", onClick: () => g(h.id), className: "grid min-w-0 flex-1 gap-0.5 text-left text-inherit [background:none] [border:0] [font:inherit]", children: [
                /* @__PURE__ */ L.jsx("span", { className: "truncate", "data-testid": "native-cli-suggestion-name", children: yy(h) }),
                p[h.id] ? /* @__PURE__ */ L.jsx("span", { className: "truncate text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: p[h.id] }) : /* @__PURE__ */ L.jsx("span", { className: "truncate text-subtext-0", "data-testid": "native-cli-suggestion-options", children: hy(h) })
              ] }),
              /* @__PURE__ */ L.jsx("button", { type: "button", disabled: S, "data-testid": "native-cli-suggestion-approve", onClick: () => void Y(h.id, w.id, { action: "start", suggestionId: h.id }), className: be({ size: "sm", variant: "soft" }), children: "Approve" }),
              /* @__PURE__ */ L.jsx("button", { type: "button", disabled: S, "data-testid": "native-cli-suggestion-cancel", onClick: () => void Y(h.id, w.id, { action: "dismiss", suggestionId: h.id }), className: be({ size: "sm" }), children: "Cancel" })
            ]
          },
          h.id
        )) }),
        p.all && /* @__PURE__ */ L.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: p.all }),
        /* @__PURE__ */ L.jsxs("div", { className: "flex justify-end gap-2", children: [
          /* @__PURE__ */ L.jsx("button", { type: "button", disabled: S, "data-testid": "native-cli-suggestion-cancel-all", onClick: () => void J({ action: "dismiss" }), className: be({ size: "sm" }), children: "Cancel all" }),
          /* @__PURE__ */ L.jsx("button", { type: "button", disabled: S, "data-testid": "native-cli-suggestion-approve-all", onClick: () => void J({ action: "start_all" }), className: be({ size: "sm", variant: "soft" }), children: "Approve all" })
        ] })
      ] }),
      s && C.length > 0 && /* @__PURE__ */ L.jsx(_y, { posts: C, canAct: a, act: s.act }),
      s && z.length > 0 && /* @__PURE__ */ L.jsx(ky, { held: z, canAct: a, act: s.act, onOpen: s.onOpen })
    ] })
  ] });
}
//! markdown.mjs: how much of a Markdown file the preview renders, cut where the web cuts it (`renderFilePreview` in
//! `packages/web/src/markdown.ts`). The document itself is drawn by the window's Markdown engine (`MarkdownPreview` in
//! `sdk.mjs`, `perch-markdown`).
const Ui = 2e5;
function Ey(n) {
  if (n.length <= Ui) return { source: n, truncated: !1 };
  const a = n.lastIndexOf(`
`, Ui);
  return { source: n.slice(0, a > 0 ? a : Ui), truncated: !0 };
}
function Ny(n) {
  const a = String(n ?? "").trim().split(/\n\s*\n/), r = (i, s) => {
    if (/^\s*(```|~~~)/.test(i)) return 0;
    const c = (s === "top" ? i.split(`
`)[0] : i.split(`
`).pop()) ?? "", f = i.split(`
`)[0], d = /^\s*(#{1,6})\s/.exec(s === "top" ? f : c);
    return d ? Math.round((s === "top" ? 0.6 : 0.3) * [1.25, 1.12, 1, 1, 1, 1][d[1].length - 1] * 1e4) / 1e4 : /^\s*([-*+]|\d+[.)])\s/.test(f) ? s === "top" ? 0.3 : 0.5 : /^\s*\|/.test(f) ? 0.46 : /^\s*>/.test(f) ? 0.4 : /^\s*([-*_])(\s*\1){2,}\s*$/.test(c) ? 0.75 : 0;
  };
  return { top: r(a[0] ?? "", "top"), bottom: r(a[a.length - 1] ?? "", "bottom") };
}
//! The host this copy of the runtime serves (`bindHost`, from the screen's `screen.js`). Each screen's folder has its
//! own runtime, and each copy of the screen (each pane's header, each time a floating screen opens) its own host, but
//! the mods share one script context: `globalThis.perch` is not this folder's. `@perch/sdk` and the web modules the
//! native chat runs on (`chat/`) read it here.
let qi = null;
const zy = (n) => {
  qi = n;
};
function dt() {
  const n = (typeof qi == "function" ? qi() : qi) ?? globalThis.perch;
  if (!n) throw new Error("@perch/sdk: no perch host (globalThis.perch) is set");
  return n;
}
const Ci = 4, lr = 8, Ty = "flex w-full cursor-pointer items-center justify-between gap-3 px-[0.9rem] py-[0.4rem] text-left text-[0.82rem] text-fg max-[700px]:min-h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-40", Am = (n) => n.text ?? (typeof n.label == "string" ? n.label : n.value);
function Cy({ value: n, onChange: a, options: r, className: i, ariaLabel: s, testId: c, id: f, title: d, disabled: p, placeholder: b, freeText: v, onKeyDown: g }) {
  const y = D.useId(), [k, T] = D.useState(!1), [z, C] = D.useState(-1), [G, S] = D.useState(!1), Q = D.useRef(null), Y = D.useRef(null), [J, I] = D.useState(null), w = D.useRef({ text: "", at: 0 }), h = v && G && n ? r.filter((H) => Am(H).toLowerCase().includes(n.toLowerCase()) || H.value.toLowerCase().includes(n.toLowerCase())) : r, x = r.find((H) => H.value === n), N = (H) => `${y}-${H}`;
  function E(H) {
    p || (C(H), T(!0));
  }
  function M() {
    T(!1), S(!1), C(-1);
  }
  function B(H) {
    !H || H.disabled || (a(H.value), M());
  }
  function X(H, q) {
    for (let A = 1; A <= h.length; A++) {
      const F = (H + q * A + h.length * A) % h.length;
      if (!h[F].disabled) return F;
    }
    return H;
  }
  const W = () => h.findIndex((H) => !H.disabled), R = () => h.length - 1 - [...h].reverse().findIndex((H) => !H.disabled);
  _l(() => {
    if (!k || !Q.current) {
      I(null);
      return;
    }
    const H = Q.current.getBoundingClientRect(), q = window.innerHeight - H.bottom - Ci - lr, A = H.top - Ci - lr, F = q < 160 && A > q;
    I({
      // A row across the window (less its margins) holding the list at the trigger's left edge.
      row: { left: lr, width: window.innerWidth - 2 * lr, ...F ? { bottom: window.innerHeight - H.top + Ci } : { top: H.bottom + Ci } },
      start: Math.max(0, H.left - lr),
      maxHeight: Math.min(F ? A : q, 320)
    });
  }, [k, h.length]), ht(() => {
    if (!k) return;
    const H = (q) => {
      const A = q.target;
      (A === document || A instanceof Node && Q.current && A.contains(Q.current)) && M();
    };
    return window.addEventListener("resize", M), window.addEventListener("scroll", H, !0), () => {
      window.removeEventListener("resize", M), window.removeEventListener("scroll", H, !0);
    };
  }, [k]), ht(() => {
    const H = k && z >= 0 ? document.getElementById(N(z)) : null, q = Y.current;
    !H || !q || (H.offsetTop < q.scrollTop ? q.scrollTop = H.offsetTop : H.offsetTop + H.offsetHeight > q.scrollTop + q.clientHeight && (q.scrollTop = H.offsetTop + H.offsetHeight - q.clientHeight));
  }, [k, z, J]), Pp(k, (H) => {
    H || M();
  }, Q, Y);
  function j(H) {
    if (H.nativeEvent.isComposing) return;
    const q = () => {
      H.preventDefault(), H.stopPropagation();
    }, { key: A } = H;
    if (k) {
      if (A === "Escape") {
        q(), M();
        return;
      } else if (A === "Tab")
        M();
      else if (A === "ArrowDown" || A === "ArrowUp") {
        q(), h.length && C(z < 0 ? A === "ArrowDown" ? W() : R() : X(z, A === "ArrowDown" ? 1 : -1));
        return;
      } else if (A === "Home" && !v) {
        q(), C(W());
        return;
      } else if (A === "End" && !v) {
        q(), C(R());
        return;
      } else if (A === "Enter" || A === " " && !v) {
        if (z >= 0 && h[z]) {
          q(), B(h[z]);
          return;
        }
        if (!v) {
          q(), M();
          return;
        }
      } else if (!v && A.length === 1 && !H.metaKey && !H.ctrlKey && !H.altKey) {
        const F = Date.now();
        w.current = { text: (F - w.current.at > 600 ? "" : w.current.text) + A.toLowerCase(), at: F };
        const tt = Math.max(z, 0), lt = [...h.slice(tt + (w.current.text.length === 1 ? 1 : 0)), ...h.slice(0, tt + 1)].find((rt) => !rt.disabled && Am(rt).toLowerCase().startsWith(w.current.text));
        lt && (q(), C(h.indexOf(lt)));
        return;
      }
    } else if (A === "ArrowDown" || A === "ArrowUp" || !v && (A === "Enter" || A === " ")) {
      q(), E(Math.max(0, h.findIndex((F) => F.value === n)));
      return;
    }
    g?.(H);
  }
  const V = {
    ref: (H) => {
      Q.current = H;
    },
    id: f,
    title: d,
    disabled: p,
    "aria-label": s,
    "aria-expanded": k,
    "aria-controls": k ? y : void 0,
    "aria-activedescendant": k && z >= 0 ? N(z) : void 0,
    "data-testid": c,
    onKeyDown: j
  };
  return /* @__PURE__ */ L.jsxs(L.Fragment, { children: [
    v ? /* @__PURE__ */ L.jsx(
      "input",
      {
        ...V,
        type: "text",
        role: "combobox",
        "aria-autocomplete": "list",
        autoComplete: "off",
        placeholder: b,
        className: i,
        value: n,
        onChange: (H) => {
          a(H.target.value), S(!0), k ? C(-1) : (C(-1), T(!0));
        },
        onBlur: () => M()
      }
    ) : /* @__PURE__ */ L.jsxs(
      "button",
      {
        ...V,
        type: "button",
        role: "combobox",
        "aria-haspopup": "listbox",
        "data-value": n,
        className: Ot("inline-flex items-center justify-between gap-2 text-left [font-family:inherit] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50", i),
        onClick: () => k ? M() : E(Math.max(0, h.findIndex((H) => H.value === n))),
        children: [
          /* @__PURE__ */ L.jsx("span", { className: "min-w-0 flex-1 truncate", children: x ? x.label : b ?? "" }),
          /* @__PURE__ */ L.jsx(Zc, { open: !0, className: "shrink-0 text-subtext-0" })
        ]
      }
    ),
    k && h.length > 0 && J && xr(
      // The list is as wide as its longest label (a session title, a path), never wider than the row. Where it would
      // pass the window's right edge, the space before it gives way and it slides back inside: the layout places it,
      // in the same frame, with nothing measured but the trigger.
      /* @__PURE__ */ L.jsxs("div", { className: "pointer-events-none fixed z-[9999] flex items-start", style: J.row, children: [
        /* @__PURE__ */ L.jsx("div", { "aria-hidden": "true", className: "min-w-0 shrink", style: { flexBasis: J.start } }),
        /* @__PURE__ */ L.jsx(
          "div",
          {
            ref: Y,
            id: y,
            role: "listbox",
            "aria-label": s,
            className: Ot("pointer-events-auto max-w-full shrink-0", _r),
            style: { maxHeight: J.maxHeight, overflowY: "auto" },
            onMouseDown: (H) => {
              H.preventDefault(), H.stopPropagation();
            },
            onClick: (H) => H.stopPropagation(),
            children: h.map((H, q) => /* @__PURE__ */ L.jsxs(
              "div",
              {
                id: N(q),
                role: "option",
                "aria-selected": H.value === n,
                "aria-disabled": H.disabled || void 0,
                "data-value": H.value,
                className: Ot(Ty, q === z && !H.disabled && "bg-surface-0"),
                onMouseEnter: () => {
                  H.disabled || C(q);
                },
                onClick: () => B(H),
                children: [
                  /* @__PURE__ */ L.jsx("span", { className: "min-w-0 truncate", children: H.label }),
                  H.value === n && /* @__PURE__ */ L.jsx("span", { "aria-hidden": "true", className: "shrink-0 text-accent", children: "✓" })
                ]
              },
              H.value
            ))
          }
        )
      ] }),
      document.body
    )
  ] });
}
const jm = 230, My = 370;
function Ay({ x: n, y: a, readOnly: r, canUndo: i, canRedo: s, hasSelection: c, onClose: f, actions: d }) {
  const p = D.useRef(null);
  ht(() => {
    const y = (T) => {
      p.current?.contains(T.target) || f();
    }, k = (T) => {
      T.key === "Escape" && (T.preventDefault(), f());
    };
    return document.addEventListener("mousedown", y), document.addEventListener("keydown", k), window.addEventListener("blur", f), window.addEventListener("resize", f), () => {
      document.removeEventListener("mousedown", y), document.removeEventListener("keydown", k), window.removeEventListener("blur", f), window.removeEventListener("resize", f);
    };
  }, [f]);
  const b = (y, k) => Cc(yh ? y : k), v = (y, k, T, z, C = !1) => /* @__PURE__ */ L.jsxs("button", { type: "button", className: Ot(xh(), "flex items-center justify-between gap-6"), "data-testid": T, disabled: C, onClick: k, children: [
    /* @__PURE__ */ L.jsx("span", { children: y }),
    /* @__PURE__ */ L.jsx("span", { className: "text-[0.72rem] text-subtext-0", children: z })
  ] }), g = d.askAgent;
  return xr(
    /* @__PURE__ */ L.jsxs(
      "div",
      {
        ref: p,
        className: _r,
        "data-testid": "editor-context-menu",
        style: {
          position: "fixed",
          top: Math.max(8, Math.min(a, window.innerHeight - My - 8)),
          left: Math.max(8, Math.min(n, window.innerWidth - jm - 8)),
          zIndex: 9999,
          minWidth: jm
        },
        onContextMenu: (y) => y.preventDefault(),
        children: [
          g && /* @__PURE__ */ L.jsxs(L.Fragment, { children: [
            v(c ? "Ask agent about selection…" : "Ask agent about file…", g, "editor-menu-ask-agent", ""),
            /* @__PURE__ */ L.jsx("div", { className: Yi })
          ] }),
          v("Undo", d.undo, "editor-menu-undo", b("cmd+z", "ctrl+z"), r || !i),
          v("Redo", d.redo, "editor-menu-redo", b("cmd+shift+z", "ctrl+y"), r || !s),
          /* @__PURE__ */ L.jsx("div", { className: Yi }),
          v("Cut", d.cut, "editor-menu-cut", b("cmd+x", "ctrl+x"), r || !c),
          v("Copy", d.copy, "editor-menu-copy", b("cmd+c", "ctrl+c"), !c),
          v("Paste", d.paste, "editor-menu-paste", b("cmd+v", "ctrl+v"), r),
          v("Select All", d.selectAll, "editor-menu-select-all", b("cmd+a", "ctrl+a")),
          /* @__PURE__ */ L.jsx("div", { className: Yi }),
          v("Find…", d.find, "editor-menu-find", b("cmd+f", "ctrl+f")),
          !r && v("Replace…", d.replace, "editor-menu-replace", b("cmd+alt+f", "ctrl+h")),
          v("Go to Line…", d.gotoLine, "editor-menu-goto", Cc("ctrl+g"))
        ]
      }
    ),
    document.body
  );
}
const jy = "box-border min-h-[44px] cursor-pointer rounded-ui bg-transparent px-[0.7rem] py-[0.45rem] text-subtext-0 no-underline [border:0] [font-family:inherit] [font-weight:inherit] [line-height:inherit] text-[0.85rem] hover:bg-surface-1 hover:text-fg focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:2px] disabled:cursor-default disabled:opacity-[0.55]", Oy = "m-0 mt-[0.4rem] text-[0.78rem] text-subtext-0", Ry = "m-0 mb-2 text-[0.82rem] text-subtext-0", Ip = "rounded-ui bg-surface-1 text-fg [font-family:inherit]", Kc = `${Ip} px-2 py-[0.3rem] text-[0.8rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, Dy = `${Kc} min-w-[5.5rem] shrink-0`, Qc = `${Ip} min-h-[1.7rem] min-w-0 px-[0.55rem] py-[0.35rem] text-[0.82rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, By = `${Qc} flex-1 max-[700px]:flex-[1_1_100%]`, Hy = `${Qc} w-20 flex-[0_0_5rem] max-[700px]:w-24 max-[700px]:flex-[1_1_6rem]`, Uy = `${Qc} flex-[1_1_100%]`, qy = "flex flex-wrap items-center gap-[0.4rem]", Ly = "m-0 mb-2 flex list-none flex-col gap-[0.3rem] p-0", Gy = "flex items-center gap-2 max-[700px]:flex-wrap rounded-ui bg-surface-1 px-2 py-[0.35rem] text-[0.82rem]", Yy = `settings-modal__host-row ${Gy}`, Vy = "min-w-0 overflow-hidden font-semibold text-ellipsis whitespace-nowrap text-fg", Ky = "min-w-0 flex-1 max-[700px]:basis-full overflow-hidden text-[0.78rem] text-ellipsis whitespace-nowrap text-subtext-0", Xc = "shrink-0 cursor-pointer rounded-ui px-[0.7rem] py-[0.35rem] max-[700px]:min-h-11 text-[0.82rem] [border:none] [font-family:inherit] [transition:opacity_0.12s_ease] hover:opacity-[0.85] disabled:cursor-default disabled:opacity-[0.55]", Qy = `${Xc} bg-accent font-semibold text-panel-bg`, Xy = `${Xc} bg-surface-1 text-fg`, Zy = `${Xc} bg-surface-1 text-red`;
function Zc({ open: n, size: a = 12, className: r }) {
  return /* @__PURE__ */ L.jsx("svg", { className: r, width: a, height: a, viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ L.jsx("path", { d: n ? "M2.5 4.5 6 8l3.5-3.5" : "M4.5 2.5 8 6l-3.5 3.5" }) });
}
function Jy({ label: n, items: a, testId: r, side: i = "right", up: s = !1, maxHeight: c = 320 }) {
  const [f, d] = D.useState(!1), [p, b] = D.useState(!1), v = D.useRef(null), g = D.useRef(null), y = () => [...g.current?.querySelectorAll('[role="menuitem"]') ?? []];
  ht(() => {
    f && p && (y()[0]?.focus(), b(!1));
  }, [f, p]);
  const k = () => {
    d(!0), b(!0);
  }, T = (C) => {
    (C.key === "ArrowRight" || C.key === "Enter" || C.key === " ") && (C.preventDefault(), k());
  }, z = (C) => {
    const G = y(), S = G.findIndex((Q) => Q === document.activeElement);
    C.key === "ArrowDown" || C.key === "ArrowUp" ? (C.preventDefault(), G[(S + (C.key === "ArrowDown" ? 1 : G.length - 1)) % G.length]?.focus()) : (C.key === "ArrowLeft" || C.key === "Escape") && (C.preventDefault(), C.stopPropagation(), d(!1), v.current?.focus());
  };
  return /* @__PURE__ */ L.jsxs("div", { className: "group/submenu relative", children: [
    /* @__PURE__ */ L.jsxs(
      "button",
      {
        ref: v,
        type: "button",
        role: "menuitem",
        "aria-haspopup": "menu",
        "aria-expanded": f,
        className: Ot(wc(), "flex items-center justify-between gap-2"),
        "data-testid": r,
        onClick: () => f ? d(!1) : k(),
        onKeyDown: T,
        children: [
          /* @__PURE__ */ L.jsx("span", { className: "truncate", children: n }),
          /* @__PURE__ */ L.jsx(Zc, { open: !1, size: 10 })
        ]
      }
    ),
    /* @__PURE__ */ L.jsx(
      "div",
      {
        ref: g,
        role: "menu",
        "aria-label": n,
        className: Ot(
          _r,
          "absolute z-10 w-60 overflow-y-auto",
          i === "right" ? "left-full" : "right-full",
          s ? "bottom-0" : "top-0",
          f ? "block" : "hidden group-hover/submenu:block"
        ),
        style: { maxHeight: c },
        onKeyDown: z,
        children: a.map((C) => /* @__PURE__ */ L.jsx("button", { type: "button", role: "menuitem", className: wc(), "data-testid": C.testId, onClick: C.onSelect, children: /* @__PURE__ */ L.jsx("span", { className: "block truncate", children: C.label }) }, C.key))
      }
    )
  ] });
}
function $y(n) {
  return n.blocked && !n.stale ? "blocked" : n.status === "running" && !n.stale ? "working" : n.unseen ? "done" : "idle";
}
const _c = {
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
function kc(n, a) {
  return !!n.parentSessionId && n.parentSessionId !== n.id && a.some((r) => r.id === n.parentSessionId);
}
function Wy(n) {
  const a = /* @__PURE__ */ new Map();
  for (const r of n)
    kc(r, n) && a.set(r.parentSessionId, [...a.get(r.parentSessionId) ?? [], r]);
  return a.size ? n.filter((r) => !kc(r, n)).flatMap((r) => [r, ...a.get(r.id) ?? []]) : n;
}
const Mi = 6, Om = 8;
function Fy(n, a = {}) {
  const { minWidth: r = 220, align: i = "right", minSpaceAbove: s = 100 } = a, c = n.getBoundingClientRect(), f = window.innerWidth, d = window.innerHeight, p = i === "right" ? { right: Math.max(0, f - c.right) } : { left: Math.max(0, c.left) }, b = c.top - Mi - Om, v = d - c.bottom - Mi - Om;
  return b >= s ? {
    position: "fixed",
    bottom: d - c.top + Mi,
    ...p,
    minWidth: r,
    maxHeight: Math.min(b, d * 0.75),
    overflowY: "auto"
  } : {
    position: "fixed",
    top: c.bottom + Mi,
    ...p,
    minWidth: r,
    maxHeight: Math.min(v, d * 0.75),
    overflowY: "auto"
  };
}
function Pp(n, a, r, i) {
  ht(() => {
    if (!n) return;
    function s(f) {
      const d = f.target, p = r.current?.contains(d) ?? !1, b = i.current?.contains(d) ?? !1;
      !p && !b && a(!1);
    }
    function c(f) {
      f.key === "Escape" && a(!1);
    }
    return document.addEventListener("mousedown", s), document.addEventListener("keydown", c), () => {
      document.removeEventListener("mousedown", s), document.removeEventListener("keydown", c);
    };
  }, [n]);
}
function Iy({ icon: n, fallback: a }) {
  const [r, i] = D.useState(!1);
  return ht(() => i(!1), [n]), !n || r ? /* @__PURE__ */ L.jsx(L.Fragment, { children: a }) : /* @__PURE__ */ L.jsx("img", { src: n, alt: "", width: 14, height: 14, className: "size-[14px] rounded-[2px] object-contain", referrerPolicy: "no-referrer", onError: () => i(!0) });
}
const Py = ["application/zip", "application/x-tar", "application/gzip"];
function th(n) {
  const a = n ?? "";
  if (a.startsWith("image/")) return "image";
  if (a.startsWith("video/")) return "video";
  if (a.startsWith("audio/")) return "audio";
  if (a === "application/pdf") return "pdf";
  if (Py.includes(a)) return "archive";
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
const tx = 50 * 1024 * 1024, Rm = 1.25, ex = 0.05, nx = 16384, ax = "inline-flex items-center justify-center", Ai = Ot(wr, ax, "min-h-8 min-w-8 px-2 text-[0.75rem] max-[700px]:min-h-11 max-[700px]:min-w-11"), ec = Ot(wr, "inline-flex min-h-8 items-center px-2"), lx = { pdf: "PDF document", audio: "Audio", video: "Video" };
let rx = 0;
function ix(n) {
  return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
function sx(n, a, r) {
  const i = a ? Math.min(8, nx / Math.max(a.width, a.height)) : 1, s = r === "in" ? n * Rm : r === "out" ? n / Rm : 1;
  return Math.min(i, Math.max(Math.min(ex, i), s));
}
function ox(n, a) {
  return typeof n != "string" || !n.startsWith("/") ? null : `${n.replace(/\/+$/, "")}/${a.replace(/^\/+/, "")}`;
}
function cx({ media: n, workspaceId: a, metadata: r, onFail: i }) {
  const s = D.useMemo(() => `media-${++rx}`, []), [c, f] = D.useState(null), [d, p] = D.useState("fit");
  ht(() => {
    let T = !0;
    return n.open(s, { workspaceId: a, path: r.path, mediaType: r.mediaType ?? "", size: r.size }).then((z) => {
      T && f(z ?? { width: 0, height: 0 });
    }, (z) => {
      T && i(String(z?.message ?? z));
    }), () => {
      T = !1, n.release(s);
    };
  }, [s]), ht(() => {
    n.setZoom(s, d === "fit" ? null : d);
  }, [s, d]);
  const b = c !== null && c.width > 0 && c.height > 0, v = () => d !== "fit" ? d : n.fitScale(s) ?? 1, g = (T) => p(sx(v(), c, T)), y = (T) => {
    if (!(T.metaKey || T.ctrlKey || T.altKey || !b)) {
      if (T.key === "+" || T.key === "=") g("in");
      else if (T.key === "-") g("out");
      else if (T.key === "0") g("actual");
      else return;
      T.preventDefault();
    }
  }, k = d === "fit" ? "Fit" : `${Math.round(d * 100)}%`;
  return D.createElement(
    "div",
    { className: "flex min-h-0 min-w-0 flex-1 flex-col", "data-testid": "workspace-image-viewer" },
    D.createElement(
      "div",
      { className: "flex shrink-0 flex-wrap items-center gap-1 px-3 py-1 text-[0.72rem] text-subtext-0", role: "toolbar", "aria-label": "Image view" },
      D.createElement("button", { type: "button", className: Ai, "aria-label": "Zoom out", title: "Zoom out (-)", disabled: !b, onClick: () => g("out") }, "−"),
      D.createElement("button", { type: "button", className: Ai, "aria-label": "Zoom in", title: "Zoom in (+)", disabled: !b, onClick: () => g("in") }, "+"),
      D.createElement("button", { type: "button", className: Ot(Ai, d === "fit" && "text-fg"), "aria-pressed": d === "fit", onClick: () => p("fit") }, "Fit"),
      D.createElement("button", { type: "button", className: Ot(Ai, d === 1 && "text-fg"), "aria-pressed": d === 1, title: "Actual size (0)", disabled: !b, onClick: () => g("actual") }, "100%"),
      D.createElement("span", { role: "status", className: "px-1", "data-testid": "workspace-image-info" }, b ? `${c.width} × ${c.height} · ${k}` : "")
    ),
    D.createElement("div", {
      className: "flex min-h-0 min-w-0 flex-1",
      tabIndex: 0,
      "aria-label": `${r.name} image. Plus and minus zoom, 0 shows actual size, arrow keys pan.`,
      onKeyDown: y
    }, c === null ? D.createElement("span", { className: "m-auto text-[0.8rem] text-subtext-0", role: "status" }, "Loading…") : D.createElement("div", { className: "relative min-h-0 min-w-0 flex-1", "data-perch-engine": "image", "data-perch-key": s, "data-testid": "workspace-file-image" }))
  );
}
function ux({ workspaceId: n, metadata: a, perch: r }) {
  const [i, s] = D.useState(!1), c = r.mediaFile?.(n, a.path) ?? { root: null, extraction: null }, f = c.extraction, d = th(a.mediaType), p = ox(c.root, a.path), b = p === null, v = d === "archive", g = d === "image" && a.size > tx, y = d !== void 0 && !v && !b && !g;
  let k = "Open this file in Quick Look or its default app.";
  b ? k = "Use your SSH tools to download this file. Perch will not open a remote path on this machine." : v && (k = "Extract into a new folder beside this archive. Existing files are never overwritten.");
  let T = "No preview for this file type";
  b ? T = "Remote media is not available yet" : v ? T = "Compressed archive" : g ? (T = "Image too large to preview", k = `This image is ${Math.round(a.size / 1048576)} MB. Open it in Quick Look or its default app.`) : i && (T = "Preview unavailable", d === "image" && (k = "The image may be corrupt or in a format Perch cannot decode. Open it in Quick Look or its default app."));
  const z = (G) => {
    try {
      r.media[G](p);
    } catch (S) {
      console.error(`perch-media ${G}: ${S?.message ?? S}`);
    }
  }, C = d === "pdf" || d === "audio" || d === "video";
  return D.createElement(
    "section",
    { className: "flex min-h-0 min-w-0 flex-1 flex-col", "aria-label": `Previewing ${a.path}`, "data-testid": "workspace-file-asset" },
    D.createElement(
      "header",
      { className: "flex shrink-0 flex-wrap items-center gap-2 px-3 py-2 text-[0.75rem]" },
      D.createElement("strong", { className: "min-w-0 flex-1 truncate", title: a.path }, a.path),
      v && D.createElement(
        "button",
        { type: "button", className: ec, disabled: f?.state === "loading", onClick: () => r.command("files.extract", { workspaceId: n, path: a.path }) },
        f?.state === "loading" ? "Extracting…" : "Extract"
      ),
      !b && D.createElement("button", { type: "button", className: ec, onClick: () => z("quickLook") }, "Quick Look"),
      !b && D.createElement("button", { type: "button", className: ec, onClick: () => z("openDefault") }, "Open with Default App")
    ),
    f?.state === "ready" && D.createElement("p", { role: "status", className: "m-0 px-3 py-2 text-[0.75rem] text-subtext-0" }, `Extracted to ${f.destination}. Find it in the file tree.`),
    f?.state === "error" && D.createElement("p", { role: "alert", className: "m-0 px-3 py-2 text-[0.75rem] text-red" }, f.error),
    !y || i ? D.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0" },
      D.createElement("strong", { className: "text-fg" }, T),
      D.createElement("span", null, k)
    ) : d === "image" ? D.createElement(cx, { media: r.media, workspaceId: n, metadata: a, onFail: () => s(!0) }) : C && D.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0", "data-testid": "workspace-file-card" },
      D.createElement("strong", { className: "text-fg" }, a.name),
      D.createElement("span", null, `${lx[d]} · ${ix(a.size)}`),
      D.createElement("span", null, "Perch does not play or render this file. Open it in Quick Look or its default app.")
    )
  );
}
function dx(n, a = !1) {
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
  const i = r.split(".").at(-1) ?? "", s = {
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
  }, c = n.includes(".") && Object.hasOwn(s, i) ? s[i] : void 0;
  return c ? { kind: "language", tone: c[1], text: c[0] } : /\.(html?|vue|svelte)$/.test(r) ? { kind: "code", tone: "text-peach" } : { kind: "file", tone: "text-subtext-0" };
}
const fx = {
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
function mx({ name: n, directory: a = !1, open: r = !1 }) {
  const { kind: i, tone: s, text: c } = dx(n, a);
  return /* @__PURE__ */ L.jsxs("svg", { className: Ot("size-[calc(14px*var(--zoom,1))] shrink-0", s), "data-file-icon": i, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.25", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    i === "react" ? /* @__PURE__ */ L.jsxs(L.Fragment, { children: [
      /* @__PURE__ */ L.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5" }),
      /* @__PURE__ */ L.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(60 8 8)" }),
      /* @__PURE__ */ L.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(120 8 8)" }),
      /* @__PURE__ */ L.jsx("circle", { cx: "8", cy: "8", r: "1" })
    ] }) : c ? /* @__PURE__ */ L.jsx("text", { x: "8", y: "11", textAnchor: "middle", fill: "currentColor", stroke: "none", fontSize: "8", fontWeight: "600", fontFamily: "var(--font-mono)", children: c }) : /* @__PURE__ */ L.jsx("path", { d: i === "folder" && r ? "M2 5V3h4l2 2h5v2M2 7h13l-2 6H2z" : fx[i] }),
    i === "branch" && /* @__PURE__ */ L.jsxs(L.Fragment, { children: [
      /* @__PURE__ */ L.jsx("circle", { cx: "4", cy: "3", r: "1.5" }),
      /* @__PURE__ */ L.jsx("circle", { cx: "4", cy: "13", r: "1.5" }),
      /* @__PURE__ */ L.jsx("circle", { cx: "12", cy: "3", r: "1.5" })
    ] }),
    i === "image" && /* @__PURE__ */ L.jsx("circle", { cx: "10.5", cy: "5", r: "1" })
  ] });
}
const px = { unmodified: "", modified: "M", added: "A", deleted: "D", renamed: "R", copied: "C", typeChanged: "T", untracked: "U", ignored: "I", conflicted: "!" }, Dm = (n) => typeof n == "string" ? px[n] ?? "?" : "?", Bm = (n) => typeof n == "string" ? n === "unmodified" ? "unmodified" : n === "typeChanged" ? "type changed" : n : `unknown (${n.unknown})`;
function eh(n) {
  const a = Dm(n.index), r = Dm(n.worktree), i = a === "!" || r === "!", s = i ? "!" : n.staged && n.unstaged ? `${a || "?"}/${r || "?"}` : n.staged ? a : r || a, c = `Git · Index: ${Bm(n.index)}; working tree: ${Bm(n.worktree)}${n.originalPath ? `; from ${n.originalPath}` : ""}`, f = i || s.includes("D") ? "text-red" : s === "U" || s === "A" || s === "C" ? "text-green" : s.includes("?") || s === "I" ? "text-subtext-0" : "text-yellow";
  return { label: s, title: c, tone: f };
}
function hx(n) {
  const a = /* @__PURE__ */ new Map();
  for (const r of n) {
    const i = r.path.replace(/\/+$/, "");
    if (a.set(i, { ...a.get(i), entry: r }), !eh(r).label || r.index === "ignored" || r.worktree === "ignored") continue;
    const s = [i];
    r.originalPath && (r.index === "renamed" || r.worktree === "renamed") && s.push(r.originalPath);
    for (const c of s) {
      let f = c.lastIndexOf("/");
      for (; f > 0; ) {
        const d = c.slice(0, f), p = a.get(d);
        a.set(d, { ...p, containsChanges: !0, conflicted: p?.conflicted || r.index === "conflicted" || r.worktree === "conflicted" }), f = d.lastIndexOf("/");
      }
    }
  }
  return a;
}
function gx({ decoration: n, directory: a = !1 }) {
  if (!n) return null;
  if (a && n.containsChanges) return /* @__PURE__ */ L.jsx("span", { className: Ot("ml-1 size-1 shrink-0 rounded-full", n.conflicted ? "bg-red" : "bg-yellow"), role: "img", "aria-label": n.conflicted ? "Contains Git conflicts" : "Contains Git changes", title: n.conflicted ? "Contains Git conflicts" : "Contains Git changes", "data-testid": "file-git-summary" });
  if (!n.entry) return null;
  const { label: r, title: i, tone: s } = eh(n.entry);
  return r ? /* @__PURE__ */ L.jsx("span", { className: Ot("ml-1 shrink-0 text-[10px] tabular-nums [font-family:var(--font-mono)]", s), "aria-label": i, title: i, "data-testid": "file-git-marker", children: r }) : null;
}
const bx = "mode-switch group ml-auto flex items-center gap-[0.4rem] bg-transparent p-[0.2rem] [border:none] [font-family:inherit]", nh = "text-[0.72rem] font-semibold tracking-[0.03em] text-overlay-1 uppercase [transition:color_0.15s_ease]", vx = `${nh} group-aria-[checked=false]:text-accent`, yx = `${nh} group-aria-checked:text-accent`, xx = "relative h-[1.3rem] w-[2.4rem] shrink-0 rounded-[999px] border border-overlay-0 bg-surface-1 [transition:background_0.15s_ease] group-aria-checked:border-accent group-aria-checked:bg-panel-bg", wx = "absolute top-px left-px h-[1.1rem] w-[1.1rem] rounded-[50%] bg-fg [box-shadow:0_1px_2px_rgba(0,0,0,0.3)] [transition:transform_0.15s_ease,background_0.15s_ease] group-aria-checked:bg-accent group-aria-checked:[transform:translateX(1.1rem)]";
function _x({
  mode: n,
  onChange: a,
  testId: r = "mode-switch",
  disabled: i = !1
}) {
  const s = n === "cli";
  return /* @__PURE__ */ L.jsxs(
    "button",
    {
      type: "button",
      className: bx,
      "data-testid": r,
      role: "switch",
      "aria-checked": s,
      "aria-label": "Toggle UI / CLI mode",
      disabled: i,
      onClick: () => a(s ? "ui" : "cli"),
      children: [
        /* @__PURE__ */ L.jsx("span", { className: Ot("mode-switch__label mode-switch__label--ui", vx), children: "UI" }),
        /* @__PURE__ */ L.jsx("span", { className: Ot("mode-switch__track", xx), children: /* @__PURE__ */ L.jsx("span", { className: Ot("mode-switch__thumb", wx) }) }),
        /* @__PURE__ */ L.jsx("span", { className: Ot("mode-switch__label mode-switch__label--cli", yx), children: "CLI" })
      ]
    }
  );
}
const kl = function(n, a) {
  let s = n;
  const c = or[a];
  let f = null, d = 0, p = null;
  const b = [], v = {}, g = function(w, h) {
    d = s * 4 + 17, f = (function(x) {
      const N = new Array(x);
      for (let E = 0; E < x; E += 1) {
        N[E] = new Array(x);
        for (let M = 0; M < x; M += 1)
          N[E][M] = null;
      }
      return N;
    })(d), y(0, 0), y(d - 7, 0), y(0, d - 7), z(), T(), G(w, h), s >= 7 && C(w), p == null && (p = Y(s, c, b)), S(p, h);
  }, y = function(w, h) {
    for (let x = -1; x <= 7; x += 1)
      if (!(w + x <= -1 || d <= w + x))
        for (let N = -1; N <= 7; N += 1)
          h + N <= -1 || d <= h + N || (0 <= x && x <= 6 && (N == 0 || N == 6) || 0 <= N && N <= 6 && (x == 0 || x == 6) || 2 <= x && x <= 4 && 2 <= N && N <= 4 ? f[w + x][h + N] = !0 : f[w + x][h + N] = !1);
  }, k = function() {
    let w = 0, h = 0;
    for (let x = 0; x < 8; x += 1) {
      g(!0, x);
      const N = oa.getLostPoint(v);
      (x == 0 || w > N) && (w = N, h = x);
    }
    return h;
  }, T = function() {
    for (let w = 8; w < d - 8; w += 1)
      f[w][6] == null && (f[w][6] = w % 2 == 0);
    for (let w = 8; w < d - 8; w += 1)
      f[6][w] == null && (f[6][w] = w % 2 == 0);
  }, z = function() {
    const w = oa.getPatternPosition(s);
    for (let h = 0; h < w.length; h += 1)
      for (let x = 0; x < w.length; x += 1) {
        const N = w[h], E = w[x];
        if (f[N][E] == null)
          for (let M = -2; M <= 2; M += 1)
            for (let B = -2; B <= 2; B += 1)
              M == -2 || M == 2 || B == -2 || B == 2 || M == 0 && B == 0 ? f[N + M][E + B] = !0 : f[N + M][E + B] = !1;
      }
  }, C = function(w) {
    const h = oa.getBCHTypeNumber(s);
    for (let x = 0; x < 18; x += 1) {
      const N = !w && (h >> x & 1) == 1;
      f[Math.floor(x / 3)][x % 3 + d - 8 - 3] = N;
    }
    for (let x = 0; x < 18; x += 1) {
      const N = !w && (h >> x & 1) == 1;
      f[x % 3 + d - 8 - 3][Math.floor(x / 3)] = N;
    }
  }, G = function(w, h) {
    const x = c << 3 | h, N = oa.getBCHTypeInfo(x);
    for (let E = 0; E < 15; E += 1) {
      const M = !w && (N >> E & 1) == 1;
      E < 6 ? f[E][8] = M : E < 8 ? f[E + 1][8] = M : f[d - 15 + E][8] = M;
    }
    for (let E = 0; E < 15; E += 1) {
      const M = !w && (N >> E & 1) == 1;
      E < 8 ? f[8][d - E - 1] = M : E < 9 ? f[8][15 - E - 1 + 1] = M : f[8][15 - E - 1] = M;
    }
    f[d - 8][8] = !w;
  }, S = function(w, h) {
    let x = -1, N = d - 1, E = 7, M = 0;
    const B = oa.getMaskFunction(h);
    for (let X = d - 1; X > 0; X -= 2)
      for (X == 6 && (X -= 1); ; ) {
        for (let W = 0; W < 2; W += 1)
          if (f[N][X - W] == null) {
            let R = !1;
            M < w.length && (R = (w[M] >>> E & 1) == 1), B(N, X - W) && (R = !R), f[N][X - W] = R, E -= 1, E == -1 && (M += 1, E = 7);
          }
        if (N += x, N < 0 || d <= N) {
          N -= x, x = -x;
          break;
        }
      }
  }, Q = function(w, h) {
    let x = 0, N = 0, E = 0;
    const M = new Array(h.length), B = new Array(h.length);
    for (let j = 0; j < h.length; j += 1) {
      const V = h[j].dataCount, H = h[j].totalCount - V;
      N = Math.max(N, V), E = Math.max(E, H), M[j] = new Array(V);
      for (let tt = 0; tt < M[j].length; tt += 1)
        M[j][tt] = 255 & w.getBuffer()[tt + x];
      x += V;
      const q = oa.getErrorCorrectPolynomial(H), F = gr(M[j], q.getLength() - 1).mod(q);
      B[j] = new Array(q.getLength() - 1);
      for (let tt = 0; tt < B[j].length; tt += 1) {
        const lt = tt + F.getLength() - B[j].length;
        B[j][tt] = lt >= 0 ? F.getAt(lt) : 0;
      }
    }
    let X = 0;
    for (let j = 0; j < h.length; j += 1)
      X += h[j].totalCount;
    const W = new Array(X);
    let R = 0;
    for (let j = 0; j < N; j += 1)
      for (let V = 0; V < h.length; V += 1)
        j < M[V].length && (W[R] = M[V][j], R += 1);
    for (let j = 0; j < E; j += 1)
      for (let V = 0; V < h.length; V += 1)
        j < B[V].length && (W[R] = B[V][j], R += 1);
    return W;
  }, Y = function(w, h, x) {
    const N = Hm.getRSBlocks(w, h), E = Um();
    for (let B = 0; B < x.length; B += 1) {
      const X = x[B];
      E.put(X.getMode(), 4), E.put(X.getLength(), oa.getLengthInBits(X.getMode(), w)), X.write(E);
    }
    let M = 0;
    for (let B = 0; B < N.length; B += 1)
      M += N[B].dataCount;
    if (E.getLengthInBits() > M * 8)
      throw "code length overflow. (" + E.getLengthInBits() + ">" + M * 8 + ")";
    for (E.getLengthInBits() + 4 <= M * 8 && E.put(0, 4); E.getLengthInBits() % 8 != 0; )
      E.putBit(!1);
    for (; !(E.getLengthInBits() >= M * 8 || (E.put(236, 8), E.getLengthInBits() >= M * 8)); )
      E.put(17, 8);
    return Q(E, N);
  };
  v.addData = function(w, h) {
    h = h || "Byte";
    let x = null;
    switch (h) {
      case "Numeric":
        x = kx(w);
        break;
      case "Alphanumeric":
        x = Sx(w);
        break;
      case "Byte":
        x = Ex(w);
        break;
      case "Kanji":
        x = Nx(w);
        break;
      default:
        throw "mode:" + h;
    }
    b.push(x), p = null;
  }, v.isDark = function(w, h) {
    if (w < 0 || d <= w || h < 0 || d <= h)
      throw w + "," + h;
    return f[w][h];
  }, v.getModuleCount = function() {
    return d;
  }, v.make = function() {
    if (s < 1) {
      let w = 1;
      for (; w < 40; w++) {
        const h = Hm.getRSBlocks(w, c), x = Um();
        for (let E = 0; E < b.length; E++) {
          const M = b[E];
          x.put(M.getMode(), 4), x.put(M.getLength(), oa.getLengthInBits(M.getMode(), w)), M.write(x);
        }
        let N = 0;
        for (let E = 0; E < h.length; E++)
          N += h[E].dataCount;
        if (x.getLengthInBits() <= N * 8)
          break;
      }
      s = w;
    }
    g(!1, k());
  }, v.createTableTag = function(w, h) {
    w = w || 2, h = typeof h > "u" ? w * 4 : h;
    let x = "";
    x += '<table style="', x += " border-width: 0px; border-style: none;", x += " border-collapse: collapse;", x += " padding: 0px; margin: " + h + "px;", x += '">', x += "<tbody>";
    for (let N = 0; N < v.getModuleCount(); N += 1) {
      x += "<tr>";
      for (let E = 0; E < v.getModuleCount(); E += 1)
        x += '<td style="', x += " border-width: 0px; border-style: none;", x += " border-collapse: collapse;", x += " padding: 0px; margin: 0px;", x += " width: " + w + "px;", x += " height: " + w + "px;", x += " background-color: ", x += v.isDark(N, E) ? "#000000" : "#ffffff", x += ";", x += '"/>';
      x += "</tr>";
    }
    return x += "</tbody>", x += "</table>", x;
  }, v.createSvgTag = function(w, h, x, N) {
    let E = {};
    typeof arguments[0] == "object" && (E = arguments[0], w = E.cellSize, h = E.margin, x = E.alt, N = E.title), w = w || 2, h = typeof h > "u" ? w * 4 : h, x = typeof x == "string" ? { text: x } : x || {}, x.text = x.text || null, x.id = x.text ? x.id || "qrcode-description" : null, N = typeof N == "string" ? { text: N } : N || {}, N.text = N.text || null, N.id = N.text ? N.id || "qrcode-title" : null;
    const M = v.getModuleCount() * w + h * 2;
    let B, X, W, R, j = "", V;
    for (V = "l" + w + ",0 0," + w + " -" + w + ",0 0,-" + w + "z ", j += '<svg version="1.1" xmlns="http://www.w3.org/2000/svg"', j += E.scalable ? "" : ' width="' + M + 'px" height="' + M + 'px"', j += ' viewBox="0 0 ' + M + " " + M + '" ', j += ' preserveAspectRatio="xMinYMin meet"', j += N.text || x.text ? ' role="img" aria-labelledby="' + J([N.id, x.id].join(" ").trim()) + '"' : "", j += ">", j += N.text ? '<title id="' + J(N.id) + '">' + J(N.text) + "</title>" : "", j += x.text ? '<description id="' + J(x.id) + '">' + J(x.text) + "</description>" : "", j += '<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>', j += '<path d="', W = 0; W < v.getModuleCount(); W += 1)
      for (R = W * w + h, B = 0; B < v.getModuleCount(); B += 1)
        v.isDark(W, B) && (X = B * w + h, j += "M" + X + "," + R + V);
    return j += '" stroke="transparent" fill="black"/>', j += "</svg>", j;
  }, v.createDataURL = function(w, h) {
    w = w || 2, h = typeof h > "u" ? w * 4 : h;
    const x = v.getModuleCount() * w + h * 2, N = h, E = x - h;
    return Mx(x, x, function(M, B) {
      if (N <= M && M < E && N <= B && B < E) {
        const X = Math.floor((M - N) / w), W = Math.floor((B - N) / w);
        return v.isDark(W, X) ? 0 : 1;
      } else
        return 1;
    });
  }, v.createImgTag = function(w, h, x) {
    w = w || 2, h = typeof h > "u" ? w * 4 : h;
    const N = v.getModuleCount() * w + h * 2;
    let E = "";
    return E += "<img", E += ' src="', E += v.createDataURL(w, h), E += '"', E += ' width="', E += N, E += '"', E += ' height="', E += N, E += '"', x && (E += ' alt="', E += J(x), E += '"'), E += "/>", E;
  };
  const J = function(w) {
    let h = "";
    for (let x = 0; x < w.length; x += 1) {
      const N = w.charAt(x);
      switch (N) {
        case "<":
          h += "&lt;";
          break;
        case ">":
          h += "&gt;";
          break;
        case "&":
          h += "&amp;";
          break;
        case '"':
          h += "&quot;";
          break;
        default:
          h += N;
          break;
      }
    }
    return h;
  }, I = function(w) {
    w = typeof w > "u" ? 2 : w;
    const x = v.getModuleCount() * 1 + w * 2, N = w, E = x - w;
    let M, B, X, W, R;
    const j = {
      "██": "█",
      "█ ": "▀",
      " █": "▄",
      "  ": " "
    }, V = {
      "██": "▀",
      "█ ": "▀",
      " █": " ",
      "  ": " "
    };
    let H = "";
    for (M = 0; M < x; M += 2) {
      for (X = Math.floor((M - N) / 1), W = Math.floor((M + 1 - N) / 1), B = 0; B < x; B += 1)
        R = "█", N <= B && B < E && N <= M && M < E && v.isDark(X, Math.floor((B - N) / 1)) && (R = " "), N <= B && B < E && N <= M + 1 && M + 1 < E && v.isDark(W, Math.floor((B - N) / 1)) ? R += " " : R += "█", H += w < 1 && M + 1 >= E ? V[R] : j[R];
      H += `
`;
    }
    return x % 2 && w > 0 ? H.substring(0, H.length - x - 1) + Array(x + 1).join("▀") : H.substring(0, H.length - 1);
  };
  return v.createASCII = function(w, h) {
    if (w = w || 1, w < 2)
      return I(h);
    w -= 1, h = typeof h > "u" ? w * 2 : h;
    const x = v.getModuleCount() * w + h * 2, N = h, E = x - h;
    let M, B, X, W;
    const R = Array(w + 1).join("██"), j = Array(w + 1).join("  ");
    let V = "", H = "";
    for (M = 0; M < x; M += 1) {
      for (X = Math.floor((M - N) / w), H = "", B = 0; B < x; B += 1)
        W = 1, N <= B && B < E && N <= M && M < E && v.isDark(X, Math.floor((B - N) / w)) && (W = 0), H += W ? R : j;
      for (X = 0; X < w; X += 1)
        V += H + `
`;
    }
    return V.substring(0, V.length - 1);
  }, v.renderTo2dContext = function(w, h) {
    h = h || 2;
    const x = v.getModuleCount();
    for (let N = 0; N < x; N++)
      for (let E = 0; E < x; E++)
        w.fillStyle = v.isDark(N, E) ? "black" : "white", w.fillRect(E * h, N * h, h, h);
  }, v;
};
kl.stringToBytes = function(n) {
  const a = [];
  for (let r = 0; r < n.length; r += 1) {
    const i = n.charCodeAt(r);
    a.push(i & 255);
  }
  return a;
};
kl.createStringToBytes = function(n, a) {
  const r = (function() {
    const s = Tx(n), c = function() {
      const p = s.read();
      if (p == -1) throw "eof";
      return p;
    };
    let f = 0;
    const d = {};
    for (; ; ) {
      const p = s.read();
      if (p == -1) break;
      const b = c(), v = c(), g = c(), y = String.fromCharCode(p << 8 | b), k = v << 8 | g;
      d[y] = k, f += 1;
    }
    if (f != a)
      throw f + " != " + a;
    return d;
  })(), i = 63;
  return function(s) {
    const c = [];
    for (let f = 0; f < s.length; f += 1) {
      const d = s.charCodeAt(f);
      if (d < 128)
        c.push(d);
      else {
        const p = r[s.charAt(f)];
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
}, or = {
  L: 1,
  M: 0,
  Q: 3,
  H: 2
}, sa = {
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
  ], a = 1335, r = 7973, i = 21522, s = {}, c = function(f) {
    let d = 0;
    for (; f != 0; )
      d += 1, f >>>= 1;
    return d;
  };
  return s.getBCHTypeInfo = function(f) {
    let d = f << 10;
    for (; c(d) - c(a) >= 0; )
      d ^= a << c(d) - c(a);
    return (f << 10 | d) ^ i;
  }, s.getBCHTypeNumber = function(f) {
    let d = f << 12;
    for (; c(d) - c(r) >= 0; )
      d ^= r << c(d) - c(r);
    return f << 12 | d;
  }, s.getPatternPosition = function(f) {
    return n[f - 1];
  }, s.getMaskFunction = function(f) {
    switch (f) {
      case sa.PATTERN000:
        return function(d, p) {
          return (d + p) % 2 == 0;
        };
      case sa.PATTERN001:
        return function(d, p) {
          return d % 2 == 0;
        };
      case sa.PATTERN010:
        return function(d, p) {
          return p % 3 == 0;
        };
      case sa.PATTERN011:
        return function(d, p) {
          return (d + p) % 3 == 0;
        };
      case sa.PATTERN100:
        return function(d, p) {
          return (Math.floor(d / 2) + Math.floor(p / 3)) % 2 == 0;
        };
      case sa.PATTERN101:
        return function(d, p) {
          return d * p % 2 + d * p % 3 == 0;
        };
      case sa.PATTERN110:
        return function(d, p) {
          return (d * p % 2 + d * p % 3) % 2 == 0;
        };
      case sa.PATTERN111:
        return function(d, p) {
          return (d * p % 3 + (d + p) % 2) % 2 == 0;
        };
      default:
        throw "bad maskPattern:" + f;
    }
  }, s.getErrorCorrectPolynomial = function(f) {
    let d = gr([1], 0);
    for (let p = 0; p < f; p += 1)
      d = d.multiply(gr([1, ca.gexp(p)], 0));
    return d;
  }, s.getLengthInBits = function(f, d) {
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
  }, s.getLostPoint = function(f) {
    const d = f.getModuleCount();
    let p = 0;
    for (let g = 0; g < d; g += 1)
      for (let y = 0; y < d; y += 1) {
        let k = 0;
        const T = f.isDark(g, y);
        for (let z = -1; z <= 1; z += 1)
          if (!(g + z < 0 || d <= g + z))
            for (let C = -1; C <= 1; C += 1)
              y + C < 0 || d <= y + C || z == 0 && C == 0 || T == f.isDark(g + z, y + C) && (k += 1);
        k > 5 && (p += 3 + k - 5);
      }
    for (let g = 0; g < d - 1; g += 1)
      for (let y = 0; y < d - 1; y += 1) {
        let k = 0;
        f.isDark(g, y) && (k += 1), f.isDark(g + 1, y) && (k += 1), f.isDark(g, y + 1) && (k += 1), f.isDark(g + 1, y + 1) && (k += 1), (k == 0 || k == 4) && (p += 3);
      }
    for (let g = 0; g < d; g += 1)
      for (let y = 0; y < d - 6; y += 1)
        f.isDark(g, y) && !f.isDark(g, y + 1) && f.isDark(g, y + 2) && f.isDark(g, y + 3) && f.isDark(g, y + 4) && !f.isDark(g, y + 5) && f.isDark(g, y + 6) && (p += 40);
    for (let g = 0; g < d; g += 1)
      for (let y = 0; y < d - 6; y += 1)
        f.isDark(y, g) && !f.isDark(y + 1, g) && f.isDark(y + 2, g) && f.isDark(y + 3, g) && f.isDark(y + 4, g) && !f.isDark(y + 5, g) && f.isDark(y + 6, g) && (p += 40);
    let b = 0;
    for (let g = 0; g < d; g += 1)
      for (let y = 0; y < d; y += 1)
        f.isDark(y, g) && (b += 1);
    const v = Math.abs(100 * b / d / d - 50) / 5;
    return p += v * 10, p;
  }, s;
})(), ca = (function() {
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
})(), gr = function(n, a) {
  if (typeof n.length > "u")
    throw n.length + "/" + a;
  const r = (function() {
    let s = 0;
    for (; s < n.length && n[s] == 0; )
      s += 1;
    const c = new Array(n.length - s + a);
    for (let f = 0; f < n.length - s; f += 1)
      c[f] = n[f + s];
    return c;
  })(), i = {};
  return i.getAt = function(s) {
    return r[s];
  }, i.getLength = function() {
    return r.length;
  }, i.multiply = function(s) {
    const c = new Array(i.getLength() + s.getLength() - 1);
    for (let f = 0; f < i.getLength(); f += 1)
      for (let d = 0; d < s.getLength(); d += 1)
        c[f + d] ^= ca.gexp(ca.glog(i.getAt(f)) + ca.glog(s.getAt(d)));
    return gr(c, 0);
  }, i.mod = function(s) {
    if (i.getLength() - s.getLength() < 0)
      return i;
    const c = ca.glog(i.getAt(0)) - ca.glog(s.getAt(0)), f = new Array(i.getLength());
    for (let d = 0; d < i.getLength(); d += 1)
      f[d] = i.getAt(d);
    for (let d = 0; d < s.getLength(); d += 1)
      f[d] ^= ca.gexp(ca.glog(s.getAt(d)) + c);
    return gr(f, 0).mod(s);
  }, i;
}, Hm = (function() {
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
  ], a = function(s, c) {
    const f = {};
    return f.totalCount = s, f.dataCount = c, f;
  }, r = {}, i = function(s, c) {
    switch (c) {
      case or.L:
        return n[(s - 1) * 4 + 0];
      case or.M:
        return n[(s - 1) * 4 + 1];
      case or.Q:
        return n[(s - 1) * 4 + 2];
      case or.H:
        return n[(s - 1) * 4 + 3];
      default:
        return;
    }
  };
  return r.getRSBlocks = function(s, c) {
    const f = i(s, c);
    if (typeof f > "u")
      throw "bad rs block @ typeNumber:" + s + "/errorCorrectionLevel:" + c;
    const d = f.length / 3, p = [];
    for (let b = 0; b < d; b += 1) {
      const v = f[b * 3 + 0], g = f[b * 3 + 1], y = f[b * 3 + 2];
      for (let k = 0; k < v; k += 1)
        p.push(a(g, y));
    }
    return p;
  }, r;
})(), Um = function() {
  const n = [];
  let a = 0;
  const r = {};
  return r.getBuffer = function() {
    return n;
  }, r.getAt = function(i) {
    const s = Math.floor(i / 8);
    return (n[s] >>> 7 - i % 8 & 1) == 1;
  }, r.put = function(i, s) {
    for (let c = 0; c < s; c += 1)
      r.putBit((i >>> s - c - 1 & 1) == 1);
  }, r.getLengthInBits = function() {
    return a;
  }, r.putBit = function(i) {
    const s = Math.floor(a / 8);
    n.length <= s && n.push(0), i && (n[s] |= 128 >>> a % 8), a += 1;
  }, r;
}, kx = function(n) {
  const a = we.MODE_NUMBER, r = n, i = {};
  i.getMode = function() {
    return a;
  }, i.getLength = function(f) {
    return r.length;
  }, i.write = function(f) {
    const d = r;
    let p = 0;
    for (; p + 2 < d.length; )
      f.put(s(d.substring(p, p + 3)), 10), p += 3;
    p < d.length && (d.length - p == 1 ? f.put(s(d.substring(p, p + 1)), 4) : d.length - p == 2 && f.put(s(d.substring(p, p + 2)), 7));
  };
  const s = function(f) {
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
}, Sx = function(n) {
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
        s(f.charAt(d)) * 45 + s(f.charAt(d + 1)),
        11
      ), d += 2;
    d < f.length && c.put(s(f.charAt(d)), 6);
  };
  const s = function(c) {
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
}, Ex = function(n) {
  const a = we.MODE_8BIT_BYTE, r = kl.stringToBytes(n), i = {};
  return i.getMode = function() {
    return a;
  }, i.getLength = function(s) {
    return r.length;
  }, i.write = function(s) {
    for (let c = 0; c < r.length; c += 1)
      s.put(r[c], 8);
  }, i;
}, Nx = function(n) {
  const a = we.MODE_KANJI, r = kl.stringToBytes;
  (function(c, f) {
    const d = r(c);
    if (d.length != 2 || (d[0] << 8 | d[1]) != f)
      throw "sjis not supported.";
  })("友", 38726);
  const i = r(n), s = {};
  return s.getMode = function() {
    return a;
  }, s.getLength = function(c) {
    return ~~(i.length / 2);
  }, s.write = function(c) {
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
  }, s;
}, ah = function() {
  const n = [], a = {};
  return a.writeByte = function(r) {
    n.push(r & 255);
  }, a.writeShort = function(r) {
    a.writeByte(r), a.writeByte(r >>> 8);
  }, a.writeBytes = function(r, i, s) {
    i = i || 0, s = s || r.length;
    for (let c = 0; c < s; c += 1)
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
}, zx = function() {
  let n = 0, a = 0, r = 0, i = "";
  const s = {}, c = function(d) {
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
  return s.writeByte = function(d) {
    for (n = n << 8 | d & 255, a += 8, r += 1; a >= 6; )
      c(n >>> a - 6), a -= 6;
  }, s.flush = function() {
    if (a > 0 && (c(n << 6 - a), n = 0, a = 0), r % 3 != 0) {
      const d = 3 - r % 3;
      for (let p = 0; p < d; p += 1)
        i += "=";
    }
  }, s.toString = function() {
    return i;
  }, s;
}, Tx = function(n) {
  const a = n;
  let r = 0, i = 0, s = 0;
  const c = {};
  c.read = function() {
    for (; s < 8; ) {
      if (r >= a.length) {
        if (s == 0)
          return -1;
        throw "unexpected end of file./" + s;
      }
      const p = a.charAt(r);
      if (r += 1, p == "=")
        return s = 0, -1;
      if (p.match(/^\s$/))
        continue;
      i = i << 6 | f(p.charCodeAt(0)), s += 6;
    }
    const d = i >>> s - 8 & 255;
    return s -= 8, d;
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
}, Cx = function(n, a) {
  const r = n, i = a, s = new Array(n * a), c = {};
  c.setPixel = function(b, v, g) {
    s[v * r + b] = g;
  }, c.write = function(b) {
    b.writeString("GIF87a"), b.writeShort(r), b.writeShort(i), b.writeByte(128), b.writeByte(0), b.writeByte(0), b.writeByte(0), b.writeByte(0), b.writeByte(0), b.writeByte(255), b.writeByte(255), b.writeByte(255), b.writeString(","), b.writeShort(0), b.writeShort(0), b.writeShort(r), b.writeShort(i), b.writeByte(0);
    const v = 2, g = d(v);
    b.writeByte(v);
    let y = 0;
    for (; g.length - y > 255; )
      b.writeByte(255), b.writeBytes(g, y, 255), y += 255;
    b.writeByte(g.length - y), b.writeBytes(g, y, g.length - y), b.writeByte(0), b.writeString(";");
  };
  const f = function(b) {
    const v = b;
    let g = 0, y = 0;
    const k = {};
    return k.write = function(T, z) {
      if (T >>> z)
        throw "length over";
      for (; g + z >= 8; )
        v.writeByte(255 & (T << g | y)), z -= 8 - g, T >>>= 8 - g, y = 0, g = 0;
      y = T << g | y, g = g + z;
    }, k.flush = function() {
      g > 0 && v.writeByte(y);
    }, k;
  }, d = function(b) {
    const v = 1 << b, g = (1 << b) + 1;
    let y = b + 1;
    const k = p();
    for (let S = 0; S < v; S += 1)
      k.add(String.fromCharCode(S));
    k.add(String.fromCharCode(v)), k.add(String.fromCharCode(g));
    const T = ah(), z = f(T);
    z.write(v, y);
    let C = 0, G = String.fromCharCode(s[C]);
    for (C += 1; C < s.length; ) {
      const S = String.fromCharCode(s[C]);
      C += 1, k.contains(G + S) ? G = G + S : (z.write(k.indexOf(G), y), k.size() < 4095 && (k.size() == 1 << y && (y += 1), k.add(G + S)), G = S);
    }
    return z.write(k.indexOf(G), y), z.write(g, y), z.flush(), T.toByteArray();
  }, p = function() {
    const b = {};
    let v = 0;
    const g = {};
    return g.add = function(y) {
      if (g.contains(y))
        throw "dup key:" + y;
      b[y] = v, v += 1;
    }, g.size = function() {
      return v;
    }, g.indexOf = function(y) {
      return b[y];
    }, g.contains = function(y) {
      return typeof b[y] < "u";
    }, g;
  };
  return c;
}, Mx = function(n, a, r) {
  const i = Cx(n, a);
  for (let d = 0; d < a; d += 1)
    for (let p = 0; p < n; p += 1)
      i.setPixel(p, d, r(p, d));
  const s = ah();
  i.write(s);
  const c = zx(), f = s.toByteArray();
  for (let d = 0; d < f.length; d += 1)
    c.writeByte(f[d]);
  return c.flush(), "data:image/gif;base64," + c;
};
kl.stringToBytes;
function Ax({ text: n }) {
  const { size: a, path: r } = D.useMemo(() => {
    const i = kl(0, "M");
    i.addData(n), i.make();
    const s = i.getModuleCount();
    let c = "";
    for (let f = 0; f < s; f++)
      for (let d = 0; d < s; d++) i.isDark(f, d) && (c += `M${d} ${f}h1v1h-1z`);
    return { size: s, path: c };
  }, [n]);
  return /* @__PURE__ */ L.jsxs(
    "svg",
    {
      viewBox: `-4 -4 ${a + 8} ${a + 8}`,
      shapeRendering: "crispEdges",
      role: "img",
      "aria-label": "Pairing QR code",
      "data-testid": "pair-qr",
      className: "h-44 w-44 shrink-0 rounded-ui",
      children: [
        /* @__PURE__ */ L.jsx("rect", { x: -4, y: -4, width: a + 8, height: a + 8, fill: "#fff" }),
        /* @__PURE__ */ L.jsx("path", { d: r, fill: "#000" })
      ]
    }
  );
}
const br = D.createContext(""), Sc = (n, a) => typeof n == "string" && n.toLowerCase().includes(a);
function jx({ title: n, description: a, children: r, testId: i, ariaLabel: s }) {
  const c = D.useContext(br), f = c !== "" && Sc(n, c);
  return (
    // While searching, a group with no matching row (and no matching title) hides itself.
    /* @__PURE__ */ L.jsxs("section", { className: c && !f ? "mb-8 not-has-[[data-setting-row]]:hidden" : "mb-8", "data-testid": i, "aria-label": s, children: [
      n && /* @__PURE__ */ L.jsx("h3", { className: `m-0 text-[0.9rem] font-medium text-fg ${a ? "mb-1" : "mb-3"}`, children: n }),
      a && /* @__PURE__ */ L.jsx("p", { className: "m-0 mb-3 text-[0.8rem] text-subtext-0", children: a }),
      /* @__PURE__ */ L.jsx("div", { className: "rounded-ui bg-surface-0 px-4", children: /* @__PURE__ */ L.jsx(br.Provider, { value: f ? "" : c, children: r }) })
    ] })
  );
}
const Ox = /* @__PURE__ */ new Set(["input", "select", "textarea"]), Rx = (n, a) => {
  if (!D.isValidElement(n) || typeof n.type != "string" || !Ox.has(n.type)) return n;
  const r = n.props;
  return r["aria-label"] || r["aria-labelledby"] ? n : D.cloneElement(n, { "aria-labelledby": a });
};
function Dx({ title: n, description: a, children: r, testId: i }) {
  const s = D.useContext(br), c = D.useId();
  return s && !Sc(n, s) && !Sc(a, s) ? null : /* @__PURE__ */ L.jsxs("div", { "data-setting-row": !0, "data-testid": i, className: "flex items-center justify-between gap-6 py-[0.8rem] max-[700px]:flex-wrap max-[700px]:gap-y-2", children: [
    /* @__PURE__ */ L.jsxs("div", { className: "min-w-0 max-[700px]:flex-1 max-[700px]:basis-56", children: [
      /* @__PURE__ */ L.jsx("div", { id: c, className: "text-[0.85rem] text-fg", children: n }),
      a && /* @__PURE__ */ L.jsx("div", { className: "mt-[0.15rem] text-[0.75rem] text-subtext-0", children: a })
    ] }),
    r && /* @__PURE__ */ L.jsx("div", { className: "flex shrink-0 items-center gap-2", children: D.Children.map(r, (f) => Rx(f, c)) })
  ] });
}
function Bx({ checked: n, onChange: a, testId: r, label: i, disabled: s }) {
  return /* @__PURE__ */ L.jsx(
    "input",
    {
      type: "checkbox",
      role: "switch",
      "aria-label": i,
      "data-testid": r,
      checked: n,
      disabled: s,
      onChange: (c) => a(c.target.checked),
      className: "relative h-[1.25rem] w-[2.25rem] shrink-0 cursor-pointer disabled:cursor-default disabled:opacity-[0.55] appearance-none rounded-full border border-overlay-1 bg-overlay-0 [transition:background_0.12s_ease] before:absolute before:top-[calc(0.15rem-1px)] before:left-[calc(0.15rem-1px)] before:h-[0.95rem] before:w-[0.95rem] before:rounded-full before:bg-fg before:content-[''] before:[transition:transform_0.12s_ease] checked:border-accent checked:bg-accent checked:before:translate-x-[1rem] checked:before:bg-panel-bg focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:2px]"
    }
  );
}
//! The Settings pages' shared parts for `@perch/sdk` 1.8 (`sdk.ts` re-exports and lists them). Each wraps the host
//! component or class string the pages are drawn with and owns no state. `SettingsGroup` and `SettingRow` are the
//! host's own, so the Settings search (`SettingsQuery`) filters a copy's rows exactly as it filters Perch's.
const Hx = () => D.useContext(br), Ux = {
  select: Kc,
  selectHost: Dy,
  input: By,
  inputPort: Hy,
  inputWide: Uy,
  addRow: qy,
  list: Ly,
  hostRow: Yy,
  name: Vy,
  addr: Ky,
  muted: Oy,
  empty: Ry,
  primary: Qy,
  secondary: Xy,
  danger: Zy,
  catalogToggle: jy
};
//! State the host keeps for a resource rather than for one view of it (`useResourceState`, `@perch/sdk` 1.4): a
//! review's unsent commit message and comment, its pending batch and its operation id, keyed by the screen's
//! own name for the resource (`review:<workspace>:commit`). Every view and copy that names the same key shares the
//! value, and it outlives a reload or swap of the screen's code, a released hidden copy and the phone/desktop
//! layouts trading places. In memory: a page reload starts empty (durable drafts live in their own services).
const qx = 512, vn = globalThis.__perchResources ??= /* @__PURE__ */ new Map(), fr = /* @__PURE__ */ new Map();
function lh(n, a) {
  vn.delete(n), vn.set(n, a);
  for (const r of vn.keys()) {
    if (vn.size <= qx) break;
    fr.get(r)?.size || vn.delete(r);
  }
}
function Lx(n, a) {
  return vn.has(n) ? vn.get(n) : a;
}
function Gx(n, a, r) {
  const i = Lx(n, r), s = typeof a == "function" ? a(i) : a;
  if (!(vn.has(n) && Object.is(s, i))) {
    lh(n, s);
    for (const c of [...fr.get(n) ?? []]) c();
  }
}
function Yx(n, a) {
  if (typeof n != "string" || !n) throw new Error("useResourceState needs a non-empty key.");
  vn.has(n) || lh(n, a);
  const r = D.useCallback((c) => {
    const f = fr.get(n) ?? /* @__PURE__ */ new Set();
    return fr.set(n, f), f.add(c), () => {
      f.delete(c), f.size || fr.delete(n);
    };
  }, [n]), i = D.useSyncExternalStore(r, () => vn.get(n)), s = D.useCallback((c) => Gx(n, c, a), [n]);
  return [i, s];
}
const Vx = "[--radius:var(--radius-pane)] rounded-soft bg-surface-1/70 shadow-[0_6px_20px_rgba(0,0,0,0.3)] backdrop-blur-xl backdrop-saturate-150", Kx = "hover:bg-transparent hover:text-subtext-0 active:bg-surface-1 active:text-fg";
function Qx(n, a = 48, r) {
  const i = r?.replace(/\/+$/, ""), s = i && n === i ? "~" : i && n.startsWith(`${i}/`) ? `~${n.slice(i.length)}` : n;
  if (s.length <= a) return s;
  const [c = "", ...f] = s.split("/"), d = [f.pop() ?? ""];
  for (; f.length && `${c}/…/${f[f.length - 1]}/${d.join("/")}`.length <= a; ) d.unshift(f.pop());
  const p = d.join("/"), b = a - c.length - 3;
  if (p.length <= b) return `${c}/…/${p}`;
  const v = Math.max(1, Math.floor((b - 1) / 2));
  return `${c}/…/${p.slice(0, Math.max(1, b - 1 - v))}…${p.slice(-v)}`;
}
//! The native `ws.ts` for the web's chat modules (`chatSession.ts` and what it imports): no socket of its own. A message
//! goes to the core through the window (`perch.chatExchange`): the agent's `agent.ui.*` and any that carries an input
//! lease (`generation`) on the agent tab's own terminal connection, which holds that lease, and the rest on the
//! window's. The core's reply comes back to the modules' `onMessage` listeners under the request id they sent.
const Ec = /* @__PURE__ */ new Set(), qm = /* @__PURE__ */ new Set(), Xx = (n) => n.type.startsWith("agent.ui.") || Object.hasOwn(n, "generation");
function es(n) {
  for (const a of [...Ec])
    try {
      a(n);
    } catch (r) {
      console.error(`chat: ${r?.message ?? r}`);
    }
}
let Lm = null;
function Zx() {
  const n = dt().chatBroadcasts(Lm);
  Lm = n.seq;
  for (const a of n.messages) es(a);
}
async function Jc(n) {
  const a = await dt().chatExchange(n.sessionId ?? "", n, Xx(n));
  return a && typeof a == "object" && n.requestId !== void 0 ? { ...a, requestId: n.requestId } : a;
}
const Xt = {
  send(n) {
    Jc(n).then(es, (a) => {
      n.requestId !== void 0 && es({ type: "error", requestId: n.requestId, message: String(a?.message ?? a) });
    });
  },
  onMessage(n) {
    return Ec.add(n), () => Ec.delete(n);
  },
  // ponytail: the window's connection drops are not told here; a request the core never answers times out as the
  // web's does. Tell these listeners from `chatStore().connected` if a module needs the drop itself.
  onConnectionChange(n) {
    return qm.add(n), () => qm.delete(n);
  }
};
//! The native `store` for the web's chat modules: the parts of the web's Zustand store they read (`usePerchStore`),
//! from the window's own data (`perch.chatStore()`), plus the composer's commands (`commands.list`) asked here.
let mr = {};
const nc = /* @__PURE__ */ new Set(), Nc = /* @__PURE__ */ new Set(), Jx = () => {
  for (const n of [...Nc]) n();
};
function $x(n) {
  !n || nc.has(n) || (nc.add(n), Jc({ type: "commands.list", sessionId: n }).then((a) => {
    a?.type === "commands.list" && (mr = { ...mr, [n]: { claude: a.claude ?? [], codex: a.codex ?? [], pi: a.pi ?? [], omp: a.omp ?? [] } }, Jx());
  }, () => nc.delete(n)));
}
const Wx = (n) => {
  dt().command("session.open", { id: n });
};
let ji = null;
function rh() {
  const n = dt().chatStore();
  if (ji?.window === n && ji.commands === mr) return ji.state;
  const a = {
    connected: n.connected,
    sessions: n.sessions,
    activeHostId: "local",
    workspaceProjects: n.workspaceProjects,
    serverInfo: { capabilities: n.capabilities },
    workspaceCapabilitiesByHost: n.hostCapabilities,
    sessionCommands: mr,
    fetchCommands: $x,
    switchSession: Wx
  };
  return ji = { window: n, commands: mr, state: a }, a;
}
function Fx(n) {
  Nc.add(n);
  const a = dt().subscribe(n);
  return () => {
    Nc.delete(n), a();
  };
}
function Ut(n) {
  return D.useSyncExternalStore(Fx, () => n(rh()));
}
Ut.getState = rh;
//! The native `agentTerminals.ts`: the chat does not open a terminal of its own. It rides on the one its tab already
//! attached (`perch.chatView`: attached, who holds the input), so switching between the tab's Chat and Terminal opens,
//! releases and resizes nothing, and typing in either is one input lease (the window fills a frame's `generation`).
function Ix(n) {
  return dt().chatView(n)?.controlling ? null : void 0;
}
function Px(n) {
  return D.useSyncExternalStore((a) => dt().subscribe(a), () => !dt().chatView(n)?.down);
}
function tw(n, a, r, i, s, c, f) {
  let d = !1, p = !1, b = null, v = !1, g;
  const y = new Promise((z) => {
    g = z;
  }), k = () => {
    if (d) return;
    Zx();
    const z = dt().chatView(n);
    z !== b && (b = z, ss(() => {
      !p && z.live && (p = !0, s(n, z.lifecycle ?? {}, ""), g()), p && f(z.lifecycle, z.controlling, !1);
    }), z.exited && !v && es({ type: "terminal.exit", terminalId: n }), v = z.exited);
  }, T = dt().subscribe(k);
  return k(), {
    ready: y,
    release: () => {
      d = !0, T();
    },
    takeControl: async (z = !1) => {
      const C = dt().chatView(n);
      d || C.controlling || z && C.inputElsewhere || dt().chatTakeControl(n);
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
class Li extends Error {
  constructor(a, r = !1) {
    super(a), this.uncertain = r;
  }
}
function Gm(n, a, r, i, s) {
  const c = i.filter(([f, d]) => s.get(f)?.[0] !== d).map(([f]) => f);
  if (c.length) for (const [f, d, p] of dt().chatParts(n, a, r, c)) s.set(f, [d, p]);
  if (s.size > i.length) {
    const f = new Set(i.map(([d]) => d));
    for (const d of s.keys()) f.has(d) || s.delete(d);
  }
  return i.map(([f]) => s.get(f)?.[1]).filter((f) => f !== void 0);
}
function ew(n, a, r) {
  const i = /* @__PURE__ */ new Map(), s = /* @__PURE__ */ new Map();
  let c = null, f = !1;
  const d = () => {
    if (f) return;
    const b = dt().chatFeed(n, a);
    if (!b || b.revision === c) return;
    c = b.revision;
    const v = { ...b.head, messages: Gm(n, a, "messages", b.messages, i) };
    b.head.transcript && (v.transcript = { ...b.head.transcript, blocks: Gm(n, a, "blocks", b.blocks, s) }), ss(() => r(v));
  }, p = dt().subscribe(d);
  return d(), () => {
    f = !0, p();
  };
}
const nw = 15e3;
let ac = 0;
function Ln(n) {
  return ac >= 32 ? Promise.reject(new Error("Too many pending actions. Wait for the CLI to respond.")) : (ac++, new Promise((a, r) => {
    const i = setTimeout(() => r(new Li("The CLI has not confirmed this action. Reconnect to inspect the conversation before sending again.", !0)), nw);
    Jc(n).then((s) => {
      s?.type === "error" ? r(new Li(s.message, s.code === "native_ui_delivery_unconfirmed")) : s?.sessionId !== n.sessionId || s.type === "agent.ui.snapshot" && s.providerId !== n.providerId ? r(new Error("Unexpected native CLI response")) : a(s);
    }, (s) => {
      const c = String(s?.message ?? s);
      r(new Li(c, !c.includes("Nothing was sent")));
    }).finally(() => {
      clearTimeout(i), ac--;
    });
  }));
}
const aw = "perch.sendWhileWorking", lw = () => {
  try {
    return localStorage.getItem(aw) === "queue" ? "queue" : "steer";
  } catch {
    return "steer";
  }
};
let rw = lw();
const Ym = /* @__PURE__ */ new Set(), iw = () => D.useSyncExternalStore((n) => (Ym.add(n), () => {
  Ym.delete(n);
}), () => rw), sw = (n, a) => a ? n === "steer" ? "queue" : "steer" : n;
function Qt() {
  if (typeof crypto < "u" && typeof crypto.randomUUID == "function")
    return crypto.randomUUID();
  const n = new Uint8Array(16);
  crypto.getRandomValues(n), n[6] = n[6] & 15 | 64, n[8] = n[8] & 63 | 128;
  const a = Array.from(n, (r) => r.toString(16).padStart(2, "0")).join("");
  return `${a.slice(0, 8)}-${a.slice(8, 12)}-${a.slice(12, 16)}-${a.slice(16, 20)}-${a.slice(20)}`;
}
const ow = "perch.viewerId";
let cw;
function uw() {
  try {
    return sessionStorage.getItem(ow) ?? void 0;
  } catch {
    return;
  }
}
const dw = () => cw ??= uw() ?? Qt(), ih = (n) => `${n}@${dw()}`;
function fw(n, a) {
  return `
${n}
`.includes(`
${a}
`) ? n : n ? `${n}
${a}` : a;
}
const sh = "perch.nativeDrafts", mw = 50, pw = 168 * 36e5;
function oh(n) {
  try {
    const a = JSON.parse(localStorage.getItem(ih(sh)) ?? "{}");
    return !a || typeof a != "object" ? {} : Object.fromEntries(Object.entries(a).filter(([, r]) => typeof r?.text == "string" && n - r.at < pw));
  } catch {
    return {};
  }
}
function hw(n, a = Date.now()) {
  const r = oh(a)[n];
  return { text: r?.text ?? "", ...typeof r?.operationId == "string" && r.operationId ? { operationId: r.operationId } : {} };
}
function ch(n, a, r = Date.now(), i) {
  const s = oh(r);
  a.trim() ? s[n] = { text: a, at: r, ...i ? { operationId: i } : {} } : delete s[n];
  const c = Object.entries(s).sort((f, d) => d[1].at - f[1].at).slice(0, mw);
  try {
    localStorage.setItem(ih(sh), JSON.stringify(Object.fromEntries(c)));
  } catch {
  }
}
function Vm(n, a, r) {
  const i = n.slice(0, Math.max(0, Math.min(a, n.length))), s = i.lastIndexOf(r);
  if (s === -1) return null;
  const c = i.slice(s + r.length);
  return /\s/.test(c) || s > 0 && !/\s/.test(i[s - 1]) ? null : { start: s, query: c };
}
const gw = 200;
function bw(n, a) {
  const r = a.toLowerCase(), i = [], s = [];
  for (const f of n) {
    const d = f.name.toLowerCase();
    r === "" || d.startsWith(r) ? i.push(f) : d.includes(r) && s.push(f);
  }
  const c = (f, d) => f.name.localeCompare(d.name);
  return i.sort(c), s.sort(c), [...i, ...s].slice(0, gw);
}
function vw(n, a, r, i) {
  const s = n.slice(0, a.start), c = n.slice(a.start + r.length + a.query.length), f = `${r}${i} `;
  return { text: `${s}${f}${c}`, caret: s.length + f.length };
}
const yw = { claude: ["/"], codex: ["/", "$"], pi: ["/"], omp: ["/"] };
function xw(n, a, r) {
  return n !== "codex" ? !0 : a === "$" ? r === "skill" : r !== "skill";
}
function uh(n, a, r) {
  const i = Vm(n, a, "@");
  let s = null;
  for (const c of yw[r] ?? []) {
    const f = Vm(n, a, c);
    f && (c !== "/" || f.start === 0) && (!s || f.start > s.token.start) && (s = { kind: "command", sigil: c, token: f });
  }
  return i && (!s || i.start > s.token.start) ? { kind: "file", sigil: "@", token: i } : s;
}
function ww(n) {
  return /\s/.test(n) ? `"${n}"` : n;
}
function _w(n, a, r) {
  return vw(n, a.token, a.sigil, a.kind === "file" ? ww(r) : r);
}
function kw(n, a) {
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
const Sw = 128, Ew = 64 * 1024, fl = /* @__PURE__ */ new Map(), Gi = /* @__PURE__ */ new Map(), Nw = (n, a) => JSON.stringify([n, a]), Km = (n, a) => n?.messages.filter((r) => r.role === "user" && r.text.trim() === a.trim()).length ?? 0;
function yn(n) {
  let a = fl.get(n);
  if (!a) {
    const r = hw(n);
    for (a = { draft: { text: r.text, operationId: r.operationId ?? Qt(), images: [] }, outbox: null, receipts: [], error: null }, fl.set(n, a); fl.size > Sw; ) {
      const i = [...fl].find(([, s]) => !s.outbox || s.outbox.phase !== "sending")?.[0];
      if (!i || i === n) break;
      fl.delete(i);
    }
  }
  return a;
}
function sn(n, a) {
  fl.set(n, { ...yn(n), ...a });
  for (const r of [...Gi.get(n) ?? []]) r();
}
function zw(n) {
  const a = D.useCallback((r) => {
    const i = Gi.get(n) ?? /* @__PURE__ */ new Set();
    return Gi.set(n, i), i.add(r), () => {
      i.delete(r), i.size || Gi.delete(n);
    };
  }, [n]);
  return D.useSyncExternalStore(a, () => yn(n));
}
function dh(n, a, r = yn(n).draft.images) {
  if (new TextEncoder().encode(a).length > Ew) return !1;
  const i = Qt();
  return sn(n, { draft: { text: a, operationId: i, images: r }, error: null }), ch(n, a, void 0, i), !0;
}
function Qm(n, a) {
  yn(n).draft.operationId === a && (sn(n, { draft: { text: "", operationId: Qt(), images: [] } }), ch(n, ""));
}
async function Tw(n, a) {
  const { draft: r, outbox: i } = yn(n);
  if (i?.phase === "sending" || !r.text.trim() && !r.images.length) return { kind: "busy" };
  const s = kw(r.text, r.images.map((d) => d.path)), c = { operationId: r.operationId, text: s, draft: { text: r.text, images: r.images }, phase: "sending", baseline: a.baseline(s) };
  sn(n, { outbox: c, error: null });
  const f = () => yn(n).outbox?.operationId === c.operationId;
  try {
    const d = await Ln({
      type: "agent.ui.prompt",
      requestId: Qt(),
      sessionId: a.sessionId,
      providerId: a.providerId,
      generation: a.generation,
      operationId: r.operationId,
      text: s,
      ...a.delivery ? { delivery: a.delivery } : {},
      ...a.replaces ? { replaces: a.replaces } : {}
    });
    if (d.type !== "agent.ui.result" || !d.accepted) throw new Error("The CLI did not accept this action.");
    return Qm(n, r.operationId), d.command ? (f() && sn(n, { outbox: null }), { kind: "command", command: r.text.trim() }) : (f() && sn(n, { outbox: { ...c, phase: "delivered" } }), { kind: "sent" });
  } catch (d) {
    const p = d.message;
    return d instanceof Li && d.uncertain ? (Qm(n, r.operationId), f() && sn(n, { outbox: { ...c, phase: "unconfirmed" }, error: p }), { kind: "unconfirmed", error: p }) : (sn(n, { ...f() ? { outbox: null } : {}, error: p }), { kind: "failed", error: p });
  }
}
function lc(n, a) {
  const { outbox: r } = yn(n);
  r && (!a || r.operationId === a) && sn(n, { outbox: null });
}
function Cw(n) {
  const { outbox: a } = yn(n);
  return !a || a.phase !== "unconfirmed" ? !1 : (dh(n, a.draft.text, a.draft.images), sn(n, { outbox: null, error: null }), !0);
}
const Mw = (n) => {
  yn(n).error !== null && sn(n, { error: null });
};
function Aw(n, a) {
  sn(n, { receipts: [...yn(n).receipts, a].slice(-20) });
}
function jw(n, a, r) {
  const [i, s] = D.useState([]);
  return ht(() => {
    if (!r || !n || a === null) {
      s([]);
      return;
    }
    const c = Qt();
    let f = !1;
    const d = Xt.onMessage((b) => {
      f || !("requestId" in b) || b.requestId !== c || (f = !0, s(b.type === "fs.search.result" ? b.entries.filter((v) => v.kind === "file") : []));
    }), p = setTimeout(() => Xt.send({ type: "fs.search", requestId: c, workspaceId: n, query: a }), 120);
    return () => {
      f = !0, clearTimeout(p), d();
    };
  }, [n, a, r]), i;
}
const Ow = 20;
function Rw({ text: n, caret: a, sessionId: r, providerId: i, enabled: s }) {
  const c = s ? uh(n, a, i) : null, [f, d] = D.useState(null), [p, b] = D.useState(0);
  ht(() => {
    c || d(null);
  }, [c]);
  const v = c && f !== c.token.start ? c : null, g = Ut((Y) => Y.sessions.find((J) => J.id === r)), y = Ut((Y) => Y.sessionCommands[r]), k = Ut((Y) => Y.fetchCommands), T = g?.hostId ?? "local", z = Ut((Y) => T === "local" ? Y.serverInfo?.capabilities : Y.workspaceCapabilitiesByHost[T]);
  ht(() => {
    v?.kind === "command" && k(r);
  }, [v?.kind, r, k]);
  const C = v?.token.query ?? "", G = jw(g?.workspaceId, v?.kind === "file" && C !== "" ? C : null, z?.includes("fs.search") === !0), S = D.useMemo(() => {
    if (!v) return [];
    if (v.kind === "file") return G.slice(0, Ow).map((J) => ({ key: J.path, label: J.path }));
    const Y = (y?.[i] ?? []).filter((J) => xw(i, v.sigil, J.kind));
    return bw(Y, C).map((J) => {
      const I = [J.argumentHint, J.description].filter(Boolean).join("  ");
      return { key: J.name, label: `${v.sigil}${J.name}`, ...I ? { detail: I } : {} };
    });
  }, [v, G, y, i, C]);
  return ht(() => {
    b(0);
  }, [v?.kind, C, S.length]), {
    open: v !== null && S.length > 0,
    items: S,
    active: p,
    setActive: b,
    label: v?.kind === "file" ? "Files" : "Commands",
    dismiss: () => {
      c && d(c.token.start);
    },
    move: (Y) => b((J) => (J + Y + S.length) % S.length),
    /** The text after picking item `index`, or null when no menu is open. */
    pick: (Y) => v && S[Y] ? _w(n, v, S[Y].key) : null
  };
}
//! The native `gitReviewStore.ts` for the chat: only whether a workspace's Git can be asked (`useLastTurnChanges`).
function Dw(n, a = Ut.getState()) {
  const r = a.sessions.find((s) => s.workspaceId === n)?.hostId ?? "local", i = r === "local" ? a.serverInfo?.capabilities : a.workspaceCapabilitiesByHost[r];
  return a.connected && i?.includes("git.status") === !0;
}
function Bw(n, a, r, i) {
  const [s, c] = D.useState(null);
  return ht(() => {
    if (i || c(null), !n || !i || !Dw(n)) return;
    const f = Qt();
    let d = !1;
    const p = Xt.onMessage((v) => {
      if (d || !("requestId" in v) || v.requestId !== f) return;
      if (d = !0, v.type !== "git.status.result") {
        c(null);
        return;
      }
      const g = v.lastAgentTurn ?? null;
      c(g && g.sessionId === a && (g.state ?? "complete") === "complete" && g.afterRef && g.changedPaths.length ? g : null);
    }), b = setTimeout(() => Xt.send(fh({ type: "git.status", requestId: f, workspaceId: n, sessionId: a }, r)), 600);
    return () => {
      d = !0, clearTimeout(b), p();
    };
  }, [n, a, r, i]), s;
}
function fh(n, a) {
  return a !== "local" ? { ...n, hostId: a } : n;
}
const Hw = 600;
function Uw({ sessionId: n, providerId: a, available: r, list: i, revision: s }) {
  const [c, f] = D.useState(null), [d, p] = D.useState(!1), [b, v] = D.useState(!1), g = D.useRef(!1), y = D.useRef(null), k = D.useRef(void 0), T = `${n}:${a}`;
  ht(() => {
    v(!1);
  }, [T]), ht(() => () => window.clearTimeout(k.current), []);
  const z = D.useCallback(() => {
    if (g.current) return;
    g.current = !0, p(!0);
    const Q = i.current;
    y.current = Q ? { height: Q.scrollHeight, top: Q.scrollTop } : null, Ln({ type: "agent.ui.older", requestId: Qt(), sessionId: n, providerId: a }).then((Y) => {
      Y.type === "agent.ui.older.result" && ((Y.outcome === "failed" || Y.outcome === "unchanged") && v(!0), window.clearTimeout(k.current), k.current = window.setTimeout(() => {
        y.current = null;
      }, 3e3));
    }).catch(() => {
      v(!0), y.current = null;
    }).finally(() => {
      g.current = !1, p(!1);
    });
  }, [i, n, a]);
  _l(() => {
    const Q = y.current, Y = i.current;
    !Q || !Y || Y.scrollHeight === Q.height || (Y.scrollTop = Q.top + Y.scrollHeight - Q.height, y.current = null);
  }, [s, i]);
  const G = typeof IntersectionObserver < "u" && !b, S = G && r && !d;
  return ht(() => {
    const Q = i.current;
    if (!S || !c || !Q) return;
    const Y = new IntersectionObserver((J) => {
      J.at(-1)?.isIntersecting && z();
    }, { root: Q, rootMargin: `${Hw}px 0px 0px 0px` });
    return Y.observe(c), () => Y.disconnect();
  }, [S, c, i, z, s]), { sentinelRef: f, loading: d, auto: G, loadNow: () => {
    v(!1), z();
  } };
}
function qw(n, a, r, i, s) {
  const [c, f] = D.useState([]);
  return ht(() => {
    if (!s || !r?.trim()) {
      f([]);
      return;
    }
    let d = !0;
    const p = setTimeout(() => {
      Ln({ type: "agent.ui.find", requestId: Qt(), sessionId: n, providerId: a, query: r }).then((b) => {
        d && b.type === "agent.ui.found" && f(b.blocks);
      }).catch(() => {
        d && f([]);
      });
    }, 150);
    return () => {
      d = !1, clearTimeout(p);
    };
  }, [n, a, r, i, s]), c;
}
const Lw = "inbound.v1", Gw = 5e3, Yw = 3e4, Xm = { mode: "accept", held: [] }, gl = /* @__PURE__ */ new Map(), zc = /* @__PURE__ */ new Set(), bl = /* @__PURE__ */ new Map(), mh = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look again before trying twice." };
Xt.onMessage((n) => {
  if (n.type === "inbound.state") {
    const a = n.mode === "hold" || n.mode === "refuse" ? n.mode : "accept";
    gl.get(n.requestId)?.(n.error ? null : { mode: a, held: n.held, posts: n.posts ?? [] }), gl.delete(n.requestId);
  } else if (n.type === "inbound.changed")
    for (const a of zc) a(n.sessionId);
  else n.type === "inbound.act.result" && (bl.get(n.requestId)?.({ outcome: n.outcome, reason: n.reason, count: n.count }), bl.delete(n.requestId));
});
Xt.onConnectionChange((n) => {
  if (!n) {
    for (const [a, r] of gl)
      r(null), gl.delete(a);
    for (const [a, r] of bl)
      bl.delete(a), r(mh);
  }
});
function Vw(n) {
  const a = Qt();
  return new Promise((r) => {
    gl.set(a, r), setTimeout(() => {
      gl.delete(a) && r(null);
    }, Gw);
    const i = Ut.getState().serverInfo?.capabilities?.includes("bots.v1") ?? !1;
    Xt.send({ type: "inbound.get", requestId: a, sessionId: n, ...i ? { bots: !0 } : {} });
  });
}
function Kw(n) {
  const a = Qt();
  return new Promise((r) => {
    bl.set(a, r), setTimeout(() => {
      bl.delete(a) && r(mh);
    }, Yw), Xt.send({ type: "inbound.act", requestId: a, ...n });
  });
}
function Qw() {
  return Ut((n) => n.serverInfo?.capabilities?.includes(Lw) === !0);
}
function Xw(n) {
  const a = Ut((b) => b.connected), r = Ut((b) => (b.sessions.find((v) => v.id === n)?.hostId ?? "local") === "local"), i = Qw(), [s, c] = D.useState({ sessionId: n, state: Xm }), f = a && r && i, d = D.useRef(!0);
  ht(() => (d.current = !0, () => {
    d.current = !1;
  }), []);
  const p = D.useCallback(() => {
    f && Vw(n).then((b) => {
      d.current && b && c({ sessionId: n, state: b });
    });
  }, [f, n]);
  return ht(() => {
    p();
  }, [p]), ht(() => {
    if (!f) return;
    const b = (v) => {
      v === n && p();
    };
    return zc.add(b), () => {
      zc.delete(b);
    };
  }, [f, n, p]), { state: f && s.sessionId === n ? s.state : Xm, refresh: p };
}
const Zw = "crew.v1", Jw = 250, $w = 5e3, Ww = 5e3, vl = /* @__PURE__ */ new Map();
Xt.onMessage((n) => {
  n.type === "crew.state" && (vl.get(n.requestId)?.(n.error ? null : n.rows), vl.delete(n.requestId));
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of vl)
    r(null), vl.delete(a);
});
function rc(n) {
  const a = Qt();
  return new Promise((r) => {
    vl.set(a, r), setTimeout(() => {
      vl.delete(a) && r(null);
    }, $w), Xt.send({ type: "crew.get", requestId: a, sessionId: n });
  });
}
const Fw = 45e3, yl = /* @__PURE__ */ new Map(), ph = { outcome: "not_confirmed", reason: "Perch did not hear back, so it cannot say what happened" };
Xt.onMessage((n) => {
  if (n.type !== "crew.act.result") return;
  const a = n, r = yl.get(a.requestId);
  if (!r) return;
  const i = { outcome: a.outcome, ...a.reason ? { reason: a.reason } : {} };
  a.done ? (yl.delete(a.requestId), r.settle(i)) : r.progress(i);
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of yl)
    yl.delete(a), r.settle(ph);
});
function Iw(n, a = () => {
}) {
  const r = Qt();
  return new Promise((i) => {
    yl.set(r, { progress: a, settle: i }), setTimeout(() => {
      yl.delete(r) && i(ph);
    }, Fw), Xt.send({ type: "crew.act", requestId: r, ...n });
  });
}
function Pw(n, a) {
  const i = n.find((s) => s.id === a)?.parentSessionId ?? a;
  return JSON.stringify(n.filter((s) => s.id === i || s.parentSessionId === i).map((s) => [s.id, s.status, s.blocked ?? !1, s.unseen ?? !1, s.title]));
}
function t4(n) {
  const a = Ut((g) => g.connected), r = Ut((g) => (g.sessions.find((y) => y.id === n)?.hostId ?? "local") === "local"), i = Ut((g) => g.serverInfo?.capabilities?.includes(Zw) === !0), s = Ut((g) => g.sessions), c = D.useMemo(() => Pw(s, n), [s, n]), [f, d] = D.useState({ sessionId: n, rows: [] }), p = a && r && i, b = D.useRef(!0);
  ht(() => (b.current = !0, () => {
    b.current = !1;
  }), []);
  const v = D.useCallback(() => {
    p && rc(n).then((g) => {
      b.current && g && d({ sessionId: n, rows: g });
    });
  }, [p, n]);
  return ht(() => {
    if (!p) return;
    let g = !0, y;
    const k = setTimeout(() => {
      rc(n).then((T) => {
        !g || !T || (d({ sessionId: n, rows: T }), T.some((z) => z.branch && !z.pr) && (y = setTimeout(() => void rc(n).then((z) => {
          g && z && d({ sessionId: n, rows: z });
        }), Ww)));
      });
    }, Jw);
    return () => {
      g = !1, clearTimeout(k), clearTimeout(y);
    };
  }, [p, n, c]), { rows: p && f.sessionId === n ? f.rows : [], refresh: v };
}
const e4 = "suggestions.v1", n4 = 150, a4 = 5e3, l4 = 12e4, xl = /* @__PURE__ */ new Map(), Tc = /* @__PURE__ */ new Set();
Xt.onMessage((n) => {
  if (n.type === "suggestions.state")
    xl.get(n.requestId)?.(n.error ? null : n.cards), xl.delete(n.requestId);
  else if (n.type === "suggestions.changed")
    for (const a of Tc) a(n.sessionId);
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of xl)
    r(null), xl.delete(a);
});
function Zm(n) {
  const a = Qt();
  return new Promise((r) => {
    xl.set(a, r), setTimeout(() => {
      xl.delete(a) && r(null);
    }, a4), Xt.send({ type: "suggestions.get", requestId: a, sessionId: n });
  });
}
const wl = /* @__PURE__ */ new Map(), hh = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look at the card before trying again." };
Xt.onMessage((n) => {
  n.type === "suggestion.act.result" && (wl.get(n.requestId)?.({ outcome: n.outcome, reason: n.reason, results: n.results }), wl.delete(n.requestId));
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of wl)
    wl.delete(a), r(hh);
});
function r4(n) {
  const a = Qt();
  return new Promise((r) => {
    wl.set(a, r), setTimeout(() => {
      wl.delete(a) && r(hh);
    }, l4), Xt.send({ type: "suggestion.act", requestId: a, ...n });
  });
}
function i4(n) {
  const a = Ut((v) => v.connected), r = Ut((v) => (v.sessions.find((g) => g.id === n)?.hostId ?? "local") === "local"), i = Ut((v) => v.serverInfo?.capabilities?.includes(e4) === !0), s = Ut((v) => JSON.stringify(v.sessions.filter((g) => g.parentSessionId === n).map((g) => [g.id, g.status, g.blocked ?? !1]))), [c, f] = D.useState({ sessionId: n, cards: [] }), d = a && r && i, p = D.useRef(!0);
  ht(() => (p.current = !0, () => {
    p.current = !1;
  }), []);
  const b = D.useCallback(() => {
    d && Zm(n).then((v) => {
      p.current && v && f({ sessionId: n, cards: v });
    });
  }, [d, n]);
  return ht(() => {
    if (!d) return;
    let v = !0;
    const g = setTimeout(() => {
      Zm(n).then((y) => {
        v && y && f({ sessionId: n, cards: y });
      });
    }, n4);
    return () => {
      v = !1, clearTimeout(g);
    };
  }, [d, n, s]), ht(() => {
    if (!d) return;
    const v = (g) => {
      g === n && b();
    };
    return Tc.add(v), () => {
      Tc.delete(v);
    };
  }, [d, n, b]), { cards: d && c.sessionId === n ? c.cards : [], refresh: b };
}
//! The native `attachments.ts`: a file the window handed the screen (a paste, a drop or a pick, `chat_files.rs`), named
//! by the opaque `handle` the window gave it for that gesture, is staged by the window, which posts it to the core's
//! `upload` endpoint as the web does (`perch.chatUpload`), and comes back as the absolute path `chat.send`'s prompt carries.
const rr = /* @__PURE__ */ new Map();
function s4(n) {
  const [a, r] = D.useState(() => rr.get(n));
  return ht(() => {
    if (rr.has(n)) {
      r(rr.get(n));
      return;
    }
    r(void 0);
    let i = !0;
    return dt().chatPicture(n).then((s) => {
      rr.set(n, s), i && r(s);
    }, () => {
      rr.set(n, null), i && r(null);
    }), () => {
      i = !1;
    };
  }, [n]), a;
}
async function o4(n, a) {
  if (typeof a?.handle != "string") throw new Error(`${a?.name ?? "This file"} cannot be attached: the window has no copy of it.`);
  const r = await dt().chatUpload(n, a.handle);
  return { path: r.path, name: r.name || a.name, id: `${Date.now()}-${Math.random().toString(36).slice(2)}` };
}
function c4(n) {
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
async function Jm(n, a) {
  const r = await n;
  if (r.type !== "agent.ui.result" || !r.accepted) throw new Error(a);
}
function u4({ sessionId: n, providerId: a, terminalProviderId: r = a, caret: i = 0, listRef: s, find: c = null }) {
  const f = Ut((it) => it.connected), d = Px(n), p = f && d, b = iw(), v = Nw(n, a), g = zw(v), { text: y, images: k } = g.draft, T = g.outbox, [z, C] = D.useState(0), G = D.useRef(y);
  G.current = y;
  const S = D.useRef(k);
  S.current = k;
  const Q = D.useRef(null), Y = D.useRef(null), J = Ut((it) => it.sessions.find((_t) => _t.id === n)), I = Ut((it) => it.activeHostId), w = J?.hostId ?? I, h = J?.workspaceId, x = J?.cwd, N = Ut((it) => J?.cwd ? it.workspaceProjects.some((vt) => vt.id === J.projectId && c4(vt)) ? "Quickchat" : J.cwd.replace(/\/+$/, "").split("/").pop() || J.cwd : ""), E = Ut((it) => w === "local" ? it.serverInfo?.capabilities : it.workspaceCapabilitiesByHost[w]), M = E?.includes("fs.links") === !0, B = E?.includes("agent.ui.options") === !0, { rows: X, refresh: W } = t4(n), R = Ut((it) => it.serverInfo?.capabilities?.includes("crew.actions.v1") === !0), { cards: j } = i4(n), { state: V } = Xw(n), H = D.useMemo(() => M && h ? { workspaceId: h, hostId: w } : void 0, [M, h, w]), [q, A] = D.useState(null), [F, tt] = D.useState(null), [lt, rt] = D.useState(!1), [ft, St] = D.useState(!1), [Wt, bt] = D.useState(!1), [on, cn] = D.useState(!1), [Ee, Ne] = D.useState(!1), je = D.useRef(null);
  je.current = q;
  const [pa, un] = D.useState(null), Ie = pa ?? g.error, qt = D.useCallback((it) => {
    un(it), it === null && Mw(v);
  }, [v]), [Sl, dn] = D.useState(null), [Ha, xn] = D.useState(0), [Pt, ha] = D.useState(!1), ga = D.useRef(null), wn = D.useRef(null), ze = () => wn.current ? Ix(wn.current) : void 0;
  ht(() => {
    if (!p) {
      rt(!1);
      return;
    }
    let it = !1, _t = !1;
    A(null), qt(null), rt(!1), St(!1), bt(!1), ha(!1);
    const vt = ew(n, a, (Zt) => {
      it || A(Zt);
    }), Gt = tw(
      n,
      r,
      80,
      24,
      (Zt, Pe) => {
        wn.current = Zt, _t = !Pe.inputOwner;
      },
      () => {
      },
      (Zt, Pe) => {
        it || (tt(Zt), rt(Pe));
      }
    );
    ga.current = Gt;
    const Sn = Xt.onMessage((Zt) => {
      Zt.type === "terminal.exit" && Zt.terminalId === wn.current && !it && (ha(!0), rt(!1), A(null), qt("The CLI exited. Switch to CLI view to restart it."));
    });
    return Gt.ready.then(async () => {
      if (it) return;
      const Zt = Ln({ type: "agent.ui.get", requestId: Qt(), sessionId: n, providerId: a });
      _t && await Gt.takeControl().catch((Pe) => {
        it || qt(Pe.message);
      }), await Zt;
    }).catch((Zt) => {
      it || qt(Zt.message);
    }), () => {
      it = !0, vt(), Sn(), Gt.release(), ga.current = null, wn.current = null;
    };
  }, [p, n, a, r, Ha, qt]), ht(() => {
    T && T.phase !== "sending" && Km(q, T.text) > T.baseline && lc(v, T.operationId);
  }, [q, T, v]), ht(() => {
    if (T?.phase !== "delivered") return;
    const it = setTimeout(() => lc(v, T.operationId), 8e3);
    return () => clearTimeout(it);
  }, [T, v]);
  const _n = D.useCallback((it, _t = S.current) => {
    dh(v, it, _t) && (G.current = it, S.current = _t);
  }, [v]), Oe = lt && !!q && !q.running && !q.blocked;
  ht(() => {
    !Oe || Y.current === v || (Y.current = v, Q.current = null, Ln({ type: "agent.ui.draft", requestId: Qt(), sessionId: n, providerId: a }).then((it) => {
      if (it.type !== "agent.ui.drafted" || !it.text) return;
      Q.current = it.text;
      const _t = fw(G.current, it.text);
      _t !== G.current && _n(_t);
    }).catch(() => {
    }));
  }, [Oe, v, n, a, _n]);
  const Gn = Rw({ text: y, caret: i, sessionId: n, providerId: a, enabled: p && lt && !!q }), Sr = !!q && !q.running && q.messages.length > 0, kn = Bw(h, n, w, Sr), Er = D.useCallback((it) => new Promise((_t, vt) => {
    if (!kn || !h) {
      vt(new Error("No turn to compare."));
      return;
    }
    const Gt = Qt(), Sn = Xt.onMessage((Zt) => {
      !("requestId" in Zt) || Zt.requestId !== Gt || (Sn(), Zt.type === "git.diff.result" ? _t(Zt.files) : vt(new Error("This change could not be loaded.")));
    });
    Xt.send(fh({ type: "git.diff", requestId: Gt, workspaceId: h, target: { kind: "compare", base: kn.beforeRef, ...kn.afterRef ? { head: kn.afterRef } : {} }, path: it }, w));
  }), [kn, h, w]), Nr = D.useRef(null), zr = Uw({ sessionId: n, providerId: a, available: !!q?.canLoadOlder, list: s ?? Nr, revision: q?.revision }), cs = qw(n, a, c, q?.revision, !!q?.transcript);
  async function El(it) {
    if (it.length) {
      if (w !== "local") {
        qt("Attachments work for sessions on this computer only.");
        return;
      }
      qt(null), C((_t) => _t + it.length);
      for (const _t of it)
        try {
          const vt = await o4(n, _t);
          _n(G.current, [...S.current, { ...vt, file: _t }]);
        } catch (vt) {
          qt(vt.message);
        } finally {
          C((vt) => vt - 1);
        }
    }
  }
  async function us() {
    if (!(!ga.current || ft)) {
      St(!0), qt(null);
      try {
        await ga.current.takeControl();
      } catch (it) {
        qt(it.message);
      } finally {
        St(!1);
      }
    }
  }
  async function Tr(it = !1) {
    const _t = ze();
    if (_t === void 0 || ft || T?.phase === "sending" || !p || z || !G.current.trim() && !S.current.length) return;
    qt(null), dn(null);
    const vt = await Tw(v, {
      sessionId: n,
      providerId: a,
      generation: _t,
      baseline: (Gt) => Km(je.current, Gt),
      ...je.current?.running ? { delivery: sw(b, it) } : {},
      ...Q.current ? { replaces: Q.current } : {}
    });
    (vt.kind === "sent" || vt.kind === "command" || vt.kind === "unconfirmed") && (Q.current = null), vt.kind === "command" && dn(vt.command);
  }
  async function ds(it) {
    const _t = ze();
    if (_t === void 0 || !p) return { ok: !1, reason: "Take control of this chat first" };
    try {
      const vt = await Ln({ type: "agent.ui.prompt", requestId: Qt(), sessionId: n, providerId: a, generation: _t, operationId: Qt(), text: it });
      return vt.type === "agent.ui.result" && vt.accepted ? { ok: !0 } : { ok: !1, reason: "The CLI did not accept the message" };
    } catch (vt) {
      return { ok: !1, reason: vt.message };
    }
  }
  async function Nl(it) {
    const _t = je.current?.request, vt = ze();
    if (!(!_t || vt === void 0 || on || !p)) {
      cn(!0), qt(null);
      try {
        await Jm(Ln({ type: "agent.ui.answer", requestId: Qt(), sessionId: n, providerId: a, generation: vt, promptId: _t.id, key: it }), "The CLI did not accept this answer."), Aw(v, { id: `${_t.id}:${Date.now()}`, title: _t.title, label: _t.options.find((Gt) => Gt.key === it)?.label ?? it });
      } catch (Gt) {
        qt(Gt.message);
      } finally {
        cn(!1);
      }
    }
  }
  async function Ua(it, _t) {
    const vt = ze();
    if (!(vt === void 0 || Ee || !p)) {
      Ne(!0), qt(null);
      try {
        const Gt = await Ln({ type: "agent.ui.option", requestId: Qt(), sessionId: n, providerId: a, generation: vt, option: it, value: _t });
        if (Gt.type !== "agent.ui.option.result") throw new Error("The CLI did not answer.");
        Gt.outcome === "unconfirmed" && qt("Sent, but the CLI did not show the change. Check it in CLI view.");
      } catch (Gt) {
        qt(Gt.message);
      } finally {
        Ne(!1);
      }
    }
  }
  async function Cr() {
    const it = ze();
    if (!(it === void 0 || Wt || !p)) {
      bt(!0), qt(null);
      try {
        await Jm(Ln({ type: "agent.ui.cancel", requestId: Qt(), sessionId: n, providerId: a, generation: it }), "The CLI did not accept this action.");
      } catch (_t) {
        qt(_t.message);
      } finally {
        bt(!1);
      }
    }
  }
  const ba = { outcome: "refused", reason: "Take control of this chat first" };
  return {
    connected: p,
    controlling: lt,
    exited: Pt,
    snapshot: q,
    error: Ie,
    setError: qt,
    inputElsewhere: !!F?.inputOwner && !lt,
    canTakeControl: !!F && p && !ft && !Pt,
    takingControl: ft,
    reconnect: () => xn((it) => it + 1),
    hostId: w,
    workspaceId: h,
    folder: x ? { path: x, name: N } : null,
    fileLinks: H,
    whileWorking: b,
    draft: { text: y, images: k },
    outbox: T,
    receipts: g.receipts,
    uploading: z > 0,
    edit: _n,
    send: Tr,
    attach: El,
    restoreUnconfirmed: () => Cw(v) ? (qt(null), !0) : !1,
    dismissOutbox: (it) => lc(v, it),
    ranCommand: Sl,
    dismissRanCommand: () => dn(null),
    takeControl: us,
    answer: Nl,
    answering: on,
    stop: Cr,
    stopping: Wt,
    options: B ? { changing: Ee, change: Ua } : void 0,
    menu: { ...Gn, slashCommands: uh("/", 1, a) !== null },
    family: {
      rows: X,
      refresh: W,
      act: R ? (it, _t, vt, Gt) => {
        const Sn = ze();
        return Sn === void 0 ? Promise.resolve(ba) : Iw({ sessionId: n, childSessionId: it, action: _t, generation: Sn, ...vt ? { text: vt } : {} }, Gt);
      } : void 0
    },
    suggestions: {
      cards: j,
      sendHere: ds,
      act: (it, _t) => {
        const vt = ze();
        return vt === void 0 ? Promise.resolve(ba) : r4({ sessionId: n, cardId: it, generation: vt, ..._t });
      }
    },
    // Deliver and discard go under this chat's input lease, like typing in it; the mode needs none.
    inbound: { state: V, act: (it) => Kw({ sessionId: n, ...it, generation: ze() }) },
    lastTurn: kn,
    loadTurnDiff: Er,
    older: zr,
    findHits: cs,
    openSession: (it) => Ut.getState().switchSession(it)
  };
}
const d4 = 1500;
function f4({ text: n, className: a, label: r = "Copy message", testId: i = "copy-message" }) {
  const [s, c] = D.useState(!1), f = D.useRef(void 0);
  ht(() => () => window.clearTimeout(f.current), []);
  const d = s ? "Copied" : r;
  return /* @__PURE__ */ L.jsx(
    "button",
    {
      type: "button",
      "data-testid": i,
      "aria-label": d,
      title: d,
      onClick: () => {
        navigator.clipboard?.writeText(n).then(() => {
          c(!0), window.clearTimeout(f.current), f.current = window.setTimeout(() => c(!1), d4);
        }, () => {
        });
      },
      className: Ot("flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-ui bg-transparent text-subtext-0 [border:0] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg", s && "text-green", a),
      children: s ? /* @__PURE__ */ L.jsx(uy, {}) : /* @__PURE__ */ L.jsx(cy, {})
    }
  );
}
const gh = "flex w-full cursor-pointer flex-col items-start gap-[0.1rem] px-[0.75rem] py-[0.35rem] text-left [border:none] [transition:background_0.1s_ease] hover:bg-surface-0", m4 = `${gh} bg-surface-0`, p4 = `${gh} bg-transparent`, bh = "text-[0.82rem] [font-family:var(--font-mono)]", h4 = `${bh} text-accent`, g4 = `${bh} text-fg`, b4 = "text-[0.72rem] text-subtext-0";
function v4({ items: n, active: a, label: r, optionId: i, onPick: s, onHover: c }) {
  const f = D.useRef(null);
  return ht(() => {
    f.current?.scrollIntoView({ block: "nearest" });
  }, [a]), /* @__PURE__ */ L.jsx("div", { role: "listbox", "aria-label": r, "data-testid": "native-cli-menu", className: Ot("absolute inset-x-2 bottom-full z-10 mb-1 max-h-56 overflow-y-auto", _r), children: n.map((d, p) => /* @__PURE__ */ L.jsxs(
    "button",
    {
      id: i(p),
      ref: p === a ? f : void 0,
      type: "button",
      role: "option",
      "aria-selected": p === a,
      className: p === a ? m4 : p4,
      onMouseDown: (b) => {
        b.preventDefault(), s(p);
      },
      onMouseEnter: () => c(p),
      children: [
        /* @__PURE__ */ L.jsx("span", { className: p === a ? h4 : g4, children: d.label }),
        d.detail && /* @__PURE__ */ L.jsx("span", { className: b4, children: d.detail })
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
const y4 = "1.3.0", vh = (n) => dt().subscribe?.(n) ?? (() => {
}), x4 = Fy;
function w4() {
  return typeof globalThis.crypto?.randomUUID == "function" ? globalThis.crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (n) => {
    const a = Math.floor(Math.random() * 16);
    return (n === "x" ? a : a & 3 | 8).toString(16);
  });
}
const yh = globalThis.perch?.isMac !== !1, Cc = (n) => I1(n, dt().isMac !== !1), _4 = (n) => ty(n), k4 = ({ className: n, ...a } = {}) => Ot(ny(a), n), be = ly, xh = (n) => wc(n), Yi = ry, S4 = wr, E4 = $p, N4 = (n) => _c[n].color, z4 = (n, a) => dt().shortcutFor?.(n, a) ?? null, wh = (n) => dt().shortcutLabel?.(n) ?? null, T4 = (n, a) => {
  const r = wh(a);
  return r ? `${n} (${r})` : n;
};
function C4(n) {
  const a = $c(), r = a?.quickchat?.path;
  return r?.startsWith("/") && (n === void 0 || n === a.hostId) ? r : void 0;
}
const kr = (n, a) => dt().command(n, a ?? {}) !== !1, M4 = (n, a, r) => dt().startSession?.(n, a, r), A4 = globalThis.perch?.pickFolder ? (n) => dt().pickFolder(n) : null;
function Lt(n) {
  const a = D.useRef(n);
  return a.current = n, D.useSyncExternalStore(vh, () => a.current(dt()));
}
const $c = (n = {}) => Lt((a) => a.navigation({ showTerminals: !!n.showTerminals, sortByAttention: !!n.sortByAttention })), j4 = () => Lt((n) => n.hosts()), O4 = () => Lt((n) => n.sessionFolders());
function R4() {
  const n = Lt((a) => a.addProject?.() ?? D4);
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
const D4 = Object.freeze({ status: "idle" }), _h = "perch.lastAgentChoice", B4 = Object.freeze({ connected: !1, discovery: !1, state: "ready", choices: [] }), H4 = () => {
  const n = dt().storage?.getItem(_h);
  return n === "claude" || n === "codex" ? n : "claude";
}, U4 = Object.freeze({ items: [] });
function q4() {
  const n = Lt((a) => a.notifications?.() ?? U4);
  return D.useMemo(() => ({
    items: n.items ?? [],
    open: (a) => dt().command("notification.open", { id: a }),
    dismiss: (a) => dt().command("notification.dismiss", { id: a })
  }), [n]);
}
function L4(n) {
  const a = Lt((s) => s.agentChoices?.(n) ?? B4), [r, i] = D.useState(H4);
  return D.useMemo(() => ({
    connected: !!a.connected,
    discovery: !!a.discovery,
    choices: a.choices ?? [],
    lastChoice: r,
    state: a.state ?? "ready",
    error: a.state === "error" ? a.error : void 0,
    rememberChoice: (s) => {
      s !== "claude" && s !== "codex" || (dt().storage?.setItem(_h, s), i(s));
    },
    manage: () => dt().command("agents.manage", {})
  }), [a, r]);
}
function G4(n) {
  ht(() => dt().onRequest?.("add-project", n) ?? void 0, [n]);
}
function Y4(n) {
  const a = n.map((r) => ({ id: r.id, parentSessionId: r.parentId, session: r }));
  return Wy(a).map((r) => ({ session: r.session, nested: kc(r, a) }));
}
function V4({ id: n, plain: a, className: r }) {
  const i = Lt((b) => b.session(n));
  if (!i) return null;
  const s = i.state ?? $y(i), c = _c[s]?.color ?? _c.unknown.color, f = i.provider, d = f === "claude" || f === "claude-agent-teams" || f === "omp", p = a ? Ot("agent-mark", "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full leading-none", r) : Ot("agent-status-dot", `agent-status-dot--${s}`, "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] bg-panel-bg leading-none", r);
  return D.createElement(
    "span",
    { className: p, style: a ? void 0 : { borderColor: c }, "data-provider": f ?? "unknown", title: a ? f ?? "Agent" : `${f ?? "Agent"} · ${s}`, "aria-hidden": "true" },
    D.createElement("span", { className: Ot("inline-flex text-fg", d && "rounded-full bg-[#161616]") }, D.createElement(kh, { provider: f, size: 14 }))
  );
}
function kh({ provider: n, size: a = 14 }) {
  const r = dt().agentIcon?.(n, a) ?? null, i = r?.markup ?? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="currentColor"/></svg>';
  return D.createElement("svg", { width: a, height: a, "aria-hidden": "true", "data-agent-icon": n ?? "unknown", "data-perch-markup": i, ...r && r.tint === !1 ? { "data-perch-image": "true" } : {} });
}
const K4 = ({ children: n }) => D.createElement(D.Fragment, null, n);
function Q4(n, a) {
  const r = D.useRef(a);
  return r.current = a, ht(() => {
    const i = dt();
    if (!i.openOverlay) throw new Error(`@perch/sdk: the host draws no overlays (perch.openOverlay), so ${n} cannot open`);
    const s = {};
    for (const [f, d] of Object.entries(r.current))
      s[f] = typeof d == "function" ? (...p) => r.current[f]?.(...p) : d;
    const c = i.openOverlay(n, s);
    return () => i.closeOverlay?.(c);
  }, [n]), null;
}
const ma = (n) => function(r) {
  return Q4(n, r);
}, X4 = ma("session-menu"), Z4 = ma("new-session-menu"), J4 = ma("confirm");
let Sh = null;
const $4 = (n) => {
  Sh = n;
};
function W4(n) {
  return D.createElement(Sh ?? J4, n);
}
function Mc({ className: n = Kc, ...a }) {
  return D.createElement(Cy, { ...a, className: n });
}
let Ac = null;
const F4 = (n) => {
  Ac = n;
}, I4 = ma("folder-browser");
function P4(n) {
  return Ac ? D.createElement(Ac, { ...n, browse: (a) => dt().browse(n.hostId, a) }) : D.createElement(I4, n);
}
const t2 = ma("instructions"), e2 = ma("memory"), Eh = fy, n2 = Sy;
let Wc = null;
const a2 = (n) => {
  Wc = n;
};
function l2(n) {
  if (Wc) return D.createElement(i2, n);
  const { hostId: a, path: r, className: i } = n, s = D.useRef(null);
  return D.createElement(
    "button",
    {
      type: "button",
      ref: s,
      className: Ot("worktree-menu__btn", $p, i),
      "data-testid": `worktree-menu-${a}-${r}`,
      title: "New workspace (a git worktree)",
      "aria-label": "New workspace",
      "aria-expanded": !1,
      onClick: () => dt().openOverlay?.("worktree", { hostId: a, cwd: r, anchor: s.current?.getBoundingClientRect() })
    },
    D.createElement(Wp, null)
  );
}
const jc = "Perch did not answer.";
function ir(n) {
  return n ? n.type === "worktree.error" ? { error: n.message, dirty: !!n.dirty } : n.error ? { error: String(n.error) } : {} : { error: jc };
}
function r2(n, a, r = dt()) {
  const i = (s) => {
    for (const c of s ?? []) {
      if (c.path === a) return c;
      const f = i(c.children);
      if (f) return f;
    }
    return null;
  };
  for (const s of r.navigation({})?.projects ?? []) {
    if (s.hostId !== n) continue;
    const c = i(s.workspaces) ?? i(s.hidden);
    if (c) return c;
  }
  return null;
}
const $m = 5 * 6e4;
function Nh(n, a, r, i = dt()) {
  const s = Date.now() + $m;
  let c = !1, f = () => {
  };
  const d = () => {
    c = !0, f(), clearTimeout(b);
  }, p = () => {
    if (!c) {
      if (Date.now() >= s) return d();
      r2(n, a, i) && (d(), i.startSession?.(n, a, r));
    }
  }, b = setTimeout(d, $m);
  f = i.subscribe?.(p) ?? (() => {
  }), p();
}
function i2({ hostId: n, path: a, className: r, worktrees: i, request: s, parentChoices: c, emptyAgent: f, ...d }) {
  const [p, b] = D.useState(i), v = (B) => !!dt().coreCan?.(B, n), g = $c(), y = `${n}:${a}`, k = D.useMemo(() => {
    if (Array.isArray(c)) return c;
    if (!v("workspace.nest")) return [];
    const B = g?.projects?.find((R) => R.hostId === n && R.repoPath === a), X = [], W = (R, j) => {
      for (const V of R ?? [])
        j && X.push({ id: V.id, name: V.name, path: V.path }), W(V.children, !0);
    };
    return W(B?.workspaces, !1), X;
  }, [c, g, n, a]), T = n === "local" && v("worktree.job"), z = d.setupSupported ?? (n === "local" && v("project.setup.v1") && !!g?.projects?.some((B) => B.hostId === n && B.repoPath === a)), C = Lt((B) => B.worktreeSetup?.(n, a) ?? null), G = d.setup !== void 0 ? d.setup : C, S = d.deleteSupported ?? v("worktree.delete"), Q = d.startFromSupported ?? v("worktree.startFrom"), Y = Lt((B) => B.emptyWorkspaceAgent?.() ?? void 0), J = f ?? Y ?? void 0, I = Lt((B) => B.worktreeMenuRequest?.() ?? null), w = I?.projectKey === y ? I.nonce : null, h = D.useMemo(() => s ?? (w == null ? null : I), [s, w]), [x, N] = D.useState(h);
  ht(() => {
    h && N(h);
  }, [h]);
  const E = D.useRef({});
  E.current = { background: T, deleteSupported: S, setupSupported: z, projectId: g?.projects?.find((B) => B.hostId === n && B.repoPath === a)?.id };
  const M = D.useMemo(() => {
    const B = (X, W) => dt().ask(X, { hostId: n, repoPath: a, ...W });
    return {
      list: async () => {
        const X = await B("worktree.list", {});
        return X?.type === "worktree.list.result" && b({ worktrees: X.worktrees ?? [], defaultRoot: X.defaultRoot ?? "", baseRef: X.baseRef, refs: X.refs ?? [] }), ir(X);
      },
      create: async ({ branch: X, newBranch: W, path: R, extra: j, agent: V, runSetup: H, setupFolder: q }) => {
        const { background: A, setupSupported: F } = E.current, tt = {
          branch: X,
          newBranch: !!W,
          path: R ?? null,
          name: j?.name ?? null,
          startFrom: j?.startFrom ?? null,
          parentWorkspaceId: j?.parentWorkspaceId ?? null,
          ...F && H ? { runSetup: H, setupFolder: q ?? null } : {}
        }, lt = await B(A ? "worktree.job.start" : "worktree.create", tt), rt = A ? "worktree.job.started" : "worktree.done";
        if (lt?.type !== rt) return { error: ir(lt).error ?? jc };
        const ft = A ? lt.job?.path : lt.path;
        return V && ft && Nh(n, ft, V), { background: A, setup: A ? void 0 : lt.setup ?? void 0 };
      },
      // Sets (null clears) the project's setup command; runs nothing.
      saveSetup: async (X, W) => {
        const { projectId: R } = E.current;
        if (!R) return { error: "This folder is not a Project here." };
        try {
          const j = await dt().ask("project.setup", { projectId: R, command: X ?? null, forAgents: !!W });
          return j?.type === "project.updated" ? {} : { error: ir(j).error ?? jc };
        } catch (j) {
          return { error: String(j?.message ?? j) };
        }
      },
      openSession: (X) => kr("session.open", { id: X }),
      remove: async (X, W) => {
        const R = await B("worktree.remove", { path: X, force: !!W, deleteBranch: E.current.deleteSupported });
        return { ...ir(R), preservedBranch: R?.type === "worktree.done" ? R.preservedBranch ?? void 0 : void 0 };
      },
      deleteBranch: async (X, W) => ir(await B("worktree.branch.delete", { branch: X, expectedHead: W })),
      open: (X) => dt().startSession?.(n, X, "terminal"),
      // The window forgets the request; the screen keeps it until a newer one, as clearing it would re-run (and so
      // cancel) the screen's effect that a measurement put off until the next frame (`measured`).
      takeRequest: () => dt().takeWorktreeRequest?.()
    };
  }, [n, a]);
  return D.createElement(Wc, {
    hostId: n,
    cwd: a,
    projectKey: y,
    className: r,
    worktrees: p,
    background: T,
    startFromSupported: Q,
    deleteSupported: S,
    parentChoices: k,
    emptyAgent: J,
    request: x,
    actions: M,
    setupSupported: z,
    setup: G
  });
}
const s2 = (n, a) => {
  if (!dt().followPointer?.(n)) return;
  const r = a.items();
  for (const i of r) i.getBoundingClientRect();
  r[0]?.parentElement?.getBoundingClientRect(), J1(n, a);
}, o2 = () => Lt((n) => n.workspaceTabs());
function c2({ visual: n, full: a }) {
  const r = a ? `${n.id}#full` : n.id;
  return ht(() => () => dt().engines?.release("chat-visual", r), [r]), D.createElement("div", { "data-perch-engine": "chat-visual", "data-perch-key": r, role: "img", "aria-label": n.title, "data-testid": "chat-visual-image", className: "size-full" });
}
let u2 = 0;
function d2({ text: n }) {
  const a = dt().markdown, r = D.useMemo(() => `chat-markdown-${++u2}`, []);
  _l(() => {
    a?.show(r, n ?? "");
  }, [r, n]), ht(() => () => a?.release(r), [r]);
  const { top: i, bottom: s } = Ny(n);
  return D.createElement("div", { className: "message__markdown min-w-0", "data-testid": "chat-markdown", "data-perch-engine": "chat-markdown", "data-perch-key": r, style: i || s ? { marginTop: `${i}em`, marginBottom: `${s}em` } : void 0 });
}
let f2 = 0;
function m2({ path: n, content: a }) {
  const { source: r, truncated: i } = Ey(a ?? ""), s = dt().markdown, c = D.useMemo(() => `markdown-${++f2}`, []);
  return _l(() => {
    s?.show(c, r);
  }, [c, r]), ht(() => () => s?.release(c), [c]), D.createElement(
    "div",
    { className: "min-h-0 min-w-0 flex-1 overflow-auto px-4 py-3 text-[0.8rem]", style: { display: "flex", flexDirection: "column" }, tabIndex: 0, role: "region", "aria-label": `Rendered preview of ${n}`, "data-testid": "workspace-markdown-preview" },
    i && D.createElement(
      "p",
      { role: "status", className: "mt-0 text-[0.7rem] text-yellow", "data-testid": "workspace-markdown-truncated" },
      `This document is large: only the first ${Ui.toLocaleString()} characters are rendered. Switch to Source to see all of it.`
    ),
    D.createElement(
      "div",
      { className: "message__markdown file-markdown", style: { display: "flex", flexDirection: "column", flex: "1 1 0%", minHeight: 0 } },
      D.createElement("div", { "data-perch-engine": "markdown", "data-perch-key": c, className: "min-h-0 min-w-0 flex-1" })
    )
  );
}
const p2 = ma("file-menu"), h2 = /* @__PURE__ */ new Map(), g2 = ["requestTree", "searchFiles", "openFile", "reloadFile", "requestPreview", "updateDraft", "saveFile", "overwriteFile", "setWrap"];
function b2(n, a = {}) {
  const r = Lt((y) => y.workspaceFiles(n)), i = !!a.git, s = r.git?.entries, c = D.useMemo(() => i && s?.length ? hx(s) : h2, [s, i]), f = r.trees?.[""]?.state === "ready", { isGit: d, ready: p } = r.git ?? {};
  ht(() => {
    i && d && p && f && dt().gitReview?.(n)?.statusState !== "loading" && dt().gitDo("refreshStatus", n).catch(() => {
    });
  }, [i, d, p, f, n]);
  const b = D.useMemo(() => Object.fromEntries(g2.map((y) => [y, (...k) => (dt().filesDo(y, n, ...k), null)])), [n]), v = Lt((y) => !!y.contextBridgeAvailable?.(n)), g = D.useMemo(() => v ? (y) => {
    if (y.kind !== "editor") return dt().askAgent(n, y);
    const k = dt().workspaceFiles(n)?.documents?.[y.path];
    return dt().askAgent(n, { ...y, dirty: k?.content !== k?.savedContent });
  } : void 0, [v, n]);
  return D.useMemo(() => ({
    workspace: r.workspace,
    connected: r.connected,
    trees: r.trees,
    documents: r.documents,
    previews: r.previews,
    search: r.search ?? void 0,
    wrap: r.wrap,
    git: { ...r.git, decorations: c },
    actions: b,
    askAgent: g
  }), [r, c, b, g]);
}
const v2 = () => Lt((n) => n.statusLine()), y2 = () => Lt((n) => n.zoom()), x2 = () => Lt((n) => n.paneLook()), w2 = () => Lt((n) => n.keybindings?.() ?? []), _2 = Object.freeze({ usage: Object.freeze([]), updatedAt: 0, spend: null, redeemResult: null });
function k2(n) {
  const a = !!n?.keepFresh, r = Lt((s) => s.statusLine?.().connected ?? !1), i = Lt((s) => s.planUsage?.() ?? _2);
  return ht(() => {
    if (!a || !r) return;
    let s;
    const c = () => {
      dt().command("usage.get"), s = setTimeout(c, 18e4);
    };
    return c(), () => clearTimeout(s);
  }, [a, r]), i;
}
const S2 = () => dt().command("usage.get", { force: !0 }), E2 = (n) => dt().command("usage.redeemReset", { accountId: n }), N2 = () => kr("app.zoom_reset"), z2 = {
  focused: "bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] hover:bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] text-fg font-semibold",
  visible: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg",
  hidden: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg"
}, T2 = (n, a, r) => dt().beginTabDrag?.(n, a, r);
function C2(n) {
  ht(() => dt().onRequest?.("new-tab", n) ?? void 0, [n]);
}
const M2 = (n) => kr("browser.open", { workspaceId: n }), A2 = (n, a) => kr("file.open", { workspaceId: n, path: a }), j2 = () => null, O2 = () => null, R2 = ma("new-file"), D2 = [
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
], B2 = /* @__PURE__ */ new Set(["discardPreview", "commitPreview", "previewBatch", "sendBatch"]);
function H2(n) {
  const a = {};
  for (const r of D2)
    a[r] = (...i) => {
      const s = dt().gitDo(r, n, ...i);
      return B2.has(r) ? s.then((c) => c ?? null, () => null) : (s.catch?.((c) => console.error(`perch: ${r}: ${c?.message ?? c}`)), null);
    };
  return a;
}
function U2(n) {
  const a = Lt((i) => i.gitReview(n)), r = D.useMemo(() => H2(n), [n]);
  return D.useMemo(() => ({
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
function zh(n) {
  const { workspaceId: a } = n, r = `diff:${a}:${D.useId()}`, i = dt(), s = D.useRef(null);
  s.current !== r && (i.diff.open(r, { workspaceId: a }), s.current = r), i.diff.setProps(r, {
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
    canOpen: !!n.onOpenFile,
    canExpand: !!n.onShowAllLines,
    composer: n.selection && n.onSubmitComment ? { body: n.commentBody ?? "", target: n.commentTarget ?? null, canAsk: !!n.onAskLines } : null
  });
  const c = Lt((p) => p.gitReview(a)).comments ?? [], f = D.useSyncExternalStore(vh, () => i.diff.seq(r)), d = D.useRef(n);
  return d.current = n, ht(() => {
    const p = d.current, b = (v) => c.find((g) => g.id === v);
    for (const v of i.diff.events(r))
      switch (v.type) {
        case "selectLine":
          p.onSelectLine?.(v.path, v.side, v.line, v.extend);
          break;
        case "addComment":
          p.onAddComment?.(v.path, v.side, v.line);
          break;
        case "askAgent":
          p.onAskAgent?.(v.path);
          break;
        case "toggleCollapsed":
          p.onToggleCollapsed?.(v.path);
          break;
        case "toggleViewed":
          p.onToggleViewed?.(v.path);
          break;
        case "openFile":
          p.onOpenFile?.(v.path);
          break;
        case "showAllLines":
          p.onShowAllLines?.();
          break;
        case "topFile":
          p.onTopFile?.(v.path);
          break;
        case "editComment": {
          const g = b(v.commentId);
          g && p.onEditComment?.(g);
          break;
        }
        case "editBody":
          p.onEditBody?.(v.text);
          break;
        case "saveEdit": {
          const g = b(v.commentId);
          g && p.onSaveEdit?.(g);
          break;
        }
        case "cancelEdit":
          p.onCancelEdit?.();
          break;
        case "commentBody":
          p.onCommentBody?.(v.text);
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
          const g = b(v.commentId);
          g && p.onResolve?.(g);
          break;
        }
        case "delete": {
          const g = b(v.commentId);
          g && p.onDelete?.(g);
          break;
        }
      }
  }, [f, r]), D.createElement("div", { "data-perch-engine": "diff", "data-perch-key": r, "data-testid": "git-diff", className: n.className ?? "min-h-0 flex-1" });
}
zh.splitLayout = !0;
function q2(n) {
  return D.createElement(ux, { ...n, perch: dt() });
}
function L2(n, a) {
  const r = n.selection(a);
  if (r) return r;
  const i = n.value(a), s = i.split(`
`).length - (i.endsWith(`
`) && i.length ? 1 : 0);
  return { text: i, startLine: 1, endLine: Math.max(1, s) };
}
function G2({ onGo: n, onClose: a }) {
  const [r, i] = D.useState(""), s = (c) => {
    c?.preventDefault?.();
    const [f, d] = r.split(":").map((p) => Number.parseInt(p, 10));
    Number.isFinite(f) ? n(f, Number.isFinite(d) ? d : 1) : a();
  };
  return D.createElement(
    "div",
    { className: "flex shrink-0 items-center gap-2 border-b border-border px-3 py-1 text-[0.75rem] text-subtext-0", "data-testid": "editor-goto" },
    D.createElement("label", { htmlFor: "perch-editor-goto" }, "Go to line"),
    D.createElement("input", {
      id: "perch-editor-goto",
      "data-testid": "editor-goto-line",
      autoFocus: !0,
      value: r,
      className: "min-w-0 flex-1 rounded border border-border bg-transparent px-1 text-text",
      onChange: (c) => i(c.target.value),
      onKeyDown: (c) => {
        c.key === "Escape" ? (c.preventDefault(), a()) : c.key === "Enter" && s(c);
      }
    }),
    D.createElement("button", { type: "button", className: wr, onClick: s }, "OK")
  );
}
function Y2({ value: n, onChange: a, onSave: r, onCaret: i, readOnly: s, wrap: c, label: f, path: d, docKey: p, onAskAgent: b, ref: v }) {
  const g = dt().editor, y = D.useRef(null);
  y.current = { onChange: a, onSave: r, onCaret: i, onAskAgent: b };
  const [k, , T] = String(p).split("\0"), z = !!g && T !== void 0 && /^\d+$/.test(T), C = Lt((x) => z ? x.workspaceFiles(k)?.carets?.[p] ?? null : null);
  ht(() => {
    C && y.current.onCaret?.({ line: C.line, col: C.col });
  }, [C?.line, C?.col]);
  const G = D.useRef(n), [S, Q] = D.useState(null), [Y, J] = D.useState(!1), I = () => {
    if (!g || !y.current.onAskAgent) return;
    const { text: x, startLine: N, endLine: E } = L2(g, p);
    y.current.onAskAgent(x, N, E);
  };
  if (D.useImperativeHandle(v, () => ({
    openGoto: () => J(!0),
    focus: () => g?.focus(p),
    askAgent: I
  }), [p]), _l(() => {
    if (!g) return;
    g.open(p, { path: d, value: n, readonly: !!s, wrap: !!c, label: f }), G.current = n;
    const x = g.watch(p, (N) => {
      for (const E of N)
        if (E.type === "change") {
          const M = g.value(p);
          G.current = M, y.current.onChange?.(M);
        } else E.type === "caret" ? y.current.onCaret?.({ line: E.line, col: E.col }) : E.type === "save" ? y.current.onSave?.() : E.type === "goto" ? J(!0) : E.type === "contextmenu" && Q({ x: E.x, y: E.y });
    });
    return () => {
      x(), g.park(p);
    };
  }, [p]), ht(() => {
    !g || z || n === G.current || (G.current = n, g.setValue(p, n, { external: !0 }));
  }, [p, n]), ht(() => {
    g?.setReadonly(p, !!s);
  }, [p, s]), ht(() => {
    g?.setWrap(p, !!c);
  }, [p, c]), !g)
    return D.createElement("textarea", { className: "h-full min-h-0 w-full flex-1 bg-transparent font-mono text-text", "aria-label": f, value: n, readOnly: s, onChange: (x) => a?.(x.target.value) });
  const w = (x) => () => {
    Q(null), x(), g.focus(p);
  }, h = S ? !!g.selection(p) : !1;
  return D.createElement(
    "div",
    { className: "relative flex h-full min-h-0 min-w-0 flex-1 flex-col", "aria-label": f },
    Y && D.createElement(G2, {
      onGo: (x, N) => {
        J(!1), g.goTo(p, x, N), g.focus(p);
      },
      onClose: () => {
        J(!1), g.focus(p);
      }
    }),
    D.createElement("div", { "data-perch-engine": "editor", "data-perch-key": p, className: "min-h-0 min-w-0 flex-1" }),
    S && D.createElement(Ay, {
      x: S.x,
      y: S.y,
      readOnly: !!s,
      canUndo: g.canUndo(p),
      canRedo: g.canRedo(p),
      hasSelection: h,
      onClose: () => Q(null),
      actions: {
        undo: w(() => g.undo(p)),
        redo: w(() => g.redo(p)),
        cut: w(() => g.cut(p)),
        copy: w(() => g.copy(p)),
        paste: w(() => g.paste(p)),
        selectAll: w(() => g.selectAll(p)),
        find: w(() => g.openSearch(p, !1)),
        replace: w(() => g.openSearch(p, !0)),
        gotoLine: () => {
          Q(null), J(!0);
        },
        ...b ? { askAgent: () => {
          Q(null), I();
        } } : {}
      }
    })
  );
}
const V2 = Object.freeze({ pages: [], shownId: null, tabCount: 0 });
function K2(n) {
  const a = Lt((r) => r.browserPages?.(n) ?? V2);
  return D.useMemo(() => {
    const r = (i, s) => dt().command(i, { workspaceId: n, ...s });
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
function Q2({ pageId: n, active: a }) {
  const r = `drawer
${n}`;
  return ht(() => {
    a && dt().command("browser.focus", { key: r });
  }, [a, r]), D.createElement("div", {
    "data-perch-engine": "browser",
    "data-perch-key": r,
    "data-testid": "browser-page",
    style: { display: "flex", flex: "1 1 0%", minHeight: 0, minWidth: 0 }
  });
}
const m_ = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  AgentIcon: kh,
  BrowserPage: Q2,
  ChatVisual: c2,
  Chevron: Zc,
  CloseIcon: oy,
  CodeEditor: Y2,
  ConfirmDialog: W4,
  CopyButton: f4,
  DecisionsDialog: n2,
  Dialog: Eh,
  DiffView: zh,
  EllipsisIcon: iy,
  FileAsset: q2,
  FileEntryMenu: p2,
  FileIcon: mx,
  FolderBrowser: P4,
  GearIcon: sy,
  GitMarker: gx,
  HostStateDot: dy,
  InstructionsDialog: t2,
  Markdown: d2,
  MarkdownPreview: m2,
  MemoryDialog: e2,
  ModeSwitch: _x,
  NewFilePrompt: R2,
  NewSessionMenu: Z4,
  PageIcon: Iy,
  PlusIcon: Wp,
  QrCode: Ax,
  Select: Mc,
  SessionDot: V4,
  SessionMenu: X4,
  SettingRow: Dx,
  SettingsGroup: jx,
  SettingsQuery: br,
  SlashPopover: v4,
  Slot: K4,
  Submenu: Jy,
  Switch: Bx,
  TabDragLayer: O2,
  TabMenu: j2,
  WorktreeMenu: l2,
  agentStateColor: N4,
  anchoredPopoverStyle: x4,
  assetKind: th,
  beginReorderDrag: s2,
  beginTabDrag: T2,
  bindHost: zy,
  buttonClass: be,
  cn: Ot,
  drawConfirmationsInPlace: $4,
  drawFolderBrowserInPlace: F4,
  drawWorktreeInPlace: a2,
  formatPath: Qx,
  ghostButton: S4,
  glassClass: Vx,
  iconButton: E4,
  isMac: yh,
  keyLabel: Cc,
  menuDividerClass: Yi,
  menuItemClass: xh,
  menuPanel: _r,
  nestSessions: Y4,
  newId: w4,
  openBrowserTab: M2,
  openFileTab: A2,
  pickFolder: A4,
  redeemUsageReset: E2,
  refreshUsage: S2,
  resetZoom: N2,
  rowActionClass: k4,
  runCommand: kr,
  segmentClass: _4,
  settingsClass: Ux,
  shortcutFor: z4,
  shortcutLabel: wh,
  startPaneWhenReady: Nh,
  startSession: M4,
  tabStateClass: z2,
  tapButtonClass: Kx,
  tip: T4,
  useAddProject: R4,
  useAddProjectRequest: G4,
  useAgentChoices: L4,
  useAttachmentPreview: s4,
  useBrowserPages: K2,
  useDismissOnOutsideClick: Pp,
  useGitReview: U2,
  useHome: C4,
  useHostSnapshot: Lt,
  useHosts: j4,
  useKeybindings: w2,
  useNativeChat: u4,
  useNavigation: $c,
  useNewTabRequest: C2,
  useNotifications: q4,
  usePaneLook: x2,
  usePlanUsage: k2,
  useResourceState: Yx,
  useSessionFolders: O4,
  useSettingsQuery: Hx,
  useStatusLine: v2,
  useWorkspaceFiles: b2,
  useWorkspaceTabs: o2,
  useZoom: y2,
  version: y4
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
//! hover-only button at rest) keeps its name as its id but is marked `unprobed`, as the page does not count it shown.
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
const Fc = {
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
  Fc[n] = (a, r) => a[n](r);
const p_ = Object.keys(Fc);
function ic(n, a) {
  for (const [r, i] of Object.entries(a)) {
    const s = Fc[r];
    if (!s) throw new Error(`the description key ${r} has no GPUI builder`);
    i != null && (n = s(n, i));
  }
  return n;
}
const Ra = (n) => ({ clientX: n?.position?.x ?? 0, clientY: n?.position?.y ?? 0, ...Th(n) }), Th = (n) => {
  const a = n?.modifiers ?? {};
  return { metaKey: !!a.platform, ctrlKey: !!a.control, shiftKey: !!a.shift, altKey: !!a.alt };
}, Oc = /* @__PURE__ */ new WeakSet(), Vi = /* @__PURE__ */ new WeakSet(), Ki = /* @__PURE__ */ new WeakSet();
function Wm(n, a, r) {
  const i = n.pressed, s = Ra(r);
  return i && i.x === s.clientX && i.y === s.clientY ? i.id : a;
}
function X2(n, a, r, i) {
  if (n.name) return n.name;
  if (!(a.size || n.hover || n.focus || n.active || n.track_hover && ns.has(n.group) || r || i)) return null;
  const s = n.meta?.attrs["data-testid"];
  return s ? `~${n.id}:${s}` : `~${n.id}`;
}
const Ch = (n) => (n.children ?? []).some((a) => a.kind === "text" ? String(a.text ?? "").trim() !== "" : Ch(a));
function Z2(n) {
  const a = n.meta?.attrs;
  return a && (a.title || (n.meta.tag === "button" && a["aria-label"] && !Ch(n) ? a["aria-label"] : "") || a["data-overflow-title"]) || "";
}
const Mh = (n, a = !1) => (n.children ?? []).some((r) => r.kind === "text" ? !a || /\s/.test(String(r.text ?? "").trim()) : r.kind === "div" && r.style?.flex_direction !== "row" && r.style?.whitespace !== "nowrap" && Mh(r, !0)), Ke = (n) => n.style?.display !== "hidden";
let ns = /* @__PURE__ */ new Set(), ml = null, Fm = null, Im = "nearest";
const h_ = 8;
let J2 = 0;
function $2(n, a, r) {
  const i = n.scrolls ?? (n.scroll ? [n.scroll] : []);
  if (!i.length) return null;
  const s = a.areas ??= /* @__PURE__ */ new Map();
  let c = s.get(r);
  if (!c) {
    const d = new Set([...s.values()].map((b) => b.scroll));
    let p = i.find((b) => !d.has(b));
    if (!p) {
      const [b, v] = [...s].reduce((g, y) => y[1].seen < g[1].seen ? y : g);
      s.delete(b), p = v.scroll, p.set_scroll_top?.(0);
    }
    c = { scroll: p, ids: [], seen: 0 }, s.set(r, c);
  }
  c.seen = ++J2;
  const f = a.document;
  return f.scrollArea || (f.itemBounds = (d) => {
    for (const p of s.values()) {
      const b = p.ids.indexOf(d);
      if (b >= 0) return p.scroll.item_bounds?.(b) ?? null;
    }
    return null;
  }, f.scrollArea = (d) => {
    const p = s.get(d)?.scroll.scroll_top?.();
    return p?.height ? p : null;
  }), c;
}
function Ah(n, a) {
  for (const r of n.children ?? []) {
    if (r.kind === "text") continue;
    if (r.id === a) return [r];
    const i = Ah(r, a);
    if (i.length) return [r, ...i];
  }
  return [];
}
let Rc = null;
const Pm = /* @__PURE__ */ new WeakMap();
function jh(n, a = /* @__PURE__ */ new Set()) {
  let r = Pm.get(n);
  if (!r) {
    r = /* @__PURE__ */ new Set();
    for (const { group: i, style: s } of n.group_hover ?? []) "display" in s && r.add(i);
    for (const i of n.children ?? []) if (i.kind !== "text") for (const s of jh(i)) r.add(s);
    Pm.set(n, r);
  }
  for (const i of r) a.add(i);
  return a;
}
let bn = null;
const W2 = (n, a, r, i, s, c, f) => `${+a}|${r}|${i.text_size}|${i.line_height}|${i.whitespace}|${i.text_ellipsis}|${+s}|${c ? `${c.group}|${c.color}` : ""}|${+Oc.has(n)}|${+Vi.has(n)}|${+Ki.has(n)}|${f.get(n)?.flex_basis ?? ""}`, F2 = 64, tp = /* @__PURE__ */ new WeakMap();
function Oh(n) {
  let a = tp.get(n);
  if (a === void 0) {
    a = 1;
    for (const r of n.children ?? []) r.kind !== "text" && (a += Oh(r));
    tp.set(n, a);
  }
  return a;
}
const ep = /* @__PURE__ */ new WeakMap();
function Rh(n) {
  let a = ep.get(n);
  return a === void 0 && (a = n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll" || (n.children ?? []).some((r) => r.kind !== "text" && Rh(r)), ep.set(n, a)), a;
}
function Dh(n, a, r, i) {
  let s = I2(a.get(n), r.get(n));
  if (n.kind === "text") return s;
  for (const c of n.children ?? []) Dh(c, a, r, i) || (s = !1);
  return s && i.add(n), s;
}
function I2(n, a) {
  if (n === a) return !0;
  if (!n || !a) return !1;
  const r = Object.keys(n);
  if (r.length !== Object.keys(a).length) return !1;
  for (const i of r) if (n[i] !== a[i]) return !1;
  return !0;
}
function Dc(n, a, r, i, s = !1, c = !1, f = null, d = {}, p = !1, b = /* @__PURE__ */ new Map(), v = null) {
  if (n.kind === "text") return b.get(n)?.text ?? n.text;
  const g = bn && !s && !Rh(n) && !ml?.has(n.id) && Oh(n) <= F2 ? W2(n, c, f, d, p, v, b) : null;
  if (g !== null && bn.clean.has(n)) {
    const k = bn.from.get(n), T = k?.key === g ? a.reuse(k.id, bn.generation) : null;
    if (T)
      return bn.next.set(n, { id: T.__id, key: g }), T;
  }
  const y = P2(n, a, r, i, s, c, f, d, p, b, v);
  return g !== null && bn.next.set(n, { id: y.__id, key: g }), y;
}
function P2(n, a, r, i, s, c, f, d, p, b, v) {
  const g = Oc.has(n);
  c ||= n.style.opacity === 0 || n.style.visibility === "invisible" || n.style.display === "hidden";
  const y = c && !!n.name;
  c && (n.name || n.range_name) && (n = { ...n, range_name: void 0, also: void 0 }), n.style.text_color !== void 0 && (v = null), f = n.style.text_color ?? f;
  const k = !!n.hover?.text_color && qh(n), T = n.group ?? (k ? `~g${n.id}` : null);
  k && (v = { group: T, color: n.hover.text_color }), d = { ...d };
  for (const j of ["text_size", "line_height", "whitespace", "text_ellipsis"]) n.style[j] !== void 0 && (d[j] = n.style[j]);
  const z = new Set(n.events ?? []), C = s ? { count: 0, hits: /* @__PURE__ */ new Set(), at: null } : !c && !n.pointer_none && n.style.position === "absolute" ? Rc : null, G = C ? C.count++ : -1;
  s && (Rc = C);
  let S;
  if (n.kind === "image" && !n.markup ? (S = a.image(n.src), n.object_fit && (S = S.object_fit(n.object_fit))) : S = a.div(), n.kind === "engine" && (S = S.child(i.engine ? i.engine(n.engine, n.key) : a.div())), n.markup && n.kind === "svg" && v && v.color !== f) {
    const { group: j, color: V } = v, H = () => a.div().absolute().top(0).left(0).size_full();
    S = S.child(H().group_hover(j, (q) => q.invisible()).child(i.icon(`~icon-${n.id}`, n.markup, f))).child(H().invisible().group_hover(j, (q) => q.visible()).child(i.icon(`~icon-${n.id}-hover`, n.markup, V)));
  } else n.markup && (S = S.child(i.icon(`~icon-${n.id}`, n.markup, n.kind === "svg" ? f : "")));
  const Q = c ? "" : Z2(n), Y = X2(n, z, !!C, !!Q);
  if (Y && (S = S.id(Y)), y && S.unprobed && (S = S.unprobed()), Q && (S = S.tooltip(Q, !n.meta.attrs.title && Q === n.meta.attrs["data-overflow-title"])), n.measure && (S = S.measure(n.measure)), ml?.has(n.id) && !(n.children ?? []).some((j) => ml.has(j.id)) && (ml = null, S = S.reveal_in(Fm, Im)), n.name && S.also_named) for (const j of n.also ?? []) S = S.also_named(j);
  S = ic(S, { ...n.style, ...b.get(n) });
  const J = d.whitespace !== "nowrap" && !d.text_ellipsis;
  p && J && n.style.flex_shrink !== 0 && n.style.min_w === void 0 && Mh(n) && (S = S.min_w(0));
  for (const j of ["hover", "focus", "active"]) n[j] && (S = S[j]((V) => ic(V, n[j])));
  T && (S = S.group(T));
  for (const { group: j, style: V } of n.group_hover ?? []) {
    const { display: H, ...q } = V;
    Object.keys(q).length && (S = S.group_hover(j, (A) => ic(A, q)));
  }
  const I = (n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll") && r.document ? $2(a, r, n.id) : null;
  if (I) {
    const { scroll: j } = I, V = r.document.scrollTarget;
    (V ? (n.children ?? []).filter(Ke).findIndex((A) => Uh(A, V.id)) : -1) >= 0 && (r.document.scrollTarget = null, ml = new Set(Ah(n, V.id).map((A) => A.id)), Fm = j, Im = r.document.scrollBlock), S = S.track_scroll(j), I.ids = (n.children ?? []).filter(Ke).map((A) => A.id);
    const q = r.document.scrollTo;
    q?.id === n.id && j.set_scroll_top && (r.document.scrollTo = null, j.set_scroll_top(q.top));
  }
  const w = n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll";
  n.style.overflow_x === "scroll" && n.meta.attrs["data-edge-fades"] !== void 0 && (S = S.edge_fades());
  const h = s && !n.pointer_none || n.blocks_pointer;
  if ((w && Vi.has(n) || h) && (S = S.on_scroll_wheel((j, V) => V.stop_propagation?.())), w && z.has("scroll") && (n.meta.attrs["data-scroll-edges"] !== void 0 ? S = S.on_scroll_edges((j) => {
    r.dispatch(n.id, "scroll", {}), j.notify();
  }) : S = S.on_scroll_wheel((j, V) => {
    r.dispatch(n.id, "scroll", {}), V.notify();
  })), w && n.meta.attrs["data-keep-place"] !== void 0 && (S = S.keep_place(String(n.meta.attrs["data-keep-place"]))), w || Vi.has(n)) for (const j of n.children ?? []) j.kind !== "text" && Vi.add(j);
  n.kind === "input" && !n.disabled && (S = S.on_mouse_down("left", (j, V) => {
    j.bounds && r.setBounds(n.id, j.bounds), r.focus(n.id), V.notify();
  }));
  const x = n.kind === "input" ? n : n.meta?.tag === "label" ? Hh(n) : null;
  x && !x.disabled && /^(checkbox|radio)$/.test(x.input_type) && (S = S.on_click((j, V) => {
    V.stop_propagation?.(), r.toggle(x.id), V.notify();
  }));
  const N = ["click", "double_click", "context_menu", "mouse_down", "mouse_up"].some((j) => z.has(j));
  if (N || g) for (const j of n.children ?? []) j.kind !== "text" && Oc.add(j);
  if (N && (S = S.on_mouse_down("left", (j, V) => {
    V.stop_propagation?.(), j.bounds && r.setBounds(n.id, j.bounds);
    const H = { ...Ra(j), button: 0, buttons: 1, detail: j.click_count }, q = Wm(r, n.id, j);
    r.pressed = null, r.dispatch(q, "pointerdown", { ...H, pointerType: "mouse" }), r.dispatch(q, "mousedown", H) && r.pressFocus?.(q), V.notify();
  }), S = S.on_mouse_down("right", (j, V) => {
    V.stop_propagation?.(), j.bounds && r.setBounds(n.id, j.bounds);
    const H = Wm(r, n.id, j);
    r.pressed = null, r.dispatch(H, "contextmenu", { ...Ra(j), button: 2 }), V.notify();
  }), S = S.on_mouse_up("left", (j, V) => {
    V.stop_propagation?.();
    const H = { ...Ra(j), button: 0 };
    r.dispatch(n.id, "pointerup", { ...H, pointerType: "mouse" }), r.dispatch(n.id, "mouseup", H), V.notify();
  }), S = S.on_click((j, V) => {
    r.dispatch(n.id, j.click_count === 2 && z.has("double_click") ? "dblclick" : "click", { detail: j.click_count, button: 0, ...Th(j) }), V.notify();
  })), n.blocks_pointer && !N)
    for (const j of ["left", "right"]) S = S.on_mouse_down(j, (V, H) => H.stop_propagation?.());
  else if (g && !N)
    for (const j of ["left", "right"])
      S = S.on_mouse_down(j, (V) => {
        const H = Ra(V);
        (r.pressed?.x !== H.clientX || r.pressed?.y !== H.clientY) && (r.pressed = { id: n.id, x: H.clientX, y: H.clientY });
      });
  if (z.has("drop") || Ki.has(n)) for (const j of n.children ?? []) j.kind !== "text" && Ki.add(j);
  (z.has("drop") || N && Ki.has(n)) && (S = S.on_drop((j, V) => {
    r.drop(n.id, j.paths ?? []), V.notify();
  })), z.has("mouse_move") && (S = S.on_mouse_move((j) => {
    const V = Ra(j);
    r.dispatch(n.id, "pointermove", { ...V, pointerType: "mouse" }), r.dispatch(n.id, "mousemove", V);
  }));
  const M = n.track_hover && ns.has(n.group);
  if ((M || z.has("hover")) && (S = S.on_hover((j, V) => {
    if (z.has("hover")) for (const H of j ? ["pointerenter", "mouseenter"] : ["pointerleave", "mouseleave"]) r.dispatch(n.id, H, { pointerType: "mouse" });
    M && (r.hover(n.id, j), V.notify());
  })), C && (S = S.on_mouse_down_out((j, V) => {
    const H = Ra(j), q = `${H.clientX},${H.clientY}`;
    if (C.at !== q && (C.at = q, C.hits = /* @__PURE__ */ new Set()), C.hits.add(G), C.hits.size < C.count) return;
    C.at = null;
    const A = r.targetAt?.(H.clientX, H.clientY), F = A ? r.dispatchOutside : r.dispatch;
    F(A ?? r.document.body.id, "pointerdown", { ...H, pointerType: "mouse" }), F(A ?? r.document.body.id, "mousedown", H), V.notify();
  })), n.kind === "input" && !/^(checkbox|radio|range|color|file|select)$/.test(n.input_type)) {
    const j = n.value ? String(n.value) : String(n.placeholder ?? "");
    let V = a.div().whitespace_nowrap().overflow_x_hidden();
    const H = Da(d);
    if (H && (V = V.h(H)), n.input_type === "textarea" && n.value) {
      const q = String(n.value).split(`
`);
      S = S.flex().flex_col(), q.forEach((A, F) => {
        let tt = a.div().flex_none();
        if (H && (tt = tt.min_h(H)), n.caret && F === q.length - 1) {
          const lt = a.div().w(1).flex_none().bg(f ?? "#ffffff").loop("opacity", { from: 1, to: 0, period: 800, easing: "linear" });
          tt = tt.flex().flex_row().flex_wrap();
          for (const rt of A.match(/\S+\s*|\s+/g) ?? []) tt = tt.child(a.div().flex_none().child(rt));
          tt = tt.child(H ? lt.h(H) : lt);
        } else A && (tt = tt.child(A));
        S = S.child(tt);
      });
    } else {
      !n.value && f && (V = V.text_color(e_(f)));
      const q = n.input_type === "password" && n.value ? "•".repeat([...j].length) : j;
      if (n.caret) {
        const A = a.div().w(1).flex_none().bg(f ?? "#ffffff").loop("opacity", { from: 1, to: 0, period: 800, easing: "linear" });
        V = V.flex().flex_row(), V = n.value ? V.child(q).child(A) : j ? V.child(A.mr(-1)).child(j) : V.child(A.h(H ?? Math.round((d.text_size ?? 13) * 1.2))), S = S.child(V);
      } else j && (S = S.child(V.child(q)));
    }
    n.field_w && (S = S.child(a.div().w(n.field_w).h(0))), n.input_type !== "textarea" && (S = S.flex().flex_col().justify_center());
  }
  const B = d.whitespace === "nowrap" ? Da(d) : null, X = n.style.display === "flex" && !String(n.style.flex_direction ?? "row").startsWith("col");
  let W = !n.range_name;
  const R = n.style.display === "flex" && String(n.style.flex_direction ?? "row").startsWith("col") && (n.style.h === void 0 || n.style.h === "auto") && typeof n.style.max_h == "number";
  for (const j of (n.children ?? []).filter(Ke)) {
    const V = j.style?.flex_basis;
    R && j.style.flex_grow > 0 && (V === 0 || typeof V == "string" && V.endsWith("%")) && b.set(j, { ...b.get(j), flex_basis: "auto" });
    let H = Dc(j, a, r, i, !1, c, f, d, X && j.style?.position !== "absolute", b, v);
    const q = !W && (j.kind === "text" || !j.meta), A = j.kind === "text" ? b.get(j)?.h ?? B : null, F = j.kind === "text" ? b.get(j)?.w : void 0;
    if (q || A || F !== void 0) {
      let tt = a.div();
      q && (tt = tt.id(n.range_name)), q && !X && n.style.display === "flex" && (tt = tt[`self_${t_[d.text_align] ?? "start"}`]().max_w("100%")), A && (tt = tt.h(A)), F !== void 0 && (tt = tt.w(F).flex_none().whitespace_nowrap()), H = tt.child(H), W ||= q;
    }
    S = S.child(H);
  }
  return S;
}
const t_ = { center: "center", right: "end", end: "end" };
function e_(n) {
  const a = String(n);
  if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(a)) return n;
  const r = a.length === 9 ? Number.parseInt(a.slice(7), 16) : 255;
  return `${a.slice(0, 7)}${Math.round(r / 2).toString(16).padStart(2, "0")}`;
}
const Bh = /^(?:[!-,.-~]+|\S)$/u, Hh = (n) => {
  for (const a of n.children ?? []) {
    if (a.kind === "input" && /^(checkbox|radio)$/.test(a.input_type)) return a;
    const r = a.kind === "text" ? null : Hh(a);
    if (r) return r;
  }
  return null;
}, Uh = (n, a) => n.id === a || (n.children ?? []).some((r) => r.kind !== "text" && Uh(r, a)), qh = (n) => !!n.markup || (n.children ?? []).some((a) => a.kind !== "text" && qh(a));
function Da(n) {
  const a = n.line_height;
  return typeof a == "string" && a.endsWith("px") ? Number.parseFloat(a) : typeof a == "number" && typeof n.text_size == "number" ? a * n.text_size : null;
}
function g_(n, a, r, i, s = 0, c = !1) {
  const f = [n.root, ...n.overlays];
  ns = /* @__PURE__ */ new Set(), Rc = null;
  for (const k of f) jh(k, ns);
  const d = /* @__PURE__ */ new Map();
  i.measure && l_(f, i.measure, d);
  const p = s > 0 ? o_(f, s, d) : /* @__PURE__ */ new Map();
  s > 0 && i.measure && n_(f, s, i.measure, p), i_(f, p), r_(f, p);
  for (const [k, T] of d) p.set(k, { ...p.get(k), ...T });
  const b = a.reuse && a.renderGeneration ? r.retained ??= { built: /* @__PURE__ */ new Map(), overrides: /* @__PURE__ */ new Map(), generation: -1 } : null, v = new Map(p);
  b && n.root && (bn = { from: b.built, generation: b.generation, clean: /* @__PURE__ */ new Set(), next: /* @__PURE__ */ new Map() }, Dh(n.root, p, b.overrides, bn.clean));
  let g;
  try {
    g = a.div().relative().size_full().child(Dc(n.root, a, r, i, !1, !1, null, {}, !1, p)), b && Object.assign(b, { built: bn?.next ?? /* @__PURE__ */ new Map(), overrides: v, generation: a.renderGeneration() ?? -1 });
  } finally {
    bn = null, ml = null;
  }
  let y = c && n.overlays.length ? a.div().relative().size_full().window_layer() : g;
  for (const k of n.overlays) y = y.child(Dc(k, a, r, i, !0, !1, null, {}, !1, p));
  return y === g ? g : g.child(y);
}
function n_(n, a, r, i) {
  (Oi.scale !== a || Oi.measure !== r) && (Oi = { scale: a, measure: r, widths: /* @__PURE__ */ new WeakMap(), fonts: /* @__PURE__ */ new WeakMap(), keys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap() });
  const { widths: s, fonts: c, keys: f, visits: d } = Oi, p = [], b = (S, Q) => i.set(S, { ...i.get(S), ...Q }), v = (S, Q) => {
    p.push(S, Q), b(S, Q);
  }, g = ["text_size", "font_weight", "font_family", "italic", "whitespace", "text_ellipsis"];
  function y(S, Q, Y) {
    if (S.kind === "text") {
      if (!(Q.whitespace === "nowrap" || Bh.test(S.text)) || Q.text_ellipsis || Y || typeof Q.text_size != "number") return NaN;
      const M = r(S.text, { size: Q.text_size, weight: Q.font_weight ?? 400, family: Q.font_family ?? ".SystemUIFont", italic: !!Q.italic });
      return Number.isFinite(M) ? M : NaN;
    }
    if (!Ke(S) || S.kind === "input" || S.kind === "engine" || S.markup) return k(S);
    const J = `${Q.text_size}|${Q.font_weight}|${Q.font_family}|${Q.italic}|${Q.whitespace}|${Q.text_ellipsis}|${+Y}`;
    if (f.get(S) === J && s.has(S)) return s.get(S);
    f.set(S, J);
    const I = { ...Q };
    for (const E of g) S.style[E] !== void 0 && (I[E] = S.style[E]);
    I.text_ellipsis = !!S.style.text_ellipsis, c.set(S, I);
    const w = S.style, h = (S.children ?? []).filter(rn), x = h.map((E) => y(E, I, Y || !!S.tabular));
    let N = k(S);
    if (!Number.isFinite(N) && w.w === void 0) {
      const E = h.map((B, X) => x[X] + (B.kind === "text" ? 0 : ut(B.style.ml) + ut(B.style.mr)));
      let M;
      h.length ? Fe(S) ? M = h.some((B) => B.kind !== "text" && B.style.flex_grow > 0) || w.flex_wrap === "wrap" ? NaN : E.reduce((B, X) => B + X, 0) + ut(w.gap_x) * (h.length - 1) : M = Math.max(...E) : M = 0, N = M + ut(w.pl) + ut(w.pr) + ut(w.border_l) + ut(w.border_r), typeof w.min_w == "number" && (N = Math.max(N, w.min_w)), typeof w.max_w == "number" && (N = Math.min(N, w.max_w));
    }
    return s.set(S, N), N;
  }
  const k = (S) => typeof S.style?.w == "number" ? S.style.w : NaN, T = () => ({ exact: 0, laid: 0 }), z = (S, Q) => {
    if (!Number.isFinite(Q))
      return Object.assign(S, T()), NaN;
    S.exact += Q;
    const Y = Math.round(S.exact * a + 1e-9) / a, J = Y - S.laid;
    return S.laid = Y, J;
  }, C = (S) => Fe(S) && S.style.flex_wrap !== "wrap" && (S.style.justify ?? "start") === "start";
  function G(S) {
    if (!S || S.kind === "text" || !Ke(S)) return;
    const Q = f.get(S), Y = d.get(S);
    if (Y && Q !== void 0 && Y.key === Q) {
      for (let w = 0; w < Y.log.length; w += 2)
        p.push(Y.log[w], Y.log[w + 1]), b(Y.log[w], Y.log[w + 1]);
      return;
    }
    const J = p.length, I = (S.children ?? []).filter(rn);
    if (C(S) && I.length > 1) {
      const w = ut(S.style.gap_x), h = T(), x = !(w && I.some((N) => N.kind === "text" || !Number.isFinite(ut(N.style.ml))));
      v(S, { border_l: z(h, ut(S.style.border_l)), pl: z(h, ut(S.style.pl)) }), x && w && v(S, { gap_x: 0 }), I.forEach((N, E) => {
        const M = (E && x ? w : 0) + (N.kind === "text" ? 0 : ut(N.style.ml));
        if (N.kind === "text")
          M && Object.assign(h, T());
        else {
          const R = z(h, M);
          Number.isFinite(R) && v(N, { ml: R });
        }
        const B = N.kind === "text" ? c.get(S) ?? {} : null, X = N.kind === "text" ? y(N, B, !!S.tabular) : s.get(N);
        if ((N.kind === "text" || !(N.style.flex_grow > 0)) && Number.isFinite(X)) {
          const R = { w: z(h, X) };
          N.kind !== "text" && typeof N.style.w != "number" && N.style.min_w === void 0 && (R.whitespace = "nowrap", R.flex_shrink = 0), v(N, R);
        } else Object.assign(h, T());
        if (N.kind !== "text") {
          const R = z(h, ut(N.style.mr));
          Number.isFinite(R) && v(N, { mr: R });
        }
      });
    }
    for (const w of S.children ?? []) w.kind !== "text" && G(w);
    Q !== void 0 && d.set(S, { key: Q, log: p.slice(J) });
  }
  for (const S of n)
    S && (y(S, {}, !1), G(S));
}
let Oi = { scale: 0, measure: null };
const a_ = /(?<= +)(?=[^ ])|(?<=[\p{L}\p{N}]-)(?=[\p{L}\p{N}])/u;
function l_(n, a, r) {
  const i = ["text_size", "font_weight", "font_family", "italic", "line_height"], s = (v) => typeof v == "number" ? v : 0, c = (v, g) => g && as(g) && !Fe(g) && v.style.position !== "absolute" && !["start", "center", "end"].includes(v.style.self) && !["start", "center", "end"].includes(g.style.items);
  Ri.measure !== a && (Ri = { measure: a, walks: /* @__PURE__ */ new WeakMap() });
  const f = [], d = (v, g) => {
    f.push(v, g), r.set(v, { ...r.get(v), ...g });
  }, p = (v, g, y, k) => {
    if (!v || v.kind === "text" || !Ke(v)) return;
    const T = `${y}|${+c(v, g)}|${k.text_size}|${k.font_weight}|${k.font_family}|${k.italic}|${k.line_height}`, z = Ri.walks.get(v);
    if (z?.key === T) {
      for (let G = 0; G < z.log.length; G += 2) d(z.log[G], z.log[G + 1]);
      return;
    }
    const C = f.length;
    b(v, g, y, k), Ri.walks.set(v, { key: T, log: f.slice(C) });
  }, b = (v, g, y, k) => {
    const T = v.style;
    let z = typeof T.w == "number" ? T.w : T.w === "100%" ? y : c(v, g) ? y - s(T.ml) - s(T.mr) : NaN;
    typeof T.max_w == "number" && (z = Math.min(z, T.max_w));
    const C = z - s(T.pl) - s(T.pr) - s(T.border_l) - s(T.border_r), G = { ...k };
    for (const Q of i) T[Q] !== void 0 && (G[Q] = T[Q]);
    const S = v.children ?? [];
    if (v.break_anywhere && Number.isFinite(C) && C > 0 && typeof G.text_size == "number" && S.length && S.every((Q) => Q.kind === "text")) {
      const Q = { size: G.text_size, weight: G.font_weight ?? 400, family: G.font_family ?? ".SystemUIFont", italic: !!G.italic }, Y = (w) => a(w.trimEnd(), Q) <= C + 0.01;
      let J = 0;
      for (const w of S) {
        const h = [];
        for (const N of w.text.split(`
`)) {
          let E = "";
          for (const M of N.split(a_)) {
            if (Y(E + M)) {
              E += M;
              continue;
            }
            E && h.push(E.trimEnd()), E = "";
            for (const B of M)
              E && !Y(E + B) && (h.push(E), E = ""), E += B;
          }
          h.push(E.trimEnd());
        }
        const x = h.join(`
`);
        h.every((N) => !N || Y(N)) ? x !== w.text && d(w, { text: x }) : J = NaN, J += h.length;
      }
      const I = Da(G);
      Number.isFinite(J) && I && T.h === void 0 && S.length === 1 && d(v, { h: J * I + s(T.pt) + s(T.pb) + s(T.border_t) + s(T.border_b) });
    }
    for (const Q of S) p(Q, v, Fe(v) ? NaN : C, G);
  };
  for (const v of n) p(v, null, NaN, {});
}
let Ri = { measure: null };
function r_(n, a) {
  const r = (i, s) => {
    if (!i || i.kind === "text" || !Ke(i)) return;
    const c = i.style, f = c.position === "absolute" ? c.w === void 0 && (c.left === void 0 || c.right === void 0) : s && typeof c.w != "number";
    if (f && Fe(i))
      for (const d of i.children ?? []) {
        const p = d.kind === "text" ? void 0 : d.style.flex_basis;
        d.kind !== "text" && d.style.flex_grow > 0 && (p === 0 || typeof p == "string" && p.endsWith("%")) && a.set(d, { ...a.get(d), flex_basis: "auto" });
      }
    for (const d of i.children ?? []) r(d, f);
  };
  for (const i of n) r(i, !1);
}
function i_(n, a) {
  const r = a.heights ?? /* @__PURE__ */ new Map(), i = (p) => r.get(p), s = (p) => {
    const b = i(p);
    if (Number.isFinite(b)) return b;
    if (p.kind === "text" || !Ke(p)) return 0;
    const v = p.style, g = typeof v.min_h == "number" ? v.min_h : 0, y = (p.children ?? []).filter(rn), k = y.map((C) => s(C) + (C.kind === "text" ? 0 : Math.max(0, ut(C.style.mt) || 0) + Math.max(0, ut(C.style.mb) || 0))), T = y.length ? Fe(p) ? Math.max(...k) : k.reduce((C, G) => C + G, 0) + (v.display === "flex" ? (ut(v.gap_y) || 0) * (y.length - 1) : 0) : 0, z = [v.pt, v.pb, v.border_t, v.border_b].reduce((C, G) => C + (ut(G) || 0), 0);
    return Math.max(g, T + z);
  }, c = (p) => !(p.children ?? []).filter(rn).length || Fe(p) ? NaN : s({ ...p, style: { ...p.style, h: void 0, max_h: void 0, min_h: void 0 } }), f = (p, b) => {
    const v = p.style;
    if (typeof v.h == "number") return v.h;
    if (typeof v.max_h == "number") return v.max_h;
    if (!b || !as(b) || Fe(b)) return NaN;
    const g = b.style, y = typeof g.h == "number" ? g.h : typeof g.max_h == "number" ? g.max_h : NaN, k = (b.children ?? []).filter(rn);
    let T = 0;
    for (const C of k) {
      if (C === p) continue;
      const G = i(C);
      if (!Number.isFinite(G)) return NaN;
      T += G + (C.kind === "text" ? 0 : ut(C.style.mt) + ut(C.style.mb));
    }
    const z = g.display === "flex" ? ut(g.gap_y) * Math.max(0, k.length - 1) : 0;
    return y - ut(g.pt) - ut(g.pb) - ut(g.border_t) - ut(g.border_b) - T - z - ut(v.mt) - ut(v.mb);
  }, d = (p, b) => {
    if (!(!p || p.kind === "text" || !Ke(p))) {
      if (p.scrollbar > 0 && p.style.overflow_y === "scroll") {
        const v = c(p), g = f(p, b);
        Number.isFinite(v) && Number.isFinite(g) && v > g + 0.01 && a.set(p, { ...a.get(p), pr: ut(p.style.pr) + p.scrollbar });
      }
      for (const v of p.children ?? []) d(v, p);
    }
  };
  for (const p of n) d(p, null);
}
const s_ = ["text_size", "line_height", "whitespace", "text_ellipsis"], ut = (n) => n == null ? 0 : typeof n == "number" ? n : NaN, as = (n) => n.style.display === "flex" ? n.style.flex_direction === "col" : !0, Fe = (n) => n.style.display === "flex" && (n.style.flex_direction ?? "row") === "row", rn = (n) => n.kind === "text" || Ke(n) && n.style.position !== "absolute";
function o_(n, a, r = /* @__PURE__ */ new Map()) {
  const i = [...r.values()].map((h) => h.h ?? "").join(",");
  (Di.scale !== a || Di.brokenKey !== i) && (Di = { ...Lh(a), brokenKey: i });
  const { heights: s, texts: c, textKeys: f, visits: d, places: p } = Di, b = /* @__PURE__ */ new Map(), v = [], g = (h, x) => {
    const N = b.get(h);
    b.set(h, N ? { ...N, ...x } : x);
  }, y = (h, x) => {
    let N = null;
    for (const E in x)
      Number.isFinite(x[E]) && ((N ??= {})[E] = x[E]);
    N && (v.push(h, N), g(h, N));
  }, k = (h) => {
    for (let x = 0; x < h.length; x += 2)
      v.push(h[x], h[x + 1]), g(h[x], h[x + 1]);
  };
  function T(h, x) {
    if (h.kind === "text") return x.whitespace === "nowrap" || Bh.test(h.text) ? Da(x) ?? NaN : NaN;
    const N = `${x.text_size}|${x.line_height}|${x.whitespace}|${x.text_ellipsis}`;
    if (f.get(h) === N && s.has(h)) return s.get(h);
    let E = x;
    for (const R of s_) h.style[R] !== void 0 && h.style[R] !== E[R] && (E === x && (E = { ...x }), E[R] = h.style[R]);
    f.set(h, N), c.set(h, E);
    const M = h.style, B = (h.children ?? []).filter(rn), X = B.map((R) => T(R, E));
    let W;
    if (r.get(h)?.h !== void 0) W = r.get(h).h;
    else if (M.h !== void 0 && M.h !== "auto") W = ut(M.h);
    else if (h.kind === "engine") W = NaN;
    else if (h.kind === "input")
      W = (h.input_type === "textarea" || h.input_type === "select" ? NaN : Da(E) ?? NaN) + ut(M.pt) + ut(M.pb) + ut(M.border_t) + ut(M.border_b), M.min_h !== void 0 && (W = Math.max(W, ut(M.min_h)));
    else {
      const R = B.map((V, H) => (V.kind === "text" ? 0 : ut(V.style.mt) + ut(V.style.mb)) + X[H]);
      let j;
      if (Fe(h)) j = M.flex_wrap === "wrap" ? NaN : M.items === "baseline" ? C(B, X, E) : Math.max(0, ...R);
      else if (as(h)) {
        const V = B.some((q) => q.kind !== "text" && (q.style.flex_grow > 0 || q.style.flex_basis !== void 0)), H = M.display !== "flex" && B.some((q) => q.kind !== "text" && (ut(q.style.mt) || ut(q.style.mb)));
        j = V || H ? NaN : R.reduce((q, A) => q + A, 0) + (M.display === "flex" ? ut(M.gap_y) * Math.max(0, B.length - 1) : 0);
      } else j = NaN;
      W = j + ut(M.pt) + ut(M.pb) + ut(M.border_t) + ut(M.border_b), M.min_h !== void 0 && (W = Math.max(W, ut(M.min_h))), M.max_h !== void 0 && (W = Math.min(W, ut(M.max_h)));
    }
    return s.set(h, W), W;
  }
  const z = (h) => (Da(h) - (hr + Np) * h.text_size) / 2 + hr * h.text_size;
  function C(h, x, N) {
    let E = 0, M = 0;
    for (const [B, X] of h.entries()) {
      const W = X.kind === "text" ? N : c.get(X);
      if (!(X.kind === "text" || (X.children ?? []).filter(rn).every((H) => H.kind === "text")) || !Number.isFinite(x[B]) || typeof W.text_size != "number") return NaN;
      const j = X.kind === "text" ? {} : X.style, V = ut(j.mt) + ut(j.border_t) + ut(j.pt) + z(W);
      E = Math.max(E, V), M = Math.max(M, ut(j.mt) + x[B] + ut(j.mb) - V);
    }
    return E + M;
  }
  const G = () => ({ exact: 0, laid: 0 }), S = (h, x) => {
    if (!Number.isFinite(x))
      return Object.assign(h, G()), NaN;
    h.exact += x;
    const N = Math.round(h.exact * a + 1e-9) / a, E = N - h.laid;
    return h.laid = N, E;
  };
  function Q(h) {
    if (h.kind === "text" || !Ke(h)) return;
    const x = f.get(h), N = d.get(h);
    if (N && x !== void 0 && N.key === x) return k(N.log);
    const E = v.length;
    for (const M of (h.children ?? []).filter((B) => B.kind !== "text" && Ke(B) && B.style.position === "absolute")) Q(M);
    if (as(h) && !Fe(h)) {
      const M = G();
      y(h, { border_t: S(M, ut(h.style.border_t)), pt: S(M, ut(h.style.pt)) }), Y(h, M);
    } else for (const M of (h.children ?? []).filter(rn)) M.kind !== "text" && Q(M);
    x !== void 0 && d.set(h, { key: x, log: v.slice(E) });
  }
  function Y(h, x) {
    const N = (h.children ?? []).filter(rn), E = h.style.display === "flex" ? ut(h.style.gap_y) : 0;
    if (E && N.some((M) => M.kind === "text")) {
      for (const M of N) M.kind !== "text" && Q(M);
      return !1;
    }
    return E && y(h, { gap_y: 0 }), N.forEach((M, B) => {
      if (M.kind === "text") {
        const X = T(M, c.get(h) ?? {});
        Number.isFinite(X) ? y(M, { h: S(x, X) }) : Object.assign(x, G());
        return;
      }
      if (y(M, { mt: S(x, (B ? E : 0) + ut(M.style.mt)) }), Number.isFinite(s.get(M))) I(M, x);
      else if (J(M)) {
        const X = M.style;
        y(M, { border_t: S(x, ut(X.border_t)), pt: S(x, ut(X.pt)) }), y(M, { pb: S(x, ut(X.pb)), border_b: S(x, ut(X.border_b)) });
      } else
        Q(M), Object.assign(x, G());
      y(M, { mb: S(x, ut(M.style.mb)) });
    }), !0;
  }
  function J(h) {
    const x = h.style, N = (h.children ?? []).filter(rn), E = Da(c.get(h) ?? {});
    return h.kind === "div" && !Fe(h) && N.length > 0 && N.every((M) => M.kind === "text") && Number.isInteger(E) && [x.h, x.min_h, x.max_h].every((M) => M === void 0 || M === "auto");
  }
  function I(h, x) {
    const N = `${f.get(h)}|${Math.round((x.exact - x.laid) * 1e6)}`, E = p.get(h);
    if (E && E.key === N) {
      k(E.log), x.exact += E.exact, x.laid += E.laid;
      return;
    }
    const M = v.length, [B, X] = [x.exact, x.laid];
    w(h, x), p.set(h, { key: N, log: v.slice(M), exact: x.exact - B, laid: x.laid - X });
  }
  function w(h, x) {
    const N = h.style;
    for (const W of (h.children ?? []).filter((R) => R.kind !== "text" && Ke(R) && R.style.position === "absolute")) Q(W);
    const E = x.laid, M = x.exact;
    y(h, { border_t: S(x, ut(N.border_t)), pt: S(x, ut(N.pt)) });
    const B = N.h !== void 0 && N.h !== "auto" || r.get(h)?.h !== void 0, X = s.get(h) - ut(N.pt) - ut(N.pb) - ut(N.border_t) - ut(N.border_b);
    if (h.kind === "input")
      B || S(x, X);
    else if (Fe(h) || B && (N.justify ?? "start") !== "start") {
      for (const W of (h.children ?? []).filter(rn)) W.kind !== "text" && Q(W);
      B || S(x, X);
    } else !Y(h, x) && !B && S(x, X);
    if (B) {
      x.exact = M + s.get(h), x.laid = Math.round(x.exact * a + 1e-9) / a, y(h, { h: x.laid - E });
      return;
    }
    y(h, { pb: S(x, ut(N.pb)), border_b: S(x, ut(N.border_b)) }), y(h, { h: x.laid - E });
  }
  for (const h of n)
    T(h, {}), Q(h);
  return Object.defineProperty(b, "heights", { value: s }), b;
}
const Lh = (n) => ({ scale: n, heights: /* @__PURE__ */ new WeakMap(), texts: /* @__PURE__ */ new WeakMap(), textKeys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap(), places: /* @__PURE__ */ new WeakMap() });
let Di = Lh(0);
const b_ = { sidebar: [{ name: "sidebar-root", selector: "aside.sidebar" }, { name: "sidebar-content", selector: "aside.sidebar > div:first-child" }, { name: "host-switcher", selector: '[data-testid="host-switcher"]' }, { name: "host-chip", selector: '[data-testid="host-switcher"] > div' }, { name: "host-badge", selector: ".sidebar__env-badge" }, { name: "host-name", selector: ".sidebar__env-host" }, { name: "host-meta", selector: '[data-testid="host-switcher"] > div > div:first-child > span:nth-child(3)' }, { name: "host-line", selector: ".sidebar__env-cwd" }, { name: "host-caret", selector: '[data-testid="host-switcher"] > span[aria-hidden="true"]' }, { name: "new-session-button", selector: 'button[data-testid^="new-session-"]', key: { self: !0, attr: "data-testid", strip: "new-session-" } }, { name: "new-session-icon", selector: 'button[data-testid^="new-session-"] > svg' }, { name: "new-session-label", selector: 'button[data-testid^="new-session-"]', textRange: !0 }, { name: "new-session-shortcut", selector: 'button[data-testid^="new-session-"] > span' }, { name: "overview", selector: '[data-testid="workspace-overview"]' }, { name: "overview-header", selector: '[data-testid="workspace-overview"] > div:first-child' }, { name: "overview-title", selector: '[data-testid="workspace-overview"] > div:first-child > div:first-child > span:first-child' }, { name: "needs-you-button", selector: '[data-testid="workspace-needs-you"]' }, { name: "organize-button", selector: '[data-testid="workspace-organize"]' }, { name: "organize-icon", selector: '[data-testid="workspace-organize"] > svg' }, { name: "add-project-button", selector: '[data-testid="workspace-add-project"]' }, { name: "add-project-icon", selector: '[data-testid="workspace-add-project"] > svg' }, { name: "add-project-label", selector: '[data-testid="workspace-add-project"]', textRange: !0 }, { name: "project-list", selector: '[data-testid="project-list"]' }, { name: "project", selector: ".workspace-project", key: { self: !0, attr: "data-testid", strip: "workspace-project-" } }, { name: "project-header", selector: ".workspace-project > div:first-child", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-toggle", selector: '[data-testid^="project-toggle-"]', key: { self: !0, attr: "data-testid", strip: "project-toggle-" } }, { name: "project-chevron", selector: '[data-testid^="project-toggle-"] > svg:not([data-testid])', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-folder-icon", selector: '[data-testid="project-folder-icon"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-name", selector: '[data-testid^="project-toggle-"] strong', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-branch", selector: '[data-testid^="project-toggle-"] > span.whitespace-nowrap', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-dirty-mark", selector: '[data-testid^="project-toggle-"] > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-rollup", selector: '[data-testid^="project-rollup-"]', key: { self: !0, attr: "data-testid", strip: "project-rollup-" } }, { name: "project-rollup-badge", selector: '[data-testid^="project-rollup-"] > span', key: { closest: '[data-testid^="project-rollup-"]', attr: "data-testid", strip: "project-rollup-" } }, { name: "project-menu-button", selector: '[data-testid^="workspace-project-menu-"]', key: { self: !0, attr: "data-testid", strip: "workspace-project-menu-" } }, { name: "project-add-button", selector: ".workspace-project > div:first-child .worktree-menu__btn", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-workspaces", selector: ".workspace-project__workspaces", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "workspace", selector: '[data-testid="workspace-tree-root"] [data-testid^="workspace-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-button", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-icon", selector: '[data-testid="workspace-tree-root"] [data-testid="workspace-checkout-icon"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-name", selector: '[data-testid="workspace-tree-root"] strong[title="Double-click to rename"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-branch", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.items-baseline > span', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-dirty-mark", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-pinned-label", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.shrink-0:not([title])', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "hidden-worktrees-button", selector: '[data-testid^="workspace-hidden-"]', key: { self: !0, attr: "data-testid", strip: "workspace-hidden-" } }, { name: "session-row", selector: 'div[class~="group/row"]', key: { find: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-button", selector: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', key: { self: !0, attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark", selector: ".agent-mark", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark-icon", selector: ".agent-mark > span > *", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-title", selector: 'button[data-testid^="workspace-session-"] > span.whitespace-nowrap', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-title", selector: "button[data-session] span.truncate:not([data-testid])", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-detail", selector: '[data-testid="status-row-detail"]', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-state-badge", selector: '[data-testid^="session-state-"]', key: { self: !0, attr: "data-testid", strip: "session-state-" } }, { name: "session-menu-button", selector: '[data-testid^="session-menu-button-"]', key: { self: !0, attr: "data-testid", strip: "session-menu-button-" } }, { name: "session-fold-button", selector: '[data-testid^="session-fold-"]', key: { self: !0, attr: "data-testid", strip: "session-fold-" } }, { name: "session-elbow", selector: '[data-testid^="session-elbow-"]', key: { self: !0, attr: "data-testid", strip: "session-elbow-" } }, { name: "session-rollup", selector: '[data-testid^="session-rollup-"]', key: { self: !0, attr: "data-testid", strip: "session-rollup-" } }, { name: "chats", selector: '[data-testid="workspace-chats"]' }, { name: "chats-header", selector: '[data-testid="workspace-chats"] > div:first-child' }, { name: "chats-toggle", selector: '[data-testid="workspace-chats-collapse"]' }, { name: "chats-label", selector: '[data-testid="workspace-chats-collapse"]', textRange: !0 }, { name: "chats-chevron", selector: '[data-testid="workspace-chats-collapse"] > svg' }, { name: "chats-menu-button", selector: '[data-testid="workspace-chats-menu"]' }, { name: "chats-new-button", selector: '[data-testid="workspace-chats-new"]' }, { name: "chats-new-icon", selector: '[data-testid="workspace-chats-new"] > svg' }, { name: "status-view", selector: '[data-testid="workspace-status-view"]' }, { name: "status-section", selector: '[data-testid^="status-section-"]:not([data-testid^="status-section-title-"])', key: { self: !0, attr: "data-testid", strip: "status-section-" } }, { name: "status-heading", selector: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', key: { self: !0, attr: "data-testid" } }, { name: "status-heading-dot", selector: '[data-testid^="status-section-title-"] > span:first-child, [data-testid="status-no-sessions-title"] > span:first-child', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-label", selector: '[data-testid^="status-section-title-"] > span:nth-child(2), [data-testid="status-no-sessions-title"] > span:nth-child(2)', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-count", selector: '[data-testid^="status-section-title-"] > span[aria-label], [data-testid="status-no-sessions-title"] > span[aria-label]', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-note", selector: '[data-testid^="status-section-title-"] > span.truncate, [data-testid="status-no-sessions-title"] > span.truncate', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-project", selector: 'div[data-testid^="status-project-"]', key: { self: !0, attr: "data-testid", strip: "status-project-" } }, { name: "status-project-header", selector: 'div[data-testid^="status-project-"] > div:first-child', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-icon", selector: 'div[data-testid^="status-project-"] > div:first-child > svg', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-title", selector: '[data-testid="status-project-title"]', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-empty-project", selector: '[data-testid^="status-empty-project-"]', key: { self: !0, attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-icon", selector: '[data-testid^="status-empty-project-"] > button:first-child > svg', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-title", selector: '[data-testid^="status-empty-project-"] > button > span.whitespace-nowrap', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "settings-bar", selector: "aside.sidebar > div:last-child" }, { name: "settings-gear", selector: '[data-testid="settings-gear"]' }, { name: "settings-gear-icon", selector: '[data-testid="settings-gear"] > svg' }], tabs: [{ name: "tab-strip", selector: '[data-testid="tab-bar"]' }, { name: "tab-slot", selector: "[data-tab-entry]", key: { self: !0, attr: "data-tab-entry" } }, { name: "tab-separator", selector: '[data-testid="tab-separator"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab", selector: "button.tab-bar__tab", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon", selector: 'button.tab-bar__tab > span[aria-hidden="true"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon-glyph", selector: 'button.tab-bar__tab > span[aria-hidden="true"] > *', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-label", selector: "button.tab-bar__tab span.truncate", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-dirty", selector: 'button.tab-bar__tab span[aria-label="unsaved changes"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-stack-count", selector: '[data-testid^="tab-stack-count-"]', key: { self: !0, attr: "data-testid", strip: "tab-stack-count-" } }, { name: "tab-close", selector: '[data-tab-entry] > button[aria-label^="Close"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-close-glyph", selector: '[data-tab-entry] > button[aria-label^="Close"] > svg', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-new", selector: '[data-testid="tab-new"]' }, { name: "tab-new-glyph", selector: '[data-testid="tab-new"] > svg' }], status: [{ name: "status-bar", selector: "footer.status-bar" }, { name: "status-location", selector: ".status-bar__location" }, { name: "status-dot", selector: ".status-bar__location > span:first-child" }, { name: "status-host", selector: '[data-testid="status-host"]' }, { name: "status-cwd", selector: ".status-item--cwd" }, { name: "status-branch", selector: ".status-bar__branch" }, { name: "status-branch-icon", selector: ".status-bar__branch > svg" }, { name: "status-branch-name", selector: ".status-bar__branch > span" }, { name: "status-details", selector: ".status-bar__details" }, { name: "zoom-indicator", selector: '[data-testid="zoom-indicator"]' }, { name: "status-detail", selector: ".status-bar__details > span" }, { name: "status-usage", selector: ".status-bar__usage" }, { name: "usage-summary", selector: '[data-testid="usage-summary"]' }, { name: "usage-unavailable", selector: '[data-testid="usage-summary"] > span:only-child' }, { name: "usage-account", selector: '[data-testid="usage-summary"] > span.flex' }, { name: "usage-account-name", selector: '[data-testid="usage-summary"] > span.flex > span:first-child' }, { name: "usage-window", selector: '[data-testid="usage-summary"] > span.flex > span:not(:first-child)' }, { name: "status-connection", selector: '[data-testid="status-connection"]' }, { name: "status-connection-glyph", selector: '[data-testid="status-connection"] > svg' }], navigator: [{ name: "navigator-scrim", selector: "body > div.fixed.inset-0" }, { name: "navigator-panel", selector: '[data-testid="navigator"]' }, { name: "navigator-input", selector: '[data-testid="navigator-input"]' }, { name: "navigator-chips", selector: '[data-testid="navigator"] > div:nth-child(2)' }, { name: "navigator-chip", selector: '[data-testid^="navigator-filter-"]', key: { self: !0, attr: "data-testid", strip: "navigator-filter-" } }, { name: "navigator-list", selector: '[data-testid="navigator"] > div:nth-child(3)' }, { name: "navigator-notice", selector: '[data-testid="navigator"] > div:nth-child(3) > p[role]' }, { name: "navigator-empty", selector: '[data-testid="navigator"] div.text-center' }, { name: "navigator-command", selector: '[data-testid^="navigator-command-"]', key: { self: !0, attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-title", selector: '[data-testid^="navigator-command-"] > span:first-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-detail", selector: '[data-testid^="navigator-command-"] > span:last-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-row", selector: '[data-testid^="navigator-row-"]', key: { self: !0, attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-dot", selector: '[data-testid^="navigator-row-"] > :first-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-title", selector: '[data-testid^="navigator-row-"] > span:nth-child(2)', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-detail", selector: '[data-testid^="navigator-row-"] > span:last-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-note", selector: '[data-testid="navigator"] > p:last-child' }], "pane-menu": [{ name: "pane-menu", selector: '[data-testid="pane-context-menu"]' }, { name: "pane-menu-item", selector: '[data-testid="pane-context-menu"] > button', key: { self: !0, attr: "data-testid", strip: "pane-menu-" } }, { name: "pane-menu-divider", selector: '[data-testid="pane-context-menu"] > div.h-px' }, { name: "pane-menu-rename-row", selector: '[data-testid="pane-context-menu"] > div.flex' }, { name: "pane-menu-rename-input", selector: '[data-testid="pane-menu-rename-input"]' }, { name: "pane-menu-rename-confirm", selector: '[data-testid="pane-menu-rename-confirm"]' }], confirm: [{ name: "confirm-scrim", selector: "body > div.fixed.inset-0" }, { name: "confirm-panel", selector: '[data-testid="confirm-dialog"]' }, { name: "confirm-message", selector: ".confirm-dialog__message" }, { name: "confirm-extra", selector: '[data-testid="confirm-dialog"] > :not(.confirm-dialog__message):not(div.flex)' }, { name: "confirm-buttons", selector: '[data-testid="confirm-dialog"] > div.flex' }, { name: "close-guard-stop-sub-sessions", selector: '[data-testid="close-guard-stop-sub-sessions"]' }, { name: "confirm-cancel", selector: '[data-testid="confirm-cancel"]' }, { name: "confirm-accept", selector: '[data-testid="confirm-accept"]' }], dialog: [{ name: "dialog-scrim", selector: "body > div.fixed.inset-0" }, { name: "dialog-panel", selector: '[data-testid="file-name-dialog"]' }, { name: "dialog-title", selector: '[data-testid="file-name-dialog"] > h2' }, { name: "dialog-input", selector: '[data-testid="file-name-input"]' }, { name: "dialog-hint", selector: '[data-testid="file-name-dialog"] > p:not([role])' }, { name: "dialog-error", selector: '[data-testid="file-name-dialog"] > p[role="alert"]' }, { name: "dialog-buttons", selector: '[data-testid="file-name-dialog"] > div.flex' }, { name: "dialog-cancel", selector: '[data-testid="file-name-dialog"] > div.flex > button:first-child' }, { name: "dialog-confirm", selector: '[data-testid="file-name-confirm"]' }], toast: [{ name: "toast-stack", selector: '[data-testid="toast"]' }, { name: "toast-card", selector: '[data-testid="toast"] .animate-toast-in' }, { name: "toast-open", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"])' }, { name: "toast-mark", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > :first-child' }, { name: "toast-heading", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:first-child' }, { name: "toast-detail", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:nth-child(2)' }, { name: "toast-dismiss", selector: '[data-testid^="toast-dismiss-"]' }, { name: "toast-dismiss-glyph", selector: '[data-testid^="toast-dismiss-"] > svg' }], "pane-header": [{ name: "pane-header", selector: '[data-testid^="pane-header-"]', key: { self: !0, attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid])', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon-glyph", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid]) > *', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-name", selector: '[data-testid^="pane-header-"] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state", selector: '[data-testid^="pane-header-"] > span.flex[title]', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-dot", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.rounded-full', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-word", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-controls", selector: '[data-testid^="tile-controls-"]', key: { self: !0, attr: "data-testid", strip: "tile-controls-" } }, { name: "pane-expand", selector: '[data-testid^="tile-expand-"]', key: { self: !0, attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-expand-glyph", selector: '[data-testid^="tile-expand-"] > svg', key: { closest: '[data-testid^="tile-expand-"]', attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-close", selector: '[data-testid^="tile-close-"]', key: { self: !0, attr: "data-testid", strip: "tile-close-" } }, { name: "pane-close-glyph", selector: '[data-testid^="tile-close-"] > svg', key: { closest: '[data-testid^="tile-close-"]', attr: "data-testid", strip: "tile-close-" } }, { name: "pane-corner", selector: "div.pointer-events-auto.absolute" }], "new-session": [{ name: "launcher", selector: ".new-session-popover" }, { name: "launcher-filter", selector: '[data-testid="new-tab-filter"]' }, { name: "launcher-list", selector: "#new-tab-launcher-list" }, { name: "launcher-option", selector: '[role="option"]', key: { self: !0, attr: "data-testid" } }, { name: "launcher-option-icon", selector: '[role="option"] > :first-child:not(span.flex-1):not(kbd)', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-label", selector: '[role="option"] > span.flex-1', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-key", selector: '[role="option"] > kbd', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-note", selector: ".new-session-popover p[role]" }, { name: "agent-select", selector: '[data-testid="new-session-popover-agent"]' }, { name: "agent-manage", selector: ".new-session-popover > div:first-child > button:not([data-testid])" }, { name: "project-option", selector: '[data-testid^="project-option-"]', key: { self: !0, attr: "data-testid", strip: "project-option-" } }, { name: "project-option-name", selector: '[data-testid^="project-option-"]', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" }, textRange: !0 }, { name: "project-option-path", selector: '[data-testid^="project-option-"] > span', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" } }], "tab-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }, { name: "tab-menu-rename-form", selector: '[data-testid="tab-split-menu"] > form' }, { name: "tab-menu-rename-input", selector: '[data-testid="tab-menu-rename-input"]' }, { name: "tab-menu-rename-save", selector: '[data-testid="tab-split-menu"] > form > button' }], select: [{ name: "select-field", selector: '[data-testid="select-demo"]' }, { name: "select-field-label", selector: '[data-testid="select-demo"] > span.truncate' }, { name: "select-chevron", selector: '[data-testid="select-demo"] > svg' }, { name: "select-list", selector: '[role="listbox"]' }, { name: "select-option", selector: '[role="listbox"] > [role="option"]', key: { self: !0, attr: "data-value" } }, { name: "select-option-label", selector: '[role="listbox"] > [role="option"] > span.truncate', key: { closest: '[role="option"]', attr: "data-value" } }, { name: "select-option-check", selector: '[role="listbox"] > [role="option"] > span[aria-hidden]', key: { closest: '[role="option"]', attr: "data-value" } }], "keybind-help": [{ name: "keybind-help-scrim", selector: "body > div.fixed.inset-0" }, { name: "keybind-help-panel", selector: '[data-testid="keybind-help"]' }, { name: "keybind-help-header", selector: '[data-testid="keybind-help"] > div:first-child' }, { name: "keybind-help-title", selector: '[data-testid="keybind-help"] h2' }, { name: "keybind-help-close", selector: '[aria-label="Close keybind help"]' }, { name: "keybind-help-close-glyph", selector: '[aria-label="Close keybind help"] > svg' }, { name: "keybind-help-search", selector: '[data-testid="keybind-help-search"]' }, { name: "keybind-help-list", selector: '[data-testid="keybind-help"] > div:last-child' }, { name: "keybind-help-empty", selector: '[data-testid="keybind-help"] div.text-center' }, { name: "keybind-help-group", selector: '[data-testid="keybind-help"] section' }, { name: "keybind-help-group-title", selector: '[data-testid="keybind-help"] section > h3' }, { name: "keybind-help-row", selector: '[data-testid="keybind-help"] li' }, { name: "keybind-help-keys", selector: '[data-testid="keybind-help"] li > kbd' }, { name: "keybind-help-description", selector: '[data-testid="keybind-help"] li > span' }], launcher: [{ name: "launcher-scrim", selector: "body > div.fixed.inset-0" }, { name: "launcher-panel", selector: '[data-testid="new-session-dialog"]' }, { name: "launcher-title", selector: '[data-testid="new-session-dialog"] > p' }, { name: "launcher-filter", selector: '[data-testid="new-session-filter"]' }, { name: "launcher-list", selector: "#new-session-list" }, { name: "launcher-row", selector: '[data-testid^="new-session-row-"]', key: { self: !0, attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-icon", selector: '[data-testid^="new-session-row-"] > :first-child:not(span):not(kbd)', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-label", selector: '[data-testid^="new-session-row-"] > span.shrink-0', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-detail", selector: '[data-testid^="new-session-row-"] > span.ml-auto', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-key", selector: '[data-testid^="new-session-row-"] > kbd', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-note", selector: "#new-session-list > p" }], "session-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }], "tab-drag": [{ name: "tab-drag-layer", selector: '[data-testid="tab-drag-layer"]' }, { name: "tab-drag-pane", selector: '[data-testid="tab-drag-layer"] > div.bg-surface-1\\/30' }, { name: "tab-drop-zone", selector: '[data-testid="tab-drop-zone"]', key: { self: !0, attr: "data-zone" } }, { name: "tab-drop-label", selector: '[data-testid="tab-drop-zone"] > span' }, { name: "tab-drag-ghost", selector: '[data-testid="tab-drag-ghost"]' }], start: [{ name: "start-panel", selector: '[data-testid="no-session-panel"], [data-testid="cli-start-panel"]' }, { name: "start-column", selector: '[data-testid$="-panel"] > div' }, { name: "start-logo", selector: '[data-testid="no-session-panel"] img' }, { name: "start-name", selector: '[data-testid$="-panel"] h1, [data-testid="no-session-panel"] h1, [data-testid="no-session-panel"] h2' }, { name: "start-hint", selector: '[data-testid$="-panel"] p' }, { name: "start-target", selector: '[data-testid="workspace-start-target"], [data-testid="cli-start-target"]' }, { name: "start-action", selector: '[data-testid="home-add-project"], [data-testid="no-session-create"], [data-testid^="workspace-start-"]:not([data-testid="workspace-start-target"]), [data-testid^="cli-start-agent-"]', key: { self: !0, attr: "data-testid" } }, { name: "start-status", selector: '[role="status"], [role="alert"]' }, { name: "start-status-action", selector: '[role="status"] > button, [role="alert"] > button' }, { name: "start-link", selector: '[data-testid$="-panel"] button.text-subtext-0' }, { name: "start-shortcut-row", selector: '[data-testid="no-session-panel"] dl > div' }, { name: "start-shortcut-label", selector: '[data-testid="no-session-panel"] dl dt' }, { name: "start-shortcut-key", selector: '[data-testid="no-session-panel"] dl kbd' }], "folder-browser": [{ name: "folder-browser", selector: '[data-testid="dir-browser"]' }, { name: "folder-browser-mode-toggle", selector: '[data-testid="dir-browser-mode-toggle"]' }, { name: "folder-browser-up", selector: '[data-testid="dir-browser-up"]' }, { name: "folder-browser-crumbs", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1' }, { name: "folder-browser-crumb", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1 button' }, { name: "folder-browser-filter", selector: '[data-testid="dir-browser-filter"]' }, { name: "folder-browser-list", selector: '[data-testid="dir-browser"] div.overflow-y-auto' }, { name: "folder-browser-entry", selector: '[data-testid^="dir-browser-entry-"]', key: { self: !0, attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-entry-name", selector: '[data-testid^="dir-browser-entry-"] > span:first-child', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-git", selector: '[data-testid^="dir-browser-entry-"] > span:last-child:not(:first-child)', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-note", selector: '[data-testid="dir-browser"] div.overflow-y-auto > div' }, { name: "folder-browser-use", selector: '[data-testid="dir-browser-use"]' }, { name: "folder-browser-path-input", selector: '[data-testid="project-path-input"]' }], instructions: [{ name: "instructions-scrim", selector: "body > div.fixed.inset-0" }, { name: "instructions-panel", selector: '[data-testid="instructions-dialog"]' }, { name: "instructions-title", selector: '[data-testid="instructions-dialog"] > h2' }, { name: "instructions-intro", selector: '[data-testid="instructions-dialog"] > p' }, { name: "instructions-label", selector: '[data-testid="instructions-dialog"] > label > span:first-child' }, { name: "instructions-count", selector: '[data-testid="instructions-count"]' }, { name: "instructions-text", selector: '[data-testid="instructions-text"]' }, { name: "instructions-folders", selector: '[data-testid="instructions-folders"]' }, { name: "instructions-error", selector: '[data-testid="instructions-error"]' }, { name: "instructions-cancel", selector: '[data-testid="instructions-dialog"] > div.flex.justify-end > button:first-child' }, { name: "instructions-save", selector: '[data-testid="instructions-save"]' }], memory: [{ name: "memory-scrim", selector: "body > div.fixed.inset-0", key: { self: !0, attr: "data-testid" } }, { name: "memory-panel", selector: '[data-testid="memory-dialog"]' }, { name: "memory-title", selector: '[data-testid="memory-dialog"] > h2' }, { name: "memory-intro", selector: '[data-testid="memory-dialog"] > p' }, { name: "memory-caps", selector: '[data-testid="memory-caps"]' }, { name: "memory-new", selector: '[data-testid="memory-new"]' }, { name: "memory-enabled", selector: '[data-testid="memory-enabled"]' }, { name: "memory-enabled-label", selector: '[data-testid="memory-dialog"] > label.flex > span' }, { name: "memory-note", selector: '[data-testid="memory-dialog"] > span.text-subtext-0' }, { name: "memory-row", selector: '[data-testid^="memory-row-"]', key: { self: !0, attr: "data-testid", strip: "memory-row-" } }, { name: "memory-open", selector: '[data-testid^="memory-open-"]', key: { self: !0, attr: "data-testid", strip: "memory-open-" } }, { name: "memory-file-title", selector: '[data-testid^="memory-row-"] button > span:first-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-summary", selector: '[data-testid^="memory-row-"] button > span.truncate', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-meta", selector: '[data-testid^="memory-row-"] button > span:last-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-delete", selector: '[data-testid^="memory-delete-"]', key: { self: !0, attr: "data-testid", strip: "memory-delete-" } }, { name: "memory-error", selector: '[data-testid="memory-error"]' }, { name: "memory-close", selector: '[data-testid="memory-dialog"] > div.flex.justify-end > button' }, { name: "memory-file-name", selector: '[data-testid="memory-file-name"]' }, { name: "memory-name", selector: '[data-testid="memory-name"]' }, { name: "memory-count", selector: '[data-testid="memory-count"]' }, { name: "memory-text", selector: '[data-testid="memory-text"]' }, { name: "memory-conflict", selector: '[data-testid="memory-conflict"]' }, { name: "memory-reload", selector: '[data-testid="memory-reload"]' }, { name: "memory-back", selector: '[data-testid="memory-back"]' }, { name: "memory-save", selector: '[data-testid="memory-save"]' }, { name: "memory-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "memory-confirm-message", selector: ".confirm-dialog__message" }], storage: [{ name: "storage-scrim", selector: "body > div.fixed.inset-0", key: { self: !0, attr: "data-testid" } }, { name: "storage-panel", selector: '[data-testid="storage-dialog"]' }, { name: "storage-title", selector: '[data-testid="storage-dialog"] > h2' }, { name: "storage-intro", selector: '[data-testid="storage-dialog"] > p' }, { name: "storage-summary", selector: '[data-testid="storage-summary"] > span' }, { name: "storage-scan", selector: '[data-testid="storage-scan"]' }, { name: "storage-cancel", selector: '[data-testid="storage-cancel"]' }, { name: "storage-list", selector: '[data-testid="storage-list"]' }, { name: "storage-group", selector: '[data-testid^="storage-group-toggle-"]', key: { self: !0, attr: "data-testid", strip: "storage-group-toggle-" } }, { name: "storage-group-tick", selector: '[data-testid^="storage-group-tick-"]', key: { self: !0, attr: "data-testid", strip: "storage-group-tick-" } }, { name: "storage-row", selector: '[data-testid^="storage-row-"]', key: { self: !0, attr: "data-testid", strip: "storage-row-" } }, { name: "storage-tick", selector: '[data-testid^="storage-tick-"]', key: { self: !0, attr: "data-testid", strip: "storage-tick-" } }, { name: "storage-row-label", selector: '[data-testid^="storage-row-"] > span > span:first-child > span:first-child', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-row-size", selector: '[data-testid^="storage-row-"] > span > span:first-child > span:last-child', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-row-path", selector: '[data-testid^="storage-row-"] > span > span:nth-child(2) > span:first-child', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-lock", selector: '[data-testid^="storage-lock-"]', key: { self: !0, attr: "data-testid", strip: "storage-lock-" } }, { name: "storage-warning", selector: '[data-testid^="storage-warning-"]', key: { self: !0, attr: "data-testid", strip: "storage-warning-" } }, { name: "storage-row-error", selector: '[data-testid^="storage-row-"] [role="alert"]', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-freed", selector: '[data-testid="storage-freed"]' }, { name: "storage-not-scanned", selector: '[data-testid="storage-not-scanned"]' }, { name: "storage-permissions", selector: '[data-testid="storage-permissions"]' }, { name: "storage-close", selector: '[data-testid="storage-dialog"] > div.flex.justify-end > button:first-child' }, { name: "storage-delete", selector: '[data-testid="storage-delete"]' }, { name: "storage-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "storage-confirm-message", selector: ".confirm-dialog__message" }, { name: "storage-confirm-paths", selector: '[data-testid="storage-confirm-paths"]' }, { name: "storage-confirm-warning", selector: '[data-testid^="storage-confirm-warning-"]', key: { self: !0, attr: "data-testid", strip: "storage-confirm-warning-" } }], worktree: [{ name: "worktree-plus", selector: '[data-testid^="worktree-menu-"]' }, { name: "worktree-popover", selector: '[role="dialog"][aria-label="Git worktrees"]' }, { name: "worktree-heading", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:first-child' }, { name: "worktree-project", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:last-child' }, { name: "worktree-list", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto' }, { name: "worktree-note", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto > div:not(.worktree-menu__entry)' }, { name: "worktree-entry", selector: '[data-testid^="worktree-entry-"]', key: { self: !0, attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-branch", selector: ".worktree-menu__entry-branch", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-badge", selector: '[data-testid^="worktree-entry-"] .worktree-menu__entry-branch > span', key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-path", selector: ".worktree-menu__entry-path", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-open", selector: '[data-testid^="worktree-open-"]', key: { self: !0, attr: "data-testid", strip: "worktree-open-" } }, { name: "worktree-remove", selector: '[data-testid^="worktree-remove-"]', key: { self: !0, attr: "data-testid", strip: "worktree-remove-" } }, { name: "worktree-error", selector: '[data-testid="worktree-error"]' }, { name: "worktree-new", selector: '[data-testid="worktree-new"]' }, { name: "worktree-name-input", selector: '[data-testid="worktree-name-input"]' }, { name: "worktree-start-input", selector: '[data-testid="worktree-start-input"]' }, { name: "worktree-branch-input", selector: '[data-testid="worktree-branch-input"]' }, { name: "worktree-parent-select", selector: '[data-testid="worktree-parent-select"]' }, { name: "worktree-new-branch", selector: '[data-testid="worktree-new-branch"]' }, { name: "worktree-path-input", selector: '[data-testid="worktree-path-input"]' }, { name: "worktree-agent-select", selector: '[data-testid="worktree-agent-select"]' }, { name: "worktree-create-cancel", selector: '[data-testid="worktree-create-cancel"]' }, { name: "worktree-create-submit", selector: '[data-testid="worktree-create-submit"]' }, { name: "worktree-setup-edit", selector: '[data-testid="worktree-setup-edit"]' }, { name: "worktree-run-setup", selector: '[data-testid="worktree-run-setup"]' }, { name: "worktree-setup-command", selector: '[data-testid="worktree-setup-command"]' }, { name: "worktree-setup-folder", selector: '[data-testid="worktree-setup-folder"]' }, { name: "worktree-setup-input", selector: '[data-testid="worktree-setup-input"]' }, { name: "worktree-setup-agents", selector: '[data-testid="worktree-setup-agents"]' }, { name: "worktree-setup-cancel", selector: '[data-testid="worktree-setup-cancel"]' }, { name: "worktree-setup-save", selector: '[data-testid="worktree-setup-save"]' }, { name: "worktree-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "worktree-confirm-message", selector: ".confirm-dialog__message" }, { name: "worktree-confirm-accept", selector: '[data-testid="confirm-accept"]' }, { name: "worktree-confirm-cancel", selector: '[data-testid="confirm-cancel"]' }], "terminal-search": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "term-search", selector: '[data-testid="term-search"]' }, { name: "term-search-input", selector: '[data-testid="term-search-input"]' }, { name: "term-search-button", selector: '[data-testid="term-search"] > button', key: { self: !0, attr: "title" } }], "agent-control": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "agent-control-chip", selector: '[data-testid="agent-control-chip"]' }, { name: "agent-control-label", selector: '[data-testid="agent-control-chip"] > span' }, { name: "agent-control-button", selector: '[data-testid="agent-control-chip"] > button' }, { name: "agent-control-error", selector: ".terminal__cli-error" }, { name: "agent-control-ended", selector: ".terminal__exited", key: { self: !0, attr: "data-testid" } }, { name: "agent-control-ended-text", selector: ".terminal__exited-text" }, { name: "agent-control-ended-button", selector: ".terminal__exited-actions > button", key: { self: !0, attr: "data-testid" } }], "phone-size": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "phone-size-notice", selector: '[data-testid="phone-size-notice"]' }, { name: "phone-size-chip", selector: '[data-testid="phone-size-chip"]' }, { name: "phone-size-heading", selector: '[data-testid="phone-size-notice"] span.font-semibold' }, { name: "phone-size-text", selector: '[data-testid="phone-size-notice"] span:not(.font-semibold)' }, { name: "phone-size-fold", selector: '[aria-label="Keep phone size and hide this"]' }, { name: "phone-size-button", selector: '[data-testid="phone-size-notice"] div.flex.flex-wrap > button, [data-testid="phone-size-chip"] > button' }], window: [{ name: "sidebar-card", selector: '[data-testid="sidebar-card"]' }, { name: "main-card", selector: '[data-testid="main-card"]' }, { name: "tools-card", selector: '[data-testid="tools-card"]' }, { name: "sidebar-toggle", selector: '[data-testid="sidebar-collapse-toggle"]' }, { name: "drawer-toggle", selector: '[data-testid="workspace-tools-toggle"]' }, { name: "resize-sidebar", selector: '[data-testid="resize-sidebar"]' }, { name: "resize-tools", selector: '[data-testid="resize-tools"]' }, { name: "tools-tab", selector: 'nav[aria-label="Files, Git and Browser"] > button' }, { name: "status-bar", selector: "footer.status-bar" }], settings: [{ name: "settings-modal", selector: '[data-testid="settings-modal"]' }, { name: "settings-nav-card", selector: '[data-testid="settings-modal"] > nav' }, { name: "settings-close", selector: '[data-testid="settings-close"]' }, { name: "settings-nav", selector: 'nav [data-testid^="settings-nav-"]', key: { self: !0, attr: "data-testid", strip: "settings-nav-" } }, { name: "settings-main-card", selector: '[data-testid="settings-modal"] > main' }, { name: "settings-search", selector: '[data-testid="settings-search"]' }, { name: "settings-title", selector: '[data-testid="settings-modal"] > main h1' }, { name: "settings-body", selector: '[data-testid="settings-modal"] .settings-modal__body' }, { name: "settings-group-title", selector: '[data-testid="settings-modal"] > main h3' }, { name: "settings-group-card", selector: '[data-testid="settings-modal"] > main section > div.rounded-ui' }, { name: "settings-row", selector: '[data-testid="settings-modal"] [data-setting-row]' }, { name: "settings-row-title", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:first-child' }, { name: "settings-row-description", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:nth-child(2)' }, { name: "settings-result-title", selector: '[data-testid^="settings-result-"] > h2' }], files: [{ name: "files-explorer", selector: '[data-testid="workspace-files-view"]' }, { name: "files-tree", selector: '[data-testid="workspace-file-tree-scroll"]' }, { name: "files-refresh", selector: '[aria-label="Refresh file tree"]' }, { name: "files-entry", selector: '[data-testid^="workspace-file-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-icon", selector: '[data-testid^="workspace-file-entry-"] > svg[data-file-icon]', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-name", selector: '[data-testid^="workspace-file-entry-"] > span.flex-1', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-pane", selector: '[data-testid="workspace-file-pane"]' }, { name: "files-file-title", selector: ".workspace-files__file-title > span:first-child" }, { name: "files-dirty", selector: '.workspace-files__file-title > span[title="Unsaved changes"]' }, { name: "files-ask-agent", selector: '[data-testid="workspace-file-ask-agent"]' }, { name: "files-ask-agent-label", selector: '[data-testid="workspace-file-ask-agent"]', textRange: !0 }, { name: "files-save", selector: ".workspace-files__save" }, { name: "files-markdown-view", selector: '[aria-label="Markdown view"]' }, { name: "files-markdown-preview-button", selector: '[aria-label="Markdown view"] > button:last-child' }, { name: "files-markdown-preview", selector: '[data-testid="workspace-markdown-preview"]' }, { name: "files-conflict", selector: '[data-testid="workspace-file-conflict"]' }, { name: "files-conflict-title", selector: '[data-testid="workspace-file-conflict"] > strong' }, { name: "files-conflict-action", selector: '[data-testid="workspace-file-conflict"] button' }, { name: "files-editor", selector: '[data-testid="workspace-file-editor-area"]' }, { name: "editor-text", selector: '[data-testid="workspace-file-editor-area"] .cm-scroller' }, { name: "files-asset", selector: '[data-testid="workspace-file-asset"]' }, { name: "files-asset-header", selector: '[data-testid="workspace-file-asset"] > header' }, { name: "files-asset-title", selector: '[data-testid="workspace-file-asset"] > header > strong' }, { name: "files-image-viewer", selector: '[data-testid="workspace-image-viewer"]' }, { name: "files-image-toolbar", selector: '[data-testid="workspace-image-viewer"] > [role="toolbar"]' }, { name: "files-image-status", selector: '[data-testid="workspace-image-info"]' }], review: [{ name: "review-root", selector: '[data-testid="workspace-git-review"]' }, { name: "git-refresh", selector: '[data-testid="git-refresh"]' }, { name: "git-header", selector: '[data-testid="git-header"]' }, { name: "git-status-pill", selector: '[data-testid="git-status-pill"]' }, { name: "git-open-tab", selector: '[data-testid="git-open-tab"]' }, { name: "git-toolbar", selector: '[data-testid="git-toolbar"]' }, { name: "git-diff-target", selector: '[data-testid="git-diff-target"]' }, { name: "git-turn-session", selector: '[data-testid="git-turn-session"]' }, { name: "git-status", selector: '[data-testid="git-status"]' }, { name: "git-change", selector: '[data-testid^="git-change-"]', key: { self: !0, attr: "data-testid", strip: "git-change-" } }, { name: "git-dir", selector: '[data-testid^="git-dir-"]', key: { self: !0, attr: "data-testid", strip: "git-dir-" } }, { name: "git-rail-toggle", selector: '[data-testid="git-rail-toggle"]' }, { name: "git-changes", selector: '[role="tree"][aria-label="Changed paths"]' }, { name: "git-diff", selector: '[data-testid="git-diff"]' }, { name: "git-diff-empty", selector: '[data-testid="git-diff-empty"]' }, { name: "git-file-header", selector: '[data-testid="git-diff"] article > header' }, { name: "git-hunk-header", selector: '[data-testid="git-diff"] section > div:first-child' }, { name: "git-diff-line", selector: '[data-testid="git-diff-line"]' }, { name: "git-line-comments", selector: '[data-testid="git-line-comments"]' }, { name: "git-comment-composer", selector: '[data-testid="git-comment-composer"]' }], chat: [{ name: "chat-root", selector: '[data-testid="native-cli-chat"]' }, { name: "chat-list", selector: ".chat__list" }, { name: "chat-empty", selector: ".chat__list > div > p" }, { name: "chat-user", selector: ".message--user" }, { name: "chat-assistant", selector: ".message--assistant" }, { name: "chat-markdown", selector: '[data-testid="chat-markdown"]' }, { name: "chat-run", selector: '[data-testid="native-cli-run"]' }, { name: "chat-run-summary", selector: '[data-testid="native-cli-run"] > summary' }, { name: "chat-run-label", selector: '[data-testid="native-cli-run"] > summary', textRange: !0 }, { name: "chat-run-step", selector: '[data-testid="native-cli-run"] [data-native-step]' }, { name: "chat-diff-card", selector: '[data-testid="native-cli-diff-card"]' }, { name: "chat-diff-toggle", selector: '[data-testid="native-cli-diff-card"] button[aria-expanded]' }, { name: "chat-diff-rows", selector: '[data-testid="native-cli-diff-rows"]' }, { name: "chat-diff-row", selector: '[data-testid="native-cli-diff-rows"] > div' }, { name: "chat-turn-rollup", selector: '[data-testid="native-cli-turn-rollup"]' }, { name: "chat-changed-files", selector: '[data-testid="native-cli-changed-files"]' }, { name: "chat-changed-file", selector: '[data-testid="native-cli-changed-files"] summary' }, { name: "chat-now", selector: '[data-testid="native-cli-now"]' }, { name: "chat-working", selector: '[data-testid="native-cli-working"]' }, { name: "chat-request", selector: '[data-testid="native-cli-request"]' }, { name: "chat-request-detail", selector: '[data-testid="native-cli-request-detail"]' }, { name: "chat-request-option", selector: '[data-testid^="native-cli-request-option-"]', key: { self: !0, attr: "data-testid", strip: "native-cli-request-option-" } }, { name: "chat-outbox", selector: "[data-native-outbox]" }, { name: "chat-sender-card", selector: '[data-testid="native-cli-sender-card"]' }, { name: "chat-sender-title", selector: '[data-testid="native-cli-sender-title"]' }, { name: "chat-sender-preview", selector: '[data-testid="native-cli-sender-preview"]' }, { name: "chat-sender-body", selector: '[data-testid="native-cli-sender-body"]' }, { name: "chat-rail", selector: '[data-testid="native-cli-rail"]' }, { name: "chat-rail-tick", selector: '[data-testid="native-cli-rail"] > button' }, { name: "chat-find", selector: '[data-testid="native-cli-find"]' }, { name: "chat-find-field", selector: '[aria-label="Find in chat"]' }, { name: "chat-find-count", selector: '[data-testid="native-cli-find-count"]' }, { name: "chat-chips", selector: '[data-testid="native-cli-chips"]' }, { name: "chat-tasks", selector: '[data-testid="native-cli-tasks"]' }, { name: "chat-tasks-chip", selector: '[data-testid="native-cli-tasks-chip"]' }, { name: "chat-decisions-chip", selector: '[data-testid="native-cli-decisions-chip"]' }, { name: "chat-control-bar", selector: '[data-testid="native-cli-control-bar"]' }, { name: "chat-composer-box", selector: ".chat__input" }, { name: "chat-composer", selector: '[data-testid="native-cli-composer"]' }, { name: "chat-add", selector: '[data-testid="native-cli-add"]' }, { name: "chat-add-menu", selector: '[role="menu"][aria-label="Add to message"]' }, { name: "chat-add-item", selector: '[role="menu"][aria-label="Add to message"] > button', key: { self: !0, attr: "data-testid", strip: "native-cli-add-" } }, { name: "chat-folder", selector: '[data-testid="native-cli-folder"]' }, { name: "chat-mode", selector: '[data-testid="native-cli-permission-mode"]' }, { name: "chat-model", selector: ".native-cli-chat__model" }, { name: "chat-context", selector: '[data-testid="native-cli-context"]' }, { name: "chat-send", selector: '.chat__input button[type="submit"]' }, { name: "chat-menu", selector: '[data-testid="native-cli-menu"]' }, { name: "chat-menu-option", selector: '[data-testid="native-cli-menu"] > [role="option"]' }] };
export {
  b_ as NAMED_ELEMENTS,
  Cb as React,
  fv as SCHEMA,
  h_ as SCROLL_AREAS,
  p_ as STYLE_KEYS,
  g_ as describeToGpui,
  u_ as jsxRuntime,
  d_ as mount,
  f_ as reactDom,
  m_ as sdk
};
