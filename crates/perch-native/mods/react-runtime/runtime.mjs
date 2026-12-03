function Vc(n, a) {
  for (var r = 0; r < a.length; r++) {
    const s = a[r];
    if (typeof s != "string" && !Array.isArray(s)) {
      for (const i in s)
        if (i !== "default" && !(i in n)) {
          const c = Object.getOwnPropertyDescriptor(s, i);
          c && Object.defineProperty(n, i, c.get ? c : {
            enumerable: !0,
            get: () => s[i]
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
class ge extends Error {
}
const Eb = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active", "disabled", "enabled", "checked"]), Nb = /* @__PURE__ */ new Set(["not", "is", "where", "has", "nth-child"]), zb = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "root", ...Eb]);
function pc(n) {
  return n.replace(/\\(?:([0-9a-fA-F]{1,6})\s?|([\s\S]))/g, (a, r, s) => r ? String.fromCodePoint(parseInt(r, 16)) : s);
}
function ar(n, a) {
  let r = a;
  for (; r < n.length; ) {
    const s = n[r];
    if (s === "\\") {
      r += 2;
      continue;
    }
    if (/[A-Za-z0-9_\- -￿]/.test(s)) {
      r++;
      continue;
    }
    break;
  }
  if (r === a) throw new ge(`expected a name at ${a} in ${JSON.stringify(n)}`);
  return [pc(n.slice(a, r)), r];
}
function Tb(n, a) {
  let r = 1;
  for (let s = a; s < n.length; s++) {
    const i = n[s];
    if (i === "\\") {
      s++;
      continue;
    }
    if (i === '"' || i === "'") {
      if (s = n.indexOf(i, s + 1), s < 0) break;
      continue;
    }
    if (i === "(") r++;
    else if (i === ")" && --r === 0) return s;
  }
  throw new ge(`unbalanced parenthesis in ${JSON.stringify(n)}`);
}
function Qc(n) {
  const a = [];
  let r = 0, s = 0;
  for (let i = 0; i < n.length; i++) {
    const c = n[i];
    if (c === "\\") {
      i++;
      continue;
    }
    if (c === '"' || c === "'") {
      if (i = n.indexOf(c, i + 1), i < 0) break;
      continue;
    }
    c === "(" || c === "[" ? r++ : c === ")" || c === "]" ? r-- : c === "," && r === 0 && (a.push(n.slice(s, i).trim()), s = i + 1);
  }
  return a.push(n.slice(s).trim()), a.filter(Boolean);
}
function Cb(n, a) {
  const r = { tag: null, id: null, classes: [], attrs: [], pseudos: [], pseudoElement: null };
  let s = !1;
  for (; a < n.length; ) {
    const i = n[a];
    if (i === "*") {
      r.tag = "*", a++, s = !0;
      continue;
    }
    if (i === ".") {
      const [c, d] = ar(n, a + 1);
      r.classes.push(c), a = d, s = !0;
      continue;
    }
    if (i === "#") {
      const [c, d] = ar(n, a + 1);
      r.id = c, a = d, s = !0;
      continue;
    }
    if (i === "[") {
      const c = n.indexOf("]", a);
      if (c < 0) throw new ge(`unclosed [ in ${JSON.stringify(n)}`);
      const d = n.slice(a + 1, c).trim(), u = /^([^\s~^$*|=]+)\s*(?:([~^$*|]?=)\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^\s"'\]]+)))?\s*(i)?$/.exec(d);
      if (!u) throw new ge(`cannot read the attribute selector [${d}]`);
      const p = u[3] ?? u[4] ?? u[5];
      r.attrs.push({ name: pc(u[1]).toLowerCase(), op: u[2] ?? null, value: p === void 0 ? null : pc(p) }), a = c + 1, s = !0;
      continue;
    }
    if (i === ":") {
      if (n[a + 1] === ":") {
        const [p, b] = ar(n, a + 2), v = p.toLowerCase();
        if (v !== "before" && v !== "after") throw new ge(`::${v} is not supported`);
        if (r.pseudoElement = v, a = b, s = !0, a < n.length && !/[\s>]/.test(n[a])) throw new ge(`nothing may follow ::${v} in ${JSON.stringify(n)}`);
        break;
      }
      const [c, d] = ar(n, a + 1);
      a = d;
      const u = c.toLowerCase();
      if ((u === "before" || u === "after") && n[a] !== "(") {
        if (r.pseudoElement = u, s = !0, a < n.length && !/[\s>]/.test(n[a])) throw new ge(`nothing may follow :${u} in ${JSON.stringify(n)}`);
        break;
      }
      if (n[a] === "(") {
        if (!Nb.has(u)) throw new ge(`:${u}() is not supported`);
        const p = Tb(n, a + 1), b = n.slice(a + 1, p).trim();
        if (a = p + 1, u === "nth-child") {
          if (!/^\d+$/.test(b)) throw new ge(`:nth-child(${b}) is not supported (only a number)`);
          r.pseudos.push({ name: u, n: Number(b) });
        } else {
          const v = Qc(b).map(Xc);
          if (u === "has" && v.some((h) => h.length !== 1)) throw new ge(`:has(${b}) is not supported (only a compound selector)`);
          r.pseudos.push({ name: u, list: v });
        }
      } else {
        if (!zb.has(u)) throw new ge(`:${u} is not supported`);
        r.pseudos.push({ name: u });
      }
      s = !0;
      continue;
    }
    if (/[A-Za-z_\-\\]/.test(i) && !s) {
      const [c, d] = ar(n, a);
      r.tag = c.toLowerCase(), a = d, s = !0;
      continue;
    }
    break;
  }
  if (!s) throw new ge(`empty compound selector at ${a} in ${JSON.stringify(n)}`);
  return [r, a];
}
function Xc(n) {
  const a = [];
  let r = 0, s = null;
  for (n = n.trim(); r < n.length; ) {
    const [i, c] = Cb(n, r);
    if (a.at(-1)?.compound.pseudoElement) throw new ge(`::${a.at(-1).compound.pseudoElement} must end ${JSON.stringify(n)}`);
    a.push({ compound: i, combinator: s }), r = c;
    let d = !1;
    for (; n[r] === " " || n[r] === `
` || n[r] === "	"; )
      r++, d = !0;
    if (r >= n.length) break;
    const u = n[r];
    if (u === ">")
      for (s = ">", r++; n[r] === " "; ) r++;
    else {
      if (u === "+" || u === "~") throw new ge(`the ${u} combinator is not supported`);
      if (d) s = " ";
      else throw new ge(`unexpected ${JSON.stringify(u)} in ${JSON.stringify(n)}`);
    }
  }
  if (!a.length) throw new ge("empty selector");
  return a;
}
const Qf = /* @__PURE__ */ new Map();
function ci(n) {
  let a = Qf.get(n);
  return a || (a = Qc(n).map(Xc), Qf.set(n, a)), a;
}
function vp(n) {
  const a = [0, 0, 0], r = (s) => {
    a[0] += s[0], a[1] += s[1], a[2] += s[2];
  };
  for (const { compound: s } of n) {
    s.id && a[0]++, a[1] += s.classes.length + s.attrs.length, s.tag && s.tag !== "*" && a[2]++, s.pseudoElement && a[2]++;
    for (const i of s.pseudos)
      if (i.name !== "where")
        if (i.list) {
          const c = i.list.map(vp).sort((d, u) => u[0] - d[0] || u[1] - d[1] || u[2] - d[2])[0];
          r(c);
        } else a[1]++;
  }
  return a;
}
function Mb(n, { name: a, op: r, value: s }) {
  const i = n.getAttribute(a);
  if (i == null) return !1;
  if (r === null) return !0;
  switch (r) {
    case "=":
      return i === s;
    case "^=":
      return s !== "" && i.startsWith(s);
    case "$=":
      return s !== "" && i.endsWith(s);
    case "*=":
      return s !== "" && i.includes(s);
    case "~=":
      return i.split(/\s+/).includes(s);
    case "|=":
      return i === s || i.startsWith(`${s}-`);
    default:
      return !1;
  }
}
function Ts(n) {
  return n.parentElement ? n.parentElement.children : [n];
}
function yp(n, a) {
  for (const r of n.children) if (a(r) || yp(r, a)) return !0;
  return !1;
}
function xp(n, a, r, s) {
  if ((a.pseudoElement ?? null) !== (s ? r.pseudo ?? null : null) || a.tag && a.tag !== "*" && n.tagName !== a.tag || a.id && n.getAttribute("id") !== a.id) return !1;
  if (a.classes.length) {
    const i = n.classSet ?? new Set(n.classList ?? []);
    for (const c of a.classes) if (!i.has(c)) return !1;
  }
  for (const i of a.attrs) if (!Mb(n, i)) return !1;
  for (const i of a.pseudos)
    switch (i.name) {
      case "first-child":
        if (Ts(n)[0] !== n) return !1;
        break;
      case "only-child":
        if (Ts(n).length !== 1) return !1;
        break;
      case "last-child": {
        const c = Ts(n);
        if (c[c.length - 1] !== n) return !1;
        break;
      }
      case "nth-child":
        if (Ts(n).indexOf(n) !== i.n - 1) return !1;
        break;
      case "root":
        if (!n.isDocumentRoot) return !1;
        break;
      case "not":
        if (i.list.some((c) => vl(n, c, r, s))) return !1;
        break;
      case "has":
        if (n.watchesDescendants = !0, !i.list.some(([{ compound: c }]) => yp(n, (d) => xp(d, c, r, !1)))) return !1;
        break;
      case "is":
      case "where":
        if (!i.list.some((c) => vl(n, c, r, s))) return !1;
        break;
      default:
        if (!r.state || !r.state(n, i.name, s)) return !1;
    }
  return !0;
}
function vl(n, a, r, s = !0) {
  const i = (c, d, u) => {
    const { compound: p, combinator: b } = a[d];
    if (!xp(c, p, r, u)) return !1;
    if (d === 0) return !0;
    if (b === ">") return !!c.parentElement && i(c.parentElement, d - 1, !1);
    for (let v = c.parentElement; v; v = v.parentElement) if (i(v, d - 1, !1)) return !0;
    return !1;
  };
  return i(n, a.length - 1, s);
}
function jb(n, a, r = {}) {
  return (typeof a == "string" ? ci(a) : a).some((i) => vl(n, i, r));
}
function hc(n, a, r = {}) {
  return vl(n, a, r);
}
function vr(n, a, r = {}) {
  const s = ci(a), i = [], c = (d) => {
    for (const u of d.children)
      s.some((p) => vl(u, p, r)) && i.push(u), c(u);
  };
  return c(n), i;
}
function wp(n, a, r = {}) {
  const s = ci(a);
  for (let i = n; i; i = i.parentElement) if (s.some((c) => vl(i, c, r))) return i;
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
let Ab = 1;
class gc {
  constructor(a = 0, r = 0, s = 0, i = 0) {
    this.x = a, this.y = r, this.width = s, this.height = i;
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
class Zc {
  constructor() {
    this.listeners = [];
  }
  addEventListener(a, r, s) {
    const i = s === !0 || !!s?.capture;
    this.listeners.some((c) => c.type === a && c.listener === r && c.capture === i) || this.listeners.push({ type: a, listener: r, capture: i });
  }
  removeEventListener(a, r, s) {
    const i = s === !0 || !!s?.capture;
    this.listeners = this.listeners.filter((c) => !(c.type === a && c.listener === r && c.capture === i));
  }
}
let Ob = 0;
const Gs = () => ++Ob;
class ui {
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
class oe extends Zc {
  constructor(a, r = {}, s = null) {
    super(), this.nodeType = 1, this.id = `n${Ab++}`, this.tagName = a.toLowerCase(), this.props = r, this.childNodes = [], this.parentNode = null, this.ownerDocument = s, this.hidden = !1, this.state = { hover: !1, focus: !1, active: !1 }, this.bounds = null, this.version = 0, this.attrStamp = 0, this.stamp = 0;
  }
  /** Its props, attributes or state changed. */
  touch() {
    this.version++, this.attrStamp = Gs(), this.mark();
  }
  /** Its interaction `states` changed (`focus`, `hover`, ...): it is styled again, and what lies below it only when a
   * rule may read those states on it (`readsStateAbove`, given by the renderer). A focus moving into a long list
   * then restyles the few elements on its way, not every row that reads an ancestor's class. */
  touchState(a) {
    this.version++, (!vc || vc(this, a)) && (this.attrStamp = Gs()), this.mark();
  }
  /** Its subtree changed: it and its ancestors are described again (their styles are kept unless they changed). */
  mark() {
    const a = Gs();
    for (let r = this; r instanceof oe; r = r.parentNode) r.stamp = a;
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
    return this.parentNode instanceof oe ? this.parentNode : null;
  }
  get children() {
    return this.childNodes.filter((a) => a instanceof oe);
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
    for (const [r, s] of Object.entries(this.props))
      r.startsWith("data-") && s != null && s !== !1 && (a[r.slice(5).replace(/-([a-z])/g, (i, c) => c.toUpperCase())] = String(s));
    return a;
  }
  /** The DOM attribute React would write for `name`, or null. */
  getAttribute(a) {
    const r = this.props;
    if (a === "class") return this.className || null;
    if (a === "id") return r.id != null ? String(r.id) : null;
    if (a === "style") return null;
    if (a === "open" && this.tagName === "details") return this.open ? "" : null;
    const i = r[a === "for" ? "htmlFor" : a === "tabindex" ? "tabIndex" : a];
    return i == null || typeof i == "function" ? null : typeof i == "boolean" ? a.startsWith("aria-") || a.startsWith("data-") ? String(i) : i ? "" : null : String(i);
  }
  hasAttribute(a) {
    return this.getAttribute(a) !== null;
  }
  appendChild(a) {
    return a.parentNode && a.parentNode.removeChild(a), a.parentNode = this, this.childNodes.push(a), this.touchWatchers(), a;
  }
  insertBefore(a, r) {
    a.parentNode && a.parentNode.removeChild(a);
    const s = this.childNodes.indexOf(r);
    return a.parentNode = this, s < 0 ? this.childNodes.push(a) : this.childNodes.splice(s, 0, a), this.touchWatchers(), a;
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
    return jb(this, a);
  }
  closest(a) {
    return wp(this, a);
  }
  querySelectorAll(a) {
    return vr(this, a);
  }
  querySelector(a) {
    return vr(this, a)[0] ?? null;
  }
  /** Where the engine last laid this element out (`HostDocument.measure`); else, before its first layout, a box the
   * engine reported another way (the direct children of a scroll area, a pressed element); else a zero box. */
  getBoundingClientRect() {
    const a = this.ownerDocument?.measure?.(this) ?? this.ownerDocument?.itemBounds?.(this.id) ?? this.bounds;
    return a ? new gc(a.x, a.y, a.width, a.height) : new gc();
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
    const a = this, r = (d) => String(d).startsWith("--") ? String(d) : String(d).replace(/-([a-z])/g, (u, p) => p.toUpperCase()), s = (d) => {
      const u = a.props.style?.[d];
      return u == null || typeof u == "boolean" ? "" : typeof u == "number" && u !== 0 ? `${u}px` : String(u);
    }, i = (d) => a.inline && d in a.inline ? a.inline[d] : s(d), c = (d, u) => {
      const p = u == null ? "" : String(u);
      i(d) !== p && (a.inline ??= {}, p === s(d) ? delete a.inline[d] : a.inline[d] = p, a.touch(), a.ownerDocument?.restyled());
    };
    return this.styleView = new Proxy({}, {
      get: (d, u) => {
        if (typeof u == "string")
          return u === "setProperty" ? (p, b) => c(r(p), b) : u === "removeProperty" ? (p) => {
            const b = i(r(p));
            return c(r(p), ""), b;
          } : u === "getPropertyValue" ? (p) => i(r(p)) : i(u);
      },
      set: (d, u, p) => (typeof u == "string" && c(u, p), !0)
    }), this.styleView;
  }
  /** What the cascade reads as this element's inline style: its props' `style` under what was written to `style`. */
  get inlineStyle() {
    return this.inline ? { ...this.props.style, ...this.inline } : this.props.style;
  }
  /** This element and what is in it, as this shim's own markup (`markup`), which `dangerouslySetInnerHTML` takes. */
  get outerHTML() {
    return Xf(this);
  }
  /** `outerHTML` without the attributes named in `omit` (by their DOM names), as the web's drag strips its copy. */
  copyMarkup(a = []) {
    return Xf(this, a);
  }
}
const _p = Symbol("perch.stale-layout"), kp = 3;
let Ys = !1;
function Sp(n) {
  return () => {
    let a, r = !1;
    const s = (i) => {
      const c = Ys;
      Ys = i < kp;
      try {
        a = n();
      } catch (d) {
        const u = d?.[_p];
        if (!u) throw d;
        u.retries.push(() => {
          r || s(i + 1);
        });
      } finally {
        Ys = c;
      }
    };
    return s(0), () => {
      r = !0, typeof a == "function" && a();
    };
  };
}
const bc = "perch-dom:", Rb = /* @__PURE__ */ new Set(["children", "key", "ref", "dangerouslySetInnerHTML"]), Db = { class: "className", for: "htmlFor", tabindex: "tabIndex" };
function Xf(n, a = []) {
  const r = new Set(a.map((i) => Db[i] ?? i)), s = (i) => {
    if (!(i instanceof oe)) return { x: i.data, ...i.hidden ? { h: 1 } : {} };
    const c = {};
    for (const [d, u] of Object.entries(i.props))
      Rb.has(d) || r.has(d) || u == null || typeof u == "function" || typeof u == "symbol" || (c[d] = u);
    return { t: i.tagName, p: c, c: i.childNodes.map(s), ...i.hidden ? { h: 1 } : {} };
  };
  return bc + JSON.stringify(s(n));
}
function Bb(n, a) {
  if (typeof n != "string" || !n.startsWith(bc)) return null;
  let r;
  try {
    r = JSON.parse(n.slice(bc.length));
  } catch {
    return null;
  }
  const s = (c) => !!c && typeof c == "object" && !Array.isArray(c), i = (c) => {
    if (!s(c)) throw new Error("not a node");
    let d;
    if (typeof c.x == "string") d = new ui(c.x);
    else {
      if (typeof c.t != "string" || !/^[a-z][a-z0-9-]*$/i.test(c.t) || !s(c.p) || !Array.isArray(c.c)) throw new Error("not an element");
      d = new oe(c.t, c.p, a);
      for (const u of c.c) d.appendChild(i(u));
    }
    return d.hidden = c.h === 1, d;
  };
  try {
    return [i(r)];
  } catch {
    return null;
  }
}
class Hb {
  observe() {
  }
  unobserve() {
  }
  disconnect() {
  }
}
class Ub {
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
let vc = null;
function qb(n) {
  vc = n;
}
function Zf(n) {
  n.touchState(["focus", "focus-visible", "focus-within"]);
  for (let a = n.parentElement; a; a = a.parentElement) a.touchState(["focus-within"]);
}
class Lb extends Zc {
  constructor(a) {
    super(), this.perch = a, this.documentElement = new oe("html", {}, this), this.body = new oe("body", {}, this), this.documentElement.appendChild(this.body), this.activeElement = this.body, this.retries = [];
  }
  createElement(a) {
    return new oe(a, {}, this);
  }
  /** `element`'s box as the engine last laid it out, or null before its first layout or without an engine that
   * reports boxes (`perch.bounds`). The first ask marks the element to be measured from the next frame on. Inside an
   * effect (`measured`) a box older than the tree, or none yet, puts the effect off until the next frame. */
  measure(a) {
    const r = this.perch?.bounds;
    if (typeof r != "function" || !this.measureKey) return null;
    a.measured || (a.measured = !0, a.touch(), this.restyled());
    const s = r(this.measureKey(a));
    if (Ys && (!s || this.stale?.())) throw { [_p]: this };
    return s ?? null;
  }
  /** An element's `style` was written: the tree is described again once the writing script is done. */
  restyled() {
    this.restyling || (this.restyling = !0, queueMicrotask(() => {
      this.restyling = !1, this.afterCommit?.();
    }));
  }
  focus(a) {
    (this.activeElement !== a || !a.state.focus) && (this.activeElement && this.activeElement !== a && this.blur(this.activeElement), this.activeElement = a, a.state.focus = !0, a.state.pointerFocus = !1, Zf(a), this.restyled()), this.perch?.focused?.(a);
  }
  blur(a) {
    a.state.focus = !1, Zf(a), this.restyled(), this.activeElement === a && (this.activeElement = this.body);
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
    return vr(this.documentElement, a);
  }
  querySelector(a) {
    return this.querySelectorAll(a)[0] ?? null;
  }
  /** The element whose `id` prop is `id` (React's `useId` ids are not selectors). */
  getElementById(a) {
    return vr(this.documentElement, "*").find((r) => r.props?.id === a) ?? null;
  }
}
class Gb extends Zc {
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
    for (const { type: r, listener: s } of [...this.listeners]) r === a.type && s.call(this, a);
    return !0;
  }
  setTimeout(a, r, ...s) {
    return globalThis.setTimeout(a, r, ...s);
  }
  clearTimeout(a) {
    return globalThis.clearTimeout(a);
  }
}
function Ep(n) {
  return {
    setTimeout: (a, r = 0, ...s) => n.setTimeout(() => a(...s), Math.max(0, Number(r) || 0)),
    clearTimeout: (a) => {
      a != null && n.clearTimeout(a);
    }
  };
}
let Yb = class {
  constructor(a) {
    this.type = String(a);
  }
};
const Jf = Symbol.for("perch.react.globals");
function Ie(n, a, r) {
  Object.defineProperty(n, a, { value: r, configurable: !0, writable: !0, enumerable: !1 });
}
function Kb(n, a = globalThis) {
  const r = new Lb(n), s = new Gb(n, r);
  r.defaultView = s;
  const i = n.storage ?? new Ub();
  if (typeof a.setTimeout != "function") {
    if (typeof n.setTimeout != "function") throw new Error("the engine has no setTimeout and the perch host gives none (perch.setTimeout)");
    const u = Ep(n);
    Ie(a, "setTimeout", u.setTimeout), Ie(a, "clearTimeout", u.clearTimeout);
  }
  typeof a.queueMicrotask != "function" && Ie(a, "queueMicrotask", (u) => {
    Promise.resolve().then(u);
  }), Ie(a, "requestAnimationFrame", (u) => a.setTimeout(() => u(Date.now()), 0)), Ie(a, "cancelAnimationFrame", (u) => a.clearTimeout(u));
  const c = { document: r, window: s, localStorage: i, HTMLElement: oe, Element: oe };
  for (const u of Object.keys(c))
    Object.defineProperty(a, u, { get: () => a[Jf]?.[u], configurable: !0, enumerable: !1 });
  a[Jf] = c, Ie(a, "DOMRect", gc), Ie(a, "getComputedStyle", Qb), typeof a.CSS?.escape != "function" && Ie(a, "CSS", { escape: Vb }), typeof a.Event != "function" && Ie(a, "Event", Yb), typeof a.ResizeObserver != "function" && Ie(a, "ResizeObserver", Hb);
  const d = a.navigator && typeof a.navigator == "object" ? a.navigator : {};
  if (!d.clipboard && n.clipboard)
    try {
      Ie(d, "clipboard", n.clipboard);
    } catch {
    }
  return a.navigator || Ie(a, "navigator", d), { document: r, window: s, globals: c };
}
function Vb(n) {
  const a = String(n);
  let r = "";
  for (let s = 0; s < a.length; s++) {
    const i = a.charCodeAt(s);
    i === 0 ? r += "�" : i >= 1 && i <= 31 || i === 127 || i >= 48 && i <= 57 && (s === 0 || s === 1 && a[0] === "-") ? r += `\\${i.toString(16)} ` : s === 0 && a === "-" ? r += "\\-" : i >= 128 || i === 45 || i === 95 || i >= 48 && i <= 57 || i >= 65 && i <= 90 || i >= 97 && i <= 122 ? r += a[s] : r += `\\${a[s]}`;
  }
  return r;
}
function Qb(n) {
  const a = n?.ownerDocument?.computed?.(n) ?? {}, r = (s) => {
    const i = a[s];
    return typeof i == "string" || typeof i == "number" ? String(i) : "";
  };
  return new Proxy({}, {
    get: (s, i) => {
      if (typeof i == "string")
        return i === "getPropertyValue" ? (c) => r(String(c)) : r(i.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));
    }
  });
}
function yc(n, a = !1) {
  if (!(a ? n?.tagName === "input" && Np(n) : n?.tagName === "button" && !/^(button|reset)$/.test(String(n.props.type ?? "submit")) && !n.props.disabled)) return null;
  for (let s = n.parentElement; s; s = s.parentElement) if (s.tagName === "form") return s;
  return null;
}
const Np = (n) => n?.tagName === "textarea" || n?.tagName === "input" && /^(text|search|url|email|tel|password|number|)$/.test(String(n.props.type ?? ""));
//! Evaluated before anything else in the runtime bundle: React's scheduler reads `setTimeout` and `queueMicrotask`
//! once, when it loads, so an engine without them (QuickJS) gets the host's (`perch.setTimeout`) first.
const $f = globalThis.perch;
if (typeof globalThis.setTimeout != "function" && typeof $f?.setTimeout == "function") {
  const n = Ep($f);
  globalThis.setTimeout = n.setTimeout, globalThis.clearTimeout = n.clearTimeout;
}
typeof globalThis.queueMicrotask != "function" && (globalThis.queueMicrotask = (n) => {
  Promise.resolve().then(n);
});
function Jc(n) {
  return n && n.__esModule && Object.prototype.hasOwnProperty.call(n, "default") ? n.default : n;
}
function Xb(n) {
  if (Object.prototype.hasOwnProperty.call(n, "__esModule")) return n;
  var a = n.default;
  if (typeof a == "function") {
    var r = function s() {
      return this instanceof s ? Reflect.construct(a, arguments, this.constructor) : a.apply(this, arguments);
    };
    r.prototype = a.prototype;
  } else r = {};
  return Object.defineProperty(r, "__esModule", { value: !0 }), Object.keys(n).forEach(function(s) {
    var i = Object.getOwnPropertyDescriptor(n, s);
    Object.defineProperty(r, s, i.get ? i : {
      enumerable: !0,
      get: function() {
        return n[s];
      }
    });
  }), r;
}
var Wo = { exports: {} }, yt = {};
/**
 * @license React
 * react.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Wf;
function Zb() {
  if (Wf) return yt;
  Wf = 1;
  var n = Symbol.for("react.transitional.element"), a = Symbol.for("react.portal"), r = Symbol.for("react.fragment"), s = Symbol.for("react.strict_mode"), i = Symbol.for("react.profiler"), c = Symbol.for("react.consumer"), d = Symbol.for("react.context"), u = Symbol.for("react.forward_ref"), p = Symbol.for("react.suspense"), b = Symbol.for("react.memo"), v = Symbol.for("react.lazy"), h = Symbol.for("react.activity"), g = Symbol.iterator;
  function k(C) {
    return C === null || typeof C != "object" ? null : (C = g && C[g] || C["@@iterator"], typeof C == "function" ? C : null);
  }
  var N = {
    isMounted: function() {
      return !1;
    },
    enqueueForceUpdate: function() {
    },
    enqueueReplaceState: function() {
    },
    enqueueSetState: function() {
    }
  }, T = Object.assign, j = {};
  function U(C, Z, I) {
    this.props = C, this.context = Z, this.refs = j, this.updater = I || N;
  }
  U.prototype.isReactComponent = {}, U.prototype.setState = function(C, Z) {
    if (typeof C != "object" && typeof C != "function" && C != null)
      throw Error(
        "takes an object of state variables to update or a function which returns an object of state variables."
      );
    this.updater.enqueueSetState(this, C, Z, "setState");
  }, U.prototype.forceUpdate = function(C) {
    this.updater.enqueueForceUpdate(this, C, "forceUpdate");
  };
  function E() {
  }
  E.prototype = U.prototype;
  function Q(C, Z, I) {
    this.props = C, this.context = Z, this.refs = j, this.updater = I || N;
  }
  var Y = Q.prototype = new E();
  Y.constructor = Q, T(Y, U.prototype), Y.isPureReactComponent = !0;
  var L = Array.isArray;
  function J() {
  }
  var w = { H: null, A: null, T: null, S: null }, y = Object.prototype.hasOwnProperty;
  function x(C, Z, I) {
    var at = I.ref;
    return {
      $$typeof: n,
      type: C,
      key: Z,
      ref: at !== void 0 ? at : null,
      props: I
    };
  }
  function z(C, Z) {
    return x(C.type, Z, C.props);
  }
  function S(C) {
    return typeof C == "object" && C !== null && C.$$typeof === n;
  }
  function M(C) {
    var Z = { "=": "=0", ":": "=2" };
    return "$" + C.replace(/[=:]/g, function(I) {
      return Z[I];
    });
  }
  var B = /\/+/g;
  function q(C, Z) {
    return typeof C == "object" && C !== null && C.key != null ? M("" + C.key) : Z.toString(36);
  }
  function F(C) {
    switch (C.status) {
      case "fulfilled":
        return C.value;
      case "rejected":
        throw C.reason;
      default:
        switch (typeof C.status == "string" ? C.then(J, J) : (C.status = "pending", C.then(
          function(Z) {
            C.status === "pending" && (C.status = "fulfilled", C.value = Z);
          },
          function(Z) {
            C.status === "pending" && (C.status = "rejected", C.reason = Z);
          }
        )), C.status) {
          case "fulfilled":
            return C.value;
          case "rejected":
            throw C.reason;
        }
    }
    throw C;
  }
  function D(C, Z, I, at, rt) {
    var ft = typeof C;
    (ft === "undefined" || ft === "boolean") && (C = null);
    var kt = !1;
    if (C === null) kt = !0;
    else
      switch (ft) {
        case "bigint":
        case "string":
        case "number":
          kt = !0;
          break;
        case "object":
          switch (C.$$typeof) {
            case n:
            case a:
              kt = !0;
              break;
            case v:
              return kt = C._init, D(
                kt(C._payload),
                Z,
                I,
                at,
                rt
              );
          }
      }
    if (kt)
      return rt = rt(C), kt = at === "" ? "." + q(C, 0) : at, L(rt) ? (I = "", kt != null && (I = kt.replace(B, "$&/") + "/"), D(rt, Z, I, "", function(cn) {
        return cn;
      })) : rt != null && (S(rt) && (rt = z(
        rt,
        I + (rt.key == null || C && C.key === rt.key ? "" : ("" + rt.key).replace(
          B,
          "$&/"
        ) + "/") + kt
      )), Z.push(rt)), 1;
    kt = 0;
    var Wt = at === "" ? "." : at + ":";
    if (L(C))
      for (var bt = 0; bt < C.length; bt++)
        at = C[bt], ft = Wt + q(at, bt), kt += D(
          at,
          Z,
          I,
          ft,
          rt
        );
    else if (bt = k(C), typeof bt == "function")
      for (C = bt.call(C), bt = 0; !(at = C.next()).done; )
        at = at.value, ft = Wt + q(at, bt++), kt += D(
          at,
          Z,
          I,
          ft,
          rt
        );
    else if (ft === "object") {
      if (typeof C.then == "function")
        return D(
          F(C),
          Z,
          I,
          at,
          rt
        );
      throw Z = String(C), Error(
        "Objects are not valid as a React child (found: " + (Z === "[object Object]" ? "object with keys {" + Object.keys(C).join(", ") + "}" : Z) + "). If you meant to render a collection of children, use an array instead."
      );
    }
    return kt;
  }
  function A(C, Z, I) {
    if (C == null) return C;
    var at = [], rt = 0;
    return D(C, at, "", "", function(ft) {
      return Z.call(I, ft, rt++);
    }), at;
  }
  function K(C) {
    if (C._status === -1) {
      var Z = C._result;
      Z = Z(), Z.then(
        function(I) {
          (C._status === 0 || C._status === -1) && (C._status = 1, C._result = I);
        },
        function(I) {
          (C._status === 0 || C._status === -1) && (C._status = 2, C._result = I);
        }
      ), C._status === -1 && (C._status = 0, C._result = Z);
    }
    if (C._status === 1) return C._result.default;
    throw C._result;
  }
  var P = typeof reportError == "function" ? reportError : function(C) {
    if (typeof window == "object" && typeof window.ErrorEvent == "function") {
      var Z = new window.ErrorEvent("error", {
        bubbles: !0,
        cancelable: !0,
        message: typeof C == "object" && C !== null && typeof C.message == "string" ? String(C.message) : String(C),
        error: C
      });
      if (!window.dispatchEvent(Z)) return;
    } else if (typeof process == "object" && typeof process.emit == "function") {
      process.emit("uncaughtException", C);
      return;
    }
    console.error(C);
  }, X = {
    map: A,
    forEach: function(C, Z, I) {
      A(
        C,
        function() {
          Z.apply(this, arguments);
        },
        I
      );
    },
    count: function(C) {
      var Z = 0;
      return A(C, function() {
        Z++;
      }), Z;
    },
    toArray: function(C) {
      return A(C, function(Z) {
        return Z;
      }) || [];
    },
    only: function(C) {
      if (!S(C))
        throw Error(
          "React.Children.only expected to receive a single React element child."
        );
      return C;
    }
  };
  return yt.Activity = h, yt.Children = X, yt.Component = U, yt.Fragment = r, yt.Profiler = i, yt.PureComponent = Q, yt.StrictMode = s, yt.Suspense = p, yt.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = w, yt.__COMPILER_RUNTIME = {
    __proto__: null,
    c: function(C) {
      return w.H.useMemoCache(C);
    }
  }, yt.cache = function(C) {
    return function() {
      return C.apply(null, arguments);
    };
  }, yt.cacheSignal = function() {
    return null;
  }, yt.cloneElement = function(C, Z, I) {
    if (C == null)
      throw Error(
        "The argument must be a React element, but you passed " + C + "."
      );
    var at = T({}, C.props), rt = C.key;
    if (Z != null)
      for (ft in Z.key !== void 0 && (rt = "" + Z.key), Z)
        !y.call(Z, ft) || ft === "key" || ft === "__self" || ft === "__source" || ft === "ref" && Z.ref === void 0 || (at[ft] = Z[ft]);
    var ft = arguments.length - 2;
    if (ft === 1) at.children = I;
    else if (1 < ft) {
      for (var kt = Array(ft), Wt = 0; Wt < ft; Wt++)
        kt[Wt] = arguments[Wt + 2];
      at.children = kt;
    }
    return x(C.type, rt, at);
  }, yt.createContext = function(C) {
    return C = {
      $$typeof: d,
      _currentValue: C,
      _currentValue2: C,
      _threadCount: 0,
      Provider: null,
      Consumer: null
    }, C.Provider = C, C.Consumer = {
      $$typeof: c,
      _context: C
    }, C;
  }, yt.createElement = function(C, Z, I) {
    var at, rt = {}, ft = null;
    if (Z != null)
      for (at in Z.key !== void 0 && (ft = "" + Z.key), Z)
        y.call(Z, at) && at !== "key" && at !== "__self" && at !== "__source" && (rt[at] = Z[at]);
    var kt = arguments.length - 2;
    if (kt === 1) rt.children = I;
    else if (1 < kt) {
      for (var Wt = Array(kt), bt = 0; bt < kt; bt++)
        Wt[bt] = arguments[bt + 2];
      rt.children = Wt;
    }
    if (C && C.defaultProps)
      for (at in kt = C.defaultProps, kt)
        rt[at] === void 0 && (rt[at] = kt[at]);
    return x(C, ft, rt);
  }, yt.createRef = function() {
    return { current: null };
  }, yt.forwardRef = function(C) {
    return { $$typeof: u, render: C };
  }, yt.isValidElement = S, yt.lazy = function(C) {
    return {
      $$typeof: v,
      _payload: { _status: -1, _result: C },
      _init: K
    };
  }, yt.memo = function(C, Z) {
    return {
      $$typeof: b,
      type: C,
      compare: Z === void 0 ? null : Z
    };
  }, yt.startTransition = function(C) {
    var Z = w.T, I = {};
    w.T = I;
    try {
      var at = C(), rt = w.S;
      rt !== null && rt(I, at), typeof at == "object" && at !== null && typeof at.then == "function" && at.then(J, P);
    } catch (ft) {
      P(ft);
    } finally {
      Z !== null && I.types !== null && (Z.types = I.types), w.T = Z;
    }
  }, yt.unstable_useCacheRefresh = function() {
    return w.H.useCacheRefresh();
  }, yt.use = function(C) {
    return w.H.use(C);
  }, yt.useActionState = function(C, Z, I) {
    return w.H.useActionState(C, Z, I);
  }, yt.useCallback = function(C, Z) {
    return w.H.useCallback(C, Z);
  }, yt.useContext = function(C) {
    return w.H.useContext(C);
  }, yt.useDebugValue = function() {
  }, yt.useDeferredValue = function(C, Z) {
    return w.H.useDeferredValue(C, Z);
  }, yt.useEffect = function(C, Z) {
    return w.H.useEffect(C, Z);
  }, yt.useEffectEvent = function(C) {
    return w.H.useEffectEvent(C);
  }, yt.useId = function() {
    return w.H.useId();
  }, yt.useImperativeHandle = function(C, Z, I) {
    return w.H.useImperativeHandle(C, Z, I);
  }, yt.useInsertionEffect = function(C, Z) {
    return w.H.useInsertionEffect(C, Z);
  }, yt.useLayoutEffect = function(C, Z) {
    return w.H.useLayoutEffect(C, Z);
  }, yt.useMemo = function(C, Z) {
    return w.H.useMemo(C, Z);
  }, yt.useOptimistic = function(C, Z) {
    return w.H.useOptimistic(C, Z);
  }, yt.useReducer = function(C, Z, I) {
    return w.H.useReducer(C, Z, I);
  }, yt.useRef = function(C) {
    return w.H.useRef(C);
  }, yt.useState = function(C) {
    return w.H.useState(C);
  }, yt.useSyncExternalStore = function(C, Z, I) {
    return w.H.useSyncExternalStore(
      C,
      Z,
      I
    );
  }, yt.useTransition = function() {
    return w.H.useTransition();
  }, yt.version = "19.2.8", yt;
}
var Ff;
function Jb() {
  return Ff || (Ff = 1, Wo.exports = Zb()), Wo.exports;
}
var H = Jb();
const zp = /* @__PURE__ */ Jc(H), $b = /* @__PURE__ */ Vc({
  __proto__: null,
  default: zp
}, [H]);
//! "react" as the runtime bundles it, for its own code, the stock screens and every screen's `react` import: React
//! itself, with `useEffect` and `useLayoutEffect` run through `measured` (`dom.mjs`), so an effect that measures a
//! box the engine has not laid out yet runs again once it has (layout readback).
const Wb = zp ?? $b;
function ht(n, a) {
  return H.useEffect(Sp(n), a);
}
function fa(n, a) {
  return H.useLayoutEffect(Sp(n), a);
}
const Fb = /* @__PURE__ */ Vc({
  __proto__: null,
  default: Wb,
  useEffect: ht,
  useLayoutEffect: fa
}, [H]);
var Fo = { exports: {} }, lr = {};
/**
 * @license React
 * react-jsx-runtime.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var If;
function Ib() {
  if (If) return lr;
  If = 1;
  var n = Symbol.for("react.transitional.element"), a = Symbol.for("react.fragment");
  function r(s, i, c) {
    var d = null;
    if (c !== void 0 && (d = "" + c), i.key !== void 0 && (d = "" + i.key), "key" in i) {
      c = {};
      for (var u in i)
        u !== "key" && (c[u] = i[u]);
    } else c = i;
    return i = c.ref, {
      $$typeof: n,
      type: s,
      key: d,
      ref: i !== void 0 ? i : null,
      props: c
    };
  }
  return lr.Fragment = a, lr.jsx = r, lr.jsxs = r, lr;
}
var Pf;
function Pb() {
  return Pf || (Pf = 1, Fo.exports = Ib()), Fo.exports;
}
var R = Pb();
const tv = /* @__PURE__ */ Jc(R), kk = /* @__PURE__ */ Vc({
  __proto__: null,
  default: tv
}, [R]);
var Io = { exports: {} }, Po = { exports: {} };
const ev = /* @__PURE__ */ Xb(Fb);
var tc = { exports: {} }, ec = {};
/**
 * @license React
 * scheduler.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var tm;
function nv() {
  return tm || (tm = 1, (function(n) {
    function a(D, A) {
      var K = D.length;
      D.push(A);
      t: for (; 0 < K; ) {
        var P = K - 1 >>> 1, X = D[P];
        if (0 < i(X, A))
          D[P] = A, D[K] = X, K = P;
        else break t;
      }
    }
    function r(D) {
      return D.length === 0 ? null : D[0];
    }
    function s(D) {
      if (D.length === 0) return null;
      var A = D[0], K = D.pop();
      if (K !== A) {
        D[0] = K;
        t: for (var P = 0, X = D.length, C = X >>> 1; P < C; ) {
          var Z = 2 * (P + 1) - 1, I = D[Z], at = Z + 1, rt = D[at];
          if (0 > i(I, K))
            at < X && 0 > i(rt, I) ? (D[P] = rt, D[at] = K, P = at) : (D[P] = I, D[Z] = K, P = Z);
          else if (at < X && 0 > i(rt, K))
            D[P] = rt, D[at] = K, P = at;
          else break t;
        }
      }
      return A;
    }
    function i(D, A) {
      var K = D.sortIndex - A.sortIndex;
      return K !== 0 ? K : D.id - A.id;
    }
    if (n.unstable_now = void 0, typeof performance == "object" && typeof performance.now == "function") {
      var c = performance;
      n.unstable_now = function() {
        return c.now();
      };
    } else {
      var d = Date, u = d.now();
      n.unstable_now = function() {
        return d.now() - u;
      };
    }
    var p = [], b = [], v = 1, h = null, g = 3, k = !1, N = !1, T = !1, j = !1, U = typeof setTimeout == "function" ? setTimeout : null, E = typeof clearTimeout == "function" ? clearTimeout : null, Q = typeof setImmediate < "u" ? setImmediate : null;
    function Y(D) {
      for (var A = r(b); A !== null; ) {
        if (A.callback === null) s(b);
        else if (A.startTime <= D)
          s(b), A.sortIndex = A.expirationTime, a(p, A);
        else break;
        A = r(b);
      }
    }
    function L(D) {
      if (T = !1, Y(D), !N)
        if (r(p) !== null)
          N = !0, J || (J = !0, M());
        else {
          var A = r(b);
          A !== null && F(L, A.startTime - D);
        }
    }
    var J = !1, w = -1, y = 5, x = -1;
    function z() {
      return j ? !0 : !(n.unstable_now() - x < y);
    }
    function S() {
      if (j = !1, J) {
        var D = n.unstable_now();
        x = D;
        var A = !0;
        try {
          t: {
            N = !1, T && (T = !1, E(w), w = -1), k = !0;
            var K = g;
            try {
              e: {
                for (Y(D), h = r(p); h !== null && !(h.expirationTime > D && z()); ) {
                  var P = h.callback;
                  if (typeof P == "function") {
                    h.callback = null, g = h.priorityLevel;
                    var X = P(
                      h.expirationTime <= D
                    );
                    if (D = n.unstable_now(), typeof X == "function") {
                      h.callback = X, Y(D), A = !0;
                      break e;
                    }
                    h === r(p) && s(p), Y(D);
                  } else s(p);
                  h = r(p);
                }
                if (h !== null) A = !0;
                else {
                  var C = r(b);
                  C !== null && F(
                    L,
                    C.startTime - D
                  ), A = !1;
                }
              }
              break t;
            } finally {
              h = null, g = K, k = !1;
            }
            A = void 0;
          }
        } finally {
          A ? M() : J = !1;
        }
      }
    }
    var M;
    if (typeof Q == "function")
      M = function() {
        Q(S);
      };
    else if (typeof MessageChannel < "u") {
      var B = new MessageChannel(), q = B.port2;
      B.port1.onmessage = S, M = function() {
        q.postMessage(null);
      };
    } else
      M = function() {
        U(S, 0);
      };
    function F(D, A) {
      w = U(function() {
        D(n.unstable_now());
      }, A);
    }
    n.unstable_IdlePriority = 5, n.unstable_ImmediatePriority = 1, n.unstable_LowPriority = 4, n.unstable_NormalPriority = 3, n.unstable_Profiling = null, n.unstable_UserBlockingPriority = 2, n.unstable_cancelCallback = function(D) {
      D.callback = null;
    }, n.unstable_forceFrameRate = function(D) {
      0 > D || 125 < D ? console.error(
        "forceFrameRate takes a positive int between 0 and 125, forcing frame rates higher than 125 fps is not supported"
      ) : y = 0 < D ? Math.floor(1e3 / D) : 5;
    }, n.unstable_getCurrentPriorityLevel = function() {
      return g;
    }, n.unstable_next = function(D) {
      switch (g) {
        case 1:
        case 2:
        case 3:
          var A = 3;
          break;
        default:
          A = g;
      }
      var K = g;
      g = A;
      try {
        return D();
      } finally {
        g = K;
      }
    }, n.unstable_requestPaint = function() {
      j = !0;
    }, n.unstable_runWithPriority = function(D, A) {
      switch (D) {
        case 1:
        case 2:
        case 3:
        case 4:
        case 5:
          break;
        default:
          D = 3;
      }
      var K = g;
      g = D;
      try {
        return A();
      } finally {
        g = K;
      }
    }, n.unstable_scheduleCallback = function(D, A, K) {
      var P = n.unstable_now();
      switch (typeof K == "object" && K !== null ? (K = K.delay, K = typeof K == "number" && 0 < K ? P + K : P) : K = P, D) {
        case 1:
          var X = -1;
          break;
        case 2:
          X = 250;
          break;
        case 5:
          X = 1073741823;
          break;
        case 4:
          X = 1e4;
          break;
        default:
          X = 5e3;
      }
      return X = K + X, D = {
        id: v++,
        callback: A,
        priorityLevel: D,
        startTime: K,
        expirationTime: X,
        sortIndex: -1
      }, K > P ? (D.sortIndex = K, a(b, D), r(p) === null && D === r(b) && (T ? (E(w), w = -1) : T = !0, F(L, K - P))) : (D.sortIndex = X, a(p, D), N || k || (N = !0, J || (J = !0, M()))), D;
    }, n.unstable_shouldYield = z, n.unstable_wrapCallback = function(D) {
      var A = g;
      return function() {
        var K = g;
        g = A;
        try {
          return D.apply(this, arguments);
        } finally {
          g = K;
        }
      };
    }, n.unstable_recoverFromCut = function() {
      !k && !J || (k = !1, h = null, N = !1, J = !1, r(p) !== null && (N = !0, J = !0, M()));
    };
  })(ec)), ec;
}
var em;
function Tp() {
  return em || (em = 1, tc.exports = nv()), tc.exports;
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
var nm;
function av() {
  return nm || (nm = 1, (function(n) {
    n.exports = function(a) {
      function r(t, e, l, o) {
        return new Mg(t, e, l, o);
      }
      function s() {
      }
      function i(t) {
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
      function d(t) {
        if (c(t) !== t)
          throw Error(i(188));
      }
      function u(t) {
        var e = t.alternate;
        if (!e) {
          if (e = c(t), e === null) throw Error(i(188));
          return e !== t ? null : t;
        }
        for (var l = t, o = e; ; ) {
          var f = l.return;
          if (f === null) break;
          var m = f.alternate;
          if (m === null) {
            if (o = f.return, o !== null) {
              l = o;
              continue;
            }
            break;
          }
          if (f.child === m.child) {
            for (m = f.child; m; ) {
              if (m === l) return d(f), t;
              if (m === o) return d(f), e;
              m = m.sibling;
            }
            throw Error(i(188));
          }
          if (l.return !== o.return) l = f, o = m;
          else {
            for (var _ = !1, O = f.child; O; ) {
              if (O === l) {
                _ = !0, l = f, o = m;
                break;
              }
              if (O === o) {
                _ = !0, o = f, l = m;
                break;
              }
              O = O.sibling;
            }
            if (!_) {
              for (O = m.child; O; ) {
                if (O === l) {
                  _ = !0, l = m, o = f;
                  break;
                }
                if (O === o) {
                  _ = !0, o = m, l = f;
                  break;
                }
                O = O.sibling;
              }
              if (!_) throw Error(i(189));
            }
          }
          if (l.alternate !== o) throw Error(i(190));
        }
        if (l.tag !== 3) throw Error(i(188));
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
        return t === null || typeof t != "object" ? null : (t = uf && t[uf] || t["@@iterator"], typeof t == "function" ? t : null);
      }
      function h(t) {
        if (t == null) return null;
        if (typeof t == "function")
          return t.$$typeof === Dg ? null : t.displayName || t.name || null;
        if (typeof t == "string") return t;
        switch (t) {
          case Xa:
            return "Fragment";
          case go:
            return "Profiler";
          case of:
            return "StrictMode";
          case vo:
            return "Suspense";
          case yo:
            return "SuspenseList";
          case wo:
            return "Activity";
        }
        if (typeof t == "object")
          switch (t.$$typeof) {
            case Qa:
              return "Portal";
            case $n:
              return t.displayName || "Context";
            case cf:
              return (t._context.displayName || "Context") + ".Consumer";
            case bo:
              var e = t.render;
              return t = t.displayName, t || (t = e.displayName || e.name || "", t = t !== "" ? "ForwardRef(" + t + ")" : "ForwardRef"), t;
            case xo:
              return e = t.displayName || null, e !== null ? e : h(t.type) || "Memo";
            case Wn:
              e = t._payload, t = t._init;
              try {
                return h(t(e));
              } catch {
              }
          }
        return null;
      }
      function g(t) {
        return { current: t };
      }
      function k(t) {
        0 > $a || (t.current = zo[$a], zo[$a] = null, $a--);
      }
      function N(t, e) {
        $a++, zo[$a] = t.current, t.current = e;
      }
      function T(t) {
        return t >>>= 0, t === 0 ? 32 : 31 - (cb(t) / ub | 0) | 0;
      }
      function j(t) {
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
      function U(t, e, l) {
        var o = t.pendingLanes;
        if (o === 0) return 0;
        var f = 0, m = t.suspendedLanes, _ = t.pingedLanes;
        t = t.warmLanes;
        var O = o & 134217727;
        return O !== 0 ? (o = O & ~m, o !== 0 ? f = j(o) : (_ &= O, _ !== 0 ? f = j(_) : l || (l = O & ~t, l !== 0 && (f = j(l))))) : (O = o & ~m, O !== 0 ? f = j(O) : _ !== 0 ? f = j(_) : l || (l = o & ~t, l !== 0 && (f = j(l)))), f === 0 ? 0 : e !== 0 && e !== f && (e & m) === 0 && (m = f & -f, l = e & -e, m >= l || m === 32 && (l & 4194048) !== 0) ? e : f;
      }
      function E(t, e) {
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
        var t = cs;
        return cs <<= 1, (cs & 62914560) === 0 && (cs = 4194304), t;
      }
      function L(t) {
        for (var e = [], l = 0; 31 > l; l++) e.push(t);
        return e;
      }
      function J(t, e) {
        t.pendingLanes |= e, e !== 268435456 && (t.suspendedLanes = 0, t.pingedLanes = 0, t.warmLanes = 0);
      }
      function w(t, e, l, o, f, m) {
        var _ = t.pendingLanes;
        t.pendingLanes = l, t.suspendedLanes = 0, t.pingedLanes = 0, t.warmLanes = 0, t.expiredLanes &= l, t.entangledLanes &= l, t.errorRecoveryDisabledLanes &= l, t.shellSuspendCounter = 0;
        var O = t.entanglements, W = t.expirationTimes, tt = t.hiddenUpdates;
        for (l = _ & ~l; 0 < l; ) {
          var lt = 31 - Ue(l), et = 1 << lt;
          O[lt] = 0, W[lt] = -1;
          var it = tt[lt];
          if (it !== null)
            for (tt[lt] = null, lt = 0; lt < it.length; lt++) {
              var xt = it[lt];
              xt !== null && (xt.lane &= -536870913);
            }
          l &= ~et;
        }
        o !== 0 && y(t, o, 0), m !== 0 && f === 0 && t.tag !== 0 && (t.suspendedLanes |= m & ~(_ & ~e));
      }
      function y(t, e, l) {
        t.pendingLanes |= e, t.suspendedLanes &= ~e;
        var o = 31 - Ue(e);
        t.entangledLanes |= e, t.entanglements[o] = t.entanglements[o] | 1073741824 | l & 261930;
      }
      function x(t, e) {
        var l = t.entangledLanes |= e;
        for (t = t.entanglements; l; ) {
          var o = 31 - Ue(l), f = 1 << o;
          f & e | t[o] & e && (t[o] |= e), l &= ~f;
        }
      }
      function z(t, e) {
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
      function M(t) {
        return t &= -t, 2 < t ? 8 < t ? (t & 134217727) !== 0 ? 32 : 268435456 : 8 : 2;
      }
      function B(t) {
        if (typeof hb == "function" && gb(t), qe && typeof qe.setStrictMode == "function")
          try {
            qe.setStrictMode(Ql, t);
          } catch {
          }
      }
      function q(t, e) {
        return t === e && (t !== 0 || 1 / t === 1 / e) || t !== t && e !== e;
      }
      function F(t) {
        if (Mo === void 0)
          try {
            throw Error();
          } catch (l) {
            var e = l.stack.trim().match(/\n( *(at )?)/);
            Mo = e && e[1] || "", Bf = -1 < l.stack.indexOf(`
    at`) ? " (<anonymous>)" : -1 < l.stack.indexOf("@") ? "@unknown:0:0" : "";
          }
        return `
` + Mo + t + Bf;
      }
      function D(t, e) {
        if (!t || jo) return "";
        jo = !0;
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
                      var it = xt;
                    }
                    Reflect.construct(t, [], et);
                  } else {
                    try {
                      et.call();
                    } catch (xt) {
                      it = xt;
                    }
                    t.call(et.prototype);
                  }
                } else {
                  try {
                    throw Error();
                  } catch (xt) {
                    it = xt;
                  }
                  (et = t()) && typeof et.catch == "function" && et.catch(function() {
                  });
                }
              } catch (xt) {
                if (xt && it && typeof xt.stack == "string")
                  return [xt.stack, it.stack];
              }
              return [null, null];
            }
          };
          o.DetermineComponentFrameRoot.displayName = "DetermineComponentFrameRoot";
          var f = Object.getOwnPropertyDescriptor(
            o.DetermineComponentFrameRoot,
            "name"
          );
          f && f.configurable && Object.defineProperty(
            o.DetermineComponentFrameRoot,
            "name",
            { value: "DetermineComponentFrameRoot" }
          );
          var m = o.DetermineComponentFrameRoot(), _ = m[0], O = m[1];
          if (_ && O) {
            var W = _.split(`
`), tt = O.split(`
`);
            for (f = o = 0; o < W.length && !W[o].includes("DetermineComponentFrameRoot"); )
              o++;
            for (; f < tt.length && !tt[f].includes(
              "DetermineComponentFrameRoot"
            ); )
              f++;
            if (o === W.length || f === tt.length)
              for (o = W.length - 1, f = tt.length - 1; 1 <= o && 0 <= f && W[o] !== tt[f]; )
                f--;
            for (; 1 <= o && 0 <= f; o--, f--)
              if (W[o] !== tt[f]) {
                if (o !== 1 || f !== 1)
                  do
                    if (o--, f--, 0 > f || W[o] !== tt[f]) {
                      var lt = `
` + W[o].replace(" at new ", " at ");
                      return t.displayName && lt.includes("<anonymous>") && (lt = lt.replace("<anonymous>", t.displayName)), lt;
                    }
                  while (1 <= o && 0 <= f);
                break;
              }
          }
        } finally {
          jo = !1, Error.prepareStackTrace = l;
        }
        return (l = t ? t.displayName || t.name : "") ? F(l) : "";
      }
      function A(t, e) {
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
            return D(t.type, !1);
          case 11:
            return D(t.type.render, !1);
          case 1:
            return D(t.type, !0);
          case 31:
            return F("Activity");
          default:
            return "";
        }
      }
      function K(t) {
        try {
          var e = "", l = null;
          do
            e += A(t, l), l = t, t = t.return;
          while (t);
          return e;
        } catch (o) {
          return `
Error generating stack: ` + o.message + `
` + o.stack;
        }
      }
      function P(t, e) {
        if (typeof t == "object" && t !== null) {
          var l = Hf.get(t);
          return l !== void 0 ? l : (e = {
            value: t,
            source: e,
            stack: K(e)
          }, Hf.set(t, e), e);
        }
        return {
          value: t,
          source: e,
          stack: K(e)
        };
      }
      function X(t, e) {
        Fa[Ia++] = Xl, Fa[Ia++] = ds, ds = t, Xl = e;
      }
      function C(t, e, l) {
        Ze[Je++] = hn, Ze[Je++] = gn, Ze[Je++] = Fn, Fn = t;
        var o = hn;
        t = gn;
        var f = 32 - Ue(o) - 1;
        o &= ~(1 << f), l += 1;
        var m = 32 - Ue(e) + f;
        if (30 < m) {
          var _ = f - f % 5;
          m = (o & (1 << _) - 1).toString(32), o >>= _, f -= _, hn = 1 << 32 - Ue(e) + f | l << f | o, gn = m + t;
        } else
          hn = 1 << m | l << f | o, gn = t;
      }
      function Z(t) {
        t.return !== null && (X(t, 1), C(t, 1, 0));
      }
      function I(t) {
        for (; t === ds; )
          ds = Fa[--Ia], Fa[Ia] = null, Xl = Fa[--Ia], Fa[Ia] = null;
        for (; t === Fn; )
          Fn = Ze[--Je], Ze[Je] = null, gn = Ze[--Je], Ze[Je] = null, hn = Ze[--Je], Ze[Je] = null;
      }
      function at(t, e) {
        Ze[Je++] = hn, Ze[Je++] = gn, Ze[Je++] = Fn, hn = e.id, gn = e.overflow, Fn = t;
      }
      function rt(t, e) {
        N(In, e), N(Zl, t), N(me, null), t = Ug(e), k(me), N(me, t);
      }
      function ft() {
        k(me), k(Zl), k(In);
      }
      function kt(t) {
        t.memoizedState !== null && N(fs, t);
        var e = me.current, l = qg(e, t.type);
        e !== l && (N(Zl, t), N(me, l));
      }
      function Wt(t) {
        Zl.current === t && (k(me), k(Zl)), fs.current === t && (k(fs), jn ? Na._currentValue = Za : Na._currentValue2 = Za);
      }
      function bt(t) {
        var e = Error(
          i(
            418,
            1 < arguments.length && arguments[1] !== void 0 && arguments[1] ? "text" : "HTML",
            ""
          )
        );
        throw ga(P(e, t)), Ao;
      }
      function cn(t, e) {
        if (!xe) throw Error(i(175));
        q0(
          t.stateNode,
          t.type,
          t.memoizedProps,
          e,
          t
        ) || bt(t, !0);
      }
      function un(t) {
        for (pe = t.return; pe; )
          switch (pe.tag) {
            case 5:
            case 31:
            case 13:
              $e = !1;
              return;
            case 27:
            case 3:
              $e = !0;
              return;
            default:
              pe = pe.return;
          }
      }
      function Ne(t) {
        if (!xe || t !== pe) return !1;
        if (!Mt) return un(t), Mt = !0, !1;
        var e = t.tag;
        if (le ? e !== 3 && e !== 27 && (e !== 5 || kf(t.type) && !ss(t.type, t.memoizedProps)) && Yt && bt(t) : e !== 3 && (e !== 5 || kf(t.type) && !ss(t.type, t.memoizedProps)) && Yt && bt(t), un(t), e === 13) {
          if (!xe) throw Error(i(316));
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(i(317));
          Yt = V0(t);
        } else if (e === 31) {
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(i(317));
          Yt = K0(t);
        } else
          Yt = le && e === 27 ? C0(
            t.type,
            Yt
          ) : pe ? _f(t.stateNode) : null;
        return !0;
      }
      function ze() {
        xe && (Yt = pe = null, Mt = !1);
      }
      function Oe() {
        var t = Pn;
        return t !== null && (Ae === null ? Ae = t : Ae.push.apply(
          Ae,
          t
        ), Pn = null), t;
      }
      function ga(t) {
        Pn === null ? Pn = [t] : Pn.push(t);
      }
      function dn(t, e, l) {
        jn ? (N(ms, e._currentValue), e._currentValue = l) : (N(ms, e._currentValue2), e._currentValue2 = l);
      }
      function Pe(t) {
        var e = ms.current;
        jn ? t._currentValue = e : t._currentValue2 = e, k(ms);
      }
      function qt(t, e, l) {
        for (; t !== null; ) {
          var o = t.alternate;
          if ((t.childLanes & e) !== e ? (t.childLanes |= e, o !== null && (o.childLanes |= e)) : o !== null && (o.childLanes & e) !== e && (o.childLanes |= e), t === l) break;
          t = t.return;
        }
      }
      function zl(t, e, l, o) {
        var f = t.child;
        for (f !== null && (f.return = t); f !== null; ) {
          var m = f.dependencies;
          if (m !== null) {
            var _ = f.child;
            m = m.firstContext;
            t: for (; m !== null; ) {
              var O = m;
              m = f;
              for (var W = 0; W < e.length; W++)
                if (O.context === e[W]) {
                  m.lanes |= l, O = m.alternate, O !== null && (O.lanes |= l), qt(
                    m.return,
                    l,
                    t
                  ), o || (_ = null);
                  break t;
                }
              m = O.next;
            }
          } else if (f.tag === 18) {
            if (_ = f.return, _ === null) throw Error(i(341));
            _.lanes |= l, m = _.alternate, m !== null && (m.lanes |= l), qt(_, l, t), _ = null;
          } else _ = f.child;
          if (_ !== null) _.return = f;
          else
            for (_ = f; _ !== null; ) {
              if (_ === t) {
                _ = null;
                break;
              }
              if (f = _.sibling, f !== null) {
                f.return = _.return, _ = f;
                break;
              }
              _ = _.return;
            }
          f = _;
        }
      }
      function fn(t, e, l, o) {
        t = null;
        for (var f = e, m = !1; f !== null; ) {
          if (!m) {
            if ((f.flags & 524288) !== 0) m = !0;
            else if ((f.flags & 262144) !== 0) break;
          }
          if (f.tag === 10) {
            var _ = f.alternate;
            if (_ === null) throw Error(i(387));
            if (_ = _.memoizedProps, _ !== null) {
              var O = f.type;
              Le(f.pendingProps.value, _.value) || (t !== null ? t.push(O) : t = [O]);
            }
          } else if (f === fs.current) {
            if (_ = f.alternate, _ === null) throw Error(i(387));
            _.memoizedState.memoizedState !== f.memoizedState.memoizedState && (t !== null ? t.push(Na) : t = [Na]);
          }
          f = f.return;
        }
        t !== null && zl(
          e,
          t,
          l,
          o
        ), e.flags |= 262144;
      }
      function qa(t) {
        for (t = t.firstContext; t !== null; ) {
          var e = t.context;
          if (!Le(
            jn ? e._currentValue : e._currentValue2,
            t.memoizedValue
          ))
            return !0;
          t = t.next;
        }
        return !1;
      }
      function wn(t) {
        za = t, On = null, t = t.dependencies, t !== null && (t.firstContext = null);
      }
      function Pt(t) {
        return va(za, t);
      }
      function ba(t, e) {
        return za === null && wn(t), va(t, e);
      }
      function va(t, e) {
        var l = jn ? e._currentValue : e._currentValue2;
        if (e = { context: e, memoizedValue: l, next: null }, On === null) {
          if (t === null) throw Error(i(308));
          On = e, t.dependencies = { lanes: 0, firstContext: e }, t.flags |= 524288;
        } else On = On.next = e;
        return l;
      }
      function _n() {
        return {
          controller: new vb(),
          data: /* @__PURE__ */ new Map(),
          refCount: 0
        };
      }
      function Te(t) {
        t.refCount--, t.refCount === 0 && yb(xb, function() {
          t.controller.abort();
        });
      }
      function kn() {
      }
      function Re(t) {
        t !== Pa && t.next === null && (Pa === null ? ps = Pa = t : Pa = Pa.next = t), hs = !0, Oo || (Oo = !0, pi());
      }
      function Yn(t, e) {
        if (!Ro && hs) {
          Ro = !0;
          do
            for (var l = !1, o = ps; o !== null; ) {
              if (t !== 0) {
                var f = o.pendingLanes;
                if (f === 0) var m = 0;
                else {
                  var _ = o.suspendedLanes, O = o.pingedLanes;
                  m = (1 << 31 - Ue(42 | t) + 1) - 1, m &= f & ~(_ & ~O), m = m & 201326741 ? m & 201326741 | 1 : m ? m | 2 : 0;
                }
                m !== 0 && (l = !0, Ar(o, m));
              } else
                m = Tt, m = U(
                  o,
                  o === Bt ? m : 0,
                  o.cancelPendingCommit !== null || o.timeoutHandle !== Ea
                ), (m & 3) === 0 || E(o, m) || (l = !0, Ar(o, m));
              o = o.next;
            }
          while (l);
          Ro = !1;
        }
      }
      function Cr() {
        Sn();
      }
      function Sn() {
        hs = Oo = !1;
        var t = 0;
        Ta !== 0 && Jg() && (t = Ta);
        for (var e = Me(), l = null, o = ps; o !== null; ) {
          var f = o.next, m = Mr(o, e);
          m === 0 ? (o.next = null, l === null ? ps = f : l.next = f, f === null && (Pa = l)) : (l = o, (t !== 0 || (m & 3) !== 0) && (hs = !0)), o = f;
        }
        re !== 0 && re !== 5 || Yn(t), Ta !== 0 && (Ta = 0);
      }
      function Mr(t, e) {
        for (var l = t.suspendedLanes, o = t.pingedLanes, f = t.expirationTimes, m = t.pendingLanes & -62914561; 0 < m; ) {
          var _ = 31 - Ue(m), O = 1 << _, W = f[_];
          W === -1 ? ((O & l) === 0 || (O & o) !== 0) && (f[_] = Q(O, e)) : W <= e && (t.expiredLanes |= O), m &= ~O;
        }
        if (e = Bt, l = Tt, l = U(
          t,
          t === e ? l : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== Ea
        ), o = t.callbackNode, l === 0 || t === e && (Rt === 2 || Rt === 9) || t.cancelPendingCommit !== null)
          return o !== null && o !== null && To(o), t.callbackNode = null, t.callbackPriority = 0;
        if ((l & 3) === 0 || E(t, l)) {
          if (e = l & -l, e === t.callbackPriority) return e;
          switch (o !== null && To(o), M(l)) {
            case 2:
            case 8:
              l = mb;
              break;
            case 32:
              l = Co;
              break;
            case 268435456:
              l = pb;
              break;
            default:
              l = Co;
          }
          return o = jr.bind(null, t), l = us(l, o), t.callbackPriority = e, t.callbackNode = l, e;
        }
        return o !== null && o !== null && To(o), t.callbackPriority = 2, t.callbackNode = null, 2;
      }
      function jr(t, e) {
        if (re !== 0 && re !== 5)
          return t.callbackNode = null, t.callbackPriority = 0, null;
        var l = t.callbackNode;
        if (Gl() && t.callbackNode !== l)
          return null;
        var o = Tt;
        return o = U(
          t,
          t === Bt ? o : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== Ea
        ), o === 0 ? null : (Bd(t, o, e), Mr(t, Me()), t.callbackNode != null && t.callbackNode === l ? jr.bind(null, t) : null);
      }
      function Ar(t, e) {
        if (Gl()) return null;
        Bd(t, e, !0);
      }
      function pi() {
        e0 ? n0(function() {
          (Nt & 6) !== 0 ? us(
            Rf,
            Cr
          ) : Sn();
        }) : us(
          Rf,
          Cr
        );
      }
      function Tl() {
        if (Ta === 0) {
          var t = tl;
          t === 0 && (t = is, is <<= 1, (is & 261888) === 0 && (is = 256)), Ta = t;
        }
        return Ta;
      }
      function hi(t, e) {
        if (Jl === null) {
          var l = Jl = [];
          Do = 0, tl = Tl(), el = {
            status: "pending",
            value: void 0,
            then: function(o) {
              l.push(o);
            }
          };
        }
        return Do++, e.then(Or, Or), e;
      }
      function Or() {
        if (--Do === 0 && Jl !== null) {
          el !== null && (el.status = "fulfilled");
          var t = Jl;
          Jl = null, tl = 0, el = null;
          for (var e = 0; e < t.length; e++) (0, t[e])();
        }
      }
      function gi(t, e) {
        var l = [], o = {
          status: "pending",
          value: null,
          reason: null,
          then: function(f) {
            l.push(f);
          }
        };
        return t.then(
          function() {
            o.status = "fulfilled", o.value = e;
            for (var f = 0; f < l.length; f++) (0, l[f])(e);
          },
          function(f) {
            for (o.status = "rejected", o.reason = f, f = 0; f < l.length; f++)
              (0, l[f])(void 0);
          }
        ), o;
      }
      function Cl() {
        var t = Ca.current;
        return t !== null ? t : Bt.pooledCache;
      }
      function La(t, e) {
        e === null ? N(Ca, Ca.current) : N(Ca, e.pool);
      }
      function Rr() {
        var t = Cl();
        return t === null ? null : {
          parent: jn ? Kt._currentValue : Kt._currentValue2,
          pool: t
        };
      }
      function ya(t, e) {
        if (Le(t, e)) return !0;
        if (typeof t != "object" || t === null || typeof e != "object" || e === null)
          return !1;
        var l = Object.keys(t), o = Object.keys(e);
        if (l.length !== o.length) return !1;
        for (o = 0; o < l.length; o++) {
          var f = l[o];
          if (!bb.call(e, f) || !Le(t[f], e[f]))
            return !1;
        }
        return !0;
      }
      function st(t) {
        return t = t.status, t === "fulfilled" || t === "rejected";
      }
      function wt(t, e, l) {
        switch (l = t[l], l === void 0 ? t.push(e) : l !== e && (e.then(kn, kn), e = l), e.status) {
          case "fulfilled":
            return e.value;
          case "rejected":
            throw t = e.reason, En(t), t;
          default:
            if (typeof e.status == "string") e.then(kn, kn);
            else {
              if (t = Bt, t !== null && 100 < t.shellSuspendCounter)
                throw Error(i(482));
              t = e, t.status = "pending", t.then(
                function(o) {
                  if (e.status === "pending") {
                    var f = e;
                    f.status = "fulfilled", f.value = o;
                  }
                },
                function(o) {
                  if (e.status === "pending") {
                    var f = e;
                    f.status = "rejected", f.reason = o;
                  }
                }
              );
            }
            switch (e.status) {
              case "fulfilled":
                return e.value;
              case "rejected":
                throw t = e.reason, En(t), t;
            }
            throw Ma = e, nl;
        }
      }
      function vt(t) {
        try {
          var e = t._init;
          return e(t._payload);
        } catch (l) {
          throw l !== null && typeof l == "object" && typeof l.then == "function" ? (Ma = l, nl) : l;
        }
      }
      function Gt() {
        if (Ma === null) throw Error(i(459));
        var t = Ma;
        return Ma = null, t;
      }
      function En(t) {
        if (t === nl || t === gs)
          throw Error(i(483));
      }
      function Zt(t) {
        var e = $l;
        return $l += 1, al === null && (al = []), wt(al, t, e);
      }
      function tn(t, e) {
        e = e.props.ref, t.ref = e !== void 0 ? e : null;
      }
      function Dr(t, e) {
        throw e.$$typeof === Og ? Error(i(525)) : (t = Object.prototype.toString.call(e), Error(
          i(
            31,
            t === "[object Object]" ? "object with keys {" + Object.keys(e).join(", ") + "}" : t
          )
        ));
      }
      function iu(t) {
        function e(V, G) {
          if (t) {
            var $ = V.deletions;
            $ === null ? (V.deletions = [G], V.flags |= 16) : $.push(G);
          }
        }
        function l(V, G) {
          if (!t) return null;
          for (; G !== null; )
            e(V, G), G = G.sibling;
          return null;
        }
        function o(V) {
          for (var G = /* @__PURE__ */ new Map(); V !== null; )
            V.key !== null ? G.set(V.key, V) : G.set(V.index, V), V = V.sibling;
          return G;
        }
        function f(V, G) {
          return V = Mn(V, G), V.index = 0, V.sibling = null, V;
        }
        function m(V, G, $) {
          return V.index = $, t ? ($ = V.alternate, $ !== null ? ($ = $.index, $ < G ? (V.flags |= 67108866, G) : $) : (V.flags |= 67108866, G)) : (V.flags |= 1048576, G);
        }
        function _(V) {
          return t && V.alternate === null && (V.flags |= 67108866), V;
        }
        function O(V, G, $, nt) {
          return G === null || G.tag !== 6 ? (G = fo($, V.mode, nt), G.return = V, G) : (G = f(G, $), G.return = V, G);
        }
        function W(V, G, $, nt) {
          var pt = $.type;
          return pt === Xa ? lt(
            V,
            G,
            $.props.children,
            nt,
            $.key
          ) : G !== null && (G.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === Wn && vt(pt) === G.type) ? (G = f(G, $.props), tn(G, $), G.return = V, G) : (G = as(
            $.type,
            $.key,
            $.props,
            null,
            V.mode,
            nt
          ), tn(G, $), G.return = V, G);
        }
        function tt(V, G, $, nt) {
          return G === null || G.tag !== 4 || G.stateNode.containerInfo !== $.containerInfo || G.stateNode.implementation !== $.implementation ? (G = mo($, V.mode, nt), G.return = V, G) : (G = f(G, $.children || []), G.return = V, G);
        }
        function lt(V, G, $, nt, pt) {
          return G === null || G.tag !== 7 ? (G = Sa(
            $,
            V.mode,
            nt,
            pt
          ), G.return = V, G) : (G = f(G, $), G.return = V, G);
        }
        function et(V, G, $) {
          if (typeof G == "string" && G !== "" || typeof G == "number" || typeof G == "bigint")
            return G = fo(
              "" + G,
              V.mode,
              $
            ), G.return = V, G;
          if (typeof G == "object" && G !== null) {
            switch (G.$$typeof) {
              case ls:
                return $ = as(
                  G.type,
                  G.key,
                  G.props,
                  null,
                  V.mode,
                  $
                ), tn($, G), $.return = V, $;
              case Qa:
                return G = mo(
                  G,
                  V.mode,
                  $
                ), G.return = V, G;
              case Wn:
                return G = vt(G), et(V, G, $);
            }
            if (rs(G) || v(G))
              return G = Sa(
                G,
                V.mode,
                $,
                null
              ), G.return = V, G;
            if (typeof G.then == "function")
              return et(V, Zt(G), $);
            if (G.$$typeof === $n)
              return et(
                V,
                ba(V, G),
                $
              );
            Dr(V, G);
          }
          return null;
        }
        function it(V, G, $, nt) {
          var pt = G !== null ? G.key : null;
          if (typeof $ == "string" && $ !== "" || typeof $ == "number" || typeof $ == "bigint")
            return pt !== null ? null : O(V, G, "" + $, nt);
          if (typeof $ == "object" && $ !== null) {
            switch ($.$$typeof) {
              case ls:
                return $.key === pt ? W(V, G, $, nt) : null;
              case Qa:
                return $.key === pt ? tt(V, G, $, nt) : null;
              case Wn:
                return $ = vt($), it(V, G, $, nt);
            }
            if (rs($) || v($))
              return pt !== null ? null : lt(V, G, $, nt, null);
            if (typeof $.then == "function")
              return it(
                V,
                G,
                Zt($),
                nt
              );
            if ($.$$typeof === $n)
              return it(
                V,
                G,
                ba(V, $),
                nt
              );
            Dr(V, $);
          }
          return null;
        }
        function xt(V, G, $, nt, pt) {
          if (typeof nt == "string" && nt !== "" || typeof nt == "number" || typeof nt == "bigint")
            return V = V.get($) || null, O(G, V, "" + nt, pt);
          if (typeof nt == "object" && nt !== null) {
            switch (nt.$$typeof) {
              case ls:
                return V = V.get(
                  nt.key === null ? $ : nt.key
                ) || null, W(G, V, nt, pt);
              case Qa:
                return V = V.get(
                  nt.key === null ? $ : nt.key
                ) || null, tt(G, V, nt, pt);
              case Wn:
                return nt = vt(nt), xt(
                  V,
                  G,
                  $,
                  nt,
                  pt
                );
            }
            if (rs(nt) || v(nt))
              return V = V.get($) || null, lt(G, V, nt, pt, null);
            if (typeof nt.then == "function")
              return xt(
                V,
                G,
                $,
                Zt(nt),
                pt
              );
            if (nt.$$typeof === $n)
              return xt(
                V,
                G,
                $,
                ba(G, nt),
                pt
              );
            Dr(G, nt);
          }
          return null;
        }
        function he(V, G, $, nt) {
          for (var pt = null, Vt = null, gt = G, At = G = 0, de = null; gt !== null && At < $.length; At++) {
            gt.index > At ? (de = gt, gt = null) : de = gt.sibling;
            var Ot = it(
              V,
              gt,
              $[At],
              nt
            );
            if (Ot === null) {
              gt === null && (gt = de);
              break;
            }
            t && gt && Ot.alternate === null && e(V, gt), G = m(Ot, G, At), Vt === null ? pt = Ot : Vt.sibling = Ot, Vt = Ot, gt = de;
          }
          if (At === $.length)
            return l(V, gt), Mt && X(V, At), pt;
          if (gt === null) {
            for (; At < $.length; At++)
              gt = et(V, $[At], nt), gt !== null && (G = m(
                gt,
                G,
                At
              ), Vt === null ? pt = gt : Vt.sibling = gt, Vt = gt);
            return Mt && X(V, At), pt;
          }
          for (gt = o(gt); At < $.length; At++)
            de = xt(
              gt,
              V,
              At,
              $[At],
              nt
            ), de !== null && (t && de.alternate !== null && gt.delete(
              de.key === null ? At : de.key
            ), G = m(
              de,
              G,
              At
            ), Vt === null ? pt = de : Vt.sibling = de, Vt = de);
          return t && gt.forEach(function(ra) {
            return e(V, ra);
          }), Mt && X(V, At), pt;
        }
        function nr(V, G, $, nt) {
          if ($ == null) throw Error(i(151));
          for (var pt = null, Vt = null, gt = G, At = G = 0, de = null, Ot = $.next(); gt !== null && !Ot.done; At++, Ot = $.next()) {
            gt.index > At ? (de = gt, gt = null) : de = gt.sibling;
            var ra = it(V, gt, Ot.value, nt);
            if (ra === null) {
              gt === null && (gt = de);
              break;
            }
            t && gt && ra.alternate === null && e(V, gt), G = m(ra, G, At), Vt === null ? pt = ra : Vt.sibling = ra, Vt = ra, gt = de;
          }
          if (Ot.done)
            return l(V, gt), Mt && X(V, At), pt;
          if (gt === null) {
            for (; !Ot.done; At++, Ot = $.next())
              Ot = et(V, Ot.value, nt), Ot !== null && (G = m(
                Ot,
                G,
                At
              ), Vt === null ? pt = Ot : Vt.sibling = Ot, Vt = Ot);
            return Mt && X(V, At), pt;
          }
          for (gt = o(gt); !Ot.done; At++, Ot = $.next())
            Ot = xt(
              gt,
              V,
              At,
              Ot.value,
              nt
            ), Ot !== null && (t && Ot.alternate !== null && gt.delete(Ot.key === null ? At : Ot.key), G = m(Ot, G, At), Vt === null ? pt = Ot : Vt.sibling = Ot, Vt = Ot);
          return t && gt.forEach(function(Sb) {
            return e(V, Sb);
          }), Mt && X(V, At), pt;
        }
        function Ra(V, G, $, nt) {
          if (typeof $ == "object" && $ !== null && $.type === Xa && $.key === null && ($ = $.props.children), typeof $ == "object" && $ !== null) {
            switch ($.$$typeof) {
              case ls:
                t: {
                  for (var pt = $.key; G !== null; ) {
                    if (G.key === pt) {
                      if (pt = $.type, pt === Xa) {
                        if (G.tag === 7) {
                          l(
                            V,
                            G.sibling
                          ), nt = f(
                            G,
                            $.props.children
                          ), nt.return = V, V = nt;
                          break t;
                        }
                      } else if (G.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === Wn && vt(pt) === G.type) {
                        l(
                          V,
                          G.sibling
                        ), nt = f(G, $.props), tn(nt, $), nt.return = V, V = nt;
                        break t;
                      }
                      l(V, G);
                      break;
                    } else e(V, G);
                    G = G.sibling;
                  }
                  $.type === Xa ? (nt = Sa(
                    $.props.children,
                    V.mode,
                    nt,
                    $.key
                  ), nt.return = V, V = nt) : (nt = as(
                    $.type,
                    $.key,
                    $.props,
                    null,
                    V.mode,
                    nt
                  ), tn(nt, $), nt.return = V, V = nt);
                }
                return _(V);
              case Qa:
                t: {
                  for (pt = $.key; G !== null; ) {
                    if (G.key === pt)
                      if (G.tag === 4 && G.stateNode.containerInfo === $.containerInfo && G.stateNode.implementation === $.implementation) {
                        l(
                          V,
                          G.sibling
                        ), nt = f(
                          G,
                          $.children || []
                        ), nt.return = V, V = nt;
                        break t;
                      } else {
                        l(V, G);
                        break;
                      }
                    else e(V, G);
                    G = G.sibling;
                  }
                  nt = mo($, V.mode, nt), nt.return = V, V = nt;
                }
                return _(V);
              case Wn:
                return $ = vt($), Ra(
                  V,
                  G,
                  $,
                  nt
                );
            }
            if (rs($))
              return he(
                V,
                G,
                $,
                nt
              );
            if (v($)) {
              if (pt = v($), typeof pt != "function")
                throw Error(i(150));
              return $ = pt.call($), nr(
                V,
                G,
                $,
                nt
              );
            }
            if (typeof $.then == "function")
              return Ra(
                V,
                G,
                Zt($),
                nt
              );
            if ($.$$typeof === $n)
              return Ra(
                V,
                G,
                ba(V, $),
                nt
              );
            Dr(V, $);
          }
          return typeof $ == "string" && $ !== "" || typeof $ == "number" || typeof $ == "bigint" ? ($ = "" + $, G !== null && G.tag === 6 ? (l(V, G.sibling), nt = f(G, $), nt.return = V, V = nt) : (l(V, G), nt = fo($, V.mode, nt), nt.return = V, V = nt), _(V)) : l(V, G);
        }
        return function(V, G, $, nt) {
          try {
            $l = 0;
            var pt = Ra(
              V,
              G,
              $,
              nt
            );
            return al = null, pt;
          } catch (gt) {
            if (gt === nl || gt === gs) throw gt;
            var Vt = r(29, gt, null, V.mode);
            return Vt.lanes = nt, Vt.return = V, Vt;
          } finally {
          }
        };
      }
      function Br() {
        for (var t = ll, e = Ho = ll = 0; e < t; ) {
          var l = We[e];
          We[e++] = null;
          var o = We[e];
          We[e++] = null;
          var f = We[e];
          We[e++] = null;
          var m = We[e];
          if (We[e++] = null, o !== null && f !== null) {
            var _ = o.pending;
            _ === null ? f.next = f : (f.next = _.next, _.next = f), o.pending = f;
          }
          m !== 0 && ou(l, f, m);
        }
      }
      function Hr(t, e, l, o) {
        We[ll++] = t, We[ll++] = e, We[ll++] = l, We[ll++] = o, Ho |= o, t.lanes |= o, t = t.alternate, t !== null && (t.lanes |= o);
      }
      function bi(t, e, l, o) {
        return Hr(t, e, l, o), Ur(t);
      }
      function xa(t, e) {
        return Hr(t, null, null, e), Ur(t);
      }
      function ou(t, e, l) {
        t.lanes |= l;
        var o = t.alternate;
        o !== null && (o.lanes |= l);
        for (var f = !1, m = t.return; m !== null; )
          m.childLanes |= l, o = m.alternate, o !== null && (o.childLanes |= l), m.tag === 22 && (t = m.stateNode, t === null || t._visibility & 1 || (f = !0)), t = m, m = m.return;
        return t.tag === 3 ? (m = t.stateNode, f && e !== null && (f = 31 - Ue(l), t = m.hiddenUpdates, o = t[f], o === null ? t[f] = [e] : o.push(e), e.lane = l | 536870912), m) : null;
      }
      function Ur(t) {
        if (50 < er)
          throw er = 0, $o = null, Error(i(185));
        for (var e = t.return; e !== null; )
          t = e, e = t.return;
        return t.tag === 3 ? t.stateNode : null;
      }
      function vi(t) {
        t.updateQueue = {
          baseState: t.memoizedState,
          firstBaseUpdate: null,
          lastBaseUpdate: null,
          shared: { pending: null, lanes: 0, hiddenCallbacks: null },
          callbacks: null
        };
      }
      function yi(t, e) {
        t = t.updateQueue, e.updateQueue === t && (e.updateQueue = {
          baseState: t.baseState,
          firstBaseUpdate: t.firstBaseUpdate,
          lastBaseUpdate: t.lastBaseUpdate,
          shared: t.shared,
          callbacks: null
        });
      }
      function Kn(t) {
        return { lane: t, tag: 0, payload: null, callback: null, next: null };
      }
      function Vn(t, e, l) {
        var o = t.updateQueue;
        if (o === null) return null;
        if (o = o.shared, (Nt & 2) !== 0) {
          var f = o.pending;
          return f === null ? e.next = e : (e.next = f.next, f.next = e), o.pending = e, e = Ur(t), ou(t, null, l), e;
        }
        return Hr(t, o, e, l), Ur(t);
      }
      function Ml(t, e, l) {
        if (e = e.updateQueue, e !== null && (e = e.shared, (l & 4194048) !== 0)) {
          var o = e.lanes;
          o &= t.pendingLanes, l |= o, e.lanes = l, x(t, l);
        }
      }
      function xi(t, e) {
        var l = t.updateQueue, o = t.alternate;
        if (o !== null && (o = o.updateQueue, l === o)) {
          var f = null, m = null;
          if (l = l.firstBaseUpdate, l !== null) {
            do {
              var _ = {
                lane: l.lane,
                tag: l.tag,
                payload: l.payload,
                callback: null,
                next: null
              };
              m === null ? f = m = _ : m = m.next = _, l = l.next;
            } while (l !== null);
            m === null ? f = m = e : m = m.next = e;
          } else f = m = e;
          l = {
            baseState: o.baseState,
            firstBaseUpdate: f,
            lastBaseUpdate: m,
            shared: o.shared,
            callbacks: o.callbacks
          }, t.updateQueue = l;
          return;
        }
        t = l.lastBaseUpdate, t === null ? l.firstBaseUpdate = e : t.next = e, l.lastBaseUpdate = e;
      }
      function jl() {
        if (Uo) {
          var t = el;
          if (t !== null) throw t;
        }
      }
      function Al(t, e, l, o) {
        Uo = !1;
        var f = t.updateQueue;
        ta = !1;
        var m = f.firstBaseUpdate, _ = f.lastBaseUpdate, O = f.shared.pending;
        if (O !== null) {
          f.shared.pending = null;
          var W = O, tt = W.next;
          W.next = null, _ === null ? m = tt : _.next = tt, _ = W;
          var lt = t.alternate;
          lt !== null && (lt = lt.updateQueue, O = lt.lastBaseUpdate, O !== _ && (O === null ? lt.firstBaseUpdate = tt : O.next = tt, lt.lastBaseUpdate = W));
        }
        if (m !== null) {
          var et = f.baseState;
          _ = 0, lt = tt = W = null, O = m;
          do {
            var it = O.lane & -536870913, xt = it !== O.lane;
            if (xt ? (Tt & it) === it : (o & it) === it) {
              it !== 0 && it === tl && (Uo = !0), lt !== null && (lt = lt.next = {
                lane: 0,
                tag: O.tag,
                payload: O.payload,
                callback: null,
                next: null
              });
              t: {
                var he = t, nr = O;
                it = e;
                var Ra = l;
                switch (nr.tag) {
                  case 1:
                    if (he = nr.payload, typeof he == "function") {
                      et = he.call(
                        Ra,
                        et,
                        it
                      );
                      break t;
                    }
                    et = he;
                    break t;
                  case 3:
                    he.flags = he.flags & -65537 | 128;
                  case 0:
                    if (he = nr.payload, it = typeof he == "function" ? he.call(Ra, et, it) : he, it == null) break t;
                    et = ho({}, et, it);
                    break t;
                  case 2:
                    ta = !0;
                }
              }
              it = O.callback, it !== null && (t.flags |= 64, xt && (t.flags |= 8192), xt = f.callbacks, xt === null ? f.callbacks = [it] : xt.push(it));
            } else
              xt = {
                lane: it,
                tag: O.tag,
                payload: O.payload,
                callback: O.callback,
                next: null
              }, lt === null ? (tt = lt = xt, W = et) : lt = lt.next = xt, _ |= it;
            if (O = O.next, O === null) {
              if (O = f.shared.pending, O === null)
                break;
              xt = O, O = xt.next, xt.next = null, f.lastBaseUpdate = xt, f.shared.pending = null;
            }
          } while (!0);
          lt === null && (W = et), f.baseState = W, f.firstBaseUpdate = tt, f.lastBaseUpdate = lt, m === null && (f.shared.lanes = 0), na |= _, t.lanes = _, t.memoizedState = et;
        }
      }
      function cu(t, e) {
        if (typeof t != "function")
          throw Error(i(191, t));
        t.call(e);
      }
      function uu(t, e) {
        var l = t.callbacks;
        if (l !== null)
          for (t.callbacks = null, t = 0; t < l.length; t++)
            cu(l[t], e);
      }
      function du(t, e) {
        t = Bn, N(vs, t), N(rl, e), Bn = t | e.baseLanes;
      }
      function wi() {
        N(vs, Bn), N(rl, rl.current);
      }
      function _i() {
        Bn = vs.current, k(rl), k(vs);
      }
      function Qn(t) {
        var e = t.alternate;
        N(It, It.current & 1), N(Ge, t), Fe === null && (e === null || rl.current !== null || e.memoizedState !== null) && (Fe = t);
      }
      function ki(t) {
        N(It, It.current), N(Ge, t), Fe === null && (Fe = t);
      }
      function fu(t) {
        t.tag === 22 ? (N(It, It.current), N(Ge, t), Fe === null && (Fe = t)) : Xn();
      }
      function Xn() {
        N(It, It.current), N(Ge, Ge.current);
      }
      function De(t) {
        k(Ge), Fe === t && (Fe = null), k(It);
      }
      function qr(t) {
        for (var e = t; e !== null; ) {
          if (e.tag === 13) {
            var l = e.memoizedState;
            if (l !== null && (l = l.dehydrated, l === null || So(l) || Eo(l)))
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
        throw Error(i(321));
      }
      function Si(t, e) {
        if (e === null) return !1;
        for (var l = 0; l < e.length && l < t.length; l++)
          if (!Le(t[l], e[l])) return !1;
        return !0;
      }
      function Ei(t, e, l, o, f, m) {
        return Rn = m, _t = e, e.memoizedState = null, e.updateQueue = null, e.lanes = 0, mt.H = t === null || t.memoizedState === null ? Lf : qo, Aa = !1, m = l(o, f), Aa = !1, sl && (m = pu(
          e,
          l,
          o,
          f
        )), mu(t), m;
      }
      function mu(t) {
        mt.H = Fl;
        var e = Dt !== null && Dt.next !== null;
        if (Rn = 0, te = Dt = _t = null, ys = !1, Wl = 0, il = null, e) throw Error(i(300));
        t === null || ee || (t = t.dependencies, t !== null && qa(t) && (ee = !0));
      }
      function pu(t, e, l, o) {
        _t = t;
        var f = 0;
        do {
          if (sl && (il = null), Wl = 0, sl = !1, 25 <= f) throw Error(i(301));
          if (f += 1, te = Dt = null, t.updateQueue != null) {
            var m = t.updateQueue;
            m.lastEffect = null, m.events = null, m.stores = null, m.memoCache != null && (m.memoCache.index = 0);
          }
          mt.H = Gf, m = e(l, o);
        } while (sl);
        return m;
      }
      function cg() {
        var t = mt.H, e = t.useState()[0];
        return e = typeof e.then == "function" ? Ol(e) : e, t = t.useState()[0], (Dt !== null ? Dt.memoizedState : null) !== t && (_t.flags |= 1024), e;
      }
      function Ni() {
        var t = xs !== 0;
        return xs = 0, t;
      }
      function zi(t, e, l) {
        e.updateQueue = t.updateQueue, e.flags &= -2053, t.lanes &= ~l;
      }
      function Ti(t) {
        if (ys) {
          for (t = t.memoizedState; t !== null; ) {
            var e = t.queue;
            e !== null && (e.pending = null), t = t.next;
          }
          ys = !1;
        }
        Rn = 0, te = Dt = _t = null, sl = !1, Wl = xs = 0, il = null;
      }
      function _e() {
        var t = {
          memoizedState: null,
          baseState: null,
          baseQueue: null,
          queue: null,
          next: null
        };
        return te === null ? _t.memoizedState = te = t : te = te.next = t, te;
      }
      function Ft() {
        if (Dt === null) {
          var t = _t.alternate;
          t = t !== null ? t.memoizedState : null;
        } else t = Dt.next;
        var e = te === null ? _t.memoizedState : te.next;
        if (e !== null)
          te = e, Dt = t;
        else {
          if (t === null)
            throw _t.alternate === null ? Error(i(467)) : Error(i(310));
          Dt = t, t = {
            memoizedState: Dt.memoizedState,
            baseState: Dt.baseState,
            baseQueue: Dt.baseQueue,
            queue: Dt.queue,
            next: null
          }, te === null ? _t.memoizedState = te = t : te = te.next = t;
        }
        return te;
      }
      function Lr() {
        return { lastEffect: null, events: null, stores: null, memoCache: null };
      }
      function Ol(t) {
        var e = Wl;
        return Wl += 1, il === null && (il = []), t = wt(il, t, e), e = _t, (te === null ? e.memoizedState : te.next) === null && (e = e.alternate, mt.H = e === null || e.memoizedState === null ? Lf : qo), t;
      }
      function Gr(t) {
        if (t !== null && typeof t == "object") {
          if (typeof t.then == "function") return Ol(t);
          if (t.$$typeof === $n) return Pt(t);
        }
        throw Error(i(438, String(t)));
      }
      function Ci(t) {
        var e = null, l = _t.updateQueue;
        if (l !== null && (e = l.memoCache), e == null) {
          var o = _t.alternate;
          o !== null && (o = o.updateQueue, o !== null && (o = o.memoCache, o != null && (e = {
            data: o.data.map(function(f) {
              return f.slice();
            }),
            index: 0
          })));
        }
        if (e == null && (e = { data: [], index: 0 }), l === null && (l = Lr(), _t.updateQueue = l), l.memoCache = e, l = e.data[e.index], l === void 0)
          for (l = e.data[e.index] = Array(t), o = 0; o < t; o++)
            l[o] = Rg;
        return e.index++, l;
      }
      function Nn(t, e) {
        return typeof e == "function" ? e(t) : e;
      }
      function Yr(t) {
        var e = Ft();
        return Mi(e, Dt, t);
      }
      function Mi(t, e, l) {
        var o = t.queue;
        if (o === null) throw Error(i(311));
        o.lastRenderedReducer = l;
        var f = t.baseQueue, m = o.pending;
        if (m !== null) {
          if (f !== null) {
            var _ = f.next;
            f.next = m.next, m.next = _;
          }
          e.baseQueue = f = m, o.pending = null;
        }
        if (m = t.baseState, f === null) t.memoizedState = m;
        else {
          e = f.next;
          var O = _ = null, W = null, tt = e, lt = !1;
          do {
            var et = tt.lane & -536870913;
            if (et !== tt.lane ? (Tt & et) === et : (Rn & et) === et) {
              var it = tt.revertLane;
              if (it === 0)
                W !== null && (W = W.next = {
                  lane: 0,
                  revertLane: 0,
                  gesture: null,
                  action: tt.action,
                  hasEagerState: tt.hasEagerState,
                  eagerState: tt.eagerState,
                  next: null
                }), et === tl && (lt = !0);
              else if ((Rn & it) === it) {
                tt = tt.next, it === tl && (lt = !0);
                continue;
              } else
                et = {
                  lane: 0,
                  revertLane: tt.revertLane,
                  gesture: null,
                  action: tt.action,
                  hasEagerState: tt.hasEagerState,
                  eagerState: tt.eagerState,
                  next: null
                }, W === null ? (O = W = et, _ = m) : W = W.next = et, _t.lanes |= it, na |= it;
              et = tt.action, Aa && l(m, et), m = tt.hasEagerState ? tt.eagerState : l(m, et);
            } else
              it = {
                lane: et,
                revertLane: tt.revertLane,
                gesture: tt.gesture,
                action: tt.action,
                hasEagerState: tt.hasEagerState,
                eagerState: tt.eagerState,
                next: null
              }, W === null ? (O = W = it, _ = m) : W = W.next = it, _t.lanes |= et, na |= et;
            tt = tt.next;
          } while (tt !== null && tt !== e);
          if (W === null ? _ = m : W.next = O, !Le(m, t.memoizedState) && (ee = !0, lt && (l = el, l !== null)))
            throw l;
          t.memoizedState = m, t.baseState = _, t.baseQueue = W, o.lastRenderedState = m;
        }
        return f === null && (o.lanes = 0), [t.memoizedState, o.dispatch];
      }
      function ji(t) {
        var e = Ft(), l = e.queue;
        if (l === null) throw Error(i(311));
        l.lastRenderedReducer = t;
        var o = l.dispatch, f = l.pending, m = e.memoizedState;
        if (f !== null) {
          l.pending = null;
          var _ = f = f.next;
          do
            m = t(m, _.action), _ = _.next;
          while (_ !== f);
          Le(m, e.memoizedState) || (ee = !0), e.memoizedState = m, e.baseQueue === null && (e.baseState = m), l.lastRenderedState = m;
        }
        return [m, o];
      }
      function hu(t, e, l) {
        var o = _t, f = Ft(), m = Mt;
        if (m) {
          if (l === void 0)
            throw Error(i(407));
          l = l();
        } else l = e();
        var _ = !Le(
          (Dt || f).memoizedState,
          l
        );
        if (_ && (f.memoizedState = l, ee = !0), f = f.queue, Ri(vu.bind(null, o, f, t), [
          t
        ]), f.getSnapshot !== e || _ || te !== null && te.memoizedState.tag & 1) {
          if (o.flags |= 2048, Ga(
            9,
            { destroy: void 0 },
            bu.bind(
              null,
              o,
              f,
              l,
              e
            ),
            null
          ), Bt === null) throw Error(i(349));
          m || (Rn & 127) !== 0 || gu(o, e, l);
        }
        return l;
      }
      function gu(t, e, l) {
        t.flags |= 16384, t = { getSnapshot: e, value: l }, e = _t.updateQueue, e === null ? (e = Lr(), _t.updateQueue = e, e.stores = [t]) : (l = e.stores, l === null ? e.stores = [t] : l.push(t));
      }
      function bu(t, e, l, o) {
        e.value = l, e.getSnapshot = o, yu(e) && xu(t);
      }
      function vu(t, e, l) {
        return l(function() {
          yu(e) && xu(t);
        });
      }
      function yu(t) {
        var e = t.getSnapshot;
        t = t.value;
        try {
          var l = e();
          return !Le(t, l);
        } catch {
          return !0;
        }
      }
      function xu(t) {
        var e = xa(t, 2);
        e !== null && Ce(e, t, 2);
      }
      function Ai(t) {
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
          lastRenderedReducer: Nn,
          lastRenderedState: t
        }, e;
      }
      function wu(t, e, l, o) {
        return t.baseState = l, Mi(
          t,
          Dt,
          typeof o == "function" ? o : Nn
        );
      }
      function ug(t, e, l, o, f) {
        if (Qr(t)) throw Error(i(485));
        if (t = e.action, t !== null) {
          var m = {
            payload: f,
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
          mt.T !== null ? l(!0) : m.isTransition = !1, o(m), l = e.pending, l === null ? (m.next = e.pending = m, _u(e, m)) : (m.next = l.next, e.pending = l.next = m);
        }
      }
      function _u(t, e) {
        var l = e.action, o = e.payload, f = t.state;
        if (e.isTransition) {
          var m = mt.T, _ = {};
          mt.T = _;
          try {
            var O = l(f, o), W = mt.S;
            W !== null && W(_, O), ku(t, e, O);
          } catch (tt) {
            Oi(t, e, tt);
          } finally {
            m !== null && _.types !== null && (m.types = _.types), mt.T = m;
          }
        } else
          try {
            m = l(f, o), ku(t, e, m);
          } catch (tt) {
            Oi(t, e, tt);
          }
      }
      function ku(t, e, l) {
        l !== null && typeof l == "object" && typeof l.then == "function" ? l.then(
          function(o) {
            Su(t, e, o);
          },
          function(o) {
            return Oi(t, e, o);
          }
        ) : Su(t, e, l);
      }
      function Su(t, e, l) {
        e.status = "fulfilled", e.value = l, Eu(e), t.state = l, e = t.pending, e !== null && (l = e.next, l === e ? t.pending = null : (l = l.next, e.next = l, _u(t, l)));
      }
      function Oi(t, e, l) {
        var o = t.pending;
        if (t.pending = null, o !== null) {
          o = o.next;
          do
            e.status = "rejected", e.reason = l, Eu(e), e = e.next;
          while (e !== o);
        }
        t.action = null;
      }
      function Eu(t) {
        t = t.listeners;
        for (var e = 0; e < t.length; e++) (0, t[e])();
      }
      function Nu(t, e) {
        return e;
      }
      function zu(t, e) {
        if (Mt) {
          var l = Bt.formState;
          if (l !== null) {
            t: {
              var o = _t;
              if (Mt) {
                if (Yt) {
                  var f = z0(
                    Yt,
                    $e
                  );
                  if (f) {
                    Yt = _f(f), o = T0(f);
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
          lastRenderedReducer: Nu,
          lastRenderedState: e
        }, l.queue = o, l = Qu.bind(
          null,
          _t,
          o
        ), o.dispatch = l, o = Ai(!1);
        var m = Ui.bind(
          null,
          _t,
          !1,
          o.queue
        );
        return o = _e(), f = {
          state: e,
          dispatch: null,
          action: t,
          pending: null
        }, o.queue = f, l = ug.bind(
          null,
          _t,
          f,
          m,
          l
        ), f.dispatch = l, o.memoizedState = t, [e, l, !1];
      }
      function Tu(t) {
        var e = Ft();
        return Cu(e, Dt, t);
      }
      function Cu(t, e, l) {
        if (e = Mi(
          t,
          e,
          Nu
        )[0], t = Yr(Nn)[0], typeof e == "object" && e !== null && typeof e.then == "function")
          try {
            var o = Ol(e);
          } catch (_) {
            throw _ === nl ? gs : _;
          }
        else o = e;
        e = Ft();
        var f = e.queue, m = f.dispatch;
        return l !== e.memoizedState && (_t.flags |= 2048, Ga(
          9,
          { destroy: void 0 },
          dg.bind(null, f, l),
          null
        )), [o, m, t];
      }
      function dg(t, e) {
        t.action = e;
      }
      function Mu(t) {
        var e = Ft(), l = Dt;
        if (l !== null)
          return Cu(e, l, t);
        Ft(), e = e.memoizedState, l = Ft();
        var o = l.queue.dispatch;
        return l.memoizedState = t, [e, o, !1];
      }
      function Ga(t, e, l, o) {
        return t = { tag: t, create: l, deps: o, inst: e, next: null }, e = _t.updateQueue, e === null && (e = Lr(), _t.updateQueue = e), l = e.lastEffect, l === null ? e.lastEffect = t.next = t : (o = l.next, l.next = t, t.next = o, e.lastEffect = t), t;
      }
      function ju() {
        return Ft().memoizedState;
      }
      function Kr(t, e, l, o) {
        var f = _e();
        _t.flags |= t, f.memoizedState = Ga(
          1 | e,
          { destroy: void 0 },
          l,
          o === void 0 ? null : o
        );
      }
      function Vr(t, e, l, o) {
        var f = Ft();
        o = o === void 0 ? null : o;
        var m = f.memoizedState.inst;
        Dt !== null && o !== null && Si(o, Dt.memoizedState.deps) ? f.memoizedState = Ga(e, m, l, o) : (_t.flags |= t, f.memoizedState = Ga(
          1 | e,
          m,
          l,
          o
        ));
      }
      function Au(t, e) {
        Kr(8390656, 8, t, e);
      }
      function Ri(t, e) {
        Vr(2048, 8, t, e);
      }
      function fg(t) {
        _t.flags |= 4;
        var e = _t.updateQueue;
        if (e === null)
          e = Lr(), _t.updateQueue = e, e.events = [t];
        else {
          var l = e.events;
          l === null ? e.events = [t] : l.push(t);
        }
      }
      function Ou(t) {
        var e = Ft().memoizedState;
        return fg({ ref: e, nextImpl: t }), function() {
          if ((Nt & 2) !== 0)
            throw Error(i(440));
          return e.impl.apply(void 0, arguments);
        };
      }
      function Ru(t, e) {
        return Vr(4, 2, t, e);
      }
      function Du(t, e) {
        return Vr(4, 4, t, e);
      }
      function Bu(t, e) {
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
      function Hu(t, e, l) {
        l = l != null ? l.concat([t]) : null, Vr(
          4,
          4,
          Bu.bind(null, e, t),
          l
        );
      }
      function Di() {
      }
      function Uu(t, e) {
        var l = Ft();
        e = e === void 0 ? null : e;
        var o = l.memoizedState;
        return e !== null && Si(e, o[1]) ? o[0] : (l.memoizedState = [t, e], t);
      }
      function qu(t, e) {
        var l = Ft();
        e = e === void 0 ? null : e;
        var o = l.memoizedState;
        if (e !== null && Si(e, o[1]))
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
      function Bi(t, e, l) {
        return l === void 0 || (Rn & 1073741824) !== 0 && (Tt & 261930) === 0 ? t.memoizedState = e : (t.memoizedState = l, t = Dd(), _t.lanes |= t, na |= t, l);
      }
      function Lu(t, e, l, o) {
        return Le(l, e) ? l : rl.current !== null ? (t = Bi(t, l, o), Le(t, e) || (ee = !0), t) : (Rn & 42) === 0 || (Rn & 1073741824) !== 0 && (Tt & 261930) === 0 ? (ee = !0, t.memoizedState = l) : (t = Dd(), _t.lanes |= t, na |= t, e);
      }
      function Gu(t, e, l, o, f) {
        var m = An();
        ce(
          m !== 0 && 8 > m ? m : 8
        );
        var _ = mt.T, O = {};
        mt.T = O, Ui(t, !1, e, l);
        try {
          var W = f(), tt = mt.S;
          if (tt !== null && tt(O, W), W !== null && typeof W == "object" && typeof W.then == "function") {
            var lt = gi(
              W,
              o
            );
            Rl(
              t,
              e,
              lt,
              Be(t)
            );
          } else
            Rl(
              t,
              e,
              o,
              Be(t)
            );
        } catch (et) {
          Rl(
            t,
            e,
            { then: function() {
            }, status: "rejected", reason: et },
            Be()
          );
        } finally {
          ce(m), _ !== null && O.types !== null && (_.types = O.types), mt.T = _;
        }
      }
      function Yu(t) {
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
            lastRenderedReducer: Nn,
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
            lastRenderedReducer: Nn,
            lastRenderedState: l
          },
          next: null
        }, t.memoizedState = e, t = t.alternate, t !== null && (t.memoizedState = e), e;
      }
      function Hi() {
        return Pt(Na);
      }
      function Ku() {
        return Ft().memoizedState;
      }
      function Vu() {
        return Ft().memoizedState;
      }
      function mg(t) {
        for (var e = t.return; e !== null; ) {
          switch (e.tag) {
            case 24:
            case 3:
              var l = Be();
              t = Kn(l);
              var o = Vn(e, t, l);
              o !== null && (Ce(o, e, l), Ml(o, e, l)), e = { cache: _n() }, t.payload = e;
              return;
          }
          e = e.return;
        }
      }
      function pg(t, e, l) {
        var o = Be();
        l = {
          lane: o,
          revertLane: 0,
          gesture: null,
          action: l,
          hasEagerState: !1,
          eagerState: null,
          next: null
        }, Qr(t) ? Xu(e, l) : (l = bi(t, e, l, o), l !== null && (Ce(l, t, o), Zu(l, e, o)));
      }
      function Qu(t, e, l) {
        var o = Be();
        Rl(t, e, l, o);
      }
      function Rl(t, e, l, o) {
        var f = {
          lane: o,
          revertLane: 0,
          gesture: null,
          action: l,
          hasEagerState: !1,
          eagerState: null,
          next: null
        };
        if (Qr(t)) Xu(e, f);
        else {
          var m = t.alternate;
          if (t.lanes === 0 && (m === null || m.lanes === 0) && (m = e.lastRenderedReducer, m !== null))
            try {
              var _ = e.lastRenderedState, O = m(_, l);
              if (f.hasEagerState = !0, f.eagerState = O, Le(O, _))
                return Hr(t, e, f, 0), Bt === null && Br(), !1;
            } catch {
            } finally {
            }
          if (l = bi(t, e, f, o), l !== null)
            return Ce(l, t, o), Zu(l, e, o), !0;
        }
        return !1;
      }
      function Ui(t, e, l, o) {
        if (o = {
          lane: 2,
          revertLane: Tl(),
          gesture: null,
          action: o,
          hasEagerState: !1,
          eagerState: null,
          next: null
        }, Qr(t)) {
          if (e) throw Error(i(479));
        } else
          e = bi(
            t,
            l,
            o,
            2
          ), e !== null && Ce(e, t, 2);
      }
      function Qr(t) {
        var e = t.alternate;
        return t === _t || e !== null && e === _t;
      }
      function Xu(t, e) {
        sl = ys = !0;
        var l = t.pending;
        l === null ? e.next = e : (e.next = l.next, l.next = e), t.pending = e;
      }
      function Zu(t, e, l) {
        if ((l & 4194048) !== 0) {
          var o = e.lanes;
          o &= t.pendingLanes, l |= o, e.lanes = l, x(t, l);
        }
      }
      function qi(t, e, l, o) {
        e = t.memoizedState, l = l(o, e), l = l == null ? e : ho({}, e, l), t.memoizedState = l, t.lanes === 0 && (t.updateQueue.baseState = l);
      }
      function Ju(t, e, l, o, f, m, _) {
        return t = t.stateNode, typeof t.shouldComponentUpdate == "function" ? t.shouldComponentUpdate(o, m, _) : e.prototype && e.prototype.isPureReactComponent ? !ya(l, o) || !ya(f, m) : !0;
      }
      function $u(t, e, l, o) {
        t = e.state, typeof e.componentWillReceiveProps == "function" && e.componentWillReceiveProps(l, o), typeof e.UNSAFE_componentWillReceiveProps == "function" && e.UNSAFE_componentWillReceiveProps(l, o), e.state !== t && Lo.enqueueReplaceState(e, e.state, null);
      }
      function wa(t, e) {
        var l = e;
        if ("ref" in e) {
          l = {};
          for (var o in e)
            o !== "ref" && (l[o] = e[o]);
        }
        if (t = t.defaultProps) {
          l === e && (l = ho({}, l));
          for (var f in t)
            l[f] === void 0 && (l[f] = t[f]);
        }
        return l;
      }
      function Xr(t, e) {
        try {
          var l = t.onUncaughtError;
          l(e.value, { componentStack: e.stack });
        } catch (o) {
          setTimeout(function() {
            throw o;
          });
        }
      }
      function Wu(t, e, l) {
        try {
          var o = t.onCaughtError;
          o(l.value, {
            componentStack: l.stack,
            errorBoundary: e.tag === 1 ? e.stateNode : null
          });
        } catch (f) {
          setTimeout(function() {
            throw f;
          });
        }
      }
      function Li(t, e, l) {
        return l = Kn(l), l.tag = 3, l.payload = { element: null }, l.callback = function() {
          Xr(t, e);
        }, l;
      }
      function Fu(t) {
        return t = Kn(t), t.tag = 3, t;
      }
      function Iu(t, e, l, o) {
        var f = l.type.getDerivedStateFromError;
        if (typeof f == "function") {
          var m = o.value;
          t.payload = function() {
            return f(m);
          }, t.callback = function() {
            Wu(e, l, o);
          };
        }
        var _ = l.stateNode;
        _ !== null && typeof _.componentDidCatch == "function" && (t.callback = function() {
          Wu(e, l, o), typeof f != "function" && (aa === null ? aa = /* @__PURE__ */ new Set([this]) : aa.add(this));
          var O = o.stack;
          this.componentDidCatch(o.value, {
            componentStack: O !== null ? O : ""
          });
        });
      }
      function hg(t, e, l, o, f) {
        if (l.flags |= 32768, o !== null && typeof o == "object" && typeof o.then == "function") {
          if (e = l.alternate, e !== null && fn(
            e,
            l,
            f,
            !0
          ), l = Ge.current, l !== null) {
            switch (l.tag) {
              case 31:
              case 13:
                return Fe === null ? es() : l.alternate === null && $t === 0 && ($t = 3), l.flags &= -257, l.flags |= 65536, l.lanes = f, o === bs ? l.flags |= 16384 : (e = l.updateQueue, e === null ? l.updateQueue = /* @__PURE__ */ new Set([o]) : e.add(o), co(t, o, f)), !1;
              case 22:
                return l.flags |= 65536, o === bs ? l.flags |= 16384 : (e = l.updateQueue, e === null ? (e = {
                  transitions: null,
                  markerInstances: null,
                  retryQueue: /* @__PURE__ */ new Set([o])
                }, l.updateQueue = e) : (l = e.retryQueue, l === null ? e.retryQueue = /* @__PURE__ */ new Set([o]) : l.add(o)), co(t, o, f)), !1;
            }
            throw Error(i(435, l.tag));
          }
          return co(t, o, f), es(), !1;
        }
        if (Mt)
          return e = Ge.current, e !== null ? ((e.flags & 65536) === 0 && (e.flags |= 256), e.flags |= 65536, e.lanes = f, o !== Ao && (t = Error(i(422), { cause: o }), ga(
            P(t, l)
          ))) : (o !== Ao && (e = Error(i(423), {
            cause: o
          }), ga(
            P(e, l)
          )), t = t.current.alternate, t.flags |= 65536, f &= -f, t.lanes |= f, o = P(o, l), f = Li(
            t.stateNode,
            o,
            f
          ), xi(t, f), $t !== 4 && ($t = 2)), !1;
        var m = Error(i(520), { cause: o });
        if (m = P(m, l), Pl === null ? Pl = [m] : Pl.push(m), $t !== 4 && ($t = 2), e === null) return !0;
        o = P(o, l), l = e;
        do {
          switch (l.tag) {
            case 3:
              return l.flags |= 65536, t = f & -f, l.lanes |= t, t = Li(l.stateNode, o, t), xi(l, t), !1;
            case 1:
              if (e = l.type, m = l.stateNode, (l.flags & 128) === 0 && (typeof e.getDerivedStateFromError == "function" || m !== null && typeof m.componentDidCatch == "function" && (aa === null || !aa.has(
                m
              ))))
                return l.flags |= 65536, f &= -f, l.lanes |= f, f = Fu(f), Iu(
                  f,
                  t,
                  l,
                  o
                ), xi(l, f), !1;
          }
          l = l.return;
        } while (l !== null);
        return !1;
      }
      function fe(t, e, l, o) {
        e.child = t === null ? qf(e, null, l, o) : ja(
          e,
          t.child,
          l,
          o
        );
      }
      function Pu(t, e, l, o, f) {
        l = l.render;
        var m = e.ref;
        if ("ref" in o) {
          var _ = {};
          for (var O in o)
            O !== "ref" && (_[O] = o[O]);
        } else _ = o;
        return wn(e), o = Ei(
          t,
          e,
          l,
          _,
          m,
          f
        ), O = Ni(), t !== null && !ee ? (zi(t, e, f), zn(t, e, f)) : (Mt && O && Z(e), e.flags |= 1, fe(t, e, o, f), e.child);
      }
      function td(t, e, l, o, f) {
        if (t === null) {
          var m = l.type;
          return typeof m == "function" && !uo(m) && m.defaultProps === void 0 && l.compare === null ? (e.tag = 15, e.type = m, ed(
            t,
            e,
            m,
            o,
            f
          )) : (t = as(
            l.type,
            null,
            o,
            e,
            e.mode,
            f
          ), t.ref = e.ref, t.return = e, e.child = t);
        }
        if (m = t.child, !Zi(t, f)) {
          var _ = m.memoizedProps;
          if (l = l.compare, l = l !== null ? l : ya, l(_, o) && t.ref === e.ref)
            return zn(
              t,
              e,
              f
            );
        }
        return e.flags |= 1, t = Mn(m, o), t.ref = e.ref, t.return = e, e.child = t;
      }
      function ed(t, e, l, o, f) {
        if (t !== null) {
          var m = t.memoizedProps;
          if (ya(m, o) && t.ref === e.ref)
            if (ee = !1, e.pendingProps = o = m, Zi(t, f))
              (t.flags & 131072) !== 0 && (ee = !0);
            else
              return e.lanes = t.lanes, zn(t, e, f);
        }
        return Gi(
          t,
          e,
          l,
          o,
          f
        );
      }
      function nd(t, e, l, o) {
        var f = o.children, m = t !== null ? t.memoizedState : null;
        if (t === null && e.stateNode === null && (e.stateNode = {
          _visibility: 1,
          _pendingMarkers: null,
          _retryCache: null,
          _transitions: null
        }), o.mode === "hidden") {
          if ((e.flags & 128) !== 0) {
            if (m = m !== null ? m.baseLanes | l : l, t !== null) {
              for (o = e.child = t.child, f = 0; o !== null; )
                f = f | o.lanes | o.childLanes, o = o.sibling;
              o = f & ~m;
            } else o = 0, e.child = null;
            return ad(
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
            ), m !== null ? du(e, m) : wi(), fu(e);
          else
            return o = e.lanes = 536870912, ad(
              t,
              e,
              m !== null ? m.baseLanes | l : l,
              l,
              o
            );
        } else
          m !== null ? (La(e, m.cachePool), du(e, m), Xn(), e.memoizedState = null) : (t !== null && La(e, null), wi(), Xn());
        return fe(t, e, f, l), e.child;
      }
      function Dl(t, e) {
        return t !== null && t.tag === 22 || e.stateNode !== null || (e.stateNode = {
          _visibility: 1,
          _pendingMarkers: null,
          _retryCache: null,
          _transitions: null
        }), e.sibling;
      }
      function ad(t, e, l, o, f) {
        var m = Cl();
        return m = m === null ? null : {
          parent: jn ? Kt._currentValue : Kt._currentValue2,
          pool: m
        }, e.memoizedState = {
          baseLanes: l,
          cachePool: m
        }, t !== null && La(e, null), wi(), fu(e), t !== null && fn(t, e, o, !0), e.childLanes = f, null;
      }
      function Zr(t, e) {
        return e = $r(
          { mode: e.mode, children: e.children },
          t.mode
        ), e.ref = t.ref, t.child = e, e.return = t, e;
      }
      function ld(t, e, l) {
        return ja(e, t.child, null, l), t = Zr(
          e,
          e.pendingProps
        ), t.flags |= 2, De(e), e.memoizedState = null, t;
      }
      function gg(t, e, l) {
        var o = e.pendingProps, f = (e.flags & 128) !== 0;
        if (e.flags &= -129, t === null) {
          if (Mt) {
            if (o.mode === "hidden")
              return t = Zr(e, o), e.lanes = 536870912, Dl(null, t);
            if (ki(e), (t = Yt) ? (t = H0(
              t,
              $e
            ), t !== null && (e.memoizedState = {
              dehydrated: t,
              treeContext: Fn !== null ? { id: hn, overflow: gn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = ef(t), l.return = e, e.child = l, pe = e, Yt = null)) : t = null, t === null) throw bt(e);
            return e.lanes = 536870912, null;
          }
          return Zr(e, o);
        }
        var m = t.memoizedState;
        if (m !== null) {
          var _ = m.dehydrated;
          if (ki(e), f)
            if (e.flags & 256)
              e.flags &= -257, e = ld(
                t,
                e,
                l
              );
            else if (e.memoizedState !== null)
              e.child = t.child, e.flags |= 128, e = null;
            else throw Error(i(558));
          else if (ee || fn(
            t,
            e,
            l,
            !1
          ), f = (l & t.childLanes) !== 0, ee || f) {
            if (o = Bt, o !== null && (_ = z(o, l), _ !== 0 && _ !== m.retryLane))
              throw m.retryLane = _, xa(t, _), Ce(o, t, _), Go;
            es(), e = ld(
              t,
              e,
              l
            );
          } else
            t = m.treeContext, xe && (Yt = A0(_), pe = e, Mt = !0, Pn = null, $e = !1, t !== null && at(e, t)), e = Zr(e, o), e.flags |= 4096;
          return e;
        }
        return t = Mn(t.child, {
          mode: o.mode,
          children: o.children
        }), t.ref = e.ref, e.child = t, t.return = e, t;
      }
      function Jr(t, e) {
        var l = e.ref;
        if (l === null)
          t !== null && t.ref !== null && (e.flags |= 4194816);
        else {
          if (typeof l != "function" && typeof l != "object")
            throw Error(i(284));
          (t === null || t.ref !== l) && (e.flags |= 4194816);
        }
      }
      function Gi(t, e, l, o, f) {
        return wn(e), l = Ei(
          t,
          e,
          l,
          o,
          void 0,
          f
        ), o = Ni(), t !== null && !ee ? (zi(t, e, f), zn(t, e, f)) : (Mt && o && Z(e), e.flags |= 1, fe(t, e, l, f), e.child);
      }
      function rd(t, e, l, o, f, m) {
        return wn(e), e.updateQueue = null, l = pu(
          e,
          o,
          l,
          f
        ), mu(t), o = Ni(), t !== null && !ee ? (zi(t, e, m), zn(t, e, m)) : (Mt && o && Z(e), e.flags |= 1, fe(t, e, l, m), e.child);
      }
      function sd(t, e, l, o, f) {
        if (wn(e), e.stateNode === null) {
          var m = Wa, _ = l.contextType;
          typeof _ == "object" && _ !== null && (m = Pt(_)), m = new l(o, m), e.memoizedState = m.state !== null && m.state !== void 0 ? m.state : null, m.updater = Lo, e.stateNode = m, m._reactInternals = e, m = e.stateNode, m.props = o, m.state = e.memoizedState, m.refs = {}, vi(e), _ = l.contextType, m.context = typeof _ == "object" && _ !== null ? Pt(_) : Wa, m.state = e.memoizedState, _ = l.getDerivedStateFromProps, typeof _ == "function" && (qi(
            e,
            l,
            _,
            o
          ), m.state = e.memoizedState), typeof l.getDerivedStateFromProps == "function" || typeof m.getSnapshotBeforeUpdate == "function" || typeof m.UNSAFE_componentWillMount != "function" && typeof m.componentWillMount != "function" || (_ = m.state, typeof m.componentWillMount == "function" && m.componentWillMount(), typeof m.UNSAFE_componentWillMount == "function" && m.UNSAFE_componentWillMount(), _ !== m.state && Lo.enqueueReplaceState(
            m,
            m.state,
            null
          ), Al(e, o, m, f), jl(), m.state = e.memoizedState), typeof m.componentDidMount == "function" && (e.flags |= 4194308), o = !0;
        } else if (t === null) {
          m = e.stateNode;
          var O = e.memoizedProps, W = wa(l, O);
          m.props = W;
          var tt = m.context, lt = l.contextType;
          _ = Wa, typeof lt == "object" && lt !== null && (_ = Pt(lt));
          var et = l.getDerivedStateFromProps;
          lt = typeof et == "function" || typeof m.getSnapshotBeforeUpdate == "function", O = e.pendingProps !== O, lt || typeof m.UNSAFE_componentWillReceiveProps != "function" && typeof m.componentWillReceiveProps != "function" || (O || tt !== _) && $u(
            e,
            m,
            o,
            _
          ), ta = !1;
          var it = e.memoizedState;
          m.state = it, Al(e, o, m, f), jl(), tt = e.memoizedState, O || it !== tt || ta ? (typeof et == "function" && (qi(
            e,
            l,
            et,
            o
          ), tt = e.memoizedState), (W = ta || Ju(
            e,
            l,
            W,
            o,
            it,
            tt,
            _
          )) ? (lt || typeof m.UNSAFE_componentWillMount != "function" && typeof m.componentWillMount != "function" || (typeof m.componentWillMount == "function" && m.componentWillMount(), typeof m.UNSAFE_componentWillMount == "function" && m.UNSAFE_componentWillMount()), typeof m.componentDidMount == "function" && (e.flags |= 4194308)) : (typeof m.componentDidMount == "function" && (e.flags |= 4194308), e.memoizedProps = o, e.memoizedState = tt), m.props = o, m.state = tt, m.context = _, o = W) : (typeof m.componentDidMount == "function" && (e.flags |= 4194308), o = !1);
        } else {
          m = e.stateNode, yi(t, e), _ = e.memoizedProps, lt = wa(l, _), m.props = lt, et = e.pendingProps, it = m.context, tt = l.contextType, W = Wa, typeof tt == "object" && tt !== null && (W = Pt(tt)), O = l.getDerivedStateFromProps, (tt = typeof O == "function" || typeof m.getSnapshotBeforeUpdate == "function") || typeof m.UNSAFE_componentWillReceiveProps != "function" && typeof m.componentWillReceiveProps != "function" || (_ !== et || it !== W) && $u(
            e,
            m,
            o,
            W
          ), ta = !1, it = e.memoizedState, m.state = it, Al(e, o, m, f), jl();
          var xt = e.memoizedState;
          _ !== et || it !== xt || ta || t !== null && t.dependencies !== null && qa(t.dependencies) ? (typeof O == "function" && (qi(
            e,
            l,
            O,
            o
          ), xt = e.memoizedState), (lt = ta || Ju(
            e,
            l,
            lt,
            o,
            it,
            xt,
            W
          ) || t !== null && t.dependencies !== null && qa(t.dependencies)) ? (tt || typeof m.UNSAFE_componentWillUpdate != "function" && typeof m.componentWillUpdate != "function" || (typeof m.componentWillUpdate == "function" && m.componentWillUpdate(o, xt, W), typeof m.UNSAFE_componentWillUpdate == "function" && m.UNSAFE_componentWillUpdate(
            o,
            xt,
            W
          )), typeof m.componentDidUpdate == "function" && (e.flags |= 4), typeof m.getSnapshotBeforeUpdate == "function" && (e.flags |= 1024)) : (typeof m.componentDidUpdate != "function" || _ === t.memoizedProps && it === t.memoizedState || (e.flags |= 4), typeof m.getSnapshotBeforeUpdate != "function" || _ === t.memoizedProps && it === t.memoizedState || (e.flags |= 1024), e.memoizedProps = o, e.memoizedState = xt), m.props = o, m.state = xt, m.context = W, o = lt) : (typeof m.componentDidUpdate != "function" || _ === t.memoizedProps && it === t.memoizedState || (e.flags |= 4), typeof m.getSnapshotBeforeUpdate != "function" || _ === t.memoizedProps && it === t.memoizedState || (e.flags |= 1024), o = !1);
        }
        return m = o, Jr(t, e), o = (e.flags & 128) !== 0, m || o ? (m = e.stateNode, l = o && typeof l.getDerivedStateFromError != "function" ? null : m.render(), e.flags |= 1, t !== null && o ? (e.child = ja(
          e,
          t.child,
          null,
          f
        ), e.child = ja(
          e,
          null,
          l,
          f
        )) : fe(t, e, l, f), e.memoizedState = m.state, t = e.child) : t = zn(
          t,
          e,
          f
        ), t;
      }
      function id(t, e, l, o) {
        return ze(), e.flags |= 256, fe(t, e, l, o), e.child;
      }
      function Yi(t) {
        return { baseLanes: t, cachePool: Rr() };
      }
      function Ki(t, e, l) {
        return t = t !== null ? t.childLanes & ~l : 0, e && (t |= Ke), t;
      }
      function od(t, e, l) {
        var o = e.pendingProps, f = !1, m = (e.flags & 128) !== 0, _;
        if ((_ = m) || (_ = t !== null && t.memoizedState === null ? !1 : (It.current & 2) !== 0), _ && (f = !0, e.flags &= -129), _ = (e.flags & 32) !== 0, e.flags &= -33, t === null) {
          if (Mt) {
            if (f ? Qn(e) : Xn(), (t = Yt) ? (t = U0(
              t,
              $e
            ), t !== null && (e.memoizedState = {
              dehydrated: t,
              treeContext: Fn !== null ? { id: hn, overflow: gn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = ef(t), l.return = e, e.child = l, pe = e, Yt = null)) : t = null, t === null) throw bt(e);
            return Eo(t) ? e.lanes = 32 : e.lanes = 536870912, null;
          }
          var O = o.children;
          return o = o.fallback, f ? (Xn(), f = e.mode, O = $r(
            { mode: "hidden", children: O },
            f
          ), o = Sa(
            o,
            f,
            l,
            null
          ), O.return = e, o.return = e, O.sibling = o, e.child = O, o = e.child, o.memoizedState = Yi(l), o.childLanes = Ki(
            t,
            _,
            l
          ), e.memoizedState = Yo, Dl(null, o)) : (Qn(e), Vi(e, O));
        }
        var W = t.memoizedState;
        if (W !== null && (O = W.dehydrated, O !== null)) {
          if (m)
            e.flags & 256 ? (Qn(e), e.flags &= -257, e = Qi(
              t,
              e,
              l
            )) : e.memoizedState !== null ? (Xn(), e.child = t.child, e.flags |= 128, e = null) : (Xn(), O = o.fallback, f = e.mode, o = $r(
              { mode: "visible", children: o.children },
              f
            ), O = Sa(
              O,
              f,
              l,
              null
            ), O.flags |= 2, o.return = e, O.return = e, o.sibling = O, e.child = o, ja(
              e,
              t.child,
              null,
              l
            ), o = e.child, o.memoizedState = Yi(l), o.childLanes = Ki(
              t,
              _,
              l
            ), e.memoizedState = Yo, e = Dl(null, o));
          else if (Qn(e), Eo(O))
            _ = E0(O).digest, o = Error(i(419)), o.stack = "", o.digest = _, ga({ value: o, source: null, stack: null }), e = Qi(
              t,
              e,
              l
            );
          else if (ee || fn(
            t,
            e,
            l,
            !1
          ), _ = (l & t.childLanes) !== 0, ee || _) {
            if (_ = Bt, _ !== null && (o = z(
              _,
              l
            ), o !== 0 && o !== W.retryLane))
              throw W.retryLane = o, xa(t, o), Ce(_, t, o), Go;
            So(O) || es(), e = Qi(
              t,
              e,
              l
            );
          } else
            So(O) ? (e.flags |= 192, e.child = t.child, e = null) : (t = W.treeContext, xe && (Yt = O0(
              O
            ), pe = e, Mt = !0, Pn = null, $e = !1, t !== null && at(e, t)), e = Vi(
              e,
              o.children
            ), e.flags |= 4096);
          return e;
        }
        return f ? (Xn(), O = o.fallback, f = e.mode, W = t.child, m = W.sibling, o = Mn(W, {
          mode: "hidden",
          children: o.children
        }), o.subtreeFlags = W.subtreeFlags & 65011712, m !== null ? O = Mn(
          m,
          O
        ) : (O = Sa(
          O,
          f,
          l,
          null
        ), O.flags |= 2), O.return = e, o.return = e, o.sibling = O, e.child = o, Dl(null, o), o = e.child, O = t.child.memoizedState, O === null ? O = Yi(l) : (f = O.cachePool, f !== null ? (W = jn ? Kt._currentValue : Kt._currentValue2, f = f.parent !== W ? { parent: W, pool: W } : f) : f = Rr(), O = {
          baseLanes: O.baseLanes | l,
          cachePool: f
        }), o.memoizedState = O, o.childLanes = Ki(
          t,
          _,
          l
        ), e.memoizedState = Yo, Dl(t.child, o)) : (Qn(e), l = t.child, t = l.sibling, l = Mn(l, {
          mode: "visible",
          children: o.children
        }), l.return = e, l.sibling = null, t !== null && (_ = e.deletions, _ === null ? (e.deletions = [t], e.flags |= 16) : _.push(t)), e.child = l, e.memoizedState = null, l);
      }
      function Vi(t, e) {
        return e = $r(
          { mode: "visible", children: e },
          t.mode
        ), e.return = t, t.child = e;
      }
      function $r(t, e) {
        return t = r(22, t, null, e), t.lanes = 0, t;
      }
      function Qi(t, e, l) {
        return ja(e, t.child, null, l), t = Vi(
          e,
          e.pendingProps.children
        ), t.flags |= 2, e.memoizedState = null, t;
      }
      function cd(t, e, l) {
        t.lanes |= e;
        var o = t.alternate;
        o !== null && (o.lanes |= e), qt(t.return, e, l);
      }
      function Xi(t, e, l, o, f, m) {
        var _ = t.memoizedState;
        _ === null ? t.memoizedState = {
          isBackwards: e,
          rendering: null,
          renderingStartTime: 0,
          last: o,
          tail: l,
          tailMode: f,
          treeForkCount: m
        } : (_.isBackwards = e, _.rendering = null, _.renderingStartTime = 0, _.last = o, _.tail = l, _.tailMode = f, _.treeForkCount = m);
      }
      function ud(t, e, l) {
        var o = e.pendingProps, f = o.revealOrder, m = o.tail;
        o = o.children;
        var _ = It.current, O = (_ & 2) !== 0;
        if (O ? (_ = _ & 1 | 2, e.flags |= 128) : _ &= 1, N(It, _), fe(t, e, o, l), o = Mt ? Xl : 0, !O && t !== null && (t.flags & 128) !== 0)
          t: for (t = e.child; t !== null; ) {
            if (t.tag === 13)
              t.memoizedState !== null && cd(t, l, e);
            else if (t.tag === 19)
              cd(t, l, e);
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
        switch (f) {
          case "forwards":
            for (l = e.child, f = null; l !== null; )
              t = l.alternate, t !== null && qr(t) === null && (f = l), l = l.sibling;
            l = f, l === null ? (f = e.child, e.child = null) : (f = l.sibling, l.sibling = null), Xi(
              e,
              !1,
              f,
              l,
              m,
              o
            );
            break;
          case "backwards":
          case "unstable_legacy-backwards":
            for (l = null, f = e.child, e.child = null; f !== null; ) {
              if (t = f.alternate, t !== null && qr(t) === null) {
                e.child = f;
                break;
              }
              t = f.sibling, f.sibling = l, l = f, f = t;
            }
            Xi(
              e,
              !0,
              l,
              null,
              m,
              o
            );
            break;
          case "together":
            Xi(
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
      function zn(t, e, l) {
        if (t !== null && (e.dependencies = t.dependencies), na |= e.lanes, (l & e.childLanes) === 0)
          if (t !== null) {
            if (fn(
              t,
              e,
              l,
              !1
            ), (l & e.childLanes) === 0)
              return null;
          } else return null;
        if (t !== null && e.child !== t.child)
          throw Error(i(153));
        if (e.child !== null) {
          for (t = e.child, l = Mn(t, t.pendingProps), e.child = l, l.return = e; t.sibling !== null; )
            t = t.sibling, l = l.sibling = Mn(t, t.pendingProps), l.return = e;
          l.sibling = null;
        }
        return e.child;
      }
      function Zi(t, e) {
        return (t.lanes & e) !== 0 ? !0 : (t = t.dependencies, !!(t !== null && qa(t)));
      }
      function bg(t, e, l) {
        switch (e.tag) {
          case 3:
            rt(
              e,
              e.stateNode.containerInfo
            ), dn(e, Kt, t.memoizedState.cache), ze();
            break;
          case 27:
          case 5:
            kt(e);
            break;
          case 4:
            rt(
              e,
              e.stateNode.containerInfo
            );
            break;
          case 10:
            dn(
              e,
              e.type,
              e.memoizedProps.value
            );
            break;
          case 31:
            if (e.memoizedState !== null)
              return e.flags |= 128, ki(e), null;
            break;
          case 13:
            var o = e.memoizedState;
            if (o !== null)
              return o.dehydrated !== null ? (Qn(e), e.flags |= 128, null) : (l & e.child.childLanes) !== 0 ? od(
                t,
                e,
                l
              ) : (Qn(e), t = zn(
                t,
                e,
                l
              ), t !== null ? t.sibling : null);
            Qn(e);
            break;
          case 19:
            var f = (t.flags & 128) !== 0;
            if (o = (l & e.childLanes) !== 0, o || (fn(
              t,
              e,
              l,
              !1
            ), o = (l & e.childLanes) !== 0), f) {
              if (o)
                return ud(
                  t,
                  e,
                  l
                );
              e.flags |= 128;
            }
            if (f = e.memoizedState, f !== null && (f.rendering = null, f.tail = null, f.lastEffect = null), N(It, It.current), o) break;
            return null;
          case 22:
            return e.lanes = 0, nd(
              t,
              e,
              l,
              e.pendingProps
            );
          case 24:
            dn(e, Kt, t.memoizedState.cache);
        }
        return zn(t, e, l);
      }
      function dd(t, e, l) {
        if (t !== null)
          if (t.memoizedProps !== e.pendingProps)
            ee = !0;
          else {
            if (!Zi(t, l) && (e.flags & 128) === 0)
              return ee = !1, bg(
                t,
                e,
                l
              );
            ee = (t.flags & 131072) !== 0;
          }
        else
          ee = !1, Mt && (e.flags & 1048576) !== 0 && C(e, Xl, e.index);
        switch (e.lanes = 0, e.tag) {
          case 16:
            t: {
              var o = e.pendingProps;
              if (t = vt(e.elementType), e.type = t, typeof t == "function")
                uo(t) ? (o = wa(t, o), e.tag = 1, e = sd(
                  null,
                  e,
                  t,
                  o,
                  l
                )) : (e.tag = 0, e = Gi(
                  null,
                  e,
                  t,
                  o,
                  l
                ));
              else {
                if (t != null) {
                  var f = t.$$typeof;
                  if (f === bo) {
                    e.tag = 11, e = Pu(
                      null,
                      e,
                      t,
                      o,
                      l
                    );
                    break t;
                  } else if (f === xo) {
                    e.tag = 14, e = td(
                      null,
                      e,
                      t,
                      o,
                      l
                    );
                    break t;
                  }
                }
                throw e = h(t) || t, Error(i(306, e, ""));
              }
            }
            return e;
          case 0:
            return Gi(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 1:
            return o = e.type, f = wa(
              o,
              e.pendingProps
            ), sd(
              t,
              e,
              o,
              f,
              l
            );
          case 3:
            t: {
              if (rt(
                e,
                e.stateNode.containerInfo
              ), t === null) throw Error(i(387));
              var m = e.pendingProps;
              f = e.memoizedState, o = f.element, yi(t, e), Al(e, m, null, l);
              var _ = e.memoizedState;
              if (m = _.cache, dn(e, Kt, m), m !== f.cache && zl(
                e,
                [Kt],
                l,
                !0
              ), jl(), m = _.element, xe && f.isDehydrated)
                if (f = {
                  element: m,
                  isDehydrated: !1,
                  cache: _.cache
                }, e.updateQueue.baseState = f, e.memoizedState = f, e.flags & 256) {
                  e = id(
                    t,
                    e,
                    m,
                    l
                  );
                  break t;
                } else if (m !== o) {
                  o = P(
                    Error(i(424)),
                    e
                  ), ga(o), e = id(
                    t,
                    e,
                    m,
                    l
                  );
                  break t;
                } else
                  for (xe && (Yt = j0(
                    e.stateNode.containerInfo
                  ), pe = e, Mt = !0, Pn = null, $e = !0), l = qf(
                    e,
                    null,
                    m,
                    l
                  ), e.child = l; l; )
                    l.flags = l.flags & -3 | 4096, l = l.sibling;
              else {
                if (ze(), m === o) {
                  e = zn(
                    t,
                    e,
                    l
                  );
                  break t;
                }
                fe(t, e, m, l);
              }
              e = e.child;
            }
            return e;
          case 26:
            if (ln)
              return Jr(t, e), t === null ? (l = Ef(
                e.type,
                null,
                e.pendingProps,
                null
              )) ? e.memoizedState = l : Mt || (e.stateNode = lb(
                e.type,
                e.pendingProps,
                In.current,
                e
              )) : e.memoizedState = Ef(
                e.type,
                t.memoizedProps,
                e.pendingProps,
                t.memoizedState
              ), null;
          case 27:
            if (le)
              return kt(e), t === null && le && Mt && (o = e.stateNode = jf(
                e.type,
                e.pendingProps,
                In.current,
                me.current,
                !1
              ), pe = e, $e = !0, Yt = R0(
                e.type,
                o,
                Yt
              )), fe(
                t,
                e,
                e.pendingProps.children,
                l
              ), Jr(t, e), t === null && (e.flags |= 4194304), e.child;
          case 5:
            return t === null && Mt && (eb(
              e.type,
              e.pendingProps,
              me.current
            ), (f = o = Yt) && (o = D0(
              o,
              e.type,
              e.pendingProps,
              $e
            ), o !== null ? (e.stateNode = o, pe = e, Yt = M0(o), $e = !1, f = !0) : f = !1), f || bt(e)), kt(e), f = e.type, m = e.pendingProps, _ = t !== null ? t.memoizedProps : null, o = m.children, ss(f, m) ? o = null : _ !== null && ss(f, _) && (e.flags |= 32), e.memoizedState !== null && (f = Ei(
              t,
              e,
              cg,
              null,
              null,
              l
            ), jn ? Na._currentValue = f : Na._currentValue2 = f), Jr(t, e), fe(t, e, o, l), e.child;
          case 6:
            return t === null && Mt && (nb(
              e.pendingProps,
              me.current
            ), (t = l = Yt) && (l = B0(
              l,
              e.pendingProps,
              $e
            ), l !== null ? (e.stateNode = l, pe = e, Yt = null, t = !0) : t = !1), t || bt(e)), null;
          case 13:
            return od(t, e, l);
          case 4:
            return rt(
              e,
              e.stateNode.containerInfo
            ), o = e.pendingProps, t === null ? e.child = ja(
              e,
              null,
              o,
              l
            ) : fe(t, e, o, l), e.child;
          case 11:
            return Pu(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 7:
            return fe(
              t,
              e,
              e.pendingProps,
              l
            ), e.child;
          case 8:
            return fe(
              t,
              e,
              e.pendingProps.children,
              l
            ), e.child;
          case 12:
            return fe(
              t,
              e,
              e.pendingProps.children,
              l
            ), e.child;
          case 10:
            return o = e.pendingProps, dn(e, e.type, o.value), fe(
              t,
              e,
              o.children,
              l
            ), e.child;
          case 9:
            return f = e.type._context, o = e.pendingProps.children, wn(e), f = Pt(f), o = o(f), e.flags |= 1, fe(t, e, o, l), e.child;
          case 14:
            return td(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 15:
            return ed(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 19:
            return ud(
              t,
              e,
              l
            );
          case 31:
            return gg(t, e, l);
          case 22:
            return nd(
              t,
              e,
              l,
              e.pendingProps
            );
          case 24:
            return wn(e), o = Pt(Kt), t === null ? (f = Cl(), f === null && (f = Bt, m = _n(), f.pooledCache = m, m.refCount++, m !== null && (f.pooledCacheLanes |= l), f = m), e.memoizedState = {
              parent: o,
              cache: f
            }, vi(e), dn(e, Kt, f)) : ((t.lanes & l) !== 0 && (yi(t, e), Al(e, null, null, l), jl()), f = t.memoizedState, m = e.memoizedState, f.parent !== o ? (f = { parent: o, cache: o }, e.memoizedState = f, e.lanes === 0 && (e.memoizedState = e.updateQueue.baseState = f), dn(e, Kt, o)) : (o = m.cache, dn(e, Kt, o), o !== f.cache && zl(
              e,
              [Kt],
              l,
              !0
            ))), fe(
              t,
              e,
              e.pendingProps.children,
              l
            ), e.child;
          case 29:
            throw e.pendingProps;
        }
        throw Error(i(156, e.tag));
      }
      function en(t) {
        t.flags |= 4;
      }
      function Wr(t) {
        pn && (t.flags |= 8);
      }
      function fd(t, e) {
        if (t !== null && t.child === e.child) return !1;
        if ((e.flags & 16) !== 0) return !0;
        for (t = e.child; t !== null; ) {
          if ((t.flags & 8218) !== 0 || (t.subtreeFlags & 8218) !== 0)
            return !0;
          t = t.sibling;
        }
        return !1;
      }
      function Ji(t, e, l, o) {
        if (ye)
          for (l = e.child; l !== null; ) {
            if (l.tag === 5 || l.tag === 6)
              _o(t, l.stateNode);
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
        else if (pn)
          for (var f = e.child; f !== null; ) {
            if (f.tag === 5) {
              var m = f.stateNode;
              l && o && (m = xf(
                m,
                f.type,
                f.memoizedProps
              )), _o(t, m);
            } else if (f.tag === 6)
              m = f.stateNode, l && o && (m = wf(
                m,
                f.memoizedProps
              )), _o(t, m);
            else if (f.tag !== 4) {
              if (f.tag === 22 && f.memoizedState !== null)
                m = f.child, m !== null && (m.return = f), Ji(t, f, !0, !0);
              else if (f.child !== null) {
                f.child.return = f, f = f.child;
                continue;
              }
            }
            if (f === e) break;
            for (; f.sibling === null; ) {
              if (f.return === null || f.return === e)
                return;
              f = f.return;
            }
            f.sibling.return = f.return, f = f.sibling;
          }
      }
      function md(t, e, l, o) {
        var f = !1;
        if (pn)
          for (var m = e.child; m !== null; ) {
            if (m.tag === 5) {
              var _ = m.stateNode;
              l && o && (_ = xf(
                _,
                m.type,
                m.memoizedProps
              )), vf(t, _);
            } else if (m.tag === 6)
              _ = m.stateNode, l && o && (_ = wf(
                _,
                m.memoizedProps
              )), vf(t, _);
            else if (m.tag !== 4) {
              if (m.tag === 22 && m.memoizedState !== null)
                f = m.child, f !== null && (f.return = m), md(t, m, !0, !0), f = !0;
              else if (m.child !== null) {
                m.child.return = m, m = m.child;
                continue;
              }
            }
            if (m === e) break;
            for (; m.sibling === null; ) {
              if (m.return === null || m.return === e)
                return f;
              m = m.return;
            }
            m.sibling.return = m.return, m = m.sibling;
          }
        return f;
      }
      function pd(t, e) {
        if (pn && fd(t, e)) {
          t = e.stateNode;
          var l = t.containerInfo, o = bf();
          md(o, e, !1, !1), t.pendingChildren = o, en(e), S0(l, o);
        }
      }
      function $i(t, e, l, o) {
        if (ye)
          t.memoizedProps !== o && en(e);
        else if (pn) {
          var f = t.stateNode, m = t.memoizedProps;
          if ((t = fd(t, e)) || m !== o) {
            var _ = me.current;
            m = k0(
              f,
              l,
              m,
              o,
              !t,
              null
            ), m === f ? e.stateNode = f : (Wr(e), ff(
              m,
              l,
              o,
              _
            ) && en(e), e.stateNode = m, t && Ji(m, e, !1, !1));
          } else e.stateNode = f;
        }
      }
      function Wi(t, e, l, o, f) {
        if ((t.mode & 32) !== 0 && (l === null ? Wg(e, o) : Fg(e, l, o))) {
          if (t.flags |= 16777216, (f & 335544128) === f || ko(e, o))
            if (pf(t.stateNode, e, o))
              t.flags |= 8192;
            else if (Ld()) t.flags |= 8192;
            else
              throw Ma = bs, Bo;
        } else t.flags &= -16777217;
      }
      function hd(t, e) {
        if (sb(e)) {
          if (t.flags |= 16777216, !Mf(e))
            if (Ld()) t.flags |= 8192;
            else
              throw Ma = bs, Bo;
        } else t.flags &= -16777217;
      }
      function Fr(t, e) {
        e !== null && (t.flags |= 4), t.flags & 16384 && (e = t.tag !== 22 ? Y() : 536870912, t.lanes |= e, ul |= e);
      }
      function Bl(t, e) {
        if (!Mt)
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
          for (var f = t.child; f !== null; )
            l |= f.lanes | f.childLanes, o |= f.subtreeFlags & 65011712, o |= f.flags & 65011712, f.return = t, f = f.sibling;
        else
          for (f = t.child; f !== null; )
            l |= f.lanes | f.childLanes, o |= f.subtreeFlags, o |= f.flags, f.return = t, f = f.sibling;
        return t.subtreeFlags |= o, t.childLanes = l, e;
      }
      function vg(t, e, l) {
        var o = e.pendingProps;
        switch (I(e), e.tag) {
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
            return l = e.stateNode, o = null, t !== null && (o = t.memoizedState.cache), e.memoizedState.cache !== o && (e.flags |= 2048), Pe(Kt), ft(), l.pendingContext && (l.context = l.pendingContext, l.pendingContext = null), (t === null || t.child === null) && (Ne(e) ? en(e) : t === null || t.memoizedState.isDehydrated && (e.flags & 256) === 0 || (e.flags |= 1024, Oe())), pd(t, e), Ht(e), null;
          case 26:
            if (ln) {
              var f = e.type, m = e.memoizedState;
              return t === null ? (en(e), m !== null ? (Ht(e), hd(
                e,
                m
              )) : (Ht(e), Wi(
                e,
                f,
                null,
                o,
                l
              ))) : m ? m !== t.memoizedState ? (en(e), Ht(e), hd(
                e,
                m
              )) : (Ht(e), e.flags &= -16777217) : (m = t.memoizedProps, ye ? m !== o && en(e) : $i(
                t,
                e,
                f,
                o
              ), Ht(e), Wi(
                e,
                f,
                m,
                o,
                l
              )), null;
            }
          case 27:
            if (le) {
              if (Wt(e), l = In.current, f = e.type, t !== null && e.stateNode != null)
                ye ? t.memoizedProps !== o && en(e) : $i(t, e, f, o);
              else {
                if (!o) {
                  if (e.stateNode === null)
                    throw Error(i(166));
                  return Ht(e), null;
                }
                t = me.current, Ne(e) ? cn(e, t) : (t = jf(
                  f,
                  o,
                  l,
                  t,
                  !0
                ), e.stateNode = t, en(e));
              }
              return Ht(e), null;
            }
          case 5:
            if (Wt(e), f = e.type, t !== null && e.stateNode != null)
              $i(t, e, f, o);
            else {
              if (!o) {
                if (e.stateNode === null)
                  throw Error(i(166));
                return Ht(e), null;
              }
              if (m = me.current, Ne(e))
                cn(e, m), $0(
                  e.stateNode,
                  f,
                  o,
                  m
                ) && (e.flags |= 64);
              else {
                var _ = Yg(
                  f,
                  o,
                  In.current,
                  m,
                  e
                );
                Wr(e), Ji(_, e, !1, !1), e.stateNode = _, ff(
                  _,
                  f,
                  o,
                  m
                ) && en(e);
              }
            }
            return Ht(e), Wi(
              e,
              e.type,
              t === null ? null : t.memoizedProps,
              e.pendingProps,
              l
            ), null;
          case 6:
            if (t && e.stateNode != null)
              l = t.memoizedProps, ye ? l !== o && en(e) : pn && (l !== o ? (t = In.current, l = me.current, Wr(e), e.stateNode = mf(
                o,
                t,
                l,
                e
              )) : e.stateNode = t.stateNode);
            else {
              if (typeof o != "string" && e.stateNode === null)
                throw Error(i(166));
              if (t = In.current, l = me.current, Ne(e)) {
                if (!xe) throw Error(i(176));
                if (t = e.stateNode, l = e.memoizedProps, o = null, f = pe, f !== null)
                  switch (f.tag) {
                    case 27:
                    case 5:
                      o = f.memoizedProps;
                  }
                L0(
                  t,
                  l,
                  e,
                  o
                ) || bt(e, !0);
              } else
                Wr(e), e.stateNode = mf(
                  o,
                  t,
                  l,
                  e
                );
            }
            return Ht(e), null;
          case 31:
            if (l = e.memoizedState, t === null || t.memoizedState !== null) {
              if (o = Ne(e), l !== null) {
                if (t === null) {
                  if (!o) throw Error(i(318));
                  if (!xe) throw Error(i(556));
                  if (t = e.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(i(557));
                  G0(t, e);
                } else
                  ze(), (e.flags & 128) === 0 && (e.memoizedState = null), e.flags |= 4;
                Ht(e), t = !1;
              } else
                l = Oe(), t !== null && t.memoizedState !== null && (t.memoizedState.hydrationErrors = l), t = !0;
              if (!t)
                return e.flags & 256 ? (De(e), e) : (De(e), null);
              if ((e.flags & 128) !== 0)
                throw Error(i(558));
            }
            return Ht(e), null;
          case 13:
            if (o = e.memoizedState, t === null || t.memoizedState !== null && t.memoizedState.dehydrated !== null) {
              if (f = Ne(e), o !== null && o.dehydrated !== null) {
                if (t === null) {
                  if (!f) throw Error(i(318));
                  if (!xe) throw Error(i(344));
                  if (f = e.memoizedState, f = f !== null ? f.dehydrated : null, !f) throw Error(i(317));
                  Y0(f, e);
                } else
                  ze(), (e.flags & 128) === 0 && (e.memoizedState = null), e.flags |= 4;
                Ht(e), f = !1;
              } else
                f = Oe(), t !== null && t.memoizedState !== null && (t.memoizedState.hydrationErrors = f), f = !0;
              if (!f)
                return e.flags & 256 ? (De(e), e) : (De(e), null);
            }
            return De(e), (e.flags & 128) !== 0 ? (e.lanes = l, e) : (l = o !== null, t = t !== null && t.memoizedState !== null, l && (o = e.child, f = null, o.alternate !== null && o.alternate.memoizedState !== null && o.alternate.memoizedState.cachePool !== null && (f = o.alternate.memoizedState.cachePool.pool), m = null, o.memoizedState !== null && o.memoizedState.cachePool !== null && (m = o.memoizedState.cachePool.pool), m !== f && (o.flags |= 2048)), l !== t && l && (e.child.flags |= 8192), Fr(e, e.updateQueue), Ht(e), null);
          case 4:
            return ft(), pd(t, e), t === null && Xg(e.stateNode.containerInfo), Ht(e), null;
          case 10:
            return Pe(e.type), Ht(e), null;
          case 19:
            if (k(It), o = e.memoizedState, o === null) return Ht(e), null;
            if (f = (e.flags & 128) !== 0, m = o.rendering, m === null)
              if (f) Bl(o, !1);
              else {
                if ($t !== 0 || t !== null && (t.flags & 128) !== 0)
                  for (t = e.child; t !== null; ) {
                    if (m = qr(t), m !== null) {
                      for (e.flags |= 128, Bl(o, !1), t = m.updateQueue, e.updateQueue = t, Fr(e, t), e.subtreeFlags = 0, t = l, l = e.child; l !== null; )
                        tf(l, t), l = l.sibling;
                      return N(
                        It,
                        It.current & 1 | 2
                      ), Mt && X(e, o.treeForkCount), e.child;
                    }
                    t = t.sibling;
                  }
                o.tail !== null && Me() > tr && (e.flags |= 128, f = !0, Bl(o, !1), e.lanes = 4194304);
              }
            else {
              if (!f)
                if (t = qr(m), t !== null) {
                  if (e.flags |= 128, f = !0, t = t.updateQueue, e.updateQueue = t, Fr(e, t), Bl(o, !0), o.tail === null && o.tailMode === "hidden" && !m.alternate && !Mt)
                    return Ht(e), null;
                } else
                  2 * Me() - o.renderingStartTime > tr && l !== 536870912 && (e.flags |= 128, f = !0, Bl(o, !1), e.lanes = 4194304);
              o.isBackwards ? (m.sibling = e.child, e.child = m) : (t = o.last, t !== null ? t.sibling = m : e.child = m, o.last = m);
            }
            return o.tail !== null ? (t = o.tail, o.rendering = t, o.tail = t.sibling, o.renderingStartTime = Me(), t.sibling = null, l = It.current, N(
              It,
              f ? l & 1 | 2 : l & 1
            ), Mt && X(e, o.treeForkCount), t) : (Ht(e), null);
          case 22:
          case 23:
            return De(e), _i(), o = e.memoizedState !== null, t !== null ? t.memoizedState !== null !== o && (e.flags |= 8192) : o && (e.flags |= 8192), o ? (l & 536870912) !== 0 && (e.flags & 128) === 0 && (Ht(e), e.subtreeFlags & 6 && (e.flags |= 8192)) : Ht(e), l = e.updateQueue, l !== null && Fr(e, l.retryQueue), l = null, t !== null && t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), o = null, e.memoizedState !== null && e.memoizedState.cachePool !== null && (o = e.memoizedState.cachePool.pool), o !== l && (e.flags |= 2048), t !== null && k(Ca), null;
          case 24:
            return l = null, t !== null && (l = t.memoizedState.cache), e.memoizedState.cache !== l && (e.flags |= 2048), Pe(Kt), Ht(e), null;
          case 25:
            return null;
          case 30:
            return null;
        }
        throw Error(i(156, e.tag));
      }
      function yg(t, e) {
        switch (I(e), e.tag) {
          case 1:
            return t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 3:
            return Pe(Kt), ft(), t = e.flags, (t & 65536) !== 0 && (t & 128) === 0 ? (e.flags = t & -65537 | 128, e) : null;
          case 26:
          case 27:
          case 5:
            return Wt(e), null;
          case 31:
            if (e.memoizedState !== null) {
              if (De(e), e.alternate === null)
                throw Error(i(340));
              ze();
            }
            return t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 13:
            if (De(e), t = e.memoizedState, t !== null && t.dehydrated !== null) {
              if (e.alternate === null)
                throw Error(i(340));
              ze();
            }
            return t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 19:
            return k(It), null;
          case 4:
            return ft(), null;
          case 10:
            return Pe(e.type), null;
          case 22:
          case 23:
            return De(e), _i(), t !== null && k(Ca), t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 24:
            return Pe(Kt), null;
          case 25:
            return null;
          default:
            return null;
        }
      }
      function gd(t, e) {
        switch (I(e), e.tag) {
          case 3:
            Pe(Kt), ft();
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
            e.memoizedState !== null && De(e);
            break;
          case 13:
            De(e);
            break;
          case 19:
            k(It);
            break;
          case 10:
            Pe(e.type);
            break;
          case 22:
          case 23:
            De(e), _i(), t !== null && k(Ca);
            break;
          case 24:
            Pe(Kt);
        }
      }
      function Hl(t, e) {
        try {
          var l = e.updateQueue, o = l !== null ? l.lastEffect : null;
          if (o !== null) {
            var f = o.next;
            l = f;
            do {
              if ((l.tag & t) === t) {
                o = void 0;
                var m = l.create, _ = l.inst;
                o = m(), _.destroy = o;
              }
              l = l.next;
            } while (l !== f);
          }
        } catch (O) {
          jt(e, e.return, O);
        }
      }
      function Zn(t, e, l) {
        try {
          var o = e.updateQueue, f = o !== null ? o.lastEffect : null;
          if (f !== null) {
            var m = f.next;
            o = m;
            do {
              if ((o.tag & t) === t) {
                var _ = o.inst, O = _.destroy;
                if (O !== void 0) {
                  _.destroy = void 0, f = e;
                  var W = l, tt = O;
                  try {
                    tt();
                  } catch (lt) {
                    jt(
                      f,
                      W,
                      lt
                    );
                  }
                }
              }
              o = o.next;
            } while (o !== m);
          }
        } catch (lt) {
          jt(e, e.return, lt);
        }
      }
      function bd(t) {
        var e = t.updateQueue;
        if (e !== null) {
          var l = t.stateNode;
          try {
            uu(e, l);
          } catch (o) {
            jt(t, t.return, o);
          }
        }
      }
      function vd(t, e, l) {
        l.props = wa(
          t.type,
          t.memoizedProps
        ), l.state = t.memoizedState;
        try {
          l.componentWillUnmount();
        } catch (o) {
          jt(t, e, o);
        }
      }
      function Ul(t, e) {
        try {
          var l = t.ref;
          if (l !== null) {
            switch (t.tag) {
              case 26:
              case 27:
              case 5:
                var o = Yl(t.stateNode);
                break;
              case 30:
                o = t.stateNode;
                break;
              default:
                o = t.stateNode;
            }
            typeof l == "function" ? t.refCleanup = l(o) : l.current = o;
          }
        } catch (f) {
          jt(t, e, f);
        }
      }
      function mn(t, e) {
        var l = t.ref, o = t.refCleanup;
        if (l !== null)
          if (typeof o == "function")
            try {
              o();
            } catch (f) {
              jt(t, e, f);
            } finally {
              t.refCleanup = null, t = t.alternate, t != null && (t.refCleanup = null);
            }
          else if (typeof l == "function")
            try {
              l(null);
            } catch (f) {
              jt(t, e, f);
            }
          else l.current = null;
      }
      function yd(t) {
        var e = t.type, l = t.memoizedProps, o = t.stateNode;
        try {
          f0(o, e, l, t);
        } catch (f) {
          jt(t, t.return, f);
        }
      }
      function Fi(t, e, l) {
        try {
          m0(
            t.stateNode,
            t.type,
            l,
            e,
            t
          );
        } catch (o) {
          jt(t, t.return, o);
        }
      }
      function xd(t) {
        return t.tag === 5 || t.tag === 3 || (ln ? t.tag === 26 : !1) || (le ? t.tag === 27 && Ja(t.type) : !1) || t.tag === 4;
      }
      function Ii(t) {
        t: for (; ; ) {
          for (; t.sibling === null; ) {
            if (t.return === null || xd(t.return)) return null;
            t = t.return;
          }
          for (t.sibling.return = t.return, t = t.sibling; t.tag !== 5 && t.tag !== 6 && t.tag !== 18; ) {
            if (le && t.tag === 27 && Ja(t.type) || t.flags & 2 || t.child === null || t.tag === 4) continue t;
            t.child.return = t, t = t.child;
          }
          if (!(t.flags & 2)) return t.stateNode;
        }
      }
      function Pi(t, e, l) {
        var o = t.tag;
        if (o === 5 || o === 6)
          t = t.stateNode, e ? h0(l, t, e) : u0(l, t);
        else if (o !== 4 && (le && o === 27 && Ja(t.type) && (l = t.stateNode, e = null), t = t.child, t !== null))
          for (Pi(t, e, l), t = t.sibling; t !== null; )
            Pi(t, e, l), t = t.sibling;
      }
      function Ir(t, e, l) {
        var o = t.tag;
        if (o === 5 || o === 6)
          t = t.stateNode, e ? p0(l, t, e) : c0(l, t);
        else if (o !== 4 && (le && o === 27 && Ja(t.type) && (l = t.stateNode), t = t.child, t !== null))
          for (Ir(t, e, l), t = t.sibling; t !== null; )
            Ir(t, e, l), t = t.sibling;
      }
      function wd(t, e, l) {
        t = t.containerInfo;
        try {
          yf(t, l);
        } catch (o) {
          jt(e, e.return, o);
        }
      }
      function _d(t) {
        var e = t.stateNode, l = t.memoizedProps;
        try {
          ob(
            t.type,
            l,
            e,
            t
          );
        } catch (o) {
          jt(t, t.return, o);
        }
      }
      function xg(t, e) {
        for (Lg(t.containerInfo), ue = e; ue !== null; )
          if (t = ue, e = t.child, (t.subtreeFlags & 1028) !== 0 && e !== null)
            e.return = t, ue = e;
          else
            for (; ue !== null; ) {
              t = ue;
              var l = t.alternate;
              switch (e = t.flags, t.tag) {
                case 0:
                  if ((e & 4) !== 0 && (e = t.updateQueue, e = e !== null ? e.events : null, e !== null))
                    for (var o = 0; o < e.length; o++) {
                      var f = e[o];
                      f.ref.impl = f.nextImpl;
                    }
                  break;
                case 11:
                case 15:
                  break;
                case 1:
                  if ((e & 1024) !== 0 && l !== null) {
                    e = void 0, o = t, f = l.memoizedProps, l = l.memoizedState;
                    var m = o.stateNode;
                    try {
                      var _ = wa(
                        o.type,
                        f
                      );
                      e = m.getSnapshotBeforeUpdate(
                        _,
                        l
                      ), m.__reactInternalSnapshotBeforeUpdate = e;
                    } catch (O) {
                      jt(o, o.return, O);
                    }
                  }
                  break;
                case 3:
                  (e & 1024) !== 0 && ye && _0(t.stateNode.containerInfo);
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
                    throw Error(i(163));
              }
              if (e = t.sibling, e !== null) {
                e.return = t.return, ue = e;
                break;
              }
              ue = t.return;
            }
      }
      function kd(t, e, l) {
        var o = l.flags;
        switch (l.tag) {
          case 0:
          case 11:
          case 15:
            Tn(t, l), o & 4 && Hl(5, l);
            break;
          case 1:
            if (Tn(t, l), o & 4)
              if (t = l.stateNode, e === null)
                try {
                  t.componentDidMount();
                } catch (_) {
                  jt(l, l.return, _);
                }
              else {
                var f = wa(
                  l.type,
                  e.memoizedProps
                );
                e = e.memoizedState;
                try {
                  t.componentDidUpdate(
                    f,
                    e,
                    t.__reactInternalSnapshotBeforeUpdate
                  );
                } catch (_) {
                  jt(
                    l,
                    l.return,
                    _
                  );
                }
              }
            o & 64 && bd(l), o & 512 && Ul(l, l.return);
            break;
          case 3:
            if (Tn(t, l), o & 64 && (o = l.updateQueue, o !== null)) {
              if (t = null, l.child !== null)
                switch (l.child.tag) {
                  case 27:
                  case 5:
                    t = Yl(l.child.stateNode);
                    break;
                  case 1:
                    t = l.child.stateNode;
                }
              try {
                uu(o, t);
              } catch (_) {
                jt(l, l.return, _);
              }
            }
            break;
          case 27:
            le && e === null && o & 4 && _d(l);
          case 26:
          case 5:
            if (Tn(t, l), e === null) {
              if (o & 4) yd(l);
              else if (o & 64) {
                t = l.type, e = l.memoizedProps, f = l.stateNode;
                try {
                  Q0(
                    f,
                    t,
                    e,
                    l
                  );
                } catch (_) {
                  jt(l, l.return, _);
                }
              }
            }
            o & 512 && Ul(l, l.return);
            break;
          case 12:
            Tn(t, l);
            break;
          case 31:
            Tn(t, l), o & 4 && Ed(t, l);
            break;
          case 13:
            Tn(t, l), o & 4 && Nd(t, l), o & 64 && (o = l.memoizedState, o !== null && (o = o.dehydrated, o !== null && (l = zg.bind(
              null,
              l
            ), N0(o, l))));
            break;
          case 22:
            if (o = l.memoizedState !== null || Dn, !o) {
              e = e !== null && e.memoizedState !== null || ne, f = Dn;
              var m = ne;
              Dn = o, (ne = e) && !m ? Cn(
                t,
                l,
                (l.subtreeFlags & 8772) !== 0
              ) : Tn(t, l), Dn = f, ne = m;
            }
            break;
          case 30:
            break;
          default:
            Tn(t, l);
        }
      }
      function Sd(t) {
        var e = t.alternate;
        e !== null && (t.alternate = null, Sd(e)), t.child = null, t.deletions = null, t.sibling = null, t.tag === 5 && (e = t.stateNode, e !== null && $g(e)), t.stateNode = null, t.return = null, t.dependencies = null, t.memoizedProps = null, t.memoizedState = null, t.pendingProps = null, t.stateNode = null, t.updateQueue = null;
      }
      function nn(t, e, l) {
        for (l = l.child; l !== null; )
          to(
            t,
            e,
            l
          ), l = l.sibling;
      }
      function to(t, e, l) {
        if (qe && typeof qe.onCommitFiberUnmount == "function")
          try {
            qe.onCommitFiberUnmount(Ql, l);
          } catch {
          }
        switch (l.tag) {
          case 26:
            if (ln) {
              ne || mn(l, e), nn(
                t,
                e,
                l
              ), l.memoizedState ? zf(l.memoizedState) : l.stateNode && Cf(l.stateNode);
              break;
            }
          case 27:
            if (le) {
              ne || mn(l, e);
              var o = ae, f = je;
              Ja(l.type) && (ae = l.stateNode, je = !1), nn(
                t,
                e,
                l
              ), Af(l.stateNode), ae = o, je = f;
              break;
            }
          case 5:
            ne || mn(l, e);
          case 6:
            if (ye) {
              if (o = ae, f = je, ae = null, nn(
                t,
                e,
                l
              ), ae = o, je = f, ae !== null)
                if (je)
                  try {
                    b0(ae, l.stateNode);
                  } catch (m) {
                    jt(
                      l,
                      e,
                      m
                    );
                  }
                else
                  try {
                    g0(ae, l.stateNode);
                  } catch (m) {
                    jt(
                      l,
                      e,
                      m
                    );
                  }
            } else
              nn(
                t,
                e,
                l
              );
            break;
          case 18:
            ye && ae !== null && (je ? I0(
              ae,
              l.stateNode
            ) : F0(ae, l.stateNode));
            break;
          case 4:
            ye ? (o = ae, f = je, ae = l.stateNode.containerInfo, je = !0, nn(
              t,
              e,
              l
            ), ae = o, je = f) : (pn && wd(
              l.stateNode,
              l,
              bf()
            ), nn(
              t,
              e,
              l
            ));
            break;
          case 0:
          case 11:
          case 14:
          case 15:
            Zn(2, l, e), ne || Zn(4, l, e), nn(
              t,
              e,
              l
            );
            break;
          case 1:
            ne || (mn(l, e), o = l.stateNode, typeof o.componentWillUnmount == "function" && vd(
              l,
              e,
              o
            )), nn(
              t,
              e,
              l
            );
            break;
          case 21:
            nn(
              t,
              e,
              l
            );
            break;
          case 22:
            ne = (o = ne) || l.memoizedState !== null, nn(
              t,
              e,
              l
            ), ne = o;
            break;
          default:
            nn(
              t,
              e,
              l
            );
        }
      }
      function Ed(t, e) {
        if (xe && e.memoizedState === null && (t = e.alternate, t !== null && (t = t.memoizedState, t !== null))) {
          t = t.dehydrated;
          try {
            Z0(t);
          } catch (l) {
            jt(e, e.return, l);
          }
        }
      }
      function Nd(t, e) {
        if (xe && e.memoizedState === null && (t = e.alternate, t !== null && (t = t.memoizedState, t !== null && (t = t.dehydrated, t !== null))))
          try {
            J0(t);
          } catch (l) {
            jt(e, e.return, l);
          }
      }
      function wg(t) {
        switch (t.tag) {
          case 31:
          case 13:
          case 19:
            var e = t.stateNode;
            return e === null && (e = t.stateNode = new Yf()), e;
          case 22:
            return t = t.stateNode, e = t._retryCache, e === null && (e = t._retryCache = new Yf()), e;
          default:
            throw Error(i(435, t.tag));
        }
      }
      function Pr(t, e) {
        var l = wg(t);
        e.forEach(function(o) {
          if (!l.has(o)) {
            l.add(o);
            var f = Tg.bind(null, t, o);
            o.then(f, f);
          }
        });
      }
      function ve(t, e) {
        var l = e.deletions;
        if (l !== null)
          for (var o = 0; o < l.length; o++) {
            var f = l[o], m = t, _ = e;
            if (ye) {
              var O = _;
              t: for (; O !== null; ) {
                switch (O.tag) {
                  case 27:
                    if (le) {
                      if (Ja(O.type)) {
                        ae = O.stateNode, je = !1;
                        break t;
                      }
                      break;
                    }
                  case 5:
                    ae = O.stateNode, je = !1;
                    break t;
                  case 3:
                  case 4:
                    ae = O.stateNode.containerInfo, je = !0;
                    break t;
                }
                O = O.return;
              }
              if (ae === null) throw Error(i(160));
              to(m, _, f), ae = null, je = !1;
            } else to(m, _, f);
            m = f.alternate, m !== null && (m.return = null), f.return = null;
          }
        if (e.subtreeFlags & 13886)
          for (e = e.child; e !== null; )
            zd(e, t), e = e.sibling;
      }
      function zd(t, e) {
        var l = t.alternate, o = t.flags;
        switch (t.tag) {
          case 0:
          case 11:
          case 14:
          case 15:
            ve(e, t), ke(t), o & 4 && (Zn(3, t, t.return), Hl(3, t), Zn(5, t, t.return));
            break;
          case 1:
            ve(e, t), ke(t), o & 512 && (ne || l === null || mn(l, l.return)), o & 64 && Dn && (t = t.updateQueue, t !== null && (o = t.callbacks, o !== null && (l = t.shared.hiddenCallbacks, t.shared.hiddenCallbacks = l === null ? o : l.concat(o))));
            break;
          case 26:
            if (ln) {
              var f = rn;
              if (ve(e, t), ke(t), o & 512 && (ne || l === null || mn(l, l.return)), o & 4) {
                o = l !== null ? l.memoizedState : null;
                var m = t.memoizedState;
                l === null ? m === null ? t.stateNode === null ? t.stateNode = ab(
                  f,
                  t.type,
                  t.memoizedProps,
                  t
                ) : Tf(
                  f,
                  t.type,
                  t.stateNode
                ) : t.stateNode = Nf(
                  f,
                  m,
                  t.memoizedProps
                ) : o !== m ? (o === null ? l.stateNode !== null && Cf(l.stateNode) : zf(o), m === null ? Tf(
                  f,
                  t.type,
                  t.stateNode
                ) : Nf(
                  f,
                  m,
                  t.memoizedProps
                )) : m === null && t.stateNode !== null && Fi(
                  t,
                  t.memoizedProps,
                  l.memoizedProps
                );
              }
              break;
            }
          case 27:
            if (le) {
              ve(e, t), ke(t), o & 512 && (ne || l === null || mn(l, l.return)), l !== null && o & 4 && Fi(
                t,
                t.memoizedProps,
                l.memoizedProps
              );
              break;
            }
          case 5:
            if (ve(e, t), ke(t), o & 512 && (ne || l === null || mn(l, l.return)), ye) {
              if (t.flags & 32) {
                f = t.stateNode;
                try {
                  gf(f);
                } catch (et) {
                  jt(t, t.return, et);
                }
              }
              o & 4 && t.stateNode != null && (f = t.memoizedProps, Fi(
                t,
                f,
                l !== null ? l.memoizedProps : f
              )), o & 1024 && (Ko = !0);
            } else
              pn && t.alternate !== null && (t.alternate.stateNode = t.stateNode);
            break;
          case 6:
            if (ve(e, t), ke(t), o & 4 && ye) {
              if (t.stateNode === null)
                throw Error(i(162));
              o = t.memoizedProps, l = l !== null ? l.memoizedProps : o, f = t.stateNode;
              try {
                d0(f, l, o);
              } catch (et) {
                jt(t, t.return, et);
              }
            }
            break;
          case 3:
            if (ln ? (rb(), f = rn, rn = No(e.containerInfo), ve(e, t), rn = f) : ve(e, t), ke(t), o & 4) {
              if (ye && xe && l !== null && l.memoizedState.isDehydrated)
                try {
                  X0(e.containerInfo);
                } catch (et) {
                  jt(t, t.return, et);
                }
              if (pn) {
                o = e.containerInfo, l = e.pendingChildren;
                try {
                  yf(o, l);
                } catch (et) {
                  jt(t, t.return, et);
                }
              }
            }
            Ko && (Ko = !1, Td(t));
            break;
          case 4:
            ln ? (l = rn, rn = No(
              t.stateNode.containerInfo
            ), ve(e, t), ke(t), rn = l) : (ve(e, t), ke(t)), o & 4 && pn && wd(
              t.stateNode,
              t,
              t.stateNode.pendingChildren
            );
            break;
          case 12:
            ve(e, t), ke(t);
            break;
          case 31:
            ve(e, t), ke(t), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, Pr(t, o)));
            break;
          case 13:
            ve(e, t), ke(t), t.child.flags & 8192 && t.memoizedState !== null != (l !== null && l.memoizedState !== null) && (Ns = Me()), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, Pr(t, o)));
            break;
          case 22:
            f = t.memoizedState !== null;
            var _ = l !== null && l.memoizedState !== null, O = Dn, W = ne;
            if (Dn = O || f, ne = W || _, ve(e, t), ne = W, Dn = O, ke(t), o & 8192 && (e = t.stateNode, e._visibility = f ? e._visibility & -2 : e._visibility | 1, f && (l === null || _ || Dn || ne || _a(t)), ye)) {
              t: if (l = null, ye)
                for (e = t; ; ) {
                  if (e.tag === 5 || ln && e.tag === 26) {
                    if (l === null) {
                      _ = l = e;
                      try {
                        m = _.stateNode, f ? v0(m) : x0(
                          _.stateNode,
                          _.memoizedProps
                        );
                      } catch (et) {
                        jt(_, _.return, et);
                      }
                    }
                  } else if (e.tag === 6) {
                    if (l === null) {
                      _ = e;
                      try {
                        var tt = _.stateNode;
                        f ? y0(tt) : w0(tt, _.memoizedProps);
                      } catch (et) {
                        jt(_, _.return, et);
                      }
                    }
                  } else if (e.tag === 18) {
                    if (l === null) {
                      _ = e;
                      try {
                        var lt = _.stateNode;
                        f ? P0(lt) : tb(_.stateNode);
                      } catch (et) {
                        jt(_, _.return, et);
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
            o & 4 && (o = t.updateQueue, o !== null && (l = o.retryQueue, l !== null && (o.retryQueue = null, Pr(t, l))));
            break;
          case 19:
            ve(e, t), ke(t), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, Pr(t, o)));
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
              if (xd(o)) {
                l = o;
                break;
              }
              o = o.return;
            }
            if (ye) {
              if (l == null) throw Error(i(160));
              switch (l.tag) {
                case 27:
                  if (le) {
                    var f = l.stateNode, m = Ii(t);
                    Ir(t, m, f);
                    break;
                  }
                case 5:
                  var _ = l.stateNode;
                  l.flags & 32 && (gf(_), l.flags &= -33);
                  var O = Ii(t);
                  Ir(t, O, _);
                  break;
                case 3:
                case 4:
                  var W = l.stateNode.containerInfo, tt = Ii(t);
                  Pi(
                    t,
                    tt,
                    W
                  );
                  break;
                default:
                  throw Error(i(161));
              }
            }
          } catch (lt) {
            jt(t, t.return, lt);
          }
          t.flags &= -3;
        }
        e & 4096 && (t.flags &= -4097);
      }
      function Td(t) {
        if (t.subtreeFlags & 1024)
          for (t = t.child; t !== null; ) {
            var e = t;
            Td(e), e.tag === 5 && e.flags & 1024 && t0(e.stateNode), t = t.sibling;
          }
      }
      function Tn(t, e) {
        if (e.subtreeFlags & 8772)
          for (e = e.child; e !== null; )
            kd(t, e.alternate, e), e = e.sibling;
      }
      function _a(t) {
        for (t = t.child; t !== null; ) {
          var e = t;
          switch (e.tag) {
            case 0:
            case 11:
            case 14:
            case 15:
              Zn(4, e, e.return), _a(e);
              break;
            case 1:
              mn(e, e.return);
              var l = e.stateNode;
              typeof l.componentWillUnmount == "function" && vd(
                e,
                e.return,
                l
              ), _a(e);
              break;
            case 27:
              le && Af(e.stateNode);
            case 26:
            case 5:
              mn(e, e.return), _a(e);
              break;
            case 22:
              e.memoizedState === null && _a(e);
              break;
            case 30:
              _a(e);
              break;
            default:
              _a(e);
          }
          t = t.sibling;
        }
      }
      function Cn(t, e, l) {
        for (l = l && (e.subtreeFlags & 8772) !== 0, e = e.child; e !== null; ) {
          var o = e.alternate, f = t, m = e, _ = m.flags;
          switch (m.tag) {
            case 0:
            case 11:
            case 15:
              Cn(
                f,
                m,
                l
              ), Hl(4, m);
              break;
            case 1:
              if (Cn(
                f,
                m,
                l
              ), o = m, f = o.stateNode, typeof f.componentDidMount == "function")
                try {
                  f.componentDidMount();
                } catch (tt) {
                  jt(o, o.return, tt);
                }
              if (o = m, f = o.updateQueue, f !== null) {
                var O = o.stateNode;
                try {
                  var W = f.shared.hiddenCallbacks;
                  if (W !== null)
                    for (f.shared.hiddenCallbacks = null, f = 0; f < W.length; f++)
                      cu(W[f], O);
                } catch (tt) {
                  jt(o, o.return, tt);
                }
              }
              l && _ & 64 && bd(m), Ul(m, m.return);
              break;
            case 27:
              le && _d(m);
            case 26:
            case 5:
              Cn(
                f,
                m,
                l
              ), l && o === null && _ & 4 && yd(m), Ul(m, m.return);
              break;
            case 12:
              Cn(
                f,
                m,
                l
              );
              break;
            case 31:
              Cn(
                f,
                m,
                l
              ), l && _ & 4 && Ed(f, m);
              break;
            case 13:
              Cn(
                f,
                m,
                l
              ), l && _ & 4 && Nd(f, m);
              break;
            case 22:
              m.memoizedState === null && Cn(
                f,
                m,
                l
              ), Ul(m, m.return);
              break;
            case 30:
              break;
            default:
              Cn(
                f,
                m,
                l
              );
          }
          e = e.sibling;
        }
      }
      function eo(t, e) {
        var l = null;
        t !== null && t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), t = null, e.memoizedState !== null && e.memoizedState.cachePool !== null && (t = e.memoizedState.cachePool.pool), t !== l && (t != null && t.refCount++, l != null && Te(l));
      }
      function no(t, e) {
        t = null, e.alternate !== null && (t = e.alternate.memoizedState.cache), e = e.memoizedState.cache, e !== t && (e.refCount++, t != null && Te(t));
      }
      function an(t, e, l, o) {
        if (e.subtreeFlags & 10256)
          for (e = e.child; e !== null; )
            Cd(
              t,
              e,
              l,
              o
            ), e = e.sibling;
      }
      function Cd(t, e, l, o) {
        var f = e.flags;
        switch (e.tag) {
          case 0:
          case 11:
          case 15:
            an(
              t,
              e,
              l,
              o
            ), f & 2048 && Hl(9, e);
            break;
          case 1:
            an(
              t,
              e,
              l,
              o
            );
            break;
          case 3:
            an(
              t,
              e,
              l,
              o
            ), f & 2048 && (t = null, e.alternate !== null && (t = e.alternate.memoizedState.cache), e = e.memoizedState.cache, e !== t && (e.refCount++, t != null && Te(t)));
            break;
          case 12:
            if (f & 2048) {
              an(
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
              } catch (W) {
                jt(e, e.return, W);
              }
            } else
              an(
                t,
                e,
                l,
                o
              );
            break;
          case 31:
            an(
              t,
              e,
              l,
              o
            );
            break;
          case 13:
            an(
              t,
              e,
              l,
              o
            );
            break;
          case 23:
            break;
          case 22:
            m = e.stateNode, _ = e.alternate, e.memoizedState !== null ? m._visibility & 2 ? an(
              t,
              e,
              l,
              o
            ) : ql(
              t,
              e
            ) : m._visibility & 2 ? an(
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
            )), f & 2048 && eo(_, e);
            break;
          case 24:
            an(
              t,
              e,
              l,
              o
            ), f & 2048 && no(e.alternate, e);
            break;
          default:
            an(
              t,
              e,
              l,
              o
            );
        }
      }
      function Ya(t, e, l, o, f) {
        for (f = f && ((e.subtreeFlags & 10256) !== 0 || !1), e = e.child; e !== null; ) {
          var m = t, _ = e, O = l, W = o, tt = _.flags;
          switch (_.tag) {
            case 0:
            case 11:
            case 15:
              Ya(
                m,
                _,
                O,
                W,
                f
              ), Hl(8, _);
              break;
            case 23:
              break;
            case 22:
              var lt = _.stateNode;
              _.memoizedState !== null ? lt._visibility & 2 ? Ya(
                m,
                _,
                O,
                W,
                f
              ) : ql(
                m,
                _
              ) : (lt._visibility |= 2, Ya(
                m,
                _,
                O,
                W,
                f
              )), f && tt & 2048 && eo(
                _.alternate,
                _
              );
              break;
            case 24:
              Ya(
                m,
                _,
                O,
                W,
                f
              ), f && tt & 2048 && no(_.alternate, _);
              break;
            default:
              Ya(
                m,
                _,
                O,
                W,
                f
              );
          }
          e = e.sibling;
        }
      }
      function ql(t, e) {
        if (e.subtreeFlags & 10256)
          for (e = e.child; e !== null; ) {
            var l = t, o = e, f = o.flags;
            switch (o.tag) {
              case 22:
                ql(l, o), f & 2048 && eo(
                  o.alternate,
                  o
                );
                break;
              case 24:
                ql(l, o), f & 2048 && no(
                  o.alternate,
                  o
                );
                break;
              default:
                ql(l, o);
            }
            e = e.sibling;
          }
      }
      function ka(t, e, l) {
        if (t.subtreeFlags & ol)
          for (t = t.child; t !== null; )
            Md(
              t,
              e,
              l
            ), t = t.sibling;
      }
      function Md(t, e, l) {
        switch (t.tag) {
          case 26:
            if (ka(
              t,
              e,
              l
            ), t.flags & ol)
              if (t.memoizedState !== null)
                ib(
                  l,
                  rn,
                  t.memoizedState,
                  t.memoizedProps
                );
              else {
                var o = t.stateNode, f = t.type;
                t = t.memoizedProps, ((e & 335544128) === e || ko(f, t)) && hf(l, o, f, t);
              }
            break;
          case 5:
            ka(
              t,
              e,
              l
            ), t.flags & ol && (o = t.stateNode, f = t.type, t = t.memoizedProps, ((e & 335544128) === e || ko(f, t)) && hf(l, o, f, t));
            break;
          case 3:
          case 4:
            ln ? (o = rn, rn = No(
              t.stateNode.containerInfo
            ), ka(
              t,
              e,
              l
            ), rn = o) : ka(
              t,
              e,
              l
            );
            break;
          case 22:
            t.memoizedState === null && (o = t.alternate, o !== null && o.memoizedState !== null ? (o = ol, ol = 16777216, ka(
              t,
              e,
              l
            ), ol = o) : ka(
              t,
              e,
              l
            ));
            break;
          default:
            ka(
              t,
              e,
              l
            );
        }
      }
      function jd(t) {
        var e = t.alternate;
        if (e !== null && (t = e.child, t !== null)) {
          e.child = null;
          do
            e = t.sibling, t.sibling = null, t = e;
          while (t !== null);
        }
      }
      function Ll(t) {
        var e = t.deletions;
        if ((t.flags & 16) !== 0) {
          if (e !== null)
            for (var l = 0; l < e.length; l++) {
              var o = e[l];
              ue = o, Od(
                o,
                t
              );
            }
          jd(t);
        }
        if (t.subtreeFlags & 10256)
          for (t = t.child; t !== null; )
            Ad(t), t = t.sibling;
      }
      function Ad(t) {
        switch (t.tag) {
          case 0:
          case 11:
          case 15:
            Ll(t), t.flags & 2048 && Zn(9, t, t.return);
            break;
          case 3:
            Ll(t);
            break;
          case 12:
            Ll(t);
            break;
          case 22:
            var e = t.stateNode;
            t.memoizedState !== null && e._visibility & 2 && (t.return === null || t.return.tag !== 13) ? (e._visibility &= -3, ts(t)) : Ll(t);
            break;
          default:
            Ll(t);
        }
      }
      function ts(t) {
        var e = t.deletions;
        if ((t.flags & 16) !== 0) {
          if (e !== null)
            for (var l = 0; l < e.length; l++) {
              var o = e[l];
              ue = o, Od(
                o,
                t
              );
            }
          jd(t);
        }
        for (t = t.child; t !== null; ) {
          switch (e = t, e.tag) {
            case 0:
            case 11:
            case 15:
              Zn(8, e, e.return), ts(e);
              break;
            case 22:
              l = e.stateNode, l._visibility & 2 && (l._visibility &= -3, ts(e));
              break;
            default:
              ts(e);
          }
          t = t.sibling;
        }
      }
      function Od(t, e) {
        for (; ue !== null; ) {
          var l = ue;
          switch (l.tag) {
            case 0:
            case 11:
            case 15:
              Zn(8, l, e);
              break;
            case 23:
            case 22:
              if (l.memoizedState !== null && l.memoizedState.cachePool !== null) {
                var o = l.memoizedState.cachePool.pool;
                o != null && o.refCount++;
              }
              break;
            case 24:
              Te(l.memoizedState.cache);
          }
          if (o = l.child, o !== null) o.return = l, ue = o;
          else
            t: for (l = t; ue !== null; ) {
              o = ue;
              var f = o.sibling, m = o.return;
              if (Sd(o), o === l) {
                ue = null;
                break t;
              }
              if (f !== null) {
                f.return = m, ue = f;
                break t;
              }
              ue = m;
            }
        }
      }
      function ao(t) {
        var e = Qg(t);
        if (e != null) {
          if (typeof e.memoizedProps["data-testname"] != "string")
            throw Error(i(364));
          return e;
        }
        if (t = a0(t), t === null) throw Error(i(362));
        return t.stateNode.current;
      }
      function lo(t, e) {
        var l = t.tag;
        switch (e.$$typeof) {
          case ws:
            if (t.type === e.value) return !0;
            break;
          case _s:
            t: {
              for (e = e.value, t = [t, 0], l = 0; l < t.length; ) {
                var o = t[l++], f = o.tag, m = t[l++], _ = e[m];
                if (f !== 5 && f !== 26 && f !== 27 || !Vl(o)) {
                  for (; _ != null && lo(o, _); )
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
          case ks:
            if ((l === 5 || l === 26 || l === 27) && s0(t.stateNode, e.value))
              return !0;
            break;
          case Es:
            if ((l === 5 || l === 6 || l === 26 || l === 27) && (t = r0(t), t !== null && 0 <= t.indexOf(e.value)))
              return !0;
            break;
          case Ss:
            if ((l === 5 || l === 26 || l === 27) && (t = t.memoizedProps["data-testname"], typeof t == "string" && t.toLowerCase() === e.value.toLowerCase()))
              return !0;
            break;
          default:
            throw Error(i(365));
        }
        return !1;
      }
      function ro(t) {
        switch (t.$$typeof) {
          case ws:
            return "<" + (h(t.value) || "Unknown") + ">";
          case _s:
            return ":has(" + (ro(t) || "") + ")";
          case ks:
            return '[role="' + t.value + '"]';
          case Es:
            return '"' + t.value + '"';
          case Ss:
            return '[data-testname="' + t.value + '"]';
          default:
            throw Error(i(365));
        }
      }
      function Rd(t, e) {
        var l = [];
        t = [t, 0];
        for (var o = 0; o < t.length; ) {
          var f = t[o++], m = f.tag, _ = t[o++], O = e[_];
          if (m !== 5 && m !== 26 && m !== 27 || !Vl(f)) {
            for (; O != null && lo(f, O); )
              _++, O = e[_];
            if (_ === e.length) l.push(f);
            else
              for (f = f.child; f !== null; )
                t.push(f, _), f = f.sibling;
          }
        }
        return l;
      }
      function so(t, e) {
        if (!Kl) throw Error(i(363));
        t = ao(t), t = Rd(t, e), e = [], t = Array.from(t);
        for (var l = 0; l < t.length; ) {
          var o = t[l++], f = o.tag;
          if (f === 5 || f === 26 || f === 27)
            Vl(o) || e.push(o.stateNode);
          else
            for (o = o.child; o !== null; )
              t.push(o), o = o.sibling;
        }
        return e;
      }
      function Be() {
        return (Nt & 2) !== 0 && Tt !== 0 ? Tt & -Tt : mt.T !== null ? Tl() : Zg();
      }
      function Dd() {
        if (Ke === 0)
          if ((Tt & 536870912) === 0 || Mt) {
            var t = os;
            os <<= 1, (os & 3932160) === 0 && (os = 262144), Ke = t;
          } else Ke = 536870912;
        return t = Ge.current, t !== null && (t.flags |= 32), Ke;
      }
      function Ce(t, e, l) {
        (t === Bt && (Rt === 2 || Rt === 9) || t.cancelPendingCommit !== null) && (Ka(t, 0), Jn(
          t,
          Tt,
          Ke,
          !1
        )), J(t, l), ((Nt & 2) === 0 || t !== Bt) && (t === Bt && ((Nt & 2) === 0 && (Oa |= l), $t === 4 && Jn(
          t,
          Tt,
          Ke,
          !1
        )), Re(t));
      }
      function Bd(t, e, l) {
        if ((Nt & 6) !== 0) throw Error(i(327));
        var o = !l && (e & 127) === 0 && (e & t.expiredLanes) === 0 || E(t, e), f = o ? Sg(t, e) : oo(t, e, !0), m = o;
        do {
          if (f === 0) {
            cl && !o && Jn(t, e, 0, !1);
            break;
          } else {
            if (l = t.current.alternate, m && !_g(l)) {
              f = oo(t, e, !1), m = !1;
              continue;
            }
            if (f === 2) {
              if (m = e, t.errorRecoveryDisabledLanes & m)
                var _ = 0;
              else
                _ = t.pendingLanes & -536870913, _ = _ !== 0 ? _ : _ & 536870912 ? 536870912 : 0;
              if (_ !== 0) {
                e = _;
                t: {
                  var O = t;
                  f = Pl;
                  var W = xe && O.current.memoizedState.isDehydrated;
                  if (W && (Ka(O, _).flags |= 256), _ = oo(
                    O,
                    _,
                    !1
                  ), _ !== 2) {
                    if (Vo && !W) {
                      O.errorRecoveryDisabledLanes |= m, Oa |= m, f = 4;
                      break t;
                    }
                    m = Ae, Ae = f, m !== null && (Ae === null ? Ae = m : Ae.push.apply(
                      Ae,
                      m
                    ));
                  }
                  f = _;
                }
                if (m = !1, f !== 2) continue;
              }
            }
            if (f === 1) {
              Ka(t, 0), Jn(t, e, 0, !0);
              break;
            }
            t: {
              switch (o = t, m = f, m) {
                case 0:
                case 1:
                  throw Error(i(345));
                case 4:
                  if ((e & 4194048) !== e) break;
                case 6:
                  Jn(
                    o,
                    e,
                    Ke,
                    !ea
                  );
                  break t;
                case 2:
                  Ae = null;
                  break;
                case 3:
                case 5:
                  break;
                default:
                  throw Error(i(329));
              }
              if ((e & 62914560) === e && (f = Ns + 300 - Me(), 10 < f)) {
                if (Jn(
                  o,
                  e,
                  Ke,
                  !ea
                ), U(o, 0, !0) !== 0) break t;
                Hn = e, o.timeoutHandle = Kg(
                  Hd.bind(
                    null,
                    o,
                    l,
                    Ae,
                    zs,
                    Xo,
                    e,
                    Ke,
                    Oa,
                    ul,
                    ea,
                    m,
                    "Throttled",
                    -0,
                    0
                  ),
                  f
                );
                break t;
              }
              Hd(
                o,
                l,
                Ae,
                zs,
                Xo,
                e,
                Ke,
                Oa,
                ul,
                ea,
                m,
                null,
                -0,
                0
              );
            }
          }
          break;
        } while (!0);
        Re(t);
      }
      function Hd(t, e, l, o, f, m, _, O, W, tt, lt, et, it, xt) {
        if (t.timeoutHandle = Ea, et = e.subtreeFlags, et & 8192 || (et & 16785408) === 16785408) {
          et = Ig(), Md(
            e,
            m,
            et
          );
          var he = (m & 62914560) === m ? Ns - Me() : (m & 4194048) === m ? Kf - Me() : 0;
          if (he = Pg(
            et,
            he
          ), he !== null) {
            Hn = m, t.cancelPendingCommit = he(
              Xd.bind(
                null,
                t,
                e,
                m,
                l,
                o,
                f,
                _,
                O,
                W,
                lt,
                et,
                null,
                it,
                xt
              )
            ), Jn(t, m, _, !tt);
            return;
          }
        }
        Xd(
          t,
          e,
          m,
          l,
          o,
          f,
          _,
          O,
          W
        );
      }
      function _g(t) {
        for (var e = t; ; ) {
          var l = e.tag;
          if ((l === 0 || l === 11 || l === 15) && e.flags & 16384 && (l = e.updateQueue, l !== null && (l = l.stores, l !== null)))
            for (var o = 0; o < l.length; o++) {
              var f = l[o], m = f.getSnapshot;
              f = f.value;
              try {
                if (!Le(m(), f)) return !1;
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
      function Jn(t, e, l, o) {
        e &= ~Qo, e &= ~Oa, t.suspendedLanes |= e, t.pingedLanes &= ~e, o && (t.warmLanes |= e), o = t.expirationTimes;
        for (var f = e; 0 < f; ) {
          var m = 31 - Ue(f), _ = 1 << m;
          o[m] = -1, f &= ~_;
        }
        l !== 0 && y(t, l, e);
      }
      function Ud() {
        return (Nt & 6) === 0 ? (Yn(0), !1) : !0;
      }
      function io() {
        if (zt !== null) {
          if (Rt === 0)
            var t = zt.return;
          else
            t = zt, On = za = null, Ti(t), al = null, $l = 0, t = zt;
          for (; t !== null; )
            gd(t.alternate, t), t = t.return;
          zt = null;
        }
      }
      function Ka(t, e) {
        var l = t.timeoutHandle;
        l !== Ea && (t.timeoutHandle = Ea, Vg(l)), l = t.cancelPendingCommit, l !== null && (t.cancelPendingCommit = null, l()), Hn = 0, io(), Bt = t, zt = l = Mn(t.current, null), Tt = e, Rt = 0, Ye = null, ea = !1, cl = E(t, e), Vo = !1, ul = Ke = Qo = Oa = na = $t = 0, Ae = Pl = null, Xo = !1, (e & 8) !== 0 && (e |= e & 32);
        var o = t.entangledLanes;
        if (o !== 0)
          for (t = t.entanglements, o &= e; 0 < o; ) {
            var f = 31 - Ue(o), m = 1 << f;
            e |= t[f], o &= ~m;
          }
        return Bn = e, Br(), l;
      }
      function qd(t, e) {
        _t = null, mt.H = Fl, e === nl || e === gs ? (e = Gt(), Rt = 3) : e === Bo ? (e = Gt(), Rt = 4) : Rt = e === Go ? 8 : e !== null && typeof e == "object" && typeof e.then == "function" ? 6 : 1, Ye = e, zt === null && ($t = 1, Xr(
          t,
          P(e, t.current)
        ));
      }
      function Ld() {
        var t = Ge.current;
        return t === null ? !0 : (Tt & 4194048) === Tt ? Fe === null : (Tt & 62914560) === Tt || (Tt & 536870912) !== 0 ? t === Fe : !1;
      }
      function Gd() {
        var t = mt.H;
        return mt.H = Fl, t === null ? Fl : t;
      }
      function Yd() {
        var t = mt.A;
        return mt.A = _b, t;
      }
      function es() {
        $t = 4, ea || (Tt & 4194048) !== Tt && Ge.current !== null || (cl = !0), (na & 134217727) === 0 && (Oa & 134217727) === 0 || Bt === null || Jn(
          Bt,
          Tt,
          Ke,
          !1
        );
      }
      function oo(t, e, l) {
        var o = Nt;
        Nt |= 2;
        var f = Gd(), m = Yd();
        (Bt !== t || Tt !== e) && (zs = null, Ka(t, e)), e = !1;
        var _ = $t;
        t: do
          try {
            if (Rt !== 0 && zt !== null) {
              var O = zt, W = Ye;
              switch (Rt) {
                case 8:
                  io(), _ = 6;
                  break t;
                case 3:
                case 2:
                case 9:
                case 6:
                  Ge.current === null && (e = !0);
                  var tt = Rt;
                  if (Rt = 0, Ye = null, Va(t, O, W, tt), l && cl) {
                    _ = 0;
                    break t;
                  }
                  break;
                default:
                  tt = Rt, Rt = 0, Ye = null, Va(t, O, W, tt);
              }
            }
            kg(), _ = $t;
            break;
          } catch (lt) {
            qd(t, lt);
          }
        while (!0);
        return e && t.shellSuspendCounter++, On = za = null, Nt = o, mt.H = f, mt.A = m, zt === null && (Bt = null, Tt = 0, Br()), _;
      }
      function kg() {
        for (; zt !== null; ) Kd(zt);
      }
      function Sg(t, e) {
        var l = Nt;
        Nt |= 2;
        var o = Gd(), f = Yd();
        Bt !== t || Tt !== e ? (zs = null, tr = Me() + 500, Ka(t, e)) : cl = E(
          t,
          e
        );
        t: do
          try {
            if (Rt !== 0 && zt !== null) {
              e = zt;
              var m = Ye;
              e: switch (Rt) {
                case 1:
                  Rt = 0, Ye = null, Va(t, e, m, 1);
                  break;
                case 2:
                case 9:
                  if (st(m)) {
                    Rt = 0, Ye = null, Vd(e);
                    break;
                  }
                  e = function() {
                    Rt !== 2 && Rt !== 9 || Bt !== t || (Rt = 7), Re(t);
                  }, m.then(e, e);
                  break t;
                case 3:
                  Rt = 7;
                  break t;
                case 4:
                  Rt = 5;
                  break t;
                case 7:
                  st(m) ? (Rt = 0, Ye = null, Vd(e)) : (Rt = 0, Ye = null, Va(t, e, m, 7));
                  break;
                case 5:
                  var _ = null;
                  switch (zt.tag) {
                    case 26:
                      _ = zt.memoizedState;
                    case 5:
                    case 27:
                      var O = zt, W = O.type, tt = O.pendingProps;
                      if (_ ? Mf(_) : pf(O.stateNode, W, tt)) {
                        Rt = 0, Ye = null;
                        var lt = O.sibling;
                        if (lt !== null) zt = lt;
                        else {
                          var et = O.return;
                          et !== null ? (zt = et, ns(et)) : zt = null;
                        }
                        break e;
                      }
                  }
                  Rt = 0, Ye = null, Va(t, e, m, 5);
                  break;
                case 6:
                  Rt = 0, Ye = null, Va(t, e, m, 6);
                  break;
                case 8:
                  io(), $t = 6;
                  break t;
                default:
                  throw Error(i(462));
              }
            }
            Eg();
            break;
          } catch (it) {
            qd(t, it);
          }
        while (!0);
        return On = za = null, mt.H = o, mt.A = f, Nt = l, zt !== null ? 0 : (Bt = null, Tt = 0, Br(), $t);
      }
      function Eg() {
        for (; zt !== null && !db(); )
          Kd(zt);
      }
      function Kd(t) {
        var e = dd(
          t.alternate,
          t,
          Bn
        );
        t.memoizedProps = t.pendingProps, e === null ? ns(t) : zt = e;
      }
      function Vd(t) {
        var e = t, l = e.alternate;
        switch (e.tag) {
          case 15:
          case 0:
            e = rd(
              l,
              e,
              e.pendingProps,
              e.type,
              void 0,
              Tt
            );
            break;
          case 11:
            e = rd(
              l,
              e,
              e.pendingProps,
              e.type.render,
              e.ref,
              Tt
            );
            break;
          case 5:
            Ti(e);
          default:
            gd(l, e), e = zt = tf(e, Bn), e = dd(l, e, Bn);
        }
        t.memoizedProps = t.pendingProps, e === null ? ns(t) : zt = e;
      }
      function Va(t, e, l, o) {
        On = za = null, Ti(e), al = null, $l = 0;
        var f = e.return;
        try {
          if (hg(
            t,
            f,
            e,
            l,
            Tt
          )) {
            $t = 1, Xr(
              t,
              P(l, t.current)
            ), zt = null;
            return;
          }
        } catch (m) {
          if (f !== null) throw zt = f, m;
          $t = 1, Xr(
            t,
            P(l, t.current)
          ), zt = null;
          return;
        }
        e.flags & 32768 ? (Mt || o === 1 ? t = !0 : cl || (Tt & 536870912) !== 0 ? t = !1 : (ea = t = !0, (o === 2 || o === 9 || o === 3 || o === 6) && (o = Ge.current, o !== null && o.tag === 13 && (o.flags |= 16384))), Qd(e, t)) : ns(e);
      }
      function ns(t) {
        var e = t;
        do {
          if ((e.flags & 32768) !== 0) {
            Qd(
              e,
              ea
            );
            return;
          }
          t = e.return;
          var l = vg(
            e.alternate,
            e,
            Bn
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
      function Qd(t, e) {
        do {
          var l = yg(t.alternate, t);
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
      function Xd(t, e, l, o, f, m, _, O, W) {
        t.cancelPendingCommit = null;
        do
          Gl();
        while (re !== 0);
        if ((Nt & 6) !== 0) throw Error(i(327));
        if (e !== null) {
          if (e === t.current)
            throw Error(i(177));
          if (m = e.lanes | e.childLanes, m |= Ho, w(
            t,
            l,
            m,
            _,
            O,
            W
          ), t === Bt && (zt = Bt = null, Tt = 0), dl = e, la = t, Hn = l, Zo = m, Jo = f, Vf = o, (e.subtreeFlags & 10256) !== 0 || (e.flags & 10256) !== 0 ? (t.callbackNode = null, t.callbackPriority = 0, Cg(Co, function() {
            return Fd(), null;
          })) : (t.callbackNode = null, t.callbackPriority = 0), o = (e.flags & 13878) !== 0, (e.subtreeFlags & 13878) !== 0 || o) {
            o = mt.T, mt.T = null, f = An(), ce(2), _ = Nt, Nt |= 4;
            try {
              xg(t, e, l);
            } finally {
              Nt = _, ce(f), mt.T = o;
            }
          }
          re = 1, Zd(), Jd(), $d();
        }
      }
      function Zd() {
        if (re === 1) {
          re = 0;
          var t = la, e = dl, l = (e.flags & 13878) !== 0;
          if ((e.subtreeFlags & 13878) !== 0 || l) {
            l = mt.T, mt.T = null;
            var o = An();
            ce(2);
            var f = Nt;
            Nt |= 4;
            try {
              zd(e, t), Gg(t.containerInfo);
            } finally {
              Nt = f, ce(o), mt.T = l;
            }
          }
          t.current = e, re = 2;
        }
      }
      function Jd() {
        if (re === 2) {
          re = 0;
          var t = la, e = dl, l = (e.flags & 8772) !== 0;
          if ((e.subtreeFlags & 8772) !== 0 || l) {
            l = mt.T, mt.T = null;
            var o = An();
            ce(2);
            var f = Nt;
            Nt |= 4;
            try {
              kd(t, e.alternate, e);
            } finally {
              Nt = f, ce(o), mt.T = l;
            }
          }
          re = 3;
        }
      }
      function $d() {
        if (re === 4 || re === 3) {
          re = 0, fb();
          var t = la, e = dl, l = Hn, o = Vf;
          (e.subtreeFlags & 10256) !== 0 || (e.flags & 10256) !== 0 ? re = 5 : (re = 0, dl = la = null, Wd(t, t.pendingLanes));
          var f = t.pendingLanes;
          if (f === 0 && (aa = null), M(l), e = e.stateNode, qe && typeof qe.onCommitFiberRoot == "function")
            try {
              qe.onCommitFiberRoot(
                Ql,
                e,
                void 0,
                (e.current.flags & 128) === 128
              );
            } catch {
            }
          if (o !== null) {
            e = mt.T, f = An(), ce(2), mt.T = null;
            try {
              for (var m = t.onRecoverableError, _ = 0; _ < o.length; _++) {
                var O = o[_];
                m(O.value, {
                  componentStack: O.stack
                });
              }
            } finally {
              mt.T = e, ce(f);
            }
          }
          (Hn & 3) !== 0 && Gl(), Re(t), f = t.pendingLanes, (l & 261930) !== 0 && (f & 42) !== 0 ? t === $o ? er++ : (er = 0, $o = t) : er = 0, xe && W0(), Yn(0);
        }
      }
      function Wd(t, e) {
        (t.pooledCacheLanes &= e) === 0 && (e = t.pooledCache, e != null && (t.pooledCache = null, Te(e)));
      }
      function Gl() {
        return Zd(), Jd(), $d(), Fd();
      }
      function Fd() {
        if (re !== 5) return !1;
        var t = la, e = Zo;
        Zo = 0;
        var l = M(Hn), o = 32 > l ? 32 : l;
        l = mt.T;
        var f = An();
        try {
          ce(o), mt.T = null, o = Jo, Jo = null;
          var m = la, _ = Hn;
          if (re = 0, dl = la = null, Hn = 0, (Nt & 6) !== 0)
            throw Error(i(331));
          var O = Nt;
          if (Nt |= 4, Ad(m.current), Cd(
            m,
            m.current,
            _,
            o
          ), Nt = O, Yn(0, !1), qe && typeof qe.onPostCommitFiberRoot == "function")
            try {
              qe.onPostCommitFiberRoot(Ql, m);
            } catch {
            }
          return !0;
        } finally {
          ce(f), mt.T = l, Wd(t, e);
        }
      }
      function Id(t, e, l) {
        e = P(l, e), e = Li(t.stateNode, e, 2), t = Vn(t, e, 2), t !== null && (J(t, 2), Re(t));
      }
      function jt(t, e, l) {
        if (t.tag === 3)
          Id(t, t, l);
        else
          for (; e !== null; ) {
            if (e.tag === 3) {
              Id(
                e,
                t,
                l
              );
              break;
            } else if (e.tag === 1) {
              var o = e.stateNode;
              if (typeof e.type.getDerivedStateFromError == "function" || typeof o.componentDidCatch == "function" && (aa === null || !aa.has(o))) {
                t = P(l, t), l = Fu(2), o = Vn(e, l, 2), o !== null && (Iu(
                  l,
                  o,
                  e,
                  t
                ), J(o, 2), Re(o));
                break;
              }
            }
            e = e.return;
          }
      }
      function co(t, e, l) {
        var o = t.pingCache;
        if (o === null) {
          o = t.pingCache = new kb();
          var f = /* @__PURE__ */ new Set();
          o.set(e, f);
        } else
          f = o.get(e), f === void 0 && (f = /* @__PURE__ */ new Set(), o.set(e, f));
        f.has(l) || (Vo = !0, f.add(l), t = Ng.bind(null, t, e, l), e.then(t, t));
      }
      function Ng(t, e, l) {
        var o = t.pingCache;
        o !== null && o.delete(e), t.pingedLanes |= t.suspendedLanes & l, t.warmLanes &= ~l, Bt === t && (Tt & l) === l && ($t === 4 || $t === 3 && (Tt & 62914560) === Tt && 300 > Me() - Ns ? (Nt & 2) === 0 && Ka(t, 0) : Qo |= l, ul === Tt && (ul = 0)), Re(t);
      }
      function Pd(t, e) {
        e === 0 && (e = Y()), t = xa(t, e), t !== null && (J(t, e), Re(t));
      }
      function zg(t) {
        var e = t.memoizedState, l = 0;
        e !== null && (l = e.retryLane), Pd(t, l);
      }
      function Tg(t, e) {
        var l = 0;
        switch (t.tag) {
          case 31:
          case 13:
            var o = t.stateNode, f = t.memoizedState;
            f !== null && (l = f.retryLane);
            break;
          case 19:
            o = t.stateNode;
            break;
          case 22:
            o = t.stateNode._retryCache;
            break;
          default:
            throw Error(i(314));
        }
        o !== null && o.delete(e), Pd(t, l);
      }
      function Cg(t, e) {
        return us(t, e);
      }
      function Mg(t, e, l, o) {
        this.tag = t, this.key = l, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.refCleanup = this.ref = null, this.pendingProps = e, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = o, this.subtreeFlags = this.flags = 0, this.deletions = null, this.childLanes = this.lanes = 0, this.alternate = null;
      }
      function uo(t) {
        return t = t.prototype, !(!t || !t.isReactComponent);
      }
      function Mn(t, e) {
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
      function tf(t, e) {
        t.flags &= 65011714;
        var l = t.alternate;
        return l === null ? (t.childLanes = 0, t.lanes = e, t.child = null, t.subtreeFlags = 0, t.memoizedProps = null, t.memoizedState = null, t.updateQueue = null, t.dependencies = null, t.stateNode = null) : (t.childLanes = l.childLanes, t.lanes = l.lanes, t.child = l.child, t.subtreeFlags = 0, t.deletions = null, t.memoizedProps = l.memoizedProps, t.memoizedState = l.memoizedState, t.updateQueue = l.updateQueue, t.type = l.type, e = l.dependencies, t.dependencies = e === null ? null : {
          lanes: e.lanes,
          firstContext: e.firstContext
        }), t;
      }
      function as(t, e, l, o, f, m) {
        var _ = 0;
        if (o = t, typeof t == "function") uo(t) && (_ = 1);
        else if (typeof t == "string")
          _ = ln && le ? Sf(t, l, me.current) ? 26 : Of(t) ? 27 : 5 : ln ? Sf(
            t,
            l,
            me.current
          ) ? 26 : 5 : le && Of(t) ? 27 : 5;
        else
          t: switch (t) {
            case wo:
              return t = r(31, l, e, f), t.elementType = wo, t.lanes = m, t;
            case Xa:
              return Sa(
                l.children,
                f,
                m,
                e
              );
            case of:
              _ = 8, f |= 24;
              break;
            case go:
              return t = r(12, l, e, f | 2), t.elementType = go, t.lanes = m, t;
            case vo:
              return t = r(13, l, e, f), t.elementType = vo, t.lanes = m, t;
            case yo:
              return t = r(19, l, e, f), t.elementType = yo, t.lanes = m, t;
            default:
              if (typeof t == "object" && t !== null)
                switch (t.$$typeof) {
                  case $n:
                    _ = 10;
                    break t;
                  case cf:
                    _ = 9;
                    break t;
                  case bo:
                    _ = 11;
                    break t;
                  case xo:
                    _ = 14;
                    break t;
                  case Wn:
                    _ = 16, o = null;
                    break t;
                }
              _ = 29, l = Error(
                i(
                  130,
                  t === null ? "null" : typeof t,
                  ""
                )
              ), o = null;
          }
        return e = r(_, l, e, f), e.elementType = t, e.type = o, e.lanes = m, e;
      }
      function Sa(t, e, l, o) {
        return t = r(7, t, o, e), t.lanes = l, t;
      }
      function fo(t, e, l) {
        return t = r(6, t, null, e), t.lanes = l, t;
      }
      function ef(t) {
        var e = r(18, null, null, 0);
        return e.stateNode = t, e;
      }
      function mo(t, e, l) {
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
      function jg(t, e, l, o, f, m, _, O, W) {
        this.tag = 1, this.containerInfo = t, this.pingCache = this.current = this.pendingChildren = null, this.timeoutHandle = Ea, this.callbackNode = this.next = this.pendingContext = this.context = this.cancelPendingCommit = null, this.callbackPriority = 0, this.expirationTimes = L(-1), this.entangledLanes = this.shellSuspendCounter = this.errorRecoveryDisabledLanes = this.expiredLanes = this.warmLanes = this.pingedLanes = this.suspendedLanes = this.pendingLanes = 0, this.entanglements = L(0), this.hiddenUpdates = L(null), this.identifierPrefix = o, this.onUncaughtError = f, this.onCaughtError = m, this.onRecoverableError = _, this.pooledCache = null, this.pooledCacheLanes = 0, this.formState = W, this.incompleteTransitions = /* @__PURE__ */ new Map();
      }
      function nf(t, e, l, o, f, m, _, O, W, tt, lt, et) {
        return t = new jg(
          t,
          e,
          l,
          _,
          W,
          tt,
          lt,
          et,
          O
        ), e = 1, m === !0 && (e |= 24), m = r(3, null, null, e), t.current = m, m.stateNode = t, e = _n(), e.refCount++, t.pooledCache = e, e.refCount++, m.memoizedState = {
          element: o,
          isDehydrated: l,
          cache: e
        }, vi(m), t;
      }
      function af(t) {
        return t ? (t = Wa, t) : Wa;
      }
      function lf(t) {
        var e = t._reactInternals;
        if (e === void 0)
          throw typeof t.render == "function" ? Error(i(188)) : (t = Object.keys(t).join(","), Error(i(268, t)));
        return t = u(e), t = t !== null ? p(t) : null, t === null ? null : Yl(t.stateNode);
      }
      function rf(t, e, l, o, f, m) {
        f = af(f), o.context === null ? o.context = f : o.pendingContext = f, o = Kn(e), o.payload = { element: l }, m = m === void 0 ? null : m, m !== null && (o.callback = m), l = Vn(t, o, e), l !== null && (Ce(l, t, e), Ml(l, t, e));
      }
      function sf(t, e) {
        if (t = t.memoizedState, t !== null && t.dehydrated !== null) {
          var l = t.retryLane;
          t.retryLane = l !== 0 && l < e ? l : e;
        }
      }
      function po(t, e) {
        sf(t, e), (t = t.alternate) && sf(t, e);
      }
      var Et = {}, Ag = ev, He = Tp(), ho = Object.assign, Og = Symbol.for("react.element"), ls = Symbol.for("react.transitional.element"), Qa = Symbol.for("react.portal"), Xa = Symbol.for("react.fragment"), of = Symbol.for("react.strict_mode"), go = Symbol.for("react.profiler"), cf = Symbol.for("react.consumer"), $n = Symbol.for("react.context"), bo = Symbol.for("react.forward_ref"), vo = Symbol.for("react.suspense"), yo = Symbol.for("react.suspense_list"), xo = Symbol.for("react.memo"), Wn = Symbol.for("react.lazy"), wo = Symbol.for("react.activity"), Rg = Symbol.for("react.memo_cache_sentinel"), uf = Symbol.iterator, Dg = Symbol.for("react.client.reference"), rs = Array.isArray, mt = Ag.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, Bg = a.rendererVersion, Hg = a.rendererPackageName, df = a.extraDevToolsConfig, Yl = a.getPublicInstance, Ug = a.getRootHostContext, qg = a.getChildHostContext, Lg = a.prepareForCommit, Gg = a.resetAfterCommit, Yg = a.createInstance;
      a.cloneMutableInstance;
      var _o = a.appendInitialChild, ff = a.finalizeInitialChildren, ss = a.shouldSetTextContent, mf = a.createTextInstance;
      a.cloneMutableTextInstance;
      var Kg = a.scheduleTimeout, Vg = a.cancelTimeout, Ea = a.noTimeout, jn = a.isPrimaryRenderer;
      a.warnsIfNotActing;
      var ye = a.supportsMutation, pn = a.supportsPersistence, xe = a.supportsHydration, Qg = a.getInstanceFromNode;
      a.beforeActiveInstanceBlur;
      var Xg = a.preparePortalMount;
      a.prepareScopeUpdate, a.getInstanceFromScope;
      var ce = a.setCurrentUpdatePriority, An = a.getCurrentUpdatePriority, Zg = a.resolveUpdatePriority;
      a.trackSchedulerEvent, a.resolveEventType, a.resolveEventTimeStamp;
      var Jg = a.shouldAttemptEagerTransition, $g = a.detachDeletedInstance;
      a.requestPostPaintCallback;
      var Wg = a.maySuspendCommit, Fg = a.maySuspendCommitOnUpdate, ko = a.maySuspendCommitInSyncRender, pf = a.preloadInstance, Ig = a.startSuspendingCommit, hf = a.suspendInstance;
      a.suspendOnActiveViewTransition;
      var Pg = a.waitForCommitToBeReady;
      a.getSuspendedCommitReason;
      var Za = a.NotPendingTransition, Na = a.HostTransitionContext, t0 = a.resetFormInstance;
      a.bindToConsole;
      var e0 = a.supportsMicrotasks, n0 = a.scheduleMicrotask, Kl = a.supportsTestSelectors, a0 = a.findFiberRoot, l0 = a.getBoundingRect, r0 = a.getTextContent, Vl = a.isHiddenSubtree, s0 = a.matchAccessibilityRole, i0 = a.setFocusIfFocusable, o0 = a.setupIntersectionObserver, c0 = a.appendChild, u0 = a.appendChildToContainer, d0 = a.commitTextUpdate, f0 = a.commitMount, m0 = a.commitUpdate, p0 = a.insertBefore, h0 = a.insertInContainerBefore, g0 = a.removeChild, b0 = a.removeChildFromContainer, gf = a.resetTextContent, v0 = a.hideInstance, y0 = a.hideTextInstance, x0 = a.unhideInstance, w0 = a.unhideTextInstance;
      a.cancelViewTransitionName, a.cancelRootViewTransitionName, a.restoreRootViewTransitionName, a.cloneRootViewTransitionContainer, a.removeRootViewTransitionClone, a.measureClonedInstance, a.hasInstanceChanged, a.hasInstanceAffectedParent, a.startViewTransition, a.startGestureTransition, a.stopViewTransition, a.getCurrentGestureOffset, a.createViewTransitionInstance;
      var _0 = a.clearContainer;
      a.createFragmentInstance, a.updateFragmentInstanceFiber, a.commitNewChildToFragmentInstance, a.deleteChildFromFragmentInstance;
      var k0 = a.cloneInstance, bf = a.createContainerChildSet, vf = a.appendChildToContainerChildSet, S0 = a.finalizeContainerChildren, yf = a.replaceContainerChildren, xf = a.cloneHiddenInstance, wf = a.cloneHiddenTextInstance, So = a.isSuspenseInstancePending, Eo = a.isSuspenseInstanceFallback, E0 = a.getSuspenseInstanceFallbackErrorDetails, N0 = a.registerSuspenseInstanceRetry, z0 = a.canHydrateFormStateMarker, T0 = a.isFormStateMarkerMatching, _f = a.getNextHydratableSibling, C0 = a.getNextHydratableSiblingAfterSingleton, M0 = a.getFirstHydratableChild, j0 = a.getFirstHydratableChildWithinContainer, A0 = a.getFirstHydratableChildWithinActivityInstance, O0 = a.getFirstHydratableChildWithinSuspenseInstance, R0 = a.getFirstHydratableChildWithinSingleton, D0 = a.canHydrateInstance, B0 = a.canHydrateTextInstance, H0 = a.canHydrateActivityInstance, U0 = a.canHydrateSuspenseInstance, q0 = a.hydrateInstance, L0 = a.hydrateTextInstance, G0 = a.hydrateActivityInstance, Y0 = a.hydrateSuspenseInstance, K0 = a.getNextHydratableInstanceAfterActivityInstance, V0 = a.getNextHydratableInstanceAfterSuspenseInstance, Q0 = a.commitHydratedInstance, X0 = a.commitHydratedContainer, Z0 = a.commitHydratedActivityInstance, J0 = a.commitHydratedSuspenseInstance, $0 = a.finalizeHydratedChildren, W0 = a.flushHydrationEvents;
      a.clearActivityBoundary;
      var F0 = a.clearSuspenseBoundary;
      a.clearActivityBoundaryFromContainer;
      var I0 = a.clearSuspenseBoundaryFromContainer, P0 = a.hideDehydratedBoundary, tb = a.unhideDehydratedBoundary, kf = a.shouldDeleteUnhydratedTailInstances;
      a.diffHydratedPropsForDevWarnings, a.diffHydratedTextForDevWarnings, a.describeHydratableInstanceForDevWarnings;
      var eb = a.validateHydratableInstance, nb = a.validateHydratableTextInstance, ln = a.supportsResources, Sf = a.isHostHoistableType, No = a.getHoistableRoot, Ef = a.getResource, Nf = a.acquireResource, zf = a.releaseResource, ab = a.hydrateHoistable, Tf = a.mountHoistable, Cf = a.unmountHoistable, lb = a.createHoistableInstance, rb = a.prepareToCommitHoistables, sb = a.mayResourceSuspendCommit, Mf = a.preloadResource, ib = a.suspendResource, le = a.supportsSingletons, jf = a.resolveSingletonInstance, ob = a.acquireSingletonInstance, Af = a.releaseSingletonInstance, Of = a.isHostSingletonType, Ja = a.isSingletonScope, zo = [], $a = -1, Wa = {}, Ue = Math.clz32 ? Math.clz32 : T, cb = Math.log, ub = Math.LN2, is = 256, os = 262144, cs = 4194304, us = He.unstable_scheduleCallback, To = He.unstable_cancelCallback, db = He.unstable_shouldYield, fb = He.unstable_requestPaint, Me = He.unstable_now, Rf = He.unstable_ImmediatePriority, mb = He.unstable_UserBlockingPriority, Co = He.unstable_NormalPriority, pb = He.unstable_IdlePriority, hb = He.log, gb = He.unstable_setDisableYieldValue, Ql = null, qe = null, Le = typeof Object.is == "function" ? Object.is : q, Df = typeof reportError == "function" ? reportError : function(t) {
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
      }, bb = Object.prototype.hasOwnProperty, Mo, Bf, jo = !1, Hf = /* @__PURE__ */ new WeakMap(), Fa = [], Ia = 0, ds = null, Xl = 0, Ze = [], Je = 0, Fn = null, hn = 1, gn = "", me = g(null), Zl = g(null), In = g(null), fs = g(null), pe = null, Yt = null, Mt = !1, Pn = null, $e = !1, Ao = Error(i(519)), ms = g(null), za = null, On = null, vb = typeof AbortController < "u" ? AbortController : function() {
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
      }, yb = He.unstable_scheduleCallback, xb = He.unstable_NormalPriority, Kt = {
        $$typeof: $n,
        Consumer: null,
        Provider: null,
        _currentValue: null,
        _currentValue2: null,
        _threadCount: 0
      }, ps = null, Pa = null, Oo = !1, hs = !1, Ro = !1, Ta = 0, Jl = null, Do = 0, tl = 0, el = null, Uf = mt.S;
      mt.S = function(t, e) {
        Kf = Me(), typeof e == "object" && e !== null && typeof e.then == "function" && hi(t, e), Uf !== null && Uf(t, e);
      };
      var Ca = g(null), nl = Error(i(460)), Bo = Error(i(474)), gs = Error(i(542)), bs = { then: function() {
      } }, Ma = null, al = null, $l = 0, ja = iu(!0), qf = iu(!1), We = [], ll = 0, Ho = 0, ta = !1, Uo = !1, rl = g(null), vs = g(0), Ge = g(null), Fe = null, It = g(0), Rn = 0, _t = null, Dt = null, te = null, ys = !1, sl = !1, Aa = !1, xs = 0, Wl = 0, il = null, wb = 0, Fl = {
        readContext: Pt,
        use: Gr,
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
      Fl.useEffectEvent = Jt;
      var Lf = {
        readContext: Pt,
        use: Gr,
        useCallback: function(t, e) {
          return _e().memoizedState = [
            t,
            e === void 0 ? null : e
          ], t;
        },
        useContext: Pt,
        useEffect: Au,
        useImperativeHandle: function(t, e, l) {
          l = l != null ? l.concat([t]) : null, Kr(
            4194308,
            4,
            Bu.bind(null, e, t),
            l
          );
        },
        useLayoutEffect: function(t, e) {
          return Kr(4194308, 4, t, e);
        },
        useInsertionEffect: function(t, e) {
          Kr(4, 2, t, e);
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
            var f = l(e);
            if (Aa) {
              B(!0);
              try {
                l(e);
              } finally {
                B(!1);
              }
            }
          } else f = e;
          return o.memoizedState = o.baseState = f, t = {
            pending: null,
            lanes: 0,
            dispatch: null,
            lastRenderedReducer: t,
            lastRenderedState: f
          }, o.queue = t, t = t.dispatch = pg.bind(
            null,
            _t,
            t
          ), [o.memoizedState, t];
        },
        useRef: function(t) {
          var e = _e();
          return t = { current: t }, e.memoizedState = t;
        },
        useState: function(t) {
          t = Ai(t);
          var e = t.queue, l = Qu.bind(
            null,
            _t,
            e
          );
          return e.dispatch = l, [t.memoizedState, l];
        },
        useDebugValue: Di,
        useDeferredValue: function(t, e) {
          var l = _e();
          return Bi(l, t, e);
        },
        useTransition: function() {
          var t = Ai(!1);
          return t = Gu.bind(
            null,
            _t,
            t.queue,
            !0,
            !1
          ), _e().memoizedState = t, [!1, t];
        },
        useSyncExternalStore: function(t, e, l) {
          var o = _t, f = _e();
          if (Mt) {
            if (l === void 0)
              throw Error(i(407));
            l = l();
          } else {
            if (l = e(), Bt === null)
              throw Error(i(349));
            (Tt & 127) !== 0 || gu(o, e, l);
          }
          f.memoizedState = l;
          var m = { value: l, getSnapshot: e };
          return f.queue = m, Au(vu.bind(null, o, m, t), [
            t
          ]), o.flags |= 2048, Ga(
            9,
            { destroy: void 0 },
            bu.bind(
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
          if (Mt) {
            var l = gn, o = hn;
            l = (o & ~(1 << 32 - Ue(o) - 1)).toString(32) + l, e = "_" + e + "R_" + l, l = xs++, 0 < l && (e += "H" + l.toString(32)), e += "_";
          } else
            l = wb++, e = "_" + e + "r_" + l.toString(32) + "_";
          return t.memoizedState = e;
        },
        useHostTransitionStatus: Hi,
        useFormState: zu,
        useActionState: zu,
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
          return e.queue = l, e = Ui.bind(
            null,
            _t,
            !0,
            l
          ), l.dispatch = e, [t, e];
        },
        useMemoCache: Ci,
        useCacheRefresh: function() {
          return _e().memoizedState = mg.bind(
            null,
            _t
          );
        },
        useEffectEvent: function(t) {
          var e = _e(), l = { impl: t };
          return e.memoizedState = l, function() {
            if ((Nt & 2) !== 0)
              throw Error(i(440));
            return l.impl.apply(void 0, arguments);
          };
        }
      }, qo = {
        readContext: Pt,
        use: Gr,
        useCallback: Uu,
        useContext: Pt,
        useEffect: Ri,
        useImperativeHandle: Hu,
        useInsertionEffect: Ru,
        useLayoutEffect: Du,
        useMemo: qu,
        useReducer: Yr,
        useRef: ju,
        useState: function() {
          return Yr(Nn);
        },
        useDebugValue: Di,
        useDeferredValue: function(t, e) {
          var l = Ft();
          return Lu(
            l,
            Dt.memoizedState,
            t,
            e
          );
        },
        useTransition: function() {
          var t = Yr(Nn)[0], e = Ft().memoizedState;
          return [
            typeof t == "boolean" ? t : Ol(t),
            e
          ];
        },
        useSyncExternalStore: hu,
        useId: Ku,
        useHostTransitionStatus: Hi,
        useFormState: Tu,
        useActionState: Tu,
        useOptimistic: function(t, e) {
          var l = Ft();
          return wu(l, Dt, t, e);
        },
        useMemoCache: Ci,
        useCacheRefresh: Vu
      };
      qo.useEffectEvent = Ou;
      var Gf = {
        readContext: Pt,
        use: Gr,
        useCallback: Uu,
        useContext: Pt,
        useEffect: Ri,
        useImperativeHandle: Hu,
        useInsertionEffect: Ru,
        useLayoutEffect: Du,
        useMemo: qu,
        useReducer: ji,
        useRef: ju,
        useState: function() {
          return ji(Nn);
        },
        useDebugValue: Di,
        useDeferredValue: function(t, e) {
          var l = Ft();
          return Dt === null ? Bi(l, t, e) : Lu(
            l,
            Dt.memoizedState,
            t,
            e
          );
        },
        useTransition: function() {
          var t = ji(Nn)[0], e = Ft().memoizedState;
          return [
            typeof t == "boolean" ? t : Ol(t),
            e
          ];
        },
        useSyncExternalStore: hu,
        useId: Ku,
        useHostTransitionStatus: Hi,
        useFormState: Mu,
        useActionState: Mu,
        useOptimistic: function(t, e) {
          var l = Ft();
          return Dt !== null ? wu(l, Dt, t, e) : (l.baseState = t, [t, l.queue.dispatch]);
        },
        useMemoCache: Ci,
        useCacheRefresh: Vu
      };
      Gf.useEffectEvent = Ou;
      var Lo = {
        enqueueSetState: function(t, e, l) {
          t = t._reactInternals;
          var o = Be(), f = Kn(o);
          f.payload = e, l != null && (f.callback = l), e = Vn(t, f, o), e !== null && (Ce(e, t, o), Ml(e, t, o));
        },
        enqueueReplaceState: function(t, e, l) {
          t = t._reactInternals;
          var o = Be(), f = Kn(o);
          f.tag = 1, f.payload = e, l != null && (f.callback = l), e = Vn(t, f, o), e !== null && (Ce(e, t, o), Ml(e, t, o));
        },
        enqueueForceUpdate: function(t, e) {
          t = t._reactInternals;
          var l = Be(), o = Kn(l);
          o.tag = 2, e != null && (o.callback = e), e = Vn(t, o, l), e !== null && (Ce(e, t, l), Ml(e, t, l));
        }
      }, Go = Error(i(461)), ee = !1, Yo = {
        dehydrated: null,
        treeContext: null,
        retryLane: 0,
        hydrationErrors: null
      }, Dn = !1, ne = !1, Ko = !1, Yf = typeof WeakSet == "function" ? WeakSet : Set, ue = null, ae = null, je = !1, rn = null, ol = 8192, _b = {
        getCacheForType: function(t) {
          var e = Pt(Kt), l = e.data.get(t);
          return l === void 0 && (l = t(), e.data.set(t, l)), l;
        },
        cacheSignal: function() {
          return Pt(Kt).controller.signal;
        }
      }, ws = 0, _s = 1, ks = 2, Ss = 3, Es = 4;
      if (typeof Symbol == "function" && Symbol.for) {
        var Il = Symbol.for;
        ws = Il("selector.component"), _s = Il("selector.has_pseudo_class"), ks = Il("selector.role"), Ss = Il("selector.test_id"), Es = Il("selector.text");
      }
      var kb = typeof WeakMap == "function" ? WeakMap : Map, Nt = 0, Bt = null, zt = null, Tt = 0, Rt = 0, Ye = null, ea = !1, cl = !1, Vo = !1, Bn = 0, $t = 0, na = 0, Oa = 0, Qo = 0, Ke = 0, ul = 0, Pl = null, Ae = null, Xo = !1, Ns = 0, Kf = 0, tr = 1 / 0, zs = null, aa = null, re = 0, la = null, dl = null, Hn = 0, Zo = 0, Jo = null, Vf = null, er = 0, $o = null;
      return Et.attemptContinuousHydration = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var e = xa(t, 67108864);
          e !== null && Ce(e, t, 67108864), po(t, 67108864);
        }
      }, Et.attemptHydrationAtCurrentPriority = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var e = Be();
          e = S(e);
          var l = xa(t, e);
          l !== null && Ce(l, t, e), po(t, e);
        }
      }, Et.attemptSynchronousHydration = function(t) {
        switch (t.tag) {
          case 3:
            if (t = t.stateNode, t.current.memoizedState.isDehydrated) {
              var e = j(t.pendingLanes);
              if (e !== 0) {
                for (t.pendingLanes |= 2, t.entangledLanes |= 2; e; ) {
                  var l = 1 << 31 - Ue(e);
                  t.entanglements[1] |= l, e &= ~l;
                }
                Re(t), (Nt & 6) === 0 && (tr = Me() + 500, Yn(0));
              }
            }
            break;
          case 31:
          case 13:
            e = xa(t, 2), e !== null && Ce(e, t, 2), Ud(), po(t, 2);
        }
      }, Et.batchedUpdates = function(t, e) {
        return t(e);
      }, Et.createComponentSelector = function(t) {
        return { $$typeof: ws, value: t };
      }, Et.createContainer = function(t, e, l, o, f, m, _, O, W, tt) {
        return nf(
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
          W,
          tt
        );
      }, Et.createHasPseudoClassSelector = function(t) {
        return { $$typeof: _s, value: t };
      }, Et.createHydrationContainer = function(t, e, l, o, f, m, _, O, W, tt, lt, et, it, xt) {
        return t = nf(
          l,
          o,
          !0,
          t,
          f,
          m,
          O,
          xt,
          W,
          tt,
          lt,
          et
        ), t.context = af(null), l = t.current, o = Be(), o = S(o), f = Kn(o), f.callback = e ?? null, Vn(l, f, o), e = o, t.current.lanes = e, J(t, e), Re(t), t;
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
        return { $$typeof: ks, value: t };
      }, Et.createTestNameSelector = function(t) {
        return { $$typeof: Ss, value: t };
      }, Et.createTextSelector = function(t) {
        return { $$typeof: Es, value: t };
      }, Et.defaultOnCaughtError = function(t) {
        console.error(t);
      }, Et.defaultOnRecoverableError = function(t) {
        Df(t);
      }, Et.defaultOnUncaughtError = function(t) {
        Df(t);
      }, Et.deferredUpdates = function(t) {
        var e = mt.T, l = An();
        try {
          return ce(32), mt.T = null, t();
        } finally {
          ce(l), mt.T = e;
        }
      }, Et.discreteUpdates = function(t, e, l, o, f) {
        var m = mt.T, _ = An();
        try {
          return ce(2), mt.T = null, t(e, l, o, f);
        } finally {
          ce(_), mt.T = m, Nt === 0 && (tr = Me() + 500);
        }
      }, Et.findAllNodes = so, Et.findBoundingRects = function(t, e) {
        if (!Kl) throw Error(i(363));
        e = so(t, e), t = [];
        for (var l = 0; l < e.length; l++)
          t.push(l0(e[l]));
        for (e = t.length - 1; 0 < e; e--) {
          l = t[e];
          for (var o = l.x, f = o + l.width, m = l.y, _ = m + l.height, O = e - 1; 0 <= O; O--)
            if (e !== O) {
              var W = t[O], tt = W.x, lt = tt + W.width, et = W.y, it = et + W.height;
              if (o >= tt && m >= et && f <= lt && _ <= it) {
                t.splice(e, 1);
                break;
              } else if (o !== tt || l.width !== W.width || it < m || et > _) {
                if (!(m !== et || l.height !== W.height || lt < o || tt > f)) {
                  tt > o && (W.width += tt - o, W.x = o), lt < f && (W.width = f - tt), t.splice(e, 1);
                  break;
                }
              } else {
                et > m && (W.height += et - m, W.y = m), it < _ && (W.height = _ - et), t.splice(e, 1);
                break;
              }
            }
        }
        return t;
      }, Et.findHostInstance = lf, Et.findHostInstanceWithNoPortals = function(t) {
        return t = u(t), t = t !== null ? b(t) : null, t === null ? null : Yl(t.stateNode);
      }, Et.findHostInstanceWithWarning = function(t) {
        return lf(t);
      }, Et.flushPassiveEffects = Gl, Et.flushSyncFromReconciler = function(t) {
        var e = Nt;
        Nt |= 1;
        var l = mt.T, o = An();
        try {
          if (ce(2), mt.T = null, t)
            return t();
        } finally {
          ce(o), mt.T = l, Nt = e, (Nt & 6) === 0 && Yn(0);
        }
      }, Et.flushSyncWork = Ud, Et.focusWithin = function(t, e) {
        if (!Kl) throw Error(i(363));
        for (t = ao(t), e = Rd(t, e), e = Array.from(e), t = 0; t < e.length; ) {
          var l = e[t++], o = l.tag;
          if (!Vl(l)) {
            if ((o === 5 || o === 26 || o === 27) && i0(l.stateNode))
              return !0;
            for (l = l.child; l !== null; )
              e.push(l), l = l.sibling;
          }
        }
        return !1;
      }, Et.getFindAllNodesFailureDescription = function(t, e) {
        if (!Kl) throw Error(i(363));
        var l = 0, o = [];
        t = [ao(t), 0];
        for (var f = 0; f < t.length; ) {
          var m = t[f++], _ = m.tag, O = t[f++], W = e[O];
          if ((_ !== 5 && _ !== 26 && _ !== 27 || !Vl(m)) && (lo(m, W) && (o.push(ro(W)), O++, O > l && (l = O)), O < e.length))
            for (m = m.child; m !== null; )
              t.push(m, O), m = m.sibling;
        }
        if (l < e.length) {
          for (t = []; l < e.length; l++)
            t.push(ro(e[l]));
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
            return Yl(t.child.stateNode);
          default:
            return t.child.stateNode;
        }
      }, Et.injectIntoDevTools = function() {
        var t = {
          bundleType: 0,
          version: Bg,
          rendererPackageName: Hg,
          currentDispatcherRef: mt,
          reconcilerVersion: "19.2.0"
        };
        if (df !== null && (t.rendererConfig = df), typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u") t = !1;
        else {
          var e = __REACT_DEVTOOLS_GLOBAL_HOOK__;
          if (e.isDisabled || !e.supportsFiber) t = !0;
          else {
            try {
              Ql = e.inject(t), qe = e;
            } catch {
            }
            t = !!e.checkDCE;
          }
        }
        return t;
      }, Et.isAlreadyRendering = function() {
        return (Nt & 6) !== 0;
      }, Et.observeVisibleRects = function(t, e, l, o) {
        if (!Kl) throw Error(i(363));
        t = so(t, e);
        var f = o0(
          t,
          l,
          o
        ).disconnect;
        return {
          disconnect: function() {
            f();
          }
        };
      }, Et.shouldError = function() {
        return null;
      }, Et.shouldSuspend = function() {
        return !1;
      }, Et.startHostTransition = function(t, e, l, o) {
        if (t.tag !== 5) throw Error(i(476));
        var f = Yu(t).queue;
        Gu(
          t,
          f,
          e,
          Za,
          l === null ? s : function() {
            var m = Yu(t);
            return m.next === null && (m = t.alternate.memoizedState), Rl(
              t,
              m.next.queue,
              {},
              Be()
            ), l(o);
          }
        );
      }, Et.updateContainer = function(t, e, l, o) {
        var f = e.current, m = Be();
        return rf(
          f,
          m,
          t,
          e,
          l,
          o
        ), m;
      }, Et.updateContainerSync = function(t, e, l, o) {
        return rf(
          e.current,
          2,
          t,
          e,
          l,
          o
        ), 2;
      }, Et;
    }, n.exports.default = n.exports, Object.defineProperty(n.exports, "__esModule", { value: !0 });
  })(Po)), Po.exports;
}
var am;
function lv() {
  return am || (am = 1, Io.exports = av()), Io.exports;
}
var rv = lv();
const Cp = /* @__PURE__ */ Jc(rv);
var sv = Tp(), nc = { exports: {} }, Un = {};
/**
 * @license React
 * react-reconciler-constants.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var lm;
function iv() {
  return lm || (lm = 1, Un.ConcurrentRoot = 1, Un.ContinuousEventPriority = 8, Un.DefaultEventPriority = 32, Un.DiscreteEventPriority = 2, Un.IdleEventPriority = 268435456, Un.LegacyRoot = 0, Un.NoEventPriority = 0), Un;
}
var rm;
function ov() {
  return rm || (rm = 1, nc.exports = iv()), nc.exports;
}
var yl = ov();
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
const Mp = ["accent", "panel-bg", "surface-0", "surface-1", "surface-dim", "overlay-0", "overlay-1", "text", "subtext-0", "mauve", "green", "yellow", "red", "blue", "teal", "peach", "backdrop", "card-bg"], xc = 16, kr = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active"]), cv = [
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
], sm = {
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
}, uv = /* @__PURE__ */ new Set([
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
]), jp = {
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
}, Ap = {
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
}, wc = ["font-size", "color", ...new Set([...Object.keys(jp), ...Object.keys(Ap)].filter((n) => n !== "font-size" && n !== "color"))], dv = new Set(wc);
function be(n, a = " ") {
  const r = [];
  let s = 0, i = "";
  for (let c = 0; c < n.length; c++) {
    const d = n[c];
    if (d === "(" ? s++ : d === ")" && s--, s === 0 && (a === " " ? /\s/.test(d) : d === a)) {
      (i.trim() || a !== " ") && r.push(i.trim()), i = "";
      continue;
    }
    i += d;
  }
  return (i.trim() || a !== " " && r.length) && r.push(i.trim()), r;
}
function _c(n, a, r = 0) {
  if (r > 32) return null;
  let s = "", i = 0;
  for (; ; ) {
    const c = n.indexOf("var(", i);
    if (c < 0)
      return s += n.slice(i), s;
    s += n.slice(i, c);
    let d = 1, u = c + 4;
    for (; u < n.length && d; u++)
      n[u] === "(" ? d++ : n[u] === ")" && d--;
    const p = n.slice(c + 4, u - 1), b = be(p, ","), v = b[0].trim(), h = b.length > 1 ? p.slice(p.indexOf(",") + 1).trim() : null;
    let g = a(v);
    if ((g == null || g === "initial") && (g = h), g == null) return null;
    const k = _c(g, a, r + 1);
    if (k === null) return null;
    s += k, i = u;
  }
}
function fv(n) {
  const a = [], r = /\s*(?:(-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|[a-z]+)?|([a-z-]+)\(|(infinity)|([()+*/,])|(-)(?=\s))/giy;
  let s, i = 0;
  for (; i < n.length; ) {
    if (r.lastIndex = i, s = r.exec(n), !s || s.index !== i) {
      if (/^\s+$/.test(n.slice(i))) break;
      return null;
    }
    i = r.lastIndex, s[1] !== void 0 ? a.push({ num: parseFloat(s[1]), unit: (s[2] ?? "").toLowerCase() }) : s[3] ? a.push({ fn: s[3].toLowerCase() }) : s[4] ? a.push({ num: 1 / 0, unit: "" }) : a.push({ op: s[5] ?? s[6] });
  }
  return a;
}
function ma(n, a) {
  const r = fv(n.trim().replace(/env\(\s*safe-area-inset-(?:top|right|bottom|left)\s*(?:,[^()]*)?\)/gi, "0px"));
  if (!r) return null;
  let s = 0;
  const i = ({ num: g, unit: k }) => {
    switch (k) {
      case "":
        return { px: 0, pct: 0, num: g, unitless: !0 };
      case "px":
        return { px: g, pct: 0, num: 0 };
      case "rem":
        return { px: g * xc, pct: 0, num: 0 };
      case "em":
        return { px: g * (a.fontSize ?? xc), pct: 0, num: 0 };
      case "%":
        return { px: 0, pct: g, num: 0 };
      case "vh":
      case "dvh":
      case "svh":
      case "lvh":
        return { px: g / 100 * (a.viewport?.height ?? 800), pct: 0, num: 0 };
      case "vw":
      case "dvw":
      case "svw":
      case "lvw":
        return { px: g / 100 * (a.viewport?.width ?? 1e3), pct: 0, num: 0 };
      case "pt":
        return { px: g * (4 / 3), pct: 0, num: 0 };
      default:
        return null;
    }
  }, c = (g, k, N) => g && k ? { px: g.px + N * k.px, pct: g.pct + N * k.pct, num: g.num + N * k.num, unitless: g.unitless && k.unitless } : null, d = (g, k) => g ? { px: g.px * k, pct: g.pct * k, num: g.num * k, unitless: g.unitless } : null, u = (g) => g && g.unitless;
  function p() {
    const g = r[s++];
    if (!g) return null;
    if (g.num !== void 0) return i(g);
    if (g.op === "(") {
      const k = v();
      return r[s]?.op !== ")" ? null : (s++, k);
    }
    if (g.op === "-" || g.op === "+") {
      const k = p();
      return g.op === "-" ? d(k, -1) : k;
    }
    if (g.fn) {
      const k = [];
      for (; ; ) {
        k.push(v());
        const j = r[s++];
        if (!j) return null;
        if (j.op === ")") break;
        if (j.op !== ",") return null;
      }
      if (k.some((j) => !j)) return null;
      if (g.fn === "calc") return k[0];
      if (!(k.every((j) => !j.pct) || k.every((j) => !j.px && !j.num))) return null;
      const T = (j) => j.px + j.pct + j.num;
      return g.fn === "min" ? k.reduce((j, U) => T(U) < T(j) ? U : j) : g.fn === "max" ? k.reduce((j, U) => T(U) > T(j) ? U : j) : g.fn === "clamp" && k.length === 3 ? T(k[1]) < T(k[0]) ? k[0] : T(k[1]) > T(k[2]) ? k[2] : k[1] : null;
    }
    return null;
  }
  function b() {
    let g = p();
    for (; r[s] && (r[s].op === "*" || r[s].op === "/"); ) {
      const k = r[s++].op, N = p();
      if (!g || !N) return null;
      k === "*" ? g = u(N) ? d(g, N.num) : u(g) ? d(N, g.num) : null : g = u(N) && N.num !== 0 ? d(g, 1 / N.num) : null;
    }
    return g;
  }
  function v() {
    let g = b();
    for (; r[s] && (r[s].op === "+" || r[s].op === "-"); ) {
      const k = r[s++].op;
      g = c(g, b(), k === "-" ? -1 : 1);
    }
    return g;
  }
  const h = v();
  return s !== r.length || !h ? null : h;
}
function kc(n, a) {
  const r = n.trim().toLowerCase();
  if (/^(auto|none|normal|fit-content|max-content|min-content|medium|thin|thick)$/.test(r))
    return r === "thin" ? { px: 1 } : r === "medium" ? { px: 3 } : r === "thick" ? { px: 5 } : r;
  const s = ma(r, a);
  return s ? s.unitless ? s.num === 0 ? { px: 0 } : { expr: n.trim() } : s.pct && (s.px || s.num) ? { expr: n.trim() } : s.pct ? { pct: s.pct } : { px: mv(s.px) } : { expr: n.trim() };
}
const mv = (n) => Number.isFinite(n) ? n : n > 0 ? 34e37 : -34e37, Cs = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0"), pv = ([n, a, r, s]) => `#${Cs(n)}${Cs(a)}${Cs(r)}${Cs(s * 255)}`;
function im(n) {
  const a = n.slice(1), r = a.length <= 4 ? a.split("").map((i) => i + i).join("") : a;
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(r)) return null;
  const s = (i) => parseInt(r.slice(i, i + 2), 16);
  return [s(0), s(2), s(4), r.length === 8 ? s(6) / 255 : 1];
}
function Ws(n, a) {
  const r = n.trim().toLowerCase();
  if (r === "currentcolor") return "currentcolor";
  const s = /^perchtoken\(([a-z0-9-]+)\)$/.exec(r);
  if (s) {
    const b = a(s[1]), v = b && im(b);
    return v ? { rgba: v, token: s[1] } : null;
  }
  if (r.startsWith("#")) {
    const b = im(r);
    return b ? { rgba: b, token: null } : null;
  }
  if (sm[r]) return { rgba: [...sm[r]], token: null };
  const i = /^(rgba?|color-mix)\((.*)\)$/s.exec(r);
  if (!i) return null;
  if (i[1] === "color-mix") {
    const b = be(i[2], ",");
    if (b.length !== 3 || !/^in\s+(srgb|srgb-linear|oklab|lab|oklch|lch|hsl|xyz)/.test(b[0])) return null;
    const v = (B) => {
      const q = be(B), F = q.findIndex((K) => /%$/.test(K)), D = F >= 0 ? parseFloat(q[F]) / 100 : null;
      return { color: Ws(q.filter((K, P) => P !== F).join(" "), a), pct: D };
    }, h = v(b[1]), g = v(b[2]);
    if (!h.color || !g.color || h.color === "currentcolor" || g.color === "currentcolor") return null;
    let k = h.pct, N = g.pct;
    k === null && N === null ? (k = 0.5, N = 0.5) : k === null ? k = 1 - N : N === null && (N = 1 - k);
    const T = k + N, j = T < 1 ? T : 1;
    k /= T, N /= T;
    const [U, E, Q, Y] = h.color.rgba, [L, J, w, y] = g.color.rgba, x = Y * k + y * N, z = (B, q) => x === 0 ? 0 : (B * Y * k + q * y * N) / x, S = [z(U, L), z(E, J), z(Q, w), x * j], M = y === 0 ? h.color.token : Y === 0 ? g.color.token : null;
    return { rgba: S, token: M };
  }
  const c = i[2].includes(",") ? be(i[2], ",") : be(i[2].replace("/", " / ")).filter((b) => b !== "/");
  if (c.length < 3) return null;
  const d = (b) => b.endsWith("%") ? parseFloat(b) / 100 * 255 : parseFloat(b), u = c[3] === void 0 ? 1 : c[3].endsWith("%") ? parseFloat(c[3]) / 100 : parseFloat(c[3]), p = [d(c[0]), d(c[1]), d(c[2]), u];
  return p.some((b) => Number.isNaN(b)) ? null : { rgba: p, token: null };
}
const dr = ["top", "right", "bottom", "left"], hv = ["top-left", "top-right", "bottom-right", "bottom-left"], Ms = (n) => [n[0], n[1] ?? n[0], n[2] ?? n[0], n[3] ?? n[1] ?? n[0]], om = /* @__PURE__ */ new Set(["none", "hidden", "solid", "dashed", "dotted", "double", "groove", "ridge", "inset", "outset"]);
function Sc(n, a) {
  const r = a.trim(), s = () => be(r);
  switch (n) {
    case "padding":
    case "margin": {
      const i = Ms(s());
      return dr.map((c, d) => [`${n}-${c}`, i[d]]);
    }
    case "padding-inline":
    case "margin-inline": {
      const i = s(), c = n.split("-")[0];
      return [[`${c}-left`, i[0]], [`${c}-right`, i[1] ?? i[0]]];
    }
    case "padding-block":
    case "margin-block": {
      const i = s(), c = n.split("-")[0];
      return [[`${c}-top`, i[0]], [`${c}-bottom`, i[1] ?? i[0]]];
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
      const i = Ms(s());
      return dr.map((c, d) => [c, i[d]]);
    }
    case "inset-inline": {
      const i = s();
      return [["left", i[0]], ["right", i[1] ?? i[0]]];
    }
    case "inset-block": {
      const i = s();
      return [["top", i[0]], ["bottom", i[1] ?? i[0]]];
    }
    case "inset-inline-start":
      return [["left", r]];
    case "inset-inline-end":
      return [["right", r]];
    case "border-width":
    case "border-style":
    case "border-color": {
      const i = n.split("-")[1], c = Ms(s());
      return dr.map((d, u) => [`border-${d}-${i}`, c[u]]);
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
      const i = n === "border" ? dr : n === "border-inline" ? ["left", "right"] : n === "border-block" ? ["top", "bottom"] : n === "border-inline-start" ? ["left"] : n === "border-inline-end" ? ["right"] : [n.slice(7)];
      let c = "medium", d = "none", u = "currentcolor";
      if (r !== "none" && r !== "0")
        for (const p of s())
          om.has(p) ? d = p : /^(thin|medium|thick|-?[\d.]|calc\()/.test(p) ? c = p : u = p;
      else r === "0" && (c = "0");
      return i.flatMap((p) => [[`border-${p}-width`, c], [`border-${p}-style`, d], [`border-${p}-color`, u]]);
    }
    case "border-inline-width": {
      const i = s();
      return [["border-left-width", i[0]], ["border-right-width", i[1] ?? i[0]]];
    }
    case "border-block-width": {
      const i = s();
      return [["border-top-width", i[0]], ["border-bottom-width", i[1] ?? i[0]]];
    }
    case "border-inline-style": {
      const i = s();
      return [["border-left-style", i[0]], ["border-right-style", i[1] ?? i[0]]];
    }
    case "border-inline-color": {
      const i = s();
      return [["border-left-color", i[0]], ["border-right-color", i[1] ?? i[0]]];
    }
    case "border-radius": {
      const i = Ms(be(r.split("/")[0]));
      return hv.map((c, d) => [`border-${c}-radius`, i[d]]);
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
      return r === "none" ? [["background-color", "transparent"], ["background-image", "none"]] : Ws(r, () => "#000000") ? [["background-color", r], ["background-image", "none"]] : [["background-color", "transparent"], ["background-image", r]];
    // ponytail: only the CSS-wide keywords (`[font:inherit]` on a button); a full `font` value is kept unexpanded.
    case "font":
      return /^(inherit|initial|unset|revert|revert-layer)$/.test(r) ? ["font-family", "font-size", "font-weight", "font-style", "line-height"].map((i) => [i, r]) : [[n, r]];
    case "overflow": {
      const i = s();
      return [["overflow-x", i[0]], ["overflow-y", i[1] ?? i[0]]];
    }
    case "gap": {
      const i = s();
      return [["row-gap", i[0]], ["column-gap", i[1] ?? i[0]]];
    }
    case "grid-gap":
      return Sc("gap", r);
    case "place-items": {
      const i = s();
      return [["align-items", i[0]], ["justify-items", i[1] ?? i[0]]];
    }
    case "place-self": {
      const i = s();
      return [["align-self", i[0]], ["justify-self", i[1] ?? i[0]]];
    }
    case "place-content": {
      const i = s();
      return [["align-content", i[0]], ["justify-content", i[1] ?? i[0]]];
    }
    case "flex": {
      if (r === "none") return [["flex-grow", "0"], ["flex-shrink", "0"], ["flex-basis", "auto"]];
      if (r === "auto") return [["flex-grow", "1"], ["flex-shrink", "1"], ["flex-basis", "auto"]];
      if (r === "initial") return [["flex-grow", "0"], ["flex-shrink", "1"], ["flex-basis", "auto"]];
      const i = s(), c = i.filter((u) => /^[\d.]+$/.test(u)), d = i.find((u) => !/^[\d.]+$/.test(u));
      return [["flex-grow", c[0] ?? "1"], ["flex-shrink", c[1] ?? "1"], ["flex-basis", d ?? (c.length ? "0%" : "auto")]];
    }
    case "flex-flow": {
      const i = [];
      for (const c of s()) i.push(/wrap/.test(c) ? ["flex-wrap", c] : ["flex-direction", c]);
      return i;
    }
    case "outline": {
      if (r === "none" || r === "0") return [["outline-style", "none"], ["outline-width", "medium"], ["outline-color", "currentcolor"]];
      let i = "medium", c = "none", d = "currentcolor";
      for (const u of s())
        om.has(u) || u === "auto" ? c = u : /^(thin|medium|thick|-?[\d.]|calc\()/.test(u) ? i = u : d = u;
      return [["outline-width", i], ["outline-style", c], ["outline-color", d]];
    }
    case "transition": {
      if (r === "none") return [["transition-property", "none"], ["transition-duration", "0s"]];
      const i = be(r, ","), c = i.map((u) => be(u).find((p) => !/^[\d.]+m?s$/.test(p) && !/^(ease|linear|step|cubic)/.test(p)) ?? "all"), d = i.map((u) => be(u).find((p) => /^[\d.]+m?s$/.test(p)) ?? "0s");
      return [["transition-property", c.join(", ")], ["transition-duration", d.join(", ")]];
    }
    case "text-decoration":
      return [["text-decoration-line", s()[0] ?? "none"]];
    case "-webkit-user-select":
      return [["user-select", r]];
    case "word-wrap":
      return [["overflow-wrap", r]];
    default:
      return [[n, r]];
  }
}
function gv(n, a) {
  return n ? be(n, ",").some((r) => {
    let s = r.trim().toLowerCase(), i = !1;
    s.startsWith("not ") && (i = !0, s = s.slice(4)), s.startsWith("only ") && (s = s.slice(5));
    const c = s.split(/\s+and\s+/).every((d) => {
      if (d = d.trim(), d === "all" || d === "screen") return !0;
      if (d === "print") return !1;
      const u = /^\((.+)\)$/.exec(d);
      if (!u) return !1;
      const p = u[1].trim(), b = /^([a-z-]+)\s*:\s*(.+)$/.exec(p);
      if (b) {
        const [, h, g] = b, k = (N) => {
          const T = kc(N, { viewport: a });
          return typeof T == "object" && "px" in T ? T.px : NaN;
        };
        switch (h) {
          case "min-width":
            return a.width >= k(g);
          case "max-width":
            return a.width <= k(g);
          case "min-height":
            return a.height >= k(g);
          case "max-height":
            return a.height <= k(g);
          case "hover":
          case "any-hover":
            return g.trim() === "hover";
          case "pointer":
          case "any-pointer":
            return g.trim() === "fine";
          case "prefers-reduced-motion":
            return g.trim() === "no-preference";
          case "prefers-color-scheme":
            return g.trim() === (a.dark === !1 ? "light" : "dark");
          default:
            return !1;
        }
      }
      const v = /^(width|height)\s*(>=|<=|>|<|=)\s*(.+)$/.exec(p);
      if (v) {
        const h = v[1] === "width" ? a.width : a.height, g = kc(v[3], { viewport: a }), k = typeof g == "object" && "px" in g ? g.px : NaN;
        switch (v[2]) {
          case ">=":
            return h >= k;
          case "<=":
            return h <= k;
          case ">":
            return h > k;
          case "<":
            return h < k;
          default:
            return h === k;
        }
      }
      return !1;
    });
    return i ? !c : c;
  }) : !0;
}
function bv(n, a) {
  const r = a[a.length - 1].compound;
  return di(r)[0] ?? n;
}
function vv(n) {
  const a = (r) => r.some((s) => kr.has(s.name) || (s.list ?? []).some((i) => i.some(({ compound: c }) => a(c.pseudos))));
  return a(n[n.length - 1].compound.pseudos);
}
function yv(n) {
  const a = /* @__PURE__ */ new Set(), r = /* @__PURE__ */ new Set(), s = (i, c) => {
    i.forEach(({ compound: d }, u) => {
      const p = c && u === i.length - 1;
      for (const b of d.pseudos)
        if (kr.has(b.name) && (p ? a : r).add(b.name), b.list && b.name !== "not") for (const v of b.list) s(v, p);
    });
  };
  return s(n, !0), { subject: a, ancestor: r };
}
function di(n) {
  const a = [...n.classes];
  for (const r of n.pseudos)
    if (!(r.name !== "is" && r.name !== "where"))
      for (const s of r.list) s.length === 1 && a.push(...di(s[0].compound));
  return a;
}
function xv(n, a) {
  const r = (s, i) => {
    s.forEach(({ compound: c }, d) => {
      const u = i && d === s.length - 1, p = c.pseudos.filter((b) => kr.has(b.name)).map((b) => b.name);
      if (!u) for (const b of p) for (const v of di(c)) a.add(`${b}:${v}`);
      for (const b of c.pseudos) if (b.list && b.name !== "not") for (const v of b.list) r(v, u);
    });
  };
  r(n, !0);
}
function wv(n, a) {
  const r = (i, c = /* @__PURE__ */ new Set()) => {
    for (const d of i.pseudos) {
      kr.has(d.name) && c.add(d.name);
      for (const u of d.list ?? []) for (const p of u) r(p.compound, c);
    }
    return c;
  }, s = (i, c) => {
    i.forEach(({ compound: d }, u) => {
      if (u === i.length - 1) {
        for (const b of d.pseudos) for (const v of b.list ?? []) s(v);
        return;
      }
      const p = di(d);
      for (const b of r(d)) for (const v of p.length ? p : ["*"]) a.add(`${b}:${v}`);
    });
  };
  s(n);
}
class _v {
  constructor(a) {
    this.properties = a.properties ?? {}, this.rules = [], this.skipped = 0, this.index = /* @__PURE__ */ new Map(), this.trackedStates = /* @__PURE__ */ new Set(), this.stateReads = /* @__PURE__ */ new Set(), this.dependsCache = /* @__PURE__ */ new Map(), this.candidateCache = /* @__PURE__ */ new Map(), this.selectorAttrs = /* @__PURE__ */ new Set(), this.subjectAttrs = /* @__PURE__ */ new Set();
    const r = (c, d) => {
      const u = d[d.length - 1].compound;
      for (const b of u.attrs) this.subjectAttrs.add(b.name);
      const p = u.classes.length ? `.${u.classes[0]}` : u.tag && u.tag !== "*" ? u.tag : "*";
      this.index.has(p) || this.index.set(p, []), this.index.get(p).push(c);
    };
    let s = 0;
    const i = (c, d) => {
      for (const [u, p, b, v] of c)
        for (const h of Qc(u)) {
          let g;
          try {
            g = Xc(h);
          } catch (j) {
            if (j instanceof ge) {
              this.skipped++;
              continue;
            }
            throw j;
          }
          const k = yv(g);
          Dp(g, this.selectorAttrs), xv(g, this.trackedStates), wv(g, this.stateReads);
          const N = g[g.length - 1].compound.pseudoElement, T = { steps: g, media: p, layer: b, origin: d, order: s++, specificity: vp(g), decls: v, states: k, pseudo: N, own: Nv(g), assumed: vv(g), above: Sv(g), source: d === 0 ? `ua:${g[g.length - 1].compound.tag ?? "*"}` : bv(h, g) };
          this.rules.push(T), r(T, g);
        }
    };
    i(cv.map(([c, d]) => [c, null, 0, Object.entries(d)]), 0), i(a.rules, 1);
  }
  /** Rules that may match `element` (by its classes, its tag, and the universal ones), or its `pseudo` box
   * (`before`, `after`). */
  candidates(a, r = null, s = null) {
    const i = `${a.tagName} ${a.className}|${r ?? ""}|${s ?? ""}`, c = this.candidateCache.get(i);
    if (c) return c;
    if (s !== null) {
      const v = this.candidates(a, r).filter((h) => {
        const g = h.reads ??= Ec(h.steps);
        return (g.has || g.focusWithin) === s;
      });
      return this.candidateCache.set(i, v), v;
    }
    const d = [], u = /* @__PURE__ */ new Set(), p = new Set(a.classList), b = (v) => {
      if (v) for (const h of v) !u.has(h) && h.pseudo === r && (u.add(h), Op(h.steps[h.steps.length - 1].compound, a.tagName, p) && d.push(h));
    };
    for (const v of a.classList) b(this.index.get(`.${v}`));
    return b(this.index.get(a.tagName)), b(this.index.get("*")), this.candidateCache.set(i, d), d;
  }
  /** What the rules that may match `element` (any pseudo-element) read besides the element and its parent's computed
   * style: `anc`, an ancestor's attributes or state; `pos`, whether it is its parent's first or last child; `nth`, its
   * index; `ancPos`, an ancestor's position. The description's cache keys on exactly these (`describe.mjs`). */
  depends(a) {
    const r = a.dependsIn;
    if (r && r.sheet === this && r.version === a.version) return r.deps;
    const s = this.dependsOf(a);
    return a.version !== void 0 && (a.dependsIn = { sheet: this, version: a.version, deps: s }), s;
  }
  dependsOf(a) {
    const r = (u) => a.getAttribute?.(u) != null;
    let s = `${a.tagName} ${a.className}`;
    for (const u of this.subjectAttrs) r(u) && (s += ` [${u}]`);
    let i = this.dependsCache.get(s);
    if (i) return i;
    i = { anc: !1, pos: !1, nth: !1, ancPos: !1, has: !1, focusWithin: !1 };
    const c = /* @__PURE__ */ new Set(), d = (u) => {
      for (const p of u ?? []) {
        if (c.has(p) || !p.steps[p.steps.length - 1].compound.attrs.every((v) => r(v.name))) continue;
        c.add(p);
        const b = p.reads ??= Ec(p.steps);
        i.anc ||= b.anc, i.pos ||= b.pos, i.nth ||= b.nth, i.ancPos ||= b.ancPos, i.has ||= b.has, i.focusWithin ||= b.focusWithin;
      }
    };
    for (const u of a.classList) d(this.index.get(`.${u}`));
    return d(this.index.get(a.tagName)), d(this.index.get("*")), this.dependsCache.set(s, i), i;
  }
  /** Whether a rule that may match `element` reads interaction `state` on one of its ancestors (`group-hover:`). */
  readsAncestor(a, r) {
    return this.candidates(a).some((s) => s.states.ancestor.has(r));
  }
  /** Whether a rule may read one of the interaction `states` of `element` from another element (an ancestor's
   * `group-hover:`, `group-focus-within:`): only then does a change of them restyle what lies below it. */
  readsStateAbove(a, r) {
    for (const s of r) {
      if (this.stateReads.has(`${s}:*`)) return !0;
      for (const i of a.classList) if (this.stateReads.has(`${s}:${i}`)) return !0;
    }
    return !1;
  }
  /** Whether `element` carries a class whose interaction state some rule reads on an ancestor. */
  tracks(a, r) {
    for (const s of a.classList) if (this.trackedStates.has(`${r}:${s}`)) return !0;
    return !1;
  }
}
function Op(n, a, r) {
  if (n.tag && n.tag !== "*" && n.tag !== a) return !1;
  for (const s of n.classes) if (!r.has(s)) return !1;
  for (const s of n.pseudos) {
    if (s.name === "has") return !0;
    if (s.name === "root" && a !== "html" || (s.name === "where" || s.name === "is") && s.list.every((i) => i.length === 1 && !Op(i[0].compound, a, r))) return !1;
  }
  return !0;
}
const kv = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "nth-child"]);
function Sv(n) {
  const a = [];
  for (let r = n.length - 1; r > 0 && !(n[r].combinator !== " " && n[r].combinator !== ">"); r--)
    a.push(...n[r - 1].compound.classes);
  return a;
}
function Rp(n) {
  const a = n.parentElement;
  if (!a) return Ev;
  const r = Rp(a), s = n.aboveCache;
  if (s && s.parent === a && s.name === a.className && s.base === r) return s.set;
  const i = a.classSet, c = i.size === 0 ? r : /* @__PURE__ */ new Set([...r, ...i]);
  return n.aboveCache = { parent: a, name: a.className, base: r, set: c }, c;
}
const Ev = /* @__PURE__ */ new Set();
function Nv(n) {
  if (n.length !== 1) return !1;
  const { compound: a } = n[0];
  return !a.id && !a.attrs.length && a.pseudos.every((r) => kr.has(r.name) && r.name !== "focus-within");
}
function Dp(n, a) {
  for (const { compound: r } of n) {
    for (const s of r.attrs) a.add(s.name);
    for (const s of r.pseudos) for (const i of s.list ?? []) Dp(i, a);
  }
}
function Ec(n, a = !0, r = { anc: !1, pos: !1, nth: !1, ancPos: !1, has: !1, focusWithin: !1 }) {
  return n.forEach((s, i) => {
    const c = a && i === n.length - 1;
    c || (r.anc = !0);
    for (const d of s.compound.pseudos)
      if (kv.has(d.name) && (c ? r.pos = !0 : r.ancPos = !0, d.name === "nth-child" && c && (r.nth = !0)), d.name === "has" && (r.has = !0), d.name === "focus-within" && (r.focusWithin = !0), d.list && d.name !== "has") for (const u of d.list) Ec(u, c, r);
  }), r;
}
const zv = /* @__PURE__ */ new Set(["opacity", "z-index", "flex-grow", "flex-shrink", "font-weight", "line-height", "flex", "order", "-webkit-line-clamp", "zoom"]);
function cm(n) {
  if (!n || typeof n != "object") return [];
  const a = [];
  for (const [r, s] of Object.entries(n)) {
    if (s == null || s === "" || typeof s == "boolean") continue;
    const i = r.startsWith("--") ? r : r.replace(/[A-Z]/g, (d) => `-${d.toLowerCase()}`).replace(/^(webkit|moz|ms)-/, "-$1-"), c = typeof s == "number" && s !== 0 && !zv.has(i) && !i.startsWith("--") ? `${s}px` : String(s);
    a.push([i, c]);
  }
  return a;
}
const Tv = { className: "class", htmlFor: "for", tabIndex: "tabindex" };
function um(n) {
  if (n.tagName !== "svg") return [];
  const a = [];
  for (const r of ["width", "height"]) {
    const s = n.getAttribute(r);
    s !== null && a.push([r, /^[\d.]+$/.test(s) ? `${s}px` : s]);
  }
  return a;
}
const Cv = (n, a) => n.important - a.important || n.origin - a.origin || n.layer - a.layer || n.specificity[0] - a.specificity[0] || n.specificity[1] - a.specificity[1] || n.specificity[2] - a.specificity[2] || n.order - a.order;
class Mv {
  constructor(a, { theme: r, viewport: s }) {
    this.sheet = a, this.theme = r, this.viewport = s, this.parsed = /* @__PURE__ */ new Map(), this.computed = /* @__PURE__ */ new WeakMap(), this.rootComputed = /* @__PURE__ */ new Map(), this.media = /* @__PURE__ */ new Map(), this.ownMatches = /* @__PURE__ */ new Map(), this.pass = null, this.matched = /* @__PURE__ */ new Map(), this.signatures = /* @__PURE__ */ new Map(), this.nextSignature = 0;
  }
  mediaHolds(a) {
    if (!a.media) return !0;
    for (const r of a.media) {
      let s = this.media.get(r);
      if (s === void 0 && this.media.set(r, s = gv(r, this.viewport)), !s) return !1;
    }
    return !0;
  }
  themeHex(a) {
    return this.theme?.[a] ?? null;
  }
  /** Rules matching `element`; `assume` is the set of interaction states assumed on the element itself
   * (`"*"`: any, for finding variant rules). Ancestors use their real state. */
  matching(a, r, s = null, i = null) {
    if (!this.pass) return this.match(a, r, s, i);
    const c = `${this.signature(a)}|${s ?? ""}|${r === "*" ? "*" : [...r].sort().join(",")}`;
    let d = this.matched.get(c);
    d || (this.matched.size > 2e4 && (this.matched.clear(), this.signatures.clear()), this.matched.set(c, d = this.match(a, r, s, i, !1)));
    const u = this.match(a, r, s, i, !0);
    return u.length ? [...d, ...u] : d;
  }
  /** A number for what a selector can read of `element` and its ancestors (tag, classes, id, the attributes some
   * selector reads, state, position among its siblings, being the root): equal numbers match the same rules. Worked
   * out once per element per describe pass. */
  signature(a) {
    if (!a) return -1;
    const r = a.signatureIn;
    if (r && r.pass === this.pass) return r.id;
    const s = a.parentElement, i = this.sheet.depends(a), c = (g) => {
      let k = g.parentElement.kidsIn;
      return (!k || k.pass !== this.pass) && (g.parentElement.kidsIn = k = { pass: this.pass, list: g.parentElement.children }), `${k.list.indexOf(g)}/${k.list.length}.`;
    };
    let d = i.pos && s ? c(a) : "";
    if (i.ancPos) for (let g = s; g?.parentElement; g = g.parentElement) d += c(g);
    let u = "";
    for (const g in a.props ?? {}) {
      const k = Tv[g] ?? g;
      if (!this.sheet.selectorAttrs.has(k)) continue;
      const N = a.getAttribute(k);
      N !== null && (u += `${k}=${N}`);
    }
    a.tagName === "details" && !("open" in (a.props ?? {})) && this.sheet.selectorAttrs.has("open") && a.getAttribute("open") !== null && (u += "open=");
    const p = a.state, b = a.props ?? {}, v = `${this.signature(s)}\0${a.tagName} ${a.className}#${a.getAttribute?.("id") ?? ""}[${u}]${+!!p?.hover}${+!!p?.focus}${+!!p?.active}${+!!p?.pointerFocus}${+!!b.disabled}${+!!b.checked}${+!!a.isDocumentRoot}@${d}`;
    let h = this.signatures.get(v);
    return h === void 0 && this.signatures.set(v, h = this.nextSignature++), a.signatureIn = { pass: this.pass, id: h }, h;
  }
  /** Everything of `element` its own style is computed from, its parent's style aside (`signature`, presentational
   * attributes, inline style, `hidden`): elements with equal keys under one parent style compute alike. */
  partKey(a) {
    const r = um(a), s = cm(a.inlineStyle ?? a.props?.style);
    return `${this.signature(a)}|${r.length ? JSON.stringify(r) : ""}|${s.length ? JSON.stringify(s) : ""}|${+!!a.hidden}`;
  }
  /** `matching` without the memo; with `live` true only the rules that read descendants or focus, false the others. */
  match(a, r, s = null, i = null, c = null) {
    const u = { state: (T, j, U) => {
      if (j === "disabled") return !!T.props?.disabled && ["button", "input", "select", "textarea", "fieldset"].includes(T.tagName);
      if (j === "enabled") return !T.props?.disabled && ["button", "input", "select", "textarea"].includes(T.tagName);
      if (j === "checked") return !!T.props?.checked;
      if (r === "*") return !0;
      if (j === "focus-within") {
        const E = T.ownerDocument?.activeElement;
        return !!E && E !== T.ownerDocument.body && typeof T.contains == "function" && T.contains(E);
      }
      return U ? r.has(j) : j === "focus-visible" ? !!T.state?.focus && !T.state?.pointerFocus : !!T.state?.[j];
    }, pseudo: s }, p = c === null ? this.sheet.candidates(a, s) : this.sheet.candidates(a, s, c), b = `${a.tagName} ${a.className}|${s ?? ""}|${c ?? ""}|${r === "*" ? "*" : [...r].sort().join(",")}`;
    let v = this.ownMatches.get(b);
    v || (v = new Set(p.filter((T) => T.own && this.mediaHolds(T) && hc(a, T.steps, u))), this.ownMatches.set(b, v));
    let h = null;
    const g = (T) => T.above.length ? (h ??= Rp(a), T.above.every((j) => h.has(j))) : !0, k = i && r !== "*" ? i[s ?? ""] ??= /* @__PURE__ */ new Map() : null, N = (T) => this.mediaHolds(T) && g(T) && hc(a, T.steps, u);
    return p.filter((T) => {
      if (T.own) return v.has(T);
      if (!k || T.assumed) return N(T);
      let j = k.get(T);
      return j === void 0 && k.set(T, j = N(T)), j;
    });
  }
  /** `element`'s computed style, or with `pseudo` (`before`, `after`) that of its pseudo-element's box, whose parent
   * is the element (pass the element's own computed style as `parent`). */
  compute(a, r, s = /* @__PURE__ */ new Set(), i = null, c = null) {
    const d = this.matching(a, s, i, c), u = i ? [] : um(a), p = i ? [] : cm(a.inlineStyle ?? a.props?.style);
    let b = this.rootComputed;
    r && (b = this.computed.get(r.values), b || this.computed.set(r.values, b = /* @__PURE__ */ new Map()));
    const v = `${d.map((g) => g.order).join(",")}|${u.length ? JSON.stringify(u) : ""}|${p.length ? JSON.stringify(p) : ""}`;
    let h = b.get(v);
    return h || b.set(v, h = this.cascade(d, u, p, r)), { ...h, rules: d, element: a, shared: h };
  }
  /** The computed style from the matched `rules`, presentational `attrs`, `inline` declarations and the parent's. */
  cascade(a, r, s, i) {
    const c = [];
    for (const w of a)
      for (const [y, x, z] of w.decls) c.push({ prop: y, value: x, important: z ? 1 : 0, origin: w.origin === 0 ? 0 : 2, layer: w.layer, specificity: w.specificity, order: w.order, source: w.source });
    for (const [w, y] of r) c.push({ prop: w, value: y, important: 0, origin: 1, layer: 0, specificity: [0, 0, 0], order: 0, source: `attr:${w}` });
    for (const [w, y] of s) c.push({ prop: w, value: y, important: 0, origin: 3, layer: 0, specificity: [1, 0, 0], order: 0, source: "style" });
    c.sort(Cv);
    const d = this.sheet.properties, u = Object.create(i?.customs ?? null), p = /* @__PURE__ */ new Map(), b = /* @__PURE__ */ new Map();
    for (const w of c) w.prop.startsWith("--") && b.set(w.prop, w.value);
    if (!i && this.theme) for (const w of Mp) this.theme[w] && b.set(`--${w}`, `perchtoken(${w})`);
    const v = (w) => {
      if (p.has(w)) return p.get(w);
      const y = d[w];
      return y && !y.inherits ? y.initial ?? null : w in u ? u[w] : y?.initial ?? null;
    }, h = /* @__PURE__ */ new Set(), g = (w) => {
      if (!b.has(w)) return v(w);
      if (h.has(w)) return null;
      h.add(w);
      const y = _c(b.get(w), g);
      return h.delete(w), b.delete(w), p.set(w, y), (!d[w] || d[w].inherits) && (u[w] = y), y;
    };
    for (const w of [...b.keys()]) g(w);
    const k = /* @__PURE__ */ new Map();
    for (const w of c) {
      if (w.prop.startsWith("--")) continue;
      const y = _c(w.value, v);
      if (y === null) {
        for (const [x] of Sc(w.prop, "unset")) k.set(x, { value: "unset", source: w.source, origin: w.origin });
        continue;
      }
      for (const [x, z] of Sc(w.prop, y)) k.set(x, { value: z, source: w.source, origin: w.origin });
    }
    const N = {}, T = {}, j = /* @__PURE__ */ new Set(), U = /* @__PURE__ */ new Set(), E = i?.values, Q = { fontSize: E?.["font-size"] ?? xc, viewport: this.viewport }, Y = (w, y) => {
      if (/currentcolor/i.test(y)) return this.parseValue(w, y, Q, N, E);
      const x = `${w}\0${y}\0${Q.fontSize}`;
      let z = this.parsed.get(x);
      return z === void 0 && this.parsed.set(x, z = this.parseValue(w, y, Q, N, E)), z;
    }, L = k.size ? [...wc, ...[...k.keys()].filter((w) => !dv.has(w))] : wc;
    for (const w of L) {
      const y = k.get(w);
      let x = y?.value;
      const z = uv.has(w);
      if ((x === void 0 || x === "unset" || x === "revert" || x === "revert-layer") && (x = z ? "inherit" : "initial"), y && (T[w] = y.source, y.origin !== 0 && j.add(w)), x === "inherit" && E && w in E) {
        N[w] = E[w], U.add(w);
        continue;
      }
      (x === "inherit" || x === "initial") && (x = z ? Ap[w] : jp[w]), N[w] = Y(w, x), w === "font-size" && (Q.fontSize = N["font-size"]);
    }
    for (const w of dr) {
      const y = N[`border-${w}-style`];
      (y === "none" || y === "hidden") && (N[`border-${w}-width`] = { px: 0 });
    }
    N["outline-style"] === "none" && (N["outline-width"] = { px: 0 });
    const J = E?.display;
    return (J === "flex" || J === "inline-flex" || J === "grid" || J === "inline-grid") && N.position !== "absolute" && N.position !== "fixed" && (N.display = dm(N.display)), (N.position === "absolute" || N.position === "fixed") && (N.display = dm(N.display)), { values: N, sources: T, own: j, inherited: U, customs: u };
  }
  parseValue(a, r, s, i, c) {
    const d = String(r).trim();
    switch (a) {
      case "font-size": {
        const u = d.toLowerCase(), p = { "xx-small": 9, "x-small": 10, small: 13, medium: 16, large: 18, "x-large": 24, "xx-large": 32 };
        if (p[u]) return p[u];
        if (u === "smaller") return s.fontSize / 1.2;
        if (u === "larger") return s.fontSize * 1.2;
        const b = ma(u, { fontSize: s.fontSize, viewport: s.viewport });
        return !b || b.num ? s.fontSize : b.px + b.pct / 100 * s.fontSize;
      }
      case "font-weight": {
        const u = d.toLowerCase();
        if (u === "normal") return 400;
        if (u === "bold") return 700;
        if (u === "bolder") return (c?.["font-weight"] ?? 400) >= 600 ? 900 : 700;
        if (u === "lighter") return (c?.["font-weight"] ?? 400) >= 600 ? 400 : 100;
        const p = parseFloat(u);
        return Number.isFinite(p) ? p : 400;
      }
      case "line-height": {
        const u = d.toLowerCase();
        if (u === "normal") return { normal: !0 };
        const p = ma(u, { fontSize: s.fontSize, viewport: s.viewport });
        return p ? p.unitless ? { factor: p.num } : { px: p.px + p.pct / 100 * s.fontSize } : { normal: !0 };
      }
      case "font-family":
        return d;
      case "opacity":
      case "flex-grow":
      case "flex-shrink": {
        const u = d.endsWith("%") ? parseFloat(d) / 100 : parseFloat(d);
        return Number.isFinite(u) ? u : parseFloat(a === "flex-shrink" || a === "opacity" ? 1 : 0);
      }
      case "color": {
        const u = Ws(d, (p) => this.themeHex(p));
        return u === "currentcolor" || !u ? c?.color ?? { rgba: [0, 0, 0, 1], token: null } : u;
      }
      case "background-color":
      case "border-top-color":
      case "border-right-color":
      case "border-bottom-color":
      case "border-left-color":
      case "outline-color": {
        const u = Ws(d, (p) => this.themeHex(p));
        return u === "currentcolor" ? i.color : u ?? { rgba: [0, 0, 0, 0], token: null, unreadable: d };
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
        return kc(d, s);
      default:
        return d.toLowerCase().startsWith("var(") ? d : /^[a-z-]+$/i.test(d) ? d.toLowerCase() : d;
    }
  }
}
function dm(n) {
  return n === "inline" || n === "inline-block" || n === "contents" ? "block" : n === "inline-flex" ? "flex" : n === "inline-grid" ? "grid" : n;
}
const Fs = (n) => n && n.rgba ? { value: pv(n.rgba), token: n.token ?? null } : null, jv = { 9.28: 11, 9.92: 12, 10.4: 12, 10.88: 13, 11: 13, 11.2: 13, 11.52: 13, 12: 15, 12.5: 15, 13: 16, 14: 17, 16: 19 };
function Av(n, a) {
  const r = a?.(n);
  if (Number.isFinite(r)) return r;
  const s = Math.round(n * 100) / 100;
  return jv[s] ?? Math.round(n * 1.2);
}
function mr(n, a) {
  const r = n["line-height"], s = n["font-size"];
  return r.normal ? Av(s, a) : r.factor !== void 0 ? r.factor * s : r.px;
}
const Ov = (n) => be(n, ",").map((a) => a.trim().replace(/^["']|["']$/g, "")).join(", ");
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
const Rv = "perch-native-description/1", Ve = Symbol("display"), Is = {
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
}, Dv = ["w", "h", "min_w", "min_h", "max_w", "max_h", "top", "right", "bottom", "left", "pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "gap_x", "gap_y", "border_t", "border_r", "border_b", "border_l", "rounded_tl", "rounded_tr", "rounded_br", "rounded_bl"];
for (const n of Dv) Is[n] = /^(w|h|min_|max_|top|right|bottom|left)/.test(n) ? "auto" : 0;
Is.rounded = 0;
const Bv = /* @__PURE__ */ new Set([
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
]), Hv = /(-apple-system|blinkmacsystemfont|system-ui|segoe ui|sans-serif|times)/i, Uv = /(ui-monospace|sfmono|sf mono|menlo|monospace)/i, qv = /^\s*["']?(ui-monospace|sfmono-regular|sf mono)["']?\s*(,|$)/i, Lv = (n) => qv.test(n ?? "") ? ".AppleSystemUIFontMonospaced" : Uv.test(n) ? "Menlo" : /^\s*system-ui\s*$/i.test(n ?? "") ? ".AppleSystemUIFont" : Hv.test(n) ? ".SystemUIFont" : Ov(n).split(",")[0].trim(), Bp = {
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
}, fm = Object.keys(Bp), mm = Object.fromEntries(Object.entries(Bp).flatMap(([n, a], r) => a.map((s) => [s, 1 << r]))), pm = { pointerdown: "mouse_down", mousedown: "mouse_down", click: "click", keydown: "key_down", pointerup: "mouse_up", mouseup: "mouse_up" }, Sr = (n) => {
  const a = n.props["data-testid"];
  if (a) return `${n.tagName}[data-testid="${a}"]`;
  if (n.props.id) return `${n.tagName}#${n.props.id}`;
  const r = n.classList.find((i) => !i.includes(":") && !i.includes("[")) ?? n.classList[0];
  if (r) return `${n.tagName}.${r}`;
  const s = n.parentElement;
  return s && s.tagName !== "body" ? `${Sr(s)} > ${n.tagName}` : n.tagName;
};
class Gv {
  constructor() {
    this.map = /* @__PURE__ */ new Map();
  }
  add(a, r, s, i, c, d = "") {
    const u = `${a}|${r}|${s}|${i}`, p = this.map.get(u);
    if (p) {
      !p.elements.includes(c) && p.elements.length < 4 && p.elements.push(c), p.count++;
      return;
    }
    this.map.set(u, { kind: a, property: r, value: String(s), class: i ?? null, elements: [c], count: 1, ...d ? { note: d } : {} });
  }
  list() {
    return [...this.map.values()].sort((a, r) => a.kind < r.kind ? -1 : a.kind > r.kind ? 1 : a.property < r.property ? -1 : a.property > r.property ? 1 : 0);
  }
}
const Ln = (n) => {
  if (n != null) {
    if (typeof n == "string") return n === "auto" || n === "none" || n === "normal" ? "auto" : void 0;
    if ("px" in n) return Math.round(Math.min(Math.max(n.px, -9999), 9999) * 100) / 100;
    if ("pct" in n) return `${Math.round(n.pct * 1e3) / 1e3}%`;
  }
}, ac = /^(text|search|url|email|tel|password|number)$/, Yv = 162.13 / 12.8;
function Kv(n, a) {
  const r = typeof n == "object" && /^min\((.*)\)$/.exec(String(n?.expr ?? "").trim());
  if (!r) return;
  const s = be(r[1], ",").map((i) => ma(i.trim(), { fontSize: a })).filter((i) => i && !i.pct && !i.num).map((i) => i.px);
  return s.length ? Math.min(...s) : void 0;
}
function Vv(n, a) {
  if (typeof n != "object" || !n?.expr) return !1;
  const r = ma(n.expr, { fontSize: a["font-size"] }), s = (a["margin-left"]?.px ?? NaN) + (a["margin-right"]?.px ?? NaN);
  return !!r && !r.num && r.pct === 100 && Math.abs(r.px + s) < 0.01;
}
function Hp(n) {
  const a = n.transform;
  if (a && a !== "none") {
    const s = /^\s*translate(X|Y)?\(([^]*)\)\s*$/.exec(a), i = s && be(s[2], ",").map((c) => c.trim());
    return !i || i.length > (s[1] ? 1 : 2) ? null : s[1] === "X" ? [i[0], "0"] : s[1] === "Y" ? ["0", i[0]] : [i[0], i[1] ?? "0"];
  }
  const r = n.translate;
  if (r && r !== "none") {
    const s = be(String(r).trim(), " ").filter(Boolean);
    return s.length > 3 || s[2] !== void 0 && ma(s[2], {})?.px ? null : [s[0], s[1] ?? "0"];
  }
  return [];
}
function hm(n, a, r, s = !1) {
  const i = n.values, c = Hp(i);
  if (c?.length === 0) return;
  const d = i.transform && i.transform !== "none" ? "transform" : "translate", u = { fontSize: i["font-size"] }, p = (h, g) => {
    const k = ma(h, u);
    if (!(!k || k.unitless && k.num))
      return k.pct ? typeof g == "number" ? k.px + k.pct / 100 * g : void 0 : k.px;
  }, b = c ? p(c[0], a.w) : void 0, v = c ? p(c[1], a.h) : void 0;
  if (b === void 0 || v === void 0) {
    const h = !s && c ? c.map((g) => ma(g, u)) : null;
    if (h?.every((g) => g && !(g.unitless && g.num))) {
      a[Up] = h.map((g) => [g.px, g.pct ?? 0]);
      return;
    }
    r("unsupported", d, i[d], n.sources[d]);
    return;
  }
  if (s) {
    b && (a.left = b), v && (a.top = v);
    return;
  }
  b && (a.ml = (a.ml ?? 0) + b), v && (a.mt = (a.mt ?? 0) + v);
}
const Up = Symbol("perch.shift");
function Qv(n, a, r) {
  const s = n.ownerDocument, i = s?.measure?.(n) ?? null;
  if (i) {
    const [[d, u], [p, b]] = r, v = d + u / 100 * i.width, h = p + b / 100 * i.height;
    v && (a.ml = (typeof a.ml == "number" ? a.ml : 0) + v), h && (a.mt = (typeof a.mt == "number" ? a.mt : 0) + h);
  }
  const c = i ? `${i.width}x${i.height}` : "";
  c === n.shiftSeen ? n.shiftTries = 0 : (n.shiftTries ?? 0) < kp && s?.retries && (n.shiftSeen = c, n.shiftTries = (n.shiftTries ?? 0) + 1, s.retries.push(() => s.afterCommit?.()));
}
function Ps(n, a, r = null) {
  const s = n.values, i = {}, c = (Y) => n.sources[Y], d = (Y) => n.sources[Y] !== void 0, u = s.display;
  u === "none" ? i.display = "hidden" : u === "flex" || u === "inline-flex" ? i.display = "flex" : (u === "grid" || u === "inline-grid") && (i.display = "flex", i.flex_direction = "col", a("approximated", "display", u, c("display"), "one-column flex column"), s["grid-template-columns"] && s["grid-template-columns"] !== "none" && a("unsupported", "grid-template-columns", s["grid-template-columns"], c("grid-template-columns"))), n.element.hidden && (i.display = "hidden");
  const p = i.display === "flex";
  if (p && i.flex_direction !== "col") {
    const Y = { row: "row", column: "col", "row-reverse": "row_reverse", "column-reverse": "col_reverse" }[s["flex-direction"]] ?? "row";
    i.flex_direction = Y;
  }
  if (p) {
    (s["flex-wrap"] === "wrap" || s["flex-wrap"] === "wrap-reverse") && (i.flex_wrap = "wrap");
    const Y = u === "grid" || u === "inline-grid", L = { "flex-start": "start", start: "start", "self-start": "start", "flex-end": "end", end: "end", "self-end": "end", center: "center", baseline: "baseline", "first baseline": "baseline" }[s["align-items"]];
    L && (i.items = L);
    let J = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", "space-between": "between", "space-around": "around", "space-evenly": "evenly" }[s["justify-content"]];
    if (Y) {
      const x = { center: "center", end: "end", "flex-end": "end", start: "start", "flex-start": "start" }[s["justify-items"]];
      x && (i.items = x), s["align-items"] === "center" && (J = "center");
    }
    J && (i.justify = J);
    const w = Ln(s["row-gap"]), y = Ln(s["column-gap"]);
    typeof w == "number" && w && (i.gap_y = w), typeof y == "number" && y && !Y && (i.gap_x = y);
  }
  s["flex-grow"] && (i.flex_grow = s["flex-grow"]), s["flex-shrink"] !== 1 && (i.flex_shrink = s["flex-shrink"]);
  const b = Ln(s["flex-basis"]);
  b !== void 0 && b !== "auto" && (i.flex_basis = b);
  const v = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", baseline: "baseline", stretch: "stretch" }[s["align-self"]];
  v && (i.self = v);
  for (const [Y, L] of [["w", "width"], ["h", "height"], ["min_w", "min-width"], ["min_h", "min-height"], ["max_w", "max-width"], ["max_h", "max-height"]]) {
    const J = s[L], w = Ln(J);
    if (w === void 0 && L === "width" && Vv(J, s)) {
      i.self = "stretch", a("approximated", L, J.expr, c(L), "stretched across its parent, inside its margins");
      continue;
    }
    const y = w === void 0 && /^max-/.test(L) ? Kv(J, s["font-size"]) : void 0;
    if (y !== void 0) {
      i[Y] = y, a("approximated", L, J.expr, c(L), "the fixed bound of min()");
      continue;
    }
    if (w === void 0) {
      typeof J == "object" && J.expr ? a("unsupported", L, J.expr, c(L), "no calc() in the engine") : typeof J == "string" && !["auto", "none"].includes(J) && a("unsupported", L, J, c(L));
      continue;
    }
    w !== "auto" && (i[Y] = w);
  }
  typeof i.h == "number" && typeof i.max_h == "number" && i.h > i.max_h && (i.h = i.max_h);
  const h = ["top", "right", "bottom", "left"];
  for (const Y of h) {
    const L = Y[0];
    for (const [J, w] of [["p", "padding"], ["m", "margin"]]) {
      const y = s[`${w}-${Y}`], x = Ln(y);
      if (x === void 0) {
        y?.expr && a("unsupported", `${w}-${Y}`, y.expr, c(`${w}-${Y}`), "no calc() in the engine");
        continue;
      }
      x !== 0 && (i[`${J}${L}`] = x);
    }
  }
  const g = s.position;
  if (g === "absolute" || g === "fixed") {
    i.position = "absolute", g === "fixed" && a("approximated", "position", "fixed", c("position"), "absolute in the overlay layer");
    for (const Y of h) {
      const L = Ln(s[Y]);
      L !== void 0 && L !== "auto" && (i[Y] = L);
    }
    if (g === "fixed" && r && i.w === void 0 && i.right === void 0 && typeof i.left == "number") {
      const Y = r.width - i.left - (typeof i.ml == "number" ? i.ml : 0) - (typeof i.mr == "number" ? i.mr : 0);
      i.max_w = typeof i.max_w == "number" ? Math.min(i.max_w, Y) : Y;
    }
    hm(n, i, a);
  } else g === "sticky" ? a("unsupported", "position", "sticky", c("position")) : Hp(s)?.length !== 0 && (i.position = "relative", hm(n, i, a, !0));
  s["z-index"] !== "auto" && d("z-index") && a("unsupported", "z-index", s["z-index"], c("z-index"), "paint order is tree order");
  for (const [Y, L] of [["overflow_x", "overflow-x"], ["overflow_y", "overflow-y"]]) {
    const J = s[L];
    J === "hidden" || J === "clip" ? i[Y] = "hidden" : (J === "auto" || J === "scroll") && (i[Y] = "scroll");
  }
  const k = (Y) => Y === "hidden" || Y === "auto" || Y === "scroll";
  k(s["overflow-x"]) && !i.overflow_y && (i.overflow_y = "hidden"), k(s["overflow-y"]) && !i.overflow_x && (i.overflow_x = "hidden"), (s.visibility === "hidden" || s.visibility === "collapse") && (i.visibility = "invisible");
  const N = s["background-color"];
  N?.unreadable ? a("unsupported", "background-color", N.unreadable, c("background-color")) : N?.rgba && N.rgba[3] > 0 && (i.bg = Fs(N)), s["background-image"] && s["background-image"] !== "none" && a("unsupported", "background-image", s["background-image"], c("background-image"));
  const T = h.map((Y) => Ln(s[`border-${Y}-width`]) || 0), j = [];
  h.forEach((Y, L) => {
    if (!T[L]) return;
    i[`border_${Y[0]}`] = T[L];
    const J = s[`border-${Y}-style`];
    J !== "solid" && a("approximated", `border-${Y}-style`, J, c(`border-${Y}-style`), "drawn solid");
    const w = Fs(s[`border-${Y}-color`]);
    w && j.push(w);
  }), j.length && (i.border_color = j[0], j.some((Y) => Y.value !== j[0].value) && a("approximated", "border-color", j.map((Y) => Y.value).join(" "), c("border-top-color"), "one border colour"));
  const U = (Y) => {
    const L = Ln(s[`border-${Y}-radius`]) || 0;
    if (typeof L != "string") return L;
    const J = parseFloat(L) / 100, w = [i.w, i.h].filter((y) => typeof y == "number");
    return L === "auto" || !(J > 0) ? 0 : w.length ? Math.round(Math.min(J, 0.5) * Math.min(...w) * 100) / 100 : 9999;
  }, E = ["top-left", "top-right", "bottom-right", "bottom-left"].map(U);
  E.every((Y) => Y === E[0]) ? E[0] && (i.rounded = E[0]) : ["tl", "tr", "br", "bl"].forEach((Y, L) => {
    E[L] && (i[`rounded_${Y}`] = E[L]);
  }), s.opacity !== 1 && (i.opacity = Math.round(s.opacity * 1e3) / 1e3);
  const Q = s["box-shadow"];
  if (Q && Q !== "none" && be(Q, ",").some((Y) => !/^0(px)?\s+0(px)?\s+(0(px)?\s+)?(0(px)?\s+)?(#0000|transparent|rgba?\(0,\s*0,\s*0,\s*0\))/.test(Y.trim())) && (i.shadow = "lg", a("approximated", "box-shadow", Q, c("box-shadow"), "the engine's large shadow preset")), s.cursor && s.cursor !== "auto" && !n.inherited.has("cursor")) {
    const Y = { pointer: "pointer", default: "default", text: "text", move: "move", "not-allowed": "not_allowed", grab: "move", grabbing: "move" }[s.cursor];
    Y ? i.cursor = Y : a("unsupported", "cursor", s.cursor, c("cursor"));
  }
  return s["text-overflow"] === "ellipsis" && (i.text_ellipsis = !0), s["text-decoration-line"] === "underline" ? i.underline = !0 : s["text-decoration-line"] && s["text-decoration-line"] !== "none" && a("unsupported", "text-decoration-line", s["text-decoration-line"], c("text-decoration-line")), i;
}
const Xv = { "tabular-nums": "tnum", "proportional-nums": "pnum", "lining-nums": "lnum", "oldstyle-nums": "onum", "slashed-zero": "zero", "diagonal-fractions": "frac", "stacked-fractions": "afrc", ordinal: "ordn" };
function qp(n) {
  if (!n || n === "normal") return "";
  const a = String(n).trim().split(/\s+/).map((r) => Xv[r]);
  return a.every(Boolean) ? a.join(",") : null;
}
function ti(n, a) {
  const r = n.values, s = r["line-height"];
  return {
    text_color: Fs(r.color),
    text_size: Math.round(r["font-size"] * 1e3) / 1e3,
    font_features: qp(r["font-variant-numeric"]) ?? "",
    font_weight: r["font-weight"],
    line_height: s.factor !== void 0 ? { factor: s.factor } : { px: Math.round(mr(r, a) * 1e3) / 1e3 },
    font_family: Lv(r["font-family"]),
    italic: r["font-style"] === "italic" || r["font-style"] === "oblique",
    whitespace: r["white-space"] === "nowrap" || r["white-space"] === "pre" ? "nowrap" : "normal",
    text_align: { center: "center", right: "right", end: "right" }[r["text-align"]] ?? "left"
  };
}
const gm = (n, a) => n.factor !== void 0 ? n.factor * a : n.px, $c = (n, a) => JSON.stringify(n) === JSON.stringify(a);
function ei(n, a, r) {
  const s = {}, i = (u, p) => p.some((b) => !n.inherited.has(b));
  for (const [u, p] of [["text_color", ["color"]], ["text_size", ["font-size"]], ["font_weight", ["font-weight"]], ["font_family", ["font-family"]], ["italic", ["font-style"]], ["whitespace", ["white-space"]], ["text_align", ["text-align"]], ["font_features", ["font-variant-numeric"]]])
    (i(u, p) || !$c(a[u], r[u])) && (s[u] = a[u]);
  const c = gm(a.line_height, a.text_size), d = r.line_height ? gm(r.line_height, a.text_size) : NaN;
  return (i("line_height", ["line-height"]) || !(Math.abs(c - d) <= 1e-3)) && (s.line_height = a.line_height), s;
}
const Zv = (n, a) => ({ ...n, ...a });
function ni(n, a) {
  const r = {};
  for (const [s, i] of Object.entries(n))
    i && typeof i == "object" && "value" in i ? (r[s] = i.value, i.token && (a[s] = i.token)) : s === "line_height" ? r[s] = i.factor !== void 0 ? Math.round(i.factor * 1e3) / 1e3 : `${i.px}px` : s === "italic" ? i && (r.italic = !0) : r[s] = i;
  return r.italic === !1 && delete r.italic, r;
}
function Lp(n, a) {
  const r = {};
  for (const s of /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)])) {
    const i = n[s], c = a[s];
    $c(i, c) || (r[s] = c === void 0 ? s in Is ? Is[s] : null : c);
  }
  return r;
}
function bm(n, a) {
  const r = n.values;
  for (const [s, i] of Object.entries(n.sources)) {
    if (s.startsWith("--") || Bv.has(s) || i.startsWith("ua:")) continue;
    const c = r[s];
    switch (s) {
      case "letter-spacing":
        c !== "normal" && c?.px !== 0 && a("approximated", s, c?.px !== void 0 ? `${Math.round(c.px * 1e3) / 1e3}px` : c, i, c?.px < 0 ? "the run's box is as wide as with the spacing (the glyphs reach past it; where the element clips, the run is drawn smaller to fit)" : "the run is as wide as with the spacing (room after it), the letters are not spread");
        break;
      case "font-variant-numeric":
        c !== "normal" && qp(c) === null && a("unsupported", s, c, i);
        break;
      case "text-transform":
        c !== "none" && a("approximated", s, c, i, "applied to the text in JS");
        break;
      case "transition-property":
      case "transition-duration": {
        const d = r["transition-duration"];
        s === "transition-property" && d && be(d, ",").some((u) => parseFloat(u) > 0) && r["transition-property"] !== "none" && a("unsupported", "transition", `${r["transition-property"]} ${d}`, i, "changes are instant (the engine animates only opacity and size)");
        break;
      }
      case "-webkit-line-clamp":
        c !== "none" && a("unsupported", s, c, i, "no line clamp in the engine");
        break;
      case "-webkit-box-orient":
      case "overflow-wrap":
        s === "overflow-wrap" && c !== "normal" && a("approximated", s, c, i, "lines broken by the translator where the box's width is known (`break_anywhere`)");
        break;
      case "outline-style":
      case "outline-width":
      case "outline-color":
        r["outline-style"] !== "none" && s === "outline-style" && a("unsupported", "outline", `${Ln(r["outline-width"])}px ${r["outline-style"]} ${Fs(r["outline-color"])?.value ?? ""}`.trim(), i, "no outline in the engine (no focus ring)");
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
        c && c !== "none" && c !== "auto" && c !== "normal" && c !== "initial" && a("unsupported", s, c, i);
        break;
    }
  }
}
function Jv(n, a, r, s) {
  const i = s.cascade.sheet.depends(n), c = n.ownerDocument?.activeElement, d = !!c && c !== n.ownerDocument.body;
  if (i.has || i.focusWithin && d || !s.cascade.pass) {
    const g = ym(n, a, r, s), k = vm(n);
    return g.meta = k.meta, k.events.length && (g.extra.events = k.events), g;
  }
  const u = s.cascade.parts ??= /* @__PURE__ */ new Map(), p = `${s.cascade.partKey(n)}|${a ? pr(a.values) : ""}|${r ? pr(r) : ""}`;
  let b = u.get(p);
  b || (u.size > 2e4 && u.clear(), b = ym(n, a, r, s), b.computed = { ...b.computed, element: { hidden: !!n.hidden } }, u.set(p, b));
  const v = { ...b.extra };
  v.group && (v.group = ai(n)), v.group_hover && (v.group_hover = v.group_hover.map((g, k) => {
    let N = n;
    for (let T = 0; T < b.groupsUp[k]; T++) N = N.parentNode;
    return { ...g, group: ai(N) };
  }));
  const h = vm(n);
  return h.events.length && (v.events = h.events), {
    ...b,
    extra: v,
    meta: h.meta,
    reports: b.reports.length ? b.reports.map(([g, k, N, T, , j]) => [g, k, N, T, Sr(n), j]) : b.reports
  };
}
function vm(n) {
  const a = n.props, r = {};
  let s = 0;
  for (const c in a) {
    const d = a[c];
    if (typeof d == "function") {
      s |= mm[c] ?? 0;
      continue;
    }
    if (Kp.has(c) || d === void 0 || d === null || typeof d == "object") continue;
    const u = c.startsWith("aria-") || c.startsWith("data-");
    if (d === !1 && !u) continue;
    const p = c === "htmlFor" ? "for" : c === "tabIndex" ? "tabindex" : c;
    r[p] = typeof d == "boolean" ? u ? String(d) : "" : String(d);
  }
  const i = [];
  if (s) for (let c = 0; c < fm.length; c++) s & 1 << c && i.push(fm[c]);
  return !(s & mm.onClick) && (yc(n) || n.tagName === "summary" && n.parentElement?.tagName === "details" || n.tagName === "a" && typeof a.href == "string" && /^https?:\/\/\S+$/.test(a.href)) && i.push("click"), { meta: { tag: n.tagName, get classes() {
    return n.classList;
  }, attrs: r }, events: i };
}
function ym(n, a, r, s) {
  const i = Sr(n), c = {}, d = s.cascade.compute(n, a, /* @__PURE__ */ new Set(), null, c), u = s.cascade.matching(n, "*").filter((E) => E.states.subject.size), p = [];
  for (const [E, Q] of $v)
    u.some((Y) => Q.some((L) => Y.states.subject.has(L))) && p.push([E, s.cascade.compute(n, a, new Set(Q), null, c)]);
  const b = `${pr(d.shared)}|${pr(r)}|${+!!d.element.hidden}|${p.map(([E, Q]) => `${E}${pr(Q.shared)}`).join(",")}`;
  let v = (s.cascade.styled ??= /* @__PURE__ */ new Map()).get(b);
  v || s.cascade.styled.set(b, v = Fv(d, p, r, s));
  const { style: h, tokens: g, shift: k, childText: N } = v, T = v.reports.map(([E, Q, Y, L, J]) => [E, Q, Y, L, i, J]), j = { ...v.extra }, U = [];
  if (s.cascade.sheet.tracks(n, "hover") && (j.group = ai(n), j.track_hover = !0), s.cascade.sheet.readsAncestor(n, "hover"))
    for (let E = n.parentNode, Q = 1; E?.state; E = E.parentNode, Q++) {
      if (!s.cascade.sheet.tracks(E, "hover")) continue;
      const Y = E.state.hover;
      E.state.hover = !0;
      let L;
      const J = s.cascade.pass;
      s.cascade.pass = null;
      try {
        L = s.cascade.compute(n, a);
      } finally {
        E.state.hover = Y, s.cascade.pass = J;
      }
      const w = {}, y = ni({ ...Ps(L, () => {
      }), ...ei(L, ti(L, s.measure), r) }, w), x = Lp(h, y);
      if (!Object.keys(x).length) continue;
      const z = Object.fromEntries(Object.entries(w).filter(([S]) => S in x));
      (j.group_hover ??= []).push({ group: ai(E), style: x, ...Object.keys(z).length ? { tokens: z } : {} }), U.push(Q);
    }
  if (/tabular/.test(String(d.values["font-variant-numeric"] ?? "")) && (j.tabular = !0), /^(anywhere|break-word)$/.test(String(d.values["overflow-wrap"] ?? "")) && (j.break_anywhere = !0), v.scrolls) {
    const E = Number.parseFloat(d.customs?.["--scrollbar-size"] ?? "");
    E > 0 && (j.scrollbar = E);
  }
  return d.values["pointer-events"] !== "none" && a?.values["pointer-events"] === "none" && (j.blocks_pointer = !0), d.values["pointer-events"] === "none" && (j.pointer_none = !0), { computed: d, style: h, tokens: g, extra: j, reports: T, childText: N, shift: k, groupsUp: U };
}
const $v = [["hover", ["hover"]], ["focus", ["focus", "focus-visible"]], ["active", ["active", "hover"]]], xm = /* @__PURE__ */ new WeakMap();
let Wv = 0;
function pr(n) {
  let a = xm.get(n);
  return a === void 0 && xm.set(n, a = ++Wv), a;
}
function Fv(n, a, r, s) {
  const i = [], c = (k, N, T, j, U) => i.push([k, N, T, j ?? "(user agent)", U]), d = {}, u = Ps(n, c, s.viewport);
  bm(n, c);
  const p = ti(n, s.measure), b = ei(n, p, r), v = ni({ ...u, ...b }, d), h = {}, g = {};
  for (const [k, N] of a) {
    const T = {}, j = ni({ ...Ps(N, () => {
    }), ...ei(N, ti(N, s.measure), r) }, T);
    k === "focus" && bm(N, c), g[k] = j;
    const U = Lp(k === "active" && g.hover ? g.hover : v, j);
    if (Object.keys(U).length) {
      h[k] = U;
      const E = Object.fromEntries(Object.entries(T).filter(([Q]) => Q in U));
      Object.keys(E).length && (h[`${k}_tokens`] = E);
    }
  }
  return { style: v, tokens: d, shift: u[Up], childText: Zv(r, b), extra: h, scrolls: u.overflow_y === "scroll", reports: i };
}
function Iv(n, a, r, s) {
  const i = { before: null, after: null };
  for (const c of ["before", "after"]) {
    if (!s.cascade.matching(n, /* @__PURE__ */ new Set(), c).length) continue;
    const d = s.cascade.compute(n, a, /* @__PURE__ */ new Set(), c), u = String(d.values.content ?? "none").trim();
    if (u === "none" || u === "normal") continue;
    const p = /^(["'])(.*)\1$/.exec(u)?.[2] ?? "", b = (N, T, j, U, E) => s.add(N, T, j, U ?? "(user agent)", `${Sr(n)}::${c}`, E), v = {}, h = Ps(d, b, s.viewport), k = { kind: "div", style: ni({ ...h, ...ei(d, ti(d, s.measure), r) }, v), tokens: v, children: p ? [{ kind: "text", text: p }] : [] };
    Object.defineProperty(k, Ve, { value: d.values.display }), i[c] = k;
  }
  return i;
}
function Pv(n, a, r) {
  if (!r.cascade.matching(n, /* @__PURE__ */ new Set(), "before").length) return null;
  const s = r.cascade.compute(n, a, /* @__PURE__ */ new Set(), "before").values;
  if (["none", "normal", void 0].includes(String(s.content).trim())) return null;
  const i = (j) => s[j]?.px ?? 0, c = /^rotate\((-?[\d.]+)deg\)$/.exec(String(s.transform ?? "").trim()), d = i("width"), u = i("border-right-width");
  if (!c || !d || !u || u !== i("border-bottom-width") || i("border-top-width") || i("border-left-width")) return null;
  const p = d / 2, b = p - u / 2, v = Number(c[1]) * Math.PI / 180, h = [[b, -b], [b, b], [-b, b]].map(([j, U]) => [j * Math.cos(v) - U * Math.sin(v), j * Math.sin(v) + U * Math.cos(v)]), g = p * Math.SQRT2 + u, k = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-g} ${-g} ${2 * g} ${2 * g}" fill="none" stroke="currentColor" stroke-width="${u}" stroke-linejoin="miter"><polyline points="${h.map(([j, U]) => `${+j.toFixed(3)},${+U.toFixed(3)}`).join(" ")}"/></svg>`, N = g - p, T = { kind: "svg", markup: k, tokens: {}, meta: { tag: "::before", classes: [], attrs: {} }, style: { w: 2 * g, h: 2 * g, ml: -N, mr: -N, flex_shrink: 0 } };
  return Object.defineProperty(T, Ve, { value: "block" }), T;
}
const ai = (n) => `~g${n.id}`, t1 = ["pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "border_t", "border_r", "border_b", "border_l", "bg"];
function e1(n) {
  return n.kind === "div" && n[Ve] === "inline" && !n.events?.length && !n.meta?.attrs?.["data-testid"] && !t1.some((a) => n.style?.[a]) && n.children?.every((a) => a.kind === "text");
}
function js(n, a) {
  const r = n[a], s = { ...r, style: { ...r.style } };
  return Object.defineProperty(s, Ve, { value: r[Ve] }), n[a] = s, s;
}
function n1(n) {
  const a = [];
  for (let r = n.parentElement; r?.parentElement; r = r.parentElement) {
    const s = r.parentElement.children;
    a.push(`${+(s[0] === r)}${+(s[s.length - 1] === r)}`);
  }
  return a.join("");
}
function Gp(n, a, r, s, i = 0, c = !0, d = !0, u = 0) {
  const p = s.cascade.sheet.depends(n), b = p.pos ? `${+c}${+d}${p.nth ? `:${u}` : ""}` : "", v = p.ancPos ? n1(n) : "";
  let h = s.cache.get(n);
  const g = h && h.version === n.version && h.parentValues === a?.values && h.inheritedText === r && h.pos === b && h.ancPos === v && (!p.anc || i <= h.at);
  if (g && h.node && h.stamp === n.stamp && !h.volatile && (!h.subAnc || i <= h.subAt)) {
    for (const j of h.log) s.add(...j);
    return h.node;
  }
  if (!g) {
    const j = Jv(n, a, r, s);
    h && $c(h.part.childText, j.childText) && (j.childText = h.part.childText), h = { version: n.version, parentValues: a?.values, inheritedText: r, pos: b, ancPos: v, at: s.now, part: j }, s.cache.set(n, h);
  }
  const k = s.log.length, N = { volatile: !!h.part.shift || p.ancPos, subAnc: p.anc }, T = a1(n, h, s, Math.max(i, n.attrStamp), N);
  return Object.assign(h, { node: T, stamp: n.stamp, subAt: s.now, log: s.log.slice(k), volatile: N.volatile, subAnc: N.subAnc }), T;
}
function a1(n, a, r, s, i) {
  const { computed: c, tokens: d, extra: u, reports: p, childText: b } = a.part;
  for (const S of p) r.add(...S);
  const v = (S, M, B, q, F) => r.add(S, M, B, q, Sr(n), F), h = { ...a.part.style };
  a.part.shift && Qv(n, h, a.part.shift);
  const g = { kind: "div", id: n.id, style: h, tokens: d, meta: a.part.meta, ...u };
  Object.defineProperty(g, Ve, { value: c.values.display }), n.measured && n.ownerDocument?.measureKey && (g.measure = n.ownerDocument.measureKey(n));
  const k = n.tagName;
  if (n.props["data-perch-engine"] != null)
    return g.kind = "engine", g.engine = String(n.props["data-perch-engine"]), g.key = String(n.props["data-perch-key"] ?? ""), g;
  if (k === "svg")
    return g.kind = n.props["data-perch-image"] ? "image" : "svg", g.markup = i1(n), g;
  if (k === "input" || k === "textarea" || k === "select") {
    g.kind = "input", g.input_type = k === "input" ? String(n.props.type ?? "text") : k;
    for (const B of ["placeholder", "checked", "disabled"]) n.props[B] !== void 0 && (g[B] = n.props[B]);
    if (/^(checkbox|radio)$/.test(g.input_type) && (g.checked = n.checked), k !== "select" && (g.value = n.value), h.cursor === void 0 && !n.props.disabled && (k === "textarea" || ac.test(g.input_type)) && (h.cursor = "text"), n.state.focus && (k === "textarea" || ac.test(g.input_type)) && !n.props.disabled && !n.props.readOnly && (g.caret = !0), k === "input" && ac.test(g.input_type) && (g.field_w = Yv * c.values["font-size"]), k === "textarea" && h.h === void 0) {
      const B = c.values, q = (A) => A && typeof A == "object" && "px" in A ? A.px : 0, F = (A) => B[`border-${A}-style`] === "none" ? 0 : q(B[`border-${A}-width`]), D = Number(n.props.rows) > 0 ? Math.floor(Number(n.props.rows)) : 2;
      h.h = D * mr(B, r.measure) + q(B["padding-top"]) + q(B["padding-bottom"]) + F("top") + F("bottom");
    }
    const { before: S, after: M } = Iv(n, c, b, r);
    return S || M ? g.children = [S, M].filter(Boolean) : g.checked && /^(checkbox|radio)$/.test(g.input_type) && (g.children = [{ kind: "div", style: { w: 12, text_size: 10, font_weight: 700, text_align: "center", line_height: "12px" }, tokens: {}, children: [{ kind: "text", text: "✓" }] }]), g;
  }
  if (k === "img") {
    g.kind = "image", g.src = n.props.src ?? null;
    const S = String(c.values["object-fit"] ?? "");
    /^(cover|contain|none|scale-down)$/.test(S) && (g.object_fit = S);
    for (const [M, B] of [["width", "w"], ["height", "h"]]) {
      const q = Number(n.props[M]);
      h[B] === void 0 && n.props[M] != null && Number.isFinite(q) && (h[B] = q);
    }
    return g;
  }
  const N = c.values["text-transform"], T = [];
  let j = !1, U = !1;
  const E = n.childNodes.reduce((S, M) => S + (M instanceof oe ? 1 : 0), 0);
  let Q = 0;
  const Y = k === "details" && !n.open ? n.children.find((S) => S.tagName === "summary") ?? null : void 0;
  for (const S of n.childNodes) {
    if (Y !== void 0 && S !== Y) continue;
    if (S instanceof ui) {
      if (S.hidden || S.data === "") continue;
      j = !0;
      const F = T[T.length - 1];
      if (F?.kind === "text")
        F.source = (F.source ?? F.text) + S.data, F.text = _m(F.source, N), F.text === F.source && delete F.source;
      else {
        const D = _m(S.data, N);
        T.push(D === S.data ? { kind: "text", text: D } : { kind: "text", text: D, source: S.data });
      }
      continue;
    }
    if (!(S instanceof oe)) continue;
    const M = Gp(S, c, b, r, s, Q === 0, Q === E - 1, Q);
    Q++;
    const B = r.cache.get(S);
    i.volatile ||= B.volatile, i.subAnc ||= B.subAnc;
    const q = M[Ve];
    q === "inline" || q === "inline-block" || q === "inline-flex" ? j = !0 : q !== "none" && (U = !0), T.push(M);
  }
  if (k === "summary" && c.values.display === "list-item" && !/\bnone\b/.test(String(c.values["list-style-type"] ?? c.values["list-style"] ?? ""))) {
    const S = c.values["font-size"], M = { kind: "div", style: { w: Math.round((yr * S * 2 / 3 + 1) / 2 * 100) / 100 + 9, flex_shrink: 0, text_size: S * 0.6 }, tokens: {}, children: [{ kind: "text", text: n.parentElement?.open ? "▼" : "▶" }] };
    Object.defineProperty(M, Ve, { value: "inline-block" }), T.unshift(M), j = !0;
  }
  if (k === "summary") {
    const S = Pv(n, c, r);
    S && T.unshift(S);
  }
  if (/(^|\s)inline-flex(\s|$)/.test(String(n.props?.className ?? "")) && h.w === void 0) {
    for (let S = 0; S < T.length; S++)
      if (T[S].style?.flex_grow && T[S].style.min_w === 0 && T[S].style.overflow_x === "hidden") {
        const M = js(T, S);
        delete M.style.flex_grow, delete M.style.flex_basis;
      }
  }
  const L = h.whitespace === "nowrap" || h.flex_shrink === 0, J = (S) => e1(S) && !(L && S.style?.text_color !== void 0);
  if (!h.display && j && T.some((S) => S.kind !== "text") && T.every((S) => S.kind === "text" || J(S))) {
    const S = T.map((M) => M.kind === "text" ? M.text : M.children.map((B) => B.text).join("")).join("");
    v("approximated", "display", "inline text elements in a line of text", "(inline formatting)", "their text joined to the line, in its font"), T.splice(0, T.length, { kind: "text", text: S });
  }
  const w = T.some((S) => S.kind !== "text");
  let y = T.length === 1 && T[0].kind !== "text" && /^inline-(block|flex)$/.test(T[0][Ve]) ? T[0] : null;
  if (!h.display && y) {
    y = js(T, 0);
    const S = r.cache.get(n.childNodes.find((B) => B.id === y.id))?.part.computed, M = S ? hr(c.values, r.measure) - wm(S.values, r.measure, y) : 0;
    h.display = "flex", h.flex_direction = "col", h.items = "start", M > 0 && (y.style.mt = Math.round(((y.style.mt ?? 0) + M) * 100) / 100), v("approximated", "display", `${c.values.display} holding one ${y[Ve]} box`, "(inline formatting)", "a column, the box lowered to the line's baseline");
  } else if (!h.display && T.length === 1 && (T[0].kind === "svg" || T[0].kind === "image") && T[0][Ve] === "inline" && typeof T[0].style.h == "number") {
    const S = js(T, 0), M = hr(c.values, r.measure), B = mr(c.values, r.measure) - M, q = (F) => Math.round(F * 100) / 100;
    h.display = "flex", h.flex_direction = "col", h.items = "start", M > S.style.h && (S.style.mt = q((S.style.mt ?? 0) + M - S.style.h)), B > 0 && (S.style.mb = q((S.style.mb ?? 0) + B)), v("approximated", "display", `${c.values.display} holding one inline image`, "(inline formatting)", "a column, the image on the line's baseline");
  } else if (!h.display && j && w) {
    if (h.display = "flex", h.flex_direction = U ? "col" : "row", !U) h.items = "baseline";
    else {
      const S = (M) => T[M] && (T[M].kind === "text" || !/^(block|flex|grid|table|list-item)$/.test(T[M][Ve] ?? "block"));
      for (let M = 0; M < T.length; M++) {
        if (T[M].kind === "text" || !/^inline-(block|flex)$/.test(T[M][Ve])) continue;
        const B = js(T, M);
        if (B.style.self ??= "start", S(M - 1) || S(M + 1)) continue;
        const q = r.cache.get(n.childNodes.find((D) => D.id === B.id))?.part.computed, F = q ? hr(c.values, r.measure) - wm(q.values, r.measure, B) : 0;
        F > 0 && (B.style.mt = Math.round(((B.style.mt ?? 0) + F) * 100) / 100);
      }
    }
    v("approximated", "display", `${c.values.display} with inline content`, "(inline formatting)", U ? "a column of its children" : "a row on the text baseline");
  }
  const x = c.values["letter-spacing"]?.px, z = c.values["overflow-x"] !== "visible";
  if (x)
    for (let S = 0; S < T.length; S++) {
      const M = T[S];
      if (M.kind !== "text") continue;
      const B = Math.round(x * [...M.text].length * 1e3) / 1e3;
      if (x > 0 || !z) {
        T[S] = { kind: "div", style: { pr: B }, tokens: {}, children: [M] };
        continue;
      }
      const q = c.values["font-size"], F = Math.max(0.8, 1 + x / (0.55 * q)), D = Math.round(mr(c.values, r.measure) * 1e3) / 1e3;
      T[S] = { kind: "div", style: { text_size: Math.round(q * F * 1e3) / 1e3, line_height: `${D}px` }, tokens: {}, children: [M] };
    }
  return k === "button" && !h.display && T.length > 0 && T.every((S) => S.kind === "text") && (h.h !== void 0 || h.min_h !== void 0) && (h.display = "flex", h.flex_direction = "col", h.justify = "center"), g.children = T, g;
}
function l1(n, a) {
  if (!a) return null;
  let s = (a.self ? n : a.closest ? wp(n, a.closest) : a.find ? vr(n, a.find)[0] : null)?.getAttribute(a.attr) ?? null;
  return s && a.strip && s.startsWith(a.strip) && (s = s.slice(a.strip.length)), s;
}
function r1(n, a, r) {
  const s = a.map((d) => [d, ci(d.selector)]), i = /* @__PURE__ */ new Map(), c = (d) => {
    for (const u of d.children) {
      const p = r.get(u.id);
      if (p)
        for (const [b, v] of s) {
          const h = b.textRange ? "range_name" : "name";
          if (b.textRange && p[h] != null || !v.some((T) => hc(u, T))) continue;
          const g = l1(u, b.key), k = g == null ? i.get(b.name) ?? 0 : 0;
          g == null && i.set(b.name, k + 1);
          const N = g != null ? `${b.name}:${g}` : k ? `${b.name}@${k}` : b.name;
          p[h] == null ? p[h] = N : (p.also ??= []).push(N);
        }
      c(u);
    }
  };
  c(n.documentElement);
}
const yr = 0.9521, Yp = 0.2256, hr = (n, a) => (mr(n, a) - (yr + Yp) * n["font-size"]) / 2 + yr * n["font-size"];
function wm(n, a, r) {
  const s = (p) => p && typeof p == "object" && "px" in p ? p.px : 0, i = n["border-top-style"] === "none" ? 0 : s(n["border-top-width"]), c = r?.children ?? [], d = c.length === 1 && (c[0].kind === "svg" || c[0].kind === "image") && typeof c[0].style.h == "number" ? c[0] : null, u = d ? Math.max(hr(n, a), (d.style.mt ?? 0) + d.style.h) : hr(n, a);
  return s(n["padding-top"]) + i + u;
}
const _m = (n, a) => a === "uppercase" ? n.toUpperCase() : a === "lowercase" ? n.toLowerCase() : a === "capitalize" ? n.replace(/\b\p{L}/gu, (r) => r.toUpperCase()) : n, Kp = /* @__PURE__ */ new Set(["children", "style", "className", "key", "ref", "dangerouslySetInnerHTML"]), s1 = (n) => n === "className" ? "class" : /^(viewBox|preserveAspectRatio|gradientUnits|gradientTransform|patternUnits|xmlns)$/.test(n) ? n : n.replace(/[A-Z]/g, (a) => `-${a.toLowerCase()}`), km = (n) => String(n).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
function i1(n) {
  if (n.props["data-perch-markup"]) return String(n.props["data-perch-markup"]);
  const a = (r) => {
    const s = [];
    for (const [c, d] of Object.entries(r.props))
      Kp.has(c) || typeof d == "function" || d === void 0 || d === null || d === !1 || typeof d == "object" || c.startsWith("data-") || c.startsWith("aria-") || c === "focusable" || c === "role" || c === "title" || s.push(`${s1(c)}="${km(d === !0 ? "" : d)}"`);
    r.tagName === "svg" && !r.props.xmlns && s.unshift('xmlns="http://www.w3.org/2000/svg"');
    const i = r.childNodes.map((c) => c instanceof ui ? km(c.data) : a(c)).join("");
    return `<${r.tagName}${s.length ? ` ${s.join(" ")}` : ""}>${i}</${r.tagName}>`;
  };
  return a(n);
}
function o1(n) {
  const a = n.theme?.() ?? {}, r = {};
  for (const s of Mp) a[s] && (r[s] = a[s]);
  return r;
}
const c1 = { font_features: "" }, Sm = /* @__PURE__ */ new WeakMap();
function u1(n, a, r, s) {
  const i = Sm.get(n);
  if (i?.look === a) return i.cascade;
  const c = new Mv(n, { theme: r, viewport: s });
  return Sm.set(n, { look: a, cascade: c }), c;
}
function d1(n, a, r, s = {}, i = null) {
  const c = o1(a), d = a.viewport?.() ?? { width: 1e3, height: 800 }, u = JSON.stringify([c, d]);
  (s.look !== u || s.sheet !== r) && Object.assign(s, { look: u, sheet: r, cache: /* @__PURE__ */ new WeakMap(), cascade: u1(r, u, c, d), top: null });
  const { cascade: p, cache: b } = s, v = new Gv(), h = [], k = { cascade: p, cache: b, viewport: d, findings: v, log: h, add: (...j) => {
    h.push(j), v.add(...j);
  }, now: Gs(), measure: a.lineHeight ? (j) => a.lineHeight(j) : null };
  s.top ??= p.compute(n.body, p.compute(n.documentElement, null));
  const N = n.body.children;
  p.pass = {};
  let T;
  try {
    T = N.map((j, U) => Gp(j, s.top, c1, k, 0, U === 0, U === N.length - 1, U));
  } finally {
    p.pass = null;
  }
  if (i?.length) {
    const j = /* @__PURE__ */ new Map(), U = (E) => {
      E.id && (j.set(E.id, E), delete E.name, delete E.range_name, delete E.also);
      for (const Q of E.children ?? []) U(Q);
    };
    T.forEach(U), r1(n, i, j);
  }
  return { schema: Rv, root: T[0] ?? null, overlays: T.slice(1), document_events: Vp(n), unsupported: k.findings.list() };
}
function Vp(n) {
  const a = /* @__PURE__ */ new Set();
  for (const r of [n, n.defaultView])
    for (const { type: s } of r?.listeners ?? []) pm[s] && a.add(pm[s]);
  return [...a].sort();
}
const fl = { layers: ["properties", "theme", "base", "utilities"], properties: { "--tw-translate-x": { inherits: !1, initial: "0" }, "--tw-translate-y": { inherits: !1, initial: "0" }, "--tw-translate-z": { inherits: !1, initial: "0" }, "--tw-rotate-x": { inherits: !1, initial: null }, "--tw-rotate-y": { inherits: !1, initial: null }, "--tw-rotate-z": { inherits: !1, initial: null }, "--tw-skew-x": { inherits: !1, initial: null }, "--tw-skew-y": { inherits: !1, initial: null }, "--tw-space-y-reverse": { inherits: !1, initial: "0" }, "--tw-border-style": { inherits: !1, initial: "solid" }, "--tw-leading": { inherits: !1, initial: null }, "--tw-font-weight": { inherits: !1, initial: null }, "--tw-tracking": { inherits: !1, initial: null }, "--tw-ordinal": { inherits: !1, initial: null }, "--tw-slashed-zero": { inherits: !1, initial: null }, "--tw-numeric-figure": { inherits: !1, initial: null }, "--tw-numeric-spacing": { inherits: !1, initial: null }, "--tw-numeric-fraction": { inherits: !1, initial: null }, "--tw-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-shadow-color": { inherits: !1, initial: null }, "--tw-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-inset-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-inset-shadow-color": { inherits: !1, initial: null }, "--tw-inset-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-ring-color": { inherits: !1, initial: null }, "--tw-ring-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-inset-ring-color": { inherits: !1, initial: null }, "--tw-inset-ring-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-ring-inset": { inherits: !1, initial: null }, "--tw-ring-offset-width": { inherits: !1, initial: "0" }, "--tw-ring-offset-color": { inherits: !1, initial: "#fff" }, "--tw-ring-offset-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-outline-style": { inherits: !1, initial: "solid" }, "--tw-blur": { inherits: !1, initial: null }, "--tw-brightness": { inherits: !1, initial: null }, "--tw-contrast": { inherits: !1, initial: null }, "--tw-grayscale": { inherits: !1, initial: null }, "--tw-hue-rotate": { inherits: !1, initial: null }, "--tw-invert": { inherits: !1, initial: null }, "--tw-opacity": { inherits: !1, initial: null }, "--tw-saturate": { inherits: !1, initial: null }, "--tw-sepia": { inherits: !1, initial: null }, "--tw-drop-shadow": { inherits: !1, initial: null }, "--tw-drop-shadow-color": { inherits: !1, initial: null }, "--tw-drop-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-drop-shadow-size": { inherits: !1, initial: null }, "--tw-backdrop-blur": { inherits: !1, initial: null }, "--tw-backdrop-brightness": { inherits: !1, initial: null }, "--tw-backdrop-contrast": { inherits: !1, initial: null }, "--tw-backdrop-grayscale": { inherits: !1, initial: null }, "--tw-backdrop-hue-rotate": { inherits: !1, initial: null }, "--tw-backdrop-invert": { inherits: !1, initial: null }, "--tw-backdrop-opacity": { inherits: !1, initial: null }, "--tw-backdrop-saturate": { inherits: !1, initial: null }, "--tw-backdrop-sepia": { inherits: !1, initial: null }, "--tw-duration": { inherits: !1, initial: null }, "--tw-ease": { inherits: !1, initial: null }, "--tw-content": { inherits: !1, initial: '""' } }, rules: [[":root, :host", null, 2, [["--spacing", ".25rem"], ["--text-xs", ".75rem"], ["--text-xs--line-height", "calc(1 / .75)"], ["--text-sm", ".875rem"], ["--text-sm--line-height", "calc(1.25 / .875)"], ["--font-weight-normal", "400"], ["--font-weight-medium", "500"], ["--font-weight-semibold", "600"], ["--font-weight-bold", "700"], ["--tracking-wide", ".025em"], ["--leading-tight", "1.25"], ["--leading-relaxed", "1.625"], ["--ease-out", "cubic-bezier(0, 0, .2, 1)"], ["--animate-pulse", "pulse 2s cubic-bezier(.4, 0, .6, 1) infinite"], ["--blur-xl", "24px"], ["--default-transition-duration", ".15s"], ["--default-transition-timing-function", "cubic-bezier(.4, 0, .2, 1)"], ["--animate-toast-in", "toast-in .2s cubic-bezier(.22, 1, .36, 1)"], ["--animate-host-pulse", "host-connecting-pulse 1.4s ease-in-out infinite"], ["--animate-drop-zone", "drop-zone-in .14s ease-out, drop-zone-pulse 1.2s ease-in-out .14s infinite"]]], ["::selection", null, 3, [["background", "var(--accent)"], ["color", "var(--panel-bg)"]]], [":where(input, textarea)::placeholder", null, 3, [["color", "var(--subtext-0)"], ["opacity", "1"]]], [":where(button, input, select, textarea)", null, 3, [["border", "0"]]], [':where(button, a[href], select, summary, [role="button"], [role="menuitem"]):focus-visible', null, 3, [["outline", "2px solid var(--accent)"], ["outline-offset", "-2px"]]], ["::-webkit-scrollbar", null, 3, [["width", "var(--scrollbar-size)"], ["height", "var(--scrollbar-size)"]]], ["::-webkit-scrollbar-track", null, 3, [["background", "none"]]], ["::-webkit-scrollbar-corner", null, 3, [["background", "none"]]], ["::-webkit-scrollbar-thumb", null, 3, [["background", "var(--text)"]]], ["::-webkit-scrollbar-thumb", null, 3, [["background", "color-mix(in srgb, var(--text) 20%, transparent)"]]], ["::-webkit-scrollbar-thumb", null, 3, [["border-radius", "var(--scrollbar-size)"]]], ["::-webkit-scrollbar-thumb:hover", null, 3, [["background", "var(--text)"]]], ["::-webkit-scrollbar-thumb:hover", null, 3, [["background", "color-mix(in srgb, var(--text) 40%, transparent)"]]], [".xterm .xterm-scrollable-element > .xterm-scrollbar > .xterm-slider", null, 3, [["border-radius", "var(--scrollbar-size)"]]], [".\\@container, .\\[container-type\\:inline-size\\]", null, 4, [["container-type", "inline-size"]]], [".pointer-events-auto", null, 4, [["pointer-events", "auto"]]], [".pointer-events-none", null, 4, [["pointer-events", "none"]]], [".collapse", null, 4, [["visibility", "collapse"]]], [".invisible", null, 4, [["visibility", "hidden"]]], [".visible", null, 4, [["visibility", "visible"]]], [".sr-only", null, 4, [["clip-path", "inset(50%)"], ["white-space", "nowrap"], ["border-width", "0"], ["width", "1px"], ["height", "1px"], ["margin", "-1px"], ["padding", "0"], ["position", "absolute"], ["overflow", "hidden"]]], [".absolute", null, 4, [["position", "absolute"]]], [".fixed", null, 4, [["position", "fixed"]]], [".relative", null, 4, [["position", "relative"]]], [".static", null, 4, [["position", "static"]]], [".sticky", null, 4, [["position", "sticky"]]], [".inset-0", null, 4, [["inset", "0"]]], [".inset-x-0", null, 4, [["inset-inline", "0"]]], [".inset-x-2", null, 4, [["inset-inline", "calc(var(--spacing) * 2)"]]], [".inset-y-0", null, 4, [["inset-block", "0"]]], [".-top-1", null, 4, [["top", "calc(var(--spacing) * -1)"]]], [".-top-1\\.5", null, 4, [["top", "calc(var(--spacing) * -1.5)"]]], [".top-0", null, 4, [["top", "0"]]], [".top-1", null, 4, [["top", "var(--spacing)"]]], [".top-1\\.5", null, 4, [["top", "calc(var(--spacing) * 1.5)"]]], [".top-1\\/2", null, 4, [["top", "50%"]]], [".top-2", null, 4, [["top", "calc(var(--spacing) * 2)"]]], [".top-3", null, 4, [["top", "calc(var(--spacing) * 3)"]]], [".top-4", null, 4, [["top", "calc(var(--spacing) * 4)"]]], [".top-\\[0\\.1rem\\]", null, 4, [["top", ".1rem"]]], [".top-\\[7px\\]", null, 4, [["top", "7px"]]], [".top-\\[18px\\]", null, 4, [["top", "18px"]]], [".top-\\[21px\\]", null, 4, [["top", "21px"]]], [".top-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-top\\)\\)\\]", null, 4, [["top", "max(.75rem, env(safe-area-inset-top))"]]], [".top-full", null, 4, [["top", "100%"]]], [".top-px", null, 4, [["top", "1px"]]], [".-right-1", null, 4, [["right", "calc(var(--spacing) * -1)"]]], [".-right-1\\.5", null, 4, [["right", "calc(var(--spacing) * -1.5)"]]], [".right-0", null, 4, [["right", "0"]]], [".right-1", null, 4, [["right", "var(--spacing)"]]], [".right-3", null, 4, [["right", "calc(var(--spacing) * 3)"]]], [".right-4", null, 4, [["right", "calc(var(--spacing) * 4)"]]], [".right-\\[0\\.8rem\\]", null, 4, [["right", ".8rem"]]], [".right-\\[0\\.25rem\\]", null, 4, [["right", ".25rem"]]], [".right-\\[1\\.6rem\\]", null, 4, [["right", "1.6rem"]]], [".right-\\[3px\\]", null, 4, [["right", "3px"]]], [".right-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-right\\)\\)\\]", null, 4, [["right", "max(.75rem, env(safe-area-inset-right))"]]], [".right-full", null, 4, [["right", "100%"]]], [".-bottom-\\[4px\\]", null, 4, [["bottom", "-4px"]]], [".bottom-0", null, 4, [["bottom", "0"]]], [".bottom-2", null, 4, [["bottom", "calc(var(--spacing) * 2)"]]], [".bottom-3", null, 4, [["bottom", "calc(var(--spacing) * 3)"]]], [".bottom-\\[0\\.8rem\\]", null, 4, [["bottom", ".8rem"]]], [".bottom-full", null, 4, [["bottom", "100%"]]], [".-left-8", null, 4, [["left", "calc(var(--spacing) * -8)"]]], [".-left-\\[2px\\]", null, 4, [["left", "-2px"]]], [".-left-\\[3px\\]", null, 4, [["left", "-3px"]]], [".-left-px", null, 4, [["left", "-1px"]]], [".left-0", null, 4, [["left", "0"]]], [".left-2", null, 4, [["left", "calc(var(--spacing) * 2)"]]], [".left-\\[0\\.1rem\\]", null, 4, [["left", ".1rem"]]], [".left-\\[3px\\]", null, 4, [["left", "3px"]]], [".left-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["left", "max(.75rem, env(safe-area-inset-left))"]]], [".left-full", null, 4, [["left", "100%"]]], [".left-px", null, 4, [["left", "1px"]]], [".isolate", null, 4, [["isolation", "isolate"]]], [".z-4", null, 4, [["z-index", "4"]]], [".z-5", null, 4, [["z-index", "5"]]], [".z-10", null, 4, [["z-index", "10"]]], [".z-20", null, 4, [["z-index", "20"]]], [".z-30", null, 4, [["z-index", "30"]]], [".z-40", null, 4, [["z-index", "40"]]], [".z-50", null, 4, [["z-index", "50"]]], [".z-\\[2\\]", null, 4, [["z-index", "2"]]], [".z-\\[3\\]", null, 4, [["z-index", "3"]]], [".z-\\[5\\]", null, 4, [["z-index", "5"]]], [".z-\\[1000\\]", null, 4, [["z-index", "1000"]]], [".z-\\[2000\\]", null, 4, [["z-index", "2000"]]], [".z-\\[2100\\]", null, 4, [["z-index", "2100"]]], [".z-\\[2200\\]", null, 4, [["z-index", "2200"]]], [".z-\\[3000\\]", null, 4, [["z-index", "3000"]]], [".z-\\[3100\\]", null, 4, [["z-index", "3100"]]], [".z-\\[4000\\]", null, 4, [["z-index", "4000"]]], [".z-\\[9998\\]", null, 4, [["z-index", "9998"]]], [".z-\\[9999\\]", null, 4, [["z-index", "9999"]]], [".z-\\[10000\\]", null, 4, [["z-index", "10000"]]], [".z-\\[10001\\]", null, 4, [["z-index", "10001"]]], [".z-auto", null, 4, [["z-index", "auto"]]], [".order-last", null, 4, [["order", "9999"]]], [".col-\\[1\\/-1\\]", null, 4, [["grid-column", "1 / -1"]]], [".container", null, 4, [["width", "100%"]]], [".container", ["(min-width: 40rem)"], 4, [["max-width", "40rem"]]], [".container", ["(min-width: 48rem)"], 4, [["max-width", "48rem"]]], [".container", ["(min-width: 64rem)"], 4, [["max-width", "64rem"]]], [".container", ["(min-width: 80rem)"], 4, [["max-width", "80rem"]]], [".container", ["(min-width: 96rem)"], 4, [["max-width", "96rem"]]], [".m-0", null, 4, [["margin", "0"]]], [".m-2", null, 4, [["margin", "calc(var(--spacing) * 2)"]]], [".m-auto", null, 4, [["margin", "auto"]]], [".mx-0", null, 4, [["margin-inline", "0"]]], [".mx-0\\.5", null, 4, [["margin-inline", "calc(var(--spacing) * .5)"]]], [".mx-2", null, 4, [["margin-inline", "calc(var(--spacing) * 2)"]]], [".mx-3", null, 4, [["margin-inline", "calc(var(--spacing) * 3)"]]], [".mx-\\[0\\.3rem\\]", null, 4, [["margin-inline", ".3rem"]]], [".mx-\\[0\\.5rem\\]", null, 4, [["margin-inline", ".5rem"]]], [".mx-\\[0\\.7rem\\]", null, 4, [["margin-inline", ".7rem"]]], [".mx-\\[0\\.65rem\\]", null, 4, [["margin-inline", ".65rem"]]], [".mx-\\[3px\\]", null, 4, [["margin-inline", "3px"]]], [".mx-\\[11px\\]", null, 4, [["margin-inline", "11px"]]], [".mx-auto", null, 4, [["margin-inline", "auto"]]], [".my-0\\.5", null, 4, [["margin-block", "calc(var(--spacing) * .5)"]]], [".my-1", null, 4, [["margin-block", "var(--spacing)"]]], [".my-2", null, 4, [["margin-block", "calc(var(--spacing) * 2)"]]], [".my-\\[0\\.2rem\\]", null, 4, [["margin-block", ".2rem"]]], [".my-\\[0\\.3rem\\]", null, 4, [["margin-block", ".3rem"]]], [".my-\\[0\\.6rem\\]", null, 4, [["margin-block", ".6rem"]]], [".my-\\[0\\.28rem\\]", null, 4, [["margin-block", ".28rem"]]], [".my-\\[0\\.45rem\\]", null, 4, [["margin-block", ".45rem"]]], [".my-\\[0\\.55rem\\]", null, 4, [["margin-block", ".55rem"]]], [".my-\\[3px\\]", null, 4, [["margin-block", "3px"]]], [".-mt-\\[2px\\]", null, 4, [["margin-top", "-2px"]]], [".mt-0", null, 4, [["margin-top", "0"]]], [".mt-0\\.5", null, 4, [["margin-top", "calc(var(--spacing) * .5)"]]], [".mt-1", null, 4, [["margin-top", "var(--spacing)"]]], [".mt-1\\.5", null, 4, [["margin-top", "calc(var(--spacing) * 1.5)"]]], [".mt-2", null, 4, [["margin-top", "calc(var(--spacing) * 2)"]]], [".mt-3", null, 4, [["margin-top", "calc(var(--spacing) * 3)"]]], [".mt-4", null, 4, [["margin-top", "calc(var(--spacing) * 4)"]]], [".mt-\\[0\\.1rem\\]", null, 4, [["margin-top", ".1rem"]]], [".mt-\\[0\\.2rem\\]", null, 4, [["margin-top", ".2rem"]]], [".mt-\\[0\\.3rem\\]", null, 4, [["margin-top", ".3rem"]]], [".mt-\\[0\\.4rem\\]", null, 4, [["margin-top", ".4rem"]]], [".mt-\\[0\\.5em\\]", null, 4, [["margin-top", ".5em"]]], [".mt-\\[0\\.15rem\\]", null, 4, [["margin-top", ".15rem"]]], [".mt-\\[0\\.35rem\\]", null, 4, [["margin-top", ".35rem"]]], [".-mr-1", null, 4, [["margin-right", "calc(var(--spacing) * -1)"]]], [".mr-1", null, 4, [["margin-right", "var(--spacing)"]]], [".mr-1\\.5", null, 4, [["margin-right", "calc(var(--spacing) * 1.5)"]]], [".mr-\\[0\\.3rem\\]", null, 4, [["margin-right", ".3rem"]]], [".mr-\\[0\\.7rem\\]", null, 4, [["margin-right", ".7rem"]]], [".mr-auto", null, 4, [["margin-right", "auto"]]], [".mb-0", null, 4, [["margin-bottom", "0"]]], [".mb-0\\.5", null, 4, [["margin-bottom", "calc(var(--spacing) * .5)"]]], [".mb-1", null, 4, [["margin-bottom", "var(--spacing)"]]], [".mb-1\\.5", null, 4, [["margin-bottom", "calc(var(--spacing) * 1.5)"]]], [".mb-2", null, 4, [["margin-bottom", "calc(var(--spacing) * 2)"]]], [".mb-3", null, 4, [["margin-bottom", "calc(var(--spacing) * 3)"]]], [".mb-4", null, 4, [["margin-bottom", "calc(var(--spacing) * 4)"]]], [".mb-8", null, 4, [["margin-bottom", "calc(var(--spacing) * 8)"]]], [".mb-\\[0\\.2rem\\]", null, 4, [["margin-bottom", ".2rem"]]], [".mb-\\[0\\.3rem\\]", null, 4, [["margin-bottom", ".3rem"]]], [".mb-\\[0\\.4rem\\]", null, 4, [["margin-bottom", ".4rem"]]], [".mb-\\[0\\.6rem\\]", null, 4, [["margin-bottom", ".6rem"]]], [".mb-\\[0\\.7rem\\]", null, 4, [["margin-bottom", ".7rem"]]], [".mb-\\[0\\.9rem\\]", null, 4, [["margin-bottom", ".9rem"]]], [".mb-\\[0\\.15rem\\]", null, 4, [["margin-bottom", ".15rem"]]], [".mb-\\[0\\.35rem\\]", null, 4, [["margin-bottom", ".35rem"]]], [".mb-\\[0\\.45rem\\]", null, 4, [["margin-bottom", ".45rem"]]], [".mb-\\[0\\.55rem\\]", null, 4, [["margin-bottom", ".55rem"]]], [".mb-\\[1\\.1rem\\]", null, 4, [["margin-bottom", "1.1rem"]]], [".-ml-0\\.5", null, 4, [["margin-left", "calc(var(--spacing) * -.5)"]]], [".-ml-1", null, 4, [["margin-left", "calc(var(--spacing) * -1)"]]], [".-ml-2", null, 4, [["margin-left", "calc(var(--spacing) * -2)"]]], [".ml-1", null, 4, [["margin-left", "var(--spacing)"]]], [".ml-2", null, 4, [["margin-left", "calc(var(--spacing) * 2)"]]], [".ml-4", null, 4, [["margin-left", "calc(var(--spacing) * 4)"]]], [".ml-\\[0\\.3rem\\]", null, 4, [["margin-left", ".3rem"]]], [".ml-\\[0\\.4rem\\]", null, 4, [["margin-left", ".4rem"]]], [".ml-\\[0\\.5rem\\]", null, 4, [["margin-left", ".5rem"]]], [".ml-\\[0\\.9rem\\]", null, 4, [["margin-left", ".9rem"]]], [".ml-\\[0\\.35rem\\]", null, 4, [["margin-left", ".35rem"]]], [".ml-\\[0\\.55rem\\]", null, 4, [["margin-left", ".55rem"]]], [".ml-\\[1\\.45rem\\]", null, 4, [["margin-left", "1.45rem"]]], [".ml-\\[1\\.375rem\\]", null, 4, [["margin-left", "1.375rem"]]], [".ml-\\[2\\.025rem\\]", null, 4, [["margin-left", "2.025rem"]]], [".ml-\\[2\\.375rem\\]", null, 4, [["margin-left", "2.375rem"]]], [".ml-\\[6\\.1rem\\]", null, 4, [["margin-left", "6.1rem"]]], [".ml-auto", null, 4, [["margin-left", "auto"]]], [".box-border", null, 4, [["box-sizing", "border-box"]]], [".\\!hidden", null, 4, [["display", "none", 1]]], [".\\[display\\:-webkit-box\\]", null, 4, [["display", "-webkit-box"]]], [".\\[display\\:var\\(--pane-grip\\,flex\\)\\]", null, 4, [["display", "var(--pane-grip, flex)"]]], [".block", null, 4, [["display", "block"]]], [".contents", null, 4, [["display", "contents"]]], [".flex", null, 4, [["display", "flex"]]], [".grid", null, 4, [["display", "grid"]]], [".hidden", null, 4, [["display", "none"]]], [".inline", null, 4, [["display", "inline"]]], [".inline-block", null, 4, [["display", "inline-block"]]], [".inline-flex", null, 4, [["display", "inline-flex"]]], [".table", null, 4, [["display", "table"]]], [".size-1", null, 4, [["width", "var(--spacing)"], ["height", "var(--spacing)"]]], [".size-1\\.5", null, 4, [["width", "calc(var(--spacing) * 1.5)"], ["height", "calc(var(--spacing) * 1.5)"]]], [".size-2", null, 4, [["width", "calc(var(--spacing) * 2)"], ["height", "calc(var(--spacing) * 2)"]]], [".size-3", null, 4, [["width", "calc(var(--spacing) * 3)"], ["height", "calc(var(--spacing) * 3)"]]], [".size-5", null, 4, [["width", "calc(var(--spacing) * 5)"], ["height", "calc(var(--spacing) * 5)"]]], [".size-6", null, 4, [["width", "calc(var(--spacing) * 6)"], ["height", "calc(var(--spacing) * 6)"]]], [".size-7", null, 4, [["width", "calc(var(--spacing) * 7)"], ["height", "calc(var(--spacing) * 7)"]]], [".size-8", null, 4, [["width", "calc(var(--spacing) * 8)"], ["height", "calc(var(--spacing) * 8)"]]], [".size-11", null, 4, [["width", "calc(var(--spacing) * 11)"], ["height", "calc(var(--spacing) * 11)"]]], [".size-14", null, 4, [["width", "calc(var(--spacing) * 14)"], ["height", "calc(var(--spacing) * 14)"]]], [".size-20", null, 4, [["width", "calc(var(--spacing) * 20)"], ["height", "calc(var(--spacing) * 20)"]]], [".size-\\[0\\.6rem\\]", null, 4, [["width", ".6rem"], ["height", ".6rem"]]], [".size-\\[1\\.2rem\\]", null, 4, [["width", "1.2rem"], ["height", "1.2rem"]]], [".size-\\[5px\\]", null, 4, [["width", "5px"], ["height", "5px"]]], [".size-\\[14px\\]", null, 4, [["width", "14px"], ["height", "14px"]]], [".size-\\[calc\\(14px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["width", "calc(14px * var(--zoom, 1))"], ["height", "calc(14px * var(--zoom, 1))"]]], [".size-full", null, 4, [["width", "100%"], ["height", "100%"]]], [".h-1", null, 4, [["height", "var(--spacing)"]]], [".h-1\\.5", null, 4, [["height", "calc(var(--spacing) * 1.5)"]]], [".h-2", null, 4, [["height", "calc(var(--spacing) * 2)"]]], [".h-3", null, 4, [["height", "calc(var(--spacing) * 3)"]]], [".h-4", null, 4, [["height", "calc(var(--spacing) * 4)"]]], [".h-5", null, 4, [["height", "calc(var(--spacing) * 5)"]]], [".h-6", null, 4, [["height", "calc(var(--spacing) * 6)"]]], [".h-7", null, 4, [["height", "calc(var(--spacing) * 7)"]]], [".h-8", null, 4, [["height", "calc(var(--spacing) * 8)"]]], [".h-9", null, 4, [["height", "calc(var(--spacing) * 9)"]]], [".h-11", null, 4, [["height", "calc(var(--spacing) * 11)"]]], [".h-12", null, 4, [["height", "calc(var(--spacing) * 12)"]]], [".h-20", null, 4, [["height", "calc(var(--spacing) * 20)"]]], [".h-44", null, 4, [["height", "calc(var(--spacing) * 44)"]]], [".h-\\[1\\.1rem\\]", null, 4, [["height", "1.1rem"]]], [".h-\\[1\\.3rem\\]", null, 4, [["height", "1.3rem"]]], [".h-\\[1\\.4rem\\]", null, 4, [["height", "1.4rem"]]], [".h-\\[1\\.25rem\\]", null, 4, [["height", "1.25rem"]]], [".h-\\[2px\\]", null, 4, [["height", "2px"]]], [".h-\\[5px\\]", null, 4, [["height", "5px"]]], [".h-\\[8rem\\]", null, 4, [["height", "8rem"]]], [".h-\\[14px\\]", null, 4, [["height", "14px"]]], [".h-\\[18px\\]", null, 4, [["height", "18px"]]], [".h-\\[26px\\]", null, 4, [["height", "26px"]]], [".h-\\[29px\\]", null, 4, [["height", "29px"]]], [".h-\\[43px\\]", null, 4, [["height", "43px"]]], [".h-\\[calc\\(100\\%-max\\(0\\.5rem\\,env\\(safe-area-inset-top\\)\\)\\)\\]", null, 4, [["height", "calc(100% - max(.5rem, env(safe-area-inset-top)))"]]], [".h-auto", null, 4, [["height", "auto"]]], [".h-full", null, 4, [["height", "100%"]]], [".h-px", null, 4, [["height", "1px"]]], [".max-h-24", null, 4, [["max-height", "calc(var(--spacing) * 24)"]]], [".max-h-40", null, 4, [["max-height", "calc(var(--spacing) * 40)"]]], [".max-h-48", null, 4, [["max-height", "calc(var(--spacing) * 48)"]]], [".max-h-56", null, 4, [["max-height", "calc(var(--spacing) * 56)"]]], [".max-h-72", null, 4, [["max-height", "calc(var(--spacing) * 72)"]]], [".max-h-\\[8rem\\]", null, 4, [["max-height", "8rem"]]], [".max-h-\\[13rem\\]", null, 4, [["max-height", "13rem"]]], [".max-h-\\[16rem\\]", null, 4, [["max-height", "16rem"]]], [".max-h-\\[30\\%\\]", null, 4, [["max-height", "30%"]]], [".max-h-\\[30vh\\]", null, 4, [["max-height", "30vh"]]], [".max-h-\\[35vh\\]", null, 4, [["max-height", "35vh"]]], [".max-h-\\[40\\%\\]", null, 4, [["max-height", "40%"]]], [".max-h-\\[40vh\\]", null, 4, [["max-height", "40vh"]]], [".max-h-\\[50dvh\\]", null, 4, [["max-height", "50dvh"]]], [".max-h-\\[50vh\\]", null, 4, [["max-height", "50vh"]]], [".max-h-\\[60\\%\\]", null, 4, [["max-height", "60%"]]], [".max-h-\\[70\\%\\]", null, 4, [["max-height", "70%"]]], [".max-h-\\[85vh\\]", null, 4, [["max-height", "85vh"]]], [".max-h-\\[90\\%\\]", null, 4, [["max-height", "90%"]]], [".max-h-\\[190px\\]", null, 4, [["max-height", "190px"]]], [".max-h-\\[240px\\]", null, 4, [["max-height", "240px"]]], [".max-h-\\[260px\\]", null, 4, [["max-height", "260px"]]], [".max-h-\\[calc\\(85vh-4rem\\)\\]", null, 4, [["max-height", "calc(85vh - 4rem)"]]], [".max-h-\\[calc\\(100dvh_-_2rem\\)\\]", null, 4, [["max-height", "calc(100dvh - 2rem)"]]], [".max-h-\\[calc\\(100dvh_-_4rem\\)\\]", null, 4, [["max-height", "calc(100dvh - 4rem)"]]], [".max-h-\\[min\\(420px\\,calc\\(100dvh_-_16vh_-_2rem\\)\\)\\]", null, 4, [["max-height", "min(420px, 100dvh - 16vh - 2rem)"]]], [".max-h-\\[min\\(480px\\,calc\\(100dvh_-_16vh_-_2rem\\)\\)\\]", null, 4, [["max-height", "min(480px, 100dvh - 16vh - 2rem)"]]], [".max-h-full", null, 4, [["max-height", "100%"]]], [".min-h-0", null, 4, [["min-height", "0"]]], [".min-h-6", null, 4, [["min-height", "calc(var(--spacing) * 6)"]]], [".min-h-7", null, 4, [["min-height", "calc(var(--spacing) * 7)"]]], [".min-h-8", null, 4, [["min-height", "calc(var(--spacing) * 8)"]]], [".min-h-9", null, 4, [["min-height", "calc(var(--spacing) * 9)"]]], [".min-h-10", null, 4, [["min-height", "calc(var(--spacing) * 10)"]]], [".min-h-11", null, 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".min-h-12", null, 4, [["min-height", "calc(var(--spacing) * 12)"]]], [".min-h-20", null, 4, [["min-height", "calc(var(--spacing) * 20)"]]], [".min-h-40", null, 4, [["min-height", "calc(var(--spacing) * 40)"]]], [".min-h-\\[1\\.5em\\]", null, 4, [["min-height", "1.5em"]]], [".min-h-\\[1\\.7rem\\]", null, 4, [["min-height", "1.7rem"]]], [".min-h-\\[1\\.8rem\\]", null, 4, [["min-height", "1.8rem"]]], [".min-h-\\[2\\.5rem\\]", null, 4, [["min-height", "2.5rem"]]], [".min-h-\\[3\\.2rem\\]", null, 4, [["min-height", "3.2rem"]]], [".min-h-\\[3\\.25rem\\]", null, 4, [["min-height", "3.25rem"]]], [".min-h-\\[6rem\\]", null, 4, [["min-height", "6rem"]]], [".min-h-\\[8rem\\]", null, 4, [["min-height", "8rem"]]], [".min-h-\\[10rem\\]", null, 4, [["min-height", "10rem"]]], [".min-h-\\[12rem\\]", null, 4, [["min-height", "12rem"]]], [".min-h-\\[13rem\\]", null, 4, [["min-height", "13rem"]]], [".min-h-\\[32px\\]", null, 4, [["min-height", "32px"]]], [".min-h-\\[44px\\]", null, 4, [["min-height", "44px"]]], [".min-h-\\[60px\\]", null, 4, [["min-height", "60px"]]], [".min-h-\\[100dvh\\]", null, 4, [["min-height", "100dvh"]]], [".min-h-\\[calc\\(22px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["min-height", "calc(22px * var(--zoom, 1))"]]], [".min-h-full", null, 4, [["min-height", "100%"]]], [".w-2", null, 4, [["width", "calc(var(--spacing) * 2)"]]], [".w-2\\.5", null, 4, [["width", "calc(var(--spacing) * 2.5)"]]], [".w-3", null, 4, [["width", "calc(var(--spacing) * 3)"]]], [".w-3\\.5", null, 4, [["width", "calc(var(--spacing) * 3.5)"]]], [".w-4", null, 4, [["width", "calc(var(--spacing) * 4)"]]], [".w-5", null, 4, [["width", "calc(var(--spacing) * 5)"]]], [".w-7", null, 4, [["width", "calc(var(--spacing) * 7)"]]], [".w-8", null, 4, [["width", "calc(var(--spacing) * 8)"]]], [".w-9", null, 4, [["width", "calc(var(--spacing) * 9)"]]], [".w-10", null, 4, [["width", "calc(var(--spacing) * 10)"]]], [".w-11", null, 4, [["width", "calc(var(--spacing) * 11)"]]], [".w-20", null, 4, [["width", "calc(var(--spacing) * 20)"]]], [".w-40", null, 4, [["width", "calc(var(--spacing) * 40)"]]], [".w-44", null, 4, [["width", "calc(var(--spacing) * 44)"]]], [".w-60", null, 4, [["width", "calc(var(--spacing) * 60)"]]], [".w-\\[0\\.7rem\\]", null, 4, [["width", ".7rem"]]], [".w-\\[0\\.9rem\\]", null, 4, [["width", ".9rem"]]], [".w-\\[1\\.1rem\\]", null, 4, [["width", "1.1rem"]]], [".w-\\[1\\.4rem\\]", null, 4, [["width", "1.4rem"]]], [".w-\\[1\\.5rem\\]", null, 4, [["width", "1.5rem"]]], [".w-\\[1\\.6rem\\]", null, 4, [["width", "1.6rem"]]], [".w-\\[1\\.25rem\\]", null, 4, [["width", "1.25rem"]]], [".w-\\[2\\.4rem\\]", null, 4, [["width", "2.4rem"]]], [".w-\\[2\\.25rem\\]", null, 4, [["width", "2.25rem"]]], [".w-\\[6rem\\]", null, 4, [["width", "6rem"]]], [".w-\\[11rem\\]", null, 4, [["width", "11rem"]]], [".w-\\[13px\\]", null, 4, [["width", "13px"]]], [".w-\\[15rem\\]", null, 4, [["width", "15rem"]]], [".w-\\[16rem\\]", null, 4, [["width", "16rem"]]], [".w-\\[18px\\]", null, 4, [["width", "18px"]]], [".w-\\[100cqi\\]", null, 4, [["width", "100cqi"]]], [".w-\\[300px\\]", null, 4, [["width", "300px"]]], [".w-\\[360px\\]", null, 4, [["width", "360px"]]], [".w-\\[calc\\(\\(100\\%-0\\.875rem\\)\\/8\\)\\]", null, 4, [["width", "calc(12.5% - .109375rem)"]]], [".w-\\[calc\\(100\\%_-_0\\.6rem\\)\\]", null, 4, [["width", "calc(100% - .6rem)"]]], [".w-\\[calc\\(100\\%_-_1rem\\)\\]", null, 4, [["width", "calc(100% - 1rem)"]]], [".w-\\[min\\(22rem\\,calc\\(100vw-3rem\\)\\)\\]", null, 4, [["width", "min(22rem, 100vw - 3rem)"]]], [".w-\\[min\\(26rem\\,80vw\\)\\]", null, 4, [["width", "min(26rem, 80vw)"]]], [".w-\\[min\\(26rem\\,100\\%\\)\\]", null, 4, [["width", "min(26rem, 100%)"]]], [".w-\\[min\\(28rem\\,calc\\(100vw-2\\.5rem\\)\\)\\]", null, 4, [["width", "min(28rem, 100vw - 2.5rem)"]]], [".w-\\[min\\(30rem\\,92vw\\)\\]", null, 4, [["width", "min(30rem, 92vw)"]]], [".w-\\[min\\(32rem\\,100\\%\\)\\]", null, 4, [["width", "min(32rem, 100%)"]]], [".w-\\[min\\(340px\\,calc\\(100vw-16px\\)\\)\\]", null, 4, [["width", "min(340px, 100vw - 16px)"]]], [".w-\\[min\\(360px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(360px, 100vw - 2rem)"]]], [".w-\\[min\\(420px\\,calc\\(100vw_-_16px\\)\\)\\]", null, 4, [["width", "min(420px, 100vw - 16px)"]]], [".w-\\[min\\(480px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(480px, 100vw - 2rem)"]]], [".w-\\[min\\(560px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(560px, 100vw - 2rem)"]]], [".w-\\[var\\(--sidebar-width\\,240px\\)\\]", null, 4, [["width", "var(--sidebar-width, 240px)"]]], [".w-\\[var\\(--tools-width\\)\\]", null, 4, [["width", "var(--tools-width)"]]], [".w-auto", null, 4, [["width", "auto"]]], [".w-full", null, 4, [["width", "100%"]]], [".w-px", null, 4, [["width", "1px"]]], [".max-w-24", null, 4, [["max-width", "calc(var(--spacing) * 24)"]]], [".max-w-32", null, 4, [["max-width", "calc(var(--spacing) * 32)"]]], [".max-w-\\[9rem\\]", null, 4, [["max-width", "9rem"]]], [".max-w-\\[10rem\\]", null, 4, [["max-width", "10rem"]]], [".max-w-\\[11rem\\]", null, 4, [["max-width", "11rem"]]], [".max-w-\\[12rem\\]", null, 4, [["max-width", "12rem"]]], [".max-w-\\[14rem\\]", null, 4, [["max-width", "14rem"]]], [".max-w-\\[16rem\\]", null, 4, [["max-width", "16rem"]]], [".max-w-\\[18rem\\]", null, 4, [["max-width", "18rem"]]], [".max-w-\\[24rem\\]", null, 4, [["max-width", "24rem"]]], [".max-w-\\[25\\%\\]", null, 4, [["max-width", "25%"]]], [".max-w-\\[26rem\\]", null, 4, [["max-width", "26rem"]]], [".max-w-\\[28rem\\]", null, 4, [["max-width", "28rem"]]], [".max-w-\\[35\\%\\]", null, 4, [["max-width", "35%"]]], [".max-w-\\[38\\%\\]", null, 4, [["max-width", "38%"]]], [".max-w-\\[40\\%\\]", null, 4, [["max-width", "40%"]]], [".max-w-\\[45\\%\\]", null, 4, [["max-width", "45%"]]], [".max-w-\\[46rem\\]", null, 4, [["max-width", "46rem"]]], [".max-w-\\[50\\%\\]", null, 4, [["max-width", "50%"]]], [".max-w-\\[55\\%\\]", null, 4, [["max-width", "55%"]]], [".max-w-\\[56rem\\]", null, 4, [["max-width", "56rem"]]], [".max-w-\\[85\\%\\]", null, 4, [["max-width", "85%"]]], [".max-w-\\[96px\\]", null, 4, [["max-width", "96px"]]], [".max-w-\\[140px\\]", null, 4, [["max-width", "140px"]]], [".max-w-\\[260px\\]", null, 4, [["max-width", "260px"]]], [".max-w-\\[320px\\]", null, 4, [["max-width", "320px"]]], [".max-w-\\[min\\(22rem\\,calc\\(100\\%-1\\.5rem\\)\\)\\]", null, 4, [["max-width", "min(22rem, 100% - 1.5rem)"]]], [".max-w-\\[min\\(30rem\\,calc\\(100\\%-1\\.6rem\\)\\)\\]", null, 4, [["max-width", "min(30rem, 100% - 1.6rem)"]]], [".max-w-\\[min\\(34rem\\,calc\\(100\\%-1\\.5rem\\)\\)\\]", null, 4, [["max-width", "min(34rem, 100% - 1.5rem)"]]], [".max-w-\\[min\\(42rem\\,calc\\(100cqi-6\\.9rem\\)\\)\\]", null, 4, [["max-width", "min(42rem, 100cqi - 6.9rem)"]]], [".max-w-\\[min\\(320px\\,calc\\(100vw_-_24px\\)\\)\\]", null, 4, [["max-width", "min(320px, 100vw - 24px)"]]], [".max-w-full", null, 4, [["max-width", "100%"]]], [".max-w-none", null, 4, [["max-width", "none"]]], [".min-w-0", null, 4, [["min-width", "0"]]], [".min-w-6", null, 4, [["min-width", "calc(var(--spacing) * 6)"]]], [".min-w-8", null, 4, [["min-width", "calc(var(--spacing) * 8)"]]], [".min-w-11", null, 4, [["min-width", "calc(var(--spacing) * 11)"]]], [".min-w-12", null, 4, [["min-width", "calc(var(--spacing) * 12)"]]], [".min-w-16", null, 4, [["min-width", "calc(var(--spacing) * 16)"]]], [".min-w-24", null, 4, [["min-width", "calc(var(--spacing) * 24)"]]], [".min-w-36", null, 4, [["min-width", "calc(var(--spacing) * 36)"]]], [".min-w-\\[1\\.25rem\\]", null, 4, [["min-width", "1.25rem"]]], [".min-w-\\[1\\.75rem\\]", null, 4, [["min-width", "1.75rem"]]], [".min-w-\\[3\\.5rem\\]", null, 4, [["min-width", "3.5rem"]]], [".min-w-\\[3rem\\]", null, 4, [["min-width", "3rem"]]], [".min-w-\\[4\\.75rem\\]", null, 4, [["min-width", "4.75rem"]]], [".min-w-\\[5\\.5rem\\]", null, 4, [["min-width", "5.5rem"]]], [".min-w-\\[5\\.375rem\\]", null, 4, [["min-width", "5.375rem"]]], [".min-w-\\[7rem\\]", null, 4, [["min-width", "7rem"]]], [".min-w-\\[8rem\\]", null, 4, [["min-width", "8rem"]]], [".min-w-\\[9rem\\]", null, 4, [["min-width", "9rem"]]], [".min-w-\\[14px\\]", null, 4, [["min-width", "14px"]]], [".min-w-\\[200px\\]", null, 4, [["min-width", "200px"]]], [".min-w-max", null, 4, [["min-width", "max-content"]]], [".flex-1", null, 4, [["flex", "1"]]], [".flex-\\[0_0_5rem\\]", null, 4, [["flex", "0 0 5rem"]]], [".flex-\\[0_0_8px\\]", null, 4, [["flex", "0 0 8px"]]], [".flex-\\[0_1_40\\%\\]", null, 4, [["flex", "0 40%"]]], [".flex-\\[1_1_8rem\\]", null, 4, [["flex", "8rem"]]], [".flex-\\[1_1_9rem\\]", null, 4, [["flex", "9rem"]]], [".flex-\\[1_1_100\\%\\]", null, 4, [["flex", "100%"]]], [".flex-\\[2\\]", null, 4, [["flex", "2"]]], [".flex-initial", null, 4, [["flex", "0 auto"]]], [".flex-none", null, 4, [["flex", "none"]]], [".shrink", null, 4, [["flex-shrink", "1"]]], [".shrink-0", null, 4, [["flex-shrink", "0"]]], [".shrink-\\[0\\.001\\]", null, 4, [["flex-shrink", ".001"]]], [".shrink-\\[2\\]", null, 4, [["flex-shrink", "2"]]], [".shrink-\\[9999\\]", null, 4, [["flex-shrink", "9999"]]], [".grow", null, 4, [["flex-grow", "1"]]], [".basis-0", null, 4, [["flex-basis", "0"]]], [".basis-\\[1\\.75rem\\]", null, 4, [["flex-basis", "1.75rem"]]], [".basis-\\[14rem\\]", null, 4, [["flex-basis", "14rem"]]], [".basis-full", null, 4, [["flex-basis", "100%"]]], [".-translate-y-1\\/2", null, 4, [["--tw-translate-y", "calc(calc(1 / 2 * 100%) * -1)"], ["translate", "var(--tw-translate-x) var(--tw-translate-y)"]]], [".\\[transform\\:translateY\\(-50\\%\\)\\]", null, 4, [["transform", "translateY(-50%)"]]], [".transform", null, 4, [["transform", "var(--tw-rotate-x, ) var(--tw-rotate-y, ) var(--tw-rotate-z, ) var(--tw-skew-x, ) var(--tw-skew-y, )"]]], [".animate-drop-zone", null, 4, [["animation", "var(--animate-drop-zone)"]]], [".animate-host-pulse", null, 4, [["animation", "var(--animate-host-pulse)"]]], [".animate-pulse", null, 4, [["animation", "var(--animate-pulse)"]]], [".animate-toast-in", null, 4, [["animation", "var(--animate-toast-in)"]]], [".cursor-col-resize", null, 4, [["cursor", "col-resize"]]], [".cursor-crosshair", null, 4, [["cursor", "crosshair"]]], [".cursor-default", null, 4, [["cursor", "default"]]], [".cursor-grab", null, 4, [["cursor", "grab"]]], [".cursor-grabbing", null, 4, [["cursor", "grabbing"]]], [".cursor-pointer", null, 4, [["cursor", "pointer"]]], [".cursor-row-resize", null, 4, [["cursor", "row-resize"]]], [".touch-none", null, 4, [["touch-action", "none"]]], [".resize", null, 4, [["resize", "both"]]], [".resize-none", null, 4, [["resize", "none"]]], [".resize-y", null, 4, [["resize", "vertical"]]], [".\\[scrollbar-width\\:none\\]", null, 4, [["scrollbar-width", "none"]]], [".list-decimal", null, 4, [["list-style-type", "decimal"]]], [".list-disc", null, 4, [["list-style-type", "disc"]]], [".list-none", null, 4, [["list-style-type", "none"]]], [".appearance-none", null, 4, [["appearance", "none"]]], [".grid-cols-8", null, 4, [["grid-template-columns", "repeat(8, minmax(0, 1fr))"]]], [".grid-cols-\\[1fr_auto_1fr\\]", null, 4, [["grid-template-columns", "1fr auto 1fr"]]], [".grid-cols-\\[2\\.5rem_2\\.5rem_0\\.9rem_minmax\\(0\\,1fr\\)\\]", null, 4, [["grid-template-columns", "2.5rem 2.5rem .9rem minmax(0, 1fr)"]]], [".grid-cols-\\[auto_minmax\\(0\\,1fr\\)\\]", null, 4, [["grid-template-columns", "auto minmax(0, 1fr)"]]], [".grid-cols-\\[repeat\\(2\\,minmax\\(0\\,1fr\\)\\)\\]", null, 4, [["grid-template-columns", "repeat(2, minmax(0, 1fr))"]]], [".flex-col", null, 4, [["flex-direction", "column"]]], [".flex-row", null, 4, [["flex-direction", "row"]]], [".flex-wrap", null, 4, [["flex-wrap", "wrap"]]], [".place-items-center", null, 4, [["place-items", "center"]]], [".content-center", null, 4, [["align-content", "center"]]], [".items-baseline", null, 4, [["align-items", "baseline"]]], [".items-center", null, 4, [["align-items", "center"]]], [".items-end", null, 4, [["align-items", "flex-end"]]], [".items-start", null, 4, [["align-items", "flex-start"]]], [".items-stretch", null, 4, [["align-items", "stretch"]]], [".justify-between", null, 4, [["justify-content", "space-between"]]], [".justify-center", null, 4, [["justify-content", "center"]]], [".justify-end", null, 4, [["justify-content", "flex-end"]]], [".justify-start", null, 4, [["justify-content", "flex-start"]]], [".justify-items-center", null, 4, [["justify-items", "center"]]], [".justify-items-start", null, 4, [["justify-items", "start"]]], [".gap-0", null, 4, [["gap", "0"]]], [".gap-0\\.5", null, 4, [["gap", "calc(var(--spacing) * .5)"]]], [".gap-1", null, 4, [["gap", "var(--spacing)"]]], [".gap-1\\.5", null, 4, [["gap", "calc(var(--spacing) * 1.5)"]]], [".gap-2", null, 4, [["gap", "calc(var(--spacing) * 2)"]]], [".gap-3", null, 4, [["gap", "calc(var(--spacing) * 3)"]]], [".gap-4", null, 4, [["gap", "calc(var(--spacing) * 4)"]]], [".gap-6", null, 4, [["gap", "calc(var(--spacing) * 6)"]]], [".gap-\\[0\\.1rem\\]", null, 4, [["gap", ".1rem"]]], [".gap-\\[0\\.2rem\\]", null, 4, [["gap", ".2rem"]]], [".gap-\\[0\\.3rem\\]", null, 4, [["gap", ".3rem"]]], [".gap-\\[0\\.4rem\\]", null, 4, [["gap", ".4rem"]]], [".gap-\\[0\\.05rem\\]", null, 4, [["gap", ".05rem"]]], [".gap-\\[0\\.6rem\\]", null, 4, [["gap", ".6rem"]]], [".gap-\\[0\\.8rem\\]", null, 4, [["gap", ".8rem"]]], [".gap-\\[0\\.15rem\\]", null, 4, [["gap", ".15rem"]]], [".gap-\\[0\\.16rem\\]", null, 4, [["gap", ".16rem"]]], [".gap-\\[0\\.25rem\\]", null, 4, [["gap", ".25rem"]]], [".gap-\\[0\\.32rem\\]", null, 4, [["gap", ".32rem"]]], [".gap-\\[0\\.35rem\\]", null, 4, [["gap", ".35rem"]]], [".gap-\\[0\\.45rem\\]", null, 4, [["gap", ".45rem"]]], [".gap-\\[0\\.55rem\\]", null, 4, [["gap", ".55rem"]]], [".gap-\\[0\\.65rem\\]", null, 4, [["gap", ".65rem"]]], [".gap-\\[0\\.85rem\\]", null, 4, [["gap", ".85rem"]]], [".gap-\\[2px\\]", null, 4, [["gap", "2px"]]], [".gap-\\[3px\\]", null, 4, [["gap", "3px"]]], [".gap-\\[7px\\]", null, 4, [["gap", "7px"]]], [".gap-\\[13px\\]", null, 4, [["gap", "13px"]]], [":where(.space-y-0\\.5 > :not(:last-child))", null, 4, [["--tw-space-y-reverse", "0"], ["margin-block-start", "calc(calc(var(--spacing) * .5) * var(--tw-space-y-reverse))"], ["margin-block-end", "calc(calc(var(--spacing) * .5) * calc(1 - var(--tw-space-y-reverse)))"]]], [".gap-x-2", null, 4, [["column-gap", "calc(var(--spacing) * 2)"]]], [".gap-x-3", null, 4, [["column-gap", "calc(var(--spacing) * 3)"]]], [".gap-x-4", null, 4, [["column-gap", "calc(var(--spacing) * 4)"]]], [".gap-x-\\[0\\.4rem\\]", null, 4, [["column-gap", ".4rem"]]], [".gap-x-\\[0\\.6rem\\]", null, 4, [["column-gap", ".6rem"]]], [".gap-y-1", null, 4, [["row-gap", "var(--spacing)"]]], [".gap-y-2", null, 4, [["row-gap", "calc(var(--spacing) * 2)"]]], [".gap-y-\\[0\\.3rem\\]", null, 4, [["row-gap", ".3rem"]]], [".self-center", null, 4, [["align-self", "center"]]], [".self-end", null, 4, [["align-self", "flex-end"]]], [".self-start", null, 4, [["align-self", "flex-start"]]], [".self-stretch", null, 4, [["align-self", "stretch"]]], [".justify-self-start", null, 4, [["justify-self", "flex-start"]]], [".truncate", null, 4, [["text-overflow", "ellipsis"], ["white-space", "nowrap"], ["overflow", "hidden"]]], [".overflow-auto", null, 4, [["overflow", "auto"]]], [".overflow-hidden", null, 4, [["overflow", "hidden"]]], [".overflow-visible", null, 4, [["overflow", "visible"]]], [".overflow-x-auto", null, 4, [["overflow-x", "auto"]]], [".overflow-x-hidden", null, 4, [["overflow-x", "hidden"]]], [".overflow-y-auto", null, 4, [["overflow-y", "auto"]]], [".overflow-y-hidden", null, 4, [["overflow-y", "hidden"]]], [".overscroll-contain", null, 4, [["overscroll-behavior", "contain"]]], [".overscroll-x-contain", null, 4, [["overscroll-behavior-x", "contain"]]], [".rounded, .rounded-\\[0\\.25rem\\]", null, 4, [["border-radius", ".25rem"]]], [".rounded-\\[1\\.5rem\\]", null, 4, [["border-radius", "1.5rem"]]], [".rounded-\\[2px\\]", null, 4, [["border-radius", "2px"]]], [".rounded-\\[3px\\]", null, 4, [["border-radius", "3px"]]], [".rounded-\\[6px\\]", null, 4, [["border-radius", "6px"]]], [".rounded-\\[12px\\]", null, 4, [["border-radius", "12px"]]], [".rounded-\\[50\\%\\]", null, 4, [["border-radius", "50%"]]], [".rounded-\\[999px\\]", null, 4, [["border-radius", "999px"]]], [".rounded-\\[calc\\(var\\(--radius\\)\\*2\\)\\]", null, 4, [["border-radius", "calc(var(--radius) * 2)"]]], [".rounded-\\[var\\(--card-radius\\,8px\\)\\]", null, 4, [["border-radius", "var(--card-radius, 8px)"]]], [".rounded-\\[var\\(--card-radius\\,12px\\)\\]", null, 4, [["border-radius", "var(--card-radius, 12px)"]]], [".rounded-full", null, 4, [["border-radius", "3.40282e38px"]]], [".rounded-none", null, 4, [["border-radius", "0"]]], [".rounded-soft", null, 4, [["border-radius", "var(--radius-pane)"]]], [".rounded-ui", null, 4, [["border-radius", "var(--radius)"]]], [".rounded-t-\\[12px\\]", null, 4, [["border-top-left-radius", "12px"], ["border-top-right-radius", "12px"]]], [".rounded-t-none", null, 4, [["border-top-left-radius", "0"], ["border-top-right-radius", "0"]]], [".rounded-br-\\[3px\\]", null, 4, [["border-bottom-right-radius", "3px"]]], [".rounded-bl-\\[3px\\]", null, 4, [["border-bottom-left-radius", "3px"]]], [".rounded-bl-\\[6px\\]", null, 4, [["border-bottom-left-radius", "6px"]]], [".border", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "1px"]]], [".border-0", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "0"]]], [".border-\\[1\\.5px\\]", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "1.5px"]]], [".border-t", null, 4, [["border-top-style", "var(--tw-border-style)"], ["border-top-width", "1px"]]], [".border-r", null, 4, [["border-right-style", "var(--tw-border-style)"], ["border-right-width", "1px"]]], [".border-b", null, 4, [["border-bottom-style", "var(--tw-border-style)"], ["border-bottom-width", "1px"]]], [".border-l", null, 4, [["border-left-style", "var(--tw-border-style)"], ["border-left-width", "1px"]]], [".border-l-\\[3px\\]", null, 4, [["border-left-style", "var(--tw-border-style)"], ["border-left-width", "3px"]]], [".border-solid", null, 4, [["--tw-border-style", "solid"], ["border-style", "solid"]]], [".border-accent", null, 4, [["border-color", "var(--accent)"]]], [".border-overlay-0", null, 4, [["border-color", "var(--overlay-0)"]]], [".border-overlay-1", null, 4, [["border-color", "var(--overlay-1)"]]], [".border-red", null, 4, [["border-color", "var(--red)"]]], [".border-subtext-0", null, 4, [["border-color", "var(--subtext-0)"]]], [".border-surface-0", null, 4, [["border-color", "var(--surface-0)"]]], [".border-surface-1", null, 4, [["border-color", "var(--surface-1)"]]], [".border-teal", null, 4, [["border-color", "var(--teal)"]]], [".border-yellow", null, 4, [["border-color", "var(--yellow)"]]], [".border-l-accent", null, 4, [["border-left-color", "var(--accent)"]]], [".border-l-green", null, 4, [["border-left-color", "var(--green)"]]], [".border-l-red", null, 4, [["border-left-color", "var(--red)"]]], [".border-l-yellow", null, 4, [["border-left-color", "var(--yellow)"]]], [".bg-\\[\\#161616\\]", null, 4, [["background-color", "#161616"]]], [".bg-\\[\\#fff\\]", null, 4, [["background-color", "#fff"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_8\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_8\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 8%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 12%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 15%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_22\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_22\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 22%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--blue\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--blue)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--blue\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--blue) 15%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--green\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--green)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--green\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--green) 9%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_7\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--red)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_7\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--red) 7%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--red)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--red) 9%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_42\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_42\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--surface-1) 42%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_70\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_70\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--surface-1) 70%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--text)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--text) 10%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_8\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--yellow)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_8\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--yellow) 8%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--yellow)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--yellow) 15%,transparent)"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["background-color", "#00000080"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.7\\)\\]", null, 4, [["background-color", "#000000b3"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.55\\)\\]", null, 4, [["background-color", "#0000008c"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.62\\)\\]", null, 4, [["background-color", "#0000009e"]]], [".bg-\\[var\\(--accent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[var\\(--backdrop\\)\\]", null, 4, [["background-color", "var(--backdrop)"]]], [".bg-\\[var\\(--bg\\)\\]", null, 4, [["background-color", "var(--bg)"]]], [".bg-\\[var\\(--card-bg\\)\\]", null, 4, [["background-color", "var(--card-bg)"]]], [".bg-\\[var\\(--picker-bg\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--picker-bg, var(--panel-bg))"]]], [".bg-\\[var\\(--surface-1\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[var\\(--workspace-tools-bg\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--workspace-tools-bg, var(--panel-bg))"]]], [".bg-accent, .bg-accent\\/10", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/10", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 10%, transparent)"]]], [".bg-accent\\/15", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 15%, transparent)"]]], [".bg-accent\\/35", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/35", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 35%, transparent)"]]], [".bg-fg", null, 4, [["background-color", "var(--text)"]]], [".bg-green, .bg-green\\/15", null, 4, [["background-color", "var(--green)"]]], [".bg-green\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--green) 15%, transparent)"]]], [".bg-overlay-0", null, 4, [["background-color", "var(--overlay-0)"]]], [".bg-overlay-1", null, 4, [["background-color", "var(--overlay-1)"]]], [".bg-panel-bg", null, 4, [["background-color", "var(--panel-bg)"]]], [".bg-red, .bg-red\\/15", null, 4, [["background-color", "var(--red)"]]], [".bg-red\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--red) 15%, transparent)"]]], [".bg-subtext-0", null, 4, [["background-color", "var(--subtext-0)"]]], [".bg-surface-0", null, 4, [["background-color", "var(--surface-0)"]]], [".bg-surface-1, .bg-surface-1\\/30", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/30", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 30%, transparent)"]]], [".bg-surface-1\\/60", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/60", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 60%, transparent)"]]], [".bg-surface-1\\/70", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/70", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 70%, transparent)"]]], [".bg-transparent", null, 4, [["background-color", "#0000"]]], [".bg-yellow", null, 4, [["background-color", "var(--yellow)"]]], [".object-contain", null, 4, [["object-fit", "contain"]]], [".object-cover", null, 4, [["object-fit", "cover"]]], [".p-0", null, 4, [["padding", "0"]]], [".p-0\\.5", null, 4, [["padding", "calc(var(--spacing) * .5)"]]], [".p-1", null, 4, [["padding", "var(--spacing)"]]], [".p-2", null, 4, [["padding", "calc(var(--spacing) * 2)"]]], [".p-3", null, 4, [["padding", "calc(var(--spacing) * 3)"]]], [".p-4", null, 4, [["padding", "calc(var(--spacing) * 4)"]]], [".p-5", null, 4, [["padding", "calc(var(--spacing) * 5)"]]], [".p-6", null, 4, [["padding", "calc(var(--spacing) * 6)"]]], [".p-\\[0\\.2rem\\]", null, 4, [["padding", ".2rem"]]], [".p-\\[0\\.4rem\\]", null, 4, [["padding", ".4rem"]]], [".p-\\[0\\.5rem\\]", null, 4, [["padding", ".5rem"]]], [".p-\\[0\\.9rem\\]", null, 4, [["padding", ".9rem"]]], [".p-\\[0\\.35rem\\]", null, 4, [["padding", ".35rem"]]], [".p-\\[0\\.45rem\\]", null, 4, [["padding", ".45rem"]]], [".p-\\[0\\.55rem\\]", null, 4, [["padding", ".55rem"]]], [".p-\\[0\\.65rem\\]", null, 4, [["padding", ".65rem"]]], [".px-0", null, 4, [["padding-inline", "0"]]], [".px-1", null, 4, [["padding-inline", "var(--spacing)"]]], [".px-1\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 1.5)"]]], [".px-2", null, 4, [["padding-inline", "calc(var(--spacing) * 2)"]]], [".px-2\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 2.5)"]]], [".px-3", null, 4, [["padding-inline", "calc(var(--spacing) * 3)"]]], [".px-3\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 3.5)"]]], [".px-4", null, 4, [["padding-inline", "calc(var(--spacing) * 4)"]]], [".px-8", null, 4, [["padding-inline", "calc(var(--spacing) * 8)"]]], [".px-\\[0\\.2rem\\]", null, 4, [["padding-inline", ".2rem"]]], [".px-\\[0\\.3rem\\]", null, 4, [["padding-inline", ".3rem"]]], [".px-\\[0\\.4rem\\]", null, 4, [["padding-inline", ".4rem"]]], [".px-\\[0\\.5rem\\]", null, 4, [["padding-inline", ".5rem"]]], [".px-\\[0\\.6rem\\]", null, 4, [["padding-inline", ".6rem"]]], [".px-\\[0\\.7rem\\]", null, 4, [["padding-inline", ".7rem"]]], [".px-\\[0\\.8rem\\]", null, 4, [["padding-inline", ".8rem"]]], [".px-\\[0\\.9rem\\]", null, 4, [["padding-inline", ".9rem"]]], [".px-\\[0\\.26rem\\]", null, 4, [["padding-inline", ".26rem"]]], [".px-\\[0\\.28rem\\]", null, 4, [["padding-inline", ".28rem"]]], [".px-\\[0\\.35rem\\]", null, 4, [["padding-inline", ".35rem"]]], [".px-\\[0\\.42rem\\]", null, 4, [["padding-inline", ".42rem"]]], [".px-\\[0\\.45rem\\]", null, 4, [["padding-inline", ".45rem"]]], [".px-\\[0\\.48rem\\]", null, 4, [["padding-inline", ".48rem"]]], [".px-\\[0\\.55rem\\]", null, 4, [["padding-inline", ".55rem"]]], [".px-\\[0\\.65rem\\]", null, 4, [["padding-inline", ".65rem"]]], [".px-\\[0\\.75rem\\]", null, 4, [["padding-inline", ".75rem"]]], [".px-\\[0\\.85rem\\]", null, 4, [["padding-inline", ".85rem"]]], [".px-\\[1\\.4rem\\]", null, 4, [["padding-inline", "1.4rem"]]], [".px-\\[3px\\]", null, 4, [["padding-inline", "3px"]]], [".px-\\[10px\\]", null, 4, [["padding-inline", "10px"]]], [".px-\\[11px\\]", null, 4, [["padding-inline", "11px"]]], [".py-0", null, 4, [["padding-block", "0"]]], [".py-0\\.5", null, 4, [["padding-block", "calc(var(--spacing) * .5)"]]], [".py-1", null, 4, [["padding-block", "var(--spacing)"]]], [".py-1\\.5", null, 4, [["padding-block", "calc(var(--spacing) * 1.5)"]]], [".py-2", null, 4, [["padding-block", "calc(var(--spacing) * 2)"]]], [".py-3", null, 4, [["padding-block", "calc(var(--spacing) * 3)"]]], [".py-4", null, 4, [["padding-block", "calc(var(--spacing) * 4)"]]], [".py-8", null, 4, [["padding-block", "calc(var(--spacing) * 8)"]]], [".py-\\[0\\.1rem\\]", null, 4, [["padding-block", ".1rem"]]], [".py-\\[0\\.2rem\\]", null, 4, [["padding-block", ".2rem"]]], [".py-\\[0\\.3rem\\]", null, 4, [["padding-block", ".3rem"]]], [".py-\\[0\\.4em\\]", null, 4, [["padding-block", ".4em"]]], [".py-\\[0\\.4rem\\]", null, 4, [["padding-block", ".4rem"]]], [".py-\\[0\\.05rem\\]", null, 4, [["padding-block", ".05rem"]]], [".py-\\[0\\.6rem\\]", null, 4, [["padding-block", ".6rem"]]], [".py-\\[0\\.8rem\\]", null, 4, [["padding-block", ".8rem"]]], [".py-\\[0\\.12rem\\]", null, 4, [["padding-block", ".12rem"]]], [".py-\\[0\\.14rem\\]", null, 4, [["padding-block", ".14rem"]]], [".py-\\[0\\.15rem\\]", null, 4, [["padding-block", ".15rem"]]], [".py-\\[0\\.18rem\\]", null, 4, [["padding-block", ".18rem"]]], [".py-\\[0\\.25rem\\]", null, 4, [["padding-block", ".25rem"]]], [".py-\\[0\\.28rem\\]", null, 4, [["padding-block", ".28rem"]]], [".py-\\[0\\.32rem\\]", null, 4, [["padding-block", ".32rem"]]], [".py-\\[0\\.35em\\]", null, 4, [["padding-block", ".35em"]]], [".py-\\[0\\.35rem\\]", null, 4, [["padding-block", ".35rem"]]], [".py-\\[0\\.42rem\\]", null, 4, [["padding-block", ".42rem"]]], [".py-\\[0\\.45rem\\]", null, 4, [["padding-block", ".45rem"]]], [".py-\\[0\\.55rem\\]", null, 4, [["padding-block", ".55rem"]]], [".py-\\[0\\.65rem\\]", null, 4, [["padding-block", ".65rem"]]], [".py-\\[2px\\]", null, 4, [["padding-block", "2px"]]], [".py-\\[3px\\]", null, 4, [["padding-block", "3px"]]], [".py-\\[6px\\]", null, 4, [["padding-block", "6px"]]], [".py-px", null, 4, [["padding-block", "1px"]]], [".pt-1", null, 4, [["padding-top", "var(--spacing)"]]], [".pt-2", null, 4, [["padding-top", "calc(var(--spacing) * 2)"]]], [".pt-2\\.5", null, 4, [["padding-top", "calc(var(--spacing) * 2.5)"]]], [".pt-3", null, 4, [["padding-top", "calc(var(--spacing) * 3)"]]], [".pt-4", null, 4, [["padding-top", "calc(var(--spacing) * 4)"]]], [".pt-5", null, 4, [["padding-top", "calc(var(--spacing) * 5)"]]], [".pt-\\[0\\.2rem\\]", null, 4, [["padding-top", ".2rem"]]], [".pt-\\[0\\.4rem\\]", null, 4, [["padding-top", ".4rem"]]], [".pt-\\[0\\.6rem\\]", null, 4, [["padding-top", ".6rem"]]], [".pt-\\[0\\.85rem\\]", null, 4, [["padding-top", ".85rem"]]], [".pt-\\[2px\\]", null, 4, [["padding-top", "2px"]]], [".pt-\\[12vh\\]", null, 4, [["padding-top", "12vh"]]], [".pt-\\[env\\(safe-area-inset-top\\)\\]", null, 4, [["padding-top", "env(safe-area-inset-top)"]]], [".pt-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-top\\)\\)\\]", null, 4, [["padding-top", "max(.5rem, env(safe-area-inset-top))"]]], [".pr-0\\.5", null, 4, [["padding-right", "calc(var(--spacing) * .5)"]]], [".pr-1", null, 4, [["padding-right", "var(--spacing)"]]], [".pr-1\\.5", null, 4, [["padding-right", "calc(var(--spacing) * 1.5)"]]], [".pr-2", null, 4, [["padding-right", "calc(var(--spacing) * 2)"]]], [".pr-3", null, 4, [["padding-right", "calc(var(--spacing) * 3)"]]], [".pr-12", null, 4, [["padding-right", "calc(var(--spacing) * 12)"]]], [".pr-\\[0\\.6rem\\]", null, 4, [["padding-right", ".6rem"]]], [".pr-\\[0\\.7rem\\]", null, 4, [["padding-right", ".7rem"]]], [".pr-\\[0\\.35rem\\]", null, 4, [["padding-right", ".35rem"]]], [".pr-\\[0\\.45rem\\]", null, 4, [["padding-right", ".45rem"]]], [".pr-\\[0\\.55rem\\]", null, 4, [["padding-right", ".55rem"]]], [".pr-\\[3px\\]", null, 4, [["padding-right", "3px"]]], [".pr-\\[env\\(safe-area-inset-right\\)\\]", null, 4, [["padding-right", "env(safe-area-inset-right)"]]], [".pr-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-right\\)\\)\\]", null, 4, [["padding-right", "max(.5rem, env(safe-area-inset-right))"]]], [".pb-1", null, 4, [["padding-bottom", "var(--spacing)"]]], [".pb-1\\.5", null, 4, [["padding-bottom", "calc(var(--spacing) * 1.5)"]]], [".pb-2", null, 4, [["padding-bottom", "calc(var(--spacing) * 2)"]]], [".pb-3", null, 4, [["padding-bottom", "calc(var(--spacing) * 3)"]]], [".pb-4", null, 4, [["padding-bottom", "calc(var(--spacing) * 4)"]]], [".pb-8", null, 4, [["padding-bottom", "calc(var(--spacing) * 8)"]]], [".pb-\\[0\\.3rem\\]", null, 4, [["padding-bottom", ".3rem"]]], [".pb-\\[0\\.4rem\\]", null, 4, [["padding-bottom", ".4rem"]]], [".pb-\\[0\\.25rem\\]", null, 4, [["padding-bottom", ".25rem"]]], [".pb-\\[0\\.55rem\\]", null, 4, [["padding-bottom", ".55rem"]]], [".pb-\\[1\\.4rem\\]", null, 4, [["padding-bottom", "1.4rem"]]], [".pb-\\[calc\\(1\\.5rem\\+env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "calc(1.5rem + env(safe-area-inset-bottom))"]]], [".pb-\\[calc\\(1rem\\+env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "calc(1rem + env(safe-area-inset-bottom))"]]], [".pb-\\[env\\(safe-area-inset-bottom\\)\\]", null, 4, [["padding-bottom", "env(safe-area-inset-bottom)"]]], [".pb-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "max(.5rem, env(safe-area-inset-bottom))"]]], [".pl-1", null, 4, [["padding-left", "var(--spacing)"]]], [".pl-2", null, 4, [["padding-left", "calc(var(--spacing) * 2)"]]], [".pl-3", null, 4, [["padding-left", "calc(var(--spacing) * 3)"]]], [".pl-4", null, 4, [["padding-left", "calc(var(--spacing) * 4)"]]], [".pl-5", null, 4, [["padding-left", "calc(var(--spacing) * 5)"]]], [".pl-6", null, 4, [["padding-left", "calc(var(--spacing) * 6)"]]], [".pl-\\[0\\.45rem\\]", null, 4, [["padding-left", ".45rem"]]], [".pl-\\[0\\.75rem\\]", null, 4, [["padding-left", ".75rem"]]], [".pl-\\[0\\.85rem\\]", null, 4, [["padding-left", ".85rem"]]], [".pl-\\[1\\.2rem\\]", null, 4, [["padding-left", "1.2rem"]]], [".pl-\\[1\\.55rem\\]", null, 4, [["padding-left", "1.55rem"]]], [".pl-\\[1\\.075rem\\]", null, 4, [["padding-left", "1.075rem"]]], [".pl-\\[1\\.525rem\\]", null, 4, [["padding-left", "1.525rem"]]], [".pl-\\[1\\.875rem\\]", null, 4, [["padding-left", "1.875rem"]]], [".pl-\\[85px\\]", null, 4, [["padding-left", "85px"]]], [".pl-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["padding-left", "max(.5rem, env(safe-area-inset-left))"]]], [".pl-\\[max\\(0\\.25rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["padding-left", "max(.25rem, env(safe-area-inset-left))"]]], [".text-center", null, 4, [["text-align", "center"]]], [".text-left", null, 4, [["text-align", "left"]]], [".text-right", null, 4, [["text-align", "right"]]], [".\\[font-family\\:inherit\\]", null, 4, [["font-family", "inherit"]]], [".\\[font-family\\:ui-monospace\\,SFMono-Regular\\,Menlo\\,monospace\\]", null, 4, [["font-family", "ui-monospace, SFMono-Regular, Menlo, monospace"]]], [".\\[font-family\\:var\\(--font-mono\\)\\], .font-mono", null, 4, [["font-family", "var(--font-mono)"]]], [".text-sm", null, 4, [["font-size", "var(--text-sm)"], ["line-height", "var(--tw-leading, var(--text-sm--line-height))"]]], [".text-xs", null, 4, [["font-size", "var(--text-xs)"], ["line-height", "var(--tw-leading, var(--text-xs--line-height))"]]], [".\\[font-size\\:inherit\\]", null, 4, [["font-size", "inherit"]]], [".text-\\[0\\.6rem\\]", null, 4, [["font-size", ".6rem"]]], [".text-\\[0\\.7rem\\]", null, 4, [["font-size", ".7rem"]]], [".text-\\[0\\.8em\\]", null, 4, [["font-size", ".8em"]]], [".text-\\[0\\.8rem\\]", null, 4, [["font-size", ".8rem"]]], [".text-\\[0\\.9em\\]", null, 4, [["font-size", ".9em"]]], [".text-\\[0\\.9rem\\]", null, 4, [["font-size", ".9rem"]]], [".text-\\[0\\.54rem\\]", null, 4, [["font-size", ".54rem"]]], [".text-\\[0\\.58rem\\]", null, 4, [["font-size", ".58rem"]]], [".text-\\[0\\.62rem\\]", null, 4, [["font-size", ".62rem"]]], [".text-\\[0\\.63rem\\]", null, 4, [["font-size", ".63rem"]]], [".text-\\[0\\.64rem\\]", null, 4, [["font-size", ".64rem"]]], [".text-\\[0\\.65rem\\]", null, 4, [["font-size", ".65rem"]]], [".text-\\[0\\.66rem\\]", null, 4, [["font-size", ".66rem"]]], [".text-\\[0\\.66rem\\]\\!", null, 4, [["font-size", ".66rem", 1]]], [".text-\\[0\\.68rem\\]", null, 4, [["font-size", ".68rem"]]], [".text-\\[0\\.72rem\\]", null, 4, [["font-size", ".72rem"]]], [".text-\\[0\\.74rem\\]", null, 4, [["font-size", ".74rem"]]], [".text-\\[0\\.75rem\\]", null, 4, [["font-size", ".75rem"]]], [".text-\\[0\\.76rem\\]", null, 4, [["font-size", ".76rem"]]], [".text-\\[0\\.77rem\\]", null, 4, [["font-size", ".77rem"]]], [".text-\\[0\\.78rem\\]", null, 4, [["font-size", ".78rem"]]], [".text-\\[0\\.82rem\\]", null, 4, [["font-size", ".82rem"]]], [".text-\\[0\\.83rem\\]", null, 4, [["font-size", ".83rem"]]], [".text-\\[0\\.85rem\\]", null, 4, [["font-size", ".85rem"]]], [".text-\\[0\\.88rem\\]", null, 4, [["font-size", ".88rem"]]], [".text-\\[0\\.92em\\]", null, 4, [["font-size", ".92em"]]], [".text-\\[0\\.95rem\\]", null, 4, [["font-size", ".95rem"]]], [".text-\\[0\\.875rem\\]", null, 4, [["font-size", ".875rem"]]], [".text-\\[1\\.1rem\\]", null, 4, [["font-size", "1.1rem"]]], [".text-\\[1\\.4em\\]", null, 4, [["font-size", "1.4em"]]], [".text-\\[1\\.6rem\\]", null, 4, [["font-size", "1.6rem"]]], [".text-\\[1\\.15rem\\]", null, 4, [["font-size", "1.15rem"]]], [".text-\\[1rem\\]", null, 4, [["font-size", "1rem"]]], [".text-\\[2\\.4rem\\]", null, 4, [["font-size", "2.4rem"]]], [".text-\\[9px\\]", null, 4, [["font-size", "9px"]]], [".text-\\[10px\\]", null, 4, [["font-size", "10px"]]], [".text-\\[11px\\]", null, 4, [["font-size", "11px"]]], [".text-\\[12\\.5px\\]", null, 4, [["font-size", "12.5px"]]], [".text-\\[12px\\]", null, 4, [["font-size", "12px"]]], [".text-\\[13px\\]", null, 4, [["font-size", "13px"]]], [".text-\\[14px\\]", null, 4, [["font-size", "14px"]]], [".text-\\[calc\\(0\\.95rem\\*var\\(--chat-font-scale\\,1\\)\\)\\]", null, 4, [["font-size", "calc(.95rem * var(--chat-font-scale, 1))"]]], [".text-\\[length\\:calc\\(13px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["font-size", "calc(13px * var(--zoom, 1))"]]], [".leading-4", null, 4, [["--tw-leading", "calc(var(--spacing) * 4)"], ["line-height", "calc(var(--spacing) * 4)"]]], [".leading-\\[1\\.1\\]", null, 4, [["--tw-leading", "1.1"], ["line-height", "1.1"]]], [".leading-\\[1\\.2\\]", null, 4, [["--tw-leading", "1.2"], ["line-height", "1.2"]]], [".leading-\\[1\\.3\\]", null, 4, [["--tw-leading", "1.3"], ["line-height", "1.3"]]], [".leading-\\[1\\.4\\]", null, 4, [["--tw-leading", "1.4"], ["line-height", "1.4"]]], [".leading-\\[1\\.5\\]", null, 4, [["--tw-leading", "1.5"], ["line-height", "1.5"]]], [".leading-\\[1\\.6\\]", null, 4, [["--tw-leading", "1.6"], ["line-height", "1.6"]]], [".leading-\\[1\\.45\\]", null, 4, [["--tw-leading", "1.45"], ["line-height", "1.45"]]], [".leading-\\[18px\\]", null, 4, [["--tw-leading", "18px"], ["line-height", "18px"]]], [".leading-none", null, 4, [["--tw-leading", "1"], ["line-height", "1"]]], [".leading-relaxed", null, 4, [["--tw-leading", "var(--leading-relaxed)"], ["line-height", "var(--leading-relaxed)"]]], [".leading-tight", null, 4, [["--tw-leading", "var(--leading-tight)"], ["line-height", "var(--leading-tight)"]]], [".\\[line-height\\:inherit\\]", null, 4, [["line-height", "inherit"]]], [".font-bold", null, 4, [["--tw-font-weight", "var(--font-weight-bold)"], ["font-weight", "var(--font-weight-bold)"]]], [".font-medium", null, 4, [["--tw-font-weight", "var(--font-weight-medium)"], ["font-weight", "var(--font-weight-medium)"]]], [".font-normal", null, 4, [["--tw-font-weight", "var(--font-weight-normal)"], ["font-weight", "var(--font-weight-normal)"]]], [".font-semibold", null, 4, [["--tw-font-weight", "var(--font-weight-semibold)"], ["font-weight", "var(--font-weight-semibold)"]]], [".\\[font-weight\\:inherit\\]", null, 4, [["font-weight", "inherit"]]], [".tracking-\\[-0\\.02em\\]", null, 4, [["--tw-tracking", "-.02em"], ["letter-spacing", "-.02em"]]], [".tracking-\\[0\\.03em\\]", null, 4, [["--tw-tracking", ".03em"], ["letter-spacing", ".03em"]]], [".tracking-\\[0\\.04em\\]", null, 4, [["--tw-tracking", ".04em"], ["letter-spacing", ".04em"]]], [".tracking-\\[0\\.06em\\]", null, 4, [["--tw-tracking", ".06em"], ["letter-spacing", ".06em"]]], [".tracking-\\[0\\.08em\\]", null, 4, [["--tw-tracking", ".08em"], ["letter-spacing", ".08em"]]], [".tracking-\\[0\\.09em\\]", null, 4, [["--tw-tracking", ".09em"], ["letter-spacing", ".09em"]]], [".tracking-\\[0\\.22em\\]", null, 4, [["--tw-tracking", ".22em"], ["letter-spacing", ".22em"]]], [".tracking-wide", null, 4, [["--tw-tracking", "var(--tracking-wide)"], ["letter-spacing", "var(--tracking-wide)"]]], [".\\[overflow-wrap\\:anywhere\\]", null, 4, [["overflow-wrap", "anywhere"]]], [".break-words", null, 4, [["overflow-wrap", "break-word"]]], [".\\[word-break\\:break-word\\]", null, 4, [["word-break", "break-word"]]], [".text-ellipsis", null, 4, [["text-overflow", "ellipsis"]]], [".whitespace-normal", null, 4, [["white-space", "normal"]]], [".whitespace-nowrap", null, 4, [["white-space", "nowrap"]]], [".whitespace-pre", null, 4, [["white-space", "pre"]]], [".whitespace-pre-wrap", null, 4, [["white-space", "pre-wrap"]]], [".\\[tab-size\\:2\\]", null, 4, [["tab-size", "2"]]], [".text-\\[color\\:var\\(--git-muted\\)\\]", null, 4, [["color", "var(--git-muted)"]]], [".text-\\[var\\(--subtext-0\\)\\]", null, 4, [["color", "var(--subtext-0)"]]], [".text-\\[var\\(--text\\)\\]", null, 4, [["color", "var(--text)"]]], [".text-accent", null, 4, [["color", "var(--accent)"]]], [".text-blue", null, 4, [["color", "var(--blue)"]]], [".text-current", null, 4, [["color", "currentColor"]]], [".text-fg", null, 4, [["color", "var(--text)"]]], [".text-green", null, 4, [["color", "var(--green)"]]], [".text-inherit", null, 4, [["color", "inherit"]]], [".text-mauve", null, 4, [["color", "var(--mauve)"]]], [".text-overlay-0", null, 4, [["color", "var(--overlay-0)"]]], [".text-overlay-1", null, 4, [["color", "var(--overlay-1)"]]], [".text-panel-bg", null, 4, [["color", "var(--panel-bg)"]]], [".text-peach", null, 4, [["color", "var(--peach)"]]], [".text-red", null, 4, [["color", "var(--red)"]]], [".text-red\\!", null, 4, [["color", "var(--red)", 1]]], [".text-subtext-0", null, 4, [["color", "var(--subtext-0)"]]], [".text-yellow", null, 4, [["color", "var(--yellow)"]]], [".capitalize", null, 4, [["text-transform", "capitalize"]]], [".uppercase", null, 4, [["text-transform", "uppercase"]]], [".italic", null, 4, [["font-style", "italic"]]], [".not-italic", null, 4, [["font-style", "normal"]]], [".tabular-nums", null, 4, [["--tw-numeric-spacing", "tabular-nums"], ["font-variant-numeric", "var(--tw-ordinal, ) var(--tw-slashed-zero, ) var(--tw-numeric-figure, ) var(--tw-numeric-spacing, ) var(--tw-numeric-fraction, )"]]], [".\\[font-variant-numeric\\:tabular-nums\\]", null, 4, [["font-variant-numeric", "tabular-nums"]]], [".line-through", null, 4, [["text-decoration-line", "line-through"]]], [".no-underline", null, 4, [["text-decoration-line", "none"]]], [".underline", null, 4, [["text-decoration-line", "underline"]]], [".underline-offset-2", null, 4, [["text-underline-offset", "2px"]]], [".opacity-0", null, 4, [["opacity", "0"]]], [".opacity-40", null, 4, [["opacity", ".4"]]], [".opacity-60", null, 4, [["opacity", ".6"]]], [".opacity-70", null, 4, [["opacity", ".7"]]], [".opacity-75", null, 4, [["opacity", ".75"]]], [".opacity-80", null, 4, [["opacity", ".8"]]], [".opacity-100", null, 4, [["opacity", "1"]]], [".opacity-\\[0\\.72\\]", null, 4, [["opacity", ".72"]]], [".shadow", null, 4, [["--tw-shadow", "0 1px 3px 0 var(--tw-shadow-color, #0000001a), 0 1px 2px -1px var(--tw-shadow-color, #0000001a)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_1px_4px_rgba\\(0\\,0\\,0\\,0\\.4\\)\\]", null, 4, [["--tw-shadow", "0 1px 4px var(--tw-shadow-color, #0006)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_2px_8px_rgba\\(0\\,0\\,0\\,0\\.4\\)\\]", null, 4, [["--tw-shadow", "0 2px 8px var(--tw-shadow-color, #0006)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_2px_8px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 2px 8px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_6px_20px_rgba\\(0\\,0\\,0\\,0\\.3\\)\\]", null, 4, [["--tw-shadow", "0 6px 20px var(--tw-shadow-color, #0000004d)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_24px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 8px 24px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_24px_rgba\\(0\\,0\\,0\\,0\\.45\\)\\]", null, 4, [["--tw-shadow", "0 8px 24px var(--tw-shadow-color, #00000073)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_32px_rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["--tw-shadow", "0 8px 32px var(--tw-shadow-color, #00000080)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_32px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 8px 32px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_12px_32px_rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["--tw-shadow", "0 12px 32px var(--tw-shadow-color, #00000080)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_16px_48px_rgba\\(0\\,0\\,0\\,0\\.55\\)\\]", null, 4, [["--tw-shadow", "0 16px 48px var(--tw-shadow-color, #0000008c)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[inset_0_0_24px_var\\(--accent\\)\\]", null, 4, [["--tw-shadow", "inset 0 0 24px var(--tw-shadow-color, var(--accent))"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-lg", null, 4, [["--tw-shadow", "0 10px 15px -3px var(--tw-shadow-color, #0000001a), 0 4px 6px -4px var(--tw-shadow-color, #0000001a)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".ring", null, 4, [["--tw-ring-shadow", "var(--tw-ring-inset, ) 0 0 0 calc(1px + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".\\[box-shadow\\:0_1px_2px_rgba\\(0\\,0\\,0\\,0\\.3\\)\\]", null, 4, [["box-shadow", "0 1px 2px #0000004d"]]], [".\\[box-shadow\\:0_4px_14px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["box-shadow", "0 4px 14px #00000059"]]], [".\\[box-shadow\\:none\\]", null, 4, [["box-shadow", "none"]]], [".\\[outline\\:none\\]", null, 4, [["outline", "none"]]], [".outline, .outline-1", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".outline-2", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "2px"]]], [".outline-accent", null, 4, [["outline-color", "var(--accent)"]]], [".blur", null, 4, [["--tw-blur", "blur(8px)"], ["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".\\!filter", null, 4, [["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )", 1]]], [".\\[filter\\:drop-shadow\\(0_6px_10px_rgba\\(0\\,0\\,0\\,0\\.45\\)\\)\\]", null, 4, [["filter", "drop-shadow(0 6px 10px #00000073)"]]], [".filter", null, 4, [["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".backdrop-blur-xl", null, 4, [["--tw-backdrop-blur", "blur(var(--blur-xl))"], ["-webkit-backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"], ["backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"]]], [".backdrop-saturate-150", null, 4, [["--tw-backdrop-saturate", "saturate(150%)"], ["-webkit-backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"], ["backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"]]], [".transition", null, 4, [["transition-property", "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from, --tw-gradient-via, --tw-gradient-to, opacity, box-shadow, transform, translate, scale, rotate, filter, -webkit-backdrop-filter, backdrop-filter, display, content-visibility, overlay, pointer-events"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".transition-\\[left\\,top\\,width\\,height\\]", null, 4, [["transition-property", "left, top, width, height"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".transition-opacity", null, 4, [["transition-property", "opacity"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".duration-150", null, 4, [["--tw-duration", ".15s"], ["transition-duration", ".15s"]]], [".ease-out", null, 4, [["--tw-ease", "var(--ease-out)"], ["transition-timing-function", "var(--ease-out)"]]], [".outline-none", null, 4, [["--tw-outline-style", "none"], ["outline-style", "none"]]], [".outline-solid", null, 4, [["--tw-outline-style", "solid"], ["outline-style", "solid"]]], [".select-none", null, 4, [["-webkit-user-select", "none"], ["user-select", "none"]]], [".select-text", null, 4, [["-webkit-user-select", "text"], ["user-select", "text"]]], [".\\[--panel-bg\\:var\\(--surface-dim\\)\\]", null, 4, [["--panel-bg", "var(--surface-dim)"]]], [".\\[--picker-bg\\:var\\(--surface-0\\)\\]", null, 4, [["--picker-bg", "var(--surface-0)"]]], [".\\[--radius\\:var\\(--radius-pane\\)\\]", null, 4, [["--radius", "var(--radius-pane)"]]], [".\\[--workspace-tools-bg\\:transparent\\]", null, 4, [["--workspace-tools-bg", "transparent"]]], [".\\[-webkit-box-orient\\:vertical\\]", null, 4, [["-webkit-box-orient", "vertical"]]], [".\\[-webkit-line-clamp\\:3\\]", null, 4, [["-webkit-line-clamp", "3"]]], [".\\[-webkit-touch-callout\\:none\\]", null, 4, [["-webkit-touch-callout", "none"]]], [".\\[background\\:none\\]", null, 4, [["background", "none"]]], [".\\[border-bottom\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-bottom", "1px solid var(--git-border)"]]], [".\\[border-right\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-right", "1px solid var(--git-border)"]]], [".\\[border-top\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-top", "1px solid var(--git-border)"]]], [".\\[border\\:0\\]", null, 4, [["border", "0"]]], [".\\[border\\:none\\]", null, 4, [["border", "none"]]], [".\\[font\\:1\\.15rem\\/1_var\\(--font-mono\\)\\]", null, 4, [["font", "1.15rem/1 var(--font-mono)"]]], [".\\[font\\:1rem\\/1\\.2_var\\(--font-mono\\)\\]", null, 4, [["font", "1rem/1.2 var(--font-mono)"]]], [".\\[font\\:inherit\\]", null, 4, [["font", "inherit"]]], [".\\[transition\\:background_0\\.1s_ease\\]", null, 4, [["transition", "background .1s"]]], [".\\[transition\\:background_0\\.12s_ease\\]", null, 4, [["transition", "background .12s"]]], [".\\[transition\\:background_0\\.15s_ease\\]", null, 4, [["transition", "background .15s"]]], [".\\[transition\\:color_0\\.1s_ease\\,background_0\\.1s_ease\\]", null, 4, [["transition", "color .1s, background .1s"]]], [".\\[transition\\:color_0\\.12s_ease\\,background_0\\.12s_ease\\]", null, 4, [["transition", "color .12s, background .12s"]]], [".\\[transition\\:color_0\\.15s_ease\\]", null, 4, [["transition", "color .15s"]]], [".\\[transition\\:opacity_0\\.12s_ease\\]", null, 4, [["transition", "opacity .12s"]]], [".\\[transition\\:transform_0\\.15s_ease\\,background_0\\.15s_ease\\]", null, 4, [["transition", "transform .15s, background .15s"]]], [".not-has-\\[\\[data-setting-row\\]\\]\\:hidden:not(:has([data-setting-row]))", null, 4, [["display", "none"]]], [".group-focus-within\\:flex:is(:where(.group):focus-within *)", null, 4, [["display", "flex"]]], [".group-focus-within\\/act\\:opacity-100:is(:where(.group\\/act):focus-within *), .group-focus-within\\/ph\\:opacity-100:is(:where(.group\\/ph):focus-within *)", null, 4, [["opacity", "1"]]], [".group-focus-within\\/row\\:opacity-0:is(:where(.group\\/row):focus-within *)", null, 4, [["opacity", "0"]]], [".group-focus-within\\/row\\:opacity-100:is(:where(.group\\/row):focus-within *)", null, 4, [["opacity", "1"]]], [".group-hover\\:flex:is(:where(.group):hover *)", null, 4, [["display", "flex"]]], [".group-hover\\:opacity-100:is(:where(.group):hover *), .group-hover\\/act\\:opacity-100:is(:where(.group\\/act):hover *), .group-hover\\/frow\\:opacity-100:is(:where(.group\\/frow):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/line\\:opacity-90:is(:where(.group\\/line):hover *)", null, 4, [["opacity", ".9"]]], [".group-hover\\/oh\\:opacity-100:is(:where(.group\\/oh):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/ph\\:text-fg:is(:where(.group\\/ph):hover *)", null, 4, [["color", "var(--text)"]]], [".group-hover\\/ph\\:opacity-100:is(:where(.group\\/ph):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/row\\:text-fg:is(:where(.group\\/row):hover *)", null, 4, [["color", "var(--text)"]]], [".group-hover\\/row\\:opacity-0:is(:where(.group\\/row):hover *)", null, 4, [["opacity", "0"]]], [".group-hover\\/row\\:opacity-100:is(:where(.group\\/row):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/submenu\\:block:is(:where(.group\\/submenu):hover *)", null, 4, [["display", "block"]]], [".group-hover\\/tab\\:opacity-0:is(:where(.group\\/tab):hover *)", null, 4, [["opacity", "0"]]], [".group-hover\\/tab\\:opacity-100:is(:where(.group\\/tab):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/ws\\:text-fg:is(:where(.group\\/ws):hover *)", null, 4, [["color", "var(--text)"]]], [".group-focus\\/tree\\:ring-1:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-shadow", "var(--tw-ring-inset, ) 0 0 0 calc(1px + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".group-focus\\/tree\\:ring-overlay-1:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-color", "var(--overlay-1)"]]], [".group-focus\\/tree\\:ring-inset:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-inset", "inset"]]], ['.group-aria-checked\\:\\[transform\\:translateX\\(1\\.1rem\\)\\]:is(:where(.group)[aria-checked="true"] *)', null, 4, [["transform", "translateX(1.1rem)"]]], ['.group-aria-checked\\:border-accent:is(:where(.group)[aria-checked="true"] *)', null, 4, [["border-color", "var(--accent)"]]], ['.group-aria-checked\\:bg-accent:is(:where(.group)[aria-checked="true"] *)', null, 4, [["background-color", "var(--accent)"]]], ['.group-aria-checked\\:bg-panel-bg:is(:where(.group)[aria-checked="true"] *)', null, 4, [["background-color", "var(--panel-bg)"]]], ['.group-aria-checked\\:text-accent:is(:where(.group)[aria-checked="true"] *), .group-aria-\\[checked\\=false\\]\\:text-accent:is(:where(.group)[aria-checked="false"] *)', null, 4, [["color", "var(--accent)"]]], [".placeholder\\:text-subtext-0::placeholder", null, 4, [["color", "var(--subtext-0)"]]], [".before\\:absolute:before", null, 4, [["content", "var(--tw-content)"], ["position", "absolute"]]], [".before\\:top-\\[calc\\(0\\.15rem-1px\\)\\]:before", null, 4, [["content", "var(--tw-content)"], ["top", "calc(.15rem - 1px)"]]], [".before\\:left-\\[calc\\(0\\.15rem-1px\\)\\]:before", null, 4, [["content", "var(--tw-content)"], ["left", "calc(.15rem - 1px)"]]], [".before\\:h-\\[0\\.95rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["height", ".95rem"]]], [".before\\:w-\\[0\\.95rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["width", ".95rem"]]], [".before\\:rounded-full:before", null, 4, [["content", "var(--tw-content)"], ["border-radius", "3.40282e38px"]]], [".before\\:bg-fg:before", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--text)"]]], [".before\\:content-\\[\\'\\'\\]:before", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".before\\:\\[transition\\:transform_0\\.12s_ease\\]:before", null, 4, [["content", "var(--tw-content)"], ["transition", "transform .12s"]]], [".after\\:absolute:after", null, 4, [["content", "var(--tw-content)"], ["position", "absolute"]]], [".after\\:inset-0:after", null, 4, [["content", "var(--tw-content)"], ["inset", "0"]]], [".after\\:inset-x-0:after", null, 4, [["content", "var(--tw-content)"], ["inset-inline", "0"]]], [".after\\:-inset-y-2:after", null, 4, [["content", "var(--tw-content)"], ["inset-block", "calc(var(--spacing) * -2)"]]], [".after\\:m-auto:after", null, 4, [["content", "var(--tw-content)"], ["margin", "auto"]]], [".after\\:h-8:after", null, 4, [["content", "var(--tw-content)"], ["height", "calc(var(--spacing) * 8)"]]], [".after\\:h-12:after", null, 4, [["content", "var(--tw-content)"], ["height", "calc(var(--spacing) * 12)"]]], [".after\\:h-\\[3px\\]:after", null, 4, [["content", "var(--tw-content)"], ["height", "3px"]]], [".after\\:w-8:after", null, 4, [["content", "var(--tw-content)"], ["width", "calc(var(--spacing) * 8)"]]], [".after\\:w-\\[3px\\]:after", null, 4, [["content", "var(--tw-content)"], ["width", "3px"]]], [".after\\:rounded-full:after", null, 4, [["content", "var(--tw-content)"], ["border-radius", "3.40282e38px"]]], [".after\\:bg-transparent:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "#0000"]]], [".after\\:content-\\[\\'\\'\\]:after", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".last\\:border-b-0:last-child", null, 4, [["border-bottom-style", "var(--tw-border-style)"], ["border-bottom-width", "0"]]], [".checked\\:border-accent:checked", null, 4, [["border-color", "var(--accent)"]]], [".checked\\:bg-accent:checked", null, 4, [["background-color", "var(--accent)"]]], [".checked\\:before\\:translate-x-\\[1rem\\]:checked:before", null, 4, [["content", "var(--tw-content)"], ["--tw-translate-x", "1rem"], ["translate", "var(--tw-translate-x) var(--tw-translate-y)"]]], [".checked\\:before\\:bg-panel-bg:checked:before", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--panel-bg)"]]], [".focus-within\\:bg-surface-1:focus-within", null, 4, [["background-color", "var(--surface-1)"]]], [".focus-within\\:outline:focus-within, .focus-within\\:outline-1:focus-within", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus-within\\:outline-fg:focus-within", null, 4, [["outline-color", "var(--text)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 12%,transparent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 15%,transparent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]:hover", null, 4, [["background-color", "var(--text)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--text) 10%,var(--panel-bg))"]]], [".hover\\:bg-\\[var\\(--surface-0\\)\\]:hover", null, 4, [["background-color", "var(--surface-0)"]]], [".hover\\:bg-accent:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-overlay-0:hover", null, 4, [["background-color", "var(--overlay-0)"]]], [".hover\\:bg-panel-bg:hover", null, 4, [["background-color", "var(--panel-bg)"]]], [".hover\\:bg-surface-0:hover", null, 4, [["background-color", "var(--surface-0)"]]], [".hover\\:bg-surface-1:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".hover\\:bg-transparent:hover", null, 4, [["background-color", "#0000"]]], [".hover\\:text-accent:hover", null, 4, [["color", "var(--accent)"]]], [".hover\\:text-fg:hover", null, 4, [["color", "var(--text)"]]], [".hover\\:text-inherit:hover", null, 4, [["color", "inherit"]]], [".hover\\:text-overlay-0:hover", null, 4, [["color", "var(--overlay-0)"]]], [".hover\\:text-panel-bg:hover", null, 4, [["color", "var(--panel-bg)"]]], [".hover\\:text-red:hover", null, 4, [["color", "var(--red)"]]], [".hover\\:text-subtext-0:hover", null, 4, [["color", "var(--subtext-0)"]]], [".hover\\:text-yellow:hover", null, 4, [["color", "var(--yellow)"]]], [".hover\\:underline:hover", null, 4, [["text-decoration-line", "underline"]]], [".hover\\:opacity-60:hover", null, 4, [["opacity", ".6"]]], [".hover\\:opacity-100\\!:hover", null, 4, [["opacity", "1", 1]]], [".hover\\:opacity-\\[0\\.85\\]:hover", null, 4, [["opacity", ".85"]]], [".hover\\:brightness-110:hover", null, 4, [["--tw-brightness", "brightness(110%)"], ["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".hover\\:\\[filter\\:brightness\\(1\\.08\\)\\]:hover", null, 4, [["filter", "brightness(1.08)"]]], [".hover\\:after\\:bg-overlay-1:hover:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--overlay-1)"]]], [".focus\\:\\[outline\\:1px_solid_var\\(--accent\\)\\]:focus", null, 4, [["outline", "1px solid var(--accent)"]]], [".focus\\:outline:focus, .focus\\:outline-1:focus", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus\\:outline-fg:focus", null, 4, [["outline-color", "var(--text)"]]], [".focus\\:outline-none:focus", null, 4, [["--tw-outline-style", "none"], ["outline-style", "none"]]], [".focus-visible\\:bg-accent:focus-visible", null, 4, [["background-color", "var(--accent)"]]], [".focus-visible\\:bg-surface-0:focus-visible", null, 4, [["background-color", "var(--surface-0)"]]], [".focus-visible\\:bg-surface-1:focus-visible", null, 4, [["background-color", "var(--surface-1)"]]], [".focus-visible\\:text-accent:focus-visible", null, 4, [["color", "var(--accent)"]]], [".focus-visible\\:text-fg:focus-visible", null, 4, [["color", "var(--text)"]]], [".focus-visible\\:text-panel-bg:focus-visible", null, 4, [["color", "var(--panel-bg)"]]], [".focus-visible\\:text-red:focus-visible", null, 4, [["color", "var(--red)"]]], [".focus-visible\\:text-yellow:focus-visible", null, 4, [["color", "var(--yellow)"]]], [".focus-visible\\:underline:focus-visible", null, 4, [["text-decoration-line", "underline"]]], [".focus-visible\\:opacity-100:focus-visible", null, 4, [["opacity", "1"]]], [".focus-visible\\:\\[outline\\:1px_solid_var\\(--accent\\)\\]:focus-visible", null, 4, [["outline", "1px solid var(--accent)"]]], [".focus-visible\\:\\[outline\\:1px_solid_var\\(--overlay-1\\)\\]:focus-visible", null, 4, [["outline", "1px solid var(--overlay-1)"]]], [".focus-visible\\:\\[outline\\:2px_solid_var\\(--accent\\)\\]:focus-visible", null, 4, [["outline", "2px solid var(--accent)"]]], [".focus-visible\\:outline:focus-visible, .focus-visible\\:outline-1:focus-visible", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus-visible\\:\\[outline-offset\\:-1px\\]:focus-visible", null, 4, [["outline-offset", "-1px"]]], [".focus-visible\\:\\[outline-offset\\:-2px\\]:focus-visible", null, 4, [["outline-offset", "-2px"]]], [".focus-visible\\:\\[outline-offset\\:2px\\]:focus-visible", null, 4, [["outline-offset", "2px"]]], [".focus-visible\\:outline-offset-1:focus-visible", null, 4, [["outline-offset", "1px"]]], [".focus-visible\\:outline-fg:focus-visible", null, 4, [["outline-color", "var(--text)"]]], [".focus-visible\\:after\\:bg-accent:focus-visible:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--accent)"]]], [".active\\:cursor-grabbing:active", null, 4, [["cursor", "grabbing"]]], [".active\\:bg-surface-1:active", null, 4, [["background-color", "var(--surface-1)"]]], [".active\\:text-fg:active", null, 4, [["color", "var(--text)"]]], [".active\\:after\\:bg-accent:active:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--accent)"]]], [".enabled\\:hover\\:bg-surface-1:enabled:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".enabled\\:hover\\:text-fg:enabled:hover", null, 4, [["color", "var(--text)"]]], [".disabled\\:cursor-default:disabled", null, 4, [["cursor", "default"]]], [".disabled\\:cursor-not-allowed:disabled", null, 4, [["cursor", "not-allowed"]]], [".disabled\\:cursor-not-allowed\\!:disabled", null, 4, [["cursor", "not-allowed", 1]]], [".disabled\\:cursor-wait:disabled", null, 4, [["cursor", "wait"]]], [".disabled\\:bg-transparent:disabled", null, 4, [["background-color", "#0000"]]], [".disabled\\:text-fg:disabled", null, 4, [["color", "var(--text)"]]], [".disabled\\:opacity-40:disabled", null, 4, [["opacity", ".4"]]], [".disabled\\:opacity-50:disabled", null, 4, [["opacity", ".5"]]], [".disabled\\:opacity-60:disabled", null, 4, [["opacity", ".6"]]], [".disabled\\:opacity-\\[0\\.45\\]:disabled", null, 4, [["opacity", ".45"]]], [".disabled\\:opacity-\\[0\\.55\\]:disabled", null, 4, [["opacity", ".55"]]], [":where(.app--mac-desktop) .in-\\[\\.app--mac-desktop\\]\\:pl-\\[84px\\]", null, 4, [["padding-left", "84px"]]], [".has-\\[\\:checked\\]\\:bg-surface-0:has(:checked)", null, 4, [["background-color", "var(--surface-0)"]]], [".has-\\[\\:checked\\]\\:text-fg:has(:checked)", null, 4, [["color", "var(--text)"]]], [".has-\\[\\:focus-visible\\]\\:bg-surface-0:has(:focus-visible)", null, 4, [["background-color", "var(--surface-0)"]]], ['.aria-disabled\\:cursor-not-allowed[aria-disabled="true"]', null, 4, [["cursor", "not-allowed"]]], ['.aria-disabled\\:opacity-40[aria-disabled="true"]', null, 4, [["opacity", ".4"]]], ['.aria-expanded\\:bg-surface-1[aria-expanded="true"]', null, 4, [["background-color", "var(--surface-1)"]]], ['.aria-expanded\\:opacity-100[aria-expanded="true"]', null, 4, [["opacity", "1"]]], [".motion-reduce\\:animate-none", ["(prefers-reduced-motion: reduce)"], 4, [["animation", "none"]]], [".max-\\[900px\\]\\:hidden", ["not all and (min-width: 900px)"], 4, [["display", "none"]]], [".max-\\[700px\\]\\:static", ["not all and (min-width: 700px)"], 4, [["position", "static"]]], [".max-\\[700px\\]\\:hidden", ["not all and (min-width: 700px)"], 4, [["display", "none"]]], [".max-\\[700px\\]\\:size-11", ["not all and (min-width: 700px)"], 4, [["width", "calc(var(--spacing) * 11)"], ["height", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:h-9", ["not all and (min-width: 700px)"], 4, [["height", "calc(var(--spacing) * 9)"]]], [".max-\\[700px\\]\\:h-12", ["not all and (min-width: 700px)"], 4, [["height", "calc(var(--spacing) * 12)"]]], [".max-\\[700px\\]\\:min-h-11", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:w-24", ["not all and (min-width: 700px)"], 4, [["width", "calc(var(--spacing) * 24)"]]], [".max-\\[700px\\]\\:min-w-11", ["not all and (min-width: 700px)"], 4, [["min-width", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:flex-1", ["not all and (min-width: 700px)"], 4, [["flex", "1"]]], [".max-\\[700px\\]\\:flex-\\[1_1_6rem\\]", ["not all and (min-width: 700px)"], 4, [["flex", "6rem"]]], [".max-\\[700px\\]\\:flex-\\[1_1_100\\%\\]", ["not all and (min-width: 700px)"], 4, [["flex", "100%"]]], [".max-\\[700px\\]\\:basis-56", ["not all and (min-width: 700px)"], 4, [["flex-basis", "calc(var(--spacing) * 56)"]]], [".max-\\[700px\\]\\:basis-full", ["not all and (min-width: 700px)"], 4, [["flex-basis", "100%"]]], [".max-\\[700px\\]\\:flex-wrap", ["not all and (min-width: 700px)"], 4, [["flex-wrap", "wrap"]]], [".max-\\[700px\\]\\:gap-y-2", ["not all and (min-width: 700px)"], 4, [["row-gap", "calc(var(--spacing) * 2)"]]], [".max-\\[700px\\]\\:bg-transparent", ["not all and (min-width: 700px)"], 4, [["background-color", "#0000"]]], [".min-\\[701px\\]\\:top-\\[10px\\]", ["(min-width: 701px)"], 4, [["top", "10px"]]], [".min-\\[701px\\]\\:top-\\[14px\\]", ["(min-width: 701px)"], 4, [["top", "14px"]]], [".min-\\[701px\\]\\:left-auto", ["(min-width: 701px)"], 4, [["left", "auto"]]], [".min-\\[701px\\]\\:my-\\[3px\\]", ["(min-width: 701px)"], 4, [["margin-block", "3px"]]], [".min-\\[701px\\]\\:block", ["(min-width: 701px)"], 4, [["display", "block"]]], [".min-\\[701px\\]\\:hidden", ["(min-width: 701px)"], 4, [["display", "none"]]], [".min-\\[701px\\]\\:min-h-6", ["(min-width: 701px)"], 4, [["min-height", "calc(var(--spacing) * 6)"]]], [".min-\\[701px\\]\\:min-h-7", ["(min-width: 701px)"], 4, [["min-height", "calc(var(--spacing) * 7)"]]], [".min-\\[701px\\]\\:w-7", ["(min-width: 701px)"], 4, [["width", "calc(var(--spacing) * 7)"]]], [".min-\\[701px\\]\\:w-80", ["(min-width: 701px)"], 4, [["width", "calc(var(--spacing) * 80)"]]], [".min-\\[701px\\]\\:rounded-ui", ["(min-width: 701px)"], 4, [["border-radius", "var(--radius)"]]], [".min-\\[701px\\]\\:px-4", ["(min-width: 701px)"], 4, [["padding-inline", "calc(var(--spacing) * 4)"]]], [".min-\\[701px\\]\\:py-0", ["(min-width: 701px)"], 4, [["padding-block", "0"]]], [".min-\\[701px\\]\\:pr-\\[3px\\]", ["(min-width: 701px)"], 4, [["padding-right", "3px"]]], [".min-\\[701px\\]\\:pl-\\[3px\\]", ["(min-width: 701px)"], 4, [["padding-left", "3px"]]], [".min-\\[701px\\]\\:pl-\\[11px\\]", ["(min-width: 701px)"], 4, [["padding-left", "11px"]]], [".min-\\[701px\\]\\:text-\\[12\\.5px\\]", ["(min-width: 701px)"], 4, [["font-size", "12.5px"]]], [".min-\\[701px\\]\\:text-\\[12px\\]", ["(min-width: 701px)"], 4, [["font-size", "12px"]]], [".min-\\[701px\\]\\:font-medium", ["(min-width: 701px)"], 4, [["--tw-font-weight", "var(--font-weight-medium)"], ["font-weight", "var(--font-weight-medium)"]]], [".min-\\[701px\\]\\:text-subtext-0", ["(min-width: 701px)"], 4, [["color", "var(--subtext-0)"]]], [".min-\\[900px\\]\\:inline", ["(min-width: 900px)"], 4, [["display", "inline"]]], [".\\@max-\\[600px\\]\\:h-\\[45\\%\\]", ["not (min-width: 600px)"], 4, [["height", "45%"]]], [".\\@max-\\[600px\\]\\:w-full", ["not (min-width: 600px)"], 4, [["width", "100%"]]], [".\\@max-\\[600px\\]\\:flex-col", ["not (min-width: 600px)"], 4, [["flex-direction", "column"]]], [".\\@max-\\[460px\\]\\:mx-1", ["not (min-width: 460px)"], 4, [["margin-inline", "var(--spacing)"]]], [".\\@max-\\[460px\\]\\:hidden", ["not (min-width: 460px)"], 4, [["display", "none"]]], [".\\@min-\\[461px\\]\\:flex", ["(min-width: 461px)"], 4, [["display", "flex"]]], [".pointer-coarse\\:opacity-100", ["(pointer: coarse)"], 4, [["opacity", "1"]]], [".max-\\[700px\\]\\:\\[\\&_button\\]\\:min-h-11 button", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".\\[\\&_pre\\]\\:m-\\[0\\.2rem_0_0\\.3rem_1\\.2rem\\] pre", null, 4, [["margin", ".2rem 0 .3rem 1.2rem"]]], [".\\[\\&_pre\\]\\:max-h-72 pre", null, 4, [["max-height", "calc(var(--spacing) * 72)"]]], [".\\[\\&_pre\\]\\:overflow-auto pre", null, 4, [["overflow", "auto"]]], [".\\[\\&_pre\\]\\:rounded-ui pre", null, 4, [["border-radius", "var(--radius)"]]], [".\\[\\&_pre\\]\\:bg-surface-0 pre", null, 4, [["background-color", "var(--surface-0)"]]], [".\\[\\&_pre\\]\\:p-2 pre", null, 4, [["padding", "calc(var(--spacing) * 2)"]]], [".\\[\\&_pre\\]\\:text-\\[0\\.78rem\\] pre", null, 4, [["font-size", ".78rem"]]], [".\\[\\&_pre\\]\\:\\[overflow-wrap\\:anywhere\\] pre", null, 4, [["overflow-wrap", "anywhere"]]], [".\\[\\&_pre\\]\\:whitespace-pre-wrap pre", null, 4, [["white-space", "pre-wrap"]]], [".\\[\\&_pre\\]\\:text-fg pre, .\\[\\&_strong\\]\\:text-fg strong", null, 4, [["color", "var(--text)"]]], [".\\[\\&_summary\\]\\:cursor-pointer summary", null, 4, [["cursor", "pointer"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:bg-surface-1:hover:not(:disabled)", null, 4, [["background-color", "var(--surface-1)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-accent:hover:not(:disabled)", null, 4, [["color", "var(--accent)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-fg:hover:not(:disabled)", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-red:hover:not(:disabled)", null, 4, [["color", "var(--red)"]]], [".\\[\\&\\:not\\(\\:has\\(\\[data-setting-row\\]\\)\\)\\>\\[data-none\\]\\]\\:block:not(:has([data-setting-row])) > [data-none]", null, 4, [["display", "block"]]], [".\\[\\&\\>\\*\\]\\:min-h-0 > *", null, 4, [["min-height", "0"]]], [".\\[\\&\\>\\*\\]\\:min-w-0 > *", null, 4, [["min-width", "0"]]], [".\\[\\&\\>\\*\\]\\:flex-1 > *", null, 4, [["flex", "1"]]], [".\\[\\&\\>\\*\\]\\:shrink-0 > *", null, 4, [["flex-shrink", "0"]]], [".\\[\\&\\>li\\]\\:text-\\[0\\.85rem\\] > li", null, 4, [["font-size", ".85rem"]]], [".\\[\\&\\>li\\]\\:leading-\\[1\\.5\\] > li", null, 4, [["--tw-leading", "1.5"], ["line-height", "1.5"]]], [".\\[\\&\\>li\\]\\:text-fg > li", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\>summary\\]\\:flex > summary", null, 4, [["display", "flex"]]], [".\\[\\&\\>summary\\]\\:cursor-pointer > summary", null, 4, [["cursor", "pointer"]]], [".\\[\\&\\>summary\\]\\:list-none > summary", null, 4, [["list-style-type", "none"]]], [".\\[\\&\\>summary\\]\\:items-center > summary", null, 4, [["align-items", "center"]]], [".\\[\\&\\>summary\\]\\:gap-\\[0\\.4rem\\] > summary", null, 4, [["gap", ".4rem"]]], [".\\[\\&\\>summary\\]\\:rounded-ui > summary", null, 4, [["border-radius", "var(--radius)"]]], [".\\[\\&\\>summary\\]\\:px-\\[0\\.4rem\\] > summary", null, 4, [["padding-inline", ".4rem"]]], [".\\[\\&\\>summary\\]\\:py-\\[0\\.25rem\\] > summary", null, 4, [["padding-block", ".25rem"]]], [".\\[\\&\\>summary\\]\\:select-none > summary", null, 4, [["-webkit-user-select", "none"], ["user-select", "none"]]], [".\\[\\&\\>summary\\]\\:before\\:inline-block > summary:before", null, 4, [["content", "var(--tw-content)"], ["display", "inline-block"]]], [".\\[\\&\\>summary\\]\\:before\\:size-\\[0\\.4rem\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["width", ".4rem"], ["height", ".4rem"]]], [".\\[\\&\\>summary\\]\\:before\\:shrink-0 > summary:before", null, 4, [["content", "var(--tw-content)"], ["flex-shrink", "0"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[transform\\:rotate\\(-45deg\\)\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transform", "rotate(-45deg)"]]], [".\\[\\&\\>summary\\]\\:before\\:content-\\[\\'\\'\\] > summary:before", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[border-bottom\\:1\\.3px_solid_currentColor\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["border-bottom", "1.3px solid"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[border-right\\:1\\.3px_solid_currentColor\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["border-right", "1.3px solid"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[transition\\:transform_0\\.15s_ease\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transition", "transform .15s"]]], [".\\[\\&\\>summary\\:hover\\]\\:bg-surface-1 > summary:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".\\[\\&\\>summary\\:hover\\]\\:text-fg > summary:hover", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\[open\\]\\>summary\\]\\:before\\:\\[transform\\:rotate\\(45deg\\)\\][open] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transform", "rotate(45deg)"]]], [".app--mobile .\\[\\.app--mobile_\\&\\]\\:min-h-11", null, 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".app--mobile .\\[\\.app--mobile_\\&\\]\\:min-h-\\[44px\\]", null, 4, [["min-height", "44px"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-h-11", ["(max-width: 460px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-h-\\[2\\.5rem\\]", ["(max-width: 460px)"], 4, [["min-height", "2.5rem"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-\\[1_1_100\\%\\]", ["(max-width: 460px)"], 4, [["flex", "100%"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:grid-cols-\\[1fr\\]", ["(max-width: 460px)"], 4, [["grid-template-columns", "1fr"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-col", ["(max-width: 460px)"], 4, [["flex-direction", "column"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:items-start", ["(max-width: 460px)"], 4, [["align-items", "flex-start"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:\\[border-right\\:none\\]", ["(max-width: 460px)"], 4, [["border-right", "none"]]], [".\\[\\@container\\(max-width\\:700px\\)\\]\\:ml-\\[5\\.2rem\\]", ["(max-width: 700px)"], 4, [["margin-left", "5.2rem"]]], [".\\[\\@container\\(max-width\\:700px\\)\\]\\:grid-cols-\\[2\\.1rem_2\\.1rem_0\\.8rem_minmax\\(0\\,1fr\\)\\]", ["(max-width: 700px)"], 4, [["grid-template-columns", "2.1rem 2.1rem .8rem minmax(0, 1fr)"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:static", ["(hover: none)"], 4, [["position", "static"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:bg-transparent", ["(hover: none)"], 4, [["background-color", "#0000"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:opacity-60", ["(hover: none)"], 4, [["opacity", ".6"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:opacity-100", ["(hover: none)"], 4, [["opacity", "1"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:h-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["height", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:min-h-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["min-height", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:w-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["width", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:min-w-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["min-width", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:px-\\[0\\.65rem\\]", ["(max-width: 700px)"], 4, [["padding-inline", ".65rem"]]], ["div:hover > .\\[div\\:hover\\>\\&\\]\\:opacity-100", null, 4, [["opacity", "1"]]], [":root", null, 1e3, [["color-scheme", "dark"], ["--scrollbar-size", "6px"], ["--accent", "#c8c8c8"], ["--panel-bg", "#161616"], ["--surface-0", "#262626"], ["--surface-1", "#333"], ["--surface-dim", "#1c1c1c"], ["--backdrop", "#050505"], ["--overlay-0", "#3a3a3a"], ["--overlay-1", "#9b9b9b"], ["--text", "#d8d8d8"], ["--subtext-0", "#9b9b9b"], ["--mauve", "#a993c9"], ["--green", "#7fb685"], ["--yellow", "#d3b46a"], ["--red", "#df8c8c"], ["--blue", "#7aa2d7"], ["--teal", "#7fb8b8"], ["--peach", "#d39a6a"], ["--bg", "var(--panel-bg)"], ["--surface", "var(--surface-0)"], ["--surface-alt", "var(--surface-1)"], ["--border", "var(--overlay-0)"], ["--muted", "var(--subtext-0)"], ["--danger", "var(--red)"], ["--radius", "8px"], ["--radius-pane", "8px"], ["accent-color", "var(--accent)"], ["--font-ui", '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'], ["--font-mono", `ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono",
    monospace`], ["font-family", "var(--font-ui)"]]], ["code, pre, kbd, samp", null, 1e3, [["font-family", "var(--font-mono)"]]], ["*", null, 1e3, [["box-sizing", "border-box"]]], ["html, body, #root", null, 1e3, [["height", "100%"], ["margin", "0"]]], ["html", null, 1e3, [["overscroll-behavior", "none"], ["--shell-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--shell-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--shell-bg", "color-mix(in srgb, var(--panel-bg) 86%, transparent)"]]], ["html", null, 1e3, [["--backdrop-bg", "var(--backdrop)"], ["--card-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--backdrop-bg", "var(--backdrop)"]]], ["html[data-glass]", null, 1e3, [["--backdrop-bg", "color-mix(in srgb, var(--backdrop) 86%, transparent)"]]], ["html[data-glass]", null, 1e3, [["--card-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--card-bg", "color-mix(in srgb, var(--panel-bg) 86%, transparent)"]]], ['body:has(.app--cards, .app--mobile), .app--cards .dock-area:has([data-testid="split-canvas"]:not([data-split="0"]))', null, 1e3, [["background", "var(--backdrop-bg)"]]], ["body", null, 1e3, [["background", "var(--shell-bg)"], ["color", "var(--text)"], ["overscroll-behavior", "none"], ["-webkit-tap-highlight-color", "transparent"], ["line-height", "1.3"]]], [".app", null, 1e3, [["flex-direction", "column"], ["height", "100dvh"], ["display", "flex"]]], [".app--mobile", null, 1e3, [["inset", "var(--visible-top, 0px) 0 auto 0"], ["height", "var(--visible-height, 100dvh)"], ["position", "fixed"]]], [".mobile-drawer-backdrop", null, 1e3, [["animation", ".15s ease-out mobile-fade"]]], [".mobile-drawer--left", null, 1e3, [["animation", ".2s cubic-bezier(.2, .8, .2, 1) mobile-slide-left"]]], [".mobile-drawer--right", null, 1e3, [["animation", ".2s cubic-bezier(.2, .8, .2, 1) mobile-slide-right"]]], [".mobile-sheet", null, 1e3, [["animation", ".22s cubic-bezier(.2, .8, .2, 1) mobile-rise"]]], [".mobile-drawer-backdrop, .mobile-drawer, .mobile-sheet", ["(prefers-reduced-motion: reduce)"], 1e3, [["animation", "none"]]], [".layout-drawer", null, 1e3, [["transform", "translateX(var(--float-hide, 0))"], ["transition", "transform .18s"]]], [".layout-drawer:hover, .layout-drawer:focus-within", null, 1e3, [["--float-hide", "0px"]]], [".dockview-theme-perch", null, 1e3, [["--dv-color-abyss-dark", "var(--panel-bg)"], ["--dv-color-abyss", "var(--surface-0)"], ["--dv-color-abyss-light", "var(--surface-1)"], ["--dv-color-abyss-lighter", "var(--overlay-0)"], ["--dv-color-abyss-accent", "var(--accent)"], ["--dv-color-abyss-primary-text", "var(--text)"], ["--dv-color-abyss-secondary-text", "var(--subtext-0)"], ["--dv-group-view-background-color", "var(--panel-bg)"], ["--dv-tabs-and-actions-container-background-color", "var(--surface-0)"], ["--dv-activegroup-visiblepanel-tab-background-color", "var(--panel-bg)"], ["--dv-activegroup-hiddenpanel-tab-background-color", "var(--surface-0)"], ["--dv-inactivegroup-visiblepanel-tab-background-color", "var(--panel-bg)"], ["--dv-inactivegroup-hiddenpanel-tab-background-color", "var(--surface-0)"], ["--dv-tab-divider-color", "var(--overlay-0)"], ["--dv-activegroup-visiblepanel-tab-color", "var(--text)"], ["--dv-activegroup-hiddenpanel-tab-color", "var(--subtext-0)"], ["--dv-inactivegroup-visiblepanel-tab-color", "var(--subtext-0)"], ["--dv-inactivegroup-hiddenpanel-tab-color", "var(--subtext-0)"], ["--dv-separator-border", "var(--overlay-0)"], ["--dv-paneview-header-border-color", "var(--overlay-0)"], ["--dv-tabs-and-actions-container-font-size", ".82rem"], ["--dv-tabs-and-actions-container-height", "2.1rem"]]], [".dockview-theme-perch .dv-tabs-and-actions-container", null, 1e3, [["z-index", "1"], ["position", "relative"]]], [".pane-tab", null, 1e3, [["align-items", "center"], ["width", "100%"], ["height", "100%"], ["display", "flex"]]], [".pane-tab__agent-badge", null, 1e3, [["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["flex-shrink", "0"], ["margin-right", ".4rem"], ["font-size", ".78em"]]], ['.pane-tab[data-testid="pane-tab-chat"] .dv-default-tab-action', null, 1e3, [["display", "none"]]], [".dockview-group-action", null, 1e3, [["border-radius", "var(--radius)"], ["width", "1.5rem"], ["height", "1.5rem"], ["color", "var(--subtext-0)"], ["cursor", "pointer"], ["background", "none"], ["border", "none"], ["justify-content", "center"], ["align-self", "center"], ["align-items", "center"], ["margin", "0 .15rem"], ["font-size", "1rem"], ["line-height", "1"], ["transition", "color .1s, background .1s"], ["display", "flex"]]], [".dockview-group-action:hover", null, 1e3, [["color", "var(--text)"], ["background", "var(--surface-1)"]]], [".dockview-theme-perch .dv-view-container > .dv-view:has(.dv-inactive-group)", ["(max-width: 700px)"], 1e3, [["display", "none"]]], [".dockview-theme-perch .dv-view-container > .dv-view:has(.dv-active-group)", ["(max-width: 700px)"], 1e3, [["width", "100%", 1], ["left", "0", 1]]], [".chat", null, 1e3, [["isolation", "isolate"], ["flex-direction", "column"], ["flex", "1"], ["height", "100%"], ["min-height", "0"], ["display", "flex"]]], [".message__markdown p", null, 1e3, [["margin", "0 0 .5em"]]], [".message__markdown p:last-child", null, 1e3, [["margin-bottom", "0"]]], [".message__markdown h1, .message__markdown h2, .message__markdown h3, .message__markdown h4", null, 1e3, [["margin", ".6em 0 .3em"], ["line-height", "1.25"]]], [".message__markdown h1", null, 1e3, [["font-size", "1.25em"]]], [".message__markdown h2", null, 1e3, [["font-size", "1.12em"]]], [".message__markdown h3", null, 1e3, [["font-size", "1em"]]], [".message__markdown > * + *", null, 1e3, [["margin-top", ".5em"]]], [".message__markdown table", null, 1e3, [["border-collapse", "separate"], ["border-spacing", "0"], ["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["max-width", "100%"], ["margin", ".5em 0"], ["font-size", ".92em"], ["display", "block"], ["overflow-x", "auto"]]], [".message__markdown th, .message__markdown td", null, 1e3, [["text-align", "left"], ["vertical-align", "top"], ["border-bottom", "1px solid var(--surface-1)"], ["padding", ".35em .75em"]]], [".message__markdown th", null, 1e3, [["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["background", "var(--surface-1)"], ["font-weight", "600"]]], [".message__markdown tbody tr:last-child td", null, 1e3, [["border-bottom", "0"]]], [".message__markdown tbody tr:hover td", null, 1e3, [["background", "var(--surface-1)"]]], [".md-code", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["overflow", "hidden"]]], [".md-code__bar", null, 1e3, [["color", "var(--subtext-0)"], ["background", "var(--surface-1)"], ["justify-content", "space-between"], ["align-items", "center"], ["padding", ".1rem .4rem .1rem .75rem"], ["font-size", ".75em"], ["display", "flex"]]], [".message__markdown .md-code pre", null, 1e3, [["background", "none"], ["border-radius", "0"], ["margin", "0"]]], [".hl-keyword", null, 1e3, [["color", "var(--mauve)"]]], [".hl-string", null, 1e3, [["color", "var(--green)"]]], [".hl-number", null, 1e3, [["color", "var(--peach)"]]], [".hl-function", null, 1e3, [["color", "var(--blue)"]]], [".hl-type", null, 1e3, [["color", "var(--yellow)"]]], [".hl-tag", null, 1e3, [["color", "var(--teal)"]]], [".hl-comment", null, 1e3, [["color", "var(--overlay-1)"], ["font-style", "italic"]]], [".message__markdown ul, .message__markdown ol", null, 1e3, [["margin", ".3em 0 .5em 1.3em"], ["padding", "0"]]], [".message__markdown li", null, 1e3, [["margin-bottom", ".2em"]]], [".message__markdown code", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", ".25rem"], ["padding", ".1em .35em"], ["font-family", "ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace"], ["font-size", ".88em"]]], [".message__markdown pre", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["margin", ".4em 0"], ["padding", ".6rem .75rem"], ["position", "relative"], ["overflow-x", "auto"]]], [".message__markdown pre code", null, 1e3, [["background", "none"], ["border", "none"], ["padding", "0"], ["font-size", ".85em"]]], [".message__markdown a", null, 1e3, [["color", "var(--accent)"], ["text-decoration", "underline"]]], [".message__markdown blockquote", null, 1e3, [["border-left", "3px solid var(--overlay-0)"], ["color", "var(--subtext-0)"], ["margin", ".4em 0"], ["padding", ".1em .6em"]]], [".message__markdown hr", null, 1e3, [["border", "none"], ["border-top", "1px solid var(--overlay-0)"], ["margin", ".75em 0"]]], [".file-markdown", null, 1e3, [["overflow-wrap", "anywhere"]]], [".file-markdown img", null, 1e3, [["max-width", "100%"]]], [".file-markdown table", null, 1e3, [["border-collapse", "collapse"], ["margin", ".4em 0"], ["display", "block"], ["overflow-x", "auto"]]], [".file-markdown th, .file-markdown td", null, 1e3, [["border", "1px solid var(--overlay-0)"], ["padding", ".2em .5em"]]], [".file-markdown .md-placeholder", null, 1e3, [["color", "var(--subtext-0)"], ["border", "1px dashed var(--overlay-0)"], ["border-radius", ".25rem"], ["padding", ".05em .35em"], ["font-size", ".9em"]]], [".terminal", null, 1e3, [["min-width", "0"], ["min-height", "0"], ["padding", "var(--terminal-padding, 0)"], ["opacity", "var(--terminal-opacity, 1)"], ["flex", "1"], ["display", "flex"], ["position", "relative"]]], [".terminal__surface", null, 1e3, [["flex", "1"], ["min-width", "0"], ["min-height", "0"], ["overflow", "hidden"]]], [".terminal__surface .xterm", null, 1e3, [["height", "100%"]]], [".terminal__surface .xterm:not(.allow-transparency) .xterm-viewport", null, 1e3, [["background-color", "#0000"]]], [".terminal__surface .xterm-scrollable-element", null, 1e3, [["position", "static", 1]]], [".terminal__surface .xterm-decoration-overview-ruler, .no-pane-scrollbars .terminal__surface .xterm-scrollable-element > .xterm-scrollbar", null, 1e3, [["display", "none"]]], [".terminal--persistent", null, 1e3, [["flex-direction", "column"]]], [".terminal__toolbar", null, 1e3, [["color", "var(--subtext-0)"], ["align-items", "center"], ["gap", ".5rem"], ["padding", ".25rem 1.5rem .25rem .5rem"], ["font-size", ".8rem"], ["display", "flex"]]], [".terminal__toolbar button", null, 1e3, [["border-radius", "var(--radius)"], ["min-height", "32px"], ["color", "var(--text)"], ["background", "var(--surface-0)"], ["border", "0"], ["padding", ".25rem .5rem"]]], [".terminal__toolbar--overlay", null, 1e3, [["z-index", "2"], ["border-radius", "var(--radius)"], ["background", "var(--surface-1)"], ["padding", ".2rem .3rem .2rem .6rem"], ["position", "absolute"], ["top", ".4rem"], ["right", ".9rem"], ["box-shadow", "0 2px 8px #00000040"]]], [".terminal__connection", null, 1e3, [["margin-right", "auto"]]], [".terminal__toolbar button:disabled", null, 1e3, [["opacity", ".5"]]], [".terminal__notice", null, 1e3, [["color", "var(--subtext-0)"], ["padding", ".75rem"], ["font-size", ".85rem"]]], [".app--mobile .terminal__toolbar button", null, 1e3, [["min-height", "44px"]]], [".app--mobile .terminal__connection", null, 1e3, [["display", "none"]]], [".app--mobile .terminal__toolbar", null, 1e3, [["padding-right", ".5rem"]]], [".terminal__exited", null, 1e3, [["background", "var(--surface-1)"], ["border-radius", "var(--radius)"], ["color", "var(--subtext-0)"], ["padding", ".35rem .75rem"], ["font-size", ".85rem"], ["position", "absolute"], ["bottom", ".75rem"], ["left", "50%"], ["transform", "translateX(-50%)"]]], [".terminal__exited--cli", null, 1e3, [["background", "var(--panel-bg)"], ["flex-direction", "column"], ["align-items", "center"], ["gap", ".6rem"], ["padding", ".9rem 1.1rem"], ["display", "flex"], ["top", "50%"], ["bottom", "auto"], ["transform", "translate(-50%, -50%)"], ["box-shadow", "0 6px 24px #00000059"]]], [".terminal__exited-actions", null, 1e3, [["gap", ".5rem"], ["display", "flex"]]], [".terminal__cli-error", null, 1e3, [["background", "var(--red)"], ["position", "absolute"], ["bottom", ".75rem"], ["left", "50%"], ["transform", "translateX(-50%)"]]], [".terminal__cli-error", null, 1e3, [["background", "color-mix(in srgb, var(--red) 20%, var(--panel-bg))"]]], [".terminal__cli-error", null, 1e3, [["border-radius", "var(--radius)"], ["color", "var(--red)"], ["text-align", "center"], ["white-space", "pre-wrap"], ["word-break", "break-word"], ["max-width", "90%"], ["padding", ".35rem .75rem"], ["font-size", ".85rem"]]], [".mobile-pane-shell__content > .chat, .mobile-pane-shell__content > .terminal, .mobile-pane-shell__content > .workspace-files, .mobile-pane-shell__content > .workspace-git", null, 1e3, [["flex", "1"], ["width", "100%"], ["min-width", "0"], ["height", "100%"], ["min-height", "0"]]], [".terminal__host", null, 1e3, [["width", "100%"], ["height", "100%"], ["overflow", "hidden"]]], [".workspace-git", null, 1e3, [["--git-border", "var(--overlay-0)"]]], [".workspace-git", null, 1e3, [["--git-border", "color-mix(in srgb, var(--overlay-0) 72%, transparent)"]]], [".workspace-git", null, 1e3, [["--git-muted", "var(--subtext-0)"], ["width", "100%"], ["min-width", "0"], ["height", "100%"], ["min-height", "0"], ["color", "var(--text)"], ["background", "var(--workspace-tools-bg, var(--panel-bg))"], ["flex-direction", "column"], ["font-size", ".78rem"], ["display", "flex"], ["position", "relative"], ["overflow", "hidden"], ["container-type", "inline-size"]]], [".workspace-git button, .workspace-git input, .workspace-git textarea", null, 1e3, [["font", "inherit"]]], [".workspace-git button", null, 1e3, [["cursor", "pointer"]]], ['.workspace-git button:focus-visible, .workspace-git input:focus-visible, .workspace-git textarea:focus-visible, .workspace-git [role="button"]:focus-visible', null, 1e3, [["outline", "2px solid var(--accent)"], ["outline-offset", "1px"]]], [".workspace-git__diff", null, 1e3, [["container-type", "inline-size"]]], [".workspace-git__line-comment-thread", null, 1e3, [["max-width", "max(0px, min(42rem, 100cqi - 6.9rem))"], ["position", "sticky"], ["left", "0"]]], [".workspace-git__comment-composer", null, 1e3, [["max-width", "max(0px, 100cqi - 1.4rem)"], ["position", "sticky"], ["left", "0"]]], [".workspace-git__line-comment-thread", ["(max-width: 700px)"], 1e3, [["max-width", "max(0px, 100cqi - 5.6rem)"]]], [".dockview-group-action--split-session", null, 1e3, [["font-size", "13px"]]], [".session-split-popover", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["background", "var(--surface-1)"], ["border-radius", "var(--radius)"], ["box-shadow", "0 8px 24px rgba(0, 0, 0, 0.45)"], ["padding", "4px"], ["font-size", "12.5px"], ["color", "var(--text)"], ["overflow", "hidden"]]], [".session-split-popover__header", null, 1e3, [["padding", "6px 8px 4px"], ["font-size", "11px"], ["text-transform", "uppercase"], ["letter-spacing", "0.04em"], ["color", "var(--subtext-0)"]]], [".session-split-popover__empty", null, 1e3, [["padding", "8px"], ["color", "var(--subtext-0)"]]], [".session-split-popover__list", null, 1e3, [["overflow-y", "auto"]]], [".session-split-popover__item", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["align-items", "flex-start"], ["gap", "1px"], ["width", "100%"], ["padding", "6px 8px"], ["border", "none"], ["border-radius", "4px"], ["background", "transparent"], ["color", "inherit"], ["text-align", "left"], ["cursor", "grab"]]], [".session-split-popover__item:hover", null, 1e3, [["background", "var(--surface-0)"]]], [".session-split-popover__item-title", null, 1e3, [["font-weight", "500"], ["white-space", "nowrap"], ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["max-width", "100%"]]], [".session-split-popover__item-cwd", null, 1e3, [["font-size", "11px"], ["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["max-width", "100%"]]], [".session-split-popover__item-badge", null, 1e3, [["align-self", "flex-end"], ["font-size", "10px"], ["color", "var(--accent)"], ["margin-top", "-14px"]]], [".inactive-session-pane", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["align-items", "center"], ["justify-content", "center"], ["gap", "10px"], ["height", "100%"], ["padding", "24px"], ["text-align", "center"], ["color", "var(--subtext-0)"]]], [".inactive-session-pane__title", null, 1e3, [["font-size", "14px"], ["font-weight", "500"], ["color", "var(--text)"]]], [".inactive-session-pane__cwd", null, 1e3, [["font-size", "12px"], ["color", "var(--subtext-0)"], ["word-break", "break-all"]]], [".inactive-session-pane__note", null, 1e3, [["font-size", "12px"], ["max-width", "320px"], ["line-height", "1.5"]]], [".inactive-session-pane__switch", null, 1e3, [["margin-top", "4px"], ["padding", "6px 14px"], ["border-radius", "var(--radius)"], ["border", "0"], ["background", "var(--surface-0)"], ["color", "var(--text)"], ["cursor", "pointer"], ["font-size", "12.5px"]]], [".inactive-session-pane__switch:hover", null, 1e3, [["background", "var(--surface-1)"]]]], skipped: { "@supports evaluated false": 2, "@keyframes": 9 }, digest: "a483240ad8889e33" };
//! The app's compiled stylesheet as a table (`build.mjs` writes it from Vite + Tailwind's output and bundles it as
//! `virtual:perch-css-table`), parsed once on first use.
const ml = globalThis[Symbol.for("perch.styleSheets")] ??= /* @__PURE__ */ new Map();
let rr = null;
function Qp() {
  return rr || (rr = fl.digest && ml.get(fl.digest) || new _v(fl), fl.digest && !ml.has(fl.digest) && (ml.size >= 4 && ml.delete(ml.keys().next().value), ml.set(fl.digest, rr)), rr);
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
qb((n, a) => Qp().readsStateAbove(n, a));
let da = yl.NoEventPriority;
function f1(n, a) {
  const r = /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)]);
  for (const s of r) {
    if (s === "children") continue;
    const i = n[s], c = a[s];
    if (!(i === c || typeof i == "function" && typeof c == "function") && !(s === "style" && i && c && typeof i == "object" && typeof c == "object" && [.../* @__PURE__ */ new Set([...Object.keys(i), ...Object.keys(c)])].every((u) => i[u] === c[u])))
      return !0;
  }
  return !1;
}
const m1 = (n) => !n.props.disabled && (/^(button|input|select|textarea)$/.test(n.tagName) || n.tagName === "a" && n.props.href != null || n.props.tabIndex != null);
function Em(n, a) {
  for (const r of Bb(a.dangerouslySetInnerHTML?.__html, n.ownerDocument) ?? []) n.appendChild(r);
  return n;
}
const Xp = {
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
  createInstance: (n, a, r) => Em(new oe(n, a, r.ownerDocument), a),
  createTextInstance: (n, a) => new ui(n),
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
  commitUpdate: (n, a, r, s) => {
    if (n.props = s, n.inline) for (const i of Object.keys(n.inline)) r.style?.[i] !== s.style?.[i] && delete n.inline[i];
    if (r.dangerouslySetInnerHTML?.__html !== s.dangerouslySetInnerHTML?.__html) {
      for (const i of [...n.childNodes]) n.removeChild(i);
      Em(n, s);
    }
    r.open !== s.open && delete n.opened, f1(r, s) && n.touch();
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
    da = n;
  },
  getCurrentUpdatePriority: () => da,
  resolveUpdatePriority: () => da !== yl.NoEventPriority ? da : yl.DefaultEventPriority,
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
let Ee = Cp(Xp), Nc = 0;
function Nm() {
  Ee.isAlreadyRendering() && (sv.unstable_recoverFromCut?.(), Ee = Cp(Xp), Nc += 1, da = yl.NoEventPriority);
}
const Er = (n, a, r = null) => Ee.createPortal(n, a, null, r), p1 = {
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
}, zm = (n, a) => ({
  files: n,
  items: n.map((r) => ({ kind: "file", type: r.type, getAsFile: () => r })),
  types: [...n.length ? ["Files"] : [], ...a ? ["text/plain"] : []],
  getData: (r) => /^text(\/plain)?$/i.test(r) ? a : ""
}), h1 = /* @__PURE__ */ new Set(["click", "dblclick", "mousedown", "mouseup"]), g1 = /* @__PURE__ */ new Set(["scroll", "mouseenter", "mouseleave", "pointerenter", "pointerleave"]), b1 = /* @__PURE__ */ new Set(["button", "input", "select", "textarea", "fieldset"]), v1 = (n) => {
  for (let a = n; a instanceof oe; a = a.parentNode) if (a.props.disabled && b1.has(a.tagName)) return !0;
  return !1;
};
class Tm {
  constructor(a, r, s) {
    Object.assign(this, { clientX: 0, clientY: 0, button: 0, buttons: 0, pointerType: "mouse", key: "", code: "", shiftKey: !1, metaKey: !1, ctrlKey: !1, altKey: !1, repeat: !1, isComposing: !1, keyCode: 0 }, r), this.type = a, this.target = s, this.currentTarget = null, this.defaultPrevented = !1, this.propagationStopped = !1, this.timeStamp = Date.now();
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
function sa(n, a, r) {
  a.currentTarget = n;
  for (const { type: s, listener: i, capture: c } of [...n.listeners ?? []])
    s === a.type && c === r && i.call(n, a);
  if (n instanceof oe) {
    const s = p1[a.type], i = s && n.props[r ? `${s}Capture` : s];
    typeof i == "function" && i(a);
  }
}
function Sk(n, a, r = {}) {
  const { document: s, window: i, globals: c } = Kb(n), d = new oe("div", { id: "root", style: r.container ?? {} }, s);
  s.body.appendChild(d);
  const u = [];
  let p = null;
  const b = () => [s, i].map((y) => y.listeners.map((x) => `${x.type}:${x.capture}`).sort().join(",")).join("|");
  let v = "";
  const h = {}, g = `m${Math.random().toString(36).slice(2, 10)}:`;
  let k = 0, N = -1;
  s.measureKey = (y) => g + y.id, s.stale = () => N !== k, s.computed = (y) => {
    if (!h.cascade || !h.top) return null;
    const x = [];
    for (let S = y; S instanceof oe && S !== s.body; S = S.parentNode) x.unshift(S);
    let z = h.top;
    for (const S of x) z = h.cascade.compute(S, z);
    return z.values;
  };
  const T = () => (k += 1, p = d1(s, n, Qp(), h, r.names), v = b(), n.render?.(p), p);
  Nm();
  const j = Nc, U = () => (Nm(), j === Nc), E = () => {
    U() && (Ee.flushPassiveEffects(), Ee.flushSyncWork(), b() !== v && (v = b(), p.document_events = Vp(s)));
  };
  s.afterCommit = T, s.chooseFiles = (y) => {
    y.props.disabled || Promise.resolve(s.perch?.pickFiles?.(!!y.props.multiple)).then((x) => {
      if (!(!x?.length || !U())) {
        y.picked = x;
        try {
          w.dispatch(y, "change", {});
        } finally {
          delete y.picked;
        }
      }
    }, (x) => {
      U() && n.error?.(x);
    });
  };
  const Q = (y) => {
    u.push(y), n.error?.(y);
  }, Y = Ee.createContainer(d, yl.ConcurrentRoot, null, !1, null, "", Q, Q, Q, null);
  Ee.updateContainerSync(H.createElement(a, r.props ?? {}), Y, null, null), Ee.flushSyncWork(), E();
  const L = (y) => {
    const x = (z) => {
      if (z.id === y) return z;
      for (const S of z.children) {
        const M = x(S);
        if (M) return M;
      }
      return null;
    };
    return x(s.documentElement);
  }, J = (y) => {
    if (!U()) return;
    const x = da;
    da = yl.DiscreteEventPriority;
    try {
      return y();
    } finally {
      da = x, Ee.flushSyncWork(), E();
    }
  }, w = {
    document: s,
    window: i,
    /** What `window`, `document` and `localStorage` read while this screen runs (`dom.mjs`'s `GLOBALS`). */
    globals: c,
    container: d,
    errors: u,
    /** The latest description (after the last commit or state change). */
    get description() {
      return p;
    },
    describe: T,
    /** Runs a DOM event of `type` at node `id`; false when the node is gone. */
    dispatch(y, x, z = {}) {
      const S = typeof y == "string" ? L(y) : y;
      if (!S || h1.has(x) && v1(S)) return !1;
      const M = new Tm(x, z, S), B = [];
      for (let D = S; D; D = g1.has(x) ? null : D.parentNode) B.push(D);
      const q = [...B, s, i];
      J(() => {
        for (let D = q.length - 1; D > 0 && !M.propagationStopped; D--) sa(q[D], M, !0);
        M.propagationStopped || (sa(S, M, !0), M.propagationStopped || sa(S, M, !1));
        for (let D = 1; D < q.length && !M.propagationStopped; D++) sa(q[D], M, !1);
      });
      const F = x === "click" && !M.defaultPrevented ? yc(S) : null;
      if (F && w.dispatch(F, "submit", {}), x === "click" && !M.defaultPrevented) {
        const D = S.closest?.("summary"), A = D?.parentElement;
        A?.tagName === "details" && A.children.find((K) => K.tagName === "summary") === D && (A.opened = !A.open, A.touch(), T());
      }
      if (x === "click" && !M.defaultPrevented)
        for (let D = S; D; D = D.parentNode) {
          if (D.tagName !== "a") continue;
          const A = D.props?.href;
          typeof A == "string" && /^https?:\/\/\S+$/.test(A) && n.openLink?.(A, M);
          break;
        }
      return !M.defaultPrevented;
    },
    /** A press outside an overlay, as the page's document and window hear it: `id` (else the body) is the event's
     * target, but only listeners on `document` and `window` run. The element's own handlers wait for its own press,
     * which follows (GPUI calls an outside listener first), so they run once. */
    dispatchOutside(y, x, z = {}) {
      const S = new Tm(x, z, (typeof y == "string" ? L(y) : y) ?? s.body);
      J(() => {
        sa(i, S, !0), S.propagationStopped || sa(s, S, !0), S.propagationStopped || sa(s, S, !1), S.propagationStopped || sa(i, S, !1);
      });
    },
    /** Whether the source listens for `type` on `window` or `document` (a page recording a key press does). */
    listensFor: (y) => [s, i].some((x) => x.listeners.some((z) => z.type === y)),
    /** A key pressed while the screen has the keyboard (`init`: the DOM's `key`, modifiers, `repeat`), at the
     * focused element. When nothing prevented it and that element is a text field, the key edits the field as a
     * browser would: a character is typed at the end (or replaces the text when all of it is selected), Backspace
     * deletes the last one, and the field gets `input` and `change` events with its new `value`. Returns whether the
     * source took the key (prevented it, or a field changed). */
    key(y) {
      const x = s.activeElement && s.activeElement !== s.body ? s.activeElement : s.body;
      if (!w.dispatch(x, "keydown", y)) return !0;
      const S = y.key === "Enter" && !y.isComposing ? yc(x, !0) : null;
      if (S)
        return w.dispatch(S, "submit", {}), !0;
      if (!Np(x) || x.props.disabled || x.props.readOnly) return !1;
      if ((y.ctrlKey || y.metaKey) && !y.altKey && !y.shiftKey && y.key.toLowerCase() === "a")
        return x.selectedAll = !0, !0;
      const M = (y.ctrlKey || y.metaKey) && !y.altKey && !y.shiftKey && y.key.toLowerCase() === "v", B = M ? s.perch?.pasteData?.() : null;
      if (M && !B) return !1;
      if (B && (!w.dispatch(x, "paste", { clipboardData: zm(B.files ?? [], B.text ?? "") }) || !B.text)) return !0;
      if (!B && (y.ctrlKey || y.metaKey)) return !1;
      const q = x.selectedAll;
      x.selectedAll = !1;
      const F = x.value, D = y.key === "Backspace" || q && y.key === "Delete", A = B ? x.tagName === "textarea" ? B.text : B.text.replace(/\r?\n/g, "") : [...y.key].length === 1 ? y.key : null, K = D ? q ? "" : F.slice(0, -1) : A !== null ? (q ? "" : F) + A : F;
      return K === F ? !1 : (x.value = K, w.dispatch(x, "input", { data: A ?? y.key }), w.dispatch(x, "change", {}), x.props.value !== void 0 && delete x.edit, x.touch(), T(), !0);
    },
    /** Files dropped from outside on node `id` (absolute `paths`): a `drop` event whose `dataTransfer` holds them as
     * `File`s (`perch.droppedFiles`). */
    drop(y, x) {
      const z = s.perch?.droppedFiles?.(x) ?? [];
      z.length && w.dispatch(y, "drop", { dataTransfer: zm(z, "") });
    },
    /** The id of the innermost element whose last known box (measured, or recorded at a press) holds the window
     * point (`x`, `y`), or null. A press outside an overlay reaches the document before the element beneath it is
     * pressed (GPUI calls an outside listener first), so this is how the document's press names its target. */
    targetAt(y, x) {
      let z = null, S = 1 / 0;
      const M = s.perch?.bounds, B = (F) => (F.measured && typeof M == "function" && s.measureKey ? M(s.measureKey(F)) : null) ?? F.bounds, q = (F) => {
        const D = B(F);
        D && D.width > 0 && D.height > 0 && y >= D.x && y < D.x + D.width && x >= D.y && x < D.y + D.height && D.width * D.height <= S && (z = F, S = D.width * D.height);
        for (const A of F.children ?? []) q(A);
      };
      return q(s.documentElement), z?.id ?? null;
    },
    /** The engine's box for node `id` (window coordinates, logical px), for `getBoundingClientRect`. */
    setBounds(y, x) {
      const z = L(y);
      z && (z.bounds = { x: x.x, y: x.y, width: x.width, height: x.height });
    },
    /** A click on a check box or radio button (`id`): the `click` event, then, unless the source prevented it, the
     * box ticked as a browser ticks it (a radio button only on), with `input` and `change` events. */
    toggle(y) {
      const x = L(y);
      if (!x || x.props.disabled || !w.dispatch(y, "click", { button: 0, detail: 1 })) return;
      const z = x.props.type === "radio";
      z && x.checked || (x.checked = z ? !0 : !x.checked, w.dispatch(y, "input", {}), w.dispatch(y, "change", {}), x.props.checked !== void 0 && delete x.ticked, x.touch(), T());
    },
    /** A left click as the engine reports one: press then release on the same node. */
    click(y, x = {}) {
      const z = { button: 0, buttons: 1, pointerType: "mouse", ...x };
      for (const S of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) w.dispatch(y, S, z);
    },
    /** The pointer entered (`on`) or left node `id` (one the description marks `track_hover`): its `:hover` state,
     * which a descendant's group variant reads. The element's own `hover:` styles are the engine's hover style. */
    /** Whether the pointer is over node `id`, as `hover` last said. */
    hovered: (y) => !!L(y)?.state.hover,
    hover(y, x) {
      const z = L(y);
      !z || z.state.hover === x || (z.state.hover = x, z.touchState(["hover"]), T());
    },
    focus(y) {
      const x = L(y);
      x && (J(() => {
        const z = s.activeElement;
        z && z !== x && z !== s.body && w.dispatch(z, "blur"), s.focus(x), w.dispatch(x, "focus");
      }), T());
    },
    /** The keyboard left the screen (a press on a terminal): its focused element loses the focus and gets `blur`, as
     * a page's field does when the focus moves out of it, so a field that ends on blur (a rename) ends. */
    blur() {
      const y = s.activeElement;
      !y || y === s.body || (J(() => {
        w.dispatch(y, "blur"), s.blur(y);
      }), T());
    },
    /** A press at node `id` that nothing prevented: the browser's default focuses the element pressed. Only an element
     * that listens for keys (`onKeyDown`) is focused, so a press elsewhere leaves the keyboard where it was; the focus
     * is not `:focus-visible`, as after a pointer press in a browser. */
    // ponytail: a browser focuses every focusable element pressed; here only one with its own key handler, so a
    // screen's ordinary buttons do not take the keyboard from a terminal.
    pressFocus(y) {
      let z = typeof y == "string" ? L(y) : y;
      for (; z && !(z instanceof oe && typeof z.props.onKeyDown == "function" && m1(z)); ) z = z.parentNode;
      !z || z === s.activeElement || (w.focus(z.id), z.state.pointerFocus = !0, z.touchState(["focus-visible"]), T());
    },
    /** The engine is drawing the latest description: the boxes measured in this frame's layout are the tree's.
     * Returns whether effects wait for that layout (`measured`); run them with `retry` once the frame is drawn. */
    drawing() {
      return N = k, s.retries.length > 0;
    },
    /** Runs the effects that waited for a fresh layout. */
    retry() {
      const y = s.retries.splice(0);
      for (const x of y) x();
    },
    /** Runs effects React has scheduled (the engine calls it after a frame). */
    flush: E,
    /** React was replaced since this tree was mounted (`fresh`): the tree is to be mounted again. */
    dead: () => !U(),
    update(y) {
      U() && (Ee.updateContainerSync(H.createElement(a, y ?? {}), Y, null, null), Ee.flushSyncWork(), E());
    },
    unmount() {
      U() && (Ee.updateContainerSync(null, Y, null, null), Ee.flushSyncWork(), Ee.flushPassiveEffects()), s.afterCommit = null, s.retries.length = 0, n.forgetBounds?.(g);
    }
  };
  return w;
}
//! `react-dom` for a screen on the native renderer: `createPortal` (into `document.body`, the overlay layer) and
//! `flushSync`. Nothing of the browser renderer.
const fi = (n) => Ee.flushSyncFromReconciler(n), y1 = { createPortal: Er, flushSync: fi }, Ek = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  createPortal: Er,
  default: y1,
  flushSync: fi
}, Symbol.toStringTag, { value: "Module" }));
function Zp(n) {
  var a, r, s = "";
  if (typeof n == "string" || typeof n == "number") s += n;
  else if (typeof n == "object") if (Array.isArray(n)) {
    var i = n.length;
    for (a = 0; a < i; a++) n[a] && (r = Zp(n[a])) && (s && (s += " "), s += r);
  } else for (r in n) n[r] && (s && (s += " "), s += r);
  return s;
}
function Jp() {
  for (var n, a, r = 0, s = "", i = arguments.length; r < i; r++) (n = arguments[r]) && (a = Zp(n)) && (s && (s += " "), s += a);
  return s;
}
const x1 = (n, a) => {
  const r = new Array(n.length + a.length);
  for (let s = 0; s < n.length; s++)
    r[s] = n[s];
  for (let s = 0; s < a.length; s++)
    r[n.length + s] = a[s];
  return r;
}, w1 = (n, a) => ({
  classGroupId: n,
  validator: a
}), $p = (n = /* @__PURE__ */ new Map(), a = null, r) => ({
  nextPart: n,
  validators: a,
  classGroupId: r
}), li = "-", Cm = [], _1 = "arbitrary..", k1 = (n) => {
  const a = E1(n), {
    conflictingClassGroups: r,
    conflictingClassGroupModifiers: s
  } = n;
  return {
    getClassGroupId: (d) => {
      if (d.startsWith("[") && d.endsWith("]"))
        return S1(d);
      const u = d.split(li), p = u[0] === "" && u.length > 1 ? 1 : 0;
      return Wp(u, p, a);
    },
    getConflictingClassGroupIds: (d, u) => {
      if (u) {
        const p = s[d], b = r[d];
        return p ? b ? x1(b, p) : p : b || Cm;
      }
      return r[d] || Cm;
    }
  };
}, Wp = (n, a, r) => {
  if (n.length - a === 0)
    return r.classGroupId;
  const i = n[a], c = r.nextPart.get(i);
  if (c) {
    const b = Wp(n, a + 1, c);
    if (b) return b;
  }
  const d = r.validators;
  if (d === null)
    return;
  const u = a === 0 ? n.join(li) : n.slice(a).join(li), p = d.length;
  for (let b = 0; b < p; b++) {
    const v = d[b];
    if (v.validator(u))
      return v.classGroupId;
  }
}, S1 = (n) => n.slice(1, -1).indexOf(":") === -1 ? void 0 : (() => {
  const a = n.slice(1, -1), r = a.indexOf(":"), s = a.slice(0, r);
  return s ? _1 + s : void 0;
})(), E1 = (n) => {
  const {
    theme: a,
    classGroups: r
  } = n;
  return N1(r, a);
}, N1 = (n, a) => {
  const r = $p();
  for (const s in n) {
    const i = n[s];
    Wc(i, r, s, a);
  }
  return r;
}, Wc = (n, a, r, s) => {
  const i = n.length;
  for (let c = 0; c < i; c++) {
    const d = n[c];
    z1(d, a, r, s);
  }
}, z1 = (n, a, r, s) => {
  if (typeof n == "string") {
    T1(n, a, r);
    return;
  }
  if (typeof n == "function") {
    C1(n, a, r, s);
    return;
  }
  M1(n, a, r, s);
}, T1 = (n, a, r) => {
  const s = n === "" ? a : Fp(a, n);
  s.classGroupId = r;
}, C1 = (n, a, r, s) => {
  if (j1(n)) {
    Wc(n(s), a, r, s);
    return;
  }
  a.validators === null && (a.validators = []), a.validators.push(w1(r, n));
}, M1 = (n, a, r, s) => {
  const i = Object.entries(n), c = i.length;
  for (let d = 0; d < c; d++) {
    const [u, p] = i[d];
    Wc(p, Fp(a, u), r, s);
  }
}, Fp = (n, a) => {
  let r = n;
  const s = a.split(li), i = s.length;
  for (let c = 0; c < i; c++) {
    const d = s[c];
    let u = r.nextPart.get(d);
    u || (u = $p(), r.nextPart.set(d, u)), r = u;
  }
  return r;
}, j1 = (n) => "isThemeGetter" in n && n.isThemeGetter === !0, A1 = (n) => {
  if (n < 1)
    return {
      get: () => {
      },
      set: () => {
      }
    };
  let a = 0, r = /* @__PURE__ */ Object.create(null), s = /* @__PURE__ */ Object.create(null);
  const i = (c, d) => {
    r[c] = d, a++, a > n && (a = 0, s = r, r = /* @__PURE__ */ Object.create(null));
  };
  return {
    get(c) {
      let d = r[c];
      if (d !== void 0)
        return d;
      if ((d = s[c]) !== void 0)
        return i(c, d), d;
    },
    set(c, d) {
      c in r ? r[c] = d : i(c, d);
    }
  };
}, zc = "!", Mm = ":", O1 = [], jm = (n, a, r, s, i) => ({
  modifiers: n,
  hasImportantModifier: a,
  baseClassName: r,
  maybePostfixModifierPosition: s,
  isExternal: i
}), R1 = (n) => {
  const {
    prefix: a,
    experimentalParseClassName: r
  } = n;
  let s = (i) => {
    const c = [];
    let d = 0, u = 0, p = 0, b;
    const v = i.length;
    for (let T = 0; T < v; T++) {
      const j = i[T];
      if (d === 0 && u === 0) {
        if (j === Mm) {
          c.push(i.slice(p, T)), p = T + 1;
          continue;
        }
        if (j === "/") {
          b = T;
          continue;
        }
      }
      j === "[" ? d++ : j === "]" ? d-- : j === "(" ? u++ : j === ")" && u--;
    }
    const h = c.length === 0 ? i : i.slice(p);
    let g = h, k = !1;
    h.endsWith(zc) ? (g = h.slice(0, -1), k = !0) : (
      /**
       * In Tailwind CSS v3 the important modifier was at the start of the base class name. This is still supported for legacy reasons.
       * @see https://github.com/dcastil/tailwind-merge/issues/513#issuecomment-2614029864
       */
      h.startsWith(zc) && (g = h.slice(1), k = !0)
    );
    const N = b && b > p ? b - p : void 0;
    return jm(c, k, g, N);
  };
  if (a) {
    const i = a + Mm, c = s;
    s = (d) => d.startsWith(i) ? c(d.slice(i.length)) : jm(O1, !1, d, void 0, !0);
  }
  if (r) {
    const i = s;
    s = (c) => r({
      className: c,
      parseClassName: i
    });
  }
  return s;
}, D1 = (n) => {
  const a = /* @__PURE__ */ new Map();
  return n.orderSensitiveModifiers.forEach((r, s) => {
    a.set(r, 1e6 + s);
  }), (r) => {
    const s = [];
    let i = [];
    for (let c = 0; c < r.length; c++) {
      const d = r[c], u = d[0] === "[", p = a.has(d);
      u || p ? (i.length > 0 && (i.sort(), s.push(...i), i = []), s.push(d)) : i.push(d);
    }
    return i.length > 0 && (i.sort(), s.push(...i)), s;
  };
}, B1 = (n) => ({
  cache: A1(n.cacheSize),
  parseClassName: R1(n),
  sortModifiers: D1(n),
  postfixLookupClassGroupIds: H1(n),
  ...k1(n)
}), H1 = (n) => {
  const a = /* @__PURE__ */ Object.create(null), r = n.postfixLookupClassGroups;
  if (r)
    for (let s = 0; s < r.length; s++)
      a[r[s]] = !0;
  return a;
}, U1 = /\s+/, q1 = (n, a) => {
  const {
    parseClassName: r,
    getClassGroupId: s,
    getConflictingClassGroupIds: i,
    sortModifiers: c,
    postfixLookupClassGroupIds: d
  } = a, u = [], p = n.trim().split(U1);
  let b = "";
  for (let v = p.length - 1; v >= 0; v -= 1) {
    const h = p[v], {
      isExternal: g,
      modifiers: k,
      hasImportantModifier: N,
      baseClassName: T,
      maybePostfixModifierPosition: j
    } = r(h);
    if (g) {
      b = h + (b.length > 0 ? " " + b : b);
      continue;
    }
    let U = !!j, E;
    if (U) {
      const w = T.substring(0, j);
      E = s(w);
      const y = E && d[E] ? s(T) : void 0;
      y && y !== E && (E = y, U = !1);
    } else
      E = s(T);
    if (!E) {
      if (!U) {
        b = h + (b.length > 0 ? " " + b : b);
        continue;
      }
      if (E = s(T), !E) {
        b = h + (b.length > 0 ? " " + b : b);
        continue;
      }
      U = !1;
    }
    const Q = k.length === 0 ? "" : k.length === 1 ? k[0] : c(k).join(":"), Y = N ? Q + zc : Q, L = Y + E;
    if (u.indexOf(L) > -1)
      continue;
    u.push(L);
    const J = i(E, U);
    for (let w = 0; w < J.length; ++w) {
      const y = J[w];
      u.push(Y + y);
    }
    b = h + (b.length > 0 ? " " + b : b);
  }
  return b;
}, L1 = (...n) => {
  let a = 0, r, s, i = "";
  for (; a < n.length; )
    (r = n[a++]) && (s = Ip(r)) && (i && (i += " "), i += s);
  return i;
}, Ip = (n) => {
  if (typeof n == "string")
    return n;
  let a, r = "";
  for (let s = 0; s < n.length; s++)
    n[s] && (a = Ip(n[s])) && (r && (r += " "), r += a);
  return r;
}, G1 = (n, ...a) => {
  let r, s, i, c;
  const d = (p) => {
    const b = a.reduce((v, h) => h(v), n());
    return r = B1(b), s = r.cache.get, i = r.cache.set, c = u, u(p);
  }, u = (p) => {
    const b = s(p);
    if (b)
      return b;
    const v = q1(p, r);
    return i(p, v), v;
  };
  return c = d, (...p) => c(L1(...p));
}, Y1 = [], se = (n) => {
  const a = (r) => r[n] || Y1;
  return a.isThemeGetter = !0, a.themeKey = n, a;
}, Pp = /^\[(?:(\w[\w-]*):)?(.+)\]$/i, th = /^\((?:(\w[\w-]*):)?(.+)\)$/i, K1 = /^\d+(?:\.\d+)?\/\d+(?:\.\d+)?$/, V1 = /^(\d+(\.\d+)?)?(xs|sm|md|lg|xl)$/, Q1 = /\d+(%|px|r?em|[sdl]?v([hwib]|min|max)|pt|pc|in|cm|mm|cap|ch|ex|r?lh|cq(w|h|i|b|min|max))|\b(calc|min|max|clamp)\(.+\)|^0$/, X1 = /^(rgba?|hsla?|hwb|(ok)?(lab|lch)|color-mix|color|light-dark)\(.+\)$/, Z1 = /^(inset_)?-?((\d+)?\.?(\d+)[a-z]+|0)_-?((\d+)?\.?(\d+)[a-z]+|0)/, J1 = /^(url|image|image-set|cross-fade|element|(repeating-)?(linear|radial|conic)-gradient)\(.+\)$/, ia = (n) => K1.test(n), St = (n) => !!n && !Number.isNaN(Number(n)), bn = (n) => !!n && Number.isInteger(Number(n)), lc = (n) => n.endsWith("%") && St(n.slice(0, -1)), qn = (n) => V1.test(n), eh = () => !0, $1 = (n) => (
  // `colorFunctionRegex` check is necessary because color functions can have percentages in them which which would be incorrectly classified as lengths.
  // For example, `hsl(0 0% 0%)` would be classified as a length without this check.
  // I could also use lookbehind assertion in `lengthUnitRegex` but that isn't supported widely enough.
  Q1.test(n) && !X1.test(n)
), Fc = () => !1, W1 = (n) => Z1.test(n), F1 = (n) => J1.test(n), I1 = (n) => !ot(n) && !ut(n), P1 = (n) => n.startsWith("@container") && (n[10] === "/" && n[11] !== void 0 || n[11] === "s" && n[16] !== void 0 && n.startsWith("-size/", 10) || n[11] === "n" && n[18] !== void 0 && n.startsWith("-normal/", 10)), ty = (n) => pa(n, lh, Fc), ot = (n) => Pp.test(n), Da = (n) => pa(n, rh, $1), Am = (n) => pa(n, oy, St), ey = (n) => pa(n, ih, eh), ny = (n) => pa(n, sh, Fc), Om = (n) => pa(n, nh, Fc), ay = (n) => pa(n, ah, F1), As = (n) => pa(n, oh, W1), ut = (n) => th.test(n), sr = (n) => Ua(n, rh), ly = (n) => Ua(n, sh), Rm = (n) => Ua(n, nh), ry = (n) => Ua(n, lh), sy = (n) => Ua(n, ah), Os = (n) => Ua(n, oh, !0), iy = (n) => Ua(n, ih, !0), pa = (n, a, r) => {
  const s = Pp.exec(n);
  return s ? s[1] ? a(s[1]) : r(s[2]) : !1;
}, Ua = (n, a, r = !1) => {
  const s = th.exec(n);
  return s ? s[1] ? a(s[1]) : r : !1;
}, nh = (n) => n === "position" || n === "percentage", ah = (n) => n === "image" || n === "url", lh = (n) => n === "length" || n === "size" || n === "bg-size", rh = (n) => n === "length", oy = (n) => n === "number", sh = (n) => n === "family-name", ih = (n) => n === "number" || n === "weight", oh = (n) => n === "shadow", cy = () => {
  const n = se("color"), a = se("font"), r = se("text"), s = se("font-weight"), i = se("tracking"), c = se("leading"), d = se("breakpoint"), u = se("container"), p = se("spacing"), b = se("radius"), v = se("shadow"), h = se("inset-shadow"), g = se("text-shadow"), k = se("drop-shadow"), N = se("blur"), T = se("perspective"), j = se("aspect"), U = se("ease"), E = se("animate"), Q = () => ["auto", "avoid", "all", "avoid-page", "page", "left", "right", "column"], Y = () => [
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
  ], L = () => [...Y(), ut, ot], J = () => ["auto", "hidden", "clip", "visible", "scroll"], w = () => ["auto", "contain", "none"], y = () => [ut, ot, p], x = () => [ia, "full", "auto", ...y()], z = () => [bn, "none", "subgrid", ut, ot], S = () => ["auto", {
    span: ["full", bn, ut, ot]
  }, bn, ut, ot], M = () => [bn, "auto", ut, ot], B = () => ["auto", "min", "max", "fr", ut, ot], q = () => ["start", "end", "center", "between", "around", "evenly", "stretch", "baseline", "center-safe", "end-safe"], F = () => ["start", "end", "center", "stretch", "center-safe", "end-safe"], D = () => ["auto", ...y()], A = () => [ia, "auto", "full", "dvw", "dvh", "lvw", "lvh", "svw", "svh", "min", "max", "fit", ...y()], K = () => [u, ia, "screen", "full", "dvw", "lvw", "svw", "min", "max", "fit", ...y()], P = () => [ia, "screen", "full", "lh", "dvh", "lvh", "svh", "min", "max", "fit", ...y()], X = () => [n, ut, ot], C = () => [...Y(), Rm, Om, {
    position: [ut, ot]
  }], Z = () => ["no-repeat", {
    repeat: ["", "x", "y", "space", "round"]
  }], I = () => ["auto", "cover", "contain", ry, ty, {
    size: [ut, ot]
  }], at = () => [lc, sr, Da], rt = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    "full",
    b,
    ut,
    ot
  ], ft = () => ["", St, sr, Da], kt = () => ["solid", "dashed", "dotted", "double"], Wt = () => ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"], bt = () => [St, lc, Rm, Om], cn = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    N,
    ut,
    ot
  ], un = () => ["none", St, ut, ot], Ne = () => ["none", St, ut, ot], ze = () => [St, ut, ot], Oe = () => [ia, "full", ...y()];
  return {
    cacheSize: 500,
    theme: {
      animate: ["spin", "ping", "pulse", "bounce"],
      aspect: ["video"],
      blur: [qn],
      breakpoint: [qn],
      color: [eh],
      container: [qn],
      "drop-shadow": [qn],
      ease: ["in", "out", "in-out"],
      font: [I1],
      "font-weight": ["thin", "extralight", "light", "normal", "medium", "semibold", "bold", "extrabold", "black"],
      "inset-shadow": [qn],
      leading: ["none", "tight", "snug", "normal", "relaxed", "loose"],
      perspective: ["dramatic", "near", "normal", "midrange", "distant", "none"],
      radius: [qn],
      shadow: [qn],
      spacing: ["px", St],
      text: [qn],
      "text-shadow": [qn],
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
        aspect: ["auto", "square", ia, ot, ut, j]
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
        "@container": ["", "normal", "size", ut, ot]
      }],
      /**
       * Container Name
       * @see https://tailwindcss.com/docs/responsive-design#named-containers
       */
      "container-named": [P1],
      /**
       * Columns
       * @see https://tailwindcss.com/docs/columns
       */
      columns: [{
        columns: [St, "auto", ot, ut, u]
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
        object: L()
      }],
      /**
       * Overflow
       * @see https://tailwindcss.com/docs/overflow
       */
      overflow: [{
        overflow: J()
      }],
      /**
       * Overflow X
       * @see https://tailwindcss.com/docs/overflow
       */
      "overflow-x": [{
        "overflow-x": J()
      }],
      /**
       * Overflow Y
       * @see https://tailwindcss.com/docs/overflow
       */
      "overflow-y": [{
        "overflow-y": J()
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
        z: [bn, "auto", ut, ot]
      }],
      // ------------------------
      // --- Flexbox and Grid ---
      // ------------------------
      /**
       * Flex Basis
       * @see https://tailwindcss.com/docs/flex-basis
       */
      basis: [{
        basis: [ia, "full", "auto", u, ...y()]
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
        flex: [St, ia, "auto", "initial", "none", ot]
      }],
      /**
       * Flex Grow
       * @see https://tailwindcss.com/docs/flex-grow
       */
      grow: [{
        grow: ["", St, ut, ot]
      }],
      /**
       * Flex Shrink
       * @see https://tailwindcss.com/docs/flex-shrink
       */
      shrink: [{
        shrink: ["", St, ut, ot]
      }],
      /**
       * Order
       * @see https://tailwindcss.com/docs/order
       */
      order: [{
        order: [bn, "first", "last", "none", ut, ot]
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
        col: S()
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
        "grid-rows": z()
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
        gap: y()
      }],
      /**
       * Gap X
       * @see https://tailwindcss.com/docs/gap
       */
      "gap-x": [{
        "gap-x": y()
      }],
      /**
       * Gap Y
       * @see https://tailwindcss.com/docs/gap
       */
      "gap-y": [{
        "gap-y": y()
      }],
      /**
       * Justify Content
       * @see https://tailwindcss.com/docs/justify-content
       */
      "justify-content": [{
        justify: [...q(), "normal"]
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
        content: ["normal", ...q()]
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
        "place-content": q()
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
        p: y()
      }],
      /**
       * Padding Inline
       * @see https://tailwindcss.com/docs/padding
       */
      px: [{
        px: y()
      }],
      /**
       * Padding Block
       * @see https://tailwindcss.com/docs/padding
       */
      py: [{
        py: y()
      }],
      /**
       * Padding Inline Start
       * @see https://tailwindcss.com/docs/padding
       */
      ps: [{
        ps: y()
      }],
      /**
       * Padding Inline End
       * @see https://tailwindcss.com/docs/padding
       */
      pe: [{
        pe: y()
      }],
      /**
       * Padding Block Start
       * @see https://tailwindcss.com/docs/padding
       */
      pbs: [{
        pbs: y()
      }],
      /**
       * Padding Block End
       * @see https://tailwindcss.com/docs/padding
       */
      pbe: [{
        pbe: y()
      }],
      /**
       * Padding Top
       * @see https://tailwindcss.com/docs/padding
       */
      pt: [{
        pt: y()
      }],
      /**
       * Padding Right
       * @see https://tailwindcss.com/docs/padding
       */
      pr: [{
        pr: y()
      }],
      /**
       * Padding Bottom
       * @see https://tailwindcss.com/docs/padding
       */
      pb: [{
        pb: y()
      }],
      /**
       * Padding Left
       * @see https://tailwindcss.com/docs/padding
       */
      pl: [{
        pl: y()
      }],
      /**
       * Margin
       * @see https://tailwindcss.com/docs/margin
       */
      m: [{
        m: D()
      }],
      /**
       * Margin Inline
       * @see https://tailwindcss.com/docs/margin
       */
      mx: [{
        mx: D()
      }],
      /**
       * Margin Block
       * @see https://tailwindcss.com/docs/margin
       */
      my: [{
        my: D()
      }],
      /**
       * Margin Inline Start
       * @see https://tailwindcss.com/docs/margin
       */
      ms: [{
        ms: D()
      }],
      /**
       * Margin Inline End
       * @see https://tailwindcss.com/docs/margin
       */
      me: [{
        me: D()
      }],
      /**
       * Margin Block Start
       * @see https://tailwindcss.com/docs/margin
       */
      mbs: [{
        mbs: D()
      }],
      /**
       * Margin Block End
       * @see https://tailwindcss.com/docs/margin
       */
      mbe: [{
        mbe: D()
      }],
      /**
       * Margin Top
       * @see https://tailwindcss.com/docs/margin
       */
      mt: [{
        mt: D()
      }],
      /**
       * Margin Right
       * @see https://tailwindcss.com/docs/margin
       */
      mr: [{
        mr: D()
      }],
      /**
       * Margin Bottom
       * @see https://tailwindcss.com/docs/margin
       */
      mb: [{
        mb: D()
      }],
      /**
       * Margin Left
       * @see https://tailwindcss.com/docs/margin
       */
      ml: [{
        ml: D()
      }],
      /**
       * Space Between X
       * @see https://tailwindcss.com/docs/margin#adding-space-between-children
       */
      "space-x": [{
        "space-x": y()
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
        "space-y": y()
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
        size: A()
      }],
      /**
       * Inline Size
       * @see https://tailwindcss.com/docs/inline-size
       */
      "inline-size": [{
        inline: ["auto", ...K()]
      }],
      /**
       * Min-Inline Size
       * @see https://tailwindcss.com/docs/min-inline-size
       */
      "min-inline-size": [{
        "min-inline": ["auto", ...K()]
      }],
      /**
       * Max-Inline Size
       * @see https://tailwindcss.com/docs/max-inline-size
       */
      "max-inline-size": [{
        "max-inline": ["none", ...K()]
      }],
      /**
       * Block Size
       * @see https://tailwindcss.com/docs/block-size
       */
      "block-size": [{
        block: ["auto", ...P()]
      }],
      /**
       * Min-Block Size
       * @see https://tailwindcss.com/docs/min-block-size
       */
      "min-block-size": [{
        "min-block": ["auto", ...P()]
      }],
      /**
       * Max-Block Size
       * @see https://tailwindcss.com/docs/max-block-size
       */
      "max-block-size": [{
        "max-block": ["none", ...P()]
      }],
      /**
       * Width
       * @see https://tailwindcss.com/docs/width
       */
      w: [{
        w: [u, "screen", ...A()]
      }],
      /**
       * Min-Width
       * @see https://tailwindcss.com/docs/min-width
       */
      "min-w": [{
        "min-w": [
          u,
          "screen",
          /** Deprecated. @see https://github.com/tailwindlabs/tailwindcss.com/issues/2027#issuecomment-2620152757 */
          "none",
          ...A()
        ]
      }],
      /**
       * Max-Width
       * @see https://tailwindcss.com/docs/max-width
       */
      "max-w": [{
        "max-w": [
          u,
          "screen",
          "none",
          /** Deprecated since Tailwind CSS v4.0.0. @see https://github.com/tailwindlabs/tailwindcss.com/issues/2027#issuecomment-2620152757 */
          "prose",
          /** Deprecated since Tailwind CSS v4.0.0. @see https://github.com/tailwindlabs/tailwindcss.com/issues/2027#issuecomment-2620152757 */
          {
            screen: [d]
          },
          ...A()
        ]
      }],
      /**
       * Height
       * @see https://tailwindcss.com/docs/height
       */
      h: [{
        h: ["screen", "lh", ...A()]
      }],
      /**
       * Min-Height
       * @see https://tailwindcss.com/docs/min-height
       */
      "min-h": [{
        "min-h": ["screen", "lh", "none", ...A()]
      }],
      /**
       * Max-Height
       * @see https://tailwindcss.com/docs/max-height
       */
      "max-h": [{
        "max-h": ["screen", "lh", "none", ...A()]
      }],
      // ------------------
      // --- Typography ---
      // ------------------
      /**
       * Font Size
       * @see https://tailwindcss.com/docs/font-size
       */
      "font-size": [{
        text: ["base", r, sr, Da]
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
        font: [s, iy, ey]
      }],
      /**
       * Font Stretch
       * @see https://tailwindcss.com/docs/font-stretch
       */
      "font-stretch": [{
        "font-stretch": ["ultra-condensed", "extra-condensed", "condensed", "semi-condensed", "normal", "semi-expanded", "expanded", "extra-expanded", "ultra-expanded", lc, ot]
      }],
      /**
       * Font Family
       * @see https://tailwindcss.com/docs/font-family
       */
      "font-family": [{
        font: [ly, ny, a]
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
        tracking: [i, ut, ot]
      }],
      /**
       * Line Clamp
       * @see https://tailwindcss.com/docs/line-clamp
       */
      "line-clamp": [{
        "line-clamp": [St, "none", ut, Am]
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
          ...y()
        ]
      }],
      /**
       * List Style Image
       * @see https://tailwindcss.com/docs/list-style-image
       */
      "list-image": [{
        "list-image": ["none", ut, ot]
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
        list: ["disc", "decimal", "none", ut, ot]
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
        placeholder: X()
      }],
      /**
       * Text Color
       * @see https://tailwindcss.com/docs/text-color
       */
      "text-color": [{
        text: X()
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
        decoration: [...kt(), "wavy"]
      }],
      /**
       * Text Decoration Thickness
       * @see https://tailwindcss.com/docs/text-decoration-thickness
       */
      "text-decoration-thickness": [{
        decoration: [St, "from-font", "auto", ut, Da]
      }],
      /**
       * Text Decoration Color
       * @see https://tailwindcss.com/docs/text-decoration-color
       */
      "text-decoration-color": [{
        decoration: X()
      }],
      /**
       * Text Underline Offset
       * @see https://tailwindcss.com/docs/text-underline-offset
       */
      "underline-offset": [{
        "underline-offset": [St, "auto", ut, ot]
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
        indent: y()
      }],
      /**
       * Tab Size
       * @see https://tailwindcss.com/docs/tab-size
       */
      "tab-size": [{
        tab: [bn, ut, ot]
      }],
      /**
       * Vertical Alignment
       * @see https://tailwindcss.com/docs/vertical-align
       */
      "vertical-align": [{
        align: ["baseline", "top", "middle", "bottom", "text-top", "text-bottom", "sub", "super", ut, ot]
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
        content: ["none", ut, ot]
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
        bg: C()
      }],
      /**
       * Background Repeat
       * @see https://tailwindcss.com/docs/background-repeat
       */
      "bg-repeat": [{
        bg: Z()
      }],
      /**
       * Background Size
       * @see https://tailwindcss.com/docs/background-size
       */
      "bg-size": [{
        bg: I()
      }],
      /**
       * Background Image
       * @see https://tailwindcss.com/docs/background-image
       */
      "bg-image": [{
        bg: ["none", {
          linear: [{
            to: ["t", "tr", "r", "br", "b", "bl", "l", "tl"]
          }, bn, ut, ot],
          radial: ["", ut, ot],
          conic: ["", bn, ut, ot]
        }, sy, ay]
      }],
      /**
       * Background Color
       * @see https://tailwindcss.com/docs/background-color
       */
      "bg-color": [{
        bg: X()
      }],
      /**
       * Gradient Color Stops From Position
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-from-pos": [{
        from: at()
      }],
      /**
       * Gradient Color Stops Via Position
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-via-pos": [{
        via: at()
      }],
      /**
       * Gradient Color Stops To Position
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-to-pos": [{
        to: at()
      }],
      /**
       * Gradient Color Stops From
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-from": [{
        from: X()
      }],
      /**
       * Gradient Color Stops Via
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-via": [{
        via: X()
      }],
      /**
       * Gradient Color Stops To
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-to": [{
        to: X()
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
        border: [...kt(), "hidden", "none"]
      }],
      /**
       * Divide Style
       * @see https://tailwindcss.com/docs/border-style#setting-the-divider-style
       */
      "divide-style": [{
        divide: [...kt(), "hidden", "none"]
      }],
      /**
       * Border Color
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color": [{
        border: X()
      }],
      /**
       * Border Color Inline
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-x": [{
        "border-x": X()
      }],
      /**
       * Border Color Block
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-y": [{
        "border-y": X()
      }],
      /**
       * Border Color Inline Start
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-s": [{
        "border-s": X()
      }],
      /**
       * Border Color Inline End
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-e": [{
        "border-e": X()
      }],
      /**
       * Border Color Block Start
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-bs": [{
        "border-bs": X()
      }],
      /**
       * Border Color Block End
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-be": [{
        "border-be": X()
      }],
      /**
       * Border Color Top
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-t": [{
        "border-t": X()
      }],
      /**
       * Border Color Right
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-r": [{
        "border-r": X()
      }],
      /**
       * Border Color Bottom
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-b": [{
        "border-b": X()
      }],
      /**
       * Border Color Left
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-l": [{
        "border-l": X()
      }],
      /**
       * Divide Color
       * @see https://tailwindcss.com/docs/divide-color
       */
      "divide-color": [{
        divide: X()
      }],
      /**
       * Outline Style
       * @see https://tailwindcss.com/docs/outline-style
       */
      "outline-style": [{
        outline: [...kt(), "none", "hidden"]
      }],
      /**
       * Outline Offset
       * @see https://tailwindcss.com/docs/outline-offset
       */
      "outline-offset": [{
        "outline-offset": [St, ut, ot]
      }],
      /**
       * Outline Width
       * @see https://tailwindcss.com/docs/outline-width
       */
      "outline-w": [{
        outline: ["", St, sr, Da]
      }],
      /**
       * Outline Color
       * @see https://tailwindcss.com/docs/outline-color
       */
      "outline-color": [{
        outline: X()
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
          Os,
          As
        ]
      }],
      /**
       * Box Shadow Color
       * @see https://tailwindcss.com/docs/box-shadow#setting-the-shadow-color
       */
      "shadow-color": [{
        shadow: X()
      }],
      /**
       * Inset Box Shadow
       * @see https://tailwindcss.com/docs/box-shadow#adding-an-inset-shadow
       */
      "inset-shadow": [{
        "inset-shadow": ["none", h, Os, As]
      }],
      /**
       * Inset Box Shadow Color
       * @see https://tailwindcss.com/docs/box-shadow#setting-the-inset-shadow-color
       */
      "inset-shadow-color": [{
        "inset-shadow": X()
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
        ring: X()
      }],
      /**
       * Ring Offset Width
       * @see https://v3.tailwindcss.com/docs/ring-offset-width
       * @deprecated since Tailwind CSS v4.0.0
       * @see https://github.com/tailwindlabs/tailwindcss/blob/v4.0.0/packages/tailwindcss/src/utilities.ts#L4158
       */
      "ring-offset-w": [{
        "ring-offset": [St, Da]
      }],
      /**
       * Ring Offset Color
       * @see https://v3.tailwindcss.com/docs/ring-offset-color
       * @deprecated since Tailwind CSS v4.0.0
       * @see https://github.com/tailwindlabs/tailwindcss/blob/v4.0.0/packages/tailwindcss/src/utilities.ts#L4158
       */
      "ring-offset-color": [{
        "ring-offset": X()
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
        "inset-ring": X()
      }],
      /**
       * Text Shadow
       * @see https://tailwindcss.com/docs/text-shadow
       */
      "text-shadow": [{
        "text-shadow": ["none", g, Os, As]
      }],
      /**
       * Text Shadow Color
       * @see https://tailwindcss.com/docs/text-shadow#setting-the-shadow-color
       */
      "text-shadow-color": [{
        "text-shadow": X()
      }],
      /**
       * Opacity
       * @see https://tailwindcss.com/docs/opacity
       */
      opacity: [{
        opacity: [St, ut, ot]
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
        "mask-linear": [St]
      }],
      "mask-image-linear-from-pos": [{
        "mask-linear-from": bt()
      }],
      "mask-image-linear-to-pos": [{
        "mask-linear-to": bt()
      }],
      "mask-image-linear-from-color": [{
        "mask-linear-from": X()
      }],
      "mask-image-linear-to-color": [{
        "mask-linear-to": X()
      }],
      "mask-image-t-from-pos": [{
        "mask-t-from": bt()
      }],
      "mask-image-t-to-pos": [{
        "mask-t-to": bt()
      }],
      "mask-image-t-from-color": [{
        "mask-t-from": X()
      }],
      "mask-image-t-to-color": [{
        "mask-t-to": X()
      }],
      "mask-image-r-from-pos": [{
        "mask-r-from": bt()
      }],
      "mask-image-r-to-pos": [{
        "mask-r-to": bt()
      }],
      "mask-image-r-from-color": [{
        "mask-r-from": X()
      }],
      "mask-image-r-to-color": [{
        "mask-r-to": X()
      }],
      "mask-image-b-from-pos": [{
        "mask-b-from": bt()
      }],
      "mask-image-b-to-pos": [{
        "mask-b-to": bt()
      }],
      "mask-image-b-from-color": [{
        "mask-b-from": X()
      }],
      "mask-image-b-to-color": [{
        "mask-b-to": X()
      }],
      "mask-image-l-from-pos": [{
        "mask-l-from": bt()
      }],
      "mask-image-l-to-pos": [{
        "mask-l-to": bt()
      }],
      "mask-image-l-from-color": [{
        "mask-l-from": X()
      }],
      "mask-image-l-to-color": [{
        "mask-l-to": X()
      }],
      "mask-image-x-from-pos": [{
        "mask-x-from": bt()
      }],
      "mask-image-x-to-pos": [{
        "mask-x-to": bt()
      }],
      "mask-image-x-from-color": [{
        "mask-x-from": X()
      }],
      "mask-image-x-to-color": [{
        "mask-x-to": X()
      }],
      "mask-image-y-from-pos": [{
        "mask-y-from": bt()
      }],
      "mask-image-y-to-pos": [{
        "mask-y-to": bt()
      }],
      "mask-image-y-from-color": [{
        "mask-y-from": X()
      }],
      "mask-image-y-to-color": [{
        "mask-y-to": X()
      }],
      "mask-image-radial": [{
        "mask-radial": [ut, ot]
      }],
      "mask-image-radial-from-pos": [{
        "mask-radial-from": bt()
      }],
      "mask-image-radial-to-pos": [{
        "mask-radial-to": bt()
      }],
      "mask-image-radial-from-color": [{
        "mask-radial-from": X()
      }],
      "mask-image-radial-to-color": [{
        "mask-radial-to": X()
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
        "mask-conic": [St]
      }],
      "mask-image-conic-from-pos": [{
        "mask-conic-from": bt()
      }],
      "mask-image-conic-to-pos": [{
        "mask-conic-to": bt()
      }],
      "mask-image-conic-from-color": [{
        "mask-conic-from": X()
      }],
      "mask-image-conic-to-color": [{
        "mask-conic-to": X()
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
        mask: C()
      }],
      /**
       * Mask Repeat
       * @see https://tailwindcss.com/docs/mask-repeat
       */
      "mask-repeat": [{
        mask: Z()
      }],
      /**
       * Mask Size
       * @see https://tailwindcss.com/docs/mask-size
       */
      "mask-size": [{
        mask: I()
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
        mask: ["none", ut, ot]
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
          ut,
          ot
        ]
      }],
      /**
       * Blur
       * @see https://tailwindcss.com/docs/blur
       */
      blur: [{
        blur: cn()
      }],
      /**
       * Brightness
       * @see https://tailwindcss.com/docs/brightness
       */
      brightness: [{
        brightness: [St, ut, ot]
      }],
      /**
       * Contrast
       * @see https://tailwindcss.com/docs/contrast
       */
      contrast: [{
        contrast: [St, ut, ot]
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
          Os,
          As
        ]
      }],
      /**
       * Drop Shadow Color
       * @see https://tailwindcss.com/docs/filter-drop-shadow#setting-the-shadow-color
       */
      "drop-shadow-color": [{
        "drop-shadow": X()
      }],
      /**
       * Grayscale
       * @see https://tailwindcss.com/docs/grayscale
       */
      grayscale: [{
        grayscale: ["", St, ut, ot]
      }],
      /**
       * Hue Rotate
       * @see https://tailwindcss.com/docs/hue-rotate
       */
      "hue-rotate": [{
        "hue-rotate": [St, ut, ot]
      }],
      /**
       * Invert
       * @see https://tailwindcss.com/docs/invert
       */
      invert: [{
        invert: ["", St, ut, ot]
      }],
      /**
       * Saturate
       * @see https://tailwindcss.com/docs/saturate
       */
      saturate: [{
        saturate: [St, ut, ot]
      }],
      /**
       * Sepia
       * @see https://tailwindcss.com/docs/sepia
       */
      sepia: [{
        sepia: ["", St, ut, ot]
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
          ut,
          ot
        ]
      }],
      /**
       * Backdrop Blur
       * @see https://tailwindcss.com/docs/backdrop-blur
       */
      "backdrop-blur": [{
        "backdrop-blur": cn()
      }],
      /**
       * Backdrop Brightness
       * @see https://tailwindcss.com/docs/backdrop-brightness
       */
      "backdrop-brightness": [{
        "backdrop-brightness": [St, ut, ot]
      }],
      /**
       * Backdrop Contrast
       * @see https://tailwindcss.com/docs/backdrop-contrast
       */
      "backdrop-contrast": [{
        "backdrop-contrast": [St, ut, ot]
      }],
      /**
       * Backdrop Grayscale
       * @see https://tailwindcss.com/docs/backdrop-grayscale
       */
      "backdrop-grayscale": [{
        "backdrop-grayscale": ["", St, ut, ot]
      }],
      /**
       * Backdrop Hue Rotate
       * @see https://tailwindcss.com/docs/backdrop-hue-rotate
       */
      "backdrop-hue-rotate": [{
        "backdrop-hue-rotate": [St, ut, ot]
      }],
      /**
       * Backdrop Invert
       * @see https://tailwindcss.com/docs/backdrop-invert
       */
      "backdrop-invert": [{
        "backdrop-invert": ["", St, ut, ot]
      }],
      /**
       * Backdrop Opacity
       * @see https://tailwindcss.com/docs/backdrop-opacity
       */
      "backdrop-opacity": [{
        "backdrop-opacity": [St, ut, ot]
      }],
      /**
       * Backdrop Saturate
       * @see https://tailwindcss.com/docs/backdrop-saturate
       */
      "backdrop-saturate": [{
        "backdrop-saturate": [St, ut, ot]
      }],
      /**
       * Backdrop Sepia
       * @see https://tailwindcss.com/docs/backdrop-sepia
       */
      "backdrop-sepia": [{
        "backdrop-sepia": ["", St, ut, ot]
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
        "border-spacing": y()
      }],
      /**
       * Border Spacing X
       * @see https://tailwindcss.com/docs/border-spacing
       */
      "border-spacing-x": [{
        "border-spacing-x": y()
      }],
      /**
       * Border Spacing Y
       * @see https://tailwindcss.com/docs/border-spacing
       */
      "border-spacing-y": [{
        "border-spacing-y": y()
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
        transition: ["", "all", "colors", "opacity", "shadow", "transform", "none", ut, ot]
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
        duration: [St, "initial", ut, ot]
      }],
      /**
       * Transition Timing Function
       * @see https://tailwindcss.com/docs/transition-timing-function
       */
      ease: [{
        ease: ["linear", "initial", U, ut, ot]
      }],
      /**
       * Transition Delay
       * @see https://tailwindcss.com/docs/transition-delay
       */
      delay: [{
        delay: [St, ut, ot]
      }],
      /**
       * Animation
       * @see https://tailwindcss.com/docs/animation
       */
      animate: [{
        animate: ["none", E, ut, ot]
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
        perspective: [T, ut, ot]
      }],
      /**
       * Perspective Origin
       * @see https://tailwindcss.com/docs/perspective-origin
       */
      "perspective-origin": [{
        "perspective-origin": L()
      }],
      /**
       * Rotate
       * @see https://tailwindcss.com/docs/rotate
       */
      rotate: [{
        rotate: un()
      }],
      /**
       * Rotate X
       * @see https://tailwindcss.com/docs/rotate
       */
      "rotate-x": [{
        "rotate-x": un()
      }],
      /**
       * Rotate Y
       * @see https://tailwindcss.com/docs/rotate
       */
      "rotate-y": [{
        "rotate-y": un()
      }],
      /**
       * Rotate Z
       * @see https://tailwindcss.com/docs/rotate
       */
      "rotate-z": [{
        "rotate-z": un()
      }],
      /**
       * Scale
       * @see https://tailwindcss.com/docs/scale
       */
      scale: [{
        scale: Ne()
      }],
      /**
       * Scale X
       * @see https://tailwindcss.com/docs/scale
       */
      "scale-x": [{
        "scale-x": Ne()
      }],
      /**
       * Scale Y
       * @see https://tailwindcss.com/docs/scale
       */
      "scale-y": [{
        "scale-y": Ne()
      }],
      /**
       * Scale Z
       * @see https://tailwindcss.com/docs/scale
       */
      "scale-z": [{
        "scale-z": Ne()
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
        skew: ze()
      }],
      /**
       * Skew X
       * @see https://tailwindcss.com/docs/skew
       */
      "skew-x": [{
        "skew-x": ze()
      }],
      /**
       * Skew Y
       * @see https://tailwindcss.com/docs/skew
       */
      "skew-y": [{
        "skew-y": ze()
      }],
      /**
       * Transform
       * @see https://tailwindcss.com/docs/transform
       */
      transform: [{
        transform: [ut, ot, "", "none", "gpu", "cpu"]
      }],
      /**
       * Transform Origin
       * @see https://tailwindcss.com/docs/transform-origin
       */
      "transform-origin": [{
        origin: L()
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
        translate: Oe()
      }],
      /**
       * Translate X
       * @see https://tailwindcss.com/docs/translate
       */
      "translate-x": [{
        "translate-x": Oe()
      }],
      /**
       * Translate Y
       * @see https://tailwindcss.com/docs/translate
       */
      "translate-y": [{
        "translate-y": Oe()
      }],
      /**
       * Translate Z
       * @see https://tailwindcss.com/docs/translate
       */
      "translate-z": [{
        "translate-z": Oe()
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
        zoom: [bn, ut, ot]
      }],
      // ---------------------
      // --- Interactivity ---
      // ---------------------
      /**
       * Accent Color
       * @see https://tailwindcss.com/docs/accent-color
       */
      accent: [{
        accent: X()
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
        caret: X()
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
        cursor: ["auto", "default", "pointer", "wait", "text", "move", "help", "not-allowed", "none", "context-menu", "progress", "cell", "crosshair", "vertical-text", "alias", "copy", "no-drop", "grab", "grabbing", "all-scroll", "col-resize", "row-resize", "n-resize", "e-resize", "s-resize", "w-resize", "ne-resize", "nw-resize", "se-resize", "sw-resize", "ew-resize", "ns-resize", "nesw-resize", "nwse-resize", "zoom-in", "zoom-out", ut, ot]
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
        "scrollbar-thumb": X()
      }],
      /**
       * Scrollbar Track Color
       * @see https://tailwindcss.com/docs/scrollbar-color
       */
      "scrollbar-track-color": [{
        "scrollbar-track": X()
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
        "scroll-m": y()
      }],
      /**
       * Scroll Margin Inline
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mx": [{
        "scroll-mx": y()
      }],
      /**
       * Scroll Margin Block
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-my": [{
        "scroll-my": y()
      }],
      /**
       * Scroll Margin Inline Start
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-ms": [{
        "scroll-ms": y()
      }],
      /**
       * Scroll Margin Inline End
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-me": [{
        "scroll-me": y()
      }],
      /**
       * Scroll Margin Block Start
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mbs": [{
        "scroll-mbs": y()
      }],
      /**
       * Scroll Margin Block End
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mbe": [{
        "scroll-mbe": y()
      }],
      /**
       * Scroll Margin Top
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mt": [{
        "scroll-mt": y()
      }],
      /**
       * Scroll Margin Right
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mr": [{
        "scroll-mr": y()
      }],
      /**
       * Scroll Margin Bottom
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mb": [{
        "scroll-mb": y()
      }],
      /**
       * Scroll Margin Left
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-ml": [{
        "scroll-ml": y()
      }],
      /**
       * Scroll Padding
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-p": [{
        "scroll-p": y()
      }],
      /**
       * Scroll Padding Inline
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-px": [{
        "scroll-px": y()
      }],
      /**
       * Scroll Padding Block
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-py": [{
        "scroll-py": y()
      }],
      /**
       * Scroll Padding Inline Start
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-ps": [{
        "scroll-ps": y()
      }],
      /**
       * Scroll Padding Inline End
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pe": [{
        "scroll-pe": y()
      }],
      /**
       * Scroll Padding Block Start
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pbs": [{
        "scroll-pbs": y()
      }],
      /**
       * Scroll Padding Block End
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pbe": [{
        "scroll-pbe": y()
      }],
      /**
       * Scroll Padding Top
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pt": [{
        "scroll-pt": y()
      }],
      /**
       * Scroll Padding Right
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pr": [{
        "scroll-pr": y()
      }],
      /**
       * Scroll Padding Bottom
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pb": [{
        "scroll-pb": y()
      }],
      /**
       * Scroll Padding Left
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pl": [{
        "scroll-pl": y()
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
        "will-change": ["auto", "scroll", "contents", "transform", ut, ot]
      }],
      // -----------
      // --- SVG ---
      // -----------
      /**
       * Fill
       * @see https://tailwindcss.com/docs/fill
       */
      fill: [{
        fill: ["none", ...X()]
      }],
      /**
       * Stroke Width
       * @see https://tailwindcss.com/docs/stroke-width
       */
      "stroke-w": [{
        stroke: [St, sr, Da, Am]
      }],
      /**
       * Stroke
       * @see https://tailwindcss.com/docs/stroke
       */
      stroke: [{
        stroke: ["none", ...X()]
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
}, uy = /* @__PURE__ */ G1(cy);
function Ct(...n) {
  return uy(Jp(n));
}
function dy(n, a, r) {
  return n.filter((s, i) => i !== a && (s.start + s.end) / 2 < r).length;
}
function fy(n, a, r, s) {
  const i = n.map(() => 0), c = n[a];
  if (!c) return i;
  const d = n[a + 1], u = n[a - 1], p = c.end - c.start + (d ? d.start - c.end : u ? c.start - u.end : 0);
  return n.forEach((b, v) => {
    a < r && v > a && v <= r ? i[v] = -p : r < a && v >= r && v < a && (i[v] = p);
  }), i[a] = Math.min(Math.max(s, n[0].start - c.start), n[n.length - 1].end - c.end), i;
}
const Dm = ["transform", "transition", "zIndex", "filter", "pointerEvents", "position"];
function my(n, a) {
  for (let r = n.parentElement; r; r = r.parentElement) {
    const s = getComputedStyle(r)[a === "x" ? "overflowX" : "overflowY"];
    if ((s === "auto" || s === "scroll") && (a === "x" ? r.scrollWidth > r.clientWidth : r.scrollHeight > r.clientHeight)) return r;
  }
  return null;
}
function py(n, a, r, s) {
  const i = n[a] ? my(n[a], r) : null, c = () => i ? r === "x" ? i.scrollLeft : i.scrollTop : 0, d = (j) => (r === "x" ? j.clientX : j.clientY) + c(), u = d(s), p = c(), b = n.map((j) => {
    const U = j.getBoundingClientRect();
    return r === "x" ? { start: U.left + p, end: U.right + p } : { start: U.top + p, end: U.bottom + p };
  }), v = n.map((j) => Dm.map((U) => j.style[U])), h = typeof matchMedia == "function" && matchMedia("(prefers-reduced-motion: reduce)").matches, g = r === "x" ? "translateX" : "translateY";
  let k = !1;
  const N = { to: a };
  n.forEach((j, U) => {
    if (j.style.pointerEvents = "none", U !== a) {
      h || (j.style.transition = "transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)");
      return;
    }
    getComputedStyle(j).position === "static" && (j.style.position = "relative"), j.style.zIndex = "30", j.style.filter = "drop-shadow(0 6px 10px rgba(0, 0, 0, 0.45))";
  });
  const T = (j, U) => {
    N.to = j, fy(b, a, j, U).forEach((E, Q) => {
      n[Q].style.transform = E ? `${g}(${E}px)` : "";
    });
  };
  return {
    from: a,
    get to() {
      return N.to;
    },
    slot: (j) => dy(b, a, d(j)),
    apply: (j, U) => {
      k || T(j, d(U) - u);
    },
    rest: () => {
      k || T(a, 0);
    },
    end: () => {
      k || (k = !0, n.forEach((j, U) => Dm.forEach((E, Q) => {
        j.style[E] = v[U][Q];
      })));
    }
  };
}
const hy = 5;
let rc = !1;
function gy(n, a) {
  if (n.button !== 0 || rc) return;
  const r = { clientX: n.clientX, clientY: n.clientY }, s = n.currentTarget, i = n.pointerId;
  let c = null, d, u = !1;
  const p = { cursor: document.body.style.cursor, userSelect: document.body.style.userSelect }, b = (N) => {
    if (u) return;
    u = !0, window.removeEventListener("pointermove", v), window.removeEventListener("pointerup", h), window.removeEventListener("pointercancel", g), window.removeEventListener("keydown", k, !0), window.removeEventListener("blur", g), s.removeEventListener("lostpointercapture", g);
    try {
      s.releasePointerCapture(i);
    } catch {
    }
    if (!c) return;
    rc = !1, document.body.style.cursor = p.cursor, document.body.style.userSelect = p.userSelect, c.end();
    const T = (j) => j.stopPropagation();
    window.addEventListener("click", T, { capture: !0, once: !0 }), setTimeout(() => window.removeEventListener("click", T, !0), 0), d?.(), a.onEnd(N, c);
  }, v = (N) => {
    if (!c) {
      if (Math.hypot(N.clientX - r.clientX, N.clientY - r.clientY) < hy) return;
      const T = a.items();
      c = py(T, a.from(T), a.axis, r), rc = !0, document.body.style.cursor = "grabbing", document.body.style.userSelect = "none";
      try {
        s.setPointerCapture(i);
      } catch {
      }
      s.addEventListener("lostpointercapture", g);
      const j = a.onStart?.();
      d = typeof j == "function" ? j : void 0;
    }
    a.onMove(N, c);
  }, h = () => b(!0), g = () => b(!1), k = (N) => {
    N.key === "Escape" && (N.stopPropagation(), b(!1));
  };
  window.addEventListener("pointermove", v), window.addEventListener("pointerup", h), window.addEventListener("pointercancel", g), window.addEventListener("keydown", k, !0), window.addEventListener("blur", g);
}
const ch = typeof navigator < "u" && /Mac/i.test(navigator.platform), ri = {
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
for (let n = 1; n <= 12; n++) ri[`f${n}`] = `F${n}`;
const by = Object.fromEntries(Object.entries(ri).map(([n, a]) => [a, n])), vy = {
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
function yy(n) {
  const a = /^Key([A-Z])$/.exec(n) ?? /^Digit(\d)$/.exec(n);
  return a ? a[1].toLowerCase() : by[n];
}
const Bm = /* @__PURE__ */ new Map();
function uh(n, a = ch) {
  const r = `${a}|${n}`, s = Bm.get(r);
  if (s) return s;
  const i = { cmd: !1, ctrl: !1, shift: !1, alt: !1, code: "" };
  for (const c of n.split("+"))
    if (c === "mod")
      a ? i.cmd = !0 : (i.ctrl = !0, i.shift = !0);
    else if (c === "cmd" || c === "ctrl" || c === "shift" || c === "alt") i[c] = !0;
    else if (/^[a-z]$/.test(c))
      i.code = `Key${c.toUpperCase()}`, i.letter = c;
    else if (/^[0-9]$/.test(c)) i.code = `Digit${c}`;
    else if (ri[c]) i.code = ri[c];
    else throw new Error(`unknown key "${c}" in "${n}"`);
  if (!i.code) throw new Error(`no key in "${n}"`);
  return Bm.set(r, i), i;
}
new Set(["cmd+q", "cmd+h", "cmd+alt+h", "cmd+m", "cmd+ctrl+f", "cmd+z", "cmd+shift+z", "cmd+x", "cmd+c", "cmd+v", "cmd+a"].map((n) => {
  const a = uh(n, !0);
  return [a.cmd && "cmd", a.ctrl && "ctrl", a.alt && "alt", a.shift && "shift", a.code].filter(Boolean).join("+");
}));
function xy(n, a = ch) {
  const r = uh(n, a), s = wy(yy(r.code) ?? "");
  return a ? `${r.ctrl ? "⌃" : ""}${r.alt ? "⌥" : ""}${r.shift ? "⇧" : ""}${r.cmd ? "⌘" : ""}${s}` : [r.ctrl && "Ctrl", r.alt && "Alt", r.shift && "Shift", s].filter(Boolean).join("+");
}
const wy = (n) => vy[n] ?? n.toUpperCase(), Hm = (n) => typeof n == "boolean" ? `${n}` : n === 0 ? "0" : n, Um = Jp, mi = (n, a) => (r) => {
  var s;
  if (a?.variants == null) return Um(n, r?.class, r?.className);
  const { variants: i, defaultVariants: c } = a, d = Object.keys(i).map((b) => {
    const v = r?.[b], h = c?.[b];
    if (v === null) return null;
    const g = Hm(v) || Hm(h);
    return i[b][g];
  }), u = r && Object.entries(r).reduce((b, v) => {
    let [h, g] = v;
    return g === void 0 || (b[h] = g), b;
  }, {}), p = a == null || (s = a.compoundVariants) === null || s === void 0 ? void 0 : s.reduce((b, v) => {
    let { class: h, className: g, ...k } = v;
    return Object.entries(k).every((N) => {
      let [T, j] = N;
      return Array.isArray(j) ? j.includes({
        ...c,
        ...u
      }[T]) : {
        ...c,
        ...u
      }[T] === j;
    }) ? [
      ...b,
      h,
      g
    ] : b;
  }, []);
  return Um(n, d, p, r?.class, r?.className);
}, _y = mi(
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
), ky = mi(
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
function Sy({ className: n, ...a } = {}) {
  return Ct(ky(a), n);
}
const dh = "shrink-0 cursor-pointer rounded-ui bg-transparent px-[0.2rem] py-[0.1rem] text-[0.8rem] leading-none text-subtext-0 [font-family:inherit] [border:none] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-accent", Nr = "cursor-pointer rounded-ui bg-transparent text-subtext-0 [border:0] [font-family:inherit] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg disabled:cursor-not-allowed disabled:opacity-40", Ey = mi(`${Nr} shrink-0 focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:-2px]`, {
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
function Ny({ className: n, ...a } = {}) {
  return Ct(Ey(a), n);
}
const zr = "overflow-hidden rounded-ui bg-surface-1 py-[0.3rem] shadow-[0_8px_24px_rgba(0,0,0,0.45)]", si = mi(
  "pane-context-menu__item block w-full cursor-pointer bg-transparent px-[0.9rem] py-[0.45rem] text-left text-[0.82rem] [border:none] [font-family:inherit] [transition:background_0.1s_ease] hover:bg-surface-0 disabled:cursor-not-allowed disabled:bg-transparent disabled:opacity-40",
  { variants: { danger: { true: "text-red", false: "text-fg" } }, defaultVariants: { danger: !1 } }
), zy = "my-1 h-px bg-overlay-0";
function Ty({ size: n = 14, className: a }) {
  return /* @__PURE__ */ R.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true", children: [
    /* @__PURE__ */ R.jsx("circle", { cx: "3.5", cy: "8", r: "1.1" }),
    /* @__PURE__ */ R.jsx("circle", { cx: "8", cy: "8", r: "1.1" }),
    /* @__PURE__ */ R.jsx("circle", { cx: "12.5", cy: "8", r: "1.1" })
  ] });
}
function Cy({ size: n = 16, className: a }) {
  return /* @__PURE__ */ R.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ R.jsx("path", { d: "M6.6 1.8h2.8l.4 1.6 1.1.6 1.5-.6 1.4 2.4-1.2 1.1v1.3l1.2 1.1-1.4 2.4-1.5-.6-1.1.6-.4 1.6H6.6l-.4-1.6-1.1-.6-1.5.6-1.4-2.4 1.2-1.1V7.3L2.2 6.2l1.4-2.4 1.5.6 1.1-.6z" }),
    /* @__PURE__ */ R.jsx("circle", { cx: "8", cy: "8", r: "2" })
  ] });
}
function My({ size: n = 14, className: a }) {
  return /* @__PURE__ */ R.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ R.jsx("path", { d: "M3.5 3.5l9 9M12.5 3.5l-9 9" }) });
}
function fh({ size: n = 14, className: a }) {
  return /* @__PURE__ */ R.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ R.jsx("path", { d: "M8 2.5v11M2.5 8h11" }) });
}
function jy({ size: n = 14, className: a }) {
  return /* @__PURE__ */ R.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ R.jsx("rect", { x: "5.5", y: "5.5", width: "8", height: "8", rx: "1.5" }),
    /* @__PURE__ */ R.jsx("path", { d: "M10.5 3.5V3A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" })
  ] });
}
function Ay({ size: n = 14, className: a }) {
  return /* @__PURE__ */ R.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ R.jsx("path", { d: "M3 8.5l3.2 3.2L13 4.5" }) });
}
const qm = {
  connected: "host-state--connected bg-accent",
  connecting: "host-state--connecting animate-host-pulse bg-yellow",
  error: "host-state--error bg-red",
  disabled: "host-state--disabled bg-subtext-0"
};
function Oy({ state: n, error: a }) {
  return /* @__PURE__ */ R.jsx(
    "span",
    {
      className: Ct("host-state inline-block h-2 w-2 shrink-0 rounded-[50%]", qm[n] ?? qm.disabled),
      title: n === "error" && a ? a : n
    }
  );
}
function Ry({ title: n, onClose: a, children: r, testId: s }) {
  return Er(
    /* @__PURE__ */ R.jsx(
      "div",
      {
        className: "fixed inset-0 z-[2100] flex items-center justify-center bg-[rgba(0,0,0,0.55)]",
        onMouseDown: (i) => {
          i.target === i.currentTarget && a();
        },
        onKeyDown: (i) => {
          i.key === "Escape" && a();
        },
        children: /* @__PURE__ */ R.jsxs(
          "div",
          {
            className: "grid max-h-[85vh] w-[min(30rem,92vw)] gap-[0.6rem] overflow-y-auto rounded-ui bg-panel-bg p-4 shadow-[0_8px_32px_rgba(0,0,0,0.5)]",
            role: "dialog",
            "aria-modal": "true",
            "aria-label": n,
            "data-testid": s,
            children: [
              /* @__PURE__ */ R.jsx("h2", { className: "m-0 text-[0.9rem] font-semibold text-fg", children: n }),
              r
            ]
          }
        )
      }
    ),
    document.body
  );
}
const Dy = ["claude", "codex", "pi", "omp"].map((n) => ({ value: n, label: n })), mh = "rounded-ui bg-surface-1 px-2 py-1 text-inherit [border:0] [font:inherit]", By = "Another view holds this terminal's input. Take control of the terminal to answer these.", Hy = "This bot is stopped. Start it to approve a task or deliver a message.";
function Uy(n) {
  return [n.projectId ? `in ${n.projectName ?? "a Project that is gone"}` : void 0, n.agent, n.model, n.effort ? `effort ${n.effort}` : void 0, n.worktree ? "own worktree" : void 0].filter(Boolean).join(" · ");
}
function qy(n) {
  return [n.fromProvider, n.fromLabel && `“${n.fromLabel}”`].filter(Boolean).join(" ") || "another session";
}
const Ly = { telegram: "Telegram", slack: "Slack", schedule: "Schedule", github: "GitHub", linear: "Linear", fake: "Test source" };
function Tc(n) {
  return [Ly[n.source] ?? n.source, n.senderName].filter(Boolean).join(" · ");
}
function Gy(n) {
  return n.task.trim().split(`
`)[0] || "Task";
}
function Yy(n) {
  return n.flatMap((a) => a.items.filter((r) => r.state === "pending").map((r) => ({ card: a, item: r })));
}
function Ky({ card: n, item: a, canAct: r, canCancel: s, back: i, run: c, here: d }) {
  const u = n.efforts ?? {}, [p, b] = H.useState(a.agent), [v, h] = H.useState(a.model ?? ""), [g, k] = H.useState(a.effort ?? ""), [N, T] = H.useState(a.worktree);
  return /* @__PURE__ */ R.jsxs("div", { className: "grid gap-2 text-[0.8rem]", "data-testid": "native-cli-suggestion-details", children: [
    /* @__PURE__ */ R.jsx("div", { className: "max-h-48 overflow-y-auto whitespace-pre-wrap rounded-ui bg-surface-0 p-2", "data-testid": "native-cli-suggestion-task", children: a.task }),
    /* @__PURE__ */ R.jsxs("div", { className: "flex flex-wrap items-center gap-2", "data-testid": "native-cli-suggestion-options-form", children: [
      /* @__PURE__ */ R.jsxs("label", { className: "flex items-center gap-1", children: [
        "Agent",
        /* @__PURE__ */ R.jsx(Uc, { value: p, ariaLabel: "Agent", testId: "native-cli-suggestion-agent", onChange: b, options: Dy })
      ] }),
      /* @__PURE__ */ R.jsxs("label", { className: "flex items-center gap-1", children: [
        "Model",
        /* @__PURE__ */ R.jsx("input", { type: "text", value: v, placeholder: "the agent's default", "aria-label": "Model", "data-testid": "native-cli-suggestion-model", onChange: (j) => h(j.target.value), className: Ct(mh, "w-40") })
      ] }),
      u[p] ? /* @__PURE__ */ R.jsxs("label", { className: "flex items-center gap-1", children: [
        "Effort",
        /* @__PURE__ */ R.jsx(
          Uc,
          {
            value: u[p].includes(g) ? g : "",
            ariaLabel: "Effort",
            testId: "native-cli-suggestion-effort",
            onChange: k,
            options: [{ value: "", label: "the agent's default" }, ...u[p].map((j) => ({ value: j, label: j }))]
          }
        )
      ] }) : /* @__PURE__ */ R.jsxs("span", { className: "text-subtext-0", "data-testid": "native-cli-suggestion-no-effort", children: [
        p,
        " has no effort setting"
      ] }),
      /* @__PURE__ */ R.jsxs("label", { className: "flex items-center gap-1", children: [
        /* @__PURE__ */ R.jsx("input", { type: "checkbox", checked: N, "aria-label": "Own git worktree", "data-testid": "native-cli-suggestion-worktree", onChange: (j) => T(j.target.checked) }),
        "Own worktree"
      ] })
    ] }),
    /* @__PURE__ */ R.jsxs("div", { className: "flex justify-end gap-2", children: [
      /* @__PURE__ */ R.jsx("button", { type: "button", "data-testid": "native-cli-suggestion-back", onClick: i, className: ie({ size: "sm" }), children: "Back" }),
      d && /* @__PURE__ */ R.jsx("button", { type: "button", disabled: !r, "data-testid": "native-cli-suggestion-here", onClick: d, className: ie({ size: "sm" }), children: "Do it here" }),
      /* @__PURE__ */ R.jsx("button", { type: "button", disabled: !s, "data-testid": "native-cli-suggestion-cancel", onClick: () => c({ action: "dismiss" }), className: ie({ size: "sm" }), children: "Cancel" }),
      /* @__PURE__ */ R.jsx("button", { type: "button", disabled: !r, "data-testid": "native-cli-suggestion-approve", onClick: () => c({ action: "start", agent: p, model: v.trim(), effort: u[p]?.includes(g) ? g : "", worktree: N }), className: ie({ size: "sm", variant: "soft" }), children: "Approve" })
    ] })
  ] });
}
function Vy({ posts: n, canAct: a, act: r }) {
  const [s, i] = H.useState(!1), [c, d] = H.useState(""), [u, p] = H.useState({}), b = !a || s, v = async (h) => {
    i(!0), d("");
    try {
      const g = await r(h);
      if (g.outcome === "refused") d(g.reason || "Perch refused");
      else if ("postId" in h) {
        const k = h.postId;
        p((N) => {
          const T = { ...N };
          return delete T[k], T;
        });
      }
    } finally {
      i(!1);
    }
  };
  return /* @__PURE__ */ R.jsxs("section", { "aria-label": "Replies waiting to be posted", className: "grid gap-1", "data-testid": "native-cli-outbox", children: [
    /* @__PURE__ */ R.jsx("h3", { className: "m-0 text-[0.8rem] font-semibold text-subtext-0", children: "Replies waiting to be posted" }),
    /* @__PURE__ */ R.jsx("ul", { className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0", children: n.map((h) => {
      const g = u[h.id];
      return /* @__PURE__ */ R.jsxs("li", { className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]", "data-testid": "native-cli-outbox-post", "data-post": h.id, children: [
        /* @__PURE__ */ R.jsxs("div", { className: "flex items-center gap-2", children: [
          /* @__PURE__ */ R.jsxs("span", { className: "min-w-0 flex-1 truncate text-subtext-0", "data-testid": "native-cli-outbox-to", children: [
            h.kind === "report" ? "Report to " : "Reply to ",
            Tc(h)
          ] }),
          /* @__PURE__ */ R.jsx("button", { type: "button", disabled: b, "data-testid": "native-cli-outbox-post-button", onClick: () => void v(g === void 0 ? { action: "post", postId: h.id } : { action: "post", postId: h.id, text: g }), className: ie({ size: "sm", variant: "soft" }), children: "Post" }),
          /* @__PURE__ */ R.jsx("button", { type: "button", disabled: b || g !== void 0, "data-testid": "native-cli-outbox-edit", onClick: () => p((k) => ({ ...k, [h.id]: h.text })), className: ie({ size: "sm" }), children: "Edit" }),
          /* @__PURE__ */ R.jsx("button", { type: "button", disabled: b, "data-testid": "native-cli-outbox-discard", onClick: () => void v({ action: "discard_post", postId: h.id }), className: ie({ size: "sm" }), children: "Discard" })
        ] }),
        g === void 0 ? /* @__PURE__ */ R.jsx("p", { className: "m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]", "data-testid": "native-cli-outbox-text", children: h.text }) : /* @__PURE__ */ R.jsx("textarea", { "aria-label": "Reply text", "data-testid": "native-cli-outbox-editor", value: g, rows: 4, onChange: (k) => p((N) => ({ ...N, [h.id]: k.target.value })), className: Ct(mh, "w-full resize-y") }),
        h.file && /* @__PURE__ */ R.jsxs("span", { className: "text-subtext-0", children: [
          "File: ",
          /* @__PURE__ */ R.jsx("code", { children: h.file })
        ] })
      ] }, h.id);
    }) }),
    c && /* @__PURE__ */ R.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-outbox-note", children: c })
  ] });
}
function Qy(n) {
  if (n.state === "unresolved") return `Message from ${Tc(n)} may not have reached the bot`;
  const a = `${n.kind === "report" ? "Report" : "Reply"} to ${Tc(n)}`;
  return n.state === "failed" ? `${a} not sent` : `${a} may not have been sent`;
}
function Xy({ posts: n, canAct: a, act: r }) {
  const [s, i] = H.useState(!1), [c, d] = H.useState(""), u = async (p) => {
    i(!0), d("");
    try {
      const b = await r(p);
      b.outcome === "refused" && d(b.reason || "Perch refused");
    } finally {
      i(!1);
    }
  };
  return /* @__PURE__ */ R.jsxs("section", { "aria-label": "Not sent or not confirmed", className: "grid gap-1", "data-testid": "native-cli-unsent", children: [
    /* @__PURE__ */ R.jsx("h3", { className: "m-0 text-[0.8rem] font-semibold text-subtext-0", children: "Not sent or not confirmed" }),
    /* @__PURE__ */ R.jsx("ul", { className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0", children: n.map((p) => {
      const b = p.state === "unresolved" ? "deliver_again" : "retry_post";
      return /* @__PURE__ */ R.jsxs("li", { className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]", "data-testid": "native-cli-unsent-post", "data-post": p.id, "data-state": p.state, children: [
        /* @__PURE__ */ R.jsxs("div", { className: "flex items-center gap-2", children: [
          /* @__PURE__ */ R.jsx("span", { className: "min-w-0 flex-1 truncate text-subtext-0", title: p.reason, "data-testid": "native-cli-unsent-line", children: Qy(p) }),
          /* @__PURE__ */ R.jsx("button", { type: "button", disabled: !a || s, "data-testid": "native-cli-unsent-again", onClick: () => void u({ action: b, postId: p.id }), className: ie({ size: "sm", variant: "soft" }), children: b === "retry_post" ? "Retry" : "Deliver again" }),
          /* @__PURE__ */ R.jsx("button", { type: "button", disabled: !a || s, "data-testid": "native-cli-unsent-dismiss", onClick: () => void u({ action: "dismiss_post", postId: p.id }), className: ie({ size: "sm" }), children: "Dismiss" })
        ] }),
        p.reason && /* @__PURE__ */ R.jsx("span", { className: "text-yellow [overflow-wrap:anywhere]", "data-testid": "native-cli-unsent-reason", children: p.reason }),
        /* @__PURE__ */ R.jsx("p", { className: "m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]", "data-testid": "native-cli-unsent-text", children: p.text })
      ] }, p.id);
    }) }),
    c && /* @__PURE__ */ R.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-unsent-note", children: c })
  ] });
}
function Zy({ held: n, canAct: a, act: r, onOpen: s }) {
  const [i, c] = H.useState(!1), [d, u] = H.useState(""), p = !a || i, b = async (v) => {
    c(!0), u("");
    try {
      const h = await r(v);
      h.outcome === "refused" && u(h.reason || "Perch refused");
    } finally {
      c(!1);
    }
  };
  return /* @__PURE__ */ R.jsxs("section", { "aria-label": "Messages waiting for you", className: "grid gap-1", "data-testid": "native-cli-inbound", children: [
    /* @__PURE__ */ R.jsx("h3", { className: "m-0 text-[0.8rem] font-semibold text-subtext-0", children: "Messages waiting for you" }),
    /* @__PURE__ */ R.jsx("ul", { className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0", children: n.map((v) => /* @__PURE__ */ R.jsxs("li", { className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]", "data-testid": "native-cli-held", "data-held": v.id, children: [
      /* @__PURE__ */ R.jsxs("div", { className: "flex items-center gap-2", children: [
        /* @__PURE__ */ R.jsx("span", { className: "min-w-0 flex-1 truncate text-subtext-0", "data-testid": "native-cli-held-from", children: qy(v) }),
        /* @__PURE__ */ R.jsx("button", { type: "button", "data-testid": "native-cli-held-open", onClick: () => s(v.fromSessionId), className: ie({ size: "sm" }), children: "Open" }),
        /* @__PURE__ */ R.jsx("button", { type: "button", disabled: p, "data-testid": "native-cli-held-deliver", onClick: () => void b({ action: "deliver", messageId: v.id }), className: ie({ size: "sm", variant: "soft" }), children: "Deliver" }),
        /* @__PURE__ */ R.jsx("button", { type: "button", disabled: p, "data-testid": "native-cli-held-discard", onClick: () => void b({ action: "discard", messageId: v.id }), className: ie({ size: "sm" }), children: "Discard" })
      ] }),
      /* @__PURE__ */ R.jsxs("p", { className: "m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]", "data-testid": "native-cli-held-text", children: [
        v.text,
        v.truncated ? " …" : ""
      ] })
    ] }, v.id)) }),
    d && /* @__PURE__ */ R.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-inbound-note", children: d }),
    n.length > 1 && /* @__PURE__ */ R.jsxs("div", { className: "flex justify-end gap-2", children: [
      /* @__PURE__ */ R.jsx("button", { type: "button", disabled: p, "data-testid": "native-cli-held-discard-all", onClick: () => void b({ action: "discard_all" }), className: ie({ size: "sm" }), children: "Discard all" }),
      /* @__PURE__ */ R.jsxs("button", { type: "button", disabled: p, "data-testid": "native-cli-held-deliver-all", onClick: () => void b({ action: "deliver_all" }), className: ie({ size: "sm", variant: "soft" }), children: [
        "Deliver all (",
        n.length,
        ")"
      ] })
    ] })
  ] });
}
function Jy({ cards: n, canAct: a, onAct: r, onClose: s, inbound: i, onSendHere: c }) {
  const [d, u] = H.useState(!1), [p, b] = H.useState({}), [v, h] = H.useState(null), g = H.useRef([]), k = Yy(n), N = k.find((S) => S.item.id === v), T = i?.state.held ?? [], j = (i?.state.posts ?? []).filter((S) => S.state === "held"), U = (i?.state.posts ?? []).filter((S) => S.kind !== "refusal" && ["failed", "unconfirmed", "unresolved"].includes(S.state)), E = k.length + T.length + j.length + U.length;
  ht(() => {
    E || s();
  }, [E, s]);
  const Q = i?.state.stopped === !0, Y = a || Q, L = !a || d, J = !Y || d, w = (S, M) => {
    const B = M.outcome === "started" || M.outcome === "dismissed" || M.outcome === "handed";
    b((q) => ({ ...q, [S]: B ? "" : M.reason || (M.outcome === "partial" ? "Some tasks were not started" : "Perch refused") }));
  }, y = async (S, M, B) => {
    u(!0);
    try {
      w(S, await r(M, B));
    } finally {
      u(!1);
    }
  }, x = async (S) => {
    u(!0);
    try {
      let M = "";
      for (const B of new Set(k.map((q) => q.card))) {
        const q = await r(B.id, S);
        !(q.outcome === "started" || q.outcome === "dismissed" || q.outcome === "handed") && !M && (M = q.reason || "Perch refused");
      }
      b((B) => ({ ...B, all: M }));
    } finally {
      u(!1);
    }
  }, z = async (S, M) => {
    if (c) {
      u(!0);
      try {
        const B = await c(M.task);
        B.ok ? w(M.id, await r(S, { action: "handed", suggestionId: M.id })) : b((q) => ({ ...q, [M.id]: B.reason || "The message was not sent" }));
      } finally {
        u(!1);
      }
    }
  };
  return /* @__PURE__ */ R.jsxs(Zh, { title: N ? "Pending decision" : `Pending decisions (${E})`, onClose: s, testId: "terminal-decisions", children: [
    !a && (!Q || k.length + T.length > 0) && /* @__PURE__ */ R.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-lease", children: Q ? Hy : By }),
    N ? /* @__PURE__ */ R.jsxs(R.Fragment, { children: [
      p[N.item.id] && /* @__PURE__ */ R.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: p[N.item.id] }),
      /* @__PURE__ */ R.jsx(
        Ky,
        {
          card: N.card,
          item: N.item,
          canAct: !L,
          canCancel: !J,
          back: () => h(null),
          run: (S) => void y(N.item.id, N.card.id, { ...S, suggestionId: N.item.id }),
          here: c ? () => void z(N.card.id, N.item) : void 0
        },
        N.item.id
      )
    ] }) : /* @__PURE__ */ R.jsxs(R.Fragment, { children: [
      k.length > 0 && /* @__PURE__ */ R.jsxs(R.Fragment, { children: [
        /* @__PURE__ */ R.jsx("ul", { className: "m-0 grid max-h-[50vh] list-none gap-1 overflow-y-auto p-0", "aria-label": "Pending decisions", children: k.map(({ card: S, item: M }, B) => /* @__PURE__ */ R.jsxs(
          "li",
          {
            ref: (q) => {
              g.current[B] = q;
            },
            tabIndex: 0,
            autoFocus: B === 0,
            "data-testid": "native-cli-suggestion",
            "data-suggestion": M.id,
            className: "flex items-center gap-2 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem] focus-visible:outline focus-visible:outline-1 focus-visible:outline-fg",
            onKeyDown: (q) => {
              q.nativeEvent.isComposing || (q.key === "Enter" && q.target === q.currentTarget && !L ? (q.preventDefault(), y(M.id, S.id, { action: "start", suggestionId: M.id })) : q.key === "ArrowDown" ? (q.preventDefault(), g.current[B + 1]?.focus()) : q.key === "ArrowUp" && (q.preventDefault(), g.current[B - 1]?.focus()));
            },
            children: [
              /* @__PURE__ */ R.jsxs("button", { type: "button", title: M.task, "data-testid": "native-cli-suggestion-open", onClick: () => h(M.id), className: "grid min-w-0 flex-1 gap-0.5 text-left text-inherit [background:none] [border:0] [font:inherit]", children: [
                /* @__PURE__ */ R.jsx("span", { className: "truncate", "data-testid": "native-cli-suggestion-name", children: Gy(M) }),
                p[M.id] ? /* @__PURE__ */ R.jsx("span", { className: "truncate text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: p[M.id] }) : /* @__PURE__ */ R.jsx("span", { className: "truncate text-subtext-0", "data-testid": "native-cli-suggestion-options", children: Uy(M) })
              ] }),
              /* @__PURE__ */ R.jsx("button", { type: "button", disabled: L, "data-testid": "native-cli-suggestion-approve", onClick: () => void y(M.id, S.id, { action: "start", suggestionId: M.id }), className: ie({ size: "sm", variant: "soft" }), children: "Approve" }),
              /* @__PURE__ */ R.jsx("button", { type: "button", disabled: J, "data-testid": "native-cli-suggestion-cancel", onClick: () => void y(M.id, S.id, { action: "dismiss", suggestionId: M.id }), className: ie({ size: "sm" }), children: "Cancel" })
            ]
          },
          M.id
        )) }),
        p.all && /* @__PURE__ */ R.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: p.all }),
        /* @__PURE__ */ R.jsxs("div", { className: "flex justify-end gap-2", children: [
          /* @__PURE__ */ R.jsx("button", { type: "button", disabled: J, "data-testid": "native-cli-suggestion-cancel-all", onClick: () => void x({ action: "dismiss" }), className: ie({ size: "sm" }), children: "Cancel all" }),
          /* @__PURE__ */ R.jsx("button", { type: "button", disabled: L, "data-testid": "native-cli-suggestion-approve-all", onClick: () => void x({ action: "start_all" }), className: ie({ size: "sm", variant: "soft" }), children: "Approve all" })
        ] })
      ] }),
      i && j.length > 0 && /* @__PURE__ */ R.jsx(Vy, { posts: j, canAct: Y, act: i.act }),
      i && U.length > 0 && /* @__PURE__ */ R.jsx(Xy, { posts: U, canAct: Y, act: i.act }),
      i && T.length > 0 && /* @__PURE__ */ R.jsx(Zy, { held: T, canAct: a, act: i.act, onOpen: i.onOpen })
    ] })
  ] });
}
const ph = 200, hh = 20, $y = 20, Wy = ["info", "success", "warning", "error"], Fy = ["todo", "doing", "done", "failed"], Se = (n) => typeof n == "string" ? n : typeof n == "number" || typeof n == "boolean" ? String(n) : void 0, Iy = (n) => {
  try {
    const a = Number(n);
    return Number.isFinite(a) ? a : 0;
  } catch {
    return 0;
  }
}, sc = (n) => Wy.includes(n) ? n : void 0, ic = (n) => Array.isArray(n) && n.length <= ph && n.every((a) => a && typeof a == "object" && !Array.isArray(a)) ? n : null;
function Py(n) {
  if (!n || typeof n != "object") return null;
  const a = n;
  switch (a.type) {
    case "callout": {
      const r = Se(a.text);
      return r === void 0 ? null : { type: "callout", tone: sc(a.tone) ?? "info", text: r, ...Se(a.title) ? { title: Se(a.title) } : {} };
    }
    case "stats": {
      const r = ic(a.items);
      return r ? { type: "stats", items: r.map((s) => ({ label: Se(s.label) ?? "", value: Se(s.value) ?? "", ...Se(s.hint) ? { hint: Se(s.hint) } : {}, ...sc(s.tone) ? { tone: sc(s.tone) } : {} })) } : null;
    }
    case "table":
      return !Array.isArray(a.columns) || !Array.isArray(a.rows) || a.columns.length > hh || a.rows.length > ph || !a.rows.every(Array.isArray) ? null : { type: "table", columns: a.columns.map((r) => Se(r) ?? ""), rows: a.rows.map((r) => r.map((s) => Se(s) ?? "")), ...Se(a.caption) ? { caption: Se(a.caption) } : {} };
    case "steps": {
      const r = ic(a.items);
      return r ? { type: "steps", items: r.map((s) => ({ text: Se(s.text) ?? "", state: Fy.includes(s.state) ? s.state : "todo" })) } : null;
    }
    case "bars": {
      const r = ic(a.items);
      return r ? { type: "bars", items: r.map((s) => ({ label: Se(s.label) ?? "", value: Iy(s.value) })), ...Se(a.title) ? { title: Se(a.title) } : {} } : null;
    }
    default:
      return null;
  }
}
function tx(n) {
  let a;
  try {
    a = JSON.parse(n);
  } catch {
    return null;
  }
  const r = Array.isArray(a) ? a : [a];
  if (!r.length || r.length > 20) return null;
  const s = r.map(Py);
  return s.every((i) => i !== null) ? s : null;
}
const ex = ["mermaid", "math"], nx = "chat.diagrams.v1", ax = 20, Lm = 16 * 1024, lx = /^[ \t>*+\-\d.)]*(?:`{3,}|~{3,})[ \t]*(?:mermaid|math)(?![\w-])/m, rx = (n) => (n.includes("math") || n.includes("mermaid")) && lx.test(n);
function sx(n) {
  if (n.length * 3 <= Lm) return !0;
  let a = 0;
  for (const r of n) {
    const s = r.codePointAt(0) ?? 0;
    a += s < 128 ? 1 : s < 2048 ? 2 : s < 65536 ? 3 : 4;
  }
  return a <= Lm;
}
const ix = (n) => ex.includes(n), ox = /^( *)(`{3,}|~{3,})(.*)$/, cx = /^ {0,3}(?:[-+*]|\d{1,9}[.)]) {1,4}/;
function ir(n, a = 3) {
  const r = ox.exec(n), s = r?.[2] ?? "", i = (r?.[1] ?? "").length;
  return r && i <= a ? { indent: i, char: s.charAt(0), length: s.length, info: r[3] ?? "" } : null;
}
const ux = (n, a) => a.char === n.char && a.length >= n.length && !a.info.trim(), dx = (n) => !(n.char === "`" && n.info.includes("`")), fx = "address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul", mx = [
  [/^ {0,3}<(?:script|pre|style|textarea)(?=[\s>]|$)/i, /<\/(?:script|pre|style|textarea)>/i],
  [/^ {0,3}<!--/, /-->/],
  [/^ {0,3}<\?/, /\?>/],
  [/^ {0,3}<![A-Za-z]/, />/],
  [/^ {0,3}<!\[CDATA\[/, /\]\]>/],
  [new RegExp(`^ {0,3}</?(?:${fx})(?=[\\s/>]|$)`, "i"), ""]
], px = /^ {0,3}<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>]*)?\/?>\s*$/;
function hx(n, a) {
  if (!/^ {0,3}</.test(n)) return null;
  for (const [r, s] of mx) {
    const i = r.exec(n);
    if (i) return { end: s, rest: n.slice(i[0].length) };
  }
  return a && px.test(n) ? { end: "", rest: "" } : null;
}
const gx = (n) => n.trimEnd().endsWith("$$");
function bx(n) {
  if (!n.includes("$$")) return n;
  const a = n.split(/\r?\n/), r = new Array(a.length + 1).fill(a.length);
  for (let u = a.length - 1; u >= 0; u--) {
    const p = a[u] ?? "";
    r[u] = !p.trim() || ir(p) || gx(p) ? u : r[u + 1] ?? a.length;
  }
  const s = [];
  let i = null, c = null, d = !1;
  for (let u = 0; u < a.length; u++) {
    const p = a[u] ?? "";
    if (i?.within && p.trim() && p.length - p.trimStart().length < i.within && (i = null), i) {
      const U = ir(p, i.within + 3);
      U && ux(i, U) && (i = null), s.push(p);
      continue;
    }
    if (c !== null) {
      (c === "" ? !p.trim() : c.test(p)) && (c = null), s.push(p);
      continue;
    }
    const b = cx.exec(p), v = ir(p) ?? (b ? ir(p.slice(b[0].length), 0) : null);
    if (v && dx(v)) {
      i = { ...v, within: b ? b[0].length : 0 }, s.push(p);
      continue;
    }
    const h = hx(p, !(a[u - 1] ?? "").trim());
    if (h) {
      c = h.end === "" || !h.end.test(h.rest) ? h.end : null, s.push(p);
      continue;
    }
    if (!p.startsWith("$$")) {
      s.push(p);
      continue;
    }
    const g = p.trimEnd();
    let k = null, N = u;
    if (g.length >= 4 && g.endsWith("$$") && !g.slice(2, -2).includes("$$")) k = [g.slice(2, -2).trim()];
    else if (!p.slice(2).includes("$$")) {
      const U = r[u + 1] ?? a.length, E = a[U] ?? "", Q = E.trimEnd().slice(0, -2);
      E.trim() && !ir(E) && !Q.includes("$$") && (k = [p.slice(2), ...a.slice(u + 1, U), Q].filter((Y, L, J) => Y.trim() || L > 0 && L < J.length - 1), N = U);
    }
    if (!k || !k.join("").trim()) {
      s.push(p);
      continue;
    }
    let T = 2;
    for (const U of k) for (const E of U.match(/`+/g) ?? []) T = Math.max(T, E.length);
    const j = "`".repeat(T + 1);
    s.push(`${j}math`);
    for (const U of k) s.push(U);
    s.push(j), u = N, d = !0;
  }
  return d ? s.join(`
`) : n;
}
//! markdown.mjs: how much of a Markdown file the preview renders, cut where the web cuts it (`renderFilePreview` in
//! `packages/web/src/markdown.ts`), and where an agent's message lifts its `perch-ui` blocks out of the Markdown, as
//! the web's `ChatMarkdown` does (`uiSegments`), with its Mermaid diagrams and display math when the core draws them.
//! The documents themselves are drawn by the window's Markdown engine
//! (`MarkdownPreview` and `Markdown` in `sdk.mjs`, `perch-markdown`).
const Ks = 2e5;
function vx(n) {
  if (n.length <= Ks) return { source: n, truncated: !1 };
  const a = n.lastIndexOf(`
`, Ks);
  return { source: n.slice(0, a > 0 ? a : Ks), truncated: !0 };
}
function yx(n) {
  const a = String(n ?? "").trim().split(/\n\s*\n/), r = (s, i) => {
    if (/^\s*(```|~~~)/.test(s)) return 0;
    const c = (i === "top" ? s.split(`
`)[0] : s.split(`
`).pop()) ?? "", d = s.split(`
`)[0], u = /^\s*(#{1,6})\s/.exec(i === "top" ? d : c);
    return u ? Math.round((i === "top" ? 0.6 : 0.3) * [1.25, 1.12, 1, 1, 1, 1][u[1].length - 1] * 1e4) / 1e4 : /^\s*([-*+]|\d+[.)])\s/.test(d) ? i === "top" ? 0.3 : 0.5 : /^\s*\|/.test(d) ? 0.46 : /^\s*>/.test(d) ? 0.4 : /^\s*([-*_])(\s*\1){2,}\s*$/.test(c) ? 0.75 : 0;
  };
  return { top: r(a[0] ?? "", "top"), bottom: r(a[a.length - 1] ?? "", "bottom") };
}
const xx = /^( {0,3})(`{3,}|~{3,})(.*)$/, wx = /^ {0,3}\[[^\]]+\]:[ \t]*(?:<[^>]*>|[^\s<]\S*)(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/, Gm = /^ {0,3}(#{1,6}(\s|$)|([-*_])(\s*\3){2,}\s*$)/, _x = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+|$)/, kx = /^ {0,3}([-*+]|1[.)])[ \t]+\S/, Ym = (n) => n.length - n.trimStart().length, Km = /* @__PURE__ */ new Map();
function Vm(n, a, r) {
  const s = `${a} ${r}`;
  let i = Km.get(s);
  if (!i) {
    const c = r ? "```|~~~|#|>|<(?:[a-z].*>|!--)|(?:[-*+]|\\d{1,9}[.)])(?:[ \\t]|$)" : "```|~~~|#";
    Km.set(s, i = new RegExp(`^ {0,${Math.min(3, a - 1)}}(?:${c}|([-*_])(?: *\\1){2,} *$)`, "i"));
  }
  return i.test(n) || !r && /^ {4,}\S/.test(n);
}
const gh = /^ {0,3}<(pre|script|style|textarea)(\s|>|$)/i, bh = /^ {0,3}<\/?(address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|meta|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(\s|\/?>|$)/i, Sx = new RegExp(gh.source), Ex = new RegExp(bh.source), Nx = /^ {0,3}<\/?(?!script|pre|style|textarea)[a-z][\w-]*(\s[^<>]*)?\/?>\s*$/i, Cc = /^\s*$/, zx = /^ {0,3}(=+|-+) *$/;
function Tx(n, a, r = "") {
  if (a) {
    if (/^ {0,3}<\?/.test(n)) return /\?>/;
    if (/^ {0,3}<!\[CDATA\[/.test(n)) return /\]\]>/;
    if (/^ {0,3}<![a-z]/i.test(n)) return />/;
  } else if (!n.startsWith("<") || zx.test(r)) return null;
  const s = (a ? gh : Sx).exec(n);
  return s ? new RegExp(`</${s[1]}>`, "i") : /^ {0,3}<!--/.test(n) ? /-->/ : (a ? bh : Ex).test(n) || a && Nx.test(n) ? Cc : null;
}
function Cx(n, a = !1, r = !1) {
  const s = r ? bx(String(n ?? "")) : String(n ?? "");
  if (!s.includes("perch-ui") && !(r && rx(s))) return [{ kind: "markdown", text: s }];
  const i = s.split(/\r?\n/), c = [], d = /* @__PURE__ */ new Map();
  let u = 0, p = 0, b = 0;
  const v = (L) => {
    const J = i.slice(u, L).join(`
`);
    if (!J.trim()) return null;
    const w = { kind: "markdown", text: J };
    return c.push(w), d.set(w, [u, L]), w;
  }, h = (L, J) => {
    const w = p < $y ? tx(i.slice(L + 1, J).join(`
`)) : null;
    w && (p += 1, v(L), c.push({ kind: "ui", blocks: w }), u = J + 1);
  }, g = (L, J, w, y) => {
    if (b >= ax) return;
    const x = new RegExp(`^ {0,${y}}`), z = i.slice(L + 1, J).map((S) => S.replace(x, "")).join(`
`);
    sx(z) && (b += 1, v(L), c.push({ kind: "diagram", lang: w, source: z }), u = J + 1);
  }, k = [];
  let N = null, T = -1, j = -1, U = null, E = null;
  for (let L = 0; L < i.length; L++) {
    const J = i[L], w = !J.trim(), y = (S) => !w && Ym(J) < S.width && (S.blank || Vm(J, S.width, !0) || Vm((i[L - 1] ?? "").slice(S.width), S.width, !1));
    let x = !1;
    if (N?.item && y(N.item) && (N = U = null, x = !0), w && (N?.item ?? U) && ((N?.item ?? U).blank = !0), w && !N && U?.empty && U.at === L - 1 && (U = null), E) {
      E.test(J) && (E !== Cc && (T = L), E = null);
      continue;
    }
    const z = xx.exec(J);
    if (N)
      z && z[2][0] === N.marker[0] && z[2].length >= N.marker.length && !z[3].trim() && (N.ui ? h(N.open, L) : N.diagram && g(N.open, L, N.diagram, N.indent), N = null, T = L);
    else {
      U && y(U) && (U = null, x = !0);
      const S = x || L === 0 || !i[L - 1].trim() || k.at(-1)?.[0] === L - 1 || T === L - 1 || j === L - 1 || Gm.test(i[L - 1]);
      S && !U && /^ {4,}\S/.test(J) && (j = L);
      const M = _x.exec(J);
      if (M && !Gm.test(J) && (S || U || kx.test(J))) {
        const F = M[3].replace(/\t/g, "   ").length, D = !J.slice(M[0].length).trim(), A = M[1].length + M[2].length + (F >= 1 && F <= 4 && !D ? F : 1);
        (!U || Ym(J) < U.width) && (U = { width: A, blank: D, empty: D, at: L });
      }
      const B = U ? null : Tx(J, S, i[L + 1]);
      if (B) {
        B !== Cc && B.test(J) ? T = L : E = B;
        continue;
      }
      if (S && wx.test(J) && k.push([L, J]), !z || z[2][0] === "`" && z[3].includes("`")) continue;
      const q = z[3].trim().split(/\s+/)[0];
      N = { marker: z[2], open: L, indent: z[1].length, ui: z[1] === "" && q === "perch-ui", diagram: r && (z[1] === "" || !U) && ix(q) ? q : null, item: U && z[1].length >= U.width ? U : null };
    }
  }
  if (N?.ui && !a && h(N.open, i.length), !c.length) return [{ kind: "markdown", text: s }];
  const Q = N !== null && N.open >= u, Y = v(i.length);
  for (const [L, [J, w]] of d) {
    if (Q && L === Y) continue;
    const y = k.filter(([x]) => x < J || x >= w).map(([, x]) => x);
    y.length && (L.refs = `

${y.join(`
`)}`);
  }
  return c;
}
const Qm = { info: "text-accent", success: "text-green", warning: "text-yellow", error: "text-red" }, Mx = { info: "border-l-accent", success: "border-l-green", warning: "border-l-yellow", error: "border-l-red" }, jx = { todo: "○", doing: "◐", done: "✓", failed: "✕" }, Ax = { todo: "text-subtext-0", doing: "text-accent", done: "text-green", failed: "text-red" }, Ox = "basis-0 px-3 py-[0.35em] [overflow-wrap:anywhere]", Rx = 8, Xm = (n) => n.reduce((a, r) => a + Math.min(r, Rx), 0) * 6 / 10, Ic = 400;
function vh(n, a) {
  const r = Math.min(hh, Math.max(n.length, ...a.map((s) => s.length)));
  return Array.from({ length: r }, (s, i) => Math.min(30, Math.max(4, (n[i] ?? "").length, ...a.map((c) => (c[i] ?? "").length))));
}
function Dx(n) {
  switch (n.type) {
    case "callout":
      return { fixed: 3, item: 0, count: 0 };
    case "stats":
      return { fixed: 2, item: 4, count: n.items.length };
    case "table": {
      const a = vh(n.columns, n.rows).length;
      return { fixed: 5 + a + (n.caption ? 1 : 0), item: 1 + a, count: n.rows.length };
    }
    case "steps":
      return { fixed: 3, item: 3, count: n.items.length };
    case "bars":
      return { fixed: 2 + (n.title ? 1 : 0), item: 5, count: n.items.length };
  }
}
function yh(n, a = Ic) {
  let r = !0;
  return { shown: n.map((i) => {
    const { fixed: c, item: d, count: u } = Dx(i);
    if (!r || c > a)
      return r = !1, null;
    a -= c;
    const p = d ? Math.min(u, Math.floor(a / d)) : 0;
    return a -= p * d, p;
  }), left: r ? a : 0 };
}
const pl = ({ count: n, noun: a, className: r }) => n > 0 ? /* @__PURE__ */ R.jsxs("div", { className: Ct("text-subtext-0", r), "data-ui-rest": !0, children: [
  n,
  " more ",
  a,
  n === 1 ? "" : "s",
  " not shown"
] }) : null;
function Bx({ blocks: n, budget: a = Ic }) {
  const { shown: r } = yh(n, a);
  return /* @__PURE__ */ R.jsxs("div", { className: "mt-[0.5em] mb-2 flex flex-col gap-2 text-[0.9em]", "data-testid": "native-cli-perch-ui", children: [
    n.map((s, i) => {
      if (r[i] === null) return null;
      switch (s.type) {
        case "callout":
          return /* @__PURE__ */ R.jsxs("div", { "data-ui": "callout", role: "note", className: Ct("rounded-soft border-l-[3px] bg-surface-0 px-3 py-2", Mx[s.tone]), children: [
            s.title && /* @__PURE__ */ R.jsx("strong", { className: Ct("block font-semibold", Qm[s.tone]), children: s.title }),
            /* @__PURE__ */ R.jsx("span", { className: "whitespace-pre-wrap", children: s.text })
          ] }, i);
        case "stats": {
          const c = s.items.slice(0, r[i] ?? 0);
          return /* @__PURE__ */ R.jsxs("div", { "data-ui": "stats", className: "flex flex-wrap gap-2", children: [
            c.map((d, u) => /* @__PURE__ */ R.jsxs("div", { className: "min-w-0 flex-[1_1_8rem] rounded-soft bg-surface-0 px-3 py-2", children: [
              /* @__PURE__ */ R.jsx("div", { className: "text-[0.8em] text-subtext-0", children: d.label }),
              /* @__PURE__ */ R.jsx("div", { className: Ct("text-[1.4em] leading-tight font-semibold tabular-nums", d.tone && Qm[d.tone]), children: d.value }),
              d.hint && /* @__PURE__ */ R.jsx("div", { className: "text-[0.8em] text-subtext-0", children: d.hint })
            ] }, u)),
            /* @__PURE__ */ R.jsx(pl, { count: s.items.length - c.length, noun: "tile", className: "basis-full" })
          ] }, i);
        }
        case "table": {
          const c = vh(s.columns, s.rows), d = s.rows.slice(0, r[i] ?? 0), u = Math.max(s.columns.length, ...s.rows.map((v) => v.length)) - c.length, p = c.map((v) => `calc(${Xm([v])}em + 1.5rem)`), b = (v, h) => c.map((g, k) => /* @__PURE__ */ R.jsx("div", { role: h, className: Ox, style: { flexGrow: g, minWidth: p[k] }, children: v[k] ?? "" }, k));
          return /* @__PURE__ */ R.jsxs("div", { "data-ui": "table", tabIndex: 0, role: "region", "aria-label": s.caption || "Table", className: "overflow-x-auto rounded-soft bg-surface-0 text-[0.92em]", children: [
            /* @__PURE__ */ R.jsxs("div", { role: "table", "aria-label": s.caption, style: { minWidth: `calc(${Xm(c)}em + ${c.length * 1.5}rem)` }, children: [
              s.caption && /* @__PURE__ */ R.jsx("div", { "aria-hidden": !0, className: "px-3 py-[0.4em] text-subtext-0", children: s.caption }),
              /* @__PURE__ */ R.jsx("div", { role: "row", className: "flex bg-surface-1 font-semibold text-subtext-0", children: b(s.columns, "columnheader") }),
              d.map((v, h) => /* @__PURE__ */ R.jsx("div", { role: "row", className: "flex border-b border-surface-1 last:border-b-0 hover:bg-surface-1", children: b(v, "cell") }, h))
            ] }),
            /* @__PURE__ */ R.jsx(pl, { count: s.rows.length - d.length, noun: "row", className: "px-3 py-[0.35em]" }),
            /* @__PURE__ */ R.jsx(pl, { count: u, noun: "column", className: "px-3 py-[0.35em]" })
          ] }, i);
        }
        case "steps": {
          const c = s.items.slice(0, r[i] ?? 0);
          return /* @__PURE__ */ R.jsxs("ul", { "data-ui": "steps", className: "m-0 flex list-none flex-col gap-1 rounded-soft bg-surface-0 px-3 py-2", children: [
            c.map((d, u) => /* @__PURE__ */ R.jsxs("li", { className: "flex gap-2", "data-state": d.state, children: [
              /* @__PURE__ */ R.jsx("span", { "aria-label": d.state, className: Ct("w-4 shrink-0 text-center", Ax[d.state]), children: jx[d.state] }),
              /* @__PURE__ */ R.jsx("span", { className: d.state === "done" ? "text-subtext-0" : void 0, children: d.text })
            ] }, u)),
            c.length < s.items.length && /* @__PURE__ */ R.jsx("li", { children: /* @__PURE__ */ R.jsx(pl, { count: s.items.length - c.length, noun: "step" }) })
          ] }, i);
        }
        case "bars": {
          const c = s.items.slice(0, r[i] ?? 0), d = Math.max(...s.items.map((u) => u.value), 0) || 1;
          return /* @__PURE__ */ R.jsxs("div", { "data-ui": "bars", className: "rounded-soft bg-surface-0 px-3 py-2", children: [
            s.title && /* @__PURE__ */ R.jsx("strong", { className: "mb-1 block font-semibold", children: s.title }),
            c.map((u, p) => /* @__PURE__ */ R.jsxs("div", { className: "flex items-center gap-2 py-0.5", children: [
              /* @__PURE__ */ R.jsx("span", { className: "w-40 min-w-16 truncate text-subtext-0", title: u.label, children: u.label }),
              /* @__PURE__ */ R.jsx("span", { className: "h-2 min-w-0 flex-1 rounded-full bg-surface-1", children: /* @__PURE__ */ R.jsx("span", { className: "block h-full rounded-full bg-accent", style: { width: `${Math.max(0, u.value) / d * 100}%` } }) }),
              /* @__PURE__ */ R.jsx("span", { className: "shrink-0 tabular-nums", children: u.value })
            ] }, p)),
            /* @__PURE__ */ R.jsx(pl, { count: s.items.length - c.length, noun: "bar" })
          ] }, i);
        }
      }
    }),
    /* @__PURE__ */ R.jsx(pl, { count: r.filter((s) => s === null).length, noun: "block" })
  ] });
}
//! The host this copy of the runtime serves (`bindHost`, from the screen's `screen.js`). Each screen's folder has its
//! own runtime, and each copy of the screen (each pane's header, each time a floating screen opens) its own host, but
//! the mods share one script context: `globalThis.perch` is not this folder's. `@perch/sdk` and the web modules the
//! native chat runs on (`chat/`) read it here.
let Vs = null;
const Hx = (n) => {
  Vs = n;
};
function ct() {
  const n = (typeof Vs == "function" ? Vs() : Vs) ?? globalThis.perch;
  if (!n) throw new Error("@perch/sdk: no perch host (globalThis.perch) is set");
  return n;
}
const Rs = 4, or = 8, Ux = "flex w-full cursor-pointer items-center justify-between gap-3 px-[0.9rem] py-[0.4rem] text-left text-[0.82rem] text-fg max-[700px]:min-h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-40", Zm = (n) => n.text ?? (typeof n.label == "string" ? n.label : n.value);
function qx({ value: n, onChange: a, options: r, className: s, ariaLabel: i, testId: c, id: d, title: u, disabled: p, placeholder: b, freeText: v, onKeyDown: h }) {
  const g = H.useId(), [k, N] = H.useState(!1), [T, j] = H.useState(-1), [U, E] = H.useState(!1), Q = H.useRef(null), Y = H.useRef(null), [L, J] = H.useState(null), [w, y] = H.useState(!1), x = H.useRef({ text: "", at: 0 }), z = v && U && n ? r.filter((C) => Zm(C).toLowerCase().includes(n.toLowerCase()) || C.value.toLowerCase().includes(n.toLowerCase())) : r, S = r.find((C) => C.value === n), M = (C) => `${g}-${C}`;
  function B(C) {
    p || (j(C), N(!0));
  }
  function q() {
    N(!1), E(!1), j(-1);
  }
  function F(C) {
    !C || C.disabled || (a(C.value), q());
  }
  function D(C, Z) {
    for (let I = 1; I <= z.length; I++) {
      const at = (C + Z * I + z.length * I) % z.length;
      if (!z[at].disabled) return at;
    }
    return C;
  }
  const A = () => z.findIndex((C) => !C.disabled), K = () => z.length - 1 - [...z].reverse().findIndex((C) => !C.disabled);
  fa(() => {
    if (!k || !Q.current) {
      J(null);
      return;
    }
    const C = Q.current.getBoundingClientRect(), Z = window.innerHeight - C.bottom - Rs - or, I = C.top - Rs - or, at = Z < 160 && I > Z;
    J({
      // A row across the window (less its margins) holding the list at the trigger's left edge.
      row: { left: or, width: window.innerWidth - 2 * or, ...at ? { bottom: window.innerHeight - C.top + Rs } : { top: C.bottom + Rs } },
      start: Math.max(0, C.left - or),
      maxHeight: Math.min(at ? I : Z, 320)
    });
  }, [k, z.length]), fa(() => {
    const C = Y.current;
    y(!!C && C.scrollHeight > C.clientHeight + 1);
  }, [k, L, z.length]), ht(() => {
    if (!k) return;
    const C = (Z) => {
      const I = Z.target;
      (I === document || I instanceof Node && Q.current && I.contains(Q.current)) && q();
    };
    return window.addEventListener("resize", q), window.addEventListener("scroll", C, !0), () => {
      window.removeEventListener("resize", q), window.removeEventListener("scroll", C, !0);
    };
  }, [k]), ht(() => {
    const C = k && T >= 0 ? document.getElementById(M(T)) : null, Z = Y.current;
    !C || !Z || (C.offsetTop < Z.scrollTop ? Z.scrollTop = C.offsetTop : C.offsetTop + C.offsetHeight > Z.scrollTop + Z.clientHeight && (Z.scrollTop = C.offsetTop + C.offsetHeight - Z.clientHeight));
  }, [k, T, L]), wh(k, (C) => {
    C || q();
  }, Q, Y);
  function P(C) {
    if (C.nativeEvent.isComposing) return;
    const Z = () => {
      C.preventDefault(), C.stopPropagation();
    }, { key: I } = C;
    if (k) {
      if (I === "Escape") {
        Z(), q();
        return;
      } else if (I === "Tab")
        q();
      else if (I === "ArrowDown" || I === "ArrowUp") {
        Z(), z.length && j(T < 0 ? I === "ArrowDown" ? A() : K() : D(T, I === "ArrowDown" ? 1 : -1));
        return;
      } else if (I === "Home" && !v) {
        Z(), j(A());
        return;
      } else if (I === "End" && !v) {
        Z(), j(K());
        return;
      } else if (I === "Enter" || I === " " && !v) {
        if (T >= 0 && z[T]) {
          Z(), F(z[T]);
          return;
        }
        if (!v) {
          Z(), q();
          return;
        }
      } else if (!v && I.length === 1 && !C.metaKey && !C.ctrlKey && !C.altKey) {
        const at = Date.now();
        x.current = { text: (at - x.current.at > 600 ? "" : x.current.text) + I.toLowerCase(), at };
        const rt = Math.max(T, 0), ft = [...z.slice(rt + (x.current.text.length === 1 ? 1 : 0)), ...z.slice(0, rt + 1)].find((kt) => !kt.disabled && Zm(kt).toLowerCase().startsWith(x.current.text));
        ft && (Z(), j(z.indexOf(ft)));
        return;
      }
    } else if (I === "ArrowDown" || I === "ArrowUp" || !v && (I === "Enter" || I === " ")) {
      Z(), B(Math.max(0, z.findIndex((at) => at.value === n)));
      return;
    }
    h?.(C);
  }
  const X = {
    ref: (C) => {
      Q.current = C;
    },
    id: d,
    title: u,
    disabled: p,
    "aria-label": i,
    "aria-expanded": k,
    "aria-controls": k ? g : void 0,
    "aria-activedescendant": k && T >= 0 ? M(T) : void 0,
    "data-testid": c,
    onKeyDown: P
  };
  return /* @__PURE__ */ R.jsxs(R.Fragment, { children: [
    v ? /* @__PURE__ */ R.jsx(
      "input",
      {
        ...X,
        type: "text",
        role: "combobox",
        "aria-autocomplete": "list",
        autoComplete: "off",
        placeholder: b,
        className: s,
        value: n,
        onChange: (C) => {
          a(C.target.value), E(!0), k ? j(-1) : (j(-1), N(!0));
        },
        onBlur: () => q()
      }
    ) : /* @__PURE__ */ R.jsxs(
      "button",
      {
        ...X,
        type: "button",
        role: "combobox",
        "aria-haspopup": "listbox",
        "data-value": n,
        className: Ct("inline-flex items-center justify-between gap-2 text-left [font-family:inherit] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50", s),
        onClick: () => k ? q() : B(Math.max(0, z.findIndex((C) => C.value === n))),
        children: [
          /* @__PURE__ */ R.jsx("span", { className: "min-w-0 flex-1 truncate", children: S ? S.label : b ?? "" }),
          /* @__PURE__ */ R.jsx(nu, { open: !0, className: "shrink-0 text-subtext-0" })
        ]
      }
    ),
    k && z.length > 0 && L && Er(
      // The list is as wide as its longest label (a session title, a path), never wider than the row. Where it would
      // pass the window's right edge, the space before it gives way and it slides back inside: the layout places it,
      // in the same frame, with nothing measured but the trigger.
      /* @__PURE__ */ R.jsxs("div", { className: "pointer-events-none fixed z-[9999] flex items-start", style: L.row, children: [
        /* @__PURE__ */ R.jsx("div", { "aria-hidden": "true", className: "min-w-0 shrink", style: { flexBasis: L.start } }),
        /* @__PURE__ */ R.jsx(
          "div",
          {
            ref: Y,
            id: g,
            role: "listbox",
            "aria-label": i,
            className: Ct("pointer-events-auto max-w-full shrink-0", zr),
            style: { maxHeight: L.maxHeight, overflowY: "auto", ...w ? { scrollbarGutter: "stable" } : {} },
            onMouseDown: (C) => {
              C.preventDefault(), C.stopPropagation();
            },
            onClick: (C) => C.stopPropagation(),
            children: z.map((C, Z) => /* @__PURE__ */ R.jsxs(
              "div",
              {
                id: M(Z),
                role: "option",
                "aria-selected": C.value === n,
                "aria-disabled": C.disabled || void 0,
                "data-value": C.value,
                className: Ct(Ux, Z === T && !C.disabled && "bg-surface-0"),
                onMouseEnter: () => {
                  C.disabled || j(Z);
                },
                onClick: () => F(C),
                children: [
                  C.description ? /* @__PURE__ */ R.jsxs("span", { className: "flex min-w-0 flex-col", children: [
                    /* @__PURE__ */ R.jsx("span", { className: "truncate", children: C.label }),
                    /* @__PURE__ */ R.jsx("span", { className: "truncate text-[0.7rem] text-subtext-0", children: C.description })
                  ] }) : /* @__PURE__ */ R.jsx("span", { className: "min-w-0 truncate", children: C.label }),
                  C.value === n && /* @__PURE__ */ R.jsx("span", { "aria-hidden": "true", className: "shrink-0 text-accent", children: "✓" })
                ]
              },
              C.value
            ))
          }
        )
      ] }),
      document.body
    )
  ] });
}
const Jm = 230, Lx = 370;
function Gx({ x: n, y: a, readOnly: r, canUndo: s, canRedo: i, hasSelection: c, onClose: d, actions: u }) {
  const p = H.useRef(null);
  ht(() => {
    const g = (N) => {
      p.current?.contains(N.target) || d();
    }, k = (N) => {
      N.key === "Escape" && (N.preventDefault(), d());
    };
    return document.addEventListener("mousedown", g), document.addEventListener("keydown", k), window.addEventListener("blur", d), window.addEventListener("resize", d), () => {
      document.removeEventListener("mousedown", g), document.removeEventListener("keydown", k), window.removeEventListener("blur", d), window.removeEventListener("resize", d);
    };
  }, [d]);
  const b = (g, k) => Hc(Gh ? g : k), v = (g, k, N, T, j = !1) => /* @__PURE__ */ R.jsxs("button", { type: "button", className: Ct(Yh(), "flex items-center justify-between gap-6"), "data-testid": N, disabled: j, onClick: k, children: [
    /* @__PURE__ */ R.jsx("span", { children: g }),
    /* @__PURE__ */ R.jsx("span", { className: "text-[0.72rem] text-subtext-0", children: T })
  ] }), h = u.askAgent;
  return Er(
    /* @__PURE__ */ R.jsxs(
      "div",
      {
        ref: p,
        className: zr,
        "data-testid": "editor-context-menu",
        style: {
          position: "fixed",
          top: Math.max(8, Math.min(a, window.innerHeight - Lx - 8)),
          left: Math.max(8, Math.min(n, window.innerWidth - Jm - 8)),
          zIndex: 9999,
          minWidth: Jm
        },
        onContextMenu: (g) => g.preventDefault(),
        children: [
          h && /* @__PURE__ */ R.jsxs(R.Fragment, { children: [
            v(c ? "Ask agent about selection…" : "Ask agent about file…", h, "editor-menu-ask-agent", ""),
            /* @__PURE__ */ R.jsx("div", { className: Zs })
          ] }),
          v("Undo", u.undo, "editor-menu-undo", b("cmd+z", "ctrl+z"), r || !s),
          v("Redo", u.redo, "editor-menu-redo", b("cmd+shift+z", "ctrl+y"), r || !i),
          /* @__PURE__ */ R.jsx("div", { className: Zs }),
          v("Cut", u.cut, "editor-menu-cut", b("cmd+x", "ctrl+x"), r || !c),
          v("Copy", u.copy, "editor-menu-copy", b("cmd+c", "ctrl+c"), !c),
          v("Paste", u.paste, "editor-menu-paste", b("cmd+v", "ctrl+v"), r),
          v("Select All", u.selectAll, "editor-menu-select-all", b("cmd+a", "ctrl+a")),
          /* @__PURE__ */ R.jsx("div", { className: Zs }),
          v("Find…", u.find, "editor-menu-find", b("cmd+f", "ctrl+f")),
          !r && v("Replace…", u.replace, "editor-menu-replace", b("cmd+alt+f", "ctrl+h")),
          v("Go to Line…", u.gotoLine, "editor-menu-goto", Hc("ctrl+g"))
        ]
      }
    ),
    document.body
  );
}
const Yx = "box-border min-h-[44px] cursor-pointer rounded-ui bg-transparent px-[0.7rem] py-[0.45rem] text-subtext-0 no-underline [border:0] [font-family:inherit] [font-weight:inherit] [line-height:inherit] text-[0.85rem] hover:bg-surface-1 hover:text-fg focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:2px] disabled:cursor-default disabled:opacity-[0.55]", Kx = "m-0 mt-[0.4rem] text-[0.78rem] text-subtext-0", Vx = "m-0 mb-2 text-[0.82rem] text-subtext-0", xh = "rounded-ui bg-surface-1 text-fg [font-family:inherit]", Pc = `${xh} px-2 py-[0.3rem] text-[0.8rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, Qx = `${Pc} min-w-[5.5rem] shrink-0`, tu = `${xh} min-h-[1.7rem] min-w-0 px-[0.55rem] py-[0.35rem] text-[0.82rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, Xx = `${tu} flex-1 max-[700px]:flex-[1_1_100%]`, Zx = `${tu} w-20 flex-[0_0_5rem] max-[700px]:w-24 max-[700px]:flex-[1_1_6rem]`, Jx = `${tu} flex-[1_1_100%]`, $x = "flex flex-wrap items-center gap-[0.4rem]", Wx = "m-0 mb-2 flex list-none flex-col gap-[0.3rem] p-0", Fx = "flex items-center gap-2 max-[700px]:flex-wrap rounded-ui bg-surface-1 px-2 py-[0.35rem] text-[0.82rem]", Ix = `settings-modal__host-row ${Fx}`, Px = "min-w-0 overflow-hidden font-semibold text-ellipsis whitespace-nowrap text-fg", tw = "min-w-0 flex-1 max-[700px]:basis-full overflow-hidden text-[0.78rem] text-ellipsis whitespace-nowrap text-subtext-0", eu = "shrink-0 cursor-pointer rounded-ui px-[0.7rem] py-[0.35rem] max-[700px]:min-h-11 text-[0.82rem] [border:none] [font-family:inherit] [transition:opacity_0.12s_ease] hover:opacity-[0.85] disabled:cursor-default disabled:opacity-[0.55]", ew = `${eu} bg-accent font-semibold text-panel-bg`, nw = `${eu} bg-surface-1 text-fg`, aw = `${eu} bg-surface-1 text-red`;
function nu({ open: n, size: a = 12, className: r }) {
  return /* @__PURE__ */ R.jsx("svg", { className: r, width: a, height: a, viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ R.jsx("path", { d: n ? "M2.5 4.5 6 8l3.5-3.5" : "M4.5 2.5 8 6l-3.5 3.5" }) });
}
function lw({ label: n, items: a, testId: r, side: s = "right", up: i = !1, maxHeight: c = 320 }) {
  const [d, u] = H.useState(!1), [p, b] = H.useState(!1), v = H.useRef(null), h = H.useRef(null), g = () => [...h.current?.querySelectorAll('[role="menuitem"]') ?? []];
  ht(() => {
    d && p && (g()[0]?.focus(), b(!1));
  }, [d, p]);
  const k = () => {
    u(!0), b(!0);
  }, N = (j) => {
    (j.key === "ArrowRight" || j.key === "Enter" || j.key === " ") && (j.preventDefault(), k());
  }, T = (j) => {
    const U = g(), E = U.findIndex((Q) => Q === document.activeElement);
    j.key === "ArrowDown" || j.key === "ArrowUp" ? (j.preventDefault(), U[(E + (j.key === "ArrowDown" ? 1 : U.length - 1)) % U.length]?.focus()) : (j.key === "ArrowLeft" || j.key === "Escape") && (j.preventDefault(), j.stopPropagation(), u(!1), v.current?.focus());
  };
  return /* @__PURE__ */ R.jsxs("div", { className: "group/submenu relative", children: [
    /* @__PURE__ */ R.jsxs(
      "button",
      {
        ref: v,
        type: "button",
        role: "menuitem",
        "aria-haspopup": "menu",
        "aria-expanded": d,
        className: Ct(si(), "flex items-center justify-between gap-2"),
        "data-testid": r,
        onClick: () => d ? u(!1) : k(),
        onKeyDown: N,
        children: [
          /* @__PURE__ */ R.jsx("span", { className: "truncate", children: n }),
          /* @__PURE__ */ R.jsx(nu, { open: !1, size: 10 })
        ]
      }
    ),
    /* @__PURE__ */ R.jsx(
      "div",
      {
        ref: h,
        role: "menu",
        "aria-label": n,
        className: Ct(
          zr,
          "absolute z-10 w-60 overflow-y-auto",
          s === "right" ? "left-full" : "right-full",
          i ? "bottom-0" : "top-0",
          d ? "block" : "hidden group-hover/submenu:block"
        ),
        style: { maxHeight: c },
        onKeyDown: T,
        children: a.map((j) => /* @__PURE__ */ R.jsx("button", { type: "button", role: "menuitem", className: si(), "data-testid": j.testId, onClick: j.onSelect, children: /* @__PURE__ */ R.jsx("span", { className: "block truncate", children: j.label }) }, j.key))
      }
    )
  ] });
}
function rw({ checked: n, onSelect: a, children: r, testId: s, className: i }) {
  return /* @__PURE__ */ R.jsxs("button", { type: "button", role: "menuitemcheckbox", "aria-checked": n, "data-testid": s, className: Ct(si(), "flex items-center justify-between gap-3", i), onClick: a, children: [
    /* @__PURE__ */ R.jsx("span", { className: "min-w-0 truncate", children: r }),
    n && /* @__PURE__ */ R.jsx("span", { "aria-hidden": "true", className: "shrink-0 text-accent", children: "✓" })
  ] });
}
function sw(n) {
  return n.blocked && !n.stale ? "blocked" : n.status === "running" && !n.stale ? "working" : n.unseen ? "done" : "idle";
}
const Mc = {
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
function jc(n, a) {
  return !!n.parentSessionId && n.parentSessionId !== n.id && a.some((r) => r.id === n.parentSessionId);
}
function iw(n) {
  const a = /* @__PURE__ */ new Map();
  for (const r of n)
    jc(r, n) && a.set(r.parentSessionId, [...a.get(r.parentSessionId) ?? [], r]);
  return a.size ? n.filter((r) => !jc(r, n)).flatMap((r) => [r, ...a.get(r.id) ?? []]) : n;
}
const Ds = 6, $m = 8;
function ow(n, a = {}) {
  const { minWidth: r = 220, align: s = "right", minSpaceAbove: i = 100 } = a, c = n.getBoundingClientRect(), d = window.innerWidth, u = window.innerHeight, p = s === "right" ? { right: Math.max(0, d - c.right) } : { left: Math.max(0, c.left) }, b = c.top - Ds - $m, v = u - c.bottom - Ds - $m;
  return b >= i ? {
    position: "fixed",
    bottom: u - c.top + Ds,
    ...p,
    minWidth: r,
    maxHeight: Math.min(b, u * 0.75),
    overflowY: "auto"
  } : {
    position: "fixed",
    top: c.bottom + Ds,
    ...p,
    minWidth: r,
    maxHeight: Math.min(v, u * 0.75),
    overflowY: "auto"
  };
}
function wh(n, a, r, s) {
  ht(() => {
    if (!n) return;
    function i(d) {
      const u = d.target, p = r.current?.contains(u) ?? !1, b = s.current?.contains(u) ?? !1;
      !p && !b && a(!1);
    }
    function c(d) {
      d.key === "Escape" && a(!1);
    }
    return document.addEventListener("mousedown", i), document.addEventListener("keydown", c), () => {
      document.removeEventListener("mousedown", i), document.removeEventListener("keydown", c);
    };
  }, [n]);
}
function cw({ icon: n, fallback: a }) {
  const [r, s] = H.useState(!1);
  return ht(() => s(!1), [n]), !n || r ? /* @__PURE__ */ R.jsx(R.Fragment, { children: a }) : /* @__PURE__ */ R.jsx("img", { src: n, alt: "", width: 14, height: 14, className: "size-[14px] rounded-[2px] object-contain", referrerPolicy: "no-referrer", onError: () => s(!0) });
}
const uw = ["application/zip", "application/x-tar", "application/gzip"];
function _h(n) {
  const a = n ?? "";
  if (a.startsWith("image/")) return "image";
  if (a.startsWith("video/")) return "video";
  if (a.startsWith("audio/")) return "audio";
  if (a === "application/pdf") return "pdf";
  if (uw.includes(a)) return "archive";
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
const dw = 50 * 1024 * 1024, Wm = 1.25, fw = 0.05, mw = 16384, pw = "inline-flex items-center justify-center", Bs = Ct(Nr, pw, "min-h-8 min-w-8 px-2 text-[0.75rem] max-[700px]:min-h-11 max-[700px]:min-w-11"), oc = Ct(Nr, "inline-flex min-h-8 items-center px-2"), hw = { pdf: "PDF document", audio: "Audio", video: "Video" };
let gw = 0;
function bw(n) {
  return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
function vw(n, a, r) {
  const s = a ? Math.min(8, mw / Math.max(a.width, a.height)) : 1, i = r === "in" ? n * Wm : r === "out" ? n / Wm : 1;
  return Math.min(s, Math.max(Math.min(fw, s), i));
}
function yw(n, a) {
  return typeof n != "string" || !n.startsWith("/") ? null : `${n.replace(/\/+$/, "")}/${a.replace(/^\/+/, "")}`;
}
function xw({ media: n, workspaceId: a, metadata: r, onFail: s }) {
  const i = H.useMemo(() => `media-${++gw}`, []), [c, d] = H.useState(null), [u, p] = H.useState("fit");
  ht(() => {
    let N = !0;
    return n.open(i, { workspaceId: a, path: r.path, mediaType: r.mediaType ?? "", size: r.size }).then((T) => {
      N && d(T ?? { width: 0, height: 0 });
    }, (T) => {
      N && s(String(T?.message ?? T));
    }), () => {
      N = !1, n.release(i);
    };
  }, [i]), ht(() => {
    n.setZoom(i, u === "fit" ? null : u);
  }, [i, u]);
  const b = c !== null && c.width > 0 && c.height > 0, v = () => u !== "fit" ? u : n.fitScale(i) ?? 1, h = (N) => p(vw(v(), c, N)), g = (N) => {
    if (!(N.metaKey || N.ctrlKey || N.altKey || !b)) {
      if (N.key === "+" || N.key === "=") h("in");
      else if (N.key === "-") h("out");
      else if (N.key === "0") h("actual");
      else return;
      N.preventDefault();
    }
  }, k = u === "fit" ? "Fit" : `${Math.round(u * 100)}%`;
  return H.createElement(
    "div",
    { className: "flex min-h-0 min-w-0 flex-1 flex-col", "data-testid": "workspace-image-viewer" },
    H.createElement(
      "div",
      { className: "flex shrink-0 flex-wrap items-center gap-1 px-3 py-1 text-[0.72rem] text-subtext-0", role: "toolbar", "aria-label": "Image view" },
      H.createElement("button", { type: "button", className: Bs, "aria-label": "Zoom out", title: "Zoom out (-)", disabled: !b, onClick: () => h("out") }, "−"),
      H.createElement("button", { type: "button", className: Bs, "aria-label": "Zoom in", title: "Zoom in (+)", disabled: !b, onClick: () => h("in") }, "+"),
      H.createElement("button", { type: "button", className: Ct(Bs, u === "fit" && "text-fg"), "aria-pressed": u === "fit", onClick: () => p("fit") }, "Fit"),
      H.createElement("button", { type: "button", className: Ct(Bs, u === 1 && "text-fg"), "aria-pressed": u === 1, title: "Actual size (0)", disabled: !b, onClick: () => h("actual") }, "100%"),
      H.createElement("span", { role: "status", className: "px-1", "data-testid": "workspace-image-info" }, b ? `${c.width} × ${c.height} · ${k}` : "")
    ),
    H.createElement("div", {
      className: "flex min-h-0 min-w-0 flex-1",
      tabIndex: 0,
      "aria-label": `${r.name} image. Plus and minus zoom, 0 shows actual size, arrow keys pan.`,
      onKeyDown: g
    }, c === null ? H.createElement("span", { className: "m-auto text-[0.8rem] text-subtext-0", role: "status" }, "Loading…") : H.createElement("div", { className: "relative min-h-0 min-w-0 flex-1", "data-perch-engine": "image", "data-perch-key": i, "data-testid": "workspace-file-image" }))
  );
}
function ww({ workspaceId: n, metadata: a, perch: r }) {
  const [s, i] = H.useState(!1), c = r.mediaFile?.(n, a.path) ?? { root: null, extraction: null }, d = c.extraction, u = _h(a.mediaType), p = yw(c.root, a.path), b = p === null, v = u === "archive", h = u === "image" && a.size > dw, g = u !== void 0 && !v && !b && !h;
  let k = "Open this file in Quick Look or its default app.";
  b ? k = "Use your SSH tools to download this file. Perch will not open a remote path on this machine." : v && (k = "Extract into a new folder beside this archive. Existing files are never overwritten.");
  let N = "No preview for this file type";
  b ? N = "Remote media is not available yet" : v ? N = "Compressed archive" : h ? (N = "Image too large to preview", k = `This image is ${Math.round(a.size / 1048576)} MB. Open it in Quick Look or its default app.`) : s && (N = "Preview unavailable", u === "image" && (k = "The image may be corrupt or in a format Perch cannot decode. Open it in Quick Look or its default app."));
  const T = (U) => {
    try {
      r.media[U](p);
    } catch (E) {
      console.error(`perch-media ${U}: ${E?.message ?? E}`);
    }
  }, j = u === "pdf" || u === "audio" || u === "video";
  return H.createElement(
    "section",
    { className: "flex min-h-0 min-w-0 flex-1 flex-col", "aria-label": `Previewing ${a.path}`, "data-testid": "workspace-file-asset" },
    H.createElement(
      "header",
      { className: "flex shrink-0 flex-wrap items-center gap-2 px-3 py-2 text-[0.75rem]" },
      H.createElement("strong", { className: "min-w-0 flex-1 truncate", title: a.path }, a.path),
      v && H.createElement(
        "button",
        { type: "button", className: oc, disabled: d?.state === "loading", onClick: () => r.command("files.extract", { workspaceId: n, path: a.path }) },
        d?.state === "loading" ? "Extracting…" : "Extract"
      ),
      !b && H.createElement("button", { type: "button", className: oc, onClick: () => T("quickLook") }, "Quick Look"),
      !b && H.createElement("button", { type: "button", className: oc, onClick: () => T("openDefault") }, "Open with Default App")
    ),
    d?.state === "ready" && H.createElement("p", { role: "status", className: "m-0 px-3 py-2 text-[0.75rem] text-subtext-0" }, `Extracted to ${d.destination}. Find it in the file tree.`),
    d?.state === "error" && H.createElement("p", { role: "alert", className: "m-0 px-3 py-2 text-[0.75rem] text-red" }, d.error),
    !g || s ? H.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0" },
      H.createElement("strong", { className: "text-fg" }, N),
      H.createElement("span", null, k)
    ) : u === "image" ? H.createElement(xw, { media: r.media, workspaceId: n, metadata: a, onFail: () => i(!0) }) : j && H.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0", "data-testid": "workspace-file-card" },
      H.createElement("strong", { className: "text-fg" }, a.name),
      H.createElement("span", null, `${hw[u]} · ${bw(a.size)}`),
      H.createElement("span", null, "Perch does not play or render this file. Open it in Quick Look or its default app.")
    )
  );
}
function _w(n, a = !1) {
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
  const s = r.split(".").at(-1) ?? "", i = {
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
  }, c = n.includes(".") && Object.hasOwn(i, s) ? i[s] : void 0;
  return c ? { kind: "language", tone: c[1], text: c[0] } : /\.(html?|vue|svelte)$/.test(r) ? { kind: "code", tone: "text-peach" } : { kind: "file", tone: "text-subtext-0" };
}
const kw = {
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
function Sw({ name: n, directory: a = !1, open: r = !1 }) {
  const { kind: s, tone: i, text: c } = _w(n, a);
  return /* @__PURE__ */ R.jsxs("svg", { className: Ct("size-[calc(14px*var(--zoom,1))] shrink-0", i), "data-file-icon": s, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.25", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    s === "react" ? /* @__PURE__ */ R.jsxs(R.Fragment, { children: [
      /* @__PURE__ */ R.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5" }),
      /* @__PURE__ */ R.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(60 8 8)" }),
      /* @__PURE__ */ R.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(120 8 8)" }),
      /* @__PURE__ */ R.jsx("circle", { cx: "8", cy: "8", r: "1" })
    ] }) : c ? /* @__PURE__ */ R.jsx("text", { x: "8", y: "11", textAnchor: "middle", fill: "currentColor", stroke: "none", fontSize: "8", fontWeight: "600", fontFamily: "var(--font-mono)", children: c }) : /* @__PURE__ */ R.jsx("path", { d: s === "folder" && r ? "M2 5V3h4l2 2h5v2M2 7h13l-2 6H2z" : kw[s] }),
    s === "branch" && /* @__PURE__ */ R.jsxs(R.Fragment, { children: [
      /* @__PURE__ */ R.jsx("circle", { cx: "4", cy: "3", r: "1.5" }),
      /* @__PURE__ */ R.jsx("circle", { cx: "4", cy: "13", r: "1.5" }),
      /* @__PURE__ */ R.jsx("circle", { cx: "12", cy: "3", r: "1.5" })
    ] }),
    s === "image" && /* @__PURE__ */ R.jsx("circle", { cx: "10.5", cy: "5", r: "1" })
  ] });
}
const Ew = { unmodified: "", modified: "M", added: "A", deleted: "D", renamed: "R", copied: "C", typeChanged: "T", untracked: "U", ignored: "I", conflicted: "!" }, Fm = (n) => typeof n == "string" ? Ew[n] ?? "?" : "?", Im = (n) => typeof n == "string" ? n === "unmodified" ? "unmodified" : n === "typeChanged" ? "type changed" : n : `unknown (${n.unknown})`;
function kh(n) {
  const a = Fm(n.index), r = Fm(n.worktree), s = a === "!" || r === "!", i = s ? "!" : n.staged && n.unstaged ? `${a || "?"}/${r || "?"}` : n.staged ? a : r || a, c = `Git · Index: ${Im(n.index)}; working tree: ${Im(n.worktree)}${n.originalPath ? `; from ${n.originalPath}` : ""}`, d = s || i.includes("D") ? "text-red" : i === "U" || i === "A" || i === "C" ? "text-green" : i.includes("?") || i === "I" ? "text-subtext-0" : "text-yellow";
  return { label: i, title: c, tone: d };
}
function Nw(n) {
  const a = /* @__PURE__ */ new Map();
  for (const r of n) {
    const s = r.path.replace(/\/+$/, "");
    if (a.set(s, { ...a.get(s), entry: r }), !kh(r).label || r.index === "ignored" || r.worktree === "ignored") continue;
    const i = [s];
    r.originalPath && (r.index === "renamed" || r.worktree === "renamed") && i.push(r.originalPath);
    for (const c of i) {
      let d = c.lastIndexOf("/");
      for (; d > 0; ) {
        const u = c.slice(0, d), p = a.get(u);
        a.set(u, { ...p, containsChanges: !0, conflicted: p?.conflicted || r.index === "conflicted" || r.worktree === "conflicted" }), d = u.lastIndexOf("/");
      }
    }
  }
  return a;
}
function zw({ decoration: n, directory: a = !1 }) {
  if (!n) return null;
  if (a && n.containsChanges) return /* @__PURE__ */ R.jsx("span", { className: Ct("ml-1 size-1 shrink-0 rounded-full", n.conflicted ? "bg-red" : "bg-yellow"), role: "img", "aria-label": n.conflicted ? "Contains Git conflicts" : "Contains Git changes", title: n.conflicted ? "Contains Git conflicts" : "Contains Git changes", "data-testid": "file-git-summary" });
  if (!n.entry) return null;
  const { label: r, title: s, tone: i } = kh(n.entry);
  return r ? /* @__PURE__ */ R.jsx("span", { className: Ct("ml-1 shrink-0 text-[10px] tabular-nums [font-family:var(--font-mono)]", i), "aria-label": s, title: s, "data-testid": "file-git-marker", children: r }) : null;
}
const Tw = "mode-switch group ml-auto flex items-center gap-[0.4rem] bg-transparent p-[0.2rem] [border:none] [font-family:inherit]", Sh = "text-[0.72rem] font-semibold tracking-[0.03em] text-overlay-1 uppercase [transition:color_0.15s_ease]", Cw = `${Sh} group-aria-[checked=false]:text-accent`, Mw = `${Sh} group-aria-checked:text-accent`, jw = "relative h-[1.3rem] w-[2.4rem] shrink-0 rounded-[999px] border border-overlay-0 bg-surface-1 [transition:background_0.15s_ease] group-aria-checked:border-accent group-aria-checked:bg-panel-bg", Aw = "absolute top-px left-px h-[1.1rem] w-[1.1rem] rounded-[50%] bg-fg [box-shadow:0_1px_2px_rgba(0,0,0,0.3)] [transition:transform_0.15s_ease,background_0.15s_ease] group-aria-checked:bg-accent group-aria-checked:[transform:translateX(1.1rem)]";
function Ow({
  mode: n,
  onChange: a,
  testId: r = "mode-switch",
  disabled: s = !1
}) {
  const i = n === "cli";
  return /* @__PURE__ */ R.jsxs(
    "button",
    {
      type: "button",
      className: Tw,
      "data-testid": r,
      role: "switch",
      "aria-checked": i,
      "aria-label": "Toggle UI / CLI mode",
      disabled: s,
      onClick: () => a(i ? "ui" : "cli"),
      children: [
        /* @__PURE__ */ R.jsx("span", { className: Ct("mode-switch__label mode-switch__label--ui", Cw), children: "UI" }),
        /* @__PURE__ */ R.jsx("span", { className: Ct("mode-switch__track", jw), children: /* @__PURE__ */ R.jsx("span", { className: Ct("mode-switch__thumb", Aw) }) }),
        /* @__PURE__ */ R.jsx("span", { className: Ct("mode-switch__label mode-switch__label--cli", Mw), children: "CLI" })
      ]
    }
  );
}
const Nl = function(n, a) {
  let i = n;
  const c = fr[a];
  let d = null, u = 0, p = null;
  const b = [], v = {}, h = function(w, y) {
    u = i * 4 + 17, d = (function(x) {
      const z = new Array(x);
      for (let S = 0; S < x; S += 1) {
        z[S] = new Array(x);
        for (let M = 0; M < x; M += 1)
          z[S][M] = null;
      }
      return z;
    })(u), g(0, 0), g(u - 7, 0), g(0, u - 7), T(), N(), U(w, y), i >= 7 && j(w), p == null && (p = Y(i, c, b)), E(p, y);
  }, g = function(w, y) {
    for (let x = -1; x <= 7; x += 1)
      if (!(w + x <= -1 || u <= w + x))
        for (let z = -1; z <= 7; z += 1)
          y + z <= -1 || u <= y + z || (0 <= x && x <= 6 && (z == 0 || z == 6) || 0 <= z && z <= 6 && (x == 0 || x == 6) || 2 <= x && x <= 4 && 2 <= z && z <= 4 ? d[w + x][y + z] = !0 : d[w + x][y + z] = !1);
  }, k = function() {
    let w = 0, y = 0;
    for (let x = 0; x < 8; x += 1) {
      h(!0, x);
      const z = ca.getLostPoint(v);
      (x == 0 || w > z) && (w = z, y = x);
    }
    return y;
  }, N = function() {
    for (let w = 8; w < u - 8; w += 1)
      d[w][6] == null && (d[w][6] = w % 2 == 0);
    for (let w = 8; w < u - 8; w += 1)
      d[6][w] == null && (d[6][w] = w % 2 == 0);
  }, T = function() {
    const w = ca.getPatternPosition(i);
    for (let y = 0; y < w.length; y += 1)
      for (let x = 0; x < w.length; x += 1) {
        const z = w[y], S = w[x];
        if (d[z][S] == null)
          for (let M = -2; M <= 2; M += 1)
            for (let B = -2; B <= 2; B += 1)
              M == -2 || M == 2 || B == -2 || B == 2 || M == 0 && B == 0 ? d[z + M][S + B] = !0 : d[z + M][S + B] = !1;
      }
  }, j = function(w) {
    const y = ca.getBCHTypeNumber(i);
    for (let x = 0; x < 18; x += 1) {
      const z = !w && (y >> x & 1) == 1;
      d[Math.floor(x / 3)][x % 3 + u - 8 - 3] = z;
    }
    for (let x = 0; x < 18; x += 1) {
      const z = !w && (y >> x & 1) == 1;
      d[x % 3 + u - 8 - 3][Math.floor(x / 3)] = z;
    }
  }, U = function(w, y) {
    const x = c << 3 | y, z = ca.getBCHTypeInfo(x);
    for (let S = 0; S < 15; S += 1) {
      const M = !w && (z >> S & 1) == 1;
      S < 6 ? d[S][8] = M : S < 8 ? d[S + 1][8] = M : d[u - 15 + S][8] = M;
    }
    for (let S = 0; S < 15; S += 1) {
      const M = !w && (z >> S & 1) == 1;
      S < 8 ? d[8][u - S - 1] = M : S < 9 ? d[8][15 - S - 1 + 1] = M : d[8][15 - S - 1] = M;
    }
    d[u - 8][8] = !w;
  }, E = function(w, y) {
    let x = -1, z = u - 1, S = 7, M = 0;
    const B = ca.getMaskFunction(y);
    for (let q = u - 1; q > 0; q -= 2)
      for (q == 6 && (q -= 1); ; ) {
        for (let F = 0; F < 2; F += 1)
          if (d[z][q - F] == null) {
            let D = !1;
            M < w.length && (D = (w[M] >>> S & 1) == 1), B(z, q - F) && (D = !D), d[z][q - F] = D, S -= 1, S == -1 && (M += 1, S = 7);
          }
        if (z += x, z < 0 || u <= z) {
          z -= x, x = -x;
          break;
        }
      }
  }, Q = function(w, y) {
    let x = 0, z = 0, S = 0;
    const M = new Array(y.length), B = new Array(y.length);
    for (let A = 0; A < y.length; A += 1) {
      const K = y[A].dataCount, P = y[A].totalCount - K;
      z = Math.max(z, K), S = Math.max(S, P), M[A] = new Array(K);
      for (let I = 0; I < M[A].length; I += 1)
        M[A][I] = 255 & w.getBuffer()[I + x];
      x += K;
      const X = ca.getErrorCorrectPolynomial(P), Z = xr(M[A], X.getLength() - 1).mod(X);
      B[A] = new Array(X.getLength() - 1);
      for (let I = 0; I < B[A].length; I += 1) {
        const at = I + Z.getLength() - B[A].length;
        B[A][I] = at >= 0 ? Z.getAt(at) : 0;
      }
    }
    let q = 0;
    for (let A = 0; A < y.length; A += 1)
      q += y[A].totalCount;
    const F = new Array(q);
    let D = 0;
    for (let A = 0; A < z; A += 1)
      for (let K = 0; K < y.length; K += 1)
        A < M[K].length && (F[D] = M[K][A], D += 1);
    for (let A = 0; A < S; A += 1)
      for (let K = 0; K < y.length; K += 1)
        A < B[K].length && (F[D] = B[K][A], D += 1);
    return F;
  }, Y = function(w, y, x) {
    const z = Pm.getRSBlocks(w, y), S = tp();
    for (let B = 0; B < x.length; B += 1) {
      const q = x[B];
      S.put(q.getMode(), 4), S.put(q.getLength(), ca.getLengthInBits(q.getMode(), w)), q.write(S);
    }
    let M = 0;
    for (let B = 0; B < z.length; B += 1)
      M += z[B].dataCount;
    if (S.getLengthInBits() > M * 8)
      throw "code length overflow. (" + S.getLengthInBits() + ">" + M * 8 + ")";
    for (S.getLengthInBits() + 4 <= M * 8 && S.put(0, 4); S.getLengthInBits() % 8 != 0; )
      S.putBit(!1);
    for (; !(S.getLengthInBits() >= M * 8 || (S.put(236, 8), S.getLengthInBits() >= M * 8)); )
      S.put(17, 8);
    return Q(S, z);
  };
  v.addData = function(w, y) {
    y = y || "Byte";
    let x = null;
    switch (y) {
      case "Numeric":
        x = Rw(w);
        break;
      case "Alphanumeric":
        x = Dw(w);
        break;
      case "Byte":
        x = Bw(w);
        break;
      case "Kanji":
        x = Hw(w);
        break;
      default:
        throw "mode:" + y;
    }
    b.push(x), p = null;
  }, v.isDark = function(w, y) {
    if (w < 0 || u <= w || y < 0 || u <= y)
      throw w + "," + y;
    return d[w][y];
  }, v.getModuleCount = function() {
    return u;
  }, v.make = function() {
    if (i < 1) {
      let w = 1;
      for (; w < 40; w++) {
        const y = Pm.getRSBlocks(w, c), x = tp();
        for (let S = 0; S < b.length; S++) {
          const M = b[S];
          x.put(M.getMode(), 4), x.put(M.getLength(), ca.getLengthInBits(M.getMode(), w)), M.write(x);
        }
        let z = 0;
        for (let S = 0; S < y.length; S++)
          z += y[S].dataCount;
        if (x.getLengthInBits() <= z * 8)
          break;
      }
      i = w;
    }
    h(!1, k());
  }, v.createTableTag = function(w, y) {
    w = w || 2, y = typeof y > "u" ? w * 4 : y;
    let x = "";
    x += '<table style="', x += " border-width: 0px; border-style: none;", x += " border-collapse: collapse;", x += " padding: 0px; margin: " + y + "px;", x += '">', x += "<tbody>";
    for (let z = 0; z < v.getModuleCount(); z += 1) {
      x += "<tr>";
      for (let S = 0; S < v.getModuleCount(); S += 1)
        x += '<td style="', x += " border-width: 0px; border-style: none;", x += " border-collapse: collapse;", x += " padding: 0px; margin: 0px;", x += " width: " + w + "px;", x += " height: " + w + "px;", x += " background-color: ", x += v.isDark(z, S) ? "#000000" : "#ffffff", x += ";", x += '"/>';
      x += "</tr>";
    }
    return x += "</tbody>", x += "</table>", x;
  }, v.createSvgTag = function(w, y, x, z) {
    let S = {};
    typeof arguments[0] == "object" && (S = arguments[0], w = S.cellSize, y = S.margin, x = S.alt, z = S.title), w = w || 2, y = typeof y > "u" ? w * 4 : y, x = typeof x == "string" ? { text: x } : x || {}, x.text = x.text || null, x.id = x.text ? x.id || "qrcode-description" : null, z = typeof z == "string" ? { text: z } : z || {}, z.text = z.text || null, z.id = z.text ? z.id || "qrcode-title" : null;
    const M = v.getModuleCount() * w + y * 2;
    let B, q, F, D, A = "", K;
    for (K = "l" + w + ",0 0," + w + " -" + w + ",0 0,-" + w + "z ", A += '<svg version="1.1" xmlns="http://www.w3.org/2000/svg"', A += S.scalable ? "" : ' width="' + M + 'px" height="' + M + 'px"', A += ' viewBox="0 0 ' + M + " " + M + '" ', A += ' preserveAspectRatio="xMinYMin meet"', A += z.text || x.text ? ' role="img" aria-labelledby="' + L([z.id, x.id].join(" ").trim()) + '"' : "", A += ">", A += z.text ? '<title id="' + L(z.id) + '">' + L(z.text) + "</title>" : "", A += x.text ? '<description id="' + L(x.id) + '">' + L(x.text) + "</description>" : "", A += '<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>', A += '<path d="', F = 0; F < v.getModuleCount(); F += 1)
      for (D = F * w + y, B = 0; B < v.getModuleCount(); B += 1)
        v.isDark(F, B) && (q = B * w + y, A += "M" + q + "," + D + K);
    return A += '" stroke="transparent" fill="black"/>', A += "</svg>", A;
  }, v.createDataURL = function(w, y) {
    w = w || 2, y = typeof y > "u" ? w * 4 : y;
    const x = v.getModuleCount() * w + y * 2, z = y, S = x - y;
    return Gw(x, x, function(M, B) {
      if (z <= M && M < S && z <= B && B < S) {
        const q = Math.floor((M - z) / w), F = Math.floor((B - z) / w);
        return v.isDark(F, q) ? 0 : 1;
      } else
        return 1;
    });
  }, v.createImgTag = function(w, y, x) {
    w = w || 2, y = typeof y > "u" ? w * 4 : y;
    const z = v.getModuleCount() * w + y * 2;
    let S = "";
    return S += "<img", S += ' src="', S += v.createDataURL(w, y), S += '"', S += ' width="', S += z, S += '"', S += ' height="', S += z, S += '"', x && (S += ' alt="', S += L(x), S += '"'), S += "/>", S;
  };
  const L = function(w) {
    let y = "";
    for (let x = 0; x < w.length; x += 1) {
      const z = w.charAt(x);
      switch (z) {
        case "<":
          y += "&lt;";
          break;
        case ">":
          y += "&gt;";
          break;
        case "&":
          y += "&amp;";
          break;
        case '"':
          y += "&quot;";
          break;
        default:
          y += z;
          break;
      }
    }
    return y;
  }, J = function(w) {
    w = typeof w > "u" ? 2 : w;
    const x = v.getModuleCount() * 1 + w * 2, z = w, S = x - w;
    let M, B, q, F, D;
    const A = {
      "██": "█",
      "█ ": "▀",
      " █": "▄",
      "  ": " "
    }, K = {
      "██": "▀",
      "█ ": "▀",
      " █": " ",
      "  ": " "
    };
    let P = "";
    for (M = 0; M < x; M += 2) {
      for (q = Math.floor((M - z) / 1), F = Math.floor((M + 1 - z) / 1), B = 0; B < x; B += 1)
        D = "█", z <= B && B < S && z <= M && M < S && v.isDark(q, Math.floor((B - z) / 1)) && (D = " "), z <= B && B < S && z <= M + 1 && M + 1 < S && v.isDark(F, Math.floor((B - z) / 1)) ? D += " " : D += "█", P += w < 1 && M + 1 >= S ? K[D] : A[D];
      P += `
`;
    }
    return x % 2 && w > 0 ? P.substring(0, P.length - x - 1) + Array(x + 1).join("▀") : P.substring(0, P.length - 1);
  };
  return v.createASCII = function(w, y) {
    if (w = w || 1, w < 2)
      return J(y);
    w -= 1, y = typeof y > "u" ? w * 2 : y;
    const x = v.getModuleCount() * w + y * 2, z = y, S = x - y;
    let M, B, q, F;
    const D = Array(w + 1).join("██"), A = Array(w + 1).join("  ");
    let K = "", P = "";
    for (M = 0; M < x; M += 1) {
      for (q = Math.floor((M - z) / w), P = "", B = 0; B < x; B += 1)
        F = 1, z <= B && B < S && z <= M && M < S && v.isDark(q, Math.floor((B - z) / w)) && (F = 0), P += F ? D : A;
      for (q = 0; q < w; q += 1)
        K += P + `
`;
    }
    return K.substring(0, K.length - 1);
  }, v.renderTo2dContext = function(w, y) {
    y = y || 2;
    const x = v.getModuleCount();
    for (let z = 0; z < x; z++)
      for (let S = 0; S < x; S++)
        w.fillStyle = v.isDark(z, S) ? "black" : "white", w.fillRect(S * y, z * y, y, y);
  }, v;
};
Nl.stringToBytes = function(n) {
  const a = [];
  for (let r = 0; r < n.length; r += 1) {
    const s = n.charCodeAt(r);
    a.push(s & 255);
  }
  return a;
};
Nl.createStringToBytes = function(n, a) {
  const r = (function() {
    const i = qw(n), c = function() {
      const p = i.read();
      if (p == -1) throw "eof";
      return p;
    };
    let d = 0;
    const u = {};
    for (; ; ) {
      const p = i.read();
      if (p == -1) break;
      const b = c(), v = c(), h = c(), g = String.fromCharCode(p << 8 | b), k = v << 8 | h;
      u[g] = k, d += 1;
    }
    if (d != a)
      throw d + " != " + a;
    return u;
  })(), s = 63;
  return function(i) {
    const c = [];
    for (let d = 0; d < i.length; d += 1) {
      const u = i.charCodeAt(d);
      if (u < 128)
        c.push(u);
      else {
        const p = r[i.charAt(d)];
        typeof p == "number" ? (p & 255) == p ? c.push(p) : (c.push(p >>> 8), c.push(p & 255)) : c.push(s);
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
}, fr = {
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
  ], a = 1335, r = 7973, s = 21522, i = {}, c = function(d) {
    let u = 0;
    for (; d != 0; )
      u += 1, d >>>= 1;
    return u;
  };
  return i.getBCHTypeInfo = function(d) {
    let u = d << 10;
    for (; c(u) - c(a) >= 0; )
      u ^= a << c(u) - c(a);
    return (d << 10 | u) ^ s;
  }, i.getBCHTypeNumber = function(d) {
    let u = d << 12;
    for (; c(u) - c(r) >= 0; )
      u ^= r << c(u) - c(r);
    return d << 12 | u;
  }, i.getPatternPosition = function(d) {
    return n[d - 1];
  }, i.getMaskFunction = function(d) {
    switch (d) {
      case oa.PATTERN000:
        return function(u, p) {
          return (u + p) % 2 == 0;
        };
      case oa.PATTERN001:
        return function(u, p) {
          return u % 2 == 0;
        };
      case oa.PATTERN010:
        return function(u, p) {
          return p % 3 == 0;
        };
      case oa.PATTERN011:
        return function(u, p) {
          return (u + p) % 3 == 0;
        };
      case oa.PATTERN100:
        return function(u, p) {
          return (Math.floor(u / 2) + Math.floor(p / 3)) % 2 == 0;
        };
      case oa.PATTERN101:
        return function(u, p) {
          return u * p % 2 + u * p % 3 == 0;
        };
      case oa.PATTERN110:
        return function(u, p) {
          return (u * p % 2 + u * p % 3) % 2 == 0;
        };
      case oa.PATTERN111:
        return function(u, p) {
          return (u * p % 3 + (u + p) % 2) % 2 == 0;
        };
      default:
        throw "bad maskPattern:" + d;
    }
  }, i.getErrorCorrectPolynomial = function(d) {
    let u = xr([1], 0);
    for (let p = 0; p < d; p += 1)
      u = u.multiply(xr([1, ua.gexp(p)], 0));
    return u;
  }, i.getLengthInBits = function(d, u) {
    if (1 <= u && u < 10)
      switch (d) {
        case we.MODE_NUMBER:
          return 10;
        case we.MODE_ALPHA_NUM:
          return 9;
        case we.MODE_8BIT_BYTE:
          return 8;
        case we.MODE_KANJI:
          return 8;
        default:
          throw "mode:" + d;
      }
    else if (u < 27)
      switch (d) {
        case we.MODE_NUMBER:
          return 12;
        case we.MODE_ALPHA_NUM:
          return 11;
        case we.MODE_8BIT_BYTE:
          return 16;
        case we.MODE_KANJI:
          return 10;
        default:
          throw "mode:" + d;
      }
    else if (u < 41)
      switch (d) {
        case we.MODE_NUMBER:
          return 14;
        case we.MODE_ALPHA_NUM:
          return 13;
        case we.MODE_8BIT_BYTE:
          return 16;
        case we.MODE_KANJI:
          return 12;
        default:
          throw "mode:" + d;
      }
    else
      throw "type:" + u;
  }, i.getLostPoint = function(d) {
    const u = d.getModuleCount();
    let p = 0;
    for (let h = 0; h < u; h += 1)
      for (let g = 0; g < u; g += 1) {
        let k = 0;
        const N = d.isDark(h, g);
        for (let T = -1; T <= 1; T += 1)
          if (!(h + T < 0 || u <= h + T))
            for (let j = -1; j <= 1; j += 1)
              g + j < 0 || u <= g + j || T == 0 && j == 0 || N == d.isDark(h + T, g + j) && (k += 1);
        k > 5 && (p += 3 + k - 5);
      }
    for (let h = 0; h < u - 1; h += 1)
      for (let g = 0; g < u - 1; g += 1) {
        let k = 0;
        d.isDark(h, g) && (k += 1), d.isDark(h + 1, g) && (k += 1), d.isDark(h, g + 1) && (k += 1), d.isDark(h + 1, g + 1) && (k += 1), (k == 0 || k == 4) && (p += 3);
      }
    for (let h = 0; h < u; h += 1)
      for (let g = 0; g < u - 6; g += 1)
        d.isDark(h, g) && !d.isDark(h, g + 1) && d.isDark(h, g + 2) && d.isDark(h, g + 3) && d.isDark(h, g + 4) && !d.isDark(h, g + 5) && d.isDark(h, g + 6) && (p += 40);
    for (let h = 0; h < u; h += 1)
      for (let g = 0; g < u - 6; g += 1)
        d.isDark(g, h) && !d.isDark(g + 1, h) && d.isDark(g + 2, h) && d.isDark(g + 3, h) && d.isDark(g + 4, h) && !d.isDark(g + 5, h) && d.isDark(g + 6, h) && (p += 40);
    let b = 0;
    for (let h = 0; h < u; h += 1)
      for (let g = 0; g < u; g += 1)
        d.isDark(g, h) && (b += 1);
    const v = Math.abs(100 * b / u / u - 50) / 5;
    return p += v * 10, p;
  }, i;
})(), ua = (function() {
  const n = new Array(256), a = new Array(256);
  for (let s = 0; s < 8; s += 1)
    n[s] = 1 << s;
  for (let s = 8; s < 256; s += 1)
    n[s] = n[s - 4] ^ n[s - 5] ^ n[s - 6] ^ n[s - 8];
  for (let s = 0; s < 255; s += 1)
    a[n[s]] = s;
  const r = {};
  return r.glog = function(s) {
    if (s < 1)
      throw "glog(" + s + ")";
    return a[s];
  }, r.gexp = function(s) {
    for (; s < 0; )
      s += 255;
    for (; s >= 256; )
      s -= 255;
    return n[s];
  }, r;
})(), xr = function(n, a) {
  if (typeof n.length > "u")
    throw n.length + "/" + a;
  const r = (function() {
    let i = 0;
    for (; i < n.length && n[i] == 0; )
      i += 1;
    const c = new Array(n.length - i + a);
    for (let d = 0; d < n.length - i; d += 1)
      c[d] = n[d + i];
    return c;
  })(), s = {};
  return s.getAt = function(i) {
    return r[i];
  }, s.getLength = function() {
    return r.length;
  }, s.multiply = function(i) {
    const c = new Array(s.getLength() + i.getLength() - 1);
    for (let d = 0; d < s.getLength(); d += 1)
      for (let u = 0; u < i.getLength(); u += 1)
        c[d + u] ^= ua.gexp(ua.glog(s.getAt(d)) + ua.glog(i.getAt(u)));
    return xr(c, 0);
  }, s.mod = function(i) {
    if (s.getLength() - i.getLength() < 0)
      return s;
    const c = ua.glog(s.getAt(0)) - ua.glog(i.getAt(0)), d = new Array(s.getLength());
    for (let u = 0; u < s.getLength(); u += 1)
      d[u] = s.getAt(u);
    for (let u = 0; u < i.getLength(); u += 1)
      d[u] ^= ua.gexp(ua.glog(i.getAt(u)) + c);
    return xr(d, 0).mod(i);
  }, s;
}, Pm = (function() {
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
  ], a = function(i, c) {
    const d = {};
    return d.totalCount = i, d.dataCount = c, d;
  }, r = {}, s = function(i, c) {
    switch (c) {
      case fr.L:
        return n[(i - 1) * 4 + 0];
      case fr.M:
        return n[(i - 1) * 4 + 1];
      case fr.Q:
        return n[(i - 1) * 4 + 2];
      case fr.H:
        return n[(i - 1) * 4 + 3];
      default:
        return;
    }
  };
  return r.getRSBlocks = function(i, c) {
    const d = s(i, c);
    if (typeof d > "u")
      throw "bad rs block @ typeNumber:" + i + "/errorCorrectionLevel:" + c;
    const u = d.length / 3, p = [];
    for (let b = 0; b < u; b += 1) {
      const v = d[b * 3 + 0], h = d[b * 3 + 1], g = d[b * 3 + 2];
      for (let k = 0; k < v; k += 1)
        p.push(a(h, g));
    }
    return p;
  }, r;
})(), tp = function() {
  const n = [];
  let a = 0;
  const r = {};
  return r.getBuffer = function() {
    return n;
  }, r.getAt = function(s) {
    const i = Math.floor(s / 8);
    return (n[i] >>> 7 - s % 8 & 1) == 1;
  }, r.put = function(s, i) {
    for (let c = 0; c < i; c += 1)
      r.putBit((s >>> i - c - 1 & 1) == 1);
  }, r.getLengthInBits = function() {
    return a;
  }, r.putBit = function(s) {
    const i = Math.floor(a / 8);
    n.length <= i && n.push(0), s && (n[i] |= 128 >>> a % 8), a += 1;
  }, r;
}, Rw = function(n) {
  const a = we.MODE_NUMBER, r = n, s = {};
  s.getMode = function() {
    return a;
  }, s.getLength = function(d) {
    return r.length;
  }, s.write = function(d) {
    const u = r;
    let p = 0;
    for (; p + 2 < u.length; )
      d.put(i(u.substring(p, p + 3)), 10), p += 3;
    p < u.length && (u.length - p == 1 ? d.put(i(u.substring(p, p + 1)), 4) : u.length - p == 2 && d.put(i(u.substring(p, p + 2)), 7));
  };
  const i = function(d) {
    let u = 0;
    for (let p = 0; p < d.length; p += 1)
      u = u * 10 + c(d.charAt(p));
    return u;
  }, c = function(d) {
    if ("0" <= d && d <= "9")
      return d.charCodeAt(0) - 48;
    throw "illegal char :" + d;
  };
  return s;
}, Dw = function(n) {
  const a = we.MODE_ALPHA_NUM, r = n, s = {};
  s.getMode = function() {
    return a;
  }, s.getLength = function(c) {
    return r.length;
  }, s.write = function(c) {
    const d = r;
    let u = 0;
    for (; u + 1 < d.length; )
      c.put(
        i(d.charAt(u)) * 45 + i(d.charAt(u + 1)),
        11
      ), u += 2;
    u < d.length && c.put(i(d.charAt(u)), 6);
  };
  const i = function(c) {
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
  return s;
}, Bw = function(n) {
  const a = we.MODE_8BIT_BYTE, r = Nl.stringToBytes(n), s = {};
  return s.getMode = function() {
    return a;
  }, s.getLength = function(i) {
    return r.length;
  }, s.write = function(i) {
    for (let c = 0; c < r.length; c += 1)
      i.put(r[c], 8);
  }, s;
}, Hw = function(n) {
  const a = we.MODE_KANJI, r = Nl.stringToBytes;
  (function(c, d) {
    const u = r(c);
    if (u.length != 2 || (u[0] << 8 | u[1]) != d)
      throw "sjis not supported.";
  })("友", 38726);
  const s = r(n), i = {};
  return i.getMode = function() {
    return a;
  }, i.getLength = function(c) {
    return ~~(s.length / 2);
  }, i.write = function(c) {
    const d = s;
    let u = 0;
    for (; u + 1 < d.length; ) {
      let p = (255 & d[u]) << 8 | 255 & d[u + 1];
      if (33088 <= p && p <= 40956)
        p -= 33088;
      else if (57408 <= p && p <= 60351)
        p -= 49472;
      else
        throw "illegal char at " + (u + 1) + "/" + p;
      p = (p >>> 8 & 255) * 192 + (p & 255), c.put(p, 13), u += 2;
    }
    if (u < d.length)
      throw "illegal char at " + (u + 1);
  }, i;
}, Eh = function() {
  const n = [], a = {};
  return a.writeByte = function(r) {
    n.push(r & 255);
  }, a.writeShort = function(r) {
    a.writeByte(r), a.writeByte(r >>> 8);
  }, a.writeBytes = function(r, s, i) {
    s = s || 0, i = i || r.length;
    for (let c = 0; c < i; c += 1)
      a.writeByte(r[c + s]);
  }, a.writeString = function(r) {
    for (let s = 0; s < r.length; s += 1)
      a.writeByte(r.charCodeAt(s));
  }, a.toByteArray = function() {
    return n;
  }, a.toString = function() {
    let r = "";
    r += "[";
    for (let s = 0; s < n.length; s += 1)
      s > 0 && (r += ","), r += n[s];
    return r += "]", r;
  }, a;
}, Uw = function() {
  let n = 0, a = 0, r = 0, s = "";
  const i = {}, c = function(u) {
    s += String.fromCharCode(d(u & 63));
  }, d = function(u) {
    if (u < 0)
      throw "n:" + u;
    if (u < 26)
      return 65 + u;
    if (u < 52)
      return 97 + (u - 26);
    if (u < 62)
      return 48 + (u - 52);
    if (u == 62)
      return 43;
    if (u == 63)
      return 47;
    throw "n:" + u;
  };
  return i.writeByte = function(u) {
    for (n = n << 8 | u & 255, a += 8, r += 1; a >= 6; )
      c(n >>> a - 6), a -= 6;
  }, i.flush = function() {
    if (a > 0 && (c(n << 6 - a), n = 0, a = 0), r % 3 != 0) {
      const u = 3 - r % 3;
      for (let p = 0; p < u; p += 1)
        s += "=";
    }
  }, i.toString = function() {
    return s;
  }, i;
}, qw = function(n) {
  const a = n;
  let r = 0, s = 0, i = 0;
  const c = {};
  c.read = function() {
    for (; i < 8; ) {
      if (r >= a.length) {
        if (i == 0)
          return -1;
        throw "unexpected end of file./" + i;
      }
      const p = a.charAt(r);
      if (r += 1, p == "=")
        return i = 0, -1;
      if (p.match(/^\s$/))
        continue;
      s = s << 6 | d(p.charCodeAt(0)), i += 6;
    }
    const u = s >>> i - 8 & 255;
    return i -= 8, u;
  };
  const d = function(u) {
    if (65 <= u && u <= 90)
      return u - 65;
    if (97 <= u && u <= 122)
      return u - 97 + 26;
    if (48 <= u && u <= 57)
      return u - 48 + 52;
    if (u == 43)
      return 62;
    if (u == 47)
      return 63;
    throw "c:" + u;
  };
  return c;
}, Lw = function(n, a) {
  const r = n, s = a, i = new Array(n * a), c = {};
  c.setPixel = function(b, v, h) {
    i[v * r + b] = h;
  }, c.write = function(b) {
    b.writeString("GIF87a"), b.writeShort(r), b.writeShort(s), b.writeByte(128), b.writeByte(0), b.writeByte(0), b.writeByte(0), b.writeByte(0), b.writeByte(0), b.writeByte(255), b.writeByte(255), b.writeByte(255), b.writeString(","), b.writeShort(0), b.writeShort(0), b.writeShort(r), b.writeShort(s), b.writeByte(0);
    const v = 2, h = u(v);
    b.writeByte(v);
    let g = 0;
    for (; h.length - g > 255; )
      b.writeByte(255), b.writeBytes(h, g, 255), g += 255;
    b.writeByte(h.length - g), b.writeBytes(h, g, h.length - g), b.writeByte(0), b.writeString(";");
  };
  const d = function(b) {
    const v = b;
    let h = 0, g = 0;
    const k = {};
    return k.write = function(N, T) {
      if (N >>> T)
        throw "length over";
      for (; h + T >= 8; )
        v.writeByte(255 & (N << h | g)), T -= 8 - h, N >>>= 8 - h, g = 0, h = 0;
      g = N << h | g, h = h + T;
    }, k.flush = function() {
      h > 0 && v.writeByte(g);
    }, k;
  }, u = function(b) {
    const v = 1 << b, h = (1 << b) + 1;
    let g = b + 1;
    const k = p();
    for (let E = 0; E < v; E += 1)
      k.add(String.fromCharCode(E));
    k.add(String.fromCharCode(v)), k.add(String.fromCharCode(h));
    const N = Eh(), T = d(N);
    T.write(v, g);
    let j = 0, U = String.fromCharCode(i[j]);
    for (j += 1; j < i.length; ) {
      const E = String.fromCharCode(i[j]);
      j += 1, k.contains(U + E) ? U = U + E : (T.write(k.indexOf(U), g), k.size() < 4095 && (k.size() == 1 << g && (g += 1), k.add(U + E)), U = E);
    }
    return T.write(k.indexOf(U), g), T.write(h, g), T.flush(), N.toByteArray();
  }, p = function() {
    const b = {};
    let v = 0;
    const h = {};
    return h.add = function(g) {
      if (h.contains(g))
        throw "dup key:" + g;
      b[g] = v, v += 1;
    }, h.size = function() {
      return v;
    }, h.indexOf = function(g) {
      return b[g];
    }, h.contains = function(g) {
      return typeof b[g] < "u";
    }, h;
  };
  return c;
}, Gw = function(n, a, r) {
  const s = Lw(n, a);
  for (let u = 0; u < a; u += 1)
    for (let p = 0; p < n; p += 1)
      s.setPixel(p, u, r(p, u));
  const i = Eh();
  s.write(i);
  const c = Uw(), d = i.toByteArray();
  for (let u = 0; u < d.length; u += 1)
    c.writeByte(d[u]);
  return c.flush(), "data:image/gif;base64," + c;
};
Nl.stringToBytes;
function Yw({ text: n }) {
  const { size: a, path: r } = H.useMemo(() => {
    const s = Nl(0, "M");
    s.addData(n), s.make();
    const i = s.getModuleCount();
    let c = "";
    for (let d = 0; d < i; d++)
      for (let u = 0; u < i; u++) s.isDark(d, u) && (c += `M${u} ${d}h1v1h-1z`);
    return { size: i, path: c };
  }, [n]);
  return /* @__PURE__ */ R.jsxs(
    "svg",
    {
      viewBox: `-4 -4 ${a + 8} ${a + 8}`,
      shapeRendering: "crispEdges",
      role: "img",
      "aria-label": "Pairing QR code",
      "data-testid": "pair-qr",
      className: "h-44 w-44 shrink-0 rounded-ui",
      children: [
        /* @__PURE__ */ R.jsx("rect", { x: -4, y: -4, width: a + 8, height: a + 8, fill: "#fff" }),
        /* @__PURE__ */ R.jsx("path", { d: r, fill: "#000" })
      ]
    }
  );
}
const wr = H.createContext(""), Ac = (n, a) => typeof n == "string" && n.toLowerCase().includes(a);
function Kw({ title: n, description: a, children: r, testId: s, ariaLabel: i }) {
  const c = H.useContext(wr), d = c !== "" && Ac(n, c);
  return (
    // While searching, a group with no matching row (and no matching title) hides itself.
    /* @__PURE__ */ R.jsxs("section", { className: c && !d ? "mb-8 not-has-[[data-setting-row]]:hidden" : "mb-8", "data-testid": s, "aria-label": i, children: [
      n && /* @__PURE__ */ R.jsx("h3", { className: `m-0 text-[0.9rem] font-medium text-fg ${a ? "mb-1" : "mb-3"}`, children: n }),
      a && /* @__PURE__ */ R.jsx("p", { className: "m-0 mb-3 text-[0.8rem] text-subtext-0", children: a }),
      /* @__PURE__ */ R.jsx("div", { className: "rounded-ui bg-surface-0 px-4", children: /* @__PURE__ */ R.jsx(wr.Provider, { value: d ? "" : c, children: r }) })
    ] })
  );
}
const Vw = /* @__PURE__ */ new Set(["input", "select", "textarea"]), Qw = (n, a) => {
  if (!H.isValidElement(n) || typeof n.type != "string" || !Vw.has(n.type)) return n;
  const r = n.props;
  return r["aria-label"] || r["aria-labelledby"] ? n : H.cloneElement(n, { "aria-labelledby": a });
};
function Xw({ title: n, description: a, children: r, testId: s }) {
  const i = H.useContext(wr), c = H.useId();
  return i && !Ac(n, i) && !Ac(a, i) ? null : /* @__PURE__ */ R.jsxs("div", { "data-setting-row": !0, "data-testid": s, className: "flex items-center justify-between gap-6 py-[0.8rem] max-[700px]:flex-wrap max-[700px]:gap-y-2", children: [
    /* @__PURE__ */ R.jsxs("div", { className: "min-w-0 max-[700px]:flex-1 max-[700px]:basis-56", children: [
      /* @__PURE__ */ R.jsx("div", { id: c, className: "text-[0.85rem] text-fg", children: n }),
      a && /* @__PURE__ */ R.jsx("div", { className: "mt-[0.15rem] text-[0.75rem] text-subtext-0", children: a })
    ] }),
    r && /* @__PURE__ */ R.jsx("div", { className: "flex shrink-0 items-center gap-2", children: H.Children.map(r, (d) => Qw(d, c)) })
  ] });
}
function Zw({ checked: n, onChange: a, testId: r, label: s, disabled: i }) {
  return /* @__PURE__ */ R.jsx(
    "input",
    {
      type: "checkbox",
      role: "switch",
      "aria-label": s,
      "data-testid": r,
      checked: n,
      disabled: i,
      onChange: (c) => a(c.target.checked),
      className: "relative h-[1.25rem] w-[2.25rem] shrink-0 cursor-pointer disabled:cursor-default disabled:opacity-[0.55] appearance-none rounded-full border border-overlay-1 bg-overlay-0 [transition:background_0.12s_ease] before:absolute before:top-[calc(0.15rem-1px)] before:left-[calc(0.15rem-1px)] before:h-[0.95rem] before:w-[0.95rem] before:rounded-full before:bg-fg before:content-[''] before:[transition:transform_0.12s_ease] checked:border-accent checked:bg-accent checked:before:translate-x-[1rem] checked:before:bg-panel-bg focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:2px]"
    }
  );
}
//! The Settings pages' shared parts for `@perch/sdk` 1.8 (`sdk.ts` re-exports and lists them). Each wraps the host
//! component or class string the pages are drawn with and owns no state. `SettingsGroup` and `SettingRow` are the
//! host's own, so the Settings search (`SettingsQuery`) filters a copy's rows exactly as it filters Perch's.
const Jw = () => H.useContext(wr), $w = {
  select: Pc,
  selectHost: Qx,
  input: Xx,
  inputPort: Zx,
  inputWide: Jx,
  addRow: $x,
  list: Wx,
  hostRow: Ix,
  name: Px,
  addr: tw,
  muted: Kx,
  empty: Vx,
  primary: ew,
  secondary: nw,
  danger: aw,
  catalogToggle: Yx
};
//! State the host keeps for a resource rather than for one view of it (`useResourceState`, `@perch/sdk` 1.4): a
//! review's unsent commit message and comment, its pending batch and its operation id, keyed by the screen's
//! own name for the resource (`review:<workspace>:commit`). Every view and copy that names the same key shares the
//! value, and it outlives a reload or swap of the screen's code, a released hidden copy and the phone/desktop
//! layouts trading places. In memory: a page reload starts empty (durable drafts live in their own services).
const Ww = 512, yn = globalThis.__perchResources ??= /* @__PURE__ */ new Map(), gr = /* @__PURE__ */ new Map();
function Nh(n, a) {
  yn.delete(n), yn.set(n, a);
  for (const r of yn.keys()) {
    if (yn.size <= Ww) break;
    gr.get(r)?.size || yn.delete(r);
  }
}
function Fw(n, a) {
  return yn.has(n) ? yn.get(n) : a;
}
function Iw(n, a, r) {
  const s = Fw(n, r), i = typeof a == "function" ? a(s) : a;
  if (!(yn.has(n) && Object.is(i, s))) {
    Nh(n, i);
    for (const c of [...gr.get(n) ?? []]) c();
  }
}
function Pw(n, a) {
  if (typeof n != "string" || !n) throw new Error("useResourceState needs a non-empty key.");
  yn.has(n) || Nh(n, a);
  const r = H.useCallback((c) => {
    const d = gr.get(n) ?? /* @__PURE__ */ new Set();
    return gr.set(n, d), d.add(c), () => {
      d.delete(c), d.size || gr.delete(n);
    };
  }, [n]), s = H.useSyncExternalStore(r, () => yn.get(n)), i = H.useCallback((c) => Iw(n, c, a), [n]);
  return [s, i];
}
const t4 = "[--radius:var(--radius-pane)] rounded-soft bg-surface-1/70 shadow-[0_6px_20px_rgba(0,0,0,0.3)] backdrop-blur-xl backdrop-saturate-150", e4 = "hover:bg-transparent hover:text-subtext-0 active:bg-surface-1 active:text-fg";
function n4(n, a = 48, r) {
  const s = r?.replace(/\/+$/, ""), i = s && n === s ? "~" : s && n.startsWith(`${s}/`) ? `~${n.slice(s.length)}` : n;
  if (i.length <= a) return i;
  const [c = "", ...d] = i.split("/"), u = [d.pop() ?? ""];
  for (; d.length && `${c}/…/${d[d.length - 1]}/${u.join("/")}`.length <= a; ) u.unshift(d.pop());
  const p = u.join("/"), b = a - c.length - 3;
  if (p.length <= b) return `${c}/…/${p}`;
  const v = Math.max(1, Math.floor((b - 1) / 2));
  return `${c}/…/${p.slice(0, Math.max(1, b - 1 - v))}…${p.slice(-v)}`;
}
//! The native `ws.ts` for the web's chat modules (`chatSession.ts` and what it imports): no socket of its own. A message
//! goes to the core through the window (`perch.chatExchange`): the agent's `agent.ui.*` and any that carries an input
//! lease (`generation`) on the agent tab's own terminal connection, which holds that lease, and the rest (an answer
//! that names no lease too) on the window's. The core's reply comes back to the modules' `onMessage` listeners under the request id they sent.
const Oc = /* @__PURE__ */ new Set(), ep = /* @__PURE__ */ new Set(), a4 = (n) => n.type.startsWith("agent.ui.") || n.generation !== void 0;
function ii(n) {
  for (const a of [...Oc])
    try {
      a(n);
    } catch (r) {
      console.error(`chat: ${r?.message ?? r}`);
    }
}
let np = null;
function l4() {
  const n = ct().chatBroadcasts(np);
  np = n.seq;
  for (const a of n.messages) ii(a);
}
async function au(n) {
  const a = await ct().chatExchange(n.sessionId ?? "", n, a4(n));
  return a && typeof a == "object" && n.requestId !== void 0 ? { ...a, requestId: n.requestId } : a;
}
const Xt = {
  send(n) {
    au(n).then(ii, (a) => {
      n.requestId !== void 0 && ii({ type: "error", requestId: n.requestId, message: String(a?.message ?? a) });
    });
  },
  onMessage(n) {
    return Oc.add(n), () => Oc.delete(n);
  },
  // ponytail: the window's connection drops are not told here; a request the core never answers times out as the
  // web's does. Tell these listeners from `chatStore().connected` if a module needs the drop itself.
  onConnectionChange(n) {
    return ep.add(n), () => ep.delete(n);
  }
};
//! The native `store` for the web's chat modules: the parts of the web's Zustand store they read (`usePerchStore`),
//! from the window's own data (`perch.chatStore()`), plus the composer's commands (`commands.list`) asked here.
let br = {};
const cc = /* @__PURE__ */ new Set(), Rc = /* @__PURE__ */ new Set(), r4 = () => {
  for (const n of [...Rc]) n();
};
function s4(n) {
  !n || cc.has(n) || (cc.add(n), au({ type: "commands.list", sessionId: n }).then((a) => {
    a?.type === "commands.list" && (br = { ...br, [n]: { claude: a.claude ?? [], codex: a.codex ?? [], pi: a.pi ?? [], omp: a.omp ?? [] } }, r4());
  }, () => cc.delete(n)));
}
const i4 = (n) => {
  ct().command("session.open", { id: n });
};
let Hs = null;
function zh() {
  const n = ct().chatStore();
  if (Hs?.window === n && Hs.commands === br) return Hs.state;
  const a = {
    connected: n.connected,
    sessions: n.sessions,
    activeHostId: "local",
    workspaceProjects: n.workspaceProjects,
    serverInfo: { capabilities: n.capabilities },
    workspaceCapabilitiesByHost: n.hostCapabilities,
    sessionCommands: br,
    fetchCommands: s4,
    switchSession: i4
  };
  return Hs = { window: n, commands: br, state: a }, a;
}
function o4(n) {
  Rc.add(n);
  const a = ct().subscribe(n);
  return () => {
    Rc.delete(n), a();
  };
}
function Ut(n) {
  return H.useSyncExternalStore(o4, () => n(zh()));
}
Ut.getState = zh;
//! The native `agentTerminals.ts`: the chat does not open a terminal of its own. It rides on the one its tab already
//! attached (`perch.chatView`: attached, who holds the input), so switching between the tab's Chat and Terminal opens,
//! releases and resizes nothing, and typing in either is one input lease (the window fills a frame's `generation`).
function c4(n) {
  return ct().chatView(n)?.controlling ? null : void 0;
}
function u4(n) {
  return H.useSyncExternalStore((a) => ct().subscribe(a), () => !ct().chatView(n)?.down);
}
function d4(n, a, r, s, i, c, d) {
  let u = !1, p = !1, b = null, v = !1, h;
  const g = new Promise((T) => {
    h = T;
  }), k = () => {
    if (u) return;
    l4();
    const T = ct().chatView(n);
    T !== b && (b = T, fi(() => {
      !p && T.live && (p = !0, i(n, T.lifecycle ?? {}, ""), h()), p && d(T.lifecycle, T.controlling, !1);
    }), T.exited && !v && ii({ type: "terminal.exit", terminalId: n }), v = T.exited);
  }, N = ct().subscribe(k);
  return k(), {
    ready: g,
    release: () => {
      u = !0, N();
    },
    takeControl: async (T = !1) => {
      const j = ct().chatView(n);
      u || j.controlling || T && j.inputElsewhere || ct().chatTakeControl(n);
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
class Qs extends Error {
  constructor(a, r = !1) {
    super(a), this.uncertain = r;
  }
}
function ap(n, a, r, s, i) {
  const c = s.filter(([d, u]) => i.get(d)?.[0] !== u).map(([d]) => d);
  if (c.length) for (const [d, u, p] of ct().chatParts(n, a, r, c)) i.set(d, [u, p]);
  if (i.size > s.length) {
    const d = new Set(s.map(([u]) => u));
    for (const u of i.keys()) d.has(u) || i.delete(u);
  }
  return s.map(([d]) => i.get(d)?.[1]).filter((d) => d !== void 0);
}
function f4(n, a, r) {
  const s = /* @__PURE__ */ new Map(), i = /* @__PURE__ */ new Map();
  let c = null, d = !1;
  const u = () => {
    if (d) return;
    const b = ct().chatFeed(n, a);
    if (!b || b.revision === c) return;
    c = b.revision;
    const v = { ...b.head, messages: ap(n, a, "messages", b.messages, s) };
    b.head.transcript && (v.transcript = { ...b.head.transcript, blocks: ap(n, a, "blocks", b.blocks, i) }), fi(() => r(v));
  }, p = ct().subscribe(u);
  return u(), () => {
    d = !0, p();
  };
}
const m4 = 15e3;
let uc = 0;
function Gn(n) {
  return uc >= 32 ? Promise.reject(new Error("Too many pending actions. Wait for the CLI to respond.")) : (uc++, new Promise((a, r) => {
    const s = setTimeout(() => r(new Qs("The CLI has not confirmed this action. Reconnect to inspect the conversation before sending again.", !0)), m4);
    au(n).then((i) => {
      i?.type === "error" ? r(new Qs(i.message, i.code === "native_ui_delivery_unconfirmed")) : i?.sessionId !== n.sessionId || i.type === "agent.ui.snapshot" && i.providerId !== n.providerId ? r(new Error("Unexpected native CLI response")) : a(i);
    }, (i) => {
      const c = String(i?.message ?? i);
      r(new Qs(c, !c.includes("Nothing was sent")));
    }).finally(() => {
      clearTimeout(s), uc--;
    });
  }));
}
const p4 = "perch.sendWhileWorking", h4 = () => {
  try {
    return localStorage.getItem(p4) === "queue" ? "queue" : "steer";
  } catch {
    return "steer";
  }
};
let g4 = h4();
const lp = /* @__PURE__ */ new Set(), b4 = () => H.useSyncExternalStore((n) => (lp.add(n), () => {
  lp.delete(n);
}), () => g4), v4 = (n, a) => a ? n === "steer" ? "queue" : "steer" : n;
function Qt() {
  if (typeof crypto < "u" && typeof crypto.randomUUID == "function")
    return crypto.randomUUID();
  const n = new Uint8Array(16);
  crypto.getRandomValues(n), n[6] = n[6] & 15 | 64, n[8] = n[8] & 63 | 128;
  const a = Array.from(n, (r) => r.toString(16).padStart(2, "0")).join("");
  return `${a.slice(0, 8)}-${a.slice(8, 12)}-${a.slice(12, 16)}-${a.slice(16, 20)}-${a.slice(20)}`;
}
const y4 = "perch.viewerId";
let x4;
function w4() {
  try {
    return sessionStorage.getItem(y4) ?? void 0;
  } catch {
    return;
  }
}
const _4 = () => x4 ??= w4() ?? Qt(), Th = (n) => `${n}@${_4()}`;
function k4(n, a) {
  return `
${n}
`.includes(`
${a}
`) ? n : n ? `${n}
${a}` : a;
}
const Ch = "perch.nativeDrafts", S4 = 50, E4 = 168 * 36e5;
function Mh(n) {
  try {
    const a = JSON.parse(localStorage.getItem(Th(Ch)) ?? "{}");
    return !a || typeof a != "object" ? {} : Object.fromEntries(Object.entries(a).filter(([, r]) => typeof r?.text == "string" && n - r.at < E4));
  } catch {
    return {};
  }
}
function N4(n, a = Date.now()) {
  const r = Mh(a)[n];
  return { text: r?.text ?? "", ...typeof r?.operationId == "string" && r.operationId ? { operationId: r.operationId } : {} };
}
function jh(n, a, r = Date.now(), s) {
  const i = Mh(r);
  a.trim() ? i[n] = { text: a, at: r, ...s ? { operationId: s } : {} } : delete i[n];
  const c = Object.entries(i).sort((d, u) => u[1].at - d[1].at).slice(0, S4);
  try {
    localStorage.setItem(Th(Ch), JSON.stringify(Object.fromEntries(c)));
  } catch {
  }
}
function rp(n, a, r) {
  const s = n.slice(0, Math.max(0, Math.min(a, n.length))), i = s.lastIndexOf(r);
  if (i === -1) return null;
  const c = s.slice(i + r.length);
  return /\s/.test(c) || i > 0 && !/\s/.test(s[i - 1]) ? null : { start: i, query: c };
}
const z4 = 200;
function T4(n, a) {
  const r = a.toLowerCase(), s = [], i = [];
  for (const d of n) {
    const u = d.name.toLowerCase();
    r === "" || u.startsWith(r) ? s.push(d) : u.includes(r) && i.push(d);
  }
  const c = (d, u) => d.name.localeCompare(u.name);
  return s.sort(c), i.sort(c), [...s, ...i].slice(0, z4);
}
function C4(n, a, r, s) {
  const i = n.slice(0, a.start), c = n.slice(a.start + r.length + a.query.length), d = `${r}${s} `;
  return { text: `${i}${d}${c}`, caret: i.length + d.length };
}
const M4 = { claude: ["/"], codex: ["/", "$"], pi: ["/"], omp: ["/"] };
function j4(n, a, r) {
  return n !== "codex" ? !0 : a === "$" ? r === "skill" : r !== "skill";
}
function Ah(n, a, r) {
  const s = rp(n, a, "@");
  let i = null;
  for (const c of M4[r] ?? []) {
    const d = rp(n, a, c);
    d && (c !== "/" || d.start === 0) && (!i || d.start > i.token.start) && (i = { kind: "command", sigil: c, token: d });
  }
  return s && (!i || s.start > i.token.start) ? { kind: "file", sigil: "@", token: s } : i;
}
function A4(n) {
  return /\s/.test(n) ? `"${n}"` : n;
}
function O4(n, a, r) {
  return C4(n, a.token, a.sigil, a.kind === "file" ? A4(r) : r);
}
function R4(n, a) {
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
const D4 = 128, B4 = 64 * 1024, gl = /* @__PURE__ */ new Map(), Xs = /* @__PURE__ */ new Map(), H4 = (n, a) => JSON.stringify([n, a]), sp = (n, a) => n?.messages.filter((r) => r.role === "user" && r.text.trim() === a.trim()).length ?? 0;
function xn(n) {
  let a = gl.get(n);
  if (!a) {
    const r = N4(n);
    for (a = { draft: { text: r.text, operationId: r.operationId ?? Qt(), images: [] }, outbox: null, receipts: [], error: null }, gl.set(n, a); gl.size > D4; ) {
      const s = [...gl].find(([, i]) => !i.outbox || i.outbox.phase !== "sending")?.[0];
      if (!s || s === n) break;
      gl.delete(s);
    }
  }
  return a;
}
function on(n, a) {
  gl.set(n, { ...xn(n), ...a });
  for (const r of [...Xs.get(n) ?? []]) r();
}
function U4(n) {
  const a = H.useCallback((r) => {
    const s = Xs.get(n) ?? /* @__PURE__ */ new Set();
    return Xs.set(n, s), s.add(r), () => {
      s.delete(r), s.size || Xs.delete(n);
    };
  }, [n]);
  return H.useSyncExternalStore(a, () => xn(n));
}
function Oh(n, a, r = xn(n).draft.images) {
  if (new TextEncoder().encode(a).length > B4) return !1;
  const s = Qt();
  return on(n, { draft: { text: a, operationId: s, images: r }, error: null }), jh(n, a, void 0, s), !0;
}
function ip(n, a) {
  xn(n).draft.operationId === a && (on(n, { draft: { text: "", operationId: Qt(), images: [] } }), jh(n, ""));
}
async function q4(n, a) {
  const { draft: r, outbox: s } = xn(n);
  if (s?.phase === "sending" || !r.text.trim() && !r.images.length) return { kind: "busy" };
  const i = R4(r.text, r.images.map((u) => u.path)), c = { operationId: r.operationId, text: i, draft: { text: r.text, images: r.images }, phase: "sending", baseline: a.baseline(i) };
  on(n, { outbox: c, error: null });
  const d = () => xn(n).outbox?.operationId === c.operationId;
  try {
    const u = await Gn({
      type: "agent.ui.prompt",
      requestId: Qt(),
      sessionId: a.sessionId,
      providerId: a.providerId,
      generation: a.generation,
      operationId: r.operationId,
      text: i,
      ...a.delivery ? { delivery: a.delivery } : {},
      ...a.replaces ? { replaces: a.replaces } : {}
    });
    if (u.type !== "agent.ui.result" || !u.accepted) throw new Error("The CLI did not accept this action.");
    return ip(n, r.operationId), u.command ? (d() && on(n, { outbox: null }), { kind: "command", command: r.text.trim() }) : (d() && on(n, { outbox: { ...c, phase: "delivered" } }), { kind: "sent" });
  } catch (u) {
    const p = u.message;
    return u instanceof Qs && u.uncertain ? (ip(n, r.operationId), d() && on(n, { outbox: { ...c, phase: "unconfirmed" }, error: p }), { kind: "unconfirmed", error: p }) : (on(n, { ...d() ? { outbox: null } : {}, error: p }), { kind: "failed", error: p });
  }
}
function dc(n, a) {
  const { outbox: r } = xn(n);
  r && (!a || r.operationId === a) && on(n, { outbox: null });
}
function L4(n) {
  const { outbox: a } = xn(n);
  return !a || a.phase !== "unconfirmed" ? !1 : (Oh(n, a.draft.text, a.draft.images), on(n, { outbox: null, error: null }), !0);
}
const G4 = (n) => {
  xn(n).error !== null && on(n, { error: null });
};
function Y4(n, a) {
  on(n, { receipts: [...xn(n).receipts, a].slice(-20) });
}
function K4(n, a, r) {
  const [s, i] = H.useState([]);
  return ht(() => {
    if (!r || !n || a === null) {
      i([]);
      return;
    }
    const c = Qt();
    let d = !1;
    const u = Xt.onMessage((b) => {
      d || !("requestId" in b) || b.requestId !== c || (d = !0, i(b.type === "fs.search.result" ? b.entries.filter((v) => v.kind === "file") : []));
    }), p = setTimeout(() => Xt.send({ type: "fs.search", requestId: c, workspaceId: n, query: a }), 120);
    return () => {
      d = !0, clearTimeout(p), u();
    };
  }, [n, a, r]), s;
}
const V4 = 20;
function Q4({ text: n, caret: a, sessionId: r, providerId: s, enabled: i }) {
  const c = i ? Ah(n, a, s) : null, [d, u] = H.useState(null), [p, b] = H.useState(0);
  ht(() => {
    c || u(null);
  }, [c]);
  const v = c && d !== c.token.start ? c : null, h = Ut((Y) => Y.sessions.find((L) => L.id === r)), g = Ut((Y) => Y.sessionCommands[r]), k = Ut((Y) => Y.fetchCommands), N = h?.hostId ?? "local", T = Ut((Y) => N === "local" ? Y.serverInfo?.capabilities : Y.workspaceCapabilitiesByHost[N]);
  ht(() => {
    v?.kind === "command" && k(r);
  }, [v?.kind, r, k]);
  const j = v?.token.query ?? "", U = K4(h?.workspaceId, v?.kind === "file" && j !== "" ? j : null, T?.includes("fs.search") === !0), E = H.useMemo(() => {
    if (!v) return [];
    if (v.kind === "file") return U.slice(0, V4).map((L) => ({ key: L.path, label: L.path }));
    const Y = (g?.[s] ?? []).filter((L) => j4(s, v.sigil, L.kind));
    return T4(Y, j).map((L) => {
      const J = [L.argumentHint, L.description].filter(Boolean).join("  ");
      return { key: L.name, label: `${v.sigil}${L.name}`, ...J ? { detail: J } : {} };
    });
  }, [v, U, g, s, j]);
  return ht(() => {
    b(0);
  }, [v?.kind, j, E.length]), {
    open: v !== null && E.length > 0,
    items: E,
    active: p,
    setActive: b,
    label: v?.kind === "file" ? "Files" : "Commands",
    dismiss: () => {
      c && u(c.token.start);
    },
    move: (Y) => b((L) => (L + Y + E.length) % E.length),
    /** The text after picking item `index`, or null when no menu is open. */
    pick: (Y) => v && E[Y] ? O4(n, v, E[Y].key) : null
  };
}
//! The native `gitReviewStore.ts` for the chat: only whether a workspace's Git can be asked (`useLastTurnChanges`).
function X4(n, a = Ut.getState()) {
  const r = a.sessions.find((i) => i.workspaceId === n)?.hostId ?? "local", s = r === "local" ? a.serverInfo?.capabilities : a.workspaceCapabilitiesByHost[r];
  return a.connected && s?.includes("git.status") === !0;
}
function Z4(n, a, r, s) {
  const [i, c] = H.useState(null);
  return ht(() => {
    if (s || c(null), !n || !s || !X4(n)) return;
    const d = Qt();
    let u = !1;
    const p = Xt.onMessage((v) => {
      if (u || !("requestId" in v) || v.requestId !== d) return;
      if (u = !0, v.type !== "git.status.result") {
        c(null);
        return;
      }
      const h = v.lastAgentTurn ?? null;
      c(h && h.sessionId === a && (h.state ?? "complete") === "complete" && h.afterRef && h.changedPaths.length ? h : null);
    }), b = setTimeout(() => Xt.send(Rh({ type: "git.status", requestId: d, workspaceId: n, sessionId: a }, r)), 600);
    return () => {
      u = !0, clearTimeout(b), p();
    };
  }, [n, a, r, s]), i;
}
function Rh(n, a) {
  return a !== "local" ? { ...n, hostId: a } : n;
}
const J4 = 600;
function $4({ sessionId: n, providerId: a, available: r, list: s, revision: i }) {
  const [c, d] = H.useState(null), [u, p] = H.useState(!1), [b, v] = H.useState(!1), h = H.useRef(!1), g = H.useRef(null), k = H.useRef(void 0), N = `${n}:${a}`;
  ht(() => {
    v(!1);
  }, [N]), ht(() => () => window.clearTimeout(k.current), []);
  const T = H.useCallback(() => {
    if (h.current) return;
    h.current = !0, p(!0);
    const Q = s.current;
    g.current = Q ? { height: Q.scrollHeight, top: Q.scrollTop } : null, Gn({ type: "agent.ui.older", requestId: Qt(), sessionId: n, providerId: a }).then((Y) => {
      Y.type === "agent.ui.older.result" && ((Y.outcome === "failed" || Y.outcome === "unchanged") && v(!0), window.clearTimeout(k.current), k.current = window.setTimeout(() => {
        g.current = null;
      }, 3e3));
    }).catch(() => {
      v(!0), g.current = null;
    }).finally(() => {
      h.current = !1, p(!1);
    });
  }, [s, n, a]);
  fa(() => {
    const Q = g.current, Y = s.current;
    !Q || !Y || Y.scrollHeight === Q.height || (Y.scrollTop = Q.top + Y.scrollHeight - Q.height, g.current = null);
  }, [i, s]);
  const U = typeof IntersectionObserver < "u" && !b, E = U && r && !u;
  return ht(() => {
    const Q = s.current;
    if (!E || !c || !Q) return;
    const Y = new IntersectionObserver((L) => {
      L.at(-1)?.isIntersecting && T();
    }, { root: Q, rootMargin: `${J4}px 0px 0px 0px` });
    return Y.observe(c), () => Y.disconnect();
  }, [E, c, s, T, i]), { sentinelRef: d, loading: u, auto: U, loadNow: () => {
    v(!1), T();
  } };
}
function W4(n, a, r, s, i) {
  const [c, d] = H.useState([]);
  return ht(() => {
    if (!i || !r?.trim()) {
      d([]);
      return;
    }
    let u = !0;
    const p = setTimeout(() => {
      Gn({ type: "agent.ui.find", requestId: Qt(), sessionId: n, providerId: a, query: r }).then((b) => {
        u && b.type === "agent.ui.found" && d(b.blocks);
      }).catch(() => {
        u && d([]);
      });
    }, 150);
    return () => {
      u = !1, clearTimeout(p);
    };
  }, [n, a, r, s, i]), c;
}
const F4 = "inbound.v1", I4 = 5e3, P4 = 3e4, op = { mode: "accept", held: [] }, xl = /* @__PURE__ */ new Map(), Dc = /* @__PURE__ */ new Set(), wl = /* @__PURE__ */ new Map(), Dh = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look again before trying twice." };
Xt.onMessage((n) => {
  if (n.type === "inbound.state") {
    const a = n.mode === "hold" || n.mode === "refuse" ? n.mode : "accept";
    xl.get(n.requestId)?.(n.error ? null : { mode: a, held: n.held, posts: n.posts ?? [], ...n.stopped ? { stopped: !0 } : {} }), xl.delete(n.requestId);
  } else if (n.type === "inbound.changed")
    for (const a of Dc) a(n.sessionId);
  else n.type === "inbound.act.result" && (wl.get(n.requestId)?.({ outcome: n.outcome, reason: n.reason, count: n.count }), wl.delete(n.requestId));
});
Xt.onConnectionChange((n) => {
  if (!n) {
    for (const [a, r] of xl)
      r(null), xl.delete(a);
    for (const [a, r] of wl)
      wl.delete(a), r(Dh);
  }
});
function t2(n) {
  const a = Qt();
  return new Promise((r) => {
    xl.set(a, r), setTimeout(() => {
      xl.delete(a) && r(null);
    }, I4);
    const s = Ut.getState().serverInfo?.capabilities?.includes("bots.v1") ?? !1;
    Xt.send({ type: "inbound.get", requestId: a, sessionId: n, ...s ? { bots: !0 } : {} });
  });
}
function e2(n) {
  const a = Qt();
  return new Promise((r) => {
    wl.set(a, r), setTimeout(() => {
      wl.delete(a) && r(Dh);
    }, P4), Xt.send({ type: "inbound.act", requestId: a, ...n });
  });
}
function n2() {
  return Ut((n) => n.serverInfo?.capabilities?.includes(F4) === !0);
}
function a2(n) {
  const a = Ut((v) => v.connected), r = Ut((v) => (v.sessions.find((h) => h.id === n)?.hostId ?? "local") === "local"), s = n2(), [i, c] = H.useState({ sessionId: n, state: op }), d = a && r && s, u = H.useRef(!0), p = H.useRef({ asked: 0, shown: 0 });
  ht(() => (u.current = !0, () => {
    u.current = !1;
  }), []);
  const b = H.useCallback(() => {
    if (!d) return;
    const v = ++p.current.asked;
    t2(n).then((h) => {
      !u.current || !h || v < p.current.shown || (p.current.shown = v, c({ sessionId: n, state: h }));
    });
  }, [d, n]);
  return ht(() => {
    b();
  }, [b]), ht(() => {
    if (!d) return;
    const v = (h) => {
      h === n && b();
    };
    return Dc.add(v), () => {
      Dc.delete(v);
    };
  }, [d, n, b]), { state: d && i.sessionId === n ? i.state : op, refresh: b };
}
const l2 = "crew.v1", r2 = 250, s2 = 5e3, i2 = 5e3, _l = /* @__PURE__ */ new Map();
Xt.onMessage((n) => {
  n.type === "crew.state" && (_l.get(n.requestId)?.(n.error ? null : n.rows), _l.delete(n.requestId));
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of _l)
    r(null), _l.delete(a);
});
function fc(n) {
  const a = Qt();
  return new Promise((r) => {
    _l.set(a, r), setTimeout(() => {
      _l.delete(a) && r(null);
    }, s2), Xt.send({ type: "crew.get", requestId: a, sessionId: n });
  });
}
const o2 = 45e3, kl = /* @__PURE__ */ new Map(), Bh = { outcome: "not_confirmed", reason: "Perch did not hear back, so it cannot say what happened" };
Xt.onMessage((n) => {
  if (n.type !== "crew.act.result") return;
  const a = n, r = kl.get(a.requestId);
  if (!r) return;
  const s = { outcome: a.outcome, ...a.reason ? { reason: a.reason } : {} };
  a.done ? (kl.delete(a.requestId), r.settle(s)) : r.progress(s);
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of kl)
    kl.delete(a), r.settle(Bh);
});
function c2(n, a = () => {
}) {
  const r = Qt();
  return new Promise((s) => {
    kl.set(r, { progress: a, settle: s }), setTimeout(() => {
      kl.delete(r) && s(Bh);
    }, o2), Xt.send({ type: "crew.act", requestId: r, ...n });
  });
}
function u2(n, a) {
  const s = n.find((i) => i.id === a)?.parentSessionId ?? a;
  return JSON.stringify(n.filter((i) => i.id === s || i.parentSessionId === s).map((i) => [i.id, i.status, i.blocked ?? !1, i.unseen ?? !1, i.title]));
}
function d2(n) {
  const a = Ut((h) => h.connected), r = Ut((h) => (h.sessions.find((g) => g.id === n)?.hostId ?? "local") === "local"), s = Ut((h) => h.serverInfo?.capabilities?.includes(l2) === !0), i = Ut((h) => h.sessions), c = H.useMemo(() => u2(i, n), [i, n]), [d, u] = H.useState({ sessionId: n, rows: [] }), p = a && r && s, b = H.useRef(!0);
  ht(() => (b.current = !0, () => {
    b.current = !1;
  }), []);
  const v = H.useCallback(() => {
    p && fc(n).then((h) => {
      b.current && h && u({ sessionId: n, rows: h });
    });
  }, [p, n]);
  return ht(() => {
    if (!p) return;
    let h = !0, g;
    const k = setTimeout(() => {
      fc(n).then((N) => {
        !h || !N || (u({ sessionId: n, rows: N }), N.some((T) => T.branch && !T.pr) && (g = setTimeout(() => void fc(n).then((T) => {
          h && T && u({ sessionId: n, rows: T });
        }), i2)));
      });
    }, r2);
    return () => {
      h = !1, clearTimeout(k), clearTimeout(g);
    };
  }, [p, n, c]), { rows: p && d.sessionId === n ? d.rows : [], refresh: v };
}
const f2 = "suggestions.v1", m2 = 150, p2 = 5e3, h2 = 12e4, Sl = /* @__PURE__ */ new Map(), Bc = /* @__PURE__ */ new Set();
Xt.onMessage((n) => {
  if (n.type === "suggestions.state")
    Sl.get(n.requestId)?.(n.error ? null : n.cards), Sl.delete(n.requestId);
  else if (n.type === "suggestions.changed")
    for (const a of Bc) a(n.sessionId);
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of Sl)
    r(null), Sl.delete(a);
});
function g2(n) {
  const a = Qt();
  return new Promise((r) => {
    Sl.set(a, r), setTimeout(() => {
      Sl.delete(a) && r(null);
    }, p2), Xt.send({ type: "suggestions.get", requestId: a, sessionId: n });
  });
}
const El = /* @__PURE__ */ new Map(), Hh = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look at the card before trying again." };
Xt.onMessage((n) => {
  n.type === "suggestion.act.result" && (El.get(n.requestId)?.({ outcome: n.outcome, reason: n.reason, results: n.results }), El.delete(n.requestId));
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of El)
    El.delete(a), r(Hh);
});
function b2(n) {
  const a = Qt();
  return new Promise((r) => {
    El.set(a, r), setTimeout(() => {
      El.delete(a) && r(Hh);
    }, h2), Xt.send({ type: "suggestion.act", requestId: a, ...n });
  });
}
function v2(n) {
  const a = Ut((h) => h.connected), r = Ut((h) => (h.sessions.find((g) => g.id === n)?.hostId ?? "local") === "local"), s = Ut((h) => h.serverInfo?.capabilities?.includes(f2) === !0), i = Ut((h) => JSON.stringify(h.sessions.filter((g) => g.parentSessionId === n).map((g) => [g.id, g.status, g.blocked ?? !1]))), [c, d] = H.useState({ sessionId: n, cards: [] }), u = a && r && s, p = H.useRef(!0), b = H.useRef({ asked: 0, shown: 0 });
  ht(() => (p.current = !0, () => {
    p.current = !1;
  }), []);
  const v = H.useCallback(() => {
    if (!u) return;
    const h = ++b.current.asked;
    g2(n).then((g) => {
      !p.current || !g || h < b.current.shown || (b.current.shown = h, d({ sessionId: n, cards: g }));
    });
  }, [u, n]);
  return ht(() => {
    if (!u) return;
    const h = setTimeout(v, m2);
    return () => clearTimeout(h);
  }, [u, v, i]), ht(() => {
    if (!u) return;
    const h = (g) => {
      g === n && v();
    };
    return Bc.add(h), () => {
      Bc.delete(h);
    };
  }, [u, n, v]), { cards: u && c.sessionId === n ? c.cards : [], refresh: v };
}
//! The native `attachments.ts`: a file the window handed the screen (a paste, a drop or a pick, `chat_files.rs`), named
//! by the opaque `handle` the window gave it for that gesture, is staged by the window, which posts it to the core's
//! `upload` endpoint as the web does (`perch.chatUpload`), and comes back as the absolute path `chat.send`'s prompt carries.
const cr = /* @__PURE__ */ new Map();
function y2(n) {
  const [a, r] = H.useState(() => cr.get(n));
  return ht(() => {
    if (cr.has(n)) {
      r(cr.get(n));
      return;
    }
    r(void 0);
    let s = !0;
    return ct().chatPicture(n).then((i) => {
      cr.set(n, i), s && r(i);
    }, () => {
      cr.set(n, null), s && r(null);
    }), () => {
      s = !1;
    };
  }, [n]), a;
}
async function x2(n, a) {
  if (typeof a?.handle != "string") throw new Error(`${a?.name ?? "This file"} cannot be attached: the window has no copy of it.`);
  const r = await ct().chatUpload(n, a.handle);
  return { path: r.path, name: r.name || a.name, id: `${Date.now()}-${Math.random().toString(36).slice(2)}` };
}
function w2(n) {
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
async function cp(n, a) {
  const r = await n;
  if (r.type !== "agent.ui.result" || !r.accepted) throw new Error(a);
}
function _2({ sessionId: n, providerId: a, terminalProviderId: r = a, caret: s = 0, listRef: i, find: c = null }) {
  const d = Ut((st) => st.connected), u = u4(n), p = d && u, b = b4(), v = H4(n, a), h = U4(v), { text: g, images: k } = h.draft, N = h.outbox, [T, j] = H.useState(0), U = H.useRef(g);
  U.current = g;
  const E = H.useRef(k);
  E.current = k;
  const Q = H.useRef(null), Y = H.useRef(null), L = Ut((st) => st.sessions.find((wt) => wt.id === n)), J = Ut((st) => st.activeHostId), w = L?.hostId ?? J, y = L?.workspaceId, x = L?.cwd, z = Ut((st) => L?.cwd ? st.workspaceProjects.some((vt) => vt.id === L.projectId && w2(vt)) ? "Quickchat" : L.cwd.replace(/\/+$/, "").split("/").pop() || L.cwd : ""), S = Ut((st) => w === "local" ? st.serverInfo?.capabilities : st.workspaceCapabilitiesByHost[w]), M = S?.includes("fs.links") === !0, B = S?.includes("agent.ui.options") === !0, { rows: q, refresh: F } = d2(n), D = Ut((st) => st.serverInfo?.capabilities?.includes("crew.actions.v1") === !0), { cards: A } = v2(n), { state: K } = a2(n), P = H.useMemo(() => M && y ? { workspaceId: y, hostId: w } : void 0, [M, y, w]), [X, C] = H.useState(null), [Z, I] = H.useState(null), [at, rt] = H.useState(!1), [ft, kt] = H.useState(!1), [Wt, bt] = H.useState(!1), [cn, un] = H.useState(!1), [Ne, ze] = H.useState(!1), Oe = H.useRef(null);
  Oe.current = X;
  const [ga, dn] = H.useState(null), Pe = ga ?? h.error, qt = H.useCallback((st) => {
    dn(st), st === null && G4(v);
  }, [v]), [zl, fn] = H.useState(null), [qa, wn] = H.useState(0), [Pt, ba] = H.useState(!1), va = H.useRef(null), _n = H.useRef(null), Te = () => _n.current ? c4(_n.current) : void 0;
  ht(() => {
    if (!p) {
      rt(!1);
      return;
    }
    let st = !1, wt = !1;
    C(null), qt(null), rt(!1), kt(!1), bt(!1), ba(!1);
    const vt = f4(n, a, (Zt) => {
      st || C(Zt);
    }), Gt = d4(
      n,
      r,
      80,
      24,
      (Zt, tn) => {
        _n.current = Zt, wt = !tn.inputOwner;
      },
      () => {
      },
      (Zt, tn) => {
        st || (I(Zt), rt(tn));
      }
    );
    va.current = Gt;
    const En = Xt.onMessage((Zt) => {
      Zt.type === "terminal.exit" && Zt.terminalId === _n.current && !st && (ba(!0), rt(!1), C(null), qt("The CLI exited. Switch to CLI view to restart it."));
    });
    return Gt.ready.then(async () => {
      if (st) return;
      const Zt = Gn({ type: "agent.ui.get", requestId: Qt(), sessionId: n, providerId: a });
      wt && await Gt.takeControl().catch((tn) => {
        st || qt(tn.message);
      }), await Zt;
    }).catch((Zt) => {
      st || qt(Zt.message);
    }), () => {
      st = !0, vt(), En(), Gt.release(), va.current = null, _n.current = null;
    };
  }, [p, n, a, r, qa, qt]), ht(() => {
    N && N.phase !== "sending" && sp(X, N.text) > N.baseline && dc(v, N.operationId);
  }, [X, N, v]), ht(() => {
    if (N?.phase !== "delivered") return;
    const st = setTimeout(() => dc(v, N.operationId), 8e3);
    return () => clearTimeout(st);
  }, [N, v]);
  const kn = H.useCallback((st, wt = E.current) => {
    Oh(v, st, wt) && (U.current = st, E.current = wt);
  }, [v]), Re = at && !!X && !X.running && !X.blocked;
  ht(() => {
    !Re || Y.current === v || (Y.current = v, Q.current = null, Gn({ type: "agent.ui.draft", requestId: Qt(), sessionId: n, providerId: a }).then((st) => {
      if (st.type !== "agent.ui.drafted" || !st.text) return;
      Q.current = st.text;
      const wt = k4(U.current, st.text);
      wt !== U.current && kn(wt);
    }).catch(() => {
    }));
  }, [Re, v, n, a, kn]);
  const Yn = Q4({ text: g, caret: s, sessionId: n, providerId: a, enabled: p && at && !!X }), Cr = !!X && !X.running && X.messages.length > 0, Sn = Z4(y, n, w, Cr), Mr = H.useCallback((st) => new Promise((wt, vt) => {
    if (!Sn || !y) {
      vt(new Error("No turn to compare."));
      return;
    }
    const Gt = Qt(), En = Xt.onMessage((Zt) => {
      !("requestId" in Zt) || Zt.requestId !== Gt || (En(), Zt.type === "git.diff.result" ? wt(Zt.files) : vt(new Error("This change could not be loaded.")));
    });
    Xt.send(Rh({ type: "git.diff", requestId: Gt, workspaceId: y, target: { kind: "compare", base: Sn.beforeRef, ...Sn.afterRef ? { head: Sn.afterRef } : {} }, path: st }, w));
  }), [Sn, y, w]), jr = H.useRef(null), Ar = $4({ sessionId: n, providerId: a, available: !!X?.canLoadOlder, list: i ?? jr, revision: X?.revision }), pi = W4(n, a, c, X?.revision, !!X?.transcript);
  async function Tl(st) {
    if (st.length) {
      if (w !== "local") {
        qt("Attachments work for sessions on this computer only.");
        return;
      }
      qt(null), j((wt) => wt + st.length);
      for (const wt of st)
        try {
          const vt = await x2(n, wt);
          kn(U.current, [...E.current, { ...vt, file: wt }]);
        } catch (vt) {
          qt(vt.message);
        } finally {
          j((vt) => vt - 1);
        }
    }
  }
  async function hi() {
    if (!(!va.current || ft)) {
      kt(!0), qt(null);
      try {
        await va.current.takeControl();
      } catch (st) {
        qt(st.message);
      } finally {
        kt(!1);
      }
    }
  }
  async function Or(st = !1) {
    const wt = Te();
    if (wt === void 0 || ft || N?.phase === "sending" || !p || T || !U.current.trim() && !E.current.length) return;
    qt(null), fn(null);
    const vt = await q4(v, {
      sessionId: n,
      providerId: a,
      generation: wt,
      baseline: (Gt) => sp(Oe.current, Gt),
      ...Oe.current?.running ? { delivery: v4(b, st) } : {},
      ...Q.current ? { replaces: Q.current } : {}
    });
    (vt.kind === "sent" || vt.kind === "command" || vt.kind === "unconfirmed") && (Q.current = null), vt.kind === "command" && fn(vt.command);
  }
  async function gi(st) {
    const wt = Te();
    if (wt === void 0 || !p) return { ok: !1, reason: "Take control of this chat first" };
    try {
      const vt = await Gn({ type: "agent.ui.prompt", requestId: Qt(), sessionId: n, providerId: a, generation: wt, operationId: Qt(), text: st });
      return vt.type === "agent.ui.result" && vt.accepted ? { ok: !0 } : { ok: !1, reason: "The CLI did not accept the message" };
    } catch (vt) {
      return { ok: !1, reason: vt.message };
    }
  }
  async function Cl(st) {
    const wt = Oe.current?.request, vt = Te();
    if (!(!wt || vt === void 0 || cn || !p)) {
      un(!0), qt(null);
      try {
        await cp(Gn({ type: "agent.ui.answer", requestId: Qt(), sessionId: n, providerId: a, generation: vt, promptId: wt.id, key: st }), "The CLI did not accept this answer."), Y4(v, { id: `${wt.id}:${Date.now()}`, title: wt.title, label: wt.options.find((Gt) => Gt.key === st)?.label ?? st });
      } catch (Gt) {
        qt(Gt.message);
      } finally {
        un(!1);
      }
    }
  }
  async function La(st, wt) {
    const vt = Te();
    if (!(vt === void 0 || Ne || !p)) {
      ze(!0), qt(null);
      try {
        const Gt = await Gn({ type: "agent.ui.option", requestId: Qt(), sessionId: n, providerId: a, generation: vt, option: st, value: wt });
        if (Gt.type !== "agent.ui.option.result") throw new Error("The CLI did not answer.");
        Gt.outcome === "unconfirmed" && qt("Sent, but the CLI did not show the change. Check it in CLI view.");
      } catch (Gt) {
        qt(Gt.message);
      } finally {
        ze(!1);
      }
    }
  }
  async function Rr() {
    const st = Te();
    if (!(st === void 0 || Wt || !p)) {
      bt(!0), qt(null);
      try {
        await cp(Gn({ type: "agent.ui.cancel", requestId: Qt(), sessionId: n, providerId: a, generation: st }), "The CLI did not accept this action.");
      } catch (wt) {
        qt(wt.message);
      } finally {
        bt(!1);
      }
    }
  }
  const ya = { outcome: "refused", reason: "Take control of this chat first" };
  return {
    connected: p,
    controlling: at,
    exited: Pt,
    snapshot: X,
    error: Pe,
    setError: qt,
    inputElsewhere: !!Z?.inputOwner && !at,
    canTakeControl: !!Z && p && !ft && !Pt,
    takingControl: ft,
    reconnect: () => wn((st) => st + 1),
    hostId: w,
    workspaceId: y,
    folder: x ? { path: x, name: z } : null,
    fileLinks: P,
    whileWorking: b,
    draft: { text: g, images: k },
    outbox: N,
    receipts: h.receipts,
    uploading: T > 0,
    edit: kn,
    send: Or,
    attach: Tl,
    restoreUnconfirmed: () => L4(v) ? (qt(null), !0) : !1,
    dismissOutbox: (st) => dc(v, st),
    ranCommand: zl,
    dismissRanCommand: () => fn(null),
    takeControl: hi,
    answer: Cl,
    answering: cn,
    stop: Rr,
    stopping: Wt,
    options: B ? { changing: Ne, change: La } : void 0,
    menu: { ...Yn, slashCommands: Ah("/", 1, a) !== null },
    family: {
      rows: q,
      refresh: F,
      act: D ? (st, wt, vt, Gt) => {
        const En = Te();
        return En === void 0 ? Promise.resolve(ya) : c2({ sessionId: n, childSessionId: st, action: wt, generation: En, ...vt ? { text: vt } : {} }, Gt);
      } : void 0
    },
    suggestions: {
      cards: A,
      sendHere: gi,
      act: (st, wt) => {
        const vt = Te();
        return vt === void 0 && !(K.stopped && wt.action === "dismiss") ? Promise.resolve(ya) : b2({ sessionId: n, cardId: st, ...vt === void 0 ? {} : { generation: vt }, ...wt });
      }
    },
    // Deliver and discard go under this chat's input lease, like typing in it; the mode, and a stopped bot's posts, need none.
    inbound: { state: K, act: (st) => e2({ sessionId: n, ...st, generation: Te() }) },
    lastTurn: Sn,
    loadTurnDiff: Mr,
    older: Ar,
    findHits: pi,
    openSession: (st) => Ut.getState().switchSession(st)
  };
}
const k2 = 1500;
function S2({ text: n, className: a, label: r = "Copy message", testId: s = "copy-message" }) {
  const [i, c] = H.useState(!1), d = H.useRef(void 0);
  ht(() => () => window.clearTimeout(d.current), []);
  const u = i ? "Copied" : r;
  return /* @__PURE__ */ R.jsx(
    "button",
    {
      type: "button",
      "data-testid": s,
      "aria-label": u,
      title: u,
      onClick: () => {
        navigator.clipboard?.writeText(n).then(() => {
          c(!0), window.clearTimeout(d.current), d.current = window.setTimeout(() => c(!1), k2);
        }, () => {
        });
      },
      className: Ct("flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-ui bg-transparent text-subtext-0 [border:0] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg", i && "text-green", a),
      children: i ? /* @__PURE__ */ R.jsx(Ay, {}) : /* @__PURE__ */ R.jsx(jy, {})
    }
  );
}
const Uh = "flex w-full cursor-pointer flex-col items-start gap-[0.1rem] px-[0.75rem] py-[0.35rem] text-left [border:none] [transition:background_0.1s_ease] hover:bg-surface-0", E2 = `${Uh} bg-surface-0`, N2 = `${Uh} bg-transparent`, qh = "text-[0.82rem] [font-family:var(--font-mono)]", z2 = `${qh} text-accent`, T2 = `${qh} text-fg`, C2 = "text-[0.72rem] text-subtext-0";
function M2({ items: n, active: a, label: r, optionId: s, onPick: i, onHover: c }) {
  const d = H.useRef(null);
  return ht(() => {
    d.current?.scrollIntoView({ block: "nearest" });
  }, [a]), /* @__PURE__ */ R.jsx("div", { role: "listbox", "aria-label": r, "data-testid": "native-cli-menu", className: Ct("absolute inset-x-2 bottom-full z-10 mb-1 max-h-56 overflow-y-auto", zr), children: n.map((u, p) => /* @__PURE__ */ R.jsxs(
    "button",
    {
      id: s(p),
      ref: p === a ? d : void 0,
      type: "button",
      role: "option",
      "aria-selected": p === a,
      className: p === a ? E2 : N2,
      onMouseDown: (b) => {
        b.preventDefault(), i(p);
      },
      onMouseEnter: () => c(p),
      children: [
        /* @__PURE__ */ R.jsx("span", { className: p === a ? z2 : T2, children: u.label }),
        u.detail && /* @__PURE__ */ R.jsx("span", { className: C2, children: u.detail })
      ]
    },
    u.key
  )) });
}
//! `@perch/sdk` for the native client: the surface a stock screen imports (the navigation part, 1.3), with every
//! call going to one abstract host object, `globalThis.perch`, read when called (so a host or a test sets it before
//! mounting). Class helpers, icons, `cn`, `keyLabel` and the host dot are the app's own modules, compiled in, so the
//! classes are the web's to the character. Data hooks subscribe to `perch.subscribe` and read the host's snapshots
//! (`perch.navigation(options)`, `perch.hosts()`, ...), which must return the same object until the data changes.
//! Menus and dialogs Perch draws itself (session menu, new session menu, confirm, select, folder browser,
//! instructions, memory) open through `perch.openOverlay(kind, props)`; their callbacks are plain functions.
const j2 = "1.3.0", Lh = (n) => ct().subscribe?.(n) ?? (() => {
}), A2 = ow;
function O2() {
  return typeof globalThis.crypto?.randomUUID == "function" ? globalThis.crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (n) => {
    const a = Math.floor(Math.random() * 16);
    return (n === "x" ? a : a & 3 | 8).toString(16);
  });
}
const Gh = globalThis.perch?.isMac !== !1, Hc = (n) => xy(n, ct().isMac !== !1), R2 = (n) => _y(n), D2 = ({ className: n, ...a } = {}) => Ct(Sy(a), n), ie = Ny, Yh = (n) => si(n), Zs = zy, B2 = Nr, H2 = dh, U2 = (n) => Mc[n].color, q2 = (n, a) => ct().shortcutFor?.(n, a) ?? null, Kh = (n) => ct().shortcutLabel?.(n) ?? null, L2 = (n, a) => {
  const r = Kh(a);
  return r ? `${n} (${r})` : n;
};
function G2(n) {
  const a = lu(), r = a?.quickchat?.path;
  return r?.startsWith("/") && (n === void 0 || n === a.hostId) ? r : void 0;
}
const Tr = (n, a) => ct().command(n, a ?? {}) !== !1, Y2 = (n, a, r) => ct().startSession?.(n, a, r), K2 = globalThis.perch?.pickFolder ? (n) => ct().pickFolder(n) : null;
function Lt(n) {
  const a = H.useRef(n);
  return a.current = n, H.useSyncExternalStore(Lh, () => a.current(ct()));
}
const lu = (n = {}) => Lt((a) => a.navigation({ showTerminals: !!n.showTerminals, sortByAttention: !!n.sortByAttention })), V2 = () => Lt((n) => n.hosts()), Q2 = () => Lt((n) => n.sessionFolders());
function X2() {
  const n = Lt((a) => a.addProject?.() ?? Z2);
  return {
    status: n.status ?? "idle",
    error: n.error,
    hostId: n.hostId,
    add: (a, r, s) => {
      a.trim() && n.status !== "pending" && ct().addProjectFolder?.(a, r, s);
    },
    clear: () => ct().clearAddProject?.()
  };
}
const Z2 = Object.freeze({ status: "idle" }), Vh = "perch.lastAgentChoice", J2 = Object.freeze({ connected: !1, discovery: !1, state: "ready", choices: [] }), $2 = () => {
  const n = ct().storage?.getItem(Vh);
  return n === "claude" || n === "codex" ? n : "claude";
}, W2 = Object.freeze({ items: [] });
function F2() {
  const n = Lt((a) => a.notifications?.() ?? W2);
  return H.useMemo(() => ({
    items: n.items ?? [],
    open: (a) => ct().command("notification.open", { id: a }),
    dismiss: (a) => ct().command("notification.dismiss", { id: a })
  }), [n]);
}
function I2(n) {
  const a = Lt((i) => i.agentChoices?.(n) ?? J2), [r, s] = H.useState($2);
  return H.useMemo(() => ({
    connected: !!a.connected,
    discovery: !!a.discovery,
    choices: a.choices ?? [],
    lastChoice: r,
    state: a.state ?? "ready",
    error: a.state === "error" ? a.error : void 0,
    rememberChoice: (i) => {
      i !== "claude" && i !== "codex" || (ct().storage?.setItem(Vh, i), s(i));
    },
    manage: () => ct().command("agents.manage", {})
  }), [a, r]);
}
function P2(n) {
  ht(() => ct().onRequest?.("add-project", n) ?? void 0, [n]);
}
function t_(n) {
  const a = n.map((r) => ({ id: r.id, parentSessionId: r.parentId, session: r }));
  return iw(a).map((r) => ({ session: r.session, nested: jc(r, a) }));
}
function e_({ id: n, plain: a, className: r }) {
  const s = Lt((b) => b.session(n));
  if (!s) return null;
  const i = s.state ?? sw(s), c = Mc[i]?.color ?? Mc.unknown.color, d = s.provider, u = d === "claude" || d === "claude-agent-teams" || d === "omp", p = a ? Ct("agent-mark", "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full leading-none", r) : Ct("agent-status-dot", `agent-status-dot--${i}`, "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] bg-panel-bg leading-none", r);
  return H.createElement(
    "span",
    { className: p, style: a ? void 0 : { borderColor: c }, "data-provider": d ?? "unknown", title: a ? d ?? "Agent" : `${d ?? "Agent"} · ${i}`, "aria-hidden": "true" },
    H.createElement("span", { className: Ct("inline-flex text-fg", u && "rounded-full bg-[#161616]") }, H.createElement(Qh, { provider: d, size: 14 }))
  );
}
function Qh({ provider: n, size: a = 14 }) {
  const r = ct().agentIcon?.(n, a) ?? null, s = r?.markup ?? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="currentColor"/></svg>';
  return H.createElement("svg", { width: a, height: a, "aria-hidden": "true", "data-agent-icon": n ?? "unknown", "data-perch-markup": s, ...r && r.tint === !1 ? { "data-perch-image": "true" } : {} });
}
const n_ = ({ children: n }) => H.createElement(H.Fragment, null, n);
function a_(n, a) {
  const r = H.useRef(a);
  return r.current = a, ht(() => {
    const s = ct();
    if (!s.openOverlay) throw new Error(`@perch/sdk: the host draws no overlays (perch.openOverlay), so ${n} cannot open`);
    const i = {};
    for (const [d, u] of Object.entries(r.current))
      i[d] = typeof u == "function" ? (...p) => r.current[d]?.(...p) : u;
    const c = s.openOverlay(n, i);
    return () => s.closeOverlay?.(c);
  }, [n]), null;
}
const ha = (n) => function(r) {
  return a_(n, r);
}, l_ = ha("session-menu"), r_ = ha("new-session-menu"), s_ = ha("confirm");
let Xh = null;
const i_ = (n) => {
  Xh = n;
};
function o_(n) {
  return H.createElement(Xh ?? s_, n);
}
function Uc({ className: n = Pc, ...a }) {
  return H.createElement(qx, { ...a, className: n });
}
let qc = null;
const c_ = (n) => {
  qc = n;
}, u_ = ha("folder-browser");
function d_(n) {
  return qc ? H.createElement(qc, { ...n, browse: (a) => ct().browse(n.hostId, a) }) : H.createElement(u_, n);
}
const f_ = ha("instructions"), m_ = ha("memory"), Zh = Ry, p_ = Jy;
let ru = null;
const h_ = (n) => {
  ru = n;
};
function g_(n) {
  if (ru) return H.createElement(v_, n);
  const { hostId: a, path: r, className: s } = n, i = H.useRef(null);
  return H.createElement(
    "button",
    {
      type: "button",
      ref: i,
      className: Ct("worktree-menu__btn", dh, s),
      "data-testid": `worktree-menu-${a}-${r}`,
      title: "New workspace (a git worktree)",
      "aria-label": "New workspace",
      "aria-expanded": !1,
      onClick: () => ct().openOverlay?.("worktree", { hostId: a, cwd: r, anchor: i.current?.getBoundingClientRect() })
    },
    H.createElement(fh, null)
  );
}
const Lc = "Perch did not answer.";
function ur(n) {
  return n ? n.type === "worktree.error" ? { error: n.message, dirty: !!n.dirty } : n.error ? { error: String(n.error) } : {} : { error: Lc };
}
function b_(n, a, r = ct()) {
  const s = (i) => {
    for (const c of i ?? []) {
      if (c.path === a) return c;
      const d = s(c.children);
      if (d) return d;
    }
    return null;
  };
  for (const i of r.navigation({})?.projects ?? []) {
    if (i.hostId !== n) continue;
    const c = s(i.workspaces) ?? s(i.hidden);
    if (c) return c;
  }
  return null;
}
const up = 5 * 6e4;
function Jh(n, a, r, s = ct()) {
  const i = Date.now() + up;
  let c = !1, d = () => {
  };
  const u = () => {
    c = !0, d(), clearTimeout(b);
  }, p = () => {
    if (!c) {
      if (Date.now() >= i) return u();
      b_(n, a, s) && (u(), s.startSession?.(n, a, r));
    }
  }, b = setTimeout(u, up);
  d = s.subscribe?.(p) ?? (() => {
  }), p();
}
function v_({ hostId: n, path: a, className: r, worktrees: s, request: i, parentChoices: c, emptyAgent: d, ...u }) {
  const [p, b] = H.useState(s), v = (B) => !!ct().coreCan?.(B, n), h = lu(), g = `${n}:${a}`, k = H.useMemo(() => {
    if (Array.isArray(c)) return c;
    if (!v("workspace.nest")) return [];
    const B = h?.projects?.find((D) => D.hostId === n && D.repoPath === a), q = [], F = (D, A) => {
      for (const K of D ?? [])
        A && q.push({ id: K.id, name: K.name, path: K.path }), F(K.children, !0);
    };
    return F(B?.workspaces, !1), q;
  }, [c, h, n, a]), N = n === "local" && v("worktree.job"), T = u.setupSupported ?? (n === "local" && v("project.setup.v1") && !!h?.projects?.some((B) => B.hostId === n && B.repoPath === a)), j = Lt((B) => B.worktreeSetup?.(n, a) ?? null), U = u.setup !== void 0 ? u.setup : j, E = u.deleteSupported ?? v("worktree.delete"), Q = u.startFromSupported ?? v("worktree.startFrom"), Y = Lt((B) => B.emptyWorkspaceAgent?.() ?? void 0), L = d ?? Y ?? void 0, J = Lt((B) => B.worktreeMenuRequest?.() ?? null), w = J?.projectKey === g ? J.nonce : null, y = H.useMemo(() => i ?? (w == null ? null : J), [i, w]), [x, z] = H.useState(y);
  ht(() => {
    y && z(y);
  }, [y]);
  const S = H.useRef({});
  S.current = { background: N, deleteSupported: E, setupSupported: T, projectId: h?.projects?.find((B) => B.hostId === n && B.repoPath === a)?.id };
  const M = H.useMemo(() => {
    const B = (q, F) => ct().ask(q, { hostId: n, repoPath: a, ...F });
    return {
      list: async () => {
        const q = await B("worktree.list", {});
        return q?.type === "worktree.list.result" && b({ worktrees: q.worktrees ?? [], defaultRoot: q.defaultRoot ?? "", baseRef: q.baseRef, refs: q.refs ?? [] }), ur(q);
      },
      create: async ({ branch: q, newBranch: F, path: D, extra: A, agent: K, runSetup: P, setupFolder: X }) => {
        const { background: C, setupSupported: Z } = S.current, I = {
          branch: q,
          newBranch: !!F,
          path: D ?? null,
          name: A?.name ?? null,
          startFrom: A?.startFrom ?? null,
          parentWorkspaceId: A?.parentWorkspaceId ?? null,
          ...Z && P ? { runSetup: P, setupFolder: X ?? null } : {}
        }, at = await B(C ? "worktree.job.start" : "worktree.create", I), rt = C ? "worktree.job.started" : "worktree.done";
        if (at?.type !== rt) return { error: ur(at).error ?? Lc };
        const ft = C ? at.job?.path : at.path;
        return K && ft && Jh(n, ft, K), { background: C, setup: C ? void 0 : at.setup ?? void 0 };
      },
      // Sets (null clears) the project's setup command; runs nothing.
      saveSetup: async (q, F) => {
        const { projectId: D } = S.current;
        if (!D) return { error: "This folder is not a Project here." };
        try {
          const A = await ct().ask("project.setup", { projectId: D, command: q ?? null, forAgents: !!F });
          return A?.type === "project.updated" ? {} : { error: ur(A).error ?? Lc };
        } catch (A) {
          return { error: String(A?.message ?? A) };
        }
      },
      openSession: (q) => Tr("session.open", { id: q }),
      remove: async (q, F) => {
        const D = await B("worktree.remove", { path: q, force: !!F, deleteBranch: S.current.deleteSupported });
        return { ...ur(D), preservedBranch: D?.type === "worktree.done" ? D.preservedBranch ?? void 0 : void 0 };
      },
      deleteBranch: async (q, F) => ur(await B("worktree.branch.delete", { branch: q, expectedHead: F })),
      open: (q) => ct().startSession?.(n, q, "terminal"),
      // The window forgets the request; the screen keeps it until a newer one, as clearing it would re-run (and so
      // cancel) the screen's effect that a measurement put off until the next frame (`measured`).
      takeRequest: () => ct().takeWorktreeRequest?.()
    };
  }, [n, a]);
  return H.createElement(ru, {
    hostId: n,
    cwd: a,
    projectKey: g,
    className: r,
    worktrees: p,
    background: N,
    startFromSupported: Q,
    deleteSupported: E,
    parentChoices: k,
    emptyAgent: L,
    request: x,
    actions: M,
    setupSupported: T,
    setup: U
  });
}
const y_ = (n, a) => {
  if (!ct().followPointer?.(n)) return;
  const r = a.items();
  for (const s of r) s.getBoundingClientRect();
  r[0]?.parentElement?.getBoundingClientRect(), gy(n, a);
}, x_ = () => Lt((n) => n.workspaceTabs());
function w_({ visual: n, full: a }) {
  const r = a ? `${n.id}#full` : n.id;
  return ht(() => () => ct().engines?.release("chat-visual", r), [r]), H.createElement("div", { "data-perch-engine": "chat-visual", "data-perch-key": r, role: "img", "aria-label": n.title, "data-testid": "chat-visual-image", className: "size-full" });
}
let __ = 0;
function dp({ text: n, refs: a = "", outer: r, after: s }) {
  const i = ct().markdown, c = H.useMemo(() => `chat-markdown-${++__}`, []);
  fa(() => {
    i?.show(c, (n ?? "") + a);
  }, [c, n, a]), ht(() => () => i?.release(c), [c]);
  let { top: d, bottom: u } = yx(n);
  return s && (d = Math.max(d, 0.5)), H.createElement("div", { className: r ? "message__markdown min-w-0" : "min-w-0", "data-testid": r ? "chat-markdown" : void 0, "data-perch-engine": "chat-markdown", "data-perch-key": c, style: d || u ? { marginTop: `${d}em`, marginBottom: `${u}em` } : void 0 });
}
const hl = /* @__PURE__ */ new Map();
function k_({ lang: n, source: a }) {
  const r = `${n}:${a}`;
  return fa(() => (hl.set(r, (hl.get(r) ?? 0) + 1), () => void hl.set(r, (hl.get(r) ?? 1) - 1)), [r]), ht(() => () => {
    hl.get(r) === 0 && (hl.delete(r), ct().engines?.release("chat-diagram", r));
  }, [r]), H.createElement("div", { className: "my-2 min-w-0", "data-perch-engine": "chat-diagram", "data-perch-key": r, role: "img", "aria-label": a.slice(0, 500), "data-testid": "chat-diagram" });
}
function S_({ text: n, streaming: a = !1 }) {
  const r = !!ct().coreCan?.(nx), s = H.useMemo(() => Cx(n, a, r), [n, a, r]);
  if (s.length === 1 && s[0].kind === "markdown") return H.createElement(dp, { text: s[0].text, outer: !0 });
  let i = Ic;
  return H.createElement(
    "div",
    { className: "message__markdown min-w-0", "data-testid": "chat-markdown" },
    s.map((c, d) => {
      if (c.kind === "diagram") return H.createElement(k_, { key: `diagram-${d}`, lang: c.lang, source: c.source });
      if (c.kind !== "ui") return H.createElement(dp, { key: `markdown-${d}`, text: c.text, refs: c.refs, after: d > 0 });
      const u = i;
      return i = yh(c.blocks, u).left, H.createElement(Bx, { key: `ui-${d}`, blocks: c.blocks, budget: u });
    })
  );
}
let E_ = 0;
function N_({ path: n, content: a }) {
  const { source: r, truncated: s } = vx(a ?? ""), i = ct().markdown, c = H.useMemo(() => `markdown-${++E_}`, []);
  return fa(() => {
    i?.show(c, r);
  }, [c, r]), ht(() => () => i?.release(c), [c]), H.createElement(
    "div",
    { className: "min-h-0 min-w-0 flex-1 overflow-auto px-4 py-3 text-[0.8rem]", style: { display: "flex", flexDirection: "column" }, tabIndex: 0, role: "region", "aria-label": `Rendered preview of ${n}`, "data-testid": "workspace-markdown-preview" },
    s && H.createElement(
      "p",
      { role: "status", className: "mt-0 text-[0.7rem] text-yellow", "data-testid": "workspace-markdown-truncated" },
      `This document is large: only the first ${Ks.toLocaleString()} characters are rendered. Switch to Source to see all of it.`
    ),
    H.createElement(
      "div",
      { className: "message__markdown file-markdown", style: { display: "flex", flexDirection: "column", flex: "1 1 0%", minHeight: 0 } },
      H.createElement("div", { "data-perch-engine": "markdown", "data-perch-key": c, className: "min-h-0 min-w-0 flex-1" })
    )
  );
}
const z_ = ha("file-menu"), T_ = /* @__PURE__ */ new Map(), C_ = ["requestTree", "searchFiles", "openFile", "reloadFile", "requestPreview", "updateDraft", "saveFile", "overwriteFile", "setWrap"];
function M_(n, a = {}) {
  const r = Lt((g) => g.workspaceFiles(n)), s = !!a.git, i = r.git?.entries, c = H.useMemo(() => s && i?.length ? Nw(i) : T_, [i, s]), d = r.trees?.[""]?.state === "ready", { isGit: u, ready: p } = r.git ?? {};
  ht(() => {
    s && u && p && d && ct().gitReview?.(n)?.statusState !== "loading" && ct().gitDo("refreshStatus", n).catch(() => {
    });
  }, [s, u, p, d, n]);
  const b = H.useMemo(() => Object.fromEntries(C_.map((g) => [g, (...k) => (ct().filesDo(g, n, ...k), null)])), [n]), v = Lt((g) => !!g.contextBridgeAvailable?.(n)), h = H.useMemo(() => v ? (g) => {
    if (g.kind !== "editor") return ct().askAgent(n, g);
    const k = ct().workspaceFiles(n)?.documents?.[g.path];
    return ct().askAgent(n, { ...g, dirty: k?.content !== k?.savedContent });
  } : void 0, [v, n]);
  return H.useMemo(() => ({
    workspace: r.workspace,
    connected: r.connected,
    trees: r.trees,
    documents: r.documents,
    previews: r.previews,
    search: r.search ?? void 0,
    wrap: r.wrap,
    git: { ...r.git, decorations: c },
    actions: b,
    askAgent: h
  }), [r, c, b, h]);
}
const j_ = () => Lt((n) => n.statusLine()), A_ = () => Lt((n) => n.zoom()), O_ = () => Lt((n) => n.paneLook()), R_ = () => Lt((n) => n.keybindings?.() ?? []), D_ = Object.freeze({ usage: Object.freeze([]), updatedAt: 0, spend: null, redeemResult: null });
function B_(n) {
  const a = !!n?.keepFresh, r = Lt((i) => i.statusLine?.().connected ?? !1), s = Lt((i) => i.planUsage?.() ?? D_);
  return ht(() => {
    if (!a || !r) return;
    let i;
    const c = () => {
      ct().command("usage.get"), i = setTimeout(c, 18e4);
    };
    return c(), () => clearTimeout(i);
  }, [a, r]), s;
}
const H_ = () => ct().command("usage.get", { force: !0 }), U_ = (n) => ct().command("usage.redeemReset", { accountId: n }), q_ = () => Tr("app.zoom_reset"), L_ = {
  focused: "bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] hover:bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] text-fg font-semibold",
  visible: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg",
  hidden: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg"
}, G_ = (n, a, r) => ct().beginTabDrag?.(n, a, r);
function Y_(n) {
  ht(() => ct().onRequest?.("new-tab", n) ?? void 0, [n]);
}
const K_ = (n) => Tr("browser.open", { workspaceId: n }), V_ = (n, a) => Tr("file.open", { workspaceId: n, path: a }), Q_ = () => null, X_ = () => null, Z_ = ha("new-file"), J_ = [
  "refreshStatus",
  "selectAgentSession",
  "loadDiff",
  "loadDiffFile",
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
], $_ = /* @__PURE__ */ new Set(["discardPreview", "commitPreview", "previewBatch", "sendBatch"]);
function W_(n) {
  const a = {};
  for (const r of J_)
    a[r] = (...s) => {
      const i = ct().gitDo(r, n, ...s);
      return $_.has(r) ? i.then((c) => c ?? null, () => null) : (i.catch?.((c) => console.error(`perch: ${r}: ${c?.message ?? c}`)), null);
    };
  return a;
}
function F_(n) {
  const a = Lt((s) => s.gitReview(n)), r = H.useMemo(() => W_(n), [n]);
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
function $h(n) {
  const { workspaceId: a } = n, r = `diff:${a}:${H.useId()}`, s = ct(), i = H.useRef(null);
  i.current !== r && (s.diff.open(r, { workspaceId: a }), i.current = r), s.diff.setProps(r, {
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
  const c = Lt((p) => p.gitReview(a)).comments ?? [], d = H.useSyncExternalStore(Lh, () => s.diff.seq(r)), u = H.useRef(n);
  return u.current = n, ht(() => {
    const p = u.current, b = (v) => c.find((h) => h.id === v);
    for (const v of s.diff.events(r))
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
          const h = b(v.commentId);
          h && p.onEditComment?.(h);
          break;
        }
        case "editBody":
          p.onEditBody?.(v.text);
          break;
        case "saveEdit": {
          const h = b(v.commentId);
          h && p.onSaveEdit?.(h);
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
          const h = b(v.commentId);
          h && p.onResolve?.(h);
          break;
        }
        case "delete": {
          const h = b(v.commentId);
          h && p.onDelete?.(h);
          break;
        }
      }
  }, [d, r]), H.createElement("div", { "data-perch-engine": "diff", "data-perch-key": r, "data-testid": "git-diff", className: n.className ?? "min-h-0 flex-1" });
}
$h.splitLayout = !0;
function I_(n) {
  return H.createElement(ww, { ...n, perch: ct() });
}
function P_(n, a) {
  const r = n.selection(a);
  if (r) return r;
  const s = n.value(a), i = s.split(`
`).length - (s.endsWith(`
`) && s.length ? 1 : 0);
  return { text: s, startLine: 1, endLine: Math.max(1, i) };
}
function tk({ onGo: n, onClose: a }) {
  const [r, s] = H.useState(""), i = (c) => {
    c?.preventDefault?.();
    const [d, u] = r.split(":").map((p) => Number.parseInt(p, 10));
    Number.isFinite(d) ? n(d, Number.isFinite(u) ? u : 1) : a();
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
      onChange: (c) => s(c.target.value),
      onKeyDown: (c) => {
        c.key === "Escape" ? (c.preventDefault(), a()) : c.key === "Enter" && i(c);
      }
    }),
    H.createElement("button", { type: "button", className: Nr, onClick: i }, "OK")
  );
}
function ek({ value: n, onChange: a, onSave: r, onCaret: s, readOnly: i, wrap: c, label: d, path: u, docKey: p, onAskAgent: b, ref: v }) {
  const h = ct().editor, g = H.useRef(null);
  g.current = { onChange: a, onSave: r, onCaret: s, onAskAgent: b };
  const [k, , N] = String(p).split("\0"), T = !!h && N !== void 0 && /^\d+$/.test(N), j = Lt((x) => T ? x.workspaceFiles(k)?.carets?.[p] ?? null : null);
  ht(() => {
    j && g.current.onCaret?.({ line: j.line, col: j.col });
  }, [j?.line, j?.col]);
  const U = H.useRef(n), [E, Q] = H.useState(null), [Y, L] = H.useState(!1), J = () => {
    if (!h || !g.current.onAskAgent) return;
    const { text: x, startLine: z, endLine: S } = P_(h, p);
    g.current.onAskAgent(x, z, S);
  };
  if (H.useImperativeHandle(v, () => ({
    openGoto: () => L(!0),
    focus: () => h?.focus(p),
    askAgent: J
  }), [p]), fa(() => {
    if (!h) return;
    h.open(p, { path: u, value: n, readonly: !!i, wrap: !!c, label: d }), U.current = n;
    const x = h.watch(p, (z) => {
      for (const S of z)
        if (S.type === "change") {
          const M = h.value(p);
          U.current = M, g.current.onChange?.(M);
        } else S.type === "caret" ? g.current.onCaret?.({ line: S.line, col: S.col }) : S.type === "save" ? g.current.onSave?.() : S.type === "goto" ? L(!0) : S.type === "contextmenu" && Q({ x: S.x, y: S.y });
    });
    return () => {
      x(), h.park(p);
    };
  }, [p]), ht(() => {
    !h || T || n === U.current || (U.current = n, h.setValue(p, n, { external: !0 }));
  }, [p, n]), ht(() => {
    h?.setReadonly(p, !!i);
  }, [p, i]), ht(() => {
    h?.setWrap(p, !!c);
  }, [p, c]), !h)
    return H.createElement("textarea", { className: "h-full min-h-0 w-full flex-1 bg-transparent font-mono text-text", "aria-label": d, value: n, readOnly: i, onChange: (x) => a?.(x.target.value) });
  const w = (x) => () => {
    Q(null), x(), h.focus(p);
  }, y = E ? !!h.selection(p) : !1;
  return H.createElement(
    "div",
    { className: "relative flex h-full min-h-0 min-w-0 flex-1 flex-col", "aria-label": d },
    Y && H.createElement(tk, {
      onGo: (x, z) => {
        L(!1), h.goTo(p, x, z), h.focus(p);
      },
      onClose: () => {
        L(!1), h.focus(p);
      }
    }),
    H.createElement("div", { "data-perch-engine": "editor", "data-perch-key": p, className: "min-h-0 min-w-0 flex-1" }),
    E && H.createElement(Gx, {
      x: E.x,
      y: E.y,
      readOnly: !!i,
      canUndo: h.canUndo(p),
      canRedo: h.canRedo(p),
      hasSelection: y,
      onClose: () => Q(null),
      actions: {
        undo: w(() => h.undo(p)),
        redo: w(() => h.redo(p)),
        cut: w(() => h.cut(p)),
        copy: w(() => h.copy(p)),
        paste: w(() => h.paste(p)),
        selectAll: w(() => h.selectAll(p)),
        find: w(() => h.openSearch(p, !1)),
        replace: w(() => h.openSearch(p, !0)),
        gotoLine: () => {
          Q(null), L(!0);
        },
        ...b ? { askAgent: () => {
          Q(null), J();
        } } : {}
      }
    })
  );
}
const nk = Object.freeze({ pages: [], shownId: null, tabCount: 0 });
function ak(n) {
  const a = Lt((r) => r.browserPages?.(n) ?? nk);
  return H.useMemo(() => {
    const r = (s, i) => ct().command(s, { workspaceId: n, ...i });
    return {
      pages: a.pages ?? [],
      shownId: a.shownId ?? null,
      tabCount: a.tabCount ?? 0,
      open: () => {
        const s = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
        return r("browser.drawer.open", { id: s }), s;
      },
      select: (s) => r("browser.drawer.select", { id: s }),
      close: (s) => r("browser.drawer.close", { id: s }),
      closeAll: () => r("browser.drawer.closeAll", {}),
      // The window follows the page itself; nothing to keep here.
      setUrl: () => {
      }
    };
  }, [a, n]);
}
function lk({ pageId: n, active: a }) {
  const r = `drawer
${n}`;
  return ht(() => {
    a && ct().command("browser.focus", { key: r });
  }, [a, r]), H.createElement("div", {
    "data-perch-engine": "browser",
    "data-perch-key": r,
    "data-testid": "browser-page",
    style: { display: "flex", flex: "1 1 0%", minHeight: 0, minWidth: 0 }
  });
}
const Nk = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  AgentIcon: Qh,
  BrowserPage: lk,
  ChatVisual: w_,
  Chevron: nu,
  CloseIcon: My,
  CodeEditor: ek,
  ConfirmDialog: o_,
  CopyButton: S2,
  DecisionsDialog: p_,
  Dialog: Zh,
  DiffView: $h,
  EllipsisIcon: Ty,
  FileAsset: I_,
  FileEntryMenu: z_,
  FileIcon: Sw,
  FolderBrowser: d_,
  GearIcon: Cy,
  GitMarker: zw,
  HostStateDot: Oy,
  InstructionsDialog: f_,
  Markdown: S_,
  MarkdownPreview: N_,
  MemoryDialog: m_,
  MenuCheckItem: rw,
  ModeSwitch: Ow,
  NewFilePrompt: Z_,
  NewSessionMenu: r_,
  PageIcon: cw,
  PlusIcon: fh,
  QrCode: Yw,
  Select: Uc,
  SessionDot: e_,
  SessionMenu: l_,
  SettingRow: Xw,
  SettingsGroup: Kw,
  SettingsQuery: wr,
  SlashPopover: M2,
  Slot: n_,
  Submenu: lw,
  Switch: Zw,
  TabDragLayer: X_,
  TabMenu: Q_,
  WorktreeMenu: g_,
  agentStateColor: U2,
  anchoredPopoverStyle: A2,
  assetKind: _h,
  beginReorderDrag: y_,
  beginTabDrag: G_,
  bindHost: Hx,
  buttonClass: ie,
  cn: Ct,
  drawConfirmationsInPlace: i_,
  drawFolderBrowserInPlace: c_,
  drawWorktreeInPlace: h_,
  formatPath: n4,
  ghostButton: B2,
  glassClass: t4,
  iconButton: H2,
  isMac: Gh,
  keyLabel: Hc,
  menuDividerClass: Zs,
  menuItemClass: Yh,
  menuPanel: zr,
  nestSessions: t_,
  newId: O2,
  openBrowserTab: K_,
  openFileTab: V_,
  pickFolder: K2,
  redeemUsageReset: U_,
  refreshUsage: H_,
  resetZoom: q_,
  rowActionClass: D2,
  runCommand: Tr,
  segmentClass: R2,
  settingsClass: $w,
  shortcutFor: q2,
  shortcutLabel: Kh,
  startPaneWhenReady: Jh,
  startSession: Y2,
  tabStateClass: L_,
  tapButtonClass: e4,
  tip: L2,
  useAddProject: X2,
  useAddProjectRequest: P2,
  useAgentChoices: I2,
  useAttachmentPreview: y2,
  useBrowserPages: ak,
  useDismissOnOutsideClick: wh,
  useGitReview: F_,
  useHome: G2,
  useHostSnapshot: Lt,
  useHosts: V2,
  useKeybindings: R_,
  useNativeChat: _2,
  useNavigation: lu,
  useNewTabRequest: Y_,
  useNotifications: F2,
  usePaneLook: O_,
  usePlanUsage: B_,
  useResourceState: Pw,
  useSessionFolders: Q2,
  useSettingsQuery: Jw,
  useStatusLine: j_,
  useWorkspaceFiles: M_,
  useWorkspaceTabs: x_,
  useZoom: A_,
  version: j2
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
const su = {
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
  su[n] = (a, r) => a[n](r);
const zk = Object.keys(su);
function mc(n, a) {
  for (const [r, s] of Object.entries(a)) {
    const i = su[r];
    if (!i) throw new Error(`the description key ${r} has no GPUI builder`);
    s != null && (n = i(n, s));
  }
  return n;
}
const Ba = (n) => ({ clientX: n?.position?.x ?? 0, clientY: n?.position?.y ?? 0, ...Wh(n) }), Wh = (n) => {
  const a = n?.modifiers ?? {};
  return { metaKey: !!a.platform, ctrlKey: !!a.control, shiftKey: !!a.shift, altKey: !!a.alt };
}, Gc = /* @__PURE__ */ new WeakSet(), Js = /* @__PURE__ */ new WeakSet(), $s = /* @__PURE__ */ new WeakSet();
function fp(n, a, r) {
  const s = n.pressed, i = Ba(r);
  return s && s.x === i.clientX && s.y === i.clientY ? s.id : a;
}
function rk(n, a, r, s) {
  if (n.name) return n.name;
  if (!(a.size || n.hover || n.focus || n.active || n.track_hover && oi.has(n.group) || r || s)) return null;
  const i = n.meta?.attrs["data-testid"];
  return i ? `~${n.id}:${i}` : `~${n.id}`;
}
const Fh = (n) => (n.children ?? []).some((a) => a.kind === "text" ? String(a.text ?? "").trim() !== "" : Fh(a));
function sk(n) {
  const a = n.meta?.attrs;
  return a && (a.title || (n.meta.tag === "button" && a["aria-label"] && !Fh(n) ? a["aria-label"] : "") || a["data-overflow-title"]) || "";
}
const Ih = (n, a = !1) => (n.children ?? []).some((r) => r.kind === "text" ? !a || /\s/.test(String(r.text ?? "").trim()) : r.kind === "div" && r.style?.flex_direction !== "row" && r.style?.whitespace !== "nowrap" && Ih(r, !0)), Xe = (n) => n.style?.display !== "hidden";
let oi = /* @__PURE__ */ new Set(), bl = null, mp = null, pp = "nearest";
const Tk = 8;
let ik = 0;
function ok(n, a, r) {
  const s = n.scrolls ?? (n.scroll ? [n.scroll] : []);
  if (!s.length) return null;
  const i = a.areas ??= /* @__PURE__ */ new Map();
  let c = i.get(r);
  if (!c) {
    const u = new Set([...i.values()].map((b) => b.scroll));
    let p = s.find((b) => !u.has(b));
    if (!p) {
      const [b, v] = [...i].reduce((h, g) => g[1].seen < h[1].seen ? g : h);
      i.delete(b), p = v.scroll, p.set_scroll_top?.(0);
    }
    c = { scroll: p, ids: [], seen: 0 }, i.set(r, c);
  }
  c.seen = ++ik;
  const d = a.document;
  return d.scrollArea || (d.itemBounds = (u) => {
    for (const p of i.values()) {
      const b = p.ids.indexOf(u);
      if (b >= 0) return p.scroll.item_bounds?.(b) ?? null;
    }
    return null;
  }, d.scrollArea = (u) => {
    const p = i.get(u)?.scroll.scroll_top?.();
    return p?.height ? p : null;
  }), c;
}
function Ph(n, a) {
  for (const r of n.children ?? []) {
    if (r.kind === "text") continue;
    if (r.id === a) return [r];
    const s = Ph(r, a);
    if (s.length) return [r, ...s];
  }
  return [];
}
let Yc = null;
const hp = /* @__PURE__ */ new WeakMap();
function tg(n, a = /* @__PURE__ */ new Set()) {
  let r = hp.get(n);
  if (!r) {
    r = /* @__PURE__ */ new Set();
    for (const { group: s, style: i } of n.group_hover ?? []) "display" in i && r.add(s);
    for (const s of n.children ?? []) if (s.kind !== "text") for (const i of tg(s)) r.add(i);
    hp.set(n, r);
  }
  for (const s of r) a.add(s);
  return a;
}
let vn = null;
const ck = (n, a, r, s, i, c, d) => `${+a}|${r}|${s.text_size}|${s.line_height}|${s.whitespace}|${s.text_ellipsis}|${+i}|${c ? `${c.group}|${c.color}` : ""}|${+Gc.has(n)}|${+Js.has(n)}|${+$s.has(n)}|${d.get(n)?.flex_basis ?? ""}`, uk = 64, gp = /* @__PURE__ */ new WeakMap();
function eg(n) {
  let a = gp.get(n);
  if (a === void 0) {
    a = 1;
    for (const r of n.children ?? []) r.kind !== "text" && (a += eg(r));
    gp.set(n, a);
  }
  return a;
}
const bp = /* @__PURE__ */ new WeakMap();
function ng(n) {
  let a = bp.get(n);
  return a === void 0 && (a = n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll" || (n.children ?? []).some((r) => r.kind !== "text" && ng(r)), bp.set(n, a)), a;
}
function ag(n, a, r, s) {
  let i = dk(a.get(n), r.get(n));
  if (n.kind === "text") return i;
  for (const c of n.children ?? []) ag(c, a, r, s) || (i = !1);
  return i && s.add(n), i;
}
function dk(n, a) {
  if (n === a) return !0;
  if (!n || !a) return !1;
  const r = Object.keys(n);
  if (r.length !== Object.keys(a).length) return !1;
  for (const s of r) if (n[s] !== a[s]) return !1;
  return !0;
}
function Kc(n, a, r, s, i = !1, c = !1, d = null, u = {}, p = !1, b = /* @__PURE__ */ new Map(), v = null) {
  if (n.kind === "text") return b.get(n)?.text ?? n.text;
  const h = vn && !i && !ng(n) && !bl?.has(n.id) && eg(n) <= uk ? ck(n, c, d, u, p, v, b) : null;
  if (h !== null && vn.clean.has(n)) {
    const k = vn.from.get(n), N = k?.key === h ? a.reuse(k.id, vn.generation) : null;
    if (N)
      return vn.next.set(n, { id: N.__id, key: h }), N;
  }
  const g = fk(n, a, r, s, i, c, d, u, p, b, v);
  return h !== null && vn.next.set(n, { id: g.__id, key: h }), g;
}
function fk(n, a, r, s, i, c, d, u, p, b, v) {
  const h = Gc.has(n);
  c ||= n.style.opacity === 0 || n.style.visibility === "invisible" || n.style.display === "hidden";
  const g = c && !!n.name;
  c && (n.name || n.range_name) && (n = { ...n, range_name: void 0, also: void 0 }), n.style.text_color !== void 0 && (v = null), d = n.style.text_color ?? d;
  const k = !!n.hover?.text_color && ig(n), N = n.group ?? (k ? `~g${n.id}` : null);
  k && (v = { group: N, color: n.hover.text_color }), u = { ...u };
  for (const A of ["text_size", "line_height", "whitespace", "text_ellipsis"]) n.style[A] !== void 0 && (u[A] = n.style[A]);
  const T = new Set(n.events ?? []), j = i ? { count: 0, hits: /* @__PURE__ */ new Set(), at: null } : !c && !n.pointer_none && n.style.position === "absolute" ? Yc : null, U = j ? j.count++ : -1;
  i && (Yc = j);
  let E;
  if (n.kind === "image" && !n.markup ? (E = a.image(n.src), n.object_fit && (E = E.object_fit(n.object_fit))) : E = a.div(), n.kind === "engine" && (E = E.child(s.engine ? s.engine(n.engine, n.key) : a.div())), n.markup && n.kind === "svg" && v && v.color !== d) {
    const { group: A, color: K } = v, P = () => a.div().absolute().top(0).left(0).size_full();
    E = E.child(P().group_hover(A, (X) => X.invisible()).child(s.icon(`~icon-${n.id}`, n.markup, d))).child(P().invisible().group_hover(A, (X) => X.visible()).child(s.icon(`~icon-${n.id}-hover`, n.markup, K)));
  } else n.markup && (E = E.child(s.icon(`~icon-${n.id}`, n.markup, n.kind === "svg" ? d : "")));
  const Q = c ? "" : sk(n), Y = rk(n, T, !!j, !!Q);
  if (Y && (E = E.id(Y)), g && E.unprobed && (E = E.unprobed()), Q && (E = E.tooltip(Q, !n.meta.attrs.title && Q === n.meta.attrs["data-overflow-title"])), n.measure && (E = E.measure(n.measure)), bl?.has(n.id) && !(n.children ?? []).some((A) => bl.has(A.id)) && (bl = null, E = E.reveal_in(mp, pp)), n.name && E.also_named) for (const A of n.also ?? []) E = E.also_named(A);
  E = mc(E, { ...n.style, ...b.get(n) });
  const L = u.whitespace !== "nowrap" && !u.text_ellipsis;
  p && L && n.style.flex_shrink !== 0 && n.style.min_w === void 0 && Ih(n) && (E = E.min_w(0));
  for (const A of ["hover", "focus", "active"]) n[A] && (E = E[A]((K) => mc(K, n[A])));
  N && (E = E.group(N));
  for (const { group: A, style: K } of n.group_hover ?? []) {
    const { display: P, ...X } = K;
    Object.keys(X).length && (E = E.group_hover(A, (C) => mc(C, X)));
  }
  const J = (n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll") && r.document ? ok(a, r, n.id) : null;
  if (J) {
    const { scroll: A } = J, K = r.document.scrollTarget;
    (K ? (n.children ?? []).filter(Xe).findIndex((C) => sg(C, K.id)) : -1) >= 0 && (r.document.scrollTarget = null, bl = new Set(Ph(n, K.id).map((C) => C.id)), mp = A, pp = r.document.scrollBlock), E = E.track_scroll(A), J.ids = (n.children ?? []).filter(Xe).map((C) => C.id);
    const X = r.document.scrollTo;
    X?.id === n.id && A.set_scroll_top && (r.document.scrollTo = null, A.set_scroll_top(X.top));
  }
  const w = n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll";
  n.style.overflow_x === "scroll" && n.meta.attrs["data-edge-fades"] !== void 0 && (E = E.edge_fades());
  const y = i && !n.pointer_none || n.blocks_pointer;
  if ((w && Js.has(n) || y) && (E = E.on_scroll_wheel((A, K) => K.stop_propagation?.())), w && T.has("scroll") && (n.meta.attrs["data-scroll-edges"] !== void 0 ? E = E.on_scroll_edges((A) => {
    r.dispatch(n.id, "scroll", {}), A.notify();
  }) : E = E.on_scroll_wheel((A, K) => {
    r.dispatch(n.id, "scroll", {}), K.notify();
  })), w && n.meta.attrs["data-keep-place"] !== void 0 && (E = E.keep_place(String(n.meta.attrs["data-keep-place"]))), w || Js.has(n)) for (const A of n.children ?? []) A.kind !== "text" && Js.add(A);
  n.kind === "input" && !n.disabled && (E = E.on_mouse_down("left", (A, K) => {
    A.bounds && r.setBounds(n.id, A.bounds), r.focus(n.id), K.notify();
  }));
  const x = n.kind === "input" ? n : n.meta?.tag === "label" ? rg(n) : null;
  x && !x.disabled && /^(checkbox|radio)$/.test(x.input_type) && (E = E.on_click((A, K) => {
    K.stop_propagation?.(), r.toggle(x.id), K.notify();
  }));
  const z = ["click", "double_click", "context_menu", "mouse_down", "mouse_up"].some((A) => T.has(A));
  if (z || h) for (const A of n.children ?? []) A.kind !== "text" && Gc.add(A);
  if (z && (E = E.on_mouse_down("left", (A, K) => {
    K.stop_propagation?.(), A.bounds && r.setBounds(n.id, A.bounds);
    const P = { ...Ba(A), button: 0, buttons: 1, detail: A.click_count }, X = fp(r, n.id, A);
    r.pressed = null, r.dispatch(X, "pointerdown", { ...P, pointerType: "mouse" }), r.dispatch(X, "mousedown", P) && r.pressFocus?.(X), K.notify();
  }), E = E.on_mouse_down("right", (A, K) => {
    K.stop_propagation?.(), A.bounds && r.setBounds(n.id, A.bounds);
    const P = fp(r, n.id, A);
    r.pressed = null, r.dispatch(P, "contextmenu", { ...Ba(A), button: 2 }), K.notify();
  }), E = E.on_mouse_up("left", (A, K) => {
    K.stop_propagation?.();
    const P = { ...Ba(A), button: 0 };
    r.dispatch(n.id, "pointerup", { ...P, pointerType: "mouse" }), r.dispatch(n.id, "mouseup", P), K.notify();
  }), E = E.on_click((A, K) => {
    r.dispatch(n.id, A.click_count === 2 && T.has("double_click") ? "dblclick" : "click", { detail: A.click_count, button: 0, ...Wh(A) }), K.notify();
  })), n.blocks_pointer && !z)
    for (const A of ["left", "right"]) E = E.on_mouse_down(A, (K, P) => P.stop_propagation?.());
  else if (h && !z)
    for (const A of ["left", "right"])
      E = E.on_mouse_down(A, (K) => {
        const P = Ba(K);
        (r.pressed?.x !== P.clientX || r.pressed?.y !== P.clientY) && (r.pressed = { id: n.id, x: P.clientX, y: P.clientY });
      });
  if (T.has("drop") || $s.has(n)) for (const A of n.children ?? []) A.kind !== "text" && $s.add(A);
  (T.has("drop") || z && $s.has(n)) && (E = E.on_drop((A, K) => {
    r.drop(n.id, A.paths ?? []), K.notify();
  })), T.has("mouse_move") && (E = E.on_mouse_move((A) => {
    const K = Ba(A);
    r.dispatch(n.id, "pointermove", { ...K, pointerType: "mouse" }), r.dispatch(n.id, "mousemove", K);
  }));
  const M = n.track_hover && oi.has(n.group);
  if ((M || T.has("hover")) && (E = E.on_hover((A, K) => {
    if (T.has("hover")) for (const P of A ? ["pointerenter", "mouseenter"] : ["pointerleave", "mouseleave"]) r.dispatch(n.id, P, { pointerType: "mouse" });
    M && (r.hover(n.id, A), K.notify());
  })), j && (E = E.on_mouse_down_out((A, K) => {
    const P = Ba(A), X = `${P.clientX},${P.clientY}`;
    if (j.at !== X && (j.at = X, j.hits = /* @__PURE__ */ new Set()), j.hits.add(U), j.hits.size < j.count) return;
    j.at = null;
    const C = r.targetAt?.(P.clientX, P.clientY), Z = C ? r.dispatchOutside : r.dispatch;
    Z(C ?? r.document.body.id, "pointerdown", { ...P, pointerType: "mouse" }), Z(C ?? r.document.body.id, "mousedown", P), K.notify();
  })), n.kind === "input" && !/^(checkbox|radio|range|color|file|select)$/.test(n.input_type)) {
    const A = n.value ? String(n.value) : String(n.placeholder ?? "");
    let K = a.div().whitespace_nowrap().overflow_x_hidden();
    const P = Ha(u);
    if (P && (K = K.h(P)), n.input_type === "textarea" && n.value) {
      const X = String(n.value).split(`
`);
      E = E.flex().flex_col(), X.forEach((C, Z) => {
        let I = a.div().flex_none();
        if (P && (I = I.min_h(P)), n.caret && Z === X.length - 1) {
          const at = a.div().w(1).flex_none().bg(d ?? "#ffffff").loop("opacity", { from: 1, to: 0, period: 800, easing: "linear" });
          I = I.flex().flex_row().flex_wrap();
          for (const rt of C.match(/\S+\s*|\s+/g) ?? []) I = I.child(a.div().flex_none().child(rt));
          I = I.child(P ? at.h(P) : at);
        } else C && (I = I.child(C));
        E = E.child(I);
      });
    } else {
      !n.value && d && (K = K.text_color(pk(d)));
      const X = n.input_type === "password" && n.value ? "•".repeat([...A].length) : A;
      if (n.caret) {
        const C = a.div().w(1).flex_none().bg(d ?? "#ffffff").loop("opacity", { from: 1, to: 0, period: 800, easing: "linear" });
        K = K.flex().flex_row(), K = n.value ? K.child(X).child(C) : A ? K.child(C.mr(-1)).child(A) : K.child(C.h(P ?? Math.round((u.text_size ?? 13) * 1.2))), E = E.child(K);
      } else A && (E = E.child(K.child(X)));
    }
    n.field_w && (E = E.child(a.div().w(n.field_w).h(0))), n.input_type !== "textarea" && (E = E.flex().flex_col().justify_center());
  }
  const B = u.whitespace === "nowrap" ? Ha(u) : null, q = n.style.display === "flex" && !String(n.style.flex_direction ?? "row").startsWith("col");
  let F = !n.range_name;
  const D = n.style.display === "flex" && String(n.style.flex_direction ?? "row").startsWith("col") && (n.style.h === void 0 || n.style.h === "auto") && typeof n.style.max_h == "number";
  for (const A of (n.children ?? []).filter(Xe)) {
    const K = A.style?.flex_basis;
    D && A.style.flex_grow > 0 && (K === 0 || typeof K == "string" && K.endsWith("%")) && b.set(A, { ...b.get(A), flex_basis: "auto" });
    let P = Kc(A, a, r, s, !1, c, d, u, q && A.style?.position !== "absolute", b, v);
    const X = !F && (A.kind === "text" || !A.meta), C = A.kind === "text" ? b.get(A)?.h ?? B : null, Z = A.kind === "text" ? b.get(A)?.w : void 0;
    if (X || C || Z !== void 0) {
      let I = a.div();
      X && (I = I.id(n.range_name)), X && !q && n.style.display === "flex" && (I = I[`self_${mk[u.text_align] ?? "start"}`]().max_w("100%")), C && (I = I.h(C)), Z !== void 0 && (I = I.w(Z).flex_none().whitespace_nowrap()), P = I.child(P), F ||= X;
    }
    E = E.child(P);
  }
  return E;
}
const mk = { center: "center", right: "end", end: "end" };
function pk(n) {
  const a = String(n);
  if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(a)) return n;
  const r = a.length === 9 ? Number.parseInt(a.slice(7), 16) : 255;
  return `${a.slice(0, 7)}${Math.round(r / 2).toString(16).padStart(2, "0")}`;
}
const lg = /^(?:[!-,.-~]+|\S)$/u, rg = (n) => {
  for (const a of n.children ?? []) {
    if (a.kind === "input" && /^(checkbox|radio)$/.test(a.input_type)) return a;
    const r = a.kind === "text" ? null : rg(a);
    if (r) return r;
  }
  return null;
}, sg = (n, a) => n.id === a || (n.children ?? []).some((r) => r.kind !== "text" && sg(r, a)), ig = (n) => !!n.markup || (n.children ?? []).some((a) => a.kind !== "text" && ig(a));
function Ha(n) {
  const a = n.line_height;
  return typeof a == "string" && a.endsWith("px") ? Number.parseFloat(a) : typeof a == "number" && typeof n.text_size == "number" ? a * n.text_size : null;
}
function Ck(n, a, r, s, i = 0, c = !1) {
  const d = [n.root, ...n.overlays];
  oi = /* @__PURE__ */ new Set(), Yc = null;
  for (const k of d) tg(k, oi);
  const u = /* @__PURE__ */ new Map();
  s.measure && bk(d, s.measure, u);
  const p = i > 0 ? wk(d, i, u) : /* @__PURE__ */ new Map();
  i > 0 && s.measure && hk(d, i, s.measure, p), yk(d, p), vk(d, p);
  for (const [k, N] of u) p.set(k, { ...p.get(k), ...N });
  const b = a.reuse && a.renderGeneration ? r.retained ??= { built: /* @__PURE__ */ new Map(), overrides: /* @__PURE__ */ new Map(), generation: -1 } : null, v = new Map(p);
  b && n.root && (vn = { from: b.built, generation: b.generation, clean: /* @__PURE__ */ new Set(), next: /* @__PURE__ */ new Map() }, ag(n.root, p, b.overrides, vn.clean));
  let h;
  try {
    h = a.div().relative().size_full().child(Kc(n.root, a, r, s, !1, !1, null, {}, !1, p)), b && Object.assign(b, { built: vn?.next ?? /* @__PURE__ */ new Map(), overrides: v, generation: a.renderGeneration() ?? -1 });
  } finally {
    vn = null, bl = null;
  }
  let g = c && n.overlays.length ? a.div().relative().size_full().window_layer() : h;
  for (const k of n.overlays) g = g.child(Kc(k, a, r, s, !0, !1, null, {}, !1, p));
  return g === h ? h : h.child(g);
}
function hk(n, a, r, s) {
  (Us.scale !== a || Us.measure !== r) && (Us = { scale: a, measure: r, widths: /* @__PURE__ */ new WeakMap(), fonts: /* @__PURE__ */ new WeakMap(), keys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap() });
  const { widths: i, fonts: c, keys: d, visits: u } = Us, p = [], b = (E, Q) => s.set(E, { ...s.get(E), ...Q }), v = (E, Q) => {
    p.push(E, Q), b(E, Q);
  }, h = ["text_size", "font_weight", "font_family", "italic", "whitespace", "text_ellipsis"];
  function g(E, Q, Y) {
    if (E.kind === "text") {
      if (!(Q.whitespace === "nowrap" || lg.test(E.text)) || Q.text_ellipsis || Y || typeof Q.text_size != "number") return NaN;
      const M = r(E.text, { size: Q.text_size, weight: Q.font_weight ?? 400, family: Q.font_family ?? ".SystemUIFont", italic: !!Q.italic });
      return Number.isFinite(M) ? M : NaN;
    }
    if (!Xe(E) || E.kind === "input" || E.kind === "engine" || E.markup) return k(E);
    const L = `${Q.text_size}|${Q.font_weight}|${Q.font_family}|${Q.italic}|${Q.whitespace}|${Q.text_ellipsis}|${+Y}`;
    if (d.get(E) === L && i.has(E)) return i.get(E);
    d.set(E, L);
    const J = { ...Q };
    for (const S of h) E.style[S] !== void 0 && (J[S] = E.style[S]);
    J.text_ellipsis = !!E.style.text_ellipsis, c.set(E, J);
    const w = E.style, y = (E.children ?? []).filter(sn), x = y.map((S) => g(S, J, Y || !!E.tabular));
    let z = k(E);
    if (!Number.isFinite(z) && w.w === void 0) {
      const S = y.map((B, q) => x[q] + (B.kind === "text" ? 0 : dt(B.style.ml) + dt(B.style.mr)));
      let M;
      y.length ? Qe(E) ? M = y.some((B) => B.kind !== "text" && B.style.flex_grow > 0) || w.flex_wrap === "wrap" ? NaN : S.reduce((B, q) => B + q, 0) + dt(w.gap_x) * (y.length - 1) : M = Math.max(...S) : M = 0, z = M + dt(w.pl) + dt(w.pr) + dt(w.border_l) + dt(w.border_r), typeof w.min_w == "number" && (z = Math.max(z, w.min_w)), typeof w.max_w == "number" && (z = Math.min(z, w.max_w));
    }
    return i.set(E, z), z;
  }
  const k = (E) => typeof E.style?.w == "number" ? E.style.w : NaN, N = () => ({ exact: 0, laid: 0 }), T = (E, Q) => {
    if (!Number.isFinite(Q))
      return Object.assign(E, N()), NaN;
    E.exact += Q;
    const Y = Math.round(E.exact * a + 1e-9) / a, L = Y - E.laid;
    return E.laid = Y, L;
  }, j = (E) => Qe(E) && E.style.flex_wrap !== "wrap" && (E.style.justify ?? "start") === "start";
  function U(E) {
    if (!E || E.kind === "text" || !Xe(E)) return;
    const Q = d.get(E), Y = u.get(E);
    if (Y && Q !== void 0 && Y.key === Q) {
      for (let w = 0; w < Y.log.length; w += 2)
        p.push(Y.log[w], Y.log[w + 1]), b(Y.log[w], Y.log[w + 1]);
      return;
    }
    const L = p.length, J = (E.children ?? []).filter(sn);
    if (j(E) && J.length > 1) {
      const w = dt(E.style.gap_x), y = N(), x = !(w && J.some((z) => z.kind === "text" || !Number.isFinite(dt(z.style.ml))));
      v(E, { border_l: T(y, dt(E.style.border_l)), pl: T(y, dt(E.style.pl)) }), x && w && v(E, { gap_x: 0 }), J.forEach((z, S) => {
        const M = (S && x ? w : 0) + (z.kind === "text" ? 0 : dt(z.style.ml));
        if (z.kind === "text")
          M && Object.assign(y, N());
        else {
          const D = T(y, M);
          Number.isFinite(D) && v(z, { ml: D });
        }
        const B = z.kind === "text" ? c.get(E) ?? {} : null, q = z.kind === "text" ? g(z, B, !!E.tabular) : i.get(z);
        if ((z.kind === "text" || !(z.style.flex_grow > 0)) && Number.isFinite(q)) {
          const D = { w: T(y, q) };
          z.kind !== "text" && typeof z.style.w != "number" && z.style.min_w === void 0 && (D.whitespace = "nowrap", D.flex_shrink = 0), v(z, D);
        } else Object.assign(y, N());
        if (z.kind !== "text") {
          const D = T(y, dt(z.style.mr));
          Number.isFinite(D) && v(z, { mr: D });
        }
      });
    }
    for (const w of E.children ?? []) w.kind !== "text" && U(w);
    Q !== void 0 && u.set(E, { key: Q, log: p.slice(L) });
  }
  for (const E of n)
    E && (g(E, {}, !1), U(E));
}
let Us = { scale: 0, measure: null };
const gk = /(?<= +)(?=[^ ])|(?<=[\p{L}\p{N}]-)(?=[\p{L}\p{N}])/u;
function bk(n, a, r) {
  const s = ["text_size", "font_weight", "font_family", "italic", "line_height"], i = (v) => typeof v == "number" ? v : 0, c = (v, h) => h && _r(h) && !Qe(h) && v.style.position !== "absolute" && !["start", "center", "end"].includes(v.style.self) && !["start", "center", "end"].includes(h.style.items);
  qs.measure !== a && (qs = { measure: a, walks: /* @__PURE__ */ new WeakMap() });
  const d = [], u = (v, h) => {
    d.push(v, h), r.set(v, { ...r.get(v), ...h });
  }, p = (v, h, g, k) => {
    if (!v || v.kind === "text" || !Xe(v)) return;
    const N = `${g}|${+c(v, h)}|${k.text_size}|${k.font_weight}|${k.font_family}|${k.italic}|${k.line_height}`, T = qs.walks.get(v);
    if (T?.key === N) {
      for (let U = 0; U < T.log.length; U += 2) u(T.log[U], T.log[U + 1]);
      return;
    }
    const j = d.length;
    b(v, h, g, k), qs.walks.set(v, { key: N, log: d.slice(j) });
  }, b = (v, h, g, k) => {
    const N = v.style;
    let T = typeof N.w == "number" ? N.w : N.w === "100%" ? g : c(v, h) ? g - i(N.ml) - i(N.mr) : NaN;
    typeof N.max_w == "number" && (T = Math.min(T, N.max_w));
    const j = T - i(N.pl) - i(N.pr) - i(N.border_l) - i(N.border_r), U = { ...k };
    for (const Q of s) N[Q] !== void 0 && (U[Q] = N[Q]);
    const E = v.children ?? [];
    if (v.break_anywhere && Number.isFinite(j) && j > 0 && typeof U.text_size == "number" && E.length && E.every((Q) => Q.kind === "text")) {
      const Q = { size: U.text_size, weight: U.font_weight ?? 400, family: U.font_family ?? ".SystemUIFont", italic: !!U.italic }, Y = (w) => a(w.trimEnd(), Q) <= j + 0.01;
      let L = 0;
      for (const w of E) {
        const y = [];
        for (const z of w.text.split(`
`)) {
          let S = "";
          for (const M of z.split(gk)) {
            if (Y(S + M)) {
              S += M;
              continue;
            }
            S && y.push(S.trimEnd()), S = "";
            for (const B of M)
              S && !Y(S + B) && (y.push(S), S = ""), S += B;
          }
          y.push(S.trimEnd());
        }
        const x = y.join(`
`);
        y.every((z) => !z || Y(z)) ? x !== w.text && u(w, { text: x }) : L = NaN, L += y.length;
      }
      const J = Ha(U);
      Number.isFinite(L) && J && N.h === void 0 && E.length === 1 && u(v, { h: L * J + i(N.pt) + i(N.pb) + i(N.border_t) + i(N.border_b) });
    }
    for (const Q of E) p(Q, v, Qe(v) ? NaN : j, U);
  };
  for (const v of n) p(v, null, NaN, {});
}
let qs = { measure: null };
function vk(n, a) {
  const r = (s, i, c) => {
    if (!s || s.kind === "text" || !Xe(s)) return;
    const d = s.style, u = c?.style.display === "flex" && _r(c) && (d.w === void 0 || d.w === "auto") && !d.min_w && (d.self && d.self !== "auto" ? d.self : c.style.items ?? "stretch") !== "stretch", p = Qe(s) && (d.flex_wrap ?? "nowrap") !== "nowrap", b = d.position === "absolute" ? d.w === void 0 && (d.left === void 0 || d.right === void 0) : !p && i && typeof d.w != "number";
    if ((b || !p && u && d.position !== "absolute") && Qe(s))
      for (const h of s.children ?? []) {
        const g = h.kind === "text" ? void 0 : h.style.flex_basis;
        h.kind !== "text" && h.style.flex_grow > 0 && (g === 0 || typeof g == "string" && g.endsWith("%")) && a.set(h, { ...a.get(h), flex_basis: "auto" });
      }
    for (const h of s.children ?? []) r(h, b, s);
  };
  for (const s of n) r(s, !1, null);
}
function yk(n, a) {
  const r = a.heights ?? /* @__PURE__ */ new Map(), s = (p) => r.get(p), i = (p) => {
    const b = s(p);
    if (Number.isFinite(b)) return b;
    if (p.kind === "text" || !Xe(p)) return 0;
    const v = p.style, h = typeof v.min_h == "number" ? v.min_h : 0, g = (p.children ?? []).filter(sn), k = g.map((j) => i(j) + (j.kind === "text" ? 0 : Math.max(0, dt(j.style.mt) || 0) + Math.max(0, dt(j.style.mb) || 0))), N = g.length ? Qe(p) ? Math.max(...k) : k.reduce((j, U) => j + U, 0) + (v.display === "flex" ? (dt(v.gap_y) || 0) * (g.length - 1) : 0) : 0, T = [v.pt, v.pb, v.border_t, v.border_b].reduce((j, U) => j + (dt(U) || 0), 0);
    return Math.max(h, N + T);
  }, c = (p) => !(p.children ?? []).filter(sn).length || Qe(p) ? NaN : i({ ...p, style: { ...p.style, h: void 0, max_h: void 0, min_h: void 0 } }), d = (p, b) => {
    const v = p.style;
    if (typeof v.h == "number") return v.h;
    if (typeof v.max_h == "number") return v.max_h;
    if (!b || !_r(b) || Qe(b)) return NaN;
    const h = b.style, g = typeof h.h == "number" ? h.h : typeof h.max_h == "number" ? h.max_h : NaN, k = (b.children ?? []).filter(sn);
    let N = 0;
    for (const j of k) {
      if (j === p) continue;
      const U = s(j);
      if (!Number.isFinite(U)) return NaN;
      N += U + (j.kind === "text" ? 0 : dt(j.style.mt) + dt(j.style.mb));
    }
    const T = h.display === "flex" ? dt(h.gap_y) * Math.max(0, k.length - 1) : 0;
    return g - dt(h.pt) - dt(h.pb) - dt(h.border_t) - dt(h.border_b) - N - T - dt(v.mt) - dt(v.mb);
  }, u = (p, b) => {
    if (!(!p || p.kind === "text" || !Xe(p))) {
      if (p.scrollbar > 0 && p.style.overflow_y === "scroll") {
        const v = c(p), h = d(p, b);
        Number.isFinite(v) && Number.isFinite(h) && v > h + 0.01 && a.set(p, { ...a.get(p), pr: dt(p.style.pr) + p.scrollbar });
      }
      for (const v of p.children ?? []) u(v, p);
    }
  };
  for (const p of n) u(p, null);
}
const xk = ["text_size", "line_height", "whitespace", "text_ellipsis"], dt = (n) => n == null ? 0 : typeof n == "number" ? n : NaN, _r = (n) => n.style.display === "flex" ? n.style.flex_direction === "col" : !0, Qe = (n) => n.style.display === "flex" && (n.style.flex_direction ?? "row") === "row", sn = (n) => n.kind === "text" || Xe(n) && n.style.position !== "absolute";
function wk(n, a, r = /* @__PURE__ */ new Map()) {
  const s = [...r.values()].map((y) => y.h ?? "").join(",");
  (Ls.scale !== a || Ls.brokenKey !== s) && (Ls = { ...og(a), brokenKey: s });
  const { heights: i, texts: c, textKeys: d, visits: u, places: p } = Ls, b = /* @__PURE__ */ new Map(), v = [], h = (y, x) => {
    const z = b.get(y);
    b.set(y, z ? { ...z, ...x } : x);
  }, g = (y, x) => {
    let z = null;
    for (const S in x)
      Number.isFinite(x[S]) && ((z ??= {})[S] = x[S]);
    z && (v.push(y, z), h(y, z));
  }, k = (y) => {
    for (let x = 0; x < y.length; x += 2)
      v.push(y[x], y[x + 1]), h(y[x], y[x + 1]);
  };
  function N(y, x) {
    if (y.kind === "text") return x.whitespace === "nowrap" || lg.test(y.text) ? Ha(x) ?? NaN : NaN;
    const z = `${x.text_size}|${x.line_height}|${x.whitespace}|${x.text_ellipsis}`;
    if (d.get(y) === z && i.has(y)) return i.get(y);
    let S = x;
    for (const D of xk) y.style[D] !== void 0 && y.style[D] !== S[D] && (S === x && (S = { ...x }), S[D] = y.style[D]);
    d.set(y, z), c.set(y, S);
    const M = y.style, B = (y.children ?? []).filter(sn), q = B.map((D) => N(D, S));
    let F;
    if (r.get(y)?.h !== void 0) F = r.get(y).h;
    else if (M.h !== void 0 && M.h !== "auto") F = dt(M.h);
    else if (y.kind === "engine") F = NaN;
    else if (y.kind === "input")
      F = (y.input_type === "textarea" || y.input_type === "select" ? NaN : Ha(S) ?? NaN) + dt(M.pt) + dt(M.pb) + dt(M.border_t) + dt(M.border_b), M.min_h !== void 0 && (F = Math.max(F, dt(M.min_h)));
    else {
      const D = B.map((K, P) => (K.kind === "text" ? 0 : dt(K.style.mt) + dt(K.style.mb)) + q[P]);
      let A;
      if (Qe(y)) A = M.flex_wrap === "wrap" ? NaN : M.items === "baseline" ? j(B, q, S) : Math.max(0, ...D);
      else if (_r(y)) {
        const K = B.some((X) => X.kind !== "text" && (X.style.flex_grow > 0 || X.style.flex_basis !== void 0)), P = M.display !== "flex" && B.some((X) => X.kind !== "text" && (dt(X.style.mt) || dt(X.style.mb)));
        A = K || P ? NaN : D.reduce((X, C) => X + C, 0) + (M.display === "flex" ? dt(M.gap_y) * Math.max(0, B.length - 1) : 0);
      } else A = NaN;
      F = A + dt(M.pt) + dt(M.pb) + dt(M.border_t) + dt(M.border_b), M.min_h !== void 0 && (F = Math.max(F, dt(M.min_h))), M.max_h !== void 0 && (F = Math.min(F, dt(M.max_h)));
    }
    return i.set(y, F), F;
  }
  const T = (y) => (Ha(y) - (yr + Yp) * y.text_size) / 2 + yr * y.text_size;
  function j(y, x, z) {
    let S = 0, M = 0;
    for (const [B, q] of y.entries()) {
      const F = q.kind === "text" ? z : c.get(q);
      if (!(q.kind === "text" || (q.children ?? []).filter(sn).every((P) => P.kind === "text")) || !Number.isFinite(x[B]) || typeof F.text_size != "number") return NaN;
      const A = q.kind === "text" ? {} : q.style, K = dt(A.mt) + dt(A.border_t) + dt(A.pt) + T(F);
      S = Math.max(S, K), M = Math.max(M, dt(A.mt) + x[B] + dt(A.mb) - K);
    }
    return S + M;
  }
  const U = () => ({ exact: 0, laid: 0 }), E = (y, x) => {
    if (!Number.isFinite(x))
      return Object.assign(y, U()), NaN;
    y.exact += x;
    const z = Math.round(y.exact * a + 1e-9) / a, S = z - y.laid;
    return y.laid = z, S;
  };
  function Q(y) {
    if (y.kind === "text" || !Xe(y)) return;
    const x = d.get(y), z = u.get(y);
    if (z && x !== void 0 && z.key === x) return k(z.log);
    const S = v.length;
    for (const M of (y.children ?? []).filter((B) => B.kind !== "text" && Xe(B) && B.style.position === "absolute")) Q(M);
    if (_r(y) && !Qe(y)) {
      const M = U();
      g(y, { border_t: E(M, dt(y.style.border_t)), pt: E(M, dt(y.style.pt)) }), Y(y, M);
    } else for (const M of (y.children ?? []).filter(sn)) M.kind !== "text" && Q(M);
    x !== void 0 && u.set(y, { key: x, log: v.slice(S) });
  }
  function Y(y, x) {
    const z = (y.children ?? []).filter(sn), S = y.style.display === "flex" ? dt(y.style.gap_y) : 0;
    if (S && z.some((M) => M.kind === "text")) {
      for (const M of z) M.kind !== "text" && Q(M);
      return !1;
    }
    return S && g(y, { gap_y: 0 }), z.forEach((M, B) => {
      if (M.kind === "text") {
        const q = N(M, c.get(y) ?? {});
        Number.isFinite(q) ? g(M, { h: E(x, q) }) : Object.assign(x, U());
        return;
      }
      if (g(M, { mt: E(x, (B ? S : 0) + dt(M.style.mt)) }), Number.isFinite(i.get(M))) J(M, x);
      else if (L(M)) {
        const q = M.style;
        g(M, { border_t: E(x, dt(q.border_t)), pt: E(x, dt(q.pt)) }), g(M, { pb: E(x, dt(q.pb)), border_b: E(x, dt(q.border_b)) });
      } else
        Q(M), Object.assign(x, U());
      g(M, { mb: E(x, dt(M.style.mb)) });
    }), !0;
  }
  function L(y) {
    const x = y.style, z = (y.children ?? []).filter(sn), S = Ha(c.get(y) ?? {});
    return y.kind === "div" && !Qe(y) && z.length > 0 && z.every((M) => M.kind === "text") && Number.isInteger(S) && [x.h, x.min_h, x.max_h].every((M) => M === void 0 || M === "auto");
  }
  function J(y, x) {
    const z = `${d.get(y)}|${Math.round((x.exact - x.laid) * 1e6)}`, S = p.get(y);
    if (S && S.key === z) {
      k(S.log), x.exact += S.exact, x.laid += S.laid;
      return;
    }
    const M = v.length, [B, q] = [x.exact, x.laid];
    w(y, x), p.set(y, { key: z, log: v.slice(M), exact: x.exact - B, laid: x.laid - q });
  }
  function w(y, x) {
    const z = y.style;
    for (const F of (y.children ?? []).filter((D) => D.kind !== "text" && Xe(D) && D.style.position === "absolute")) Q(F);
    const S = x.laid, M = x.exact;
    g(y, { border_t: E(x, dt(z.border_t)), pt: E(x, dt(z.pt)) });
    const B = z.h !== void 0 && z.h !== "auto" || r.get(y)?.h !== void 0, q = i.get(y) - dt(z.pt) - dt(z.pb) - dt(z.border_t) - dt(z.border_b);
    if (y.kind === "input")
      B || E(x, q);
    else if (Qe(y) || B && (z.justify ?? "start") !== "start") {
      for (const F of (y.children ?? []).filter(sn)) F.kind !== "text" && Q(F);
      B || E(x, q);
    } else !Y(y, x) && !B && E(x, q);
    if (B) {
      x.exact = M + i.get(y), x.laid = Math.round(x.exact * a + 1e-9) / a, g(y, { h: x.laid - S });
      return;
    }
    g(y, { pb: E(x, dt(z.pb)), border_b: E(x, dt(z.border_b)) }), g(y, { h: x.laid - S });
  }
  for (const y of n)
    N(y, {}), Q(y);
  return Object.defineProperty(b, "heights", { value: i }), b;
}
const og = (n) => ({ scale: n, heights: /* @__PURE__ */ new WeakMap(), texts: /* @__PURE__ */ new WeakMap(), textKeys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap(), places: /* @__PURE__ */ new WeakMap() });
let Ls = og(0);
const Mk = { sidebar: [{ name: "sidebar-root", selector: "aside.sidebar" }, { name: "sidebar-content", selector: "aside.sidebar > div:first-child" }, { name: "host-switcher", selector: '[data-testid="host-switcher"]' }, { name: "host-chip", selector: '[data-testid="host-switcher"] > div' }, { name: "host-badge", selector: ".sidebar__env-badge" }, { name: "host-name", selector: ".sidebar__env-host" }, { name: "host-meta", selector: '[data-testid="host-switcher"] > div > div:first-child > span:nth-child(3)' }, { name: "host-line", selector: ".sidebar__env-cwd" }, { name: "host-caret", selector: '[data-testid="host-switcher"] > span[aria-hidden="true"]' }, { name: "new-session-button", selector: 'button[data-testid^="new-session-"]', key: { self: !0, attr: "data-testid", strip: "new-session-" } }, { name: "new-session-icon", selector: 'button[data-testid^="new-session-"] > svg' }, { name: "new-session-label", selector: 'button[data-testid^="new-session-"]', textRange: !0 }, { name: "new-session-shortcut", selector: 'button[data-testid^="new-session-"] > span' }, { name: "search-sessions-button", selector: 'button[data-testid="sidebar-search-sessions"]' }, { name: "search-sessions-icon", selector: 'button[data-testid="sidebar-search-sessions"] > svg' }, { name: "overview", selector: '[data-testid="workspace-overview"]' }, { name: "overview-header", selector: '[data-testid="workspace-overview-header"]' }, { name: "overview-title", selector: '[data-testid="workspace-overview-title"]' }, { name: "projects-toggle", selector: '[data-testid="workspace-projects-collapse"]' }, { name: "projects-chevron", selector: '[data-testid="workspace-projects-collapse"] > svg' }, { name: "projects-rollup", selector: '[data-testid="workspace-projects-rollup"]' }, { name: "needs-you-button", selector: '[data-testid="workspace-needs-you"]' }, { name: "organize-button", selector: '[data-testid="workspace-organize"]' }, { name: "organize-icon", selector: '[data-testid="workspace-organize"] > svg' }, { name: "add-project-button", selector: '[data-testid="workspace-add-project"]' }, { name: "add-project-icon", selector: '[data-testid="workspace-add-project"] > svg' }, { name: "add-project-label", selector: '[data-testid="workspace-add-project"]', textRange: !0 }, { name: "project-list", selector: '[data-testid="project-list"]' }, { name: "project", selector: ".workspace-project", key: { self: !0, attr: "data-testid", strip: "workspace-project-" } }, { name: "project-header", selector: ".workspace-project > div:first-child", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-toggle", selector: '[data-testid^="project-toggle-"]', key: { self: !0, attr: "data-testid", strip: "project-toggle-" } }, { name: "project-chevron", selector: '[data-testid^="project-toggle-"] > svg:not([data-testid])', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-folder-icon", selector: '[data-testid="project-folder-icon"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-name", selector: '[data-testid^="project-toggle-"] strong', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-branch", selector: '[data-testid^="project-toggle-"] > span.whitespace-nowrap', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-dirty-mark", selector: '[data-testid^="project-toggle-"] > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-rollup", selector: '[data-testid^="project-rollup-"]', key: { self: !0, attr: "data-testid", strip: "project-rollup-" } }, { name: "project-rollup-badge", selector: '[data-testid^="project-rollup-"] > span', key: { closest: '[data-testid^="project-rollup-"]', attr: "data-testid", strip: "project-rollup-" } }, { name: "project-menu-button", selector: '[data-testid^="workspace-project-menu-"]', key: { self: !0, attr: "data-testid", strip: "workspace-project-menu-" } }, { name: "project-add-button", selector: ".workspace-project > div:first-child .worktree-menu__btn", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-workspaces", selector: ".workspace-project__workspaces", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "workspace", selector: '[data-testid="workspace-tree-root"] [data-testid^="workspace-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-button", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-icon", selector: '[data-testid="workspace-tree-root"] [data-testid="workspace-checkout-icon"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-name", selector: '[data-testid="workspace-tree-root"] strong[title="Double-click to rename"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-branch", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.items-baseline > span', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-dirty-mark", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-pinned-label", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.shrink-0:not([title])', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "hidden-worktrees-button", selector: '[data-testid^="workspace-hidden-"]', key: { self: !0, attr: "data-testid", strip: "workspace-hidden-" } }, { name: "session-row", selector: 'div[class~="group/row"]', key: { find: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-button", selector: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', key: { self: !0, attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark", selector: ".agent-mark", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark-icon", selector: ".agent-mark > span > *", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-title", selector: 'button[data-testid^="workspace-session-"] > span.whitespace-nowrap', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-row-detail", selector: '[data-testid="session-row-detail"]', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-row-project", selector: '[data-testid="session-row-project"]', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-title", selector: "button[data-session] span.truncate:not([data-testid])", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-detail", selector: '[data-testid="status-row-detail"]', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-state-badge", selector: '[data-testid^="session-state-"]', key: { self: !0, attr: "data-testid", strip: "session-state-" } }, { name: "session-menu-button", selector: '[data-testid^="session-menu-button-"]', key: { self: !0, attr: "data-testid", strip: "session-menu-button-" } }, { name: "session-fold-button", selector: '[data-testid^="session-fold-"]', key: { self: !0, attr: "data-testid", strip: "session-fold-" } }, { name: "session-elbow", selector: '[data-testid^="session-elbow-"]', key: { self: !0, attr: "data-testid", strip: "session-elbow-" } }, { name: "session-rollup", selector: '[data-testid^="session-rollup-"]', key: { self: !0, attr: "data-testid", strip: "session-rollup-" } }, { name: "bots", selector: '[data-testid="workspace-bots"]' }, { name: "bots-header", selector: '[data-testid="workspace-bots"] > div:first-child' }, { name: "bots-toggle", selector: '[data-testid="workspace-bots-collapse"]' }, { name: "bots-label", selector: '[data-testid="workspace-bots-collapse"]', textRange: !0 }, { name: "bots-chevron", selector: '[data-testid="workspace-bots-collapse"] > svg' }, { name: "bots-rollup", selector: '[data-testid="workspace-bots-rollup"]' }, { name: "chats", selector: '[data-testid="workspace-chats"]' }, { name: "chats-header", selector: '[data-testid="workspace-chats"] > div:first-child' }, { name: "chats-toggle", selector: '[data-testid="workspace-chats-collapse"]' }, { name: "chats-label", selector: '[data-testid="workspace-chats-collapse"]', textRange: !0 }, { name: "chats-chevron", selector: '[data-testid="workspace-chats-collapse"] > svg' }, { name: "chats-menu-button", selector: '[data-testid="workspace-chats-menu"]' }, { name: "chats-new-button", selector: '[data-testid="workspace-chats-new"]' }, { name: "chats-new-icon", selector: '[data-testid="workspace-chats-new"] > svg' }, { name: "status-view", selector: '[data-testid="workspace-status-view"]' }, { name: "status-section", selector: '[data-testid^="status-section-"]:not([data-testid^="status-section-title-"])', key: { self: !0, attr: "data-testid", strip: "status-section-" } }, { name: "status-heading", selector: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', key: { self: !0, attr: "data-testid" } }, { name: "status-heading-dot", selector: '[data-testid^="status-section-title-"] > span:first-child, [data-testid="status-no-sessions-title"] > span:first-child', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-label", selector: '[data-testid^="status-section-title-"] > span:nth-child(2), [data-testid="status-no-sessions-title"] > span:nth-child(2)', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-count", selector: '[data-testid^="status-section-title-"] > span[aria-label], [data-testid="status-no-sessions-title"] > span[aria-label]', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-note", selector: '[data-testid^="status-section-title-"] > span.truncate, [data-testid="status-no-sessions-title"] > span.truncate', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-project", selector: 'div[data-testid^="status-project-"]', key: { self: !0, attr: "data-testid", strip: "status-project-" } }, { name: "status-project-header", selector: 'div[data-testid^="status-project-"] > div:first-child', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-icon", selector: 'div[data-testid^="status-project-"] > div:first-child > svg', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-title", selector: '[data-testid="status-project-title"]', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-empty-project", selector: '[data-testid^="status-empty-project-"]', key: { self: !0, attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-icon", selector: '[data-testid^="status-empty-project-"] > button:first-child > svg', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-title", selector: '[data-testid^="status-empty-project-"] > button > span.whitespace-nowrap', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "settings-bar", selector: "aside.sidebar > div:last-child" }, { name: "settings-gear", selector: '[data-testid="settings-gear"]' }, { name: "settings-gear-icon", selector: '[data-testid="settings-gear"] > svg' }], tabs: [{ name: "tab-strip", selector: '[data-testid="tab-bar"]' }, { name: "tab-slot", selector: "[data-tab-entry]", key: { self: !0, attr: "data-tab-entry" } }, { name: "tab-separator", selector: '[data-testid="tab-separator"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab", selector: "button.tab-bar__tab", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon", selector: 'button.tab-bar__tab > span[aria-hidden="true"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon-glyph", selector: 'button.tab-bar__tab > span[aria-hidden="true"] > *', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-label", selector: "button.tab-bar__tab span.truncate", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-dirty", selector: 'button.tab-bar__tab span[aria-label="unsaved changes"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-stack-count", selector: '[data-testid^="tab-stack-count-"]', key: { self: !0, attr: "data-testid", strip: "tab-stack-count-" } }, { name: "tab-close", selector: '[data-tab-entry] > button[aria-label^="Close"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-close-glyph", selector: '[data-tab-entry] > button[aria-label^="Close"] > svg', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-new", selector: '[data-testid="tab-new"]' }, { name: "tab-new-glyph", selector: '[data-testid="tab-new"] > svg' }], status: [{ name: "status-bar", selector: "footer.status-bar" }, { name: "status-location", selector: ".status-bar__location" }, { name: "status-dot", selector: ".status-bar__location > span:first-child" }, { name: "status-host", selector: '[data-testid="status-host"]' }, { name: "status-cwd", selector: ".status-item--cwd" }, { name: "status-branch", selector: ".status-bar__branch" }, { name: "status-branch-icon", selector: ".status-bar__branch > svg" }, { name: "status-branch-name", selector: ".status-bar__branch > span" }, { name: "status-details", selector: ".status-bar__details" }, { name: "zoom-indicator", selector: '[data-testid="zoom-indicator"]' }, { name: "status-detail", selector: ".status-bar__details > span" }, { name: "status-usage", selector: ".status-bar__usage" }, { name: "usage-summary", selector: '[data-testid="usage-summary"]' }, { name: "usage-unavailable", selector: '[data-testid="usage-summary"] > span:only-child' }, { name: "usage-account", selector: '[data-testid="usage-summary"] > span.flex' }, { name: "usage-account-name", selector: '[data-testid="usage-summary"] > span.flex > span:first-child' }, { name: "usage-window", selector: '[data-testid="usage-summary"] > span.flex > span:not(:first-child)' }, { name: "status-connection", selector: '[data-testid="status-connection"]' }, { name: "status-connection-glyph", selector: '[data-testid="status-connection"] > svg' }], navigator: [{ name: "navigator-scrim", selector: "body > div.fixed.inset-0" }, { name: "navigator-panel", selector: '[data-testid="navigator"]' }, { name: "navigator-input", selector: '[data-testid="navigator-input"]' }, { name: "navigator-chips", selector: '[data-testid="navigator"] > div:nth-child(2)' }, { name: "navigator-chip", selector: '[data-testid^="navigator-filter-"]', key: { self: !0, attr: "data-testid", strip: "navigator-filter-" } }, { name: "navigator-list", selector: '[data-testid="navigator"] > div:nth-child(3)' }, { name: "navigator-notice", selector: '[data-testid="navigator"] > div:nth-child(3) > p[role]' }, { name: "navigator-empty", selector: '[data-testid="navigator"] div.text-center' }, { name: "navigator-command", selector: '[data-testid^="navigator-command-"]', key: { self: !0, attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-title", selector: '[data-testid^="navigator-command-"] > span:first-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-detail", selector: '[data-testid^="navigator-command-"] > span:last-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-row", selector: '[data-testid^="navigator-row-"]', key: { self: !0, attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-dot", selector: '[data-testid^="navigator-row-"] > :first-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-title", selector: '[data-testid^="navigator-row-"] > span:nth-child(2)', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-detail", selector: '[data-testid^="navigator-row-"] > span:last-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-note", selector: '[data-testid="navigator"] > p:last-child' }], "pane-menu": [{ name: "pane-menu", selector: '[data-testid="pane-context-menu"]' }, { name: "pane-menu-item", selector: '[data-testid="pane-context-menu"] > button', key: { self: !0, attr: "data-testid", strip: "pane-menu-" } }, { name: "pane-menu-divider", selector: '[data-testid="pane-context-menu"] > div.h-px' }, { name: "pane-menu-rename-row", selector: '[data-testid="pane-context-menu"] > div.flex' }, { name: "pane-menu-rename-input", selector: '[data-testid="pane-menu-rename-input"]' }, { name: "pane-menu-rename-confirm", selector: '[data-testid="pane-menu-rename-confirm"]' }], confirm: [{ name: "confirm-scrim", selector: "body > div.fixed.inset-0" }, { name: "confirm-panel", selector: '[data-testid="confirm-dialog"]' }, { name: "confirm-message", selector: ".confirm-dialog__message" }, { name: "confirm-extra", selector: '[data-testid="confirm-dialog"] > :not(.confirm-dialog__message):not(div.flex)' }, { name: "confirm-buttons", selector: '[data-testid="confirm-dialog"] > div.flex' }, { name: "close-guard-stop-sub-sessions", selector: '[data-testid="close-guard-stop-sub-sessions"]' }, { name: "confirm-cancel", selector: '[data-testid="confirm-cancel"]' }, { name: "confirm-accept", selector: '[data-testid="confirm-accept"]' }], dialog: [{ name: "dialog-scrim", selector: "body > div.fixed.inset-0" }, { name: "dialog-panel", selector: '[data-testid="file-name-dialog"]' }, { name: "dialog-title", selector: '[data-testid="file-name-dialog"] > h2' }, { name: "dialog-input", selector: '[data-testid="file-name-input"]' }, { name: "dialog-hint", selector: '[data-testid="file-name-dialog"] > p:not([role])' }, { name: "dialog-error", selector: '[data-testid="file-name-dialog"] > p[role="alert"]' }, { name: "dialog-buttons", selector: '[data-testid="file-name-dialog"] > div.flex' }, { name: "dialog-cancel", selector: '[data-testid="file-name-dialog"] > div.flex > button:first-child' }, { name: "dialog-confirm", selector: '[data-testid="file-name-confirm"]' }], toast: [{ name: "toast-stack", selector: '[data-testid="toast"]' }, { name: "toast-card", selector: '[data-testid="toast"] .animate-toast-in' }, { name: "toast-open", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"])' }, { name: "toast-mark", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > :first-child' }, { name: "toast-heading", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:first-child' }, { name: "toast-detail", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:nth-child(2)' }, { name: "toast-dismiss", selector: '[data-testid^="toast-dismiss-"]' }, { name: "toast-dismiss-glyph", selector: '[data-testid^="toast-dismiss-"] > svg' }], "pane-header": [{ name: "pane-header", selector: '[data-testid^="pane-header-"]', key: { self: !0, attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid])', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon-glyph", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid]) > *', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-name", selector: '[data-testid^="pane-header-"] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state", selector: '[data-testid^="pane-header-"] > span.flex[title]', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-dot", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.rounded-full', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-word", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-controls", selector: '[data-testid^="tile-controls-"]', key: { self: !0, attr: "data-testid", strip: "tile-controls-" } }, { name: "pane-expand", selector: '[data-testid^="tile-expand-"]', key: { self: !0, attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-expand-glyph", selector: '[data-testid^="tile-expand-"] > svg', key: { closest: '[data-testid^="tile-expand-"]', attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-close", selector: '[data-testid^="tile-close-"]', key: { self: !0, attr: "data-testid", strip: "tile-close-" } }, { name: "pane-close-glyph", selector: '[data-testid^="tile-close-"] > svg', key: { closest: '[data-testid^="tile-close-"]', attr: "data-testid", strip: "tile-close-" } }, { name: "pane-corner", selector: "div.pointer-events-auto.absolute" }], "new-session": [{ name: "launcher", selector: ".new-session-popover" }, { name: "launcher-filter", selector: '[data-testid="new-tab-filter"]' }, { name: "launcher-list", selector: "#new-tab-launcher-list" }, { name: "launcher-option", selector: '[role="option"]', key: { self: !0, attr: "data-testid" } }, { name: "launcher-option-icon", selector: '[role="option"] > :first-child:not(span.flex-1):not(kbd)', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-label", selector: '[role="option"] > span.flex-1', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-key", selector: '[role="option"] > kbd', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-note", selector: ".new-session-popover p[role]" }, { name: "agent-select", selector: '[data-testid="new-session-popover-agent"]' }, { name: "agent-manage", selector: ".new-session-popover > div:first-child > button:not([data-testid])" }, { name: "project-option", selector: '[data-testid^="project-option-"]', key: { self: !0, attr: "data-testid", strip: "project-option-" } }, { name: "project-option-name", selector: '[data-testid^="project-option-"]', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" }, textRange: !0 }, { name: "project-option-path", selector: '[data-testid^="project-option-"] > span', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" } }], "tab-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }, { name: "tab-menu-rename-form", selector: '[data-testid="tab-split-menu"] > form' }, { name: "tab-menu-rename-input", selector: '[data-testid="tab-menu-rename-input"]' }, { name: "tab-menu-rename-save", selector: '[data-testid="tab-split-menu"] > form > button' }], select: [{ name: "select-field", selector: '[data-testid="select-demo"]' }, { name: "select-field-label", selector: '[data-testid="select-demo"] > span.truncate' }, { name: "select-chevron", selector: '[data-testid="select-demo"] > svg' }, { name: "select-list", selector: '[role="listbox"]' }, { name: "select-option", selector: '[role="listbox"] > [role="option"]', key: { self: !0, attr: "data-value" } }, { name: "select-option-label", selector: '[role="listbox"] > [role="option"] > span.truncate, [role="listbox"] > [role="option"] > span > span.truncate:first-child', key: { closest: '[role="option"]', attr: "data-value" } }, { name: "select-option-description", selector: '[role="listbox"] > [role="option"] > span > span.truncate:nth-child(2)', key: { closest: '[role="option"]', attr: "data-value" } }, { name: "select-option-check", selector: '[role="listbox"] > [role="option"] > span[aria-hidden]', key: { closest: '[role="option"]', attr: "data-value" } }], "keybind-help": [{ name: "keybind-help-scrim", selector: "body > div.fixed.inset-0" }, { name: "keybind-help-panel", selector: '[data-testid="keybind-help"]' }, { name: "keybind-help-header", selector: '[data-testid="keybind-help"] > div:first-child' }, { name: "keybind-help-title", selector: '[data-testid="keybind-help"] h2' }, { name: "keybind-help-close", selector: '[aria-label="Close keybind help"]' }, { name: "keybind-help-close-glyph", selector: '[aria-label="Close keybind help"] > svg' }, { name: "keybind-help-search", selector: '[data-testid="keybind-help-search"]' }, { name: "keybind-help-list", selector: '[data-testid="keybind-help"] > div:last-child' }, { name: "keybind-help-empty", selector: '[data-testid="keybind-help"] div.text-center' }, { name: "keybind-help-group", selector: '[data-testid="keybind-help"] section' }, { name: "keybind-help-group-title", selector: '[data-testid="keybind-help"] section > h3' }, { name: "keybind-help-row", selector: '[data-testid="keybind-help"] li' }, { name: "keybind-help-keys", selector: '[data-testid="keybind-help"] li > kbd' }, { name: "keybind-help-description", selector: '[data-testid="keybind-help"] li > span' }], launcher: [{ name: "launcher-scrim", selector: "body > div.fixed.inset-0" }, { name: "launcher-panel", selector: '[data-testid="new-session-dialog"]' }, { name: "launcher-title", selector: '[data-testid="new-session-dialog"] > p' }, { name: "launcher-filter", selector: '[data-testid="new-session-filter"]' }, { name: "launcher-list", selector: "#new-session-list" }, { name: "launcher-row", selector: '[data-testid^="new-session-row-"]', key: { self: !0, attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-icon", selector: '[data-testid^="new-session-row-"] > :first-child:not(span):not(kbd)', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-label", selector: '[data-testid^="new-session-row-"] > span.shrink-0', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-detail", selector: '[data-testid^="new-session-row-"] > span.ml-auto', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-key", selector: '[data-testid^="new-session-row-"] > kbd', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-note", selector: "#new-session-list > p" }], "session-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }], "tab-drag": [{ name: "tab-drag-layer", selector: '[data-testid="tab-drag-layer"]' }, { name: "tab-drag-pane", selector: '[data-testid="tab-drag-layer"] > div.bg-surface-1\\/30' }, { name: "tab-drop-zone", selector: '[data-testid="tab-drop-zone"]', key: { self: !0, attr: "data-zone" } }, { name: "tab-drop-label", selector: '[data-testid="tab-drop-zone"] > span' }, { name: "tab-drag-ghost", selector: '[data-testid="tab-drag-ghost"]' }], start: [{ name: "start-panel", selector: '[data-testid="no-session-panel"], [data-testid="cli-start-panel"]' }, { name: "start-column", selector: '[data-testid$="-panel"] > div' }, { name: "start-logo", selector: '[data-testid="no-session-panel"] img' }, { name: "start-name", selector: '[data-testid$="-panel"] h1, [data-testid="no-session-panel"] h1, [data-testid="no-session-panel"] h2' }, { name: "start-hint", selector: '[data-testid$="-panel"] p' }, { name: "start-target", selector: '[data-testid="workspace-start-target"], [data-testid="cli-start-target"]' }, { name: "start-action", selector: '[data-testid="home-add-project"], [data-testid="no-session-create"], [data-testid^="workspace-start-"]:not([data-testid="workspace-start-target"]), [data-testid^="cli-start-agent-"]', key: { self: !0, attr: "data-testid" } }, { name: "start-status", selector: '[role="status"], [role="alert"]' }, { name: "start-status-action", selector: '[role="status"] > button, [role="alert"] > button' }, { name: "start-link", selector: '[data-testid$="-panel"] button.text-subtext-0' }, { name: "start-shortcut-row", selector: '[data-testid="no-session-panel"] dl > div' }, { name: "start-shortcut-label", selector: '[data-testid="no-session-panel"] dl dt' }, { name: "start-shortcut-key", selector: '[data-testid="no-session-panel"] dl kbd' }], "folder-browser": [{ name: "folder-browser", selector: '[data-testid="dir-browser"]' }, { name: "folder-browser-mode-toggle", selector: '[data-testid="dir-browser-mode-toggle"]' }, { name: "folder-browser-up", selector: '[data-testid="dir-browser-up"]' }, { name: "folder-browser-crumbs", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1' }, { name: "folder-browser-crumb", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1 button' }, { name: "folder-browser-filter", selector: '[data-testid="dir-browser-filter"]' }, { name: "folder-browser-list", selector: '[data-testid="dir-browser"] div.overflow-y-auto' }, { name: "folder-browser-entry", selector: '[data-testid^="dir-browser-entry-"]', key: { self: !0, attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-entry-name", selector: '[data-testid^="dir-browser-entry-"] > span:first-child', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-git", selector: '[data-testid^="dir-browser-entry-"] > span:last-child:not(:first-child)', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-note", selector: '[data-testid="dir-browser"] div.overflow-y-auto > div' }, { name: "folder-browser-use", selector: '[data-testid="dir-browser-use"]' }, { name: "folder-browser-path-input", selector: '[data-testid="project-path-input"]' }], instructions: [{ name: "instructions-scrim", selector: "body > div.fixed.inset-0" }, { name: "instructions-panel", selector: '[data-testid="instructions-dialog"]' }, { name: "instructions-title", selector: '[data-testid="instructions-dialog"] > h2' }, { name: "instructions-intro", selector: '[data-testid="instructions-dialog"] > p' }, { name: "instructions-label", selector: '[data-testid="instructions-dialog"] > label > span:first-child' }, { name: "instructions-count", selector: '[data-testid="instructions-count"]' }, { name: "instructions-text", selector: '[data-testid="instructions-text"]' }, { name: "instructions-folders", selector: '[data-testid="instructions-folders"]' }, { name: "instructions-error", selector: '[data-testid="instructions-error"]' }, { name: "instructions-cancel", selector: '[data-testid="instructions-dialog"] > div.flex.justify-end > button:first-child' }, { name: "instructions-save", selector: '[data-testid="instructions-save"]' }], memory: [{ name: "memory-scrim", selector: "body > div.fixed.inset-0", key: { self: !0, attr: "data-testid" } }, { name: "memory-panel", selector: '[data-testid="memory-dialog"]' }, { name: "memory-title", selector: '[data-testid="memory-dialog"] > h2' }, { name: "memory-intro", selector: '[data-testid="memory-dialog"] > p' }, { name: "memory-caps", selector: '[data-testid="memory-caps"]' }, { name: "memory-new", selector: '[data-testid="memory-new"]' }, { name: "memory-enabled", selector: '[data-testid="memory-enabled"]' }, { name: "memory-enabled-label", selector: '[data-testid="memory-dialog"] > label.flex > span' }, { name: "memory-note", selector: '[data-testid="memory-dialog"] > span.text-subtext-0' }, { name: "memory-row", selector: '[data-testid^="memory-row-"]', key: { self: !0, attr: "data-testid", strip: "memory-row-" } }, { name: "memory-open", selector: '[data-testid^="memory-open-"]', key: { self: !0, attr: "data-testid", strip: "memory-open-" } }, { name: "memory-file-title", selector: '[data-testid^="memory-row-"] button > span:first-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-summary", selector: '[data-testid^="memory-row-"] button > span.truncate', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-meta", selector: '[data-testid^="memory-row-"] button > span:last-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-delete", selector: '[data-testid^="memory-delete-"]', key: { self: !0, attr: "data-testid", strip: "memory-delete-" } }, { name: "memory-error", selector: '[data-testid="memory-error"]' }, { name: "memory-close", selector: '[data-testid="memory-dialog"] > div.flex.justify-end > button' }, { name: "memory-file-name", selector: '[data-testid="memory-file-name"]' }, { name: "memory-name", selector: '[data-testid="memory-name"]' }, { name: "memory-count", selector: '[data-testid="memory-count"]' }, { name: "memory-text", selector: '[data-testid="memory-text"]' }, { name: "memory-conflict", selector: '[data-testid="memory-conflict"]' }, { name: "memory-reload", selector: '[data-testid="memory-reload"]' }, { name: "memory-back", selector: '[data-testid="memory-back"]' }, { name: "memory-save", selector: '[data-testid="memory-save"]' }, { name: "memory-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "memory-confirm-message", selector: ".confirm-dialog__message" }], storage: [{ name: "storage-scrim", selector: "body > div.fixed.inset-0", key: { self: !0, attr: "data-testid" } }, { name: "storage-panel", selector: '[data-testid="storage-dialog"]' }, { name: "storage-title", selector: '[data-testid="storage-dialog"] > h2' }, { name: "storage-intro", selector: '[data-testid="storage-dialog"] > p' }, { name: "storage-summary", selector: '[data-testid="storage-summary"] > span' }, { name: "storage-scan", selector: '[data-testid="storage-scan"]' }, { name: "storage-cancel", selector: '[data-testid="storage-cancel"]' }, { name: "storage-list", selector: '[data-testid="storage-list"]' }, { name: "storage-group", selector: '[data-testid^="storage-group-toggle-"]', key: { self: !0, attr: "data-testid", strip: "storage-group-toggle-" } }, { name: "storage-group-tick", selector: '[data-testid^="storage-group-tick-"]', key: { self: !0, attr: "data-testid", strip: "storage-group-tick-" } }, { name: "storage-row", selector: '[data-testid^="storage-row-"]', key: { self: !0, attr: "data-testid", strip: "storage-row-" } }, { name: "storage-tick", selector: '[data-testid^="storage-tick-"]', key: { self: !0, attr: "data-testid", strip: "storage-tick-" } }, { name: "storage-row-label", selector: '[data-testid^="storage-row-"] > span > span:first-child > span:first-child', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-row-size", selector: '[data-testid^="storage-row-"] > span > span:first-child > span:last-child', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-row-path", selector: '[data-testid^="storage-row-"] > span > span:nth-child(2) > span:first-child', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-lock", selector: '[data-testid^="storage-lock-"]', key: { self: !0, attr: "data-testid", strip: "storage-lock-" } }, { name: "storage-warning", selector: '[data-testid^="storage-warning-"]', key: { self: !0, attr: "data-testid", strip: "storage-warning-" } }, { name: "storage-row-error", selector: '[data-testid^="storage-row-"] [role="alert"]', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-freed", selector: '[data-testid="storage-freed"]' }, { name: "storage-not-scanned", selector: '[data-testid="storage-not-scanned"]' }, { name: "storage-permissions", selector: '[data-testid="storage-permissions"]' }, { name: "storage-close", selector: '[data-testid="storage-dialog"] > div.flex.justify-end > button:first-child' }, { name: "storage-delete", selector: '[data-testid="storage-delete"]' }, { name: "storage-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "storage-confirm-message", selector: ".confirm-dialog__message" }, { name: "storage-confirm-paths", selector: '[data-testid="storage-confirm-paths"]' }, { name: "storage-confirm-warning", selector: '[data-testid^="storage-confirm-warning-"]', key: { self: !0, attr: "data-testid", strip: "storage-confirm-warning-" } }], worktree: [{ name: "worktree-plus", selector: '[data-testid^="worktree-menu-"]' }, { name: "worktree-popover", selector: '[role="dialog"][aria-label="Git worktrees"]' }, { name: "worktree-heading", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:first-child' }, { name: "worktree-project", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:last-child' }, { name: "worktree-list", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto' }, { name: "worktree-note", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto > div:not(.worktree-menu__entry)' }, { name: "worktree-entry", selector: '[data-testid^="worktree-entry-"]', key: { self: !0, attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-branch", selector: ".worktree-menu__entry-branch", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-badge", selector: '[data-testid^="worktree-entry-"] .worktree-menu__entry-branch > span', key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-path", selector: ".worktree-menu__entry-path", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-open", selector: '[data-testid^="worktree-open-"]', key: { self: !0, attr: "data-testid", strip: "worktree-open-" } }, { name: "worktree-remove", selector: '[data-testid^="worktree-remove-"]', key: { self: !0, attr: "data-testid", strip: "worktree-remove-" } }, { name: "worktree-error", selector: '[data-testid="worktree-error"]' }, { name: "worktree-new", selector: '[data-testid="worktree-new"]' }, { name: "worktree-name-input", selector: '[data-testid="worktree-name-input"]' }, { name: "worktree-start-input", selector: '[data-testid="worktree-start-input"]' }, { name: "worktree-branch-input", selector: '[data-testid="worktree-branch-input"]' }, { name: "worktree-parent-select", selector: '[data-testid="worktree-parent-select"]' }, { name: "worktree-new-branch", selector: '[data-testid="worktree-new-branch"]' }, { name: "worktree-path-input", selector: '[data-testid="worktree-path-input"]' }, { name: "worktree-agent-select", selector: '[data-testid="worktree-agent-select"]' }, { name: "worktree-create-cancel", selector: '[data-testid="worktree-create-cancel"]' }, { name: "worktree-create-submit", selector: '[data-testid="worktree-create-submit"]' }, { name: "worktree-setup-edit", selector: '[data-testid="worktree-setup-edit"]' }, { name: "worktree-run-setup", selector: '[data-testid="worktree-run-setup"]' }, { name: "worktree-setup-command", selector: '[data-testid="worktree-setup-command"]' }, { name: "worktree-setup-folder", selector: '[data-testid="worktree-setup-folder"]' }, { name: "worktree-setup-input", selector: '[data-testid="worktree-setup-input"]' }, { name: "worktree-setup-agents", selector: '[data-testid="worktree-setup-agents"]' }, { name: "worktree-setup-cancel", selector: '[data-testid="worktree-setup-cancel"]' }, { name: "worktree-setup-save", selector: '[data-testid="worktree-setup-save"]' }, { name: "worktree-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "worktree-confirm-message", selector: ".confirm-dialog__message" }, { name: "worktree-confirm-accept", selector: '[data-testid="confirm-accept"]' }, { name: "worktree-confirm-cancel", selector: '[data-testid="confirm-cancel"]' }], "terminal-search": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "term-search", selector: '[data-testid="term-search"]' }, { name: "term-search-input", selector: '[data-testid="term-search-input"]' }, { name: "term-search-button", selector: '[data-testid="term-search"] > button', key: { self: !0, attr: "title" } }], "agent-control": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "agent-control-chip", selector: '[data-testid="agent-control-chip"]' }, { name: "agent-control-label", selector: '[data-testid="agent-control-chip"] > span' }, { name: "agent-control-button", selector: '[data-testid="agent-control-chip"] > button' }, { name: "agent-control-error", selector: ".terminal__cli-error" }, { name: "agent-control-ended", selector: ".terminal__exited", key: { self: !0, attr: "data-testid" } }, { name: "agent-control-ended-text", selector: ".terminal__exited-text" }, { name: "agent-control-ended-button", selector: ".terminal__exited-actions > button", key: { self: !0, attr: "data-testid" } }], "phone-size": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "phone-size-notice", selector: '[data-testid="phone-size-notice"]' }, { name: "phone-size-chip", selector: '[data-testid="phone-size-chip"]' }, { name: "phone-size-heading", selector: '[data-testid="phone-size-notice"] span.font-semibold' }, { name: "phone-size-text", selector: '[data-testid="phone-size-notice"] span:not(.font-semibold)' }, { name: "phone-size-fold", selector: '[aria-label="Keep phone size and hide this"]' }, { name: "phone-size-button", selector: '[data-testid="phone-size-notice"] div.flex.flex-wrap > button, [data-testid="phone-size-chip"] > button' }], window: [{ name: "sidebar-card", selector: '[data-testid="sidebar-card"]' }, { name: "main-card", selector: '[data-testid="main-card"]' }, { name: "tools-card", selector: '[data-testid="tools-card"]' }, { name: "sidebar-toggle", selector: '[data-testid="sidebar-collapse-toggle"]' }, { name: "drawer-toggle", selector: '[data-testid="workspace-tools-toggle"]' }, { name: "resize-sidebar", selector: '[data-testid="resize-sidebar"]' }, { name: "resize-tools", selector: '[data-testid="resize-tools"]' }, { name: "tools-tab", selector: 'nav[aria-label="Files, Git and Browser"] > button' }, { name: "status-bar", selector: "footer.status-bar" }], settings: [{ name: "settings-modal", selector: '[data-testid="settings-modal"]' }, { name: "settings-nav-card", selector: '[data-testid="settings-modal"] > nav' }, { name: "settings-close", selector: '[data-testid="settings-close"]' }, { name: "settings-nav", selector: 'nav [data-testid^="settings-nav-"]', key: { self: !0, attr: "data-testid", strip: "settings-nav-" } }, { name: "settings-main-card", selector: '[data-testid="settings-modal"] > main' }, { name: "settings-search", selector: '[data-testid="settings-search"]' }, { name: "settings-title", selector: '[data-testid="settings-modal"] > main h1' }, { name: "settings-body", selector: '[data-testid="settings-modal"] .settings-modal__body' }, { name: "settings-group-title", selector: '[data-testid="settings-modal"] > main h3' }, { name: "settings-group-card", selector: '[data-testid="settings-modal"] > main section > div.rounded-ui' }, { name: "settings-row", selector: '[data-testid="settings-modal"] [data-setting-row]' }, { name: "settings-row-title", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:first-child' }, { name: "settings-row-description", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:nth-child(2)' }, { name: "settings-result-title", selector: '[data-testid^="settings-result-"] > h2' }], files: [{ name: "files-explorer", selector: '[data-testid="workspace-files-view"]' }, { name: "files-tree", selector: '[data-testid="workspace-file-tree-scroll"]' }, { name: "files-refresh", selector: '[aria-label="Refresh file tree"]' }, { name: "files-entry", selector: '[data-testid^="workspace-file-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-icon", selector: '[data-testid^="workspace-file-entry-"] > svg[data-file-icon]', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-name", selector: '[data-testid^="workspace-file-entry-"] > span.flex-1', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-pane", selector: '[data-testid="workspace-file-pane"]' }, { name: "files-file-title", selector: ".workspace-files__file-title > span:first-child" }, { name: "files-dirty", selector: '.workspace-files__file-title > span[title="Unsaved changes"]' }, { name: "files-ask-agent", selector: '[data-testid="workspace-file-ask-agent"]' }, { name: "files-ask-agent-label", selector: '[data-testid="workspace-file-ask-agent"]', textRange: !0 }, { name: "files-save", selector: ".workspace-files__save" }, { name: "files-markdown-view", selector: '[aria-label="Markdown view"]' }, { name: "files-markdown-preview-button", selector: '[aria-label="Markdown view"] > button:last-child' }, { name: "files-markdown-preview", selector: '[data-testid="workspace-markdown-preview"]' }, { name: "files-conflict", selector: '[data-testid="workspace-file-conflict"]' }, { name: "files-conflict-title", selector: '[data-testid="workspace-file-conflict"] > strong' }, { name: "files-conflict-action", selector: '[data-testid="workspace-file-conflict"] button' }, { name: "files-editor", selector: '[data-testid="workspace-file-editor-area"]' }, { name: "editor-text", selector: '[data-testid="workspace-file-editor-area"] .cm-scroller' }, { name: "files-asset", selector: '[data-testid="workspace-file-asset"]' }, { name: "files-asset-header", selector: '[data-testid="workspace-file-asset"] > header' }, { name: "files-asset-title", selector: '[data-testid="workspace-file-asset"] > header > strong' }, { name: "files-image-viewer", selector: '[data-testid="workspace-image-viewer"]' }, { name: "files-image-toolbar", selector: '[data-testid="workspace-image-viewer"] > [role="toolbar"]' }, { name: "files-image-status", selector: '[data-testid="workspace-image-info"]' }], review: [{ name: "review-root", selector: '[data-testid="workspace-git-review"]' }, { name: "git-refresh", selector: '[data-testid="git-refresh"]' }, { name: "git-header", selector: '[data-testid="git-header"]' }, { name: "git-status-pill", selector: '[data-testid="git-status-pill"]' }, { name: "git-open-tab", selector: '[data-testid="git-open-tab"]' }, { name: "git-toolbar", selector: '[data-testid="git-toolbar"]' }, { name: "git-diff-target", selector: '[data-testid="git-diff-target"]' }, { name: "git-turn-session", selector: '[data-testid="git-turn-session"]' }, { name: "git-status", selector: '[data-testid="git-status"]' }, { name: "git-change", selector: '[data-testid^="git-change-"]', key: { self: !0, attr: "data-testid", strip: "git-change-" } }, { name: "git-dir", selector: '[data-testid^="git-dir-"]', key: { self: !0, attr: "data-testid", strip: "git-dir-" } }, { name: "git-rail-toggle", selector: '[data-testid="git-rail-toggle"]' }, { name: "git-changes", selector: '[role="tree"][aria-label="Changed paths"]' }, { name: "git-diff", selector: '[data-testid="git-diff"]' }, { name: "git-diff-empty", selector: '[data-testid="git-diff-empty"]' }, { name: "git-file-header", selector: '[data-testid="git-diff"] article > header' }, { name: "git-hunk-header", selector: '[data-testid="git-diff"] section > div:first-child' }, { name: "git-diff-line", selector: '[data-testid="git-diff-line"]' }, { name: "git-line-comments", selector: '[data-testid="git-line-comments"]' }, { name: "git-comment-composer", selector: '[data-testid="git-comment-composer"]' }], chat: [{ name: "chat-root", selector: '[data-testid="native-cli-chat"]' }, { name: "chat-list", selector: ".chat__list" }, { name: "chat-empty", selector: ".chat__list > div > p" }, { name: "chat-user", selector: ".message--user" }, { name: "chat-assistant", selector: ".message--assistant" }, { name: "chat-markdown", selector: '[data-testid="chat-markdown"]' }, { name: "chat-ui", selector: '[data-testid="native-cli-perch-ui"]' }, { name: "chat-ui-callout", selector: '[data-ui="callout"]' }, { name: "chat-ui-stat", selector: '[data-ui="stats"] > div:not([data-ui-rest])' }, { name: "chat-ui-table", selector: '[data-ui="table"]' }, { name: "chat-ui-cell", selector: '[data-ui="table"] [role="cell"]' }, { name: "chat-ui-step", selector: '[data-ui="steps"] > li[data-state]' }, { name: "chat-ui-bar", selector: '[data-ui="bars"] > div:not([data-ui-rest])' }, { name: "chat-ui-bar-fill", selector: '[data-ui="bars"] > div:not([data-ui-rest]) > span:nth-child(2) > span' }, { name: "chat-run", selector: '[data-testid="native-cli-run"]' }, { name: "chat-run-summary", selector: '[data-testid="native-cli-run"] > summary' }, { name: "chat-run-label", selector: '[data-testid="native-cli-run"] > summary', textRange: !0 }, { name: "chat-run-step", selector: '[data-testid="native-cli-run"] [data-native-step]' }, { name: "chat-diff-card", selector: '[data-testid="native-cli-diff-card"]' }, { name: "chat-diff-toggle", selector: '[data-testid="native-cli-diff-card"] button[aria-expanded]' }, { name: "chat-diff-rows", selector: '[data-testid="native-cli-diff-rows"]' }, { name: "chat-diff-row", selector: '[data-testid="native-cli-diff-rows"] > div' }, { name: "chat-turn-rollup", selector: '[data-testid="native-cli-turn-rollup"]' }, { name: "chat-changed-files", selector: '[data-testid="native-cli-changed-files"]' }, { name: "chat-changed-file", selector: '[data-testid="native-cli-changed-files"] summary' }, { name: "chat-now", selector: '[data-testid="native-cli-now"]' }, { name: "chat-working", selector: '[data-testid="native-cli-working"]' }, { name: "chat-request", selector: '[data-testid="native-cli-request"]' }, { name: "chat-request-detail", selector: '[data-testid="native-cli-request-detail"]' }, { name: "chat-request-option", selector: '[data-testid^="native-cli-request-option-"]', key: { self: !0, attr: "data-testid", strip: "native-cli-request-option-" } }, { name: "chat-outbox", selector: "[data-native-outbox]" }, { name: "chat-sender-card", selector: '[data-testid="native-cli-sender-card"]' }, { name: "chat-sender-title", selector: '[data-testid="native-cli-sender-title"]' }, { name: "chat-sender-preview", selector: '[data-testid="native-cli-sender-preview"]' }, { name: "chat-sender-body", selector: '[data-testid="native-cli-sender-body"]' }, { name: "chat-rail", selector: '[data-testid="native-cli-rail"]' }, { name: "chat-rail-tick", selector: '[data-testid="native-cli-rail"] > button' }, { name: "chat-find", selector: '[data-testid="native-cli-find"]' }, { name: "chat-find-field", selector: '[aria-label="Find in chat"]' }, { name: "chat-find-count", selector: '[data-testid="native-cli-find-count"]' }, { name: "chat-chips", selector: '[data-testid="native-cli-chips"]' }, { name: "chat-tasks", selector: '[data-testid="native-cli-tasks"]' }, { name: "chat-tasks-chip", selector: '[data-testid="native-cli-tasks-chip"]' }, { name: "chat-decisions-chip", selector: '[data-testid="native-cli-decisions-chip"]' }, { name: "chat-control-bar", selector: '[data-testid="native-cli-control-bar"]' }, { name: "chat-composer-box", selector: ".chat__input" }, { name: "chat-composer", selector: '[data-testid="native-cli-composer"]' }, { name: "chat-add", selector: '[data-testid="native-cli-add"]' }, { name: "chat-add-menu", selector: '[role="menu"][aria-label="Add to message"]' }, { name: "chat-add-item", selector: '[role="menu"][aria-label="Add to message"] > button', key: { self: !0, attr: "data-testid", strip: "native-cli-add-" } }, { name: "chat-folder", selector: '[data-testid="native-cli-folder"]' }, { name: "chat-mode", selector: '[data-testid="native-cli-permission-mode"]' }, { name: "chat-model", selector: ".native-cli-chat__model" }, { name: "chat-context", selector: '[data-testid="native-cli-context"]' }, { name: "chat-send", selector: '.chat__input button[type="submit"]' }, { name: "chat-menu", selector: '[data-testid="native-cli-menu"]' }, { name: "chat-menu-option", selector: '[data-testid="native-cli-menu"] > [role="option"]' }] };
export {
  Mk as NAMED_ELEMENTS,
  Fb as React,
  Rv as SCHEMA,
  Tk as SCROLL_AREAS,
  zk as STYLE_KEYS,
  Ck as describeToGpui,
  kk as jsxRuntime,
  Sk as mount,
  Ek as reactDom,
  Nk as sdk
};
