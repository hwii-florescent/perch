function Kc(n, a) {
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
const Sb = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active", "disabled", "enabled", "checked"]), Eb = /* @__PURE__ */ new Set(["not", "is", "where", "has", "nth-child"]), Nb = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "root", ...Sb]);
function mc(n) {
  return n.replace(/\\(?:([0-9a-fA-F]{1,6})\s?|([\s\S]))/g, (a, r, i) => r ? String.fromCodePoint(parseInt(r, 16)) : i);
}
function ar(n, a) {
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
  return [mc(n.slice(a, r)), r];
}
function zb(n, a) {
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
function Vc(n) {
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
function Tb(n, a) {
  const r = { tag: null, id: null, classes: [], attrs: [], pseudos: [], pseudoElement: null };
  let i = !1;
  for (; a < n.length; ) {
    const s = n[a];
    if (s === "*") {
      r.tag = "*", a++, i = !0;
      continue;
    }
    if (s === ".") {
      const [c, d] = ar(n, a + 1);
      r.classes.push(c), a = d, i = !0;
      continue;
    }
    if (s === "#") {
      const [c, d] = ar(n, a + 1);
      r.id = c, a = d, i = !0;
      continue;
    }
    if (s === "[") {
      const c = n.indexOf("]", a);
      if (c < 0) throw new he(`unclosed [ in ${JSON.stringify(n)}`);
      const d = n.slice(a + 1, c).trim(), u = /^([^\s~^$*|=]+)\s*(?:([~^$*|]?=)\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^\s"'\]]+)))?\s*(i)?$/.exec(d);
      if (!u) throw new he(`cannot read the attribute selector [${d}]`);
      const p = u[3] ?? u[4] ?? u[5];
      r.attrs.push({ name: mc(u[1]).toLowerCase(), op: u[2] ?? null, value: p === void 0 ? null : mc(p) }), a = c + 1, i = !0;
      continue;
    }
    if (s === ":") {
      if (n[a + 1] === ":") {
        const [p, v] = ar(n, a + 2), b = p.toLowerCase();
        if (b !== "before" && b !== "after") throw new he(`::${b} is not supported`);
        if (r.pseudoElement = b, a = v, i = !0, a < n.length && !/[\s>]/.test(n[a])) throw new he(`nothing may follow ::${b} in ${JSON.stringify(n)}`);
        break;
      }
      const [c, d] = ar(n, a + 1);
      a = d;
      const u = c.toLowerCase();
      if ((u === "before" || u === "after") && n[a] !== "(") {
        if (r.pseudoElement = u, i = !0, a < n.length && !/[\s>]/.test(n[a])) throw new he(`nothing may follow :${u} in ${JSON.stringify(n)}`);
        break;
      }
      if (n[a] === "(") {
        if (!Eb.has(u)) throw new he(`:${u}() is not supported`);
        const p = zb(n, a + 1), v = n.slice(a + 1, p).trim();
        if (a = p + 1, u === "nth-child") {
          if (!/^\d+$/.test(v)) throw new he(`:nth-child(${v}) is not supported (only a number)`);
          r.pseudos.push({ name: u, n: Number(v) });
        } else {
          const b = Vc(v).map(Qc);
          if (u === "has" && b.some((g) => g.length !== 1)) throw new he(`:has(${v}) is not supported (only a compound selector)`);
          r.pseudos.push({ name: u, list: b });
        }
      } else {
        if (!Nb.has(u)) throw new he(`:${u} is not supported`);
        r.pseudos.push({ name: u });
      }
      i = !0;
      continue;
    }
    if (/[A-Za-z_\-\\]/.test(s) && !i) {
      const [c, d] = ar(n, a);
      r.tag = c.toLowerCase(), a = d, i = !0;
      continue;
    }
    break;
  }
  if (!i) throw new he(`empty compound selector at ${a} in ${JSON.stringify(n)}`);
  return [r, a];
}
function Qc(n) {
  const a = [];
  let r = 0, i = null;
  for (n = n.trim(); r < n.length; ) {
    const [s, c] = Tb(n, r);
    if (a.at(-1)?.compound.pseudoElement) throw new he(`::${a.at(-1).compound.pseudoElement} must end ${JSON.stringify(n)}`);
    a.push({ compound: s, combinator: i }), r = c;
    let d = !1;
    for (; n[r] === " " || n[r] === `
` || n[r] === "	"; )
      r++, d = !0;
    if (r >= n.length) break;
    const u = n[r];
    if (u === ">")
      for (i = ">", r++; n[r] === " "; ) r++;
    else {
      if (u === "+" || u === "~") throw new he(`the ${u} combinator is not supported`);
      if (d) i = " ";
      else throw new he(`unexpected ${JSON.stringify(u)} in ${JSON.stringify(n)}`);
    }
  }
  if (!a.length) throw new he("empty selector");
  return a;
}
const Vf = /* @__PURE__ */ new Map();
function os(n) {
  let a = Vf.get(n);
  return a || (a = Vc(n).map(Qc), Vf.set(n, a)), a;
}
function bp(n) {
  const a = [0, 0, 0], r = (i) => {
    a[0] += i[0], a[1] += i[1], a[2] += i[2];
  };
  for (const { compound: i } of n) {
    i.id && a[0]++, a[1] += i.classes.length + i.attrs.length, i.tag && i.tag !== "*" && a[2]++, i.pseudoElement && a[2]++;
    for (const s of i.pseudos)
      if (s.name !== "where")
        if (s.list) {
          const c = s.list.map(bp).sort((d, u) => u[0] - d[0] || u[1] - d[1] || u[2] - d[2])[0];
          r(c);
        } else a[1]++;
  }
  return a;
}
function Cb(n, { name: a, op: r, value: i }) {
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
function zi(n) {
  return n.parentElement ? n.parentElement.children : [n];
}
function vp(n, a) {
  for (const r of n.children) if (a(r) || vp(r, a)) return !0;
  return !1;
}
function yp(n, a, r, i) {
  if ((a.pseudoElement ?? null) !== (i ? r.pseudo ?? null : null) || a.tag && a.tag !== "*" && n.tagName !== a.tag || a.id && n.getAttribute("id") !== a.id) return !1;
  if (a.classes.length) {
    const s = n.classSet ?? new Set(n.classList ?? []);
    for (const c of a.classes) if (!s.has(c)) return !1;
  }
  for (const s of a.attrs) if (!Cb(n, s)) return !1;
  for (const s of a.pseudos)
    switch (s.name) {
      case "first-child":
        if (zi(n)[0] !== n) return !1;
        break;
      case "only-child":
        if (zi(n).length !== 1) return !1;
        break;
      case "last-child": {
        const c = zi(n);
        if (c[c.length - 1] !== n) return !1;
        break;
      }
      case "nth-child":
        if (zi(n).indexOf(n) !== s.n - 1) return !1;
        break;
      case "root":
        if (!n.isDocumentRoot) return !1;
        break;
      case "not":
        if (s.list.some((c) => vl(n, c, r, i))) return !1;
        break;
      case "has":
        if (n.watchesDescendants = !0, !s.list.some(([{ compound: c }]) => vp(n, (d) => yp(d, c, r, !1)))) return !1;
        break;
      case "is":
      case "where":
        if (!s.list.some((c) => vl(n, c, r, i))) return !1;
        break;
      default:
        if (!r.state || !r.state(n, s.name, i)) return !1;
    }
  return !0;
}
function vl(n, a, r, i = !0) {
  const s = (c, d, u) => {
    const { compound: p, combinator: v } = a[d];
    if (!yp(c, p, r, u)) return !1;
    if (d === 0) return !0;
    if (v === ">") return !!c.parentElement && s(c.parentElement, d - 1, !1);
    for (let b = c.parentElement; b; b = b.parentElement) if (s(b, d - 1, !1)) return !0;
    return !1;
  };
  return s(n, a.length - 1, i);
}
function Mb(n, a, r = {}) {
  return (typeof a == "string" ? os(a) : a).some((s) => vl(n, s, r));
}
function pc(n, a, r = {}) {
  return vl(n, a, r);
}
function vr(n, a, r = {}) {
  const i = os(a), s = [], c = (d) => {
    for (const u of d.children)
      i.some((p) => vl(u, p, r)) && s.push(u), c(u);
  };
  return c(n), s;
}
function xp(n, a, r = {}) {
  const i = os(a);
  for (let s = n; s; s = s.parentElement) if (i.some((c) => vl(s, c, r))) return s;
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
class hc {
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
class Xc {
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
let jb = 0;
const Li = () => ++jb;
class cs {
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
class se extends Xc {
  constructor(a, r = {}, i = null) {
    super(), this.nodeType = 1, this.id = `n${Ab++}`, this.tagName = a.toLowerCase(), this.props = r, this.childNodes = [], this.parentNode = null, this.ownerDocument = i, this.hidden = !1, this.state = { hover: !1, focus: !1, active: !1 }, this.bounds = null, this.version = 0, this.attrStamp = 0, this.stamp = 0;
  }
  /** Its props, attributes or state changed. */
  touch() {
    this.version++, this.attrStamp = Li(), this.mark();
  }
  /** Its interaction `states` changed (`focus`, `hover`, ...): it is styled again, and what lies below it only when a
   * rule may read those states on it (`readsStateAbove`, given by the renderer). A focus moving into a long list
   * then restyles the few elements on its way, not every row that reads an ancestor's class. */
  touchState(a) {
    this.version++, (!bc || bc(this, a)) && (this.attrStamp = Li()), this.mark();
  }
  /** Its subtree changed: it and its ancestors are described again (their styles are kept unless they changed). */
  mark() {
    const a = Li();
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
    return Mb(this, a);
  }
  closest(a) {
    return xp(this, a);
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
    return a ? new hc(a.x, a.y, a.width, a.height) : new hc();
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
    const a = this, r = (d) => String(d).startsWith("--") ? String(d) : String(d).replace(/-([a-z])/g, (u, p) => p.toUpperCase()), i = (d) => {
      const u = a.props.style?.[d];
      return u == null || typeof u == "boolean" ? "" : typeof u == "number" && u !== 0 ? `${u}px` : String(u);
    }, s = (d) => a.inline && d in a.inline ? a.inline[d] : i(d), c = (d, u) => {
      const p = u == null ? "" : String(u);
      s(d) !== p && (a.inline ??= {}, p === i(d) ? delete a.inline[d] : a.inline[d] = p, a.touch(), a.ownerDocument?.restyled());
    };
    return this.styleView = new Proxy({}, {
      get: (d, u) => {
        if (typeof u == "string")
          return u === "setProperty" ? (p, v) => c(r(p), v) : u === "removeProperty" ? (p) => {
            const v = s(r(p));
            return c(r(p), ""), v;
          } : u === "getPropertyValue" ? (p) => s(r(p)) : s(u);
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
    return Qf(this);
  }
  /** `outerHTML` without the attributes named in `omit` (by their DOM names), as the web's drag strips its copy. */
  copyMarkup(a = []) {
    return Qf(this, a);
  }
}
const wp = Symbol("perch.stale-layout"), _p = 3;
let Gi = !1;
function kp(n) {
  return () => {
    let a, r = !1;
    const i = (s) => {
      const c = Gi;
      Gi = s < _p;
      try {
        a = n();
      } catch (d) {
        const u = d?.[wp];
        if (!u) throw d;
        u.retries.push(() => {
          r || i(s + 1);
        });
      } finally {
        Gi = c;
      }
    };
    return i(0), () => {
      r = !0, typeof a == "function" && a();
    };
  };
}
const gc = "perch-dom:", Ob = /* @__PURE__ */ new Set(["children", "key", "ref", "dangerouslySetInnerHTML"]), Rb = { class: "className", for: "htmlFor", tabindex: "tabIndex" };
function Qf(n, a = []) {
  const r = new Set(a.map((s) => Rb[s] ?? s)), i = (s) => {
    if (!(s instanceof se)) return { x: s.data, ...s.hidden ? { h: 1 } : {} };
    const c = {};
    for (const [d, u] of Object.entries(s.props))
      Ob.has(d) || r.has(d) || u == null || typeof u == "function" || typeof u == "symbol" || (c[d] = u);
    return { t: s.tagName, p: c, c: s.childNodes.map(i), ...s.hidden ? { h: 1 } : {} };
  };
  return gc + JSON.stringify(i(n));
}
function Db(n, a) {
  if (typeof n != "string" || !n.startsWith(gc)) return null;
  let r;
  try {
    r = JSON.parse(n.slice(gc.length));
  } catch {
    return null;
  }
  const i = (c) => !!c && typeof c == "object" && !Array.isArray(c), s = (c) => {
    if (!i(c)) throw new Error("not a node");
    let d;
    if (typeof c.x == "string") d = new cs(c.x);
    else {
      if (typeof c.t != "string" || !/^[a-z][a-z0-9-]*$/i.test(c.t) || !i(c.p) || !Array.isArray(c.c)) throw new Error("not an element");
      d = new se(c.t, c.p, a);
      for (const u of c.c) d.appendChild(s(u));
    }
    return d.hidden = c.h === 1, d;
  };
  try {
    return [s(r)];
  } catch {
    return null;
  }
}
class Bb {
  observe() {
  }
  unobserve() {
  }
  disconnect() {
  }
}
class Hb {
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
let bc = null;
function Ub(n) {
  bc = n;
}
function Xf(n) {
  n.touchState(["focus", "focus-visible", "focus-within"]);
  for (let a = n.parentElement; a; a = a.parentElement) a.touchState(["focus-within"]);
}
class qb extends Xc {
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
    if (Gi && (!i || this.stale?.())) throw { [wp]: this };
    return i ?? null;
  }
  /** An element's `style` was written: the tree is described again once the writing script is done. */
  restyled() {
    this.restyling || (this.restyling = !0, queueMicrotask(() => {
      this.restyling = !1, this.afterCommit?.();
    }));
  }
  focus(a) {
    (this.activeElement !== a || !a.state.focus) && (this.activeElement && this.activeElement !== a && this.blur(this.activeElement), this.activeElement = a, a.state.focus = !0, a.state.pointerFocus = !1, Xf(a), this.restyled()), this.perch?.focused?.(a);
  }
  blur(a) {
    a.state.focus = !1, Xf(a), this.restyled(), this.activeElement === a && (this.activeElement = this.body);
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
class Lb extends Xc {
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
function Sp(n) {
  return {
    setTimeout: (a, r = 0, ...i) => n.setTimeout(() => a(...i), Math.max(0, Number(r) || 0)),
    clearTimeout: (a) => {
      a != null && n.clearTimeout(a);
    }
  };
}
let Gb = class {
  constructor(a) {
    this.type = String(a);
  }
};
const Zf = Symbol.for("perch.react.globals");
function Fe(n, a, r) {
  Object.defineProperty(n, a, { value: r, configurable: !0, writable: !0, enumerable: !1 });
}
function Yb(n, a = globalThis) {
  const r = new qb(n), i = new Lb(n, r);
  r.defaultView = i;
  const s = n.storage ?? new Hb();
  if (typeof a.setTimeout != "function") {
    if (typeof n.setTimeout != "function") throw new Error("the engine has no setTimeout and the perch host gives none (perch.setTimeout)");
    const u = Sp(n);
    Fe(a, "setTimeout", u.setTimeout), Fe(a, "clearTimeout", u.clearTimeout);
  }
  typeof a.queueMicrotask != "function" && Fe(a, "queueMicrotask", (u) => {
    Promise.resolve().then(u);
  }), Fe(a, "requestAnimationFrame", (u) => a.setTimeout(() => u(Date.now()), 0)), Fe(a, "cancelAnimationFrame", (u) => a.clearTimeout(u));
  const c = { document: r, window: i, localStorage: s, HTMLElement: se, Element: se };
  for (const u of Object.keys(c))
    Object.defineProperty(a, u, { get: () => a[Zf]?.[u], configurable: !0, enumerable: !1 });
  a[Zf] = c, Fe(a, "DOMRect", hc), Fe(a, "getComputedStyle", Vb), typeof a.CSS?.escape != "function" && Fe(a, "CSS", { escape: Kb }), typeof a.Event != "function" && Fe(a, "Event", Gb), typeof a.ResizeObserver != "function" && Fe(a, "ResizeObserver", Bb);
  const d = a.navigator && typeof a.navigator == "object" ? a.navigator : {};
  if (!d.clipboard && n.clipboard)
    try {
      Fe(d, "clipboard", n.clipboard);
    } catch {
    }
  return a.navigator || Fe(a, "navigator", d), { document: r, window: i, globals: c };
}
function Kb(n) {
  const a = String(n);
  let r = "";
  for (let i = 0; i < a.length; i++) {
    const s = a.charCodeAt(i);
    s === 0 ? r += "�" : s >= 1 && s <= 31 || s === 127 || s >= 48 && s <= 57 && (i === 0 || i === 1 && a[0] === "-") ? r += `\\${s.toString(16)} ` : i === 0 && a === "-" ? r += "\\-" : s >= 128 || s === 45 || s === 95 || s >= 48 && s <= 57 || s >= 65 && s <= 90 || s >= 97 && s <= 122 ? r += a[i] : r += `\\${a[i]}`;
  }
  return r;
}
function Vb(n) {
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
function vc(n, a = !1) {
  if (!(a ? n?.tagName === "input" && Ep(n) : n?.tagName === "button" && !/^(button|reset)$/.test(String(n.props.type ?? "submit")) && !n.props.disabled)) return null;
  for (let i = n.parentElement; i; i = i.parentElement) if (i.tagName === "form") return i;
  return null;
}
const Ep = (n) => n?.tagName === "textarea" || n?.tagName === "input" && /^(text|search|url|email|tel|password|number|)$/.test(String(n.props.type ?? ""));
//! Evaluated before anything else in the runtime bundle: React's scheduler reads `setTimeout` and `queueMicrotask`
//! once, when it loads, so an engine without them (QuickJS) gets the host's (`perch.setTimeout`) first.
const Jf = globalThis.perch;
if (typeof globalThis.setTimeout != "function" && typeof Jf?.setTimeout == "function") {
  const n = Sp(Jf);
  globalThis.setTimeout = n.setTimeout, globalThis.clearTimeout = n.clearTimeout;
}
typeof globalThis.queueMicrotask != "function" && (globalThis.queueMicrotask = (n) => {
  Promise.resolve().then(n);
});
function Zc(n) {
  return n && n.__esModule && Object.prototype.hasOwnProperty.call(n, "default") ? n.default : n;
}
function Qb(n) {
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
var $o = { exports: {} }, yt = {};
/**
 * @license React
 * react.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var $f;
function Xb() {
  if ($f) return yt;
  $f = 1;
  var n = Symbol.for("react.transitional.element"), a = Symbol.for("react.portal"), r = Symbol.for("react.fragment"), i = Symbol.for("react.strict_mode"), s = Symbol.for("react.profiler"), c = Symbol.for("react.consumer"), d = Symbol.for("react.context"), u = Symbol.for("react.forward_ref"), p = Symbol.for("react.suspense"), v = Symbol.for("react.memo"), b = Symbol.for("react.lazy"), g = Symbol.for("react.activity"), y = Symbol.iterator;
  function k(A) {
    return A === null || typeof A != "object" ? null : (A = y && A[y] || A["@@iterator"], typeof A == "function" ? A : null);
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
  }, T = Object.assign, C = {};
  function U(A, I, tt) {
    this.props = A, this.context = I, this.refs = C, this.updater = tt || N;
  }
  U.prototype.isReactComponent = {}, U.prototype.setState = function(A, I) {
    if (typeof A != "object" && typeof A != "function" && A != null)
      throw Error(
        "takes an object of state variables to update or a function which returns an object of state variables."
      );
    this.updater.enqueueSetState(this, A, I, "setState");
  }, U.prototype.forceUpdate = function(A) {
    this.updater.enqueueForceUpdate(this, A, "forceUpdate");
  };
  function E() {
  }
  E.prototype = U.prototype;
  function X(A, I, tt) {
    this.props = A, this.context = I, this.refs = C, this.updater = tt || N;
  }
  var K = X.prototype = new E();
  K.constructor = X, T(K, U.prototype), K.isPureReactComponent = !0;
  var G = Array.isArray;
  function W() {
  }
  var w = { H: null, A: null, T: null, S: null }, h = Object.prototype.hasOwnProperty;
  function x(A, I, tt) {
    var lt = tt.ref;
    return {
      $$typeof: n,
      type: A,
      key: I,
      ref: lt !== void 0 ? lt : null,
      props: tt
    };
  }
  function z(A, I) {
    return x(A.type, I, A.props);
  }
  function S(A) {
    return typeof A == "object" && A !== null && A.$$typeof === n;
  }
  function M(A) {
    var I = { "=": "=0", ":": "=2" };
    return "$" + A.replace(/[=:]/g, function(tt) {
      return I[tt];
    });
  }
  var H = /\/+/g;
  function Z(A, I) {
    return typeof A == "object" && A !== null && A.key != null ? M("" + A.key) : I.toString(36);
  }
  function F(A) {
    switch (A.status) {
      case "fulfilled":
        return A.value;
      case "rejected":
        throw A.reason;
      default:
        switch (typeof A.status == "string" ? A.then(W, W) : (A.status = "pending", A.then(
          function(I) {
            A.status === "pending" && (A.status = "fulfilled", A.value = I);
          },
          function(I) {
            A.status === "pending" && (A.status = "rejected", A.reason = I);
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
  function R(A, I, tt, lt, rt) {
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
            case b:
              return St = A._init, R(
                St(A._payload),
                I,
                tt,
                lt,
                rt
              );
          }
      }
    if (St)
      return rt = rt(A), St = lt === "" ? "." + Z(A, 0) : lt, G(rt) ? (tt = "", St != null && (tt = St.replace(H, "$&/") + "/"), R(rt, I, tt, "", function(cn) {
        return cn;
      })) : rt != null && (S(rt) && (rt = z(
        rt,
        tt + (rt.key == null || A && A.key === rt.key ? "" : ("" + rt.key).replace(
          H,
          "$&/"
        ) + "/") + St
      )), I.push(rt)), 1;
    St = 0;
    var Wt = lt === "" ? "." : lt + ":";
    if (G(A))
      for (var bt = 0; bt < A.length; bt++)
        lt = A[bt], ft = Wt + Z(lt, bt), St += R(
          lt,
          I,
          tt,
          ft,
          rt
        );
    else if (bt = k(A), typeof bt == "function")
      for (A = bt.call(A), bt = 0; !(lt = A.next()).done; )
        lt = lt.value, ft = Wt + Z(lt, bt++), St += R(
          lt,
          I,
          tt,
          ft,
          rt
        );
    else if (ft === "object") {
      if (typeof A.then == "function")
        return R(
          F(A),
          I,
          tt,
          lt,
          rt
        );
      throw I = String(A), Error(
        "Objects are not valid as a React child (found: " + (I === "[object Object]" ? "object with keys {" + Object.keys(A).join(", ") + "}" : I) + "). If you meant to render a collection of children, use an array instead."
      );
    }
    return St;
  }
  function j(A, I, tt) {
    if (A == null) return A;
    var lt = [], rt = 0;
    return R(A, lt, "", "", function(ft) {
      return I.call(tt, ft, rt++);
    }), lt;
  }
  function V(A) {
    if (A._status === -1) {
      var I = A._result;
      I = I(), I.then(
        function(tt) {
          (A._status === 0 || A._status === -1) && (A._status = 1, A._result = tt);
        },
        function(tt) {
          (A._status === 0 || A._status === -1) && (A._status = 2, A._result = tt);
        }
      ), A._status === -1 && (A._status = 0, A._result = I);
    }
    if (A._status === 1) return A._result.default;
    throw A._result;
  }
  var q = typeof reportError == "function" ? reportError : function(A) {
    if (typeof window == "object" && typeof window.ErrorEvent == "function") {
      var I = new window.ErrorEvent("error", {
        bubbles: !0,
        cancelable: !0,
        message: typeof A == "object" && A !== null && typeof A.message == "string" ? String(A.message) : String(A),
        error: A
      });
      if (!window.dispatchEvent(I)) return;
    } else if (typeof process == "object" && typeof process.emit == "function") {
      process.emit("uncaughtException", A);
      return;
    }
    console.error(A);
  }, Y = {
    map: j,
    forEach: function(A, I, tt) {
      j(
        A,
        function() {
          I.apply(this, arguments);
        },
        tt
      );
    },
    count: function(A) {
      var I = 0;
      return j(A, function() {
        I++;
      }), I;
    },
    toArray: function(A) {
      return j(A, function(I) {
        return I;
      }) || [];
    },
    only: function(A) {
      if (!S(A))
        throw Error(
          "React.Children.only expected to receive a single React element child."
        );
      return A;
    }
  };
  return yt.Activity = g, yt.Children = Y, yt.Component = U, yt.Fragment = r, yt.Profiler = s, yt.PureComponent = X, yt.StrictMode = i, yt.Suspense = p, yt.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = w, yt.__COMPILER_RUNTIME = {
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
  }, yt.cloneElement = function(A, I, tt) {
    if (A == null)
      throw Error(
        "The argument must be a React element, but you passed " + A + "."
      );
    var lt = T({}, A.props), rt = A.key;
    if (I != null)
      for (ft in I.key !== void 0 && (rt = "" + I.key), I)
        !h.call(I, ft) || ft === "key" || ft === "__self" || ft === "__source" || ft === "ref" && I.ref === void 0 || (lt[ft] = I[ft]);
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
      $$typeof: d,
      _currentValue: A,
      _currentValue2: A,
      _threadCount: 0,
      Provider: null,
      Consumer: null
    }, A.Provider = A, A.Consumer = {
      $$typeof: c,
      _context: A
    }, A;
  }, yt.createElement = function(A, I, tt) {
    var lt, rt = {}, ft = null;
    if (I != null)
      for (lt in I.key !== void 0 && (ft = "" + I.key), I)
        h.call(I, lt) && lt !== "key" && lt !== "__self" && lt !== "__source" && (rt[lt] = I[lt]);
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
    return { $$typeof: u, render: A };
  }, yt.isValidElement = S, yt.lazy = function(A) {
    return {
      $$typeof: b,
      _payload: { _status: -1, _result: A },
      _init: V
    };
  }, yt.memo = function(A, I) {
    return {
      $$typeof: v,
      type: A,
      compare: I === void 0 ? null : I
    };
  }, yt.startTransition = function(A) {
    var I = w.T, tt = {};
    w.T = tt;
    try {
      var lt = A(), rt = w.S;
      rt !== null && rt(tt, lt), typeof lt == "object" && lt !== null && typeof lt.then == "function" && lt.then(W, q);
    } catch (ft) {
      q(ft);
    } finally {
      I !== null && tt.types !== null && (I.types = tt.types), w.T = I;
    }
  }, yt.unstable_useCacheRefresh = function() {
    return w.H.useCacheRefresh();
  }, yt.use = function(A) {
    return w.H.use(A);
  }, yt.useActionState = function(A, I, tt) {
    return w.H.useActionState(A, I, tt);
  }, yt.useCallback = function(A, I) {
    return w.H.useCallback(A, I);
  }, yt.useContext = function(A) {
    return w.H.useContext(A);
  }, yt.useDebugValue = function() {
  }, yt.useDeferredValue = function(A, I) {
    return w.H.useDeferredValue(A, I);
  }, yt.useEffect = function(A, I) {
    return w.H.useEffect(A, I);
  }, yt.useEffectEvent = function(A) {
    return w.H.useEffectEvent(A);
  }, yt.useId = function() {
    return w.H.useId();
  }, yt.useImperativeHandle = function(A, I, tt) {
    return w.H.useImperativeHandle(A, I, tt);
  }, yt.useInsertionEffect = function(A, I) {
    return w.H.useInsertionEffect(A, I);
  }, yt.useLayoutEffect = function(A, I) {
    return w.H.useLayoutEffect(A, I);
  }, yt.useMemo = function(A, I) {
    return w.H.useMemo(A, I);
  }, yt.useOptimistic = function(A, I) {
    return w.H.useOptimistic(A, I);
  }, yt.useReducer = function(A, I, tt) {
    return w.H.useReducer(A, I, tt);
  }, yt.useRef = function(A) {
    return w.H.useRef(A);
  }, yt.useState = function(A) {
    return w.H.useState(A);
  }, yt.useSyncExternalStore = function(A, I, tt) {
    return w.H.useSyncExternalStore(
      A,
      I,
      tt
    );
  }, yt.useTransition = function() {
    return w.H.useTransition();
  }, yt.version = "19.2.8", yt;
}
var Wf;
function Zb() {
  return Wf || (Wf = 1, $o.exports = Xb()), $o.exports;
}
var D = Zb();
const Np = /* @__PURE__ */ Zc(D), Jb = /* @__PURE__ */ Kc({
  __proto__: null,
  default: Np
}, [D]);
//! "react" as the runtime bundles it, for its own code, the stock screens and every screen's `react` import: React
//! itself, with `useEffect` and `useLayoutEffect` run through `measured` (`dom.mjs`), so an effect that measures a
//! box the engine has not laid out yet runs again once it has (layout readback).
const $b = Np ?? Jb;
function ht(n, a) {
  return D.useEffect(kp(n), a);
}
function Ha(n, a) {
  return D.useLayoutEffect(kp(n), a);
}
const Wb = /* @__PURE__ */ Kc({
  __proto__: null,
  default: $b,
  useEffect: ht,
  useLayoutEffect: Ha
}, [D]);
var Wo = { exports: {} }, lr = {};
/**
 * @license React
 * react-jsx-runtime.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Ff;
function Fb() {
  if (Ff) return lr;
  Ff = 1;
  var n = Symbol.for("react.transitional.element"), a = Symbol.for("react.fragment");
  function r(i, s, c) {
    var d = null;
    if (c !== void 0 && (d = "" + c), s.key !== void 0 && (d = "" + s.key), "key" in s) {
      c = {};
      for (var u in s)
        u !== "key" && (c[u] = s[u]);
    } else c = s;
    return s = c.ref, {
      $$typeof: n,
      type: i,
      key: d,
      ref: s !== void 0 ? s : null,
      props: c
    };
  }
  return lr.Fragment = a, lr.jsx = r, lr.jsxs = r, lr;
}
var If;
function Ib() {
  return If || (If = 1, Wo.exports = Fb()), Wo.exports;
}
var B = Ib();
const Pb = /* @__PURE__ */ Zc(B), dk = /* @__PURE__ */ Kc({
  __proto__: null,
  default: Pb
}, [B]);
var Fo = { exports: {} }, Io = { exports: {} };
const tv = /* @__PURE__ */ Qb(Wb);
var Po = { exports: {} }, tc = {};
/**
 * @license React
 * scheduler.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Pf;
function ev() {
  return Pf || (Pf = 1, (function(n) {
    function a(R, j) {
      var V = R.length;
      R.push(j);
      t: for (; 0 < V; ) {
        var q = V - 1 >>> 1, Y = R[q];
        if (0 < s(Y, j))
          R[q] = j, R[V] = Y, V = q;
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
        t: for (var q = 0, Y = R.length, A = Y >>> 1; q < A; ) {
          var I = 2 * (q + 1) - 1, tt = R[I], lt = I + 1, rt = R[lt];
          if (0 > s(tt, V))
            lt < Y && 0 > s(rt, tt) ? (R[q] = rt, R[lt] = V, q = lt) : (R[q] = tt, R[I] = V, q = I);
          else if (lt < Y && 0 > s(rt, V))
            R[q] = rt, R[lt] = V, q = lt;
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
      var d = Date, u = d.now();
      n.unstable_now = function() {
        return d.now() - u;
      };
    }
    var p = [], v = [], b = 1, g = null, y = 3, k = !1, N = !1, T = !1, C = !1, U = typeof setTimeout == "function" ? setTimeout : null, E = typeof clearTimeout == "function" ? clearTimeout : null, X = typeof setImmediate < "u" ? setImmediate : null;
    function K(R) {
      for (var j = r(v); j !== null; ) {
        if (j.callback === null) i(v);
        else if (j.startTime <= R)
          i(v), j.sortIndex = j.expirationTime, a(p, j);
        else break;
        j = r(v);
      }
    }
    function G(R) {
      if (T = !1, K(R), !N)
        if (r(p) !== null)
          N = !0, W || (W = !0, M());
        else {
          var j = r(v);
          j !== null && F(G, j.startTime - R);
        }
    }
    var W = !1, w = -1, h = 5, x = -1;
    function z() {
      return C ? !0 : !(n.unstable_now() - x < h);
    }
    function S() {
      if (C = !1, W) {
        var R = n.unstable_now();
        x = R;
        var j = !0;
        try {
          t: {
            N = !1, T && (T = !1, E(w), w = -1), k = !0;
            var V = y;
            try {
              e: {
                for (K(R), g = r(p); g !== null && !(g.expirationTime > R && z()); ) {
                  var q = g.callback;
                  if (typeof q == "function") {
                    g.callback = null, y = g.priorityLevel;
                    var Y = q(
                      g.expirationTime <= R
                    );
                    if (R = n.unstable_now(), typeof Y == "function") {
                      g.callback = Y, K(R), j = !0;
                      break e;
                    }
                    g === r(p) && i(p), K(R);
                  } else i(p);
                  g = r(p);
                }
                if (g !== null) j = !0;
                else {
                  var A = r(v);
                  A !== null && F(
                    G,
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
          j ? M() : W = !1;
        }
      }
    }
    var M;
    if (typeof X == "function")
      M = function() {
        X(S);
      };
    else if (typeof MessageChannel < "u") {
      var H = new MessageChannel(), Z = H.port2;
      H.port1.onmessage = S, M = function() {
        Z.postMessage(null);
      };
    } else
      M = function() {
        U(S, 0);
      };
    function F(R, j) {
      w = U(function() {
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
      var q = n.unstable_now();
      switch (typeof V == "object" && V !== null ? (V = V.delay, V = typeof V == "number" && 0 < V ? q + V : q) : V = q, R) {
        case 1:
          var Y = -1;
          break;
        case 2:
          Y = 250;
          break;
        case 5:
          Y = 1073741823;
          break;
        case 4:
          Y = 1e4;
          break;
        default:
          Y = 5e3;
      }
      return Y = V + Y, R = {
        id: b++,
        callback: j,
        priorityLevel: R,
        startTime: V,
        expirationTime: Y,
        sortIndex: -1
      }, V > q ? (R.sortIndex = V, a(v, R), r(p) === null && R === r(v) && (T ? (E(w), w = -1) : T = !0, F(G, V - q))) : (R.sortIndex = Y, a(p, R), N || k || (N = !0, W || (W = !0, M()))), R;
    }, n.unstable_shouldYield = z, n.unstable_wrapCallback = function(R) {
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
      !k && !W || (k = !1, g = null, N = !1, W = !1, r(p) !== null && (N = !0, W = !0, M()));
    };
  })(tc)), tc;
}
var tm;
function zp() {
  return tm || (tm = 1, Po.exports = ev()), Po.exports;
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
var em;
function nv() {
  return em || (em = 1, (function(n) {
    n.exports = function(a) {
      function r(t, e, l, o) {
        return new Cg(t, e, l, o);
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
      function d(t) {
        if (c(t) !== t)
          throw Error(s(188));
      }
      function u(t) {
        var e = t.alternate;
        if (!e) {
          if (e = c(t), e === null) throw Error(s(188));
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
            throw Error(s(188));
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
      function b(t) {
        return t === null || typeof t != "object" ? null : (t = cf && t[cf] || t["@@iterator"], typeof t == "function" ? t : null);
      }
      function g(t) {
        if (t == null) return null;
        if (typeof t == "function")
          return t.$$typeof === Rg ? null : t.displayName || t.name || null;
        if (typeof t == "string") return t;
        switch (t) {
          case Xa:
            return "Fragment";
          case ho:
            return "Profiler";
          case sf:
            return "StrictMode";
          case bo:
            return "Suspense";
          case vo:
            return "SuspenseList";
          case xo:
            return "Activity";
        }
        if (typeof t == "object")
          switch (t.$$typeof) {
            case Qa:
              return "Portal";
            case $n:
              return t.displayName || "Context";
            case of:
              return (t._context.displayName || "Context") + ".Consumer";
            case go:
              var e = t.render;
              return t = t.displayName, t || (t = e.displayName || e.name || "", t = t !== "" ? "ForwardRef(" + t + ")" : "ForwardRef"), t;
            case yo:
              return e = t.displayName || null, e !== null ? e : g(t.type) || "Memo";
            case Wn:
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
        0 > $a || (t.current = No[$a], No[$a] = null, $a--);
      }
      function N(t, e) {
        $a++, No[$a] = t.current, t.current = e;
      }
      function T(t) {
        return t >>>= 0, t === 0 ? 32 : 31 - (ob(t) / cb | 0) | 0;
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
      function U(t, e, l) {
        var o = t.pendingLanes;
        if (o === 0) return 0;
        var f = 0, m = t.suspendedLanes, _ = t.pingedLanes;
        t = t.warmLanes;
        var O = o & 134217727;
        return O !== 0 ? (o = O & ~m, o !== 0 ? f = C(o) : (_ &= O, _ !== 0 ? f = C(_) : l || (l = O & ~t, l !== 0 && (f = C(l))))) : (O = o & ~m, O !== 0 ? f = C(O) : _ !== 0 ? f = C(_) : l || (l = o & ~t, l !== 0 && (f = C(l)))), f === 0 ? 0 : e !== 0 && e !== f && (e & m) === 0 && (m = f & -f, l = e & -e, m >= l || m === 32 && (l & 4194048) !== 0) ? e : f;
      }
      function E(t, e) {
        return (t.pendingLanes & ~(t.suspendedLanes & ~t.pingedLanes) & e) === 0;
      }
      function X(t, e) {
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
      function K() {
        var t = oi;
        return oi <<= 1, (oi & 62914560) === 0 && (oi = 4194304), t;
      }
      function G(t) {
        for (var e = [], l = 0; 31 > l; l++) e.push(t);
        return e;
      }
      function W(t, e) {
        t.pendingLanes |= e, e !== 268435456 && (t.suspendedLanes = 0, t.pingedLanes = 0, t.warmLanes = 0);
      }
      function w(t, e, l, o, f, m) {
        var _ = t.pendingLanes;
        t.pendingLanes = l, t.suspendedLanes = 0, t.pingedLanes = 0, t.warmLanes = 0, t.expiredLanes &= l, t.entangledLanes &= l, t.errorRecoveryDisabledLanes &= l, t.shellSuspendCounter = 0;
        var O = t.entanglements, $ = t.expirationTimes, P = t.hiddenUpdates;
        for (l = _ & ~l; 0 < l; ) {
          var at = 31 - Ue(l), et = 1 << at;
          O[at] = 0, $[at] = -1;
          var st = P[at];
          if (st !== null)
            for (P[at] = null, at = 0; at < st.length; at++) {
              var xt = st[at];
              xt !== null && (xt.lane &= -536870913);
            }
          l &= ~et;
        }
        o !== 0 && h(t, o, 0), m !== 0 && f === 0 && t.tag !== 0 && (t.suspendedLanes |= m & ~(_ & ~e));
      }
      function h(t, e, l) {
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
      function H(t) {
        if (typeof pb == "function" && hb(t), qe && typeof qe.setStrictMode == "function")
          try {
            qe.setStrictMode(Ql, t);
          } catch {
          }
      }
      function Z(t, e) {
        return t === e && (t !== 0 || 1 / t === 1 / e) || t !== t && e !== e;
      }
      function F(t) {
        if (Co === void 0)
          try {
            throw Error();
          } catch (l) {
            var e = l.stack.trim().match(/\n( *(at )?)/);
            Co = e && e[1] || "", Df = -1 < l.stack.indexOf(`
    at`) ? " (<anonymous>)" : -1 < l.stack.indexOf("@") ? "@unknown:0:0" : "";
          }
        return `
` + Co + t + Df;
      }
      function R(t, e) {
        if (!t || Mo) return "";
        Mo = !0;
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
            var $ = _.split(`
`), P = O.split(`
`);
            for (f = o = 0; o < $.length && !$[o].includes("DetermineComponentFrameRoot"); )
              o++;
            for (; f < P.length && !P[f].includes(
              "DetermineComponentFrameRoot"
            ); )
              f++;
            if (o === $.length || f === P.length)
              for (o = $.length - 1, f = P.length - 1; 1 <= o && 0 <= f && $[o] !== P[f]; )
                f--;
            for (; 1 <= o && 0 <= f; o--, f--)
              if ($[o] !== P[f]) {
                if (o !== 1 || f !== 1)
                  do
                    if (o--, f--, 0 > f || $[o] !== P[f]) {
                      var at = `
` + $[o].replace(" at new ", " at ");
                      return t.displayName && at.includes("<anonymous>") && (at = at.replace("<anonymous>", t.displayName)), at;
                    }
                  while (1 <= o && 0 <= f);
                break;
              }
          }
        } finally {
          Mo = !1, Error.prepareStackTrace = l;
        }
        return (l = t ? t.displayName || t.name : "") ? F(l) : "";
      }
      function j(t, e) {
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
            return R(t.type, !1);
          case 11:
            return R(t.type.render, !1);
          case 1:
            return R(t.type, !0);
          case 31:
            return F("Activity");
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
      function q(t, e) {
        if (typeof t == "object" && t !== null) {
          var l = Bf.get(t);
          return l !== void 0 ? l : (e = {
            value: t,
            source: e,
            stack: V(e)
          }, Bf.set(t, e), e);
        }
        return {
          value: t,
          source: e,
          stack: V(e)
        };
      }
      function Y(t, e) {
        Fa[Ia++] = Xl, Fa[Ia++] = ui, ui = t, Xl = e;
      }
      function A(t, e, l) {
        Xe[Ze++] = hn, Xe[Ze++] = gn, Xe[Ze++] = Fn, Fn = t;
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
      function I(t) {
        t.return !== null && (Y(t, 1), A(t, 1, 0));
      }
      function tt(t) {
        for (; t === ui; )
          ui = Fa[--Ia], Fa[Ia] = null, Xl = Fa[--Ia], Fa[Ia] = null;
        for (; t === Fn; )
          Fn = Xe[--Ze], Xe[Ze] = null, gn = Xe[--Ze], Xe[Ze] = null, hn = Xe[--Ze], Xe[Ze] = null;
      }
      function lt(t, e) {
        Xe[Ze++] = hn, Xe[Ze++] = gn, Xe[Ze++] = Fn, hn = e.id, gn = e.overflow, Fn = t;
      }
      function rt(t, e) {
        N(In, e), N(Zl, t), N(fe, null), t = Hg(e), k(fe), N(fe, t);
      }
      function ft() {
        k(fe), k(Zl), k(In);
      }
      function St(t) {
        t.memoizedState !== null && N(di, t);
        var e = fe.current, l = Ug(e, t.type);
        e !== l && (N(Zl, t), N(fe, l));
      }
      function Wt(t) {
        Zl.current === t && (k(fe), k(Zl)), di.current === t && (k(di), An ? Ea._currentValue = Za : Ea._currentValue2 = Za);
      }
      function bt(t) {
        var e = Error(
          s(
            418,
            1 < arguments.length && arguments[1] !== void 0 && arguments[1] ? "text" : "HTML",
            ""
          )
        );
        throw ha(q(e, t)), Ao;
      }
      function cn(t, e) {
        if (!xe) throw Error(s(175));
        U0(
          t.stateNode,
          t.type,
          t.memoizedProps,
          e,
          t
        ) || bt(t, !0);
      }
      function un(t) {
        for (me = t.return; me; )
          switch (me.tag) {
            case 5:
            case 31:
            case 13:
              Je = !1;
              return;
            case 27:
            case 3:
              Je = !0;
              return;
            default:
              me = me.return;
          }
      }
      function Ne(t) {
        if (!xe || t !== me) return !1;
        if (!Ct) return un(t), Ct = !0, !1;
        var e = t.tag;
        if (le ? e !== 3 && e !== 27 && (e !== 5 || _f(t.type) && !ri(t.type, t.memoizedProps)) && Yt && bt(t) : e !== 3 && (e !== 5 || _f(t.type) && !ri(t.type, t.memoizedProps)) && Yt && bt(t), un(t), e === 13) {
          if (!xe) throw Error(s(316));
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(s(317));
          Yt = K0(t);
        } else if (e === 31) {
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(s(317));
          Yt = Y0(t);
        } else
          Yt = le && e === 27 ? T0(
            t.type,
            Yt
          ) : me ? wf(t.stateNode) : null;
        return !0;
      }
      function ze() {
        xe && (Yt = me = null, Ct = !1);
      }
      function Oe() {
        var t = Pn;
        return t !== null && (je === null ? je = t : je.push.apply(
          je,
          t
        ), Pn = null), t;
      }
      function ha(t) {
        Pn === null ? Pn = [t] : Pn.push(t);
      }
      function dn(t, e, l) {
        An ? (N(fi, e._currentValue), e._currentValue = l) : (N(fi, e._currentValue2), e._currentValue2 = l);
      }
      function Pe(t) {
        var e = fi.current;
        An ? t._currentValue = e : t._currentValue2 = e, k(fi);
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
          } else if (f.tag === 18) {
            if (_ = f.return, _ === null) throw Error(s(341));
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
            if (_ === null) throw Error(s(387));
            if (_ = _.memoizedProps, _ !== null) {
              var O = f.type;
              Le(f.pendingProps.value, _.value) || (t !== null ? t.push(O) : t = [O]);
            }
          } else if (f === di.current) {
            if (_ = f.alternate, _ === null) throw Error(s(387));
            _.memoizedState.memoizedState !== f.memoizedState.memoizedState && (t !== null ? t.push(Ea) : t = [Ea]);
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
            An ? e._currentValue : e._currentValue2,
            t.memoizedValue
          ))
            return !0;
          t = t.next;
        }
        return !1;
      }
      function wn(t) {
        Na = t, On = null, t = t.dependencies, t !== null && (t.firstContext = null);
      }
      function Pt(t) {
        return ba(Na, t);
      }
      function ga(t, e) {
        return Na === null && wn(t), ba(t, e);
      }
      function ba(t, e) {
        var l = An ? e._currentValue : e._currentValue2;
        if (e = { context: e, memoizedValue: l, next: null }, On === null) {
          if (t === null) throw Error(s(308));
          On = e, t.dependencies = { lanes: 0, firstContext: e }, t.flags |= 524288;
        } else On = On.next = e;
        return l;
      }
      function _n() {
        return {
          controller: new bb(),
          data: /* @__PURE__ */ new Map(),
          refCount: 0
        };
      }
      function Te(t) {
        t.refCount--, t.refCount === 0 && vb(yb, function() {
          t.controller.abort();
        });
      }
      function kn() {
      }
      function Re(t) {
        t !== Pa && t.next === null && (Pa === null ? mi = Pa = t : Pa = Pa.next = t), pi = !0, jo || (jo = !0, ms());
      }
      function Yn(t, e) {
        if (!Oo && pi) {
          Oo = !0;
          do
            for (var l = !1, o = mi; o !== null; ) {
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
                  o.cancelPendingCommit !== null || o.timeoutHandle !== Sa
                ), (m & 3) === 0 || E(o, m) || (l = !0, Ar(o, m));
              o = o.next;
            }
          while (l);
          Oo = !1;
        }
      }
      function Tr() {
        Sn();
      }
      function Sn() {
        pi = jo = !1;
        var t = 0;
        za !== 0 && Zg() && (t = za);
        for (var e = Me(), l = null, o = mi; o !== null; ) {
          var f = o.next, m = Cr(o, e);
          m === 0 ? (o.next = null, l === null ? mi = f : l.next = f, f === null && (Pa = l)) : (l = o, (t !== 0 || (m & 3) !== 0) && (pi = !0)), o = f;
        }
        re !== 0 && re !== 5 || Yn(t), za !== 0 && (za = 0);
      }
      function Cr(t, e) {
        for (var l = t.suspendedLanes, o = t.pingedLanes, f = t.expirationTimes, m = t.pendingLanes & -62914561; 0 < m; ) {
          var _ = 31 - Ue(m), O = 1 << _, $ = f[_];
          $ === -1 ? ((O & l) === 0 || (O & o) !== 0) && (f[_] = X(O, e)) : $ <= e && (t.expiredLanes |= O), m &= ~O;
        }
        if (e = Bt, l = Tt, l = U(
          t,
          t === e ? l : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== Sa
        ), o = t.callbackNode, l === 0 || t === e && (Rt === 2 || Rt === 9) || t.cancelPendingCommit !== null)
          return o !== null && o !== null && zo(o), t.callbackNode = null, t.callbackPriority = 0;
        if ((l & 3) === 0 || E(t, l)) {
          if (e = l & -l, e === t.callbackPriority) return e;
          switch (o !== null && zo(o), M(l)) {
            case 2:
            case 8:
              l = fb;
              break;
            case 32:
              l = To;
              break;
            case 268435456:
              l = mb;
              break;
            default:
              l = To;
          }
          return o = Mr.bind(null, t), l = ci(l, o), t.callbackPriority = e, t.callbackNode = l, e;
        }
        return o !== null && o !== null && zo(o), t.callbackPriority = 2, t.callbackNode = null, 2;
      }
      function Mr(t, e) {
        if (re !== 0 && re !== 5)
          return t.callbackNode = null, t.callbackPriority = 0, null;
        var l = t.callbackNode;
        if (Gl() && t.callbackNode !== l)
          return null;
        var o = Tt;
        return o = U(
          t,
          t === Bt ? o : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== Sa
        ), o === 0 ? null : (Dd(t, o, e), Cr(t, Me()), t.callbackNode != null && t.callbackNode === l ? Mr.bind(null, t) : null);
      }
      function Ar(t, e) {
        if (Gl()) return null;
        Dd(t, e, !0);
      }
      function ms() {
        t0 ? e0(function() {
          (Nt & 6) !== 0 ? ci(
            Of,
            Tr
          ) : Sn();
        }) : ci(
          Of,
          Tr
        );
      }
      function Tl() {
        if (za === 0) {
          var t = tl;
          t === 0 && (t = ii, ii <<= 1, (ii & 261888) === 0 && (ii = 256)), za = t;
        }
        return za;
      }
      function ps(t, e) {
        if (Jl === null) {
          var l = Jl = [];
          Ro = 0, tl = Tl(), el = {
            status: "pending",
            value: void 0,
            then: function(o) {
              l.push(o);
            }
          };
        }
        return Ro++, e.then(jr, jr), e;
      }
      function jr() {
        if (--Ro === 0 && Jl !== null) {
          el !== null && (el.status = "fulfilled");
          var t = Jl;
          Jl = null, tl = 0, el = null;
          for (var e = 0; e < t.length; e++) (0, t[e])();
        }
      }
      function hs(t, e) {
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
        var t = Ta.current;
        return t !== null ? t : Bt.pooledCache;
      }
      function La(t, e) {
        e === null ? N(Ta, Ta.current) : N(Ta, e.pool);
      }
      function Or() {
        var t = Cl();
        return t === null ? null : {
          parent: An ? Kt._currentValue : Kt._currentValue2,
          pool: t
        };
      }
      function va(t, e) {
        if (Le(t, e)) return !0;
        if (typeof t != "object" || t === null || typeof e != "object" || e === null)
          return !1;
        var l = Object.keys(t), o = Object.keys(e);
        if (l.length !== o.length) return !1;
        for (o = 0; o < l.length; o++) {
          var f = l[o];
          if (!gb.call(e, f) || !Le(t[f], e[f]))
            return !1;
        }
        return !0;
      }
      function it(t) {
        return t = t.status, t === "fulfilled" || t === "rejected";
      }
      function _t(t, e, l) {
        switch (l = t[l], l === void 0 ? t.push(e) : l !== e && (e.then(kn, kn), e = l), e.status) {
          case "fulfilled":
            return e.value;
          case "rejected":
            throw t = e.reason, En(t), t;
          default:
            if (typeof e.status == "string") e.then(kn, kn);
            else {
              if (t = Bt, t !== null && 100 < t.shellSuspendCounter)
                throw Error(s(482));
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
      function Gt() {
        if (Ca === null) throw Error(s(459));
        var t = Ca;
        return Ca = null, t;
      }
      function En(t) {
        if (t === nl || t === hi)
          throw Error(s(483));
      }
      function Zt(t) {
        var e = $l;
        return $l += 1, al === null && (al = []), _t(al, t, e);
      }
      function tn(t, e) {
        e = e.props.ref, t.ref = e !== void 0 ? e : null;
      }
      function Rr(t, e) {
        throw e.$$typeof === jg ? Error(s(525)) : (t = Object.prototype.toString.call(e), Error(
          s(
            31,
            t === "[object Object]" ? "object with keys {" + Object.keys(e).join(", ") + "}" : t
          )
        ));
      }
      function iu(t) {
        function e(Q, L) {
          if (t) {
            var J = Q.deletions;
            J === null ? (Q.deletions = [L], Q.flags |= 16) : J.push(L);
          }
        }
        function l(Q, L) {
          if (!t) return null;
          for (; L !== null; )
            e(Q, L), L = L.sibling;
          return null;
        }
        function o(Q) {
          for (var L = /* @__PURE__ */ new Map(); Q !== null; )
            Q.key !== null ? L.set(Q.key, Q) : L.set(Q.index, Q), Q = Q.sibling;
          return L;
        }
        function f(Q, L) {
          return Q = Mn(Q, L), Q.index = 0, Q.sibling = null, Q;
        }
        function m(Q, L, J) {
          return Q.index = J, t ? (J = Q.alternate, J !== null ? (J = J.index, J < L ? (Q.flags |= 67108866, L) : J) : (Q.flags |= 67108866, L)) : (Q.flags |= 1048576, L);
        }
        function _(Q) {
          return t && Q.alternate === null && (Q.flags |= 67108866), Q;
        }
        function O(Q, L, J, nt) {
          return L === null || L.tag !== 6 ? (L = uo(J, Q.mode, nt), L.return = Q, L) : (L = f(L, J), L.return = Q, L);
        }
        function $(Q, L, J, nt) {
          var pt = J.type;
          return pt === Xa ? at(
            Q,
            L,
            J.props.children,
            nt,
            J.key
          ) : L !== null && (L.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === Wn && vt(pt) === L.type) ? (L = f(L, J.props), tn(L, J), L.return = Q, L) : (L = ni(
            J.type,
            J.key,
            J.props,
            null,
            Q.mode,
            nt
          ), tn(L, J), L.return = Q, L);
        }
        function P(Q, L, J, nt) {
          return L === null || L.tag !== 4 || L.stateNode.containerInfo !== J.containerInfo || L.stateNode.implementation !== J.implementation ? (L = fo(J, Q.mode, nt), L.return = Q, L) : (L = f(L, J.children || []), L.return = Q, L);
        }
        function at(Q, L, J, nt, pt) {
          return L === null || L.tag !== 7 ? (L = ka(
            J,
            Q.mode,
            nt,
            pt
          ), L.return = Q, L) : (L = f(L, J), L.return = Q, L);
        }
        function et(Q, L, J) {
          if (typeof L == "string" && L !== "" || typeof L == "number" || typeof L == "bigint")
            return L = uo(
              "" + L,
              Q.mode,
              J
            ), L.return = Q, L;
          if (typeof L == "object" && L !== null) {
            switch (L.$$typeof) {
              case ai:
                return J = ni(
                  L.type,
                  L.key,
                  L.props,
                  null,
                  Q.mode,
                  J
                ), tn(J, L), J.return = Q, J;
              case Qa:
                return L = fo(
                  L,
                  Q.mode,
                  J
                ), L.return = Q, L;
              case Wn:
                return L = vt(L), et(Q, L, J);
            }
            if (li(L) || b(L))
              return L = ka(
                L,
                Q.mode,
                J,
                null
              ), L.return = Q, L;
            if (typeof L.then == "function")
              return et(Q, Zt(L), J);
            if (L.$$typeof === $n)
              return et(
                Q,
                ga(Q, L),
                J
              );
            Rr(Q, L);
          }
          return null;
        }
        function st(Q, L, J, nt) {
          var pt = L !== null ? L.key : null;
          if (typeof J == "string" && J !== "" || typeof J == "number" || typeof J == "bigint")
            return pt !== null ? null : O(Q, L, "" + J, nt);
          if (typeof J == "object" && J !== null) {
            switch (J.$$typeof) {
              case ai:
                return J.key === pt ? $(Q, L, J, nt) : null;
              case Qa:
                return J.key === pt ? P(Q, L, J, nt) : null;
              case Wn:
                return J = vt(J), st(Q, L, J, nt);
            }
            if (li(J) || b(J))
              return pt !== null ? null : at(Q, L, J, nt, null);
            if (typeof J.then == "function")
              return st(
                Q,
                L,
                Zt(J),
                nt
              );
            if (J.$$typeof === $n)
              return st(
                Q,
                L,
                ga(Q, J),
                nt
              );
            Rr(Q, J);
          }
          return null;
        }
        function xt(Q, L, J, nt, pt) {
          if (typeof nt == "string" && nt !== "" || typeof nt == "number" || typeof nt == "bigint")
            return Q = Q.get(J) || null, O(L, Q, "" + nt, pt);
          if (typeof nt == "object" && nt !== null) {
            switch (nt.$$typeof) {
              case ai:
                return Q = Q.get(
                  nt.key === null ? J : nt.key
                ) || null, $(L, Q, nt, pt);
              case Qa:
                return Q = Q.get(
                  nt.key === null ? J : nt.key
                ) || null, P(L, Q, nt, pt);
              case Wn:
                return nt = vt(nt), xt(
                  Q,
                  L,
                  J,
                  nt,
                  pt
                );
            }
            if (li(nt) || b(nt))
              return Q = Q.get(J) || null, at(L, Q, nt, pt, null);
            if (typeof nt.then == "function")
              return xt(
                Q,
                L,
                J,
                Zt(nt),
                pt
              );
            if (nt.$$typeof === $n)
              return xt(
                Q,
                L,
                J,
                ga(L, nt),
                pt
              );
            Rr(L, nt);
          }
          return null;
        }
        function pe(Q, L, J, nt) {
          for (var pt = null, Vt = null, gt = L, jt = L = 0, ue = null; gt !== null && jt < J.length; jt++) {
            gt.index > jt ? (ue = gt, gt = null) : ue = gt.sibling;
            var Ot = st(
              Q,
              gt,
              J[jt],
              nt
            );
            if (Ot === null) {
              gt === null && (gt = ue);
              break;
            }
            t && gt && Ot.alternate === null && e(Q, gt), L = m(Ot, L, jt), Vt === null ? pt = Ot : Vt.sibling = Ot, Vt = Ot, gt = ue;
          }
          if (jt === J.length)
            return l(Q, gt), Ct && Y(Q, jt), pt;
          if (gt === null) {
            for (; jt < J.length; jt++)
              gt = et(Q, J[jt], nt), gt !== null && (L = m(
                gt,
                L,
                jt
              ), Vt === null ? pt = gt : Vt.sibling = gt, Vt = gt);
            return Ct && Y(Q, jt), pt;
          }
          for (gt = o(gt); jt < J.length; jt++)
            ue = xt(
              gt,
              Q,
              jt,
              J[jt],
              nt
            ), ue !== null && (t && ue.alternate !== null && gt.delete(
              ue.key === null ? jt : ue.key
            ), L = m(
              ue,
              L,
              jt
            ), Vt === null ? pt = ue : Vt.sibling = ue, Vt = ue);
          return t && gt.forEach(function(ra) {
            return e(Q, ra);
          }), Ct && Y(Q, jt), pt;
        }
        function nr(Q, L, J, nt) {
          if (J == null) throw Error(s(151));
          for (var pt = null, Vt = null, gt = L, jt = L = 0, ue = null, Ot = J.next(); gt !== null && !Ot.done; jt++, Ot = J.next()) {
            gt.index > jt ? (ue = gt, gt = null) : ue = gt.sibling;
            var ra = st(Q, gt, Ot.value, nt);
            if (ra === null) {
              gt === null && (gt = ue);
              break;
            }
            t && gt && ra.alternate === null && e(Q, gt), L = m(ra, L, jt), Vt === null ? pt = ra : Vt.sibling = ra, Vt = ra, gt = ue;
          }
          if (Ot.done)
            return l(Q, gt), Ct && Y(Q, jt), pt;
          if (gt === null) {
            for (; !Ot.done; jt++, Ot = J.next())
              Ot = et(Q, Ot.value, nt), Ot !== null && (L = m(
                Ot,
                L,
                jt
              ), Vt === null ? pt = Ot : Vt.sibling = Ot, Vt = Ot);
            return Ct && Y(Q, jt), pt;
          }
          for (gt = o(gt); !Ot.done; jt++, Ot = J.next())
            Ot = xt(
              gt,
              Q,
              jt,
              Ot.value,
              nt
            ), Ot !== null && (t && Ot.alternate !== null && gt.delete(Ot.key === null ? jt : Ot.key), L = m(Ot, L, jt), Vt === null ? pt = Ot : Vt.sibling = Ot, Vt = Ot);
          return t && gt.forEach(function(kb) {
            return e(Q, kb);
          }), Ct && Y(Q, jt), pt;
        }
        function Oa(Q, L, J, nt) {
          if (typeof J == "object" && J !== null && J.type === Xa && J.key === null && (J = J.props.children), typeof J == "object" && J !== null) {
            switch (J.$$typeof) {
              case ai:
                t: {
                  for (var pt = J.key; L !== null; ) {
                    if (L.key === pt) {
                      if (pt = J.type, pt === Xa) {
                        if (L.tag === 7) {
                          l(
                            Q,
                            L.sibling
                          ), nt = f(
                            L,
                            J.props.children
                          ), nt.return = Q, Q = nt;
                          break t;
                        }
                      } else if (L.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === Wn && vt(pt) === L.type) {
                        l(
                          Q,
                          L.sibling
                        ), nt = f(L, J.props), tn(nt, J), nt.return = Q, Q = nt;
                        break t;
                      }
                      l(Q, L);
                      break;
                    } else e(Q, L);
                    L = L.sibling;
                  }
                  J.type === Xa ? (nt = ka(
                    J.props.children,
                    Q.mode,
                    nt,
                    J.key
                  ), nt.return = Q, Q = nt) : (nt = ni(
                    J.type,
                    J.key,
                    J.props,
                    null,
                    Q.mode,
                    nt
                  ), tn(nt, J), nt.return = Q, Q = nt);
                }
                return _(Q);
              case Qa:
                t: {
                  for (pt = J.key; L !== null; ) {
                    if (L.key === pt)
                      if (L.tag === 4 && L.stateNode.containerInfo === J.containerInfo && L.stateNode.implementation === J.implementation) {
                        l(
                          Q,
                          L.sibling
                        ), nt = f(
                          L,
                          J.children || []
                        ), nt.return = Q, Q = nt;
                        break t;
                      } else {
                        l(Q, L);
                        break;
                      }
                    else e(Q, L);
                    L = L.sibling;
                  }
                  nt = fo(J, Q.mode, nt), nt.return = Q, Q = nt;
                }
                return _(Q);
              case Wn:
                return J = vt(J), Oa(
                  Q,
                  L,
                  J,
                  nt
                );
            }
            if (li(J))
              return pe(
                Q,
                L,
                J,
                nt
              );
            if (b(J)) {
              if (pt = b(J), typeof pt != "function")
                throw Error(s(150));
              return J = pt.call(J), nr(
                Q,
                L,
                J,
                nt
              );
            }
            if (typeof J.then == "function")
              return Oa(
                Q,
                L,
                Zt(J),
                nt
              );
            if (J.$$typeof === $n)
              return Oa(
                Q,
                L,
                ga(Q, J),
                nt
              );
            Rr(Q, J);
          }
          return typeof J == "string" && J !== "" || typeof J == "number" || typeof J == "bigint" ? (J = "" + J, L !== null && L.tag === 6 ? (l(Q, L.sibling), nt = f(L, J), nt.return = Q, Q = nt) : (l(Q, L), nt = uo(J, Q.mode, nt), nt.return = Q, Q = nt), _(Q)) : l(Q, L);
        }
        return function(Q, L, J, nt) {
          try {
            $l = 0;
            var pt = Oa(
              Q,
              L,
              J,
              nt
            );
            return al = null, pt;
          } catch (gt) {
            if (gt === nl || gt === hi) throw gt;
            var Vt = r(29, gt, null, Q.mode);
            return Vt.lanes = nt, Vt.return = Q, Vt;
          } finally {
          }
        };
      }
      function Dr() {
        for (var t = ll, e = Bo = ll = 0; e < t; ) {
          var l = $e[e];
          $e[e++] = null;
          var o = $e[e];
          $e[e++] = null;
          var f = $e[e];
          $e[e++] = null;
          var m = $e[e];
          if ($e[e++] = null, o !== null && f !== null) {
            var _ = o.pending;
            _ === null ? f.next = f : (f.next = _.next, _.next = f), o.pending = f;
          }
          m !== 0 && su(l, f, m);
        }
      }
      function Br(t, e, l, o) {
        $e[ll++] = t, $e[ll++] = e, $e[ll++] = l, $e[ll++] = o, Bo |= o, t.lanes |= o, t = t.alternate, t !== null && (t.lanes |= o);
      }
      function gs(t, e, l, o) {
        return Br(t, e, l, o), Hr(t);
      }
      function ya(t, e) {
        return Br(t, null, null, e), Hr(t);
      }
      function su(t, e, l) {
        t.lanes |= l;
        var o = t.alternate;
        o !== null && (o.lanes |= l);
        for (var f = !1, m = t.return; m !== null; )
          m.childLanes |= l, o = m.alternate, o !== null && (o.childLanes |= l), m.tag === 22 && (t = m.stateNode, t === null || t._visibility & 1 || (f = !0)), t = m, m = m.return;
        return t.tag === 3 ? (m = t.stateNode, f && e !== null && (f = 31 - Ue(l), t = m.hiddenUpdates, o = t[f], o === null ? t[f] = [e] : o.push(e), e.lane = l | 536870912), m) : null;
      }
      function Hr(t) {
        if (50 < er)
          throw er = 0, Jo = null, Error(s(185));
        for (var e = t.return; e !== null; )
          t = e, e = t.return;
        return t.tag === 3 ? t.stateNode : null;
      }
      function bs(t) {
        t.updateQueue = {
          baseState: t.memoizedState,
          firstBaseUpdate: null,
          lastBaseUpdate: null,
          shared: { pending: null, lanes: 0, hiddenCallbacks: null },
          callbacks: null
        };
      }
      function vs(t, e) {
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
          return f === null ? e.next = e : (e.next = f.next, f.next = e), o.pending = e, e = Hr(t), su(t, null, l), e;
        }
        return Br(t, o, e, l), Hr(t);
      }
      function Ml(t, e, l) {
        if (e = e.updateQueue, e !== null && (e = e.shared, (l & 4194048) !== 0)) {
          var o = e.lanes;
          o &= t.pendingLanes, l |= o, e.lanes = l, x(t, l);
        }
      }
      function ys(t, e) {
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
      function Al() {
        if (Ho) {
          var t = el;
          if (t !== null) throw t;
        }
      }
      function jl(t, e, l, o) {
        Ho = !1;
        var f = t.updateQueue;
        ta = !1;
        var m = f.firstBaseUpdate, _ = f.lastBaseUpdate, O = f.shared.pending;
        if (O !== null) {
          f.shared.pending = null;
          var $ = O, P = $.next;
          $.next = null, _ === null ? m = P : _.next = P, _ = $;
          var at = t.alternate;
          at !== null && (at = at.updateQueue, O = at.lastBaseUpdate, O !== _ && (O === null ? at.firstBaseUpdate = P : O.next = P, at.lastBaseUpdate = $));
        }
        if (m !== null) {
          var et = f.baseState;
          _ = 0, at = P = $ = null, O = m;
          do {
            var st = O.lane & -536870913, xt = st !== O.lane;
            if (xt ? (Tt & st) === st : (o & st) === st) {
              st !== 0 && st === tl && (Ho = !0), at !== null && (at = at.next = {
                lane: 0,
                tag: O.tag,
                payload: O.payload,
                callback: null,
                next: null
              });
              t: {
                var pe = t, nr = O;
                st = e;
                var Oa = l;
                switch (nr.tag) {
                  case 1:
                    if (pe = nr.payload, typeof pe == "function") {
                      et = pe.call(
                        Oa,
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
                    if (pe = nr.payload, st = typeof pe == "function" ? pe.call(Oa, et, st) : pe, st == null) break t;
                    et = po({}, et, st);
                    break t;
                  case 2:
                    ta = !0;
                }
              }
              st = O.callback, st !== null && (t.flags |= 64, xt && (t.flags |= 8192), xt = f.callbacks, xt === null ? f.callbacks = [st] : xt.push(st));
            } else
              xt = {
                lane: st,
                tag: O.tag,
                payload: O.payload,
                callback: O.callback,
                next: null
              }, at === null ? (P = at = xt, $ = et) : at = at.next = xt, _ |= st;
            if (O = O.next, O === null) {
              if (O = f.shared.pending, O === null)
                break;
              xt = O, O = xt.next, xt.next = null, f.lastBaseUpdate = xt, f.shared.pending = null;
            }
          } while (!0);
          at === null && ($ = et), f.baseState = $, f.firstBaseUpdate = P, f.lastBaseUpdate = at, m === null && (f.shared.lanes = 0), na |= _, t.lanes = _, t.memoizedState = et;
        }
      }
      function ou(t, e) {
        if (typeof t != "function")
          throw Error(s(191, t));
        t.call(e);
      }
      function cu(t, e) {
        var l = t.callbacks;
        if (l !== null)
          for (t.callbacks = null, t = 0; t < l.length; t++)
            ou(l[t], e);
      }
      function uu(t, e) {
        t = Bn, N(bi, t), N(rl, e), Bn = t | e.baseLanes;
      }
      function xs() {
        N(bi, Bn), N(rl, rl.current);
      }
      function ws() {
        Bn = bi.current, k(rl), k(bi);
      }
      function Qn(t) {
        var e = t.alternate;
        N(It, It.current & 1), N(Ge, t), We === null && (e === null || rl.current !== null || e.memoizedState !== null) && (We = t);
      }
      function _s(t) {
        N(It, It.current), N(Ge, t), We === null && (We = t);
      }
      function du(t) {
        t.tag === 22 ? (N(It, It.current), N(Ge, t), We === null && (We = t)) : Xn();
      }
      function Xn() {
        N(It, It.current), N(Ge, Ge.current);
      }
      function De(t) {
        k(Ge), We === t && (We = null), k(It);
      }
      function Ur(t) {
        for (var e = t; e !== null; ) {
          if (e.tag === 13) {
            var l = e.memoizedState;
            if (l !== null && (l = l.dehydrated, l === null || ko(l) || So(l)))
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
      function ks(t, e) {
        if (e === null) return !1;
        for (var l = 0; l < e.length && l < t.length; l++)
          if (!Le(t[l], e[l])) return !1;
        return !0;
      }
      function Ss(t, e, l, o, f, m) {
        return Rn = m, wt = e, e.memoizedState = null, e.updateQueue = null, e.lanes = 0, mt.H = t === null || t.memoizedState === null ? qf : Uo, Aa = !1, m = l(o, f), Aa = !1, il && (m = mu(
          e,
          l,
          o,
          f
        )), fu(t), m;
      }
      function fu(t) {
        mt.H = Fl;
        var e = Dt !== null && Dt.next !== null;
        if (Rn = 0, te = Dt = wt = null, vi = !1, Wl = 0, sl = null, e) throw Error(s(300));
        t === null || ee || (t = t.dependencies, t !== null && qa(t) && (ee = !0));
      }
      function mu(t, e, l, o) {
        wt = t;
        var f = 0;
        do {
          if (il && (sl = null), Wl = 0, il = !1, 25 <= f) throw Error(s(301));
          if (f += 1, te = Dt = null, t.updateQueue != null) {
            var m = t.updateQueue;
            m.lastEffect = null, m.events = null, m.stores = null, m.memoCache != null && (m.memoCache.index = 0);
          }
          mt.H = Lf, m = e(l, o);
        } while (il);
        return m;
      }
      function og() {
        var t = mt.H, e = t.useState()[0];
        return e = typeof e.then == "function" ? Ol(e) : e, t = t.useState()[0], (Dt !== null ? Dt.memoizedState : null) !== t && (wt.flags |= 1024), e;
      }
      function Es() {
        var t = yi !== 0;
        return yi = 0, t;
      }
      function Ns(t, e, l) {
        e.updateQueue = t.updateQueue, e.flags &= -2053, t.lanes &= ~l;
      }
      function zs(t) {
        if (vi) {
          for (t = t.memoizedState; t !== null; ) {
            var e = t.queue;
            e !== null && (e.pending = null), t = t.next;
          }
          vi = !1;
        }
        Rn = 0, te = Dt = wt = null, il = !1, Wl = yi = 0, sl = null;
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
      function qr() {
        return { lastEffect: null, events: null, stores: null, memoCache: null };
      }
      function Ol(t) {
        var e = Wl;
        return Wl += 1, sl === null && (sl = []), t = _t(sl, t, e), e = wt, (te === null ? e.memoizedState : te.next) === null && (e = e.alternate, mt.H = e === null || e.memoizedState === null ? qf : Uo), t;
      }
      function Lr(t) {
        if (t !== null && typeof t == "object") {
          if (typeof t.then == "function") return Ol(t);
          if (t.$$typeof === $n) return Pt(t);
        }
        throw Error(s(438, String(t)));
      }
      function Ts(t) {
        var e = null, l = wt.updateQueue;
        if (l !== null && (e = l.memoCache), e == null) {
          var o = wt.alternate;
          o !== null && (o = o.updateQueue, o !== null && (o = o.memoCache, o != null && (e = {
            data: o.data.map(function(f) {
              return f.slice();
            }),
            index: 0
          })));
        }
        if (e == null && (e = { data: [], index: 0 }), l === null && (l = qr(), wt.updateQueue = l), l.memoCache = e, l = e.data[e.index], l === void 0)
          for (l = e.data[e.index] = Array(t), o = 0; o < t; o++)
            l[o] = Og;
        return e.index++, l;
      }
      function Nn(t, e) {
        return typeof e == "function" ? e(t) : e;
      }
      function Gr(t) {
        var e = Ft();
        return Cs(e, Dt, t);
      }
      function Cs(t, e, l) {
        var o = t.queue;
        if (o === null) throw Error(s(311));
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
          var O = _ = null, $ = null, P = e, at = !1;
          do {
            var et = P.lane & -536870913;
            if (et !== P.lane ? (Tt & et) === et : (Rn & et) === et) {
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
                }), et === tl && (at = !0);
              else if ((Rn & st) === st) {
                P = P.next, st === tl && (at = !0);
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
                }, $ === null ? (O = $ = et, _ = m) : $ = $.next = et, wt.lanes |= st, na |= st;
              et = P.action, Aa && l(m, et), m = P.hasEagerState ? P.eagerState : l(m, et);
            } else
              st = {
                lane: et,
                revertLane: P.revertLane,
                gesture: P.gesture,
                action: P.action,
                hasEagerState: P.hasEagerState,
                eagerState: P.eagerState,
                next: null
              }, $ === null ? (O = $ = st, _ = m) : $ = $.next = st, wt.lanes |= et, na |= et;
            P = P.next;
          } while (P !== null && P !== e);
          if ($ === null ? _ = m : $.next = O, !Le(m, t.memoizedState) && (ee = !0, at && (l = el, l !== null)))
            throw l;
          t.memoizedState = m, t.baseState = _, t.baseQueue = $, o.lastRenderedState = m;
        }
        return f === null && (o.lanes = 0), [t.memoizedState, o.dispatch];
      }
      function Ms(t) {
        var e = Ft(), l = e.queue;
        if (l === null) throw Error(s(311));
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
      function pu(t, e, l) {
        var o = wt, f = Ft(), m = Ct;
        if (m) {
          if (l === void 0)
            throw Error(s(407));
          l = l();
        } else l = e();
        var _ = !Le(
          (Dt || f).memoizedState,
          l
        );
        if (_ && (f.memoizedState = l, ee = !0), f = f.queue, Os(bu.bind(null, o, f, t), [
          t
        ]), f.getSnapshot !== e || _ || te !== null && te.memoizedState.tag & 1) {
          if (o.flags |= 2048, Ga(
            9,
            { destroy: void 0 },
            gu.bind(
              null,
              o,
              f,
              l,
              e
            ),
            null
          ), Bt === null) throw Error(s(349));
          m || (Rn & 127) !== 0 || hu(o, e, l);
        }
        return l;
      }
      function hu(t, e, l) {
        t.flags |= 16384, t = { getSnapshot: e, value: l }, e = wt.updateQueue, e === null ? (e = qr(), wt.updateQueue = e, e.stores = [t]) : (l = e.stores, l === null ? e.stores = [t] : l.push(t));
      }
      function gu(t, e, l, o) {
        e.value = l, e.getSnapshot = o, vu(e) && yu(t);
      }
      function bu(t, e, l) {
        return l(function() {
          vu(e) && yu(t);
        });
      }
      function vu(t) {
        var e = t.getSnapshot;
        t = t.value;
        try {
          var l = e();
          return !Le(t, l);
        } catch {
          return !0;
        }
      }
      function yu(t) {
        var e = ya(t, 2);
        e !== null && Ce(e, t, 2);
      }
      function As(t) {
        var e = _e();
        if (typeof t == "function") {
          var l = t;
          if (t = l(), Aa) {
            H(!0);
            try {
              l();
            } finally {
              H(!1);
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
      function xu(t, e, l, o) {
        return t.baseState = l, Cs(
          t,
          Dt,
          typeof o == "function" ? o : Nn
        );
      }
      function cg(t, e, l, o, f) {
        if (Vr(t)) throw Error(s(485));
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
          mt.T !== null ? l(!0) : m.isTransition = !1, o(m), l = e.pending, l === null ? (m.next = e.pending = m, wu(e, m)) : (m.next = l.next, e.pending = l.next = m);
        }
      }
      function wu(t, e) {
        var l = e.action, o = e.payload, f = t.state;
        if (e.isTransition) {
          var m = mt.T, _ = {};
          mt.T = _;
          try {
            var O = l(f, o), $ = mt.S;
            $ !== null && $(_, O), _u(t, e, O);
          } catch (P) {
            js(t, e, P);
          } finally {
            m !== null && _.types !== null && (m.types = _.types), mt.T = m;
          }
        } else
          try {
            m = l(f, o), _u(t, e, m);
          } catch (P) {
            js(t, e, P);
          }
      }
      function _u(t, e, l) {
        l !== null && typeof l == "object" && typeof l.then == "function" ? l.then(
          function(o) {
            ku(t, e, o);
          },
          function(o) {
            return js(t, e, o);
          }
        ) : ku(t, e, l);
      }
      function ku(t, e, l) {
        e.status = "fulfilled", e.value = l, Su(e), t.state = l, e = t.pending, e !== null && (l = e.next, l === e ? t.pending = null : (l = l.next, e.next = l, wu(t, l)));
      }
      function js(t, e, l) {
        var o = t.pending;
        if (t.pending = null, o !== null) {
          o = o.next;
          do
            e.status = "rejected", e.reason = l, Su(e), e = e.next;
          while (e !== o);
        }
        t.action = null;
      }
      function Su(t) {
        t = t.listeners;
        for (var e = 0; e < t.length; e++) (0, t[e])();
      }
      function Eu(t, e) {
        return e;
      }
      function Nu(t, e) {
        if (Ct) {
          var l = Bt.formState;
          if (l !== null) {
            t: {
              var o = wt;
              if (Ct) {
                if (Yt) {
                  var f = N0(
                    Yt,
                    Je
                  );
                  if (f) {
                    Yt = wf(f), o = z0(f);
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
          lastRenderedReducer: Eu,
          lastRenderedState: e
        }, l.queue = o, l = Vu.bind(
          null,
          wt,
          o
        ), o.dispatch = l, o = As(!1);
        var m = Hs.bind(
          null,
          wt,
          !1,
          o.queue
        );
        return o = _e(), f = {
          state: e,
          dispatch: null,
          action: t,
          pending: null
        }, o.queue = f, l = cg.bind(
          null,
          wt,
          f,
          m,
          l
        ), f.dispatch = l, o.memoizedState = t, [e, l, !1];
      }
      function zu(t) {
        var e = Ft();
        return Tu(e, Dt, t);
      }
      function Tu(t, e, l) {
        if (e = Cs(
          t,
          e,
          Eu
        )[0], t = Gr(Nn)[0], typeof e == "object" && e !== null && typeof e.then == "function")
          try {
            var o = Ol(e);
          } catch (_) {
            throw _ === nl ? hi : _;
          }
        else o = e;
        e = Ft();
        var f = e.queue, m = f.dispatch;
        return l !== e.memoizedState && (wt.flags |= 2048, Ga(
          9,
          { destroy: void 0 },
          ug.bind(null, f, l),
          null
        )), [o, m, t];
      }
      function ug(t, e) {
        t.action = e;
      }
      function Cu(t) {
        var e = Ft(), l = Dt;
        if (l !== null)
          return Tu(e, l, t);
        Ft(), e = e.memoizedState, l = Ft();
        var o = l.queue.dispatch;
        return l.memoizedState = t, [e, o, !1];
      }
      function Ga(t, e, l, o) {
        return t = { tag: t, create: l, deps: o, inst: e, next: null }, e = wt.updateQueue, e === null && (e = qr(), wt.updateQueue = e), l = e.lastEffect, l === null ? e.lastEffect = t.next = t : (o = l.next, l.next = t, t.next = o, e.lastEffect = t), t;
      }
      function Mu() {
        return Ft().memoizedState;
      }
      function Yr(t, e, l, o) {
        var f = _e();
        wt.flags |= t, f.memoizedState = Ga(
          1 | e,
          { destroy: void 0 },
          l,
          o === void 0 ? null : o
        );
      }
      function Kr(t, e, l, o) {
        var f = Ft();
        o = o === void 0 ? null : o;
        var m = f.memoizedState.inst;
        Dt !== null && o !== null && ks(o, Dt.memoizedState.deps) ? f.memoizedState = Ga(e, m, l, o) : (wt.flags |= t, f.memoizedState = Ga(
          1 | e,
          m,
          l,
          o
        ));
      }
      function Au(t, e) {
        Yr(8390656, 8, t, e);
      }
      function Os(t, e) {
        Kr(2048, 8, t, e);
      }
      function dg(t) {
        wt.flags |= 4;
        var e = wt.updateQueue;
        if (e === null)
          e = qr(), wt.updateQueue = e, e.events = [t];
        else {
          var l = e.events;
          l === null ? e.events = [t] : l.push(t);
        }
      }
      function ju(t) {
        var e = Ft().memoizedState;
        return dg({ ref: e, nextImpl: t }), function() {
          if ((Nt & 2) !== 0)
            throw Error(s(440));
          return e.impl.apply(void 0, arguments);
        };
      }
      function Ou(t, e) {
        return Kr(4, 2, t, e);
      }
      function Ru(t, e) {
        return Kr(4, 4, t, e);
      }
      function Du(t, e) {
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
      function Bu(t, e, l) {
        l = l != null ? l.concat([t]) : null, Kr(
          4,
          4,
          Du.bind(null, e, t),
          l
        );
      }
      function Rs() {
      }
      function Hu(t, e) {
        var l = Ft();
        e = e === void 0 ? null : e;
        var o = l.memoizedState;
        return e !== null && ks(e, o[1]) ? o[0] : (l.memoizedState = [t, e], t);
      }
      function Uu(t, e) {
        var l = Ft();
        e = e === void 0 ? null : e;
        var o = l.memoizedState;
        if (e !== null && ks(e, o[1]))
          return o[0];
        if (o = t(), Aa) {
          H(!0);
          try {
            t();
          } finally {
            H(!1);
          }
        }
        return l.memoizedState = [o, e], o;
      }
      function Ds(t, e, l) {
        return l === void 0 || (Rn & 1073741824) !== 0 && (Tt & 261930) === 0 ? t.memoizedState = e : (t.memoizedState = l, t = Rd(), wt.lanes |= t, na |= t, l);
      }
      function qu(t, e, l, o) {
        return Le(l, e) ? l : rl.current !== null ? (t = Ds(t, l, o), Le(t, e) || (ee = !0), t) : (Rn & 42) === 0 || (Rn & 1073741824) !== 0 && (Tt & 261930) === 0 ? (ee = !0, t.memoizedState = l) : (t = Rd(), wt.lanes |= t, na |= t, e);
      }
      function Lu(t, e, l, o, f) {
        var m = jn();
        oe(
          m !== 0 && 8 > m ? m : 8
        );
        var _ = mt.T, O = {};
        mt.T = O, Hs(t, !1, e, l);
        try {
          var $ = f(), P = mt.S;
          if (P !== null && P(O, $), $ !== null && typeof $ == "object" && typeof $.then == "function") {
            var at = hs(
              $,
              o
            );
            Rl(
              t,
              e,
              at,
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
          oe(m), _ !== null && O.types !== null && (_.types = O.types), mt.T = _;
        }
      }
      function Gu(t) {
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
      function Bs() {
        return Pt(Ea);
      }
      function Yu() {
        return Ft().memoizedState;
      }
      function Ku() {
        return Ft().memoizedState;
      }
      function fg(t) {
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
      function mg(t, e, l) {
        var o = Be();
        l = {
          lane: o,
          revertLane: 0,
          gesture: null,
          action: l,
          hasEagerState: !1,
          eagerState: null,
          next: null
        }, Vr(t) ? Qu(e, l) : (l = gs(t, e, l, o), l !== null && (Ce(l, t, o), Xu(l, e, o)));
      }
      function Vu(t, e, l) {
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
        if (Vr(t)) Qu(e, f);
        else {
          var m = t.alternate;
          if (t.lanes === 0 && (m === null || m.lanes === 0) && (m = e.lastRenderedReducer, m !== null))
            try {
              var _ = e.lastRenderedState, O = m(_, l);
              if (f.hasEagerState = !0, f.eagerState = O, Le(O, _))
                return Br(t, e, f, 0), Bt === null && Dr(), !1;
            } catch {
            } finally {
            }
          if (l = gs(t, e, f, o), l !== null)
            return Ce(l, t, o), Xu(l, e, o), !0;
        }
        return !1;
      }
      function Hs(t, e, l, o) {
        if (o = {
          lane: 2,
          revertLane: Tl(),
          gesture: null,
          action: o,
          hasEagerState: !1,
          eagerState: null,
          next: null
        }, Vr(t)) {
          if (e) throw Error(s(479));
        } else
          e = gs(
            t,
            l,
            o,
            2
          ), e !== null && Ce(e, t, 2);
      }
      function Vr(t) {
        var e = t.alternate;
        return t === wt || e !== null && e === wt;
      }
      function Qu(t, e) {
        il = vi = !0;
        var l = t.pending;
        l === null ? e.next = e : (e.next = l.next, l.next = e), t.pending = e;
      }
      function Xu(t, e, l) {
        if ((l & 4194048) !== 0) {
          var o = e.lanes;
          o &= t.pendingLanes, l |= o, e.lanes = l, x(t, l);
        }
      }
      function Us(t, e, l, o) {
        e = t.memoizedState, l = l(o, e), l = l == null ? e : po({}, e, l), t.memoizedState = l, t.lanes === 0 && (t.updateQueue.baseState = l);
      }
      function Zu(t, e, l, o, f, m, _) {
        return t = t.stateNode, typeof t.shouldComponentUpdate == "function" ? t.shouldComponentUpdate(o, m, _) : e.prototype && e.prototype.isPureReactComponent ? !va(l, o) || !va(f, m) : !0;
      }
      function Ju(t, e, l, o) {
        t = e.state, typeof e.componentWillReceiveProps == "function" && e.componentWillReceiveProps(l, o), typeof e.UNSAFE_componentWillReceiveProps == "function" && e.UNSAFE_componentWillReceiveProps(l, o), e.state !== t && qo.enqueueReplaceState(e, e.state, null);
      }
      function xa(t, e) {
        var l = e;
        if ("ref" in e) {
          l = {};
          for (var o in e)
            o !== "ref" && (l[o] = e[o]);
        }
        if (t = t.defaultProps) {
          l === e && (l = po({}, l));
          for (var f in t)
            l[f] === void 0 && (l[f] = t[f]);
        }
        return l;
      }
      function Qr(t, e) {
        try {
          var l = t.onUncaughtError;
          l(e.value, { componentStack: e.stack });
        } catch (o) {
          setTimeout(function() {
            throw o;
          });
        }
      }
      function $u(t, e, l) {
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
      function qs(t, e, l) {
        return l = Kn(l), l.tag = 3, l.payload = { element: null }, l.callback = function() {
          Qr(t, e);
        }, l;
      }
      function Wu(t) {
        return t = Kn(t), t.tag = 3, t;
      }
      function Fu(t, e, l, o) {
        var f = l.type.getDerivedStateFromError;
        if (typeof f == "function") {
          var m = o.value;
          t.payload = function() {
            return f(m);
          }, t.callback = function() {
            $u(e, l, o);
          };
        }
        var _ = l.stateNode;
        _ !== null && typeof _.componentDidCatch == "function" && (t.callback = function() {
          $u(e, l, o), typeof f != "function" && (aa === null ? aa = /* @__PURE__ */ new Set([this]) : aa.add(this));
          var O = o.stack;
          this.componentDidCatch(o.value, {
            componentStack: O !== null ? O : ""
          });
        });
      }
      function pg(t, e, l, o, f) {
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
                return We === null ? ti() : l.alternate === null && $t === 0 && ($t = 3), l.flags &= -257, l.flags |= 65536, l.lanes = f, o === gi ? l.flags |= 16384 : (e = l.updateQueue, e === null ? l.updateQueue = /* @__PURE__ */ new Set([o]) : e.add(o), oo(t, o, f)), !1;
              case 22:
                return l.flags |= 65536, o === gi ? l.flags |= 16384 : (e = l.updateQueue, e === null ? (e = {
                  transitions: null,
                  markerInstances: null,
                  retryQueue: /* @__PURE__ */ new Set([o])
                }, l.updateQueue = e) : (l = e.retryQueue, l === null ? e.retryQueue = /* @__PURE__ */ new Set([o]) : l.add(o)), oo(t, o, f)), !1;
            }
            throw Error(s(435, l.tag));
          }
          return oo(t, o, f), ti(), !1;
        }
        if (Ct)
          return e = Ge.current, e !== null ? ((e.flags & 65536) === 0 && (e.flags |= 256), e.flags |= 65536, e.lanes = f, o !== Ao && (t = Error(s(422), { cause: o }), ha(
            q(t, l)
          ))) : (o !== Ao && (e = Error(s(423), {
            cause: o
          }), ha(
            q(e, l)
          )), t = t.current.alternate, t.flags |= 65536, f &= -f, t.lanes |= f, o = q(o, l), f = qs(
            t.stateNode,
            o,
            f
          ), ys(t, f), $t !== 4 && ($t = 2)), !1;
        var m = Error(s(520), { cause: o });
        if (m = q(m, l), Pl === null ? Pl = [m] : Pl.push(m), $t !== 4 && ($t = 2), e === null) return !0;
        o = q(o, l), l = e;
        do {
          switch (l.tag) {
            case 3:
              return l.flags |= 65536, t = f & -f, l.lanes |= t, t = qs(l.stateNode, o, t), ys(l, t), !1;
            case 1:
              if (e = l.type, m = l.stateNode, (l.flags & 128) === 0 && (typeof e.getDerivedStateFromError == "function" || m !== null && typeof m.componentDidCatch == "function" && (aa === null || !aa.has(
                m
              ))))
                return l.flags |= 65536, f &= -f, l.lanes |= f, f = Wu(f), Fu(
                  f,
                  t,
                  l,
                  o
                ), ys(l, f), !1;
          }
          l = l.return;
        } while (l !== null);
        return !1;
      }
      function de(t, e, l, o) {
        e.child = t === null ? Uf(e, null, l, o) : Ma(
          e,
          t.child,
          l,
          o
        );
      }
      function Iu(t, e, l, o, f) {
        l = l.render;
        var m = e.ref;
        if ("ref" in o) {
          var _ = {};
          for (var O in o)
            O !== "ref" && (_[O] = o[O]);
        } else _ = o;
        return wn(e), o = Ss(
          t,
          e,
          l,
          _,
          m,
          f
        ), O = Es(), t !== null && !ee ? (Ns(t, e, f), zn(t, e, f)) : (Ct && O && I(e), e.flags |= 1, de(t, e, o, f), e.child);
      }
      function Pu(t, e, l, o, f) {
        if (t === null) {
          var m = l.type;
          return typeof m == "function" && !co(m) && m.defaultProps === void 0 && l.compare === null ? (e.tag = 15, e.type = m, td(
            t,
            e,
            m,
            o,
            f
          )) : (t = ni(
            l.type,
            null,
            o,
            e,
            e.mode,
            f
          ), t.ref = e.ref, t.return = e, e.child = t);
        }
        if (m = t.child, !Xs(t, f)) {
          var _ = m.memoizedProps;
          if (l = l.compare, l = l !== null ? l : va, l(_, o) && t.ref === e.ref)
            return zn(
              t,
              e,
              f
            );
        }
        return e.flags |= 1, t = Mn(m, o), t.ref = e.ref, t.return = e, e.child = t;
      }
      function td(t, e, l, o, f) {
        if (t !== null) {
          var m = t.memoizedProps;
          if (va(m, o) && t.ref === e.ref)
            if (ee = !1, e.pendingProps = o = m, Xs(t, f))
              (t.flags & 131072) !== 0 && (ee = !0);
            else
              return e.lanes = t.lanes, zn(t, e, f);
        }
        return Ls(
          t,
          e,
          l,
          o,
          f
        );
      }
      function ed(t, e, l, o) {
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
            return nd(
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
            ), m !== null ? uu(e, m) : xs(), du(e);
          else
            return o = e.lanes = 536870912, nd(
              t,
              e,
              m !== null ? m.baseLanes | l : l,
              l,
              o
            );
        } else
          m !== null ? (La(e, m.cachePool), uu(e, m), Xn(), e.memoizedState = null) : (t !== null && La(e, null), xs(), Xn());
        return de(t, e, f, l), e.child;
      }
      function Dl(t, e) {
        return t !== null && t.tag === 22 || e.stateNode !== null || (e.stateNode = {
          _visibility: 1,
          _pendingMarkers: null,
          _retryCache: null,
          _transitions: null
        }), e.sibling;
      }
      function nd(t, e, l, o, f) {
        var m = Cl();
        return m = m === null ? null : {
          parent: An ? Kt._currentValue : Kt._currentValue2,
          pool: m
        }, e.memoizedState = {
          baseLanes: l,
          cachePool: m
        }, t !== null && La(e, null), xs(), du(e), t !== null && fn(t, e, o, !0), e.childLanes = f, null;
      }
      function Xr(t, e) {
        return e = Jr(
          { mode: e.mode, children: e.children },
          t.mode
        ), e.ref = t.ref, t.child = e, e.return = t, e;
      }
      function ad(t, e, l) {
        return Ma(e, t.child, null, l), t = Xr(
          e,
          e.pendingProps
        ), t.flags |= 2, De(e), e.memoizedState = null, t;
      }
      function hg(t, e, l) {
        var o = e.pendingProps, f = (e.flags & 128) !== 0;
        if (e.flags &= -129, t === null) {
          if (Ct) {
            if (o.mode === "hidden")
              return t = Xr(e, o), e.lanes = 536870912, Dl(null, t);
            if (_s(e), (t = Yt) ? (t = B0(
              t,
              Je
            ), t !== null && (e.memoizedState = {
              dehydrated: t,
              treeContext: Fn !== null ? { id: hn, overflow: gn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = tf(t), l.return = e, e.child = l, me = e, Yt = null)) : t = null, t === null) throw bt(e);
            return e.lanes = 536870912, null;
          }
          return Xr(e, o);
        }
        var m = t.memoizedState;
        if (m !== null) {
          var _ = m.dehydrated;
          if (_s(e), f)
            if (e.flags & 256)
              e.flags &= -257, e = ad(
                t,
                e,
                l
              );
            else if (e.memoizedState !== null)
              e.child = t.child, e.flags |= 128, e = null;
            else throw Error(s(558));
          else if (ee || fn(
            t,
            e,
            l,
            !1
          ), f = (l & t.childLanes) !== 0, ee || f) {
            if (o = Bt, o !== null && (_ = z(o, l), _ !== 0 && _ !== m.retryLane))
              throw m.retryLane = _, ya(t, _), Ce(o, t, _), Lo;
            ti(), e = ad(
              t,
              e,
              l
            );
          } else
            t = m.treeContext, xe && (Yt = A0(_), me = e, Ct = !0, Pn = null, Je = !1, t !== null && lt(e, t)), e = Xr(e, o), e.flags |= 4096;
          return e;
        }
        return t = Mn(t.child, {
          mode: o.mode,
          children: o.children
        }), t.ref = e.ref, e.child = t, t.return = e, t;
      }
      function Zr(t, e) {
        var l = e.ref;
        if (l === null)
          t !== null && t.ref !== null && (e.flags |= 4194816);
        else {
          if (typeof l != "function" && typeof l != "object")
            throw Error(s(284));
          (t === null || t.ref !== l) && (e.flags |= 4194816);
        }
      }
      function Ls(t, e, l, o, f) {
        return wn(e), l = Ss(
          t,
          e,
          l,
          o,
          void 0,
          f
        ), o = Es(), t !== null && !ee ? (Ns(t, e, f), zn(t, e, f)) : (Ct && o && I(e), e.flags |= 1, de(t, e, l, f), e.child);
      }
      function ld(t, e, l, o, f, m) {
        return wn(e), e.updateQueue = null, l = mu(
          e,
          o,
          l,
          f
        ), fu(t), o = Es(), t !== null && !ee ? (Ns(t, e, m), zn(t, e, m)) : (Ct && o && I(e), e.flags |= 1, de(t, e, l, m), e.child);
      }
      function rd(t, e, l, o, f) {
        if (wn(e), e.stateNode === null) {
          var m = Wa, _ = l.contextType;
          typeof _ == "object" && _ !== null && (m = Pt(_)), m = new l(o, m), e.memoizedState = m.state !== null && m.state !== void 0 ? m.state : null, m.updater = qo, e.stateNode = m, m._reactInternals = e, m = e.stateNode, m.props = o, m.state = e.memoizedState, m.refs = {}, bs(e), _ = l.contextType, m.context = typeof _ == "object" && _ !== null ? Pt(_) : Wa, m.state = e.memoizedState, _ = l.getDerivedStateFromProps, typeof _ == "function" && (Us(
            e,
            l,
            _,
            o
          ), m.state = e.memoizedState), typeof l.getDerivedStateFromProps == "function" || typeof m.getSnapshotBeforeUpdate == "function" || typeof m.UNSAFE_componentWillMount != "function" && typeof m.componentWillMount != "function" || (_ = m.state, typeof m.componentWillMount == "function" && m.componentWillMount(), typeof m.UNSAFE_componentWillMount == "function" && m.UNSAFE_componentWillMount(), _ !== m.state && qo.enqueueReplaceState(
            m,
            m.state,
            null
          ), jl(e, o, m, f), Al(), m.state = e.memoizedState), typeof m.componentDidMount == "function" && (e.flags |= 4194308), o = !0;
        } else if (t === null) {
          m = e.stateNode;
          var O = e.memoizedProps, $ = xa(l, O);
          m.props = $;
          var P = m.context, at = l.contextType;
          _ = Wa, typeof at == "object" && at !== null && (_ = Pt(at));
          var et = l.getDerivedStateFromProps;
          at = typeof et == "function" || typeof m.getSnapshotBeforeUpdate == "function", O = e.pendingProps !== O, at || typeof m.UNSAFE_componentWillReceiveProps != "function" && typeof m.componentWillReceiveProps != "function" || (O || P !== _) && Ju(
            e,
            m,
            o,
            _
          ), ta = !1;
          var st = e.memoizedState;
          m.state = st, jl(e, o, m, f), Al(), P = e.memoizedState, O || st !== P || ta ? (typeof et == "function" && (Us(
            e,
            l,
            et,
            o
          ), P = e.memoizedState), ($ = ta || Zu(
            e,
            l,
            $,
            o,
            st,
            P,
            _
          )) ? (at || typeof m.UNSAFE_componentWillMount != "function" && typeof m.componentWillMount != "function" || (typeof m.componentWillMount == "function" && m.componentWillMount(), typeof m.UNSAFE_componentWillMount == "function" && m.UNSAFE_componentWillMount()), typeof m.componentDidMount == "function" && (e.flags |= 4194308)) : (typeof m.componentDidMount == "function" && (e.flags |= 4194308), e.memoizedProps = o, e.memoizedState = P), m.props = o, m.state = P, m.context = _, o = $) : (typeof m.componentDidMount == "function" && (e.flags |= 4194308), o = !1);
        } else {
          m = e.stateNode, vs(t, e), _ = e.memoizedProps, at = xa(l, _), m.props = at, et = e.pendingProps, st = m.context, P = l.contextType, $ = Wa, typeof P == "object" && P !== null && ($ = Pt(P)), O = l.getDerivedStateFromProps, (P = typeof O == "function" || typeof m.getSnapshotBeforeUpdate == "function") || typeof m.UNSAFE_componentWillReceiveProps != "function" && typeof m.componentWillReceiveProps != "function" || (_ !== et || st !== $) && Ju(
            e,
            m,
            o,
            $
          ), ta = !1, st = e.memoizedState, m.state = st, jl(e, o, m, f), Al();
          var xt = e.memoizedState;
          _ !== et || st !== xt || ta || t !== null && t.dependencies !== null && qa(t.dependencies) ? (typeof O == "function" && (Us(
            e,
            l,
            O,
            o
          ), xt = e.memoizedState), (at = ta || Zu(
            e,
            l,
            at,
            o,
            st,
            xt,
            $
          ) || t !== null && t.dependencies !== null && qa(t.dependencies)) ? (P || typeof m.UNSAFE_componentWillUpdate != "function" && typeof m.componentWillUpdate != "function" || (typeof m.componentWillUpdate == "function" && m.componentWillUpdate(o, xt, $), typeof m.UNSAFE_componentWillUpdate == "function" && m.UNSAFE_componentWillUpdate(
            o,
            xt,
            $
          )), typeof m.componentDidUpdate == "function" && (e.flags |= 4), typeof m.getSnapshotBeforeUpdate == "function" && (e.flags |= 1024)) : (typeof m.componentDidUpdate != "function" || _ === t.memoizedProps && st === t.memoizedState || (e.flags |= 4), typeof m.getSnapshotBeforeUpdate != "function" || _ === t.memoizedProps && st === t.memoizedState || (e.flags |= 1024), e.memoizedProps = o, e.memoizedState = xt), m.props = o, m.state = xt, m.context = $, o = at) : (typeof m.componentDidUpdate != "function" || _ === t.memoizedProps && st === t.memoizedState || (e.flags |= 4), typeof m.getSnapshotBeforeUpdate != "function" || _ === t.memoizedProps && st === t.memoizedState || (e.flags |= 1024), o = !1);
        }
        return m = o, Zr(t, e), o = (e.flags & 128) !== 0, m || o ? (m = e.stateNode, l = o && typeof l.getDerivedStateFromError != "function" ? null : m.render(), e.flags |= 1, t !== null && o ? (e.child = Ma(
          e,
          t.child,
          null,
          f
        ), e.child = Ma(
          e,
          null,
          l,
          f
        )) : de(t, e, l, f), e.memoizedState = m.state, t = e.child) : t = zn(
          t,
          e,
          f
        ), t;
      }
      function id(t, e, l, o) {
        return ze(), e.flags |= 256, de(t, e, l, o), e.child;
      }
      function Gs(t) {
        return { baseLanes: t, cachePool: Or() };
      }
      function Ys(t, e, l) {
        return t = t !== null ? t.childLanes & ~l : 0, e && (t |= Ke), t;
      }
      function sd(t, e, l) {
        var o = e.pendingProps, f = !1, m = (e.flags & 128) !== 0, _;
        if ((_ = m) || (_ = t !== null && t.memoizedState === null ? !1 : (It.current & 2) !== 0), _ && (f = !0, e.flags &= -129), _ = (e.flags & 32) !== 0, e.flags &= -33, t === null) {
          if (Ct) {
            if (f ? Qn(e) : Xn(), (t = Yt) ? (t = H0(
              t,
              Je
            ), t !== null && (e.memoizedState = {
              dehydrated: t,
              treeContext: Fn !== null ? { id: hn, overflow: gn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = tf(t), l.return = e, e.child = l, me = e, Yt = null)) : t = null, t === null) throw bt(e);
            return So(t) ? e.lanes = 32 : e.lanes = 536870912, null;
          }
          var O = o.children;
          return o = o.fallback, f ? (Xn(), f = e.mode, O = Jr(
            { mode: "hidden", children: O },
            f
          ), o = ka(
            o,
            f,
            l,
            null
          ), O.return = e, o.return = e, O.sibling = o, e.child = O, o = e.child, o.memoizedState = Gs(l), o.childLanes = Ys(
            t,
            _,
            l
          ), e.memoizedState = Go, Dl(null, o)) : (Qn(e), Ks(e, O));
        }
        var $ = t.memoizedState;
        if ($ !== null && (O = $.dehydrated, O !== null)) {
          if (m)
            e.flags & 256 ? (Qn(e), e.flags &= -257, e = Vs(
              t,
              e,
              l
            )) : e.memoizedState !== null ? (Xn(), e.child = t.child, e.flags |= 128, e = null) : (Xn(), O = o.fallback, f = e.mode, o = Jr(
              { mode: "visible", children: o.children },
              f
            ), O = ka(
              O,
              f,
              l,
              null
            ), O.flags |= 2, o.return = e, O.return = e, o.sibling = O, e.child = o, Ma(
              e,
              t.child,
              null,
              l
            ), o = e.child, o.memoizedState = Gs(l), o.childLanes = Ys(
              t,
              _,
              l
            ), e.memoizedState = Go, e = Dl(null, o));
          else if (Qn(e), So(O))
            _ = S0(O).digest, o = Error(s(419)), o.stack = "", o.digest = _, ha({ value: o, source: null, stack: null }), e = Vs(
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
            ), o !== 0 && o !== $.retryLane))
              throw $.retryLane = o, ya(t, o), Ce(_, t, o), Lo;
            ko(O) || ti(), e = Vs(
              t,
              e,
              l
            );
          } else
            ko(O) ? (e.flags |= 192, e.child = t.child, e = null) : (t = $.treeContext, xe && (Yt = j0(
              O
            ), me = e, Ct = !0, Pn = null, Je = !1, t !== null && lt(e, t)), e = Ks(
              e,
              o.children
            ), e.flags |= 4096);
          return e;
        }
        return f ? (Xn(), O = o.fallback, f = e.mode, $ = t.child, m = $.sibling, o = Mn($, {
          mode: "hidden",
          children: o.children
        }), o.subtreeFlags = $.subtreeFlags & 65011712, m !== null ? O = Mn(
          m,
          O
        ) : (O = ka(
          O,
          f,
          l,
          null
        ), O.flags |= 2), O.return = e, o.return = e, o.sibling = O, e.child = o, Dl(null, o), o = e.child, O = t.child.memoizedState, O === null ? O = Gs(l) : (f = O.cachePool, f !== null ? ($ = An ? Kt._currentValue : Kt._currentValue2, f = f.parent !== $ ? { parent: $, pool: $ } : f) : f = Or(), O = {
          baseLanes: O.baseLanes | l,
          cachePool: f
        }), o.memoizedState = O, o.childLanes = Ys(
          t,
          _,
          l
        ), e.memoizedState = Go, Dl(t.child, o)) : (Qn(e), l = t.child, t = l.sibling, l = Mn(l, {
          mode: "visible",
          children: o.children
        }), l.return = e, l.sibling = null, t !== null && (_ = e.deletions, _ === null ? (e.deletions = [t], e.flags |= 16) : _.push(t)), e.child = l, e.memoizedState = null, l);
      }
      function Ks(t, e) {
        return e = Jr(
          { mode: "visible", children: e },
          t.mode
        ), e.return = t, t.child = e;
      }
      function Jr(t, e) {
        return t = r(22, t, null, e), t.lanes = 0, t;
      }
      function Vs(t, e, l) {
        return Ma(e, t.child, null, l), t = Ks(
          e,
          e.pendingProps.children
        ), t.flags |= 2, e.memoizedState = null, t;
      }
      function od(t, e, l) {
        t.lanes |= e;
        var o = t.alternate;
        o !== null && (o.lanes |= e), qt(t.return, e, l);
      }
      function Qs(t, e, l, o, f, m) {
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
      function cd(t, e, l) {
        var o = e.pendingProps, f = o.revealOrder, m = o.tail;
        o = o.children;
        var _ = It.current, O = (_ & 2) !== 0;
        if (O ? (_ = _ & 1 | 2, e.flags |= 128) : _ &= 1, N(It, _), de(t, e, o, l), o = Ct ? Xl : 0, !O && t !== null && (t.flags & 128) !== 0)
          t: for (t = e.child; t !== null; ) {
            if (t.tag === 13)
              t.memoizedState !== null && od(t, l, e);
            else if (t.tag === 19)
              od(t, l, e);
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
              t = l.alternate, t !== null && Ur(t) === null && (f = l), l = l.sibling;
            l = f, l === null ? (f = e.child, e.child = null) : (f = l.sibling, l.sibling = null), Qs(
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
              if (t = f.alternate, t !== null && Ur(t) === null) {
                e.child = f;
                break;
              }
              t = f.sibling, f.sibling = l, l = f, f = t;
            }
            Qs(
              e,
              !0,
              l,
              null,
              m,
              o
            );
            break;
          case "together":
            Qs(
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
          throw Error(s(153));
        if (e.child !== null) {
          for (t = e.child, l = Mn(t, t.pendingProps), e.child = l, l.return = e; t.sibling !== null; )
            t = t.sibling, l = l.sibling = Mn(t, t.pendingProps), l.return = e;
          l.sibling = null;
        }
        return e.child;
      }
      function Xs(t, e) {
        return (t.lanes & e) !== 0 ? !0 : (t = t.dependencies, !!(t !== null && qa(t)));
      }
      function gg(t, e, l) {
        switch (e.tag) {
          case 3:
            rt(
              e,
              e.stateNode.containerInfo
            ), dn(e, Kt, t.memoizedState.cache), ze();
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
            dn(
              e,
              e.type,
              e.memoizedProps.value
            );
            break;
          case 31:
            if (e.memoizedState !== null)
              return e.flags |= 128, _s(e), null;
            break;
          case 13:
            var o = e.memoizedState;
            if (o !== null)
              return o.dehydrated !== null ? (Qn(e), e.flags |= 128, null) : (l & e.child.childLanes) !== 0 ? sd(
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
                return cd(
                  t,
                  e,
                  l
                );
              e.flags |= 128;
            }
            if (f = e.memoizedState, f !== null && (f.rendering = null, f.tail = null, f.lastEffect = null), N(It, It.current), o) break;
            return null;
          case 22:
            return e.lanes = 0, ed(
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
      function ud(t, e, l) {
        if (t !== null)
          if (t.memoizedProps !== e.pendingProps)
            ee = !0;
          else {
            if (!Xs(t, l) && (e.flags & 128) === 0)
              return ee = !1, gg(
                t,
                e,
                l
              );
            ee = (t.flags & 131072) !== 0;
          }
        else
          ee = !1, Ct && (e.flags & 1048576) !== 0 && A(e, Xl, e.index);
        switch (e.lanes = 0, e.tag) {
          case 16:
            t: {
              var o = e.pendingProps;
              if (t = vt(e.elementType), e.type = t, typeof t == "function")
                co(t) ? (o = xa(t, o), e.tag = 1, e = rd(
                  null,
                  e,
                  t,
                  o,
                  l
                )) : (e.tag = 0, e = Ls(
                  null,
                  e,
                  t,
                  o,
                  l
                ));
              else {
                if (t != null) {
                  var f = t.$$typeof;
                  if (f === go) {
                    e.tag = 11, e = Iu(
                      null,
                      e,
                      t,
                      o,
                      l
                    );
                    break t;
                  } else if (f === yo) {
                    e.tag = 14, e = Pu(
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
            return Ls(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 1:
            return o = e.type, f = xa(
              o,
              e.pendingProps
            ), rd(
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
              ), t === null) throw Error(s(387));
              var m = e.pendingProps;
              f = e.memoizedState, o = f.element, vs(t, e), jl(e, m, null, l);
              var _ = e.memoizedState;
              if (m = _.cache, dn(e, Kt, m), m !== f.cache && zl(
                e,
                [Kt],
                l,
                !0
              ), Al(), m = _.element, xe && f.isDehydrated)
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
                  o = q(
                    Error(s(424)),
                    e
                  ), ha(o), e = id(
                    t,
                    e,
                    m,
                    l
                  );
                  break t;
                } else
                  for (xe && (Yt = M0(
                    e.stateNode.containerInfo
                  ), me = e, Ct = !0, Pn = null, Je = !0), l = Uf(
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
                de(t, e, m, l);
              }
              e = e.child;
            }
            return e;
          case 26:
            if (ln)
              return Zr(t, e), t === null ? (l = Sf(
                e.type,
                null,
                e.pendingProps,
                null
              )) ? e.memoizedState = l : Ct || (e.stateNode = ab(
                e.type,
                e.pendingProps,
                In.current,
                e
              )) : e.memoizedState = Sf(
                e.type,
                t.memoizedProps,
                e.pendingProps,
                t.memoizedState
              ), null;
          case 27:
            if (le)
              return St(e), t === null && le && Ct && (o = e.stateNode = Mf(
                e.type,
                e.pendingProps,
                In.current,
                fe.current,
                !1
              ), me = e, Je = !0, Yt = O0(
                e.type,
                o,
                Yt
              )), de(
                t,
                e,
                e.pendingProps.children,
                l
              ), Zr(t, e), t === null && (e.flags |= 4194304), e.child;
          case 5:
            return t === null && Ct && (tb(
              e.type,
              e.pendingProps,
              fe.current
            ), (f = o = Yt) && (o = R0(
              o,
              e.type,
              e.pendingProps,
              Je
            ), o !== null ? (e.stateNode = o, me = e, Yt = C0(o), Je = !1, f = !0) : f = !1), f || bt(e)), St(e), f = e.type, m = e.pendingProps, _ = t !== null ? t.memoizedProps : null, o = m.children, ri(f, m) ? o = null : _ !== null && ri(f, _) && (e.flags |= 32), e.memoizedState !== null && (f = Ss(
              t,
              e,
              og,
              null,
              null,
              l
            ), An ? Ea._currentValue = f : Ea._currentValue2 = f), Zr(t, e), de(t, e, o, l), e.child;
          case 6:
            return t === null && Ct && (eb(
              e.pendingProps,
              fe.current
            ), (t = l = Yt) && (l = D0(
              l,
              e.pendingProps,
              Je
            ), l !== null ? (e.stateNode = l, me = e, Yt = null, t = !0) : t = !1), t || bt(e)), null;
          case 13:
            return sd(t, e, l);
          case 4:
            return rt(
              e,
              e.stateNode.containerInfo
            ), o = e.pendingProps, t === null ? e.child = Ma(
              e,
              null,
              o,
              l
            ) : de(t, e, o, l), e.child;
          case 11:
            return Iu(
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
            return o = e.pendingProps, dn(e, e.type, o.value), de(
              t,
              e,
              o.children,
              l
            ), e.child;
          case 9:
            return f = e.type._context, o = e.pendingProps.children, wn(e), f = Pt(f), o = o(f), e.flags |= 1, de(t, e, o, l), e.child;
          case 14:
            return Pu(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 15:
            return td(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 19:
            return cd(
              t,
              e,
              l
            );
          case 31:
            return hg(t, e, l);
          case 22:
            return ed(
              t,
              e,
              l,
              e.pendingProps
            );
          case 24:
            return wn(e), o = Pt(Kt), t === null ? (f = Cl(), f === null && (f = Bt, m = _n(), f.pooledCache = m, m.refCount++, m !== null && (f.pooledCacheLanes |= l), f = m), e.memoizedState = {
              parent: o,
              cache: f
            }, bs(e), dn(e, Kt, f)) : ((t.lanes & l) !== 0 && (vs(t, e), jl(e, null, null, l), Al()), f = t.memoizedState, m = e.memoizedState, f.parent !== o ? (f = { parent: o, cache: o }, e.memoizedState = f, e.lanes === 0 && (e.memoizedState = e.updateQueue.baseState = f), dn(e, Kt, o)) : (o = m.cache, dn(e, Kt, o), o !== f.cache && zl(
              e,
              [Kt],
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
      function en(t) {
        t.flags |= 4;
      }
      function $r(t) {
        pn && (t.flags |= 8);
      }
      function dd(t, e) {
        if (t !== null && t.child === e.child) return !1;
        if ((e.flags & 16) !== 0) return !0;
        for (t = e.child; t !== null; ) {
          if ((t.flags & 8218) !== 0 || (t.subtreeFlags & 8218) !== 0)
            return !0;
          t = t.sibling;
        }
        return !1;
      }
      function Zs(t, e, l, o) {
        if (ye)
          for (l = e.child; l !== null; ) {
            if (l.tag === 5 || l.tag === 6)
              wo(t, l.stateNode);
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
              l && o && (m = yf(
                m,
                f.type,
                f.memoizedProps
              )), wo(t, m);
            } else if (f.tag === 6)
              m = f.stateNode, l && o && (m = xf(
                m,
                f.memoizedProps
              )), wo(t, m);
            else if (f.tag !== 4) {
              if (f.tag === 22 && f.memoizedState !== null)
                m = f.child, m !== null && (m.return = f), Zs(t, f, !0, !0);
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
      function fd(t, e, l, o) {
        var f = !1;
        if (pn)
          for (var m = e.child; m !== null; ) {
            if (m.tag === 5) {
              var _ = m.stateNode;
              l && o && (_ = yf(
                _,
                m.type,
                m.memoizedProps
              )), bf(t, _);
            } else if (m.tag === 6)
              _ = m.stateNode, l && o && (_ = xf(
                _,
                m.memoizedProps
              )), bf(t, _);
            else if (m.tag !== 4) {
              if (m.tag === 22 && m.memoizedState !== null)
                f = m.child, f !== null && (f.return = m), fd(t, m, !0, !0), f = !0;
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
      function md(t, e) {
        if (pn && dd(t, e)) {
          t = e.stateNode;
          var l = t.containerInfo, o = gf();
          fd(o, e, !1, !1), t.pendingChildren = o, en(e), k0(l, o);
        }
      }
      function Js(t, e, l, o) {
        if (ye)
          t.memoizedProps !== o && en(e);
        else if (pn) {
          var f = t.stateNode, m = t.memoizedProps;
          if ((t = dd(t, e)) || m !== o) {
            var _ = fe.current;
            m = _0(
              f,
              l,
              m,
              o,
              !t,
              null
            ), m === f ? e.stateNode = f : ($r(e), df(
              m,
              l,
              o,
              _
            ) && en(e), e.stateNode = m, t && Zs(m, e, !1, !1));
          } else e.stateNode = f;
        }
      }
      function $s(t, e, l, o, f) {
        if ((t.mode & 32) !== 0 && (l === null ? $g(e, o) : Wg(e, l, o))) {
          if (t.flags |= 16777216, (f & 335544128) === f || _o(e, o))
            if (mf(t.stateNode, e, o))
              t.flags |= 8192;
            else if (qd()) t.flags |= 8192;
            else
              throw Ca = gi, Do;
        } else t.flags &= -16777217;
      }
      function pd(t, e) {
        if (rb(e)) {
          if (t.flags |= 16777216, !Cf(e))
            if (qd()) t.flags |= 8192;
            else
              throw Ca = gi, Do;
        } else t.flags &= -16777217;
      }
      function Wr(t, e) {
        e !== null && (t.flags |= 4), t.flags & 16384 && (e = t.tag !== 22 ? K() : 536870912, t.lanes |= e, ul |= e);
      }
      function Bl(t, e) {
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
          for (var f = t.child; f !== null; )
            l |= f.lanes | f.childLanes, o |= f.subtreeFlags & 65011712, o |= f.flags & 65011712, f.return = t, f = f.sibling;
        else
          for (f = t.child; f !== null; )
            l |= f.lanes | f.childLanes, o |= f.subtreeFlags, o |= f.flags, f.return = t, f = f.sibling;
        return t.subtreeFlags |= o, t.childLanes = l, e;
      }
      function bg(t, e, l) {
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
            return l = e.stateNode, o = null, t !== null && (o = t.memoizedState.cache), e.memoizedState.cache !== o && (e.flags |= 2048), Pe(Kt), ft(), l.pendingContext && (l.context = l.pendingContext, l.pendingContext = null), (t === null || t.child === null) && (Ne(e) ? en(e) : t === null || t.memoizedState.isDehydrated && (e.flags & 256) === 0 || (e.flags |= 1024, Oe())), md(t, e), Ht(e), null;
          case 26:
            if (ln) {
              var f = e.type, m = e.memoizedState;
              return t === null ? (en(e), m !== null ? (Ht(e), pd(
                e,
                m
              )) : (Ht(e), $s(
                e,
                f,
                null,
                o,
                l
              ))) : m ? m !== t.memoizedState ? (en(e), Ht(e), pd(
                e,
                m
              )) : (Ht(e), e.flags &= -16777217) : (m = t.memoizedProps, ye ? m !== o && en(e) : Js(
                t,
                e,
                f,
                o
              ), Ht(e), $s(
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
                ye ? t.memoizedProps !== o && en(e) : Js(t, e, f, o);
              else {
                if (!o) {
                  if (e.stateNode === null)
                    throw Error(s(166));
                  return Ht(e), null;
                }
                t = fe.current, Ne(e) ? cn(e, t) : (t = Mf(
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
              Js(t, e, f, o);
            else {
              if (!o) {
                if (e.stateNode === null)
                  throw Error(s(166));
                return Ht(e), null;
              }
              if (m = fe.current, Ne(e))
                cn(e, m), J0(
                  e.stateNode,
                  f,
                  o,
                  m
                ) && (e.flags |= 64);
              else {
                var _ = Gg(
                  f,
                  o,
                  In.current,
                  m,
                  e
                );
                $r(e), Zs(_, e, !1, !1), e.stateNode = _, df(
                  _,
                  f,
                  o,
                  m
                ) && en(e);
              }
            }
            return Ht(e), $s(
              e,
              e.type,
              t === null ? null : t.memoizedProps,
              e.pendingProps,
              l
            ), null;
          case 6:
            if (t && e.stateNode != null)
              l = t.memoizedProps, ye ? l !== o && en(e) : pn && (l !== o ? (t = In.current, l = fe.current, $r(e), e.stateNode = ff(
                o,
                t,
                l,
                e
              )) : e.stateNode = t.stateNode);
            else {
              if (typeof o != "string" && e.stateNode === null)
                throw Error(s(166));
              if (t = In.current, l = fe.current, Ne(e)) {
                if (!xe) throw Error(s(176));
                if (t = e.stateNode, l = e.memoizedProps, o = null, f = me, f !== null)
                  switch (f.tag) {
                    case 27:
                    case 5:
                      o = f.memoizedProps;
                  }
                q0(
                  t,
                  l,
                  e,
                  o
                ) || bt(e, !0);
              } else
                $r(e), e.stateNode = ff(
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
                  if (!o) throw Error(s(318));
                  if (!xe) throw Error(s(556));
                  if (t = e.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(s(557));
                  L0(t, e);
                } else
                  ze(), (e.flags & 128) === 0 && (e.memoizedState = null), e.flags |= 4;
                Ht(e), t = !1;
              } else
                l = Oe(), t !== null && t.memoizedState !== null && (t.memoizedState.hydrationErrors = l), t = !0;
              if (!t)
                return e.flags & 256 ? (De(e), e) : (De(e), null);
              if ((e.flags & 128) !== 0)
                throw Error(s(558));
            }
            return Ht(e), null;
          case 13:
            if (o = e.memoizedState, t === null || t.memoizedState !== null && t.memoizedState.dehydrated !== null) {
              if (f = Ne(e), o !== null && o.dehydrated !== null) {
                if (t === null) {
                  if (!f) throw Error(s(318));
                  if (!xe) throw Error(s(344));
                  if (f = e.memoizedState, f = f !== null ? f.dehydrated : null, !f) throw Error(s(317));
                  G0(f, e);
                } else
                  ze(), (e.flags & 128) === 0 && (e.memoizedState = null), e.flags |= 4;
                Ht(e), f = !1;
              } else
                f = Oe(), t !== null && t.memoizedState !== null && (t.memoizedState.hydrationErrors = f), f = !0;
              if (!f)
                return e.flags & 256 ? (De(e), e) : (De(e), null);
            }
            return De(e), (e.flags & 128) !== 0 ? (e.lanes = l, e) : (l = o !== null, t = t !== null && t.memoizedState !== null, l && (o = e.child, f = null, o.alternate !== null && o.alternate.memoizedState !== null && o.alternate.memoizedState.cachePool !== null && (f = o.alternate.memoizedState.cachePool.pool), m = null, o.memoizedState !== null && o.memoizedState.cachePool !== null && (m = o.memoizedState.cachePool.pool), m !== f && (o.flags |= 2048)), l !== t && l && (e.child.flags |= 8192), Wr(e, e.updateQueue), Ht(e), null);
          case 4:
            return ft(), md(t, e), t === null && Qg(e.stateNode.containerInfo), Ht(e), null;
          case 10:
            return Pe(e.type), Ht(e), null;
          case 19:
            if (k(It), o = e.memoizedState, o === null) return Ht(e), null;
            if (f = (e.flags & 128) !== 0, m = o.rendering, m === null)
              if (f) Bl(o, !1);
              else {
                if ($t !== 0 || t !== null && (t.flags & 128) !== 0)
                  for (t = e.child; t !== null; ) {
                    if (m = Ur(t), m !== null) {
                      for (e.flags |= 128, Bl(o, !1), t = m.updateQueue, e.updateQueue = t, Wr(e, t), e.subtreeFlags = 0, t = l, l = e.child; l !== null; )
                        Pd(l, t), l = l.sibling;
                      return N(
                        It,
                        It.current & 1 | 2
                      ), Ct && Y(e, o.treeForkCount), e.child;
                    }
                    t = t.sibling;
                  }
                o.tail !== null && Me() > tr && (e.flags |= 128, f = !0, Bl(o, !1), e.lanes = 4194304);
              }
            else {
              if (!f)
                if (t = Ur(m), t !== null) {
                  if (e.flags |= 128, f = !0, t = t.updateQueue, e.updateQueue = t, Wr(e, t), Bl(o, !0), o.tail === null && o.tailMode === "hidden" && !m.alternate && !Ct)
                    return Ht(e), null;
                } else
                  2 * Me() - o.renderingStartTime > tr && l !== 536870912 && (e.flags |= 128, f = !0, Bl(o, !1), e.lanes = 4194304);
              o.isBackwards ? (m.sibling = e.child, e.child = m) : (t = o.last, t !== null ? t.sibling = m : e.child = m, o.last = m);
            }
            return o.tail !== null ? (t = o.tail, o.rendering = t, o.tail = t.sibling, o.renderingStartTime = Me(), t.sibling = null, l = It.current, N(
              It,
              f ? l & 1 | 2 : l & 1
            ), Ct && Y(e, o.treeForkCount), t) : (Ht(e), null);
          case 22:
          case 23:
            return De(e), ws(), o = e.memoizedState !== null, t !== null ? t.memoizedState !== null !== o && (e.flags |= 8192) : o && (e.flags |= 8192), o ? (l & 536870912) !== 0 && (e.flags & 128) === 0 && (Ht(e), e.subtreeFlags & 6 && (e.flags |= 8192)) : Ht(e), l = e.updateQueue, l !== null && Wr(e, l.retryQueue), l = null, t !== null && t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), o = null, e.memoizedState !== null && e.memoizedState.cachePool !== null && (o = e.memoizedState.cachePool.pool), o !== l && (e.flags |= 2048), t !== null && k(Ta), null;
          case 24:
            return l = null, t !== null && (l = t.memoizedState.cache), e.memoizedState.cache !== l && (e.flags |= 2048), Pe(Kt), Ht(e), null;
          case 25:
            return null;
          case 30:
            return null;
        }
        throw Error(s(156, e.tag));
      }
      function vg(t, e) {
        switch (tt(e), e.tag) {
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
                throw Error(s(340));
              ze();
            }
            return t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 13:
            if (De(e), t = e.memoizedState, t !== null && t.dehydrated !== null) {
              if (e.alternate === null)
                throw Error(s(340));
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
            return De(e), ws(), t !== null && k(Ta), t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 24:
            return Pe(Kt), null;
          case 25:
            return null;
          default:
            return null;
        }
      }
      function hd(t, e) {
        switch (tt(e), e.tag) {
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
            De(e), ws(), t !== null && k(Ta);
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
          At(e, e.return, O);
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
                  var $ = l, P = O;
                  try {
                    P();
                  } catch (at) {
                    At(
                      f,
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
          At(e, e.return, at);
        }
      }
      function gd(t) {
        var e = t.updateQueue;
        if (e !== null) {
          var l = t.stateNode;
          try {
            cu(e, l);
          } catch (o) {
            At(t, t.return, o);
          }
        }
      }
      function bd(t, e, l) {
        l.props = xa(
          t.type,
          t.memoizedProps
        ), l.state = t.memoizedState;
        try {
          l.componentWillUnmount();
        } catch (o) {
          At(t, e, o);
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
          At(t, e, f);
        }
      }
      function mn(t, e) {
        var l = t.ref, o = t.refCleanup;
        if (l !== null)
          if (typeof o == "function")
            try {
              o();
            } catch (f) {
              At(t, e, f);
            } finally {
              t.refCleanup = null, t = t.alternate, t != null && (t.refCleanup = null);
            }
          else if (typeof l == "function")
            try {
              l(null);
            } catch (f) {
              At(t, e, f);
            }
          else l.current = null;
      }
      function vd(t) {
        var e = t.type, l = t.memoizedProps, o = t.stateNode;
        try {
          d0(o, e, l, t);
        } catch (f) {
          At(t, t.return, f);
        }
      }
      function Ws(t, e, l) {
        try {
          f0(
            t.stateNode,
            t.type,
            l,
            e,
            t
          );
        } catch (o) {
          At(t, t.return, o);
        }
      }
      function yd(t) {
        return t.tag === 5 || t.tag === 3 || (ln ? t.tag === 26 : !1) || (le ? t.tag === 27 && Ja(t.type) : !1) || t.tag === 4;
      }
      function Fs(t) {
        t: for (; ; ) {
          for (; t.sibling === null; ) {
            if (t.return === null || yd(t.return)) return null;
            t = t.return;
          }
          for (t.sibling.return = t.return, t = t.sibling; t.tag !== 5 && t.tag !== 6 && t.tag !== 18; ) {
            if (le && t.tag === 27 && Ja(t.type) || t.flags & 2 || t.child === null || t.tag === 4) continue t;
            t.child.return = t, t = t.child;
          }
          if (!(t.flags & 2)) return t.stateNode;
        }
      }
      function Is(t, e, l) {
        var o = t.tag;
        if (o === 5 || o === 6)
          t = t.stateNode, e ? p0(l, t, e) : c0(l, t);
        else if (o !== 4 && (le && o === 27 && Ja(t.type) && (l = t.stateNode, e = null), t = t.child, t !== null))
          for (Is(t, e, l), t = t.sibling; t !== null; )
            Is(t, e, l), t = t.sibling;
      }
      function Fr(t, e, l) {
        var o = t.tag;
        if (o === 5 || o === 6)
          t = t.stateNode, e ? m0(l, t, e) : o0(l, t);
        else if (o !== 4 && (le && o === 27 && Ja(t.type) && (l = t.stateNode), t = t.child, t !== null))
          for (Fr(t, e, l), t = t.sibling; t !== null; )
            Fr(t, e, l), t = t.sibling;
      }
      function xd(t, e, l) {
        t = t.containerInfo;
        try {
          vf(t, l);
        } catch (o) {
          At(e, e.return, o);
        }
      }
      function wd(t) {
        var e = t.stateNode, l = t.memoizedProps;
        try {
          sb(
            t.type,
            l,
            e,
            t
          );
        } catch (o) {
          At(t, t.return, o);
        }
      }
      function yg(t, e) {
        for (qg(t.containerInfo), ce = e; ce !== null; )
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
                      var _ = xa(
                        o.type,
                        f
                      );
                      e = m.getSnapshotBeforeUpdate(
                        _,
                        l
                      ), m.__reactInternalSnapshotBeforeUpdate = e;
                    } catch (O) {
                      At(o, o.return, O);
                    }
                  }
                  break;
                case 3:
                  (e & 1024) !== 0 && ye && w0(t.stateNode.containerInfo);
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
      function _d(t, e, l) {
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
                  At(l, l.return, _);
                }
              else {
                var f = xa(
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
                  At(
                    l,
                    l.return,
                    _
                  );
                }
              }
            o & 64 && gd(l), o & 512 && Ul(l, l.return);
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
                cu(o, t);
              } catch (_) {
                At(l, l.return, _);
              }
            }
            break;
          case 27:
            le && e === null && o & 4 && wd(l);
          case 26:
          case 5:
            if (Tn(t, l), e === null) {
              if (o & 4) vd(l);
              else if (o & 64) {
                t = l.type, e = l.memoizedProps, f = l.stateNode;
                try {
                  V0(
                    f,
                    t,
                    e,
                    l
                  );
                } catch (_) {
                  At(l, l.return, _);
                }
              }
            }
            o & 512 && Ul(l, l.return);
            break;
          case 12:
            Tn(t, l);
            break;
          case 31:
            Tn(t, l), o & 4 && Sd(t, l);
            break;
          case 13:
            Tn(t, l), o & 4 && Ed(t, l), o & 64 && (o = l.memoizedState, o !== null && (o = o.dehydrated, o !== null && (l = Ng.bind(
              null,
              l
            ), E0(o, l))));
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
      function kd(t) {
        var e = t.alternate;
        e !== null && (t.alternate = null, kd(e)), t.child = null, t.deletions = null, t.sibling = null, t.tag === 5 && (e = t.stateNode, e !== null && Jg(e)), t.stateNode = null, t.return = null, t.dependencies = null, t.memoizedProps = null, t.memoizedState = null, t.pendingProps = null, t.stateNode = null, t.updateQueue = null;
      }
      function nn(t, e, l) {
        for (l = l.child; l !== null; )
          Ps(
            t,
            e,
            l
          ), l = l.sibling;
      }
      function Ps(t, e, l) {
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
              ), l.memoizedState ? Nf(l.memoizedState) : l.stateNode && Tf(l.stateNode);
              break;
            }
          case 27:
            if (le) {
              ne || mn(l, e);
              var o = ae, f = Ae;
              Ja(l.type) && (ae = l.stateNode, Ae = !1), nn(
                t,
                e,
                l
              ), Af(l.stateNode), ae = o, Ae = f;
              break;
            }
          case 5:
            ne || mn(l, e);
          case 6:
            if (ye) {
              if (o = ae, f = Ae, ae = null, nn(
                t,
                e,
                l
              ), ae = o, Ae = f, ae !== null)
                if (Ae)
                  try {
                    g0(ae, l.stateNode);
                  } catch (m) {
                    At(
                      l,
                      e,
                      m
                    );
                  }
                else
                  try {
                    h0(ae, l.stateNode);
                  } catch (m) {
                    At(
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
            ye && ae !== null && (Ae ? F0(
              ae,
              l.stateNode
            ) : W0(ae, l.stateNode));
            break;
          case 4:
            ye ? (o = ae, f = Ae, ae = l.stateNode.containerInfo, Ae = !0, nn(
              t,
              e,
              l
            ), ae = o, Ae = f) : (pn && xd(
              l.stateNode,
              l,
              gf()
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
            ne || (mn(l, e), o = l.stateNode, typeof o.componentWillUnmount == "function" && bd(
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
      function Sd(t, e) {
        if (xe && e.memoizedState === null && (t = e.alternate, t !== null && (t = t.memoizedState, t !== null))) {
          t = t.dehydrated;
          try {
            X0(t);
          } catch (l) {
            At(e, e.return, l);
          }
        }
      }
      function Ed(t, e) {
        if (xe && e.memoizedState === null && (t = e.alternate, t !== null && (t = t.memoizedState, t !== null && (t = t.dehydrated, t !== null))))
          try {
            Z0(t);
          } catch (l) {
            At(e, e.return, l);
          }
      }
      function xg(t) {
        switch (t.tag) {
          case 31:
          case 13:
          case 19:
            var e = t.stateNode;
            return e === null && (e = t.stateNode = new Gf()), e;
          case 22:
            return t = t.stateNode, e = t._retryCache, e === null && (e = t._retryCache = new Gf()), e;
          default:
            throw Error(s(435, t.tag));
        }
      }
      function Ir(t, e) {
        var l = xg(t);
        e.forEach(function(o) {
          if (!l.has(o)) {
            l.add(o);
            var f = zg.bind(null, t, o);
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
                        ae = O.stateNode, Ae = !1;
                        break t;
                      }
                      break;
                    }
                  case 5:
                    ae = O.stateNode, Ae = !1;
                    break t;
                  case 3:
                  case 4:
                    ae = O.stateNode.containerInfo, Ae = !0;
                    break t;
                }
                O = O.return;
              }
              if (ae === null) throw Error(s(160));
              Ps(m, _, f), ae = null, Ae = !1;
            } else Ps(m, _, f);
            m = f.alternate, m !== null && (m.return = null), f.return = null;
          }
        if (e.subtreeFlags & 13886)
          for (e = e.child; e !== null; )
            Nd(e, t), e = e.sibling;
      }
      function Nd(t, e) {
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
                l === null ? m === null ? t.stateNode === null ? t.stateNode = nb(
                  f,
                  t.type,
                  t.memoizedProps,
                  t
                ) : zf(
                  f,
                  t.type,
                  t.stateNode
                ) : t.stateNode = Ef(
                  f,
                  m,
                  t.memoizedProps
                ) : o !== m ? (o === null ? l.stateNode !== null && Tf(l.stateNode) : Nf(o), m === null ? zf(
                  f,
                  t.type,
                  t.stateNode
                ) : Ef(
                  f,
                  m,
                  t.memoizedProps
                )) : m === null && t.stateNode !== null && Ws(
                  t,
                  t.memoizedProps,
                  l.memoizedProps
                );
              }
              break;
            }
          case 27:
            if (le) {
              ve(e, t), ke(t), o & 512 && (ne || l === null || mn(l, l.return)), l !== null && o & 4 && Ws(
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
                  hf(f);
                } catch (et) {
                  At(t, t.return, et);
                }
              }
              o & 4 && t.stateNode != null && (f = t.memoizedProps, Ws(
                t,
                f,
                l !== null ? l.memoizedProps : f
              )), o & 1024 && (Yo = !0);
            } else
              pn && t.alternate !== null && (t.alternate.stateNode = t.stateNode);
            break;
          case 6:
            if (ve(e, t), ke(t), o & 4 && ye) {
              if (t.stateNode === null)
                throw Error(s(162));
              o = t.memoizedProps, l = l !== null ? l.memoizedProps : o, f = t.stateNode;
              try {
                u0(f, l, o);
              } catch (et) {
                At(t, t.return, et);
              }
            }
            break;
          case 3:
            if (ln ? (lb(), f = rn, rn = Eo(e.containerInfo), ve(e, t), rn = f) : ve(e, t), ke(t), o & 4) {
              if (ye && xe && l !== null && l.memoizedState.isDehydrated)
                try {
                  Q0(e.containerInfo);
                } catch (et) {
                  At(t, t.return, et);
                }
              if (pn) {
                o = e.containerInfo, l = e.pendingChildren;
                try {
                  vf(o, l);
                } catch (et) {
                  At(t, t.return, et);
                }
              }
            }
            Yo && (Yo = !1, zd(t));
            break;
          case 4:
            ln ? (l = rn, rn = Eo(
              t.stateNode.containerInfo
            ), ve(e, t), ke(t), rn = l) : (ve(e, t), ke(t)), o & 4 && pn && xd(
              t.stateNode,
              t,
              t.stateNode.pendingChildren
            );
            break;
          case 12:
            ve(e, t), ke(t);
            break;
          case 31:
            ve(e, t), ke(t), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, Ir(t, o)));
            break;
          case 13:
            ve(e, t), ke(t), t.child.flags & 8192 && t.memoizedState !== null != (l !== null && l.memoizedState !== null) && (Ei = Me()), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, Ir(t, o)));
            break;
          case 22:
            f = t.memoizedState !== null;
            var _ = l !== null && l.memoizedState !== null, O = Dn, $ = ne;
            if (Dn = O || f, ne = $ || _, ve(e, t), ne = $, Dn = O, ke(t), o & 8192 && (e = t.stateNode, e._visibility = f ? e._visibility & -2 : e._visibility | 1, f && (l === null || _ || Dn || ne || wa(t)), ye)) {
              t: if (l = null, ye)
                for (e = t; ; ) {
                  if (e.tag === 5 || ln && e.tag === 26) {
                    if (l === null) {
                      _ = l = e;
                      try {
                        m = _.stateNode, f ? b0(m) : y0(
                          _.stateNode,
                          _.memoizedProps
                        );
                      } catch (et) {
                        At(_, _.return, et);
                      }
                    }
                  } else if (e.tag === 6) {
                    if (l === null) {
                      _ = e;
                      try {
                        var P = _.stateNode;
                        f ? v0(P) : x0(P, _.memoizedProps);
                      } catch (et) {
                        At(_, _.return, et);
                      }
                    }
                  } else if (e.tag === 18) {
                    if (l === null) {
                      _ = e;
                      try {
                        var at = _.stateNode;
                        f ? I0(at) : P0(_.stateNode);
                      } catch (et) {
                        At(_, _.return, et);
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
            o & 4 && (o = t.updateQueue, o !== null && (l = o.retryQueue, l !== null && (o.retryQueue = null, Ir(t, l))));
            break;
          case 19:
            ve(e, t), ke(t), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, Ir(t, o)));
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
              if (yd(o)) {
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
                    var f = l.stateNode, m = Fs(t);
                    Fr(t, m, f);
                    break;
                  }
                case 5:
                  var _ = l.stateNode;
                  l.flags & 32 && (hf(_), l.flags &= -33);
                  var O = Fs(t);
                  Fr(t, O, _);
                  break;
                case 3:
                case 4:
                  var $ = l.stateNode.containerInfo, P = Fs(t);
                  Is(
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
            At(t, t.return, at);
          }
          t.flags &= -3;
        }
        e & 4096 && (t.flags &= -4097);
      }
      function zd(t) {
        if (t.subtreeFlags & 1024)
          for (t = t.child; t !== null; ) {
            var e = t;
            zd(e), e.tag === 5 && e.flags & 1024 && Pg(e.stateNode), t = t.sibling;
          }
      }
      function Tn(t, e) {
        if (e.subtreeFlags & 8772)
          for (e = e.child; e !== null; )
            _d(t, e.alternate, e), e = e.sibling;
      }
      function wa(t) {
        for (t = t.child; t !== null; ) {
          var e = t;
          switch (e.tag) {
            case 0:
            case 11:
            case 14:
            case 15:
              Zn(4, e, e.return), wa(e);
              break;
            case 1:
              mn(e, e.return);
              var l = e.stateNode;
              typeof l.componentWillUnmount == "function" && bd(
                e,
                e.return,
                l
              ), wa(e);
              break;
            case 27:
              le && Af(e.stateNode);
            case 26:
            case 5:
              mn(e, e.return), wa(e);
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
                } catch (P) {
                  At(o, o.return, P);
                }
              if (o = m, f = o.updateQueue, f !== null) {
                var O = o.stateNode;
                try {
                  var $ = f.shared.hiddenCallbacks;
                  if ($ !== null)
                    for (f.shared.hiddenCallbacks = null, f = 0; f < $.length; f++)
                      ou($[f], O);
                } catch (P) {
                  At(o, o.return, P);
                }
              }
              l && _ & 64 && gd(m), Ul(m, m.return);
              break;
            case 27:
              le && wd(m);
            case 26:
            case 5:
              Cn(
                f,
                m,
                l
              ), l && o === null && _ & 4 && vd(m), Ul(m, m.return);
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
              ), l && _ & 4 && Sd(f, m);
              break;
            case 13:
              Cn(
                f,
                m,
                l
              ), l && _ & 4 && Ed(f, m);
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
      function to(t, e) {
        var l = null;
        t !== null && t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), t = null, e.memoizedState !== null && e.memoizedState.cachePool !== null && (t = e.memoizedState.cachePool.pool), t !== l && (t != null && t.refCount++, l != null && Te(l));
      }
      function eo(t, e) {
        t = null, e.alternate !== null && (t = e.alternate.memoizedState.cache), e = e.memoizedState.cache, e !== t && (e.refCount++, t != null && Te(t));
      }
      function an(t, e, l, o) {
        if (e.subtreeFlags & 10256)
          for (e = e.child; e !== null; )
            Td(
              t,
              e,
              l,
              o
            ), e = e.sibling;
      }
      function Td(t, e, l, o) {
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
              } catch ($) {
                At(e, e.return, $);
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
            )), f & 2048 && to(_, e);
            break;
          case 24:
            an(
              t,
              e,
              l,
              o
            ), f & 2048 && eo(e.alternate, e);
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
          var m = t, _ = e, O = l, $ = o, P = _.flags;
          switch (_.tag) {
            case 0:
            case 11:
            case 15:
              Ya(
                m,
                _,
                O,
                $,
                f
              ), Hl(8, _);
              break;
            case 23:
              break;
            case 22:
              var at = _.stateNode;
              _.memoizedState !== null ? at._visibility & 2 ? Ya(
                m,
                _,
                O,
                $,
                f
              ) : ql(
                m,
                _
              ) : (at._visibility |= 2, Ya(
                m,
                _,
                O,
                $,
                f
              )), f && P & 2048 && to(
                _.alternate,
                _
              );
              break;
            case 24:
              Ya(
                m,
                _,
                O,
                $,
                f
              ), f && P & 2048 && eo(_.alternate, _);
              break;
            default:
              Ya(
                m,
                _,
                O,
                $,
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
                ql(l, o), f & 2048 && to(
                  o.alternate,
                  o
                );
                break;
              case 24:
                ql(l, o), f & 2048 && eo(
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
      function _a(t, e, l) {
        if (t.subtreeFlags & ol)
          for (t = t.child; t !== null; )
            Cd(
              t,
              e,
              l
            ), t = t.sibling;
      }
      function Cd(t, e, l) {
        switch (t.tag) {
          case 26:
            if (_a(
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
                t = t.memoizedProps, ((e & 335544128) === e || _o(f, t)) && pf(l, o, f, t);
              }
            break;
          case 5:
            _a(
              t,
              e,
              l
            ), t.flags & ol && (o = t.stateNode, f = t.type, t = t.memoizedProps, ((e & 335544128) === e || _o(f, t)) && pf(l, o, f, t));
            break;
          case 3:
          case 4:
            ln ? (o = rn, rn = Eo(
              t.stateNode.containerInfo
            ), _a(
              t,
              e,
              l
            ), rn = o) : _a(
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
      function Md(t) {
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
              ce = o, jd(
                o,
                t
              );
            }
          Md(t);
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
            t.memoizedState !== null && e._visibility & 2 && (t.return === null || t.return.tag !== 13) ? (e._visibility &= -3, Pr(t)) : Ll(t);
            break;
          default:
            Ll(t);
        }
      }
      function Pr(t) {
        var e = t.deletions;
        if ((t.flags & 16) !== 0) {
          if (e !== null)
            for (var l = 0; l < e.length; l++) {
              var o = e[l];
              ce = o, jd(
                o,
                t
              );
            }
          Md(t);
        }
        for (t = t.child; t !== null; ) {
          switch (e = t, e.tag) {
            case 0:
            case 11:
            case 15:
              Zn(8, e, e.return), Pr(e);
              break;
            case 22:
              l = e.stateNode, l._visibility & 2 && (l._visibility &= -3, Pr(e));
              break;
            default:
              Pr(e);
          }
          t = t.sibling;
        }
      }
      function jd(t, e) {
        for (; ce !== null; ) {
          var l = ce;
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
          if (o = l.child, o !== null) o.return = l, ce = o;
          else
            t: for (l = t; ce !== null; ) {
              o = ce;
              var f = o.sibling, m = o.return;
              if (kd(o), o === l) {
                ce = null;
                break t;
              }
              if (f !== null) {
                f.return = m, ce = f;
                break t;
              }
              ce = m;
            }
        }
      }
      function no(t) {
        var e = Vg(t);
        if (e != null) {
          if (typeof e.memoizedProps["data-testname"] != "string")
            throw Error(s(364));
          return e;
        }
        if (t = n0(t), t === null) throw Error(s(362));
        return t.stateNode.current;
      }
      function ao(t, e) {
        var l = t.tag;
        switch (e.$$typeof) {
          case xi:
            if (t.type === e.value) return !0;
            break;
          case wi:
            t: {
              for (e = e.value, t = [t, 0], l = 0; l < t.length; ) {
                var o = t[l++], f = o.tag, m = t[l++], _ = e[m];
                if (f !== 5 && f !== 26 && f !== 27 || !Vl(o)) {
                  for (; _ != null && ao(o, _); )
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
          case _i:
            if ((l === 5 || l === 26 || l === 27) && r0(t.stateNode, e.value))
              return !0;
            break;
          case Si:
            if ((l === 5 || l === 6 || l === 26 || l === 27) && (t = l0(t), t !== null && 0 <= t.indexOf(e.value)))
              return !0;
            break;
          case ki:
            if ((l === 5 || l === 26 || l === 27) && (t = t.memoizedProps["data-testname"], typeof t == "string" && t.toLowerCase() === e.value.toLowerCase()))
              return !0;
            break;
          default:
            throw Error(s(365));
        }
        return !1;
      }
      function lo(t) {
        switch (t.$$typeof) {
          case xi:
            return "<" + (g(t.value) || "Unknown") + ">";
          case wi:
            return ":has(" + (lo(t) || "") + ")";
          case _i:
            return '[role="' + t.value + '"]';
          case Si:
            return '"' + t.value + '"';
          case ki:
            return '[data-testname="' + t.value + '"]';
          default:
            throw Error(s(365));
        }
      }
      function Od(t, e) {
        var l = [];
        t = [t, 0];
        for (var o = 0; o < t.length; ) {
          var f = t[o++], m = f.tag, _ = t[o++], O = e[_];
          if (m !== 5 && m !== 26 && m !== 27 || !Vl(f)) {
            for (; O != null && ao(f, O); )
              _++, O = e[_];
            if (_ === e.length) l.push(f);
            else
              for (f = f.child; f !== null; )
                t.push(f, _), f = f.sibling;
          }
        }
        return l;
      }
      function ro(t, e) {
        if (!Kl) throw Error(s(363));
        t = no(t), t = Od(t, e), e = [], t = Array.from(t);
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
        return (Nt & 2) !== 0 && Tt !== 0 ? Tt & -Tt : mt.T !== null ? Tl() : Xg();
      }
      function Rd() {
        if (Ke === 0)
          if ((Tt & 536870912) === 0 || Ct) {
            var t = si;
            si <<= 1, (si & 3932160) === 0 && (si = 262144), Ke = t;
          } else Ke = 536870912;
        return t = Ge.current, t !== null && (t.flags |= 32), Ke;
      }
      function Ce(t, e, l) {
        (t === Bt && (Rt === 2 || Rt === 9) || t.cancelPendingCommit !== null) && (Ka(t, 0), Jn(
          t,
          Tt,
          Ke,
          !1
        )), W(t, l), ((Nt & 2) === 0 || t !== Bt) && (t === Bt && ((Nt & 2) === 0 && (ja |= l), $t === 4 && Jn(
          t,
          Tt,
          Ke,
          !1
        )), Re(t));
      }
      function Dd(t, e, l) {
        if ((Nt & 6) !== 0) throw Error(s(327));
        var o = !l && (e & 127) === 0 && (e & t.expiredLanes) === 0 || E(t, e), f = o ? kg(t, e) : so(t, e, !0), m = o;
        do {
          if (f === 0) {
            cl && !o && Jn(t, e, 0, !1);
            break;
          } else {
            if (l = t.current.alternate, m && !wg(l)) {
              f = so(t, e, !1), m = !1;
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
                  var $ = xe && O.current.memoizedState.isDehydrated;
                  if ($ && (Ka(O, _).flags |= 256), _ = so(
                    O,
                    _,
                    !1
                  ), _ !== 2) {
                    if (Ko && !$) {
                      O.errorRecoveryDisabledLanes |= m, ja |= m, f = 4;
                      break t;
                    }
                    m = je, je = f, m !== null && (je === null ? je = m : je.push.apply(
                      je,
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
                  throw Error(s(345));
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
                  je = null;
                  break;
                case 3:
                case 5:
                  break;
                default:
                  throw Error(s(329));
              }
              if ((e & 62914560) === e && (f = Ei + 300 - Me(), 10 < f)) {
                if (Jn(
                  o,
                  e,
                  Ke,
                  !ea
                ), U(o, 0, !0) !== 0) break t;
                Hn = e, o.timeoutHandle = Yg(
                  Bd.bind(
                    null,
                    o,
                    l,
                    je,
                    Ni,
                    Qo,
                    e,
                    Ke,
                    ja,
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
              Bd(
                o,
                l,
                je,
                Ni,
                Qo,
                e,
                Ke,
                ja,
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
      function Bd(t, e, l, o, f, m, _, O, $, P, at, et, st, xt) {
        if (t.timeoutHandle = Sa, et = e.subtreeFlags, et & 8192 || (et & 16785408) === 16785408) {
          et = Fg(), Cd(
            e,
            m,
            et
          );
          var pe = (m & 62914560) === m ? Ei - Me() : (m & 4194048) === m ? Yf - Me() : 0;
          if (pe = Ig(
            et,
            pe
          ), pe !== null) {
            Hn = m, t.cancelPendingCommit = pe(
              Qd.bind(
                null,
                t,
                e,
                m,
                l,
                o,
                f,
                _,
                O,
                $,
                at,
                et,
                null,
                st,
                xt
              )
            ), Jn(t, m, _, !P);
            return;
          }
        }
        Qd(
          t,
          e,
          m,
          l,
          o,
          f,
          _,
          O,
          $
        );
      }
      function wg(t) {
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
        e &= ~Vo, e &= ~ja, t.suspendedLanes |= e, t.pingedLanes &= ~e, o && (t.warmLanes |= e), o = t.expirationTimes;
        for (var f = e; 0 < f; ) {
          var m = 31 - Ue(f), _ = 1 << m;
          o[m] = -1, f &= ~_;
        }
        l !== 0 && h(t, l, e);
      }
      function Hd() {
        return (Nt & 6) === 0 ? (Yn(0), !1) : !0;
      }
      function io() {
        if (zt !== null) {
          if (Rt === 0)
            var t = zt.return;
          else
            t = zt, On = Na = null, zs(t), al = null, $l = 0, t = zt;
          for (; t !== null; )
            hd(t.alternate, t), t = t.return;
          zt = null;
        }
      }
      function Ka(t, e) {
        var l = t.timeoutHandle;
        l !== Sa && (t.timeoutHandle = Sa, Kg(l)), l = t.cancelPendingCommit, l !== null && (t.cancelPendingCommit = null, l()), Hn = 0, io(), Bt = t, zt = l = Mn(t.current, null), Tt = e, Rt = 0, Ye = null, ea = !1, cl = E(t, e), Ko = !1, ul = Ke = Vo = ja = na = $t = 0, je = Pl = null, Qo = !1, (e & 8) !== 0 && (e |= e & 32);
        var o = t.entangledLanes;
        if (o !== 0)
          for (t = t.entanglements, o &= e; 0 < o; ) {
            var f = 31 - Ue(o), m = 1 << f;
            e |= t[f], o &= ~m;
          }
        return Bn = e, Dr(), l;
      }
      function Ud(t, e) {
        wt = null, mt.H = Fl, e === nl || e === hi ? (e = Gt(), Rt = 3) : e === Do ? (e = Gt(), Rt = 4) : Rt = e === Lo ? 8 : e !== null && typeof e == "object" && typeof e.then == "function" ? 6 : 1, Ye = e, zt === null && ($t = 1, Qr(
          t,
          q(e, t.current)
        ));
      }
      function qd() {
        var t = Ge.current;
        return t === null ? !0 : (Tt & 4194048) === Tt ? We === null : (Tt & 62914560) === Tt || (Tt & 536870912) !== 0 ? t === We : !1;
      }
      function Ld() {
        var t = mt.H;
        return mt.H = Fl, t === null ? Fl : t;
      }
      function Gd() {
        var t = mt.A;
        return mt.A = wb, t;
      }
      function ti() {
        $t = 4, ea || (Tt & 4194048) !== Tt && Ge.current !== null || (cl = !0), (na & 134217727) === 0 && (ja & 134217727) === 0 || Bt === null || Jn(
          Bt,
          Tt,
          Ke,
          !1
        );
      }
      function so(t, e, l) {
        var o = Nt;
        Nt |= 2;
        var f = Ld(), m = Gd();
        (Bt !== t || Tt !== e) && (Ni = null, Ka(t, e)), e = !1;
        var _ = $t;
        t: do
          try {
            if (Rt !== 0 && zt !== null) {
              var O = zt, $ = Ye;
              switch (Rt) {
                case 8:
                  io(), _ = 6;
                  break t;
                case 3:
                case 2:
                case 9:
                case 6:
                  Ge.current === null && (e = !0);
                  var P = Rt;
                  if (Rt = 0, Ye = null, Va(t, O, $, P), l && cl) {
                    _ = 0;
                    break t;
                  }
                  break;
                default:
                  P = Rt, Rt = 0, Ye = null, Va(t, O, $, P);
              }
            }
            _g(), _ = $t;
            break;
          } catch (at) {
            Ud(t, at);
          }
        while (!0);
        return e && t.shellSuspendCounter++, On = Na = null, Nt = o, mt.H = f, mt.A = m, zt === null && (Bt = null, Tt = 0, Dr()), _;
      }
      function _g() {
        for (; zt !== null; ) Yd(zt);
      }
      function kg(t, e) {
        var l = Nt;
        Nt |= 2;
        var o = Ld(), f = Gd();
        Bt !== t || Tt !== e ? (Ni = null, tr = Me() + 500, Ka(t, e)) : cl = E(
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
                  if (it(m)) {
                    Rt = 0, Ye = null, Kd(e);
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
                  it(m) ? (Rt = 0, Ye = null, Kd(e)) : (Rt = 0, Ye = null, Va(t, e, m, 7));
                  break;
                case 5:
                  var _ = null;
                  switch (zt.tag) {
                    case 26:
                      _ = zt.memoizedState;
                    case 5:
                    case 27:
                      var O = zt, $ = O.type, P = O.pendingProps;
                      if (_ ? Cf(_) : mf(O.stateNode, $, P)) {
                        Rt = 0, Ye = null;
                        var at = O.sibling;
                        if (at !== null) zt = at;
                        else {
                          var et = O.return;
                          et !== null ? (zt = et, ei(et)) : zt = null;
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
                  throw Error(s(462));
              }
            }
            Sg();
            break;
          } catch (st) {
            Ud(t, st);
          }
        while (!0);
        return On = Na = null, mt.H = o, mt.A = f, Nt = l, zt !== null ? 0 : (Bt = null, Tt = 0, Dr(), $t);
      }
      function Sg() {
        for (; zt !== null && !ub(); )
          Yd(zt);
      }
      function Yd(t) {
        var e = ud(
          t.alternate,
          t,
          Bn
        );
        t.memoizedProps = t.pendingProps, e === null ? ei(t) : zt = e;
      }
      function Kd(t) {
        var e = t, l = e.alternate;
        switch (e.tag) {
          case 15:
          case 0:
            e = ld(
              l,
              e,
              e.pendingProps,
              e.type,
              void 0,
              Tt
            );
            break;
          case 11:
            e = ld(
              l,
              e,
              e.pendingProps,
              e.type.render,
              e.ref,
              Tt
            );
            break;
          case 5:
            zs(e);
          default:
            hd(l, e), e = zt = Pd(e, Bn), e = ud(l, e, Bn);
        }
        t.memoizedProps = t.pendingProps, e === null ? ei(t) : zt = e;
      }
      function Va(t, e, l, o) {
        On = Na = null, zs(e), al = null, $l = 0;
        var f = e.return;
        try {
          if (pg(
            t,
            f,
            e,
            l,
            Tt
          )) {
            $t = 1, Qr(
              t,
              q(l, t.current)
            ), zt = null;
            return;
          }
        } catch (m) {
          if (f !== null) throw zt = f, m;
          $t = 1, Qr(
            t,
            q(l, t.current)
          ), zt = null;
          return;
        }
        e.flags & 32768 ? (Ct || o === 1 ? t = !0 : cl || (Tt & 536870912) !== 0 ? t = !1 : (ea = t = !0, (o === 2 || o === 9 || o === 3 || o === 6) && (o = Ge.current, o !== null && o.tag === 13 && (o.flags |= 16384))), Vd(e, t)) : ei(e);
      }
      function ei(t) {
        var e = t;
        do {
          if ((e.flags & 32768) !== 0) {
            Vd(
              e,
              ea
            );
            return;
          }
          t = e.return;
          var l = bg(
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
      function Vd(t, e) {
        do {
          var l = vg(t.alternate, t);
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
      function Qd(t, e, l, o, f, m, _, O, $) {
        t.cancelPendingCommit = null;
        do
          Gl();
        while (re !== 0);
        if ((Nt & 6) !== 0) throw Error(s(327));
        if (e !== null) {
          if (e === t.current)
            throw Error(s(177));
          if (m = e.lanes | e.childLanes, m |= Bo, w(
            t,
            l,
            m,
            _,
            O,
            $
          ), t === Bt && (zt = Bt = null, Tt = 0), dl = e, la = t, Hn = l, Xo = m, Zo = f, Kf = o, (e.subtreeFlags & 10256) !== 0 || (e.flags & 10256) !== 0 ? (t.callbackNode = null, t.callbackPriority = 0, Tg(To, function() {
            return Wd(), null;
          })) : (t.callbackNode = null, t.callbackPriority = 0), o = (e.flags & 13878) !== 0, (e.subtreeFlags & 13878) !== 0 || o) {
            o = mt.T, mt.T = null, f = jn(), oe(2), _ = Nt, Nt |= 4;
            try {
              yg(t, e, l);
            } finally {
              Nt = _, oe(f), mt.T = o;
            }
          }
          re = 1, Xd(), Zd(), Jd();
        }
      }
      function Xd() {
        if (re === 1) {
          re = 0;
          var t = la, e = dl, l = (e.flags & 13878) !== 0;
          if ((e.subtreeFlags & 13878) !== 0 || l) {
            l = mt.T, mt.T = null;
            var o = jn();
            oe(2);
            var f = Nt;
            Nt |= 4;
            try {
              Nd(e, t), Lg(t.containerInfo);
            } finally {
              Nt = f, oe(o), mt.T = l;
            }
          }
          t.current = e, re = 2;
        }
      }
      function Zd() {
        if (re === 2) {
          re = 0;
          var t = la, e = dl, l = (e.flags & 8772) !== 0;
          if ((e.subtreeFlags & 8772) !== 0 || l) {
            l = mt.T, mt.T = null;
            var o = jn();
            oe(2);
            var f = Nt;
            Nt |= 4;
            try {
              _d(t, e.alternate, e);
            } finally {
              Nt = f, oe(o), mt.T = l;
            }
          }
          re = 3;
        }
      }
      function Jd() {
        if (re === 4 || re === 3) {
          re = 0, db();
          var t = la, e = dl, l = Hn, o = Kf;
          (e.subtreeFlags & 10256) !== 0 || (e.flags & 10256) !== 0 ? re = 5 : (re = 0, dl = la = null, $d(t, t.pendingLanes));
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
            e = mt.T, f = jn(), oe(2), mt.T = null;
            try {
              for (var m = t.onRecoverableError, _ = 0; _ < o.length; _++) {
                var O = o[_];
                m(O.value, {
                  componentStack: O.stack
                });
              }
            } finally {
              mt.T = e, oe(f);
            }
          }
          (Hn & 3) !== 0 && Gl(), Re(t), f = t.pendingLanes, (l & 261930) !== 0 && (f & 42) !== 0 ? t === Jo ? er++ : (er = 0, Jo = t) : er = 0, xe && $0(), Yn(0);
        }
      }
      function $d(t, e) {
        (t.pooledCacheLanes &= e) === 0 && (e = t.pooledCache, e != null && (t.pooledCache = null, Te(e)));
      }
      function Gl() {
        return Xd(), Zd(), Jd(), Wd();
      }
      function Wd() {
        if (re !== 5) return !1;
        var t = la, e = Xo;
        Xo = 0;
        var l = M(Hn), o = 32 > l ? 32 : l;
        l = mt.T;
        var f = jn();
        try {
          oe(o), mt.T = null, o = Zo, Zo = null;
          var m = la, _ = Hn;
          if (re = 0, dl = la = null, Hn = 0, (Nt & 6) !== 0)
            throw Error(s(331));
          var O = Nt;
          if (Nt |= 4, Ad(m.current), Td(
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
          oe(f), mt.T = l, $d(t, e);
        }
      }
      function Fd(t, e, l) {
        e = q(l, e), e = qs(t.stateNode, e, 2), t = Vn(t, e, 2), t !== null && (W(t, 2), Re(t));
      }
      function At(t, e, l) {
        if (t.tag === 3)
          Fd(t, t, l);
        else
          for (; e !== null; ) {
            if (e.tag === 3) {
              Fd(
                e,
                t,
                l
              );
              break;
            } else if (e.tag === 1) {
              var o = e.stateNode;
              if (typeof e.type.getDerivedStateFromError == "function" || typeof o.componentDidCatch == "function" && (aa === null || !aa.has(o))) {
                t = q(l, t), l = Wu(2), o = Vn(e, l, 2), o !== null && (Fu(
                  l,
                  o,
                  e,
                  t
                ), W(o, 2), Re(o));
                break;
              }
            }
            e = e.return;
          }
      }
      function oo(t, e, l) {
        var o = t.pingCache;
        if (o === null) {
          o = t.pingCache = new _b();
          var f = /* @__PURE__ */ new Set();
          o.set(e, f);
        } else
          f = o.get(e), f === void 0 && (f = /* @__PURE__ */ new Set(), o.set(e, f));
        f.has(l) || (Ko = !0, f.add(l), t = Eg.bind(null, t, e, l), e.then(t, t));
      }
      function Eg(t, e, l) {
        var o = t.pingCache;
        o !== null && o.delete(e), t.pingedLanes |= t.suspendedLanes & l, t.warmLanes &= ~l, Bt === t && (Tt & l) === l && ($t === 4 || $t === 3 && (Tt & 62914560) === Tt && 300 > Me() - Ei ? (Nt & 2) === 0 && Ka(t, 0) : Vo |= l, ul === Tt && (ul = 0)), Re(t);
      }
      function Id(t, e) {
        e === 0 && (e = K()), t = ya(t, e), t !== null && (W(t, e), Re(t));
      }
      function Ng(t) {
        var e = t.memoizedState, l = 0;
        e !== null && (l = e.retryLane), Id(t, l);
      }
      function zg(t, e) {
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
            throw Error(s(314));
        }
        o !== null && o.delete(e), Id(t, l);
      }
      function Tg(t, e) {
        return ci(t, e);
      }
      function Cg(t, e, l, o) {
        this.tag = t, this.key = l, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.refCleanup = this.ref = null, this.pendingProps = e, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = o, this.subtreeFlags = this.flags = 0, this.deletions = null, this.childLanes = this.lanes = 0, this.alternate = null;
      }
      function co(t) {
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
      function Pd(t, e) {
        t.flags &= 65011714;
        var l = t.alternate;
        return l === null ? (t.childLanes = 0, t.lanes = e, t.child = null, t.subtreeFlags = 0, t.memoizedProps = null, t.memoizedState = null, t.updateQueue = null, t.dependencies = null, t.stateNode = null) : (t.childLanes = l.childLanes, t.lanes = l.lanes, t.child = l.child, t.subtreeFlags = 0, t.deletions = null, t.memoizedProps = l.memoizedProps, t.memoizedState = l.memoizedState, t.updateQueue = l.updateQueue, t.type = l.type, e = l.dependencies, t.dependencies = e === null ? null : {
          lanes: e.lanes,
          firstContext: e.firstContext
        }), t;
      }
      function ni(t, e, l, o, f, m) {
        var _ = 0;
        if (o = t, typeof t == "function") co(t) && (_ = 1);
        else if (typeof t == "string")
          _ = ln && le ? kf(t, l, fe.current) ? 26 : jf(t) ? 27 : 5 : ln ? kf(
            t,
            l,
            fe.current
          ) ? 26 : 5 : le && jf(t) ? 27 : 5;
        else
          t: switch (t) {
            case xo:
              return t = r(31, l, e, f), t.elementType = xo, t.lanes = m, t;
            case Xa:
              return ka(
                l.children,
                f,
                m,
                e
              );
            case sf:
              _ = 8, f |= 24;
              break;
            case ho:
              return t = r(12, l, e, f | 2), t.elementType = ho, t.lanes = m, t;
            case bo:
              return t = r(13, l, e, f), t.elementType = bo, t.lanes = m, t;
            case vo:
              return t = r(19, l, e, f), t.elementType = vo, t.lanes = m, t;
            default:
              if (typeof t == "object" && t !== null)
                switch (t.$$typeof) {
                  case $n:
                    _ = 10;
                    break t;
                  case of:
                    _ = 9;
                    break t;
                  case go:
                    _ = 11;
                    break t;
                  case yo:
                    _ = 14;
                    break t;
                  case Wn:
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
        return e = r(_, l, e, f), e.elementType = t, e.type = o, e.lanes = m, e;
      }
      function ka(t, e, l, o) {
        return t = r(7, t, o, e), t.lanes = l, t;
      }
      function uo(t, e, l) {
        return t = r(6, t, null, e), t.lanes = l, t;
      }
      function tf(t) {
        var e = r(18, null, null, 0);
        return e.stateNode = t, e;
      }
      function fo(t, e, l) {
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
      function Mg(t, e, l, o, f, m, _, O, $) {
        this.tag = 1, this.containerInfo = t, this.pingCache = this.current = this.pendingChildren = null, this.timeoutHandle = Sa, this.callbackNode = this.next = this.pendingContext = this.context = this.cancelPendingCommit = null, this.callbackPriority = 0, this.expirationTimes = G(-1), this.entangledLanes = this.shellSuspendCounter = this.errorRecoveryDisabledLanes = this.expiredLanes = this.warmLanes = this.pingedLanes = this.suspendedLanes = this.pendingLanes = 0, this.entanglements = G(0), this.hiddenUpdates = G(null), this.identifierPrefix = o, this.onUncaughtError = f, this.onCaughtError = m, this.onRecoverableError = _, this.pooledCache = null, this.pooledCacheLanes = 0, this.formState = $, this.incompleteTransitions = /* @__PURE__ */ new Map();
      }
      function ef(t, e, l, o, f, m, _, O, $, P, at, et) {
        return t = new Mg(
          t,
          e,
          l,
          _,
          $,
          P,
          at,
          et,
          O
        ), e = 1, m === !0 && (e |= 24), m = r(3, null, null, e), t.current = m, m.stateNode = t, e = _n(), e.refCount++, t.pooledCache = e, e.refCount++, m.memoizedState = {
          element: o,
          isDehydrated: l,
          cache: e
        }, bs(m), t;
      }
      function nf(t) {
        return t ? (t = Wa, t) : Wa;
      }
      function af(t) {
        var e = t._reactInternals;
        if (e === void 0)
          throw typeof t.render == "function" ? Error(s(188)) : (t = Object.keys(t).join(","), Error(s(268, t)));
        return t = u(e), t = t !== null ? p(t) : null, t === null ? null : Yl(t.stateNode);
      }
      function lf(t, e, l, o, f, m) {
        f = nf(f), o.context === null ? o.context = f : o.pendingContext = f, o = Kn(e), o.payload = { element: l }, m = m === void 0 ? null : m, m !== null && (o.callback = m), l = Vn(t, o, e), l !== null && (Ce(l, t, e), Ml(l, t, e));
      }
      function rf(t, e) {
        if (t = t.memoizedState, t !== null && t.dehydrated !== null) {
          var l = t.retryLane;
          t.retryLane = l !== 0 && l < e ? l : e;
        }
      }
      function mo(t, e) {
        rf(t, e), (t = t.alternate) && rf(t, e);
      }
      var Et = {}, Ag = tv, He = zp(), po = Object.assign, jg = Symbol.for("react.element"), ai = Symbol.for("react.transitional.element"), Qa = Symbol.for("react.portal"), Xa = Symbol.for("react.fragment"), sf = Symbol.for("react.strict_mode"), ho = Symbol.for("react.profiler"), of = Symbol.for("react.consumer"), $n = Symbol.for("react.context"), go = Symbol.for("react.forward_ref"), bo = Symbol.for("react.suspense"), vo = Symbol.for("react.suspense_list"), yo = Symbol.for("react.memo"), Wn = Symbol.for("react.lazy"), xo = Symbol.for("react.activity"), Og = Symbol.for("react.memo_cache_sentinel"), cf = Symbol.iterator, Rg = Symbol.for("react.client.reference"), li = Array.isArray, mt = Ag.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, Dg = a.rendererVersion, Bg = a.rendererPackageName, uf = a.extraDevToolsConfig, Yl = a.getPublicInstance, Hg = a.getRootHostContext, Ug = a.getChildHostContext, qg = a.prepareForCommit, Lg = a.resetAfterCommit, Gg = a.createInstance;
      a.cloneMutableInstance;
      var wo = a.appendInitialChild, df = a.finalizeInitialChildren, ri = a.shouldSetTextContent, ff = a.createTextInstance;
      a.cloneMutableTextInstance;
      var Yg = a.scheduleTimeout, Kg = a.cancelTimeout, Sa = a.noTimeout, An = a.isPrimaryRenderer;
      a.warnsIfNotActing;
      var ye = a.supportsMutation, pn = a.supportsPersistence, xe = a.supportsHydration, Vg = a.getInstanceFromNode;
      a.beforeActiveInstanceBlur;
      var Qg = a.preparePortalMount;
      a.prepareScopeUpdate, a.getInstanceFromScope;
      var oe = a.setCurrentUpdatePriority, jn = a.getCurrentUpdatePriority, Xg = a.resolveUpdatePriority;
      a.trackSchedulerEvent, a.resolveEventType, a.resolveEventTimeStamp;
      var Zg = a.shouldAttemptEagerTransition, Jg = a.detachDeletedInstance;
      a.requestPostPaintCallback;
      var $g = a.maySuspendCommit, Wg = a.maySuspendCommitOnUpdate, _o = a.maySuspendCommitInSyncRender, mf = a.preloadInstance, Fg = a.startSuspendingCommit, pf = a.suspendInstance;
      a.suspendOnActiveViewTransition;
      var Ig = a.waitForCommitToBeReady;
      a.getSuspendedCommitReason;
      var Za = a.NotPendingTransition, Ea = a.HostTransitionContext, Pg = a.resetFormInstance;
      a.bindToConsole;
      var t0 = a.supportsMicrotasks, e0 = a.scheduleMicrotask, Kl = a.supportsTestSelectors, n0 = a.findFiberRoot, a0 = a.getBoundingRect, l0 = a.getTextContent, Vl = a.isHiddenSubtree, r0 = a.matchAccessibilityRole, i0 = a.setFocusIfFocusable, s0 = a.setupIntersectionObserver, o0 = a.appendChild, c0 = a.appendChildToContainer, u0 = a.commitTextUpdate, d0 = a.commitMount, f0 = a.commitUpdate, m0 = a.insertBefore, p0 = a.insertInContainerBefore, h0 = a.removeChild, g0 = a.removeChildFromContainer, hf = a.resetTextContent, b0 = a.hideInstance, v0 = a.hideTextInstance, y0 = a.unhideInstance, x0 = a.unhideTextInstance;
      a.cancelViewTransitionName, a.cancelRootViewTransitionName, a.restoreRootViewTransitionName, a.cloneRootViewTransitionContainer, a.removeRootViewTransitionClone, a.measureClonedInstance, a.hasInstanceChanged, a.hasInstanceAffectedParent, a.startViewTransition, a.startGestureTransition, a.stopViewTransition, a.getCurrentGestureOffset, a.createViewTransitionInstance;
      var w0 = a.clearContainer;
      a.createFragmentInstance, a.updateFragmentInstanceFiber, a.commitNewChildToFragmentInstance, a.deleteChildFromFragmentInstance;
      var _0 = a.cloneInstance, gf = a.createContainerChildSet, bf = a.appendChildToContainerChildSet, k0 = a.finalizeContainerChildren, vf = a.replaceContainerChildren, yf = a.cloneHiddenInstance, xf = a.cloneHiddenTextInstance, ko = a.isSuspenseInstancePending, So = a.isSuspenseInstanceFallback, S0 = a.getSuspenseInstanceFallbackErrorDetails, E0 = a.registerSuspenseInstanceRetry, N0 = a.canHydrateFormStateMarker, z0 = a.isFormStateMarkerMatching, wf = a.getNextHydratableSibling, T0 = a.getNextHydratableSiblingAfterSingleton, C0 = a.getFirstHydratableChild, M0 = a.getFirstHydratableChildWithinContainer, A0 = a.getFirstHydratableChildWithinActivityInstance, j0 = a.getFirstHydratableChildWithinSuspenseInstance, O0 = a.getFirstHydratableChildWithinSingleton, R0 = a.canHydrateInstance, D0 = a.canHydrateTextInstance, B0 = a.canHydrateActivityInstance, H0 = a.canHydrateSuspenseInstance, U0 = a.hydrateInstance, q0 = a.hydrateTextInstance, L0 = a.hydrateActivityInstance, G0 = a.hydrateSuspenseInstance, Y0 = a.getNextHydratableInstanceAfterActivityInstance, K0 = a.getNextHydratableInstanceAfterSuspenseInstance, V0 = a.commitHydratedInstance, Q0 = a.commitHydratedContainer, X0 = a.commitHydratedActivityInstance, Z0 = a.commitHydratedSuspenseInstance, J0 = a.finalizeHydratedChildren, $0 = a.flushHydrationEvents;
      a.clearActivityBoundary;
      var W0 = a.clearSuspenseBoundary;
      a.clearActivityBoundaryFromContainer;
      var F0 = a.clearSuspenseBoundaryFromContainer, I0 = a.hideDehydratedBoundary, P0 = a.unhideDehydratedBoundary, _f = a.shouldDeleteUnhydratedTailInstances;
      a.diffHydratedPropsForDevWarnings, a.diffHydratedTextForDevWarnings, a.describeHydratableInstanceForDevWarnings;
      var tb = a.validateHydratableInstance, eb = a.validateHydratableTextInstance, ln = a.supportsResources, kf = a.isHostHoistableType, Eo = a.getHoistableRoot, Sf = a.getResource, Ef = a.acquireResource, Nf = a.releaseResource, nb = a.hydrateHoistable, zf = a.mountHoistable, Tf = a.unmountHoistable, ab = a.createHoistableInstance, lb = a.prepareToCommitHoistables, rb = a.mayResourceSuspendCommit, Cf = a.preloadResource, ib = a.suspendResource, le = a.supportsSingletons, Mf = a.resolveSingletonInstance, sb = a.acquireSingletonInstance, Af = a.releaseSingletonInstance, jf = a.isHostSingletonType, Ja = a.isSingletonScope, No = [], $a = -1, Wa = {}, Ue = Math.clz32 ? Math.clz32 : T, ob = Math.log, cb = Math.LN2, ii = 256, si = 262144, oi = 4194304, ci = He.unstable_scheduleCallback, zo = He.unstable_cancelCallback, ub = He.unstable_shouldYield, db = He.unstable_requestPaint, Me = He.unstable_now, Of = He.unstable_ImmediatePriority, fb = He.unstable_UserBlockingPriority, To = He.unstable_NormalPriority, mb = He.unstable_IdlePriority, pb = He.log, hb = He.unstable_setDisableYieldValue, Ql = null, qe = null, Le = typeof Object.is == "function" ? Object.is : Z, Rf = typeof reportError == "function" ? reportError : function(t) {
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
      }, gb = Object.prototype.hasOwnProperty, Co, Df, Mo = !1, Bf = /* @__PURE__ */ new WeakMap(), Fa = [], Ia = 0, ui = null, Xl = 0, Xe = [], Ze = 0, Fn = null, hn = 1, gn = "", fe = y(null), Zl = y(null), In = y(null), di = y(null), me = null, Yt = null, Ct = !1, Pn = null, Je = !1, Ao = Error(s(519)), fi = y(null), Na = null, On = null, bb = typeof AbortController < "u" ? AbortController : function() {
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
      }, vb = He.unstable_scheduleCallback, yb = He.unstable_NormalPriority, Kt = {
        $$typeof: $n,
        Consumer: null,
        Provider: null,
        _currentValue: null,
        _currentValue2: null,
        _threadCount: 0
      }, mi = null, Pa = null, jo = !1, pi = !1, Oo = !1, za = 0, Jl = null, Ro = 0, tl = 0, el = null, Hf = mt.S;
      mt.S = function(t, e) {
        Yf = Me(), typeof e == "object" && e !== null && typeof e.then == "function" && ps(t, e), Hf !== null && Hf(t, e);
      };
      var Ta = y(null), nl = Error(s(460)), Do = Error(s(474)), hi = Error(s(542)), gi = { then: function() {
      } }, Ca = null, al = null, $l = 0, Ma = iu(!0), Uf = iu(!1), $e = [], ll = 0, Bo = 0, ta = !1, Ho = !1, rl = y(null), bi = y(0), Ge = y(null), We = null, It = y(0), Rn = 0, wt = null, Dt = null, te = null, vi = !1, il = !1, Aa = !1, yi = 0, Wl = 0, sl = null, xb = 0, Fl = {
        readContext: Pt,
        use: Lr,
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
      var qf = {
        readContext: Pt,
        use: Lr,
        useCallback: function(t, e) {
          return _e().memoizedState = [
            t,
            e === void 0 ? null : e
          ], t;
        },
        useContext: Pt,
        useEffect: Au,
        useImperativeHandle: function(t, e, l) {
          l = l != null ? l.concat([t]) : null, Yr(
            4194308,
            4,
            Du.bind(null, e, t),
            l
          );
        },
        useLayoutEffect: function(t, e) {
          return Yr(4194308, 4, t, e);
        },
        useInsertionEffect: function(t, e) {
          Yr(4, 2, t, e);
        },
        useMemo: function(t, e) {
          var l = _e();
          e = e === void 0 ? null : e;
          var o = t();
          if (Aa) {
            H(!0);
            try {
              t();
            } finally {
              H(!1);
            }
          }
          return l.memoizedState = [o, e], o;
        },
        useReducer: function(t, e, l) {
          var o = _e();
          if (l !== void 0) {
            var f = l(e);
            if (Aa) {
              H(!0);
              try {
                l(e);
              } finally {
                H(!1);
              }
            }
          } else f = e;
          return o.memoizedState = o.baseState = f, t = {
            pending: null,
            lanes: 0,
            dispatch: null,
            lastRenderedReducer: t,
            lastRenderedState: f
          }, o.queue = t, t = t.dispatch = mg.bind(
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
          t = As(t);
          var e = t.queue, l = Vu.bind(
            null,
            wt,
            e
          );
          return e.dispatch = l, [t.memoizedState, l];
        },
        useDebugValue: Rs,
        useDeferredValue: function(t, e) {
          var l = _e();
          return Ds(l, t, e);
        },
        useTransition: function() {
          var t = As(!1);
          return t = Lu.bind(
            null,
            wt,
            t.queue,
            !0,
            !1
          ), _e().memoizedState = t, [!1, t];
        },
        useSyncExternalStore: function(t, e, l) {
          var o = wt, f = _e();
          if (Ct) {
            if (l === void 0)
              throw Error(s(407));
            l = l();
          } else {
            if (l = e(), Bt === null)
              throw Error(s(349));
            (Tt & 127) !== 0 || hu(o, e, l);
          }
          f.memoizedState = l;
          var m = { value: l, getSnapshot: e };
          return f.queue = m, Au(bu.bind(null, o, m, t), [
            t
          ]), o.flags |= 2048, Ga(
            9,
            { destroy: void 0 },
            gu.bind(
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
            var l = gn, o = hn;
            l = (o & ~(1 << 32 - Ue(o) - 1)).toString(32) + l, e = "_" + e + "R_" + l, l = yi++, 0 < l && (e += "H" + l.toString(32)), e += "_";
          } else
            l = xb++, e = "_" + e + "r_" + l.toString(32) + "_";
          return t.memoizedState = e;
        },
        useHostTransitionStatus: Bs,
        useFormState: Nu,
        useActionState: Nu,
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
          return e.queue = l, e = Hs.bind(
            null,
            wt,
            !0,
            l
          ), l.dispatch = e, [t, e];
        },
        useMemoCache: Ts,
        useCacheRefresh: function() {
          return _e().memoizedState = fg.bind(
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
      }, Uo = {
        readContext: Pt,
        use: Lr,
        useCallback: Hu,
        useContext: Pt,
        useEffect: Os,
        useImperativeHandle: Bu,
        useInsertionEffect: Ou,
        useLayoutEffect: Ru,
        useMemo: Uu,
        useReducer: Gr,
        useRef: Mu,
        useState: function() {
          return Gr(Nn);
        },
        useDebugValue: Rs,
        useDeferredValue: function(t, e) {
          var l = Ft();
          return qu(
            l,
            Dt.memoizedState,
            t,
            e
          );
        },
        useTransition: function() {
          var t = Gr(Nn)[0], e = Ft().memoizedState;
          return [
            typeof t == "boolean" ? t : Ol(t),
            e
          ];
        },
        useSyncExternalStore: pu,
        useId: Yu,
        useHostTransitionStatus: Bs,
        useFormState: zu,
        useActionState: zu,
        useOptimistic: function(t, e) {
          var l = Ft();
          return xu(l, Dt, t, e);
        },
        useMemoCache: Ts,
        useCacheRefresh: Ku
      };
      Uo.useEffectEvent = ju;
      var Lf = {
        readContext: Pt,
        use: Lr,
        useCallback: Hu,
        useContext: Pt,
        useEffect: Os,
        useImperativeHandle: Bu,
        useInsertionEffect: Ou,
        useLayoutEffect: Ru,
        useMemo: Uu,
        useReducer: Ms,
        useRef: Mu,
        useState: function() {
          return Ms(Nn);
        },
        useDebugValue: Rs,
        useDeferredValue: function(t, e) {
          var l = Ft();
          return Dt === null ? Ds(l, t, e) : qu(
            l,
            Dt.memoizedState,
            t,
            e
          );
        },
        useTransition: function() {
          var t = Ms(Nn)[0], e = Ft().memoizedState;
          return [
            typeof t == "boolean" ? t : Ol(t),
            e
          ];
        },
        useSyncExternalStore: pu,
        useId: Yu,
        useHostTransitionStatus: Bs,
        useFormState: Cu,
        useActionState: Cu,
        useOptimistic: function(t, e) {
          var l = Ft();
          return Dt !== null ? xu(l, Dt, t, e) : (l.baseState = t, [t, l.queue.dispatch]);
        },
        useMemoCache: Ts,
        useCacheRefresh: Ku
      };
      Lf.useEffectEvent = ju;
      var qo = {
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
      }, Lo = Error(s(461)), ee = !1, Go = {
        dehydrated: null,
        treeContext: null,
        retryLane: 0,
        hydrationErrors: null
      }, Dn = !1, ne = !1, Yo = !1, Gf = typeof WeakSet == "function" ? WeakSet : Set, ce = null, ae = null, Ae = !1, rn = null, ol = 8192, wb = {
        getCacheForType: function(t) {
          var e = Pt(Kt), l = e.data.get(t);
          return l === void 0 && (l = t(), e.data.set(t, l)), l;
        },
        cacheSignal: function() {
          return Pt(Kt).controller.signal;
        }
      }, xi = 0, wi = 1, _i = 2, ki = 3, Si = 4;
      if (typeof Symbol == "function" && Symbol.for) {
        var Il = Symbol.for;
        xi = Il("selector.component"), wi = Il("selector.has_pseudo_class"), _i = Il("selector.role"), ki = Il("selector.test_id"), Si = Il("selector.text");
      }
      var _b = typeof WeakMap == "function" ? WeakMap : Map, Nt = 0, Bt = null, zt = null, Tt = 0, Rt = 0, Ye = null, ea = !1, cl = !1, Ko = !1, Bn = 0, $t = 0, na = 0, ja = 0, Vo = 0, Ke = 0, ul = 0, Pl = null, je = null, Qo = !1, Ei = 0, Yf = 0, tr = 1 / 0, Ni = null, aa = null, re = 0, la = null, dl = null, Hn = 0, Xo = 0, Zo = null, Kf = null, er = 0, Jo = null;
      return Et.attemptContinuousHydration = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var e = ya(t, 67108864);
          e !== null && Ce(e, t, 67108864), mo(t, 67108864);
        }
      }, Et.attemptHydrationAtCurrentPriority = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var e = Be();
          e = S(e);
          var l = ya(t, e);
          l !== null && Ce(l, t, e), mo(t, e);
        }
      }, Et.attemptSynchronousHydration = function(t) {
        switch (t.tag) {
          case 3:
            if (t = t.stateNode, t.current.memoizedState.isDehydrated) {
              var e = C(t.pendingLanes);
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
            e = ya(t, 2), e !== null && Ce(e, t, 2), Hd(), mo(t, 2);
        }
      }, Et.batchedUpdates = function(t, e) {
        return t(e);
      }, Et.createComponentSelector = function(t) {
        return { $$typeof: xi, value: t };
      }, Et.createContainer = function(t, e, l, o, f, m, _, O, $, P) {
        return ef(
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
        return { $$typeof: wi, value: t };
      }, Et.createHydrationContainer = function(t, e, l, o, f, m, _, O, $, P, at, et, st, xt) {
        return t = ef(
          l,
          o,
          !0,
          t,
          f,
          m,
          O,
          xt,
          $,
          P,
          at,
          et
        ), t.context = nf(null), l = t.current, o = Be(), o = S(o), f = Kn(o), f.callback = e ?? null, Vn(l, f, o), e = o, t.current.lanes = e, W(t, e), Re(t), t;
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
        return { $$typeof: _i, value: t };
      }, Et.createTestNameSelector = function(t) {
        return { $$typeof: ki, value: t };
      }, Et.createTextSelector = function(t) {
        return { $$typeof: Si, value: t };
      }, Et.defaultOnCaughtError = function(t) {
        console.error(t);
      }, Et.defaultOnRecoverableError = function(t) {
        Rf(t);
      }, Et.defaultOnUncaughtError = function(t) {
        Rf(t);
      }, Et.deferredUpdates = function(t) {
        var e = mt.T, l = jn();
        try {
          return oe(32), mt.T = null, t();
        } finally {
          oe(l), mt.T = e;
        }
      }, Et.discreteUpdates = function(t, e, l, o, f) {
        var m = mt.T, _ = jn();
        try {
          return oe(2), mt.T = null, t(e, l, o, f);
        } finally {
          oe(_), mt.T = m, Nt === 0 && (tr = Me() + 500);
        }
      }, Et.findAllNodes = ro, Et.findBoundingRects = function(t, e) {
        if (!Kl) throw Error(s(363));
        e = ro(t, e), t = [];
        for (var l = 0; l < e.length; l++)
          t.push(a0(e[l]));
        for (e = t.length - 1; 0 < e; e--) {
          l = t[e];
          for (var o = l.x, f = o + l.width, m = l.y, _ = m + l.height, O = e - 1; 0 <= O; O--)
            if (e !== O) {
              var $ = t[O], P = $.x, at = P + $.width, et = $.y, st = et + $.height;
              if (o >= P && m >= et && f <= at && _ <= st) {
                t.splice(e, 1);
                break;
              } else if (o !== P || l.width !== $.width || st < m || et > _) {
                if (!(m !== et || l.height !== $.height || at < o || P > f)) {
                  P > o && ($.width += P - o, $.x = o), at < f && ($.width = f - P), t.splice(e, 1);
                  break;
                }
              } else {
                et > m && ($.height += et - m, $.y = m), st < _ && ($.height = _ - et), t.splice(e, 1);
                break;
              }
            }
        }
        return t;
      }, Et.findHostInstance = af, Et.findHostInstanceWithNoPortals = function(t) {
        return t = u(t), t = t !== null ? v(t) : null, t === null ? null : Yl(t.stateNode);
      }, Et.findHostInstanceWithWarning = function(t) {
        return af(t);
      }, Et.flushPassiveEffects = Gl, Et.flushSyncFromReconciler = function(t) {
        var e = Nt;
        Nt |= 1;
        var l = mt.T, o = jn();
        try {
          if (oe(2), mt.T = null, t)
            return t();
        } finally {
          oe(o), mt.T = l, Nt = e, (Nt & 6) === 0 && Yn(0);
        }
      }, Et.flushSyncWork = Hd, Et.focusWithin = function(t, e) {
        if (!Kl) throw Error(s(363));
        for (t = no(t), e = Od(t, e), e = Array.from(e), t = 0; t < e.length; ) {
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
        if (!Kl) throw Error(s(363));
        var l = 0, o = [];
        t = [no(t), 0];
        for (var f = 0; f < t.length; ) {
          var m = t[f++], _ = m.tag, O = t[f++], $ = e[O];
          if ((_ !== 5 && _ !== 26 && _ !== 27 || !Vl(m)) && (ao(m, $) && (o.push(lo($)), O++, O > l && (l = O)), O < e.length))
            for (m = m.child; m !== null; )
              t.push(m, O), m = m.sibling;
        }
        if (l < e.length) {
          for (t = []; l < e.length; l++)
            t.push(lo(e[l]));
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
          version: Dg,
          rendererPackageName: Bg,
          currentDispatcherRef: mt,
          reconcilerVersion: "19.2.0"
        };
        if (uf !== null && (t.rendererConfig = uf), typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u") t = !1;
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
        if (!Kl) throw Error(s(363));
        t = ro(t, e);
        var f = s0(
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
        if (t.tag !== 5) throw Error(s(476));
        var f = Gu(t).queue;
        Lu(
          t,
          f,
          e,
          Za,
          l === null ? i : function() {
            var m = Gu(t);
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
        return lf(
          f,
          m,
          t,
          e,
          l,
          o
        ), m;
      }, Et.updateContainerSync = function(t, e, l, o) {
        return lf(
          e.current,
          2,
          t,
          e,
          l,
          o
        ), 2;
      }, Et;
    }, n.exports.default = n.exports, Object.defineProperty(n.exports, "__esModule", { value: !0 });
  })(Io)), Io.exports;
}
var nm;
function av() {
  return nm || (nm = 1, Fo.exports = nv()), Fo.exports;
}
var lv = av();
const Tp = /* @__PURE__ */ Zc(lv);
var rv = zp(), ec = { exports: {} }, Un = {};
/**
 * @license React
 * react-reconciler-constants.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var am;
function iv() {
  return am || (am = 1, Un.ConcurrentRoot = 1, Un.ContinuousEventPriority = 8, Un.DefaultEventPriority = 32, Un.DiscreteEventPriority = 2, Un.IdleEventPriority = 268435456, Un.LegacyRoot = 0, Un.NoEventPriority = 0), Un;
}
var lm;
function sv() {
  return lm || (lm = 1, ec.exports = iv()), ec.exports;
}
var yl = sv();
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
const Cp = ["accent", "panel-bg", "surface-0", "surface-1", "surface-dim", "overlay-0", "overlay-1", "text", "subtext-0", "mauve", "green", "yellow", "red", "blue", "teal", "peach", "backdrop", "card-bg"], yc = 16, _r = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active"]), ov = [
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
], rm = {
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
}, cv = /* @__PURE__ */ new Set([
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
]), Mp = {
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
}, xc = ["font-size", "color", ...new Set([...Object.keys(Mp), ...Object.keys(Ap)].filter((n) => n !== "font-size" && n !== "color"))], uv = new Set(xc);
function ge(n, a = " ") {
  const r = [];
  let i = 0, s = "";
  for (let c = 0; c < n.length; c++) {
    const d = n[c];
    if (d === "(" ? i++ : d === ")" && i--, i === 0 && (a === " " ? /\s/.test(d) : d === a)) {
      (s.trim() || a !== " ") && r.push(s.trim()), s = "";
      continue;
    }
    s += d;
  }
  return (s.trim() || a !== " " && r.length) && r.push(s.trim()), r;
}
function wc(n, a, r = 0) {
  if (r > 32) return null;
  let i = "", s = 0;
  for (; ; ) {
    const c = n.indexOf("var(", s);
    if (c < 0)
      return i += n.slice(s), i;
    i += n.slice(s, c);
    let d = 1, u = c + 4;
    for (; u < n.length && d; u++)
      n[u] === "(" ? d++ : n[u] === ")" && d--;
    const p = n.slice(c + 4, u - 1), v = ge(p, ","), b = v[0].trim(), g = v.length > 1 ? p.slice(p.indexOf(",") + 1).trim() : null;
    let y = a(b);
    if ((y == null || y === "initial") && (y = g), y == null) return null;
    const k = wc(y, a, r + 1);
    if (k === null) return null;
    i += k, s = u;
  }
}
function dv(n) {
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
function fa(n, a) {
  const r = dv(n.trim().replace(/env\(\s*safe-area-inset-(?:top|right|bottom|left)\s*(?:,[^()]*)?\)/gi, "0px"));
  if (!r) return null;
  let i = 0;
  const s = ({ num: y, unit: k }) => {
    switch (k) {
      case "":
        return { px: 0, pct: 0, num: y, unitless: !0 };
      case "px":
        return { px: y, pct: 0, num: 0 };
      case "rem":
        return { px: y * yc, pct: 0, num: 0 };
      case "em":
        return { px: y * (a.fontSize ?? yc), pct: 0, num: 0 };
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
  }, c = (y, k, N) => y && k ? { px: y.px + N * k.px, pct: y.pct + N * k.pct, num: y.num + N * k.num, unitless: y.unitless && k.unitless } : null, d = (y, k) => y ? { px: y.px * k, pct: y.pct * k, num: y.num * k, unitless: y.unitless } : null, u = (y) => y && y.unitless;
  function p() {
    const y = r[i++];
    if (!y) return null;
    if (y.num !== void 0) return s(y);
    if (y.op === "(") {
      const k = b();
      return r[i]?.op !== ")" ? null : (i++, k);
    }
    if (y.op === "-" || y.op === "+") {
      const k = p();
      return y.op === "-" ? d(k, -1) : k;
    }
    if (y.fn) {
      const k = [];
      for (; ; ) {
        k.push(b());
        const C = r[i++];
        if (!C) return null;
        if (C.op === ")") break;
        if (C.op !== ",") return null;
      }
      if (k.some((C) => !C)) return null;
      if (y.fn === "calc") return k[0];
      if (!(k.every((C) => !C.pct) || k.every((C) => !C.px && !C.num))) return null;
      const T = (C) => C.px + C.pct + C.num;
      return y.fn === "min" ? k.reduce((C, U) => T(U) < T(C) ? U : C) : y.fn === "max" ? k.reduce((C, U) => T(U) > T(C) ? U : C) : y.fn === "clamp" && k.length === 3 ? T(k[1]) < T(k[0]) ? k[0] : T(k[1]) > T(k[2]) ? k[2] : k[1] : null;
    }
    return null;
  }
  function v() {
    let y = p();
    for (; r[i] && (r[i].op === "*" || r[i].op === "/"); ) {
      const k = r[i++].op, N = p();
      if (!y || !N) return null;
      k === "*" ? y = u(N) ? d(y, N.num) : u(y) ? d(N, y.num) : null : y = u(N) && N.num !== 0 ? d(y, 1 / N.num) : null;
    }
    return y;
  }
  function b() {
    let y = v();
    for (; r[i] && (r[i].op === "+" || r[i].op === "-"); ) {
      const k = r[i++].op;
      y = c(y, v(), k === "-" ? -1 : 1);
    }
    return y;
  }
  const g = b();
  return i !== r.length || !g ? null : g;
}
function _c(n, a) {
  const r = n.trim().toLowerCase();
  if (/^(auto|none|normal|fit-content|max-content|min-content|medium|thin|thick)$/.test(r))
    return r === "thin" ? { px: 1 } : r === "medium" ? { px: 3 } : r === "thick" ? { px: 5 } : r;
  const i = fa(r, a);
  return i ? i.unitless ? i.num === 0 ? { px: 0 } : { expr: n.trim() } : i.pct && (i.px || i.num) ? { expr: n.trim() } : i.pct ? { pct: i.pct } : { px: fv(i.px) } : { expr: n.trim() };
}
const fv = (n) => Number.isFinite(n) ? n : n > 0 ? 34e37 : -34e37, Ti = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0"), mv = ([n, a, r, i]) => `#${Ti(n)}${Ti(a)}${Ti(r)}${Ti(i * 255)}`;
function im(n) {
  const a = n.slice(1), r = a.length <= 4 ? a.split("").map((s) => s + s).join("") : a;
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(r)) return null;
  const i = (s) => parseInt(r.slice(s, s + 2), 16);
  return [i(0), i(2), i(4), r.length === 8 ? i(6) / 255 : 1];
}
function $i(n, a) {
  const r = n.trim().toLowerCase();
  if (r === "currentcolor") return "currentcolor";
  const i = /^perchtoken\(([a-z0-9-]+)\)$/.exec(r);
  if (i) {
    const v = a(i[1]), b = v && im(v);
    return b ? { rgba: b, token: i[1] } : null;
  }
  if (r.startsWith("#")) {
    const v = im(r);
    return v ? { rgba: v, token: null } : null;
  }
  if (rm[r]) return { rgba: [...rm[r]], token: null };
  const s = /^(rgba?|color-mix)\((.*)\)$/s.exec(r);
  if (!s) return null;
  if (s[1] === "color-mix") {
    const v = ge(s[2], ",");
    if (v.length !== 3 || !/^in\s+(srgb|srgb-linear|oklab|lab|oklch|lch|hsl|xyz)/.test(v[0])) return null;
    const b = (H) => {
      const Z = ge(H), F = Z.findIndex((V) => /%$/.test(V)), R = F >= 0 ? parseFloat(Z[F]) / 100 : null;
      return { color: $i(Z.filter((V, q) => q !== F).join(" "), a), pct: R };
    }, g = b(v[1]), y = b(v[2]);
    if (!g.color || !y.color || g.color === "currentcolor" || y.color === "currentcolor") return null;
    let k = g.pct, N = y.pct;
    k === null && N === null ? (k = 0.5, N = 0.5) : k === null ? k = 1 - N : N === null && (N = 1 - k);
    const T = k + N, C = T < 1 ? T : 1;
    k /= T, N /= T;
    const [U, E, X, K] = g.color.rgba, [G, W, w, h] = y.color.rgba, x = K * k + h * N, z = (H, Z) => x === 0 ? 0 : (H * K * k + Z * h * N) / x, S = [z(U, G), z(E, W), z(X, w), x * C], M = h === 0 ? g.color.token : K === 0 ? y.color.token : null;
    return { rgba: S, token: M };
  }
  const c = s[2].includes(",") ? ge(s[2], ",") : ge(s[2].replace("/", " / ")).filter((v) => v !== "/");
  if (c.length < 3) return null;
  const d = (v) => v.endsWith("%") ? parseFloat(v) / 100 * 255 : parseFloat(v), u = c[3] === void 0 ? 1 : c[3].endsWith("%") ? parseFloat(c[3]) / 100 : parseFloat(c[3]), p = [d(c[0]), d(c[1]), d(c[2]), u];
  return p.some((v) => Number.isNaN(v)) ? null : { rgba: p, token: null };
}
const dr = ["top", "right", "bottom", "left"], pv = ["top-left", "top-right", "bottom-right", "bottom-left"], Ci = (n) => [n[0], n[1] ?? n[0], n[2] ?? n[0], n[3] ?? n[1] ?? n[0]], sm = /* @__PURE__ */ new Set(["none", "hidden", "solid", "dashed", "dotted", "double", "groove", "ridge", "inset", "outset"]);
function kc(n, a) {
  const r = a.trim(), i = () => ge(r);
  switch (n) {
    case "padding":
    case "margin": {
      const s = Ci(i());
      return dr.map((c, d) => [`${n}-${c}`, s[d]]);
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
      const s = Ci(i());
      return dr.map((c, d) => [c, s[d]]);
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
      const s = n.split("-")[1], c = Ci(i());
      return dr.map((d, u) => [`border-${d}-${s}`, c[u]]);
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
      const s = n === "border" ? dr : n === "border-inline" ? ["left", "right"] : n === "border-block" ? ["top", "bottom"] : n === "border-inline-start" ? ["left"] : n === "border-inline-end" ? ["right"] : [n.slice(7)];
      let c = "medium", d = "none", u = "currentcolor";
      if (r !== "none" && r !== "0")
        for (const p of i())
          sm.has(p) ? d = p : /^(thin|medium|thick|-?[\d.]|calc\()/.test(p) ? c = p : u = p;
      else r === "0" && (c = "0");
      return s.flatMap((p) => [[`border-${p}-width`, c], [`border-${p}-style`, d], [`border-${p}-color`, u]]);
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
      const s = Ci(ge(r.split("/")[0]));
      return pv.map((c, d) => [`border-${c}-radius`, s[d]]);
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
      return r === "none" ? [["background-color", "transparent"], ["background-image", "none"]] : $i(r, () => "#000000") ? [["background-color", r], ["background-image", "none"]] : [["background-color", "transparent"], ["background-image", r]];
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
      return kc("gap", r);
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
      const s = i(), c = s.filter((u) => /^[\d.]+$/.test(u)), d = s.find((u) => !/^[\d.]+$/.test(u));
      return [["flex-grow", c[0] ?? "1"], ["flex-shrink", c[1] ?? "1"], ["flex-basis", d ?? (c.length ? "0%" : "auto")]];
    }
    case "flex-flow": {
      const s = [];
      for (const c of i()) s.push(/wrap/.test(c) ? ["flex-wrap", c] : ["flex-direction", c]);
      return s;
    }
    case "outline": {
      if (r === "none" || r === "0") return [["outline-style", "none"], ["outline-width", "medium"], ["outline-color", "currentcolor"]];
      let s = "medium", c = "none", d = "currentcolor";
      for (const u of i())
        sm.has(u) || u === "auto" ? c = u : /^(thin|medium|thick|-?[\d.]|calc\()/.test(u) ? s = u : d = u;
      return [["outline-width", s], ["outline-style", c], ["outline-color", d]];
    }
    case "transition": {
      if (r === "none") return [["transition-property", "none"], ["transition-duration", "0s"]];
      const s = ge(r, ","), c = s.map((u) => ge(u).find((p) => !/^[\d.]+m?s$/.test(p) && !/^(ease|linear|step|cubic)/.test(p)) ?? "all"), d = s.map((u) => ge(u).find((p) => /^[\d.]+m?s$/.test(p)) ?? "0s");
      return [["transition-property", c.join(", ")], ["transition-duration", d.join(", ")]];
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
function hv(n, a) {
  return n ? ge(n, ",").some((r) => {
    let i = r.trim().toLowerCase(), s = !1;
    i.startsWith("not ") && (s = !0, i = i.slice(4)), i.startsWith("only ") && (i = i.slice(5));
    const c = i.split(/\s+and\s+/).every((d) => {
      if (d = d.trim(), d === "all" || d === "screen") return !0;
      if (d === "print") return !1;
      const u = /^\((.+)\)$/.exec(d);
      if (!u) return !1;
      const p = u[1].trim(), v = /^([a-z-]+)\s*:\s*(.+)$/.exec(p);
      if (v) {
        const [, g, y] = v, k = (N) => {
          const T = _c(N, { viewport: a });
          return typeof T == "object" && "px" in T ? T.px : NaN;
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
      const b = /^(width|height)\s*(>=|<=|>|<|=)\s*(.+)$/.exec(p);
      if (b) {
        const g = b[1] === "width" ? a.width : a.height, y = _c(b[3], { viewport: a }), k = typeof y == "object" && "px" in y ? y.px : NaN;
        switch (b[2]) {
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
function gv(n, a) {
  const r = a[a.length - 1].compound;
  return us(r)[0] ?? n;
}
function bv(n) {
  const a = (r) => r.some((i) => _r.has(i.name) || (i.list ?? []).some((s) => s.some(({ compound: c }) => a(c.pseudos))));
  return a(n[n.length - 1].compound.pseudos);
}
function vv(n) {
  const a = /* @__PURE__ */ new Set(), r = /* @__PURE__ */ new Set(), i = (s, c) => {
    s.forEach(({ compound: d }, u) => {
      const p = c && u === s.length - 1;
      for (const v of d.pseudos)
        if (_r.has(v.name) && (p ? a : r).add(v.name), v.list && v.name !== "not") for (const b of v.list) i(b, p);
    });
  };
  return i(n, !0), { subject: a, ancestor: r };
}
function us(n) {
  const a = [...n.classes];
  for (const r of n.pseudos)
    if (!(r.name !== "is" && r.name !== "where"))
      for (const i of r.list) i.length === 1 && a.push(...us(i[0].compound));
  return a;
}
function yv(n, a) {
  const r = (i, s) => {
    i.forEach(({ compound: c }, d) => {
      const u = s && d === i.length - 1, p = c.pseudos.filter((v) => _r.has(v.name)).map((v) => v.name);
      if (!u) for (const v of p) for (const b of us(c)) a.add(`${v}:${b}`);
      for (const v of c.pseudos) if (v.list && v.name !== "not") for (const b of v.list) r(b, u);
    });
  };
  r(n, !0);
}
function xv(n, a) {
  const r = (s, c = /* @__PURE__ */ new Set()) => {
    for (const d of s.pseudos) {
      _r.has(d.name) && c.add(d.name);
      for (const u of d.list ?? []) for (const p of u) r(p.compound, c);
    }
    return c;
  }, i = (s, c) => {
    s.forEach(({ compound: d }, u) => {
      if (u === s.length - 1) {
        for (const v of d.pseudos) for (const b of v.list ?? []) i(b);
        return;
      }
      const p = us(d);
      for (const v of r(d)) for (const b of p.length ? p : ["*"]) a.add(`${v}:${b}`);
    });
  };
  i(n);
}
class wv {
  constructor(a) {
    this.properties = a.properties ?? {}, this.rules = [], this.skipped = 0, this.index = /* @__PURE__ */ new Map(), this.trackedStates = /* @__PURE__ */ new Set(), this.stateReads = /* @__PURE__ */ new Set(), this.dependsCache = /* @__PURE__ */ new Map(), this.candidateCache = /* @__PURE__ */ new Map(), this.selectorAttrs = /* @__PURE__ */ new Set(), this.subjectAttrs = /* @__PURE__ */ new Set();
    const r = (c, d) => {
      const u = d[d.length - 1].compound;
      for (const v of u.attrs) this.subjectAttrs.add(v.name);
      const p = u.classes.length ? `.${u.classes[0]}` : u.tag && u.tag !== "*" ? u.tag : "*";
      this.index.has(p) || this.index.set(p, []), this.index.get(p).push(c);
    };
    let i = 0;
    const s = (c, d) => {
      for (const [u, p, v, b] of c)
        for (const g of Vc(u)) {
          let y;
          try {
            y = Qc(g);
          } catch (C) {
            if (C instanceof he) {
              this.skipped++;
              continue;
            }
            throw C;
          }
          const k = vv(y);
          Rp(y, this.selectorAttrs), yv(y, this.trackedStates), xv(y, this.stateReads);
          const N = y[y.length - 1].compound.pseudoElement, T = { steps: y, media: p, layer: v, origin: d, order: i++, specificity: bp(y), decls: b, states: k, pseudo: N, own: Ev(y), assumed: bv(y), above: kv(y), source: d === 0 ? `ua:${y[y.length - 1].compound.tag ?? "*"}` : gv(g, y) };
          this.rules.push(T), r(T, y);
        }
    };
    s(ov.map(([c, d]) => [c, null, 0, Object.entries(d)]), 0), s(a.rules, 1);
  }
  /** Rules that may match `element` (by its classes, its tag, and the universal ones), or its `pseudo` box
   * (`before`, `after`). */
  candidates(a, r = null, i = null) {
    const s = `${a.tagName} ${a.className}|${r ?? ""}|${i ?? ""}`, c = this.candidateCache.get(s);
    if (c) return c;
    if (i !== null) {
      const b = this.candidates(a, r).filter((g) => {
        const y = g.reads ??= Sc(g.steps);
        return (y.has || y.focusWithin) === i;
      });
      return this.candidateCache.set(s, b), b;
    }
    const d = [], u = /* @__PURE__ */ new Set(), p = new Set(a.classList), v = (b) => {
      if (b) for (const g of b) !u.has(g) && g.pseudo === r && (u.add(g), jp(g.steps[g.steps.length - 1].compound, a.tagName, p) && d.push(g));
    };
    for (const b of a.classList) v(this.index.get(`.${b}`));
    return v(this.index.get(a.tagName)), v(this.index.get("*")), this.candidateCache.set(s, d), d;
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
    const r = (u) => a.getAttribute?.(u) != null;
    let i = `${a.tagName} ${a.className}`;
    for (const u of this.subjectAttrs) r(u) && (i += ` [${u}]`);
    let s = this.dependsCache.get(i);
    if (s) return s;
    s = { anc: !1, pos: !1, nth: !1, ancPos: !1, has: !1, focusWithin: !1 };
    const c = /* @__PURE__ */ new Set(), d = (u) => {
      for (const p of u ?? []) {
        if (c.has(p) || !p.steps[p.steps.length - 1].compound.attrs.every((b) => r(b.name))) continue;
        c.add(p);
        const v = p.reads ??= Sc(p.steps);
        s.anc ||= v.anc, s.pos ||= v.pos, s.nth ||= v.nth, s.ancPos ||= v.ancPos, s.has ||= v.has, s.focusWithin ||= v.focusWithin;
      }
    };
    for (const u of a.classList) d(this.index.get(`.${u}`));
    return d(this.index.get(a.tagName)), d(this.index.get("*")), this.dependsCache.set(i, s), s;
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
function jp(n, a, r) {
  if (n.tag && n.tag !== "*" && n.tag !== a) return !1;
  for (const i of n.classes) if (!r.has(i)) return !1;
  for (const i of n.pseudos) {
    if (i.name === "has") return !0;
    if (i.name === "root" && a !== "html" || (i.name === "where" || i.name === "is") && i.list.every((s) => s.length === 1 && !jp(s[0].compound, a, r))) return !1;
  }
  return !0;
}
const _v = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "nth-child"]);
function kv(n) {
  const a = [];
  for (let r = n.length - 1; r > 0 && !(n[r].combinator !== " " && n[r].combinator !== ">"); r--)
    a.push(...n[r - 1].compound.classes);
  return a;
}
function Op(n) {
  const a = n.parentElement;
  if (!a) return Sv;
  const r = Op(a), i = n.aboveCache;
  if (i && i.parent === a && i.name === a.className && i.base === r) return i.set;
  const s = a.classSet, c = s.size === 0 ? r : /* @__PURE__ */ new Set([...r, ...s]);
  return n.aboveCache = { parent: a, name: a.className, base: r, set: c }, c;
}
const Sv = /* @__PURE__ */ new Set();
function Ev(n) {
  if (n.length !== 1) return !1;
  const { compound: a } = n[0];
  return !a.id && !a.attrs.length && a.pseudos.every((r) => _r.has(r.name) && r.name !== "focus-within");
}
function Rp(n, a) {
  for (const { compound: r } of n) {
    for (const i of r.attrs) a.add(i.name);
    for (const i of r.pseudos) for (const s of i.list ?? []) Rp(s, a);
  }
}
function Sc(n, a = !0, r = { anc: !1, pos: !1, nth: !1, ancPos: !1, has: !1, focusWithin: !1 }) {
  return n.forEach((i, s) => {
    const c = a && s === n.length - 1;
    c || (r.anc = !0);
    for (const d of i.compound.pseudos)
      if (_v.has(d.name) && (c ? r.pos = !0 : r.ancPos = !0, d.name === "nth-child" && c && (r.nth = !0)), d.name === "has" && (r.has = !0), d.name === "focus-within" && (r.focusWithin = !0), d.list && d.name !== "has") for (const u of d.list) Sc(u, c, r);
  }), r;
}
const Nv = /* @__PURE__ */ new Set(["opacity", "z-index", "flex-grow", "flex-shrink", "font-weight", "line-height", "flex", "order", "-webkit-line-clamp", "zoom"]);
function om(n) {
  if (!n || typeof n != "object") return [];
  const a = [];
  for (const [r, i] of Object.entries(n)) {
    if (i == null || i === "" || typeof i == "boolean") continue;
    const s = r.startsWith("--") ? r : r.replace(/[A-Z]/g, (d) => `-${d.toLowerCase()}`).replace(/^(webkit|moz|ms)-/, "-$1-"), c = typeof i == "number" && i !== 0 && !Nv.has(s) && !s.startsWith("--") ? `${i}px` : String(i);
    a.push([s, c]);
  }
  return a;
}
const zv = { className: "class", htmlFor: "for", tabIndex: "tabindex" };
function cm(n) {
  if (n.tagName !== "svg") return [];
  const a = [];
  for (const r of ["width", "height"]) {
    const i = n.getAttribute(r);
    i !== null && a.push([r, /^[\d.]+$/.test(i) ? `${i}px` : i]);
  }
  return a;
}
const Tv = (n, a) => n.important - a.important || n.origin - a.origin || n.layer - a.layer || n.specificity[0] - a.specificity[0] || n.specificity[1] - a.specificity[1] || n.specificity[2] - a.specificity[2] || n.order - a.order;
class Cv {
  constructor(a, { theme: r, viewport: i }) {
    this.sheet = a, this.theme = r, this.viewport = i, this.parsed = /* @__PURE__ */ new Map(), this.computed = /* @__PURE__ */ new WeakMap(), this.rootComputed = /* @__PURE__ */ new Map(), this.media = /* @__PURE__ */ new Map(), this.ownMatches = /* @__PURE__ */ new Map(), this.pass = null, this.matched = /* @__PURE__ */ new Map(), this.signatures = /* @__PURE__ */ new Map(), this.nextSignature = 0;
  }
  mediaHolds(a) {
    if (!a.media) return !0;
    for (const r of a.media) {
      let i = this.media.get(r);
      if (i === void 0 && this.media.set(r, i = hv(r, this.viewport)), !i) return !1;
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
    let d = this.matched.get(c);
    d || (this.matched.size > 2e4 && (this.matched.clear(), this.signatures.clear()), this.matched.set(c, d = this.match(a, r, i, s, !1)));
    const u = this.match(a, r, i, s, !0);
    return u.length ? [...d, ...u] : d;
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
    let d = s.pos && i ? c(a) : "";
    if (s.ancPos) for (let y = i; y?.parentElement; y = y.parentElement) d += c(y);
    let u = "";
    for (const y in a.props ?? {}) {
      const k = zv[y] ?? y;
      if (!this.sheet.selectorAttrs.has(k)) continue;
      const N = a.getAttribute(k);
      N !== null && (u += `${k}=${N}`);
    }
    a.tagName === "details" && !("open" in (a.props ?? {})) && this.sheet.selectorAttrs.has("open") && a.getAttribute("open") !== null && (u += "open=");
    const p = a.state, v = a.props ?? {}, b = `${this.signature(i)}\0${a.tagName} ${a.className}#${a.getAttribute?.("id") ?? ""}[${u}]${+!!p?.hover}${+!!p?.focus}${+!!p?.active}${+!!p?.pointerFocus}${+!!v.disabled}${+!!v.checked}${+!!a.isDocumentRoot}@${d}`;
    let g = this.signatures.get(b);
    return g === void 0 && this.signatures.set(b, g = this.nextSignature++), a.signatureIn = { pass: this.pass, id: g }, g;
  }
  /** Everything of `element` its own style is computed from, its parent's style aside (`signature`, presentational
   * attributes, inline style, `hidden`): elements with equal keys under one parent style compute alike. */
  partKey(a) {
    const r = cm(a), i = om(a.inlineStyle ?? a.props?.style);
    return `${this.signature(a)}|${r.length ? JSON.stringify(r) : ""}|${i.length ? JSON.stringify(i) : ""}|${+!!a.hidden}`;
  }
  /** `matching` without the memo; with `live` true only the rules that read descendants or focus, false the others. */
  match(a, r, i = null, s = null, c = null) {
    const u = { state: (T, C, U) => {
      if (C === "disabled") return !!T.props?.disabled && ["button", "input", "select", "textarea", "fieldset"].includes(T.tagName);
      if (C === "enabled") return !T.props?.disabled && ["button", "input", "select", "textarea"].includes(T.tagName);
      if (C === "checked") return !!T.props?.checked;
      if (r === "*") return !0;
      if (C === "focus-within") {
        const E = T.ownerDocument?.activeElement;
        return !!E && E !== T.ownerDocument.body && typeof T.contains == "function" && T.contains(E);
      }
      return U ? r.has(C) : C === "focus-visible" ? !!T.state?.focus && !T.state?.pointerFocus : !!T.state?.[C];
    }, pseudo: i }, p = c === null ? this.sheet.candidates(a, i) : this.sheet.candidates(a, i, c), v = `${a.tagName} ${a.className}|${i ?? ""}|${c ?? ""}|${r === "*" ? "*" : [...r].sort().join(",")}`;
    let b = this.ownMatches.get(v);
    b || (b = new Set(p.filter((T) => T.own && this.mediaHolds(T) && pc(a, T.steps, u))), this.ownMatches.set(v, b));
    let g = null;
    const y = (T) => T.above.length ? (g ??= Op(a), T.above.every((C) => g.has(C))) : !0, k = s && r !== "*" ? s[i ?? ""] ??= /* @__PURE__ */ new Map() : null, N = (T) => this.mediaHolds(T) && y(T) && pc(a, T.steps, u);
    return p.filter((T) => {
      if (T.own) return b.has(T);
      if (!k || T.assumed) return N(T);
      let C = k.get(T);
      return C === void 0 && k.set(T, C = N(T)), C;
    });
  }
  /** `element`'s computed style, or with `pseudo` (`before`, `after`) that of its pseudo-element's box, whose parent
   * is the element (pass the element's own computed style as `parent`). */
  compute(a, r, i = /* @__PURE__ */ new Set(), s = null, c = null) {
    const d = this.matching(a, i, s, c), u = s ? [] : cm(a), p = s ? [] : om(a.inlineStyle ?? a.props?.style);
    let v = this.rootComputed;
    r && (v = this.computed.get(r.values), v || this.computed.set(r.values, v = /* @__PURE__ */ new Map()));
    const b = `${d.map((y) => y.order).join(",")}|${u.length ? JSON.stringify(u) : ""}|${p.length ? JSON.stringify(p) : ""}`;
    let g = v.get(b);
    return g || v.set(b, g = this.cascade(d, u, p, r)), { ...g, rules: d, element: a, shared: g };
  }
  /** The computed style from the matched `rules`, presentational `attrs`, `inline` declarations and the parent's. */
  cascade(a, r, i, s) {
    const c = [];
    for (const w of a)
      for (const [h, x, z] of w.decls) c.push({ prop: h, value: x, important: z ? 1 : 0, origin: w.origin === 0 ? 0 : 2, layer: w.layer, specificity: w.specificity, order: w.order, source: w.source });
    for (const [w, h] of r) c.push({ prop: w, value: h, important: 0, origin: 1, layer: 0, specificity: [0, 0, 0], order: 0, source: `attr:${w}` });
    for (const [w, h] of i) c.push({ prop: w, value: h, important: 0, origin: 3, layer: 0, specificity: [1, 0, 0], order: 0, source: "style" });
    c.sort(Tv);
    const d = this.sheet.properties, u = Object.create(s?.customs ?? null), p = /* @__PURE__ */ new Map(), v = /* @__PURE__ */ new Map();
    for (const w of c) w.prop.startsWith("--") && v.set(w.prop, w.value);
    if (!s && this.theme) for (const w of Cp) this.theme[w] && v.set(`--${w}`, `perchtoken(${w})`);
    const b = (w) => {
      if (p.has(w)) return p.get(w);
      const h = d[w];
      return h && !h.inherits ? h.initial ?? null : w in u ? u[w] : h?.initial ?? null;
    }, g = /* @__PURE__ */ new Set(), y = (w) => {
      if (!v.has(w)) return b(w);
      if (g.has(w)) return null;
      g.add(w);
      const h = wc(v.get(w), y);
      return g.delete(w), v.delete(w), p.set(w, h), (!d[w] || d[w].inherits) && (u[w] = h), h;
    };
    for (const w of [...v.keys()]) y(w);
    const k = /* @__PURE__ */ new Map();
    for (const w of c) {
      if (w.prop.startsWith("--")) continue;
      const h = wc(w.value, b);
      if (h === null) {
        for (const [x] of kc(w.prop, "unset")) k.set(x, { value: "unset", source: w.source, origin: w.origin });
        continue;
      }
      for (const [x, z] of kc(w.prop, h)) k.set(x, { value: z, source: w.source, origin: w.origin });
    }
    const N = {}, T = {}, C = /* @__PURE__ */ new Set(), U = /* @__PURE__ */ new Set(), E = s?.values, X = { fontSize: E?.["font-size"] ?? yc, viewport: this.viewport }, K = (w, h) => {
      if (/currentcolor/i.test(h)) return this.parseValue(w, h, X, N, E);
      const x = `${w}\0${h}\0${X.fontSize}`;
      let z = this.parsed.get(x);
      return z === void 0 && this.parsed.set(x, z = this.parseValue(w, h, X, N, E)), z;
    }, G = k.size ? [...xc, ...[...k.keys()].filter((w) => !uv.has(w))] : xc;
    for (const w of G) {
      const h = k.get(w);
      let x = h?.value;
      const z = cv.has(w);
      if ((x === void 0 || x === "unset" || x === "revert" || x === "revert-layer") && (x = z ? "inherit" : "initial"), h && (T[w] = h.source, h.origin !== 0 && C.add(w)), x === "inherit" && E && w in E) {
        N[w] = E[w], U.add(w);
        continue;
      }
      (x === "inherit" || x === "initial") && (x = z ? Ap[w] : Mp[w]), N[w] = K(w, x), w === "font-size" && (X.fontSize = N["font-size"]);
    }
    for (const w of dr) {
      const h = N[`border-${w}-style`];
      (h === "none" || h === "hidden") && (N[`border-${w}-width`] = { px: 0 });
    }
    N["outline-style"] === "none" && (N["outline-width"] = { px: 0 });
    const W = E?.display;
    return (W === "flex" || W === "inline-flex" || W === "grid" || W === "inline-grid") && N.position !== "absolute" && N.position !== "fixed" && (N.display = um(N.display)), (N.position === "absolute" || N.position === "fixed") && (N.display = um(N.display)), { values: N, sources: T, own: C, inherited: U, customs: u };
  }
  parseValue(a, r, i, s, c) {
    const d = String(r).trim();
    switch (a) {
      case "font-size": {
        const u = d.toLowerCase(), p = { "xx-small": 9, "x-small": 10, small: 13, medium: 16, large: 18, "x-large": 24, "xx-large": 32 };
        if (p[u]) return p[u];
        if (u === "smaller") return i.fontSize / 1.2;
        if (u === "larger") return i.fontSize * 1.2;
        const v = fa(u, { fontSize: i.fontSize, viewport: i.viewport });
        return !v || v.num ? i.fontSize : v.px + v.pct / 100 * i.fontSize;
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
        const p = fa(u, { fontSize: i.fontSize, viewport: i.viewport });
        return p ? p.unitless ? { factor: p.num } : { px: p.px + p.pct / 100 * i.fontSize } : { normal: !0 };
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
        const u = $i(d, (p) => this.themeHex(p));
        return u === "currentcolor" || !u ? c?.color ?? { rgba: [0, 0, 0, 1], token: null } : u;
      }
      case "background-color":
      case "border-top-color":
      case "border-right-color":
      case "border-bottom-color":
      case "border-left-color":
      case "outline-color": {
        const u = $i(d, (p) => this.themeHex(p));
        return u === "currentcolor" ? s.color : u ?? { rgba: [0, 0, 0, 0], token: null, unreadable: d };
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
        return _c(d, i);
      default:
        return d.toLowerCase().startsWith("var(") ? d : /^[a-z-]+$/i.test(d) ? d.toLowerCase() : d;
    }
  }
}
function um(n) {
  return n === "inline" || n === "inline-block" || n === "contents" ? "block" : n === "inline-flex" ? "flex" : n === "inline-grid" ? "grid" : n;
}
const Wi = (n) => n && n.rgba ? { value: mv(n.rgba), token: n.token ?? null } : null, Mv = { 9.28: 11, 9.92: 12, 10.4: 12, 10.88: 13, 11: 13, 11.2: 13, 11.52: 13, 12: 15, 12.5: 15, 13: 16, 14: 17, 16: 19 };
function Av(n, a) {
  const r = a?.(n);
  if (Number.isFinite(r)) return r;
  const i = Math.round(n * 100) / 100;
  return Mv[i] ?? Math.round(n * 1.2);
}
function mr(n, a) {
  const r = n["line-height"], i = n["font-size"];
  return r.normal ? Av(i, a) : r.factor !== void 0 ? r.factor * i : r.px;
}
const jv = (n) => ge(n, ",").map((a) => a.trim().replace(/^["']|["']$/g, "")).join(", ");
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
const Ov = "perch-native-description/1", Ve = Symbol("display"), Fi = {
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
}, Rv = ["w", "h", "min_w", "min_h", "max_w", "max_h", "top", "right", "bottom", "left", "pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "gap_x", "gap_y", "border_t", "border_r", "border_b", "border_l", "rounded_tl", "rounded_tr", "rounded_br", "rounded_bl"];
for (const n of Rv) Fi[n] = /^(w|h|min_|max_|top|right|bottom|left)/.test(n) ? "auto" : 0;
Fi.rounded = 0;
const Dv = /* @__PURE__ */ new Set([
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
]), Bv = /(-apple-system|blinkmacsystemfont|system-ui|segoe ui|sans-serif|times)/i, Hv = /(ui-monospace|sfmono|sf mono|menlo|monospace)/i, Uv = /^\s*["']?(ui-monospace|sfmono-regular|sf mono)["']?\s*(,|$)/i, qv = (n) => Uv.test(n ?? "") ? ".AppleSystemUIFontMonospaced" : Hv.test(n) ? "Menlo" : /^\s*system-ui\s*$/i.test(n ?? "") ? ".AppleSystemUIFont" : Bv.test(n) ? ".SystemUIFont" : jv(n).split(",")[0].trim(), Dp = {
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
}, dm = Object.keys(Dp), fm = Object.fromEntries(Object.entries(Dp).flatMap(([n, a], r) => a.map((i) => [i, 1 << r]))), mm = { pointerdown: "mouse_down", mousedown: "mouse_down", click: "click", keydown: "key_down", pointerup: "mouse_up", mouseup: "mouse_up" }, kr = (n) => {
  const a = n.props["data-testid"];
  if (a) return `${n.tagName}[data-testid="${a}"]`;
  if (n.props.id) return `${n.tagName}#${n.props.id}`;
  const r = n.classList.find((s) => !s.includes(":") && !s.includes("[")) ?? n.classList[0];
  if (r) return `${n.tagName}.${r}`;
  const i = n.parentElement;
  return i && i.tagName !== "body" ? `${kr(i)} > ${n.tagName}` : n.tagName;
};
class Lv {
  constructor() {
    this.map = /* @__PURE__ */ new Map();
  }
  add(a, r, i, s, c, d = "") {
    const u = `${a}|${r}|${i}|${s}`, p = this.map.get(u);
    if (p) {
      !p.elements.includes(c) && p.elements.length < 4 && p.elements.push(c), p.count++;
      return;
    }
    this.map.set(u, { kind: a, property: r, value: String(i), class: s ?? null, elements: [c], count: 1, ...d ? { note: d } : {} });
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
}, nc = /^(text|search|url|email|tel|password|number)$/, Gv = 162.13 / 12.8;
function Yv(n, a) {
  const r = typeof n == "object" && /^min\((.*)\)$/.exec(String(n?.expr ?? "").trim());
  if (!r) return;
  const i = ge(r[1], ",").map((s) => fa(s.trim(), { fontSize: a })).filter((s) => s && !s.pct && !s.num).map((s) => s.px);
  return i.length ? Math.min(...i) : void 0;
}
function Kv(n, a) {
  if (typeof n != "object" || !n?.expr) return !1;
  const r = fa(n.expr, { fontSize: a["font-size"] }), i = (a["margin-left"]?.px ?? NaN) + (a["margin-right"]?.px ?? NaN);
  return !!r && !r.num && r.pct === 100 && Math.abs(r.px + i) < 0.01;
}
function Bp(n) {
  const a = n.transform;
  if (a && a !== "none") {
    const i = /^\s*translate(X|Y)?\(([^]*)\)\s*$/.exec(a), s = i && ge(i[2], ",").map((c) => c.trim());
    return !s || s.length > (i[1] ? 1 : 2) ? null : i[1] === "X" ? [s[0], "0"] : i[1] === "Y" ? ["0", s[0]] : [s[0], s[1] ?? "0"];
  }
  const r = n.translate;
  if (r && r !== "none") {
    const i = ge(String(r).trim(), " ").filter(Boolean);
    return i.length > 3 || i[2] !== void 0 && fa(i[2], {})?.px ? null : [i[0], i[1] ?? "0"];
  }
  return [];
}
function pm(n, a, r, i = !1) {
  const s = n.values, c = Bp(s);
  if (c?.length === 0) return;
  const d = s.transform && s.transform !== "none" ? "transform" : "translate", u = { fontSize: s["font-size"] }, p = (g, y) => {
    const k = fa(g, u);
    if (!(!k || k.unitless && k.num))
      return k.pct ? typeof y == "number" ? k.px + k.pct / 100 * y : void 0 : k.px;
  }, v = c ? p(c[0], a.w) : void 0, b = c ? p(c[1], a.h) : void 0;
  if (v === void 0 || b === void 0) {
    const g = !i && c ? c.map((y) => fa(y, u)) : null;
    if (g?.every((y) => y && !(y.unitless && y.num))) {
      a[Hp] = g.map((y) => [y.px, y.pct ?? 0]);
      return;
    }
    r("unsupported", d, s[d], n.sources[d]);
    return;
  }
  if (i) {
    v && (a.left = v), b && (a.top = b);
    return;
  }
  v && (a.ml = (a.ml ?? 0) + v), b && (a.mt = (a.mt ?? 0) + b);
}
const Hp = Symbol("perch.shift");
function Vv(n, a, r) {
  const i = n.ownerDocument, s = i?.measure?.(n) ?? null;
  if (s) {
    const [[d, u], [p, v]] = r, b = d + u / 100 * s.width, g = p + v / 100 * s.height;
    b && (a.ml = (typeof a.ml == "number" ? a.ml : 0) + b), g && (a.mt = (typeof a.mt == "number" ? a.mt : 0) + g);
  }
  const c = s ? `${s.width}x${s.height}` : "";
  c === n.shiftSeen ? n.shiftTries = 0 : (n.shiftTries ?? 0) < _p && i?.retries && (n.shiftSeen = c, n.shiftTries = (n.shiftTries ?? 0) + 1, i.retries.push(() => i.afterCommit?.()));
}
function Ii(n, a, r = null) {
  const i = n.values, s = {}, c = (K) => n.sources[K], d = (K) => n.sources[K] !== void 0, u = i.display;
  u === "none" ? s.display = "hidden" : u === "flex" || u === "inline-flex" ? s.display = "flex" : (u === "grid" || u === "inline-grid") && (s.display = "flex", s.flex_direction = "col", a("approximated", "display", u, c("display"), "one-column flex column"), i["grid-template-columns"] && i["grid-template-columns"] !== "none" && a("unsupported", "grid-template-columns", i["grid-template-columns"], c("grid-template-columns"))), n.element.hidden && (s.display = "hidden");
  const p = s.display === "flex";
  if (p && s.flex_direction !== "col") {
    const K = { row: "row", column: "col", "row-reverse": "row_reverse", "column-reverse": "col_reverse" }[i["flex-direction"]] ?? "row";
    s.flex_direction = K;
  }
  if (p) {
    (i["flex-wrap"] === "wrap" || i["flex-wrap"] === "wrap-reverse") && (s.flex_wrap = "wrap");
    const K = u === "grid" || u === "inline-grid", G = { "flex-start": "start", start: "start", "self-start": "start", "flex-end": "end", end: "end", "self-end": "end", center: "center", baseline: "baseline", "first baseline": "baseline" }[i["align-items"]];
    G && (s.items = G);
    let W = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", "space-between": "between", "space-around": "around", "space-evenly": "evenly" }[i["justify-content"]];
    if (K) {
      const x = { center: "center", end: "end", "flex-end": "end", start: "start", "flex-start": "start" }[i["justify-items"]];
      x && (s.items = x), i["align-items"] === "center" && (W = "center");
    }
    W && (s.justify = W);
    const w = Ln(i["row-gap"]), h = Ln(i["column-gap"]);
    typeof w == "number" && w && (s.gap_y = w), typeof h == "number" && h && !K && (s.gap_x = h);
  }
  i["flex-grow"] && (s.flex_grow = i["flex-grow"]), i["flex-shrink"] !== 1 && (s.flex_shrink = i["flex-shrink"]);
  const v = Ln(i["flex-basis"]);
  v !== void 0 && v !== "auto" && (s.flex_basis = v);
  const b = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", baseline: "baseline", stretch: "stretch" }[i["align-self"]];
  b && (s.self = b);
  for (const [K, G] of [["w", "width"], ["h", "height"], ["min_w", "min-width"], ["min_h", "min-height"], ["max_w", "max-width"], ["max_h", "max-height"]]) {
    const W = i[G], w = Ln(W);
    if (w === void 0 && G === "width" && Kv(W, i)) {
      s.self = "stretch", a("approximated", G, W.expr, c(G), "stretched across its parent, inside its margins");
      continue;
    }
    const h = w === void 0 && /^max-/.test(G) ? Yv(W, i["font-size"]) : void 0;
    if (h !== void 0) {
      s[K] = h, a("approximated", G, W.expr, c(G), "the fixed bound of min()");
      continue;
    }
    if (w === void 0) {
      typeof W == "object" && W.expr ? a("unsupported", G, W.expr, c(G), "no calc() in the engine") : typeof W == "string" && !["auto", "none"].includes(W) && a("unsupported", G, W, c(G));
      continue;
    }
    w !== "auto" && (s[K] = w);
  }
  typeof s.h == "number" && typeof s.max_h == "number" && s.h > s.max_h && (s.h = s.max_h);
  const g = ["top", "right", "bottom", "left"];
  for (const K of g) {
    const G = K[0];
    for (const [W, w] of [["p", "padding"], ["m", "margin"]]) {
      const h = i[`${w}-${K}`], x = Ln(h);
      if (x === void 0) {
        h?.expr && a("unsupported", `${w}-${K}`, h.expr, c(`${w}-${K}`), "no calc() in the engine");
        continue;
      }
      x !== 0 && (s[`${W}${G}`] = x);
    }
  }
  const y = i.position;
  if (y === "absolute" || y === "fixed") {
    s.position = "absolute", y === "fixed" && a("approximated", "position", "fixed", c("position"), "absolute in the overlay layer");
    for (const K of g) {
      const G = Ln(i[K]);
      G !== void 0 && G !== "auto" && (s[K] = G);
    }
    if (y === "fixed" && r && s.w === void 0 && s.right === void 0 && typeof s.left == "number") {
      const K = r.width - s.left - (typeof s.ml == "number" ? s.ml : 0) - (typeof s.mr == "number" ? s.mr : 0);
      s.max_w = typeof s.max_w == "number" ? Math.min(s.max_w, K) : K;
    }
    pm(n, s, a);
  } else y === "sticky" ? a("unsupported", "position", "sticky", c("position")) : Bp(i)?.length !== 0 && (s.position = "relative", pm(n, s, a, !0));
  i["z-index"] !== "auto" && d("z-index") && a("unsupported", "z-index", i["z-index"], c("z-index"), "paint order is tree order");
  for (const [K, G] of [["overflow_x", "overflow-x"], ["overflow_y", "overflow-y"]]) {
    const W = i[G];
    W === "hidden" || W === "clip" ? s[K] = "hidden" : (W === "auto" || W === "scroll") && (s[K] = "scroll");
  }
  const k = (K) => K === "hidden" || K === "auto" || K === "scroll";
  k(i["overflow-x"]) && !s.overflow_y && (s.overflow_y = "hidden"), k(i["overflow-y"]) && !s.overflow_x && (s.overflow_x = "hidden"), (i.visibility === "hidden" || i.visibility === "collapse") && (s.visibility = "invisible");
  const N = i["background-color"];
  N?.unreadable ? a("unsupported", "background-color", N.unreadable, c("background-color")) : N?.rgba && N.rgba[3] > 0 && (s.bg = Wi(N)), i["background-image"] && i["background-image"] !== "none" && a("unsupported", "background-image", i["background-image"], c("background-image"));
  const T = g.map((K) => Ln(i[`border-${K}-width`]) || 0), C = [];
  g.forEach((K, G) => {
    if (!T[G]) return;
    s[`border_${K[0]}`] = T[G];
    const W = i[`border-${K}-style`];
    W !== "solid" && a("approximated", `border-${K}-style`, W, c(`border-${K}-style`), "drawn solid");
    const w = Wi(i[`border-${K}-color`]);
    w && C.push(w);
  }), C.length && (s.border_color = C[0], C.some((K) => K.value !== C[0].value) && a("approximated", "border-color", C.map((K) => K.value).join(" "), c("border-top-color"), "one border colour"));
  const U = (K) => {
    const G = Ln(i[`border-${K}-radius`]) || 0;
    if (typeof G != "string") return G;
    const W = parseFloat(G) / 100, w = [s.w, s.h].filter((h) => typeof h == "number");
    return G === "auto" || !(W > 0) ? 0 : w.length ? Math.round(Math.min(W, 0.5) * Math.min(...w) * 100) / 100 : 9999;
  }, E = ["top-left", "top-right", "bottom-right", "bottom-left"].map(U);
  E.every((K) => K === E[0]) ? E[0] && (s.rounded = E[0]) : ["tl", "tr", "br", "bl"].forEach((K, G) => {
    E[G] && (s[`rounded_${K}`] = E[G]);
  }), i.opacity !== 1 && (s.opacity = Math.round(i.opacity * 1e3) / 1e3);
  const X = i["box-shadow"];
  if (X && X !== "none" && ge(X, ",").some((K) => !/^0(px)?\s+0(px)?\s+(0(px)?\s+)?(0(px)?\s+)?(#0000|transparent|rgba?\(0,\s*0,\s*0,\s*0\))/.test(K.trim())) && (s.shadow = "lg", a("approximated", "box-shadow", X, c("box-shadow"), "the engine's large shadow preset")), i.cursor && i.cursor !== "auto" && !n.inherited.has("cursor")) {
    const K = { pointer: "pointer", default: "default", text: "text", move: "move", "not-allowed": "not_allowed", grab: "move", grabbing: "move" }[i.cursor];
    K ? s.cursor = K : a("unsupported", "cursor", i.cursor, c("cursor"));
  }
  return i["text-overflow"] === "ellipsis" && (s.text_ellipsis = !0), i["text-decoration-line"] === "underline" ? s.underline = !0 : i["text-decoration-line"] && i["text-decoration-line"] !== "none" && a("unsupported", "text-decoration-line", i["text-decoration-line"], c("text-decoration-line")), s;
}
const Qv = { "tabular-nums": "tnum", "proportional-nums": "pnum", "lining-nums": "lnum", "oldstyle-nums": "onum", "slashed-zero": "zero", "diagonal-fractions": "frac", "stacked-fractions": "afrc", ordinal: "ordn" };
function Up(n) {
  if (!n || n === "normal") return "";
  const a = String(n).trim().split(/\s+/).map((r) => Qv[r]);
  return a.every(Boolean) ? a.join(",") : null;
}
function Pi(n, a) {
  const r = n.values, i = r["line-height"];
  return {
    text_color: Wi(r.color),
    text_size: Math.round(r["font-size"] * 1e3) / 1e3,
    font_features: Up(r["font-variant-numeric"]) ?? "",
    font_weight: r["font-weight"],
    line_height: i.factor !== void 0 ? { factor: i.factor } : { px: Math.round(mr(r, a) * 1e3) / 1e3 },
    font_family: qv(r["font-family"]),
    italic: r["font-style"] === "italic" || r["font-style"] === "oblique",
    whitespace: r["white-space"] === "nowrap" || r["white-space"] === "pre" ? "nowrap" : "normal",
    text_align: { center: "center", right: "right", end: "right" }[r["text-align"]] ?? "left"
  };
}
const hm = (n, a) => n.factor !== void 0 ? n.factor * a : n.px, Jc = (n, a) => JSON.stringify(n) === JSON.stringify(a);
function ts(n, a, r) {
  const i = {}, s = (u, p) => p.some((v) => !n.inherited.has(v));
  for (const [u, p] of [["text_color", ["color"]], ["text_size", ["font-size"]], ["font_weight", ["font-weight"]], ["font_family", ["font-family"]], ["italic", ["font-style"]], ["whitespace", ["white-space"]], ["text_align", ["text-align"]], ["font_features", ["font-variant-numeric"]]])
    (s(u, p) || !Jc(a[u], r[u])) && (i[u] = a[u]);
  const c = hm(a.line_height, a.text_size), d = r.line_height ? hm(r.line_height, a.text_size) : NaN;
  return (s("line_height", ["line-height"]) || !(Math.abs(c - d) <= 1e-3)) && (i.line_height = a.line_height), i;
}
const Xv = (n, a) => ({ ...n, ...a });
function es(n, a) {
  const r = {};
  for (const [i, s] of Object.entries(n))
    s && typeof s == "object" && "value" in s ? (r[i] = s.value, s.token && (a[i] = s.token)) : i === "line_height" ? r[i] = s.factor !== void 0 ? Math.round(s.factor * 1e3) / 1e3 : `${s.px}px` : i === "italic" ? s && (r.italic = !0) : r[i] = s;
  return r.italic === !1 && delete r.italic, r;
}
function qp(n, a) {
  const r = {};
  for (const i of /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)])) {
    const s = n[i], c = a[i];
    Jc(s, c) || (r[i] = c === void 0 ? i in Fi ? Fi[i] : null : c);
  }
  return r;
}
function gm(n, a) {
  const r = n.values;
  for (const [i, s] of Object.entries(n.sources)) {
    if (i.startsWith("--") || Dv.has(i) || s.startsWith("ua:")) continue;
    const c = r[i];
    switch (i) {
      case "letter-spacing":
        c !== "normal" && c?.px !== 0 && a("approximated", i, c?.px !== void 0 ? `${Math.round(c.px * 1e3) / 1e3}px` : c, s, c?.px < 0 ? "the run's box is as wide as with the spacing (the glyphs reach past it; where the element clips, the run is drawn smaller to fit)" : "the run is as wide as with the spacing (room after it), the letters are not spread");
        break;
      case "font-variant-numeric":
        c !== "normal" && Up(c) === null && a("unsupported", i, c, s);
        break;
      case "text-transform":
        c !== "none" && a("approximated", i, c, s, "applied to the text in JS");
        break;
      case "transition-property":
      case "transition-duration": {
        const d = r["transition-duration"];
        i === "transition-property" && d && ge(d, ",").some((u) => parseFloat(u) > 0) && r["transition-property"] !== "none" && a("unsupported", "transition", `${r["transition-property"]} ${d}`, s, "changes are instant (the engine animates only opacity and size)");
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
        r["outline-style"] !== "none" && i === "outline-style" && a("unsupported", "outline", `${Ln(r["outline-width"])}px ${r["outline-style"]} ${Wi(r["outline-color"])?.value ?? ""}`.trim(), s, "no outline in the engine (no focus ring)");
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
function Zv(n, a, r, i) {
  const s = i.cascade.sheet.depends(n), c = n.ownerDocument?.activeElement, d = !!c && c !== n.ownerDocument.body;
  if (s.has || s.focusWithin && d || !i.cascade.pass) {
    const y = vm(n, a, r, i), k = bm(n);
    return y.meta = k.meta, k.events.length && (y.extra.events = k.events), y;
  }
  const u = i.cascade.parts ??= /* @__PURE__ */ new Map(), p = `${i.cascade.partKey(n)}|${a ? pr(a.values) : ""}|${r ? pr(r) : ""}`;
  let v = u.get(p);
  v || (u.size > 2e4 && u.clear(), v = vm(n, a, r, i), v.computed = { ...v.computed, element: { hidden: !!n.hidden } }, u.set(p, v));
  const b = { ...v.extra };
  b.group && (b.group = ns(n)), b.group_hover && (b.group_hover = b.group_hover.map((y, k) => {
    let N = n;
    for (let T = 0; T < v.groupsUp[k]; T++) N = N.parentNode;
    return { ...y, group: ns(N) };
  }));
  const g = bm(n);
  return g.events.length && (b.events = g.events), {
    ...v,
    extra: b,
    meta: g.meta,
    reports: v.reports.length ? v.reports.map(([y, k, N, T, , C]) => [y, k, N, T, kr(n), C]) : v.reports
  };
}
function bm(n) {
  const a = n.props, r = {};
  let i = 0;
  for (const c in a) {
    const d = a[c];
    if (typeof d == "function") {
      i |= fm[c] ?? 0;
      continue;
    }
    if (Yp.has(c) || d === void 0 || d === null || typeof d == "object") continue;
    const u = c.startsWith("aria-") || c.startsWith("data-");
    if (d === !1 && !u) continue;
    const p = c === "htmlFor" ? "for" : c === "tabIndex" ? "tabindex" : c;
    r[p] = typeof d == "boolean" ? u ? String(d) : "" : String(d);
  }
  const s = [];
  if (i) for (let c = 0; c < dm.length; c++) i & 1 << c && s.push(dm[c]);
  return !(i & fm.onClick) && (vc(n) || n.tagName === "summary" && n.parentElement?.tagName === "details") && s.push("click"), { meta: { tag: n.tagName, get classes() {
    return n.classList;
  }, attrs: r }, events: s };
}
function vm(n, a, r, i) {
  const s = kr(n), c = {}, d = i.cascade.compute(n, a, /* @__PURE__ */ new Set(), null, c), u = i.cascade.matching(n, "*").filter((E) => E.states.subject.size), p = [];
  for (const [E, X] of Jv)
    u.some((K) => X.some((G) => K.states.subject.has(G))) && p.push([E, i.cascade.compute(n, a, new Set(X), null, c)]);
  const v = `${pr(d.shared)}|${pr(r)}|${+!!d.element.hidden}|${p.map(([E, X]) => `${E}${pr(X.shared)}`).join(",")}`;
  let b = (i.cascade.styled ??= /* @__PURE__ */ new Map()).get(v);
  b || i.cascade.styled.set(v, b = Wv(d, p, r, i));
  const { style: g, tokens: y, shift: k, childText: N } = b, T = b.reports.map(([E, X, K, G, W]) => [E, X, K, G, s, W]), C = { ...b.extra }, U = [];
  if (i.cascade.sheet.tracks(n, "hover") && (C.group = ns(n), C.track_hover = !0), i.cascade.sheet.readsAncestor(n, "hover"))
    for (let E = n.parentNode, X = 1; E?.state; E = E.parentNode, X++) {
      if (!i.cascade.sheet.tracks(E, "hover")) continue;
      const K = E.state.hover;
      E.state.hover = !0;
      let G;
      const W = i.cascade.pass;
      i.cascade.pass = null;
      try {
        G = i.cascade.compute(n, a);
      } finally {
        E.state.hover = K, i.cascade.pass = W;
      }
      const w = {}, h = es({ ...Ii(G, () => {
      }), ...ts(G, Pi(G, i.measure), r) }, w), x = qp(g, h);
      if (!Object.keys(x).length) continue;
      const z = Object.fromEntries(Object.entries(w).filter(([S]) => S in x));
      (C.group_hover ??= []).push({ group: ns(E), style: x, ...Object.keys(z).length ? { tokens: z } : {} }), U.push(X);
    }
  if (/tabular/.test(String(d.values["font-variant-numeric"] ?? "")) && (C.tabular = !0), /^(anywhere|break-word)$/.test(String(d.values["overflow-wrap"] ?? "")) && (C.break_anywhere = !0), b.scrolls) {
    const E = Number.parseFloat(d.customs?.["--scrollbar-size"] ?? "");
    E > 0 && (C.scrollbar = E);
  }
  return d.values["pointer-events"] !== "none" && a?.values["pointer-events"] === "none" && (C.blocks_pointer = !0), d.values["pointer-events"] === "none" && (C.pointer_none = !0), { computed: d, style: g, tokens: y, extra: C, reports: T, childText: N, shift: k, groupsUp: U };
}
const Jv = [["hover", ["hover"]], ["focus", ["focus", "focus-visible"]], ["active", ["active", "hover"]]], ym = /* @__PURE__ */ new WeakMap();
let $v = 0;
function pr(n) {
  let a = ym.get(n);
  return a === void 0 && ym.set(n, a = ++$v), a;
}
function Wv(n, a, r, i) {
  const s = [], c = (k, N, T, C, U) => s.push([k, N, T, C ?? "(user agent)", U]), d = {}, u = Ii(n, c, i.viewport);
  gm(n, c);
  const p = Pi(n, i.measure), v = ts(n, p, r), b = es({ ...u, ...v }, d), g = {}, y = {};
  for (const [k, N] of a) {
    const T = {}, C = es({ ...Ii(N, () => {
    }), ...ts(N, Pi(N, i.measure), r) }, T);
    k === "focus" && gm(N, c), y[k] = C;
    const U = qp(k === "active" && y.hover ? y.hover : b, C);
    if (Object.keys(U).length) {
      g[k] = U;
      const E = Object.fromEntries(Object.entries(T).filter(([X]) => X in U));
      Object.keys(E).length && (g[`${k}_tokens`] = E);
    }
  }
  return { style: b, tokens: d, shift: u[Hp], childText: Xv(r, v), extra: g, scrolls: u.overflow_y === "scroll", reports: s };
}
function Fv(n, a, r, i) {
  const s = { before: null, after: null };
  for (const c of ["before", "after"]) {
    if (!i.cascade.matching(n, /* @__PURE__ */ new Set(), c).length) continue;
    const d = i.cascade.compute(n, a, /* @__PURE__ */ new Set(), c), u = String(d.values.content ?? "none").trim();
    if (u === "none" || u === "normal") continue;
    const p = /^(["'])(.*)\1$/.exec(u)?.[2] ?? "", v = (N, T, C, U, E) => i.add(N, T, C, U ?? "(user agent)", `${kr(n)}::${c}`, E), b = {}, g = Ii(d, v, i.viewport), k = { kind: "div", style: es({ ...g, ...ts(d, Pi(d, i.measure), r) }, b), tokens: b, children: p ? [{ kind: "text", text: p }] : [] };
    Object.defineProperty(k, Ve, { value: d.values.display }), s[c] = k;
  }
  return s;
}
function Iv(n, a, r) {
  if (!r.cascade.matching(n, /* @__PURE__ */ new Set(), "before").length) return null;
  const i = r.cascade.compute(n, a, /* @__PURE__ */ new Set(), "before").values;
  if (["none", "normal", void 0].includes(String(i.content).trim())) return null;
  const s = (C) => i[C]?.px ?? 0, c = /^rotate\((-?[\d.]+)deg\)$/.exec(String(i.transform ?? "").trim()), d = s("width"), u = s("border-right-width");
  if (!c || !d || !u || u !== s("border-bottom-width") || s("border-top-width") || s("border-left-width")) return null;
  const p = d / 2, v = p - u / 2, b = Number(c[1]) * Math.PI / 180, g = [[v, -v], [v, v], [-v, v]].map(([C, U]) => [C * Math.cos(b) - U * Math.sin(b), C * Math.sin(b) + U * Math.cos(b)]), y = p * Math.SQRT2 + u, k = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-y} ${-y} ${2 * y} ${2 * y}" fill="none" stroke="currentColor" stroke-width="${u}" stroke-linejoin="miter"><polyline points="${g.map(([C, U]) => `${+C.toFixed(3)},${+U.toFixed(3)}`).join(" ")}"/></svg>`, N = y - p, T = { kind: "svg", markup: k, tokens: {}, meta: { tag: "::before", classes: [], attrs: {} }, style: { w: 2 * y, h: 2 * y, ml: -N, mr: -N, flex_shrink: 0 } };
  return Object.defineProperty(T, Ve, { value: "block" }), T;
}
const ns = (n) => `~g${n.id}`, Pv = ["pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "border_t", "border_r", "border_b", "border_l", "bg"];
function t1(n) {
  return n.kind === "div" && n[Ve] === "inline" && !n.events?.length && !n.meta?.attrs?.["data-testid"] && !Pv.some((a) => n.style?.[a]) && n.children?.every((a) => a.kind === "text");
}
function Mi(n, a) {
  const r = n[a], i = { ...r, style: { ...r.style } };
  return Object.defineProperty(i, Ve, { value: r[Ve] }), n[a] = i, i;
}
function e1(n) {
  const a = [];
  for (let r = n.parentElement; r?.parentElement; r = r.parentElement) {
    const i = r.parentElement.children;
    a.push(`${+(i[0] === r)}${+(i[i.length - 1] === r)}`);
  }
  return a.join("");
}
function Lp(n, a, r, i, s = 0, c = !0, d = !0, u = 0) {
  const p = i.cascade.sheet.depends(n), v = p.pos ? `${+c}${+d}${p.nth ? `:${u}` : ""}` : "", b = p.ancPos ? e1(n) : "";
  let g = i.cache.get(n);
  const y = g && g.version === n.version && g.parentValues === a?.values && g.inheritedText === r && g.pos === v && g.ancPos === b && (!p.anc || s <= g.at);
  if (y && g.node && g.stamp === n.stamp && !g.volatile && (!g.subAnc || s <= g.subAt)) {
    for (const C of g.log) i.add(...C);
    return g.node;
  }
  if (!y) {
    const C = Zv(n, a, r, i);
    g && Jc(g.part.childText, C.childText) && (C.childText = g.part.childText), g = { version: n.version, parentValues: a?.values, inheritedText: r, pos: v, ancPos: b, at: i.now, part: C }, i.cache.set(n, g);
  }
  const k = i.log.length, N = { volatile: !!g.part.shift || p.ancPos, subAnc: p.anc }, T = n1(n, g, i, Math.max(s, n.attrStamp), N);
  return Object.assign(g, { node: T, stamp: n.stamp, subAt: i.now, log: i.log.slice(k), volatile: N.volatile, subAnc: N.subAnc }), T;
}
function n1(n, a, r, i, s) {
  const { computed: c, tokens: d, extra: u, reports: p, childText: v } = a.part;
  for (const S of p) r.add(...S);
  const b = (S, M, H, Z, F) => r.add(S, M, H, Z, kr(n), F), g = { ...a.part.style };
  a.part.shift && Vv(n, g, a.part.shift);
  const y = { kind: "div", id: n.id, style: g, tokens: d, meta: a.part.meta, ...u };
  Object.defineProperty(y, Ve, { value: c.values.display }), n.measured && n.ownerDocument?.measureKey && (y.measure = n.ownerDocument.measureKey(n));
  const k = n.tagName;
  if (n.props["data-perch-engine"] != null)
    return y.kind = "engine", y.engine = String(n.props["data-perch-engine"]), y.key = String(n.props["data-perch-key"] ?? ""), y;
  if (k === "svg")
    return y.kind = n.props["data-perch-image"] ? "image" : "svg", y.markup = i1(n), y;
  if (k === "input" || k === "textarea" || k === "select") {
    y.kind = "input", y.input_type = k === "input" ? String(n.props.type ?? "text") : k;
    for (const H of ["placeholder", "checked", "disabled"]) n.props[H] !== void 0 && (y[H] = n.props[H]);
    if (/^(checkbox|radio)$/.test(y.input_type) && (y.checked = n.checked), k !== "select" && (y.value = n.value), g.cursor === void 0 && !n.props.disabled && (k === "textarea" || nc.test(y.input_type)) && (g.cursor = "text"), n.state.focus && (k === "textarea" || nc.test(y.input_type)) && !n.props.disabled && !n.props.readOnly && (y.caret = !0), k === "input" && nc.test(y.input_type) && (y.field_w = Gv * c.values["font-size"]), k === "textarea" && g.h === void 0) {
      const H = c.values, Z = (j) => j && typeof j == "object" && "px" in j ? j.px : 0, F = (j) => H[`border-${j}-style`] === "none" ? 0 : Z(H[`border-${j}-width`]), R = Number(n.props.rows) > 0 ? Math.floor(Number(n.props.rows)) : 2;
      g.h = R * mr(H, r.measure) + Z(H["padding-top"]) + Z(H["padding-bottom"]) + F("top") + F("bottom");
    }
    const { before: S, after: M } = Fv(n, c, v, r);
    return S || M ? y.children = [S, M].filter(Boolean) : y.checked && /^(checkbox|radio)$/.test(y.input_type) && (y.children = [{ kind: "div", style: { w: 12, text_size: 10, font_weight: 700, text_align: "center", line_height: "12px" }, tokens: {}, children: [{ kind: "text", text: "✓" }] }]), y;
  }
  if (k === "img") {
    y.kind = "image", y.src = n.props.src ?? null;
    const S = String(c.values["object-fit"] ?? "");
    /^(cover|contain|none|scale-down)$/.test(S) && (y.object_fit = S);
    for (const [M, H] of [["width", "w"], ["height", "h"]]) {
      const Z = Number(n.props[M]);
      g[H] === void 0 && n.props[M] != null && Number.isFinite(Z) && (g[H] = Z);
    }
    return y;
  }
  const N = c.values["text-transform"], T = [];
  let C = !1, U = !1;
  const E = n.childNodes.reduce((S, M) => S + (M instanceof se ? 1 : 0), 0);
  let X = 0;
  const K = k === "details" && !n.open ? n.children.find((S) => S.tagName === "summary") ?? null : void 0;
  for (const S of n.childNodes) {
    if (K !== void 0 && S !== K) continue;
    if (S instanceof cs) {
      if (S.hidden || S.data === "") continue;
      C = !0;
      const F = T[T.length - 1];
      if (F?.kind === "text")
        F.source = (F.source ?? F.text) + S.data, F.text = wm(F.source, N), F.text === F.source && delete F.source;
      else {
        const R = wm(S.data, N);
        T.push(R === S.data ? { kind: "text", text: R } : { kind: "text", text: R, source: S.data });
      }
      continue;
    }
    if (!(S instanceof se)) continue;
    const M = Lp(S, c, v, r, i, X === 0, X === E - 1, X);
    X++;
    const H = r.cache.get(S);
    s.volatile ||= H.volatile, s.subAnc ||= H.subAnc;
    const Z = M[Ve];
    Z === "inline" || Z === "inline-block" || Z === "inline-flex" ? C = !0 : Z !== "none" && (U = !0), T.push(M);
  }
  if (k === "summary" && c.values.display === "list-item" && !/\bnone\b/.test(String(c.values["list-style-type"] ?? c.values["list-style"] ?? ""))) {
    const S = c.values["font-size"], M = { kind: "div", style: { w: Math.round((yr * S * 2 / 3 + 1) / 2 * 100) / 100 + 9, flex_shrink: 0, text_size: S * 0.6 }, tokens: {}, children: [{ kind: "text", text: n.parentElement?.open ? "▼" : "▶" }] };
    Object.defineProperty(M, Ve, { value: "inline-block" }), T.unshift(M), C = !0;
  }
  if (k === "summary") {
    const S = Iv(n, c, r);
    S && T.unshift(S);
  }
  if (/(^|\s)inline-flex(\s|$)/.test(String(n.props?.className ?? "")) && g.w === void 0) {
    for (let S = 0; S < T.length; S++)
      if (T[S].style?.flex_grow && T[S].style.min_w === 0 && T[S].style.overflow_x === "hidden") {
        const M = Mi(T, S);
        delete M.style.flex_grow, delete M.style.flex_basis;
      }
  }
  const G = g.whitespace === "nowrap" || g.flex_shrink === 0, W = (S) => t1(S) && !(G && S.style?.text_color !== void 0);
  if (!g.display && C && T.some((S) => S.kind !== "text") && T.every((S) => S.kind === "text" || W(S))) {
    const S = T.map((M) => M.kind === "text" ? M.text : M.children.map((H) => H.text).join("")).join("");
    b("approximated", "display", "inline text elements in a line of text", "(inline formatting)", "their text joined to the line, in its font"), T.splice(0, T.length, { kind: "text", text: S });
  }
  const w = T.some((S) => S.kind !== "text");
  let h = T.length === 1 && T[0].kind !== "text" && /^inline-(block|flex)$/.test(T[0][Ve]) ? T[0] : null;
  if (!g.display && h) {
    h = Mi(T, 0);
    const S = r.cache.get(n.childNodes.find((H) => H.id === h.id))?.part.computed, M = S ? hr(c.values, r.measure) - xm(S.values, r.measure, h) : 0;
    g.display = "flex", g.flex_direction = "col", g.items = "start", M > 0 && (h.style.mt = Math.round(((h.style.mt ?? 0) + M) * 100) / 100), b("approximated", "display", `${c.values.display} holding one ${h[Ve]} box`, "(inline formatting)", "a column, the box lowered to the line's baseline");
  } else if (!g.display && T.length === 1 && (T[0].kind === "svg" || T[0].kind === "image") && T[0][Ve] === "inline" && typeof T[0].style.h == "number") {
    const S = Mi(T, 0), M = hr(c.values, r.measure), H = mr(c.values, r.measure) - M, Z = (F) => Math.round(F * 100) / 100;
    g.display = "flex", g.flex_direction = "col", g.items = "start", M > S.style.h && (S.style.mt = Z((S.style.mt ?? 0) + M - S.style.h)), H > 0 && (S.style.mb = Z((S.style.mb ?? 0) + H)), b("approximated", "display", `${c.values.display} holding one inline image`, "(inline formatting)", "a column, the image on the line's baseline");
  } else if (!g.display && C && w) {
    if (g.display = "flex", g.flex_direction = U ? "col" : "row", !U) g.items = "baseline";
    else {
      const S = (M) => T[M] && (T[M].kind === "text" || !/^(block|flex|grid|table|list-item)$/.test(T[M][Ve] ?? "block"));
      for (let M = 0; M < T.length; M++) {
        if (T[M].kind === "text" || !/^inline-(block|flex)$/.test(T[M][Ve])) continue;
        const H = Mi(T, M);
        if (H.style.self ??= "start", S(M - 1) || S(M + 1)) continue;
        const Z = r.cache.get(n.childNodes.find((R) => R.id === H.id))?.part.computed, F = Z ? hr(c.values, r.measure) - xm(Z.values, r.measure, H) : 0;
        F > 0 && (H.style.mt = Math.round(((H.style.mt ?? 0) + F) * 100) / 100);
      }
    }
    b("approximated", "display", `${c.values.display} with inline content`, "(inline formatting)", U ? "a column of its children" : "a row on the text baseline");
  }
  const x = c.values["letter-spacing"]?.px, z = c.values["overflow-x"] !== "visible";
  if (x)
    for (let S = 0; S < T.length; S++) {
      const M = T[S];
      if (M.kind !== "text") continue;
      const H = Math.round(x * [...M.text].length * 1e3) / 1e3;
      if (x > 0 || !z) {
        T[S] = { kind: "div", style: { pr: H }, tokens: {}, children: [M] };
        continue;
      }
      const Z = c.values["font-size"], F = Math.max(0.8, 1 + x / (0.55 * Z)), R = Math.round(mr(c.values, r.measure) * 1e3) / 1e3;
      T[S] = { kind: "div", style: { text_size: Math.round(Z * F * 1e3) / 1e3, line_height: `${R}px` }, tokens: {}, children: [M] };
    }
  return k === "button" && !g.display && T.length > 0 && T.every((S) => S.kind === "text") && (g.h !== void 0 || g.min_h !== void 0) && (g.display = "flex", g.flex_direction = "col", g.justify = "center"), y.children = T, y;
}
function a1(n, a) {
  if (!a) return null;
  let i = (a.self ? n : a.closest ? xp(n, a.closest) : a.find ? vr(n, a.find)[0] : null)?.getAttribute(a.attr) ?? null;
  return i && a.strip && i.startsWith(a.strip) && (i = i.slice(a.strip.length)), i;
}
function l1(n, a, r) {
  const i = a.map((d) => [d, os(d.selector)]), s = /* @__PURE__ */ new Map(), c = (d) => {
    for (const u of d.children) {
      const p = r.get(u.id);
      if (p)
        for (const [v, b] of i) {
          const g = v.textRange ? "range_name" : "name";
          if (v.textRange && p[g] != null || !b.some((T) => pc(u, T))) continue;
          const y = a1(u, v.key), k = y == null ? s.get(v.name) ?? 0 : 0;
          y == null && s.set(v.name, k + 1);
          const N = y != null ? `${v.name}:${y}` : k ? `${v.name}@${k}` : v.name;
          p[g] == null ? p[g] = N : (p.also ??= []).push(N);
        }
      c(u);
    }
  };
  c(n.documentElement);
}
const yr = 0.9521, Gp = 0.2256, hr = (n, a) => (mr(n, a) - (yr + Gp) * n["font-size"]) / 2 + yr * n["font-size"];
function xm(n, a, r) {
  const i = (p) => p && typeof p == "object" && "px" in p ? p.px : 0, s = n["border-top-style"] === "none" ? 0 : i(n["border-top-width"]), c = r?.children ?? [], d = c.length === 1 && (c[0].kind === "svg" || c[0].kind === "image") && typeof c[0].style.h == "number" ? c[0] : null, u = d ? Math.max(hr(n, a), (d.style.mt ?? 0) + d.style.h) : hr(n, a);
  return i(n["padding-top"]) + s + u;
}
const wm = (n, a) => a === "uppercase" ? n.toUpperCase() : a === "lowercase" ? n.toLowerCase() : a === "capitalize" ? n.replace(/\b\p{L}/gu, (r) => r.toUpperCase()) : n, Yp = /* @__PURE__ */ new Set(["children", "style", "className", "key", "ref", "dangerouslySetInnerHTML"]), r1 = (n) => n === "className" ? "class" : /^(viewBox|preserveAspectRatio|gradientUnits|gradientTransform|patternUnits|xmlns)$/.test(n) ? n : n.replace(/[A-Z]/g, (a) => `-${a.toLowerCase()}`), _m = (n) => String(n).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
function i1(n) {
  if (n.props["data-perch-markup"]) return String(n.props["data-perch-markup"]);
  const a = (r) => {
    const i = [];
    for (const [c, d] of Object.entries(r.props))
      Yp.has(c) || typeof d == "function" || d === void 0 || d === null || d === !1 || typeof d == "object" || c.startsWith("data-") || c.startsWith("aria-") || c === "focusable" || c === "role" || c === "title" || i.push(`${r1(c)}="${_m(d === !0 ? "" : d)}"`);
    r.tagName === "svg" && !r.props.xmlns && i.unshift('xmlns="http://www.w3.org/2000/svg"');
    const s = r.childNodes.map((c) => c instanceof cs ? _m(c.data) : a(c)).join("");
    return `<${r.tagName}${i.length ? ` ${i.join(" ")}` : ""}>${s}</${r.tagName}>`;
  };
  return a(n);
}
function s1(n) {
  const a = n.theme?.() ?? {}, r = {};
  for (const i of Cp) a[i] && (r[i] = a[i]);
  return r;
}
const o1 = { font_features: "" }, km = /* @__PURE__ */ new WeakMap();
function c1(n, a, r, i) {
  const s = km.get(n);
  if (s?.look === a) return s.cascade;
  const c = new Cv(n, { theme: r, viewport: i });
  return km.set(n, { look: a, cascade: c }), c;
}
function u1(n, a, r, i = {}, s = null) {
  const c = s1(a), d = a.viewport?.() ?? { width: 1e3, height: 800 }, u = JSON.stringify([c, d]);
  (i.look !== u || i.sheet !== r) && Object.assign(i, { look: u, sheet: r, cache: /* @__PURE__ */ new WeakMap(), cascade: c1(r, u, c, d), top: null });
  const { cascade: p, cache: v } = i, b = new Lv(), g = [], k = { cascade: p, cache: v, viewport: d, findings: b, log: g, add: (...C) => {
    g.push(C), b.add(...C);
  }, now: Li(), measure: a.lineHeight ? (C) => a.lineHeight(C) : null };
  i.top ??= p.compute(n.body, p.compute(n.documentElement, null));
  const N = n.body.children;
  p.pass = {};
  let T;
  try {
    T = N.map((C, U) => Lp(C, i.top, o1, k, 0, U === 0, U === N.length - 1, U));
  } finally {
    p.pass = null;
  }
  if (s?.length) {
    const C = /* @__PURE__ */ new Map(), U = (E) => {
      E.id && (C.set(E.id, E), delete E.name, delete E.range_name, delete E.also);
      for (const X of E.children ?? []) U(X);
    };
    T.forEach(U), l1(n, s, C);
  }
  return { schema: Ov, root: T[0] ?? null, overlays: T.slice(1), document_events: Kp(n), unsupported: k.findings.list() };
}
function Kp(n) {
  const a = /* @__PURE__ */ new Set();
  for (const r of [n, n.defaultView])
    for (const { type: i } of r?.listeners ?? []) mm[i] && a.add(mm[i]);
  return [...a].sort();
}
const fl = { layers: ["properties", "theme", "base", "utilities"], properties: { "--tw-translate-x": { inherits: !1, initial: "0" }, "--tw-translate-y": { inherits: !1, initial: "0" }, "--tw-translate-z": { inherits: !1, initial: "0" }, "--tw-rotate-x": { inherits: !1, initial: null }, "--tw-rotate-y": { inherits: !1, initial: null }, "--tw-rotate-z": { inherits: !1, initial: null }, "--tw-skew-x": { inherits: !1, initial: null }, "--tw-skew-y": { inherits: !1, initial: null }, "--tw-space-y-reverse": { inherits: !1, initial: "0" }, "--tw-border-style": { inherits: !1, initial: "solid" }, "--tw-leading": { inherits: !1, initial: null }, "--tw-font-weight": { inherits: !1, initial: null }, "--tw-tracking": { inherits: !1, initial: null }, "--tw-ordinal": { inherits: !1, initial: null }, "--tw-slashed-zero": { inherits: !1, initial: null }, "--tw-numeric-figure": { inherits: !1, initial: null }, "--tw-numeric-spacing": { inherits: !1, initial: null }, "--tw-numeric-fraction": { inherits: !1, initial: null }, "--tw-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-shadow-color": { inherits: !1, initial: null }, "--tw-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-inset-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-inset-shadow-color": { inherits: !1, initial: null }, "--tw-inset-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-ring-color": { inherits: !1, initial: null }, "--tw-ring-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-inset-ring-color": { inherits: !1, initial: null }, "--tw-inset-ring-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-ring-inset": { inherits: !1, initial: null }, "--tw-ring-offset-width": { inherits: !1, initial: "0" }, "--tw-ring-offset-color": { inherits: !1, initial: "#fff" }, "--tw-ring-offset-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-outline-style": { inherits: !1, initial: "solid" }, "--tw-blur": { inherits: !1, initial: null }, "--tw-brightness": { inherits: !1, initial: null }, "--tw-contrast": { inherits: !1, initial: null }, "--tw-grayscale": { inherits: !1, initial: null }, "--tw-hue-rotate": { inherits: !1, initial: null }, "--tw-invert": { inherits: !1, initial: null }, "--tw-opacity": { inherits: !1, initial: null }, "--tw-saturate": { inherits: !1, initial: null }, "--tw-sepia": { inherits: !1, initial: null }, "--tw-drop-shadow": { inherits: !1, initial: null }, "--tw-drop-shadow-color": { inherits: !1, initial: null }, "--tw-drop-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-drop-shadow-size": { inherits: !1, initial: null }, "--tw-backdrop-blur": { inherits: !1, initial: null }, "--tw-backdrop-brightness": { inherits: !1, initial: null }, "--tw-backdrop-contrast": { inherits: !1, initial: null }, "--tw-backdrop-grayscale": { inherits: !1, initial: null }, "--tw-backdrop-hue-rotate": { inherits: !1, initial: null }, "--tw-backdrop-invert": { inherits: !1, initial: null }, "--tw-backdrop-opacity": { inherits: !1, initial: null }, "--tw-backdrop-saturate": { inherits: !1, initial: null }, "--tw-backdrop-sepia": { inherits: !1, initial: null }, "--tw-duration": { inherits: !1, initial: null }, "--tw-ease": { inherits: !1, initial: null }, "--tw-content": { inherits: !1, initial: '""' } }, rules: [[":root, :host", null, 2, [["--spacing", ".25rem"], ["--text-xs", ".75rem"], ["--text-xs--line-height", "calc(1 / .75)"], ["--text-sm", ".875rem"], ["--text-sm--line-height", "calc(1.25 / .875)"], ["--font-weight-normal", "400"], ["--font-weight-medium", "500"], ["--font-weight-semibold", "600"], ["--font-weight-bold", "700"], ["--tracking-wide", ".025em"], ["--leading-tight", "1.25"], ["--leading-relaxed", "1.625"], ["--ease-out", "cubic-bezier(0, 0, .2, 1)"], ["--animate-pulse", "pulse 2s cubic-bezier(.4, 0, .6, 1) infinite"], ["--blur-xl", "24px"], ["--default-transition-duration", ".15s"], ["--default-transition-timing-function", "cubic-bezier(.4, 0, .2, 1)"], ["--animate-toast-in", "toast-in .2s cubic-bezier(.22, 1, .36, 1)"], ["--animate-host-pulse", "host-connecting-pulse 1.4s ease-in-out infinite"], ["--animate-drop-zone", "drop-zone-in .14s ease-out, drop-zone-pulse 1.2s ease-in-out .14s infinite"]]], ["::selection", null, 3, [["background", "var(--accent)"], ["color", "var(--panel-bg)"]]], [":where(input, textarea)::placeholder", null, 3, [["color", "var(--subtext-0)"], ["opacity", "1"]]], [":where(button, input, select, textarea)", null, 3, [["border", "0"]]], [':where(button, a[href], select, summary, [role="button"], [role="menuitem"]):focus-visible', null, 3, [["outline", "2px solid var(--accent)"], ["outline-offset", "-2px"]]], ["::-webkit-scrollbar", null, 3, [["width", "var(--scrollbar-size)"], ["height", "var(--scrollbar-size)"]]], ["::-webkit-scrollbar-track", null, 3, [["background", "none"]]], ["::-webkit-scrollbar-corner", null, 3, [["background", "none"]]], ["::-webkit-scrollbar-thumb", null, 3, [["background", "var(--text)"]]], ["::-webkit-scrollbar-thumb", null, 3, [["background", "color-mix(in srgb, var(--text) 20%, transparent)"]]], ["::-webkit-scrollbar-thumb", null, 3, [["border-radius", "var(--scrollbar-size)"]]], ["::-webkit-scrollbar-thumb:hover", null, 3, [["background", "var(--text)"]]], ["::-webkit-scrollbar-thumb:hover", null, 3, [["background", "color-mix(in srgb, var(--text) 40%, transparent)"]]], [".xterm .xterm-scrollable-element > .xterm-scrollbar > .xterm-slider", null, 3, [["border-radius", "var(--scrollbar-size)"]]], [".\\@container, .\\[container-type\\:inline-size\\]", null, 4, [["container-type", "inline-size"]]], [".pointer-events-auto", null, 4, [["pointer-events", "auto"]]], [".pointer-events-none", null, 4, [["pointer-events", "none"]]], [".collapse", null, 4, [["visibility", "collapse"]]], [".invisible", null, 4, [["visibility", "hidden"]]], [".visible", null, 4, [["visibility", "visible"]]], [".sr-only", null, 4, [["clip-path", "inset(50%)"], ["white-space", "nowrap"], ["border-width", "0"], ["width", "1px"], ["height", "1px"], ["margin", "-1px"], ["padding", "0"], ["position", "absolute"], ["overflow", "hidden"]]], [".absolute", null, 4, [["position", "absolute"]]], [".fixed", null, 4, [["position", "fixed"]]], [".relative", null, 4, [["position", "relative"]]], [".static", null, 4, [["position", "static"]]], [".sticky", null, 4, [["position", "sticky"]]], [".inset-0", null, 4, [["inset", "0"]]], [".inset-x-0", null, 4, [["inset-inline", "0"]]], [".inset-x-2", null, 4, [["inset-inline", "calc(var(--spacing) * 2)"]]], [".inset-y-0", null, 4, [["inset-block", "0"]]], [".-top-1", null, 4, [["top", "calc(var(--spacing) * -1)"]]], [".-top-1\\.5", null, 4, [["top", "calc(var(--spacing) * -1.5)"]]], [".top-0", null, 4, [["top", "0"]]], [".top-1", null, 4, [["top", "var(--spacing)"]]], [".top-1\\.5", null, 4, [["top", "calc(var(--spacing) * 1.5)"]]], [".top-1\\/2", null, 4, [["top", "50%"]]], [".top-2", null, 4, [["top", "calc(var(--spacing) * 2)"]]], [".top-3", null, 4, [["top", "calc(var(--spacing) * 3)"]]], [".top-4", null, 4, [["top", "calc(var(--spacing) * 4)"]]], [".top-\\[0\\.1rem\\]", null, 4, [["top", ".1rem"]]], [".top-\\[7px\\]", null, 4, [["top", "7px"]]], [".top-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-top\\)\\)\\]", null, 4, [["top", "max(.75rem, env(safe-area-inset-top))"]]], [".top-full", null, 4, [["top", "100%"]]], [".top-px", null, 4, [["top", "1px"]]], [".-right-1", null, 4, [["right", "calc(var(--spacing) * -1)"]]], [".-right-1\\.5", null, 4, [["right", "calc(var(--spacing) * -1.5)"]]], [".right-0", null, 4, [["right", "0"]]], [".right-1", null, 4, [["right", "var(--spacing)"]]], [".right-3", null, 4, [["right", "calc(var(--spacing) * 3)"]]], [".right-4", null, 4, [["right", "calc(var(--spacing) * 4)"]]], [".right-\\[0\\.8rem\\]", null, 4, [["right", ".8rem"]]], [".right-\\[0\\.25rem\\]", null, 4, [["right", ".25rem"]]], [".right-\\[1\\.6rem\\]", null, 4, [["right", "1.6rem"]]], [".right-\\[3px\\]", null, 4, [["right", "3px"]]], [".right-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-right\\)\\)\\]", null, 4, [["right", "max(.75rem, env(safe-area-inset-right))"]]], [".right-full", null, 4, [["right", "100%"]]], [".-bottom-\\[4px\\]", null, 4, [["bottom", "-4px"]]], [".bottom-0", null, 4, [["bottom", "0"]]], [".bottom-2", null, 4, [["bottom", "calc(var(--spacing) * 2)"]]], [".bottom-3", null, 4, [["bottom", "calc(var(--spacing) * 3)"]]], [".bottom-\\[0\\.8rem\\]", null, 4, [["bottom", ".8rem"]]], [".bottom-full", null, 4, [["bottom", "100%"]]], [".-left-8", null, 4, [["left", "calc(var(--spacing) * -8)"]]], [".-left-\\[2px\\]", null, 4, [["left", "-2px"]]], [".-left-\\[3px\\]", null, 4, [["left", "-3px"]]], [".-left-px", null, 4, [["left", "-1px"]]], [".left-0", null, 4, [["left", "0"]]], [".left-2", null, 4, [["left", "calc(var(--spacing) * 2)"]]], [".left-\\[0\\.1rem\\]", null, 4, [["left", ".1rem"]]], [".left-\\[3px\\]", null, 4, [["left", "3px"]]], [".left-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["left", "max(.75rem, env(safe-area-inset-left))"]]], [".left-full", null, 4, [["left", "100%"]]], [".left-px", null, 4, [["left", "1px"]]], [".isolate", null, 4, [["isolation", "isolate"]]], [".z-4", null, 4, [["z-index", "4"]]], [".z-5", null, 4, [["z-index", "5"]]], [".z-10", null, 4, [["z-index", "10"]]], [".z-20", null, 4, [["z-index", "20"]]], [".z-30", null, 4, [["z-index", "30"]]], [".z-40", null, 4, [["z-index", "40"]]], [".z-50", null, 4, [["z-index", "50"]]], [".z-\\[2\\]", null, 4, [["z-index", "2"]]], [".z-\\[3\\]", null, 4, [["z-index", "3"]]], [".z-\\[5\\]", null, 4, [["z-index", "5"]]], [".z-\\[1000\\]", null, 4, [["z-index", "1000"]]], [".z-\\[2000\\]", null, 4, [["z-index", "2000"]]], [".z-\\[2100\\]", null, 4, [["z-index", "2100"]]], [".z-\\[2200\\]", null, 4, [["z-index", "2200"]]], [".z-\\[3000\\]", null, 4, [["z-index", "3000"]]], [".z-\\[3100\\]", null, 4, [["z-index", "3100"]]], [".z-\\[4000\\]", null, 4, [["z-index", "4000"]]], [".z-\\[9998\\]", null, 4, [["z-index", "9998"]]], [".z-\\[9999\\]", null, 4, [["z-index", "9999"]]], [".z-\\[10000\\]", null, 4, [["z-index", "10000"]]], [".z-\\[10001\\]", null, 4, [["z-index", "10001"]]], [".z-auto", null, 4, [["z-index", "auto"]]], [".order-last", null, 4, [["order", "9999"]]], [".col-\\[1\\/-1\\]", null, 4, [["grid-column", "1 / -1"]]], [".container", null, 4, [["width", "100%"]]], [".container", ["(min-width: 40rem)"], 4, [["max-width", "40rem"]]], [".container", ["(min-width: 48rem)"], 4, [["max-width", "48rem"]]], [".container", ["(min-width: 64rem)"], 4, [["max-width", "64rem"]]], [".container", ["(min-width: 80rem)"], 4, [["max-width", "80rem"]]], [".container", ["(min-width: 96rem)"], 4, [["max-width", "96rem"]]], [".m-0", null, 4, [["margin", "0"]]], [".m-2", null, 4, [["margin", "calc(var(--spacing) * 2)"]]], [".m-auto", null, 4, [["margin", "auto"]]], [".mx-0", null, 4, [["margin-inline", "0"]]], [".mx-0\\.5", null, 4, [["margin-inline", "calc(var(--spacing) * .5)"]]], [".mx-2", null, 4, [["margin-inline", "calc(var(--spacing) * 2)"]]], [".mx-3", null, 4, [["margin-inline", "calc(var(--spacing) * 3)"]]], [".mx-\\[0\\.3rem\\]", null, 4, [["margin-inline", ".3rem"]]], [".mx-\\[0\\.5rem\\]", null, 4, [["margin-inline", ".5rem"]]], [".mx-\\[0\\.7rem\\]", null, 4, [["margin-inline", ".7rem"]]], [".mx-\\[0\\.65rem\\]", null, 4, [["margin-inline", ".65rem"]]], [".mx-\\[3px\\]", null, 4, [["margin-inline", "3px"]]], [".mx-\\[11px\\]", null, 4, [["margin-inline", "11px"]]], [".mx-auto", null, 4, [["margin-inline", "auto"]]], [".my-0\\.5", null, 4, [["margin-block", "calc(var(--spacing) * .5)"]]], [".my-1", null, 4, [["margin-block", "var(--spacing)"]]], [".my-2", null, 4, [["margin-block", "calc(var(--spacing) * 2)"]]], [".my-\\[0\\.2rem\\]", null, 4, [["margin-block", ".2rem"]]], [".my-\\[0\\.3rem\\]", null, 4, [["margin-block", ".3rem"]]], [".my-\\[0\\.6rem\\]", null, 4, [["margin-block", ".6rem"]]], [".my-\\[0\\.28rem\\]", null, 4, [["margin-block", ".28rem"]]], [".my-\\[0\\.45rem\\]", null, 4, [["margin-block", ".45rem"]]], [".my-\\[0\\.55rem\\]", null, 4, [["margin-block", ".55rem"]]], [".my-\\[3px\\]", null, 4, [["margin-block", "3px"]]], [".-mt-\\[2px\\]", null, 4, [["margin-top", "-2px"]]], [".mt-0", null, 4, [["margin-top", "0"]]], [".mt-0\\.5", null, 4, [["margin-top", "calc(var(--spacing) * .5)"]]], [".mt-1", null, 4, [["margin-top", "var(--spacing)"]]], [".mt-1\\.5", null, 4, [["margin-top", "calc(var(--spacing) * 1.5)"]]], [".mt-2", null, 4, [["margin-top", "calc(var(--spacing) * 2)"]]], [".mt-3", null, 4, [["margin-top", "calc(var(--spacing) * 3)"]]], [".mt-4", null, 4, [["margin-top", "calc(var(--spacing) * 4)"]]], [".mt-\\[0\\.1rem\\]", null, 4, [["margin-top", ".1rem"]]], [".mt-\\[0\\.2rem\\]", null, 4, [["margin-top", ".2rem"]]], [".mt-\\[0\\.3rem\\]", null, 4, [["margin-top", ".3rem"]]], [".mt-\\[0\\.4rem\\]", null, 4, [["margin-top", ".4rem"]]], [".mt-\\[0\\.5em\\]", null, 4, [["margin-top", ".5em"]]], [".mt-\\[0\\.15rem\\]", null, 4, [["margin-top", ".15rem"]]], [".mt-\\[0\\.35rem\\]", null, 4, [["margin-top", ".35rem"]]], [".-mr-1", null, 4, [["margin-right", "calc(var(--spacing) * -1)"]]], [".mr-1", null, 4, [["margin-right", "var(--spacing)"]]], [".mr-1\\.5", null, 4, [["margin-right", "calc(var(--spacing) * 1.5)"]]], [".mr-\\[0\\.3rem\\]", null, 4, [["margin-right", ".3rem"]]], [".mr-\\[0\\.7rem\\]", null, 4, [["margin-right", ".7rem"]]], [".mr-auto", null, 4, [["margin-right", "auto"]]], [".mb-0", null, 4, [["margin-bottom", "0"]]], [".mb-0\\.5", null, 4, [["margin-bottom", "calc(var(--spacing) * .5)"]]], [".mb-1", null, 4, [["margin-bottom", "var(--spacing)"]]], [".mb-1\\.5", null, 4, [["margin-bottom", "calc(var(--spacing) * 1.5)"]]], [".mb-2", null, 4, [["margin-bottom", "calc(var(--spacing) * 2)"]]], [".mb-3", null, 4, [["margin-bottom", "calc(var(--spacing) * 3)"]]], [".mb-4", null, 4, [["margin-bottom", "calc(var(--spacing) * 4)"]]], [".mb-8", null, 4, [["margin-bottom", "calc(var(--spacing) * 8)"]]], [".mb-\\[0\\.2rem\\]", null, 4, [["margin-bottom", ".2rem"]]], [".mb-\\[0\\.3rem\\]", null, 4, [["margin-bottom", ".3rem"]]], [".mb-\\[0\\.4rem\\]", null, 4, [["margin-bottom", ".4rem"]]], [".mb-\\[0\\.6rem\\]", null, 4, [["margin-bottom", ".6rem"]]], [".mb-\\[0\\.7rem\\]", null, 4, [["margin-bottom", ".7rem"]]], [".mb-\\[0\\.9rem\\]", null, 4, [["margin-bottom", ".9rem"]]], [".mb-\\[0\\.15rem\\]", null, 4, [["margin-bottom", ".15rem"]]], [".mb-\\[0\\.35rem\\]", null, 4, [["margin-bottom", ".35rem"]]], [".mb-\\[0\\.45rem\\]", null, 4, [["margin-bottom", ".45rem"]]], [".mb-\\[0\\.55rem\\]", null, 4, [["margin-bottom", ".55rem"]]], [".mb-\\[1\\.1rem\\]", null, 4, [["margin-bottom", "1.1rem"]]], [".-ml-0\\.5", null, 4, [["margin-left", "calc(var(--spacing) * -.5)"]]], [".-ml-1", null, 4, [["margin-left", "calc(var(--spacing) * -1)"]]], [".-ml-2", null, 4, [["margin-left", "calc(var(--spacing) * -2)"]]], [".ml-1", null, 4, [["margin-left", "var(--spacing)"]]], [".ml-2", null, 4, [["margin-left", "calc(var(--spacing) * 2)"]]], [".ml-4", null, 4, [["margin-left", "calc(var(--spacing) * 4)"]]], [".ml-\\[0\\.3rem\\]", null, 4, [["margin-left", ".3rem"]]], [".ml-\\[0\\.4rem\\]", null, 4, [["margin-left", ".4rem"]]], [".ml-\\[0\\.5rem\\]", null, 4, [["margin-left", ".5rem"]]], [".ml-\\[0\\.9rem\\]", null, 4, [["margin-left", ".9rem"]]], [".ml-\\[0\\.35rem\\]", null, 4, [["margin-left", ".35rem"]]], [".ml-\\[0\\.55rem\\]", null, 4, [["margin-left", ".55rem"]]], [".ml-\\[1\\.45rem\\]", null, 4, [["margin-left", "1.45rem"]]], [".ml-\\[1\\.375rem\\]", null, 4, [["margin-left", "1.375rem"]]], [".ml-\\[2\\.025rem\\]", null, 4, [["margin-left", "2.025rem"]]], [".ml-\\[2\\.375rem\\]", null, 4, [["margin-left", "2.375rem"]]], [".ml-\\[6\\.1rem\\]", null, 4, [["margin-left", "6.1rem"]]], [".ml-auto", null, 4, [["margin-left", "auto"]]], [".box-border", null, 4, [["box-sizing", "border-box"]]], [".\\!hidden", null, 4, [["display", "none", 1]]], [".\\[display\\:-webkit-box\\]", null, 4, [["display", "-webkit-box"]]], [".\\[display\\:var\\(--pane-grip\\,flex\\)\\]", null, 4, [["display", "var(--pane-grip, flex)"]]], [".block", null, 4, [["display", "block"]]], [".contents", null, 4, [["display", "contents"]]], [".flex", null, 4, [["display", "flex"]]], [".grid", null, 4, [["display", "grid"]]], [".hidden", null, 4, [["display", "none"]]], [".inline", null, 4, [["display", "inline"]]], [".inline-block", null, 4, [["display", "inline-block"]]], [".inline-flex", null, 4, [["display", "inline-flex"]]], [".table", null, 4, [["display", "table"]]], [".size-1", null, 4, [["width", "var(--spacing)"], ["height", "var(--spacing)"]]], [".size-1\\.5", null, 4, [["width", "calc(var(--spacing) * 1.5)"], ["height", "calc(var(--spacing) * 1.5)"]]], [".size-2", null, 4, [["width", "calc(var(--spacing) * 2)"], ["height", "calc(var(--spacing) * 2)"]]], [".size-3", null, 4, [["width", "calc(var(--spacing) * 3)"], ["height", "calc(var(--spacing) * 3)"]]], [".size-5", null, 4, [["width", "calc(var(--spacing) * 5)"], ["height", "calc(var(--spacing) * 5)"]]], [".size-6", null, 4, [["width", "calc(var(--spacing) * 6)"], ["height", "calc(var(--spacing) * 6)"]]], [".size-7", null, 4, [["width", "calc(var(--spacing) * 7)"], ["height", "calc(var(--spacing) * 7)"]]], [".size-8", null, 4, [["width", "calc(var(--spacing) * 8)"], ["height", "calc(var(--spacing) * 8)"]]], [".size-11", null, 4, [["width", "calc(var(--spacing) * 11)"], ["height", "calc(var(--spacing) * 11)"]]], [".size-14", null, 4, [["width", "calc(var(--spacing) * 14)"], ["height", "calc(var(--spacing) * 14)"]]], [".size-20", null, 4, [["width", "calc(var(--spacing) * 20)"], ["height", "calc(var(--spacing) * 20)"]]], [".size-\\[0\\.6rem\\]", null, 4, [["width", ".6rem"], ["height", ".6rem"]]], [".size-\\[1\\.2rem\\]", null, 4, [["width", "1.2rem"], ["height", "1.2rem"]]], [".size-\\[5px\\]", null, 4, [["width", "5px"], ["height", "5px"]]], [".size-\\[14px\\]", null, 4, [["width", "14px"], ["height", "14px"]]], [".size-\\[calc\\(14px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["width", "calc(14px * var(--zoom, 1))"], ["height", "calc(14px * var(--zoom, 1))"]]], [".size-full", null, 4, [["width", "100%"], ["height", "100%"]]], [".h-1", null, 4, [["height", "var(--spacing)"]]], [".h-1\\.5", null, 4, [["height", "calc(var(--spacing) * 1.5)"]]], [".h-2", null, 4, [["height", "calc(var(--spacing) * 2)"]]], [".h-3", null, 4, [["height", "calc(var(--spacing) * 3)"]]], [".h-4", null, 4, [["height", "calc(var(--spacing) * 4)"]]], [".h-5", null, 4, [["height", "calc(var(--spacing) * 5)"]]], [".h-6", null, 4, [["height", "calc(var(--spacing) * 6)"]]], [".h-7", null, 4, [["height", "calc(var(--spacing) * 7)"]]], [".h-8", null, 4, [["height", "calc(var(--spacing) * 8)"]]], [".h-9", null, 4, [["height", "calc(var(--spacing) * 9)"]]], [".h-11", null, 4, [["height", "calc(var(--spacing) * 11)"]]], [".h-12", null, 4, [["height", "calc(var(--spacing) * 12)"]]], [".h-20", null, 4, [["height", "calc(var(--spacing) * 20)"]]], [".h-44", null, 4, [["height", "calc(var(--spacing) * 44)"]]], [".h-\\[1\\.1rem\\]", null, 4, [["height", "1.1rem"]]], [".h-\\[1\\.3rem\\]", null, 4, [["height", "1.3rem"]]], [".h-\\[1\\.4rem\\]", null, 4, [["height", "1.4rem"]]], [".h-\\[1\\.25rem\\]", null, 4, [["height", "1.25rem"]]], [".h-\\[2px\\]", null, 4, [["height", "2px"]]], [".h-\\[5px\\]", null, 4, [["height", "5px"]]], [".h-\\[14px\\]", null, 4, [["height", "14px"]]], [".h-\\[18px\\]", null, 4, [["height", "18px"]]], [".h-\\[26px\\]", null, 4, [["height", "26px"]]], [".h-\\[29px\\]", null, 4, [["height", "29px"]]], [".h-\\[43px\\]", null, 4, [["height", "43px"]]], [".h-\\[calc\\(100\\%-max\\(0\\.5rem\\,env\\(safe-area-inset-top\\)\\)\\)\\]", null, 4, [["height", "calc(100% - max(.5rem, env(safe-area-inset-top)))"]]], [".h-auto", null, 4, [["height", "auto"]]], [".h-full", null, 4, [["height", "100%"]]], [".h-px", null, 4, [["height", "1px"]]], [".max-h-24", null, 4, [["max-height", "calc(var(--spacing) * 24)"]]], [".max-h-40", null, 4, [["max-height", "calc(var(--spacing) * 40)"]]], [".max-h-48", null, 4, [["max-height", "calc(var(--spacing) * 48)"]]], [".max-h-56", null, 4, [["max-height", "calc(var(--spacing) * 56)"]]], [".max-h-72", null, 4, [["max-height", "calc(var(--spacing) * 72)"]]], [".max-h-\\[8rem\\]", null, 4, [["max-height", "8rem"]]], [".max-h-\\[13rem\\]", null, 4, [["max-height", "13rem"]]], [".max-h-\\[16rem\\]", null, 4, [["max-height", "16rem"]]], [".max-h-\\[30\\%\\]", null, 4, [["max-height", "30%"]]], [".max-h-\\[30vh\\]", null, 4, [["max-height", "30vh"]]], [".max-h-\\[35vh\\]", null, 4, [["max-height", "35vh"]]], [".max-h-\\[40\\%\\]", null, 4, [["max-height", "40%"]]], [".max-h-\\[40vh\\]", null, 4, [["max-height", "40vh"]]], [".max-h-\\[50dvh\\]", null, 4, [["max-height", "50dvh"]]], [".max-h-\\[50vh\\]", null, 4, [["max-height", "50vh"]]], [".max-h-\\[60\\%\\]", null, 4, [["max-height", "60%"]]], [".max-h-\\[70\\%\\]", null, 4, [["max-height", "70%"]]], [".max-h-\\[85vh\\]", null, 4, [["max-height", "85vh"]]], [".max-h-\\[90\\%\\]", null, 4, [["max-height", "90%"]]], [".max-h-\\[190px\\]", null, 4, [["max-height", "190px"]]], [".max-h-\\[240px\\]", null, 4, [["max-height", "240px"]]], [".max-h-\\[260px\\]", null, 4, [["max-height", "260px"]]], [".max-h-\\[calc\\(85vh-4rem\\)\\]", null, 4, [["max-height", "calc(85vh - 4rem)"]]], [".max-h-\\[calc\\(100dvh_-_2rem\\)\\]", null, 4, [["max-height", "calc(100dvh - 2rem)"]]], [".max-h-\\[calc\\(100dvh_-_4rem\\)\\]", null, 4, [["max-height", "calc(100dvh - 4rem)"]]], [".max-h-\\[min\\(420px\\,calc\\(100dvh_-_16vh_-_2rem\\)\\)\\]", null, 4, [["max-height", "min(420px, 100dvh - 16vh - 2rem)"]]], [".max-h-\\[min\\(480px\\,calc\\(100dvh_-_16vh_-_2rem\\)\\)\\]", null, 4, [["max-height", "min(480px, 100dvh - 16vh - 2rem)"]]], [".max-h-full", null, 4, [["max-height", "100%"]]], [".min-h-0", null, 4, [["min-height", "0"]]], [".min-h-6", null, 4, [["min-height", "calc(var(--spacing) * 6)"]]], [".min-h-7", null, 4, [["min-height", "calc(var(--spacing) * 7)"]]], [".min-h-8", null, 4, [["min-height", "calc(var(--spacing) * 8)"]]], [".min-h-9", null, 4, [["min-height", "calc(var(--spacing) * 9)"]]], [".min-h-10", null, 4, [["min-height", "calc(var(--spacing) * 10)"]]], [".min-h-11", null, 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".min-h-12", null, 4, [["min-height", "calc(var(--spacing) * 12)"]]], [".min-h-20", null, 4, [["min-height", "calc(var(--spacing) * 20)"]]], [".min-h-40", null, 4, [["min-height", "calc(var(--spacing) * 40)"]]], [".min-h-\\[1\\.5em\\]", null, 4, [["min-height", "1.5em"]]], [".min-h-\\[1\\.7rem\\]", null, 4, [["min-height", "1.7rem"]]], [".min-h-\\[1\\.8rem\\]", null, 4, [["min-height", "1.8rem"]]], [".min-h-\\[2\\.5rem\\]", null, 4, [["min-height", "2.5rem"]]], [".min-h-\\[3\\.2rem\\]", null, 4, [["min-height", "3.2rem"]]], [".min-h-\\[3\\.25rem\\]", null, 4, [["min-height", "3.25rem"]]], [".min-h-\\[6rem\\]", null, 4, [["min-height", "6rem"]]], [".min-h-\\[8rem\\]", null, 4, [["min-height", "8rem"]]], [".min-h-\\[10rem\\]", null, 4, [["min-height", "10rem"]]], [".min-h-\\[12rem\\]", null, 4, [["min-height", "12rem"]]], [".min-h-\\[13rem\\]", null, 4, [["min-height", "13rem"]]], [".min-h-\\[32px\\]", null, 4, [["min-height", "32px"]]], [".min-h-\\[44px\\]", null, 4, [["min-height", "44px"]]], [".min-h-\\[60px\\]", null, 4, [["min-height", "60px"]]], [".min-h-\\[100dvh\\]", null, 4, [["min-height", "100dvh"]]], [".min-h-\\[calc\\(22px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["min-height", "calc(22px * var(--zoom, 1))"]]], [".min-h-full", null, 4, [["min-height", "100%"]]], [".w-2", null, 4, [["width", "calc(var(--spacing) * 2)"]]], [".w-2\\.5", null, 4, [["width", "calc(var(--spacing) * 2.5)"]]], [".w-3", null, 4, [["width", "calc(var(--spacing) * 3)"]]], [".w-3\\.5", null, 4, [["width", "calc(var(--spacing) * 3.5)"]]], [".w-4", null, 4, [["width", "calc(var(--spacing) * 4)"]]], [".w-5", null, 4, [["width", "calc(var(--spacing) * 5)"]]], [".w-7", null, 4, [["width", "calc(var(--spacing) * 7)"]]], [".w-8", null, 4, [["width", "calc(var(--spacing) * 8)"]]], [".w-9", null, 4, [["width", "calc(var(--spacing) * 9)"]]], [".w-10", null, 4, [["width", "calc(var(--spacing) * 10)"]]], [".w-11", null, 4, [["width", "calc(var(--spacing) * 11)"]]], [".w-20", null, 4, [["width", "calc(var(--spacing) * 20)"]]], [".w-40", null, 4, [["width", "calc(var(--spacing) * 40)"]]], [".w-44", null, 4, [["width", "calc(var(--spacing) * 44)"]]], [".w-60", null, 4, [["width", "calc(var(--spacing) * 60)"]]], [".w-\\[0\\.7rem\\]", null, 4, [["width", ".7rem"]]], [".w-\\[0\\.9rem\\]", null, 4, [["width", ".9rem"]]], [".w-\\[1\\.1rem\\]", null, 4, [["width", "1.1rem"]]], [".w-\\[1\\.4rem\\]", null, 4, [["width", "1.4rem"]]], [".w-\\[1\\.5rem\\]", null, 4, [["width", "1.5rem"]]], [".w-\\[1\\.6rem\\]", null, 4, [["width", "1.6rem"]]], [".w-\\[1\\.25rem\\]", null, 4, [["width", "1.25rem"]]], [".w-\\[2\\.4rem\\]", null, 4, [["width", "2.4rem"]]], [".w-\\[2\\.25rem\\]", null, 4, [["width", "2.25rem"]]], [".w-\\[6rem\\]", null, 4, [["width", "6rem"]]], [".w-\\[11rem\\]", null, 4, [["width", "11rem"]]], [".w-\\[13px\\]", null, 4, [["width", "13px"]]], [".w-\\[15rem\\]", null, 4, [["width", "15rem"]]], [".w-\\[16rem\\]", null, 4, [["width", "16rem"]]], [".w-\\[18px\\]", null, 4, [["width", "18px"]]], [".w-\\[100cqi\\]", null, 4, [["width", "100cqi"]]], [".w-\\[300px\\]", null, 4, [["width", "300px"]]], [".w-\\[calc\\(\\(100\\%-0\\.875rem\\)\\/8\\)\\]", null, 4, [["width", "calc(12.5% - .109375rem)"]]], [".w-\\[calc\\(100\\%_-_0\\.6rem\\)\\]", null, 4, [["width", "calc(100% - .6rem)"]]], [".w-\\[calc\\(100\\%_-_1rem\\)\\]", null, 4, [["width", "calc(100% - 1rem)"]]], [".w-\\[min\\(22rem\\,calc\\(100vw-3rem\\)\\)\\]", null, 4, [["width", "min(22rem, 100vw - 3rem)"]]], [".w-\\[min\\(26rem\\,80vw\\)\\]", null, 4, [["width", "min(26rem, 80vw)"]]], [".w-\\[min\\(26rem\\,100\\%\\)\\]", null, 4, [["width", "min(26rem, 100%)"]]], [".w-\\[min\\(28rem\\,calc\\(100vw-2\\.5rem\\)\\)\\]", null, 4, [["width", "min(28rem, 100vw - 2.5rem)"]]], [".w-\\[min\\(30rem\\,92vw\\)\\]", null, 4, [["width", "min(30rem, 92vw)"]]], [".w-\\[min\\(32rem\\,100\\%\\)\\]", null, 4, [["width", "min(32rem, 100%)"]]], [".w-\\[min\\(340px\\,calc\\(100vw-16px\\)\\)\\]", null, 4, [["width", "min(340px, 100vw - 16px)"]]], [".w-\\[min\\(360px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(360px, 100vw - 2rem)"]]], [".w-\\[min\\(420px\\,calc\\(100vw_-_16px\\)\\)\\]", null, 4, [["width", "min(420px, 100vw - 16px)"]]], [".w-\\[min\\(480px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(480px, 100vw - 2rem)"]]], [".w-\\[min\\(560px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(560px, 100vw - 2rem)"]]], [".w-\\[var\\(--sidebar-width\\,240px\\)\\]", null, 4, [["width", "var(--sidebar-width, 240px)"]]], [".w-\\[var\\(--tools-width\\)\\]", null, 4, [["width", "var(--tools-width)"]]], [".w-auto", null, 4, [["width", "auto"]]], [".w-full", null, 4, [["width", "100%"]]], [".w-px", null, 4, [["width", "1px"]]], [".max-w-24", null, 4, [["max-width", "calc(var(--spacing) * 24)"]]], [".max-w-32", null, 4, [["max-width", "calc(var(--spacing) * 32)"]]], [".max-w-\\[9rem\\]", null, 4, [["max-width", "9rem"]]], [".max-w-\\[10rem\\]", null, 4, [["max-width", "10rem"]]], [".max-w-\\[11rem\\]", null, 4, [["max-width", "11rem"]]], [".max-w-\\[12rem\\]", null, 4, [["max-width", "12rem"]]], [".max-w-\\[14rem\\]", null, 4, [["max-width", "14rem"]]], [".max-w-\\[16rem\\]", null, 4, [["max-width", "16rem"]]], [".max-w-\\[18rem\\]", null, 4, [["max-width", "18rem"]]], [".max-w-\\[24rem\\]", null, 4, [["max-width", "24rem"]]], [".max-w-\\[25\\%\\]", null, 4, [["max-width", "25%"]]], [".max-w-\\[26rem\\]", null, 4, [["max-width", "26rem"]]], [".max-w-\\[28rem\\]", null, 4, [["max-width", "28rem"]]], [".max-w-\\[35\\%\\]", null, 4, [["max-width", "35%"]]], [".max-w-\\[38\\%\\]", null, 4, [["max-width", "38%"]]], [".max-w-\\[40\\%\\]", null, 4, [["max-width", "40%"]]], [".max-w-\\[45\\%\\]", null, 4, [["max-width", "45%"]]], [".max-w-\\[46rem\\]", null, 4, [["max-width", "46rem"]]], [".max-w-\\[50\\%\\]", null, 4, [["max-width", "50%"]]], [".max-w-\\[55\\%\\]", null, 4, [["max-width", "55%"]]], [".max-w-\\[56rem\\]", null, 4, [["max-width", "56rem"]]], [".max-w-\\[85\\%\\]", null, 4, [["max-width", "85%"]]], [".max-w-\\[140px\\]", null, 4, [["max-width", "140px"]]], [".max-w-\\[320px\\]", null, 4, [["max-width", "320px"]]], [".max-w-\\[min\\(22rem\\,calc\\(100\\%-1\\.5rem\\)\\)\\]", null, 4, [["max-width", "min(22rem, 100% - 1.5rem)"]]], [".max-w-\\[min\\(30rem\\,calc\\(100\\%-1\\.6rem\\)\\)\\]", null, 4, [["max-width", "min(30rem, 100% - 1.6rem)"]]], [".max-w-\\[min\\(34rem\\,calc\\(100\\%-1\\.5rem\\)\\)\\]", null, 4, [["max-width", "min(34rem, 100% - 1.5rem)"]]], [".max-w-\\[min\\(42rem\\,calc\\(100cqi-6\\.9rem\\)\\)\\]", null, 4, [["max-width", "min(42rem, 100cqi - 6.9rem)"]]], [".max-w-\\[min\\(320px\\,calc\\(100vw_-_24px\\)\\)\\]", null, 4, [["max-width", "min(320px, 100vw - 24px)"]]], [".max-w-full", null, 4, [["max-width", "100%"]]], [".max-w-none", null, 4, [["max-width", "none"]]], [".min-w-0", null, 4, [["min-width", "0"]]], [".min-w-6", null, 4, [["min-width", "calc(var(--spacing) * 6)"]]], [".min-w-8", null, 4, [["min-width", "calc(var(--spacing) * 8)"]]], [".min-w-11", null, 4, [["min-width", "calc(var(--spacing) * 11)"]]], [".min-w-12", null, 4, [["min-width", "calc(var(--spacing) * 12)"]]], [".min-w-16", null, 4, [["min-width", "calc(var(--spacing) * 16)"]]], [".min-w-24", null, 4, [["min-width", "calc(var(--spacing) * 24)"]]], [".min-w-36", null, 4, [["min-width", "calc(var(--spacing) * 36)"]]], [".min-w-\\[1\\.25rem\\]", null, 4, [["min-width", "1.25rem"]]], [".min-w-\\[3\\.5rem\\]", null, 4, [["min-width", "3.5rem"]]], [".min-w-\\[4\\.5rem\\]", null, 4, [["min-width", "4.5rem"]]], [".min-w-\\[4\\.75rem\\]", null, 4, [["min-width", "4.75rem"]]], [".min-w-\\[5\\.5rem\\]", null, 4, [["min-width", "5.5rem"]]], [".min-w-\\[7rem\\]", null, 4, [["min-width", "7rem"]]], [".min-w-\\[8rem\\]", null, 4, [["min-width", "8rem"]]], [".min-w-\\[9rem\\]", null, 4, [["min-width", "9rem"]]], [".min-w-\\[14px\\]", null, 4, [["min-width", "14px"]]], [".min-w-\\[200px\\]", null, 4, [["min-width", "200px"]]], [".min-w-max", null, 4, [["min-width", "max-content"]]], [".flex-1", null, 4, [["flex", "1"]]], [".flex-\\[0_0_5rem\\]", null, 4, [["flex", "0 0 5rem"]]], [".flex-\\[0_0_8px\\]", null, 4, [["flex", "0 0 8px"]]], [".flex-\\[0_1_40\\%\\]", null, 4, [["flex", "0 40%"]]], [".flex-\\[1_1_8rem\\]", null, 4, [["flex", "8rem"]]], [".flex-\\[1_1_9rem\\]", null, 4, [["flex", "9rem"]]], [".flex-\\[1_1_100\\%\\]", null, 4, [["flex", "100%"]]], [".flex-\\[2\\]", null, 4, [["flex", "2"]]], [".flex-initial", null, 4, [["flex", "0 auto"]]], [".flex-none", null, 4, [["flex", "none"]]], [".shrink", null, 4, [["flex-shrink", "1"]]], [".shrink-0", null, 4, [["flex-shrink", "0"]]], [".shrink-\\[0\\.001\\]", null, 4, [["flex-shrink", ".001"]]], [".shrink-\\[2\\]", null, 4, [["flex-shrink", "2"]]], [".grow", null, 4, [["flex-grow", "1"]]], [".basis-0", null, 4, [["flex-basis", "0"]]], [".basis-\\[14rem\\]", null, 4, [["flex-basis", "14rem"]]], [".basis-full", null, 4, [["flex-basis", "100%"]]], [".-translate-y-1\\/2", null, 4, [["--tw-translate-y", "calc(calc(1 / 2 * 100%) * -1)"], ["translate", "var(--tw-translate-x) var(--tw-translate-y)"]]], [".\\[transform\\:translateY\\(-50\\%\\)\\]", null, 4, [["transform", "translateY(-50%)"]]], [".transform", null, 4, [["transform", "var(--tw-rotate-x, ) var(--tw-rotate-y, ) var(--tw-rotate-z, ) var(--tw-skew-x, ) var(--tw-skew-y, )"]]], [".animate-drop-zone", null, 4, [["animation", "var(--animate-drop-zone)"]]], [".animate-host-pulse", null, 4, [["animation", "var(--animate-host-pulse)"]]], [".animate-pulse", null, 4, [["animation", "var(--animate-pulse)"]]], [".animate-toast-in", null, 4, [["animation", "var(--animate-toast-in)"]]], [".cursor-col-resize", null, 4, [["cursor", "col-resize"]]], [".cursor-crosshair", null, 4, [["cursor", "crosshair"]]], [".cursor-default", null, 4, [["cursor", "default"]]], [".cursor-grab", null, 4, [["cursor", "grab"]]], [".cursor-grabbing", null, 4, [["cursor", "grabbing"]]], [".cursor-pointer", null, 4, [["cursor", "pointer"]]], [".cursor-row-resize", null, 4, [["cursor", "row-resize"]]], [".touch-none", null, 4, [["touch-action", "none"]]], [".resize", null, 4, [["resize", "both"]]], [".resize-none", null, 4, [["resize", "none"]]], [".resize-y", null, 4, [["resize", "vertical"]]], [".\\[scrollbar-width\\:none\\]", null, 4, [["scrollbar-width", "none"]]], [".list-decimal", null, 4, [["list-style-type", "decimal"]]], [".list-disc", null, 4, [["list-style-type", "disc"]]], [".list-none", null, 4, [["list-style-type", "none"]]], [".appearance-none", null, 4, [["appearance", "none"]]], [".grid-cols-8", null, 4, [["grid-template-columns", "repeat(8, minmax(0, 1fr))"]]], [".grid-cols-\\[1fr_auto_1fr\\]", null, 4, [["grid-template-columns", "1fr auto 1fr"]]], [".grid-cols-\\[2\\.5rem_2\\.5rem_0\\.9rem_minmax\\(0\\,1fr\\)\\]", null, 4, [["grid-template-columns", "2.5rem 2.5rem .9rem minmax(0, 1fr)"]]], [".grid-cols-\\[auto_minmax\\(0\\,1fr\\)\\]", null, 4, [["grid-template-columns", "auto minmax(0, 1fr)"]]], [".grid-cols-\\[repeat\\(2\\,minmax\\(0\\,1fr\\)\\)\\]", null, 4, [["grid-template-columns", "repeat(2, minmax(0, 1fr))"]]], [".flex-col", null, 4, [["flex-direction", "column"]]], [".flex-row", null, 4, [["flex-direction", "row"]]], [".flex-wrap", null, 4, [["flex-wrap", "wrap"]]], [".place-items-center", null, 4, [["place-items", "center"]]], [".content-center", null, 4, [["align-content", "center"]]], [".items-baseline", null, 4, [["align-items", "baseline"]]], [".items-center", null, 4, [["align-items", "center"]]], [".items-end", null, 4, [["align-items", "flex-end"]]], [".items-start", null, 4, [["align-items", "flex-start"]]], [".items-stretch", null, 4, [["align-items", "stretch"]]], [".justify-between", null, 4, [["justify-content", "space-between"]]], [".justify-center", null, 4, [["justify-content", "center"]]], [".justify-end", null, 4, [["justify-content", "flex-end"]]], [".justify-start", null, 4, [["justify-content", "flex-start"]]], [".justify-items-center", null, 4, [["justify-items", "center"]]], [".justify-items-start", null, 4, [["justify-items", "start"]]], [".gap-0", null, 4, [["gap", "0"]]], [".gap-0\\.5", null, 4, [["gap", "calc(var(--spacing) * .5)"]]], [".gap-1", null, 4, [["gap", "var(--spacing)"]]], [".gap-1\\.5", null, 4, [["gap", "calc(var(--spacing) * 1.5)"]]], [".gap-2", null, 4, [["gap", "calc(var(--spacing) * 2)"]]], [".gap-3", null, 4, [["gap", "calc(var(--spacing) * 3)"]]], [".gap-4", null, 4, [["gap", "calc(var(--spacing) * 4)"]]], [".gap-6", null, 4, [["gap", "calc(var(--spacing) * 6)"]]], [".gap-\\[0\\.1rem\\]", null, 4, [["gap", ".1rem"]]], [".gap-\\[0\\.2rem\\]", null, 4, [["gap", ".2rem"]]], [".gap-\\[0\\.3rem\\]", null, 4, [["gap", ".3rem"]]], [".gap-\\[0\\.4rem\\]", null, 4, [["gap", ".4rem"]]], [".gap-\\[0\\.05rem\\]", null, 4, [["gap", ".05rem"]]], [".gap-\\[0\\.6rem\\]", null, 4, [["gap", ".6rem"]]], [".gap-\\[0\\.8rem\\]", null, 4, [["gap", ".8rem"]]], [".gap-\\[0\\.15rem\\]", null, 4, [["gap", ".15rem"]]], [".gap-\\[0\\.16rem\\]", null, 4, [["gap", ".16rem"]]], [".gap-\\[0\\.32rem\\]", null, 4, [["gap", ".32rem"]]], [".gap-\\[0\\.35rem\\]", null, 4, [["gap", ".35rem"]]], [".gap-\\[0\\.45rem\\]", null, 4, [["gap", ".45rem"]]], [".gap-\\[0\\.55rem\\]", null, 4, [["gap", ".55rem"]]], [".gap-\\[0\\.65rem\\]", null, 4, [["gap", ".65rem"]]], [".gap-\\[0\\.85rem\\]", null, 4, [["gap", ".85rem"]]], [".gap-\\[2px\\]", null, 4, [["gap", "2px"]]], [".gap-\\[3px\\]", null, 4, [["gap", "3px"]]], [".gap-\\[7px\\]", null, 4, [["gap", "7px"]]], [".gap-\\[13px\\]", null, 4, [["gap", "13px"]]], [":where(.space-y-0\\.5 > :not(:last-child))", null, 4, [["--tw-space-y-reverse", "0"], ["margin-block-start", "calc(calc(var(--spacing) * .5) * var(--tw-space-y-reverse))"], ["margin-block-end", "calc(calc(var(--spacing) * .5) * calc(1 - var(--tw-space-y-reverse)))"]]], [".gap-x-2", null, 4, [["column-gap", "calc(var(--spacing) * 2)"]]], [".gap-x-3", null, 4, [["column-gap", "calc(var(--spacing) * 3)"]]], [".gap-x-4", null, 4, [["column-gap", "calc(var(--spacing) * 4)"]]], [".gap-x-\\[0\\.4rem\\]", null, 4, [["column-gap", ".4rem"]]], [".gap-x-\\[0\\.6rem\\]", null, 4, [["column-gap", ".6rem"]]], [".gap-y-1", null, 4, [["row-gap", "var(--spacing)"]]], [".gap-y-2", null, 4, [["row-gap", "calc(var(--spacing) * 2)"]]], [".gap-y-\\[0\\.3rem\\]", null, 4, [["row-gap", ".3rem"]]], [".self-center", null, 4, [["align-self", "center"]]], [".self-end", null, 4, [["align-self", "flex-end"]]], [".self-start", null, 4, [["align-self", "flex-start"]]], [".self-stretch", null, 4, [["align-self", "stretch"]]], [".justify-self-start", null, 4, [["justify-self", "flex-start"]]], [".truncate", null, 4, [["text-overflow", "ellipsis"], ["white-space", "nowrap"], ["overflow", "hidden"]]], [".overflow-auto", null, 4, [["overflow", "auto"]]], [".overflow-hidden", null, 4, [["overflow", "hidden"]]], [".overflow-visible", null, 4, [["overflow", "visible"]]], [".overflow-x-auto", null, 4, [["overflow-x", "auto"]]], [".overflow-x-hidden", null, 4, [["overflow-x", "hidden"]]], [".overflow-y-auto", null, 4, [["overflow-y", "auto"]]], [".overflow-y-hidden", null, 4, [["overflow-y", "hidden"]]], [".overscroll-contain", null, 4, [["overscroll-behavior", "contain"]]], [".overscroll-x-contain", null, 4, [["overscroll-behavior-x", "contain"]]], [".rounded, .rounded-\\[0\\.25rem\\]", null, 4, [["border-radius", ".25rem"]]], [".rounded-\\[1\\.5rem\\]", null, 4, [["border-radius", "1.5rem"]]], [".rounded-\\[2px\\]", null, 4, [["border-radius", "2px"]]], [".rounded-\\[3px\\]", null, 4, [["border-radius", "3px"]]], [".rounded-\\[6px\\]", null, 4, [["border-radius", "6px"]]], [".rounded-\\[12px\\]", null, 4, [["border-radius", "12px"]]], [".rounded-\\[50\\%\\]", null, 4, [["border-radius", "50%"]]], [".rounded-\\[999px\\]", null, 4, [["border-radius", "999px"]]], [".rounded-\\[calc\\(var\\(--radius\\)\\*2\\)\\]", null, 4, [["border-radius", "calc(var(--radius) * 2)"]]], [".rounded-\\[var\\(--card-radius\\,8px\\)\\]", null, 4, [["border-radius", "var(--card-radius, 8px)"]]], [".rounded-\\[var\\(--card-radius\\,12px\\)\\]", null, 4, [["border-radius", "var(--card-radius, 12px)"]]], [".rounded-full", null, 4, [["border-radius", "3.40282e38px"]]], [".rounded-none", null, 4, [["border-radius", "0"]]], [".rounded-soft", null, 4, [["border-radius", "var(--radius-pane)"]]], [".rounded-ui", null, 4, [["border-radius", "var(--radius)"]]], [".rounded-t-\\[12px\\]", null, 4, [["border-top-left-radius", "12px"], ["border-top-right-radius", "12px"]]], [".rounded-t-none", null, 4, [["border-top-left-radius", "0"], ["border-top-right-radius", "0"]]], [".rounded-br-\\[3px\\]", null, 4, [["border-bottom-right-radius", "3px"]]], [".rounded-bl-\\[3px\\]", null, 4, [["border-bottom-left-radius", "3px"]]], [".rounded-bl-\\[6px\\]", null, 4, [["border-bottom-left-radius", "6px"]]], [".border", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "1px"]]], [".border-0", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "0"]]], [".border-\\[1\\.5px\\]", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "1.5px"]]], [".border-t", null, 4, [["border-top-style", "var(--tw-border-style)"], ["border-top-width", "1px"]]], [".border-r", null, 4, [["border-right-style", "var(--tw-border-style)"], ["border-right-width", "1px"]]], [".border-b", null, 4, [["border-bottom-style", "var(--tw-border-style)"], ["border-bottom-width", "1px"]]], [".border-l", null, 4, [["border-left-style", "var(--tw-border-style)"], ["border-left-width", "1px"]]], [".border-l-\\[3px\\]", null, 4, [["border-left-style", "var(--tw-border-style)"], ["border-left-width", "3px"]]], [".border-solid", null, 4, [["--tw-border-style", "solid"], ["border-style", "solid"]]], [".border-accent", null, 4, [["border-color", "var(--accent)"]]], [".border-overlay-0", null, 4, [["border-color", "var(--overlay-0)"]]], [".border-overlay-1", null, 4, [["border-color", "var(--overlay-1)"]]], [".border-red", null, 4, [["border-color", "var(--red)"]]], [".border-subtext-0", null, 4, [["border-color", "var(--subtext-0)"]]], [".border-surface-0", null, 4, [["border-color", "var(--surface-0)"]]], [".border-surface-1", null, 4, [["border-color", "var(--surface-1)"]]], [".border-teal", null, 4, [["border-color", "var(--teal)"]]], [".border-yellow", null, 4, [["border-color", "var(--yellow)"]]], [".border-l-accent", null, 4, [["border-left-color", "var(--accent)"]]], [".border-l-green", null, 4, [["border-left-color", "var(--green)"]]], [".border-l-red", null, 4, [["border-left-color", "var(--red)"]]], [".border-l-yellow", null, 4, [["border-left-color", "var(--yellow)"]]], [".bg-\\[\\#161616\\]", null, 4, [["background-color", "#161616"]]], [".bg-\\[\\#fff\\]", null, 4, [["background-color", "#fff"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_8\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_8\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 8%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 12%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 15%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_22\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_22\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 22%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--blue\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--blue)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--blue\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--blue) 15%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--green\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--green)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--green\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--green) 9%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_7\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--red)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_7\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--red) 7%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--red)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--red) 9%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_42\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_42\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--surface-1) 42%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_70\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_70\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--surface-1) 70%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--text)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--text) 10%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_8\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--yellow)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_8\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--yellow) 8%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--yellow)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--yellow) 15%,transparent)"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["background-color", "#00000080"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.7\\)\\]", null, 4, [["background-color", "#000000b3"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.55\\)\\]", null, 4, [["background-color", "#0000008c"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.62\\)\\]", null, 4, [["background-color", "#0000009e"]]], [".bg-\\[var\\(--accent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[var\\(--backdrop\\)\\]", null, 4, [["background-color", "var(--backdrop)"]]], [".bg-\\[var\\(--bg\\)\\]", null, 4, [["background-color", "var(--bg)"]]], [".bg-\\[var\\(--card-bg\\)\\]", null, 4, [["background-color", "var(--card-bg)"]]], [".bg-\\[var\\(--picker-bg\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--picker-bg, var(--panel-bg))"]]], [".bg-\\[var\\(--surface-1\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[var\\(--workspace-tools-bg\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--workspace-tools-bg, var(--panel-bg))"]]], [".bg-accent, .bg-accent\\/10", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/10", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 10%, transparent)"]]], [".bg-accent\\/15", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 15%, transparent)"]]], [".bg-accent\\/35", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/35", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 35%, transparent)"]]], [".bg-fg", null, 4, [["background-color", "var(--text)"]]], [".bg-green, .bg-green\\/15", null, 4, [["background-color", "var(--green)"]]], [".bg-green\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--green) 15%, transparent)"]]], [".bg-overlay-0", null, 4, [["background-color", "var(--overlay-0)"]]], [".bg-overlay-1", null, 4, [["background-color", "var(--overlay-1)"]]], [".bg-panel-bg", null, 4, [["background-color", "var(--panel-bg)"]]], [".bg-red, .bg-red\\/15", null, 4, [["background-color", "var(--red)"]]], [".bg-red\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--red) 15%, transparent)"]]], [".bg-subtext-0", null, 4, [["background-color", "var(--subtext-0)"]]], [".bg-surface-0", null, 4, [["background-color", "var(--surface-0)"]]], [".bg-surface-1, .bg-surface-1\\/30", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/30", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 30%, transparent)"]]], [".bg-surface-1\\/60", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/60", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 60%, transparent)"]]], [".bg-surface-1\\/70", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/70", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 70%, transparent)"]]], [".bg-transparent", null, 4, [["background-color", "#0000"]]], [".bg-yellow", null, 4, [["background-color", "var(--yellow)"]]], [".object-contain", null, 4, [["object-fit", "contain"]]], [".object-cover", null, 4, [["object-fit", "cover"]]], [".p-0", null, 4, [["padding", "0"]]], [".p-0\\.5", null, 4, [["padding", "calc(var(--spacing) * .5)"]]], [".p-1", null, 4, [["padding", "var(--spacing)"]]], [".p-2", null, 4, [["padding", "calc(var(--spacing) * 2)"]]], [".p-3", null, 4, [["padding", "calc(var(--spacing) * 3)"]]], [".p-4", null, 4, [["padding", "calc(var(--spacing) * 4)"]]], [".p-5", null, 4, [["padding", "calc(var(--spacing) * 5)"]]], [".p-6", null, 4, [["padding", "calc(var(--spacing) * 6)"]]], [".p-\\[0\\.2rem\\]", null, 4, [["padding", ".2rem"]]], [".p-\\[0\\.4rem\\]", null, 4, [["padding", ".4rem"]]], [".p-\\[0\\.5rem\\]", null, 4, [["padding", ".5rem"]]], [".p-\\[0\\.9rem\\]", null, 4, [["padding", ".9rem"]]], [".p-\\[0\\.35rem\\]", null, 4, [["padding", ".35rem"]]], [".p-\\[0\\.45rem\\]", null, 4, [["padding", ".45rem"]]], [".p-\\[0\\.55rem\\]", null, 4, [["padding", ".55rem"]]], [".p-\\[0\\.65rem\\]", null, 4, [["padding", ".65rem"]]], [".px-0", null, 4, [["padding-inline", "0"]]], [".px-1", null, 4, [["padding-inline", "var(--spacing)"]]], [".px-1\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 1.5)"]]], [".px-2", null, 4, [["padding-inline", "calc(var(--spacing) * 2)"]]], [".px-2\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 2.5)"]]], [".px-3", null, 4, [["padding-inline", "calc(var(--spacing) * 3)"]]], [".px-3\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 3.5)"]]], [".px-4", null, 4, [["padding-inline", "calc(var(--spacing) * 4)"]]], [".px-8", null, 4, [["padding-inline", "calc(var(--spacing) * 8)"]]], [".px-\\[0\\.2rem\\]", null, 4, [["padding-inline", ".2rem"]]], [".px-\\[0\\.3rem\\]", null, 4, [["padding-inline", ".3rem"]]], [".px-\\[0\\.4rem\\]", null, 4, [["padding-inline", ".4rem"]]], [".px-\\[0\\.5rem\\]", null, 4, [["padding-inline", ".5rem"]]], [".px-\\[0\\.6rem\\]", null, 4, [["padding-inline", ".6rem"]]], [".px-\\[0\\.7rem\\]", null, 4, [["padding-inline", ".7rem"]]], [".px-\\[0\\.8rem\\]", null, 4, [["padding-inline", ".8rem"]]], [".px-\\[0\\.9rem\\]", null, 4, [["padding-inline", ".9rem"]]], [".px-\\[0\\.26rem\\]", null, 4, [["padding-inline", ".26rem"]]], [".px-\\[0\\.28rem\\]", null, 4, [["padding-inline", ".28rem"]]], [".px-\\[0\\.35rem\\]", null, 4, [["padding-inline", ".35rem"]]], [".px-\\[0\\.42rem\\]", null, 4, [["padding-inline", ".42rem"]]], [".px-\\[0\\.45rem\\]", null, 4, [["padding-inline", ".45rem"]]], [".px-\\[0\\.48rem\\]", null, 4, [["padding-inline", ".48rem"]]], [".px-\\[0\\.55rem\\]", null, 4, [["padding-inline", ".55rem"]]], [".px-\\[0\\.65rem\\]", null, 4, [["padding-inline", ".65rem"]]], [".px-\\[0\\.75rem\\]", null, 4, [["padding-inline", ".75rem"]]], [".px-\\[0\\.85rem\\]", null, 4, [["padding-inline", ".85rem"]]], [".px-\\[1\\.4rem\\]", null, 4, [["padding-inline", "1.4rem"]]], [".px-\\[3px\\]", null, 4, [["padding-inline", "3px"]]], [".px-\\[10px\\]", null, 4, [["padding-inline", "10px"]]], [".px-\\[11px\\]", null, 4, [["padding-inline", "11px"]]], [".py-0", null, 4, [["padding-block", "0"]]], [".py-0\\.5", null, 4, [["padding-block", "calc(var(--spacing) * .5)"]]], [".py-1", null, 4, [["padding-block", "var(--spacing)"]]], [".py-1\\.5", null, 4, [["padding-block", "calc(var(--spacing) * 1.5)"]]], [".py-2", null, 4, [["padding-block", "calc(var(--spacing) * 2)"]]], [".py-3", null, 4, [["padding-block", "calc(var(--spacing) * 3)"]]], [".py-4", null, 4, [["padding-block", "calc(var(--spacing) * 4)"]]], [".py-8", null, 4, [["padding-block", "calc(var(--spacing) * 8)"]]], [".py-\\[0\\.1rem\\]", null, 4, [["padding-block", ".1rem"]]], [".py-\\[0\\.2rem\\]", null, 4, [["padding-block", ".2rem"]]], [".py-\\[0\\.3rem\\]", null, 4, [["padding-block", ".3rem"]]], [".py-\\[0\\.4em\\]", null, 4, [["padding-block", ".4em"]]], [".py-\\[0\\.4rem\\]", null, 4, [["padding-block", ".4rem"]]], [".py-\\[0\\.05rem\\]", null, 4, [["padding-block", ".05rem"]]], [".py-\\[0\\.6rem\\]", null, 4, [["padding-block", ".6rem"]]], [".py-\\[0\\.8rem\\]", null, 4, [["padding-block", ".8rem"]]], [".py-\\[0\\.12rem\\]", null, 4, [["padding-block", ".12rem"]]], [".py-\\[0\\.14rem\\]", null, 4, [["padding-block", ".14rem"]]], [".py-\\[0\\.15rem\\]", null, 4, [["padding-block", ".15rem"]]], [".py-\\[0\\.18rem\\]", null, 4, [["padding-block", ".18rem"]]], [".py-\\[0\\.28rem\\]", null, 4, [["padding-block", ".28rem"]]], [".py-\\[0\\.32rem\\]", null, 4, [["padding-block", ".32rem"]]], [".py-\\[0\\.35em\\]", null, 4, [["padding-block", ".35em"]]], [".py-\\[0\\.35rem\\]", null, 4, [["padding-block", ".35rem"]]], [".py-\\[0\\.42rem\\]", null, 4, [["padding-block", ".42rem"]]], [".py-\\[0\\.45rem\\]", null, 4, [["padding-block", ".45rem"]]], [".py-\\[0\\.55rem\\]", null, 4, [["padding-block", ".55rem"]]], [".py-\\[0\\.65rem\\]", null, 4, [["padding-block", ".65rem"]]], [".py-\\[2px\\]", null, 4, [["padding-block", "2px"]]], [".py-\\[3px\\]", null, 4, [["padding-block", "3px"]]], [".py-\\[6px\\]", null, 4, [["padding-block", "6px"]]], [".py-px", null, 4, [["padding-block", "1px"]]], [".pt-1", null, 4, [["padding-top", "var(--spacing)"]]], [".pt-2", null, 4, [["padding-top", "calc(var(--spacing) * 2)"]]], [".pt-2\\.5", null, 4, [["padding-top", "calc(var(--spacing) * 2.5)"]]], [".pt-3", null, 4, [["padding-top", "calc(var(--spacing) * 3)"]]], [".pt-4", null, 4, [["padding-top", "calc(var(--spacing) * 4)"]]], [".pt-5", null, 4, [["padding-top", "calc(var(--spacing) * 5)"]]], [".pt-\\[0\\.2rem\\]", null, 4, [["padding-top", ".2rem"]]], [".pt-\\[0\\.4rem\\]", null, 4, [["padding-top", ".4rem"]]], [".pt-\\[0\\.6rem\\]", null, 4, [["padding-top", ".6rem"]]], [".pt-\\[0\\.85rem\\]", null, 4, [["padding-top", ".85rem"]]], [".pt-\\[2px\\]", null, 4, [["padding-top", "2px"]]], [".pt-\\[12vh\\]", null, 4, [["padding-top", "12vh"]]], [".pt-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-top\\)\\)\\]", null, 4, [["padding-top", "max(.5rem, env(safe-area-inset-top))"]]], [".pr-0\\.5", null, 4, [["padding-right", "calc(var(--spacing) * .5)"]]], [".pr-1", null, 4, [["padding-right", "var(--spacing)"]]], [".pr-1\\.5", null, 4, [["padding-right", "calc(var(--spacing) * 1.5)"]]], [".pr-2", null, 4, [["padding-right", "calc(var(--spacing) * 2)"]]], [".pr-3", null, 4, [["padding-right", "calc(var(--spacing) * 3)"]]], [".pr-12", null, 4, [["padding-right", "calc(var(--spacing) * 12)"]]], [".pr-\\[0\\.6rem\\]", null, 4, [["padding-right", ".6rem"]]], [".pr-\\[0\\.7rem\\]", null, 4, [["padding-right", ".7rem"]]], [".pr-\\[0\\.35rem\\]", null, 4, [["padding-right", ".35rem"]]], [".pr-\\[0\\.45rem\\]", null, 4, [["padding-right", ".45rem"]]], [".pr-\\[0\\.55rem\\]", null, 4, [["padding-right", ".55rem"]]], [".pr-\\[3px\\]", null, 4, [["padding-right", "3px"]]], [".pr-\\[env\\(safe-area-inset-right\\)\\]", null, 4, [["padding-right", "env(safe-area-inset-right)"]]], [".pr-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-right\\)\\)\\]", null, 4, [["padding-right", "max(.5rem, env(safe-area-inset-right))"]]], [".pb-1", null, 4, [["padding-bottom", "var(--spacing)"]]], [".pb-1\\.5", null, 4, [["padding-bottom", "calc(var(--spacing) * 1.5)"]]], [".pb-2", null, 4, [["padding-bottom", "calc(var(--spacing) * 2)"]]], [".pb-3", null, 4, [["padding-bottom", "calc(var(--spacing) * 3)"]]], [".pb-4", null, 4, [["padding-bottom", "calc(var(--spacing) * 4)"]]], [".pb-8", null, 4, [["padding-bottom", "calc(var(--spacing) * 8)"]]], [".pb-\\[0\\.3rem\\]", null, 4, [["padding-bottom", ".3rem"]]], [".pb-\\[0\\.4rem\\]", null, 4, [["padding-bottom", ".4rem"]]], [".pb-\\[0\\.25rem\\]", null, 4, [["padding-bottom", ".25rem"]]], [".pb-\\[0\\.55rem\\]", null, 4, [["padding-bottom", ".55rem"]]], [".pb-\\[1\\.4rem\\]", null, 4, [["padding-bottom", "1.4rem"]]], [".pb-\\[calc\\(1\\.5rem\\+env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "calc(1.5rem + env(safe-area-inset-bottom))"]]], [".pb-\\[calc\\(1rem\\+env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "calc(1rem + env(safe-area-inset-bottom))"]]], [".pb-\\[env\\(safe-area-inset-bottom\\)\\]", null, 4, [["padding-bottom", "env(safe-area-inset-bottom)"]]], [".pb-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "max(.5rem, env(safe-area-inset-bottom))"]]], [".pl-1", null, 4, [["padding-left", "var(--spacing)"]]], [".pl-2", null, 4, [["padding-left", "calc(var(--spacing) * 2)"]]], [".pl-3", null, 4, [["padding-left", "calc(var(--spacing) * 3)"]]], [".pl-4", null, 4, [["padding-left", "calc(var(--spacing) * 4)"]]], [".pl-5", null, 4, [["padding-left", "calc(var(--spacing) * 5)"]]], [".pl-6", null, 4, [["padding-left", "calc(var(--spacing) * 6)"]]], [".pl-\\[0\\.45rem\\]", null, 4, [["padding-left", ".45rem"]]], [".pl-\\[0\\.75rem\\]", null, 4, [["padding-left", ".75rem"]]], [".pl-\\[0\\.85rem\\]", null, 4, [["padding-left", ".85rem"]]], [".pl-\\[1\\.2rem\\]", null, 4, [["padding-left", "1.2rem"]]], [".pl-\\[1\\.55rem\\]", null, 4, [["padding-left", "1.55rem"]]], [".pl-\\[1\\.075rem\\]", null, 4, [["padding-left", "1.075rem"]]], [".pl-\\[1\\.525rem\\]", null, 4, [["padding-left", "1.525rem"]]], [".pl-\\[1\\.875rem\\]", null, 4, [["padding-left", "1.875rem"]]], [".pl-\\[85px\\]", null, 4, [["padding-left", "85px"]]], [".pl-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["padding-left", "max(.5rem, env(safe-area-inset-left))"]]], [".pl-\\[max\\(0\\.25rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["padding-left", "max(.25rem, env(safe-area-inset-left))"]]], [".text-center", null, 4, [["text-align", "center"]]], [".text-left", null, 4, [["text-align", "left"]]], [".text-right", null, 4, [["text-align", "right"]]], [".\\[font-family\\:inherit\\]", null, 4, [["font-family", "inherit"]]], [".\\[font-family\\:ui-monospace\\,SFMono-Regular\\,Menlo\\,monospace\\]", null, 4, [["font-family", "ui-monospace, SFMono-Regular, Menlo, monospace"]]], [".\\[font-family\\:var\\(--font-mono\\)\\], .font-mono", null, 4, [["font-family", "var(--font-mono)"]]], [".text-sm", null, 4, [["font-size", "var(--text-sm)"], ["line-height", "var(--tw-leading, var(--text-sm--line-height))"]]], [".text-xs", null, 4, [["font-size", "var(--text-xs)"], ["line-height", "var(--tw-leading, var(--text-xs--line-height))"]]], [".\\[font-size\\:inherit\\]", null, 4, [["font-size", "inherit"]]], [".text-\\[0\\.6rem\\]", null, 4, [["font-size", ".6rem"]]], [".text-\\[0\\.7rem\\]", null, 4, [["font-size", ".7rem"]]], [".text-\\[0\\.8em\\]", null, 4, [["font-size", ".8em"]]], [".text-\\[0\\.8rem\\]", null, 4, [["font-size", ".8rem"]]], [".text-\\[0\\.9em\\]", null, 4, [["font-size", ".9em"]]], [".text-\\[0\\.9rem\\]", null, 4, [["font-size", ".9rem"]]], [".text-\\[0\\.54rem\\]", null, 4, [["font-size", ".54rem"]]], [".text-\\[0\\.58rem\\]", null, 4, [["font-size", ".58rem"]]], [".text-\\[0\\.62rem\\]", null, 4, [["font-size", ".62rem"]]], [".text-\\[0\\.63rem\\]", null, 4, [["font-size", ".63rem"]]], [".text-\\[0\\.64rem\\]", null, 4, [["font-size", ".64rem"]]], [".text-\\[0\\.65rem\\]", null, 4, [["font-size", ".65rem"]]], [".text-\\[0\\.66rem\\]", null, 4, [["font-size", ".66rem"]]], [".text-\\[0\\.66rem\\]\\!", null, 4, [["font-size", ".66rem", 1]]], [".text-\\[0\\.68rem\\]", null, 4, [["font-size", ".68rem"]]], [".text-\\[0\\.72rem\\]", null, 4, [["font-size", ".72rem"]]], [".text-\\[0\\.74rem\\]", null, 4, [["font-size", ".74rem"]]], [".text-\\[0\\.75rem\\]", null, 4, [["font-size", ".75rem"]]], [".text-\\[0\\.76rem\\]", null, 4, [["font-size", ".76rem"]]], [".text-\\[0\\.77rem\\]", null, 4, [["font-size", ".77rem"]]], [".text-\\[0\\.78rem\\]", null, 4, [["font-size", ".78rem"]]], [".text-\\[0\\.82rem\\]", null, 4, [["font-size", ".82rem"]]], [".text-\\[0\\.83rem\\]", null, 4, [["font-size", ".83rem"]]], [".text-\\[0\\.85rem\\]", null, 4, [["font-size", ".85rem"]]], [".text-\\[0\\.88rem\\]", null, 4, [["font-size", ".88rem"]]], [".text-\\[0\\.92em\\]", null, 4, [["font-size", ".92em"]]], [".text-\\[0\\.95rem\\]", null, 4, [["font-size", ".95rem"]]], [".text-\\[0\\.875rem\\]", null, 4, [["font-size", ".875rem"]]], [".text-\\[1\\.1rem\\]", null, 4, [["font-size", "1.1rem"]]], [".text-\\[1\\.4em\\]", null, 4, [["font-size", "1.4em"]]], [".text-\\[1\\.6rem\\]", null, 4, [["font-size", "1.6rem"]]], [".text-\\[1\\.15rem\\]", null, 4, [["font-size", "1.15rem"]]], [".text-\\[1rem\\]", null, 4, [["font-size", "1rem"]]], [".text-\\[2\\.4rem\\]", null, 4, [["font-size", "2.4rem"]]], [".text-\\[9px\\]", null, 4, [["font-size", "9px"]]], [".text-\\[10px\\]", null, 4, [["font-size", "10px"]]], [".text-\\[11px\\]", null, 4, [["font-size", "11px"]]], [".text-\\[12\\.5px\\]", null, 4, [["font-size", "12.5px"]]], [".text-\\[12px\\]", null, 4, [["font-size", "12px"]]], [".text-\\[13px\\]", null, 4, [["font-size", "13px"]]], [".text-\\[14px\\]", null, 4, [["font-size", "14px"]]], [".text-\\[calc\\(0\\.95rem\\*var\\(--chat-font-scale\\,1\\)\\)\\]", null, 4, [["font-size", "calc(.95rem * var(--chat-font-scale, 1))"]]], [".text-\\[length\\:calc\\(13px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["font-size", "calc(13px * var(--zoom, 1))"]]], [".leading-4", null, 4, [["--tw-leading", "calc(var(--spacing) * 4)"], ["line-height", "calc(var(--spacing) * 4)"]]], [".leading-\\[1\\.1\\]", null, 4, [["--tw-leading", "1.1"], ["line-height", "1.1"]]], [".leading-\\[1\\.2\\]", null, 4, [["--tw-leading", "1.2"], ["line-height", "1.2"]]], [".leading-\\[1\\.3\\]", null, 4, [["--tw-leading", "1.3"], ["line-height", "1.3"]]], [".leading-\\[1\\.4\\]", null, 4, [["--tw-leading", "1.4"], ["line-height", "1.4"]]], [".leading-\\[1\\.5\\]", null, 4, [["--tw-leading", "1.5"], ["line-height", "1.5"]]], [".leading-\\[1\\.6\\]", null, 4, [["--tw-leading", "1.6"], ["line-height", "1.6"]]], [".leading-\\[1\\.45\\]", null, 4, [["--tw-leading", "1.45"], ["line-height", "1.45"]]], [".leading-\\[18px\\]", null, 4, [["--tw-leading", "18px"], ["line-height", "18px"]]], [".leading-none", null, 4, [["--tw-leading", "1"], ["line-height", "1"]]], [".leading-relaxed", null, 4, [["--tw-leading", "var(--leading-relaxed)"], ["line-height", "var(--leading-relaxed)"]]], [".leading-tight", null, 4, [["--tw-leading", "var(--leading-tight)"], ["line-height", "var(--leading-tight)"]]], [".\\[line-height\\:inherit\\]", null, 4, [["line-height", "inherit"]]], [".font-bold", null, 4, [["--tw-font-weight", "var(--font-weight-bold)"], ["font-weight", "var(--font-weight-bold)"]]], [".font-medium", null, 4, [["--tw-font-weight", "var(--font-weight-medium)"], ["font-weight", "var(--font-weight-medium)"]]], [".font-normal", null, 4, [["--tw-font-weight", "var(--font-weight-normal)"], ["font-weight", "var(--font-weight-normal)"]]], [".font-semibold", null, 4, [["--tw-font-weight", "var(--font-weight-semibold)"], ["font-weight", "var(--font-weight-semibold)"]]], [".\\[font-weight\\:inherit\\]", null, 4, [["font-weight", "inherit"]]], [".tracking-\\[-0\\.02em\\]", null, 4, [["--tw-tracking", "-.02em"], ["letter-spacing", "-.02em"]]], [".tracking-\\[0\\.03em\\]", null, 4, [["--tw-tracking", ".03em"], ["letter-spacing", ".03em"]]], [".tracking-\\[0\\.04em\\]", null, 4, [["--tw-tracking", ".04em"], ["letter-spacing", ".04em"]]], [".tracking-\\[0\\.06em\\]", null, 4, [["--tw-tracking", ".06em"], ["letter-spacing", ".06em"]]], [".tracking-\\[0\\.08em\\]", null, 4, [["--tw-tracking", ".08em"], ["letter-spacing", ".08em"]]], [".tracking-\\[0\\.09em\\]", null, 4, [["--tw-tracking", ".09em"], ["letter-spacing", ".09em"]]], [".tracking-\\[0\\.22em\\]", null, 4, [["--tw-tracking", ".22em"], ["letter-spacing", ".22em"]]], [".tracking-wide", null, 4, [["--tw-tracking", "var(--tracking-wide)"], ["letter-spacing", "var(--tracking-wide)"]]], [".\\[overflow-wrap\\:anywhere\\]", null, 4, [["overflow-wrap", "anywhere"]]], [".break-words", null, 4, [["overflow-wrap", "break-word"]]], [".\\[word-break\\:break-word\\]", null, 4, [["word-break", "break-word"]]], [".text-ellipsis", null, 4, [["text-overflow", "ellipsis"]]], [".whitespace-normal", null, 4, [["white-space", "normal"]]], [".whitespace-nowrap", null, 4, [["white-space", "nowrap"]]], [".whitespace-pre", null, 4, [["white-space", "pre"]]], [".whitespace-pre-wrap", null, 4, [["white-space", "pre-wrap"]]], [".\\[tab-size\\:2\\]", null, 4, [["tab-size", "2"]]], [".text-\\[color\\:var\\(--git-muted\\)\\]", null, 4, [["color", "var(--git-muted)"]]], [".text-\\[var\\(--subtext-0\\)\\]", null, 4, [["color", "var(--subtext-0)"]]], [".text-\\[var\\(--text\\)\\]", null, 4, [["color", "var(--text)"]]], [".text-accent", null, 4, [["color", "var(--accent)"]]], [".text-blue", null, 4, [["color", "var(--blue)"]]], [".text-current", null, 4, [["color", "currentColor"]]], [".text-fg", null, 4, [["color", "var(--text)"]]], [".text-green", null, 4, [["color", "var(--green)"]]], [".text-inherit", null, 4, [["color", "inherit"]]], [".text-mauve", null, 4, [["color", "var(--mauve)"]]], [".text-overlay-0", null, 4, [["color", "var(--overlay-0)"]]], [".text-overlay-1", null, 4, [["color", "var(--overlay-1)"]]], [".text-panel-bg", null, 4, [["color", "var(--panel-bg)"]]], [".text-peach", null, 4, [["color", "var(--peach)"]]], [".text-red", null, 4, [["color", "var(--red)"]]], [".text-red\\!", null, 4, [["color", "var(--red)", 1]]], [".text-subtext-0", null, 4, [["color", "var(--subtext-0)"]]], [".text-yellow", null, 4, [["color", "var(--yellow)"]]], [".capitalize", null, 4, [["text-transform", "capitalize"]]], [".uppercase", null, 4, [["text-transform", "uppercase"]]], [".italic", null, 4, [["font-style", "italic"]]], [".not-italic", null, 4, [["font-style", "normal"]]], [".tabular-nums", null, 4, [["--tw-numeric-spacing", "tabular-nums"], ["font-variant-numeric", "var(--tw-ordinal, ) var(--tw-slashed-zero, ) var(--tw-numeric-figure, ) var(--tw-numeric-spacing, ) var(--tw-numeric-fraction, )"]]], [".\\[font-variant-numeric\\:tabular-nums\\]", null, 4, [["font-variant-numeric", "tabular-nums"]]], [".line-through", null, 4, [["text-decoration-line", "line-through"]]], [".no-underline", null, 4, [["text-decoration-line", "none"]]], [".underline", null, 4, [["text-decoration-line", "underline"]]], [".underline-offset-2", null, 4, [["text-underline-offset", "2px"]]], [".opacity-0", null, 4, [["opacity", "0"]]], [".opacity-40", null, 4, [["opacity", ".4"]]], [".opacity-60", null, 4, [["opacity", ".6"]]], [".opacity-70", null, 4, [["opacity", ".7"]]], [".opacity-75", null, 4, [["opacity", ".75"]]], [".opacity-80", null, 4, [["opacity", ".8"]]], [".opacity-100", null, 4, [["opacity", "1"]]], [".opacity-\\[0\\.72\\]", null, 4, [["opacity", ".72"]]], [".shadow", null, 4, [["--tw-shadow", "0 1px 3px 0 var(--tw-shadow-color, #0000001a), 0 1px 2px -1px var(--tw-shadow-color, #0000001a)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_1px_4px_rgba\\(0\\,0\\,0\\,0\\.4\\)\\]", null, 4, [["--tw-shadow", "0 1px 4px var(--tw-shadow-color, #0006)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_2px_8px_rgba\\(0\\,0\\,0\\,0\\.4\\)\\]", null, 4, [["--tw-shadow", "0 2px 8px var(--tw-shadow-color, #0006)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_2px_8px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 2px 8px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_6px_20px_rgba\\(0\\,0\\,0\\,0\\.3\\)\\]", null, 4, [["--tw-shadow", "0 6px 20px var(--tw-shadow-color, #0000004d)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_24px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 8px 24px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_24px_rgba\\(0\\,0\\,0\\,0\\.45\\)\\]", null, 4, [["--tw-shadow", "0 8px 24px var(--tw-shadow-color, #00000073)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_32px_rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["--tw-shadow", "0 8px 32px var(--tw-shadow-color, #00000080)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_32px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 8px 32px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_12px_32px_rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["--tw-shadow", "0 12px 32px var(--tw-shadow-color, #00000080)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_16px_48px_rgba\\(0\\,0\\,0\\,0\\.55\\)\\]", null, 4, [["--tw-shadow", "0 16px 48px var(--tw-shadow-color, #0000008c)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[inset_0_0_24px_var\\(--accent\\)\\]", null, 4, [["--tw-shadow", "inset 0 0 24px var(--tw-shadow-color, var(--accent))"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-lg", null, 4, [["--tw-shadow", "0 10px 15px -3px var(--tw-shadow-color, #0000001a), 0 4px 6px -4px var(--tw-shadow-color, #0000001a)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".ring", null, 4, [["--tw-ring-shadow", "var(--tw-ring-inset, ) 0 0 0 calc(1px + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".\\[box-shadow\\:0_1px_2px_rgba\\(0\\,0\\,0\\,0\\.3\\)\\]", null, 4, [["box-shadow", "0 1px 2px #0000004d"]]], [".\\[box-shadow\\:0_4px_14px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["box-shadow", "0 4px 14px #00000059"]]], [".\\[box-shadow\\:none\\]", null, 4, [["box-shadow", "none"]]], [".\\[outline\\:none\\]", null, 4, [["outline", "none"]]], [".outline, .outline-1", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".outline-2", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "2px"]]], [".outline-accent", null, 4, [["outline-color", "var(--accent)"]]], [".blur", null, 4, [["--tw-blur", "blur(8px)"], ["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".\\!filter", null, 4, [["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )", 1]]], [".\\[filter\\:drop-shadow\\(0_6px_10px_rgba\\(0\\,0\\,0\\,0\\.45\\)\\)\\]", null, 4, [["filter", "drop-shadow(0 6px 10px #00000073)"]]], [".filter", null, 4, [["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".backdrop-blur-xl", null, 4, [["--tw-backdrop-blur", "blur(var(--blur-xl))"], ["-webkit-backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"], ["backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"]]], [".backdrop-saturate-150", null, 4, [["--tw-backdrop-saturate", "saturate(150%)"], ["-webkit-backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"], ["backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"]]], [".transition", null, 4, [["transition-property", "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from, --tw-gradient-via, --tw-gradient-to, opacity, box-shadow, transform, translate, scale, rotate, filter, -webkit-backdrop-filter, backdrop-filter, display, content-visibility, overlay, pointer-events"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".transition-\\[left\\,top\\,width\\,height\\]", null, 4, [["transition-property", "left, top, width, height"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".transition-opacity", null, 4, [["transition-property", "opacity"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".duration-150", null, 4, [["--tw-duration", ".15s"], ["transition-duration", ".15s"]]], [".ease-out", null, 4, [["--tw-ease", "var(--ease-out)"], ["transition-timing-function", "var(--ease-out)"]]], [".outline-none", null, 4, [["--tw-outline-style", "none"], ["outline-style", "none"]]], [".outline-solid", null, 4, [["--tw-outline-style", "solid"], ["outline-style", "solid"]]], [".select-none", null, 4, [["-webkit-user-select", "none"], ["user-select", "none"]]], [".select-text", null, 4, [["-webkit-user-select", "text"], ["user-select", "text"]]], [".\\[--panel-bg\\:var\\(--surface-dim\\)\\]", null, 4, [["--panel-bg", "var(--surface-dim)"]]], [".\\[--picker-bg\\:var\\(--surface-0\\)\\]", null, 4, [["--picker-bg", "var(--surface-0)"]]], [".\\[--radius\\:var\\(--radius-pane\\)\\]", null, 4, [["--radius", "var(--radius-pane)"]]], [".\\[--workspace-tools-bg\\:transparent\\]", null, 4, [["--workspace-tools-bg", "transparent"]]], [".\\[-webkit-box-orient\\:vertical\\]", null, 4, [["-webkit-box-orient", "vertical"]]], [".\\[-webkit-line-clamp\\:3\\]", null, 4, [["-webkit-line-clamp", "3"]]], [".\\[-webkit-touch-callout\\:none\\]", null, 4, [["-webkit-touch-callout", "none"]]], [".\\[background\\:none\\]", null, 4, [["background", "none"]]], [".\\[border-bottom\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-bottom", "1px solid var(--git-border)"]]], [".\\[border-right\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-right", "1px solid var(--git-border)"]]], [".\\[border-top\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-top", "1px solid var(--git-border)"]]], [".\\[border\\:0\\]", null, 4, [["border", "0"]]], [".\\[border\\:none\\]", null, 4, [["border", "none"]]], [".\\[font\\:1\\.15rem\\/1_var\\(--font-mono\\)\\]", null, 4, [["font", "1.15rem/1 var(--font-mono)"]]], [".\\[font\\:1rem\\/1\\.2_var\\(--font-mono\\)\\]", null, 4, [["font", "1rem/1.2 var(--font-mono)"]]], [".\\[font\\:inherit\\]", null, 4, [["font", "inherit"]]], [".\\[transition\\:background_0\\.1s_ease\\]", null, 4, [["transition", "background .1s"]]], [".\\[transition\\:background_0\\.12s_ease\\]", null, 4, [["transition", "background .12s"]]], [".\\[transition\\:background_0\\.15s_ease\\]", null, 4, [["transition", "background .15s"]]], [".\\[transition\\:color_0\\.1s_ease\\,background_0\\.1s_ease\\]", null, 4, [["transition", "color .1s, background .1s"]]], [".\\[transition\\:color_0\\.12s_ease\\,background_0\\.12s_ease\\]", null, 4, [["transition", "color .12s, background .12s"]]], [".\\[transition\\:color_0\\.15s_ease\\]", null, 4, [["transition", "color .15s"]]], [".\\[transition\\:opacity_0\\.12s_ease\\]", null, 4, [["transition", "opacity .12s"]]], [".\\[transition\\:transform_0\\.15s_ease\\,background_0\\.15s_ease\\]", null, 4, [["transition", "transform .15s, background .15s"]]], [".not-has-\\[\\[data-setting-row\\]\\]\\:hidden:not(:has([data-setting-row]))", null, 4, [["display", "none"]]], [".group-focus-within\\:flex:is(:where(.group):focus-within *)", null, 4, [["display", "flex"]]], [".group-focus-within\\/act\\:opacity-100:is(:where(.group\\/act):focus-within *), .group-focus-within\\/ph\\:opacity-100:is(:where(.group\\/ph):focus-within *)", null, 4, [["opacity", "1"]]], [".group-focus-within\\/row\\:opacity-0:is(:where(.group\\/row):focus-within *)", null, 4, [["opacity", "0"]]], [".group-focus-within\\/row\\:opacity-100:is(:where(.group\\/row):focus-within *)", null, 4, [["opacity", "1"]]], [".group-hover\\:flex:is(:where(.group):hover *)", null, 4, [["display", "flex"]]], [".group-hover\\:opacity-100:is(:where(.group):hover *), .group-hover\\/act\\:opacity-100:is(:where(.group\\/act):hover *), .group-hover\\/frow\\:opacity-100:is(:where(.group\\/frow):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/line\\:opacity-90:is(:where(.group\\/line):hover *)", null, 4, [["opacity", ".9"]]], [".group-hover\\/oh\\:opacity-100:is(:where(.group\\/oh):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/ph\\:text-fg:is(:where(.group\\/ph):hover *)", null, 4, [["color", "var(--text)"]]], [".group-hover\\/ph\\:opacity-100:is(:where(.group\\/ph):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/row\\:text-fg:is(:where(.group\\/row):hover *)", null, 4, [["color", "var(--text)"]]], [".group-hover\\/row\\:opacity-0:is(:where(.group\\/row):hover *)", null, 4, [["opacity", "0"]]], [".group-hover\\/row\\:opacity-100:is(:where(.group\\/row):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/submenu\\:block:is(:where(.group\\/submenu):hover *)", null, 4, [["display", "block"]]], [".group-hover\\/tab\\:opacity-0:is(:where(.group\\/tab):hover *)", null, 4, [["opacity", "0"]]], [".group-hover\\/tab\\:opacity-100:is(:where(.group\\/tab):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/ws\\:text-fg:is(:where(.group\\/ws):hover *)", null, 4, [["color", "var(--text)"]]], [".group-focus\\/tree\\:ring-1:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-shadow", "var(--tw-ring-inset, ) 0 0 0 calc(1px + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".group-focus\\/tree\\:ring-overlay-1:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-color", "var(--overlay-1)"]]], [".group-focus\\/tree\\:ring-inset:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-inset", "inset"]]], ['.group-aria-checked\\:\\[transform\\:translateX\\(1\\.1rem\\)\\]:is(:where(.group)[aria-checked="true"] *)', null, 4, [["transform", "translateX(1.1rem)"]]], ['.group-aria-checked\\:border-accent:is(:where(.group)[aria-checked="true"] *)', null, 4, [["border-color", "var(--accent)"]]], ['.group-aria-checked\\:bg-accent:is(:where(.group)[aria-checked="true"] *)', null, 4, [["background-color", "var(--accent)"]]], ['.group-aria-checked\\:bg-panel-bg:is(:where(.group)[aria-checked="true"] *)', null, 4, [["background-color", "var(--panel-bg)"]]], ['.group-aria-checked\\:text-accent:is(:where(.group)[aria-checked="true"] *), .group-aria-\\[checked\\=false\\]\\:text-accent:is(:where(.group)[aria-checked="false"] *)', null, 4, [["color", "var(--accent)"]]], [".placeholder\\:text-subtext-0::placeholder", null, 4, [["color", "var(--subtext-0)"]]], [".before\\:absolute:before", null, 4, [["content", "var(--tw-content)"], ["position", "absolute"]]], [".before\\:top-\\[calc\\(0\\.15rem-1px\\)\\]:before", null, 4, [["content", "var(--tw-content)"], ["top", "calc(.15rem - 1px)"]]], [".before\\:left-\\[calc\\(0\\.15rem-1px\\)\\]:before", null, 4, [["content", "var(--tw-content)"], ["left", "calc(.15rem - 1px)"]]], [".before\\:h-\\[0\\.95rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["height", ".95rem"]]], [".before\\:w-\\[0\\.95rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["width", ".95rem"]]], [".before\\:rounded-full:before", null, 4, [["content", "var(--tw-content)"], ["border-radius", "3.40282e38px"]]], [".before\\:bg-fg:before", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--text)"]]], [".before\\:content-\\[\\'\\'\\]:before", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".before\\:\\[transition\\:transform_0\\.12s_ease\\]:before", null, 4, [["content", "var(--tw-content)"], ["transition", "transform .12s"]]], [".after\\:absolute:after", null, 4, [["content", "var(--tw-content)"], ["position", "absolute"]]], [".after\\:inset-0:after", null, 4, [["content", "var(--tw-content)"], ["inset", "0"]]], [".after\\:inset-x-0:after", null, 4, [["content", "var(--tw-content)"], ["inset-inline", "0"]]], [".after\\:-inset-y-2:after", null, 4, [["content", "var(--tw-content)"], ["inset-block", "calc(var(--spacing) * -2)"]]], [".after\\:m-auto:after", null, 4, [["content", "var(--tw-content)"], ["margin", "auto"]]], [".after\\:h-8:after", null, 4, [["content", "var(--tw-content)"], ["height", "calc(var(--spacing) * 8)"]]], [".after\\:h-12:after", null, 4, [["content", "var(--tw-content)"], ["height", "calc(var(--spacing) * 12)"]]], [".after\\:h-\\[3px\\]:after", null, 4, [["content", "var(--tw-content)"], ["height", "3px"]]], [".after\\:w-8:after", null, 4, [["content", "var(--tw-content)"], ["width", "calc(var(--spacing) * 8)"]]], [".after\\:w-\\[3px\\]:after", null, 4, [["content", "var(--tw-content)"], ["width", "3px"]]], [".after\\:rounded-full:after", null, 4, [["content", "var(--tw-content)"], ["border-radius", "3.40282e38px"]]], [".after\\:bg-transparent:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "#0000"]]], [".after\\:content-\\[\\'\\'\\]:after", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".last\\:border-b-0:last-child", null, 4, [["border-bottom-style", "var(--tw-border-style)"], ["border-bottom-width", "0"]]], [".checked\\:border-accent:checked", null, 4, [["border-color", "var(--accent)"]]], [".checked\\:bg-accent:checked", null, 4, [["background-color", "var(--accent)"]]], [".checked\\:before\\:translate-x-\\[1rem\\]:checked:before", null, 4, [["content", "var(--tw-content)"], ["--tw-translate-x", "1rem"], ["translate", "var(--tw-translate-x) var(--tw-translate-y)"]]], [".checked\\:before\\:bg-panel-bg:checked:before", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--panel-bg)"]]], [".focus-within\\:bg-surface-1:focus-within", null, 4, [["background-color", "var(--surface-1)"]]], [".focus-within\\:outline:focus-within, .focus-within\\:outline-1:focus-within", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus-within\\:outline-fg:focus-within", null, 4, [["outline-color", "var(--text)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 12%,transparent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 15%,transparent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]:hover", null, 4, [["background-color", "var(--text)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--text) 10%,var(--panel-bg))"]]], [".hover\\:bg-\\[var\\(--surface-0\\)\\]:hover", null, 4, [["background-color", "var(--surface-0)"]]], [".hover\\:bg-accent:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-overlay-0:hover", null, 4, [["background-color", "var(--overlay-0)"]]], [".hover\\:bg-panel-bg:hover", null, 4, [["background-color", "var(--panel-bg)"]]], [".hover\\:bg-surface-0:hover", null, 4, [["background-color", "var(--surface-0)"]]], [".hover\\:bg-surface-1:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".hover\\:bg-transparent:hover", null, 4, [["background-color", "#0000"]]], [".hover\\:text-accent:hover", null, 4, [["color", "var(--accent)"]]], [".hover\\:text-fg:hover", null, 4, [["color", "var(--text)"]]], [".hover\\:text-inherit:hover", null, 4, [["color", "inherit"]]], [".hover\\:text-overlay-0:hover", null, 4, [["color", "var(--overlay-0)"]]], [".hover\\:text-panel-bg:hover", null, 4, [["color", "var(--panel-bg)"]]], [".hover\\:text-red:hover", null, 4, [["color", "var(--red)"]]], [".hover\\:text-subtext-0:hover", null, 4, [["color", "var(--subtext-0)"]]], [".hover\\:text-yellow:hover", null, 4, [["color", "var(--yellow)"]]], [".hover\\:underline:hover", null, 4, [["text-decoration-line", "underline"]]], [".hover\\:opacity-60:hover", null, 4, [["opacity", ".6"]]], [".hover\\:opacity-100\\!:hover", null, 4, [["opacity", "1", 1]]], [".hover\\:opacity-\\[0\\.85\\]:hover", null, 4, [["opacity", ".85"]]], [".hover\\:brightness-110:hover", null, 4, [["--tw-brightness", "brightness(110%)"], ["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".hover\\:\\[filter\\:brightness\\(1\\.08\\)\\]:hover", null, 4, [["filter", "brightness(1.08)"]]], [".hover\\:after\\:bg-overlay-1:hover:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--overlay-1)"]]], [".focus\\:\\[outline\\:1px_solid_var\\(--accent\\)\\]:focus", null, 4, [["outline", "1px solid var(--accent)"]]], [".focus\\:outline-none:focus", null, 4, [["--tw-outline-style", "none"], ["outline-style", "none"]]], [".focus-visible\\:bg-accent:focus-visible", null, 4, [["background-color", "var(--accent)"]]], [".focus-visible\\:bg-surface-0:focus-visible", null, 4, [["background-color", "var(--surface-0)"]]], [".focus-visible\\:bg-surface-1:focus-visible", null, 4, [["background-color", "var(--surface-1)"]]], [".focus-visible\\:text-accent:focus-visible", null, 4, [["color", "var(--accent)"]]], [".focus-visible\\:text-fg:focus-visible", null, 4, [["color", "var(--text)"]]], [".focus-visible\\:text-panel-bg:focus-visible", null, 4, [["color", "var(--panel-bg)"]]], [".focus-visible\\:text-red:focus-visible", null, 4, [["color", "var(--red)"]]], [".focus-visible\\:text-yellow:focus-visible", null, 4, [["color", "var(--yellow)"]]], [".focus-visible\\:underline:focus-visible", null, 4, [["text-decoration-line", "underline"]]], [".focus-visible\\:opacity-100:focus-visible", null, 4, [["opacity", "1"]]], [".focus-visible\\:\\[outline\\:1px_solid_var\\(--accent\\)\\]:focus-visible", null, 4, [["outline", "1px solid var(--accent)"]]], [".focus-visible\\:\\[outline\\:1px_solid_var\\(--overlay-1\\)\\]:focus-visible", null, 4, [["outline", "1px solid var(--overlay-1)"]]], [".focus-visible\\:\\[outline\\:2px_solid_var\\(--accent\\)\\]:focus-visible", null, 4, [["outline", "2px solid var(--accent)"]]], [".focus-visible\\:outline:focus-visible, .focus-visible\\:outline-1:focus-visible", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus-visible\\:\\[outline-offset\\:-1px\\]:focus-visible", null, 4, [["outline-offset", "-1px"]]], [".focus-visible\\:\\[outline-offset\\:-2px\\]:focus-visible", null, 4, [["outline-offset", "-2px"]]], [".focus-visible\\:\\[outline-offset\\:2px\\]:focus-visible", null, 4, [["outline-offset", "2px"]]], [".focus-visible\\:outline-offset-1:focus-visible", null, 4, [["outline-offset", "1px"]]], [".focus-visible\\:outline-fg:focus-visible", null, 4, [["outline-color", "var(--text)"]]], [".focus-visible\\:after\\:bg-accent:focus-visible:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--accent)"]]], [".active\\:cursor-grabbing:active", null, 4, [["cursor", "grabbing"]]], [".active\\:bg-surface-1:active", null, 4, [["background-color", "var(--surface-1)"]]], [".active\\:text-fg:active", null, 4, [["color", "var(--text)"]]], [".active\\:after\\:bg-accent:active:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--accent)"]]], [".enabled\\:hover\\:bg-surface-1:enabled:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".enabled\\:hover\\:text-fg:enabled:hover", null, 4, [["color", "var(--text)"]]], [".disabled\\:cursor-default:disabled", null, 4, [["cursor", "default"]]], [".disabled\\:cursor-not-allowed:disabled", null, 4, [["cursor", "not-allowed"]]], [".disabled\\:cursor-not-allowed\\!:disabled", null, 4, [["cursor", "not-allowed", 1]]], [".disabled\\:cursor-wait:disabled", null, 4, [["cursor", "wait"]]], [".disabled\\:bg-transparent:disabled", null, 4, [["background-color", "#0000"]]], [".disabled\\:text-fg:disabled", null, 4, [["color", "var(--text)"]]], [".disabled\\:opacity-40:disabled", null, 4, [["opacity", ".4"]]], [".disabled\\:opacity-50:disabled", null, 4, [["opacity", ".5"]]], [".disabled\\:opacity-60:disabled", null, 4, [["opacity", ".6"]]], [".disabled\\:opacity-\\[0\\.45\\]:disabled", null, 4, [["opacity", ".45"]]], [".disabled\\:opacity-\\[0\\.55\\]:disabled", null, 4, [["opacity", ".55"]]], [":where(.app--mac-desktop) .in-\\[\\.app--mac-desktop\\]\\:pl-\\[84px\\]", null, 4, [["padding-left", "84px"]]], [".has-\\[\\:checked\\]\\:bg-surface-0:has(:checked)", null, 4, [["background-color", "var(--surface-0)"]]], [".has-\\[\\:checked\\]\\:text-fg:has(:checked)", null, 4, [["color", "var(--text)"]]], [".has-\\[\\:focus-visible\\]\\:bg-surface-0:has(:focus-visible)", null, 4, [["background-color", "var(--surface-0)"]]], ['.aria-disabled\\:cursor-not-allowed[aria-disabled="true"]', null, 4, [["cursor", "not-allowed"]]], ['.aria-disabled\\:opacity-40[aria-disabled="true"]', null, 4, [["opacity", ".4"]]], ['.aria-expanded\\:bg-surface-1[aria-expanded="true"]', null, 4, [["background-color", "var(--surface-1)"]]], ['.aria-expanded\\:opacity-100[aria-expanded="true"]', null, 4, [["opacity", "1"]]], [".motion-reduce\\:animate-none", ["(prefers-reduced-motion: reduce)"], 4, [["animation", "none"]]], [".max-\\[900px\\]\\:hidden", ["not all and (min-width: 900px)"], 4, [["display", "none"]]], [".max-\\[700px\\]\\:static", ["not all and (min-width: 700px)"], 4, [["position", "static"]]], [".max-\\[700px\\]\\:hidden", ["not all and (min-width: 700px)"], 4, [["display", "none"]]], [".max-\\[700px\\]\\:size-11", ["not all and (min-width: 700px)"], 4, [["width", "calc(var(--spacing) * 11)"], ["height", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:h-9", ["not all and (min-width: 700px)"], 4, [["height", "calc(var(--spacing) * 9)"]]], [".max-\\[700px\\]\\:h-12", ["not all and (min-width: 700px)"], 4, [["height", "calc(var(--spacing) * 12)"]]], [".max-\\[700px\\]\\:min-h-11", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:w-24", ["not all and (min-width: 700px)"], 4, [["width", "calc(var(--spacing) * 24)"]]], [".max-\\[700px\\]\\:min-w-11", ["not all and (min-width: 700px)"], 4, [["min-width", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:flex-1", ["not all and (min-width: 700px)"], 4, [["flex", "1"]]], [".max-\\[700px\\]\\:flex-\\[1_1_6rem\\]", ["not all and (min-width: 700px)"], 4, [["flex", "6rem"]]], [".max-\\[700px\\]\\:flex-\\[1_1_100\\%\\]", ["not all and (min-width: 700px)"], 4, [["flex", "100%"]]], [".max-\\[700px\\]\\:basis-56", ["not all and (min-width: 700px)"], 4, [["flex-basis", "calc(var(--spacing) * 56)"]]], [".max-\\[700px\\]\\:basis-full", ["not all and (min-width: 700px)"], 4, [["flex-basis", "100%"]]], [".max-\\[700px\\]\\:flex-wrap", ["not all and (min-width: 700px)"], 4, [["flex-wrap", "wrap"]]], [".max-\\[700px\\]\\:gap-y-2", ["not all and (min-width: 700px)"], 4, [["row-gap", "calc(var(--spacing) * 2)"]]], [".max-\\[700px\\]\\:bg-transparent", ["not all and (min-width: 700px)"], 4, [["background-color", "#0000"]]], [".min-\\[701px\\]\\:top-\\[10px\\]", ["(min-width: 701px)"], 4, [["top", "10px"]]], [".min-\\[701px\\]\\:left-auto", ["(min-width: 701px)"], 4, [["left", "auto"]]], [".min-\\[701px\\]\\:my-\\[3px\\]", ["(min-width: 701px)"], 4, [["margin-block", "3px"]]], [".min-\\[701px\\]\\:block", ["(min-width: 701px)"], 4, [["display", "block"]]], [".min-\\[701px\\]\\:hidden", ["(min-width: 701px)"], 4, [["display", "none"]]], [".min-\\[701px\\]\\:min-h-6", ["(min-width: 701px)"], 4, [["min-height", "calc(var(--spacing) * 6)"]]], [".min-\\[701px\\]\\:min-h-7", ["(min-width: 701px)"], 4, [["min-height", "calc(var(--spacing) * 7)"]]], [".min-\\[701px\\]\\:w-80", ["(min-width: 701px)"], 4, [["width", "calc(var(--spacing) * 80)"]]], [".min-\\[701px\\]\\:rounded-ui", ["(min-width: 701px)"], 4, [["border-radius", "var(--radius)"]]], [".min-\\[701px\\]\\:px-4", ["(min-width: 701px)"], 4, [["padding-inline", "calc(var(--spacing) * 4)"]]], [".min-\\[701px\\]\\:py-0", ["(min-width: 701px)"], 4, [["padding-block", "0"]]], [".min-\\[701px\\]\\:pr-\\[3px\\]", ["(min-width: 701px)"], 4, [["padding-right", "3px"]]], [".min-\\[701px\\]\\:pl-\\[11px\\]", ["(min-width: 701px)"], 4, [["padding-left", "11px"]]], [".min-\\[701px\\]\\:text-\\[12\\.5px\\]", ["(min-width: 701px)"], 4, [["font-size", "12.5px"]]], [".min-\\[701px\\]\\:text-\\[12px\\]", ["(min-width: 701px)"], 4, [["font-size", "12px"]]], [".min-\\[701px\\]\\:font-medium", ["(min-width: 701px)"], 4, [["--tw-font-weight", "var(--font-weight-medium)"], ["font-weight", "var(--font-weight-medium)"]]], [".min-\\[701px\\]\\:text-subtext-0", ["(min-width: 701px)"], 4, [["color", "var(--subtext-0)"]]], [".min-\\[900px\\]\\:inline", ["(min-width: 900px)"], 4, [["display", "inline"]]], [".\\@max-\\[600px\\]\\:h-\\[45\\%\\]", ["not (min-width: 600px)"], 4, [["height", "45%"]]], [".\\@max-\\[600px\\]\\:w-full", ["not (min-width: 600px)"], 4, [["width", "100%"]]], [".\\@max-\\[600px\\]\\:flex-col", ["not (min-width: 600px)"], 4, [["flex-direction", "column"]]], [".\\@max-\\[460px\\]\\:mx-1", ["not (min-width: 460px)"], 4, [["margin-inline", "var(--spacing)"]]], [".\\@max-\\[460px\\]\\:hidden", ["not (min-width: 460px)"], 4, [["display", "none"]]], [".\\@min-\\[461px\\]\\:flex", ["(min-width: 461px)"], 4, [["display", "flex"]]], [".pointer-coarse\\:opacity-100", ["(pointer: coarse)"], 4, [["opacity", "1"]]], [".max-\\[700px\\]\\:\\[\\&_button\\]\\:min-h-11 button", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".\\[\\&_pre\\]\\:m-\\[0\\.2rem_0_0\\.3rem_1\\.2rem\\] pre", null, 4, [["margin", ".2rem 0 .3rem 1.2rem"]]], [".\\[\\&_pre\\]\\:max-h-72 pre", null, 4, [["max-height", "calc(var(--spacing) * 72)"]]], [".\\[\\&_pre\\]\\:overflow-auto pre", null, 4, [["overflow", "auto"]]], [".\\[\\&_pre\\]\\:rounded-ui pre", null, 4, [["border-radius", "var(--radius)"]]], [".\\[\\&_pre\\]\\:bg-surface-0 pre", null, 4, [["background-color", "var(--surface-0)"]]], [".\\[\\&_pre\\]\\:p-2 pre", null, 4, [["padding", "calc(var(--spacing) * 2)"]]], [".\\[\\&_pre\\]\\:text-\\[0\\.78rem\\] pre", null, 4, [["font-size", ".78rem"]]], [".\\[\\&_pre\\]\\:\\[overflow-wrap\\:anywhere\\] pre", null, 4, [["overflow-wrap", "anywhere"]]], [".\\[\\&_pre\\]\\:whitespace-pre-wrap pre", null, 4, [["white-space", "pre-wrap"]]], [".\\[\\&_pre\\]\\:text-fg pre, .\\[\\&_strong\\]\\:text-fg strong", null, 4, [["color", "var(--text)"]]], [".\\[\\&_summary\\]\\:cursor-pointer summary", null, 4, [["cursor", "pointer"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:bg-surface-1:hover:not(:disabled)", null, 4, [["background-color", "var(--surface-1)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-accent:hover:not(:disabled)", null, 4, [["color", "var(--accent)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-fg:hover:not(:disabled)", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-red:hover:not(:disabled)", null, 4, [["color", "var(--red)"]]], [".\\[\\&\\:not\\(\\:has\\(\\[data-setting-row\\]\\)\\)\\>\\[data-none\\]\\]\\:block:not(:has([data-setting-row])) > [data-none]", null, 4, [["display", "block"]]], [".\\[\\&\\>\\*\\]\\:min-h-0 > *", null, 4, [["min-height", "0"]]], [".\\[\\&\\>\\*\\]\\:min-w-0 > *", null, 4, [["min-width", "0"]]], [".\\[\\&\\>\\*\\]\\:flex-1 > *", null, 4, [["flex", "1"]]], [".\\[\\&\\>\\*\\]\\:shrink-0 > *", null, 4, [["flex-shrink", "0"]]], [".\\[\\&\\>li\\]\\:text-\\[0\\.85rem\\] > li", null, 4, [["font-size", ".85rem"]]], [".\\[\\&\\>li\\]\\:leading-\\[1\\.5\\] > li", null, 4, [["--tw-leading", "1.5"], ["line-height", "1.5"]]], [".\\[\\&\\>li\\]\\:text-fg > li", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\>summary\\]\\:flex > summary", null, 4, [["display", "flex"]]], [".\\[\\&\\>summary\\]\\:cursor-pointer > summary", null, 4, [["cursor", "pointer"]]], [".\\[\\&\\>summary\\]\\:list-none > summary", null, 4, [["list-style-type", "none"]]], [".\\[\\&\\>summary\\]\\:items-center > summary", null, 4, [["align-items", "center"]]], [".\\[\\&\\>summary\\]\\:gap-\\[0\\.4rem\\] > summary", null, 4, [["gap", ".4rem"]]], [".\\[\\&\\>summary\\]\\:rounded-ui > summary", null, 4, [["border-radius", "var(--radius)"]]], [".\\[\\&\\>summary\\]\\:px-\\[0\\.4rem\\] > summary", null, 4, [["padding-inline", ".4rem"]]], [".\\[\\&\\>summary\\]\\:py-\\[0\\.25rem\\] > summary", null, 4, [["padding-block", ".25rem"]]], [".\\[\\&\\>summary\\]\\:select-none > summary", null, 4, [["-webkit-user-select", "none"], ["user-select", "none"]]], [".\\[\\&\\>summary\\]\\:before\\:inline-block > summary:before", null, 4, [["content", "var(--tw-content)"], ["display", "inline-block"]]], [".\\[\\&\\>summary\\]\\:before\\:size-\\[0\\.4rem\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["width", ".4rem"], ["height", ".4rem"]]], [".\\[\\&\\>summary\\]\\:before\\:shrink-0 > summary:before", null, 4, [["content", "var(--tw-content)"], ["flex-shrink", "0"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[transform\\:rotate\\(-45deg\\)\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transform", "rotate(-45deg)"]]], [".\\[\\&\\>summary\\]\\:before\\:content-\\[\\'\\'\\] > summary:before", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[border-bottom\\:1\\.3px_solid_currentColor\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["border-bottom", "1.3px solid"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[border-right\\:1\\.3px_solid_currentColor\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["border-right", "1.3px solid"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[transition\\:transform_0\\.15s_ease\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transition", "transform .15s"]]], [".\\[\\&\\>summary\\:hover\\]\\:bg-surface-1 > summary:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".\\[\\&\\>summary\\:hover\\]\\:text-fg > summary:hover", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\[open\\]\\>summary\\]\\:before\\:\\[transform\\:rotate\\(45deg\\)\\][open] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transform", "rotate(45deg)"]]], [".app--mobile .\\[\\.app--mobile_\\&\\]\\:min-h-11", null, 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".app--mobile .\\[\\.app--mobile_\\&\\]\\:min-h-\\[44px\\]", null, 4, [["min-height", "44px"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-h-11", ["(max-width: 460px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-h-\\[2\\.5rem\\]", ["(max-width: 460px)"], 4, [["min-height", "2.5rem"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-\\[1_1_100\\%\\]", ["(max-width: 460px)"], 4, [["flex", "100%"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:grid-cols-\\[1fr\\]", ["(max-width: 460px)"], 4, [["grid-template-columns", "1fr"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-col", ["(max-width: 460px)"], 4, [["flex-direction", "column"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:items-start", ["(max-width: 460px)"], 4, [["align-items", "flex-start"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:\\[border-right\\:none\\]", ["(max-width: 460px)"], 4, [["border-right", "none"]]], [".\\[\\@container\\(max-width\\:700px\\)\\]\\:ml-\\[5\\.2rem\\]", ["(max-width: 700px)"], 4, [["margin-left", "5.2rem"]]], [".\\[\\@container\\(max-width\\:700px\\)\\]\\:grid-cols-\\[2\\.1rem_2\\.1rem_0\\.8rem_minmax\\(0\\,1fr\\)\\]", ["(max-width: 700px)"], 4, [["grid-template-columns", "2.1rem 2.1rem .8rem minmax(0, 1fr)"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:static", ["(hover: none)"], 4, [["position", "static"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:bg-transparent", ["(hover: none)"], 4, [["background-color", "#0000"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:opacity-60", ["(hover: none)"], 4, [["opacity", ".6"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:opacity-100", ["(hover: none)"], 4, [["opacity", "1"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:h-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["height", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:min-h-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["min-height", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:w-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["width", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:min-w-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["min-width", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:px-\\[0\\.65rem\\]", ["(max-width: 700px)"], 4, [["padding-inline", ".65rem"]]], ["div:hover > .\\[div\\:hover\\>\\&\\]\\:opacity-100", null, 4, [["opacity", "1"]]], [":root", null, 1e3, [["color-scheme", "dark"], ["--scrollbar-size", "6px"], ["--accent", "#c8c8c8"], ["--panel-bg", "#161616"], ["--surface-0", "#262626"], ["--surface-1", "#333"], ["--surface-dim", "#1c1c1c"], ["--backdrop", "#050505"], ["--overlay-0", "#3a3a3a"], ["--overlay-1", "#9b9b9b"], ["--text", "#d8d8d8"], ["--subtext-0", "#9b9b9b"], ["--mauve", "#a993c9"], ["--green", "#7fb685"], ["--yellow", "#d3b46a"], ["--red", "#df8c8c"], ["--blue", "#7aa2d7"], ["--teal", "#7fb8b8"], ["--peach", "#d39a6a"], ["--bg", "var(--panel-bg)"], ["--surface", "var(--surface-0)"], ["--surface-alt", "var(--surface-1)"], ["--border", "var(--overlay-0)"], ["--muted", "var(--subtext-0)"], ["--danger", "var(--red)"], ["--radius", "8px"], ["--radius-pane", "8px"], ["accent-color", "var(--accent)"], ["--font-ui", '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'], ["--font-mono", `ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono",
    monospace`], ["font-family", "var(--font-ui)"]]], ["code, pre, kbd, samp", null, 1e3, [["font-family", "var(--font-mono)"]]], ["*", null, 1e3, [["box-sizing", "border-box"]]], ["html, body, #root", null, 1e3, [["height", "100%"], ["margin", "0"]]], ["html", null, 1e3, [["overscroll-behavior", "none"], ["--shell-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--shell-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--shell-bg", "color-mix(in srgb, var(--panel-bg) 86%, transparent)"]]], ["html", null, 1e3, [["--backdrop-bg", "var(--backdrop)"], ["--card-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--backdrop-bg", "var(--backdrop)"]]], ["html[data-glass]", null, 1e3, [["--backdrop-bg", "color-mix(in srgb, var(--backdrop) 86%, transparent)"]]], ["html[data-glass]", null, 1e3, [["--card-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--card-bg", "color-mix(in srgb, var(--panel-bg) 86%, transparent)"]]], ['body:has(.app--cards, .app--mobile), .app--cards .dock-area:has([data-testid="split-canvas"]:not([data-split="0"]))', null, 1e3, [["background", "var(--backdrop-bg)"]]], ["body", null, 1e3, [["background", "var(--shell-bg)"], ["color", "var(--text)"], ["overscroll-behavior", "none"], ["-webkit-tap-highlight-color", "transparent"], ["line-height", "1.3"]]], [".app", null, 1e3, [["flex-direction", "column"], ["height", "100dvh"], ["display", "flex"]]], [".app--mobile", null, 1e3, [["inset", "var(--visible-top, 0px) 0 auto 0"], ["height", "var(--visible-height, 100dvh)"], ["position", "fixed"]]], [".mobile-drawer-backdrop", null, 1e3, [["animation", ".15s ease-out mobile-fade"]]], [".mobile-drawer--left", null, 1e3, [["animation", ".2s cubic-bezier(.2, .8, .2, 1) mobile-slide-left"]]], [".mobile-drawer--right", null, 1e3, [["animation", ".2s cubic-bezier(.2, .8, .2, 1) mobile-slide-right"]]], [".mobile-sheet", null, 1e3, [["animation", ".22s cubic-bezier(.2, .8, .2, 1) mobile-rise"]]], [".mobile-drawer-backdrop, .mobile-drawer, .mobile-sheet", ["(prefers-reduced-motion: reduce)"], 1e3, [["animation", "none"]]], [".layout-drawer", null, 1e3, [["transform", "translateX(var(--float-hide, 0))"], ["transition", "transform .18s"]]], [".layout-drawer:hover, .layout-drawer:focus-within", null, 1e3, [["--float-hide", "0px"]]], [".dockview-theme-perch", null, 1e3, [["--dv-color-abyss-dark", "var(--panel-bg)"], ["--dv-color-abyss", "var(--surface-0)"], ["--dv-color-abyss-light", "var(--surface-1)"], ["--dv-color-abyss-lighter", "var(--overlay-0)"], ["--dv-color-abyss-accent", "var(--accent)"], ["--dv-color-abyss-primary-text", "var(--text)"], ["--dv-color-abyss-secondary-text", "var(--subtext-0)"], ["--dv-group-view-background-color", "var(--panel-bg)"], ["--dv-tabs-and-actions-container-background-color", "var(--surface-0)"], ["--dv-activegroup-visiblepanel-tab-background-color", "var(--panel-bg)"], ["--dv-activegroup-hiddenpanel-tab-background-color", "var(--surface-0)"], ["--dv-inactivegroup-visiblepanel-tab-background-color", "var(--panel-bg)"], ["--dv-inactivegroup-hiddenpanel-tab-background-color", "var(--surface-0)"], ["--dv-tab-divider-color", "var(--overlay-0)"], ["--dv-activegroup-visiblepanel-tab-color", "var(--text)"], ["--dv-activegroup-hiddenpanel-tab-color", "var(--subtext-0)"], ["--dv-inactivegroup-visiblepanel-tab-color", "var(--subtext-0)"], ["--dv-inactivegroup-hiddenpanel-tab-color", "var(--subtext-0)"], ["--dv-separator-border", "var(--overlay-0)"], ["--dv-paneview-header-border-color", "var(--overlay-0)"], ["--dv-tabs-and-actions-container-font-size", ".82rem"], ["--dv-tabs-and-actions-container-height", "2.1rem"]]], [".dockview-theme-perch .dv-tabs-and-actions-container", null, 1e3, [["z-index", "1"], ["position", "relative"]]], [".pane-tab", null, 1e3, [["align-items", "center"], ["width", "100%"], ["height", "100%"], ["display", "flex"]]], [".pane-tab__agent-badge", null, 1e3, [["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["flex-shrink", "0"], ["margin-right", ".4rem"], ["font-size", ".78em"]]], ['.pane-tab[data-testid="pane-tab-chat"] .dv-default-tab-action', null, 1e3, [["display", "none"]]], [".dockview-group-action", null, 1e3, [["border-radius", "var(--radius)"], ["width", "1.5rem"], ["height", "1.5rem"], ["color", "var(--subtext-0)"], ["cursor", "pointer"], ["background", "none"], ["border", "none"], ["justify-content", "center"], ["align-self", "center"], ["align-items", "center"], ["margin", "0 .15rem"], ["font-size", "1rem"], ["line-height", "1"], ["transition", "color .1s, background .1s"], ["display", "flex"]]], [".dockview-group-action:hover", null, 1e3, [["color", "var(--text)"], ["background", "var(--surface-1)"]]], [".dockview-theme-perch .dv-view-container > .dv-view:has(.dv-inactive-group)", ["(max-width: 700px)"], 1e3, [["display", "none"]]], [".dockview-theme-perch .dv-view-container > .dv-view:has(.dv-active-group)", ["(max-width: 700px)"], 1e3, [["width", "100%", 1], ["left", "0", 1]]], [".chat", null, 1e3, [["isolation", "isolate"], ["flex-direction", "column"], ["flex", "1"], ["height", "100%"], ["min-height", "0"], ["display", "flex"]]], [".message__markdown p", null, 1e3, [["margin", "0 0 .5em"]]], [".message__markdown p:last-child", null, 1e3, [["margin-bottom", "0"]]], [".message__markdown h1, .message__markdown h2, .message__markdown h3, .message__markdown h4", null, 1e3, [["margin", ".6em 0 .3em"], ["line-height", "1.25"]]], [".message__markdown h1", null, 1e3, [["font-size", "1.25em"]]], [".message__markdown h2", null, 1e3, [["font-size", "1.12em"]]], [".message__markdown h3", null, 1e3, [["font-size", "1em"]]], [".message__markdown > * + *", null, 1e3, [["margin-top", ".5em"]]], [".message__markdown table", null, 1e3, [["border-collapse", "separate"], ["border-spacing", "0"], ["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["max-width", "100%"], ["margin", ".5em 0"], ["font-size", ".92em"], ["display", "block"], ["overflow-x", "auto"]]], [".message__markdown th, .message__markdown td", null, 1e3, [["text-align", "left"], ["vertical-align", "top"], ["border-bottom", "1px solid var(--surface-1)"], ["padding", ".35em .75em"]]], [".message__markdown th", null, 1e3, [["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["background", "var(--surface-1)"], ["font-weight", "600"]]], [".message__markdown tbody tr:last-child td", null, 1e3, [["border-bottom", "0"]]], [".message__markdown tbody tr:hover td", null, 1e3, [["background", "var(--surface-1)"]]], [".md-code", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["overflow", "hidden"]]], [".md-code__bar", null, 1e3, [["color", "var(--subtext-0)"], ["background", "var(--surface-1)"], ["justify-content", "space-between"], ["align-items", "center"], ["padding", ".1rem .4rem .1rem .75rem"], ["font-size", ".75em"], ["display", "flex"]]], [".message__markdown .md-code pre", null, 1e3, [["background", "none"], ["border-radius", "0"], ["margin", "0"]]], [".hl-keyword", null, 1e3, [["color", "var(--mauve)"]]], [".hl-string", null, 1e3, [["color", "var(--green)"]]], [".hl-number", null, 1e3, [["color", "var(--peach)"]]], [".hl-function", null, 1e3, [["color", "var(--blue)"]]], [".hl-type", null, 1e3, [["color", "var(--yellow)"]]], [".hl-tag", null, 1e3, [["color", "var(--teal)"]]], [".hl-comment", null, 1e3, [["color", "var(--overlay-1)"], ["font-style", "italic"]]], [".message__markdown ul, .message__markdown ol", null, 1e3, [["margin", ".3em 0 .5em 1.3em"], ["padding", "0"]]], [".message__markdown li", null, 1e3, [["margin-bottom", ".2em"]]], [".message__markdown code", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", ".25rem"], ["padding", ".1em .35em"], ["font-family", "ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace"], ["font-size", ".88em"]]], [".message__markdown pre", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["margin", ".4em 0"], ["padding", ".6rem .75rem"], ["position", "relative"], ["overflow-x", "auto"]]], [".message__markdown pre code", null, 1e3, [["background", "none"], ["border", "none"], ["padding", "0"], ["font-size", ".85em"]]], [".message__markdown a", null, 1e3, [["color", "var(--accent)"], ["text-decoration", "underline"]]], [".message__markdown blockquote", null, 1e3, [["border-left", "3px solid var(--overlay-0)"], ["color", "var(--subtext-0)"], ["margin", ".4em 0"], ["padding", ".1em .6em"]]], [".message__markdown hr", null, 1e3, [["border", "none"], ["border-top", "1px solid var(--overlay-0)"], ["margin", ".75em 0"]]], [".file-markdown", null, 1e3, [["overflow-wrap", "anywhere"]]], [".file-markdown img", null, 1e3, [["max-width", "100%"]]], [".file-markdown table", null, 1e3, [["border-collapse", "collapse"], ["margin", ".4em 0"], ["display", "block"], ["overflow-x", "auto"]]], [".file-markdown th, .file-markdown td", null, 1e3, [["border", "1px solid var(--overlay-0)"], ["padding", ".2em .5em"]]], [".file-markdown .md-placeholder", null, 1e3, [["color", "var(--subtext-0)"], ["border", "1px dashed var(--overlay-0)"], ["border-radius", ".25rem"], ["padding", ".05em .35em"], ["font-size", ".9em"]]], [".terminal", null, 1e3, [["min-width", "0"], ["min-height", "0"], ["padding", "var(--terminal-padding, 0)"], ["opacity", "var(--terminal-opacity, 1)"], ["flex", "1"], ["display", "flex"], ["position", "relative"]]], [".terminal__surface", null, 1e3, [["flex", "1"], ["min-width", "0"], ["min-height", "0"], ["overflow", "hidden"]]], [".terminal__surface .xterm", null, 1e3, [["height", "100%"]]], [".terminal__surface .xterm:not(.allow-transparency) .xterm-viewport", null, 1e3, [["background-color", "#0000"]]], [".terminal__surface .xterm-scrollable-element", null, 1e3, [["position", "static", 1]]], [".terminal__surface .xterm-decoration-overview-ruler, .no-pane-scrollbars .terminal__surface .xterm-scrollable-element > .xterm-scrollbar", null, 1e3, [["display", "none"]]], [".terminal--persistent", null, 1e3, [["flex-direction", "column"]]], [".terminal__toolbar", null, 1e3, [["color", "var(--subtext-0)"], ["align-items", "center"], ["gap", ".5rem"], ["padding", ".25rem 1.5rem .25rem .5rem"], ["font-size", ".8rem"], ["display", "flex"]]], [".terminal__toolbar button", null, 1e3, [["border-radius", "var(--radius)"], ["min-height", "32px"], ["color", "var(--text)"], ["background", "var(--surface-0)"], ["border", "0"], ["padding", ".25rem .5rem"]]], [".terminal__toolbar--overlay", null, 1e3, [["z-index", "2"], ["border-radius", "var(--radius)"], ["background", "var(--surface-1)"], ["padding", ".2rem .3rem .2rem .6rem"], ["position", "absolute"], ["top", ".4rem"], ["right", ".9rem"], ["box-shadow", "0 2px 8px #00000040"]]], [".terminal__connection", null, 1e3, [["margin-right", "auto"]]], [".terminal__toolbar button:disabled", null, 1e3, [["opacity", ".5"]]], [".terminal__notice", null, 1e3, [["color", "var(--subtext-0)"], ["padding", ".75rem"], ["font-size", ".85rem"]]], [".app--mobile .terminal__toolbar button", null, 1e3, [["min-height", "44px"]]], [".app--mobile .terminal__connection", null, 1e3, [["display", "none"]]], [".app--mobile .terminal__toolbar", null, 1e3, [["padding-right", ".5rem"]]], [".terminal__exited", null, 1e3, [["background", "var(--surface-1)"], ["border-radius", "var(--radius)"], ["color", "var(--subtext-0)"], ["padding", ".35rem .75rem"], ["font-size", ".85rem"], ["position", "absolute"], ["bottom", ".75rem"], ["left", "50%"], ["transform", "translateX(-50%)"]]], [".terminal__exited--cli", null, 1e3, [["background", "var(--panel-bg)"], ["flex-direction", "column"], ["align-items", "center"], ["gap", ".6rem"], ["padding", ".9rem 1.1rem"], ["display", "flex"], ["top", "50%"], ["bottom", "auto"], ["transform", "translate(-50%, -50%)"], ["box-shadow", "0 6px 24px #00000059"]]], [".terminal__exited-actions", null, 1e3, [["gap", ".5rem"], ["display", "flex"]]], [".terminal__cli-error", null, 1e3, [["background", "var(--red)"], ["position", "absolute"], ["bottom", ".75rem"], ["left", "50%"], ["transform", "translateX(-50%)"]]], [".terminal__cli-error", null, 1e3, [["background", "color-mix(in srgb, var(--red) 20%, var(--panel-bg))"]]], [".terminal__cli-error", null, 1e3, [["border-radius", "var(--radius)"], ["color", "var(--red)"], ["text-align", "center"], ["white-space", "pre-wrap"], ["word-break", "break-word"], ["max-width", "90%"], ["padding", ".35rem .75rem"], ["font-size", ".85rem"]]], [".mobile-pane-shell__content > .chat, .mobile-pane-shell__content > .terminal, .mobile-pane-shell__content > .workspace-files, .mobile-pane-shell__content > .workspace-git", null, 1e3, [["flex", "1"], ["width", "100%"], ["min-width", "0"], ["height", "100%"], ["min-height", "0"]]], [".terminal__host", null, 1e3, [["width", "100%"], ["height", "100%"], ["overflow", "hidden"]]], [".workspace-git", null, 1e3, [["--git-border", "var(--overlay-0)"]]], [".workspace-git", null, 1e3, [["--git-border", "color-mix(in srgb, var(--overlay-0) 72%, transparent)"]]], [".workspace-git", null, 1e3, [["--git-muted", "var(--subtext-0)"], ["width", "100%"], ["min-width", "0"], ["height", "100%"], ["min-height", "0"], ["color", "var(--text)"], ["background", "var(--workspace-tools-bg, var(--panel-bg))"], ["flex-direction", "column"], ["font-size", ".78rem"], ["display", "flex"], ["position", "relative"], ["overflow", "hidden"], ["container-type", "inline-size"]]], [".workspace-git button, .workspace-git input, .workspace-git textarea", null, 1e3, [["font", "inherit"]]], [".workspace-git button", null, 1e3, [["cursor", "pointer"]]], ['.workspace-git button:focus-visible, .workspace-git input:focus-visible, .workspace-git textarea:focus-visible, .workspace-git [role="button"]:focus-visible', null, 1e3, [["outline", "2px solid var(--accent)"], ["outline-offset", "1px"]]], [".workspace-git__diff", null, 1e3, [["container-type", "inline-size"]]], [".workspace-git__line-comment-thread", null, 1e3, [["max-width", "max(0px, min(42rem, 100cqi - 6.9rem))"], ["position", "sticky"], ["left", "0"]]], [".workspace-git__comment-composer", null, 1e3, [["max-width", "max(0px, 100cqi - 1.4rem)"], ["position", "sticky"], ["left", "0"]]], [".workspace-git__line-comment-thread", ["(max-width: 700px)"], 1e3, [["max-width", "max(0px, 100cqi - 5.6rem)"]]], [".dockview-group-action--split-session", null, 1e3, [["font-size", "13px"]]], [".session-split-popover", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["background", "var(--surface-1)"], ["border-radius", "var(--radius)"], ["box-shadow", "0 8px 24px rgba(0, 0, 0, 0.45)"], ["padding", "4px"], ["font-size", "12.5px"], ["color", "var(--text)"], ["overflow", "hidden"]]], [".session-split-popover__header", null, 1e3, [["padding", "6px 8px 4px"], ["font-size", "11px"], ["text-transform", "uppercase"], ["letter-spacing", "0.04em"], ["color", "var(--subtext-0)"]]], [".session-split-popover__empty", null, 1e3, [["padding", "8px"], ["color", "var(--subtext-0)"]]], [".session-split-popover__list", null, 1e3, [["overflow-y", "auto"]]], [".session-split-popover__item", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["align-items", "flex-start"], ["gap", "1px"], ["width", "100%"], ["padding", "6px 8px"], ["border", "none"], ["border-radius", "4px"], ["background", "transparent"], ["color", "inherit"], ["text-align", "left"], ["cursor", "grab"]]], [".session-split-popover__item:hover", null, 1e3, [["background", "var(--surface-0)"]]], [".session-split-popover__item-title", null, 1e3, [["font-weight", "500"], ["white-space", "nowrap"], ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["max-width", "100%"]]], [".session-split-popover__item-cwd", null, 1e3, [["font-size", "11px"], ["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["max-width", "100%"]]], [".session-split-popover__item-badge", null, 1e3, [["align-self", "flex-end"], ["font-size", "10px"], ["color", "var(--accent)"], ["margin-top", "-14px"]]], [".inactive-session-pane", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["align-items", "center"], ["justify-content", "center"], ["gap", "10px"], ["height", "100%"], ["padding", "24px"], ["text-align", "center"], ["color", "var(--subtext-0)"]]], [".inactive-session-pane__title", null, 1e3, [["font-size", "14px"], ["font-weight", "500"], ["color", "var(--text)"]]], [".inactive-session-pane__cwd", null, 1e3, [["font-size", "12px"], ["color", "var(--subtext-0)"], ["word-break", "break-all"]]], [".inactive-session-pane__note", null, 1e3, [["font-size", "12px"], ["max-width", "320px"], ["line-height", "1.5"]]], [".inactive-session-pane__switch", null, 1e3, [["margin-top", "4px"], ["padding", "6px 14px"], ["border-radius", "var(--radius)"], ["border", "0"], ["background", "var(--surface-0)"], ["color", "var(--text)"], ["cursor", "pointer"], ["font-size", "12.5px"]]], [".inactive-session-pane__switch:hover", null, 1e3, [["background", "var(--surface-1)"]]]], skipped: { "@supports evaluated false": 2, "@keyframes": 9 }, digest: "cc09f60b599e2a62" };
//! The app's compiled stylesheet as a table (`build.mjs` writes it from Vite + Tailwind's output and bundles it as
//! `virtual:perch-css-table`), parsed once on first use.
const ml = globalThis[Symbol.for("perch.styleSheets")] ??= /* @__PURE__ */ new Map();
let rr = null;
function Vp() {
  return rr || (rr = fl.digest && ml.get(fl.digest) || new wv(fl), fl.digest && !ml.has(fl.digest) && (ml.size >= 4 && ml.delete(ml.keys().next().value), ml.set(fl.digest, rr)), rr);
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
Ub((n, a) => Vp().readsStateAbove(n, a));
let da = yl.NoEventPriority;
function d1(n, a) {
  const r = /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)]);
  for (const i of r) {
    if (i === "children") continue;
    const s = n[i], c = a[i];
    if (!(s === c || typeof s == "function" && typeof c == "function") && !(i === "style" && s && c && typeof s == "object" && typeof c == "object" && [.../* @__PURE__ */ new Set([...Object.keys(s), ...Object.keys(c)])].every((u) => s[u] === c[u])))
      return !0;
  }
  return !1;
}
const f1 = (n) => !n.props.disabled && (/^(button|input|select|textarea)$/.test(n.tagName) || n.tagName === "a" && n.props.href != null || n.props.tabIndex != null);
function Sm(n, a) {
  for (const r of Db(a.dangerouslySetInnerHTML?.__html, n.ownerDocument) ?? []) n.appendChild(r);
  return n;
}
const Qp = {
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
  createInstance: (n, a, r) => Sm(new se(n, a, r.ownerDocument), a),
  createTextInstance: (n, a) => new cs(n),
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
      Sm(n, i);
    }
    r.open !== i.open && delete n.opened, d1(r, i) && n.touch();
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
let Ee = Tp(Qp), Ec = 0;
function Em() {
  Ee.isAlreadyRendering() && (rv.unstable_recoverFromCut?.(), Ee = Tp(Qp), Ec += 1, da = yl.NoEventPriority);
}
const Sr = (n, a, r = null) => Ee.createPortal(n, a, null, r), m1 = {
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
}, Nm = (n, a) => ({
  files: n,
  items: n.map((r) => ({ kind: "file", type: r.type, getAsFile: () => r })),
  types: [...n.length ? ["Files"] : [], ...a ? ["text/plain"] : []],
  getData: (r) => /^text(\/plain)?$/i.test(r) ? a : ""
}), p1 = /* @__PURE__ */ new Set(["click", "dblclick", "mousedown", "mouseup"]), h1 = /* @__PURE__ */ new Set(["scroll", "mouseenter", "mouseleave", "pointerenter", "pointerleave"]), g1 = /* @__PURE__ */ new Set(["button", "input", "select", "textarea", "fieldset"]), b1 = (n) => {
  for (let a = n; a instanceof se; a = a.parentNode) if (a.props.disabled && g1.has(a.tagName)) return !0;
  return !1;
};
class zm {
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
function ia(n, a, r) {
  a.currentTarget = n;
  for (const { type: i, listener: s, capture: c } of [...n.listeners ?? []])
    i === a.type && c === r && s.call(n, a);
  if (n instanceof se) {
    const i = m1[a.type], s = i && n.props[r ? `${i}Capture` : i];
    typeof s == "function" && s(a);
  }
}
function fk(n, a, r = {}) {
  const { document: i, window: s, globals: c } = Yb(n), d = new se("div", { id: "root", style: r.container ?? {} }, i);
  i.body.appendChild(d);
  const u = [];
  let p = null;
  const v = () => [i, s].map((h) => h.listeners.map((x) => `${x.type}:${x.capture}`).sort().join(",")).join("|");
  let b = "";
  const g = {}, y = `m${Math.random().toString(36).slice(2, 10)}:`;
  let k = 0, N = -1;
  i.measureKey = (h) => y + h.id, i.stale = () => N !== k, i.computed = (h) => {
    if (!g.cascade || !g.top) return null;
    const x = [];
    for (let S = h; S instanceof se && S !== i.body; S = S.parentNode) x.unshift(S);
    let z = g.top;
    for (const S of x) z = g.cascade.compute(S, z);
    return z.values;
  };
  const T = () => (k += 1, p = u1(i, n, Vp(), g, r.names), b = v(), n.render?.(p), p);
  Em();
  const C = Ec, U = () => (Em(), C === Ec), E = () => {
    U() && (Ee.flushPassiveEffects(), Ee.flushSyncWork(), v() !== b && (b = v(), p.document_events = Kp(i)));
  };
  i.afterCommit = T, i.chooseFiles = (h) => {
    h.props.disabled || Promise.resolve(i.perch?.pickFiles?.(!!h.props.multiple)).then((x) => {
      if (!(!x?.length || !U())) {
        h.picked = x;
        try {
          w.dispatch(h, "change", {});
        } finally {
          delete h.picked;
        }
      }
    }, (x) => {
      U() && n.error?.(x);
    });
  };
  const X = (h) => {
    u.push(h), n.error?.(h);
  }, K = Ee.createContainer(d, yl.ConcurrentRoot, null, !1, null, "", X, X, X, null);
  Ee.updateContainerSync(D.createElement(a, r.props ?? {}), K, null, null), Ee.flushSyncWork(), E();
  const G = (h) => {
    const x = (z) => {
      if (z.id === h) return z;
      for (const S of z.children) {
        const M = x(S);
        if (M) return M;
      }
      return null;
    };
    return x(i.documentElement);
  }, W = (h) => {
    if (!U()) return;
    const x = da;
    da = yl.DiscreteEventPriority;
    try {
      return h();
    } finally {
      da = x, Ee.flushSyncWork(), E();
    }
  }, w = {
    document: i,
    window: s,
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
    dispatch(h, x, z = {}) {
      const S = typeof h == "string" ? G(h) : h;
      if (!S || p1.has(x) && b1(S)) return !1;
      const M = new zm(x, z, S), H = [];
      for (let R = S; R; R = h1.has(x) ? null : R.parentNode) H.push(R);
      const Z = [...H, i, s];
      W(() => {
        for (let R = Z.length - 1; R > 0 && !M.propagationStopped; R--) ia(Z[R], M, !0);
        M.propagationStopped || (ia(S, M, !0), M.propagationStopped || ia(S, M, !1));
        for (let R = 1; R < Z.length && !M.propagationStopped; R++) ia(Z[R], M, !1);
      });
      const F = x === "click" && !M.defaultPrevented ? vc(S) : null;
      if (F && w.dispatch(F, "submit", {}), x === "click" && !M.defaultPrevented) {
        const R = S.closest?.("summary"), j = R?.parentElement;
        j?.tagName === "details" && j.children.find((V) => V.tagName === "summary") === R && (j.opened = !j.open, j.touch(), T());
      }
      if (x === "click" && !M.defaultPrevented)
        for (let R = S; R; R = R.parentNode) {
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
    dispatchOutside(h, x, z = {}) {
      const S = new zm(x, z, (typeof h == "string" ? G(h) : h) ?? i.body);
      W(() => {
        ia(s, S, !0), S.propagationStopped || ia(i, S, !0), S.propagationStopped || ia(i, S, !1), S.propagationStopped || ia(s, S, !1);
      });
    },
    /** Whether the source listens for `type` on `window` or `document` (a page recording a key press does). */
    listensFor: (h) => [i, s].some((x) => x.listeners.some((z) => z.type === h)),
    /** A key pressed while the screen has the keyboard (`init`: the DOM's `key`, modifiers, `repeat`), at the
     * focused element. When nothing prevented it and that element is a text field, the key edits the field as a
     * browser would: a character is typed at the end (or replaces the text when all of it is selected), Backspace
     * deletes the last one, and the field gets `input` and `change` events with its new `value`. Returns whether the
     * source took the key (prevented it, or a field changed). */
    key(h) {
      const x = i.activeElement && i.activeElement !== i.body ? i.activeElement : i.body;
      if (!w.dispatch(x, "keydown", h)) return !0;
      const S = h.key === "Enter" && !h.isComposing ? vc(x, !0) : null;
      if (S)
        return w.dispatch(S, "submit", {}), !0;
      if (!Ep(x) || x.props.disabled || x.props.readOnly) return !1;
      if ((h.ctrlKey || h.metaKey) && !h.altKey && !h.shiftKey && h.key.toLowerCase() === "a")
        return x.selectedAll = !0, !0;
      const M = (h.ctrlKey || h.metaKey) && !h.altKey && !h.shiftKey && h.key.toLowerCase() === "v", H = M ? i.perch?.pasteData?.() : null;
      if (M && !H) return !1;
      if (H && (!w.dispatch(x, "paste", { clipboardData: Nm(H.files ?? [], H.text ?? "") }) || !H.text)) return !0;
      if (!H && (h.ctrlKey || h.metaKey)) return !1;
      const Z = x.selectedAll;
      x.selectedAll = !1;
      const F = x.value, R = h.key === "Backspace" || Z && h.key === "Delete", j = H ? x.tagName === "textarea" ? H.text : H.text.replace(/\r?\n/g, "") : [...h.key].length === 1 ? h.key : null, V = R ? Z ? "" : F.slice(0, -1) : j !== null ? (Z ? "" : F) + j : F;
      return V === F ? !1 : (x.value = V, w.dispatch(x, "input", { data: j ?? h.key }), w.dispatch(x, "change", {}), x.props.value !== void 0 && delete x.edit, x.touch(), T(), !0);
    },
    /** Files dropped from outside on node `id` (absolute `paths`): a `drop` event whose `dataTransfer` holds them as
     * `File`s (`perch.droppedFiles`). */
    drop(h, x) {
      const z = i.perch?.droppedFiles?.(x) ?? [];
      z.length && w.dispatch(h, "drop", { dataTransfer: Nm(z, "") });
    },
    /** The id of the innermost element whose last known box (measured, or recorded at a press) holds the window
     * point (`x`, `y`), or null. A press outside an overlay reaches the document before the element beneath it is
     * pressed (GPUI calls an outside listener first), so this is how the document's press names its target. */
    targetAt(h, x) {
      let z = null, S = 1 / 0;
      const M = i.perch?.bounds, H = (F) => (F.measured && typeof M == "function" && i.measureKey ? M(i.measureKey(F)) : null) ?? F.bounds, Z = (F) => {
        const R = H(F);
        R && R.width > 0 && R.height > 0 && h >= R.x && h < R.x + R.width && x >= R.y && x < R.y + R.height && R.width * R.height <= S && (z = F, S = R.width * R.height);
        for (const j of F.children ?? []) Z(j);
      };
      return Z(i.documentElement), z?.id ?? null;
    },
    /** The engine's box for node `id` (window coordinates, logical px), for `getBoundingClientRect`. */
    setBounds(h, x) {
      const z = G(h);
      z && (z.bounds = { x: x.x, y: x.y, width: x.width, height: x.height });
    },
    /** A click on a check box or radio button (`id`): the `click` event, then, unless the source prevented it, the
     * box ticked as a browser ticks it (a radio button only on), with `input` and `change` events. */
    toggle(h) {
      const x = G(h);
      if (!x || x.props.disabled || !w.dispatch(h, "click", { button: 0, detail: 1 })) return;
      const z = x.props.type === "radio";
      z && x.checked || (x.checked = z ? !0 : !x.checked, w.dispatch(h, "input", {}), w.dispatch(h, "change", {}), x.props.checked !== void 0 && delete x.ticked, x.touch(), T());
    },
    /** A left click as the engine reports one: press then release on the same node. */
    click(h, x = {}) {
      const z = { button: 0, buttons: 1, pointerType: "mouse", ...x };
      for (const S of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) w.dispatch(h, S, z);
    },
    /** The pointer entered (`on`) or left node `id` (one the description marks `track_hover`): its `:hover` state,
     * which a descendant's group variant reads. The element's own `hover:` styles are the engine's hover style. */
    /** Whether the pointer is over node `id`, as `hover` last said. */
    hovered: (h) => !!G(h)?.state.hover,
    hover(h, x) {
      const z = G(h);
      !z || z.state.hover === x || (z.state.hover = x, z.touchState(["hover"]), T());
    },
    focus(h) {
      const x = G(h);
      x && (W(() => {
        const z = i.activeElement;
        z && z !== x && z !== i.body && w.dispatch(z, "blur"), i.focus(x), w.dispatch(x, "focus");
      }), T());
    },
    /** The keyboard left the screen (a press on a terminal): its focused element loses the focus and gets `blur`, as
     * a page's field does when the focus moves out of it, so a field that ends on blur (a rename) ends. */
    blur() {
      const h = i.activeElement;
      !h || h === i.body || (W(() => {
        w.dispatch(h, "blur"), i.blur(h);
      }), T());
    },
    /** A press at node `id` that nothing prevented: the browser's default focuses the element pressed. Only an element
     * that listens for keys (`onKeyDown`) is focused, so a press elsewhere leaves the keyboard where it was; the focus
     * is not `:focus-visible`, as after a pointer press in a browser. */
    // ponytail: a browser focuses every focusable element pressed; here only one with its own key handler, so a
    // screen's ordinary buttons do not take the keyboard from a terminal.
    pressFocus(h) {
      let z = typeof h == "string" ? G(h) : h;
      for (; z && !(z instanceof se && typeof z.props.onKeyDown == "function" && f1(z)); ) z = z.parentNode;
      !z || z === i.activeElement || (w.focus(z.id), z.state.pointerFocus = !0, z.touchState(["focus-visible"]), T());
    },
    /** The engine is drawing the latest description: the boxes measured in this frame's layout are the tree's.
     * Returns whether effects wait for that layout (`measured`); run them with `retry` once the frame is drawn. */
    drawing() {
      return N = k, i.retries.length > 0;
    },
    /** Runs the effects that waited for a fresh layout. */
    retry() {
      const h = i.retries.splice(0);
      for (const x of h) x();
    },
    /** Runs effects React has scheduled (the engine calls it after a frame). */
    flush: E,
    /** React was replaced since this tree was mounted (`fresh`): the tree is to be mounted again. */
    dead: () => !U(),
    update(h) {
      U() && (Ee.updateContainerSync(D.createElement(a, h ?? {}), K, null, null), Ee.flushSyncWork(), E());
    },
    unmount() {
      U() && (Ee.updateContainerSync(null, K, null, null), Ee.flushSyncWork(), Ee.flushPassiveEffects()), i.afterCommit = null, i.retries.length = 0, n.forgetBounds?.(y);
    }
  };
  return w;
}
//! `react-dom` for a screen on the native renderer: `createPortal` (into `document.body`, the overlay layer) and
//! `flushSync`. Nothing of the browser renderer.
const ds = (n) => Ee.flushSyncFromReconciler(n), v1 = { createPortal: Sr, flushSync: ds }, mk = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  createPortal: Sr,
  default: v1,
  flushSync: ds
}, Symbol.toStringTag, { value: "Module" }));
function Xp(n) {
  var a, r, i = "";
  if (typeof n == "string" || typeof n == "number") i += n;
  else if (typeof n == "object") if (Array.isArray(n)) {
    var s = n.length;
    for (a = 0; a < s; a++) n[a] && (r = Xp(n[a])) && (i && (i += " "), i += r);
  } else for (r in n) n[r] && (i && (i += " "), i += r);
  return i;
}
function Zp() {
  for (var n, a, r = 0, i = "", s = arguments.length; r < s; r++) (n = arguments[r]) && (a = Xp(n)) && (i && (i += " "), i += a);
  return i;
}
const y1 = (n, a) => {
  const r = new Array(n.length + a.length);
  for (let i = 0; i < n.length; i++)
    r[i] = n[i];
  for (let i = 0; i < a.length; i++)
    r[n.length + i] = a[i];
  return r;
}, x1 = (n, a) => ({
  classGroupId: n,
  validator: a
}), Jp = (n = /* @__PURE__ */ new Map(), a = null, r) => ({
  nextPart: n,
  validators: a,
  classGroupId: r
}), as = "-", Tm = [], w1 = "arbitrary..", _1 = (n) => {
  const a = S1(n), {
    conflictingClassGroups: r,
    conflictingClassGroupModifiers: i
  } = n;
  return {
    getClassGroupId: (d) => {
      if (d.startsWith("[") && d.endsWith("]"))
        return k1(d);
      const u = d.split(as), p = u[0] === "" && u.length > 1 ? 1 : 0;
      return $p(u, p, a);
    },
    getConflictingClassGroupIds: (d, u) => {
      if (u) {
        const p = i[d], v = r[d];
        return p ? v ? y1(v, p) : p : v || Tm;
      }
      return r[d] || Tm;
    }
  };
}, $p = (n, a, r) => {
  if (n.length - a === 0)
    return r.classGroupId;
  const s = n[a], c = r.nextPart.get(s);
  if (c) {
    const v = $p(n, a + 1, c);
    if (v) return v;
  }
  const d = r.validators;
  if (d === null)
    return;
  const u = a === 0 ? n.join(as) : n.slice(a).join(as), p = d.length;
  for (let v = 0; v < p; v++) {
    const b = d[v];
    if (b.validator(u))
      return b.classGroupId;
  }
}, k1 = (n) => n.slice(1, -1).indexOf(":") === -1 ? void 0 : (() => {
  const a = n.slice(1, -1), r = a.indexOf(":"), i = a.slice(0, r);
  return i ? w1 + i : void 0;
})(), S1 = (n) => {
  const {
    theme: a,
    classGroups: r
  } = n;
  return E1(r, a);
}, E1 = (n, a) => {
  const r = Jp();
  for (const i in n) {
    const s = n[i];
    $c(s, r, i, a);
  }
  return r;
}, $c = (n, a, r, i) => {
  const s = n.length;
  for (let c = 0; c < s; c++) {
    const d = n[c];
    N1(d, a, r, i);
  }
}, N1 = (n, a, r, i) => {
  if (typeof n == "string") {
    z1(n, a, r);
    return;
  }
  if (typeof n == "function") {
    T1(n, a, r, i);
    return;
  }
  C1(n, a, r, i);
}, z1 = (n, a, r) => {
  const i = n === "" ? a : Wp(a, n);
  i.classGroupId = r;
}, T1 = (n, a, r, i) => {
  if (M1(n)) {
    $c(n(i), a, r, i);
    return;
  }
  a.validators === null && (a.validators = []), a.validators.push(x1(r, n));
}, C1 = (n, a, r, i) => {
  const s = Object.entries(n), c = s.length;
  for (let d = 0; d < c; d++) {
    const [u, p] = s[d];
    $c(p, Wp(a, u), r, i);
  }
}, Wp = (n, a) => {
  let r = n;
  const i = a.split(as), s = i.length;
  for (let c = 0; c < s; c++) {
    const d = i[c];
    let u = r.nextPart.get(d);
    u || (u = Jp(), r.nextPart.set(d, u)), r = u;
  }
  return r;
}, M1 = (n) => "isThemeGetter" in n && n.isThemeGetter === !0, A1 = (n) => {
  if (n < 1)
    return {
      get: () => {
      },
      set: () => {
      }
    };
  let a = 0, r = /* @__PURE__ */ Object.create(null), i = /* @__PURE__ */ Object.create(null);
  const s = (c, d) => {
    r[c] = d, a++, a > n && (a = 0, i = r, r = /* @__PURE__ */ Object.create(null));
  };
  return {
    get(c) {
      let d = r[c];
      if (d !== void 0)
        return d;
      if ((d = i[c]) !== void 0)
        return s(c, d), d;
    },
    set(c, d) {
      c in r ? r[c] = d : s(c, d);
    }
  };
}, Nc = "!", Cm = ":", j1 = [], Mm = (n, a, r, i, s) => ({
  modifiers: n,
  hasImportantModifier: a,
  baseClassName: r,
  maybePostfixModifierPosition: i,
  isExternal: s
}), O1 = (n) => {
  const {
    prefix: a,
    experimentalParseClassName: r
  } = n;
  let i = (s) => {
    const c = [];
    let d = 0, u = 0, p = 0, v;
    const b = s.length;
    for (let T = 0; T < b; T++) {
      const C = s[T];
      if (d === 0 && u === 0) {
        if (C === Cm) {
          c.push(s.slice(p, T)), p = T + 1;
          continue;
        }
        if (C === "/") {
          v = T;
          continue;
        }
      }
      C === "[" ? d++ : C === "]" ? d-- : C === "(" ? u++ : C === ")" && u--;
    }
    const g = c.length === 0 ? s : s.slice(p);
    let y = g, k = !1;
    g.endsWith(Nc) ? (y = g.slice(0, -1), k = !0) : (
      /**
       * In Tailwind CSS v3 the important modifier was at the start of the base class name. This is still supported for legacy reasons.
       * @see https://github.com/dcastil/tailwind-merge/issues/513#issuecomment-2614029864
       */
      g.startsWith(Nc) && (y = g.slice(1), k = !0)
    );
    const N = v && v > p ? v - p : void 0;
    return Mm(c, k, y, N);
  };
  if (a) {
    const s = a + Cm, c = i;
    i = (d) => d.startsWith(s) ? c(d.slice(s.length)) : Mm(j1, !1, d, void 0, !0);
  }
  if (r) {
    const s = i;
    i = (c) => r({
      className: c,
      parseClassName: s
    });
  }
  return i;
}, R1 = (n) => {
  const a = /* @__PURE__ */ new Map();
  return n.orderSensitiveModifiers.forEach((r, i) => {
    a.set(r, 1e6 + i);
  }), (r) => {
    const i = [];
    let s = [];
    for (let c = 0; c < r.length; c++) {
      const d = r[c], u = d[0] === "[", p = a.has(d);
      u || p ? (s.length > 0 && (s.sort(), i.push(...s), s = []), i.push(d)) : s.push(d);
    }
    return s.length > 0 && (s.sort(), i.push(...s)), i;
  };
}, D1 = (n) => ({
  cache: A1(n.cacheSize),
  parseClassName: O1(n),
  sortModifiers: R1(n),
  postfixLookupClassGroupIds: B1(n),
  ..._1(n)
}), B1 = (n) => {
  const a = /* @__PURE__ */ Object.create(null), r = n.postfixLookupClassGroups;
  if (r)
    for (let i = 0; i < r.length; i++)
      a[r[i]] = !0;
  return a;
}, H1 = /\s+/, U1 = (n, a) => {
  const {
    parseClassName: r,
    getClassGroupId: i,
    getConflictingClassGroupIds: s,
    sortModifiers: c,
    postfixLookupClassGroupIds: d
  } = a, u = [], p = n.trim().split(H1);
  let v = "";
  for (let b = p.length - 1; b >= 0; b -= 1) {
    const g = p[b], {
      isExternal: y,
      modifiers: k,
      hasImportantModifier: N,
      baseClassName: T,
      maybePostfixModifierPosition: C
    } = r(g);
    if (y) {
      v = g + (v.length > 0 ? " " + v : v);
      continue;
    }
    let U = !!C, E;
    if (U) {
      const w = T.substring(0, C);
      E = i(w);
      const h = E && d[E] ? i(T) : void 0;
      h && h !== E && (E = h, U = !1);
    } else
      E = i(T);
    if (!E) {
      if (!U) {
        v = g + (v.length > 0 ? " " + v : v);
        continue;
      }
      if (E = i(T), !E) {
        v = g + (v.length > 0 ? " " + v : v);
        continue;
      }
      U = !1;
    }
    const X = k.length === 0 ? "" : k.length === 1 ? k[0] : c(k).join(":"), K = N ? X + Nc : X, G = K + E;
    if (u.indexOf(G) > -1)
      continue;
    u.push(G);
    const W = s(E, U);
    for (let w = 0; w < W.length; ++w) {
      const h = W[w];
      u.push(K + h);
    }
    v = g + (v.length > 0 ? " " + v : v);
  }
  return v;
}, q1 = (...n) => {
  let a = 0, r, i, s = "";
  for (; a < n.length; )
    (r = n[a++]) && (i = Fp(r)) && (s && (s += " "), s += i);
  return s;
}, Fp = (n) => {
  if (typeof n == "string")
    return n;
  let a, r = "";
  for (let i = 0; i < n.length; i++)
    n[i] && (a = Fp(n[i])) && (r && (r += " "), r += a);
  return r;
}, L1 = (n, ...a) => {
  let r, i, s, c;
  const d = (p) => {
    const v = a.reduce((b, g) => g(b), n());
    return r = D1(v), i = r.cache.get, s = r.cache.set, c = u, u(p);
  }, u = (p) => {
    const v = i(p);
    if (v)
      return v;
    const b = U1(p, r);
    return s(p, b), b;
  };
  return c = d, (...p) => c(q1(...p));
}, G1 = [], ie = (n) => {
  const a = (r) => r[n] || G1;
  return a.isThemeGetter = !0, a.themeKey = n, a;
}, Ip = /^\[(?:(\w[\w-]*):)?(.+)\]$/i, Pp = /^\((?:(\w[\w-]*):)?(.+)\)$/i, Y1 = /^\d+(?:\.\d+)?\/\d+(?:\.\d+)?$/, K1 = /^(\d+(\.\d+)?)?(xs|sm|md|lg|xl)$/, V1 = /\d+(%|px|r?em|[sdl]?v([hwib]|min|max)|pt|pc|in|cm|mm|cap|ch|ex|r?lh|cq(w|h|i|b|min|max))|\b(calc|min|max|clamp)\(.+\)|^0$/, Q1 = /^(rgba?|hsla?|hwb|(ok)?(lab|lch)|color-mix|color|light-dark)\(.+\)$/, X1 = /^(inset_)?-?((\d+)?\.?(\d+)[a-z]+|0)_-?((\d+)?\.?(\d+)[a-z]+|0)/, Z1 = /^(url|image|image-set|cross-fade|element|(repeating-)?(linear|radial|conic)-gradient)\(.+\)$/, sa = (n) => Y1.test(n), kt = (n) => !!n && !Number.isNaN(Number(n)), bn = (n) => !!n && Number.isInteger(Number(n)), ac = (n) => n.endsWith("%") && kt(n.slice(0, -1)), qn = (n) => K1.test(n), th = () => !0, J1 = (n) => (
  // `colorFunctionRegex` check is necessary because color functions can have percentages in them which which would be incorrectly classified as lengths.
  // For example, `hsl(0 0% 0%)` would be classified as a length without this check.
  // I could also use lookbehind assertion in `lengthUnitRegex` but that isn't supported widely enough.
  V1.test(n) && !Q1.test(n)
), Wc = () => !1, $1 = (n) => X1.test(n), W1 = (n) => Z1.test(n), F1 = (n) => !ct(n) && !ut(n), I1 = (n) => n.startsWith("@container") && (n[10] === "/" && n[11] !== void 0 || n[11] === "s" && n[16] !== void 0 && n.startsWith("-size/", 10) || n[11] === "n" && n[18] !== void 0 && n.startsWith("-normal/", 10)), P1 = (n) => ma(n, ah, Wc), ct = (n) => Ip.test(n), Ra = (n) => ma(n, lh, J1), Am = (n) => ma(n, sy, kt), ty = (n) => ma(n, ih, th), ey = (n) => ma(n, rh, Wc), jm = (n) => ma(n, eh, Wc), ny = (n) => ma(n, nh, W1), Ai = (n) => ma(n, sh, $1), ut = (n) => Pp.test(n), ir = (n) => Ua(n, lh), ay = (n) => Ua(n, rh), Om = (n) => Ua(n, eh), ly = (n) => Ua(n, ah), ry = (n) => Ua(n, nh), ji = (n) => Ua(n, sh, !0), iy = (n) => Ua(n, ih, !0), ma = (n, a, r) => {
  const i = Ip.exec(n);
  return i ? i[1] ? a(i[1]) : r(i[2]) : !1;
}, Ua = (n, a, r = !1) => {
  const i = Pp.exec(n);
  return i ? i[1] ? a(i[1]) : r : !1;
}, eh = (n) => n === "position" || n === "percentage", nh = (n) => n === "image" || n === "url", ah = (n) => n === "length" || n === "size" || n === "bg-size", lh = (n) => n === "length", sy = (n) => n === "number", rh = (n) => n === "family-name", ih = (n) => n === "number" || n === "weight", sh = (n) => n === "shadow", oy = () => {
  const n = ie("color"), a = ie("font"), r = ie("text"), i = ie("font-weight"), s = ie("tracking"), c = ie("leading"), d = ie("breakpoint"), u = ie("container"), p = ie("spacing"), v = ie("radius"), b = ie("shadow"), g = ie("inset-shadow"), y = ie("text-shadow"), k = ie("drop-shadow"), N = ie("blur"), T = ie("perspective"), C = ie("aspect"), U = ie("ease"), E = ie("animate"), X = () => ["auto", "avoid", "all", "avoid-page", "page", "left", "right", "column"], K = () => [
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
  ], G = () => [...K(), ut, ct], W = () => ["auto", "hidden", "clip", "visible", "scroll"], w = () => ["auto", "contain", "none"], h = () => [ut, ct, p], x = () => [sa, "full", "auto", ...h()], z = () => [bn, "none", "subgrid", ut, ct], S = () => ["auto", {
    span: ["full", bn, ut, ct]
  }, bn, ut, ct], M = () => [bn, "auto", ut, ct], H = () => ["auto", "min", "max", "fr", ut, ct], Z = () => ["start", "end", "center", "between", "around", "evenly", "stretch", "baseline", "center-safe", "end-safe"], F = () => ["start", "end", "center", "stretch", "center-safe", "end-safe"], R = () => ["auto", ...h()], j = () => [sa, "auto", "full", "dvw", "dvh", "lvw", "lvh", "svw", "svh", "min", "max", "fit", ...h()], V = () => [u, sa, "screen", "full", "dvw", "lvw", "svw", "min", "max", "fit", ...h()], q = () => [sa, "screen", "full", "lh", "dvh", "lvh", "svh", "min", "max", "fit", ...h()], Y = () => [n, ut, ct], A = () => [...K(), Om, jm, {
    position: [ut, ct]
  }], I = () => ["no-repeat", {
    repeat: ["", "x", "y", "space", "round"]
  }], tt = () => ["auto", "cover", "contain", ly, P1, {
    size: [ut, ct]
  }], lt = () => [ac, ir, Ra], rt = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    "full",
    v,
    ut,
    ct
  ], ft = () => ["", kt, ir, Ra], St = () => ["solid", "dashed", "dotted", "double"], Wt = () => ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"], bt = () => [kt, ac, Om, jm], cn = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    N,
    ut,
    ct
  ], un = () => ["none", kt, ut, ct], Ne = () => ["none", kt, ut, ct], ze = () => [kt, ut, ct], Oe = () => [sa, "full", ...h()];
  return {
    cacheSize: 500,
    theme: {
      animate: ["spin", "ping", "pulse", "bounce"],
      aspect: ["video"],
      blur: [qn],
      breakpoint: [qn],
      color: [th],
      container: [qn],
      "drop-shadow": [qn],
      ease: ["in", "out", "in-out"],
      font: [F1],
      "font-weight": ["thin", "extralight", "light", "normal", "medium", "semibold", "bold", "extrabold", "black"],
      "inset-shadow": [qn],
      leading: ["none", "tight", "snug", "normal", "relaxed", "loose"],
      perspective: ["dramatic", "near", "normal", "midrange", "distant", "none"],
      radius: [qn],
      shadow: [qn],
      spacing: ["px", kt],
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
        aspect: ["auto", "square", sa, ct, ut, C]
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
        "@container": ["", "normal", "size", ut, ct]
      }],
      /**
       * Container Name
       * @see https://tailwindcss.com/docs/responsive-design#named-containers
       */
      "container-named": [I1],
      /**
       * Columns
       * @see https://tailwindcss.com/docs/columns
       */
      columns: [{
        columns: [kt, "auto", ct, ut, u]
      }],
      /**
       * Break After
       * @see https://tailwindcss.com/docs/break-after
       */
      "break-after": [{
        "break-after": X()
      }],
      /**
       * Break Before
       * @see https://tailwindcss.com/docs/break-before
       */
      "break-before": [{
        "break-before": X()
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
        object: G()
      }],
      /**
       * Overflow
       * @see https://tailwindcss.com/docs/overflow
       */
      overflow: [{
        overflow: W()
      }],
      /**
       * Overflow X
       * @see https://tailwindcss.com/docs/overflow
       */
      "overflow-x": [{
        "overflow-x": W()
      }],
      /**
       * Overflow Y
       * @see https://tailwindcss.com/docs/overflow
       */
      "overflow-y": [{
        "overflow-y": W()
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
        z: [bn, "auto", ut, ct]
      }],
      // ------------------------
      // --- Flexbox and Grid ---
      // ------------------------
      /**
       * Flex Basis
       * @see https://tailwindcss.com/docs/flex-basis
       */
      basis: [{
        basis: [sa, "full", "auto", u, ...h()]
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
        flex: [kt, sa, "auto", "initial", "none", ct]
      }],
      /**
       * Flex Grow
       * @see https://tailwindcss.com/docs/flex-grow
       */
      grow: [{
        grow: ["", kt, ut, ct]
      }],
      /**
       * Flex Shrink
       * @see https://tailwindcss.com/docs/flex-shrink
       */
      shrink: [{
        shrink: ["", kt, ut, ct]
      }],
      /**
       * Order
       * @see https://tailwindcss.com/docs/order
       */
      order: [{
        order: [bn, "first", "last", "none", ut, ct]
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
        "auto-cols": H()
      }],
      /**
       * Grid Auto Rows
       * @see https://tailwindcss.com/docs/grid-auto-rows
       */
      "auto-rows": [{
        "auto-rows": H()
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
        justify: [...Z(), "normal"]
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
        content: ["normal", ...Z()]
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
        "place-content": Z()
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
        w: [u, "screen", ...j()]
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
          ...j()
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
        text: ["base", r, ir, Ra]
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
        font: [i, iy, ty]
      }],
      /**
       * Font Stretch
       * @see https://tailwindcss.com/docs/font-stretch
       */
      "font-stretch": [{
        "font-stretch": ["ultra-condensed", "extra-condensed", "condensed", "semi-condensed", "normal", "semi-expanded", "expanded", "extra-expanded", "ultra-expanded", ac, ct]
      }],
      /**
       * Font Family
       * @see https://tailwindcss.com/docs/font-family
       */
      "font-family": [{
        font: [ay, ey, a]
      }],
      /**
       * Font Feature Settings
       * @see https://tailwindcss.com/docs/font-feature-settings
       */
      "font-features": [{
        "font-features": [ct]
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
        tracking: [s, ut, ct]
      }],
      /**
       * Line Clamp
       * @see https://tailwindcss.com/docs/line-clamp
       */
      "line-clamp": [{
        "line-clamp": [kt, "none", ut, Am]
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
        "list-image": ["none", ut, ct]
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
        list: ["disc", "decimal", "none", ut, ct]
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
        placeholder: Y()
      }],
      /**
       * Text Color
       * @see https://tailwindcss.com/docs/text-color
       */
      "text-color": [{
        text: Y()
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
        decoration: [kt, "from-font", "auto", ut, Ra]
      }],
      /**
       * Text Decoration Color
       * @see https://tailwindcss.com/docs/text-decoration-color
       */
      "text-decoration-color": [{
        decoration: Y()
      }],
      /**
       * Text Underline Offset
       * @see https://tailwindcss.com/docs/text-underline-offset
       */
      "underline-offset": [{
        "underline-offset": [kt, "auto", ut, ct]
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
        tab: [bn, ut, ct]
      }],
      /**
       * Vertical Alignment
       * @see https://tailwindcss.com/docs/vertical-align
       */
      "vertical-align": [{
        align: ["baseline", "top", "middle", "bottom", "text-top", "text-bottom", "sub", "super", ut, ct]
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
        content: ["none", ut, ct]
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
        bg: I()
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
          }, bn, ut, ct],
          radial: ["", ut, ct],
          conic: ["", bn, ut, ct]
        }, ry, ny]
      }],
      /**
       * Background Color
       * @see https://tailwindcss.com/docs/background-color
       */
      "bg-color": [{
        bg: Y()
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
        from: Y()
      }],
      /**
       * Gradient Color Stops Via
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-via": [{
        via: Y()
      }],
      /**
       * Gradient Color Stops To
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-to": [{
        to: Y()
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
        border: Y()
      }],
      /**
       * Border Color Inline
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-x": [{
        "border-x": Y()
      }],
      /**
       * Border Color Block
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-y": [{
        "border-y": Y()
      }],
      /**
       * Border Color Inline Start
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-s": [{
        "border-s": Y()
      }],
      /**
       * Border Color Inline End
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-e": [{
        "border-e": Y()
      }],
      /**
       * Border Color Block Start
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-bs": [{
        "border-bs": Y()
      }],
      /**
       * Border Color Block End
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-be": [{
        "border-be": Y()
      }],
      /**
       * Border Color Top
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-t": [{
        "border-t": Y()
      }],
      /**
       * Border Color Right
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-r": [{
        "border-r": Y()
      }],
      /**
       * Border Color Bottom
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-b": [{
        "border-b": Y()
      }],
      /**
       * Border Color Left
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-l": [{
        "border-l": Y()
      }],
      /**
       * Divide Color
       * @see https://tailwindcss.com/docs/divide-color
       */
      "divide-color": [{
        divide: Y()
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
        "outline-offset": [kt, ut, ct]
      }],
      /**
       * Outline Width
       * @see https://tailwindcss.com/docs/outline-width
       */
      "outline-w": [{
        outline: ["", kt, ir, Ra]
      }],
      /**
       * Outline Color
       * @see https://tailwindcss.com/docs/outline-color
       */
      "outline-color": [{
        outline: Y()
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
          b,
          ji,
          Ai
        ]
      }],
      /**
       * Box Shadow Color
       * @see https://tailwindcss.com/docs/box-shadow#setting-the-shadow-color
       */
      "shadow-color": [{
        shadow: Y()
      }],
      /**
       * Inset Box Shadow
       * @see https://tailwindcss.com/docs/box-shadow#adding-an-inset-shadow
       */
      "inset-shadow": [{
        "inset-shadow": ["none", g, ji, Ai]
      }],
      /**
       * Inset Box Shadow Color
       * @see https://tailwindcss.com/docs/box-shadow#setting-the-inset-shadow-color
       */
      "inset-shadow-color": [{
        "inset-shadow": Y()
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
        ring: Y()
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
        "ring-offset": Y()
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
        "inset-ring": Y()
      }],
      /**
       * Text Shadow
       * @see https://tailwindcss.com/docs/text-shadow
       */
      "text-shadow": [{
        "text-shadow": ["none", y, ji, Ai]
      }],
      /**
       * Text Shadow Color
       * @see https://tailwindcss.com/docs/text-shadow#setting-the-shadow-color
       */
      "text-shadow-color": [{
        "text-shadow": Y()
      }],
      /**
       * Opacity
       * @see https://tailwindcss.com/docs/opacity
       */
      opacity: [{
        opacity: [kt, ut, ct]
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
        "mask-linear-from": Y()
      }],
      "mask-image-linear-to-color": [{
        "mask-linear-to": Y()
      }],
      "mask-image-t-from-pos": [{
        "mask-t-from": bt()
      }],
      "mask-image-t-to-pos": [{
        "mask-t-to": bt()
      }],
      "mask-image-t-from-color": [{
        "mask-t-from": Y()
      }],
      "mask-image-t-to-color": [{
        "mask-t-to": Y()
      }],
      "mask-image-r-from-pos": [{
        "mask-r-from": bt()
      }],
      "mask-image-r-to-pos": [{
        "mask-r-to": bt()
      }],
      "mask-image-r-from-color": [{
        "mask-r-from": Y()
      }],
      "mask-image-r-to-color": [{
        "mask-r-to": Y()
      }],
      "mask-image-b-from-pos": [{
        "mask-b-from": bt()
      }],
      "mask-image-b-to-pos": [{
        "mask-b-to": bt()
      }],
      "mask-image-b-from-color": [{
        "mask-b-from": Y()
      }],
      "mask-image-b-to-color": [{
        "mask-b-to": Y()
      }],
      "mask-image-l-from-pos": [{
        "mask-l-from": bt()
      }],
      "mask-image-l-to-pos": [{
        "mask-l-to": bt()
      }],
      "mask-image-l-from-color": [{
        "mask-l-from": Y()
      }],
      "mask-image-l-to-color": [{
        "mask-l-to": Y()
      }],
      "mask-image-x-from-pos": [{
        "mask-x-from": bt()
      }],
      "mask-image-x-to-pos": [{
        "mask-x-to": bt()
      }],
      "mask-image-x-from-color": [{
        "mask-x-from": Y()
      }],
      "mask-image-x-to-color": [{
        "mask-x-to": Y()
      }],
      "mask-image-y-from-pos": [{
        "mask-y-from": bt()
      }],
      "mask-image-y-to-pos": [{
        "mask-y-to": bt()
      }],
      "mask-image-y-from-color": [{
        "mask-y-from": Y()
      }],
      "mask-image-y-to-color": [{
        "mask-y-to": Y()
      }],
      "mask-image-radial": [{
        "mask-radial": [ut, ct]
      }],
      "mask-image-radial-from-pos": [{
        "mask-radial-from": bt()
      }],
      "mask-image-radial-to-pos": [{
        "mask-radial-to": bt()
      }],
      "mask-image-radial-from-color": [{
        "mask-radial-from": Y()
      }],
      "mask-image-radial-to-color": [{
        "mask-radial-to": Y()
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
        "mask-radial-at": K()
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
        "mask-conic-from": Y()
      }],
      "mask-image-conic-to-color": [{
        "mask-conic-to": Y()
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
        mask: I()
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
        mask: ["none", ut, ct]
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
          ct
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
        brightness: [kt, ut, ct]
      }],
      /**
       * Contrast
       * @see https://tailwindcss.com/docs/contrast
       */
      contrast: [{
        contrast: [kt, ut, ct]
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
          ji,
          Ai
        ]
      }],
      /**
       * Drop Shadow Color
       * @see https://tailwindcss.com/docs/filter-drop-shadow#setting-the-shadow-color
       */
      "drop-shadow-color": [{
        "drop-shadow": Y()
      }],
      /**
       * Grayscale
       * @see https://tailwindcss.com/docs/grayscale
       */
      grayscale: [{
        grayscale: ["", kt, ut, ct]
      }],
      /**
       * Hue Rotate
       * @see https://tailwindcss.com/docs/hue-rotate
       */
      "hue-rotate": [{
        "hue-rotate": [kt, ut, ct]
      }],
      /**
       * Invert
       * @see https://tailwindcss.com/docs/invert
       */
      invert: [{
        invert: ["", kt, ut, ct]
      }],
      /**
       * Saturate
       * @see https://tailwindcss.com/docs/saturate
       */
      saturate: [{
        saturate: [kt, ut, ct]
      }],
      /**
       * Sepia
       * @see https://tailwindcss.com/docs/sepia
       */
      sepia: [{
        sepia: ["", kt, ut, ct]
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
          ct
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
        "backdrop-brightness": [kt, ut, ct]
      }],
      /**
       * Backdrop Contrast
       * @see https://tailwindcss.com/docs/backdrop-contrast
       */
      "backdrop-contrast": [{
        "backdrop-contrast": [kt, ut, ct]
      }],
      /**
       * Backdrop Grayscale
       * @see https://tailwindcss.com/docs/backdrop-grayscale
       */
      "backdrop-grayscale": [{
        "backdrop-grayscale": ["", kt, ut, ct]
      }],
      /**
       * Backdrop Hue Rotate
       * @see https://tailwindcss.com/docs/backdrop-hue-rotate
       */
      "backdrop-hue-rotate": [{
        "backdrop-hue-rotate": [kt, ut, ct]
      }],
      /**
       * Backdrop Invert
       * @see https://tailwindcss.com/docs/backdrop-invert
       */
      "backdrop-invert": [{
        "backdrop-invert": ["", kt, ut, ct]
      }],
      /**
       * Backdrop Opacity
       * @see https://tailwindcss.com/docs/backdrop-opacity
       */
      "backdrop-opacity": [{
        "backdrop-opacity": [kt, ut, ct]
      }],
      /**
       * Backdrop Saturate
       * @see https://tailwindcss.com/docs/backdrop-saturate
       */
      "backdrop-saturate": [{
        "backdrop-saturate": [kt, ut, ct]
      }],
      /**
       * Backdrop Sepia
       * @see https://tailwindcss.com/docs/backdrop-sepia
       */
      "backdrop-sepia": [{
        "backdrop-sepia": ["", kt, ut, ct]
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
        transition: ["", "all", "colors", "opacity", "shadow", "transform", "none", ut, ct]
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
        duration: [kt, "initial", ut, ct]
      }],
      /**
       * Transition Timing Function
       * @see https://tailwindcss.com/docs/transition-timing-function
       */
      ease: [{
        ease: ["linear", "initial", U, ut, ct]
      }],
      /**
       * Transition Delay
       * @see https://tailwindcss.com/docs/transition-delay
       */
      delay: [{
        delay: [kt, ut, ct]
      }],
      /**
       * Animation
       * @see https://tailwindcss.com/docs/animation
       */
      animate: [{
        animate: ["none", E, ut, ct]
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
        perspective: [T, ut, ct]
      }],
      /**
       * Perspective Origin
       * @see https://tailwindcss.com/docs/perspective-origin
       */
      "perspective-origin": [{
        "perspective-origin": G()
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
        transform: [ut, ct, "", "none", "gpu", "cpu"]
      }],
      /**
       * Transform Origin
       * @see https://tailwindcss.com/docs/transform-origin
       */
      "transform-origin": [{
        origin: G()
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
        zoom: [bn, ut, ct]
      }],
      // ---------------------
      // --- Interactivity ---
      // ---------------------
      /**
       * Accent Color
       * @see https://tailwindcss.com/docs/accent-color
       */
      accent: [{
        accent: Y()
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
        caret: Y()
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
        cursor: ["auto", "default", "pointer", "wait", "text", "move", "help", "not-allowed", "none", "context-menu", "progress", "cell", "crosshair", "vertical-text", "alias", "copy", "no-drop", "grab", "grabbing", "all-scroll", "col-resize", "row-resize", "n-resize", "e-resize", "s-resize", "w-resize", "ne-resize", "nw-resize", "se-resize", "sw-resize", "ew-resize", "ns-resize", "nesw-resize", "nwse-resize", "zoom-in", "zoom-out", ut, ct]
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
        "scrollbar-thumb": Y()
      }],
      /**
       * Scrollbar Track Color
       * @see https://tailwindcss.com/docs/scrollbar-color
       */
      "scrollbar-track-color": [{
        "scrollbar-track": Y()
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
        "will-change": ["auto", "scroll", "contents", "transform", ut, ct]
      }],
      // -----------
      // --- SVG ---
      // -----------
      /**
       * Fill
       * @see https://tailwindcss.com/docs/fill
       */
      fill: [{
        fill: ["none", ...Y()]
      }],
      /**
       * Stroke Width
       * @see https://tailwindcss.com/docs/stroke-width
       */
      "stroke-w": [{
        stroke: [kt, ir, Ra, Am]
      }],
      /**
       * Stroke
       * @see https://tailwindcss.com/docs/stroke
       */
      stroke: [{
        stroke: ["none", ...Y()]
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
}, cy = /* @__PURE__ */ L1(oy);
function Mt(...n) {
  return cy(Zp(n));
}
function uy(n, a, r) {
  return n.filter((i, s) => s !== a && (i.start + i.end) / 2 < r).length;
}
function dy(n, a, r, i) {
  const s = n.map(() => 0), c = n[a];
  if (!c) return s;
  const d = n[a + 1], u = n[a - 1], p = c.end - c.start + (d ? d.start - c.end : u ? c.start - u.end : 0);
  return n.forEach((v, b) => {
    a < r && b > a && b <= r ? s[b] = -p : r < a && b >= r && b < a && (s[b] = p);
  }), s[a] = Math.min(Math.max(i, n[0].start - c.start), n[n.length - 1].end - c.end), s;
}
const Rm = ["transform", "transition", "zIndex", "filter", "pointerEvents", "position"];
function fy(n, a) {
  for (let r = n.parentElement; r; r = r.parentElement) {
    const i = getComputedStyle(r)[a === "x" ? "overflowX" : "overflowY"];
    if ((i === "auto" || i === "scroll") && (a === "x" ? r.scrollWidth > r.clientWidth : r.scrollHeight > r.clientHeight)) return r;
  }
  return null;
}
function my(n, a, r, i) {
  const s = n[a] ? fy(n[a], r) : null, c = () => s ? r === "x" ? s.scrollLeft : s.scrollTop : 0, d = (C) => (r === "x" ? C.clientX : C.clientY) + c(), u = d(i), p = c(), v = n.map((C) => {
    const U = C.getBoundingClientRect();
    return r === "x" ? { start: U.left + p, end: U.right + p } : { start: U.top + p, end: U.bottom + p };
  }), b = n.map((C) => Rm.map((U) => C.style[U])), g = typeof matchMedia == "function" && matchMedia("(prefers-reduced-motion: reduce)").matches, y = r === "x" ? "translateX" : "translateY";
  let k = !1;
  const N = { to: a };
  n.forEach((C, U) => {
    if (C.style.pointerEvents = "none", U !== a) {
      g || (C.style.transition = "transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)");
      return;
    }
    getComputedStyle(C).position === "static" && (C.style.position = "relative"), C.style.zIndex = "30", C.style.filter = "drop-shadow(0 6px 10px rgba(0, 0, 0, 0.45))";
  });
  const T = (C, U) => {
    N.to = C, dy(v, a, C, U).forEach((E, X) => {
      n[X].style.transform = E ? `${y}(${E}px)` : "";
    });
  };
  return {
    from: a,
    get to() {
      return N.to;
    },
    slot: (C) => uy(v, a, d(C)),
    apply: (C, U) => {
      k || T(C, d(U) - u);
    },
    rest: () => {
      k || T(a, 0);
    },
    end: () => {
      k || (k = !0, n.forEach((C, U) => Rm.forEach((E, X) => {
        C.style[E] = b[U][X];
      })));
    }
  };
}
const py = 5;
let lc = !1;
function hy(n, a) {
  if (n.button !== 0 || lc) return;
  const r = { clientX: n.clientX, clientY: n.clientY }, i = n.currentTarget, s = n.pointerId;
  let c = null, d, u = !1;
  const p = { cursor: document.body.style.cursor, userSelect: document.body.style.userSelect }, v = (N) => {
    if (u) return;
    u = !0, window.removeEventListener("pointermove", b), window.removeEventListener("pointerup", g), window.removeEventListener("pointercancel", y), window.removeEventListener("keydown", k, !0), window.removeEventListener("blur", y), i.removeEventListener("lostpointercapture", y);
    try {
      i.releasePointerCapture(s);
    } catch {
    }
    if (!c) return;
    lc = !1, document.body.style.cursor = p.cursor, document.body.style.userSelect = p.userSelect, c.end();
    const T = (C) => C.stopPropagation();
    window.addEventListener("click", T, { capture: !0, once: !0 }), setTimeout(() => window.removeEventListener("click", T, !0), 0), d?.(), a.onEnd(N, c);
  }, b = (N) => {
    if (!c) {
      if (Math.hypot(N.clientX - r.clientX, N.clientY - r.clientY) < py) return;
      const T = a.items();
      c = my(T, a.from(T), a.axis, r), lc = !0, document.body.style.cursor = "grabbing", document.body.style.userSelect = "none";
      try {
        i.setPointerCapture(s);
      } catch {
      }
      i.addEventListener("lostpointercapture", y);
      const C = a.onStart?.();
      d = typeof C == "function" ? C : void 0;
    }
    a.onMove(N, c);
  }, g = () => v(!0), y = () => v(!1), k = (N) => {
    N.key === "Escape" && (N.stopPropagation(), v(!1));
  };
  window.addEventListener("pointermove", b), window.addEventListener("pointerup", g), window.addEventListener("pointercancel", y), window.addEventListener("keydown", k, !0), window.addEventListener("blur", y);
}
const oh = typeof navigator < "u" && /Mac/i.test(navigator.platform), ls = {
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
for (let n = 1; n <= 12; n++) ls[`f${n}`] = `F${n}`;
const gy = Object.fromEntries(Object.entries(ls).map(([n, a]) => [a, n])), by = {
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
function vy(n) {
  const a = /^Key([A-Z])$/.exec(n) ?? /^Digit(\d)$/.exec(n);
  return a ? a[1].toLowerCase() : gy[n];
}
const Dm = /* @__PURE__ */ new Map();
function ch(n, a = oh) {
  const r = `${a}|${n}`, i = Dm.get(r);
  if (i) return i;
  const s = { cmd: !1, ctrl: !1, shift: !1, alt: !1, code: "" };
  for (const c of n.split("+"))
    if (c === "mod")
      a ? s.cmd = !0 : (s.ctrl = !0, s.shift = !0);
    else if (c === "cmd" || c === "ctrl" || c === "shift" || c === "alt") s[c] = !0;
    else if (/^[a-z]$/.test(c))
      s.code = `Key${c.toUpperCase()}`, s.letter = c;
    else if (/^[0-9]$/.test(c)) s.code = `Digit${c}`;
    else if (ls[c]) s.code = ls[c];
    else throw new Error(`unknown key "${c}" in "${n}"`);
  if (!s.code) throw new Error(`no key in "${n}"`);
  return Dm.set(r, s), s;
}
new Set(["cmd+q", "cmd+h", "cmd+alt+h", "cmd+m", "cmd+ctrl+f", "cmd+z", "cmd+shift+z", "cmd+x", "cmd+c", "cmd+v", "cmd+a"].map((n) => {
  const a = ch(n, !0);
  return [a.cmd && "cmd", a.ctrl && "ctrl", a.alt && "alt", a.shift && "shift", a.code].filter(Boolean).join("+");
}));
function yy(n, a = oh) {
  const r = ch(n, a), i = xy(vy(r.code) ?? "");
  return a ? `${r.ctrl ? "⌃" : ""}${r.alt ? "⌥" : ""}${r.shift ? "⇧" : ""}${r.cmd ? "⌘" : ""}${i}` : [r.ctrl && "Ctrl", r.alt && "Alt", r.shift && "Shift", i].filter(Boolean).join("+");
}
const xy = (n) => by[n] ?? n.toUpperCase(), Bm = (n) => typeof n == "boolean" ? `${n}` : n === 0 ? "0" : n, Hm = Zp, fs = (n, a) => (r) => {
  var i;
  if (a?.variants == null) return Hm(n, r?.class, r?.className);
  const { variants: s, defaultVariants: c } = a, d = Object.keys(s).map((v) => {
    const b = r?.[v], g = c?.[v];
    if (b === null) return null;
    const y = Bm(b) || Bm(g);
    return s[v][y];
  }), u = r && Object.entries(r).reduce((v, b) => {
    let [g, y] = b;
    return y === void 0 || (v[g] = y), v;
  }, {}), p = a == null || (i = a.compoundVariants) === null || i === void 0 ? void 0 : i.reduce((v, b) => {
    let { class: g, className: y, ...k } = b;
    return Object.entries(k).every((N) => {
      let [T, C] = N;
      return Array.isArray(C) ? C.includes({
        ...c,
        ...u
      }[T]) : {
        ...c,
        ...u
      }[T] === C;
    }) ? [
      ...v,
      g,
      y
    ] : v;
  }, []);
  return Hm(n, d, p, r?.class, r?.className);
}, wy = fs(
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
), _y = fs(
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
function ky({ className: n, ...a } = {}) {
  return Mt(_y(a), n);
}
const uh = "shrink-0 cursor-pointer rounded-ui bg-transparent px-[0.2rem] py-[0.1rem] text-[0.8rem] leading-none text-subtext-0 [font-family:inherit] [border:none] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-accent", Er = "cursor-pointer rounded-ui bg-transparent text-subtext-0 [border:0] [font-family:inherit] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg disabled:cursor-not-allowed disabled:opacity-40", Sy = fs(`${Er} shrink-0 focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:-2px]`, {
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
function Ey({ className: n, ...a } = {}) {
  return Mt(Sy(a), n);
}
const Nr = "overflow-hidden rounded-ui bg-surface-1 py-[0.3rem] shadow-[0_8px_24px_rgba(0,0,0,0.45)]", zc = fs(
  "pane-context-menu__item block w-full cursor-pointer bg-transparent px-[0.9rem] py-[0.45rem] text-left text-[0.82rem] [border:none] [font-family:inherit] [transition:background_0.1s_ease] hover:bg-surface-0 disabled:cursor-not-allowed disabled:bg-transparent disabled:opacity-40",
  { variants: { danger: { true: "text-red", false: "text-fg" } }, defaultVariants: { danger: !1 } }
), Ny = "my-1 h-px bg-overlay-0";
function zy({ size: n = 14, className: a }) {
  return /* @__PURE__ */ B.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true", children: [
    /* @__PURE__ */ B.jsx("circle", { cx: "3.5", cy: "8", r: "1.1" }),
    /* @__PURE__ */ B.jsx("circle", { cx: "8", cy: "8", r: "1.1" }),
    /* @__PURE__ */ B.jsx("circle", { cx: "12.5", cy: "8", r: "1.1" })
  ] });
}
function Ty({ size: n = 16, className: a }) {
  return /* @__PURE__ */ B.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ B.jsx("path", { d: "M6.6 1.8h2.8l.4 1.6 1.1.6 1.5-.6 1.4 2.4-1.2 1.1v1.3l1.2 1.1-1.4 2.4-1.5-.6-1.1.6-.4 1.6H6.6l-.4-1.6-1.1-.6-1.5.6-1.4-2.4 1.2-1.1V7.3L2.2 6.2l1.4-2.4 1.5.6 1.1-.6z" }),
    /* @__PURE__ */ B.jsx("circle", { cx: "8", cy: "8", r: "2" })
  ] });
}
function Cy({ size: n = 14, className: a }) {
  return /* @__PURE__ */ B.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ B.jsx("path", { d: "M3.5 3.5l9 9M12.5 3.5l-9 9" }) });
}
function dh({ size: n = 14, className: a }) {
  return /* @__PURE__ */ B.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ B.jsx("path", { d: "M8 2.5v11M2.5 8h11" }) });
}
function My({ size: n = 14, className: a }) {
  return /* @__PURE__ */ B.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ B.jsx("rect", { x: "5.5", y: "5.5", width: "8", height: "8", rx: "1.5" }),
    /* @__PURE__ */ B.jsx("path", { d: "M10.5 3.5V3A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" })
  ] });
}
function Ay({ size: n = 14, className: a }) {
  return /* @__PURE__ */ B.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ B.jsx("path", { d: "M3 8.5l3.2 3.2L13 4.5" }) });
}
const Um = {
  connected: "host-state--connected bg-accent",
  connecting: "host-state--connecting animate-host-pulse bg-yellow",
  error: "host-state--error bg-red",
  disabled: "host-state--disabled bg-subtext-0"
};
function jy({ state: n, error: a }) {
  return /* @__PURE__ */ B.jsx(
    "span",
    {
      className: Mt("host-state inline-block h-2 w-2 shrink-0 rounded-[50%]", Um[n] ?? Um.disabled),
      title: n === "error" && a ? a : n
    }
  );
}
function Oy({ title: n, onClose: a, children: r, testId: i }) {
  return Sr(
    /* @__PURE__ */ B.jsx(
      "div",
      {
        className: "fixed inset-0 z-[2100] flex items-center justify-center bg-[rgba(0,0,0,0.55)]",
        onMouseDown: (s) => {
          s.target === s.currentTarget && a();
        },
        onKeyDown: (s) => {
          s.key === "Escape" && a();
        },
        children: /* @__PURE__ */ B.jsxs(
          "div",
          {
            className: "grid max-h-[85vh] w-[min(30rem,92vw)] gap-[0.6rem] overflow-y-auto rounded-ui bg-panel-bg p-4 shadow-[0_8px_32px_rgba(0,0,0,0.5)]",
            role: "dialog",
            "aria-modal": "true",
            "aria-label": n,
            "data-testid": i,
            children: [
              /* @__PURE__ */ B.jsx("h2", { className: "m-0 text-[0.9rem] font-semibold text-fg", children: n }),
              r
            ]
          }
        )
      }
    ),
    document.body
  );
}
const Ry = ["claude", "codex", "pi", "omp"].map((n) => ({ value: n, label: n })), fh = "rounded-ui bg-surface-1 px-2 py-1 text-inherit [border:0] [font:inherit]", Dy = "Another view holds this terminal's input. Take control of the terminal to answer these.";
function By(n) {
  return [n.projectId ? `in ${n.projectName ?? "a Project that is gone"}` : void 0, n.agent, n.model, n.effort ? `effort ${n.effort}` : void 0, n.worktree ? "own worktree" : void 0].filter(Boolean).join(" · ");
}
function Hy(n) {
  return [n.fromProvider, n.fromLabel && `“${n.fromLabel}”`].filter(Boolean).join(" ") || "another session";
}
const Uy = { telegram: "Telegram", slack: "Slack", schedule: "Schedule", github: "GitHub", linear: "Linear", fake: "Test source" };
function qy(n) {
  return [Uy[n.source] ?? n.source, n.senderName].filter(Boolean).join(" · ");
}
function Ly(n) {
  return n.task.trim().split(`
`)[0] || "Task";
}
function Gy(n) {
  return n.flatMap((a) => a.items.filter((r) => r.state === "pending").map((r) => ({ card: a, item: r })));
}
function Yy({ card: n, item: a, canAct: r, back: i, run: s, here: c }) {
  const d = n.efforts ?? {}, [u, p] = D.useState(a.agent), [v, b] = D.useState(a.model ?? ""), [g, y] = D.useState(a.effort ?? ""), [k, N] = D.useState(a.worktree);
  return /* @__PURE__ */ B.jsxs("div", { className: "grid gap-2 text-[0.8rem]", "data-testid": "native-cli-suggestion-details", children: [
    /* @__PURE__ */ B.jsx("div", { className: "max-h-48 overflow-y-auto whitespace-pre-wrap rounded-ui bg-surface-0 p-2", "data-testid": "native-cli-suggestion-task", children: a.task }),
    /* @__PURE__ */ B.jsxs("div", { className: "flex flex-wrap items-center gap-2", "data-testid": "native-cli-suggestion-options-form", children: [
      /* @__PURE__ */ B.jsxs("label", { className: "flex items-center gap-1", children: [
        "Agent",
        /* @__PURE__ */ B.jsx(Hc, { value: u, ariaLabel: "Agent", testId: "native-cli-suggestion-agent", onChange: p, options: Ry })
      ] }),
      /* @__PURE__ */ B.jsxs("label", { className: "flex items-center gap-1", children: [
        "Model",
        /* @__PURE__ */ B.jsx("input", { type: "text", value: v, placeholder: "the agent's default", "aria-label": "Model", "data-testid": "native-cli-suggestion-model", onChange: (T) => b(T.target.value), className: Mt(fh, "w-40") })
      ] }),
      d[u] ? /* @__PURE__ */ B.jsxs("label", { className: "flex items-center gap-1", children: [
        "Effort",
        /* @__PURE__ */ B.jsx(
          Hc,
          {
            value: d[u].includes(g) ? g : "",
            ariaLabel: "Effort",
            testId: "native-cli-suggestion-effort",
            onChange: y,
            options: [{ value: "", label: "the agent's default" }, ...d[u].map((T) => ({ value: T, label: T }))]
          }
        )
      ] }) : /* @__PURE__ */ B.jsxs("span", { className: "text-subtext-0", "data-testid": "native-cli-suggestion-no-effort", children: [
        u,
        " has no effort setting"
      ] }),
      /* @__PURE__ */ B.jsxs("label", { className: "flex items-center gap-1", children: [
        /* @__PURE__ */ B.jsx("input", { type: "checkbox", checked: k, "aria-label": "Own git worktree", "data-testid": "native-cli-suggestion-worktree", onChange: (T) => N(T.target.checked) }),
        "Own worktree"
      ] })
    ] }),
    /* @__PURE__ */ B.jsxs("div", { className: "flex justify-end gap-2", children: [
      /* @__PURE__ */ B.jsx("button", { type: "button", "data-testid": "native-cli-suggestion-back", onClick: i, className: be({ size: "sm" }), children: "Back" }),
      c && /* @__PURE__ */ B.jsx("button", { type: "button", disabled: !r, "data-testid": "native-cli-suggestion-here", onClick: c, className: be({ size: "sm" }), children: "Do it here" }),
      /* @__PURE__ */ B.jsx("button", { type: "button", disabled: !r, "data-testid": "native-cli-suggestion-cancel", onClick: () => s({ action: "dismiss" }), className: be({ size: "sm" }), children: "Cancel" }),
      /* @__PURE__ */ B.jsx("button", { type: "button", disabled: !r, "data-testid": "native-cli-suggestion-approve", onClick: () => s({ action: "start", agent: u, model: v.trim(), effort: d[u]?.includes(g) ? g : "", worktree: k }), className: be({ size: "sm", variant: "soft" }), children: "Approve" })
    ] })
  ] });
}
function Ky({ posts: n, canAct: a, act: r }) {
  const [i, s] = D.useState(!1), [c, d] = D.useState(""), [u, p] = D.useState({}), v = !a || i, b = async (g) => {
    s(!0), d("");
    try {
      const y = await r(g);
      if (y.outcome === "refused") d(y.reason || "Perch refused");
      else if ("postId" in g) {
        const k = g.postId;
        p((N) => {
          const T = { ...N };
          return delete T[k], T;
        });
      }
    } finally {
      s(!1);
    }
  };
  return /* @__PURE__ */ B.jsxs("section", { "aria-label": "Replies waiting to be posted", className: "grid gap-1", "data-testid": "native-cli-outbox", children: [
    /* @__PURE__ */ B.jsx("h3", { className: "m-0 text-[0.8rem] font-semibold text-subtext-0", children: "Replies waiting to be posted" }),
    /* @__PURE__ */ B.jsx("ul", { className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0", children: n.map((g) => {
      const y = u[g.id];
      return /* @__PURE__ */ B.jsxs("li", { className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]", "data-testid": "native-cli-outbox-post", "data-post": g.id, children: [
        /* @__PURE__ */ B.jsxs("div", { className: "flex items-center gap-2", children: [
          /* @__PURE__ */ B.jsxs("span", { className: "min-w-0 flex-1 truncate text-subtext-0", "data-testid": "native-cli-outbox-to", children: [
            g.kind === "report" ? "Report to " : "Reply to ",
            qy(g)
          ] }),
          /* @__PURE__ */ B.jsx("button", { type: "button", disabled: v, "data-testid": "native-cli-outbox-post-button", onClick: () => void b(y === void 0 ? { action: "post", postId: g.id } : { action: "post", postId: g.id, text: y }), className: be({ size: "sm", variant: "soft" }), children: "Post" }),
          /* @__PURE__ */ B.jsx("button", { type: "button", disabled: v || y !== void 0, "data-testid": "native-cli-outbox-edit", onClick: () => p((k) => ({ ...k, [g.id]: g.text })), className: be({ size: "sm" }), children: "Edit" }),
          /* @__PURE__ */ B.jsx("button", { type: "button", disabled: v, "data-testid": "native-cli-outbox-discard", onClick: () => void b({ action: "discard_post", postId: g.id }), className: be({ size: "sm" }), children: "Discard" })
        ] }),
        y === void 0 ? /* @__PURE__ */ B.jsx("p", { className: "m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]", "data-testid": "native-cli-outbox-text", children: g.text }) : /* @__PURE__ */ B.jsx("textarea", { "aria-label": "Reply text", "data-testid": "native-cli-outbox-editor", value: y, rows: 4, onChange: (k) => p((N) => ({ ...N, [g.id]: k.target.value })), className: Mt(fh, "w-full resize-y") }),
        g.file && /* @__PURE__ */ B.jsxs("span", { className: "text-subtext-0", children: [
          "File: ",
          /* @__PURE__ */ B.jsx("code", { children: g.file })
        ] })
      ] }, g.id);
    }) }),
    c && /* @__PURE__ */ B.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-outbox-note", children: c })
  ] });
}
function Vy({ held: n, canAct: a, act: r, onOpen: i }) {
  const [s, c] = D.useState(!1), [d, u] = D.useState(""), p = !a || s, v = async (b) => {
    c(!0), u("");
    try {
      const g = await r(b);
      g.outcome === "refused" && u(g.reason || "Perch refused");
    } finally {
      c(!1);
    }
  };
  return /* @__PURE__ */ B.jsxs("section", { "aria-label": "Messages waiting for you", className: "grid gap-1", "data-testid": "native-cli-inbound", children: [
    /* @__PURE__ */ B.jsx("h3", { className: "m-0 text-[0.8rem] font-semibold text-subtext-0", children: "Messages waiting for you" }),
    /* @__PURE__ */ B.jsx("ul", { className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0", children: n.map((b) => /* @__PURE__ */ B.jsxs("li", { className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]", "data-testid": "native-cli-held", "data-held": b.id, children: [
      /* @__PURE__ */ B.jsxs("div", { className: "flex items-center gap-2", children: [
        /* @__PURE__ */ B.jsx("span", { className: "min-w-0 flex-1 truncate text-subtext-0", "data-testid": "native-cli-held-from", children: Hy(b) }),
        /* @__PURE__ */ B.jsx("button", { type: "button", "data-testid": "native-cli-held-open", onClick: () => i(b.fromSessionId), className: be({ size: "sm" }), children: "Open" }),
        /* @__PURE__ */ B.jsx("button", { type: "button", disabled: p, "data-testid": "native-cli-held-deliver", onClick: () => void v({ action: "deliver", messageId: b.id }), className: be({ size: "sm", variant: "soft" }), children: "Deliver" }),
        /* @__PURE__ */ B.jsx("button", { type: "button", disabled: p, "data-testid": "native-cli-held-discard", onClick: () => void v({ action: "discard", messageId: b.id }), className: be({ size: "sm" }), children: "Discard" })
      ] }),
      /* @__PURE__ */ B.jsxs("p", { className: "m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]", "data-testid": "native-cli-held-text", children: [
        b.text,
        b.truncated ? " …" : ""
      ] })
    ] }, b.id)) }),
    d && /* @__PURE__ */ B.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-inbound-note", children: d }),
    n.length > 1 && /* @__PURE__ */ B.jsxs("div", { className: "flex justify-end gap-2", children: [
      /* @__PURE__ */ B.jsx("button", { type: "button", disabled: p, "data-testid": "native-cli-held-discard-all", onClick: () => void v({ action: "discard_all" }), className: be({ size: "sm" }), children: "Discard all" }),
      /* @__PURE__ */ B.jsxs("button", { type: "button", disabled: p, "data-testid": "native-cli-held-deliver-all", onClick: () => void v({ action: "deliver_all" }), className: be({ size: "sm", variant: "soft" }), children: [
        "Deliver all (",
        n.length,
        ")"
      ] })
    ] })
  ] });
}
function Qy({ cards: n, canAct: a, onAct: r, onClose: i, inbound: s, onSendHere: c }) {
  const [d, u] = D.useState(!1), [p, v] = D.useState({}), [b, g] = D.useState(null), y = D.useRef([]), k = Gy(n), N = k.find((w) => w.item.id === b), T = s?.state.held ?? [], C = (s?.state.posts ?? []).filter((w) => w.state === "held"), U = k.length + T.length + C.length;
  ht(() => {
    U || i();
  }, [U, i]);
  const E = !a || d, X = (w, h) => {
    const x = h.outcome === "started" || h.outcome === "dismissed" || h.outcome === "handed";
    v((z) => ({ ...z, [w]: x ? "" : h.reason || (h.outcome === "partial" ? "Some tasks were not started" : "Perch refused") }));
  }, K = async (w, h, x) => {
    u(!0);
    try {
      X(w, await r(h, x));
    } finally {
      u(!1);
    }
  }, G = async (w) => {
    u(!0);
    try {
      let h = "";
      for (const x of new Set(k.map((z) => z.card))) {
        const z = await r(x.id, w);
        !(z.outcome === "started" || z.outcome === "dismissed" || z.outcome === "handed") && !h && (h = z.reason || "Perch refused");
      }
      v((x) => ({ ...x, all: h }));
    } finally {
      u(!1);
    }
  }, W = async (w, h) => {
    if (c) {
      u(!0);
      try {
        const x = await c(h.task);
        x.ok ? X(h.id, await r(w, { action: "handed", suggestionId: h.id })) : v((z) => ({ ...z, [h.id]: x.reason || "The message was not sent" }));
      } finally {
        u(!1);
      }
    }
  };
  return /* @__PURE__ */ B.jsxs(Xh, { title: N ? "Pending decision" : `Pending decisions (${U})`, onClose: i, testId: "terminal-decisions", children: [
    !a && /* @__PURE__ */ B.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-lease", children: Dy }),
    N ? /* @__PURE__ */ B.jsxs(B.Fragment, { children: [
      p[N.item.id] && /* @__PURE__ */ B.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: p[N.item.id] }),
      /* @__PURE__ */ B.jsx(
        Yy,
        {
          card: N.card,
          item: N.item,
          canAct: !E,
          back: () => g(null),
          run: (w) => void K(N.item.id, N.card.id, { ...w, suggestionId: N.item.id }),
          here: c ? () => void W(N.card.id, N.item) : void 0
        },
        N.item.id
      )
    ] }) : /* @__PURE__ */ B.jsxs(B.Fragment, { children: [
      k.length > 0 && /* @__PURE__ */ B.jsxs(B.Fragment, { children: [
        /* @__PURE__ */ B.jsx("ul", { className: "m-0 grid max-h-[50vh] list-none gap-1 overflow-y-auto p-0", "aria-label": "Pending decisions", children: k.map(({ card: w, item: h }, x) => /* @__PURE__ */ B.jsxs(
          "li",
          {
            ref: (z) => {
              y.current[x] = z;
            },
            tabIndex: 0,
            autoFocus: x === 0,
            "data-testid": "native-cli-suggestion",
            "data-suggestion": h.id,
            className: "flex items-center gap-2 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem] focus-visible:outline focus-visible:outline-1 focus-visible:outline-fg",
            onKeyDown: (z) => {
              z.nativeEvent.isComposing || (z.key === "Enter" && z.target === z.currentTarget && !E ? (z.preventDefault(), K(h.id, w.id, { action: "start", suggestionId: h.id })) : z.key === "ArrowDown" ? (z.preventDefault(), y.current[x + 1]?.focus()) : z.key === "ArrowUp" && (z.preventDefault(), y.current[x - 1]?.focus()));
            },
            children: [
              /* @__PURE__ */ B.jsxs("button", { type: "button", title: h.task, "data-testid": "native-cli-suggestion-open", onClick: () => g(h.id), className: "grid min-w-0 flex-1 gap-0.5 text-left text-inherit [background:none] [border:0] [font:inherit]", children: [
                /* @__PURE__ */ B.jsx("span", { className: "truncate", "data-testid": "native-cli-suggestion-name", children: Ly(h) }),
                p[h.id] ? /* @__PURE__ */ B.jsx("span", { className: "truncate text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: p[h.id] }) : /* @__PURE__ */ B.jsx("span", { className: "truncate text-subtext-0", "data-testid": "native-cli-suggestion-options", children: By(h) })
              ] }),
              /* @__PURE__ */ B.jsx("button", { type: "button", disabled: E, "data-testid": "native-cli-suggestion-approve", onClick: () => void K(h.id, w.id, { action: "start", suggestionId: h.id }), className: be({ size: "sm", variant: "soft" }), children: "Approve" }),
              /* @__PURE__ */ B.jsx("button", { type: "button", disabled: E, "data-testid": "native-cli-suggestion-cancel", onClick: () => void K(h.id, w.id, { action: "dismiss", suggestionId: h.id }), className: be({ size: "sm" }), children: "Cancel" })
            ]
          },
          h.id
        )) }),
        p.all && /* @__PURE__ */ B.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: p.all }),
        /* @__PURE__ */ B.jsxs("div", { className: "flex justify-end gap-2", children: [
          /* @__PURE__ */ B.jsx("button", { type: "button", disabled: E, "data-testid": "native-cli-suggestion-cancel-all", onClick: () => void G({ action: "dismiss" }), className: be({ size: "sm" }), children: "Cancel all" }),
          /* @__PURE__ */ B.jsx("button", { type: "button", disabled: E, "data-testid": "native-cli-suggestion-approve-all", onClick: () => void G({ action: "start_all" }), className: be({ size: "sm", variant: "soft" }), children: "Approve all" })
        ] })
      ] }),
      s && C.length > 0 && /* @__PURE__ */ B.jsx(Ky, { posts: C, canAct: a, act: s.act }),
      s && T.length > 0 && /* @__PURE__ */ B.jsx(Vy, { held: T, canAct: a, act: s.act, onOpen: s.onOpen })
    ] })
  ] });
}
const mh = 200, ph = 20, Xy = 20, Zy = ["info", "success", "warning", "error"], Jy = ["todo", "doing", "done", "failed"], Se = (n) => typeof n == "string" ? n : typeof n == "number" || typeof n == "boolean" ? String(n) : void 0, $y = (n) => {
  try {
    const a = Number(n);
    return Number.isFinite(a) ? a : 0;
  } catch {
    return 0;
  }
}, rc = (n) => Zy.includes(n) ? n : void 0, ic = (n) => Array.isArray(n) && n.length <= mh && n.every((a) => a && typeof a == "object" && !Array.isArray(a)) ? n : null;
function Wy(n) {
  if (!n || typeof n != "object") return null;
  const a = n;
  switch (a.type) {
    case "callout": {
      const r = Se(a.text);
      return r === void 0 ? null : { type: "callout", tone: rc(a.tone) ?? "info", text: r, ...Se(a.title) ? { title: Se(a.title) } : {} };
    }
    case "stats": {
      const r = ic(a.items);
      return r ? { type: "stats", items: r.map((i) => ({ label: Se(i.label) ?? "", value: Se(i.value) ?? "", ...Se(i.hint) ? { hint: Se(i.hint) } : {}, ...rc(i.tone) ? { tone: rc(i.tone) } : {} })) } : null;
    }
    case "table":
      return !Array.isArray(a.columns) || !Array.isArray(a.rows) || a.columns.length > ph || a.rows.length > mh || !a.rows.every(Array.isArray) ? null : { type: "table", columns: a.columns.map((r) => Se(r) ?? ""), rows: a.rows.map((r) => r.map((i) => Se(i) ?? "")), ...Se(a.caption) ? { caption: Se(a.caption) } : {} };
    case "steps": {
      const r = ic(a.items);
      return r ? { type: "steps", items: r.map((i) => ({ text: Se(i.text) ?? "", state: Jy.includes(i.state) ? i.state : "todo" })) } : null;
    }
    case "bars": {
      const r = ic(a.items);
      return r ? { type: "bars", items: r.map((i) => ({ label: Se(i.label) ?? "", value: $y(i.value) })), ...Se(a.title) ? { title: Se(a.title) } : {} } : null;
    }
    default:
      return null;
  }
}
function Fy(n) {
  let a;
  try {
    a = JSON.parse(n);
  } catch {
    return null;
  }
  const r = Array.isArray(a) ? a : [a];
  if (!r.length || r.length > 20) return null;
  const i = r.map(Wy);
  return i.every((s) => s !== null) ? i : null;
}
const Iy = ["mermaid", "math"], Py = "chat.diagrams.v1", tx = 20, ex = (n) => Iy.includes(n), nx = /^( *)(`{3,}|~{3,})(.*)$/, ax = /^ {0,3}(?:[-+*]|\d{1,9}[.)]) {1,4}/;
function sr(n, a = 3) {
  const r = nx.exec(n), i = r?.[2] ?? "", s = (r?.[1] ?? "").length;
  return r && s <= a ? { indent: s, char: i.charAt(0), length: i.length, info: r[3] ?? "" } : null;
}
const lx = (n, a) => a.char === n.char && a.length >= n.length && !a.info.trim(), rx = (n) => !(n.char === "`" && n.info.includes("`")), ix = (n) => n.trimEnd().endsWith("$$");
function sx(n) {
  if (!n.includes("$$")) return n;
  const a = n.split(/\r?\n/), r = new Array(a.length + 1).fill(a.length);
  for (let d = a.length - 1; d >= 0; d--) {
    const u = a[d] ?? "";
    r[d] = !u.trim() || sr(u) || ix(u) ? d : r[d + 1] ?? a.length;
  }
  const i = [];
  let s = null, c = !1;
  for (let d = 0; d < a.length; d++) {
    const u = a[d] ?? "";
    if (s?.within && u.trim() && u.length - u.trimStart().length < s.within && (s = null), s) {
      const T = sr(u, s.within + 3);
      T && lx(s, T) && (s = null), i.push(u);
      continue;
    }
    const p = ax.exec(u), v = sr(u) ?? (p ? sr(u.slice(p[0].length), 0) : null);
    if (v && rx(v)) {
      s = { ...v, within: p ? p[0].length : 0 }, i.push(u);
      continue;
    }
    if (!u.startsWith("$$")) {
      i.push(u);
      continue;
    }
    const b = u.trimEnd();
    let g = null, y = d;
    if (b.length >= 4 && b.endsWith("$$") && !b.slice(2, -2).includes("$$")) g = [b.slice(2, -2).trim()];
    else if (!u.slice(2).includes("$$")) {
      const T = r[d + 1] ?? a.length, C = a[T] ?? "", U = C.trimEnd().slice(0, -2);
      C.trim() && !sr(C) && !U.includes("$$") && (g = [u.slice(2), ...a.slice(d + 1, T), U].filter((E, X, K) => E.trim() || X > 0 && X < K.length - 1), y = T);
    }
    if (!g || !g.join("").trim()) {
      i.push(u);
      continue;
    }
    let k = 2;
    for (const T of g) for (const C of T.match(/`+/g) ?? []) k = Math.max(k, C.length);
    const N = "`".repeat(k + 1);
    i.push(`${N}math`);
    for (const T of g) i.push(T);
    i.push(N), d = y, c = !0;
  }
  return c ? i.join(`
`) : n;
}
//! markdown.mjs: how much of a Markdown file the preview renders, cut where the web cuts it (`renderFilePreview` in
//! `packages/web/src/markdown.ts`), and where an agent's message lifts its `perch-ui` blocks out of the Markdown, as
//! the web's `ChatMarkdown` does (`uiSegments`), with its Mermaid diagrams and display math when the core draws them.
//! The documents themselves are drawn by the window's Markdown engine
//! (`MarkdownPreview` and `Markdown` in `sdk.mjs`, `perch-markdown`).
const Yi = 2e5;
function ox(n) {
  if (n.length <= Yi) return { source: n, truncated: !1 };
  const a = n.lastIndexOf(`
`, Yi);
  return { source: n.slice(0, a > 0 ? a : Yi), truncated: !0 };
}
function cx(n) {
  const a = String(n ?? "").trim().split(/\n\s*\n/), r = (i, s) => {
    if (/^\s*(```|~~~)/.test(i)) return 0;
    const c = (s === "top" ? i.split(`
`)[0] : i.split(`
`).pop()) ?? "", d = i.split(`
`)[0], u = /^\s*(#{1,6})\s/.exec(s === "top" ? d : c);
    return u ? Math.round((s === "top" ? 0.6 : 0.3) * [1.25, 1.12, 1, 1, 1, 1][u[1].length - 1] * 1e4) / 1e4 : /^\s*([-*+]|\d+[.)])\s/.test(d) ? s === "top" ? 0.3 : 0.5 : /^\s*\|/.test(d) ? 0.46 : /^\s*>/.test(d) ? 0.4 : /^\s*([-*_])(\s*\1){2,}\s*$/.test(c) ? 0.75 : 0;
  };
  return { top: r(a[0] ?? "", "top"), bottom: r(a[a.length - 1] ?? "", "bottom") };
}
const ux = /^( {0,3})(`{3,}|~{3,})(.*)$/, dx = /^ {0,3}\[[^\]]+\]:[ \t]*(?:<[^>]*>|[^\s<]\S*)(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/, qm = /^ {0,3}(#{1,6}(\s|$)|([-*_])(\s*\3){2,}\s*$)/, fx = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+|$)/, mx = /^ {0,3}([-*+]|1[.)])[ \t]+\S/, Lm = (n) => n.length - n.trimStart().length, Gm = /* @__PURE__ */ new Map();
function Ym(n, a, r) {
  const i = `${a} ${r}`;
  let s = Gm.get(i);
  if (!s) {
    const c = r ? "```|~~~|#|>|<(?:[a-z].*>|!--)|(?:[-*+]|\\d{1,9}[.)])(?:[ \\t]|$)" : "```|~~~|#";
    Gm.set(i, s = new RegExp(`^ {0,${Math.min(3, a - 1)}}(?:${c}|([-*_])(?: *\\1){2,} *$)`, "i"));
  }
  return s.test(n) || !r && /^ {4,}\S/.test(n);
}
const hh = /^ {0,3}<(pre|script|style|textarea)(\s|>|$)/i, gh = /^ {0,3}<\/?(address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|meta|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(\s|\/?>|$)/i, px = new RegExp(hh.source), hx = new RegExp(gh.source), gx = /^ {0,3}<\/?(?!script|pre|style|textarea)[a-z][\w-]*(\s[^<>]*)?\/?>\s*$/i, Tc = /^\s*$/, bx = /^ {0,3}(=+|-+) *$/;
function vx(n, a, r = "") {
  if (a) {
    if (/^ {0,3}<\?/.test(n)) return /\?>/;
    if (/^ {0,3}<!\[CDATA\[/.test(n)) return /\]\]>/;
    if (/^ {0,3}<![a-z]/i.test(n)) return />/;
  } else if (!n.startsWith("<") || bx.test(r)) return null;
  const i = (a ? hh : px).exec(n);
  return i ? new RegExp(`</${i[1]}>`, "i") : /^ {0,3}<!--/.test(n) ? /-->/ : (a ? gh : hx).test(n) || a && gx.test(n) ? Tc : null;
}
function yx(n, a = !1, r = !1) {
  const i = r ? sx(String(n ?? "")) : String(n ?? "");
  if (!i.includes("perch-ui") && !(r && /mermaid|math/.test(i))) return [{ kind: "markdown", text: i }];
  const s = i.split(/\r?\n/), c = [], d = /* @__PURE__ */ new Map();
  let u = 0, p = 0, v = 0;
  const b = (G) => {
    const W = s.slice(u, G).join(`
`);
    if (!W.trim()) return null;
    const w = { kind: "markdown", text: W };
    return c.push(w), d.set(w, [u, G]), w;
  }, g = (G, W) => {
    const w = p < Xy ? Fy(s.slice(G + 1, W).join(`
`)) : null;
    w && (p += 1, b(G), c.push({ kind: "ui", blocks: w }), u = W + 1);
  }, y = (G, W, w, h) => {
    if (v >= tx) return;
    v += 1, b(G);
    const x = new RegExp(`^ {0,${h}}`);
    c.push({ kind: "diagram", lang: w, source: s.slice(G + 1, W).map((z) => z.replace(x, "")).join(`
`) }), u = W + 1;
  }, k = [];
  let N = null, T = -1, C = -1, U = null, E = null;
  for (let G = 0; G < s.length; G++) {
    const W = s[G], w = !W.trim(), h = (S) => !w && Lm(W) < S.width && (S.blank || Ym(W, S.width, !0) || Ym((s[G - 1] ?? "").slice(S.width), S.width, !1));
    let x = !1;
    if (N?.item && h(N.item) && (N = U = null, x = !0), w && (N?.item ?? U) && ((N?.item ?? U).blank = !0), w && !N && U?.empty && U.at === G - 1 && (U = null), E) {
      E.test(W) && (E !== Tc && (T = G), E = null);
      continue;
    }
    const z = ux.exec(W);
    if (N)
      z && z[2][0] === N.marker[0] && z[2].length >= N.marker.length && !z[3].trim() && (N.ui ? g(N.open, G) : N.diagram && y(N.open, G, N.diagram, N.indent), N = null, T = G);
    else {
      U && h(U) && (U = null, x = !0);
      const S = x || G === 0 || !s[G - 1].trim() || k.at(-1)?.[0] === G - 1 || T === G - 1 || C === G - 1 || qm.test(s[G - 1]);
      S && !U && /^ {4,}\S/.test(W) && (C = G);
      const M = fx.exec(W);
      if (M && !qm.test(W) && (S || U || mx.test(W))) {
        const F = M[3].replace(/\t/g, "   ").length, R = !W.slice(M[0].length).trim(), j = M[1].length + M[2].length + (F >= 1 && F <= 4 && !R ? F : 1);
        (!U || Lm(W) < U.width) && (U = { width: j, blank: R, empty: R, at: G });
      }
      const H = U ? null : vx(W, S, s[G + 1]);
      if (H) {
        H !== Tc && H.test(W) ? T = G : E = H;
        continue;
      }
      if (S && dx.test(W) && k.push([G, W]), !z || z[2][0] === "`" && z[3].includes("`")) continue;
      const Z = z[3].trim().split(/\s+/)[0];
      N = { marker: z[2], open: G, indent: z[1].length, ui: z[1] === "" && Z === "perch-ui", diagram: r && (z[1] === "" || !U) && ex(Z) ? Z : null, item: U && z[1].length >= U.width ? U : null };
    }
  }
  if (N?.ui && !a && g(N.open, s.length), !c.length) return [{ kind: "markdown", text: i }];
  const X = N !== null && N.open >= u, K = b(s.length);
  for (const [G, [W, w]] of d) {
    if (X && G === K) continue;
    const h = k.filter(([x]) => x < W || x >= w).map(([, x]) => x);
    h.length && (G.refs = `

${h.join(`
`)}`);
  }
  return c;
}
const Km = { info: "text-accent", success: "text-green", warning: "text-yellow", error: "text-red" }, xx = { info: "border-l-accent", success: "border-l-green", warning: "border-l-yellow", error: "border-l-red" }, wx = { todo: "○", doing: "◐", done: "✓", failed: "✕" }, _x = { todo: "text-subtext-0", doing: "text-accent", done: "text-green", failed: "text-red" }, kx = "basis-0 px-3 py-[0.35em] [overflow-wrap:anywhere]", Sx = 8, Vm = (n) => n.reduce((a, r) => a + Math.min(r, Sx), 0) * 6 / 10, Fc = 400;
function bh(n, a) {
  const r = Math.min(ph, Math.max(n.length, ...a.map((i) => i.length)));
  return Array.from({ length: r }, (i, s) => Math.min(30, Math.max(4, (n[s] ?? "").length, ...a.map((c) => (c[s] ?? "").length))));
}
function Ex(n) {
  switch (n.type) {
    case "callout":
      return { fixed: 3, item: 0, count: 0 };
    case "stats":
      return { fixed: 2, item: 4, count: n.items.length };
    case "table": {
      const a = bh(n.columns, n.rows).length;
      return { fixed: 5 + a + (n.caption ? 1 : 0), item: 1 + a, count: n.rows.length };
    }
    case "steps":
      return { fixed: 3, item: 3, count: n.items.length };
    case "bars":
      return { fixed: 2 + (n.title ? 1 : 0), item: 5, count: n.items.length };
  }
}
function vh(n, a = Fc) {
  let r = !0;
  return { shown: n.map((s) => {
    const { fixed: c, item: d, count: u } = Ex(s);
    if (!r || c > a)
      return r = !1, null;
    a -= c;
    const p = d ? Math.min(u, Math.floor(a / d)) : 0;
    return a -= p * d, p;
  }), left: r ? a : 0 };
}
const pl = ({ count: n, noun: a, className: r }) => n > 0 ? /* @__PURE__ */ B.jsxs("div", { className: Mt("text-subtext-0", r), "data-ui-rest": !0, children: [
  n,
  " more ",
  a,
  n === 1 ? "" : "s",
  " not shown"
] }) : null;
function Nx({ blocks: n, budget: a = Fc }) {
  const { shown: r } = vh(n, a);
  return /* @__PURE__ */ B.jsxs("div", { className: "mt-[0.5em] mb-2 flex flex-col gap-2 text-[0.9em]", "data-testid": "native-cli-perch-ui", children: [
    n.map((i, s) => {
      if (r[s] === null) return null;
      switch (i.type) {
        case "callout":
          return /* @__PURE__ */ B.jsxs("div", { "data-ui": "callout", role: "note", className: Mt("rounded-soft border-l-[3px] bg-surface-0 px-3 py-2", xx[i.tone]), children: [
            i.title && /* @__PURE__ */ B.jsx("strong", { className: Mt("block font-semibold", Km[i.tone]), children: i.title }),
            /* @__PURE__ */ B.jsx("span", { className: "whitespace-pre-wrap", children: i.text })
          ] }, s);
        case "stats": {
          const c = i.items.slice(0, r[s] ?? 0);
          return /* @__PURE__ */ B.jsxs("div", { "data-ui": "stats", className: "flex flex-wrap gap-2", children: [
            c.map((d, u) => /* @__PURE__ */ B.jsxs("div", { className: "min-w-0 flex-[1_1_8rem] rounded-soft bg-surface-0 px-3 py-2", children: [
              /* @__PURE__ */ B.jsx("div", { className: "text-[0.8em] text-subtext-0", children: d.label }),
              /* @__PURE__ */ B.jsx("div", { className: Mt("text-[1.4em] leading-tight font-semibold tabular-nums", d.tone && Km[d.tone]), children: d.value }),
              d.hint && /* @__PURE__ */ B.jsx("div", { className: "text-[0.8em] text-subtext-0", children: d.hint })
            ] }, u)),
            /* @__PURE__ */ B.jsx(pl, { count: i.items.length - c.length, noun: "tile", className: "basis-full" })
          ] }, s);
        }
        case "table": {
          const c = bh(i.columns, i.rows), d = i.rows.slice(0, r[s] ?? 0), u = Math.max(i.columns.length, ...i.rows.map((b) => b.length)) - c.length, p = c.map((b) => `calc(${Vm([b])}em + 1.5rem)`), v = (b, g) => c.map((y, k) => /* @__PURE__ */ B.jsx("div", { role: g, className: kx, style: { flexGrow: y, minWidth: p[k] }, children: b[k] ?? "" }, k));
          return /* @__PURE__ */ B.jsxs("div", { "data-ui": "table", tabIndex: 0, role: "region", "aria-label": i.caption || "Table", className: "overflow-x-auto rounded-soft bg-surface-0 text-[0.92em]", children: [
            /* @__PURE__ */ B.jsxs("div", { role: "table", "aria-label": i.caption, style: { minWidth: `calc(${Vm(c)}em + ${c.length * 1.5}rem)` }, children: [
              i.caption && /* @__PURE__ */ B.jsx("div", { "aria-hidden": !0, className: "px-3 py-[0.4em] text-subtext-0", children: i.caption }),
              /* @__PURE__ */ B.jsx("div", { role: "row", className: "flex bg-surface-1 font-semibold text-subtext-0", children: v(i.columns, "columnheader") }),
              d.map((b, g) => /* @__PURE__ */ B.jsx("div", { role: "row", className: "flex border-b border-surface-1 last:border-b-0 hover:bg-surface-1", children: v(b, "cell") }, g))
            ] }),
            /* @__PURE__ */ B.jsx(pl, { count: i.rows.length - d.length, noun: "row", className: "px-3 py-[0.35em]" }),
            /* @__PURE__ */ B.jsx(pl, { count: u, noun: "column", className: "px-3 py-[0.35em]" })
          ] }, s);
        }
        case "steps": {
          const c = i.items.slice(0, r[s] ?? 0);
          return /* @__PURE__ */ B.jsxs("ul", { "data-ui": "steps", className: "m-0 flex list-none flex-col gap-1 rounded-soft bg-surface-0 px-3 py-2", children: [
            c.map((d, u) => /* @__PURE__ */ B.jsxs("li", { className: "flex gap-2", "data-state": d.state, children: [
              /* @__PURE__ */ B.jsx("span", { "aria-label": d.state, className: Mt("w-4 shrink-0 text-center", _x[d.state]), children: wx[d.state] }),
              /* @__PURE__ */ B.jsx("span", { className: d.state === "done" ? "text-subtext-0" : void 0, children: d.text })
            ] }, u)),
            c.length < i.items.length && /* @__PURE__ */ B.jsx("li", { children: /* @__PURE__ */ B.jsx(pl, { count: i.items.length - c.length, noun: "step" }) })
          ] }, s);
        }
        case "bars": {
          const c = i.items.slice(0, r[s] ?? 0), d = Math.max(...i.items.map((u) => u.value), 0) || 1;
          return /* @__PURE__ */ B.jsxs("div", { "data-ui": "bars", className: "rounded-soft bg-surface-0 px-3 py-2", children: [
            i.title && /* @__PURE__ */ B.jsx("strong", { className: "mb-1 block font-semibold", children: i.title }),
            c.map((u, p) => /* @__PURE__ */ B.jsxs("div", { className: "flex items-center gap-2 py-0.5", children: [
              /* @__PURE__ */ B.jsx("span", { className: "w-40 min-w-16 truncate text-subtext-0", title: u.label, children: u.label }),
              /* @__PURE__ */ B.jsx("span", { className: "h-2 min-w-0 flex-1 rounded-full bg-surface-1", children: /* @__PURE__ */ B.jsx("span", { className: "block h-full rounded-full bg-accent", style: { width: `${Math.max(0, u.value) / d * 100}%` } }) }),
              /* @__PURE__ */ B.jsx("span", { className: "shrink-0 tabular-nums", children: u.value })
            ] }, p)),
            /* @__PURE__ */ B.jsx(pl, { count: i.items.length - c.length, noun: "bar" })
          ] }, s);
        }
      }
    }),
    /* @__PURE__ */ B.jsx(pl, { count: r.filter((i) => i === null).length, noun: "block" })
  ] });
}
//! The host this copy of the runtime serves (`bindHost`, from the screen's `screen.js`). Each screen's folder has its
//! own runtime, and each copy of the screen (each pane's header, each time a floating screen opens) its own host, but
//! the mods share one script context: `globalThis.perch` is not this folder's. `@perch/sdk` and the web modules the
//! native chat runs on (`chat/`) read it here.
let Ki = null;
const zx = (n) => {
  Ki = n;
};
function ot() {
  const n = (typeof Ki == "function" ? Ki() : Ki) ?? globalThis.perch;
  if (!n) throw new Error("@perch/sdk: no perch host (globalThis.perch) is set");
  return n;
}
const Oi = 4, or = 8, Tx = "flex w-full cursor-pointer items-center justify-between gap-3 px-[0.9rem] py-[0.4rem] text-left text-[0.82rem] text-fg max-[700px]:min-h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-40", Qm = (n) => n.text ?? (typeof n.label == "string" ? n.label : n.value);
function Cx({ value: n, onChange: a, options: r, className: i, ariaLabel: s, testId: c, id: d, title: u, disabled: p, placeholder: v, freeText: b, onKeyDown: g }) {
  const y = D.useId(), [k, N] = D.useState(!1), [T, C] = D.useState(-1), [U, E] = D.useState(!1), X = D.useRef(null), K = D.useRef(null), [G, W] = D.useState(null), w = D.useRef({ text: "", at: 0 }), h = b && U && n ? r.filter((q) => Qm(q).toLowerCase().includes(n.toLowerCase()) || q.value.toLowerCase().includes(n.toLowerCase())) : r, x = r.find((q) => q.value === n), z = (q) => `${y}-${q}`;
  function S(q) {
    p || (C(q), N(!0));
  }
  function M() {
    N(!1), E(!1), C(-1);
  }
  function H(q) {
    !q || q.disabled || (a(q.value), M());
  }
  function Z(q, Y) {
    for (let A = 1; A <= h.length; A++) {
      const I = (q + Y * A + h.length * A) % h.length;
      if (!h[I].disabled) return I;
    }
    return q;
  }
  const F = () => h.findIndex((q) => !q.disabled), R = () => h.length - 1 - [...h].reverse().findIndex((q) => !q.disabled);
  Ha(() => {
    if (!k || !X.current) {
      W(null);
      return;
    }
    const q = X.current.getBoundingClientRect(), Y = window.innerHeight - q.bottom - Oi - or, A = q.top - Oi - or, I = Y < 160 && A > Y;
    W({
      // A row across the window (less its margins) holding the list at the trigger's left edge.
      row: { left: or, width: window.innerWidth - 2 * or, ...I ? { bottom: window.innerHeight - q.top + Oi } : { top: q.bottom + Oi } },
      start: Math.max(0, q.left - or),
      maxHeight: Math.min(I ? A : Y, 320)
    });
  }, [k, h.length]), ht(() => {
    if (!k) return;
    const q = (Y) => {
      const A = Y.target;
      (A === document || A instanceof Node && X.current && A.contains(X.current)) && M();
    };
    return window.addEventListener("resize", M), window.addEventListener("scroll", q, !0), () => {
      window.removeEventListener("resize", M), window.removeEventListener("scroll", q, !0);
    };
  }, [k]), ht(() => {
    const q = k && T >= 0 ? document.getElementById(z(T)) : null, Y = K.current;
    !q || !Y || (q.offsetTop < Y.scrollTop ? Y.scrollTop = q.offsetTop : q.offsetTop + q.offsetHeight > Y.scrollTop + Y.clientHeight && (Y.scrollTop = q.offsetTop + q.offsetHeight - Y.clientHeight));
  }, [k, T, G]), xh(k, (q) => {
    q || M();
  }, X, K);
  function j(q) {
    if (q.nativeEvent.isComposing) return;
    const Y = () => {
      q.preventDefault(), q.stopPropagation();
    }, { key: A } = q;
    if (k) {
      if (A === "Escape") {
        Y(), M();
        return;
      } else if (A === "Tab")
        M();
      else if (A === "ArrowDown" || A === "ArrowUp") {
        Y(), h.length && C(T < 0 ? A === "ArrowDown" ? F() : R() : Z(T, A === "ArrowDown" ? 1 : -1));
        return;
      } else if (A === "Home" && !b) {
        Y(), C(F());
        return;
      } else if (A === "End" && !b) {
        Y(), C(R());
        return;
      } else if (A === "Enter" || A === " " && !b) {
        if (T >= 0 && h[T]) {
          Y(), H(h[T]);
          return;
        }
        if (!b) {
          Y(), M();
          return;
        }
      } else if (!b && A.length === 1 && !q.metaKey && !q.ctrlKey && !q.altKey) {
        const I = Date.now();
        w.current = { text: (I - w.current.at > 600 ? "" : w.current.text) + A.toLowerCase(), at: I };
        const tt = Math.max(T, 0), lt = [...h.slice(tt + (w.current.text.length === 1 ? 1 : 0)), ...h.slice(0, tt + 1)].find((rt) => !rt.disabled && Qm(rt).toLowerCase().startsWith(w.current.text));
        lt && (Y(), C(h.indexOf(lt)));
        return;
      }
    } else if (A === "ArrowDown" || A === "ArrowUp" || !b && (A === "Enter" || A === " ")) {
      Y(), S(Math.max(0, h.findIndex((I) => I.value === n)));
      return;
    }
    g?.(q);
  }
  const V = {
    ref: (q) => {
      X.current = q;
    },
    id: d,
    title: u,
    disabled: p,
    "aria-label": s,
    "aria-expanded": k,
    "aria-controls": k ? y : void 0,
    "aria-activedescendant": k && T >= 0 ? z(T) : void 0,
    "data-testid": c,
    onKeyDown: j
  };
  return /* @__PURE__ */ B.jsxs(B.Fragment, { children: [
    b ? /* @__PURE__ */ B.jsx(
      "input",
      {
        ...V,
        type: "text",
        role: "combobox",
        "aria-autocomplete": "list",
        autoComplete: "off",
        placeholder: v,
        className: i,
        value: n,
        onChange: (q) => {
          a(q.target.value), E(!0), k ? C(-1) : (C(-1), N(!0));
        },
        onBlur: () => M()
      }
    ) : /* @__PURE__ */ B.jsxs(
      "button",
      {
        ...V,
        type: "button",
        role: "combobox",
        "aria-haspopup": "listbox",
        "data-value": n,
        className: Mt("inline-flex items-center justify-between gap-2 text-left [font-family:inherit] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50", i),
        onClick: () => k ? M() : S(Math.max(0, h.findIndex((q) => q.value === n))),
        children: [
          /* @__PURE__ */ B.jsx("span", { className: "min-w-0 flex-1 truncate", children: x ? x.label : v ?? "" }),
          /* @__PURE__ */ B.jsx(eu, { open: !0, className: "shrink-0 text-subtext-0" })
        ]
      }
    ),
    k && h.length > 0 && G && Sr(
      // The list is as wide as its longest label (a session title, a path), never wider than the row. Where it would
      // pass the window's right edge, the space before it gives way and it slides back inside: the layout places it,
      // in the same frame, with nothing measured but the trigger.
      /* @__PURE__ */ B.jsxs("div", { className: "pointer-events-none fixed z-[9999] flex items-start", style: G.row, children: [
        /* @__PURE__ */ B.jsx("div", { "aria-hidden": "true", className: "min-w-0 shrink", style: { flexBasis: G.start } }),
        /* @__PURE__ */ B.jsx(
          "div",
          {
            ref: K,
            id: y,
            role: "listbox",
            "aria-label": s,
            className: Mt("pointer-events-auto max-w-full shrink-0", Nr),
            style: { maxHeight: G.maxHeight, overflowY: "auto" },
            onMouseDown: (q) => {
              q.preventDefault(), q.stopPropagation();
            },
            onClick: (q) => q.stopPropagation(),
            children: h.map((q, Y) => /* @__PURE__ */ B.jsxs(
              "div",
              {
                id: z(Y),
                role: "option",
                "aria-selected": q.value === n,
                "aria-disabled": q.disabled || void 0,
                "data-value": q.value,
                className: Mt(Tx, Y === T && !q.disabled && "bg-surface-0"),
                onMouseEnter: () => {
                  q.disabled || C(Y);
                },
                onClick: () => H(q),
                children: [
                  /* @__PURE__ */ B.jsx("span", { className: "min-w-0 truncate", children: q.label }),
                  q.value === n && /* @__PURE__ */ B.jsx("span", { "aria-hidden": "true", className: "shrink-0 text-accent", children: "✓" })
                ]
              },
              q.value
            ))
          }
        )
      ] }),
      document.body
    )
  ] });
}
const Xm = 230, Mx = 370;
function Ax({ x: n, y: a, readOnly: r, canUndo: i, canRedo: s, hasSelection: c, onClose: d, actions: u }) {
  const p = D.useRef(null);
  ht(() => {
    const y = (N) => {
      p.current?.contains(N.target) || d();
    }, k = (N) => {
      N.key === "Escape" && (N.preventDefault(), d());
    };
    return document.addEventListener("mousedown", y), document.addEventListener("keydown", k), window.addEventListener("blur", d), window.addEventListener("resize", d), () => {
      document.removeEventListener("mousedown", y), document.removeEventListener("keydown", k), window.removeEventListener("blur", d), window.removeEventListener("resize", d);
    };
  }, [d]);
  const v = (y, k) => Bc(Lh ? y : k), b = (y, k, N, T, C = !1) => /* @__PURE__ */ B.jsxs("button", { type: "button", className: Mt(Gh(), "flex items-center justify-between gap-6"), "data-testid": N, disabled: C, onClick: k, children: [
    /* @__PURE__ */ B.jsx("span", { children: y }),
    /* @__PURE__ */ B.jsx("span", { className: "text-[0.72rem] text-subtext-0", children: T })
  ] }), g = u.askAgent;
  return Sr(
    /* @__PURE__ */ B.jsxs(
      "div",
      {
        ref: p,
        className: Nr,
        "data-testid": "editor-context-menu",
        style: {
          position: "fixed",
          top: Math.max(8, Math.min(a, window.innerHeight - Mx - 8)),
          left: Math.max(8, Math.min(n, window.innerWidth - Xm - 8)),
          zIndex: 9999,
          minWidth: Xm
        },
        onContextMenu: (y) => y.preventDefault(),
        children: [
          g && /* @__PURE__ */ B.jsxs(B.Fragment, { children: [
            b(c ? "Ask agent about selection…" : "Ask agent about file…", g, "editor-menu-ask-agent", ""),
            /* @__PURE__ */ B.jsx("div", { className: Xi })
          ] }),
          b("Undo", u.undo, "editor-menu-undo", v("cmd+z", "ctrl+z"), r || !i),
          b("Redo", u.redo, "editor-menu-redo", v("cmd+shift+z", "ctrl+y"), r || !s),
          /* @__PURE__ */ B.jsx("div", { className: Xi }),
          b("Cut", u.cut, "editor-menu-cut", v("cmd+x", "ctrl+x"), r || !c),
          b("Copy", u.copy, "editor-menu-copy", v("cmd+c", "ctrl+c"), !c),
          b("Paste", u.paste, "editor-menu-paste", v("cmd+v", "ctrl+v"), r),
          b("Select All", u.selectAll, "editor-menu-select-all", v("cmd+a", "ctrl+a")),
          /* @__PURE__ */ B.jsx("div", { className: Xi }),
          b("Find…", u.find, "editor-menu-find", v("cmd+f", "ctrl+f")),
          !r && b("Replace…", u.replace, "editor-menu-replace", v("cmd+alt+f", "ctrl+h")),
          b("Go to Line…", u.gotoLine, "editor-menu-goto", Bc("ctrl+g"))
        ]
      }
    ),
    document.body
  );
}
const jx = "box-border min-h-[44px] cursor-pointer rounded-ui bg-transparent px-[0.7rem] py-[0.45rem] text-subtext-0 no-underline [border:0] [font-family:inherit] [font-weight:inherit] [line-height:inherit] text-[0.85rem] hover:bg-surface-1 hover:text-fg focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:2px] disabled:cursor-default disabled:opacity-[0.55]", Ox = "m-0 mt-[0.4rem] text-[0.78rem] text-subtext-0", Rx = "m-0 mb-2 text-[0.82rem] text-subtext-0", yh = "rounded-ui bg-surface-1 text-fg [font-family:inherit]", Ic = `${yh} px-2 py-[0.3rem] text-[0.8rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, Dx = `${Ic} min-w-[5.5rem] shrink-0`, Pc = `${yh} min-h-[1.7rem] min-w-0 px-[0.55rem] py-[0.35rem] text-[0.82rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, Bx = `${Pc} flex-1 max-[700px]:flex-[1_1_100%]`, Hx = `${Pc} w-20 flex-[0_0_5rem] max-[700px]:w-24 max-[700px]:flex-[1_1_6rem]`, Ux = `${Pc} flex-[1_1_100%]`, qx = "flex flex-wrap items-center gap-[0.4rem]", Lx = "m-0 mb-2 flex list-none flex-col gap-[0.3rem] p-0", Gx = "flex items-center gap-2 max-[700px]:flex-wrap rounded-ui bg-surface-1 px-2 py-[0.35rem] text-[0.82rem]", Yx = `settings-modal__host-row ${Gx}`, Kx = "min-w-0 overflow-hidden font-semibold text-ellipsis whitespace-nowrap text-fg", Vx = "min-w-0 flex-1 max-[700px]:basis-full overflow-hidden text-[0.78rem] text-ellipsis whitespace-nowrap text-subtext-0", tu = "shrink-0 cursor-pointer rounded-ui px-[0.7rem] py-[0.35rem] max-[700px]:min-h-11 text-[0.82rem] [border:none] [font-family:inherit] [transition:opacity_0.12s_ease] hover:opacity-[0.85] disabled:cursor-default disabled:opacity-[0.55]", Qx = `${tu} bg-accent font-semibold text-panel-bg`, Xx = `${tu} bg-surface-1 text-fg`, Zx = `${tu} bg-surface-1 text-red`;
function eu({ open: n, size: a = 12, className: r }) {
  return /* @__PURE__ */ B.jsx("svg", { className: r, width: a, height: a, viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ B.jsx("path", { d: n ? "M2.5 4.5 6 8l3.5-3.5" : "M4.5 2.5 8 6l-3.5 3.5" }) });
}
function Jx({ label: n, items: a, testId: r, side: i = "right", up: s = !1, maxHeight: c = 320 }) {
  const [d, u] = D.useState(!1), [p, v] = D.useState(!1), b = D.useRef(null), g = D.useRef(null), y = () => [...g.current?.querySelectorAll('[role="menuitem"]') ?? []];
  ht(() => {
    d && p && (y()[0]?.focus(), v(!1));
  }, [d, p]);
  const k = () => {
    u(!0), v(!0);
  }, N = (C) => {
    (C.key === "ArrowRight" || C.key === "Enter" || C.key === " ") && (C.preventDefault(), k());
  }, T = (C) => {
    const U = y(), E = U.findIndex((X) => X === document.activeElement);
    C.key === "ArrowDown" || C.key === "ArrowUp" ? (C.preventDefault(), U[(E + (C.key === "ArrowDown" ? 1 : U.length - 1)) % U.length]?.focus()) : (C.key === "ArrowLeft" || C.key === "Escape") && (C.preventDefault(), C.stopPropagation(), u(!1), b.current?.focus());
  };
  return /* @__PURE__ */ B.jsxs("div", { className: "group/submenu relative", children: [
    /* @__PURE__ */ B.jsxs(
      "button",
      {
        ref: b,
        type: "button",
        role: "menuitem",
        "aria-haspopup": "menu",
        "aria-expanded": d,
        className: Mt(zc(), "flex items-center justify-between gap-2"),
        "data-testid": r,
        onClick: () => d ? u(!1) : k(),
        onKeyDown: N,
        children: [
          /* @__PURE__ */ B.jsx("span", { className: "truncate", children: n }),
          /* @__PURE__ */ B.jsx(eu, { open: !1, size: 10 })
        ]
      }
    ),
    /* @__PURE__ */ B.jsx(
      "div",
      {
        ref: g,
        role: "menu",
        "aria-label": n,
        className: Mt(
          Nr,
          "absolute z-10 w-60 overflow-y-auto",
          i === "right" ? "left-full" : "right-full",
          s ? "bottom-0" : "top-0",
          d ? "block" : "hidden group-hover/submenu:block"
        ),
        style: { maxHeight: c },
        onKeyDown: T,
        children: a.map((C) => /* @__PURE__ */ B.jsx("button", { type: "button", role: "menuitem", className: zc(), "data-testid": C.testId, onClick: C.onSelect, children: /* @__PURE__ */ B.jsx("span", { className: "block truncate", children: C.label }) }, C.key))
      }
    )
  ] });
}
function $x(n) {
  return n.blocked && !n.stale ? "blocked" : n.status === "running" && !n.stale ? "working" : n.unseen ? "done" : "idle";
}
const Cc = {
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
function Mc(n, a) {
  return !!n.parentSessionId && n.parentSessionId !== n.id && a.some((r) => r.id === n.parentSessionId);
}
function Wx(n) {
  const a = /* @__PURE__ */ new Map();
  for (const r of n)
    Mc(r, n) && a.set(r.parentSessionId, [...a.get(r.parentSessionId) ?? [], r]);
  return a.size ? n.filter((r) => !Mc(r, n)).flatMap((r) => [r, ...a.get(r.id) ?? []]) : n;
}
const Ri = 6, Zm = 8;
function Fx(n, a = {}) {
  const { minWidth: r = 220, align: i = "right", minSpaceAbove: s = 100 } = a, c = n.getBoundingClientRect(), d = window.innerWidth, u = window.innerHeight, p = i === "right" ? { right: Math.max(0, d - c.right) } : { left: Math.max(0, c.left) }, v = c.top - Ri - Zm, b = u - c.bottom - Ri - Zm;
  return v >= s ? {
    position: "fixed",
    bottom: u - c.top + Ri,
    ...p,
    minWidth: r,
    maxHeight: Math.min(v, u * 0.75),
    overflowY: "auto"
  } : {
    position: "fixed",
    top: c.bottom + Ri,
    ...p,
    minWidth: r,
    maxHeight: Math.min(b, u * 0.75),
    overflowY: "auto"
  };
}
function xh(n, a, r, i) {
  ht(() => {
    if (!n) return;
    function s(d) {
      const u = d.target, p = r.current?.contains(u) ?? !1, v = i.current?.contains(u) ?? !1;
      !p && !v && a(!1);
    }
    function c(d) {
      d.key === "Escape" && a(!1);
    }
    return document.addEventListener("mousedown", s), document.addEventListener("keydown", c), () => {
      document.removeEventListener("mousedown", s), document.removeEventListener("keydown", c);
    };
  }, [n]);
}
function Ix({ icon: n, fallback: a }) {
  const [r, i] = D.useState(!1);
  return ht(() => i(!1), [n]), !n || r ? /* @__PURE__ */ B.jsx(B.Fragment, { children: a }) : /* @__PURE__ */ B.jsx("img", { src: n, alt: "", width: 14, height: 14, className: "size-[14px] rounded-[2px] object-contain", referrerPolicy: "no-referrer", onError: () => i(!0) });
}
const Px = ["application/zip", "application/x-tar", "application/gzip"];
function wh(n) {
  const a = n ?? "";
  if (a.startsWith("image/")) return "image";
  if (a.startsWith("video/")) return "video";
  if (a.startsWith("audio/")) return "audio";
  if (a === "application/pdf") return "pdf";
  if (Px.includes(a)) return "archive";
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
const tw = 50 * 1024 * 1024, Jm = 1.25, ew = 0.05, nw = 16384, aw = "inline-flex items-center justify-center", Di = Mt(Er, aw, "min-h-8 min-w-8 px-2 text-[0.75rem] max-[700px]:min-h-11 max-[700px]:min-w-11"), sc = Mt(Er, "inline-flex min-h-8 items-center px-2"), lw = { pdf: "PDF document", audio: "Audio", video: "Video" };
let rw = 0;
function iw(n) {
  return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
function sw(n, a, r) {
  const i = a ? Math.min(8, nw / Math.max(a.width, a.height)) : 1, s = r === "in" ? n * Jm : r === "out" ? n / Jm : 1;
  return Math.min(i, Math.max(Math.min(ew, i), s));
}
function ow(n, a) {
  return typeof n != "string" || !n.startsWith("/") ? null : `${n.replace(/\/+$/, "")}/${a.replace(/^\/+/, "")}`;
}
function cw({ media: n, workspaceId: a, metadata: r, onFail: i }) {
  const s = D.useMemo(() => `media-${++rw}`, []), [c, d] = D.useState(null), [u, p] = D.useState("fit");
  ht(() => {
    let N = !0;
    return n.open(s, { workspaceId: a, path: r.path, mediaType: r.mediaType ?? "", size: r.size }).then((T) => {
      N && d(T ?? { width: 0, height: 0 });
    }, (T) => {
      N && i(String(T?.message ?? T));
    }), () => {
      N = !1, n.release(s);
    };
  }, [s]), ht(() => {
    n.setZoom(s, u === "fit" ? null : u);
  }, [s, u]);
  const v = c !== null && c.width > 0 && c.height > 0, b = () => u !== "fit" ? u : n.fitScale(s) ?? 1, g = (N) => p(sw(b(), c, N)), y = (N) => {
    if (!(N.metaKey || N.ctrlKey || N.altKey || !v)) {
      if (N.key === "+" || N.key === "=") g("in");
      else if (N.key === "-") g("out");
      else if (N.key === "0") g("actual");
      else return;
      N.preventDefault();
    }
  }, k = u === "fit" ? "Fit" : `${Math.round(u * 100)}%`;
  return D.createElement(
    "div",
    { className: "flex min-h-0 min-w-0 flex-1 flex-col", "data-testid": "workspace-image-viewer" },
    D.createElement(
      "div",
      { className: "flex shrink-0 flex-wrap items-center gap-1 px-3 py-1 text-[0.72rem] text-subtext-0", role: "toolbar", "aria-label": "Image view" },
      D.createElement("button", { type: "button", className: Di, "aria-label": "Zoom out", title: "Zoom out (-)", disabled: !v, onClick: () => g("out") }, "−"),
      D.createElement("button", { type: "button", className: Di, "aria-label": "Zoom in", title: "Zoom in (+)", disabled: !v, onClick: () => g("in") }, "+"),
      D.createElement("button", { type: "button", className: Mt(Di, u === "fit" && "text-fg"), "aria-pressed": u === "fit", onClick: () => p("fit") }, "Fit"),
      D.createElement("button", { type: "button", className: Mt(Di, u === 1 && "text-fg"), "aria-pressed": u === 1, title: "Actual size (0)", disabled: !v, onClick: () => g("actual") }, "100%"),
      D.createElement("span", { role: "status", className: "px-1", "data-testid": "workspace-image-info" }, v ? `${c.width} × ${c.height} · ${k}` : "")
    ),
    D.createElement("div", {
      className: "flex min-h-0 min-w-0 flex-1",
      tabIndex: 0,
      "aria-label": `${r.name} image. Plus and minus zoom, 0 shows actual size, arrow keys pan.`,
      onKeyDown: y
    }, c === null ? D.createElement("span", { className: "m-auto text-[0.8rem] text-subtext-0", role: "status" }, "Loading…") : D.createElement("div", { className: "relative min-h-0 min-w-0 flex-1", "data-perch-engine": "image", "data-perch-key": s, "data-testid": "workspace-file-image" }))
  );
}
function uw({ workspaceId: n, metadata: a, perch: r }) {
  const [i, s] = D.useState(!1), c = r.mediaFile?.(n, a.path) ?? { root: null, extraction: null }, d = c.extraction, u = wh(a.mediaType), p = ow(c.root, a.path), v = p === null, b = u === "archive", g = u === "image" && a.size > tw, y = u !== void 0 && !b && !v && !g;
  let k = "Open this file in Quick Look or its default app.";
  v ? k = "Use your SSH tools to download this file. Perch will not open a remote path on this machine." : b && (k = "Extract into a new folder beside this archive. Existing files are never overwritten.");
  let N = "No preview for this file type";
  v ? N = "Remote media is not available yet" : b ? N = "Compressed archive" : g ? (N = "Image too large to preview", k = `This image is ${Math.round(a.size / 1048576)} MB. Open it in Quick Look or its default app.`) : i && (N = "Preview unavailable", u === "image" && (k = "The image may be corrupt or in a format Perch cannot decode. Open it in Quick Look or its default app."));
  const T = (U) => {
    try {
      r.media[U](p);
    } catch (E) {
      console.error(`perch-media ${U}: ${E?.message ?? E}`);
    }
  }, C = u === "pdf" || u === "audio" || u === "video";
  return D.createElement(
    "section",
    { className: "flex min-h-0 min-w-0 flex-1 flex-col", "aria-label": `Previewing ${a.path}`, "data-testid": "workspace-file-asset" },
    D.createElement(
      "header",
      { className: "flex shrink-0 flex-wrap items-center gap-2 px-3 py-2 text-[0.75rem]" },
      D.createElement("strong", { className: "min-w-0 flex-1 truncate", title: a.path }, a.path),
      b && D.createElement(
        "button",
        { type: "button", className: sc, disabled: d?.state === "loading", onClick: () => r.command("files.extract", { workspaceId: n, path: a.path }) },
        d?.state === "loading" ? "Extracting…" : "Extract"
      ),
      !v && D.createElement("button", { type: "button", className: sc, onClick: () => T("quickLook") }, "Quick Look"),
      !v && D.createElement("button", { type: "button", className: sc, onClick: () => T("openDefault") }, "Open with Default App")
    ),
    d?.state === "ready" && D.createElement("p", { role: "status", className: "m-0 px-3 py-2 text-[0.75rem] text-subtext-0" }, `Extracted to ${d.destination}. Find it in the file tree.`),
    d?.state === "error" && D.createElement("p", { role: "alert", className: "m-0 px-3 py-2 text-[0.75rem] text-red" }, d.error),
    !y || i ? D.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0" },
      D.createElement("strong", { className: "text-fg" }, N),
      D.createElement("span", null, k)
    ) : u === "image" ? D.createElement(cw, { media: r.media, workspaceId: n, metadata: a, onFail: () => s(!0) }) : C && D.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0", "data-testid": "workspace-file-card" },
      D.createElement("strong", { className: "text-fg" }, a.name),
      D.createElement("span", null, `${lw[u]} · ${iw(a.size)}`),
      D.createElement("span", null, "Perch does not play or render this file. Open it in Quick Look or its default app.")
    )
  );
}
function dw(n, a = !1) {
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
const fw = {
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
function mw({ name: n, directory: a = !1, open: r = !1 }) {
  const { kind: i, tone: s, text: c } = dw(n, a);
  return /* @__PURE__ */ B.jsxs("svg", { className: Mt("size-[calc(14px*var(--zoom,1))] shrink-0", s), "data-file-icon": i, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.25", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    i === "react" ? /* @__PURE__ */ B.jsxs(B.Fragment, { children: [
      /* @__PURE__ */ B.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5" }),
      /* @__PURE__ */ B.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(60 8 8)" }),
      /* @__PURE__ */ B.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(120 8 8)" }),
      /* @__PURE__ */ B.jsx("circle", { cx: "8", cy: "8", r: "1" })
    ] }) : c ? /* @__PURE__ */ B.jsx("text", { x: "8", y: "11", textAnchor: "middle", fill: "currentColor", stroke: "none", fontSize: "8", fontWeight: "600", fontFamily: "var(--font-mono)", children: c }) : /* @__PURE__ */ B.jsx("path", { d: i === "folder" && r ? "M2 5V3h4l2 2h5v2M2 7h13l-2 6H2z" : fw[i] }),
    i === "branch" && /* @__PURE__ */ B.jsxs(B.Fragment, { children: [
      /* @__PURE__ */ B.jsx("circle", { cx: "4", cy: "3", r: "1.5" }),
      /* @__PURE__ */ B.jsx("circle", { cx: "4", cy: "13", r: "1.5" }),
      /* @__PURE__ */ B.jsx("circle", { cx: "12", cy: "3", r: "1.5" })
    ] }),
    i === "image" && /* @__PURE__ */ B.jsx("circle", { cx: "10.5", cy: "5", r: "1" })
  ] });
}
const pw = { unmodified: "", modified: "M", added: "A", deleted: "D", renamed: "R", copied: "C", typeChanged: "T", untracked: "U", ignored: "I", conflicted: "!" }, $m = (n) => typeof n == "string" ? pw[n] ?? "?" : "?", Wm = (n) => typeof n == "string" ? n === "unmodified" ? "unmodified" : n === "typeChanged" ? "type changed" : n : `unknown (${n.unknown})`;
function _h(n) {
  const a = $m(n.index), r = $m(n.worktree), i = a === "!" || r === "!", s = i ? "!" : n.staged && n.unstaged ? `${a || "?"}/${r || "?"}` : n.staged ? a : r || a, c = `Git · Index: ${Wm(n.index)}; working tree: ${Wm(n.worktree)}${n.originalPath ? `; from ${n.originalPath}` : ""}`, d = i || s.includes("D") ? "text-red" : s === "U" || s === "A" || s === "C" ? "text-green" : s.includes("?") || s === "I" ? "text-subtext-0" : "text-yellow";
  return { label: s, title: c, tone: d };
}
function hw(n) {
  const a = /* @__PURE__ */ new Map();
  for (const r of n) {
    const i = r.path.replace(/\/+$/, "");
    if (a.set(i, { ...a.get(i), entry: r }), !_h(r).label || r.index === "ignored" || r.worktree === "ignored") continue;
    const s = [i];
    r.originalPath && (r.index === "renamed" || r.worktree === "renamed") && s.push(r.originalPath);
    for (const c of s) {
      let d = c.lastIndexOf("/");
      for (; d > 0; ) {
        const u = c.slice(0, d), p = a.get(u);
        a.set(u, { ...p, containsChanges: !0, conflicted: p?.conflicted || r.index === "conflicted" || r.worktree === "conflicted" }), d = u.lastIndexOf("/");
      }
    }
  }
  return a;
}
function gw({ decoration: n, directory: a = !1 }) {
  if (!n) return null;
  if (a && n.containsChanges) return /* @__PURE__ */ B.jsx("span", { className: Mt("ml-1 size-1 shrink-0 rounded-full", n.conflicted ? "bg-red" : "bg-yellow"), role: "img", "aria-label": n.conflicted ? "Contains Git conflicts" : "Contains Git changes", title: n.conflicted ? "Contains Git conflicts" : "Contains Git changes", "data-testid": "file-git-summary" });
  if (!n.entry) return null;
  const { label: r, title: i, tone: s } = _h(n.entry);
  return r ? /* @__PURE__ */ B.jsx("span", { className: Mt("ml-1 shrink-0 text-[10px] tabular-nums [font-family:var(--font-mono)]", s), "aria-label": i, title: i, "data-testid": "file-git-marker", children: r }) : null;
}
const bw = "mode-switch group ml-auto flex items-center gap-[0.4rem] bg-transparent p-[0.2rem] [border:none] [font-family:inherit]", kh = "text-[0.72rem] font-semibold tracking-[0.03em] text-overlay-1 uppercase [transition:color_0.15s_ease]", vw = `${kh} group-aria-[checked=false]:text-accent`, yw = `${kh} group-aria-checked:text-accent`, xw = "relative h-[1.3rem] w-[2.4rem] shrink-0 rounded-[999px] border border-overlay-0 bg-surface-1 [transition:background_0.15s_ease] group-aria-checked:border-accent group-aria-checked:bg-panel-bg", ww = "absolute top-px left-px h-[1.1rem] w-[1.1rem] rounded-[50%] bg-fg [box-shadow:0_1px_2px_rgba(0,0,0,0.3)] [transition:transform_0.15s_ease,background_0.15s_ease] group-aria-checked:bg-accent group-aria-checked:[transform:translateX(1.1rem)]";
function _w({
  mode: n,
  onChange: a,
  testId: r = "mode-switch",
  disabled: i = !1
}) {
  const s = n === "cli";
  return /* @__PURE__ */ B.jsxs(
    "button",
    {
      type: "button",
      className: bw,
      "data-testid": r,
      role: "switch",
      "aria-checked": s,
      "aria-label": "Toggle UI / CLI mode",
      disabled: i,
      onClick: () => a(s ? "ui" : "cli"),
      children: [
        /* @__PURE__ */ B.jsx("span", { className: Mt("mode-switch__label mode-switch__label--ui", vw), children: "UI" }),
        /* @__PURE__ */ B.jsx("span", { className: Mt("mode-switch__track", xw), children: /* @__PURE__ */ B.jsx("span", { className: Mt("mode-switch__thumb", ww) }) }),
        /* @__PURE__ */ B.jsx("span", { className: Mt("mode-switch__label mode-switch__label--cli", yw), children: "CLI" })
      ]
    }
  );
}
const Nl = function(n, a) {
  let s = n;
  const c = fr[a];
  let d = null, u = 0, p = null;
  const v = [], b = {}, g = function(w, h) {
    u = s * 4 + 17, d = (function(x) {
      const z = new Array(x);
      for (let S = 0; S < x; S += 1) {
        z[S] = new Array(x);
        for (let M = 0; M < x; M += 1)
          z[S][M] = null;
      }
      return z;
    })(u), y(0, 0), y(u - 7, 0), y(0, u - 7), T(), N(), U(w, h), s >= 7 && C(w), p == null && (p = K(s, c, v)), E(p, h);
  }, y = function(w, h) {
    for (let x = -1; x <= 7; x += 1)
      if (!(w + x <= -1 || u <= w + x))
        for (let z = -1; z <= 7; z += 1)
          h + z <= -1 || u <= h + z || (0 <= x && x <= 6 && (z == 0 || z == 6) || 0 <= z && z <= 6 && (x == 0 || x == 6) || 2 <= x && x <= 4 && 2 <= z && z <= 4 ? d[w + x][h + z] = !0 : d[w + x][h + z] = !1);
  }, k = function() {
    let w = 0, h = 0;
    for (let x = 0; x < 8; x += 1) {
      g(!0, x);
      const z = ca.getLostPoint(b);
      (x == 0 || w > z) && (w = z, h = x);
    }
    return h;
  }, N = function() {
    for (let w = 8; w < u - 8; w += 1)
      d[w][6] == null && (d[w][6] = w % 2 == 0);
    for (let w = 8; w < u - 8; w += 1)
      d[6][w] == null && (d[6][w] = w % 2 == 0);
  }, T = function() {
    const w = ca.getPatternPosition(s);
    for (let h = 0; h < w.length; h += 1)
      for (let x = 0; x < w.length; x += 1) {
        const z = w[h], S = w[x];
        if (d[z][S] == null)
          for (let M = -2; M <= 2; M += 1)
            for (let H = -2; H <= 2; H += 1)
              M == -2 || M == 2 || H == -2 || H == 2 || M == 0 && H == 0 ? d[z + M][S + H] = !0 : d[z + M][S + H] = !1;
      }
  }, C = function(w) {
    const h = ca.getBCHTypeNumber(s);
    for (let x = 0; x < 18; x += 1) {
      const z = !w && (h >> x & 1) == 1;
      d[Math.floor(x / 3)][x % 3 + u - 8 - 3] = z;
    }
    for (let x = 0; x < 18; x += 1) {
      const z = !w && (h >> x & 1) == 1;
      d[x % 3 + u - 8 - 3][Math.floor(x / 3)] = z;
    }
  }, U = function(w, h) {
    const x = c << 3 | h, z = ca.getBCHTypeInfo(x);
    for (let S = 0; S < 15; S += 1) {
      const M = !w && (z >> S & 1) == 1;
      S < 6 ? d[S][8] = M : S < 8 ? d[S + 1][8] = M : d[u - 15 + S][8] = M;
    }
    for (let S = 0; S < 15; S += 1) {
      const M = !w && (z >> S & 1) == 1;
      S < 8 ? d[8][u - S - 1] = M : S < 9 ? d[8][15 - S - 1 + 1] = M : d[8][15 - S - 1] = M;
    }
    d[u - 8][8] = !w;
  }, E = function(w, h) {
    let x = -1, z = u - 1, S = 7, M = 0;
    const H = ca.getMaskFunction(h);
    for (let Z = u - 1; Z > 0; Z -= 2)
      for (Z == 6 && (Z -= 1); ; ) {
        for (let F = 0; F < 2; F += 1)
          if (d[z][Z - F] == null) {
            let R = !1;
            M < w.length && (R = (w[M] >>> S & 1) == 1), H(z, Z - F) && (R = !R), d[z][Z - F] = R, S -= 1, S == -1 && (M += 1, S = 7);
          }
        if (z += x, z < 0 || u <= z) {
          z -= x, x = -x;
          break;
        }
      }
  }, X = function(w, h) {
    let x = 0, z = 0, S = 0;
    const M = new Array(h.length), H = new Array(h.length);
    for (let j = 0; j < h.length; j += 1) {
      const V = h[j].dataCount, q = h[j].totalCount - V;
      z = Math.max(z, V), S = Math.max(S, q), M[j] = new Array(V);
      for (let tt = 0; tt < M[j].length; tt += 1)
        M[j][tt] = 255 & w.getBuffer()[tt + x];
      x += V;
      const Y = ca.getErrorCorrectPolynomial(q), I = xr(M[j], Y.getLength() - 1).mod(Y);
      H[j] = new Array(Y.getLength() - 1);
      for (let tt = 0; tt < H[j].length; tt += 1) {
        const lt = tt + I.getLength() - H[j].length;
        H[j][tt] = lt >= 0 ? I.getAt(lt) : 0;
      }
    }
    let Z = 0;
    for (let j = 0; j < h.length; j += 1)
      Z += h[j].totalCount;
    const F = new Array(Z);
    let R = 0;
    for (let j = 0; j < z; j += 1)
      for (let V = 0; V < h.length; V += 1)
        j < M[V].length && (F[R] = M[V][j], R += 1);
    for (let j = 0; j < S; j += 1)
      for (let V = 0; V < h.length; V += 1)
        j < H[V].length && (F[R] = H[V][j], R += 1);
    return F;
  }, K = function(w, h, x) {
    const z = Fm.getRSBlocks(w, h), S = Im();
    for (let H = 0; H < x.length; H += 1) {
      const Z = x[H];
      S.put(Z.getMode(), 4), S.put(Z.getLength(), ca.getLengthInBits(Z.getMode(), w)), Z.write(S);
    }
    let M = 0;
    for (let H = 0; H < z.length; H += 1)
      M += z[H].dataCount;
    if (S.getLengthInBits() > M * 8)
      throw "code length overflow. (" + S.getLengthInBits() + ">" + M * 8 + ")";
    for (S.getLengthInBits() + 4 <= M * 8 && S.put(0, 4); S.getLengthInBits() % 8 != 0; )
      S.putBit(!1);
    for (; !(S.getLengthInBits() >= M * 8 || (S.put(236, 8), S.getLengthInBits() >= M * 8)); )
      S.put(17, 8);
    return X(S, z);
  };
  b.addData = function(w, h) {
    h = h || "Byte";
    let x = null;
    switch (h) {
      case "Numeric":
        x = kw(w);
        break;
      case "Alphanumeric":
        x = Sw(w);
        break;
      case "Byte":
        x = Ew(w);
        break;
      case "Kanji":
        x = Nw(w);
        break;
      default:
        throw "mode:" + h;
    }
    v.push(x), p = null;
  }, b.isDark = function(w, h) {
    if (w < 0 || u <= w || h < 0 || u <= h)
      throw w + "," + h;
    return d[w][h];
  }, b.getModuleCount = function() {
    return u;
  }, b.make = function() {
    if (s < 1) {
      let w = 1;
      for (; w < 40; w++) {
        const h = Fm.getRSBlocks(w, c), x = Im();
        for (let S = 0; S < v.length; S++) {
          const M = v[S];
          x.put(M.getMode(), 4), x.put(M.getLength(), ca.getLengthInBits(M.getMode(), w)), M.write(x);
        }
        let z = 0;
        for (let S = 0; S < h.length; S++)
          z += h[S].dataCount;
        if (x.getLengthInBits() <= z * 8)
          break;
      }
      s = w;
    }
    g(!1, k());
  }, b.createTableTag = function(w, h) {
    w = w || 2, h = typeof h > "u" ? w * 4 : h;
    let x = "";
    x += '<table style="', x += " border-width: 0px; border-style: none;", x += " border-collapse: collapse;", x += " padding: 0px; margin: " + h + "px;", x += '">', x += "<tbody>";
    for (let z = 0; z < b.getModuleCount(); z += 1) {
      x += "<tr>";
      for (let S = 0; S < b.getModuleCount(); S += 1)
        x += '<td style="', x += " border-width: 0px; border-style: none;", x += " border-collapse: collapse;", x += " padding: 0px; margin: 0px;", x += " width: " + w + "px;", x += " height: " + w + "px;", x += " background-color: ", x += b.isDark(z, S) ? "#000000" : "#ffffff", x += ";", x += '"/>';
      x += "</tr>";
    }
    return x += "</tbody>", x += "</table>", x;
  }, b.createSvgTag = function(w, h, x, z) {
    let S = {};
    typeof arguments[0] == "object" && (S = arguments[0], w = S.cellSize, h = S.margin, x = S.alt, z = S.title), w = w || 2, h = typeof h > "u" ? w * 4 : h, x = typeof x == "string" ? { text: x } : x || {}, x.text = x.text || null, x.id = x.text ? x.id || "qrcode-description" : null, z = typeof z == "string" ? { text: z } : z || {}, z.text = z.text || null, z.id = z.text ? z.id || "qrcode-title" : null;
    const M = b.getModuleCount() * w + h * 2;
    let H, Z, F, R, j = "", V;
    for (V = "l" + w + ",0 0," + w + " -" + w + ",0 0,-" + w + "z ", j += '<svg version="1.1" xmlns="http://www.w3.org/2000/svg"', j += S.scalable ? "" : ' width="' + M + 'px" height="' + M + 'px"', j += ' viewBox="0 0 ' + M + " " + M + '" ', j += ' preserveAspectRatio="xMinYMin meet"', j += z.text || x.text ? ' role="img" aria-labelledby="' + G([z.id, x.id].join(" ").trim()) + '"' : "", j += ">", j += z.text ? '<title id="' + G(z.id) + '">' + G(z.text) + "</title>" : "", j += x.text ? '<description id="' + G(x.id) + '">' + G(x.text) + "</description>" : "", j += '<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>', j += '<path d="', F = 0; F < b.getModuleCount(); F += 1)
      for (R = F * w + h, H = 0; H < b.getModuleCount(); H += 1)
        b.isDark(F, H) && (Z = H * w + h, j += "M" + Z + "," + R + V);
    return j += '" stroke="transparent" fill="black"/>', j += "</svg>", j;
  }, b.createDataURL = function(w, h) {
    w = w || 2, h = typeof h > "u" ? w * 4 : h;
    const x = b.getModuleCount() * w + h * 2, z = h, S = x - h;
    return Mw(x, x, function(M, H) {
      if (z <= M && M < S && z <= H && H < S) {
        const Z = Math.floor((M - z) / w), F = Math.floor((H - z) / w);
        return b.isDark(F, Z) ? 0 : 1;
      } else
        return 1;
    });
  }, b.createImgTag = function(w, h, x) {
    w = w || 2, h = typeof h > "u" ? w * 4 : h;
    const z = b.getModuleCount() * w + h * 2;
    let S = "";
    return S += "<img", S += ' src="', S += b.createDataURL(w, h), S += '"', S += ' width="', S += z, S += '"', S += ' height="', S += z, S += '"', x && (S += ' alt="', S += G(x), S += '"'), S += "/>", S;
  };
  const G = function(w) {
    let h = "";
    for (let x = 0; x < w.length; x += 1) {
      const z = w.charAt(x);
      switch (z) {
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
          h += z;
          break;
      }
    }
    return h;
  }, W = function(w) {
    w = typeof w > "u" ? 2 : w;
    const x = b.getModuleCount() * 1 + w * 2, z = w, S = x - w;
    let M, H, Z, F, R;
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
    let q = "";
    for (M = 0; M < x; M += 2) {
      for (Z = Math.floor((M - z) / 1), F = Math.floor((M + 1 - z) / 1), H = 0; H < x; H += 1)
        R = "█", z <= H && H < S && z <= M && M < S && b.isDark(Z, Math.floor((H - z) / 1)) && (R = " "), z <= H && H < S && z <= M + 1 && M + 1 < S && b.isDark(F, Math.floor((H - z) / 1)) ? R += " " : R += "█", q += w < 1 && M + 1 >= S ? V[R] : j[R];
      q += `
`;
    }
    return x % 2 && w > 0 ? q.substring(0, q.length - x - 1) + Array(x + 1).join("▀") : q.substring(0, q.length - 1);
  };
  return b.createASCII = function(w, h) {
    if (w = w || 1, w < 2)
      return W(h);
    w -= 1, h = typeof h > "u" ? w * 2 : h;
    const x = b.getModuleCount() * w + h * 2, z = h, S = x - h;
    let M, H, Z, F;
    const R = Array(w + 1).join("██"), j = Array(w + 1).join("  ");
    let V = "", q = "";
    for (M = 0; M < x; M += 1) {
      for (Z = Math.floor((M - z) / w), q = "", H = 0; H < x; H += 1)
        F = 1, z <= H && H < S && z <= M && M < S && b.isDark(Z, Math.floor((H - z) / w)) && (F = 0), q += F ? R : j;
      for (Z = 0; Z < w; Z += 1)
        V += q + `
`;
    }
    return V.substring(0, V.length - 1);
  }, b.renderTo2dContext = function(w, h) {
    h = h || 2;
    const x = b.getModuleCount();
    for (let z = 0; z < x; z++)
      for (let S = 0; S < x; S++)
        w.fillStyle = b.isDark(z, S) ? "black" : "white", w.fillRect(S * h, z * h, h, h);
  }, b;
};
Nl.stringToBytes = function(n) {
  const a = [];
  for (let r = 0; r < n.length; r += 1) {
    const i = n.charCodeAt(r);
    a.push(i & 255);
  }
  return a;
};
Nl.createStringToBytes = function(n, a) {
  const r = (function() {
    const s = Tw(n), c = function() {
      const p = s.read();
      if (p == -1) throw "eof";
      return p;
    };
    let d = 0;
    const u = {};
    for (; ; ) {
      const p = s.read();
      if (p == -1) break;
      const v = c(), b = c(), g = c(), y = String.fromCharCode(p << 8 | v), k = b << 8 | g;
      u[y] = k, d += 1;
    }
    if (d != a)
      throw d + " != " + a;
    return u;
  })(), i = 63;
  return function(s) {
    const c = [];
    for (let d = 0; d < s.length; d += 1) {
      const u = s.charCodeAt(d);
      if (u < 128)
        c.push(u);
      else {
        const p = r[s.charAt(d)];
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
  ], a = 1335, r = 7973, i = 21522, s = {}, c = function(d) {
    let u = 0;
    for (; d != 0; )
      u += 1, d >>>= 1;
    return u;
  };
  return s.getBCHTypeInfo = function(d) {
    let u = d << 10;
    for (; c(u) - c(a) >= 0; )
      u ^= a << c(u) - c(a);
    return (d << 10 | u) ^ i;
  }, s.getBCHTypeNumber = function(d) {
    let u = d << 12;
    for (; c(u) - c(r) >= 0; )
      u ^= r << c(u) - c(r);
    return d << 12 | u;
  }, s.getPatternPosition = function(d) {
    return n[d - 1];
  }, s.getMaskFunction = function(d) {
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
  }, s.getErrorCorrectPolynomial = function(d) {
    let u = xr([1], 0);
    for (let p = 0; p < d; p += 1)
      u = u.multiply(xr([1, ua.gexp(p)], 0));
    return u;
  }, s.getLengthInBits = function(d, u) {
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
  }, s.getLostPoint = function(d) {
    const u = d.getModuleCount();
    let p = 0;
    for (let g = 0; g < u; g += 1)
      for (let y = 0; y < u; y += 1) {
        let k = 0;
        const N = d.isDark(g, y);
        for (let T = -1; T <= 1; T += 1)
          if (!(g + T < 0 || u <= g + T))
            for (let C = -1; C <= 1; C += 1)
              y + C < 0 || u <= y + C || T == 0 && C == 0 || N == d.isDark(g + T, y + C) && (k += 1);
        k > 5 && (p += 3 + k - 5);
      }
    for (let g = 0; g < u - 1; g += 1)
      for (let y = 0; y < u - 1; y += 1) {
        let k = 0;
        d.isDark(g, y) && (k += 1), d.isDark(g + 1, y) && (k += 1), d.isDark(g, y + 1) && (k += 1), d.isDark(g + 1, y + 1) && (k += 1), (k == 0 || k == 4) && (p += 3);
      }
    for (let g = 0; g < u; g += 1)
      for (let y = 0; y < u - 6; y += 1)
        d.isDark(g, y) && !d.isDark(g, y + 1) && d.isDark(g, y + 2) && d.isDark(g, y + 3) && d.isDark(g, y + 4) && !d.isDark(g, y + 5) && d.isDark(g, y + 6) && (p += 40);
    for (let g = 0; g < u; g += 1)
      for (let y = 0; y < u - 6; y += 1)
        d.isDark(y, g) && !d.isDark(y + 1, g) && d.isDark(y + 2, g) && d.isDark(y + 3, g) && d.isDark(y + 4, g) && !d.isDark(y + 5, g) && d.isDark(y + 6, g) && (p += 40);
    let v = 0;
    for (let g = 0; g < u; g += 1)
      for (let y = 0; y < u; y += 1)
        d.isDark(y, g) && (v += 1);
    const b = Math.abs(100 * v / u / u - 50) / 5;
    return p += b * 10, p;
  }, s;
})(), ua = (function() {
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
})(), xr = function(n, a) {
  if (typeof n.length > "u")
    throw n.length + "/" + a;
  const r = (function() {
    let s = 0;
    for (; s < n.length && n[s] == 0; )
      s += 1;
    const c = new Array(n.length - s + a);
    for (let d = 0; d < n.length - s; d += 1)
      c[d] = n[d + s];
    return c;
  })(), i = {};
  return i.getAt = function(s) {
    return r[s];
  }, i.getLength = function() {
    return r.length;
  }, i.multiply = function(s) {
    const c = new Array(i.getLength() + s.getLength() - 1);
    for (let d = 0; d < i.getLength(); d += 1)
      for (let u = 0; u < s.getLength(); u += 1)
        c[d + u] ^= ua.gexp(ua.glog(i.getAt(d)) + ua.glog(s.getAt(u)));
    return xr(c, 0);
  }, i.mod = function(s) {
    if (i.getLength() - s.getLength() < 0)
      return i;
    const c = ua.glog(i.getAt(0)) - ua.glog(s.getAt(0)), d = new Array(i.getLength());
    for (let u = 0; u < i.getLength(); u += 1)
      d[u] = i.getAt(u);
    for (let u = 0; u < s.getLength(); u += 1)
      d[u] ^= ua.gexp(ua.glog(s.getAt(u)) + c);
    return xr(d, 0).mod(s);
  }, i;
}, Fm = (function() {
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
    const d = {};
    return d.totalCount = s, d.dataCount = c, d;
  }, r = {}, i = function(s, c) {
    switch (c) {
      case fr.L:
        return n[(s - 1) * 4 + 0];
      case fr.M:
        return n[(s - 1) * 4 + 1];
      case fr.Q:
        return n[(s - 1) * 4 + 2];
      case fr.H:
        return n[(s - 1) * 4 + 3];
      default:
        return;
    }
  };
  return r.getRSBlocks = function(s, c) {
    const d = i(s, c);
    if (typeof d > "u")
      throw "bad rs block @ typeNumber:" + s + "/errorCorrectionLevel:" + c;
    const u = d.length / 3, p = [];
    for (let v = 0; v < u; v += 1) {
      const b = d[v * 3 + 0], g = d[v * 3 + 1], y = d[v * 3 + 2];
      for (let k = 0; k < b; k += 1)
        p.push(a(g, y));
    }
    return p;
  }, r;
})(), Im = function() {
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
}, kw = function(n) {
  const a = we.MODE_NUMBER, r = n, i = {};
  i.getMode = function() {
    return a;
  }, i.getLength = function(d) {
    return r.length;
  }, i.write = function(d) {
    const u = r;
    let p = 0;
    for (; p + 2 < u.length; )
      d.put(s(u.substring(p, p + 3)), 10), p += 3;
    p < u.length && (u.length - p == 1 ? d.put(s(u.substring(p, p + 1)), 4) : u.length - p == 2 && d.put(s(u.substring(p, p + 2)), 7));
  };
  const s = function(d) {
    let u = 0;
    for (let p = 0; p < d.length; p += 1)
      u = u * 10 + c(d.charAt(p));
    return u;
  }, c = function(d) {
    if ("0" <= d && d <= "9")
      return d.charCodeAt(0) - 48;
    throw "illegal char :" + d;
  };
  return i;
}, Sw = function(n) {
  const a = we.MODE_ALPHA_NUM, r = n, i = {};
  i.getMode = function() {
    return a;
  }, i.getLength = function(c) {
    return r.length;
  }, i.write = function(c) {
    const d = r;
    let u = 0;
    for (; u + 1 < d.length; )
      c.put(
        s(d.charAt(u)) * 45 + s(d.charAt(u + 1)),
        11
      ), u += 2;
    u < d.length && c.put(s(d.charAt(u)), 6);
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
}, Ew = function(n) {
  const a = we.MODE_8BIT_BYTE, r = Nl.stringToBytes(n), i = {};
  return i.getMode = function() {
    return a;
  }, i.getLength = function(s) {
    return r.length;
  }, i.write = function(s) {
    for (let c = 0; c < r.length; c += 1)
      s.put(r[c], 8);
  }, i;
}, Nw = function(n) {
  const a = we.MODE_KANJI, r = Nl.stringToBytes;
  (function(c, d) {
    const u = r(c);
    if (u.length != 2 || (u[0] << 8 | u[1]) != d)
      throw "sjis not supported.";
  })("友", 38726);
  const i = r(n), s = {};
  return s.getMode = function() {
    return a;
  }, s.getLength = function(c) {
    return ~~(i.length / 2);
  }, s.write = function(c) {
    const d = i;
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
  }, s;
}, Sh = function() {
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
}, zw = function() {
  let n = 0, a = 0, r = 0, i = "";
  const s = {}, c = function(u) {
    i += String.fromCharCode(d(u & 63));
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
  return s.writeByte = function(u) {
    for (n = n << 8 | u & 255, a += 8, r += 1; a >= 6; )
      c(n >>> a - 6), a -= 6;
  }, s.flush = function() {
    if (a > 0 && (c(n << 6 - a), n = 0, a = 0), r % 3 != 0) {
      const u = 3 - r % 3;
      for (let p = 0; p < u; p += 1)
        i += "=";
    }
  }, s.toString = function() {
    return i;
  }, s;
}, Tw = function(n) {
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
      i = i << 6 | d(p.charCodeAt(0)), s += 6;
    }
    const u = i >>> s - 8 & 255;
    return s -= 8, u;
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
}, Cw = function(n, a) {
  const r = n, i = a, s = new Array(n * a), c = {};
  c.setPixel = function(v, b, g) {
    s[b * r + v] = g;
  }, c.write = function(v) {
    v.writeString("GIF87a"), v.writeShort(r), v.writeShort(i), v.writeByte(128), v.writeByte(0), v.writeByte(0), v.writeByte(0), v.writeByte(0), v.writeByte(0), v.writeByte(255), v.writeByte(255), v.writeByte(255), v.writeString(","), v.writeShort(0), v.writeShort(0), v.writeShort(r), v.writeShort(i), v.writeByte(0);
    const b = 2, g = u(b);
    v.writeByte(b);
    let y = 0;
    for (; g.length - y > 255; )
      v.writeByte(255), v.writeBytes(g, y, 255), y += 255;
    v.writeByte(g.length - y), v.writeBytes(g, y, g.length - y), v.writeByte(0), v.writeString(";");
  };
  const d = function(v) {
    const b = v;
    let g = 0, y = 0;
    const k = {};
    return k.write = function(N, T) {
      if (N >>> T)
        throw "length over";
      for (; g + T >= 8; )
        b.writeByte(255 & (N << g | y)), T -= 8 - g, N >>>= 8 - g, y = 0, g = 0;
      y = N << g | y, g = g + T;
    }, k.flush = function() {
      g > 0 && b.writeByte(y);
    }, k;
  }, u = function(v) {
    const b = 1 << v, g = (1 << v) + 1;
    let y = v + 1;
    const k = p();
    for (let E = 0; E < b; E += 1)
      k.add(String.fromCharCode(E));
    k.add(String.fromCharCode(b)), k.add(String.fromCharCode(g));
    const N = Sh(), T = d(N);
    T.write(b, y);
    let C = 0, U = String.fromCharCode(s[C]);
    for (C += 1; C < s.length; ) {
      const E = String.fromCharCode(s[C]);
      C += 1, k.contains(U + E) ? U = U + E : (T.write(k.indexOf(U), y), k.size() < 4095 && (k.size() == 1 << y && (y += 1), k.add(U + E)), U = E);
    }
    return T.write(k.indexOf(U), y), T.write(g, y), T.flush(), N.toByteArray();
  }, p = function() {
    const v = {};
    let b = 0;
    const g = {};
    return g.add = function(y) {
      if (g.contains(y))
        throw "dup key:" + y;
      v[y] = b, b += 1;
    }, g.size = function() {
      return b;
    }, g.indexOf = function(y) {
      return v[y];
    }, g.contains = function(y) {
      return typeof v[y] < "u";
    }, g;
  };
  return c;
}, Mw = function(n, a, r) {
  const i = Cw(n, a);
  for (let u = 0; u < a; u += 1)
    for (let p = 0; p < n; p += 1)
      i.setPixel(p, u, r(p, u));
  const s = Sh();
  i.write(s);
  const c = zw(), d = s.toByteArray();
  for (let u = 0; u < d.length; u += 1)
    c.writeByte(d[u]);
  return c.flush(), "data:image/gif;base64," + c;
};
Nl.stringToBytes;
function Aw({ text: n }) {
  const { size: a, path: r } = D.useMemo(() => {
    const i = Nl(0, "M");
    i.addData(n), i.make();
    const s = i.getModuleCount();
    let c = "";
    for (let d = 0; d < s; d++)
      for (let u = 0; u < s; u++) i.isDark(d, u) && (c += `M${u} ${d}h1v1h-1z`);
    return { size: s, path: c };
  }, [n]);
  return /* @__PURE__ */ B.jsxs(
    "svg",
    {
      viewBox: `-4 -4 ${a + 8} ${a + 8}`,
      shapeRendering: "crispEdges",
      role: "img",
      "aria-label": "Pairing QR code",
      "data-testid": "pair-qr",
      className: "h-44 w-44 shrink-0 rounded-ui",
      children: [
        /* @__PURE__ */ B.jsx("rect", { x: -4, y: -4, width: a + 8, height: a + 8, fill: "#fff" }),
        /* @__PURE__ */ B.jsx("path", { d: r, fill: "#000" })
      ]
    }
  );
}
const wr = D.createContext(""), Ac = (n, a) => typeof n == "string" && n.toLowerCase().includes(a);
function jw({ title: n, description: a, children: r, testId: i, ariaLabel: s }) {
  const c = D.useContext(wr), d = c !== "" && Ac(n, c);
  return (
    // While searching, a group with no matching row (and no matching title) hides itself.
    /* @__PURE__ */ B.jsxs("section", { className: c && !d ? "mb-8 not-has-[[data-setting-row]]:hidden" : "mb-8", "data-testid": i, "aria-label": s, children: [
      n && /* @__PURE__ */ B.jsx("h3", { className: `m-0 text-[0.9rem] font-medium text-fg ${a ? "mb-1" : "mb-3"}`, children: n }),
      a && /* @__PURE__ */ B.jsx("p", { className: "m-0 mb-3 text-[0.8rem] text-subtext-0", children: a }),
      /* @__PURE__ */ B.jsx("div", { className: "rounded-ui bg-surface-0 px-4", children: /* @__PURE__ */ B.jsx(wr.Provider, { value: d ? "" : c, children: r }) })
    ] })
  );
}
const Ow = /* @__PURE__ */ new Set(["input", "select", "textarea"]), Rw = (n, a) => {
  if (!D.isValidElement(n) || typeof n.type != "string" || !Ow.has(n.type)) return n;
  const r = n.props;
  return r["aria-label"] || r["aria-labelledby"] ? n : D.cloneElement(n, { "aria-labelledby": a });
};
function Dw({ title: n, description: a, children: r, testId: i }) {
  const s = D.useContext(wr), c = D.useId();
  return s && !Ac(n, s) && !Ac(a, s) ? null : /* @__PURE__ */ B.jsxs("div", { "data-setting-row": !0, "data-testid": i, className: "flex items-center justify-between gap-6 py-[0.8rem] max-[700px]:flex-wrap max-[700px]:gap-y-2", children: [
    /* @__PURE__ */ B.jsxs("div", { className: "min-w-0 max-[700px]:flex-1 max-[700px]:basis-56", children: [
      /* @__PURE__ */ B.jsx("div", { id: c, className: "text-[0.85rem] text-fg", children: n }),
      a && /* @__PURE__ */ B.jsx("div", { className: "mt-[0.15rem] text-[0.75rem] text-subtext-0", children: a })
    ] }),
    r && /* @__PURE__ */ B.jsx("div", { className: "flex shrink-0 items-center gap-2", children: D.Children.map(r, (d) => Rw(d, c)) })
  ] });
}
function Bw({ checked: n, onChange: a, testId: r, label: i, disabled: s }) {
  return /* @__PURE__ */ B.jsx(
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
const Hw = () => D.useContext(wr), Uw = {
  select: Ic,
  selectHost: Dx,
  input: Bx,
  inputPort: Hx,
  inputWide: Ux,
  addRow: qx,
  list: Lx,
  hostRow: Yx,
  name: Kx,
  addr: Vx,
  muted: Ox,
  empty: Rx,
  primary: Qx,
  secondary: Xx,
  danger: Zx,
  catalogToggle: jx
};
//! State the host keeps for a resource rather than for one view of it (`useResourceState`, `@perch/sdk` 1.4): a
//! review's unsent commit message and comment, its pending batch and its operation id, keyed by the screen's
//! own name for the resource (`review:<workspace>:commit`). Every view and copy that names the same key shares the
//! value, and it outlives a reload or swap of the screen's code, a released hidden copy and the phone/desktop
//! layouts trading places. In memory: a page reload starts empty (durable drafts live in their own services).
const qw = 512, yn = globalThis.__perchResources ??= /* @__PURE__ */ new Map(), gr = /* @__PURE__ */ new Map();
function Eh(n, a) {
  yn.delete(n), yn.set(n, a);
  for (const r of yn.keys()) {
    if (yn.size <= qw) break;
    gr.get(r)?.size || yn.delete(r);
  }
}
function Lw(n, a) {
  return yn.has(n) ? yn.get(n) : a;
}
function Gw(n, a, r) {
  const i = Lw(n, r), s = typeof a == "function" ? a(i) : a;
  if (!(yn.has(n) && Object.is(s, i))) {
    Eh(n, s);
    for (const c of [...gr.get(n) ?? []]) c();
  }
}
function Yw(n, a) {
  if (typeof n != "string" || !n) throw new Error("useResourceState needs a non-empty key.");
  yn.has(n) || Eh(n, a);
  const r = D.useCallback((c) => {
    const d = gr.get(n) ?? /* @__PURE__ */ new Set();
    return gr.set(n, d), d.add(c), () => {
      d.delete(c), d.size || gr.delete(n);
    };
  }, [n]), i = D.useSyncExternalStore(r, () => yn.get(n)), s = D.useCallback((c) => Gw(n, c, a), [n]);
  return [i, s];
}
const Kw = "[--radius:var(--radius-pane)] rounded-soft bg-surface-1/70 shadow-[0_6px_20px_rgba(0,0,0,0.3)] backdrop-blur-xl backdrop-saturate-150", Vw = "hover:bg-transparent hover:text-subtext-0 active:bg-surface-1 active:text-fg";
function Qw(n, a = 48, r) {
  const i = r?.replace(/\/+$/, ""), s = i && n === i ? "~" : i && n.startsWith(`${i}/`) ? `~${n.slice(i.length)}` : n;
  if (s.length <= a) return s;
  const [c = "", ...d] = s.split("/"), u = [d.pop() ?? ""];
  for (; d.length && `${c}/…/${d[d.length - 1]}/${u.join("/")}`.length <= a; ) u.unshift(d.pop());
  const p = u.join("/"), v = a - c.length - 3;
  if (p.length <= v) return `${c}/…/${p}`;
  const b = Math.max(1, Math.floor((v - 1) / 2));
  return `${c}/…/${p.slice(0, Math.max(1, v - 1 - b))}…${p.slice(-b)}`;
}
//! The native `ws.ts` for the web's chat modules (`chatSession.ts` and what it imports): no socket of its own. A message
//! goes to the core through the window (`perch.chatExchange`): the agent's `agent.ui.*` and any that carries an input
//! lease (`generation`) on the agent tab's own terminal connection, which holds that lease, and the rest on the
//! window's. The core's reply comes back to the modules' `onMessage` listeners under the request id they sent.
const jc = /* @__PURE__ */ new Set(), Pm = /* @__PURE__ */ new Set(), Xw = (n) => n.type.startsWith("agent.ui.") || Object.hasOwn(n, "generation");
function rs(n) {
  for (const a of [...jc])
    try {
      a(n);
    } catch (r) {
      console.error(`chat: ${r?.message ?? r}`);
    }
}
let tp = null;
function Zw() {
  const n = ot().chatBroadcasts(tp);
  tp = n.seq;
  for (const a of n.messages) rs(a);
}
async function nu(n) {
  const a = await ot().chatExchange(n.sessionId ?? "", n, Xw(n));
  return a && typeof a == "object" && n.requestId !== void 0 ? { ...a, requestId: n.requestId } : a;
}
const Xt = {
  send(n) {
    nu(n).then(rs, (a) => {
      n.requestId !== void 0 && rs({ type: "error", requestId: n.requestId, message: String(a?.message ?? a) });
    });
  },
  onMessage(n) {
    return jc.add(n), () => jc.delete(n);
  },
  // ponytail: the window's connection drops are not told here; a request the core never answers times out as the
  // web's does. Tell these listeners from `chatStore().connected` if a module needs the drop itself.
  onConnectionChange(n) {
    return Pm.add(n), () => Pm.delete(n);
  }
};
//! The native `store` for the web's chat modules: the parts of the web's Zustand store they read (`usePerchStore`),
//! from the window's own data (`perch.chatStore()`), plus the composer's commands (`commands.list`) asked here.
let br = {};
const oc = /* @__PURE__ */ new Set(), Oc = /* @__PURE__ */ new Set(), Jw = () => {
  for (const n of [...Oc]) n();
};
function $w(n) {
  !n || oc.has(n) || (oc.add(n), nu({ type: "commands.list", sessionId: n }).then((a) => {
    a?.type === "commands.list" && (br = { ...br, [n]: { claude: a.claude ?? [], codex: a.codex ?? [], pi: a.pi ?? [], omp: a.omp ?? [] } }, Jw());
  }, () => oc.delete(n)));
}
const Ww = (n) => {
  ot().command("session.open", { id: n });
};
let Bi = null;
function Nh() {
  const n = ot().chatStore();
  if (Bi?.window === n && Bi.commands === br) return Bi.state;
  const a = {
    connected: n.connected,
    sessions: n.sessions,
    activeHostId: "local",
    workspaceProjects: n.workspaceProjects,
    serverInfo: { capabilities: n.capabilities },
    workspaceCapabilitiesByHost: n.hostCapabilities,
    sessionCommands: br,
    fetchCommands: $w,
    switchSession: Ww
  };
  return Bi = { window: n, commands: br, state: a }, a;
}
function Fw(n) {
  Oc.add(n);
  const a = ot().subscribe(n);
  return () => {
    Oc.delete(n), a();
  };
}
function Ut(n) {
  return D.useSyncExternalStore(Fw, () => n(Nh()));
}
Ut.getState = Nh;
//! The native `agentTerminals.ts`: the chat does not open a terminal of its own. It rides on the one its tab already
//! attached (`perch.chatView`: attached, who holds the input), so switching between the tab's Chat and Terminal opens,
//! releases and resizes nothing, and typing in either is one input lease (the window fills a frame's `generation`).
function Iw(n) {
  return ot().chatView(n)?.controlling ? null : void 0;
}
function Pw(n) {
  return D.useSyncExternalStore((a) => ot().subscribe(a), () => !ot().chatView(n)?.down);
}
function t4(n, a, r, i, s, c, d) {
  let u = !1, p = !1, v = null, b = !1, g;
  const y = new Promise((T) => {
    g = T;
  }), k = () => {
    if (u) return;
    Zw();
    const T = ot().chatView(n);
    T !== v && (v = T, ds(() => {
      !p && T.live && (p = !0, s(n, T.lifecycle ?? {}, ""), g()), p && d(T.lifecycle, T.controlling, !1);
    }), T.exited && !b && rs({ type: "terminal.exit", terminalId: n }), b = T.exited);
  }, N = ot().subscribe(k);
  return k(), {
    ready: y,
    release: () => {
      u = !0, N();
    },
    takeControl: async (T = !1) => {
      const C = ot().chatView(n);
      u || C.controlling || T && C.inputElsewhere || ot().chatTakeControl(n);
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
class Vi extends Error {
  constructor(a, r = !1) {
    super(a), this.uncertain = r;
  }
}
function ep(n, a, r, i, s) {
  const c = i.filter(([d, u]) => s.get(d)?.[0] !== u).map(([d]) => d);
  if (c.length) for (const [d, u, p] of ot().chatParts(n, a, r, c)) s.set(d, [u, p]);
  if (s.size > i.length) {
    const d = new Set(i.map(([u]) => u));
    for (const u of s.keys()) d.has(u) || s.delete(u);
  }
  return i.map(([d]) => s.get(d)?.[1]).filter((d) => d !== void 0);
}
function e4(n, a, r) {
  const i = /* @__PURE__ */ new Map(), s = /* @__PURE__ */ new Map();
  let c = null, d = !1;
  const u = () => {
    if (d) return;
    const v = ot().chatFeed(n, a);
    if (!v || v.revision === c) return;
    c = v.revision;
    const b = { ...v.head, messages: ep(n, a, "messages", v.messages, i) };
    v.head.transcript && (b.transcript = { ...v.head.transcript, blocks: ep(n, a, "blocks", v.blocks, s) }), ds(() => r(b));
  }, p = ot().subscribe(u);
  return u(), () => {
    d = !0, p();
  };
}
const n4 = 15e3;
let cc = 0;
function Gn(n) {
  return cc >= 32 ? Promise.reject(new Error("Too many pending actions. Wait for the CLI to respond.")) : (cc++, new Promise((a, r) => {
    const i = setTimeout(() => r(new Vi("The CLI has not confirmed this action. Reconnect to inspect the conversation before sending again.", !0)), n4);
    nu(n).then((s) => {
      s?.type === "error" ? r(new Vi(s.message, s.code === "native_ui_delivery_unconfirmed")) : s?.sessionId !== n.sessionId || s.type === "agent.ui.snapshot" && s.providerId !== n.providerId ? r(new Error("Unexpected native CLI response")) : a(s);
    }, (s) => {
      const c = String(s?.message ?? s);
      r(new Vi(c, !c.includes("Nothing was sent")));
    }).finally(() => {
      clearTimeout(i), cc--;
    });
  }));
}
const a4 = "perch.sendWhileWorking", l4 = () => {
  try {
    return localStorage.getItem(a4) === "queue" ? "queue" : "steer";
  } catch {
    return "steer";
  }
};
let r4 = l4();
const np = /* @__PURE__ */ new Set(), i4 = () => D.useSyncExternalStore((n) => (np.add(n), () => {
  np.delete(n);
}), () => r4), s4 = (n, a) => a ? n === "steer" ? "queue" : "steer" : n;
function Qt() {
  if (typeof crypto < "u" && typeof crypto.randomUUID == "function")
    return crypto.randomUUID();
  const n = new Uint8Array(16);
  crypto.getRandomValues(n), n[6] = n[6] & 15 | 64, n[8] = n[8] & 63 | 128;
  const a = Array.from(n, (r) => r.toString(16).padStart(2, "0")).join("");
  return `${a.slice(0, 8)}-${a.slice(8, 12)}-${a.slice(12, 16)}-${a.slice(16, 20)}-${a.slice(20)}`;
}
const o4 = "perch.viewerId";
let c4;
function u4() {
  try {
    return sessionStorage.getItem(o4) ?? void 0;
  } catch {
    return;
  }
}
const d4 = () => c4 ??= u4() ?? Qt(), zh = (n) => `${n}@${d4()}`;
function f4(n, a) {
  return `
${n}
`.includes(`
${a}
`) ? n : n ? `${n}
${a}` : a;
}
const Th = "perch.nativeDrafts", m4 = 50, p4 = 168 * 36e5;
function Ch(n) {
  try {
    const a = JSON.parse(localStorage.getItem(zh(Th)) ?? "{}");
    return !a || typeof a != "object" ? {} : Object.fromEntries(Object.entries(a).filter(([, r]) => typeof r?.text == "string" && n - r.at < p4));
  } catch {
    return {};
  }
}
function h4(n, a = Date.now()) {
  const r = Ch(a)[n];
  return { text: r?.text ?? "", ...typeof r?.operationId == "string" && r.operationId ? { operationId: r.operationId } : {} };
}
function Mh(n, a, r = Date.now(), i) {
  const s = Ch(r);
  a.trim() ? s[n] = { text: a, at: r, ...i ? { operationId: i } : {} } : delete s[n];
  const c = Object.entries(s).sort((d, u) => u[1].at - d[1].at).slice(0, m4);
  try {
    localStorage.setItem(zh(Th), JSON.stringify(Object.fromEntries(c)));
  } catch {
  }
}
function ap(n, a, r) {
  const i = n.slice(0, Math.max(0, Math.min(a, n.length))), s = i.lastIndexOf(r);
  if (s === -1) return null;
  const c = i.slice(s + r.length);
  return /\s/.test(c) || s > 0 && !/\s/.test(i[s - 1]) ? null : { start: s, query: c };
}
const g4 = 200;
function b4(n, a) {
  const r = a.toLowerCase(), i = [], s = [];
  for (const d of n) {
    const u = d.name.toLowerCase();
    r === "" || u.startsWith(r) ? i.push(d) : u.includes(r) && s.push(d);
  }
  const c = (d, u) => d.name.localeCompare(u.name);
  return i.sort(c), s.sort(c), [...i, ...s].slice(0, g4);
}
function v4(n, a, r, i) {
  const s = n.slice(0, a.start), c = n.slice(a.start + r.length + a.query.length), d = `${r}${i} `;
  return { text: `${s}${d}${c}`, caret: s.length + d.length };
}
const y4 = { claude: ["/"], codex: ["/", "$"], pi: ["/"], omp: ["/"] };
function x4(n, a, r) {
  return n !== "codex" ? !0 : a === "$" ? r === "skill" : r !== "skill";
}
function Ah(n, a, r) {
  const i = ap(n, a, "@");
  let s = null;
  for (const c of y4[r] ?? []) {
    const d = ap(n, a, c);
    d && (c !== "/" || d.start === 0) && (!s || d.start > s.token.start) && (s = { kind: "command", sigil: c, token: d });
  }
  return i && (!s || i.start > s.token.start) ? { kind: "file", sigil: "@", token: i } : s;
}
function w4(n) {
  return /\s/.test(n) ? `"${n}"` : n;
}
function _4(n, a, r) {
  return v4(n, a.token, a.sigil, a.kind === "file" ? w4(r) : r);
}
function k4(n, a) {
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
const S4 = 128, E4 = 64 * 1024, gl = /* @__PURE__ */ new Map(), Qi = /* @__PURE__ */ new Map(), N4 = (n, a) => JSON.stringify([n, a]), lp = (n, a) => n?.messages.filter((r) => r.role === "user" && r.text.trim() === a.trim()).length ?? 0;
function xn(n) {
  let a = gl.get(n);
  if (!a) {
    const r = h4(n);
    for (a = { draft: { text: r.text, operationId: r.operationId ?? Qt(), images: [] }, outbox: null, receipts: [], error: null }, gl.set(n, a); gl.size > S4; ) {
      const i = [...gl].find(([, s]) => !s.outbox || s.outbox.phase !== "sending")?.[0];
      if (!i || i === n) break;
      gl.delete(i);
    }
  }
  return a;
}
function on(n, a) {
  gl.set(n, { ...xn(n), ...a });
  for (const r of [...Qi.get(n) ?? []]) r();
}
function z4(n) {
  const a = D.useCallback((r) => {
    const i = Qi.get(n) ?? /* @__PURE__ */ new Set();
    return Qi.set(n, i), i.add(r), () => {
      i.delete(r), i.size || Qi.delete(n);
    };
  }, [n]);
  return D.useSyncExternalStore(a, () => xn(n));
}
function jh(n, a, r = xn(n).draft.images) {
  if (new TextEncoder().encode(a).length > E4) return !1;
  const i = Qt();
  return on(n, { draft: { text: a, operationId: i, images: r }, error: null }), Mh(n, a, void 0, i), !0;
}
function rp(n, a) {
  xn(n).draft.operationId === a && (on(n, { draft: { text: "", operationId: Qt(), images: [] } }), Mh(n, ""));
}
async function T4(n, a) {
  const { draft: r, outbox: i } = xn(n);
  if (i?.phase === "sending" || !r.text.trim() && !r.images.length) return { kind: "busy" };
  const s = k4(r.text, r.images.map((u) => u.path)), c = { operationId: r.operationId, text: s, draft: { text: r.text, images: r.images }, phase: "sending", baseline: a.baseline(s) };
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
      text: s,
      ...a.delivery ? { delivery: a.delivery } : {},
      ...a.replaces ? { replaces: a.replaces } : {}
    });
    if (u.type !== "agent.ui.result" || !u.accepted) throw new Error("The CLI did not accept this action.");
    return rp(n, r.operationId), u.command ? (d() && on(n, { outbox: null }), { kind: "command", command: r.text.trim() }) : (d() && on(n, { outbox: { ...c, phase: "delivered" } }), { kind: "sent" });
  } catch (u) {
    const p = u.message;
    return u instanceof Vi && u.uncertain ? (rp(n, r.operationId), d() && on(n, { outbox: { ...c, phase: "unconfirmed" }, error: p }), { kind: "unconfirmed", error: p }) : (on(n, { ...d() ? { outbox: null } : {}, error: p }), { kind: "failed", error: p });
  }
}
function uc(n, a) {
  const { outbox: r } = xn(n);
  r && (!a || r.operationId === a) && on(n, { outbox: null });
}
function C4(n) {
  const { outbox: a } = xn(n);
  return !a || a.phase !== "unconfirmed" ? !1 : (jh(n, a.draft.text, a.draft.images), on(n, { outbox: null, error: null }), !0);
}
const M4 = (n) => {
  xn(n).error !== null && on(n, { error: null });
};
function A4(n, a) {
  on(n, { receipts: [...xn(n).receipts, a].slice(-20) });
}
function j4(n, a, r) {
  const [i, s] = D.useState([]);
  return ht(() => {
    if (!r || !n || a === null) {
      s([]);
      return;
    }
    const c = Qt();
    let d = !1;
    const u = Xt.onMessage((v) => {
      d || !("requestId" in v) || v.requestId !== c || (d = !0, s(v.type === "fs.search.result" ? v.entries.filter((b) => b.kind === "file") : []));
    }), p = setTimeout(() => Xt.send({ type: "fs.search", requestId: c, workspaceId: n, query: a }), 120);
    return () => {
      d = !0, clearTimeout(p), u();
    };
  }, [n, a, r]), i;
}
const O4 = 20;
function R4({ text: n, caret: a, sessionId: r, providerId: i, enabled: s }) {
  const c = s ? Ah(n, a, i) : null, [d, u] = D.useState(null), [p, v] = D.useState(0);
  ht(() => {
    c || u(null);
  }, [c]);
  const b = c && d !== c.token.start ? c : null, g = Ut((K) => K.sessions.find((G) => G.id === r)), y = Ut((K) => K.sessionCommands[r]), k = Ut((K) => K.fetchCommands), N = g?.hostId ?? "local", T = Ut((K) => N === "local" ? K.serverInfo?.capabilities : K.workspaceCapabilitiesByHost[N]);
  ht(() => {
    b?.kind === "command" && k(r);
  }, [b?.kind, r, k]);
  const C = b?.token.query ?? "", U = j4(g?.workspaceId, b?.kind === "file" && C !== "" ? C : null, T?.includes("fs.search") === !0), E = D.useMemo(() => {
    if (!b) return [];
    if (b.kind === "file") return U.slice(0, O4).map((G) => ({ key: G.path, label: G.path }));
    const K = (y?.[i] ?? []).filter((G) => x4(i, b.sigil, G.kind));
    return b4(K, C).map((G) => {
      const W = [G.argumentHint, G.description].filter(Boolean).join("  ");
      return { key: G.name, label: `${b.sigil}${G.name}`, ...W ? { detail: W } : {} };
    });
  }, [b, U, y, i, C]);
  return ht(() => {
    v(0);
  }, [b?.kind, C, E.length]), {
    open: b !== null && E.length > 0,
    items: E,
    active: p,
    setActive: v,
    label: b?.kind === "file" ? "Files" : "Commands",
    dismiss: () => {
      c && u(c.token.start);
    },
    move: (K) => v((G) => (G + K + E.length) % E.length),
    /** The text after picking item `index`, or null when no menu is open. */
    pick: (K) => b && E[K] ? _4(n, b, E[K].key) : null
  };
}
//! The native `gitReviewStore.ts` for the chat: only whether a workspace's Git can be asked (`useLastTurnChanges`).
function D4(n, a = Ut.getState()) {
  const r = a.sessions.find((s) => s.workspaceId === n)?.hostId ?? "local", i = r === "local" ? a.serverInfo?.capabilities : a.workspaceCapabilitiesByHost[r];
  return a.connected && i?.includes("git.status") === !0;
}
function B4(n, a, r, i) {
  const [s, c] = D.useState(null);
  return ht(() => {
    if (i || c(null), !n || !i || !D4(n)) return;
    const d = Qt();
    let u = !1;
    const p = Xt.onMessage((b) => {
      if (u || !("requestId" in b) || b.requestId !== d) return;
      if (u = !0, b.type !== "git.status.result") {
        c(null);
        return;
      }
      const g = b.lastAgentTurn ?? null;
      c(g && g.sessionId === a && (g.state ?? "complete") === "complete" && g.afterRef && g.changedPaths.length ? g : null);
    }), v = setTimeout(() => Xt.send(Oh({ type: "git.status", requestId: d, workspaceId: n, sessionId: a }, r)), 600);
    return () => {
      u = !0, clearTimeout(v), p();
    };
  }, [n, a, r, i]), s;
}
function Oh(n, a) {
  return a !== "local" ? { ...n, hostId: a } : n;
}
const H4 = 600;
function U4({ sessionId: n, providerId: a, available: r, list: i, revision: s }) {
  const [c, d] = D.useState(null), [u, p] = D.useState(!1), [v, b] = D.useState(!1), g = D.useRef(!1), y = D.useRef(null), k = D.useRef(void 0), N = `${n}:${a}`;
  ht(() => {
    b(!1);
  }, [N]), ht(() => () => window.clearTimeout(k.current), []);
  const T = D.useCallback(() => {
    if (g.current) return;
    g.current = !0, p(!0);
    const X = i.current;
    y.current = X ? { height: X.scrollHeight, top: X.scrollTop } : null, Gn({ type: "agent.ui.older", requestId: Qt(), sessionId: n, providerId: a }).then((K) => {
      K.type === "agent.ui.older.result" && ((K.outcome === "failed" || K.outcome === "unchanged") && b(!0), window.clearTimeout(k.current), k.current = window.setTimeout(() => {
        y.current = null;
      }, 3e3));
    }).catch(() => {
      b(!0), y.current = null;
    }).finally(() => {
      g.current = !1, p(!1);
    });
  }, [i, n, a]);
  Ha(() => {
    const X = y.current, K = i.current;
    !X || !K || K.scrollHeight === X.height || (K.scrollTop = X.top + K.scrollHeight - X.height, y.current = null);
  }, [s, i]);
  const U = typeof IntersectionObserver < "u" && !v, E = U && r && !u;
  return ht(() => {
    const X = i.current;
    if (!E || !c || !X) return;
    const K = new IntersectionObserver((G) => {
      G.at(-1)?.isIntersecting && T();
    }, { root: X, rootMargin: `${H4}px 0px 0px 0px` });
    return K.observe(c), () => K.disconnect();
  }, [E, c, i, T, s]), { sentinelRef: d, loading: u, auto: U, loadNow: () => {
    b(!1), T();
  } };
}
function q4(n, a, r, i, s) {
  const [c, d] = D.useState([]);
  return ht(() => {
    if (!s || !r?.trim()) {
      d([]);
      return;
    }
    let u = !0;
    const p = setTimeout(() => {
      Gn({ type: "agent.ui.find", requestId: Qt(), sessionId: n, providerId: a, query: r }).then((v) => {
        u && v.type === "agent.ui.found" && d(v.blocks);
      }).catch(() => {
        u && d([]);
      });
    }, 150);
    return () => {
      u = !1, clearTimeout(p);
    };
  }, [n, a, r, i, s]), c;
}
const L4 = "inbound.v1", G4 = 5e3, Y4 = 3e4, ip = { mode: "accept", held: [] }, xl = /* @__PURE__ */ new Map(), Rc = /* @__PURE__ */ new Set(), wl = /* @__PURE__ */ new Map(), Rh = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look again before trying twice." };
Xt.onMessage((n) => {
  if (n.type === "inbound.state") {
    const a = n.mode === "hold" || n.mode === "refuse" ? n.mode : "accept";
    xl.get(n.requestId)?.(n.error ? null : { mode: a, held: n.held, posts: n.posts ?? [] }), xl.delete(n.requestId);
  } else if (n.type === "inbound.changed")
    for (const a of Rc) a(n.sessionId);
  else n.type === "inbound.act.result" && (wl.get(n.requestId)?.({ outcome: n.outcome, reason: n.reason, count: n.count }), wl.delete(n.requestId));
});
Xt.onConnectionChange((n) => {
  if (!n) {
    for (const [a, r] of xl)
      r(null), xl.delete(a);
    for (const [a, r] of wl)
      wl.delete(a), r(Rh);
  }
});
function K4(n) {
  const a = Qt();
  return new Promise((r) => {
    xl.set(a, r), setTimeout(() => {
      xl.delete(a) && r(null);
    }, G4);
    const i = Ut.getState().serverInfo?.capabilities?.includes("bots.v1") ?? !1;
    Xt.send({ type: "inbound.get", requestId: a, sessionId: n, ...i ? { bots: !0 } : {} });
  });
}
function V4(n) {
  const a = Qt();
  return new Promise((r) => {
    wl.set(a, r), setTimeout(() => {
      wl.delete(a) && r(Rh);
    }, Y4), Xt.send({ type: "inbound.act", requestId: a, ...n });
  });
}
function Q4() {
  return Ut((n) => n.serverInfo?.capabilities?.includes(L4) === !0);
}
function X4(n) {
  const a = Ut((v) => v.connected), r = Ut((v) => (v.sessions.find((b) => b.id === n)?.hostId ?? "local") === "local"), i = Q4(), [s, c] = D.useState({ sessionId: n, state: ip }), d = a && r && i, u = D.useRef(!0);
  ht(() => (u.current = !0, () => {
    u.current = !1;
  }), []);
  const p = D.useCallback(() => {
    d && K4(n).then((v) => {
      u.current && v && c({ sessionId: n, state: v });
    });
  }, [d, n]);
  return ht(() => {
    p();
  }, [p]), ht(() => {
    if (!d) return;
    const v = (b) => {
      b === n && p();
    };
    return Rc.add(v), () => {
      Rc.delete(v);
    };
  }, [d, n, p]), { state: d && s.sessionId === n ? s.state : ip, refresh: p };
}
const Z4 = "crew.v1", J4 = 250, $4 = 5e3, W4 = 5e3, _l = /* @__PURE__ */ new Map();
Xt.onMessage((n) => {
  n.type === "crew.state" && (_l.get(n.requestId)?.(n.error ? null : n.rows), _l.delete(n.requestId));
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of _l)
    r(null), _l.delete(a);
});
function dc(n) {
  const a = Qt();
  return new Promise((r) => {
    _l.set(a, r), setTimeout(() => {
      _l.delete(a) && r(null);
    }, $4), Xt.send({ type: "crew.get", requestId: a, sessionId: n });
  });
}
const F4 = 45e3, kl = /* @__PURE__ */ new Map(), Dh = { outcome: "not_confirmed", reason: "Perch did not hear back, so it cannot say what happened" };
Xt.onMessage((n) => {
  if (n.type !== "crew.act.result") return;
  const a = n, r = kl.get(a.requestId);
  if (!r) return;
  const i = { outcome: a.outcome, ...a.reason ? { reason: a.reason } : {} };
  a.done ? (kl.delete(a.requestId), r.settle(i)) : r.progress(i);
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of kl)
    kl.delete(a), r.settle(Dh);
});
function I4(n, a = () => {
}) {
  const r = Qt();
  return new Promise((i) => {
    kl.set(r, { progress: a, settle: i }), setTimeout(() => {
      kl.delete(r) && i(Dh);
    }, F4), Xt.send({ type: "crew.act", requestId: r, ...n });
  });
}
function P4(n, a) {
  const i = n.find((s) => s.id === a)?.parentSessionId ?? a;
  return JSON.stringify(n.filter((s) => s.id === i || s.parentSessionId === i).map((s) => [s.id, s.status, s.blocked ?? !1, s.unseen ?? !1, s.title]));
}
function t2(n) {
  const a = Ut((g) => g.connected), r = Ut((g) => (g.sessions.find((y) => y.id === n)?.hostId ?? "local") === "local"), i = Ut((g) => g.serverInfo?.capabilities?.includes(Z4) === !0), s = Ut((g) => g.sessions), c = D.useMemo(() => P4(s, n), [s, n]), [d, u] = D.useState({ sessionId: n, rows: [] }), p = a && r && i, v = D.useRef(!0);
  ht(() => (v.current = !0, () => {
    v.current = !1;
  }), []);
  const b = D.useCallback(() => {
    p && dc(n).then((g) => {
      v.current && g && u({ sessionId: n, rows: g });
    });
  }, [p, n]);
  return ht(() => {
    if (!p) return;
    let g = !0, y;
    const k = setTimeout(() => {
      dc(n).then((N) => {
        !g || !N || (u({ sessionId: n, rows: N }), N.some((T) => T.branch && !T.pr) && (y = setTimeout(() => void dc(n).then((T) => {
          g && T && u({ sessionId: n, rows: T });
        }), W4)));
      });
    }, J4);
    return () => {
      g = !1, clearTimeout(k), clearTimeout(y);
    };
  }, [p, n, c]), { rows: p && d.sessionId === n ? d.rows : [], refresh: b };
}
const e2 = "suggestions.v1", n2 = 150, a2 = 5e3, l2 = 12e4, Sl = /* @__PURE__ */ new Map(), Dc = /* @__PURE__ */ new Set();
Xt.onMessage((n) => {
  if (n.type === "suggestions.state")
    Sl.get(n.requestId)?.(n.error ? null : n.cards), Sl.delete(n.requestId);
  else if (n.type === "suggestions.changed")
    for (const a of Dc) a(n.sessionId);
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of Sl)
    r(null), Sl.delete(a);
});
function sp(n) {
  const a = Qt();
  return new Promise((r) => {
    Sl.set(a, r), setTimeout(() => {
      Sl.delete(a) && r(null);
    }, a2), Xt.send({ type: "suggestions.get", requestId: a, sessionId: n });
  });
}
const El = /* @__PURE__ */ new Map(), Bh = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look at the card before trying again." };
Xt.onMessage((n) => {
  n.type === "suggestion.act.result" && (El.get(n.requestId)?.({ outcome: n.outcome, reason: n.reason, results: n.results }), El.delete(n.requestId));
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of El)
    El.delete(a), r(Bh);
});
function r2(n) {
  const a = Qt();
  return new Promise((r) => {
    El.set(a, r), setTimeout(() => {
      El.delete(a) && r(Bh);
    }, l2), Xt.send({ type: "suggestion.act", requestId: a, ...n });
  });
}
function i2(n) {
  const a = Ut((b) => b.connected), r = Ut((b) => (b.sessions.find((g) => g.id === n)?.hostId ?? "local") === "local"), i = Ut((b) => b.serverInfo?.capabilities?.includes(e2) === !0), s = Ut((b) => JSON.stringify(b.sessions.filter((g) => g.parentSessionId === n).map((g) => [g.id, g.status, g.blocked ?? !1]))), [c, d] = D.useState({ sessionId: n, cards: [] }), u = a && r && i, p = D.useRef(!0);
  ht(() => (p.current = !0, () => {
    p.current = !1;
  }), []);
  const v = D.useCallback(() => {
    u && sp(n).then((b) => {
      p.current && b && d({ sessionId: n, cards: b });
    });
  }, [u, n]);
  return ht(() => {
    if (!u) return;
    let b = !0;
    const g = setTimeout(() => {
      sp(n).then((y) => {
        b && y && d({ sessionId: n, cards: y });
      });
    }, n2);
    return () => {
      b = !1, clearTimeout(g);
    };
  }, [u, n, s]), ht(() => {
    if (!u) return;
    const b = (g) => {
      g === n && v();
    };
    return Dc.add(b), () => {
      Dc.delete(b);
    };
  }, [u, n, v]), { cards: u && c.sessionId === n ? c.cards : [], refresh: v };
}
//! The native `attachments.ts`: a file the window handed the screen (a paste, a drop or a pick, `chat_files.rs`), named
//! by the opaque `handle` the window gave it for that gesture, is staged by the window, which posts it to the core's
//! `upload` endpoint as the web does (`perch.chatUpload`), and comes back as the absolute path `chat.send`'s prompt carries.
const cr = /* @__PURE__ */ new Map();
function s2(n) {
  const [a, r] = D.useState(() => cr.get(n));
  return ht(() => {
    if (cr.has(n)) {
      r(cr.get(n));
      return;
    }
    r(void 0);
    let i = !0;
    return ot().chatPicture(n).then((s) => {
      cr.set(n, s), i && r(s);
    }, () => {
      cr.set(n, null), i && r(null);
    }), () => {
      i = !1;
    };
  }, [n]), a;
}
async function o2(n, a) {
  if (typeof a?.handle != "string") throw new Error(`${a?.name ?? "This file"} cannot be attached: the window has no copy of it.`);
  const r = await ot().chatUpload(n, a.handle);
  return { path: r.path, name: r.name || a.name, id: `${Date.now()}-${Math.random().toString(36).slice(2)}` };
}
function c2(n) {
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
async function op(n, a) {
  const r = await n;
  if (r.type !== "agent.ui.result" || !r.accepted) throw new Error(a);
}
function u2({ sessionId: n, providerId: a, terminalProviderId: r = a, caret: i = 0, listRef: s, find: c = null }) {
  const d = Ut((it) => it.connected), u = Pw(n), p = d && u, v = i4(), b = N4(n, a), g = z4(b), { text: y, images: k } = g.draft, N = g.outbox, [T, C] = D.useState(0), U = D.useRef(y);
  U.current = y;
  const E = D.useRef(k);
  E.current = k;
  const X = D.useRef(null), K = D.useRef(null), G = Ut((it) => it.sessions.find((_t) => _t.id === n)), W = Ut((it) => it.activeHostId), w = G?.hostId ?? W, h = G?.workspaceId, x = G?.cwd, z = Ut((it) => G?.cwd ? it.workspaceProjects.some((vt) => vt.id === G.projectId && c2(vt)) ? "Quickchat" : G.cwd.replace(/\/+$/, "").split("/").pop() || G.cwd : ""), S = Ut((it) => w === "local" ? it.serverInfo?.capabilities : it.workspaceCapabilitiesByHost[w]), M = S?.includes("fs.links") === !0, H = S?.includes("agent.ui.options") === !0, { rows: Z, refresh: F } = t2(n), R = Ut((it) => it.serverInfo?.capabilities?.includes("crew.actions.v1") === !0), { cards: j } = i2(n), { state: V } = X4(n), q = D.useMemo(() => M && h ? { workspaceId: h, hostId: w } : void 0, [M, h, w]), [Y, A] = D.useState(null), [I, tt] = D.useState(null), [lt, rt] = D.useState(!1), [ft, St] = D.useState(!1), [Wt, bt] = D.useState(!1), [cn, un] = D.useState(!1), [Ne, ze] = D.useState(!1), Oe = D.useRef(null);
  Oe.current = Y;
  const [ha, dn] = D.useState(null), Pe = ha ?? g.error, qt = D.useCallback((it) => {
    dn(it), it === null && M4(b);
  }, [b]), [zl, fn] = D.useState(null), [qa, wn] = D.useState(0), [Pt, ga] = D.useState(!1), ba = D.useRef(null), _n = D.useRef(null), Te = () => _n.current ? Iw(_n.current) : void 0;
  ht(() => {
    if (!p) {
      rt(!1);
      return;
    }
    let it = !1, _t = !1;
    A(null), qt(null), rt(!1), St(!1), bt(!1), ga(!1);
    const vt = e4(n, a, (Zt) => {
      it || A(Zt);
    }), Gt = t4(
      n,
      r,
      80,
      24,
      (Zt, tn) => {
        _n.current = Zt, _t = !tn.inputOwner;
      },
      () => {
      },
      (Zt, tn) => {
        it || (tt(Zt), rt(tn));
      }
    );
    ba.current = Gt;
    const En = Xt.onMessage((Zt) => {
      Zt.type === "terminal.exit" && Zt.terminalId === _n.current && !it && (ga(!0), rt(!1), A(null), qt("The CLI exited. Switch to CLI view to restart it."));
    });
    return Gt.ready.then(async () => {
      if (it) return;
      const Zt = Gn({ type: "agent.ui.get", requestId: Qt(), sessionId: n, providerId: a });
      _t && await Gt.takeControl().catch((tn) => {
        it || qt(tn.message);
      }), await Zt;
    }).catch((Zt) => {
      it || qt(Zt.message);
    }), () => {
      it = !0, vt(), En(), Gt.release(), ba.current = null, _n.current = null;
    };
  }, [p, n, a, r, qa, qt]), ht(() => {
    N && N.phase !== "sending" && lp(Y, N.text) > N.baseline && uc(b, N.operationId);
  }, [Y, N, b]), ht(() => {
    if (N?.phase !== "delivered") return;
    const it = setTimeout(() => uc(b, N.operationId), 8e3);
    return () => clearTimeout(it);
  }, [N, b]);
  const kn = D.useCallback((it, _t = E.current) => {
    jh(b, it, _t) && (U.current = it, E.current = _t);
  }, [b]), Re = lt && !!Y && !Y.running && !Y.blocked;
  ht(() => {
    !Re || K.current === b || (K.current = b, X.current = null, Gn({ type: "agent.ui.draft", requestId: Qt(), sessionId: n, providerId: a }).then((it) => {
      if (it.type !== "agent.ui.drafted" || !it.text) return;
      X.current = it.text;
      const _t = f4(U.current, it.text);
      _t !== U.current && kn(_t);
    }).catch(() => {
    }));
  }, [Re, b, n, a, kn]);
  const Yn = R4({ text: y, caret: i, sessionId: n, providerId: a, enabled: p && lt && !!Y }), Tr = !!Y && !Y.running && Y.messages.length > 0, Sn = B4(h, n, w, Tr), Cr = D.useCallback((it) => new Promise((_t, vt) => {
    if (!Sn || !h) {
      vt(new Error("No turn to compare."));
      return;
    }
    const Gt = Qt(), En = Xt.onMessage((Zt) => {
      !("requestId" in Zt) || Zt.requestId !== Gt || (En(), Zt.type === "git.diff.result" ? _t(Zt.files) : vt(new Error("This change could not be loaded.")));
    });
    Xt.send(Oh({ type: "git.diff", requestId: Gt, workspaceId: h, target: { kind: "compare", base: Sn.beforeRef, ...Sn.afterRef ? { head: Sn.afterRef } : {} }, path: it }, w));
  }), [Sn, h, w]), Mr = D.useRef(null), Ar = U4({ sessionId: n, providerId: a, available: !!Y?.canLoadOlder, list: s ?? Mr, revision: Y?.revision }), ms = q4(n, a, c, Y?.revision, !!Y?.transcript);
  async function Tl(it) {
    if (it.length) {
      if (w !== "local") {
        qt("Attachments work for sessions on this computer only.");
        return;
      }
      qt(null), C((_t) => _t + it.length);
      for (const _t of it)
        try {
          const vt = await o2(n, _t);
          kn(U.current, [...E.current, { ...vt, file: _t }]);
        } catch (vt) {
          qt(vt.message);
        } finally {
          C((vt) => vt - 1);
        }
    }
  }
  async function ps() {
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
  async function jr(it = !1) {
    const _t = Te();
    if (_t === void 0 || ft || N?.phase === "sending" || !p || T || !U.current.trim() && !E.current.length) return;
    qt(null), fn(null);
    const vt = await T4(b, {
      sessionId: n,
      providerId: a,
      generation: _t,
      baseline: (Gt) => lp(Oe.current, Gt),
      ...Oe.current?.running ? { delivery: s4(v, it) } : {},
      ...X.current ? { replaces: X.current } : {}
    });
    (vt.kind === "sent" || vt.kind === "command" || vt.kind === "unconfirmed") && (X.current = null), vt.kind === "command" && fn(vt.command);
  }
  async function hs(it) {
    const _t = Te();
    if (_t === void 0 || !p) return { ok: !1, reason: "Take control of this chat first" };
    try {
      const vt = await Gn({ type: "agent.ui.prompt", requestId: Qt(), sessionId: n, providerId: a, generation: _t, operationId: Qt(), text: it });
      return vt.type === "agent.ui.result" && vt.accepted ? { ok: !0 } : { ok: !1, reason: "The CLI did not accept the message" };
    } catch (vt) {
      return { ok: !1, reason: vt.message };
    }
  }
  async function Cl(it) {
    const _t = Oe.current?.request, vt = Te();
    if (!(!_t || vt === void 0 || cn || !p)) {
      un(!0), qt(null);
      try {
        await op(Gn({ type: "agent.ui.answer", requestId: Qt(), sessionId: n, providerId: a, generation: vt, promptId: _t.id, key: it }), "The CLI did not accept this answer."), A4(b, { id: `${_t.id}:${Date.now()}`, title: _t.title, label: _t.options.find((Gt) => Gt.key === it)?.label ?? it });
      } catch (Gt) {
        qt(Gt.message);
      } finally {
        un(!1);
      }
    }
  }
  async function La(it, _t) {
    const vt = Te();
    if (!(vt === void 0 || Ne || !p)) {
      ze(!0), qt(null);
      try {
        const Gt = await Gn({ type: "agent.ui.option", requestId: Qt(), sessionId: n, providerId: a, generation: vt, option: it, value: _t });
        if (Gt.type !== "agent.ui.option.result") throw new Error("The CLI did not answer.");
        Gt.outcome === "unconfirmed" && qt("Sent, but the CLI did not show the change. Check it in CLI view.");
      } catch (Gt) {
        qt(Gt.message);
      } finally {
        ze(!1);
      }
    }
  }
  async function Or() {
    const it = Te();
    if (!(it === void 0 || Wt || !p)) {
      bt(!0), qt(null);
      try {
        await op(Gn({ type: "agent.ui.cancel", requestId: Qt(), sessionId: n, providerId: a, generation: it }), "The CLI did not accept this action.");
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
    snapshot: Y,
    error: Pe,
    setError: qt,
    inputElsewhere: !!I?.inputOwner && !lt,
    canTakeControl: !!I && p && !ft && !Pt,
    takingControl: ft,
    reconnect: () => wn((it) => it + 1),
    hostId: w,
    workspaceId: h,
    folder: x ? { path: x, name: z } : null,
    fileLinks: q,
    whileWorking: v,
    draft: { text: y, images: k },
    outbox: N,
    receipts: g.receipts,
    uploading: T > 0,
    edit: kn,
    send: jr,
    attach: Tl,
    restoreUnconfirmed: () => C4(b) ? (qt(null), !0) : !1,
    dismissOutbox: (it) => uc(b, it),
    ranCommand: zl,
    dismissRanCommand: () => fn(null),
    takeControl: ps,
    answer: Cl,
    answering: cn,
    stop: Or,
    stopping: Wt,
    options: H ? { changing: Ne, change: La } : void 0,
    menu: { ...Yn, slashCommands: Ah("/", 1, a) !== null },
    family: {
      rows: Z,
      refresh: F,
      act: R ? (it, _t, vt, Gt) => {
        const En = Te();
        return En === void 0 ? Promise.resolve(va) : I4({ sessionId: n, childSessionId: it, action: _t, generation: En, ...vt ? { text: vt } : {} }, Gt);
      } : void 0
    },
    suggestions: {
      cards: j,
      sendHere: hs,
      act: (it, _t) => {
        const vt = Te();
        return vt === void 0 ? Promise.resolve(va) : r2({ sessionId: n, cardId: it, generation: vt, ..._t });
      }
    },
    // Deliver and discard go under this chat's input lease, like typing in it; the mode needs none.
    inbound: { state: V, act: (it) => V4({ sessionId: n, ...it, generation: Te() }) },
    lastTurn: Sn,
    loadTurnDiff: Cr,
    older: Ar,
    findHits: ms,
    openSession: (it) => Ut.getState().switchSession(it)
  };
}
const d2 = 1500;
function f2({ text: n, className: a, label: r = "Copy message", testId: i = "copy-message" }) {
  const [s, c] = D.useState(!1), d = D.useRef(void 0);
  ht(() => () => window.clearTimeout(d.current), []);
  const u = s ? "Copied" : r;
  return /* @__PURE__ */ B.jsx(
    "button",
    {
      type: "button",
      "data-testid": i,
      "aria-label": u,
      title: u,
      onClick: () => {
        navigator.clipboard?.writeText(n).then(() => {
          c(!0), window.clearTimeout(d.current), d.current = window.setTimeout(() => c(!1), d2);
        }, () => {
        });
      },
      className: Mt("flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-ui bg-transparent text-subtext-0 [border:0] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg", s && "text-green", a),
      children: s ? /* @__PURE__ */ B.jsx(Ay, {}) : /* @__PURE__ */ B.jsx(My, {})
    }
  );
}
const Hh = "flex w-full cursor-pointer flex-col items-start gap-[0.1rem] px-[0.75rem] py-[0.35rem] text-left [border:none] [transition:background_0.1s_ease] hover:bg-surface-0", m2 = `${Hh} bg-surface-0`, p2 = `${Hh} bg-transparent`, Uh = "text-[0.82rem] [font-family:var(--font-mono)]", h2 = `${Uh} text-accent`, g2 = `${Uh} text-fg`, b2 = "text-[0.72rem] text-subtext-0";
function v2({ items: n, active: a, label: r, optionId: i, onPick: s, onHover: c }) {
  const d = D.useRef(null);
  return ht(() => {
    d.current?.scrollIntoView({ block: "nearest" });
  }, [a]), /* @__PURE__ */ B.jsx("div", { role: "listbox", "aria-label": r, "data-testid": "native-cli-menu", className: Mt("absolute inset-x-2 bottom-full z-10 mb-1 max-h-56 overflow-y-auto", Nr), children: n.map((u, p) => /* @__PURE__ */ B.jsxs(
    "button",
    {
      id: i(p),
      ref: p === a ? d : void 0,
      type: "button",
      role: "option",
      "aria-selected": p === a,
      className: p === a ? m2 : p2,
      onMouseDown: (v) => {
        v.preventDefault(), s(p);
      },
      onMouseEnter: () => c(p),
      children: [
        /* @__PURE__ */ B.jsx("span", { className: p === a ? h2 : g2, children: u.label }),
        u.detail && /* @__PURE__ */ B.jsx("span", { className: b2, children: u.detail })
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
const y2 = "1.3.0", qh = (n) => ot().subscribe?.(n) ?? (() => {
}), x2 = Fx;
function w2() {
  return typeof globalThis.crypto?.randomUUID == "function" ? globalThis.crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (n) => {
    const a = Math.floor(Math.random() * 16);
    return (n === "x" ? a : a & 3 | 8).toString(16);
  });
}
const Lh = globalThis.perch?.isMac !== !1, Bc = (n) => yy(n, ot().isMac !== !1), _2 = (n) => wy(n), k2 = ({ className: n, ...a } = {}) => Mt(ky(a), n), be = Ey, Gh = (n) => zc(n), Xi = Ny, S2 = Er, E2 = uh, N2 = (n) => Cc[n].color, z2 = (n, a) => ot().shortcutFor?.(n, a) ?? null, Yh = (n) => ot().shortcutLabel?.(n) ?? null, T2 = (n, a) => {
  const r = Yh(a);
  return r ? `${n} (${r})` : n;
};
function C2(n) {
  const a = au(), r = a?.quickchat?.path;
  return r?.startsWith("/") && (n === void 0 || n === a.hostId) ? r : void 0;
}
const zr = (n, a) => ot().command(n, a ?? {}) !== !1, M2 = (n, a, r) => ot().startSession?.(n, a, r), A2 = globalThis.perch?.pickFolder ? (n) => ot().pickFolder(n) : null;
function Lt(n) {
  const a = D.useRef(n);
  return a.current = n, D.useSyncExternalStore(qh, () => a.current(ot()));
}
const au = (n = {}) => Lt((a) => a.navigation({ showTerminals: !!n.showTerminals, sortByAttention: !!n.sortByAttention })), j2 = () => Lt((n) => n.hosts()), O2 = () => Lt((n) => n.sessionFolders());
function R2() {
  const n = Lt((a) => a.addProject?.() ?? D2);
  return {
    status: n.status ?? "idle",
    error: n.error,
    hostId: n.hostId,
    add: (a, r, i) => {
      a.trim() && n.status !== "pending" && ot().addProjectFolder?.(a, r, i);
    },
    clear: () => ot().clearAddProject?.()
  };
}
const D2 = Object.freeze({ status: "idle" }), Kh = "perch.lastAgentChoice", B2 = Object.freeze({ connected: !1, discovery: !1, state: "ready", choices: [] }), H2 = () => {
  const n = ot().storage?.getItem(Kh);
  return n === "claude" || n === "codex" ? n : "claude";
}, U2 = Object.freeze({ items: [] });
function q2() {
  const n = Lt((a) => a.notifications?.() ?? U2);
  return D.useMemo(() => ({
    items: n.items ?? [],
    open: (a) => ot().command("notification.open", { id: a }),
    dismiss: (a) => ot().command("notification.dismiss", { id: a })
  }), [n]);
}
function L2(n) {
  const a = Lt((s) => s.agentChoices?.(n) ?? B2), [r, i] = D.useState(H2);
  return D.useMemo(() => ({
    connected: !!a.connected,
    discovery: !!a.discovery,
    choices: a.choices ?? [],
    lastChoice: r,
    state: a.state ?? "ready",
    error: a.state === "error" ? a.error : void 0,
    rememberChoice: (s) => {
      s !== "claude" && s !== "codex" || (ot().storage?.setItem(Kh, s), i(s));
    },
    manage: () => ot().command("agents.manage", {})
  }), [a, r]);
}
function G2(n) {
  ht(() => ot().onRequest?.("add-project", n) ?? void 0, [n]);
}
function Y2(n) {
  const a = n.map((r) => ({ id: r.id, parentSessionId: r.parentId, session: r }));
  return Wx(a).map((r) => ({ session: r.session, nested: Mc(r, a) }));
}
function K2({ id: n, plain: a, className: r }) {
  const i = Lt((v) => v.session(n));
  if (!i) return null;
  const s = i.state ?? $x(i), c = Cc[s]?.color ?? Cc.unknown.color, d = i.provider, u = d === "claude" || d === "claude-agent-teams" || d === "omp", p = a ? Mt("agent-mark", "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full leading-none", r) : Mt("agent-status-dot", `agent-status-dot--${s}`, "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] bg-panel-bg leading-none", r);
  return D.createElement(
    "span",
    { className: p, style: a ? void 0 : { borderColor: c }, "data-provider": d ?? "unknown", title: a ? d ?? "Agent" : `${d ?? "Agent"} · ${s}`, "aria-hidden": "true" },
    D.createElement("span", { className: Mt("inline-flex text-fg", u && "rounded-full bg-[#161616]") }, D.createElement(Vh, { provider: d, size: 14 }))
  );
}
function Vh({ provider: n, size: a = 14 }) {
  const r = ot().agentIcon?.(n, a) ?? null, i = r?.markup ?? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="currentColor"/></svg>';
  return D.createElement("svg", { width: a, height: a, "aria-hidden": "true", "data-agent-icon": n ?? "unknown", "data-perch-markup": i, ...r && r.tint === !1 ? { "data-perch-image": "true" } : {} });
}
const V2 = ({ children: n }) => D.createElement(D.Fragment, null, n);
function Q2(n, a) {
  const r = D.useRef(a);
  return r.current = a, ht(() => {
    const i = ot();
    if (!i.openOverlay) throw new Error(`@perch/sdk: the host draws no overlays (perch.openOverlay), so ${n} cannot open`);
    const s = {};
    for (const [d, u] of Object.entries(r.current))
      s[d] = typeof u == "function" ? (...p) => r.current[d]?.(...p) : u;
    const c = i.openOverlay(n, s);
    return () => i.closeOverlay?.(c);
  }, [n]), null;
}
const pa = (n) => function(r) {
  return Q2(n, r);
}, X2 = pa("session-menu"), Z2 = pa("new-session-menu"), J2 = pa("confirm");
let Qh = null;
const $2 = (n) => {
  Qh = n;
};
function W2(n) {
  return D.createElement(Qh ?? J2, n);
}
function Hc({ className: n = Ic, ...a }) {
  return D.createElement(Cx, { ...a, className: n });
}
let Uc = null;
const F2 = (n) => {
  Uc = n;
}, I2 = pa("folder-browser");
function P2(n) {
  return Uc ? D.createElement(Uc, { ...n, browse: (a) => ot().browse(n.hostId, a) }) : D.createElement(I2, n);
}
const t_ = pa("instructions"), e_ = pa("memory"), Xh = Oy, n_ = Qy;
let lu = null;
const a_ = (n) => {
  lu = n;
};
function l_(n) {
  if (lu) return D.createElement(i_, n);
  const { hostId: a, path: r, className: i } = n, s = D.useRef(null);
  return D.createElement(
    "button",
    {
      type: "button",
      ref: s,
      className: Mt("worktree-menu__btn", uh, i),
      "data-testid": `worktree-menu-${a}-${r}`,
      title: "New workspace (a git worktree)",
      "aria-label": "New workspace",
      "aria-expanded": !1,
      onClick: () => ot().openOverlay?.("worktree", { hostId: a, cwd: r, anchor: s.current?.getBoundingClientRect() })
    },
    D.createElement(dh, null)
  );
}
const qc = "Perch did not answer.";
function ur(n) {
  return n ? n.type === "worktree.error" ? { error: n.message, dirty: !!n.dirty } : n.error ? { error: String(n.error) } : {} : { error: qc };
}
function r_(n, a, r = ot()) {
  const i = (s) => {
    for (const c of s ?? []) {
      if (c.path === a) return c;
      const d = i(c.children);
      if (d) return d;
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
const cp = 5 * 6e4;
function Zh(n, a, r, i = ot()) {
  const s = Date.now() + cp;
  let c = !1, d = () => {
  };
  const u = () => {
    c = !0, d(), clearTimeout(v);
  }, p = () => {
    if (!c) {
      if (Date.now() >= s) return u();
      r_(n, a, i) && (u(), i.startSession?.(n, a, r));
    }
  }, v = setTimeout(u, cp);
  d = i.subscribe?.(p) ?? (() => {
  }), p();
}
function i_({ hostId: n, path: a, className: r, worktrees: i, request: s, parentChoices: c, emptyAgent: d, ...u }) {
  const [p, v] = D.useState(i), b = (H) => !!ot().coreCan?.(H, n), g = au(), y = `${n}:${a}`, k = D.useMemo(() => {
    if (Array.isArray(c)) return c;
    if (!b("workspace.nest")) return [];
    const H = g?.projects?.find((R) => R.hostId === n && R.repoPath === a), Z = [], F = (R, j) => {
      for (const V of R ?? [])
        j && Z.push({ id: V.id, name: V.name, path: V.path }), F(V.children, !0);
    };
    return F(H?.workspaces, !1), Z;
  }, [c, g, n, a]), N = n === "local" && b("worktree.job"), T = u.setupSupported ?? (n === "local" && b("project.setup.v1") && !!g?.projects?.some((H) => H.hostId === n && H.repoPath === a)), C = Lt((H) => H.worktreeSetup?.(n, a) ?? null), U = u.setup !== void 0 ? u.setup : C, E = u.deleteSupported ?? b("worktree.delete"), X = u.startFromSupported ?? b("worktree.startFrom"), K = Lt((H) => H.emptyWorkspaceAgent?.() ?? void 0), G = d ?? K ?? void 0, W = Lt((H) => H.worktreeMenuRequest?.() ?? null), w = W?.projectKey === y ? W.nonce : null, h = D.useMemo(() => s ?? (w == null ? null : W), [s, w]), [x, z] = D.useState(h);
  ht(() => {
    h && z(h);
  }, [h]);
  const S = D.useRef({});
  S.current = { background: N, deleteSupported: E, setupSupported: T, projectId: g?.projects?.find((H) => H.hostId === n && H.repoPath === a)?.id };
  const M = D.useMemo(() => {
    const H = (Z, F) => ot().ask(Z, { hostId: n, repoPath: a, ...F });
    return {
      list: async () => {
        const Z = await H("worktree.list", {});
        return Z?.type === "worktree.list.result" && v({ worktrees: Z.worktrees ?? [], defaultRoot: Z.defaultRoot ?? "", baseRef: Z.baseRef, refs: Z.refs ?? [] }), ur(Z);
      },
      create: async ({ branch: Z, newBranch: F, path: R, extra: j, agent: V, runSetup: q, setupFolder: Y }) => {
        const { background: A, setupSupported: I } = S.current, tt = {
          branch: Z,
          newBranch: !!F,
          path: R ?? null,
          name: j?.name ?? null,
          startFrom: j?.startFrom ?? null,
          parentWorkspaceId: j?.parentWorkspaceId ?? null,
          ...I && q ? { runSetup: q, setupFolder: Y ?? null } : {}
        }, lt = await H(A ? "worktree.job.start" : "worktree.create", tt), rt = A ? "worktree.job.started" : "worktree.done";
        if (lt?.type !== rt) return { error: ur(lt).error ?? qc };
        const ft = A ? lt.job?.path : lt.path;
        return V && ft && Zh(n, ft, V), { background: A, setup: A ? void 0 : lt.setup ?? void 0 };
      },
      // Sets (null clears) the project's setup command; runs nothing.
      saveSetup: async (Z, F) => {
        const { projectId: R } = S.current;
        if (!R) return { error: "This folder is not a Project here." };
        try {
          const j = await ot().ask("project.setup", { projectId: R, command: Z ?? null, forAgents: !!F });
          return j?.type === "project.updated" ? {} : { error: ur(j).error ?? qc };
        } catch (j) {
          return { error: String(j?.message ?? j) };
        }
      },
      openSession: (Z) => zr("session.open", { id: Z }),
      remove: async (Z, F) => {
        const R = await H("worktree.remove", { path: Z, force: !!F, deleteBranch: S.current.deleteSupported });
        return { ...ur(R), preservedBranch: R?.type === "worktree.done" ? R.preservedBranch ?? void 0 : void 0 };
      },
      deleteBranch: async (Z, F) => ur(await H("worktree.branch.delete", { branch: Z, expectedHead: F })),
      open: (Z) => ot().startSession?.(n, Z, "terminal"),
      // The window forgets the request; the screen keeps it until a newer one, as clearing it would re-run (and so
      // cancel) the screen's effect that a measurement put off until the next frame (`measured`).
      takeRequest: () => ot().takeWorktreeRequest?.()
    };
  }, [n, a]);
  return D.createElement(lu, {
    hostId: n,
    cwd: a,
    projectKey: y,
    className: r,
    worktrees: p,
    background: N,
    startFromSupported: X,
    deleteSupported: E,
    parentChoices: k,
    emptyAgent: G,
    request: x,
    actions: M,
    setupSupported: T,
    setup: U
  });
}
const s_ = (n, a) => {
  if (!ot().followPointer?.(n)) return;
  const r = a.items();
  for (const i of r) i.getBoundingClientRect();
  r[0]?.parentElement?.getBoundingClientRect(), hy(n, a);
}, o_ = () => Lt((n) => n.workspaceTabs());
function c_({ visual: n, full: a }) {
  const r = a ? `${n.id}#full` : n.id;
  return ht(() => () => ot().engines?.release("chat-visual", r), [r]), D.createElement("div", { "data-perch-engine": "chat-visual", "data-perch-key": r, role: "img", "aria-label": n.title, "data-testid": "chat-visual-image", className: "size-full" });
}
let u_ = 0;
function up({ text: n, refs: a = "", outer: r, after: i }) {
  const s = ot().markdown, c = D.useMemo(() => `chat-markdown-${++u_}`, []);
  Ha(() => {
    s?.show(c, (n ?? "") + a);
  }, [c, n, a]), ht(() => () => s?.release(c), [c]);
  let { top: d, bottom: u } = cx(n);
  return i && (d = Math.max(d, 0.5)), D.createElement("div", { className: r ? "message__markdown min-w-0" : "min-w-0", "data-testid": r ? "chat-markdown" : void 0, "data-perch-engine": "chat-markdown", "data-perch-key": c, style: d || u ? { marginTop: `${d}em`, marginBottom: `${u}em` } : void 0 });
}
const hl = /* @__PURE__ */ new Map();
function d_({ lang: n, source: a }) {
  const r = `${n}:${a}`;
  return Ha(() => (ot().diagrams?.show(r, n, a), hl.set(r, (hl.get(r) ?? 0) + 1), () => void hl.set(r, (hl.get(r) ?? 1) - 1)), [r]), ht(() => () => {
    hl.get(r) === 0 && (hl.delete(r), ot().engines?.release("chat-diagram", r));
  }, [r]), D.createElement("div", { className: "my-2 min-w-0", "data-perch-engine": "chat-diagram", "data-perch-key": r, role: "img", "aria-label": a.slice(0, 500), "data-testid": "chat-diagram" });
}
function f_({ text: n, streaming: a = !1 }) {
  const r = !!ot().coreCan?.(Py), i = D.useMemo(() => yx(n, a, r), [n, a, r]);
  if (i.length === 1 && i[0].kind === "markdown") return D.createElement(up, { text: i[0].text, outer: !0 });
  let s = Fc;
  return D.createElement(
    "div",
    { className: "message__markdown min-w-0", "data-testid": "chat-markdown" },
    i.map((c, d) => {
      if (c.kind === "diagram") return D.createElement(d_, { key: `diagram-${d}`, lang: c.lang, source: c.source });
      if (c.kind !== "ui") return D.createElement(up, { key: `markdown-${d}`, text: c.text, refs: c.refs, after: d > 0 });
      const u = s;
      return s = vh(c.blocks, u).left, D.createElement(Nx, { key: `ui-${d}`, blocks: c.blocks, budget: u });
    })
  );
}
let m_ = 0;
function p_({ path: n, content: a }) {
  const { source: r, truncated: i } = ox(a ?? ""), s = ot().markdown, c = D.useMemo(() => `markdown-${++m_}`, []);
  return Ha(() => {
    s?.show(c, r);
  }, [c, r]), ht(() => () => s?.release(c), [c]), D.createElement(
    "div",
    { className: "min-h-0 min-w-0 flex-1 overflow-auto px-4 py-3 text-[0.8rem]", style: { display: "flex", flexDirection: "column" }, tabIndex: 0, role: "region", "aria-label": `Rendered preview of ${n}`, "data-testid": "workspace-markdown-preview" },
    i && D.createElement(
      "p",
      { role: "status", className: "mt-0 text-[0.7rem] text-yellow", "data-testid": "workspace-markdown-truncated" },
      `This document is large: only the first ${Yi.toLocaleString()} characters are rendered. Switch to Source to see all of it.`
    ),
    D.createElement(
      "div",
      { className: "message__markdown file-markdown", style: { display: "flex", flexDirection: "column", flex: "1 1 0%", minHeight: 0 } },
      D.createElement("div", { "data-perch-engine": "markdown", "data-perch-key": c, className: "min-h-0 min-w-0 flex-1" })
    )
  );
}
const h_ = pa("file-menu"), g_ = /* @__PURE__ */ new Map(), b_ = ["requestTree", "searchFiles", "openFile", "reloadFile", "requestPreview", "updateDraft", "saveFile", "overwriteFile", "setWrap"];
function v_(n, a = {}) {
  const r = Lt((y) => y.workspaceFiles(n)), i = !!a.git, s = r.git?.entries, c = D.useMemo(() => i && s?.length ? hw(s) : g_, [s, i]), d = r.trees?.[""]?.state === "ready", { isGit: u, ready: p } = r.git ?? {};
  ht(() => {
    i && u && p && d && ot().gitReview?.(n)?.statusState !== "loading" && ot().gitDo("refreshStatus", n).catch(() => {
    });
  }, [i, u, p, d, n]);
  const v = D.useMemo(() => Object.fromEntries(b_.map((y) => [y, (...k) => (ot().filesDo(y, n, ...k), null)])), [n]), b = Lt((y) => !!y.contextBridgeAvailable?.(n)), g = D.useMemo(() => b ? (y) => {
    if (y.kind !== "editor") return ot().askAgent(n, y);
    const k = ot().workspaceFiles(n)?.documents?.[y.path];
    return ot().askAgent(n, { ...y, dirty: k?.content !== k?.savedContent });
  } : void 0, [b, n]);
  return D.useMemo(() => ({
    workspace: r.workspace,
    connected: r.connected,
    trees: r.trees,
    documents: r.documents,
    previews: r.previews,
    search: r.search ?? void 0,
    wrap: r.wrap,
    git: { ...r.git, decorations: c },
    actions: v,
    askAgent: g
  }), [r, c, v, g]);
}
const y_ = () => Lt((n) => n.statusLine()), x_ = () => Lt((n) => n.zoom()), w_ = () => Lt((n) => n.paneLook()), __ = () => Lt((n) => n.keybindings?.() ?? []), k_ = Object.freeze({ usage: Object.freeze([]), updatedAt: 0, spend: null, redeemResult: null });
function S_(n) {
  const a = !!n?.keepFresh, r = Lt((s) => s.statusLine?.().connected ?? !1), i = Lt((s) => s.planUsage?.() ?? k_);
  return ht(() => {
    if (!a || !r) return;
    let s;
    const c = () => {
      ot().command("usage.get"), s = setTimeout(c, 18e4);
    };
    return c(), () => clearTimeout(s);
  }, [a, r]), i;
}
const E_ = () => ot().command("usage.get", { force: !0 }), N_ = (n) => ot().command("usage.redeemReset", { accountId: n }), z_ = () => zr("app.zoom_reset"), T_ = {
  focused: "bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] hover:bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] text-fg font-semibold",
  visible: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg",
  hidden: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg"
}, C_ = (n, a, r) => ot().beginTabDrag?.(n, a, r);
function M_(n) {
  ht(() => ot().onRequest?.("new-tab", n) ?? void 0, [n]);
}
const A_ = (n) => zr("browser.open", { workspaceId: n }), j_ = (n, a) => zr("file.open", { workspaceId: n, path: a }), O_ = () => null, R_ = () => null, D_ = pa("new-file"), B_ = [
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
], H_ = /* @__PURE__ */ new Set(["discardPreview", "commitPreview", "previewBatch", "sendBatch"]);
function U_(n) {
  const a = {};
  for (const r of B_)
    a[r] = (...i) => {
      const s = ot().gitDo(r, n, ...i);
      return H_.has(r) ? s.then((c) => c ?? null, () => null) : (s.catch?.((c) => console.error(`perch: ${r}: ${c?.message ?? c}`)), null);
    };
  return a;
}
function q_(n) {
  const a = Lt((i) => i.gitReview(n)), r = D.useMemo(() => U_(n), [n]);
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
function Jh(n) {
  const { workspaceId: a } = n, r = `diff:${a}:${D.useId()}`, i = ot(), s = D.useRef(null);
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
  const c = Lt((p) => p.gitReview(a)).comments ?? [], d = D.useSyncExternalStore(qh, () => i.diff.seq(r)), u = D.useRef(n);
  return u.current = n, ht(() => {
    const p = u.current, v = (b) => c.find((g) => g.id === b);
    for (const b of i.diff.events(r))
      switch (b.type) {
        case "selectLine":
          p.onSelectLine?.(b.path, b.side, b.line, b.extend);
          break;
        case "addComment":
          p.onAddComment?.(b.path, b.side, b.line);
          break;
        case "askAgent":
          p.onAskAgent?.(b.path);
          break;
        case "toggleCollapsed":
          p.onToggleCollapsed?.(b.path);
          break;
        case "toggleViewed":
          p.onToggleViewed?.(b.path);
          break;
        case "openFile":
          p.onOpenFile?.(b.path);
          break;
        case "showAllLines":
          p.onShowAllLines?.();
          break;
        case "topFile":
          p.onTopFile?.(b.path);
          break;
        case "editComment": {
          const g = v(b.commentId);
          g && p.onEditComment?.(g);
          break;
        }
        case "editBody":
          p.onEditBody?.(b.text);
          break;
        case "saveEdit": {
          const g = v(b.commentId);
          g && p.onSaveEdit?.(g);
          break;
        }
        case "cancelEdit":
          p.onCancelEdit?.();
          break;
        case "commentBody":
          p.onCommentBody?.(b.text);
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
          const g = v(b.commentId);
          g && p.onResolve?.(g);
          break;
        }
        case "delete": {
          const g = v(b.commentId);
          g && p.onDelete?.(g);
          break;
        }
      }
  }, [d, r]), D.createElement("div", { "data-perch-engine": "diff", "data-perch-key": r, "data-testid": "git-diff", className: n.className ?? "min-h-0 flex-1" });
}
Jh.splitLayout = !0;
function L_(n) {
  return D.createElement(uw, { ...n, perch: ot() });
}
function G_(n, a) {
  const r = n.selection(a);
  if (r) return r;
  const i = n.value(a), s = i.split(`
`).length - (i.endsWith(`
`) && i.length ? 1 : 0);
  return { text: i, startLine: 1, endLine: Math.max(1, s) };
}
function Y_({ onGo: n, onClose: a }) {
  const [r, i] = D.useState(""), s = (c) => {
    c?.preventDefault?.();
    const [d, u] = r.split(":").map((p) => Number.parseInt(p, 10));
    Number.isFinite(d) ? n(d, Number.isFinite(u) ? u : 1) : a();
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
    D.createElement("button", { type: "button", className: Er, onClick: s }, "OK")
  );
}
function K_({ value: n, onChange: a, onSave: r, onCaret: i, readOnly: s, wrap: c, label: d, path: u, docKey: p, onAskAgent: v, ref: b }) {
  const g = ot().editor, y = D.useRef(null);
  y.current = { onChange: a, onSave: r, onCaret: i, onAskAgent: v };
  const [k, , N] = String(p).split("\0"), T = !!g && N !== void 0 && /^\d+$/.test(N), C = Lt((x) => T ? x.workspaceFiles(k)?.carets?.[p] ?? null : null);
  ht(() => {
    C && y.current.onCaret?.({ line: C.line, col: C.col });
  }, [C?.line, C?.col]);
  const U = D.useRef(n), [E, X] = D.useState(null), [K, G] = D.useState(!1), W = () => {
    if (!g || !y.current.onAskAgent) return;
    const { text: x, startLine: z, endLine: S } = G_(g, p);
    y.current.onAskAgent(x, z, S);
  };
  if (D.useImperativeHandle(b, () => ({
    openGoto: () => G(!0),
    focus: () => g?.focus(p),
    askAgent: W
  }), [p]), Ha(() => {
    if (!g) return;
    g.open(p, { path: u, value: n, readonly: !!s, wrap: !!c, label: d }), U.current = n;
    const x = g.watch(p, (z) => {
      for (const S of z)
        if (S.type === "change") {
          const M = g.value(p);
          U.current = M, y.current.onChange?.(M);
        } else S.type === "caret" ? y.current.onCaret?.({ line: S.line, col: S.col }) : S.type === "save" ? y.current.onSave?.() : S.type === "goto" ? G(!0) : S.type === "contextmenu" && X({ x: S.x, y: S.y });
    });
    return () => {
      x(), g.park(p);
    };
  }, [p]), ht(() => {
    !g || T || n === U.current || (U.current = n, g.setValue(p, n, { external: !0 }));
  }, [p, n]), ht(() => {
    g?.setReadonly(p, !!s);
  }, [p, s]), ht(() => {
    g?.setWrap(p, !!c);
  }, [p, c]), !g)
    return D.createElement("textarea", { className: "h-full min-h-0 w-full flex-1 bg-transparent font-mono text-text", "aria-label": d, value: n, readOnly: s, onChange: (x) => a?.(x.target.value) });
  const w = (x) => () => {
    X(null), x(), g.focus(p);
  }, h = E ? !!g.selection(p) : !1;
  return D.createElement(
    "div",
    { className: "relative flex h-full min-h-0 min-w-0 flex-1 flex-col", "aria-label": d },
    K && D.createElement(Y_, {
      onGo: (x, z) => {
        G(!1), g.goTo(p, x, z), g.focus(p);
      },
      onClose: () => {
        G(!1), g.focus(p);
      }
    }),
    D.createElement("div", { "data-perch-engine": "editor", "data-perch-key": p, className: "min-h-0 min-w-0 flex-1" }),
    E && D.createElement(Ax, {
      x: E.x,
      y: E.y,
      readOnly: !!s,
      canUndo: g.canUndo(p),
      canRedo: g.canRedo(p),
      hasSelection: h,
      onClose: () => X(null),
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
          X(null), G(!0);
        },
        ...v ? { askAgent: () => {
          X(null), W();
        } } : {}
      }
    })
  );
}
const V_ = Object.freeze({ pages: [], shownId: null, tabCount: 0 });
function Q_(n) {
  const a = Lt((r) => r.browserPages?.(n) ?? V_);
  return D.useMemo(() => {
    const r = (i, s) => ot().command(i, { workspaceId: n, ...s });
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
function X_({ pageId: n, active: a }) {
  const r = `drawer
${n}`;
  return ht(() => {
    a && ot().command("browser.focus", { key: r });
  }, [a, r]), D.createElement("div", {
    "data-perch-engine": "browser",
    "data-perch-key": r,
    "data-testid": "browser-page",
    style: { display: "flex", flex: "1 1 0%", minHeight: 0, minWidth: 0 }
  });
}
const pk = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  AgentIcon: Vh,
  BrowserPage: X_,
  ChatVisual: c_,
  Chevron: eu,
  CloseIcon: Cy,
  CodeEditor: K_,
  ConfirmDialog: W2,
  CopyButton: f2,
  DecisionsDialog: n_,
  Dialog: Xh,
  DiffView: Jh,
  EllipsisIcon: zy,
  FileAsset: L_,
  FileEntryMenu: h_,
  FileIcon: mw,
  FolderBrowser: P2,
  GearIcon: Ty,
  GitMarker: gw,
  HostStateDot: jy,
  InstructionsDialog: t_,
  Markdown: f_,
  MarkdownPreview: p_,
  MemoryDialog: e_,
  ModeSwitch: _w,
  NewFilePrompt: D_,
  NewSessionMenu: Z2,
  PageIcon: Ix,
  PlusIcon: dh,
  QrCode: Aw,
  Select: Hc,
  SessionDot: K2,
  SessionMenu: X2,
  SettingRow: Dw,
  SettingsGroup: jw,
  SettingsQuery: wr,
  SlashPopover: v2,
  Slot: V2,
  Submenu: Jx,
  Switch: Bw,
  TabDragLayer: R_,
  TabMenu: O_,
  WorktreeMenu: l_,
  agentStateColor: N2,
  anchoredPopoverStyle: x2,
  assetKind: wh,
  beginReorderDrag: s_,
  beginTabDrag: C_,
  bindHost: zx,
  buttonClass: be,
  cn: Mt,
  drawConfirmationsInPlace: $2,
  drawFolderBrowserInPlace: F2,
  drawWorktreeInPlace: a_,
  formatPath: Qw,
  ghostButton: S2,
  glassClass: Kw,
  iconButton: E2,
  isMac: Lh,
  keyLabel: Bc,
  menuDividerClass: Xi,
  menuItemClass: Gh,
  menuPanel: Nr,
  nestSessions: Y2,
  newId: w2,
  openBrowserTab: A_,
  openFileTab: j_,
  pickFolder: A2,
  redeemUsageReset: N_,
  refreshUsage: E_,
  resetZoom: z_,
  rowActionClass: k2,
  runCommand: zr,
  segmentClass: _2,
  settingsClass: Uw,
  shortcutFor: z2,
  shortcutLabel: Yh,
  startPaneWhenReady: Zh,
  startSession: M2,
  tabStateClass: T_,
  tapButtonClass: Vw,
  tip: T2,
  useAddProject: R2,
  useAddProjectRequest: G2,
  useAgentChoices: L2,
  useAttachmentPreview: s2,
  useBrowserPages: Q_,
  useDismissOnOutsideClick: xh,
  useGitReview: q_,
  useHome: C2,
  useHostSnapshot: Lt,
  useHosts: j2,
  useKeybindings: __,
  useNativeChat: u2,
  useNavigation: au,
  useNewTabRequest: M_,
  useNotifications: q2,
  usePaneLook: w_,
  usePlanUsage: S_,
  useResourceState: Yw,
  useSessionFolders: O2,
  useSettingsQuery: Hw,
  useStatusLine: y_,
  useWorkspaceFiles: v_,
  useWorkspaceTabs: o_,
  useZoom: x_,
  version: y2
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
const ru = {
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
  ru[n] = (a, r) => a[n](r);
const hk = Object.keys(ru);
function fc(n, a) {
  for (const [r, i] of Object.entries(a)) {
    const s = ru[r];
    if (!s) throw new Error(`the description key ${r} has no GPUI builder`);
    i != null && (n = s(n, i));
  }
  return n;
}
const Da = (n) => ({ clientX: n?.position?.x ?? 0, clientY: n?.position?.y ?? 0, ...$h(n) }), $h = (n) => {
  const a = n?.modifiers ?? {};
  return { metaKey: !!a.platform, ctrlKey: !!a.control, shiftKey: !!a.shift, altKey: !!a.alt };
}, Lc = /* @__PURE__ */ new WeakSet(), Zi = /* @__PURE__ */ new WeakSet(), Ji = /* @__PURE__ */ new WeakSet();
function dp(n, a, r) {
  const i = n.pressed, s = Da(r);
  return i && i.x === s.clientX && i.y === s.clientY ? i.id : a;
}
function Z_(n, a, r, i) {
  if (n.name) return n.name;
  if (!(a.size || n.hover || n.focus || n.active || n.track_hover && is.has(n.group) || r || i)) return null;
  const s = n.meta?.attrs["data-testid"];
  return s ? `~${n.id}:${s}` : `~${n.id}`;
}
const Wh = (n) => (n.children ?? []).some((a) => a.kind === "text" ? String(a.text ?? "").trim() !== "" : Wh(a));
function J_(n) {
  const a = n.meta?.attrs;
  return a && (a.title || (n.meta.tag === "button" && a["aria-label"] && !Wh(n) ? a["aria-label"] : "") || a["data-overflow-title"]) || "";
}
const Fh = (n, a = !1) => (n.children ?? []).some((r) => r.kind === "text" ? !a || /\s/.test(String(r.text ?? "").trim()) : r.kind === "div" && r.style?.flex_direction !== "row" && r.style?.whitespace !== "nowrap" && Fh(r, !0)), Qe = (n) => n.style?.display !== "hidden";
let is = /* @__PURE__ */ new Set(), bl = null, fp = null, mp = "nearest";
const gk = 8;
let $_ = 0;
function W_(n, a, r) {
  const i = n.scrolls ?? (n.scroll ? [n.scroll] : []);
  if (!i.length) return null;
  const s = a.areas ??= /* @__PURE__ */ new Map();
  let c = s.get(r);
  if (!c) {
    const u = new Set([...s.values()].map((v) => v.scroll));
    let p = i.find((v) => !u.has(v));
    if (!p) {
      const [v, b] = [...s].reduce((g, y) => y[1].seen < g[1].seen ? y : g);
      s.delete(v), p = b.scroll, p.set_scroll_top?.(0);
    }
    c = { scroll: p, ids: [], seen: 0 }, s.set(r, c);
  }
  c.seen = ++$_;
  const d = a.document;
  return d.scrollArea || (d.itemBounds = (u) => {
    for (const p of s.values()) {
      const v = p.ids.indexOf(u);
      if (v >= 0) return p.scroll.item_bounds?.(v) ?? null;
    }
    return null;
  }, d.scrollArea = (u) => {
    const p = s.get(u)?.scroll.scroll_top?.();
    return p?.height ? p : null;
  }), c;
}
function Ih(n, a) {
  for (const r of n.children ?? []) {
    if (r.kind === "text") continue;
    if (r.id === a) return [r];
    const i = Ih(r, a);
    if (i.length) return [r, ...i];
  }
  return [];
}
let Gc = null;
const pp = /* @__PURE__ */ new WeakMap();
function Ph(n, a = /* @__PURE__ */ new Set()) {
  let r = pp.get(n);
  if (!r) {
    r = /* @__PURE__ */ new Set();
    for (const { group: i, style: s } of n.group_hover ?? []) "display" in s && r.add(i);
    for (const i of n.children ?? []) if (i.kind !== "text") for (const s of Ph(i)) r.add(s);
    pp.set(n, r);
  }
  for (const i of r) a.add(i);
  return a;
}
let vn = null;
const F_ = (n, a, r, i, s, c, d) => `${+a}|${r}|${i.text_size}|${i.line_height}|${i.whitespace}|${i.text_ellipsis}|${+s}|${c ? `${c.group}|${c.color}` : ""}|${+Lc.has(n)}|${+Zi.has(n)}|${+Ji.has(n)}|${d.get(n)?.flex_basis ?? ""}`, I_ = 64, hp = /* @__PURE__ */ new WeakMap();
function tg(n) {
  let a = hp.get(n);
  if (a === void 0) {
    a = 1;
    for (const r of n.children ?? []) r.kind !== "text" && (a += tg(r));
    hp.set(n, a);
  }
  return a;
}
const gp = /* @__PURE__ */ new WeakMap();
function eg(n) {
  let a = gp.get(n);
  return a === void 0 && (a = n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll" || (n.children ?? []).some((r) => r.kind !== "text" && eg(r)), gp.set(n, a)), a;
}
function ng(n, a, r, i) {
  let s = P_(a.get(n), r.get(n));
  if (n.kind === "text") return s;
  for (const c of n.children ?? []) ng(c, a, r, i) || (s = !1);
  return s && i.add(n), s;
}
function P_(n, a) {
  if (n === a) return !0;
  if (!n || !a) return !1;
  const r = Object.keys(n);
  if (r.length !== Object.keys(a).length) return !1;
  for (const i of r) if (n[i] !== a[i]) return !1;
  return !0;
}
function Yc(n, a, r, i, s = !1, c = !1, d = null, u = {}, p = !1, v = /* @__PURE__ */ new Map(), b = null) {
  if (n.kind === "text") return v.get(n)?.text ?? n.text;
  const g = vn && !s && !eg(n) && !bl?.has(n.id) && tg(n) <= I_ ? F_(n, c, d, u, p, b, v) : null;
  if (g !== null && vn.clean.has(n)) {
    const k = vn.from.get(n), N = k?.key === g ? a.reuse(k.id, vn.generation) : null;
    if (N)
      return vn.next.set(n, { id: N.__id, key: g }), N;
  }
  const y = tk(n, a, r, i, s, c, d, u, p, v, b);
  return g !== null && vn.next.set(n, { id: y.__id, key: g }), y;
}
function tk(n, a, r, i, s, c, d, u, p, v, b) {
  const g = Lc.has(n);
  c ||= n.style.opacity === 0 || n.style.visibility === "invisible" || n.style.display === "hidden";
  const y = c && !!n.name;
  c && (n.name || n.range_name) && (n = { ...n, range_name: void 0, also: void 0 }), n.style.text_color !== void 0 && (b = null), d = n.style.text_color ?? d;
  const k = !!n.hover?.text_color && ig(n), N = n.group ?? (k ? `~g${n.id}` : null);
  k && (b = { group: N, color: n.hover.text_color }), u = { ...u };
  for (const j of ["text_size", "line_height", "whitespace", "text_ellipsis"]) n.style[j] !== void 0 && (u[j] = n.style[j]);
  const T = new Set(n.events ?? []), C = s ? { count: 0, hits: /* @__PURE__ */ new Set(), at: null } : !c && !n.pointer_none && n.style.position === "absolute" ? Gc : null, U = C ? C.count++ : -1;
  s && (Gc = C);
  let E;
  if (n.kind === "image" && !n.markup ? (E = a.image(n.src), n.object_fit && (E = E.object_fit(n.object_fit))) : E = a.div(), n.kind === "engine" && (E = E.child(i.engine ? i.engine(n.engine, n.key) : a.div())), n.markup && n.kind === "svg" && b && b.color !== d) {
    const { group: j, color: V } = b, q = () => a.div().absolute().top(0).left(0).size_full();
    E = E.child(q().group_hover(j, (Y) => Y.invisible()).child(i.icon(`~icon-${n.id}`, n.markup, d))).child(q().invisible().group_hover(j, (Y) => Y.visible()).child(i.icon(`~icon-${n.id}-hover`, n.markup, V)));
  } else n.markup && (E = E.child(i.icon(`~icon-${n.id}`, n.markup, n.kind === "svg" ? d : "")));
  const X = c ? "" : J_(n), K = Z_(n, T, !!C, !!X);
  if (K && (E = E.id(K)), y && E.unprobed && (E = E.unprobed()), X && (E = E.tooltip(X, !n.meta.attrs.title && X === n.meta.attrs["data-overflow-title"])), n.measure && (E = E.measure(n.measure)), bl?.has(n.id) && !(n.children ?? []).some((j) => bl.has(j.id)) && (bl = null, E = E.reveal_in(fp, mp)), n.name && E.also_named) for (const j of n.also ?? []) E = E.also_named(j);
  E = fc(E, { ...n.style, ...v.get(n) });
  const G = u.whitespace !== "nowrap" && !u.text_ellipsis;
  p && G && n.style.flex_shrink !== 0 && n.style.min_w === void 0 && Fh(n) && (E = E.min_w(0));
  for (const j of ["hover", "focus", "active"]) n[j] && (E = E[j]((V) => fc(V, n[j])));
  N && (E = E.group(N));
  for (const { group: j, style: V } of n.group_hover ?? []) {
    const { display: q, ...Y } = V;
    Object.keys(Y).length && (E = E.group_hover(j, (A) => fc(A, Y)));
  }
  const W = (n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll") && r.document ? W_(a, r, n.id) : null;
  if (W) {
    const { scroll: j } = W, V = r.document.scrollTarget;
    (V ? (n.children ?? []).filter(Qe).findIndex((A) => rg(A, V.id)) : -1) >= 0 && (r.document.scrollTarget = null, bl = new Set(Ih(n, V.id).map((A) => A.id)), fp = j, mp = r.document.scrollBlock), E = E.track_scroll(j), W.ids = (n.children ?? []).filter(Qe).map((A) => A.id);
    const Y = r.document.scrollTo;
    Y?.id === n.id && j.set_scroll_top && (r.document.scrollTo = null, j.set_scroll_top(Y.top));
  }
  const w = n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll";
  n.style.overflow_x === "scroll" && n.meta.attrs["data-edge-fades"] !== void 0 && (E = E.edge_fades());
  const h = s && !n.pointer_none || n.blocks_pointer;
  if ((w && Zi.has(n) || h) && (E = E.on_scroll_wheel((j, V) => V.stop_propagation?.())), w && T.has("scroll") && (n.meta.attrs["data-scroll-edges"] !== void 0 ? E = E.on_scroll_edges((j) => {
    r.dispatch(n.id, "scroll", {}), j.notify();
  }) : E = E.on_scroll_wheel((j, V) => {
    r.dispatch(n.id, "scroll", {}), V.notify();
  })), w && n.meta.attrs["data-keep-place"] !== void 0 && (E = E.keep_place(String(n.meta.attrs["data-keep-place"]))), w || Zi.has(n)) for (const j of n.children ?? []) j.kind !== "text" && Zi.add(j);
  n.kind === "input" && !n.disabled && (E = E.on_mouse_down("left", (j, V) => {
    j.bounds && r.setBounds(n.id, j.bounds), r.focus(n.id), V.notify();
  }));
  const x = n.kind === "input" ? n : n.meta?.tag === "label" ? lg(n) : null;
  x && !x.disabled && /^(checkbox|radio)$/.test(x.input_type) && (E = E.on_click((j, V) => {
    V.stop_propagation?.(), r.toggle(x.id), V.notify();
  }));
  const z = ["click", "double_click", "context_menu", "mouse_down", "mouse_up"].some((j) => T.has(j));
  if (z || g) for (const j of n.children ?? []) j.kind !== "text" && Lc.add(j);
  if (z && (E = E.on_mouse_down("left", (j, V) => {
    V.stop_propagation?.(), j.bounds && r.setBounds(n.id, j.bounds);
    const q = { ...Da(j), button: 0, buttons: 1, detail: j.click_count }, Y = dp(r, n.id, j);
    r.pressed = null, r.dispatch(Y, "pointerdown", { ...q, pointerType: "mouse" }), r.dispatch(Y, "mousedown", q) && r.pressFocus?.(Y), V.notify();
  }), E = E.on_mouse_down("right", (j, V) => {
    V.stop_propagation?.(), j.bounds && r.setBounds(n.id, j.bounds);
    const q = dp(r, n.id, j);
    r.pressed = null, r.dispatch(q, "contextmenu", { ...Da(j), button: 2 }), V.notify();
  }), E = E.on_mouse_up("left", (j, V) => {
    V.stop_propagation?.();
    const q = { ...Da(j), button: 0 };
    r.dispatch(n.id, "pointerup", { ...q, pointerType: "mouse" }), r.dispatch(n.id, "mouseup", q), V.notify();
  }), E = E.on_click((j, V) => {
    r.dispatch(n.id, j.click_count === 2 && T.has("double_click") ? "dblclick" : "click", { detail: j.click_count, button: 0, ...$h(j) }), V.notify();
  })), n.blocks_pointer && !z)
    for (const j of ["left", "right"]) E = E.on_mouse_down(j, (V, q) => q.stop_propagation?.());
  else if (g && !z)
    for (const j of ["left", "right"])
      E = E.on_mouse_down(j, (V) => {
        const q = Da(V);
        (r.pressed?.x !== q.clientX || r.pressed?.y !== q.clientY) && (r.pressed = { id: n.id, x: q.clientX, y: q.clientY });
      });
  if (T.has("drop") || Ji.has(n)) for (const j of n.children ?? []) j.kind !== "text" && Ji.add(j);
  (T.has("drop") || z && Ji.has(n)) && (E = E.on_drop((j, V) => {
    r.drop(n.id, j.paths ?? []), V.notify();
  })), T.has("mouse_move") && (E = E.on_mouse_move((j) => {
    const V = Da(j);
    r.dispatch(n.id, "pointermove", { ...V, pointerType: "mouse" }), r.dispatch(n.id, "mousemove", V);
  }));
  const M = n.track_hover && is.has(n.group);
  if ((M || T.has("hover")) && (E = E.on_hover((j, V) => {
    if (T.has("hover")) for (const q of j ? ["pointerenter", "mouseenter"] : ["pointerleave", "mouseleave"]) r.dispatch(n.id, q, { pointerType: "mouse" });
    M && (r.hover(n.id, j), V.notify());
  })), C && (E = E.on_mouse_down_out((j, V) => {
    const q = Da(j), Y = `${q.clientX},${q.clientY}`;
    if (C.at !== Y && (C.at = Y, C.hits = /* @__PURE__ */ new Set()), C.hits.add(U), C.hits.size < C.count) return;
    C.at = null;
    const A = r.targetAt?.(q.clientX, q.clientY), I = A ? r.dispatchOutside : r.dispatch;
    I(A ?? r.document.body.id, "pointerdown", { ...q, pointerType: "mouse" }), I(A ?? r.document.body.id, "mousedown", q), V.notify();
  })), n.kind === "input" && !/^(checkbox|radio|range|color|file|select)$/.test(n.input_type)) {
    const j = n.value ? String(n.value) : String(n.placeholder ?? "");
    let V = a.div().whitespace_nowrap().overflow_x_hidden();
    const q = Ba(u);
    if (q && (V = V.h(q)), n.input_type === "textarea" && n.value) {
      const Y = String(n.value).split(`
`);
      E = E.flex().flex_col(), Y.forEach((A, I) => {
        let tt = a.div().flex_none();
        if (q && (tt = tt.min_h(q)), n.caret && I === Y.length - 1) {
          const lt = a.div().w(1).flex_none().bg(d ?? "#ffffff").loop("opacity", { from: 1, to: 0, period: 800, easing: "linear" });
          tt = tt.flex().flex_row().flex_wrap();
          for (const rt of A.match(/\S+\s*|\s+/g) ?? []) tt = tt.child(a.div().flex_none().child(rt));
          tt = tt.child(q ? lt.h(q) : lt);
        } else A && (tt = tt.child(A));
        E = E.child(tt);
      });
    } else {
      !n.value && d && (V = V.text_color(nk(d)));
      const Y = n.input_type === "password" && n.value ? "•".repeat([...j].length) : j;
      if (n.caret) {
        const A = a.div().w(1).flex_none().bg(d ?? "#ffffff").loop("opacity", { from: 1, to: 0, period: 800, easing: "linear" });
        V = V.flex().flex_row(), V = n.value ? V.child(Y).child(A) : j ? V.child(A.mr(-1)).child(j) : V.child(A.h(q ?? Math.round((u.text_size ?? 13) * 1.2))), E = E.child(V);
      } else j && (E = E.child(V.child(Y)));
    }
    n.field_w && (E = E.child(a.div().w(n.field_w).h(0))), n.input_type !== "textarea" && (E = E.flex().flex_col().justify_center());
  }
  const H = u.whitespace === "nowrap" ? Ba(u) : null, Z = n.style.display === "flex" && !String(n.style.flex_direction ?? "row").startsWith("col");
  let F = !n.range_name;
  const R = n.style.display === "flex" && String(n.style.flex_direction ?? "row").startsWith("col") && (n.style.h === void 0 || n.style.h === "auto") && typeof n.style.max_h == "number";
  for (const j of (n.children ?? []).filter(Qe)) {
    const V = j.style?.flex_basis;
    R && j.style.flex_grow > 0 && (V === 0 || typeof V == "string" && V.endsWith("%")) && v.set(j, { ...v.get(j), flex_basis: "auto" });
    let q = Yc(j, a, r, i, !1, c, d, u, Z && j.style?.position !== "absolute", v, b);
    const Y = !F && (j.kind === "text" || !j.meta), A = j.kind === "text" ? v.get(j)?.h ?? H : null, I = j.kind === "text" ? v.get(j)?.w : void 0;
    if (Y || A || I !== void 0) {
      let tt = a.div();
      Y && (tt = tt.id(n.range_name)), Y && !Z && n.style.display === "flex" && (tt = tt[`self_${ek[u.text_align] ?? "start"}`]().max_w("100%")), A && (tt = tt.h(A)), I !== void 0 && (tt = tt.w(I).flex_none().whitespace_nowrap()), q = tt.child(q), F ||= Y;
    }
    E = E.child(q);
  }
  return E;
}
const ek = { center: "center", right: "end", end: "end" };
function nk(n) {
  const a = String(n);
  if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(a)) return n;
  const r = a.length === 9 ? Number.parseInt(a.slice(7), 16) : 255;
  return `${a.slice(0, 7)}${Math.round(r / 2).toString(16).padStart(2, "0")}`;
}
const ag = /^(?:[!-,.-~]+|\S)$/u, lg = (n) => {
  for (const a of n.children ?? []) {
    if (a.kind === "input" && /^(checkbox|radio)$/.test(a.input_type)) return a;
    const r = a.kind === "text" ? null : lg(a);
    if (r) return r;
  }
  return null;
}, rg = (n, a) => n.id === a || (n.children ?? []).some((r) => r.kind !== "text" && rg(r, a)), ig = (n) => !!n.markup || (n.children ?? []).some((a) => a.kind !== "text" && ig(a));
function Ba(n) {
  const a = n.line_height;
  return typeof a == "string" && a.endsWith("px") ? Number.parseFloat(a) : typeof a == "number" && typeof n.text_size == "number" ? a * n.text_size : null;
}
function bk(n, a, r, i, s = 0, c = !1) {
  const d = [n.root, ...n.overlays];
  is = /* @__PURE__ */ new Set(), Gc = null;
  for (const k of d) Ph(k, is);
  const u = /* @__PURE__ */ new Map();
  i.measure && rk(d, i.measure, u);
  const p = s > 0 ? ck(d, s, u) : /* @__PURE__ */ new Map();
  s > 0 && i.measure && ak(d, s, i.measure, p), sk(d, p), ik(d, p);
  for (const [k, N] of u) p.set(k, { ...p.get(k), ...N });
  const v = a.reuse && a.renderGeneration ? r.retained ??= { built: /* @__PURE__ */ new Map(), overrides: /* @__PURE__ */ new Map(), generation: -1 } : null, b = new Map(p);
  v && n.root && (vn = { from: v.built, generation: v.generation, clean: /* @__PURE__ */ new Set(), next: /* @__PURE__ */ new Map() }, ng(n.root, p, v.overrides, vn.clean));
  let g;
  try {
    g = a.div().relative().size_full().child(Yc(n.root, a, r, i, !1, !1, null, {}, !1, p)), v && Object.assign(v, { built: vn?.next ?? /* @__PURE__ */ new Map(), overrides: b, generation: a.renderGeneration() ?? -1 });
  } finally {
    vn = null, bl = null;
  }
  let y = c && n.overlays.length ? a.div().relative().size_full().window_layer() : g;
  for (const k of n.overlays) y = y.child(Yc(k, a, r, i, !0, !1, null, {}, !1, p));
  return y === g ? g : g.child(y);
}
function ak(n, a, r, i) {
  (Hi.scale !== a || Hi.measure !== r) && (Hi = { scale: a, measure: r, widths: /* @__PURE__ */ new WeakMap(), fonts: /* @__PURE__ */ new WeakMap(), keys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap() });
  const { widths: s, fonts: c, keys: d, visits: u } = Hi, p = [], v = (E, X) => i.set(E, { ...i.get(E), ...X }), b = (E, X) => {
    p.push(E, X), v(E, X);
  }, g = ["text_size", "font_weight", "font_family", "italic", "whitespace", "text_ellipsis"];
  function y(E, X, K) {
    if (E.kind === "text") {
      if (!(X.whitespace === "nowrap" || ag.test(E.text)) || X.text_ellipsis || K || typeof X.text_size != "number") return NaN;
      const M = r(E.text, { size: X.text_size, weight: X.font_weight ?? 400, family: X.font_family ?? ".SystemUIFont", italic: !!X.italic });
      return Number.isFinite(M) ? M : NaN;
    }
    if (!Qe(E) || E.kind === "input" || E.kind === "engine" || E.markup) return k(E);
    const G = `${X.text_size}|${X.font_weight}|${X.font_family}|${X.italic}|${X.whitespace}|${X.text_ellipsis}|${+K}`;
    if (d.get(E) === G && s.has(E)) return s.get(E);
    d.set(E, G);
    const W = { ...X };
    for (const S of g) E.style[S] !== void 0 && (W[S] = E.style[S]);
    W.text_ellipsis = !!E.style.text_ellipsis, c.set(E, W);
    const w = E.style, h = (E.children ?? []).filter(sn), x = h.map((S) => y(S, W, K || !!E.tabular));
    let z = k(E);
    if (!Number.isFinite(z) && w.w === void 0) {
      const S = h.map((H, Z) => x[Z] + (H.kind === "text" ? 0 : dt(H.style.ml) + dt(H.style.mr)));
      let M;
      h.length ? Ie(E) ? M = h.some((H) => H.kind !== "text" && H.style.flex_grow > 0) || w.flex_wrap === "wrap" ? NaN : S.reduce((H, Z) => H + Z, 0) + dt(w.gap_x) * (h.length - 1) : M = Math.max(...S) : M = 0, z = M + dt(w.pl) + dt(w.pr) + dt(w.border_l) + dt(w.border_r), typeof w.min_w == "number" && (z = Math.max(z, w.min_w)), typeof w.max_w == "number" && (z = Math.min(z, w.max_w));
    }
    return s.set(E, z), z;
  }
  const k = (E) => typeof E.style?.w == "number" ? E.style.w : NaN, N = () => ({ exact: 0, laid: 0 }), T = (E, X) => {
    if (!Number.isFinite(X))
      return Object.assign(E, N()), NaN;
    E.exact += X;
    const K = Math.round(E.exact * a + 1e-9) / a, G = K - E.laid;
    return E.laid = K, G;
  }, C = (E) => Ie(E) && E.style.flex_wrap !== "wrap" && (E.style.justify ?? "start") === "start";
  function U(E) {
    if (!E || E.kind === "text" || !Qe(E)) return;
    const X = d.get(E), K = u.get(E);
    if (K && X !== void 0 && K.key === X) {
      for (let w = 0; w < K.log.length; w += 2)
        p.push(K.log[w], K.log[w + 1]), v(K.log[w], K.log[w + 1]);
      return;
    }
    const G = p.length, W = (E.children ?? []).filter(sn);
    if (C(E) && W.length > 1) {
      const w = dt(E.style.gap_x), h = N(), x = !(w && W.some((z) => z.kind === "text" || !Number.isFinite(dt(z.style.ml))));
      b(E, { border_l: T(h, dt(E.style.border_l)), pl: T(h, dt(E.style.pl)) }), x && w && b(E, { gap_x: 0 }), W.forEach((z, S) => {
        const M = (S && x ? w : 0) + (z.kind === "text" ? 0 : dt(z.style.ml));
        if (z.kind === "text")
          M && Object.assign(h, N());
        else {
          const R = T(h, M);
          Number.isFinite(R) && b(z, { ml: R });
        }
        const H = z.kind === "text" ? c.get(E) ?? {} : null, Z = z.kind === "text" ? y(z, H, !!E.tabular) : s.get(z);
        if ((z.kind === "text" || !(z.style.flex_grow > 0)) && Number.isFinite(Z)) {
          const R = { w: T(h, Z) };
          z.kind !== "text" && typeof z.style.w != "number" && z.style.min_w === void 0 && (R.whitespace = "nowrap", R.flex_shrink = 0), b(z, R);
        } else Object.assign(h, N());
        if (z.kind !== "text") {
          const R = T(h, dt(z.style.mr));
          Number.isFinite(R) && b(z, { mr: R });
        }
      });
    }
    for (const w of E.children ?? []) w.kind !== "text" && U(w);
    X !== void 0 && u.set(E, { key: X, log: p.slice(G) });
  }
  for (const E of n)
    E && (y(E, {}, !1), U(E));
}
let Hi = { scale: 0, measure: null };
const lk = /(?<= +)(?=[^ ])|(?<=[\p{L}\p{N}]-)(?=[\p{L}\p{N}])/u;
function rk(n, a, r) {
  const i = ["text_size", "font_weight", "font_family", "italic", "line_height"], s = (b) => typeof b == "number" ? b : 0, c = (b, g) => g && ss(g) && !Ie(g) && b.style.position !== "absolute" && !["start", "center", "end"].includes(b.style.self) && !["start", "center", "end"].includes(g.style.items);
  Ui.measure !== a && (Ui = { measure: a, walks: /* @__PURE__ */ new WeakMap() });
  const d = [], u = (b, g) => {
    d.push(b, g), r.set(b, { ...r.get(b), ...g });
  }, p = (b, g, y, k) => {
    if (!b || b.kind === "text" || !Qe(b)) return;
    const N = `${y}|${+c(b, g)}|${k.text_size}|${k.font_weight}|${k.font_family}|${k.italic}|${k.line_height}`, T = Ui.walks.get(b);
    if (T?.key === N) {
      for (let U = 0; U < T.log.length; U += 2) u(T.log[U], T.log[U + 1]);
      return;
    }
    const C = d.length;
    v(b, g, y, k), Ui.walks.set(b, { key: N, log: d.slice(C) });
  }, v = (b, g, y, k) => {
    const N = b.style;
    let T = typeof N.w == "number" ? N.w : N.w === "100%" ? y : c(b, g) ? y - s(N.ml) - s(N.mr) : NaN;
    typeof N.max_w == "number" && (T = Math.min(T, N.max_w));
    const C = T - s(N.pl) - s(N.pr) - s(N.border_l) - s(N.border_r), U = { ...k };
    for (const X of i) N[X] !== void 0 && (U[X] = N[X]);
    const E = b.children ?? [];
    if (b.break_anywhere && Number.isFinite(C) && C > 0 && typeof U.text_size == "number" && E.length && E.every((X) => X.kind === "text")) {
      const X = { size: U.text_size, weight: U.font_weight ?? 400, family: U.font_family ?? ".SystemUIFont", italic: !!U.italic }, K = (w) => a(w.trimEnd(), X) <= C + 0.01;
      let G = 0;
      for (const w of E) {
        const h = [];
        for (const z of w.text.split(`
`)) {
          let S = "";
          for (const M of z.split(lk)) {
            if (K(S + M)) {
              S += M;
              continue;
            }
            S && h.push(S.trimEnd()), S = "";
            for (const H of M)
              S && !K(S + H) && (h.push(S), S = ""), S += H;
          }
          h.push(S.trimEnd());
        }
        const x = h.join(`
`);
        h.every((z) => !z || K(z)) ? x !== w.text && u(w, { text: x }) : G = NaN, G += h.length;
      }
      const W = Ba(U);
      Number.isFinite(G) && W && N.h === void 0 && E.length === 1 && u(b, { h: G * W + s(N.pt) + s(N.pb) + s(N.border_t) + s(N.border_b) });
    }
    for (const X of E) p(X, b, Ie(b) ? NaN : C, U);
  };
  for (const b of n) p(b, null, NaN, {});
}
let Ui = { measure: null };
function ik(n, a) {
  const r = (i, s) => {
    if (!i || i.kind === "text" || !Qe(i)) return;
    const c = i.style, d = c.position === "absolute" ? c.w === void 0 && (c.left === void 0 || c.right === void 0) : s && typeof c.w != "number";
    if (d && Ie(i))
      for (const u of i.children ?? []) {
        const p = u.kind === "text" ? void 0 : u.style.flex_basis;
        u.kind !== "text" && u.style.flex_grow > 0 && (p === 0 || typeof p == "string" && p.endsWith("%")) && a.set(u, { ...a.get(u), flex_basis: "auto" });
      }
    for (const u of i.children ?? []) r(u, d);
  };
  for (const i of n) r(i, !1);
}
function sk(n, a) {
  const r = a.heights ?? /* @__PURE__ */ new Map(), i = (p) => r.get(p), s = (p) => {
    const v = i(p);
    if (Number.isFinite(v)) return v;
    if (p.kind === "text" || !Qe(p)) return 0;
    const b = p.style, g = typeof b.min_h == "number" ? b.min_h : 0, y = (p.children ?? []).filter(sn), k = y.map((C) => s(C) + (C.kind === "text" ? 0 : Math.max(0, dt(C.style.mt) || 0) + Math.max(0, dt(C.style.mb) || 0))), N = y.length ? Ie(p) ? Math.max(...k) : k.reduce((C, U) => C + U, 0) + (b.display === "flex" ? (dt(b.gap_y) || 0) * (y.length - 1) : 0) : 0, T = [b.pt, b.pb, b.border_t, b.border_b].reduce((C, U) => C + (dt(U) || 0), 0);
    return Math.max(g, N + T);
  }, c = (p) => !(p.children ?? []).filter(sn).length || Ie(p) ? NaN : s({ ...p, style: { ...p.style, h: void 0, max_h: void 0, min_h: void 0 } }), d = (p, v) => {
    const b = p.style;
    if (typeof b.h == "number") return b.h;
    if (typeof b.max_h == "number") return b.max_h;
    if (!v || !ss(v) || Ie(v)) return NaN;
    const g = v.style, y = typeof g.h == "number" ? g.h : typeof g.max_h == "number" ? g.max_h : NaN, k = (v.children ?? []).filter(sn);
    let N = 0;
    for (const C of k) {
      if (C === p) continue;
      const U = i(C);
      if (!Number.isFinite(U)) return NaN;
      N += U + (C.kind === "text" ? 0 : dt(C.style.mt) + dt(C.style.mb));
    }
    const T = g.display === "flex" ? dt(g.gap_y) * Math.max(0, k.length - 1) : 0;
    return y - dt(g.pt) - dt(g.pb) - dt(g.border_t) - dt(g.border_b) - N - T - dt(b.mt) - dt(b.mb);
  }, u = (p, v) => {
    if (!(!p || p.kind === "text" || !Qe(p))) {
      if (p.scrollbar > 0 && p.style.overflow_y === "scroll") {
        const b = c(p), g = d(p, v);
        Number.isFinite(b) && Number.isFinite(g) && b > g + 0.01 && a.set(p, { ...a.get(p), pr: dt(p.style.pr) + p.scrollbar });
      }
      for (const b of p.children ?? []) u(b, p);
    }
  };
  for (const p of n) u(p, null);
}
const ok = ["text_size", "line_height", "whitespace", "text_ellipsis"], dt = (n) => n == null ? 0 : typeof n == "number" ? n : NaN, ss = (n) => n.style.display === "flex" ? n.style.flex_direction === "col" : !0, Ie = (n) => n.style.display === "flex" && (n.style.flex_direction ?? "row") === "row", sn = (n) => n.kind === "text" || Qe(n) && n.style.position !== "absolute";
function ck(n, a, r = /* @__PURE__ */ new Map()) {
  const i = [...r.values()].map((h) => h.h ?? "").join(",");
  (qi.scale !== a || qi.brokenKey !== i) && (qi = { ...sg(a), brokenKey: i });
  const { heights: s, texts: c, textKeys: d, visits: u, places: p } = qi, v = /* @__PURE__ */ new Map(), b = [], g = (h, x) => {
    const z = v.get(h);
    v.set(h, z ? { ...z, ...x } : x);
  }, y = (h, x) => {
    let z = null;
    for (const S in x)
      Number.isFinite(x[S]) && ((z ??= {})[S] = x[S]);
    z && (b.push(h, z), g(h, z));
  }, k = (h) => {
    for (let x = 0; x < h.length; x += 2)
      b.push(h[x], h[x + 1]), g(h[x], h[x + 1]);
  };
  function N(h, x) {
    if (h.kind === "text") return x.whitespace === "nowrap" || ag.test(h.text) ? Ba(x) ?? NaN : NaN;
    const z = `${x.text_size}|${x.line_height}|${x.whitespace}|${x.text_ellipsis}`;
    if (d.get(h) === z && s.has(h)) return s.get(h);
    let S = x;
    for (const R of ok) h.style[R] !== void 0 && h.style[R] !== S[R] && (S === x && (S = { ...x }), S[R] = h.style[R]);
    d.set(h, z), c.set(h, S);
    const M = h.style, H = (h.children ?? []).filter(sn), Z = H.map((R) => N(R, S));
    let F;
    if (r.get(h)?.h !== void 0) F = r.get(h).h;
    else if (M.h !== void 0 && M.h !== "auto") F = dt(M.h);
    else if (h.kind === "engine") F = NaN;
    else if (h.kind === "input")
      F = (h.input_type === "textarea" || h.input_type === "select" ? NaN : Ba(S) ?? NaN) + dt(M.pt) + dt(M.pb) + dt(M.border_t) + dt(M.border_b), M.min_h !== void 0 && (F = Math.max(F, dt(M.min_h)));
    else {
      const R = H.map((V, q) => (V.kind === "text" ? 0 : dt(V.style.mt) + dt(V.style.mb)) + Z[q]);
      let j;
      if (Ie(h)) j = M.flex_wrap === "wrap" ? NaN : M.items === "baseline" ? C(H, Z, S) : Math.max(0, ...R);
      else if (ss(h)) {
        const V = H.some((Y) => Y.kind !== "text" && (Y.style.flex_grow > 0 || Y.style.flex_basis !== void 0)), q = M.display !== "flex" && H.some((Y) => Y.kind !== "text" && (dt(Y.style.mt) || dt(Y.style.mb)));
        j = V || q ? NaN : R.reduce((Y, A) => Y + A, 0) + (M.display === "flex" ? dt(M.gap_y) * Math.max(0, H.length - 1) : 0);
      } else j = NaN;
      F = j + dt(M.pt) + dt(M.pb) + dt(M.border_t) + dt(M.border_b), M.min_h !== void 0 && (F = Math.max(F, dt(M.min_h))), M.max_h !== void 0 && (F = Math.min(F, dt(M.max_h)));
    }
    return s.set(h, F), F;
  }
  const T = (h) => (Ba(h) - (yr + Gp) * h.text_size) / 2 + yr * h.text_size;
  function C(h, x, z) {
    let S = 0, M = 0;
    for (const [H, Z] of h.entries()) {
      const F = Z.kind === "text" ? z : c.get(Z);
      if (!(Z.kind === "text" || (Z.children ?? []).filter(sn).every((q) => q.kind === "text")) || !Number.isFinite(x[H]) || typeof F.text_size != "number") return NaN;
      const j = Z.kind === "text" ? {} : Z.style, V = dt(j.mt) + dt(j.border_t) + dt(j.pt) + T(F);
      S = Math.max(S, V), M = Math.max(M, dt(j.mt) + x[H] + dt(j.mb) - V);
    }
    return S + M;
  }
  const U = () => ({ exact: 0, laid: 0 }), E = (h, x) => {
    if (!Number.isFinite(x))
      return Object.assign(h, U()), NaN;
    h.exact += x;
    const z = Math.round(h.exact * a + 1e-9) / a, S = z - h.laid;
    return h.laid = z, S;
  };
  function X(h) {
    if (h.kind === "text" || !Qe(h)) return;
    const x = d.get(h), z = u.get(h);
    if (z && x !== void 0 && z.key === x) return k(z.log);
    const S = b.length;
    for (const M of (h.children ?? []).filter((H) => H.kind !== "text" && Qe(H) && H.style.position === "absolute")) X(M);
    if (ss(h) && !Ie(h)) {
      const M = U();
      y(h, { border_t: E(M, dt(h.style.border_t)), pt: E(M, dt(h.style.pt)) }), K(h, M);
    } else for (const M of (h.children ?? []).filter(sn)) M.kind !== "text" && X(M);
    x !== void 0 && u.set(h, { key: x, log: b.slice(S) });
  }
  function K(h, x) {
    const z = (h.children ?? []).filter(sn), S = h.style.display === "flex" ? dt(h.style.gap_y) : 0;
    if (S && z.some((M) => M.kind === "text")) {
      for (const M of z) M.kind !== "text" && X(M);
      return !1;
    }
    return S && y(h, { gap_y: 0 }), z.forEach((M, H) => {
      if (M.kind === "text") {
        const Z = N(M, c.get(h) ?? {});
        Number.isFinite(Z) ? y(M, { h: E(x, Z) }) : Object.assign(x, U());
        return;
      }
      if (y(M, { mt: E(x, (H ? S : 0) + dt(M.style.mt)) }), Number.isFinite(s.get(M))) W(M, x);
      else if (G(M)) {
        const Z = M.style;
        y(M, { border_t: E(x, dt(Z.border_t)), pt: E(x, dt(Z.pt)) }), y(M, { pb: E(x, dt(Z.pb)), border_b: E(x, dt(Z.border_b)) });
      } else
        X(M), Object.assign(x, U());
      y(M, { mb: E(x, dt(M.style.mb)) });
    }), !0;
  }
  function G(h) {
    const x = h.style, z = (h.children ?? []).filter(sn), S = Ba(c.get(h) ?? {});
    return h.kind === "div" && !Ie(h) && z.length > 0 && z.every((M) => M.kind === "text") && Number.isInteger(S) && [x.h, x.min_h, x.max_h].every((M) => M === void 0 || M === "auto");
  }
  function W(h, x) {
    const z = `${d.get(h)}|${Math.round((x.exact - x.laid) * 1e6)}`, S = p.get(h);
    if (S && S.key === z) {
      k(S.log), x.exact += S.exact, x.laid += S.laid;
      return;
    }
    const M = b.length, [H, Z] = [x.exact, x.laid];
    w(h, x), p.set(h, { key: z, log: b.slice(M), exact: x.exact - H, laid: x.laid - Z });
  }
  function w(h, x) {
    const z = h.style;
    for (const F of (h.children ?? []).filter((R) => R.kind !== "text" && Qe(R) && R.style.position === "absolute")) X(F);
    const S = x.laid, M = x.exact;
    y(h, { border_t: E(x, dt(z.border_t)), pt: E(x, dt(z.pt)) });
    const H = z.h !== void 0 && z.h !== "auto" || r.get(h)?.h !== void 0, Z = s.get(h) - dt(z.pt) - dt(z.pb) - dt(z.border_t) - dt(z.border_b);
    if (h.kind === "input")
      H || E(x, Z);
    else if (Ie(h) || H && (z.justify ?? "start") !== "start") {
      for (const F of (h.children ?? []).filter(sn)) F.kind !== "text" && X(F);
      H || E(x, Z);
    } else !K(h, x) && !H && E(x, Z);
    if (H) {
      x.exact = M + s.get(h), x.laid = Math.round(x.exact * a + 1e-9) / a, y(h, { h: x.laid - S });
      return;
    }
    y(h, { pb: E(x, dt(z.pb)), border_b: E(x, dt(z.border_b)) }), y(h, { h: x.laid - S });
  }
  for (const h of n)
    N(h, {}), X(h);
  return Object.defineProperty(v, "heights", { value: s }), v;
}
const sg = (n) => ({ scale: n, heights: /* @__PURE__ */ new WeakMap(), texts: /* @__PURE__ */ new WeakMap(), textKeys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap(), places: /* @__PURE__ */ new WeakMap() });
let qi = sg(0);
const vk = { sidebar: [{ name: "sidebar-root", selector: "aside.sidebar" }, { name: "sidebar-content", selector: "aside.sidebar > div:first-child" }, { name: "host-switcher", selector: '[data-testid="host-switcher"]' }, { name: "host-chip", selector: '[data-testid="host-switcher"] > div' }, { name: "host-badge", selector: ".sidebar__env-badge" }, { name: "host-name", selector: ".sidebar__env-host" }, { name: "host-meta", selector: '[data-testid="host-switcher"] > div > div:first-child > span:nth-child(3)' }, { name: "host-line", selector: ".sidebar__env-cwd" }, { name: "host-caret", selector: '[data-testid="host-switcher"] > span[aria-hidden="true"]' }, { name: "new-session-button", selector: 'button[data-testid^="new-session-"]', key: { self: !0, attr: "data-testid", strip: "new-session-" } }, { name: "new-session-icon", selector: 'button[data-testid^="new-session-"] > svg' }, { name: "new-session-label", selector: 'button[data-testid^="new-session-"]', textRange: !0 }, { name: "new-session-shortcut", selector: 'button[data-testid^="new-session-"] > span' }, { name: "overview", selector: '[data-testid="workspace-overview"]' }, { name: "overview-header", selector: '[data-testid="workspace-overview"] > div:first-child' }, { name: "overview-title", selector: '[data-testid="workspace-overview"] > div:first-child > div:first-child > span:first-child' }, { name: "needs-you-button", selector: '[data-testid="workspace-needs-you"]' }, { name: "organize-button", selector: '[data-testid="workspace-organize"]' }, { name: "organize-icon", selector: '[data-testid="workspace-organize"] > svg' }, { name: "add-project-button", selector: '[data-testid="workspace-add-project"]' }, { name: "add-project-icon", selector: '[data-testid="workspace-add-project"] > svg' }, { name: "add-project-label", selector: '[data-testid="workspace-add-project"]', textRange: !0 }, { name: "project-list", selector: '[data-testid="project-list"]' }, { name: "project", selector: ".workspace-project", key: { self: !0, attr: "data-testid", strip: "workspace-project-" } }, { name: "project-header", selector: ".workspace-project > div:first-child", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-toggle", selector: '[data-testid^="project-toggle-"]', key: { self: !0, attr: "data-testid", strip: "project-toggle-" } }, { name: "project-chevron", selector: '[data-testid^="project-toggle-"] > svg:not([data-testid])', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-folder-icon", selector: '[data-testid="project-folder-icon"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-name", selector: '[data-testid^="project-toggle-"] strong', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-branch", selector: '[data-testid^="project-toggle-"] > span.whitespace-nowrap', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-dirty-mark", selector: '[data-testid^="project-toggle-"] > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-rollup", selector: '[data-testid^="project-rollup-"]', key: { self: !0, attr: "data-testid", strip: "project-rollup-" } }, { name: "project-rollup-badge", selector: '[data-testid^="project-rollup-"] > span', key: { closest: '[data-testid^="project-rollup-"]', attr: "data-testid", strip: "project-rollup-" } }, { name: "project-menu-button", selector: '[data-testid^="workspace-project-menu-"]', key: { self: !0, attr: "data-testid", strip: "workspace-project-menu-" } }, { name: "project-add-button", selector: ".workspace-project > div:first-child .worktree-menu__btn", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-workspaces", selector: ".workspace-project__workspaces", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "workspace", selector: '[data-testid="workspace-tree-root"] [data-testid^="workspace-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-button", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-icon", selector: '[data-testid="workspace-tree-root"] [data-testid="workspace-checkout-icon"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-name", selector: '[data-testid="workspace-tree-root"] strong[title="Double-click to rename"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-branch", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.items-baseline > span', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-dirty-mark", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-pinned-label", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.shrink-0:not([title])', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "hidden-worktrees-button", selector: '[data-testid^="workspace-hidden-"]', key: { self: !0, attr: "data-testid", strip: "workspace-hidden-" } }, { name: "session-row", selector: 'div[class~="group/row"]', key: { find: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-button", selector: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', key: { self: !0, attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark", selector: ".agent-mark", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark-icon", selector: ".agent-mark > span > *", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-title", selector: 'button[data-testid^="workspace-session-"] > span.whitespace-nowrap', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-title", selector: "button[data-session] span.truncate:not([data-testid])", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-detail", selector: '[data-testid="status-row-detail"]', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-state-badge", selector: '[data-testid^="session-state-"]', key: { self: !0, attr: "data-testid", strip: "session-state-" } }, { name: "session-menu-button", selector: '[data-testid^="session-menu-button-"]', key: { self: !0, attr: "data-testid", strip: "session-menu-button-" } }, { name: "session-fold-button", selector: '[data-testid^="session-fold-"]', key: { self: !0, attr: "data-testid", strip: "session-fold-" } }, { name: "session-elbow", selector: '[data-testid^="session-elbow-"]', key: { self: !0, attr: "data-testid", strip: "session-elbow-" } }, { name: "session-rollup", selector: '[data-testid^="session-rollup-"]', key: { self: !0, attr: "data-testid", strip: "session-rollup-" } }, { name: "chats", selector: '[data-testid="workspace-chats"]' }, { name: "chats-header", selector: '[data-testid="workspace-chats"] > div:first-child' }, { name: "chats-toggle", selector: '[data-testid="workspace-chats-collapse"]' }, { name: "chats-label", selector: '[data-testid="workspace-chats-collapse"]', textRange: !0 }, { name: "chats-chevron", selector: '[data-testid="workspace-chats-collapse"] > svg' }, { name: "chats-menu-button", selector: '[data-testid="workspace-chats-menu"]' }, { name: "chats-new-button", selector: '[data-testid="workspace-chats-new"]' }, { name: "chats-new-icon", selector: '[data-testid="workspace-chats-new"] > svg' }, { name: "status-view", selector: '[data-testid="workspace-status-view"]' }, { name: "status-section", selector: '[data-testid^="status-section-"]:not([data-testid^="status-section-title-"])', key: { self: !0, attr: "data-testid", strip: "status-section-" } }, { name: "status-heading", selector: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', key: { self: !0, attr: "data-testid" } }, { name: "status-heading-dot", selector: '[data-testid^="status-section-title-"] > span:first-child, [data-testid="status-no-sessions-title"] > span:first-child', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-label", selector: '[data-testid^="status-section-title-"] > span:nth-child(2), [data-testid="status-no-sessions-title"] > span:nth-child(2)', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-count", selector: '[data-testid^="status-section-title-"] > span[aria-label], [data-testid="status-no-sessions-title"] > span[aria-label]', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-note", selector: '[data-testid^="status-section-title-"] > span.truncate, [data-testid="status-no-sessions-title"] > span.truncate', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-project", selector: 'div[data-testid^="status-project-"]', key: { self: !0, attr: "data-testid", strip: "status-project-" } }, { name: "status-project-header", selector: 'div[data-testid^="status-project-"] > div:first-child', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-icon", selector: 'div[data-testid^="status-project-"] > div:first-child > svg', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-title", selector: '[data-testid="status-project-title"]', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-empty-project", selector: '[data-testid^="status-empty-project-"]', key: { self: !0, attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-icon", selector: '[data-testid^="status-empty-project-"] > button:first-child > svg', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-title", selector: '[data-testid^="status-empty-project-"] > button > span.whitespace-nowrap', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "settings-bar", selector: "aside.sidebar > div:last-child" }, { name: "settings-gear", selector: '[data-testid="settings-gear"]' }, { name: "settings-gear-icon", selector: '[data-testid="settings-gear"] > svg' }], tabs: [{ name: "tab-strip", selector: '[data-testid="tab-bar"]' }, { name: "tab-slot", selector: "[data-tab-entry]", key: { self: !0, attr: "data-tab-entry" } }, { name: "tab-separator", selector: '[data-testid="tab-separator"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab", selector: "button.tab-bar__tab", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon", selector: 'button.tab-bar__tab > span[aria-hidden="true"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon-glyph", selector: 'button.tab-bar__tab > span[aria-hidden="true"] > *', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-label", selector: "button.tab-bar__tab span.truncate", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-dirty", selector: 'button.tab-bar__tab span[aria-label="unsaved changes"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-stack-count", selector: '[data-testid^="tab-stack-count-"]', key: { self: !0, attr: "data-testid", strip: "tab-stack-count-" } }, { name: "tab-close", selector: '[data-tab-entry] > button[aria-label^="Close"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-close-glyph", selector: '[data-tab-entry] > button[aria-label^="Close"] > svg', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-new", selector: '[data-testid="tab-new"]' }, { name: "tab-new-glyph", selector: '[data-testid="tab-new"] > svg' }], status: [{ name: "status-bar", selector: "footer.status-bar" }, { name: "status-location", selector: ".status-bar__location" }, { name: "status-dot", selector: ".status-bar__location > span:first-child" }, { name: "status-host", selector: '[data-testid="status-host"]' }, { name: "status-cwd", selector: ".status-item--cwd" }, { name: "status-branch", selector: ".status-bar__branch" }, { name: "status-branch-icon", selector: ".status-bar__branch > svg" }, { name: "status-branch-name", selector: ".status-bar__branch > span" }, { name: "status-details", selector: ".status-bar__details" }, { name: "zoom-indicator", selector: '[data-testid="zoom-indicator"]' }, { name: "status-detail", selector: ".status-bar__details > span" }, { name: "status-usage", selector: ".status-bar__usage" }, { name: "usage-summary", selector: '[data-testid="usage-summary"]' }, { name: "usage-unavailable", selector: '[data-testid="usage-summary"] > span:only-child' }, { name: "usage-account", selector: '[data-testid="usage-summary"] > span.flex' }, { name: "usage-account-name", selector: '[data-testid="usage-summary"] > span.flex > span:first-child' }, { name: "usage-window", selector: '[data-testid="usage-summary"] > span.flex > span:not(:first-child)' }, { name: "status-connection", selector: '[data-testid="status-connection"]' }, { name: "status-connection-glyph", selector: '[data-testid="status-connection"] > svg' }], navigator: [{ name: "navigator-scrim", selector: "body > div.fixed.inset-0" }, { name: "navigator-panel", selector: '[data-testid="navigator"]' }, { name: "navigator-input", selector: '[data-testid="navigator-input"]' }, { name: "navigator-chips", selector: '[data-testid="navigator"] > div:nth-child(2)' }, { name: "navigator-chip", selector: '[data-testid^="navigator-filter-"]', key: { self: !0, attr: "data-testid", strip: "navigator-filter-" } }, { name: "navigator-list", selector: '[data-testid="navigator"] > div:nth-child(3)' }, { name: "navigator-notice", selector: '[data-testid="navigator"] > div:nth-child(3) > p[role]' }, { name: "navigator-empty", selector: '[data-testid="navigator"] div.text-center' }, { name: "navigator-command", selector: '[data-testid^="navigator-command-"]', key: { self: !0, attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-title", selector: '[data-testid^="navigator-command-"] > span:first-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-detail", selector: '[data-testid^="navigator-command-"] > span:last-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-row", selector: '[data-testid^="navigator-row-"]', key: { self: !0, attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-dot", selector: '[data-testid^="navigator-row-"] > :first-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-title", selector: '[data-testid^="navigator-row-"] > span:nth-child(2)', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-detail", selector: '[data-testid^="navigator-row-"] > span:last-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-note", selector: '[data-testid="navigator"] > p:last-child' }], "pane-menu": [{ name: "pane-menu", selector: '[data-testid="pane-context-menu"]' }, { name: "pane-menu-item", selector: '[data-testid="pane-context-menu"] > button', key: { self: !0, attr: "data-testid", strip: "pane-menu-" } }, { name: "pane-menu-divider", selector: '[data-testid="pane-context-menu"] > div.h-px' }, { name: "pane-menu-rename-row", selector: '[data-testid="pane-context-menu"] > div.flex' }, { name: "pane-menu-rename-input", selector: '[data-testid="pane-menu-rename-input"]' }, { name: "pane-menu-rename-confirm", selector: '[data-testid="pane-menu-rename-confirm"]' }], confirm: [{ name: "confirm-scrim", selector: "body > div.fixed.inset-0" }, { name: "confirm-panel", selector: '[data-testid="confirm-dialog"]' }, { name: "confirm-message", selector: ".confirm-dialog__message" }, { name: "confirm-extra", selector: '[data-testid="confirm-dialog"] > :not(.confirm-dialog__message):not(div.flex)' }, { name: "confirm-buttons", selector: '[data-testid="confirm-dialog"] > div.flex' }, { name: "close-guard-stop-sub-sessions", selector: '[data-testid="close-guard-stop-sub-sessions"]' }, { name: "confirm-cancel", selector: '[data-testid="confirm-cancel"]' }, { name: "confirm-accept", selector: '[data-testid="confirm-accept"]' }], dialog: [{ name: "dialog-scrim", selector: "body > div.fixed.inset-0" }, { name: "dialog-panel", selector: '[data-testid="file-name-dialog"]' }, { name: "dialog-title", selector: '[data-testid="file-name-dialog"] > h2' }, { name: "dialog-input", selector: '[data-testid="file-name-input"]' }, { name: "dialog-hint", selector: '[data-testid="file-name-dialog"] > p:not([role])' }, { name: "dialog-error", selector: '[data-testid="file-name-dialog"] > p[role="alert"]' }, { name: "dialog-buttons", selector: '[data-testid="file-name-dialog"] > div.flex' }, { name: "dialog-cancel", selector: '[data-testid="file-name-dialog"] > div.flex > button:first-child' }, { name: "dialog-confirm", selector: '[data-testid="file-name-confirm"]' }], toast: [{ name: "toast-stack", selector: '[data-testid="toast"]' }, { name: "toast-card", selector: '[data-testid="toast"] .animate-toast-in' }, { name: "toast-open", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"])' }, { name: "toast-mark", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > :first-child' }, { name: "toast-heading", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:first-child' }, { name: "toast-detail", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:nth-child(2)' }, { name: "toast-dismiss", selector: '[data-testid^="toast-dismiss-"]' }, { name: "toast-dismiss-glyph", selector: '[data-testid^="toast-dismiss-"] > svg' }], "pane-header": [{ name: "pane-header", selector: '[data-testid^="pane-header-"]', key: { self: !0, attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid])', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon-glyph", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid]) > *', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-name", selector: '[data-testid^="pane-header-"] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state", selector: '[data-testid^="pane-header-"] > span.flex[title]', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-dot", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.rounded-full', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-word", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-controls", selector: '[data-testid^="tile-controls-"]', key: { self: !0, attr: "data-testid", strip: "tile-controls-" } }, { name: "pane-expand", selector: '[data-testid^="tile-expand-"]', key: { self: !0, attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-expand-glyph", selector: '[data-testid^="tile-expand-"] > svg', key: { closest: '[data-testid^="tile-expand-"]', attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-close", selector: '[data-testid^="tile-close-"]', key: { self: !0, attr: "data-testid", strip: "tile-close-" } }, { name: "pane-close-glyph", selector: '[data-testid^="tile-close-"] > svg', key: { closest: '[data-testid^="tile-close-"]', attr: "data-testid", strip: "tile-close-" } }, { name: "pane-corner", selector: "div.pointer-events-auto.absolute" }], "new-session": [{ name: "launcher", selector: ".new-session-popover" }, { name: "launcher-filter", selector: '[data-testid="new-tab-filter"]' }, { name: "launcher-list", selector: "#new-tab-launcher-list" }, { name: "launcher-option", selector: '[role="option"]', key: { self: !0, attr: "data-testid" } }, { name: "launcher-option-icon", selector: '[role="option"] > :first-child:not(span.flex-1):not(kbd)', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-label", selector: '[role="option"] > span.flex-1', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-key", selector: '[role="option"] > kbd', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-note", selector: ".new-session-popover p[role]" }, { name: "agent-select", selector: '[data-testid="new-session-popover-agent"]' }, { name: "agent-manage", selector: ".new-session-popover > div:first-child > button:not([data-testid])" }, { name: "project-option", selector: '[data-testid^="project-option-"]', key: { self: !0, attr: "data-testid", strip: "project-option-" } }, { name: "project-option-name", selector: '[data-testid^="project-option-"]', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" }, textRange: !0 }, { name: "project-option-path", selector: '[data-testid^="project-option-"] > span', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" } }], "tab-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }, { name: "tab-menu-rename-form", selector: '[data-testid="tab-split-menu"] > form' }, { name: "tab-menu-rename-input", selector: '[data-testid="tab-menu-rename-input"]' }, { name: "tab-menu-rename-save", selector: '[data-testid="tab-split-menu"] > form > button' }], select: [{ name: "select-field", selector: '[data-testid="select-demo"]' }, { name: "select-field-label", selector: '[data-testid="select-demo"] > span.truncate' }, { name: "select-chevron", selector: '[data-testid="select-demo"] > svg' }, { name: "select-list", selector: '[role="listbox"]' }, { name: "select-option", selector: '[role="listbox"] > [role="option"]', key: { self: !0, attr: "data-value" } }, { name: "select-option-label", selector: '[role="listbox"] > [role="option"] > span.truncate', key: { closest: '[role="option"]', attr: "data-value" } }, { name: "select-option-check", selector: '[role="listbox"] > [role="option"] > span[aria-hidden]', key: { closest: '[role="option"]', attr: "data-value" } }], "keybind-help": [{ name: "keybind-help-scrim", selector: "body > div.fixed.inset-0" }, { name: "keybind-help-panel", selector: '[data-testid="keybind-help"]' }, { name: "keybind-help-header", selector: '[data-testid="keybind-help"] > div:first-child' }, { name: "keybind-help-title", selector: '[data-testid="keybind-help"] h2' }, { name: "keybind-help-close", selector: '[aria-label="Close keybind help"]' }, { name: "keybind-help-close-glyph", selector: '[aria-label="Close keybind help"] > svg' }, { name: "keybind-help-search", selector: '[data-testid="keybind-help-search"]' }, { name: "keybind-help-list", selector: '[data-testid="keybind-help"] > div:last-child' }, { name: "keybind-help-empty", selector: '[data-testid="keybind-help"] div.text-center' }, { name: "keybind-help-group", selector: '[data-testid="keybind-help"] section' }, { name: "keybind-help-group-title", selector: '[data-testid="keybind-help"] section > h3' }, { name: "keybind-help-row", selector: '[data-testid="keybind-help"] li' }, { name: "keybind-help-keys", selector: '[data-testid="keybind-help"] li > kbd' }, { name: "keybind-help-description", selector: '[data-testid="keybind-help"] li > span' }], launcher: [{ name: "launcher-scrim", selector: "body > div.fixed.inset-0" }, { name: "launcher-panel", selector: '[data-testid="new-session-dialog"]' }, { name: "launcher-title", selector: '[data-testid="new-session-dialog"] > p' }, { name: "launcher-filter", selector: '[data-testid="new-session-filter"]' }, { name: "launcher-list", selector: "#new-session-list" }, { name: "launcher-row", selector: '[data-testid^="new-session-row-"]', key: { self: !0, attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-icon", selector: '[data-testid^="new-session-row-"] > :first-child:not(span):not(kbd)', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-label", selector: '[data-testid^="new-session-row-"] > span.shrink-0', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-detail", selector: '[data-testid^="new-session-row-"] > span.ml-auto', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-key", selector: '[data-testid^="new-session-row-"] > kbd', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-note", selector: "#new-session-list > p" }], "session-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }], "tab-drag": [{ name: "tab-drag-layer", selector: '[data-testid="tab-drag-layer"]' }, { name: "tab-drag-pane", selector: '[data-testid="tab-drag-layer"] > div.bg-surface-1\\/30' }, { name: "tab-drop-zone", selector: '[data-testid="tab-drop-zone"]', key: { self: !0, attr: "data-zone" } }, { name: "tab-drop-label", selector: '[data-testid="tab-drop-zone"] > span' }, { name: "tab-drag-ghost", selector: '[data-testid="tab-drag-ghost"]' }], start: [{ name: "start-panel", selector: '[data-testid="no-session-panel"], [data-testid="cli-start-panel"]' }, { name: "start-column", selector: '[data-testid$="-panel"] > div' }, { name: "start-logo", selector: '[data-testid="no-session-panel"] img' }, { name: "start-name", selector: '[data-testid$="-panel"] h1, [data-testid="no-session-panel"] h1, [data-testid="no-session-panel"] h2' }, { name: "start-hint", selector: '[data-testid$="-panel"] p' }, { name: "start-target", selector: '[data-testid="workspace-start-target"], [data-testid="cli-start-target"]' }, { name: "start-action", selector: '[data-testid="home-add-project"], [data-testid="no-session-create"], [data-testid^="workspace-start-"]:not([data-testid="workspace-start-target"]), [data-testid^="cli-start-agent-"]', key: { self: !0, attr: "data-testid" } }, { name: "start-status", selector: '[role="status"], [role="alert"]' }, { name: "start-status-action", selector: '[role="status"] > button, [role="alert"] > button' }, { name: "start-link", selector: '[data-testid$="-panel"] button.text-subtext-0' }, { name: "start-shortcut-row", selector: '[data-testid="no-session-panel"] dl > div' }, { name: "start-shortcut-label", selector: '[data-testid="no-session-panel"] dl dt' }, { name: "start-shortcut-key", selector: '[data-testid="no-session-panel"] dl kbd' }], "folder-browser": [{ name: "folder-browser", selector: '[data-testid="dir-browser"]' }, { name: "folder-browser-mode-toggle", selector: '[data-testid="dir-browser-mode-toggle"]' }, { name: "folder-browser-up", selector: '[data-testid="dir-browser-up"]' }, { name: "folder-browser-crumbs", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1' }, { name: "folder-browser-crumb", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1 button' }, { name: "folder-browser-filter", selector: '[data-testid="dir-browser-filter"]' }, { name: "folder-browser-list", selector: '[data-testid="dir-browser"] div.overflow-y-auto' }, { name: "folder-browser-entry", selector: '[data-testid^="dir-browser-entry-"]', key: { self: !0, attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-entry-name", selector: '[data-testid^="dir-browser-entry-"] > span:first-child', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-git", selector: '[data-testid^="dir-browser-entry-"] > span:last-child:not(:first-child)', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-note", selector: '[data-testid="dir-browser"] div.overflow-y-auto > div' }, { name: "folder-browser-use", selector: '[data-testid="dir-browser-use"]' }, { name: "folder-browser-path-input", selector: '[data-testid="project-path-input"]' }], instructions: [{ name: "instructions-scrim", selector: "body > div.fixed.inset-0" }, { name: "instructions-panel", selector: '[data-testid="instructions-dialog"]' }, { name: "instructions-title", selector: '[data-testid="instructions-dialog"] > h2' }, { name: "instructions-intro", selector: '[data-testid="instructions-dialog"] > p' }, { name: "instructions-label", selector: '[data-testid="instructions-dialog"] > label > span:first-child' }, { name: "instructions-count", selector: '[data-testid="instructions-count"]' }, { name: "instructions-text", selector: '[data-testid="instructions-text"]' }, { name: "instructions-folders", selector: '[data-testid="instructions-folders"]' }, { name: "instructions-error", selector: '[data-testid="instructions-error"]' }, { name: "instructions-cancel", selector: '[data-testid="instructions-dialog"] > div.flex.justify-end > button:first-child' }, { name: "instructions-save", selector: '[data-testid="instructions-save"]' }], memory: [{ name: "memory-scrim", selector: "body > div.fixed.inset-0", key: { self: !0, attr: "data-testid" } }, { name: "memory-panel", selector: '[data-testid="memory-dialog"]' }, { name: "memory-title", selector: '[data-testid="memory-dialog"] > h2' }, { name: "memory-intro", selector: '[data-testid="memory-dialog"] > p' }, { name: "memory-caps", selector: '[data-testid="memory-caps"]' }, { name: "memory-new", selector: '[data-testid="memory-new"]' }, { name: "memory-enabled", selector: '[data-testid="memory-enabled"]' }, { name: "memory-enabled-label", selector: '[data-testid="memory-dialog"] > label.flex > span' }, { name: "memory-note", selector: '[data-testid="memory-dialog"] > span.text-subtext-0' }, { name: "memory-row", selector: '[data-testid^="memory-row-"]', key: { self: !0, attr: "data-testid", strip: "memory-row-" } }, { name: "memory-open", selector: '[data-testid^="memory-open-"]', key: { self: !0, attr: "data-testid", strip: "memory-open-" } }, { name: "memory-file-title", selector: '[data-testid^="memory-row-"] button > span:first-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-summary", selector: '[data-testid^="memory-row-"] button > span.truncate', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-meta", selector: '[data-testid^="memory-row-"] button > span:last-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-delete", selector: '[data-testid^="memory-delete-"]', key: { self: !0, attr: "data-testid", strip: "memory-delete-" } }, { name: "memory-error", selector: '[data-testid="memory-error"]' }, { name: "memory-close", selector: '[data-testid="memory-dialog"] > div.flex.justify-end > button' }, { name: "memory-file-name", selector: '[data-testid="memory-file-name"]' }, { name: "memory-name", selector: '[data-testid="memory-name"]' }, { name: "memory-count", selector: '[data-testid="memory-count"]' }, { name: "memory-text", selector: '[data-testid="memory-text"]' }, { name: "memory-conflict", selector: '[data-testid="memory-conflict"]' }, { name: "memory-reload", selector: '[data-testid="memory-reload"]' }, { name: "memory-back", selector: '[data-testid="memory-back"]' }, { name: "memory-save", selector: '[data-testid="memory-save"]' }, { name: "memory-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "memory-confirm-message", selector: ".confirm-dialog__message" }], storage: [{ name: "storage-scrim", selector: "body > div.fixed.inset-0", key: { self: !0, attr: "data-testid" } }, { name: "storage-panel", selector: '[data-testid="storage-dialog"]' }, { name: "storage-title", selector: '[data-testid="storage-dialog"] > h2' }, { name: "storage-intro", selector: '[data-testid="storage-dialog"] > p' }, { name: "storage-summary", selector: '[data-testid="storage-summary"] > span' }, { name: "storage-scan", selector: '[data-testid="storage-scan"]' }, { name: "storage-cancel", selector: '[data-testid="storage-cancel"]' }, { name: "storage-list", selector: '[data-testid="storage-list"]' }, { name: "storage-group", selector: '[data-testid^="storage-group-toggle-"]', key: { self: !0, attr: "data-testid", strip: "storage-group-toggle-" } }, { name: "storage-group-tick", selector: '[data-testid^="storage-group-tick-"]', key: { self: !0, attr: "data-testid", strip: "storage-group-tick-" } }, { name: "storage-row", selector: '[data-testid^="storage-row-"]', key: { self: !0, attr: "data-testid", strip: "storage-row-" } }, { name: "storage-tick", selector: '[data-testid^="storage-tick-"]', key: { self: !0, attr: "data-testid", strip: "storage-tick-" } }, { name: "storage-row-label", selector: '[data-testid^="storage-row-"] > span > span:first-child > span:first-child', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-row-size", selector: '[data-testid^="storage-row-"] > span > span:first-child > span:last-child', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-row-path", selector: '[data-testid^="storage-row-"] > span > span:nth-child(2) > span:first-child', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-lock", selector: '[data-testid^="storage-lock-"]', key: { self: !0, attr: "data-testid", strip: "storage-lock-" } }, { name: "storage-warning", selector: '[data-testid^="storage-warning-"]', key: { self: !0, attr: "data-testid", strip: "storage-warning-" } }, { name: "storage-row-error", selector: '[data-testid^="storage-row-"] [role="alert"]', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-freed", selector: '[data-testid="storage-freed"]' }, { name: "storage-not-scanned", selector: '[data-testid="storage-not-scanned"]' }, { name: "storage-permissions", selector: '[data-testid="storage-permissions"]' }, { name: "storage-close", selector: '[data-testid="storage-dialog"] > div.flex.justify-end > button:first-child' }, { name: "storage-delete", selector: '[data-testid="storage-delete"]' }, { name: "storage-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "storage-confirm-message", selector: ".confirm-dialog__message" }, { name: "storage-confirm-paths", selector: '[data-testid="storage-confirm-paths"]' }, { name: "storage-confirm-warning", selector: '[data-testid^="storage-confirm-warning-"]', key: { self: !0, attr: "data-testid", strip: "storage-confirm-warning-" } }], worktree: [{ name: "worktree-plus", selector: '[data-testid^="worktree-menu-"]' }, { name: "worktree-popover", selector: '[role="dialog"][aria-label="Git worktrees"]' }, { name: "worktree-heading", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:first-child' }, { name: "worktree-project", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:last-child' }, { name: "worktree-list", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto' }, { name: "worktree-note", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto > div:not(.worktree-menu__entry)' }, { name: "worktree-entry", selector: '[data-testid^="worktree-entry-"]', key: { self: !0, attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-branch", selector: ".worktree-menu__entry-branch", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-badge", selector: '[data-testid^="worktree-entry-"] .worktree-menu__entry-branch > span', key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-path", selector: ".worktree-menu__entry-path", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-open", selector: '[data-testid^="worktree-open-"]', key: { self: !0, attr: "data-testid", strip: "worktree-open-" } }, { name: "worktree-remove", selector: '[data-testid^="worktree-remove-"]', key: { self: !0, attr: "data-testid", strip: "worktree-remove-" } }, { name: "worktree-error", selector: '[data-testid="worktree-error"]' }, { name: "worktree-new", selector: '[data-testid="worktree-new"]' }, { name: "worktree-name-input", selector: '[data-testid="worktree-name-input"]' }, { name: "worktree-start-input", selector: '[data-testid="worktree-start-input"]' }, { name: "worktree-branch-input", selector: '[data-testid="worktree-branch-input"]' }, { name: "worktree-parent-select", selector: '[data-testid="worktree-parent-select"]' }, { name: "worktree-new-branch", selector: '[data-testid="worktree-new-branch"]' }, { name: "worktree-path-input", selector: '[data-testid="worktree-path-input"]' }, { name: "worktree-agent-select", selector: '[data-testid="worktree-agent-select"]' }, { name: "worktree-create-cancel", selector: '[data-testid="worktree-create-cancel"]' }, { name: "worktree-create-submit", selector: '[data-testid="worktree-create-submit"]' }, { name: "worktree-setup-edit", selector: '[data-testid="worktree-setup-edit"]' }, { name: "worktree-run-setup", selector: '[data-testid="worktree-run-setup"]' }, { name: "worktree-setup-command", selector: '[data-testid="worktree-setup-command"]' }, { name: "worktree-setup-folder", selector: '[data-testid="worktree-setup-folder"]' }, { name: "worktree-setup-input", selector: '[data-testid="worktree-setup-input"]' }, { name: "worktree-setup-agents", selector: '[data-testid="worktree-setup-agents"]' }, { name: "worktree-setup-cancel", selector: '[data-testid="worktree-setup-cancel"]' }, { name: "worktree-setup-save", selector: '[data-testid="worktree-setup-save"]' }, { name: "worktree-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "worktree-confirm-message", selector: ".confirm-dialog__message" }, { name: "worktree-confirm-accept", selector: '[data-testid="confirm-accept"]' }, { name: "worktree-confirm-cancel", selector: '[data-testid="confirm-cancel"]' }], "terminal-search": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "term-search", selector: '[data-testid="term-search"]' }, { name: "term-search-input", selector: '[data-testid="term-search-input"]' }, { name: "term-search-button", selector: '[data-testid="term-search"] > button', key: { self: !0, attr: "title" } }], "agent-control": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "agent-control-chip", selector: '[data-testid="agent-control-chip"]' }, { name: "agent-control-label", selector: '[data-testid="agent-control-chip"] > span' }, { name: "agent-control-button", selector: '[data-testid="agent-control-chip"] > button' }, { name: "agent-control-error", selector: ".terminal__cli-error" }, { name: "agent-control-ended", selector: ".terminal__exited", key: { self: !0, attr: "data-testid" } }, { name: "agent-control-ended-text", selector: ".terminal__exited-text" }, { name: "agent-control-ended-button", selector: ".terminal__exited-actions > button", key: { self: !0, attr: "data-testid" } }], "phone-size": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "phone-size-notice", selector: '[data-testid="phone-size-notice"]' }, { name: "phone-size-chip", selector: '[data-testid="phone-size-chip"]' }, { name: "phone-size-heading", selector: '[data-testid="phone-size-notice"] span.font-semibold' }, { name: "phone-size-text", selector: '[data-testid="phone-size-notice"] span:not(.font-semibold)' }, { name: "phone-size-fold", selector: '[aria-label="Keep phone size and hide this"]' }, { name: "phone-size-button", selector: '[data-testid="phone-size-notice"] div.flex.flex-wrap > button, [data-testid="phone-size-chip"] > button' }], window: [{ name: "sidebar-card", selector: '[data-testid="sidebar-card"]' }, { name: "main-card", selector: '[data-testid="main-card"]' }, { name: "tools-card", selector: '[data-testid="tools-card"]' }, { name: "sidebar-toggle", selector: '[data-testid="sidebar-collapse-toggle"]' }, { name: "drawer-toggle", selector: '[data-testid="workspace-tools-toggle"]' }, { name: "resize-sidebar", selector: '[data-testid="resize-sidebar"]' }, { name: "resize-tools", selector: '[data-testid="resize-tools"]' }, { name: "tools-tab", selector: 'nav[aria-label="Files, Git and Browser"] > button' }, { name: "status-bar", selector: "footer.status-bar" }], settings: [{ name: "settings-modal", selector: '[data-testid="settings-modal"]' }, { name: "settings-nav-card", selector: '[data-testid="settings-modal"] > nav' }, { name: "settings-close", selector: '[data-testid="settings-close"]' }, { name: "settings-nav", selector: 'nav [data-testid^="settings-nav-"]', key: { self: !0, attr: "data-testid", strip: "settings-nav-" } }, { name: "settings-main-card", selector: '[data-testid="settings-modal"] > main' }, { name: "settings-search", selector: '[data-testid="settings-search"]' }, { name: "settings-title", selector: '[data-testid="settings-modal"] > main h1' }, { name: "settings-body", selector: '[data-testid="settings-modal"] .settings-modal__body' }, { name: "settings-group-title", selector: '[data-testid="settings-modal"] > main h3' }, { name: "settings-group-card", selector: '[data-testid="settings-modal"] > main section > div.rounded-ui' }, { name: "settings-row", selector: '[data-testid="settings-modal"] [data-setting-row]' }, { name: "settings-row-title", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:first-child' }, { name: "settings-row-description", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:nth-child(2)' }, { name: "settings-result-title", selector: '[data-testid^="settings-result-"] > h2' }], files: [{ name: "files-explorer", selector: '[data-testid="workspace-files-view"]' }, { name: "files-tree", selector: '[data-testid="workspace-file-tree-scroll"]' }, { name: "files-refresh", selector: '[aria-label="Refresh file tree"]' }, { name: "files-entry", selector: '[data-testid^="workspace-file-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-icon", selector: '[data-testid^="workspace-file-entry-"] > svg[data-file-icon]', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-name", selector: '[data-testid^="workspace-file-entry-"] > span.flex-1', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-pane", selector: '[data-testid="workspace-file-pane"]' }, { name: "files-file-title", selector: ".workspace-files__file-title > span:first-child" }, { name: "files-dirty", selector: '.workspace-files__file-title > span[title="Unsaved changes"]' }, { name: "files-ask-agent", selector: '[data-testid="workspace-file-ask-agent"]' }, { name: "files-ask-agent-label", selector: '[data-testid="workspace-file-ask-agent"]', textRange: !0 }, { name: "files-save", selector: ".workspace-files__save" }, { name: "files-markdown-view", selector: '[aria-label="Markdown view"]' }, { name: "files-markdown-preview-button", selector: '[aria-label="Markdown view"] > button:last-child' }, { name: "files-markdown-preview", selector: '[data-testid="workspace-markdown-preview"]' }, { name: "files-conflict", selector: '[data-testid="workspace-file-conflict"]' }, { name: "files-conflict-title", selector: '[data-testid="workspace-file-conflict"] > strong' }, { name: "files-conflict-action", selector: '[data-testid="workspace-file-conflict"] button' }, { name: "files-editor", selector: '[data-testid="workspace-file-editor-area"]' }, { name: "editor-text", selector: '[data-testid="workspace-file-editor-area"] .cm-scroller' }, { name: "files-asset", selector: '[data-testid="workspace-file-asset"]' }, { name: "files-asset-header", selector: '[data-testid="workspace-file-asset"] > header' }, { name: "files-asset-title", selector: '[data-testid="workspace-file-asset"] > header > strong' }, { name: "files-image-viewer", selector: '[data-testid="workspace-image-viewer"]' }, { name: "files-image-toolbar", selector: '[data-testid="workspace-image-viewer"] > [role="toolbar"]' }, { name: "files-image-status", selector: '[data-testid="workspace-image-info"]' }], review: [{ name: "review-root", selector: '[data-testid="workspace-git-review"]' }, { name: "git-refresh", selector: '[data-testid="git-refresh"]' }, { name: "git-header", selector: '[data-testid="git-header"]' }, { name: "git-status-pill", selector: '[data-testid="git-status-pill"]' }, { name: "git-open-tab", selector: '[data-testid="git-open-tab"]' }, { name: "git-toolbar", selector: '[data-testid="git-toolbar"]' }, { name: "git-diff-target", selector: '[data-testid="git-diff-target"]' }, { name: "git-turn-session", selector: '[data-testid="git-turn-session"]' }, { name: "git-status", selector: '[data-testid="git-status"]' }, { name: "git-change", selector: '[data-testid^="git-change-"]', key: { self: !0, attr: "data-testid", strip: "git-change-" } }, { name: "git-dir", selector: '[data-testid^="git-dir-"]', key: { self: !0, attr: "data-testid", strip: "git-dir-" } }, { name: "git-rail-toggle", selector: '[data-testid="git-rail-toggle"]' }, { name: "git-changes", selector: '[role="tree"][aria-label="Changed paths"]' }, { name: "git-diff", selector: '[data-testid="git-diff"]' }, { name: "git-diff-empty", selector: '[data-testid="git-diff-empty"]' }, { name: "git-file-header", selector: '[data-testid="git-diff"] article > header' }, { name: "git-hunk-header", selector: '[data-testid="git-diff"] section > div:first-child' }, { name: "git-diff-line", selector: '[data-testid="git-diff-line"]' }, { name: "git-line-comments", selector: '[data-testid="git-line-comments"]' }, { name: "git-comment-composer", selector: '[data-testid="git-comment-composer"]' }], chat: [{ name: "chat-root", selector: '[data-testid="native-cli-chat"]' }, { name: "chat-list", selector: ".chat__list" }, { name: "chat-empty", selector: ".chat__list > div > p" }, { name: "chat-user", selector: ".message--user" }, { name: "chat-assistant", selector: ".message--assistant" }, { name: "chat-markdown", selector: '[data-testid="chat-markdown"]' }, { name: "chat-ui", selector: '[data-testid="native-cli-perch-ui"]' }, { name: "chat-ui-callout", selector: '[data-ui="callout"]' }, { name: "chat-ui-stat", selector: '[data-ui="stats"] > div:not([data-ui-rest])' }, { name: "chat-ui-table", selector: '[data-ui="table"]' }, { name: "chat-ui-cell", selector: '[data-ui="table"] [role="cell"]' }, { name: "chat-ui-step", selector: '[data-ui="steps"] > li[data-state]' }, { name: "chat-ui-bar", selector: '[data-ui="bars"] > div:not([data-ui-rest])' }, { name: "chat-ui-bar-fill", selector: '[data-ui="bars"] > div:not([data-ui-rest]) > span:nth-child(2) > span' }, { name: "chat-run", selector: '[data-testid="native-cli-run"]' }, { name: "chat-run-summary", selector: '[data-testid="native-cli-run"] > summary' }, { name: "chat-run-label", selector: '[data-testid="native-cli-run"] > summary', textRange: !0 }, { name: "chat-run-step", selector: '[data-testid="native-cli-run"] [data-native-step]' }, { name: "chat-diff-card", selector: '[data-testid="native-cli-diff-card"]' }, { name: "chat-diff-toggle", selector: '[data-testid="native-cli-diff-card"] button[aria-expanded]' }, { name: "chat-diff-rows", selector: '[data-testid="native-cli-diff-rows"]' }, { name: "chat-diff-row", selector: '[data-testid="native-cli-diff-rows"] > div' }, { name: "chat-turn-rollup", selector: '[data-testid="native-cli-turn-rollup"]' }, { name: "chat-changed-files", selector: '[data-testid="native-cli-changed-files"]' }, { name: "chat-changed-file", selector: '[data-testid="native-cli-changed-files"] summary' }, { name: "chat-now", selector: '[data-testid="native-cli-now"]' }, { name: "chat-working", selector: '[data-testid="native-cli-working"]' }, { name: "chat-request", selector: '[data-testid="native-cli-request"]' }, { name: "chat-request-detail", selector: '[data-testid="native-cli-request-detail"]' }, { name: "chat-request-option", selector: '[data-testid^="native-cli-request-option-"]', key: { self: !0, attr: "data-testid", strip: "native-cli-request-option-" } }, { name: "chat-outbox", selector: "[data-native-outbox]" }, { name: "chat-sender-card", selector: '[data-testid="native-cli-sender-card"]' }, { name: "chat-sender-title", selector: '[data-testid="native-cli-sender-title"]' }, { name: "chat-sender-preview", selector: '[data-testid="native-cli-sender-preview"]' }, { name: "chat-sender-body", selector: '[data-testid="native-cli-sender-body"]' }, { name: "chat-rail", selector: '[data-testid="native-cli-rail"]' }, { name: "chat-rail-tick", selector: '[data-testid="native-cli-rail"] > button' }, { name: "chat-find", selector: '[data-testid="native-cli-find"]' }, { name: "chat-find-field", selector: '[aria-label="Find in chat"]' }, { name: "chat-find-count", selector: '[data-testid="native-cli-find-count"]' }, { name: "chat-chips", selector: '[data-testid="native-cli-chips"]' }, { name: "chat-tasks", selector: '[data-testid="native-cli-tasks"]' }, { name: "chat-tasks-chip", selector: '[data-testid="native-cli-tasks-chip"]' }, { name: "chat-decisions-chip", selector: '[data-testid="native-cli-decisions-chip"]' }, { name: "chat-control-bar", selector: '[data-testid="native-cli-control-bar"]' }, { name: "chat-composer-box", selector: ".chat__input" }, { name: "chat-composer", selector: '[data-testid="native-cli-composer"]' }, { name: "chat-add", selector: '[data-testid="native-cli-add"]' }, { name: "chat-add-menu", selector: '[role="menu"][aria-label="Add to message"]' }, { name: "chat-add-item", selector: '[role="menu"][aria-label="Add to message"] > button', key: { self: !0, attr: "data-testid", strip: "native-cli-add-" } }, { name: "chat-folder", selector: '[data-testid="native-cli-folder"]' }, { name: "chat-mode", selector: '[data-testid="native-cli-permission-mode"]' }, { name: "chat-model", selector: ".native-cli-chat__model" }, { name: "chat-context", selector: '[data-testid="native-cli-context"]' }, { name: "chat-send", selector: '.chat__input button[type="submit"]' }, { name: "chat-menu", selector: '[data-testid="native-cli-menu"]' }, { name: "chat-menu-option", selector: '[data-testid="native-cli-menu"] > [role="option"]' }] };
export {
  vk as NAMED_ELEMENTS,
  Wb as React,
  Ov as SCHEMA,
  gk as SCROLL_AREAS,
  hk as STYLE_KEYS,
  bk as describeToGpui,
  dk as jsxRuntime,
  fk as mount,
  mk as reactDom,
  pk as sdk
};
