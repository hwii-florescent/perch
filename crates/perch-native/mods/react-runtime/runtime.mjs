function Dc(n, a) {
  for (var i = 0; i < a.length; i++) {
    const r = a[i];
    if (typeof r != "string" && !Array.isArray(r)) {
      for (const s in r)
        if (s !== "default" && !(s in n)) {
          const c = Object.getOwnPropertyDescriptor(r, s);
          c && Object.defineProperty(n, s, c.get ? c : {
            enumerable: !0,
            get: () => r[s]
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
const nb = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active", "disabled", "enabled", "checked"]), ab = /* @__PURE__ */ new Set(["not", "is", "where", "has", "nth-child"]), lb = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "root", ...nb]);
function sc(n) {
  return n.replace(/\\(?:([0-9a-fA-F]{1,6})\s?|([\s\S]))/g, (a, i, r) => i ? String.fromCodePoint(parseInt(i, 16)) : r);
}
function ei(n, a) {
  let i = a;
  for (; i < n.length; ) {
    const r = n[i];
    if (r === "\\") {
      i += 2;
      continue;
    }
    if (/[A-Za-z0-9_\- -￿]/.test(r)) {
      i++;
      continue;
    }
    break;
  }
  if (i === a) throw new he(`expected a name at ${a} in ${JSON.stringify(n)}`);
  return [sc(n.slice(a, i)), i];
}
function ib(n, a) {
  let i = 1;
  for (let r = a; r < n.length; r++) {
    const s = n[r];
    if (s === "\\") {
      r++;
      continue;
    }
    if (s === '"' || s === "'") {
      if (r = n.indexOf(s, r + 1), r < 0) break;
      continue;
    }
    if (s === "(") i++;
    else if (s === ")" && --i === 0) return r;
  }
  throw new he(`unbalanced parenthesis in ${JSON.stringify(n)}`);
}
function Bc(n) {
  const a = [];
  let i = 0, r = 0;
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
    c === "(" || c === "[" ? i++ : c === ")" || c === "]" ? i-- : c === "," && i === 0 && (a.push(n.slice(r, s).trim()), r = s + 1);
  }
  return a.push(n.slice(r).trim()), a.filter(Boolean);
}
function rb(n, a) {
  const i = { tag: null, id: null, classes: [], attrs: [], pseudos: [], pseudoElement: null };
  let r = !1;
  for (; a < n.length; ) {
    const s = n[a];
    if (s === "*") {
      i.tag = "*", a++, r = !0;
      continue;
    }
    if (s === ".") {
      const [c, f] = ei(n, a + 1);
      i.classes.push(c), a = f, r = !0;
      continue;
    }
    if (s === "#") {
      const [c, f] = ei(n, a + 1);
      i.id = c, a = f, r = !0;
      continue;
    }
    if (s === "[") {
      const c = n.indexOf("]", a);
      if (c < 0) throw new he(`unclosed [ in ${JSON.stringify(n)}`);
      const f = n.slice(a + 1, c).trim(), d = /^([^\s~^$*|=]+)\s*(?:([~^$*|]?=)\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^\s"'\]]+)))?\s*(i)?$/.exec(f);
      if (!d) throw new he(`cannot read the attribute selector [${f}]`);
      const p = d[3] ?? d[4] ?? d[5];
      i.attrs.push({ name: sc(d[1]).toLowerCase(), op: d[2] ?? null, value: p === void 0 ? null : sc(p) }), a = c + 1, r = !0;
      continue;
    }
    if (s === ":") {
      if (n[a + 1] === ":") {
        const [p, b] = ei(n, a + 2), y = p.toLowerCase();
        if (y !== "before" && y !== "after") throw new he(`::${y} is not supported`);
        if (i.pseudoElement = y, a = b, r = !0, a < n.length && !/[\s>]/.test(n[a])) throw new he(`nothing may follow ::${y} in ${JSON.stringify(n)}`);
        break;
      }
      const [c, f] = ei(n, a + 1);
      a = f;
      const d = c.toLowerCase();
      if ((d === "before" || d === "after") && n[a] !== "(") {
        if (i.pseudoElement = d, r = !0, a < n.length && !/[\s>]/.test(n[a])) throw new he(`nothing may follow :${d} in ${JSON.stringify(n)}`);
        break;
      }
      if (n[a] === "(") {
        if (!ab.has(d)) throw new he(`:${d}() is not supported`);
        const p = ib(n, a + 1), b = n.slice(a + 1, p).trim();
        if (a = p + 1, d === "nth-child") {
          if (!/^\d+$/.test(b)) throw new he(`:nth-child(${b}) is not supported (only a number)`);
          i.pseudos.push({ name: d, n: Number(b) });
        } else {
          const y = Bc(b).map(Hc);
          if (d === "has" && y.some((g) => g.length !== 1)) throw new he(`:has(${b}) is not supported (only a compound selector)`);
          i.pseudos.push({ name: d, list: y });
        }
      } else {
        if (!lb.has(d)) throw new he(`:${d} is not supported`);
        i.pseudos.push({ name: d });
      }
      r = !0;
      continue;
    }
    if (/[A-Za-z_\-\\]/.test(s) && !r) {
      const [c, f] = ei(n, a);
      i.tag = c.toLowerCase(), a = f, r = !0;
      continue;
    }
    break;
  }
  if (!r) throw new he(`empty compound selector at ${a} in ${JSON.stringify(n)}`);
  return [i, a];
}
function Hc(n) {
  const a = [];
  let i = 0, r = null;
  for (n = n.trim(); i < n.length; ) {
    const [s, c] = rb(n, i);
    if (a.at(-1)?.compound.pseudoElement) throw new he(`::${a.at(-1).compound.pseudoElement} must end ${JSON.stringify(n)}`);
    a.push({ compound: s, combinator: r }), i = c;
    let f = !1;
    for (; n[i] === " " || n[i] === `
` || n[i] === "	"; )
      i++, f = !0;
    if (i >= n.length) break;
    const d = n[i];
    if (d === ">")
      for (r = ">", i++; n[i] === " "; ) i++;
    else {
      if (d === "+" || d === "~") throw new he(`the ${d} combinator is not supported`);
      if (f) r = " ";
      else throw new he(`unexpected ${JSON.stringify(d)} in ${JSON.stringify(n)}`);
    }
  }
  if (!a.length) throw new he("empty selector");
  return a;
}
const Df = /* @__PURE__ */ new Map();
function as(n) {
  let a = Df.get(n);
  return a || (a = Bc(n).map(Hc), Df.set(n, a)), a;
}
function ep(n) {
  const a = [0, 0, 0], i = (r) => {
    a[0] += r[0], a[1] += r[1], a[2] += r[2];
  };
  for (const { compound: r } of n) {
    r.id && a[0]++, a[1] += r.classes.length + r.attrs.length, r.tag && r.tag !== "*" && a[2]++, r.pseudoElement && a[2]++;
    for (const s of r.pseudos)
      if (s.name !== "where")
        if (s.list) {
          const c = s.list.map(ep).sort((f, d) => d[0] - f[0] || d[1] - f[1] || d[2] - f[2])[0];
          i(c);
        } else a[1]++;
  }
  return a;
}
function sb(n, { name: a, op: i, value: r }) {
  const s = n.getAttribute(a);
  if (s == null) return !1;
  if (i === null) return !0;
  switch (i) {
    case "=":
      return s === r;
    case "^=":
      return r !== "" && s.startsWith(r);
    case "$=":
      return r !== "" && s.endsWith(r);
    case "*=":
      return r !== "" && s.includes(r);
    case "~=":
      return s.split(/\s+/).includes(r);
    case "|=":
      return s === r || s.startsWith(`${r}-`);
    default:
      return !1;
  }
}
function wr(n) {
  return n.parentElement ? n.parentElement.children : [n];
}
function np(n, a) {
  for (const i of n.children) if (a(i) || np(i, a)) return !0;
  return !1;
}
function ap(n, a, i, r) {
  if ((a.pseudoElement ?? null) !== (r ? i.pseudo ?? null : null) || a.tag && a.tag !== "*" && n.tagName !== a.tag || a.id && n.getAttribute("id") !== a.id) return !1;
  if (a.classes.length) {
    const s = n.classSet ?? new Set(n.classList ?? []);
    for (const c of a.classes) if (!s.has(c)) return !1;
  }
  for (const s of a.attrs) if (!sb(n, s)) return !1;
  for (const s of a.pseudos)
    switch (s.name) {
      case "first-child":
        if (wr(n)[0] !== n) return !1;
        break;
      case "only-child":
        if (wr(n).length !== 1) return !1;
        break;
      case "last-child": {
        const c = wr(n);
        if (c[c.length - 1] !== n) return !1;
        break;
      }
      case "nth-child":
        if (wr(n).indexOf(n) !== s.n - 1) return !1;
        break;
      case "root":
        if (!n.isDocumentRoot) return !1;
        break;
      case "not":
        if (s.list.some((c) => gl(n, c, i, r))) return !1;
        break;
      case "has":
        if (n.watchesDescendants = !0, !s.list.some(([{ compound: c }]) => np(n, (f) => ap(f, c, i, !1)))) return !1;
        break;
      case "is":
      case "where":
        if (!s.list.some((c) => gl(n, c, i, r))) return !1;
        break;
      default:
        if (!i.state || !i.state(n, s.name, r)) return !1;
    }
  return !0;
}
function gl(n, a, i, r = !0) {
  const s = (c, f, d) => {
    const { compound: p, combinator: b } = a[f];
    if (!ap(c, p, i, d)) return !1;
    if (f === 0) return !0;
    if (b === ">") return !!c.parentElement && s(c.parentElement, f - 1, !1);
    for (let y = c.parentElement; y; y = y.parentElement) if (s(y, f - 1, !1)) return !0;
    return !1;
  };
  return s(n, a.length - 1, r);
}
function ob(n, a, i = {}) {
  return (typeof a == "string" ? as(a) : a).some((s) => gl(n, s, i));
}
function oc(n, a, i = {}) {
  return gl(n, a, i);
}
function mi(n, a, i = {}) {
  const r = as(a), s = [], c = (f) => {
    for (const d of f.children)
      r.some((p) => gl(d, p, i)) && s.push(d), c(d);
  };
  return c(n), s;
}
function lp(n, a, i = {}) {
  const r = as(a);
  for (let s = n; s; s = s.parentElement) if (r.some((c) => gl(s, c, i))) return s;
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
let cb = 1;
class cc {
  constructor(a = 0, i = 0, r = 0, s = 0) {
    this.x = a, this.y = i, this.width = r, this.height = s;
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
class Uc {
  constructor() {
    this.listeners = [];
  }
  addEventListener(a, i, r) {
    const s = r === !0 || !!r?.capture;
    this.listeners.some((c) => c.type === a && c.listener === i && c.capture === s) || this.listeners.push({ type: a, listener: i, capture: s });
  }
  removeEventListener(a, i, r) {
    const s = r === !0 || !!r?.capture;
    this.listeners = this.listeners.filter((c) => !(c.type === a && c.listener === i && c.capture === s));
  }
}
let ub = 0;
const Dr = () => ++ub;
class ls {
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
class se extends Uc {
  constructor(a, i = {}, r = null) {
    super(), this.nodeType = 1, this.id = `n${cb++}`, this.tagName = a.toLowerCase(), this.props = i, this.childNodes = [], this.parentNode = null, this.ownerDocument = r, this.hidden = !1, this.state = { hover: !1, focus: !1, active: !1 }, this.bounds = null, this.version = 0, this.attrStamp = 0, this.stamp = 0;
  }
  /** Its props, attributes or state changed. */
  touch() {
    this.version++, this.attrStamp = Dr(), this.mark();
  }
  /** Its interaction `states` changed (`focus`, `hover`, ...): it is styled again, and what lies below it only when a
   * rule may read those states on it (`readsStateAbove`, given by the renderer). A focus moving into a long list
   * then restyles the few elements on its way, not every row that reads an ancestor's class. */
  touchState(a) {
    this.version++, (!dc || dc(this, a)) && (this.attrStamp = Dr()), this.mark();
  }
  /** Its subtree changed: it and its ancestors are described again (their styles are kept unless they changed). */
  mark() {
    const a = Dr();
    for (let i = this; i instanceof se; i = i.parentNode) i.stamp = a;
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
      const i = a.split(/\s+/).filter(Boolean);
      this.classCache = { name: a, list: i, set: new Set(i) };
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
    for (const [i, r] of Object.entries(this.props))
      i.startsWith("data-") && r != null && r !== !1 && (a[i.slice(5).replace(/-([a-z])/g, (s, c) => c.toUpperCase())] = String(r));
    return a;
  }
  /** The DOM attribute React would write for `name`, or null. */
  getAttribute(a) {
    const i = this.props;
    if (a === "class") return this.className || null;
    if (a === "id") return i.id != null ? String(i.id) : null;
    if (a === "style") return null;
    if (a === "open" && this.tagName === "details") return this.open ? "" : null;
    const s = i[a === "for" ? "htmlFor" : a === "tabindex" ? "tabIndex" : a];
    return s == null || typeof s == "function" ? null : typeof s == "boolean" ? a.startsWith("aria-") || a.startsWith("data-") ? String(s) : s ? "" : null : String(s);
  }
  hasAttribute(a) {
    return this.getAttribute(a) !== null;
  }
  appendChild(a) {
    return a.parentNode && a.parentNode.removeChild(a), a.parentNode = this, this.childNodes.push(a), this.touchWatchers(), a;
  }
  insertBefore(a, i) {
    a.parentNode && a.parentNode.removeChild(a);
    const r = this.childNodes.indexOf(i);
    return a.parentNode = this, r < 0 ? this.childNodes.push(a) : this.childNodes.splice(r, 0, a), this.touchWatchers(), a;
  }
  removeChild(a) {
    const i = this.childNodes.indexOf(a);
    return i >= 0 && this.childNodes.splice(i, 1), a.parentNode = null, this.touchWatchers(), a;
  }
  contains(a) {
    for (let i = a; i; i = i.parentNode) if (i === this) return !0;
    return !1;
  }
  matches(a) {
    return ob(this, a);
  }
  closest(a) {
    return lp(this, a);
  }
  querySelectorAll(a) {
    return mi(this, a);
  }
  querySelector(a) {
    return mi(this, a)[0] ?? null;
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
  setSelectionRange(a, i) {
    this.selectedAll = a === 0 && i >= this.value.length && i > 0;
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
    const a = this, i = (f) => String(f).startsWith("--") ? String(f) : String(f).replace(/-([a-z])/g, (d, p) => p.toUpperCase()), r = (f) => {
      const d = a.props.style?.[f];
      return d == null || typeof d == "boolean" ? "" : typeof d == "number" && d !== 0 ? `${d}px` : String(d);
    }, s = (f) => a.inline && f in a.inline ? a.inline[f] : r(f), c = (f, d) => {
      const p = d == null ? "" : String(d);
      s(f) !== p && (a.inline ??= {}, p === r(f) ? delete a.inline[f] : a.inline[f] = p, a.touch(), a.ownerDocument?.restyled());
    };
    return this.styleView = new Proxy({}, {
      get: (f, d) => {
        if (typeof d == "string")
          return d === "setProperty" ? (p, b) => c(i(p), b) : d === "removeProperty" ? (p) => {
            const b = s(i(p));
            return c(i(p), ""), b;
          } : d === "getPropertyValue" ? (p) => s(i(p)) : s(d);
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
    return Bf(this);
  }
  /** `outerHTML` without the attributes named in `omit` (by their DOM names), as the web's drag strips its copy. */
  copyMarkup(a = []) {
    return Bf(this, a);
  }
}
const ip = Symbol("perch.stale-layout"), rp = 3;
let Br = !1;
function sp(n) {
  return () => {
    let a, i = !1;
    const r = (s) => {
      const c = Br;
      Br = s < rp;
      try {
        a = n();
      } catch (f) {
        const d = f?.[ip];
        if (!d) throw f;
        d.retries.push(() => {
          i || r(s + 1);
        });
      } finally {
        Br = c;
      }
    };
    return r(0), () => {
      i = !0, typeof a == "function" && a();
    };
  };
}
const uc = "perch-dom:", db = /* @__PURE__ */ new Set(["children", "key", "ref", "dangerouslySetInnerHTML"]), fb = { class: "className", for: "htmlFor", tabindex: "tabIndex" };
function Bf(n, a = []) {
  const i = new Set(a.map((s) => fb[s] ?? s)), r = (s) => {
    if (!(s instanceof se)) return { x: s.data, ...s.hidden ? { h: 1 } : {} };
    const c = {};
    for (const [f, d] of Object.entries(s.props))
      db.has(f) || i.has(f) || d == null || typeof d == "function" || typeof d == "symbol" || (c[f] = d);
    return { t: s.tagName, p: c, c: s.childNodes.map(r), ...s.hidden ? { h: 1 } : {} };
  };
  return uc + JSON.stringify(r(n));
}
function mb(n, a) {
  if (typeof n != "string" || !n.startsWith(uc)) return null;
  let i;
  try {
    i = JSON.parse(n.slice(uc.length));
  } catch {
    return null;
  }
  const r = (c) => !!c && typeof c == "object" && !Array.isArray(c), s = (c) => {
    if (!r(c)) throw new Error("not a node");
    let f;
    if (typeof c.x == "string") f = new ls(c.x);
    else {
      if (typeof c.t != "string" || !/^[a-z][a-z0-9-]*$/i.test(c.t) || !r(c.p) || !Array.isArray(c.c)) throw new Error("not an element");
      f = new se(c.t, c.p, a);
      for (const d of c.c) f.appendChild(s(d));
    }
    return f.hidden = c.h === 1, f;
  };
  try {
    return [s(i)];
  } catch {
    return null;
  }
}
class pb {
  observe() {
  }
  unobserve() {
  }
  disconnect() {
  }
}
class hb {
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
  setItem(a, i) {
    this.map.set(a, String(i));
  }
  removeItem(a) {
    this.map.delete(a);
  }
  clear() {
    this.map.clear();
  }
}
let dc = null;
function gb(n) {
  dc = n;
}
function Hf(n) {
  n.touchState(["focus", "focus-visible", "focus-within"]);
  for (let a = n.parentElement; a; a = a.parentElement) a.touchState(["focus-within"]);
}
class bb extends Uc {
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
    const i = this.perch?.bounds;
    if (typeof i != "function" || !this.measureKey) return null;
    a.measured || (a.measured = !0, a.touch(), this.restyled());
    const r = i(this.measureKey(a));
    if (Br && (!r || this.stale?.())) throw { [ip]: this };
    return r ?? null;
  }
  /** An element's `style` was written: the tree is described again once the writing script is done. */
  restyled() {
    this.restyling || (this.restyling = !0, queueMicrotask(() => {
      this.restyling = !1, this.afterCommit?.();
    }));
  }
  focus(a) {
    (this.activeElement !== a || !a.state.focus) && (this.activeElement && this.activeElement !== a && this.blur(this.activeElement), this.activeElement = a, a.state.focus = !0, a.state.pointerFocus = !1, Hf(a), this.restyled()), this.perch?.focused?.(a);
  }
  blur(a) {
    a.state.focus = !1, Hf(a), this.restyled(), this.activeElement === a && (this.activeElement = this.body);
  }
  /** A `scrollTop` write, for the next frame's build of that scroll area (`toGpui` takes it): a new request, so the
   * frame is built again though the tree is unchanged. */
  requestScrollTop(a, i) {
    this.scrollTo = { id: a.id, top: i }, this.restyled();
  }
  scrollTopRequest(a) {
    return this.scrollTo?.id === a ? this.scrollTo.top : void 0;
  }
  querySelectorAll(a) {
    return mi(this.documentElement, a);
  }
  querySelector(a) {
    return this.querySelectorAll(a)[0] ?? null;
  }
  /** The element whose `id` prop is `id` (React's `useId` ids are not selectors). */
  getElementById(a) {
    return mi(this.documentElement, "*").find((i) => i.props?.id === a) ?? null;
  }
}
class vb extends Uc {
  constructor(a, i) {
    super(), this.perch = a, this.document = i, this.location = { get hostname() {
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
    for (const { type: i, listener: r } of [...this.listeners]) i === a.type && r.call(this, a);
    return !0;
  }
  setTimeout(a, i, ...r) {
    return globalThis.setTimeout(a, i, ...r);
  }
  clearTimeout(a) {
    return globalThis.clearTimeout(a);
  }
}
function op(n) {
  return {
    setTimeout: (a, i = 0, ...r) => n.setTimeout(() => a(...r), Math.max(0, Number(i) || 0)),
    clearTimeout: (a) => {
      a != null && n.clearTimeout(a);
    }
  };
}
let yb = class {
  constructor(a) {
    this.type = String(a);
  }
};
const Uf = Symbol.for("perch.react.globals");
function We(n, a, i) {
  Object.defineProperty(n, a, { value: i, configurable: !0, writable: !0, enumerable: !1 });
}
function xb(n, a = globalThis) {
  const i = new bb(n), r = new vb(n, i);
  i.defaultView = r;
  const s = n.storage ?? new hb();
  if (typeof a.setTimeout != "function") {
    if (typeof n.setTimeout != "function") throw new Error("the engine has no setTimeout and the perch host gives none (perch.setTimeout)");
    const d = op(n);
    We(a, "setTimeout", d.setTimeout), We(a, "clearTimeout", d.clearTimeout);
  }
  typeof a.queueMicrotask != "function" && We(a, "queueMicrotask", (d) => {
    Promise.resolve().then(d);
  }), We(a, "requestAnimationFrame", (d) => a.setTimeout(() => d(Date.now()), 0)), We(a, "cancelAnimationFrame", (d) => a.clearTimeout(d));
  const c = { document: i, window: r, localStorage: s, HTMLElement: se, Element: se };
  for (const d of Object.keys(c))
    Object.defineProperty(a, d, { get: () => a[Uf]?.[d], configurable: !0, enumerable: !1 });
  a[Uf] = c, We(a, "DOMRect", cc), We(a, "getComputedStyle", _b), typeof a.CSS?.escape != "function" && We(a, "CSS", { escape: wb }), typeof a.Event != "function" && We(a, "Event", yb), typeof a.ResizeObserver != "function" && We(a, "ResizeObserver", pb);
  const f = a.navigator && typeof a.navigator == "object" ? a.navigator : {};
  if (!f.clipboard && n.clipboard)
    try {
      We(f, "clipboard", n.clipboard);
    } catch {
    }
  return a.navigator || We(a, "navigator", f), { document: i, window: r, globals: c };
}
function wb(n) {
  const a = String(n);
  let i = "";
  for (let r = 0; r < a.length; r++) {
    const s = a.charCodeAt(r);
    s === 0 ? i += "�" : s >= 1 && s <= 31 || s === 127 || s >= 48 && s <= 57 && (r === 0 || r === 1 && a[0] === "-") ? i += `\\${s.toString(16)} ` : r === 0 && a === "-" ? i += "\\-" : s >= 128 || s === 45 || s === 95 || s >= 48 && s <= 57 || s >= 65 && s <= 90 || s >= 97 && s <= 122 ? i += a[r] : i += `\\${a[r]}`;
  }
  return i;
}
function _b(n) {
  const a = n?.ownerDocument?.computed?.(n) ?? {}, i = (r) => {
    const s = a[r];
    return typeof s == "string" || typeof s == "number" ? String(s) : "";
  };
  return new Proxy({}, {
    get: (r, s) => {
      if (typeof s == "string")
        return s === "getPropertyValue" ? (c) => i(String(c)) : i(s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));
    }
  });
}
function fc(n, a = !1) {
  if (!(a ? n?.tagName === "input" && cp(n) : n?.tagName === "button" && !/^(button|reset)$/.test(String(n.props.type ?? "submit")) && !n.props.disabled)) return null;
  for (let r = n.parentElement; r; r = r.parentElement) if (r.tagName === "form") return r;
  return null;
}
const cp = (n) => n?.tagName === "textarea" || n?.tagName === "input" && /^(text|search|url|email|tel|password|number|)$/.test(String(n.props.type ?? ""));
//! Evaluated before anything else in the runtime bundle: React's scheduler reads `setTimeout` and `queueMicrotask`
//! once, when it loads, so an engine without them (QuickJS) gets the host's (`perch.setTimeout`) first.
const qf = globalThis.perch;
if (typeof globalThis.setTimeout != "function" && typeof qf?.setTimeout == "function") {
  const n = op(qf);
  globalThis.setTimeout = n.setTimeout, globalThis.clearTimeout = n.clearTimeout;
}
typeof globalThis.queueMicrotask != "function" && (globalThis.queueMicrotask = (n) => {
  Promise.resolve().then(n);
});
function qc(n) {
  return n && n.__esModule && Object.prototype.hasOwnProperty.call(n, "default") ? n.default : n;
}
function kb(n) {
  if (Object.prototype.hasOwnProperty.call(n, "__esModule")) return n;
  var a = n.default;
  if (typeof a == "function") {
    var i = function r() {
      return this instanceof r ? Reflect.construct(a, arguments, this.constructor) : a.apply(this, arguments);
    };
    i.prototype = a.prototype;
  } else i = {};
  return Object.defineProperty(i, "__esModule", { value: !0 }), Object.keys(n).forEach(function(r) {
    var s = Object.getOwnPropertyDescriptor(n, r);
    Object.defineProperty(i, r, s.get ? s : {
      enumerable: !0,
      get: function() {
        return n[r];
      }
    });
  }), i;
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
var Lf;
function Sb() {
  if (Lf) return yt;
  Lf = 1;
  var n = Symbol.for("react.transitional.element"), a = Symbol.for("react.portal"), i = Symbol.for("react.fragment"), r = Symbol.for("react.strict_mode"), s = Symbol.for("react.profiler"), c = Symbol.for("react.consumer"), f = Symbol.for("react.context"), d = Symbol.for("react.forward_ref"), p = Symbol.for("react.suspense"), b = Symbol.for("react.memo"), y = Symbol.for("react.lazy"), g = Symbol.for("react.activity"), v = Symbol.iterator;
  function k(j) {
    return j === null || typeof j != "object" ? null : (j = v && j[v] || j["@@iterator"], typeof j == "function" ? j : null);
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
  }, z = Object.assign, M = {};
  function G(j, Q, at) {
    this.props = j, this.context = Q, this.refs = M, this.updater = at || T;
  }
  G.prototype.isReactComponent = {}, G.prototype.setState = function(j, Q) {
    if (typeof j != "object" && typeof j != "function" && j != null)
      throw Error(
        "takes an object of state variables to update or a function which returns an object of state variables."
      );
    this.updater.enqueueSetState(this, j, Q, "setState");
  }, G.prototype.forceUpdate = function(j) {
    this.updater.enqueueForceUpdate(this, j, "forceUpdate");
  };
  function E() {
  }
  E.prototype = G.prototype;
  function K(j, Q, at) {
    this.props = j, this.context = Q, this.refs = M, this.updater = at || T;
  }
  var Y = K.prototype = new E();
  Y.constructor = K, z(Y, G.prototype), Y.isPureReactComponent = !0;
  var Z = Array.isArray;
  function I() {
  }
  var w = { H: null, A: null, T: null, S: null }, h = Object.prototype.hasOwnProperty;
  function x(j, Q, at) {
    var lt = at.ref;
    return {
      $$typeof: n,
      type: j,
      key: Q,
      ref: lt !== void 0 ? lt : null,
      props: at
    };
  }
  function N(j, Q) {
    return x(j.type, Q, j.props);
  }
  function S(j) {
    return typeof j == "object" && j !== null && j.$$typeof === n;
  }
  function A(j) {
    var Q = { "=": "=0", ":": "=2" };
    return "$" + j.replace(/[=:]/g, function(at) {
      return Q[at];
    });
  }
  var B = /\/+/g;
  function W(j, Q) {
    return typeof j == "object" && j !== null && j.key != null ? A("" + j.key) : Q.toString(36);
  }
  function F(j) {
    switch (j.status) {
      case "fulfilled":
        return j.value;
      case "rejected":
        throw j.reason;
      default:
        switch (typeof j.status == "string" ? j.then(I, I) : (j.status = "pending", j.then(
          function(Q) {
            j.status === "pending" && (j.status = "fulfilled", j.value = Q);
          },
          function(Q) {
            j.status === "pending" && (j.status = "rejected", j.reason = Q);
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
  function C(j, Q, at, lt, ut) {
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
              return St = j._init, C(
                St(j._payload),
                Q,
                at,
                lt,
                ut
              );
          }
      }
    if (St)
      return ut = ut(j), St = lt === "" ? "." + W(j, 0) : lt, Z(ut) ? (at = "", St != null && (at = St.replace(B, "$&/") + "/"), C(ut, Q, at, "", function(on) {
        return on;
      })) : ut != null && (S(ut) && (ut = N(
        ut,
        at + (ut.key == null || j && j.key === ut.key ? "" : ("" + ut.key).replace(
          B,
          "$&/"
        ) + "/") + St
      )), Q.push(ut)), 1;
    St = 0;
    var Wt = lt === "" ? "." : lt + ":";
    if (Z(j))
      for (var bt = 0; bt < j.length; bt++)
        lt = j[bt], ft = Wt + W(lt, bt), St += C(
          lt,
          Q,
          at,
          ft,
          ut
        );
    else if (bt = k(j), typeof bt == "function")
      for (j = bt.call(j), bt = 0; !(lt = j.next()).done; )
        lt = lt.value, ft = Wt + W(lt, bt++), St += C(
          lt,
          Q,
          at,
          ft,
          ut
        );
    else if (ft === "object") {
      if (typeof j.then == "function")
        return C(
          F(j),
          Q,
          at,
          lt,
          ut
        );
      throw Q = String(j), Error(
        "Objects are not valid as a React child (found: " + (Q === "[object Object]" ? "object with keys {" + Object.keys(j).join(", ") + "}" : Q) + "). If you meant to render a collection of children, use an array instead."
      );
    }
    return St;
  }
  function R(j, Q, at) {
    if (j == null) return j;
    var lt = [], ut = 0;
    return C(j, lt, "", "", function(ft) {
      return Q.call(at, ft, ut++);
    }), lt;
  }
  function $(j) {
    if (j._status === -1) {
      var Q = j._result;
      Q = Q(), Q.then(
        function(at) {
          (j._status === 0 || j._status === -1) && (j._status = 1, j._result = at);
        },
        function(at) {
          (j._status === 0 || j._status === -1) && (j._status = 2, j._result = at);
        }
      ), j._status === -1 && (j._status = 0, j._result = Q);
    }
    if (j._status === 1) return j._result.default;
    throw j._result;
  }
  var q = typeof reportError == "function" ? reportError : function(j) {
    if (typeof window == "object" && typeof window.ErrorEvent == "function") {
      var Q = new window.ErrorEvent("error", {
        bubbles: !0,
        cancelable: !0,
        message: typeof j == "object" && j !== null && typeof j.message == "string" ? String(j.message) : String(j),
        error: j
      });
      if (!window.dispatchEvent(Q)) return;
    } else if (typeof process == "object" && typeof process.emit == "function") {
      process.emit("uncaughtException", j);
      return;
    }
    console.error(j);
  }, U = {
    map: R,
    forEach: function(j, Q, at) {
      R(
        j,
        function() {
          Q.apply(this, arguments);
        },
        at
      );
    },
    count: function(j) {
      var Q = 0;
      return R(j, function() {
        Q++;
      }), Q;
    },
    toArray: function(j) {
      return R(j, function(Q) {
        return Q;
      }) || [];
    },
    only: function(j) {
      if (!S(j))
        throw Error(
          "React.Children.only expected to receive a single React element child."
        );
      return j;
    }
  };
  return yt.Activity = g, yt.Children = U, yt.Component = G, yt.Fragment = i, yt.Profiler = s, yt.PureComponent = K, yt.StrictMode = r, yt.Suspense = p, yt.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = w, yt.__COMPILER_RUNTIME = {
    __proto__: null,
    c: function(j) {
      return w.H.useMemoCache(j);
    }
  }, yt.cache = function(j) {
    return function() {
      return j.apply(null, arguments);
    };
  }, yt.cacheSignal = function() {
    return null;
  }, yt.cloneElement = function(j, Q, at) {
    if (j == null)
      throw Error(
        "The argument must be a React element, but you passed " + j + "."
      );
    var lt = z({}, j.props), ut = j.key;
    if (Q != null)
      for (ft in Q.key !== void 0 && (ut = "" + Q.key), Q)
        !h.call(Q, ft) || ft === "key" || ft === "__self" || ft === "__source" || ft === "ref" && Q.ref === void 0 || (lt[ft] = Q[ft]);
    var ft = arguments.length - 2;
    if (ft === 1) lt.children = at;
    else if (1 < ft) {
      for (var St = Array(ft), Wt = 0; Wt < ft; Wt++)
        St[Wt] = arguments[Wt + 2];
      lt.children = St;
    }
    return x(j.type, ut, lt);
  }, yt.createContext = function(j) {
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
  }, yt.createElement = function(j, Q, at) {
    var lt, ut = {}, ft = null;
    if (Q != null)
      for (lt in Q.key !== void 0 && (ft = "" + Q.key), Q)
        h.call(Q, lt) && lt !== "key" && lt !== "__self" && lt !== "__source" && (ut[lt] = Q[lt]);
    var St = arguments.length - 2;
    if (St === 1) ut.children = at;
    else if (1 < St) {
      for (var Wt = Array(St), bt = 0; bt < St; bt++)
        Wt[bt] = arguments[bt + 2];
      ut.children = Wt;
    }
    if (j && j.defaultProps)
      for (lt in St = j.defaultProps, St)
        ut[lt] === void 0 && (ut[lt] = St[lt]);
    return x(j, ft, ut);
  }, yt.createRef = function() {
    return { current: null };
  }, yt.forwardRef = function(j) {
    return { $$typeof: d, render: j };
  }, yt.isValidElement = S, yt.lazy = function(j) {
    return {
      $$typeof: y,
      _payload: { _status: -1, _result: j },
      _init: $
    };
  }, yt.memo = function(j, Q) {
    return {
      $$typeof: b,
      type: j,
      compare: Q === void 0 ? null : Q
    };
  }, yt.startTransition = function(j) {
    var Q = w.T, at = {};
    w.T = at;
    try {
      var lt = j(), ut = w.S;
      ut !== null && ut(at, lt), typeof lt == "object" && lt !== null && typeof lt.then == "function" && lt.then(I, q);
    } catch (ft) {
      q(ft);
    } finally {
      Q !== null && at.types !== null && (Q.types = at.types), w.T = Q;
    }
  }, yt.unstable_useCacheRefresh = function() {
    return w.H.useCacheRefresh();
  }, yt.use = function(j) {
    return w.H.use(j);
  }, yt.useActionState = function(j, Q, at) {
    return w.H.useActionState(j, Q, at);
  }, yt.useCallback = function(j, Q) {
    return w.H.useCallback(j, Q);
  }, yt.useContext = function(j) {
    return w.H.useContext(j);
  }, yt.useDebugValue = function() {
  }, yt.useDeferredValue = function(j, Q) {
    return w.H.useDeferredValue(j, Q);
  }, yt.useEffect = function(j, Q) {
    return w.H.useEffect(j, Q);
  }, yt.useEffectEvent = function(j) {
    return w.H.useEffectEvent(j);
  }, yt.useId = function() {
    return w.H.useId();
  }, yt.useImperativeHandle = function(j, Q, at) {
    return w.H.useImperativeHandle(j, Q, at);
  }, yt.useInsertionEffect = function(j, Q) {
    return w.H.useInsertionEffect(j, Q);
  }, yt.useLayoutEffect = function(j, Q) {
    return w.H.useLayoutEffect(j, Q);
  }, yt.useMemo = function(j, Q) {
    return w.H.useMemo(j, Q);
  }, yt.useOptimistic = function(j, Q) {
    return w.H.useOptimistic(j, Q);
  }, yt.useReducer = function(j, Q, at) {
    return w.H.useReducer(j, Q, at);
  }, yt.useRef = function(j) {
    return w.H.useRef(j);
  }, yt.useState = function(j) {
    return w.H.useState(j);
  }, yt.useSyncExternalStore = function(j, Q, at) {
    return w.H.useSyncExternalStore(
      j,
      Q,
      at
    );
  }, yt.useTransition = function() {
    return w.H.useTransition();
  }, yt.version = "19.2.8", yt;
}
var Gf;
function Eb() {
  return Gf || (Gf = 1, Qo.exports = Sb()), Qo.exports;
}
var D = Eb();
const up = /* @__PURE__ */ qc(D), Nb = /* @__PURE__ */ Dc({
  __proto__: null,
  default: up
}, [D]);
//! "react" as the runtime bundles it, for its own code, the stock screens and every screen's `react` import: React
//! itself, with `useEffect` and `useLayoutEffect` run through `measured` (`dom.mjs`), so an effect that measures a
//! box the engine has not laid out yet runs again once it has (layout readback).
const zb = up ?? Nb;
function gt(n, a) {
  return D.useEffect(sp(n), a);
}
function Ha(n, a) {
  return D.useLayoutEffect(sp(n), a);
}
const Tb = /* @__PURE__ */ Dc({
  __proto__: null,
  default: zb,
  useEffect: gt,
  useLayoutEffect: Ha
}, [D]);
var Xo = { exports: {} }, ni = {};
/**
 * @license React
 * react-jsx-runtime.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Yf;
function Cb() {
  if (Yf) return ni;
  Yf = 1;
  var n = Symbol.for("react.transitional.element"), a = Symbol.for("react.fragment");
  function i(r, s, c) {
    var f = null;
    if (c !== void 0 && (f = "" + c), s.key !== void 0 && (f = "" + s.key), "key" in s) {
      c = {};
      for (var d in s)
        d !== "key" && (c[d] = s[d]);
    } else c = s;
    return s = c.ref, {
      $$typeof: n,
      type: r,
      key: f,
      ref: s !== void 0 ? s : null,
      props: c
    };
  }
  return ni.Fragment = a, ni.jsx = i, ni.jsxs = i, ni;
}
var Vf;
function Mb() {
  return Vf || (Vf = 1, Xo.exports = Cb()), Xo.exports;
}
var L = Mb();
const Ab = /* @__PURE__ */ qc(L), s_ = /* @__PURE__ */ Dc({
  __proto__: null,
  default: Ab
}, [L]);
var Zo = { exports: {} }, Jo = { exports: {} };
const jb = /* @__PURE__ */ kb(Tb);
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
var Kf;
function Ob() {
  return Kf || (Kf = 1, (function(n) {
    function a(C, R) {
      var $ = C.length;
      C.push(R);
      t: for (; 0 < $; ) {
        var q = $ - 1 >>> 1, U = C[q];
        if (0 < s(U, R))
          C[q] = R, C[$] = U, $ = q;
        else break t;
      }
    }
    function i(C) {
      return C.length === 0 ? null : C[0];
    }
    function r(C) {
      if (C.length === 0) return null;
      var R = C[0], $ = C.pop();
      if ($ !== R) {
        C[0] = $;
        t: for (var q = 0, U = C.length, j = U >>> 1; q < j; ) {
          var Q = 2 * (q + 1) - 1, at = C[Q], lt = Q + 1, ut = C[lt];
          if (0 > s(at, $))
            lt < U && 0 > s(ut, at) ? (C[q] = ut, C[lt] = $, q = lt) : (C[q] = at, C[Q] = $, q = Q);
          else if (lt < U && 0 > s(ut, $))
            C[q] = ut, C[lt] = $, q = lt;
          else break t;
        }
      }
      return R;
    }
    function s(C, R) {
      var $ = C.sortIndex - R.sortIndex;
      return $ !== 0 ? $ : C.id - R.id;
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
    var p = [], b = [], y = 1, g = null, v = 3, k = !1, T = !1, z = !1, M = !1, G = typeof setTimeout == "function" ? setTimeout : null, E = typeof clearTimeout == "function" ? clearTimeout : null, K = typeof setImmediate < "u" ? setImmediate : null;
    function Y(C) {
      for (var R = i(b); R !== null; ) {
        if (R.callback === null) r(b);
        else if (R.startTime <= C)
          r(b), R.sortIndex = R.expirationTime, a(p, R);
        else break;
        R = i(b);
      }
    }
    function Z(C) {
      if (z = !1, Y(C), !T)
        if (i(p) !== null)
          T = !0, I || (I = !0, A());
        else {
          var R = i(b);
          R !== null && F(Z, R.startTime - C);
        }
    }
    var I = !1, w = -1, h = 5, x = -1;
    function N() {
      return M ? !0 : !(n.unstable_now() - x < h);
    }
    function S() {
      if (M = !1, I) {
        var C = n.unstable_now();
        x = C;
        var R = !0;
        try {
          t: {
            T = !1, z && (z = !1, E(w), w = -1), k = !0;
            var $ = v;
            try {
              e: {
                for (Y(C), g = i(p); g !== null && !(g.expirationTime > C && N()); ) {
                  var q = g.callback;
                  if (typeof q == "function") {
                    g.callback = null, v = g.priorityLevel;
                    var U = q(
                      g.expirationTime <= C
                    );
                    if (C = n.unstable_now(), typeof U == "function") {
                      g.callback = U, Y(C), R = !0;
                      break e;
                    }
                    g === i(p) && r(p), Y(C);
                  } else r(p);
                  g = i(p);
                }
                if (g !== null) R = !0;
                else {
                  var j = i(b);
                  j !== null && F(
                    Z,
                    j.startTime - C
                  ), R = !1;
                }
              }
              break t;
            } finally {
              g = null, v = $, k = !1;
            }
            R = void 0;
          }
        } finally {
          R ? A() : I = !1;
        }
      }
    }
    var A;
    if (typeof K == "function")
      A = function() {
        K(S);
      };
    else if (typeof MessageChannel < "u") {
      var B = new MessageChannel(), W = B.port2;
      B.port1.onmessage = S, A = function() {
        W.postMessage(null);
      };
    } else
      A = function() {
        G(S, 0);
      };
    function F(C, R) {
      w = G(function() {
        C(n.unstable_now());
      }, R);
    }
    n.unstable_IdlePriority = 5, n.unstable_ImmediatePriority = 1, n.unstable_LowPriority = 4, n.unstable_NormalPriority = 3, n.unstable_Profiling = null, n.unstable_UserBlockingPriority = 2, n.unstable_cancelCallback = function(C) {
      C.callback = null;
    }, n.unstable_forceFrameRate = function(C) {
      0 > C || 125 < C ? console.error(
        "forceFrameRate takes a positive int between 0 and 125, forcing frame rates higher than 125 fps is not supported"
      ) : h = 0 < C ? Math.floor(1e3 / C) : 5;
    }, n.unstable_getCurrentPriorityLevel = function() {
      return v;
    }, n.unstable_next = function(C) {
      switch (v) {
        case 1:
        case 2:
        case 3:
          var R = 3;
          break;
        default:
          R = v;
      }
      var $ = v;
      v = R;
      try {
        return C();
      } finally {
        v = $;
      }
    }, n.unstable_requestPaint = function() {
      M = !0;
    }, n.unstable_runWithPriority = function(C, R) {
      switch (C) {
        case 1:
        case 2:
        case 3:
        case 4:
        case 5:
          break;
        default:
          C = 3;
      }
      var $ = v;
      v = C;
      try {
        return R();
      } finally {
        v = $;
      }
    }, n.unstable_scheduleCallback = function(C, R, $) {
      var q = n.unstable_now();
      switch (typeof $ == "object" && $ !== null ? ($ = $.delay, $ = typeof $ == "number" && 0 < $ ? q + $ : q) : $ = q, C) {
        case 1:
          var U = -1;
          break;
        case 2:
          U = 250;
          break;
        case 5:
          U = 1073741823;
          break;
        case 4:
          U = 1e4;
          break;
        default:
          U = 5e3;
      }
      return U = $ + U, C = {
        id: y++,
        callback: R,
        priorityLevel: C,
        startTime: $,
        expirationTime: U,
        sortIndex: -1
      }, $ > q ? (C.sortIndex = $, a(b, C), i(p) === null && C === i(b) && (z ? (E(w), w = -1) : z = !0, F(Z, $ - q))) : (C.sortIndex = U, a(p, C), T || k || (T = !0, I || (I = !0, A()))), C;
    }, n.unstable_shouldYield = N, n.unstable_wrapCallback = function(C) {
      var R = v;
      return function() {
        var $ = v;
        v = R;
        try {
          return C.apply(this, arguments);
        } finally {
          v = $;
        }
      };
    }, n.unstable_recoverFromCut = function() {
      !k && !I || (k = !1, g = null, T = !1, I = !1, i(p) !== null && (T = !0, I = !0, A()));
    };
  })(Wo)), Wo;
}
var Qf;
function dp() {
  return Qf || (Qf = 1, $o.exports = Ob()), $o.exports;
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
var Xf;
function Rb() {
  return Xf || (Xf = 1, (function(n) {
    n.exports = function(a) {
      function i(t, e, l, o) {
        return new sg(t, e, l, o);
      }
      function r() {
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
      function y(t) {
        return t === null || typeof t != "object" ? null : (t = Pd && t[Pd] || t["@@iterator"], typeof t == "function" ? t : null);
      }
      function g(t) {
        if (t == null) return null;
        if (typeof t == "function")
          return t.$$typeof === fg ? null : t.displayName || t.name || null;
        if (typeof t == "string") return t;
        switch (t) {
          case Xa:
            return "Fragment";
          case uo:
            return "Profiler";
          case Fd:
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
            case Qa:
              return "Portal";
            case Jn:
              return t.displayName || "Context";
            case Id:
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
      function v(t) {
        return { current: t };
      }
      function k(t) {
        0 > $a || (t.current = _o[$a], _o[$a] = null, $a--);
      }
      function T(t, e) {
        $a++, _o[$a] = t.current, t.current = e;
      }
      function z(t) {
        return t >>>= 0, t === 0 ? 32 : 31 - (L0(t) / G0 | 0) | 0;
      }
      function M(t) {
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
        return O !== 0 ? (o = O & ~m, o !== 0 ? u = M(o) : (_ &= O, _ !== 0 ? u = M(_) : l || (l = O & ~t, l !== 0 && (u = M(l))))) : (O = o & ~m, O !== 0 ? u = M(O) : _ !== 0 ? u = M(_) : l || (l = o & ~t, l !== 0 && (u = M(l)))), u === 0 ? 0 : e !== 0 && e !== u && (e & m) === 0 && (m = u & -u, l = e & -e, m >= l || m === 32 && (l & 4194048) !== 0) ? e : u;
      }
      function E(t, e) {
        return (t.pendingLanes & ~(t.suspendedLanes & ~t.pingedLanes) & e) === 0;
      }
      function K(t, e) {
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
        var t = nr;
        return nr <<= 1, (nr & 62914560) === 0 && (nr = 4194304), t;
      }
      function Z(t) {
        for (var e = [], l = 0; 31 > l; l++) e.push(t);
        return e;
      }
      function I(t, e) {
        t.pendingLanes |= e, e !== 268435456 && (t.suspendedLanes = 0, t.pingedLanes = 0, t.warmLanes = 0);
      }
      function w(t, e, l, o, u, m) {
        var _ = t.pendingLanes;
        t.pendingLanes = l, t.suspendedLanes = 0, t.pingedLanes = 0, t.warmLanes = 0, t.expiredLanes &= l, t.entangledLanes &= l, t.errorRecoveryDisabledLanes &= l, t.shellSuspendCounter = 0;
        var O = t.entanglements, J = t.expirationTimes, P = t.hiddenUpdates;
        for (l = _ & ~l; 0 < l; ) {
          var nt = 31 - He(l), tt = 1 << nt;
          O[nt] = 0, J[nt] = -1;
          var rt = P[nt];
          if (rt !== null)
            for (P[nt] = null, nt = 0; nt < rt.length; nt++) {
              var xt = rt[nt];
              xt !== null && (xt.lane &= -536870913);
            }
          l &= ~tt;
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
        return l = (l & 42) !== 0 ? 1 : S(l), (l & (t.suspendedLanes | e)) !== 0 ? 0 : l;
      }
      function S(t) {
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
      function A(t) {
        return t &= -t, 2 < t ? 8 < t ? (t & 134217727) !== 0 ? 32 : 268435456 : 8 : 2;
      }
      function B(t) {
        if (typeof X0 == "function" && Z0(t), Ue && typeof Ue.setStrictMode == "function")
          try {
            Ue.setStrictMode(Vl, t);
          } catch {
          }
      }
      function W(t, e) {
        return t === e && (t !== 0 || 1 / t === 1 / e) || t !== t && e !== e;
      }
      function F(t) {
        if (Eo === void 0)
          try {
            throw Error();
          } catch (l) {
            var e = l.stack.trim().match(/\n( *(at )?)/);
            Eo = e && e[1] || "", Nf = -1 < l.stack.indexOf(`
    at`) ? " (<anonymous>)" : -1 < l.stack.indexOf("@") ? "@unknown:0:0" : "";
          }
        return `
` + Eo + t + Nf;
      }
      function C(t, e) {
        if (!t || No) return "";
        No = !0;
        var l = Error.prepareStackTrace;
        Error.prepareStackTrace = void 0;
        try {
          var o = {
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
                      var rt = xt;
                    }
                    Reflect.construct(t, [], tt);
                  } else {
                    try {
                      tt.call();
                    } catch (xt) {
                      rt = xt;
                    }
                    t.call(tt.prototype);
                  }
                } else {
                  try {
                    throw Error();
                  } catch (xt) {
                    rt = xt;
                  }
                  (tt = t()) && typeof tt.catch == "function" && tt.catch(function() {
                  });
                }
              } catch (xt) {
                if (xt && rt && typeof xt.stack == "string")
                  return [xt.stack, rt.stack];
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
            var J = _.split(`
`), P = O.split(`
`);
            for (u = o = 0; o < J.length && !J[o].includes("DetermineComponentFrameRoot"); )
              o++;
            for (; u < P.length && !P[u].includes(
              "DetermineComponentFrameRoot"
            ); )
              u++;
            if (o === J.length || u === P.length)
              for (o = J.length - 1, u = P.length - 1; 1 <= o && 0 <= u && J[o] !== P[u]; )
                u--;
            for (; 1 <= o && 0 <= u; o--, u--)
              if (J[o] !== P[u]) {
                if (o !== 1 || u !== 1)
                  do
                    if (o--, u--, 0 > u || J[o] !== P[u]) {
                      var nt = `
` + J[o].replace(" at new ", " at ");
                      return t.displayName && nt.includes("<anonymous>") && (nt = nt.replace("<anonymous>", t.displayName)), nt;
                    }
                  while (1 <= o && 0 <= u);
                break;
              }
          }
        } finally {
          No = !1, Error.prepareStackTrace = l;
        }
        return (l = t ? t.displayName || t.name : "") ? F(l) : "";
      }
      function R(t, e) {
        switch (t.tag) {
          case 26:
          case 27:
          case 5:
            return F(t.type);
          case 16:
            return F("Lazy");
          case 13:
            return t.child !== e && e !== null ? F("Suspense Fallback") : F("Suspense");
          case 19:
            return F("SuspenseList");
          case 0:
          case 15:
            return C(t.type, !1);
          case 11:
            return C(t.type.render, !1);
          case 1:
            return C(t.type, !0);
          case 31:
            return F("Activity");
          default:
            return "";
        }
      }
      function $(t) {
        try {
          var e = "", l = null;
          do
            e += R(t, l), l = t, t = t.return;
          while (t);
          return e;
        } catch (o) {
          return `
Error generating stack: ` + o.message + `
` + o.stack;
        }
      }
      function q(t, e) {
        if (typeof t == "object" && t !== null) {
          var l = zf.get(t);
          return l !== void 0 ? l : (e = {
            value: t,
            source: e,
            stack: $(e)
          }, zf.set(t, e), e);
        }
        return {
          value: t,
          source: e,
          stack: $(e)
        };
      }
      function U(t, e) {
        Fa[Ia++] = Kl, Fa[Ia++] = lr, lr = t, Kl = e;
      }
      function j(t, e, l) {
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
      function Q(t) {
        t.return !== null && (U(t, 1), j(t, 1, 0));
      }
      function at(t) {
        for (; t === lr; )
          lr = Fa[--Ia], Fa[Ia] = null, Kl = Fa[--Ia], Fa[Ia] = null;
        for (; t === Wn; )
          Wn = Qe[--Xe], Qe[Xe] = null, hn = Qe[--Xe], Qe[Xe] = null, pn = Qe[--Xe], Qe[Xe] = null;
      }
      function lt(t, e) {
        Qe[Xe++] = pn, Qe[Xe++] = hn, Qe[Xe++] = Wn, pn = e.id, hn = e.overflow, Wn = t;
      }
      function ut(t, e) {
        T(Fn, e), T(Ql, t), T(fe, null), t = hg(e), k(fe), T(fe, t);
      }
      function ft() {
        k(fe), k(Ql), k(Fn);
      }
      function St(t) {
        t.memoizedState !== null && T(ir, t);
        var e = fe.current, l = gg(e, t.type);
        e !== l && (T(Ql, t), T(fe, l));
      }
      function Wt(t) {
        Ql.current === t && (k(fe), k(Ql)), ir.current === t && (k(ir), Mn ? Ea._currentValue = Za : Ea._currentValue2 = Za);
      }
      function bt(t) {
        var e = Error(
          s(
            418,
            1 < arguments.length && arguments[1] !== void 0 && arguments[1] ? "text" : "HTML",
            ""
          )
        );
        throw ha(q(e, t)), zo;
      }
      function on(t, e) {
        if (!xe) throw Error(s(175));
        g0(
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
        if (le ? e !== 3 && e !== 27 && (e !== 5 || mf(t.type) && !Pi(t.type, t.memoizedProps)) && Gt && bt(t) : e !== 3 && (e !== 5 || mf(t.type) && !Pi(t.type, t.memoizedProps)) && Gt && bt(t), cn(t), e === 13) {
          if (!xe) throw Error(s(316));
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(s(317));
          Gt = w0(t);
        } else if (e === 31) {
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(s(317));
          Gt = x0(t);
        } else
          Gt = le && e === 27 ? r0(
            t.type,
            Gt
          ) : me ? ff(t.stateNode) : null;
        return !0;
      }
      function Ne() {
        xe && (Gt = me = null, Ct = !1);
      }
      function je() {
        var t = In;
        return t !== null && (Ae === null ? Ae = t : Ae.push.apply(
          Ae,
          t
        ), In = null), t;
      }
      function ha(t) {
        In === null ? In = [t] : In.push(t);
      }
      function un(t, e, l) {
        Mn ? (T(rr, e._currentValue), e._currentValue = l) : (T(rr, e._currentValue2), e._currentValue2 = l);
      }
      function Ie(t) {
        var e = rr.current;
        Mn ? t._currentValue = e : t._currentValue2 = e, k(rr);
      }
      function qt(t, e, l) {
        for (; t !== null; ) {
          var o = t.alternate;
          if ((t.childLanes & e) !== e ? (t.childLanes |= e, o !== null && (o.childLanes |= e)) : o !== null && (o.childLanes & e) !== e && (o.childLanes |= e), t === l) break;
          t = t.return;
        }
      }
      function El(t, e, l, o) {
        var u = t.child;
        for (u !== null && (u.return = t); u !== null; ) {
          var m = u.dependencies;
          if (m !== null) {
            var _ = u.child;
            m = m.firstContext;
            t: for (; m !== null; ) {
              var O = m;
              m = u;
              for (var J = 0; J < e.length; J++)
                if (O.context === e[J]) {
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
          } else if (u === ir.current) {
            if (_ = u.alternate, _ === null) throw Error(s(387));
            _.memoizedState.memoizedState !== u.memoizedState.memoizedState && (t !== null ? t.push(Ea) : t = [Ea]);
          }
          u = u.return;
        }
        t !== null && El(
          e,
          t,
          l,
          o
        ), e.flags |= 262144;
      }
      function qa(t) {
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
        Na = t, jn = null, t = t.dependencies, t !== null && (t.firstContext = null);
      }
      function Pt(t) {
        return ba(Na, t);
      }
      function ga(t, e) {
        return Na === null && xn(t), ba(t, e);
      }
      function ba(t, e) {
        var l = Mn ? e._currentValue : e._currentValue2;
        if (e = { context: e, memoizedValue: l, next: null }, jn === null) {
          if (t === null) throw Error(s(308));
          jn = e, t.dependencies = { lanes: 0, firstContext: e }, t.flags |= 524288;
        } else jn = jn.next = e;
        return l;
      }
      function wn() {
        return {
          controller: new $0(),
          data: /* @__PURE__ */ new Map(),
          refCount: 0
        };
      }
      function ze(t) {
        t.refCount--, t.refCount === 0 && W0(F0, function() {
          t.controller.abort();
        });
      }
      function _n() {
      }
      function Oe(t) {
        t !== Pa && t.next === null && (Pa === null ? sr = Pa = t : Pa = Pa.next = t), or = !0, To || (To = !0, cs());
      }
      function Gn(t, e) {
        if (!Co && or) {
          Co = !0;
          do
            for (var l = !1, o = sr; o !== null; ) {
              if (t !== 0) {
                var u = o.pendingLanes;
                if (u === 0) var m = 0;
                else {
                  var _ = o.suspendedLanes, O = o.pingedLanes;
                  m = (1 << 31 - He(42 | t) + 1) - 1, m &= u & ~(_ & ~O), m = m & 201326741 ? m & 201326741 | 1 : m ? m | 2 : 0;
                }
                m !== 0 && (l = !0, Ei(o, m));
              } else
                m = Tt, m = G(
                  o,
                  o === Bt ? m : 0,
                  o.cancelPendingCommit !== null || o.timeoutHandle !== Sa
                ), (m & 3) === 0 || E(o, m) || (l = !0, Ei(o, m));
              o = o.next;
            }
          while (l);
          Co = !1;
        }
      }
      function _i() {
        kn();
      }
      function kn() {
        or = To = !1;
        var t = 0;
        za !== 0 && Eg() && (t = za);
        for (var e = Ce(), l = null, o = sr; o !== null; ) {
          var u = o.next, m = ki(o, e);
          m === 0 ? (o.next = null, l === null ? sr = u : l.next = u, u === null && (Pa = l)) : (l = o, (t !== 0 || (m & 3) !== 0) && (or = !0)), o = u;
        }
        ie !== 0 && ie !== 5 || Gn(t), za !== 0 && (za = 0);
      }
      function ki(t, e) {
        for (var l = t.suspendedLanes, o = t.pingedLanes, u = t.expirationTimes, m = t.pendingLanes & -62914561; 0 < m; ) {
          var _ = 31 - He(m), O = 1 << _, J = u[_];
          J === -1 ? ((O & l) === 0 || (O & o) !== 0) && (u[_] = K(O, e)) : J <= e && (t.expiredLanes |= O), m &= ~O;
        }
        if (e = Bt, l = Tt, l = G(
          t,
          t === e ? l : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== Sa
        ), o = t.callbackNode, l === 0 || t === e && (Rt === 2 || Rt === 9) || t.cancelPendingCommit !== null)
          return o !== null && o !== null && ko(o), t.callbackNode = null, t.callbackPriority = 0;
        if ((l & 3) === 0 || E(t, l)) {
          if (e = l & -l, e === t.callbackPriority) return e;
          switch (o !== null && ko(o), A(l)) {
            case 2:
            case 8:
              l = K0;
              break;
            case 32:
              l = So;
              break;
            case 268435456:
              l = Q0;
              break;
            default:
              l = So;
          }
          return o = Si.bind(null, t), l = ar(l, o), t.callbackPriority = e, t.callbackNode = l, e;
        }
        return o !== null && o !== null && ko(o), t.callbackPriority = 2, t.callbackNode = null, 2;
      }
      function Si(t, e) {
        if (ie !== 0 && ie !== 5)
          return t.callbackNode = null, t.callbackPriority = 0, null;
        var l = t.callbackNode;
        if (ql() && t.callbackNode !== l)
          return null;
        var o = Tt;
        return o = G(
          t,
          t === Bt ? o : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== Sa
        ), o === 0 ? null : (Nd(t, o, e), ki(t, Ce()), t.callbackNode != null && t.callbackNode === l ? Si.bind(null, t) : null);
      }
      function Ei(t, e) {
        if (ql()) return null;
        Nd(t, e, !0);
      }
      function cs() {
        jg ? Og(function() {
          (Nt & 6) !== 0 ? ar(
            Sf,
            _i
          ) : kn();
        }) : ar(
          Sf,
          _i
        );
      }
      function Nl() {
        if (za === 0) {
          var t = tl;
          t === 0 && (t = tr, tr <<= 1, (tr & 261888) === 0 && (tr = 256)), za = t;
        }
        return za;
      }
      function us(t, e) {
        if (Xl === null) {
          var l = Xl = [];
          Mo = 0, tl = Nl(), el = {
            status: "pending",
            value: void 0,
            then: function(o) {
              l.push(o);
            }
          };
        }
        return Mo++, e.then(Ni, Ni), e;
      }
      function Ni() {
        if (--Mo === 0 && Xl !== null) {
          el !== null && (el.status = "fulfilled");
          var t = Xl;
          Xl = null, tl = 0, el = null;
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
      function zl() {
        var t = Ta.current;
        return t !== null ? t : Bt.pooledCache;
      }
      function La(t, e) {
        e === null ? T(Ta, Ta.current) : T(Ta, e.pool);
      }
      function zi() {
        var t = zl();
        return t === null ? null : {
          parent: Mn ? Yt._currentValue : Yt._currentValue2,
          pool: t
        };
      }
      function va(t, e) {
        if (qe(t, e)) return !0;
        if (typeof t != "object" || t === null || typeof e != "object" || e === null)
          return !1;
        var l = Object.keys(t), o = Object.keys(e);
        if (l.length !== o.length) return !1;
        for (o = 0; o < l.length; o++) {
          var u = l[o];
          if (!J0.call(e, u) || !qe(t[u], e[u]))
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
            throw Ca = e, nl;
        }
      }
      function vt(t) {
        try {
          var e = t._init;
          return e(t._payload);
        } catch (l) {
          throw l !== null && typeof l == "object" && typeof l.then == "function" ? (Ca = l, nl) : l;
        }
      }
      function Lt() {
        if (Ca === null) throw Error(s(459));
        var t = Ca;
        return Ca = null, t;
      }
      function Sn(t) {
        if (t === nl || t === cr)
          throw Error(s(483));
      }
      function Zt(t) {
        var e = Zl;
        return Zl += 1, al === null && (al = []), _t(al, t, e);
      }
      function Pe(t, e) {
        e = e.props.ref, t.ref = e !== void 0 ? e : null;
      }
      function Ti(t, e) {
        throw e.$$typeof === ug ? Error(s(525)) : (t = Object.prototype.toString.call(e), Error(
          s(
            31,
            t === "[object Object]" ? "object with keys {" + Object.keys(e).join(", ") + "}" : t
          )
        ));
      }
      function Fc(t) {
        function e(V, H) {
          if (t) {
            var X = V.deletions;
            X === null ? (V.deletions = [H], V.flags |= 16) : X.push(H);
          }
        }
        function l(V, H) {
          if (!t) return null;
          for (; H !== null; )
            e(V, H), H = H.sibling;
          return null;
        }
        function o(V) {
          for (var H = /* @__PURE__ */ new Map(); V !== null; )
            V.key !== null ? H.set(V.key, V) : H.set(V.index, V), V = V.sibling;
          return H;
        }
        function u(V, H) {
          return V = Cn(V, H), V.index = 0, V.sibling = null, V;
        }
        function m(V, H, X) {
          return V.index = X, t ? (X = V.alternate, X !== null ? (X = X.index, X < H ? (V.flags |= 67108866, H) : X) : (V.flags |= 67108866, H)) : (V.flags |= 1048576, H);
        }
        function _(V) {
          return t && V.alternate === null && (V.flags |= 67108866), V;
        }
        function O(V, H, X, et) {
          return H === null || H.tag !== 6 ? (H = ro(X, V.mode, et), H.return = V, H) : (H = u(H, X), H.return = V, H);
        }
        function J(V, H, X, et) {
          var pt = X.type;
          return pt === Xa ? nt(
            V,
            H,
            X.props.children,
            et,
            X.key
          ) : H !== null && (H.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === $n && vt(pt) === H.type) ? (H = u(H, X.props), Pe(H, X), H.return = V, H) : (H = Wi(
            X.type,
            X.key,
            X.props,
            null,
            V.mode,
            et
          ), Pe(H, X), H.return = V, H);
        }
        function P(V, H, X, et) {
          return H === null || H.tag !== 4 || H.stateNode.containerInfo !== X.containerInfo || H.stateNode.implementation !== X.implementation ? (H = so(X, V.mode, et), H.return = V, H) : (H = u(H, X.children || []), H.return = V, H);
        }
        function nt(V, H, X, et, pt) {
          return H === null || H.tag !== 7 ? (H = ka(
            X,
            V.mode,
            et,
            pt
          ), H.return = V, H) : (H = u(H, X), H.return = V, H);
        }
        function tt(V, H, X) {
          if (typeof H == "string" && H !== "" || typeof H == "number" || typeof H == "bigint")
            return H = ro(
              "" + H,
              V.mode,
              X
            ), H.return = V, H;
          if (typeof H == "object" && H !== null) {
            switch (H.$$typeof) {
              case Fi:
                return X = Wi(
                  H.type,
                  H.key,
                  H.props,
                  null,
                  V.mode,
                  X
                ), Pe(X, H), X.return = V, X;
              case Qa:
                return H = so(
                  H,
                  V.mode,
                  X
                ), H.return = V, H;
              case $n:
                return H = vt(H), tt(V, H, X);
            }
            if (Ii(H) || y(H))
              return H = ka(
                H,
                V.mode,
                X,
                null
              ), H.return = V, H;
            if (typeof H.then == "function")
              return tt(V, Zt(H), X);
            if (H.$$typeof === Jn)
              return tt(
                V,
                ga(V, H),
                X
              );
            Ti(V, H);
          }
          return null;
        }
        function rt(V, H, X, et) {
          var pt = H !== null ? H.key : null;
          if (typeof X == "string" && X !== "" || typeof X == "number" || typeof X == "bigint")
            return pt !== null ? null : O(V, H, "" + X, et);
          if (typeof X == "object" && X !== null) {
            switch (X.$$typeof) {
              case Fi:
                return X.key === pt ? J(V, H, X, et) : null;
              case Qa:
                return X.key === pt ? P(V, H, X, et) : null;
              case $n:
                return X = vt(X), rt(V, H, X, et);
            }
            if (Ii(X) || y(X))
              return pt !== null ? null : nt(V, H, X, et, null);
            if (typeof X.then == "function")
              return rt(
                V,
                H,
                Zt(X),
                et
              );
            if (X.$$typeof === Jn)
              return rt(
                V,
                H,
                ga(V, X),
                et
              );
            Ti(V, X);
          }
          return null;
        }
        function xt(V, H, X, et, pt) {
          if (typeof et == "string" && et !== "" || typeof et == "number" || typeof et == "bigint")
            return V = V.get(X) || null, O(H, V, "" + et, pt);
          if (typeof et == "object" && et !== null) {
            switch (et.$$typeof) {
              case Fi:
                return V = V.get(
                  et.key === null ? X : et.key
                ) || null, J(H, V, et, pt);
              case Qa:
                return V = V.get(
                  et.key === null ? X : et.key
                ) || null, P(H, V, et, pt);
              case $n:
                return et = vt(et), xt(
                  V,
                  H,
                  X,
                  et,
                  pt
                );
            }
            if (Ii(et) || y(et))
              return V = V.get(X) || null, nt(H, V, et, pt, null);
            if (typeof et.then == "function")
              return xt(
                V,
                H,
                X,
                Zt(et),
                pt
              );
            if (et.$$typeof === Jn)
              return xt(
                V,
                H,
                X,
                ga(H, et),
                pt
              );
            Ti(H, et);
          }
          return null;
        }
        function pe(V, H, X, et) {
          for (var pt = null, Vt = null, ht = H, At = H = 0, ue = null; ht !== null && At < X.length; At++) {
            ht.index > At ? (ue = ht, ht = null) : ue = ht.sibling;
            var jt = rt(
              V,
              ht,
              X[At],
              et
            );
            if (jt === null) {
              ht === null && (ht = ue);
              break;
            }
            t && ht && jt.alternate === null && e(V, ht), H = m(jt, H, At), Vt === null ? pt = jt : Vt.sibling = jt, Vt = jt, ht = ue;
          }
          if (At === X.length)
            return l(V, ht), Ct && U(V, At), pt;
          if (ht === null) {
            for (; At < X.length; At++)
              ht = tt(V, X[At], et), ht !== null && (H = m(
                ht,
                H,
                At
              ), Vt === null ? pt = ht : Vt.sibling = ht, Vt = ht);
            return Ct && U(V, At), pt;
          }
          for (ht = o(ht); At < X.length; At++)
            ue = xt(
              ht,
              V,
              At,
              X[At],
              et
            ), ue !== null && (t && ue.alternate !== null && ht.delete(
              ue.key === null ? At : ue.key
            ), H = m(
              ue,
              H,
              At
            ), Vt === null ? pt = ue : Vt.sibling = ue, Vt = ue);
          return t && ht.forEach(function(la) {
            return e(V, la);
          }), Ct && U(V, At), pt;
        }
        function ti(V, H, X, et) {
          if (X == null) throw Error(s(151));
          for (var pt = null, Vt = null, ht = H, At = H = 0, ue = null, jt = X.next(); ht !== null && !jt.done; At++, jt = X.next()) {
            ht.index > At ? (ue = ht, ht = null) : ue = ht.sibling;
            var la = rt(V, ht, jt.value, et);
            if (la === null) {
              ht === null && (ht = ue);
              break;
            }
            t && ht && la.alternate === null && e(V, ht), H = m(la, H, At), Vt === null ? pt = la : Vt.sibling = la, Vt = la, ht = ue;
          }
          if (jt.done)
            return l(V, ht), Ct && U(V, At), pt;
          if (ht === null) {
            for (; !jt.done; At++, jt = X.next())
              jt = tt(V, jt.value, et), jt !== null && (H = m(
                jt,
                H,
                At
              ), Vt === null ? pt = jt : Vt.sibling = jt, Vt = jt);
            return Ct && U(V, At), pt;
          }
          for (ht = o(ht); !jt.done; At++, jt = X.next())
            jt = xt(
              ht,
              V,
              At,
              jt.value,
              et
            ), jt !== null && (t && jt.alternate !== null && ht.delete(jt.key === null ? At : jt.key), H = m(jt, H, At), Vt === null ? pt = jt : Vt.sibling = jt, Vt = jt);
          return t && ht.forEach(function(eb) {
            return e(V, eb);
          }), Ct && U(V, At), pt;
        }
        function Oa(V, H, X, et) {
          if (typeof X == "object" && X !== null && X.type === Xa && X.key === null && (X = X.props.children), typeof X == "object" && X !== null) {
            switch (X.$$typeof) {
              case Fi:
                t: {
                  for (var pt = X.key; H !== null; ) {
                    if (H.key === pt) {
                      if (pt = X.type, pt === Xa) {
                        if (H.tag === 7) {
                          l(
                            V,
                            H.sibling
                          ), et = u(
                            H,
                            X.props.children
                          ), et.return = V, V = et;
                          break t;
                        }
                      } else if (H.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === $n && vt(pt) === H.type) {
                        l(
                          V,
                          H.sibling
                        ), et = u(H, X.props), Pe(et, X), et.return = V, V = et;
                        break t;
                      }
                      l(V, H);
                      break;
                    } else e(V, H);
                    H = H.sibling;
                  }
                  X.type === Xa ? (et = ka(
                    X.props.children,
                    V.mode,
                    et,
                    X.key
                  ), et.return = V, V = et) : (et = Wi(
                    X.type,
                    X.key,
                    X.props,
                    null,
                    V.mode,
                    et
                  ), Pe(et, X), et.return = V, V = et);
                }
                return _(V);
              case Qa:
                t: {
                  for (pt = X.key; H !== null; ) {
                    if (H.key === pt)
                      if (H.tag === 4 && H.stateNode.containerInfo === X.containerInfo && H.stateNode.implementation === X.implementation) {
                        l(
                          V,
                          H.sibling
                        ), et = u(
                          H,
                          X.children || []
                        ), et.return = V, V = et;
                        break t;
                      } else {
                        l(V, H);
                        break;
                      }
                    else e(V, H);
                    H = H.sibling;
                  }
                  et = so(X, V.mode, et), et.return = V, V = et;
                }
                return _(V);
              case $n:
                return X = vt(X), Oa(
                  V,
                  H,
                  X,
                  et
                );
            }
            if (Ii(X))
              return pe(
                V,
                H,
                X,
                et
              );
            if (y(X)) {
              if (pt = y(X), typeof pt != "function")
                throw Error(s(150));
              return X = pt.call(X), ti(
                V,
                H,
                X,
                et
              );
            }
            if (typeof X.then == "function")
              return Oa(
                V,
                H,
                Zt(X),
                et
              );
            if (X.$$typeof === Jn)
              return Oa(
                V,
                H,
                ga(V, X),
                et
              );
            Ti(V, X);
          }
          return typeof X == "string" && X !== "" || typeof X == "number" || typeof X == "bigint" ? (X = "" + X, H !== null && H.tag === 6 ? (l(V, H.sibling), et = u(H, X), et.return = V, V = et) : (l(V, H), et = ro(X, V.mode, et), et.return = V, V = et), _(V)) : l(V, H);
        }
        return function(V, H, X, et) {
          try {
            Zl = 0;
            var pt = Oa(
              V,
              H,
              X,
              et
            );
            return al = null, pt;
          } catch (ht) {
            if (ht === nl || ht === cr) throw ht;
            var Vt = i(29, ht, null, V.mode);
            return Vt.lanes = et, Vt.return = V, Vt;
          } finally {
          }
        };
      }
      function Ci() {
        for (var t = ll, e = jo = ll = 0; e < t; ) {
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
          m !== 0 && Ic(l, u, m);
        }
      }
      function Mi(t, e, l, o) {
        Je[ll++] = t, Je[ll++] = e, Je[ll++] = l, Je[ll++] = o, jo |= o, t.lanes |= o, t = t.alternate, t !== null && (t.lanes |= o);
      }
      function fs(t, e, l, o) {
        return Mi(t, e, l, o), Ai(t);
      }
      function ya(t, e) {
        return Mi(t, null, null, e), Ai(t);
      }
      function Ic(t, e, l) {
        t.lanes |= l;
        var o = t.alternate;
        o !== null && (o.lanes |= l);
        for (var u = !1, m = t.return; m !== null; )
          m.childLanes |= l, o = m.alternate, o !== null && (o.childLanes |= l), m.tag === 22 && (t = m.stateNode, t === null || t._visibility & 1 || (u = !0)), t = m, m = m.return;
        return t.tag === 3 ? (m = t.stateNode, u && e !== null && (u = 31 - He(l), t = m.hiddenUpdates, o = t[u], o === null ? t[u] = [e] : o.push(e), e.lane = l | 536870912), m) : null;
      }
      function Ai(t) {
        if (50 < Pl)
          throw Pl = 0, Ko = null, Error(s(185));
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
          return u === null ? e.next = e : (e.next = u.next, u.next = e), o.pending = e, e = Ai(t), Ic(t, null, l), e;
        }
        return Mi(t, o, e, l), Ai(t);
      }
      function Tl(t, e, l) {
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
      function Cl() {
        if (Oo) {
          var t = el;
          if (t !== null) throw t;
        }
      }
      function Ml(t, e, l, o) {
        Oo = !1;
        var u = t.updateQueue;
        Pn = !1;
        var m = u.firstBaseUpdate, _ = u.lastBaseUpdate, O = u.shared.pending;
        if (O !== null) {
          u.shared.pending = null;
          var J = O, P = J.next;
          J.next = null, _ === null ? m = P : _.next = P, _ = J;
          var nt = t.alternate;
          nt !== null && (nt = nt.updateQueue, O = nt.lastBaseUpdate, O !== _ && (O === null ? nt.firstBaseUpdate = P : O.next = P, nt.lastBaseUpdate = J));
        }
        if (m !== null) {
          var tt = u.baseState;
          _ = 0, nt = P = J = null, O = m;
          do {
            var rt = O.lane & -536870913, xt = rt !== O.lane;
            if (xt ? (Tt & rt) === rt : (o & rt) === rt) {
              rt !== 0 && rt === tl && (Oo = !0), nt !== null && (nt = nt.next = {
                lane: 0,
                tag: O.tag,
                payload: O.payload,
                callback: null,
                next: null
              });
              t: {
                var pe = t, ti = O;
                rt = e;
                var Oa = l;
                switch (ti.tag) {
                  case 1:
                    if (pe = ti.payload, typeof pe == "function") {
                      tt = pe.call(
                        Oa,
                        tt,
                        rt
                      );
                      break t;
                    }
                    tt = pe;
                    break t;
                  case 3:
                    pe.flags = pe.flags & -65537 | 128;
                  case 0:
                    if (pe = ti.payload, rt = typeof pe == "function" ? pe.call(Oa, tt, rt) : pe, rt == null) break t;
                    tt = co({}, tt, rt);
                    break t;
                  case 2:
                    Pn = !0;
                }
              }
              rt = O.callback, rt !== null && (t.flags |= 64, xt && (t.flags |= 8192), xt = u.callbacks, xt === null ? u.callbacks = [rt] : xt.push(rt));
            } else
              xt = {
                lane: rt,
                tag: O.tag,
                payload: O.payload,
                callback: O.callback,
                next: null
              }, nt === null ? (P = nt = xt, J = tt) : nt = nt.next = xt, _ |= rt;
            if (O = O.next, O === null) {
              if (O = u.shared.pending, O === null)
                break;
              xt = O, O = xt.next, xt.next = null, u.lastBaseUpdate = xt, u.shared.pending = null;
            }
          } while (!0);
          nt === null && (J = tt), u.baseState = J, u.firstBaseUpdate = P, u.lastBaseUpdate = nt, m === null && (u.shared.lanes = 0), ea |= _, t.lanes = _, t.memoizedState = tt;
        }
      }
      function Pc(t, e) {
        if (typeof t != "function")
          throw Error(s(191, t));
        t.call(e);
      }
      function tu(t, e) {
        var l = t.callbacks;
        if (l !== null)
          for (t.callbacks = null, t = 0; t < l.length; t++)
            Pc(l[t], e);
      }
      function eu(t, e) {
        t = Dn, T(dr, t), T(il, e), Dn = t | e.baseLanes;
      }
      function gs() {
        T(dr, Dn), T(il, il.current);
      }
      function bs() {
        Dn = dr.current, k(il), k(dr);
      }
      function Kn(t) {
        var e = t.alternate;
        T(It, It.current & 1), T(Le, t), $e === null && (e === null || il.current !== null || e.memoizedState !== null) && ($e = t);
      }
      function vs(t) {
        T(It, It.current), T(Le, t), $e === null && ($e = t);
      }
      function nu(t) {
        t.tag === 22 ? (T(It, It.current), T(Le, t), $e === null && ($e = t)) : Qn();
      }
      function Qn() {
        T(It, It.current), T(Le, Le.current);
      }
      function Re(t) {
        k(Le), $e === t && ($e = null), k(It);
      }
      function ji(t) {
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
        return On = m, wt = e, e.memoizedState = null, e.updateQueue = null, e.lanes = 0, mt.H = t === null || t.memoizedState === null ? Mf : Ro, Aa = !1, m = l(o, u), Aa = !1, rl && (m = lu(
          e,
          l,
          o,
          u
        )), au(t), m;
      }
      function au(t) {
        mt.H = $l;
        var e = Dt !== null && Dt.next !== null;
        if (On = 0, te = Dt = wt = null, fr = !1, Jl = 0, sl = null, e) throw Error(s(300));
        t === null || ee || (t = t.dependencies, t !== null && qa(t) && (ee = !0));
      }
      function lu(t, e, l, o) {
        wt = t;
        var u = 0;
        do {
          if (rl && (sl = null), Jl = 0, rl = !1, 25 <= u) throw Error(s(301));
          if (u += 1, te = Dt = null, t.updateQueue != null) {
            var m = t.updateQueue;
            m.lastEffect = null, m.events = null, m.stores = null, m.memoCache != null && (m.memoCache.index = 0);
          }
          mt.H = Af, m = e(l, o);
        } while (rl);
        return m;
      }
      function Lh() {
        var t = mt.H, e = t.useState()[0];
        return e = typeof e.then == "function" ? Al(e) : e, t = t.useState()[0], (Dt !== null ? Dt.memoizedState : null) !== t && (wt.flags |= 1024), e;
      }
      function ws() {
        var t = mr !== 0;
        return mr = 0, t;
      }
      function _s(t, e, l) {
        e.updateQueue = t.updateQueue, e.flags &= -2053, t.lanes &= ~l;
      }
      function ks(t) {
        if (fr) {
          for (t = t.memoizedState; t !== null; ) {
            var e = t.queue;
            e !== null && (e.pending = null), t = t.next;
          }
          fr = !1;
        }
        On = 0, te = Dt = wt = null, rl = !1, Jl = mr = 0, sl = null;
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
      function Oi() {
        return { lastEffect: null, events: null, stores: null, memoCache: null };
      }
      function Al(t) {
        var e = Jl;
        return Jl += 1, sl === null && (sl = []), t = _t(sl, t, e), e = wt, (te === null ? e.memoizedState : te.next) === null && (e = e.alternate, mt.H = e === null || e.memoizedState === null ? Mf : Ro), t;
      }
      function Ri(t) {
        if (t !== null && typeof t == "object") {
          if (typeof t.then == "function") return Al(t);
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
        if (e == null && (e = { data: [], index: 0 }), l === null && (l = Oi(), wt.updateQueue = l), l.memoCache = e, l = e.data[e.index], l === void 0)
          for (l = e.data[e.index] = Array(t), o = 0; o < t; o++)
            l[o] = dg;
        return e.index++, l;
      }
      function En(t, e) {
        return typeof e == "function" ? e(t) : e;
      }
      function Di(t) {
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
          var O = _ = null, J = null, P = e, nt = !1;
          do {
            var tt = P.lane & -536870913;
            if (tt !== P.lane ? (Tt & tt) === tt : (On & tt) === tt) {
              var rt = P.revertLane;
              if (rt === 0)
                J !== null && (J = J.next = {
                  lane: 0,
                  revertLane: 0,
                  gesture: null,
                  action: P.action,
                  hasEagerState: P.hasEagerState,
                  eagerState: P.eagerState,
                  next: null
                }), tt === tl && (nt = !0);
              else if ((On & rt) === rt) {
                P = P.next, rt === tl && (nt = !0);
                continue;
              } else
                tt = {
                  lane: 0,
                  revertLane: P.revertLane,
                  gesture: null,
                  action: P.action,
                  hasEagerState: P.hasEagerState,
                  eagerState: P.eagerState,
                  next: null
                }, J === null ? (O = J = tt, _ = m) : J = J.next = tt, wt.lanes |= rt, ea |= rt;
              tt = P.action, Aa && l(m, tt), m = P.hasEagerState ? P.eagerState : l(m, tt);
            } else
              rt = {
                lane: tt,
                revertLane: P.revertLane,
                gesture: P.gesture,
                action: P.action,
                hasEagerState: P.hasEagerState,
                eagerState: P.eagerState,
                next: null
              }, J === null ? (O = J = rt, _ = m) : J = J.next = rt, wt.lanes |= tt, ea |= tt;
            P = P.next;
          } while (P !== null && P !== e);
          if (J === null ? _ = m : J.next = O, !qe(m, t.memoizedState) && (ee = !0, nt && (l = el, l !== null)))
            throw l;
          t.memoizedState = m, t.baseState = _, t.baseQueue = J, o.lastRenderedState = m;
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
        if (_ && (u.memoizedState = l, ee = !0), u = u.queue, Cs(ou.bind(null, o, u, t), [
          t
        ]), u.getSnapshot !== e || _ || te !== null && te.memoizedState.tag & 1) {
          if (o.flags |= 2048, Ga(
            9,
            { destroy: void 0 },
            su.bind(
              null,
              o,
              u,
              l,
              e
            ),
            null
          ), Bt === null) throw Error(s(349));
          m || (On & 127) !== 0 || ru(o, e, l);
        }
        return l;
      }
      function ru(t, e, l) {
        t.flags |= 16384, t = { getSnapshot: e, value: l }, e = wt.updateQueue, e === null ? (e = Oi(), wt.updateQueue = e, e.stores = [t]) : (l = e.stores, l === null ? e.stores = [t] : l.push(t));
      }
      function su(t, e, l, o) {
        e.value = l, e.getSnapshot = o, cu(e) && uu(t);
      }
      function ou(t, e, l) {
        return l(function() {
          cu(e) && uu(t);
        });
      }
      function cu(t) {
        var e = t.getSnapshot;
        t = t.value;
        try {
          var l = e();
          return !qe(t, l);
        } catch {
          return !0;
        }
      }
      function uu(t) {
        var e = ya(t, 2);
        e !== null && Te(e, t, 2);
      }
      function zs(t) {
        var e = _e();
        if (typeof t == "function") {
          var l = t;
          if (t = l(), Aa) {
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
      function du(t, e, l, o) {
        return t.baseState = l, Es(
          t,
          Dt,
          typeof o == "function" ? o : En
        );
      }
      function Gh(t, e, l, o, u) {
        if (Ui(t)) throw Error(s(485));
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
          mt.T !== null ? l(!0) : m.isTransition = !1, o(m), l = e.pending, l === null ? (m.next = e.pending = m, fu(e, m)) : (m.next = l.next, e.pending = l.next = m);
        }
      }
      function fu(t, e) {
        var l = e.action, o = e.payload, u = t.state;
        if (e.isTransition) {
          var m = mt.T, _ = {};
          mt.T = _;
          try {
            var O = l(u, o), J = mt.S;
            J !== null && J(_, O), mu(t, e, O);
          } catch (P) {
            Ts(t, e, P);
          } finally {
            m !== null && _.types !== null && (m.types = _.types), mt.T = m;
          }
        } else
          try {
            m = l(u, o), mu(t, e, m);
          } catch (P) {
            Ts(t, e, P);
          }
      }
      function mu(t, e, l) {
        l !== null && typeof l == "object" && typeof l.then == "function" ? l.then(
          function(o) {
            pu(t, e, o);
          },
          function(o) {
            return Ts(t, e, o);
          }
        ) : pu(t, e, l);
      }
      function pu(t, e, l) {
        e.status = "fulfilled", e.value = l, hu(e), t.state = l, e = t.pending, e !== null && (l = e.next, l === e ? t.pending = null : (l = l.next, e.next = l, fu(t, l)));
      }
      function Ts(t, e, l) {
        var o = t.pending;
        if (t.pending = null, o !== null) {
          o = o.next;
          do
            e.status = "rejected", e.reason = l, hu(e), e = e.next;
          while (e !== o);
        }
        t.action = null;
      }
      function hu(t) {
        t = t.listeners;
        for (var e = 0; e < t.length; e++) (0, t[e])();
      }
      function gu(t, e) {
        return e;
      }
      function bu(t, e) {
        if (Ct) {
          var l = Bt.formState;
          if (l !== null) {
            t: {
              var o = wt;
              if (Ct) {
                if (Gt) {
                  var u = l0(
                    Gt,
                    Ze
                  );
                  if (u) {
                    Gt = ff(u), o = i0(u);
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
          lastRenderedReducer: gu,
          lastRenderedState: e
        }, l.queue = o, l = Du.bind(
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
        }, o.queue = u, l = Gh.bind(
          null,
          wt,
          u,
          m,
          l
        ), u.dispatch = l, o.memoizedState = t, [e, l, !1];
      }
      function vu(t) {
        var e = Ft();
        return yu(e, Dt, t);
      }
      function yu(t, e, l) {
        if (e = Es(
          t,
          e,
          gu
        )[0], t = Di(En)[0], typeof e == "object" && e !== null && typeof e.then == "function")
          try {
            var o = Al(e);
          } catch (_) {
            throw _ === nl ? cr : _;
          }
        else o = e;
        e = Ft();
        var u = e.queue, m = u.dispatch;
        return l !== e.memoizedState && (wt.flags |= 2048, Ga(
          9,
          { destroy: void 0 },
          Yh.bind(null, u, l),
          null
        )), [o, m, t];
      }
      function Yh(t, e) {
        t.action = e;
      }
      function xu(t) {
        var e = Ft(), l = Dt;
        if (l !== null)
          return yu(e, l, t);
        Ft(), e = e.memoizedState, l = Ft();
        var o = l.queue.dispatch;
        return l.memoizedState = t, [e, o, !1];
      }
      function Ga(t, e, l, o) {
        return t = { tag: t, create: l, deps: o, inst: e, next: null }, e = wt.updateQueue, e === null && (e = Oi(), wt.updateQueue = e), l = e.lastEffect, l === null ? e.lastEffect = t.next = t : (o = l.next, l.next = t, t.next = o, e.lastEffect = t), t;
      }
      function wu() {
        return Ft().memoizedState;
      }
      function Bi(t, e, l, o) {
        var u = _e();
        wt.flags |= t, u.memoizedState = Ga(
          1 | e,
          { destroy: void 0 },
          l,
          o === void 0 ? null : o
        );
      }
      function Hi(t, e, l, o) {
        var u = Ft();
        o = o === void 0 ? null : o;
        var m = u.memoizedState.inst;
        Dt !== null && o !== null && ys(o, Dt.memoizedState.deps) ? u.memoizedState = Ga(e, m, l, o) : (wt.flags |= t, u.memoizedState = Ga(
          1 | e,
          m,
          l,
          o
        ));
      }
      function _u(t, e) {
        Bi(8390656, 8, t, e);
      }
      function Cs(t, e) {
        Hi(2048, 8, t, e);
      }
      function Vh(t) {
        wt.flags |= 4;
        var e = wt.updateQueue;
        if (e === null)
          e = Oi(), wt.updateQueue = e, e.events = [t];
        else {
          var l = e.events;
          l === null ? e.events = [t] : l.push(t);
        }
      }
      function ku(t) {
        var e = Ft().memoizedState;
        return Vh({ ref: e, nextImpl: t }), function() {
          if ((Nt & 2) !== 0)
            throw Error(s(440));
          return e.impl.apply(void 0, arguments);
        };
      }
      function Su(t, e) {
        return Hi(4, 2, t, e);
      }
      function Eu(t, e) {
        return Hi(4, 4, t, e);
      }
      function Nu(t, e) {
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
      function zu(t, e, l) {
        l = l != null ? l.concat([t]) : null, Hi(
          4,
          4,
          Nu.bind(null, e, t),
          l
        );
      }
      function Ms() {
      }
      function Tu(t, e) {
        var l = Ft();
        e = e === void 0 ? null : e;
        var o = l.memoizedState;
        return e !== null && ys(e, o[1]) ? o[0] : (l.memoizedState = [t, e], t);
      }
      function Cu(t, e) {
        var l = Ft();
        e = e === void 0 ? null : e;
        var o = l.memoizedState;
        if (e !== null && ys(e, o[1]))
          return o[0];
        if (o = t(), Aa) {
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
        return l === void 0 || (On & 1073741824) !== 0 && (Tt & 261930) === 0 ? t.memoizedState = e : (t.memoizedState = l, t = Ed(), wt.lanes |= t, ea |= t, l);
      }
      function Mu(t, e, l, o) {
        return qe(l, e) ? l : il.current !== null ? (t = As(t, l, o), qe(t, e) || (ee = !0), t) : (On & 42) === 0 || (On & 1073741824) !== 0 && (Tt & 261930) === 0 ? (ee = !0, t.memoizedState = l) : (t = Ed(), wt.lanes |= t, ea |= t, e);
      }
      function Au(t, e, l, o, u) {
        var m = An();
        oe(
          m !== 0 && 8 > m ? m : 8
        );
        var _ = mt.T, O = {};
        mt.T = O, Os(t, !1, e, l);
        try {
          var J = u(), P = mt.S;
          if (P !== null && P(O, J), J !== null && typeof J == "object" && typeof J.then == "function") {
            var nt = ds(
              J,
              o
            );
            jl(
              t,
              e,
              nt,
              De(t)
            );
          } else
            jl(
              t,
              e,
              o,
              De(t)
            );
        } catch (tt) {
          jl(
            t,
            e,
            { then: function() {
            }, status: "rejected", reason: tt },
            De()
          );
        } finally {
          oe(m), _ !== null && O.types !== null && (_.types = O.types), mt.T = _;
        }
      }
      function ju(t) {
        var e = t.memoizedState;
        if (e !== null) return e;
        e = {
          memoizedState: Za,
          baseState: Za,
          baseQueue: null,
          queue: {
            pending: null,
            lanes: 0,
            dispatch: null,
            lastRenderedReducer: En,
            lastRenderedState: Za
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
        return Pt(Ea);
      }
      function Ou() {
        return Ft().memoizedState;
      }
      function Ru() {
        return Ft().memoizedState;
      }
      function Kh(t) {
        for (var e = t.return; e !== null; ) {
          switch (e.tag) {
            case 24:
            case 3:
              var l = De();
              t = Yn(l);
              var o = Vn(e, t, l);
              o !== null && (Te(o, e, l), Tl(o, e, l)), e = { cache: wn() }, t.payload = e;
              return;
          }
          e = e.return;
        }
      }
      function Qh(t, e, l) {
        var o = De();
        l = {
          lane: o,
          revertLane: 0,
          gesture: null,
          action: l,
          hasEagerState: !1,
          eagerState: null,
          next: null
        }, Ui(t) ? Bu(e, l) : (l = fs(t, e, l, o), l !== null && (Te(l, t, o), Hu(l, e, o)));
      }
      function Du(t, e, l) {
        var o = De();
        jl(t, e, l, o);
      }
      function jl(t, e, l, o) {
        var u = {
          lane: o,
          revertLane: 0,
          gesture: null,
          action: l,
          hasEagerState: !1,
          eagerState: null,
          next: null
        };
        if (Ui(t)) Bu(e, u);
        else {
          var m = t.alternate;
          if (t.lanes === 0 && (m === null || m.lanes === 0) && (m = e.lastRenderedReducer, m !== null))
            try {
              var _ = e.lastRenderedState, O = m(_, l);
              if (u.hasEagerState = !0, u.eagerState = O, qe(O, _))
                return Mi(t, e, u, 0), Bt === null && Ci(), !1;
            } catch {
            } finally {
            }
          if (l = fs(t, e, u, o), l !== null)
            return Te(l, t, o), Hu(l, e, o), !0;
        }
        return !1;
      }
      function Os(t, e, l, o) {
        if (o = {
          lane: 2,
          revertLane: Nl(),
          gesture: null,
          action: o,
          hasEagerState: !1,
          eagerState: null,
          next: null
        }, Ui(t)) {
          if (e) throw Error(s(479));
        } else
          e = fs(
            t,
            l,
            o,
            2
          ), e !== null && Te(e, t, 2);
      }
      function Ui(t) {
        var e = t.alternate;
        return t === wt || e !== null && e === wt;
      }
      function Bu(t, e) {
        rl = fr = !0;
        var l = t.pending;
        l === null ? e.next = e : (e.next = l.next, l.next = e), t.pending = e;
      }
      function Hu(t, e, l) {
        if ((l & 4194048) !== 0) {
          var o = e.lanes;
          o &= t.pendingLanes, l |= o, e.lanes = l, x(t, l);
        }
      }
      function Rs(t, e, l, o) {
        e = t.memoizedState, l = l(o, e), l = l == null ? e : co({}, e, l), t.memoizedState = l, t.lanes === 0 && (t.updateQueue.baseState = l);
      }
      function Uu(t, e, l, o, u, m, _) {
        return t = t.stateNode, typeof t.shouldComponentUpdate == "function" ? t.shouldComponentUpdate(o, m, _) : e.prototype && e.prototype.isPureReactComponent ? !va(l, o) || !va(u, m) : !0;
      }
      function qu(t, e, l, o) {
        t = e.state, typeof e.componentWillReceiveProps == "function" && e.componentWillReceiveProps(l, o), typeof e.UNSAFE_componentWillReceiveProps == "function" && e.UNSAFE_componentWillReceiveProps(l, o), e.state !== t && Do.enqueueReplaceState(e, e.state, null);
      }
      function xa(t, e) {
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
      function qi(t, e) {
        try {
          var l = t.onUncaughtError;
          l(e.value, { componentStack: e.stack });
        } catch (o) {
          setTimeout(function() {
            throw o;
          });
        }
      }
      function Lu(t, e, l) {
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
          qi(t, e);
        }, l;
      }
      function Gu(t) {
        return t = Yn(t), t.tag = 3, t;
      }
      function Yu(t, e, l, o) {
        var u = l.type.getDerivedStateFromError;
        if (typeof u == "function") {
          var m = o.value;
          t.payload = function() {
            return u(m);
          }, t.callback = function() {
            Lu(e, l, o);
          };
        }
        var _ = l.stateNode;
        _ !== null && typeof _.componentDidCatch == "function" && (t.callback = function() {
          Lu(e, l, o), typeof u != "function" && (na === null ? na = /* @__PURE__ */ new Set([this]) : na.add(this));
          var O = o.stack;
          this.componentDidCatch(o.value, {
            componentStack: O !== null ? O : ""
          });
        });
      }
      function Xh(t, e, l, o, u) {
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
                return $e === null ? Ji() : l.alternate === null && $t === 0 && ($t = 3), l.flags &= -257, l.flags |= 65536, l.lanes = u, o === ur ? l.flags |= 16384 : (e = l.updateQueue, e === null ? l.updateQueue = /* @__PURE__ */ new Set([o]) : e.add(o), lo(t, o, u)), !1;
              case 22:
                return l.flags |= 65536, o === ur ? l.flags |= 16384 : (e = l.updateQueue, e === null ? (e = {
                  transitions: null,
                  markerInstances: null,
                  retryQueue: /* @__PURE__ */ new Set([o])
                }, l.updateQueue = e) : (l = e.retryQueue, l === null ? e.retryQueue = /* @__PURE__ */ new Set([o]) : l.add(o)), lo(t, o, u)), !1;
            }
            throw Error(s(435, l.tag));
          }
          return lo(t, o, u), Ji(), !1;
        }
        if (Ct)
          return e = Le.current, e !== null ? ((e.flags & 65536) === 0 && (e.flags |= 256), e.flags |= 65536, e.lanes = u, o !== zo && (t = Error(s(422), { cause: o }), ha(
            q(t, l)
          ))) : (o !== zo && (e = Error(s(423), {
            cause: o
          }), ha(
            q(e, l)
          )), t = t.current.alternate, t.flags |= 65536, u &= -u, t.lanes |= u, o = q(o, l), u = Ds(
            t.stateNode,
            o,
            u
          ), hs(t, u), $t !== 4 && ($t = 2)), !1;
        var m = Error(s(520), { cause: o });
        if (m = q(m, l), Fl === null ? Fl = [m] : Fl.push(m), $t !== 4 && ($t = 2), e === null) return !0;
        o = q(o, l), l = e;
        do {
          switch (l.tag) {
            case 3:
              return l.flags |= 65536, t = u & -u, l.lanes |= t, t = Ds(l.stateNode, o, t), hs(l, t), !1;
            case 1:
              if (e = l.type, m = l.stateNode, (l.flags & 128) === 0 && (typeof e.getDerivedStateFromError == "function" || m !== null && typeof m.componentDidCatch == "function" && (na === null || !na.has(
                m
              ))))
                return l.flags |= 65536, u &= -u, l.lanes |= u, u = Gu(u), Yu(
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
        e.child = t === null ? Cf(e, null, l, o) : Ma(
          e,
          t.child,
          l,
          o
        );
      }
      function Vu(t, e, l, o, u) {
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
        ), O = ws(), t !== null && !ee ? (_s(t, e, u), Nn(t, e, u)) : (Ct && O && Q(e), e.flags |= 1, de(t, e, o, u), e.child);
      }
      function Ku(t, e, l, o, u) {
        if (t === null) {
          var m = l.type;
          return typeof m == "function" && !io(m) && m.defaultProps === void 0 && l.compare === null ? (e.tag = 15, e.type = m, Qu(
            t,
            e,
            m,
            o,
            u
          )) : (t = Wi(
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
          if (l = l.compare, l = l !== null ? l : va, l(_, o) && t.ref === e.ref)
            return Nn(
              t,
              e,
              u
            );
        }
        return e.flags |= 1, t = Cn(m, o), t.ref = e.ref, t.return = e, e.child = t;
      }
      function Qu(t, e, l, o, u) {
        if (t !== null) {
          var m = t.memoizedProps;
          if (va(m, o) && t.ref === e.ref)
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
      function Xu(t, e, l, o) {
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
            return Zu(
              t,
              e,
              m,
              l,
              o
            );
          }
          if ((l & 536870912) !== 0)
            e.memoizedState = { baseLanes: 0, cachePool: null }, t !== null && La(
              e,
              m !== null ? m.cachePool : null
            ), m !== null ? eu(e, m) : gs(), nu(e);
          else
            return o = e.lanes = 536870912, Zu(
              t,
              e,
              m !== null ? m.baseLanes | l : l,
              l,
              o
            );
        } else
          m !== null ? (La(e, m.cachePool), eu(e, m), Qn(), e.memoizedState = null) : (t !== null && La(e, null), gs(), Qn());
        return de(t, e, u, l), e.child;
      }
      function Ol(t, e) {
        return t !== null && t.tag === 22 || e.stateNode !== null || (e.stateNode = {
          _visibility: 1,
          _pendingMarkers: null,
          _retryCache: null,
          _transitions: null
        }), e.sibling;
      }
      function Zu(t, e, l, o, u) {
        var m = zl();
        return m = m === null ? null : {
          parent: Mn ? Yt._currentValue : Yt._currentValue2,
          pool: m
        }, e.memoizedState = {
          baseLanes: l,
          cachePool: m
        }, t !== null && La(e, null), gs(), nu(e), t !== null && dn(t, e, o, !0), e.childLanes = u, null;
      }
      function Li(t, e) {
        return e = Yi(
          { mode: e.mode, children: e.children },
          t.mode
        ), e.ref = t.ref, t.child = e, e.return = t, e;
      }
      function Ju(t, e, l) {
        return Ma(e, t.child, null, l), t = Li(
          e,
          e.pendingProps
        ), t.flags |= 2, Re(e), e.memoizedState = null, t;
      }
      function Zh(t, e, l) {
        var o = e.pendingProps, u = (e.flags & 128) !== 0;
        if (e.flags &= -129, t === null) {
          if (Ct) {
            if (o.mode === "hidden")
              return t = Li(e, o), e.lanes = 536870912, Ol(null, t);
            if (vs(e), (t = Gt) ? (t = p0(
              t,
              Ze
            ), t !== null && (e.memoizedState = {
              dehydrated: t,
              treeContext: Wn !== null ? { id: pn, overflow: hn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = Qd(t), l.return = e, e.child = l, me = e, Gt = null)) : t = null, t === null) throw bt(e);
            return e.lanes = 536870912, null;
          }
          return Li(e, o);
        }
        var m = t.memoizedState;
        if (m !== null) {
          var _ = m.dehydrated;
          if (vs(e), u)
            if (e.flags & 256)
              e.flags &= -257, e = Ju(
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
              throw m.retryLane = _, ya(t, _), Te(o, t, _), Bo;
            Ji(), e = Ju(
              t,
              e,
              l
            );
          } else
            t = m.treeContext, xe && (Gt = c0(_), me = e, Ct = !0, In = null, Ze = !1, t !== null && lt(e, t)), e = Li(e, o), e.flags |= 4096;
          return e;
        }
        return t = Cn(t.child, {
          mode: o.mode,
          children: o.children
        }), t.ref = e.ref, e.child = t, t.return = e, t;
      }
      function Gi(t, e) {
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
        ), o = ws(), t !== null && !ee ? (_s(t, e, u), Nn(t, e, u)) : (Ct && o && Q(e), e.flags |= 1, de(t, e, l, u), e.child);
      }
      function $u(t, e, l, o, u, m) {
        return xn(e), e.updateQueue = null, l = lu(
          e,
          o,
          l,
          u
        ), au(t), o = ws(), t !== null && !ee ? (_s(t, e, m), Nn(t, e, m)) : (Ct && o && Q(e), e.flags |= 1, de(t, e, l, m), e.child);
      }
      function Wu(t, e, l, o, u) {
        if (xn(e), e.stateNode === null) {
          var m = Wa, _ = l.contextType;
          typeof _ == "object" && _ !== null && (m = Pt(_)), m = new l(o, m), e.memoizedState = m.state !== null && m.state !== void 0 ? m.state : null, m.updater = Do, e.stateNode = m, m._reactInternals = e, m = e.stateNode, m.props = o, m.state = e.memoizedState, m.refs = {}, ms(e), _ = l.contextType, m.context = typeof _ == "object" && _ !== null ? Pt(_) : Wa, m.state = e.memoizedState, _ = l.getDerivedStateFromProps, typeof _ == "function" && (Rs(
            e,
            l,
            _,
            o
          ), m.state = e.memoizedState), typeof l.getDerivedStateFromProps == "function" || typeof m.getSnapshotBeforeUpdate == "function" || typeof m.UNSAFE_componentWillMount != "function" && typeof m.componentWillMount != "function" || (_ = m.state, typeof m.componentWillMount == "function" && m.componentWillMount(), typeof m.UNSAFE_componentWillMount == "function" && m.UNSAFE_componentWillMount(), _ !== m.state && Do.enqueueReplaceState(
            m,
            m.state,
            null
          ), Ml(e, o, m, u), Cl(), m.state = e.memoizedState), typeof m.componentDidMount == "function" && (e.flags |= 4194308), o = !0;
        } else if (t === null) {
          m = e.stateNode;
          var O = e.memoizedProps, J = xa(l, O);
          m.props = J;
          var P = m.context, nt = l.contextType;
          _ = Wa, typeof nt == "object" && nt !== null && (_ = Pt(nt));
          var tt = l.getDerivedStateFromProps;
          nt = typeof tt == "function" || typeof m.getSnapshotBeforeUpdate == "function", O = e.pendingProps !== O, nt || typeof m.UNSAFE_componentWillReceiveProps != "function" && typeof m.componentWillReceiveProps != "function" || (O || P !== _) && qu(
            e,
            m,
            o,
            _
          ), Pn = !1;
          var rt = e.memoizedState;
          m.state = rt, Ml(e, o, m, u), Cl(), P = e.memoizedState, O || rt !== P || Pn ? (typeof tt == "function" && (Rs(
            e,
            l,
            tt,
            o
          ), P = e.memoizedState), (J = Pn || Uu(
            e,
            l,
            J,
            o,
            rt,
            P,
            _
          )) ? (nt || typeof m.UNSAFE_componentWillMount != "function" && typeof m.componentWillMount != "function" || (typeof m.componentWillMount == "function" && m.componentWillMount(), typeof m.UNSAFE_componentWillMount == "function" && m.UNSAFE_componentWillMount()), typeof m.componentDidMount == "function" && (e.flags |= 4194308)) : (typeof m.componentDidMount == "function" && (e.flags |= 4194308), e.memoizedProps = o, e.memoizedState = P), m.props = o, m.state = P, m.context = _, o = J) : (typeof m.componentDidMount == "function" && (e.flags |= 4194308), o = !1);
        } else {
          m = e.stateNode, ps(t, e), _ = e.memoizedProps, nt = xa(l, _), m.props = nt, tt = e.pendingProps, rt = m.context, P = l.contextType, J = Wa, typeof P == "object" && P !== null && (J = Pt(P)), O = l.getDerivedStateFromProps, (P = typeof O == "function" || typeof m.getSnapshotBeforeUpdate == "function") || typeof m.UNSAFE_componentWillReceiveProps != "function" && typeof m.componentWillReceiveProps != "function" || (_ !== tt || rt !== J) && qu(
            e,
            m,
            o,
            J
          ), Pn = !1, rt = e.memoizedState, m.state = rt, Ml(e, o, m, u), Cl();
          var xt = e.memoizedState;
          _ !== tt || rt !== xt || Pn || t !== null && t.dependencies !== null && qa(t.dependencies) ? (typeof O == "function" && (Rs(
            e,
            l,
            O,
            o
          ), xt = e.memoizedState), (nt = Pn || Uu(
            e,
            l,
            nt,
            o,
            rt,
            xt,
            J
          ) || t !== null && t.dependencies !== null && qa(t.dependencies)) ? (P || typeof m.UNSAFE_componentWillUpdate != "function" && typeof m.componentWillUpdate != "function" || (typeof m.componentWillUpdate == "function" && m.componentWillUpdate(o, xt, J), typeof m.UNSAFE_componentWillUpdate == "function" && m.UNSAFE_componentWillUpdate(
            o,
            xt,
            J
          )), typeof m.componentDidUpdate == "function" && (e.flags |= 4), typeof m.getSnapshotBeforeUpdate == "function" && (e.flags |= 1024)) : (typeof m.componentDidUpdate != "function" || _ === t.memoizedProps && rt === t.memoizedState || (e.flags |= 4), typeof m.getSnapshotBeforeUpdate != "function" || _ === t.memoizedProps && rt === t.memoizedState || (e.flags |= 1024), e.memoizedProps = o, e.memoizedState = xt), m.props = o, m.state = xt, m.context = J, o = nt) : (typeof m.componentDidUpdate != "function" || _ === t.memoizedProps && rt === t.memoizedState || (e.flags |= 4), typeof m.getSnapshotBeforeUpdate != "function" || _ === t.memoizedProps && rt === t.memoizedState || (e.flags |= 1024), o = !1);
        }
        return m = o, Gi(t, e), o = (e.flags & 128) !== 0, m || o ? (m = e.stateNode, l = o && typeof l.getDerivedStateFromError != "function" ? null : m.render(), e.flags |= 1, t !== null && o ? (e.child = Ma(
          e,
          t.child,
          null,
          u
        ), e.child = Ma(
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
      function Fu(t, e, l, o) {
        return Ne(), e.flags |= 256, de(t, e, l, o), e.child;
      }
      function Hs(t) {
        return { baseLanes: t, cachePool: zi() };
      }
      function Us(t, e, l) {
        return t = t !== null ? t.childLanes & ~l : 0, e && (t |= Ye), t;
      }
      function Iu(t, e, l) {
        var o = e.pendingProps, u = !1, m = (e.flags & 128) !== 0, _;
        if ((_ = m) || (_ = t !== null && t.memoizedState === null ? !1 : (It.current & 2) !== 0), _ && (u = !0, e.flags &= -129), _ = (e.flags & 32) !== 0, e.flags &= -33, t === null) {
          if (Ct) {
            if (u ? Kn(e) : Qn(), (t = Gt) ? (t = h0(
              t,
              Ze
            ), t !== null && (e.memoizedState = {
              dehydrated: t,
              treeContext: Wn !== null ? { id: pn, overflow: hn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = Qd(t), l.return = e, e.child = l, me = e, Gt = null)) : t = null, t === null) throw bt(e);
            return xo(t) ? e.lanes = 32 : e.lanes = 536870912, null;
          }
          var O = o.children;
          return o = o.fallback, u ? (Qn(), u = e.mode, O = Yi(
            { mode: "hidden", children: O },
            u
          ), o = ka(
            o,
            u,
            l,
            null
          ), O.return = e, o.return = e, O.sibling = o, e.child = O, o = e.child, o.memoizedState = Hs(l), o.childLanes = Us(
            t,
            _,
            l
          ), e.memoizedState = Ho, Ol(null, o)) : (Kn(e), qs(e, O));
        }
        var J = t.memoizedState;
        if (J !== null && (O = J.dehydrated, O !== null)) {
          if (m)
            e.flags & 256 ? (Kn(e), e.flags &= -257, e = Ls(
              t,
              e,
              l
            )) : e.memoizedState !== null ? (Qn(), e.child = t.child, e.flags |= 128, e = null) : (Qn(), O = o.fallback, u = e.mode, o = Yi(
              { mode: "visible", children: o.children },
              u
            ), O = ka(
              O,
              u,
              l,
              null
            ), O.flags |= 2, o.return = e, O.return = e, o.sibling = O, e.child = o, Ma(
              e,
              t.child,
              null,
              l
            ), o = e.child, o.memoizedState = Hs(l), o.childLanes = Us(
              t,
              _,
              l
            ), e.memoizedState = Ho, e = Ol(null, o));
          else if (Kn(e), xo(O))
            _ = n0(O).digest, o = Error(s(419)), o.stack = "", o.digest = _, ha({ value: o, source: null, stack: null }), e = Ls(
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
            ), o !== 0 && o !== J.retryLane))
              throw J.retryLane = o, ya(t, o), Te(_, t, o), Bo;
            yo(O) || Ji(), e = Ls(
              t,
              e,
              l
            );
          } else
            yo(O) ? (e.flags |= 192, e.child = t.child, e = null) : (t = J.treeContext, xe && (Gt = u0(
              O
            ), me = e, Ct = !0, In = null, Ze = !1, t !== null && lt(e, t)), e = qs(
              e,
              o.children
            ), e.flags |= 4096);
          return e;
        }
        return u ? (Qn(), O = o.fallback, u = e.mode, J = t.child, m = J.sibling, o = Cn(J, {
          mode: "hidden",
          children: o.children
        }), o.subtreeFlags = J.subtreeFlags & 65011712, m !== null ? O = Cn(
          m,
          O
        ) : (O = ka(
          O,
          u,
          l,
          null
        ), O.flags |= 2), O.return = e, o.return = e, o.sibling = O, e.child = o, Ol(null, o), o = e.child, O = t.child.memoizedState, O === null ? O = Hs(l) : (u = O.cachePool, u !== null ? (J = Mn ? Yt._currentValue : Yt._currentValue2, u = u.parent !== J ? { parent: J, pool: J } : u) : u = zi(), O = {
          baseLanes: O.baseLanes | l,
          cachePool: u
        }), o.memoizedState = O, o.childLanes = Us(
          t,
          _,
          l
        ), e.memoizedState = Ho, Ol(t.child, o)) : (Kn(e), l = t.child, t = l.sibling, l = Cn(l, {
          mode: "visible",
          children: o.children
        }), l.return = e, l.sibling = null, t !== null && (_ = e.deletions, _ === null ? (e.deletions = [t], e.flags |= 16) : _.push(t)), e.child = l, e.memoizedState = null, l);
      }
      function qs(t, e) {
        return e = Yi(
          { mode: "visible", children: e },
          t.mode
        ), e.return = t, t.child = e;
      }
      function Yi(t, e) {
        return t = i(22, t, null, e), t.lanes = 0, t;
      }
      function Ls(t, e, l) {
        return Ma(e, t.child, null, l), t = qs(
          e,
          e.pendingProps.children
        ), t.flags |= 2, e.memoizedState = null, t;
      }
      function Pu(t, e, l) {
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
      function td(t, e, l) {
        var o = e.pendingProps, u = o.revealOrder, m = o.tail;
        o = o.children;
        var _ = It.current, O = (_ & 2) !== 0;
        if (O ? (_ = _ & 1 | 2, e.flags |= 128) : _ &= 1, T(It, _), de(t, e, o, l), o = Ct ? Kl : 0, !O && t !== null && (t.flags & 128) !== 0)
          t: for (t = e.child; t !== null; ) {
            if (t.tag === 13)
              t.memoizedState !== null && Pu(t, l, e);
            else if (t.tag === 19)
              Pu(t, l, e);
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
              t = l.alternate, t !== null && ji(t) === null && (u = l), l = l.sibling;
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
              if (t = u.alternate, t !== null && ji(t) === null) {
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
        return (t.lanes & e) !== 0 ? !0 : (t = t.dependencies, !!(t !== null && qa(t)));
      }
      function Jh(t, e, l) {
        switch (e.tag) {
          case 3:
            ut(
              e,
              e.stateNode.containerInfo
            ), un(e, Yt, t.memoizedState.cache), Ne();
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
              return o.dehydrated !== null ? (Kn(e), e.flags |= 128, null) : (l & e.child.childLanes) !== 0 ? Iu(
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
                return td(
                  t,
                  e,
                  l
                );
              e.flags |= 128;
            }
            if (u = e.memoizedState, u !== null && (u.rendering = null, u.tail = null, u.lastEffect = null), T(It, It.current), o) break;
            return null;
          case 22:
            return e.lanes = 0, Xu(
              t,
              e,
              l,
              e.pendingProps
            );
          case 24:
            un(e, Yt, t.memoizedState.cache);
        }
        return Nn(t, e, l);
      }
      function ed(t, e, l) {
        if (t !== null)
          if (t.memoizedProps !== e.pendingProps)
            ee = !0;
          else {
            if (!Ys(t, l) && (e.flags & 128) === 0)
              return ee = !1, Jh(
                t,
                e,
                l
              );
            ee = (t.flags & 131072) !== 0;
          }
        else
          ee = !1, Ct && (e.flags & 1048576) !== 0 && j(e, Kl, e.index);
        switch (e.lanes = 0, e.tag) {
          case 16:
            t: {
              var o = e.pendingProps;
              if (t = vt(e.elementType), e.type = t, typeof t == "function")
                io(t) ? (o = xa(t, o), e.tag = 1, e = Wu(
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
                    e.tag = 11, e = Vu(
                      null,
                      e,
                      t,
                      o,
                      l
                    );
                    break t;
                  } else if (u === ho) {
                    e.tag = 14, e = Ku(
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
            return o = e.type, u = xa(
              o,
              e.pendingProps
            ), Wu(
              t,
              e,
              o,
              u,
              l
            );
          case 3:
            t: {
              if (ut(
                e,
                e.stateNode.containerInfo
              ), t === null) throw Error(s(387));
              var m = e.pendingProps;
              u = e.memoizedState, o = u.element, ps(t, e), Ml(e, m, null, l);
              var _ = e.memoizedState;
              if (m = _.cache, un(e, Yt, m), m !== u.cache && El(
                e,
                [Yt],
                l,
                !0
              ), Cl(), m = _.element, xe && u.isDehydrated)
                if (u = {
                  element: m,
                  isDehydrated: !1,
                  cache: _.cache
                }, e.updateQueue.baseState = u, e.memoizedState = u, e.flags & 256) {
                  e = Fu(
                    t,
                    e,
                    m,
                    l
                  );
                  break t;
                } else if (m !== o) {
                  o = q(
                    Error(s(424)),
                    e
                  ), ha(o), e = Fu(
                    t,
                    e,
                    m,
                    l
                  );
                  break t;
                } else
                  for (xe && (Gt = o0(
                    e.stateNode.containerInfo
                  ), me = e, Ct = !0, In = null, Ze = !0), l = Cf(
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
              return Gi(t, e), t === null ? (l = hf(
                e.type,
                null,
                e.pendingProps,
                null
              )) ? e.memoizedState = l : Ct || (e.stateNode = D0(
                e.type,
                e.pendingProps,
                Fn.current,
                e
              )) : e.memoizedState = hf(
                e.type,
                t.memoizedProps,
                e.pendingProps,
                t.memoizedState
              ), null;
          case 27:
            if (le)
              return St(e), t === null && le && Ct && (o = e.stateNode = wf(
                e.type,
                e.pendingProps,
                Fn.current,
                fe.current,
                !1
              ), me = e, Ze = !0, Gt = d0(
                e.type,
                o,
                Gt
              )), de(
                t,
                e,
                e.pendingProps.children,
                l
              ), Gi(t, e), t === null && (e.flags |= 4194304), e.child;
          case 5:
            return t === null && Ct && (j0(
              e.type,
              e.pendingProps,
              fe.current
            ), (u = o = Gt) && (o = f0(
              o,
              e.type,
              e.pendingProps,
              Ze
            ), o !== null ? (e.stateNode = o, me = e, Gt = s0(o), Ze = !1, u = !0) : u = !1), u || bt(e)), St(e), u = e.type, m = e.pendingProps, _ = t !== null ? t.memoizedProps : null, o = m.children, Pi(u, m) ? o = null : _ !== null && Pi(u, _) && (e.flags |= 32), e.memoizedState !== null && (u = xs(
              t,
              e,
              Lh,
              null,
              null,
              l
            ), Mn ? Ea._currentValue = u : Ea._currentValue2 = u), Gi(t, e), de(t, e, o, l), e.child;
          case 6:
            return t === null && Ct && (O0(
              e.pendingProps,
              fe.current
            ), (t = l = Gt) && (l = m0(
              l,
              e.pendingProps,
              Ze
            ), l !== null ? (e.stateNode = l, me = e, Gt = null, t = !0) : t = !1), t || bt(e)), null;
          case 13:
            return Iu(t, e, l);
          case 4:
            return ut(
              e,
              e.stateNode.containerInfo
            ), o = e.pendingProps, t === null ? e.child = Ma(
              e,
              null,
              o,
              l
            ) : de(t, e, o, l), e.child;
          case 11:
            return Vu(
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
            return Ku(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 15:
            return Qu(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 19:
            return td(
              t,
              e,
              l
            );
          case 31:
            return Zh(t, e, l);
          case 22:
            return Xu(
              t,
              e,
              l,
              e.pendingProps
            );
          case 24:
            return xn(e), o = Pt(Yt), t === null ? (u = zl(), u === null && (u = Bt, m = wn(), u.pooledCache = m, m.refCount++, m !== null && (u.pooledCacheLanes |= l), u = m), e.memoizedState = {
              parent: o,
              cache: u
            }, ms(e), un(e, Yt, u)) : ((t.lanes & l) !== 0 && (ps(t, e), Ml(e, null, null, l), Cl()), u = t.memoizedState, m = e.memoizedState, u.parent !== o ? (u = { parent: o, cache: o }, e.memoizedState = u, e.lanes === 0 && (e.memoizedState = e.updateQueue.baseState = u), un(e, Yt, o)) : (o = m.cache, un(e, Yt, o), o !== u.cache && El(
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
        throw Error(s(156, e.tag));
      }
      function tn(t) {
        t.flags |= 4;
      }
      function Vi(t) {
        mn && (t.flags |= 8);
      }
      function nd(t, e) {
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
              l && o && (m = uf(
                m,
                u.type,
                u.memoizedProps
              )), bo(t, m);
            } else if (u.tag === 6)
              m = u.stateNode, l && o && (m = df(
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
      function ad(t, e, l, o) {
        var u = !1;
        if (mn)
          for (var m = e.child; m !== null; ) {
            if (m.tag === 5) {
              var _ = m.stateNode;
              l && o && (_ = uf(
                _,
                m.type,
                m.memoizedProps
              )), of(t, _);
            } else if (m.tag === 6)
              _ = m.stateNode, l && o && (_ = df(
                _,
                m.memoizedProps
              )), of(t, _);
            else if (m.tag !== 4) {
              if (m.tag === 22 && m.memoizedState !== null)
                u = m.child, u !== null && (u.return = m), ad(t, m, !0, !0), u = !0;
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
      function ld(t, e) {
        if (mn && nd(t, e)) {
          t = e.stateNode;
          var l = t.containerInfo, o = sf();
          ad(o, e, !1, !1), t.pendingChildren = o, tn(e), e0(l, o);
        }
      }
      function Ks(t, e, l, o) {
        if (ye)
          t.memoizedProps !== o && tn(e);
        else if (mn) {
          var u = t.stateNode, m = t.memoizedProps;
          if ((t = nd(t, e)) || m !== o) {
            var _ = fe.current;
            m = t0(
              u,
              l,
              m,
              o,
              !t,
              null
            ), m === u ? e.stateNode = u : (Vi(e), ef(
              m,
              l,
              o,
              _
            ) && tn(e), e.stateNode = m, t && Vs(m, e, !1, !1));
          } else e.stateNode = u;
        }
      }
      function Qs(t, e, l, o, u) {
        if ((t.mode & 32) !== 0 && (l === null ? zg(e, o) : Tg(e, l, o))) {
          if (t.flags |= 16777216, (u & 335544128) === u || vo(e, o))
            if (af(t.stateNode, e, o))
              t.flags |= 8192;
            else if (Md()) t.flags |= 8192;
            else
              throw Ca = ur, Ao;
        } else t.flags &= -16777217;
      }
      function id(t, e) {
        if (H0(e)) {
          if (t.flags |= 16777216, !xf(e))
            if (Md()) t.flags |= 8192;
            else
              throw Ca = ur, Ao;
        } else t.flags &= -16777217;
      }
      function Ki(t, e) {
        e !== null && (t.flags |= 4), t.flags & 16384 && (e = t.tag !== 22 ? Y() : 536870912, t.lanes |= e, ul |= e);
      }
      function Rl(t, e) {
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
      function $h(t, e, l) {
        var o = e.pendingProps;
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
            return Ht(e), null;
          case 1:
            return Ht(e), null;
          case 3:
            return l = e.stateNode, o = null, t !== null && (o = t.memoizedState.cache), e.memoizedState.cache !== o && (e.flags |= 2048), Ie(Yt), ft(), l.pendingContext && (l.context = l.pendingContext, l.pendingContext = null), (t === null || t.child === null) && (Ee(e) ? tn(e) : t === null || t.memoizedState.isDehydrated && (e.flags & 256) === 0 || (e.flags |= 1024, je())), ld(t, e), Ht(e), null;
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
                t = fe.current, Ee(e) ? on(e, t) : (t = wf(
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
                on(e, m), N0(
                  e.stateNode,
                  u,
                  o,
                  m
                ) && (e.flags |= 64);
              else {
                var _ = yg(
                  u,
                  o,
                  Fn.current,
                  m,
                  e
                );
                Vi(e), Vs(_, e, !1, !1), e.stateNode = _, ef(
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
              l = t.memoizedProps, ye ? l !== o && tn(e) : mn && (l !== o ? (t = Fn.current, l = fe.current, Vi(e), e.stateNode = nf(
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
                b0(
                  t,
                  l,
                  e,
                  o
                ) || bt(e, !0);
              } else
                Vi(e), e.stateNode = nf(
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
                  v0(t, e);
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
                  y0(u, e);
                } else
                  Ne(), (e.flags & 128) === 0 && (e.memoizedState = null), e.flags |= 4;
                Ht(e), u = !1;
              } else
                u = je(), t !== null && t.memoizedState !== null && (t.memoizedState.hydrationErrors = u), u = !0;
              if (!u)
                return e.flags & 256 ? (Re(e), e) : (Re(e), null);
            }
            return Re(e), (e.flags & 128) !== 0 ? (e.lanes = l, e) : (l = o !== null, t = t !== null && t.memoizedState !== null, l && (o = e.child, u = null, o.alternate !== null && o.alternate.memoizedState !== null && o.alternate.memoizedState.cachePool !== null && (u = o.alternate.memoizedState.cachePool.pool), m = null, o.memoizedState !== null && o.memoizedState.cachePool !== null && (m = o.memoizedState.cachePool.pool), m !== u && (o.flags |= 2048)), l !== t && l && (e.child.flags |= 8192), Ki(e, e.updateQueue), Ht(e), null);
          case 4:
            return ft(), ld(t, e), t === null && kg(e.stateNode.containerInfo), Ht(e), null;
          case 10:
            return Ie(e.type), Ht(e), null;
          case 19:
            if (k(It), o = e.memoizedState, o === null) return Ht(e), null;
            if (u = (e.flags & 128) !== 0, m = o.rendering, m === null)
              if (u) Rl(o, !1);
              else {
                if ($t !== 0 || t !== null && (t.flags & 128) !== 0)
                  for (t = e.child; t !== null; ) {
                    if (m = ji(t), m !== null) {
                      for (e.flags |= 128, Rl(o, !1), t = m.updateQueue, e.updateQueue = t, Ki(e, t), e.subtreeFlags = 0, t = l, l = e.child; l !== null; )
                        Kd(l, t), l = l.sibling;
                      return T(
                        It,
                        It.current & 1 | 2
                      ), Ct && U(e, o.treeForkCount), e.child;
                    }
                    t = t.sibling;
                  }
                o.tail !== null && Ce() > Il && (e.flags |= 128, u = !0, Rl(o, !1), e.lanes = 4194304);
              }
            else {
              if (!u)
                if (t = ji(m), t !== null) {
                  if (e.flags |= 128, u = !0, t = t.updateQueue, e.updateQueue = t, Ki(e, t), Rl(o, !0), o.tail === null && o.tailMode === "hidden" && !m.alternate && !Ct)
                    return Ht(e), null;
                } else
                  2 * Ce() - o.renderingStartTime > Il && l !== 536870912 && (e.flags |= 128, u = !0, Rl(o, !1), e.lanes = 4194304);
              o.isBackwards ? (m.sibling = e.child, e.child = m) : (t = o.last, t !== null ? t.sibling = m : e.child = m, o.last = m);
            }
            return o.tail !== null ? (t = o.tail, o.rendering = t, o.tail = t.sibling, o.renderingStartTime = Ce(), t.sibling = null, l = It.current, T(
              It,
              u ? l & 1 | 2 : l & 1
            ), Ct && U(e, o.treeForkCount), t) : (Ht(e), null);
          case 22:
          case 23:
            return Re(e), bs(), o = e.memoizedState !== null, t !== null ? t.memoizedState !== null !== o && (e.flags |= 8192) : o && (e.flags |= 8192), o ? (l & 536870912) !== 0 && (e.flags & 128) === 0 && (Ht(e), e.subtreeFlags & 6 && (e.flags |= 8192)) : Ht(e), l = e.updateQueue, l !== null && Ki(e, l.retryQueue), l = null, t !== null && t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), o = null, e.memoizedState !== null && e.memoizedState.cachePool !== null && (o = e.memoizedState.cachePool.pool), o !== l && (e.flags |= 2048), t !== null && k(Ta), null;
          case 24:
            return l = null, t !== null && (l = t.memoizedState.cache), e.memoizedState.cache !== l && (e.flags |= 2048), Ie(Yt), Ht(e), null;
          case 25:
            return null;
          case 30:
            return null;
        }
        throw Error(s(156, e.tag));
      }
      function Wh(t, e) {
        switch (at(e), e.tag) {
          case 1:
            return t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 3:
            return Ie(Yt), ft(), t = e.flags, (t & 65536) !== 0 && (t & 128) === 0 ? (e.flags = t & -65537 | 128, e) : null;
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
            return Re(e), bs(), t !== null && k(Ta), t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 24:
            return Ie(Yt), null;
          case 25:
            return null;
          default:
            return null;
        }
      }
      function rd(t, e) {
        switch (at(e), e.tag) {
          case 3:
            Ie(Yt), ft();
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
            Re(e), bs(), t !== null && k(Ta);
            break;
          case 24:
            Ie(Yt);
        }
      }
      function Dl(t, e) {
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
                  var J = l, P = O;
                  try {
                    P();
                  } catch (nt) {
                    Mt(
                      u,
                      J,
                      nt
                    );
                  }
                }
              }
              o = o.next;
            } while (o !== m);
          }
        } catch (nt) {
          Mt(e, e.return, nt);
        }
      }
      function sd(t) {
        var e = t.updateQueue;
        if (e !== null) {
          var l = t.stateNode;
          try {
            tu(e, l);
          } catch (o) {
            Mt(t, t.return, o);
          }
        }
      }
      function od(t, e, l) {
        l.props = xa(
          t.type,
          t.memoizedProps
        ), l.state = t.memoizedState;
        try {
          l.componentWillUnmount();
        } catch (o) {
          Mt(t, e, o);
        }
      }
      function Bl(t, e) {
        try {
          var l = t.ref;
          if (l !== null) {
            switch (t.tag) {
              case 26:
              case 27:
              case 5:
                var o = Ll(t.stateNode);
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
      function cd(t) {
        var e = t.type, l = t.memoizedProps, o = t.stateNode;
        try {
          Vg(o, e, l, t);
        } catch (u) {
          Mt(t, t.return, u);
        }
      }
      function Xs(t, e, l) {
        try {
          Kg(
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
      function ud(t) {
        return t.tag === 5 || t.tag === 3 || (an ? t.tag === 26 : !1) || (le ? t.tag === 27 && Ja(t.type) : !1) || t.tag === 4;
      }
      function Zs(t) {
        t: for (; ; ) {
          for (; t.sibling === null; ) {
            if (t.return === null || ud(t.return)) return null;
            t = t.return;
          }
          for (t.sibling.return = t.return, t = t.sibling; t.tag !== 5 && t.tag !== 6 && t.tag !== 18; ) {
            if (le && t.tag === 27 && Ja(t.type) || t.flags & 2 || t.child === null || t.tag === 4) continue t;
            t.child.return = t, t = t.child;
          }
          if (!(t.flags & 2)) return t.stateNode;
        }
      }
      function Js(t, e, l) {
        var o = t.tag;
        if (o === 5 || o === 6)
          t = t.stateNode, e ? Xg(l, t, e) : Gg(l, t);
        else if (o !== 4 && (le && o === 27 && Ja(t.type) && (l = t.stateNode, e = null), t = t.child, t !== null))
          for (Js(t, e, l), t = t.sibling; t !== null; )
            Js(t, e, l), t = t.sibling;
      }
      function Qi(t, e, l) {
        var o = t.tag;
        if (o === 5 || o === 6)
          t = t.stateNode, e ? Qg(l, t, e) : Lg(l, t);
        else if (o !== 4 && (le && o === 27 && Ja(t.type) && (l = t.stateNode), t = t.child, t !== null))
          for (Qi(t, e, l), t = t.sibling; t !== null; )
            Qi(t, e, l), t = t.sibling;
      }
      function dd(t, e, l) {
        t = t.containerInfo;
        try {
          cf(t, l);
        } catch (o) {
          Mt(e, e.return, o);
        }
      }
      function fd(t) {
        var e = t.stateNode, l = t.memoizedProps;
        try {
          q0(
            t.type,
            l,
            e,
            t
          );
        } catch (o) {
          Mt(t, t.return, o);
        }
      }
      function Fh(t, e) {
        for (bg(t.containerInfo), ce = e; ce !== null; )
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
                      var _ = xa(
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
                  (e & 1024) !== 0 && ye && Pg(t.stateNode.containerInfo);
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
      function md(t, e, l) {
        var o = l.flags;
        switch (l.tag) {
          case 0:
          case 11:
          case 15:
            zn(t, l), o & 4 && Dl(5, l);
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
                var u = xa(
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
            o & 64 && sd(l), o & 512 && Bl(l, l.return);
            break;
          case 3:
            if (zn(t, l), o & 64 && (o = l.updateQueue, o !== null)) {
              if (t = null, l.child !== null)
                switch (l.child.tag) {
                  case 27:
                  case 5:
                    t = Ll(l.child.stateNode);
                    break;
                  case 1:
                    t = l.child.stateNode;
                }
              try {
                tu(o, t);
              } catch (_) {
                Mt(l, l.return, _);
              }
            }
            break;
          case 27:
            le && e === null && o & 4 && fd(l);
          case 26:
          case 5:
            if (zn(t, l), e === null) {
              if (o & 4) cd(l);
              else if (o & 64) {
                t = l.type, e = l.memoizedProps, u = l.stateNode;
                try {
                  _0(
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
            o & 512 && Bl(l, l.return);
            break;
          case 12:
            zn(t, l);
            break;
          case 31:
            zn(t, l), o & 4 && hd(t, l);
            break;
          case 13:
            zn(t, l), o & 4 && gd(t, l), o & 64 && (o = l.memoizedState, o !== null && (o = o.dehydrated, o !== null && (l = lg.bind(
              null,
              l
            ), a0(o, l))));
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
      function pd(t) {
        var e = t.alternate;
        e !== null && (t.alternate = null, pd(e)), t.child = null, t.deletions = null, t.sibling = null, t.tag === 5 && (e = t.stateNode, e !== null && Ng(e)), t.stateNode = null, t.return = null, t.dependencies = null, t.memoizedProps = null, t.memoizedState = null, t.pendingProps = null, t.stateNode = null, t.updateQueue = null;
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
            Ue.onCommitFiberUnmount(Vl, l);
          } catch {
          }
        switch (l.tag) {
          case 26:
            if (an) {
              ne || fn(l, e), en(
                t,
                e,
                l
              ), l.memoizedState ? bf(l.memoizedState) : l.stateNode && yf(l.stateNode);
              break;
            }
          case 27:
            if (le) {
              ne || fn(l, e);
              var o = ae, u = Me;
              Ja(l.type) && (ae = l.stateNode, Me = !1), en(
                t,
                e,
                l
              ), _f(l.stateNode), ae = o, Me = u;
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
                    Jg(ae, l.stateNode);
                  } catch (m) {
                    Mt(
                      l,
                      e,
                      m
                    );
                  }
                else
                  try {
                    Zg(ae, l.stateNode);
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
            ye && ae !== null && (Me ? C0(
              ae,
              l.stateNode
            ) : T0(ae, l.stateNode));
            break;
          case 4:
            ye ? (o = ae, u = Me, ae = l.stateNode.containerInfo, Me = !0, en(
              t,
              e,
              l
            ), ae = o, Me = u) : (mn && dd(
              l.stateNode,
              l,
              sf()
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
            ne || (fn(l, e), o = l.stateNode, typeof o.componentWillUnmount == "function" && od(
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
      function hd(t, e) {
        if (xe && e.memoizedState === null && (t = e.alternate, t !== null && (t = t.memoizedState, t !== null))) {
          t = t.dehydrated;
          try {
            S0(t);
          } catch (l) {
            Mt(e, e.return, l);
          }
        }
      }
      function gd(t, e) {
        if (xe && e.memoizedState === null && (t = e.alternate, t !== null && (t = t.memoizedState, t !== null && (t = t.dehydrated, t !== null))))
          try {
            E0(t);
          } catch (l) {
            Mt(e, e.return, l);
          }
      }
      function Ih(t) {
        switch (t.tag) {
          case 31:
          case 13:
          case 19:
            var e = t.stateNode;
            return e === null && (e = t.stateNode = new jf()), e;
          case 22:
            return t = t.stateNode, e = t._retryCache, e === null && (e = t._retryCache = new jf()), e;
          default:
            throw Error(s(435, t.tag));
        }
      }
      function Xi(t, e) {
        var l = Ih(t);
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
                      if (Ja(O.type)) {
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
            bd(e, t), e = e.sibling;
      }
      function bd(t, e) {
        var l = t.alternate, o = t.flags;
        switch (t.tag) {
          case 0:
          case 11:
          case 14:
          case 15:
            ve(e, t), ke(t), o & 4 && (Xn(3, t, t.return), Dl(3, t), Xn(5, t, t.return));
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
                l === null ? m === null ? t.stateNode === null ? t.stateNode = R0(
                  u,
                  t.type,
                  t.memoizedProps,
                  t
                ) : vf(
                  u,
                  t.type,
                  t.stateNode
                ) : t.stateNode = gf(
                  u,
                  m,
                  t.memoizedProps
                ) : o !== m ? (o === null ? l.stateNode !== null && yf(l.stateNode) : bf(o), m === null ? vf(
                  u,
                  t.type,
                  t.stateNode
                ) : gf(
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
                  rf(u);
                } catch (tt) {
                  Mt(t, t.return, tt);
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
                Yg(u, l, o);
              } catch (tt) {
                Mt(t, t.return, tt);
              }
            }
            break;
          case 3:
            if (an ? (B0(), u = ln, ln = wo(e.containerInfo), ve(e, t), ln = u) : ve(e, t), ke(t), o & 4) {
              if (ye && xe && l !== null && l.memoizedState.isDehydrated)
                try {
                  k0(e.containerInfo);
                } catch (tt) {
                  Mt(t, t.return, tt);
                }
              if (mn) {
                o = e.containerInfo, l = e.pendingChildren;
                try {
                  cf(o, l);
                } catch (tt) {
                  Mt(t, t.return, tt);
                }
              }
            }
            Uo && (Uo = !1, vd(t));
            break;
          case 4:
            an ? (l = ln, ln = wo(
              t.stateNode.containerInfo
            ), ve(e, t), ke(t), ln = l) : (ve(e, t), ke(t)), o & 4 && mn && dd(
              t.stateNode,
              t,
              t.stateNode.pendingChildren
            );
            break;
          case 12:
            ve(e, t), ke(t);
            break;
          case 31:
            ve(e, t), ke(t), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, Xi(t, o)));
            break;
          case 13:
            ve(e, t), ke(t), t.child.flags & 8192 && t.memoizedState !== null != (l !== null && l.memoizedState !== null) && (yr = Ce()), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, Xi(t, o)));
            break;
          case 22:
            u = t.memoizedState !== null;
            var _ = l !== null && l.memoizedState !== null, O = Rn, J = ne;
            if (Rn = O || u, ne = J || _, ve(e, t), ne = J, Rn = O, ke(t), o & 8192 && (e = t.stateNode, e._visibility = u ? e._visibility & -2 : e._visibility | 1, u && (l === null || _ || Rn || ne || wa(t)), ye)) {
              t: if (l = null, ye)
                for (e = t; ; ) {
                  if (e.tag === 5 || an && e.tag === 26) {
                    if (l === null) {
                      _ = l = e;
                      try {
                        m = _.stateNode, u ? $g(m) : Fg(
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
                        var P = _.stateNode;
                        u ? Wg(P) : Ig(P, _.memoizedProps);
                      } catch (tt) {
                        Mt(_, _.return, tt);
                      }
                    }
                  } else if (e.tag === 18) {
                    if (l === null) {
                      _ = e;
                      try {
                        var nt = _.stateNode;
                        u ? M0(nt) : A0(_.stateNode);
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
            o & 4 && (o = t.updateQueue, o !== null && (l = o.retryQueue, l !== null && (o.retryQueue = null, Xi(t, l))));
            break;
          case 19:
            ve(e, t), ke(t), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, Xi(t, o)));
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
              if (ud(o)) {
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
                    Qi(t, m, u);
                    break;
                  }
                case 5:
                  var _ = l.stateNode;
                  l.flags & 32 && (rf(_), l.flags &= -33);
                  var O = Zs(t);
                  Qi(t, O, _);
                  break;
                case 3:
                case 4:
                  var J = l.stateNode.containerInfo, P = Zs(t);
                  Js(
                    t,
                    P,
                    J
                  );
                  break;
                default:
                  throw Error(s(161));
              }
            }
          } catch (nt) {
            Mt(t, t.return, nt);
          }
          t.flags &= -3;
        }
        e & 4096 && (t.flags &= -4097);
      }
      function vd(t) {
        if (t.subtreeFlags & 1024)
          for (t = t.child; t !== null; ) {
            var e = t;
            vd(e), e.tag === 5 && e.flags & 1024 && Ag(e.stateNode), t = t.sibling;
          }
      }
      function zn(t, e) {
        if (e.subtreeFlags & 8772)
          for (e = e.child; e !== null; )
            md(t, e.alternate, e), e = e.sibling;
      }
      function wa(t) {
        for (t = t.child; t !== null; ) {
          var e = t;
          switch (e.tag) {
            case 0:
            case 11:
            case 14:
            case 15:
              Xn(4, e, e.return), wa(e);
              break;
            case 1:
              fn(e, e.return);
              var l = e.stateNode;
              typeof l.componentWillUnmount == "function" && od(
                e,
                e.return,
                l
              ), wa(e);
              break;
            case 27:
              le && _f(e.stateNode);
            case 26:
            case 5:
              fn(e, e.return), wa(e);
              break;
            case 22:
              e.memoizedState === null && wa(e);
              break;
            case 30:
              wa(e);
              break;
            default:
              wa(e);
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
              ), Dl(4, m);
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
                  var J = u.shared.hiddenCallbacks;
                  if (J !== null)
                    for (u.shared.hiddenCallbacks = null, u = 0; u < J.length; u++)
                      Pc(J[u], O);
                } catch (P) {
                  Mt(o, o.return, P);
                }
              }
              l && _ & 64 && sd(m), Bl(m, m.return);
              break;
            case 27:
              le && fd(m);
            case 26:
            case 5:
              Tn(
                u,
                m,
                l
              ), l && o === null && _ & 4 && cd(m), Bl(m, m.return);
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
              ), l && _ & 4 && hd(u, m);
              break;
            case 13:
              Tn(
                u,
                m,
                l
              ), l && _ & 4 && gd(u, m);
              break;
            case 22:
              m.memoizedState === null && Tn(
                u,
                m,
                l
              ), Bl(m, m.return);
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
            yd(
              t,
              e,
              l,
              o
            ), e = e.sibling;
      }
      function yd(t, e, l, o) {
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
            ), u & 2048 && Dl(9, e);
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
              } catch (J) {
                Mt(e, e.return, J);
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
            ) : Hl(
              t,
              e
            ) : m._visibility & 2 ? nn(
              t,
              e,
              l,
              o
            ) : (m._visibility |= 2, Ya(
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
      function Ya(t, e, l, o, u) {
        for (u = u && ((e.subtreeFlags & 10256) !== 0 || !1), e = e.child; e !== null; ) {
          var m = t, _ = e, O = l, J = o, P = _.flags;
          switch (_.tag) {
            case 0:
            case 11:
            case 15:
              Ya(
                m,
                _,
                O,
                J,
                u
              ), Dl(8, _);
              break;
            case 23:
              break;
            case 22:
              var nt = _.stateNode;
              _.memoizedState !== null ? nt._visibility & 2 ? Ya(
                m,
                _,
                O,
                J,
                u
              ) : Hl(
                m,
                _
              ) : (nt._visibility |= 2, Ya(
                m,
                _,
                O,
                J,
                u
              )), u && P & 2048 && Ws(
                _.alternate,
                _
              );
              break;
            case 24:
              Ya(
                m,
                _,
                O,
                J,
                u
              ), u && P & 2048 && Fs(_.alternate, _);
              break;
            default:
              Ya(
                m,
                _,
                O,
                J,
                u
              );
          }
          e = e.sibling;
        }
      }
      function Hl(t, e) {
        if (e.subtreeFlags & 10256)
          for (e = e.child; e !== null; ) {
            var l = t, o = e, u = o.flags;
            switch (o.tag) {
              case 22:
                Hl(l, o), u & 2048 && Ws(
                  o.alternate,
                  o
                );
                break;
              case 24:
                Hl(l, o), u & 2048 && Fs(
                  o.alternate,
                  o
                );
                break;
              default:
                Hl(l, o);
            }
            e = e.sibling;
          }
      }
      function _a(t, e, l) {
        if (t.subtreeFlags & ol)
          for (t = t.child; t !== null; )
            xd(
              t,
              e,
              l
            ), t = t.sibling;
      }
      function xd(t, e, l) {
        switch (t.tag) {
          case 26:
            if (_a(
              t,
              e,
              l
            ), t.flags & ol)
              if (t.memoizedState !== null)
                U0(
                  l,
                  ln,
                  t.memoizedState,
                  t.memoizedProps
                );
              else {
                var o = t.stateNode, u = t.type;
                t = t.memoizedProps, ((e & 335544128) === e || vo(u, t)) && lf(l, o, u, t);
              }
            break;
          case 5:
            _a(
              t,
              e,
              l
            ), t.flags & ol && (o = t.stateNode, u = t.type, t = t.memoizedProps, ((e & 335544128) === e || vo(u, t)) && lf(l, o, u, t));
            break;
          case 3:
          case 4:
            an ? (o = ln, ln = wo(
              t.stateNode.containerInfo
            ), _a(
              t,
              e,
              l
            ), ln = o) : _a(
              t,
              e,
              l
            );
            break;
          case 22:
            t.memoizedState === null && (o = t.alternate, o !== null && o.memoizedState !== null ? (o = ol, ol = 16777216, _a(
              t,
              e,
              l
            ), ol = o) : _a(
              t,
              e,
              l
            ));
            break;
          default:
            _a(
              t,
              e,
              l
            );
        }
      }
      function wd(t) {
        var e = t.alternate;
        if (e !== null && (t = e.child, t !== null)) {
          e.child = null;
          do
            e = t.sibling, t.sibling = null, t = e;
          while (t !== null);
        }
      }
      function Ul(t) {
        var e = t.deletions;
        if ((t.flags & 16) !== 0) {
          if (e !== null)
            for (var l = 0; l < e.length; l++) {
              var o = e[l];
              ce = o, kd(
                o,
                t
              );
            }
          wd(t);
        }
        if (t.subtreeFlags & 10256)
          for (t = t.child; t !== null; )
            _d(t), t = t.sibling;
      }
      function _d(t) {
        switch (t.tag) {
          case 0:
          case 11:
          case 15:
            Ul(t), t.flags & 2048 && Xn(9, t, t.return);
            break;
          case 3:
            Ul(t);
            break;
          case 12:
            Ul(t);
            break;
          case 22:
            var e = t.stateNode;
            t.memoizedState !== null && e._visibility & 2 && (t.return === null || t.return.tag !== 13) ? (e._visibility &= -3, Zi(t)) : Ul(t);
            break;
          default:
            Ul(t);
        }
      }
      function Zi(t) {
        var e = t.deletions;
        if ((t.flags & 16) !== 0) {
          if (e !== null)
            for (var l = 0; l < e.length; l++) {
              var o = e[l];
              ce = o, kd(
                o,
                t
              );
            }
          wd(t);
        }
        for (t = t.child; t !== null; ) {
          switch (e = t, e.tag) {
            case 0:
            case 11:
            case 15:
              Xn(8, e, e.return), Zi(e);
              break;
            case 22:
              l = e.stateNode, l._visibility & 2 && (l._visibility &= -3, Zi(e));
              break;
            default:
              Zi(e);
          }
          t = t.sibling;
        }
      }
      function kd(t, e) {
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
              if (pd(o), o === l) {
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
        var e = _g(t);
        if (e != null) {
          if (typeof e.memoizedProps["data-testname"] != "string")
            throw Error(s(364));
          return e;
        }
        if (t = Rg(t), t === null) throw Error(s(362));
        return t.stateNode.current;
      }
      function Ps(t, e) {
        var l = t.tag;
        switch (e.$$typeof) {
          case pr:
            if (t.type === e.value) return !0;
            break;
          case hr:
            t: {
              for (e = e.value, t = [t, 0], l = 0; l < t.length; ) {
                var o = t[l++], u = o.tag, m = t[l++], _ = e[m];
                if (u !== 5 && u !== 26 && u !== 27 || !Yl(o)) {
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
          case gr:
            if ((l === 5 || l === 26 || l === 27) && Hg(t.stateNode, e.value))
              return !0;
            break;
          case vr:
            if ((l === 5 || l === 6 || l === 26 || l === 27) && (t = Bg(t), t !== null && 0 <= t.indexOf(e.value)))
              return !0;
            break;
          case br:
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
          case pr:
            return "<" + (g(t.value) || "Unknown") + ">";
          case hr:
            return ":has(" + (to(t) || "") + ")";
          case gr:
            return '[role="' + t.value + '"]';
          case vr:
            return '"' + t.value + '"';
          case br:
            return '[data-testname="' + t.value + '"]';
          default:
            throw Error(s(365));
        }
      }
      function Sd(t, e) {
        var l = [];
        t = [t, 0];
        for (var o = 0; o < t.length; ) {
          var u = t[o++], m = u.tag, _ = t[o++], O = e[_];
          if (m !== 5 && m !== 26 && m !== 27 || !Yl(u)) {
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
        if (!Gl) throw Error(s(363));
        t = Is(t), t = Sd(t, e), e = [], t = Array.from(t);
        for (var l = 0; l < t.length; ) {
          var o = t[l++], u = o.tag;
          if (u === 5 || u === 26 || u === 27)
            Yl(o) || e.push(o.stateNode);
          else
            for (o = o.child; o !== null; )
              t.push(o), o = o.sibling;
        }
        return e;
      }
      function De() {
        return (Nt & 2) !== 0 && Tt !== 0 ? Tt & -Tt : mt.T !== null ? Nl() : Sg();
      }
      function Ed() {
        if (Ye === 0)
          if ((Tt & 536870912) === 0 || Ct) {
            var t = er;
            er <<= 1, (er & 3932160) === 0 && (er = 262144), Ye = t;
          } else Ye = 536870912;
        return t = Le.current, t !== null && (t.flags |= 32), Ye;
      }
      function Te(t, e, l) {
        (t === Bt && (Rt === 2 || Rt === 9) || t.cancelPendingCommit !== null) && (Va(t, 0), Zn(
          t,
          Tt,
          Ye,
          !1
        )), I(t, l), ((Nt & 2) === 0 || t !== Bt) && (t === Bt && ((Nt & 2) === 0 && (ja |= l), $t === 4 && Zn(
          t,
          Tt,
          Ye,
          !1
        )), Oe(t));
      }
      function Nd(t, e, l) {
        if ((Nt & 6) !== 0) throw Error(s(327));
        var o = !l && (e & 127) === 0 && (e & t.expiredLanes) === 0 || E(t, e), u = o ? eg(t, e) : ao(t, e, !0), m = o;
        do {
          if (u === 0) {
            cl && !o && Zn(t, e, 0, !1);
            break;
          } else {
            if (l = t.current.alternate, m && !Ph(l)) {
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
                  u = Fl;
                  var J = xe && O.current.memoizedState.isDehydrated;
                  if (J && (Va(O, _).flags |= 256), _ = ao(
                    O,
                    _,
                    !1
                  ), _ !== 2) {
                    if (qo && !J) {
                      O.errorRecoveryDisabledLanes |= m, ja |= m, u = 4;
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
              Va(t, 0), Zn(t, e, 0, !0);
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
              if ((e & 62914560) === e && (u = yr + 300 - Ce(), 10 < u)) {
                if (Zn(
                  o,
                  e,
                  Ye,
                  !ta
                ), G(o, 0, !0) !== 0) break t;
                Bn = e, o.timeoutHandle = xg(
                  zd.bind(
                    null,
                    o,
                    l,
                    Ae,
                    xr,
                    Go,
                    e,
                    Ye,
                    ja,
                    ul,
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
              zd(
                o,
                l,
                Ae,
                xr,
                Go,
                e,
                Ye,
                ja,
                ul,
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
      function zd(t, e, l, o, u, m, _, O, J, P, nt, tt, rt, xt) {
        if (t.timeoutHandle = Sa, tt = e.subtreeFlags, tt & 8192 || (tt & 16785408) === 16785408) {
          tt = Cg(), xd(
            e,
            m,
            tt
          );
          var pe = (m & 62914560) === m ? yr - Ce() : (m & 4194048) === m ? Of - Ce() : 0;
          if (pe = Mg(
            tt,
            pe
          ), pe !== null) {
            Bn = m, t.cancelPendingCommit = pe(
              Bd.bind(
                null,
                t,
                e,
                m,
                l,
                o,
                u,
                _,
                O,
                J,
                nt,
                tt,
                null,
                rt,
                xt
              )
            ), Zn(t, m, _, !P);
            return;
          }
        }
        Bd(
          t,
          e,
          m,
          l,
          o,
          u,
          _,
          O,
          J
        );
      }
      function Ph(t) {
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
        e &= ~Lo, e &= ~ja, t.suspendedLanes |= e, t.pingedLanes &= ~e, o && (t.warmLanes |= e), o = t.expirationTimes;
        for (var u = e; 0 < u; ) {
          var m = 31 - He(u), _ = 1 << m;
          o[m] = -1, u &= ~_;
        }
        l !== 0 && h(t, l, e);
      }
      function Td() {
        return (Nt & 6) === 0 ? (Gn(0), !1) : !0;
      }
      function no() {
        if (zt !== null) {
          if (Rt === 0)
            var t = zt.return;
          else
            t = zt, jn = Na = null, ks(t), al = null, Zl = 0, t = zt;
          for (; t !== null; )
            rd(t.alternate, t), t = t.return;
          zt = null;
        }
      }
      function Va(t, e) {
        var l = t.timeoutHandle;
        l !== Sa && (t.timeoutHandle = Sa, wg(l)), l = t.cancelPendingCommit, l !== null && (t.cancelPendingCommit = null, l()), Bn = 0, no(), Bt = t, zt = l = Cn(t.current, null), Tt = e, Rt = 0, Ge = null, ta = !1, cl = E(t, e), qo = !1, ul = Ye = Lo = ja = ea = $t = 0, Ae = Fl = null, Go = !1, (e & 8) !== 0 && (e |= e & 32);
        var o = t.entangledLanes;
        if (o !== 0)
          for (t = t.entanglements, o &= e; 0 < o; ) {
            var u = 31 - He(o), m = 1 << u;
            e |= t[u], o &= ~m;
          }
        return Dn = e, Ci(), l;
      }
      function Cd(t, e) {
        wt = null, mt.H = $l, e === nl || e === cr ? (e = Lt(), Rt = 3) : e === Ao ? (e = Lt(), Rt = 4) : Rt = e === Bo ? 8 : e !== null && typeof e == "object" && typeof e.then == "function" ? 6 : 1, Ge = e, zt === null && ($t = 1, qi(
          t,
          q(e, t.current)
        ));
      }
      function Md() {
        var t = Le.current;
        return t === null ? !0 : (Tt & 4194048) === Tt ? $e === null : (Tt & 62914560) === Tt || (Tt & 536870912) !== 0 ? t === $e : !1;
      }
      function Ad() {
        var t = mt.H;
        return mt.H = $l, t === null ? $l : t;
      }
      function jd() {
        var t = mt.A;
        return mt.A = P0, t;
      }
      function Ji() {
        $t = 4, ta || (Tt & 4194048) !== Tt && Le.current !== null || (cl = !0), (ea & 134217727) === 0 && (ja & 134217727) === 0 || Bt === null || Zn(
          Bt,
          Tt,
          Ye,
          !1
        );
      }
      function ao(t, e, l) {
        var o = Nt;
        Nt |= 2;
        var u = Ad(), m = jd();
        (Bt !== t || Tt !== e) && (xr = null, Va(t, e)), e = !1;
        var _ = $t;
        t: do
          try {
            if (Rt !== 0 && zt !== null) {
              var O = zt, J = Ge;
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
                  if (Rt = 0, Ge = null, Ka(t, O, J, P), l && cl) {
                    _ = 0;
                    break t;
                  }
                  break;
                default:
                  P = Rt, Rt = 0, Ge = null, Ka(t, O, J, P);
              }
            }
            tg(), _ = $t;
            break;
          } catch (nt) {
            Cd(t, nt);
          }
        while (!0);
        return e && t.shellSuspendCounter++, jn = Na = null, Nt = o, mt.H = u, mt.A = m, zt === null && (Bt = null, Tt = 0, Ci()), _;
      }
      function tg() {
        for (; zt !== null; ) Od(zt);
      }
      function eg(t, e) {
        var l = Nt;
        Nt |= 2;
        var o = Ad(), u = jd();
        Bt !== t || Tt !== e ? (xr = null, Il = Ce() + 500, Va(t, e)) : cl = E(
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
                  Rt = 0, Ge = null, Ka(t, e, m, 1);
                  break;
                case 2:
                case 9:
                  if (it(m)) {
                    Rt = 0, Ge = null, Rd(e);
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
                  it(m) ? (Rt = 0, Ge = null, Rd(e)) : (Rt = 0, Ge = null, Ka(t, e, m, 7));
                  break;
                case 5:
                  var _ = null;
                  switch (zt.tag) {
                    case 26:
                      _ = zt.memoizedState;
                    case 5:
                    case 27:
                      var O = zt, J = O.type, P = O.pendingProps;
                      if (_ ? xf(_) : af(O.stateNode, J, P)) {
                        Rt = 0, Ge = null;
                        var nt = O.sibling;
                        if (nt !== null) zt = nt;
                        else {
                          var tt = O.return;
                          tt !== null ? (zt = tt, $i(tt)) : zt = null;
                        }
                        break e;
                      }
                  }
                  Rt = 0, Ge = null, Ka(t, e, m, 5);
                  break;
                case 6:
                  Rt = 0, Ge = null, Ka(t, e, m, 6);
                  break;
                case 8:
                  no(), $t = 6;
                  break t;
                default:
                  throw Error(s(462));
              }
            }
            ng();
            break;
          } catch (rt) {
            Cd(t, rt);
          }
        while (!0);
        return jn = Na = null, mt.H = o, mt.A = u, Nt = l, zt !== null ? 0 : (Bt = null, Tt = 0, Ci(), $t);
      }
      function ng() {
        for (; zt !== null && !Y0(); )
          Od(zt);
      }
      function Od(t) {
        var e = ed(
          t.alternate,
          t,
          Dn
        );
        t.memoizedProps = t.pendingProps, e === null ? $i(t) : zt = e;
      }
      function Rd(t) {
        var e = t, l = e.alternate;
        switch (e.tag) {
          case 15:
          case 0:
            e = $u(
              l,
              e,
              e.pendingProps,
              e.type,
              void 0,
              Tt
            );
            break;
          case 11:
            e = $u(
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
            rd(l, e), e = zt = Kd(e, Dn), e = ed(l, e, Dn);
        }
        t.memoizedProps = t.pendingProps, e === null ? $i(t) : zt = e;
      }
      function Ka(t, e, l, o) {
        jn = Na = null, ks(e), al = null, Zl = 0;
        var u = e.return;
        try {
          if (Xh(
            t,
            u,
            e,
            l,
            Tt
          )) {
            $t = 1, qi(
              t,
              q(l, t.current)
            ), zt = null;
            return;
          }
        } catch (m) {
          if (u !== null) throw zt = u, m;
          $t = 1, qi(
            t,
            q(l, t.current)
          ), zt = null;
          return;
        }
        e.flags & 32768 ? (Ct || o === 1 ? t = !0 : cl || (Tt & 536870912) !== 0 ? t = !1 : (ta = t = !0, (o === 2 || o === 9 || o === 3 || o === 6) && (o = Le.current, o !== null && o.tag === 13 && (o.flags |= 16384))), Dd(e, t)) : $i(e);
      }
      function $i(t) {
        var e = t;
        do {
          if ((e.flags & 32768) !== 0) {
            Dd(
              e,
              ta
            );
            return;
          }
          t = e.return;
          var l = $h(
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
      function Dd(t, e) {
        do {
          var l = Wh(t.alternate, t);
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
      function Bd(t, e, l, o, u, m, _, O, J) {
        t.cancelPendingCommit = null;
        do
          ql();
        while (ie !== 0);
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
            J
          ), t === Bt && (zt = Bt = null, Tt = 0), dl = e, aa = t, Bn = l, Yo = m, Vo = u, Rf = o, (e.subtreeFlags & 10256) !== 0 || (e.flags & 10256) !== 0 ? (t.callbackNode = null, t.callbackPriority = 0, rg(So, function() {
            return Gd(), null;
          })) : (t.callbackNode = null, t.callbackPriority = 0), o = (e.flags & 13878) !== 0, (e.subtreeFlags & 13878) !== 0 || o) {
            o = mt.T, mt.T = null, u = An(), oe(2), _ = Nt, Nt |= 4;
            try {
              Fh(t, e, l);
            } finally {
              Nt = _, oe(u), mt.T = o;
            }
          }
          ie = 1, Hd(), Ud(), qd();
        }
      }
      function Hd() {
        if (ie === 1) {
          ie = 0;
          var t = aa, e = dl, l = (e.flags & 13878) !== 0;
          if ((e.subtreeFlags & 13878) !== 0 || l) {
            l = mt.T, mt.T = null;
            var o = An();
            oe(2);
            var u = Nt;
            Nt |= 4;
            try {
              bd(e, t), vg(t.containerInfo);
            } finally {
              Nt = u, oe(o), mt.T = l;
            }
          }
          t.current = e, ie = 2;
        }
      }
      function Ud() {
        if (ie === 2) {
          ie = 0;
          var t = aa, e = dl, l = (e.flags & 8772) !== 0;
          if ((e.subtreeFlags & 8772) !== 0 || l) {
            l = mt.T, mt.T = null;
            var o = An();
            oe(2);
            var u = Nt;
            Nt |= 4;
            try {
              md(t, e.alternate, e);
            } finally {
              Nt = u, oe(o), mt.T = l;
            }
          }
          ie = 3;
        }
      }
      function qd() {
        if (ie === 4 || ie === 3) {
          ie = 0, V0();
          var t = aa, e = dl, l = Bn, o = Rf;
          (e.subtreeFlags & 10256) !== 0 || (e.flags & 10256) !== 0 ? ie = 5 : (ie = 0, dl = aa = null, Ld(t, t.pendingLanes));
          var u = t.pendingLanes;
          if (u === 0 && (na = null), A(l), e = e.stateNode, Ue && typeof Ue.onCommitFiberRoot == "function")
            try {
              Ue.onCommitFiberRoot(
                Vl,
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
          (Bn & 3) !== 0 && ql(), Oe(t), u = t.pendingLanes, (l & 261930) !== 0 && (u & 42) !== 0 ? t === Ko ? Pl++ : (Pl = 0, Ko = t) : Pl = 0, xe && z0(), Gn(0);
        }
      }
      function Ld(t, e) {
        (t.pooledCacheLanes &= e) === 0 && (e = t.pooledCache, e != null && (t.pooledCache = null, ze(e)));
      }
      function ql() {
        return Hd(), Ud(), qd(), Gd();
      }
      function Gd() {
        if (ie !== 5) return !1;
        var t = aa, e = Yo;
        Yo = 0;
        var l = A(Bn), o = 32 > l ? 32 : l;
        l = mt.T;
        var u = An();
        try {
          oe(o), mt.T = null, o = Vo, Vo = null;
          var m = aa, _ = Bn;
          if (ie = 0, dl = aa = null, Bn = 0, (Nt & 6) !== 0)
            throw Error(s(331));
          var O = Nt;
          if (Nt |= 4, _d(m.current), yd(
            m,
            m.current,
            _,
            o
          ), Nt = O, Gn(0, !1), Ue && typeof Ue.onPostCommitFiberRoot == "function")
            try {
              Ue.onPostCommitFiberRoot(Vl, m);
            } catch {
            }
          return !0;
        } finally {
          oe(u), mt.T = l, Ld(t, e);
        }
      }
      function Yd(t, e, l) {
        e = q(l, e), e = Ds(t.stateNode, e, 2), t = Vn(t, e, 2), t !== null && (I(t, 2), Oe(t));
      }
      function Mt(t, e, l) {
        if (t.tag === 3)
          Yd(t, t, l);
        else
          for (; e !== null; ) {
            if (e.tag === 3) {
              Yd(
                e,
                t,
                l
              );
              break;
            } else if (e.tag === 1) {
              var o = e.stateNode;
              if (typeof e.type.getDerivedStateFromError == "function" || typeof o.componentDidCatch == "function" && (na === null || !na.has(o))) {
                t = q(l, t), l = Gu(2), o = Vn(e, l, 2), o !== null && (Yu(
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
          o = t.pingCache = new tb();
          var u = /* @__PURE__ */ new Set();
          o.set(e, u);
        } else
          u = o.get(e), u === void 0 && (u = /* @__PURE__ */ new Set(), o.set(e, u));
        u.has(l) || (qo = !0, u.add(l), t = ag.bind(null, t, e, l), e.then(t, t));
      }
      function ag(t, e, l) {
        var o = t.pingCache;
        o !== null && o.delete(e), t.pingedLanes |= t.suspendedLanes & l, t.warmLanes &= ~l, Bt === t && (Tt & l) === l && ($t === 4 || $t === 3 && (Tt & 62914560) === Tt && 300 > Ce() - yr ? (Nt & 2) === 0 && Va(t, 0) : Lo |= l, ul === Tt && (ul = 0)), Oe(t);
      }
      function Vd(t, e) {
        e === 0 && (e = Y()), t = ya(t, e), t !== null && (I(t, e), Oe(t));
      }
      function lg(t) {
        var e = t.memoizedState, l = 0;
        e !== null && (l = e.retryLane), Vd(t, l);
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
        o !== null && o.delete(e), Vd(t, l);
      }
      function rg(t, e) {
        return ar(t, e);
      }
      function sg(t, e, l, o) {
        this.tag = t, this.key = l, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.refCleanup = this.ref = null, this.pendingProps = e, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = o, this.subtreeFlags = this.flags = 0, this.deletions = null, this.childLanes = this.lanes = 0, this.alternate = null;
      }
      function io(t) {
        return t = t.prototype, !(!t || !t.isReactComponent);
      }
      function Cn(t, e) {
        var l = t.alternate;
        return l === null ? (l = i(
          t.tag,
          e,
          t.key,
          t.mode
        ), l.elementType = t.elementType, l.type = t.type, l.stateNode = t.stateNode, l.alternate = t, t.alternate = l) : (l.pendingProps = e, l.type = t.type, l.flags = 0, l.subtreeFlags = 0, l.deletions = null), l.flags = t.flags & 65011712, l.childLanes = t.childLanes, l.lanes = t.lanes, l.child = t.child, l.memoizedProps = t.memoizedProps, l.memoizedState = t.memoizedState, l.updateQueue = t.updateQueue, e = t.dependencies, l.dependencies = e === null ? null : {
          lanes: e.lanes,
          firstContext: e.firstContext
        }, l.sibling = t.sibling, l.index = t.index, l.ref = t.ref, l.refCleanup = t.refCleanup, l;
      }
      function Kd(t, e) {
        t.flags &= 65011714;
        var l = t.alternate;
        return l === null ? (t.childLanes = 0, t.lanes = e, t.child = null, t.subtreeFlags = 0, t.memoizedProps = null, t.memoizedState = null, t.updateQueue = null, t.dependencies = null, t.stateNode = null) : (t.childLanes = l.childLanes, t.lanes = l.lanes, t.child = l.child, t.subtreeFlags = 0, t.deletions = null, t.memoizedProps = l.memoizedProps, t.memoizedState = l.memoizedState, t.updateQueue = l.updateQueue, t.type = l.type, e = l.dependencies, t.dependencies = e === null ? null : {
          lanes: e.lanes,
          firstContext: e.firstContext
        }), t;
      }
      function Wi(t, e, l, o, u, m) {
        var _ = 0;
        if (o = t, typeof t == "function") io(t) && (_ = 1);
        else if (typeof t == "string")
          _ = an && le ? pf(t, l, fe.current) ? 26 : kf(t) ? 27 : 5 : an ? pf(
            t,
            l,
            fe.current
          ) ? 26 : 5 : le && kf(t) ? 27 : 5;
        else
          t: switch (t) {
            case go:
              return t = i(31, l, e, u), t.elementType = go, t.lanes = m, t;
            case Xa:
              return ka(
                l.children,
                u,
                m,
                e
              );
            case Fd:
              _ = 8, u |= 24;
              break;
            case uo:
              return t = i(12, l, e, u | 2), t.elementType = uo, t.lanes = m, t;
            case mo:
              return t = i(13, l, e, u), t.elementType = mo, t.lanes = m, t;
            case po:
              return t = i(19, l, e, u), t.elementType = po, t.lanes = m, t;
            default:
              if (typeof t == "object" && t !== null)
                switch (t.$$typeof) {
                  case Jn:
                    _ = 10;
                    break t;
                  case Id:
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
        return e = i(_, l, e, u), e.elementType = t, e.type = o, e.lanes = m, e;
      }
      function ka(t, e, l, o) {
        return t = i(7, t, o, e), t.lanes = l, t;
      }
      function ro(t, e, l) {
        return t = i(6, t, null, e), t.lanes = l, t;
      }
      function Qd(t) {
        var e = i(18, null, null, 0);
        return e.stateNode = t, e;
      }
      function so(t, e, l) {
        return e = i(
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
      function og(t, e, l, o, u, m, _, O, J) {
        this.tag = 1, this.containerInfo = t, this.pingCache = this.current = this.pendingChildren = null, this.timeoutHandle = Sa, this.callbackNode = this.next = this.pendingContext = this.context = this.cancelPendingCommit = null, this.callbackPriority = 0, this.expirationTimes = Z(-1), this.entangledLanes = this.shellSuspendCounter = this.errorRecoveryDisabledLanes = this.expiredLanes = this.warmLanes = this.pingedLanes = this.suspendedLanes = this.pendingLanes = 0, this.entanglements = Z(0), this.hiddenUpdates = Z(null), this.identifierPrefix = o, this.onUncaughtError = u, this.onCaughtError = m, this.onRecoverableError = _, this.pooledCache = null, this.pooledCacheLanes = 0, this.formState = J, this.incompleteTransitions = /* @__PURE__ */ new Map();
      }
      function Xd(t, e, l, o, u, m, _, O, J, P, nt, tt) {
        return t = new og(
          t,
          e,
          l,
          _,
          J,
          P,
          nt,
          tt,
          O
        ), e = 1, m === !0 && (e |= 24), m = i(3, null, null, e), t.current = m, m.stateNode = t, e = wn(), e.refCount++, t.pooledCache = e, e.refCount++, m.memoizedState = {
          element: o,
          isDehydrated: l,
          cache: e
        }, ms(m), t;
      }
      function Zd(t) {
        return t ? (t = Wa, t) : Wa;
      }
      function Jd(t) {
        var e = t._reactInternals;
        if (e === void 0)
          throw typeof t.render == "function" ? Error(s(188)) : (t = Object.keys(t).join(","), Error(s(268, t)));
        return t = d(e), t = t !== null ? p(t) : null, t === null ? null : Ll(t.stateNode);
      }
      function $d(t, e, l, o, u, m) {
        u = Zd(u), o.context === null ? o.context = u : o.pendingContext = u, o = Yn(e), o.payload = { element: l }, m = m === void 0 ? null : m, m !== null && (o.callback = m), l = Vn(t, o, e), l !== null && (Te(l, t, e), Tl(l, t, e));
      }
      function Wd(t, e) {
        if (t = t.memoizedState, t !== null && t.dehydrated !== null) {
          var l = t.retryLane;
          t.retryLane = l !== 0 && l < e ? l : e;
        }
      }
      function oo(t, e) {
        Wd(t, e), (t = t.alternate) && Wd(t, e);
      }
      var Et = {}, cg = jb, Be = dp(), co = Object.assign, ug = Symbol.for("react.element"), Fi = Symbol.for("react.transitional.element"), Qa = Symbol.for("react.portal"), Xa = Symbol.for("react.fragment"), Fd = Symbol.for("react.strict_mode"), uo = Symbol.for("react.profiler"), Id = Symbol.for("react.consumer"), Jn = Symbol.for("react.context"), fo = Symbol.for("react.forward_ref"), mo = Symbol.for("react.suspense"), po = Symbol.for("react.suspense_list"), ho = Symbol.for("react.memo"), $n = Symbol.for("react.lazy"), go = Symbol.for("react.activity"), dg = Symbol.for("react.memo_cache_sentinel"), Pd = Symbol.iterator, fg = Symbol.for("react.client.reference"), Ii = Array.isArray, mt = cg.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, mg = a.rendererVersion, pg = a.rendererPackageName, tf = a.extraDevToolsConfig, Ll = a.getPublicInstance, hg = a.getRootHostContext, gg = a.getChildHostContext, bg = a.prepareForCommit, vg = a.resetAfterCommit, yg = a.createInstance;
      a.cloneMutableInstance;
      var bo = a.appendInitialChild, ef = a.finalizeInitialChildren, Pi = a.shouldSetTextContent, nf = a.createTextInstance;
      a.cloneMutableTextInstance;
      var xg = a.scheduleTimeout, wg = a.cancelTimeout, Sa = a.noTimeout, Mn = a.isPrimaryRenderer;
      a.warnsIfNotActing;
      var ye = a.supportsMutation, mn = a.supportsPersistence, xe = a.supportsHydration, _g = a.getInstanceFromNode;
      a.beforeActiveInstanceBlur;
      var kg = a.preparePortalMount;
      a.prepareScopeUpdate, a.getInstanceFromScope;
      var oe = a.setCurrentUpdatePriority, An = a.getCurrentUpdatePriority, Sg = a.resolveUpdatePriority;
      a.trackSchedulerEvent, a.resolveEventType, a.resolveEventTimeStamp;
      var Eg = a.shouldAttemptEagerTransition, Ng = a.detachDeletedInstance;
      a.requestPostPaintCallback;
      var zg = a.maySuspendCommit, Tg = a.maySuspendCommitOnUpdate, vo = a.maySuspendCommitInSyncRender, af = a.preloadInstance, Cg = a.startSuspendingCommit, lf = a.suspendInstance;
      a.suspendOnActiveViewTransition;
      var Mg = a.waitForCommitToBeReady;
      a.getSuspendedCommitReason;
      var Za = a.NotPendingTransition, Ea = a.HostTransitionContext, Ag = a.resetFormInstance;
      a.bindToConsole;
      var jg = a.supportsMicrotasks, Og = a.scheduleMicrotask, Gl = a.supportsTestSelectors, Rg = a.findFiberRoot, Dg = a.getBoundingRect, Bg = a.getTextContent, Yl = a.isHiddenSubtree, Hg = a.matchAccessibilityRole, Ug = a.setFocusIfFocusable, qg = a.setupIntersectionObserver, Lg = a.appendChild, Gg = a.appendChildToContainer, Yg = a.commitTextUpdate, Vg = a.commitMount, Kg = a.commitUpdate, Qg = a.insertBefore, Xg = a.insertInContainerBefore, Zg = a.removeChild, Jg = a.removeChildFromContainer, rf = a.resetTextContent, $g = a.hideInstance, Wg = a.hideTextInstance, Fg = a.unhideInstance, Ig = a.unhideTextInstance;
      a.cancelViewTransitionName, a.cancelRootViewTransitionName, a.restoreRootViewTransitionName, a.cloneRootViewTransitionContainer, a.removeRootViewTransitionClone, a.measureClonedInstance, a.hasInstanceChanged, a.hasInstanceAffectedParent, a.startViewTransition, a.startGestureTransition, a.stopViewTransition, a.getCurrentGestureOffset, a.createViewTransitionInstance;
      var Pg = a.clearContainer;
      a.createFragmentInstance, a.updateFragmentInstanceFiber, a.commitNewChildToFragmentInstance, a.deleteChildFromFragmentInstance;
      var t0 = a.cloneInstance, sf = a.createContainerChildSet, of = a.appendChildToContainerChildSet, e0 = a.finalizeContainerChildren, cf = a.replaceContainerChildren, uf = a.cloneHiddenInstance, df = a.cloneHiddenTextInstance, yo = a.isSuspenseInstancePending, xo = a.isSuspenseInstanceFallback, n0 = a.getSuspenseInstanceFallbackErrorDetails, a0 = a.registerSuspenseInstanceRetry, l0 = a.canHydrateFormStateMarker, i0 = a.isFormStateMarkerMatching, ff = a.getNextHydratableSibling, r0 = a.getNextHydratableSiblingAfterSingleton, s0 = a.getFirstHydratableChild, o0 = a.getFirstHydratableChildWithinContainer, c0 = a.getFirstHydratableChildWithinActivityInstance, u0 = a.getFirstHydratableChildWithinSuspenseInstance, d0 = a.getFirstHydratableChildWithinSingleton, f0 = a.canHydrateInstance, m0 = a.canHydrateTextInstance, p0 = a.canHydrateActivityInstance, h0 = a.canHydrateSuspenseInstance, g0 = a.hydrateInstance, b0 = a.hydrateTextInstance, v0 = a.hydrateActivityInstance, y0 = a.hydrateSuspenseInstance, x0 = a.getNextHydratableInstanceAfterActivityInstance, w0 = a.getNextHydratableInstanceAfterSuspenseInstance, _0 = a.commitHydratedInstance, k0 = a.commitHydratedContainer, S0 = a.commitHydratedActivityInstance, E0 = a.commitHydratedSuspenseInstance, N0 = a.finalizeHydratedChildren, z0 = a.flushHydrationEvents;
      a.clearActivityBoundary;
      var T0 = a.clearSuspenseBoundary;
      a.clearActivityBoundaryFromContainer;
      var C0 = a.clearSuspenseBoundaryFromContainer, M0 = a.hideDehydratedBoundary, A0 = a.unhideDehydratedBoundary, mf = a.shouldDeleteUnhydratedTailInstances;
      a.diffHydratedPropsForDevWarnings, a.diffHydratedTextForDevWarnings, a.describeHydratableInstanceForDevWarnings;
      var j0 = a.validateHydratableInstance, O0 = a.validateHydratableTextInstance, an = a.supportsResources, pf = a.isHostHoistableType, wo = a.getHoistableRoot, hf = a.getResource, gf = a.acquireResource, bf = a.releaseResource, R0 = a.hydrateHoistable, vf = a.mountHoistable, yf = a.unmountHoistable, D0 = a.createHoistableInstance, B0 = a.prepareToCommitHoistables, H0 = a.mayResourceSuspendCommit, xf = a.preloadResource, U0 = a.suspendResource, le = a.supportsSingletons, wf = a.resolveSingletonInstance, q0 = a.acquireSingletonInstance, _f = a.releaseSingletonInstance, kf = a.isHostSingletonType, Ja = a.isSingletonScope, _o = [], $a = -1, Wa = {}, He = Math.clz32 ? Math.clz32 : z, L0 = Math.log, G0 = Math.LN2, tr = 256, er = 262144, nr = 4194304, ar = Be.unstable_scheduleCallback, ko = Be.unstable_cancelCallback, Y0 = Be.unstable_shouldYield, V0 = Be.unstable_requestPaint, Ce = Be.unstable_now, Sf = Be.unstable_ImmediatePriority, K0 = Be.unstable_UserBlockingPriority, So = Be.unstable_NormalPriority, Q0 = Be.unstable_IdlePriority, X0 = Be.log, Z0 = Be.unstable_setDisableYieldValue, Vl = null, Ue = null, qe = typeof Object.is == "function" ? Object.is : W, Ef = typeof reportError == "function" ? reportError : function(t) {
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
      }, J0 = Object.prototype.hasOwnProperty, Eo, Nf, No = !1, zf = /* @__PURE__ */ new WeakMap(), Fa = [], Ia = 0, lr = null, Kl = 0, Qe = [], Xe = 0, Wn = null, pn = 1, hn = "", fe = v(null), Ql = v(null), Fn = v(null), ir = v(null), me = null, Gt = null, Ct = !1, In = null, Ze = !1, zo = Error(s(519)), rr = v(null), Na = null, jn = null, $0 = typeof AbortController < "u" ? AbortController : function() {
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
      }, W0 = Be.unstable_scheduleCallback, F0 = Be.unstable_NormalPriority, Yt = {
        $$typeof: Jn,
        Consumer: null,
        Provider: null,
        _currentValue: null,
        _currentValue2: null,
        _threadCount: 0
      }, sr = null, Pa = null, To = !1, or = !1, Co = !1, za = 0, Xl = null, Mo = 0, tl = 0, el = null, Tf = mt.S;
      mt.S = function(t, e) {
        Of = Ce(), typeof e == "object" && e !== null && typeof e.then == "function" && us(t, e), Tf !== null && Tf(t, e);
      };
      var Ta = v(null), nl = Error(s(460)), Ao = Error(s(474)), cr = Error(s(542)), ur = { then: function() {
      } }, Ca = null, al = null, Zl = 0, Ma = Fc(!0), Cf = Fc(!1), Je = [], ll = 0, jo = 0, Pn = !1, Oo = !1, il = v(null), dr = v(0), Le = v(null), $e = null, It = v(0), On = 0, wt = null, Dt = null, te = null, fr = !1, rl = !1, Aa = !1, mr = 0, Jl = 0, sl = null, I0 = 0, $l = {
        readContext: Pt,
        use: Ri,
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
      $l.useEffectEvent = Jt;
      var Mf = {
        readContext: Pt,
        use: Ri,
        useCallback: function(t, e) {
          return _e().memoizedState = [
            t,
            e === void 0 ? null : e
          ], t;
        },
        useContext: Pt,
        useEffect: _u,
        useImperativeHandle: function(t, e, l) {
          l = l != null ? l.concat([t]) : null, Bi(
            4194308,
            4,
            Nu.bind(null, e, t),
            l
          );
        },
        useLayoutEffect: function(t, e) {
          return Bi(4194308, 4, t, e);
        },
        useInsertionEffect: function(t, e) {
          Bi(4, 2, t, e);
        },
        useMemo: function(t, e) {
          var l = _e();
          e = e === void 0 ? null : e;
          var o = t();
          if (Aa) {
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
            if (Aa) {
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
          }, o.queue = t, t = t.dispatch = Qh.bind(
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
          var e = t.queue, l = Du.bind(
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
          return t = Au.bind(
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
            (Tt & 127) !== 0 || ru(o, e, l);
          }
          u.memoizedState = l;
          var m = { value: l, getSnapshot: e };
          return u.queue = m, _u(ou.bind(null, o, m, t), [
            t
          ]), o.flags |= 2048, Ga(
            9,
            { destroy: void 0 },
            su.bind(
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
            l = (o & ~(1 << 32 - He(o) - 1)).toString(32) + l, e = "_" + e + "R_" + l, l = mr++, 0 < l && (e += "H" + l.toString(32)), e += "_";
          } else
            l = I0++, e = "_" + e + "r_" + l.toString(32) + "_";
          return t.memoizedState = e;
        },
        useHostTransitionStatus: js,
        useFormState: bu,
        useActionState: bu,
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
          return _e().memoizedState = Kh.bind(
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
        use: Ri,
        useCallback: Tu,
        useContext: Pt,
        useEffect: Cs,
        useImperativeHandle: zu,
        useInsertionEffect: Su,
        useLayoutEffect: Eu,
        useMemo: Cu,
        useReducer: Di,
        useRef: wu,
        useState: function() {
          return Di(En);
        },
        useDebugValue: Ms,
        useDeferredValue: function(t, e) {
          var l = Ft();
          return Mu(
            l,
            Dt.memoizedState,
            t,
            e
          );
        },
        useTransition: function() {
          var t = Di(En)[0], e = Ft().memoizedState;
          return [
            typeof t == "boolean" ? t : Al(t),
            e
          ];
        },
        useSyncExternalStore: iu,
        useId: Ou,
        useHostTransitionStatus: js,
        useFormState: vu,
        useActionState: vu,
        useOptimistic: function(t, e) {
          var l = Ft();
          return du(l, Dt, t, e);
        },
        useMemoCache: Ss,
        useCacheRefresh: Ru
      };
      Ro.useEffectEvent = ku;
      var Af = {
        readContext: Pt,
        use: Ri,
        useCallback: Tu,
        useContext: Pt,
        useEffect: Cs,
        useImperativeHandle: zu,
        useInsertionEffect: Su,
        useLayoutEffect: Eu,
        useMemo: Cu,
        useReducer: Ns,
        useRef: wu,
        useState: function() {
          return Ns(En);
        },
        useDebugValue: Ms,
        useDeferredValue: function(t, e) {
          var l = Ft();
          return Dt === null ? As(l, t, e) : Mu(
            l,
            Dt.memoizedState,
            t,
            e
          );
        },
        useTransition: function() {
          var t = Ns(En)[0], e = Ft().memoizedState;
          return [
            typeof t == "boolean" ? t : Al(t),
            e
          ];
        },
        useSyncExternalStore: iu,
        useId: Ou,
        useHostTransitionStatus: js,
        useFormState: xu,
        useActionState: xu,
        useOptimistic: function(t, e) {
          var l = Ft();
          return Dt !== null ? du(l, Dt, t, e) : (l.baseState = t, [t, l.queue.dispatch]);
        },
        useMemoCache: Ss,
        useCacheRefresh: Ru
      };
      Af.useEffectEvent = ku;
      var Do = {
        enqueueSetState: function(t, e, l) {
          t = t._reactInternals;
          var o = De(), u = Yn(o);
          u.payload = e, l != null && (u.callback = l), e = Vn(t, u, o), e !== null && (Te(e, t, o), Tl(e, t, o));
        },
        enqueueReplaceState: function(t, e, l) {
          t = t._reactInternals;
          var o = De(), u = Yn(o);
          u.tag = 1, u.payload = e, l != null && (u.callback = l), e = Vn(t, u, o), e !== null && (Te(e, t, o), Tl(e, t, o));
        },
        enqueueForceUpdate: function(t, e) {
          t = t._reactInternals;
          var l = De(), o = Yn(l);
          o.tag = 2, e != null && (o.callback = e), e = Vn(t, o, l), e !== null && (Te(e, t, l), Tl(e, t, l));
        }
      }, Bo = Error(s(461)), ee = !1, Ho = {
        dehydrated: null,
        treeContext: null,
        retryLane: 0,
        hydrationErrors: null
      }, Rn = !1, ne = !1, Uo = !1, jf = typeof WeakSet == "function" ? WeakSet : Set, ce = null, ae = null, Me = !1, ln = null, ol = 8192, P0 = {
        getCacheForType: function(t) {
          var e = Pt(Yt), l = e.data.get(t);
          return l === void 0 && (l = t(), e.data.set(t, l)), l;
        },
        cacheSignal: function() {
          return Pt(Yt).controller.signal;
        }
      }, pr = 0, hr = 1, gr = 2, br = 3, vr = 4;
      if (typeof Symbol == "function" && Symbol.for) {
        var Wl = Symbol.for;
        pr = Wl("selector.component"), hr = Wl("selector.has_pseudo_class"), gr = Wl("selector.role"), br = Wl("selector.test_id"), vr = Wl("selector.text");
      }
      var tb = typeof WeakMap == "function" ? WeakMap : Map, Nt = 0, Bt = null, zt = null, Tt = 0, Rt = 0, Ge = null, ta = !1, cl = !1, qo = !1, Dn = 0, $t = 0, ea = 0, ja = 0, Lo = 0, Ye = 0, ul = 0, Fl = null, Ae = null, Go = !1, yr = 0, Of = 0, Il = 1 / 0, xr = null, na = null, ie = 0, aa = null, dl = null, Bn = 0, Yo = 0, Vo = null, Rf = null, Pl = 0, Ko = null;
      return Et.attemptContinuousHydration = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var e = ya(t, 67108864);
          e !== null && Te(e, t, 67108864), oo(t, 67108864);
        }
      }, Et.attemptHydrationAtCurrentPriority = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var e = De();
          e = S(e);
          var l = ya(t, e);
          l !== null && Te(l, t, e), oo(t, e);
        }
      }, Et.attemptSynchronousHydration = function(t) {
        switch (t.tag) {
          case 3:
            if (t = t.stateNode, t.current.memoizedState.isDehydrated) {
              var e = M(t.pendingLanes);
              if (e !== 0) {
                for (t.pendingLanes |= 2, t.entangledLanes |= 2; e; ) {
                  var l = 1 << 31 - He(e);
                  t.entanglements[1] |= l, e &= ~l;
                }
                Oe(t), (Nt & 6) === 0 && (Il = Ce() + 500, Gn(0));
              }
            }
            break;
          case 31:
          case 13:
            e = ya(t, 2), e !== null && Te(e, t, 2), Td(), oo(t, 2);
        }
      }, Et.batchedUpdates = function(t, e) {
        return t(e);
      }, Et.createComponentSelector = function(t) {
        return { $$typeof: pr, value: t };
      }, Et.createContainer = function(t, e, l, o, u, m, _, O, J, P) {
        return Xd(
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
          J,
          P
        );
      }, Et.createHasPseudoClassSelector = function(t) {
        return { $$typeof: hr, value: t };
      }, Et.createHydrationContainer = function(t, e, l, o, u, m, _, O, J, P, nt, tt, rt, xt) {
        return t = Xd(
          l,
          o,
          !0,
          t,
          u,
          m,
          O,
          xt,
          J,
          P,
          nt,
          tt
        ), t.context = Zd(null), l = t.current, o = De(), o = S(o), u = Yn(o), u.callback = e ?? null, Vn(l, u, o), e = o, t.current.lanes = e, I(t, e), Oe(t), t;
      }, Et.createPortal = function(t, e, l) {
        var o = 3 < arguments.length && arguments[3] !== void 0 ? arguments[3] : null;
        return {
          $$typeof: Qa,
          key: o == null ? null : "" + o,
          children: t,
          containerInfo: e,
          implementation: l
        };
      }, Et.createRoleSelector = function(t) {
        return { $$typeof: gr, value: t };
      }, Et.createTestNameSelector = function(t) {
        return { $$typeof: br, value: t };
      }, Et.createTextSelector = function(t) {
        return { $$typeof: vr, value: t };
      }, Et.defaultOnCaughtError = function(t) {
        console.error(t);
      }, Et.defaultOnRecoverableError = function(t) {
        Ef(t);
      }, Et.defaultOnUncaughtError = function(t) {
        Ef(t);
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
          oe(_), mt.T = m, Nt === 0 && (Il = Ce() + 500);
        }
      }, Et.findAllNodes = eo, Et.findBoundingRects = function(t, e) {
        if (!Gl) throw Error(s(363));
        e = eo(t, e), t = [];
        for (var l = 0; l < e.length; l++)
          t.push(Dg(e[l]));
        for (e = t.length - 1; 0 < e; e--) {
          l = t[e];
          for (var o = l.x, u = o + l.width, m = l.y, _ = m + l.height, O = e - 1; 0 <= O; O--)
            if (e !== O) {
              var J = t[O], P = J.x, nt = P + J.width, tt = J.y, rt = tt + J.height;
              if (o >= P && m >= tt && u <= nt && _ <= rt) {
                t.splice(e, 1);
                break;
              } else if (o !== P || l.width !== J.width || rt < m || tt > _) {
                if (!(m !== tt || l.height !== J.height || nt < o || P > u)) {
                  P > o && (J.width += P - o, J.x = o), nt < u && (J.width = u - P), t.splice(e, 1);
                  break;
                }
              } else {
                tt > m && (J.height += tt - m, J.y = m), rt < _ && (J.height = _ - tt), t.splice(e, 1);
                break;
              }
            }
        }
        return t;
      }, Et.findHostInstance = Jd, Et.findHostInstanceWithNoPortals = function(t) {
        return t = d(t), t = t !== null ? b(t) : null, t === null ? null : Ll(t.stateNode);
      }, Et.findHostInstanceWithWarning = function(t) {
        return Jd(t);
      }, Et.flushPassiveEffects = ql, Et.flushSyncFromReconciler = function(t) {
        var e = Nt;
        Nt |= 1;
        var l = mt.T, o = An();
        try {
          if (oe(2), mt.T = null, t)
            return t();
        } finally {
          oe(o), mt.T = l, Nt = e, (Nt & 6) === 0 && Gn(0);
        }
      }, Et.flushSyncWork = Td, Et.focusWithin = function(t, e) {
        if (!Gl) throw Error(s(363));
        for (t = Is(t), e = Sd(t, e), e = Array.from(e), t = 0; t < e.length; ) {
          var l = e[t++], o = l.tag;
          if (!Yl(l)) {
            if ((o === 5 || o === 26 || o === 27) && Ug(l.stateNode))
              return !0;
            for (l = l.child; l !== null; )
              e.push(l), l = l.sibling;
          }
        }
        return !1;
      }, Et.getFindAllNodesFailureDescription = function(t, e) {
        if (!Gl) throw Error(s(363));
        var l = 0, o = [];
        t = [Is(t), 0];
        for (var u = 0; u < t.length; ) {
          var m = t[u++], _ = m.tag, O = t[u++], J = e[O];
          if ((_ !== 5 && _ !== 26 && _ !== 27 || !Yl(m)) && (Ps(m, J) && (o.push(to(J)), O++, O > l && (l = O)), O < e.length))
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
            return Ll(t.child.stateNode);
          default:
            return t.child.stateNode;
        }
      }, Et.injectIntoDevTools = function() {
        var t = {
          bundleType: 0,
          version: mg,
          rendererPackageName: pg,
          currentDispatcherRef: mt,
          reconcilerVersion: "19.2.0"
        };
        if (tf !== null && (t.rendererConfig = tf), typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u") t = !1;
        else {
          var e = __REACT_DEVTOOLS_GLOBAL_HOOK__;
          if (e.isDisabled || !e.supportsFiber) t = !0;
          else {
            try {
              Vl = e.inject(t), Ue = e;
            } catch {
            }
            t = !!e.checkDCE;
          }
        }
        return t;
      }, Et.isAlreadyRendering = function() {
        return (Nt & 6) !== 0;
      }, Et.observeVisibleRects = function(t, e, l, o) {
        if (!Gl) throw Error(s(363));
        t = eo(t, e);
        var u = qg(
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
        var u = ju(t).queue;
        Au(
          t,
          u,
          e,
          Za,
          l === null ? r : function() {
            var m = ju(t);
            return m.next === null && (m = t.alternate.memoizedState), jl(
              t,
              m.next.queue,
              {},
              De()
            ), l(o);
          }
        );
      }, Et.updateContainer = function(t, e, l, o) {
        var u = e.current, m = De();
        return $d(
          u,
          m,
          t,
          e,
          l,
          o
        ), m;
      }, Et.updateContainerSync = function(t, e, l, o) {
        return $d(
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
var Zf;
function Db() {
  return Zf || (Zf = 1, Zo.exports = Rb()), Zo.exports;
}
var Bb = Db();
const fp = /* @__PURE__ */ qc(Bb);
var Hb = dp(), Fo = { exports: {} }, Hn = {};
/**
 * @license React
 * react-reconciler-constants.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Jf;
function Ub() {
  return Jf || (Jf = 1, Hn.ConcurrentRoot = 1, Hn.ContinuousEventPriority = 8, Hn.DefaultEventPriority = 32, Hn.DiscreteEventPriority = 2, Hn.IdleEventPriority = 268435456, Hn.LegacyRoot = 0, Hn.NoEventPriority = 0), Hn;
}
var $f;
function qb() {
  return $f || ($f = 1, Fo.exports = Ub()), Fo.exports;
}
var bl = qb();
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
const mp = ["accent", "panel-bg", "surface-0", "surface-1", "surface-dim", "overlay-0", "overlay-1", "text", "subtext-0", "mauve", "green", "yellow", "red", "blue", "teal", "peach", "backdrop", "card-bg"], mc = 16, bi = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active"]), Lb = [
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
], Wf = {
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
}, Gb = /* @__PURE__ */ new Set([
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
]), pp = {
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
}, hp = {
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
}, pc = ["font-size", "color", ...new Set([...Object.keys(pp), ...Object.keys(hp)].filter((n) => n !== "font-size" && n !== "color"))], Yb = new Set(pc);
function ge(n, a = " ") {
  const i = [];
  let r = 0, s = "";
  for (let c = 0; c < n.length; c++) {
    const f = n[c];
    if (f === "(" ? r++ : f === ")" && r--, r === 0 && (a === " " ? /\s/.test(f) : f === a)) {
      (s.trim() || a !== " ") && i.push(s.trim()), s = "";
      continue;
    }
    s += f;
  }
  return (s.trim() || a !== " " && i.length) && i.push(s.trim()), i;
}
function hc(n, a, i = 0) {
  if (i > 32) return null;
  let r = "", s = 0;
  for (; ; ) {
    const c = n.indexOf("var(", s);
    if (c < 0)
      return r += n.slice(s), r;
    r += n.slice(s, c);
    let f = 1, d = c + 4;
    for (; d < n.length && f; d++)
      n[d] === "(" ? f++ : n[d] === ")" && f--;
    const p = n.slice(c + 4, d - 1), b = ge(p, ","), y = b[0].trim(), g = b.length > 1 ? p.slice(p.indexOf(",") + 1).trim() : null;
    let v = a(y);
    if ((v == null || v === "initial") && (v = g), v == null) return null;
    const k = hc(v, a, i + 1);
    if (k === null) return null;
    r += k, s = d;
  }
}
function Vb(n) {
  const a = [], i = /\s*(?:(-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|[a-z]+)?|([a-z-]+)\(|(infinity)|([()+*/,])|(-)(?=\s))/giy;
  let r, s = 0;
  for (; s < n.length; ) {
    if (i.lastIndex = s, r = i.exec(n), !r || r.index !== s) {
      if (/^\s+$/.test(n.slice(s))) break;
      return null;
    }
    s = i.lastIndex, r[1] !== void 0 ? a.push({ num: parseFloat(r[1]), unit: (r[2] ?? "").toLowerCase() }) : r[3] ? a.push({ fn: r[3].toLowerCase() }) : r[4] ? a.push({ num: 1 / 0, unit: "" }) : a.push({ op: r[5] ?? r[6] });
  }
  return a;
}
function fa(n, a) {
  const i = Vb(n.trim().replace(/env\(\s*safe-area-inset-(?:top|right|bottom|left)\s*(?:,[^()]*)?\)/gi, "0px"));
  if (!i) return null;
  let r = 0;
  const s = ({ num: v, unit: k }) => {
    switch (k) {
      case "":
        return { px: 0, pct: 0, num: v, unitless: !0 };
      case "px":
        return { px: v, pct: 0, num: 0 };
      case "rem":
        return { px: v * mc, pct: 0, num: 0 };
      case "em":
        return { px: v * (a.fontSize ?? mc), pct: 0, num: 0 };
      case "%":
        return { px: 0, pct: v, num: 0 };
      case "vh":
      case "dvh":
      case "svh":
      case "lvh":
        return { px: v / 100 * (a.viewport?.height ?? 800), pct: 0, num: 0 };
      case "vw":
      case "dvw":
      case "svw":
      case "lvw":
        return { px: v / 100 * (a.viewport?.width ?? 1e3), pct: 0, num: 0 };
      case "pt":
        return { px: v * (4 / 3), pct: 0, num: 0 };
      default:
        return null;
    }
  }, c = (v, k, T) => v && k ? { px: v.px + T * k.px, pct: v.pct + T * k.pct, num: v.num + T * k.num, unitless: v.unitless && k.unitless } : null, f = (v, k) => v ? { px: v.px * k, pct: v.pct * k, num: v.num * k, unitless: v.unitless } : null, d = (v) => v && v.unitless;
  function p() {
    const v = i[r++];
    if (!v) return null;
    if (v.num !== void 0) return s(v);
    if (v.op === "(") {
      const k = y();
      return i[r]?.op !== ")" ? null : (r++, k);
    }
    if (v.op === "-" || v.op === "+") {
      const k = p();
      return v.op === "-" ? f(k, -1) : k;
    }
    if (v.fn) {
      const k = [];
      for (; ; ) {
        k.push(y());
        const M = i[r++];
        if (!M) return null;
        if (M.op === ")") break;
        if (M.op !== ",") return null;
      }
      if (k.some((M) => !M)) return null;
      if (v.fn === "calc") return k[0];
      if (!(k.every((M) => !M.pct) || k.every((M) => !M.px && !M.num))) return null;
      const z = (M) => M.px + M.pct + M.num;
      return v.fn === "min" ? k.reduce((M, G) => z(G) < z(M) ? G : M) : v.fn === "max" ? k.reduce((M, G) => z(G) > z(M) ? G : M) : v.fn === "clamp" && k.length === 3 ? z(k[1]) < z(k[0]) ? k[0] : z(k[1]) > z(k[2]) ? k[2] : k[1] : null;
    }
    return null;
  }
  function b() {
    let v = p();
    for (; i[r] && (i[r].op === "*" || i[r].op === "/"); ) {
      const k = i[r++].op, T = p();
      if (!v || !T) return null;
      k === "*" ? v = d(T) ? f(v, T.num) : d(v) ? f(T, v.num) : null : v = d(T) && T.num !== 0 ? f(v, 1 / T.num) : null;
    }
    return v;
  }
  function y() {
    let v = b();
    for (; i[r] && (i[r].op === "+" || i[r].op === "-"); ) {
      const k = i[r++].op;
      v = c(v, b(), k === "-" ? -1 : 1);
    }
    return v;
  }
  const g = y();
  return r !== i.length || !g ? null : g;
}
function gc(n, a) {
  const i = n.trim().toLowerCase();
  if (/^(auto|none|normal|fit-content|max-content|min-content|medium|thin|thick)$/.test(i))
    return i === "thin" ? { px: 1 } : i === "medium" ? { px: 3 } : i === "thick" ? { px: 5 } : i;
  const r = fa(i, a);
  return r ? r.unitless ? r.num === 0 ? { px: 0 } : { expr: n.trim() } : r.pct && (r.px || r.num) ? { expr: n.trim() } : r.pct ? { pct: r.pct } : { px: Kb(r.px) } : { expr: n.trim() };
}
const Kb = (n) => Number.isFinite(n) ? n : n > 0 ? 34e37 : -34e37, _r = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0"), Qb = ([n, a, i, r]) => `#${_r(n)}${_r(a)}${_r(i)}${_r(r * 255)}`;
function Ff(n) {
  const a = n.slice(1), i = a.length <= 4 ? a.split("").map((s) => s + s).join("") : a;
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(i)) return null;
  const r = (s) => parseInt(i.slice(s, s + 2), 16);
  return [r(0), r(2), r(4), i.length === 8 ? r(6) / 255 : 1];
}
function Kr(n, a) {
  const i = n.trim().toLowerCase();
  if (i === "currentcolor") return "currentcolor";
  const r = /^perchtoken\(([a-z0-9-]+)\)$/.exec(i);
  if (r) {
    const b = a(r[1]), y = b && Ff(b);
    return y ? { rgba: y, token: r[1] } : null;
  }
  if (i.startsWith("#")) {
    const b = Ff(i);
    return b ? { rgba: b, token: null } : null;
  }
  if (Wf[i]) return { rgba: [...Wf[i]], token: null };
  const s = /^(rgba?|color-mix)\((.*)\)$/s.exec(i);
  if (!s) return null;
  if (s[1] === "color-mix") {
    const b = ge(s[2], ",");
    if (b.length !== 3 || !/^in\s+(srgb|srgb-linear|oklab|lab|oklch|lch|hsl|xyz)/.test(b[0])) return null;
    const y = (B) => {
      const W = ge(B), F = W.findIndex(($) => /%$/.test($)), C = F >= 0 ? parseFloat(W[F]) / 100 : null;
      return { color: Kr(W.filter(($, q) => q !== F).join(" "), a), pct: C };
    }, g = y(b[1]), v = y(b[2]);
    if (!g.color || !v.color || g.color === "currentcolor" || v.color === "currentcolor") return null;
    let k = g.pct, T = v.pct;
    k === null && T === null ? (k = 0.5, T = 0.5) : k === null ? k = 1 - T : T === null && (T = 1 - k);
    const z = k + T, M = z < 1 ? z : 1;
    k /= z, T /= z;
    const [G, E, K, Y] = g.color.rgba, [Z, I, w, h] = v.color.rgba, x = Y * k + h * T, N = (B, W) => x === 0 ? 0 : (B * Y * k + W * h * T) / x, S = [N(G, Z), N(E, I), N(K, w), x * M], A = h === 0 ? g.color.token : Y === 0 ? v.color.token : null;
    return { rgba: S, token: A };
  }
  const c = s[2].includes(",") ? ge(s[2], ",") : ge(s[2].replace("/", " / ")).filter((b) => b !== "/");
  if (c.length < 3) return null;
  const f = (b) => b.endsWith("%") ? parseFloat(b) / 100 * 255 : parseFloat(b), d = c[3] === void 0 ? 1 : c[3].endsWith("%") ? parseFloat(c[3]) / 100 : parseFloat(c[3]), p = [f(c[0]), f(c[1]), f(c[2]), d];
  return p.some((b) => Number.isNaN(b)) ? null : { rgba: p, token: null };
}
const ri = ["top", "right", "bottom", "left"], Xb = ["top-left", "top-right", "bottom-right", "bottom-left"], kr = (n) => [n[0], n[1] ?? n[0], n[2] ?? n[0], n[3] ?? n[1] ?? n[0]], If = /* @__PURE__ */ new Set(["none", "hidden", "solid", "dashed", "dotted", "double", "groove", "ridge", "inset", "outset"]);
function bc(n, a) {
  const i = a.trim(), r = () => ge(i);
  switch (n) {
    case "padding":
    case "margin": {
      const s = kr(r());
      return ri.map((c, f) => [`${n}-${c}`, s[f]]);
    }
    case "padding-inline":
    case "margin-inline": {
      const s = r(), c = n.split("-")[0];
      return [[`${c}-left`, s[0]], [`${c}-right`, s[1] ?? s[0]]];
    }
    case "padding-block":
    case "margin-block": {
      const s = r(), c = n.split("-")[0];
      return [[`${c}-top`, s[0]], [`${c}-bottom`, s[1] ?? s[0]]];
    }
    case "padding-inline-start":
    case "margin-inline-start":
      return [[`${n.split("-")[0]}-left`, i]];
    case "padding-inline-end":
    case "margin-inline-end":
      return [[`${n.split("-")[0]}-right`, i]];
    case "padding-block-start":
    case "margin-block-start":
      return [[`${n.split("-")[0]}-top`, i]];
    case "padding-block-end":
    case "margin-block-end":
      return [[`${n.split("-")[0]}-bottom`, i]];
    case "inset": {
      const s = kr(r());
      return ri.map((c, f) => [c, s[f]]);
    }
    case "inset-inline": {
      const s = r();
      return [["left", s[0]], ["right", s[1] ?? s[0]]];
    }
    case "inset-block": {
      const s = r();
      return [["top", s[0]], ["bottom", s[1] ?? s[0]]];
    }
    case "inset-inline-start":
      return [["left", i]];
    case "inset-inline-end":
      return [["right", i]];
    case "border-width":
    case "border-style":
    case "border-color": {
      const s = n.split("-")[1], c = kr(r());
      return ri.map((f, d) => [`border-${f}-${s}`, c[d]]);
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
      const s = n === "border" ? ri : n === "border-inline" ? ["left", "right"] : n === "border-block" ? ["top", "bottom"] : n === "border-inline-start" ? ["left"] : n === "border-inline-end" ? ["right"] : [n.slice(7)];
      let c = "medium", f = "none", d = "currentcolor";
      if (i !== "none" && i !== "0")
        for (const p of r())
          If.has(p) ? f = p : /^(thin|medium|thick|-?[\d.]|calc\()/.test(p) ? c = p : d = p;
      else i === "0" && (c = "0");
      return s.flatMap((p) => [[`border-${p}-width`, c], [`border-${p}-style`, f], [`border-${p}-color`, d]]);
    }
    case "border-inline-width": {
      const s = r();
      return [["border-left-width", s[0]], ["border-right-width", s[1] ?? s[0]]];
    }
    case "border-block-width": {
      const s = r();
      return [["border-top-width", s[0]], ["border-bottom-width", s[1] ?? s[0]]];
    }
    case "border-inline-style": {
      const s = r();
      return [["border-left-style", s[0]], ["border-right-style", s[1] ?? s[0]]];
    }
    case "border-inline-color": {
      const s = r();
      return [["border-left-color", s[0]], ["border-right-color", s[1] ?? s[0]]];
    }
    case "border-radius": {
      const s = kr(ge(i.split("/")[0]));
      return Xb.map((c, f) => [`border-${c}-radius`, s[f]]);
    }
    case "border-start-start-radius":
      return [["border-top-left-radius", i]];
    case "border-start-end-radius":
      return [["border-top-right-radius", i]];
    case "border-end-start-radius":
      return [["border-bottom-left-radius", i]];
    case "border-end-end-radius":
      return [["border-bottom-right-radius", i]];
    case "background":
      return i === "none" ? [["background-color", "transparent"], ["background-image", "none"]] : Kr(i, () => "#000000") ? [["background-color", i], ["background-image", "none"]] : [["background-color", "transparent"], ["background-image", i]];
    // ponytail: only the CSS-wide keywords (`[font:inherit]` on a button); a full `font` value is kept unexpanded.
    case "font":
      return /^(inherit|initial|unset|revert|revert-layer)$/.test(i) ? ["font-family", "font-size", "font-weight", "font-style", "line-height"].map((s) => [s, i]) : [[n, i]];
    case "overflow": {
      const s = r();
      return [["overflow-x", s[0]], ["overflow-y", s[1] ?? s[0]]];
    }
    case "gap": {
      const s = r();
      return [["row-gap", s[0]], ["column-gap", s[1] ?? s[0]]];
    }
    case "grid-gap":
      return bc("gap", i);
    case "place-items": {
      const s = r();
      return [["align-items", s[0]], ["justify-items", s[1] ?? s[0]]];
    }
    case "place-self": {
      const s = r();
      return [["align-self", s[0]], ["justify-self", s[1] ?? s[0]]];
    }
    case "place-content": {
      const s = r();
      return [["align-content", s[0]], ["justify-content", s[1] ?? s[0]]];
    }
    case "flex": {
      if (i === "none") return [["flex-grow", "0"], ["flex-shrink", "0"], ["flex-basis", "auto"]];
      if (i === "auto") return [["flex-grow", "1"], ["flex-shrink", "1"], ["flex-basis", "auto"]];
      if (i === "initial") return [["flex-grow", "0"], ["flex-shrink", "1"], ["flex-basis", "auto"]];
      const s = r(), c = s.filter((d) => /^[\d.]+$/.test(d)), f = s.find((d) => !/^[\d.]+$/.test(d));
      return [["flex-grow", c[0] ?? "1"], ["flex-shrink", c[1] ?? "1"], ["flex-basis", f ?? (c.length ? "0%" : "auto")]];
    }
    case "flex-flow": {
      const s = [];
      for (const c of r()) s.push(/wrap/.test(c) ? ["flex-wrap", c] : ["flex-direction", c]);
      return s;
    }
    case "outline": {
      if (i === "none" || i === "0") return [["outline-style", "none"], ["outline-width", "medium"], ["outline-color", "currentcolor"]];
      let s = "medium", c = "none", f = "currentcolor";
      for (const d of r())
        If.has(d) || d === "auto" ? c = d : /^(thin|medium|thick|-?[\d.]|calc\()/.test(d) ? s = d : f = d;
      return [["outline-width", s], ["outline-style", c], ["outline-color", f]];
    }
    case "transition": {
      if (i === "none") return [["transition-property", "none"], ["transition-duration", "0s"]];
      const s = ge(i, ","), c = s.map((d) => ge(d).find((p) => !/^[\d.]+m?s$/.test(p) && !/^(ease|linear|step|cubic)/.test(p)) ?? "all"), f = s.map((d) => ge(d).find((p) => /^[\d.]+m?s$/.test(p)) ?? "0s");
      return [["transition-property", c.join(", ")], ["transition-duration", f.join(", ")]];
    }
    case "text-decoration":
      return [["text-decoration-line", r()[0] ?? "none"]];
    case "-webkit-user-select":
      return [["user-select", i]];
    case "word-wrap":
      return [["overflow-wrap", i]];
    default:
      return [[n, i]];
  }
}
function Zb(n, a) {
  return n ? ge(n, ",").some((i) => {
    let r = i.trim().toLowerCase(), s = !1;
    r.startsWith("not ") && (s = !0, r = r.slice(4)), r.startsWith("only ") && (r = r.slice(5));
    const c = r.split(/\s+and\s+/).every((f) => {
      if (f = f.trim(), f === "all" || f === "screen") return !0;
      if (f === "print") return !1;
      const d = /^\((.+)\)$/.exec(f);
      if (!d) return !1;
      const p = d[1].trim(), b = /^([a-z-]+)\s*:\s*(.+)$/.exec(p);
      if (b) {
        const [, g, v] = b, k = (T) => {
          const z = gc(T, { viewport: a });
          return typeof z == "object" && "px" in z ? z.px : NaN;
        };
        switch (g) {
          case "min-width":
            return a.width >= k(v);
          case "max-width":
            return a.width <= k(v);
          case "min-height":
            return a.height >= k(v);
          case "max-height":
            return a.height <= k(v);
          case "hover":
          case "any-hover":
            return v.trim() === "hover";
          case "pointer":
          case "any-pointer":
            return v.trim() === "fine";
          case "prefers-reduced-motion":
            return v.trim() === "no-preference";
          case "prefers-color-scheme":
            return v.trim() === (a.dark === !1 ? "light" : "dark");
          default:
            return !1;
        }
      }
      const y = /^(width|height)\s*(>=|<=|>|<|=)\s*(.+)$/.exec(p);
      if (y) {
        const g = y[1] === "width" ? a.width : a.height, v = gc(y[3], { viewport: a }), k = typeof v == "object" && "px" in v ? v.px : NaN;
        switch (y[2]) {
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
function Jb(n, a) {
  const i = a[a.length - 1].compound;
  return is(i)[0] ?? n;
}
function $b(n) {
  const a = (i) => i.some((r) => bi.has(r.name) || (r.list ?? []).some((s) => s.some(({ compound: c }) => a(c.pseudos))));
  return a(n[n.length - 1].compound.pseudos);
}
function Wb(n) {
  const a = /* @__PURE__ */ new Set(), i = /* @__PURE__ */ new Set(), r = (s, c) => {
    s.forEach(({ compound: f }, d) => {
      const p = c && d === s.length - 1;
      for (const b of f.pseudos)
        if (bi.has(b.name) && (p ? a : i).add(b.name), b.list && b.name !== "not") for (const y of b.list) r(y, p);
    });
  };
  return r(n, !0), { subject: a, ancestor: i };
}
function is(n) {
  const a = [...n.classes];
  for (const i of n.pseudos)
    if (!(i.name !== "is" && i.name !== "where"))
      for (const r of i.list) r.length === 1 && a.push(...is(r[0].compound));
  return a;
}
function Fb(n, a) {
  const i = (r, s) => {
    r.forEach(({ compound: c }, f) => {
      const d = s && f === r.length - 1, p = c.pseudos.filter((b) => bi.has(b.name)).map((b) => b.name);
      if (!d) for (const b of p) for (const y of is(c)) a.add(`${b}:${y}`);
      for (const b of c.pseudos) if (b.list && b.name !== "not") for (const y of b.list) i(y, d);
    });
  };
  i(n, !0);
}
function Ib(n, a) {
  const i = (s, c = /* @__PURE__ */ new Set()) => {
    for (const f of s.pseudos) {
      bi.has(f.name) && c.add(f.name);
      for (const d of f.list ?? []) for (const p of d) i(p.compound, c);
    }
    return c;
  }, r = (s, c) => {
    s.forEach(({ compound: f }, d) => {
      if (d === s.length - 1) {
        for (const b of f.pseudos) for (const y of b.list ?? []) r(y);
        return;
      }
      const p = is(f);
      for (const b of i(f)) for (const y of p.length ? p : ["*"]) a.add(`${b}:${y}`);
    });
  };
  r(n);
}
class Pb {
  constructor(a) {
    this.properties = a.properties ?? {}, this.rules = [], this.skipped = 0, this.index = /* @__PURE__ */ new Map(), this.trackedStates = /* @__PURE__ */ new Set(), this.stateReads = /* @__PURE__ */ new Set(), this.dependsCache = /* @__PURE__ */ new Map(), this.candidateCache = /* @__PURE__ */ new Map(), this.selectorAttrs = /* @__PURE__ */ new Set(), this.subjectAttrs = /* @__PURE__ */ new Set();
    const i = (c, f) => {
      const d = f[f.length - 1].compound;
      for (const b of d.attrs) this.subjectAttrs.add(b.name);
      const p = d.classes.length ? `.${d.classes[0]}` : d.tag && d.tag !== "*" ? d.tag : "*";
      this.index.has(p) || this.index.set(p, []), this.index.get(p).push(c);
    };
    let r = 0;
    const s = (c, f) => {
      for (const [d, p, b, y] of c)
        for (const g of Bc(d)) {
          let v;
          try {
            v = Hc(g);
          } catch (M) {
            if (M instanceof he) {
              this.skipped++;
              continue;
            }
            throw M;
          }
          const k = Wb(v);
          vp(v, this.selectorAttrs), Fb(v, this.trackedStates), Ib(v, this.stateReads);
          const T = v[v.length - 1].compound.pseudoElement, z = { steps: v, media: p, layer: b, origin: f, order: r++, specificity: ep(v), decls: y, states: k, pseudo: T, own: av(v), assumed: $b(v), above: ev(v), source: f === 0 ? `ua:${v[v.length - 1].compound.tag ?? "*"}` : Jb(g, v) };
          this.rules.push(z), i(z, v);
        }
    };
    s(Lb.map(([c, f]) => [c, null, 0, Object.entries(f)]), 0), s(a.rules, 1);
  }
  /** Rules that may match `element` (by its classes, its tag, and the universal ones), or its `pseudo` box
   * (`before`, `after`). */
  candidates(a, i = null, r = null) {
    const s = `${a.tagName} ${a.className}|${i ?? ""}|${r ?? ""}`, c = this.candidateCache.get(s);
    if (c) return c;
    if (r !== null) {
      const y = this.candidates(a, i).filter((g) => {
        const v = g.reads ??= vc(g.steps);
        return (v.has || v.focusWithin) === r;
      });
      return this.candidateCache.set(s, y), y;
    }
    const f = [], d = /* @__PURE__ */ new Set(), p = new Set(a.classList), b = (y) => {
      if (y) for (const g of y) !d.has(g) && g.pseudo === i && (d.add(g), gp(g.steps[g.steps.length - 1].compound, a.tagName, p) && f.push(g));
    };
    for (const y of a.classList) b(this.index.get(`.${y}`));
    return b(this.index.get(a.tagName)), b(this.index.get("*")), this.candidateCache.set(s, f), f;
  }
  /** What the rules that may match `element` (any pseudo-element) read besides the element and its parent's computed
   * style: `anc`, an ancestor's attributes or state; `pos`, whether it is its parent's first or last child; `nth`, its
   * index; `ancPos`, an ancestor's position. The description's cache keys on exactly these (`describe.mjs`). */
  depends(a) {
    const i = a.dependsIn;
    if (i && i.sheet === this && i.version === a.version) return i.deps;
    const r = this.dependsOf(a);
    return a.version !== void 0 && (a.dependsIn = { sheet: this, version: a.version, deps: r }), r;
  }
  dependsOf(a) {
    const i = (d) => a.getAttribute?.(d) != null;
    let r = `${a.tagName} ${a.className}`;
    for (const d of this.subjectAttrs) i(d) && (r += ` [${d}]`);
    let s = this.dependsCache.get(r);
    if (s) return s;
    s = { anc: !1, pos: !1, nth: !1, ancPos: !1, has: !1, focusWithin: !1 };
    const c = /* @__PURE__ */ new Set(), f = (d) => {
      for (const p of d ?? []) {
        if (c.has(p) || !p.steps[p.steps.length - 1].compound.attrs.every((y) => i(y.name))) continue;
        c.add(p);
        const b = p.reads ??= vc(p.steps);
        s.anc ||= b.anc, s.pos ||= b.pos, s.nth ||= b.nth, s.ancPos ||= b.ancPos, s.has ||= b.has, s.focusWithin ||= b.focusWithin;
      }
    };
    for (const d of a.classList) f(this.index.get(`.${d}`));
    return f(this.index.get(a.tagName)), f(this.index.get("*")), this.dependsCache.set(r, s), s;
  }
  /** Whether a rule that may match `element` reads interaction `state` on one of its ancestors (`group-hover:`). */
  readsAncestor(a, i) {
    return this.candidates(a).some((r) => r.states.ancestor.has(i));
  }
  /** Whether a rule may read one of the interaction `states` of `element` from another element (an ancestor's
   * `group-hover:`, `group-focus-within:`): only then does a change of them restyle what lies below it. */
  readsStateAbove(a, i) {
    for (const r of i) {
      if (this.stateReads.has(`${r}:*`)) return !0;
      for (const s of a.classList) if (this.stateReads.has(`${r}:${s}`)) return !0;
    }
    return !1;
  }
  /** Whether `element` carries a class whose interaction state some rule reads on an ancestor. */
  tracks(a, i) {
    for (const r of a.classList) if (this.trackedStates.has(`${i}:${r}`)) return !0;
    return !1;
  }
}
function gp(n, a, i) {
  if (n.tag && n.tag !== "*" && n.tag !== a) return !1;
  for (const r of n.classes) if (!i.has(r)) return !1;
  for (const r of n.pseudos) {
    if (r.name === "has") return !0;
    if (r.name === "root" && a !== "html" || (r.name === "where" || r.name === "is") && r.list.every((s) => s.length === 1 && !gp(s[0].compound, a, i))) return !1;
  }
  return !0;
}
const tv = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "nth-child"]);
function ev(n) {
  const a = [];
  for (let i = n.length - 1; i > 0 && !(n[i].combinator !== " " && n[i].combinator !== ">"); i--)
    a.push(...n[i - 1].compound.classes);
  return a;
}
function bp(n) {
  const a = n.parentElement;
  if (!a) return nv;
  const i = bp(a), r = n.aboveCache;
  if (r && r.parent === a && r.name === a.className && r.base === i) return r.set;
  const s = a.classSet, c = s.size === 0 ? i : /* @__PURE__ */ new Set([...i, ...s]);
  return n.aboveCache = { parent: a, name: a.className, base: i, set: c }, c;
}
const nv = /* @__PURE__ */ new Set();
function av(n) {
  if (n.length !== 1) return !1;
  const { compound: a } = n[0];
  return !a.id && !a.attrs.length && a.pseudos.every((i) => bi.has(i.name) && i.name !== "focus-within");
}
function vp(n, a) {
  for (const { compound: i } of n) {
    for (const r of i.attrs) a.add(r.name);
    for (const r of i.pseudos) for (const s of r.list ?? []) vp(s, a);
  }
}
function vc(n, a = !0, i = { anc: !1, pos: !1, nth: !1, ancPos: !1, has: !1, focusWithin: !1 }) {
  return n.forEach((r, s) => {
    const c = a && s === n.length - 1;
    c || (i.anc = !0);
    for (const f of r.compound.pseudos)
      if (tv.has(f.name) && (c ? i.pos = !0 : i.ancPos = !0, f.name === "nth-child" && c && (i.nth = !0)), f.name === "has" && (i.has = !0), f.name === "focus-within" && (i.focusWithin = !0), f.list && f.name !== "has") for (const d of f.list) vc(d, c, i);
  }), i;
}
const lv = /* @__PURE__ */ new Set(["opacity", "z-index", "flex-grow", "flex-shrink", "font-weight", "line-height", "flex", "order", "-webkit-line-clamp", "zoom"]);
function Pf(n) {
  if (!n || typeof n != "object") return [];
  const a = [];
  for (const [i, r] of Object.entries(n)) {
    if (r == null || r === "" || typeof r == "boolean") continue;
    const s = i.startsWith("--") ? i : i.replace(/[A-Z]/g, (f) => `-${f.toLowerCase()}`).replace(/^(webkit|moz|ms)-/, "-$1-"), c = typeof r == "number" && r !== 0 && !lv.has(s) && !s.startsWith("--") ? `${r}px` : String(r);
    a.push([s, c]);
  }
  return a;
}
const iv = { className: "class", htmlFor: "for", tabIndex: "tabindex" };
function tm(n) {
  if (n.tagName !== "svg") return [];
  const a = [];
  for (const i of ["width", "height"]) {
    const r = n.getAttribute(i);
    r !== null && a.push([i, /^[\d.]+$/.test(r) ? `${r}px` : r]);
  }
  return a;
}
const rv = (n, a) => n.important - a.important || n.origin - a.origin || n.layer - a.layer || n.specificity[0] - a.specificity[0] || n.specificity[1] - a.specificity[1] || n.specificity[2] - a.specificity[2] || n.order - a.order;
class sv {
  constructor(a, { theme: i, viewport: r }) {
    this.sheet = a, this.theme = i, this.viewport = r, this.parsed = /* @__PURE__ */ new Map(), this.computed = /* @__PURE__ */ new WeakMap(), this.rootComputed = /* @__PURE__ */ new Map(), this.media = /* @__PURE__ */ new Map(), this.ownMatches = /* @__PURE__ */ new Map(), this.pass = null, this.matched = /* @__PURE__ */ new Map(), this.signatures = /* @__PURE__ */ new Map(), this.nextSignature = 0;
  }
  mediaHolds(a) {
    if (!a.media) return !0;
    for (const i of a.media) {
      let r = this.media.get(i);
      if (r === void 0 && this.media.set(i, r = Zb(i, this.viewport)), !r) return !1;
    }
    return !0;
  }
  themeHex(a) {
    return this.theme?.[a] ?? null;
  }
  /** Rules matching `element`; `assume` is the set of interaction states assumed on the element itself
   * (`"*"`: any, for finding variant rules). Ancestors use their real state. */
  matching(a, i, r = null, s = null) {
    if (!this.pass) return this.match(a, i, r, s);
    const c = `${this.signature(a)}|${r ?? ""}|${i === "*" ? "*" : [...i].sort().join(",")}`;
    let f = this.matched.get(c);
    f || (this.matched.size > 2e4 && (this.matched.clear(), this.signatures.clear()), this.matched.set(c, f = this.match(a, i, r, s, !1)));
    const d = this.match(a, i, r, s, !0);
    return d.length ? [...f, ...d] : f;
  }
  /** A number for what a selector can read of `element` and its ancestors (tag, classes, id, the attributes some
   * selector reads, state, position among its siblings, being the root): equal numbers match the same rules. Worked
   * out once per element per describe pass. */
  signature(a) {
    if (!a) return -1;
    const i = a.signatureIn;
    if (i && i.pass === this.pass) return i.id;
    const r = a.parentElement, s = this.sheet.depends(a), c = (v) => {
      let k = v.parentElement.kidsIn;
      return (!k || k.pass !== this.pass) && (v.parentElement.kidsIn = k = { pass: this.pass, list: v.parentElement.children }), `${k.list.indexOf(v)}/${k.list.length}.`;
    };
    let f = s.pos && r ? c(a) : "";
    if (s.ancPos) for (let v = r; v?.parentElement; v = v.parentElement) f += c(v);
    let d = "";
    for (const v in a.props ?? {}) {
      const k = iv[v] ?? v;
      if (!this.sheet.selectorAttrs.has(k)) continue;
      const T = a.getAttribute(k);
      T !== null && (d += `${k}=${T}`);
    }
    a.tagName === "details" && !("open" in (a.props ?? {})) && this.sheet.selectorAttrs.has("open") && a.getAttribute("open") !== null && (d += "open=");
    const p = a.state, b = a.props ?? {}, y = `${this.signature(r)}\0${a.tagName} ${a.className}#${a.getAttribute?.("id") ?? ""}[${d}]${+!!p?.hover}${+!!p?.focus}${+!!p?.active}${+!!p?.pointerFocus}${+!!b.disabled}${+!!b.checked}${+!!a.isDocumentRoot}@${f}`;
    let g = this.signatures.get(y);
    return g === void 0 && this.signatures.set(y, g = this.nextSignature++), a.signatureIn = { pass: this.pass, id: g }, g;
  }
  /** Everything of `element` its own style is computed from, its parent's style aside (`signature`, presentational
   * attributes, inline style, `hidden`): elements with equal keys under one parent style compute alike. */
  partKey(a) {
    const i = tm(a), r = Pf(a.inlineStyle ?? a.props?.style);
    return `${this.signature(a)}|${i.length ? JSON.stringify(i) : ""}|${r.length ? JSON.stringify(r) : ""}|${+!!a.hidden}`;
  }
  /** `matching` without the memo; with `live` true only the rules that read descendants or focus, false the others. */
  match(a, i, r = null, s = null, c = null) {
    const d = { state: (z, M, G) => {
      if (M === "disabled") return !!z.props?.disabled && ["button", "input", "select", "textarea", "fieldset"].includes(z.tagName);
      if (M === "enabled") return !z.props?.disabled && ["button", "input", "select", "textarea"].includes(z.tagName);
      if (M === "checked") return !!z.props?.checked;
      if (i === "*") return !0;
      if (M === "focus-within") {
        const E = z.ownerDocument?.activeElement;
        return !!E && E !== z.ownerDocument.body && typeof z.contains == "function" && z.contains(E);
      }
      return G ? i.has(M) : M === "focus-visible" ? !!z.state?.focus && !z.state?.pointerFocus : !!z.state?.[M];
    }, pseudo: r }, p = c === null ? this.sheet.candidates(a, r) : this.sheet.candidates(a, r, c), b = `${a.tagName} ${a.className}|${r ?? ""}|${c ?? ""}|${i === "*" ? "*" : [...i].sort().join(",")}`;
    let y = this.ownMatches.get(b);
    y || (y = new Set(p.filter((z) => z.own && this.mediaHolds(z) && oc(a, z.steps, d))), this.ownMatches.set(b, y));
    let g = null;
    const v = (z) => z.above.length ? (g ??= bp(a), z.above.every((M) => g.has(M))) : !0, k = s && i !== "*" ? s[r ?? ""] ??= /* @__PURE__ */ new Map() : null, T = (z) => this.mediaHolds(z) && v(z) && oc(a, z.steps, d);
    return p.filter((z) => {
      if (z.own) return y.has(z);
      if (!k || z.assumed) return T(z);
      let M = k.get(z);
      return M === void 0 && k.set(z, M = T(z)), M;
    });
  }
  /** `element`'s computed style, or with `pseudo` (`before`, `after`) that of its pseudo-element's box, whose parent
   * is the element (pass the element's own computed style as `parent`). */
  compute(a, i, r = /* @__PURE__ */ new Set(), s = null, c = null) {
    const f = this.matching(a, r, s, c), d = s ? [] : tm(a), p = s ? [] : Pf(a.inlineStyle ?? a.props?.style);
    let b = this.rootComputed;
    i && (b = this.computed.get(i.values), b || this.computed.set(i.values, b = /* @__PURE__ */ new Map()));
    const y = `${f.map((v) => v.order).join(",")}|${d.length ? JSON.stringify(d) : ""}|${p.length ? JSON.stringify(p) : ""}`;
    let g = b.get(y);
    return g || b.set(y, g = this.cascade(f, d, p, i)), { ...g, rules: f, element: a, shared: g };
  }
  /** The computed style from the matched `rules`, presentational `attrs`, `inline` declarations and the parent's. */
  cascade(a, i, r, s) {
    const c = [];
    for (const w of a)
      for (const [h, x, N] of w.decls) c.push({ prop: h, value: x, important: N ? 1 : 0, origin: w.origin === 0 ? 0 : 2, layer: w.layer, specificity: w.specificity, order: w.order, source: w.source });
    for (const [w, h] of i) c.push({ prop: w, value: h, important: 0, origin: 1, layer: 0, specificity: [0, 0, 0], order: 0, source: `attr:${w}` });
    for (const [w, h] of r) c.push({ prop: w, value: h, important: 0, origin: 3, layer: 0, specificity: [1, 0, 0], order: 0, source: "style" });
    c.sort(rv);
    const f = this.sheet.properties, d = Object.create(s?.customs ?? null), p = /* @__PURE__ */ new Map(), b = /* @__PURE__ */ new Map();
    for (const w of c) w.prop.startsWith("--") && b.set(w.prop, w.value);
    if (!s && this.theme) for (const w of mp) this.theme[w] && b.set(`--${w}`, `perchtoken(${w})`);
    const y = (w) => {
      if (p.has(w)) return p.get(w);
      const h = f[w];
      return h && !h.inherits ? h.initial ?? null : w in d ? d[w] : h?.initial ?? null;
    }, g = /* @__PURE__ */ new Set(), v = (w) => {
      if (!b.has(w)) return y(w);
      if (g.has(w)) return null;
      g.add(w);
      const h = hc(b.get(w), v);
      return g.delete(w), b.delete(w), p.set(w, h), (!f[w] || f[w].inherits) && (d[w] = h), h;
    };
    for (const w of [...b.keys()]) v(w);
    const k = /* @__PURE__ */ new Map();
    for (const w of c) {
      if (w.prop.startsWith("--")) continue;
      const h = hc(w.value, y);
      if (h === null) {
        for (const [x] of bc(w.prop, "unset")) k.set(x, { value: "unset", source: w.source, origin: w.origin });
        continue;
      }
      for (const [x, N] of bc(w.prop, h)) k.set(x, { value: N, source: w.source, origin: w.origin });
    }
    const T = {}, z = {}, M = /* @__PURE__ */ new Set(), G = /* @__PURE__ */ new Set(), E = s?.values, K = { fontSize: E?.["font-size"] ?? mc, viewport: this.viewport }, Y = (w, h) => {
      if (/currentcolor/i.test(h)) return this.parseValue(w, h, K, T, E);
      const x = `${w}\0${h}\0${K.fontSize}`;
      let N = this.parsed.get(x);
      return N === void 0 && this.parsed.set(x, N = this.parseValue(w, h, K, T, E)), N;
    }, Z = k.size ? [...pc, ...[...k.keys()].filter((w) => !Yb.has(w))] : pc;
    for (const w of Z) {
      const h = k.get(w);
      let x = h?.value;
      const N = Gb.has(w);
      if ((x === void 0 || x === "unset" || x === "revert" || x === "revert-layer") && (x = N ? "inherit" : "initial"), h && (z[w] = h.source, h.origin !== 0 && M.add(w)), x === "inherit" && E && w in E) {
        T[w] = E[w], G.add(w);
        continue;
      }
      (x === "inherit" || x === "initial") && (x = N ? hp[w] : pp[w]), T[w] = Y(w, x), w === "font-size" && (K.fontSize = T["font-size"]);
    }
    for (const w of ri) {
      const h = T[`border-${w}-style`];
      (h === "none" || h === "hidden") && (T[`border-${w}-width`] = { px: 0 });
    }
    T["outline-style"] === "none" && (T["outline-width"] = { px: 0 });
    const I = E?.display;
    return (I === "flex" || I === "inline-flex" || I === "grid" || I === "inline-grid") && T.position !== "absolute" && T.position !== "fixed" && (T.display = em(T.display)), (T.position === "absolute" || T.position === "fixed") && (T.display = em(T.display)), { values: T, sources: z, own: M, inherited: G, customs: d };
  }
  parseValue(a, i, r, s, c) {
    const f = String(i).trim();
    switch (a) {
      case "font-size": {
        const d = f.toLowerCase(), p = { "xx-small": 9, "x-small": 10, small: 13, medium: 16, large: 18, "x-large": 24, "xx-large": 32 };
        if (p[d]) return p[d];
        if (d === "smaller") return r.fontSize / 1.2;
        if (d === "larger") return r.fontSize * 1.2;
        const b = fa(d, { fontSize: r.fontSize, viewport: r.viewport });
        return !b || b.num ? r.fontSize : b.px + b.pct / 100 * r.fontSize;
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
        const p = fa(d, { fontSize: r.fontSize, viewport: r.viewport });
        return p ? p.unitless ? { factor: p.num } : { px: p.px + p.pct / 100 * r.fontSize } : { normal: !0 };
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
        const d = Kr(f, (p) => this.themeHex(p));
        return d === "currentcolor" || !d ? c?.color ?? { rgba: [0, 0, 0, 1], token: null } : d;
      }
      case "background-color":
      case "border-top-color":
      case "border-right-color":
      case "border-bottom-color":
      case "border-left-color":
      case "outline-color": {
        const d = Kr(f, (p) => this.themeHex(p));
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
        return gc(f, r);
      default:
        return f.toLowerCase().startsWith("var(") ? f : /^[a-z-]+$/i.test(f) ? f.toLowerCase() : f;
    }
  }
}
function em(n) {
  return n === "inline" || n === "inline-block" || n === "contents" ? "block" : n === "inline-flex" ? "flex" : n === "inline-grid" ? "grid" : n;
}
const Qr = (n) => n && n.rgba ? { value: Qb(n.rgba), token: n.token ?? null } : null, ov = { 9.28: 11, 9.92: 12, 10.4: 12, 10.88: 13, 11: 13, 11.2: 13, 11.52: 13, 12: 15, 12.5: 15, 13: 16, 14: 17, 16: 19 };
function cv(n, a) {
  const i = a?.(n);
  if (Number.isFinite(i)) return i;
  const r = Math.round(n * 100) / 100;
  return ov[r] ?? Math.round(n * 1.2);
}
function oi(n, a) {
  const i = n["line-height"], r = n["font-size"];
  return i.normal ? cv(r, a) : i.factor !== void 0 ? i.factor * r : i.px;
}
const uv = (n) => ge(n, ",").map((a) => a.trim().replace(/^["']|["']$/g, "")).join(", ");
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
const dv = "perch-native-description/1", Ve = Symbol("display"), Xr = {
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
}, fv = ["w", "h", "min_w", "min_h", "max_w", "max_h", "top", "right", "bottom", "left", "pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "gap_x", "gap_y", "border_t", "border_r", "border_b", "border_l", "rounded_tl", "rounded_tr", "rounded_br", "rounded_bl"];
for (const n of fv) Xr[n] = /^(w|h|min_|max_|top|right|bottom|left)/.test(n) ? "auto" : 0;
Xr.rounded = 0;
const mv = /* @__PURE__ */ new Set([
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
]), pv = /(-apple-system|blinkmacsystemfont|system-ui|segoe ui|sans-serif|times)/i, hv = /(ui-monospace|sfmono|sf mono|menlo|monospace)/i, gv = /^\s*["']?(ui-monospace|sfmono-regular|sf mono)["']?\s*(,|$)/i, bv = (n) => gv.test(n ?? "") ? ".AppleSystemUIFontMonospaced" : hv.test(n) ? "Menlo" : /^\s*system-ui\s*$/i.test(n ?? "") ? ".AppleSystemUIFont" : pv.test(n) ? ".SystemUIFont" : uv(n).split(",")[0].trim(), yp = {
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
  drop: ["onDrop"]
}, nm = Object.keys(yp), am = Object.fromEntries(Object.entries(yp).flatMap(([n, a], i) => a.map((r) => [r, 1 << i]))), lm = { pointerdown: "mouse_down", mousedown: "mouse_down", click: "click", keydown: "key_down", pointerup: "mouse_up", mouseup: "mouse_up" }, vi = (n) => {
  const a = n.props["data-testid"];
  if (a) return `${n.tagName}[data-testid="${a}"]`;
  if (n.props.id) return `${n.tagName}#${n.props.id}`;
  const i = n.classList.find((s) => !s.includes(":") && !s.includes("[")) ?? n.classList[0];
  if (i) return `${n.tagName}.${i}`;
  const r = n.parentElement;
  return r && r.tagName !== "body" ? `${vi(r)} > ${n.tagName}` : n.tagName;
};
class vv {
  constructor() {
    this.map = /* @__PURE__ */ new Map();
  }
  add(a, i, r, s, c, f = "") {
    const d = `${a}|${i}|${r}|${s}`, p = this.map.get(d);
    if (p) {
      !p.elements.includes(c) && p.elements.length < 4 && p.elements.push(c), p.count++;
      return;
    }
    this.map.set(d, { kind: a, property: i, value: String(r), class: s ?? null, elements: [c], count: 1, ...f ? { note: f } : {} });
  }
  list() {
    return [...this.map.values()].sort((a, i) => a.kind < i.kind ? -1 : a.kind > i.kind ? 1 : a.property < i.property ? -1 : a.property > i.property ? 1 : 0);
  }
}
const qn = (n) => {
  if (n != null) {
    if (typeof n == "string") return n === "auto" || n === "none" || n === "normal" ? "auto" : void 0;
    if ("px" in n) return Math.round(Math.min(Math.max(n.px, -9999), 9999) * 100) / 100;
    if ("pct" in n) return `${Math.round(n.pct * 1e3) / 1e3}%`;
  }
}, Io = /^(text|search|url|email|tel|password|number)$/, yv = 162.13 / 12.8;
function xv(n, a) {
  const i = typeof n == "object" && /^min\((.*)\)$/.exec(String(n?.expr ?? "").trim());
  if (!i) return;
  const r = ge(i[1], ",").map((s) => fa(s.trim(), { fontSize: a })).filter((s) => s && !s.pct && !s.num).map((s) => s.px);
  return r.length ? Math.min(...r) : void 0;
}
function wv(n, a) {
  if (typeof n != "object" || !n?.expr) return !1;
  const i = fa(n.expr, { fontSize: a["font-size"] }), r = (a["margin-left"]?.px ?? NaN) + (a["margin-right"]?.px ?? NaN);
  return !!i && !i.num && i.pct === 100 && Math.abs(i.px + r) < 0.01;
}
function xp(n) {
  const a = n.transform;
  if (a && a !== "none") {
    const r = /^\s*translate(X|Y)?\(([^]*)\)\s*$/.exec(a), s = r && ge(r[2], ",").map((c) => c.trim());
    return !s || s.length > (r[1] ? 1 : 2) ? null : r[1] === "X" ? [s[0], "0"] : r[1] === "Y" ? ["0", s[0]] : [s[0], s[1] ?? "0"];
  }
  const i = n.translate;
  if (i && i !== "none") {
    const r = ge(String(i).trim(), " ").filter(Boolean);
    return r.length > 3 || r[2] !== void 0 && fa(r[2], {})?.px ? null : [r[0], r[1] ?? "0"];
  }
  return [];
}
function im(n, a, i, r = !1) {
  const s = n.values, c = xp(s);
  if (c?.length === 0) return;
  const f = s.transform && s.transform !== "none" ? "transform" : "translate", d = { fontSize: s["font-size"] }, p = (g, v) => {
    const k = fa(g, d);
    if (!(!k || k.unitless && k.num))
      return k.pct ? typeof v == "number" ? k.px + k.pct / 100 * v : void 0 : k.px;
  }, b = c ? p(c[0], a.w) : void 0, y = c ? p(c[1], a.h) : void 0;
  if (b === void 0 || y === void 0) {
    const g = !r && c ? c.map((v) => fa(v, d)) : null;
    if (g?.every((v) => v && !(v.unitless && v.num))) {
      a[wp] = g.map((v) => [v.px, v.pct ?? 0]);
      return;
    }
    i("unsupported", f, s[f], n.sources[f]);
    return;
  }
  if (r) {
    b && (a.left = b), y && (a.top = y);
    return;
  }
  b && (a.ml = (a.ml ?? 0) + b), y && (a.mt = (a.mt ?? 0) + y);
}
const wp = Symbol("perch.shift");
function _v(n, a, i) {
  const r = n.ownerDocument, s = r?.measure?.(n) ?? null;
  if (s) {
    const [[f, d], [p, b]] = i, y = f + d / 100 * s.width, g = p + b / 100 * s.height;
    y && (a.ml = (typeof a.ml == "number" ? a.ml : 0) + y), g && (a.mt = (typeof a.mt == "number" ? a.mt : 0) + g);
  }
  const c = s ? `${s.width}x${s.height}` : "";
  c === n.shiftSeen ? n.shiftTries = 0 : (n.shiftTries ?? 0) < rp && r?.retries && (n.shiftSeen = c, n.shiftTries = (n.shiftTries ?? 0) + 1, r.retries.push(() => r.afterCommit?.()));
}
function Zr(n, a, i = null) {
  const r = n.values, s = {}, c = (Y) => n.sources[Y], f = (Y) => n.sources[Y] !== void 0, d = r.display;
  d === "none" ? s.display = "hidden" : d === "flex" || d === "inline-flex" ? s.display = "flex" : (d === "grid" || d === "inline-grid") && (s.display = "flex", s.flex_direction = "col", a("approximated", "display", d, c("display"), "one-column flex column"), r["grid-template-columns"] && r["grid-template-columns"] !== "none" && a("unsupported", "grid-template-columns", r["grid-template-columns"], c("grid-template-columns"))), n.element.hidden && (s.display = "hidden");
  const p = s.display === "flex";
  if (p && s.flex_direction !== "col") {
    const Y = { row: "row", column: "col", "row-reverse": "row_reverse", "column-reverse": "col_reverse" }[r["flex-direction"]] ?? "row";
    s.flex_direction = Y;
  }
  if (p) {
    (r["flex-wrap"] === "wrap" || r["flex-wrap"] === "wrap-reverse") && (s.flex_wrap = "wrap");
    const Y = d === "grid" || d === "inline-grid", Z = { "flex-start": "start", start: "start", "self-start": "start", "flex-end": "end", end: "end", "self-end": "end", center: "center", baseline: "baseline", "first baseline": "baseline" }[r["align-items"]];
    Z && (s.items = Z);
    let I = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", "space-between": "between", "space-around": "around", "space-evenly": "evenly" }[r["justify-content"]];
    if (Y) {
      const x = { center: "center", end: "end", "flex-end": "end", start: "start", "flex-start": "start" }[r["justify-items"]];
      x && (s.items = x), r["align-items"] === "center" && (I = "center");
    }
    I && (s.justify = I);
    const w = qn(r["row-gap"]), h = qn(r["column-gap"]);
    typeof w == "number" && w && (s.gap_y = w), typeof h == "number" && h && !Y && (s.gap_x = h);
  }
  r["flex-grow"] && (s.flex_grow = r["flex-grow"]), r["flex-shrink"] !== 1 && (s.flex_shrink = r["flex-shrink"]);
  const b = qn(r["flex-basis"]);
  b !== void 0 && b !== "auto" && (s.flex_basis = b);
  const y = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", baseline: "baseline", stretch: "stretch" }[r["align-self"]];
  y && (s.self = y);
  for (const [Y, Z] of [["w", "width"], ["h", "height"], ["min_w", "min-width"], ["min_h", "min-height"], ["max_w", "max-width"], ["max_h", "max-height"]]) {
    const I = r[Z], w = qn(I);
    if (w === void 0 && Z === "width" && wv(I, r)) {
      s.self = "stretch", a("approximated", Z, I.expr, c(Z), "stretched across its parent, inside its margins");
      continue;
    }
    const h = w === void 0 && /^max-/.test(Z) ? xv(I, r["font-size"]) : void 0;
    if (h !== void 0) {
      s[Y] = h, a("approximated", Z, I.expr, c(Z), "the fixed bound of min()");
      continue;
    }
    if (w === void 0) {
      typeof I == "object" && I.expr ? a("unsupported", Z, I.expr, c(Z), "no calc() in the engine") : typeof I == "string" && !["auto", "none"].includes(I) && a("unsupported", Z, I, c(Z));
      continue;
    }
    w !== "auto" && (s[Y] = w);
  }
  typeof s.h == "number" && typeof s.max_h == "number" && s.h > s.max_h && (s.h = s.max_h);
  const g = ["top", "right", "bottom", "left"];
  for (const Y of g) {
    const Z = Y[0];
    for (const [I, w] of [["p", "padding"], ["m", "margin"]]) {
      const h = r[`${w}-${Y}`], x = qn(h);
      if (x === void 0) {
        h?.expr && a("unsupported", `${w}-${Y}`, h.expr, c(`${w}-${Y}`), "no calc() in the engine");
        continue;
      }
      x !== 0 && (s[`${I}${Z}`] = x);
    }
  }
  const v = r.position;
  if (v === "absolute" || v === "fixed") {
    s.position = "absolute", v === "fixed" && a("approximated", "position", "fixed", c("position"), "absolute in the overlay layer");
    for (const Y of g) {
      const Z = qn(r[Y]);
      Z !== void 0 && Z !== "auto" && (s[Y] = Z);
    }
    if (v === "fixed" && i && s.w === void 0 && s.right === void 0 && typeof s.left == "number") {
      const Y = i.width - s.left - (typeof s.ml == "number" ? s.ml : 0) - (typeof s.mr == "number" ? s.mr : 0);
      s.max_w = typeof s.max_w == "number" ? Math.min(s.max_w, Y) : Y;
    }
    im(n, s, a);
  } else v === "sticky" ? a("unsupported", "position", "sticky", c("position")) : xp(r)?.length !== 0 && (s.position = "relative", im(n, s, a, !0));
  r["z-index"] !== "auto" && f("z-index") && a("unsupported", "z-index", r["z-index"], c("z-index"), "paint order is tree order");
  for (const [Y, Z] of [["overflow_x", "overflow-x"], ["overflow_y", "overflow-y"]]) {
    const I = r[Z];
    I === "hidden" || I === "clip" ? s[Y] = "hidden" : (I === "auto" || I === "scroll") && (s[Y] = "scroll");
  }
  const k = (Y) => Y === "hidden" || Y === "auto" || Y === "scroll";
  k(r["overflow-x"]) && !s.overflow_y && (s.overflow_y = "hidden"), k(r["overflow-y"]) && !s.overflow_x && (s.overflow_x = "hidden"), (r.visibility === "hidden" || r.visibility === "collapse") && (s.visibility = "invisible");
  const T = r["background-color"];
  T?.unreadable ? a("unsupported", "background-color", T.unreadable, c("background-color")) : T?.rgba && T.rgba[3] > 0 && (s.bg = Qr(T)), r["background-image"] && r["background-image"] !== "none" && a("unsupported", "background-image", r["background-image"], c("background-image"));
  const z = g.map((Y) => qn(r[`border-${Y}-width`]) || 0), M = [];
  g.forEach((Y, Z) => {
    if (!z[Z]) return;
    s[`border_${Y[0]}`] = z[Z];
    const I = r[`border-${Y}-style`];
    I !== "solid" && a("approximated", `border-${Y}-style`, I, c(`border-${Y}-style`), "drawn solid");
    const w = Qr(r[`border-${Y}-color`]);
    w && M.push(w);
  }), M.length && (s.border_color = M[0], M.some((Y) => Y.value !== M[0].value) && a("approximated", "border-color", M.map((Y) => Y.value).join(" "), c("border-top-color"), "one border colour"));
  const G = (Y) => {
    const Z = qn(r[`border-${Y}-radius`]) || 0;
    if (typeof Z != "string") return Z;
    const I = parseFloat(Z) / 100, w = [s.w, s.h].filter((h) => typeof h == "number");
    return Z === "auto" || !(I > 0) ? 0 : w.length ? Math.round(Math.min(I, 0.5) * Math.min(...w) * 100) / 100 : 9999;
  }, E = ["top-left", "top-right", "bottom-right", "bottom-left"].map(G);
  E.every((Y) => Y === E[0]) ? E[0] && (s.rounded = E[0]) : ["tl", "tr", "br", "bl"].forEach((Y, Z) => {
    E[Z] && (s[`rounded_${Y}`] = E[Z]);
  }), r.opacity !== 1 && (s.opacity = Math.round(r.opacity * 1e3) / 1e3);
  const K = r["box-shadow"];
  if (K && K !== "none" && ge(K, ",").some((Y) => !/^0(px)?\s+0(px)?\s+(0(px)?\s+)?(0(px)?\s+)?(#0000|transparent|rgba?\(0,\s*0,\s*0,\s*0\))/.test(Y.trim())) && (s.shadow = "lg", a("approximated", "box-shadow", K, c("box-shadow"), "the engine's large shadow preset")), r.cursor && r.cursor !== "auto" && !n.inherited.has("cursor")) {
    const Y = { pointer: "pointer", default: "default", text: "text", move: "move", "not-allowed": "not_allowed", grab: "move", grabbing: "move" }[r.cursor];
    Y ? s.cursor = Y : a("unsupported", "cursor", r.cursor, c("cursor"));
  }
  return r["text-overflow"] === "ellipsis" && (s.text_ellipsis = !0), r["text-decoration-line"] === "underline" ? s.underline = !0 : r["text-decoration-line"] && r["text-decoration-line"] !== "none" && a("unsupported", "text-decoration-line", r["text-decoration-line"], c("text-decoration-line")), s;
}
const kv = { "tabular-nums": "tnum", "proportional-nums": "pnum", "lining-nums": "lnum", "oldstyle-nums": "onum", "slashed-zero": "zero", "diagonal-fractions": "frac", "stacked-fractions": "afrc", ordinal: "ordn" };
function _p(n) {
  if (!n || n === "normal") return "";
  const a = String(n).trim().split(/\s+/).map((i) => kv[i]);
  return a.every(Boolean) ? a.join(",") : null;
}
function Jr(n, a) {
  const i = n.values, r = i["line-height"];
  return {
    text_color: Qr(i.color),
    text_size: Math.round(i["font-size"] * 1e3) / 1e3,
    font_features: _p(i["font-variant-numeric"]) ?? "",
    font_weight: i["font-weight"],
    line_height: r.factor !== void 0 ? { factor: r.factor } : { px: Math.round(oi(i, a) * 1e3) / 1e3 },
    font_family: bv(i["font-family"]),
    italic: i["font-style"] === "italic" || i["font-style"] === "oblique",
    whitespace: i["white-space"] === "nowrap" || i["white-space"] === "pre" ? "nowrap" : "normal",
    text_align: { center: "center", right: "right", end: "right" }[i["text-align"]] ?? "left"
  };
}
const rm = (n, a) => n.factor !== void 0 ? n.factor * a : n.px, Lc = (n, a) => JSON.stringify(n) === JSON.stringify(a);
function $r(n, a, i) {
  const r = {}, s = (d, p) => p.some((b) => !n.inherited.has(b));
  for (const [d, p] of [["text_color", ["color"]], ["text_size", ["font-size"]], ["font_weight", ["font-weight"]], ["font_family", ["font-family"]], ["italic", ["font-style"]], ["whitespace", ["white-space"]], ["text_align", ["text-align"]], ["font_features", ["font-variant-numeric"]]])
    (s(d, p) || !Lc(a[d], i[d])) && (r[d] = a[d]);
  const c = rm(a.line_height, a.text_size), f = i.line_height ? rm(i.line_height, a.text_size) : NaN;
  return (s("line_height", ["line-height"]) || !(Math.abs(c - f) <= 1e-3)) && (r.line_height = a.line_height), r;
}
const Sv = (n, a) => ({ ...n, ...a });
function Wr(n, a) {
  const i = {};
  for (const [r, s] of Object.entries(n))
    s && typeof s == "object" && "value" in s ? (i[r] = s.value, s.token && (a[r] = s.token)) : r === "line_height" ? i[r] = s.factor !== void 0 ? Math.round(s.factor * 1e3) / 1e3 : `${s.px}px` : r === "italic" ? s && (i.italic = !0) : i[r] = s;
  return i.italic === !1 && delete i.italic, i;
}
function kp(n, a) {
  const i = {};
  for (const r of /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)])) {
    const s = n[r], c = a[r];
    Lc(s, c) || (i[r] = c === void 0 ? r in Xr ? Xr[r] : null : c);
  }
  return i;
}
function sm(n, a) {
  const i = n.values;
  for (const [r, s] of Object.entries(n.sources)) {
    if (r.startsWith("--") || mv.has(r) || s.startsWith("ua:")) continue;
    const c = i[r];
    switch (r) {
      case "letter-spacing":
        c !== "normal" && c?.px !== 0 && a("approximated", r, c?.px !== void 0 ? `${Math.round(c.px * 1e3) / 1e3}px` : c, s, c?.px < 0 ? "the run's box is as wide as with the spacing (the glyphs reach past it; where the element clips, the run is drawn smaller to fit)" : "the run is as wide as with the spacing (room after it), the letters are not spread");
        break;
      case "font-variant-numeric":
        c !== "normal" && _p(c) === null && a("unsupported", r, c, s);
        break;
      case "text-transform":
        c !== "none" && a("approximated", r, c, s, "applied to the text in JS");
        break;
      case "transition-property":
      case "transition-duration": {
        const f = i["transition-duration"];
        r === "transition-property" && f && ge(f, ",").some((d) => parseFloat(d) > 0) && i["transition-property"] !== "none" && a("unsupported", "transition", `${i["transition-property"]} ${f}`, s, "changes are instant (the engine animates only opacity and size)");
        break;
      }
      case "-webkit-line-clamp":
        c !== "none" && a("unsupported", r, c, s, "no line clamp in the engine");
        break;
      case "-webkit-box-orient":
      case "overflow-wrap":
        r === "overflow-wrap" && c !== "normal" && a("approximated", r, c, s, "lines broken by the translator where the box's width is known (`break_anywhere`)");
        break;
      case "outline-style":
      case "outline-width":
      case "outline-color":
        i["outline-style"] !== "none" && r === "outline-style" && a("unsupported", "outline", `${qn(i["outline-width"])}px ${i["outline-style"]} ${Qr(i["outline-color"])?.value ?? ""}`.trim(), s, "no outline in the engine (no focus ring)");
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
        c && c !== "none" && c !== "auto" && c !== "normal" && c !== "initial" && a("unsupported", r, c, s);
        break;
    }
  }
}
function Ev(n, a, i, r) {
  const s = r.cascade.sheet.depends(n), c = n.ownerDocument?.activeElement, f = !!c && c !== n.ownerDocument.body;
  if (s.has || s.focusWithin && f || !r.cascade.pass) {
    const v = cm(n, a, i, r), k = om(n);
    return v.meta = k.meta, k.events.length && (v.extra.events = k.events), v;
  }
  const d = r.cascade.parts ??= /* @__PURE__ */ new Map(), p = `${r.cascade.partKey(n)}|${a ? ci(a.values) : ""}|${i ? ci(i) : ""}`;
  let b = d.get(p);
  b || (d.size > 2e4 && d.clear(), b = cm(n, a, i, r), b.computed = { ...b.computed, element: { hidden: !!n.hidden } }, d.set(p, b));
  const y = { ...b.extra };
  y.group && (y.group = Fr(n)), y.group_hover && (y.group_hover = y.group_hover.map((v, k) => {
    let T = n;
    for (let z = 0; z < b.groupsUp[k]; z++) T = T.parentNode;
    return { ...v, group: Fr(T) };
  }));
  const g = om(n);
  return g.events.length && (y.events = g.events), {
    ...b,
    extra: y,
    meta: g.meta,
    reports: b.reports.length ? b.reports.map(([v, k, T, z, , M]) => [v, k, T, z, vi(n), M]) : b.reports
  };
}
function om(n) {
  const a = n.props, i = {};
  let r = 0;
  for (const c in a) {
    const f = a[c];
    if (typeof f == "function") {
      r |= am[c] ?? 0;
      continue;
    }
    if (Np.has(c) || f === void 0 || f === null || typeof f == "object") continue;
    const d = c.startsWith("aria-") || c.startsWith("data-");
    if (f === !1 && !d) continue;
    const p = c === "htmlFor" ? "for" : c === "tabIndex" ? "tabindex" : c;
    i[p] = typeof f == "boolean" ? d ? String(f) : "" : String(f);
  }
  const s = [];
  if (r) for (let c = 0; c < nm.length; c++) r & 1 << c && s.push(nm[c]);
  return !(r & am.onClick) && (fc(n) || n.tagName === "summary" && n.parentElement?.tagName === "details") && s.push("click"), { meta: { tag: n.tagName, get classes() {
    return n.classList;
  }, attrs: i }, events: s };
}
function cm(n, a, i, r) {
  const s = vi(n), c = {}, f = r.cascade.compute(n, a, /* @__PURE__ */ new Set(), null, c), d = r.cascade.matching(n, "*").filter((E) => E.states.subject.size), p = [];
  for (const [E, K] of Nv)
    d.some((Y) => K.some((Z) => Y.states.subject.has(Z))) && p.push([E, r.cascade.compute(n, a, new Set(K), null, c)]);
  const b = `${ci(f.shared)}|${ci(i)}|${+!!f.element.hidden}|${p.map(([E, K]) => `${E}${ci(K.shared)}`).join(",")}`;
  let y = (r.cascade.styled ??= /* @__PURE__ */ new Map()).get(b);
  y || r.cascade.styled.set(b, y = Tv(f, p, i, r));
  const { style: g, tokens: v, shift: k, childText: T } = y, z = y.reports.map(([E, K, Y, Z, I]) => [E, K, Y, Z, s, I]), M = { ...y.extra }, G = [];
  if (r.cascade.sheet.tracks(n, "hover") && (M.group = Fr(n), M.track_hover = !0), r.cascade.sheet.readsAncestor(n, "hover"))
    for (let E = n.parentNode, K = 1; E?.state; E = E.parentNode, K++) {
      if (!r.cascade.sheet.tracks(E, "hover")) continue;
      const Y = E.state.hover;
      E.state.hover = !0;
      let Z;
      const I = r.cascade.pass;
      r.cascade.pass = null;
      try {
        Z = r.cascade.compute(n, a);
      } finally {
        E.state.hover = Y, r.cascade.pass = I;
      }
      const w = {}, h = Wr({ ...Zr(Z, () => {
      }), ...$r(Z, Jr(Z, r.measure), i) }, w), x = kp(g, h);
      if (!Object.keys(x).length) continue;
      const N = Object.fromEntries(Object.entries(w).filter(([S]) => S in x));
      (M.group_hover ??= []).push({ group: Fr(E), style: x, ...Object.keys(N).length ? { tokens: N } : {} }), G.push(K);
    }
  if (/tabular/.test(String(f.values["font-variant-numeric"] ?? "")) && (M.tabular = !0), /^(anywhere|break-word)$/.test(String(f.values["overflow-wrap"] ?? "")) && (M.break_anywhere = !0), y.scrolls) {
    const E = Number.parseFloat(f.customs?.["--scrollbar-size"] ?? "");
    E > 0 && (M.scrollbar = E);
  }
  return f.values["pointer-events"] !== "none" && a?.values["pointer-events"] === "none" && (M.blocks_pointer = !0), f.values["pointer-events"] === "none" && (M.pointer_none = !0), { computed: f, style: g, tokens: v, extra: M, reports: z, childText: T, shift: k, groupsUp: G };
}
const Nv = [["hover", ["hover"]], ["focus", ["focus", "focus-visible"]], ["active", ["active", "hover"]]], um = /* @__PURE__ */ new WeakMap();
let zv = 0;
function ci(n) {
  let a = um.get(n);
  return a === void 0 && um.set(n, a = ++zv), a;
}
function Tv(n, a, i, r) {
  const s = [], c = (k, T, z, M, G) => s.push([k, T, z, M ?? "(user agent)", G]), f = {}, d = Zr(n, c, r.viewport);
  sm(n, c);
  const p = Jr(n, r.measure), b = $r(n, p, i), y = Wr({ ...d, ...b }, f), g = {}, v = {};
  for (const [k, T] of a) {
    const z = {}, M = Wr({ ...Zr(T, () => {
    }), ...$r(T, Jr(T, r.measure), i) }, z);
    k === "focus" && sm(T, c), v[k] = M;
    const G = kp(k === "active" && v.hover ? v.hover : y, M);
    if (Object.keys(G).length) {
      g[k] = G;
      const E = Object.fromEntries(Object.entries(z).filter(([K]) => K in G));
      Object.keys(E).length && (g[`${k}_tokens`] = E);
    }
  }
  return { style: y, tokens: f, shift: d[wp], childText: Sv(i, b), extra: g, scrolls: d.overflow_y === "scroll", reports: s };
}
function Cv(n, a, i, r) {
  const s = { before: null, after: null };
  for (const c of ["before", "after"]) {
    if (!r.cascade.matching(n, /* @__PURE__ */ new Set(), c).length) continue;
    const f = r.cascade.compute(n, a, /* @__PURE__ */ new Set(), c), d = String(f.values.content ?? "none").trim();
    if (d === "none" || d === "normal") continue;
    const p = /^(["'])(.*)\1$/.exec(d)?.[2] ?? "", b = (T, z, M, G, E) => r.add(T, z, M, G ?? "(user agent)", `${vi(n)}::${c}`, E), y = {}, g = Zr(f, b, r.viewport), k = { kind: "div", style: Wr({ ...g, ...$r(f, Jr(f, r.measure), i) }, y), tokens: y, children: p ? [{ kind: "text", text: p }] : [] };
    Object.defineProperty(k, Ve, { value: f.values.display }), s[c] = k;
  }
  return s;
}
function Mv(n, a, i) {
  if (!i.cascade.matching(n, /* @__PURE__ */ new Set(), "before").length) return null;
  const r = i.cascade.compute(n, a, /* @__PURE__ */ new Set(), "before").values;
  if (["none", "normal", void 0].includes(String(r.content).trim())) return null;
  const s = (M) => r[M]?.px ?? 0, c = /^rotate\((-?[\d.]+)deg\)$/.exec(String(r.transform ?? "").trim()), f = s("width"), d = s("border-right-width");
  if (!c || !f || !d || d !== s("border-bottom-width") || s("border-top-width") || s("border-left-width")) return null;
  const p = f / 2, b = p - d / 2, y = Number(c[1]) * Math.PI / 180, g = [[b, -b], [b, b], [-b, b]].map(([M, G]) => [M * Math.cos(y) - G * Math.sin(y), M * Math.sin(y) + G * Math.cos(y)]), v = p * Math.SQRT2 + d, k = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-v} ${-v} ${2 * v} ${2 * v}" fill="none" stroke="currentColor" stroke-width="${d}" stroke-linejoin="miter"><polyline points="${g.map(([M, G]) => `${+M.toFixed(3)},${+G.toFixed(3)}`).join(" ")}"/></svg>`, T = v - p, z = { kind: "svg", markup: k, tokens: {}, meta: { tag: "::before", classes: [], attrs: {} }, style: { w: 2 * v, h: 2 * v, ml: -T, mr: -T, flex_shrink: 0 } };
  return Object.defineProperty(z, Ve, { value: "block" }), z;
}
const Fr = (n) => `~g${n.id}`, Av = ["pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "border_t", "border_r", "border_b", "border_l", "bg"];
function jv(n) {
  return n.kind === "div" && n[Ve] === "inline" && !n.events?.length && !n.meta?.attrs?.["data-testid"] && !Av.some((a) => n.style?.[a]) && n.children?.every((a) => a.kind === "text");
}
function Sr(n, a) {
  const i = n[a], r = { ...i, style: { ...i.style } };
  return Object.defineProperty(r, Ve, { value: i[Ve] }), n[a] = r, r;
}
function Ov(n) {
  const a = [];
  for (let i = n.parentElement; i?.parentElement; i = i.parentElement) {
    const r = i.parentElement.children;
    a.push(`${+(r[0] === i)}${+(r[r.length - 1] === i)}`);
  }
  return a.join("");
}
function Sp(n, a, i, r, s = 0, c = !0, f = !0, d = 0) {
  const p = r.cascade.sheet.depends(n), b = p.pos ? `${+c}${+f}${p.nth ? `:${d}` : ""}` : "", y = p.ancPos ? Ov(n) : "";
  let g = r.cache.get(n);
  const v = g && g.version === n.version && g.parentValues === a?.values && g.inheritedText === i && g.pos === b && g.ancPos === y && (!p.anc || s <= g.at);
  if (v && g.node && g.stamp === n.stamp && !g.volatile && (!g.subAnc || s <= g.subAt)) {
    for (const M of g.log) r.add(...M);
    return g.node;
  }
  if (!v) {
    const M = Ev(n, a, i, r);
    g && Lc(g.part.childText, M.childText) && (M.childText = g.part.childText), g = { version: n.version, parentValues: a?.values, inheritedText: i, pos: b, ancPos: y, at: r.now, part: M }, r.cache.set(n, g);
  }
  const k = r.log.length, T = { volatile: !!g.part.shift || p.ancPos, subAnc: p.anc }, z = Rv(n, g, r, Math.max(s, n.attrStamp), T);
  return Object.assign(g, { node: z, stamp: n.stamp, subAt: r.now, log: r.log.slice(k), volatile: T.volatile, subAnc: T.subAnc }), z;
}
function Rv(n, a, i, r, s) {
  const { computed: c, tokens: f, extra: d, reports: p, childText: b } = a.part;
  for (const S of p) i.add(...S);
  const y = (S, A, B, W, F) => i.add(S, A, B, W, vi(n), F), g = { ...a.part.style };
  a.part.shift && _v(n, g, a.part.shift);
  const v = { kind: "div", id: n.id, style: g, tokens: f, meta: a.part.meta, ...d };
  Object.defineProperty(v, Ve, { value: c.values.display }), n.measured && n.ownerDocument?.measureKey && (v.measure = n.ownerDocument.measureKey(n));
  const k = n.tagName;
  if (n.props["data-perch-engine"] != null)
    return v.kind = "engine", v.engine = String(n.props["data-perch-engine"]), v.key = String(n.props["data-perch-key"] ?? ""), v;
  if (k === "svg")
    return v.kind = n.props["data-perch-image"] ? "image" : "svg", v.markup = Uv(n), v;
  if (k === "input" || k === "textarea" || k === "select") {
    v.kind = "input", v.input_type = k === "input" ? String(n.props.type ?? "text") : k;
    for (const B of ["placeholder", "checked", "disabled"]) n.props[B] !== void 0 && (v[B] = n.props[B]);
    if (/^(checkbox|radio)$/.test(v.input_type) && (v.checked = n.checked), k !== "select" && (v.value = n.value), g.cursor === void 0 && !n.props.disabled && (k === "textarea" || Io.test(v.input_type)) && (g.cursor = "text"), n.state.focus && (k === "textarea" || Io.test(v.input_type)) && !n.props.disabled && !n.props.readOnly && (v.caret = !0), k === "input" && Io.test(v.input_type) && (v.field_w = yv * c.values["font-size"]), k === "textarea" && g.h === void 0) {
      const B = c.values, W = (R) => R && typeof R == "object" && "px" in R ? R.px : 0, F = (R) => B[`border-${R}-style`] === "none" ? 0 : W(B[`border-${R}-width`]), C = Number(n.props.rows) > 0 ? Math.floor(Number(n.props.rows)) : 2;
      g.h = C * oi(B, i.measure) + W(B["padding-top"]) + W(B["padding-bottom"]) + F("top") + F("bottom");
    }
    const { before: S, after: A } = Cv(n, c, b, i);
    return S || A ? v.children = [S, A].filter(Boolean) : v.checked && /^(checkbox|radio)$/.test(v.input_type) && (v.children = [{ kind: "div", style: { w: 12, text_size: 10, font_weight: 700, text_align: "center", line_height: "12px" }, tokens: {}, children: [{ kind: "text", text: "✓" }] }]), v;
  }
  if (k === "img") {
    v.kind = "image", v.src = n.props.src ?? null;
    const S = String(c.values["object-fit"] ?? "");
    /^(cover|contain|none|scale-down)$/.test(S) && (v.object_fit = S);
    for (const [A, B] of [["width", "w"], ["height", "h"]]) {
      const W = Number(n.props[A]);
      g[B] === void 0 && n.props[A] != null && Number.isFinite(W) && (g[B] = W);
    }
    return v;
  }
  const T = c.values["text-transform"], z = [];
  let M = !1, G = !1;
  const E = n.childNodes.reduce((S, A) => S + (A instanceof se ? 1 : 0), 0);
  let K = 0;
  const Y = k === "details" && !n.open ? n.children.find((S) => S.tagName === "summary") ?? null : void 0;
  for (const S of n.childNodes) {
    if (Y !== void 0 && S !== Y) continue;
    if (S instanceof ls) {
      if (S.hidden || S.data === "") continue;
      M = !0;
      const F = z[z.length - 1];
      if (F?.kind === "text")
        F.source = (F.source ?? F.text) + S.data, F.text = fm(F.source, T), F.text === F.source && delete F.source;
      else {
        const C = fm(S.data, T);
        z.push(C === S.data ? { kind: "text", text: C } : { kind: "text", text: C, source: S.data });
      }
      continue;
    }
    if (!(S instanceof se)) continue;
    const A = Sp(S, c, b, i, r, K === 0, K === E - 1, K);
    K++;
    const B = i.cache.get(S);
    s.volatile ||= B.volatile, s.subAnc ||= B.subAnc;
    const W = A[Ve];
    W === "inline" || W === "inline-block" || W === "inline-flex" ? M = !0 : W !== "none" && (G = !0), z.push(A);
  }
  if (k === "summary" && c.values.display === "list-item" && !/\bnone\b/.test(String(c.values["list-style-type"] ?? c.values["list-style"] ?? ""))) {
    const S = c.values["font-size"], A = { kind: "div", style: { w: Math.round((pi * S * 2 / 3 + 1) / 2 * 100) / 100 + 9, flex_shrink: 0, text_size: S * 0.6 }, tokens: {}, children: [{ kind: "text", text: n.parentElement?.open ? "▼" : "▶" }] };
    Object.defineProperty(A, Ve, { value: "inline-block" }), z.unshift(A), M = !0;
  }
  if (k === "summary") {
    const S = Mv(n, c, i);
    S && z.unshift(S);
  }
  if (/(^|\s)inline-flex(\s|$)/.test(String(n.props?.className ?? "")) && g.w === void 0) {
    for (let S = 0; S < z.length; S++)
      if (z[S].style?.flex_grow && z[S].style.min_w === 0 && z[S].style.overflow_x === "hidden") {
        const A = Sr(z, S);
        delete A.style.flex_grow, delete A.style.flex_basis;
      }
  }
  const Z = g.whitespace === "nowrap" || g.flex_shrink === 0, I = (S) => jv(S) && !(Z && S.style?.text_color !== void 0);
  if (!g.display && M && z.some((S) => S.kind !== "text") && z.every((S) => S.kind === "text" || I(S))) {
    const S = z.map((A) => A.kind === "text" ? A.text : A.children.map((B) => B.text).join("")).join("");
    y("approximated", "display", "inline text elements in a line of text", "(inline formatting)", "their text joined to the line, in its font"), z.splice(0, z.length, { kind: "text", text: S });
  }
  const w = z.some((S) => S.kind !== "text");
  let h = z.length === 1 && z[0].kind !== "text" && /^inline-(block|flex)$/.test(z[0][Ve]) ? z[0] : null;
  if (!g.display && h) {
    h = Sr(z, 0);
    const S = i.cache.get(n.childNodes.find((B) => B.id === h.id))?.part.computed, A = S ? ui(c.values, i.measure) - dm(S.values, i.measure, h) : 0;
    g.display = "flex", g.flex_direction = "col", g.items = "start", A > 0 && (h.style.mt = Math.round(((h.style.mt ?? 0) + A) * 100) / 100), y("approximated", "display", `${c.values.display} holding one ${h[Ve]} box`, "(inline formatting)", "a column, the box lowered to the line's baseline");
  } else if (!g.display && z.length === 1 && (z[0].kind === "svg" || z[0].kind === "image") && z[0][Ve] === "inline" && typeof z[0].style.h == "number") {
    const S = Sr(z, 0), A = ui(c.values, i.measure), B = oi(c.values, i.measure) - A, W = (F) => Math.round(F * 100) / 100;
    g.display = "flex", g.flex_direction = "col", g.items = "start", A > S.style.h && (S.style.mt = W((S.style.mt ?? 0) + A - S.style.h)), B > 0 && (S.style.mb = W((S.style.mb ?? 0) + B)), y("approximated", "display", `${c.values.display} holding one inline image`, "(inline formatting)", "a column, the image on the line's baseline");
  } else if (!g.display && M && w) {
    if (g.display = "flex", g.flex_direction = G ? "col" : "row", !G) g.items = "baseline";
    else {
      const S = (A) => z[A] && (z[A].kind === "text" || !/^(block|flex|grid|table|list-item)$/.test(z[A][Ve] ?? "block"));
      for (let A = 0; A < z.length; A++) {
        if (z[A].kind === "text" || !/^inline-(block|flex)$/.test(z[A][Ve])) continue;
        const B = Sr(z, A);
        if (B.style.self ??= "start", S(A - 1) || S(A + 1)) continue;
        const W = i.cache.get(n.childNodes.find((C) => C.id === B.id))?.part.computed, F = W ? ui(c.values, i.measure) - dm(W.values, i.measure, B) : 0;
        F > 0 && (B.style.mt = Math.round(((B.style.mt ?? 0) + F) * 100) / 100);
      }
    }
    y("approximated", "display", `${c.values.display} with inline content`, "(inline formatting)", G ? "a column of its children" : "a row on the text baseline");
  }
  const x = c.values["letter-spacing"]?.px, N = c.values["overflow-x"] !== "visible";
  if (x)
    for (let S = 0; S < z.length; S++) {
      const A = z[S];
      if (A.kind !== "text") continue;
      const B = Math.round(x * [...A.text].length * 1e3) / 1e3;
      if (x > 0 || !N) {
        z[S] = { kind: "div", style: { pr: B }, tokens: {}, children: [A] };
        continue;
      }
      const W = c.values["font-size"], F = Math.max(0.8, 1 + x / (0.55 * W)), C = Math.round(oi(c.values, i.measure) * 1e3) / 1e3;
      z[S] = { kind: "div", style: { text_size: Math.round(W * F * 1e3) / 1e3, line_height: `${C}px` }, tokens: {}, children: [A] };
    }
  return k === "button" && !g.display && z.length > 0 && z.every((S) => S.kind === "text") && (g.h !== void 0 || g.min_h !== void 0) && (g.display = "flex", g.flex_direction = "col", g.justify = "center"), v.children = z, v;
}
function Dv(n, a) {
  if (!a) return null;
  let r = (a.self ? n : a.closest ? lp(n, a.closest) : a.find ? mi(n, a.find)[0] : null)?.getAttribute(a.attr) ?? null;
  return r && a.strip && r.startsWith(a.strip) && (r = r.slice(a.strip.length)), r;
}
function Bv(n, a, i) {
  const r = a.map((f) => [f, as(f.selector)]), s = /* @__PURE__ */ new Map(), c = (f) => {
    for (const d of f.children) {
      const p = i.get(d.id);
      if (p)
        for (const [b, y] of r) {
          const g = b.textRange ? "range_name" : "name";
          if (b.textRange && p[g] != null || !y.some((z) => oc(d, z))) continue;
          const v = Dv(d, b.key), k = v == null ? s.get(b.name) ?? 0 : 0;
          v == null && s.set(b.name, k + 1);
          const T = v != null ? `${b.name}:${v}` : k ? `${b.name}@${k}` : b.name;
          p[g] == null ? p[g] = T : (p.also ??= []).push(T);
        }
      c(d);
    }
  };
  c(n.documentElement);
}
const pi = 0.9521, Ep = 0.2256, ui = (n, a) => (oi(n, a) - (pi + Ep) * n["font-size"]) / 2 + pi * n["font-size"];
function dm(n, a, i) {
  const r = (p) => p && typeof p == "object" && "px" in p ? p.px : 0, s = n["border-top-style"] === "none" ? 0 : r(n["border-top-width"]), c = i?.children ?? [], f = c.length === 1 && (c[0].kind === "svg" || c[0].kind === "image") && typeof c[0].style.h == "number" ? c[0] : null, d = f ? Math.max(ui(n, a), (f.style.mt ?? 0) + f.style.h) : ui(n, a);
  return r(n["padding-top"]) + s + d;
}
const fm = (n, a) => a === "uppercase" ? n.toUpperCase() : a === "lowercase" ? n.toLowerCase() : a === "capitalize" ? n.replace(/\b\p{L}/gu, (i) => i.toUpperCase()) : n, Np = /* @__PURE__ */ new Set(["children", "style", "className", "key", "ref", "dangerouslySetInnerHTML"]), Hv = (n) => n === "className" ? "class" : /^(viewBox|preserveAspectRatio|gradientUnits|gradientTransform|patternUnits|xmlns)$/.test(n) ? n : n.replace(/[A-Z]/g, (a) => `-${a.toLowerCase()}`), mm = (n) => String(n).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
function Uv(n) {
  if (n.props["data-perch-markup"]) return String(n.props["data-perch-markup"]);
  const a = (i) => {
    const r = [];
    for (const [c, f] of Object.entries(i.props))
      Np.has(c) || typeof f == "function" || f === void 0 || f === null || f === !1 || typeof f == "object" || c.startsWith("data-") || c.startsWith("aria-") || c === "focusable" || c === "role" || c === "title" || r.push(`${Hv(c)}="${mm(f === !0 ? "" : f)}"`);
    i.tagName === "svg" && !i.props.xmlns && r.unshift('xmlns="http://www.w3.org/2000/svg"');
    const s = i.childNodes.map((c) => c instanceof ls ? mm(c.data) : a(c)).join("");
    return `<${i.tagName}${r.length ? ` ${r.join(" ")}` : ""}>${s}</${i.tagName}>`;
  };
  return a(n);
}
function qv(n) {
  const a = n.theme?.() ?? {}, i = {};
  for (const r of mp) a[r] && (i[r] = a[r]);
  return i;
}
const Lv = { font_features: "" }, pm = /* @__PURE__ */ new WeakMap();
function Gv(n, a, i, r) {
  const s = pm.get(n);
  if (s?.look === a) return s.cascade;
  const c = new sv(n, { theme: i, viewport: r });
  return pm.set(n, { look: a, cascade: c }), c;
}
function Yv(n, a, i, r = {}, s = null) {
  const c = qv(a), f = a.viewport?.() ?? { width: 1e3, height: 800 }, d = JSON.stringify([c, f]);
  (r.look !== d || r.sheet !== i) && Object.assign(r, { look: d, sheet: i, cache: /* @__PURE__ */ new WeakMap(), cascade: Gv(i, d, c, f), top: null });
  const { cascade: p, cache: b } = r, y = new vv(), g = [], k = { cascade: p, cache: b, viewport: f, findings: y, log: g, add: (...M) => {
    g.push(M), y.add(...M);
  }, now: Dr(), measure: a.lineHeight ? (M) => a.lineHeight(M) : null };
  r.top ??= p.compute(n.body, p.compute(n.documentElement, null));
  const T = n.body.children;
  p.pass = {};
  let z;
  try {
    z = T.map((M, G) => Sp(M, r.top, Lv, k, 0, G === 0, G === T.length - 1, G));
  } finally {
    p.pass = null;
  }
  if (s?.length) {
    const M = /* @__PURE__ */ new Map(), G = (E) => {
      E.id && (M.set(E.id, E), delete E.name, delete E.range_name, delete E.also);
      for (const K of E.children ?? []) G(K);
    };
    z.forEach(G), Bv(n, s, M);
  }
  return { schema: dv, root: z[0] ?? null, overlays: z.slice(1), document_events: zp(n), unsupported: k.findings.list() };
}
function zp(n) {
  const a = /* @__PURE__ */ new Set();
  for (const i of [n, n.defaultView])
    for (const { type: r } of i?.listeners ?? []) lm[r] && a.add(lm[r]);
  return [...a].sort();
}
const fl = { layers: ["properties", "theme", "base", "utilities"], properties: { "--tw-translate-x": { inherits: !1, initial: "0" }, "--tw-translate-y": { inherits: !1, initial: "0" }, "--tw-translate-z": { inherits: !1, initial: "0" }, "--tw-rotate-x": { inherits: !1, initial: null }, "--tw-rotate-y": { inherits: !1, initial: null }, "--tw-rotate-z": { inherits: !1, initial: null }, "--tw-skew-x": { inherits: !1, initial: null }, "--tw-skew-y": { inherits: !1, initial: null }, "--tw-space-y-reverse": { inherits: !1, initial: "0" }, "--tw-border-style": { inherits: !1, initial: "solid" }, "--tw-leading": { inherits: !1, initial: null }, "--tw-font-weight": { inherits: !1, initial: null }, "--tw-tracking": { inherits: !1, initial: null }, "--tw-ordinal": { inherits: !1, initial: null }, "--tw-slashed-zero": { inherits: !1, initial: null }, "--tw-numeric-figure": { inherits: !1, initial: null }, "--tw-numeric-spacing": { inherits: !1, initial: null }, "--tw-numeric-fraction": { inherits: !1, initial: null }, "--tw-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-shadow-color": { inherits: !1, initial: null }, "--tw-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-inset-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-inset-shadow-color": { inherits: !1, initial: null }, "--tw-inset-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-ring-color": { inherits: !1, initial: null }, "--tw-ring-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-inset-ring-color": { inherits: !1, initial: null }, "--tw-inset-ring-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-ring-inset": { inherits: !1, initial: null }, "--tw-ring-offset-width": { inherits: !1, initial: "0" }, "--tw-ring-offset-color": { inherits: !1, initial: "#fff" }, "--tw-ring-offset-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-outline-style": { inherits: !1, initial: "solid" }, "--tw-blur": { inherits: !1, initial: null }, "--tw-brightness": { inherits: !1, initial: null }, "--tw-contrast": { inherits: !1, initial: null }, "--tw-grayscale": { inherits: !1, initial: null }, "--tw-hue-rotate": { inherits: !1, initial: null }, "--tw-invert": { inherits: !1, initial: null }, "--tw-opacity": { inherits: !1, initial: null }, "--tw-saturate": { inherits: !1, initial: null }, "--tw-sepia": { inherits: !1, initial: null }, "--tw-drop-shadow": { inherits: !1, initial: null }, "--tw-drop-shadow-color": { inherits: !1, initial: null }, "--tw-drop-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-drop-shadow-size": { inherits: !1, initial: null }, "--tw-backdrop-blur": { inherits: !1, initial: null }, "--tw-backdrop-brightness": { inherits: !1, initial: null }, "--tw-backdrop-contrast": { inherits: !1, initial: null }, "--tw-backdrop-grayscale": { inherits: !1, initial: null }, "--tw-backdrop-hue-rotate": { inherits: !1, initial: null }, "--tw-backdrop-invert": { inherits: !1, initial: null }, "--tw-backdrop-opacity": { inherits: !1, initial: null }, "--tw-backdrop-saturate": { inherits: !1, initial: null }, "--tw-backdrop-sepia": { inherits: !1, initial: null }, "--tw-duration": { inherits: !1, initial: null }, "--tw-ease": { inherits: !1, initial: null }, "--tw-content": { inherits: !1, initial: '""' } }, rules: [[":root, :host", null, 2, [["--spacing", ".25rem"], ["--text-xs", ".75rem"], ["--text-xs--line-height", "calc(1 / .75)"], ["--text-sm", ".875rem"], ["--text-sm--line-height", "calc(1.25 / .875)"], ["--font-weight-normal", "400"], ["--font-weight-medium", "500"], ["--font-weight-semibold", "600"], ["--font-weight-bold", "700"], ["--tracking-normal", "0em"], ["--tracking-wide", ".025em"], ["--leading-tight", "1.25"], ["--leading-relaxed", "1.625"], ["--ease-out", "cubic-bezier(0, 0, .2, 1)"], ["--animate-pulse", "pulse 2s cubic-bezier(.4, 0, .6, 1) infinite"], ["--blur-xl", "24px"], ["--default-transition-duration", ".15s"], ["--default-transition-timing-function", "cubic-bezier(.4, 0, .2, 1)"], ["--animate-toast-in", "toast-in .2s cubic-bezier(.22, 1, .36, 1)"], ["--animate-host-pulse", "host-connecting-pulse 1.4s ease-in-out infinite"], ["--animate-drop-zone", "drop-zone-in .14s ease-out, drop-zone-pulse 1.2s ease-in-out .14s infinite"]]], ["::selection", null, 3, [["background", "var(--accent)"], ["color", "var(--panel-bg)"]]], [":where(input, textarea)::placeholder", null, 3, [["color", "var(--subtext-0)"], ["opacity", "1"]]], [":where(button, input, select, textarea)", null, 3, [["border", "0"]]], [':where(button, a[href], select, summary, [role="button"], [role="menuitem"]):focus-visible', null, 3, [["outline", "2px solid var(--accent)"], ["outline-offset", "-2px"]]], ["::-webkit-scrollbar", null, 3, [["width", "var(--scrollbar-size)"], ["height", "var(--scrollbar-size)"]]], ["::-webkit-scrollbar-track", null, 3, [["background", "none"]]], ["::-webkit-scrollbar-corner", null, 3, [["background", "none"]]], ["::-webkit-scrollbar-thumb", null, 3, [["background", "var(--text)"]]], ["::-webkit-scrollbar-thumb", null, 3, [["background", "color-mix(in srgb, var(--text) 20%, transparent)"]]], ["::-webkit-scrollbar-thumb", null, 3, [["border-radius", "var(--scrollbar-size)"]]], ["::-webkit-scrollbar-thumb:hover", null, 3, [["background", "var(--text)"]]], ["::-webkit-scrollbar-thumb:hover", null, 3, [["background", "color-mix(in srgb, var(--text) 40%, transparent)"]]], [".xterm .xterm-scrollable-element > .xterm-scrollbar > .xterm-slider", null, 3, [["border-radius", "var(--scrollbar-size)"]]], [".\\@container, .\\[container-type\\:inline-size\\]", null, 4, [["container-type", "inline-size"]]], [".pointer-events-auto", null, 4, [["pointer-events", "auto"]]], [".pointer-events-none", null, 4, [["pointer-events", "none"]]], [".collapse", null, 4, [["visibility", "collapse"]]], [".invisible", null, 4, [["visibility", "hidden"]]], [".visible", null, 4, [["visibility", "visible"]]], [".sr-only", null, 4, [["clip-path", "inset(50%)"], ["white-space", "nowrap"], ["border-width", "0"], ["width", "1px"], ["height", "1px"], ["margin", "-1px"], ["padding", "0"], ["position", "absolute"], ["overflow", "hidden"]]], [".absolute", null, 4, [["position", "absolute"]]], [".fixed", null, 4, [["position", "fixed"]]], [".relative", null, 4, [["position", "relative"]]], [".static", null, 4, [["position", "static"]]], [".sticky", null, 4, [["position", "sticky"]]], [".inset-0", null, 4, [["inset", "0"]]], [".inset-x-0", null, 4, [["inset-inline", "0"]]], [".inset-x-2", null, 4, [["inset-inline", "calc(var(--spacing) * 2)"]]], [".-top-1", null, 4, [["top", "calc(var(--spacing) * -1)"]]], [".-top-1\\.5", null, 4, [["top", "calc(var(--spacing) * -1.5)"]]], [".top-0", null, 4, [["top", "0"]]], [".top-1", null, 4, [["top", "var(--spacing)"]]], [".top-1\\.5", null, 4, [["top", "calc(var(--spacing) * 1.5)"]]], [".top-1\\/2", null, 4, [["top", "50%"]]], [".top-2", null, 4, [["top", "calc(var(--spacing) * 2)"]]], [".top-4", null, 4, [["top", "calc(var(--spacing) * 4)"]]], [".top-\\[0\\.1rem\\]", null, 4, [["top", ".1rem"]]], [".top-\\[7px\\]", null, 4, [["top", "7px"]]], [".top-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-top\\)\\)\\]", null, 4, [["top", "max(.75rem, env(safe-area-inset-top))"]]], [".top-full", null, 4, [["top", "100%"]]], [".top-px", null, 4, [["top", "1px"]]], [".-right-1", null, 4, [["right", "calc(var(--spacing) * -1)"]]], [".-right-1\\.5", null, 4, [["right", "calc(var(--spacing) * -1.5)"]]], [".right-0", null, 4, [["right", "0"]]], [".right-1", null, 4, [["right", "var(--spacing)"]]], [".right-3", null, 4, [["right", "calc(var(--spacing) * 3)"]]], [".right-4", null, 4, [["right", "calc(var(--spacing) * 4)"]]], [".right-\\[0\\.8rem\\]", null, 4, [["right", ".8rem"]]], [".right-\\[0\\.25rem\\]", null, 4, [["right", ".25rem"]]], [".right-\\[1\\.6rem\\]", null, 4, [["right", "1.6rem"]]], [".right-\\[3px\\]", null, 4, [["right", "3px"]]], [".right-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-right\\)\\)\\]", null, 4, [["right", "max(.75rem, env(safe-area-inset-right))"]]], [".right-full", null, 4, [["right", "100%"]]], [".-bottom-\\[4px\\]", null, 4, [["bottom", "-4px"]]], [".bottom-0", null, 4, [["bottom", "0"]]], [".bottom-2", null, 4, [["bottom", "calc(var(--spacing) * 2)"]]], [".bottom-3", null, 4, [["bottom", "calc(var(--spacing) * 3)"]]], [".bottom-\\[0\\.8rem\\]", null, 4, [["bottom", ".8rem"]]], [".bottom-full", null, 4, [["bottom", "100%"]]], [".-left-8", null, 4, [["left", "calc(var(--spacing) * -8)"]]], [".-left-\\[2px\\]", null, 4, [["left", "-2px"]]], [".-left-\\[3px\\]", null, 4, [["left", "-3px"]]], [".left-0", null, 4, [["left", "0"]]], [".left-2", null, 4, [["left", "calc(var(--spacing) * 2)"]]], [".left-\\[0\\.1rem\\]", null, 4, [["left", ".1rem"]]], [".left-\\[3px\\]", null, 4, [["left", "3px"]]], [".left-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["left", "max(.75rem, env(safe-area-inset-left))"]]], [".left-full", null, 4, [["left", "100%"]]], [".left-px", null, 4, [["left", "1px"]]], [".isolate", null, 4, [["isolation", "isolate"]]], [".z-4", null, 4, [["z-index", "4"]]], [".z-5", null, 4, [["z-index", "5"]]], [".z-10", null, 4, [["z-index", "10"]]], [".z-20", null, 4, [["z-index", "20"]]], [".z-30", null, 4, [["z-index", "30"]]], [".z-40", null, 4, [["z-index", "40"]]], [".z-50", null, 4, [["z-index", "50"]]], [".z-\\[2\\]", null, 4, [["z-index", "2"]]], [".z-\\[3\\]", null, 4, [["z-index", "3"]]], [".z-\\[5\\]", null, 4, [["z-index", "5"]]], [".z-\\[1000\\]", null, 4, [["z-index", "1000"]]], [".z-\\[2000\\]", null, 4, [["z-index", "2000"]]], [".z-\\[2100\\]", null, 4, [["z-index", "2100"]]], [".z-\\[2200\\]", null, 4, [["z-index", "2200"]]], [".z-\\[3000\\]", null, 4, [["z-index", "3000"]]], [".z-\\[3100\\]", null, 4, [["z-index", "3100"]]], [".z-\\[4000\\]", null, 4, [["z-index", "4000"]]], [".z-\\[9998\\]", null, 4, [["z-index", "9998"]]], [".z-\\[9999\\]", null, 4, [["z-index", "9999"]]], [".z-\\[10000\\]", null, 4, [["z-index", "10000"]]], [".z-\\[10001\\]", null, 4, [["z-index", "10001"]]], [".z-auto", null, 4, [["z-index", "auto"]]], [".order-last", null, 4, [["order", "9999"]]], [".col-\\[1\\/-1\\]", null, 4, [["grid-column", "1 / -1"]]], [".container", null, 4, [["width", "100%"]]], [".container", ["(min-width: 40rem)"], 4, [["max-width", "40rem"]]], [".container", ["(min-width: 48rem)"], 4, [["max-width", "48rem"]]], [".container", ["(min-width: 64rem)"], 4, [["max-width", "64rem"]]], [".container", ["(min-width: 80rem)"], 4, [["max-width", "80rem"]]], [".container", ["(min-width: 96rem)"], 4, [["max-width", "96rem"]]], [".m-0", null, 4, [["margin", "0"]]], [".m-2", null, 4, [["margin", "calc(var(--spacing) * 2)"]]], [".m-auto", null, 4, [["margin", "auto"]]], [".mx-0", null, 4, [["margin-inline", "0"]]], [".mx-0\\.5", null, 4, [["margin-inline", "calc(var(--spacing) * .5)"]]], [".mx-2", null, 4, [["margin-inline", "calc(var(--spacing) * 2)"]]], [".mx-3", null, 4, [["margin-inline", "calc(var(--spacing) * 3)"]]], [".mx-\\[0\\.3rem\\]", null, 4, [["margin-inline", ".3rem"]]], [".mx-\\[0\\.7rem\\]", null, 4, [["margin-inline", ".7rem"]]], [".mx-\\[0\\.65rem\\]", null, 4, [["margin-inline", ".65rem"]]], [".mx-\\[3px\\]", null, 4, [["margin-inline", "3px"]]], [".mx-\\[11px\\]", null, 4, [["margin-inline", "11px"]]], [".mx-auto", null, 4, [["margin-inline", "auto"]]], [".my-0\\.5", null, 4, [["margin-block", "calc(var(--spacing) * .5)"]]], [".my-1", null, 4, [["margin-block", "var(--spacing)"]]], [".my-2", null, 4, [["margin-block", "calc(var(--spacing) * 2)"]]], [".my-\\[0\\.2rem\\]", null, 4, [["margin-block", ".2rem"]]], [".my-\\[0\\.3rem\\]", null, 4, [["margin-block", ".3rem"]]], [".my-\\[0\\.6rem\\]", null, 4, [["margin-block", ".6rem"]]], [".my-\\[0\\.28rem\\]", null, 4, [["margin-block", ".28rem"]]], [".my-\\[0\\.45rem\\]", null, 4, [["margin-block", ".45rem"]]], [".my-\\[0\\.55rem\\]", null, 4, [["margin-block", ".55rem"]]], [".my-\\[3px\\]", null, 4, [["margin-block", "3px"]]], [".-mt-\\[2px\\]", null, 4, [["margin-top", "-2px"]]], [".mt-0", null, 4, [["margin-top", "0"]]], [".mt-0\\.5", null, 4, [["margin-top", "calc(var(--spacing) * .5)"]]], [".mt-1", null, 4, [["margin-top", "var(--spacing)"]]], [".mt-1\\.5", null, 4, [["margin-top", "calc(var(--spacing) * 1.5)"]]], [".mt-2", null, 4, [["margin-top", "calc(var(--spacing) * 2)"]]], [".mt-3", null, 4, [["margin-top", "calc(var(--spacing) * 3)"]]], [".mt-4", null, 4, [["margin-top", "calc(var(--spacing) * 4)"]]], [".mt-\\[0\\.1rem\\]", null, 4, [["margin-top", ".1rem"]]], [".mt-\\[0\\.2rem\\]", null, 4, [["margin-top", ".2rem"]]], [".mt-\\[0\\.3rem\\]", null, 4, [["margin-top", ".3rem"]]], [".mt-\\[0\\.4rem\\]", null, 4, [["margin-top", ".4rem"]]], [".mt-\\[0\\.15rem\\]", null, 4, [["margin-top", ".15rem"]]], [".mt-\\[0\\.35rem\\]", null, 4, [["margin-top", ".35rem"]]], [".-mr-1", null, 4, [["margin-right", "calc(var(--spacing) * -1)"]]], [".mr-1", null, 4, [["margin-right", "var(--spacing)"]]], [".mr-1\\.5", null, 4, [["margin-right", "calc(var(--spacing) * 1.5)"]]], [".mr-\\[0\\.3rem\\]", null, 4, [["margin-right", ".3rem"]]], [".mr-\\[0\\.7rem\\]", null, 4, [["margin-right", ".7rem"]]], [".mr-auto", null, 4, [["margin-right", "auto"]]], [".mb-0", null, 4, [["margin-bottom", "0"]]], [".mb-0\\.5", null, 4, [["margin-bottom", "calc(var(--spacing) * .5)"]]], [".mb-1", null, 4, [["margin-bottom", "var(--spacing)"]]], [".mb-1\\.5", null, 4, [["margin-bottom", "calc(var(--spacing) * 1.5)"]]], [".mb-2", null, 4, [["margin-bottom", "calc(var(--spacing) * 2)"]]], [".mb-3", null, 4, [["margin-bottom", "calc(var(--spacing) * 3)"]]], [".mb-4", null, 4, [["margin-bottom", "calc(var(--spacing) * 4)"]]], [".mb-8", null, 4, [["margin-bottom", "calc(var(--spacing) * 8)"]]], [".mb-\\[0\\.2rem\\]", null, 4, [["margin-bottom", ".2rem"]]], [".mb-\\[0\\.3rem\\]", null, 4, [["margin-bottom", ".3rem"]]], [".mb-\\[0\\.4rem\\]", null, 4, [["margin-bottom", ".4rem"]]], [".mb-\\[0\\.6rem\\]", null, 4, [["margin-bottom", ".6rem"]]], [".mb-\\[0\\.7rem\\]", null, 4, [["margin-bottom", ".7rem"]]], [".mb-\\[0\\.9rem\\]", null, 4, [["margin-bottom", ".9rem"]]], [".mb-\\[0\\.15rem\\]", null, 4, [["margin-bottom", ".15rem"]]], [".mb-\\[0\\.35rem\\]", null, 4, [["margin-bottom", ".35rem"]]], [".mb-\\[0\\.45rem\\]", null, 4, [["margin-bottom", ".45rem"]]], [".mb-\\[0\\.55rem\\]", null, 4, [["margin-bottom", ".55rem"]]], [".mb-\\[1\\.1rem\\]", null, 4, [["margin-bottom", "1.1rem"]]], [".-ml-0\\.5", null, 4, [["margin-left", "calc(var(--spacing) * -.5)"]]], [".-ml-1", null, 4, [["margin-left", "calc(var(--spacing) * -1)"]]], [".-ml-2", null, 4, [["margin-left", "calc(var(--spacing) * -2)"]]], [".ml-1", null, 4, [["margin-left", "var(--spacing)"]]], [".ml-2", null, 4, [["margin-left", "calc(var(--spacing) * 2)"]]], [".ml-\\[0\\.3rem\\]", null, 4, [["margin-left", ".3rem"]]], [".ml-\\[0\\.4rem\\]", null, 4, [["margin-left", ".4rem"]]], [".ml-\\[0\\.5rem\\]", null, 4, [["margin-left", ".5rem"]]], [".ml-\\[0\\.9rem\\]", null, 4, [["margin-left", ".9rem"]]], [".ml-\\[0\\.35rem\\]", null, 4, [["margin-left", ".35rem"]]], [".ml-\\[0\\.55rem\\]", null, 4, [["margin-left", ".55rem"]]], [".ml-\\[1\\.15rem\\]", null, 4, [["margin-left", "1.15rem"]]], [".ml-\\[1\\.45rem\\]", null, 4, [["margin-left", "1.45rem"]]], [".ml-\\[1\\.375rem\\]", null, 4, [["margin-left", "1.375rem"]]], [".ml-\\[2\\.025rem\\]", null, 4, [["margin-left", "2.025rem"]]], [".ml-\\[2\\.375rem\\]", null, 4, [["margin-left", "2.375rem"]]], [".ml-\\[6\\.1rem\\]", null, 4, [["margin-left", "6.1rem"]]], [".ml-auto", null, 4, [["margin-left", "auto"]]], [".box-border", null, 4, [["box-sizing", "border-box"]]], [".\\!hidden", null, 4, [["display", "none", 1]]], [".\\[display\\:-webkit-box\\]", null, 4, [["display", "-webkit-box"]]], [".\\[display\\:var\\(--pane-grip\\,flex\\)\\]", null, 4, [["display", "var(--pane-grip, flex)"]]], [".block", null, 4, [["display", "block"]]], [".contents", null, 4, [["display", "contents"]]], [".flex", null, 4, [["display", "flex"]]], [".grid", null, 4, [["display", "grid"]]], [".hidden", null, 4, [["display", "none"]]], [".inline", null, 4, [["display", "inline"]]], [".inline-block", null, 4, [["display", "inline-block"]]], [".inline-flex", null, 4, [["display", "inline-flex"]]], [".table", null, 4, [["display", "table"]]], [".size-1", null, 4, [["width", "var(--spacing)"], ["height", "var(--spacing)"]]], [".size-1\\.5", null, 4, [["width", "calc(var(--spacing) * 1.5)"], ["height", "calc(var(--spacing) * 1.5)"]]], [".size-2", null, 4, [["width", "calc(var(--spacing) * 2)"], ["height", "calc(var(--spacing) * 2)"]]], [".size-3", null, 4, [["width", "calc(var(--spacing) * 3)"], ["height", "calc(var(--spacing) * 3)"]]], [".size-5", null, 4, [["width", "calc(var(--spacing) * 5)"], ["height", "calc(var(--spacing) * 5)"]]], [".size-6", null, 4, [["width", "calc(var(--spacing) * 6)"], ["height", "calc(var(--spacing) * 6)"]]], [".size-7", null, 4, [["width", "calc(var(--spacing) * 7)"], ["height", "calc(var(--spacing) * 7)"]]], [".size-8", null, 4, [["width", "calc(var(--spacing) * 8)"], ["height", "calc(var(--spacing) * 8)"]]], [".size-11", null, 4, [["width", "calc(var(--spacing) * 11)"], ["height", "calc(var(--spacing) * 11)"]]], [".size-14", null, 4, [["width", "calc(var(--spacing) * 14)"], ["height", "calc(var(--spacing) * 14)"]]], [".size-20", null, 4, [["width", "calc(var(--spacing) * 20)"], ["height", "calc(var(--spacing) * 20)"]]], [".size-\\[0\\.6rem\\]", null, 4, [["width", ".6rem"], ["height", ".6rem"]]], [".size-\\[1\\.2rem\\]", null, 4, [["width", "1.2rem"], ["height", "1.2rem"]]], [".size-\\[5px\\]", null, 4, [["width", "5px"], ["height", "5px"]]], [".size-\\[14px\\]", null, 4, [["width", "14px"], ["height", "14px"]]], [".size-\\[calc\\(14px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["width", "calc(14px * var(--zoom, 1))"], ["height", "calc(14px * var(--zoom, 1))"]]], [".size-full", null, 4, [["width", "100%"], ["height", "100%"]]], [".h-1", null, 4, [["height", "var(--spacing)"]]], [".h-1\\.5", null, 4, [["height", "calc(var(--spacing) * 1.5)"]]], [".h-2", null, 4, [["height", "calc(var(--spacing) * 2)"]]], [".h-3", null, 4, [["height", "calc(var(--spacing) * 3)"]]], [".h-4", null, 4, [["height", "calc(var(--spacing) * 4)"]]], [".h-5", null, 4, [["height", "calc(var(--spacing) * 5)"]]], [".h-6", null, 4, [["height", "calc(var(--spacing) * 6)"]]], [".h-7", null, 4, [["height", "calc(var(--spacing) * 7)"]]], [".h-8", null, 4, [["height", "calc(var(--spacing) * 8)"]]], [".h-9", null, 4, [["height", "calc(var(--spacing) * 9)"]]], [".h-11", null, 4, [["height", "calc(var(--spacing) * 11)"]]], [".h-12", null, 4, [["height", "calc(var(--spacing) * 12)"]]], [".h-44", null, 4, [["height", "calc(var(--spacing) * 44)"]]], [".h-\\[1\\.1rem\\]", null, 4, [["height", "1.1rem"]]], [".h-\\[1\\.3rem\\]", null, 4, [["height", "1.3rem"]]], [".h-\\[1\\.4rem\\]", null, 4, [["height", "1.4rem"]]], [".h-\\[1\\.25rem\\]", null, 4, [["height", "1.25rem"]]], [".h-\\[2px\\]", null, 4, [["height", "2px"]]], [".h-\\[5px\\]", null, 4, [["height", "5px"]]], [".h-\\[14px\\]", null, 4, [["height", "14px"]]], [".h-\\[18px\\]", null, 4, [["height", "18px"]]], [".h-\\[26px\\]", null, 4, [["height", "26px"]]], [".h-\\[29px\\]", null, 4, [["height", "29px"]]], [".h-\\[43px\\]", null, 4, [["height", "43px"]]], [".h-\\[calc\\(100\\%-max\\(0\\.5rem\\,env\\(safe-area-inset-top\\)\\)\\)\\]", null, 4, [["height", "calc(100% - max(.5rem, env(safe-area-inset-top)))"]]], [".h-full", null, 4, [["height", "100%"]]], [".h-px", null, 4, [["height", "1px"]]], [".max-h-24", null, 4, [["max-height", "calc(var(--spacing) * 24)"]]], [".max-h-40", null, 4, [["max-height", "calc(var(--spacing) * 40)"]]], [".max-h-48", null, 4, [["max-height", "calc(var(--spacing) * 48)"]]], [".max-h-56", null, 4, [["max-height", "calc(var(--spacing) * 56)"]]], [".max-h-72", null, 4, [["max-height", "calc(var(--spacing) * 72)"]]], [".max-h-\\[8rem\\]", null, 4, [["max-height", "8rem"]]], [".max-h-\\[13rem\\]", null, 4, [["max-height", "13rem"]]], [".max-h-\\[16rem\\]", null, 4, [["max-height", "16rem"]]], [".max-h-\\[30\\%\\]", null, 4, [["max-height", "30%"]]], [".max-h-\\[30vh\\]", null, 4, [["max-height", "30vh"]]], [".max-h-\\[35vh\\]", null, 4, [["max-height", "35vh"]]], [".max-h-\\[40\\%\\]", null, 4, [["max-height", "40%"]]], [".max-h-\\[40vh\\]", null, 4, [["max-height", "40vh"]]], [".max-h-\\[50dvh\\]", null, 4, [["max-height", "50dvh"]]], [".max-h-\\[50vh\\]", null, 4, [["max-height", "50vh"]]], [".max-h-\\[60\\%\\]", null, 4, [["max-height", "60%"]]], [".max-h-\\[70\\%\\]", null, 4, [["max-height", "70%"]]], [".max-h-\\[85vh\\]", null, 4, [["max-height", "85vh"]]], [".max-h-\\[90\\%\\]", null, 4, [["max-height", "90%"]]], [".max-h-\\[190px\\]", null, 4, [["max-height", "190px"]]], [".max-h-\\[240px\\]", null, 4, [["max-height", "240px"]]], [".max-h-\\[260px\\]", null, 4, [["max-height", "260px"]]], [".max-h-\\[calc\\(85vh-4rem\\)\\]", null, 4, [["max-height", "calc(85vh - 4rem)"]]], [".max-h-\\[calc\\(100dvh_-_2rem\\)\\]", null, 4, [["max-height", "calc(100dvh - 2rem)"]]], [".max-h-\\[calc\\(100dvh_-_4rem\\)\\]", null, 4, [["max-height", "calc(100dvh - 4rem)"]]], [".max-h-\\[min\\(420px\\,calc\\(100dvh_-_16vh_-_2rem\\)\\)\\]", null, 4, [["max-height", "min(420px, 100dvh - 16vh - 2rem)"]]], [".max-h-\\[min\\(480px\\,calc\\(100dvh_-_16vh_-_2rem\\)\\)\\]", null, 4, [["max-height", "min(480px, 100dvh - 16vh - 2rem)"]]], [".max-h-full", null, 4, [["max-height", "100%"]]], [".min-h-0", null, 4, [["min-height", "0"]]], [".min-h-6", null, 4, [["min-height", "calc(var(--spacing) * 6)"]]], [".min-h-7", null, 4, [["min-height", "calc(var(--spacing) * 7)"]]], [".min-h-8", null, 4, [["min-height", "calc(var(--spacing) * 8)"]]], [".min-h-9", null, 4, [["min-height", "calc(var(--spacing) * 9)"]]], [".min-h-10", null, 4, [["min-height", "calc(var(--spacing) * 10)"]]], [".min-h-11", null, 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".min-h-20", null, 4, [["min-height", "calc(var(--spacing) * 20)"]]], [".min-h-40", null, 4, [["min-height", "calc(var(--spacing) * 40)"]]], [".min-h-\\[1\\.5em\\]", null, 4, [["min-height", "1.5em"]]], [".min-h-\\[1\\.7rem\\]", null, 4, [["min-height", "1.7rem"]]], [".min-h-\\[1\\.8rem\\]", null, 4, [["min-height", "1.8rem"]]], [".min-h-\\[2\\.5rem\\]", null, 4, [["min-height", "2.5rem"]]], [".min-h-\\[3\\.2rem\\]", null, 4, [["min-height", "3.2rem"]]], [".min-h-\\[3\\.25rem\\]", null, 4, [["min-height", "3.25rem"]]], [".min-h-\\[6rem\\]", null, 4, [["min-height", "6rem"]]], [".min-h-\\[8rem\\]", null, 4, [["min-height", "8rem"]]], [".min-h-\\[10rem\\]", null, 4, [["min-height", "10rem"]]], [".min-h-\\[12rem\\]", null, 4, [["min-height", "12rem"]]], [".min-h-\\[13rem\\]", null, 4, [["min-height", "13rem"]]], [".min-h-\\[32px\\]", null, 4, [["min-height", "32px"]]], [".min-h-\\[44px\\]", null, 4, [["min-height", "44px"]]], [".min-h-\\[60px\\]", null, 4, [["min-height", "60px"]]], [".min-h-\\[100dvh\\]", null, 4, [["min-height", "100dvh"]]], [".min-h-\\[calc\\(22px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["min-height", "calc(22px * var(--zoom, 1))"]]], [".min-h-full", null, 4, [["min-height", "100%"]]], [".w-2", null, 4, [["width", "calc(var(--spacing) * 2)"]]], [".w-2\\.5", null, 4, [["width", "calc(var(--spacing) * 2.5)"]]], [".w-3", null, 4, [["width", "calc(var(--spacing) * 3)"]]], [".w-3\\.5", null, 4, [["width", "calc(var(--spacing) * 3.5)"]]], [".w-4", null, 4, [["width", "calc(var(--spacing) * 4)"]]], [".w-5", null, 4, [["width", "calc(var(--spacing) * 5)"]]], [".w-7", null, 4, [["width", "calc(var(--spacing) * 7)"]]], [".w-8", null, 4, [["width", "calc(var(--spacing) * 8)"]]], [".w-9", null, 4, [["width", "calc(var(--spacing) * 9)"]]], [".w-10", null, 4, [["width", "calc(var(--spacing) * 10)"]]], [".w-11", null, 4, [["width", "calc(var(--spacing) * 11)"]]], [".w-20", null, 4, [["width", "calc(var(--spacing) * 20)"]]], [".w-40", null, 4, [["width", "calc(var(--spacing) * 40)"]]], [".w-44", null, 4, [["width", "calc(var(--spacing) * 44)"]]], [".w-60", null, 4, [["width", "calc(var(--spacing) * 60)"]]], [".w-\\[0\\.7rem\\]", null, 4, [["width", ".7rem"]]], [".w-\\[0\\.9rem\\]", null, 4, [["width", ".9rem"]]], [".w-\\[1\\.1rem\\]", null, 4, [["width", "1.1rem"]]], [".w-\\[1\\.4rem\\]", null, 4, [["width", "1.4rem"]]], [".w-\\[1\\.5rem\\]", null, 4, [["width", "1.5rem"]]], [".w-\\[1\\.6rem\\]", null, 4, [["width", "1.6rem"]]], [".w-\\[1\\.25rem\\]", null, 4, [["width", "1.25rem"]]], [".w-\\[2\\.4rem\\]", null, 4, [["width", "2.4rem"]]], [".w-\\[2\\.25rem\\]", null, 4, [["width", "2.25rem"]]], [".w-\\[3\\.6rem\\]", null, 4, [["width", "3.6rem"]]], [".w-\\[5\\.2rem\\]", null, 4, [["width", "5.2rem"]]], [".w-\\[6rem\\]", null, 4, [["width", "6rem"]]], [".w-\\[11rem\\]", null, 4, [["width", "11rem"]]], [".w-\\[15rem\\]", null, 4, [["width", "15rem"]]], [".w-\\[16rem\\]", null, 4, [["width", "16rem"]]], [".w-\\[17rem\\]", null, 4, [["width", "17rem"]]], [".w-\\[18px\\]", null, 4, [["width", "18px"]]], [".w-\\[100cqi\\]", null, 4, [["width", "100cqi"]]], [".w-\\[calc\\(\\(100\\%-0\\.875rem\\)\\/8\\)\\]", null, 4, [["width", "calc(12.5% - .109375rem)"]]], [".w-\\[calc\\(100\\%_-_0\\.6rem\\)\\]", null, 4, [["width", "calc(100% - .6rem)"]]], [".w-\\[calc\\(100\\%_-_1rem\\)\\]", null, 4, [["width", "calc(100% - 1rem)"]]], [".w-\\[min\\(22rem\\,calc\\(100vw-3rem\\)\\)\\]", null, 4, [["width", "min(22rem, 100vw - 3rem)"]]], [".w-\\[min\\(26rem\\,80vw\\)\\]", null, 4, [["width", "min(26rem, 80vw)"]]], [".w-\\[min\\(26rem\\,100\\%\\)\\]", null, 4, [["width", "min(26rem, 100%)"]]], [".w-\\[min\\(28rem\\,calc\\(100vw-2\\.5rem\\)\\)\\]", null, 4, [["width", "min(28rem, 100vw - 2.5rem)"]]], [".w-\\[min\\(30rem\\,92vw\\)\\]", null, 4, [["width", "min(30rem, 92vw)"]]], [".w-\\[min\\(32rem\\,100\\%\\)\\]", null, 4, [["width", "min(32rem, 100%)"]]], [".w-\\[min\\(340px\\,calc\\(100vw-16px\\)\\)\\]", null, 4, [["width", "min(340px, 100vw - 16px)"]]], [".w-\\[min\\(360px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(360px, 100vw - 2rem)"]]], [".w-\\[min\\(420px\\,calc\\(100vw_-_16px\\)\\)\\]", null, 4, [["width", "min(420px, 100vw - 16px)"]]], [".w-\\[min\\(480px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(480px, 100vw - 2rem)"]]], [".w-\\[min\\(560px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(560px, 100vw - 2rem)"]]], [".w-\\[var\\(--sidebar-width\\,240px\\)\\]", null, 4, [["width", "var(--sidebar-width, 240px)"]]], [".w-\\[var\\(--tools-width\\)\\]", null, 4, [["width", "var(--tools-width)"]]], [".w-auto", null, 4, [["width", "auto"]]], [".w-full", null, 4, [["width", "100%"]]], [".w-px", null, 4, [["width", "1px"]]], [".max-w-24", null, 4, [["max-width", "calc(var(--spacing) * 24)"]]], [".max-w-32", null, 4, [["max-width", "calc(var(--spacing) * 32)"]]], [".max-w-\\[9rem\\]", null, 4, [["max-width", "9rem"]]], [".max-w-\\[10rem\\]", null, 4, [["max-width", "10rem"]]], [".max-w-\\[11rem\\]", null, 4, [["max-width", "11rem"]]], [".max-w-\\[12rem\\]", null, 4, [["max-width", "12rem"]]], [".max-w-\\[14rem\\]", null, 4, [["max-width", "14rem"]]], [".max-w-\\[16rem\\]", null, 4, [["max-width", "16rem"]]], [".max-w-\\[18rem\\]", null, 4, [["max-width", "18rem"]]], [".max-w-\\[24rem\\]", null, 4, [["max-width", "24rem"]]], [".max-w-\\[25\\%\\]", null, 4, [["max-width", "25%"]]], [".max-w-\\[26rem\\]", null, 4, [["max-width", "26rem"]]], [".max-w-\\[28rem\\]", null, 4, [["max-width", "28rem"]]], [".max-w-\\[35\\%\\]", null, 4, [["max-width", "35%"]]], [".max-w-\\[38\\%\\]", null, 4, [["max-width", "38%"]]], [".max-w-\\[40\\%\\]", null, 4, [["max-width", "40%"]]], [".max-w-\\[45\\%\\]", null, 4, [["max-width", "45%"]]], [".max-w-\\[46rem\\]", null, 4, [["max-width", "46rem"]]], [".max-w-\\[50\\%\\]", null, 4, [["max-width", "50%"]]], [".max-w-\\[55\\%\\]", null, 4, [["max-width", "55%"]]], [".max-w-\\[56rem\\]", null, 4, [["max-width", "56rem"]]], [".max-w-\\[85\\%\\]", null, 4, [["max-width", "85%"]]], [".max-w-\\[140px\\]", null, 4, [["max-width", "140px"]]], [".max-w-\\[320px\\]", null, 4, [["max-width", "320px"]]], [".max-w-\\[min\\(22rem\\,calc\\(100\\%-1\\.5rem\\)\\)\\]", null, 4, [["max-width", "min(22rem, 100% - 1.5rem)"]]], [".max-w-\\[min\\(30rem\\,calc\\(100\\%-1\\.6rem\\)\\)\\]", null, 4, [["max-width", "min(30rem, 100% - 1.6rem)"]]], [".max-w-\\[min\\(34rem\\,calc\\(100\\%-1\\.5rem\\)\\)\\]", null, 4, [["max-width", "min(34rem, 100% - 1.5rem)"]]], [".max-w-\\[min\\(42rem\\,calc\\(100cqi-6\\.9rem\\)\\)\\]", null, 4, [["max-width", "min(42rem, 100cqi - 6.9rem)"]]], [".max-w-\\[min\\(320px\\,calc\\(100vw_-_24px\\)\\)\\]", null, 4, [["max-width", "min(320px, 100vw - 24px)"]]], [".max-w-full", null, 4, [["max-width", "100%"]]], [".max-w-none", null, 4, [["max-width", "none"]]], [".min-w-0", null, 4, [["min-width", "0"]]], [".min-w-6", null, 4, [["min-width", "calc(var(--spacing) * 6)"]]], [".min-w-8", null, 4, [["min-width", "calc(var(--spacing) * 8)"]]], [".min-w-11", null, 4, [["min-width", "calc(var(--spacing) * 11)"]]], [".min-w-12", null, 4, [["min-width", "calc(var(--spacing) * 12)"]]], [".min-w-24", null, 4, [["min-width", "calc(var(--spacing) * 24)"]]], [".min-w-36", null, 4, [["min-width", "calc(var(--spacing) * 36)"]]], [".min-w-\\[1\\.25rem\\]", null, 4, [["min-width", "1.25rem"]]], [".min-w-\\[3\\.5rem\\]", null, 4, [["min-width", "3.5rem"]]], [".min-w-\\[4\\.5rem\\]", null, 4, [["min-width", "4.5rem"]]], [".min-w-\\[4\\.75rem\\]", null, 4, [["min-width", "4.75rem"]]], [".min-w-\\[5\\.5rem\\]", null, 4, [["min-width", "5.5rem"]]], [".min-w-\\[7rem\\]", null, 4, [["min-width", "7rem"]]], [".min-w-\\[8rem\\]", null, 4, [["min-width", "8rem"]]], [".min-w-\\[9rem\\]", null, 4, [["min-width", "9rem"]]], [".min-w-\\[13rem\\]", null, 4, [["min-width", "13rem"]]], [".min-w-\\[14px\\]", null, 4, [["min-width", "14px"]]], [".min-w-\\[200px\\]", null, 4, [["min-width", "200px"]]], [".min-w-max", null, 4, [["min-width", "max-content"]]], [".flex-1", null, 4, [["flex", "1"]]], [".flex-\\[0_0_5rem\\]", null, 4, [["flex", "0 0 5rem"]]], [".flex-\\[0_0_8px\\]", null, 4, [["flex", "0 0 8px"]]], [".flex-\\[0_1_40\\%\\]", null, 4, [["flex", "0 40%"]]], [".flex-\\[1_1_9rem\\]", null, 4, [["flex", "9rem"]]], [".flex-\\[1_1_100\\%\\]", null, 4, [["flex", "100%"]]], [".flex-\\[2\\]", null, 4, [["flex", "2"]]], [".flex-initial", null, 4, [["flex", "0 auto"]]], [".flex-none", null, 4, [["flex", "none"]]], [".shrink", null, 4, [["flex-shrink", "1"]]], [".shrink-0", null, 4, [["flex-shrink", "0"]]], [".shrink-\\[0\\.001\\]", null, 4, [["flex-shrink", ".001"]]], [".shrink-\\[2\\]", null, 4, [["flex-shrink", "2"]]], [".grow", null, 4, [["flex-grow", "1"]]], [".basis-0", null, 4, [["flex-basis", "0"]]], [".basis-\\[14rem\\]", null, 4, [["flex-basis", "14rem"]]], [".-translate-y-1\\/2", null, 4, [["--tw-translate-y", "calc(calc(1 / 2 * 100%) * -1)"], ["translate", "var(--tw-translate-x) var(--tw-translate-y)"]]], [".\\[transform\\:translateY\\(-50\\%\\)\\]", null, 4, [["transform", "translateY(-50%)"]]], [".transform", null, 4, [["transform", "var(--tw-rotate-x, ) var(--tw-rotate-y, ) var(--tw-rotate-z, ) var(--tw-skew-x, ) var(--tw-skew-y, )"]]], [".animate-drop-zone", null, 4, [["animation", "var(--animate-drop-zone)"]]], [".animate-host-pulse", null, 4, [["animation", "var(--animate-host-pulse)"]]], [".animate-pulse", null, 4, [["animation", "var(--animate-pulse)"]]], [".animate-toast-in", null, 4, [["animation", "var(--animate-toast-in)"]]], [".cursor-col-resize", null, 4, [["cursor", "col-resize"]]], [".cursor-default", null, 4, [["cursor", "default"]]], [".cursor-grab", null, 4, [["cursor", "grab"]]], [".cursor-grabbing", null, 4, [["cursor", "grabbing"]]], [".cursor-pointer", null, 4, [["cursor", "pointer"]]], [".cursor-row-resize", null, 4, [["cursor", "row-resize"]]], [".touch-none", null, 4, [["touch-action", "none"]]], [".resize", null, 4, [["resize", "both"]]], [".resize-none", null, 4, [["resize", "none"]]], [".resize-y", null, 4, [["resize", "vertical"]]], [".\\[scrollbar-width\\:none\\]", null, 4, [["scrollbar-width", "none"]]], [".list-decimal", null, 4, [["list-style-type", "decimal"]]], [".list-disc", null, 4, [["list-style-type", "disc"]]], [".list-none", null, 4, [["list-style-type", "none"]]], [".appearance-none", null, 4, [["appearance", "none"]]], [".grid-cols-8", null, 4, [["grid-template-columns", "repeat(8, minmax(0, 1fr))"]]], [".grid-cols-\\[1fr_auto_1fr\\]", null, 4, [["grid-template-columns", "1fr auto 1fr"]]], [".grid-cols-\\[2\\.5rem_2\\.5rem_0\\.9rem_minmax\\(0\\,1fr\\)\\]", null, 4, [["grid-template-columns", "2.5rem 2.5rem .9rem minmax(0, 1fr)"]]], [".grid-cols-\\[auto_minmax\\(0\\,1fr\\)\\]", null, 4, [["grid-template-columns", "auto minmax(0, 1fr)"]]], [".grid-cols-\\[minmax\\(4rem\\,10rem\\)_1fr_auto\\]", null, 4, [["grid-template-columns", "minmax(4rem, 10rem) 1fr auto"]]], [".grid-cols-\\[repeat\\(2\\,minmax\\(0\\,1fr\\)\\)\\]", null, 4, [["grid-template-columns", "repeat(2, minmax(0, 1fr))"]]], [".grid-cols-\\[repeat\\(auto-fit\\,minmax\\(8rem\\,1fr\\)\\)\\]", null, 4, [["grid-template-columns", "repeat(auto-fit, minmax(8rem, 1fr))"]]], [".flex-col", null, 4, [["flex-direction", "column"]]], [".flex-row", null, 4, [["flex-direction", "row"]]], [".flex-wrap", null, 4, [["flex-wrap", "wrap"]]], [".place-items-center", null, 4, [["place-items", "center"]]], [".content-center", null, 4, [["align-content", "center"]]], [".items-baseline", null, 4, [["align-items", "baseline"]]], [".items-center", null, 4, [["align-items", "center"]]], [".items-end", null, 4, [["align-items", "flex-end"]]], [".items-start", null, 4, [["align-items", "flex-start"]]], [".items-stretch", null, 4, [["align-items", "stretch"]]], [".justify-between", null, 4, [["justify-content", "space-between"]]], [".justify-center", null, 4, [["justify-content", "center"]]], [".justify-end", null, 4, [["justify-content", "flex-end"]]], [".justify-start", null, 4, [["justify-content", "flex-start"]]], [".justify-items-center", null, 4, [["justify-items", "center"]]], [".justify-items-start", null, 4, [["justify-items", "start"]]], [".gap-0", null, 4, [["gap", "0"]]], [".gap-0\\.5", null, 4, [["gap", "calc(var(--spacing) * .5)"]]], [".gap-1", null, 4, [["gap", "var(--spacing)"]]], [".gap-1\\.5", null, 4, [["gap", "calc(var(--spacing) * 1.5)"]]], [".gap-2", null, 4, [["gap", "calc(var(--spacing) * 2)"]]], [".gap-3", null, 4, [["gap", "calc(var(--spacing) * 3)"]]], [".gap-4", null, 4, [["gap", "calc(var(--spacing) * 4)"]]], [".gap-6", null, 4, [["gap", "calc(var(--spacing) * 6)"]]], [".gap-\\[0\\.1rem\\]", null, 4, [["gap", ".1rem"]]], [".gap-\\[0\\.2rem\\]", null, 4, [["gap", ".2rem"]]], [".gap-\\[0\\.3rem\\]", null, 4, [["gap", ".3rem"]]], [".gap-\\[0\\.4rem\\]", null, 4, [["gap", ".4rem"]]], [".gap-\\[0\\.05rem\\]", null, 4, [["gap", ".05rem"]]], [".gap-\\[0\\.6rem\\]", null, 4, [["gap", ".6rem"]]], [".gap-\\[0\\.8rem\\]", null, 4, [["gap", ".8rem"]]], [".gap-\\[0\\.15rem\\]", null, 4, [["gap", ".15rem"]]], [".gap-\\[0\\.16rem\\]", null, 4, [["gap", ".16rem"]]], [".gap-\\[0\\.32rem\\]", null, 4, [["gap", ".32rem"]]], [".gap-\\[0\\.35rem\\]", null, 4, [["gap", ".35rem"]]], [".gap-\\[0\\.45rem\\]", null, 4, [["gap", ".45rem"]]], [".gap-\\[0\\.55rem\\]", null, 4, [["gap", ".55rem"]]], [".gap-\\[0\\.65rem\\]", null, 4, [["gap", ".65rem"]]], [".gap-\\[0\\.85rem\\]", null, 4, [["gap", ".85rem"]]], [".gap-\\[2px\\]", null, 4, [["gap", "2px"]]], [".gap-\\[3px\\]", null, 4, [["gap", "3px"]]], [".gap-\\[7px\\]", null, 4, [["gap", "7px"]]], [".gap-\\[13px\\]", null, 4, [["gap", "13px"]]], [":where(.space-y-0\\.5 > :not(:last-child))", null, 4, [["--tw-space-y-reverse", "0"], ["margin-block-start", "calc(calc(var(--spacing) * .5) * var(--tw-space-y-reverse))"], ["margin-block-end", "calc(calc(var(--spacing) * .5) * calc(1 - var(--tw-space-y-reverse)))"]]], [".gap-x-2", null, 4, [["column-gap", "calc(var(--spacing) * 2)"]]], [".gap-x-3", null, 4, [["column-gap", "calc(var(--spacing) * 3)"]]], [".gap-x-4", null, 4, [["column-gap", "calc(var(--spacing) * 4)"]]], [".gap-x-\\[0\\.4rem\\]", null, 4, [["column-gap", ".4rem"]]], [".gap-y-1", null, 4, [["row-gap", "var(--spacing)"]]], [".gap-y-2", null, 4, [["row-gap", "calc(var(--spacing) * 2)"]]], [".gap-y-\\[0\\.3rem\\]", null, 4, [["row-gap", ".3rem"]]], [".self-center", null, 4, [["align-self", "center"]]], [".self-end", null, 4, [["align-self", "flex-end"]]], [".self-start", null, 4, [["align-self", "flex-start"]]], [".self-stretch", null, 4, [["align-self", "stretch"]]], [".justify-self-start", null, 4, [["justify-self", "flex-start"]]], [".truncate", null, 4, [["text-overflow", "ellipsis"], ["white-space", "nowrap"], ["overflow", "hidden"]]], [".overflow-auto", null, 4, [["overflow", "auto"]]], [".overflow-hidden", null, 4, [["overflow", "hidden"]]], [".overflow-visible", null, 4, [["overflow", "visible"]]], [".overflow-x-auto", null, 4, [["overflow-x", "auto"]]], [".overflow-x-hidden", null, 4, [["overflow-x", "hidden"]]], [".overflow-y-auto", null, 4, [["overflow-y", "auto"]]], [".overflow-y-hidden", null, 4, [["overflow-y", "hidden"]]], [".overscroll-contain", null, 4, [["overscroll-behavior", "contain"]]], [".overscroll-x-contain", null, 4, [["overscroll-behavior-x", "contain"]]], [".rounded, .rounded-\\[0\\.25rem\\]", null, 4, [["border-radius", ".25rem"]]], [".rounded-\\[1\\.5rem\\]", null, 4, [["border-radius", "1.5rem"]]], [".rounded-\\[2px\\]", null, 4, [["border-radius", "2px"]]], [".rounded-\\[3px\\]", null, 4, [["border-radius", "3px"]]], [".rounded-\\[12px\\]", null, 4, [["border-radius", "12px"]]], [".rounded-\\[50\\%\\]", null, 4, [["border-radius", "50%"]]], [".rounded-\\[999px\\]", null, 4, [["border-radius", "999px"]]], [".rounded-\\[calc\\(var\\(--radius\\)\\*2\\)\\]", null, 4, [["border-radius", "calc(var(--radius) * 2)"]]], [".rounded-\\[var\\(--card-radius\\,8px\\)\\]", null, 4, [["border-radius", "var(--card-radius, 8px)"]]], [".rounded-\\[var\\(--card-radius\\,12px\\)\\]", null, 4, [["border-radius", "var(--card-radius, 12px)"]]], [".rounded-full", null, 4, [["border-radius", "3.40282e38px"]]], [".rounded-none", null, 4, [["border-radius", "0"]]], [".rounded-soft", null, 4, [["border-radius", "var(--radius-pane)"]]], [".rounded-ui", null, 4, [["border-radius", "var(--radius)"]]], [".rounded-t-\\[12px\\]", null, 4, [["border-top-left-radius", "12px"], ["border-top-right-radius", "12px"]]], [".rounded-t-none", null, 4, [["border-top-left-radius", "0"], ["border-top-right-radius", "0"]]], [".rounded-br-\\[3px\\]", null, 4, [["border-bottom-right-radius", "3px"]]], [".rounded-bl-\\[3px\\]", null, 4, [["border-bottom-left-radius", "3px"]]], [".rounded-bl-\\[6px\\]", null, 4, [["border-bottom-left-radius", "6px"]]], [".border", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "1px"]]], [".border-0", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "0"]]], [".border-\\[1\\.5px\\]", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "1.5px"]]], [".border-t", null, 4, [["border-top-style", "var(--tw-border-style)"], ["border-top-width", "1px"]]], [".border-r", null, 4, [["border-right-style", "var(--tw-border-style)"], ["border-right-width", "1px"]]], [".border-b", null, 4, [["border-bottom-style", "var(--tw-border-style)"], ["border-bottom-width", "1px"]]], [".border-l", null, 4, [["border-left-style", "var(--tw-border-style)"], ["border-left-width", "1px"]]], [".border-l-\\[3px\\]", null, 4, [["border-left-style", "var(--tw-border-style)"], ["border-left-width", "3px"]]], [".border-solid", null, 4, [["--tw-border-style", "solid"], ["border-style", "solid"]]], [".border-accent", null, 4, [["border-color", "var(--accent)"]]], [".border-overlay-0", null, 4, [["border-color", "var(--overlay-0)"]]], [".border-overlay-1", null, 4, [["border-color", "var(--overlay-1)"]]], [".border-red", null, 4, [["border-color", "var(--red)"]]], [".border-subtext-0", null, 4, [["border-color", "var(--subtext-0)"]]], [".border-surface-0", null, 4, [["border-color", "var(--surface-0)"]]], [".border-surface-1", null, 4, [["border-color", "var(--surface-1)"]]], [".border-teal", null, 4, [["border-color", "var(--teal)"]]], [".border-yellow", null, 4, [["border-color", "var(--yellow)"]]], [".border-l-accent", null, 4, [["border-left-color", "var(--accent)"]]], [".border-l-green", null, 4, [["border-left-color", "var(--green)"]]], [".border-l-red", null, 4, [["border-left-color", "var(--red)"]]], [".border-l-yellow", null, 4, [["border-left-color", "var(--yellow)"]]], [".bg-\\[\\#161616\\]", null, 4, [["background-color", "#161616"]]], [".bg-\\[\\#fff\\]", null, 4, [["background-color", "#fff"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_8\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_8\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 8%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 12%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 15%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_22\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_22\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 22%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--blue\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--blue)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--blue\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--blue) 15%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--green\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--green)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--green\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--green) 9%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_7\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--red)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_7\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--red) 7%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--red)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--red) 9%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_42\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_42\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--surface-1) 42%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_70\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_70\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--surface-1) 70%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--text)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--text) 10%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_8\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--yellow)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_8\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--yellow) 8%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--yellow)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--yellow) 15%,transparent)"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["background-color", "#00000080"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.7\\)\\]", null, 4, [["background-color", "#000000b3"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.55\\)\\]", null, 4, [["background-color", "#0000008c"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.62\\)\\]", null, 4, [["background-color", "#0000009e"]]], [".bg-\\[var\\(--accent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[var\\(--backdrop\\)\\]", null, 4, [["background-color", "var(--backdrop)"]]], [".bg-\\[var\\(--bg\\)\\]", null, 4, [["background-color", "var(--bg)"]]], [".bg-\\[var\\(--card-bg\\)\\]", null, 4, [["background-color", "var(--card-bg)"]]], [".bg-\\[var\\(--picker-bg\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--picker-bg, var(--panel-bg))"]]], [".bg-\\[var\\(--surface-1\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[var\\(--workspace-tools-bg\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--workspace-tools-bg, var(--panel-bg))"]]], [".bg-accent, .bg-accent\\/10", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/10", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 10%, transparent)"]]], [".bg-accent\\/35", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/35", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 35%, transparent)"]]], [".bg-fg", null, 4, [["background-color", "var(--text)"]]], [".bg-green, .bg-green\\/15", null, 4, [["background-color", "var(--green)"]]], [".bg-green\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--green) 15%, transparent)"]]], [".bg-overlay-0", null, 4, [["background-color", "var(--overlay-0)"]]], [".bg-overlay-1", null, 4, [["background-color", "var(--overlay-1)"]]], [".bg-panel-bg", null, 4, [["background-color", "var(--panel-bg)"]]], [".bg-red, .bg-red\\/15", null, 4, [["background-color", "var(--red)"]]], [".bg-red\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--red) 15%, transparent)"]]], [".bg-subtext-0", null, 4, [["background-color", "var(--subtext-0)"]]], [".bg-surface-0", null, 4, [["background-color", "var(--surface-0)"]]], [".bg-surface-1, .bg-surface-1\\/30", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/30", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 30%, transparent)"]]], [".bg-surface-1\\/60", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/60", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 60%, transparent)"]]], [".bg-surface-1\\/70", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/70", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 70%, transparent)"]]], [".bg-transparent", null, 4, [["background-color", "#0000"]]], [".bg-yellow", null, 4, [["background-color", "var(--yellow)"]]], [".object-contain", null, 4, [["object-fit", "contain"]]], [".object-cover", null, 4, [["object-fit", "cover"]]], [".p-0", null, 4, [["padding", "0"]]], [".p-0\\.5", null, 4, [["padding", "calc(var(--spacing) * .5)"]]], [".p-1", null, 4, [["padding", "var(--spacing)"]]], [".p-2", null, 4, [["padding", "calc(var(--spacing) * 2)"]]], [".p-3", null, 4, [["padding", "calc(var(--spacing) * 3)"]]], [".p-4", null, 4, [["padding", "calc(var(--spacing) * 4)"]]], [".p-5", null, 4, [["padding", "calc(var(--spacing) * 5)"]]], [".p-6", null, 4, [["padding", "calc(var(--spacing) * 6)"]]], [".p-\\[0\\.2rem\\]", null, 4, [["padding", ".2rem"]]], [".p-\\[0\\.4rem\\]", null, 4, [["padding", ".4rem"]]], [".p-\\[0\\.5rem\\]", null, 4, [["padding", ".5rem"]]], [".p-\\[0\\.9rem\\]", null, 4, [["padding", ".9rem"]]], [".p-\\[0\\.35rem\\]", null, 4, [["padding", ".35rem"]]], [".p-\\[0\\.45rem\\]", null, 4, [["padding", ".45rem"]]], [".p-\\[0\\.55rem\\]", null, 4, [["padding", ".55rem"]]], [".p-\\[0\\.65rem\\]", null, 4, [["padding", ".65rem"]]], [".px-0", null, 4, [["padding-inline", "0"]]], [".px-1", null, 4, [["padding-inline", "var(--spacing)"]]], [".px-1\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 1.5)"]]], [".px-2", null, 4, [["padding-inline", "calc(var(--spacing) * 2)"]]], [".px-2\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 2.5)"]]], [".px-3", null, 4, [["padding-inline", "calc(var(--spacing) * 3)"]]], [".px-3\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 3.5)"]]], [".px-4", null, 4, [["padding-inline", "calc(var(--spacing) * 4)"]]], [".px-8", null, 4, [["padding-inline", "calc(var(--spacing) * 8)"]]], [".px-\\[0\\.2rem\\]", null, 4, [["padding-inline", ".2rem"]]], [".px-\\[0\\.3rem\\]", null, 4, [["padding-inline", ".3rem"]]], [".px-\\[0\\.4rem\\]", null, 4, [["padding-inline", ".4rem"]]], [".px-\\[0\\.5rem\\]", null, 4, [["padding-inline", ".5rem"]]], [".px-\\[0\\.6rem\\]", null, 4, [["padding-inline", ".6rem"]]], [".px-\\[0\\.7rem\\]", null, 4, [["padding-inline", ".7rem"]]], [".px-\\[0\\.8rem\\]", null, 4, [["padding-inline", ".8rem"]]], [".px-\\[0\\.9rem\\]", null, 4, [["padding-inline", ".9rem"]]], [".px-\\[0\\.26rem\\]", null, 4, [["padding-inline", ".26rem"]]], [".px-\\[0\\.28rem\\]", null, 4, [["padding-inline", ".28rem"]]], [".px-\\[0\\.35rem\\]", null, 4, [["padding-inline", ".35rem"]]], [".px-\\[0\\.42rem\\]", null, 4, [["padding-inline", ".42rem"]]], [".px-\\[0\\.45rem\\]", null, 4, [["padding-inline", ".45rem"]]], [".px-\\[0\\.48rem\\]", null, 4, [["padding-inline", ".48rem"]]], [".px-\\[0\\.55rem\\]", null, 4, [["padding-inline", ".55rem"]]], [".px-\\[0\\.65rem\\]", null, 4, [["padding-inline", ".65rem"]]], [".px-\\[0\\.75rem\\]", null, 4, [["padding-inline", ".75rem"]]], [".px-\\[0\\.85rem\\]", null, 4, [["padding-inline", ".85rem"]]], [".px-\\[1\\.4rem\\]", null, 4, [["padding-inline", "1.4rem"]]], [".px-\\[3px\\]", null, 4, [["padding-inline", "3px"]]], [".px-\\[10px\\]", null, 4, [["padding-inline", "10px"]]], [".py-0", null, 4, [["padding-block", "0"]]], [".py-0\\.5", null, 4, [["padding-block", "calc(var(--spacing) * .5)"]]], [".py-1", null, 4, [["padding-block", "var(--spacing)"]]], [".py-1\\.5", null, 4, [["padding-block", "calc(var(--spacing) * 1.5)"]]], [".py-2", null, 4, [["padding-block", "calc(var(--spacing) * 2)"]]], [".py-3", null, 4, [["padding-block", "calc(var(--spacing) * 3)"]]], [".py-4", null, 4, [["padding-block", "calc(var(--spacing) * 4)"]]], [".py-8", null, 4, [["padding-block", "calc(var(--spacing) * 8)"]]], [".py-\\[0\\.1rem\\]", null, 4, [["padding-block", ".1rem"]]], [".py-\\[0\\.2rem\\]", null, 4, [["padding-block", ".2rem"]]], [".py-\\[0\\.3rem\\]", null, 4, [["padding-block", ".3rem"]]], [".py-\\[0\\.4rem\\]", null, 4, [["padding-block", ".4rem"]]], [".py-\\[0\\.05rem\\]", null, 4, [["padding-block", ".05rem"]]], [".py-\\[0\\.6rem\\]", null, 4, [["padding-block", ".6rem"]]], [".py-\\[0\\.8rem\\]", null, 4, [["padding-block", ".8rem"]]], [".py-\\[0\\.12rem\\]", null, 4, [["padding-block", ".12rem"]]], [".py-\\[0\\.14rem\\]", null, 4, [["padding-block", ".14rem"]]], [".py-\\[0\\.15rem\\]", null, 4, [["padding-block", ".15rem"]]], [".py-\\[0\\.18rem\\]", null, 4, [["padding-block", ".18rem"]]], [".py-\\[0\\.28rem\\]", null, 4, [["padding-block", ".28rem"]]], [".py-\\[0\\.32rem\\]", null, 4, [["padding-block", ".32rem"]]], [".py-\\[0\\.35rem\\]", null, 4, [["padding-block", ".35rem"]]], [".py-\\[0\\.42rem\\]", null, 4, [["padding-block", ".42rem"]]], [".py-\\[0\\.45rem\\]", null, 4, [["padding-block", ".45rem"]]], [".py-\\[0\\.55rem\\]", null, 4, [["padding-block", ".55rem"]]], [".py-\\[0\\.65rem\\]", null, 4, [["padding-block", ".65rem"]]], [".py-\\[2px\\]", null, 4, [["padding-block", "2px"]]], [".py-\\[3px\\]", null, 4, [["padding-block", "3px"]]], [".py-\\[6px\\]", null, 4, [["padding-block", "6px"]]], [".py-px", null, 4, [["padding-block", "1px"]]], [".pt-1", null, 4, [["padding-top", "var(--spacing)"]]], [".pt-2", null, 4, [["padding-top", "calc(var(--spacing) * 2)"]]], [".pt-2\\.5", null, 4, [["padding-top", "calc(var(--spacing) * 2.5)"]]], [".pt-3", null, 4, [["padding-top", "calc(var(--spacing) * 3)"]]], [".pt-4", null, 4, [["padding-top", "calc(var(--spacing) * 4)"]]], [".pt-5", null, 4, [["padding-top", "calc(var(--spacing) * 5)"]]], [".pt-\\[0\\.2rem\\]", null, 4, [["padding-top", ".2rem"]]], [".pt-\\[0\\.4rem\\]", null, 4, [["padding-top", ".4rem"]]], [".pt-\\[0\\.6rem\\]", null, 4, [["padding-top", ".6rem"]]], [".pt-\\[0\\.85rem\\]", null, 4, [["padding-top", ".85rem"]]], [".pt-\\[2px\\]", null, 4, [["padding-top", "2px"]]], [".pt-\\[12vh\\]", null, 4, [["padding-top", "12vh"]]], [".pt-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-top\\)\\)\\]", null, 4, [["padding-top", "max(.5rem, env(safe-area-inset-top))"]]], [".pr-0\\.5", null, 4, [["padding-right", "calc(var(--spacing) * .5)"]]], [".pr-1", null, 4, [["padding-right", "var(--spacing)"]]], [".pr-1\\.5", null, 4, [["padding-right", "calc(var(--spacing) * 1.5)"]]], [".pr-2", null, 4, [["padding-right", "calc(var(--spacing) * 2)"]]], [".pr-3", null, 4, [["padding-right", "calc(var(--spacing) * 3)"]]], [".pr-12", null, 4, [["padding-right", "calc(var(--spacing) * 12)"]]], [".pr-\\[0\\.3rem\\]", null, 4, [["padding-right", ".3rem"]]], [".pr-\\[0\\.6rem\\]", null, 4, [["padding-right", ".6rem"]]], [".pr-\\[0\\.35rem\\]", null, 4, [["padding-right", ".35rem"]]], [".pr-\\[0\\.45rem\\]", null, 4, [["padding-right", ".45rem"]]], [".pr-\\[0\\.55rem\\]", null, 4, [["padding-right", ".55rem"]]], [".pr-\\[3px\\]", null, 4, [["padding-right", "3px"]]], [".pr-\\[env\\(safe-area-inset-right\\)\\]", null, 4, [["padding-right", "env(safe-area-inset-right)"]]], [".pr-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-right\\)\\)\\]", null, 4, [["padding-right", "max(.5rem, env(safe-area-inset-right))"]]], [".pb-1", null, 4, [["padding-bottom", "var(--spacing)"]]], [".pb-2", null, 4, [["padding-bottom", "calc(var(--spacing) * 2)"]]], [".pb-3", null, 4, [["padding-bottom", "calc(var(--spacing) * 3)"]]], [".pb-4", null, 4, [["padding-bottom", "calc(var(--spacing) * 4)"]]], [".pb-8", null, 4, [["padding-bottom", "calc(var(--spacing) * 8)"]]], [".pb-\\[0\\.3rem\\]", null, 4, [["padding-bottom", ".3rem"]]], [".pb-\\[0\\.4rem\\]", null, 4, [["padding-bottom", ".4rem"]]], [".pb-\\[0\\.25rem\\]", null, 4, [["padding-bottom", ".25rem"]]], [".pb-\\[0\\.35rem\\]", null, 4, [["padding-bottom", ".35rem"]]], [".pb-\\[0\\.55rem\\]", null, 4, [["padding-bottom", ".55rem"]]], [".pb-\\[1\\.4rem\\]", null, 4, [["padding-bottom", "1.4rem"]]], [".pb-\\[calc\\(1\\.5rem\\+env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "calc(1.5rem + env(safe-area-inset-bottom))"]]], [".pb-\\[calc\\(1rem\\+env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "calc(1rem + env(safe-area-inset-bottom))"]]], [".pb-\\[env\\(safe-area-inset-bottom\\)\\]", null, 4, [["padding-bottom", "env(safe-area-inset-bottom)"]]], [".pb-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "max(.5rem, env(safe-area-inset-bottom))"]]], [".pl-1", null, 4, [["padding-left", "var(--spacing)"]]], [".pl-1\\.5", null, 4, [["padding-left", "calc(var(--spacing) * 1.5)"]]], [".pl-2", null, 4, [["padding-left", "calc(var(--spacing) * 2)"]]], [".pl-3", null, 4, [["padding-left", "calc(var(--spacing) * 3)"]]], [".pl-4", null, 4, [["padding-left", "calc(var(--spacing) * 4)"]]], [".pl-5", null, 4, [["padding-left", "calc(var(--spacing) * 5)"]]], [".pl-6", null, 4, [["padding-left", "calc(var(--spacing) * 6)"]]], [".pl-\\[0\\.4rem\\]", null, 4, [["padding-left", ".4rem"]]], [".pl-\\[0\\.45rem\\]", null, 4, [["padding-left", ".45rem"]]], [".pl-\\[0\\.75rem\\]", null, 4, [["padding-left", ".75rem"]]], [".pl-\\[0\\.85rem\\]", null, 4, [["padding-left", ".85rem"]]], [".pl-\\[1\\.2rem\\]", null, 4, [["padding-left", "1.2rem"]]], [".pl-\\[1\\.55rem\\]", null, 4, [["padding-left", "1.55rem"]]], [".pl-\\[1\\.075rem\\]", null, 4, [["padding-left", "1.075rem"]]], [".pl-\\[1\\.525rem\\]", null, 4, [["padding-left", "1.525rem"]]], [".pl-\\[1\\.875rem\\]", null, 4, [["padding-left", "1.875rem"]]], [".pl-\\[85px\\]", null, 4, [["padding-left", "85px"]]], [".pl-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["padding-left", "max(.5rem, env(safe-area-inset-left))"]]], [".pl-\\[max\\(0\\.25rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["padding-left", "max(.25rem, env(safe-area-inset-left))"]]], [".text-center", null, 4, [["text-align", "center"]]], [".text-left", null, 4, [["text-align", "left"]]], [".text-right", null, 4, [["text-align", "right"]]], [".\\[font-family\\:inherit\\]", null, 4, [["font-family", "inherit"]]], [".\\[font-family\\:ui-monospace\\,SFMono-Regular\\,Menlo\\,monospace\\]", null, 4, [["font-family", "ui-monospace, SFMono-Regular, Menlo, monospace"]]], [".\\[font-family\\:var\\(--font-mono\\)\\], .font-mono", null, 4, [["font-family", "var(--font-mono)"]]], [".text-sm", null, 4, [["font-size", "var(--text-sm)"], ["line-height", "var(--tw-leading, var(--text-sm--line-height))"]]], [".text-xs", null, 4, [["font-size", "var(--text-xs)"], ["line-height", "var(--tw-leading, var(--text-xs--line-height))"]]], [".\\[font-size\\:inherit\\]", null, 4, [["font-size", "inherit"]]], [".text-\\[0\\.6rem\\]", null, 4, [["font-size", ".6rem"]]], [".text-\\[0\\.7rem\\]", null, 4, [["font-size", ".7rem"]]], [".text-\\[0\\.8em\\]", null, 4, [["font-size", ".8em"]]], [".text-\\[0\\.8rem\\]", null, 4, [["font-size", ".8rem"]]], [".text-\\[0\\.9em\\]", null, 4, [["font-size", ".9em"]]], [".text-\\[0\\.9rem\\]", null, 4, [["font-size", ".9rem"]]], [".text-\\[0\\.54rem\\]", null, 4, [["font-size", ".54rem"]]], [".text-\\[0\\.58rem\\]", null, 4, [["font-size", ".58rem"]]], [".text-\\[0\\.62rem\\]", null, 4, [["font-size", ".62rem"]]], [".text-\\[0\\.63rem\\]", null, 4, [["font-size", ".63rem"]]], [".text-\\[0\\.64rem\\]", null, 4, [["font-size", ".64rem"]]], [".text-\\[0\\.65rem\\]", null, 4, [["font-size", ".65rem"]]], [".text-\\[0\\.66rem\\]", null, 4, [["font-size", ".66rem"]]], [".text-\\[0\\.66rem\\]\\!", null, 4, [["font-size", ".66rem", 1]]], [".text-\\[0\\.68rem\\]", null, 4, [["font-size", ".68rem"]]], [".text-\\[0\\.72rem\\]", null, 4, [["font-size", ".72rem"]]], [".text-\\[0\\.74rem\\]", null, 4, [["font-size", ".74rem"]]], [".text-\\[0\\.75rem\\]", null, 4, [["font-size", ".75rem"]]], [".text-\\[0\\.76rem\\]", null, 4, [["font-size", ".76rem"]]], [".text-\\[0\\.77rem\\]", null, 4, [["font-size", ".77rem"]]], [".text-\\[0\\.78rem\\]", null, 4, [["font-size", ".78rem"]]], [".text-\\[0\\.82rem\\]", null, 4, [["font-size", ".82rem"]]], [".text-\\[0\\.83rem\\]", null, 4, [["font-size", ".83rem"]]], [".text-\\[0\\.85rem\\]", null, 4, [["font-size", ".85rem"]]], [".text-\\[0\\.88rem\\]", null, 4, [["font-size", ".88rem"]]], [".text-\\[0\\.95rem\\]", null, 4, [["font-size", ".95rem"]]], [".text-\\[0\\.875rem\\]", null, 4, [["font-size", ".875rem"]]], [".text-\\[1\\.1rem\\]", null, 4, [["font-size", "1.1rem"]]], [".text-\\[1\\.4em\\]", null, 4, [["font-size", "1.4em"]]], [".text-\\[1\\.6rem\\]", null, 4, [["font-size", "1.6rem"]]], [".text-\\[1\\.15rem\\]", null, 4, [["font-size", "1.15rem"]]], [".text-\\[1rem\\]", null, 4, [["font-size", "1rem"]]], [".text-\\[2\\.4rem\\]", null, 4, [["font-size", "2.4rem"]]], [".text-\\[9px\\]", null, 4, [["font-size", "9px"]]], [".text-\\[10px\\]", null, 4, [["font-size", "10px"]]], [".text-\\[11px\\]", null, 4, [["font-size", "11px"]]], [".text-\\[12\\.5px\\]", null, 4, [["font-size", "12.5px"]]], [".text-\\[12px\\]", null, 4, [["font-size", "12px"]]], [".text-\\[13px\\]", null, 4, [["font-size", "13px"]]], [".text-\\[14px\\]", null, 4, [["font-size", "14px"]]], [".text-\\[calc\\(0\\.95rem\\*var\\(--chat-font-scale\\,1\\)\\)\\]", null, 4, [["font-size", "calc(.95rem * var(--chat-font-scale, 1))"]]], [".text-\\[length\\:calc\\(11px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["font-size", "calc(11px * var(--zoom, 1))"]]], [".text-\\[length\\:calc\\(13px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["font-size", "calc(13px * var(--zoom, 1))"]]], [".leading-4", null, 4, [["--tw-leading", "calc(var(--spacing) * 4)"], ["line-height", "calc(var(--spacing) * 4)"]]], [".leading-\\[1\\.1\\]", null, 4, [["--tw-leading", "1.1"], ["line-height", "1.1"]]], [".leading-\\[1\\.2\\]", null, 4, [["--tw-leading", "1.2"], ["line-height", "1.2"]]], [".leading-\\[1\\.3\\]", null, 4, [["--tw-leading", "1.3"], ["line-height", "1.3"]]], [".leading-\\[1\\.4\\]", null, 4, [["--tw-leading", "1.4"], ["line-height", "1.4"]]], [".leading-\\[1\\.5\\]", null, 4, [["--tw-leading", "1.5"], ["line-height", "1.5"]]], [".leading-\\[1\\.6\\]", null, 4, [["--tw-leading", "1.6"], ["line-height", "1.6"]]], [".leading-\\[1\\.45\\]", null, 4, [["--tw-leading", "1.45"], ["line-height", "1.45"]]], [".leading-\\[18px\\]", null, 4, [["--tw-leading", "18px"], ["line-height", "18px"]]], [".leading-none", null, 4, [["--tw-leading", "1"], ["line-height", "1"]]], [".leading-relaxed", null, 4, [["--tw-leading", "var(--leading-relaxed)"], ["line-height", "var(--leading-relaxed)"]]], [".leading-tight", null, 4, [["--tw-leading", "var(--leading-tight)"], ["line-height", "var(--leading-tight)"]]], [".\\[line-height\\:inherit\\]", null, 4, [["line-height", "inherit"]]], [".font-bold", null, 4, [["--tw-font-weight", "var(--font-weight-bold)"], ["font-weight", "var(--font-weight-bold)"]]], [".font-medium", null, 4, [["--tw-font-weight", "var(--font-weight-medium)"], ["font-weight", "var(--font-weight-medium)"]]], [".font-normal", null, 4, [["--tw-font-weight", "var(--font-weight-normal)"], ["font-weight", "var(--font-weight-normal)"]]], [".font-semibold", null, 4, [["--tw-font-weight", "var(--font-weight-semibold)"], ["font-weight", "var(--font-weight-semibold)"]]], [".\\[font-weight\\:inherit\\]", null, 4, [["font-weight", "inherit"]]], [".tracking-\\[-0\\.02em\\]", null, 4, [["--tw-tracking", "-.02em"], ["letter-spacing", "-.02em"]]], [".tracking-\\[0\\.03em\\]", null, 4, [["--tw-tracking", ".03em"], ["letter-spacing", ".03em"]]], [".tracking-\\[0\\.04em\\]", null, 4, [["--tw-tracking", ".04em"], ["letter-spacing", ".04em"]]], [".tracking-\\[0\\.06em\\]", null, 4, [["--tw-tracking", ".06em"], ["letter-spacing", ".06em"]]], [".tracking-\\[0\\.08em\\]", null, 4, [["--tw-tracking", ".08em"], ["letter-spacing", ".08em"]]], [".tracking-\\[0\\.09em\\]", null, 4, [["--tw-tracking", ".09em"], ["letter-spacing", ".09em"]]], [".tracking-\\[0\\.22em\\]", null, 4, [["--tw-tracking", ".22em"], ["letter-spacing", ".22em"]]], [".tracking-normal", null, 4, [["--tw-tracking", "var(--tracking-normal)"], ["letter-spacing", "var(--tracking-normal)"]]], [".tracking-wide", null, 4, [["--tw-tracking", "var(--tracking-wide)"], ["letter-spacing", "var(--tracking-wide)"]]], [".\\[overflow-wrap\\:anywhere\\]", null, 4, [["overflow-wrap", "anywhere"]]], [".break-words", null, 4, [["overflow-wrap", "break-word"]]], [".\\[word-break\\:break-word\\]", null, 4, [["word-break", "break-word"]]], [".text-ellipsis", null, 4, [["text-overflow", "ellipsis"]]], [".whitespace-normal", null, 4, [["white-space", "normal"]]], [".whitespace-nowrap", null, 4, [["white-space", "nowrap"]]], [".whitespace-pre", null, 4, [["white-space", "pre"]]], [".whitespace-pre-wrap", null, 4, [["white-space", "pre-wrap"]]], [".\\[tab-size\\:2\\]", null, 4, [["tab-size", "2"]]], [".text-\\[color\\:var\\(--git-muted\\)\\]", null, 4, [["color", "var(--git-muted)"]]], [".text-\\[var\\(--subtext-0\\)\\]", null, 4, [["color", "var(--subtext-0)"]]], [".text-\\[var\\(--text\\)\\]", null, 4, [["color", "var(--text)"]]], [".text-accent", null, 4, [["color", "var(--accent)"]]], [".text-blue", null, 4, [["color", "var(--blue)"]]], [".text-current", null, 4, [["color", "currentColor"]]], [".text-fg", null, 4, [["color", "var(--text)"]]], [".text-green", null, 4, [["color", "var(--green)"]]], [".text-inherit", null, 4, [["color", "inherit"]]], [".text-mauve", null, 4, [["color", "var(--mauve)"]]], [".text-overlay-0", null, 4, [["color", "var(--overlay-0)"]]], [".text-overlay-1", null, 4, [["color", "var(--overlay-1)"]]], [".text-panel-bg", null, 4, [["color", "var(--panel-bg)"]]], [".text-peach", null, 4, [["color", "var(--peach)"]]], [".text-red", null, 4, [["color", "var(--red)"]]], [".text-red\\!", null, 4, [["color", "var(--red)", 1]]], [".text-subtext-0", null, 4, [["color", "var(--subtext-0)"]]], [".text-yellow", null, 4, [["color", "var(--yellow)"]]], [".capitalize", null, 4, [["text-transform", "capitalize"]]], [".normal-case", null, 4, [["text-transform", "none"]]], [".uppercase", null, 4, [["text-transform", "uppercase"]]], [".italic", null, 4, [["font-style", "italic"]]], [".not-italic", null, 4, [["font-style", "normal"]]], [".tabular-nums", null, 4, [["--tw-numeric-spacing", "tabular-nums"], ["font-variant-numeric", "var(--tw-ordinal, ) var(--tw-slashed-zero, ) var(--tw-numeric-figure, ) var(--tw-numeric-spacing, ) var(--tw-numeric-fraction, )"]]], [".line-through", null, 4, [["text-decoration-line", "line-through"]]], [".no-underline", null, 4, [["text-decoration-line", "none"]]], [".underline", null, 4, [["text-decoration-line", "underline"]]], [".opacity-0", null, 4, [["opacity", "0"]]], [".opacity-40", null, 4, [["opacity", ".4"]]], [".opacity-60", null, 4, [["opacity", ".6"]]], [".opacity-70", null, 4, [["opacity", ".7"]]], [".opacity-75", null, 4, [["opacity", ".75"]]], [".opacity-80", null, 4, [["opacity", ".8"]]], [".opacity-100", null, 4, [["opacity", "1"]]], [".opacity-\\[0\\.72\\]", null, 4, [["opacity", ".72"]]], [".shadow", null, 4, [["--tw-shadow", "0 1px 3px 0 var(--tw-shadow-color, #0000001a), 0 1px 2px -1px var(--tw-shadow-color, #0000001a)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_1px_4px_rgba\\(0\\,0\\,0\\,0\\.4\\)\\]", null, 4, [["--tw-shadow", "0 1px 4px var(--tw-shadow-color, #0006)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_2px_8px_rgba\\(0\\,0\\,0\\,0\\.4\\)\\]", null, 4, [["--tw-shadow", "0 2px 8px var(--tw-shadow-color, #0006)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_2px_8px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 2px 8px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_6px_20px_rgba\\(0\\,0\\,0\\,0\\.3\\)\\]", null, 4, [["--tw-shadow", "0 6px 20px var(--tw-shadow-color, #0000004d)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_24px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 8px 24px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_24px_rgba\\(0\\,0\\,0\\,0\\.45\\)\\]", null, 4, [["--tw-shadow", "0 8px 24px var(--tw-shadow-color, #00000073)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_32px_rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["--tw-shadow", "0 8px 32px var(--tw-shadow-color, #00000080)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_32px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 8px 32px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_12px_32px_rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["--tw-shadow", "0 12px 32px var(--tw-shadow-color, #00000080)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_16px_48px_rgba\\(0\\,0\\,0\\,0\\.55\\)\\]", null, 4, [["--tw-shadow", "0 16px 48px var(--tw-shadow-color, #0000008c)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[inset_0_0_24px_var\\(--accent\\)\\]", null, 4, [["--tw-shadow", "inset 0 0 24px var(--tw-shadow-color, var(--accent))"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-lg", null, 4, [["--tw-shadow", "0 10px 15px -3px var(--tw-shadow-color, #0000001a), 0 4px 6px -4px var(--tw-shadow-color, #0000001a)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".ring", null, 4, [["--tw-ring-shadow", "var(--tw-ring-inset, ) 0 0 0 calc(1px + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".\\[box-shadow\\:0_1px_2px_rgba\\(0\\,0\\,0\\,0\\.3\\)\\]", null, 4, [["box-shadow", "0 1px 2px #0000004d"]]], [".\\[box-shadow\\:0_4px_14px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["box-shadow", "0 4px 14px #00000059"]]], [".\\[box-shadow\\:none\\]", null, 4, [["box-shadow", "none"]]], [".\\[outline\\:none\\]", null, 4, [["outline", "none"]]], [".outline, .outline-1", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".outline-2", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "2px"]]], [".outline-accent", null, 4, [["outline-color", "var(--accent)"]]], [".blur", null, 4, [["--tw-blur", "blur(8px)"], ["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".\\!filter", null, 4, [["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )", 1]]], [".\\[filter\\:drop-shadow\\(0_6px_10px_rgba\\(0\\,0\\,0\\,0\\.45\\)\\)\\]", null, 4, [["filter", "drop-shadow(0 6px 10px #00000073)"]]], [".filter", null, 4, [["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".backdrop-blur-xl", null, 4, [["--tw-backdrop-blur", "blur(var(--blur-xl))"], ["-webkit-backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"], ["backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"]]], [".backdrop-saturate-150", null, 4, [["--tw-backdrop-saturate", "saturate(150%)"], ["-webkit-backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"], ["backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"]]], [".transition", null, 4, [["transition-property", "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from, --tw-gradient-via, --tw-gradient-to, opacity, box-shadow, transform, translate, scale, rotate, filter, -webkit-backdrop-filter, backdrop-filter, display, content-visibility, overlay, pointer-events"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".transition-\\[left\\,top\\,width\\,height\\]", null, 4, [["transition-property", "left, top, width, height"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".transition-opacity", null, 4, [["transition-property", "opacity"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".duration-150", null, 4, [["--tw-duration", ".15s"], ["transition-duration", ".15s"]]], [".ease-out", null, 4, [["--tw-ease", "var(--ease-out)"], ["transition-timing-function", "var(--ease-out)"]]], [".outline-none", null, 4, [["--tw-outline-style", "none"], ["outline-style", "none"]]], [".outline-solid", null, 4, [["--tw-outline-style", "solid"], ["outline-style", "solid"]]], [".select-none", null, 4, [["-webkit-user-select", "none"], ["user-select", "none"]]], [".select-text", null, 4, [["-webkit-user-select", "text"], ["user-select", "text"]]], [".\\[--panel-bg\\:var\\(--surface-dim\\)\\]", null, 4, [["--panel-bg", "var(--surface-dim)"]]], [".\\[--picker-bg\\:var\\(--surface-0\\)\\]", null, 4, [["--picker-bg", "var(--surface-0)"]]], [".\\[--radius\\:var\\(--radius-pane\\)\\]", null, 4, [["--radius", "var(--radius-pane)"]]], [".\\[--workspace-tools-bg\\:transparent\\]", null, 4, [["--workspace-tools-bg", "transparent"]]], [".\\[-webkit-box-orient\\:vertical\\]", null, 4, [["-webkit-box-orient", "vertical"]]], [".\\[-webkit-line-clamp\\:3\\]", null, 4, [["-webkit-line-clamp", "3"]]], [".\\[-webkit-touch-callout\\:none\\]", null, 4, [["-webkit-touch-callout", "none"]]], [".\\[background\\:none\\]", null, 4, [["background", "none"]]], [".\\[border-left\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-left", "1px solid var(--git-border)"]]], [".\\[border-top\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-top", "1px solid var(--git-border)"]]], [".\\[border\\:0\\]", null, 4, [["border", "0"]]], [".\\[border\\:none\\]", null, 4, [["border", "none"]]], [".\\[font\\:1\\.15rem\\/1_var\\(--font-mono\\)\\]", null, 4, [["font", "1.15rem/1 var(--font-mono)"]]], [".\\[font\\:1rem\\/1\\.2_var\\(--font-mono\\)\\]", null, 4, [["font", "1rem/1.2 var(--font-mono)"]]], [".\\[font\\:inherit\\]", null, 4, [["font", "inherit"]]], [".\\[transition\\:background_0\\.1s_ease\\]", null, 4, [["transition", "background .1s"]]], [".\\[transition\\:background_0\\.12s_ease\\]", null, 4, [["transition", "background .12s"]]], [".\\[transition\\:background_0\\.15s_ease\\]", null, 4, [["transition", "background .15s"]]], [".\\[transition\\:color_0\\.1s_ease\\,background_0\\.1s_ease\\]", null, 4, [["transition", "color .1s, background .1s"]]], [".\\[transition\\:color_0\\.12s_ease\\,background_0\\.12s_ease\\]", null, 4, [["transition", "color .12s, background .12s"]]], [".\\[transition\\:color_0\\.15s_ease\\]", null, 4, [["transition", "color .15s"]]], [".\\[transition\\:opacity_0\\.12s_ease\\]", null, 4, [["transition", "opacity .12s"]]], [".\\[transition\\:transform_0\\.15s_ease\\,background_0\\.15s_ease\\]", null, 4, [["transition", "transform .15s, background .15s"]]], [".not-has-\\[\\[data-setting-row\\]\\]\\:hidden:not(:has([data-setting-row]))", null, 4, [["display", "none"]]], [".group-focus-within\\:flex:is(:where(.group):focus-within *)", null, 4, [["display", "flex"]]], [".group-focus-within\\/row\\:opacity-100:is(:where(.group\\/row):focus-within *)", null, 4, [["opacity", "1"]]], [".group-hover\\:flex:is(:where(.group):hover *)", null, 4, [["display", "flex"]]], [".group-hover\\:opacity-100:is(:where(.group):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/line\\:opacity-90:is(:where(.group\\/line):hover *)", null, 4, [["opacity", ".9"]]], [".group-hover\\/ph\\:opacity-100:is(:where(.group\\/ph):hover *), .group-hover\\/row\\:opacity-100:is(:where(.group\\/row):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/submenu\\:block:is(:where(.group\\/submenu):hover *)", null, 4, [["display", "block"]]], [".group-hover\\/tab\\:opacity-0:is(:where(.group\\/tab):hover *)", null, 4, [["opacity", "0"]]], [".group-hover\\/tab\\:opacity-100:is(:where(.group\\/tab):hover *)", null, 4, [["opacity", "1"]]], [".group-focus\\/tree\\:ring-1:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-shadow", "var(--tw-ring-inset, ) 0 0 0 calc(1px + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".group-focus\\/tree\\:ring-overlay-1:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-color", "var(--overlay-1)"]]], [".group-focus\\/tree\\:ring-inset:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-inset", "inset"]]], ['.group-aria-checked\\:\\[transform\\:translateX\\(1\\.1rem\\)\\]:is(:where(.group)[aria-checked="true"] *)', null, 4, [["transform", "translateX(1.1rem)"]]], ['.group-aria-checked\\:border-accent:is(:where(.group)[aria-checked="true"] *)', null, 4, [["border-color", "var(--accent)"]]], ['.group-aria-checked\\:bg-accent:is(:where(.group)[aria-checked="true"] *)', null, 4, [["background-color", "var(--accent)"]]], ['.group-aria-checked\\:bg-panel-bg:is(:where(.group)[aria-checked="true"] *)', null, 4, [["background-color", "var(--panel-bg)"]]], ['.group-aria-checked\\:text-accent:is(:where(.group)[aria-checked="true"] *), .group-aria-\\[checked\\=false\\]\\:text-accent:is(:where(.group)[aria-checked="false"] *)', null, 4, [["color", "var(--accent)"]]], [".placeholder\\:text-subtext-0::placeholder", null, 4, [["color", "var(--subtext-0)"]]], [".before\\:absolute:before", null, 4, [["content", "var(--tw-content)"], ["position", "absolute"]]], [".before\\:top-\\[calc\\(0\\.15rem-1px\\)\\]:before", null, 4, [["content", "var(--tw-content)"], ["top", "calc(.15rem - 1px)"]]], [".before\\:left-\\[calc\\(0\\.15rem-1px\\)\\]:before", null, 4, [["content", "var(--tw-content)"], ["left", "calc(.15rem - 1px)"]]], [".before\\:h-\\[0\\.95rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["height", ".95rem"]]], [".before\\:w-\\[0\\.95rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["width", ".95rem"]]], [".before\\:rounded-full:before", null, 4, [["content", "var(--tw-content)"], ["border-radius", "3.40282e38px"]]], [".before\\:bg-fg:before", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--text)"]]], [".before\\:content-\\[\\'\\'\\]:before", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".before\\:\\[transition\\:transform_0\\.12s_ease\\]:before", null, 4, [["content", "var(--tw-content)"], ["transition", "transform .12s"]]], [".after\\:absolute:after", null, 4, [["content", "var(--tw-content)"], ["position", "absolute"]]], [".after\\:inset-0:after", null, 4, [["content", "var(--tw-content)"], ["inset", "0"]]], [".after\\:inset-x-0:after", null, 4, [["content", "var(--tw-content)"], ["inset-inline", "0"]]], [".after\\:-inset-y-2:after", null, 4, [["content", "var(--tw-content)"], ["inset-block", "calc(var(--spacing) * -2)"]]], [".after\\:m-auto:after", null, 4, [["content", "var(--tw-content)"], ["margin", "auto"]]], [".after\\:h-8:after", null, 4, [["content", "var(--tw-content)"], ["height", "calc(var(--spacing) * 8)"]]], [".after\\:h-12:after", null, 4, [["content", "var(--tw-content)"], ["height", "calc(var(--spacing) * 12)"]]], [".after\\:h-\\[3px\\]:after", null, 4, [["content", "var(--tw-content)"], ["height", "3px"]]], [".after\\:w-8:after", null, 4, [["content", "var(--tw-content)"], ["width", "calc(var(--spacing) * 8)"]]], [".after\\:w-\\[3px\\]:after", null, 4, [["content", "var(--tw-content)"], ["width", "3px"]]], [".after\\:rounded-full:after", null, 4, [["content", "var(--tw-content)"], ["border-radius", "3.40282e38px"]]], [".after\\:bg-transparent:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "#0000"]]], [".after\\:content-\\[\\'\\'\\]:after", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".checked\\:border-accent:checked", null, 4, [["border-color", "var(--accent)"]]], [".checked\\:bg-accent:checked", null, 4, [["background-color", "var(--accent)"]]], [".checked\\:before\\:translate-x-\\[1rem\\]:checked:before", null, 4, [["content", "var(--tw-content)"], ["--tw-translate-x", "1rem"], ["translate", "var(--tw-translate-x) var(--tw-translate-y)"]]], [".checked\\:before\\:bg-panel-bg:checked:before", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--panel-bg)"]]], [".focus-within\\:bg-surface-1:focus-within", null, 4, [["background-color", "var(--surface-1)"]]], [".focus-within\\:outline:focus-within, .focus-within\\:outline-1:focus-within", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus-within\\:outline-fg:focus-within", null, 4, [["outline-color", "var(--text)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 12%,transparent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 15%,transparent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]:hover", null, 4, [["background-color", "var(--text)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--text) 10%,var(--panel-bg))"]]], [".hover\\:bg-\\[var\\(--surface-0\\)\\]:hover", null, 4, [["background-color", "var(--surface-0)"]]], [".hover\\:bg-accent:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-overlay-0:hover", null, 4, [["background-color", "var(--overlay-0)"]]], [".hover\\:bg-panel-bg:hover", null, 4, [["background-color", "var(--panel-bg)"]]], [".hover\\:bg-surface-0:hover", null, 4, [["background-color", "var(--surface-0)"]]], [".hover\\:bg-surface-1:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".hover\\:bg-transparent:hover", null, 4, [["background-color", "#0000"]]], [".hover\\:text-accent:hover", null, 4, [["color", "var(--accent)"]]], [".hover\\:text-fg:hover", null, 4, [["color", "var(--text)"]]], [".hover\\:text-inherit:hover", null, 4, [["color", "inherit"]]], [".hover\\:text-overlay-0:hover", null, 4, [["color", "var(--overlay-0)"]]], [".hover\\:text-panel-bg:hover", null, 4, [["color", "var(--panel-bg)"]]], [".hover\\:text-red:hover", null, 4, [["color", "var(--red)"]]], [".hover\\:text-subtext-0:hover", null, 4, [["color", "var(--subtext-0)"]]], [".hover\\:text-yellow:hover", null, 4, [["color", "var(--yellow)"]]], [".hover\\:underline:hover", null, 4, [["text-decoration-line", "underline"]]], [".hover\\:opacity-60:hover", null, 4, [["opacity", ".6"]]], [".hover\\:opacity-100\\!:hover", null, 4, [["opacity", "1", 1]]], [".hover\\:opacity-\\[0\\.85\\]:hover", null, 4, [["opacity", ".85"]]], [".hover\\:brightness-110:hover", null, 4, [["--tw-brightness", "brightness(110%)"], ["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".hover\\:\\[filter\\:brightness\\(1\\.08\\)\\]:hover", null, 4, [["filter", "brightness(1.08)"]]], [".hover\\:after\\:bg-overlay-1:hover:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--overlay-1)"]]], [".focus\\:\\[outline\\:1px_solid_var\\(--accent\\)\\]:focus", null, 4, [["outline", "1px solid var(--accent)"]]], [".focus\\:outline-none:focus", null, 4, [["--tw-outline-style", "none"], ["outline-style", "none"]]], [".focus-visible\\:bg-accent:focus-visible", null, 4, [["background-color", "var(--accent)"]]], [".focus-visible\\:bg-surface-0:focus-visible", null, 4, [["background-color", "var(--surface-0)"]]], [".focus-visible\\:bg-surface-1:focus-visible", null, 4, [["background-color", "var(--surface-1)"]]], [".focus-visible\\:text-accent:focus-visible", null, 4, [["color", "var(--accent)"]]], [".focus-visible\\:text-fg:focus-visible", null, 4, [["color", "var(--text)"]]], [".focus-visible\\:text-panel-bg:focus-visible", null, 4, [["color", "var(--panel-bg)"]]], [".focus-visible\\:text-red:focus-visible", null, 4, [["color", "var(--red)"]]], [".focus-visible\\:text-yellow:focus-visible", null, 4, [["color", "var(--yellow)"]]], [".focus-visible\\:underline:focus-visible", null, 4, [["text-decoration-line", "underline"]]], [".focus-visible\\:opacity-100:focus-visible", null, 4, [["opacity", "1"]]], [".focus-visible\\:\\[outline\\:1px_solid_var\\(--accent\\)\\]:focus-visible", null, 4, [["outline", "1px solid var(--accent)"]]], [".focus-visible\\:\\[outline\\:1px_solid_var\\(--overlay-1\\)\\]:focus-visible", null, 4, [["outline", "1px solid var(--overlay-1)"]]], [".focus-visible\\:\\[outline\\:2px_solid_var\\(--accent\\)\\]:focus-visible", null, 4, [["outline", "2px solid var(--accent)"]]], [".focus-visible\\:outline:focus-visible, .focus-visible\\:outline-1:focus-visible", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus-visible\\:\\[outline-offset\\:-1px\\]:focus-visible", null, 4, [["outline-offset", "-1px"]]], [".focus-visible\\:\\[outline-offset\\:-2px\\]:focus-visible", null, 4, [["outline-offset", "-2px"]]], [".focus-visible\\:\\[outline-offset\\:2px\\]:focus-visible", null, 4, [["outline-offset", "2px"]]], [".focus-visible\\:outline-offset-1:focus-visible", null, 4, [["outline-offset", "1px"]]], [".focus-visible\\:outline-fg:focus-visible", null, 4, [["outline-color", "var(--text)"]]], [".focus-visible\\:after\\:bg-accent:focus-visible:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--accent)"]]], [".active\\:cursor-grabbing:active", null, 4, [["cursor", "grabbing"]]], [".active\\:bg-surface-1:active", null, 4, [["background-color", "var(--surface-1)"]]], [".active\\:text-fg:active", null, 4, [["color", "var(--text)"]]], [".active\\:after\\:bg-accent:active:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--accent)"]]], [".enabled\\:hover\\:bg-surface-1:enabled:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".enabled\\:hover\\:text-fg:enabled:hover", null, 4, [["color", "var(--text)"]]], [".disabled\\:cursor-default:disabled", null, 4, [["cursor", "default"]]], [".disabled\\:cursor-not-allowed:disabled", null, 4, [["cursor", "not-allowed"]]], [".disabled\\:cursor-not-allowed\\!:disabled", null, 4, [["cursor", "not-allowed", 1]]], [".disabled\\:cursor-wait:disabled", null, 4, [["cursor", "wait"]]], [".disabled\\:bg-transparent:disabled", null, 4, [["background-color", "#0000"]]], [".disabled\\:text-fg:disabled", null, 4, [["color", "var(--text)"]]], [".disabled\\:opacity-40:disabled", null, 4, [["opacity", ".4"]]], [".disabled\\:opacity-50:disabled", null, 4, [["opacity", ".5"]]], [".disabled\\:opacity-60:disabled", null, 4, [["opacity", ".6"]]], [".disabled\\:opacity-\\[0\\.45\\]:disabled", null, 4, [["opacity", ".45"]]], [".disabled\\:opacity-\\[0\\.55\\]:disabled", null, 4, [["opacity", ".55"]]], [":where(.app--mac-desktop) .in-\\[\\.app--mac-desktop\\]\\:pl-\\[84px\\]", null, 4, [["padding-left", "84px"]]], [".has-\\[\\:checked\\]\\:bg-surface-0:has(:checked)", null, 4, [["background-color", "var(--surface-0)"]]], [".has-\\[\\:checked\\]\\:text-fg:has(:checked)", null, 4, [["color", "var(--text)"]]], [".has-\\[\\:focus-visible\\]\\:bg-surface-0:has(:focus-visible)", null, 4, [["background-color", "var(--surface-0)"]]], ['.aria-disabled\\:cursor-not-allowed[aria-disabled="true"]', null, 4, [["cursor", "not-allowed"]]], ['.aria-disabled\\:opacity-40[aria-disabled="true"]', null, 4, [["opacity", ".4"]]], ['.aria-expanded\\:bg-surface-1[aria-expanded="true"]', null, 4, [["background-color", "var(--surface-1)"]]], ['.aria-expanded\\:opacity-100[aria-expanded="true"]', null, 4, [["opacity", "1"]]], [".motion-reduce\\:animate-none", ["(prefers-reduced-motion: reduce)"], 4, [["animation", "none"]]], [".max-\\[900px\\]\\:hidden", ["not all and (min-width: 900px)"], 4, [["display", "none"]]], [".max-\\[700px\\]\\:hidden", ["not all and (min-width: 700px)"], 4, [["display", "none"]]], [".max-\\[700px\\]\\:size-11", ["not all and (min-width: 700px)"], 4, [["width", "calc(var(--spacing) * 11)"], ["height", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:h-9", ["not all and (min-width: 700px)"], 4, [["height", "calc(var(--spacing) * 9)"]]], [".max-\\[700px\\]\\:h-12", ["not all and (min-width: 700px)"], 4, [["height", "calc(var(--spacing) * 12)"]]], [".max-\\[700px\\]\\:min-h-11", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:w-24", ["not all and (min-width: 700px)"], 4, [["width", "calc(var(--spacing) * 24)"]]], [".max-\\[700px\\]\\:min-w-11", ["not all and (min-width: 700px)"], 4, [["min-width", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:flex-1", ["not all and (min-width: 700px)"], 4, [["flex", "1"]]], [".max-\\[700px\\]\\:flex-\\[1_1_6rem\\]", ["not all and (min-width: 700px)"], 4, [["flex", "6rem"]]], [".max-\\[700px\\]\\:flex-\\[1_1_100\\%\\]", ["not all and (min-width: 700px)"], 4, [["flex", "100%"]]], [".max-\\[700px\\]\\:basis-56", ["not all and (min-width: 700px)"], 4, [["flex-basis", "calc(var(--spacing) * 56)"]]], [".max-\\[700px\\]\\:basis-full", ["not all and (min-width: 700px)"], 4, [["flex-basis", "100%"]]], [".max-\\[700px\\]\\:flex-wrap", ["not all and (min-width: 700px)"], 4, [["flex-wrap", "wrap"]]], [".max-\\[700px\\]\\:gap-y-2", ["not all and (min-width: 700px)"], 4, [["row-gap", "calc(var(--spacing) * 2)"]]], [".min-\\[701px\\]\\:left-auto", ["(min-width: 701px)"], 4, [["left", "auto"]]], [".min-\\[701px\\]\\:my-\\[3px\\]", ["(min-width: 701px)"], 4, [["margin-block", "3px"]]], [".min-\\[701px\\]\\:block", ["(min-width: 701px)"], 4, [["display", "block"]]], [".min-\\[701px\\]\\:hidden", ["(min-width: 701px)"], 4, [["display", "none"]]], [".min-\\[701px\\]\\:min-h-6", ["(min-width: 701px)"], 4, [["min-height", "calc(var(--spacing) * 6)"]]], [".min-\\[701px\\]\\:w-80", ["(min-width: 701px)"], 4, [["width", "calc(var(--spacing) * 80)"]]], [".min-\\[701px\\]\\:rounded-ui", ["(min-width: 701px)"], 4, [["border-radius", "var(--radius)"]]], [".min-\\[701px\\]\\:px-3", ["(min-width: 701px)"], 4, [["padding-inline", "calc(var(--spacing) * 3)"]]], [".min-\\[701px\\]\\:px-4", ["(min-width: 701px)"], 4, [["padding-inline", "calc(var(--spacing) * 4)"]]], [".min-\\[701px\\]\\:pr-\\[3px\\]", ["(min-width: 701px)"], 4, [["padding-right", "3px"]]], [".min-\\[701px\\]\\:pl-4", ["(min-width: 701px)"], 4, [["padding-left", "calc(var(--spacing) * 4)"]]], [".min-\\[701px\\]\\:pl-\\[13px\\]", ["(min-width: 701px)"], 4, [["padding-left", "13px"]]], [".min-\\[701px\\]\\:text-\\[0\\.62rem\\]", ["(min-width: 701px)"], 4, [["font-size", ".62rem"]]], [".min-\\[701px\\]\\:text-\\[12\\.5px\\]", ["(min-width: 701px)"], 4, [["font-size", "12.5px"]]], [".min-\\[701px\\]\\:text-\\[12px\\]", ["(min-width: 701px)"], 4, [["font-size", "12px"]]], [".min-\\[701px\\]\\:font-medium", ["(min-width: 701px)"], 4, [["--tw-font-weight", "var(--font-weight-medium)"], ["font-weight", "var(--font-weight-medium)"]]], [".min-\\[701px\\]\\:font-semibold", ["(min-width: 701px)"], 4, [["--tw-font-weight", "var(--font-weight-semibold)"], ["font-weight", "var(--font-weight-semibold)"]]], [".min-\\[701px\\]\\:tracking-\\[0\\.045em\\]", ["(min-width: 701px)"], 4, [["--tw-tracking", ".045em"], ["letter-spacing", ".045em"]]], [".min-\\[701px\\]\\:text-subtext-0", ["(min-width: 701px)"], 4, [["color", "var(--subtext-0)"]]], [".min-\\[701px\\]\\:uppercase", ["(min-width: 701px)"], 4, [["text-transform", "uppercase"]]], [".min-\\[900px\\]\\:inline", ["(min-width: 900px)"], 4, [["display", "inline"]]], [".\\@max-\\[460px\\]\\:mx-1", ["not (min-width: 460px)"], 4, [["margin-inline", "var(--spacing)"]]], [".\\@max-\\[460px\\]\\:hidden", ["not (min-width: 460px)"], 4, [["display", "none"]]], [".\\@min-\\[461px\\]\\:flex", ["(min-width: 461px)"], 4, [["display", "flex"]]], [".pointer-coarse\\:opacity-100", ["(pointer: coarse)"], 4, [["opacity", "1"]]], [".max-\\[700px\\]\\:\\[\\&_button\\]\\:min-h-11 button", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".\\[\\&_pre\\]\\:m-\\[0\\.2rem_0_0\\.3rem_1\\.2rem\\] pre", null, 4, [["margin", ".2rem 0 .3rem 1.2rem"]]], [".\\[\\&_pre\\]\\:max-h-72 pre", null, 4, [["max-height", "calc(var(--spacing) * 72)"]]], [".\\[\\&_pre\\]\\:overflow-auto pre", null, 4, [["overflow", "auto"]]], [".\\[\\&_pre\\]\\:rounded-ui pre", null, 4, [["border-radius", "var(--radius)"]]], [".\\[\\&_pre\\]\\:bg-surface-0 pre", null, 4, [["background-color", "var(--surface-0)"]]], [".\\[\\&_pre\\]\\:p-2 pre", null, 4, [["padding", "calc(var(--spacing) * 2)"]]], [".\\[\\&_pre\\]\\:text-\\[0\\.78rem\\] pre", null, 4, [["font-size", ".78rem"]]], [".\\[\\&_pre\\]\\:\\[overflow-wrap\\:anywhere\\] pre", null, 4, [["overflow-wrap", "anywhere"]]], [".\\[\\&_pre\\]\\:whitespace-pre-wrap pre", null, 4, [["white-space", "pre-wrap"]]], [".\\[\\&_pre\\]\\:text-fg pre, .\\[\\&_strong\\]\\:text-fg strong", null, 4, [["color", "var(--text)"]]], [".\\[\\&_summary\\]\\:cursor-pointer summary", null, 4, [["cursor", "pointer"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:bg-surface-1:hover:not(:disabled)", null, 4, [["background-color", "var(--surface-1)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-accent:hover:not(:disabled)", null, 4, [["color", "var(--accent)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-fg:hover:not(:disabled)", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-red:hover:not(:disabled)", null, 4, [["color", "var(--red)"]]], [".\\[\\&\\:not\\(\\:has\\(\\[data-setting-row\\]\\)\\)\\>\\[data-none\\]\\]\\:block:not(:has([data-setting-row])) > [data-none]", null, 4, [["display", "block"]]], [".\\[\\&\\>\\*\\]\\:min-h-0 > *", null, 4, [["min-height", "0"]]], [".\\[\\&\\>\\*\\]\\:min-w-0 > *", null, 4, [["min-width", "0"]]], [".\\[\\&\\>\\*\\]\\:flex-1 > *", null, 4, [["flex", "1"]]], [".\\[\\&\\>\\*\\]\\:shrink-0 > *", null, 4, [["flex-shrink", "0"]]], [".\\[\\&\\>li\\]\\:text-\\[0\\.85rem\\] > li", null, 4, [["font-size", ".85rem"]]], [".\\[\\&\\>li\\]\\:leading-\\[1\\.5\\] > li", null, 4, [["--tw-leading", "1.5"], ["line-height", "1.5"]]], [".\\[\\&\\>li\\]\\:text-fg > li", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\>summary\\]\\:flex > summary", null, 4, [["display", "flex"]]], [".\\[\\&\\>summary\\]\\:cursor-pointer > summary", null, 4, [["cursor", "pointer"]]], [".\\[\\&\\>summary\\]\\:list-none > summary", null, 4, [["list-style-type", "none"]]], [".\\[\\&\\>summary\\]\\:items-center > summary", null, 4, [["align-items", "center"]]], [".\\[\\&\\>summary\\]\\:gap-\\[0\\.4rem\\] > summary", null, 4, [["gap", ".4rem"]]], [".\\[\\&\\>summary\\]\\:rounded-ui > summary", null, 4, [["border-radius", "var(--radius)"]]], [".\\[\\&\\>summary\\]\\:px-\\[0\\.4rem\\] > summary", null, 4, [["padding-inline", ".4rem"]]], [".\\[\\&\\>summary\\]\\:py-\\[0\\.25rem\\] > summary", null, 4, [["padding-block", ".25rem"]]], [".\\[\\&\\>summary\\]\\:select-none > summary", null, 4, [["-webkit-user-select", "none"], ["user-select", "none"]]], [".\\[\\&\\>summary\\]\\:before\\:inline-block > summary:before", null, 4, [["content", "var(--tw-content)"], ["display", "inline-block"]]], [".\\[\\&\\>summary\\]\\:before\\:size-\\[0\\.4rem\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["width", ".4rem"], ["height", ".4rem"]]], [".\\[\\&\\>summary\\]\\:before\\:shrink-0 > summary:before", null, 4, [["content", "var(--tw-content)"], ["flex-shrink", "0"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[transform\\:rotate\\(-45deg\\)\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transform", "rotate(-45deg)"]]], [".\\[\\&\\>summary\\]\\:before\\:content-\\[\\'\\'\\] > summary:before", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[border-bottom\\:1\\.3px_solid_currentColor\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["border-bottom", "1.3px solid"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[border-right\\:1\\.3px_solid_currentColor\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["border-right", "1.3px solid"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[transition\\:transform_0\\.15s_ease\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transition", "transform .15s"]]], [".\\[\\&\\>summary\\:hover\\]\\:bg-surface-1 > summary:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".\\[\\&\\>summary\\:hover\\]\\:text-fg > summary:hover", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\[open\\]\\>summary\\]\\:before\\:\\[transform\\:rotate\\(45deg\\)\\][open] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transform", "rotate(45deg)"]]], [".app--mobile .\\[\\.app--mobile_\\&\\]\\:min-h-11", null, 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".app--mobile .\\[\\.app--mobile_\\&\\]\\:min-h-\\[44px\\]", null, 4, [["min-height", "44px"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-h-11", ["(max-width: 460px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-h-\\[2\\.5rem\\]", ["(max-width: 460px)"], 4, [["min-height", "2.5rem"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-\\[1_1_100\\%\\]", ["(max-width: 460px)"], 4, [["flex", "100%"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:grid-cols-\\[1fr\\]", ["(max-width: 460px)"], 4, [["grid-template-columns", "1fr"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-col", ["(max-width: 460px)"], 4, [["flex-direction", "column"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:items-start", ["(max-width: 460px)"], 4, [["align-items", "flex-start"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:\\[border-right\\:none\\]", ["(max-width: 460px)"], 4, [["border-right", "none"]]], [".\\[\\@container\\(max-width\\:700px\\)\\]\\:ml-\\[5\\.2rem\\]", ["(max-width: 700px)"], 4, [["margin-left", "5.2rem"]]], [".\\[\\@container\\(max-width\\:700px\\)\\]\\:grid-cols-\\[2\\.1rem_2\\.1rem_0\\.8rem_minmax\\(0\\,1fr\\)\\]", ["(max-width: 700px)"], 4, [["grid-template-columns", "2.1rem 2.1rem .8rem minmax(0, 1fr)"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:opacity-60", ["(hover: none)"], 4, [["opacity", ".6"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:opacity-100", ["(hover: none)"], 4, [["opacity", "1"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:h-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["height", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:min-h-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["min-height", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:w-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["width", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:min-w-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["min-width", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:px-\\[0\\.65rem\\]", ["(max-width: 700px)"], 4, [["padding-inline", ".65rem"]]], ["div:hover > .\\[div\\:hover\\>\\&\\]\\:opacity-100", null, 4, [["opacity", "1"]]], [":root", null, 1e3, [["color-scheme", "dark"], ["--scrollbar-size", "6px"], ["--accent", "#c8c8c8"], ["--panel-bg", "#161616"], ["--surface-0", "#262626"], ["--surface-1", "#333"], ["--surface-dim", "#1c1c1c"], ["--backdrop", "#050505"], ["--overlay-0", "#3a3a3a"], ["--overlay-1", "#9b9b9b"], ["--text", "#d8d8d8"], ["--subtext-0", "#9b9b9b"], ["--mauve", "#a993c9"], ["--green", "#7fb685"], ["--yellow", "#d3b46a"], ["--red", "#df8c8c"], ["--blue", "#7aa2d7"], ["--teal", "#7fb8b8"], ["--peach", "#d39a6a"], ["--bg", "var(--panel-bg)"], ["--surface", "var(--surface-0)"], ["--surface-alt", "var(--surface-1)"], ["--border", "var(--overlay-0)"], ["--muted", "var(--subtext-0)"], ["--danger", "var(--red)"], ["--radius", "8px"], ["--radius-pane", "8px"], ["accent-color", "var(--accent)"], ["--font-ui", '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'], ["--font-mono", `ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono",
    monospace`], ["font-family", "var(--font-ui)"]]], ["code, pre, kbd, samp", null, 1e3, [["font-family", "var(--font-mono)"]]], ["*", null, 1e3, [["box-sizing", "border-box"]]], ["html, body, #root", null, 1e3, [["height", "100%"], ["margin", "0"]]], ["html", null, 1e3, [["overscroll-behavior", "none"], ["--shell-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--shell-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--shell-bg", "color-mix(in srgb, var(--panel-bg) 86%, transparent)"]]], ["html", null, 1e3, [["--backdrop-bg", "var(--backdrop)"], ["--card-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--backdrop-bg", "var(--backdrop)"]]], ["html[data-glass]", null, 1e3, [["--backdrop-bg", "color-mix(in srgb, var(--backdrop) 86%, transparent)"]]], ["html[data-glass]", null, 1e3, [["--card-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--card-bg", "color-mix(in srgb, var(--panel-bg) 86%, transparent)"]]], ['body:has(.app--cards, .app--mobile), .app--cards .dock-area:has([data-testid="split-canvas"]:not([data-split="0"]))', null, 1e3, [["background", "var(--backdrop-bg)"]]], ["body", null, 1e3, [["background", "var(--shell-bg)"], ["color", "var(--text)"], ["overscroll-behavior", "none"], ["-webkit-tap-highlight-color", "transparent"], ["line-height", "1.3"]]], [".app", null, 1e3, [["flex-direction", "column"], ["height", "100dvh"], ["display", "flex"]]], [".app--mobile", null, 1e3, [["inset", "var(--visible-top, 0px) 0 auto 0"], ["height", "var(--visible-height, 100dvh)"], ["position", "fixed"]]], [".mobile-drawer-backdrop", null, 1e3, [["animation", ".15s ease-out mobile-fade"]]], [".mobile-drawer--left", null, 1e3, [["animation", ".2s cubic-bezier(.2, .8, .2, 1) mobile-slide-left"]]], [".mobile-drawer--right", null, 1e3, [["animation", ".2s cubic-bezier(.2, .8, .2, 1) mobile-slide-right"]]], [".mobile-sheet", null, 1e3, [["animation", ".22s cubic-bezier(.2, .8, .2, 1) mobile-rise"]]], [".mobile-drawer-backdrop, .mobile-drawer, .mobile-sheet", ["(prefers-reduced-motion: reduce)"], 1e3, [["animation", "none"]]], [".layout-drawer", null, 1e3, [["transform", "translateX(var(--float-hide, 0))"], ["transition", "transform .18s"]]], [".layout-drawer:hover, .layout-drawer:focus-within", null, 1e3, [["--float-hide", "0px"]]], [".dockview-theme-perch", null, 1e3, [["--dv-color-abyss-dark", "var(--panel-bg)"], ["--dv-color-abyss", "var(--surface-0)"], ["--dv-color-abyss-light", "var(--surface-1)"], ["--dv-color-abyss-lighter", "var(--overlay-0)"], ["--dv-color-abyss-accent", "var(--accent)"], ["--dv-color-abyss-primary-text", "var(--text)"], ["--dv-color-abyss-secondary-text", "var(--subtext-0)"], ["--dv-group-view-background-color", "var(--panel-bg)"], ["--dv-tabs-and-actions-container-background-color", "var(--surface-0)"], ["--dv-activegroup-visiblepanel-tab-background-color", "var(--panel-bg)"], ["--dv-activegroup-hiddenpanel-tab-background-color", "var(--surface-0)"], ["--dv-inactivegroup-visiblepanel-tab-background-color", "var(--panel-bg)"], ["--dv-inactivegroup-hiddenpanel-tab-background-color", "var(--surface-0)"], ["--dv-tab-divider-color", "var(--overlay-0)"], ["--dv-activegroup-visiblepanel-tab-color", "var(--text)"], ["--dv-activegroup-hiddenpanel-tab-color", "var(--subtext-0)"], ["--dv-inactivegroup-visiblepanel-tab-color", "var(--subtext-0)"], ["--dv-inactivegroup-hiddenpanel-tab-color", "var(--subtext-0)"], ["--dv-separator-border", "var(--overlay-0)"], ["--dv-paneview-header-border-color", "var(--overlay-0)"], ["--dv-tabs-and-actions-container-font-size", ".82rem"], ["--dv-tabs-and-actions-container-height", "2.1rem"]]], [".dockview-theme-perch .dv-tabs-and-actions-container", null, 1e3, [["z-index", "1"], ["position", "relative"]]], [".pane-tab", null, 1e3, [["align-items", "center"], ["width", "100%"], ["height", "100%"], ["display", "flex"]]], [".pane-tab__agent-badge", null, 1e3, [["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["flex-shrink", "0"], ["margin-right", ".4rem"], ["font-size", ".78em"]]], ['.pane-tab[data-testid="pane-tab-chat"] .dv-default-tab-action', null, 1e3, [["display", "none"]]], [".dockview-group-action", null, 1e3, [["border-radius", "var(--radius)"], ["width", "1.5rem"], ["height", "1.5rem"], ["color", "var(--subtext-0)"], ["cursor", "pointer"], ["background", "none"], ["border", "none"], ["justify-content", "center"], ["align-self", "center"], ["align-items", "center"], ["margin", "0 .15rem"], ["font-size", "1rem"], ["line-height", "1"], ["transition", "color .1s, background .1s"], ["display", "flex"]]], [".dockview-group-action:hover", null, 1e3, [["color", "var(--text)"], ["background", "var(--surface-1)"]]], [".dockview-theme-perch .dv-view-container > .dv-view:has(.dv-inactive-group)", ["(max-width: 700px)"], 1e3, [["display", "none"]]], [".dockview-theme-perch .dv-view-container > .dv-view:has(.dv-active-group)", ["(max-width: 700px)"], 1e3, [["width", "100%", 1], ["left", "0", 1]]], [".chat", null, 1e3, [["isolation", "isolate"], ["flex-direction", "column"], ["flex", "1"], ["height", "100%"], ["min-height", "0"], ["display", "flex"]]], [".message__markdown p", null, 1e3, [["margin", "0 0 .5em"]]], [".message__markdown p:last-child", null, 1e3, [["margin-bottom", "0"]]], [".message__markdown h1, .message__markdown h2, .message__markdown h3, .message__markdown h4", null, 1e3, [["margin", ".6em 0 .3em"], ["line-height", "1.25"]]], [".message__markdown h1", null, 1e3, [["font-size", "1.25em"]]], [".message__markdown h2", null, 1e3, [["font-size", "1.12em"]]], [".message__markdown h3", null, 1e3, [["font-size", "1em"]]], [".message__markdown > * + *", null, 1e3, [["margin-top", ".5em"]]], [".message__markdown table, .md-table", null, 1e3, [["border-collapse", "separate"], ["border-spacing", "0"], ["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["max-width", "100%"], ["margin", ".5em 0"], ["font-size", ".92em"], ["display", "block"], ["overflow-x", "auto"]]], [".md-table", null, 1e3, [["width", "100%"], ["margin", "0"], ["display", "table"]]], [".message__markdown th, .message__markdown td, .md-table th, .md-table td", null, 1e3, [["text-align", "left"], ["vertical-align", "top"], ["border-bottom", "1px solid var(--surface-1)"], ["padding", ".35em .75em"]]], [".message__markdown th, .md-table th", null, 1e3, [["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["background", "var(--surface-1)"], ["font-weight", "600"]]], [".message__markdown tbody tr:last-child td, .md-table tbody tr:last-child td", null, 1e3, [["border-bottom", "0"]]], [".message__markdown tbody tr:hover td, .md-table tbody tr:hover td", null, 1e3, [["background", "var(--surface-1)"]]], [".md-table caption", null, 1e3, [["text-align", "left"], ["color", "var(--subtext-0)"], ["padding", ".4em .75em"]]], [".md-code", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["overflow", "hidden"]]], [".md-code__bar", null, 1e3, [["color", "var(--subtext-0)"], ["background", "var(--surface-1)"], ["justify-content", "space-between"], ["align-items", "center"], ["padding", ".1rem .4rem .1rem .75rem"], ["font-size", ".75em"], ["display", "flex"]]], [".message__markdown .md-code pre", null, 1e3, [["background", "none"], ["border-radius", "0"], ["margin", "0"]]], [".hl-keyword", null, 1e3, [["color", "var(--mauve)"]]], [".hl-string", null, 1e3, [["color", "var(--green)"]]], [".hl-number", null, 1e3, [["color", "var(--peach)"]]], [".hl-function", null, 1e3, [["color", "var(--blue)"]]], [".hl-type", null, 1e3, [["color", "var(--yellow)"]]], [".hl-tag", null, 1e3, [["color", "var(--teal)"]]], [".hl-comment", null, 1e3, [["color", "var(--overlay-1)"], ["font-style", "italic"]]], [".message__markdown ul, .message__markdown ol", null, 1e3, [["margin", ".3em 0 .5em 1.3em"], ["padding", "0"]]], [".message__markdown li", null, 1e3, [["margin-bottom", ".2em"]]], [".message__markdown code", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", ".25rem"], ["padding", ".1em .35em"], ["font-family", "ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace"], ["font-size", ".88em"]]], [".message__markdown pre", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["margin", ".4em 0"], ["padding", ".6rem .75rem"], ["position", "relative"], ["overflow-x", "auto"]]], [".message__markdown pre code", null, 1e3, [["background", "none"], ["border", "none"], ["padding", "0"], ["font-size", ".85em"]]], [".message__markdown a", null, 1e3, [["color", "var(--accent)"], ["text-decoration", "underline"]]], [".message__markdown blockquote", null, 1e3, [["border-left", "3px solid var(--overlay-0)"], ["color", "var(--subtext-0)"], ["margin", ".4em 0"], ["padding", ".1em .6em"]]], [".message__markdown hr", null, 1e3, [["border", "none"], ["border-top", "1px solid var(--overlay-0)"], ["margin", ".75em 0"]]], [".file-markdown", null, 1e3, [["overflow-wrap", "anywhere"]]], [".file-markdown img", null, 1e3, [["max-width", "100%"]]], [".file-markdown table", null, 1e3, [["border-collapse", "collapse"], ["margin", ".4em 0"], ["display", "block"], ["overflow-x", "auto"]]], [".file-markdown th, .file-markdown td", null, 1e3, [["border", "1px solid var(--overlay-0)"], ["padding", ".2em .5em"]]], [".file-markdown .md-placeholder", null, 1e3, [["color", "var(--subtext-0)"], ["border", "1px dashed var(--overlay-0)"], ["border-radius", ".25rem"], ["padding", ".05em .35em"], ["font-size", ".9em"]]], [".terminal", null, 1e3, [["min-width", "0"], ["min-height", "0"], ["padding", "var(--terminal-padding, 0)"], ["opacity", "var(--terminal-opacity, 1)"], ["flex", "1"], ["display", "flex"], ["position", "relative"]]], [".terminal__surface", null, 1e3, [["flex", "1"], ["min-width", "0"], ["min-height", "0"], ["overflow", "hidden"]]], [".terminal__surface .xterm", null, 1e3, [["height", "100%"]]], [".terminal__surface .xterm:not(.allow-transparency) .xterm-viewport", null, 1e3, [["background-color", "#0000"]]], [".terminal__surface .xterm-scrollable-element", null, 1e3, [["position", "static", 1]]], [".terminal__surface .xterm-decoration-overview-ruler, .no-pane-scrollbars .terminal__surface .xterm-scrollable-element > .xterm-scrollbar", null, 1e3, [["display", "none"]]], [".terminal--persistent", null, 1e3, [["flex-direction", "column"]]], [".terminal__toolbar", null, 1e3, [["color", "var(--subtext-0)"], ["align-items", "center"], ["gap", ".5rem"], ["padding", ".25rem 1.5rem .25rem .5rem"], ["font-size", ".8rem"], ["display", "flex"]]], [".terminal__toolbar button", null, 1e3, [["border-radius", "var(--radius)"], ["min-height", "32px"], ["color", "var(--text)"], ["background", "var(--surface-0)"], ["border", "0"], ["padding", ".25rem .5rem"]]], [".terminal__toolbar--overlay", null, 1e3, [["z-index", "2"], ["border-radius", "var(--radius)"], ["background", "var(--surface-1)"], ["padding", ".2rem .3rem .2rem .6rem"], ["position", "absolute"], ["top", ".4rem"], ["right", ".9rem"], ["box-shadow", "0 2px 8px #00000040"]]], [".terminal__connection", null, 1e3, [["margin-right", "auto"]]], [".terminal__toolbar button:disabled", null, 1e3, [["opacity", ".5"]]], [".terminal__notice", null, 1e3, [["color", "var(--subtext-0)"], ["padding", ".75rem"], ["font-size", ".85rem"]]], [".app--mobile .terminal__toolbar button", null, 1e3, [["min-height", "44px"]]], [".app--mobile .terminal__connection", null, 1e3, [["display", "none"]]], [".app--mobile .terminal__toolbar", null, 1e3, [["padding-right", ".5rem"]]], [".terminal__exited", null, 1e3, [["background", "var(--surface-1)"], ["border-radius", "var(--radius)"], ["color", "var(--subtext-0)"], ["padding", ".35rem .75rem"], ["font-size", ".85rem"], ["position", "absolute"], ["bottom", ".75rem"], ["left", "50%"], ["transform", "translateX(-50%)"]]], [".terminal__exited--cli", null, 1e3, [["background", "var(--panel-bg)"], ["flex-direction", "column"], ["align-items", "center"], ["gap", ".6rem"], ["padding", ".9rem 1.1rem"], ["display", "flex"], ["top", "50%"], ["bottom", "auto"], ["transform", "translate(-50%, -50%)"], ["box-shadow", "0 6px 24px #00000059"]]], [".terminal__exited-actions", null, 1e3, [["gap", ".5rem"], ["display", "flex"]]], [".terminal__cli-error", null, 1e3, [["background", "var(--red)"], ["position", "absolute"], ["bottom", ".75rem"], ["left", "50%"], ["transform", "translateX(-50%)"]]], [".terminal__cli-error", null, 1e3, [["background", "color-mix(in srgb, var(--red) 20%, var(--panel-bg))"]]], [".terminal__cli-error", null, 1e3, [["border-radius", "var(--radius)"], ["color", "var(--red)"], ["text-align", "center"], ["white-space", "pre-wrap"], ["word-break", "break-word"], ["max-width", "90%"], ["padding", ".35rem .75rem"], ["font-size", ".85rem"]]], [".mobile-pane-shell__content > .chat, .mobile-pane-shell__content > .terminal, .mobile-pane-shell__content > .workspace-files, .mobile-pane-shell__content > .workspace-git", null, 1e3, [["flex", "1"], ["width", "100%"], ["min-width", "0"], ["height", "100%"], ["min-height", "0"]]], [".terminal__host", null, 1e3, [["width", "100%"], ["height", "100%"], ["overflow", "hidden"]]], [".workspace-git", null, 1e3, [["--git-border", "var(--overlay-0)"]]], [".workspace-git", null, 1e3, [["--git-border", "color-mix(in srgb, var(--overlay-0) 72%, transparent)"]]], [".workspace-git", null, 1e3, [["--git-muted", "var(--subtext-0)"], ["width", "100%"], ["min-width", "0"], ["height", "100%"], ["min-height", "0"], ["color", "var(--text)"], ["background", "var(--workspace-tools-bg, var(--panel-bg))"], ["flex-direction", "column"], ["font-size", ".78rem"], ["display", "flex"], ["position", "relative"], ["overflow", "hidden"], ["container-type", "inline-size"]]], [".workspace-git button, .workspace-git input, .workspace-git textarea", null, 1e3, [["font", "inherit"]]], [".workspace-git button", null, 1e3, [["cursor", "pointer"]]], ['.workspace-git button:focus-visible, .workspace-git input:focus-visible, .workspace-git textarea:focus-visible, .workspace-git [role="button"]:focus-visible', null, 1e3, [["outline", "2px solid var(--accent)"], ["outline-offset", "1px"]]], [".workspace-git__diff", null, 1e3, [["container-type", "inline-size"]]], [".workspace-git__line-comment-thread", null, 1e3, [["max-width", "max(0px, min(42rem, 100cqi - 6.9rem))"], ["position", "sticky"], ["left", "0"]]], [".workspace-git__comment-composer", null, 1e3, [["max-width", "max(0px, 100cqi - 1.4rem)"], ["position", "sticky"], ["left", "0"]]], [".workspace-git__line-comment-thread", ["(max-width: 700px)"], 1e3, [["max-width", "max(0px, 100cqi - 5.6rem)"]]], [".dockview-group-action--split-session", null, 1e3, [["font-size", "13px"]]], [".session-split-popover", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["background", "var(--surface-1)"], ["border-radius", "var(--radius)"], ["box-shadow", "0 8px 24px rgba(0, 0, 0, 0.45)"], ["padding", "4px"], ["font-size", "12.5px"], ["color", "var(--text)"], ["overflow", "hidden"]]], [".session-split-popover__header", null, 1e3, [["padding", "6px 8px 4px"], ["font-size", "11px"], ["text-transform", "uppercase"], ["letter-spacing", "0.04em"], ["color", "var(--subtext-0)"]]], [".session-split-popover__empty", null, 1e3, [["padding", "8px"], ["color", "var(--subtext-0)"]]], [".session-split-popover__list", null, 1e3, [["overflow-y", "auto"]]], [".session-split-popover__item", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["align-items", "flex-start"], ["gap", "1px"], ["width", "100%"], ["padding", "6px 8px"], ["border", "none"], ["border-radius", "4px"], ["background", "transparent"], ["color", "inherit"], ["text-align", "left"], ["cursor", "grab"]]], [".session-split-popover__item:hover", null, 1e3, [["background", "var(--surface-0)"]]], [".session-split-popover__item-title", null, 1e3, [["font-weight", "500"], ["white-space", "nowrap"], ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["max-width", "100%"]]], [".session-split-popover__item-cwd", null, 1e3, [["font-size", "11px"], ["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["max-width", "100%"]]], [".session-split-popover__item-badge", null, 1e3, [["align-self", "flex-end"], ["font-size", "10px"], ["color", "var(--accent)"], ["margin-top", "-14px"]]], [".inactive-session-pane", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["align-items", "center"], ["justify-content", "center"], ["gap", "10px"], ["height", "100%"], ["padding", "24px"], ["text-align", "center"], ["color", "var(--subtext-0)"]]], [".inactive-session-pane__title", null, 1e3, [["font-size", "14px"], ["font-weight", "500"], ["color", "var(--text)"]]], [".inactive-session-pane__cwd", null, 1e3, [["font-size", "12px"], ["color", "var(--subtext-0)"], ["word-break", "break-all"]]], [".inactive-session-pane__note", null, 1e3, [["font-size", "12px"], ["max-width", "320px"], ["line-height", "1.5"]]], [".inactive-session-pane__switch", null, 1e3, [["margin-top", "4px"], ["padding", "6px 14px"], ["border-radius", "var(--radius)"], ["border", "0"], ["background", "var(--surface-0)"], ["color", "var(--text)"], ["cursor", "pointer"], ["font-size", "12.5px"]]], [".inactive-session-pane__switch:hover", null, 1e3, [["background", "var(--surface-1)"]]]], skipped: { "@supports evaluated false": 2, "@keyframes": 9 }, digest: "5791164bcd0961ec" };
//! The app's compiled stylesheet as a table (`build.mjs` writes it from Vite + Tailwind's output and bundles it as
//! `virtual:perch-css-table`), parsed once on first use.
const ml = globalThis[Symbol.for("perch.styleSheets")] ??= /* @__PURE__ */ new Map();
let ai = null;
function Tp() {
  return ai || (ai = fl.digest && ml.get(fl.digest) || new Pb(fl), fl.digest && !ml.has(fl.digest) && (ml.size >= 4 && ml.delete(ml.keys().next().value), ml.set(fl.digest, ai)), ai);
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
gb((n, a) => Tp().readsStateAbove(n, a));
let da = bl.NoEventPriority;
function Vv(n, a) {
  const i = /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)]);
  for (const r of i) {
    if (r === "children") continue;
    const s = n[r], c = a[r];
    if (!(s === c || typeof s == "function" && typeof c == "function") && !(r === "style" && s && c && typeof s == "object" && typeof c == "object" && [.../* @__PURE__ */ new Set([...Object.keys(s), ...Object.keys(c)])].every((d) => s[d] === c[d])))
      return !0;
  }
  return !1;
}
const Kv = (n) => !n.props.disabled && (/^(button|input|select|textarea)$/.test(n.tagName) || n.tagName === "a" && n.props.href != null || n.props.tabIndex != null);
function hm(n, a) {
  for (const i of mb(a.dangerouslySetInnerHTML?.__html, n.ownerDocument) ?? []) n.appendChild(i);
  return n;
}
const Cp = {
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
  createInstance: (n, a, i) => hm(new se(n, a, i.ownerDocument), a),
  createTextInstance: (n, a) => new ls(n),
  appendInitialChild: (n, a) => {
    n.appendChild(a);
  },
  // `autoFocus` focuses the element once it is in the tree, as React DOM does.
  finalizeInitialChildren: (n, a, i) => !!i.autoFocus,
  shouldSetTextContent: () => !1,
  appendChild: (n, a) => {
    n.appendChild(a);
  },
  appendChildToContainer: (n, a) => {
    n.appendChild(a);
  },
  insertBefore: (n, a, i) => {
    n.insertBefore(a, i);
  },
  insertInContainerBefore: (n, a, i) => {
    n.insertBefore(a, i);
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
  commitUpdate: (n, a, i, r) => {
    if (n.props = r, n.inline) for (const s of Object.keys(n.inline)) i.style?.[s] !== r.style?.[s] && delete n.inline[s];
    if (i.dangerouslySetInnerHTML?.__html !== r.dangerouslySetInnerHTML?.__html) {
      for (const s of [...n.childNodes]) n.removeChild(s);
      hm(n, r);
    }
    i.open !== r.open && delete n.opened, Vv(i, r) && n.touch();
  },
  commitTextUpdate: (n, a, i) => {
    n.data = String(i);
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
    da = n;
  },
  getCurrentUpdatePriority: () => da,
  resolveUpdatePriority: () => da !== bl.NoEventPriority ? da : bl.DefaultEventPriority,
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
let Se = fp(Cp), yc = 0;
function gm() {
  Se.isAlreadyRendering() && (Hb.unstable_recoverFromCut?.(), Se = fp(Cp), yc += 1, da = bl.NoEventPriority);
}
const yi = (n, a, i = null) => Se.createPortal(n, a, null, i), Qv = {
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
  scroll: "onScroll",
  paste: "onPaste",
  drop: "onDrop"
}, bm = (n, a) => ({
  files: n,
  items: n.map((i) => ({ kind: "file", type: i.type, getAsFile: () => i })),
  types: [...n.length ? ["Files"] : [], ...a ? ["text/plain"] : []],
  getData: (i) => /^text(\/plain)?$/i.test(i) ? a : ""
}), Xv = /* @__PURE__ */ new Set(["click", "dblclick", "mousedown", "mouseup"]), Zv = /* @__PURE__ */ new Set(["button", "input", "select", "textarea", "fieldset"]), Jv = (n) => {
  for (let a = n; a instanceof se; a = a.parentNode) if (a.props.disabled && Zv.has(a.tagName)) return !0;
  return !1;
};
class vm {
  constructor(a, i, r) {
    Object.assign(this, { clientX: 0, clientY: 0, button: 0, buttons: 0, pointerType: "mouse", key: "", code: "", shiftKey: !1, metaKey: !1, ctrlKey: !1, altKey: !1, repeat: !1, isComposing: !1, keyCode: 0 }, i), this.type = a, this.target = r, this.currentTarget = null, this.defaultPrevented = !1, this.propagationStopped = !1, this.timeStamp = Date.now();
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
function ia(n, a, i) {
  a.currentTarget = n;
  for (const { type: r, listener: s, capture: c } of [...n.listeners ?? []])
    r === a.type && c === i && s.call(n, a);
  if (n instanceof se) {
    const r = Qv[a.type], s = r && n.props[i ? `${r}Capture` : r];
    typeof s == "function" && s(a);
  }
}
function o_(n, a, i = {}) {
  const { document: r, window: s, globals: c } = xb(n), f = new se("div", { id: "root", style: i.container ?? {} }, r);
  r.body.appendChild(f);
  const d = [];
  let p = null;
  const b = () => [r, s].map((h) => h.listeners.map((x) => `${x.type}:${x.capture}`).sort().join(",")).join("|");
  let y = "";
  const g = {}, v = `m${Math.random().toString(36).slice(2, 10)}:`;
  let k = 0, T = -1;
  r.measureKey = (h) => v + h.id, r.stale = () => T !== k, r.computed = (h) => {
    if (!g.cascade || !g.top) return null;
    const x = [];
    for (let S = h; S instanceof se && S !== r.body; S = S.parentNode) x.unshift(S);
    let N = g.top;
    for (const S of x) N = g.cascade.compute(S, N);
    return N.values;
  };
  const z = () => (k += 1, p = Yv(r, n, Tp(), g, i.names), y = b(), n.render?.(p), p);
  gm();
  const M = yc, G = () => (gm(), M === yc), E = () => {
    G() && (Se.flushPassiveEffects(), Se.flushSyncWork(), b() !== y && (y = b(), p.document_events = zp(r)));
  };
  r.afterCommit = z, r.chooseFiles = (h) => {
    h.props.disabled || Promise.resolve(r.perch?.pickFiles?.(!!h.props.multiple)).then((x) => {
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
  const K = (h) => {
    d.push(h), n.error?.(h);
  }, Y = Se.createContainer(f, bl.ConcurrentRoot, null, !1, null, "", K, K, K, null);
  Se.updateContainerSync(D.createElement(a, i.props ?? {}), Y, null, null), Se.flushSyncWork(), E();
  const Z = (h) => {
    const x = (N) => {
      if (N.id === h) return N;
      for (const S of N.children) {
        const A = x(S);
        if (A) return A;
      }
      return null;
    };
    return x(r.documentElement);
  }, I = (h) => {
    if (!G()) return;
    const x = da;
    da = bl.DiscreteEventPriority;
    try {
      return h();
    } finally {
      da = x, Se.flushSyncWork(), E();
    }
  }, w = {
    document: r,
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
      const S = typeof h == "string" ? Z(h) : h;
      if (!S || Xv.has(x) && Jv(S)) return !1;
      const A = new vm(x, N, S), B = [];
      for (let C = S; C; C = x === "scroll" ? null : C.parentNode) B.push(C);
      const W = [...B, r, s];
      I(() => {
        for (let C = W.length - 1; C > 0 && !A.propagationStopped; C--) ia(W[C], A, !0);
        A.propagationStopped || (ia(S, A, !0), A.propagationStopped || ia(S, A, !1));
        for (let C = 1; C < W.length && !A.propagationStopped; C++) ia(W[C], A, !1);
      });
      const F = x === "click" && !A.defaultPrevented ? fc(S) : null;
      if (F && w.dispatch(F, "submit", {}), x === "click" && !A.defaultPrevented) {
        const C = S.closest?.("summary"), R = C?.parentElement;
        R?.tagName === "details" && R.children.find(($) => $.tagName === "summary") === C && (R.opened = !R.open, R.touch(), z());
      }
      if (x === "click" && !A.defaultPrevented)
        for (let C = S; C; C = C.parentNode) {
          if (C.tagName !== "a") continue;
          const R = C.props?.href;
          typeof R == "string" && /^https:\/\/\S+$/.test(R) && n.openLink?.(R);
          break;
        }
      return !A.defaultPrevented;
    },
    /** A press outside an overlay, as the page's document and window hear it: `id` (else the body) is the event's
     * target, but only listeners on `document` and `window` run. The element's own handlers wait for its own press,
     * which follows (GPUI calls an outside listener first), so they run once. */
    dispatchOutside(h, x, N = {}) {
      const S = new vm(x, N, (typeof h == "string" ? Z(h) : h) ?? r.body);
      I(() => {
        ia(s, S, !0), S.propagationStopped || ia(r, S, !0), S.propagationStopped || ia(r, S, !1), S.propagationStopped || ia(s, S, !1);
      });
    },
    /** Whether the source listens for `type` on `window` or `document` (a page recording a key press does). */
    listensFor: (h) => [r, s].some((x) => x.listeners.some((N) => N.type === h)),
    /** A key pressed while the screen has the keyboard (`init`: the DOM's `key`, modifiers, `repeat`), at the
     * focused element. When nothing prevented it and that element is a text field, the key edits the field as a
     * browser would: a character is typed at the end (or replaces the text when all of it is selected), Backspace
     * deletes the last one, and the field gets `input` and `change` events with its new `value`. Returns whether the
     * source took the key (prevented it, or a field changed). */
    key(h) {
      const x = r.activeElement && r.activeElement !== r.body ? r.activeElement : r.body;
      if (!w.dispatch(x, "keydown", h)) return !0;
      const S = h.key === "Enter" && !h.isComposing ? fc(x, !0) : null;
      if (S)
        return w.dispatch(S, "submit", {}), !0;
      if (!cp(x) || x.props.disabled || x.props.readOnly) return !1;
      if ((h.ctrlKey || h.metaKey) && !h.altKey && !h.shiftKey && h.key.toLowerCase() === "a")
        return x.selectedAll = !0, !0;
      const A = (h.ctrlKey || h.metaKey) && !h.altKey && !h.shiftKey && h.key.toLowerCase() === "v", B = A ? r.perch?.pasteData?.() : null;
      if (A && !B) return !1;
      if (B && (!w.dispatch(x, "paste", { clipboardData: bm(B.files ?? [], B.text ?? "") }) || !B.text)) return !0;
      if (!B && (h.ctrlKey || h.metaKey)) return !1;
      const W = x.selectedAll;
      x.selectedAll = !1;
      const F = x.value, C = h.key === "Backspace" || W && h.key === "Delete", R = B ? x.tagName === "textarea" ? B.text : B.text.replace(/\r?\n/g, "") : [...h.key].length === 1 ? h.key : null, $ = C ? W ? "" : F.slice(0, -1) : R !== null ? (W ? "" : F) + R : F;
      return $ === F ? !1 : (x.value = $, w.dispatch(x, "input", { data: R ?? h.key }), w.dispatch(x, "change", {}), x.props.value !== void 0 && delete x.edit, x.touch(), z(), !0);
    },
    /** Files dropped from outside on node `id` (absolute `paths`): a `drop` event whose `dataTransfer` holds them as
     * `File`s (`perch.droppedFiles`). */
    drop(h, x) {
      const N = r.perch?.droppedFiles?.(x) ?? [];
      N.length && w.dispatch(h, "drop", { dataTransfer: bm(N, "") });
    },
    /** The id of the innermost element whose last known box (measured, or recorded at a press) holds the window
     * point (`x`, `y`), or null. A press outside an overlay reaches the document before the element beneath it is
     * pressed (GPUI calls an outside listener first), so this is how the document's press names its target. */
    targetAt(h, x) {
      let N = null, S = 1 / 0;
      const A = r.perch?.bounds, B = (F) => (F.measured && typeof A == "function" && r.measureKey ? A(r.measureKey(F)) : null) ?? F.bounds, W = (F) => {
        const C = B(F);
        C && C.width > 0 && C.height > 0 && h >= C.x && h < C.x + C.width && x >= C.y && x < C.y + C.height && C.width * C.height <= S && (N = F, S = C.width * C.height);
        for (const R of F.children ?? []) W(R);
      };
      return W(r.documentElement), N?.id ?? null;
    },
    /** The engine's box for node `id` (window coordinates, logical px), for `getBoundingClientRect`. */
    setBounds(h, x) {
      const N = Z(h);
      N && (N.bounds = { x: x.x, y: x.y, width: x.width, height: x.height });
    },
    /** A click on a check box or radio button (`id`): the `click` event, then, unless the source prevented it, the
     * box ticked as a browser ticks it (a radio button only on), with `input` and `change` events. */
    toggle(h) {
      const x = Z(h);
      if (!x || x.props.disabled || !w.dispatch(h, "click", { button: 0, detail: 1 })) return;
      const N = x.props.type === "radio";
      N && x.checked || (x.checked = N ? !0 : !x.checked, w.dispatch(h, "input", {}), w.dispatch(h, "change", {}), x.props.checked !== void 0 && delete x.ticked, x.touch(), z());
    },
    /** A left click as the engine reports one: press then release on the same node. */
    click(h, x = {}) {
      const N = { button: 0, buttons: 1, pointerType: "mouse", ...x };
      for (const S of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) w.dispatch(h, S, N);
    },
    /** The pointer entered (`on`) or left node `id` (one the description marks `track_hover`): its `:hover` state,
     * which a descendant's group variant reads. The element's own `hover:` styles are the engine's hover style. */
    /** Whether the pointer is over node `id`, as `hover` last said. */
    hovered: (h) => !!Z(h)?.state.hover,
    hover(h, x) {
      const N = Z(h);
      !N || N.state.hover === x || (N.state.hover = x, N.touchState(["hover"]), z());
    },
    focus(h) {
      const x = Z(h);
      x && (I(() => {
        const N = r.activeElement;
        N && N !== x && N !== r.body && w.dispatch(N, "blur"), r.focus(x), w.dispatch(x, "focus");
      }), z());
    },
    /** The keyboard left the screen (a press on a terminal): its focused element loses the focus and gets `blur`, as
     * a page's field does when the focus moves out of it, so a field that ends on blur (a rename) ends. */
    blur() {
      const h = r.activeElement;
      !h || h === r.body || (I(() => {
        w.dispatch(h, "blur"), r.blur(h);
      }), z());
    },
    /** A press at node `id` that nothing prevented: the browser's default focuses the element pressed. Only an element
     * that listens for keys (`onKeyDown`) is focused, so a press elsewhere leaves the keyboard where it was; the focus
     * is not `:focus-visible`, as after a pointer press in a browser. */
    // ponytail: a browser focuses every focusable element pressed; here only one with its own key handler, so a
    // screen's ordinary buttons do not take the keyboard from a terminal.
    pressFocus(h) {
      let N = typeof h == "string" ? Z(h) : h;
      for (; N && !(N instanceof se && typeof N.props.onKeyDown == "function" && Kv(N)); ) N = N.parentNode;
      !N || N === r.activeElement || (w.focus(N.id), N.state.pointerFocus = !0, N.touchState(["focus-visible"]), z());
    },
    /** The engine is drawing the latest description: the boxes measured in this frame's layout are the tree's.
     * Returns whether effects wait for that layout (`measured`); run them with `retry` once the frame is drawn. */
    drawing() {
      return T = k, r.retries.length > 0;
    },
    /** Runs the effects that waited for a fresh layout. */
    retry() {
      const h = r.retries.splice(0);
      for (const x of h) x();
    },
    /** Runs effects React has scheduled (the engine calls it after a frame). */
    flush: E,
    /** React was replaced since this tree was mounted (`fresh`): the tree is to be mounted again. */
    dead: () => !G(),
    update(h) {
      G() && (Se.updateContainerSync(D.createElement(a, h ?? {}), Y, null, null), Se.flushSyncWork(), E());
    },
    unmount() {
      G() && (Se.updateContainerSync(null, Y, null, null), Se.flushSyncWork(), Se.flushPassiveEffects()), r.afterCommit = null, r.retries.length = 0, n.forgetBounds?.(v);
    }
  };
  return w;
}
//! `react-dom` for a screen on the native renderer: `createPortal` (into `document.body`, the overlay layer) and
//! `flushSync`. Nothing of the browser renderer.
const rs = (n) => Se.flushSyncFromReconciler(n), $v = { createPortal: yi, flushSync: rs }, c_ = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  createPortal: yi,
  default: $v,
  flushSync: rs
}, Symbol.toStringTag, { value: "Module" }));
function Mp(n) {
  var a, i, r = "";
  if (typeof n == "string" || typeof n == "number") r += n;
  else if (typeof n == "object") if (Array.isArray(n)) {
    var s = n.length;
    for (a = 0; a < s; a++) n[a] && (i = Mp(n[a])) && (r && (r += " "), r += i);
  } else for (i in n) n[i] && (r && (r += " "), r += i);
  return r;
}
function Ap() {
  for (var n, a, i = 0, r = "", s = arguments.length; i < s; i++) (n = arguments[i]) && (a = Mp(n)) && (r && (r += " "), r += a);
  return r;
}
const Wv = (n, a) => {
  const i = new Array(n.length + a.length);
  for (let r = 0; r < n.length; r++)
    i[r] = n[r];
  for (let r = 0; r < a.length; r++)
    i[n.length + r] = a[r];
  return i;
}, Fv = (n, a) => ({
  classGroupId: n,
  validator: a
}), jp = (n = /* @__PURE__ */ new Map(), a = null, i) => ({
  nextPart: n,
  validators: a,
  classGroupId: i
}), Ir = "-", ym = [], Iv = "arbitrary..", Pv = (n) => {
  const a = e1(n), {
    conflictingClassGroups: i,
    conflictingClassGroupModifiers: r
  } = n;
  return {
    getClassGroupId: (f) => {
      if (f.startsWith("[") && f.endsWith("]"))
        return t1(f);
      const d = f.split(Ir), p = d[0] === "" && d.length > 1 ? 1 : 0;
      return Op(d, p, a);
    },
    getConflictingClassGroupIds: (f, d) => {
      if (d) {
        const p = r[f], b = i[f];
        return p ? b ? Wv(b, p) : p : b || ym;
      }
      return i[f] || ym;
    }
  };
}, Op = (n, a, i) => {
  if (n.length - a === 0)
    return i.classGroupId;
  const s = n[a], c = i.nextPart.get(s);
  if (c) {
    const b = Op(n, a + 1, c);
    if (b) return b;
  }
  const f = i.validators;
  if (f === null)
    return;
  const d = a === 0 ? n.join(Ir) : n.slice(a).join(Ir), p = f.length;
  for (let b = 0; b < p; b++) {
    const y = f[b];
    if (y.validator(d))
      return y.classGroupId;
  }
}, t1 = (n) => n.slice(1, -1).indexOf(":") === -1 ? void 0 : (() => {
  const a = n.slice(1, -1), i = a.indexOf(":"), r = a.slice(0, i);
  return r ? Iv + r : void 0;
})(), e1 = (n) => {
  const {
    theme: a,
    classGroups: i
  } = n;
  return n1(i, a);
}, n1 = (n, a) => {
  const i = jp();
  for (const r in n) {
    const s = n[r];
    Gc(s, i, r, a);
  }
  return i;
}, Gc = (n, a, i, r) => {
  const s = n.length;
  for (let c = 0; c < s; c++) {
    const f = n[c];
    a1(f, a, i, r);
  }
}, a1 = (n, a, i, r) => {
  if (typeof n == "string") {
    l1(n, a, i);
    return;
  }
  if (typeof n == "function") {
    i1(n, a, i, r);
    return;
  }
  r1(n, a, i, r);
}, l1 = (n, a, i) => {
  const r = n === "" ? a : Rp(a, n);
  r.classGroupId = i;
}, i1 = (n, a, i, r) => {
  if (s1(n)) {
    Gc(n(r), a, i, r);
    return;
  }
  a.validators === null && (a.validators = []), a.validators.push(Fv(i, n));
}, r1 = (n, a, i, r) => {
  const s = Object.entries(n), c = s.length;
  for (let f = 0; f < c; f++) {
    const [d, p] = s[f];
    Gc(p, Rp(a, d), i, r);
  }
}, Rp = (n, a) => {
  let i = n;
  const r = a.split(Ir), s = r.length;
  for (let c = 0; c < s; c++) {
    const f = r[c];
    let d = i.nextPart.get(f);
    d || (d = jp(), i.nextPart.set(f, d)), i = d;
  }
  return i;
}, s1 = (n) => "isThemeGetter" in n && n.isThemeGetter === !0, o1 = (n) => {
  if (n < 1)
    return {
      get: () => {
      },
      set: () => {
      }
    };
  let a = 0, i = /* @__PURE__ */ Object.create(null), r = /* @__PURE__ */ Object.create(null);
  const s = (c, f) => {
    i[c] = f, a++, a > n && (a = 0, r = i, i = /* @__PURE__ */ Object.create(null));
  };
  return {
    get(c) {
      let f = i[c];
      if (f !== void 0)
        return f;
      if ((f = r[c]) !== void 0)
        return s(c, f), f;
    },
    set(c, f) {
      c in i ? i[c] = f : s(c, f);
    }
  };
}, xc = "!", xm = ":", c1 = [], wm = (n, a, i, r, s) => ({
  modifiers: n,
  hasImportantModifier: a,
  baseClassName: i,
  maybePostfixModifierPosition: r,
  isExternal: s
}), u1 = (n) => {
  const {
    prefix: a,
    experimentalParseClassName: i
  } = n;
  let r = (s) => {
    const c = [];
    let f = 0, d = 0, p = 0, b;
    const y = s.length;
    for (let z = 0; z < y; z++) {
      const M = s[z];
      if (f === 0 && d === 0) {
        if (M === xm) {
          c.push(s.slice(p, z)), p = z + 1;
          continue;
        }
        if (M === "/") {
          b = z;
          continue;
        }
      }
      M === "[" ? f++ : M === "]" ? f-- : M === "(" ? d++ : M === ")" && d--;
    }
    const g = c.length === 0 ? s : s.slice(p);
    let v = g, k = !1;
    g.endsWith(xc) ? (v = g.slice(0, -1), k = !0) : (
      /**
       * In Tailwind CSS v3 the important modifier was at the start of the base class name. This is still supported for legacy reasons.
       * @see https://github.com/dcastil/tailwind-merge/issues/513#issuecomment-2614029864
       */
      g.startsWith(xc) && (v = g.slice(1), k = !0)
    );
    const T = b && b > p ? b - p : void 0;
    return wm(c, k, v, T);
  };
  if (a) {
    const s = a + xm, c = r;
    r = (f) => f.startsWith(s) ? c(f.slice(s.length)) : wm(c1, !1, f, void 0, !0);
  }
  if (i) {
    const s = r;
    r = (c) => i({
      className: c,
      parseClassName: s
    });
  }
  return r;
}, d1 = (n) => {
  const a = /* @__PURE__ */ new Map();
  return n.orderSensitiveModifiers.forEach((i, r) => {
    a.set(i, 1e6 + r);
  }), (i) => {
    const r = [];
    let s = [];
    for (let c = 0; c < i.length; c++) {
      const f = i[c], d = f[0] === "[", p = a.has(f);
      d || p ? (s.length > 0 && (s.sort(), r.push(...s), s = []), r.push(f)) : s.push(f);
    }
    return s.length > 0 && (s.sort(), r.push(...s)), r;
  };
}, f1 = (n) => ({
  cache: o1(n.cacheSize),
  parseClassName: u1(n),
  sortModifiers: d1(n),
  postfixLookupClassGroupIds: m1(n),
  ...Pv(n)
}), m1 = (n) => {
  const a = /* @__PURE__ */ Object.create(null), i = n.postfixLookupClassGroups;
  if (i)
    for (let r = 0; r < i.length; r++)
      a[i[r]] = !0;
  return a;
}, p1 = /\s+/, h1 = (n, a) => {
  const {
    parseClassName: i,
    getClassGroupId: r,
    getConflictingClassGroupIds: s,
    sortModifiers: c,
    postfixLookupClassGroupIds: f
  } = a, d = [], p = n.trim().split(p1);
  let b = "";
  for (let y = p.length - 1; y >= 0; y -= 1) {
    const g = p[y], {
      isExternal: v,
      modifiers: k,
      hasImportantModifier: T,
      baseClassName: z,
      maybePostfixModifierPosition: M
    } = i(g);
    if (v) {
      b = g + (b.length > 0 ? " " + b : b);
      continue;
    }
    let G = !!M, E;
    if (G) {
      const w = z.substring(0, M);
      E = r(w);
      const h = E && f[E] ? r(z) : void 0;
      h && h !== E && (E = h, G = !1);
    } else
      E = r(z);
    if (!E) {
      if (!G) {
        b = g + (b.length > 0 ? " " + b : b);
        continue;
      }
      if (E = r(z), !E) {
        b = g + (b.length > 0 ? " " + b : b);
        continue;
      }
      G = !1;
    }
    const K = k.length === 0 ? "" : k.length === 1 ? k[0] : c(k).join(":"), Y = T ? K + xc : K, Z = Y + E;
    if (d.indexOf(Z) > -1)
      continue;
    d.push(Z);
    const I = s(E, G);
    for (let w = 0; w < I.length; ++w) {
      const h = I[w];
      d.push(Y + h);
    }
    b = g + (b.length > 0 ? " " + b : b);
  }
  return b;
}, g1 = (...n) => {
  let a = 0, i, r, s = "";
  for (; a < n.length; )
    (i = n[a++]) && (r = Dp(i)) && (s && (s += " "), s += r);
  return s;
}, Dp = (n) => {
  if (typeof n == "string")
    return n;
  let a, i = "";
  for (let r = 0; r < n.length; r++)
    n[r] && (a = Dp(n[r])) && (i && (i += " "), i += a);
  return i;
}, b1 = (n, ...a) => {
  let i, r, s, c;
  const f = (p) => {
    const b = a.reduce((y, g) => g(y), n());
    return i = f1(b), r = i.cache.get, s = i.cache.set, c = d, d(p);
  }, d = (p) => {
    const b = r(p);
    if (b)
      return b;
    const y = h1(p, i);
    return s(p, y), y;
  };
  return c = f, (...p) => c(g1(...p));
}, v1 = [], re = (n) => {
  const a = (i) => i[n] || v1;
  return a.isThemeGetter = !0, a.themeKey = n, a;
}, Bp = /^\[(?:(\w[\w-]*):)?(.+)\]$/i, Hp = /^\((?:(\w[\w-]*):)?(.+)\)$/i, y1 = /^\d+(?:\.\d+)?\/\d+(?:\.\d+)?$/, x1 = /^(\d+(\.\d+)?)?(xs|sm|md|lg|xl)$/, w1 = /\d+(%|px|r?em|[sdl]?v([hwib]|min|max)|pt|pc|in|cm|mm|cap|ch|ex|r?lh|cq(w|h|i|b|min|max))|\b(calc|min|max|clamp)\(.+\)|^0$/, _1 = /^(rgba?|hsla?|hwb|(ok)?(lab|lch)|color-mix|color|light-dark)\(.+\)$/, k1 = /^(inset_)?-?((\d+)?\.?(\d+)[a-z]+|0)_-?((\d+)?\.?(\d+)[a-z]+|0)/, S1 = /^(url|image|image-set|cross-fade|element|(repeating-)?(linear|radial|conic)-gradient)\(.+\)$/, ra = (n) => y1.test(n), kt = (n) => !!n && !Number.isNaN(Number(n)), gn = (n) => !!n && Number.isInteger(Number(n)), Po = (n) => n.endsWith("%") && kt(n.slice(0, -1)), Un = (n) => x1.test(n), Up = () => !0, E1 = (n) => (
  // `colorFunctionRegex` check is necessary because color functions can have percentages in them which which would be incorrectly classified as lengths.
  // For example, `hsl(0 0% 0%)` would be classified as a length without this check.
  // I could also use lookbehind assertion in `lengthUnitRegex` but that isn't supported widely enough.
  w1.test(n) && !_1.test(n)
), Yc = () => !1, N1 = (n) => k1.test(n), z1 = (n) => S1.test(n), T1 = (n) => !st(n) && !ot(n), C1 = (n) => n.startsWith("@container") && (n[10] === "/" && n[11] !== void 0 || n[11] === "s" && n[16] !== void 0 && n.startsWith("-size/", 10) || n[11] === "n" && n[18] !== void 0 && n.startsWith("-normal/", 10)), M1 = (n) => ma(n, Gp, Yc), st = (n) => Bp.test(n), Ra = (n) => ma(n, Yp, E1), _m = (n) => ma(n, U1, kt), A1 = (n) => ma(n, Kp, Up), j1 = (n) => ma(n, Vp, Yc), km = (n) => ma(n, qp, Yc), O1 = (n) => ma(n, Lp, z1), Er = (n) => ma(n, Qp, N1), ot = (n) => Hp.test(n), li = (n) => Ua(n, Yp), R1 = (n) => Ua(n, Vp), Sm = (n) => Ua(n, qp), D1 = (n) => Ua(n, Gp), B1 = (n) => Ua(n, Lp), Nr = (n) => Ua(n, Qp, !0), H1 = (n) => Ua(n, Kp, !0), ma = (n, a, i) => {
  const r = Bp.exec(n);
  return r ? r[1] ? a(r[1]) : i(r[2]) : !1;
}, Ua = (n, a, i = !1) => {
  const r = Hp.exec(n);
  return r ? r[1] ? a(r[1]) : i : !1;
}, qp = (n) => n === "position" || n === "percentage", Lp = (n) => n === "image" || n === "url", Gp = (n) => n === "length" || n === "size" || n === "bg-size", Yp = (n) => n === "length", U1 = (n) => n === "number", Vp = (n) => n === "family-name", Kp = (n) => n === "number" || n === "weight", Qp = (n) => n === "shadow", q1 = () => {
  const n = re("color"), a = re("font"), i = re("text"), r = re("font-weight"), s = re("tracking"), c = re("leading"), f = re("breakpoint"), d = re("container"), p = re("spacing"), b = re("radius"), y = re("shadow"), g = re("inset-shadow"), v = re("text-shadow"), k = re("drop-shadow"), T = re("blur"), z = re("perspective"), M = re("aspect"), G = re("ease"), E = re("animate"), K = () => ["auto", "avoid", "all", "avoid-page", "page", "left", "right", "column"], Y = () => [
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
  ], Z = () => [...Y(), ot, st], I = () => ["auto", "hidden", "clip", "visible", "scroll"], w = () => ["auto", "contain", "none"], h = () => [ot, st, p], x = () => [ra, "full", "auto", ...h()], N = () => [gn, "none", "subgrid", ot, st], S = () => ["auto", {
    span: ["full", gn, ot, st]
  }, gn, ot, st], A = () => [gn, "auto", ot, st], B = () => ["auto", "min", "max", "fr", ot, st], W = () => ["start", "end", "center", "between", "around", "evenly", "stretch", "baseline", "center-safe", "end-safe"], F = () => ["start", "end", "center", "stretch", "center-safe", "end-safe"], C = () => ["auto", ...h()], R = () => [ra, "auto", "full", "dvw", "dvh", "lvw", "lvh", "svw", "svh", "min", "max", "fit", ...h()], $ = () => [d, ra, "screen", "full", "dvw", "lvw", "svw", "min", "max", "fit", ...h()], q = () => [ra, "screen", "full", "lh", "dvh", "lvh", "svh", "min", "max", "fit", ...h()], U = () => [n, ot, st], j = () => [...Y(), Sm, km, {
    position: [ot, st]
  }], Q = () => ["no-repeat", {
    repeat: ["", "x", "y", "space", "round"]
  }], at = () => ["auto", "cover", "contain", D1, M1, {
    size: [ot, st]
  }], lt = () => [Po, li, Ra], ut = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    "full",
    b,
    ot,
    st
  ], ft = () => ["", kt, li, Ra], St = () => ["solid", "dashed", "dotted", "double"], Wt = () => ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"], bt = () => [kt, Po, Sm, km], on = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    T,
    ot,
    st
  ], cn = () => ["none", kt, ot, st], Ee = () => ["none", kt, ot, st], Ne = () => [kt, ot, st], je = () => [ra, "full", ...h()];
  return {
    cacheSize: 500,
    theme: {
      animate: ["spin", "ping", "pulse", "bounce"],
      aspect: ["video"],
      blur: [Un],
      breakpoint: [Un],
      color: [Up],
      container: [Un],
      "drop-shadow": [Un],
      ease: ["in", "out", "in-out"],
      font: [T1],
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
        aspect: ["auto", "square", ra, st, ot, M]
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
        "@container": ["", "normal", "size", ot, st]
      }],
      /**
       * Container Name
       * @see https://tailwindcss.com/docs/responsive-design#named-containers
       */
      "container-named": [C1],
      /**
       * Columns
       * @see https://tailwindcss.com/docs/columns
       */
      columns: [{
        columns: [kt, "auto", st, ot, d]
      }],
      /**
       * Break After
       * @see https://tailwindcss.com/docs/break-after
       */
      "break-after": [{
        "break-after": K()
      }],
      /**
       * Break Before
       * @see https://tailwindcss.com/docs/break-before
       */
      "break-before": [{
        "break-before": K()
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
        z: [gn, "auto", ot, st]
      }],
      // ------------------------
      // --- Flexbox and Grid ---
      // ------------------------
      /**
       * Flex Basis
       * @see https://tailwindcss.com/docs/flex-basis
       */
      basis: [{
        basis: [ra, "full", "auto", d, ...h()]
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
        flex: [kt, ra, "auto", "initial", "none", st]
      }],
      /**
       * Flex Grow
       * @see https://tailwindcss.com/docs/flex-grow
       */
      grow: [{
        grow: ["", kt, ot, st]
      }],
      /**
       * Flex Shrink
       * @see https://tailwindcss.com/docs/flex-shrink
       */
      shrink: [{
        shrink: ["", kt, ot, st]
      }],
      /**
       * Order
       * @see https://tailwindcss.com/docs/order
       */
      order: [{
        order: [gn, "first", "last", "none", ot, st]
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
        col: S()
      }],
      /**
       * Grid Column Start
       * @see https://tailwindcss.com/docs/grid-column
       */
      "col-start": [{
        "col-start": A()
      }],
      /**
       * Grid Column End
       * @see https://tailwindcss.com/docs/grid-column
       */
      "col-end": [{
        "col-end": A()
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
        row: S()
      }],
      /**
       * Grid Row Start
       * @see https://tailwindcss.com/docs/grid-row
       */
      "row-start": [{
        "row-start": A()
      }],
      /**
       * Grid Row End
       * @see https://tailwindcss.com/docs/grid-row
       */
      "row-end": [{
        "row-end": A()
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
        justify: [...W(), "normal"]
      }],
      /**
       * Justify Items
       * @see https://tailwindcss.com/docs/justify-items
       */
      "justify-items": [{
        "justify-items": [...F(), "normal"]
      }],
      /**
       * Justify Self
       * @see https://tailwindcss.com/docs/justify-self
       */
      "justify-self": [{
        "justify-self": ["auto", ...F()]
      }],
      /**
       * Align Content
       * @see https://tailwindcss.com/docs/align-content
       */
      "align-content": [{
        content: ["normal", ...W()]
      }],
      /**
       * Align Items
       * @see https://tailwindcss.com/docs/align-items
       */
      "align-items": [{
        items: [...F(), {
          baseline: ["", "last"]
        }]
      }],
      /**
       * Align Self
       * @see https://tailwindcss.com/docs/align-self
       */
      "align-self": [{
        self: ["auto", ...F(), {
          baseline: ["", "last"]
        }]
      }],
      /**
       * Place Content
       * @see https://tailwindcss.com/docs/place-content
       */
      "place-content": [{
        "place-content": W()
      }],
      /**
       * Place Items
       * @see https://tailwindcss.com/docs/place-items
       */
      "place-items": [{
        "place-items": [...F(), "baseline"]
      }],
      /**
       * Place Self
       * @see https://tailwindcss.com/docs/place-self
       */
      "place-self": [{
        "place-self": ["auto", ...F()]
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
        m: C()
      }],
      /**
       * Margin Inline
       * @see https://tailwindcss.com/docs/margin
       */
      mx: [{
        mx: C()
      }],
      /**
       * Margin Block
       * @see https://tailwindcss.com/docs/margin
       */
      my: [{
        my: C()
      }],
      /**
       * Margin Inline Start
       * @see https://tailwindcss.com/docs/margin
       */
      ms: [{
        ms: C()
      }],
      /**
       * Margin Inline End
       * @see https://tailwindcss.com/docs/margin
       */
      me: [{
        me: C()
      }],
      /**
       * Margin Block Start
       * @see https://tailwindcss.com/docs/margin
       */
      mbs: [{
        mbs: C()
      }],
      /**
       * Margin Block End
       * @see https://tailwindcss.com/docs/margin
       */
      mbe: [{
        mbe: C()
      }],
      /**
       * Margin Top
       * @see https://tailwindcss.com/docs/margin
       */
      mt: [{
        mt: C()
      }],
      /**
       * Margin Right
       * @see https://tailwindcss.com/docs/margin
       */
      mr: [{
        mr: C()
      }],
      /**
       * Margin Bottom
       * @see https://tailwindcss.com/docs/margin
       */
      mb: [{
        mb: C()
      }],
      /**
       * Margin Left
       * @see https://tailwindcss.com/docs/margin
       */
      ml: [{
        ml: C()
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
        size: R()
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
        block: ["auto", ...q()]
      }],
      /**
       * Min-Block Size
       * @see https://tailwindcss.com/docs/min-block-size
       */
      "min-block-size": [{
        "min-block": ["auto", ...q()]
      }],
      /**
       * Max-Block Size
       * @see https://tailwindcss.com/docs/max-block-size
       */
      "max-block-size": [{
        "max-block": ["none", ...q()]
      }],
      /**
       * Width
       * @see https://tailwindcss.com/docs/width
       */
      w: [{
        w: [d, "screen", ...R()]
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
          ...R()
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
          ...R()
        ]
      }],
      /**
       * Height
       * @see https://tailwindcss.com/docs/height
       */
      h: [{
        h: ["screen", "lh", ...R()]
      }],
      /**
       * Min-Height
       * @see https://tailwindcss.com/docs/min-height
       */
      "min-h": [{
        "min-h": ["screen", "lh", "none", ...R()]
      }],
      /**
       * Max-Height
       * @see https://tailwindcss.com/docs/max-height
       */
      "max-h": [{
        "max-h": ["screen", "lh", "none", ...R()]
      }],
      // ------------------
      // --- Typography ---
      // ------------------
      /**
       * Font Size
       * @see https://tailwindcss.com/docs/font-size
       */
      "font-size": [{
        text: ["base", i, li, Ra]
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
        font: [r, H1, A1]
      }],
      /**
       * Font Stretch
       * @see https://tailwindcss.com/docs/font-stretch
       */
      "font-stretch": [{
        "font-stretch": ["ultra-condensed", "extra-condensed", "condensed", "semi-condensed", "normal", "semi-expanded", "expanded", "extra-expanded", "ultra-expanded", Po, st]
      }],
      /**
       * Font Family
       * @see https://tailwindcss.com/docs/font-family
       */
      "font-family": [{
        font: [R1, j1, a]
      }],
      /**
       * Font Feature Settings
       * @see https://tailwindcss.com/docs/font-feature-settings
       */
      "font-features": [{
        "font-features": [st]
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
        tracking: [s, ot, st]
      }],
      /**
       * Line Clamp
       * @see https://tailwindcss.com/docs/line-clamp
       */
      "line-clamp": [{
        "line-clamp": [kt, "none", ot, _m]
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
        "list-image": ["none", ot, st]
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
        list: ["disc", "decimal", "none", ot, st]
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
        placeholder: U()
      }],
      /**
       * Text Color
       * @see https://tailwindcss.com/docs/text-color
       */
      "text-color": [{
        text: U()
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
        decoration: [kt, "from-font", "auto", ot, Ra]
      }],
      /**
       * Text Decoration Color
       * @see https://tailwindcss.com/docs/text-decoration-color
       */
      "text-decoration-color": [{
        decoration: U()
      }],
      /**
       * Text Underline Offset
       * @see https://tailwindcss.com/docs/text-underline-offset
       */
      "underline-offset": [{
        "underline-offset": [kt, "auto", ot, st]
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
        tab: [gn, ot, st]
      }],
      /**
       * Vertical Alignment
       * @see https://tailwindcss.com/docs/vertical-align
       */
      "vertical-align": [{
        align: ["baseline", "top", "middle", "bottom", "text-top", "text-bottom", "sub", "super", ot, st]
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
        content: ["none", ot, st]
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
        bg: Q()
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
          }, gn, ot, st],
          radial: ["", ot, st],
          conic: ["", gn, ot, st]
        }, B1, O1]
      }],
      /**
       * Background Color
       * @see https://tailwindcss.com/docs/background-color
       */
      "bg-color": [{
        bg: U()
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
        from: U()
      }],
      /**
       * Gradient Color Stops Via
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-via": [{
        via: U()
      }],
      /**
       * Gradient Color Stops To
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-to": [{
        to: U()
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
        border: U()
      }],
      /**
       * Border Color Inline
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-x": [{
        "border-x": U()
      }],
      /**
       * Border Color Block
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-y": [{
        "border-y": U()
      }],
      /**
       * Border Color Inline Start
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-s": [{
        "border-s": U()
      }],
      /**
       * Border Color Inline End
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-e": [{
        "border-e": U()
      }],
      /**
       * Border Color Block Start
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-bs": [{
        "border-bs": U()
      }],
      /**
       * Border Color Block End
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-be": [{
        "border-be": U()
      }],
      /**
       * Border Color Top
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-t": [{
        "border-t": U()
      }],
      /**
       * Border Color Right
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-r": [{
        "border-r": U()
      }],
      /**
       * Border Color Bottom
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-b": [{
        "border-b": U()
      }],
      /**
       * Border Color Left
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-l": [{
        "border-l": U()
      }],
      /**
       * Divide Color
       * @see https://tailwindcss.com/docs/divide-color
       */
      "divide-color": [{
        divide: U()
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
        "outline-offset": [kt, ot, st]
      }],
      /**
       * Outline Width
       * @see https://tailwindcss.com/docs/outline-width
       */
      "outline-w": [{
        outline: ["", kt, li, Ra]
      }],
      /**
       * Outline Color
       * @see https://tailwindcss.com/docs/outline-color
       */
      "outline-color": [{
        outline: U()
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
          Nr,
          Er
        ]
      }],
      /**
       * Box Shadow Color
       * @see https://tailwindcss.com/docs/box-shadow#setting-the-shadow-color
       */
      "shadow-color": [{
        shadow: U()
      }],
      /**
       * Inset Box Shadow
       * @see https://tailwindcss.com/docs/box-shadow#adding-an-inset-shadow
       */
      "inset-shadow": [{
        "inset-shadow": ["none", g, Nr, Er]
      }],
      /**
       * Inset Box Shadow Color
       * @see https://tailwindcss.com/docs/box-shadow#setting-the-inset-shadow-color
       */
      "inset-shadow-color": [{
        "inset-shadow": U()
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
        ring: U()
      }],
      /**
       * Ring Offset Width
       * @see https://v3.tailwindcss.com/docs/ring-offset-width
       * @deprecated since Tailwind CSS v4.0.0
       * @see https://github.com/tailwindlabs/tailwindcss/blob/v4.0.0/packages/tailwindcss/src/utilities.ts#L4158
       */
      "ring-offset-w": [{
        "ring-offset": [kt, Ra]
      }],
      /**
       * Ring Offset Color
       * @see https://v3.tailwindcss.com/docs/ring-offset-color
       * @deprecated since Tailwind CSS v4.0.0
       * @see https://github.com/tailwindlabs/tailwindcss/blob/v4.0.0/packages/tailwindcss/src/utilities.ts#L4158
       */
      "ring-offset-color": [{
        "ring-offset": U()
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
        "inset-ring": U()
      }],
      /**
       * Text Shadow
       * @see https://tailwindcss.com/docs/text-shadow
       */
      "text-shadow": [{
        "text-shadow": ["none", v, Nr, Er]
      }],
      /**
       * Text Shadow Color
       * @see https://tailwindcss.com/docs/text-shadow#setting-the-shadow-color
       */
      "text-shadow-color": [{
        "text-shadow": U()
      }],
      /**
       * Opacity
       * @see https://tailwindcss.com/docs/opacity
       */
      opacity: [{
        opacity: [kt, ot, st]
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
        "mask-linear-from": U()
      }],
      "mask-image-linear-to-color": [{
        "mask-linear-to": U()
      }],
      "mask-image-t-from-pos": [{
        "mask-t-from": bt()
      }],
      "mask-image-t-to-pos": [{
        "mask-t-to": bt()
      }],
      "mask-image-t-from-color": [{
        "mask-t-from": U()
      }],
      "mask-image-t-to-color": [{
        "mask-t-to": U()
      }],
      "mask-image-r-from-pos": [{
        "mask-r-from": bt()
      }],
      "mask-image-r-to-pos": [{
        "mask-r-to": bt()
      }],
      "mask-image-r-from-color": [{
        "mask-r-from": U()
      }],
      "mask-image-r-to-color": [{
        "mask-r-to": U()
      }],
      "mask-image-b-from-pos": [{
        "mask-b-from": bt()
      }],
      "mask-image-b-to-pos": [{
        "mask-b-to": bt()
      }],
      "mask-image-b-from-color": [{
        "mask-b-from": U()
      }],
      "mask-image-b-to-color": [{
        "mask-b-to": U()
      }],
      "mask-image-l-from-pos": [{
        "mask-l-from": bt()
      }],
      "mask-image-l-to-pos": [{
        "mask-l-to": bt()
      }],
      "mask-image-l-from-color": [{
        "mask-l-from": U()
      }],
      "mask-image-l-to-color": [{
        "mask-l-to": U()
      }],
      "mask-image-x-from-pos": [{
        "mask-x-from": bt()
      }],
      "mask-image-x-to-pos": [{
        "mask-x-to": bt()
      }],
      "mask-image-x-from-color": [{
        "mask-x-from": U()
      }],
      "mask-image-x-to-color": [{
        "mask-x-to": U()
      }],
      "mask-image-y-from-pos": [{
        "mask-y-from": bt()
      }],
      "mask-image-y-to-pos": [{
        "mask-y-to": bt()
      }],
      "mask-image-y-from-color": [{
        "mask-y-from": U()
      }],
      "mask-image-y-to-color": [{
        "mask-y-to": U()
      }],
      "mask-image-radial": [{
        "mask-radial": [ot, st]
      }],
      "mask-image-radial-from-pos": [{
        "mask-radial-from": bt()
      }],
      "mask-image-radial-to-pos": [{
        "mask-radial-to": bt()
      }],
      "mask-image-radial-from-color": [{
        "mask-radial-from": U()
      }],
      "mask-image-radial-to-color": [{
        "mask-radial-to": U()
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
        "mask-conic-from": U()
      }],
      "mask-image-conic-to-color": [{
        "mask-conic-to": U()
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
        mask: Q()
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
        mask: ["none", ot, st]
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
          ot,
          st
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
        brightness: [kt, ot, st]
      }],
      /**
       * Contrast
       * @see https://tailwindcss.com/docs/contrast
       */
      contrast: [{
        contrast: [kt, ot, st]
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
          Nr,
          Er
        ]
      }],
      /**
       * Drop Shadow Color
       * @see https://tailwindcss.com/docs/filter-drop-shadow#setting-the-shadow-color
       */
      "drop-shadow-color": [{
        "drop-shadow": U()
      }],
      /**
       * Grayscale
       * @see https://tailwindcss.com/docs/grayscale
       */
      grayscale: [{
        grayscale: ["", kt, ot, st]
      }],
      /**
       * Hue Rotate
       * @see https://tailwindcss.com/docs/hue-rotate
       */
      "hue-rotate": [{
        "hue-rotate": [kt, ot, st]
      }],
      /**
       * Invert
       * @see https://tailwindcss.com/docs/invert
       */
      invert: [{
        invert: ["", kt, ot, st]
      }],
      /**
       * Saturate
       * @see https://tailwindcss.com/docs/saturate
       */
      saturate: [{
        saturate: [kt, ot, st]
      }],
      /**
       * Sepia
       * @see https://tailwindcss.com/docs/sepia
       */
      sepia: [{
        sepia: ["", kt, ot, st]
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
          ot,
          st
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
        "backdrop-brightness": [kt, ot, st]
      }],
      /**
       * Backdrop Contrast
       * @see https://tailwindcss.com/docs/backdrop-contrast
       */
      "backdrop-contrast": [{
        "backdrop-contrast": [kt, ot, st]
      }],
      /**
       * Backdrop Grayscale
       * @see https://tailwindcss.com/docs/backdrop-grayscale
       */
      "backdrop-grayscale": [{
        "backdrop-grayscale": ["", kt, ot, st]
      }],
      /**
       * Backdrop Hue Rotate
       * @see https://tailwindcss.com/docs/backdrop-hue-rotate
       */
      "backdrop-hue-rotate": [{
        "backdrop-hue-rotate": [kt, ot, st]
      }],
      /**
       * Backdrop Invert
       * @see https://tailwindcss.com/docs/backdrop-invert
       */
      "backdrop-invert": [{
        "backdrop-invert": ["", kt, ot, st]
      }],
      /**
       * Backdrop Opacity
       * @see https://tailwindcss.com/docs/backdrop-opacity
       */
      "backdrop-opacity": [{
        "backdrop-opacity": [kt, ot, st]
      }],
      /**
       * Backdrop Saturate
       * @see https://tailwindcss.com/docs/backdrop-saturate
       */
      "backdrop-saturate": [{
        "backdrop-saturate": [kt, ot, st]
      }],
      /**
       * Backdrop Sepia
       * @see https://tailwindcss.com/docs/backdrop-sepia
       */
      "backdrop-sepia": [{
        "backdrop-sepia": ["", kt, ot, st]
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
        transition: ["", "all", "colors", "opacity", "shadow", "transform", "none", ot, st]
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
        duration: [kt, "initial", ot, st]
      }],
      /**
       * Transition Timing Function
       * @see https://tailwindcss.com/docs/transition-timing-function
       */
      ease: [{
        ease: ["linear", "initial", G, ot, st]
      }],
      /**
       * Transition Delay
       * @see https://tailwindcss.com/docs/transition-delay
       */
      delay: [{
        delay: [kt, ot, st]
      }],
      /**
       * Animation
       * @see https://tailwindcss.com/docs/animation
       */
      animate: [{
        animate: ["none", E, ot, st]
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
        perspective: [z, ot, st]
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
        transform: [ot, st, "", "none", "gpu", "cpu"]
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
        zoom: [gn, ot, st]
      }],
      // ---------------------
      // --- Interactivity ---
      // ---------------------
      /**
       * Accent Color
       * @see https://tailwindcss.com/docs/accent-color
       */
      accent: [{
        accent: U()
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
        caret: U()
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
        cursor: ["auto", "default", "pointer", "wait", "text", "move", "help", "not-allowed", "none", "context-menu", "progress", "cell", "crosshair", "vertical-text", "alias", "copy", "no-drop", "grab", "grabbing", "all-scroll", "col-resize", "row-resize", "n-resize", "e-resize", "s-resize", "w-resize", "ne-resize", "nw-resize", "se-resize", "sw-resize", "ew-resize", "ns-resize", "nesw-resize", "nwse-resize", "zoom-in", "zoom-out", ot, st]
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
        "scrollbar-thumb": U()
      }],
      /**
       * Scrollbar Track Color
       * @see https://tailwindcss.com/docs/scrollbar-color
       */
      "scrollbar-track-color": [{
        "scrollbar-track": U()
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
        "will-change": ["auto", "scroll", "contents", "transform", ot, st]
      }],
      // -----------
      // --- SVG ---
      // -----------
      /**
       * Fill
       * @see https://tailwindcss.com/docs/fill
       */
      fill: [{
        fill: ["none", ...U()]
      }],
      /**
       * Stroke Width
       * @see https://tailwindcss.com/docs/stroke-width
       */
      "stroke-w": [{
        stroke: [kt, li, Ra, _m]
      }],
      /**
       * Stroke
       * @see https://tailwindcss.com/docs/stroke
       */
      stroke: [{
        stroke: ["none", ...U()]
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
}, L1 = /* @__PURE__ */ b1(q1);
function Ot(...n) {
  return L1(Ap(n));
}
function G1(n, a, i) {
  return n.filter((r, s) => s !== a && (r.start + r.end) / 2 < i).length;
}
function Y1(n, a, i, r) {
  const s = n.map(() => 0), c = n[a];
  if (!c) return s;
  const f = n[a + 1], d = n[a - 1], p = c.end - c.start + (f ? f.start - c.end : d ? c.start - d.end : 0);
  return n.forEach((b, y) => {
    a < i && y > a && y <= i ? s[y] = -p : i < a && y >= i && y < a && (s[y] = p);
  }), s[a] = Math.min(Math.max(r, n[0].start - c.start), n[n.length - 1].end - c.end), s;
}
const Em = ["transform", "transition", "zIndex", "filter", "pointerEvents", "position"];
function V1(n, a) {
  for (let i = n.parentElement; i; i = i.parentElement) {
    const r = getComputedStyle(i)[a === "x" ? "overflowX" : "overflowY"];
    if ((r === "auto" || r === "scroll") && (a === "x" ? i.scrollWidth > i.clientWidth : i.scrollHeight > i.clientHeight)) return i;
  }
  return null;
}
function K1(n, a, i, r) {
  const s = n[a] ? V1(n[a], i) : null, c = () => s ? i === "x" ? s.scrollLeft : s.scrollTop : 0, f = (M) => (i === "x" ? M.clientX : M.clientY) + c(), d = f(r), p = c(), b = n.map((M) => {
    const G = M.getBoundingClientRect();
    return i === "x" ? { start: G.left + p, end: G.right + p } : { start: G.top + p, end: G.bottom + p };
  }), y = n.map((M) => Em.map((G) => M.style[G])), g = typeof matchMedia == "function" && matchMedia("(prefers-reduced-motion: reduce)").matches, v = i === "x" ? "translateX" : "translateY";
  let k = !1;
  const T = { to: a };
  n.forEach((M, G) => {
    if (M.style.pointerEvents = "none", G !== a) {
      g || (M.style.transition = "transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)");
      return;
    }
    getComputedStyle(M).position === "static" && (M.style.position = "relative"), M.style.zIndex = "30", M.style.filter = "drop-shadow(0 6px 10px rgba(0, 0, 0, 0.45))";
  });
  const z = (M, G) => {
    T.to = M, Y1(b, a, M, G).forEach((E, K) => {
      n[K].style.transform = E ? `${v}(${E}px)` : "";
    });
  };
  return {
    from: a,
    get to() {
      return T.to;
    },
    slot: (M) => G1(b, a, f(M)),
    apply: (M, G) => {
      k || z(M, f(G) - d);
    },
    rest: () => {
      k || z(a, 0);
    },
    end: () => {
      k || (k = !0, n.forEach((M, G) => Em.forEach((E, K) => {
        M.style[E] = y[G][K];
      })));
    }
  };
}
const Q1 = 5;
let tc = !1;
function X1(n, a) {
  if (n.button !== 0 || tc) return;
  const i = { clientX: n.clientX, clientY: n.clientY }, r = n.currentTarget, s = n.pointerId;
  let c = null, f, d = !1;
  const p = { cursor: document.body.style.cursor, userSelect: document.body.style.userSelect }, b = (T) => {
    if (d) return;
    d = !0, window.removeEventListener("pointermove", y), window.removeEventListener("pointerup", g), window.removeEventListener("pointercancel", v), window.removeEventListener("keydown", k, !0), window.removeEventListener("blur", v), r.removeEventListener("lostpointercapture", v);
    try {
      r.releasePointerCapture(s);
    } catch {
    }
    if (!c) return;
    tc = !1, document.body.style.cursor = p.cursor, document.body.style.userSelect = p.userSelect, c.end();
    const z = (M) => M.stopPropagation();
    window.addEventListener("click", z, { capture: !0, once: !0 }), setTimeout(() => window.removeEventListener("click", z, !0), 0), f?.(), a.onEnd(T, c);
  }, y = (T) => {
    if (!c) {
      if (Math.hypot(T.clientX - i.clientX, T.clientY - i.clientY) < Q1) return;
      const z = a.items();
      c = K1(z, a.from(z), a.axis, i), tc = !0, document.body.style.cursor = "grabbing", document.body.style.userSelect = "none";
      try {
        r.setPointerCapture(s);
      } catch {
      }
      r.addEventListener("lostpointercapture", v);
      const M = a.onStart?.();
      f = typeof M == "function" ? M : void 0;
    }
    a.onMove(T, c);
  }, g = () => b(!0), v = () => b(!1), k = (T) => {
    T.key === "Escape" && (T.stopPropagation(), b(!1));
  };
  window.addEventListener("pointermove", y), window.addEventListener("pointerup", g), window.addEventListener("pointercancel", v), window.addEventListener("keydown", k, !0), window.addEventListener("blur", v);
}
const Xp = typeof navigator < "u" && /Mac/i.test(navigator.platform), Pr = {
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
for (let n = 1; n <= 12; n++) Pr[`f${n}`] = `F${n}`;
const Z1 = Object.fromEntries(Object.entries(Pr).map(([n, a]) => [a, n])), J1 = {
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
function $1(n) {
  const a = /^Key([A-Z])$/.exec(n) ?? /^Digit(\d)$/.exec(n);
  return a ? a[1].toLowerCase() : Z1[n];
}
const Nm = /* @__PURE__ */ new Map();
function Zp(n, a = Xp) {
  const i = `${a}|${n}`, r = Nm.get(i);
  if (r) return r;
  const s = { cmd: !1, ctrl: !1, shift: !1, alt: !1, code: "" };
  for (const c of n.split("+"))
    if (c === "mod")
      a ? s.cmd = !0 : (s.ctrl = !0, s.shift = !0);
    else if (c === "cmd" || c === "ctrl" || c === "shift" || c === "alt") s[c] = !0;
    else if (/^[a-z]$/.test(c))
      s.code = `Key${c.toUpperCase()}`, s.letter = c;
    else if (/^[0-9]$/.test(c)) s.code = `Digit${c}`;
    else if (Pr[c]) s.code = Pr[c];
    else throw new Error(`unknown key "${c}" in "${n}"`);
  if (!s.code) throw new Error(`no key in "${n}"`);
  return Nm.set(i, s), s;
}
new Set(["cmd+q", "cmd+h", "cmd+alt+h", "cmd+m", "cmd+ctrl+f", "cmd+z", "cmd+shift+z", "cmd+x", "cmd+c", "cmd+v", "cmd+a"].map((n) => {
  const a = Zp(n, !0);
  return [a.cmd && "cmd", a.ctrl && "ctrl", a.alt && "alt", a.shift && "shift", a.code].filter(Boolean).join("+");
}));
function W1(n, a = Xp) {
  const i = Zp(n, a), r = F1($1(i.code) ?? "");
  return a ? `${i.ctrl ? "⌃" : ""}${i.alt ? "⌥" : ""}${i.shift ? "⇧" : ""}${i.cmd ? "⌘" : ""}${r}` : [i.ctrl && "Ctrl", i.alt && "Alt", i.shift && "Shift", r].filter(Boolean).join("+");
}
const F1 = (n) => J1[n] ?? n.toUpperCase(), zm = (n) => typeof n == "boolean" ? `${n}` : n === 0 ? "0" : n, Tm = Ap, ss = (n, a) => (i) => {
  var r;
  if (a?.variants == null) return Tm(n, i?.class, i?.className);
  const { variants: s, defaultVariants: c } = a, f = Object.keys(s).map((b) => {
    const y = i?.[b], g = c?.[b];
    if (y === null) return null;
    const v = zm(y) || zm(g);
    return s[b][v];
  }), d = i && Object.entries(i).reduce((b, y) => {
    let [g, v] = y;
    return v === void 0 || (b[g] = v), b;
  }, {}), p = a == null || (r = a.compoundVariants) === null || r === void 0 ? void 0 : r.reduce((b, y) => {
    let { class: g, className: v, ...k } = y;
    return Object.entries(k).every((T) => {
      let [z, M] = T;
      return Array.isArray(M) ? M.includes({
        ...c,
        ...d
      }[z]) : {
        ...c,
        ...d
      }[z] === M;
    }) ? [
      ...b,
      g,
      v
    ] : b;
  }, []);
  return Tm(n, f, p, i?.class, i?.className);
}, I1 = ss(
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
), P1 = ss(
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
function ty({ className: n, ...a } = {}) {
  return Ot(P1(a), n);
}
const Jp = "shrink-0 cursor-pointer rounded-ui bg-transparent px-[0.2rem] py-[0.1rem] text-[0.8rem] leading-none text-subtext-0 [font-family:inherit] [border:none] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-accent", xi = "cursor-pointer rounded-ui bg-transparent text-subtext-0 [border:0] [font-family:inherit] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg disabled:cursor-not-allowed disabled:opacity-40", ey = ss(`${xi} shrink-0 focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:-2px]`, {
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
function ny({ className: n, ...a } = {}) {
  return Ot(ey(a), n);
}
const wi = "overflow-hidden rounded-ui bg-surface-1 py-[0.3rem] shadow-[0_8px_24px_rgba(0,0,0,0.45)]", wc = ss(
  "pane-context-menu__item block w-full cursor-pointer bg-transparent px-[0.9rem] py-[0.45rem] text-left text-[0.82rem] [border:none] [font-family:inherit] [transition:background_0.1s_ease] hover:bg-surface-0 disabled:cursor-not-allowed disabled:bg-transparent disabled:opacity-40",
  { variants: { danger: { true: "text-red", false: "text-fg" } }, defaultVariants: { danger: !1 } }
), ay = "my-1 h-px bg-overlay-0";
function ly({ size: n = 14, className: a }) {
  return /* @__PURE__ */ L.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true", children: [
    /* @__PURE__ */ L.jsx("circle", { cx: "3.5", cy: "8", r: "1.1" }),
    /* @__PURE__ */ L.jsx("circle", { cx: "8", cy: "8", r: "1.1" }),
    /* @__PURE__ */ L.jsx("circle", { cx: "12.5", cy: "8", r: "1.1" })
  ] });
}
function iy({ size: n = 16, className: a }) {
  return /* @__PURE__ */ L.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ L.jsx("path", { d: "M6.6 1.8h2.8l.4 1.6 1.1.6 1.5-.6 1.4 2.4-1.2 1.1v1.3l1.2 1.1-1.4 2.4-1.5-.6-1.1.6-.4 1.6H6.6l-.4-1.6-1.1-.6-1.5.6-1.4-2.4 1.2-1.1V7.3L2.2 6.2l1.4-2.4 1.5.6 1.1-.6z" }),
    /* @__PURE__ */ L.jsx("circle", { cx: "8", cy: "8", r: "2" })
  ] });
}
function ry({ size: n = 14, className: a }) {
  return /* @__PURE__ */ L.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ L.jsx("path", { d: "M3.5 3.5l9 9M12.5 3.5l-9 9" }) });
}
function $p({ size: n = 14, className: a }) {
  return /* @__PURE__ */ L.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ L.jsx("path", { d: "M8 2.5v11M2.5 8h11" }) });
}
function sy({ size: n = 14, className: a }) {
  return /* @__PURE__ */ L.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ L.jsx("rect", { x: "5.5", y: "5.5", width: "8", height: "8", rx: "1.5" }),
    /* @__PURE__ */ L.jsx("path", { d: "M10.5 3.5V3A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" })
  ] });
}
function oy({ size: n = 14, className: a }) {
  return /* @__PURE__ */ L.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ L.jsx("path", { d: "M3 8.5l3.2 3.2L13 4.5" }) });
}
const Cm = {
  connected: "host-state--connected bg-accent",
  connecting: "host-state--connecting animate-host-pulse bg-yellow",
  error: "host-state--error bg-red",
  disabled: "host-state--disabled bg-subtext-0"
};
function cy({ state: n, error: a }) {
  return /* @__PURE__ */ L.jsx(
    "span",
    {
      className: Ot("host-state inline-block h-2 w-2 shrink-0 rounded-[50%]", Cm[n] ?? Cm.disabled),
      title: n === "error" && a ? a : n
    }
  );
}
function uy({ title: n, onClose: a, children: i, testId: r }) {
  return yi(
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
            "data-testid": r,
            children: [
              /* @__PURE__ */ L.jsx("h2", { className: "m-0 text-[0.9rem] font-semibold text-fg", children: n }),
              i
            ]
          }
        )
      }
    ),
    document.body
  );
}
const dy = ["claude", "codex", "pi", "omp"].map((n) => ({ value: n, label: n })), Wp = "rounded-ui bg-surface-1 px-2 py-1 text-inherit [border:0] [font:inherit]", fy = "Another view holds this terminal's input. Take control of the terminal to answer these.";
function my(n) {
  return [n.projectId ? `in ${n.projectName ?? "a Project that is gone"}` : void 0, n.agent, n.model, n.effort ? `effort ${n.effort}` : void 0, n.worktree ? "own worktree" : void 0].filter(Boolean).join(" · ");
}
function py(n) {
  return [n.fromProvider, n.fromLabel && `“${n.fromLabel}”`].filter(Boolean).join(" ") || "another session";
}
const hy = { telegram: "Telegram", slack: "Slack", schedule: "Schedule", github: "GitHub", linear: "Linear", fake: "Test source" };
function gy(n) {
  return [hy[n.source] ?? n.source, n.senderName].filter(Boolean).join(" · ");
}
function by(n) {
  return n.task.trim().split(`
`)[0] || "Task";
}
function vy(n) {
  return n.flatMap((a) => a.items.filter((i) => i.state === "pending").map((i) => ({ card: a, item: i })));
}
function yy({ card: n, item: a, canAct: i, back: r, run: s, here: c }) {
  const f = n.efforts ?? {}, [d, p] = D.useState(a.agent), [b, y] = D.useState(a.model ?? ""), [g, v] = D.useState(a.effort ?? ""), [k, T] = D.useState(a.worktree);
  return /* @__PURE__ */ L.jsxs("div", { className: "grid gap-2 text-[0.8rem]", "data-testid": "native-cli-suggestion-details", children: [
    /* @__PURE__ */ L.jsx("div", { className: "max-h-48 overflow-y-auto whitespace-pre-wrap rounded-ui bg-surface-0 p-2", "data-testid": "native-cli-suggestion-task", children: a.task }),
    /* @__PURE__ */ L.jsxs("div", { className: "flex flex-wrap items-center gap-2", "data-testid": "native-cli-suggestion-options-form", children: [
      /* @__PURE__ */ L.jsxs("label", { className: "flex items-center gap-1", children: [
        "Agent",
        /* @__PURE__ */ L.jsx(Mc, { value: d, ariaLabel: "Agent", testId: "native-cli-suggestion-agent", onChange: p, options: dy })
      ] }),
      /* @__PURE__ */ L.jsxs("label", { className: "flex items-center gap-1", children: [
        "Model",
        /* @__PURE__ */ L.jsx("input", { type: "text", value: b, placeholder: "the agent's default", "aria-label": "Model", "data-testid": "native-cli-suggestion-model", onChange: (z) => y(z.target.value), className: Ot(Wp, "w-40") })
      ] }),
      f[d] ? /* @__PURE__ */ L.jsxs("label", { className: "flex items-center gap-1", children: [
        "Effort",
        /* @__PURE__ */ L.jsx(
          Mc,
          {
            value: f[d].includes(g) ? g : "",
            ariaLabel: "Effort",
            testId: "native-cli-suggestion-effort",
            onChange: v,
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
      /* @__PURE__ */ L.jsx("button", { type: "button", "data-testid": "native-cli-suggestion-back", onClick: r, className: be({ size: "sm" }), children: "Back" }),
      c && /* @__PURE__ */ L.jsx("button", { type: "button", disabled: !i, "data-testid": "native-cli-suggestion-here", onClick: c, className: be({ size: "sm" }), children: "Do it here" }),
      /* @__PURE__ */ L.jsx("button", { type: "button", disabled: !i, "data-testid": "native-cli-suggestion-cancel", onClick: () => s({ action: "dismiss" }), className: be({ size: "sm" }), children: "Cancel" }),
      /* @__PURE__ */ L.jsx("button", { type: "button", disabled: !i, "data-testid": "native-cli-suggestion-approve", onClick: () => s({ action: "start", agent: d, model: b.trim(), effort: f[d]?.includes(g) ? g : "", worktree: k }), className: be({ size: "sm", variant: "soft" }), children: "Approve" })
    ] })
  ] });
}
function xy({ posts: n, canAct: a, act: i }) {
  const [r, s] = D.useState(!1), [c, f] = D.useState(""), [d, p] = D.useState({}), b = !a || r, y = async (g) => {
    s(!0), f("");
    try {
      const v = await i(g);
      if (v.outcome === "refused") f(v.reason || "Perch refused");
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
      const v = d[g.id];
      return /* @__PURE__ */ L.jsxs("li", { className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]", "data-testid": "native-cli-outbox-post", "data-post": g.id, children: [
        /* @__PURE__ */ L.jsxs("div", { className: "flex items-center gap-2", children: [
          /* @__PURE__ */ L.jsxs("span", { className: "min-w-0 flex-1 truncate text-subtext-0", "data-testid": "native-cli-outbox-to", children: [
            g.kind === "report" ? "Report to " : "Reply to ",
            gy(g)
          ] }),
          /* @__PURE__ */ L.jsx("button", { type: "button", disabled: b, "data-testid": "native-cli-outbox-post-button", onClick: () => void y(v === void 0 ? { action: "post", postId: g.id } : { action: "post", postId: g.id, text: v }), className: be({ size: "sm", variant: "soft" }), children: "Post" }),
          /* @__PURE__ */ L.jsx("button", { type: "button", disabled: b || v !== void 0, "data-testid": "native-cli-outbox-edit", onClick: () => p((k) => ({ ...k, [g.id]: g.text })), className: be({ size: "sm" }), children: "Edit" }),
          /* @__PURE__ */ L.jsx("button", { type: "button", disabled: b, "data-testid": "native-cli-outbox-discard", onClick: () => void y({ action: "discard_post", postId: g.id }), className: be({ size: "sm" }), children: "Discard" })
        ] }),
        v === void 0 ? /* @__PURE__ */ L.jsx("p", { className: "m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]", "data-testid": "native-cli-outbox-text", children: g.text }) : /* @__PURE__ */ L.jsx("textarea", { "aria-label": "Reply text", "data-testid": "native-cli-outbox-editor", value: v, rows: 4, onChange: (k) => p((T) => ({ ...T, [g.id]: k.target.value })), className: Ot(Wp, "w-full resize-y") }),
        g.file && /* @__PURE__ */ L.jsxs("span", { className: "text-subtext-0", children: [
          "File: ",
          /* @__PURE__ */ L.jsx("code", { children: g.file })
        ] })
      ] }, g.id);
    }) }),
    c && /* @__PURE__ */ L.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-outbox-note", children: c })
  ] });
}
function wy({ held: n, canAct: a, act: i, onOpen: r }) {
  const [s, c] = D.useState(!1), [f, d] = D.useState(""), p = !a || s, b = async (y) => {
    c(!0), d("");
    try {
      const g = await i(y);
      g.outcome === "refused" && d(g.reason || "Perch refused");
    } finally {
      c(!1);
    }
  };
  return /* @__PURE__ */ L.jsxs("section", { "aria-label": "Messages waiting for you", className: "grid gap-1", "data-testid": "native-cli-inbound", children: [
    /* @__PURE__ */ L.jsx("h3", { className: "m-0 text-[0.8rem] font-semibold text-subtext-0", children: "Messages waiting for you" }),
    /* @__PURE__ */ L.jsx("ul", { className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0", children: n.map((y) => /* @__PURE__ */ L.jsxs("li", { className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]", "data-testid": "native-cli-held", "data-held": y.id, children: [
      /* @__PURE__ */ L.jsxs("div", { className: "flex items-center gap-2", children: [
        /* @__PURE__ */ L.jsx("span", { className: "min-w-0 flex-1 truncate text-subtext-0", "data-testid": "native-cli-held-from", children: py(y) }),
        /* @__PURE__ */ L.jsx("button", { type: "button", "data-testid": "native-cli-held-open", onClick: () => r(y.fromSessionId), className: be({ size: "sm" }), children: "Open" }),
        /* @__PURE__ */ L.jsx("button", { type: "button", disabled: p, "data-testid": "native-cli-held-deliver", onClick: () => void b({ action: "deliver", messageId: y.id }), className: be({ size: "sm", variant: "soft" }), children: "Deliver" }),
        /* @__PURE__ */ L.jsx("button", { type: "button", disabled: p, "data-testid": "native-cli-held-discard", onClick: () => void b({ action: "discard", messageId: y.id }), className: be({ size: "sm" }), children: "Discard" })
      ] }),
      /* @__PURE__ */ L.jsxs("p", { className: "m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]", "data-testid": "native-cli-held-text", children: [
        y.text,
        y.truncated ? " …" : ""
      ] })
    ] }, y.id)) }),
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
function _y({ cards: n, canAct: a, onAct: i, onClose: r, inbound: s, onSendHere: c }) {
  const [f, d] = D.useState(!1), [p, b] = D.useState({}), [y, g] = D.useState(null), v = D.useRef([]), k = vy(n), T = k.find((w) => w.item.id === y), z = s?.state.held ?? [], M = (s?.state.posts ?? []).filter((w) => w.state === "held"), G = k.length + z.length + M.length;
  gt(() => {
    G || r();
  }, [G, r]);
  const E = !a || f, K = (w, h) => {
    const x = h.outcome === "started" || h.outcome === "dismissed" || h.outcome === "handed";
    b((N) => ({ ...N, [w]: x ? "" : h.reason || (h.outcome === "partial" ? "Some tasks were not started" : "Perch refused") }));
  }, Y = async (w, h, x) => {
    d(!0);
    try {
      K(w, await i(h, x));
    } finally {
      d(!1);
    }
  }, Z = async (w) => {
    d(!0);
    try {
      let h = "";
      for (const x of new Set(k.map((N) => N.card))) {
        const N = await i(x.id, w);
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
        x.ok ? K(h.id, await i(w, { action: "handed", suggestionId: h.id })) : b((N) => ({ ...N, [h.id]: x.reason || "The message was not sent" }));
      } finally {
        d(!1);
      }
    }
  };
  return /* @__PURE__ */ L.jsxs(Sh, { title: T ? "Pending decision" : `Pending decisions (${G})`, onClose: r, testId: "terminal-decisions", children: [
    !a && /* @__PURE__ */ L.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-lease", children: fy }),
    T ? /* @__PURE__ */ L.jsxs(L.Fragment, { children: [
      p[T.item.id] && /* @__PURE__ */ L.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: p[T.item.id] }),
      /* @__PURE__ */ L.jsx(
        yy,
        {
          card: T.card,
          item: T.item,
          canAct: !E,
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
              v.current[x] = N;
            },
            tabIndex: 0,
            autoFocus: x === 0,
            "data-testid": "native-cli-suggestion",
            "data-suggestion": h.id,
            className: "flex items-center gap-2 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem] focus-visible:outline focus-visible:outline-1 focus-visible:outline-fg",
            onKeyDown: (N) => {
              N.nativeEvent.isComposing || (N.key === "Enter" && N.target === N.currentTarget && !E ? (N.preventDefault(), Y(h.id, w.id, { action: "start", suggestionId: h.id })) : N.key === "ArrowDown" ? (N.preventDefault(), v.current[x + 1]?.focus()) : N.key === "ArrowUp" && (N.preventDefault(), v.current[x - 1]?.focus()));
            },
            children: [
              /* @__PURE__ */ L.jsxs("button", { type: "button", title: h.task, "data-testid": "native-cli-suggestion-open", onClick: () => g(h.id), className: "grid min-w-0 flex-1 gap-0.5 text-left text-inherit [background:none] [border:0] [font:inherit]", children: [
                /* @__PURE__ */ L.jsx("span", { className: "truncate", "data-testid": "native-cli-suggestion-name", children: by(h) }),
                p[h.id] ? /* @__PURE__ */ L.jsx("span", { className: "truncate text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: p[h.id] }) : /* @__PURE__ */ L.jsx("span", { className: "truncate text-subtext-0", "data-testid": "native-cli-suggestion-options", children: my(h) })
              ] }),
              /* @__PURE__ */ L.jsx("button", { type: "button", disabled: E, "data-testid": "native-cli-suggestion-approve", onClick: () => void Y(h.id, w.id, { action: "start", suggestionId: h.id }), className: be({ size: "sm", variant: "soft" }), children: "Approve" }),
              /* @__PURE__ */ L.jsx("button", { type: "button", disabled: E, "data-testid": "native-cli-suggestion-cancel", onClick: () => void Y(h.id, w.id, { action: "dismiss", suggestionId: h.id }), className: be({ size: "sm" }), children: "Cancel" })
            ]
          },
          h.id
        )) }),
        p.all && /* @__PURE__ */ L.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: p.all }),
        /* @__PURE__ */ L.jsxs("div", { className: "flex justify-end gap-2", children: [
          /* @__PURE__ */ L.jsx("button", { type: "button", disabled: E, "data-testid": "native-cli-suggestion-cancel-all", onClick: () => void Z({ action: "dismiss" }), className: be({ size: "sm" }), children: "Cancel all" }),
          /* @__PURE__ */ L.jsx("button", { type: "button", disabled: E, "data-testid": "native-cli-suggestion-approve-all", onClick: () => void Z({ action: "start_all" }), className: be({ size: "sm", variant: "soft" }), children: "Approve all" })
        ] })
      ] }),
      s && M.length > 0 && /* @__PURE__ */ L.jsx(xy, { posts: M, canAct: a, act: s.act }),
      s && z.length > 0 && /* @__PURE__ */ L.jsx(wy, { held: z, canAct: a, act: s.act, onOpen: s.onOpen })
    ] })
  ] });
}
//! markdown.mjs: how much of a Markdown file the preview renders, cut where the web cuts it (`renderFilePreview` in
//! `packages/web/src/markdown.ts`). The document itself is drawn by the window's Markdown engine (`MarkdownPreview` in
//! `sdk.mjs`, `perch-markdown`).
const Hr = 2e5;
function ky(n) {
  if (n.length <= Hr) return { source: n, truncated: !1 };
  const a = n.lastIndexOf(`
`, Hr);
  return { source: n.slice(0, a > 0 ? a : Hr), truncated: !0 };
}
function Sy(n) {
  const a = String(n ?? "").trim().split(/\n\s*\n/), i = (r, s) => {
    if (/^\s*(```|~~~)/.test(r)) return 0;
    const c = (s === "top" ? r.split(`
`)[0] : r.split(`
`).pop()) ?? "", f = r.split(`
`)[0], d = /^\s*(#{1,6})\s/.exec(s === "top" ? f : c);
    return d ? Math.round((s === "top" ? 0.6 : 0.3) * [1.25, 1.12, 1, 1, 1, 1][d[1].length - 1] * 1e4) / 1e4 : /^\s*([-*+]|\d+[.)])\s/.test(f) ? s === "top" ? 0.3 : 0.5 : /^\s*\|/.test(f) ? 0.46 : /^\s*>/.test(f) ? 0.4 : /^\s*([-*_])(\s*\1){2,}\s*$/.test(c) ? 0.75 : 0;
  };
  return { top: i(a[0] ?? "", "top"), bottom: i(a[a.length - 1] ?? "", "bottom") };
}
//! The host this copy of the runtime serves (`bindHost`, from the screen's `screen.js`). Each screen's folder has its
//! own runtime, and each copy of the screen (each pane's header, each time a floating screen opens) its own host, but
//! the mods share one script context: `globalThis.perch` is not this folder's. `@perch/sdk` and the web modules the
//! native chat runs on (`chat/`) read it here.
let Ur = null;
const Ey = (n) => {
  Ur = n;
};
function dt() {
  const n = (typeof Ur == "function" ? Ur() : Ur) ?? globalThis.perch;
  if (!n) throw new Error("@perch/sdk: no perch host (globalThis.perch) is set");
  return n;
}
const zr = 4, sa = 8, Ny = "flex w-full cursor-pointer items-center justify-between gap-3 px-[0.9rem] py-[0.4rem] text-left text-[0.82rem] text-fg max-[700px]:min-h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-40", Mm = (n) => n.text ?? (typeof n.label == "string" ? n.label : n.value);
function zy({ value: n, onChange: a, options: i, className: r, ariaLabel: s, testId: c, id: f, title: d, disabled: p, placeholder: b, freeText: y, onKeyDown: g }) {
  const v = D.useId(), [k, T] = D.useState(!1), [z, M] = D.useState(-1), [G, E] = D.useState(!1), K = D.useRef(null), Y = D.useRef(null), [Z, I] = D.useState({}), w = D.useRef({ text: "", at: 0 }), h = y && G && n ? i.filter((q) => Mm(q).toLowerCase().includes(n.toLowerCase()) || q.value.toLowerCase().includes(n.toLowerCase())) : i, x = i.find((q) => q.value === n), N = (q) => `${v}-${q}`;
  function S(q) {
    p || (M(q), T(!0));
  }
  function A() {
    T(!1), E(!1), M(-1);
  }
  function B(q) {
    !q || q.disabled || (a(q.value), A());
  }
  function W(q, U) {
    for (let j = 1; j <= h.length; j++) {
      const Q = (q + U * j + h.length * j) % h.length;
      if (!h[Q].disabled) return Q;
    }
    return q;
  }
  const F = () => h.findIndex((q) => !q.disabled), C = () => h.length - 1 - [...h].reverse().findIndex((q) => !q.disabled);
  Ha(() => {
    if (!k || !K.current) {
      I((at) => at.left === void 0 ? at : {});
      return;
    }
    const q = K.current.getBoundingClientRect(), U = window.innerHeight - q.bottom - zr - sa, j = q.top - zr - sa, Q = U < 160 && j > U;
    I({
      position: "fixed",
      left: Math.min(Math.max(sa, q.left), Math.max(sa, window.innerWidth - q.width - sa)),
      // As wide as its longest label (a session title, a path), never wider than the window.
      width: "max-content",
      minWidth: q.width,
      maxWidth: window.innerWidth - 2 * sa,
      maxHeight: Math.min(Q ? j : U, 320),
      ...Q ? { bottom: window.innerHeight - q.top + zr } : { top: q.bottom + zr },
      overflowY: "auto"
    });
  }, [k, h.length]), Ha(() => {
    const q = Y.current;
    if (!k || !q || Z.left === void 0) return;
    const U = q.getBoundingClientRect().right, j = window.innerWidth - sa;
    U > j && I((Q) => ({ ...Q, left: Math.max(sa, Number(Q.left) - (U - j)) }));
  }, [k, Z]), gt(() => {
    if (!k) return;
    const q = (U) => {
      const j = U.target;
      (j === document || j instanceof Node && K.current && j.contains(K.current)) && A();
    };
    return window.addEventListener("resize", A), window.addEventListener("scroll", q, !0), () => {
      window.removeEventListener("resize", A), window.removeEventListener("scroll", q, !0);
    };
  }, [k]), gt(() => {
    const q = k && z >= 0 ? document.getElementById(N(z)) : null, U = Y.current;
    !q || !U || (q.offsetTop < U.scrollTop ? U.scrollTop = q.offsetTop : q.offsetTop + q.offsetHeight > U.scrollTop + U.clientHeight && (U.scrollTop = q.offsetTop + q.offsetHeight - U.clientHeight));
  }, [k, z]), Ip(k, (q) => {
    q || A();
  }, K, Y);
  function R(q) {
    if (q.nativeEvent.isComposing) return;
    const U = () => {
      q.preventDefault(), q.stopPropagation();
    }, { key: j } = q;
    if (k) {
      if (j === "Escape") {
        U(), A();
        return;
      } else if (j === "Tab")
        A();
      else if (j === "ArrowDown" || j === "ArrowUp") {
        U(), h.length && M(z < 0 ? j === "ArrowDown" ? F() : C() : W(z, j === "ArrowDown" ? 1 : -1));
        return;
      } else if (j === "Home" && !y) {
        U(), M(F());
        return;
      } else if (j === "End" && !y) {
        U(), M(C());
        return;
      } else if (j === "Enter" || j === " " && !y) {
        if (z >= 0 && h[z]) {
          U(), B(h[z]);
          return;
        }
        if (!y) {
          U(), A();
          return;
        }
      } else if (!y && j.length === 1 && !q.metaKey && !q.ctrlKey && !q.altKey) {
        const Q = Date.now();
        w.current = { text: (Q - w.current.at > 600 ? "" : w.current.text) + j.toLowerCase(), at: Q };
        const at = Math.max(z, 0), lt = [...h.slice(at + (w.current.text.length === 1 ? 1 : 0)), ...h.slice(0, at + 1)].find((ut) => !ut.disabled && Mm(ut).toLowerCase().startsWith(w.current.text));
        lt && (U(), M(h.indexOf(lt)));
        return;
      }
    } else if (j === "ArrowDown" || j === "ArrowUp" || !y && (j === "Enter" || j === " ")) {
      U(), S(Math.max(0, h.findIndex((Q) => Q.value === n)));
      return;
    }
    g?.(q);
  }
  const $ = {
    ref: (q) => {
      K.current = q;
    },
    id: f,
    title: d,
    disabled: p,
    "aria-label": s,
    "aria-expanded": k,
    "aria-controls": k ? v : void 0,
    "aria-activedescendant": k && z >= 0 ? N(z) : void 0,
    "data-testid": c,
    onKeyDown: R
  };
  return /* @__PURE__ */ L.jsxs(L.Fragment, { children: [
    y ? /* @__PURE__ */ L.jsx(
      "input",
      {
        ...$,
        type: "text",
        role: "combobox",
        "aria-autocomplete": "list",
        autoComplete: "off",
        placeholder: b,
        className: r,
        value: n,
        onChange: (q) => {
          a(q.target.value), E(!0), k ? M(-1) : (M(-1), T(!0));
        },
        onBlur: () => A()
      }
    ) : /* @__PURE__ */ L.jsxs(
      "button",
      {
        ...$,
        type: "button",
        role: "combobox",
        "aria-haspopup": "listbox",
        "data-value": n,
        className: Ot("inline-flex items-center justify-between gap-2 text-left [font-family:inherit] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50", r),
        onClick: () => k ? A() : S(Math.max(0, h.findIndex((q) => q.value === n))),
        children: [
          /* @__PURE__ */ L.jsx("span", { className: "min-w-0 flex-1 truncate", children: x ? x.label : b ?? "" }),
          /* @__PURE__ */ L.jsx(Xc, { open: !0, className: "shrink-0 text-subtext-0" })
        ]
      }
    ),
    k && h.length > 0 && yi(
      /* @__PURE__ */ L.jsx(
        "div",
        {
          ref: Y,
          id: v,
          role: "listbox",
          "aria-label": s,
          className: Ot("z-[9999]", wi),
          style: Z,
          onMouseDown: (q) => {
            q.preventDefault(), q.stopPropagation();
          },
          onClick: (q) => q.stopPropagation(),
          children: h.map((q, U) => /* @__PURE__ */ L.jsxs(
            "div",
            {
              id: N(U),
              role: "option",
              "aria-selected": q.value === n,
              "aria-disabled": q.disabled || void 0,
              "data-value": q.value,
              className: Ot(Ny, U === z && !q.disabled && "bg-surface-0"),
              onMouseEnter: () => {
                q.disabled || M(U);
              },
              onClick: () => B(q),
              children: [
                /* @__PURE__ */ L.jsx("span", { className: "min-w-0 truncate", children: q.label }),
                q.value === n && /* @__PURE__ */ L.jsx("span", { "aria-hidden": "true", className: "shrink-0 text-accent", children: "✓" })
              ]
            },
            q.value
          ))
        }
      ),
      document.body
    )
  ] });
}
const Am = 230, Ty = 370;
function Cy({ x: n, y: a, readOnly: i, canUndo: r, canRedo: s, hasSelection: c, onClose: f, actions: d }) {
  const p = D.useRef(null);
  gt(() => {
    const v = (T) => {
      p.current?.contains(T.target) || f();
    }, k = (T) => {
      T.key === "Escape" && (T.preventDefault(), f());
    };
    return document.addEventListener("mousedown", v), document.addEventListener("keydown", k), window.addEventListener("blur", f), window.addEventListener("resize", f), () => {
      document.removeEventListener("mousedown", v), document.removeEventListener("keydown", k), window.removeEventListener("blur", f), window.removeEventListener("resize", f);
    };
  }, [f]);
  const b = (v, k) => Cc(vh ? v : k), y = (v, k, T, z, M = !1) => /* @__PURE__ */ L.jsxs("button", { type: "button", className: Ot(yh(), "flex items-center justify-between gap-6"), "data-testid": T, disabled: M, onClick: k, children: [
    /* @__PURE__ */ L.jsx("span", { children: v }),
    /* @__PURE__ */ L.jsx("span", { className: "text-[0.72rem] text-subtext-0", children: z })
  ] }), g = d.askAgent;
  return yi(
    /* @__PURE__ */ L.jsxs(
      "div",
      {
        ref: p,
        className: wi,
        "data-testid": "editor-context-menu",
        style: {
          position: "fixed",
          top: Math.max(8, Math.min(a, window.innerHeight - Ty - 8)),
          left: Math.max(8, Math.min(n, window.innerWidth - Am - 8)),
          zIndex: 9999,
          minWidth: Am
        },
        onContextMenu: (v) => v.preventDefault(),
        children: [
          g && /* @__PURE__ */ L.jsxs(L.Fragment, { children: [
            y(c ? "Ask agent about selection…" : "Ask agent about file…", g, "editor-menu-ask-agent", ""),
            /* @__PURE__ */ L.jsx("div", { className: Gr })
          ] }),
          y("Undo", d.undo, "editor-menu-undo", b("cmd+z", "ctrl+z"), i || !r),
          y("Redo", d.redo, "editor-menu-redo", b("cmd+shift+z", "ctrl+y"), i || !s),
          /* @__PURE__ */ L.jsx("div", { className: Gr }),
          y("Cut", d.cut, "editor-menu-cut", b("cmd+x", "ctrl+x"), i || !c),
          y("Copy", d.copy, "editor-menu-copy", b("cmd+c", "ctrl+c"), !c),
          y("Paste", d.paste, "editor-menu-paste", b("cmd+v", "ctrl+v"), i),
          y("Select All", d.selectAll, "editor-menu-select-all", b("cmd+a", "ctrl+a")),
          /* @__PURE__ */ L.jsx("div", { className: Gr }),
          y("Find…", d.find, "editor-menu-find", b("cmd+f", "ctrl+f")),
          !i && y("Replace…", d.replace, "editor-menu-replace", b("cmd+alt+f", "ctrl+h")),
          y("Go to Line…", d.gotoLine, "editor-menu-goto", Cc("ctrl+g"))
        ]
      }
    ),
    document.body
  );
}
const My = "box-border min-h-[44px] cursor-pointer rounded-ui bg-transparent px-[0.7rem] py-[0.45rem] text-subtext-0 no-underline [border:0] [font-family:inherit] [font-weight:inherit] [line-height:inherit] text-[0.85rem] hover:bg-surface-1 hover:text-fg focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:2px] disabled:cursor-default disabled:opacity-[0.55]", Ay = "m-0 mt-[0.4rem] text-[0.78rem] text-subtext-0", jy = "m-0 mb-2 text-[0.82rem] text-subtext-0", Fp = "rounded-ui bg-surface-1 text-fg [font-family:inherit]", Vc = `${Fp} px-2 py-[0.3rem] text-[0.8rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, Oy = `${Vc} min-w-[5.5rem] shrink-0`, Kc = `${Fp} min-h-[1.7rem] min-w-0 px-[0.55rem] py-[0.35rem] text-[0.82rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, Ry = `${Kc} flex-1 max-[700px]:flex-[1_1_100%]`, Dy = `${Kc} w-20 flex-[0_0_5rem] max-[700px]:w-24 max-[700px]:flex-[1_1_6rem]`, By = `${Kc} flex-[1_1_100%]`, Hy = "flex flex-wrap items-center gap-[0.4rem]", Uy = "m-0 mb-2 flex list-none flex-col gap-[0.3rem] p-0", qy = "flex items-center gap-2 max-[700px]:flex-wrap rounded-ui bg-surface-1 px-2 py-[0.35rem] text-[0.82rem]", Ly = `settings-modal__host-row ${qy}`, Gy = "min-w-0 overflow-hidden font-semibold text-ellipsis whitespace-nowrap text-fg", Yy = "min-w-0 flex-1 max-[700px]:basis-full overflow-hidden text-[0.78rem] text-ellipsis whitespace-nowrap text-subtext-0", Qc = "shrink-0 cursor-pointer rounded-ui px-[0.7rem] py-[0.35rem] max-[700px]:min-h-11 text-[0.82rem] [border:none] [font-family:inherit] [transition:opacity_0.12s_ease] hover:opacity-[0.85] disabled:cursor-default disabled:opacity-[0.55]", Vy = `${Qc} bg-accent font-semibold text-panel-bg`, Ky = `${Qc} bg-surface-1 text-fg`, Qy = `${Qc} bg-surface-1 text-red`;
function Xc({ open: n, size: a = 12, className: i }) {
  return /* @__PURE__ */ L.jsx("svg", { className: i, width: a, height: a, viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ L.jsx("path", { d: n ? "M2.5 4.5 6 8l3.5-3.5" : "M4.5 2.5 8 6l-3.5 3.5" }) });
}
function Xy({ label: n, items: a, testId: i, side: r = "right", up: s = !1, maxHeight: c = 320 }) {
  const [f, d] = D.useState(!1), [p, b] = D.useState(!1), y = D.useRef(null), g = D.useRef(null), v = () => [...g.current?.querySelectorAll('[role="menuitem"]') ?? []];
  gt(() => {
    f && p && (v()[0]?.focus(), b(!1));
  }, [f, p]);
  const k = () => {
    d(!0), b(!0);
  }, T = (M) => {
    (M.key === "ArrowRight" || M.key === "Enter" || M.key === " ") && (M.preventDefault(), k());
  }, z = (M) => {
    const G = v(), E = G.findIndex((K) => K === document.activeElement);
    M.key === "ArrowDown" || M.key === "ArrowUp" ? (M.preventDefault(), G[(E + (M.key === "ArrowDown" ? 1 : G.length - 1)) % G.length]?.focus()) : (M.key === "ArrowLeft" || M.key === "Escape") && (M.preventDefault(), M.stopPropagation(), d(!1), y.current?.focus());
  };
  return /* @__PURE__ */ L.jsxs("div", { className: "group/submenu relative", children: [
    /* @__PURE__ */ L.jsxs(
      "button",
      {
        ref: y,
        type: "button",
        role: "menuitem",
        "aria-haspopup": "menu",
        "aria-expanded": f,
        className: Ot(wc(), "flex items-center justify-between gap-2"),
        "data-testid": i,
        onClick: () => f ? d(!1) : k(),
        onKeyDown: T,
        children: [
          /* @__PURE__ */ L.jsx("span", { className: "truncate", children: n }),
          /* @__PURE__ */ L.jsx(Xc, { open: !1, size: 10 })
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
          wi,
          "absolute z-10 w-60 overflow-y-auto",
          r === "right" ? "left-full" : "right-full",
          s ? "bottom-0" : "top-0",
          f ? "block" : "hidden group-hover/submenu:block"
        ),
        style: { maxHeight: c },
        onKeyDown: z,
        children: a.map((M) => /* @__PURE__ */ L.jsx("button", { type: "button", role: "menuitem", className: wc(), "data-testid": M.testId, onClick: M.onSelect, children: /* @__PURE__ */ L.jsx("span", { className: "block truncate", children: M.label }) }, M.key))
      }
    )
  ] });
}
function Zy(n) {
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
  return !!n.parentSessionId && n.parentSessionId !== n.id && a.some((i) => i.id === n.parentSessionId);
}
function Jy(n) {
  const a = /* @__PURE__ */ new Map();
  for (const i of n)
    kc(i, n) && a.set(i.parentSessionId, [...a.get(i.parentSessionId) ?? [], i]);
  return a.size ? n.filter((i) => !kc(i, n)).flatMap((i) => [i, ...a.get(i.id) ?? []]) : n;
}
const Tr = 6, jm = 8;
function $y(n, a = {}) {
  const { minWidth: i = 220, align: r = "right", minSpaceAbove: s = 100 } = a, c = n.getBoundingClientRect(), f = window.innerWidth, d = window.innerHeight, p = r === "right" ? { right: Math.max(0, f - c.right) } : { left: Math.max(0, c.left) }, b = c.top - Tr - jm, y = d - c.bottom - Tr - jm;
  return b >= s ? {
    position: "fixed",
    bottom: d - c.top + Tr,
    ...p,
    minWidth: i,
    maxHeight: Math.min(b, d * 0.75),
    overflowY: "auto"
  } : {
    position: "fixed",
    top: c.bottom + Tr,
    ...p,
    minWidth: i,
    maxHeight: Math.min(y, d * 0.75),
    overflowY: "auto"
  };
}
function Ip(n, a, i, r) {
  gt(() => {
    if (!n) return;
    function s(f) {
      const d = f.target, p = i.current?.contains(d) ?? !1, b = r.current?.contains(d) ?? !1;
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
function Wy({ icon: n, fallback: a }) {
  const [i, r] = D.useState(!1);
  return gt(() => r(!1), [n]), !n || i ? /* @__PURE__ */ L.jsx(L.Fragment, { children: a }) : /* @__PURE__ */ L.jsx("img", { src: n, alt: "", width: 14, height: 14, className: "size-[14px] rounded-[2px] object-contain", referrerPolicy: "no-referrer", onError: () => r(!0) });
}
const Fy = ["application/zip", "application/x-tar", "application/gzip"];
function Pp(n) {
  const a = n ?? "";
  if (a.startsWith("image/")) return "image";
  if (a.startsWith("video/")) return "video";
  if (a.startsWith("audio/")) return "audio";
  if (a === "application/pdf") return "pdf";
  if (Fy.includes(a)) return "archive";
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
const Iy = 50 * 1024 * 1024, Om = 1.25, Py = 0.05, tx = 16384, ex = "inline-flex items-center justify-center", Cr = Ot(xi, ex, "min-h-8 min-w-8 px-2 text-[0.75rem] max-[700px]:min-h-11 max-[700px]:min-w-11"), ec = Ot(xi, "inline-flex min-h-8 items-center px-2"), nx = { pdf: "PDF document", audio: "Audio", video: "Video" };
let ax = 0;
function lx(n) {
  return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
function ix(n, a, i) {
  const r = a ? Math.min(8, tx / Math.max(a.width, a.height)) : 1, s = i === "in" ? n * Om : i === "out" ? n / Om : 1;
  return Math.min(r, Math.max(Math.min(Py, r), s));
}
function rx(n, a) {
  return typeof n != "string" || !n.startsWith("/") ? null : `${n.replace(/\/+$/, "")}/${a.replace(/^\/+/, "")}`;
}
function sx({ media: n, workspaceId: a, metadata: i, onFail: r }) {
  const s = D.useMemo(() => `media-${++ax}`, []), [c, f] = D.useState(null), [d, p] = D.useState("fit");
  gt(() => {
    let T = !0;
    return n.open(s, { workspaceId: a, path: i.path, mediaType: i.mediaType ?? "", size: i.size }).then((z) => {
      T && f(z ?? { width: 0, height: 0 });
    }, (z) => {
      T && r(String(z?.message ?? z));
    }), () => {
      T = !1, n.release(s);
    };
  }, [s]), gt(() => {
    n.setZoom(s, d === "fit" ? null : d);
  }, [s, d]);
  const b = c !== null && c.width > 0 && c.height > 0, y = () => d !== "fit" ? d : n.fitScale(s) ?? 1, g = (T) => p(ix(y(), c, T)), v = (T) => {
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
      D.createElement("button", { type: "button", className: Cr, "aria-label": "Zoom out", title: "Zoom out (-)", disabled: !b, onClick: () => g("out") }, "−"),
      D.createElement("button", { type: "button", className: Cr, "aria-label": "Zoom in", title: "Zoom in (+)", disabled: !b, onClick: () => g("in") }, "+"),
      D.createElement("button", { type: "button", className: Ot(Cr, d === "fit" && "text-fg"), "aria-pressed": d === "fit", onClick: () => p("fit") }, "Fit"),
      D.createElement("button", { type: "button", className: Ot(Cr, d === 1 && "text-fg"), "aria-pressed": d === 1, title: "Actual size (0)", disabled: !b, onClick: () => g("actual") }, "100%"),
      D.createElement("span", { role: "status", className: "px-1", "data-testid": "workspace-image-info" }, b ? `${c.width} × ${c.height} · ${k}` : "")
    ),
    D.createElement("div", {
      className: "flex min-h-0 min-w-0 flex-1",
      tabIndex: 0,
      "aria-label": `${i.name} image. Plus and minus zoom, 0 shows actual size, arrow keys pan.`,
      onKeyDown: v
    }, c === null ? D.createElement("span", { className: "m-auto text-[0.8rem] text-subtext-0", role: "status" }, "Loading…") : D.createElement("div", { className: "relative min-h-0 min-w-0 flex-1", "data-perch-engine": "image", "data-perch-key": s, "data-testid": "workspace-file-image" }))
  );
}
function ox({ workspaceId: n, metadata: a, perch: i }) {
  const [r, s] = D.useState(!1), c = i.mediaFile?.(n, a.path) ?? { root: null, extraction: null }, f = c.extraction, d = Pp(a.mediaType), p = rx(c.root, a.path), b = p === null, y = d === "archive", g = d === "image" && a.size > Iy, v = d !== void 0 && !y && !b && !g;
  let k = "Open this file in Quick Look or its default app.";
  b ? k = "Use your SSH tools to download this file. Perch will not open a remote path on this machine." : y && (k = "Extract into a new folder beside this archive. Existing files are never overwritten.");
  let T = "No preview for this file type";
  b ? T = "Remote media is not available yet" : y ? T = "Compressed archive" : g ? (T = "Image too large to preview", k = `This image is ${Math.round(a.size / 1048576)} MB. Open it in Quick Look or its default app.`) : r && (T = "Preview unavailable", d === "image" && (k = "The image may be corrupt or in a format Perch cannot decode. Open it in Quick Look or its default app."));
  const z = (G) => {
    try {
      i.media[G](p);
    } catch (E) {
      console.error(`perch-media ${G}: ${E?.message ?? E}`);
    }
  }, M = d === "pdf" || d === "audio" || d === "video";
  return D.createElement(
    "section",
    { className: "flex min-h-0 min-w-0 flex-1 flex-col", "aria-label": `Previewing ${a.path}`, "data-testid": "workspace-file-asset" },
    D.createElement(
      "header",
      { className: "flex shrink-0 flex-wrap items-center gap-2 px-3 py-2 text-[0.75rem]" },
      D.createElement("strong", { className: "min-w-0 flex-1 truncate", title: a.path }, a.path),
      y && D.createElement(
        "button",
        { type: "button", className: ec, disabled: f?.state === "loading", onClick: () => i.command("files.extract", { workspaceId: n, path: a.path }) },
        f?.state === "loading" ? "Extracting…" : "Extract"
      ),
      !b && D.createElement("button", { type: "button", className: ec, onClick: () => z("quickLook") }, "Quick Look"),
      !b && D.createElement("button", { type: "button", className: ec, onClick: () => z("openDefault") }, "Open with Default App")
    ),
    f?.state === "ready" && D.createElement("p", { role: "status", className: "m-0 px-3 py-2 text-[0.75rem] text-subtext-0" }, `Extracted to ${f.destination}. Find it in the file tree.`),
    f?.state === "error" && D.createElement("p", { role: "alert", className: "m-0 px-3 py-2 text-[0.75rem] text-red" }, f.error),
    !v || r ? D.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0" },
      D.createElement("strong", { className: "text-fg" }, T),
      D.createElement("span", null, k)
    ) : d === "image" ? D.createElement(sx, { media: i.media, workspaceId: n, metadata: a, onFail: () => s(!0) }) : M && D.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0", "data-testid": "workspace-file-card" },
      D.createElement("strong", { className: "text-fg" }, a.name),
      D.createElement("span", null, `${nx[d]} · ${lx(a.size)}`),
      D.createElement("span", null, "Perch does not play or render this file. Open it in Quick Look or its default app.")
    )
  );
}
function cx(n, a = !1) {
  const i = n.toLowerCase();
  if (a) return { kind: /^(node_modules|packages|crates|vendor)$/.test(i) ? "package" : i === "lib" ? "library" : "folder", tone: "text-subtext-0" };
  if (/^(package\.json|cargo\.toml|go\.mod|pyproject\.toml|gemfile|composer\.json)$/.test(i)) return { kind: "package", tone: "text-peach" };
  if (/^(dockerfile|containerfile)(\.|$)/.test(i)) return { kind: "package", tone: "text-blue" };
  if (/^(\.gitignore|\.gitattributes|\.gitmodules)$/.test(i)) return { kind: "branch", tone: "text-subtext-0" };
  if (/\.(tsx|jsx)$/.test(i)) return { kind: "react", tone: "text-blue" };
  if (/\.(css|scss|sass|less)$/.test(i)) return { kind: "style", tone: "text-mauve" };
  if (/\.(md|mdx|txt|rst)$/.test(i) || /^(readme|license|copying)(\.|$)/.test(i)) return { kind: "book", tone: "text-subtext-0" };
  if (/\.(json|jsonc|ya?ml|toml|lock|ini|conf)$/.test(i) || /^\.env(\.|$)/.test(i)) return { kind: "config", tone: "text-yellow" };
  if (/\.(png|jpe?g|gif|webp|svg|ico|avif)$/.test(i)) return { kind: "image", tone: "text-mauve" };
  const r = i.split(".").at(-1) ?? "", s = {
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
  }, c = n.includes(".") && Object.hasOwn(s, r) ? s[r] : void 0;
  return c ? { kind: "language", tone: c[1], text: c[0] } : /\.(html?|vue|svelte)$/.test(i) ? { kind: "code", tone: "text-peach" } : { kind: "file", tone: "text-subtext-0" };
}
const ux = {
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
function dx({ name: n, directory: a = !1, open: i = !1 }) {
  const { kind: r, tone: s, text: c } = cx(n, a);
  return /* @__PURE__ */ L.jsxs("svg", { className: Ot("size-[calc(14px*var(--zoom,1))] shrink-0", s), "data-file-icon": r, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.25", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    r === "react" ? /* @__PURE__ */ L.jsxs(L.Fragment, { children: [
      /* @__PURE__ */ L.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5" }),
      /* @__PURE__ */ L.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(60 8 8)" }),
      /* @__PURE__ */ L.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(120 8 8)" }),
      /* @__PURE__ */ L.jsx("circle", { cx: "8", cy: "8", r: "1" })
    ] }) : c ? /* @__PURE__ */ L.jsx("text", { x: "8", y: "11", textAnchor: "middle", fill: "currentColor", stroke: "none", fontSize: "8", fontWeight: "600", fontFamily: "var(--font-mono)", children: c }) : /* @__PURE__ */ L.jsx("path", { d: r === "folder" && i ? "M2 5V3h4l2 2h5v2M2 7h13l-2 6H2z" : ux[r] }),
    r === "branch" && /* @__PURE__ */ L.jsxs(L.Fragment, { children: [
      /* @__PURE__ */ L.jsx("circle", { cx: "4", cy: "3", r: "1.5" }),
      /* @__PURE__ */ L.jsx("circle", { cx: "4", cy: "13", r: "1.5" }),
      /* @__PURE__ */ L.jsx("circle", { cx: "12", cy: "3", r: "1.5" })
    ] }),
    r === "image" && /* @__PURE__ */ L.jsx("circle", { cx: "10.5", cy: "5", r: "1" })
  ] });
}
const fx = { unmodified: "", modified: "M", added: "A", deleted: "D", renamed: "R", copied: "C", typeChanged: "T", untracked: "U", ignored: "I", conflicted: "!" }, Rm = (n) => typeof n == "string" ? fx[n] ?? "?" : "?", Dm = (n) => typeof n == "string" ? n === "unmodified" ? "unmodified" : n === "typeChanged" ? "type changed" : n : `unknown (${n.unknown})`;
function th(n) {
  const a = Rm(n.index), i = Rm(n.worktree), r = a === "!" || i === "!", s = r ? "!" : n.staged && n.unstaged ? `${a || "?"}/${i || "?"}` : n.staged ? a : i || a, c = `Git · Index: ${Dm(n.index)}; working tree: ${Dm(n.worktree)}${n.originalPath ? `; from ${n.originalPath}` : ""}`, f = r || s.includes("D") ? "text-red" : s === "U" || s === "A" || s === "C" ? "text-green" : s.includes("?") || s === "I" ? "text-subtext-0" : "text-yellow";
  return { label: s, title: c, tone: f };
}
function mx(n) {
  const a = /* @__PURE__ */ new Map();
  for (const i of n) {
    const r = i.path.replace(/\/+$/, "");
    if (a.set(r, { ...a.get(r), entry: i }), !th(i).label || i.index === "ignored" || i.worktree === "ignored") continue;
    const s = [r];
    i.originalPath && (i.index === "renamed" || i.worktree === "renamed") && s.push(i.originalPath);
    for (const c of s) {
      let f = c.lastIndexOf("/");
      for (; f > 0; ) {
        const d = c.slice(0, f), p = a.get(d);
        a.set(d, { ...p, containsChanges: !0, conflicted: p?.conflicted || i.index === "conflicted" || i.worktree === "conflicted" }), f = d.lastIndexOf("/");
      }
    }
  }
  return a;
}
function px({ decoration: n, directory: a = !1 }) {
  if (!n) return null;
  if (a && n.containsChanges) return /* @__PURE__ */ L.jsx("span", { className: Ot("ml-1 size-1 shrink-0 rounded-full", n.conflicted ? "bg-red" : "bg-yellow"), role: "img", "aria-label": n.conflicted ? "Contains Git conflicts" : "Contains Git changes", title: n.conflicted ? "Contains Git conflicts" : "Contains Git changes", "data-testid": "file-git-summary" });
  if (!n.entry) return null;
  const { label: i, title: r, tone: s } = th(n.entry);
  return i ? /* @__PURE__ */ L.jsx("span", { className: Ot("ml-1 shrink-0 text-[10px] tabular-nums [font-family:var(--font-mono)]", s), "aria-label": r, title: r, "data-testid": "file-git-marker", children: i }) : null;
}
const hx = "mode-switch group ml-auto flex items-center gap-[0.4rem] bg-transparent p-[0.2rem] [border:none] [font-family:inherit]", eh = "text-[0.72rem] font-semibold tracking-[0.03em] text-overlay-1 uppercase [transition:color_0.15s_ease]", gx = `${eh} group-aria-[checked=false]:text-accent`, bx = `${eh} group-aria-checked:text-accent`, vx = "relative h-[1.3rem] w-[2.4rem] shrink-0 rounded-[999px] border border-overlay-0 bg-surface-1 [transition:background_0.15s_ease] group-aria-checked:border-accent group-aria-checked:bg-panel-bg", yx = "absolute top-px left-px h-[1.1rem] w-[1.1rem] rounded-[50%] bg-fg [box-shadow:0_1px_2px_rgba(0,0,0,0.3)] [transition:transform_0.15s_ease,background_0.15s_ease] group-aria-checked:bg-accent group-aria-checked:[transform:translateX(1.1rem)]";
function xx({
  mode: n,
  onChange: a,
  testId: i = "mode-switch",
  disabled: r = !1
}) {
  const s = n === "cli";
  return /* @__PURE__ */ L.jsxs(
    "button",
    {
      type: "button",
      className: hx,
      "data-testid": i,
      role: "switch",
      "aria-checked": s,
      "aria-label": "Toggle UI / CLI mode",
      disabled: r,
      onClick: () => a(s ? "ui" : "cli"),
      children: [
        /* @__PURE__ */ L.jsx("span", { className: Ot("mode-switch__label mode-switch__label--ui", gx), children: "UI" }),
        /* @__PURE__ */ L.jsx("span", { className: Ot("mode-switch__track", vx), children: /* @__PURE__ */ L.jsx("span", { className: Ot("mode-switch__thumb", yx) }) }),
        /* @__PURE__ */ L.jsx("span", { className: Ot("mode-switch__label mode-switch__label--cli", bx), children: "CLI" })
      ]
    }
  );
}
const Sl = function(n, a) {
  let s = n;
  const c = si[a];
  let f = null, d = 0, p = null;
  const b = [], y = {}, g = function(w, h) {
    d = s * 4 + 17, f = (function(x) {
      const N = new Array(x);
      for (let S = 0; S < x; S += 1) {
        N[S] = new Array(x);
        for (let A = 0; A < x; A += 1)
          N[S][A] = null;
      }
      return N;
    })(d), v(0, 0), v(d - 7, 0), v(0, d - 7), z(), T(), G(w, h), s >= 7 && M(w), p == null && (p = Y(s, c, b)), E(p, h);
  }, v = function(w, h) {
    for (let x = -1; x <= 7; x += 1)
      if (!(w + x <= -1 || d <= w + x))
        for (let N = -1; N <= 7; N += 1)
          h + N <= -1 || d <= h + N || (0 <= x && x <= 6 && (N == 0 || N == 6) || 0 <= N && N <= 6 && (x == 0 || x == 6) || 2 <= x && x <= 4 && 2 <= N && N <= 4 ? f[w + x][h + N] = !0 : f[w + x][h + N] = !1);
  }, k = function() {
    let w = 0, h = 0;
    for (let x = 0; x < 8; x += 1) {
      g(!0, x);
      const N = ca.getLostPoint(y);
      (x == 0 || w > N) && (w = N, h = x);
    }
    return h;
  }, T = function() {
    for (let w = 8; w < d - 8; w += 1)
      f[w][6] == null && (f[w][6] = w % 2 == 0);
    for (let w = 8; w < d - 8; w += 1)
      f[6][w] == null && (f[6][w] = w % 2 == 0);
  }, z = function() {
    const w = ca.getPatternPosition(s);
    for (let h = 0; h < w.length; h += 1)
      for (let x = 0; x < w.length; x += 1) {
        const N = w[h], S = w[x];
        if (f[N][S] == null)
          for (let A = -2; A <= 2; A += 1)
            for (let B = -2; B <= 2; B += 1)
              A == -2 || A == 2 || B == -2 || B == 2 || A == 0 && B == 0 ? f[N + A][S + B] = !0 : f[N + A][S + B] = !1;
      }
  }, M = function(w) {
    const h = ca.getBCHTypeNumber(s);
    for (let x = 0; x < 18; x += 1) {
      const N = !w && (h >> x & 1) == 1;
      f[Math.floor(x / 3)][x % 3 + d - 8 - 3] = N;
    }
    for (let x = 0; x < 18; x += 1) {
      const N = !w && (h >> x & 1) == 1;
      f[x % 3 + d - 8 - 3][Math.floor(x / 3)] = N;
    }
  }, G = function(w, h) {
    const x = c << 3 | h, N = ca.getBCHTypeInfo(x);
    for (let S = 0; S < 15; S += 1) {
      const A = !w && (N >> S & 1) == 1;
      S < 6 ? f[S][8] = A : S < 8 ? f[S + 1][8] = A : f[d - 15 + S][8] = A;
    }
    for (let S = 0; S < 15; S += 1) {
      const A = !w && (N >> S & 1) == 1;
      S < 8 ? f[8][d - S - 1] = A : S < 9 ? f[8][15 - S - 1 + 1] = A : f[8][15 - S - 1] = A;
    }
    f[d - 8][8] = !w;
  }, E = function(w, h) {
    let x = -1, N = d - 1, S = 7, A = 0;
    const B = ca.getMaskFunction(h);
    for (let W = d - 1; W > 0; W -= 2)
      for (W == 6 && (W -= 1); ; ) {
        for (let F = 0; F < 2; F += 1)
          if (f[N][W - F] == null) {
            let C = !1;
            A < w.length && (C = (w[A] >>> S & 1) == 1), B(N, W - F) && (C = !C), f[N][W - F] = C, S -= 1, S == -1 && (A += 1, S = 7);
          }
        if (N += x, N < 0 || d <= N) {
          N -= x, x = -x;
          break;
        }
      }
  }, K = function(w, h) {
    let x = 0, N = 0, S = 0;
    const A = new Array(h.length), B = new Array(h.length);
    for (let R = 0; R < h.length; R += 1) {
      const $ = h[R].dataCount, q = h[R].totalCount - $;
      N = Math.max(N, $), S = Math.max(S, q), A[R] = new Array($);
      for (let at = 0; at < A[R].length; at += 1)
        A[R][at] = 255 & w.getBuffer()[at + x];
      x += $;
      const U = ca.getErrorCorrectPolynomial(q), Q = hi(A[R], U.getLength() - 1).mod(U);
      B[R] = new Array(U.getLength() - 1);
      for (let at = 0; at < B[R].length; at += 1) {
        const lt = at + Q.getLength() - B[R].length;
        B[R][at] = lt >= 0 ? Q.getAt(lt) : 0;
      }
    }
    let W = 0;
    for (let R = 0; R < h.length; R += 1)
      W += h[R].totalCount;
    const F = new Array(W);
    let C = 0;
    for (let R = 0; R < N; R += 1)
      for (let $ = 0; $ < h.length; $ += 1)
        R < A[$].length && (F[C] = A[$][R], C += 1);
    for (let R = 0; R < S; R += 1)
      for (let $ = 0; $ < h.length; $ += 1)
        R < B[$].length && (F[C] = B[$][R], C += 1);
    return F;
  }, Y = function(w, h, x) {
    const N = Bm.getRSBlocks(w, h), S = Hm();
    for (let B = 0; B < x.length; B += 1) {
      const W = x[B];
      S.put(W.getMode(), 4), S.put(W.getLength(), ca.getLengthInBits(W.getMode(), w)), W.write(S);
    }
    let A = 0;
    for (let B = 0; B < N.length; B += 1)
      A += N[B].dataCount;
    if (S.getLengthInBits() > A * 8)
      throw "code length overflow. (" + S.getLengthInBits() + ">" + A * 8 + ")";
    for (S.getLengthInBits() + 4 <= A * 8 && S.put(0, 4); S.getLengthInBits() % 8 != 0; )
      S.putBit(!1);
    for (; !(S.getLengthInBits() >= A * 8 || (S.put(236, 8), S.getLengthInBits() >= A * 8)); )
      S.put(17, 8);
    return K(S, N);
  };
  y.addData = function(w, h) {
    h = h || "Byte";
    let x = null;
    switch (h) {
      case "Numeric":
        x = wx(w);
        break;
      case "Alphanumeric":
        x = _x(w);
        break;
      case "Byte":
        x = kx(w);
        break;
      case "Kanji":
        x = Sx(w);
        break;
      default:
        throw "mode:" + h;
    }
    b.push(x), p = null;
  }, y.isDark = function(w, h) {
    if (w < 0 || d <= w || h < 0 || d <= h)
      throw w + "," + h;
    return f[w][h];
  }, y.getModuleCount = function() {
    return d;
  }, y.make = function() {
    if (s < 1) {
      let w = 1;
      for (; w < 40; w++) {
        const h = Bm.getRSBlocks(w, c), x = Hm();
        for (let S = 0; S < b.length; S++) {
          const A = b[S];
          x.put(A.getMode(), 4), x.put(A.getLength(), ca.getLengthInBits(A.getMode(), w)), A.write(x);
        }
        let N = 0;
        for (let S = 0; S < h.length; S++)
          N += h[S].dataCount;
        if (x.getLengthInBits() <= N * 8)
          break;
      }
      s = w;
    }
    g(!1, k());
  }, y.createTableTag = function(w, h) {
    w = w || 2, h = typeof h > "u" ? w * 4 : h;
    let x = "";
    x += '<table style="', x += " border-width: 0px; border-style: none;", x += " border-collapse: collapse;", x += " padding: 0px; margin: " + h + "px;", x += '">', x += "<tbody>";
    for (let N = 0; N < y.getModuleCount(); N += 1) {
      x += "<tr>";
      for (let S = 0; S < y.getModuleCount(); S += 1)
        x += '<td style="', x += " border-width: 0px; border-style: none;", x += " border-collapse: collapse;", x += " padding: 0px; margin: 0px;", x += " width: " + w + "px;", x += " height: " + w + "px;", x += " background-color: ", x += y.isDark(N, S) ? "#000000" : "#ffffff", x += ";", x += '"/>';
      x += "</tr>";
    }
    return x += "</tbody>", x += "</table>", x;
  }, y.createSvgTag = function(w, h, x, N) {
    let S = {};
    typeof arguments[0] == "object" && (S = arguments[0], w = S.cellSize, h = S.margin, x = S.alt, N = S.title), w = w || 2, h = typeof h > "u" ? w * 4 : h, x = typeof x == "string" ? { text: x } : x || {}, x.text = x.text || null, x.id = x.text ? x.id || "qrcode-description" : null, N = typeof N == "string" ? { text: N } : N || {}, N.text = N.text || null, N.id = N.text ? N.id || "qrcode-title" : null;
    const A = y.getModuleCount() * w + h * 2;
    let B, W, F, C, R = "", $;
    for ($ = "l" + w + ",0 0," + w + " -" + w + ",0 0,-" + w + "z ", R += '<svg version="1.1" xmlns="http://www.w3.org/2000/svg"', R += S.scalable ? "" : ' width="' + A + 'px" height="' + A + 'px"', R += ' viewBox="0 0 ' + A + " " + A + '" ', R += ' preserveAspectRatio="xMinYMin meet"', R += N.text || x.text ? ' role="img" aria-labelledby="' + Z([N.id, x.id].join(" ").trim()) + '"' : "", R += ">", R += N.text ? '<title id="' + Z(N.id) + '">' + Z(N.text) + "</title>" : "", R += x.text ? '<description id="' + Z(x.id) + '">' + Z(x.text) + "</description>" : "", R += '<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>', R += '<path d="', F = 0; F < y.getModuleCount(); F += 1)
      for (C = F * w + h, B = 0; B < y.getModuleCount(); B += 1)
        y.isDark(F, B) && (W = B * w + h, R += "M" + W + "," + C + $);
    return R += '" stroke="transparent" fill="black"/>', R += "</svg>", R;
  }, y.createDataURL = function(w, h) {
    w = w || 2, h = typeof h > "u" ? w * 4 : h;
    const x = y.getModuleCount() * w + h * 2, N = h, S = x - h;
    return Tx(x, x, function(A, B) {
      if (N <= A && A < S && N <= B && B < S) {
        const W = Math.floor((A - N) / w), F = Math.floor((B - N) / w);
        return y.isDark(F, W) ? 0 : 1;
      } else
        return 1;
    });
  }, y.createImgTag = function(w, h, x) {
    w = w || 2, h = typeof h > "u" ? w * 4 : h;
    const N = y.getModuleCount() * w + h * 2;
    let S = "";
    return S += "<img", S += ' src="', S += y.createDataURL(w, h), S += '"', S += ' width="', S += N, S += '"', S += ' height="', S += N, S += '"', x && (S += ' alt="', S += Z(x), S += '"'), S += "/>", S;
  };
  const Z = function(w) {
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
    const x = y.getModuleCount() * 1 + w * 2, N = w, S = x - w;
    let A, B, W, F, C;
    const R = {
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
    let q = "";
    for (A = 0; A < x; A += 2) {
      for (W = Math.floor((A - N) / 1), F = Math.floor((A + 1 - N) / 1), B = 0; B < x; B += 1)
        C = "█", N <= B && B < S && N <= A && A < S && y.isDark(W, Math.floor((B - N) / 1)) && (C = " "), N <= B && B < S && N <= A + 1 && A + 1 < S && y.isDark(F, Math.floor((B - N) / 1)) ? C += " " : C += "█", q += w < 1 && A + 1 >= S ? $[C] : R[C];
      q += `
`;
    }
    return x % 2 && w > 0 ? q.substring(0, q.length - x - 1) + Array(x + 1).join("▀") : q.substring(0, q.length - 1);
  };
  return y.createASCII = function(w, h) {
    if (w = w || 1, w < 2)
      return I(h);
    w -= 1, h = typeof h > "u" ? w * 2 : h;
    const x = y.getModuleCount() * w + h * 2, N = h, S = x - h;
    let A, B, W, F;
    const C = Array(w + 1).join("██"), R = Array(w + 1).join("  ");
    let $ = "", q = "";
    for (A = 0; A < x; A += 1) {
      for (W = Math.floor((A - N) / w), q = "", B = 0; B < x; B += 1)
        F = 1, N <= B && B < S && N <= A && A < S && y.isDark(W, Math.floor((B - N) / w)) && (F = 0), q += F ? C : R;
      for (W = 0; W < w; W += 1)
        $ += q + `
`;
    }
    return $.substring(0, $.length - 1);
  }, y.renderTo2dContext = function(w, h) {
    h = h || 2;
    const x = y.getModuleCount();
    for (let N = 0; N < x; N++)
      for (let S = 0; S < x; S++)
        w.fillStyle = y.isDark(N, S) ? "black" : "white", w.fillRect(S * h, N * h, h, h);
  }, y;
};
Sl.stringToBytes = function(n) {
  const a = [];
  for (let i = 0; i < n.length; i += 1) {
    const r = n.charCodeAt(i);
    a.push(r & 255);
  }
  return a;
};
Sl.createStringToBytes = function(n, a) {
  const i = (function() {
    const s = Nx(n), c = function() {
      const p = s.read();
      if (p == -1) throw "eof";
      return p;
    };
    let f = 0;
    const d = {};
    for (; ; ) {
      const p = s.read();
      if (p == -1) break;
      const b = c(), y = c(), g = c(), v = String.fromCharCode(p << 8 | b), k = y << 8 | g;
      d[v] = k, f += 1;
    }
    if (f != a)
      throw f + " != " + a;
    return d;
  })(), r = 63;
  return function(s) {
    const c = [];
    for (let f = 0; f < s.length; f += 1) {
      const d = s.charCodeAt(f);
      if (d < 128)
        c.push(d);
      else {
        const p = i[s.charAt(f)];
        typeof p == "number" ? (p & 255) == p ? c.push(p) : (c.push(p >>> 8), c.push(p & 255)) : c.push(r);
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
}, si = {
  L: 1,
  M: 0,
  Q: 3,
  H: 2
}, oa = {
  PATTERN000: 0,
  PATTERN001: 1,
  PATTERN010: 2,
  PATTERN011: 3,
  PATTERN100: 4,
  PATTERN101: 5,
  PATTERN110: 6,
  PATTERN111: 7
}, ca = (function() {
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
  ], a = 1335, i = 7973, r = 21522, s = {}, c = function(f) {
    let d = 0;
    for (; f != 0; )
      d += 1, f >>>= 1;
    return d;
  };
  return s.getBCHTypeInfo = function(f) {
    let d = f << 10;
    for (; c(d) - c(a) >= 0; )
      d ^= a << c(d) - c(a);
    return (f << 10 | d) ^ r;
  }, s.getBCHTypeNumber = function(f) {
    let d = f << 12;
    for (; c(d) - c(i) >= 0; )
      d ^= i << c(d) - c(i);
    return f << 12 | d;
  }, s.getPatternPosition = function(f) {
    return n[f - 1];
  }, s.getMaskFunction = function(f) {
    switch (f) {
      case oa.PATTERN000:
        return function(d, p) {
          return (d + p) % 2 == 0;
        };
      case oa.PATTERN001:
        return function(d, p) {
          return d % 2 == 0;
        };
      case oa.PATTERN010:
        return function(d, p) {
          return p % 3 == 0;
        };
      case oa.PATTERN011:
        return function(d, p) {
          return (d + p) % 3 == 0;
        };
      case oa.PATTERN100:
        return function(d, p) {
          return (Math.floor(d / 2) + Math.floor(p / 3)) % 2 == 0;
        };
      case oa.PATTERN101:
        return function(d, p) {
          return d * p % 2 + d * p % 3 == 0;
        };
      case oa.PATTERN110:
        return function(d, p) {
          return (d * p % 2 + d * p % 3) % 2 == 0;
        };
      case oa.PATTERN111:
        return function(d, p) {
          return (d * p % 3 + (d + p) % 2) % 2 == 0;
        };
      default:
        throw "bad maskPattern:" + f;
    }
  }, s.getErrorCorrectPolynomial = function(f) {
    let d = hi([1], 0);
    for (let p = 0; p < f; p += 1)
      d = d.multiply(hi([1, ua.gexp(p)], 0));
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
      for (let v = 0; v < d; v += 1) {
        let k = 0;
        const T = f.isDark(g, v);
        for (let z = -1; z <= 1; z += 1)
          if (!(g + z < 0 || d <= g + z))
            for (let M = -1; M <= 1; M += 1)
              v + M < 0 || d <= v + M || z == 0 && M == 0 || T == f.isDark(g + z, v + M) && (k += 1);
        k > 5 && (p += 3 + k - 5);
      }
    for (let g = 0; g < d - 1; g += 1)
      for (let v = 0; v < d - 1; v += 1) {
        let k = 0;
        f.isDark(g, v) && (k += 1), f.isDark(g + 1, v) && (k += 1), f.isDark(g, v + 1) && (k += 1), f.isDark(g + 1, v + 1) && (k += 1), (k == 0 || k == 4) && (p += 3);
      }
    for (let g = 0; g < d; g += 1)
      for (let v = 0; v < d - 6; v += 1)
        f.isDark(g, v) && !f.isDark(g, v + 1) && f.isDark(g, v + 2) && f.isDark(g, v + 3) && f.isDark(g, v + 4) && !f.isDark(g, v + 5) && f.isDark(g, v + 6) && (p += 40);
    for (let g = 0; g < d; g += 1)
      for (let v = 0; v < d - 6; v += 1)
        f.isDark(v, g) && !f.isDark(v + 1, g) && f.isDark(v + 2, g) && f.isDark(v + 3, g) && f.isDark(v + 4, g) && !f.isDark(v + 5, g) && f.isDark(v + 6, g) && (p += 40);
    let b = 0;
    for (let g = 0; g < d; g += 1)
      for (let v = 0; v < d; v += 1)
        f.isDark(v, g) && (b += 1);
    const y = Math.abs(100 * b / d / d - 50) / 5;
    return p += y * 10, p;
  }, s;
})(), ua = (function() {
  const n = new Array(256), a = new Array(256);
  for (let r = 0; r < 8; r += 1)
    n[r] = 1 << r;
  for (let r = 8; r < 256; r += 1)
    n[r] = n[r - 4] ^ n[r - 5] ^ n[r - 6] ^ n[r - 8];
  for (let r = 0; r < 255; r += 1)
    a[n[r]] = r;
  const i = {};
  return i.glog = function(r) {
    if (r < 1)
      throw "glog(" + r + ")";
    return a[r];
  }, i.gexp = function(r) {
    for (; r < 0; )
      r += 255;
    for (; r >= 256; )
      r -= 255;
    return n[r];
  }, i;
})(), hi = function(n, a) {
  if (typeof n.length > "u")
    throw n.length + "/" + a;
  const i = (function() {
    let s = 0;
    for (; s < n.length && n[s] == 0; )
      s += 1;
    const c = new Array(n.length - s + a);
    for (let f = 0; f < n.length - s; f += 1)
      c[f] = n[f + s];
    return c;
  })(), r = {};
  return r.getAt = function(s) {
    return i[s];
  }, r.getLength = function() {
    return i.length;
  }, r.multiply = function(s) {
    const c = new Array(r.getLength() + s.getLength() - 1);
    for (let f = 0; f < r.getLength(); f += 1)
      for (let d = 0; d < s.getLength(); d += 1)
        c[f + d] ^= ua.gexp(ua.glog(r.getAt(f)) + ua.glog(s.getAt(d)));
    return hi(c, 0);
  }, r.mod = function(s) {
    if (r.getLength() - s.getLength() < 0)
      return r;
    const c = ua.glog(r.getAt(0)) - ua.glog(s.getAt(0)), f = new Array(r.getLength());
    for (let d = 0; d < r.getLength(); d += 1)
      f[d] = r.getAt(d);
    for (let d = 0; d < s.getLength(); d += 1)
      f[d] ^= ua.gexp(ua.glog(s.getAt(d)) + c);
    return hi(f, 0).mod(s);
  }, r;
}, Bm = (function() {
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
  }, i = {}, r = function(s, c) {
    switch (c) {
      case si.L:
        return n[(s - 1) * 4 + 0];
      case si.M:
        return n[(s - 1) * 4 + 1];
      case si.Q:
        return n[(s - 1) * 4 + 2];
      case si.H:
        return n[(s - 1) * 4 + 3];
      default:
        return;
    }
  };
  return i.getRSBlocks = function(s, c) {
    const f = r(s, c);
    if (typeof f > "u")
      throw "bad rs block @ typeNumber:" + s + "/errorCorrectionLevel:" + c;
    const d = f.length / 3, p = [];
    for (let b = 0; b < d; b += 1) {
      const y = f[b * 3 + 0], g = f[b * 3 + 1], v = f[b * 3 + 2];
      for (let k = 0; k < y; k += 1)
        p.push(a(g, v));
    }
    return p;
  }, i;
})(), Hm = function() {
  const n = [];
  let a = 0;
  const i = {};
  return i.getBuffer = function() {
    return n;
  }, i.getAt = function(r) {
    const s = Math.floor(r / 8);
    return (n[s] >>> 7 - r % 8 & 1) == 1;
  }, i.put = function(r, s) {
    for (let c = 0; c < s; c += 1)
      i.putBit((r >>> s - c - 1 & 1) == 1);
  }, i.getLengthInBits = function() {
    return a;
  }, i.putBit = function(r) {
    const s = Math.floor(a / 8);
    n.length <= s && n.push(0), r && (n[s] |= 128 >>> a % 8), a += 1;
  }, i;
}, wx = function(n) {
  const a = we.MODE_NUMBER, i = n, r = {};
  r.getMode = function() {
    return a;
  }, r.getLength = function(f) {
    return i.length;
  }, r.write = function(f) {
    const d = i;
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
  return r;
}, _x = function(n) {
  const a = we.MODE_ALPHA_NUM, i = n, r = {};
  r.getMode = function() {
    return a;
  }, r.getLength = function(c) {
    return i.length;
  }, r.write = function(c) {
    const f = i;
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
  return r;
}, kx = function(n) {
  const a = we.MODE_8BIT_BYTE, i = Sl.stringToBytes(n), r = {};
  return r.getMode = function() {
    return a;
  }, r.getLength = function(s) {
    return i.length;
  }, r.write = function(s) {
    for (let c = 0; c < i.length; c += 1)
      s.put(i[c], 8);
  }, r;
}, Sx = function(n) {
  const a = we.MODE_KANJI, i = Sl.stringToBytes;
  (function(c, f) {
    const d = i(c);
    if (d.length != 2 || (d[0] << 8 | d[1]) != f)
      throw "sjis not supported.";
  })("友", 38726);
  const r = i(n), s = {};
  return s.getMode = function() {
    return a;
  }, s.getLength = function(c) {
    return ~~(r.length / 2);
  }, s.write = function(c) {
    const f = r;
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
}, nh = function() {
  const n = [], a = {};
  return a.writeByte = function(i) {
    n.push(i & 255);
  }, a.writeShort = function(i) {
    a.writeByte(i), a.writeByte(i >>> 8);
  }, a.writeBytes = function(i, r, s) {
    r = r || 0, s = s || i.length;
    for (let c = 0; c < s; c += 1)
      a.writeByte(i[c + r]);
  }, a.writeString = function(i) {
    for (let r = 0; r < i.length; r += 1)
      a.writeByte(i.charCodeAt(r));
  }, a.toByteArray = function() {
    return n;
  }, a.toString = function() {
    let i = "";
    i += "[";
    for (let r = 0; r < n.length; r += 1)
      r > 0 && (i += ","), i += n[r];
    return i += "]", i;
  }, a;
}, Ex = function() {
  let n = 0, a = 0, i = 0, r = "";
  const s = {}, c = function(d) {
    r += String.fromCharCode(f(d & 63));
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
    for (n = n << 8 | d & 255, a += 8, i += 1; a >= 6; )
      c(n >>> a - 6), a -= 6;
  }, s.flush = function() {
    if (a > 0 && (c(n << 6 - a), n = 0, a = 0), i % 3 != 0) {
      const d = 3 - i % 3;
      for (let p = 0; p < d; p += 1)
        r += "=";
    }
  }, s.toString = function() {
    return r;
  }, s;
}, Nx = function(n) {
  const a = n;
  let i = 0, r = 0, s = 0;
  const c = {};
  c.read = function() {
    for (; s < 8; ) {
      if (i >= a.length) {
        if (s == 0)
          return -1;
        throw "unexpected end of file./" + s;
      }
      const p = a.charAt(i);
      if (i += 1, p == "=")
        return s = 0, -1;
      if (p.match(/^\s$/))
        continue;
      r = r << 6 | f(p.charCodeAt(0)), s += 6;
    }
    const d = r >>> s - 8 & 255;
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
}, zx = function(n, a) {
  const i = n, r = a, s = new Array(n * a), c = {};
  c.setPixel = function(b, y, g) {
    s[y * i + b] = g;
  }, c.write = function(b) {
    b.writeString("GIF87a"), b.writeShort(i), b.writeShort(r), b.writeByte(128), b.writeByte(0), b.writeByte(0), b.writeByte(0), b.writeByte(0), b.writeByte(0), b.writeByte(255), b.writeByte(255), b.writeByte(255), b.writeString(","), b.writeShort(0), b.writeShort(0), b.writeShort(i), b.writeShort(r), b.writeByte(0);
    const y = 2, g = d(y);
    b.writeByte(y);
    let v = 0;
    for (; g.length - v > 255; )
      b.writeByte(255), b.writeBytes(g, v, 255), v += 255;
    b.writeByte(g.length - v), b.writeBytes(g, v, g.length - v), b.writeByte(0), b.writeString(";");
  };
  const f = function(b) {
    const y = b;
    let g = 0, v = 0;
    const k = {};
    return k.write = function(T, z) {
      if (T >>> z)
        throw "length over";
      for (; g + z >= 8; )
        y.writeByte(255 & (T << g | v)), z -= 8 - g, T >>>= 8 - g, v = 0, g = 0;
      v = T << g | v, g = g + z;
    }, k.flush = function() {
      g > 0 && y.writeByte(v);
    }, k;
  }, d = function(b) {
    const y = 1 << b, g = (1 << b) + 1;
    let v = b + 1;
    const k = p();
    for (let E = 0; E < y; E += 1)
      k.add(String.fromCharCode(E));
    k.add(String.fromCharCode(y)), k.add(String.fromCharCode(g));
    const T = nh(), z = f(T);
    z.write(y, v);
    let M = 0, G = String.fromCharCode(s[M]);
    for (M += 1; M < s.length; ) {
      const E = String.fromCharCode(s[M]);
      M += 1, k.contains(G + E) ? G = G + E : (z.write(k.indexOf(G), v), k.size() < 4095 && (k.size() == 1 << v && (v += 1), k.add(G + E)), G = E);
    }
    return z.write(k.indexOf(G), v), z.write(g, v), z.flush(), T.toByteArray();
  }, p = function() {
    const b = {};
    let y = 0;
    const g = {};
    return g.add = function(v) {
      if (g.contains(v))
        throw "dup key:" + v;
      b[v] = y, y += 1;
    }, g.size = function() {
      return y;
    }, g.indexOf = function(v) {
      return b[v];
    }, g.contains = function(v) {
      return typeof b[v] < "u";
    }, g;
  };
  return c;
}, Tx = function(n, a, i) {
  const r = zx(n, a);
  for (let d = 0; d < a; d += 1)
    for (let p = 0; p < n; p += 1)
      r.setPixel(p, d, i(p, d));
  const s = nh();
  r.write(s);
  const c = Ex(), f = s.toByteArray();
  for (let d = 0; d < f.length; d += 1)
    c.writeByte(f[d]);
  return c.flush(), "data:image/gif;base64," + c;
};
Sl.stringToBytes;
function Cx({ text: n }) {
  const { size: a, path: i } = D.useMemo(() => {
    const r = Sl(0, "M");
    r.addData(n), r.make();
    const s = r.getModuleCount();
    let c = "";
    for (let f = 0; f < s; f++)
      for (let d = 0; d < s; d++) r.isDark(f, d) && (c += `M${d} ${f}h1v1h-1z`);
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
        /* @__PURE__ */ L.jsx("path", { d: i, fill: "#000" })
      ]
    }
  );
}
const gi = D.createContext(""), Sc = (n, a) => typeof n == "string" && n.toLowerCase().includes(a);
function Mx({ title: n, description: a, children: i, testId: r, ariaLabel: s }) {
  const c = D.useContext(gi), f = c !== "" && Sc(n, c);
  return (
    // While searching, a group with no matching row (and no matching title) hides itself.
    /* @__PURE__ */ L.jsxs("section", { className: c && !f ? "mb-8 not-has-[[data-setting-row]]:hidden" : "mb-8", "data-testid": r, "aria-label": s, children: [
      n && /* @__PURE__ */ L.jsx("h3", { className: `m-0 text-[0.9rem] font-medium text-fg ${a ? "mb-1" : "mb-3"}`, children: n }),
      a && /* @__PURE__ */ L.jsx("p", { className: "m-0 mb-3 text-[0.8rem] text-subtext-0", children: a }),
      /* @__PURE__ */ L.jsx("div", { className: "rounded-ui bg-surface-0 px-4", children: /* @__PURE__ */ L.jsx(gi.Provider, { value: f ? "" : c, children: i }) })
    ] })
  );
}
const Ax = /* @__PURE__ */ new Set(["input", "select", "textarea"]), jx = (n, a) => {
  if (!D.isValidElement(n) || typeof n.type != "string" || !Ax.has(n.type)) return n;
  const i = n.props;
  return i["aria-label"] || i["aria-labelledby"] ? n : D.cloneElement(n, { "aria-labelledby": a });
};
function Ox({ title: n, description: a, children: i, testId: r }) {
  const s = D.useContext(gi), c = D.useId();
  return s && !Sc(n, s) && !Sc(a, s) ? null : /* @__PURE__ */ L.jsxs("div", { "data-setting-row": !0, "data-testid": r, className: "flex items-center justify-between gap-6 py-[0.8rem] max-[700px]:flex-wrap max-[700px]:gap-y-2", children: [
    /* @__PURE__ */ L.jsxs("div", { className: "min-w-0 max-[700px]:flex-1 max-[700px]:basis-56", children: [
      /* @__PURE__ */ L.jsx("div", { id: c, className: "text-[0.85rem] text-fg", children: n }),
      a && /* @__PURE__ */ L.jsx("div", { className: "mt-[0.15rem] text-[0.75rem] text-subtext-0", children: a })
    ] }),
    i && /* @__PURE__ */ L.jsx("div", { className: "flex shrink-0 items-center gap-2", children: D.Children.map(i, (f) => jx(f, c)) })
  ] });
}
function Rx({ checked: n, onChange: a, testId: i, label: r, disabled: s }) {
  return /* @__PURE__ */ L.jsx(
    "input",
    {
      type: "checkbox",
      role: "switch",
      "aria-label": r,
      "data-testid": i,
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
const Dx = () => D.useContext(gi), Bx = {
  select: Vc,
  selectHost: Oy,
  input: Ry,
  inputPort: Dy,
  inputWide: By,
  addRow: Hy,
  list: Uy,
  hostRow: Ly,
  name: Gy,
  addr: Yy,
  muted: Ay,
  empty: jy,
  primary: Vy,
  secondary: Ky,
  danger: Qy,
  catalogToggle: My
};
//! State the host keeps for a resource rather than for one view of it (`useResourceState`, `@perch/sdk` 1.4): a
//! review's unsent commit message and comment, its pending batch and its operation id, keyed by the screen's
//! own name for the resource (`review:<workspace>:commit`). Every view and copy that names the same key shares the
//! value, and it outlives a reload or swap of the screen's code, a released hidden copy and the phone/desktop
//! layouts trading places. In memory: a page reload starts empty (durable drafts live in their own services).
const Hx = 512, vn = globalThis.__perchResources ??= /* @__PURE__ */ new Map(), di = /* @__PURE__ */ new Map();
function ah(n, a) {
  vn.delete(n), vn.set(n, a);
  for (const i of vn.keys()) {
    if (vn.size <= Hx) break;
    di.get(i)?.size || vn.delete(i);
  }
}
function Ux(n, a) {
  return vn.has(n) ? vn.get(n) : a;
}
function qx(n, a, i) {
  const r = Ux(n, i), s = typeof a == "function" ? a(r) : a;
  if (!(vn.has(n) && Object.is(s, r))) {
    ah(n, s);
    for (const c of [...di.get(n) ?? []]) c();
  }
}
function Lx(n, a) {
  if (typeof n != "string" || !n) throw new Error("useResourceState needs a non-empty key.");
  vn.has(n) || ah(n, a);
  const i = D.useCallback((c) => {
    const f = di.get(n) ?? /* @__PURE__ */ new Set();
    return di.set(n, f), f.add(c), () => {
      f.delete(c), f.size || di.delete(n);
    };
  }, [n]), r = D.useSyncExternalStore(i, () => vn.get(n)), s = D.useCallback((c) => qx(n, c, a), [n]);
  return [r, s];
}
const Gx = "[--radius:var(--radius-pane)] rounded-soft bg-surface-1/70 shadow-[0_6px_20px_rgba(0,0,0,0.3)] backdrop-blur-xl backdrop-saturate-150", Yx = "hover:bg-transparent hover:text-subtext-0 active:bg-surface-1 active:text-fg";
function Vx(n, a = 48, i) {
  const r = i?.replace(/\/+$/, ""), s = r && n === r ? "~" : r && n.startsWith(`${r}/`) ? `~${n.slice(r.length)}` : n;
  if (s.length <= a) return s;
  const [c = "", ...f] = s.split("/"), d = [f.pop() ?? ""];
  for (; f.length && `${c}/…/${f[f.length - 1]}/${d.join("/")}`.length <= a; ) d.unshift(f.pop());
  const p = d.join("/"), b = a - c.length - 3;
  if (p.length <= b) return `${c}/…/${p}`;
  const y = Math.max(1, Math.floor((b - 1) / 2));
  return `${c}/…/${p.slice(0, Math.max(1, b - 1 - y))}…${p.slice(-y)}`;
}
//! The native `ws.ts` for the web's chat modules (`chatSession.ts` and what it imports): no socket of its own. A message
//! goes to the core through the window (`perch.chatExchange`): the agent's `agent.ui.*` and any that carries an input
//! lease (`generation`) on the agent tab's own terminal connection, which holds that lease, and the rest on the
//! window's. The core's reply comes back to the modules' `onMessage` listeners under the request id they sent.
const Ec = /* @__PURE__ */ new Set(), Um = /* @__PURE__ */ new Set(), Kx = (n) => n.type.startsWith("agent.ui.") || Object.hasOwn(n, "generation");
function ts(n) {
  for (const a of [...Ec])
    try {
      a(n);
    } catch (i) {
      console.error(`chat: ${i?.message ?? i}`);
    }
}
let qm = null;
function Qx() {
  const n = dt().chatBroadcasts(qm);
  qm = n.seq;
  for (const a of n.messages) ts(a);
}
async function Zc(n) {
  const a = await dt().chatExchange(n.sessionId ?? "", n, Kx(n));
  return a && typeof a == "object" && n.requestId !== void 0 ? { ...a, requestId: n.requestId } : a;
}
const Qt = {
  send(n) {
    Zc(n).then(ts, (a) => {
      n.requestId !== void 0 && ts({ type: "error", requestId: n.requestId, message: String(a?.message ?? a) });
    });
  },
  onMessage(n) {
    return Ec.add(n), () => Ec.delete(n);
  },
  // ponytail: the window's connection drops are not told here; a request the core never answers times out as the
  // web's does. Tell these listeners from `chatStore().connected` if a module needs the drop itself.
  onConnectionChange(n) {
    return Um.add(n), () => Um.delete(n);
  }
};
//! The native `store` for the web's chat modules: the parts of the web's Zustand store they read (`usePerchStore`),
//! from the window's own data (`perch.chatStore()`), plus the composer's commands (`commands.list`) asked here.
let fi = {};
const nc = /* @__PURE__ */ new Set(), Nc = /* @__PURE__ */ new Set(), Xx = () => {
  for (const n of [...Nc]) n();
};
function Zx(n) {
  !n || nc.has(n) || (nc.add(n), Zc({ type: "commands.list", sessionId: n }).then((a) => {
    a?.type === "commands.list" && (fi = { ...fi, [n]: { claude: a.claude ?? [], codex: a.codex ?? [], pi: a.pi ?? [], omp: a.omp ?? [] } }, Xx());
  }, () => nc.delete(n)));
}
const Jx = (n) => {
  dt().command("session.open", { id: n });
};
let Mr = null;
function lh() {
  const n = dt().chatStore();
  if (Mr?.window === n && Mr.commands === fi) return Mr.state;
  const a = {
    connected: n.connected,
    sessions: n.sessions,
    activeHostId: "local",
    workspaceProjects: n.workspaceProjects,
    serverInfo: { capabilities: n.capabilities },
    workspaceCapabilitiesByHost: n.hostCapabilities,
    sessionCommands: fi,
    fetchCommands: Zx,
    switchSession: Jx
  };
  return Mr = { window: n, commands: fi, state: a }, a;
}
function $x(n) {
  Nc.add(n);
  const a = dt().subscribe(n);
  return () => {
    Nc.delete(n), a();
  };
}
function Ut(n) {
  return D.useSyncExternalStore($x, () => n(lh()));
}
Ut.getState = lh;
//! The native `agentTerminals.ts`: the chat does not open a terminal of its own. It rides on the one its tab already
//! attached (`perch.chatView`: attached, who holds the input), so switching between the tab's Chat and Terminal opens,
//! releases and resizes nothing, and typing in either is one input lease (the window fills a frame's `generation`).
function Wx(n) {
  return dt().chatView(n)?.controlling ? null : void 0;
}
function Fx(n) {
  return D.useSyncExternalStore((a) => dt().subscribe(a), () => !dt().chatView(n)?.down);
}
function Ix(n, a, i, r, s, c, f) {
  let d = !1, p = !1, b = null, y = !1, g;
  const v = new Promise((z) => {
    g = z;
  }), k = () => {
    if (d) return;
    Qx();
    const z = dt().chatView(n);
    z !== b && (b = z, rs(() => {
      !p && z.live && (p = !0, s(n, z.lifecycle ?? {}, ""), g()), p && f(z.lifecycle, z.controlling, !1);
    }), z.exited && !y && ts({ type: "terminal.exit", terminalId: n }), y = z.exited);
  }, T = dt().subscribe(k);
  return k(), {
    ready: v,
    release: () => {
      d = !0, T();
    },
    takeControl: async (z = !1) => {
      const M = dt().chatView(n);
      d || M.controlling || z && M.inputElsewhere || dt().chatTakeControl(n);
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
class qr extends Error {
  constructor(a, i = !1) {
    super(a), this.uncertain = i;
  }
}
function Lm(n, a, i, r, s) {
  const c = r.filter(([f, d]) => s.get(f)?.[0] !== d).map(([f]) => f);
  if (c.length) for (const [f, d, p] of dt().chatParts(n, a, i, c)) s.set(f, [d, p]);
  if (s.size > r.length) {
    const f = new Set(r.map(([d]) => d));
    for (const d of s.keys()) f.has(d) || s.delete(d);
  }
  return r.map(([f]) => s.get(f)?.[1]).filter((f) => f !== void 0);
}
function Px(n, a, i) {
  const r = /* @__PURE__ */ new Map(), s = /* @__PURE__ */ new Map();
  let c = null, f = !1;
  const d = () => {
    if (f) return;
    const b = dt().chatFeed(n, a);
    if (!b || b.revision === c) return;
    c = b.revision;
    const y = { ...b.head, messages: Lm(n, a, "messages", b.messages, r) };
    b.head.transcript && (y.transcript = { ...b.head.transcript, blocks: Lm(n, a, "blocks", b.blocks, s) }), rs(() => i(y));
  }, p = dt().subscribe(d);
  return d(), () => {
    f = !0, p();
  };
}
const tw = 15e3;
let ac = 0;
function Ln(n) {
  return ac >= 32 ? Promise.reject(new Error("Too many pending actions. Wait for the CLI to respond.")) : (ac++, new Promise((a, i) => {
    const r = setTimeout(() => i(new qr("The CLI has not confirmed this action. Reconnect to inspect the conversation before sending again.", !0)), tw);
    Zc(n).then((s) => {
      s?.type === "error" ? i(new qr(s.message, s.code === "native_ui_delivery_unconfirmed")) : s?.sessionId !== n.sessionId || s.type === "agent.ui.snapshot" && s.providerId !== n.providerId ? i(new Error("Unexpected native CLI response")) : a(s);
    }, (s) => {
      const c = String(s?.message ?? s);
      i(new qr(c, !c.includes("Nothing was sent")));
    }).finally(() => {
      clearTimeout(r), ac--;
    });
  }));
}
const ew = "perch.sendWhileWorking", nw = () => {
  try {
    return localStorage.getItem(ew) === "queue" ? "queue" : "steer";
  } catch {
    return "steer";
  }
};
let aw = nw();
const Gm = /* @__PURE__ */ new Set(), lw = () => D.useSyncExternalStore((n) => (Gm.add(n), () => {
  Gm.delete(n);
}), () => aw), iw = (n, a) => a ? n === "steer" ? "queue" : "steer" : n;
function Kt() {
  if (typeof crypto < "u" && typeof crypto.randomUUID == "function")
    return crypto.randomUUID();
  const n = new Uint8Array(16);
  crypto.getRandomValues(n), n[6] = n[6] & 15 | 64, n[8] = n[8] & 63 | 128;
  const a = Array.from(n, (i) => i.toString(16).padStart(2, "0")).join("");
  return `${a.slice(0, 8)}-${a.slice(8, 12)}-${a.slice(12, 16)}-${a.slice(16, 20)}-${a.slice(20)}`;
}
const rw = "perch.viewerId";
let sw;
function ow() {
  try {
    return sessionStorage.getItem(rw) ?? void 0;
  } catch {
    return;
  }
}
const cw = () => sw ??= ow() ?? Kt(), ih = (n) => `${n}@${cw()}`;
function uw(n, a) {
  return `
${n}
`.includes(`
${a}
`) ? n : n ? `${n}
${a}` : a;
}
const rh = "perch.nativeDrafts", dw = 50, fw = 168 * 36e5;
function sh(n) {
  try {
    const a = JSON.parse(localStorage.getItem(ih(rh)) ?? "{}");
    return !a || typeof a != "object" ? {} : Object.fromEntries(Object.entries(a).filter(([, i]) => typeof i?.text == "string" && n - i.at < fw));
  } catch {
    return {};
  }
}
function mw(n, a = Date.now()) {
  const i = sh(a)[n];
  return { text: i?.text ?? "", ...typeof i?.operationId == "string" && i.operationId ? { operationId: i.operationId } : {} };
}
function oh(n, a, i = Date.now(), r) {
  const s = sh(i);
  a.trim() ? s[n] = { text: a, at: i, ...r ? { operationId: r } : {} } : delete s[n];
  const c = Object.entries(s).sort((f, d) => d[1].at - f[1].at).slice(0, dw);
  try {
    localStorage.setItem(ih(rh), JSON.stringify(Object.fromEntries(c)));
  } catch {
  }
}
function Ym(n, a, i) {
  const r = n.slice(0, Math.max(0, Math.min(a, n.length))), s = r.lastIndexOf(i);
  if (s === -1) return null;
  const c = r.slice(s + i.length);
  return /\s/.test(c) || s > 0 && !/\s/.test(r[s - 1]) ? null : { start: s, query: c };
}
const pw = 200;
function hw(n, a) {
  const i = a.toLowerCase(), r = [], s = [];
  for (const f of n) {
    const d = f.name.toLowerCase();
    i === "" || d.startsWith(i) ? r.push(f) : d.includes(i) && s.push(f);
  }
  const c = (f, d) => f.name.localeCompare(d.name);
  return r.sort(c), s.sort(c), [...r, ...s].slice(0, pw);
}
function gw(n, a, i, r) {
  const s = n.slice(0, a.start), c = n.slice(a.start + i.length + a.query.length), f = `${i}${r} `;
  return { text: `${s}${f}${c}`, caret: s.length + f.length };
}
const bw = { claude: ["/"], codex: ["/", "$"], pi: ["/"], omp: ["/"] };
function vw(n, a, i) {
  return n !== "codex" ? !0 : a === "$" ? i === "skill" : i !== "skill";
}
function ch(n, a, i) {
  const r = Ym(n, a, "@");
  let s = null;
  for (const c of bw[i] ?? []) {
    const f = Ym(n, a, c);
    f && (c !== "/" || f.start === 0) && (!s || f.start > s.token.start) && (s = { kind: "command", sigil: c, token: f });
  }
  return r && (!s || r.start > s.token.start) ? { kind: "file", sigil: "@", token: r } : s;
}
function yw(n) {
  return /\s/.test(n) ? `"${n}"` : n;
}
function xw(n, a, i) {
  return gw(n, a.token, a.sigil, a.kind === "file" ? yw(i) : i);
}
function ww(n, a) {
  return a.length ? [n.trimEnd(), ...a].filter((i) => i !== "").join(`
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
const _w = 128, kw = 64 * 1024, pl = /* @__PURE__ */ new Map(), Lr = /* @__PURE__ */ new Map(), Sw = (n, a) => JSON.stringify([n, a]), Vm = (n, a) => n?.messages.filter((i) => i.role === "user" && i.text.trim() === a.trim()).length ?? 0;
function yn(n) {
  let a = pl.get(n);
  if (!a) {
    const i = mw(n);
    for (a = { draft: { text: i.text, operationId: i.operationId ?? Kt(), images: [] }, outbox: null, receipts: [], error: null }, pl.set(n, a); pl.size > _w; ) {
      const r = [...pl].find(([, s]) => !s.outbox || s.outbox.phase !== "sending")?.[0];
      if (!r || r === n) break;
      pl.delete(r);
    }
  }
  return a;
}
function sn(n, a) {
  pl.set(n, { ...yn(n), ...a });
  for (const i of [...Lr.get(n) ?? []]) i();
}
function Ew(n) {
  const a = D.useCallback((i) => {
    const r = Lr.get(n) ?? /* @__PURE__ */ new Set();
    return Lr.set(n, r), r.add(i), () => {
      r.delete(i), r.size || Lr.delete(n);
    };
  }, [n]);
  return D.useSyncExternalStore(a, () => yn(n));
}
function uh(n, a, i = yn(n).draft.images) {
  if (new TextEncoder().encode(a).length > kw) return !1;
  const r = Kt();
  return sn(n, { draft: { text: a, operationId: r, images: i }, error: null }), oh(n, a, void 0, r), !0;
}
function Km(n, a) {
  yn(n).draft.operationId === a && (sn(n, { draft: { text: "", operationId: Kt(), images: [] } }), oh(n, ""));
}
async function Nw(n, a) {
  const { draft: i, outbox: r } = yn(n);
  if (r?.phase === "sending" || !i.text.trim() && !i.images.length) return { kind: "busy" };
  const s = ww(i.text, i.images.map((d) => d.path)), c = { operationId: i.operationId, text: s, draft: { text: i.text, images: i.images }, phase: "sending", baseline: a.baseline(s) };
  sn(n, { outbox: c, error: null });
  const f = () => yn(n).outbox?.operationId === c.operationId;
  try {
    const d = await Ln({
      type: "agent.ui.prompt",
      requestId: Kt(),
      sessionId: a.sessionId,
      providerId: a.providerId,
      generation: a.generation,
      operationId: i.operationId,
      text: s,
      ...a.delivery ? { delivery: a.delivery } : {},
      ...a.replaces ? { replaces: a.replaces } : {}
    });
    if (d.type !== "agent.ui.result" || !d.accepted) throw new Error("The CLI did not accept this action.");
    return Km(n, i.operationId), d.command ? (f() && sn(n, { outbox: null }), { kind: "command", command: i.text.trim() }) : (f() && sn(n, { outbox: { ...c, phase: "delivered" } }), { kind: "sent" });
  } catch (d) {
    const p = d.message;
    return d instanceof qr && d.uncertain ? (Km(n, i.operationId), f() && sn(n, { outbox: { ...c, phase: "unconfirmed" }, error: p }), { kind: "unconfirmed", error: p }) : (sn(n, { ...f() ? { outbox: null } : {}, error: p }), { kind: "failed", error: p });
  }
}
function lc(n, a) {
  const { outbox: i } = yn(n);
  i && (!a || i.operationId === a) && sn(n, { outbox: null });
}
function zw(n) {
  const { outbox: a } = yn(n);
  return !a || a.phase !== "unconfirmed" ? !1 : (uh(n, a.draft.text, a.draft.images), sn(n, { outbox: null, error: null }), !0);
}
const Tw = (n) => {
  yn(n).error !== null && sn(n, { error: null });
};
function Cw(n, a) {
  sn(n, { receipts: [...yn(n).receipts, a].slice(-20) });
}
function Mw(n, a, i) {
  const [r, s] = D.useState([]);
  return gt(() => {
    if (!i || !n || a === null) {
      s([]);
      return;
    }
    const c = Kt();
    let f = !1;
    const d = Qt.onMessage((b) => {
      f || !("requestId" in b) || b.requestId !== c || (f = !0, s(b.type === "fs.search.result" ? b.entries.filter((y) => y.kind === "file") : []));
    }), p = setTimeout(() => Qt.send({ type: "fs.search", requestId: c, workspaceId: n, query: a }), 120);
    return () => {
      f = !0, clearTimeout(p), d();
    };
  }, [n, a, i]), r;
}
const Aw = 20;
function jw({ text: n, caret: a, sessionId: i, providerId: r, enabled: s }) {
  const c = s ? ch(n, a, r) : null, [f, d] = D.useState(null), [p, b] = D.useState(0);
  gt(() => {
    c || d(null);
  }, [c]);
  const y = c && f !== c.token.start ? c : null, g = Ut((Y) => Y.sessions.find((Z) => Z.id === i)), v = Ut((Y) => Y.sessionCommands[i]), k = Ut((Y) => Y.fetchCommands), T = g?.hostId ?? "local", z = Ut((Y) => T === "local" ? Y.serverInfo?.capabilities : Y.workspaceCapabilitiesByHost[T]);
  gt(() => {
    y?.kind === "command" && k(i);
  }, [y?.kind, i, k]);
  const M = y?.token.query ?? "", G = Mw(g?.workspaceId, y?.kind === "file" && M !== "" ? M : null, z?.includes("fs.search") === !0), E = D.useMemo(() => {
    if (!y) return [];
    if (y.kind === "file") return G.slice(0, Aw).map((Z) => ({ key: Z.path, label: Z.path }));
    const Y = (v?.[r] ?? []).filter((Z) => vw(r, y.sigil, Z.kind));
    return hw(Y, M).map((Z) => {
      const I = [Z.argumentHint, Z.description].filter(Boolean).join("  ");
      return { key: Z.name, label: `${y.sigil}${Z.name}`, ...I ? { detail: I } : {} };
    });
  }, [y, G, v, r, M]);
  return gt(() => {
    b(0);
  }, [y?.kind, M, E.length]), {
    open: y !== null && E.length > 0,
    items: E,
    active: p,
    setActive: b,
    label: y?.kind === "file" ? "Files" : "Commands",
    dismiss: () => {
      c && d(c.token.start);
    },
    move: (Y) => b((Z) => (Z + Y + E.length) % E.length),
    /** The text after picking item `index`, or null when no menu is open. */
    pick: (Y) => y && E[Y] ? xw(n, y, E[Y].key) : null
  };
}
//! The native `gitReviewStore.ts` for the chat: only whether a workspace's Git can be asked (`useLastTurnChanges`).
function Ow(n, a = Ut.getState()) {
  const i = a.sessions.find((s) => s.workspaceId === n)?.hostId ?? "local", r = i === "local" ? a.serverInfo?.capabilities : a.workspaceCapabilitiesByHost[i];
  return a.connected && r?.includes("git.status") === !0;
}
function Rw(n, a, i, r) {
  const [s, c] = D.useState(null);
  return gt(() => {
    if (r || c(null), !n || !r || !Ow(n)) return;
    const f = Kt();
    let d = !1;
    const p = Qt.onMessage((y) => {
      if (d || !("requestId" in y) || y.requestId !== f) return;
      if (d = !0, y.type !== "git.status.result") {
        c(null);
        return;
      }
      const g = y.lastAgentTurn ?? null;
      c(g && g.sessionId === a && (g.state ?? "complete") === "complete" && g.afterRef && g.changedPaths.length ? g : null);
    }), b = setTimeout(() => Qt.send(dh({ type: "git.status", requestId: f, workspaceId: n, sessionId: a }, i)), 600);
    return () => {
      d = !0, clearTimeout(b), p();
    };
  }, [n, a, i, r]), s;
}
function dh(n, a) {
  return a !== "local" ? { ...n, hostId: a } : n;
}
const Dw = 600;
function Bw({ sessionId: n, providerId: a, available: i, list: r, revision: s }) {
  const [c, f] = D.useState(null), [d, p] = D.useState(!1), [b, y] = D.useState(!1), g = D.useRef(!1), v = D.useRef(null), k = D.useRef(void 0), T = `${n}:${a}`;
  gt(() => {
    y(!1);
  }, [T]), gt(() => () => window.clearTimeout(k.current), []);
  const z = D.useCallback(() => {
    if (g.current) return;
    g.current = !0, p(!0);
    const K = r.current;
    v.current = K ? { height: K.scrollHeight, top: K.scrollTop } : null, Ln({ type: "agent.ui.older", requestId: Kt(), sessionId: n, providerId: a }).then((Y) => {
      Y.type === "agent.ui.older.result" && ((Y.outcome === "failed" || Y.outcome === "unchanged") && y(!0), window.clearTimeout(k.current), k.current = window.setTimeout(() => {
        v.current = null;
      }, 3e3));
    }).catch(() => {
      y(!0), v.current = null;
    }).finally(() => {
      g.current = !1, p(!1);
    });
  }, [r, n, a]);
  Ha(() => {
    const K = v.current, Y = r.current;
    !K || !Y || Y.scrollHeight === K.height || (Y.scrollTop = K.top + Y.scrollHeight - K.height, v.current = null);
  }, [s, r]);
  const G = typeof IntersectionObserver < "u" && !b, E = G && i && !d;
  return gt(() => {
    const K = r.current;
    if (!E || !c || !K) return;
    const Y = new IntersectionObserver((Z) => {
      Z.at(-1)?.isIntersecting && z();
    }, { root: K, rootMargin: `${Dw}px 0px 0px 0px` });
    return Y.observe(c), () => Y.disconnect();
  }, [E, c, r, z, s]), { sentinelRef: f, loading: d, auto: G, loadNow: () => {
    y(!1), z();
  } };
}
function Hw(n, a, i, r, s) {
  const [c, f] = D.useState([]);
  return gt(() => {
    if (!s || !i?.trim()) {
      f([]);
      return;
    }
    let d = !0;
    const p = setTimeout(() => {
      Ln({ type: "agent.ui.find", requestId: Kt(), sessionId: n, providerId: a, query: i }).then((b) => {
        d && b.type === "agent.ui.found" && f(b.blocks);
      }).catch(() => {
        d && f([]);
      });
    }, 150);
    return () => {
      d = !1, clearTimeout(p);
    };
  }, [n, a, i, r, s]), c;
}
const Uw = "inbound.v1", qw = 5e3, Lw = 3e4, Qm = { mode: "accept", held: [] }, vl = /* @__PURE__ */ new Map(), zc = /* @__PURE__ */ new Set(), yl = /* @__PURE__ */ new Map(), fh = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look again before trying twice." };
Qt.onMessage((n) => {
  if (n.type === "inbound.state") {
    const a = n.mode === "hold" || n.mode === "refuse" ? n.mode : "accept";
    vl.get(n.requestId)?.(n.error ? null : { mode: a, held: n.held, posts: n.posts ?? [] }), vl.delete(n.requestId);
  } else if (n.type === "inbound.changed")
    for (const a of zc) a(n.sessionId);
  else n.type === "inbound.act.result" && (yl.get(n.requestId)?.({ outcome: n.outcome, reason: n.reason, count: n.count }), yl.delete(n.requestId));
});
Qt.onConnectionChange((n) => {
  if (!n) {
    for (const [a, i] of vl)
      i(null), vl.delete(a);
    for (const [a, i] of yl)
      yl.delete(a), i(fh);
  }
});
function Gw(n) {
  const a = Kt();
  return new Promise((i) => {
    vl.set(a, i), setTimeout(() => {
      vl.delete(a) && i(null);
    }, qw);
    const r = Ut.getState().serverInfo?.capabilities?.includes("bots.v1") ?? !1;
    Qt.send({ type: "inbound.get", requestId: a, sessionId: n, ...r ? { bots: !0 } : {} });
  });
}
function Yw(n) {
  const a = Kt();
  return new Promise((i) => {
    yl.set(a, i), setTimeout(() => {
      yl.delete(a) && i(fh);
    }, Lw), Qt.send({ type: "inbound.act", requestId: a, ...n });
  });
}
function Vw() {
  return Ut((n) => n.serverInfo?.capabilities?.includes(Uw) === !0);
}
function Kw(n) {
  const a = Ut((b) => b.connected), i = Ut((b) => (b.sessions.find((y) => y.id === n)?.hostId ?? "local") === "local"), r = Vw(), [s, c] = D.useState({ sessionId: n, state: Qm }), f = a && i && r, d = D.useRef(!0);
  gt(() => (d.current = !0, () => {
    d.current = !1;
  }), []);
  const p = D.useCallback(() => {
    f && Gw(n).then((b) => {
      d.current && b && c({ sessionId: n, state: b });
    });
  }, [f, n]);
  return gt(() => {
    p();
  }, [p]), gt(() => {
    if (!f) return;
    const b = (y) => {
      y === n && p();
    };
    return zc.add(b), () => {
      zc.delete(b);
    };
  }, [f, n, p]), { state: f && s.sessionId === n ? s.state : Qm, refresh: p };
}
const Qw = "crew.v1", Xw = 250, Zw = 5e3, Jw = 5e3, xl = /* @__PURE__ */ new Map();
Qt.onMessage((n) => {
  n.type === "crew.state" && (xl.get(n.requestId)?.(n.error ? null : n.rows), xl.delete(n.requestId));
});
Qt.onConnectionChange((n) => {
  if (!n) for (const [a, i] of xl)
    i(null), xl.delete(a);
});
function ic(n) {
  const a = Kt();
  return new Promise((i) => {
    xl.set(a, i), setTimeout(() => {
      xl.delete(a) && i(null);
    }, Zw), Qt.send({ type: "crew.get", requestId: a, sessionId: n });
  });
}
const $w = 45e3, wl = /* @__PURE__ */ new Map(), mh = { outcome: "not_confirmed", reason: "Perch did not hear back, so it cannot say what happened" };
Qt.onMessage((n) => {
  if (n.type !== "crew.act.result") return;
  const a = n, i = wl.get(a.requestId);
  if (!i) return;
  const r = { outcome: a.outcome, ...a.reason ? { reason: a.reason } : {} };
  a.done ? (wl.delete(a.requestId), i.settle(r)) : i.progress(r);
});
Qt.onConnectionChange((n) => {
  if (!n) for (const [a, i] of wl)
    wl.delete(a), i.settle(mh);
});
function Ww(n, a = () => {
}) {
  const i = Kt();
  return new Promise((r) => {
    wl.set(i, { progress: a, settle: r }), setTimeout(() => {
      wl.delete(i) && r(mh);
    }, $w), Qt.send({ type: "crew.act", requestId: i, ...n });
  });
}
function Fw(n, a) {
  const r = n.find((s) => s.id === a)?.parentSessionId ?? a;
  return JSON.stringify(n.filter((s) => s.id === r || s.parentSessionId === r).map((s) => [s.id, s.status, s.blocked ?? !1, s.unseen ?? !1, s.title]));
}
function Iw(n) {
  const a = Ut((g) => g.connected), i = Ut((g) => (g.sessions.find((v) => v.id === n)?.hostId ?? "local") === "local"), r = Ut((g) => g.serverInfo?.capabilities?.includes(Qw) === !0), s = Ut((g) => g.sessions), c = D.useMemo(() => Fw(s, n), [s, n]), [f, d] = D.useState({ sessionId: n, rows: [] }), p = a && i && r, b = D.useRef(!0);
  gt(() => (b.current = !0, () => {
    b.current = !1;
  }), []);
  const y = D.useCallback(() => {
    p && ic(n).then((g) => {
      b.current && g && d({ sessionId: n, rows: g });
    });
  }, [p, n]);
  return gt(() => {
    if (!p) return;
    let g = !0, v;
    const k = setTimeout(() => {
      ic(n).then((T) => {
        !g || !T || (d({ sessionId: n, rows: T }), T.some((z) => z.branch && !z.pr) && (v = setTimeout(() => void ic(n).then((z) => {
          g && z && d({ sessionId: n, rows: z });
        }), Jw)));
      });
    }, Xw);
    return () => {
      g = !1, clearTimeout(k), clearTimeout(v);
    };
  }, [p, n, c]), { rows: p && f.sessionId === n ? f.rows : [], refresh: y };
}
const Pw = "suggestions.v1", t4 = 150, e4 = 5e3, n4 = 12e4, _l = /* @__PURE__ */ new Map(), Tc = /* @__PURE__ */ new Set();
Qt.onMessage((n) => {
  if (n.type === "suggestions.state")
    _l.get(n.requestId)?.(n.error ? null : n.cards), _l.delete(n.requestId);
  else if (n.type === "suggestions.changed")
    for (const a of Tc) a(n.sessionId);
});
Qt.onConnectionChange((n) => {
  if (!n) for (const [a, i] of _l)
    i(null), _l.delete(a);
});
function Xm(n) {
  const a = Kt();
  return new Promise((i) => {
    _l.set(a, i), setTimeout(() => {
      _l.delete(a) && i(null);
    }, e4), Qt.send({ type: "suggestions.get", requestId: a, sessionId: n });
  });
}
const kl = /* @__PURE__ */ new Map(), ph = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look at the card before trying again." };
Qt.onMessage((n) => {
  n.type === "suggestion.act.result" && (kl.get(n.requestId)?.({ outcome: n.outcome, reason: n.reason, results: n.results }), kl.delete(n.requestId));
});
Qt.onConnectionChange((n) => {
  if (!n) for (const [a, i] of kl)
    kl.delete(a), i(ph);
});
function a4(n) {
  const a = Kt();
  return new Promise((i) => {
    kl.set(a, i), setTimeout(() => {
      kl.delete(a) && i(ph);
    }, n4), Qt.send({ type: "suggestion.act", requestId: a, ...n });
  });
}
function l4(n) {
  const a = Ut((y) => y.connected), i = Ut((y) => (y.sessions.find((g) => g.id === n)?.hostId ?? "local") === "local"), r = Ut((y) => y.serverInfo?.capabilities?.includes(Pw) === !0), s = Ut((y) => JSON.stringify(y.sessions.filter((g) => g.parentSessionId === n).map((g) => [g.id, g.status, g.blocked ?? !1]))), [c, f] = D.useState({ sessionId: n, cards: [] }), d = a && i && r, p = D.useRef(!0);
  gt(() => (p.current = !0, () => {
    p.current = !1;
  }), []);
  const b = D.useCallback(() => {
    d && Xm(n).then((y) => {
      p.current && y && f({ sessionId: n, cards: y });
    });
  }, [d, n]);
  return gt(() => {
    if (!d) return;
    let y = !0;
    const g = setTimeout(() => {
      Xm(n).then((v) => {
        y && v && f({ sessionId: n, cards: v });
      });
    }, t4);
    return () => {
      y = !1, clearTimeout(g);
    };
  }, [d, n, s]), gt(() => {
    if (!d) return;
    const y = (g) => {
      g === n && b();
    };
    return Tc.add(y), () => {
      Tc.delete(y);
    };
  }, [d, n, b]), { cards: d && c.sessionId === n ? c.cards : [], refresh: b };
}
//! The native `attachments.ts`: a file the window handed the screen (a paste, a drop or a pick, `chat_files.rs`), named
//! by the opaque `handle` the window gave it for that gesture, is staged by the window, which posts it to the core's
//! `upload` endpoint as the web does (`perch.chatUpload`), and comes back as the absolute path `chat.send`'s prompt carries.
const ii = /* @__PURE__ */ new Map();
function i4(n) {
  const [a, i] = D.useState(() => ii.get(n));
  return gt(() => {
    if (ii.has(n)) {
      i(ii.get(n));
      return;
    }
    i(void 0);
    let r = !0;
    return dt().chatPicture(n).then((s) => {
      ii.set(n, s), r && i(s);
    }, () => {
      ii.set(n, null), r && i(null);
    }), () => {
      r = !1;
    };
  }, [n]), a;
}
async function r4(n, a) {
  if (typeof a?.handle != "string") throw new Error(`${a?.name ?? "This file"} cannot be attached: the window has no copy of it.`);
  const i = await dt().chatUpload(n, a.handle);
  return { path: i.path, name: i.name || a.name, id: `${Date.now()}-${Math.random().toString(36).slice(2)}` };
}
function s4(n) {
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
async function Zm(n, a) {
  const i = await n;
  if (i.type !== "agent.ui.result" || !i.accepted) throw new Error(a);
}
function o4({ sessionId: n, providerId: a, terminalProviderId: i = a, caret: r = 0, listRef: s, find: c = null }) {
  const f = Ut((it) => it.connected), d = Fx(n), p = f && d, b = lw(), y = Sw(n, a), g = Ew(y), { text: v, images: k } = g.draft, T = g.outbox, [z, M] = D.useState(0), G = D.useRef(v);
  G.current = v;
  const E = D.useRef(k);
  E.current = k;
  const K = D.useRef(null), Y = D.useRef(null), Z = Ut((it) => it.sessions.find((_t) => _t.id === n)), I = Ut((it) => it.activeHostId), w = Z?.hostId ?? I, h = Z?.workspaceId, x = Z?.cwd, N = Ut((it) => Z?.cwd ? it.workspaceProjects.some((vt) => vt.id === Z.projectId && s4(vt)) ? "Quickchat" : Z.cwd.replace(/\/+$/, "").split("/").pop() || Z.cwd : ""), S = Ut((it) => w === "local" ? it.serverInfo?.capabilities : it.workspaceCapabilitiesByHost[w]), A = S?.includes("fs.links") === !0, B = S?.includes("agent.ui.options") === !0, { rows: W, refresh: F } = Iw(n), C = Ut((it) => it.serverInfo?.capabilities?.includes("crew.actions.v1") === !0), { cards: R } = l4(n), { state: $ } = Kw(n), q = D.useMemo(() => A && h ? { workspaceId: h, hostId: w } : void 0, [A, h, w]), [U, j] = D.useState(null), [Q, at] = D.useState(null), [lt, ut] = D.useState(!1), [ft, St] = D.useState(!1), [Wt, bt] = D.useState(!1), [on, cn] = D.useState(!1), [Ee, Ne] = D.useState(!1), je = D.useRef(null);
  je.current = U;
  const [ha, un] = D.useState(null), Ie = ha ?? g.error, qt = D.useCallback((it) => {
    un(it), it === null && Tw(y);
  }, [y]), [El, dn] = D.useState(null), [qa, xn] = D.useState(0), [Pt, ga] = D.useState(!1), ba = D.useRef(null), wn = D.useRef(null), ze = () => wn.current ? Wx(wn.current) : void 0;
  gt(() => {
    if (!p) {
      ut(!1);
      return;
    }
    let it = !1, _t = !1;
    j(null), qt(null), ut(!1), St(!1), bt(!1), ga(!1);
    const vt = Px(n, a, (Zt) => {
      it || j(Zt);
    }), Lt = Ix(
      n,
      i,
      80,
      24,
      (Zt, Pe) => {
        wn.current = Zt, _t = !Pe.inputOwner;
      },
      () => {
      },
      (Zt, Pe) => {
        it || (at(Zt), ut(Pe));
      }
    );
    ba.current = Lt;
    const Sn = Qt.onMessage((Zt) => {
      Zt.type === "terminal.exit" && Zt.terminalId === wn.current && !it && (ga(!0), ut(!1), j(null), qt("The CLI exited. Switch to CLI view to restart it."));
    });
    return Lt.ready.then(async () => {
      if (it) return;
      const Zt = Ln({ type: "agent.ui.get", requestId: Kt(), sessionId: n, providerId: a });
      _t && await Lt.takeControl().catch((Pe) => {
        it || qt(Pe.message);
      }), await Zt;
    }).catch((Zt) => {
      it || qt(Zt.message);
    }), () => {
      it = !0, vt(), Sn(), Lt.release(), ba.current = null, wn.current = null;
    };
  }, [p, n, a, i, qa, qt]), gt(() => {
    T && T.phase !== "sending" && Vm(U, T.text) > T.baseline && lc(y, T.operationId);
  }, [U, T, y]), gt(() => {
    if (T?.phase !== "delivered") return;
    const it = setTimeout(() => lc(y, T.operationId), 8e3);
    return () => clearTimeout(it);
  }, [T, y]);
  const _n = D.useCallback((it, _t = E.current) => {
    uh(y, it, _t) && (G.current = it, E.current = _t);
  }, [y]), Oe = lt && !!U && !U.running && !U.blocked;
  gt(() => {
    !Oe || Y.current === y || (Y.current = y, K.current = null, Ln({ type: "agent.ui.draft", requestId: Kt(), sessionId: n, providerId: a }).then((it) => {
      if (it.type !== "agent.ui.drafted" || !it.text) return;
      K.current = it.text;
      const _t = uw(G.current, it.text);
      _t !== G.current && _n(_t);
    }).catch(() => {
    }));
  }, [Oe, y, n, a, _n]);
  const Gn = jw({ text: v, caret: r, sessionId: n, providerId: a, enabled: p && lt && !!U }), _i = !!U && !U.running && U.messages.length > 0, kn = Rw(h, n, w, _i), ki = D.useCallback((it) => new Promise((_t, vt) => {
    if (!kn || !h) {
      vt(new Error("No turn to compare."));
      return;
    }
    const Lt = Kt(), Sn = Qt.onMessage((Zt) => {
      !("requestId" in Zt) || Zt.requestId !== Lt || (Sn(), Zt.type === "git.diff.result" ? _t(Zt.files) : vt(new Error("This change could not be loaded.")));
    });
    Qt.send(dh({ type: "git.diff", requestId: Lt, workspaceId: h, target: { kind: "compare", base: kn.beforeRef, ...kn.afterRef ? { head: kn.afterRef } : {} }, path: it }, w));
  }), [kn, h, w]), Si = D.useRef(null), Ei = Bw({ sessionId: n, providerId: a, available: !!U?.canLoadOlder, list: s ?? Si, revision: U?.revision }), cs = Hw(n, a, c, U?.revision, !!U?.transcript);
  async function Nl(it) {
    if (it.length) {
      if (w !== "local") {
        qt("Attachments work for sessions on this computer only.");
        return;
      }
      qt(null), M((_t) => _t + it.length);
      for (const _t of it)
        try {
          const vt = await r4(n, _t);
          _n(G.current, [...E.current, { ...vt, file: _t }]);
        } catch (vt) {
          qt(vt.message);
        } finally {
          M((vt) => vt - 1);
        }
    }
  }
  async function us() {
    if (!(!ba.current || ft)) {
      St(!0), qt(null);
      try {
        await ba.current.takeControl();
      } catch (it) {
        qt(it.message);
      } finally {
        St(!1);
      }
    }
  }
  async function Ni(it = !1) {
    const _t = ze();
    if (_t === void 0 || ft || T?.phase === "sending" || !p || z || !G.current.trim() && !E.current.length) return;
    qt(null), dn(null);
    const vt = await Nw(y, {
      sessionId: n,
      providerId: a,
      generation: _t,
      baseline: (Lt) => Vm(je.current, Lt),
      ...je.current?.running ? { delivery: iw(b, it) } : {},
      ...K.current ? { replaces: K.current } : {}
    });
    (vt.kind === "sent" || vt.kind === "command" || vt.kind === "unconfirmed") && (K.current = null), vt.kind === "command" && dn(vt.command);
  }
  async function ds(it) {
    const _t = ze();
    if (_t === void 0 || !p) return { ok: !1, reason: "Take control of this chat first" };
    try {
      const vt = await Ln({ type: "agent.ui.prompt", requestId: Kt(), sessionId: n, providerId: a, generation: _t, operationId: Kt(), text: it });
      return vt.type === "agent.ui.result" && vt.accepted ? { ok: !0 } : { ok: !1, reason: "The CLI did not accept the message" };
    } catch (vt) {
      return { ok: !1, reason: vt.message };
    }
  }
  async function zl(it) {
    const _t = je.current?.request, vt = ze();
    if (!(!_t || vt === void 0 || on || !p)) {
      cn(!0), qt(null);
      try {
        await Zm(Ln({ type: "agent.ui.answer", requestId: Kt(), sessionId: n, providerId: a, generation: vt, promptId: _t.id, key: it }), "The CLI did not accept this answer."), Cw(y, { id: `${_t.id}:${Date.now()}`, title: _t.title, label: _t.options.find((Lt) => Lt.key === it)?.label ?? it });
      } catch (Lt) {
        qt(Lt.message);
      } finally {
        cn(!1);
      }
    }
  }
  async function La(it, _t) {
    const vt = ze();
    if (!(vt === void 0 || Ee || !p)) {
      Ne(!0), qt(null);
      try {
        const Lt = await Ln({ type: "agent.ui.option", requestId: Kt(), sessionId: n, providerId: a, generation: vt, option: it, value: _t });
        if (Lt.type !== "agent.ui.option.result") throw new Error("The CLI did not answer.");
        Lt.outcome === "unconfirmed" && qt("Sent, but the CLI did not show the change. Check it in CLI view.");
      } catch (Lt) {
        qt(Lt.message);
      } finally {
        Ne(!1);
      }
    }
  }
  async function zi() {
    const it = ze();
    if (!(it === void 0 || Wt || !p)) {
      bt(!0), qt(null);
      try {
        await Zm(Ln({ type: "agent.ui.cancel", requestId: Kt(), sessionId: n, providerId: a, generation: it }), "The CLI did not accept this action.");
      } catch (_t) {
        qt(_t.message);
      } finally {
        bt(!1);
      }
    }
  }
  const va = { outcome: "refused", reason: "Take control of this chat first" };
  return {
    connected: p,
    controlling: lt,
    exited: Pt,
    snapshot: U,
    error: Ie,
    setError: qt,
    inputElsewhere: !!Q?.inputOwner && !lt,
    canTakeControl: !!Q && p && !ft && !Pt,
    takingControl: ft,
    reconnect: () => xn((it) => it + 1),
    hostId: w,
    workspaceId: h,
    folder: x ? { path: x, name: N } : null,
    fileLinks: q,
    whileWorking: b,
    draft: { text: v, images: k },
    outbox: T,
    receipts: g.receipts,
    uploading: z > 0,
    edit: _n,
    send: Ni,
    attach: Nl,
    restoreUnconfirmed: () => zw(y) ? (qt(null), !0) : !1,
    dismissOutbox: (it) => lc(y, it),
    ranCommand: El,
    dismissRanCommand: () => dn(null),
    takeControl: us,
    answer: zl,
    answering: on,
    stop: zi,
    stopping: Wt,
    options: B ? { changing: Ee, change: La } : void 0,
    menu: { ...Gn, slashCommands: ch("/", 1, a) !== null },
    family: {
      rows: W,
      refresh: F,
      act: C ? (it, _t, vt, Lt) => {
        const Sn = ze();
        return Sn === void 0 ? Promise.resolve(va) : Ww({ sessionId: n, childSessionId: it, action: _t, generation: Sn, ...vt ? { text: vt } : {} }, Lt);
      } : void 0
    },
    suggestions: {
      cards: R,
      sendHere: ds,
      act: (it, _t) => {
        const vt = ze();
        return vt === void 0 ? Promise.resolve(va) : a4({ sessionId: n, cardId: it, generation: vt, ..._t });
      }
    },
    // Deliver and discard go under this chat's input lease, like typing in it; the mode needs none.
    inbound: { state: $, act: (it) => Yw({ sessionId: n, ...it, generation: ze() }) },
    lastTurn: kn,
    loadTurnDiff: ki,
    older: Ei,
    findHits: cs,
    openSession: (it) => Ut.getState().switchSession(it)
  };
}
const c4 = 1500;
function u4({ text: n, className: a, label: i = "Copy message", testId: r = "copy-message" }) {
  const [s, c] = D.useState(!1), f = D.useRef(void 0);
  gt(() => () => window.clearTimeout(f.current), []);
  const d = s ? "Copied" : i;
  return /* @__PURE__ */ L.jsx(
    "button",
    {
      type: "button",
      "data-testid": r,
      "aria-label": d,
      title: d,
      onClick: () => {
        navigator.clipboard?.writeText(n).then(() => {
          c(!0), window.clearTimeout(f.current), f.current = window.setTimeout(() => c(!1), c4);
        }, () => {
        });
      },
      className: Ot("flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-ui bg-transparent text-subtext-0 [border:0] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg", s && "text-green", a),
      children: s ? /* @__PURE__ */ L.jsx(oy, {}) : /* @__PURE__ */ L.jsx(sy, {})
    }
  );
}
const hh = "flex w-full cursor-pointer flex-col items-start gap-[0.1rem] px-[0.75rem] py-[0.35rem] text-left [border:none] [transition:background_0.1s_ease] hover:bg-surface-0", d4 = `${hh} bg-surface-0`, f4 = `${hh} bg-transparent`, gh = "text-[0.82rem] [font-family:var(--font-mono)]", m4 = `${gh} text-accent`, p4 = `${gh} text-fg`, h4 = "text-[0.72rem] text-subtext-0";
function g4({ items: n, active: a, label: i, optionId: r, onPick: s, onHover: c }) {
  const f = D.useRef(null);
  return gt(() => {
    f.current?.scrollIntoView({ block: "nearest" });
  }, [a]), /* @__PURE__ */ L.jsx("div", { role: "listbox", "aria-label": i, "data-testid": "native-cli-menu", className: Ot("absolute inset-x-2 bottom-full z-10 mb-1 max-h-56 overflow-y-auto", wi), children: n.map((d, p) => /* @__PURE__ */ L.jsxs(
    "button",
    {
      id: r(p),
      ref: p === a ? f : void 0,
      type: "button",
      role: "option",
      "aria-selected": p === a,
      className: p === a ? d4 : f4,
      onMouseDown: (b) => {
        b.preventDefault(), s(p);
      },
      onMouseEnter: () => c(p),
      children: [
        /* @__PURE__ */ L.jsx("span", { className: p === a ? m4 : p4, children: d.label }),
        d.detail && /* @__PURE__ */ L.jsx("span", { className: h4, children: d.detail })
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
const b4 = "1.3.0", bh = (n) => dt().subscribe?.(n) ?? (() => {
}), v4 = $y;
function y4() {
  return typeof globalThis.crypto?.randomUUID == "function" ? globalThis.crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (n) => {
    const a = Math.floor(Math.random() * 16);
    return (n === "x" ? a : a & 3 | 8).toString(16);
  });
}
const vh = globalThis.perch?.isMac !== !1, Cc = (n) => W1(n, dt().isMac !== !1), x4 = (n) => I1(n), w4 = ({ className: n, ...a } = {}) => Ot(ty(a), n), be = ny, yh = (n) => wc(n), Gr = ay, _4 = xi, k4 = Jp, S4 = (n) => _c[n].color, E4 = (n, a) => dt().shortcutFor?.(n, a) ?? null, xh = (n) => dt().shortcutLabel?.(n) ?? null, N4 = (n, a) => {
  const i = xh(a);
  return i ? `${n} (${i})` : n;
};
function z4(n) {
  const a = Jc(), i = a?.quickchat?.path;
  return i?.startsWith("/") && (n === void 0 || n === a.hostId) ? i : void 0;
}
const os = (n, a) => dt().command(n, a ?? {}) !== !1, T4 = (n, a, i) => dt().startSession?.(n, a, i), C4 = globalThis.perch?.pickFolder ? (n) => dt().pickFolder(n) : null;
function Xt(n) {
  const a = D.useRef(n);
  return a.current = n, D.useSyncExternalStore(bh, () => a.current(dt()));
}
const Jc = (n = {}) => Xt((a) => a.navigation({ showTerminals: !!n.showTerminals, sortByAttention: !!n.sortByAttention })), M4 = () => Xt((n) => n.hosts()), A4 = () => Xt((n) => n.sessionFolders());
function j4() {
  const n = Xt((a) => a.addProject?.() ?? O4);
  return {
    status: n.status ?? "idle",
    error: n.error,
    hostId: n.hostId,
    add: (a, i, r) => {
      a.trim() && n.status !== "pending" && dt().addProjectFolder?.(a, i, r);
    },
    clear: () => dt().clearAddProject?.()
  };
}
const O4 = Object.freeze({ status: "idle" }), wh = "perch.lastAgentChoice", R4 = Object.freeze({ connected: !1, discovery: !1, state: "ready", choices: [] }), D4 = () => {
  const n = dt().storage?.getItem(wh);
  return n === "claude" || n === "codex" ? n : "claude";
}, B4 = Object.freeze({ items: [] });
function H4() {
  const n = Xt((a) => a.notifications?.() ?? B4);
  return D.useMemo(() => ({
    items: n.items ?? [],
    open: (a) => dt().command("notification.open", { id: a }),
    dismiss: (a) => dt().command("notification.dismiss", { id: a })
  }), [n]);
}
function U4(n) {
  const a = Xt((s) => s.agentChoices?.(n) ?? R4), [i, r] = D.useState(D4);
  return D.useMemo(() => ({
    connected: !!a.connected,
    discovery: !!a.discovery,
    choices: a.choices ?? [],
    lastChoice: i,
    state: a.state ?? "ready",
    error: a.state === "error" ? a.error : void 0,
    rememberChoice: (s) => {
      s !== "claude" && s !== "codex" || (dt().storage?.setItem(wh, s), r(s));
    },
    manage: () => dt().command("agents.manage", {})
  }), [a, i]);
}
function q4(n) {
  gt(() => dt().onRequest?.("add-project", n) ?? void 0, [n]);
}
function L4(n) {
  const a = n.map((i) => ({ id: i.id, parentSessionId: i.parentId, session: i }));
  return Jy(a).map((i) => ({ session: i.session, nested: kc(i, a) }));
}
function G4({ id: n, plain: a, className: i }) {
  const r = Xt((b) => b.session(n));
  if (!r) return null;
  const s = r.state ?? Zy(r), c = _c[s]?.color ?? _c.unknown.color, f = r.provider, d = f === "claude" || f === "claude-agent-teams" || f === "omp", p = a ? Ot("agent-mark", "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full leading-none", i) : Ot("agent-status-dot", `agent-status-dot--${s}`, "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] bg-panel-bg leading-none", i);
  return D.createElement(
    "span",
    { className: p, style: a ? void 0 : { borderColor: c }, "data-provider": f ?? "unknown", title: a ? f ?? "Agent" : `${f ?? "Agent"} · ${s}`, "aria-hidden": "true" },
    D.createElement("span", { className: Ot("inline-flex text-fg", d && "rounded-full bg-[#161616]") }, D.createElement(_h, { provider: f, size: 14 }))
  );
}
function _h({ provider: n, size: a = 14 }) {
  const i = dt().agentIcon?.(n, a) ?? null, r = i?.markup ?? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="currentColor"/></svg>';
  return D.createElement("svg", { width: a, height: a, "aria-hidden": "true", "data-agent-icon": n ?? "unknown", "data-perch-markup": r, ...i && i.tint === !1 ? { "data-perch-image": "true" } : {} });
}
const Y4 = ({ children: n }) => D.createElement(D.Fragment, null, n);
function V4(n, a) {
  const i = D.useRef(a);
  return i.current = a, gt(() => {
    const r = dt();
    if (!r.openOverlay) throw new Error(`@perch/sdk: the host draws no overlays (perch.openOverlay), so ${n} cannot open`);
    const s = {};
    for (const [f, d] of Object.entries(i.current))
      s[f] = typeof d == "function" ? (...p) => i.current[f]?.(...p) : d;
    const c = r.openOverlay(n, s);
    return () => r.closeOverlay?.(c);
  }, [n]), null;
}
const pa = (n) => function(i) {
  return V4(n, i);
}, K4 = pa("session-menu"), Q4 = pa("new-session-menu"), X4 = pa("confirm");
let kh = null;
const Z4 = (n) => {
  kh = n;
};
function J4(n) {
  return D.createElement(kh ?? X4, n);
}
function Mc({ className: n = Vc, ...a }) {
  return D.createElement(zy, { ...a, className: n });
}
let Ac = null;
const $4 = (n) => {
  Ac = n;
}, W4 = pa("folder-browser");
function F4(n) {
  return Ac ? D.createElement(Ac, { ...n, browse: (a) => dt().browse(n.hostId, a) }) : D.createElement(W4, n);
}
const I4 = pa("instructions"), P4 = pa("memory"), Sh = uy, t2 = _y;
let $c = null;
const e2 = (n) => {
  $c = n;
};
function n2(n) {
  if ($c) return D.createElement(l2, n);
  const { hostId: a, path: i, className: r } = n, s = D.useRef(null);
  return D.createElement(
    "button",
    {
      type: "button",
      ref: s,
      className: Ot("worktree-menu__btn", Jp, r),
      "data-testid": `worktree-menu-${a}-${i}`,
      title: "New workspace (a git worktree)",
      "aria-label": "New workspace",
      "aria-expanded": !1,
      onClick: () => dt().openOverlay?.("worktree", { hostId: a, cwd: i, anchor: s.current?.getBoundingClientRect() })
    },
    D.createElement($p, null)
  );
}
const Eh = "Perch did not answer.";
function Ar(n) {
  return n ? n.type === "worktree.error" ? { error: n.message, dirty: !!n.dirty } : n.error ? { error: String(n.error) } : {} : { error: Eh };
}
function a2(n, a, i = dt()) {
  const r = (s) => {
    for (const c of s ?? []) {
      if (c.path === a) return c;
      const f = r(c.children);
      if (f) return f;
    }
    return null;
  };
  for (const s of i.navigation({})?.projects ?? []) {
    if (s.hostId !== n) continue;
    const c = r(s.workspaces) ?? r(s.hidden);
    if (c) return c;
  }
  return null;
}
const Jm = 5 * 6e4;
function Nh(n, a, i, r = dt()) {
  const s = Date.now() + Jm;
  let c = !1, f = () => {
  };
  const d = () => {
    c = !0, f(), clearTimeout(b);
  }, p = () => {
    if (!c) {
      if (Date.now() >= s) return d();
      a2(n, a, r) && (d(), r.startSession?.(n, a, i));
    }
  }, b = setTimeout(d, Jm);
  f = r.subscribe?.(p) ?? (() => {
  }), p();
}
function l2({ hostId: n, path: a, className: i, worktrees: r, request: s, parentChoices: c, emptyAgent: f, ...d }) {
  const [p, b] = D.useState(r), y = (N) => !!dt().coreCan?.(N, n), g = Jc(), v = `${n}:${a}`, k = D.useMemo(() => {
    if (Array.isArray(c)) return c;
    if (!y("workspace.nest")) return [];
    const N = g?.projects?.find((B) => B.hostId === n && B.repoPath === a), S = [], A = (B, W) => {
      for (const F of B ?? [])
        W && S.push({ id: F.id, name: F.name, path: F.path }), A(F.children, !0);
    };
    return A(N?.workspaces, !1), S;
  }, [c, g, n, a]), T = n === "local" && y("worktree.job"), z = d.deleteSupported ?? y("worktree.delete"), M = d.startFromSupported ?? y("worktree.startFrom"), G = Xt((N) => N.emptyWorkspaceAgent?.() ?? void 0), E = f ?? G ?? void 0, K = Xt((N) => N.worktreeMenuRequest?.() ?? null), Y = K?.projectKey === v ? K.nonce : null, Z = D.useMemo(() => s ?? (Y == null ? null : K), [s, Y]), [I, w] = D.useState(Z);
  gt(() => {
    Z && w(Z);
  }, [Z]);
  const h = D.useRef({});
  h.current = { background: T, deleteSupported: z };
  const x = D.useMemo(() => {
    const N = (S, A) => dt().ask(S, { hostId: n, repoPath: a, ...A });
    return {
      list: async () => {
        const S = await N("worktree.list", {});
        return S?.type === "worktree.list.result" && b({ worktrees: S.worktrees ?? [], defaultRoot: S.defaultRoot ?? "", baseRef: S.baseRef, refs: S.refs ?? [] }), Ar(S);
      },
      create: async ({ branch: S, newBranch: A, path: B, extra: W, agent: F }) => {
        const C = { branch: S, newBranch: !!A, path: B ?? null, name: W?.name ?? null, startFrom: W?.startFrom ?? null, parentWorkspaceId: W?.parentWorkspaceId ?? null }, { background: R } = h.current, $ = await N(R ? "worktree.job.start" : "worktree.create", C), q = R ? "worktree.job.started" : "worktree.done";
        if ($?.type !== q) return { error: Ar($).error ?? Eh };
        const U = R ? $.job?.path : $.path;
        return F && U && Nh(n, U, F), { background: R };
      },
      remove: async (S, A) => {
        const B = await N("worktree.remove", { path: S, force: !!A, deleteBranch: h.current.deleteSupported });
        return { ...Ar(B), preservedBranch: B?.type === "worktree.done" ? B.preservedBranch ?? void 0 : void 0 };
      },
      deleteBranch: async (S, A) => Ar(await N("worktree.branch.delete", { branch: S, expectedHead: A })),
      open: (S) => dt().startSession?.(n, S, "terminal"),
      // The window forgets the request; the screen keeps it until a newer one, as clearing it would re-run (and so
      // cancel) the screen's effect that a measurement put off until the next frame (`measured`).
      takeRequest: () => dt().takeWorktreeRequest?.()
    };
  }, [n, a]);
  return D.createElement($c, {
    hostId: n,
    cwd: a,
    projectKey: v,
    className: i,
    worktrees: p,
    background: T,
    startFromSupported: M,
    deleteSupported: z,
    parentChoices: k,
    emptyAgent: E,
    request: I,
    actions: x
  });
}
const i2 = (n, a) => {
  if (!dt().followPointer?.(n)) return;
  const i = a.items();
  for (const r of i) r.getBoundingClientRect();
  i[0]?.parentElement?.getBoundingClientRect(), X1(n, a);
}, r2 = () => Xt((n) => n.workspaceTabs());
let s2 = 0;
function o2({ text: n }) {
  const a = dt().markdown, i = D.useMemo(() => `chat-markdown-${++s2}`, []);
  Ha(() => {
    a?.show(i, n ?? "");
  }, [i, n]), gt(() => () => a?.release(i), [i]);
  const { top: r, bottom: s } = Sy(n);
  return D.createElement("div", { className: "message__markdown min-w-0", "data-testid": "chat-markdown", "data-perch-engine": "chat-markdown", "data-perch-key": i, style: r || s ? { marginTop: `${r}em`, marginBottom: `${s}em` } : void 0 });
}
let c2 = 0;
function u2({ path: n, content: a }) {
  const { source: i, truncated: r } = ky(a ?? ""), s = dt().markdown, c = D.useMemo(() => `markdown-${++c2}`, []);
  return Ha(() => {
    s?.show(c, i);
  }, [c, i]), gt(() => () => s?.release(c), [c]), D.createElement(
    "div",
    { className: "min-h-0 min-w-0 flex-1 overflow-auto px-4 py-3 text-[0.8rem]", style: { display: "flex", flexDirection: "column" }, tabIndex: 0, role: "region", "aria-label": `Rendered preview of ${n}`, "data-testid": "workspace-markdown-preview" },
    r && D.createElement(
      "p",
      { role: "status", className: "mt-0 text-[0.7rem] text-yellow", "data-testid": "workspace-markdown-truncated" },
      `This document is large: only the first ${Hr.toLocaleString()} characters are rendered. Switch to Source to see all of it.`
    ),
    D.createElement(
      "div",
      { className: "message__markdown file-markdown", style: { display: "flex", flexDirection: "column", flex: "1 1 0%", minHeight: 0 } },
      D.createElement("div", { "data-perch-engine": "markdown", "data-perch-key": c, className: "min-h-0 min-w-0 flex-1" })
    )
  );
}
const d2 = pa("file-menu"), f2 = /* @__PURE__ */ new Map(), m2 = ["requestTree", "searchFiles", "openFile", "reloadFile", "requestPreview", "updateDraft", "saveFile", "overwriteFile", "setWrap"];
function p2(n, a = {}) {
  const i = Xt((v) => v.workspaceFiles(n)), r = !!a.git, s = i.git?.entries, c = D.useMemo(() => r && s?.length ? mx(s) : f2, [s, r]), f = i.trees?.[""]?.state === "ready", { isGit: d, ready: p } = i.git ?? {};
  gt(() => {
    r && d && p && f && dt().gitReview?.(n)?.statusState !== "loading" && dt().gitDo("refreshStatus", n).catch(() => {
    });
  }, [r, d, p, f, n]);
  const b = D.useMemo(() => Object.fromEntries(m2.map((v) => [v, (...k) => (dt().filesDo(v, n, ...k), null)])), [n]), y = Xt((v) => !!v.contextBridgeAvailable?.(n)), g = D.useMemo(() => y ? (v) => {
    if (v.kind !== "editor") return dt().askAgent(n, v);
    const k = dt().workspaceFiles(n)?.documents?.[v.path];
    return dt().askAgent(n, { ...v, dirty: k?.content !== k?.savedContent });
  } : void 0, [y, n]);
  return D.useMemo(() => ({
    workspace: i.workspace,
    connected: i.connected,
    trees: i.trees,
    documents: i.documents,
    previews: i.previews,
    search: i.search ?? void 0,
    wrap: i.wrap,
    git: { ...i.git, decorations: c },
    actions: b,
    askAgent: g
  }), [i, c, b, g]);
}
const h2 = () => Xt((n) => n.statusLine()), g2 = () => Xt((n) => n.zoom()), b2 = () => Xt((n) => n.paneLook()), v2 = () => Xt((n) => n.keybindings?.() ?? []), y2 = Object.freeze({ usage: Object.freeze([]), updatedAt: 0, spend: null, redeemResult: null });
function x2(n) {
  const a = !!n?.keepFresh, i = Xt((s) => s.statusLine?.().connected ?? !1), r = Xt((s) => s.planUsage?.() ?? y2);
  return gt(() => {
    if (!a || !i) return;
    let s;
    const c = () => {
      dt().command("usage.get"), s = setTimeout(c, 18e4);
    };
    return c(), () => clearTimeout(s);
  }, [a, i]), r;
}
const w2 = () => dt().command("usage.get", { force: !0 }), _2 = (n) => dt().command("usage.redeemReset", { accountId: n }), k2 = () => os("app.zoom_reset"), S2 = {
  focused: "bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] hover:bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] text-fg font-semibold",
  visible: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg",
  hidden: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg"
}, E2 = (n, a, i) => dt().beginTabDrag?.(n, a, i);
function N2(n) {
  gt(() => dt().onRequest?.("new-tab", n) ?? void 0, [n]);
}
const z2 = (n) => os("browser.open", { workspaceId: n }), T2 = (n, a) => os("file.open", { workspaceId: n, path: a }), C2 = () => null, M2 = () => null, A2 = pa("new-file"), j2 = [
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
], O2 = /* @__PURE__ */ new Set(["discardPreview", "commitPreview", "previewBatch", "sendBatch"]);
function R2(n) {
  const a = {};
  for (const i of j2)
    a[i] = (...r) => {
      const s = dt().gitDo(i, n, ...r);
      return O2.has(i) ? s.then((c) => c ?? null, () => null) : (s.catch?.((c) => console.error(`perch: ${i}: ${c?.message ?? c}`)), null);
    };
  return a;
}
function D2(n) {
  const a = Xt((r) => r.gitReview(n)), i = D.useMemo(() => R2(n), [n]);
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
    actions: i,
    askAgent: void 0
  }), [a, i]);
}
function zh(n) {
  const { workspaceId: a } = n, i = `diff:${a}:${D.useId()}`, r = dt(), s = D.useRef(null);
  s.current !== i && (r.diff.open(i, { workspaceId: a }), s.current = i), r.diff.setProps(i, {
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
  const c = Xt((p) => p.gitReview(a)).comments ?? [], f = D.useSyncExternalStore(bh, () => r.diff.seq(i)), d = D.useRef(n);
  return d.current = n, gt(() => {
    const p = d.current, b = (y) => c.find((g) => g.id === y);
    for (const y of r.diff.events(i))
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
          const g = b(y.commentId);
          g && p.onEditComment?.(g);
          break;
        }
        case "editBody":
          p.onEditBody?.(y.text);
          break;
        case "saveEdit": {
          const g = b(y.commentId);
          g && p.onSaveEdit?.(g);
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
          const g = b(y.commentId);
          g && p.onResolve?.(g);
          break;
        }
        case "delete": {
          const g = b(y.commentId);
          g && p.onDelete?.(g);
          break;
        }
      }
  }, [f, i]), D.createElement("div", { "data-perch-engine": "diff", "data-perch-key": i, "data-testid": "git-diff", className: n.className ?? "min-h-0 flex-1" });
}
zh.splitLayout = !0;
function B2(n) {
  return D.createElement(ox, { ...n, perch: dt() });
}
function H2(n, a) {
  const i = n.selection(a);
  if (i) return i;
  const r = n.value(a), s = r.split(`
`).length - (r.endsWith(`
`) && r.length ? 1 : 0);
  return { text: r, startLine: 1, endLine: Math.max(1, s) };
}
function U2({ onGo: n, onClose: a }) {
  const [i, r] = D.useState(""), s = (c) => {
    c?.preventDefault?.();
    const [f, d] = i.split(":").map((p) => Number.parseInt(p, 10));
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
      value: i,
      className: "min-w-0 flex-1 rounded border border-border bg-transparent px-1 text-text",
      onChange: (c) => r(c.target.value),
      onKeyDown: (c) => {
        c.key === "Escape" ? (c.preventDefault(), a()) : c.key === "Enter" && s(c);
      }
    }),
    D.createElement("button", { type: "button", className: xi, onClick: s }, "OK")
  );
}
function q2({ value: n, onChange: a, onSave: i, onCaret: r, readOnly: s, wrap: c, label: f, path: d, docKey: p, onAskAgent: b, ref: y }) {
  const g = dt().editor, v = D.useRef(null);
  v.current = { onChange: a, onSave: i, onCaret: r, onAskAgent: b };
  const [k, , T] = String(p).split("\0"), z = !!g && T !== void 0 && /^\d+$/.test(T), M = Xt((x) => z ? x.workspaceFiles(k)?.carets?.[p] ?? null : null);
  gt(() => {
    M && v.current.onCaret?.({ line: M.line, col: M.col });
  }, [M?.line, M?.col]);
  const G = D.useRef(n), [E, K] = D.useState(null), [Y, Z] = D.useState(!1), I = () => {
    if (!g || !v.current.onAskAgent) return;
    const { text: x, startLine: N, endLine: S } = H2(g, p);
    v.current.onAskAgent(x, N, S);
  };
  if (D.useImperativeHandle(y, () => ({
    openGoto: () => Z(!0),
    focus: () => g?.focus(p),
    askAgent: I
  }), [p]), Ha(() => {
    if (!g) return;
    g.open(p, { path: d, value: n, readonly: !!s, wrap: !!c, label: f }), G.current = n;
    const x = g.watch(p, (N) => {
      for (const S of N)
        if (S.type === "change") {
          const A = g.value(p);
          G.current = A, v.current.onChange?.(A);
        } else S.type === "caret" ? v.current.onCaret?.({ line: S.line, col: S.col }) : S.type === "save" ? v.current.onSave?.() : S.type === "goto" ? Z(!0) : S.type === "contextmenu" && K({ x: S.x, y: S.y });
    });
    return () => {
      x(), g.park(p);
    };
  }, [p]), gt(() => {
    !g || z || n === G.current || (G.current = n, g.setValue(p, n, { external: !0 }));
  }, [p, n]), gt(() => {
    g?.setReadonly(p, !!s);
  }, [p, s]), gt(() => {
    g?.setWrap(p, !!c);
  }, [p, c]), !g)
    return D.createElement("textarea", { className: "h-full min-h-0 w-full flex-1 bg-transparent font-mono text-text", "aria-label": f, value: n, readOnly: s, onChange: (x) => a?.(x.target.value) });
  const w = (x) => () => {
    K(null), x(), g.focus(p);
  }, h = E ? !!g.selection(p) : !1;
  return D.createElement(
    "div",
    { className: "relative flex h-full min-h-0 min-w-0 flex-1 flex-col", "aria-label": f },
    Y && D.createElement(U2, {
      onGo: (x, N) => {
        Z(!1), g.goTo(p, x, N), g.focus(p);
      },
      onClose: () => {
        Z(!1), g.focus(p);
      }
    }),
    D.createElement("div", { "data-perch-engine": "editor", "data-perch-key": p, className: "min-h-0 min-w-0 flex-1" }),
    E && D.createElement(Cy, {
      x: E.x,
      y: E.y,
      readOnly: !!s,
      canUndo: g.canUndo(p),
      canRedo: g.canRedo(p),
      hasSelection: h,
      onClose: () => K(null),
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
          K(null), Z(!0);
        },
        ...b ? { askAgent: () => {
          K(null), I();
        } } : {}
      }
    })
  );
}
const L2 = Object.freeze({ pages: [], shownId: null, tabCount: 0 });
function G2(n) {
  const a = Xt((i) => i.browserPages?.(n) ?? L2);
  return D.useMemo(() => {
    const i = (r, s) => dt().command(r, { workspaceId: n, ...s });
    return {
      pages: a.pages ?? [],
      shownId: a.shownId ?? null,
      tabCount: a.tabCount ?? 0,
      open: () => {
        const r = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
        return i("browser.drawer.open", { id: r }), r;
      },
      select: (r) => i("browser.drawer.select", { id: r }),
      close: (r) => i("browser.drawer.close", { id: r }),
      closeAll: () => i("browser.drawer.closeAll", {}),
      // The window follows the page itself; nothing to keep here.
      setUrl: () => {
      }
    };
  }, [a, n]);
}
function Y2({ pageId: n, active: a }) {
  const i = `drawer
${n}`;
  return gt(() => {
    a && dt().command("browser.focus", { key: i });
  }, [a, i]), D.createElement("div", {
    "data-perch-engine": "browser",
    "data-perch-key": i,
    "data-testid": "browser-page",
    style: { display: "flex", flex: "1 1 0%", minHeight: 0, minWidth: 0 }
  });
}
const u_ = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  AgentIcon: _h,
  BrowserPage: Y2,
  Chevron: Xc,
  CloseIcon: ry,
  CodeEditor: q2,
  ConfirmDialog: J4,
  CopyButton: u4,
  DecisionsDialog: t2,
  Dialog: Sh,
  DiffView: zh,
  EllipsisIcon: ly,
  FileAsset: B2,
  FileEntryMenu: d2,
  FileIcon: dx,
  FolderBrowser: F4,
  GearIcon: iy,
  GitMarker: px,
  HostStateDot: cy,
  InstructionsDialog: I4,
  Markdown: o2,
  MarkdownPreview: u2,
  MemoryDialog: P4,
  ModeSwitch: xx,
  NewFilePrompt: A2,
  NewSessionMenu: Q4,
  PageIcon: Wy,
  PlusIcon: $p,
  QrCode: Cx,
  Select: Mc,
  SessionDot: G4,
  SessionMenu: K4,
  SettingRow: Ox,
  SettingsGroup: Mx,
  SettingsQuery: gi,
  SlashPopover: g4,
  Slot: Y4,
  Submenu: Xy,
  Switch: Rx,
  TabDragLayer: M2,
  TabMenu: C2,
  WorktreeMenu: n2,
  agentStateColor: S4,
  anchoredPopoverStyle: v4,
  assetKind: Pp,
  beginReorderDrag: i2,
  beginTabDrag: E2,
  bindHost: Ey,
  buttonClass: be,
  cn: Ot,
  drawConfirmationsInPlace: Z4,
  drawFolderBrowserInPlace: $4,
  drawWorktreeInPlace: e2,
  formatPath: Vx,
  ghostButton: _4,
  glassClass: Gx,
  iconButton: k4,
  isMac: vh,
  keyLabel: Cc,
  menuDividerClass: Gr,
  menuItemClass: yh,
  menuPanel: wi,
  nestSessions: L4,
  newId: y4,
  openBrowserTab: z2,
  openFileTab: T2,
  pickFolder: C4,
  redeemUsageReset: _2,
  refreshUsage: w2,
  resetZoom: k2,
  rowActionClass: w4,
  runCommand: os,
  segmentClass: x4,
  settingsClass: Bx,
  shortcutFor: E4,
  shortcutLabel: xh,
  startPaneWhenReady: Nh,
  startSession: T4,
  tabStateClass: S2,
  tapButtonClass: Yx,
  tip: N4,
  useAddProject: j4,
  useAddProjectRequest: q4,
  useAgentChoices: U4,
  useAttachmentPreview: i4,
  useBrowserPages: G2,
  useDismissOnOutsideClick: Ip,
  useGitReview: D2,
  useHome: z4,
  useHostSnapshot: Xt,
  useHosts: M4,
  useKeybindings: v2,
  useNativeChat: o4,
  useNavigation: Jc,
  useNewTabRequest: N2,
  useNotifications: H4,
  usePaneLook: b2,
  usePlanUsage: x2,
  useResourceState: Lx,
  useSessionFolders: A4,
  useSettingsQuery: Dx,
  useStatusLine: h2,
  useWorkspaceFiles: p2,
  useWorkspaceTabs: r2,
  useZoom: g2,
  version: b4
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
const Wc = {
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
  Wc[n] = (a, i) => a[n](i);
const d_ = Object.keys(Wc);
function rc(n, a) {
  for (const [i, r] of Object.entries(a)) {
    const s = Wc[i];
    if (!s) throw new Error(`the description key ${i} has no GPUI builder`);
    r != null && (n = s(n, r));
  }
  return n;
}
const Da = (n) => ({ clientX: n?.position?.x ?? 0, clientY: n?.position?.y ?? 0 }), jc = /* @__PURE__ */ new WeakSet(), Yr = /* @__PURE__ */ new WeakSet(), Vr = /* @__PURE__ */ new WeakSet();
function $m(n, a, i) {
  const r = n.pressed, s = Da(i);
  return r && r.x === s.clientX && r.y === s.clientY ? r.id : a;
}
function V2(n, a, i, r) {
  if (n.name) return n.name;
  if (!(a.size || n.hover || n.focus || n.active || n.track_hover && es.has(n.group) || i || r)) return null;
  const s = n.meta?.attrs["data-testid"];
  return s ? `~${n.id}:${s}` : `~${n.id}`;
}
const Th = (n) => (n.children ?? []).some((a) => a.kind === "text" ? String(a.text ?? "").trim() !== "" : Th(a));
function K2(n) {
  const a = n.meta?.attrs;
  return a && (a.title || (n.meta.tag === "button" && a["aria-label"] && !Th(n) ? a["aria-label"] : "") || a["data-overflow-title"]) || "";
}
const Ch = (n, a = !1) => (n.children ?? []).some((i) => i.kind === "text" ? !a || /\s/.test(String(i.text ?? "").trim()) : i.kind === "div" && i.style?.flex_direction !== "row" && i.style?.whitespace !== "nowrap" && Ch(i, !0)), Ke = (n) => n.style?.display !== "hidden";
let es = /* @__PURE__ */ new Set(), hl = null, Wm = null, Fm = "nearest";
const f_ = 8;
let Q2 = 0;
function X2(n, a, i) {
  const r = n.scrolls ?? (n.scroll ? [n.scroll] : []);
  if (!r.length) return null;
  const s = a.areas ??= /* @__PURE__ */ new Map();
  let c = s.get(i);
  if (!c) {
    const d = new Set([...s.values()].map((b) => b.scroll));
    let p = r.find((b) => !d.has(b));
    if (!p) {
      const [b, y] = [...s].reduce((g, v) => v[1].seen < g[1].seen ? v : g);
      s.delete(b), p = y.scroll, p.set_scroll_top?.(0);
    }
    c = { scroll: p, ids: [], seen: 0 }, s.set(i, c);
  }
  c.seen = ++Q2;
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
function Mh(n, a) {
  for (const i of n.children ?? []) {
    if (i.kind === "text") continue;
    if (i.id === a) return [i];
    const r = Mh(i, a);
    if (r.length) return [i, ...r];
  }
  return [];
}
let Oc = null;
const Im = /* @__PURE__ */ new WeakMap();
function Ah(n, a = /* @__PURE__ */ new Set()) {
  let i = Im.get(n);
  if (!i) {
    i = /* @__PURE__ */ new Set();
    for (const { group: r, style: s } of n.group_hover ?? []) "display" in s && i.add(r);
    for (const r of n.children ?? []) if (r.kind !== "text") for (const s of Ah(r)) i.add(s);
    Im.set(n, i);
  }
  for (const r of i) a.add(r);
  return a;
}
let bn = null;
const Z2 = (n, a, i, r, s, c, f) => `${+a}|${i}|${r.text_size}|${r.line_height}|${r.whitespace}|${r.text_ellipsis}|${+s}|${c ? `${c.group}|${c.color}` : ""}|${+jc.has(n)}|${+Yr.has(n)}|${+Vr.has(n)}|${f.get(n)?.flex_basis ?? ""}`, J2 = 64, Pm = /* @__PURE__ */ new WeakMap();
function jh(n) {
  let a = Pm.get(n);
  if (a === void 0) {
    a = 1;
    for (const i of n.children ?? []) i.kind !== "text" && (a += jh(i));
    Pm.set(n, a);
  }
  return a;
}
const tp = /* @__PURE__ */ new WeakMap();
function Oh(n) {
  let a = tp.get(n);
  return a === void 0 && (a = n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll" || (n.children ?? []).some((i) => i.kind !== "text" && Oh(i)), tp.set(n, a)), a;
}
function Rh(n, a, i, r) {
  let s = $2(a.get(n), i.get(n));
  if (n.kind === "text") return s;
  for (const c of n.children ?? []) Rh(c, a, i, r) || (s = !1);
  return s && r.add(n), s;
}
function $2(n, a) {
  if (n === a) return !0;
  if (!n || !a) return !1;
  const i = Object.keys(n);
  if (i.length !== Object.keys(a).length) return !1;
  for (const r of i) if (n[r] !== a[r]) return !1;
  return !0;
}
function Rc(n, a, i, r, s = !1, c = !1, f = null, d = {}, p = !1, b = /* @__PURE__ */ new Map(), y = null) {
  if (n.kind === "text") return b.get(n)?.text ?? n.text;
  const g = bn && !s && !Oh(n) && !hl?.has(n.id) && jh(n) <= J2 ? Z2(n, c, f, d, p, y, b) : null;
  if (g !== null && bn.clean.has(n)) {
    const k = bn.from.get(n), T = k?.key === g ? a.reuse(k.id, bn.generation) : null;
    if (T)
      return bn.next.set(n, { id: T.__id, key: g }), T;
  }
  const v = W2(n, a, i, r, s, c, f, d, p, b, y);
  return g !== null && bn.next.set(n, { id: v.__id, key: g }), v;
}
function W2(n, a, i, r, s, c, f, d, p, b, y) {
  const g = jc.has(n);
  c ||= n.style.opacity === 0 || n.style.visibility === "invisible" || n.style.display === "hidden";
  const v = c && !!n.name;
  c && (n.name || n.range_name) && (n = { ...n, range_name: void 0, also: void 0 }), n.style.text_color !== void 0 && (y = null), f = n.style.text_color ?? f;
  const k = !!n.hover?.text_color && Uh(n), T = n.group ?? (k ? `~g${n.id}` : null);
  k && (y = { group: T, color: n.hover.text_color }), d = { ...d };
  for (const C of ["text_size", "line_height", "whitespace", "text_ellipsis"]) n.style[C] !== void 0 && (d[C] = n.style[C]);
  const z = new Set(n.events ?? []), M = s ? { count: 0, hits: /* @__PURE__ */ new Set(), at: null } : !c && !n.pointer_none && n.style.position === "absolute" ? Oc : null, G = M ? M.count++ : -1;
  s && (Oc = M);
  let E;
  if (n.kind === "image" && !n.markup ? (E = a.image(n.src), n.object_fit && (E = E.object_fit(n.object_fit))) : E = a.div(), n.kind === "engine" && (E = E.child(r.engine ? r.engine(n.engine, n.key) : a.div())), n.markup && n.kind === "svg" && y && y.color !== f) {
    const { group: C, color: R } = y, $ = () => a.div().absolute().top(0).left(0).size_full();
    E = E.child($().group_hover(C, (q) => q.invisible()).child(r.icon(`~icon-${n.id}`, n.markup, f))).child($().invisible().group_hover(C, (q) => q.visible()).child(r.icon(`~icon-${n.id}-hover`, n.markup, R)));
  } else n.markup && (E = E.child(r.icon(`~icon-${n.id}`, n.markup, n.kind === "svg" ? f : "")));
  const K = c ? "" : K2(n), Y = V2(n, z, !!M, !!K);
  if (Y && (E = E.id(Y)), v && E.unprobed && (E = E.unprobed()), K && (E = E.tooltip(K, !n.meta.attrs.title && K === n.meta.attrs["data-overflow-title"])), n.measure && (E = E.measure(n.measure)), hl?.has(n.id) && !(n.children ?? []).some((C) => hl.has(C.id)) && (hl = null, E = E.reveal_in(Wm, Fm)), n.name && E.also_named) for (const C of n.also ?? []) E = E.also_named(C);
  E = rc(E, { ...n.style, ...b.get(n) });
  const Z = d.whitespace !== "nowrap" && !d.text_ellipsis;
  p && Z && n.style.flex_shrink !== 0 && n.style.min_w === void 0 && Ch(n) && (E = E.min_w(0));
  for (const C of ["hover", "focus", "active"]) n[C] && (E = E[C]((R) => rc(R, n[C])));
  T && (E = E.group(T));
  for (const { group: C, style: R } of n.group_hover ?? []) {
    const { display: $, ...q } = R;
    Object.keys(q).length && (E = E.group_hover(C, (U) => rc(U, q)));
  }
  const I = (n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll") && i.document ? X2(a, i, n.id) : null;
  if (I) {
    const { scroll: C } = I, R = i.document.scrollTarget;
    (R ? (n.children ?? []).filter(Ke).findIndex((U) => Hh(U, R.id)) : -1) >= 0 && (i.document.scrollTarget = null, hl = new Set(Mh(n, R.id).map((U) => U.id)), Wm = C, Fm = i.document.scrollBlock), E = E.track_scroll(C), I.ids = (n.children ?? []).filter(Ke).map((U) => U.id);
    const q = i.document.scrollTo;
    q?.id === n.id && C.set_scroll_top && (i.document.scrollTo = null, C.set_scroll_top(q.top));
  }
  const w = n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll";
  n.style.overflow_x === "scroll" && n.meta.attrs["data-edge-fades"] !== void 0 && (E = E.edge_fades());
  const h = s && !n.pointer_none || n.blocks_pointer;
  if ((w && Yr.has(n) || h) && (E = E.on_scroll_wheel((C, R) => R.stop_propagation?.())), w && z.has("scroll") && (n.meta.attrs["data-scroll-edges"] !== void 0 ? E = E.on_scroll_edges((C) => {
    i.dispatch(n.id, "scroll", {}), C.notify();
  }) : E = E.on_scroll_wheel((C, R) => {
    i.dispatch(n.id, "scroll", {}), R.notify();
  })), w && n.meta.attrs["data-keep-place"] !== void 0 && (E = E.keep_place(String(n.meta.attrs["data-keep-place"]))), w || Yr.has(n)) for (const C of n.children ?? []) C.kind !== "text" && Yr.add(C);
  n.kind === "input" && !n.disabled && (E = E.on_mouse_down("left", (C, R) => {
    C.bounds && i.setBounds(n.id, C.bounds), i.focus(n.id), R.notify();
  }));
  const x = n.kind === "input" ? n : n.meta?.tag === "label" ? Bh(n) : null;
  x && !x.disabled && /^(checkbox|radio)$/.test(x.input_type) && (E = E.on_click((C, R) => {
    R.stop_propagation?.(), i.toggle(x.id), R.notify();
  }));
  const N = ["click", "double_click", "context_menu", "mouse_down", "mouse_up"].some((C) => z.has(C));
  if (N || g) for (const C of n.children ?? []) C.kind !== "text" && jc.add(C);
  if (N && (E = E.on_mouse_down("left", (C, R) => {
    R.stop_propagation?.(), C.bounds && i.setBounds(n.id, C.bounds);
    const $ = { ...Da(C), button: 0, buttons: 1, detail: C.click_count }, q = $m(i, n.id, C);
    i.pressed = null, i.dispatch(q, "pointerdown", { ...$, pointerType: "mouse" }), i.dispatch(q, "mousedown", $) && i.pressFocus?.(q), R.notify();
  }), E = E.on_mouse_down("right", (C, R) => {
    R.stop_propagation?.(), C.bounds && i.setBounds(n.id, C.bounds);
    const $ = $m(i, n.id, C);
    i.pressed = null, i.dispatch($, "contextmenu", { ...Da(C), button: 2 }), R.notify();
  }), E = E.on_mouse_up("left", (C, R) => {
    R.stop_propagation?.();
    const $ = { ...Da(C), button: 0 };
    i.dispatch(n.id, "pointerup", { ...$, pointerType: "mouse" }), i.dispatch(n.id, "mouseup", $), R.notify();
  }), E = E.on_click((C, R) => {
    i.dispatch(n.id, C.click_count === 2 && z.has("double_click") ? "dblclick" : "click", { detail: C.click_count, button: 0 }), R.notify();
  })), n.blocks_pointer && !N)
    for (const C of ["left", "right"]) E = E.on_mouse_down(C, (R, $) => $.stop_propagation?.());
  else if (g && !N)
    for (const C of ["left", "right"])
      E = E.on_mouse_down(C, (R) => {
        const $ = Da(R);
        (i.pressed?.x !== $.clientX || i.pressed?.y !== $.clientY) && (i.pressed = { id: n.id, x: $.clientX, y: $.clientY });
      });
  if (z.has("drop") || Vr.has(n)) for (const C of n.children ?? []) C.kind !== "text" && Vr.add(C);
  if ((z.has("drop") || N && Vr.has(n)) && (E = E.on_drop((C, R) => {
    i.drop(n.id, C.paths ?? []), R.notify();
  })), z.has("mouse_move") && (E = E.on_mouse_move((C) => {
    i.dispatch(n.id, "pointermove", { ...Da(C), pointerType: "mouse" });
  })), n.track_hover && es.has(n.group) && (E = E.on_hover((C, R) => {
    i.hover(n.id, C), R.notify();
  })), M && (E = E.on_mouse_down_out((C, R) => {
    const $ = Da(C), q = `${$.clientX},${$.clientY}`;
    if (M.at !== q && (M.at = q, M.hits = /* @__PURE__ */ new Set()), M.hits.add(G), M.hits.size < M.count) return;
    M.at = null;
    const U = i.targetAt?.($.clientX, $.clientY), j = U ? i.dispatchOutside : i.dispatch;
    j(U ?? i.document.body.id, "pointerdown", { ...$, pointerType: "mouse" }), j(U ?? i.document.body.id, "mousedown", $), R.notify();
  })), n.kind === "input" && !/^(checkbox|radio|range|color|file|select)$/.test(n.input_type)) {
    const C = n.value ? String(n.value) : String(n.placeholder ?? "");
    let R = a.div().whitespace_nowrap().overflow_x_hidden();
    const $ = Ba(d);
    if ($ && (R = R.h($)), n.input_type === "textarea" && n.value) {
      const q = String(n.value).split(`
`);
      E = E.flex().flex_col(), q.forEach((U, j) => {
        let Q = a.div().flex_none();
        if ($ && (Q = Q.min_h($)), n.caret && j === q.length - 1) {
          const at = a.div().w(1).flex_none().bg(f ?? "#ffffff").loop("opacity", { from: 1, to: 0, period: 800, easing: "linear" });
          Q = Q.flex().flex_row().flex_wrap();
          for (const lt of U.match(/\S+\s*|\s+/g) ?? []) Q = Q.child(a.div().flex_none().child(lt));
          Q = Q.child($ ? at.h($) : at);
        } else U && (Q = Q.child(U));
        E = E.child(Q);
      });
    } else {
      !n.value && f && (R = R.text_color(I2(f)));
      const q = n.input_type === "password" && n.value ? "•".repeat([...C].length) : C;
      if (n.caret) {
        const U = a.div().w(1).flex_none().bg(f ?? "#ffffff").loop("opacity", { from: 1, to: 0, period: 800, easing: "linear" });
        R = R.flex().flex_row(), R = n.value ? R.child(q).child(U) : C ? R.child(U.mr(-1)).child(C) : R.child(U.h($ ?? Math.round((d.text_size ?? 13) * 1.2))), E = E.child(R);
      } else C && (E = E.child(R.child(q)));
    }
    n.field_w && (E = E.child(a.div().w(n.field_w).h(0))), n.input_type !== "textarea" && (E = E.flex().flex_col().justify_center());
  }
  const A = d.whitespace === "nowrap" ? Ba(d) : null, B = n.style.display === "flex" && !String(n.style.flex_direction ?? "row").startsWith("col");
  let W = !n.range_name;
  const F = n.style.display === "flex" && String(n.style.flex_direction ?? "row").startsWith("col") && (n.style.h === void 0 || n.style.h === "auto") && typeof n.style.max_h == "number";
  for (const C of (n.children ?? []).filter(Ke)) {
    const R = C.style?.flex_basis;
    F && C.style.flex_grow > 0 && (R === 0 || typeof R == "string" && R.endsWith("%")) && b.set(C, { ...b.get(C), flex_basis: "auto" });
    let $ = Rc(C, a, i, r, !1, c, f, d, B && C.style?.position !== "absolute", b, y);
    const q = !W && (C.kind === "text" || !C.meta), U = C.kind === "text" ? b.get(C)?.h ?? A : null, j = C.kind === "text" ? b.get(C)?.w : void 0;
    if (q || U || j !== void 0) {
      let Q = a.div();
      q && (Q = Q.id(n.range_name)), q && !B && n.style.display === "flex" && (Q = Q[`self_${F2[d.text_align] ?? "start"}`]().max_w("100%")), U && (Q = Q.h(U)), j !== void 0 && (Q = Q.w(j).flex_none().whitespace_nowrap()), $ = Q.child($), W ||= q;
    }
    E = E.child($);
  }
  return E;
}
const F2 = { center: "center", right: "end", end: "end" };
function I2(n) {
  const a = String(n);
  if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(a)) return n;
  const i = a.length === 9 ? Number.parseInt(a.slice(7), 16) : 255;
  return `${a.slice(0, 7)}${Math.round(i / 2).toString(16).padStart(2, "0")}`;
}
const Dh = /^(?:[!-,.-~]+|\S)$/u, Bh = (n) => {
  for (const a of n.children ?? []) {
    if (a.kind === "input" && /^(checkbox|radio)$/.test(a.input_type)) return a;
    const i = a.kind === "text" ? null : Bh(a);
    if (i) return i;
  }
  return null;
}, Hh = (n, a) => n.id === a || (n.children ?? []).some((i) => i.kind !== "text" && Hh(i, a)), Uh = (n) => !!n.markup || (n.children ?? []).some((a) => a.kind !== "text" && Uh(a));
function Ba(n) {
  const a = n.line_height;
  return typeof a == "string" && a.endsWith("px") ? Number.parseFloat(a) : typeof a == "number" && typeof n.text_size == "number" ? a * n.text_size : null;
}
function m_(n, a, i, r, s = 0, c = !1) {
  const f = [n.root, ...n.overlays];
  es = /* @__PURE__ */ new Set(), Oc = null;
  for (const k of f) Ah(k, es);
  const d = /* @__PURE__ */ new Map();
  r.measure && e_(f, r.measure, d);
  const p = s > 0 ? i_(f, s, d) : /* @__PURE__ */ new Map();
  s > 0 && r.measure && P2(f, s, r.measure, p), a_(f, p), n_(f, p);
  for (const [k, T] of d) p.set(k, { ...p.get(k), ...T });
  const b = a.reuse && a.renderGeneration ? i.retained ??= { built: /* @__PURE__ */ new Map(), overrides: /* @__PURE__ */ new Map(), generation: -1 } : null, y = new Map(p);
  b && n.root && (bn = { from: b.built, generation: b.generation, clean: /* @__PURE__ */ new Set(), next: /* @__PURE__ */ new Map() }, Rh(n.root, p, b.overrides, bn.clean));
  let g;
  try {
    g = a.div().relative().size_full().child(Rc(n.root, a, i, r, !1, !1, null, {}, !1, p)), b && Object.assign(b, { built: bn?.next ?? /* @__PURE__ */ new Map(), overrides: y, generation: a.renderGeneration() ?? -1 });
  } finally {
    bn = null, hl = null;
  }
  let v = c && n.overlays.length ? a.div().relative().size_full().window_layer() : g;
  for (const k of n.overlays) v = v.child(Rc(k, a, i, r, !0, !1, null, {}, !1, p));
  return v === g ? g : g.child(v);
}
function P2(n, a, i, r) {
  (jr.scale !== a || jr.measure !== i) && (jr = { scale: a, measure: i, widths: /* @__PURE__ */ new WeakMap(), fonts: /* @__PURE__ */ new WeakMap(), keys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap() });
  const { widths: s, fonts: c, keys: f, visits: d } = jr, p = [], b = (E, K) => r.set(E, { ...r.get(E), ...K }), y = (E, K) => {
    p.push(E, K), b(E, K);
  }, g = ["text_size", "font_weight", "font_family", "italic", "whitespace", "text_ellipsis"];
  function v(E, K, Y) {
    if (E.kind === "text") {
      if (!(K.whitespace === "nowrap" || Dh.test(E.text)) || K.text_ellipsis || Y || typeof K.text_size != "number") return NaN;
      const A = i(E.text, { size: K.text_size, weight: K.font_weight ?? 400, family: K.font_family ?? ".SystemUIFont", italic: !!K.italic });
      return Number.isFinite(A) ? A : NaN;
    }
    if (!Ke(E) || E.kind === "input" || E.kind === "engine" || E.markup) return k(E);
    const Z = `${K.text_size}|${K.font_weight}|${K.font_family}|${K.italic}|${K.whitespace}|${K.text_ellipsis}|${+Y}`;
    if (f.get(E) === Z && s.has(E)) return s.get(E);
    f.set(E, Z);
    const I = { ...K };
    for (const S of g) E.style[S] !== void 0 && (I[S] = E.style[S]);
    I.text_ellipsis = !!E.style.text_ellipsis, c.set(E, I);
    const w = E.style, h = (E.children ?? []).filter(rn), x = h.map((S) => v(S, I, Y || !!E.tabular));
    let N = k(E);
    if (!Number.isFinite(N) && w.w === void 0) {
      const S = h.map((B, W) => x[W] + (B.kind === "text" ? 0 : ct(B.style.ml) + ct(B.style.mr)));
      let A;
      h.length ? Fe(E) ? A = h.some((B) => B.kind !== "text" && B.style.flex_grow > 0) || w.flex_wrap === "wrap" ? NaN : S.reduce((B, W) => B + W, 0) + ct(w.gap_x) * (h.length - 1) : A = Math.max(...S) : A = 0, N = A + ct(w.pl) + ct(w.pr) + ct(w.border_l) + ct(w.border_r), typeof w.min_w == "number" && (N = Math.max(N, w.min_w)), typeof w.max_w == "number" && (N = Math.min(N, w.max_w));
    }
    return s.set(E, N), N;
  }
  const k = (E) => typeof E.style?.w == "number" ? E.style.w : NaN, T = () => ({ exact: 0, laid: 0 }), z = (E, K) => {
    if (!Number.isFinite(K))
      return Object.assign(E, T()), NaN;
    E.exact += K;
    const Y = Math.round(E.exact * a + 1e-9) / a, Z = Y - E.laid;
    return E.laid = Y, Z;
  }, M = (E) => Fe(E) && E.style.flex_wrap !== "wrap" && (E.style.justify ?? "start") === "start";
  function G(E) {
    if (!E || E.kind === "text" || !Ke(E)) return;
    const K = f.get(E), Y = d.get(E);
    if (Y && K !== void 0 && Y.key === K) {
      for (let w = 0; w < Y.log.length; w += 2)
        p.push(Y.log[w], Y.log[w + 1]), b(Y.log[w], Y.log[w + 1]);
      return;
    }
    const Z = p.length, I = (E.children ?? []).filter(rn);
    if (M(E) && I.length > 1) {
      const w = ct(E.style.gap_x), h = T(), x = !(w && I.some((N) => N.kind === "text" || !Number.isFinite(ct(N.style.ml))));
      y(E, { border_l: z(h, ct(E.style.border_l)), pl: z(h, ct(E.style.pl)) }), x && w && y(E, { gap_x: 0 }), I.forEach((N, S) => {
        const A = (S && x ? w : 0) + (N.kind === "text" ? 0 : ct(N.style.ml));
        if (N.kind === "text")
          A && Object.assign(h, T());
        else {
          const C = z(h, A);
          Number.isFinite(C) && y(N, { ml: C });
        }
        const B = N.kind === "text" ? c.get(E) ?? {} : null, W = N.kind === "text" ? v(N, B, !!E.tabular) : s.get(N);
        if ((N.kind === "text" || !(N.style.flex_grow > 0)) && Number.isFinite(W)) {
          const C = { w: z(h, W) };
          N.kind !== "text" && typeof N.style.w != "number" && N.style.min_w === void 0 && (C.whitespace = "nowrap", C.flex_shrink = 0), y(N, C);
        } else Object.assign(h, T());
        if (N.kind !== "text") {
          const C = z(h, ct(N.style.mr));
          Number.isFinite(C) && y(N, { mr: C });
        }
      });
    }
    for (const w of E.children ?? []) w.kind !== "text" && G(w);
    K !== void 0 && d.set(E, { key: K, log: p.slice(Z) });
  }
  for (const E of n)
    E && (v(E, {}, !1), G(E));
}
let jr = { scale: 0, measure: null };
const t_ = /(?<= +)(?=[^ ])|(?<=[\p{L}\p{N}]-)(?=[\p{L}\p{N}])/u;
function e_(n, a, i) {
  const r = ["text_size", "font_weight", "font_family", "italic", "line_height"], s = (y) => typeof y == "number" ? y : 0, c = (y, g) => g && ns(g) && !Fe(g) && y.style.position !== "absolute" && !["start", "center", "end"].includes(y.style.self) && !["start", "center", "end"].includes(g.style.items);
  Or.measure !== a && (Or = { measure: a, walks: /* @__PURE__ */ new WeakMap() });
  const f = [], d = (y, g) => {
    f.push(y, g), i.set(y, { ...i.get(y), ...g });
  }, p = (y, g, v, k) => {
    if (!y || y.kind === "text" || !Ke(y)) return;
    const T = `${v}|${+c(y, g)}|${k.text_size}|${k.font_weight}|${k.font_family}|${k.italic}|${k.line_height}`, z = Or.walks.get(y);
    if (z?.key === T) {
      for (let G = 0; G < z.log.length; G += 2) d(z.log[G], z.log[G + 1]);
      return;
    }
    const M = f.length;
    b(y, g, v, k), Or.walks.set(y, { key: T, log: f.slice(M) });
  }, b = (y, g, v, k) => {
    const T = y.style;
    let z = typeof T.w == "number" ? T.w : T.w === "100%" ? v : c(y, g) ? v - s(T.ml) - s(T.mr) : NaN;
    typeof T.max_w == "number" && (z = Math.min(z, T.max_w));
    const M = z - s(T.pl) - s(T.pr) - s(T.border_l) - s(T.border_r), G = { ...k };
    for (const K of r) T[K] !== void 0 && (G[K] = T[K]);
    const E = y.children ?? [];
    if (y.break_anywhere && Number.isFinite(M) && M > 0 && typeof G.text_size == "number" && E.length && E.every((K) => K.kind === "text")) {
      const K = { size: G.text_size, weight: G.font_weight ?? 400, family: G.font_family ?? ".SystemUIFont", italic: !!G.italic }, Y = (w) => a(w.trimEnd(), K) <= M + 0.01;
      let Z = 0;
      for (const w of E) {
        const h = [];
        for (const N of w.text.split(`
`)) {
          let S = "";
          for (const A of N.split(t_)) {
            if (Y(S + A)) {
              S += A;
              continue;
            }
            S && h.push(S.trimEnd()), S = "";
            for (const B of A)
              S && !Y(S + B) && (h.push(S), S = ""), S += B;
          }
          h.push(S.trimEnd());
        }
        const x = h.join(`
`);
        h.every((N) => !N || Y(N)) ? x !== w.text && d(w, { text: x }) : Z = NaN, Z += h.length;
      }
      const I = Ba(G);
      Number.isFinite(Z) && I && T.h === void 0 && E.length === 1 && d(y, { h: Z * I + s(T.pt) + s(T.pb) + s(T.border_t) + s(T.border_b) });
    }
    for (const K of E) p(K, y, Fe(y) ? NaN : M, G);
  };
  for (const y of n) p(y, null, NaN, {});
}
let Or = { measure: null };
function n_(n, a) {
  const i = (r, s) => {
    if (!r || r.kind === "text" || !Ke(r)) return;
    const c = r.style, f = c.position === "absolute" ? c.w === void 0 && (c.left === void 0 || c.right === void 0) : s && typeof c.w != "number";
    if (f && Fe(r))
      for (const d of r.children ?? []) {
        const p = d.kind === "text" ? void 0 : d.style.flex_basis;
        d.kind !== "text" && d.style.flex_grow > 0 && (p === 0 || typeof p == "string" && p.endsWith("%")) && a.set(d, { ...a.get(d), flex_basis: "auto" });
      }
    for (const d of r.children ?? []) i(d, f);
  };
  for (const r of n) i(r, !1);
}
function a_(n, a) {
  const i = a.heights ?? /* @__PURE__ */ new Map(), r = (p) => i.get(p), s = (p) => {
    const b = r(p);
    if (Number.isFinite(b)) return b;
    if (p.kind === "text" || !Ke(p)) return 0;
    const y = p.style, g = typeof y.min_h == "number" ? y.min_h : 0, v = (p.children ?? []).filter(rn), k = v.map((M) => s(M) + (M.kind === "text" ? 0 : Math.max(0, ct(M.style.mt) || 0) + Math.max(0, ct(M.style.mb) || 0))), T = v.length ? Fe(p) ? Math.max(...k) : k.reduce((M, G) => M + G, 0) + (y.display === "flex" ? (ct(y.gap_y) || 0) * (v.length - 1) : 0) : 0, z = [y.pt, y.pb, y.border_t, y.border_b].reduce((M, G) => M + (ct(G) || 0), 0);
    return Math.max(g, T + z);
  }, c = (p) => !(p.children ?? []).filter(rn).length || Fe(p) ? NaN : s({ ...p, style: { ...p.style, h: void 0, max_h: void 0, min_h: void 0 } }), f = (p, b) => {
    const y = p.style;
    if (typeof y.h == "number") return y.h;
    if (typeof y.max_h == "number") return y.max_h;
    if (!b || !ns(b) || Fe(b)) return NaN;
    const g = b.style, v = typeof g.h == "number" ? g.h : typeof g.max_h == "number" ? g.max_h : NaN, k = (b.children ?? []).filter(rn);
    let T = 0;
    for (const M of k) {
      if (M === p) continue;
      const G = r(M);
      if (!Number.isFinite(G)) return NaN;
      T += G + (M.kind === "text" ? 0 : ct(M.style.mt) + ct(M.style.mb));
    }
    const z = g.display === "flex" ? ct(g.gap_y) * Math.max(0, k.length - 1) : 0;
    return v - ct(g.pt) - ct(g.pb) - ct(g.border_t) - ct(g.border_b) - T - z - ct(y.mt) - ct(y.mb);
  }, d = (p, b) => {
    if (!(!p || p.kind === "text" || !Ke(p))) {
      if (p.scrollbar > 0 && p.style.overflow_y === "scroll") {
        const y = c(p), g = f(p, b);
        Number.isFinite(y) && Number.isFinite(g) && y > g + 0.01 && a.set(p, { ...a.get(p), pr: ct(p.style.pr) + p.scrollbar });
      }
      for (const y of p.children ?? []) d(y, p);
    }
  };
  for (const p of n) d(p, null);
}
const l_ = ["text_size", "line_height", "whitespace", "text_ellipsis"], ct = (n) => n == null ? 0 : typeof n == "number" ? n : NaN, ns = (n) => n.style.display === "flex" ? n.style.flex_direction === "col" : !0, Fe = (n) => n.style.display === "flex" && (n.style.flex_direction ?? "row") === "row", rn = (n) => n.kind === "text" || Ke(n) && n.style.position !== "absolute";
function i_(n, a, i = /* @__PURE__ */ new Map()) {
  const r = [...i.values()].map((h) => h.h ?? "").join(",");
  (Rr.scale !== a || Rr.brokenKey !== r) && (Rr = { ...qh(a), brokenKey: r });
  const { heights: s, texts: c, textKeys: f, visits: d, places: p } = Rr, b = /* @__PURE__ */ new Map(), y = [], g = (h, x) => {
    const N = b.get(h);
    b.set(h, N ? { ...N, ...x } : x);
  }, v = (h, x) => {
    let N = null;
    for (const S in x)
      Number.isFinite(x[S]) && ((N ??= {})[S] = x[S]);
    N && (y.push(h, N), g(h, N));
  }, k = (h) => {
    for (let x = 0; x < h.length; x += 2)
      y.push(h[x], h[x + 1]), g(h[x], h[x + 1]);
  };
  function T(h, x) {
    if (h.kind === "text") return x.whitespace === "nowrap" || Dh.test(h.text) ? Ba(x) ?? NaN : NaN;
    const N = `${x.text_size}|${x.line_height}|${x.whitespace}|${x.text_ellipsis}`;
    if (f.get(h) === N && s.has(h)) return s.get(h);
    let S = x;
    for (const C of l_) h.style[C] !== void 0 && h.style[C] !== S[C] && (S === x && (S = { ...x }), S[C] = h.style[C]);
    f.set(h, N), c.set(h, S);
    const A = h.style, B = (h.children ?? []).filter(rn), W = B.map((C) => T(C, S));
    let F;
    if (i.get(h)?.h !== void 0) F = i.get(h).h;
    else if (A.h !== void 0 && A.h !== "auto") F = ct(A.h);
    else if (h.kind === "engine") F = NaN;
    else if (h.kind === "input")
      F = (h.input_type === "textarea" || h.input_type === "select" ? NaN : Ba(S) ?? NaN) + ct(A.pt) + ct(A.pb) + ct(A.border_t) + ct(A.border_b), A.min_h !== void 0 && (F = Math.max(F, ct(A.min_h)));
    else {
      const C = B.map(($, q) => ($.kind === "text" ? 0 : ct($.style.mt) + ct($.style.mb)) + W[q]);
      let R;
      if (Fe(h)) R = A.flex_wrap === "wrap" ? NaN : A.items === "baseline" ? M(B, W, S) : Math.max(0, ...C);
      else if (ns(h)) {
        const $ = B.some((U) => U.kind !== "text" && (U.style.flex_grow > 0 || U.style.flex_basis !== void 0)), q = A.display !== "flex" && B.some((U) => U.kind !== "text" && (ct(U.style.mt) || ct(U.style.mb)));
        R = $ || q ? NaN : C.reduce((U, j) => U + j, 0) + (A.display === "flex" ? ct(A.gap_y) * Math.max(0, B.length - 1) : 0);
      } else R = NaN;
      F = R + ct(A.pt) + ct(A.pb) + ct(A.border_t) + ct(A.border_b), A.min_h !== void 0 && (F = Math.max(F, ct(A.min_h))), A.max_h !== void 0 && (F = Math.min(F, ct(A.max_h)));
    }
    return s.set(h, F), F;
  }
  const z = (h) => (Ba(h) - (pi + Ep) * h.text_size) / 2 + pi * h.text_size;
  function M(h, x, N) {
    let S = 0, A = 0;
    for (const [B, W] of h.entries()) {
      const F = W.kind === "text" ? N : c.get(W);
      if (!(W.kind === "text" || (W.children ?? []).filter(rn).every((q) => q.kind === "text")) || !Number.isFinite(x[B]) || typeof F.text_size != "number") return NaN;
      const R = W.kind === "text" ? {} : W.style, $ = ct(R.mt) + ct(R.border_t) + ct(R.pt) + z(F);
      S = Math.max(S, $), A = Math.max(A, ct(R.mt) + x[B] + ct(R.mb) - $);
    }
    return S + A;
  }
  const G = () => ({ exact: 0, laid: 0 }), E = (h, x) => {
    if (!Number.isFinite(x))
      return Object.assign(h, G()), NaN;
    h.exact += x;
    const N = Math.round(h.exact * a + 1e-9) / a, S = N - h.laid;
    return h.laid = N, S;
  };
  function K(h) {
    if (h.kind === "text" || !Ke(h)) return;
    const x = f.get(h), N = d.get(h);
    if (N && x !== void 0 && N.key === x) return k(N.log);
    const S = y.length;
    for (const A of (h.children ?? []).filter((B) => B.kind !== "text" && Ke(B) && B.style.position === "absolute")) K(A);
    if (ns(h) && !Fe(h)) {
      const A = G();
      v(h, { border_t: E(A, ct(h.style.border_t)), pt: E(A, ct(h.style.pt)) }), Y(h, A);
    } else for (const A of (h.children ?? []).filter(rn)) A.kind !== "text" && K(A);
    x !== void 0 && d.set(h, { key: x, log: y.slice(S) });
  }
  function Y(h, x) {
    const N = (h.children ?? []).filter(rn), S = h.style.display === "flex" ? ct(h.style.gap_y) : 0;
    if (S && N.some((A) => A.kind === "text")) {
      for (const A of N) A.kind !== "text" && K(A);
      return !1;
    }
    return S && v(h, { gap_y: 0 }), N.forEach((A, B) => {
      if (A.kind === "text") {
        const W = T(A, c.get(h) ?? {});
        Number.isFinite(W) ? v(A, { h: E(x, W) }) : Object.assign(x, G());
        return;
      }
      if (v(A, { mt: E(x, (B ? S : 0) + ct(A.style.mt)) }), Number.isFinite(s.get(A))) I(A, x);
      else if (Z(A)) {
        const W = A.style;
        v(A, { border_t: E(x, ct(W.border_t)), pt: E(x, ct(W.pt)) }), v(A, { pb: E(x, ct(W.pb)), border_b: E(x, ct(W.border_b)) });
      } else
        K(A), Object.assign(x, G());
      v(A, { mb: E(x, ct(A.style.mb)) });
    }), !0;
  }
  function Z(h) {
    const x = h.style, N = (h.children ?? []).filter(rn), S = Ba(c.get(h) ?? {});
    return h.kind === "div" && !Fe(h) && N.length > 0 && N.every((A) => A.kind === "text") && Number.isInteger(S) && [x.h, x.min_h, x.max_h].every((A) => A === void 0 || A === "auto");
  }
  function I(h, x) {
    const N = `${f.get(h)}|${Math.round((x.exact - x.laid) * 1e6)}`, S = p.get(h);
    if (S && S.key === N) {
      k(S.log), x.exact += S.exact, x.laid += S.laid;
      return;
    }
    const A = y.length, [B, W] = [x.exact, x.laid];
    w(h, x), p.set(h, { key: N, log: y.slice(A), exact: x.exact - B, laid: x.laid - W });
  }
  function w(h, x) {
    const N = h.style;
    for (const F of (h.children ?? []).filter((C) => C.kind !== "text" && Ke(C) && C.style.position === "absolute")) K(F);
    const S = x.laid, A = x.exact;
    v(h, { border_t: E(x, ct(N.border_t)), pt: E(x, ct(N.pt)) });
    const B = N.h !== void 0 && N.h !== "auto" || i.get(h)?.h !== void 0, W = s.get(h) - ct(N.pt) - ct(N.pb) - ct(N.border_t) - ct(N.border_b);
    if (h.kind === "input")
      B || E(x, W);
    else if (Fe(h) || B && (N.justify ?? "start") !== "start") {
      for (const F of (h.children ?? []).filter(rn)) F.kind !== "text" && K(F);
      B || E(x, W);
    } else !Y(h, x) && !B && E(x, W);
    if (B) {
      x.exact = A + s.get(h), x.laid = Math.round(x.exact * a + 1e-9) / a, v(h, { h: x.laid - S });
      return;
    }
    v(h, { pb: E(x, ct(N.pb)), border_b: E(x, ct(N.border_b)) }), v(h, { h: x.laid - S });
  }
  for (const h of n)
    T(h, {}), K(h);
  return Object.defineProperty(b, "heights", { value: s }), b;
}
const qh = (n) => ({ scale: n, heights: /* @__PURE__ */ new WeakMap(), texts: /* @__PURE__ */ new WeakMap(), textKeys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap(), places: /* @__PURE__ */ new WeakMap() });
let Rr = qh(0);
const p_ = { sidebar: [{ name: "sidebar-root", selector: "aside.sidebar" }, { name: "sidebar-content", selector: "aside.sidebar > div:first-child" }, { name: "host-switcher", selector: '[data-testid="host-switcher"]' }, { name: "host-chip", selector: '[data-testid="host-switcher"] > div' }, { name: "host-badge", selector: ".sidebar__env-badge" }, { name: "host-name", selector: ".sidebar__env-host" }, { name: "host-meta", selector: '[data-testid="host-switcher"] > div > div:first-child > span:nth-child(3)' }, { name: "host-line", selector: ".sidebar__env-cwd" }, { name: "host-caret", selector: '[data-testid="host-switcher"] > span[aria-hidden="true"]' }, { name: "new-session-button", selector: 'button[data-testid^="new-session-"]', key: { self: !0, attr: "data-testid", strip: "new-session-" } }, { name: "new-session-icon", selector: 'button[data-testid^="new-session-"] > svg' }, { name: "new-session-label", selector: 'button[data-testid^="new-session-"]', textRange: !0 }, { name: "new-session-shortcut", selector: 'button[data-testid^="new-session-"] > span' }, { name: "overview", selector: '[data-testid="workspace-overview"]' }, { name: "overview-header", selector: '[data-testid="workspace-overview"] > div:first-child' }, { name: "overview-title", selector: '[data-testid="workspace-overview"] > div:first-child > div:first-child > span:first-child' }, { name: "needs-you-button", selector: '[data-testid="workspace-needs-you"]' }, { name: "organize-button", selector: '[data-testid="workspace-organize"]' }, { name: "organize-icon", selector: '[data-testid="workspace-organize"] > svg' }, { name: "add-project-button", selector: '[data-testid="workspace-add-project"]' }, { name: "add-project-icon", selector: '[data-testid="workspace-add-project"] > svg' }, { name: "add-project-label", selector: '[data-testid="workspace-add-project"]', textRange: !0 }, { name: "project-list", selector: '[data-testid="project-list"]' }, { name: "project", selector: ".workspace-project", key: { self: !0, attr: "data-testid", strip: "workspace-project-" } }, { name: "project-header", selector: ".workspace-project > div:first-child", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-toggle", selector: '[data-testid^="project-toggle-"]', key: { self: !0, attr: "data-testid", strip: "project-toggle-" } }, { name: "project-chevron", selector: '[data-testid^="project-toggle-"] > svg:not([data-testid])', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-folder-icon", selector: '[data-testid="project-folder-icon"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-name", selector: '[data-testid^="project-toggle-"] strong', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-branch", selector: '[data-testid^="project-toggle-"] > span.whitespace-nowrap', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-dirty-mark", selector: '[data-testid^="project-toggle-"] > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-rollup", selector: '[data-testid^="project-rollup-"]', key: { self: !0, attr: "data-testid", strip: "project-rollup-" } }, { name: "project-rollup-badge", selector: '[data-testid^="project-rollup-"] > span', key: { closest: '[data-testid^="project-rollup-"]', attr: "data-testid", strip: "project-rollup-" } }, { name: "project-menu-button", selector: '[data-testid^="workspace-project-menu-"]', key: { self: !0, attr: "data-testid", strip: "workspace-project-menu-" } }, { name: "project-add-button", selector: ".workspace-project > div:first-child .worktree-menu__btn", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-workspaces", selector: ".workspace-project__workspaces", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "workspace", selector: '[data-testid="workspace-tree-root"] [data-testid^="workspace-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-button", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-icon", selector: '[data-testid="workspace-tree-root"] [data-testid="workspace-checkout-icon"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-name", selector: '[data-testid="workspace-tree-root"] strong[title="Double-click to rename"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-branch", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.items-baseline > span', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-dirty-mark", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-pinned-label", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.shrink-0:not([title])', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "hidden-worktrees-button", selector: '[data-testid^="workspace-hidden-"]', key: { self: !0, attr: "data-testid", strip: "workspace-hidden-" } }, { name: "session-row", selector: 'div[class~="group/row"]', key: { find: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-button", selector: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', key: { self: !0, attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark", selector: ".agent-mark", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark-icon", selector: ".agent-mark > span > *", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-title", selector: 'button[data-testid^="workspace-session-"] > span.whitespace-nowrap', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-title", selector: "button[data-session] span.truncate:not([data-testid])", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-detail", selector: '[data-testid="status-row-detail"]', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-state-badge", selector: '[data-testid^="session-state-"]', key: { self: !0, attr: "data-testid", strip: "session-state-" } }, { name: "session-menu-button", selector: '[data-testid^="session-menu-button-"]', key: { self: !0, attr: "data-testid", strip: "session-menu-button-" } }, { name: "session-fold-button", selector: '[data-testid^="session-fold-"]', key: { self: !0, attr: "data-testid", strip: "session-fold-" } }, { name: "session-elbow", selector: '[data-testid^="session-elbow-"]', key: { self: !0, attr: "data-testid", strip: "session-elbow-" } }, { name: "session-rollup", selector: '[data-testid^="session-rollup-"]', key: { self: !0, attr: "data-testid", strip: "session-rollup-" } }, { name: "chats", selector: '[data-testid="workspace-chats"]' }, { name: "chats-header", selector: '[data-testid="workspace-chats"] > div:first-child' }, { name: "chats-toggle", selector: '[data-testid="workspace-chats-collapse"]' }, { name: "chats-label", selector: '[data-testid="workspace-chats-collapse"]', textRange: !0 }, { name: "chats-chevron", selector: '[data-testid="workspace-chats-collapse"] > svg' }, { name: "chats-menu-button", selector: '[data-testid="workspace-chats-menu"]' }, { name: "chats-new-button", selector: '[data-testid="workspace-chats-new"]' }, { name: "chats-new-icon", selector: '[data-testid="workspace-chats-new"] > svg' }, { name: "status-view", selector: '[data-testid="workspace-status-view"]' }, { name: "status-section", selector: '[data-testid^="status-section-"]:not([data-testid^="status-section-title-"])', key: { self: !0, attr: "data-testid", strip: "status-section-" } }, { name: "status-heading", selector: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', key: { self: !0, attr: "data-testid" } }, { name: "status-heading-dot", selector: '[data-testid^="status-section-title-"] > span:first-child, [data-testid="status-no-sessions-title"] > span:first-child', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-label", selector: '[data-testid^="status-section-title-"] > span:nth-child(2), [data-testid="status-no-sessions-title"] > span:nth-child(2)', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-count", selector: '[data-testid^="status-section-title-"] > span[aria-label], [data-testid="status-no-sessions-title"] > span[aria-label]', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-note", selector: '[data-testid^="status-section-title-"] > span.truncate, [data-testid="status-no-sessions-title"] > span.truncate', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-project", selector: 'div[data-testid^="status-project-"]', key: { self: !0, attr: "data-testid", strip: "status-project-" } }, { name: "status-project-header", selector: 'div[data-testid^="status-project-"] > div:first-child', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-icon", selector: 'div[data-testid^="status-project-"] > div:first-child > svg', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-title", selector: '[data-testid="status-project-title"]', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-empty-project", selector: '[data-testid^="status-empty-project-"]', key: { self: !0, attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-icon", selector: '[data-testid^="status-empty-project-"] > button:first-child > svg', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-title", selector: '[data-testid^="status-empty-project-"] > button > span.whitespace-nowrap', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "settings-bar", selector: "aside.sidebar > div:last-child" }, { name: "settings-gear", selector: '[data-testid="settings-gear"]' }, { name: "settings-gear-icon", selector: '[data-testid="settings-gear"] > svg' }], tabs: [{ name: "tab-strip", selector: '[data-testid="tab-bar"]' }, { name: "tab-slot", selector: "[data-tab-entry]", key: { self: !0, attr: "data-tab-entry" } }, { name: "tab-separator", selector: '[data-testid="tab-separator"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab", selector: "button.tab-bar__tab", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon", selector: 'button.tab-bar__tab > span[aria-hidden="true"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon-glyph", selector: 'button.tab-bar__tab > span[aria-hidden="true"] > *', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-label", selector: "button.tab-bar__tab span.truncate", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-dirty", selector: 'button.tab-bar__tab span[aria-label="unsaved changes"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-stack-count", selector: '[data-testid^="tab-stack-count-"]', key: { self: !0, attr: "data-testid", strip: "tab-stack-count-" } }, { name: "tab-close", selector: '[data-tab-entry] > button[aria-label^="Close"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-close-glyph", selector: '[data-tab-entry] > button[aria-label^="Close"] > svg', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-new", selector: '[data-testid="tab-new"]' }, { name: "tab-new-glyph", selector: '[data-testid="tab-new"] > svg' }], status: [{ name: "status-bar", selector: "footer.status-bar" }, { name: "status-location", selector: ".status-bar__location" }, { name: "status-dot", selector: ".status-bar__location > span:first-child" }, { name: "status-host", selector: '[data-testid="status-host"]' }, { name: "status-cwd", selector: ".status-item--cwd" }, { name: "status-branch", selector: ".status-bar__branch" }, { name: "status-branch-icon", selector: ".status-bar__branch > svg" }, { name: "status-branch-name", selector: ".status-bar__branch > span" }, { name: "status-details", selector: ".status-bar__details" }, { name: "zoom-indicator", selector: '[data-testid="zoom-indicator"]' }, { name: "status-detail", selector: ".status-bar__details > span" }, { name: "status-usage", selector: ".status-bar__usage" }, { name: "usage-summary", selector: '[data-testid="usage-summary"]' }, { name: "usage-unavailable", selector: '[data-testid="usage-summary"] > span:only-child' }, { name: "usage-account", selector: '[data-testid="usage-summary"] > span.flex' }, { name: "usage-account-name", selector: '[data-testid="usage-summary"] > span.flex > span:first-child' }, { name: "usage-window", selector: '[data-testid="usage-summary"] > span.flex > span:not(:first-child)' }, { name: "status-connection", selector: '[data-testid="status-connection"]' }, { name: "status-connection-glyph", selector: '[data-testid="status-connection"] > svg' }], navigator: [{ name: "navigator-scrim", selector: "body > div.fixed.inset-0" }, { name: "navigator-panel", selector: '[data-testid="navigator"]' }, { name: "navigator-input", selector: '[data-testid="navigator-input"]' }, { name: "navigator-chips", selector: '[data-testid="navigator"] > div:nth-child(2)' }, { name: "navigator-chip", selector: '[data-testid^="navigator-filter-"]', key: { self: !0, attr: "data-testid", strip: "navigator-filter-" } }, { name: "navigator-list", selector: '[data-testid="navigator"] > div:nth-child(3)' }, { name: "navigator-notice", selector: '[data-testid="navigator"] > div:nth-child(3) > p[role]' }, { name: "navigator-empty", selector: '[data-testid="navigator"] div.text-center' }, { name: "navigator-command", selector: '[data-testid^="navigator-command-"]', key: { self: !0, attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-title", selector: '[data-testid^="navigator-command-"] > span:first-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-detail", selector: '[data-testid^="navigator-command-"] > span:last-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-row", selector: '[data-testid^="navigator-row-"]', key: { self: !0, attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-dot", selector: '[data-testid^="navigator-row-"] > :first-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-title", selector: '[data-testid^="navigator-row-"] > span:nth-child(2)', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-detail", selector: '[data-testid^="navigator-row-"] > span:last-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-note", selector: '[data-testid="navigator"] > p:last-child' }], "pane-menu": [{ name: "pane-menu", selector: '[data-testid="pane-context-menu"]' }, { name: "pane-menu-item", selector: '[data-testid="pane-context-menu"] > button', key: { self: !0, attr: "data-testid", strip: "pane-menu-" } }, { name: "pane-menu-divider", selector: '[data-testid="pane-context-menu"] > div.h-px' }, { name: "pane-menu-rename-row", selector: '[data-testid="pane-context-menu"] > div.flex' }, { name: "pane-menu-rename-input", selector: '[data-testid="pane-menu-rename-input"]' }, { name: "pane-menu-rename-confirm", selector: '[data-testid="pane-menu-rename-confirm"]' }], confirm: [{ name: "confirm-scrim", selector: "body > div.fixed.inset-0" }, { name: "confirm-panel", selector: '[data-testid="confirm-dialog"]' }, { name: "confirm-message", selector: ".confirm-dialog__message" }, { name: "confirm-extra", selector: '[data-testid="confirm-dialog"] > :not(.confirm-dialog__message):not(div.flex)' }, { name: "confirm-buttons", selector: '[data-testid="confirm-dialog"] > div.flex' }, { name: "close-guard-stop-sub-sessions", selector: '[data-testid="close-guard-stop-sub-sessions"]' }, { name: "confirm-cancel", selector: '[data-testid="confirm-cancel"]' }, { name: "confirm-accept", selector: '[data-testid="confirm-accept"]' }], dialog: [{ name: "dialog-scrim", selector: "body > div.fixed.inset-0" }, { name: "dialog-panel", selector: '[data-testid="file-name-dialog"]' }, { name: "dialog-title", selector: '[data-testid="file-name-dialog"] > h2' }, { name: "dialog-input", selector: '[data-testid="file-name-input"]' }, { name: "dialog-hint", selector: '[data-testid="file-name-dialog"] > p:not([role])' }, { name: "dialog-error", selector: '[data-testid="file-name-dialog"] > p[role="alert"]' }, { name: "dialog-buttons", selector: '[data-testid="file-name-dialog"] > div.flex' }, { name: "dialog-cancel", selector: '[data-testid="file-name-dialog"] > div.flex > button:first-child' }, { name: "dialog-confirm", selector: '[data-testid="file-name-confirm"]' }], toast: [{ name: "toast-stack", selector: '[data-testid="toast"]' }, { name: "toast-card", selector: '[data-testid="toast"] .animate-toast-in' }, { name: "toast-open", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"])' }, { name: "toast-mark", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > :first-child' }, { name: "toast-heading", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:first-child' }, { name: "toast-detail", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:nth-child(2)' }, { name: "toast-dismiss", selector: '[data-testid^="toast-dismiss-"]' }, { name: "toast-dismiss-glyph", selector: '[data-testid^="toast-dismiss-"] > svg' }], "pane-header": [{ name: "pane-header", selector: '[data-testid^="pane-header-"]', key: { self: !0, attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid])', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon-glyph", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid]) > *', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-name", selector: '[data-testid^="pane-header-"] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state", selector: '[data-testid^="pane-header-"] > span.flex[title]', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-dot", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.rounded-full', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-word", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-controls", selector: '[data-testid^="tile-controls-"]', key: { self: !0, attr: "data-testid", strip: "tile-controls-" } }, { name: "pane-expand", selector: '[data-testid^="tile-expand-"]', key: { self: !0, attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-expand-glyph", selector: '[data-testid^="tile-expand-"] > svg', key: { closest: '[data-testid^="tile-expand-"]', attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-close", selector: '[data-testid^="tile-close-"]', key: { self: !0, attr: "data-testid", strip: "tile-close-" } }, { name: "pane-close-glyph", selector: '[data-testid^="tile-close-"] > svg', key: { closest: '[data-testid^="tile-close-"]', attr: "data-testid", strip: "tile-close-" } }, { name: "pane-corner", selector: "div.pointer-events-auto.absolute" }], "new-session": [{ name: "launcher", selector: ".new-session-popover" }, { name: "launcher-filter", selector: '[data-testid="new-tab-filter"]' }, { name: "launcher-list", selector: "#new-tab-launcher-list" }, { name: "launcher-option", selector: '[role="option"]', key: { self: !0, attr: "data-testid" } }, { name: "launcher-option-icon", selector: '[role="option"] > :first-child:not(span.flex-1):not(kbd)', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-label", selector: '[role="option"] > span.flex-1', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-key", selector: '[role="option"] > kbd', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-note", selector: ".new-session-popover p[role]" }, { name: "agent-select", selector: '[data-testid="new-session-popover-agent"]' }, { name: "agent-manage", selector: ".new-session-popover > div:first-child > button:not([data-testid])" }, { name: "project-option", selector: '[data-testid^="project-option-"]', key: { self: !0, attr: "data-testid", strip: "project-option-" } }, { name: "project-option-name", selector: '[data-testid^="project-option-"]', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" }, textRange: !0 }, { name: "project-option-path", selector: '[data-testid^="project-option-"] > span', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" } }], "tab-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }, { name: "tab-menu-rename-form", selector: '[data-testid="tab-split-menu"] > form' }, { name: "tab-menu-rename-input", selector: '[data-testid="tab-menu-rename-input"]' }, { name: "tab-menu-rename-save", selector: '[data-testid="tab-split-menu"] > form > button' }], select: [{ name: "select-field", selector: '[data-testid="select-demo"]' }, { name: "select-field-label", selector: '[data-testid="select-demo"] > span.truncate' }, { name: "select-chevron", selector: '[data-testid="select-demo"] > svg' }, { name: "select-list", selector: '[role="listbox"]' }, { name: "select-option", selector: '[role="listbox"] > [role="option"]', key: { self: !0, attr: "data-value" } }, { name: "select-option-label", selector: '[role="listbox"] > [role="option"] > span.truncate', key: { closest: '[role="option"]', attr: "data-value" } }, { name: "select-option-check", selector: '[role="listbox"] > [role="option"] > span[aria-hidden]', key: { closest: '[role="option"]', attr: "data-value" } }], "keybind-help": [{ name: "keybind-help-scrim", selector: "body > div.fixed.inset-0" }, { name: "keybind-help-panel", selector: '[data-testid="keybind-help"]' }, { name: "keybind-help-header", selector: '[data-testid="keybind-help"] > div:first-child' }, { name: "keybind-help-title", selector: '[data-testid="keybind-help"] h2' }, { name: "keybind-help-close", selector: '[aria-label="Close keybind help"]' }, { name: "keybind-help-close-glyph", selector: '[aria-label="Close keybind help"] > svg' }, { name: "keybind-help-search", selector: '[data-testid="keybind-help-search"]' }, { name: "keybind-help-list", selector: '[data-testid="keybind-help"] > div:last-child' }, { name: "keybind-help-empty", selector: '[data-testid="keybind-help"] div.text-center' }, { name: "keybind-help-group", selector: '[data-testid="keybind-help"] section' }, { name: "keybind-help-group-title", selector: '[data-testid="keybind-help"] section > h3' }, { name: "keybind-help-row", selector: '[data-testid="keybind-help"] li' }, { name: "keybind-help-keys", selector: '[data-testid="keybind-help"] li > kbd' }, { name: "keybind-help-description", selector: '[data-testid="keybind-help"] li > span' }], launcher: [{ name: "launcher-scrim", selector: "body > div.fixed.inset-0" }, { name: "launcher-panel", selector: '[data-testid="new-session-dialog"]' }, { name: "launcher-title", selector: '[data-testid="new-session-dialog"] > p' }, { name: "launcher-filter", selector: '[data-testid="new-session-filter"]' }, { name: "launcher-list", selector: "#new-session-list" }, { name: "launcher-row", selector: '[data-testid^="new-session-row-"]', key: { self: !0, attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-icon", selector: '[data-testid^="new-session-row-"] > :first-child:not(span):not(kbd)', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-label", selector: '[data-testid^="new-session-row-"] > span.shrink-0', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-detail", selector: '[data-testid^="new-session-row-"] > span.ml-auto', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-key", selector: '[data-testid^="new-session-row-"] > kbd', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-note", selector: "#new-session-list > p" }], "session-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }], "tab-drag": [{ name: "tab-drag-layer", selector: '[data-testid="tab-drag-layer"]' }, { name: "tab-drag-pane", selector: '[data-testid="tab-drag-layer"] > div.bg-surface-1\\/30' }, { name: "tab-drop-zone", selector: '[data-testid="tab-drop-zone"]', key: { self: !0, attr: "data-zone" } }, { name: "tab-drop-label", selector: '[data-testid="tab-drop-zone"] > span' }, { name: "tab-drag-ghost", selector: '[data-testid="tab-drag-ghost"]' }], start: [{ name: "start-panel", selector: '[data-testid="no-session-panel"], [data-testid="cli-start-panel"]' }, { name: "start-column", selector: '[data-testid$="-panel"] > div' }, { name: "start-logo", selector: '[data-testid="no-session-panel"] img' }, { name: "start-name", selector: '[data-testid$="-panel"] h1, [data-testid="no-session-panel"] h1, [data-testid="no-session-panel"] h2' }, { name: "start-hint", selector: '[data-testid$="-panel"] p' }, { name: "start-target", selector: '[data-testid="workspace-start-target"], [data-testid="cli-start-target"]' }, { name: "start-action", selector: '[data-testid="home-add-project"], [data-testid="no-session-create"], [data-testid^="workspace-start-"]:not([data-testid="workspace-start-target"]), [data-testid^="cli-start-agent-"]', key: { self: !0, attr: "data-testid" } }, { name: "start-status", selector: '[role="status"], [role="alert"]' }, { name: "start-status-action", selector: '[role="status"] > button, [role="alert"] > button' }, { name: "start-link", selector: '[data-testid$="-panel"] button.text-subtext-0' }, { name: "start-shortcut-row", selector: '[data-testid="no-session-panel"] dl > div' }, { name: "start-shortcut-label", selector: '[data-testid="no-session-panel"] dl dt' }, { name: "start-shortcut-key", selector: '[data-testid="no-session-panel"] dl kbd' }], "folder-browser": [{ name: "folder-browser", selector: '[data-testid="dir-browser"]' }, { name: "folder-browser-mode-toggle", selector: '[data-testid="dir-browser-mode-toggle"]' }, { name: "folder-browser-up", selector: '[data-testid="dir-browser-up"]' }, { name: "folder-browser-crumbs", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1' }, { name: "folder-browser-crumb", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1 button' }, { name: "folder-browser-filter", selector: '[data-testid="dir-browser-filter"]' }, { name: "folder-browser-list", selector: '[data-testid="dir-browser"] div.overflow-y-auto' }, { name: "folder-browser-entry", selector: '[data-testid^="dir-browser-entry-"]', key: { self: !0, attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-entry-name", selector: '[data-testid^="dir-browser-entry-"] > span:first-child', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-git", selector: '[data-testid^="dir-browser-entry-"] > span:last-child:not(:first-child)', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-note", selector: '[data-testid="dir-browser"] div.overflow-y-auto > div' }, { name: "folder-browser-use", selector: '[data-testid="dir-browser-use"]' }, { name: "folder-browser-path-input", selector: '[data-testid="project-path-input"]' }], instructions: [{ name: "instructions-scrim", selector: "body > div.fixed.inset-0" }, { name: "instructions-panel", selector: '[data-testid="instructions-dialog"]' }, { name: "instructions-title", selector: '[data-testid="instructions-dialog"] > h2' }, { name: "instructions-intro", selector: '[data-testid="instructions-dialog"] > p' }, { name: "instructions-label", selector: '[data-testid="instructions-dialog"] > label > span:first-child' }, { name: "instructions-count", selector: '[data-testid="instructions-count"]' }, { name: "instructions-text", selector: '[data-testid="instructions-text"]' }, { name: "instructions-folders", selector: '[data-testid="instructions-folders"]' }, { name: "instructions-error", selector: '[data-testid="instructions-error"]' }, { name: "instructions-cancel", selector: '[data-testid="instructions-dialog"] > div.flex.justify-end > button:first-child' }, { name: "instructions-save", selector: '[data-testid="instructions-save"]' }], memory: [{ name: "memory-scrim", selector: "body > div.fixed.inset-0", key: { self: !0, attr: "data-testid" } }, { name: "memory-panel", selector: '[data-testid="memory-dialog"]' }, { name: "memory-title", selector: '[data-testid="memory-dialog"] > h2' }, { name: "memory-intro", selector: '[data-testid="memory-dialog"] > p' }, { name: "memory-caps", selector: '[data-testid="memory-caps"]' }, { name: "memory-new", selector: '[data-testid="memory-new"]' }, { name: "memory-enabled", selector: '[data-testid="memory-enabled"]' }, { name: "memory-enabled-label", selector: '[data-testid="memory-dialog"] > label.flex > span' }, { name: "memory-note", selector: '[data-testid="memory-dialog"] > span.text-subtext-0' }, { name: "memory-row", selector: '[data-testid^="memory-row-"]', key: { self: !0, attr: "data-testid", strip: "memory-row-" } }, { name: "memory-open", selector: '[data-testid^="memory-open-"]', key: { self: !0, attr: "data-testid", strip: "memory-open-" } }, { name: "memory-file-title", selector: '[data-testid^="memory-row-"] button > span:first-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-summary", selector: '[data-testid^="memory-row-"] button > span.truncate', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-meta", selector: '[data-testid^="memory-row-"] button > span:last-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-delete", selector: '[data-testid^="memory-delete-"]', key: { self: !0, attr: "data-testid", strip: "memory-delete-" } }, { name: "memory-error", selector: '[data-testid="memory-error"]' }, { name: "memory-close", selector: '[data-testid="memory-dialog"] > div.flex.justify-end > button' }, { name: "memory-file-name", selector: '[data-testid="memory-file-name"]' }, { name: "memory-name", selector: '[data-testid="memory-name"]' }, { name: "memory-count", selector: '[data-testid="memory-count"]' }, { name: "memory-text", selector: '[data-testid="memory-text"]' }, { name: "memory-conflict", selector: '[data-testid="memory-conflict"]' }, { name: "memory-reload", selector: '[data-testid="memory-reload"]' }, { name: "memory-back", selector: '[data-testid="memory-back"]' }, { name: "memory-save", selector: '[data-testid="memory-save"]' }, { name: "memory-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "memory-confirm-message", selector: ".confirm-dialog__message" }], worktree: [{ name: "worktree-plus", selector: '[data-testid^="worktree-menu-"]' }, { name: "worktree-popover", selector: '[role="dialog"][aria-label="Git worktrees"]' }, { name: "worktree-heading", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:first-child' }, { name: "worktree-project", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:last-child' }, { name: "worktree-list", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto' }, { name: "worktree-note", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto > div:not(.worktree-menu__entry)' }, { name: "worktree-entry", selector: '[data-testid^="worktree-entry-"]', key: { self: !0, attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-branch", selector: ".worktree-menu__entry-branch", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-badge", selector: '[data-testid^="worktree-entry-"] .worktree-menu__entry-branch > span', key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-path", selector: ".worktree-menu__entry-path", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-open", selector: '[data-testid^="worktree-open-"]', key: { self: !0, attr: "data-testid", strip: "worktree-open-" } }, { name: "worktree-remove", selector: '[data-testid^="worktree-remove-"]', key: { self: !0, attr: "data-testid", strip: "worktree-remove-" } }, { name: "worktree-error", selector: '[data-testid="worktree-error"]' }, { name: "worktree-new", selector: '[data-testid="worktree-new"]' }, { name: "worktree-name-input", selector: '[data-testid="worktree-name-input"]' }, { name: "worktree-start-input", selector: '[data-testid="worktree-start-input"]' }, { name: "worktree-branch-input", selector: '[data-testid="worktree-branch-input"]' }, { name: "worktree-parent-select", selector: '[data-testid="worktree-parent-select"]' }, { name: "worktree-new-branch", selector: '[data-testid="worktree-new-branch"]' }, { name: "worktree-path-input", selector: '[data-testid="worktree-path-input"]' }, { name: "worktree-agent-select", selector: '[data-testid="worktree-agent-select"]' }, { name: "worktree-create-cancel", selector: '[data-testid="worktree-create-cancel"]' }, { name: "worktree-create-submit", selector: '[data-testid="worktree-create-submit"]' }, { name: "worktree-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "worktree-confirm-message", selector: ".confirm-dialog__message" }, { name: "worktree-confirm-accept", selector: '[data-testid="confirm-accept"]' }, { name: "worktree-confirm-cancel", selector: '[data-testid="confirm-cancel"]' }], "terminal-search": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "term-search", selector: '[data-testid="term-search"]' }, { name: "term-search-input", selector: '[data-testid="term-search-input"]' }, { name: "term-search-button", selector: '[data-testid="term-search"] > button', key: { self: !0, attr: "title" } }], "agent-control": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "agent-control-chip", selector: '[data-testid="agent-control-chip"]' }, { name: "agent-control-label", selector: '[data-testid="agent-control-chip"] > span' }, { name: "agent-control-button", selector: '[data-testid="agent-control-chip"] > button' }, { name: "agent-control-error", selector: ".terminal__cli-error" }, { name: "agent-control-ended", selector: ".terminal__exited", key: { self: !0, attr: "data-testid" } }, { name: "agent-control-ended-text", selector: ".terminal__exited-text" }, { name: "agent-control-ended-button", selector: ".terminal__exited-actions > button", key: { self: !0, attr: "data-testid" } }], "phone-size": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "phone-size-notice", selector: '[data-testid="phone-size-notice"]' }, { name: "phone-size-chip", selector: '[data-testid="phone-size-chip"]' }, { name: "phone-size-heading", selector: '[data-testid="phone-size-notice"] span.font-semibold' }, { name: "phone-size-text", selector: '[data-testid="phone-size-notice"] span:not(.font-semibold)' }, { name: "phone-size-fold", selector: '[aria-label="Keep phone size and hide this"]' }, { name: "phone-size-button", selector: '[data-testid="phone-size-notice"] div.flex.flex-wrap > button, [data-testid="phone-size-chip"] > button' }], window: [{ name: "sidebar-card", selector: '[data-testid="sidebar-card"]' }, { name: "main-card", selector: '[data-testid="main-card"]' }, { name: "tools-card", selector: '[data-testid="tools-card"]' }, { name: "sidebar-toggle", selector: '[data-testid="sidebar-collapse-toggle"]' }, { name: "drawer-toggle", selector: '[data-testid="workspace-tools-toggle"]' }, { name: "resize-sidebar", selector: '[data-testid="resize-sidebar"]' }, { name: "resize-tools", selector: '[data-testid="resize-tools"]' }, { name: "tools-tab", selector: 'nav[aria-label="Files, Git and Browser"] > button' }, { name: "status-bar", selector: "footer.status-bar" }], settings: [{ name: "settings-modal", selector: '[data-testid="settings-modal"]' }, { name: "settings-nav-card", selector: '[data-testid="settings-modal"] > nav' }, { name: "settings-close", selector: '[data-testid="settings-close"]' }, { name: "settings-nav", selector: 'nav [data-testid^="settings-nav-"]', key: { self: !0, attr: "data-testid", strip: "settings-nav-" } }, { name: "settings-main-card", selector: '[data-testid="settings-modal"] > main' }, { name: "settings-search", selector: '[data-testid="settings-search"]' }, { name: "settings-title", selector: '[data-testid="settings-modal"] > main h1' }, { name: "settings-body", selector: '[data-testid="settings-modal"] .settings-modal__body' }, { name: "settings-group-title", selector: '[data-testid="settings-modal"] > main h3' }, { name: "settings-group-card", selector: '[data-testid="settings-modal"] > main section > div.rounded-ui' }, { name: "settings-row", selector: '[data-testid="settings-modal"] [data-setting-row]' }, { name: "settings-row-title", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:first-child' }, { name: "settings-row-description", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:nth-child(2)' }, { name: "settings-result-title", selector: '[data-testid^="settings-result-"] > h2' }], files: [{ name: "files-explorer", selector: '[data-testid="workspace-files-view"]' }, { name: "files-tree", selector: '[data-testid="workspace-file-tree-scroll"]' }, { name: "files-refresh", selector: '[aria-label="Refresh file tree"]' }, { name: "files-entry", selector: '[data-testid^="workspace-file-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-icon", selector: '[data-testid^="workspace-file-entry-"] > svg[data-file-icon]', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-name", selector: '[data-testid^="workspace-file-entry-"] > span.flex-1', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-pane", selector: '[data-testid="workspace-file-pane"]' }, { name: "files-file-title", selector: ".workspace-files__file-title > span:first-child" }, { name: "files-dirty", selector: '.workspace-files__file-title > span[title="Unsaved changes"]' }, { name: "files-ask-agent", selector: '[data-testid="workspace-file-ask-agent"]' }, { name: "files-ask-agent-label", selector: '[data-testid="workspace-file-ask-agent"]', textRange: !0 }, { name: "files-save", selector: ".workspace-files__save" }, { name: "files-markdown-view", selector: '[aria-label="Markdown view"]' }, { name: "files-markdown-preview-button", selector: '[aria-label="Markdown view"] > button:last-child' }, { name: "files-markdown-preview", selector: '[data-testid="workspace-markdown-preview"]' }, { name: "files-conflict", selector: '[data-testid="workspace-file-conflict"]' }, { name: "files-conflict-title", selector: '[data-testid="workspace-file-conflict"] > strong' }, { name: "files-conflict-action", selector: '[data-testid="workspace-file-conflict"] button' }, { name: "files-editor", selector: '[data-testid="workspace-file-editor-area"]' }, { name: "editor-text", selector: '[data-testid="workspace-file-editor-area"] .cm-scroller' }, { name: "files-asset", selector: '[data-testid="workspace-file-asset"]' }, { name: "files-asset-header", selector: '[data-testid="workspace-file-asset"] > header' }, { name: "files-asset-title", selector: '[data-testid="workspace-file-asset"] > header > strong' }, { name: "files-image-viewer", selector: '[data-testid="workspace-image-viewer"]' }, { name: "files-image-toolbar", selector: '[data-testid="workspace-image-viewer"] > [role="toolbar"]' }, { name: "files-image-status", selector: '[data-testid="workspace-image-info"]' }], review: [{ name: "review-root", selector: '[data-testid="workspace-git-review"]' }, { name: "git-refresh", selector: '[data-testid="git-refresh"]' }, { name: "git-header", selector: '[data-testid="git-header"]' }, { name: "git-status-pill", selector: '[data-testid="git-status-pill"]' }, { name: "git-open-tab", selector: '[data-testid="git-open-tab"]' }, { name: "git-toolbar", selector: '[data-testid="git-toolbar"]' }, { name: "git-diff-target", selector: '[data-testid="git-diff-target"]' }, { name: "git-turn-session", selector: '[data-testid="git-turn-session"]' }, { name: "git-status", selector: '[data-testid="git-status"]' }, { name: "git-change", selector: '[data-testid^="git-change-"]', key: { self: !0, attr: "data-testid", strip: "git-change-" } }, { name: "git-dir", selector: '[data-testid^="git-dir-"]', key: { self: !0, attr: "data-testid", strip: "git-dir-" } }, { name: "git-rail-toggle", selector: '[data-testid="git-rail-toggle"]' }, { name: "git-changes", selector: '[role="tree"][aria-label="Changed paths"]' }, { name: "git-diff", selector: '[data-testid="git-diff"]' }, { name: "git-diff-empty", selector: '[data-testid="git-diff-empty"]' }, { name: "git-file-header", selector: '[data-testid="git-diff"] article > header' }, { name: "git-hunk-header", selector: '[data-testid="git-diff"] section > div:first-child' }, { name: "git-diff-line", selector: '[data-testid="git-diff-line"]' }, { name: "git-line-comments", selector: '[data-testid="git-line-comments"]' }, { name: "git-comment-composer", selector: '[data-testid="git-comment-composer"]' }], chat: [{ name: "chat-root", selector: '[data-testid="native-cli-chat"]' }, { name: "chat-list", selector: ".chat__list" }, { name: "chat-empty", selector: ".chat__list > div > p" }, { name: "chat-user", selector: ".message--user" }, { name: "chat-assistant", selector: ".message--assistant" }, { name: "chat-markdown", selector: '[data-testid="chat-markdown"]' }, { name: "chat-run", selector: '[data-testid="native-cli-run"]' }, { name: "chat-run-summary", selector: '[data-testid="native-cli-run"] > summary' }, { name: "chat-run-label", selector: '[data-testid="native-cli-run"] > summary', textRange: !0 }, { name: "chat-run-step", selector: '[data-testid="native-cli-run"] [data-native-step]' }, { name: "chat-diff-card", selector: '[data-testid="native-cli-diff-card"]' }, { name: "chat-diff-toggle", selector: '[data-testid="native-cli-diff-card"] button[aria-expanded]' }, { name: "chat-diff-rows", selector: '[data-testid="native-cli-diff-rows"]' }, { name: "chat-diff-row", selector: '[data-testid="native-cli-diff-rows"] > div' }, { name: "chat-turn-rollup", selector: '[data-testid="native-cli-turn-rollup"]' }, { name: "chat-changed-files", selector: '[data-testid="native-cli-changed-files"]' }, { name: "chat-changed-file", selector: '[data-testid="native-cli-changed-files"] summary' }, { name: "chat-now", selector: '[data-testid="native-cli-now"]' }, { name: "chat-working", selector: '[data-testid="native-cli-working"]' }, { name: "chat-request", selector: '[data-testid="native-cli-request"]' }, { name: "chat-request-detail", selector: '[data-testid="native-cli-request-detail"]' }, { name: "chat-request-option", selector: '[data-testid^="native-cli-request-option-"]', key: { self: !0, attr: "data-testid", strip: "native-cli-request-option-" } }, { name: "chat-outbox", selector: "[data-native-outbox]" }, { name: "chat-sender-card", selector: '[data-testid="native-cli-sender-card"]' }, { name: "chat-sender-title", selector: '[data-testid="native-cli-sender-title"]' }, { name: "chat-sender-preview", selector: '[data-testid="native-cli-sender-preview"]' }, { name: "chat-sender-body", selector: '[data-testid="native-cli-sender-body"]' }, { name: "chat-rail", selector: '[data-testid="native-cli-rail"]' }, { name: "chat-rail-tick", selector: '[data-testid="native-cli-rail"] > button' }, { name: "chat-find", selector: '[data-testid="native-cli-find"]' }, { name: "chat-find-field", selector: '[aria-label="Find in chat"]' }, { name: "chat-find-count", selector: '[data-testid="native-cli-find-count"]' }, { name: "chat-chips", selector: '[data-testid="native-cli-chips"]' }, { name: "chat-tasks", selector: '[data-testid="native-cli-tasks"]' }, { name: "chat-tasks-chip", selector: '[data-testid="native-cli-tasks-chip"]' }, { name: "chat-decisions-chip", selector: '[data-testid="native-cli-decisions-chip"]' }, { name: "chat-control-bar", selector: '[data-testid="native-cli-control-bar"]' }, { name: "chat-composer-box", selector: ".chat__input" }, { name: "chat-composer", selector: '[data-testid="native-cli-composer"]' }, { name: "chat-add", selector: '[data-testid="native-cli-add"]' }, { name: "chat-add-menu", selector: '[role="menu"][aria-label="Add to message"]' }, { name: "chat-add-item", selector: '[role="menu"][aria-label="Add to message"] > button', key: { self: !0, attr: "data-testid", strip: "native-cli-add-" } }, { name: "chat-folder", selector: '[data-testid="native-cli-folder"]' }, { name: "chat-mode", selector: '[data-testid="native-cli-permission-mode"]' }, { name: "chat-model", selector: ".native-cli-chat__model" }, { name: "chat-context", selector: '[data-testid="native-cli-context"]' }, { name: "chat-send", selector: '.chat__input button[type="submit"]' }, { name: "chat-menu", selector: '[data-testid="native-cli-menu"]' }, { name: "chat-menu-option", selector: '[data-testid="native-cli-menu"] > [role="option"]' }] };
export {
  p_ as NAMED_ELEMENTS,
  Tb as React,
  dv as SCHEMA,
  f_ as SCROLL_AREAS,
  d_ as STYLE_KEYS,
  m_ as describeToGpui,
  s_ as jsxRuntime,
  o_ as mount,
  c_ as reactDom,
  u_ as sdk
};
