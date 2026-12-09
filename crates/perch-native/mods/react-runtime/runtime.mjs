function $c(e, a) {
  for (var r = 0; r < a.length; r++) {
    const s = a[r];
    if (typeof s != "string" && !Array.isArray(s)) {
      for (const i in s)
        if (i !== "default" && !(i in e)) {
          const c = Object.getOwnPropertyDescriptor(s, i);
          c && Object.defineProperty(e, i, c.get ? c : {
            enumerable: !0,
            get: () => s[i]
          });
        }
    }
  }
  return Object.freeze(Object.defineProperty(e, Symbol.toStringTag, { value: "Module" }));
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
const Tb = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active", "disabled", "enabled", "checked"]), Cb = /* @__PURE__ */ new Set(["not", "is", "where", "has", "nth-child"]), Mb = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "root", ...Tb]);
function vc(e) {
  return e.replace(/\\(?:([0-9a-fA-F]{1,6})\s?|([\s\S]))/g, (a, r, s) => r ? String.fromCodePoint(parseInt(r, 16)) : s);
}
function rr(e, a) {
  let r = a;
  for (; r < e.length; ) {
    const s = e[r];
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
  if (r === a) throw new ge(`expected a name at ${a} in ${JSON.stringify(e)}`);
  return [vc(e.slice(a, r)), r];
}
function jb(e, a) {
  let r = 1;
  for (let s = a; s < e.length; s++) {
    const i = e[s];
    if (i === "\\") {
      s++;
      continue;
    }
    if (i === '"' || i === "'") {
      if (s = e.indexOf(i, s + 1), s < 0) break;
      continue;
    }
    if (i === "(") r++;
    else if (i === ")" && --r === 0) return s;
  }
  throw new ge(`unbalanced parenthesis in ${JSON.stringify(e)}`);
}
function Fc(e) {
  const a = [];
  let r = 0, s = 0;
  for (let i = 0; i < e.length; i++) {
    const c = e[i];
    if (c === "\\") {
      i++;
      continue;
    }
    if (c === '"' || c === "'") {
      if (i = e.indexOf(c, i + 1), i < 0) break;
      continue;
    }
    c === "(" || c === "[" ? r++ : c === ")" || c === "]" ? r-- : c === "," && r === 0 && (a.push(e.slice(s, i).trim()), s = i + 1);
  }
  return a.push(e.slice(s).trim()), a.filter(Boolean);
}
function Ab(e, a) {
  const r = { tag: null, id: null, classes: [], attrs: [], pseudos: [], pseudoElement: null };
  let s = !1;
  for (; a < e.length; ) {
    const i = e[a];
    if (i === "*") {
      r.tag = "*", a++, s = !0;
      continue;
    }
    if (i === ".") {
      const [c, d] = rr(e, a + 1);
      r.classes.push(c), a = d, s = !0;
      continue;
    }
    if (i === "#") {
      const [c, d] = rr(e, a + 1);
      r.id = c, a = d, s = !0;
      continue;
    }
    if (i === "[") {
      const c = e.indexOf("]", a);
      if (c < 0) throw new ge(`unclosed [ in ${JSON.stringify(e)}`);
      const d = e.slice(a + 1, c).trim(), u = /^([^\s~^$*|=]+)\s*(?:([~^$*|]?=)\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^\s"'\]]+)))?\s*(i)?$/.exec(d);
      if (!u) throw new ge(`cannot read the attribute selector [${d}]`);
      const m = u[3] ?? u[4] ?? u[5];
      r.attrs.push({ name: vc(u[1]).toLowerCase(), op: u[2] ?? null, value: m === void 0 ? null : vc(m) }), a = c + 1, s = !0;
      continue;
    }
    if (i === ":") {
      if (e[a + 1] === ":") {
        const [m, b] = rr(e, a + 2), v = m.toLowerCase();
        if (v !== "before" && v !== "after") throw new ge(`::${v} is not supported`);
        if (r.pseudoElement = v, a = b, s = !0, a < e.length && !/[\s>]/.test(e[a])) throw new ge(`nothing may follow ::${v} in ${JSON.stringify(e)}`);
        break;
      }
      const [c, d] = rr(e, a + 1);
      a = d;
      const u = c.toLowerCase();
      if ((u === "before" || u === "after") && e[a] !== "(") {
        if (r.pseudoElement = u, s = !0, a < e.length && !/[\s>]/.test(e[a])) throw new ge(`nothing may follow :${u} in ${JSON.stringify(e)}`);
        break;
      }
      if (e[a] === "(") {
        if (!Cb.has(u)) throw new ge(`:${u}() is not supported`);
        const m = jb(e, a + 1), b = e.slice(a + 1, m).trim();
        if (a = m + 1, u === "nth-child") {
          if (!/^\d+$/.test(b)) throw new ge(`:nth-child(${b}) is not supported (only a number)`);
          r.pseudos.push({ name: u, n: Number(b) });
        } else {
          const v = Fc(b).map(Wc);
          if (u === "has" && v.some((h) => h.length !== 1)) throw new ge(`:has(${b}) is not supported (only a compound selector)`);
          r.pseudos.push({ name: u, list: v });
        }
      } else {
        if (!Mb.has(u)) throw new ge(`:${u} is not supported`);
        r.pseudos.push({ name: u });
      }
      s = !0;
      continue;
    }
    if (/[A-Za-z_\-\\]/.test(i) && !s) {
      const [c, d] = rr(e, a);
      r.tag = c.toLowerCase(), a = d, s = !0;
      continue;
    }
    break;
  }
  if (!s) throw new ge(`empty compound selector at ${a} in ${JSON.stringify(e)}`);
  return [r, a];
}
function Wc(e) {
  const a = [];
  let r = 0, s = null;
  for (e = e.trim(); r < e.length; ) {
    const [i, c] = Ab(e, r);
    if (a.at(-1)?.compound.pseudoElement) throw new ge(`::${a.at(-1).compound.pseudoElement} must end ${JSON.stringify(e)}`);
    a.push({ compound: i, combinator: s }), r = c;
    let d = !1;
    for (; e[r] === " " || e[r] === `
` || e[r] === "	"; )
      r++, d = !0;
    if (r >= e.length) break;
    const u = e[r];
    if (u === ">")
      for (s = ">", r++; e[r] === " "; ) r++;
    else {
      if (u === "+" || u === "~") throw new ge(`the ${u} combinator is not supported`);
      if (d) s = " ";
      else throw new ge(`unexpected ${JSON.stringify(u)} in ${JSON.stringify(e)}`);
    }
  }
  if (!a.length) throw new ge("empty selector");
  return a;
}
const Ff = /* @__PURE__ */ new Map();
function mi(e) {
  let a = Ff.get(e);
  return a || (a = Fc(e).map(Wc), Ff.set(e, a)), a;
}
function wp(e) {
  const a = [0, 0, 0], r = (s) => {
    a[0] += s[0], a[1] += s[1], a[2] += s[2];
  };
  for (const { compound: s } of e) {
    s.id && a[0]++, a[1] += s.classes.length + s.attrs.length, s.tag && s.tag !== "*" && a[2]++, s.pseudoElement && a[2]++;
    for (const i of s.pseudos)
      if (i.name !== "where")
        if (i.list) {
          const c = i.list.map(wp).sort((d, u) => u[0] - d[0] || u[1] - d[1] || u[2] - d[2])[0];
          r(c);
        } else a[1]++;
  }
  return a;
}
function Ob(e, { name: a, op: r, value: s }) {
  const i = e.getAttribute(a);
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
function Ms(e) {
  return e.parentElement ? e.parentElement.children : [e];
}
function _p(e, a) {
  for (const r of e.children) if (a(r) || _p(r, a)) return !0;
  return !1;
}
function kp(e, a, r, s) {
  if ((a.pseudoElement ?? null) !== (s ? r.pseudo ?? null : null) || a.tag && a.tag !== "*" && e.tagName !== a.tag || a.id && e.getAttribute("id") !== a.id) return !1;
  if (a.classes.length) {
    const i = e.classSet ?? new Set(e.classList ?? []);
    for (const c of a.classes) if (!i.has(c)) return !1;
  }
  for (const i of a.attrs) if (!Ob(e, i)) return !1;
  for (const i of a.pseudos)
    switch (i.name) {
      case "first-child":
        if (Ms(e)[0] !== e) return !1;
        break;
      case "only-child":
        if (Ms(e).length !== 1) return !1;
        break;
      case "last-child": {
        const c = Ms(e);
        if (c[c.length - 1] !== e) return !1;
        break;
      }
      case "nth-child":
        if (Ms(e).indexOf(e) !== i.n - 1) return !1;
        break;
      case "root":
        if (!e.isDocumentRoot) return !1;
        break;
      case "not":
        if (i.list.some((c) => vl(e, c, r, s))) return !1;
        break;
      case "has":
        if (e.watchesDescendants = !0, !i.list.some(([{ compound: c }]) => _p(e, (d) => kp(d, c, r, !1)))) return !1;
        break;
      case "is":
      case "where":
        if (!i.list.some((c) => vl(e, c, r, s))) return !1;
        break;
      default:
        if (!r.state || !r.state(e, i.name, s)) return !1;
    }
  return !0;
}
function vl(e, a, r, s = !0) {
  const i = (c, d, u) => {
    const { compound: m, combinator: b } = a[d];
    if (!kp(c, m, r, u)) return !1;
    if (d === 0) return !0;
    if (b === ">") return !!c.parentElement && i(c.parentElement, d - 1, !1);
    for (let v = c.parentElement; v; v = v.parentElement) if (i(v, d - 1, !1)) return !0;
    return !1;
  };
  return i(e, a.length - 1, s);
}
function Rb(e, a, r = {}) {
  return (typeof a == "string" ? mi(a) : a).some((i) => vl(e, i, r));
}
function yc(e, a, r = {}) {
  return vl(e, a, r);
}
function wr(e, a, r = {}) {
  const s = mi(a), i = [], c = (d) => {
    for (const u of d.children)
      s.some((m) => vl(u, m, r)) && i.push(u), c(u);
  };
  return c(e), i;
}
function Sp(e, a, r = {}) {
  const s = mi(a);
  for (let i = e; i; i = i.parentElement) if (s.some((c) => vl(i, c, r))) return i;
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
let Db = 1;
class xc {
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
class Ic {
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
let Bb = 0;
const Qs = () => ++Bb;
class pi {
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
class Pt extends Ic {
  constructor(a, r = {}, s = null) {
    super(), this.nodeType = 1, this.id = `n${Db++}`, this.tagName = a.toLowerCase(), this.props = r, this.childNodes = [], this.parentNode = null, this.ownerDocument = s, this.hidden = !1, this.state = { hover: !1, focus: !1, active: !1 }, this.bounds = null, this.version = 0, this.attrStamp = 0, this.stamp = 0;
  }
  /** Its props, attributes or state changed. */
  touch() {
    this.version++, this.attrStamp = Qs(), this.mark();
  }
  /** Its interaction `states` changed (`focus`, `hover`, ...): it is styled again, and what lies below it only when a
   * rule may read those states on it (`readsStateAbove`, given by the renderer). A focus moving into a long list
   * then restyles the few elements on its way, not every row that reads an ancestor's class. */
  touchState(a) {
    this.version++, (!_c || _c(this, a)) && (this.attrStamp = Qs()), this.mark();
  }
  /** Its subtree changed: it and its ancestors are described again (their styles are kept unless they changed). */
  mark() {
    this.ownerDocument && (this.ownerDocument.dirty = !0);
    const a = Qs();
    for (let r = this; r instanceof Pt; r = r.parentNode) r.stamp = a;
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
    return this.parentNode instanceof Pt ? this.parentNode : null;
  }
  get children() {
    return this.childNodes.filter((a) => a instanceof Pt);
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
    return Rb(this, a);
  }
  closest(a) {
    return Sp(this, a);
  }
  querySelectorAll(a) {
    return wr(this, a);
  }
  querySelector(a) {
    return wr(this, a)[0] ?? null;
  }
  /** Where the engine last laid this element out (`HostDocument.measure`); else, before its first layout, a box the
   * engine reported another way (the direct children of a scroll area, a pressed element); else a zero box. */
  getBoundingClientRect() {
    const a = this.ownerDocument?.measure?.(this) ?? this.ownerDocument?.itemBounds?.(this.id) ?? this.bounds;
    return a ? new xc(a.x, a.y, a.width, a.height) : new xc();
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
    const a = this, r = (d) => String(d).startsWith("--") ? String(d) : String(d).replace(/-([a-z])/g, (u, m) => m.toUpperCase()), s = (d) => {
      const u = a.props.style?.[d];
      return u == null || typeof u == "boolean" ? "" : typeof u == "number" && u !== 0 ? `${u}px` : String(u);
    }, i = (d) => a.inline && d in a.inline ? a.inline[d] : s(d), c = (d, u) => {
      const m = u == null ? "" : String(u);
      i(d) !== m && (a.inline ??= {}, m === s(d) ? delete a.inline[d] : a.inline[d] = m, a.touch(), a.ownerDocument?.restyled());
    };
    return this.styleView = new Proxy({}, {
      get: (d, u) => {
        if (typeof u == "string")
          return u === "setProperty" ? (m, b) => c(r(m), b) : u === "removeProperty" ? (m) => {
            const b = i(r(m));
            return c(r(m), ""), b;
          } : u === "getPropertyValue" ? (m) => i(r(m)) : i(u);
      },
      set: (d, u, m) => (typeof u == "string" && c(u, m), !0)
    }), this.styleView;
  }
  /** What the cascade reads as this element's inline style: its props' `style` under what was written to `style`. */
  get inlineStyle() {
    return this.inline ? { ...this.props.style, ...this.inline } : this.props.style;
  }
  /** This element and what is in it, as this shim's own markup (`markup`), which `dangerouslySetInnerHTML` takes. */
  get outerHTML() {
    return Wf(this);
  }
  /** `outerHTML` without the attributes named in `omit` (by their DOM names), as the web's drag strips its copy. */
  copyMarkup(a = []) {
    return Wf(this, a);
  }
}
const Ep = Symbol("perch.stale-layout"), Np = 3;
let Xs = !1;
function zp(e) {
  return () => {
    let a, r = !1;
    const s = (i) => {
      const c = Xs;
      Xs = i < Np;
      try {
        a = e();
      } catch (d) {
        const u = d?.[Ep];
        if (!u) throw d;
        u.retries.push(() => {
          r || s(i + 1);
        });
      } finally {
        Xs = c;
      }
    };
    return s(0), () => {
      r = !0, typeof a == "function" && a();
    };
  };
}
const wc = "perch-dom:", Hb = /* @__PURE__ */ new Set(["children", "key", "ref", "dangerouslySetInnerHTML"]), Ub = { class: "className", for: "htmlFor", tabindex: "tabIndex" };
function Wf(e, a = []) {
  const r = new Set(a.map((i) => Ub[i] ?? i)), s = (i) => {
    if (!(i instanceof Pt)) return { x: i.data, ...i.hidden ? { h: 1 } : {} };
    const c = {};
    for (const [d, u] of Object.entries(i.props))
      Hb.has(d) || r.has(d) || u == null || typeof u == "function" || typeof u == "symbol" || (c[d] = u);
    return { t: i.tagName, p: c, c: i.childNodes.map(s), ...i.hidden ? { h: 1 } : {} };
  };
  return wc + JSON.stringify(s(e));
}
function qb(e, a) {
  if (typeof e != "string" || !e.startsWith(wc)) return null;
  let r;
  try {
    r = JSON.parse(e.slice(wc.length));
  } catch {
    return null;
  }
  const s = (c) => !!c && typeof c == "object" && !Array.isArray(c), i = (c) => {
    if (!s(c)) throw new Error("not a node");
    let d;
    if (typeof c.x == "string") d = new pi(c.x);
    else {
      if (typeof c.t != "string" || !/^[a-z][a-z0-9-]*$/i.test(c.t) || !s(c.p) || !Array.isArray(c.c)) throw new Error("not an element");
      d = new Pt(c.t, c.p, a);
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
class Lb {
  observe() {
  }
  unobserve() {
  }
  disconnect() {
  }
}
class Gb {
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
let _c = null;
function Yb(e) {
  _c = e;
}
function js(e) {
  e.touchState(["focus", "focus-visible", "focus-within"]);
  for (let a = e.parentElement; a; a = a.parentElement) a.touchState(["focus-within"]);
}
class Kb extends Ic {
  constructor(a) {
    super(), this.perch = a, this.documentElement = new Pt("html", {}, this), this.body = new Pt("body", {}, this), this.documentElement.appendChild(this.body), this.activeElement = this.body, this.dirty = !0, this.lastInput = null, this.retries = [];
  }
  createElement(a) {
    return new Pt(a, {}, this);
  }
  /** `element`'s box as the engine last laid it out, or null before its first layout or without an engine that
   * reports boxes (`perch.bounds`). The first ask marks the element to be measured from the next frame on. Inside an
   * effect (`measured`) a box older than the tree, or none yet, puts the effect off until the next frame. */
  measure(a) {
    const r = this.perch?.bounds;
    if (typeof r != "function" || !this.measureKey) return null;
    a.measured || (a.measured = !0, a.touch(), this.restyled());
    const s = r(this.measureKey(a));
    if (Xs && (!s || this.stale?.())) throw { [Ep]: this };
    return s ?? null;
  }
  /** An element's `style` was written: the tree is described again once the writing script is done. */
  restyled() {
    this.dirty = !0, !this.restyling && (this.restyling = !0, queueMicrotask(() => {
      this.restyling = !1, this.dirty && this.afterCommit?.();
    }));
  }
  focus(a) {
    a.props?.disabled && /^(button|input|select|textarea)$/.test(a.tagName) || (this.activeElement !== a || !a.state.focus ? (this.activeElement && this.activeElement !== a && this.blur(this.activeElement), this.activeElement = a, a.state.focus = !0, a.state.pointerFocus = this.lastInput === "pointer" && !bl(a), js(a), this.restyled()) : a.state.pointerFocus && this.lastInput === "key" ? (a.state.pointerFocus = !1, js(a), this.restyled()) : !a.state.pointerFocus && this.lastInput === "pointer" && !bl(a) && (a.state.pointerFocus = !0, js(a), this.restyled()), this.perch?.focused?.(a));
  }
  blur(a) {
    a.state.focus = !1, js(a), this.restyled(), this.activeElement === a && (this.activeElement = this.body);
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
    return wr(this.documentElement, a);
  }
  querySelector(a) {
    return this.querySelectorAll(a)[0] ?? null;
  }
  /** The element whose `id` prop is `id` (React's `useId` ids are not selectors). */
  getElementById(a) {
    return wr(this.documentElement, "*").find((r) => r.props?.id === a) ?? null;
  }
}
class Vb extends Ic {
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
function Tp(e) {
  return {
    setTimeout: (a, r = 0, ...s) => e.setTimeout(() => a(...s), Math.max(0, Number(r) || 0)),
    clearTimeout: (a) => {
      a != null && e.clearTimeout(a);
    }
  };
}
let Qb = class {
  constructor(a) {
    this.type = String(a);
  }
};
const If = Symbol.for("perch.react.globals");
function We(e, a, r) {
  Object.defineProperty(e, a, { value: r, configurable: !0, writable: !0, enumerable: !1 });
}
function Xb(e, a = globalThis) {
  const r = new Kb(e), s = new Vb(e, r);
  r.defaultView = s;
  const i = e.storage ?? new Gb();
  if (typeof a.setTimeout != "function") {
    if (typeof e.setTimeout != "function") throw new Error("the engine has no setTimeout and the perch host gives none (perch.setTimeout)");
    const u = Tp(e);
    We(a, "setTimeout", u.setTimeout), We(a, "clearTimeout", u.clearTimeout);
  }
  typeof a.queueMicrotask != "function" && We(a, "queueMicrotask", (u) => {
    Promise.resolve().then(u);
  }), We(a, "requestAnimationFrame", (u) => a.setTimeout(() => u(Date.now()), 0)), We(a, "cancelAnimationFrame", (u) => a.clearTimeout(u));
  const c = { document: r, window: s, localStorage: i, HTMLElement: Pt, Element: Pt };
  for (const u of Object.keys(c))
    Object.defineProperty(a, u, { get: () => a[If]?.[u], configurable: !0, enumerable: !1 });
  a[If] = c, We(a, "DOMRect", xc), We(a, "getComputedStyle", Jb), typeof a.CSS?.escape != "function" && We(a, "CSS", { escape: Zb }), typeof a.Event != "function" && We(a, "Event", Qb), typeof a.ResizeObserver != "function" && We(a, "ResizeObserver", Lb);
  const d = a.navigator && typeof a.navigator == "object" ? a.navigator : {};
  if (!d.clipboard && e.clipboard)
    try {
      We(d, "clipboard", e.clipboard);
    } catch {
    }
  return a.navigator || We(a, "navigator", d), { document: r, window: s, globals: c };
}
function Zb(e) {
  const a = String(e);
  let r = "";
  for (let s = 0; s < a.length; s++) {
    const i = a.charCodeAt(s);
    i === 0 ? r += "�" : i >= 1 && i <= 31 || i === 127 || i >= 48 && i <= 57 && (s === 0 || s === 1 && a[0] === "-") ? r += `\\${i.toString(16)} ` : s === 0 && a === "-" ? r += "\\-" : i >= 128 || i === 45 || i === 95 || i >= 48 && i <= 57 || i >= 65 && i <= 90 || i >= 97 && i <= 122 ? r += a[s] : r += `\\${a[s]}`;
  }
  return r;
}
function Jb(e) {
  const a = e?.ownerDocument?.computed?.(e) ?? {}, r = (s) => {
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
function kc(e, a = !1) {
  if (!(a ? e?.tagName === "input" && bl(e) : e?.tagName === "button" && !/^(button|reset)$/.test(String(e.props.type ?? "submit")) && !e.props.disabled)) return null;
  for (let s = e.parentElement; s; s = s.parentElement) if (s.tagName === "form") return s;
  return null;
}
const bl = (e) => e?.tagName === "textarea" || e?.tagName === "input" && /^(text|search|url|email|tel|password|number|)$/.test(String(e.props.type ?? "")), Sc = (e) => {
  for (let a = e.parentElement; a; a = a.parentElement) if (a.tagName === "form") return a.id;
  return null;
}, Cp = (e) => !e.props.disabled && (/^(button|input|select|textarea|summary)$/.test(e.tagName) || e.tagName === "a" && e.props.href != null || e.props.tabIndex != null);
function As(e, a) {
  const r = /* @__PURE__ */ new Map(), s = /* @__PURE__ */ new Set(), i = (y, k) => {
    if (!y || typeof y != "object") return;
    const T = k || y.style?.display === "hidden";
    y.id !== void 0 && (r.set(y.id, y), T && s.add(y.id));
    for (const C of y.children ?? []) i(C, T);
  };
  i(a?.root, !1);
  for (const y of a?.overlays ?? []) i(y, !1);
  const c = /* @__PURE__ */ new Map(), d = [], u = (y, k = !1) => {
    if (!(y instanceof Pt) || y.props.inert) return;
    c.set(y, c.size);
    const T = Number(y.props.tabIndex ?? 0), C = r.get(y.id), Y = y.tagName !== "summary" || y.parentElement?.tagName === "details" && y.parentElement.children.find((K) => K.tagName === "summary") === y;
    if (!k && Y && Cp(y) && !(T < 0) && !(y.tagName === "input" && y.props.type === "hidden") && C && !s.has(y.id) && C.style?.visibility !== "invisible" && (y.props["data-perch-engine"] == null || y.props.tabIndex != null) && d.push({ element: y, index: T || 0 }), y.props["data-perch-engine"] != null) return;
    if (y.tagName === "details" && !y.open) {
      u(y.children.find((K) => K.tagName === "summary"), k);
      return;
    }
    const E = y.tagName === "fieldset" && !!y.props.disabled, X = E ? y.children.find((K) => K.tagName === "legend") : null;
    for (const K of y.children) u(K, k || E && K !== X);
  };
  u(e.documentElement);
  const m = (y) => y.tagName !== "input" || y.props.type !== "radio" || !y.props.name ? null : `${Sc(y) ?? ""}|${y.props.name}`, b = /* @__PURE__ */ new Map();
  for (const { element: y } of d) {
    const k = m(y);
    k && (!b.has(k) || y.checked && !b.get(k).checked) && b.set(k, y);
  }
  const v = d.filter(({ element: y }) => {
    const k = m(y);
    return !k || b.get(k) === y;
  }), g = [...v.filter((y) => y.index > 0).sort((y, k) => y.index - k.index || c.get(y.element) - c.get(k.element)), ...v.filter((y) => y.index <= 0)].map((y) => y.element);
  return g.order = c, g;
}
//! Evaluated before anything else in the runtime bundle: React's scheduler reads `setTimeout` and `queueMicrotask`
//! once, when it loads, so an engine without them (QuickJS) gets the host's (`perch.setTimeout`) first.
const Pf = globalThis.perch;
if (typeof globalThis.setTimeout != "function" && typeof Pf?.setTimeout == "function") {
  const e = Tp(Pf);
  globalThis.setTimeout = e.setTimeout, globalThis.clearTimeout = e.clearTimeout;
}
typeof globalThis.queueMicrotask != "function" && (globalThis.queueMicrotask = (e) => {
  Promise.resolve().then(e);
});
function Pc(e) {
  return e && e.__esModule && Object.prototype.hasOwnProperty.call(e, "default") ? e.default : e;
}
function $b(e) {
  if (Object.prototype.hasOwnProperty.call(e, "__esModule")) return e;
  var a = e.default;
  if (typeof a == "function") {
    var r = function s() {
      return this instanceof s ? Reflect.construct(a, arguments, this.constructor) : a.apply(this, arguments);
    };
    r.prototype = a.prototype;
  } else r = {};
  return Object.defineProperty(r, "__esModule", { value: !0 }), Object.keys(e).forEach(function(s) {
    var i = Object.getOwnPropertyDescriptor(e, s);
    Object.defineProperty(r, s, i.get ? i : {
      enumerable: !0,
      get: function() {
        return e[s];
      }
    });
  }), r;
}
var tc = { exports: {} }, xt = {};
/**
 * @license React
 * react.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var tm;
function Fb() {
  if (tm) return xt;
  tm = 1;
  var e = Symbol.for("react.transitional.element"), a = Symbol.for("react.portal"), r = Symbol.for("react.fragment"), s = Symbol.for("react.strict_mode"), i = Symbol.for("react.profiler"), c = Symbol.for("react.consumer"), d = Symbol.for("react.context"), u = Symbol.for("react.forward_ref"), m = Symbol.for("react.suspense"), b = Symbol.for("react.memo"), v = Symbol.for("react.lazy"), h = Symbol.for("react.activity"), g = Symbol.iterator;
  function y(S) {
    return S === null || typeof S != "object" ? null : (S = g && S[g] || S["@@iterator"], typeof S == "function" ? S : null);
  }
  var k = {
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
  function Y(S, G, P) {
    this.props = S, this.context = G, this.refs = C, this.updater = P || k;
  }
  Y.prototype.isReactComponent = {}, Y.prototype.setState = function(S, G) {
    if (typeof S != "object" && typeof S != "function" && S != null)
      throw Error(
        "takes an object of state variables to update or a function which returns an object of state variables."
      );
    this.updater.enqueueSetState(this, S, G, "setState");
  }, Y.prototype.forceUpdate = function(S) {
    this.updater.enqueueForceUpdate(this, S, "forceUpdate");
  };
  function E() {
  }
  E.prototype = Y.prototype;
  function X(S, G, P) {
    this.props = S, this.context = G, this.refs = C, this.updater = P || k;
  }
  var K = X.prototype = new E();
  K.constructor = X, T(K, Y.prototype), K.isPureReactComponent = !0;
  var V = Array.isArray;
  function J() {
  }
  var _ = { H: null, A: null, T: null, S: null }, x = Object.prototype.hasOwnProperty;
  function N(S, G, P) {
    var et = P.ref;
    return {
      $$typeof: e,
      type: S,
      key: G,
      ref: et !== void 0 ? et : null,
      props: P
    };
  }
  function R(S, G) {
    return N(S.type, G, S.props);
  }
  function z(S) {
    return typeof S == "object" && S !== null && S.$$typeof === e;
  }
  function O(S) {
    var G = { "=": "=0", ":": "=2" };
    return "$" + S.replace(/[=:]/g, function(P) {
      return G[P];
    });
  }
  var H = /\/+/g;
  function j(S, G) {
    return typeof S == "object" && S !== null && S.key != null ? O("" + S.key) : G.toString(36);
  }
  function L(S) {
    switch (S.status) {
      case "fulfilled":
        return S.value;
      case "rejected":
        throw S.reason;
      default:
        switch (typeof S.status == "string" ? S.then(J, J) : (S.status = "pending", S.then(
          function(G) {
            S.status === "pending" && (S.status = "fulfilled", S.value = G);
          },
          function(G) {
            S.status === "pending" && (S.status = "rejected", S.reason = G);
          }
        )), S.status) {
          case "fulfilled":
            return S.value;
          case "rejected":
            throw S.reason;
        }
    }
    throw S;
  }
  function A(S, G, P, et, rt) {
    var ut = typeof S;
    (ut === "undefined" || ut === "boolean") && (S = null);
    var yt = !1;
    if (S === null) yt = !0;
    else
      switch (ut) {
        case "bigint":
        case "string":
        case "number":
          yt = !0;
          break;
        case "object":
          switch (S.$$typeof) {
            case e:
            case a:
              yt = !0;
              break;
            case v:
              return yt = S._init, A(
                yt(S._payload),
                G,
                P,
                et,
                rt
              );
          }
      }
    if (yt)
      return rt = rt(S), yt = et === "" ? "." + j(S, 0) : et, V(rt) ? (P = "", yt != null && (P = yt.replace(H, "$&/") + "/"), A(rt, G, P, "", function(Ie) {
        return Ie;
      })) : rt != null && (z(rt) && (rt = R(
        rt,
        P + (rt.key == null || S && S.key === rt.key ? "" : ("" + rt.key).replace(
          H,
          "$&/"
        ) + "/") + yt
      )), G.push(rt)), 1;
    yt = 0;
    var Jt = et === "" ? "." : et + ":";
    if (V(S))
      for (var vt = 0; vt < S.length; vt++)
        et = S[vt], ut = Jt + j(et, vt), yt += A(
          et,
          G,
          P,
          ut,
          rt
        );
    else if (vt = y(S), typeof vt == "function")
      for (S = vt.call(S), vt = 0; !(et = S.next()).done; )
        et = et.value, ut = Jt + j(et, vt++), yt += A(
          et,
          G,
          P,
          ut,
          rt
        );
    else if (ut === "object") {
      if (typeof S.then == "function")
        return A(
          L(S),
          G,
          P,
          et,
          rt
        );
      throw G = String(S), Error(
        "Objects are not valid as a React child (found: " + (G === "[object Object]" ? "object with keys {" + Object.keys(S).join(", ") + "}" : G) + "). If you meant to render a collection of children, use an array instead."
      );
    }
    return yt;
  }
  function M(S, G, P) {
    if (S == null) return S;
    var et = [], rt = 0;
    return A(S, et, "", "", function(ut) {
      return G.call(P, ut, rt++);
    }), et;
  }
  function q(S) {
    if (S._status === -1) {
      var G = S._result;
      G = G(), G.then(
        function(P) {
          (S._status === 0 || S._status === -1) && (S._status = 1, S._result = P);
        },
        function(P) {
          (S._status === 0 || S._status === -1) && (S._status = 2, S._result = P);
        }
      ), S._status === -1 && (S._status = 0, S._result = G);
    }
    if (S._status === 1) return S._result.default;
    throw S._result;
  }
  var W = typeof reportError == "function" ? reportError : function(S) {
    if (typeof window == "object" && typeof window.ErrorEvent == "function") {
      var G = new window.ErrorEvent("error", {
        bubbles: !0,
        cancelable: !0,
        message: typeof S == "object" && S !== null && typeof S.message == "string" ? String(S.message) : String(S),
        error: S
      });
      if (!window.dispatchEvent(G)) return;
    } else if (typeof process == "object" && typeof process.emit == "function") {
      process.emit("uncaughtException", S);
      return;
    }
    console.error(S);
  }, $ = {
    map: M,
    forEach: function(S, G, P) {
      M(
        S,
        function() {
          G.apply(this, arguments);
        },
        P
      );
    },
    count: function(S) {
      var G = 0;
      return M(S, function() {
        G++;
      }), G;
    },
    toArray: function(S) {
      return M(S, function(G) {
        return G;
      }) || [];
    },
    only: function(S) {
      if (!z(S))
        throw Error(
          "React.Children.only expected to receive a single React element child."
        );
      return S;
    }
  };
  return xt.Activity = h, xt.Children = $, xt.Component = Y, xt.Fragment = r, xt.Profiler = i, xt.PureComponent = X, xt.StrictMode = s, xt.Suspense = m, xt.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = _, xt.__COMPILER_RUNTIME = {
    __proto__: null,
    c: function(S) {
      return _.H.useMemoCache(S);
    }
  }, xt.cache = function(S) {
    return function() {
      return S.apply(null, arguments);
    };
  }, xt.cacheSignal = function() {
    return null;
  }, xt.cloneElement = function(S, G, P) {
    if (S == null)
      throw Error(
        "The argument must be a React element, but you passed " + S + "."
      );
    var et = T({}, S.props), rt = S.key;
    if (G != null)
      for (ut in G.key !== void 0 && (rt = "" + G.key), G)
        !x.call(G, ut) || ut === "key" || ut === "__self" || ut === "__source" || ut === "ref" && G.ref === void 0 || (et[ut] = G[ut]);
    var ut = arguments.length - 2;
    if (ut === 1) et.children = P;
    else if (1 < ut) {
      for (var yt = Array(ut), Jt = 0; Jt < ut; Jt++)
        yt[Jt] = arguments[Jt + 2];
      et.children = yt;
    }
    return N(S.type, rt, et);
  }, xt.createContext = function(S) {
    return S = {
      $$typeof: d,
      _currentValue: S,
      _currentValue2: S,
      _threadCount: 0,
      Provider: null,
      Consumer: null
    }, S.Provider = S, S.Consumer = {
      $$typeof: c,
      _context: S
    }, S;
  }, xt.createElement = function(S, G, P) {
    var et, rt = {}, ut = null;
    if (G != null)
      for (et in G.key !== void 0 && (ut = "" + G.key), G)
        x.call(G, et) && et !== "key" && et !== "__self" && et !== "__source" && (rt[et] = G[et]);
    var yt = arguments.length - 2;
    if (yt === 1) rt.children = P;
    else if (1 < yt) {
      for (var Jt = Array(yt), vt = 0; vt < yt; vt++)
        Jt[vt] = arguments[vt + 2];
      rt.children = Jt;
    }
    if (S && S.defaultProps)
      for (et in yt = S.defaultProps, yt)
        rt[et] === void 0 && (rt[et] = yt[et]);
    return N(S, ut, rt);
  }, xt.createRef = function() {
    return { current: null };
  }, xt.forwardRef = function(S) {
    return { $$typeof: u, render: S };
  }, xt.isValidElement = z, xt.lazy = function(S) {
    return {
      $$typeof: v,
      _payload: { _status: -1, _result: S },
      _init: q
    };
  }, xt.memo = function(S, G) {
    return {
      $$typeof: b,
      type: S,
      compare: G === void 0 ? null : G
    };
  }, xt.startTransition = function(S) {
    var G = _.T, P = {};
    _.T = P;
    try {
      var et = S(), rt = _.S;
      rt !== null && rt(P, et), typeof et == "object" && et !== null && typeof et.then == "function" && et.then(J, W);
    } catch (ut) {
      W(ut);
    } finally {
      G !== null && P.types !== null && (G.types = P.types), _.T = G;
    }
  }, xt.unstable_useCacheRefresh = function() {
    return _.H.useCacheRefresh();
  }, xt.use = function(S) {
    return _.H.use(S);
  }, xt.useActionState = function(S, G, P) {
    return _.H.useActionState(S, G, P);
  }, xt.useCallback = function(S, G) {
    return _.H.useCallback(S, G);
  }, xt.useContext = function(S) {
    return _.H.useContext(S);
  }, xt.useDebugValue = function() {
  }, xt.useDeferredValue = function(S, G) {
    return _.H.useDeferredValue(S, G);
  }, xt.useEffect = function(S, G) {
    return _.H.useEffect(S, G);
  }, xt.useEffectEvent = function(S) {
    return _.H.useEffectEvent(S);
  }, xt.useId = function() {
    return _.H.useId();
  }, xt.useImperativeHandle = function(S, G, P) {
    return _.H.useImperativeHandle(S, G, P);
  }, xt.useInsertionEffect = function(S, G) {
    return _.H.useInsertionEffect(S, G);
  }, xt.useLayoutEffect = function(S, G) {
    return _.H.useLayoutEffect(S, G);
  }, xt.useMemo = function(S, G) {
    return _.H.useMemo(S, G);
  }, xt.useOptimistic = function(S, G) {
    return _.H.useOptimistic(S, G);
  }, xt.useReducer = function(S, G, P) {
    return _.H.useReducer(S, G, P);
  }, xt.useRef = function(S) {
    return _.H.useRef(S);
  }, xt.useState = function(S) {
    return _.H.useState(S);
  }, xt.useSyncExternalStore = function(S, G, P) {
    return _.H.useSyncExternalStore(
      S,
      G,
      P
    );
  }, xt.useTransition = function() {
    return _.H.useTransition();
  }, xt.version = "19.2.8", xt;
}
var em;
function Wb() {
  return em || (em = 1, tc.exports = Fb()), tc.exports;
}
var U = Wb();
const Mp = /* @__PURE__ */ Pc(U), Ib = /* @__PURE__ */ $c({
  __proto__: null,
  default: Mp
}, [U]);
//! "react" as the runtime bundles it, for its own code, the stock screens and every screen's `react` import: React
//! itself, with `useEffect` and `useLayoutEffect` run through `measured` (`dom.mjs`), so an effect that measures a
//! box the engine has not laid out yet runs again once it has (layout readback).
const Pb = Mp ?? Ib;
function ht(e, a) {
  return U.useEffect(zp(e), a);
}
function pa(e, a) {
  return U.useLayoutEffect(zp(e), a);
}
const tv = /* @__PURE__ */ $c({
  __proto__: null,
  default: Pb,
  useEffect: ht,
  useLayoutEffect: pa
}, [U]);
var ec = { exports: {} }, sr = {};
/**
 * @license React
 * react-jsx-runtime.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var nm;
function ev() {
  if (nm) return sr;
  nm = 1;
  var e = Symbol.for("react.transitional.element"), a = Symbol.for("react.fragment");
  function r(s, i, c) {
    var d = null;
    if (c !== void 0 && (d = "" + c), i.key !== void 0 && (d = "" + i.key), "key" in i) {
      c = {};
      for (var u in i)
        u !== "key" && (c[u] = i[u]);
    } else c = i;
    return i = c.ref, {
      $$typeof: e,
      type: s,
      key: d,
      ref: i !== void 0 ? i : null,
      props: c
    };
  }
  return sr.Fragment = a, sr.jsx = r, sr.jsxs = r, sr;
}
var am;
function nv() {
  return am || (am = 1, ec.exports = ev()), ec.exports;
}
var B = nv();
const av = /* @__PURE__ */ Pc(B), zk = /* @__PURE__ */ $c({
  __proto__: null,
  default: av
}, [B]);
var nc = { exports: {} }, ac = { exports: {} };
const lv = /* @__PURE__ */ $b(tv);
var lc = { exports: {} }, rc = {};
/**
 * @license React
 * scheduler.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var lm;
function rv() {
  return lm || (lm = 1, (function(e) {
    function a(A, M) {
      var q = A.length;
      A.push(M);
      t: for (; 0 < q; ) {
        var W = q - 1 >>> 1, $ = A[W];
        if (0 < i($, M))
          A[W] = M, A[q] = $, q = W;
        else break t;
      }
    }
    function r(A) {
      return A.length === 0 ? null : A[0];
    }
    function s(A) {
      if (A.length === 0) return null;
      var M = A[0], q = A.pop();
      if (q !== M) {
        A[0] = q;
        t: for (var W = 0, $ = A.length, S = $ >>> 1; W < S; ) {
          var G = 2 * (W + 1) - 1, P = A[G], et = G + 1, rt = A[et];
          if (0 > i(P, q))
            et < $ && 0 > i(rt, P) ? (A[W] = rt, A[et] = q, W = et) : (A[W] = P, A[G] = q, W = G);
          else if (et < $ && 0 > i(rt, q))
            A[W] = rt, A[et] = q, W = et;
          else break t;
        }
      }
      return M;
    }
    function i(A, M) {
      var q = A.sortIndex - M.sortIndex;
      return q !== 0 ? q : A.id - M.id;
    }
    if (e.unstable_now = void 0, typeof performance == "object" && typeof performance.now == "function") {
      var c = performance;
      e.unstable_now = function() {
        return c.now();
      };
    } else {
      var d = Date, u = d.now();
      e.unstable_now = function() {
        return d.now() - u;
      };
    }
    var m = [], b = [], v = 1, h = null, g = 3, y = !1, k = !1, T = !1, C = !1, Y = typeof setTimeout == "function" ? setTimeout : null, E = typeof clearTimeout == "function" ? clearTimeout : null, X = typeof setImmediate < "u" ? setImmediate : null;
    function K(A) {
      for (var M = r(b); M !== null; ) {
        if (M.callback === null) s(b);
        else if (M.startTime <= A)
          s(b), M.sortIndex = M.expirationTime, a(m, M);
        else break;
        M = r(b);
      }
    }
    function V(A) {
      if (T = !1, K(A), !k)
        if (r(m) !== null)
          k = !0, J || (J = !0, O());
        else {
          var M = r(b);
          M !== null && L(V, M.startTime - A);
        }
    }
    var J = !1, _ = -1, x = 5, N = -1;
    function R() {
      return C ? !0 : !(e.unstable_now() - N < x);
    }
    function z() {
      if (C = !1, J) {
        var A = e.unstable_now();
        N = A;
        var M = !0;
        try {
          t: {
            k = !1, T && (T = !1, E(_), _ = -1), y = !0;
            var q = g;
            try {
              e: {
                for (K(A), h = r(m); h !== null && !(h.expirationTime > A && R()); ) {
                  var W = h.callback;
                  if (typeof W == "function") {
                    h.callback = null, g = h.priorityLevel;
                    var $ = W(
                      h.expirationTime <= A
                    );
                    if (A = e.unstable_now(), typeof $ == "function") {
                      h.callback = $, K(A), M = !0;
                      break e;
                    }
                    h === r(m) && s(m), K(A);
                  } else s(m);
                  h = r(m);
                }
                if (h !== null) M = !0;
                else {
                  var S = r(b);
                  S !== null && L(
                    V,
                    S.startTime - A
                  ), M = !1;
                }
              }
              break t;
            } finally {
              h = null, g = q, y = !1;
            }
            M = void 0;
          }
        } finally {
          M ? O() : J = !1;
        }
      }
    }
    var O;
    if (typeof X == "function")
      O = function() {
        X(z);
      };
    else if (typeof MessageChannel < "u") {
      var H = new MessageChannel(), j = H.port2;
      H.port1.onmessage = z, O = function() {
        j.postMessage(null);
      };
    } else
      O = function() {
        Y(z, 0);
      };
    function L(A, M) {
      _ = Y(function() {
        A(e.unstable_now());
      }, M);
    }
    e.unstable_IdlePriority = 5, e.unstable_ImmediatePriority = 1, e.unstable_LowPriority = 4, e.unstable_NormalPriority = 3, e.unstable_Profiling = null, e.unstable_UserBlockingPriority = 2, e.unstable_cancelCallback = function(A) {
      A.callback = null;
    }, e.unstable_forceFrameRate = function(A) {
      0 > A || 125 < A ? console.error(
        "forceFrameRate takes a positive int between 0 and 125, forcing frame rates higher than 125 fps is not supported"
      ) : x = 0 < A ? Math.floor(1e3 / A) : 5;
    }, e.unstable_getCurrentPriorityLevel = function() {
      return g;
    }, e.unstable_next = function(A) {
      switch (g) {
        case 1:
        case 2:
        case 3:
          var M = 3;
          break;
        default:
          M = g;
      }
      var q = g;
      g = M;
      try {
        return A();
      } finally {
        g = q;
      }
    }, e.unstable_requestPaint = function() {
      C = !0;
    }, e.unstable_runWithPriority = function(A, M) {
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
      var q = g;
      g = A;
      try {
        return M();
      } finally {
        g = q;
      }
    }, e.unstable_scheduleCallback = function(A, M, q) {
      var W = e.unstable_now();
      switch (typeof q == "object" && q !== null ? (q = q.delay, q = typeof q == "number" && 0 < q ? W + q : W) : q = W, A) {
        case 1:
          var $ = -1;
          break;
        case 2:
          $ = 250;
          break;
        case 5:
          $ = 1073741823;
          break;
        case 4:
          $ = 1e4;
          break;
        default:
          $ = 5e3;
      }
      return $ = q + $, A = {
        id: v++,
        callback: M,
        priorityLevel: A,
        startTime: q,
        expirationTime: $,
        sortIndex: -1
      }, q > W ? (A.sortIndex = q, a(b, A), r(m) === null && A === r(b) && (T ? (E(_), _ = -1) : T = !0, L(V, q - W))) : (A.sortIndex = $, a(m, A), k || y || (k = !0, J || (J = !0, O()))), A;
    }, e.unstable_shouldYield = R, e.unstable_wrapCallback = function(A) {
      var M = g;
      return function() {
        var q = g;
        g = M;
        try {
          return A.apply(this, arguments);
        } finally {
          g = q;
        }
      };
    }, e.unstable_recoverFromCut = function() {
      !y && !J || (y = !1, h = null, k = !1, J = !1, r(m) !== null && (k = !0, J = !0, O()));
    };
  })(rc)), rc;
}
var rm;
function jp() {
  return rm || (rm = 1, lc.exports = rv()), lc.exports;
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
var sm;
function sv() {
  return sm || (sm = 1, (function(e) {
    e.exports = function(a) {
      function r(t, n, l, o) {
        return new Og(t, n, l, o);
      }
      function s() {
      }
      function i(t) {
        var n = "https://react.dev/errors/" + t;
        if (1 < arguments.length) {
          n += "?args[]=" + encodeURIComponent(arguments[1]);
          for (var l = 2; l < arguments.length; l++)
            n += "&args[]=" + encodeURIComponent(arguments[l]);
        }
        return "Minified React error #" + t + "; visit " + n + " for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
      }
      function c(t) {
        var n = t, l = t;
        if (t.alternate) for (; n.return; ) n = n.return;
        else {
          t = n;
          do
            n = t, (n.flags & 4098) !== 0 && (l = n.return), t = n.return;
          while (t);
        }
        return n.tag === 3 ? l : null;
      }
      function d(t) {
        if (c(t) !== t)
          throw Error(i(188));
      }
      function u(t) {
        var n = t.alternate;
        if (!n) {
          if (n = c(t), n === null) throw Error(i(188));
          return n !== t ? null : t;
        }
        for (var l = t, o = n; ; ) {
          var f = l.return;
          if (f === null) break;
          var p = f.alternate;
          if (p === null) {
            if (o = f.return, o !== null) {
              l = o;
              continue;
            }
            break;
          }
          if (f.child === p.child) {
            for (p = f.child; p; ) {
              if (p === l) return d(f), t;
              if (p === o) return d(f), n;
              p = p.sibling;
            }
            throw Error(i(188));
          }
          if (l.return !== o.return) l = f, o = p;
          else {
            for (var w = !1, D = f.child; D; ) {
              if (D === l) {
                w = !0, l = f, o = p;
                break;
              }
              if (D === o) {
                w = !0, o = f, l = p;
                break;
              }
              D = D.sibling;
            }
            if (!w) {
              for (D = p.child; D; ) {
                if (D === l) {
                  w = !0, l = p, o = f;
                  break;
                }
                if (D === o) {
                  w = !0, o = p, l = f;
                  break;
                }
                D = D.sibling;
              }
              if (!w) throw Error(i(189));
            }
          }
          if (l.alternate !== o) throw Error(i(190));
        }
        if (l.tag !== 3) throw Error(i(188));
        return l.stateNode.current === l ? t : n;
      }
      function m(t) {
        var n = t.tag;
        if (n === 5 || n === 26 || n === 27 || n === 6) return t;
        for (t = t.child; t !== null; ) {
          if (n = m(t), n !== null) return n;
          t = t.sibling;
        }
        return null;
      }
      function b(t) {
        var n = t.tag;
        if (n === 5 || n === 26 || n === 27 || n === 6) return t;
        for (t = t.child; t !== null; ) {
          if (t.tag !== 4 && (n = b(t), n !== null))
            return n;
          t = t.sibling;
        }
        return null;
      }
      function v(t) {
        return t === null || typeof t != "object" ? null : (t = hf && t[hf] || t["@@iterator"], typeof t == "function" ? t : null);
      }
      function h(t) {
        if (t == null) return null;
        if (typeof t == "function")
          return t.$$typeof === Ug ? null : t.displayName || t.name || null;
        if (typeof t == "string") return t;
        switch (t) {
          case Qa:
            return "Fragment";
          case xo:
            return "Profiler";
          case mf:
            return "StrictMode";
          case _o:
            return "Suspense";
          case ko:
            return "SuspenseList";
          case Eo:
            return "Activity";
        }
        if (typeof t == "object")
          switch (t.$$typeof) {
            case Va:
              return "Portal";
            case Wn:
              return t.displayName || "Context";
            case pf:
              return (t._context.displayName || "Context") + ".Consumer";
            case wo:
              var n = t.render;
              return t = t.displayName, t || (t = n.displayName || n.name || "", t = t !== "" ? "ForwardRef(" + t + ")" : "ForwardRef"), t;
            case So:
              return n = t.displayName || null, n !== null ? n : h(t.type) || "Memo";
            case In:
              n = t._payload, t = t._init;
              try {
                return h(t(n));
              } catch {
              }
          }
        return null;
      }
      function g(t) {
        return { current: t };
      }
      function y(t) {
        0 > Ja || (t.current = jo[Ja], jo[Ja] = null, Ja--);
      }
      function k(t, n) {
        Ja++, jo[Ja] = t.current, t.current = n;
      }
      function T(t) {
        return t >>>= 0, t === 0 ? 32 : 31 - (fb(t) / mb | 0) | 0;
      }
      function C(t) {
        var n = t & 42;
        if (n !== 0) return n;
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
      function Y(t, n, l) {
        var o = t.pendingLanes;
        if (o === 0) return 0;
        var f = 0, p = t.suspendedLanes, w = t.pingedLanes;
        t = t.warmLanes;
        var D = o & 134217727;
        return D !== 0 ? (o = D & ~p, o !== 0 ? f = C(o) : (w &= D, w !== 0 ? f = C(w) : l || (l = D & ~t, l !== 0 && (f = C(l))))) : (D = o & ~p, D !== 0 ? f = C(D) : w !== 0 ? f = C(w) : l || (l = o & ~t, l !== 0 && (f = C(l)))), f === 0 ? 0 : n !== 0 && n !== f && (n & p) === 0 && (p = f & -f, l = n & -n, p >= l || p === 32 && (l & 4194048) !== 0) ? n : f;
      }
      function E(t, n) {
        return (t.pendingLanes & ~(t.suspendedLanes & ~t.pingedLanes) & n) === 0;
      }
      function X(t, n) {
        switch (t) {
          case 1:
          case 2:
          case 4:
          case 8:
          case 64:
            return n + 250;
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
            return n + 5e3;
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
        var t = ds;
        return ds <<= 1, (ds & 62914560) === 0 && (ds = 4194304), t;
      }
      function V(t) {
        for (var n = [], l = 0; 31 > l; l++) n.push(t);
        return n;
      }
      function J(t, n) {
        t.pendingLanes |= n, n !== 268435456 && (t.suspendedLanes = 0, t.pingedLanes = 0, t.warmLanes = 0);
      }
      function _(t, n, l, o, f, p) {
        var w = t.pendingLanes;
        t.pendingLanes = l, t.suspendedLanes = 0, t.pingedLanes = 0, t.warmLanes = 0, t.expiredLanes &= l, t.entangledLanes &= l, t.errorRecoveryDisabledLanes &= l, t.shellSuspendCounter = 0;
        var D = t.entanglements, I = t.expirationTimes, tt = t.hiddenUpdates;
        for (l = w & ~l; 0 < l; ) {
          var lt = 31 - He(l), nt = 1 << lt;
          D[lt] = 0, I[lt] = -1;
          var it = tt[lt];
          if (it !== null)
            for (tt[lt] = null, lt = 0; lt < it.length; lt++) {
              var wt = it[lt];
              wt !== null && (wt.lane &= -536870913);
            }
          l &= ~nt;
        }
        o !== 0 && x(t, o, 0), p !== 0 && f === 0 && t.tag !== 0 && (t.suspendedLanes |= p & ~(w & ~n));
      }
      function x(t, n, l) {
        t.pendingLanes |= n, t.suspendedLanes &= ~n;
        var o = 31 - He(n);
        t.entangledLanes |= n, t.entanglements[o] = t.entanglements[o] | 1073741824 | l & 261930;
      }
      function N(t, n) {
        var l = t.entangledLanes |= n;
        for (t = t.entanglements; l; ) {
          var o = 31 - He(l), f = 1 << o;
          f & n | t[o] & n && (t[o] |= n), l &= ~f;
        }
      }
      function R(t, n) {
        var l = n & -n;
        return l = (l & 42) !== 0 ? 1 : z(l), (l & (t.suspendedLanes | n)) !== 0 ? 0 : l;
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
      function H(t) {
        if (typeof vb == "function" && yb(t), Ue && typeof Ue.setStrictMode == "function")
          try {
            Ue.setStrictMode(Zl, t);
          } catch {
          }
      }
      function j(t, n) {
        return t === n && (t !== 0 || 1 / t === 1 / n) || t !== t && n !== n;
      }
      function L(t) {
        if (Ro === void 0)
          try {
            throw Error();
          } catch (l) {
            var n = l.stack.trim().match(/\n( *(at )?)/);
            Ro = n && n[1] || "", Gf = -1 < l.stack.indexOf(`
    at`) ? " (<anonymous>)" : -1 < l.stack.indexOf("@") ? "@unknown:0:0" : "";
          }
        return `
` + Ro + t + Gf;
      }
      function A(t, n) {
        if (!t || Do) return "";
        Do = !0;
        var l = Error.prepareStackTrace;
        Error.prepareStackTrace = void 0;
        try {
          var o = {
            DetermineComponentFrameRoot: function() {
              try {
                if (n) {
                  var nt = function() {
                    throw Error();
                  };
                  if (Object.defineProperty(nt.prototype, "props", {
                    set: function() {
                      throw Error();
                    }
                  }), typeof Reflect == "object" && Reflect.construct) {
                    try {
                      Reflect.construct(nt, []);
                    } catch (wt) {
                      var it = wt;
                    }
                    Reflect.construct(t, [], nt);
                  } else {
                    try {
                      nt.call();
                    } catch (wt) {
                      it = wt;
                    }
                    t.call(nt.prototype);
                  }
                } else {
                  try {
                    throw Error();
                  } catch (wt) {
                    it = wt;
                  }
                  (nt = t()) && typeof nt.catch == "function" && nt.catch(function() {
                  });
                }
              } catch (wt) {
                if (wt && it && typeof wt.stack == "string")
                  return [wt.stack, it.stack];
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
          var p = o.DetermineComponentFrameRoot(), w = p[0], D = p[1];
          if (w && D) {
            var I = w.split(`
`), tt = D.split(`
`);
            for (f = o = 0; o < I.length && !I[o].includes("DetermineComponentFrameRoot"); )
              o++;
            for (; f < tt.length && !tt[f].includes(
              "DetermineComponentFrameRoot"
            ); )
              f++;
            if (o === I.length || f === tt.length)
              for (o = I.length - 1, f = tt.length - 1; 1 <= o && 0 <= f && I[o] !== tt[f]; )
                f--;
            for (; 1 <= o && 0 <= f; o--, f--)
              if (I[o] !== tt[f]) {
                if (o !== 1 || f !== 1)
                  do
                    if (o--, f--, 0 > f || I[o] !== tt[f]) {
                      var lt = `
` + I[o].replace(" at new ", " at ");
                      return t.displayName && lt.includes("<anonymous>") && (lt = lt.replace("<anonymous>", t.displayName)), lt;
                    }
                  while (1 <= o && 0 <= f);
                break;
              }
          }
        } finally {
          Do = !1, Error.prepareStackTrace = l;
        }
        return (l = t ? t.displayName || t.name : "") ? L(l) : "";
      }
      function M(t, n) {
        switch (t.tag) {
          case 26:
          case 27:
          case 5:
            return L(t.type);
          case 16:
            return L("Lazy");
          case 13:
            return t.child !== n && n !== null ? L("Suspense Fallback") : L("Suspense");
          case 19:
            return L("SuspenseList");
          case 0:
          case 15:
            return A(t.type, !1);
          case 11:
            return A(t.type.render, !1);
          case 1:
            return A(t.type, !0);
          case 31:
            return L("Activity");
          default:
            return "";
        }
      }
      function q(t) {
        try {
          var n = "", l = null;
          do
            n += M(t, l), l = t, t = t.return;
          while (t);
          return n;
        } catch (o) {
          return `
Error generating stack: ` + o.message + `
` + o.stack;
        }
      }
      function W(t, n) {
        if (typeof t == "object" && t !== null) {
          var l = Yf.get(t);
          return l !== void 0 ? l : (n = {
            value: t,
            source: n,
            stack: q(n)
          }, Yf.set(t, n), n);
        }
        return {
          value: t,
          source: n,
          stack: q(n)
        };
      }
      function $(t, n) {
        Fa[Wa++] = Jl, Fa[Wa++] = ms, ms = t, Jl = n;
      }
      function S(t, n, l) {
        Xe[Ze++] = vn, Xe[Ze++] = yn, Xe[Ze++] = Pn, Pn = t;
        var o = vn;
        t = yn;
        var f = 32 - He(o) - 1;
        o &= ~(1 << f), l += 1;
        var p = 32 - He(n) + f;
        if (30 < p) {
          var w = f - f % 5;
          p = (o & (1 << w) - 1).toString(32), o >>= w, f -= w, vn = 1 << 32 - He(n) + f | l << f | o, yn = p + t;
        } else
          vn = 1 << p | l << f | o, yn = t;
      }
      function G(t) {
        t.return !== null && ($(t, 1), S(t, 1, 0));
      }
      function P(t) {
        for (; t === ms; )
          ms = Fa[--Wa], Fa[Wa] = null, Jl = Fa[--Wa], Fa[Wa] = null;
        for (; t === Pn; )
          Pn = Xe[--Ze], Xe[Ze] = null, yn = Xe[--Ze], Xe[Ze] = null, vn = Xe[--Ze], Xe[Ze] = null;
      }
      function et(t, n) {
        Xe[Ze++] = vn, Xe[Ze++] = yn, Xe[Ze++] = Pn, vn = n.id, yn = n.overflow, Pn = t;
      }
      function rt(t, n) {
        k(ta, n), k($l, t), k(me, null), t = Gg(n), y(me), k(me, t);
      }
      function ut() {
        y(me), y($l), y(ta);
      }
      function yt(t) {
        t.memoizedState !== null && k(ps, t);
        var n = me.current, l = Yg(n, t.type);
        n !== l && (k($l, t), k(me, l));
      }
      function Jt(t) {
        $l.current === t && (y(me), y($l)), ps.current === t && (y(ps), An ? Ea._currentValue = Xa : Ea._currentValue2 = Xa);
      }
      function vt(t) {
        var n = Error(
          i(
            418,
            1 < arguments.length && arguments[1] !== void 0 && arguments[1] ? "text" : "HTML",
            ""
          )
        );
        throw mn(W(n, t)), Bo;
      }
      function Ie(t, n) {
        if (!xe) throw Error(i(175));
        Y0(
          t.stateNode,
          t.type,
          t.memoizedProps,
          n,
          t
        ) || vt(t, !0);
      }
      function fn(t) {
        for (pe = t.return; pe; )
          switch (pe.tag) {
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
              pe = pe.return;
          }
      }
      function ze(t) {
        if (!xe || t !== pe) return !1;
        if (!Mt) return fn(t), Mt = !0, !1;
        var n = t.tag;
        if (re ? n !== 3 && n !== 27 && (n !== 5 || Tf(t.type) && !os(t.type, t.memoizedProps)) && Kt && vt(t) : n !== 3 && (n !== 5 || Tf(t.type) && !os(t.type, t.memoizedProps)) && Kt && vt(t), fn(t), n === 13) {
          if (!xe) throw Error(i(316));
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(i(317));
          Kt = Z0(t);
        } else if (n === 31) {
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(i(317));
          Kt = X0(t);
        } else
          Kt = re && n === 27 ? A0(
            t.type,
            Kt
          ) : pe ? zf(t.stateNode) : null;
        return !0;
      }
      function Te() {
        xe && (Kt = pe = null, Mt = !1);
      }
      function Pe() {
        var t = ea;
        return t !== null && (Ae === null ? Ae = t : Ae.push.apply(
          Ae,
          t
        ), ea = null), t;
      }
      function mn(t) {
        ea === null ? ea = [t] : ea.push(t);
      }
      function pn(t, n, l) {
        An ? (k(hs, n._currentValue), n._currentValue = l) : (k(hs, n._currentValue2), n._currentValue2 = l);
      }
      function tn(t) {
        var n = hs.current;
        An ? t._currentValue = n : t._currentValue2 = n, y(hs);
      }
      function zl(t, n, l) {
        for (; t !== null; ) {
          var o = t.alternate;
          if ((t.childLanes & n) !== n ? (t.childLanes |= n, o !== null && (o.childLanes |= n)) : o !== null && (o.childLanes & n) !== n && (o.childLanes |= n), t === l) break;
          t = t.return;
        }
      }
      function qt(t, n, l, o) {
        var f = t.child;
        for (f !== null && (f.return = t); f !== null; ) {
          var p = f.dependencies;
          if (p !== null) {
            var w = f.child;
            p = p.firstContext;
            t: for (; p !== null; ) {
              var D = p;
              p = f;
              for (var I = 0; I < n.length; I++)
                if (D.context === n[I]) {
                  p.lanes |= l, D = p.alternate, D !== null && (D.lanes |= l), zl(
                    p.return,
                    l,
                    t
                  ), o || (w = null);
                  break t;
                }
              p = D.next;
            }
          } else if (f.tag === 18) {
            if (w = f.return, w === null) throw Error(i(341));
            w.lanes |= l, p = w.alternate, p !== null && (p.lanes |= l), zl(w, l, t), w = null;
          } else w = f.child;
          if (w !== null) w.return = f;
          else
            for (w = f; w !== null; ) {
              if (w === t) {
                w = null;
                break;
              }
              if (f = w.sibling, f !== null) {
                f.return = w.return, w = f;
                break;
              }
              w = w.return;
            }
          f = w;
        }
      }
      function Yn(t, n, l, o) {
        t = null;
        for (var f = n, p = !1; f !== null; ) {
          if (!p) {
            if ((f.flags & 524288) !== 0) p = !0;
            else if ((f.flags & 262144) !== 0) break;
          }
          if (f.tag === 10) {
            var w = f.alternate;
            if (w === null) throw Error(i(387));
            if (w = w.memoizedProps, w !== null) {
              var D = f.type;
              qe(f.pendingProps.value, w.value) || (t !== null ? t.push(D) : t = [D]);
            }
          } else if (f === ps.current) {
            if (w = f.alternate, w === null) throw Error(i(387));
            w.memoizedState.memoizedState !== f.memoizedState.memoizedState && (t !== null ? t.push(Ea) : t = [Ea]);
          }
          f = f.return;
        }
        t !== null && qt(
          n,
          t,
          l,
          o
        ), n.flags |= 262144;
      }
      function Kn(t) {
        for (t = t.firstContext; t !== null; ) {
          var n = t.context;
          if (!qe(
            An ? n._currentValue : n._currentValue2,
            t.memoizedValue
          ))
            return !0;
          t = t.next;
        }
        return !1;
      }
      function Sn(t) {
        Na = t, Rn = null, t = t.dependencies, t !== null && (t.firstContext = null);
      }
      function le(t) {
        return Tl(Na, t);
      }
      function va(t, n) {
        return Na === null && Sn(t), Tl(t, n);
      }
      function Tl(t, n) {
        var l = An ? n._currentValue : n._currentValue2;
        if (n = { context: n, memoizedValue: l, next: null }, Rn === null) {
          if (t === null) throw Error(i(308));
          Rn = n, t.dependencies = { lanes: 0, firstContext: n }, t.flags |= 524288;
        } else Rn = Rn.next = n;
        return l;
      }
      function Vn() {
        return {
          controller: new wb(),
          data: /* @__PURE__ */ new Map(),
          refCount: 0
        };
      }
      function en(t) {
        t.refCount--, t.refCount === 0 && _b(kb, function() {
          t.controller.abort();
        });
      }
      function Oe() {
      }
      function _e(t) {
        t !== Ia && t.next === null && (Ia === null ? gs = Ia = t : Ia = Ia.next = t), bs = !0, Ho || (Ho = !0, vi());
      }
      function En(t, n) {
        if (!Uo && bs) {
          Uo = !0;
          do
            for (var l = !1, o = gs; o !== null; ) {
              if (t !== 0) {
                var f = o.pendingLanes;
                if (f === 0) var p = 0;
                else {
                  var w = o.suspendedLanes, D = o.pingedLanes;
                  p = (1 << 31 - He(42 | t) + 1) - 1, p &= f & ~(w & ~D), p = p & 201326741 ? p & 201326741 | 1 : p ? p | 2 : 0;
                }
                p !== 0 && (l = !0, Dr(o, p));
              } else
                p = Tt, p = Y(
                  o,
                  o === Bt ? p : 0,
                  o.cancelPendingCommit !== null || o.timeoutHandle !== Sa
                ), (p & 3) === 0 || E(o, p) || (l = !0, Dr(o, p));
              o = o.next;
            }
          while (l);
          Uo = !1;
        }
      }
      function Ar() {
        Or();
      }
      function Or() {
        bs = Ho = !1;
        var t = 0;
        za !== 0 && Wg() && (t = za);
        for (var n = Me(), l = null, o = gs; o !== null; ) {
          var f = o.next, p = Nn(o, n);
          p === 0 ? (o.next = null, l === null ? gs = f : l.next = f, f === null && (Ia = l)) : (l = o, (t !== 0 || (p & 3) !== 0) && (bs = !0)), o = f;
        }
        se !== 0 && se !== 5 || En(t), za !== 0 && (za = 0);
      }
      function Nn(t, n) {
        for (var l = t.suspendedLanes, o = t.pingedLanes, f = t.expirationTimes, p = t.pendingLanes & -62914561; 0 < p; ) {
          var w = 31 - He(p), D = 1 << w, I = f[w];
          I === -1 ? ((D & l) === 0 || (D & o) !== 0) && (f[w] = X(D, n)) : I <= n && (t.expiredLanes |= D), p &= ~D;
        }
        if (n = Bt, l = Tt, l = Y(
          t,
          t === n ? l : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== Sa
        ), o = t.callbackNode, l === 0 || t === n && (Rt === 2 || Rt === 9) || t.cancelPendingCommit !== null)
          return o !== null && o !== null && Ao(o), t.callbackNode = null, t.callbackPriority = 0;
        if ((l & 3) === 0 || E(t, l)) {
          if (n = l & -l, n === t.callbackPriority) return n;
          switch (o !== null && Ao(o), O(l)) {
            case 2:
            case 8:
              l = gb;
              break;
            case 32:
              l = Oo;
              break;
            case 268435456:
              l = bb;
              break;
            default:
              l = Oo;
          }
          return o = Rr.bind(null, t), l = fs(l, o), t.callbackPriority = n, t.callbackNode = l, n;
        }
        return o !== null && o !== null && Ao(o), t.callbackPriority = 2, t.callbackNode = null, 2;
      }
      function Rr(t, n) {
        if (se !== 0 && se !== 5)
          return t.callbackNode = null, t.callbackPriority = 0, null;
        var l = t.callbackNode;
        if (Kl() && t.callbackNode !== l)
          return null;
        var o = Tt;
        return o = Y(
          t,
          t === Bt ? o : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== Sa
        ), o === 0 ? null : (Gd(t, o, n), Nn(t, Me()), t.callbackNode != null && t.callbackNode === l ? Rr.bind(null, t) : null);
      }
      function Dr(t, n) {
        if (Kl()) return null;
        Gd(t, n, !0);
      }
      function vi() {
        l0 ? r0(function() {
          (Nt & 6) !== 0 ? fs(
            qf,
            Ar
          ) : Or();
        }) : fs(
          qf,
          Ar
        );
      }
      function Cl() {
        if (za === 0) {
          var t = Pa;
          t === 0 && (t = cs, cs <<= 1, (cs & 261888) === 0 && (cs = 256)), za = t;
        }
        return za;
      }
      function yi(t, n) {
        if (Fl === null) {
          var l = Fl = [];
          qo = 0, Pa = Cl(), tl = {
            status: "pending",
            value: void 0,
            then: function(o) {
              l.push(o);
            }
          };
        }
        return qo++, n.then(Br, Br), n;
      }
      function Br() {
        if (--qo === 0 && Fl !== null) {
          tl !== null && (tl.status = "fulfilled");
          var t = Fl;
          Fl = null, Pa = 0, tl = null;
          for (var n = 0; n < t.length; n++) (0, t[n])();
        }
      }
      function xi(t, n) {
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
            o.status = "fulfilled", o.value = n;
            for (var f = 0; f < l.length; f++) (0, l[f])(n);
          },
          function(f) {
            for (o.status = "rejected", o.reason = f, f = 0; f < l.length; f++)
              (0, l[f])(void 0);
          }
        ), o;
      }
      function Ml() {
        var t = Ta.current;
        return t !== null ? t : Bt.pooledCache;
      }
      function Ua(t, n) {
        n === null ? k(Ta, Ta.current) : k(Ta, n.pool);
      }
      function Hr() {
        var t = Ml();
        return t === null ? null : {
          parent: An ? Vt._currentValue : Vt._currentValue2,
          pool: t
        };
      }
      function qa(t, n) {
        if (qe(t, n)) return !0;
        if (typeof t != "object" || t === null || typeof n != "object" || n === null)
          return !1;
        var l = Object.keys(t), o = Object.keys(n);
        if (l.length !== o.length) return !1;
        for (o = 0; o < l.length; o++) {
          var f = l[o];
          if (!xb.call(n, f) || !qe(t[f], n[f]))
            return !1;
        }
        return !0;
      }
      function jl(t) {
        return t = t.status, t === "fulfilled" || t === "rejected";
      }
      function st(t, n, l) {
        switch (l = t[l], l === void 0 ? t.push(n) : l !== n && (n.then(Oe, Oe), n = l), n.status) {
          case "fulfilled":
            return n.value;
          case "rejected":
            throw t = n.reason, Gt(t), t;
          default:
            if (typeof n.status == "string") n.then(Oe, Oe);
            else {
              if (t = Bt, t !== null && 100 < t.shellSuspendCounter)
                throw Error(i(482));
              t = n, t.status = "pending", t.then(
                function(o) {
                  if (n.status === "pending") {
                    var f = n;
                    f.status = "fulfilled", f.value = o;
                  }
                },
                function(o) {
                  if (n.status === "pending") {
                    var f = n;
                    f.status = "rejected", f.reason = o;
                  }
                }
              );
            }
            switch (n.status) {
              case "fulfilled":
                return n.value;
              case "rejected":
                throw t = n.reason, Gt(t), t;
            }
            throw Ca = n, el;
        }
      }
      function bt(t) {
        try {
          var n = t._init;
          return n(t._payload);
        } catch (l) {
          throw l !== null && typeof l == "object" && typeof l.then == "function" ? (Ca = l, el) : l;
        }
      }
      function kt() {
        if (Ca === null) throw Error(i(459));
        var t = Ca;
        return Ca = null, t;
      }
      function Gt(t) {
        if (t === el || t === vs)
          throw Error(i(483));
      }
      function nn(t) {
        var n = Wl;
        return Wl += 1, nl === null && (nl = []), st(nl, t, n);
      }
      function Yt(t, n) {
        n = n.props.ref, t.ref = n !== void 0 ? n : null;
      }
      function hn(t, n) {
        throw n.$$typeof === Bg ? Error(i(525)) : (t = Object.prototype.toString.call(n), Error(
          i(
            31,
            t === "[object Object]" ? "object with keys {" + Object.keys(n).join(", ") + "}" : t
          )
        ));
      }
      function fu(t) {
        function n(Z, Q) {
          if (t) {
            var F = Z.deletions;
            F === null ? (Z.deletions = [Q], Z.flags |= 16) : F.push(Q);
          }
        }
        function l(Z, Q) {
          if (!t) return null;
          for (; Q !== null; )
            n(Z, Q), Q = Q.sibling;
          return null;
        }
        function o(Z) {
          for (var Q = /* @__PURE__ */ new Map(); Z !== null; )
            Z.key !== null ? Q.set(Z.key, Z) : Q.set(Z.index, Z), Z = Z.sibling;
          return Q;
        }
        function f(Z, Q) {
          return Z = jn(Z, Q), Z.index = 0, Z.sibling = null, Z;
        }
        function p(Z, Q, F) {
          return Z.index = F, t ? (F = Z.alternate, F !== null ? (F = F.index, F < Q ? (Z.flags |= 67108866, Q) : F) : (Z.flags |= 67108866, Q)) : (Z.flags |= 1048576, Q);
        }
        function w(Z) {
          return t && Z.alternate === null && (Z.flags |= 67108866), Z;
        }
        function D(Z, Q, F, at) {
          return Q === null || Q.tag !== 6 ? (Q = go(F, Z.mode, at), Q.return = Z, Q) : (Q = f(Q, F), Q.return = Z, Q);
        }
        function I(Z, Q, F, at) {
          var pt = F.type;
          return pt === Qa ? lt(
            Z,
            Q,
            F.props.children,
            at,
            F.key
          ) : Q !== null && (Q.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === In && bt(pt) === Q.type) ? (Q = f(Q, F.props), Yt(Q, F), Q.return = Z, Q) : (Q = rs(
            F.type,
            F.key,
            F.props,
            null,
            Z.mode,
            at
          ), Yt(Q, F), Q.return = Z, Q);
        }
        function tt(Z, Q, F, at) {
          return Q === null || Q.tag !== 4 || Q.stateNode.containerInfo !== F.containerInfo || Q.stateNode.implementation !== F.implementation ? (Q = bo(F, Z.mode, at), Q.return = Z, Q) : (Q = f(Q, F.children || []), Q.return = Z, Q);
        }
        function lt(Z, Q, F, at, pt) {
          return Q === null || Q.tag !== 7 ? (Q = ka(
            F,
            Z.mode,
            at,
            pt
          ), Q.return = Z, Q) : (Q = f(Q, F), Q.return = Z, Q);
        }
        function nt(Z, Q, F) {
          if (typeof Q == "string" && Q !== "" || typeof Q == "number" || typeof Q == "bigint")
            return Q = go(
              "" + Q,
              Z.mode,
              F
            ), Q.return = Z, Q;
          if (typeof Q == "object" && Q !== null) {
            switch (Q.$$typeof) {
              case ss:
                return F = rs(
                  Q.type,
                  Q.key,
                  Q.props,
                  null,
                  Z.mode,
                  F
                ), Yt(F, Q), F.return = Z, F;
              case Va:
                return Q = bo(
                  Q,
                  Z.mode,
                  F
                ), Q.return = Z, Q;
              case In:
                return Q = bt(Q), nt(Z, Q, F);
            }
            if (is(Q) || v(Q))
              return Q = ka(
                Q,
                Z.mode,
                F,
                null
              ), Q.return = Z, Q;
            if (typeof Q.then == "function")
              return nt(Z, nn(Q), F);
            if (Q.$$typeof === Wn)
              return nt(
                Z,
                va(Z, Q),
                F
              );
            hn(Z, Q);
          }
          return null;
        }
        function it(Z, Q, F, at) {
          var pt = Q !== null ? Q.key : null;
          if (typeof F == "string" && F !== "" || typeof F == "number" || typeof F == "bigint")
            return pt !== null ? null : D(Z, Q, "" + F, at);
          if (typeof F == "object" && F !== null) {
            switch (F.$$typeof) {
              case ss:
                return F.key === pt ? I(Z, Q, F, at) : null;
              case Va:
                return F.key === pt ? tt(Z, Q, F, at) : null;
              case In:
                return F = bt(F), it(Z, Q, F, at);
            }
            if (is(F) || v(F))
              return pt !== null ? null : lt(Z, Q, F, at, null);
            if (typeof F.then == "function")
              return it(
                Z,
                Q,
                nn(F),
                at
              );
            if (F.$$typeof === Wn)
              return it(
                Z,
                Q,
                va(Z, F),
                at
              );
            hn(Z, F);
          }
          return null;
        }
        function wt(Z, Q, F, at, pt) {
          if (typeof at == "string" && at !== "" || typeof at == "number" || typeof at == "bigint")
            return Z = Z.get(F) || null, D(Q, Z, "" + at, pt);
          if (typeof at == "object" && at !== null) {
            switch (at.$$typeof) {
              case ss:
                return Z = Z.get(
                  at.key === null ? F : at.key
                ) || null, I(Q, Z, at, pt);
              case Va:
                return Z = Z.get(
                  at.key === null ? F : at.key
                ) || null, tt(Q, Z, at, pt);
              case In:
                return at = bt(at), wt(
                  Z,
                  Q,
                  F,
                  at,
                  pt
                );
            }
            if (is(at) || v(at))
              return Z = Z.get(F) || null, lt(Q, Z, at, pt, null);
            if (typeof at.then == "function")
              return wt(
                Z,
                Q,
                F,
                nn(at),
                pt
              );
            if (at.$$typeof === Wn)
              return wt(
                Z,
                Q,
                F,
                va(Q, at),
                pt
              );
            hn(Q, at);
          }
          return null;
        }
        function he(Z, Q, F, at) {
          for (var pt = null, Qt = null, gt = Q, At = Q = 0, de = null; gt !== null && At < F.length; At++) {
            gt.index > At ? (de = gt, gt = null) : de = gt.sibling;
            var Ot = it(
              Z,
              gt,
              F[At],
              at
            );
            if (Ot === null) {
              gt === null && (gt = de);
              break;
            }
            t && gt && Ot.alternate === null && n(Z, gt), Q = p(Ot, Q, At), Qt === null ? pt = Ot : Qt.sibling = Ot, Qt = Ot, gt = de;
          }
          if (At === F.length)
            return l(Z, gt), Mt && $(Z, At), pt;
          if (gt === null) {
            for (; At < F.length; At++)
              gt = nt(Z, F[At], at), gt !== null && (Q = p(
                gt,
                Q,
                At
              ), Qt === null ? pt = gt : Qt.sibling = gt, Qt = gt);
            return Mt && $(Z, At), pt;
          }
          for (gt = o(gt); At < F.length; At++)
            de = wt(
              gt,
              Z,
              At,
              F[At],
              at
            ), de !== null && (t && de.alternate !== null && gt.delete(
              de.key === null ? At : de.key
            ), Q = p(
              de,
              Q,
              At
            ), Qt === null ? pt = de : Qt.sibling = de, Qt = de);
          return t && gt.forEach(function(ia) {
            return n(Z, ia);
          }), Mt && $(Z, At), pt;
        }
        function lr(Z, Q, F, at) {
          if (F == null) throw Error(i(151));
          for (var pt = null, Qt = null, gt = Q, At = Q = 0, de = null, Ot = F.next(); gt !== null && !Ot.done; At++, Ot = F.next()) {
            gt.index > At ? (de = gt, gt = null) : de = gt.sibling;
            var ia = it(Z, gt, Ot.value, at);
            if (ia === null) {
              gt === null && (gt = de);
              break;
            }
            t && gt && ia.alternate === null && n(Z, gt), Q = p(ia, Q, At), Qt === null ? pt = ia : Qt.sibling = ia, Qt = ia, gt = de;
          }
          if (Ot.done)
            return l(Z, gt), Mt && $(Z, At), pt;
          if (gt === null) {
            for (; !Ot.done; At++, Ot = F.next())
              Ot = nt(Z, Ot.value, at), Ot !== null && (Q = p(
                Ot,
                Q,
                At
              ), Qt === null ? pt = Ot : Qt.sibling = Ot, Qt = Ot);
            return Mt && $(Z, At), pt;
          }
          for (gt = o(gt); !Ot.done; At++, Ot = F.next())
            Ot = wt(
              gt,
              Z,
              At,
              Ot.value,
              at
            ), Ot !== null && (t && Ot.alternate !== null && gt.delete(Ot.key === null ? At : Ot.key), Q = p(Ot, Q, At), Qt === null ? pt = Ot : Qt.sibling = Ot, Qt = Ot);
          return t && gt.forEach(function(zb) {
            return n(Z, zb);
          }), Mt && $(Z, At), pt;
        }
        function Oa(Z, Q, F, at) {
          if (typeof F == "object" && F !== null && F.type === Qa && F.key === null && (F = F.props.children), typeof F == "object" && F !== null) {
            switch (F.$$typeof) {
              case ss:
                t: {
                  for (var pt = F.key; Q !== null; ) {
                    if (Q.key === pt) {
                      if (pt = F.type, pt === Qa) {
                        if (Q.tag === 7) {
                          l(
                            Z,
                            Q.sibling
                          ), at = f(
                            Q,
                            F.props.children
                          ), at.return = Z, Z = at;
                          break t;
                        }
                      } else if (Q.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === In && bt(pt) === Q.type) {
                        l(
                          Z,
                          Q.sibling
                        ), at = f(Q, F.props), Yt(at, F), at.return = Z, Z = at;
                        break t;
                      }
                      l(Z, Q);
                      break;
                    } else n(Z, Q);
                    Q = Q.sibling;
                  }
                  F.type === Qa ? (at = ka(
                    F.props.children,
                    Z.mode,
                    at,
                    F.key
                  ), at.return = Z, Z = at) : (at = rs(
                    F.type,
                    F.key,
                    F.props,
                    null,
                    Z.mode,
                    at
                  ), Yt(at, F), at.return = Z, Z = at);
                }
                return w(Z);
              case Va:
                t: {
                  for (pt = F.key; Q !== null; ) {
                    if (Q.key === pt)
                      if (Q.tag === 4 && Q.stateNode.containerInfo === F.containerInfo && Q.stateNode.implementation === F.implementation) {
                        l(
                          Z,
                          Q.sibling
                        ), at = f(
                          Q,
                          F.children || []
                        ), at.return = Z, Z = at;
                        break t;
                      } else {
                        l(Z, Q);
                        break;
                      }
                    else n(Z, Q);
                    Q = Q.sibling;
                  }
                  at = bo(F, Z.mode, at), at.return = Z, Z = at;
                }
                return w(Z);
              case In:
                return F = bt(F), Oa(
                  Z,
                  Q,
                  F,
                  at
                );
            }
            if (is(F))
              return he(
                Z,
                Q,
                F,
                at
              );
            if (v(F)) {
              if (pt = v(F), typeof pt != "function")
                throw Error(i(150));
              return F = pt.call(F), lr(
                Z,
                Q,
                F,
                at
              );
            }
            if (typeof F.then == "function")
              return Oa(
                Z,
                Q,
                nn(F),
                at
              );
            if (F.$$typeof === Wn)
              return Oa(
                Z,
                Q,
                va(Z, F),
                at
              );
            hn(Z, F);
          }
          return typeof F == "string" && F !== "" || typeof F == "number" || typeof F == "bigint" ? (F = "" + F, Q !== null && Q.tag === 6 ? (l(Z, Q.sibling), at = f(Q, F), at.return = Z, Z = at) : (l(Z, Q), at = go(F, Z.mode, at), at.return = Z, Z = at), w(Z)) : l(Z, Q);
        }
        return function(Z, Q, F, at) {
          try {
            Wl = 0;
            var pt = Oa(
              Z,
              Q,
              F,
              at
            );
            return nl = null, pt;
          } catch (gt) {
            if (gt === el || gt === vs) throw gt;
            var Qt = r(29, gt, null, Z.mode);
            return Qt.lanes = at, Qt.return = Z, Qt;
          } finally {
          }
        };
      }
      function Ur() {
        for (var t = al, n = Go = al = 0; n < t; ) {
          var l = $e[n];
          $e[n++] = null;
          var o = $e[n];
          $e[n++] = null;
          var f = $e[n];
          $e[n++] = null;
          var p = $e[n];
          if ($e[n++] = null, o !== null && f !== null) {
            var w = o.pending;
            w === null ? f.next = f : (f.next = w.next, w.next = f), o.pending = f;
          }
          p !== 0 && mu(l, f, p);
        }
      }
      function qr(t, n, l, o) {
        $e[al++] = t, $e[al++] = n, $e[al++] = l, $e[al++] = o, Go |= o, t.lanes |= o, t = t.alternate, t !== null && (t.lanes |= o);
      }
      function wi(t, n, l, o) {
        return qr(t, n, l, o), Lr(t);
      }
      function ya(t, n) {
        return qr(t, null, null, n), Lr(t);
      }
      function mu(t, n, l) {
        t.lanes |= l;
        var o = t.alternate;
        o !== null && (o.lanes |= l);
        for (var f = !1, p = t.return; p !== null; )
          p.childLanes |= l, o = p.alternate, o !== null && (o.childLanes |= l), p.tag === 22 && (t = p.stateNode, t === null || t._visibility & 1 || (f = !0)), t = p, p = p.return;
        return t.tag === 3 ? (p = t.stateNode, f && n !== null && (f = 31 - He(l), t = p.hiddenUpdates, o = t[f], o === null ? t[f] = [n] : o.push(n), n.lane = l | 536870912), p) : null;
      }
      function Lr(t) {
        if (50 < ar)
          throw ar = 0, Po = null, Error(i(185));
        for (var n = t.return; n !== null; )
          t = n, n = t.return;
        return t.tag === 3 ? t.stateNode : null;
      }
      function _i(t) {
        t.updateQueue = {
          baseState: t.memoizedState,
          firstBaseUpdate: null,
          lastBaseUpdate: null,
          shared: { pending: null, lanes: 0, hiddenCallbacks: null },
          callbacks: null
        };
      }
      function ki(t, n) {
        t = t.updateQueue, n.updateQueue === t && (n.updateQueue = {
          baseState: t.baseState,
          firstBaseUpdate: t.firstBaseUpdate,
          lastBaseUpdate: t.lastBaseUpdate,
          shared: t.shared,
          callbacks: null
        });
      }
      function Qn(t) {
        return { lane: t, tag: 0, payload: null, callback: null, next: null };
      }
      function Xn(t, n, l) {
        var o = t.updateQueue;
        if (o === null) return null;
        if (o = o.shared, (Nt & 2) !== 0) {
          var f = o.pending;
          return f === null ? n.next = n : (n.next = f.next, f.next = n), o.pending = n, n = Lr(t), mu(t, null, l), n;
        }
        return qr(t, o, n, l), Lr(t);
      }
      function Al(t, n, l) {
        if (n = n.updateQueue, n !== null && (n = n.shared, (l & 4194048) !== 0)) {
          var o = n.lanes;
          o &= t.pendingLanes, l |= o, n.lanes = l, N(t, l);
        }
      }
      function Si(t, n) {
        var l = t.updateQueue, o = t.alternate;
        if (o !== null && (o = o.updateQueue, l === o)) {
          var f = null, p = null;
          if (l = l.firstBaseUpdate, l !== null) {
            do {
              var w = {
                lane: l.lane,
                tag: l.tag,
                payload: l.payload,
                callback: null,
                next: null
              };
              p === null ? f = p = w : p = p.next = w, l = l.next;
            } while (l !== null);
            p === null ? f = p = n : p = p.next = n;
          } else f = p = n;
          l = {
            baseState: o.baseState,
            firstBaseUpdate: f,
            lastBaseUpdate: p,
            shared: o.shared,
            callbacks: o.callbacks
          }, t.updateQueue = l;
          return;
        }
        t = l.lastBaseUpdate, t === null ? l.firstBaseUpdate = n : t.next = n, l.lastBaseUpdate = n;
      }
      function Ol() {
        if (Yo) {
          var t = tl;
          if (t !== null) throw t;
        }
      }
      function Rl(t, n, l, o) {
        Yo = !1;
        var f = t.updateQueue;
        na = !1;
        var p = f.firstBaseUpdate, w = f.lastBaseUpdate, D = f.shared.pending;
        if (D !== null) {
          f.shared.pending = null;
          var I = D, tt = I.next;
          I.next = null, w === null ? p = tt : w.next = tt, w = I;
          var lt = t.alternate;
          lt !== null && (lt = lt.updateQueue, D = lt.lastBaseUpdate, D !== w && (D === null ? lt.firstBaseUpdate = tt : D.next = tt, lt.lastBaseUpdate = I));
        }
        if (p !== null) {
          var nt = f.baseState;
          w = 0, lt = tt = I = null, D = p;
          do {
            var it = D.lane & -536870913, wt = it !== D.lane;
            if (wt ? (Tt & it) === it : (o & it) === it) {
              it !== 0 && it === Pa && (Yo = !0), lt !== null && (lt = lt.next = {
                lane: 0,
                tag: D.tag,
                payload: D.payload,
                callback: null,
                next: null
              });
              t: {
                var he = t, lr = D;
                it = n;
                var Oa = l;
                switch (lr.tag) {
                  case 1:
                    if (he = lr.payload, typeof he == "function") {
                      nt = he.call(
                        Oa,
                        nt,
                        it
                      );
                      break t;
                    }
                    nt = he;
                    break t;
                  case 3:
                    he.flags = he.flags & -65537 | 128;
                  case 0:
                    if (he = lr.payload, it = typeof he == "function" ? he.call(Oa, nt, it) : he, it == null) break t;
                    nt = yo({}, nt, it);
                    break t;
                  case 2:
                    na = !0;
                }
              }
              it = D.callback, it !== null && (t.flags |= 64, wt && (t.flags |= 8192), wt = f.callbacks, wt === null ? f.callbacks = [it] : wt.push(it));
            } else
              wt = {
                lane: it,
                tag: D.tag,
                payload: D.payload,
                callback: D.callback,
                next: null
              }, lt === null ? (tt = lt = wt, I = nt) : lt = lt.next = wt, w |= it;
            if (D = D.next, D === null) {
              if (D = f.shared.pending, D === null)
                break;
              wt = D, D = wt.next, wt.next = null, f.lastBaseUpdate = wt, f.shared.pending = null;
            }
          } while (!0);
          lt === null && (I = nt), f.baseState = I, f.firstBaseUpdate = tt, f.lastBaseUpdate = lt, p === null && (f.shared.lanes = 0), la |= w, t.lanes = w, t.memoizedState = nt;
        }
      }
      function pu(t, n) {
        if (typeof t != "function")
          throw Error(i(191, t));
        t.call(n);
      }
      function hu(t, n) {
        var l = t.callbacks;
        if (l !== null)
          for (t.callbacks = null, t = 0; t < l.length; t++)
            pu(l[t], n);
      }
      function gu(t, n) {
        t = Hn, k(xs, t), k(ll, n), Hn = t | n.baseLanes;
      }
      function Ei() {
        k(xs, Hn), k(ll, ll.current);
      }
      function Ni() {
        Hn = xs.current, y(ll), y(xs);
      }
      function Zn(t) {
        var n = t.alternate;
        k(It, It.current & 1), k(Le, t), Fe === null && (n === null || ll.current !== null || n.memoizedState !== null) && (Fe = t);
      }
      function zi(t) {
        k(It, It.current), k(Le, t), Fe === null && (Fe = t);
      }
      function bu(t) {
        t.tag === 22 ? (k(It, It.current), k(Le, t), Fe === null && (Fe = t)) : Jn();
      }
      function Jn() {
        k(It, It.current), k(Le, Le.current);
      }
      function Re(t) {
        y(Le), Fe === t && (Fe = null), y(It);
      }
      function Gr(t) {
        for (var n = t; n !== null; ) {
          if (n.tag === 13) {
            var l = n.memoizedState;
            if (l !== null && (l = l.dehydrated, l === null || To(l) || Co(l)))
              return n;
          } else if (n.tag === 19 && (n.memoizedProps.revealOrder === "forwards" || n.memoizedProps.revealOrder === "backwards" || n.memoizedProps.revealOrder === "unstable_legacy-backwards" || n.memoizedProps.revealOrder === "together")) {
            if ((n.flags & 128) !== 0) return n;
          } else if (n.child !== null) {
            n.child.return = n, n = n.child;
            continue;
          }
          if (n === t) break;
          for (; n.sibling === null; ) {
            if (n.return === null || n.return === t) return null;
            n = n.return;
          }
          n.sibling.return = n.return, n = n.sibling;
        }
        return null;
      }
      function $t() {
        throw Error(i(321));
      }
      function Ti(t, n) {
        if (n === null) return !1;
        for (var l = 0; l < n.length && l < t.length; l++)
          if (!qe(t[l], n[l])) return !1;
        return !0;
      }
      function Ci(t, n, l, o, f, p) {
        return Dn = p, _t = n, n.memoizedState = null, n.updateQueue = null, n.lanes = 0, mt.H = t === null || t.memoizedState === null ? Qf : Ko, ja = !1, p = l(o, f), ja = !1, rl && (p = yu(
          n,
          l,
          o,
          f
        )), vu(t), p;
      }
      function vu(t) {
        mt.H = Pl;
        var n = Dt !== null && Dt.next !== null;
        if (Dn = 0, te = Dt = _t = null, ws = !1, Il = 0, sl = null, n) throw Error(i(300));
        t === null || ee || (t = t.dependencies, t !== null && Kn(t) && (ee = !0));
      }
      function yu(t, n, l, o) {
        _t = t;
        var f = 0;
        do {
          if (rl && (sl = null), Il = 0, rl = !1, 25 <= f) throw Error(i(301));
          if (f += 1, te = Dt = null, t.updateQueue != null) {
            var p = t.updateQueue;
            p.lastEffect = null, p.events = null, p.stores = null, p.memoCache != null && (p.memoCache.index = 0);
          }
          mt.H = Xf, p = n(l, o);
        } while (rl);
        return p;
      }
      function fg() {
        var t = mt.H, n = t.useState()[0];
        return n = typeof n.then == "function" ? Dl(n) : n, t = t.useState()[0], (Dt !== null ? Dt.memoizedState : null) !== t && (_t.flags |= 1024), n;
      }
      function Mi() {
        var t = _s !== 0;
        return _s = 0, t;
      }
      function ji(t, n, l) {
        n.updateQueue = t.updateQueue, n.flags &= -2053, t.lanes &= ~l;
      }
      function Ai(t) {
        if (ws) {
          for (t = t.memoizedState; t !== null; ) {
            var n = t.queue;
            n !== null && (n.pending = null), t = t.next;
          }
          ws = !1;
        }
        Dn = 0, te = Dt = _t = null, rl = !1, Il = _s = 0, sl = null;
      }
      function ke() {
        var t = {
          memoizedState: null,
          baseState: null,
          baseQueue: null,
          queue: null,
          next: null
        };
        return te === null ? _t.memoizedState = te = t : te = te.next = t, te;
      }
      function Wt() {
        if (Dt === null) {
          var t = _t.alternate;
          t = t !== null ? t.memoizedState : null;
        } else t = Dt.next;
        var n = te === null ? _t.memoizedState : te.next;
        if (n !== null)
          te = n, Dt = t;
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
      function Yr() {
        return { lastEffect: null, events: null, stores: null, memoCache: null };
      }
      function Dl(t) {
        var n = Il;
        return Il += 1, sl === null && (sl = []), t = st(sl, t, n), n = _t, (te === null ? n.memoizedState : te.next) === null && (n = n.alternate, mt.H = n === null || n.memoizedState === null ? Qf : Ko), t;
      }
      function Kr(t) {
        if (t !== null && typeof t == "object") {
          if (typeof t.then == "function") return Dl(t);
          if (t.$$typeof === Wn) return le(t);
        }
        throw Error(i(438, String(t)));
      }
      function Oi(t) {
        var n = null, l = _t.updateQueue;
        if (l !== null && (n = l.memoCache), n == null) {
          var o = _t.alternate;
          o !== null && (o = o.updateQueue, o !== null && (o = o.memoCache, o != null && (n = {
            data: o.data.map(function(f) {
              return f.slice();
            }),
            index: 0
          })));
        }
        if (n == null && (n = { data: [], index: 0 }), l === null && (l = Yr(), _t.updateQueue = l), l.memoCache = n, l = n.data[n.index], l === void 0)
          for (l = n.data[n.index] = Array(t), o = 0; o < t; o++)
            l[o] = Hg;
        return n.index++, l;
      }
      function zn(t, n) {
        return typeof n == "function" ? n(t) : n;
      }
      function Vr(t) {
        var n = Wt();
        return Ri(n, Dt, t);
      }
      function Ri(t, n, l) {
        var o = t.queue;
        if (o === null) throw Error(i(311));
        o.lastRenderedReducer = l;
        var f = t.baseQueue, p = o.pending;
        if (p !== null) {
          if (f !== null) {
            var w = f.next;
            f.next = p.next, p.next = w;
          }
          n.baseQueue = f = p, o.pending = null;
        }
        if (p = t.baseState, f === null) t.memoizedState = p;
        else {
          n = f.next;
          var D = w = null, I = null, tt = n, lt = !1;
          do {
            var nt = tt.lane & -536870913;
            if (nt !== tt.lane ? (Tt & nt) === nt : (Dn & nt) === nt) {
              var it = tt.revertLane;
              if (it === 0)
                I !== null && (I = I.next = {
                  lane: 0,
                  revertLane: 0,
                  gesture: null,
                  action: tt.action,
                  hasEagerState: tt.hasEagerState,
                  eagerState: tt.eagerState,
                  next: null
                }), nt === Pa && (lt = !0);
              else if ((Dn & it) === it) {
                tt = tt.next, it === Pa && (lt = !0);
                continue;
              } else
                nt = {
                  lane: 0,
                  revertLane: tt.revertLane,
                  gesture: null,
                  action: tt.action,
                  hasEagerState: tt.hasEagerState,
                  eagerState: tt.eagerState,
                  next: null
                }, I === null ? (D = I = nt, w = p) : I = I.next = nt, _t.lanes |= it, la |= it;
              nt = tt.action, ja && l(p, nt), p = tt.hasEagerState ? tt.eagerState : l(p, nt);
            } else
              it = {
                lane: nt,
                revertLane: tt.revertLane,
                gesture: tt.gesture,
                action: tt.action,
                hasEagerState: tt.hasEagerState,
                eagerState: tt.eagerState,
                next: null
              }, I === null ? (D = I = it, w = p) : I = I.next = it, _t.lanes |= nt, la |= nt;
            tt = tt.next;
          } while (tt !== null && tt !== n);
          if (I === null ? w = p : I.next = D, !qe(p, t.memoizedState) && (ee = !0, lt && (l = tl, l !== null)))
            throw l;
          t.memoizedState = p, t.baseState = w, t.baseQueue = I, o.lastRenderedState = p;
        }
        return f === null && (o.lanes = 0), [t.memoizedState, o.dispatch];
      }
      function Di(t) {
        var n = Wt(), l = n.queue;
        if (l === null) throw Error(i(311));
        l.lastRenderedReducer = t;
        var o = l.dispatch, f = l.pending, p = n.memoizedState;
        if (f !== null) {
          l.pending = null;
          var w = f = f.next;
          do
            p = t(p, w.action), w = w.next;
          while (w !== f);
          qe(p, n.memoizedState) || (ee = !0), n.memoizedState = p, n.baseQueue === null && (n.baseState = p), l.lastRenderedState = p;
        }
        return [p, o];
      }
      function xu(t, n, l) {
        var o = _t, f = Wt(), p = Mt;
        if (p) {
          if (l === void 0)
            throw Error(i(407));
          l = l();
        } else l = n();
        var w = !qe(
          (Dt || f).memoizedState,
          l
        );
        if (w && (f.memoizedState = l, ee = !0), f = f.queue, Ui(ku.bind(null, o, f, t), [
          t
        ]), f.getSnapshot !== n || w || te !== null && te.memoizedState.tag & 1) {
          if (o.flags |= 2048, La(
            9,
            { destroy: void 0 },
            _u.bind(
              null,
              o,
              f,
              l,
              n
            ),
            null
          ), Bt === null) throw Error(i(349));
          p || (Dn & 127) !== 0 || wu(o, n, l);
        }
        return l;
      }
      function wu(t, n, l) {
        t.flags |= 16384, t = { getSnapshot: n, value: l }, n = _t.updateQueue, n === null ? (n = Yr(), _t.updateQueue = n, n.stores = [t]) : (l = n.stores, l === null ? n.stores = [t] : l.push(t));
      }
      function _u(t, n, l, o) {
        n.value = l, n.getSnapshot = o, Su(n) && Eu(t);
      }
      function ku(t, n, l) {
        return l(function() {
          Su(n) && Eu(t);
        });
      }
      function Su(t) {
        var n = t.getSnapshot;
        t = t.value;
        try {
          var l = n();
          return !qe(t, l);
        } catch {
          return !0;
        }
      }
      function Eu(t) {
        var n = ya(t, 2);
        n !== null && Ce(n, t, 2);
      }
      function Bi(t) {
        var n = ke();
        if (typeof t == "function") {
          var l = t;
          if (t = l(), ja) {
            H(!0);
            try {
              l();
            } finally {
              H(!1);
            }
          }
        }
        return n.memoizedState = n.baseState = t, n.queue = {
          pending: null,
          lanes: 0,
          dispatch: null,
          lastRenderedReducer: zn,
          lastRenderedState: t
        }, n;
      }
      function Nu(t, n, l, o) {
        return t.baseState = l, Ri(
          t,
          Dt,
          typeof o == "function" ? o : zn
        );
      }
      function mg(t, n, l, o, f) {
        if (Zr(t)) throw Error(i(485));
        if (t = n.action, t !== null) {
          var p = {
            payload: f,
            action: t,
            next: null,
            isTransition: !0,
            status: "pending",
            value: null,
            reason: null,
            listeners: [],
            then: function(w) {
              p.listeners.push(w);
            }
          };
          mt.T !== null ? l(!0) : p.isTransition = !1, o(p), l = n.pending, l === null ? (p.next = n.pending = p, zu(n, p)) : (p.next = l.next, n.pending = l.next = p);
        }
      }
      function zu(t, n) {
        var l = n.action, o = n.payload, f = t.state;
        if (n.isTransition) {
          var p = mt.T, w = {};
          mt.T = w;
          try {
            var D = l(f, o), I = mt.S;
            I !== null && I(w, D), Tu(t, n, D);
          } catch (tt) {
            Hi(t, n, tt);
          } finally {
            p !== null && w.types !== null && (p.types = w.types), mt.T = p;
          }
        } else
          try {
            p = l(f, o), Tu(t, n, p);
          } catch (tt) {
            Hi(t, n, tt);
          }
      }
      function Tu(t, n, l) {
        l !== null && typeof l == "object" && typeof l.then == "function" ? l.then(
          function(o) {
            Cu(t, n, o);
          },
          function(o) {
            return Hi(t, n, o);
          }
        ) : Cu(t, n, l);
      }
      function Cu(t, n, l) {
        n.status = "fulfilled", n.value = l, Mu(n), t.state = l, n = t.pending, n !== null && (l = n.next, l === n ? t.pending = null : (l = l.next, n.next = l, zu(t, l)));
      }
      function Hi(t, n, l) {
        var o = t.pending;
        if (t.pending = null, o !== null) {
          o = o.next;
          do
            n.status = "rejected", n.reason = l, Mu(n), n = n.next;
          while (n !== o);
        }
        t.action = null;
      }
      function Mu(t) {
        t = t.listeners;
        for (var n = 0; n < t.length; n++) (0, t[n])();
      }
      function ju(t, n) {
        return n;
      }
      function Au(t, n) {
        if (Mt) {
          var l = Bt.formState;
          if (l !== null) {
            t: {
              var o = _t;
              if (Mt) {
                if (Kt) {
                  var f = M0(
                    Kt,
                    Je
                  );
                  if (f) {
                    Kt = zf(f), o = j0(f);
                    break t;
                  }
                }
                vt(o);
              }
              o = !1;
            }
            o && (n = l[0]);
          }
        }
        l = ke(), l.memoizedState = l.baseState = n, o = {
          pending: null,
          lanes: 0,
          dispatch: null,
          lastRenderedReducer: ju,
          lastRenderedState: n
        }, l.queue = o, l = Fu.bind(
          null,
          _t,
          o
        ), o.dispatch = l, o = Bi(!1);
        var p = Yi.bind(
          null,
          _t,
          !1,
          o.queue
        );
        return o = ke(), f = {
          state: n,
          dispatch: null,
          action: t,
          pending: null
        }, o.queue = f, l = mg.bind(
          null,
          _t,
          f,
          p,
          l
        ), f.dispatch = l, o.memoizedState = t, [n, l, !1];
      }
      function Ou(t) {
        var n = Wt();
        return Ru(n, Dt, t);
      }
      function Ru(t, n, l) {
        if (n = Ri(
          t,
          n,
          ju
        )[0], t = Vr(zn)[0], typeof n == "object" && n !== null && typeof n.then == "function")
          try {
            var o = Dl(n);
          } catch (w) {
            throw w === el ? vs : w;
          }
        else o = n;
        n = Wt();
        var f = n.queue, p = f.dispatch;
        return l !== n.memoizedState && (_t.flags |= 2048, La(
          9,
          { destroy: void 0 },
          pg.bind(null, f, l),
          null
        )), [o, p, t];
      }
      function pg(t, n) {
        t.action = n;
      }
      function Du(t) {
        var n = Wt(), l = Dt;
        if (l !== null)
          return Ru(n, l, t);
        Wt(), n = n.memoizedState, l = Wt();
        var o = l.queue.dispatch;
        return l.memoizedState = t, [n, o, !1];
      }
      function La(t, n, l, o) {
        return t = { tag: t, create: l, deps: o, inst: n, next: null }, n = _t.updateQueue, n === null && (n = Yr(), _t.updateQueue = n), l = n.lastEffect, l === null ? n.lastEffect = t.next = t : (o = l.next, l.next = t, t.next = o, n.lastEffect = t), t;
      }
      function Bu() {
        return Wt().memoizedState;
      }
      function Qr(t, n, l, o) {
        var f = ke();
        _t.flags |= t, f.memoizedState = La(
          1 | n,
          { destroy: void 0 },
          l,
          o === void 0 ? null : o
        );
      }
      function Xr(t, n, l, o) {
        var f = Wt();
        o = o === void 0 ? null : o;
        var p = f.memoizedState.inst;
        Dt !== null && o !== null && Ti(o, Dt.memoizedState.deps) ? f.memoizedState = La(n, p, l, o) : (_t.flags |= t, f.memoizedState = La(
          1 | n,
          p,
          l,
          o
        ));
      }
      function Hu(t, n) {
        Qr(8390656, 8, t, n);
      }
      function Ui(t, n) {
        Xr(2048, 8, t, n);
      }
      function hg(t) {
        _t.flags |= 4;
        var n = _t.updateQueue;
        if (n === null)
          n = Yr(), _t.updateQueue = n, n.events = [t];
        else {
          var l = n.events;
          l === null ? n.events = [t] : l.push(t);
        }
      }
      function Uu(t) {
        var n = Wt().memoizedState;
        return hg({ ref: n, nextImpl: t }), function() {
          if ((Nt & 2) !== 0)
            throw Error(i(440));
          return n.impl.apply(void 0, arguments);
        };
      }
      function qu(t, n) {
        return Xr(4, 2, t, n);
      }
      function Lu(t, n) {
        return Xr(4, 4, t, n);
      }
      function Gu(t, n) {
        if (typeof n == "function") {
          t = t();
          var l = n(t);
          return function() {
            typeof l == "function" ? l() : n(null);
          };
        }
        if (n != null)
          return t = t(), n.current = t, function() {
            n.current = null;
          };
      }
      function Yu(t, n, l) {
        l = l != null ? l.concat([t]) : null, Xr(
          4,
          4,
          Gu.bind(null, n, t),
          l
        );
      }
      function qi() {
      }
      function Ku(t, n) {
        var l = Wt();
        n = n === void 0 ? null : n;
        var o = l.memoizedState;
        return n !== null && Ti(n, o[1]) ? o[0] : (l.memoizedState = [t, n], t);
      }
      function Vu(t, n) {
        var l = Wt();
        n = n === void 0 ? null : n;
        var o = l.memoizedState;
        if (n !== null && Ti(n, o[1]))
          return o[0];
        if (o = t(), ja) {
          H(!0);
          try {
            t();
          } finally {
            H(!1);
          }
        }
        return l.memoizedState = [o, n], o;
      }
      function Li(t, n, l) {
        return l === void 0 || (Dn & 1073741824) !== 0 && (Tt & 261930) === 0 ? t.memoizedState = n : (t.memoizedState = l, t = Ld(), _t.lanes |= t, la |= t, l);
      }
      function Qu(t, n, l, o) {
        return qe(l, n) ? l : ll.current !== null ? (t = Li(t, l, o), qe(t, n) || (ee = !0), t) : (Dn & 42) === 0 || (Dn & 1073741824) !== 0 && (Tt & 261930) === 0 ? (ee = !0, t.memoizedState = l) : (t = Ld(), _t.lanes |= t, la |= t, n);
      }
      function Xu(t, n, l, o, f) {
        var p = On();
        ce(
          p !== 0 && 8 > p ? p : 8
        );
        var w = mt.T, D = {};
        mt.T = D, Yi(t, !1, n, l);
        try {
          var I = f(), tt = mt.S;
          if (tt !== null && tt(D, I), I !== null && typeof I == "object" && typeof I.then == "function") {
            var lt = xi(
              I,
              o
            );
            Bl(
              t,
              n,
              lt,
              De(t)
            );
          } else
            Bl(
              t,
              n,
              o,
              De(t)
            );
        } catch (nt) {
          Bl(
            t,
            n,
            { then: function() {
            }, status: "rejected", reason: nt },
            De()
          );
        } finally {
          ce(p), w !== null && D.types !== null && (w.types = D.types), mt.T = w;
        }
      }
      function Zu(t) {
        var n = t.memoizedState;
        if (n !== null) return n;
        n = {
          memoizedState: Xa,
          baseState: Xa,
          baseQueue: null,
          queue: {
            pending: null,
            lanes: 0,
            dispatch: null,
            lastRenderedReducer: zn,
            lastRenderedState: Xa
          },
          next: null
        };
        var l = {};
        return n.next = {
          memoizedState: l,
          baseState: l,
          baseQueue: null,
          queue: {
            pending: null,
            lanes: 0,
            dispatch: null,
            lastRenderedReducer: zn,
            lastRenderedState: l
          },
          next: null
        }, t.memoizedState = n, t = t.alternate, t !== null && (t.memoizedState = n), n;
      }
      function Gi() {
        return le(Ea);
      }
      function Ju() {
        return Wt().memoizedState;
      }
      function $u() {
        return Wt().memoizedState;
      }
      function gg(t) {
        for (var n = t.return; n !== null; ) {
          switch (n.tag) {
            case 24:
            case 3:
              var l = De();
              t = Qn(l);
              var o = Xn(n, t, l);
              o !== null && (Ce(o, n, l), Al(o, n, l)), n = { cache: Vn() }, t.payload = n;
              return;
          }
          n = n.return;
        }
      }
      function bg(t, n, l) {
        var o = De();
        l = {
          lane: o,
          revertLane: 0,
          gesture: null,
          action: l,
          hasEagerState: !1,
          eagerState: null,
          next: null
        }, Zr(t) ? Wu(n, l) : (l = wi(t, n, l, o), l !== null && (Ce(l, t, o), Iu(l, n, o)));
      }
      function Fu(t, n, l) {
        var o = De();
        Bl(t, n, l, o);
      }
      function Bl(t, n, l, o) {
        var f = {
          lane: o,
          revertLane: 0,
          gesture: null,
          action: l,
          hasEagerState: !1,
          eagerState: null,
          next: null
        };
        if (Zr(t)) Wu(n, f);
        else {
          var p = t.alternate;
          if (t.lanes === 0 && (p === null || p.lanes === 0) && (p = n.lastRenderedReducer, p !== null))
            try {
              var w = n.lastRenderedState, D = p(w, l);
              if (f.hasEagerState = !0, f.eagerState = D, qe(D, w))
                return qr(t, n, f, 0), Bt === null && Ur(), !1;
            } catch {
            } finally {
            }
          if (l = wi(t, n, f, o), l !== null)
            return Ce(l, t, o), Iu(l, n, o), !0;
        }
        return !1;
      }
      function Yi(t, n, l, o) {
        if (o = {
          lane: 2,
          revertLane: Cl(),
          gesture: null,
          action: o,
          hasEagerState: !1,
          eagerState: null,
          next: null
        }, Zr(t)) {
          if (n) throw Error(i(479));
        } else
          n = wi(
            t,
            l,
            o,
            2
          ), n !== null && Ce(n, t, 2);
      }
      function Zr(t) {
        var n = t.alternate;
        return t === _t || n !== null && n === _t;
      }
      function Wu(t, n) {
        rl = ws = !0;
        var l = t.pending;
        l === null ? n.next = n : (n.next = l.next, l.next = n), t.pending = n;
      }
      function Iu(t, n, l) {
        if ((l & 4194048) !== 0) {
          var o = n.lanes;
          o &= t.pendingLanes, l |= o, n.lanes = l, N(t, l);
        }
      }
      function Ki(t, n, l, o) {
        n = t.memoizedState, l = l(o, n), l = l == null ? n : yo({}, n, l), t.memoizedState = l, t.lanes === 0 && (t.updateQueue.baseState = l);
      }
      function Pu(t, n, l, o, f, p, w) {
        return t = t.stateNode, typeof t.shouldComponentUpdate == "function" ? t.shouldComponentUpdate(o, p, w) : n.prototype && n.prototype.isPureReactComponent ? !qa(l, o) || !qa(f, p) : !0;
      }
      function td(t, n, l, o) {
        t = n.state, typeof n.componentWillReceiveProps == "function" && n.componentWillReceiveProps(l, o), typeof n.UNSAFE_componentWillReceiveProps == "function" && n.UNSAFE_componentWillReceiveProps(l, o), n.state !== t && Vo.enqueueReplaceState(n, n.state, null);
      }
      function xa(t, n) {
        var l = n;
        if ("ref" in n) {
          l = {};
          for (var o in n)
            o !== "ref" && (l[o] = n[o]);
        }
        if (t = t.defaultProps) {
          l === n && (l = yo({}, l));
          for (var f in t)
            l[f] === void 0 && (l[f] = t[f]);
        }
        return l;
      }
      function Jr(t, n) {
        try {
          var l = t.onUncaughtError;
          l(n.value, { componentStack: n.stack });
        } catch (o) {
          setTimeout(function() {
            throw o;
          });
        }
      }
      function ed(t, n, l) {
        try {
          var o = t.onCaughtError;
          o(l.value, {
            componentStack: l.stack,
            errorBoundary: n.tag === 1 ? n.stateNode : null
          });
        } catch (f) {
          setTimeout(function() {
            throw f;
          });
        }
      }
      function Vi(t, n, l) {
        return l = Qn(l), l.tag = 3, l.payload = { element: null }, l.callback = function() {
          Jr(t, n);
        }, l;
      }
      function nd(t) {
        return t = Qn(t), t.tag = 3, t;
      }
      function ad(t, n, l, o) {
        var f = l.type.getDerivedStateFromError;
        if (typeof f == "function") {
          var p = o.value;
          t.payload = function() {
            return f(p);
          }, t.callback = function() {
            ed(n, l, o);
          };
        }
        var w = l.stateNode;
        w !== null && typeof w.componentDidCatch == "function" && (t.callback = function() {
          ed(n, l, o), typeof f != "function" && (ra === null ? ra = /* @__PURE__ */ new Set([this]) : ra.add(this));
          var D = o.stack;
          this.componentDidCatch(o.value, {
            componentStack: D !== null ? D : ""
          });
        });
      }
      function vg(t, n, l, o, f) {
        if (l.flags |= 32768, o !== null && typeof o == "object" && typeof o.then == "function") {
          if (n = l.alternate, n !== null && Yn(
            n,
            l,
            f,
            !0
          ), l = Le.current, l !== null) {
            switch (l.tag) {
              case 31:
              case 13:
                return Fe === null ? as() : l.alternate === null && Ft === 0 && (Ft = 3), l.flags &= -257, l.flags |= 65536, l.lanes = f, o === ys ? l.flags |= 16384 : (n = l.updateQueue, n === null ? l.updateQueue = /* @__PURE__ */ new Set([o]) : n.add(o), po(t, o, f)), !1;
              case 22:
                return l.flags |= 65536, o === ys ? l.flags |= 16384 : (n = l.updateQueue, n === null ? (n = {
                  transitions: null,
                  markerInstances: null,
                  retryQueue: /* @__PURE__ */ new Set([o])
                }, l.updateQueue = n) : (l = n.retryQueue, l === null ? n.retryQueue = /* @__PURE__ */ new Set([o]) : l.add(o)), po(t, o, f)), !1;
            }
            throw Error(i(435, l.tag));
          }
          return po(t, o, f), as(), !1;
        }
        if (Mt)
          return n = Le.current, n !== null ? ((n.flags & 65536) === 0 && (n.flags |= 256), n.flags |= 65536, n.lanes = f, o !== Bo && (t = Error(i(422), { cause: o }), mn(
            W(t, l)
          ))) : (o !== Bo && (n = Error(i(423), {
            cause: o
          }), mn(
            W(n, l)
          )), t = t.current.alternate, t.flags |= 65536, f &= -f, t.lanes |= f, o = W(o, l), f = Vi(
            t.stateNode,
            o,
            f
          ), Si(t, f), Ft !== 4 && (Ft = 2)), !1;
        var p = Error(i(520), { cause: o });
        if (p = W(p, l), er === null ? er = [p] : er.push(p), Ft !== 4 && (Ft = 2), n === null) return !0;
        o = W(o, l), l = n;
        do {
          switch (l.tag) {
            case 3:
              return l.flags |= 65536, t = f & -f, l.lanes |= t, t = Vi(l.stateNode, o, t), Si(l, t), !1;
            case 1:
              if (n = l.type, p = l.stateNode, (l.flags & 128) === 0 && (typeof n.getDerivedStateFromError == "function" || p !== null && typeof p.componentDidCatch == "function" && (ra === null || !ra.has(
                p
              ))))
                return l.flags |= 65536, f &= -f, l.lanes |= f, f = nd(f), ad(
                  f,
                  t,
                  l,
                  o
                ), Si(l, f), !1;
          }
          l = l.return;
        } while (l !== null);
        return !1;
      }
      function fe(t, n, l, o) {
        n.child = t === null ? Vf(n, null, l, o) : Ma(
          n,
          t.child,
          l,
          o
        );
      }
      function ld(t, n, l, o, f) {
        l = l.render;
        var p = n.ref;
        if ("ref" in o) {
          var w = {};
          for (var D in o)
            D !== "ref" && (w[D] = o[D]);
        } else w = o;
        return Sn(n), o = Ci(
          t,
          n,
          l,
          w,
          p,
          f
        ), D = Mi(), t !== null && !ee ? (ji(t, n, f), Tn(t, n, f)) : (Mt && D && G(n), n.flags |= 1, fe(t, n, o, f), n.child);
      }
      function rd(t, n, l, o, f) {
        if (t === null) {
          var p = l.type;
          return typeof p == "function" && !ho(p) && p.defaultProps === void 0 && l.compare === null ? (n.tag = 15, n.type = p, sd(
            t,
            n,
            p,
            o,
            f
          )) : (t = rs(
            l.type,
            null,
            o,
            n,
            n.mode,
            f
          ), t.ref = n.ref, t.return = n, n.child = t);
        }
        if (p = t.child, !Wi(t, f)) {
          var w = p.memoizedProps;
          if (l = l.compare, l = l !== null ? l : qa, l(w, o) && t.ref === n.ref)
            return Tn(
              t,
              n,
              f
            );
        }
        return n.flags |= 1, t = jn(p, o), t.ref = n.ref, t.return = n, n.child = t;
      }
      function sd(t, n, l, o, f) {
        if (t !== null) {
          var p = t.memoizedProps;
          if (qa(p, o) && t.ref === n.ref)
            if (ee = !1, n.pendingProps = o = p, Wi(t, f))
              (t.flags & 131072) !== 0 && (ee = !0);
            else
              return n.lanes = t.lanes, Tn(t, n, f);
        }
        return Qi(
          t,
          n,
          l,
          o,
          f
        );
      }
      function id(t, n, l, o) {
        var f = o.children, p = t !== null ? t.memoizedState : null;
        if (t === null && n.stateNode === null && (n.stateNode = {
          _visibility: 1,
          _pendingMarkers: null,
          _retryCache: null,
          _transitions: null
        }), o.mode === "hidden") {
          if ((n.flags & 128) !== 0) {
            if (p = p !== null ? p.baseLanes | l : l, t !== null) {
              for (o = n.child = t.child, f = 0; o !== null; )
                f = f | o.lanes | o.childLanes, o = o.sibling;
              o = f & ~p;
            } else o = 0, n.child = null;
            return od(
              t,
              n,
              p,
              l,
              o
            );
          }
          if ((l & 536870912) !== 0)
            n.memoizedState = { baseLanes: 0, cachePool: null }, t !== null && Ua(
              n,
              p !== null ? p.cachePool : null
            ), p !== null ? gu(n, p) : Ei(), bu(n);
          else
            return o = n.lanes = 536870912, od(
              t,
              n,
              p !== null ? p.baseLanes | l : l,
              l,
              o
            );
        } else
          p !== null ? (Ua(n, p.cachePool), gu(n, p), Jn(), n.memoizedState = null) : (t !== null && Ua(n, null), Ei(), Jn());
        return fe(t, n, f, l), n.child;
      }
      function Hl(t, n) {
        return t !== null && t.tag === 22 || n.stateNode !== null || (n.stateNode = {
          _visibility: 1,
          _pendingMarkers: null,
          _retryCache: null,
          _transitions: null
        }), n.sibling;
      }
      function od(t, n, l, o, f) {
        var p = Ml();
        return p = p === null ? null : {
          parent: An ? Vt._currentValue : Vt._currentValue2,
          pool: p
        }, n.memoizedState = {
          baseLanes: l,
          cachePool: p
        }, t !== null && Ua(n, null), Ei(), bu(n), t !== null && Yn(t, n, o, !0), n.childLanes = f, null;
      }
      function $r(t, n) {
        return n = Wr(
          { mode: n.mode, children: n.children },
          t.mode
        ), n.ref = t.ref, t.child = n, n.return = t, n;
      }
      function cd(t, n, l) {
        return Ma(n, t.child, null, l), t = $r(
          n,
          n.pendingProps
        ), t.flags |= 2, Re(n), n.memoizedState = null, t;
      }
      function yg(t, n, l) {
        var o = n.pendingProps, f = (n.flags & 128) !== 0;
        if (n.flags &= -129, t === null) {
          if (Mt) {
            if (o.mode === "hidden")
              return t = $r(n, o), n.lanes = 536870912, Hl(null, t);
            if (zi(n), (t = Kt) ? (t = L0(
              t,
              Je
            ), t !== null && (n.memoizedState = {
              dehydrated: t,
              treeContext: Pn !== null ? { id: vn, overflow: yn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = sf(t), l.return = n, n.child = l, pe = n, Kt = null)) : t = null, t === null) throw vt(n);
            return n.lanes = 536870912, null;
          }
          return $r(n, o);
        }
        var p = t.memoizedState;
        if (p !== null) {
          var w = p.dehydrated;
          if (zi(n), f)
            if (n.flags & 256)
              n.flags &= -257, n = cd(
                t,
                n,
                l
              );
            else if (n.memoizedState !== null)
              n.child = t.child, n.flags |= 128, n = null;
            else throw Error(i(558));
          else if (ee || Yn(
            t,
            n,
            l,
            !1
          ), f = (l & t.childLanes) !== 0, ee || f) {
            if (o = Bt, o !== null && (w = R(o, l), w !== 0 && w !== p.retryLane))
              throw p.retryLane = w, ya(t, w), Ce(o, t, w), Qo;
            as(), n = cd(
              t,
              n,
              l
            );
          } else
            t = p.treeContext, xe && (Kt = D0(w), pe = n, Mt = !0, ea = null, Je = !1, t !== null && et(n, t)), n = $r(n, o), n.flags |= 4096;
          return n;
        }
        return t = jn(t.child, {
          mode: o.mode,
          children: o.children
        }), t.ref = n.ref, n.child = t, t.return = n, t;
      }
      function Fr(t, n) {
        var l = n.ref;
        if (l === null)
          t !== null && t.ref !== null && (n.flags |= 4194816);
        else {
          if (typeof l != "function" && typeof l != "object")
            throw Error(i(284));
          (t === null || t.ref !== l) && (n.flags |= 4194816);
        }
      }
      function Qi(t, n, l, o, f) {
        return Sn(n), l = Ci(
          t,
          n,
          l,
          o,
          void 0,
          f
        ), o = Mi(), t !== null && !ee ? (ji(t, n, f), Tn(t, n, f)) : (Mt && o && G(n), n.flags |= 1, fe(t, n, l, f), n.child);
      }
      function ud(t, n, l, o, f, p) {
        return Sn(n), n.updateQueue = null, l = yu(
          n,
          o,
          l,
          f
        ), vu(t), o = Mi(), t !== null && !ee ? (ji(t, n, p), Tn(t, n, p)) : (Mt && o && G(n), n.flags |= 1, fe(t, n, l, p), n.child);
      }
      function dd(t, n, l, o, f) {
        if (Sn(n), n.stateNode === null) {
          var p = $a, w = l.contextType;
          typeof w == "object" && w !== null && (p = le(w)), p = new l(o, p), n.memoizedState = p.state !== null && p.state !== void 0 ? p.state : null, p.updater = Vo, n.stateNode = p, p._reactInternals = n, p = n.stateNode, p.props = o, p.state = n.memoizedState, p.refs = {}, _i(n), w = l.contextType, p.context = typeof w == "object" && w !== null ? le(w) : $a, p.state = n.memoizedState, w = l.getDerivedStateFromProps, typeof w == "function" && (Ki(
            n,
            l,
            w,
            o
          ), p.state = n.memoizedState), typeof l.getDerivedStateFromProps == "function" || typeof p.getSnapshotBeforeUpdate == "function" || typeof p.UNSAFE_componentWillMount != "function" && typeof p.componentWillMount != "function" || (w = p.state, typeof p.componentWillMount == "function" && p.componentWillMount(), typeof p.UNSAFE_componentWillMount == "function" && p.UNSAFE_componentWillMount(), w !== p.state && Vo.enqueueReplaceState(
            p,
            p.state,
            null
          ), Rl(n, o, p, f), Ol(), p.state = n.memoizedState), typeof p.componentDidMount == "function" && (n.flags |= 4194308), o = !0;
        } else if (t === null) {
          p = n.stateNode;
          var D = n.memoizedProps, I = xa(l, D);
          p.props = I;
          var tt = p.context, lt = l.contextType;
          w = $a, typeof lt == "object" && lt !== null && (w = le(lt));
          var nt = l.getDerivedStateFromProps;
          lt = typeof nt == "function" || typeof p.getSnapshotBeforeUpdate == "function", D = n.pendingProps !== D, lt || typeof p.UNSAFE_componentWillReceiveProps != "function" && typeof p.componentWillReceiveProps != "function" || (D || tt !== w) && td(
            n,
            p,
            o,
            w
          ), na = !1;
          var it = n.memoizedState;
          p.state = it, Rl(n, o, p, f), Ol(), tt = n.memoizedState, D || it !== tt || na ? (typeof nt == "function" && (Ki(
            n,
            l,
            nt,
            o
          ), tt = n.memoizedState), (I = na || Pu(
            n,
            l,
            I,
            o,
            it,
            tt,
            w
          )) ? (lt || typeof p.UNSAFE_componentWillMount != "function" && typeof p.componentWillMount != "function" || (typeof p.componentWillMount == "function" && p.componentWillMount(), typeof p.UNSAFE_componentWillMount == "function" && p.UNSAFE_componentWillMount()), typeof p.componentDidMount == "function" && (n.flags |= 4194308)) : (typeof p.componentDidMount == "function" && (n.flags |= 4194308), n.memoizedProps = o, n.memoizedState = tt), p.props = o, p.state = tt, p.context = w, o = I) : (typeof p.componentDidMount == "function" && (n.flags |= 4194308), o = !1);
        } else {
          p = n.stateNode, ki(t, n), w = n.memoizedProps, lt = xa(l, w), p.props = lt, nt = n.pendingProps, it = p.context, tt = l.contextType, I = $a, typeof tt == "object" && tt !== null && (I = le(tt)), D = l.getDerivedStateFromProps, (tt = typeof D == "function" || typeof p.getSnapshotBeforeUpdate == "function") || typeof p.UNSAFE_componentWillReceiveProps != "function" && typeof p.componentWillReceiveProps != "function" || (w !== nt || it !== I) && td(
            n,
            p,
            o,
            I
          ), na = !1, it = n.memoizedState, p.state = it, Rl(n, o, p, f), Ol();
          var wt = n.memoizedState;
          w !== nt || it !== wt || na || t !== null && t.dependencies !== null && Kn(t.dependencies) ? (typeof D == "function" && (Ki(
            n,
            l,
            D,
            o
          ), wt = n.memoizedState), (lt = na || Pu(
            n,
            l,
            lt,
            o,
            it,
            wt,
            I
          ) || t !== null && t.dependencies !== null && Kn(t.dependencies)) ? (tt || typeof p.UNSAFE_componentWillUpdate != "function" && typeof p.componentWillUpdate != "function" || (typeof p.componentWillUpdate == "function" && p.componentWillUpdate(o, wt, I), typeof p.UNSAFE_componentWillUpdate == "function" && p.UNSAFE_componentWillUpdate(
            o,
            wt,
            I
          )), typeof p.componentDidUpdate == "function" && (n.flags |= 4), typeof p.getSnapshotBeforeUpdate == "function" && (n.flags |= 1024)) : (typeof p.componentDidUpdate != "function" || w === t.memoizedProps && it === t.memoizedState || (n.flags |= 4), typeof p.getSnapshotBeforeUpdate != "function" || w === t.memoizedProps && it === t.memoizedState || (n.flags |= 1024), n.memoizedProps = o, n.memoizedState = wt), p.props = o, p.state = wt, p.context = I, o = lt) : (typeof p.componentDidUpdate != "function" || w === t.memoizedProps && it === t.memoizedState || (n.flags |= 4), typeof p.getSnapshotBeforeUpdate != "function" || w === t.memoizedProps && it === t.memoizedState || (n.flags |= 1024), o = !1);
        }
        return p = o, Fr(t, n), o = (n.flags & 128) !== 0, p || o ? (p = n.stateNode, l = o && typeof l.getDerivedStateFromError != "function" ? null : p.render(), n.flags |= 1, t !== null && o ? (n.child = Ma(
          n,
          t.child,
          null,
          f
        ), n.child = Ma(
          n,
          null,
          l,
          f
        )) : fe(t, n, l, f), n.memoizedState = p.state, t = n.child) : t = Tn(
          t,
          n,
          f
        ), t;
      }
      function fd(t, n, l, o) {
        return Te(), n.flags |= 256, fe(t, n, l, o), n.child;
      }
      function Xi(t) {
        return { baseLanes: t, cachePool: Hr() };
      }
      function Zi(t, n, l) {
        return t = t !== null ? t.childLanes & ~l : 0, n && (t |= Ye), t;
      }
      function md(t, n, l) {
        var o = n.pendingProps, f = !1, p = (n.flags & 128) !== 0, w;
        if ((w = p) || (w = t !== null && t.memoizedState === null ? !1 : (It.current & 2) !== 0), w && (f = !0, n.flags &= -129), w = (n.flags & 32) !== 0, n.flags &= -33, t === null) {
          if (Mt) {
            if (f ? Zn(n) : Jn(), (t = Kt) ? (t = G0(
              t,
              Je
            ), t !== null && (n.memoizedState = {
              dehydrated: t,
              treeContext: Pn !== null ? { id: vn, overflow: yn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = sf(t), l.return = n, n.child = l, pe = n, Kt = null)) : t = null, t === null) throw vt(n);
            return Co(t) ? n.lanes = 32 : n.lanes = 536870912, null;
          }
          var D = o.children;
          return o = o.fallback, f ? (Jn(), f = n.mode, D = Wr(
            { mode: "hidden", children: D },
            f
          ), o = ka(
            o,
            f,
            l,
            null
          ), D.return = n, o.return = n, D.sibling = o, n.child = D, o = n.child, o.memoizedState = Xi(l), o.childLanes = Zi(
            t,
            w,
            l
          ), n.memoizedState = Xo, Hl(null, o)) : (Zn(n), Ji(n, D));
        }
        var I = t.memoizedState;
        if (I !== null && (D = I.dehydrated, D !== null)) {
          if (p)
            n.flags & 256 ? (Zn(n), n.flags &= -257, n = $i(
              t,
              n,
              l
            )) : n.memoizedState !== null ? (Jn(), n.child = t.child, n.flags |= 128, n = null) : (Jn(), D = o.fallback, f = n.mode, o = Wr(
              { mode: "visible", children: o.children },
              f
            ), D = ka(
              D,
              f,
              l,
              null
            ), D.flags |= 2, o.return = n, D.return = n, o.sibling = D, n.child = o, Ma(
              n,
              t.child,
              null,
              l
            ), o = n.child, o.memoizedState = Xi(l), o.childLanes = Zi(
              t,
              w,
              l
            ), n.memoizedState = Xo, n = Hl(null, o));
          else if (Zn(n), Co(D))
            w = T0(D).digest, o = Error(i(419)), o.stack = "", o.digest = w, mn({ value: o, source: null, stack: null }), n = $i(
              t,
              n,
              l
            );
          else if (ee || Yn(
            t,
            n,
            l,
            !1
          ), w = (l & t.childLanes) !== 0, ee || w) {
            if (w = Bt, w !== null && (o = R(
              w,
              l
            ), o !== 0 && o !== I.retryLane))
              throw I.retryLane = o, ya(t, o), Ce(w, t, o), Qo;
            To(D) || as(), n = $i(
              t,
              n,
              l
            );
          } else
            To(D) ? (n.flags |= 192, n.child = t.child, n = null) : (t = I.treeContext, xe && (Kt = B0(
              D
            ), pe = n, Mt = !0, ea = null, Je = !1, t !== null && et(n, t)), n = Ji(
              n,
              o.children
            ), n.flags |= 4096);
          return n;
        }
        return f ? (Jn(), D = o.fallback, f = n.mode, I = t.child, p = I.sibling, o = jn(I, {
          mode: "hidden",
          children: o.children
        }), o.subtreeFlags = I.subtreeFlags & 65011712, p !== null ? D = jn(
          p,
          D
        ) : (D = ka(
          D,
          f,
          l,
          null
        ), D.flags |= 2), D.return = n, o.return = n, o.sibling = D, n.child = o, Hl(null, o), o = n.child, D = t.child.memoizedState, D === null ? D = Xi(l) : (f = D.cachePool, f !== null ? (I = An ? Vt._currentValue : Vt._currentValue2, f = f.parent !== I ? { parent: I, pool: I } : f) : f = Hr(), D = {
          baseLanes: D.baseLanes | l,
          cachePool: f
        }), o.memoizedState = D, o.childLanes = Zi(
          t,
          w,
          l
        ), n.memoizedState = Xo, Hl(t.child, o)) : (Zn(n), l = t.child, t = l.sibling, l = jn(l, {
          mode: "visible",
          children: o.children
        }), l.return = n, l.sibling = null, t !== null && (w = n.deletions, w === null ? (n.deletions = [t], n.flags |= 16) : w.push(t)), n.child = l, n.memoizedState = null, l);
      }
      function Ji(t, n) {
        return n = Wr(
          { mode: "visible", children: n },
          t.mode
        ), n.return = t, t.child = n;
      }
      function Wr(t, n) {
        return t = r(22, t, null, n), t.lanes = 0, t;
      }
      function $i(t, n, l) {
        return Ma(n, t.child, null, l), t = Ji(
          n,
          n.pendingProps.children
        ), t.flags |= 2, n.memoizedState = null, t;
      }
      function pd(t, n, l) {
        t.lanes |= n;
        var o = t.alternate;
        o !== null && (o.lanes |= n), zl(t.return, n, l);
      }
      function Fi(t, n, l, o, f, p) {
        var w = t.memoizedState;
        w === null ? t.memoizedState = {
          isBackwards: n,
          rendering: null,
          renderingStartTime: 0,
          last: o,
          tail: l,
          tailMode: f,
          treeForkCount: p
        } : (w.isBackwards = n, w.rendering = null, w.renderingStartTime = 0, w.last = o, w.tail = l, w.tailMode = f, w.treeForkCount = p);
      }
      function hd(t, n, l) {
        var o = n.pendingProps, f = o.revealOrder, p = o.tail;
        o = o.children;
        var w = It.current, D = (w & 2) !== 0;
        if (D ? (w = w & 1 | 2, n.flags |= 128) : w &= 1, k(It, w), fe(t, n, o, l), o = Mt ? Jl : 0, !D && t !== null && (t.flags & 128) !== 0)
          t: for (t = n.child; t !== null; ) {
            if (t.tag === 13)
              t.memoizedState !== null && pd(t, l, n);
            else if (t.tag === 19)
              pd(t, l, n);
            else if (t.child !== null) {
              t.child.return = t, t = t.child;
              continue;
            }
            if (t === n) break t;
            for (; t.sibling === null; ) {
              if (t.return === null || t.return === n)
                break t;
              t = t.return;
            }
            t.sibling.return = t.return, t = t.sibling;
          }
        switch (f) {
          case "forwards":
            for (l = n.child, f = null; l !== null; )
              t = l.alternate, t !== null && Gr(t) === null && (f = l), l = l.sibling;
            l = f, l === null ? (f = n.child, n.child = null) : (f = l.sibling, l.sibling = null), Fi(
              n,
              !1,
              f,
              l,
              p,
              o
            );
            break;
          case "backwards":
          case "unstable_legacy-backwards":
            for (l = null, f = n.child, n.child = null; f !== null; ) {
              if (t = f.alternate, t !== null && Gr(t) === null) {
                n.child = f;
                break;
              }
              t = f.sibling, f.sibling = l, l = f, f = t;
            }
            Fi(
              n,
              !0,
              l,
              null,
              p,
              o
            );
            break;
          case "together":
            Fi(
              n,
              !1,
              null,
              null,
              void 0,
              o
            );
            break;
          default:
            n.memoizedState = null;
        }
        return n.child;
      }
      function Tn(t, n, l) {
        if (t !== null && (n.dependencies = t.dependencies), la |= n.lanes, (l & n.childLanes) === 0)
          if (t !== null) {
            if (Yn(
              t,
              n,
              l,
              !1
            ), (l & n.childLanes) === 0)
              return null;
          } else return null;
        if (t !== null && n.child !== t.child)
          throw Error(i(153));
        if (n.child !== null) {
          for (t = n.child, l = jn(t, t.pendingProps), n.child = l, l.return = n; t.sibling !== null; )
            t = t.sibling, l = l.sibling = jn(t, t.pendingProps), l.return = n;
          l.sibling = null;
        }
        return n.child;
      }
      function Wi(t, n) {
        return (t.lanes & n) !== 0 ? !0 : (t = t.dependencies, !!(t !== null && Kn(t)));
      }
      function xg(t, n, l) {
        switch (n.tag) {
          case 3:
            rt(
              n,
              n.stateNode.containerInfo
            ), pn(n, Vt, t.memoizedState.cache), Te();
            break;
          case 27:
          case 5:
            yt(n);
            break;
          case 4:
            rt(
              n,
              n.stateNode.containerInfo
            );
            break;
          case 10:
            pn(
              n,
              n.type,
              n.memoizedProps.value
            );
            break;
          case 31:
            if (n.memoizedState !== null)
              return n.flags |= 128, zi(n), null;
            break;
          case 13:
            var o = n.memoizedState;
            if (o !== null)
              return o.dehydrated !== null ? (Zn(n), n.flags |= 128, null) : (l & n.child.childLanes) !== 0 ? md(
                t,
                n,
                l
              ) : (Zn(n), t = Tn(
                t,
                n,
                l
              ), t !== null ? t.sibling : null);
            Zn(n);
            break;
          case 19:
            var f = (t.flags & 128) !== 0;
            if (o = (l & n.childLanes) !== 0, o || (Yn(
              t,
              n,
              l,
              !1
            ), o = (l & n.childLanes) !== 0), f) {
              if (o)
                return hd(
                  t,
                  n,
                  l
                );
              n.flags |= 128;
            }
            if (f = n.memoizedState, f !== null && (f.rendering = null, f.tail = null, f.lastEffect = null), k(It, It.current), o) break;
            return null;
          case 22:
            return n.lanes = 0, id(
              t,
              n,
              l,
              n.pendingProps
            );
          case 24:
            pn(n, Vt, t.memoizedState.cache);
        }
        return Tn(t, n, l);
      }
      function gd(t, n, l) {
        if (t !== null)
          if (t.memoizedProps !== n.pendingProps)
            ee = !0;
          else {
            if (!Wi(t, l) && (n.flags & 128) === 0)
              return ee = !1, xg(
                t,
                n,
                l
              );
            ee = (t.flags & 131072) !== 0;
          }
        else
          ee = !1, Mt && (n.flags & 1048576) !== 0 && S(n, Jl, n.index);
        switch (n.lanes = 0, n.tag) {
          case 16:
            t: {
              var o = n.pendingProps;
              if (t = bt(n.elementType), n.type = t, typeof t == "function")
                ho(t) ? (o = xa(t, o), n.tag = 1, n = dd(
                  null,
                  n,
                  t,
                  o,
                  l
                )) : (n.tag = 0, n = Qi(
                  null,
                  n,
                  t,
                  o,
                  l
                ));
              else {
                if (t != null) {
                  var f = t.$$typeof;
                  if (f === wo) {
                    n.tag = 11, n = ld(
                      null,
                      n,
                      t,
                      o,
                      l
                    );
                    break t;
                  } else if (f === So) {
                    n.tag = 14, n = rd(
                      null,
                      n,
                      t,
                      o,
                      l
                    );
                    break t;
                  }
                }
                throw n = h(t) || t, Error(i(306, n, ""));
              }
            }
            return n;
          case 0:
            return Qi(
              t,
              n,
              n.type,
              n.pendingProps,
              l
            );
          case 1:
            return o = n.type, f = xa(
              o,
              n.pendingProps
            ), dd(
              t,
              n,
              o,
              f,
              l
            );
          case 3:
            t: {
              if (rt(
                n,
                n.stateNode.containerInfo
              ), t === null) throw Error(i(387));
              var p = n.pendingProps;
              f = n.memoizedState, o = f.element, ki(t, n), Rl(n, p, null, l);
              var w = n.memoizedState;
              if (p = w.cache, pn(n, Vt, p), p !== f.cache && qt(
                n,
                [Vt],
                l,
                !0
              ), Ol(), p = w.element, xe && f.isDehydrated)
                if (f = {
                  element: p,
                  isDehydrated: !1,
                  cache: w.cache
                }, n.updateQueue.baseState = f, n.memoizedState = f, n.flags & 256) {
                  n = fd(
                    t,
                    n,
                    p,
                    l
                  );
                  break t;
                } else if (p !== o) {
                  o = W(
                    Error(i(424)),
                    n
                  ), mn(o), n = fd(
                    t,
                    n,
                    p,
                    l
                  );
                  break t;
                } else
                  for (xe && (Kt = R0(
                    n.stateNode.containerInfo
                  ), pe = n, Mt = !0, ea = null, Je = !0), l = Vf(
                    n,
                    null,
                    p,
                    l
                  ), n.child = l; l; )
                    l.flags = l.flags & -3 | 4096, l = l.sibling;
              else {
                if (Te(), p === o) {
                  n = Tn(
                    t,
                    n,
                    l
                  );
                  break t;
                }
                fe(t, n, p, l);
              }
              n = n.child;
            }
            return n;
          case 26:
            if (sn)
              return Fr(t, n), t === null ? (l = Mf(
                n.type,
                null,
                n.pendingProps,
                null
              )) ? n.memoizedState = l : Mt || (n.stateNode = ib(
                n.type,
                n.pendingProps,
                ta.current,
                n
              )) : n.memoizedState = Mf(
                n.type,
                t.memoizedProps,
                n.pendingProps,
                t.memoizedState
              ), null;
          case 27:
            if (re)
              return yt(n), t === null && re && Mt && (o = n.stateNode = Bf(
                n.type,
                n.pendingProps,
                ta.current,
                me.current,
                !1
              ), pe = n, Je = !0, Kt = H0(
                n.type,
                o,
                Kt
              )), fe(
                t,
                n,
                n.pendingProps.children,
                l
              ), Fr(t, n), t === null && (n.flags |= 4194304), n.child;
          case 5:
            return t === null && Mt && (lb(
              n.type,
              n.pendingProps,
              me.current
            ), (f = o = Kt) && (o = U0(
              o,
              n.type,
              n.pendingProps,
              Je
            ), o !== null ? (n.stateNode = o, pe = n, Kt = O0(o), Je = !1, f = !0) : f = !1), f || vt(n)), yt(n), f = n.type, p = n.pendingProps, w = t !== null ? t.memoizedProps : null, o = p.children, os(f, p) ? o = null : w !== null && os(f, w) && (n.flags |= 32), n.memoizedState !== null && (f = Ci(
              t,
              n,
              fg,
              null,
              null,
              l
            ), An ? Ea._currentValue = f : Ea._currentValue2 = f), Fr(t, n), fe(t, n, o, l), n.child;
          case 6:
            return t === null && Mt && (rb(
              n.pendingProps,
              me.current
            ), (t = l = Kt) && (l = q0(
              l,
              n.pendingProps,
              Je
            ), l !== null ? (n.stateNode = l, pe = n, Kt = null, t = !0) : t = !1), t || vt(n)), null;
          case 13:
            return md(t, n, l);
          case 4:
            return rt(
              n,
              n.stateNode.containerInfo
            ), o = n.pendingProps, t === null ? n.child = Ma(
              n,
              null,
              o,
              l
            ) : fe(t, n, o, l), n.child;
          case 11:
            return ld(
              t,
              n,
              n.type,
              n.pendingProps,
              l
            );
          case 7:
            return fe(
              t,
              n,
              n.pendingProps,
              l
            ), n.child;
          case 8:
            return fe(
              t,
              n,
              n.pendingProps.children,
              l
            ), n.child;
          case 12:
            return fe(
              t,
              n,
              n.pendingProps.children,
              l
            ), n.child;
          case 10:
            return o = n.pendingProps, pn(n, n.type, o.value), fe(
              t,
              n,
              o.children,
              l
            ), n.child;
          case 9:
            return f = n.type._context, o = n.pendingProps.children, Sn(n), f = le(f), o = o(f), n.flags |= 1, fe(t, n, o, l), n.child;
          case 14:
            return rd(
              t,
              n,
              n.type,
              n.pendingProps,
              l
            );
          case 15:
            return sd(
              t,
              n,
              n.type,
              n.pendingProps,
              l
            );
          case 19:
            return hd(
              t,
              n,
              l
            );
          case 31:
            return yg(t, n, l);
          case 22:
            return id(
              t,
              n,
              l,
              n.pendingProps
            );
          case 24:
            return Sn(n), o = le(Vt), t === null ? (f = Ml(), f === null && (f = Bt, p = Vn(), f.pooledCache = p, p.refCount++, p !== null && (f.pooledCacheLanes |= l), f = p), n.memoizedState = {
              parent: o,
              cache: f
            }, _i(n), pn(n, Vt, f)) : ((t.lanes & l) !== 0 && (ki(t, n), Rl(n, null, null, l), Ol()), f = t.memoizedState, p = n.memoizedState, f.parent !== o ? (f = { parent: o, cache: o }, n.memoizedState = f, n.lanes === 0 && (n.memoizedState = n.updateQueue.baseState = f), pn(n, Vt, o)) : (o = p.cache, pn(n, Vt, o), o !== f.cache && qt(
              n,
              [Vt],
              l,
              !0
            ))), fe(
              t,
              n,
              n.pendingProps.children,
              l
            ), n.child;
          case 29:
            throw n.pendingProps;
        }
        throw Error(i(156, n.tag));
      }
      function an(t) {
        t.flags |= 4;
      }
      function Ir(t) {
        bn && (t.flags |= 8);
      }
      function bd(t, n) {
        if (t !== null && t.child === n.child) return !1;
        if ((n.flags & 16) !== 0) return !0;
        for (t = n.child; t !== null; ) {
          if ((t.flags & 8218) !== 0 || (t.subtreeFlags & 8218) !== 0)
            return !0;
          t = t.sibling;
        }
        return !1;
      }
      function Ii(t, n, l, o) {
        if (ye)
          for (l = n.child; l !== null; ) {
            if (l.tag === 5 || l.tag === 6)
              No(t, l.stateNode);
            else if (!(l.tag === 4 || re && l.tag === 27) && l.child !== null) {
              l.child.return = l, l = l.child;
              continue;
            }
            if (l === n) break;
            for (; l.sibling === null; ) {
              if (l.return === null || l.return === n)
                return;
              l = l.return;
            }
            l.sibling.return = l.return, l = l.sibling;
          }
        else if (bn)
          for (var f = n.child; f !== null; ) {
            if (f.tag === 5) {
              var p = f.stateNode;
              l && o && (p = Ef(
                p,
                f.type,
                f.memoizedProps
              )), No(t, p);
            } else if (f.tag === 6)
              p = f.stateNode, l && o && (p = Nf(
                p,
                f.memoizedProps
              )), No(t, p);
            else if (f.tag !== 4) {
              if (f.tag === 22 && f.memoizedState !== null)
                p = f.child, p !== null && (p.return = f), Ii(t, f, !0, !0);
              else if (f.child !== null) {
                f.child.return = f, f = f.child;
                continue;
              }
            }
            if (f === n) break;
            for (; f.sibling === null; ) {
              if (f.return === null || f.return === n)
                return;
              f = f.return;
            }
            f.sibling.return = f.return, f = f.sibling;
          }
      }
      function vd(t, n, l, o) {
        var f = !1;
        if (bn)
          for (var p = n.child; p !== null; ) {
            if (p.tag === 5) {
              var w = p.stateNode;
              l && o && (w = Ef(
                w,
                p.type,
                p.memoizedProps
              )), kf(t, w);
            } else if (p.tag === 6)
              w = p.stateNode, l && o && (w = Nf(
                w,
                p.memoizedProps
              )), kf(t, w);
            else if (p.tag !== 4) {
              if (p.tag === 22 && p.memoizedState !== null)
                f = p.child, f !== null && (f.return = p), vd(t, p, !0, !0), f = !0;
              else if (p.child !== null) {
                p.child.return = p, p = p.child;
                continue;
              }
            }
            if (p === n) break;
            for (; p.sibling === null; ) {
              if (p.return === null || p.return === n)
                return f;
              p = p.return;
            }
            p.sibling.return = p.return, p = p.sibling;
          }
        return f;
      }
      function yd(t, n) {
        if (bn && bd(t, n)) {
          t = n.stateNode;
          var l = t.containerInfo, o = _f();
          vd(o, n, !1, !1), t.pendingChildren = o, an(n), z0(l, o);
        }
      }
      function Pi(t, n, l, o) {
        if (ye)
          t.memoizedProps !== o && an(n);
        else if (bn) {
          var f = t.stateNode, p = t.memoizedProps;
          if ((t = bd(t, n)) || p !== o) {
            var w = me.current;
            p = N0(
              f,
              l,
              p,
              o,
              !t,
              null
            ), p === f ? n.stateNode = f : (Ir(n), bf(
              p,
              l,
              o,
              w
            ) && an(n), n.stateNode = p, t && Ii(p, n, !1, !1));
          } else n.stateNode = f;
        }
      }
      function to(t, n, l, o, f) {
        if ((t.mode & 32) !== 0 && (l === null ? Pg(n, o) : t0(n, l, o))) {
          if (t.flags |= 16777216, (f & 335544128) === f || zo(n, o))
            if (yf(t.stateNode, n, o))
              t.flags |= 8192;
            else if (Qd()) t.flags |= 8192;
            else
              throw Ca = ys, Lo;
        } else t.flags &= -16777217;
      }
      function xd(t, n) {
        if (cb(n)) {
          if (t.flags |= 16777216, !Df(n))
            if (Qd()) t.flags |= 8192;
            else
              throw Ca = ys, Lo;
        } else t.flags &= -16777217;
      }
      function Pr(t, n) {
        n !== null && (t.flags |= 4), t.flags & 16384 && (n = t.tag !== 22 ? K() : 536870912, t.lanes |= n, cl |= n);
      }
      function Ul(t, n) {
        if (!Mt)
          switch (t.tailMode) {
            case "hidden":
              n = t.tail;
              for (var l = null; n !== null; )
                n.alternate !== null && (l = n), n = n.sibling;
              l === null ? t.tail = null : l.sibling = null;
              break;
            case "collapsed":
              l = t.tail;
              for (var o = null; l !== null; )
                l.alternate !== null && (o = l), l = l.sibling;
              o === null ? n || t.tail === null ? t.tail = null : t.tail.sibling = null : o.sibling = null;
          }
      }
      function Ht(t) {
        var n = t.alternate !== null && t.alternate.child === t.child, l = 0, o = 0;
        if (n)
          for (var f = t.child; f !== null; )
            l |= f.lanes | f.childLanes, o |= f.subtreeFlags & 65011712, o |= f.flags & 65011712, f.return = t, f = f.sibling;
        else
          for (f = t.child; f !== null; )
            l |= f.lanes | f.childLanes, o |= f.subtreeFlags, o |= f.flags, f.return = t, f = f.sibling;
        return t.subtreeFlags |= o, t.childLanes = l, n;
      }
      function wg(t, n, l) {
        var o = n.pendingProps;
        switch (P(n), n.tag) {
          case 16:
          case 15:
          case 0:
          case 11:
          case 7:
          case 8:
          case 12:
          case 9:
          case 14:
            return Ht(n), null;
          case 1:
            return Ht(n), null;
          case 3:
            return l = n.stateNode, o = null, t !== null && (o = t.memoizedState.cache), n.memoizedState.cache !== o && (n.flags |= 2048), tn(Vt), ut(), l.pendingContext && (l.context = l.pendingContext, l.pendingContext = null), (t === null || t.child === null) && (ze(n) ? an(n) : t === null || t.memoizedState.isDehydrated && (n.flags & 256) === 0 || (n.flags |= 1024, Pe())), yd(t, n), Ht(n), null;
          case 26:
            if (sn) {
              var f = n.type, p = n.memoizedState;
              return t === null ? (an(n), p !== null ? (Ht(n), xd(
                n,
                p
              )) : (Ht(n), to(
                n,
                f,
                null,
                o,
                l
              ))) : p ? p !== t.memoizedState ? (an(n), Ht(n), xd(
                n,
                p
              )) : (Ht(n), n.flags &= -16777217) : (p = t.memoizedProps, ye ? p !== o && an(n) : Pi(
                t,
                n,
                f,
                o
              ), Ht(n), to(
                n,
                f,
                p,
                o,
                l
              )), null;
            }
          case 27:
            if (re) {
              if (Jt(n), l = ta.current, f = n.type, t !== null && n.stateNode != null)
                ye ? t.memoizedProps !== o && an(n) : Pi(t, n, f, o);
              else {
                if (!o) {
                  if (n.stateNode === null)
                    throw Error(i(166));
                  return Ht(n), null;
                }
                t = me.current, ze(n) ? Ie(n, t) : (t = Bf(
                  f,
                  o,
                  l,
                  t,
                  !0
                ), n.stateNode = t, an(n));
              }
              return Ht(n), null;
            }
          case 5:
            if (Jt(n), f = n.type, t !== null && n.stateNode != null)
              Pi(t, n, f, o);
            else {
              if (!o) {
                if (n.stateNode === null)
                  throw Error(i(166));
                return Ht(n), null;
              }
              if (p = me.current, ze(n))
                Ie(n, p), I0(
                  n.stateNode,
                  f,
                  o,
                  p
                ) && (n.flags |= 64);
              else {
                var w = Qg(
                  f,
                  o,
                  ta.current,
                  p,
                  n
                );
                Ir(n), Ii(w, n, !1, !1), n.stateNode = w, bf(
                  w,
                  f,
                  o,
                  p
                ) && an(n);
              }
            }
            return Ht(n), to(
              n,
              n.type,
              t === null ? null : t.memoizedProps,
              n.pendingProps,
              l
            ), null;
          case 6:
            if (t && n.stateNode != null)
              l = t.memoizedProps, ye ? l !== o && an(n) : bn && (l !== o ? (t = ta.current, l = me.current, Ir(n), n.stateNode = vf(
                o,
                t,
                l,
                n
              )) : n.stateNode = t.stateNode);
            else {
              if (typeof o != "string" && n.stateNode === null)
                throw Error(i(166));
              if (t = ta.current, l = me.current, ze(n)) {
                if (!xe) throw Error(i(176));
                if (t = n.stateNode, l = n.memoizedProps, o = null, f = pe, f !== null)
                  switch (f.tag) {
                    case 27:
                    case 5:
                      o = f.memoizedProps;
                  }
                K0(
                  t,
                  l,
                  n,
                  o
                ) || vt(n, !0);
              } else
                Ir(n), n.stateNode = vf(
                  o,
                  t,
                  l,
                  n
                );
            }
            return Ht(n), null;
          case 31:
            if (l = n.memoizedState, t === null || t.memoizedState !== null) {
              if (o = ze(n), l !== null) {
                if (t === null) {
                  if (!o) throw Error(i(318));
                  if (!xe) throw Error(i(556));
                  if (t = n.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(i(557));
                  V0(t, n);
                } else
                  Te(), (n.flags & 128) === 0 && (n.memoizedState = null), n.flags |= 4;
                Ht(n), t = !1;
              } else
                l = Pe(), t !== null && t.memoizedState !== null && (t.memoizedState.hydrationErrors = l), t = !0;
              if (!t)
                return n.flags & 256 ? (Re(n), n) : (Re(n), null);
              if ((n.flags & 128) !== 0)
                throw Error(i(558));
            }
            return Ht(n), null;
          case 13:
            if (o = n.memoizedState, t === null || t.memoizedState !== null && t.memoizedState.dehydrated !== null) {
              if (f = ze(n), o !== null && o.dehydrated !== null) {
                if (t === null) {
                  if (!f) throw Error(i(318));
                  if (!xe) throw Error(i(344));
                  if (f = n.memoizedState, f = f !== null ? f.dehydrated : null, !f) throw Error(i(317));
                  Q0(f, n);
                } else
                  Te(), (n.flags & 128) === 0 && (n.memoizedState = null), n.flags |= 4;
                Ht(n), f = !1;
              } else
                f = Pe(), t !== null && t.memoizedState !== null && (t.memoizedState.hydrationErrors = f), f = !0;
              if (!f)
                return n.flags & 256 ? (Re(n), n) : (Re(n), null);
            }
            return Re(n), (n.flags & 128) !== 0 ? (n.lanes = l, n) : (l = o !== null, t = t !== null && t.memoizedState !== null, l && (o = n.child, f = null, o.alternate !== null && o.alternate.memoizedState !== null && o.alternate.memoizedState.cachePool !== null && (f = o.alternate.memoizedState.cachePool.pool), p = null, o.memoizedState !== null && o.memoizedState.cachePool !== null && (p = o.memoizedState.cachePool.pool), p !== f && (o.flags |= 2048)), l !== t && l && (n.child.flags |= 8192), Pr(n, n.updateQueue), Ht(n), null);
          case 4:
            return ut(), yd(t, n), t === null && $g(n.stateNode.containerInfo), Ht(n), null;
          case 10:
            return tn(n.type), Ht(n), null;
          case 19:
            if (y(It), o = n.memoizedState, o === null) return Ht(n), null;
            if (f = (n.flags & 128) !== 0, p = o.rendering, p === null)
              if (f) Ul(o, !1);
              else {
                if (Ft !== 0 || t !== null && (t.flags & 128) !== 0)
                  for (t = n.child; t !== null; ) {
                    if (p = Gr(t), p !== null) {
                      for (n.flags |= 128, Ul(o, !1), t = p.updateQueue, n.updateQueue = t, Pr(n, t), n.subtreeFlags = 0, t = l, l = n.child; l !== null; )
                        rf(l, t), l = l.sibling;
                      return k(
                        It,
                        It.current & 1 | 2
                      ), Mt && $(n, o.treeForkCount), n.child;
                    }
                    t = t.sibling;
                  }
                o.tail !== null && Me() > nr && (n.flags |= 128, f = !0, Ul(o, !1), n.lanes = 4194304);
              }
            else {
              if (!f)
                if (t = Gr(p), t !== null) {
                  if (n.flags |= 128, f = !0, t = t.updateQueue, n.updateQueue = t, Pr(n, t), Ul(o, !0), o.tail === null && o.tailMode === "hidden" && !p.alternate && !Mt)
                    return Ht(n), null;
                } else
                  2 * Me() - o.renderingStartTime > nr && l !== 536870912 && (n.flags |= 128, f = !0, Ul(o, !1), n.lanes = 4194304);
              o.isBackwards ? (p.sibling = n.child, n.child = p) : (t = o.last, t !== null ? t.sibling = p : n.child = p, o.last = p);
            }
            return o.tail !== null ? (t = o.tail, o.rendering = t, o.tail = t.sibling, o.renderingStartTime = Me(), t.sibling = null, l = It.current, k(
              It,
              f ? l & 1 | 2 : l & 1
            ), Mt && $(n, o.treeForkCount), t) : (Ht(n), null);
          case 22:
          case 23:
            return Re(n), Ni(), o = n.memoizedState !== null, t !== null ? t.memoizedState !== null !== o && (n.flags |= 8192) : o && (n.flags |= 8192), o ? (l & 536870912) !== 0 && (n.flags & 128) === 0 && (Ht(n), n.subtreeFlags & 6 && (n.flags |= 8192)) : Ht(n), l = n.updateQueue, l !== null && Pr(n, l.retryQueue), l = null, t !== null && t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), o = null, n.memoizedState !== null && n.memoizedState.cachePool !== null && (o = n.memoizedState.cachePool.pool), o !== l && (n.flags |= 2048), t !== null && y(Ta), null;
          case 24:
            return l = null, t !== null && (l = t.memoizedState.cache), n.memoizedState.cache !== l && (n.flags |= 2048), tn(Vt), Ht(n), null;
          case 25:
            return null;
          case 30:
            return null;
        }
        throw Error(i(156, n.tag));
      }
      function _g(t, n) {
        switch (P(n), n.tag) {
          case 1:
            return t = n.flags, t & 65536 ? (n.flags = t & -65537 | 128, n) : null;
          case 3:
            return tn(Vt), ut(), t = n.flags, (t & 65536) !== 0 && (t & 128) === 0 ? (n.flags = t & -65537 | 128, n) : null;
          case 26:
          case 27:
          case 5:
            return Jt(n), null;
          case 31:
            if (n.memoizedState !== null) {
              if (Re(n), n.alternate === null)
                throw Error(i(340));
              Te();
            }
            return t = n.flags, t & 65536 ? (n.flags = t & -65537 | 128, n) : null;
          case 13:
            if (Re(n), t = n.memoizedState, t !== null && t.dehydrated !== null) {
              if (n.alternate === null)
                throw Error(i(340));
              Te();
            }
            return t = n.flags, t & 65536 ? (n.flags = t & -65537 | 128, n) : null;
          case 19:
            return y(It), null;
          case 4:
            return ut(), null;
          case 10:
            return tn(n.type), null;
          case 22:
          case 23:
            return Re(n), Ni(), t !== null && y(Ta), t = n.flags, t & 65536 ? (n.flags = t & -65537 | 128, n) : null;
          case 24:
            return tn(Vt), null;
          case 25:
            return null;
          default:
            return null;
        }
      }
      function wd(t, n) {
        switch (P(n), n.tag) {
          case 3:
            tn(Vt), ut();
            break;
          case 26:
          case 27:
          case 5:
            Jt(n);
            break;
          case 4:
            ut();
            break;
          case 31:
            n.memoizedState !== null && Re(n);
            break;
          case 13:
            Re(n);
            break;
          case 19:
            y(It);
            break;
          case 10:
            tn(n.type);
            break;
          case 22:
          case 23:
            Re(n), Ni(), t !== null && y(Ta);
            break;
          case 24:
            tn(Vt);
        }
      }
      function ql(t, n) {
        try {
          var l = n.updateQueue, o = l !== null ? l.lastEffect : null;
          if (o !== null) {
            var f = o.next;
            l = f;
            do {
              if ((l.tag & t) === t) {
                o = void 0;
                var p = l.create, w = l.inst;
                o = p(), w.destroy = o;
              }
              l = l.next;
            } while (l !== f);
          }
        } catch (D) {
          jt(n, n.return, D);
        }
      }
      function $n(t, n, l) {
        try {
          var o = n.updateQueue, f = o !== null ? o.lastEffect : null;
          if (f !== null) {
            var p = f.next;
            o = p;
            do {
              if ((o.tag & t) === t) {
                var w = o.inst, D = w.destroy;
                if (D !== void 0) {
                  w.destroy = void 0, f = n;
                  var I = l, tt = D;
                  try {
                    tt();
                  } catch (lt) {
                    jt(
                      f,
                      I,
                      lt
                    );
                  }
                }
              }
              o = o.next;
            } while (o !== p);
          }
        } catch (lt) {
          jt(n, n.return, lt);
        }
      }
      function _d(t) {
        var n = t.updateQueue;
        if (n !== null) {
          var l = t.stateNode;
          try {
            hu(n, l);
          } catch (o) {
            jt(t, t.return, o);
          }
        }
      }
      function kd(t, n, l) {
        l.props = xa(
          t.type,
          t.memoizedProps
        ), l.state = t.memoizedState;
        try {
          l.componentWillUnmount();
        } catch (o) {
          jt(t, n, o);
        }
      }
      function Ll(t, n) {
        try {
          var l = t.ref;
          if (l !== null) {
            switch (t.tag) {
              case 26:
              case 27:
              case 5:
                var o = Vl(t.stateNode);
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
          jt(t, n, f);
        }
      }
      function gn(t, n) {
        var l = t.ref, o = t.refCleanup;
        if (l !== null)
          if (typeof o == "function")
            try {
              o();
            } catch (f) {
              jt(t, n, f);
            } finally {
              t.refCleanup = null, t = t.alternate, t != null && (t.refCleanup = null);
            }
          else if (typeof l == "function")
            try {
              l(null);
            } catch (f) {
              jt(t, n, f);
            }
          else l.current = null;
      }
      function Sd(t) {
        var n = t.type, l = t.memoizedProps, o = t.stateNode;
        try {
          h0(o, n, l, t);
        } catch (f) {
          jt(t, t.return, f);
        }
      }
      function eo(t, n, l) {
        try {
          g0(
            t.stateNode,
            t.type,
            l,
            n,
            t
          );
        } catch (o) {
          jt(t, t.return, o);
        }
      }
      function Ed(t) {
        return t.tag === 5 || t.tag === 3 || (sn ? t.tag === 26 : !1) || (re ? t.tag === 27 && Za(t.type) : !1) || t.tag === 4;
      }
      function no(t) {
        t: for (; ; ) {
          for (; t.sibling === null; ) {
            if (t.return === null || Ed(t.return)) return null;
            t = t.return;
          }
          for (t.sibling.return = t.return, t = t.sibling; t.tag !== 5 && t.tag !== 6 && t.tag !== 18; ) {
            if (re && t.tag === 27 && Za(t.type) || t.flags & 2 || t.child === null || t.tag === 4) continue t;
            t.child.return = t, t = t.child;
          }
          if (!(t.flags & 2)) return t.stateNode;
        }
      }
      function ao(t, n, l) {
        var o = t.tag;
        if (o === 5 || o === 6)
          t = t.stateNode, n ? v0(l, t, n) : m0(l, t);
        else if (o !== 4 && (re && o === 27 && Za(t.type) && (l = t.stateNode, n = null), t = t.child, t !== null))
          for (ao(t, n, l), t = t.sibling; t !== null; )
            ao(t, n, l), t = t.sibling;
      }
      function ts(t, n, l) {
        var o = t.tag;
        if (o === 5 || o === 6)
          t = t.stateNode, n ? b0(l, t, n) : f0(l, t);
        else if (o !== 4 && (re && o === 27 && Za(t.type) && (l = t.stateNode), t = t.child, t !== null))
          for (ts(t, n, l), t = t.sibling; t !== null; )
            ts(t, n, l), t = t.sibling;
      }
      function Nd(t, n, l) {
        t = t.containerInfo;
        try {
          Sf(t, l);
        } catch (o) {
          jt(n, n.return, o);
        }
      }
      function zd(t) {
        var n = t.stateNode, l = t.memoizedProps;
        try {
          db(
            t.type,
            l,
            n,
            t
          );
        } catch (o) {
          jt(t, t.return, o);
        }
      }
      function kg(t, n) {
        for (Kg(t.containerInfo), ue = n; ue !== null; )
          if (t = ue, n = t.child, (t.subtreeFlags & 1028) !== 0 && n !== null)
            n.return = t, ue = n;
          else
            for (; ue !== null; ) {
              t = ue;
              var l = t.alternate;
              switch (n = t.flags, t.tag) {
                case 0:
                  if ((n & 4) !== 0 && (n = t.updateQueue, n = n !== null ? n.events : null, n !== null))
                    for (var o = 0; o < n.length; o++) {
                      var f = n[o];
                      f.ref.impl = f.nextImpl;
                    }
                  break;
                case 11:
                case 15:
                  break;
                case 1:
                  if ((n & 1024) !== 0 && l !== null) {
                    n = void 0, o = t, f = l.memoizedProps, l = l.memoizedState;
                    var p = o.stateNode;
                    try {
                      var w = xa(
                        o.type,
                        f
                      );
                      n = p.getSnapshotBeforeUpdate(
                        w,
                        l
                      ), p.__reactInternalSnapshotBeforeUpdate = n;
                    } catch (D) {
                      jt(o, o.return, D);
                    }
                  }
                  break;
                case 3:
                  (n & 1024) !== 0 && ye && E0(t.stateNode.containerInfo);
                  break;
                case 5:
                case 26:
                case 27:
                case 6:
                case 4:
                case 17:
                  break;
                default:
                  if ((n & 1024) !== 0)
                    throw Error(i(163));
              }
              if (n = t.sibling, n !== null) {
                n.return = t.return, ue = n;
                break;
              }
              ue = t.return;
            }
      }
      function Td(t, n, l) {
        var o = l.flags;
        switch (l.tag) {
          case 0:
          case 11:
          case 15:
            Cn(t, l), o & 4 && ql(5, l);
            break;
          case 1:
            if (Cn(t, l), o & 4)
              if (t = l.stateNode, n === null)
                try {
                  t.componentDidMount();
                } catch (w) {
                  jt(l, l.return, w);
                }
              else {
                var f = xa(
                  l.type,
                  n.memoizedProps
                );
                n = n.memoizedState;
                try {
                  t.componentDidUpdate(
                    f,
                    n,
                    t.__reactInternalSnapshotBeforeUpdate
                  );
                } catch (w) {
                  jt(
                    l,
                    l.return,
                    w
                  );
                }
              }
            o & 64 && _d(l), o & 512 && Ll(l, l.return);
            break;
          case 3:
            if (Cn(t, l), o & 64 && (o = l.updateQueue, o !== null)) {
              if (t = null, l.child !== null)
                switch (l.child.tag) {
                  case 27:
                  case 5:
                    t = Vl(l.child.stateNode);
                    break;
                  case 1:
                    t = l.child.stateNode;
                }
              try {
                hu(o, t);
              } catch (w) {
                jt(l, l.return, w);
              }
            }
            break;
          case 27:
            re && n === null && o & 4 && zd(l);
          case 26:
          case 5:
            if (Cn(t, l), n === null) {
              if (o & 4) Sd(l);
              else if (o & 64) {
                t = l.type, n = l.memoizedProps, f = l.stateNode;
                try {
                  J0(
                    f,
                    t,
                    n,
                    l
                  );
                } catch (w) {
                  jt(l, l.return, w);
                }
              }
            }
            o & 512 && Ll(l, l.return);
            break;
          case 12:
            Cn(t, l);
            break;
          case 31:
            Cn(t, l), o & 4 && Md(t, l);
            break;
          case 13:
            Cn(t, l), o & 4 && jd(t, l), o & 64 && (o = l.memoizedState, o !== null && (o = o.dehydrated, o !== null && (l = Mg.bind(
              null,
              l
            ), C0(o, l))));
            break;
          case 22:
            if (o = l.memoizedState !== null || Bn, !o) {
              n = n !== null && n.memoizedState !== null || ne, f = Bn;
              var p = ne;
              Bn = o, (ne = n) && !p ? Mn(
                t,
                l,
                (l.subtreeFlags & 8772) !== 0
              ) : Cn(t, l), Bn = f, ne = p;
            }
            break;
          case 30:
            break;
          default:
            Cn(t, l);
        }
      }
      function Cd(t) {
        var n = t.alternate;
        n !== null && (t.alternate = null, Cd(n)), t.child = null, t.deletions = null, t.sibling = null, t.tag === 5 && (n = t.stateNode, n !== null && Ig(n)), t.stateNode = null, t.return = null, t.dependencies = null, t.memoizedProps = null, t.memoizedState = null, t.pendingProps = null, t.stateNode = null, t.updateQueue = null;
      }
      function ln(t, n, l) {
        for (l = l.child; l !== null; )
          lo(
            t,
            n,
            l
          ), l = l.sibling;
      }
      function lo(t, n, l) {
        if (Ue && typeof Ue.onCommitFiberUnmount == "function")
          try {
            Ue.onCommitFiberUnmount(Zl, l);
          } catch {
          }
        switch (l.tag) {
          case 26:
            if (sn) {
              ne || gn(l, n), ln(
                t,
                n,
                l
              ), l.memoizedState ? Af(l.memoizedState) : l.stateNode && Rf(l.stateNode);
              break;
            }
          case 27:
            if (re) {
              ne || gn(l, n);
              var o = ae, f = je;
              Za(l.type) && (ae = l.stateNode, je = !1), ln(
                t,
                n,
                l
              ), Hf(l.stateNode), ae = o, je = f;
              break;
            }
          case 5:
            ne || gn(l, n);
          case 6:
            if (ye) {
              if (o = ae, f = je, ae = null, ln(
                t,
                n,
                l
              ), ae = o, je = f, ae !== null)
                if (je)
                  try {
                    x0(ae, l.stateNode);
                  } catch (p) {
                    jt(
                      l,
                      n,
                      p
                    );
                  }
                else
                  try {
                    y0(ae, l.stateNode);
                  } catch (p) {
                    jt(
                      l,
                      n,
                      p
                    );
                  }
            } else
              ln(
                t,
                n,
                l
              );
            break;
          case 18:
            ye && ae !== null && (je ? eb(
              ae,
              l.stateNode
            ) : tb(ae, l.stateNode));
            break;
          case 4:
            ye ? (o = ae, f = je, ae = l.stateNode.containerInfo, je = !0, ln(
              t,
              n,
              l
            ), ae = o, je = f) : (bn && Nd(
              l.stateNode,
              l,
              _f()
            ), ln(
              t,
              n,
              l
            ));
            break;
          case 0:
          case 11:
          case 14:
          case 15:
            $n(2, l, n), ne || $n(4, l, n), ln(
              t,
              n,
              l
            );
            break;
          case 1:
            ne || (gn(l, n), o = l.stateNode, typeof o.componentWillUnmount == "function" && kd(
              l,
              n,
              o
            )), ln(
              t,
              n,
              l
            );
            break;
          case 21:
            ln(
              t,
              n,
              l
            );
            break;
          case 22:
            ne = (o = ne) || l.memoizedState !== null, ln(
              t,
              n,
              l
            ), ne = o;
            break;
          default:
            ln(
              t,
              n,
              l
            );
        }
      }
      function Md(t, n) {
        if (xe && n.memoizedState === null && (t = n.alternate, t !== null && (t = t.memoizedState, t !== null))) {
          t = t.dehydrated;
          try {
            F0(t);
          } catch (l) {
            jt(n, n.return, l);
          }
        }
      }
      function jd(t, n) {
        if (xe && n.memoizedState === null && (t = n.alternate, t !== null && (t = t.memoizedState, t !== null && (t = t.dehydrated, t !== null))))
          try {
            W0(t);
          } catch (l) {
            jt(n, n.return, l);
          }
      }
      function Sg(t) {
        switch (t.tag) {
          case 31:
          case 13:
          case 19:
            var n = t.stateNode;
            return n === null && (n = t.stateNode = new Zf()), n;
          case 22:
            return t = t.stateNode, n = t._retryCache, n === null && (n = t._retryCache = new Zf()), n;
          default:
            throw Error(i(435, t.tag));
        }
      }
      function es(t, n) {
        var l = Sg(t);
        n.forEach(function(o) {
          if (!l.has(o)) {
            l.add(o);
            var f = jg.bind(null, t, o);
            o.then(f, f);
          }
        });
      }
      function ve(t, n) {
        var l = n.deletions;
        if (l !== null)
          for (var o = 0; o < l.length; o++) {
            var f = l[o], p = t, w = n;
            if (ye) {
              var D = w;
              t: for (; D !== null; ) {
                switch (D.tag) {
                  case 27:
                    if (re) {
                      if (Za(D.type)) {
                        ae = D.stateNode, je = !1;
                        break t;
                      }
                      break;
                    }
                  case 5:
                    ae = D.stateNode, je = !1;
                    break t;
                  case 3:
                  case 4:
                    ae = D.stateNode.containerInfo, je = !0;
                    break t;
                }
                D = D.return;
              }
              if (ae === null) throw Error(i(160));
              lo(p, w, f), ae = null, je = !1;
            } else lo(p, w, f);
            p = f.alternate, p !== null && (p.return = null), f.return = null;
          }
        if (n.subtreeFlags & 13886)
          for (n = n.child; n !== null; )
            Ad(n, t), n = n.sibling;
      }
      function Ad(t, n) {
        var l = t.alternate, o = t.flags;
        switch (t.tag) {
          case 0:
          case 11:
          case 14:
          case 15:
            ve(n, t), Se(t), o & 4 && ($n(3, t, t.return), ql(3, t), $n(5, t, t.return));
            break;
          case 1:
            ve(n, t), Se(t), o & 512 && (ne || l === null || gn(l, l.return)), o & 64 && Bn && (t = t.updateQueue, t !== null && (o = t.callbacks, o !== null && (l = t.shared.hiddenCallbacks, t.shared.hiddenCallbacks = l === null ? o : l.concat(o))));
            break;
          case 26:
            if (sn) {
              var f = on;
              if (ve(n, t), Se(t), o & 512 && (ne || l === null || gn(l, l.return)), o & 4) {
                o = l !== null ? l.memoizedState : null;
                var p = t.memoizedState;
                l === null ? p === null ? t.stateNode === null ? t.stateNode = sb(
                  f,
                  t.type,
                  t.memoizedProps,
                  t
                ) : Of(
                  f,
                  t.type,
                  t.stateNode
                ) : t.stateNode = jf(
                  f,
                  p,
                  t.memoizedProps
                ) : o !== p ? (o === null ? l.stateNode !== null && Rf(l.stateNode) : Af(o), p === null ? Of(
                  f,
                  t.type,
                  t.stateNode
                ) : jf(
                  f,
                  p,
                  t.memoizedProps
                )) : p === null && t.stateNode !== null && eo(
                  t,
                  t.memoizedProps,
                  l.memoizedProps
                );
              }
              break;
            }
          case 27:
            if (re) {
              ve(n, t), Se(t), o & 512 && (ne || l === null || gn(l, l.return)), l !== null && o & 4 && eo(
                t,
                t.memoizedProps,
                l.memoizedProps
              );
              break;
            }
          case 5:
            if (ve(n, t), Se(t), o & 512 && (ne || l === null || gn(l, l.return)), ye) {
              if (t.flags & 32) {
                f = t.stateNode;
                try {
                  wf(f);
                } catch (nt) {
                  jt(t, t.return, nt);
                }
              }
              o & 4 && t.stateNode != null && (f = t.memoizedProps, eo(
                t,
                f,
                l !== null ? l.memoizedProps : f
              )), o & 1024 && (Zo = !0);
            } else
              bn && t.alternate !== null && (t.alternate.stateNode = t.stateNode);
            break;
          case 6:
            if (ve(n, t), Se(t), o & 4 && ye) {
              if (t.stateNode === null)
                throw Error(i(162));
              o = t.memoizedProps, l = l !== null ? l.memoizedProps : o, f = t.stateNode;
              try {
                p0(f, l, o);
              } catch (nt) {
                jt(t, t.return, nt);
              }
            }
            break;
          case 3:
            if (sn ? (ob(), f = on, on = Mo(n.containerInfo), ve(n, t), on = f) : ve(n, t), Se(t), o & 4) {
              if (ye && xe && l !== null && l.memoizedState.isDehydrated)
                try {
                  $0(n.containerInfo);
                } catch (nt) {
                  jt(t, t.return, nt);
                }
              if (bn) {
                o = n.containerInfo, l = n.pendingChildren;
                try {
                  Sf(o, l);
                } catch (nt) {
                  jt(t, t.return, nt);
                }
              }
            }
            Zo && (Zo = !1, Od(t));
            break;
          case 4:
            sn ? (l = on, on = Mo(
              t.stateNode.containerInfo
            ), ve(n, t), Se(t), on = l) : (ve(n, t), Se(t)), o & 4 && bn && Nd(
              t.stateNode,
              t,
              t.stateNode.pendingChildren
            );
            break;
          case 12:
            ve(n, t), Se(t);
            break;
          case 31:
            ve(n, t), Se(t), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, es(t, o)));
            break;
          case 13:
            ve(n, t), Se(t), t.child.flags & 8192 && t.memoizedState !== null != (l !== null && l.memoizedState !== null) && (Ts = Me()), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, es(t, o)));
            break;
          case 22:
            f = t.memoizedState !== null;
            var w = l !== null && l.memoizedState !== null, D = Bn, I = ne;
            if (Bn = D || f, ne = I || w, ve(n, t), ne = I, Bn = D, Se(t), o & 8192 && (n = t.stateNode, n._visibility = f ? n._visibility & -2 : n._visibility | 1, f && (l === null || w || Bn || ne || wa(t)), ye)) {
              t: if (l = null, ye)
                for (n = t; ; ) {
                  if (n.tag === 5 || sn && n.tag === 26) {
                    if (l === null) {
                      w = l = n;
                      try {
                        p = w.stateNode, f ? w0(p) : k0(
                          w.stateNode,
                          w.memoizedProps
                        );
                      } catch (nt) {
                        jt(w, w.return, nt);
                      }
                    }
                  } else if (n.tag === 6) {
                    if (l === null) {
                      w = n;
                      try {
                        var tt = w.stateNode;
                        f ? _0(tt) : S0(tt, w.memoizedProps);
                      } catch (nt) {
                        jt(w, w.return, nt);
                      }
                    }
                  } else if (n.tag === 18) {
                    if (l === null) {
                      w = n;
                      try {
                        var lt = w.stateNode;
                        f ? nb(lt) : ab(w.stateNode);
                      } catch (nt) {
                        jt(w, w.return, nt);
                      }
                    }
                  } else if ((n.tag !== 22 && n.tag !== 23 || n.memoizedState === null || n === t) && n.child !== null) {
                    n.child.return = n, n = n.child;
                    continue;
                  }
                  if (n === t) break t;
                  for (; n.sibling === null; ) {
                    if (n.return === null || n.return === t)
                      break t;
                    l === n && (l = null), n = n.return;
                  }
                  l === n && (l = null), n.sibling.return = n.return, n = n.sibling;
                }
            }
            o & 4 && (o = t.updateQueue, o !== null && (l = o.retryQueue, l !== null && (o.retryQueue = null, es(t, l))));
            break;
          case 19:
            ve(n, t), Se(t), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, es(t, o)));
            break;
          case 30:
            break;
          case 21:
            break;
          default:
            ve(n, t), Se(t);
        }
      }
      function Se(t) {
        var n = t.flags;
        if (n & 2) {
          try {
            for (var l, o = t.return; o !== null; ) {
              if (Ed(o)) {
                l = o;
                break;
              }
              o = o.return;
            }
            if (ye) {
              if (l == null) throw Error(i(160));
              switch (l.tag) {
                case 27:
                  if (re) {
                    var f = l.stateNode, p = no(t);
                    ts(t, p, f);
                    break;
                  }
                case 5:
                  var w = l.stateNode;
                  l.flags & 32 && (wf(w), l.flags &= -33);
                  var D = no(t);
                  ts(t, D, w);
                  break;
                case 3:
                case 4:
                  var I = l.stateNode.containerInfo, tt = no(t);
                  ao(
                    t,
                    tt,
                    I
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
        n & 4096 && (t.flags &= -4097);
      }
      function Od(t) {
        if (t.subtreeFlags & 1024)
          for (t = t.child; t !== null; ) {
            var n = t;
            Od(n), n.tag === 5 && n.flags & 1024 && a0(n.stateNode), t = t.sibling;
          }
      }
      function Cn(t, n) {
        if (n.subtreeFlags & 8772)
          for (n = n.child; n !== null; )
            Td(t, n.alternate, n), n = n.sibling;
      }
      function wa(t) {
        for (t = t.child; t !== null; ) {
          var n = t;
          switch (n.tag) {
            case 0:
            case 11:
            case 14:
            case 15:
              $n(4, n, n.return), wa(n);
              break;
            case 1:
              gn(n, n.return);
              var l = n.stateNode;
              typeof l.componentWillUnmount == "function" && kd(
                n,
                n.return,
                l
              ), wa(n);
              break;
            case 27:
              re && Hf(n.stateNode);
            case 26:
            case 5:
              gn(n, n.return), wa(n);
              break;
            case 22:
              n.memoizedState === null && wa(n);
              break;
            case 30:
              wa(n);
              break;
            default:
              wa(n);
          }
          t = t.sibling;
        }
      }
      function Mn(t, n, l) {
        for (l = l && (n.subtreeFlags & 8772) !== 0, n = n.child; n !== null; ) {
          var o = n.alternate, f = t, p = n, w = p.flags;
          switch (p.tag) {
            case 0:
            case 11:
            case 15:
              Mn(
                f,
                p,
                l
              ), ql(4, p);
              break;
            case 1:
              if (Mn(
                f,
                p,
                l
              ), o = p, f = o.stateNode, typeof f.componentDidMount == "function")
                try {
                  f.componentDidMount();
                } catch (tt) {
                  jt(o, o.return, tt);
                }
              if (o = p, f = o.updateQueue, f !== null) {
                var D = o.stateNode;
                try {
                  var I = f.shared.hiddenCallbacks;
                  if (I !== null)
                    for (f.shared.hiddenCallbacks = null, f = 0; f < I.length; f++)
                      pu(I[f], D);
                } catch (tt) {
                  jt(o, o.return, tt);
                }
              }
              l && w & 64 && _d(p), Ll(p, p.return);
              break;
            case 27:
              re && zd(p);
            case 26:
            case 5:
              Mn(
                f,
                p,
                l
              ), l && o === null && w & 4 && Sd(p), Ll(p, p.return);
              break;
            case 12:
              Mn(
                f,
                p,
                l
              );
              break;
            case 31:
              Mn(
                f,
                p,
                l
              ), l && w & 4 && Md(f, p);
              break;
            case 13:
              Mn(
                f,
                p,
                l
              ), l && w & 4 && jd(f, p);
              break;
            case 22:
              p.memoizedState === null && Mn(
                f,
                p,
                l
              ), Ll(p, p.return);
              break;
            case 30:
              break;
            default:
              Mn(
                f,
                p,
                l
              );
          }
          n = n.sibling;
        }
      }
      function ro(t, n) {
        var l = null;
        t !== null && t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), t = null, n.memoizedState !== null && n.memoizedState.cachePool !== null && (t = n.memoizedState.cachePool.pool), t !== l && (t != null && t.refCount++, l != null && en(l));
      }
      function so(t, n) {
        t = null, n.alternate !== null && (t = n.alternate.memoizedState.cache), n = n.memoizedState.cache, n !== t && (n.refCount++, t != null && en(t));
      }
      function rn(t, n, l, o) {
        if (n.subtreeFlags & 10256)
          for (n = n.child; n !== null; )
            Rd(
              t,
              n,
              l,
              o
            ), n = n.sibling;
      }
      function Rd(t, n, l, o) {
        var f = n.flags;
        switch (n.tag) {
          case 0:
          case 11:
          case 15:
            rn(
              t,
              n,
              l,
              o
            ), f & 2048 && ql(9, n);
            break;
          case 1:
            rn(
              t,
              n,
              l,
              o
            );
            break;
          case 3:
            rn(
              t,
              n,
              l,
              o
            ), f & 2048 && (t = null, n.alternate !== null && (t = n.alternate.memoizedState.cache), n = n.memoizedState.cache, n !== t && (n.refCount++, t != null && en(t)));
            break;
          case 12:
            if (f & 2048) {
              rn(
                t,
                n,
                l,
                o
              ), t = n.stateNode;
              try {
                var p = n.memoizedProps, w = p.id, D = p.onPostCommit;
                typeof D == "function" && D(
                  w,
                  n.alternate === null ? "mount" : "update",
                  t.passiveEffectDuration,
                  -0
                );
              } catch (I) {
                jt(n, n.return, I);
              }
            } else
              rn(
                t,
                n,
                l,
                o
              );
            break;
          case 31:
            rn(
              t,
              n,
              l,
              o
            );
            break;
          case 13:
            rn(
              t,
              n,
              l,
              o
            );
            break;
          case 23:
            break;
          case 22:
            p = n.stateNode, w = n.alternate, n.memoizedState !== null ? p._visibility & 2 ? rn(
              t,
              n,
              l,
              o
            ) : Gl(
              t,
              n
            ) : p._visibility & 2 ? rn(
              t,
              n,
              l,
              o
            ) : (p._visibility |= 2, Ga(
              t,
              n,
              l,
              o,
              (n.subtreeFlags & 10256) !== 0 || !1
            )), f & 2048 && ro(w, n);
            break;
          case 24:
            rn(
              t,
              n,
              l,
              o
            ), f & 2048 && so(n.alternate, n);
            break;
          default:
            rn(
              t,
              n,
              l,
              o
            );
        }
      }
      function Ga(t, n, l, o, f) {
        for (f = f && ((n.subtreeFlags & 10256) !== 0 || !1), n = n.child; n !== null; ) {
          var p = t, w = n, D = l, I = o, tt = w.flags;
          switch (w.tag) {
            case 0:
            case 11:
            case 15:
              Ga(
                p,
                w,
                D,
                I,
                f
              ), ql(8, w);
              break;
            case 23:
              break;
            case 22:
              var lt = w.stateNode;
              w.memoizedState !== null ? lt._visibility & 2 ? Ga(
                p,
                w,
                D,
                I,
                f
              ) : Gl(
                p,
                w
              ) : (lt._visibility |= 2, Ga(
                p,
                w,
                D,
                I,
                f
              )), f && tt & 2048 && ro(
                w.alternate,
                w
              );
              break;
            case 24:
              Ga(
                p,
                w,
                D,
                I,
                f
              ), f && tt & 2048 && so(w.alternate, w);
              break;
            default:
              Ga(
                p,
                w,
                D,
                I,
                f
              );
          }
          n = n.sibling;
        }
      }
      function Gl(t, n) {
        if (n.subtreeFlags & 10256)
          for (n = n.child; n !== null; ) {
            var l = t, o = n, f = o.flags;
            switch (o.tag) {
              case 22:
                Gl(l, o), f & 2048 && ro(
                  o.alternate,
                  o
                );
                break;
              case 24:
                Gl(l, o), f & 2048 && so(
                  o.alternate,
                  o
                );
                break;
              default:
                Gl(l, o);
            }
            n = n.sibling;
          }
      }
      function _a(t, n, l) {
        if (t.subtreeFlags & il)
          for (t = t.child; t !== null; )
            Dd(
              t,
              n,
              l
            ), t = t.sibling;
      }
      function Dd(t, n, l) {
        switch (t.tag) {
          case 26:
            if (_a(
              t,
              n,
              l
            ), t.flags & il)
              if (t.memoizedState !== null)
                ub(
                  l,
                  on,
                  t.memoizedState,
                  t.memoizedProps
                );
              else {
                var o = t.stateNode, f = t.type;
                t = t.memoizedProps, ((n & 335544128) === n || zo(f, t)) && xf(l, o, f, t);
              }
            break;
          case 5:
            _a(
              t,
              n,
              l
            ), t.flags & il && (o = t.stateNode, f = t.type, t = t.memoizedProps, ((n & 335544128) === n || zo(f, t)) && xf(l, o, f, t));
            break;
          case 3:
          case 4:
            sn ? (o = on, on = Mo(
              t.stateNode.containerInfo
            ), _a(
              t,
              n,
              l
            ), on = o) : _a(
              t,
              n,
              l
            );
            break;
          case 22:
            t.memoizedState === null && (o = t.alternate, o !== null && o.memoizedState !== null ? (o = il, il = 16777216, _a(
              t,
              n,
              l
            ), il = o) : _a(
              t,
              n,
              l
            ));
            break;
          default:
            _a(
              t,
              n,
              l
            );
        }
      }
      function Bd(t) {
        var n = t.alternate;
        if (n !== null && (t = n.child, t !== null)) {
          n.child = null;
          do
            n = t.sibling, t.sibling = null, t = n;
          while (t !== null);
        }
      }
      function Yl(t) {
        var n = t.deletions;
        if ((t.flags & 16) !== 0) {
          if (n !== null)
            for (var l = 0; l < n.length; l++) {
              var o = n[l];
              ue = o, Ud(
                o,
                t
              );
            }
          Bd(t);
        }
        if (t.subtreeFlags & 10256)
          for (t = t.child; t !== null; )
            Hd(t), t = t.sibling;
      }
      function Hd(t) {
        switch (t.tag) {
          case 0:
          case 11:
          case 15:
            Yl(t), t.flags & 2048 && $n(9, t, t.return);
            break;
          case 3:
            Yl(t);
            break;
          case 12:
            Yl(t);
            break;
          case 22:
            var n = t.stateNode;
            t.memoizedState !== null && n._visibility & 2 && (t.return === null || t.return.tag !== 13) ? (n._visibility &= -3, ns(t)) : Yl(t);
            break;
          default:
            Yl(t);
        }
      }
      function ns(t) {
        var n = t.deletions;
        if ((t.flags & 16) !== 0) {
          if (n !== null)
            for (var l = 0; l < n.length; l++) {
              var o = n[l];
              ue = o, Ud(
                o,
                t
              );
            }
          Bd(t);
        }
        for (t = t.child; t !== null; ) {
          switch (n = t, n.tag) {
            case 0:
            case 11:
            case 15:
              $n(8, n, n.return), ns(n);
              break;
            case 22:
              l = n.stateNode, l._visibility & 2 && (l._visibility &= -3, ns(n));
              break;
            default:
              ns(n);
          }
          t = t.sibling;
        }
      }
      function Ud(t, n) {
        for (; ue !== null; ) {
          var l = ue;
          switch (l.tag) {
            case 0:
            case 11:
            case 15:
              $n(8, l, n);
              break;
            case 23:
            case 22:
              if (l.memoizedState !== null && l.memoizedState.cachePool !== null) {
                var o = l.memoizedState.cachePool.pool;
                o != null && o.refCount++;
              }
              break;
            case 24:
              en(l.memoizedState.cache);
          }
          if (o = l.child, o !== null) o.return = l, ue = o;
          else
            t: for (l = t; ue !== null; ) {
              o = ue;
              var f = o.sibling, p = o.return;
              if (Cd(o), o === l) {
                ue = null;
                break t;
              }
              if (f !== null) {
                f.return = p, ue = f;
                break t;
              }
              ue = p;
            }
        }
      }
      function io(t) {
        var n = Jg(t);
        if (n != null) {
          if (typeof n.memoizedProps["data-testname"] != "string")
            throw Error(i(364));
          return n;
        }
        if (t = s0(t), t === null) throw Error(i(362));
        return t.stateNode.current;
      }
      function oo(t, n) {
        var l = t.tag;
        switch (n.$$typeof) {
          case ks:
            if (t.type === n.value) return !0;
            break;
          case Ss:
            t: {
              for (n = n.value, t = [t, 0], l = 0; l < t.length; ) {
                var o = t[l++], f = o.tag, p = t[l++], w = n[p];
                if (f !== 5 && f !== 26 && f !== 27 || !Xl(o)) {
                  for (; w != null && oo(o, w); )
                    p++, w = n[p];
                  if (p === n.length) {
                    n = !0;
                    break t;
                  } else
                    for (o = o.child; o !== null; )
                      t.push(o, p), o = o.sibling;
                }
              }
              n = !1;
            }
            return n;
          case Es:
            if ((l === 5 || l === 26 || l === 27) && c0(t.stateNode, n.value))
              return !0;
            break;
          case zs:
            if ((l === 5 || l === 6 || l === 26 || l === 27) && (t = o0(t), t !== null && 0 <= t.indexOf(n.value)))
              return !0;
            break;
          case Ns:
            if ((l === 5 || l === 26 || l === 27) && (t = t.memoizedProps["data-testname"], typeof t == "string" && t.toLowerCase() === n.value.toLowerCase()))
              return !0;
            break;
          default:
            throw Error(i(365));
        }
        return !1;
      }
      function co(t) {
        switch (t.$$typeof) {
          case ks:
            return "<" + (h(t.value) || "Unknown") + ">";
          case Ss:
            return ":has(" + (co(t) || "") + ")";
          case Es:
            return '[role="' + t.value + '"]';
          case zs:
            return '"' + t.value + '"';
          case Ns:
            return '[data-testname="' + t.value + '"]';
          default:
            throw Error(i(365));
        }
      }
      function qd(t, n) {
        var l = [];
        t = [t, 0];
        for (var o = 0; o < t.length; ) {
          var f = t[o++], p = f.tag, w = t[o++], D = n[w];
          if (p !== 5 && p !== 26 && p !== 27 || !Xl(f)) {
            for (; D != null && oo(f, D); )
              w++, D = n[w];
            if (w === n.length) l.push(f);
            else
              for (f = f.child; f !== null; )
                t.push(f, w), f = f.sibling;
          }
        }
        return l;
      }
      function uo(t, n) {
        if (!Ql) throw Error(i(363));
        t = io(t), t = qd(t, n), n = [], t = Array.from(t);
        for (var l = 0; l < t.length; ) {
          var o = t[l++], f = o.tag;
          if (f === 5 || f === 26 || f === 27)
            Xl(o) || n.push(o.stateNode);
          else
            for (o = o.child; o !== null; )
              t.push(o), o = o.sibling;
        }
        return n;
      }
      function De() {
        return (Nt & 2) !== 0 && Tt !== 0 ? Tt & -Tt : mt.T !== null ? Cl() : Fg();
      }
      function Ld() {
        if (Ye === 0)
          if ((Tt & 536870912) === 0 || Mt) {
            var t = us;
            us <<= 1, (us & 3932160) === 0 && (us = 262144), Ye = t;
          } else Ye = 536870912;
        return t = Le.current, t !== null && (t.flags |= 32), Ye;
      }
      function Ce(t, n, l) {
        (t === Bt && (Rt === 2 || Rt === 9) || t.cancelPendingCommit !== null) && (Ya(t, 0), Fn(
          t,
          Tt,
          Ye,
          !1
        )), J(t, l), ((Nt & 2) === 0 || t !== Bt) && (t === Bt && ((Nt & 2) === 0 && (Aa |= l), Ft === 4 && Fn(
          t,
          Tt,
          Ye,
          !1
        )), _e(t));
      }
      function Gd(t, n, l) {
        if ((Nt & 6) !== 0) throw Error(i(327));
        var o = !l && (n & 127) === 0 && (n & t.expiredLanes) === 0 || E(t, n), f = o ? zg(t, n) : mo(t, n, !0), p = o;
        do {
          if (f === 0) {
            ol && !o && Fn(t, n, 0, !1);
            break;
          } else {
            if (l = t.current.alternate, p && !Eg(l)) {
              f = mo(t, n, !1), p = !1;
              continue;
            }
            if (f === 2) {
              if (p = n, t.errorRecoveryDisabledLanes & p)
                var w = 0;
              else
                w = t.pendingLanes & -536870913, w = w !== 0 ? w : w & 536870912 ? 536870912 : 0;
              if (w !== 0) {
                n = w;
                t: {
                  var D = t;
                  f = er;
                  var I = xe && D.current.memoizedState.isDehydrated;
                  if (I && (Ya(D, w).flags |= 256), w = mo(
                    D,
                    w,
                    !1
                  ), w !== 2) {
                    if (Jo && !I) {
                      D.errorRecoveryDisabledLanes |= p, Aa |= p, f = 4;
                      break t;
                    }
                    p = Ae, Ae = f, p !== null && (Ae === null ? Ae = p : Ae.push.apply(
                      Ae,
                      p
                    ));
                  }
                  f = w;
                }
                if (p = !1, f !== 2) continue;
              }
            }
            if (f === 1) {
              Ya(t, 0), Fn(t, n, 0, !0);
              break;
            }
            t: {
              switch (o = t, p = f, p) {
                case 0:
                case 1:
                  throw Error(i(345));
                case 4:
                  if ((n & 4194048) !== n) break;
                case 6:
                  Fn(
                    o,
                    n,
                    Ye,
                    !aa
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
              if ((n & 62914560) === n && (f = Ts + 300 - Me(), 10 < f)) {
                if (Fn(
                  o,
                  n,
                  Ye,
                  !aa
                ), Y(o, 0, !0) !== 0) break t;
                Un = n, o.timeoutHandle = Xg(
                  Yd.bind(
                    null,
                    o,
                    l,
                    Ae,
                    Cs,
                    Fo,
                    n,
                    Ye,
                    Aa,
                    cl,
                    aa,
                    p,
                    "Throttled",
                    -0,
                    0
                  ),
                  f
                );
                break t;
              }
              Yd(
                o,
                l,
                Ae,
                Cs,
                Fo,
                n,
                Ye,
                Aa,
                cl,
                aa,
                p,
                null,
                -0,
                0
              );
            }
          }
          break;
        } while (!0);
        _e(t);
      }
      function Yd(t, n, l, o, f, p, w, D, I, tt, lt, nt, it, wt) {
        if (t.timeoutHandle = Sa, nt = n.subtreeFlags, nt & 8192 || (nt & 16785408) === 16785408) {
          nt = e0(), Dd(
            n,
            p,
            nt
          );
          var he = (p & 62914560) === p ? Ts - Me() : (p & 4194048) === p ? Jf - Me() : 0;
          if (he = n0(
            nt,
            he
          ), he !== null) {
            Un = p, t.cancelPendingCommit = he(
              Wd.bind(
                null,
                t,
                n,
                p,
                l,
                o,
                f,
                w,
                D,
                I,
                lt,
                nt,
                null,
                it,
                wt
              )
            ), Fn(t, p, w, !tt);
            return;
          }
        }
        Wd(
          t,
          n,
          p,
          l,
          o,
          f,
          w,
          D,
          I
        );
      }
      function Eg(t) {
        for (var n = t; ; ) {
          var l = n.tag;
          if ((l === 0 || l === 11 || l === 15) && n.flags & 16384 && (l = n.updateQueue, l !== null && (l = l.stores, l !== null)))
            for (var o = 0; o < l.length; o++) {
              var f = l[o], p = f.getSnapshot;
              f = f.value;
              try {
                if (!qe(p(), f)) return !1;
              } catch {
                return !1;
              }
            }
          if (l = n.child, n.subtreeFlags & 16384 && l !== null)
            l.return = n, n = l;
          else {
            if (n === t) break;
            for (; n.sibling === null; ) {
              if (n.return === null || n.return === t) return !0;
              n = n.return;
            }
            n.sibling.return = n.return, n = n.sibling;
          }
        }
        return !0;
      }
      function Fn(t, n, l, o) {
        n &= ~$o, n &= ~Aa, t.suspendedLanes |= n, t.pingedLanes &= ~n, o && (t.warmLanes |= n), o = t.expirationTimes;
        for (var f = n; 0 < f; ) {
          var p = 31 - He(f), w = 1 << p;
          o[p] = -1, f &= ~w;
        }
        l !== 0 && x(t, l, n);
      }
      function Kd() {
        return (Nt & 6) === 0 ? (En(0), !1) : !0;
      }
      function fo() {
        if (zt !== null) {
          if (Rt === 0)
            var t = zt.return;
          else
            t = zt, Rn = Na = null, Ai(t), nl = null, Wl = 0, t = zt;
          for (; t !== null; )
            wd(t.alternate, t), t = t.return;
          zt = null;
        }
      }
      function Ya(t, n) {
        var l = t.timeoutHandle;
        l !== Sa && (t.timeoutHandle = Sa, Zg(l)), l = t.cancelPendingCommit, l !== null && (t.cancelPendingCommit = null, l()), Un = 0, fo(), Bt = t, zt = l = jn(t.current, null), Tt = n, Rt = 0, Ge = null, aa = !1, ol = E(t, n), Jo = !1, cl = Ye = $o = Aa = la = Ft = 0, Ae = er = null, Fo = !1, (n & 8) !== 0 && (n |= n & 32);
        var o = t.entangledLanes;
        if (o !== 0)
          for (t = t.entanglements, o &= n; 0 < o; ) {
            var f = 31 - He(o), p = 1 << f;
            n |= t[f], o &= ~p;
          }
        return Hn = n, Ur(), l;
      }
      function Vd(t, n) {
        _t = null, mt.H = Pl, n === el || n === vs ? (n = kt(), Rt = 3) : n === Lo ? (n = kt(), Rt = 4) : Rt = n === Qo ? 8 : n !== null && typeof n == "object" && typeof n.then == "function" ? 6 : 1, Ge = n, zt === null && (Ft = 1, Jr(
          t,
          W(n, t.current)
        ));
      }
      function Qd() {
        var t = Le.current;
        return t === null ? !0 : (Tt & 4194048) === Tt ? Fe === null : (Tt & 62914560) === Tt || (Tt & 536870912) !== 0 ? t === Fe : !1;
      }
      function Xd() {
        var t = mt.H;
        return mt.H = Pl, t === null ? Pl : t;
      }
      function Zd() {
        var t = mt.A;
        return mt.A = Eb, t;
      }
      function as() {
        Ft = 4, aa || (Tt & 4194048) !== Tt && Le.current !== null || (ol = !0), (la & 134217727) === 0 && (Aa & 134217727) === 0 || Bt === null || Fn(
          Bt,
          Tt,
          Ye,
          !1
        );
      }
      function mo(t, n, l) {
        var o = Nt;
        Nt |= 2;
        var f = Xd(), p = Zd();
        (Bt !== t || Tt !== n) && (Cs = null, Ya(t, n)), n = !1;
        var w = Ft;
        t: do
          try {
            if (Rt !== 0 && zt !== null) {
              var D = zt, I = Ge;
              switch (Rt) {
                case 8:
                  fo(), w = 6;
                  break t;
                case 3:
                case 2:
                case 9:
                case 6:
                  Le.current === null && (n = !0);
                  var tt = Rt;
                  if (Rt = 0, Ge = null, Ka(t, D, I, tt), l && ol) {
                    w = 0;
                    break t;
                  }
                  break;
                default:
                  tt = Rt, Rt = 0, Ge = null, Ka(t, D, I, tt);
              }
            }
            Ng(), w = Ft;
            break;
          } catch (lt) {
            Vd(t, lt);
          }
        while (!0);
        return n && t.shellSuspendCounter++, Rn = Na = null, Nt = o, mt.H = f, mt.A = p, zt === null && (Bt = null, Tt = 0, Ur()), w;
      }
      function Ng() {
        for (; zt !== null; ) Jd(zt);
      }
      function zg(t, n) {
        var l = Nt;
        Nt |= 2;
        var o = Xd(), f = Zd();
        Bt !== t || Tt !== n ? (Cs = null, nr = Me() + 500, Ya(t, n)) : ol = E(
          t,
          n
        );
        t: do
          try {
            if (Rt !== 0 && zt !== null) {
              n = zt;
              var p = Ge;
              e: switch (Rt) {
                case 1:
                  Rt = 0, Ge = null, Ka(t, n, p, 1);
                  break;
                case 2:
                case 9:
                  if (jl(p)) {
                    Rt = 0, Ge = null, $d(n);
                    break;
                  }
                  n = function() {
                    Rt !== 2 && Rt !== 9 || Bt !== t || (Rt = 7), _e(t);
                  }, p.then(n, n);
                  break t;
                case 3:
                  Rt = 7;
                  break t;
                case 4:
                  Rt = 5;
                  break t;
                case 7:
                  jl(p) ? (Rt = 0, Ge = null, $d(n)) : (Rt = 0, Ge = null, Ka(t, n, p, 7));
                  break;
                case 5:
                  var w = null;
                  switch (zt.tag) {
                    case 26:
                      w = zt.memoizedState;
                    case 5:
                    case 27:
                      var D = zt, I = D.type, tt = D.pendingProps;
                      if (w ? Df(w) : yf(D.stateNode, I, tt)) {
                        Rt = 0, Ge = null;
                        var lt = D.sibling;
                        if (lt !== null) zt = lt;
                        else {
                          var nt = D.return;
                          nt !== null ? (zt = nt, ls(nt)) : zt = null;
                        }
                        break e;
                      }
                  }
                  Rt = 0, Ge = null, Ka(t, n, p, 5);
                  break;
                case 6:
                  Rt = 0, Ge = null, Ka(t, n, p, 6);
                  break;
                case 8:
                  fo(), Ft = 6;
                  break t;
                default:
                  throw Error(i(462));
              }
            }
            Tg();
            break;
          } catch (it) {
            Vd(t, it);
          }
        while (!0);
        return Rn = Na = null, mt.H = o, mt.A = f, Nt = l, zt !== null ? 0 : (Bt = null, Tt = 0, Ur(), Ft);
      }
      function Tg() {
        for (; zt !== null && !pb(); )
          Jd(zt);
      }
      function Jd(t) {
        var n = gd(
          t.alternate,
          t,
          Hn
        );
        t.memoizedProps = t.pendingProps, n === null ? ls(t) : zt = n;
      }
      function $d(t) {
        var n = t, l = n.alternate;
        switch (n.tag) {
          case 15:
          case 0:
            n = ud(
              l,
              n,
              n.pendingProps,
              n.type,
              void 0,
              Tt
            );
            break;
          case 11:
            n = ud(
              l,
              n,
              n.pendingProps,
              n.type.render,
              n.ref,
              Tt
            );
            break;
          case 5:
            Ai(n);
          default:
            wd(l, n), n = zt = rf(n, Hn), n = gd(l, n, Hn);
        }
        t.memoizedProps = t.pendingProps, n === null ? ls(t) : zt = n;
      }
      function Ka(t, n, l, o) {
        Rn = Na = null, Ai(n), nl = null, Wl = 0;
        var f = n.return;
        try {
          if (vg(
            t,
            f,
            n,
            l,
            Tt
          )) {
            Ft = 1, Jr(
              t,
              W(l, t.current)
            ), zt = null;
            return;
          }
        } catch (p) {
          if (f !== null) throw zt = f, p;
          Ft = 1, Jr(
            t,
            W(l, t.current)
          ), zt = null;
          return;
        }
        n.flags & 32768 ? (Mt || o === 1 ? t = !0 : ol || (Tt & 536870912) !== 0 ? t = !1 : (aa = t = !0, (o === 2 || o === 9 || o === 3 || o === 6) && (o = Le.current, o !== null && o.tag === 13 && (o.flags |= 16384))), Fd(n, t)) : ls(n);
      }
      function ls(t) {
        var n = t;
        do {
          if ((n.flags & 32768) !== 0) {
            Fd(
              n,
              aa
            );
            return;
          }
          t = n.return;
          var l = wg(
            n.alternate,
            n,
            Hn
          );
          if (l !== null) {
            zt = l;
            return;
          }
          if (n = n.sibling, n !== null) {
            zt = n;
            return;
          }
          zt = n = t;
        } while (n !== null);
        Ft === 0 && (Ft = 5);
      }
      function Fd(t, n) {
        do {
          var l = _g(t.alternate, t);
          if (l !== null) {
            l.flags &= 32767, zt = l;
            return;
          }
          if (l = t.return, l !== null && (l.flags |= 32768, l.subtreeFlags = 0, l.deletions = null), !n && (t = t.sibling, t !== null)) {
            zt = t;
            return;
          }
          zt = t = l;
        } while (t !== null);
        Ft = 6, zt = null;
      }
      function Wd(t, n, l, o, f, p, w, D, I) {
        t.cancelPendingCommit = null;
        do
          Kl();
        while (se !== 0);
        if ((Nt & 6) !== 0) throw Error(i(327));
        if (n !== null) {
          if (n === t.current)
            throw Error(i(177));
          if (p = n.lanes | n.childLanes, p |= Go, _(
            t,
            l,
            p,
            w,
            D,
            I
          ), t === Bt && (zt = Bt = null, Tt = 0), ul = n, sa = t, Un = l, Wo = p, Io = f, $f = o, (n.subtreeFlags & 10256) !== 0 || (n.flags & 10256) !== 0 ? (t.callbackNode = null, t.callbackPriority = 0, Ag(Oo, function() {
            return nf(), null;
          })) : (t.callbackNode = null, t.callbackPriority = 0), o = (n.flags & 13878) !== 0, (n.subtreeFlags & 13878) !== 0 || o) {
            o = mt.T, mt.T = null, f = On(), ce(2), w = Nt, Nt |= 4;
            try {
              kg(t, n, l);
            } finally {
              Nt = w, ce(f), mt.T = o;
            }
          }
          se = 1, Id(), Pd(), tf();
        }
      }
      function Id() {
        if (se === 1) {
          se = 0;
          var t = sa, n = ul, l = (n.flags & 13878) !== 0;
          if ((n.subtreeFlags & 13878) !== 0 || l) {
            l = mt.T, mt.T = null;
            var o = On();
            ce(2);
            var f = Nt;
            Nt |= 4;
            try {
              Ad(n, t), Vg(t.containerInfo);
            } finally {
              Nt = f, ce(o), mt.T = l;
            }
          }
          t.current = n, se = 2;
        }
      }
      function Pd() {
        if (se === 2) {
          se = 0;
          var t = sa, n = ul, l = (n.flags & 8772) !== 0;
          if ((n.subtreeFlags & 8772) !== 0 || l) {
            l = mt.T, mt.T = null;
            var o = On();
            ce(2);
            var f = Nt;
            Nt |= 4;
            try {
              Td(t, n.alternate, n);
            } finally {
              Nt = f, ce(o), mt.T = l;
            }
          }
          se = 3;
        }
      }
      function tf() {
        if (se === 4 || se === 3) {
          se = 0, hb();
          var t = sa, n = ul, l = Un, o = $f;
          (n.subtreeFlags & 10256) !== 0 || (n.flags & 10256) !== 0 ? se = 5 : (se = 0, ul = sa = null, ef(t, t.pendingLanes));
          var f = t.pendingLanes;
          if (f === 0 && (ra = null), O(l), n = n.stateNode, Ue && typeof Ue.onCommitFiberRoot == "function")
            try {
              Ue.onCommitFiberRoot(
                Zl,
                n,
                void 0,
                (n.current.flags & 128) === 128
              );
            } catch {
            }
          if (o !== null) {
            n = mt.T, f = On(), ce(2), mt.T = null;
            try {
              for (var p = t.onRecoverableError, w = 0; w < o.length; w++) {
                var D = o[w];
                p(D.value, {
                  componentStack: D.stack
                });
              }
            } finally {
              mt.T = n, ce(f);
            }
          }
          (Un & 3) !== 0 && Kl(), _e(t), f = t.pendingLanes, (l & 261930) !== 0 && (f & 42) !== 0 ? t === Po ? ar++ : (ar = 0, Po = t) : ar = 0, xe && P0(), En(0);
        }
      }
      function ef(t, n) {
        (t.pooledCacheLanes &= n) === 0 && (n = t.pooledCache, n != null && (t.pooledCache = null, en(n)));
      }
      function Kl() {
        return Id(), Pd(), tf(), nf();
      }
      function nf() {
        if (se !== 5) return !1;
        var t = sa, n = Wo;
        Wo = 0;
        var l = O(Un), o = 32 > l ? 32 : l;
        l = mt.T;
        var f = On();
        try {
          ce(o), mt.T = null, o = Io, Io = null;
          var p = sa, w = Un;
          if (se = 0, ul = sa = null, Un = 0, (Nt & 6) !== 0)
            throw Error(i(331));
          var D = Nt;
          if (Nt |= 4, Hd(p.current), Rd(
            p,
            p.current,
            w,
            o
          ), Nt = D, En(0, !1), Ue && typeof Ue.onPostCommitFiberRoot == "function")
            try {
              Ue.onPostCommitFiberRoot(Zl, p);
            } catch {
            }
          return !0;
        } finally {
          ce(f), mt.T = l, ef(t, n);
        }
      }
      function af(t, n, l) {
        n = W(l, n), n = Vi(t.stateNode, n, 2), t = Xn(t, n, 2), t !== null && (J(t, 2), _e(t));
      }
      function jt(t, n, l) {
        if (t.tag === 3)
          af(t, t, l);
        else
          for (; n !== null; ) {
            if (n.tag === 3) {
              af(
                n,
                t,
                l
              );
              break;
            } else if (n.tag === 1) {
              var o = n.stateNode;
              if (typeof n.type.getDerivedStateFromError == "function" || typeof o.componentDidCatch == "function" && (ra === null || !ra.has(o))) {
                t = W(l, t), l = nd(2), o = Xn(n, l, 2), o !== null && (ad(
                  l,
                  o,
                  n,
                  t
                ), J(o, 2), _e(o));
                break;
              }
            }
            n = n.return;
          }
      }
      function po(t, n, l) {
        var o = t.pingCache;
        if (o === null) {
          o = t.pingCache = new Nb();
          var f = /* @__PURE__ */ new Set();
          o.set(n, f);
        } else
          f = o.get(n), f === void 0 && (f = /* @__PURE__ */ new Set(), o.set(n, f));
        f.has(l) || (Jo = !0, f.add(l), t = Cg.bind(null, t, n, l), n.then(t, t));
      }
      function Cg(t, n, l) {
        var o = t.pingCache;
        o !== null && o.delete(n), t.pingedLanes |= t.suspendedLanes & l, t.warmLanes &= ~l, Bt === t && (Tt & l) === l && (Ft === 4 || Ft === 3 && (Tt & 62914560) === Tt && 300 > Me() - Ts ? (Nt & 2) === 0 && Ya(t, 0) : $o |= l, cl === Tt && (cl = 0)), _e(t);
      }
      function lf(t, n) {
        n === 0 && (n = K()), t = ya(t, n), t !== null && (J(t, n), _e(t));
      }
      function Mg(t) {
        var n = t.memoizedState, l = 0;
        n !== null && (l = n.retryLane), lf(t, l);
      }
      function jg(t, n) {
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
        o !== null && o.delete(n), lf(t, l);
      }
      function Ag(t, n) {
        return fs(t, n);
      }
      function Og(t, n, l, o) {
        this.tag = t, this.key = l, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.refCleanup = this.ref = null, this.pendingProps = n, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = o, this.subtreeFlags = this.flags = 0, this.deletions = null, this.childLanes = this.lanes = 0, this.alternate = null;
      }
      function ho(t) {
        return t = t.prototype, !(!t || !t.isReactComponent);
      }
      function jn(t, n) {
        var l = t.alternate;
        return l === null ? (l = r(
          t.tag,
          n,
          t.key,
          t.mode
        ), l.elementType = t.elementType, l.type = t.type, l.stateNode = t.stateNode, l.alternate = t, t.alternate = l) : (l.pendingProps = n, l.type = t.type, l.flags = 0, l.subtreeFlags = 0, l.deletions = null), l.flags = t.flags & 65011712, l.childLanes = t.childLanes, l.lanes = t.lanes, l.child = t.child, l.memoizedProps = t.memoizedProps, l.memoizedState = t.memoizedState, l.updateQueue = t.updateQueue, n = t.dependencies, l.dependencies = n === null ? null : {
          lanes: n.lanes,
          firstContext: n.firstContext
        }, l.sibling = t.sibling, l.index = t.index, l.ref = t.ref, l.refCleanup = t.refCleanup, l;
      }
      function rf(t, n) {
        t.flags &= 65011714;
        var l = t.alternate;
        return l === null ? (t.childLanes = 0, t.lanes = n, t.child = null, t.subtreeFlags = 0, t.memoizedProps = null, t.memoizedState = null, t.updateQueue = null, t.dependencies = null, t.stateNode = null) : (t.childLanes = l.childLanes, t.lanes = l.lanes, t.child = l.child, t.subtreeFlags = 0, t.deletions = null, t.memoizedProps = l.memoizedProps, t.memoizedState = l.memoizedState, t.updateQueue = l.updateQueue, t.type = l.type, n = l.dependencies, t.dependencies = n === null ? null : {
          lanes: n.lanes,
          firstContext: n.firstContext
        }), t;
      }
      function rs(t, n, l, o, f, p) {
        var w = 0;
        if (o = t, typeof t == "function") ho(t) && (w = 1);
        else if (typeof t == "string")
          w = sn && re ? Cf(t, l, me.current) ? 26 : Uf(t) ? 27 : 5 : sn ? Cf(
            t,
            l,
            me.current
          ) ? 26 : 5 : re && Uf(t) ? 27 : 5;
        else
          t: switch (t) {
            case Eo:
              return t = r(31, l, n, f), t.elementType = Eo, t.lanes = p, t;
            case Qa:
              return ka(
                l.children,
                f,
                p,
                n
              );
            case mf:
              w = 8, f |= 24;
              break;
            case xo:
              return t = r(12, l, n, f | 2), t.elementType = xo, t.lanes = p, t;
            case _o:
              return t = r(13, l, n, f), t.elementType = _o, t.lanes = p, t;
            case ko:
              return t = r(19, l, n, f), t.elementType = ko, t.lanes = p, t;
            default:
              if (typeof t == "object" && t !== null)
                switch (t.$$typeof) {
                  case Wn:
                    w = 10;
                    break t;
                  case pf:
                    w = 9;
                    break t;
                  case wo:
                    w = 11;
                    break t;
                  case So:
                    w = 14;
                    break t;
                  case In:
                    w = 16, o = null;
                    break t;
                }
              w = 29, l = Error(
                i(
                  130,
                  t === null ? "null" : typeof t,
                  ""
                )
              ), o = null;
          }
        return n = r(w, l, n, f), n.elementType = t, n.type = o, n.lanes = p, n;
      }
      function ka(t, n, l, o) {
        return t = r(7, t, o, n), t.lanes = l, t;
      }
      function go(t, n, l) {
        return t = r(6, t, null, n), t.lanes = l, t;
      }
      function sf(t) {
        var n = r(18, null, null, 0);
        return n.stateNode = t, n;
      }
      function bo(t, n, l) {
        return n = r(
          4,
          t.children !== null ? t.children : [],
          t.key,
          n
        ), n.lanes = l, n.stateNode = {
          containerInfo: t.containerInfo,
          pendingChildren: null,
          implementation: t.implementation
        }, n;
      }
      function Rg(t, n, l, o, f, p, w, D, I) {
        this.tag = 1, this.containerInfo = t, this.pingCache = this.current = this.pendingChildren = null, this.timeoutHandle = Sa, this.callbackNode = this.next = this.pendingContext = this.context = this.cancelPendingCommit = null, this.callbackPriority = 0, this.expirationTimes = V(-1), this.entangledLanes = this.shellSuspendCounter = this.errorRecoveryDisabledLanes = this.expiredLanes = this.warmLanes = this.pingedLanes = this.suspendedLanes = this.pendingLanes = 0, this.entanglements = V(0), this.hiddenUpdates = V(null), this.identifierPrefix = o, this.onUncaughtError = f, this.onCaughtError = p, this.onRecoverableError = w, this.pooledCache = null, this.pooledCacheLanes = 0, this.formState = I, this.incompleteTransitions = /* @__PURE__ */ new Map();
      }
      function of(t, n, l, o, f, p, w, D, I, tt, lt, nt) {
        return t = new Rg(
          t,
          n,
          l,
          w,
          I,
          tt,
          lt,
          nt,
          D
        ), n = 1, p === !0 && (n |= 24), p = r(3, null, null, n), t.current = p, p.stateNode = t, n = Vn(), n.refCount++, t.pooledCache = n, n.refCount++, p.memoizedState = {
          element: o,
          isDehydrated: l,
          cache: n
        }, _i(p), t;
      }
      function cf(t) {
        return t ? (t = $a, t) : $a;
      }
      function uf(t) {
        var n = t._reactInternals;
        if (n === void 0)
          throw typeof t.render == "function" ? Error(i(188)) : (t = Object.keys(t).join(","), Error(i(268, t)));
        return t = u(n), t = t !== null ? m(t) : null, t === null ? null : Vl(t.stateNode);
      }
      function df(t, n, l, o, f, p) {
        f = cf(f), o.context === null ? o.context = f : o.pendingContext = f, o = Qn(n), o.payload = { element: l }, p = p === void 0 ? null : p, p !== null && (o.callback = p), l = Xn(t, o, n), l !== null && (Ce(l, t, n), Al(l, t, n));
      }
      function ff(t, n) {
        if (t = t.memoizedState, t !== null && t.dehydrated !== null) {
          var l = t.retryLane;
          t.retryLane = l !== 0 && l < n ? l : n;
        }
      }
      function vo(t, n) {
        ff(t, n), (t = t.alternate) && ff(t, n);
      }
      var Et = {}, Dg = lv, Be = jp(), yo = Object.assign, Bg = Symbol.for("react.element"), ss = Symbol.for("react.transitional.element"), Va = Symbol.for("react.portal"), Qa = Symbol.for("react.fragment"), mf = Symbol.for("react.strict_mode"), xo = Symbol.for("react.profiler"), pf = Symbol.for("react.consumer"), Wn = Symbol.for("react.context"), wo = Symbol.for("react.forward_ref"), _o = Symbol.for("react.suspense"), ko = Symbol.for("react.suspense_list"), So = Symbol.for("react.memo"), In = Symbol.for("react.lazy"), Eo = Symbol.for("react.activity"), Hg = Symbol.for("react.memo_cache_sentinel"), hf = Symbol.iterator, Ug = Symbol.for("react.client.reference"), is = Array.isArray, mt = Dg.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, qg = a.rendererVersion, Lg = a.rendererPackageName, gf = a.extraDevToolsConfig, Vl = a.getPublicInstance, Gg = a.getRootHostContext, Yg = a.getChildHostContext, Kg = a.prepareForCommit, Vg = a.resetAfterCommit, Qg = a.createInstance;
      a.cloneMutableInstance;
      var No = a.appendInitialChild, bf = a.finalizeInitialChildren, os = a.shouldSetTextContent, vf = a.createTextInstance;
      a.cloneMutableTextInstance;
      var Xg = a.scheduleTimeout, Zg = a.cancelTimeout, Sa = a.noTimeout, An = a.isPrimaryRenderer;
      a.warnsIfNotActing;
      var ye = a.supportsMutation, bn = a.supportsPersistence, xe = a.supportsHydration, Jg = a.getInstanceFromNode;
      a.beforeActiveInstanceBlur;
      var $g = a.preparePortalMount;
      a.prepareScopeUpdate, a.getInstanceFromScope;
      var ce = a.setCurrentUpdatePriority, On = a.getCurrentUpdatePriority, Fg = a.resolveUpdatePriority;
      a.trackSchedulerEvent, a.resolveEventType, a.resolveEventTimeStamp;
      var Wg = a.shouldAttemptEagerTransition, Ig = a.detachDeletedInstance;
      a.requestPostPaintCallback;
      var Pg = a.maySuspendCommit, t0 = a.maySuspendCommitOnUpdate, zo = a.maySuspendCommitInSyncRender, yf = a.preloadInstance, e0 = a.startSuspendingCommit, xf = a.suspendInstance;
      a.suspendOnActiveViewTransition;
      var n0 = a.waitForCommitToBeReady;
      a.getSuspendedCommitReason;
      var Xa = a.NotPendingTransition, Ea = a.HostTransitionContext, a0 = a.resetFormInstance;
      a.bindToConsole;
      var l0 = a.supportsMicrotasks, r0 = a.scheduleMicrotask, Ql = a.supportsTestSelectors, s0 = a.findFiberRoot, i0 = a.getBoundingRect, o0 = a.getTextContent, Xl = a.isHiddenSubtree, c0 = a.matchAccessibilityRole, u0 = a.setFocusIfFocusable, d0 = a.setupIntersectionObserver, f0 = a.appendChild, m0 = a.appendChildToContainer, p0 = a.commitTextUpdate, h0 = a.commitMount, g0 = a.commitUpdate, b0 = a.insertBefore, v0 = a.insertInContainerBefore, y0 = a.removeChild, x0 = a.removeChildFromContainer, wf = a.resetTextContent, w0 = a.hideInstance, _0 = a.hideTextInstance, k0 = a.unhideInstance, S0 = a.unhideTextInstance;
      a.cancelViewTransitionName, a.cancelRootViewTransitionName, a.restoreRootViewTransitionName, a.cloneRootViewTransitionContainer, a.removeRootViewTransitionClone, a.measureClonedInstance, a.hasInstanceChanged, a.hasInstanceAffectedParent, a.startViewTransition, a.startGestureTransition, a.stopViewTransition, a.getCurrentGestureOffset, a.createViewTransitionInstance;
      var E0 = a.clearContainer;
      a.createFragmentInstance, a.updateFragmentInstanceFiber, a.commitNewChildToFragmentInstance, a.deleteChildFromFragmentInstance;
      var N0 = a.cloneInstance, _f = a.createContainerChildSet, kf = a.appendChildToContainerChildSet, z0 = a.finalizeContainerChildren, Sf = a.replaceContainerChildren, Ef = a.cloneHiddenInstance, Nf = a.cloneHiddenTextInstance, To = a.isSuspenseInstancePending, Co = a.isSuspenseInstanceFallback, T0 = a.getSuspenseInstanceFallbackErrorDetails, C0 = a.registerSuspenseInstanceRetry, M0 = a.canHydrateFormStateMarker, j0 = a.isFormStateMarkerMatching, zf = a.getNextHydratableSibling, A0 = a.getNextHydratableSiblingAfterSingleton, O0 = a.getFirstHydratableChild, R0 = a.getFirstHydratableChildWithinContainer, D0 = a.getFirstHydratableChildWithinActivityInstance, B0 = a.getFirstHydratableChildWithinSuspenseInstance, H0 = a.getFirstHydratableChildWithinSingleton, U0 = a.canHydrateInstance, q0 = a.canHydrateTextInstance, L0 = a.canHydrateActivityInstance, G0 = a.canHydrateSuspenseInstance, Y0 = a.hydrateInstance, K0 = a.hydrateTextInstance, V0 = a.hydrateActivityInstance, Q0 = a.hydrateSuspenseInstance, X0 = a.getNextHydratableInstanceAfterActivityInstance, Z0 = a.getNextHydratableInstanceAfterSuspenseInstance, J0 = a.commitHydratedInstance, $0 = a.commitHydratedContainer, F0 = a.commitHydratedActivityInstance, W0 = a.commitHydratedSuspenseInstance, I0 = a.finalizeHydratedChildren, P0 = a.flushHydrationEvents;
      a.clearActivityBoundary;
      var tb = a.clearSuspenseBoundary;
      a.clearActivityBoundaryFromContainer;
      var eb = a.clearSuspenseBoundaryFromContainer, nb = a.hideDehydratedBoundary, ab = a.unhideDehydratedBoundary, Tf = a.shouldDeleteUnhydratedTailInstances;
      a.diffHydratedPropsForDevWarnings, a.diffHydratedTextForDevWarnings, a.describeHydratableInstanceForDevWarnings;
      var lb = a.validateHydratableInstance, rb = a.validateHydratableTextInstance, sn = a.supportsResources, Cf = a.isHostHoistableType, Mo = a.getHoistableRoot, Mf = a.getResource, jf = a.acquireResource, Af = a.releaseResource, sb = a.hydrateHoistable, Of = a.mountHoistable, Rf = a.unmountHoistable, ib = a.createHoistableInstance, ob = a.prepareToCommitHoistables, cb = a.mayResourceSuspendCommit, Df = a.preloadResource, ub = a.suspendResource, re = a.supportsSingletons, Bf = a.resolveSingletonInstance, db = a.acquireSingletonInstance, Hf = a.releaseSingletonInstance, Uf = a.isHostSingletonType, Za = a.isSingletonScope, jo = [], Ja = -1, $a = {}, He = Math.clz32 ? Math.clz32 : T, fb = Math.log, mb = Math.LN2, cs = 256, us = 262144, ds = 4194304, fs = Be.unstable_scheduleCallback, Ao = Be.unstable_cancelCallback, pb = Be.unstable_shouldYield, hb = Be.unstable_requestPaint, Me = Be.unstable_now, qf = Be.unstable_ImmediatePriority, gb = Be.unstable_UserBlockingPriority, Oo = Be.unstable_NormalPriority, bb = Be.unstable_IdlePriority, vb = Be.log, yb = Be.unstable_setDisableYieldValue, Zl = null, Ue = null, qe = typeof Object.is == "function" ? Object.is : j, Lf = typeof reportError == "function" ? reportError : function(t) {
        if (typeof window == "object" && typeof window.ErrorEvent == "function") {
          var n = new window.ErrorEvent("error", {
            bubbles: !0,
            cancelable: !0,
            message: typeof t == "object" && t !== null && typeof t.message == "string" ? String(t.message) : String(t),
            error: t
          });
          if (!window.dispatchEvent(n)) return;
        } else if (typeof process == "object" && typeof process.emit == "function") {
          process.emit("uncaughtException", t);
          return;
        }
        console.error(t);
      }, xb = Object.prototype.hasOwnProperty, Ro, Gf, Do = !1, Yf = /* @__PURE__ */ new WeakMap(), Fa = [], Wa = 0, ms = null, Jl = 0, Xe = [], Ze = 0, Pn = null, vn = 1, yn = "", me = g(null), $l = g(null), ta = g(null), ps = g(null), pe = null, Kt = null, Mt = !1, ea = null, Je = !1, Bo = Error(i(519)), hs = g(null), Na = null, Rn = null, wb = typeof AbortController < "u" ? AbortController : function() {
        var t = [], n = this.signal = {
          aborted: !1,
          addEventListener: function(l, o) {
            t.push(o);
          }
        };
        this.abort = function() {
          n.aborted = !0, t.forEach(function(l) {
            return l();
          });
        };
      }, _b = Be.unstable_scheduleCallback, kb = Be.unstable_NormalPriority, Vt = {
        $$typeof: Wn,
        Consumer: null,
        Provider: null,
        _currentValue: null,
        _currentValue2: null,
        _threadCount: 0
      }, gs = null, Ia = null, Ho = !1, bs = !1, Uo = !1, za = 0, Fl = null, qo = 0, Pa = 0, tl = null, Kf = mt.S;
      mt.S = function(t, n) {
        Jf = Me(), typeof n == "object" && n !== null && typeof n.then == "function" && yi(t, n), Kf !== null && Kf(t, n);
      };
      var Ta = g(null), el = Error(i(460)), Lo = Error(i(474)), vs = Error(i(542)), ys = { then: function() {
      } }, Ca = null, nl = null, Wl = 0, Ma = fu(!0), Vf = fu(!1), $e = [], al = 0, Go = 0, na = !1, Yo = !1, ll = g(null), xs = g(0), Le = g(null), Fe = null, It = g(0), Dn = 0, _t = null, Dt = null, te = null, ws = !1, rl = !1, ja = !1, _s = 0, Il = 0, sl = null, Sb = 0, Pl = {
        readContext: le,
        use: Kr,
        useCallback: $t,
        useContext: $t,
        useEffect: $t,
        useImperativeHandle: $t,
        useLayoutEffect: $t,
        useInsertionEffect: $t,
        useMemo: $t,
        useReducer: $t,
        useRef: $t,
        useState: $t,
        useDebugValue: $t,
        useDeferredValue: $t,
        useTransition: $t,
        useSyncExternalStore: $t,
        useId: $t,
        useHostTransitionStatus: $t,
        useFormState: $t,
        useActionState: $t,
        useOptimistic: $t,
        useMemoCache: $t,
        useCacheRefresh: $t
      };
      Pl.useEffectEvent = $t;
      var Qf = {
        readContext: le,
        use: Kr,
        useCallback: function(t, n) {
          return ke().memoizedState = [
            t,
            n === void 0 ? null : n
          ], t;
        },
        useContext: le,
        useEffect: Hu,
        useImperativeHandle: function(t, n, l) {
          l = l != null ? l.concat([t]) : null, Qr(
            4194308,
            4,
            Gu.bind(null, n, t),
            l
          );
        },
        useLayoutEffect: function(t, n) {
          return Qr(4194308, 4, t, n);
        },
        useInsertionEffect: function(t, n) {
          Qr(4, 2, t, n);
        },
        useMemo: function(t, n) {
          var l = ke();
          n = n === void 0 ? null : n;
          var o = t();
          if (ja) {
            H(!0);
            try {
              t();
            } finally {
              H(!1);
            }
          }
          return l.memoizedState = [o, n], o;
        },
        useReducer: function(t, n, l) {
          var o = ke();
          if (l !== void 0) {
            var f = l(n);
            if (ja) {
              H(!0);
              try {
                l(n);
              } finally {
                H(!1);
              }
            }
          } else f = n;
          return o.memoizedState = o.baseState = f, t = {
            pending: null,
            lanes: 0,
            dispatch: null,
            lastRenderedReducer: t,
            lastRenderedState: f
          }, o.queue = t, t = t.dispatch = bg.bind(
            null,
            _t,
            t
          ), [o.memoizedState, t];
        },
        useRef: function(t) {
          var n = ke();
          return t = { current: t }, n.memoizedState = t;
        },
        useState: function(t) {
          t = Bi(t);
          var n = t.queue, l = Fu.bind(
            null,
            _t,
            n
          );
          return n.dispatch = l, [t.memoizedState, l];
        },
        useDebugValue: qi,
        useDeferredValue: function(t, n) {
          var l = ke();
          return Li(l, t, n);
        },
        useTransition: function() {
          var t = Bi(!1);
          return t = Xu.bind(
            null,
            _t,
            t.queue,
            !0,
            !1
          ), ke().memoizedState = t, [!1, t];
        },
        useSyncExternalStore: function(t, n, l) {
          var o = _t, f = ke();
          if (Mt) {
            if (l === void 0)
              throw Error(i(407));
            l = l();
          } else {
            if (l = n(), Bt === null)
              throw Error(i(349));
            (Tt & 127) !== 0 || wu(o, n, l);
          }
          f.memoizedState = l;
          var p = { value: l, getSnapshot: n };
          return f.queue = p, Hu(ku.bind(null, o, p, t), [
            t
          ]), o.flags |= 2048, La(
            9,
            { destroy: void 0 },
            _u.bind(
              null,
              o,
              p,
              l,
              n
            ),
            null
          ), l;
        },
        useId: function() {
          var t = ke(), n = Bt.identifierPrefix;
          if (Mt) {
            var l = yn, o = vn;
            l = (o & ~(1 << 32 - He(o) - 1)).toString(32) + l, n = "_" + n + "R_" + l, l = _s++, 0 < l && (n += "H" + l.toString(32)), n += "_";
          } else
            l = Sb++, n = "_" + n + "r_" + l.toString(32) + "_";
          return t.memoizedState = n;
        },
        useHostTransitionStatus: Gi,
        useFormState: Au,
        useActionState: Au,
        useOptimistic: function(t) {
          var n = ke();
          n.memoizedState = n.baseState = t;
          var l = {
            pending: null,
            lanes: 0,
            dispatch: null,
            lastRenderedReducer: null,
            lastRenderedState: null
          };
          return n.queue = l, n = Yi.bind(
            null,
            _t,
            !0,
            l
          ), l.dispatch = n, [t, n];
        },
        useMemoCache: Oi,
        useCacheRefresh: function() {
          return ke().memoizedState = gg.bind(
            null,
            _t
          );
        },
        useEffectEvent: function(t) {
          var n = ke(), l = { impl: t };
          return n.memoizedState = l, function() {
            if ((Nt & 2) !== 0)
              throw Error(i(440));
            return l.impl.apply(void 0, arguments);
          };
        }
      }, Ko = {
        readContext: le,
        use: Kr,
        useCallback: Ku,
        useContext: le,
        useEffect: Ui,
        useImperativeHandle: Yu,
        useInsertionEffect: qu,
        useLayoutEffect: Lu,
        useMemo: Vu,
        useReducer: Vr,
        useRef: Bu,
        useState: function() {
          return Vr(zn);
        },
        useDebugValue: qi,
        useDeferredValue: function(t, n) {
          var l = Wt();
          return Qu(
            l,
            Dt.memoizedState,
            t,
            n
          );
        },
        useTransition: function() {
          var t = Vr(zn)[0], n = Wt().memoizedState;
          return [
            typeof t == "boolean" ? t : Dl(t),
            n
          ];
        },
        useSyncExternalStore: xu,
        useId: Ju,
        useHostTransitionStatus: Gi,
        useFormState: Ou,
        useActionState: Ou,
        useOptimistic: function(t, n) {
          var l = Wt();
          return Nu(l, Dt, t, n);
        },
        useMemoCache: Oi,
        useCacheRefresh: $u
      };
      Ko.useEffectEvent = Uu;
      var Xf = {
        readContext: le,
        use: Kr,
        useCallback: Ku,
        useContext: le,
        useEffect: Ui,
        useImperativeHandle: Yu,
        useInsertionEffect: qu,
        useLayoutEffect: Lu,
        useMemo: Vu,
        useReducer: Di,
        useRef: Bu,
        useState: function() {
          return Di(zn);
        },
        useDebugValue: qi,
        useDeferredValue: function(t, n) {
          var l = Wt();
          return Dt === null ? Li(l, t, n) : Qu(
            l,
            Dt.memoizedState,
            t,
            n
          );
        },
        useTransition: function() {
          var t = Di(zn)[0], n = Wt().memoizedState;
          return [
            typeof t == "boolean" ? t : Dl(t),
            n
          ];
        },
        useSyncExternalStore: xu,
        useId: Ju,
        useHostTransitionStatus: Gi,
        useFormState: Du,
        useActionState: Du,
        useOptimistic: function(t, n) {
          var l = Wt();
          return Dt !== null ? Nu(l, Dt, t, n) : (l.baseState = t, [t, l.queue.dispatch]);
        },
        useMemoCache: Oi,
        useCacheRefresh: $u
      };
      Xf.useEffectEvent = Uu;
      var Vo = {
        enqueueSetState: function(t, n, l) {
          t = t._reactInternals;
          var o = De(), f = Qn(o);
          f.payload = n, l != null && (f.callback = l), n = Xn(t, f, o), n !== null && (Ce(n, t, o), Al(n, t, o));
        },
        enqueueReplaceState: function(t, n, l) {
          t = t._reactInternals;
          var o = De(), f = Qn(o);
          f.tag = 1, f.payload = n, l != null && (f.callback = l), n = Xn(t, f, o), n !== null && (Ce(n, t, o), Al(n, t, o));
        },
        enqueueForceUpdate: function(t, n) {
          t = t._reactInternals;
          var l = De(), o = Qn(l);
          o.tag = 2, n != null && (o.callback = n), n = Xn(t, o, l), n !== null && (Ce(n, t, l), Al(n, t, l));
        }
      }, Qo = Error(i(461)), ee = !1, Xo = {
        dehydrated: null,
        treeContext: null,
        retryLane: 0,
        hydrationErrors: null
      }, Bn = !1, ne = !1, Zo = !1, Zf = typeof WeakSet == "function" ? WeakSet : Set, ue = null, ae = null, je = !1, on = null, il = 8192, Eb = {
        getCacheForType: function(t) {
          var n = le(Vt), l = n.data.get(t);
          return l === void 0 && (l = t(), n.data.set(t, l)), l;
        },
        cacheSignal: function() {
          return le(Vt).controller.signal;
        }
      }, ks = 0, Ss = 1, Es = 2, Ns = 3, zs = 4;
      if (typeof Symbol == "function" && Symbol.for) {
        var tr = Symbol.for;
        ks = tr("selector.component"), Ss = tr("selector.has_pseudo_class"), Es = tr("selector.role"), Ns = tr("selector.test_id"), zs = tr("selector.text");
      }
      var Nb = typeof WeakMap == "function" ? WeakMap : Map, Nt = 0, Bt = null, zt = null, Tt = 0, Rt = 0, Ge = null, aa = !1, ol = !1, Jo = !1, Hn = 0, Ft = 0, la = 0, Aa = 0, $o = 0, Ye = 0, cl = 0, er = null, Ae = null, Fo = !1, Ts = 0, Jf = 0, nr = 1 / 0, Cs = null, ra = null, se = 0, sa = null, ul = null, Un = 0, Wo = 0, Io = null, $f = null, ar = 0, Po = null;
      return Et.attemptContinuousHydration = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var n = ya(t, 67108864);
          n !== null && Ce(n, t, 67108864), vo(t, 67108864);
        }
      }, Et.attemptHydrationAtCurrentPriority = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var n = De();
          n = z(n);
          var l = ya(t, n);
          l !== null && Ce(l, t, n), vo(t, n);
        }
      }, Et.attemptSynchronousHydration = function(t) {
        switch (t.tag) {
          case 3:
            if (t = t.stateNode, t.current.memoizedState.isDehydrated) {
              var n = C(t.pendingLanes);
              if (n !== 0) {
                for (t.pendingLanes |= 2, t.entangledLanes |= 2; n; ) {
                  var l = 1 << 31 - He(n);
                  t.entanglements[1] |= l, n &= ~l;
                }
                _e(t), (Nt & 6) === 0 && (nr = Me() + 500, En(0));
              }
            }
            break;
          case 31:
          case 13:
            n = ya(t, 2), n !== null && Ce(n, t, 2), Kd(), vo(t, 2);
        }
      }, Et.batchedUpdates = function(t, n) {
        return t(n);
      }, Et.createComponentSelector = function(t) {
        return { $$typeof: ks, value: t };
      }, Et.createContainer = function(t, n, l, o, f, p, w, D, I, tt) {
        return of(
          t,
          n,
          !1,
          null,
          l,
          o,
          p,
          null,
          w,
          D,
          I,
          tt
        );
      }, Et.createHasPseudoClassSelector = function(t) {
        return { $$typeof: Ss, value: t };
      }, Et.createHydrationContainer = function(t, n, l, o, f, p, w, D, I, tt, lt, nt, it, wt) {
        return t = of(
          l,
          o,
          !0,
          t,
          f,
          p,
          D,
          wt,
          I,
          tt,
          lt,
          nt
        ), t.context = cf(null), l = t.current, o = De(), o = z(o), f = Qn(o), f.callback = n ?? null, Xn(l, f, o), n = o, t.current.lanes = n, J(t, n), _e(t), t;
      }, Et.createPortal = function(t, n, l) {
        var o = 3 < arguments.length && arguments[3] !== void 0 ? arguments[3] : null;
        return {
          $$typeof: Va,
          key: o == null ? null : "" + o,
          children: t,
          containerInfo: n,
          implementation: l
        };
      }, Et.createRoleSelector = function(t) {
        return { $$typeof: Es, value: t };
      }, Et.createTestNameSelector = function(t) {
        return { $$typeof: Ns, value: t };
      }, Et.createTextSelector = function(t) {
        return { $$typeof: zs, value: t };
      }, Et.defaultOnCaughtError = function(t) {
        console.error(t);
      }, Et.defaultOnRecoverableError = function(t) {
        Lf(t);
      }, Et.defaultOnUncaughtError = function(t) {
        Lf(t);
      }, Et.deferredUpdates = function(t) {
        var n = mt.T, l = On();
        try {
          return ce(32), mt.T = null, t();
        } finally {
          ce(l), mt.T = n;
        }
      }, Et.discreteUpdates = function(t, n, l, o, f) {
        var p = mt.T, w = On();
        try {
          return ce(2), mt.T = null, t(n, l, o, f);
        } finally {
          ce(w), mt.T = p, Nt === 0 && (nr = Me() + 500);
        }
      }, Et.findAllNodes = uo, Et.findBoundingRects = function(t, n) {
        if (!Ql) throw Error(i(363));
        n = uo(t, n), t = [];
        for (var l = 0; l < n.length; l++)
          t.push(i0(n[l]));
        for (n = t.length - 1; 0 < n; n--) {
          l = t[n];
          for (var o = l.x, f = o + l.width, p = l.y, w = p + l.height, D = n - 1; 0 <= D; D--)
            if (n !== D) {
              var I = t[D], tt = I.x, lt = tt + I.width, nt = I.y, it = nt + I.height;
              if (o >= tt && p >= nt && f <= lt && w <= it) {
                t.splice(n, 1);
                break;
              } else if (o !== tt || l.width !== I.width || it < p || nt > w) {
                if (!(p !== nt || l.height !== I.height || lt < o || tt > f)) {
                  tt > o && (I.width += tt - o, I.x = o), lt < f && (I.width = f - tt), t.splice(n, 1);
                  break;
                }
              } else {
                nt > p && (I.height += nt - p, I.y = p), it < w && (I.height = w - nt), t.splice(n, 1);
                break;
              }
            }
        }
        return t;
      }, Et.findHostInstance = uf, Et.findHostInstanceWithNoPortals = function(t) {
        return t = u(t), t = t !== null ? b(t) : null, t === null ? null : Vl(t.stateNode);
      }, Et.findHostInstanceWithWarning = function(t) {
        return uf(t);
      }, Et.flushPassiveEffects = Kl, Et.flushSyncFromReconciler = function(t) {
        var n = Nt;
        Nt |= 1;
        var l = mt.T, o = On();
        try {
          if (ce(2), mt.T = null, t)
            return t();
        } finally {
          ce(o), mt.T = l, Nt = n, (Nt & 6) === 0 && En(0);
        }
      }, Et.flushSyncWork = Kd, Et.focusWithin = function(t, n) {
        if (!Ql) throw Error(i(363));
        for (t = io(t), n = qd(t, n), n = Array.from(n), t = 0; t < n.length; ) {
          var l = n[t++], o = l.tag;
          if (!Xl(l)) {
            if ((o === 5 || o === 26 || o === 27) && u0(l.stateNode))
              return !0;
            for (l = l.child; l !== null; )
              n.push(l), l = l.sibling;
          }
        }
        return !1;
      }, Et.getFindAllNodesFailureDescription = function(t, n) {
        if (!Ql) throw Error(i(363));
        var l = 0, o = [];
        t = [io(t), 0];
        for (var f = 0; f < t.length; ) {
          var p = t[f++], w = p.tag, D = t[f++], I = n[D];
          if ((w !== 5 && w !== 26 && w !== 27 || !Xl(p)) && (oo(p, I) && (o.push(co(I)), D++, D > l && (l = D)), D < n.length))
            for (p = p.child; p !== null; )
              t.push(p, D), p = p.sibling;
        }
        if (l < n.length) {
          for (t = []; l < n.length; l++)
            t.push(co(n[l]));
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
            return Vl(t.child.stateNode);
          default:
            return t.child.stateNode;
        }
      }, Et.injectIntoDevTools = function() {
        var t = {
          bundleType: 0,
          version: qg,
          rendererPackageName: Lg,
          currentDispatcherRef: mt,
          reconcilerVersion: "19.2.0"
        };
        if (gf !== null && (t.rendererConfig = gf), typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u") t = !1;
        else {
          var n = __REACT_DEVTOOLS_GLOBAL_HOOK__;
          if (n.isDisabled || !n.supportsFiber) t = !0;
          else {
            try {
              Zl = n.inject(t), Ue = n;
            } catch {
            }
            t = !!n.checkDCE;
          }
        }
        return t;
      }, Et.isAlreadyRendering = function() {
        return (Nt & 6) !== 0;
      }, Et.observeVisibleRects = function(t, n, l, o) {
        if (!Ql) throw Error(i(363));
        t = uo(t, n);
        var f = d0(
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
      }, Et.startHostTransition = function(t, n, l, o) {
        if (t.tag !== 5) throw Error(i(476));
        var f = Zu(t).queue;
        Xu(
          t,
          f,
          n,
          Xa,
          l === null ? s : function() {
            var p = Zu(t);
            return p.next === null && (p = t.alternate.memoizedState), Bl(
              t,
              p.next.queue,
              {},
              De()
            ), l(o);
          }
        );
      }, Et.updateContainer = function(t, n, l, o) {
        var f = n.current, p = De();
        return df(
          f,
          p,
          t,
          n,
          l,
          o
        ), p;
      }, Et.updateContainerSync = function(t, n, l, o) {
        return df(
          n.current,
          2,
          t,
          n,
          l,
          o
        ), 2;
      }, Et;
    }, e.exports.default = e.exports, Object.defineProperty(e.exports, "__esModule", { value: !0 });
  })(ac)), ac.exports;
}
var im;
function iv() {
  return im || (im = 1, nc.exports = sv()), nc.exports;
}
var ov = iv();
const Ap = /* @__PURE__ */ Pc(ov);
var cv = jp(), sc = { exports: {} }, qn = {};
/**
 * @license React
 * react-reconciler-constants.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var om;
function uv() {
  return om || (om = 1, qn.ConcurrentRoot = 1, qn.ContinuousEventPriority = 8, qn.DefaultEventPriority = 32, qn.DiscreteEventPriority = 2, qn.IdleEventPriority = 268435456, qn.LegacyRoot = 0, qn.NoEventPriority = 0), qn;
}
var cm;
function dv() {
  return cm || (cm = 1, sc.exports = uv()), sc.exports;
}
var yl = dv();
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
const Op = ["accent", "panel-bg", "surface-0", "surface-1", "surface-dim", "overlay-0", "overlay-1", "text", "subtext-0", "mauve", "green", "yellow", "red", "blue", "teal", "peach", "backdrop", "card-bg"], Ec = 16, Nr = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active"]), fv = [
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
  // WebKit rings a focused check box or radio button with its system focus ring, which the web's own ring rule
  // (`base.css`) leaves alone. This is an approximation of it: the same 2px accent ring, just outside the box.
  ['input[type="checkbox"]:focus-visible, input[type="radio"]:focus-visible', { outline: "2px solid var(--accent)", "outline-offset": "1px" }],
  ["svg", { overflow: "hidden" }],
  ["[hidden]", { display: "none" }]
], um = {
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
}, mv = /* @__PURE__ */ new Set([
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
]), Rp = {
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
}, Dp = {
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
}, Nc = ["font-size", "color", ...new Set([...Object.keys(Rp), ...Object.keys(Dp)].filter((e) => e !== "font-size" && e !== "color"))], pv = new Set(Nc);
function be(e, a = " ") {
  const r = [];
  let s = 0, i = "";
  for (let c = 0; c < e.length; c++) {
    const d = e[c];
    if (d === "(" ? s++ : d === ")" && s--, s === 0 && (a === " " ? /\s/.test(d) : d === a)) {
      (i.trim() || a !== " ") && r.push(i.trim()), i = "";
      continue;
    }
    i += d;
  }
  return (i.trim() || a !== " " && r.length) && r.push(i.trim()), r;
}
function zc(e, a, r = 0) {
  if (r > 32) return null;
  let s = "", i = 0;
  for (; ; ) {
    const c = e.indexOf("var(", i);
    if (c < 0)
      return s += e.slice(i), s;
    s += e.slice(i, c);
    let d = 1, u = c + 4;
    for (; u < e.length && d; u++)
      e[u] === "(" ? d++ : e[u] === ")" && d--;
    const m = e.slice(c + 4, u - 1), b = be(m, ","), v = b[0].trim(), h = b.length > 1 ? m.slice(m.indexOf(",") + 1).trim() : null;
    let g = a(v);
    if ((g == null || g === "initial") && (g = h), g == null) return null;
    const y = zc(g, a, r + 1);
    if (y === null) return null;
    s += y, i = u;
  }
}
function hv(e) {
  const a = [], r = /\s*(?:(-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|[a-z]+)?|([a-z-]+)\(|(infinity)|([()+*/,])|(-)(?=\s))/giy;
  let s, i = 0;
  for (; i < e.length; ) {
    if (r.lastIndex = i, s = r.exec(e), !s || s.index !== i) {
      if (/^\s+$/.test(e.slice(i))) break;
      return null;
    }
    i = r.lastIndex, s[1] !== void 0 ? a.push({ num: parseFloat(s[1]), unit: (s[2] ?? "").toLowerCase() }) : s[3] ? a.push({ fn: s[3].toLowerCase() }) : s[4] ? a.push({ num: 1 / 0, unit: "" }) : a.push({ op: s[5] ?? s[6] });
  }
  return a;
}
function ha(e, a) {
  const r = hv(e.trim().replace(/env\(\s*safe-area-inset-(?:top|right|bottom|left)\s*(?:,[^()]*)?\)/gi, "0px"));
  if (!r) return null;
  let s = 0;
  const i = ({ num: g, unit: y }) => {
    switch (y) {
      case "":
        return { px: 0, pct: 0, num: g, unitless: !0 };
      case "px":
        return { px: g, pct: 0, num: 0 };
      case "rem":
        return { px: g * Ec, pct: 0, num: 0 };
      case "em":
        return { px: g * (a.fontSize ?? Ec), pct: 0, num: 0 };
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
  }, c = (g, y, k) => g && y ? { px: g.px + k * y.px, pct: g.pct + k * y.pct, num: g.num + k * y.num, unitless: g.unitless && y.unitless } : null, d = (g, y) => g ? { px: g.px * y, pct: g.pct * y, num: g.num * y, unitless: g.unitless } : null, u = (g) => g && g.unitless;
  function m() {
    const g = r[s++];
    if (!g) return null;
    if (g.num !== void 0) return i(g);
    if (g.op === "(") {
      const y = v();
      return r[s]?.op !== ")" ? null : (s++, y);
    }
    if (g.op === "-" || g.op === "+") {
      const y = m();
      return g.op === "-" ? d(y, -1) : y;
    }
    if (g.fn) {
      const y = [];
      for (; ; ) {
        y.push(v());
        const C = r[s++];
        if (!C) return null;
        if (C.op === ")") break;
        if (C.op !== ",") return null;
      }
      if (y.some((C) => !C)) return null;
      if (g.fn === "calc") return y[0];
      if (!(y.every((C) => !C.pct) || y.every((C) => !C.px && !C.num))) return null;
      const T = (C) => C.px + C.pct + C.num;
      return g.fn === "min" ? y.reduce((C, Y) => T(Y) < T(C) ? Y : C) : g.fn === "max" ? y.reduce((C, Y) => T(Y) > T(C) ? Y : C) : g.fn === "clamp" && y.length === 3 ? T(y[1]) < T(y[0]) ? y[0] : T(y[1]) > T(y[2]) ? y[2] : y[1] : null;
    }
    return null;
  }
  function b() {
    let g = m();
    for (; r[s] && (r[s].op === "*" || r[s].op === "/"); ) {
      const y = r[s++].op, k = m();
      if (!g || !k) return null;
      y === "*" ? g = u(k) ? d(g, k.num) : u(g) ? d(k, g.num) : null : g = u(k) && k.num !== 0 ? d(g, 1 / k.num) : null;
    }
    return g;
  }
  function v() {
    let g = b();
    for (; r[s] && (r[s].op === "+" || r[s].op === "-"); ) {
      const y = r[s++].op;
      g = c(g, b(), y === "-" ? -1 : 1);
    }
    return g;
  }
  const h = v();
  return s !== r.length || !h ? null : h;
}
function Tc(e, a) {
  const r = e.trim().toLowerCase();
  if (/^(auto|none|normal|fit-content|max-content|min-content|medium|thin|thick)$/.test(r))
    return r === "thin" ? { px: 1 } : r === "medium" ? { px: 3 } : r === "thick" ? { px: 5 } : r;
  const s = ha(r, a);
  return s ? s.unitless ? s.num === 0 ? { px: 0 } : { expr: e.trim() } : s.pct && (s.px || s.num) ? { expr: e.trim() } : s.pct ? { pct: s.pct } : { px: gv(s.px) } : { expr: e.trim() };
}
const gv = (e) => Number.isFinite(e) ? e : e > 0 ? 34e37 : -34e37, Os = (e) => Math.max(0, Math.min(255, Math.round(e))).toString(16).padStart(2, "0"), bv = ([e, a, r, s]) => `#${Os(e)}${Os(a)}${Os(r)}${Os(s * 255)}`;
function dm(e) {
  const a = e.slice(1), r = a.length <= 4 ? a.split("").map((i) => i + i).join("") : a;
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(r)) return null;
  const s = (i) => parseInt(r.slice(i, i + 2), 16);
  return [s(0), s(2), s(4), r.length === 8 ? s(6) / 255 : 1];
}
function ei(e, a) {
  const r = e.trim().toLowerCase();
  if (r === "currentcolor") return "currentcolor";
  const s = /^perchtoken\(([a-z0-9-]+)\)$/.exec(r);
  if (s) {
    const b = a(s[1]), v = b && dm(b);
    return v ? { rgba: v, token: s[1] } : null;
  }
  if (r.startsWith("#")) {
    const b = dm(r);
    return b ? { rgba: b, token: null } : null;
  }
  if (um[r]) return { rgba: [...um[r]], token: null };
  const i = /^(rgba?|color-mix)\((.*)\)$/s.exec(r);
  if (!i) return null;
  if (i[1] === "color-mix") {
    const b = be(i[2], ",");
    if (b.length !== 3 || !/^in\s+(srgb|srgb-linear|oklab|lab|oklch|lch|hsl|xyz)/.test(b[0])) return null;
    const v = (H) => {
      const j = be(H), L = j.findIndex((q) => /%$/.test(q)), A = L >= 0 ? parseFloat(j[L]) / 100 : null;
      return { color: ei(j.filter((q, W) => W !== L).join(" "), a), pct: A };
    }, h = v(b[1]), g = v(b[2]);
    if (!h.color || !g.color || h.color === "currentcolor" || g.color === "currentcolor") return null;
    let y = h.pct, k = g.pct;
    y === null && k === null ? (y = 0.5, k = 0.5) : y === null ? y = 1 - k : k === null && (k = 1 - y);
    const T = y + k, C = T < 1 ? T : 1;
    y /= T, k /= T;
    const [Y, E, X, K] = h.color.rgba, [V, J, _, x] = g.color.rgba, N = K * y + x * k, R = (H, j) => N === 0 ? 0 : (H * K * y + j * x * k) / N, z = [R(Y, V), R(E, J), R(X, _), N * C], O = x === 0 ? h.color.token : K === 0 ? g.color.token : null;
    return { rgba: z, token: O };
  }
  const c = i[2].includes(",") ? be(i[2], ",") : be(i[2].replace("/", " / ")).filter((b) => b !== "/");
  if (c.length < 3) return null;
  const d = (b) => b.endsWith("%") ? parseFloat(b) / 100 * 255 : parseFloat(b), u = c[3] === void 0 ? 1 : c[3].endsWith("%") ? parseFloat(c[3]) / 100 : parseFloat(c[3]), m = [d(c[0]), d(c[1]), d(c[2]), u];
  return m.some((b) => Number.isNaN(b)) ? null : { rgba: m, token: null };
}
const mr = ["top", "right", "bottom", "left"], vv = ["top-left", "top-right", "bottom-right", "bottom-left"], Rs = (e) => [e[0], e[1] ?? e[0], e[2] ?? e[0], e[3] ?? e[1] ?? e[0]], fm = /* @__PURE__ */ new Set(["none", "hidden", "solid", "dashed", "dotted", "double", "groove", "ridge", "inset", "outset"]);
function Cc(e, a) {
  const r = a.trim(), s = () => be(r);
  switch (e) {
    case "padding":
    case "margin": {
      const i = Rs(s());
      return mr.map((c, d) => [`${e}-${c}`, i[d]]);
    }
    case "padding-inline":
    case "margin-inline": {
      const i = s(), c = e.split("-")[0];
      return [[`${c}-left`, i[0]], [`${c}-right`, i[1] ?? i[0]]];
    }
    case "padding-block":
    case "margin-block": {
      const i = s(), c = e.split("-")[0];
      return [[`${c}-top`, i[0]], [`${c}-bottom`, i[1] ?? i[0]]];
    }
    case "padding-inline-start":
    case "margin-inline-start":
      return [[`${e.split("-")[0]}-left`, r]];
    case "padding-inline-end":
    case "margin-inline-end":
      return [[`${e.split("-")[0]}-right`, r]];
    case "padding-block-start":
    case "margin-block-start":
      return [[`${e.split("-")[0]}-top`, r]];
    case "padding-block-end":
    case "margin-block-end":
      return [[`${e.split("-")[0]}-bottom`, r]];
    case "inset": {
      const i = Rs(s());
      return mr.map((c, d) => [c, i[d]]);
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
      const i = e.split("-")[1], c = Rs(s());
      return mr.map((d, u) => [`border-${d}-${i}`, c[u]]);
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
      const i = e === "border" ? mr : e === "border-inline" ? ["left", "right"] : e === "border-block" ? ["top", "bottom"] : e === "border-inline-start" ? ["left"] : e === "border-inline-end" ? ["right"] : [e.slice(7)];
      let c = "medium", d = "none", u = "currentcolor";
      if (r !== "none" && r !== "0")
        for (const m of s())
          fm.has(m) ? d = m : /^(thin|medium|thick|-?[\d.]|calc\()/.test(m) ? c = m : u = m;
      else r === "0" && (c = "0");
      return i.flatMap((m) => [[`border-${m}-width`, c], [`border-${m}-style`, d], [`border-${m}-color`, u]]);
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
      const i = Rs(be(r.split("/")[0]));
      return vv.map((c, d) => [`border-${c}-radius`, i[d]]);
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
      return r === "none" ? [["background-color", "transparent"], ["background-image", "none"]] : ei(r, () => "#000000") ? [["background-color", r], ["background-image", "none"]] : [["background-color", "transparent"], ["background-image", r]];
    // ponytail: only the CSS-wide keywords (`[font:inherit]` on a button); a full `font` value is kept unexpanded.
    case "font":
      return /^(inherit|initial|unset|revert|revert-layer)$/.test(r) ? ["font-family", "font-size", "font-weight", "font-style", "line-height"].map((i) => [i, r]) : [[e, r]];
    case "overflow": {
      const i = s();
      return [["overflow-x", i[0]], ["overflow-y", i[1] ?? i[0]]];
    }
    case "gap": {
      const i = s();
      return [["row-gap", i[0]], ["column-gap", i[1] ?? i[0]]];
    }
    case "grid-gap":
      return Cc("gap", r);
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
        fm.has(u) || u === "auto" ? c = u : /^(thin|medium|thick|-?[\d.]|calc\()/.test(u) ? i = u : d = u;
      return [["outline-width", i], ["outline-style", c], ["outline-color", d]];
    }
    case "transition": {
      if (r === "none") return [["transition-property", "none"], ["transition-duration", "0s"]];
      const i = be(r, ","), c = i.map((u) => be(u).find((m) => !/^[\d.]+m?s$/.test(m) && !/^(ease|linear|step|cubic)/.test(m)) ?? "all"), d = i.map((u) => be(u).find((m) => /^[\d.]+m?s$/.test(m)) ?? "0s");
      return [["transition-property", c.join(", ")], ["transition-duration", d.join(", ")]];
    }
    case "text-decoration":
      return [["text-decoration-line", s()[0] ?? "none"]];
    case "-webkit-user-select":
      return [["user-select", r]];
    case "word-wrap":
      return [["overflow-wrap", r]];
    default:
      return [[e, r]];
  }
}
function yv(e, a) {
  return e ? be(e, ",").some((r) => {
    let s = r.trim().toLowerCase(), i = !1;
    s.startsWith("not ") && (i = !0, s = s.slice(4)), s.startsWith("only ") && (s = s.slice(5));
    const c = s.split(/\s+and\s+/).every((d) => {
      if (d = d.trim(), d === "all" || d === "screen") return !0;
      if (d === "print") return !1;
      const u = /^\((.+)\)$/.exec(d);
      if (!u) return !1;
      const m = u[1].trim(), b = /^([a-z-]+)\s*:\s*(.+)$/.exec(m);
      if (b) {
        const [, h, g] = b, y = (k) => {
          const T = Tc(k, { viewport: a });
          return typeof T == "object" && "px" in T ? T.px : NaN;
        };
        switch (h) {
          case "min-width":
            return a.width >= y(g);
          case "max-width":
            return a.width <= y(g);
          case "min-height":
            return a.height >= y(g);
          case "max-height":
            return a.height <= y(g);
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
      const v = /^(width|height)\s*(>=|<=|>|<|=)\s*(.+)$/.exec(m);
      if (v) {
        const h = v[1] === "width" ? a.width : a.height, g = Tc(v[3], { viewport: a }), y = typeof g == "object" && "px" in g ? g.px : NaN;
        switch (v[2]) {
          case ">=":
            return h >= y;
          case "<=":
            return h <= y;
          case ">":
            return h > y;
          case "<":
            return h < y;
          default:
            return h === y;
        }
      }
      return !1;
    });
    return i ? !c : c;
  }) : !0;
}
function xv(e, a) {
  const r = a[a.length - 1].compound;
  return hi(r)[0] ?? e;
}
function wv(e) {
  const a = (r) => r.some((s) => Nr.has(s.name) || (s.list ?? []).some((i) => i.some(({ compound: c }) => a(c.pseudos))));
  return a(e[e.length - 1].compound.pseudos);
}
function _v(e) {
  const a = /* @__PURE__ */ new Set(), r = /* @__PURE__ */ new Set(), s = (i, c) => {
    i.forEach(({ compound: d }, u) => {
      const m = c && u === i.length - 1;
      for (const b of d.pseudos)
        if (Nr.has(b.name) && (m ? a : r).add(b.name), b.list && b.name !== "not") for (const v of b.list) s(v, m);
    });
  };
  return s(e, !0), { subject: a, ancestor: r };
}
function hi(e) {
  const a = [...e.classes];
  for (const r of e.pseudos)
    if (!(r.name !== "is" && r.name !== "where"))
      for (const s of r.list) s.length === 1 && a.push(...hi(s[0].compound));
  return a;
}
function kv(e, a) {
  const r = (s, i) => {
    s.forEach(({ compound: c }, d) => {
      const u = i && d === s.length - 1, m = c.pseudos.filter((b) => Nr.has(b.name)).map((b) => b.name);
      if (!u) for (const b of m) for (const v of hi(c)) a.add(`${b}:${v}`);
      for (const b of c.pseudos) if (b.list && b.name !== "not") for (const v of b.list) r(v, u);
    });
  };
  r(e, !0);
}
function Sv(e, a) {
  const r = (i, c = /* @__PURE__ */ new Set()) => {
    for (const d of i.pseudos) {
      Nr.has(d.name) && c.add(d.name);
      for (const u of d.list ?? []) for (const m of u) r(m.compound, c);
    }
    return c;
  }, s = (i, c) => {
    i.forEach(({ compound: d }, u) => {
      if (u === i.length - 1) {
        for (const b of d.pseudos) for (const v of b.list ?? []) s(v);
        return;
      }
      const m = hi(d);
      for (const b of r(d)) for (const v of m.length ? m : ["*"]) a.add(`${b}:${v}`);
    });
  };
  s(e);
}
class Ev {
  constructor(a) {
    this.properties = a.properties ?? {}, this.rules = [], this.skipped = 0, this.index = /* @__PURE__ */ new Map(), this.trackedStates = /* @__PURE__ */ new Set(), this.stateReads = /* @__PURE__ */ new Set(), this.dependsCache = /* @__PURE__ */ new Map(), this.candidateCache = /* @__PURE__ */ new Map(), this.selectorAttrs = /* @__PURE__ */ new Set(), this.subjectAttrs = /* @__PURE__ */ new Set();
    const r = (c, d) => {
      const u = d[d.length - 1].compound;
      for (const b of u.attrs) this.subjectAttrs.add(b.name);
      const m = u.classes.length ? `.${u.classes[0]}` : u.tag && u.tag !== "*" ? u.tag : "*";
      this.index.has(m) || this.index.set(m, []), this.index.get(m).push(c);
    };
    let s = 0;
    const i = (c, d) => {
      for (const [u, m, b, v] of c)
        for (const h of Fc(u)) {
          let g;
          try {
            g = Wc(h);
          } catch (C) {
            if (C instanceof ge) {
              this.skipped++;
              continue;
            }
            throw C;
          }
          const y = _v(g);
          Up(g, this.selectorAttrs), kv(g, this.trackedStates), Sv(g, this.stateReads);
          const k = g[g.length - 1].compound.pseudoElement, T = { steps: g, media: m, layer: b, origin: d, order: s++, specificity: wp(g), decls: v, states: y, pseudo: k, own: Cv(g), assumed: wv(g), above: zv(g), source: d === 0 ? `ua:${g[g.length - 1].compound.tag ?? "*"}` : xv(h, g) };
          this.rules.push(T), r(T, g);
        }
    };
    i(fv.map(([c, d]) => [c, null, 0, Object.entries(d)]), 0), i(a.rules, 1);
  }
  /** Rules that may match `element` (by its classes, its tag, and the universal ones), or its `pseudo` box
   * (`before`, `after`). */
  candidates(a, r = null, s = null) {
    const i = `${a.tagName} ${a.className}|${r ?? ""}|${s ?? ""}`, c = this.candidateCache.get(i);
    if (c) return c;
    if (s !== null) {
      const v = this.candidates(a, r).filter((h) => {
        const g = h.reads ??= Mc(h.steps);
        return (g.has || g.focusWithin) === s;
      });
      return this.candidateCache.set(i, v), v;
    }
    const d = [], u = /* @__PURE__ */ new Set(), m = new Set(a.classList), b = (v) => {
      if (v) for (const h of v) !u.has(h) && h.pseudo === r && (u.add(h), Bp(h.steps[h.steps.length - 1].compound, a.tagName, m) && d.push(h));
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
      for (const m of u ?? []) {
        if (c.has(m) || !m.steps[m.steps.length - 1].compound.attrs.every((v) => r(v.name))) continue;
        c.add(m);
        const b = m.reads ??= Mc(m.steps);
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
function Bp(e, a, r) {
  if (e.tag && e.tag !== "*" && e.tag !== a) return !1;
  for (const s of e.classes) if (!r.has(s)) return !1;
  for (const s of e.pseudos) {
    if (s.name === "has") return !0;
    if (s.name === "root" && a !== "html" || (s.name === "where" || s.name === "is") && s.list.every((i) => i.length === 1 && !Bp(i[0].compound, a, r))) return !1;
  }
  return !0;
}
const Nv = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "nth-child"]);
function zv(e) {
  const a = [];
  for (let r = e.length - 1; r > 0 && !(e[r].combinator !== " " && e[r].combinator !== ">"); r--)
    a.push(...e[r - 1].compound.classes);
  return a;
}
function Hp(e) {
  const a = e.parentElement;
  if (!a) return Tv;
  const r = Hp(a), s = e.aboveCache;
  if (s && s.parent === a && s.name === a.className && s.base === r) return s.set;
  const i = a.classSet, c = i.size === 0 ? r : /* @__PURE__ */ new Set([...r, ...i]);
  return e.aboveCache = { parent: a, name: a.className, base: r, set: c }, c;
}
const Tv = /* @__PURE__ */ new Set();
function Cv(e) {
  if (e.length !== 1) return !1;
  const { compound: a } = e[0];
  return !a.id && !a.attrs.length && a.pseudos.every((r) => Nr.has(r.name) && r.name !== "focus-within");
}
function Up(e, a) {
  for (const { compound: r } of e) {
    for (const s of r.attrs) a.add(s.name);
    for (const s of r.pseudos) for (const i of s.list ?? []) Up(i, a);
  }
}
function Mc(e, a = !0, r = { anc: !1, pos: !1, nth: !1, ancPos: !1, has: !1, focusWithin: !1 }) {
  return e.forEach((s, i) => {
    const c = a && i === e.length - 1;
    c || (r.anc = !0);
    for (const d of s.compound.pseudos)
      if (Nv.has(d.name) && (c ? r.pos = !0 : r.ancPos = !0, d.name === "nth-child" && c && (r.nth = !0)), d.name === "has" && (r.has = !0), d.name === "focus-within" && (r.focusWithin = !0), d.list && d.name !== "has") for (const u of d.list) Mc(u, c, r);
  }), r;
}
const Mv = /* @__PURE__ */ new Set(["opacity", "z-index", "flex-grow", "flex-shrink", "font-weight", "line-height", "flex", "order", "-webkit-line-clamp", "zoom"]);
function mm(e) {
  if (!e || typeof e != "object") return [];
  const a = [];
  for (const [r, s] of Object.entries(e)) {
    if (s == null || s === "" || typeof s == "boolean") continue;
    const i = r.startsWith("--") ? r : r.replace(/[A-Z]/g, (d) => `-${d.toLowerCase()}`).replace(/^(webkit|moz|ms)-/, "-$1-"), c = typeof s == "number" && s !== 0 && !Mv.has(i) && !i.startsWith("--") ? `${s}px` : String(s);
    a.push([i, c]);
  }
  return a;
}
const jv = { className: "class", htmlFor: "for", tabIndex: "tabindex" };
function pm(e) {
  if (e.tagName !== "svg") return [];
  const a = [];
  for (const r of ["width", "height"]) {
    const s = e.getAttribute(r);
    s !== null && a.push([r, /^[\d.]+$/.test(s) ? `${s}px` : s]);
  }
  return a;
}
const Av = (e, a) => e.important - a.important || e.origin - a.origin || e.layer - a.layer || e.specificity[0] - a.specificity[0] || e.specificity[1] - a.specificity[1] || e.specificity[2] - a.specificity[2] || e.order - a.order;
class Ov {
  constructor(a, { theme: r, viewport: s }) {
    this.sheet = a, this.theme = r, this.viewport = s, this.parsed = /* @__PURE__ */ new Map(), this.computed = /* @__PURE__ */ new WeakMap(), this.rootComputed = /* @__PURE__ */ new Map(), this.media = /* @__PURE__ */ new Map(), this.ownMatches = /* @__PURE__ */ new Map(), this.pass = null, this.matched = /* @__PURE__ */ new Map(), this.signatures = /* @__PURE__ */ new Map(), this.nextSignature = 0;
  }
  mediaHolds(a) {
    if (!a.media) return !0;
    for (const r of a.media) {
      let s = this.media.get(r);
      if (s === void 0 && this.media.set(r, s = yv(r, this.viewport)), !s) return !1;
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
      let y = g.parentElement.kidsIn;
      return (!y || y.pass !== this.pass) && (g.parentElement.kidsIn = y = { pass: this.pass, list: g.parentElement.children }), `${y.list.indexOf(g)}/${y.list.length}.`;
    };
    let d = i.pos && s ? c(a) : "";
    if (i.ancPos) for (let g = s; g?.parentElement; g = g.parentElement) d += c(g);
    let u = "";
    for (const g in a.props ?? {}) {
      const y = jv[g] ?? g;
      if (!this.sheet.selectorAttrs.has(y)) continue;
      const k = a.getAttribute(y);
      k !== null && (u += `${y}=${k}`);
    }
    a.tagName === "details" && !("open" in (a.props ?? {})) && this.sheet.selectorAttrs.has("open") && a.getAttribute("open") !== null && (u += "open=");
    const m = a.state, b = a.props ?? {}, v = `${this.signature(s)}\0${a.tagName} ${a.className}#${a.getAttribute?.("id") ?? ""}[${u}]${+!!m?.hover}${+!!m?.focus}${+!!m?.active}${+!!m?.pointerFocus}${+!!b.disabled}${+!!b.checked}${+!!a.isDocumentRoot}@${d}`;
    let h = this.signatures.get(v);
    return h === void 0 && this.signatures.set(v, h = this.nextSignature++), a.signatureIn = { pass: this.pass, id: h }, h;
  }
  /** Everything of `element` its own style is computed from, its parent's style aside (`signature`, presentational
   * attributes, inline style, `hidden`): elements with equal keys under one parent style compute alike. */
  partKey(a) {
    const r = pm(a), s = mm(a.inlineStyle ?? a.props?.style);
    return `${this.signature(a)}|${r.length ? JSON.stringify(r) : ""}|${s.length ? JSON.stringify(s) : ""}|${+!!a.hidden}`;
  }
  /** `matching` without the memo; with `live` true only the rules that read descendants or focus, false the others. */
  match(a, r, s = null, i = null, c = null) {
    const u = { state: (T, C, Y) => {
      if (C === "disabled") return !!T.props?.disabled && ["button", "input", "select", "textarea", "fieldset"].includes(T.tagName);
      if (C === "enabled") return !T.props?.disabled && ["button", "input", "select", "textarea"].includes(T.tagName);
      if (C === "checked") return !!T.props?.checked;
      if (r === "*") return !0;
      if (C === "focus-within") {
        const E = T.ownerDocument?.activeElement;
        return !!E && E !== T.ownerDocument.body && typeof T.contains == "function" && T.contains(E);
      }
      return Y ? r.has(C) : C === "focus-visible" ? !!T.state?.focus && !T.state?.pointerFocus : !!T.state?.[C];
    }, pseudo: s }, m = c === null ? this.sheet.candidates(a, s) : this.sheet.candidates(a, s, c), b = `${a.tagName} ${a.className}|${s ?? ""}|${c ?? ""}|${r === "*" ? "*" : [...r].sort().join(",")}`;
    let v = this.ownMatches.get(b);
    v || (v = new Set(m.filter((T) => T.own && this.mediaHolds(T) && yc(a, T.steps, u))), this.ownMatches.set(b, v));
    let h = null;
    const g = (T) => T.above.length ? (h ??= Hp(a), T.above.every((C) => h.has(C))) : !0, y = i && r !== "*" ? i[s ?? ""] ??= /* @__PURE__ */ new Map() : null, k = (T) => this.mediaHolds(T) && g(T) && yc(a, T.steps, u);
    return m.filter((T) => {
      if (T.own) return v.has(T);
      if (!y || T.assumed) return k(T);
      let C = y.get(T);
      return C === void 0 && y.set(T, C = k(T)), C;
    });
  }
  /** `element`'s computed style, or with `pseudo` (`before`, `after`) that of its pseudo-element's box, whose parent
   * is the element (pass the element's own computed style as `parent`). */
  compute(a, r, s = /* @__PURE__ */ new Set(), i = null, c = null) {
    const d = this.matching(a, s, i, c), u = i ? [] : pm(a), m = i ? [] : mm(a.inlineStyle ?? a.props?.style);
    let b = this.rootComputed;
    r && (b = this.computed.get(r.values), b || this.computed.set(r.values, b = /* @__PURE__ */ new Map()));
    const v = `${d.map((g) => g.order).join(",")}|${u.length ? JSON.stringify(u) : ""}|${m.length ? JSON.stringify(m) : ""}`;
    let h = b.get(v);
    return h || b.set(v, h = this.cascade(d, u, m, r)), { ...h, rules: d, element: a, shared: h };
  }
  /** The computed style from the matched `rules`, presentational `attrs`, `inline` declarations and the parent's. */
  cascade(a, r, s, i) {
    const c = [];
    for (const _ of a)
      for (const [x, N, R] of _.decls) c.push({ prop: x, value: N, important: R ? 1 : 0, origin: _.origin === 0 ? 0 : 2, layer: _.layer, specificity: _.specificity, order: _.order, source: _.source });
    for (const [_, x] of r) c.push({ prop: _, value: x, important: 0, origin: 1, layer: 0, specificity: [0, 0, 0], order: 0, source: `attr:${_}` });
    for (const [_, x] of s) c.push({ prop: _, value: x, important: 0, origin: 3, layer: 0, specificity: [1, 0, 0], order: 0, source: "style" });
    c.sort(Av);
    const d = this.sheet.properties, u = Object.create(i?.customs ?? null), m = /* @__PURE__ */ new Map(), b = /* @__PURE__ */ new Map();
    for (const _ of c) _.prop.startsWith("--") && b.set(_.prop, _.value);
    if (!i && this.theme) for (const _ of Op) this.theme[_] && b.set(`--${_}`, `perchtoken(${_})`);
    const v = (_) => {
      if (m.has(_)) return m.get(_);
      const x = d[_];
      return x && !x.inherits ? x.initial ?? null : _ in u ? u[_] : x?.initial ?? null;
    }, h = /* @__PURE__ */ new Set(), g = (_) => {
      if (!b.has(_)) return v(_);
      if (h.has(_)) return null;
      h.add(_);
      const x = zc(b.get(_), g);
      return h.delete(_), b.delete(_), m.set(_, x), (!d[_] || d[_].inherits) && (u[_] = x), x;
    };
    for (const _ of [...b.keys()]) g(_);
    const y = /* @__PURE__ */ new Map();
    for (const _ of c) {
      if (_.prop.startsWith("--")) continue;
      const x = zc(_.value, v);
      if (x === null) {
        for (const [N] of Cc(_.prop, "unset")) y.set(N, { value: "unset", source: _.source, origin: _.origin });
        continue;
      }
      for (const [N, R] of Cc(_.prop, x)) y.set(N, { value: R, source: _.source, origin: _.origin });
    }
    const k = {}, T = {}, C = /* @__PURE__ */ new Set(), Y = /* @__PURE__ */ new Set(), E = i?.values, X = { fontSize: E?.["font-size"] ?? Ec, viewport: this.viewport }, K = (_, x) => {
      if (/currentcolor/i.test(x)) return this.parseValue(_, x, X, k, E);
      const N = `${_}\0${x}\0${X.fontSize}`;
      let R = this.parsed.get(N);
      return R === void 0 && this.parsed.set(N, R = this.parseValue(_, x, X, k, E)), R;
    }, V = y.size ? [...Nc, ...[...y.keys()].filter((_) => !pv.has(_))] : Nc;
    for (const _ of V) {
      const x = y.get(_);
      let N = x?.value;
      const R = mv.has(_);
      if ((N === void 0 || N === "unset" || N === "revert" || N === "revert-layer") && (N = R ? "inherit" : "initial"), x && (T[_] = x.source, x.origin !== 0 && C.add(_)), N === "inherit" && E && _ in E) {
        k[_] = E[_], Y.add(_);
        continue;
      }
      (N === "inherit" || N === "initial") && (N = R ? Dp[_] : Rp[_]), k[_] = K(_, N), _ === "font-size" && (X.fontSize = k["font-size"]);
    }
    for (const _ of mr) {
      const x = k[`border-${_}-style`];
      (x === "none" || x === "hidden") && (k[`border-${_}-width`] = { px: 0 });
    }
    k["outline-style"] === "none" && (k["outline-width"] = { px: 0 });
    const J = E?.display;
    return (J === "flex" || J === "inline-flex" || J === "grid" || J === "inline-grid") && k.position !== "absolute" && k.position !== "fixed" && (k.display = hm(k.display)), (k.position === "absolute" || k.position === "fixed") && (k.display = hm(k.display)), { values: k, sources: T, own: C, inherited: Y, customs: u };
  }
  parseValue(a, r, s, i, c) {
    const d = String(r).trim();
    switch (a) {
      case "font-size": {
        const u = d.toLowerCase(), m = { "xx-small": 9, "x-small": 10, small: 13, medium: 16, large: 18, "x-large": 24, "xx-large": 32 };
        if (m[u]) return m[u];
        if (u === "smaller") return s.fontSize / 1.2;
        if (u === "larger") return s.fontSize * 1.2;
        const b = ha(u, { fontSize: s.fontSize, viewport: s.viewport });
        return !b || b.num ? s.fontSize : b.px + b.pct / 100 * s.fontSize;
      }
      case "font-weight": {
        const u = d.toLowerCase();
        if (u === "normal") return 400;
        if (u === "bold") return 700;
        if (u === "bolder") return (c?.["font-weight"] ?? 400) >= 600 ? 900 : 700;
        if (u === "lighter") return (c?.["font-weight"] ?? 400) >= 600 ? 400 : 100;
        const m = parseFloat(u);
        return Number.isFinite(m) ? m : 400;
      }
      case "line-height": {
        const u = d.toLowerCase();
        if (u === "normal") return { normal: !0 };
        const m = ha(u, { fontSize: s.fontSize, viewport: s.viewport });
        return m ? m.unitless ? { factor: m.num } : { px: m.px + m.pct / 100 * s.fontSize } : { normal: !0 };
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
        const u = ei(d, (m) => this.themeHex(m));
        return u === "currentcolor" || !u ? c?.color ?? { rgba: [0, 0, 0, 1], token: null } : u;
      }
      case "background-color":
      case "border-top-color":
      case "border-right-color":
      case "border-bottom-color":
      case "border-left-color":
      case "outline-color": {
        const u = ei(d, (m) => this.themeHex(m));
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
        return Tc(d, s);
      default:
        return d.toLowerCase().startsWith("var(") ? d : /^[a-z-]+$/i.test(d) ? d.toLowerCase() : d;
    }
  }
}
function hm(e) {
  return e === "inline" || e === "inline-block" || e === "contents" ? "block" : e === "inline-flex" ? "flex" : e === "inline-grid" ? "grid" : e;
}
const ni = (e) => e && e.rgba ? { value: bv(e.rgba), token: e.token ?? null } : null, Rv = { 9.28: 11, 9.92: 12, 10.4: 12, 10.88: 13, 11: 13, 11.2: 13, 11.52: 13, 12: 15, 12.5: 15, 13: 16, 14: 17, 16: 19 };
function Dv(e, a) {
  const r = a?.(e);
  if (Number.isFinite(r)) return r;
  const s = Math.round(e * 100) / 100;
  return Rv[s] ?? Math.round(e * 1.2);
}
function hr(e, a) {
  const r = e["line-height"], s = e["font-size"];
  return r.normal ? Dv(s, a) : r.factor !== void 0 ? r.factor * s : r.px;
}
const Bv = (e) => be(e, ",").map((a) => a.trim().replace(/^["']|["']$/g, "")).join(", ");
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
const Hv = "perch-native-description/1", Ke = Symbol("display"), ai = {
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
}, Uv = ["w", "h", "min_w", "min_h", "max_w", "max_h", "top", "right", "bottom", "left", "pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "gap_x", "gap_y", "border_t", "border_r", "border_b", "border_l", "rounded_tl", "rounded_tr", "rounded_br", "rounded_bl"];
for (const e of Uv) ai[e] = /^(w|h|min_|max_|top|right|bottom|left)/.test(e) ? "auto" : 0;
ai.rounded = 0;
const qv = /* @__PURE__ */ new Set([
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
]), Lv = /(-apple-system|blinkmacsystemfont|system-ui|segoe ui|sans-serif|times)/i, Gv = /(ui-monospace|sfmono|sf mono|menlo|monospace)/i, Yv = /^\s*["']?(ui-monospace|sfmono-regular|sf mono)["']?\s*(,|$)/i, Kv = (e) => Yv.test(e ?? "") ? ".AppleSystemUIFontMonospaced" : Gv.test(e) ? "Menlo" : /^\s*system-ui\s*$/i.test(e ?? "") ? ".AppleSystemUIFont" : Lv.test(e) ? ".SystemUIFont" : Bv(e).split(",")[0].trim(), qp = {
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
}, gm = Object.keys(qp), bm = Object.fromEntries(Object.entries(qp).flatMap(([e, a], r) => a.map((s) => [s, 1 << r]))), vm = { pointerdown: "mouse_down", mousedown: "mouse_down", click: "click", keydown: "key_down", pointerup: "mouse_up", mouseup: "mouse_up" }, zr = (e) => {
  const a = e.props["data-testid"];
  if (a) return `${e.tagName}[data-testid="${a}"]`;
  if (e.props.id) return `${e.tagName}#${e.props.id}`;
  const r = e.classList.find((i) => !i.includes(":") && !i.includes("[")) ?? e.classList[0];
  if (r) return `${e.tagName}.${r}`;
  const s = e.parentElement;
  return s && s.tagName !== "body" ? `${zr(s)} > ${e.tagName}` : e.tagName;
};
class Vv {
  constructor() {
    this.map = /* @__PURE__ */ new Map();
  }
  add(a, r, s, i, c, d = "") {
    const u = `${a}|${r}|${s}|${i}`, m = this.map.get(u);
    if (m) {
      !m.elements.includes(c) && m.elements.length < 4 && m.elements.push(c), m.count++;
      return;
    }
    this.map.set(u, { kind: a, property: r, value: String(s), class: i ?? null, elements: [c], count: 1, ...d ? { note: d } : {} });
  }
  list() {
    return [...this.map.values()].sort((a, r) => a.kind < r.kind ? -1 : a.kind > r.kind ? 1 : a.property < r.property ? -1 : a.property > r.property ? 1 : 0);
  }
}
const cn = (e) => {
  if (e != null) {
    if (typeof e == "string") return e === "auto" || e === "none" || e === "normal" ? "auto" : void 0;
    if ("px" in e) return Math.round(Math.min(Math.max(e.px, -9999), 9999) * 100) / 100;
    if ("pct" in e) return `${Math.round(e.pct * 1e3) / 1e3}%`;
  }
}, ic = /^(text|search|url|email|tel|password|number)$/, Qv = 162.13 / 12.8;
function Xv(e, a) {
  const r = typeof e == "object" && /^min\((.*)\)$/.exec(String(e?.expr ?? "").trim());
  if (!r) return;
  const s = be(r[1], ",").map((i) => ha(i.trim(), { fontSize: a })).filter((i) => i && !i.pct && !i.num).map((i) => i.px);
  return s.length ? Math.min(...s) : void 0;
}
function Zv(e, a) {
  if (typeof e != "object" || !e?.expr) return !1;
  const r = ha(e.expr, { fontSize: a["font-size"] }), s = (a["margin-left"]?.px ?? NaN) + (a["margin-right"]?.px ?? NaN);
  return !!r && !r.num && r.pct === 100 && Math.abs(r.px + s) < 0.01;
}
function Lp(e) {
  const a = e.transform;
  if (a && a !== "none") {
    const s = /^\s*translate(X|Y)?\(([^]*)\)\s*$/.exec(a), i = s && be(s[2], ",").map((c) => c.trim());
    return !i || i.length > (s[1] ? 1 : 2) ? null : s[1] === "X" ? [i[0], "0"] : s[1] === "Y" ? ["0", i[0]] : [i[0], i[1] ?? "0"];
  }
  const r = e.translate;
  if (r && r !== "none") {
    const s = be(String(r).trim(), " ").filter(Boolean);
    return s.length > 3 || s[2] !== void 0 && ha(s[2], {})?.px ? null : [s[0], s[1] ?? "0"];
  }
  return [];
}
function ym(e, a, r, s = !1) {
  const i = e.values, c = Lp(i);
  if (c?.length === 0) return;
  const d = i.transform && i.transform !== "none" ? "transform" : "translate", u = { fontSize: i["font-size"] }, m = (h, g) => {
    const y = ha(h, u);
    if (!(!y || y.unitless && y.num))
      return y.pct ? typeof g == "number" ? y.px + y.pct / 100 * g : void 0 : y.px;
  }, b = c ? m(c[0], a.w) : void 0, v = c ? m(c[1], a.h) : void 0;
  if (b === void 0 || v === void 0) {
    const h = !s && c ? c.map((g) => ha(g, u)) : null;
    if (h?.every((g) => g && !(g.unitless && g.num))) {
      a[Gp] = h.map((g) => [g.px, g.pct ?? 0]);
      return;
    }
    r("unsupported", d, i[d], e.sources[d]);
    return;
  }
  if (s) {
    b && (a.left = b), v && (a.top = v);
    return;
  }
  b && (a.ml = (a.ml ?? 0) + b), v && (a.mt = (a.mt ?? 0) + v);
}
const Gp = Symbol("perch.shift");
function Jv(e, a, r) {
  const s = e.ownerDocument, i = s?.measure?.(e) ?? null;
  if (i) {
    const [[d, u], [m, b]] = r, v = d + u / 100 * i.width, h = m + b / 100 * i.height;
    v && (a.ml = (typeof a.ml == "number" ? a.ml : 0) + v), h && (a.mt = (typeof a.mt == "number" ? a.mt : 0) + h);
  }
  const c = i ? `${i.width}x${i.height}` : "";
  c === e.shiftSeen ? e.shiftTries = 0 : (e.shiftTries ?? 0) < Np && s?.retries && (e.shiftSeen = c, e.shiftTries = (e.shiftTries ?? 0) + 1, s.retries.push(() => s.afterCommit?.()));
}
function li(e, a, r = null) {
  const s = e.values, i = {}, c = (K) => e.sources[K], d = (K) => e.sources[K] !== void 0, u = s.display;
  u === "none" ? i.display = "hidden" : u === "flex" || u === "inline-flex" ? i.display = "flex" : (u === "grid" || u === "inline-grid") && (i.display = "flex", i.flex_direction = "col", a("approximated", "display", u, c("display"), "one-column flex column"), s["grid-template-columns"] && s["grid-template-columns"] !== "none" && a("unsupported", "grid-template-columns", s["grid-template-columns"], c("grid-template-columns"))), e.element.hidden && (i.display = "hidden");
  const m = i.display === "flex";
  if (m && i.flex_direction !== "col") {
    const K = { row: "row", column: "col", "row-reverse": "row_reverse", "column-reverse": "col_reverse" }[s["flex-direction"]] ?? "row";
    i.flex_direction = K;
  }
  if (m) {
    (s["flex-wrap"] === "wrap" || s["flex-wrap"] === "wrap-reverse") && (i.flex_wrap = "wrap");
    const K = u === "grid" || u === "inline-grid", V = { "flex-start": "start", start: "start", "self-start": "start", "flex-end": "end", end: "end", "self-end": "end", center: "center", baseline: "baseline", "first baseline": "baseline" }[s["align-items"]];
    V && (i.items = V);
    let J = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", "space-between": "between", "space-around": "around", "space-evenly": "evenly" }[s["justify-content"]];
    if (K) {
      const N = { center: "center", end: "end", "flex-end": "end", start: "start", "flex-start": "start" }[s["justify-items"]];
      N && (i.items = N), s["align-items"] === "center" && (J = "center");
    }
    J && (i.justify = J);
    const _ = cn(s["row-gap"]), x = cn(s["column-gap"]);
    typeof _ == "number" && _ && (i.gap_y = _), typeof x == "number" && x && !K && (i.gap_x = x);
  }
  s["flex-grow"] && (i.flex_grow = s["flex-grow"]), s["flex-shrink"] !== 1 && (i.flex_shrink = s["flex-shrink"]);
  const b = cn(s["flex-basis"]);
  b !== void 0 && b !== "auto" && (i.flex_basis = b);
  const v = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", baseline: "baseline", stretch: "stretch" }[s["align-self"]];
  v && (i.self = v);
  for (const [K, V] of [["w", "width"], ["h", "height"], ["min_w", "min-width"], ["min_h", "min-height"], ["max_w", "max-width"], ["max_h", "max-height"]]) {
    const J = s[V], _ = cn(J);
    if (_ === void 0 && V === "width" && Zv(J, s)) {
      i.self = "stretch", a("approximated", V, J.expr, c(V), "stretched across its parent, inside its margins");
      continue;
    }
    const x = _ === void 0 && /^max-/.test(V) ? Xv(J, s["font-size"]) : void 0;
    if (x !== void 0) {
      i[K] = x, a("approximated", V, J.expr, c(V), "the fixed bound of min()");
      continue;
    }
    if (_ === void 0) {
      typeof J == "object" && J.expr ? a("unsupported", V, J.expr, c(V), "no calc() in the engine") : typeof J == "string" && !["auto", "none"].includes(J) && a("unsupported", V, J, c(V));
      continue;
    }
    _ !== "auto" && (i[K] = _);
  }
  typeof i.h == "number" && typeof i.max_h == "number" && i.h > i.max_h && (i.h = i.max_h);
  const h = ["top", "right", "bottom", "left"];
  for (const K of h) {
    const V = K[0];
    for (const [J, _] of [["p", "padding"], ["m", "margin"]]) {
      const x = s[`${_}-${K}`], N = cn(x);
      if (N === void 0) {
        x?.expr && a("unsupported", `${_}-${K}`, x.expr, c(`${_}-${K}`), "no calc() in the engine");
        continue;
      }
      N !== 0 && (i[`${J}${V}`] = N);
    }
  }
  const g = s.position;
  if (g === "absolute" || g === "fixed") {
    i.position = "absolute", g === "fixed" && a("approximated", "position", "fixed", c("position"), "absolute in the overlay layer");
    for (const K of h) {
      const V = cn(s[K]);
      V !== void 0 && V !== "auto" && (i[K] = V);
    }
    if (g === "fixed" && r && i.w === void 0 && i.right === void 0 && typeof i.left == "number") {
      const K = r.width - i.left - (typeof i.ml == "number" ? i.ml : 0) - (typeof i.mr == "number" ? i.mr : 0);
      i.max_w = typeof i.max_w == "number" ? Math.min(i.max_w, K) : K;
    }
    ym(e, i, a);
  } else g === "sticky" ? a("unsupported", "position", "sticky", c("position")) : Lp(s)?.length !== 0 && (i.position = "relative", ym(e, i, a, !0));
  s["z-index"] !== "auto" && d("z-index") && a("unsupported", "z-index", s["z-index"], c("z-index"), "paint order is tree order");
  for (const [K, V] of [["overflow_x", "overflow-x"], ["overflow_y", "overflow-y"]]) {
    const J = s[V];
    J === "hidden" || J === "clip" ? i[K] = "hidden" : (J === "auto" || J === "scroll") && (i[K] = "scroll");
  }
  const y = (K) => K === "hidden" || K === "auto" || K === "scroll";
  y(s["overflow-x"]) && !i.overflow_y && (i.overflow_y = "hidden"), y(s["overflow-y"]) && !i.overflow_x && (i.overflow_x = "hidden"), (s.visibility === "hidden" || s.visibility === "collapse") && (i.visibility = "invisible");
  const k = s["background-color"];
  k?.unreadable ? a("unsupported", "background-color", k.unreadable, c("background-color")) : k?.rgba && k.rgba[3] > 0 && (i.bg = ni(k)), s["background-image"] && s["background-image"] !== "none" && a("unsupported", "background-image", s["background-image"], c("background-image"));
  const T = h.map((K) => cn(s[`border-${K}-width`]) || 0), C = [];
  h.forEach((K, V) => {
    if (!T[V]) return;
    i[`border_${K[0]}`] = T[V];
    const J = s[`border-${K}-style`];
    J !== "solid" && a("approximated", `border-${K}-style`, J, c(`border-${K}-style`), "drawn solid");
    const _ = ni(s[`border-${K}-color`]);
    _ && C.push(_);
  }), C.length && (i.border_color = C[0], C.some((K) => K.value !== C[0].value) && a("approximated", "border-color", C.map((K) => K.value).join(" "), c("border-top-color"), "one border colour"));
  const Y = (K) => {
    const V = cn(s[`border-${K}-radius`]) || 0;
    if (typeof V != "string") return V;
    const J = parseFloat(V) / 100, _ = [i.w, i.h].filter((x) => typeof x == "number");
    return V === "auto" || !(J > 0) ? 0 : _.length ? Math.round(Math.min(J, 0.5) * Math.min(..._) * 100) / 100 : 9999;
  }, E = ["top-left", "top-right", "bottom-right", "bottom-left"].map(Y);
  E.every((K) => K === E[0]) ? E[0] && (i.rounded = E[0]) : ["tl", "tr", "br", "bl"].forEach((K, V) => {
    E[V] && (i[`rounded_${K}`] = E[V]);
  }), s.opacity !== 1 && (i.opacity = Math.round(s.opacity * 1e3) / 1e3);
  const X = s["box-shadow"];
  if (X && X !== "none" && be(X, ",").some((K) => !/^0(px)?\s+0(px)?\s+(0(px)?\s+)?(0(px)?\s+)?(#0000|transparent|rgba?\(0,\s*0,\s*0,\s*0\))/.test(K.trim())) && (i.shadow = "lg", a("approximated", "box-shadow", X, c("box-shadow"), "the engine's large shadow preset")), s.cursor && s.cursor !== "auto" && !e.inherited.has("cursor")) {
    const K = { pointer: "pointer", default: "default", text: "text", move: "move", "not-allowed": "not_allowed", grab: "move", grabbing: "move" }[s.cursor];
    K ? i.cursor = K : a("unsupported", "cursor", s.cursor, c("cursor"));
  }
  return s["text-overflow"] === "ellipsis" && (i.text_ellipsis = !0), s["text-decoration-line"] === "underline" ? i.underline = !0 : s["text-decoration-line"] && s["text-decoration-line"] !== "none" && a("unsupported", "text-decoration-line", s["text-decoration-line"], c("text-decoration-line")), i;
}
const $v = { "tabular-nums": "tnum", "proportional-nums": "pnum", "lining-nums": "lnum", "oldstyle-nums": "onum", "slashed-zero": "zero", "diagonal-fractions": "frac", "stacked-fractions": "afrc", ordinal: "ordn" };
function Yp(e) {
  if (!e || e === "normal") return "";
  const a = String(e).trim().split(/\s+/).map((r) => $v[r]);
  return a.every(Boolean) ? a.join(",") : null;
}
function ri(e, a) {
  const r = e.values, s = r["line-height"];
  return {
    text_color: ni(r.color),
    text_size: Math.round(r["font-size"] * 1e3) / 1e3,
    font_features: Yp(r["font-variant-numeric"]) ?? "",
    font_weight: r["font-weight"],
    line_height: s.factor !== void 0 ? { factor: s.factor } : { px: Math.round(hr(r, a) * 1e3) / 1e3 },
    font_family: Kv(r["font-family"]),
    italic: r["font-style"] === "italic" || r["font-style"] === "oblique",
    whitespace: r["white-space"] === "nowrap" || r["white-space"] === "pre" ? "nowrap" : "normal",
    text_align: { center: "center", right: "right", end: "right" }[r["text-align"]] ?? "left"
  };
}
const xm = (e, a) => e.factor !== void 0 ? e.factor * a : e.px, tu = (e, a) => JSON.stringify(e) === JSON.stringify(a);
function si(e, a, r) {
  const s = {}, i = (u, m) => m.some((b) => !e.inherited.has(b));
  for (const [u, m] of [["text_color", ["color"]], ["text_size", ["font-size"]], ["font_weight", ["font-weight"]], ["font_family", ["font-family"]], ["italic", ["font-style"]], ["whitespace", ["white-space"]], ["text_align", ["text-align"]], ["font_features", ["font-variant-numeric"]]])
    (i(u, m) || !tu(a[u], r[u])) && (s[u] = a[u]);
  const c = xm(a.line_height, a.text_size), d = r.line_height ? xm(r.line_height, a.text_size) : NaN;
  return (i("line_height", ["line-height"]) || !(Math.abs(c - d) <= 1e-3)) && (s.line_height = a.line_height), s;
}
const Fv = (e, a) => ({ ...e, ...a });
function gr(e, a) {
  const r = {};
  for (const [s, i] of Object.entries(e))
    i && typeof i == "object" && "value" in i ? (r[s] = i.value, i.token && (a[s] = i.token)) : s === "line_height" ? r[s] = i.factor !== void 0 ? Math.round(i.factor * 1e3) / 1e3 : `${i.px}px` : s === "italic" ? i && (r.italic = !0) : r[s] = i;
  return r.italic === !1 && delete r.italic, r;
}
function Wv(e, a) {
  const r = e.values, s = r["outline-style"];
  if (!s || s === "none" || s === "hidden") return null;
  const i = cn(r["outline-width"]);
  if (typeof i != "number" || !(i > 0)) return null;
  if (/^(dashed|dotted|double)$/.test(s)) a("approximated", "outline-style", s, e.sources["outline-style"], "drawn solid");
  else if (!/^(solid|auto)$/.test(s)) return null;
  const c = r["outline-color"];
  if (c?.unreadable)
    return a("unsupported", "outline-color", c.unreadable, e.sources["outline-color"]), null;
  const d = ni(c);
  if (!d || /^#[0-9a-f]{6}00$/i.test(d.value)) return null;
  const u = cn(r["outline-offset"]);
  return { w: i, offset: typeof u == "number" ? u : 0, color: d };
}
function Kp(e, a) {
  const r = {};
  for (const s of /* @__PURE__ */ new Set([...Object.keys(e), ...Object.keys(a)])) {
    const i = e[s], c = a[s];
    tu(i, c) || (r[s] = c === void 0 ? s in ai ? ai[s] : null : c);
  }
  return r;
}
function wm(e, a) {
  const r = e.values;
  for (const [s, i] of Object.entries(e.sources)) {
    if (s.startsWith("--") || qv.has(s) || i.startsWith("ua:")) continue;
    const c = r[s];
    switch (s) {
      case "letter-spacing":
        c !== "normal" && c?.px !== 0 && a("approximated", s, c?.px !== void 0 ? `${Math.round(c.px * 1e3) / 1e3}px` : c, i, c?.px < 0 ? "the run's box is as wide as with the spacing (the glyphs reach past it; where the element clips, the run is drawn smaller to fit)" : "the run is as wide as with the spacing (room after it), the letters are not spread");
        break;
      case "font-variant-numeric":
        c !== "normal" && Yp(c) === null && a("unsupported", s, c, i);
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
        s === "outline-style" && !/^(none|hidden|solid|auto|dashed|dotted|double)$/.test(r["outline-style"]) && a("unsupported", "outline", `${cn(r["outline-width"])}px ${r["outline-style"]}`, i, "only solid outlines are drawn");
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
function Iv(e, a, r, s) {
  const i = s.cascade.sheet.depends(e), c = e.ownerDocument?.activeElement, d = !!c && c !== e.ownerDocument.body;
  if (i.has || i.focusWithin && d || !s.cascade.pass) {
    const g = km(e, a, r, s), y = _m(e);
    return g.meta = y.meta, y.events.length && (g.extra.events = y.events), g;
  }
  const u = s.cascade.parts ??= /* @__PURE__ */ new Map(), m = `${s.cascade.partKey(e)}|${a ? br(a.values) : ""}|${r ? br(r) : ""}`;
  let b = u.get(m);
  b || (u.size > 2e4 && u.clear(), b = km(e, a, r, s), b.computed = { ...b.computed, element: { hidden: !!e.hidden } }, u.set(m, b));
  const v = { ...b.extra };
  v.group && (v.group = ii(e)), v.group_hover && (v.group_hover = v.group_hover.map((g, y) => {
    let k = e;
    for (let T = 0; T < b.groupsUp[y]; T++) k = k.parentNode;
    return { ...g, group: ii(k) };
  }));
  const h = _m(e);
  return h.events.length && (v.events = h.events), {
    ...b,
    extra: v,
    meta: h.meta,
    reports: b.reports.length ? b.reports.map(([g, y, k, T, , C]) => [g, y, k, T, zr(e), C]) : b.reports
  };
}
function _m(e) {
  const a = e.props, r = {};
  let s = 0;
  for (const c in a) {
    const d = a[c];
    if (typeof d == "function") {
      s |= bm[c] ?? 0;
      continue;
    }
    if (Xp.has(c) || d === void 0 || d === null || typeof d == "object") continue;
    const u = c.startsWith("aria-") || c.startsWith("data-");
    if (d === !1 && !u) continue;
    const m = c === "htmlFor" ? "for" : c === "tabIndex" ? "tabindex" : c;
    r[m] = typeof d == "boolean" ? u ? String(d) : "" : String(d);
  }
  const i = [];
  if (s) for (let c = 0; c < gm.length; c++) s & 1 << c && i.push(gm[c]);
  return !(s & bm.onClick) && (kc(e) || e.tagName === "summary" && e.parentElement?.tagName === "details" || e.tagName === "a" && typeof a.href == "string" && /^https?:\/\/\S+$/.test(a.href)) && i.push("click"), { meta: { tag: e.tagName, get classes() {
    return e.classList;
  }, attrs: r }, events: i };
}
function km(e, a, r, s) {
  const i = zr(e), c = {}, d = s.cascade.compute(e, a, e.state?.focus ? new Set(e.state.pointerFocus ? ["focus"] : ["focus", "focus-visible"]) : /* @__PURE__ */ new Set(), null, c), u = s.cascade.matching(e, "*").filter((E) => E.states.subject.size), m = [];
  for (const [E, X] of Pv)
    u.some((K) => X.some((V) => K.states.subject.has(V))) && m.push([E, s.cascade.compute(e, a, new Set(X), null, c)]);
  const b = `${br(d.shared)}|${br(r)}|${+!!d.element.hidden}|${m.map(([E, X]) => `${E}${br(X.shared)}`).join(",")}`;
  let v = (s.cascade.styled ??= /* @__PURE__ */ new Map()).get(b);
  v || s.cascade.styled.set(b, v = e1(d, m, r, s));
  const { style: h, tokens: g, shift: y, childText: k } = v, T = v.reports.map(([E, X, K, V, J]) => [E, X, K, V, i, J]), C = { ...v.extra }, Y = [];
  if (s.cascade.sheet.tracks(e, "hover") && (C.group = ii(e), C.track_hover = !0), s.cascade.sheet.readsAncestor(e, "hover"))
    for (let E = e.parentNode, X = 1; E?.state; E = E.parentNode, X++) {
      if (!s.cascade.sheet.tracks(E, "hover")) continue;
      const K = E.state.hover;
      E.state.hover = !0;
      let V;
      const J = s.cascade.pass;
      s.cascade.pass = null;
      try {
        V = s.cascade.compute(e, a);
      } finally {
        E.state.hover = K, s.cascade.pass = J;
      }
      const _ = {}, x = gr({ ...li(V, () => {
      }), ...si(V, ri(V, s.measure), r) }, _), N = Kp(h, x);
      if (!Object.keys(N).length) continue;
      const R = Object.fromEntries(Object.entries(_).filter(([z]) => z in N));
      (C.group_hover ??= []).push({ group: ii(E), style: N, ...Object.keys(R).length ? { tokens: R } : {} }), Y.push(X);
    }
  if (/tabular/.test(String(d.values["font-variant-numeric"] ?? "")) && (C.tabular = !0), /^(anywhere|break-word)$/.test(String(d.values["overflow-wrap"] ?? "")) && (C.break_anywhere = !0), v.scrolls) {
    const E = Number.parseFloat(d.customs?.["--scrollbar-size"] ?? "");
    E > 0 && (C.scrollbar = E);
  }
  return d.values["pointer-events"] !== "none" && a?.values["pointer-events"] === "none" && (C.blocks_pointer = !0), d.values["pointer-events"] === "none" && (C.pointer_none = !0), { computed: d, style: h, tokens: g, extra: C, reports: T, childText: k, shift: y, groupsUp: Y };
}
const Pv = [["hover", ["hover"]], ["focus", ["focus", "focus-visible"]], ["active", ["active", "hover"]]], Sm = /* @__PURE__ */ new WeakMap();
let t1 = 0;
function br(e) {
  let a = Sm.get(e);
  return a === void 0 && Sm.set(e, a = ++t1), a;
}
function e1(e, a, r, s) {
  const i = [], c = (k, T, C, Y, E) => i.push([k, T, C, Y ?? "(user agent)", E]), d = {}, u = li(e, c, s.viewport);
  wm(e, c);
  const m = ri(e, s.measure), b = si(e, m, r), v = gr({ ...u, ...b }, d), h = {}, g = Wv(e, c);
  g && (h.outline = { w: g.w, offset: g.offset, color: gr({ outline_color: g.color }, d).outline_color });
  const y = {};
  for (const [k, T] of a) {
    const C = {}, Y = gr({ ...li(T, () => {
    }), ...si(T, ri(T, s.measure), r) }, C);
    k === "focus" && wm(T, c), y[k] = Y;
    const E = Kp(k === "active" && y.hover ? y.hover : v, Y);
    if (Object.keys(E).length) {
      h[k] = E;
      const X = Object.fromEntries(Object.entries(C).filter(([K]) => K in E));
      Object.keys(X).length && (h[`${k}_tokens`] = X);
    }
  }
  return { style: v, tokens: d, shift: u[Gp], childText: Fv(r, b), extra: h, scrolls: u.overflow_y === "scroll", reports: i };
}
function n1(e, a, r, s) {
  const i = { before: null, after: null };
  for (const c of ["before", "after"]) {
    if (!s.cascade.matching(e, /* @__PURE__ */ new Set(), c).length) continue;
    const d = s.cascade.compute(e, a, /* @__PURE__ */ new Set(), c), u = String(d.values.content ?? "none").trim();
    if (u === "none" || u === "normal") continue;
    const m = /^(["'])(.*)\1$/.exec(u)?.[2] ?? "", b = (k, T, C, Y, E) => s.add(k, T, C, Y ?? "(user agent)", `${zr(e)}::${c}`, E), v = {}, h = li(d, b, s.viewport), y = { kind: "div", style: gr({ ...h, ...si(d, ri(d, s.measure), r) }, v), tokens: v, children: m ? [{ kind: "text", text: m }] : [] };
    Object.defineProperty(y, Ke, { value: d.values.display }), i[c] = y;
  }
  return i;
}
function a1(e, a, r) {
  if (!r.cascade.matching(e, /* @__PURE__ */ new Set(), "before").length) return null;
  const s = r.cascade.compute(e, a, /* @__PURE__ */ new Set(), "before").values;
  if (["none", "normal", void 0].includes(String(s.content).trim())) return null;
  const i = (C) => s[C]?.px ?? 0, c = /^rotate\((-?[\d.]+)deg\)$/.exec(String(s.transform ?? "").trim()), d = i("width"), u = i("border-right-width");
  if (!c || !d || !u || u !== i("border-bottom-width") || i("border-top-width") || i("border-left-width")) return null;
  const m = d / 2, b = m - u / 2, v = Number(c[1]) * Math.PI / 180, h = [[b, -b], [b, b], [-b, b]].map(([C, Y]) => [C * Math.cos(v) - Y * Math.sin(v), C * Math.sin(v) + Y * Math.cos(v)]), g = m * Math.SQRT2 + u, y = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-g} ${-g} ${2 * g} ${2 * g}" fill="none" stroke="currentColor" stroke-width="${u}" stroke-linejoin="miter"><polyline points="${h.map(([C, Y]) => `${+C.toFixed(3)},${+Y.toFixed(3)}`).join(" ")}"/></svg>`, k = g - m, T = { kind: "svg", markup: y, tokens: {}, meta: { tag: "::before", classes: [], attrs: {} }, style: { w: 2 * g, h: 2 * g, ml: -k, mr: -k, flex_shrink: 0 } };
  return Object.defineProperty(T, Ke, { value: "block" }), T;
}
const ii = (e) => `~g${e.id}`, l1 = ["pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "border_t", "border_r", "border_b", "border_l", "bg"];
function r1(e) {
  return e.kind === "div" && e[Ke] === "inline" && !e.events?.length && !e.meta?.attrs?.["data-testid"] && !l1.some((a) => e.style?.[a]) && e.children?.every((a) => a.kind === "text");
}
function Ds(e, a) {
  const r = e[a], s = { ...r, style: { ...r.style } };
  return Object.defineProperty(s, Ke, { value: r[Ke] }), e[a] = s, s;
}
function s1(e) {
  const a = [];
  for (let r = e.parentElement; r?.parentElement; r = r.parentElement) {
    const s = r.parentElement.children;
    a.push(`${+(s[0] === r)}${+(s[s.length - 1] === r)}`);
  }
  return a.join("");
}
function Vp(e, a, r, s, i = 0, c = !0, d = !0, u = 0) {
  const m = s.cascade.sheet.depends(e), b = m.pos ? `${+c}${+d}${m.nth ? `:${u}` : ""}` : "", v = m.ancPos ? s1(e) : "";
  let h = s.cache.get(e);
  const g = h && h.version === e.version && h.parentValues === a?.values && h.inheritedText === r && h.pos === b && h.ancPos === v && (!m.anc || i <= h.at);
  if (g && h.node && h.stamp === e.stamp && !h.volatile && (!h.subAnc || i <= h.subAt)) {
    for (const C of h.log) s.add(...C);
    return h.node;
  }
  if (!g) {
    const C = Iv(e, a, r, s);
    h && tu(h.part.childText, C.childText) && (C.childText = h.part.childText), h = { version: e.version, parentValues: a?.values, inheritedText: r, pos: b, ancPos: v, at: s.now, part: C }, s.cache.set(e, h);
  }
  const y = s.log.length, k = { volatile: !!h.part.shift || m.ancPos, subAnc: m.anc }, T = i1(e, h, s, Math.max(i, e.attrStamp), k);
  return Object.assign(h, { node: T, stamp: e.stamp, subAt: s.now, log: s.log.slice(y), volatile: k.volatile, subAnc: k.subAnc }), T;
}
function i1(e, a, r, s, i) {
  const { computed: c, tokens: d, extra: u, reports: m, childText: b } = a.part;
  for (const z of m) r.add(...z);
  const v = (z, O, H, j, L) => r.add(z, O, H, j, zr(e), L), h = { ...a.part.style };
  a.part.shift && Jv(e, h, a.part.shift);
  const g = { kind: "div", id: e.id, style: h, tokens: d, meta: a.part.meta, ...u };
  Object.defineProperty(g, Ke, { value: c.values.display }), e.measured && e.ownerDocument?.measureKey && (g.measure = e.ownerDocument.measureKey(e));
  const y = e.tagName;
  if (e.props["data-perch-engine"] != null)
    return g.kind = "engine", g.engine = String(e.props["data-perch-engine"]), g.key = String(e.props["data-perch-key"] ?? ""), g;
  if (y === "svg")
    return g.kind = e.props["data-perch-image"] ? "image" : "svg", g.markup = d1(e), g;
  if (y === "input" || y === "textarea" || y === "select") {
    g.kind = "input", g.input_type = y === "input" ? String(e.props.type ?? "text") : y;
    for (const H of ["placeholder", "checked", "disabled"]) e.props[H] !== void 0 && (g[H] = e.props[H]);
    if (/^(checkbox|radio)$/.test(g.input_type) && (g.checked = e.checked), y !== "select" && (g.value = e.value), h.cursor === void 0 && !e.props.disabled && (y === "textarea" || ic.test(g.input_type)) && (h.cursor = "text"), e.state.focus && (y === "textarea" || ic.test(g.input_type)) && !e.props.disabled && !e.props.readOnly && (g.caret = !0), y === "input" && ic.test(g.input_type) && (g.field_w = Qv * c.values["font-size"]), y === "textarea" && h.h === void 0) {
      const H = c.values, j = (M) => M && typeof M == "object" && "px" in M ? M.px : 0, L = (M) => H[`border-${M}-style`] === "none" ? 0 : j(H[`border-${M}-width`]), A = Number(e.props.rows) > 0 ? Math.floor(Number(e.props.rows)) : 2;
      h.h = A * hr(H, r.measure) + j(H["padding-top"]) + j(H["padding-bottom"]) + L("top") + L("bottom");
    }
    const { before: z, after: O } = n1(e, c, b, r);
    return z || O ? g.children = [z, O].filter(Boolean) : g.checked && /^(checkbox|radio)$/.test(g.input_type) && (g.children = [{ kind: "div", style: { w: 12, text_size: 10, font_weight: 700, text_align: "center", line_height: "12px" }, tokens: {}, children: [{ kind: "text", text: "✓" }] }]), g;
  }
  if (y === "img") {
    g.kind = "image", g.src = e.props.src ?? null;
    const z = String(c.values["object-fit"] ?? "");
    /^(cover|contain|none|scale-down)$/.test(z) && (g.object_fit = z);
    for (const [O, H] of [["width", "w"], ["height", "h"]]) {
      const j = Number(e.props[O]);
      h[H] === void 0 && e.props[O] != null && Number.isFinite(j) && (h[H] = j);
    }
    return g;
  }
  const k = c.values["text-transform"], T = [];
  let C = !1, Y = !1;
  const E = e.childNodes.reduce((z, O) => z + (O instanceof Pt ? 1 : 0), 0);
  let X = 0;
  const K = y === "details" && !e.open ? e.children.find((z) => z.tagName === "summary") ?? null : void 0;
  for (const z of e.childNodes) {
    if (K !== void 0 && z !== K) continue;
    if (z instanceof pi) {
      if (z.hidden || z.data === "") continue;
      C = !0;
      const L = T[T.length - 1];
      if (L?.kind === "text")
        L.source = (L.source ?? L.text) + z.data, L.text = Nm(L.source, k), L.text === L.source && delete L.source;
      else {
        const A = Nm(z.data, k);
        T.push(A === z.data ? { kind: "text", text: A } : { kind: "text", text: A, source: z.data });
      }
      continue;
    }
    if (!(z instanceof Pt)) continue;
    const O = Vp(z, c, b, r, s, X === 0, X === E - 1, X);
    X++;
    const H = r.cache.get(z);
    i.volatile ||= H.volatile, i.subAnc ||= H.subAnc;
    const j = O[Ke];
    j === "inline" || j === "inline-block" || j === "inline-flex" ? C = !0 : j !== "none" && (Y = !0), T.push(O);
  }
  if (y === "summary" && c.values.display === "list-item" && !/\bnone\b/.test(String(c.values["list-style-type"] ?? c.values["list-style"] ?? ""))) {
    const z = c.values["font-size"], O = { kind: "div", style: { w: Math.round((_r * z * 2 / 3 + 1) / 2 * 100) / 100 + 9, flex_shrink: 0, text_size: z * 0.6 }, tokens: {}, children: [{ kind: "text", text: e.parentElement?.open ? "▼" : "▶" }] };
    Object.defineProperty(O, Ke, { value: "inline-block" }), T.unshift(O), C = !0;
  }
  if (y === "summary") {
    const z = a1(e, c, r);
    z && T.unshift(z);
  }
  if (/(^|\s)inline-flex(\s|$)/.test(String(e.props?.className ?? "")) && h.w === void 0) {
    for (let z = 0; z < T.length; z++)
      if (T[z].style?.flex_grow && T[z].style.min_w === 0 && T[z].style.overflow_x === "hidden") {
        const O = Ds(T, z);
        delete O.style.flex_grow, delete O.style.flex_basis;
      }
  }
  const V = h.whitespace === "nowrap" || h.flex_shrink === 0, J = (z) => r1(z) && !(V && z.style?.text_color !== void 0);
  if (!h.display && C && T.some((z) => z.kind !== "text") && T.every((z) => z.kind === "text" || J(z))) {
    const z = T.map((O) => O.kind === "text" ? O.text : O.children.map((H) => H.text).join("")).join("");
    v("approximated", "display", "inline text elements in a line of text", "(inline formatting)", "their text joined to the line, in its font"), T.splice(0, T.length, { kind: "text", text: z });
  }
  const _ = T.some((z) => z.kind !== "text");
  let x = T.length === 1 && T[0].kind !== "text" && /^inline-(block|flex)$/.test(T[0][Ke]) ? T[0] : null;
  if (!h.display && x) {
    x = Ds(T, 0);
    const z = r.cache.get(e.childNodes.find((H) => H.id === x.id))?.part.computed, O = z ? vr(c.values, r.measure) - Em(z.values, r.measure, x) : 0;
    h.display = "flex", h.flex_direction = "col", h.items = "start", O > 0 && (x.style.mt = Math.round(((x.style.mt ?? 0) + O) * 100) / 100), v("approximated", "display", `${c.values.display} holding one ${x[Ke]} box`, "(inline formatting)", "a column, the box lowered to the line's baseline");
  } else if (!h.display && T.length === 1 && (T[0].kind === "svg" || T[0].kind === "image") && T[0][Ke] === "inline" && typeof T[0].style.h == "number") {
    const z = Ds(T, 0), O = vr(c.values, r.measure), H = hr(c.values, r.measure) - O, j = (L) => Math.round(L * 100) / 100;
    h.display = "flex", h.flex_direction = "col", h.items = "start", O > z.style.h && (z.style.mt = j((z.style.mt ?? 0) + O - z.style.h)), H > 0 && (z.style.mb = j((z.style.mb ?? 0) + H)), v("approximated", "display", `${c.values.display} holding one inline image`, "(inline formatting)", "a column, the image on the line's baseline");
  } else if (!h.display && C && _) {
    if (h.display = "flex", h.flex_direction = Y ? "col" : "row", !Y) h.items = "baseline";
    else {
      const z = (O) => T[O] && (T[O].kind === "text" || !/^(block|flex|grid|table|list-item)$/.test(T[O][Ke] ?? "block"));
      for (let O = 0; O < T.length; O++) {
        if (T[O].kind === "text" || !/^inline-(block|flex)$/.test(T[O][Ke])) continue;
        const H = Ds(T, O);
        if (H.style.self ??= "start", z(O - 1) || z(O + 1)) continue;
        const j = r.cache.get(e.childNodes.find((A) => A.id === H.id))?.part.computed, L = j ? vr(c.values, r.measure) - Em(j.values, r.measure, H) : 0;
        L > 0 && (H.style.mt = Math.round(((H.style.mt ?? 0) + L) * 100) / 100);
      }
    }
    v("approximated", "display", `${c.values.display} with inline content`, "(inline formatting)", Y ? "a column of its children" : "a row on the text baseline");
  }
  const N = c.values["letter-spacing"]?.px, R = c.values["overflow-x"] !== "visible";
  if (N)
    for (let z = 0; z < T.length; z++) {
      const O = T[z];
      if (O.kind !== "text") continue;
      const H = Math.round(N * [...O.text].length * 1e3) / 1e3;
      if (N > 0 || !R) {
        T[z] = { kind: "div", style: { pr: H }, tokens: {}, children: [O] };
        continue;
      }
      const j = c.values["font-size"], L = Math.max(0.8, 1 + N / (0.55 * j)), A = Math.round(hr(c.values, r.measure) * 1e3) / 1e3;
      T[z] = { kind: "div", style: { text_size: Math.round(j * L * 1e3) / 1e3, line_height: `${A}px` }, tokens: {}, children: [O] };
    }
  return y === "button" && !h.display && T.length > 0 && T.every((z) => z.kind === "text") && (h.h !== void 0 || h.min_h !== void 0) && (h.display = "flex", h.flex_direction = "col", h.justify = "center"), g.children = T, g;
}
function o1(e, a) {
  if (!a) return null;
  let s = (a.self ? e : a.closest ? Sp(e, a.closest) : a.find ? wr(e, a.find)[0] : null)?.getAttribute(a.attr) ?? null;
  return s && a.strip && s.startsWith(a.strip) && (s = s.slice(a.strip.length)), s;
}
function c1(e, a, r) {
  const s = a.map((d) => [d, mi(d.selector)]), i = /* @__PURE__ */ new Map(), c = (d) => {
    for (const u of d.children) {
      const m = r.get(u.id);
      if (m)
        for (const [b, v] of s) {
          const h = b.textRange ? "range_name" : "name";
          if (b.textRange && m[h] != null || !v.some((T) => yc(u, T))) continue;
          const g = o1(u, b.key), y = g == null ? i.get(b.name) ?? 0 : 0;
          g == null && i.set(b.name, y + 1);
          const k = g != null ? `${b.name}:${g}` : y ? `${b.name}@${y}` : b.name;
          m[h] == null ? m[h] = k : (m.also ??= []).push(k);
        }
      c(u);
    }
  };
  c(e.documentElement);
}
const _r = 0.9521, Qp = 0.2256, vr = (e, a) => (hr(e, a) - (_r + Qp) * e["font-size"]) / 2 + _r * e["font-size"];
function Em(e, a, r) {
  const s = (m) => m && typeof m == "object" && "px" in m ? m.px : 0, i = e["border-top-style"] === "none" ? 0 : s(e["border-top-width"]), c = r?.children ?? [], d = c.length === 1 && (c[0].kind === "svg" || c[0].kind === "image") && typeof c[0].style.h == "number" ? c[0] : null, u = d ? Math.max(vr(e, a), (d.style.mt ?? 0) + d.style.h) : vr(e, a);
  return s(e["padding-top"]) + i + u;
}
const Nm = (e, a) => a === "uppercase" ? e.toUpperCase() : a === "lowercase" ? e.toLowerCase() : a === "capitalize" ? e.replace(/\b\p{L}/gu, (r) => r.toUpperCase()) : e, Xp = /* @__PURE__ */ new Set(["children", "style", "className", "key", "ref", "dangerouslySetInnerHTML"]), u1 = (e) => e === "className" ? "class" : /^(viewBox|preserveAspectRatio|gradientUnits|gradientTransform|patternUnits|xmlns)$/.test(e) ? e : e.replace(/[A-Z]/g, (a) => `-${a.toLowerCase()}`), zm = (e) => String(e).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
function d1(e) {
  if (e.props["data-perch-markup"]) return String(e.props["data-perch-markup"]);
  const a = (r) => {
    const s = [];
    for (const [c, d] of Object.entries(r.props))
      Xp.has(c) || typeof d == "function" || d === void 0 || d === null || d === !1 || typeof d == "object" || c.startsWith("data-") || c.startsWith("aria-") || c === "focusable" || c === "role" || c === "title" || s.push(`${u1(c)}="${zm(d === !0 ? "" : d)}"`);
    r.tagName === "svg" && !r.props.xmlns && s.unshift('xmlns="http://www.w3.org/2000/svg"');
    const i = r.childNodes.map((c) => c instanceof pi ? zm(c.data) : a(c)).join("");
    return `<${r.tagName}${s.length ? ` ${s.join(" ")}` : ""}>${i}</${r.tagName}>`;
  };
  return a(e);
}
function f1(e) {
  const a = e.theme?.() ?? {}, r = {};
  for (const s of Op) a[s] && (r[s] = a[s]);
  return r;
}
const m1 = { font_features: "" }, Tm = /* @__PURE__ */ new WeakMap();
function p1(e, a, r, s) {
  const i = Tm.get(e);
  if (i?.look === a) return i.cascade;
  const c = new Ov(e, { theme: r, viewport: s });
  return Tm.set(e, { look: a, cascade: c }), c;
}
function h1(e, a, r, s = {}, i = null) {
  const c = f1(a), d = a.viewport?.() ?? { width: 1e3, height: 800 }, u = JSON.stringify([c, d]);
  (s.look !== u || s.sheet !== r) && Object.assign(s, { look: u, sheet: r, cache: /* @__PURE__ */ new WeakMap(), cascade: p1(r, u, c, d), top: null });
  const { cascade: m, cache: b } = s, v = new Vv(), h = [], y = { cascade: m, cache: b, viewport: d, findings: v, log: h, add: (...C) => {
    h.push(C), v.add(...C);
  }, now: Qs(), measure: a.lineHeight ? (C) => a.lineHeight(C) : null };
  s.top ??= m.compute(e.body, m.compute(e.documentElement, null));
  const k = e.body.children;
  m.pass = {};
  let T;
  try {
    T = k.map((C, Y) => Vp(C, s.top, m1, y, 0, Y === 0, Y === k.length - 1, Y));
  } finally {
    m.pass = null;
  }
  if (i?.length) {
    const C = /* @__PURE__ */ new Map(), Y = (E) => {
      E.id && (C.set(E.id, E), delete E.name, delete E.range_name, delete E.also);
      for (const X of E.children ?? []) Y(X);
    };
    T.forEach(Y), c1(e, i, C);
  }
  return { schema: Hv, root: T[0] ?? null, overlays: T.slice(1), document_events: Zp(e), unsupported: y.findings.list() };
}
function Zp(e) {
  const a = /* @__PURE__ */ new Set();
  for (const r of [e, e.defaultView])
    for (const { type: s } of r?.listeners ?? []) vm[s] && a.add(vm[s]);
  return [...a].sort();
}
const dl = { layers: ["properties", "theme", "base", "utilities"], properties: { "--tw-translate-x": { inherits: !1, initial: "0" }, "--tw-translate-y": { inherits: !1, initial: "0" }, "--tw-translate-z": { inherits: !1, initial: "0" }, "--tw-rotate-x": { inherits: !1, initial: null }, "--tw-rotate-y": { inherits: !1, initial: null }, "--tw-rotate-z": { inherits: !1, initial: null }, "--tw-skew-x": { inherits: !1, initial: null }, "--tw-skew-y": { inherits: !1, initial: null }, "--tw-space-y-reverse": { inherits: !1, initial: "0" }, "--tw-border-style": { inherits: !1, initial: "solid" }, "--tw-leading": { inherits: !1, initial: null }, "--tw-font-weight": { inherits: !1, initial: null }, "--tw-tracking": { inherits: !1, initial: null }, "--tw-ordinal": { inherits: !1, initial: null }, "--tw-slashed-zero": { inherits: !1, initial: null }, "--tw-numeric-figure": { inherits: !1, initial: null }, "--tw-numeric-spacing": { inherits: !1, initial: null }, "--tw-numeric-fraction": { inherits: !1, initial: null }, "--tw-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-shadow-color": { inherits: !1, initial: null }, "--tw-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-inset-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-inset-shadow-color": { inherits: !1, initial: null }, "--tw-inset-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-ring-color": { inherits: !1, initial: null }, "--tw-ring-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-inset-ring-color": { inherits: !1, initial: null }, "--tw-inset-ring-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-ring-inset": { inherits: !1, initial: null }, "--tw-ring-offset-width": { inherits: !1, initial: "0" }, "--tw-ring-offset-color": { inherits: !1, initial: "#fff" }, "--tw-ring-offset-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-outline-style": { inherits: !1, initial: "solid" }, "--tw-blur": { inherits: !1, initial: null }, "--tw-brightness": { inherits: !1, initial: null }, "--tw-contrast": { inherits: !1, initial: null }, "--tw-grayscale": { inherits: !1, initial: null }, "--tw-hue-rotate": { inherits: !1, initial: null }, "--tw-invert": { inherits: !1, initial: null }, "--tw-opacity": { inherits: !1, initial: null }, "--tw-saturate": { inherits: !1, initial: null }, "--tw-sepia": { inherits: !1, initial: null }, "--tw-drop-shadow": { inherits: !1, initial: null }, "--tw-drop-shadow-color": { inherits: !1, initial: null }, "--tw-drop-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-drop-shadow-size": { inherits: !1, initial: null }, "--tw-backdrop-blur": { inherits: !1, initial: null }, "--tw-backdrop-brightness": { inherits: !1, initial: null }, "--tw-backdrop-contrast": { inherits: !1, initial: null }, "--tw-backdrop-grayscale": { inherits: !1, initial: null }, "--tw-backdrop-hue-rotate": { inherits: !1, initial: null }, "--tw-backdrop-invert": { inherits: !1, initial: null }, "--tw-backdrop-opacity": { inherits: !1, initial: null }, "--tw-backdrop-saturate": { inherits: !1, initial: null }, "--tw-backdrop-sepia": { inherits: !1, initial: null }, "--tw-duration": { inherits: !1, initial: null }, "--tw-ease": { inherits: !1, initial: null }, "--tw-content": { inherits: !1, initial: '""' } }, rules: [[":root, :host", null, 2, [["--spacing", ".25rem"], ["--text-xs", ".75rem"], ["--text-xs--line-height", "calc(1 / .75)"], ["--text-sm", ".875rem"], ["--text-sm--line-height", "calc(1.25 / .875)"], ["--font-weight-normal", "400"], ["--font-weight-medium", "500"], ["--font-weight-semibold", "600"], ["--font-weight-bold", "700"], ["--tracking-wide", ".025em"], ["--leading-tight", "1.25"], ["--leading-relaxed", "1.625"], ["--ease-out", "cubic-bezier(0, 0, .2, 1)"], ["--animate-pulse", "pulse 2s cubic-bezier(.4, 0, .6, 1) infinite"], ["--blur-xl", "24px"], ["--default-transition-duration", ".15s"], ["--default-transition-timing-function", "cubic-bezier(.4, 0, .2, 1)"], ["--animate-toast-in", "toast-in .2s cubic-bezier(.22, 1, .36, 1)"], ["--animate-host-pulse", "host-connecting-pulse 1.4s ease-in-out infinite"], ["--animate-drop-zone", "drop-zone-in .14s ease-out, drop-zone-pulse 1.2s ease-in-out .14s infinite"]]], ["::selection", null, 3, [["background", "var(--accent)"], ["color", "var(--panel-bg)"]]], [":where(input, textarea)::placeholder", null, 3, [["color", "var(--subtext-0)"], ["opacity", "1"]]], [":where(button, input, select, textarea)", null, 3, [["border", "0"]]], [':where(button, a[href], select, summary, [role="button"], [role="menuitem"]):focus-visible', null, 3, [["outline", "2px solid var(--accent)"], ["outline-offset", "-2px"]]], ["::-webkit-scrollbar", null, 3, [["width", "var(--scrollbar-size)"], ["height", "var(--scrollbar-size)"]]], ["::-webkit-scrollbar-track", null, 3, [["background", "none"]]], ["::-webkit-scrollbar-corner", null, 3, [["background", "none"]]], ["::-webkit-scrollbar-thumb", null, 3, [["background", "var(--text)"]]], ["::-webkit-scrollbar-thumb", null, 3, [["background", "color-mix(in srgb, var(--text) 20%, transparent)"]]], ["::-webkit-scrollbar-thumb", null, 3, [["border-radius", "var(--scrollbar-size)"]]], ["::-webkit-scrollbar-thumb:hover", null, 3, [["background", "var(--text)"]]], ["::-webkit-scrollbar-thumb:hover", null, 3, [["background", "color-mix(in srgb, var(--text) 40%, transparent)"]]], [".xterm .xterm-scrollable-element > .xterm-scrollbar > .xterm-slider", null, 3, [["border-radius", "var(--scrollbar-size)"]]], [".\\@container, .\\[container-type\\:inline-size\\]", null, 4, [["container-type", "inline-size"]]], [".pointer-events-auto", null, 4, [["pointer-events", "auto"]]], [".pointer-events-none", null, 4, [["pointer-events", "none"]]], [".collapse", null, 4, [["visibility", "collapse"]]], [".invisible", null, 4, [["visibility", "hidden"]]], [".visible", null, 4, [["visibility", "visible"]]], [".sr-only", null, 4, [["clip-path", "inset(50%)"], ["white-space", "nowrap"], ["border-width", "0"], ["width", "1px"], ["height", "1px"], ["margin", "-1px"], ["padding", "0"], ["position", "absolute"], ["overflow", "hidden"]]], [".absolute", null, 4, [["position", "absolute"]]], [".fixed", null, 4, [["position", "fixed"]]], [".relative", null, 4, [["position", "relative"]]], [".static", null, 4, [["position", "static"]]], [".sticky", null, 4, [["position", "sticky"]]], [".inset-0", null, 4, [["inset", "0"]]], [".inset-x-0", null, 4, [["inset-inline", "0"]]], [".inset-x-2", null, 4, [["inset-inline", "calc(var(--spacing) * 2)"]]], [".inset-y-0", null, 4, [["inset-block", "0"]]], [".-top-1", null, 4, [["top", "calc(var(--spacing) * -1)"]]], [".-top-1\\.5", null, 4, [["top", "calc(var(--spacing) * -1.5)"]]], [".top-0", null, 4, [["top", "0"]]], [".top-1", null, 4, [["top", "var(--spacing)"]]], [".top-1\\.5", null, 4, [["top", "calc(var(--spacing) * 1.5)"]]], [".top-1\\/2", null, 4, [["top", "50%"]]], [".top-2", null, 4, [["top", "calc(var(--spacing) * 2)"]]], [".top-3", null, 4, [["top", "calc(var(--spacing) * 3)"]]], [".top-4", null, 4, [["top", "calc(var(--spacing) * 4)"]]], [".top-\\[0\\.1rem\\]", null, 4, [["top", ".1rem"]]], [".top-\\[7px\\]", null, 4, [["top", "7px"]]], [".top-\\[18px\\]", null, 4, [["top", "18px"]]], [".top-\\[21px\\]", null, 4, [["top", "21px"]]], [".top-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-top\\)\\)\\]", null, 4, [["top", "max(.75rem, env(safe-area-inset-top))"]]], [".top-full", null, 4, [["top", "100%"]]], [".top-px", null, 4, [["top", "1px"]]], [".-right-1", null, 4, [["right", "calc(var(--spacing) * -1)"]]], [".-right-1\\.5", null, 4, [["right", "calc(var(--spacing) * -1.5)"]]], [".right-0", null, 4, [["right", "0"]]], [".right-1", null, 4, [["right", "var(--spacing)"]]], [".right-3", null, 4, [["right", "calc(var(--spacing) * 3)"]]], [".right-4", null, 4, [["right", "calc(var(--spacing) * 4)"]]], [".right-\\[0\\.8rem\\]", null, 4, [["right", ".8rem"]]], [".right-\\[0\\.25rem\\]", null, 4, [["right", ".25rem"]]], [".right-\\[1\\.6rem\\]", null, 4, [["right", "1.6rem"]]], [".right-\\[3px\\]", null, 4, [["right", "3px"]]], [".right-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-right\\)\\)\\]", null, 4, [["right", "max(.75rem, env(safe-area-inset-right))"]]], [".right-full", null, 4, [["right", "100%"]]], [".-bottom-\\[4px\\]", null, 4, [["bottom", "-4px"]]], [".bottom-0", null, 4, [["bottom", "0"]]], [".bottom-2", null, 4, [["bottom", "calc(var(--spacing) * 2)"]]], [".bottom-3", null, 4, [["bottom", "calc(var(--spacing) * 3)"]]], [".bottom-\\[0\\.8rem\\]", null, 4, [["bottom", ".8rem"]]], [".bottom-full", null, 4, [["bottom", "100%"]]], [".-left-8", null, 4, [["left", "calc(var(--spacing) * -8)"]]], [".-left-\\[2px\\]", null, 4, [["left", "-2px"]]], [".-left-\\[3px\\]", null, 4, [["left", "-3px"]]], [".-left-px", null, 4, [["left", "-1px"]]], [".left-0", null, 4, [["left", "0"]]], [".left-2", null, 4, [["left", "calc(var(--spacing) * 2)"]]], [".left-\\[0\\.1rem\\]", null, 4, [["left", ".1rem"]]], [".left-\\[3px\\]", null, 4, [["left", "3px"]]], [".left-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["left", "max(.75rem, env(safe-area-inset-left))"]]], [".left-full", null, 4, [["left", "100%"]]], [".left-px", null, 4, [["left", "1px"]]], [".isolate", null, 4, [["isolation", "isolate"]]], [".z-4", null, 4, [["z-index", "4"]]], [".z-5", null, 4, [["z-index", "5"]]], [".z-10", null, 4, [["z-index", "10"]]], [".z-20", null, 4, [["z-index", "20"]]], [".z-30", null, 4, [["z-index", "30"]]], [".z-40", null, 4, [["z-index", "40"]]], [".z-50", null, 4, [["z-index", "50"]]], [".z-\\[2\\]", null, 4, [["z-index", "2"]]], [".z-\\[3\\]", null, 4, [["z-index", "3"]]], [".z-\\[5\\]", null, 4, [["z-index", "5"]]], [".z-\\[1000\\]", null, 4, [["z-index", "1000"]]], [".z-\\[2000\\]", null, 4, [["z-index", "2000"]]], [".z-\\[2100\\]", null, 4, [["z-index", "2100"]]], [".z-\\[2200\\]", null, 4, [["z-index", "2200"]]], [".z-\\[3000\\]", null, 4, [["z-index", "3000"]]], [".z-\\[3100\\]", null, 4, [["z-index", "3100"]]], [".z-\\[4000\\]", null, 4, [["z-index", "4000"]]], [".z-\\[9998\\]", null, 4, [["z-index", "9998"]]], [".z-\\[9999\\]", null, 4, [["z-index", "9999"]]], [".z-\\[10000\\]", null, 4, [["z-index", "10000"]]], [".z-\\[10001\\]", null, 4, [["z-index", "10001"]]], [".z-auto", null, 4, [["z-index", "auto"]]], [".order-last", null, 4, [["order", "9999"]]], [".col-\\[1\\/-1\\]", null, 4, [["grid-column", "1 / -1"]]], [".container", null, 4, [["width", "100%"]]], [".container", ["(min-width: 40rem)"], 4, [["max-width", "40rem"]]], [".container", ["(min-width: 48rem)"], 4, [["max-width", "48rem"]]], [".container", ["(min-width: 64rem)"], 4, [["max-width", "64rem"]]], [".container", ["(min-width: 80rem)"], 4, [["max-width", "80rem"]]], [".container", ["(min-width: 96rem)"], 4, [["max-width", "96rem"]]], [".m-0", null, 4, [["margin", "0"]]], [".m-2", null, 4, [["margin", "calc(var(--spacing) * 2)"]]], [".m-auto", null, 4, [["margin", "auto"]]], [".mx-0", null, 4, [["margin-inline", "0"]]], [".mx-0\\.5", null, 4, [["margin-inline", "calc(var(--spacing) * .5)"]]], [".mx-2", null, 4, [["margin-inline", "calc(var(--spacing) * 2)"]]], [".mx-3", null, 4, [["margin-inline", "calc(var(--spacing) * 3)"]]], [".mx-\\[0\\.3rem\\]", null, 4, [["margin-inline", ".3rem"]]], [".mx-\\[0\\.5rem\\]", null, 4, [["margin-inline", ".5rem"]]], [".mx-\\[0\\.7rem\\]", null, 4, [["margin-inline", ".7rem"]]], [".mx-\\[0\\.65rem\\]", null, 4, [["margin-inline", ".65rem"]]], [".mx-\\[3px\\]", null, 4, [["margin-inline", "3px"]]], [".mx-\\[11px\\]", null, 4, [["margin-inline", "11px"]]], [".mx-auto", null, 4, [["margin-inline", "auto"]]], [".my-0\\.5", null, 4, [["margin-block", "calc(var(--spacing) * .5)"]]], [".my-1", null, 4, [["margin-block", "var(--spacing)"]]], [".my-2", null, 4, [["margin-block", "calc(var(--spacing) * 2)"]]], [".my-\\[0\\.2rem\\]", null, 4, [["margin-block", ".2rem"]]], [".my-\\[0\\.3rem\\]", null, 4, [["margin-block", ".3rem"]]], [".my-\\[0\\.6rem\\]", null, 4, [["margin-block", ".6rem"]]], [".my-\\[0\\.28rem\\]", null, 4, [["margin-block", ".28rem"]]], [".my-\\[0\\.45rem\\]", null, 4, [["margin-block", ".45rem"]]], [".my-\\[0\\.55rem\\]", null, 4, [["margin-block", ".55rem"]]], [".my-\\[3px\\]", null, 4, [["margin-block", "3px"]]], [".-mt-\\[2px\\]", null, 4, [["margin-top", "-2px"]]], [".mt-0", null, 4, [["margin-top", "0"]]], [".mt-0\\.5", null, 4, [["margin-top", "calc(var(--spacing) * .5)"]]], [".mt-1", null, 4, [["margin-top", "var(--spacing)"]]], [".mt-1\\.5", null, 4, [["margin-top", "calc(var(--spacing) * 1.5)"]]], [".mt-2", null, 4, [["margin-top", "calc(var(--spacing) * 2)"]]], [".mt-3", null, 4, [["margin-top", "calc(var(--spacing) * 3)"]]], [".mt-4", null, 4, [["margin-top", "calc(var(--spacing) * 4)"]]], [".mt-\\[0\\.1rem\\]", null, 4, [["margin-top", ".1rem"]]], [".mt-\\[0\\.2rem\\]", null, 4, [["margin-top", ".2rem"]]], [".mt-\\[0\\.3rem\\]", null, 4, [["margin-top", ".3rem"]]], [".mt-\\[0\\.4rem\\]", null, 4, [["margin-top", ".4rem"]]], [".mt-\\[0\\.5em\\]", null, 4, [["margin-top", ".5em"]]], [".mt-\\[0\\.15rem\\]", null, 4, [["margin-top", ".15rem"]]], [".mt-\\[0\\.35rem\\]", null, 4, [["margin-top", ".35rem"]]], [".-mr-1", null, 4, [["margin-right", "calc(var(--spacing) * -1)"]]], [".mr-1", null, 4, [["margin-right", "var(--spacing)"]]], [".mr-1\\.5", null, 4, [["margin-right", "calc(var(--spacing) * 1.5)"]]], [".mr-\\[0\\.3rem\\]", null, 4, [["margin-right", ".3rem"]]], [".mr-\\[0\\.7rem\\]", null, 4, [["margin-right", ".7rem"]]], [".mr-auto", null, 4, [["margin-right", "auto"]]], [".mb-0", null, 4, [["margin-bottom", "0"]]], [".mb-0\\.5", null, 4, [["margin-bottom", "calc(var(--spacing) * .5)"]]], [".mb-1", null, 4, [["margin-bottom", "var(--spacing)"]]], [".mb-1\\.5", null, 4, [["margin-bottom", "calc(var(--spacing) * 1.5)"]]], [".mb-2", null, 4, [["margin-bottom", "calc(var(--spacing) * 2)"]]], [".mb-3", null, 4, [["margin-bottom", "calc(var(--spacing) * 3)"]]], [".mb-4", null, 4, [["margin-bottom", "calc(var(--spacing) * 4)"]]], [".mb-8", null, 4, [["margin-bottom", "calc(var(--spacing) * 8)"]]], [".mb-\\[0\\.2rem\\]", null, 4, [["margin-bottom", ".2rem"]]], [".mb-\\[0\\.3rem\\]", null, 4, [["margin-bottom", ".3rem"]]], [".mb-\\[0\\.4rem\\]", null, 4, [["margin-bottom", ".4rem"]]], [".mb-\\[0\\.6rem\\]", null, 4, [["margin-bottom", ".6rem"]]], [".mb-\\[0\\.7rem\\]", null, 4, [["margin-bottom", ".7rem"]]], [".mb-\\[0\\.9rem\\]", null, 4, [["margin-bottom", ".9rem"]]], [".mb-\\[0\\.15rem\\]", null, 4, [["margin-bottom", ".15rem"]]], [".mb-\\[0\\.35rem\\]", null, 4, [["margin-bottom", ".35rem"]]], [".mb-\\[0\\.45rem\\]", null, 4, [["margin-bottom", ".45rem"]]], [".mb-\\[0\\.55rem\\]", null, 4, [["margin-bottom", ".55rem"]]], [".mb-\\[1\\.1rem\\]", null, 4, [["margin-bottom", "1.1rem"]]], [".-ml-0\\.5", null, 4, [["margin-left", "calc(var(--spacing) * -.5)"]]], [".-ml-1", null, 4, [["margin-left", "calc(var(--spacing) * -1)"]]], [".-ml-2", null, 4, [["margin-left", "calc(var(--spacing) * -2)"]]], [".ml-1", null, 4, [["margin-left", "var(--spacing)"]]], [".ml-2", null, 4, [["margin-left", "calc(var(--spacing) * 2)"]]], [".ml-4", null, 4, [["margin-left", "calc(var(--spacing) * 4)"]]], [".ml-\\[0\\.3rem\\]", null, 4, [["margin-left", ".3rem"]]], [".ml-\\[0\\.4rem\\]", null, 4, [["margin-left", ".4rem"]]], [".ml-\\[0\\.5rem\\]", null, 4, [["margin-left", ".5rem"]]], [".ml-\\[0\\.9rem\\]", null, 4, [["margin-left", ".9rem"]]], [".ml-\\[0\\.35rem\\]", null, 4, [["margin-left", ".35rem"]]], [".ml-\\[0\\.55rem\\]", null, 4, [["margin-left", ".55rem"]]], [".ml-\\[1\\.45rem\\]", null, 4, [["margin-left", "1.45rem"]]], [".ml-\\[1\\.375rem\\]", null, 4, [["margin-left", "1.375rem"]]], [".ml-\\[2\\.025rem\\]", null, 4, [["margin-left", "2.025rem"]]], [".ml-\\[2\\.375rem\\]", null, 4, [["margin-left", "2.375rem"]]], [".ml-\\[6\\.1rem\\]", null, 4, [["margin-left", "6.1rem"]]], [".ml-auto", null, 4, [["margin-left", "auto"]]], [".box-border", null, 4, [["box-sizing", "border-box"]]], [".\\!hidden", null, 4, [["display", "none", 1]]], [".\\[display\\:-webkit-box\\]", null, 4, [["display", "-webkit-box"]]], [".\\[display\\:var\\(--pane-grip\\,flex\\)\\]", null, 4, [["display", "var(--pane-grip, flex)"]]], [".block", null, 4, [["display", "block"]]], [".contents", null, 4, [["display", "contents"]]], [".flex", null, 4, [["display", "flex"]]], [".grid", null, 4, [["display", "grid"]]], [".hidden", null, 4, [["display", "none"]]], [".inline", null, 4, [["display", "inline"]]], [".inline-block", null, 4, [["display", "inline-block"]]], [".inline-flex", null, 4, [["display", "inline-flex"]]], [".table", null, 4, [["display", "table"]]], [".size-1", null, 4, [["width", "var(--spacing)"], ["height", "var(--spacing)"]]], [".size-1\\.5", null, 4, [["width", "calc(var(--spacing) * 1.5)"], ["height", "calc(var(--spacing) * 1.5)"]]], [".size-2", null, 4, [["width", "calc(var(--spacing) * 2)"], ["height", "calc(var(--spacing) * 2)"]]], [".size-3", null, 4, [["width", "calc(var(--spacing) * 3)"], ["height", "calc(var(--spacing) * 3)"]]], [".size-5", null, 4, [["width", "calc(var(--spacing) * 5)"], ["height", "calc(var(--spacing) * 5)"]]], [".size-6", null, 4, [["width", "calc(var(--spacing) * 6)"], ["height", "calc(var(--spacing) * 6)"]]], [".size-7", null, 4, [["width", "calc(var(--spacing) * 7)"], ["height", "calc(var(--spacing) * 7)"]]], [".size-8", null, 4, [["width", "calc(var(--spacing) * 8)"], ["height", "calc(var(--spacing) * 8)"]]], [".size-11", null, 4, [["width", "calc(var(--spacing) * 11)"], ["height", "calc(var(--spacing) * 11)"]]], [".size-14", null, 4, [["width", "calc(var(--spacing) * 14)"], ["height", "calc(var(--spacing) * 14)"]]], [".size-20", null, 4, [["width", "calc(var(--spacing) * 20)"], ["height", "calc(var(--spacing) * 20)"]]], [".size-\\[0\\.6rem\\]", null, 4, [["width", ".6rem"], ["height", ".6rem"]]], [".size-\\[1\\.2rem\\]", null, 4, [["width", "1.2rem"], ["height", "1.2rem"]]], [".size-\\[5px\\]", null, 4, [["width", "5px"], ["height", "5px"]]], [".size-\\[14px\\]", null, 4, [["width", "14px"], ["height", "14px"]]], [".size-\\[calc\\(14px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["width", "calc(14px * var(--zoom, 1))"], ["height", "calc(14px * var(--zoom, 1))"]]], [".size-full", null, 4, [["width", "100%"], ["height", "100%"]]], [".h-1", null, 4, [["height", "var(--spacing)"]]], [".h-1\\.5", null, 4, [["height", "calc(var(--spacing) * 1.5)"]]], [".h-2", null, 4, [["height", "calc(var(--spacing) * 2)"]]], [".h-3", null, 4, [["height", "calc(var(--spacing) * 3)"]]], [".h-4", null, 4, [["height", "calc(var(--spacing) * 4)"]]], [".h-5", null, 4, [["height", "calc(var(--spacing) * 5)"]]], [".h-6", null, 4, [["height", "calc(var(--spacing) * 6)"]]], [".h-7", null, 4, [["height", "calc(var(--spacing) * 7)"]]], [".h-8", null, 4, [["height", "calc(var(--spacing) * 8)"]]], [".h-9", null, 4, [["height", "calc(var(--spacing) * 9)"]]], [".h-11", null, 4, [["height", "calc(var(--spacing) * 11)"]]], [".h-12", null, 4, [["height", "calc(var(--spacing) * 12)"]]], [".h-20", null, 4, [["height", "calc(var(--spacing) * 20)"]]], [".h-44", null, 4, [["height", "calc(var(--spacing) * 44)"]]], [".h-\\[1\\.1rem\\]", null, 4, [["height", "1.1rem"]]], [".h-\\[1\\.3rem\\]", null, 4, [["height", "1.3rem"]]], [".h-\\[1\\.4rem\\]", null, 4, [["height", "1.4rem"]]], [".h-\\[1\\.25rem\\]", null, 4, [["height", "1.25rem"]]], [".h-\\[2px\\]", null, 4, [["height", "2px"]]], [".h-\\[5px\\]", null, 4, [["height", "5px"]]], [".h-\\[8rem\\]", null, 4, [["height", "8rem"]]], [".h-\\[14px\\]", null, 4, [["height", "14px"]]], [".h-\\[18px\\]", null, 4, [["height", "18px"]]], [".h-\\[26px\\]", null, 4, [["height", "26px"]]], [".h-\\[29px\\]", null, 4, [["height", "29px"]]], [".h-\\[43px\\]", null, 4, [["height", "43px"]]], [".h-\\[calc\\(100\\%-max\\(0\\.5rem\\,env\\(safe-area-inset-top\\)\\)\\)\\]", null, 4, [["height", "calc(100% - max(.5rem, env(safe-area-inset-top)))"]]], [".h-auto", null, 4, [["height", "auto"]]], [".h-full", null, 4, [["height", "100%"]]], [".h-px", null, 4, [["height", "1px"]]], [".max-h-24", null, 4, [["max-height", "calc(var(--spacing) * 24)"]]], [".max-h-40", null, 4, [["max-height", "calc(var(--spacing) * 40)"]]], [".max-h-48", null, 4, [["max-height", "calc(var(--spacing) * 48)"]]], [".max-h-56", null, 4, [["max-height", "calc(var(--spacing) * 56)"]]], [".max-h-72", null, 4, [["max-height", "calc(var(--spacing) * 72)"]]], [".max-h-\\[8rem\\]", null, 4, [["max-height", "8rem"]]], [".max-h-\\[13rem\\]", null, 4, [["max-height", "13rem"]]], [".max-h-\\[16rem\\]", null, 4, [["max-height", "16rem"]]], [".max-h-\\[30\\%\\]", null, 4, [["max-height", "30%"]]], [".max-h-\\[30vh\\]", null, 4, [["max-height", "30vh"]]], [".max-h-\\[35vh\\]", null, 4, [["max-height", "35vh"]]], [".max-h-\\[40\\%\\]", null, 4, [["max-height", "40%"]]], [".max-h-\\[40vh\\]", null, 4, [["max-height", "40vh"]]], [".max-h-\\[50dvh\\]", null, 4, [["max-height", "50dvh"]]], [".max-h-\\[50vh\\]", null, 4, [["max-height", "50vh"]]], [".max-h-\\[60\\%\\]", null, 4, [["max-height", "60%"]]], [".max-h-\\[70\\%\\]", null, 4, [["max-height", "70%"]]], [".max-h-\\[85vh\\]", null, 4, [["max-height", "85vh"]]], [".max-h-\\[90\\%\\]", null, 4, [["max-height", "90%"]]], [".max-h-\\[190px\\]", null, 4, [["max-height", "190px"]]], [".max-h-\\[240px\\]", null, 4, [["max-height", "240px"]]], [".max-h-\\[260px\\]", null, 4, [["max-height", "260px"]]], [".max-h-\\[calc\\(85vh-4rem\\)\\]", null, 4, [["max-height", "calc(85vh - 4rem)"]]], [".max-h-\\[calc\\(100dvh_-_2rem\\)\\]", null, 4, [["max-height", "calc(100dvh - 2rem)"]]], [".max-h-\\[calc\\(100dvh_-_4rem\\)\\]", null, 4, [["max-height", "calc(100dvh - 4rem)"]]], [".max-h-\\[min\\(420px\\,calc\\(100dvh_-_16vh_-_2rem\\)\\)\\]", null, 4, [["max-height", "min(420px, 100dvh - 16vh - 2rem)"]]], [".max-h-\\[min\\(480px\\,calc\\(100dvh_-_16vh_-_2rem\\)\\)\\]", null, 4, [["max-height", "min(480px, 100dvh - 16vh - 2rem)"]]], [".max-h-full", null, 4, [["max-height", "100%"]]], [".min-h-0", null, 4, [["min-height", "0"]]], [".min-h-6", null, 4, [["min-height", "calc(var(--spacing) * 6)"]]], [".min-h-7", null, 4, [["min-height", "calc(var(--spacing) * 7)"]]], [".min-h-8", null, 4, [["min-height", "calc(var(--spacing) * 8)"]]], [".min-h-9", null, 4, [["min-height", "calc(var(--spacing) * 9)"]]], [".min-h-10", null, 4, [["min-height", "calc(var(--spacing) * 10)"]]], [".min-h-11", null, 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".min-h-12", null, 4, [["min-height", "calc(var(--spacing) * 12)"]]], [".min-h-20", null, 4, [["min-height", "calc(var(--spacing) * 20)"]]], [".min-h-40", null, 4, [["min-height", "calc(var(--spacing) * 40)"]]], [".min-h-\\[1\\.5em\\]", null, 4, [["min-height", "1.5em"]]], [".min-h-\\[1\\.7rem\\]", null, 4, [["min-height", "1.7rem"]]], [".min-h-\\[1\\.8rem\\]", null, 4, [["min-height", "1.8rem"]]], [".min-h-\\[2\\.5rem\\]", null, 4, [["min-height", "2.5rem"]]], [".min-h-\\[3\\.2rem\\]", null, 4, [["min-height", "3.2rem"]]], [".min-h-\\[3\\.25rem\\]", null, 4, [["min-height", "3.25rem"]]], [".min-h-\\[6rem\\]", null, 4, [["min-height", "6rem"]]], [".min-h-\\[8rem\\]", null, 4, [["min-height", "8rem"]]], [".min-h-\\[10rem\\]", null, 4, [["min-height", "10rem"]]], [".min-h-\\[12rem\\]", null, 4, [["min-height", "12rem"]]], [".min-h-\\[13rem\\]", null, 4, [["min-height", "13rem"]]], [".min-h-\\[32px\\]", null, 4, [["min-height", "32px"]]], [".min-h-\\[44px\\]", null, 4, [["min-height", "44px"]]], [".min-h-\\[60px\\]", null, 4, [["min-height", "60px"]]], [".min-h-\\[100dvh\\]", null, 4, [["min-height", "100dvh"]]], [".min-h-\\[calc\\(22px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["min-height", "calc(22px * var(--zoom, 1))"]]], [".min-h-full", null, 4, [["min-height", "100%"]]], [".w-2", null, 4, [["width", "calc(var(--spacing) * 2)"]]], [".w-2\\.5", null, 4, [["width", "calc(var(--spacing) * 2.5)"]]], [".w-3", null, 4, [["width", "calc(var(--spacing) * 3)"]]], [".w-3\\.5", null, 4, [["width", "calc(var(--spacing) * 3.5)"]]], [".w-4", null, 4, [["width", "calc(var(--spacing) * 4)"]]], [".w-5", null, 4, [["width", "calc(var(--spacing) * 5)"]]], [".w-7", null, 4, [["width", "calc(var(--spacing) * 7)"]]], [".w-8", null, 4, [["width", "calc(var(--spacing) * 8)"]]], [".w-9", null, 4, [["width", "calc(var(--spacing) * 9)"]]], [".w-10", null, 4, [["width", "calc(var(--spacing) * 10)"]]], [".w-11", null, 4, [["width", "calc(var(--spacing) * 11)"]]], [".w-20", null, 4, [["width", "calc(var(--spacing) * 20)"]]], [".w-40", null, 4, [["width", "calc(var(--spacing) * 40)"]]], [".w-44", null, 4, [["width", "calc(var(--spacing) * 44)"]]], [".w-60", null, 4, [["width", "calc(var(--spacing) * 60)"]]], [".w-\\[0\\.7rem\\]", null, 4, [["width", ".7rem"]]], [".w-\\[0\\.9rem\\]", null, 4, [["width", ".9rem"]]], [".w-\\[1\\.1rem\\]", null, 4, [["width", "1.1rem"]]], [".w-\\[1\\.4rem\\]", null, 4, [["width", "1.4rem"]]], [".w-\\[1\\.5rem\\]", null, 4, [["width", "1.5rem"]]], [".w-\\[1\\.6rem\\]", null, 4, [["width", "1.6rem"]]], [".w-\\[1\\.25rem\\]", null, 4, [["width", "1.25rem"]]], [".w-\\[2\\.4rem\\]", null, 4, [["width", "2.4rem"]]], [".w-\\[2\\.25rem\\]", null, 4, [["width", "2.25rem"]]], [".w-\\[6rem\\]", null, 4, [["width", "6rem"]]], [".w-\\[11rem\\]", null, 4, [["width", "11rem"]]], [".w-\\[13px\\]", null, 4, [["width", "13px"]]], [".w-\\[15rem\\]", null, 4, [["width", "15rem"]]], [".w-\\[16rem\\]", null, 4, [["width", "16rem"]]], [".w-\\[18px\\]", null, 4, [["width", "18px"]]], [".w-\\[100cqi\\]", null, 4, [["width", "100cqi"]]], [".w-\\[300px\\]", null, 4, [["width", "300px"]]], [".w-\\[360px\\]", null, 4, [["width", "360px"]]], [".w-\\[calc\\(\\(100\\%-0\\.875rem\\)\\/8\\)\\]", null, 4, [["width", "calc(12.5% - .109375rem)"]]], [".w-\\[calc\\(100\\%_-_0\\.6rem\\)\\]", null, 4, [["width", "calc(100% - .6rem)"]]], [".w-\\[calc\\(100\\%_-_1rem\\)\\]", null, 4, [["width", "calc(100% - 1rem)"]]], [".w-\\[min\\(22rem\\,calc\\(100vw-3rem\\)\\)\\]", null, 4, [["width", "min(22rem, 100vw - 3rem)"]]], [".w-\\[min\\(26rem\\,80vw\\)\\]", null, 4, [["width", "min(26rem, 80vw)"]]], [".w-\\[min\\(26rem\\,100\\%\\)\\]", null, 4, [["width", "min(26rem, 100%)"]]], [".w-\\[min\\(28rem\\,calc\\(100vw-2\\.5rem\\)\\)\\]", null, 4, [["width", "min(28rem, 100vw - 2.5rem)"]]], [".w-\\[min\\(30rem\\,92vw\\)\\]", null, 4, [["width", "min(30rem, 92vw)"]]], [".w-\\[min\\(32rem\\,100\\%\\)\\]", null, 4, [["width", "min(32rem, 100%)"]]], [".w-\\[min\\(340px\\,calc\\(100vw-16px\\)\\)\\]", null, 4, [["width", "min(340px, 100vw - 16px)"]]], [".w-\\[min\\(360px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(360px, 100vw - 2rem)"]]], [".w-\\[min\\(420px\\,calc\\(100vw_-_16px\\)\\)\\]", null, 4, [["width", "min(420px, 100vw - 16px)"]]], [".w-\\[min\\(480px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(480px, 100vw - 2rem)"]]], [".w-\\[min\\(560px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(560px, 100vw - 2rem)"]]], [".w-\\[var\\(--sidebar-width\\,240px\\)\\]", null, 4, [["width", "var(--sidebar-width, 240px)"]]], [".w-\\[var\\(--tools-width\\)\\]", null, 4, [["width", "var(--tools-width)"]]], [".w-auto", null, 4, [["width", "auto"]]], [".w-full", null, 4, [["width", "100%"]]], [".w-px", null, 4, [["width", "1px"]]], [".max-w-24", null, 4, [["max-width", "calc(var(--spacing) * 24)"]]], [".max-w-32", null, 4, [["max-width", "calc(var(--spacing) * 32)"]]], [".max-w-\\[9rem\\]", null, 4, [["max-width", "9rem"]]], [".max-w-\\[10rem\\]", null, 4, [["max-width", "10rem"]]], [".max-w-\\[11rem\\]", null, 4, [["max-width", "11rem"]]], [".max-w-\\[12rem\\]", null, 4, [["max-width", "12rem"]]], [".max-w-\\[14rem\\]", null, 4, [["max-width", "14rem"]]], [".max-w-\\[16rem\\]", null, 4, [["max-width", "16rem"]]], [".max-w-\\[18rem\\]", null, 4, [["max-width", "18rem"]]], [".max-w-\\[24rem\\]", null, 4, [["max-width", "24rem"]]], [".max-w-\\[25\\%\\]", null, 4, [["max-width", "25%"]]], [".max-w-\\[26rem\\]", null, 4, [["max-width", "26rem"]]], [".max-w-\\[28rem\\]", null, 4, [["max-width", "28rem"]]], [".max-w-\\[35\\%\\]", null, 4, [["max-width", "35%"]]], [".max-w-\\[38\\%\\]", null, 4, [["max-width", "38%"]]], [".max-w-\\[40\\%\\]", null, 4, [["max-width", "40%"]]], [".max-w-\\[45\\%\\]", null, 4, [["max-width", "45%"]]], [".max-w-\\[46rem\\]", null, 4, [["max-width", "46rem"]]], [".max-w-\\[50\\%\\]", null, 4, [["max-width", "50%"]]], [".max-w-\\[55\\%\\]", null, 4, [["max-width", "55%"]]], [".max-w-\\[56rem\\]", null, 4, [["max-width", "56rem"]]], [".max-w-\\[85\\%\\]", null, 4, [["max-width", "85%"]]], [".max-w-\\[96px\\]", null, 4, [["max-width", "96px"]]], [".max-w-\\[140px\\]", null, 4, [["max-width", "140px"]]], [".max-w-\\[260px\\]", null, 4, [["max-width", "260px"]]], [".max-w-\\[320px\\]", null, 4, [["max-width", "320px"]]], [".max-w-\\[min\\(22rem\\,calc\\(100\\%-1\\.5rem\\)\\)\\]", null, 4, [["max-width", "min(22rem, 100% - 1.5rem)"]]], [".max-w-\\[min\\(30rem\\,calc\\(100\\%-1\\.6rem\\)\\)\\]", null, 4, [["max-width", "min(30rem, 100% - 1.6rem)"]]], [".max-w-\\[min\\(34rem\\,calc\\(100\\%-1\\.5rem\\)\\)\\]", null, 4, [["max-width", "min(34rem, 100% - 1.5rem)"]]], [".max-w-\\[min\\(42rem\\,calc\\(100cqi-6\\.9rem\\)\\)\\]", null, 4, [["max-width", "min(42rem, 100cqi - 6.9rem)"]]], [".max-w-\\[min\\(320px\\,calc\\(100vw_-_24px\\)\\)\\]", null, 4, [["max-width", "min(320px, 100vw - 24px)"]]], [".max-w-full", null, 4, [["max-width", "100%"]]], [".max-w-none", null, 4, [["max-width", "none"]]], [".min-w-0", null, 4, [["min-width", "0"]]], [".min-w-6", null, 4, [["min-width", "calc(var(--spacing) * 6)"]]], [".min-w-8", null, 4, [["min-width", "calc(var(--spacing) * 8)"]]], [".min-w-11", null, 4, [["min-width", "calc(var(--spacing) * 11)"]]], [".min-w-12", null, 4, [["min-width", "calc(var(--spacing) * 12)"]]], [".min-w-16", null, 4, [["min-width", "calc(var(--spacing) * 16)"]]], [".min-w-24", null, 4, [["min-width", "calc(var(--spacing) * 24)"]]], [".min-w-36", null, 4, [["min-width", "calc(var(--spacing) * 36)"]]], [".min-w-\\[1\\.25rem\\]", null, 4, [["min-width", "1.25rem"]]], [".min-w-\\[1\\.75rem\\]", null, 4, [["min-width", "1.75rem"]]], [".min-w-\\[3\\.5rem\\]", null, 4, [["min-width", "3.5rem"]]], [".min-w-\\[3rem\\]", null, 4, [["min-width", "3rem"]]], [".min-w-\\[4\\.75rem\\]", null, 4, [["min-width", "4.75rem"]]], [".min-w-\\[5\\.5rem\\]", null, 4, [["min-width", "5.5rem"]]], [".min-w-\\[5\\.375rem\\]", null, 4, [["min-width", "5.375rem"]]], [".min-w-\\[7rem\\]", null, 4, [["min-width", "7rem"]]], [".min-w-\\[8rem\\]", null, 4, [["min-width", "8rem"]]], [".min-w-\\[9rem\\]", null, 4, [["min-width", "9rem"]]], [".min-w-\\[14px\\]", null, 4, [["min-width", "14px"]]], [".min-w-\\[200px\\]", null, 4, [["min-width", "200px"]]], [".min-w-max", null, 4, [["min-width", "max-content"]]], [".flex-1", null, 4, [["flex", "1"]]], [".flex-\\[0_0_5rem\\]", null, 4, [["flex", "0 0 5rem"]]], [".flex-\\[0_0_8px\\]", null, 4, [["flex", "0 0 8px"]]], [".flex-\\[0_1_40\\%\\]", null, 4, [["flex", "0 40%"]]], [".flex-\\[1_1_8rem\\]", null, 4, [["flex", "8rem"]]], [".flex-\\[1_1_9rem\\]", null, 4, [["flex", "9rem"]]], [".flex-\\[1_1_100\\%\\]", null, 4, [["flex", "100%"]]], [".flex-\\[2\\]", null, 4, [["flex", "2"]]], [".flex-initial", null, 4, [["flex", "0 auto"]]], [".flex-none", null, 4, [["flex", "none"]]], [".shrink", null, 4, [["flex-shrink", "1"]]], [".shrink-0", null, 4, [["flex-shrink", "0"]]], [".shrink-\\[0\\.001\\]", null, 4, [["flex-shrink", ".001"]]], [".shrink-\\[2\\]", null, 4, [["flex-shrink", "2"]]], [".shrink-\\[9999\\]", null, 4, [["flex-shrink", "9999"]]], [".grow", null, 4, [["flex-grow", "1"]]], [".basis-0", null, 4, [["flex-basis", "0"]]], [".basis-\\[1\\.75rem\\]", null, 4, [["flex-basis", "1.75rem"]]], [".basis-\\[14rem\\]", null, 4, [["flex-basis", "14rem"]]], [".basis-full", null, 4, [["flex-basis", "100%"]]], [".-translate-y-1\\/2", null, 4, [["--tw-translate-y", "calc(calc(1 / 2 * 100%) * -1)"], ["translate", "var(--tw-translate-x) var(--tw-translate-y)"]]], [".\\[transform\\:translateY\\(-50\\%\\)\\]", null, 4, [["transform", "translateY(-50%)"]]], [".transform", null, 4, [["transform", "var(--tw-rotate-x, ) var(--tw-rotate-y, ) var(--tw-rotate-z, ) var(--tw-skew-x, ) var(--tw-skew-y, )"]]], [".animate-drop-zone", null, 4, [["animation", "var(--animate-drop-zone)"]]], [".animate-host-pulse", null, 4, [["animation", "var(--animate-host-pulse)"]]], [".animate-pulse", null, 4, [["animation", "var(--animate-pulse)"]]], [".animate-toast-in", null, 4, [["animation", "var(--animate-toast-in)"]]], [".cursor-col-resize", null, 4, [["cursor", "col-resize"]]], [".cursor-crosshair", null, 4, [["cursor", "crosshair"]]], [".cursor-default", null, 4, [["cursor", "default"]]], [".cursor-grab", null, 4, [["cursor", "grab"]]], [".cursor-grabbing", null, 4, [["cursor", "grabbing"]]], [".cursor-pointer", null, 4, [["cursor", "pointer"]]], [".cursor-row-resize", null, 4, [["cursor", "row-resize"]]], [".touch-none", null, 4, [["touch-action", "none"]]], [".resize", null, 4, [["resize", "both"]]], [".resize-none", null, 4, [["resize", "none"]]], [".resize-y", null, 4, [["resize", "vertical"]]], [".\\[scrollbar-width\\:none\\]", null, 4, [["scrollbar-width", "none"]]], [".list-decimal", null, 4, [["list-style-type", "decimal"]]], [".list-disc", null, 4, [["list-style-type", "disc"]]], [".list-none", null, 4, [["list-style-type", "none"]]], [".appearance-none", null, 4, [["appearance", "none"]]], [".grid-cols-8", null, 4, [["grid-template-columns", "repeat(8, minmax(0, 1fr))"]]], [".grid-cols-\\[1fr_auto_1fr\\]", null, 4, [["grid-template-columns", "1fr auto 1fr"]]], [".grid-cols-\\[2\\.5rem_2\\.5rem_0\\.9rem_minmax\\(0\\,1fr\\)\\]", null, 4, [["grid-template-columns", "2.5rem 2.5rem .9rem minmax(0, 1fr)"]]], [".grid-cols-\\[auto_minmax\\(0\\,1fr\\)\\]", null, 4, [["grid-template-columns", "auto minmax(0, 1fr)"]]], [".grid-cols-\\[repeat\\(2\\,minmax\\(0\\,1fr\\)\\)\\]", null, 4, [["grid-template-columns", "repeat(2, minmax(0, 1fr))"]]], [".flex-col", null, 4, [["flex-direction", "column"]]], [".flex-row", null, 4, [["flex-direction", "row"]]], [".flex-wrap", null, 4, [["flex-wrap", "wrap"]]], [".place-items-center", null, 4, [["place-items", "center"]]], [".content-center", null, 4, [["align-content", "center"]]], [".items-baseline", null, 4, [["align-items", "baseline"]]], [".items-center", null, 4, [["align-items", "center"]]], [".items-end", null, 4, [["align-items", "flex-end"]]], [".items-start", null, 4, [["align-items", "flex-start"]]], [".items-stretch", null, 4, [["align-items", "stretch"]]], [".justify-between", null, 4, [["justify-content", "space-between"]]], [".justify-center", null, 4, [["justify-content", "center"]]], [".justify-end", null, 4, [["justify-content", "flex-end"]]], [".justify-start", null, 4, [["justify-content", "flex-start"]]], [".justify-items-center", null, 4, [["justify-items", "center"]]], [".justify-items-start", null, 4, [["justify-items", "start"]]], [".gap-0", null, 4, [["gap", "0"]]], [".gap-0\\.5", null, 4, [["gap", "calc(var(--spacing) * .5)"]]], [".gap-1", null, 4, [["gap", "var(--spacing)"]]], [".gap-1\\.5", null, 4, [["gap", "calc(var(--spacing) * 1.5)"]]], [".gap-2", null, 4, [["gap", "calc(var(--spacing) * 2)"]]], [".gap-3", null, 4, [["gap", "calc(var(--spacing) * 3)"]]], [".gap-4", null, 4, [["gap", "calc(var(--spacing) * 4)"]]], [".gap-6", null, 4, [["gap", "calc(var(--spacing) * 6)"]]], [".gap-\\[0\\.1rem\\]", null, 4, [["gap", ".1rem"]]], [".gap-\\[0\\.2rem\\]", null, 4, [["gap", ".2rem"]]], [".gap-\\[0\\.3rem\\]", null, 4, [["gap", ".3rem"]]], [".gap-\\[0\\.4rem\\]", null, 4, [["gap", ".4rem"]]], [".gap-\\[0\\.05rem\\]", null, 4, [["gap", ".05rem"]]], [".gap-\\[0\\.6rem\\]", null, 4, [["gap", ".6rem"]]], [".gap-\\[0\\.8rem\\]", null, 4, [["gap", ".8rem"]]], [".gap-\\[0\\.15rem\\]", null, 4, [["gap", ".15rem"]]], [".gap-\\[0\\.16rem\\]", null, 4, [["gap", ".16rem"]]], [".gap-\\[0\\.25rem\\]", null, 4, [["gap", ".25rem"]]], [".gap-\\[0\\.32rem\\]", null, 4, [["gap", ".32rem"]]], [".gap-\\[0\\.35rem\\]", null, 4, [["gap", ".35rem"]]], [".gap-\\[0\\.45rem\\]", null, 4, [["gap", ".45rem"]]], [".gap-\\[0\\.55rem\\]", null, 4, [["gap", ".55rem"]]], [".gap-\\[0\\.65rem\\]", null, 4, [["gap", ".65rem"]]], [".gap-\\[0\\.85rem\\]", null, 4, [["gap", ".85rem"]]], [".gap-\\[2px\\]", null, 4, [["gap", "2px"]]], [".gap-\\[3px\\]", null, 4, [["gap", "3px"]]], [".gap-\\[7px\\]", null, 4, [["gap", "7px"]]], [".gap-\\[13px\\]", null, 4, [["gap", "13px"]]], [":where(.space-y-0\\.5 > :not(:last-child))", null, 4, [["--tw-space-y-reverse", "0"], ["margin-block-start", "calc(calc(var(--spacing) * .5) * var(--tw-space-y-reverse))"], ["margin-block-end", "calc(calc(var(--spacing) * .5) * calc(1 - var(--tw-space-y-reverse)))"]]], [".gap-x-2", null, 4, [["column-gap", "calc(var(--spacing) * 2)"]]], [".gap-x-3", null, 4, [["column-gap", "calc(var(--spacing) * 3)"]]], [".gap-x-4", null, 4, [["column-gap", "calc(var(--spacing) * 4)"]]], [".gap-x-\\[0\\.4rem\\]", null, 4, [["column-gap", ".4rem"]]], [".gap-x-\\[0\\.6rem\\]", null, 4, [["column-gap", ".6rem"]]], [".gap-y-1", null, 4, [["row-gap", "var(--spacing)"]]], [".gap-y-2", null, 4, [["row-gap", "calc(var(--spacing) * 2)"]]], [".gap-y-\\[0\\.3rem\\]", null, 4, [["row-gap", ".3rem"]]], [".self-center", null, 4, [["align-self", "center"]]], [".self-end", null, 4, [["align-self", "flex-end"]]], [".self-start", null, 4, [["align-self", "flex-start"]]], [".self-stretch", null, 4, [["align-self", "stretch"]]], [".justify-self-start", null, 4, [["justify-self", "flex-start"]]], [".truncate", null, 4, [["text-overflow", "ellipsis"], ["white-space", "nowrap"], ["overflow", "hidden"]]], [".overflow-auto", null, 4, [["overflow", "auto"]]], [".overflow-hidden", null, 4, [["overflow", "hidden"]]], [".overflow-visible", null, 4, [["overflow", "visible"]]], [".overflow-x-auto", null, 4, [["overflow-x", "auto"]]], [".overflow-x-hidden", null, 4, [["overflow-x", "hidden"]]], [".overflow-y-auto", null, 4, [["overflow-y", "auto"]]], [".overflow-y-hidden", null, 4, [["overflow-y", "hidden"]]], [".overscroll-contain", null, 4, [["overscroll-behavior", "contain"]]], [".overscroll-x-contain", null, 4, [["overscroll-behavior-x", "contain"]]], [".rounded, .rounded-\\[0\\.25rem\\]", null, 4, [["border-radius", ".25rem"]]], [".rounded-\\[1\\.5rem\\]", null, 4, [["border-radius", "1.5rem"]]], [".rounded-\\[2px\\]", null, 4, [["border-radius", "2px"]]], [".rounded-\\[3px\\]", null, 4, [["border-radius", "3px"]]], [".rounded-\\[6px\\]", null, 4, [["border-radius", "6px"]]], [".rounded-\\[12px\\]", null, 4, [["border-radius", "12px"]]], [".rounded-\\[50\\%\\]", null, 4, [["border-radius", "50%"]]], [".rounded-\\[999px\\]", null, 4, [["border-radius", "999px"]]], [".rounded-\\[calc\\(var\\(--radius\\)\\*2\\)\\]", null, 4, [["border-radius", "calc(var(--radius) * 2)"]]], [".rounded-\\[var\\(--card-radius\\,8px\\)\\]", null, 4, [["border-radius", "var(--card-radius, 8px)"]]], [".rounded-\\[var\\(--card-radius\\,12px\\)\\]", null, 4, [["border-radius", "var(--card-radius, 12px)"]]], [".rounded-full", null, 4, [["border-radius", "3.40282e38px"]]], [".rounded-none", null, 4, [["border-radius", "0"]]], [".rounded-soft", null, 4, [["border-radius", "var(--radius-pane)"]]], [".rounded-ui", null, 4, [["border-radius", "var(--radius)"]]], [".rounded-t-\\[12px\\]", null, 4, [["border-top-left-radius", "12px"], ["border-top-right-radius", "12px"]]], [".rounded-t-none", null, 4, [["border-top-left-radius", "0"], ["border-top-right-radius", "0"]]], [".rounded-br-\\[3px\\]", null, 4, [["border-bottom-right-radius", "3px"]]], [".rounded-bl-\\[3px\\]", null, 4, [["border-bottom-left-radius", "3px"]]], [".rounded-bl-\\[6px\\]", null, 4, [["border-bottom-left-radius", "6px"]]], [".border", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "1px"]]], [".border-0", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "0"]]], [".border-\\[1\\.5px\\]", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "1.5px"]]], [".border-t", null, 4, [["border-top-style", "var(--tw-border-style)"], ["border-top-width", "1px"]]], [".border-r", null, 4, [["border-right-style", "var(--tw-border-style)"], ["border-right-width", "1px"]]], [".border-b", null, 4, [["border-bottom-style", "var(--tw-border-style)"], ["border-bottom-width", "1px"]]], [".border-l", null, 4, [["border-left-style", "var(--tw-border-style)"], ["border-left-width", "1px"]]], [".border-l-\\[3px\\]", null, 4, [["border-left-style", "var(--tw-border-style)"], ["border-left-width", "3px"]]], [".border-solid", null, 4, [["--tw-border-style", "solid"], ["border-style", "solid"]]], [".border-accent", null, 4, [["border-color", "var(--accent)"]]], [".border-overlay-0", null, 4, [["border-color", "var(--overlay-0)"]]], [".border-overlay-1", null, 4, [["border-color", "var(--overlay-1)"]]], [".border-red", null, 4, [["border-color", "var(--red)"]]], [".border-subtext-0", null, 4, [["border-color", "var(--subtext-0)"]]], [".border-surface-0", null, 4, [["border-color", "var(--surface-0)"]]], [".border-surface-1", null, 4, [["border-color", "var(--surface-1)"]]], [".border-teal", null, 4, [["border-color", "var(--teal)"]]], [".border-yellow", null, 4, [["border-color", "var(--yellow)"]]], [".border-l-accent", null, 4, [["border-left-color", "var(--accent)"]]], [".border-l-green", null, 4, [["border-left-color", "var(--green)"]]], [".border-l-red", null, 4, [["border-left-color", "var(--red)"]]], [".border-l-yellow", null, 4, [["border-left-color", "var(--yellow)"]]], [".bg-\\[\\#161616\\]", null, 4, [["background-color", "#161616"]]], [".bg-\\[\\#fff\\]", null, 4, [["background-color", "#fff"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_8\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_8\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 8%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 12%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 15%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_22\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_22\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 22%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--blue\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--blue)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--blue\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--blue) 15%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--green\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--green)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--green\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--green) 9%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_7\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--red)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_7\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--red) 7%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--red)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--red) 9%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_42\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_42\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--surface-1) 42%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_70\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_70\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--surface-1) 70%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--text)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--text) 10%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_8\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--yellow)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_8\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--yellow) 8%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--yellow)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--yellow) 15%,transparent)"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["background-color", "#00000080"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.7\\)\\]", null, 4, [["background-color", "#000000b3"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.55\\)\\]", null, 4, [["background-color", "#0000008c"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.62\\)\\]", null, 4, [["background-color", "#0000009e"]]], [".bg-\\[var\\(--accent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[var\\(--backdrop\\)\\]", null, 4, [["background-color", "var(--backdrop)"]]], [".bg-\\[var\\(--bg\\)\\]", null, 4, [["background-color", "var(--bg)"]]], [".bg-\\[var\\(--card-bg\\)\\]", null, 4, [["background-color", "var(--card-bg)"]]], [".bg-\\[var\\(--picker-bg\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--picker-bg, var(--panel-bg))"]]], [".bg-\\[var\\(--surface-1\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[var\\(--workspace-tools-bg\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--workspace-tools-bg, var(--panel-bg))"]]], [".bg-accent, .bg-accent\\/10", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/10", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 10%, transparent)"]]], [".bg-accent\\/15", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 15%, transparent)"]]], [".bg-accent\\/35", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/35", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 35%, transparent)"]]], [".bg-fg", null, 4, [["background-color", "var(--text)"]]], [".bg-green, .bg-green\\/15", null, 4, [["background-color", "var(--green)"]]], [".bg-green\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--green) 15%, transparent)"]]], [".bg-overlay-0", null, 4, [["background-color", "var(--overlay-0)"]]], [".bg-overlay-1", null, 4, [["background-color", "var(--overlay-1)"]]], [".bg-panel-bg", null, 4, [["background-color", "var(--panel-bg)"]]], [".bg-red, .bg-red\\/15", null, 4, [["background-color", "var(--red)"]]], [".bg-red\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--red) 15%, transparent)"]]], [".bg-subtext-0", null, 4, [["background-color", "var(--subtext-0)"]]], [".bg-surface-0", null, 4, [["background-color", "var(--surface-0)"]]], [".bg-surface-1, .bg-surface-1\\/30", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/30", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 30%, transparent)"]]], [".bg-surface-1\\/60", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/60", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 60%, transparent)"]]], [".bg-surface-1\\/70", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/70", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 70%, transparent)"]]], [".bg-transparent", null, 4, [["background-color", "#0000"]]], [".bg-yellow", null, 4, [["background-color", "var(--yellow)"]]], [".object-contain", null, 4, [["object-fit", "contain"]]], [".object-cover", null, 4, [["object-fit", "cover"]]], [".p-0", null, 4, [["padding", "0"]]], [".p-0\\.5", null, 4, [["padding", "calc(var(--spacing) * .5)"]]], [".p-1", null, 4, [["padding", "var(--spacing)"]]], [".p-2", null, 4, [["padding", "calc(var(--spacing) * 2)"]]], [".p-3", null, 4, [["padding", "calc(var(--spacing) * 3)"]]], [".p-4", null, 4, [["padding", "calc(var(--spacing) * 4)"]]], [".p-5", null, 4, [["padding", "calc(var(--spacing) * 5)"]]], [".p-6", null, 4, [["padding", "calc(var(--spacing) * 6)"]]], [".p-\\[0\\.2rem\\]", null, 4, [["padding", ".2rem"]]], [".p-\\[0\\.4rem\\]", null, 4, [["padding", ".4rem"]]], [".p-\\[0\\.5rem\\]", null, 4, [["padding", ".5rem"]]], [".p-\\[0\\.9rem\\]", null, 4, [["padding", ".9rem"]]], [".p-\\[0\\.35rem\\]", null, 4, [["padding", ".35rem"]]], [".p-\\[0\\.45rem\\]", null, 4, [["padding", ".45rem"]]], [".p-\\[0\\.55rem\\]", null, 4, [["padding", ".55rem"]]], [".p-\\[0\\.65rem\\]", null, 4, [["padding", ".65rem"]]], [".px-0", null, 4, [["padding-inline", "0"]]], [".px-1", null, 4, [["padding-inline", "var(--spacing)"]]], [".px-1\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 1.5)"]]], [".px-2", null, 4, [["padding-inline", "calc(var(--spacing) * 2)"]]], [".px-2\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 2.5)"]]], [".px-3", null, 4, [["padding-inline", "calc(var(--spacing) * 3)"]]], [".px-3\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 3.5)"]]], [".px-4", null, 4, [["padding-inline", "calc(var(--spacing) * 4)"]]], [".px-8", null, 4, [["padding-inline", "calc(var(--spacing) * 8)"]]], [".px-\\[0\\.2rem\\]", null, 4, [["padding-inline", ".2rem"]]], [".px-\\[0\\.3rem\\]", null, 4, [["padding-inline", ".3rem"]]], [".px-\\[0\\.4rem\\]", null, 4, [["padding-inline", ".4rem"]]], [".px-\\[0\\.5rem\\]", null, 4, [["padding-inline", ".5rem"]]], [".px-\\[0\\.6rem\\]", null, 4, [["padding-inline", ".6rem"]]], [".px-\\[0\\.7rem\\]", null, 4, [["padding-inline", ".7rem"]]], [".px-\\[0\\.8rem\\]", null, 4, [["padding-inline", ".8rem"]]], [".px-\\[0\\.9rem\\]", null, 4, [["padding-inline", ".9rem"]]], [".px-\\[0\\.26rem\\]", null, 4, [["padding-inline", ".26rem"]]], [".px-\\[0\\.28rem\\]", null, 4, [["padding-inline", ".28rem"]]], [".px-\\[0\\.35rem\\]", null, 4, [["padding-inline", ".35rem"]]], [".px-\\[0\\.42rem\\]", null, 4, [["padding-inline", ".42rem"]]], [".px-\\[0\\.45rem\\]", null, 4, [["padding-inline", ".45rem"]]], [".px-\\[0\\.48rem\\]", null, 4, [["padding-inline", ".48rem"]]], [".px-\\[0\\.55rem\\]", null, 4, [["padding-inline", ".55rem"]]], [".px-\\[0\\.65rem\\]", null, 4, [["padding-inline", ".65rem"]]], [".px-\\[0\\.75rem\\]", null, 4, [["padding-inline", ".75rem"]]], [".px-\\[0\\.85rem\\]", null, 4, [["padding-inline", ".85rem"]]], [".px-\\[1\\.4rem\\]", null, 4, [["padding-inline", "1.4rem"]]], [".px-\\[3px\\]", null, 4, [["padding-inline", "3px"]]], [".px-\\[10px\\]", null, 4, [["padding-inline", "10px"]]], [".px-\\[11px\\]", null, 4, [["padding-inline", "11px"]]], [".py-0", null, 4, [["padding-block", "0"]]], [".py-0\\.5", null, 4, [["padding-block", "calc(var(--spacing) * .5)"]]], [".py-1", null, 4, [["padding-block", "var(--spacing)"]]], [".py-1\\.5", null, 4, [["padding-block", "calc(var(--spacing) * 1.5)"]]], [".py-2", null, 4, [["padding-block", "calc(var(--spacing) * 2)"]]], [".py-3", null, 4, [["padding-block", "calc(var(--spacing) * 3)"]]], [".py-4", null, 4, [["padding-block", "calc(var(--spacing) * 4)"]]], [".py-8", null, 4, [["padding-block", "calc(var(--spacing) * 8)"]]], [".py-\\[0\\.1rem\\]", null, 4, [["padding-block", ".1rem"]]], [".py-\\[0\\.2rem\\]", null, 4, [["padding-block", ".2rem"]]], [".py-\\[0\\.3rem\\]", null, 4, [["padding-block", ".3rem"]]], [".py-\\[0\\.4em\\]", null, 4, [["padding-block", ".4em"]]], [".py-\\[0\\.4rem\\]", null, 4, [["padding-block", ".4rem"]]], [".py-\\[0\\.05rem\\]", null, 4, [["padding-block", ".05rem"]]], [".py-\\[0\\.6rem\\]", null, 4, [["padding-block", ".6rem"]]], [".py-\\[0\\.8rem\\]", null, 4, [["padding-block", ".8rem"]]], [".py-\\[0\\.12rem\\]", null, 4, [["padding-block", ".12rem"]]], [".py-\\[0\\.14rem\\]", null, 4, [["padding-block", ".14rem"]]], [".py-\\[0\\.15rem\\]", null, 4, [["padding-block", ".15rem"]]], [".py-\\[0\\.18rem\\]", null, 4, [["padding-block", ".18rem"]]], [".py-\\[0\\.25rem\\]", null, 4, [["padding-block", ".25rem"]]], [".py-\\[0\\.28rem\\]", null, 4, [["padding-block", ".28rem"]]], [".py-\\[0\\.32rem\\]", null, 4, [["padding-block", ".32rem"]]], [".py-\\[0\\.35em\\]", null, 4, [["padding-block", ".35em"]]], [".py-\\[0\\.35rem\\]", null, 4, [["padding-block", ".35rem"]]], [".py-\\[0\\.42rem\\]", null, 4, [["padding-block", ".42rem"]]], [".py-\\[0\\.45rem\\]", null, 4, [["padding-block", ".45rem"]]], [".py-\\[0\\.55rem\\]", null, 4, [["padding-block", ".55rem"]]], [".py-\\[0\\.65rem\\]", null, 4, [["padding-block", ".65rem"]]], [".py-\\[2px\\]", null, 4, [["padding-block", "2px"]]], [".py-\\[3px\\]", null, 4, [["padding-block", "3px"]]], [".py-\\[6px\\]", null, 4, [["padding-block", "6px"]]], [".py-px", null, 4, [["padding-block", "1px"]]], [".pt-1", null, 4, [["padding-top", "var(--spacing)"]]], [".pt-2", null, 4, [["padding-top", "calc(var(--spacing) * 2)"]]], [".pt-2\\.5", null, 4, [["padding-top", "calc(var(--spacing) * 2.5)"]]], [".pt-3", null, 4, [["padding-top", "calc(var(--spacing) * 3)"]]], [".pt-4", null, 4, [["padding-top", "calc(var(--spacing) * 4)"]]], [".pt-5", null, 4, [["padding-top", "calc(var(--spacing) * 5)"]]], [".pt-\\[0\\.2rem\\]", null, 4, [["padding-top", ".2rem"]]], [".pt-\\[0\\.4rem\\]", null, 4, [["padding-top", ".4rem"]]], [".pt-\\[0\\.6rem\\]", null, 4, [["padding-top", ".6rem"]]], [".pt-\\[0\\.85rem\\]", null, 4, [["padding-top", ".85rem"]]], [".pt-\\[2px\\]", null, 4, [["padding-top", "2px"]]], [".pt-\\[12vh\\]", null, 4, [["padding-top", "12vh"]]], [".pt-\\[env\\(safe-area-inset-top\\)\\]", null, 4, [["padding-top", "env(safe-area-inset-top)"]]], [".pt-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-top\\)\\)\\]", null, 4, [["padding-top", "max(.5rem, env(safe-area-inset-top))"]]], [".pr-0\\.5", null, 4, [["padding-right", "calc(var(--spacing) * .5)"]]], [".pr-1", null, 4, [["padding-right", "var(--spacing)"]]], [".pr-1\\.5", null, 4, [["padding-right", "calc(var(--spacing) * 1.5)"]]], [".pr-2", null, 4, [["padding-right", "calc(var(--spacing) * 2)"]]], [".pr-3", null, 4, [["padding-right", "calc(var(--spacing) * 3)"]]], [".pr-12", null, 4, [["padding-right", "calc(var(--spacing) * 12)"]]], [".pr-\\[0\\.6rem\\]", null, 4, [["padding-right", ".6rem"]]], [".pr-\\[0\\.7rem\\]", null, 4, [["padding-right", ".7rem"]]], [".pr-\\[0\\.35rem\\]", null, 4, [["padding-right", ".35rem"]]], [".pr-\\[0\\.45rem\\]", null, 4, [["padding-right", ".45rem"]]], [".pr-\\[0\\.55rem\\]", null, 4, [["padding-right", ".55rem"]]], [".pr-\\[3px\\]", null, 4, [["padding-right", "3px"]]], [".pr-\\[env\\(safe-area-inset-right\\)\\]", null, 4, [["padding-right", "env(safe-area-inset-right)"]]], [".pr-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-right\\)\\)\\]", null, 4, [["padding-right", "max(.5rem, env(safe-area-inset-right))"]]], [".pb-1", null, 4, [["padding-bottom", "var(--spacing)"]]], [".pb-1\\.5", null, 4, [["padding-bottom", "calc(var(--spacing) * 1.5)"]]], [".pb-2", null, 4, [["padding-bottom", "calc(var(--spacing) * 2)"]]], [".pb-3", null, 4, [["padding-bottom", "calc(var(--spacing) * 3)"]]], [".pb-4", null, 4, [["padding-bottom", "calc(var(--spacing) * 4)"]]], [".pb-8", null, 4, [["padding-bottom", "calc(var(--spacing) * 8)"]]], [".pb-\\[0\\.3rem\\]", null, 4, [["padding-bottom", ".3rem"]]], [".pb-\\[0\\.4rem\\]", null, 4, [["padding-bottom", ".4rem"]]], [".pb-\\[0\\.25rem\\]", null, 4, [["padding-bottom", ".25rem"]]], [".pb-\\[0\\.55rem\\]", null, 4, [["padding-bottom", ".55rem"]]], [".pb-\\[1\\.4rem\\]", null, 4, [["padding-bottom", "1.4rem"]]], [".pb-\\[calc\\(1\\.5rem\\+env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "calc(1.5rem + env(safe-area-inset-bottom))"]]], [".pb-\\[calc\\(1rem\\+env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "calc(1rem + env(safe-area-inset-bottom))"]]], [".pb-\\[env\\(safe-area-inset-bottom\\)\\]", null, 4, [["padding-bottom", "env(safe-area-inset-bottom)"]]], [".pb-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "max(.5rem, env(safe-area-inset-bottom))"]]], [".pl-1", null, 4, [["padding-left", "var(--spacing)"]]], [".pl-2", null, 4, [["padding-left", "calc(var(--spacing) * 2)"]]], [".pl-3", null, 4, [["padding-left", "calc(var(--spacing) * 3)"]]], [".pl-4", null, 4, [["padding-left", "calc(var(--spacing) * 4)"]]], [".pl-5", null, 4, [["padding-left", "calc(var(--spacing) * 5)"]]], [".pl-6", null, 4, [["padding-left", "calc(var(--spacing) * 6)"]]], [".pl-\\[0\\.45rem\\]", null, 4, [["padding-left", ".45rem"]]], [".pl-\\[0\\.75rem\\]", null, 4, [["padding-left", ".75rem"]]], [".pl-\\[0\\.85rem\\]", null, 4, [["padding-left", ".85rem"]]], [".pl-\\[1\\.2rem\\]", null, 4, [["padding-left", "1.2rem"]]], [".pl-\\[1\\.55rem\\]", null, 4, [["padding-left", "1.55rem"]]], [".pl-\\[1\\.075rem\\]", null, 4, [["padding-left", "1.075rem"]]], [".pl-\\[1\\.525rem\\]", null, 4, [["padding-left", "1.525rem"]]], [".pl-\\[1\\.875rem\\]", null, 4, [["padding-left", "1.875rem"]]], [".pl-\\[85px\\]", null, 4, [["padding-left", "85px"]]], [".pl-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["padding-left", "max(.5rem, env(safe-area-inset-left))"]]], [".pl-\\[max\\(0\\.25rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["padding-left", "max(.25rem, env(safe-area-inset-left))"]]], [".text-center", null, 4, [["text-align", "center"]]], [".text-left", null, 4, [["text-align", "left"]]], [".text-right", null, 4, [["text-align", "right"]]], [".\\[font-family\\:inherit\\]", null, 4, [["font-family", "inherit"]]], [".\\[font-family\\:ui-monospace\\,SFMono-Regular\\,Menlo\\,monospace\\]", null, 4, [["font-family", "ui-monospace, SFMono-Regular, Menlo, monospace"]]], [".\\[font-family\\:var\\(--font-mono\\)\\], .font-mono", null, 4, [["font-family", "var(--font-mono)"]]], [".text-sm", null, 4, [["font-size", "var(--text-sm)"], ["line-height", "var(--tw-leading, var(--text-sm--line-height))"]]], [".text-xs", null, 4, [["font-size", "var(--text-xs)"], ["line-height", "var(--tw-leading, var(--text-xs--line-height))"]]], [".\\[font-size\\:inherit\\]", null, 4, [["font-size", "inherit"]]], [".text-\\[0\\.6rem\\]", null, 4, [["font-size", ".6rem"]]], [".text-\\[0\\.7rem\\]", null, 4, [["font-size", ".7rem"]]], [".text-\\[0\\.8em\\]", null, 4, [["font-size", ".8em"]]], [".text-\\[0\\.8rem\\]", null, 4, [["font-size", ".8rem"]]], [".text-\\[0\\.9em\\]", null, 4, [["font-size", ".9em"]]], [".text-\\[0\\.9rem\\]", null, 4, [["font-size", ".9rem"]]], [".text-\\[0\\.54rem\\]", null, 4, [["font-size", ".54rem"]]], [".text-\\[0\\.58rem\\]", null, 4, [["font-size", ".58rem"]]], [".text-\\[0\\.62rem\\]", null, 4, [["font-size", ".62rem"]]], [".text-\\[0\\.63rem\\]", null, 4, [["font-size", ".63rem"]]], [".text-\\[0\\.64rem\\]", null, 4, [["font-size", ".64rem"]]], [".text-\\[0\\.65rem\\]", null, 4, [["font-size", ".65rem"]]], [".text-\\[0\\.66rem\\]", null, 4, [["font-size", ".66rem"]]], [".text-\\[0\\.66rem\\]\\!", null, 4, [["font-size", ".66rem", 1]]], [".text-\\[0\\.68rem\\]", null, 4, [["font-size", ".68rem"]]], [".text-\\[0\\.72rem\\]", null, 4, [["font-size", ".72rem"]]], [".text-\\[0\\.74rem\\]", null, 4, [["font-size", ".74rem"]]], [".text-\\[0\\.75rem\\]", null, 4, [["font-size", ".75rem"]]], [".text-\\[0\\.76rem\\]", null, 4, [["font-size", ".76rem"]]], [".text-\\[0\\.77rem\\]", null, 4, [["font-size", ".77rem"]]], [".text-\\[0\\.78rem\\]", null, 4, [["font-size", ".78rem"]]], [".text-\\[0\\.82rem\\]", null, 4, [["font-size", ".82rem"]]], [".text-\\[0\\.83rem\\]", null, 4, [["font-size", ".83rem"]]], [".text-\\[0\\.85rem\\]", null, 4, [["font-size", ".85rem"]]], [".text-\\[0\\.88rem\\]", null, 4, [["font-size", ".88rem"]]], [".text-\\[0\\.92em\\]", null, 4, [["font-size", ".92em"]]], [".text-\\[0\\.95rem\\]", null, 4, [["font-size", ".95rem"]]], [".text-\\[0\\.875rem\\]", null, 4, [["font-size", ".875rem"]]], [".text-\\[1\\.1rem\\]", null, 4, [["font-size", "1.1rem"]]], [".text-\\[1\\.4em\\]", null, 4, [["font-size", "1.4em"]]], [".text-\\[1\\.6rem\\]", null, 4, [["font-size", "1.6rem"]]], [".text-\\[1\\.15rem\\]", null, 4, [["font-size", "1.15rem"]]], [".text-\\[1rem\\]", null, 4, [["font-size", "1rem"]]], [".text-\\[2\\.4rem\\]", null, 4, [["font-size", "2.4rem"]]], [".text-\\[9px\\]", null, 4, [["font-size", "9px"]]], [".text-\\[10px\\]", null, 4, [["font-size", "10px"]]], [".text-\\[11px\\]", null, 4, [["font-size", "11px"]]], [".text-\\[12\\.5px\\]", null, 4, [["font-size", "12.5px"]]], [".text-\\[12px\\]", null, 4, [["font-size", "12px"]]], [".text-\\[13px\\]", null, 4, [["font-size", "13px"]]], [".text-\\[14px\\]", null, 4, [["font-size", "14px"]]], [".text-\\[calc\\(0\\.95rem\\*var\\(--chat-font-scale\\,1\\)\\)\\]", null, 4, [["font-size", "calc(.95rem * var(--chat-font-scale, 1))"]]], [".text-\\[length\\:calc\\(13px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["font-size", "calc(13px * var(--zoom, 1))"]]], [".leading-4", null, 4, [["--tw-leading", "calc(var(--spacing) * 4)"], ["line-height", "calc(var(--spacing) * 4)"]]], [".leading-\\[1\\.1\\]", null, 4, [["--tw-leading", "1.1"], ["line-height", "1.1"]]], [".leading-\\[1\\.2\\]", null, 4, [["--tw-leading", "1.2"], ["line-height", "1.2"]]], [".leading-\\[1\\.3\\]", null, 4, [["--tw-leading", "1.3"], ["line-height", "1.3"]]], [".leading-\\[1\\.4\\]", null, 4, [["--tw-leading", "1.4"], ["line-height", "1.4"]]], [".leading-\\[1\\.5\\]", null, 4, [["--tw-leading", "1.5"], ["line-height", "1.5"]]], [".leading-\\[1\\.6\\]", null, 4, [["--tw-leading", "1.6"], ["line-height", "1.6"]]], [".leading-\\[1\\.45\\]", null, 4, [["--tw-leading", "1.45"], ["line-height", "1.45"]]], [".leading-\\[18px\\]", null, 4, [["--tw-leading", "18px"], ["line-height", "18px"]]], [".leading-none", null, 4, [["--tw-leading", "1"], ["line-height", "1"]]], [".leading-relaxed", null, 4, [["--tw-leading", "var(--leading-relaxed)"], ["line-height", "var(--leading-relaxed)"]]], [".leading-tight", null, 4, [["--tw-leading", "var(--leading-tight)"], ["line-height", "var(--leading-tight)"]]], [".\\[line-height\\:inherit\\]", null, 4, [["line-height", "inherit"]]], [".font-bold", null, 4, [["--tw-font-weight", "var(--font-weight-bold)"], ["font-weight", "var(--font-weight-bold)"]]], [".font-medium", null, 4, [["--tw-font-weight", "var(--font-weight-medium)"], ["font-weight", "var(--font-weight-medium)"]]], [".font-normal", null, 4, [["--tw-font-weight", "var(--font-weight-normal)"], ["font-weight", "var(--font-weight-normal)"]]], [".font-semibold", null, 4, [["--tw-font-weight", "var(--font-weight-semibold)"], ["font-weight", "var(--font-weight-semibold)"]]], [".\\[font-weight\\:inherit\\]", null, 4, [["font-weight", "inherit"]]], [".tracking-\\[-0\\.02em\\]", null, 4, [["--tw-tracking", "-.02em"], ["letter-spacing", "-.02em"]]], [".tracking-\\[0\\.03em\\]", null, 4, [["--tw-tracking", ".03em"], ["letter-spacing", ".03em"]]], [".tracking-\\[0\\.04em\\]", null, 4, [["--tw-tracking", ".04em"], ["letter-spacing", ".04em"]]], [".tracking-\\[0\\.06em\\]", null, 4, [["--tw-tracking", ".06em"], ["letter-spacing", ".06em"]]], [".tracking-\\[0\\.08em\\]", null, 4, [["--tw-tracking", ".08em"], ["letter-spacing", ".08em"]]], [".tracking-\\[0\\.09em\\]", null, 4, [["--tw-tracking", ".09em"], ["letter-spacing", ".09em"]]], [".tracking-\\[0\\.22em\\]", null, 4, [["--tw-tracking", ".22em"], ["letter-spacing", ".22em"]]], [".tracking-wide", null, 4, [["--tw-tracking", "var(--tracking-wide)"], ["letter-spacing", "var(--tracking-wide)"]]], [".\\[overflow-wrap\\:anywhere\\]", null, 4, [["overflow-wrap", "anywhere"]]], [".break-words", null, 4, [["overflow-wrap", "break-word"]]], [".\\[word-break\\:break-word\\]", null, 4, [["word-break", "break-word"]]], [".text-ellipsis", null, 4, [["text-overflow", "ellipsis"]]], [".whitespace-normal", null, 4, [["white-space", "normal"]]], [".whitespace-nowrap", null, 4, [["white-space", "nowrap"]]], [".whitespace-pre", null, 4, [["white-space", "pre"]]], [".whitespace-pre-wrap", null, 4, [["white-space", "pre-wrap"]]], [".\\[tab-size\\:2\\]", null, 4, [["tab-size", "2"]]], [".text-\\[color\\:var\\(--git-muted\\)\\]", null, 4, [["color", "var(--git-muted)"]]], [".text-\\[var\\(--subtext-0\\)\\]", null, 4, [["color", "var(--subtext-0)"]]], [".text-\\[var\\(--text\\)\\]", null, 4, [["color", "var(--text)"]]], [".text-accent", null, 4, [["color", "var(--accent)"]]], [".text-blue", null, 4, [["color", "var(--blue)"]]], [".text-current", null, 4, [["color", "currentColor"]]], [".text-fg", null, 4, [["color", "var(--text)"]]], [".text-green", null, 4, [["color", "var(--green)"]]], [".text-inherit", null, 4, [["color", "inherit"]]], [".text-mauve", null, 4, [["color", "var(--mauve)"]]], [".text-overlay-0", null, 4, [["color", "var(--overlay-0)"]]], [".text-overlay-1", null, 4, [["color", "var(--overlay-1)"]]], [".text-panel-bg", null, 4, [["color", "var(--panel-bg)"]]], [".text-peach", null, 4, [["color", "var(--peach)"]]], [".text-red", null, 4, [["color", "var(--red)"]]], [".text-red\\!", null, 4, [["color", "var(--red)", 1]]], [".text-subtext-0", null, 4, [["color", "var(--subtext-0)"]]], [".text-yellow", null, 4, [["color", "var(--yellow)"]]], [".capitalize", null, 4, [["text-transform", "capitalize"]]], [".uppercase", null, 4, [["text-transform", "uppercase"]]], [".italic", null, 4, [["font-style", "italic"]]], [".not-italic", null, 4, [["font-style", "normal"]]], [".tabular-nums", null, 4, [["--tw-numeric-spacing", "tabular-nums"], ["font-variant-numeric", "var(--tw-ordinal, ) var(--tw-slashed-zero, ) var(--tw-numeric-figure, ) var(--tw-numeric-spacing, ) var(--tw-numeric-fraction, )"]]], [".\\[font-variant-numeric\\:tabular-nums\\]", null, 4, [["font-variant-numeric", "tabular-nums"]]], [".line-through", null, 4, [["text-decoration-line", "line-through"]]], [".no-underline", null, 4, [["text-decoration-line", "none"]]], [".underline", null, 4, [["text-decoration-line", "underline"]]], [".underline-offset-2", null, 4, [["text-underline-offset", "2px"]]], [".opacity-0", null, 4, [["opacity", "0"]]], [".opacity-40", null, 4, [["opacity", ".4"]]], [".opacity-60", null, 4, [["opacity", ".6"]]], [".opacity-70", null, 4, [["opacity", ".7"]]], [".opacity-75", null, 4, [["opacity", ".75"]]], [".opacity-80", null, 4, [["opacity", ".8"]]], [".opacity-100", null, 4, [["opacity", "1"]]], [".opacity-\\[0\\.72\\]", null, 4, [["opacity", ".72"]]], [".shadow", null, 4, [["--tw-shadow", "0 1px 3px 0 var(--tw-shadow-color, #0000001a), 0 1px 2px -1px var(--tw-shadow-color, #0000001a)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_1px_4px_rgba\\(0\\,0\\,0\\,0\\.4\\)\\]", null, 4, [["--tw-shadow", "0 1px 4px var(--tw-shadow-color, #0006)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_2px_8px_rgba\\(0\\,0\\,0\\,0\\.4\\)\\]", null, 4, [["--tw-shadow", "0 2px 8px var(--tw-shadow-color, #0006)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_2px_8px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 2px 8px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_6px_20px_rgba\\(0\\,0\\,0\\,0\\.3\\)\\]", null, 4, [["--tw-shadow", "0 6px 20px var(--tw-shadow-color, #0000004d)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_24px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 8px 24px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_24px_rgba\\(0\\,0\\,0\\,0\\.45\\)\\]", null, 4, [["--tw-shadow", "0 8px 24px var(--tw-shadow-color, #00000073)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_32px_rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["--tw-shadow", "0 8px 32px var(--tw-shadow-color, #00000080)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_32px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 8px 32px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_12px_32px_rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["--tw-shadow", "0 12px 32px var(--tw-shadow-color, #00000080)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_16px_48px_rgba\\(0\\,0\\,0\\,0\\.55\\)\\]", null, 4, [["--tw-shadow", "0 16px 48px var(--tw-shadow-color, #0000008c)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[inset_0_0_24px_var\\(--accent\\)\\]", null, 4, [["--tw-shadow", "inset 0 0 24px var(--tw-shadow-color, var(--accent))"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-lg", null, 4, [["--tw-shadow", "0 10px 15px -3px var(--tw-shadow-color, #0000001a), 0 4px 6px -4px var(--tw-shadow-color, #0000001a)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".ring", null, 4, [["--tw-ring-shadow", "var(--tw-ring-inset, ) 0 0 0 calc(1px + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".\\[box-shadow\\:0_1px_2px_rgba\\(0\\,0\\,0\\,0\\.3\\)\\]", null, 4, [["box-shadow", "0 1px 2px #0000004d"]]], [".\\[box-shadow\\:0_4px_14px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["box-shadow", "0 4px 14px #00000059"]]], [".\\[box-shadow\\:none\\]", null, 4, [["box-shadow", "none"]]], [".\\[outline\\:none\\]", null, 4, [["outline", "none"]]], [".outline, .outline-1", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".outline-2", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "2px"]]], [".outline-accent", null, 4, [["outline-color", "var(--accent)"]]], [".blur", null, 4, [["--tw-blur", "blur(8px)"], ["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".\\!filter", null, 4, [["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )", 1]]], [".\\[filter\\:drop-shadow\\(0_6px_10px_rgba\\(0\\,0\\,0\\,0\\.45\\)\\)\\]", null, 4, [["filter", "drop-shadow(0 6px 10px #00000073)"]]], [".filter", null, 4, [["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".backdrop-blur-xl", null, 4, [["--tw-backdrop-blur", "blur(var(--blur-xl))"], ["-webkit-backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"], ["backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"]]], [".backdrop-saturate-150", null, 4, [["--tw-backdrop-saturate", "saturate(150%)"], ["-webkit-backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"], ["backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"]]], [".transition", null, 4, [["transition-property", "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from, --tw-gradient-via, --tw-gradient-to, opacity, box-shadow, transform, translate, scale, rotate, filter, -webkit-backdrop-filter, backdrop-filter, display, content-visibility, overlay, pointer-events"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".transition-\\[left\\,top\\,width\\,height\\]", null, 4, [["transition-property", "left, top, width, height"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".transition-opacity", null, 4, [["transition-property", "opacity"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".duration-150", null, 4, [["--tw-duration", ".15s"], ["transition-duration", ".15s"]]], [".ease-out", null, 4, [["--tw-ease", "var(--ease-out)"], ["transition-timing-function", "var(--ease-out)"]]], [".outline-none", null, 4, [["--tw-outline-style", "none"], ["outline-style", "none"]]], [".outline-solid", null, 4, [["--tw-outline-style", "solid"], ["outline-style", "solid"]]], [".select-none", null, 4, [["-webkit-user-select", "none"], ["user-select", "none"]]], [".select-text", null, 4, [["-webkit-user-select", "text"], ["user-select", "text"]]], [".\\[--panel-bg\\:var\\(--surface-dim\\)\\]", null, 4, [["--panel-bg", "var(--surface-dim)"]]], [".\\[--picker-bg\\:var\\(--surface-0\\)\\]", null, 4, [["--picker-bg", "var(--surface-0)"]]], [".\\[--radius\\:var\\(--radius-pane\\)\\]", null, 4, [["--radius", "var(--radius-pane)"]]], [".\\[--workspace-tools-bg\\:transparent\\]", null, 4, [["--workspace-tools-bg", "transparent"]]], [".\\[-webkit-box-orient\\:vertical\\]", null, 4, [["-webkit-box-orient", "vertical"]]], [".\\[-webkit-line-clamp\\:3\\]", null, 4, [["-webkit-line-clamp", "3"]]], [".\\[-webkit-touch-callout\\:none\\]", null, 4, [["-webkit-touch-callout", "none"]]], [".\\[background\\:none\\]", null, 4, [["background", "none"]]], [".\\[border-bottom\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-bottom", "1px solid var(--git-border)"]]], [".\\[border-right\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-right", "1px solid var(--git-border)"]]], [".\\[border-top\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-top", "1px solid var(--git-border)"]]], [".\\[border\\:0\\]", null, 4, [["border", "0"]]], [".\\[border\\:none\\]", null, 4, [["border", "none"]]], [".\\[font\\:1\\.15rem\\/1_var\\(--font-mono\\)\\]", null, 4, [["font", "1.15rem/1 var(--font-mono)"]]], [".\\[font\\:1rem\\/1\\.2_var\\(--font-mono\\)\\]", null, 4, [["font", "1rem/1.2 var(--font-mono)"]]], [".\\[font\\:inherit\\]", null, 4, [["font", "inherit"]]], [".\\[transition\\:background_0\\.1s_ease\\]", null, 4, [["transition", "background .1s"]]], [".\\[transition\\:background_0\\.12s_ease\\]", null, 4, [["transition", "background .12s"]]], [".\\[transition\\:background_0\\.15s_ease\\]", null, 4, [["transition", "background .15s"]]], [".\\[transition\\:color_0\\.1s_ease\\,background_0\\.1s_ease\\]", null, 4, [["transition", "color .1s, background .1s"]]], [".\\[transition\\:color_0\\.12s_ease\\,background_0\\.12s_ease\\]", null, 4, [["transition", "color .12s, background .12s"]]], [".\\[transition\\:color_0\\.15s_ease\\]", null, 4, [["transition", "color .15s"]]], [".\\[transition\\:opacity_0\\.12s_ease\\]", null, 4, [["transition", "opacity .12s"]]], [".\\[transition\\:transform_0\\.15s_ease\\,background_0\\.15s_ease\\]", null, 4, [["transition", "transform .15s, background .15s"]]], [".not-has-\\[\\[data-setting-row\\]\\]\\:hidden:not(:has([data-setting-row]))", null, 4, [["display", "none"]]], [".group-focus-within\\:flex:is(:where(.group):focus-within *)", null, 4, [["display", "flex"]]], [".group-focus-within\\/act\\:opacity-100:is(:where(.group\\/act):focus-within *), .group-focus-within\\/ph\\:opacity-100:is(:where(.group\\/ph):focus-within *)", null, 4, [["opacity", "1"]]], [".group-focus-within\\/row\\:opacity-0:is(:where(.group\\/row):focus-within *)", null, 4, [["opacity", "0"]]], [".group-focus-within\\/row\\:opacity-100:is(:where(.group\\/row):focus-within *)", null, 4, [["opacity", "1"]]], [".group-hover\\:flex:is(:where(.group):hover *)", null, 4, [["display", "flex"]]], [".group-hover\\:opacity-100:is(:where(.group):hover *), .group-hover\\/act\\:opacity-100:is(:where(.group\\/act):hover *), .group-hover\\/frow\\:opacity-100:is(:where(.group\\/frow):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/line\\:opacity-90:is(:where(.group\\/line):hover *)", null, 4, [["opacity", ".9"]]], [".group-hover\\/oh\\:opacity-100:is(:where(.group\\/oh):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/ph\\:text-fg:is(:where(.group\\/ph):hover *)", null, 4, [["color", "var(--text)"]]], [".group-hover\\/ph\\:opacity-100:is(:where(.group\\/ph):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/row\\:text-fg:is(:where(.group\\/row):hover *)", null, 4, [["color", "var(--text)"]]], [".group-hover\\/row\\:opacity-0:is(:where(.group\\/row):hover *)", null, 4, [["opacity", "0"]]], [".group-hover\\/row\\:opacity-100:is(:where(.group\\/row):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/submenu\\:block:is(:where(.group\\/submenu):hover *)", null, 4, [["display", "block"]]], [".group-hover\\/tab\\:opacity-0:is(:where(.group\\/tab):hover *)", null, 4, [["opacity", "0"]]], [".group-hover\\/tab\\:opacity-100:is(:where(.group\\/tab):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/ws\\:text-fg:is(:where(.group\\/ws):hover *)", null, 4, [["color", "var(--text)"]]], [".group-focus\\/tree\\:ring-1:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-shadow", "var(--tw-ring-inset, ) 0 0 0 calc(1px + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".group-focus\\/tree\\:ring-overlay-1:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-color", "var(--overlay-1)"]]], [".group-focus\\/tree\\:ring-inset:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-inset", "inset"]]], ['.group-aria-checked\\:\\[transform\\:translateX\\(1\\.1rem\\)\\]:is(:where(.group)[aria-checked="true"] *)', null, 4, [["transform", "translateX(1.1rem)"]]], ['.group-aria-checked\\:border-accent:is(:where(.group)[aria-checked="true"] *)', null, 4, [["border-color", "var(--accent)"]]], ['.group-aria-checked\\:bg-accent:is(:where(.group)[aria-checked="true"] *)', null, 4, [["background-color", "var(--accent)"]]], ['.group-aria-checked\\:bg-panel-bg:is(:where(.group)[aria-checked="true"] *)', null, 4, [["background-color", "var(--panel-bg)"]]], ['.group-aria-checked\\:text-accent:is(:where(.group)[aria-checked="true"] *), .group-aria-\\[checked\\=false\\]\\:text-accent:is(:where(.group)[aria-checked="false"] *)', null, 4, [["color", "var(--accent)"]]], [".placeholder\\:text-subtext-0::placeholder", null, 4, [["color", "var(--subtext-0)"]]], [".before\\:absolute:before", null, 4, [["content", "var(--tw-content)"], ["position", "absolute"]]], [".before\\:top-\\[calc\\(0\\.15rem-1px\\)\\]:before", null, 4, [["content", "var(--tw-content)"], ["top", "calc(.15rem - 1px)"]]], [".before\\:left-\\[calc\\(0\\.15rem-1px\\)\\]:before", null, 4, [["content", "var(--tw-content)"], ["left", "calc(.15rem - 1px)"]]], [".before\\:h-\\[0\\.95rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["height", ".95rem"]]], [".before\\:w-\\[0\\.95rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["width", ".95rem"]]], [".before\\:rounded-full:before", null, 4, [["content", "var(--tw-content)"], ["border-radius", "3.40282e38px"]]], [".before\\:bg-fg:before", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--text)"]]], [".before\\:content-\\[\\'\\'\\]:before", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".before\\:\\[transition\\:transform_0\\.12s_ease\\]:before", null, 4, [["content", "var(--tw-content)"], ["transition", "transform .12s"]]], [".after\\:absolute:after", null, 4, [["content", "var(--tw-content)"], ["position", "absolute"]]], [".after\\:inset-0:after", null, 4, [["content", "var(--tw-content)"], ["inset", "0"]]], [".after\\:inset-x-0:after", null, 4, [["content", "var(--tw-content)"], ["inset-inline", "0"]]], [".after\\:-inset-y-2:after", null, 4, [["content", "var(--tw-content)"], ["inset-block", "calc(var(--spacing) * -2)"]]], [".after\\:m-auto:after", null, 4, [["content", "var(--tw-content)"], ["margin", "auto"]]], [".after\\:h-8:after", null, 4, [["content", "var(--tw-content)"], ["height", "calc(var(--spacing) * 8)"]]], [".after\\:h-12:after", null, 4, [["content", "var(--tw-content)"], ["height", "calc(var(--spacing) * 12)"]]], [".after\\:h-\\[3px\\]:after", null, 4, [["content", "var(--tw-content)"], ["height", "3px"]]], [".after\\:w-8:after", null, 4, [["content", "var(--tw-content)"], ["width", "calc(var(--spacing) * 8)"]]], [".after\\:w-\\[3px\\]:after", null, 4, [["content", "var(--tw-content)"], ["width", "3px"]]], [".after\\:rounded-full:after", null, 4, [["content", "var(--tw-content)"], ["border-radius", "3.40282e38px"]]], [".after\\:bg-transparent:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "#0000"]]], [".after\\:content-\\[\\'\\'\\]:after", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".last\\:border-b-0:last-child", null, 4, [["border-bottom-style", "var(--tw-border-style)"], ["border-bottom-width", "0"]]], [".checked\\:border-accent:checked", null, 4, [["border-color", "var(--accent)"]]], [".checked\\:bg-accent:checked", null, 4, [["background-color", "var(--accent)"]]], [".checked\\:before\\:translate-x-\\[1rem\\]:checked:before", null, 4, [["content", "var(--tw-content)"], ["--tw-translate-x", "1rem"], ["translate", "var(--tw-translate-x) var(--tw-translate-y)"]]], [".checked\\:before\\:bg-panel-bg:checked:before", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--panel-bg)"]]], [".focus-within\\:bg-surface-1:focus-within", null, 4, [["background-color", "var(--surface-1)"]]], [".focus-within\\:opacity-100:focus-within", null, 4, [["opacity", "1"]]], [".focus-within\\:outline:focus-within, .focus-within\\:outline-1:focus-within", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus-within\\:outline-fg:focus-within", null, 4, [["outline-color", "var(--text)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 12%,transparent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 15%,transparent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]:hover", null, 4, [["background-color", "var(--text)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--text) 10%,var(--panel-bg))"]]], [".hover\\:bg-\\[var\\(--surface-0\\)\\]:hover", null, 4, [["background-color", "var(--surface-0)"]]], [".hover\\:bg-accent:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-overlay-0:hover", null, 4, [["background-color", "var(--overlay-0)"]]], [".hover\\:bg-panel-bg:hover", null, 4, [["background-color", "var(--panel-bg)"]]], [".hover\\:bg-surface-0:hover", null, 4, [["background-color", "var(--surface-0)"]]], [".hover\\:bg-surface-1:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".hover\\:bg-transparent:hover", null, 4, [["background-color", "#0000"]]], [".hover\\:text-accent:hover", null, 4, [["color", "var(--accent)"]]], [".hover\\:text-fg:hover", null, 4, [["color", "var(--text)"]]], [".hover\\:text-inherit:hover", null, 4, [["color", "inherit"]]], [".hover\\:text-overlay-0:hover", null, 4, [["color", "var(--overlay-0)"]]], [".hover\\:text-panel-bg:hover", null, 4, [["color", "var(--panel-bg)"]]], [".hover\\:text-red:hover", null, 4, [["color", "var(--red)"]]], [".hover\\:text-subtext-0:hover", null, 4, [["color", "var(--subtext-0)"]]], [".hover\\:text-yellow:hover", null, 4, [["color", "var(--yellow)"]]], [".hover\\:underline:hover", null, 4, [["text-decoration-line", "underline"]]], [".hover\\:opacity-60:hover", null, 4, [["opacity", ".6"]]], [".hover\\:opacity-100\\!:hover", null, 4, [["opacity", "1", 1]]], [".hover\\:opacity-\\[0\\.85\\]:hover", null, 4, [["opacity", ".85"]]], [".hover\\:brightness-110:hover", null, 4, [["--tw-brightness", "brightness(110%)"], ["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".hover\\:\\[filter\\:brightness\\(1\\.08\\)\\]:hover", null, 4, [["filter", "brightness(1.08)"]]], [".hover\\:after\\:bg-overlay-1:hover:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--overlay-1)"]]], [".focus\\:\\[outline\\:1px_solid_var\\(--accent\\)\\]:focus", null, 4, [["outline", "1px solid var(--accent)"]]], [".focus\\:outline:focus, .focus\\:outline-1:focus", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus\\:outline-fg:focus", null, 4, [["outline-color", "var(--text)"]]], [".focus\\:outline-none:focus", null, 4, [["--tw-outline-style", "none"], ["outline-style", "none"]]], [".focus-visible\\:bg-accent:focus-visible", null, 4, [["background-color", "var(--accent)"]]], [".focus-visible\\:bg-surface-0:focus-visible", null, 4, [["background-color", "var(--surface-0)"]]], [".focus-visible\\:bg-surface-1:focus-visible", null, 4, [["background-color", "var(--surface-1)"]]], [".focus-visible\\:text-accent:focus-visible", null, 4, [["color", "var(--accent)"]]], [".focus-visible\\:text-fg:focus-visible", null, 4, [["color", "var(--text)"]]], [".focus-visible\\:text-panel-bg:focus-visible", null, 4, [["color", "var(--panel-bg)"]]], [".focus-visible\\:text-red:focus-visible", null, 4, [["color", "var(--red)"]]], [".focus-visible\\:text-yellow:focus-visible", null, 4, [["color", "var(--yellow)"]]], [".focus-visible\\:underline:focus-visible", null, 4, [["text-decoration-line", "underline"]]], [".focus-visible\\:opacity-100:focus-visible", null, 4, [["opacity", "1"]]], [".focus-visible\\:\\[outline\\:1px_solid_var\\(--accent\\)\\]:focus-visible", null, 4, [["outline", "1px solid var(--accent)"]]], [".focus-visible\\:\\[outline\\:1px_solid_var\\(--overlay-1\\)\\]:focus-visible", null, 4, [["outline", "1px solid var(--overlay-1)"]]], [".focus-visible\\:\\[outline\\:2px_solid_var\\(--accent\\)\\]:focus-visible", null, 4, [["outline", "2px solid var(--accent)"]]], [".focus-visible\\:outline:focus-visible, .focus-visible\\:outline-1:focus-visible", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus-visible\\:\\[outline-offset\\:-1px\\]:focus-visible", null, 4, [["outline-offset", "-1px"]]], [".focus-visible\\:\\[outline-offset\\:-2px\\]:focus-visible", null, 4, [["outline-offset", "-2px"]]], [".focus-visible\\:\\[outline-offset\\:2px\\]:focus-visible", null, 4, [["outline-offset", "2px"]]], [".focus-visible\\:outline-offset-1:focus-visible", null, 4, [["outline-offset", "1px"]]], [".focus-visible\\:outline-fg:focus-visible", null, 4, [["outline-color", "var(--text)"]]], [".focus-visible\\:after\\:bg-accent:focus-visible:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--accent)"]]], [".active\\:cursor-grabbing:active", null, 4, [["cursor", "grabbing"]]], [".active\\:bg-surface-1:active", null, 4, [["background-color", "var(--surface-1)"]]], [".active\\:text-fg:active", null, 4, [["color", "var(--text)"]]], [".active\\:after\\:bg-accent:active:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--accent)"]]], [".enabled\\:hover\\:bg-surface-1:enabled:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".enabled\\:hover\\:text-fg:enabled:hover", null, 4, [["color", "var(--text)"]]], [".disabled\\:cursor-default:disabled", null, 4, [["cursor", "default"]]], [".disabled\\:cursor-not-allowed:disabled", null, 4, [["cursor", "not-allowed"]]], [".disabled\\:cursor-not-allowed\\!:disabled", null, 4, [["cursor", "not-allowed", 1]]], [".disabled\\:cursor-wait:disabled", null, 4, [["cursor", "wait"]]], [".disabled\\:bg-transparent:disabled", null, 4, [["background-color", "#0000"]]], [".disabled\\:text-fg:disabled", null, 4, [["color", "var(--text)"]]], [".disabled\\:opacity-40:disabled", null, 4, [["opacity", ".4"]]], [".disabled\\:opacity-50:disabled", null, 4, [["opacity", ".5"]]], [".disabled\\:opacity-60:disabled", null, 4, [["opacity", ".6"]]], [".disabled\\:opacity-\\[0\\.45\\]:disabled", null, 4, [["opacity", ".45"]]], [".disabled\\:opacity-\\[0\\.55\\]:disabled", null, 4, [["opacity", ".55"]]], [":where(.app--mac-desktop) .in-\\[\\.app--mac-desktop\\]\\:pl-\\[84px\\]", null, 4, [["padding-left", "84px"]]], [".has-\\[\\:checked\\]\\:bg-surface-0:has(:checked)", null, 4, [["background-color", "var(--surface-0)"]]], [".has-\\[\\:checked\\]\\:text-fg:has(:checked)", null, 4, [["color", "var(--text)"]]], [".has-\\[\\:focus-visible\\]\\:bg-surface-0:has(:focus-visible)", null, 4, [["background-color", "var(--surface-0)"]]], ['.aria-disabled\\:cursor-not-allowed[aria-disabled="true"]', null, 4, [["cursor", "not-allowed"]]], ['.aria-disabled\\:opacity-40[aria-disabled="true"]', null, 4, [["opacity", ".4"]]], ['.aria-expanded\\:bg-surface-1[aria-expanded="true"]', null, 4, [["background-color", "var(--surface-1)"]]], ['.aria-expanded\\:opacity-100[aria-expanded="true"]', null, 4, [["opacity", "1"]]], [".motion-reduce\\:animate-none", ["(prefers-reduced-motion: reduce)"], 4, [["animation", "none"]]], [".max-\\[900px\\]\\:hidden", ["not all and (min-width: 900px)"], 4, [["display", "none"]]], [".max-\\[700px\\]\\:static", ["not all and (min-width: 700px)"], 4, [["position", "static"]]], [".max-\\[700px\\]\\:hidden", ["not all and (min-width: 700px)"], 4, [["display", "none"]]], [".max-\\[700px\\]\\:size-11", ["not all and (min-width: 700px)"], 4, [["width", "calc(var(--spacing) * 11)"], ["height", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:h-9", ["not all and (min-width: 700px)"], 4, [["height", "calc(var(--spacing) * 9)"]]], [".max-\\[700px\\]\\:h-12", ["not all and (min-width: 700px)"], 4, [["height", "calc(var(--spacing) * 12)"]]], [".max-\\[700px\\]\\:min-h-11", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:w-24", ["not all and (min-width: 700px)"], 4, [["width", "calc(var(--spacing) * 24)"]]], [".max-\\[700px\\]\\:min-w-11", ["not all and (min-width: 700px)"], 4, [["min-width", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:flex-1", ["not all and (min-width: 700px)"], 4, [["flex", "1"]]], [".max-\\[700px\\]\\:flex-\\[1_1_6rem\\]", ["not all and (min-width: 700px)"], 4, [["flex", "6rem"]]], [".max-\\[700px\\]\\:flex-\\[1_1_100\\%\\]", ["not all and (min-width: 700px)"], 4, [["flex", "100%"]]], [".max-\\[700px\\]\\:basis-56", ["not all and (min-width: 700px)"], 4, [["flex-basis", "calc(var(--spacing) * 56)"]]], [".max-\\[700px\\]\\:basis-full", ["not all and (min-width: 700px)"], 4, [["flex-basis", "100%"]]], [".max-\\[700px\\]\\:flex-wrap", ["not all and (min-width: 700px)"], 4, [["flex-wrap", "wrap"]]], [".max-\\[700px\\]\\:gap-y-2", ["not all and (min-width: 700px)"], 4, [["row-gap", "calc(var(--spacing) * 2)"]]], [".max-\\[700px\\]\\:bg-transparent", ["not all and (min-width: 700px)"], 4, [["background-color", "#0000"]]], [".min-\\[701px\\]\\:top-\\[10px\\]", ["(min-width: 701px)"], 4, [["top", "10px"]]], [".min-\\[701px\\]\\:top-\\[14px\\]", ["(min-width: 701px)"], 4, [["top", "14px"]]], [".min-\\[701px\\]\\:left-auto", ["(min-width: 701px)"], 4, [["left", "auto"]]], [".min-\\[701px\\]\\:my-\\[3px\\]", ["(min-width: 701px)"], 4, [["margin-block", "3px"]]], [".min-\\[701px\\]\\:block", ["(min-width: 701px)"], 4, [["display", "block"]]], [".min-\\[701px\\]\\:hidden", ["(min-width: 701px)"], 4, [["display", "none"]]], [".min-\\[701px\\]\\:min-h-6", ["(min-width: 701px)"], 4, [["min-height", "calc(var(--spacing) * 6)"]]], [".min-\\[701px\\]\\:min-h-7", ["(min-width: 701px)"], 4, [["min-height", "calc(var(--spacing) * 7)"]]], [".min-\\[701px\\]\\:w-7", ["(min-width: 701px)"], 4, [["width", "calc(var(--spacing) * 7)"]]], [".min-\\[701px\\]\\:w-80", ["(min-width: 701px)"], 4, [["width", "calc(var(--spacing) * 80)"]]], [".min-\\[701px\\]\\:rounded-ui", ["(min-width: 701px)"], 4, [["border-radius", "var(--radius)"]]], [".min-\\[701px\\]\\:px-4", ["(min-width: 701px)"], 4, [["padding-inline", "calc(var(--spacing) * 4)"]]], [".min-\\[701px\\]\\:py-0", ["(min-width: 701px)"], 4, [["padding-block", "0"]]], [".min-\\[701px\\]\\:pr-\\[3px\\]", ["(min-width: 701px)"], 4, [["padding-right", "3px"]]], [".min-\\[701px\\]\\:pl-\\[3px\\]", ["(min-width: 701px)"], 4, [["padding-left", "3px"]]], [".min-\\[701px\\]\\:pl-\\[11px\\]", ["(min-width: 701px)"], 4, [["padding-left", "11px"]]], [".min-\\[701px\\]\\:text-\\[12\\.5px\\]", ["(min-width: 701px)"], 4, [["font-size", "12.5px"]]], [".min-\\[701px\\]\\:text-\\[12px\\]", ["(min-width: 701px)"], 4, [["font-size", "12px"]]], [".min-\\[701px\\]\\:font-medium", ["(min-width: 701px)"], 4, [["--tw-font-weight", "var(--font-weight-medium)"], ["font-weight", "var(--font-weight-medium)"]]], [".min-\\[701px\\]\\:text-subtext-0", ["(min-width: 701px)"], 4, [["color", "var(--subtext-0)"]]], [".min-\\[900px\\]\\:inline", ["(min-width: 900px)"], 4, [["display", "inline"]]], [".\\@max-\\[600px\\]\\:h-\\[45\\%\\]", ["not (min-width: 600px)"], 4, [["height", "45%"]]], [".\\@max-\\[600px\\]\\:w-full", ["not (min-width: 600px)"], 4, [["width", "100%"]]], [".\\@max-\\[600px\\]\\:flex-col", ["not (min-width: 600px)"], 4, [["flex-direction", "column"]]], [".\\@max-\\[460px\\]\\:mx-1", ["not (min-width: 460px)"], 4, [["margin-inline", "var(--spacing)"]]], [".\\@max-\\[460px\\]\\:hidden", ["not (min-width: 460px)"], 4, [["display", "none"]]], [".\\@min-\\[461px\\]\\:flex", ["(min-width: 461px)"], 4, [["display", "flex"]]], [".pointer-coarse\\:opacity-100", ["(pointer: coarse)"], 4, [["opacity", "1"]]], [".max-\\[700px\\]\\:\\[\\&_button\\]\\:min-h-11 button", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".\\[\\&_pre\\]\\:m-\\[0\\.2rem_0_0\\.3rem_1\\.2rem\\] pre", null, 4, [["margin", ".2rem 0 .3rem 1.2rem"]]], [".\\[\\&_pre\\]\\:max-h-72 pre", null, 4, [["max-height", "calc(var(--spacing) * 72)"]]], [".\\[\\&_pre\\]\\:overflow-auto pre", null, 4, [["overflow", "auto"]]], [".\\[\\&_pre\\]\\:rounded-ui pre", null, 4, [["border-radius", "var(--radius)"]]], [".\\[\\&_pre\\]\\:bg-surface-0 pre", null, 4, [["background-color", "var(--surface-0)"]]], [".\\[\\&_pre\\]\\:p-2 pre", null, 4, [["padding", "calc(var(--spacing) * 2)"]]], [".\\[\\&_pre\\]\\:text-\\[0\\.78rem\\] pre", null, 4, [["font-size", ".78rem"]]], [".\\[\\&_pre\\]\\:\\[overflow-wrap\\:anywhere\\] pre", null, 4, [["overflow-wrap", "anywhere"]]], [".\\[\\&_pre\\]\\:whitespace-pre-wrap pre", null, 4, [["white-space", "pre-wrap"]]], [".\\[\\&_pre\\]\\:text-fg pre, .\\[\\&_strong\\]\\:text-fg strong", null, 4, [["color", "var(--text)"]]], [".\\[\\&_summary\\]\\:cursor-pointer summary", null, 4, [["cursor", "pointer"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:bg-surface-1:hover:not(:disabled)", null, 4, [["background-color", "var(--surface-1)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-accent:hover:not(:disabled)", null, 4, [["color", "var(--accent)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-fg:hover:not(:disabled)", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-red:hover:not(:disabled)", null, 4, [["color", "var(--red)"]]], [".\\[\\&\\:not\\(\\:has\\(\\[data-setting-row\\]\\)\\)\\>\\[data-none\\]\\]\\:block:not(:has([data-setting-row])) > [data-none]", null, 4, [["display", "block"]]], [".\\[\\&\\>\\*\\]\\:min-h-0 > *", null, 4, [["min-height", "0"]]], [".\\[\\&\\>\\*\\]\\:min-w-0 > *", null, 4, [["min-width", "0"]]], [".\\[\\&\\>\\*\\]\\:flex-1 > *", null, 4, [["flex", "1"]]], [".\\[\\&\\>\\*\\]\\:shrink-0 > *", null, 4, [["flex-shrink", "0"]]], [".\\[\\&\\>li\\]\\:text-\\[0\\.85rem\\] > li", null, 4, [["font-size", ".85rem"]]], [".\\[\\&\\>li\\]\\:leading-\\[1\\.5\\] > li", null, 4, [["--tw-leading", "1.5"], ["line-height", "1.5"]]], [".\\[\\&\\>li\\]\\:text-fg > li", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\>summary\\]\\:flex > summary", null, 4, [["display", "flex"]]], [".\\[\\&\\>summary\\]\\:cursor-pointer > summary", null, 4, [["cursor", "pointer"]]], [".\\[\\&\\>summary\\]\\:list-none > summary", null, 4, [["list-style-type", "none"]]], [".\\[\\&\\>summary\\]\\:items-center > summary", null, 4, [["align-items", "center"]]], [".\\[\\&\\>summary\\]\\:gap-\\[0\\.4rem\\] > summary", null, 4, [["gap", ".4rem"]]], [".\\[\\&\\>summary\\]\\:rounded-ui > summary", null, 4, [["border-radius", "var(--radius)"]]], [".\\[\\&\\>summary\\]\\:px-\\[0\\.4rem\\] > summary", null, 4, [["padding-inline", ".4rem"]]], [".\\[\\&\\>summary\\]\\:py-\\[0\\.25rem\\] > summary", null, 4, [["padding-block", ".25rem"]]], [".\\[\\&\\>summary\\]\\:select-none > summary", null, 4, [["-webkit-user-select", "none"], ["user-select", "none"]]], [".\\[\\&\\>summary\\]\\:before\\:inline-block > summary:before", null, 4, [["content", "var(--tw-content)"], ["display", "inline-block"]]], [".\\[\\&\\>summary\\]\\:before\\:size-\\[0\\.4rem\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["width", ".4rem"], ["height", ".4rem"]]], [".\\[\\&\\>summary\\]\\:before\\:shrink-0 > summary:before", null, 4, [["content", "var(--tw-content)"], ["flex-shrink", "0"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[transform\\:rotate\\(-45deg\\)\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transform", "rotate(-45deg)"]]], [".\\[\\&\\>summary\\]\\:before\\:content-\\[\\'\\'\\] > summary:before", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[border-bottom\\:1\\.3px_solid_currentColor\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["border-bottom", "1.3px solid"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[border-right\\:1\\.3px_solid_currentColor\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["border-right", "1.3px solid"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[transition\\:transform_0\\.15s_ease\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transition", "transform .15s"]]], [".\\[\\&\\>summary\\:hover\\]\\:bg-surface-1 > summary:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".\\[\\&\\>summary\\:hover\\]\\:text-fg > summary:hover", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\[open\\]\\>summary\\]\\:before\\:\\[transform\\:rotate\\(45deg\\)\\][open] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transform", "rotate(45deg)"]]], [".app--mobile .\\[\\.app--mobile_\\&\\]\\:min-h-11", null, 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".app--mobile .\\[\\.app--mobile_\\&\\]\\:min-h-\\[44px\\]", null, 4, [["min-height", "44px"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-h-11", ["(max-width: 460px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-h-\\[2\\.5rem\\]", ["(max-width: 460px)"], 4, [["min-height", "2.5rem"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-\\[1_1_100\\%\\]", ["(max-width: 460px)"], 4, [["flex", "100%"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:grid-cols-\\[1fr\\]", ["(max-width: 460px)"], 4, [["grid-template-columns", "1fr"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-col", ["(max-width: 460px)"], 4, [["flex-direction", "column"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:items-start", ["(max-width: 460px)"], 4, [["align-items", "flex-start"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:\\[border-right\\:none\\]", ["(max-width: 460px)"], 4, [["border-right", "none"]]], [".\\[\\@container\\(max-width\\:700px\\)\\]\\:ml-\\[5\\.2rem\\]", ["(max-width: 700px)"], 4, [["margin-left", "5.2rem"]]], [".\\[\\@container\\(max-width\\:700px\\)\\]\\:grid-cols-\\[2\\.1rem_2\\.1rem_0\\.8rem_minmax\\(0\\,1fr\\)\\]", ["(max-width: 700px)"], 4, [["grid-template-columns", "2.1rem 2.1rem .8rem minmax(0, 1fr)"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:static", ["(hover: none)"], 4, [["position", "static"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:bg-transparent", ["(hover: none)"], 4, [["background-color", "#0000"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:opacity-60", ["(hover: none)"], 4, [["opacity", ".6"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:opacity-100", ["(hover: none)"], 4, [["opacity", "1"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:h-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["height", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:min-h-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["min-height", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:w-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["width", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:min-w-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["min-width", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:px-\\[0\\.65rem\\]", ["(max-width: 700px)"], 4, [["padding-inline", ".65rem"]]], ["div:hover > .\\[div\\:hover\\>\\&\\]\\:opacity-100", null, 4, [["opacity", "1"]]], [":root", null, 1e3, [["color-scheme", "dark"], ["--scrollbar-size", "6px"], ["--accent", "#c8c8c8"], ["--panel-bg", "#161616"], ["--surface-0", "#262626"], ["--surface-1", "#333"], ["--surface-dim", "#1c1c1c"], ["--backdrop", "#050505"], ["--overlay-0", "#3a3a3a"], ["--overlay-1", "#9b9b9b"], ["--text", "#d8d8d8"], ["--subtext-0", "#9b9b9b"], ["--mauve", "#a993c9"], ["--green", "#7fb685"], ["--yellow", "#d3b46a"], ["--red", "#df8c8c"], ["--blue", "#7aa2d7"], ["--teal", "#7fb8b8"], ["--peach", "#d39a6a"], ["--bg", "var(--panel-bg)"], ["--surface", "var(--surface-0)"], ["--surface-alt", "var(--surface-1)"], ["--border", "var(--overlay-0)"], ["--muted", "var(--subtext-0)"], ["--danger", "var(--red)"], ["--radius", "8px"], ["--radius-pane", "8px"], ["accent-color", "var(--accent)"], ["--font-ui", '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'], ["--font-mono", `ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono",
    monospace`], ["font-family", "var(--font-ui)"]]], ["code, pre, kbd, samp", null, 1e3, [["font-family", "var(--font-mono)"]]], ["*", null, 1e3, [["box-sizing", "border-box"]]], ["html, body, #root", null, 1e3, [["height", "100%"], ["margin", "0"]]], ["html", null, 1e3, [["overscroll-behavior", "none"], ["--shell-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--shell-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--shell-bg", "color-mix(in srgb, var(--panel-bg) 86%, transparent)"]]], ["html", null, 1e3, [["--backdrop-bg", "var(--backdrop)"], ["--card-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--backdrop-bg", "var(--backdrop)"]]], ["html[data-glass]", null, 1e3, [["--backdrop-bg", "color-mix(in srgb, var(--backdrop) 86%, transparent)"]]], ["html[data-glass]", null, 1e3, [["--card-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--card-bg", "color-mix(in srgb, var(--panel-bg) 86%, transparent)"]]], ['body:has(.app--cards, .app--mobile), .app--cards .dock-area:has([data-testid="split-canvas"]:not([data-split="0"]))', null, 1e3, [["background", "var(--backdrop-bg)"]]], ["body", null, 1e3, [["background", "var(--shell-bg)"], ["color", "var(--text)"], ["overscroll-behavior", "none"], ["-webkit-tap-highlight-color", "transparent"], ["line-height", "1.3"]]], [".app", null, 1e3, [["flex-direction", "column"], ["height", "100dvh"], ["display", "flex"]]], [".app--mobile", null, 1e3, [["inset", "var(--visible-top, 0px) 0 auto 0"], ["height", "var(--visible-height, 100dvh)"], ["position", "fixed"]]], [".mobile-drawer-backdrop", null, 1e3, [["animation", ".15s ease-out mobile-fade"]]], [".mobile-drawer--left", null, 1e3, [["animation", ".2s cubic-bezier(.2, .8, .2, 1) mobile-slide-left"]]], [".mobile-drawer--right", null, 1e3, [["animation", ".2s cubic-bezier(.2, .8, .2, 1) mobile-slide-right"]]], [".mobile-sheet", null, 1e3, [["animation", ".22s cubic-bezier(.2, .8, .2, 1) mobile-rise"]]], [".mobile-drawer-backdrop, .mobile-drawer, .mobile-sheet", ["(prefers-reduced-motion: reduce)"], 1e3, [["animation", "none"]]], [".layout-drawer", null, 1e3, [["transform", "translateX(var(--float-hide, 0))"], ["transition", "transform .18s"]]], [".layout-drawer:hover, .layout-drawer:focus-within", null, 1e3, [["--float-hide", "0px"]]], [".dockview-theme-perch", null, 1e3, [["--dv-color-abyss-dark", "var(--panel-bg)"], ["--dv-color-abyss", "var(--surface-0)"], ["--dv-color-abyss-light", "var(--surface-1)"], ["--dv-color-abyss-lighter", "var(--overlay-0)"], ["--dv-color-abyss-accent", "var(--accent)"], ["--dv-color-abyss-primary-text", "var(--text)"], ["--dv-color-abyss-secondary-text", "var(--subtext-0)"], ["--dv-group-view-background-color", "var(--panel-bg)"], ["--dv-tabs-and-actions-container-background-color", "var(--surface-0)"], ["--dv-activegroup-visiblepanel-tab-background-color", "var(--panel-bg)"], ["--dv-activegroup-hiddenpanel-tab-background-color", "var(--surface-0)"], ["--dv-inactivegroup-visiblepanel-tab-background-color", "var(--panel-bg)"], ["--dv-inactivegroup-hiddenpanel-tab-background-color", "var(--surface-0)"], ["--dv-tab-divider-color", "var(--overlay-0)"], ["--dv-activegroup-visiblepanel-tab-color", "var(--text)"], ["--dv-activegroup-hiddenpanel-tab-color", "var(--subtext-0)"], ["--dv-inactivegroup-visiblepanel-tab-color", "var(--subtext-0)"], ["--dv-inactivegroup-hiddenpanel-tab-color", "var(--subtext-0)"], ["--dv-separator-border", "var(--overlay-0)"], ["--dv-paneview-header-border-color", "var(--overlay-0)"], ["--dv-tabs-and-actions-container-font-size", ".82rem"], ["--dv-tabs-and-actions-container-height", "2.1rem"]]], [".dockview-theme-perch .dv-tabs-and-actions-container", null, 1e3, [["z-index", "1"], ["position", "relative"]]], [".pane-tab", null, 1e3, [["align-items", "center"], ["width", "100%"], ["height", "100%"], ["display", "flex"]]], [".pane-tab__agent-badge", null, 1e3, [["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["flex-shrink", "0"], ["margin-right", ".4rem"], ["font-size", ".78em"]]], ['.pane-tab[data-testid="pane-tab-chat"] .dv-default-tab-action', null, 1e3, [["display", "none"]]], [".dockview-group-action", null, 1e3, [["border-radius", "var(--radius)"], ["width", "1.5rem"], ["height", "1.5rem"], ["color", "var(--subtext-0)"], ["cursor", "pointer"], ["background", "none"], ["border", "none"], ["justify-content", "center"], ["align-self", "center"], ["align-items", "center"], ["margin", "0 .15rem"], ["font-size", "1rem"], ["line-height", "1"], ["transition", "color .1s, background .1s"], ["display", "flex"]]], [".dockview-group-action:hover", null, 1e3, [["color", "var(--text)"], ["background", "var(--surface-1)"]]], [".dockview-theme-perch .dv-view-container > .dv-view:has(.dv-inactive-group)", ["(max-width: 700px)"], 1e3, [["display", "none"]]], [".dockview-theme-perch .dv-view-container > .dv-view:has(.dv-active-group)", ["(max-width: 700px)"], 1e3, [["width", "100%", 1], ["left", "0", 1]]], [".chat", null, 1e3, [["isolation", "isolate"], ["flex-direction", "column"], ["flex", "1"], ["height", "100%"], ["min-height", "0"], ["display", "flex"]]], [".message__markdown p", null, 1e3, [["margin", "0 0 .5em"]]], [".message__markdown p:last-child", null, 1e3, [["margin-bottom", "0"]]], [".message__markdown h1, .message__markdown h2, .message__markdown h3, .message__markdown h4", null, 1e3, [["margin", ".6em 0 .3em"], ["line-height", "1.25"]]], [".message__markdown h1", null, 1e3, [["font-size", "1.25em"]]], [".message__markdown h2", null, 1e3, [["font-size", "1.12em"]]], [".message__markdown h3", null, 1e3, [["font-size", "1em"]]], [".message__markdown > * + *", null, 1e3, [["margin-top", ".5em"]]], [".message__markdown table", null, 1e3, [["border-collapse", "separate"], ["border-spacing", "0"], ["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["max-width", "100%"], ["margin", ".5em 0"], ["font-size", ".92em"], ["display", "block"], ["overflow-x", "auto"]]], [".message__markdown th, .message__markdown td", null, 1e3, [["text-align", "left"], ["vertical-align", "top"], ["border-bottom", "1px solid var(--surface-1)"], ["padding", ".35em .75em"]]], [".message__markdown th", null, 1e3, [["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["background", "var(--surface-1)"], ["font-weight", "600"]]], [".message__markdown tbody tr:last-child td", null, 1e3, [["border-bottom", "0"]]], [".message__markdown tbody tr:hover td", null, 1e3, [["background", "var(--surface-1)"]]], [".md-code", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["overflow", "hidden"]]], [".md-code__bar", null, 1e3, [["color", "var(--subtext-0)"], ["background", "var(--surface-1)"], ["justify-content", "space-between"], ["align-items", "center"], ["padding", ".1rem .4rem .1rem .75rem"], ["font-size", ".75em"], ["display", "flex"]]], [".message__markdown .md-code pre", null, 1e3, [["background", "none"], ["border-radius", "0"], ["margin", "0"]]], [".hl-keyword", null, 1e3, [["color", "var(--mauve)"]]], [".hl-string", null, 1e3, [["color", "var(--green)"]]], [".hl-number", null, 1e3, [["color", "var(--peach)"]]], [".hl-function", null, 1e3, [["color", "var(--blue)"]]], [".hl-type", null, 1e3, [["color", "var(--yellow)"]]], [".hl-tag", null, 1e3, [["color", "var(--teal)"]]], [".hl-comment", null, 1e3, [["color", "var(--overlay-1)"], ["font-style", "italic"]]], [".message__markdown ul, .message__markdown ol", null, 1e3, [["margin", ".3em 0 .5em 1.3em"], ["padding", "0"]]], [".message__markdown li", null, 1e3, [["margin-bottom", ".2em"]]], [".message__markdown code", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", ".25rem"], ["padding", ".1em .35em"], ["font-family", "ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace"], ["font-size", ".88em"]]], [".message__markdown pre", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["margin", ".4em 0"], ["padding", ".6rem .75rem"], ["position", "relative"], ["overflow-x", "auto"]]], [".message__markdown pre code", null, 1e3, [["background", "none"], ["border", "none"], ["padding", "0"], ["font-size", ".85em"]]], [".message__markdown a", null, 1e3, [["color", "var(--accent)"], ["text-decoration", "underline"]]], [".message__markdown blockquote", null, 1e3, [["border-left", "3px solid var(--overlay-0)"], ["color", "var(--subtext-0)"], ["margin", ".4em 0"], ["padding", ".1em .6em"]]], [".message__markdown hr", null, 1e3, [["border", "none"], ["border-top", "1px solid var(--overlay-0)"], ["margin", ".75em 0"]]], [".file-markdown", null, 1e3, [["overflow-wrap", "anywhere"]]], [".file-markdown img", null, 1e3, [["max-width", "100%"]]], [".file-markdown table", null, 1e3, [["border-collapse", "collapse"], ["margin", ".4em 0"], ["display", "block"], ["overflow-x", "auto"]]], [".file-markdown th, .file-markdown td", null, 1e3, [["border", "1px solid var(--overlay-0)"], ["padding", ".2em .5em"]]], [".file-markdown .md-placeholder", null, 1e3, [["color", "var(--subtext-0)"], ["border", "1px dashed var(--overlay-0)"], ["border-radius", ".25rem"], ["padding", ".05em .35em"], ["font-size", ".9em"]]], [".terminal", null, 1e3, [["min-width", "0"], ["min-height", "0"], ["padding", "var(--terminal-padding, 0)"], ["opacity", "var(--terminal-opacity, 1)"], ["flex", "1"], ["display", "flex"], ["position", "relative"]]], [".terminal__surface", null, 1e3, [["flex", "1"], ["min-width", "0"], ["min-height", "0"], ["overflow", "hidden"]]], [".terminal__surface .xterm", null, 1e3, [["height", "100%"]]], [".terminal__surface .xterm:not(.allow-transparency) .xterm-viewport", null, 1e3, [["background-color", "#0000"]]], [".terminal__surface .xterm-scrollable-element", null, 1e3, [["position", "static", 1]]], [".terminal__surface .xterm-decoration-overview-ruler, .no-pane-scrollbars .terminal__surface .xterm-scrollable-element > .xterm-scrollbar", null, 1e3, [["display", "none"]]], [".terminal--persistent", null, 1e3, [["flex-direction", "column"]]], [".terminal__toolbar", null, 1e3, [["color", "var(--subtext-0)"], ["align-items", "center"], ["gap", ".5rem"], ["padding", ".25rem 1.5rem .25rem .5rem"], ["font-size", ".8rem"], ["display", "flex"]]], [".terminal__toolbar button", null, 1e3, [["border-radius", "var(--radius)"], ["min-height", "32px"], ["color", "var(--text)"], ["background", "var(--surface-0)"], ["border", "0"], ["padding", ".25rem .5rem"]]], [".terminal__toolbar--overlay", null, 1e3, [["z-index", "2"], ["border-radius", "var(--radius)"], ["background", "var(--surface-1)"], ["padding", ".2rem .3rem .2rem .6rem"], ["position", "absolute"], ["top", ".4rem"], ["right", ".9rem"], ["box-shadow", "0 2px 8px #00000040"]]], [".terminal__connection", null, 1e3, [["margin-right", "auto"]]], [".terminal__toolbar button:disabled", null, 1e3, [["opacity", ".5"]]], [".terminal__notice", null, 1e3, [["color", "var(--subtext-0)"], ["padding", ".75rem"], ["font-size", ".85rem"]]], [".app--mobile .terminal__toolbar button", null, 1e3, [["min-height", "44px"]]], [".app--mobile .terminal__connection", null, 1e3, [["display", "none"]]], [".app--mobile .terminal__toolbar", null, 1e3, [["padding-right", ".5rem"]]], [".terminal__exited", null, 1e3, [["background", "var(--surface-1)"], ["border-radius", "var(--radius)"], ["color", "var(--subtext-0)"], ["padding", ".35rem .75rem"], ["font-size", ".85rem"], ["position", "absolute"], ["bottom", ".75rem"], ["left", "50%"], ["transform", "translateX(-50%)"]]], [".terminal__exited--cli", null, 1e3, [["background", "var(--panel-bg)"], ["flex-direction", "column"], ["align-items", "center"], ["gap", ".6rem"], ["padding", ".9rem 1.1rem"], ["display", "flex"], ["top", "50%"], ["bottom", "auto"], ["transform", "translate(-50%, -50%)"], ["box-shadow", "0 6px 24px #00000059"]]], [".terminal__exited-actions", null, 1e3, [["gap", ".5rem"], ["display", "flex"]]], [".terminal__cli-error", null, 1e3, [["background", "var(--red)"], ["position", "absolute"], ["bottom", ".75rem"], ["left", "50%"], ["transform", "translateX(-50%)"]]], [".terminal__cli-error", null, 1e3, [["background", "color-mix(in srgb, var(--red) 20%, var(--panel-bg))"]]], [".terminal__cli-error", null, 1e3, [["border-radius", "var(--radius)"], ["color", "var(--red)"], ["text-align", "center"], ["white-space", "pre-wrap"], ["word-break", "break-word"], ["max-width", "90%"], ["padding", ".35rem .75rem"], ["font-size", ".85rem"]]], [".mobile-pane-shell__content > .chat, .mobile-pane-shell__content > .terminal, .mobile-pane-shell__content > .workspace-files, .mobile-pane-shell__content > .workspace-git", null, 1e3, [["flex", "1"], ["width", "100%"], ["min-width", "0"], ["height", "100%"], ["min-height", "0"]]], [".terminal__host", null, 1e3, [["width", "100%"], ["height", "100%"], ["overflow", "hidden"]]], [".workspace-git", null, 1e3, [["--git-border", "var(--overlay-0)"]]], [".workspace-git", null, 1e3, [["--git-border", "color-mix(in srgb, var(--overlay-0) 72%, transparent)"]]], [".workspace-git", null, 1e3, [["--git-muted", "var(--subtext-0)"], ["width", "100%"], ["min-width", "0"], ["height", "100%"], ["min-height", "0"], ["color", "var(--text)"], ["background", "var(--workspace-tools-bg, var(--panel-bg))"], ["flex-direction", "column"], ["font-size", ".78rem"], ["display", "flex"], ["position", "relative"], ["overflow", "hidden"], ["container-type", "inline-size"]]], [".workspace-git button, .workspace-git input, .workspace-git textarea", null, 1e3, [["font", "inherit"]]], [".workspace-git button", null, 1e3, [["cursor", "pointer"]]], ['.workspace-git button:focus-visible, .workspace-git input:focus-visible, .workspace-git textarea:focus-visible, .workspace-git [role="button"]:focus-visible', null, 1e3, [["outline", "2px solid var(--accent)"], ["outline-offset", "1px"]]], [".workspace-git__diff", null, 1e3, [["container-type", "inline-size"]]], [".workspace-git__line-comment-thread", null, 1e3, [["max-width", "max(0px, min(42rem, 100cqi - 6.9rem))"], ["position", "sticky"], ["left", "0"]]], [".workspace-git__comment-composer", null, 1e3, [["max-width", "max(0px, 100cqi - 1.4rem)"], ["position", "sticky"], ["left", "0"]]], [".workspace-git__line-comment-thread", ["(max-width: 700px)"], 1e3, [["max-width", "max(0px, 100cqi - 5.6rem)"]]], [".dockview-group-action--split-session", null, 1e3, [["font-size", "13px"]]], [".session-split-popover", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["background", "var(--surface-1)"], ["border-radius", "var(--radius)"], ["box-shadow", "0 8px 24px rgba(0, 0, 0, 0.45)"], ["padding", "4px"], ["font-size", "12.5px"], ["color", "var(--text)"], ["overflow", "hidden"]]], [".session-split-popover__header", null, 1e3, [["padding", "6px 8px 4px"], ["font-size", "11px"], ["text-transform", "uppercase"], ["letter-spacing", "0.04em"], ["color", "var(--subtext-0)"]]], [".session-split-popover__empty", null, 1e3, [["padding", "8px"], ["color", "var(--subtext-0)"]]], [".session-split-popover__list", null, 1e3, [["overflow-y", "auto"]]], [".session-split-popover__item", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["align-items", "flex-start"], ["gap", "1px"], ["width", "100%"], ["padding", "6px 8px"], ["border", "none"], ["border-radius", "4px"], ["background", "transparent"], ["color", "inherit"], ["text-align", "left"], ["cursor", "grab"]]], [".session-split-popover__item:hover", null, 1e3, [["background", "var(--surface-0)"]]], [".session-split-popover__item-title", null, 1e3, [["font-weight", "500"], ["white-space", "nowrap"], ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["max-width", "100%"]]], [".session-split-popover__item-cwd", null, 1e3, [["font-size", "11px"], ["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["max-width", "100%"]]], [".session-split-popover__item-badge", null, 1e3, [["align-self", "flex-end"], ["font-size", "10px"], ["color", "var(--accent)"], ["margin-top", "-14px"]]], [".inactive-session-pane", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["align-items", "center"], ["justify-content", "center"], ["gap", "10px"], ["height", "100%"], ["padding", "24px"], ["text-align", "center"], ["color", "var(--subtext-0)"]]], [".inactive-session-pane__title", null, 1e3, [["font-size", "14px"], ["font-weight", "500"], ["color", "var(--text)"]]], [".inactive-session-pane__cwd", null, 1e3, [["font-size", "12px"], ["color", "var(--subtext-0)"], ["word-break", "break-all"]]], [".inactive-session-pane__note", null, 1e3, [["font-size", "12px"], ["max-width", "320px"], ["line-height", "1.5"]]], [".inactive-session-pane__switch", null, 1e3, [["margin-top", "4px"], ["padding", "6px 14px"], ["border-radius", "var(--radius)"], ["border", "0"], ["background", "var(--surface-0)"], ["color", "var(--text)"], ["cursor", "pointer"], ["font-size", "12.5px"]]], [".inactive-session-pane__switch:hover", null, 1e3, [["background", "var(--surface-1)"]]]], skipped: { "@supports evaluated false": 2, "@keyframes": 9 }, digest: "416cfcf8069a1aa4" };
//! The app's compiled stylesheet as a table (`build.mjs` writes it from Vite + Tailwind's output and bundles it as
//! `virtual:perch-css-table`), parsed once on first use.
const fl = globalThis[Symbol.for("perch.styleSheets")] ??= /* @__PURE__ */ new Map();
let ir = null;
function Jp() {
  return ir || (ir = dl.digest && fl.get(dl.digest) || new Ev(dl), dl.digest && !fl.has(dl.digest) && (fl.size >= 4 && fl.delete(fl.keys().next().value), fl.set(dl.digest, ir)), ir);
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
Yb((e, a) => Jp().readsStateAbove(e, a));
let ma = yl.NoEventPriority;
function g1(e, a) {
  const r = /* @__PURE__ */ new Set([...Object.keys(e), ...Object.keys(a)]);
  for (const s of r) {
    if (s === "children") continue;
    const i = e[s], c = a[s];
    if (!(i === c || typeof i == "function" && typeof c == "function") && !(s === "style" && i && c && typeof i == "object" && typeof c == "object" && [.../* @__PURE__ */ new Set([...Object.keys(i), ...Object.keys(c)])].every((u) => i[u] === c[u])))
      return !0;
  }
  return !1;
}
function Cm(e, a) {
  for (const r of qb(a.dangerouslySetInnerHTML?.__html, e.ownerDocument) ?? []) e.appendChild(r);
  return e;
}
const $p = {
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
  scheduleTimeout: (e, a) => setTimeout(e, a),
  cancelTimeout: (e) => clearTimeout(e),
  scheduleMicrotask: (e) => queueMicrotask(e),
  // React works on one root at a time, whichever screen's call it runs in: the host runs it as that root's screen.
  getRootHostContext: (e) => (e.ownerDocument?.perch?.enter?.(), null),
  getChildHostContext: (e) => e,
  getPublicInstance: (e) => e,
  prepareForCommit: (e) => (e.ownerDocument?.perch?.enter?.(), null),
  resetAfterCommit: (e) => e.ownerDocument?.afterCommit?.(),
  preparePortalMount: () => {
  },
  createInstance: (e, a, r) => Cm(new Pt(e, a, r.ownerDocument), a),
  createTextInstance: (e, a) => new pi(e),
  appendInitialChild: (e, a) => {
    e.appendChild(a);
  },
  // `autoFocus` focuses the element once it is in the tree, as React DOM does.
  finalizeInitialChildren: (e, a, r) => !!r.autoFocus,
  shouldSetTextContent: () => !1,
  appendChild: (e, a) => {
    e.appendChild(a);
  },
  appendChildToContainer: (e, a) => {
    e.appendChild(a);
  },
  insertBefore: (e, a, r) => {
    e.insertBefore(a, r);
  },
  insertInContainerBefore: (e, a, r) => {
    e.insertBefore(a, r);
  },
  removeChild: (e, a) => {
    e.removeChild(a);
  },
  removeChildFromContainer: (e, a) => {
    e.removeChild(a);
  },
  clearContainer: (e) => {
    for (const a of [...e.childNodes]) e.removeChild(a);
  },
  commitUpdate: (e, a, r, s) => {
    if (e.props = s, e.inline) for (const i of Object.keys(e.inline)) r.style?.[i] !== s.style?.[i] && delete e.inline[i];
    if (r.dangerouslySetInnerHTML?.__html !== s.dangerouslySetInnerHTML?.__html) {
      for (const i of [...e.childNodes]) e.removeChild(i);
      Cm(e, s);
    }
    r.open !== s.open && delete e.opened, g1(r, s) && e.touch();
  },
  commitTextUpdate: (e, a, r) => {
    e.data = String(r);
  },
  commitMount: (e) => {
    e.focus();
  },
  resetTextContent: () => {
  },
  hideInstance: (e) => {
    e.hidden = !0, e.touch();
  },
  unhideInstance: (e) => {
    e.hidden = !1, e.touch();
  },
  hideTextInstance: (e) => {
    e.hidden = !0;
  },
  unhideTextInstance: (e) => {
    e.hidden = !1;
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
  setCurrentUpdatePriority: (e) => {
    ma = e;
  },
  getCurrentUpdatePriority: () => ma,
  resolveUpdatePriority: () => ma !== yl.NoEventPriority ? ma : yl.DefaultEventPriority,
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
  bindToConsole: (e, a) => Function.prototype.bind.call(console[e], console, ...a)
};
let Ne = Ap($p), jc = 0;
function Mm() {
  Ne.isAlreadyRendering() && (cv.unstable_recoverFromCut?.(), Ne = Ap($p), jc += 1, ma = yl.NoEventPriority);
}
const Tr = (e, a, r = null) => Ne.createPortal(e, a, null, r), b1 = {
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
}, jm = (e, a) => ({
  files: e,
  items: e.map((r) => ({ kind: "file", type: r.type, getAsFile: () => r })),
  types: [...e.length ? ["Files"] : [], ...a ? ["text/plain"] : []],
  getData: (r) => /^text(\/plain)?$/i.test(r) ? a : ""
}), v1 = /* @__PURE__ */ new Set(["click", "dblclick", "mousedown", "mouseup"]), y1 = /* @__PURE__ */ new Set(["scroll", "mouseenter", "mouseleave", "pointerenter", "pointerleave"]), x1 = /* @__PURE__ */ new Set(["button", "input", "select", "textarea", "fieldset"]), w1 = (e) => {
  let a = null;
  for (let r = e; r instanceof Pt; a = r, r = r.parentNode)
    if (!(!r.props.disabled || !x1.has(r.tagName)) && !(r.tagName === "fieldset" && a?.tagName === "legend" && r.children.find((s) => s.tagName === "legend") === a))
      return !0;
  return !1;
};
class Am {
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
function oa(e, a, r) {
  a.currentTarget = e;
  for (const { type: s, listener: i, capture: c } of [...e.listeners ?? []])
    s === a.type && c === r && i.call(e, a);
  if (e instanceof Pt) {
    const s = b1[a.type], i = s && e.props[r ? `${s}Capture` : s];
    typeof i == "function" && i(a);
  }
}
function Tk(e, a, r = {}) {
  const { document: s, window: i, globals: c } = Xb(e), d = new Pt("div", { id: "root", style: r.container ?? {} }, s);
  s.body.appendChild(d);
  const u = [];
  let m = null;
  const b = () => [s, i].map((j) => j.listeners.map((L) => `${L.type}:${L.capture}`).sort().join(",")).join("|");
  let v = "";
  const h = {}, g = `m${Math.random().toString(36).slice(2, 10)}:`;
  let y = 0, k = -1;
  s.measureKey = (j) => g + j.id, s.stale = () => k !== y, s.computed = (j) => {
    if (!h.cascade || !h.top) return null;
    const L = [];
    for (let M = j; M instanceof Pt && M !== s.body; M = M.parentNode) L.unshift(M);
    let A = h.top;
    for (const M of L) A = h.cascade.compute(M, A);
    return A.values;
  };
  let T = 0;
  const C = () => (y += 1, T += 1, s.dirty = !1, m = h1(s, e, Jp(), h, r.names), v = b(), e.render?.(m), m);
  Mm();
  const Y = jc, E = () => (Mm(), Y === jc), X = () => {
    E() && (Ne.flushPassiveEffects(), Ne.flushSyncWork(), b() !== v && (v = b(), m.document_events = Zp(s)));
  };
  s.afterCommit = C, s.chooseFiles = (j) => {
    j.props.disabled || Promise.resolve(s.perch?.pickFiles?.(!!j.props.multiple)).then((L) => {
      if (!(!L?.length || !E())) {
        j.picked = L;
        try {
          H.dispatch(j, "change", {});
        } finally {
          delete j.picked;
        }
      }
    }, (L) => {
      E() && e.error?.(L);
    });
  };
  const K = (j) => {
    u.push(j), e.error?.(j);
  }, V = Ne.createContainer(d, yl.ConcurrentRoot, null, !1, null, "", K, K, K, null);
  Ne.updateContainerSync(U.createElement(a, r.props ?? {}), V, null, null), Ne.flushSyncWork(), X();
  const J = (j) => {
    const L = (A) => {
      if (A.id === j) return A;
      for (const M of A.children) {
        const q = L(M);
        if (q) return q;
      }
      return null;
    };
    return L(s.documentElement);
  };
  let _ = 0;
  const x = (j) => {
    if (!E()) return;
    const L = ma;
    ma = yl.DiscreteEventPriority, _++;
    try {
      return j();
    } finally {
      ma = L, --_ === 0 && (Ne.flushSyncWork(), X());
    }
  };
  let N = null;
  const R = (j, L, A) => {
    if (j.scrollIntoView({ block: "nearest" }), H.focus(j.id), L && !s.documentElement.contains(j)) {
      const M = As(s, m), q = L.indexOf(j), W = M[Math.max(0, Math.min(A ? q - 1 : q, M.length - 1))];
      W ? R(W) : s.activeElement = s.body;
    }
  }, z = (j, L) => {
    const A = As(s, m), M = A.indexOf(j);
    let q;
    if (M >= 0) q = A[M + (L ? -1 : 1)];
    else if (j === s.body || !A.order.has(j)) q = L ? A.at(-1) : A[0];
    else {
      const W = A.order.get(j), $ = A.filter((S) => Number(S.props.tabIndex ?? 0) <= 0);
      q = L ? $.reverse().find((S) => A.order.get(S) < W) : $.find((S) => A.order.get(S) > W);
    }
    if (q)
      return R(q, A, L), !0;
    if ((r.tabs ?? "wrap") === "wrap") {
      const W = L ? A.at(-1) : A[0];
      return W ? (R(W, A, L), !0) : !1;
    }
    return L ? "edge-prev" : "edge-next";
  }, O = (j, L) => {
    if (!(j instanceof Pt) || j.props.disabled) return !1;
    const A = j.tagName, M = () => (H.dispatch(j, "click", { detail: 0, button: 0 }), !0);
    if (L === "Enter" && (A === "button" || A === "summary" || A === "a" && j.props.href != null)) return M();
    if (L === " ") {
      if (A === "button" || A === "summary" || j.props.role === "button") return M();
      if (A === "input" && /^(checkbox|radio)$/.test(j.props.type))
        return H.toggle(j.id, 0), !0;
    }
    return !1;
  }, H = {
    document: s,
    window: i,
    /** What `window`, `document` and `localStorage` read while this screen runs (`dom.mjs`'s `GLOBALS`). */
    globals: c,
    container: d,
    errors: u,
    /** The latest description (after the last commit or state change). */
    get description() {
      return m;
    },
    /** How many times the tree was described (a Tab press costs one). */
    get describes() {
      return T;
    },
    describe: C,
    /** Runs a DOM event of `type` at node `id`; false when the node is gone. */
    dispatch(j, L, A = {}) {
      const M = typeof j == "string" ? J(j) : j;
      if (!M || ((L === "pointerdown" || L === "mousedown") && (s.lastInput = "pointer"), v1.has(L) && w1(M))) return !1;
      const q = new Am(L, A, M), W = [];
      for (let G = M; G; G = y1.has(L) ? null : G.parentNode) W.push(G);
      const $ = [...W, s, i];
      x(() => {
        for (let G = $.length - 1; G > 0 && !q.propagationStopped; G--) oa($[G], q, !0);
        q.propagationStopped || (oa(M, q, !0), q.propagationStopped || oa(M, q, !1));
        for (let G = 1; G < $.length && !q.propagationStopped; G++) oa($[G], q, !1);
      });
      const S = L === "click" && !q.defaultPrevented ? kc(M) : null;
      if (S && H.dispatch(S, "submit", {}), L === "click" && !q.defaultPrevented) {
        const G = M.closest?.("summary"), P = G?.parentElement;
        P?.tagName === "details" && P.children.find((et) => et.tagName === "summary") === G && (P.opened = !P.open, P.touch(), C());
      }
      if (L === "click" && !q.defaultPrevented)
        for (let G = M; G; G = G.parentNode) {
          if (G.tagName !== "a") continue;
          const P = G.props?.href;
          typeof P == "string" && /^https?:\/\/\S+$/.test(P) && e.openLink?.(P, q);
          break;
        }
      return !q.defaultPrevented;
    },
    /** A press outside an overlay, as the page's document and window hear it: `id` (else the body) is the event's
     * target, but only listeners on `document` and `window` run. The element's own handlers wait for its own press,
     * which follows (GPUI calls an outside listener first), so they run once. */
    dispatchOutside(j, L, A = {}) {
      const M = new Am(L, A, (typeof j == "string" ? J(j) : j) ?? s.body);
      x(() => {
        oa(i, M, !0), M.propagationStopped || oa(s, M, !0), M.propagationStopped || oa(s, M, !1), M.propagationStopped || oa(i, M, !1);
      });
    },
    /** Whether the source listens for `type` on `window` or `document` (a page recording a key press does). */
    listensFor: (j) => [s, i].some((L) => L.listeners.some((A) => A.type === j)),
    /** A key pressed while the screen has the keyboard (`init`: the DOM's `key`, modifiers, `repeat`), at the
     * focused element. When nothing prevented it and that element is a text field, the key edits the field as a
     * browser would: a character is typed at the end (or replaces the text when all of it is selected), Backspace
     * deletes the last one, and the field gets `input` and `change` events with its new `value`. Returns whether the
     * source took the key (prevented it, or a field changed). An in-flow screen's Tab past its last or first stop
     * answers `"edge-next"` / `"edge-prev"`, and its Escape with nothing to cancel `"escape"`: the window moves the
     * keyboard. */
    key(j) {
      _ = 0;
      const L = s.activeElement, A = L && L !== s.body && s.documentElement.contains(L) ? L : s.body;
      s.lastInput = "key";
      const M = T;
      if (!H.dispatch(A, "keydown", j)) return !0;
      if (!(A === s.body || s.documentElement.contains(A)) && j.key !== "Tab") return !1;
      const $ = j.key === "Enter" && !j.isComposing ? kc(A, !0) : null;
      if ($)
        return H.dispatch($, "submit", {}), !0;
      if (j.key === "Tab" && !j.ctrlKey && !j.metaKey && !j.altKey) return z(A, !!j.shiftKey);
      if (!j.repeat && !j.ctrlKey && !j.metaKey && !j.altKey && !j.isComposing && O(A, j.key)) return !0;
      if (j.key === "Escape" && !j.repeat && (r.tabs ?? "wrap") !== "wrap" && !bl(A) && T === M) return "escape";
      if (!bl(A) || A.props.disabled || A.props.readOnly) return !1;
      if ((j.ctrlKey || j.metaKey) && !j.altKey && !j.shiftKey && j.key.toLowerCase() === "a")
        return A.selectedAll = !0, !0;
      const S = (j.ctrlKey || j.metaKey) && !j.altKey && !j.shiftKey && j.key.toLowerCase() === "v", G = S ? s.perch?.pasteData?.() : null;
      if (S && !G) return !1;
      if (G && (!H.dispatch(A, "paste", { clipboardData: jm(G.files ?? [], G.text ?? "") }) || !G.text)) return !0;
      if (!G && (j.ctrlKey || j.metaKey)) return !1;
      const P = A.selectedAll;
      A.selectedAll = !1;
      const et = A.value, rt = j.key === "Backspace" || P && j.key === "Delete", ut = G ? A.tagName === "textarea" ? G.text : G.text.replace(/\r?\n/g, "") : [...j.key].length === 1 ? j.key : null, yt = rt ? P ? "" : et.slice(0, -1) : ut !== null ? (P ? "" : et) + ut : et;
      return yt === et ? !1 : (A.value = yt, H.dispatch(A, "input", { data: ut ?? j.key }), H.dispatch(A, "change", {}), A.props.value !== void 0 && delete A.edit, A.touch(), C(), !0);
    },
    /** Files dropped from outside on node `id` (absolute `paths`): a `drop` event whose `dataTransfer` holds them as
     * `File`s (`perch.droppedFiles`). */
    drop(j, L) {
      const A = s.perch?.droppedFiles?.(L) ?? [];
      A.length && H.dispatch(j, "drop", { dataTransfer: jm(A, "") });
    },
    /** The id of the innermost element whose last known box (measured, or recorded at a press) holds the window
     * point (`x`, `y`), or null. A press outside an overlay reaches the document before the element beneath it is
     * pressed (GPUI calls an outside listener first), so this is how the document's press names its target. */
    targetAt(j, L) {
      let A = null, M = 1 / 0;
      const q = s.perch?.bounds, W = (S) => (S.measured && typeof q == "function" && s.measureKey ? q(s.measureKey(S)) : null) ?? S.bounds, $ = (S) => {
        const G = W(S);
        G && G.width > 0 && G.height > 0 && j >= G.x && j < G.x + G.width && L >= G.y && L < G.y + G.height && G.width * G.height <= M && (A = S, M = G.width * G.height);
        for (const P of S.children ?? []) $(P);
      };
      return $(s.documentElement), A?.id ?? null;
    },
    /** The engine's box for node `id` (window coordinates, logical px), for `getBoundingClientRect`. */
    setBounds(j, L) {
      const A = J(j);
      A && (A.bounds = { x: L.x, y: L.y, width: L.width, height: L.height });
    },
    /** A click on a check box or radio button (`id`): the `click` event, then, unless the source prevented it, the
     * box ticked as a browser ticks it (a radio button only on), with `input` and `change` events. */
    toggle(j, L = 1) {
      const A = J(j);
      if (!A || A.props.disabled || !H.dispatch(j, "click", { button: 0, detail: L })) return;
      const M = A.props.type === "radio";
      if (M && A.checked) return;
      const q = [];
      if (A.checked = M ? !0 : !A.checked, M && A.props.name)
        for (const W of s.querySelectorAll('input[type="radio"]'))
          W !== A && W.checked && W.props.name === A.props.name && Sc(W) === Sc(A) && (W.checked = !1, q.push(W));
      H.dispatch(j, "input", {}), H.dispatch(j, "change", {}), A.props.checked !== void 0 && delete A.ticked;
      for (const W of q)
        W.props.checked !== void 0 && delete W.ticked, W.touch();
      A.touch(), C();
    },
    /** A left click as the engine reports one: press then release on the same node. */
    click(j, L = {}) {
      const A = { button: 0, buttons: 1, pointerType: "mouse", ...L };
      for (const M of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) H.dispatch(j, M, A);
    },
    /** The pointer entered (`on`) or left node `id` (one the description marks `track_hover`): its `:hover` state,
     * which a descendant's group variant reads. The element's own `hover:` styles are the engine's hover style. */
    /** Whether the pointer is over node `id`, as `hover` last said. */
    hovered: (j) => !!J(j)?.state.hover,
    hover(j, L) {
      const A = J(j);
      !A || A.state.hover === L || (A.state.hover = L, A.touchState(["hover"]), C());
    },
    focus(j) {
      const L = J(j);
      if (!L) return;
      const A = s.activeElement === L && L.state.focus;
      x(() => {
        const M = s.activeElement;
        M && M !== L && M !== s.body && H.dispatch(M, "blur"), s.focus(L), A || H.dispatch(L, "focus");
      }), s.dirty && C();
    },
    /** Moves the focus to the first (`"first"`) or last (`"last"`) tab stop, or back to the one the keyboard last left
     * (`"restore"`, else the first): how the window hands the keyboard to a screen. The stop shows its ring even when the
     * last input here was a press. Returns whether a stop was focused. */
    focusEdge(j) {
      const L = As(s, m), M = (j === "restore" && N ? L.find((q) => q.id === N) : null) ?? (j === "last" ? L.at(-1) : L[0]);
      return M ? (s.lastInput = "key", R(M), !0) : !1;
    },
    /** Where the focus is, for tests that probe: the key of the focused element (`data-testid`, else its parity name,
     * else `<tag>:<label>`; null for the body), the keys of the tab stops in order, and how many times the tree was
     * described. */
    focusReport() {
      const j = /* @__PURE__ */ new Map(), L = (q) => {
        if (q) {
          q.id && q.name && j.set(q.id, q.name);
          for (const W of q.children ?? []) L(W);
        }
      };
      L(m?.root);
      for (const q of m?.overlays ?? []) L(q);
      const A = (q) => q.props["data-testid"] ?? (typeof j.get(q.id) == "string" ? j.get(q.id) : null) ?? `${q.tagName}:${String(q.props["aria-label"] ?? q.textContent ?? "").trim().slice(0, 40)}`, M = s.activeElement;
      return { active: M && M !== s.body ? A(M) : null, order: As(s, m).map(A), describes: T };
    },
    /** The keyboard left the screen (a press on a terminal): its focused element loses the focus and gets `blur`, as
     * a page's field does when the focus moves out of it, so a field that ends on blur (a rename) ends. */
    blur() {
      const j = s.activeElement;
      !j || j === s.body || (N = j.id, x(() => {
        H.dispatch(j, "blur"), s.blur(j);
      }), C());
    },
    /** A press at node `id` that nothing prevented: the browser's default focuses the element pressed. Only an element
     * that listens for keys (`onKeyDown`) is focused, so a press elsewhere leaves the keyboard where it was; the focus
     * is not `:focus-visible`, as after a pointer press in a browser. */
    // ponytail: a browser focuses every focusable element pressed; here only one with its own key handler, so a
    // screen's ordinary buttons do not take the keyboard from a terminal.
    pressFocus(j) {
      let A = typeof j == "string" ? J(j) : j;
      for (; A && !(A instanceof Pt && typeof A.props.onKeyDown == "function" && Cp(A)); ) A = A.parentNode;
      const M = s.activeElement;
      M && M !== s.body && !M.state.pointerFocus && !bl(M) && (!A || A === M) && (M.state.pointerFocus = !0, M.touchState(["focus-visible"]), C()), !(!A || A === M) && (H.focus(A.id), A.state.pointerFocus = !0, A.touchState(["focus-visible"]), C());
    },
    /** The engine is drawing the latest description: the boxes measured in this frame's layout are the tree's.
     * Returns whether effects wait for that layout (`measured`); run them with `retry` once the frame is drawn. */
    drawing() {
      return k = y, s.retries.length > 0;
    },
    /** Runs the effects that waited for a fresh layout. */
    retry() {
      const j = s.retries.splice(0);
      for (const L of j) L();
    },
    /** Runs effects React has scheduled (the engine calls it after a frame). */
    flush: X,
    /** React was replaced since this tree was mounted (`fresh`): the tree is to be mounted again. */
    dead: () => !E(),
    update(j) {
      E() && (Ne.updateContainerSync(U.createElement(a, j ?? {}), V, null, null), Ne.flushSyncWork(), X());
    },
    unmount() {
      E() && (Ne.updateContainerSync(null, V, null, null), Ne.flushSyncWork(), Ne.flushPassiveEffects()), s.afterCommit = null, s.retries.length = 0, e.forgetBounds?.(g);
    }
  };
  return H;
}
//! `react-dom` for a screen on the native renderer: `createPortal` (into `document.body`, the overlay layer) and
//! `flushSync`. Nothing of the browser renderer.
const gi = (e) => Ne.flushSyncFromReconciler(e), _1 = { createPortal: Tr, flushSync: gi }, Ck = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  createPortal: Tr,
  default: _1,
  flushSync: gi
}, Symbol.toStringTag, { value: "Module" }));
function Fp(e) {
  var a, r, s = "";
  if (typeof e == "string" || typeof e == "number") s += e;
  else if (typeof e == "object") if (Array.isArray(e)) {
    var i = e.length;
    for (a = 0; a < i; a++) e[a] && (r = Fp(e[a])) && (s && (s += " "), s += r);
  } else for (r in e) e[r] && (s && (s += " "), s += r);
  return s;
}
function Wp() {
  for (var e, a, r = 0, s = "", i = arguments.length; r < i; r++) (e = arguments[r]) && (a = Fp(e)) && (s && (s += " "), s += a);
  return s;
}
const k1 = (e, a) => {
  const r = new Array(e.length + a.length);
  for (let s = 0; s < e.length; s++)
    r[s] = e[s];
  for (let s = 0; s < a.length; s++)
    r[e.length + s] = a[s];
  return r;
}, S1 = (e, a) => ({
  classGroupId: e,
  validator: a
}), Ip = (e = /* @__PURE__ */ new Map(), a = null, r) => ({
  nextPart: e,
  validators: a,
  classGroupId: r
}), oi = "-", Om = [], E1 = "arbitrary..", N1 = (e) => {
  const a = T1(e), {
    conflictingClassGroups: r,
    conflictingClassGroupModifiers: s
  } = e;
  return {
    getClassGroupId: (d) => {
      if (d.startsWith("[") && d.endsWith("]"))
        return z1(d);
      const u = d.split(oi), m = u[0] === "" && u.length > 1 ? 1 : 0;
      return Pp(u, m, a);
    },
    getConflictingClassGroupIds: (d, u) => {
      if (u) {
        const m = s[d], b = r[d];
        return m ? b ? k1(b, m) : m : b || Om;
      }
      return r[d] || Om;
    }
  };
}, Pp = (e, a, r) => {
  if (e.length - a === 0)
    return r.classGroupId;
  const i = e[a], c = r.nextPart.get(i);
  if (c) {
    const b = Pp(e, a + 1, c);
    if (b) return b;
  }
  const d = r.validators;
  if (d === null)
    return;
  const u = a === 0 ? e.join(oi) : e.slice(a).join(oi), m = d.length;
  for (let b = 0; b < m; b++) {
    const v = d[b];
    if (v.validator(u))
      return v.classGroupId;
  }
}, z1 = (e) => e.slice(1, -1).indexOf(":") === -1 ? void 0 : (() => {
  const a = e.slice(1, -1), r = a.indexOf(":"), s = a.slice(0, r);
  return s ? E1 + s : void 0;
})(), T1 = (e) => {
  const {
    theme: a,
    classGroups: r
  } = e;
  return C1(r, a);
}, C1 = (e, a) => {
  const r = Ip();
  for (const s in e) {
    const i = e[s];
    eu(i, r, s, a);
  }
  return r;
}, eu = (e, a, r, s) => {
  const i = e.length;
  for (let c = 0; c < i; c++) {
    const d = e[c];
    M1(d, a, r, s);
  }
}, M1 = (e, a, r, s) => {
  if (typeof e == "string") {
    j1(e, a, r);
    return;
  }
  if (typeof e == "function") {
    A1(e, a, r, s);
    return;
  }
  O1(e, a, r, s);
}, j1 = (e, a, r) => {
  const s = e === "" ? a : th(a, e);
  s.classGroupId = r;
}, A1 = (e, a, r, s) => {
  if (R1(e)) {
    eu(e(s), a, r, s);
    return;
  }
  a.validators === null && (a.validators = []), a.validators.push(S1(r, e));
}, O1 = (e, a, r, s) => {
  const i = Object.entries(e), c = i.length;
  for (let d = 0; d < c; d++) {
    const [u, m] = i[d];
    eu(m, th(a, u), r, s);
  }
}, th = (e, a) => {
  let r = e;
  const s = a.split(oi), i = s.length;
  for (let c = 0; c < i; c++) {
    const d = s[c];
    let u = r.nextPart.get(d);
    u || (u = Ip(), r.nextPart.set(d, u)), r = u;
  }
  return r;
}, R1 = (e) => "isThemeGetter" in e && e.isThemeGetter === !0, D1 = (e) => {
  if (e < 1)
    return {
      get: () => {
      },
      set: () => {
      }
    };
  let a = 0, r = /* @__PURE__ */ Object.create(null), s = /* @__PURE__ */ Object.create(null);
  const i = (c, d) => {
    r[c] = d, a++, a > e && (a = 0, s = r, r = /* @__PURE__ */ Object.create(null));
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
}, Ac = "!", Rm = ":", B1 = [], Dm = (e, a, r, s, i) => ({
  modifiers: e,
  hasImportantModifier: a,
  baseClassName: r,
  maybePostfixModifierPosition: s,
  isExternal: i
}), H1 = (e) => {
  const {
    prefix: a,
    experimentalParseClassName: r
  } = e;
  let s = (i) => {
    const c = [];
    let d = 0, u = 0, m = 0, b;
    const v = i.length;
    for (let T = 0; T < v; T++) {
      const C = i[T];
      if (d === 0 && u === 0) {
        if (C === Rm) {
          c.push(i.slice(m, T)), m = T + 1;
          continue;
        }
        if (C === "/") {
          b = T;
          continue;
        }
      }
      C === "[" ? d++ : C === "]" ? d-- : C === "(" ? u++ : C === ")" && u--;
    }
    const h = c.length === 0 ? i : i.slice(m);
    let g = h, y = !1;
    h.endsWith(Ac) ? (g = h.slice(0, -1), y = !0) : (
      /**
       * In Tailwind CSS v3 the important modifier was at the start of the base class name. This is still supported for legacy reasons.
       * @see https://github.com/dcastil/tailwind-merge/issues/513#issuecomment-2614029864
       */
      h.startsWith(Ac) && (g = h.slice(1), y = !0)
    );
    const k = b && b > m ? b - m : void 0;
    return Dm(c, y, g, k);
  };
  if (a) {
    const i = a + Rm, c = s;
    s = (d) => d.startsWith(i) ? c(d.slice(i.length)) : Dm(B1, !1, d, void 0, !0);
  }
  if (r) {
    const i = s;
    s = (c) => r({
      className: c,
      parseClassName: i
    });
  }
  return s;
}, U1 = (e) => {
  const a = /* @__PURE__ */ new Map();
  return e.orderSensitiveModifiers.forEach((r, s) => {
    a.set(r, 1e6 + s);
  }), (r) => {
    const s = [];
    let i = [];
    for (let c = 0; c < r.length; c++) {
      const d = r[c], u = d[0] === "[", m = a.has(d);
      u || m ? (i.length > 0 && (i.sort(), s.push(...i), i = []), s.push(d)) : i.push(d);
    }
    return i.length > 0 && (i.sort(), s.push(...i)), s;
  };
}, q1 = (e) => ({
  cache: D1(e.cacheSize),
  parseClassName: H1(e),
  sortModifiers: U1(e),
  postfixLookupClassGroupIds: L1(e),
  ...N1(e)
}), L1 = (e) => {
  const a = /* @__PURE__ */ Object.create(null), r = e.postfixLookupClassGroups;
  if (r)
    for (let s = 0; s < r.length; s++)
      a[r[s]] = !0;
  return a;
}, G1 = /\s+/, Y1 = (e, a) => {
  const {
    parseClassName: r,
    getClassGroupId: s,
    getConflictingClassGroupIds: i,
    sortModifiers: c,
    postfixLookupClassGroupIds: d
  } = a, u = [], m = e.trim().split(G1);
  let b = "";
  for (let v = m.length - 1; v >= 0; v -= 1) {
    const h = m[v], {
      isExternal: g,
      modifiers: y,
      hasImportantModifier: k,
      baseClassName: T,
      maybePostfixModifierPosition: C
    } = r(h);
    if (g) {
      b = h + (b.length > 0 ? " " + b : b);
      continue;
    }
    let Y = !!C, E;
    if (Y) {
      const _ = T.substring(0, C);
      E = s(_);
      const x = E && d[E] ? s(T) : void 0;
      x && x !== E && (E = x, Y = !1);
    } else
      E = s(T);
    if (!E) {
      if (!Y) {
        b = h + (b.length > 0 ? " " + b : b);
        continue;
      }
      if (E = s(T), !E) {
        b = h + (b.length > 0 ? " " + b : b);
        continue;
      }
      Y = !1;
    }
    const X = y.length === 0 ? "" : y.length === 1 ? y[0] : c(y).join(":"), K = k ? X + Ac : X, V = K + E;
    if (u.indexOf(V) > -1)
      continue;
    u.push(V);
    const J = i(E, Y);
    for (let _ = 0; _ < J.length; ++_) {
      const x = J[_];
      u.push(K + x);
    }
    b = h + (b.length > 0 ? " " + b : b);
  }
  return b;
}, K1 = (...e) => {
  let a = 0, r, s, i = "";
  for (; a < e.length; )
    (r = e[a++]) && (s = eh(r)) && (i && (i += " "), i += s);
  return i;
}, eh = (e) => {
  if (typeof e == "string")
    return e;
  let a, r = "";
  for (let s = 0; s < e.length; s++)
    e[s] && (a = eh(e[s])) && (r && (r += " "), r += a);
  return r;
}, V1 = (e, ...a) => {
  let r, s, i, c;
  const d = (m) => {
    const b = a.reduce((v, h) => h(v), e());
    return r = q1(b), s = r.cache.get, i = r.cache.set, c = u, u(m);
  }, u = (m) => {
    const b = s(m);
    if (b)
      return b;
    const v = Y1(m, r);
    return i(m, v), v;
  };
  return c = d, (...m) => c(K1(...m));
}, Q1 = [], ie = (e) => {
  const a = (r) => r[e] || Q1;
  return a.isThemeGetter = !0, a.themeKey = e, a;
}, nh = /^\[(?:(\w[\w-]*):)?(.+)\]$/i, ah = /^\((?:(\w[\w-]*):)?(.+)\)$/i, X1 = /^\d+(?:\.\d+)?\/\d+(?:\.\d+)?$/, Z1 = /^(\d+(\.\d+)?)?(xs|sm|md|lg|xl)$/, J1 = /\d+(%|px|r?em|[sdl]?v([hwib]|min|max)|pt|pc|in|cm|mm|cap|ch|ex|r?lh|cq(w|h|i|b|min|max))|\b(calc|min|max|clamp)\(.+\)|^0$/, $1 = /^(rgba?|hsla?|hwb|(ok)?(lab|lch)|color-mix|color|light-dark)\(.+\)$/, F1 = /^(inset_)?-?((\d+)?\.?(\d+)[a-z]+|0)_-?((\d+)?\.?(\d+)[a-z]+|0)/, W1 = /^(url|image|image-set|cross-fade|element|(repeating-)?(linear|radial|conic)-gradient)\(.+\)$/, ca = (e) => X1.test(e), St = (e) => !!e && !Number.isNaN(Number(e)), xn = (e) => !!e && Number.isInteger(Number(e)), oc = (e) => e.endsWith("%") && St(e.slice(0, -1)), Ln = (e) => Z1.test(e), lh = () => !0, I1 = (e) => (
  // `colorFunctionRegex` check is necessary because color functions can have percentages in them which which would be incorrectly classified as lengths.
  // For example, `hsl(0 0% 0%)` would be classified as a length without this check.
  // I could also use lookbehind assertion in `lengthUnitRegex` but that isn't supported widely enough.
  J1.test(e) && !$1.test(e)
), nu = () => !1, P1 = (e) => F1.test(e), ty = (e) => W1.test(e), ey = (e) => !ot(e) && !dt(e), ny = (e) => e.startsWith("@container") && (e[10] === "/" && e[11] !== void 0 || e[11] === "s" && e[16] !== void 0 && e.startsWith("-size/", 10) || e[11] === "n" && e[18] !== void 0 && e.startsWith("-normal/", 10)), ay = (e) => ga(e, ih, nu), ot = (e) => nh.test(e), Ra = (e) => ga(e, oh, I1), Bm = (e) => ga(e, dy, St), ly = (e) => ga(e, uh, lh), ry = (e) => ga(e, ch, nu), Hm = (e) => ga(e, rh, nu), sy = (e) => ga(e, sh, ty), Bs = (e) => ga(e, dh, P1), dt = (e) => ah.test(e), or = (e) => Ha(e, oh), iy = (e) => Ha(e, ch), Um = (e) => Ha(e, rh), oy = (e) => Ha(e, ih), cy = (e) => Ha(e, sh), Hs = (e) => Ha(e, dh, !0), uy = (e) => Ha(e, uh, !0), ga = (e, a, r) => {
  const s = nh.exec(e);
  return s ? s[1] ? a(s[1]) : r(s[2]) : !1;
}, Ha = (e, a, r = !1) => {
  const s = ah.exec(e);
  return s ? s[1] ? a(s[1]) : r : !1;
}, rh = (e) => e === "position" || e === "percentage", sh = (e) => e === "image" || e === "url", ih = (e) => e === "length" || e === "size" || e === "bg-size", oh = (e) => e === "length", dy = (e) => e === "number", ch = (e) => e === "family-name", uh = (e) => e === "number" || e === "weight", dh = (e) => e === "shadow", fy = () => {
  const e = ie("color"), a = ie("font"), r = ie("text"), s = ie("font-weight"), i = ie("tracking"), c = ie("leading"), d = ie("breakpoint"), u = ie("container"), m = ie("spacing"), b = ie("radius"), v = ie("shadow"), h = ie("inset-shadow"), g = ie("text-shadow"), y = ie("drop-shadow"), k = ie("blur"), T = ie("perspective"), C = ie("aspect"), Y = ie("ease"), E = ie("animate"), X = () => ["auto", "avoid", "all", "avoid-page", "page", "left", "right", "column"], K = () => [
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
  ], V = () => [...K(), dt, ot], J = () => ["auto", "hidden", "clip", "visible", "scroll"], _ = () => ["auto", "contain", "none"], x = () => [dt, ot, m], N = () => [ca, "full", "auto", ...x()], R = () => [xn, "none", "subgrid", dt, ot], z = () => ["auto", {
    span: ["full", xn, dt, ot]
  }, xn, dt, ot], O = () => [xn, "auto", dt, ot], H = () => ["auto", "min", "max", "fr", dt, ot], j = () => ["start", "end", "center", "between", "around", "evenly", "stretch", "baseline", "center-safe", "end-safe"], L = () => ["start", "end", "center", "stretch", "center-safe", "end-safe"], A = () => ["auto", ...x()], M = () => [ca, "auto", "full", "dvw", "dvh", "lvw", "lvh", "svw", "svh", "min", "max", "fit", ...x()], q = () => [u, ca, "screen", "full", "dvw", "lvw", "svw", "min", "max", "fit", ...x()], W = () => [ca, "screen", "full", "lh", "dvh", "lvh", "svh", "min", "max", "fit", ...x()], $ = () => [e, dt, ot], S = () => [...K(), Um, Hm, {
    position: [dt, ot]
  }], G = () => ["no-repeat", {
    repeat: ["", "x", "y", "space", "round"]
  }], P = () => ["auto", "cover", "contain", oy, ay, {
    size: [dt, ot]
  }], et = () => [oc, or, Ra], rt = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    "full",
    b,
    dt,
    ot
  ], ut = () => ["", St, or, Ra], yt = () => ["solid", "dashed", "dotted", "double"], Jt = () => ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"], vt = () => [St, oc, Um, Hm], Ie = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    k,
    dt,
    ot
  ], fn = () => ["none", St, dt, ot], ze = () => ["none", St, dt, ot], Te = () => [St, dt, ot], Pe = () => [ca, "full", ...x()];
  return {
    cacheSize: 500,
    theme: {
      animate: ["spin", "ping", "pulse", "bounce"],
      aspect: ["video"],
      blur: [Ln],
      breakpoint: [Ln],
      color: [lh],
      container: [Ln],
      "drop-shadow": [Ln],
      ease: ["in", "out", "in-out"],
      font: [ey],
      "font-weight": ["thin", "extralight", "light", "normal", "medium", "semibold", "bold", "extrabold", "black"],
      "inset-shadow": [Ln],
      leading: ["none", "tight", "snug", "normal", "relaxed", "loose"],
      perspective: ["dramatic", "near", "normal", "midrange", "distant", "none"],
      radius: [Ln],
      shadow: [Ln],
      spacing: ["px", St],
      text: [Ln],
      "text-shadow": [Ln],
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
        aspect: ["auto", "square", ca, ot, dt, C]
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
        "@container": ["", "normal", "size", dt, ot]
      }],
      /**
       * Container Name
       * @see https://tailwindcss.com/docs/responsive-design#named-containers
       */
      "container-named": [ny],
      /**
       * Columns
       * @see https://tailwindcss.com/docs/columns
       */
      columns: [{
        columns: [St, "auto", ot, dt, u]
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
        object: V()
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
        inset: N()
      }],
      /**
       * Inset Inline
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       */
      "inset-x": [{
        "inset-x": N()
      }],
      /**
       * Inset Block
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       */
      "inset-y": [{
        "inset-y": N()
      }],
      /**
       * Inset Inline Start
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       * @todo class group will be renamed to `inset-s` in next major release
       */
      start: [{
        "inset-s": N(),
        /**
         * @deprecated since Tailwind CSS v4.2.0 in favor of `inset-s-*` utilities.
         * @see https://github.com/tailwindlabs/tailwindcss/pull/19613
         */
        start: N()
      }],
      /**
       * Inset Inline End
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       * @todo class group will be renamed to `inset-e` in next major release
       */
      end: [{
        "inset-e": N(),
        /**
         * @deprecated since Tailwind CSS v4.2.0 in favor of `inset-e-*` utilities.
         * @see https://github.com/tailwindlabs/tailwindcss/pull/19613
         */
        end: N()
      }],
      /**
       * Inset Block Start
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       */
      "inset-bs": [{
        "inset-bs": N()
      }],
      /**
       * Inset Block End
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       */
      "inset-be": [{
        "inset-be": N()
      }],
      /**
       * Top
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       */
      top: [{
        top: N()
      }],
      /**
       * Right
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       */
      right: [{
        right: N()
      }],
      /**
       * Bottom
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       */
      bottom: [{
        bottom: N()
      }],
      /**
       * Left
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       */
      left: [{
        left: N()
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
        z: [xn, "auto", dt, ot]
      }],
      // ------------------------
      // --- Flexbox and Grid ---
      // ------------------------
      /**
       * Flex Basis
       * @see https://tailwindcss.com/docs/flex-basis
       */
      basis: [{
        basis: [ca, "full", "auto", u, ...x()]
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
        flex: [St, ca, "auto", "initial", "none", ot]
      }],
      /**
       * Flex Grow
       * @see https://tailwindcss.com/docs/flex-grow
       */
      grow: [{
        grow: ["", St, dt, ot]
      }],
      /**
       * Flex Shrink
       * @see https://tailwindcss.com/docs/flex-shrink
       */
      shrink: [{
        shrink: ["", St, dt, ot]
      }],
      /**
       * Order
       * @see https://tailwindcss.com/docs/order
       */
      order: [{
        order: [xn, "first", "last", "none", dt, ot]
      }],
      /**
       * Grid Template Columns
       * @see https://tailwindcss.com/docs/grid-template-columns
       */
      "grid-cols": [{
        "grid-cols": R()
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
        "grid-rows": R()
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
        gap: x()
      }],
      /**
       * Gap X
       * @see https://tailwindcss.com/docs/gap
       */
      "gap-x": [{
        "gap-x": x()
      }],
      /**
       * Gap Y
       * @see https://tailwindcss.com/docs/gap
       */
      "gap-y": [{
        "gap-y": x()
      }],
      /**
       * Justify Content
       * @see https://tailwindcss.com/docs/justify-content
       */
      "justify-content": [{
        justify: [...j(), "normal"]
      }],
      /**
       * Justify Items
       * @see https://tailwindcss.com/docs/justify-items
       */
      "justify-items": [{
        "justify-items": [...L(), "normal"]
      }],
      /**
       * Justify Self
       * @see https://tailwindcss.com/docs/justify-self
       */
      "justify-self": [{
        "justify-self": ["auto", ...L()]
      }],
      /**
       * Align Content
       * @see https://tailwindcss.com/docs/align-content
       */
      "align-content": [{
        content: ["normal", ...j()]
      }],
      /**
       * Align Items
       * @see https://tailwindcss.com/docs/align-items
       */
      "align-items": [{
        items: [...L(), {
          baseline: ["", "last"]
        }]
      }],
      /**
       * Align Self
       * @see https://tailwindcss.com/docs/align-self
       */
      "align-self": [{
        self: ["auto", ...L(), {
          baseline: ["", "last"]
        }]
      }],
      /**
       * Place Content
       * @see https://tailwindcss.com/docs/place-content
       */
      "place-content": [{
        "place-content": j()
      }],
      /**
       * Place Items
       * @see https://tailwindcss.com/docs/place-items
       */
      "place-items": [{
        "place-items": [...L(), "baseline"]
      }],
      /**
       * Place Self
       * @see https://tailwindcss.com/docs/place-self
       */
      "place-self": [{
        "place-self": ["auto", ...L()]
      }],
      // Spacing
      /**
       * Padding
       * @see https://tailwindcss.com/docs/padding
       */
      p: [{
        p: x()
      }],
      /**
       * Padding Inline
       * @see https://tailwindcss.com/docs/padding
       */
      px: [{
        px: x()
      }],
      /**
       * Padding Block
       * @see https://tailwindcss.com/docs/padding
       */
      py: [{
        py: x()
      }],
      /**
       * Padding Inline Start
       * @see https://tailwindcss.com/docs/padding
       */
      ps: [{
        ps: x()
      }],
      /**
       * Padding Inline End
       * @see https://tailwindcss.com/docs/padding
       */
      pe: [{
        pe: x()
      }],
      /**
       * Padding Block Start
       * @see https://tailwindcss.com/docs/padding
       */
      pbs: [{
        pbs: x()
      }],
      /**
       * Padding Block End
       * @see https://tailwindcss.com/docs/padding
       */
      pbe: [{
        pbe: x()
      }],
      /**
       * Padding Top
       * @see https://tailwindcss.com/docs/padding
       */
      pt: [{
        pt: x()
      }],
      /**
       * Padding Right
       * @see https://tailwindcss.com/docs/padding
       */
      pr: [{
        pr: x()
      }],
      /**
       * Padding Bottom
       * @see https://tailwindcss.com/docs/padding
       */
      pb: [{
        pb: x()
      }],
      /**
       * Padding Left
       * @see https://tailwindcss.com/docs/padding
       */
      pl: [{
        pl: x()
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
        "space-x": x()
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
        "space-y": x()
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
        size: M()
      }],
      /**
       * Inline Size
       * @see https://tailwindcss.com/docs/inline-size
       */
      "inline-size": [{
        inline: ["auto", ...q()]
      }],
      /**
       * Min-Inline Size
       * @see https://tailwindcss.com/docs/min-inline-size
       */
      "min-inline-size": [{
        "min-inline": ["auto", ...q()]
      }],
      /**
       * Max-Inline Size
       * @see https://tailwindcss.com/docs/max-inline-size
       */
      "max-inline-size": [{
        "max-inline": ["none", ...q()]
      }],
      /**
       * Block Size
       * @see https://tailwindcss.com/docs/block-size
       */
      "block-size": [{
        block: ["auto", ...W()]
      }],
      /**
       * Min-Block Size
       * @see https://tailwindcss.com/docs/min-block-size
       */
      "min-block-size": [{
        "min-block": ["auto", ...W()]
      }],
      /**
       * Max-Block Size
       * @see https://tailwindcss.com/docs/max-block-size
       */
      "max-block-size": [{
        "max-block": ["none", ...W()]
      }],
      /**
       * Width
       * @see https://tailwindcss.com/docs/width
       */
      w: [{
        w: [u, "screen", ...M()]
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
          ...M()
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
          ...M()
        ]
      }],
      /**
       * Height
       * @see https://tailwindcss.com/docs/height
       */
      h: [{
        h: ["screen", "lh", ...M()]
      }],
      /**
       * Min-Height
       * @see https://tailwindcss.com/docs/min-height
       */
      "min-h": [{
        "min-h": ["screen", "lh", "none", ...M()]
      }],
      /**
       * Max-Height
       * @see https://tailwindcss.com/docs/max-height
       */
      "max-h": [{
        "max-h": ["screen", "lh", "none", ...M()]
      }],
      // ------------------
      // --- Typography ---
      // ------------------
      /**
       * Font Size
       * @see https://tailwindcss.com/docs/font-size
       */
      "font-size": [{
        text: ["base", r, or, Ra]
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
        font: [s, uy, ly]
      }],
      /**
       * Font Stretch
       * @see https://tailwindcss.com/docs/font-stretch
       */
      "font-stretch": [{
        "font-stretch": ["ultra-condensed", "extra-condensed", "condensed", "semi-condensed", "normal", "semi-expanded", "expanded", "extra-expanded", "ultra-expanded", oc, ot]
      }],
      /**
       * Font Family
       * @see https://tailwindcss.com/docs/font-family
       */
      "font-family": [{
        font: [iy, ry, a]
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
        tracking: [i, dt, ot]
      }],
      /**
       * Line Clamp
       * @see https://tailwindcss.com/docs/line-clamp
       */
      "line-clamp": [{
        "line-clamp": [St, "none", dt, Bm]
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
          ...x()
        ]
      }],
      /**
       * List Style Image
       * @see https://tailwindcss.com/docs/list-style-image
       */
      "list-image": [{
        "list-image": ["none", dt, ot]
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
        list: ["disc", "decimal", "none", dt, ot]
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
        placeholder: $()
      }],
      /**
       * Text Color
       * @see https://tailwindcss.com/docs/text-color
       */
      "text-color": [{
        text: $()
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
        decoration: [...yt(), "wavy"]
      }],
      /**
       * Text Decoration Thickness
       * @see https://tailwindcss.com/docs/text-decoration-thickness
       */
      "text-decoration-thickness": [{
        decoration: [St, "from-font", "auto", dt, Ra]
      }],
      /**
       * Text Decoration Color
       * @see https://tailwindcss.com/docs/text-decoration-color
       */
      "text-decoration-color": [{
        decoration: $()
      }],
      /**
       * Text Underline Offset
       * @see https://tailwindcss.com/docs/text-underline-offset
       */
      "underline-offset": [{
        "underline-offset": [St, "auto", dt, ot]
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
        indent: x()
      }],
      /**
       * Tab Size
       * @see https://tailwindcss.com/docs/tab-size
       */
      "tab-size": [{
        tab: [xn, dt, ot]
      }],
      /**
       * Vertical Alignment
       * @see https://tailwindcss.com/docs/vertical-align
       */
      "vertical-align": [{
        align: ["baseline", "top", "middle", "bottom", "text-top", "text-bottom", "sub", "super", dt, ot]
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
        content: ["none", dt, ot]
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
        bg: S()
      }],
      /**
       * Background Repeat
       * @see https://tailwindcss.com/docs/background-repeat
       */
      "bg-repeat": [{
        bg: G()
      }],
      /**
       * Background Size
       * @see https://tailwindcss.com/docs/background-size
       */
      "bg-size": [{
        bg: P()
      }],
      /**
       * Background Image
       * @see https://tailwindcss.com/docs/background-image
       */
      "bg-image": [{
        bg: ["none", {
          linear: [{
            to: ["t", "tr", "r", "br", "b", "bl", "l", "tl"]
          }, xn, dt, ot],
          radial: ["", dt, ot],
          conic: ["", xn, dt, ot]
        }, cy, sy]
      }],
      /**
       * Background Color
       * @see https://tailwindcss.com/docs/background-color
       */
      "bg-color": [{
        bg: $()
      }],
      /**
       * Gradient Color Stops From Position
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-from-pos": [{
        from: et()
      }],
      /**
       * Gradient Color Stops Via Position
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-via-pos": [{
        via: et()
      }],
      /**
       * Gradient Color Stops To Position
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-to-pos": [{
        to: et()
      }],
      /**
       * Gradient Color Stops From
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-from": [{
        from: $()
      }],
      /**
       * Gradient Color Stops Via
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-via": [{
        via: $()
      }],
      /**
       * Gradient Color Stops To
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-to": [{
        to: $()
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
        border: ut()
      }],
      /**
       * Border Width Inline
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-x": [{
        "border-x": ut()
      }],
      /**
       * Border Width Block
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-y": [{
        "border-y": ut()
      }],
      /**
       * Border Width Inline Start
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-s": [{
        "border-s": ut()
      }],
      /**
       * Border Width Inline End
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-e": [{
        "border-e": ut()
      }],
      /**
       * Border Width Block Start
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-bs": [{
        "border-bs": ut()
      }],
      /**
       * Border Width Block End
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-be": [{
        "border-be": ut()
      }],
      /**
       * Border Width Top
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-t": [{
        "border-t": ut()
      }],
      /**
       * Border Width Right
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-r": [{
        "border-r": ut()
      }],
      /**
       * Border Width Bottom
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-b": [{
        "border-b": ut()
      }],
      /**
       * Border Width Left
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-l": [{
        "border-l": ut()
      }],
      /**
       * Divide Width X
       * @see https://tailwindcss.com/docs/border-width#between-children
       */
      "divide-x": [{
        "divide-x": ut()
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
        "divide-y": ut()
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
        border: [...yt(), "hidden", "none"]
      }],
      /**
       * Divide Style
       * @see https://tailwindcss.com/docs/border-style#setting-the-divider-style
       */
      "divide-style": [{
        divide: [...yt(), "hidden", "none"]
      }],
      /**
       * Border Color
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color": [{
        border: $()
      }],
      /**
       * Border Color Inline
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-x": [{
        "border-x": $()
      }],
      /**
       * Border Color Block
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-y": [{
        "border-y": $()
      }],
      /**
       * Border Color Inline Start
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-s": [{
        "border-s": $()
      }],
      /**
       * Border Color Inline End
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-e": [{
        "border-e": $()
      }],
      /**
       * Border Color Block Start
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-bs": [{
        "border-bs": $()
      }],
      /**
       * Border Color Block End
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-be": [{
        "border-be": $()
      }],
      /**
       * Border Color Top
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-t": [{
        "border-t": $()
      }],
      /**
       * Border Color Right
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-r": [{
        "border-r": $()
      }],
      /**
       * Border Color Bottom
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-b": [{
        "border-b": $()
      }],
      /**
       * Border Color Left
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-l": [{
        "border-l": $()
      }],
      /**
       * Divide Color
       * @see https://tailwindcss.com/docs/divide-color
       */
      "divide-color": [{
        divide: $()
      }],
      /**
       * Outline Style
       * @see https://tailwindcss.com/docs/outline-style
       */
      "outline-style": [{
        outline: [...yt(), "none", "hidden"]
      }],
      /**
       * Outline Offset
       * @see https://tailwindcss.com/docs/outline-offset
       */
      "outline-offset": [{
        "outline-offset": [St, dt, ot]
      }],
      /**
       * Outline Width
       * @see https://tailwindcss.com/docs/outline-width
       */
      "outline-w": [{
        outline: ["", St, or, Ra]
      }],
      /**
       * Outline Color
       * @see https://tailwindcss.com/docs/outline-color
       */
      "outline-color": [{
        outline: $()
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
          Hs,
          Bs
        ]
      }],
      /**
       * Box Shadow Color
       * @see https://tailwindcss.com/docs/box-shadow#setting-the-shadow-color
       */
      "shadow-color": [{
        shadow: $()
      }],
      /**
       * Inset Box Shadow
       * @see https://tailwindcss.com/docs/box-shadow#adding-an-inset-shadow
       */
      "inset-shadow": [{
        "inset-shadow": ["none", h, Hs, Bs]
      }],
      /**
       * Inset Box Shadow Color
       * @see https://tailwindcss.com/docs/box-shadow#setting-the-inset-shadow-color
       */
      "inset-shadow-color": [{
        "inset-shadow": $()
      }],
      /**
       * Ring Width
       * @see https://tailwindcss.com/docs/box-shadow#adding-a-ring
       */
      "ring-w": [{
        ring: ut()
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
        ring: $()
      }],
      /**
       * Ring Offset Width
       * @see https://v3.tailwindcss.com/docs/ring-offset-width
       * @deprecated since Tailwind CSS v4.0.0
       * @see https://github.com/tailwindlabs/tailwindcss/blob/v4.0.0/packages/tailwindcss/src/utilities.ts#L4158
       */
      "ring-offset-w": [{
        "ring-offset": [St, Ra]
      }],
      /**
       * Ring Offset Color
       * @see https://v3.tailwindcss.com/docs/ring-offset-color
       * @deprecated since Tailwind CSS v4.0.0
       * @see https://github.com/tailwindlabs/tailwindcss/blob/v4.0.0/packages/tailwindcss/src/utilities.ts#L4158
       */
      "ring-offset-color": [{
        "ring-offset": $()
      }],
      /**
       * Inset Ring Width
       * @see https://tailwindcss.com/docs/box-shadow#adding-an-inset-ring
       */
      "inset-ring-w": [{
        "inset-ring": ut()
      }],
      /**
       * Inset Ring Color
       * @see https://tailwindcss.com/docs/box-shadow#setting-the-inset-ring-color
       */
      "inset-ring-color": [{
        "inset-ring": $()
      }],
      /**
       * Text Shadow
       * @see https://tailwindcss.com/docs/text-shadow
       */
      "text-shadow": [{
        "text-shadow": ["none", g, Hs, Bs]
      }],
      /**
       * Text Shadow Color
       * @see https://tailwindcss.com/docs/text-shadow#setting-the-shadow-color
       */
      "text-shadow-color": [{
        "text-shadow": $()
      }],
      /**
       * Opacity
       * @see https://tailwindcss.com/docs/opacity
       */
      opacity: [{
        opacity: [St, dt, ot]
      }],
      /**
       * Mix Blend Mode
       * @see https://tailwindcss.com/docs/mix-blend-mode
       */
      "mix-blend": [{
        "mix-blend": [...Jt(), "plus-darker", "plus-lighter"]
      }],
      /**
       * Background Blend Mode
       * @see https://tailwindcss.com/docs/background-blend-mode
       */
      "bg-blend": [{
        "bg-blend": Jt()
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
        "mask-linear-from": vt()
      }],
      "mask-image-linear-to-pos": [{
        "mask-linear-to": vt()
      }],
      "mask-image-linear-from-color": [{
        "mask-linear-from": $()
      }],
      "mask-image-linear-to-color": [{
        "mask-linear-to": $()
      }],
      "mask-image-t-from-pos": [{
        "mask-t-from": vt()
      }],
      "mask-image-t-to-pos": [{
        "mask-t-to": vt()
      }],
      "mask-image-t-from-color": [{
        "mask-t-from": $()
      }],
      "mask-image-t-to-color": [{
        "mask-t-to": $()
      }],
      "mask-image-r-from-pos": [{
        "mask-r-from": vt()
      }],
      "mask-image-r-to-pos": [{
        "mask-r-to": vt()
      }],
      "mask-image-r-from-color": [{
        "mask-r-from": $()
      }],
      "mask-image-r-to-color": [{
        "mask-r-to": $()
      }],
      "mask-image-b-from-pos": [{
        "mask-b-from": vt()
      }],
      "mask-image-b-to-pos": [{
        "mask-b-to": vt()
      }],
      "mask-image-b-from-color": [{
        "mask-b-from": $()
      }],
      "mask-image-b-to-color": [{
        "mask-b-to": $()
      }],
      "mask-image-l-from-pos": [{
        "mask-l-from": vt()
      }],
      "mask-image-l-to-pos": [{
        "mask-l-to": vt()
      }],
      "mask-image-l-from-color": [{
        "mask-l-from": $()
      }],
      "mask-image-l-to-color": [{
        "mask-l-to": $()
      }],
      "mask-image-x-from-pos": [{
        "mask-x-from": vt()
      }],
      "mask-image-x-to-pos": [{
        "mask-x-to": vt()
      }],
      "mask-image-x-from-color": [{
        "mask-x-from": $()
      }],
      "mask-image-x-to-color": [{
        "mask-x-to": $()
      }],
      "mask-image-y-from-pos": [{
        "mask-y-from": vt()
      }],
      "mask-image-y-to-pos": [{
        "mask-y-to": vt()
      }],
      "mask-image-y-from-color": [{
        "mask-y-from": $()
      }],
      "mask-image-y-to-color": [{
        "mask-y-to": $()
      }],
      "mask-image-radial": [{
        "mask-radial": [dt, ot]
      }],
      "mask-image-radial-from-pos": [{
        "mask-radial-from": vt()
      }],
      "mask-image-radial-to-pos": [{
        "mask-radial-to": vt()
      }],
      "mask-image-radial-from-color": [{
        "mask-radial-from": $()
      }],
      "mask-image-radial-to-color": [{
        "mask-radial-to": $()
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
        "mask-conic": [St]
      }],
      "mask-image-conic-from-pos": [{
        "mask-conic-from": vt()
      }],
      "mask-image-conic-to-pos": [{
        "mask-conic-to": vt()
      }],
      "mask-image-conic-from-color": [{
        "mask-conic-from": $()
      }],
      "mask-image-conic-to-color": [{
        "mask-conic-to": $()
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
        mask: S()
      }],
      /**
       * Mask Repeat
       * @see https://tailwindcss.com/docs/mask-repeat
       */
      "mask-repeat": [{
        mask: G()
      }],
      /**
       * Mask Size
       * @see https://tailwindcss.com/docs/mask-size
       */
      "mask-size": [{
        mask: P()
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
        mask: ["none", dt, ot]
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
          dt,
          ot
        ]
      }],
      /**
       * Blur
       * @see https://tailwindcss.com/docs/blur
       */
      blur: [{
        blur: Ie()
      }],
      /**
       * Brightness
       * @see https://tailwindcss.com/docs/brightness
       */
      brightness: [{
        brightness: [St, dt, ot]
      }],
      /**
       * Contrast
       * @see https://tailwindcss.com/docs/contrast
       */
      contrast: [{
        contrast: [St, dt, ot]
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
          y,
          Hs,
          Bs
        ]
      }],
      /**
       * Drop Shadow Color
       * @see https://tailwindcss.com/docs/filter-drop-shadow#setting-the-shadow-color
       */
      "drop-shadow-color": [{
        "drop-shadow": $()
      }],
      /**
       * Grayscale
       * @see https://tailwindcss.com/docs/grayscale
       */
      grayscale: [{
        grayscale: ["", St, dt, ot]
      }],
      /**
       * Hue Rotate
       * @see https://tailwindcss.com/docs/hue-rotate
       */
      "hue-rotate": [{
        "hue-rotate": [St, dt, ot]
      }],
      /**
       * Invert
       * @see https://tailwindcss.com/docs/invert
       */
      invert: [{
        invert: ["", St, dt, ot]
      }],
      /**
       * Saturate
       * @see https://tailwindcss.com/docs/saturate
       */
      saturate: [{
        saturate: [St, dt, ot]
      }],
      /**
       * Sepia
       * @see https://tailwindcss.com/docs/sepia
       */
      sepia: [{
        sepia: ["", St, dt, ot]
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
          dt,
          ot
        ]
      }],
      /**
       * Backdrop Blur
       * @see https://tailwindcss.com/docs/backdrop-blur
       */
      "backdrop-blur": [{
        "backdrop-blur": Ie()
      }],
      /**
       * Backdrop Brightness
       * @see https://tailwindcss.com/docs/backdrop-brightness
       */
      "backdrop-brightness": [{
        "backdrop-brightness": [St, dt, ot]
      }],
      /**
       * Backdrop Contrast
       * @see https://tailwindcss.com/docs/backdrop-contrast
       */
      "backdrop-contrast": [{
        "backdrop-contrast": [St, dt, ot]
      }],
      /**
       * Backdrop Grayscale
       * @see https://tailwindcss.com/docs/backdrop-grayscale
       */
      "backdrop-grayscale": [{
        "backdrop-grayscale": ["", St, dt, ot]
      }],
      /**
       * Backdrop Hue Rotate
       * @see https://tailwindcss.com/docs/backdrop-hue-rotate
       */
      "backdrop-hue-rotate": [{
        "backdrop-hue-rotate": [St, dt, ot]
      }],
      /**
       * Backdrop Invert
       * @see https://tailwindcss.com/docs/backdrop-invert
       */
      "backdrop-invert": [{
        "backdrop-invert": ["", St, dt, ot]
      }],
      /**
       * Backdrop Opacity
       * @see https://tailwindcss.com/docs/backdrop-opacity
       */
      "backdrop-opacity": [{
        "backdrop-opacity": [St, dt, ot]
      }],
      /**
       * Backdrop Saturate
       * @see https://tailwindcss.com/docs/backdrop-saturate
       */
      "backdrop-saturate": [{
        "backdrop-saturate": [St, dt, ot]
      }],
      /**
       * Backdrop Sepia
       * @see https://tailwindcss.com/docs/backdrop-sepia
       */
      "backdrop-sepia": [{
        "backdrop-sepia": ["", St, dt, ot]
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
        "border-spacing": x()
      }],
      /**
       * Border Spacing X
       * @see https://tailwindcss.com/docs/border-spacing
       */
      "border-spacing-x": [{
        "border-spacing-x": x()
      }],
      /**
       * Border Spacing Y
       * @see https://tailwindcss.com/docs/border-spacing
       */
      "border-spacing-y": [{
        "border-spacing-y": x()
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
        transition: ["", "all", "colors", "opacity", "shadow", "transform", "none", dt, ot]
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
        duration: [St, "initial", dt, ot]
      }],
      /**
       * Transition Timing Function
       * @see https://tailwindcss.com/docs/transition-timing-function
       */
      ease: [{
        ease: ["linear", "initial", Y, dt, ot]
      }],
      /**
       * Transition Delay
       * @see https://tailwindcss.com/docs/transition-delay
       */
      delay: [{
        delay: [St, dt, ot]
      }],
      /**
       * Animation
       * @see https://tailwindcss.com/docs/animation
       */
      animate: [{
        animate: ["none", E, dt, ot]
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
        perspective: [T, dt, ot]
      }],
      /**
       * Perspective Origin
       * @see https://tailwindcss.com/docs/perspective-origin
       */
      "perspective-origin": [{
        "perspective-origin": V()
      }],
      /**
       * Rotate
       * @see https://tailwindcss.com/docs/rotate
       */
      rotate: [{
        rotate: fn()
      }],
      /**
       * Rotate X
       * @see https://tailwindcss.com/docs/rotate
       */
      "rotate-x": [{
        "rotate-x": fn()
      }],
      /**
       * Rotate Y
       * @see https://tailwindcss.com/docs/rotate
       */
      "rotate-y": [{
        "rotate-y": fn()
      }],
      /**
       * Rotate Z
       * @see https://tailwindcss.com/docs/rotate
       */
      "rotate-z": [{
        "rotate-z": fn()
      }],
      /**
       * Scale
       * @see https://tailwindcss.com/docs/scale
       */
      scale: [{
        scale: ze()
      }],
      /**
       * Scale X
       * @see https://tailwindcss.com/docs/scale
       */
      "scale-x": [{
        "scale-x": ze()
      }],
      /**
       * Scale Y
       * @see https://tailwindcss.com/docs/scale
       */
      "scale-y": [{
        "scale-y": ze()
      }],
      /**
       * Scale Z
       * @see https://tailwindcss.com/docs/scale
       */
      "scale-z": [{
        "scale-z": ze()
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
        skew: Te()
      }],
      /**
       * Skew X
       * @see https://tailwindcss.com/docs/skew
       */
      "skew-x": [{
        "skew-x": Te()
      }],
      /**
       * Skew Y
       * @see https://tailwindcss.com/docs/skew
       */
      "skew-y": [{
        "skew-y": Te()
      }],
      /**
       * Transform
       * @see https://tailwindcss.com/docs/transform
       */
      transform: [{
        transform: [dt, ot, "", "none", "gpu", "cpu"]
      }],
      /**
       * Transform Origin
       * @see https://tailwindcss.com/docs/transform-origin
       */
      "transform-origin": [{
        origin: V()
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
        translate: Pe()
      }],
      /**
       * Translate X
       * @see https://tailwindcss.com/docs/translate
       */
      "translate-x": [{
        "translate-x": Pe()
      }],
      /**
       * Translate Y
       * @see https://tailwindcss.com/docs/translate
       */
      "translate-y": [{
        "translate-y": Pe()
      }],
      /**
       * Translate Z
       * @see https://tailwindcss.com/docs/translate
       */
      "translate-z": [{
        "translate-z": Pe()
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
        zoom: [xn, dt, ot]
      }],
      // ---------------------
      // --- Interactivity ---
      // ---------------------
      /**
       * Accent Color
       * @see https://tailwindcss.com/docs/accent-color
       */
      accent: [{
        accent: $()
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
        caret: $()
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
        cursor: ["auto", "default", "pointer", "wait", "text", "move", "help", "not-allowed", "none", "context-menu", "progress", "cell", "crosshair", "vertical-text", "alias", "copy", "no-drop", "grab", "grabbing", "all-scroll", "col-resize", "row-resize", "n-resize", "e-resize", "s-resize", "w-resize", "ne-resize", "nw-resize", "se-resize", "sw-resize", "ew-resize", "ns-resize", "nesw-resize", "nwse-resize", "zoom-in", "zoom-out", dt, ot]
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
        "scrollbar-thumb": $()
      }],
      /**
       * Scrollbar Track Color
       * @see https://tailwindcss.com/docs/scrollbar-color
       */
      "scrollbar-track-color": [{
        "scrollbar-track": $()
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
        "scroll-m": x()
      }],
      /**
       * Scroll Margin Inline
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mx": [{
        "scroll-mx": x()
      }],
      /**
       * Scroll Margin Block
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-my": [{
        "scroll-my": x()
      }],
      /**
       * Scroll Margin Inline Start
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-ms": [{
        "scroll-ms": x()
      }],
      /**
       * Scroll Margin Inline End
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-me": [{
        "scroll-me": x()
      }],
      /**
       * Scroll Margin Block Start
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mbs": [{
        "scroll-mbs": x()
      }],
      /**
       * Scroll Margin Block End
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mbe": [{
        "scroll-mbe": x()
      }],
      /**
       * Scroll Margin Top
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mt": [{
        "scroll-mt": x()
      }],
      /**
       * Scroll Margin Right
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mr": [{
        "scroll-mr": x()
      }],
      /**
       * Scroll Margin Bottom
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mb": [{
        "scroll-mb": x()
      }],
      /**
       * Scroll Margin Left
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-ml": [{
        "scroll-ml": x()
      }],
      /**
       * Scroll Padding
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-p": [{
        "scroll-p": x()
      }],
      /**
       * Scroll Padding Inline
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-px": [{
        "scroll-px": x()
      }],
      /**
       * Scroll Padding Block
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-py": [{
        "scroll-py": x()
      }],
      /**
       * Scroll Padding Inline Start
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-ps": [{
        "scroll-ps": x()
      }],
      /**
       * Scroll Padding Inline End
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pe": [{
        "scroll-pe": x()
      }],
      /**
       * Scroll Padding Block Start
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pbs": [{
        "scroll-pbs": x()
      }],
      /**
       * Scroll Padding Block End
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pbe": [{
        "scroll-pbe": x()
      }],
      /**
       * Scroll Padding Top
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pt": [{
        "scroll-pt": x()
      }],
      /**
       * Scroll Padding Right
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pr": [{
        "scroll-pr": x()
      }],
      /**
       * Scroll Padding Bottom
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pb": [{
        "scroll-pb": x()
      }],
      /**
       * Scroll Padding Left
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pl": [{
        "scroll-pl": x()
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
        "will-change": ["auto", "scroll", "contents", "transform", dt, ot]
      }],
      // -----------
      // --- SVG ---
      // -----------
      /**
       * Fill
       * @see https://tailwindcss.com/docs/fill
       */
      fill: [{
        fill: ["none", ...$()]
      }],
      /**
       * Stroke Width
       * @see https://tailwindcss.com/docs/stroke-width
       */
      "stroke-w": [{
        stroke: [St, or, Ra, Bm]
      }],
      /**
       * Stroke
       * @see https://tailwindcss.com/docs/stroke
       */
      stroke: [{
        stroke: ["none", ...$()]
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
}, my = /* @__PURE__ */ V1(fy);
function Ct(...e) {
  return my(Wp(e));
}
function py(e, a, r) {
  return e.filter((s, i) => i !== a && (s.start + s.end) / 2 < r).length;
}
function hy(e, a, r, s) {
  const i = e.map(() => 0), c = e[a];
  if (!c) return i;
  const d = e[a + 1], u = e[a - 1], m = c.end - c.start + (d ? d.start - c.end : u ? c.start - u.end : 0);
  return e.forEach((b, v) => {
    a < r && v > a && v <= r ? i[v] = -m : r < a && v >= r && v < a && (i[v] = m);
  }), i[a] = Math.min(Math.max(s, e[0].start - c.start), e[e.length - 1].end - c.end), i;
}
const qm = ["transform", "transition", "zIndex", "filter", "pointerEvents", "position"];
function gy(e, a) {
  for (let r = e.parentElement; r; r = r.parentElement) {
    const s = getComputedStyle(r)[a === "x" ? "overflowX" : "overflowY"];
    if ((s === "auto" || s === "scroll") && (a === "x" ? r.scrollWidth > r.clientWidth : r.scrollHeight > r.clientHeight)) return r;
  }
  return null;
}
function by(e, a, r, s) {
  const i = e[a] ? gy(e[a], r) : null, c = () => i ? r === "x" ? i.scrollLeft : i.scrollTop : 0, d = (C) => (r === "x" ? C.clientX : C.clientY) + c(), u = d(s), m = c(), b = e.map((C) => {
    const Y = C.getBoundingClientRect();
    return r === "x" ? { start: Y.left + m, end: Y.right + m } : { start: Y.top + m, end: Y.bottom + m };
  }), v = e.map((C) => qm.map((Y) => C.style[Y])), h = typeof matchMedia == "function" && matchMedia("(prefers-reduced-motion: reduce)").matches, g = r === "x" ? "translateX" : "translateY";
  let y = !1;
  const k = { to: a };
  e.forEach((C, Y) => {
    if (C.style.pointerEvents = "none", Y !== a) {
      h || (C.style.transition = "transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)");
      return;
    }
    getComputedStyle(C).position === "static" && (C.style.position = "relative"), C.style.zIndex = "30", C.style.filter = "drop-shadow(0 6px 10px rgba(0, 0, 0, 0.45))";
  });
  const T = (C, Y) => {
    k.to = C, hy(b, a, C, Y).forEach((E, X) => {
      e[X].style.transform = E ? `${g}(${E}px)` : "";
    });
  };
  return {
    from: a,
    get to() {
      return k.to;
    },
    slot: (C) => py(b, a, d(C)),
    apply: (C, Y) => {
      y || T(C, d(Y) - u);
    },
    rest: () => {
      y || T(a, 0);
    },
    end: () => {
      y || (y = !0, e.forEach((C, Y) => qm.forEach((E, X) => {
        C.style[E] = v[Y][X];
      })));
    }
  };
}
const vy = 5;
let cc = !1;
function yy(e, a) {
  if (e.button !== 0 || cc) return;
  const r = { clientX: e.clientX, clientY: e.clientY }, s = e.currentTarget, i = e.pointerId;
  let c = null, d, u = !1;
  const m = { cursor: document.body.style.cursor, userSelect: document.body.style.userSelect }, b = (k) => {
    if (u) return;
    u = !0, window.removeEventListener("pointermove", v), window.removeEventListener("pointerup", h), window.removeEventListener("pointercancel", g), window.removeEventListener("keydown", y, !0), window.removeEventListener("blur", g), s.removeEventListener("lostpointercapture", g);
    try {
      s.releasePointerCapture(i);
    } catch {
    }
    if (!c) return;
    cc = !1, document.body.style.cursor = m.cursor, document.body.style.userSelect = m.userSelect, c.end();
    const T = (C) => C.stopPropagation();
    window.addEventListener("click", T, { capture: !0, once: !0 }), setTimeout(() => window.removeEventListener("click", T, !0), 0), d?.(), a.onEnd(k, c);
  }, v = (k) => {
    if (!c) {
      if (Math.hypot(k.clientX - r.clientX, k.clientY - r.clientY) < vy) return;
      const T = a.items();
      c = by(T, a.from(T), a.axis, r), cc = !0, document.body.style.cursor = "grabbing", document.body.style.userSelect = "none";
      try {
        s.setPointerCapture(i);
      } catch {
      }
      s.addEventListener("lostpointercapture", g);
      const C = a.onStart?.();
      d = typeof C == "function" ? C : void 0;
    }
    a.onMove(k, c);
  }, h = () => b(!0), g = () => b(!1), y = (k) => {
    k.key === "Escape" && (k.stopPropagation(), b(!1));
  };
  window.addEventListener("pointermove", v), window.addEventListener("pointerup", h), window.addEventListener("pointercancel", g), window.addEventListener("keydown", y, !0), window.addEventListener("blur", g);
}
const fh = typeof navigator < "u" && /Mac/i.test(navigator.platform), ci = {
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
for (let e = 1; e <= 12; e++) ci[`f${e}`] = `F${e}`;
const xy = Object.fromEntries(Object.entries(ci).map(([e, a]) => [a, e])), wy = {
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
function _y(e) {
  const a = /^Key([A-Z])$/.exec(e) ?? /^Digit(\d)$/.exec(e);
  return a ? a[1].toLowerCase() : xy[e];
}
const Lm = /* @__PURE__ */ new Map();
function mh(e, a = fh) {
  const r = `${a}|${e}`, s = Lm.get(r);
  if (s) return s;
  const i = { cmd: !1, ctrl: !1, shift: !1, alt: !1, code: "" };
  for (const c of e.split("+"))
    if (c === "mod")
      a ? i.cmd = !0 : (i.ctrl = !0, i.shift = !0);
    else if (c === "cmd" || c === "ctrl" || c === "shift" || c === "alt") i[c] = !0;
    else if (/^[a-z]$/.test(c))
      i.code = `Key${c.toUpperCase()}`, i.letter = c;
    else if (/^[0-9]$/.test(c)) i.code = `Digit${c}`;
    else if (ci[c]) i.code = ci[c];
    else throw new Error(`unknown key "${c}" in "${e}"`);
  if (!i.code) throw new Error(`no key in "${e}"`);
  return Lm.set(r, i), i;
}
new Set(["cmd+q", "cmd+h", "cmd+alt+h", "cmd+m", "cmd+ctrl+f", "cmd+z", "cmd+shift+z", "cmd+x", "cmd+c", "cmd+v", "cmd+a"].map((e) => {
  const a = mh(e, !0);
  return [a.cmd && "cmd", a.ctrl && "ctrl", a.alt && "alt", a.shift && "shift", a.code].filter(Boolean).join("+");
}));
function ky(e, a = fh) {
  const r = mh(e, a), s = Sy(_y(r.code) ?? "");
  return a ? `${r.ctrl ? "⌃" : ""}${r.alt ? "⌥" : ""}${r.shift ? "⇧" : ""}${r.cmd ? "⌘" : ""}${s}` : [r.ctrl && "Ctrl", r.alt && "Alt", r.shift && "Shift", s].filter(Boolean).join("+");
}
const Sy = (e) => wy[e] ?? e.toUpperCase(), Gm = (e) => typeof e == "boolean" ? `${e}` : e === 0 ? "0" : e, Ym = Wp, bi = (e, a) => (r) => {
  var s;
  if (a?.variants == null) return Ym(e, r?.class, r?.className);
  const { variants: i, defaultVariants: c } = a, d = Object.keys(i).map((b) => {
    const v = r?.[b], h = c?.[b];
    if (v === null) return null;
    const g = Gm(v) || Gm(h);
    return i[b][g];
  }), u = r && Object.entries(r).reduce((b, v) => {
    let [h, g] = v;
    return g === void 0 || (b[h] = g), b;
  }, {}), m = a == null || (s = a.compoundVariants) === null || s === void 0 ? void 0 : s.reduce((b, v) => {
    let { class: h, className: g, ...y } = v;
    return Object.entries(y).every((k) => {
      let [T, C] = k;
      return Array.isArray(C) ? C.includes({
        ...c,
        ...u
      }[T]) : {
        ...c,
        ...u
      }[T] === C;
    }) ? [
      ...b,
      h,
      g
    ] : b;
  }, []);
  return Ym(e, d, m, r?.class, r?.className);
}, Ey = bi(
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
), Ny = bi(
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
function zy({ className: e, ...a } = {}) {
  return Ct(Ny(a), e);
}
const ph = "shrink-0 cursor-pointer rounded-ui bg-transparent px-[0.2rem] py-[0.1rem] text-[0.8rem] leading-none text-subtext-0 [font-family:inherit] [border:none] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-accent", Cr = "cursor-pointer rounded-ui bg-transparent text-subtext-0 [border:0] [font-family:inherit] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg disabled:cursor-not-allowed disabled:opacity-40", Ty = bi(`${Cr} shrink-0 focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:-2px]`, {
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
function Cy({ className: e, ...a } = {}) {
  return Ct(Ty(a), e);
}
const Mr = "overflow-hidden rounded-ui bg-surface-1 py-[0.3rem] shadow-[0_8px_24px_rgba(0,0,0,0.45)]", ui = bi(
  "pane-context-menu__item block w-full cursor-pointer bg-transparent px-[0.9rem] py-[0.45rem] text-left text-[0.82rem] [border:none] [font-family:inherit] [transition:background_0.1s_ease] hover:bg-surface-0 disabled:cursor-not-allowed disabled:bg-transparent disabled:opacity-40",
  { variants: { danger: { true: "text-red", false: "text-fg" } }, defaultVariants: { danger: !1 } }
), My = "my-1 h-px bg-overlay-0";
function jy({ size: e = 14, className: a }) {
  return /* @__PURE__ */ B.jsxs("svg", { className: a, width: e, height: e, viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true", children: [
    /* @__PURE__ */ B.jsx("circle", { cx: "3.5", cy: "8", r: "1.1" }),
    /* @__PURE__ */ B.jsx("circle", { cx: "8", cy: "8", r: "1.1" }),
    /* @__PURE__ */ B.jsx("circle", { cx: "12.5", cy: "8", r: "1.1" })
  ] });
}
function Ay({ size: e = 16, className: a }) {
  return /* @__PURE__ */ B.jsxs("svg", { className: a, width: e, height: e, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ B.jsx("path", { d: "M6.6 1.8h2.8l.4 1.6 1.1.6 1.5-.6 1.4 2.4-1.2 1.1v1.3l1.2 1.1-1.4 2.4-1.5-.6-1.1.6-.4 1.6H6.6l-.4-1.6-1.1-.6-1.5.6-1.4-2.4 1.2-1.1V7.3L2.2 6.2l1.4-2.4 1.5.6 1.1-.6z" }),
    /* @__PURE__ */ B.jsx("circle", { cx: "8", cy: "8", r: "2" })
  ] });
}
function Oy({ size: e = 14, className: a }) {
  return /* @__PURE__ */ B.jsx("svg", { className: a, width: e, height: e, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ B.jsx("path", { d: "M3.5 3.5l9 9M12.5 3.5l-9 9" }) });
}
function hh({ size: e = 14, className: a }) {
  return /* @__PURE__ */ B.jsx("svg", { className: a, width: e, height: e, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ B.jsx("path", { d: "M8 2.5v11M2.5 8h11" }) });
}
function Ry({ size: e = 14, className: a }) {
  return /* @__PURE__ */ B.jsxs("svg", { className: a, width: e, height: e, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ B.jsx("rect", { x: "5.5", y: "5.5", width: "8", height: "8", rx: "1.5" }),
    /* @__PURE__ */ B.jsx("path", { d: "M10.5 3.5V3A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" })
  ] });
}
function Dy({ size: e = 14, className: a }) {
  return /* @__PURE__ */ B.jsx("svg", { className: a, width: e, height: e, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ B.jsx("path", { d: "M3 8.5l3.2 3.2L13 4.5" }) });
}
const Km = {
  connected: "host-state--connected bg-accent",
  connecting: "host-state--connecting animate-host-pulse bg-yellow",
  error: "host-state--error bg-red",
  disabled: "host-state--disabled bg-subtext-0"
};
function By({ state: e, error: a }) {
  return /* @__PURE__ */ B.jsx(
    "span",
    {
      className: Ct("host-state inline-block h-2 w-2 shrink-0 rounded-[50%]", Km[e] ?? Km.disabled),
      title: e === "error" && a ? a : e
    }
  );
}
function Hy({ title: e, onClose: a, children: r, testId: s }) {
  return Tr(
    /* @__PURE__ */ B.jsx(
      "div",
      {
        className: "fixed inset-0 z-[2100] flex items-center justify-center bg-[rgba(0,0,0,0.55)]",
        onMouseDown: (i) => {
          i.target === i.currentTarget && a();
        },
        onKeyDown: (i) => {
          i.key === "Escape" && a();
        },
        children: /* @__PURE__ */ B.jsxs(
          "div",
          {
            className: "grid max-h-[85vh] w-[min(30rem,92vw)] gap-[0.6rem] overflow-y-auto rounded-ui bg-panel-bg p-4 shadow-[0_8px_32px_rgba(0,0,0,0.5)]",
            role: "dialog",
            "aria-modal": "true",
            "aria-label": e,
            "data-testid": s,
            children: [
              /* @__PURE__ */ B.jsx("h2", { className: "m-0 text-[0.9rem] font-semibold text-fg", children: e }),
              r
            ]
          }
        )
      }
    ),
    document.body
  );
}
const Uy = ["claude", "codex", "pi", "omp"].map((e) => ({ value: e, label: e })), gh = "rounded-ui bg-surface-1 px-2 py-1 text-inherit [border:0] [font:inherit]", qy = "Another view holds this terminal's input. Take control of the terminal to answer these.", Ly = "This bot is stopped. Start it to approve a task or deliver a message.";
function Gy(e) {
  return [e.projectId ? `in ${e.projectName ?? "a Project that is gone"}` : void 0, e.agent, e.model, e.effort ? `effort ${e.effort}` : void 0, e.worktree ? "own worktree" : void 0].filter(Boolean).join(" · ");
}
function Yy(e) {
  return [e.fromProvider, e.fromLabel && `“${e.fromLabel}”`].filter(Boolean).join(" ") || "another session";
}
const Ky = { telegram: "Telegram", slack: "Slack", schedule: "Schedule", github: "GitHub", linear: "Linear", fake: "Test source" };
function Oc(e) {
  return [Ky[e.source] ?? e.source, e.senderName].filter(Boolean).join(" · ");
}
function Vy(e) {
  return e.task.trim().split(`
`)[0] || "Task";
}
function Qy(e) {
  return e.flatMap((a) => a.items.filter((r) => r.state === "pending").map((r) => ({ card: a, item: r })));
}
function Xy({ card: e, item: a, canAct: r, canCancel: s, back: i, run: c, here: d }) {
  const u = e.efforts ?? {}, [m, b] = U.useState(a.agent), [v, h] = U.useState(a.model ?? ""), [g, y] = U.useState(a.effort ?? ""), [k, T] = U.useState(a.worktree);
  return /* @__PURE__ */ B.jsxs("div", { className: "grid gap-2 text-[0.8rem]", "data-testid": "native-cli-suggestion-details", children: [
    /* @__PURE__ */ B.jsx("div", { className: "max-h-48 overflow-y-auto whitespace-pre-wrap rounded-ui bg-surface-0 p-2", "data-testid": "native-cli-suggestion-task", children: a.task }),
    /* @__PURE__ */ B.jsxs("div", { className: "flex flex-wrap items-center gap-2", "data-testid": "native-cli-suggestion-options-form", children: [
      /* @__PURE__ */ B.jsxs("label", { className: "flex items-center gap-1", children: [
        "Agent",
        /* @__PURE__ */ B.jsx(Kc, { value: m, ariaLabel: "Agent", testId: "native-cli-suggestion-agent", onChange: b, options: Uy })
      ] }),
      /* @__PURE__ */ B.jsxs("label", { className: "flex items-center gap-1", children: [
        "Model",
        /* @__PURE__ */ B.jsx("input", { type: "text", value: v, placeholder: "the agent's default", "aria-label": "Model", "data-testid": "native-cli-suggestion-model", onChange: (C) => h(C.target.value), className: Ct(gh, "w-40") })
      ] }),
      u[m] ? /* @__PURE__ */ B.jsxs("label", { className: "flex items-center gap-1", children: [
        "Effort",
        /* @__PURE__ */ B.jsx(
          Kc,
          {
            value: u[m].includes(g) ? g : "",
            ariaLabel: "Effort",
            testId: "native-cli-suggestion-effort",
            onChange: y,
            options: [{ value: "", label: "the agent's default" }, ...u[m].map((C) => ({ value: C, label: C }))]
          }
        )
      ] }) : /* @__PURE__ */ B.jsxs("span", { className: "text-subtext-0", "data-testid": "native-cli-suggestion-no-effort", children: [
        m,
        " has no effort setting"
      ] }),
      /* @__PURE__ */ B.jsxs("label", { className: "flex items-center gap-1", children: [
        /* @__PURE__ */ B.jsx("input", { type: "checkbox", checked: k, "aria-label": "Own git worktree", "data-testid": "native-cli-suggestion-worktree", onChange: (C) => T(C.target.checked) }),
        "Own worktree"
      ] })
    ] }),
    /* @__PURE__ */ B.jsxs("div", { className: "flex justify-end gap-2", children: [
      /* @__PURE__ */ B.jsx("button", { type: "button", "data-testid": "native-cli-suggestion-back", onClick: i, className: oe({ size: "sm" }), children: "Back" }),
      d && /* @__PURE__ */ B.jsx("button", { type: "button", disabled: !r, "data-testid": "native-cli-suggestion-here", onClick: d, className: oe({ size: "sm" }), children: "Do it here" }),
      /* @__PURE__ */ B.jsx("button", { type: "button", disabled: !s, "data-testid": "native-cli-suggestion-cancel", onClick: () => c({ action: "dismiss" }), className: oe({ size: "sm" }), children: "Cancel" }),
      /* @__PURE__ */ B.jsx("button", { type: "button", disabled: !r, "data-testid": "native-cli-suggestion-approve", onClick: () => c({ action: "start", agent: m, model: v.trim(), effort: u[m]?.includes(g) ? g : "", worktree: k }), className: oe({ size: "sm", variant: "soft" }), children: "Approve" })
    ] })
  ] });
}
function Zy({ posts: e, canAct: a, act: r }) {
  const [s, i] = U.useState(!1), [c, d] = U.useState(""), [u, m] = U.useState({}), b = !a || s, v = async (h) => {
    i(!0), d("");
    try {
      const g = await r(h);
      if (g.outcome === "refused") d(g.reason || "Perch refused");
      else if ("postId" in h) {
        const y = h.postId;
        m((k) => {
          const T = { ...k };
          return delete T[y], T;
        });
      }
    } finally {
      i(!1);
    }
  };
  return /* @__PURE__ */ B.jsxs("section", { "aria-label": "Replies waiting to be posted", className: "grid gap-1", "data-testid": "native-cli-outbox", children: [
    /* @__PURE__ */ B.jsx("h3", { className: "m-0 text-[0.8rem] font-semibold text-subtext-0", children: "Replies waiting to be posted" }),
    /* @__PURE__ */ B.jsx("ul", { className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0", children: e.map((h) => {
      const g = u[h.id];
      return /* @__PURE__ */ B.jsxs("li", { className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]", "data-testid": "native-cli-outbox-post", "data-post": h.id, children: [
        /* @__PURE__ */ B.jsxs("div", { className: "flex items-center gap-2", children: [
          /* @__PURE__ */ B.jsxs("span", { className: "min-w-0 flex-1 truncate text-subtext-0", "data-testid": "native-cli-outbox-to", children: [
            h.kind === "report" ? "Report to " : "Reply to ",
            Oc(h)
          ] }),
          /* @__PURE__ */ B.jsx("button", { type: "button", disabled: b, "data-testid": "native-cli-outbox-post-button", onClick: () => void v(g === void 0 ? { action: "post", postId: h.id } : { action: "post", postId: h.id, text: g }), className: oe({ size: "sm", variant: "soft" }), children: "Post" }),
          /* @__PURE__ */ B.jsx("button", { type: "button", disabled: b || g !== void 0, "data-testid": "native-cli-outbox-edit", onClick: () => m((y) => ({ ...y, [h.id]: h.text })), className: oe({ size: "sm" }), children: "Edit" }),
          /* @__PURE__ */ B.jsx("button", { type: "button", disabled: b, "data-testid": "native-cli-outbox-discard", onClick: () => void v({ action: "discard_post", postId: h.id }), className: oe({ size: "sm" }), children: "Discard" })
        ] }),
        g === void 0 ? /* @__PURE__ */ B.jsx("p", { className: "m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]", "data-testid": "native-cli-outbox-text", children: h.text }) : /* @__PURE__ */ B.jsx("textarea", { "aria-label": "Reply text", "data-testid": "native-cli-outbox-editor", value: g, rows: 4, onChange: (y) => m((k) => ({ ...k, [h.id]: y.target.value })), className: Ct(gh, "w-full resize-y") }),
        h.file && /* @__PURE__ */ B.jsxs("span", { className: "text-subtext-0", children: [
          "File: ",
          /* @__PURE__ */ B.jsx("code", { children: h.file })
        ] })
      ] }, h.id);
    }) }),
    c && /* @__PURE__ */ B.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-outbox-note", children: c })
  ] });
}
function Jy(e) {
  if (e.state === "unresolved") return `Message from ${Oc(e)} may not have reached the bot`;
  const a = `${e.kind === "report" ? "Report" : "Reply"} to ${Oc(e)}`;
  return e.state === "failed" ? `${a} not sent` : `${a} may not have been sent`;
}
function $y({ posts: e, canAct: a, act: r }) {
  const [s, i] = U.useState(!1), [c, d] = U.useState(""), u = async (m) => {
    i(!0), d("");
    try {
      const b = await r(m);
      b.outcome === "refused" && d(b.reason || "Perch refused");
    } finally {
      i(!1);
    }
  };
  return /* @__PURE__ */ B.jsxs("section", { "aria-label": "Not sent or not confirmed", className: "grid gap-1", "data-testid": "native-cli-unsent", children: [
    /* @__PURE__ */ B.jsx("h3", { className: "m-0 text-[0.8rem] font-semibold text-subtext-0", children: "Not sent or not confirmed" }),
    /* @__PURE__ */ B.jsx("ul", { className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0", children: e.map((m) => {
      const b = m.state === "unresolved" ? "deliver_again" : "retry_post";
      return /* @__PURE__ */ B.jsxs("li", { className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]", "data-testid": "native-cli-unsent-post", "data-post": m.id, "data-state": m.state, children: [
        /* @__PURE__ */ B.jsxs("div", { className: "flex items-center gap-2", children: [
          /* @__PURE__ */ B.jsx("span", { className: "min-w-0 flex-1 truncate text-subtext-0", title: m.reason, "data-testid": "native-cli-unsent-line", children: Jy(m) }),
          /* @__PURE__ */ B.jsx("button", { type: "button", disabled: !a || s, "data-testid": "native-cli-unsent-again", onClick: () => void u({ action: b, postId: m.id }), className: oe({ size: "sm", variant: "soft" }), children: b === "retry_post" ? "Retry" : "Deliver again" }),
          /* @__PURE__ */ B.jsx("button", { type: "button", disabled: !a || s, "data-testid": "native-cli-unsent-dismiss", onClick: () => void u({ action: "dismiss_post", postId: m.id }), className: oe({ size: "sm" }), children: "Dismiss" })
        ] }),
        m.reason && /* @__PURE__ */ B.jsx("span", { className: "text-yellow [overflow-wrap:anywhere]", "data-testid": "native-cli-unsent-reason", children: m.reason }),
        /* @__PURE__ */ B.jsx("p", { className: "m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]", "data-testid": "native-cli-unsent-text", children: m.text })
      ] }, m.id);
    }) }),
    c && /* @__PURE__ */ B.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-unsent-note", children: c })
  ] });
}
function Fy({ held: e, canAct: a, act: r, onOpen: s }) {
  const [i, c] = U.useState(!1), [d, u] = U.useState(""), m = !a || i, b = async (v) => {
    c(!0), u("");
    try {
      const h = await r(v);
      h.outcome === "refused" && u(h.reason || "Perch refused");
    } finally {
      c(!1);
    }
  };
  return /* @__PURE__ */ B.jsxs("section", { "aria-label": "Messages waiting for you", className: "grid gap-1", "data-testid": "native-cli-inbound", children: [
    /* @__PURE__ */ B.jsx("h3", { className: "m-0 text-[0.8rem] font-semibold text-subtext-0", children: "Messages waiting for you" }),
    /* @__PURE__ */ B.jsx("ul", { className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0", children: e.map((v) => /* @__PURE__ */ B.jsxs("li", { className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]", "data-testid": "native-cli-held", "data-held": v.id, children: [
      /* @__PURE__ */ B.jsxs("div", { className: "flex items-center gap-2", children: [
        /* @__PURE__ */ B.jsx("span", { className: "min-w-0 flex-1 truncate text-subtext-0", "data-testid": "native-cli-held-from", children: Yy(v) }),
        /* @__PURE__ */ B.jsx("button", { type: "button", "data-testid": "native-cli-held-open", onClick: () => s(v.fromSessionId), className: oe({ size: "sm" }), children: "Open" }),
        /* @__PURE__ */ B.jsx("button", { type: "button", disabled: m, "data-testid": "native-cli-held-deliver", onClick: () => void b({ action: "deliver", messageId: v.id }), className: oe({ size: "sm", variant: "soft" }), children: "Deliver" }),
        /* @__PURE__ */ B.jsx("button", { type: "button", disabled: m, "data-testid": "native-cli-held-discard", onClick: () => void b({ action: "discard", messageId: v.id }), className: oe({ size: "sm" }), children: "Discard" })
      ] }),
      /* @__PURE__ */ B.jsxs("p", { className: "m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]", "data-testid": "native-cli-held-text", children: [
        v.text,
        v.truncated ? " …" : ""
      ] })
    ] }, v.id)) }),
    d && /* @__PURE__ */ B.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-inbound-note", children: d }),
    e.length > 1 && /* @__PURE__ */ B.jsxs("div", { className: "flex justify-end gap-2", children: [
      /* @__PURE__ */ B.jsx("button", { type: "button", disabled: m, "data-testid": "native-cli-held-discard-all", onClick: () => void b({ action: "discard_all" }), className: oe({ size: "sm" }), children: "Discard all" }),
      /* @__PURE__ */ B.jsxs("button", { type: "button", disabled: m, "data-testid": "native-cli-held-deliver-all", onClick: () => void b({ action: "deliver_all" }), className: oe({ size: "sm", variant: "soft" }), children: [
        "Deliver all (",
        e.length,
        ")"
      ] })
    ] })
  ] });
}
function Wy({ cards: e, canAct: a, onAct: r, onClose: s, inbound: i, onSendHere: c }) {
  const [d, u] = U.useState(!1), [m, b] = U.useState({}), [v, h] = U.useState(null), g = U.useRef([]), y = Qy(e), k = y.find((z) => z.item.id === v), T = i?.state.held ?? [], C = (i?.state.posts ?? []).filter((z) => z.state === "held"), Y = (i?.state.posts ?? []).filter((z) => z.kind !== "refusal" && ["failed", "unconfirmed", "unresolved"].includes(z.state)), E = y.length + T.length + C.length + Y.length;
  ht(() => {
    E || s();
  }, [E, s]);
  const X = i?.state.stopped === !0, K = a || X, V = !a || d, J = !K || d, _ = (z, O) => {
    const H = O.outcome === "started" || O.outcome === "dismissed" || O.outcome === "handed";
    b((j) => ({ ...j, [z]: H ? "" : O.reason || (O.outcome === "partial" ? "Some tasks were not started" : "Perch refused") }));
  }, x = async (z, O, H) => {
    u(!0);
    try {
      _(z, await r(O, H));
    } finally {
      u(!1);
    }
  }, N = async (z) => {
    u(!0);
    try {
      let O = "";
      for (const H of new Set(y.map((j) => j.card))) {
        const j = await r(H.id, z);
        !(j.outcome === "started" || j.outcome === "dismissed" || j.outcome === "handed") && !O && (O = j.reason || "Perch refused");
      }
      b((H) => ({ ...H, all: O }));
    } finally {
      u(!1);
    }
  }, R = async (z, O) => {
    if (c) {
      u(!0);
      try {
        const H = await c(O.task);
        H.ok ? _(O.id, await r(z, { action: "handed", suggestionId: O.id })) : b((j) => ({ ...j, [O.id]: H.reason || "The message was not sent" }));
      } finally {
        u(!1);
      }
    }
  };
  return /* @__PURE__ */ B.jsxs(Fh, { title: k ? "Pending decision" : `Pending decisions (${E})`, onClose: s, testId: "terminal-decisions", children: [
    !a && (!X || y.length + T.length > 0) && /* @__PURE__ */ B.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-lease", children: X ? Ly : qy }),
    k ? /* @__PURE__ */ B.jsxs(B.Fragment, { children: [
      m[k.item.id] && /* @__PURE__ */ B.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: m[k.item.id] }),
      /* @__PURE__ */ B.jsx(
        Xy,
        {
          card: k.card,
          item: k.item,
          canAct: !V,
          canCancel: !J,
          back: () => h(null),
          run: (z) => void x(k.item.id, k.card.id, { ...z, suggestionId: k.item.id }),
          here: c ? () => void R(k.card.id, k.item) : void 0
        },
        k.item.id
      )
    ] }) : /* @__PURE__ */ B.jsxs(B.Fragment, { children: [
      y.length > 0 && /* @__PURE__ */ B.jsxs(B.Fragment, { children: [
        /* @__PURE__ */ B.jsx("ul", { className: "m-0 grid max-h-[50vh] list-none gap-1 overflow-y-auto p-0", "aria-label": "Pending decisions", children: y.map(({ card: z, item: O }, H) => /* @__PURE__ */ B.jsxs(
          "li",
          {
            ref: (j) => {
              g.current[H] = j;
            },
            tabIndex: 0,
            autoFocus: H === 0,
            "data-testid": "native-cli-suggestion",
            "data-suggestion": O.id,
            className: "flex items-center gap-2 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem] focus-visible:outline focus-visible:outline-1 focus-visible:outline-fg",
            onKeyDown: (j) => {
              j.nativeEvent.isComposing || (j.key === "Enter" && j.target === j.currentTarget && !V ? (j.preventDefault(), x(O.id, z.id, { action: "start", suggestionId: O.id })) : j.key === "ArrowDown" ? (j.preventDefault(), g.current[H + 1]?.focus()) : j.key === "ArrowUp" && (j.preventDefault(), g.current[H - 1]?.focus()));
            },
            children: [
              /* @__PURE__ */ B.jsxs("button", { type: "button", title: O.task, "data-testid": "native-cli-suggestion-open", onClick: () => h(O.id), className: "grid min-w-0 flex-1 gap-0.5 text-left text-inherit [background:none] [border:0] [font:inherit]", children: [
                /* @__PURE__ */ B.jsx("span", { className: "truncate", "data-testid": "native-cli-suggestion-name", children: Vy(O) }),
                m[O.id] ? /* @__PURE__ */ B.jsx("span", { className: "truncate text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: m[O.id] }) : /* @__PURE__ */ B.jsx("span", { className: "truncate text-subtext-0", "data-testid": "native-cli-suggestion-options", children: Gy(O) })
              ] }),
              /* @__PURE__ */ B.jsx("button", { type: "button", disabled: V, "data-testid": "native-cli-suggestion-approve", onClick: () => void x(O.id, z.id, { action: "start", suggestionId: O.id }), className: oe({ size: "sm", variant: "soft" }), children: "Approve" }),
              /* @__PURE__ */ B.jsx("button", { type: "button", disabled: J, "data-testid": "native-cli-suggestion-cancel", onClick: () => void x(O.id, z.id, { action: "dismiss", suggestionId: O.id }), className: oe({ size: "sm" }), children: "Cancel" })
            ]
          },
          O.id
        )) }),
        m.all && /* @__PURE__ */ B.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: m.all }),
        /* @__PURE__ */ B.jsxs("div", { className: "flex justify-end gap-2", children: [
          /* @__PURE__ */ B.jsx("button", { type: "button", disabled: J, "data-testid": "native-cli-suggestion-cancel-all", onClick: () => void N({ action: "dismiss" }), className: oe({ size: "sm" }), children: "Cancel all" }),
          /* @__PURE__ */ B.jsx("button", { type: "button", disabled: V, "data-testid": "native-cli-suggestion-approve-all", onClick: () => void N({ action: "start_all" }), className: oe({ size: "sm", variant: "soft" }), children: "Approve all" })
        ] })
      ] }),
      i && C.length > 0 && /* @__PURE__ */ B.jsx(Zy, { posts: C, canAct: K, act: i.act }),
      i && Y.length > 0 && /* @__PURE__ */ B.jsx($y, { posts: Y, canAct: K, act: i.act }),
      i && T.length > 0 && /* @__PURE__ */ B.jsx(Fy, { held: T, canAct: a, act: i.act, onOpen: i.onOpen })
    ] })
  ] });
}
const bh = 200, vh = 20, Iy = 20, Py = ["info", "success", "warning", "error"], tx = ["todo", "doing", "done", "failed"], Ee = (e) => typeof e == "string" ? e : typeof e == "number" || typeof e == "boolean" ? String(e) : void 0, ex = (e) => {
  try {
    const a = Number(e);
    return Number.isFinite(a) ? a : 0;
  } catch {
    return 0;
  }
}, uc = (e) => Py.includes(e) ? e : void 0, dc = (e) => Array.isArray(e) && e.length <= bh && e.every((a) => a && typeof a == "object" && !Array.isArray(a)) ? e : null;
function nx(e) {
  if (!e || typeof e != "object") return null;
  const a = e;
  switch (a.type) {
    case "callout": {
      const r = Ee(a.text);
      return r === void 0 ? null : { type: "callout", tone: uc(a.tone) ?? "info", text: r, ...Ee(a.title) ? { title: Ee(a.title) } : {} };
    }
    case "stats": {
      const r = dc(a.items);
      return r ? { type: "stats", items: r.map((s) => ({ label: Ee(s.label) ?? "", value: Ee(s.value) ?? "", ...Ee(s.hint) ? { hint: Ee(s.hint) } : {}, ...uc(s.tone) ? { tone: uc(s.tone) } : {} })) } : null;
    }
    case "table":
      return !Array.isArray(a.columns) || !Array.isArray(a.rows) || a.columns.length > vh || a.rows.length > bh || !a.rows.every(Array.isArray) ? null : { type: "table", columns: a.columns.map((r) => Ee(r) ?? ""), rows: a.rows.map((r) => r.map((s) => Ee(s) ?? "")), ...Ee(a.caption) ? { caption: Ee(a.caption) } : {} };
    case "steps": {
      const r = dc(a.items);
      return r ? { type: "steps", items: r.map((s) => ({ text: Ee(s.text) ?? "", state: tx.includes(s.state) ? s.state : "todo" })) } : null;
    }
    case "bars": {
      const r = dc(a.items);
      return r ? { type: "bars", items: r.map((s) => ({ label: Ee(s.label) ?? "", value: ex(s.value) })), ...Ee(a.title) ? { title: Ee(a.title) } : {} } : null;
    }
    default:
      return null;
  }
}
function ax(e) {
  let a;
  try {
    a = JSON.parse(e);
  } catch {
    return null;
  }
  const r = Array.isArray(a) ? a : [a];
  if (!r.length || r.length > 20) return null;
  const s = r.map(nx);
  return s.every((i) => i !== null) ? s : null;
}
const lx = ["mermaid", "math"], rx = "chat.diagrams.v1", sx = 20, Vm = 16 * 1024, ix = /^[ \t>*+\-\d.)]*(?:`{3,}|~{3,})[ \t]*(?:mermaid|math)(?![\w-])/m, ox = (e) => (e.includes("math") || e.includes("mermaid")) && ix.test(e);
function cx(e) {
  if (e.length * 3 <= Vm) return !0;
  let a = 0;
  for (const r of e) {
    const s = r.codePointAt(0) ?? 0;
    a += s < 128 ? 1 : s < 2048 ? 2 : s < 65536 ? 3 : 4;
  }
  return a <= Vm;
}
const ux = (e) => lx.includes(e), dx = /^( *)(`{3,}|~{3,})(.*)$/, fx = /^ {0,3}(?:[-+*]|\d{1,9}[.)]) {1,4}/;
function cr(e, a = 3) {
  const r = dx.exec(e), s = r?.[2] ?? "", i = (r?.[1] ?? "").length;
  return r && i <= a ? { indent: i, char: s.charAt(0), length: s.length, info: r[3] ?? "" } : null;
}
const mx = (e, a) => a.char === e.char && a.length >= e.length && !a.info.trim(), px = (e) => !(e.char === "`" && e.info.includes("`")), hx = "address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul", gx = [
  [/^ {0,3}<(?:script|pre|style|textarea)(?=[\s>]|$)/i, /<\/(?:script|pre|style|textarea)>/i],
  [/^ {0,3}<!--/, /-->/],
  [/^ {0,3}<\?/, /\?>/],
  [/^ {0,3}<![A-Za-z]/, />/],
  [/^ {0,3}<!\[CDATA\[/, /\]\]>/],
  [new RegExp(`^ {0,3}</?(?:${hx})(?=[\\s/>]|$)`, "i"), ""]
], bx = /^ {0,3}<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>]*)?\/?>\s*$/;
function vx(e, a) {
  if (!/^ {0,3}</.test(e)) return null;
  for (const [r, s] of gx) {
    const i = r.exec(e);
    if (i) return { end: s, rest: e.slice(i[0].length) };
  }
  return a && bx.test(e) ? { end: "", rest: "" } : null;
}
const yx = (e) => e.trimEnd().endsWith("$$");
function xx(e) {
  if (!e.includes("$$")) return e;
  const a = e.split(/\r?\n/), r = new Array(a.length + 1).fill(a.length);
  for (let u = a.length - 1; u >= 0; u--) {
    const m = a[u] ?? "";
    r[u] = !m.trim() || cr(m) || yx(m) ? u : r[u + 1] ?? a.length;
  }
  const s = [];
  let i = null, c = null, d = !1;
  for (let u = 0; u < a.length; u++) {
    const m = a[u] ?? "";
    if (i?.within && m.trim() && m.length - m.trimStart().length < i.within && (i = null), i) {
      const Y = cr(m, i.within + 3);
      Y && mx(i, Y) && (i = null), s.push(m);
      continue;
    }
    if (c !== null) {
      (c === "" ? !m.trim() : c.test(m)) && (c = null), s.push(m);
      continue;
    }
    const b = fx.exec(m), v = cr(m) ?? (b ? cr(m.slice(b[0].length), 0) : null);
    if (v && px(v)) {
      i = { ...v, within: b ? b[0].length : 0 }, s.push(m);
      continue;
    }
    const h = vx(m, !(a[u - 1] ?? "").trim());
    if (h) {
      c = h.end === "" || !h.end.test(h.rest) ? h.end : null, s.push(m);
      continue;
    }
    if (!m.startsWith("$$")) {
      s.push(m);
      continue;
    }
    const g = m.trimEnd();
    let y = null, k = u;
    if (g.length >= 4 && g.endsWith("$$") && !g.slice(2, -2).includes("$$")) y = [g.slice(2, -2).trim()];
    else if (!m.slice(2).includes("$$")) {
      const Y = r[u + 1] ?? a.length, E = a[Y] ?? "", X = E.trimEnd().slice(0, -2);
      E.trim() && !cr(E) && !X.includes("$$") && (y = [m.slice(2), ...a.slice(u + 1, Y), X].filter((K, V, J) => K.trim() || V > 0 && V < J.length - 1), k = Y);
    }
    if (!y || !y.join("").trim()) {
      s.push(m);
      continue;
    }
    let T = 2;
    for (const Y of y) for (const E of Y.match(/`+/g) ?? []) T = Math.max(T, E.length);
    const C = "`".repeat(T + 1);
    s.push(`${C}math`);
    for (const Y of y) s.push(Y);
    s.push(C), u = k, d = !0;
  }
  return d ? s.join(`
`) : e;
}
//! markdown.mjs: how much of a Markdown file the preview renders, cut where the web cuts it (`renderFilePreview` in
//! `packages/web/src/markdown.ts`), and where an agent's message lifts its `perch-ui` blocks out of the Markdown, as
//! the web's `ChatMarkdown` does (`uiSegments`), with its Mermaid diagrams and display math when the core draws them.
//! The documents themselves are drawn by the window's Markdown engine
//! (`MarkdownPreview` and `Markdown` in `sdk.mjs`, `perch-markdown`).
const Zs = 2e5;
function wx(e) {
  if (e.length <= Zs) return { source: e, truncated: !1 };
  const a = e.lastIndexOf(`
`, Zs);
  return { source: e.slice(0, a > 0 ? a : Zs), truncated: !0 };
}
function _x(e) {
  const a = String(e ?? "").trim().split(/\n\s*\n/), r = (s, i) => {
    if (/^\s*(```|~~~)/.test(s)) return 0;
    const c = (i === "top" ? s.split(`
`)[0] : s.split(`
`).pop()) ?? "", d = s.split(`
`)[0], u = /^\s*(#{1,6})\s/.exec(i === "top" ? d : c);
    return u ? Math.round((i === "top" ? 0.6 : 0.3) * [1.25, 1.12, 1, 1, 1, 1][u[1].length - 1] * 1e4) / 1e4 : /^\s*([-*+]|\d+[.)])\s/.test(d) ? i === "top" ? 0.3 : 0.5 : /^\s*\|/.test(d) ? 0.46 : /^\s*>/.test(d) ? 0.4 : /^\s*([-*_])(\s*\1){2,}\s*$/.test(c) ? 0.75 : 0;
  };
  return { top: r(a[0] ?? "", "top"), bottom: r(a[a.length - 1] ?? "", "bottom") };
}
const kx = /^( {0,3})(`{3,}|~{3,})(.*)$/, Sx = /^ {0,3}\[[^\]]+\]:[ \t]*(?:<[^>]*>|[^\s<]\S*)(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/, Qm = /^ {0,3}(#{1,6}(\s|$)|([-*_])(\s*\3){2,}\s*$)/, Ex = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+|$)/, Nx = /^ {0,3}([-*+]|1[.)])[ \t]+\S/, Xm = (e) => e.length - e.trimStart().length, Zm = /* @__PURE__ */ new Map();
function Jm(e, a, r) {
  const s = `${a} ${r}`;
  let i = Zm.get(s);
  if (!i) {
    const c = r ? "```|~~~|#|>|<(?:[a-z].*>|!--)|(?:[-*+]|\\d{1,9}[.)])(?:[ \\t]|$)" : "```|~~~|#";
    Zm.set(s, i = new RegExp(`^ {0,${Math.min(3, a - 1)}}(?:${c}|([-*_])(?: *\\1){2,} *$)`, "i"));
  }
  return i.test(e) || !r && /^ {4,}\S/.test(e);
}
const yh = /^ {0,3}<(pre|script|style|textarea)(\s|>|$)/i, xh = /^ {0,3}<\/?(address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|meta|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(\s|\/?>|$)/i, zx = new RegExp(yh.source), Tx = new RegExp(xh.source), Cx = /^ {0,3}<\/?(?!script|pre|style|textarea)[a-z][\w-]*(\s[^<>]*)?\/?>\s*$/i, Rc = /^\s*$/, Mx = /^ {0,3}(=+|-+) *$/;
function jx(e, a, r = "") {
  if (a) {
    if (/^ {0,3}<\?/.test(e)) return /\?>/;
    if (/^ {0,3}<!\[CDATA\[/.test(e)) return /\]\]>/;
    if (/^ {0,3}<![a-z]/i.test(e)) return />/;
  } else if (!e.startsWith("<") || Mx.test(r)) return null;
  const s = (a ? yh : zx).exec(e);
  return s ? new RegExp(`</${s[1]}>`, "i") : /^ {0,3}<!--/.test(e) ? /-->/ : (a ? xh : Tx).test(e) || a && Cx.test(e) ? Rc : null;
}
function Ax(e, a = !1, r = !1) {
  const s = r ? xx(String(e ?? "")) : String(e ?? "");
  if (!s.includes("perch-ui") && !(r && ox(s))) return [{ kind: "markdown", text: s }];
  const i = s.split(/\r?\n/), c = [], d = /* @__PURE__ */ new Map();
  let u = 0, m = 0, b = 0;
  const v = (V) => {
    const J = i.slice(u, V).join(`
`);
    if (!J.trim()) return null;
    const _ = { kind: "markdown", text: J };
    return c.push(_), d.set(_, [u, V]), _;
  }, h = (V, J) => {
    const _ = m < Iy ? ax(i.slice(V + 1, J).join(`
`)) : null;
    _ && (m += 1, v(V), c.push({ kind: "ui", blocks: _ }), u = J + 1);
  }, g = (V, J, _, x) => {
    if (b >= sx) return;
    const N = new RegExp(`^ {0,${x}}`), R = i.slice(V + 1, J).map((z) => z.replace(N, "")).join(`
`);
    cx(R) && (b += 1, v(V), c.push({ kind: "diagram", lang: _, source: R }), u = J + 1);
  }, y = [];
  let k = null, T = -1, C = -1, Y = null, E = null;
  for (let V = 0; V < i.length; V++) {
    const J = i[V], _ = !J.trim(), x = (z) => !_ && Xm(J) < z.width && (z.blank || Jm(J, z.width, !0) || Jm((i[V - 1] ?? "").slice(z.width), z.width, !1));
    let N = !1;
    if (k?.item && x(k.item) && (k = Y = null, N = !0), _ && (k?.item ?? Y) && ((k?.item ?? Y).blank = !0), _ && !k && Y?.empty && Y.at === V - 1 && (Y = null), E) {
      E.test(J) && (E !== Rc && (T = V), E = null);
      continue;
    }
    const R = kx.exec(J);
    if (k)
      R && R[2][0] === k.marker[0] && R[2].length >= k.marker.length && !R[3].trim() && (k.ui ? h(k.open, V) : k.diagram && g(k.open, V, k.diagram, k.indent), k = null, T = V);
    else {
      Y && x(Y) && (Y = null, N = !0);
      const z = N || V === 0 || !i[V - 1].trim() || y.at(-1)?.[0] === V - 1 || T === V - 1 || C === V - 1 || Qm.test(i[V - 1]);
      z && !Y && /^ {4,}\S/.test(J) && (C = V);
      const O = Ex.exec(J);
      if (O && !Qm.test(J) && (z || Y || Nx.test(J))) {
        const L = O[3].replace(/\t/g, "   ").length, A = !J.slice(O[0].length).trim(), M = O[1].length + O[2].length + (L >= 1 && L <= 4 && !A ? L : 1);
        (!Y || Xm(J) < Y.width) && (Y = { width: M, blank: A, empty: A, at: V });
      }
      const H = Y ? null : jx(J, z, i[V + 1]);
      if (H) {
        H !== Rc && H.test(J) ? T = V : E = H;
        continue;
      }
      if (z && Sx.test(J) && y.push([V, J]), !R || R[2][0] === "`" && R[3].includes("`")) continue;
      const j = R[3].trim().split(/\s+/)[0];
      k = { marker: R[2], open: V, indent: R[1].length, ui: R[1] === "" && j === "perch-ui", diagram: r && (R[1] === "" || !Y) && ux(j) ? j : null, item: Y && R[1].length >= Y.width ? Y : null };
    }
  }
  if (k?.ui && !a && h(k.open, i.length), !c.length) return [{ kind: "markdown", text: s }];
  const X = k !== null && k.open >= u, K = v(i.length);
  for (const [V, [J, _]] of d) {
    if (X && V === K) continue;
    const x = y.filter(([N]) => N < J || N >= _).map(([, N]) => N);
    x.length && (V.refs = `

${x.join(`
`)}`);
  }
  return c;
}
const $m = { info: "text-accent", success: "text-green", warning: "text-yellow", error: "text-red" }, Ox = { info: "border-l-accent", success: "border-l-green", warning: "border-l-yellow", error: "border-l-red" }, Rx = { todo: "○", doing: "◐", done: "✓", failed: "✕" }, Dx = { todo: "text-subtext-0", doing: "text-accent", done: "text-green", failed: "text-red" }, Bx = "basis-0 px-3 py-[0.35em] [overflow-wrap:anywhere]", Hx = 8, Fm = (e) => e.reduce((a, r) => a + Math.min(r, Hx), 0) * 6 / 10, au = 400;
function wh(e, a) {
  const r = Math.min(vh, Math.max(e.length, ...a.map((s) => s.length)));
  return Array.from({ length: r }, (s, i) => Math.min(30, Math.max(4, (e[i] ?? "").length, ...a.map((c) => (c[i] ?? "").length))));
}
function Ux(e) {
  switch (e.type) {
    case "callout":
      return { fixed: 3, item: 0, count: 0 };
    case "stats":
      return { fixed: 2, item: 4, count: e.items.length };
    case "table": {
      const a = wh(e.columns, e.rows).length;
      return { fixed: 5 + a + (e.caption ? 1 : 0), item: 1 + a, count: e.rows.length };
    }
    case "steps":
      return { fixed: 3, item: 3, count: e.items.length };
    case "bars":
      return { fixed: 2 + (e.title ? 1 : 0), item: 5, count: e.items.length };
  }
}
function _h(e, a = au) {
  let r = !0;
  return { shown: e.map((i) => {
    const { fixed: c, item: d, count: u } = Ux(i);
    if (!r || c > a)
      return r = !1, null;
    a -= c;
    const m = d ? Math.min(u, Math.floor(a / d)) : 0;
    return a -= m * d, m;
  }), left: r ? a : 0 };
}
const ml = ({ count: e, noun: a, className: r }) => e > 0 ? /* @__PURE__ */ B.jsxs("div", { className: Ct("text-subtext-0", r), "data-ui-rest": !0, children: [
  e,
  " more ",
  a,
  e === 1 ? "" : "s",
  " not shown"
] }) : null;
function qx({ blocks: e, budget: a = au }) {
  const { shown: r } = _h(e, a);
  return /* @__PURE__ */ B.jsxs("div", { className: "mt-[0.5em] mb-2 flex flex-col gap-2 text-[0.9em]", "data-testid": "native-cli-perch-ui", children: [
    e.map((s, i) => {
      if (r[i] === null) return null;
      switch (s.type) {
        case "callout":
          return /* @__PURE__ */ B.jsxs("div", { "data-ui": "callout", role: "note", className: Ct("rounded-soft border-l-[3px] bg-surface-0 px-3 py-2", Ox[s.tone]), children: [
            s.title && /* @__PURE__ */ B.jsx("strong", { className: Ct("block font-semibold", $m[s.tone]), children: s.title }),
            /* @__PURE__ */ B.jsx("span", { className: "whitespace-pre-wrap", children: s.text })
          ] }, i);
        case "stats": {
          const c = s.items.slice(0, r[i] ?? 0);
          return /* @__PURE__ */ B.jsxs("div", { "data-ui": "stats", className: "flex flex-wrap gap-2", children: [
            c.map((d, u) => /* @__PURE__ */ B.jsxs("div", { className: "min-w-0 flex-[1_1_8rem] rounded-soft bg-surface-0 px-3 py-2", children: [
              /* @__PURE__ */ B.jsx("div", { className: "text-[0.8em] text-subtext-0", children: d.label }),
              /* @__PURE__ */ B.jsx("div", { className: Ct("text-[1.4em] leading-tight font-semibold tabular-nums", d.tone && $m[d.tone]), children: d.value }),
              d.hint && /* @__PURE__ */ B.jsx("div", { className: "text-[0.8em] text-subtext-0", children: d.hint })
            ] }, u)),
            /* @__PURE__ */ B.jsx(ml, { count: s.items.length - c.length, noun: "tile", className: "basis-full" })
          ] }, i);
        }
        case "table": {
          const c = wh(s.columns, s.rows), d = s.rows.slice(0, r[i] ?? 0), u = Math.max(s.columns.length, ...s.rows.map((v) => v.length)) - c.length, m = c.map((v) => `calc(${Fm([v])}em + 1.5rem)`), b = (v, h) => c.map((g, y) => /* @__PURE__ */ B.jsx("div", { role: h, className: Bx, style: { flexGrow: g, minWidth: m[y] }, children: v[y] ?? "" }, y));
          return /* @__PURE__ */ B.jsxs("div", { "data-ui": "table", tabIndex: 0, role: "region", "aria-label": s.caption || "Table", className: "overflow-x-auto rounded-soft bg-surface-0 text-[0.92em]", children: [
            /* @__PURE__ */ B.jsxs("div", { role: "table", "aria-label": s.caption, style: { minWidth: `calc(${Fm(c)}em + ${c.length * 1.5}rem)` }, children: [
              s.caption && /* @__PURE__ */ B.jsx("div", { "aria-hidden": !0, className: "px-3 py-[0.4em] text-subtext-0", children: s.caption }),
              /* @__PURE__ */ B.jsx("div", { role: "row", className: "flex bg-surface-1 font-semibold text-subtext-0", children: b(s.columns, "columnheader") }),
              d.map((v, h) => /* @__PURE__ */ B.jsx("div", { role: "row", className: "flex border-b border-surface-1 last:border-b-0 hover:bg-surface-1", children: b(v, "cell") }, h))
            ] }),
            /* @__PURE__ */ B.jsx(ml, { count: s.rows.length - d.length, noun: "row", className: "px-3 py-[0.35em]" }),
            /* @__PURE__ */ B.jsx(ml, { count: u, noun: "column", className: "px-3 py-[0.35em]" })
          ] }, i);
        }
        case "steps": {
          const c = s.items.slice(0, r[i] ?? 0);
          return /* @__PURE__ */ B.jsxs("ul", { "data-ui": "steps", className: "m-0 flex list-none flex-col gap-1 rounded-soft bg-surface-0 px-3 py-2", children: [
            c.map((d, u) => /* @__PURE__ */ B.jsxs("li", { className: "flex gap-2", "data-state": d.state, children: [
              /* @__PURE__ */ B.jsx("span", { "aria-label": d.state, className: Ct("w-4 shrink-0 text-center", Dx[d.state]), children: Rx[d.state] }),
              /* @__PURE__ */ B.jsx("span", { className: d.state === "done" ? "text-subtext-0" : void 0, children: d.text })
            ] }, u)),
            c.length < s.items.length && /* @__PURE__ */ B.jsx("li", { children: /* @__PURE__ */ B.jsx(ml, { count: s.items.length - c.length, noun: "step" }) })
          ] }, i);
        }
        case "bars": {
          const c = s.items.slice(0, r[i] ?? 0), d = Math.max(...s.items.map((u) => u.value), 0) || 1;
          return /* @__PURE__ */ B.jsxs("div", { "data-ui": "bars", className: "rounded-soft bg-surface-0 px-3 py-2", children: [
            s.title && /* @__PURE__ */ B.jsx("strong", { className: "mb-1 block font-semibold", children: s.title }),
            c.map((u, m) => /* @__PURE__ */ B.jsxs("div", { className: "flex items-center gap-2 py-0.5", children: [
              /* @__PURE__ */ B.jsx("span", { className: "w-40 min-w-16 truncate text-subtext-0", title: u.label, children: u.label }),
              /* @__PURE__ */ B.jsx("span", { className: "h-2 min-w-0 flex-1 rounded-full bg-surface-1", children: /* @__PURE__ */ B.jsx("span", { className: "block h-full rounded-full bg-accent", style: { width: `${Math.max(0, u.value) / d * 100}%` } }) }),
              /* @__PURE__ */ B.jsx("span", { className: "shrink-0 tabular-nums", children: u.value })
            ] }, m)),
            /* @__PURE__ */ B.jsx(ml, { count: s.items.length - c.length, noun: "bar" })
          ] }, i);
        }
      }
    }),
    /* @__PURE__ */ B.jsx(ml, { count: r.filter((s) => s === null).length, noun: "block" })
  ] });
}
//! The host this copy of the runtime serves (`bindHost`, from the screen's `screen.js`). Each screen's folder has its
//! own runtime, and each copy of the screen (each pane's header, each time a floating screen opens) its own host, but
//! the mods share one script context: `globalThis.perch` is not this folder's. `@perch/sdk` and the web modules the
//! native chat runs on (`chat/`) read it here.
let Js = null;
const Lx = (e) => {
  Js = e;
};
function ct() {
  const e = (typeof Js == "function" ? Js() : Js) ?? globalThis.perch;
  if (!e) throw new Error("@perch/sdk: no perch host (globalThis.perch) is set");
  return e;
}
const Us = 4, ur = 8, Gx = "flex w-full cursor-pointer items-center justify-between gap-3 px-[0.9rem] py-[0.4rem] text-left text-[0.82rem] text-fg max-[700px]:min-h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-40", Wm = (e) => e.text ?? (typeof e.label == "string" ? e.label : e.value);
function Yx({ value: e, onChange: a, options: r, className: s, ariaLabel: i, testId: c, id: d, title: u, disabled: m, placeholder: b, freeText: v, onKeyDown: h }) {
  const g = U.useId(), [y, k] = U.useState(!1), [T, C] = U.useState(-1), [Y, E] = U.useState(!1), X = U.useRef(null), K = U.useRef(null), [V, J] = U.useState(null), [_, x] = U.useState(!1), N = U.useRef({ text: "", at: 0 }), R = v && Y && e ? r.filter((S) => Wm(S).toLowerCase().includes(e.toLowerCase()) || S.value.toLowerCase().includes(e.toLowerCase())) : r, z = r.find((S) => S.value === e), O = (S) => `${g}-${S}`;
  function H(S) {
    m || (C(S), k(!0));
  }
  function j() {
    k(!1), E(!1), C(-1);
  }
  function L(S) {
    !S || S.disabled || (a(S.value), j());
  }
  function A(S, G) {
    for (let P = 1; P <= R.length; P++) {
      const et = (S + G * P + R.length * P) % R.length;
      if (!R[et].disabled) return et;
    }
    return S;
  }
  const M = () => R.findIndex((S) => !S.disabled), q = () => R.length - 1 - [...R].reverse().findIndex((S) => !S.disabled);
  pa(() => {
    if (!y || !X.current) {
      J(null);
      return;
    }
    const S = X.current.getBoundingClientRect(), G = window.innerHeight - S.bottom - Us - ur, P = S.top - Us - ur, et = G < 160 && P > G;
    J({
      // A row across the window (less its margins) holding the list at the trigger's left edge.
      row: { left: ur, width: window.innerWidth - 2 * ur, ...et ? { bottom: window.innerHeight - S.top + Us } : { top: S.bottom + Us } },
      start: Math.max(0, S.left - ur),
      maxHeight: Math.min(et ? P : G, 320)
    });
  }, [y, R.length]), pa(() => {
    const S = K.current;
    x(!!S && S.scrollHeight > S.clientHeight + 1);
  }, [y, V, R.length]), ht(() => {
    if (!y) return;
    const S = (G) => {
      const P = G.target;
      (P === document || P instanceof Node && X.current && P.contains(X.current)) && j();
    };
    return window.addEventListener("resize", j), window.addEventListener("scroll", S, !0), () => {
      window.removeEventListener("resize", j), window.removeEventListener("scroll", S, !0);
    };
  }, [y]), ht(() => {
    const S = y && T >= 0 ? document.getElementById(O(T)) : null, G = K.current;
    !S || !G || (S.offsetTop < G.scrollTop ? G.scrollTop = S.offsetTop : S.offsetTop + S.offsetHeight > G.scrollTop + G.clientHeight && (G.scrollTop = S.offsetTop + S.offsetHeight - G.clientHeight));
  }, [y, T, V]), Sh(y, (S) => {
    S || j();
  }, X, K);
  function W(S) {
    if (S.nativeEvent.isComposing) return;
    const G = () => {
      S.preventDefault(), S.stopPropagation();
    }, { key: P } = S;
    if (y) {
      if (P === "Escape") {
        G(), j();
        return;
      } else if (P === "Tab")
        j();
      else if (P === "ArrowDown" || P === "ArrowUp") {
        G(), R.length && C(T < 0 ? P === "ArrowDown" ? M() : q() : A(T, P === "ArrowDown" ? 1 : -1));
        return;
      } else if (P === "Home" && !v) {
        G(), C(M());
        return;
      } else if (P === "End" && !v) {
        G(), C(q());
        return;
      } else if (P === "Enter" || P === " " && !v) {
        if (T >= 0 && R[T]) {
          G(), L(R[T]);
          return;
        }
        if (!v) {
          G(), j();
          return;
        }
      } else if (!v && P.length === 1 && !S.metaKey && !S.ctrlKey && !S.altKey) {
        const et = Date.now();
        N.current = { text: (et - N.current.at > 600 ? "" : N.current.text) + P.toLowerCase(), at: et };
        const rt = Math.max(T, 0), ut = [...R.slice(rt + (N.current.text.length === 1 ? 1 : 0)), ...R.slice(0, rt + 1)].find((yt) => !yt.disabled && Wm(yt).toLowerCase().startsWith(N.current.text));
        ut && (G(), C(R.indexOf(ut)));
        return;
      }
    } else if (P === "ArrowDown" || P === "ArrowUp" || !v && (P === "Enter" || P === " ")) {
      G(), H(Math.max(0, R.findIndex((et) => et.value === e)));
      return;
    }
    h?.(S);
  }
  const $ = {
    ref: (S) => {
      X.current = S;
    },
    id: d,
    title: u,
    disabled: m,
    "aria-label": i,
    "aria-expanded": y,
    "aria-controls": y ? g : void 0,
    "aria-activedescendant": y && T >= 0 ? O(T) : void 0,
    "data-testid": c,
    onKeyDown: W
  };
  return /* @__PURE__ */ B.jsxs(B.Fragment, { children: [
    v ? /* @__PURE__ */ B.jsx(
      "input",
      {
        ...$,
        type: "text",
        role: "combobox",
        "aria-autocomplete": "list",
        autoComplete: "off",
        placeholder: b,
        className: s,
        value: e,
        onChange: (S) => {
          a(S.target.value), E(!0), y ? C(-1) : (C(-1), k(!0));
        },
        onBlur: () => j()
      }
    ) : /* @__PURE__ */ B.jsxs(
      "button",
      {
        ...$,
        type: "button",
        role: "combobox",
        "aria-haspopup": "listbox",
        "data-value": e,
        className: Ct("inline-flex items-center justify-between gap-2 text-left [font-family:inherit] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50", s),
        onClick: () => y ? j() : H(Math.max(0, R.findIndex((S) => S.value === e))),
        children: [
          /* @__PURE__ */ B.jsx("span", { className: "min-w-0 flex-1 truncate", children: z ? z.label : b ?? "" }),
          /* @__PURE__ */ B.jsx(iu, { open: !0, className: "shrink-0 text-subtext-0" })
        ]
      }
    ),
    y && R.length > 0 && V && Tr(
      // The list is as wide as its longest label (a session title, a path), never wider than the row. Where it would
      // pass the window's right edge, the space before it gives way and it slides back inside: the layout places it,
      // in the same frame, with nothing measured but the trigger.
      /* @__PURE__ */ B.jsxs("div", { className: "pointer-events-none fixed z-[9999] flex items-start", style: V.row, children: [
        /* @__PURE__ */ B.jsx("div", { "aria-hidden": "true", className: "min-w-0 shrink", style: { flexBasis: V.start } }),
        /* @__PURE__ */ B.jsx(
          "div",
          {
            ref: K,
            id: g,
            role: "listbox",
            "aria-label": i,
            className: Ct("pointer-events-auto max-w-full shrink-0", Mr),
            style: { maxHeight: V.maxHeight, overflowY: "auto", ..._ ? { scrollbarGutter: "stable" } : {} },
            onMouseDown: (S) => {
              S.preventDefault(), S.stopPropagation();
            },
            onClick: (S) => S.stopPropagation(),
            children: R.map((S, G) => /* @__PURE__ */ B.jsxs(
              "div",
              {
                id: O(G),
                role: "option",
                "aria-selected": S.value === e,
                "aria-disabled": S.disabled || void 0,
                "data-value": S.value,
                className: Ct(Gx, G === T && !S.disabled && "bg-surface-0"),
                onMouseEnter: () => {
                  S.disabled || C(G);
                },
                onClick: () => L(S),
                children: [
                  S.description ? /* @__PURE__ */ B.jsxs("span", { className: "flex min-w-0 flex-col", children: [
                    /* @__PURE__ */ B.jsx("span", { className: "truncate", children: S.label }),
                    /* @__PURE__ */ B.jsx("span", { className: "truncate text-[0.7rem] text-subtext-0", children: S.description })
                  ] }) : /* @__PURE__ */ B.jsx("span", { className: "min-w-0 truncate", children: S.label }),
                  S.value === e && /* @__PURE__ */ B.jsx("span", { "aria-hidden": "true", className: "shrink-0 text-accent", children: "✓" })
                ]
              },
              S.value
            ))
          }
        )
      ] }),
      document.body
    )
  ] });
}
const Im = 230, Kx = 370;
function Vx({ x: e, y: a, readOnly: r, canUndo: s, canRedo: i, hasSelection: c, onClose: d, actions: u }) {
  const m = U.useRef(null);
  ht(() => {
    const g = (k) => {
      m.current?.contains(k.target) || d();
    }, y = (k) => {
      k.key === "Escape" && (k.preventDefault(), d());
    };
    return document.addEventListener("mousedown", g), document.addEventListener("keydown", y), window.addEventListener("blur", d), window.addEventListener("resize", d), () => {
      document.removeEventListener("mousedown", g), document.removeEventListener("keydown", y), window.removeEventListener("blur", d), window.removeEventListener("resize", d);
    };
  }, [d]);
  const b = (g, y) => Yc(Vh ? g : y), v = (g, y, k, T, C = !1) => /* @__PURE__ */ B.jsxs("button", { type: "button", className: Ct(Qh(), "flex items-center justify-between gap-6"), "data-testid": k, disabled: C, onClick: y, children: [
    /* @__PURE__ */ B.jsx("span", { children: g }),
    /* @__PURE__ */ B.jsx("span", { className: "text-[0.72rem] text-subtext-0", children: T })
  ] }), h = u.askAgent;
  return Tr(
    /* @__PURE__ */ B.jsxs(
      "div",
      {
        ref: m,
        className: Mr,
        "data-testid": "editor-context-menu",
        style: {
          position: "fixed",
          top: Math.max(8, Math.min(a, window.innerHeight - Kx - 8)),
          left: Math.max(8, Math.min(e, window.innerWidth - Im - 8)),
          zIndex: 9999,
          minWidth: Im
        },
        onContextMenu: (g) => g.preventDefault(),
        children: [
          h && /* @__PURE__ */ B.jsxs(B.Fragment, { children: [
            v(c ? "Ask agent about selection…" : "Ask agent about file…", h, "editor-menu-ask-agent", ""),
            /* @__PURE__ */ B.jsx("div", { className: Ws })
          ] }),
          v("Undo", u.undo, "editor-menu-undo", b("cmd+z", "ctrl+z"), r || !s),
          v("Redo", u.redo, "editor-menu-redo", b("cmd+shift+z", "ctrl+y"), r || !i),
          /* @__PURE__ */ B.jsx("div", { className: Ws }),
          v("Cut", u.cut, "editor-menu-cut", b("cmd+x", "ctrl+x"), r || !c),
          v("Copy", u.copy, "editor-menu-copy", b("cmd+c", "ctrl+c"), !c),
          v("Paste", u.paste, "editor-menu-paste", b("cmd+v", "ctrl+v"), r),
          v("Select All", u.selectAll, "editor-menu-select-all", b("cmd+a", "ctrl+a")),
          /* @__PURE__ */ B.jsx("div", { className: Ws }),
          v("Find…", u.find, "editor-menu-find", b("cmd+f", "ctrl+f")),
          !r && v("Replace…", u.replace, "editor-menu-replace", b("cmd+alt+f", "ctrl+h")),
          v("Go to Line…", u.gotoLine, "editor-menu-goto", Yc("ctrl+g"))
        ]
      }
    ),
    document.body
  );
}
const Qx = "box-border min-h-[44px] cursor-pointer rounded-ui bg-transparent px-[0.7rem] py-[0.45rem] text-subtext-0 no-underline [border:0] [font-family:inherit] [font-weight:inherit] [line-height:inherit] text-[0.85rem] hover:bg-surface-1 hover:text-fg focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:2px] disabled:cursor-default disabled:opacity-[0.55]", Xx = "m-0 mt-[0.4rem] text-[0.78rem] text-subtext-0", Zx = "m-0 mb-2 text-[0.82rem] text-subtext-0", kh = "rounded-ui bg-surface-1 text-fg [font-family:inherit]", lu = `${kh} px-2 py-[0.3rem] text-[0.8rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, Jx = `${lu} min-w-[5.5rem] shrink-0`, ru = `${kh} min-h-[1.7rem] min-w-0 px-[0.55rem] py-[0.35rem] text-[0.82rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, $x = `${ru} flex-1 max-[700px]:flex-[1_1_100%]`, Fx = `${ru} w-20 flex-[0_0_5rem] max-[700px]:w-24 max-[700px]:flex-[1_1_6rem]`, Wx = `${ru} flex-[1_1_100%]`, Ix = "flex flex-wrap items-center gap-[0.4rem]", Px = "m-0 mb-2 flex list-none flex-col gap-[0.3rem] p-0", tw = "flex items-center gap-2 max-[700px]:flex-wrap rounded-ui bg-surface-1 px-2 py-[0.35rem] text-[0.82rem]", ew = `settings-modal__host-row ${tw}`, nw = "min-w-0 overflow-hidden font-semibold text-ellipsis whitespace-nowrap text-fg", aw = "min-w-0 flex-1 max-[700px]:basis-full overflow-hidden text-[0.78rem] text-ellipsis whitespace-nowrap text-subtext-0", su = "shrink-0 cursor-pointer rounded-ui px-[0.7rem] py-[0.35rem] max-[700px]:min-h-11 text-[0.82rem] [border:none] [font-family:inherit] [transition:opacity_0.12s_ease] hover:opacity-[0.85] disabled:cursor-default disabled:opacity-[0.55]", lw = `${su} bg-accent font-semibold text-panel-bg`, rw = `${su} bg-surface-1 text-fg`, sw = `${su} bg-surface-1 text-red`;
function iu({ open: e, size: a = 12, className: r }) {
  return /* @__PURE__ */ B.jsx("svg", { className: r, width: a, height: a, viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ B.jsx("path", { d: e ? "M2.5 4.5 6 8l3.5-3.5" : "M4.5 2.5 8 6l-3.5 3.5" }) });
}
function iw({ label: e, items: a, testId: r, side: s = "right", up: i = !1, maxHeight: c = 320 }) {
  const [d, u] = U.useState(!1), [m, b] = U.useState(!1), v = U.useRef(null), h = U.useRef(null), g = () => [...h.current?.querySelectorAll('[role="menuitem"]') ?? []];
  ht(() => {
    d && m && (g()[0]?.focus(), b(!1));
  }, [d, m]);
  const y = () => {
    u(!0), b(!0);
  }, k = (C) => {
    (C.key === "ArrowRight" || C.key === "Enter" || C.key === " ") && (C.preventDefault(), y());
  }, T = (C) => {
    const Y = g(), E = Y.findIndex((X) => X === document.activeElement);
    C.key === "ArrowDown" || C.key === "ArrowUp" ? (C.preventDefault(), Y[(E + (C.key === "ArrowDown" ? 1 : Y.length - 1)) % Y.length]?.focus()) : (C.key === "ArrowLeft" || C.key === "Escape") && (C.preventDefault(), C.stopPropagation(), u(!1), v.current?.focus());
  };
  return /* @__PURE__ */ B.jsxs("div", { className: "group/submenu relative", children: [
    /* @__PURE__ */ B.jsxs(
      "button",
      {
        ref: v,
        type: "button",
        role: "menuitem",
        "aria-haspopup": "menu",
        "aria-expanded": d,
        className: Ct(ui(), "flex items-center justify-between gap-2"),
        "data-testid": r,
        onClick: () => d ? u(!1) : y(),
        onKeyDown: k,
        children: [
          /* @__PURE__ */ B.jsx("span", { className: "truncate", children: e }),
          /* @__PURE__ */ B.jsx(iu, { open: !1, size: 10 })
        ]
      }
    ),
    /* @__PURE__ */ B.jsx(
      "div",
      {
        ref: h,
        role: "menu",
        "aria-label": e,
        className: Ct(
          Mr,
          "absolute z-10 w-60 overflow-y-auto",
          s === "right" ? "left-full" : "right-full",
          i ? "bottom-0" : "top-0",
          d ? "block" : "hidden group-hover/submenu:block"
        ),
        style: { maxHeight: c },
        onKeyDown: T,
        children: a.map((C) => /* @__PURE__ */ B.jsx("button", { type: "button", role: "menuitem", className: ui(), "data-testid": C.testId, onClick: C.onSelect, children: /* @__PURE__ */ B.jsx("span", { className: "block truncate", children: C.label }) }, C.key))
      }
    )
  ] });
}
function ow({ checked: e, onSelect: a, children: r, testId: s, className: i }) {
  return /* @__PURE__ */ B.jsxs("button", { type: "button", role: "menuitemcheckbox", "aria-checked": e, "data-testid": s, className: Ct(ui(), "flex items-center justify-between gap-3", i), onClick: a, children: [
    /* @__PURE__ */ B.jsx("span", { className: "min-w-0 truncate", children: r }),
    e && /* @__PURE__ */ B.jsx("span", { "aria-hidden": "true", className: "shrink-0 text-accent", children: "✓" })
  ] });
}
function cw(e) {
  return e.blocked && !e.stale ? "blocked" : e.status === "running" && !e.stale ? "working" : e.unseen ? "done" : "idle";
}
const Dc = {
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
function Bc(e, a) {
  return !!e.parentSessionId && e.parentSessionId !== e.id && a.some((r) => r.id === e.parentSessionId);
}
function uw(e) {
  const a = /* @__PURE__ */ new Map();
  for (const r of e)
    Bc(r, e) && a.set(r.parentSessionId, [...a.get(r.parentSessionId) ?? [], r]);
  return a.size ? e.filter((r) => !Bc(r, e)).flatMap((r) => [r, ...a.get(r.id) ?? []]) : e;
}
const qs = 6, Pm = 8;
function dw(e, a = {}) {
  const { minWidth: r = 220, align: s = "right", minSpaceAbove: i = 100 } = a, c = e.getBoundingClientRect(), d = window.innerWidth, u = window.innerHeight, m = s === "right" ? { right: Math.max(0, d - c.right) } : { left: Math.max(0, c.left) }, b = c.top - qs - Pm, v = u - c.bottom - qs - Pm;
  return b >= i ? {
    position: "fixed",
    bottom: u - c.top + qs,
    ...m,
    minWidth: r,
    maxHeight: Math.min(b, u * 0.75),
    overflowY: "auto"
  } : {
    position: "fixed",
    top: c.bottom + qs,
    ...m,
    minWidth: r,
    maxHeight: Math.min(v, u * 0.75),
    overflowY: "auto"
  };
}
function Sh(e, a, r, s) {
  ht(() => {
    if (!e) return;
    function i(d) {
      const u = d.target, m = r.current?.contains(u) ?? !1, b = s.current?.contains(u) ?? !1;
      !m && !b && a(!1);
    }
    function c(d) {
      d.key === "Escape" && a(!1);
    }
    return document.addEventListener("mousedown", i), document.addEventListener("keydown", c), () => {
      document.removeEventListener("mousedown", i), document.removeEventListener("keydown", c);
    };
  }, [e]);
}
function fw({ icon: e, fallback: a }) {
  const [r, s] = U.useState(!1);
  return ht(() => s(!1), [e]), !e || r ? /* @__PURE__ */ B.jsx(B.Fragment, { children: a }) : /* @__PURE__ */ B.jsx("img", { src: e, alt: "", width: 14, height: 14, className: "size-[14px] rounded-[2px] object-contain", referrerPolicy: "no-referrer", onError: () => s(!0) });
}
const mw = ["application/zip", "application/x-tar", "application/gzip"];
function Eh(e) {
  const a = e ?? "";
  if (a.startsWith("image/")) return "image";
  if (a.startsWith("video/")) return "video";
  if (a.startsWith("audio/")) return "audio";
  if (a === "application/pdf") return "pdf";
  if (mw.includes(a)) return "archive";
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
const pw = 50 * 1024 * 1024, tp = 1.25, hw = 0.05, gw = 16384, bw = "inline-flex items-center justify-center", Ls = Ct(Cr, bw, "min-h-8 min-w-8 px-2 text-[0.75rem] max-[700px]:min-h-11 max-[700px]:min-w-11"), fc = Ct(Cr, "inline-flex min-h-8 items-center px-2"), vw = { pdf: "PDF document", audio: "Audio", video: "Video" };
let yw = 0;
function xw(e) {
  return e < 1024 ? `${e} B` : e < 1024 * 1024 ? `${Math.max(1, Math.round(e / 1024))} KB` : `${(e / (1024 * 1024)).toFixed(1)} MB`;
}
function ww(e, a, r) {
  const s = a ? Math.min(8, gw / Math.max(a.width, a.height)) : 1, i = r === "in" ? e * tp : r === "out" ? e / tp : 1;
  return Math.min(s, Math.max(Math.min(hw, s), i));
}
function _w(e, a) {
  return typeof e != "string" || !e.startsWith("/") ? null : `${e.replace(/\/+$/, "")}/${a.replace(/^\/+/, "")}`;
}
function kw({ media: e, workspaceId: a, metadata: r, onFail: s }) {
  const i = U.useMemo(() => `media-${++yw}`, []), [c, d] = U.useState(null), [u, m] = U.useState("fit");
  ht(() => {
    let k = !0;
    return e.open(i, { workspaceId: a, path: r.path, mediaType: r.mediaType ?? "", size: r.size }).then((T) => {
      k && d(T ?? { width: 0, height: 0 });
    }, (T) => {
      k && s(String(T?.message ?? T));
    }), () => {
      k = !1, e.release(i);
    };
  }, [i]), ht(() => {
    e.setZoom(i, u === "fit" ? null : u);
  }, [i, u]);
  const b = c !== null && c.width > 0 && c.height > 0, v = () => u !== "fit" ? u : e.fitScale(i) ?? 1, h = (k) => m(ww(v(), c, k)), g = (k) => {
    if (!(k.metaKey || k.ctrlKey || k.altKey || !b)) {
      if (k.key === "+" || k.key === "=") h("in");
      else if (k.key === "-") h("out");
      else if (k.key === "0") h("actual");
      else return;
      k.preventDefault();
    }
  }, y = u === "fit" ? "Fit" : `${Math.round(u * 100)}%`;
  return U.createElement(
    "div",
    { className: "flex min-h-0 min-w-0 flex-1 flex-col", "data-testid": "workspace-image-viewer" },
    U.createElement(
      "div",
      { className: "flex shrink-0 flex-wrap items-center gap-1 px-3 py-1 text-[0.72rem] text-subtext-0", role: "toolbar", "aria-label": "Image view" },
      U.createElement("button", { type: "button", className: Ls, "aria-label": "Zoom out", title: "Zoom out (-)", disabled: !b, onClick: () => h("out") }, "−"),
      U.createElement("button", { type: "button", className: Ls, "aria-label": "Zoom in", title: "Zoom in (+)", disabled: !b, onClick: () => h("in") }, "+"),
      U.createElement("button", { type: "button", className: Ct(Ls, u === "fit" && "text-fg"), "aria-pressed": u === "fit", onClick: () => m("fit") }, "Fit"),
      U.createElement("button", { type: "button", className: Ct(Ls, u === 1 && "text-fg"), "aria-pressed": u === 1, title: "Actual size (0)", disabled: !b, onClick: () => h("actual") }, "100%"),
      U.createElement("span", { role: "status", className: "px-1", "data-testid": "workspace-image-info" }, b ? `${c.width} × ${c.height} · ${y}` : "")
    ),
    U.createElement("div", {
      className: "flex min-h-0 min-w-0 flex-1",
      tabIndex: 0,
      "aria-label": `${r.name} image. Plus and minus zoom, 0 shows actual size, arrow keys pan.`,
      onKeyDown: g
    }, c === null ? U.createElement("span", { className: "m-auto text-[0.8rem] text-subtext-0", role: "status" }, "Loading…") : U.createElement("div", { className: "relative min-h-0 min-w-0 flex-1", "data-perch-engine": "image", "data-perch-key": i, "data-testid": "workspace-file-image" }))
  );
}
function Sw({ workspaceId: e, metadata: a, perch: r }) {
  const [s, i] = U.useState(!1), c = r.mediaFile?.(e, a.path) ?? { root: null, extraction: null }, d = c.extraction, u = Eh(a.mediaType), m = _w(c.root, a.path), b = m === null, v = u === "archive", h = u === "image" && a.size > pw, g = u !== void 0 && !v && !b && !h;
  let y = "Open this file in Quick Look or its default app.";
  b ? y = "Use your SSH tools to download this file. Perch will not open a remote path on this machine." : v && (y = "Extract into a new folder beside this archive. Existing files are never overwritten.");
  let k = "No preview for this file type";
  b ? k = "Remote media is not available yet" : v ? k = "Compressed archive" : h ? (k = "Image too large to preview", y = `This image is ${Math.round(a.size / 1048576)} MB. Open it in Quick Look or its default app.`) : s && (k = "Preview unavailable", u === "image" && (y = "The image may be corrupt or in a format Perch cannot decode. Open it in Quick Look or its default app."));
  const T = (Y) => {
    try {
      r.media[Y](m);
    } catch (E) {
      console.error(`perch-media ${Y}: ${E?.message ?? E}`);
    }
  }, C = u === "pdf" || u === "audio" || u === "video";
  return U.createElement(
    "section",
    { className: "flex min-h-0 min-w-0 flex-1 flex-col", "aria-label": `Previewing ${a.path}`, "data-testid": "workspace-file-asset" },
    U.createElement(
      "header",
      { className: "flex shrink-0 flex-wrap items-center gap-2 px-3 py-2 text-[0.75rem]" },
      U.createElement("strong", { className: "min-w-0 flex-1 truncate", title: a.path }, a.path),
      v && U.createElement(
        "button",
        { type: "button", className: fc, disabled: d?.state === "loading", onClick: () => r.command("files.extract", { workspaceId: e, path: a.path }) },
        d?.state === "loading" ? "Extracting…" : "Extract"
      ),
      !b && U.createElement("button", { type: "button", className: fc, onClick: () => T("quickLook") }, "Quick Look"),
      !b && U.createElement("button", { type: "button", className: fc, onClick: () => T("openDefault") }, "Open with Default App")
    ),
    d?.state === "ready" && U.createElement("p", { role: "status", className: "m-0 px-3 py-2 text-[0.75rem] text-subtext-0" }, `Extracted to ${d.destination}. Find it in the file tree.`),
    d?.state === "error" && U.createElement("p", { role: "alert", className: "m-0 px-3 py-2 text-[0.75rem] text-red" }, d.error),
    !g || s ? U.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0" },
      U.createElement("strong", { className: "text-fg" }, k),
      U.createElement("span", null, y)
    ) : u === "image" ? U.createElement(kw, { media: r.media, workspaceId: e, metadata: a, onFail: () => i(!0) }) : C && U.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0", "data-testid": "workspace-file-card" },
      U.createElement("strong", { className: "text-fg" }, a.name),
      U.createElement("span", null, `${vw[u]} · ${xw(a.size)}`),
      U.createElement("span", null, "Perch does not play or render this file. Open it in Quick Look or its default app.")
    )
  );
}
function Ew(e, a = !1) {
  const r = e.toLowerCase();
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
  }, c = e.includes(".") && Object.hasOwn(i, s) ? i[s] : void 0;
  return c ? { kind: "language", tone: c[1], text: c[0] } : /\.(html?|vue|svelte)$/.test(r) ? { kind: "code", tone: "text-peach" } : { kind: "file", tone: "text-subtext-0" };
}
const Nw = {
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
function zw({ name: e, directory: a = !1, open: r = !1 }) {
  const { kind: s, tone: i, text: c } = Ew(e, a);
  return /* @__PURE__ */ B.jsxs("svg", { className: Ct("size-[calc(14px*var(--zoom,1))] shrink-0", i), "data-file-icon": s, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.25", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    s === "react" ? /* @__PURE__ */ B.jsxs(B.Fragment, { children: [
      /* @__PURE__ */ B.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5" }),
      /* @__PURE__ */ B.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(60 8 8)" }),
      /* @__PURE__ */ B.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(120 8 8)" }),
      /* @__PURE__ */ B.jsx("circle", { cx: "8", cy: "8", r: "1" })
    ] }) : c ? /* @__PURE__ */ B.jsx("text", { x: "8", y: "11", textAnchor: "middle", fill: "currentColor", stroke: "none", fontSize: "8", fontWeight: "600", fontFamily: "var(--font-mono)", children: c }) : /* @__PURE__ */ B.jsx("path", { d: s === "folder" && r ? "M2 5V3h4l2 2h5v2M2 7h13l-2 6H2z" : Nw[s] }),
    s === "branch" && /* @__PURE__ */ B.jsxs(B.Fragment, { children: [
      /* @__PURE__ */ B.jsx("circle", { cx: "4", cy: "3", r: "1.5" }),
      /* @__PURE__ */ B.jsx("circle", { cx: "4", cy: "13", r: "1.5" }),
      /* @__PURE__ */ B.jsx("circle", { cx: "12", cy: "3", r: "1.5" })
    ] }),
    s === "image" && /* @__PURE__ */ B.jsx("circle", { cx: "10.5", cy: "5", r: "1" })
  ] });
}
const Tw = { unmodified: "", modified: "M", added: "A", deleted: "D", renamed: "R", copied: "C", typeChanged: "T", untracked: "U", ignored: "I", conflicted: "!" }, ep = (e) => typeof e == "string" ? Tw[e] ?? "?" : "?", np = (e) => typeof e == "string" ? e === "unmodified" ? "unmodified" : e === "typeChanged" ? "type changed" : e : `unknown (${e.unknown})`;
function Nh(e) {
  const a = ep(e.index), r = ep(e.worktree), s = a === "!" || r === "!", i = s ? "!" : e.staged && e.unstaged ? `${a || "?"}/${r || "?"}` : e.staged ? a : r || a, c = `Git · Index: ${np(e.index)}; working tree: ${np(e.worktree)}${e.originalPath ? `; from ${e.originalPath}` : ""}`, d = s || i.includes("D") ? "text-red" : i === "U" || i === "A" || i === "C" ? "text-green" : i.includes("?") || i === "I" ? "text-subtext-0" : "text-yellow";
  return { label: i, title: c, tone: d };
}
function Cw(e) {
  const a = /* @__PURE__ */ new Map();
  for (const r of e) {
    const s = r.path.replace(/\/+$/, "");
    if (a.set(s, { ...a.get(s), entry: r }), !Nh(r).label || r.index === "ignored" || r.worktree === "ignored") continue;
    const i = [s];
    r.originalPath && (r.index === "renamed" || r.worktree === "renamed") && i.push(r.originalPath);
    for (const c of i) {
      let d = c.lastIndexOf("/");
      for (; d > 0; ) {
        const u = c.slice(0, d), m = a.get(u);
        a.set(u, { ...m, containsChanges: !0, conflicted: m?.conflicted || r.index === "conflicted" || r.worktree === "conflicted" }), d = u.lastIndexOf("/");
      }
    }
  }
  return a;
}
function Mw({ decoration: e, directory: a = !1 }) {
  if (!e) return null;
  if (a && e.containsChanges) return /* @__PURE__ */ B.jsx("span", { className: Ct("ml-1 size-1 shrink-0 rounded-full", e.conflicted ? "bg-red" : "bg-yellow"), role: "img", "aria-label": e.conflicted ? "Contains Git conflicts" : "Contains Git changes", title: e.conflicted ? "Contains Git conflicts" : "Contains Git changes", "data-testid": "file-git-summary" });
  if (!e.entry) return null;
  const { label: r, title: s, tone: i } = Nh(e.entry);
  return r ? /* @__PURE__ */ B.jsx("span", { className: Ct("ml-1 shrink-0 text-[10px] tabular-nums [font-family:var(--font-mono)]", i), "aria-label": s, title: s, "data-testid": "file-git-marker", children: r }) : null;
}
const jw = "mode-switch group ml-auto flex items-center gap-[0.4rem] bg-transparent p-[0.2rem] [border:none] [font-family:inherit]", zh = "text-[0.72rem] font-semibold tracking-[0.03em] text-overlay-1 uppercase [transition:color_0.15s_ease]", Aw = `${zh} group-aria-[checked=false]:text-accent`, Ow = `${zh} group-aria-checked:text-accent`, Rw = "relative h-[1.3rem] w-[2.4rem] shrink-0 rounded-[999px] border border-overlay-0 bg-surface-1 [transition:background_0.15s_ease] group-aria-checked:border-accent group-aria-checked:bg-panel-bg", Dw = "absolute top-px left-px h-[1.1rem] w-[1.1rem] rounded-[50%] bg-fg [box-shadow:0_1px_2px_rgba(0,0,0,0.3)] [transition:transform_0.15s_ease,background_0.15s_ease] group-aria-checked:bg-accent group-aria-checked:[transform:translateX(1.1rem)]";
function Bw({
  mode: e,
  onChange: a,
  testId: r = "mode-switch",
  disabled: s = !1
}) {
  const i = e === "cli";
  return /* @__PURE__ */ B.jsxs(
    "button",
    {
      type: "button",
      className: jw,
      "data-testid": r,
      role: "switch",
      "aria-checked": i,
      "aria-label": "Toggle UI / CLI mode",
      disabled: s,
      onClick: () => a(i ? "ui" : "cli"),
      children: [
        /* @__PURE__ */ B.jsx("span", { className: Ct("mode-switch__label mode-switch__label--ui", Aw), children: "UI" }),
        /* @__PURE__ */ B.jsx("span", { className: Ct("mode-switch__track", Rw), children: /* @__PURE__ */ B.jsx("span", { className: Ct("mode-switch__thumb", Dw) }) }),
        /* @__PURE__ */ B.jsx("span", { className: Ct("mode-switch__label mode-switch__label--cli", Ow), children: "CLI" })
      ]
    }
  );
}
const Nl = function(e, a) {
  let i = e;
  const c = pr[a];
  let d = null, u = 0, m = null;
  const b = [], v = {}, h = function(_, x) {
    u = i * 4 + 17, d = (function(N) {
      const R = new Array(N);
      for (let z = 0; z < N; z += 1) {
        R[z] = new Array(N);
        for (let O = 0; O < N; O += 1)
          R[z][O] = null;
      }
      return R;
    })(u), g(0, 0), g(u - 7, 0), g(0, u - 7), T(), k(), Y(_, x), i >= 7 && C(_), m == null && (m = K(i, c, b)), E(m, x);
  }, g = function(_, x) {
    for (let N = -1; N <= 7; N += 1)
      if (!(_ + N <= -1 || u <= _ + N))
        for (let R = -1; R <= 7; R += 1)
          x + R <= -1 || u <= x + R || (0 <= N && N <= 6 && (R == 0 || R == 6) || 0 <= R && R <= 6 && (N == 0 || N == 6) || 2 <= N && N <= 4 && 2 <= R && R <= 4 ? d[_ + N][x + R] = !0 : d[_ + N][x + R] = !1);
  }, y = function() {
    let _ = 0, x = 0;
    for (let N = 0; N < 8; N += 1) {
      h(!0, N);
      const R = da.getLostPoint(v);
      (N == 0 || _ > R) && (_ = R, x = N);
    }
    return x;
  }, k = function() {
    for (let _ = 8; _ < u - 8; _ += 1)
      d[_][6] == null && (d[_][6] = _ % 2 == 0);
    for (let _ = 8; _ < u - 8; _ += 1)
      d[6][_] == null && (d[6][_] = _ % 2 == 0);
  }, T = function() {
    const _ = da.getPatternPosition(i);
    for (let x = 0; x < _.length; x += 1)
      for (let N = 0; N < _.length; N += 1) {
        const R = _[x], z = _[N];
        if (d[R][z] == null)
          for (let O = -2; O <= 2; O += 1)
            for (let H = -2; H <= 2; H += 1)
              O == -2 || O == 2 || H == -2 || H == 2 || O == 0 && H == 0 ? d[R + O][z + H] = !0 : d[R + O][z + H] = !1;
      }
  }, C = function(_) {
    const x = da.getBCHTypeNumber(i);
    for (let N = 0; N < 18; N += 1) {
      const R = !_ && (x >> N & 1) == 1;
      d[Math.floor(N / 3)][N % 3 + u - 8 - 3] = R;
    }
    for (let N = 0; N < 18; N += 1) {
      const R = !_ && (x >> N & 1) == 1;
      d[N % 3 + u - 8 - 3][Math.floor(N / 3)] = R;
    }
  }, Y = function(_, x) {
    const N = c << 3 | x, R = da.getBCHTypeInfo(N);
    for (let z = 0; z < 15; z += 1) {
      const O = !_ && (R >> z & 1) == 1;
      z < 6 ? d[z][8] = O : z < 8 ? d[z + 1][8] = O : d[u - 15 + z][8] = O;
    }
    for (let z = 0; z < 15; z += 1) {
      const O = !_ && (R >> z & 1) == 1;
      z < 8 ? d[8][u - z - 1] = O : z < 9 ? d[8][15 - z - 1 + 1] = O : d[8][15 - z - 1] = O;
    }
    d[u - 8][8] = !_;
  }, E = function(_, x) {
    let N = -1, R = u - 1, z = 7, O = 0;
    const H = da.getMaskFunction(x);
    for (let j = u - 1; j > 0; j -= 2)
      for (j == 6 && (j -= 1); ; ) {
        for (let L = 0; L < 2; L += 1)
          if (d[R][j - L] == null) {
            let A = !1;
            O < _.length && (A = (_[O] >>> z & 1) == 1), H(R, j - L) && (A = !A), d[R][j - L] = A, z -= 1, z == -1 && (O += 1, z = 7);
          }
        if (R += N, R < 0 || u <= R) {
          R -= N, N = -N;
          break;
        }
      }
  }, X = function(_, x) {
    let N = 0, R = 0, z = 0;
    const O = new Array(x.length), H = new Array(x.length);
    for (let M = 0; M < x.length; M += 1) {
      const q = x[M].dataCount, W = x[M].totalCount - q;
      R = Math.max(R, q), z = Math.max(z, W), O[M] = new Array(q);
      for (let P = 0; P < O[M].length; P += 1)
        O[M][P] = 255 & _.getBuffer()[P + N];
      N += q;
      const $ = da.getErrorCorrectPolynomial(W), G = kr(O[M], $.getLength() - 1).mod($);
      H[M] = new Array($.getLength() - 1);
      for (let P = 0; P < H[M].length; P += 1) {
        const et = P + G.getLength() - H[M].length;
        H[M][P] = et >= 0 ? G.getAt(et) : 0;
      }
    }
    let j = 0;
    for (let M = 0; M < x.length; M += 1)
      j += x[M].totalCount;
    const L = new Array(j);
    let A = 0;
    for (let M = 0; M < R; M += 1)
      for (let q = 0; q < x.length; q += 1)
        M < O[q].length && (L[A] = O[q][M], A += 1);
    for (let M = 0; M < z; M += 1)
      for (let q = 0; q < x.length; q += 1)
        M < H[q].length && (L[A] = H[q][M], A += 1);
    return L;
  }, K = function(_, x, N) {
    const R = ap.getRSBlocks(_, x), z = lp();
    for (let H = 0; H < N.length; H += 1) {
      const j = N[H];
      z.put(j.getMode(), 4), z.put(j.getLength(), da.getLengthInBits(j.getMode(), _)), j.write(z);
    }
    let O = 0;
    for (let H = 0; H < R.length; H += 1)
      O += R[H].dataCount;
    if (z.getLengthInBits() > O * 8)
      throw "code length overflow. (" + z.getLengthInBits() + ">" + O * 8 + ")";
    for (z.getLengthInBits() + 4 <= O * 8 && z.put(0, 4); z.getLengthInBits() % 8 != 0; )
      z.putBit(!1);
    for (; !(z.getLengthInBits() >= O * 8 || (z.put(236, 8), z.getLengthInBits() >= O * 8)); )
      z.put(17, 8);
    return X(z, R);
  };
  v.addData = function(_, x) {
    x = x || "Byte";
    let N = null;
    switch (x) {
      case "Numeric":
        N = Hw(_);
        break;
      case "Alphanumeric":
        N = Uw(_);
        break;
      case "Byte":
        N = qw(_);
        break;
      case "Kanji":
        N = Lw(_);
        break;
      default:
        throw "mode:" + x;
    }
    b.push(N), m = null;
  }, v.isDark = function(_, x) {
    if (_ < 0 || u <= _ || x < 0 || u <= x)
      throw _ + "," + x;
    return d[_][x];
  }, v.getModuleCount = function() {
    return u;
  }, v.make = function() {
    if (i < 1) {
      let _ = 1;
      for (; _ < 40; _++) {
        const x = ap.getRSBlocks(_, c), N = lp();
        for (let z = 0; z < b.length; z++) {
          const O = b[z];
          N.put(O.getMode(), 4), N.put(O.getLength(), da.getLengthInBits(O.getMode(), _)), O.write(N);
        }
        let R = 0;
        for (let z = 0; z < x.length; z++)
          R += x[z].dataCount;
        if (N.getLengthInBits() <= R * 8)
          break;
      }
      i = _;
    }
    h(!1, y());
  }, v.createTableTag = function(_, x) {
    _ = _ || 2, x = typeof x > "u" ? _ * 4 : x;
    let N = "";
    N += '<table style="', N += " border-width: 0px; border-style: none;", N += " border-collapse: collapse;", N += " padding: 0px; margin: " + x + "px;", N += '">', N += "<tbody>";
    for (let R = 0; R < v.getModuleCount(); R += 1) {
      N += "<tr>";
      for (let z = 0; z < v.getModuleCount(); z += 1)
        N += '<td style="', N += " border-width: 0px; border-style: none;", N += " border-collapse: collapse;", N += " padding: 0px; margin: 0px;", N += " width: " + _ + "px;", N += " height: " + _ + "px;", N += " background-color: ", N += v.isDark(R, z) ? "#000000" : "#ffffff", N += ";", N += '"/>';
      N += "</tr>";
    }
    return N += "</tbody>", N += "</table>", N;
  }, v.createSvgTag = function(_, x, N, R) {
    let z = {};
    typeof arguments[0] == "object" && (z = arguments[0], _ = z.cellSize, x = z.margin, N = z.alt, R = z.title), _ = _ || 2, x = typeof x > "u" ? _ * 4 : x, N = typeof N == "string" ? { text: N } : N || {}, N.text = N.text || null, N.id = N.text ? N.id || "qrcode-description" : null, R = typeof R == "string" ? { text: R } : R || {}, R.text = R.text || null, R.id = R.text ? R.id || "qrcode-title" : null;
    const O = v.getModuleCount() * _ + x * 2;
    let H, j, L, A, M = "", q;
    for (q = "l" + _ + ",0 0," + _ + " -" + _ + ",0 0,-" + _ + "z ", M += '<svg version="1.1" xmlns="http://www.w3.org/2000/svg"', M += z.scalable ? "" : ' width="' + O + 'px" height="' + O + 'px"', M += ' viewBox="0 0 ' + O + " " + O + '" ', M += ' preserveAspectRatio="xMinYMin meet"', M += R.text || N.text ? ' role="img" aria-labelledby="' + V([R.id, N.id].join(" ").trim()) + '"' : "", M += ">", M += R.text ? '<title id="' + V(R.id) + '">' + V(R.text) + "</title>" : "", M += N.text ? '<description id="' + V(N.id) + '">' + V(N.text) + "</description>" : "", M += '<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>', M += '<path d="', L = 0; L < v.getModuleCount(); L += 1)
      for (A = L * _ + x, H = 0; H < v.getModuleCount(); H += 1)
        v.isDark(L, H) && (j = H * _ + x, M += "M" + j + "," + A + q);
    return M += '" stroke="transparent" fill="black"/>', M += "</svg>", M;
  }, v.createDataURL = function(_, x) {
    _ = _ || 2, x = typeof x > "u" ? _ * 4 : x;
    const N = v.getModuleCount() * _ + x * 2, R = x, z = N - x;
    return Vw(N, N, function(O, H) {
      if (R <= O && O < z && R <= H && H < z) {
        const j = Math.floor((O - R) / _), L = Math.floor((H - R) / _);
        return v.isDark(L, j) ? 0 : 1;
      } else
        return 1;
    });
  }, v.createImgTag = function(_, x, N) {
    _ = _ || 2, x = typeof x > "u" ? _ * 4 : x;
    const R = v.getModuleCount() * _ + x * 2;
    let z = "";
    return z += "<img", z += ' src="', z += v.createDataURL(_, x), z += '"', z += ' width="', z += R, z += '"', z += ' height="', z += R, z += '"', N && (z += ' alt="', z += V(N), z += '"'), z += "/>", z;
  };
  const V = function(_) {
    let x = "";
    for (let N = 0; N < _.length; N += 1) {
      const R = _.charAt(N);
      switch (R) {
        case "<":
          x += "&lt;";
          break;
        case ">":
          x += "&gt;";
          break;
        case "&":
          x += "&amp;";
          break;
        case '"':
          x += "&quot;";
          break;
        default:
          x += R;
          break;
      }
    }
    return x;
  }, J = function(_) {
    _ = typeof _ > "u" ? 2 : _;
    const N = v.getModuleCount() * 1 + _ * 2, R = _, z = N - _;
    let O, H, j, L, A;
    const M = {
      "██": "█",
      "█ ": "▀",
      " █": "▄",
      "  ": " "
    }, q = {
      "██": "▀",
      "█ ": "▀",
      " █": " ",
      "  ": " "
    };
    let W = "";
    for (O = 0; O < N; O += 2) {
      for (j = Math.floor((O - R) / 1), L = Math.floor((O + 1 - R) / 1), H = 0; H < N; H += 1)
        A = "█", R <= H && H < z && R <= O && O < z && v.isDark(j, Math.floor((H - R) / 1)) && (A = " "), R <= H && H < z && R <= O + 1 && O + 1 < z && v.isDark(L, Math.floor((H - R) / 1)) ? A += " " : A += "█", W += _ < 1 && O + 1 >= z ? q[A] : M[A];
      W += `
`;
    }
    return N % 2 && _ > 0 ? W.substring(0, W.length - N - 1) + Array(N + 1).join("▀") : W.substring(0, W.length - 1);
  };
  return v.createASCII = function(_, x) {
    if (_ = _ || 1, _ < 2)
      return J(x);
    _ -= 1, x = typeof x > "u" ? _ * 2 : x;
    const N = v.getModuleCount() * _ + x * 2, R = x, z = N - x;
    let O, H, j, L;
    const A = Array(_ + 1).join("██"), M = Array(_ + 1).join("  ");
    let q = "", W = "";
    for (O = 0; O < N; O += 1) {
      for (j = Math.floor((O - R) / _), W = "", H = 0; H < N; H += 1)
        L = 1, R <= H && H < z && R <= O && O < z && v.isDark(j, Math.floor((H - R) / _)) && (L = 0), W += L ? A : M;
      for (j = 0; j < _; j += 1)
        q += W + `
`;
    }
    return q.substring(0, q.length - 1);
  }, v.renderTo2dContext = function(_, x) {
    x = x || 2;
    const N = v.getModuleCount();
    for (let R = 0; R < N; R++)
      for (let z = 0; z < N; z++)
        _.fillStyle = v.isDark(R, z) ? "black" : "white", _.fillRect(z * x, R * x, x, x);
  }, v;
};
Nl.stringToBytes = function(e) {
  const a = [];
  for (let r = 0; r < e.length; r += 1) {
    const s = e.charCodeAt(r);
    a.push(s & 255);
  }
  return a;
};
Nl.createStringToBytes = function(e, a) {
  const r = (function() {
    const i = Yw(e), c = function() {
      const m = i.read();
      if (m == -1) throw "eof";
      return m;
    };
    let d = 0;
    const u = {};
    for (; ; ) {
      const m = i.read();
      if (m == -1) break;
      const b = c(), v = c(), h = c(), g = String.fromCharCode(m << 8 | b), y = v << 8 | h;
      u[g] = y, d += 1;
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
        const m = r[i.charAt(d)];
        typeof m == "number" ? (m & 255) == m ? c.push(m) : (c.push(m >>> 8), c.push(m & 255)) : c.push(s);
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
}, pr = {
  L: 1,
  M: 0,
  Q: 3,
  H: 2
}, ua = {
  PATTERN000: 0,
  PATTERN001: 1,
  PATTERN010: 2,
  PATTERN011: 3,
  PATTERN100: 4,
  PATTERN101: 5,
  PATTERN110: 6,
  PATTERN111: 7
}, da = (function() {
  const e = [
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
    return e[d - 1];
  }, i.getMaskFunction = function(d) {
    switch (d) {
      case ua.PATTERN000:
        return function(u, m) {
          return (u + m) % 2 == 0;
        };
      case ua.PATTERN001:
        return function(u, m) {
          return u % 2 == 0;
        };
      case ua.PATTERN010:
        return function(u, m) {
          return m % 3 == 0;
        };
      case ua.PATTERN011:
        return function(u, m) {
          return (u + m) % 3 == 0;
        };
      case ua.PATTERN100:
        return function(u, m) {
          return (Math.floor(u / 2) + Math.floor(m / 3)) % 2 == 0;
        };
      case ua.PATTERN101:
        return function(u, m) {
          return u * m % 2 + u * m % 3 == 0;
        };
      case ua.PATTERN110:
        return function(u, m) {
          return (u * m % 2 + u * m % 3) % 2 == 0;
        };
      case ua.PATTERN111:
        return function(u, m) {
          return (u * m % 3 + (u + m) % 2) % 2 == 0;
        };
      default:
        throw "bad maskPattern:" + d;
    }
  }, i.getErrorCorrectPolynomial = function(d) {
    let u = kr([1], 0);
    for (let m = 0; m < d; m += 1)
      u = u.multiply(kr([1, fa.gexp(m)], 0));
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
    let m = 0;
    for (let h = 0; h < u; h += 1)
      for (let g = 0; g < u; g += 1) {
        let y = 0;
        const k = d.isDark(h, g);
        for (let T = -1; T <= 1; T += 1)
          if (!(h + T < 0 || u <= h + T))
            for (let C = -1; C <= 1; C += 1)
              g + C < 0 || u <= g + C || T == 0 && C == 0 || k == d.isDark(h + T, g + C) && (y += 1);
        y > 5 && (m += 3 + y - 5);
      }
    for (let h = 0; h < u - 1; h += 1)
      for (let g = 0; g < u - 1; g += 1) {
        let y = 0;
        d.isDark(h, g) && (y += 1), d.isDark(h + 1, g) && (y += 1), d.isDark(h, g + 1) && (y += 1), d.isDark(h + 1, g + 1) && (y += 1), (y == 0 || y == 4) && (m += 3);
      }
    for (let h = 0; h < u; h += 1)
      for (let g = 0; g < u - 6; g += 1)
        d.isDark(h, g) && !d.isDark(h, g + 1) && d.isDark(h, g + 2) && d.isDark(h, g + 3) && d.isDark(h, g + 4) && !d.isDark(h, g + 5) && d.isDark(h, g + 6) && (m += 40);
    for (let h = 0; h < u; h += 1)
      for (let g = 0; g < u - 6; g += 1)
        d.isDark(g, h) && !d.isDark(g + 1, h) && d.isDark(g + 2, h) && d.isDark(g + 3, h) && d.isDark(g + 4, h) && !d.isDark(g + 5, h) && d.isDark(g + 6, h) && (m += 40);
    let b = 0;
    for (let h = 0; h < u; h += 1)
      for (let g = 0; g < u; g += 1)
        d.isDark(g, h) && (b += 1);
    const v = Math.abs(100 * b / u / u - 50) / 5;
    return m += v * 10, m;
  }, i;
})(), fa = (function() {
  const e = new Array(256), a = new Array(256);
  for (let s = 0; s < 8; s += 1)
    e[s] = 1 << s;
  for (let s = 8; s < 256; s += 1)
    e[s] = e[s - 4] ^ e[s - 5] ^ e[s - 6] ^ e[s - 8];
  for (let s = 0; s < 255; s += 1)
    a[e[s]] = s;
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
    return e[s];
  }, r;
})(), kr = function(e, a) {
  if (typeof e.length > "u")
    throw e.length + "/" + a;
  const r = (function() {
    let i = 0;
    for (; i < e.length && e[i] == 0; )
      i += 1;
    const c = new Array(e.length - i + a);
    for (let d = 0; d < e.length - i; d += 1)
      c[d] = e[d + i];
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
        c[d + u] ^= fa.gexp(fa.glog(s.getAt(d)) + fa.glog(i.getAt(u)));
    return kr(c, 0);
  }, s.mod = function(i) {
    if (s.getLength() - i.getLength() < 0)
      return s;
    const c = fa.glog(s.getAt(0)) - fa.glog(i.getAt(0)), d = new Array(s.getLength());
    for (let u = 0; u < s.getLength(); u += 1)
      d[u] = s.getAt(u);
    for (let u = 0; u < i.getLength(); u += 1)
      d[u] ^= fa.gexp(fa.glog(i.getAt(u)) + c);
    return kr(d, 0).mod(i);
  }, s;
}, ap = (function() {
  const e = [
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
      case pr.L:
        return e[(i - 1) * 4 + 0];
      case pr.M:
        return e[(i - 1) * 4 + 1];
      case pr.Q:
        return e[(i - 1) * 4 + 2];
      case pr.H:
        return e[(i - 1) * 4 + 3];
      default:
        return;
    }
  };
  return r.getRSBlocks = function(i, c) {
    const d = s(i, c);
    if (typeof d > "u")
      throw "bad rs block @ typeNumber:" + i + "/errorCorrectionLevel:" + c;
    const u = d.length / 3, m = [];
    for (let b = 0; b < u; b += 1) {
      const v = d[b * 3 + 0], h = d[b * 3 + 1], g = d[b * 3 + 2];
      for (let y = 0; y < v; y += 1)
        m.push(a(h, g));
    }
    return m;
  }, r;
})(), lp = function() {
  const e = [];
  let a = 0;
  const r = {};
  return r.getBuffer = function() {
    return e;
  }, r.getAt = function(s) {
    const i = Math.floor(s / 8);
    return (e[i] >>> 7 - s % 8 & 1) == 1;
  }, r.put = function(s, i) {
    for (let c = 0; c < i; c += 1)
      r.putBit((s >>> i - c - 1 & 1) == 1);
  }, r.getLengthInBits = function() {
    return a;
  }, r.putBit = function(s) {
    const i = Math.floor(a / 8);
    e.length <= i && e.push(0), s && (e[i] |= 128 >>> a % 8), a += 1;
  }, r;
}, Hw = function(e) {
  const a = we.MODE_NUMBER, r = e, s = {};
  s.getMode = function() {
    return a;
  }, s.getLength = function(d) {
    return r.length;
  }, s.write = function(d) {
    const u = r;
    let m = 0;
    for (; m + 2 < u.length; )
      d.put(i(u.substring(m, m + 3)), 10), m += 3;
    m < u.length && (u.length - m == 1 ? d.put(i(u.substring(m, m + 1)), 4) : u.length - m == 2 && d.put(i(u.substring(m, m + 2)), 7));
  };
  const i = function(d) {
    let u = 0;
    for (let m = 0; m < d.length; m += 1)
      u = u * 10 + c(d.charAt(m));
    return u;
  }, c = function(d) {
    if ("0" <= d && d <= "9")
      return d.charCodeAt(0) - 48;
    throw "illegal char :" + d;
  };
  return s;
}, Uw = function(e) {
  const a = we.MODE_ALPHA_NUM, r = e, s = {};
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
}, qw = function(e) {
  const a = we.MODE_8BIT_BYTE, r = Nl.stringToBytes(e), s = {};
  return s.getMode = function() {
    return a;
  }, s.getLength = function(i) {
    return r.length;
  }, s.write = function(i) {
    for (let c = 0; c < r.length; c += 1)
      i.put(r[c], 8);
  }, s;
}, Lw = function(e) {
  const a = we.MODE_KANJI, r = Nl.stringToBytes;
  (function(c, d) {
    const u = r(c);
    if (u.length != 2 || (u[0] << 8 | u[1]) != d)
      throw "sjis not supported.";
  })("友", 38726);
  const s = r(e), i = {};
  return i.getMode = function() {
    return a;
  }, i.getLength = function(c) {
    return ~~(s.length / 2);
  }, i.write = function(c) {
    const d = s;
    let u = 0;
    for (; u + 1 < d.length; ) {
      let m = (255 & d[u]) << 8 | 255 & d[u + 1];
      if (33088 <= m && m <= 40956)
        m -= 33088;
      else if (57408 <= m && m <= 60351)
        m -= 49472;
      else
        throw "illegal char at " + (u + 1) + "/" + m;
      m = (m >>> 8 & 255) * 192 + (m & 255), c.put(m, 13), u += 2;
    }
    if (u < d.length)
      throw "illegal char at " + (u + 1);
  }, i;
}, Th = function() {
  const e = [], a = {};
  return a.writeByte = function(r) {
    e.push(r & 255);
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
    return e;
  }, a.toString = function() {
    let r = "";
    r += "[";
    for (let s = 0; s < e.length; s += 1)
      s > 0 && (r += ","), r += e[s];
    return r += "]", r;
  }, a;
}, Gw = function() {
  let e = 0, a = 0, r = 0, s = "";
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
    for (e = e << 8 | u & 255, a += 8, r += 1; a >= 6; )
      c(e >>> a - 6), a -= 6;
  }, i.flush = function() {
    if (a > 0 && (c(e << 6 - a), e = 0, a = 0), r % 3 != 0) {
      const u = 3 - r % 3;
      for (let m = 0; m < u; m += 1)
        s += "=";
    }
  }, i.toString = function() {
    return s;
  }, i;
}, Yw = function(e) {
  const a = e;
  let r = 0, s = 0, i = 0;
  const c = {};
  c.read = function() {
    for (; i < 8; ) {
      if (r >= a.length) {
        if (i == 0)
          return -1;
        throw "unexpected end of file./" + i;
      }
      const m = a.charAt(r);
      if (r += 1, m == "=")
        return i = 0, -1;
      if (m.match(/^\s$/))
        continue;
      s = s << 6 | d(m.charCodeAt(0)), i += 6;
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
}, Kw = function(e, a) {
  const r = e, s = a, i = new Array(e * a), c = {};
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
    const y = {};
    return y.write = function(k, T) {
      if (k >>> T)
        throw "length over";
      for (; h + T >= 8; )
        v.writeByte(255 & (k << h | g)), T -= 8 - h, k >>>= 8 - h, g = 0, h = 0;
      g = k << h | g, h = h + T;
    }, y.flush = function() {
      h > 0 && v.writeByte(g);
    }, y;
  }, u = function(b) {
    const v = 1 << b, h = (1 << b) + 1;
    let g = b + 1;
    const y = m();
    for (let E = 0; E < v; E += 1)
      y.add(String.fromCharCode(E));
    y.add(String.fromCharCode(v)), y.add(String.fromCharCode(h));
    const k = Th(), T = d(k);
    T.write(v, g);
    let C = 0, Y = String.fromCharCode(i[C]);
    for (C += 1; C < i.length; ) {
      const E = String.fromCharCode(i[C]);
      C += 1, y.contains(Y + E) ? Y = Y + E : (T.write(y.indexOf(Y), g), y.size() < 4095 && (y.size() == 1 << g && (g += 1), y.add(Y + E)), Y = E);
    }
    return T.write(y.indexOf(Y), g), T.write(h, g), T.flush(), k.toByteArray();
  }, m = function() {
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
}, Vw = function(e, a, r) {
  const s = Kw(e, a);
  for (let u = 0; u < a; u += 1)
    for (let m = 0; m < e; m += 1)
      s.setPixel(m, u, r(m, u));
  const i = Th();
  s.write(i);
  const c = Gw(), d = i.toByteArray();
  for (let u = 0; u < d.length; u += 1)
    c.writeByte(d[u]);
  return c.flush(), "data:image/gif;base64," + c;
};
Nl.stringToBytes;
function Qw({ text: e }) {
  const { size: a, path: r } = U.useMemo(() => {
    const s = Nl(0, "M");
    s.addData(e), s.make();
    const i = s.getModuleCount();
    let c = "";
    for (let d = 0; d < i; d++)
      for (let u = 0; u < i; u++) s.isDark(d, u) && (c += `M${u} ${d}h1v1h-1z`);
    return { size: i, path: c };
  }, [e]);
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
const Sr = U.createContext(""), Hc = (e, a) => typeof e == "string" && e.toLowerCase().includes(a);
function Xw({ title: e, description: a, children: r, testId: s, ariaLabel: i }) {
  const c = U.useContext(Sr), d = c !== "" && Hc(e, c);
  return (
    // While searching, a group with no matching row (and no matching title) hides itself.
    /* @__PURE__ */ B.jsxs("section", { className: c && !d ? "mb-8 not-has-[[data-setting-row]]:hidden" : "mb-8", "data-testid": s, "aria-label": i, children: [
      e && /* @__PURE__ */ B.jsx("h3", { className: `m-0 text-[0.9rem] font-medium text-fg ${a ? "mb-1" : "mb-3"}`, children: e }),
      a && /* @__PURE__ */ B.jsx("p", { className: "m-0 mb-3 text-[0.8rem] text-subtext-0", children: a }),
      /* @__PURE__ */ B.jsx("div", { className: "rounded-ui bg-surface-0 px-4", children: /* @__PURE__ */ B.jsx(Sr.Provider, { value: d ? "" : c, children: r }) })
    ] })
  );
}
const Zw = /* @__PURE__ */ new Set(["input", "select", "textarea"]), Jw = (e, a) => {
  if (!U.isValidElement(e) || typeof e.type != "string" || !Zw.has(e.type)) return e;
  const r = e.props;
  return r["aria-label"] || r["aria-labelledby"] ? e : U.cloneElement(e, { "aria-labelledby": a });
};
function $w({ title: e, description: a, children: r, testId: s }) {
  const i = U.useContext(Sr), c = U.useId();
  return i && !Hc(e, i) && !Hc(a, i) ? null : /* @__PURE__ */ B.jsxs("div", { "data-setting-row": !0, "data-testid": s, className: "flex items-center justify-between gap-6 py-[0.8rem] max-[700px]:flex-wrap max-[700px]:gap-y-2", children: [
    /* @__PURE__ */ B.jsxs("div", { className: "min-w-0 max-[700px]:flex-1 max-[700px]:basis-56", children: [
      /* @__PURE__ */ B.jsx("div", { id: c, className: "text-[0.85rem] text-fg", children: e }),
      a && /* @__PURE__ */ B.jsx("div", { className: "mt-[0.15rem] text-[0.75rem] text-subtext-0", children: a })
    ] }),
    r && /* @__PURE__ */ B.jsx("div", { className: "flex shrink-0 items-center gap-2", children: U.Children.map(r, (d) => Jw(d, c)) })
  ] });
}
function Fw({ checked: e, onChange: a, testId: r, label: s, disabled: i }) {
  return /* @__PURE__ */ B.jsx(
    "input",
    {
      type: "checkbox",
      role: "switch",
      "aria-label": s,
      "data-testid": r,
      checked: e,
      disabled: i,
      onChange: (c) => a(c.target.checked),
      className: "relative h-[1.25rem] w-[2.25rem] shrink-0 cursor-pointer disabled:cursor-default disabled:opacity-[0.55] appearance-none rounded-full border border-overlay-1 bg-overlay-0 [transition:background_0.12s_ease] before:absolute before:top-[calc(0.15rem-1px)] before:left-[calc(0.15rem-1px)] before:h-[0.95rem] before:w-[0.95rem] before:rounded-full before:bg-fg before:content-[''] before:[transition:transform_0.12s_ease] checked:border-accent checked:bg-accent checked:before:translate-x-[1rem] checked:before:bg-panel-bg focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:2px]"
    }
  );
}
//! The Settings pages' shared parts for `@perch/sdk` 1.8 (`sdk.ts` re-exports and lists them). Each wraps the host
//! component or class string the pages are drawn with and owns no state. `SettingsGroup` and `SettingRow` are the
//! host's own, so the Settings search (`SettingsQuery`) filters a copy's rows exactly as it filters Perch's.
const Ww = () => U.useContext(Sr), Iw = {
  select: lu,
  selectHost: Jx,
  input: $x,
  inputPort: Fx,
  inputWide: Wx,
  addRow: Ix,
  list: Px,
  hostRow: ew,
  name: nw,
  addr: aw,
  muted: Xx,
  empty: Zx,
  primary: lw,
  secondary: rw,
  danger: sw,
  catalogToggle: Qx
};
//! State the host keeps for a resource rather than for one view of it (`useResourceState`, `@perch/sdk` 1.4): a
//! review's unsent commit message and comment, its pending batch and its operation id, keyed by the screen's
//! own name for the resource (`review:<workspace>:commit`). Every view and copy that names the same key shares the
//! value, and it outlives a reload or swap of the screen's code, a released hidden copy and the phone/desktop
//! layouts trading places. In memory: a page reload starts empty (durable drafts live in their own services).
const Pw = 512, _n = globalThis.__perchResources ??= /* @__PURE__ */ new Map(), yr = /* @__PURE__ */ new Map();
function Ch(e, a) {
  _n.delete(e), _n.set(e, a);
  for (const r of _n.keys()) {
    if (_n.size <= Pw) break;
    yr.get(r)?.size || _n.delete(r);
  }
}
function t4(e, a) {
  return _n.has(e) ? _n.get(e) : a;
}
function e4(e, a, r) {
  const s = t4(e, r), i = typeof a == "function" ? a(s) : a;
  if (!(_n.has(e) && Object.is(i, s))) {
    Ch(e, i);
    for (const c of [...yr.get(e) ?? []]) c();
  }
}
function n4(e, a) {
  if (typeof e != "string" || !e) throw new Error("useResourceState needs a non-empty key.");
  _n.has(e) || Ch(e, a);
  const r = U.useCallback((c) => {
    const d = yr.get(e) ?? /* @__PURE__ */ new Set();
    return yr.set(e, d), d.add(c), () => {
      d.delete(c), d.size || yr.delete(e);
    };
  }, [e]), s = U.useSyncExternalStore(r, () => _n.get(e)), i = U.useCallback((c) => e4(e, c, a), [e]);
  return [s, i];
}
const a4 = "[--radius:var(--radius-pane)] rounded-soft bg-surface-1/70 shadow-[0_6px_20px_rgba(0,0,0,0.3)] backdrop-blur-xl backdrop-saturate-150", l4 = "hover:bg-transparent hover:text-subtext-0 active:bg-surface-1 active:text-fg";
function r4(e, a = 48, r) {
  const s = r?.replace(/\/+$/, ""), i = s && e === s ? "~" : s && e.startsWith(`${s}/`) ? `~${e.slice(s.length)}` : e;
  if (i.length <= a) return i;
  const [c = "", ...d] = i.split("/"), u = [d.pop() ?? ""];
  for (; d.length && `${c}/…/${d[d.length - 1]}/${u.join("/")}`.length <= a; ) u.unshift(d.pop());
  const m = u.join("/"), b = a - c.length - 3;
  if (m.length <= b) return `${c}/…/${m}`;
  const v = Math.max(1, Math.floor((b - 1) / 2));
  return `${c}/…/${m.slice(0, Math.max(1, b - 1 - v))}…${m.slice(-v)}`;
}
//! The native `ws.ts` for the web's chat modules (`chatSession.ts` and what it imports): no socket of its own. A message
//! goes to the core through the window (`perch.chatExchange`): the agent's `agent.ui.*` and any that carries an input
//! lease (`generation`) on the agent tab's own terminal connection, which holds that lease, and the rest (an answer
//! that names no lease too) on the window's. The core's reply comes back to the modules' `onMessage` listeners under the request id they sent.
const Uc = /* @__PURE__ */ new Set(), rp = /* @__PURE__ */ new Set(), s4 = (e) => e.type.startsWith("agent.ui.") || e.generation !== void 0;
function di(e) {
  for (const a of [...Uc])
    try {
      a(e);
    } catch (r) {
      console.error(`chat: ${r?.message ?? r}`);
    }
}
let sp = null;
function i4() {
  const e = ct().chatBroadcasts(sp);
  sp = e.seq;
  for (const a of e.messages) di(a);
}
async function ou(e) {
  const a = await ct().chatExchange(e.sessionId ?? "", e, s4(e));
  return a && typeof a == "object" && e.requestId !== void 0 ? { ...a, requestId: e.requestId } : a;
}
const Zt = {
  send(e) {
    ou(e).then(di, (a) => {
      e.requestId !== void 0 && di({ type: "error", requestId: e.requestId, message: String(a?.message ?? a) });
    });
  },
  onMessage(e) {
    return Uc.add(e), () => Uc.delete(e);
  },
  // ponytail: the window's connection drops are not told here; a request the core never answers times out as the
  // web's does. Tell these listeners from `chatStore().connected` if a module needs the drop itself.
  onConnectionChange(e) {
    return rp.add(e), () => rp.delete(e);
  }
};
//! The native `store` for the web's chat modules: the parts of the web's Zustand store they read (`usePerchStore`),
//! from the window's own data (`perch.chatStore()`), plus the composer's commands (`commands.list`) asked here.
let xr = {};
const mc = /* @__PURE__ */ new Set(), qc = /* @__PURE__ */ new Set(), o4 = () => {
  for (const e of [...qc]) e();
};
function c4(e) {
  !e || mc.has(e) || (mc.add(e), ou({ type: "commands.list", sessionId: e }).then((a) => {
    a?.type === "commands.list" && (xr = { ...xr, [e]: { claude: a.claude ?? [], codex: a.codex ?? [], pi: a.pi ?? [], omp: a.omp ?? [] } }, o4());
  }, () => mc.delete(e)));
}
const u4 = (e) => {
  ct().command("session.open", { id: e });
};
let Gs = null;
function Mh() {
  const e = ct().chatStore();
  if (Gs?.window === e && Gs.commands === xr) return Gs.state;
  const a = {
    connected: e.connected,
    sessions: e.sessions,
    activeHostId: "local",
    workspaceProjects: e.workspaceProjects,
    serverInfo: { capabilities: e.capabilities },
    workspaceCapabilitiesByHost: e.hostCapabilities,
    sessionCommands: xr,
    fetchCommands: c4,
    switchSession: u4
  };
  return Gs = { window: e, commands: xr, state: a }, a;
}
function d4(e) {
  qc.add(e);
  const a = ct().subscribe(e);
  return () => {
    qc.delete(e), a();
  };
}
function Ut(e) {
  return U.useSyncExternalStore(d4, () => e(Mh()));
}
Ut.getState = Mh;
//! The native `agentTerminals.ts`: the chat does not open a terminal of its own. It rides on the one its tab already
//! attached (`perch.chatView`: attached, who holds the input), so switching between the tab's Chat and Terminal opens,
//! releases and resizes nothing, and typing in either is one input lease (the window fills a frame's `generation`).
function f4(e) {
  return ct().chatView(e)?.controlling ? null : void 0;
}
function m4(e) {
  return U.useSyncExternalStore((a) => ct().subscribe(a), () => !ct().chatView(e)?.down);
}
function p4(e, a, r, s, i, c, d) {
  let u = !1, m = !1, b = null, v = !1, h;
  const g = new Promise((T) => {
    h = T;
  }), y = () => {
    if (u) return;
    i4();
    const T = ct().chatView(e);
    T !== b && (b = T, gi(() => {
      !m && T.live && (m = !0, i(e, T.lifecycle ?? {}, ""), h()), m && d(T.lifecycle, T.controlling, !1);
    }), T.exited && !v && di({ type: "terminal.exit", terminalId: e }), v = T.exited);
  }, k = ct().subscribe(y);
  return y(), {
    ready: g,
    release: () => {
      u = !0, k();
    },
    takeControl: async (T = !1) => {
      const C = ct().chatView(e);
      u || C.controlling || T && C.inputElsewhere || ct().chatTakeControl(e);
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
class $s extends Error {
  constructor(a, r = !1) {
    super(a), this.uncertain = r;
  }
}
function ip(e, a, r, s, i) {
  const c = s.filter(([d, u]) => i.get(d)?.[0] !== u).map(([d]) => d);
  if (c.length) for (const [d, u, m] of ct().chatParts(e, a, r, c)) i.set(d, [u, m]);
  if (i.size > s.length) {
    const d = new Set(s.map(([u]) => u));
    for (const u of i.keys()) d.has(u) || i.delete(u);
  }
  return s.map(([d]) => i.get(d)?.[1]).filter((d) => d !== void 0);
}
function h4(e, a, r) {
  const s = /* @__PURE__ */ new Map(), i = /* @__PURE__ */ new Map();
  let c = null, d = !1;
  const u = () => {
    if (d) return;
    const b = ct().chatFeed(e, a);
    if (!b || b.revision === c) return;
    c = b.revision;
    const v = { ...b.head, messages: ip(e, a, "messages", b.messages, s) };
    b.head.transcript && (v.transcript = { ...b.head.transcript, blocks: ip(e, a, "blocks", b.blocks, i) }), gi(() => r(v));
  }, m = ct().subscribe(u);
  return u(), () => {
    d = !0, m();
  };
}
const g4 = 15e3;
let pc = 0;
function Gn(e) {
  return pc >= 32 ? Promise.reject(new Error("Too many pending actions. Wait for the CLI to respond.")) : (pc++, new Promise((a, r) => {
    const s = setTimeout(() => r(new $s("The CLI has not confirmed this action. Reconnect to inspect the conversation before sending again.", !0)), g4);
    ou(e).then((i) => {
      i?.type === "error" ? r(new $s(i.message, i.code === "native_ui_delivery_unconfirmed")) : i?.sessionId !== e.sessionId || i.type === "agent.ui.snapshot" && i.providerId !== e.providerId ? r(new Error("Unexpected native CLI response")) : a(i);
    }, (i) => {
      const c = String(i?.message ?? i);
      r(new $s(c, !c.includes("Nothing was sent")));
    }).finally(() => {
      clearTimeout(s), pc--;
    });
  }));
}
const b4 = "perch.sendWhileWorking", v4 = () => {
  try {
    return localStorage.getItem(b4) === "queue" ? "queue" : "steer";
  } catch {
    return "steer";
  }
};
let y4 = v4();
const op = /* @__PURE__ */ new Set(), x4 = () => U.useSyncExternalStore((e) => (op.add(e), () => {
  op.delete(e);
}), () => y4), w4 = (e, a) => a ? e === "steer" ? "queue" : "steer" : e;
function Xt() {
  if (typeof crypto < "u" && typeof crypto.randomUUID == "function")
    return crypto.randomUUID();
  const e = new Uint8Array(16);
  crypto.getRandomValues(e), e[6] = e[6] & 15 | 64, e[8] = e[8] & 63 | 128;
  const a = Array.from(e, (r) => r.toString(16).padStart(2, "0")).join("");
  return `${a.slice(0, 8)}-${a.slice(8, 12)}-${a.slice(12, 16)}-${a.slice(16, 20)}-${a.slice(20)}`;
}
const _4 = "perch.viewerId";
let k4;
function S4() {
  try {
    return sessionStorage.getItem(_4) ?? void 0;
  } catch {
    return;
  }
}
const E4 = () => k4 ??= S4() ?? Xt(), jh = (e) => `${e}@${E4()}`;
function N4(e, a) {
  return `
${e}
`.includes(`
${a}
`) ? e : e ? `${e}
${a}` : a;
}
const Ah = "perch.nativeDrafts", z4 = 50, T4 = 168 * 36e5;
function Oh(e) {
  try {
    const a = JSON.parse(localStorage.getItem(jh(Ah)) ?? "{}");
    return !a || typeof a != "object" ? {} : Object.fromEntries(Object.entries(a).filter(([, r]) => typeof r?.text == "string" && e - r.at < T4));
  } catch {
    return {};
  }
}
function C4(e, a = Date.now()) {
  const r = Oh(a)[e];
  return { text: r?.text ?? "", ...typeof r?.operationId == "string" && r.operationId ? { operationId: r.operationId } : {} };
}
function Rh(e, a, r = Date.now(), s) {
  const i = Oh(r);
  a.trim() ? i[e] = { text: a, at: r, ...s ? { operationId: s } : {} } : delete i[e];
  const c = Object.entries(i).sort((d, u) => u[1].at - d[1].at).slice(0, z4);
  try {
    localStorage.setItem(jh(Ah), JSON.stringify(Object.fromEntries(c)));
  } catch {
  }
}
function cp(e, a, r) {
  const s = e.slice(0, Math.max(0, Math.min(a, e.length))), i = s.lastIndexOf(r);
  if (i === -1) return null;
  const c = s.slice(i + r.length);
  return /\s/.test(c) || i > 0 && !/\s/.test(s[i - 1]) ? null : { start: i, query: c };
}
const M4 = 200;
function j4(e, a) {
  const r = a.toLowerCase(), s = [], i = [];
  for (const d of e) {
    const u = d.name.toLowerCase();
    r === "" || u.startsWith(r) ? s.push(d) : u.includes(r) && i.push(d);
  }
  const c = (d, u) => d.name.localeCompare(u.name);
  return s.sort(c), i.sort(c), [...s, ...i].slice(0, M4);
}
function A4(e, a, r, s) {
  const i = e.slice(0, a.start), c = e.slice(a.start + r.length + a.query.length), d = `${r}${s} `;
  return { text: `${i}${d}${c}`, caret: i.length + d.length };
}
const O4 = { claude: ["/"], codex: ["/", "$"], pi: ["/"], omp: ["/"] };
function R4(e, a, r) {
  return e !== "codex" ? !0 : a === "$" ? r === "skill" : r !== "skill";
}
function Dh(e, a, r) {
  const s = cp(e, a, "@");
  let i = null;
  for (const c of O4[r] ?? []) {
    const d = cp(e, a, c);
    d && (c !== "/" || d.start === 0) && (!i || d.start > i.token.start) && (i = { kind: "command", sigil: c, token: d });
  }
  return s && (!i || s.start > i.token.start) ? { kind: "file", sigil: "@", token: s } : i;
}
function D4(e) {
  return /\s/.test(e) ? `"${e}"` : e;
}
function B4(e, a, r) {
  return A4(e, a.token, a.sigil, a.kind === "file" ? D4(r) : r);
}
function H4(e, a) {
  return a.length ? [e.trimEnd(), ...a].filter((r) => r !== "").join(`
`) : e;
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
const U4 = 128, q4 = 64 * 1024, hl = /* @__PURE__ */ new Map(), Fs = /* @__PURE__ */ new Map(), L4 = (e, a) => JSON.stringify([e, a]), up = (e, a) => e?.messages.filter((r) => r.role === "user" && r.text.trim() === a.trim()).length ?? 0;
function kn(e) {
  let a = hl.get(e);
  if (!a) {
    const r = C4(e);
    for (a = { draft: { text: r.text, operationId: r.operationId ?? Xt(), images: [] }, outbox: null, receipts: [], error: null }, hl.set(e, a); hl.size > U4; ) {
      const s = [...hl].find(([, i]) => !i.outbox || i.outbox.phase !== "sending")?.[0];
      if (!s || s === e) break;
      hl.delete(s);
    }
  }
  return a;
}
function dn(e, a) {
  hl.set(e, { ...kn(e), ...a });
  for (const r of [...Fs.get(e) ?? []]) r();
}
function G4(e) {
  const a = U.useCallback((r) => {
    const s = Fs.get(e) ?? /* @__PURE__ */ new Set();
    return Fs.set(e, s), s.add(r), () => {
      s.delete(r), s.size || Fs.delete(e);
    };
  }, [e]);
  return U.useSyncExternalStore(a, () => kn(e));
}
function Bh(e, a, r = kn(e).draft.images) {
  if (new TextEncoder().encode(a).length > q4) return !1;
  const s = Xt();
  return dn(e, { draft: { text: a, operationId: s, images: r }, error: null }), Rh(e, a, void 0, s), !0;
}
function dp(e, a) {
  kn(e).draft.operationId === a && (dn(e, { draft: { text: "", operationId: Xt(), images: [] } }), Rh(e, ""));
}
async function Y4(e, a) {
  const { draft: r, outbox: s } = kn(e);
  if (s?.phase === "sending" || !r.text.trim() && !r.images.length) return { kind: "busy" };
  const i = H4(r.text, r.images.map((u) => u.path)), c = { operationId: r.operationId, text: i, draft: { text: r.text, images: r.images }, phase: "sending", baseline: a.baseline(i) };
  dn(e, { outbox: c, error: null });
  const d = () => kn(e).outbox?.operationId === c.operationId;
  try {
    const u = await Gn({
      type: "agent.ui.prompt",
      requestId: Xt(),
      sessionId: a.sessionId,
      providerId: a.providerId,
      generation: a.generation,
      operationId: r.operationId,
      text: i,
      ...a.delivery ? { delivery: a.delivery } : {},
      ...a.replaces ? { replaces: a.replaces } : {}
    });
    if (u.type !== "agent.ui.result" || !u.accepted) throw new Error("The CLI did not accept this action.");
    return dp(e, r.operationId), u.command ? (d() && dn(e, { outbox: null }), { kind: "command", command: r.text.trim() }) : (d() && dn(e, { outbox: { ...c, phase: "delivered" } }), { kind: "sent" });
  } catch (u) {
    const m = u.message;
    return u instanceof $s && u.uncertain ? (dp(e, r.operationId), d() && dn(e, { outbox: { ...c, phase: "unconfirmed" }, error: m }), { kind: "unconfirmed", error: m }) : (dn(e, { ...d() ? { outbox: null } : {}, error: m }), { kind: "failed", error: m });
  }
}
function hc(e, a) {
  const { outbox: r } = kn(e);
  r && (!a || r.operationId === a) && dn(e, { outbox: null });
}
function K4(e) {
  const { outbox: a } = kn(e);
  return !a || a.phase !== "unconfirmed" ? !1 : (Bh(e, a.draft.text, a.draft.images), dn(e, { outbox: null, error: null }), !0);
}
const V4 = (e) => {
  kn(e).error !== null && dn(e, { error: null });
};
function Q4(e, a) {
  dn(e, { receipts: [...kn(e).receipts, a].slice(-20) });
}
function X4(e, a, r) {
  const [s, i] = U.useState([]);
  return ht(() => {
    if (!r || !e || a === null) {
      i([]);
      return;
    }
    const c = Xt();
    let d = !1;
    const u = Zt.onMessage((b) => {
      d || !("requestId" in b) || b.requestId !== c || (d = !0, i(b.type === "fs.search.result" ? b.entries.filter((v) => v.kind === "file") : []));
    }), m = setTimeout(() => Zt.send({ type: "fs.search", requestId: c, workspaceId: e, query: a }), 120);
    return () => {
      d = !0, clearTimeout(m), u();
    };
  }, [e, a, r]), s;
}
const Z4 = 20;
function J4({ text: e, caret: a, sessionId: r, providerId: s, enabled: i }) {
  const c = i ? Dh(e, a, s) : null, [d, u] = U.useState(null), [m, b] = U.useState(0);
  ht(() => {
    c || u(null);
  }, [c]);
  const v = c && d !== c.token.start ? c : null, h = Ut((K) => K.sessions.find((V) => V.id === r)), g = Ut((K) => K.sessionCommands[r]), y = Ut((K) => K.fetchCommands), k = h?.hostId ?? "local", T = Ut((K) => k === "local" ? K.serverInfo?.capabilities : K.workspaceCapabilitiesByHost[k]);
  ht(() => {
    v?.kind === "command" && y(r);
  }, [v?.kind, r, y]);
  const C = v?.token.query ?? "", Y = X4(h?.workspaceId, v?.kind === "file" && C !== "" ? C : null, T?.includes("fs.search") === !0), E = U.useMemo(() => {
    if (!v) return [];
    if (v.kind === "file") return Y.slice(0, Z4).map((V) => ({ key: V.path, label: V.path }));
    const K = (g?.[s] ?? []).filter((V) => R4(s, v.sigil, V.kind));
    return j4(K, C).map((V) => {
      const J = [V.argumentHint, V.description].filter(Boolean).join("  ");
      return { key: V.name, label: `${v.sigil}${V.name}`, ...J ? { detail: J } : {} };
    });
  }, [v, Y, g, s, C]);
  return ht(() => {
    b(0);
  }, [v?.kind, C, E.length]), {
    open: v !== null && E.length > 0,
    items: E,
    active: m,
    setActive: b,
    label: v?.kind === "file" ? "Files" : "Commands",
    dismiss: () => {
      c && u(c.token.start);
    },
    move: (K) => b((V) => (V + K + E.length) % E.length),
    /** The text after picking item `index`, or null when no menu is open. */
    pick: (K) => v && E[K] ? B4(e, v, E[K].key) : null
  };
}
//! The native `gitReviewStore.ts` for the chat: only whether a workspace's Git can be asked (`useLastTurnChanges`).
function $4(e, a = Ut.getState()) {
  const r = a.sessions.find((i) => i.workspaceId === e)?.hostId ?? "local", s = r === "local" ? a.serverInfo?.capabilities : a.workspaceCapabilitiesByHost[r];
  return a.connected && s?.includes("git.status") === !0;
}
function F4(e, a, r, s) {
  const [i, c] = U.useState(null);
  return ht(() => {
    if (s || c(null), !e || !s || !$4(e)) return;
    const d = Xt();
    let u = !1;
    const m = Zt.onMessage((v) => {
      if (u || !("requestId" in v) || v.requestId !== d) return;
      if (u = !0, v.type !== "git.status.result") {
        c(null);
        return;
      }
      const h = v.lastAgentTurn ?? null;
      c(h && h.sessionId === a && (h.state ?? "complete") === "complete" && h.afterRef && h.changedPaths.length ? h : null);
    }), b = setTimeout(() => Zt.send(Hh({ type: "git.status", requestId: d, workspaceId: e, sessionId: a }, r)), 600);
    return () => {
      u = !0, clearTimeout(b), m();
    };
  }, [e, a, r, s]), i;
}
function Hh(e, a) {
  return a !== "local" ? { ...e, hostId: a } : e;
}
const W4 = 600;
function I4({ sessionId: e, providerId: a, available: r, list: s, revision: i }) {
  const [c, d] = U.useState(null), [u, m] = U.useState(!1), [b, v] = U.useState(!1), h = U.useRef(!1), g = U.useRef(null), y = U.useRef(void 0), k = `${e}:${a}`;
  ht(() => {
    v(!1);
  }, [k]), ht(() => () => window.clearTimeout(y.current), []);
  const T = U.useCallback(() => {
    if (h.current) return;
    h.current = !0, m(!0);
    const X = s.current;
    g.current = X ? { height: X.scrollHeight, top: X.scrollTop } : null, Gn({ type: "agent.ui.older", requestId: Xt(), sessionId: e, providerId: a }).then((K) => {
      K.type === "agent.ui.older.result" && ((K.outcome === "failed" || K.outcome === "unchanged") && v(!0), window.clearTimeout(y.current), y.current = window.setTimeout(() => {
        g.current = null;
      }, 3e3));
    }).catch(() => {
      v(!0), g.current = null;
    }).finally(() => {
      h.current = !1, m(!1);
    });
  }, [s, e, a]);
  pa(() => {
    const X = g.current, K = s.current;
    !X || !K || K.scrollHeight === X.height || (K.scrollTop = X.top + K.scrollHeight - X.height, g.current = null);
  }, [i, s]);
  const Y = typeof IntersectionObserver < "u" && !b, E = Y && r && !u;
  return ht(() => {
    const X = s.current;
    if (!E || !c || !X) return;
    const K = new IntersectionObserver((V) => {
      V.at(-1)?.isIntersecting && T();
    }, { root: X, rootMargin: `${W4}px 0px 0px 0px` });
    return K.observe(c), () => K.disconnect();
  }, [E, c, s, T, i]), { sentinelRef: d, loading: u, auto: Y, loadNow: () => {
    v(!1), T();
  } };
}
function P4(e, a, r, s, i) {
  const [c, d] = U.useState([]);
  return ht(() => {
    if (!i || !r?.trim()) {
      d([]);
      return;
    }
    let u = !0;
    const m = setTimeout(() => {
      Gn({ type: "agent.ui.find", requestId: Xt(), sessionId: e, providerId: a, query: r }).then((b) => {
        u && b.type === "agent.ui.found" && d(b.blocks);
      }).catch(() => {
        u && d([]);
      });
    }, 150);
    return () => {
      u = !1, clearTimeout(m);
    };
  }, [e, a, r, s, i]), c;
}
const t2 = "inbound.v1", e2 = 5e3, n2 = 3e4, gc = { mode: "accept", held: [] }, xl = /* @__PURE__ */ new Map(), Lc = /* @__PURE__ */ new Set(), wl = /* @__PURE__ */ new Map(), Uh = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look again before trying twice." };
Zt.onMessage((e) => {
  if (e.type === "inbound.state") {
    const a = e.mode === "hold" || e.mode === "refuse" ? e.mode : "accept";
    xl.get(e.requestId)?.(e.error ? null : { mode: a, held: e.held, posts: e.posts ?? [], ...e.stopped ? { stopped: !0 } : {} }), xl.delete(e.requestId);
  } else if (e.type === "inbound.changed")
    for (const a of Lc) a(e.sessionId);
  else e.type === "inbound.act.result" && (wl.get(e.requestId)?.({ outcome: e.outcome, reason: e.reason, count: e.count }), wl.delete(e.requestId));
});
Zt.onConnectionChange((e) => {
  if (!e) {
    for (const [a, r] of xl)
      r(null), xl.delete(a);
    for (const [a, r] of wl)
      wl.delete(a), r(Uh);
  }
});
function a2(e) {
  const a = Xt();
  return new Promise((r) => {
    xl.set(a, r), setTimeout(() => {
      xl.delete(a) && r(null);
    }, e2);
    const s = Ut.getState().serverInfo?.capabilities?.includes("bots.v1") ?? !1;
    Zt.send({ type: "inbound.get", requestId: a, sessionId: e, ...s ? { bots: !0 } : {} });
  });
}
function l2(e) {
  const a = Xt();
  return new Promise((r) => {
    wl.set(a, r), setTimeout(() => {
      wl.delete(a) && r(Uh);
    }, n2), Zt.send({ type: "inbound.act", requestId: a, ...e });
  });
}
function r2() {
  return Ut((e) => e.serverInfo?.capabilities?.includes(t2) === !0);
}
function s2(e) {
  const a = Ut((g) => g.connected), r = Ut((g) => (g.sessions.find((y) => y.id === e)?.hostId ?? "local") === "local"), s = r2(), [i, c] = U.useState({ sessionId: "", state: gc }), d = a && r && s, u = U.useRef(!0), m = U.useRef({ asked: 0, shown: 0 }), b = U.useRef(0);
  ht(() => (u.current = !0, () => {
    u.current = !1;
  }), []);
  const v = U.useCallback(() => {
    if (!d) return;
    const g = ++m.current.asked, y = b.current;
    a2(e).then((k) => {
      if (!(!u.current || g < m.current.shown || y !== b.current)) {
        if (!k) {
          if (g !== m.current.asked) return;
          c((T) => T.sessionId === e ? T : { sessionId: e, state: null });
          return;
        }
        m.current.shown = g, c({ sessionId: e, state: k });
      }
    });
  }, [d, e]);
  ht(() => {
    b.current++, d || c({ sessionId: "", state: gc });
  }, [d]), ht(() => {
    v();
  }, [v]), ht(() => {
    if (!d) return;
    const g = (y) => {
      y === e && v();
    };
    return Lc.add(g), () => {
      Lc.delete(g);
    };
  }, [d, e, v]);
  const h = d && i.sessionId === e;
  return { state: h && i.state || gc, settled: !d || h, refresh: v };
}
const i2 = "crew.v1", o2 = 250, c2 = 5e3, u2 = 5e3, _l = /* @__PURE__ */ new Map();
Zt.onMessage((e) => {
  e.type === "crew.state" && (_l.get(e.requestId)?.(e.error ? null : e.rows), _l.delete(e.requestId));
});
Zt.onConnectionChange((e) => {
  if (!e) for (const [a, r] of _l)
    r(null), _l.delete(a);
});
function bc(e) {
  const a = Xt();
  return new Promise((r) => {
    _l.set(a, r), setTimeout(() => {
      _l.delete(a) && r(null);
    }, c2), Zt.send({ type: "crew.get", requestId: a, sessionId: e });
  });
}
const d2 = 45e3, kl = /* @__PURE__ */ new Map(), qh = { outcome: "not_confirmed", reason: "Perch did not hear back, so it cannot say what happened" };
Zt.onMessage((e) => {
  if (e.type !== "crew.act.result") return;
  const a = e, r = kl.get(a.requestId);
  if (!r) return;
  const s = { outcome: a.outcome, ...a.reason ? { reason: a.reason } : {} };
  a.done ? (kl.delete(a.requestId), r.settle(s)) : r.progress(s);
});
Zt.onConnectionChange((e) => {
  if (!e) for (const [a, r] of kl)
    kl.delete(a), r.settle(qh);
});
function f2(e, a = () => {
}) {
  const r = Xt();
  return new Promise((s) => {
    kl.set(r, { progress: a, settle: s }), setTimeout(() => {
      kl.delete(r) && s(qh);
    }, d2), Zt.send({ type: "crew.act", requestId: r, ...e });
  });
}
function m2(e, a) {
  const s = e.find((i) => i.id === a)?.parentSessionId ?? a;
  return JSON.stringify(e.filter((i) => i.id === s || i.parentSessionId === s).map((i) => [i.id, i.status, i.blocked ?? !1, i.unseen ?? !1, i.title]));
}
function p2(e) {
  const a = Ut((h) => h.connected), r = Ut((h) => (h.sessions.find((g) => g.id === e)?.hostId ?? "local") === "local"), s = Ut((h) => h.serverInfo?.capabilities?.includes(i2) === !0), i = Ut((h) => h.sessions), c = U.useMemo(() => m2(i, e), [i, e]), [d, u] = U.useState({ sessionId: e, rows: [] }), m = a && r && s, b = U.useRef(!0);
  ht(() => (b.current = !0, () => {
    b.current = !1;
  }), []);
  const v = U.useCallback(() => {
    m && bc(e).then((h) => {
      b.current && h && u({ sessionId: e, rows: h });
    });
  }, [m, e]);
  return ht(() => {
    if (!m) return;
    let h = !0, g;
    const y = setTimeout(() => {
      bc(e).then((k) => {
        !h || !k || (u({ sessionId: e, rows: k }), k.some((T) => T.branch && !T.pr) && (g = setTimeout(() => void bc(e).then((T) => {
          h && T && u({ sessionId: e, rows: T });
        }), u2)));
      });
    }, o2);
    return () => {
      h = !1, clearTimeout(y), clearTimeout(g);
    };
  }, [m, e, c]), { rows: m && d.sessionId === e ? d.rows : [], refresh: v };
}
const h2 = "suggestions.v1", g2 = 150, b2 = 5e3, v2 = 12e4, Sl = /* @__PURE__ */ new Map(), Gc = /* @__PURE__ */ new Set();
Zt.onMessage((e) => {
  if (e.type === "suggestions.state")
    Sl.get(e.requestId)?.(e.error ? null : e.cards), Sl.delete(e.requestId);
  else if (e.type === "suggestions.changed")
    for (const a of Gc) a(e.sessionId);
});
Zt.onConnectionChange((e) => {
  if (!e) for (const [a, r] of Sl)
    r(null), Sl.delete(a);
});
function y2(e) {
  const a = Xt();
  return new Promise((r) => {
    Sl.set(a, r), setTimeout(() => {
      Sl.delete(a) && r(null);
    }, b2), Zt.send({ type: "suggestions.get", requestId: a, sessionId: e });
  });
}
const El = /* @__PURE__ */ new Map(), Lh = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look at the card before trying again." };
Zt.onMessage((e) => {
  e.type === "suggestion.act.result" && (El.get(e.requestId)?.({ outcome: e.outcome, reason: e.reason, results: e.results }), El.delete(e.requestId));
});
Zt.onConnectionChange((e) => {
  if (!e) for (const [a, r] of El)
    El.delete(a), r(Lh);
});
function x2(e) {
  const a = Xt();
  return new Promise((r) => {
    El.set(a, r), setTimeout(() => {
      El.delete(a) && r(Lh);
    }, v2), Zt.send({ type: "suggestion.act", requestId: a, ...e });
  });
}
function w2(e) {
  const a = Ut((h) => h.connected), r = Ut((h) => (h.sessions.find((g) => g.id === e)?.hostId ?? "local") === "local"), s = Ut((h) => h.serverInfo?.capabilities?.includes(h2) === !0), i = Ut((h) => JSON.stringify(h.sessions.filter((g) => g.parentSessionId === e).map((g) => [g.id, g.status, g.blocked ?? !1]))), [c, d] = U.useState({ sessionId: e, cards: [] }), u = a && r && s, m = U.useRef(!0), b = U.useRef({ asked: 0, shown: 0 });
  ht(() => (m.current = !0, () => {
    m.current = !1;
  }), []);
  const v = U.useCallback(() => {
    if (!u) return;
    const h = ++b.current.asked;
    y2(e).then((g) => {
      !m.current || !g || h < b.current.shown || (b.current.shown = h, d({ sessionId: e, cards: g }));
    });
  }, [u, e]);
  return ht(() => {
    if (!u) return;
    const h = setTimeout(v, g2);
    return () => clearTimeout(h);
  }, [u, v, i]), ht(() => {
    if (!u) return;
    const h = (g) => {
      g === e && v();
    };
    return Gc.add(h), () => {
      Gc.delete(h);
    };
  }, [u, e, v]), { cards: u && c.sessionId === e ? c.cards : [], refresh: v };
}
//! The native `attachments.ts`: a file the window handed the screen (a paste, a drop or a pick, `chat_files.rs`), named
//! by the opaque `handle` the window gave it for that gesture, is staged by the window, which posts it to the core's
//! `upload` endpoint as the web does (`perch.chatUpload`), and comes back as the absolute path `chat.send`'s prompt carries.
const dr = /* @__PURE__ */ new Map();
function _2(e) {
  const [a, r] = U.useState(() => dr.get(e));
  return ht(() => {
    if (dr.has(e)) {
      r(dr.get(e));
      return;
    }
    r(void 0);
    let s = !0;
    return ct().chatPicture(e).then((i) => {
      dr.set(e, i), s && r(i);
    }, () => {
      dr.set(e, null), s && r(null);
    }), () => {
      s = !1;
    };
  }, [e]), a;
}
async function k2(e, a) {
  if (typeof a?.handle != "string") throw new Error(`${a?.name ?? "This file"} cannot be attached: the window has no copy of it.`);
  const r = await ct().chatUpload(e, a.handle);
  return { path: r.path, name: r.name || a.name, id: `${Date.now()}-${Math.random().toString(36).slice(2)}` };
}
function S2(e) {
  return e.quickchat === !0;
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
async function fp(e, a) {
  const r = await e;
  if (r.type !== "agent.ui.result" || !r.accepted) throw new Error(a);
}
function E2({ sessionId: e, providerId: a, terminalProviderId: r = a, caret: s = 0, listRef: i, find: c = null }) {
  const d = Ut((st) => st.connected), u = m4(e), m = d && u, b = x4(), v = L4(e, a), h = G4(v), { text: g, images: y } = h.draft, k = h.outbox, [T, C] = U.useState(0), Y = U.useRef(g);
  Y.current = g;
  const E = U.useRef(y);
  E.current = y;
  const X = U.useRef(null), K = U.useRef(null), V = Ut((st) => st.sessions.find((bt) => bt.id === e)), J = Ut((st) => st.activeHostId), _ = V?.hostId ?? J, x = V?.workspaceId, N = V?.cwd, R = Ut((st) => V?.cwd ? st.workspaceProjects.some((kt) => kt.id === V.projectId && S2(kt)) ? "Quickchat" : V.cwd.replace(/\/+$/, "").split("/").pop() || V.cwd : ""), z = Ut((st) => _ === "local" ? st.serverInfo?.capabilities : st.workspaceCapabilitiesByHost[_]), O = z?.includes("fs.links") === !0, H = z?.includes("agent.ui.options") === !0, { rows: j, refresh: L } = p2(e), A = Ut((st) => st.serverInfo?.capabilities?.includes("crew.actions.v1") === !0), { cards: M } = w2(e), { state: q, settled: W } = s2(e), $ = U.useMemo(() => O && x ? { workspaceId: x, hostId: _ } : void 0, [O, x, _]), [S, G] = U.useState(null), [P, et] = U.useState(null), [rt, ut] = U.useState(!1), [yt, Jt] = U.useState(!1), [vt, Ie] = U.useState(!1), [fn, ze] = U.useState(!1), [Te, Pe] = U.useState(!1), mn = U.useRef(null);
  mn.current = S;
  const [pn, tn] = U.useState(null), zl = pn ?? h.error, qt = U.useCallback((st) => {
    tn(st), st === null && V4(v);
  }, [v]), [Yn, Kn] = U.useState(null), [Sn, le] = U.useState(0), [va, Tl] = U.useState(!1), Vn = U.useRef(null), en = U.useRef(null), Oe = () => en.current ? f4(en.current) : void 0;
  ht(() => {
    if (!m) {
      ut(!1);
      return;
    }
    let st = !1, bt = !1;
    G(null), qt(null), ut(!1), Jt(!1), Ie(!1), Tl(!1);
    const kt = h4(e, a, (Yt) => {
      st || G(Yt);
    }), Gt = p4(
      e,
      r,
      80,
      24,
      (Yt, hn) => {
        en.current = Yt, bt = !hn.inputOwner;
      },
      () => {
      },
      (Yt, hn) => {
        st || (et(Yt), ut(hn));
      }
    );
    Vn.current = Gt;
    const nn = Zt.onMessage((Yt) => {
      Yt.type === "terminal.exit" && Yt.terminalId === en.current && !st && (Tl(!0), ut(!1), G(null), qt("The CLI exited. Switch to CLI view to restart it."));
    });
    return Gt.ready.then(async () => {
      if (st) return;
      const Yt = Gn({ type: "agent.ui.get", requestId: Xt(), sessionId: e, providerId: a });
      bt && await Gt.takeControl().catch((hn) => {
        st || qt(hn.message);
      }), await Yt;
    }).catch((Yt) => {
      st || qt(Yt.message);
    }), () => {
      st = !0, kt(), nn(), Gt.release(), Vn.current = null, en.current = null;
    };
  }, [m, e, a, r, Sn, qt]), ht(() => {
    k && k.phase !== "sending" && up(S, k.text) > k.baseline && hc(v, k.operationId);
  }, [S, k, v]), ht(() => {
    if (k?.phase !== "delivered") return;
    const st = setTimeout(() => hc(v, k.operationId), 8e3);
    return () => clearTimeout(st);
  }, [k, v]);
  const _e = U.useCallback((st, bt = E.current) => {
    Bh(v, st, bt) && (Y.current = st, E.current = bt);
  }, [v]), En = rt && !!S && !S.running && !S.blocked;
  ht(() => {
    !En || K.current === v || (K.current = v, X.current = null, Gn({ type: "agent.ui.draft", requestId: Xt(), sessionId: e, providerId: a }).then((st) => {
      if (st.type !== "agent.ui.drafted" || !st.text) return;
      X.current = st.text;
      const bt = N4(Y.current, st.text);
      bt !== Y.current && _e(bt);
    }).catch(() => {
    }));
  }, [En, v, e, a, _e]);
  const Ar = J4({ text: g, caret: s, sessionId: e, providerId: a, enabled: m && rt && !!S }), Or = !!S && !S.running && S.messages.length > 0, Nn = F4(x, e, _, Or), Rr = U.useCallback((st) => new Promise((bt, kt) => {
    if (!Nn || !x) {
      kt(new Error("No turn to compare."));
      return;
    }
    const Gt = Xt(), nn = Zt.onMessage((Yt) => {
      !("requestId" in Yt) || Yt.requestId !== Gt || (nn(), Yt.type === "git.diff.result" ? bt(Yt.files) : kt(new Error("This change could not be loaded.")));
    });
    Zt.send(Hh({ type: "git.diff", requestId: Gt, workspaceId: x, target: { kind: "compare", base: Nn.beforeRef, ...Nn.afterRef ? { head: Nn.afterRef } : {} }, path: st }, _));
  }), [Nn, x, _]), Dr = U.useRef(null), vi = I4({ sessionId: e, providerId: a, available: !!S?.canLoadOlder, list: i ?? Dr, revision: S?.revision }), Cl = P4(e, a, c, S?.revision, !!S?.transcript);
  async function yi(st) {
    if (st.length) {
      if (_ !== "local") {
        qt("Attachments work for sessions on this computer only.");
        return;
      }
      qt(null), C((bt) => bt + st.length);
      for (const bt of st)
        try {
          const kt = await k2(e, bt);
          _e(Y.current, [...E.current, { ...kt, file: bt }]);
        } catch (kt) {
          qt(kt.message);
        } finally {
          C((kt) => kt - 1);
        }
    }
  }
  async function Br() {
    if (!(!Vn.current || yt)) {
      Jt(!0), qt(null);
      try {
        await Vn.current.takeControl();
      } catch (st) {
        qt(st.message);
      } finally {
        Jt(!1);
      }
    }
  }
  async function xi(st = !1) {
    const bt = Oe();
    if (bt === void 0 || yt || k?.phase === "sending" || !m || T || !Y.current.trim() && !E.current.length) return;
    qt(null), Kn(null);
    const kt = await Y4(v, {
      sessionId: e,
      providerId: a,
      generation: bt,
      baseline: (Gt) => up(mn.current, Gt),
      ...mn.current?.running ? { delivery: w4(b, st) } : {},
      ...X.current ? { replaces: X.current } : {}
    });
    (kt.kind === "sent" || kt.kind === "command" || kt.kind === "unconfirmed") && (X.current = null), kt.kind === "command" && Kn(kt.command);
  }
  async function Ml(st) {
    const bt = Oe();
    if (bt === void 0 || !m) return { ok: !1, reason: "Take control of this chat first" };
    try {
      const kt = await Gn({ type: "agent.ui.prompt", requestId: Xt(), sessionId: e, providerId: a, generation: bt, operationId: Xt(), text: st });
      return kt.type === "agent.ui.result" && kt.accepted ? { ok: !0 } : { ok: !1, reason: "The CLI did not accept the message" };
    } catch (kt) {
      return { ok: !1, reason: kt.message };
    }
  }
  async function Ua(st) {
    const bt = mn.current?.request, kt = Oe();
    if (!(!bt || kt === void 0 || fn || !m)) {
      ze(!0), qt(null);
      try {
        await fp(Gn({ type: "agent.ui.answer", requestId: Xt(), sessionId: e, providerId: a, generation: kt, promptId: bt.id, key: st }), "The CLI did not accept this answer."), Q4(v, { id: `${bt.id}:${Date.now()}`, title: bt.title, label: bt.options.find((Gt) => Gt.key === st)?.label ?? st });
      } catch (Gt) {
        qt(Gt.message);
      } finally {
        ze(!1);
      }
    }
  }
  async function Hr(st, bt) {
    const kt = Oe();
    if (!(kt === void 0 || Te || !m)) {
      Pe(!0), qt(null);
      try {
        const Gt = await Gn({ type: "agent.ui.option", requestId: Xt(), sessionId: e, providerId: a, generation: kt, option: st, value: bt });
        if (Gt.type !== "agent.ui.option.result") throw new Error("The CLI did not answer.");
        Gt.outcome === "unconfirmed" && qt("Sent, but the CLI did not show the change. Check it in CLI view.");
      } catch (Gt) {
        qt(Gt.message);
      } finally {
        Pe(!1);
      }
    }
  }
  async function qa() {
    const st = Oe();
    if (!(st === void 0 || vt || !m)) {
      Ie(!0), qt(null);
      try {
        await fp(Gn({ type: "agent.ui.cancel", requestId: Xt(), sessionId: e, providerId: a, generation: st }), "The CLI did not accept this action.");
      } catch (bt) {
        qt(bt.message);
      } finally {
        Ie(!1);
      }
    }
  }
  const jl = { outcome: "refused", reason: "Take control of this chat first" };
  return {
    connected: m,
    controlling: rt,
    exited: va,
    snapshot: S,
    error: zl,
    setError: qt,
    inputElsewhere: !!P?.inputOwner && !rt,
    canTakeControl: !!P && m && !yt && !va,
    takingControl: yt,
    reconnect: () => le((st) => st + 1),
    hostId: _,
    workspaceId: x,
    folder: N ? { path: N, name: R } : null,
    fileLinks: $,
    whileWorking: b,
    draft: { text: g, images: y },
    outbox: k,
    receipts: h.receipts,
    uploading: T > 0,
    edit: _e,
    send: xi,
    attach: yi,
    restoreUnconfirmed: () => K4(v) ? (qt(null), !0) : !1,
    dismissOutbox: (st) => hc(v, st),
    ranCommand: Yn,
    dismissRanCommand: () => Kn(null),
    takeControl: Br,
    answer: Ua,
    answering: fn,
    stop: qa,
    stopping: vt,
    options: H ? { changing: Te, change: Hr } : void 0,
    menu: { ...Ar, slashCommands: Dh("/", 1, a) !== null },
    family: {
      rows: j,
      refresh: L,
      act: A ? (st, bt, kt, Gt) => {
        const nn = Oe();
        return nn === void 0 ? Promise.resolve(jl) : f2({ sessionId: e, childSessionId: st, action: bt, generation: nn, ...kt ? { text: kt } : {} }, Gt);
      } : void 0
    },
    suggestions: {
      cards: M,
      sendHere: Ml,
      act: (st, bt) => {
        const kt = Oe();
        return kt === void 0 && !(q.stopped && bt.action === "dismiss") ? Promise.resolve(jl) : x2({ sessionId: e, cardId: st, ...kt === void 0 ? {} : { generation: kt }, ...bt });
      }
    },
    // Deliver and discard go under this chat's input lease, like typing in it; the mode, and a stopped bot's posts, need none.
    inbound: { state: q, checking: !!V?.botName && !W, act: (st) => l2({ sessionId: e, ...st, generation: Oe() }) },
    lastTurn: Nn,
    loadTurnDiff: Rr,
    older: vi,
    findHits: Cl,
    openSession: (st) => Ut.getState().switchSession(st)
  };
}
const N2 = 1500;
function z2({ text: e, className: a, label: r = "Copy message", testId: s = "copy-message" }) {
  const [i, c] = U.useState(!1), d = U.useRef(void 0);
  ht(() => () => window.clearTimeout(d.current), []);
  const u = i ? "Copied" : r;
  return /* @__PURE__ */ B.jsx(
    "button",
    {
      type: "button",
      "data-testid": s,
      "aria-label": u,
      title: u,
      onClick: () => {
        navigator.clipboard?.writeText(e).then(() => {
          c(!0), window.clearTimeout(d.current), d.current = window.setTimeout(() => c(!1), N2);
        }, () => {
        });
      },
      className: Ct("flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-ui bg-transparent text-subtext-0 [border:0] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg", i && "text-green", a),
      children: i ? /* @__PURE__ */ B.jsx(Dy, {}) : /* @__PURE__ */ B.jsx(Ry, {})
    }
  );
}
const Gh = "flex w-full cursor-pointer flex-col items-start gap-[0.1rem] px-[0.75rem] py-[0.35rem] text-left [border:none] [transition:background_0.1s_ease] hover:bg-surface-0", T2 = `${Gh} bg-surface-0`, C2 = `${Gh} bg-transparent`, Yh = "text-[0.82rem] [font-family:var(--font-mono)]", M2 = `${Yh} text-accent`, j2 = `${Yh} text-fg`, A2 = "text-[0.72rem] text-subtext-0";
function O2({ items: e, active: a, label: r, optionId: s, onPick: i, onHover: c }) {
  const d = U.useRef(null);
  return ht(() => {
    d.current?.scrollIntoView({ block: "nearest" });
  }, [a]), /* @__PURE__ */ B.jsx("div", { role: "listbox", "aria-label": r, "data-testid": "native-cli-menu", className: Ct("absolute inset-x-2 bottom-full z-10 mb-1 max-h-56 overflow-y-auto", Mr), children: e.map((u, m) => /* @__PURE__ */ B.jsxs(
    "button",
    {
      id: s(m),
      ref: m === a ? d : void 0,
      type: "button",
      role: "option",
      "aria-selected": m === a,
      className: m === a ? T2 : C2,
      onMouseDown: (b) => {
        b.preventDefault(), i(m);
      },
      onMouseEnter: () => c(m),
      children: [
        /* @__PURE__ */ B.jsx("span", { className: m === a ? M2 : j2, children: u.label }),
        u.detail && /* @__PURE__ */ B.jsx("span", { className: A2, children: u.detail })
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
const R2 = "1.3.0", Kh = (e) => ct().subscribe?.(e) ?? (() => {
}), D2 = dw;
function B2() {
  return typeof globalThis.crypto?.randomUUID == "function" ? globalThis.crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (e) => {
    const a = Math.floor(Math.random() * 16);
    return (e === "x" ? a : a & 3 | 8).toString(16);
  });
}
const Vh = globalThis.perch?.isMac !== !1, Yc = (e) => ky(e, ct().isMac !== !1), H2 = (e) => Ey(e), U2 = ({ className: e, ...a } = {}) => Ct(zy(a), e), oe = Cy, Qh = (e) => ui(e), Ws = My, q2 = Cr, L2 = ph, G2 = (e) => Dc[e].color, Y2 = (e, a) => ct().shortcutFor?.(e, a) ?? null, Xh = (e) => ct().shortcutLabel?.(e) ?? null, K2 = (e, a) => {
  const r = Xh(a);
  return r ? `${e} (${r})` : e;
};
function V2(e) {
  const a = cu(), r = a?.quickchat?.path;
  return r?.startsWith("/") && (e === void 0 || e === a.hostId) ? r : void 0;
}
const jr = (e, a) => ct().command(e, a ?? {}) !== !1, Q2 = (e, a, r) => ct().startSession?.(e, a, r), X2 = globalThis.perch?.pickFolder ? (e) => ct().pickFolder(e) : null;
function Lt(e) {
  const a = U.useRef(e);
  return a.current = e, U.useSyncExternalStore(Kh, () => a.current(ct()));
}
const cu = (e = {}) => Lt((a) => a.navigation({ showTerminals: !!e.showTerminals, sortByAttention: !!e.sortByAttention })), Z2 = () => Lt((e) => e.hosts()), J2 = () => Lt((e) => e.sessionFolders());
function $2() {
  const e = Lt((a) => a.addProject?.() ?? F2);
  return {
    status: e.status ?? "idle",
    error: e.error,
    hostId: e.hostId,
    add: (a, r, s) => {
      a.trim() && e.status !== "pending" && ct().addProjectFolder?.(a, r, s);
    },
    clear: () => ct().clearAddProject?.()
  };
}
const F2 = Object.freeze({ status: "idle" }), Zh = "perch.lastAgentChoice", W2 = Object.freeze({ connected: !1, discovery: !1, state: "ready", choices: [] }), I2 = () => {
  const e = ct().storage?.getItem(Zh);
  return e === "claude" || e === "codex" ? e : "claude";
}, P2 = Object.freeze({ items: [] });
function t_() {
  const e = Lt((a) => a.notifications?.() ?? P2);
  return U.useMemo(() => ({
    items: e.items ?? [],
    open: (a) => ct().command("notification.open", { id: a }),
    dismiss: (a) => ct().command("notification.dismiss", { id: a })
  }), [e]);
}
function e_(e) {
  const a = Lt((i) => i.agentChoices?.(e) ?? W2), [r, s] = U.useState(I2);
  return U.useMemo(() => ({
    connected: !!a.connected,
    discovery: !!a.discovery,
    choices: a.choices ?? [],
    lastChoice: r,
    state: a.state ?? "ready",
    error: a.state === "error" ? a.error : void 0,
    rememberChoice: (i) => {
      i !== "claude" && i !== "codex" || (ct().storage?.setItem(Zh, i), s(i));
    },
    manage: () => ct().command("agents.manage", {})
  }), [a, r]);
}
function n_(e) {
  ht(() => ct().onRequest?.("add-project", e) ?? void 0, [e]);
}
function a_(e) {
  const a = e.map((r) => ({ id: r.id, parentSessionId: r.parentId, session: r }));
  return uw(a).map((r) => ({ session: r.session, nested: Bc(r, a) }));
}
function l_({ id: e, plain: a, className: r }) {
  const s = Lt((b) => b.session(e));
  if (!s) return null;
  const i = s.state ?? cw(s), c = Dc[i]?.color ?? Dc.unknown.color, d = s.provider, u = d === "claude" || d === "claude-agent-teams" || d === "omp", m = a ? Ct("agent-mark", "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full leading-none", r) : Ct("agent-status-dot", `agent-status-dot--${i}`, "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] bg-panel-bg leading-none", r);
  return U.createElement(
    "span",
    { className: m, style: a ? void 0 : { borderColor: c }, "data-provider": d ?? "unknown", title: a ? d ?? "Agent" : `${d ?? "Agent"} · ${i}`, "aria-hidden": "true" },
    U.createElement("span", { className: Ct("inline-flex text-fg", u && "rounded-full bg-[#161616]") }, U.createElement(Jh, { provider: d, size: 14 }))
  );
}
function Jh({ provider: e, size: a = 14 }) {
  const r = ct().agentIcon?.(e, a) ?? null, s = r?.markup ?? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="currentColor"/></svg>';
  return U.createElement("svg", { width: a, height: a, "aria-hidden": "true", "data-agent-icon": e ?? "unknown", "data-perch-markup": s, ...r && r.tint === !1 ? { "data-perch-image": "true" } : {} });
}
const r_ = ({ children: e }) => U.createElement(U.Fragment, null, e);
function s_(e, a) {
  const r = U.useRef(a);
  return r.current = a, ht(() => {
    const s = ct();
    if (!s.openOverlay) throw new Error(`@perch/sdk: the host draws no overlays (perch.openOverlay), so ${e} cannot open`);
    const i = {};
    for (const [d, u] of Object.entries(r.current))
      i[d] = typeof u == "function" ? (...m) => r.current[d]?.(...m) : u;
    const c = s.openOverlay(e, i);
    return () => s.closeOverlay?.(c);
  }, [e]), null;
}
const ba = (e) => function(r) {
  return s_(e, r);
}, i_ = ba("session-menu"), o_ = ba("new-session-menu"), c_ = ba("confirm");
let $h = null;
const u_ = (e) => {
  $h = e;
};
function d_(e) {
  return U.createElement($h ?? c_, e);
}
function Kc({ className: e = lu, ...a }) {
  return U.createElement(Yx, { ...a, className: e });
}
let Vc = null;
const f_ = (e) => {
  Vc = e;
}, m_ = ba("folder-browser");
function p_(e) {
  return Vc ? U.createElement(Vc, { ...e, browse: (a) => ct().browse(e.hostId, a) }) : U.createElement(m_, e);
}
const h_ = ba("instructions"), g_ = ba("memory"), Fh = Hy, b_ = Wy;
let uu = null;
const v_ = (e) => {
  uu = e;
};
function y_(e) {
  if (uu) return U.createElement(w_, e);
  const { hostId: a, path: r, className: s } = e, i = U.useRef(null);
  return U.createElement(
    "button",
    {
      type: "button",
      ref: i,
      className: Ct("worktree-menu__btn", ph, s),
      "data-testid": `worktree-menu-${a}-${r}`,
      title: "New workspace (a git worktree)",
      "aria-label": "New workspace",
      "aria-expanded": !1,
      onClick: () => ct().openOverlay?.("worktree", { hostId: a, cwd: r, anchor: i.current?.getBoundingClientRect() })
    },
    U.createElement(hh, null)
  );
}
const Qc = "Perch did not answer.";
function fr(e) {
  return e ? e.type === "worktree.error" ? { error: e.message, dirty: !!e.dirty } : e.error ? { error: String(e.error) } : {} : { error: Qc };
}
function x_(e, a, r = ct()) {
  const s = (i) => {
    for (const c of i ?? []) {
      if (c.path === a) return c;
      const d = s(c.children);
      if (d) return d;
    }
    return null;
  };
  for (const i of r.navigation({})?.projects ?? []) {
    if (i.hostId !== e) continue;
    const c = s(i.workspaces) ?? s(i.hidden);
    if (c) return c;
  }
  return null;
}
const mp = 5 * 6e4;
function Wh(e, a, r, s = ct()) {
  const i = Date.now() + mp;
  let c = !1, d = () => {
  };
  const u = () => {
    c = !0, d(), clearTimeout(b);
  }, m = () => {
    if (!c) {
      if (Date.now() >= i) return u();
      x_(e, a, s) && (u(), s.startSession?.(e, a, r));
    }
  }, b = setTimeout(u, mp);
  d = s.subscribe?.(m) ?? (() => {
  }), m();
}
function w_({ hostId: e, path: a, className: r, worktrees: s, request: i, parentChoices: c, emptyAgent: d, ...u }) {
  const [m, b] = U.useState(s), v = (H) => !!ct().coreCan?.(H, e), h = cu(), g = `${e}:${a}`, y = U.useMemo(() => {
    if (Array.isArray(c)) return c;
    if (!v("workspace.nest")) return [];
    const H = h?.projects?.find((A) => A.hostId === e && A.repoPath === a), j = [], L = (A, M) => {
      for (const q of A ?? [])
        M && j.push({ id: q.id, name: q.name, path: q.path }), L(q.children, !0);
    };
    return L(H?.workspaces, !1), j;
  }, [c, h, e, a]), k = e === "local" && v("worktree.job"), T = u.setupSupported ?? (e === "local" && v("project.setup.v1") && !!h?.projects?.some((H) => H.hostId === e && H.repoPath === a)), C = Lt((H) => H.worktreeSetup?.(e, a) ?? null), Y = u.setup !== void 0 ? u.setup : C, E = u.deleteSupported ?? v("worktree.delete"), X = u.startFromSupported ?? v("worktree.startFrom"), K = Lt((H) => H.emptyWorkspaceAgent?.() ?? void 0), V = d ?? K ?? void 0, J = Lt((H) => H.worktreeMenuRequest?.() ?? null), _ = J?.projectKey === g ? J.nonce : null, x = U.useMemo(() => i ?? (_ == null ? null : J), [i, _]), [N, R] = U.useState(x);
  ht(() => {
    x && R(x);
  }, [x]);
  const z = U.useRef({});
  z.current = { background: k, deleteSupported: E, setupSupported: T, projectId: h?.projects?.find((H) => H.hostId === e && H.repoPath === a)?.id };
  const O = U.useMemo(() => {
    const H = (j, L) => ct().ask(j, { hostId: e, repoPath: a, ...L });
    return {
      list: async () => {
        const j = await H("worktree.list", {});
        return j?.type === "worktree.list.result" && b({ worktrees: j.worktrees ?? [], defaultRoot: j.defaultRoot ?? "", baseRef: j.baseRef, refs: j.refs ?? [] }), fr(j);
      },
      create: async ({ branch: j, newBranch: L, path: A, extra: M, agent: q, runSetup: W, setupFolder: $ }) => {
        const { background: S, setupSupported: G } = z.current, P = {
          branch: j,
          newBranch: !!L,
          path: A ?? null,
          name: M?.name ?? null,
          startFrom: M?.startFrom ?? null,
          parentWorkspaceId: M?.parentWorkspaceId ?? null,
          ...G && W ? { runSetup: W, setupFolder: $ ?? null } : {}
        }, et = await H(S ? "worktree.job.start" : "worktree.create", P), rt = S ? "worktree.job.started" : "worktree.done";
        if (et?.type !== rt) return { error: fr(et).error ?? Qc };
        const ut = S ? et.job?.path : et.path;
        return q && ut && Wh(e, ut, q), { background: S, setup: S ? void 0 : et.setup ?? void 0 };
      },
      // Sets (null clears) the project's setup command; runs nothing.
      saveSetup: async (j, L) => {
        const { projectId: A } = z.current;
        if (!A) return { error: "This folder is not a Project here." };
        try {
          const M = await ct().ask("project.setup", { projectId: A, command: j ?? null, forAgents: !!L });
          return M?.type === "project.updated" ? {} : { error: fr(M).error ?? Qc };
        } catch (M) {
          return { error: String(M?.message ?? M) };
        }
      },
      openSession: (j) => jr("session.open", { id: j }),
      remove: async (j, L) => {
        const A = await H("worktree.remove", { path: j, force: !!L, deleteBranch: z.current.deleteSupported });
        return { ...fr(A), preservedBranch: A?.type === "worktree.done" ? A.preservedBranch ?? void 0 : void 0 };
      },
      deleteBranch: async (j, L) => fr(await H("worktree.branch.delete", { branch: j, expectedHead: L })),
      open: (j) => ct().startSession?.(e, j, "terminal"),
      // The window forgets the request; the screen keeps it until a newer one, as clearing it would re-run (and so
      // cancel) the screen's effect that a measurement put off until the next frame (`measured`).
      takeRequest: () => ct().takeWorktreeRequest?.()
    };
  }, [e, a]);
  return U.createElement(uu, {
    hostId: e,
    cwd: a,
    projectKey: g,
    className: r,
    worktrees: m,
    background: k,
    startFromSupported: X,
    deleteSupported: E,
    parentChoices: y,
    emptyAgent: V,
    request: N,
    actions: O,
    setupSupported: T,
    setup: Y
  });
}
const __ = (e, a) => {
  if (!ct().followPointer?.(e)) return;
  const r = a.items();
  for (const s of r) s.getBoundingClientRect();
  r[0]?.parentElement?.getBoundingClientRect(), yy(e, a);
}, k_ = () => Lt((e) => e.workspaceTabs());
function S_({ visual: e, full: a }) {
  const r = a ? `${e.id}#full` : e.id;
  return ht(() => () => ct().engines?.release("chat-visual", r), [r]), U.createElement("div", { "data-perch-engine": "chat-visual", "data-perch-key": r, role: "img", "aria-label": e.title, "data-testid": "chat-visual-image", className: "size-full" });
}
let E_ = 0;
function pp({ text: e, refs: a = "", outer: r, after: s }) {
  const i = ct().markdown, c = U.useMemo(() => `chat-markdown-${++E_}`, []);
  pa(() => {
    i?.show(c, (e ?? "") + a);
  }, [c, e, a]), ht(() => () => i?.release(c), [c]);
  let { top: d, bottom: u } = _x(e);
  return s && (d = Math.max(d, 0.5)), U.createElement("div", { className: r ? "message__markdown min-w-0" : "min-w-0", "data-testid": r ? "chat-markdown" : void 0, "data-perch-engine": "chat-markdown", "data-perch-key": c, style: d || u ? { marginTop: `${d}em`, marginBottom: `${u}em` } : void 0 });
}
const pl = /* @__PURE__ */ new Map();
function N_({ lang: e, source: a }) {
  const r = `${e}:${a}`;
  return pa(() => (pl.set(r, (pl.get(r) ?? 0) + 1), () => void pl.set(r, (pl.get(r) ?? 1) - 1)), [r]), ht(() => () => {
    pl.get(r) === 0 && (pl.delete(r), ct().engines?.release("chat-diagram", r));
  }, [r]), U.createElement("div", { className: "my-2 min-w-0", "data-perch-engine": "chat-diagram", "data-perch-key": r, role: "img", "aria-label": a.slice(0, 500), "data-testid": "chat-diagram" });
}
function z_({ text: e, streaming: a = !1 }) {
  const r = !!ct().coreCan?.(rx), s = U.useMemo(() => Ax(e, a, r), [e, a, r]);
  if (s.length === 1 && s[0].kind === "markdown") return U.createElement(pp, { text: s[0].text, outer: !0 });
  let i = au;
  return U.createElement(
    "div",
    { className: "message__markdown min-w-0", "data-testid": "chat-markdown" },
    s.map((c, d) => {
      if (c.kind === "diagram") return U.createElement(N_, { key: `diagram-${d}`, lang: c.lang, source: c.source });
      if (c.kind !== "ui") return U.createElement(pp, { key: `markdown-${d}`, text: c.text, refs: c.refs, after: d > 0 });
      const u = i;
      return i = _h(c.blocks, u).left, U.createElement(qx, { key: `ui-${d}`, blocks: c.blocks, budget: u });
    })
  );
}
let T_ = 0;
function C_({ path: e, content: a }) {
  const { source: r, truncated: s } = wx(a ?? ""), i = ct().markdown, c = U.useMemo(() => `markdown-${++T_}`, []);
  return pa(() => {
    i?.show(c, r);
  }, [c, r]), ht(() => () => i?.release(c), [c]), U.createElement(
    "div",
    { className: "min-h-0 min-w-0 flex-1 overflow-auto px-4 py-3 text-[0.8rem]", style: { display: "flex", flexDirection: "column" }, tabIndex: 0, role: "region", "aria-label": `Rendered preview of ${e}`, "data-testid": "workspace-markdown-preview" },
    s && U.createElement(
      "p",
      { role: "status", className: "mt-0 text-[0.7rem] text-yellow", "data-testid": "workspace-markdown-truncated" },
      `This document is large: only the first ${Zs.toLocaleString()} characters are rendered. Switch to Source to see all of it.`
    ),
    U.createElement(
      "div",
      { className: "message__markdown file-markdown", style: { display: "flex", flexDirection: "column", flex: "1 1 0%", minHeight: 0 } },
      U.createElement("div", { "data-perch-engine": "markdown", "data-perch-key": c, className: "min-h-0 min-w-0 flex-1" })
    )
  );
}
const M_ = ba("file-menu"), j_ = /* @__PURE__ */ new Map(), A_ = ["requestTree", "searchFiles", "openFile", "reloadFile", "requestPreview", "updateDraft", "saveFile", "overwriteFile", "setWrap"];
function O_(e, a = {}) {
  const r = Lt((g) => g.workspaceFiles(e)), s = !!a.git, i = r.git?.entries, c = U.useMemo(() => s && i?.length ? Cw(i) : j_, [i, s]), d = r.trees?.[""]?.state === "ready", { isGit: u, ready: m } = r.git ?? {};
  ht(() => {
    s && u && m && d && ct().gitReview?.(e)?.statusState !== "loading" && ct().gitDo("refreshStatus", e).catch(() => {
    });
  }, [s, u, m, d, e]);
  const b = U.useMemo(() => Object.fromEntries(A_.map((g) => [g, (...y) => (ct().filesDo(g, e, ...y), null)])), [e]), v = Lt((g) => !!g.contextBridgeAvailable?.(e)), h = U.useMemo(() => v ? (g) => {
    if (g.kind !== "editor") return ct().askAgent(e, g);
    const y = ct().workspaceFiles(e)?.documents?.[g.path];
    return ct().askAgent(e, { ...g, dirty: y?.content !== y?.savedContent });
  } : void 0, [v, e]);
  return U.useMemo(() => ({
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
const R_ = () => Lt((e) => e.statusLine()), D_ = () => Lt((e) => e.zoom()), B_ = () => Lt((e) => e.paneLook()), H_ = () => Lt((e) => e.keybindings?.() ?? []), U_ = Object.freeze({ usage: Object.freeze([]), updatedAt: 0, spend: null, redeemResult: null });
function q_(e) {
  const a = !!e?.keepFresh, r = Lt((i) => i.statusLine?.().connected ?? !1), s = Lt((i) => i.planUsage?.() ?? U_);
  return ht(() => {
    if (!a || !r) return;
    let i;
    const c = () => {
      ct().command("usage.get"), i = setTimeout(c, 18e4);
    };
    return c(), () => clearTimeout(i);
  }, [a, r]), s;
}
const L_ = () => ct().command("usage.get", { force: !0 }), G_ = (e) => ct().command("usage.redeemReset", { accountId: e }), Y_ = () => jr("app.zoom_reset"), K_ = {
  focused: "bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] hover:bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] text-fg font-semibold",
  visible: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg",
  hidden: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg"
}, V_ = (e, a, r) => ct().beginTabDrag?.(e, a, r);
function Q_(e) {
  ht(() => ct().onRequest?.("new-tab", e) ?? void 0, [e]);
}
const X_ = (e) => jr("browser.open", { workspaceId: e }), Z_ = (e, a) => jr("file.open", { workspaceId: e, path: a }), J_ = () => null, $_ = () => null, F_ = ba("new-file"), W_ = [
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
], I_ = /* @__PURE__ */ new Set(["discardPreview", "commitPreview", "previewBatch", "sendBatch"]);
function P_(e) {
  const a = {};
  for (const r of W_)
    a[r] = (...s) => {
      const i = ct().gitDo(r, e, ...s);
      return I_.has(r) ? i.then((c) => c ?? null, () => null) : (i.catch?.((c) => console.error(`perch: ${r}: ${c?.message ?? c}`)), null);
    };
  return a;
}
function tk(e) {
  const a = Lt((s) => s.gitReview(e)), r = U.useMemo(() => P_(e), [e]);
  return U.useMemo(() => ({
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
function Ih(e) {
  const { workspaceId: a } = e, r = `diff:${a}:${U.useId()}`, s = ct(), i = U.useRef(null);
  i.current !== r && (s.diff.open(r, { workspaceId: a }), i.current = r), s.diff.setProps(r, {
    path: e.path ?? null,
    wrap: !!e.wrap,
    layout: e.layout ?? "auto",
    canAsk: !!e.onAskAgent,
    selection: e.selection ?? null,
    editingCommentId: e.editingCommentId ?? null,
    editingBody: e.editingBody ?? "",
    reveal: e.reveal ?? null,
    collapsed: e.collapsed ?? [],
    viewed: e.onToggleViewed ? e.viewed ?? [] : null,
    canOpen: !!e.onOpenFile,
    canExpand: !!e.onShowAllLines,
    composer: e.selection && e.onSubmitComment ? { body: e.commentBody ?? "", target: e.commentTarget ?? null, canAsk: !!e.onAskLines } : null
  });
  const c = Lt((m) => m.gitReview(a)).comments ?? [], d = U.useSyncExternalStore(Kh, () => s.diff.seq(r)), u = U.useRef(e);
  return u.current = e, ht(() => {
    const m = u.current, b = (v) => c.find((h) => h.id === v);
    for (const v of s.diff.events(r))
      switch (v.type) {
        case "selectLine":
          m.onSelectLine?.(v.path, v.side, v.line, v.extend);
          break;
        case "addComment":
          m.onAddComment?.(v.path, v.side, v.line);
          break;
        case "askAgent":
          m.onAskAgent?.(v.path);
          break;
        case "toggleCollapsed":
          m.onToggleCollapsed?.(v.path);
          break;
        case "toggleViewed":
          m.onToggleViewed?.(v.path);
          break;
        case "openFile":
          m.onOpenFile?.(v.path);
          break;
        case "showAllLines":
          m.onShowAllLines?.();
          break;
        case "topFile":
          m.onTopFile?.(v.path);
          break;
        case "editComment": {
          const h = b(v.commentId);
          h && m.onEditComment?.(h);
          break;
        }
        case "editBody":
          m.onEditBody?.(v.text);
          break;
        case "saveEdit": {
          const h = b(v.commentId);
          h && m.onSaveEdit?.(h);
          break;
        }
        case "cancelEdit":
          m.onCancelEdit?.();
          break;
        case "commentBody":
          m.onCommentBody?.(v.text);
          break;
        case "submitComment":
          m.onSubmitComment?.();
          break;
        case "cancelComment":
          m.onCancelComment?.();
          break;
        case "askLines":
          m.onAskLines?.();
          break;
        case "resolve": {
          const h = b(v.commentId);
          h && m.onResolve?.(h);
          break;
        }
        case "delete": {
          const h = b(v.commentId);
          h && m.onDelete?.(h);
          break;
        }
      }
  }, [d, r]), U.createElement("div", { "data-perch-engine": "diff", "data-perch-key": r, "data-testid": "git-diff", className: e.className ?? "min-h-0 flex-1" });
}
Ih.splitLayout = !0;
function ek(e) {
  return U.createElement(Sw, { ...e, perch: ct() });
}
function nk(e, a) {
  const r = e.selection(a);
  if (r) return r;
  const s = e.value(a), i = s.split(`
`).length - (s.endsWith(`
`) && s.length ? 1 : 0);
  return { text: s, startLine: 1, endLine: Math.max(1, i) };
}
function ak({ onGo: e, onClose: a }) {
  const [r, s] = U.useState(""), i = (c) => {
    c?.preventDefault?.();
    const [d, u] = r.split(":").map((m) => Number.parseInt(m, 10));
    Number.isFinite(d) ? e(d, Number.isFinite(u) ? u : 1) : a();
  };
  return U.createElement(
    "div",
    { className: "flex shrink-0 items-center gap-2 border-b border-border px-3 py-1 text-[0.75rem] text-subtext-0", "data-testid": "editor-goto" },
    U.createElement("label", { htmlFor: "perch-editor-goto" }, "Go to line"),
    U.createElement("input", {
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
    U.createElement("button", { type: "button", className: Cr, onClick: i }, "OK")
  );
}
function lk({ value: e, onChange: a, onSave: r, onCaret: s, readOnly: i, wrap: c, label: d, path: u, docKey: m, onAskAgent: b, ref: v }) {
  const h = ct().editor, g = U.useRef(null);
  g.current = { onChange: a, onSave: r, onCaret: s, onAskAgent: b };
  const [y, , k] = String(m).split("\0"), T = !!h && k !== void 0 && /^\d+$/.test(k), C = Lt((N) => T ? N.workspaceFiles(y)?.carets?.[m] ?? null : null);
  ht(() => {
    C && g.current.onCaret?.({ line: C.line, col: C.col });
  }, [C?.line, C?.col]);
  const Y = U.useRef(e), [E, X] = U.useState(null), [K, V] = U.useState(!1), J = () => {
    if (!h || !g.current.onAskAgent) return;
    const { text: N, startLine: R, endLine: z } = nk(h, m);
    g.current.onAskAgent(N, R, z);
  };
  if (U.useImperativeHandle(v, () => ({
    openGoto: () => V(!0),
    focus: () => h?.focus(m),
    askAgent: J
  }), [m]), pa(() => {
    if (!h) return;
    h.open(m, { path: u, value: e, readonly: !!i, wrap: !!c, label: d }), Y.current = e;
    const N = h.watch(m, (R) => {
      for (const z of R)
        if (z.type === "change") {
          const O = h.value(m);
          Y.current = O, g.current.onChange?.(O);
        } else z.type === "caret" ? g.current.onCaret?.({ line: z.line, col: z.col }) : z.type === "save" ? g.current.onSave?.() : z.type === "goto" ? V(!0) : z.type === "contextmenu" && X({ x: z.x, y: z.y });
    });
    return () => {
      N(), h.park(m);
    };
  }, [m]), ht(() => {
    !h || T || e === Y.current || (Y.current = e, h.setValue(m, e, { external: !0 }));
  }, [m, e]), ht(() => {
    h?.setReadonly(m, !!i);
  }, [m, i]), ht(() => {
    h?.setWrap(m, !!c);
  }, [m, c]), !h)
    return U.createElement("textarea", { className: "h-full min-h-0 w-full flex-1 bg-transparent font-mono text-text", "aria-label": d, value: e, readOnly: i, onChange: (N) => a?.(N.target.value) });
  const _ = (N) => () => {
    X(null), N(), h.focus(m);
  }, x = E ? !!h.selection(m) : !1;
  return U.createElement(
    "div",
    { className: "relative flex h-full min-h-0 min-w-0 flex-1 flex-col", "aria-label": d },
    K && U.createElement(ak, {
      onGo: (N, R) => {
        V(!1), h.goTo(m, N, R), h.focus(m);
      },
      onClose: () => {
        V(!1), h.focus(m);
      }
    }),
    U.createElement("div", { "data-perch-engine": "editor", "data-perch-key": m, className: "min-h-0 min-w-0 flex-1" }),
    E && U.createElement(Vx, {
      x: E.x,
      y: E.y,
      readOnly: !!i,
      canUndo: h.canUndo(m),
      canRedo: h.canRedo(m),
      hasSelection: x,
      onClose: () => X(null),
      actions: {
        undo: _(() => h.undo(m)),
        redo: _(() => h.redo(m)),
        cut: _(() => h.cut(m)),
        copy: _(() => h.copy(m)),
        paste: _(() => h.paste(m)),
        selectAll: _(() => h.selectAll(m)),
        find: _(() => h.openSearch(m, !1)),
        replace: _(() => h.openSearch(m, !0)),
        gotoLine: () => {
          X(null), V(!0);
        },
        ...b ? { askAgent: () => {
          X(null), J();
        } } : {}
      }
    })
  );
}
const rk = Object.freeze({ pages: [], shownId: null, tabCount: 0 });
function sk(e) {
  const a = Lt((r) => r.browserPages?.(e) ?? rk);
  return U.useMemo(() => {
    const r = (s, i) => ct().command(s, { workspaceId: e, ...i });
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
  }, [a, e]);
}
function ik({ pageId: e, active: a }) {
  const r = `drawer
${e}`;
  return ht(() => {
    a && ct().command("browser.focus", { key: r });
  }, [a, r]), U.createElement("div", {
    "data-perch-engine": "browser",
    "data-perch-key": r,
    "data-testid": "browser-page",
    style: { display: "flex", flex: "1 1 0%", minHeight: 0, minWidth: 0 }
  });
}
const Mk = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  AgentIcon: Jh,
  BrowserPage: ik,
  ChatVisual: S_,
  Chevron: iu,
  CloseIcon: Oy,
  CodeEditor: lk,
  ConfirmDialog: d_,
  CopyButton: z2,
  DecisionsDialog: b_,
  Dialog: Fh,
  DiffView: Ih,
  EllipsisIcon: jy,
  FileAsset: ek,
  FileEntryMenu: M_,
  FileIcon: zw,
  FolderBrowser: p_,
  GearIcon: Ay,
  GitMarker: Mw,
  HostStateDot: By,
  InstructionsDialog: h_,
  Markdown: z_,
  MarkdownPreview: C_,
  MemoryDialog: g_,
  MenuCheckItem: ow,
  ModeSwitch: Bw,
  NewFilePrompt: F_,
  NewSessionMenu: o_,
  PageIcon: fw,
  PlusIcon: hh,
  QrCode: Qw,
  Select: Kc,
  SessionDot: l_,
  SessionMenu: i_,
  SettingRow: $w,
  SettingsGroup: Xw,
  SettingsQuery: Sr,
  SlashPopover: O2,
  Slot: r_,
  Submenu: iw,
  Switch: Fw,
  TabDragLayer: $_,
  TabMenu: J_,
  WorktreeMenu: y_,
  agentStateColor: G2,
  anchoredPopoverStyle: D2,
  assetKind: Eh,
  beginReorderDrag: __,
  beginTabDrag: V_,
  bindHost: Lx,
  buttonClass: oe,
  cn: Ct,
  drawConfirmationsInPlace: u_,
  drawFolderBrowserInPlace: f_,
  drawWorktreeInPlace: v_,
  formatPath: r4,
  ghostButton: q2,
  glassClass: a4,
  iconButton: L2,
  isMac: Vh,
  keyLabel: Yc,
  menuDividerClass: Ws,
  menuItemClass: Qh,
  menuPanel: Mr,
  nestSessions: a_,
  newId: B2,
  openBrowserTab: X_,
  openFileTab: Z_,
  pickFolder: X2,
  redeemUsageReset: G_,
  refreshUsage: L_,
  resetZoom: Y_,
  rowActionClass: U2,
  runCommand: jr,
  segmentClass: H2,
  settingsClass: Iw,
  shortcutFor: Y2,
  shortcutLabel: Xh,
  startPaneWhenReady: Wh,
  startSession: Q2,
  tabStateClass: K_,
  tapButtonClass: l4,
  tip: K2,
  useAddProject: $2,
  useAddProjectRequest: n_,
  useAgentChoices: e_,
  useAttachmentPreview: _2,
  useBrowserPages: sk,
  useDismissOnOutsideClick: Sh,
  useGitReview: tk,
  useHome: V2,
  useHostSnapshot: Lt,
  useHosts: Z2,
  useKeybindings: H_,
  useNativeChat: E2,
  useNavigation: cu,
  useNewTabRequest: Q_,
  useNotifications: t_,
  usePaneLook: B_,
  usePlanUsage: q_,
  useResourceState: n4,
  useSessionFolders: J2,
  useSettingsQuery: Ww,
  useStatusLine: R_,
  useWorkspaceFiles: O_,
  useWorkspaceTabs: k_,
  useZoom: D_,
  version: R2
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
const du = {
  display: (e, a) => a === "hidden" ? e.hidden() : a === "flex" ? e.flex() : e.block(),
  flex_direction: (e, a) => e[{ row: "flex_row", col: "flex_col", row_reverse: "flex_row_reverse", col_reverse: "flex_col_reverse" }[a]](),
  flex_wrap: (e, a) => a === "wrap" ? e.flex_wrap() : e.flex_nowrap(),
  items: (e, a) => e[`items_${a}`](),
  justify: (e, a) => e[`justify_${a}`](),
  self: (e, a) => a === "auto" ? e : e[`self_${a}`](),
  flex_grow: (e, a) => e.flex_grow(a),
  flex_shrink: (e, a) => e.flex_shrink(a),
  flex_basis: (e, a) => e.flex_basis(a),
  position: (e, a) => a === "absolute" ? e.absolute() : e.relative(),
  overflow_x: (e, a) => a === "hidden" ? e.overflow_x_hidden() : a === "scroll" ? e.overflow_x_scroll() : e,
  overflow_y: (e, a) => a === "hidden" ? e.overflow_y_hidden() : a === "scroll" ? e.overflow_y_scroll() : e,
  visibility: (e, a) => a === "invisible" ? e.invisible() : e.visible(),
  bg: (e, a) => e.bg(a),
  opacity: (e, a) => e.opacity(a),
  shadow: (e, a) => a === "none" ? e.shadow_none() : e[`shadow_${a}`](),
  cursor: (e, a) => e[`cursor_${a}`](),
  border_color: (e, a) => e.border_color(a),
  text_ellipsis: (e, a) => a ? e.text_ellipsis() : e,
  underline: (e, a) => a ? e.underline() : e,
  text_color: (e, a) => e.text_color(a),
  text_size: (e, a) => e.text_size(a),
  font_weight: (e, a) => e.font_weight(a),
  font_family: (e, a) => e.font_family(a),
  font_features: (e, a) => e.font_features(a),
  line_height: (e, a) => e.line_height(a),
  italic: (e, a) => a ? e.italic() : e.not_italic(),
  whitespace: (e, a) => a === "nowrap" ? e.whitespace_nowrap() : e.whitespace_normal(),
  text_align: (e, a) => e[`text_${a}`](),
  rounded: (e, a) => e.rounded(a)
};
for (const e of ["w", "h", "min_w", "min_h", "max_w", "max_h", "top", "right", "bottom", "left", "pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "gap_x", "gap_y", "border_t", "border_r", "border_b", "border_l", "rounded_tl", "rounded_tr", "rounded_br", "rounded_bl"])
  du[e] = (a, r) => a[e](r);
const jk = Object.keys(du);
function Is(e, a) {
  for (const [r, s] of Object.entries(a)) {
    const i = du[r];
    if (!i) throw new Error(`the description key ${r} has no GPUI builder`);
    s != null && (e = i(e, s));
  }
  return e;
}
const Da = (e) => ({ clientX: e?.position?.x ?? 0, clientY: e?.position?.y ?? 0, ...Ph(e) }), Ph = (e) => {
  const a = e?.modifiers ?? {};
  return { metaKey: !!a.platform, ctrlKey: !!a.control, shiftKey: !!a.shift, altKey: !!a.alt };
}, Xc = /* @__PURE__ */ new WeakSet(), Ps = /* @__PURE__ */ new WeakSet(), ti = /* @__PURE__ */ new WeakSet();
function hp(e, a, r) {
  const s = e.pressed, i = Da(r);
  return s && s.x === i.clientX && s.y === i.clientY ? s.id : a;
}
function ok(e, a, r, s) {
  if (e.name) return e.name;
  if (!(a.size || e.hover || e.focus || e.active || e.track_hover && fi.has(e.group) || r || s)) return null;
  const i = e.meta?.attrs["data-testid"];
  return i ? `~${e.id}:${i}` : `~${e.id}`;
}
const tg = (e) => (e.children ?? []).some((a) => a.kind === "text" ? String(a.text ?? "").trim() !== "" : tg(a));
function ck(e) {
  const a = e.meta?.attrs;
  return a && (a.title || (e.meta.tag === "button" && a["aria-label"] && !tg(e) ? a["aria-label"] : "") || a["data-overflow-title"]) || "";
}
const eg = (e, a = !1) => (e.children ?? []).some((r) => r.kind === "text" ? !a || /\s/.test(String(r.text ?? "").trim()) : r.kind === "div" && r.style?.flex_direction !== "row" && r.style?.whitespace !== "nowrap" && eg(r, !0)), Qe = (e) => e.style?.display !== "hidden";
let fi = /* @__PURE__ */ new Set(), gl = null, gp = null, bp = "nearest";
const Ak = 8;
let uk = 0;
function dk(e, a, r) {
  const s = e.scrolls ?? (e.scroll ? [e.scroll] : []);
  if (!s.length) return null;
  const i = a.areas ??= /* @__PURE__ */ new Map();
  let c = i.get(r);
  if (!c) {
    const u = new Set([...i.values()].map((b) => b.scroll));
    let m = s.find((b) => !u.has(b));
    if (!m) {
      const [b, v] = [...i].reduce((h, g) => g[1].seen < h[1].seen ? g : h);
      i.delete(b), m = v.scroll, m.set_scroll_top?.(0);
    }
    c = { scroll: m, ids: [], seen: 0 }, i.set(r, c);
  }
  c.seen = ++uk;
  const d = a.document;
  return d.scrollArea || (d.itemBounds = (u) => {
    for (const m of i.values()) {
      const b = m.ids.indexOf(u);
      if (b >= 0) return m.scroll.item_bounds?.(b) ?? null;
    }
    return null;
  }, d.scrollArea = (u) => {
    const m = i.get(u)?.scroll.scroll_top?.();
    return m?.height ? m : null;
  }), c;
}
function ng(e, a) {
  for (const r of e.children ?? []) {
    if (r.kind === "text") continue;
    if (r.id === a) return [r];
    const s = ng(r, a);
    if (s.length) return [r, ...s];
  }
  return [];
}
let Zc = null;
const vp = /* @__PURE__ */ new WeakMap();
function ag(e, a = /* @__PURE__ */ new Set()) {
  let r = vp.get(e);
  if (!r) {
    r = /* @__PURE__ */ new Set();
    for (const { group: s, style: i } of e.group_hover ?? []) "display" in i && r.add(s);
    for (const s of e.children ?? []) if (s.kind !== "text") for (const i of ag(s)) r.add(i);
    vp.set(e, r);
  }
  for (const s of r) a.add(s);
  return a;
}
let wn = null;
const fk = (e, a, r, s, i, c, d) => `${+a}|${r}|${s.text_size}|${s.line_height}|${s.whitespace}|${s.text_ellipsis}|${+i}|${c ? `${c.group}|${c.color}` : ""}|${+Xc.has(e)}|${+Ps.has(e)}|${+ti.has(e)}|${d.get(e)?.flex_basis ?? ""}|${e.outline ? `${e.outline.w}|${e.outline.offset}|${e.outline.color}` : ""}`, mk = 64, yp = /* @__PURE__ */ new WeakMap();
function lg(e) {
  let a = yp.get(e);
  if (a === void 0) {
    a = 1;
    for (const r of e.children ?? []) r.kind !== "text" && (a += lg(r));
    yp.set(e, a);
  }
  return a;
}
const xp = /* @__PURE__ */ new WeakMap();
function rg(e) {
  let a = xp.get(e);
  return a === void 0 && (a = e.style.overflow_x === "scroll" || e.style.overflow_y === "scroll" || (e.children ?? []).some((r) => r.kind !== "text" && rg(r)), xp.set(e, a)), a;
}
function sg(e, a, r, s) {
  let i = pk(a.get(e), r.get(e));
  if (e.kind === "text") return i;
  for (const c of e.children ?? []) sg(c, a, r, s) || (i = !1);
  return i && s.add(e), i;
}
function pk(e, a) {
  if (e === a) return !0;
  if (!e || !a) return !1;
  const r = Object.keys(e);
  if (r.length !== Object.keys(a).length) return !1;
  for (const s of r) if (e[s] !== a[s]) return !1;
  return !0;
}
function Jc(e, a, r, s, i = !1, c = !1, d = null, u = {}, m = !1, b = /* @__PURE__ */ new Map(), v = null) {
  if (e.kind === "text") return b.get(e)?.text ?? e.text;
  const h = wn && !i && !rg(e) && !gl?.has(e.id) && lg(e) <= mk ? fk(e, c, d, u, m, v, b) : null;
  if (h !== null && wn.clean.has(e)) {
    const y = wn.from.get(e), k = y?.key === h ? a.reuse(y.id, wn.generation) : null;
    if (k)
      return wn.next.set(e, { id: k.__id, key: h }), k;
  }
  const g = hk(gk(e, a, r, s, i, c, d, u, m, b, v), e, a, s, b);
  return h !== null && wn.next.set(e, { id: g.__id, key: h }), g;
}
function hk(e, a, r, s, i) {
  const c = a.outline;
  if (!c || a.kind === "image" && !a.markup) return e;
  const d = c.offset + c.w, u = { ...a.style, ...i.get(a) }, m = (h) => -d - (typeof u[`border_${h}`] == "number" ? u[`border_${h}`] : 0) || 0, b = { position: "absolute", top: m("t"), right: m("r"), bottom: m("b"), left: m("l"), border_t: c.w, border_r: c.w, border_b: c.w, border_l: c.w, border_color: c.color };
  for (const h of ["rounded", "rounded_tl", "rounded_tr", "rounded_br", "rounded_bl"]) {
    const g = a.style[h];
    typeof g == "number" && (b[h] = Math.max(0, g + d));
  }
  let v = Is(r.div(), b);
  return s.probing?.() && (v = v.id(`~focus-ring:${a.meta?.attrs?.["data-testid"] ?? a.id}`)), e.child(v);
}
function gk(e, a, r, s, i, c, d, u, m, b, v) {
  const h = Xc.has(e);
  c ||= e.style.opacity === 0 || e.style.visibility === "invisible" || e.style.display === "hidden";
  const g = c && !!e.name;
  c && (e.name || e.range_name) && (e = { ...e, range_name: void 0, also: void 0 }), e.style.text_color !== void 0 && (v = null), d = e.style.text_color ?? d;
  const y = !!e.hover?.text_color && ug(e), k = e.group ?? (y ? `~g${e.id}` : null);
  y && (v = { group: k, color: e.hover.text_color }), u = { ...u };
  for (const M of ["text_size", "line_height", "whitespace", "text_ellipsis"]) e.style[M] !== void 0 && (u[M] = e.style[M]);
  const T = new Set(e.events ?? []), C = i ? { count: 0, hits: /* @__PURE__ */ new Set(), at: null } : !c && !e.pointer_none && e.style.position === "absolute" ? Zc : null, Y = C ? C.count++ : -1;
  i && (Zc = C);
  let E;
  if (e.kind === "image" && !e.markup ? (E = a.image(e.src), e.object_fit && (E = E.object_fit(e.object_fit))) : E = a.div(), e.kind === "engine" && (E = E.child(s.engine ? s.engine(e.engine, e.key) : a.div())), e.markup && e.kind === "svg" && v && v.color !== d) {
    const { group: M, color: q } = v, W = () => a.div().absolute().top(0).left(0).size_full();
    E = E.child(W().group_hover(M, ($) => $.invisible()).child(s.icon(`~icon-${e.id}`, e.markup, d))).child(W().invisible().group_hover(M, ($) => $.visible()).child(s.icon(`~icon-${e.id}-hover`, e.markup, q)));
  } else e.markup && (E = E.child(s.icon(`~icon-${e.id}`, e.markup, e.kind === "svg" ? d : "")));
  const X = c ? "" : ck(e), K = ok(e, T, !!C, !!X);
  if (K && (E = E.id(K)), g && E.unprobed && (E = E.unprobed()), X && (E = E.tooltip(X, !e.meta.attrs.title && X === e.meta.attrs["data-overflow-title"])), e.measure && (E = E.measure(e.measure)), gl?.has(e.id) && !(e.children ?? []).some((M) => gl.has(M.id)) && (gl = null, E = E.reveal_in(gp, bp)), e.name && E.also_named) for (const M of e.also ?? []) E = E.also_named(M);
  E = Is(E, { ...e.style, ...b.get(e) });
  const V = u.whitespace !== "nowrap" && !u.text_ellipsis;
  m && V && e.style.flex_shrink !== 0 && e.style.min_w === void 0 && eg(e) && (E = E.min_w(0));
  for (const M of ["hover", "focus", "active"]) e[M] && (E = E[M]((q) => Is(q, e[M])));
  k && (E = E.group(k));
  for (const { group: M, style: q } of e.group_hover ?? []) {
    const { display: W, ...$ } = q;
    Object.keys($).length && (E = E.group_hover(M, (S) => Is(S, $)));
  }
  const J = (e.style.overflow_x === "scroll" || e.style.overflow_y === "scroll") && r.document ? dk(a, r, e.id) : null;
  if (J) {
    const { scroll: M } = J, q = r.document.scrollTarget;
    (q ? (e.children ?? []).filter(Qe).findIndex((S) => cg(S, q.id)) : -1) >= 0 && (r.document.scrollTarget = null, gl = new Set(ng(e, q.id).map((S) => S.id)), gp = M, bp = r.document.scrollBlock), E = E.track_scroll(M), J.ids = (e.children ?? []).filter(Qe).map((S) => S.id);
    const $ = r.document.scrollTo;
    $?.id === e.id && M.set_scroll_top && (r.document.scrollTo = null, M.set_scroll_top($.top));
  }
  const _ = e.style.overflow_x === "scroll" || e.style.overflow_y === "scroll";
  e.style.overflow_x === "scroll" && e.meta.attrs["data-edge-fades"] !== void 0 && (E = E.edge_fades());
  const x = i && !e.pointer_none || e.blocks_pointer;
  if ((_ && Ps.has(e) || x) && (E = E.on_scroll_wheel((M, q) => q.stop_propagation?.())), _ && T.has("scroll") && (e.meta.attrs["data-scroll-edges"] !== void 0 ? E = E.on_scroll_edges((M) => {
    r.dispatch(e.id, "scroll", {}), M.notify();
  }) : E = E.on_scroll_wheel((M, q) => {
    r.dispatch(e.id, "scroll", {}), q.notify();
  })), _ && e.meta.attrs["data-keep-place"] !== void 0 && (E = E.keep_place(String(e.meta.attrs["data-keep-place"]))), _ || Ps.has(e)) for (const M of e.children ?? []) M.kind !== "text" && Ps.add(M);
  e.kind === "input" && !e.disabled && (E = E.on_mouse_down("left", (M, q) => {
    M.bounds && r.setBounds(e.id, M.bounds), r.document && (r.document.lastInput = "pointer"), r.focus(e.id), q.notify();
  }));
  const N = e.kind === "input" ? e : e.meta?.tag === "label" ? og(e) : null;
  N && !N.disabled && /^(checkbox|radio)$/.test(N.input_type) && (E = E.on_click((M, q) => {
    q.stop_propagation?.(), r.toggle(N.id), q.notify();
  }));
  const R = ["click", "double_click", "context_menu", "mouse_down", "mouse_up"].some((M) => T.has(M));
  if (R || h) for (const M of e.children ?? []) M.kind !== "text" && Xc.add(M);
  if (R && (E = E.on_mouse_down("left", (M, q) => {
    q.stop_propagation?.(), M.bounds && r.setBounds(e.id, M.bounds);
    const W = { ...Da(M), button: 0, buttons: 1, detail: M.click_count }, $ = hp(r, e.id, M);
    r.pressed = null, r.dispatch($, "pointerdown", { ...W, pointerType: "mouse" }), r.dispatch($, "mousedown", W) && r.pressFocus?.($), q.notify();
  }), E = E.on_mouse_down("right", (M, q) => {
    q.stop_propagation?.(), M.bounds && r.setBounds(e.id, M.bounds);
    const W = hp(r, e.id, M);
    r.pressed = null, r.dispatch(W, "contextmenu", { ...Da(M), button: 2 }), q.notify();
  }), E = E.on_mouse_up("left", (M, q) => {
    q.stop_propagation?.();
    const W = { ...Da(M), button: 0 };
    r.dispatch(e.id, "pointerup", { ...W, pointerType: "mouse" }), r.dispatch(e.id, "mouseup", W), q.notify();
  }), E = E.on_click((M, q) => {
    r.dispatch(e.id, M.click_count === 2 && T.has("double_click") ? "dblclick" : "click", { detail: M.click_count, button: 0, ...Ph(M) }), q.notify();
  })), e.blocks_pointer && !R)
    for (const M of ["left", "right"]) E = E.on_mouse_down(M, (q, W) => W.stop_propagation?.());
  else if (h && !R)
    for (const M of ["left", "right"])
      E = E.on_mouse_down(M, (q) => {
        const W = Da(q);
        (r.pressed?.x !== W.clientX || r.pressed?.y !== W.clientY) && (r.pressed = { id: e.id, x: W.clientX, y: W.clientY });
      });
  if (T.has("drop") || ti.has(e)) for (const M of e.children ?? []) M.kind !== "text" && ti.add(M);
  (T.has("drop") || R && ti.has(e)) && (E = E.on_drop((M, q) => {
    r.drop(e.id, M.paths ?? []), q.notify();
  })), T.has("mouse_move") && (E = E.on_mouse_move((M) => {
    const q = Da(M);
    r.dispatch(e.id, "pointermove", { ...q, pointerType: "mouse" }), r.dispatch(e.id, "mousemove", q);
  }));
  const O = e.track_hover && fi.has(e.group);
  if ((O || T.has("hover")) && (E = E.on_hover((M, q) => {
    if (T.has("hover")) for (const W of M ? ["pointerenter", "mouseenter"] : ["pointerleave", "mouseleave"]) r.dispatch(e.id, W, { pointerType: "mouse" });
    O && (r.hover(e.id, M), q.notify());
  })), C && (E = E.on_mouse_down_out((M, q) => {
    const W = Da(M), $ = `${W.clientX},${W.clientY}`;
    if (C.at !== $ && (C.at = $, C.hits = /* @__PURE__ */ new Set()), C.hits.add(Y), C.hits.size < C.count) return;
    C.at = null;
    const S = r.targetAt?.(W.clientX, W.clientY), G = S ? r.dispatchOutside : r.dispatch;
    G(S ?? r.document.body.id, "pointerdown", { ...W, pointerType: "mouse" }), G(S ?? r.document.body.id, "mousedown", W), q.notify();
  })), e.kind === "input" && !/^(checkbox|radio|range|color|file|select)$/.test(e.input_type)) {
    const M = e.value ? String(e.value) : String(e.placeholder ?? "");
    let q = a.div().whitespace_nowrap().overflow_x_hidden();
    const W = Ba(u);
    if (W && (q = q.h(W)), e.input_type === "textarea" && e.value) {
      const $ = String(e.value).split(`
`);
      E = E.flex().flex_col(), $.forEach((S, G) => {
        let P = a.div().flex_none();
        if (W && (P = P.min_h(W)), e.caret && G === $.length - 1) {
          const et = a.div().w(1).flex_none().bg(d ?? "#ffffff").loop("opacity", { from: 1, to: 0, period: 800, easing: "linear" });
          P = P.flex().flex_row().flex_wrap();
          for (const rt of S.match(/\S+\s*|\s+/g) ?? []) P = P.child(a.div().flex_none().child(rt));
          P = P.child(W ? et.h(W) : et);
        } else S && (P = P.child(S));
        E = E.child(P);
      });
    } else {
      !e.value && d && (q = q.text_color(vk(d)));
      const $ = e.input_type === "password" && e.value ? "•".repeat([...M].length) : M;
      if (e.caret) {
        const S = a.div().w(1).flex_none().bg(d ?? "#ffffff").loop("opacity", { from: 1, to: 0, period: 800, easing: "linear" });
        q = q.flex().flex_row(), q = e.value ? q.child($).child(S) : M ? q.child(S.mr(-1)).child(M) : q.child(S.h(W ?? Math.round((u.text_size ?? 13) * 1.2))), E = E.child(q);
      } else M && (E = E.child(q.child($)));
    }
    e.field_w && (E = E.child(a.div().w(e.field_w).h(0))), e.input_type !== "textarea" && (E = E.flex().flex_col().justify_center());
  }
  const H = u.whitespace === "nowrap" ? Ba(u) : null, j = e.style.display === "flex" && !String(e.style.flex_direction ?? "row").startsWith("col");
  let L = !e.range_name;
  const A = e.style.display === "flex" && String(e.style.flex_direction ?? "row").startsWith("col") && (e.style.h === void 0 || e.style.h === "auto") && typeof e.style.max_h == "number";
  for (const M of (e.children ?? []).filter(Qe)) {
    const q = M.style?.flex_basis;
    A && M.style.flex_grow > 0 && (q === 0 || typeof q == "string" && q.endsWith("%")) && b.set(M, { ...b.get(M), flex_basis: "auto" });
    let W = Jc(M, a, r, s, !1, c, d, u, j && M.style?.position !== "absolute", b, v);
    const $ = !L && (M.kind === "text" || !M.meta), S = M.kind === "text" ? b.get(M)?.h ?? H : null, G = M.kind === "text" ? b.get(M)?.w : void 0;
    if ($ || S || G !== void 0) {
      let P = a.div();
      $ && (P = P.id(e.range_name)), $ && !j && e.style.display === "flex" && (P = P[`self_${bk[u.text_align] ?? "start"}`]().max_w("100%")), S && (P = P.h(S)), G !== void 0 && (P = P.w(G).flex_none().whitespace_nowrap()), W = P.child(W), L ||= $;
    }
    E = E.child(W);
  }
  return E;
}
const bk = { center: "center", right: "end", end: "end" };
function vk(e) {
  const a = String(e);
  if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(a)) return e;
  const r = a.length === 9 ? Number.parseInt(a.slice(7), 16) : 255;
  return `${a.slice(0, 7)}${Math.round(r / 2).toString(16).padStart(2, "0")}`;
}
const ig = /^(?:[!-,.-~]+|\S)$/u, og = (e) => {
  for (const a of e.children ?? []) {
    if (a.kind === "input" && /^(checkbox|radio)$/.test(a.input_type)) return a;
    const r = a.kind === "text" ? null : og(a);
    if (r) return r;
  }
  return null;
}, cg = (e, a) => e.id === a || (e.children ?? []).some((r) => r.kind !== "text" && cg(r, a)), ug = (e) => !!e.markup || (e.children ?? []).some((a) => a.kind !== "text" && ug(a));
function Ba(e) {
  const a = e.line_height;
  return typeof a == "string" && a.endsWith("px") ? Number.parseFloat(a) : typeof a == "number" && typeof e.text_size == "number" ? a * e.text_size : null;
}
function Ok(e, a, r, s, i = 0, c = !1) {
  const d = [e.root, ...e.overlays];
  fi = /* @__PURE__ */ new Set(), Zc = null;
  for (const y of d) ag(y, fi);
  const u = /* @__PURE__ */ new Map();
  s.measure && wk(d, s.measure, u);
  const m = i > 0 ? Ek(d, i, u) : /* @__PURE__ */ new Map();
  i > 0 && s.measure && yk(d, i, s.measure, m), kk(d, m), _k(d, m);
  for (const [y, k] of u) m.set(y, { ...m.get(y), ...k });
  const b = a.reuse && a.renderGeneration ? r.retained ??= { built: /* @__PURE__ */ new Map(), overrides: /* @__PURE__ */ new Map(), generation: -1 } : null, v = new Map(m);
  b && e.root && (wn = { from: b.built, generation: b.generation, clean: /* @__PURE__ */ new Set(), next: /* @__PURE__ */ new Map() }, sg(e.root, m, b.overrides, wn.clean));
  let h;
  try {
    h = a.div().relative().size_full().child(Jc(e.root, a, r, s, !1, !1, null, {}, !1, m)), b && Object.assign(b, { built: wn?.next ?? /* @__PURE__ */ new Map(), overrides: v, generation: a.renderGeneration() ?? -1 });
  } finally {
    wn = null, gl = null;
  }
  let g = c && e.overlays.length ? a.div().relative().size_full().window_layer() : h;
  for (const y of e.overlays) g = g.child(Jc(y, a, r, s, !0, !1, null, {}, !1, m));
  return g === h ? h : h.child(g);
}
function yk(e, a, r, s) {
  (Ys.scale !== a || Ys.measure !== r) && (Ys = { scale: a, measure: r, widths: /* @__PURE__ */ new WeakMap(), fonts: /* @__PURE__ */ new WeakMap(), keys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap() });
  const { widths: i, fonts: c, keys: d, visits: u } = Ys, m = [], b = (E, X) => s.set(E, { ...s.get(E), ...X }), v = (E, X) => {
    m.push(E, X), b(E, X);
  }, h = ["text_size", "font_weight", "font_family", "italic", "whitespace", "text_ellipsis"];
  function g(E, X, K) {
    if (E.kind === "text") {
      if (!(X.whitespace === "nowrap" || ig.test(E.text)) || X.text_ellipsis || K || typeof X.text_size != "number") return NaN;
      const O = r(E.text, { size: X.text_size, weight: X.font_weight ?? 400, family: X.font_family ?? ".SystemUIFont", italic: !!X.italic });
      return Number.isFinite(O) ? O : NaN;
    }
    if (!Qe(E) || E.kind === "input" || E.kind === "engine" || E.markup) return y(E);
    const V = `${X.text_size}|${X.font_weight}|${X.font_family}|${X.italic}|${X.whitespace}|${X.text_ellipsis}|${+K}`;
    if (d.get(E) === V && i.has(E)) return i.get(E);
    d.set(E, V);
    const J = { ...X };
    for (const z of h) E.style[z] !== void 0 && (J[z] = E.style[z]);
    J.text_ellipsis = !!E.style.text_ellipsis, c.set(E, J);
    const _ = E.style, x = (E.children ?? []).filter(un), N = x.map((z) => g(z, J, K || !!E.tabular));
    let R = y(E);
    if (!Number.isFinite(R) && _.w === void 0) {
      const z = x.map((H, j) => N[j] + (H.kind === "text" ? 0 : ft(H.style.ml) + ft(H.style.mr)));
      let O;
      x.length ? Ve(E) ? O = x.some((H) => H.kind !== "text" && H.style.flex_grow > 0) || _.flex_wrap === "wrap" ? NaN : z.reduce((H, j) => H + j, 0) + ft(_.gap_x) * (x.length - 1) : O = Math.max(...z) : O = 0, R = O + ft(_.pl) + ft(_.pr) + ft(_.border_l) + ft(_.border_r), typeof _.min_w == "number" && (R = Math.max(R, _.min_w)), typeof _.max_w == "number" && (R = Math.min(R, _.max_w));
    }
    return i.set(E, R), R;
  }
  const y = (E) => typeof E.style?.w == "number" ? E.style.w : NaN, k = () => ({ exact: 0, laid: 0 }), T = (E, X) => {
    if (!Number.isFinite(X))
      return Object.assign(E, k()), NaN;
    E.exact += X;
    const K = Math.round(E.exact * a + 1e-9) / a, V = K - E.laid;
    return E.laid = K, V;
  }, C = (E) => Ve(E) && E.style.flex_wrap !== "wrap" && (E.style.justify ?? "start") === "start";
  function Y(E) {
    if (!E || E.kind === "text" || !Qe(E)) return;
    const X = d.get(E), K = u.get(E);
    if (K && X !== void 0 && K.key === X) {
      for (let _ = 0; _ < K.log.length; _ += 2)
        m.push(K.log[_], K.log[_ + 1]), b(K.log[_], K.log[_ + 1]);
      return;
    }
    const V = m.length, J = (E.children ?? []).filter(un);
    if (C(E) && J.length > 1) {
      const _ = ft(E.style.gap_x), x = k(), N = !(_ && J.some((R) => R.kind === "text" || !Number.isFinite(ft(R.style.ml))));
      v(E, { border_l: T(x, ft(E.style.border_l)), pl: T(x, ft(E.style.pl)) }), N && _ && v(E, { gap_x: 0 }), J.forEach((R, z) => {
        const O = (z && N ? _ : 0) + (R.kind === "text" ? 0 : ft(R.style.ml));
        if (R.kind === "text")
          O && Object.assign(x, k());
        else {
          const A = T(x, O);
          Number.isFinite(A) && v(R, { ml: A });
        }
        const H = R.kind === "text" ? c.get(E) ?? {} : null, j = R.kind === "text" ? g(R, H, !!E.tabular) : i.get(R);
        if ((R.kind === "text" || !(R.style.flex_grow > 0)) && Number.isFinite(j)) {
          const A = { w: T(x, j) };
          R.kind !== "text" && typeof R.style.w != "number" && R.style.min_w === void 0 && (A.whitespace = "nowrap", A.flex_shrink = 0), v(R, A);
        } else Object.assign(x, k());
        if (R.kind !== "text") {
          const A = T(x, ft(R.style.mr));
          Number.isFinite(A) && v(R, { mr: A });
        }
      });
    }
    for (const _ of E.children ?? []) _.kind !== "text" && Y(_);
    X !== void 0 && u.set(E, { key: X, log: m.slice(V) });
  }
  for (const E of e)
    E && (g(E, {}, !1), Y(E));
}
let Ys = { scale: 0, measure: null };
const xk = /(?<= +)(?=[^ ])|(?<=[\p{L}\p{N}]-)(?=[\p{L}\p{N}])/u;
function wk(e, a, r) {
  const s = ["text_size", "font_weight", "font_family", "italic", "line_height"], i = (v) => typeof v == "number" ? v : 0, c = (v, h) => h && Er(h) && !Ve(h) && v.style.position !== "absolute" && !["start", "center", "end"].includes(v.style.self) && !["start", "center", "end"].includes(h.style.items);
  Ks.measure !== a && (Ks = { measure: a, walks: /* @__PURE__ */ new WeakMap() });
  const d = [], u = (v, h) => {
    d.push(v, h), r.set(v, { ...r.get(v), ...h });
  }, m = (v, h, g, y) => {
    if (!v || v.kind === "text" || !Qe(v)) return;
    const k = `${g}|${+c(v, h)}|${y.text_size}|${y.font_weight}|${y.font_family}|${y.italic}|${y.line_height}`, T = Ks.walks.get(v);
    if (T?.key === k) {
      for (let Y = 0; Y < T.log.length; Y += 2) u(T.log[Y], T.log[Y + 1]);
      return;
    }
    const C = d.length;
    b(v, h, g, y), Ks.walks.set(v, { key: k, log: d.slice(C) });
  }, b = (v, h, g, y) => {
    const k = v.style;
    let T = typeof k.w == "number" ? k.w : k.w === "100%" ? g : c(v, h) ? g - i(k.ml) - i(k.mr) : NaN;
    typeof k.max_w == "number" && (T = Math.min(T, k.max_w));
    const C = T - i(k.pl) - i(k.pr) - i(k.border_l) - i(k.border_r), Y = { ...y };
    for (const X of s) k[X] !== void 0 && (Y[X] = k[X]);
    const E = v.children ?? [];
    if (v.break_anywhere && Number.isFinite(C) && C > 0 && typeof Y.text_size == "number" && E.length && E.every((X) => X.kind === "text")) {
      const X = { size: Y.text_size, weight: Y.font_weight ?? 400, family: Y.font_family ?? ".SystemUIFont", italic: !!Y.italic }, K = (_) => a(_.trimEnd(), X) <= C + 0.01;
      let V = 0;
      for (const _ of E) {
        const x = [];
        for (const R of _.text.split(`
`)) {
          let z = "";
          for (const O of R.split(xk)) {
            if (K(z + O)) {
              z += O;
              continue;
            }
            z && x.push(z.trimEnd()), z = "";
            for (const H of O)
              z && !K(z + H) && (x.push(z), z = ""), z += H;
          }
          x.push(z.trimEnd());
        }
        const N = x.join(`
`);
        x.every((R) => !R || K(R)) ? N !== _.text && u(_, { text: N }) : V = NaN, V += x.length;
      }
      const J = Ba(Y);
      Number.isFinite(V) && J && k.h === void 0 && E.length === 1 && u(v, { h: V * J + i(k.pt) + i(k.pb) + i(k.border_t) + i(k.border_b) });
    }
    for (const X of E) m(X, v, Ve(v) ? NaN : C, Y);
  };
  for (const v of e) m(v, null, NaN, {});
}
let Ks = { measure: null };
function _k(e, a) {
  const r = (s, i, c) => {
    if (!s || s.kind === "text" || !Qe(s)) return;
    const d = s.style, u = c?.style.display === "flex" && Er(c) && (d.w === void 0 || d.w === "auto") && !d.min_w && (d.self && d.self !== "auto" ? d.self : c.style.items ?? "stretch") !== "stretch", m = Ve(s) && (d.flex_wrap ?? "nowrap") !== "nowrap", b = d.position === "absolute" ? d.w === void 0 && (d.left === void 0 || d.right === void 0) : !m && i && typeof d.w != "number";
    if ((b || !m && u && d.position !== "absolute") && Ve(s))
      for (const h of s.children ?? []) {
        const g = h.kind === "text" ? void 0 : h.style.flex_basis;
        h.kind !== "text" && h.style.flex_grow > 0 && (g === 0 || typeof g == "string" && g.endsWith("%")) && a.set(h, { ...a.get(h), flex_basis: "auto" });
      }
    for (const h of s.children ?? []) r(h, b, s);
  };
  for (const s of e) r(s, !1, null);
}
function kk(e, a) {
  const r = a.heights ?? /* @__PURE__ */ new Map(), s = (m) => r.get(m), i = (m) => {
    const b = s(m);
    if (Number.isFinite(b)) return b;
    if (m.kind === "text" || !Qe(m)) return 0;
    const v = m.style, h = typeof v.min_h == "number" ? v.min_h : 0, g = (m.children ?? []).filter(un), y = g.map((C) => i(C) + (C.kind === "text" ? 0 : Math.max(0, ft(C.style.mt) || 0) + Math.max(0, ft(C.style.mb) || 0))), k = g.length ? Ve(m) ? Math.max(...y) : y.reduce((C, Y) => C + Y, 0) + (v.display === "flex" ? (ft(v.gap_y) || 0) * (g.length - 1) : 0) : 0, T = [v.pt, v.pb, v.border_t, v.border_b].reduce((C, Y) => C + (ft(Y) || 0), 0);
    return Math.max(h, k + T);
  }, c = (m) => !(m.children ?? []).filter(un).length || Ve(m) ? NaN : i({ ...m, style: { ...m.style, h: void 0, max_h: void 0, min_h: void 0 } }), d = (m, b) => {
    const v = m.style;
    if (typeof v.h == "number") return v.h;
    if (typeof v.max_h == "number") return v.max_h;
    if (!b || !Er(b) || Ve(b)) return NaN;
    const h = b.style, g = typeof h.h == "number" ? h.h : typeof h.max_h == "number" ? h.max_h : NaN, y = (b.children ?? []).filter(un);
    let k = 0;
    for (const C of y) {
      if (C === m) continue;
      const Y = s(C);
      if (!Number.isFinite(Y)) return NaN;
      k += Y + (C.kind === "text" ? 0 : ft(C.style.mt) + ft(C.style.mb));
    }
    const T = h.display === "flex" ? ft(h.gap_y) * Math.max(0, y.length - 1) : 0;
    return g - ft(h.pt) - ft(h.pb) - ft(h.border_t) - ft(h.border_b) - k - T - ft(v.mt) - ft(v.mb);
  }, u = (m, b) => {
    if (!(!m || m.kind === "text" || !Qe(m))) {
      if (m.scrollbar > 0 && m.style.overflow_y === "scroll") {
        const v = c(m), h = d(m, b);
        Number.isFinite(v) && Number.isFinite(h) && v > h + 0.01 && a.set(m, { ...a.get(m), pr: ft(m.style.pr) + m.scrollbar });
      }
      for (const v of m.children ?? []) u(v, m);
    }
  };
  for (const m of e) u(m, null);
}
const Sk = ["text_size", "line_height", "whitespace", "text_ellipsis"], ft = (e) => e == null ? 0 : typeof e == "number" ? e : NaN, Er = (e) => e.style.display === "flex" ? e.style.flex_direction === "col" : !0, Ve = (e) => e.style.display === "flex" && (e.style.flex_direction ?? "row") === "row", un = (e) => e.kind === "text" || Qe(e) && e.style.position !== "absolute";
function Ek(e, a, r = /* @__PURE__ */ new Map()) {
  const s = [...r.values()].map((x) => x.h ?? "").join(",");
  (Vs.scale !== a || Vs.brokenKey !== s) && (Vs = { ...dg(a), brokenKey: s });
  const { heights: i, texts: c, textKeys: d, visits: u, places: m } = Vs, b = /* @__PURE__ */ new Map(), v = [], h = (x, N) => {
    const R = b.get(x);
    b.set(x, R ? { ...R, ...N } : N);
  }, g = (x, N) => {
    let R = null;
    for (const z in N)
      Number.isFinite(N[z]) && ((R ??= {})[z] = N[z]);
    R && (v.push(x, R), h(x, R));
  }, y = (x) => {
    for (let N = 0; N < x.length; N += 2)
      v.push(x[N], x[N + 1]), h(x[N], x[N + 1]);
  };
  function k(x, N) {
    if (x.kind === "text") return N.whitespace === "nowrap" || ig.test(x.text) ? Ba(N) ?? NaN : NaN;
    const R = `${N.text_size}|${N.line_height}|${N.whitespace}|${N.text_ellipsis}`;
    if (d.get(x) === R && i.has(x)) return i.get(x);
    let z = N;
    for (const A of Sk) x.style[A] !== void 0 && x.style[A] !== z[A] && (z === N && (z = { ...N }), z[A] = x.style[A]);
    d.set(x, R), c.set(x, z);
    const O = x.style, H = (x.children ?? []).filter(un), j = H.map((A) => k(A, z));
    let L;
    if (r.get(x)?.h !== void 0) L = r.get(x).h;
    else if (O.h !== void 0 && O.h !== "auto") L = ft(O.h);
    else if (x.kind === "engine") L = NaN;
    else if (x.kind === "input")
      L = (x.input_type === "textarea" || x.input_type === "select" ? NaN : Ba(z) ?? NaN) + ft(O.pt) + ft(O.pb) + ft(O.border_t) + ft(O.border_b), O.min_h !== void 0 && (L = Math.max(L, ft(O.min_h)));
    else {
      const A = H.map((q, W) => (q.kind === "text" ? 0 : ft(q.style.mt) + ft(q.style.mb)) + j[W]);
      let M;
      if (Ve(x)) M = O.flex_wrap === "wrap" ? NaN : O.items === "baseline" ? C(H, j, z) : Math.max(0, ...A);
      else if (Er(x)) {
        const q = H.some(($) => $.kind !== "text" && ($.style.flex_grow > 0 || $.style.flex_basis !== void 0)), W = O.display !== "flex" && H.some(($) => $.kind !== "text" && (ft($.style.mt) || ft($.style.mb)));
        M = q || W ? NaN : A.reduce(($, S) => $ + S, 0) + (O.display === "flex" ? ft(O.gap_y) * Math.max(0, H.length - 1) : 0);
      } else M = NaN;
      L = M + ft(O.pt) + ft(O.pb) + ft(O.border_t) + ft(O.border_b), O.min_h !== void 0 && (L = Math.max(L, ft(O.min_h))), O.max_h !== void 0 && (L = Math.min(L, ft(O.max_h)));
    }
    return i.set(x, L), L;
  }
  const T = (x) => (Ba(x) - (_r + Qp) * x.text_size) / 2 + _r * x.text_size;
  function C(x, N, R) {
    let z = 0, O = 0;
    for (const [H, j] of x.entries()) {
      const L = j.kind === "text" ? R : c.get(j);
      if (!(j.kind === "text" || (j.children ?? []).filter(un).every((W) => W.kind === "text")) || !Number.isFinite(N[H]) || typeof L.text_size != "number") return NaN;
      const M = j.kind === "text" ? {} : j.style, q = ft(M.mt) + ft(M.border_t) + ft(M.pt) + T(L);
      z = Math.max(z, q), O = Math.max(O, ft(M.mt) + N[H] + ft(M.mb) - q);
    }
    return z + O;
  }
  const Y = () => ({ exact: 0, laid: 0 }), E = (x, N) => {
    if (!Number.isFinite(N))
      return Object.assign(x, Y()), NaN;
    x.exact += N;
    const R = Math.round(x.exact * a + 1e-9) / a, z = R - x.laid;
    return x.laid = R, z;
  };
  function X(x) {
    if (x.kind === "text" || !Qe(x)) return;
    const N = d.get(x), R = u.get(x);
    if (R && N !== void 0 && R.key === N) return y(R.log);
    const z = v.length;
    for (const O of (x.children ?? []).filter((H) => H.kind !== "text" && Qe(H) && H.style.position === "absolute")) X(O);
    if (Er(x) && !Ve(x)) {
      const O = Y();
      g(x, { border_t: E(O, ft(x.style.border_t)), pt: E(O, ft(x.style.pt)) }), K(x, O);
    } else for (const O of (x.children ?? []).filter(un)) O.kind !== "text" && X(O);
    N !== void 0 && u.set(x, { key: N, log: v.slice(z) });
  }
  function K(x, N) {
    const R = (x.children ?? []).filter(un), z = x.style.display === "flex" ? ft(x.style.gap_y) : 0;
    if (z && R.some((O) => O.kind === "text")) {
      for (const O of R) O.kind !== "text" && X(O);
      return !1;
    }
    return z && g(x, { gap_y: 0 }), R.forEach((O, H) => {
      if (O.kind === "text") {
        const j = k(O, c.get(x) ?? {});
        Number.isFinite(j) ? g(O, { h: E(N, j) }) : Object.assign(N, Y());
        return;
      }
      if (g(O, { mt: E(N, (H ? z : 0) + ft(O.style.mt)) }), Number.isFinite(i.get(O))) J(O, N);
      else if (V(O)) {
        const j = O.style;
        g(O, { border_t: E(N, ft(j.border_t)), pt: E(N, ft(j.pt)) }), g(O, { pb: E(N, ft(j.pb)), border_b: E(N, ft(j.border_b)) });
      } else
        X(O), Object.assign(N, Y());
      g(O, { mb: E(N, ft(O.style.mb)) });
    }), !0;
  }
  function V(x) {
    const N = x.style, R = (x.children ?? []).filter(un), z = Ba(c.get(x) ?? {});
    return x.kind === "div" && !Ve(x) && R.length > 0 && R.every((O) => O.kind === "text") && Number.isInteger(z) && [N.h, N.min_h, N.max_h].every((O) => O === void 0 || O === "auto");
  }
  function J(x, N) {
    const R = `${d.get(x)}|${Math.round((N.exact - N.laid) * 1e6)}`, z = m.get(x);
    if (z && z.key === R) {
      y(z.log), N.exact += z.exact, N.laid += z.laid;
      return;
    }
    const O = v.length, [H, j] = [N.exact, N.laid];
    _(x, N), m.set(x, { key: R, log: v.slice(O), exact: N.exact - H, laid: N.laid - j });
  }
  function _(x, N) {
    const R = x.style;
    for (const L of (x.children ?? []).filter((A) => A.kind !== "text" && Qe(A) && A.style.position === "absolute")) X(L);
    const z = N.laid, O = N.exact;
    g(x, { border_t: E(N, ft(R.border_t)), pt: E(N, ft(R.pt)) });
    const H = R.h !== void 0 && R.h !== "auto" || r.get(x)?.h !== void 0, j = i.get(x) - ft(R.pt) - ft(R.pb) - ft(R.border_t) - ft(R.border_b);
    if (x.kind === "input")
      H || E(N, j);
    else if (Ve(x) || H && (R.justify ?? "start") !== "start") {
      for (const L of (x.children ?? []).filter(un)) L.kind !== "text" && X(L);
      H || E(N, j);
    } else !K(x, N) && !H && E(N, j);
    if (H) {
      N.exact = O + i.get(x), N.laid = Math.round(N.exact * a + 1e-9) / a, g(x, { h: N.laid - z });
      return;
    }
    g(x, { pb: E(N, ft(R.pb)), border_b: E(N, ft(R.border_b)) }), g(x, { h: N.laid - z });
  }
  for (const x of e)
    k(x, {}), X(x);
  return Object.defineProperty(b, "heights", { value: i }), b;
}
const dg = (e) => ({ scale: e, heights: /* @__PURE__ */ new WeakMap(), texts: /* @__PURE__ */ new WeakMap(), textKeys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap(), places: /* @__PURE__ */ new WeakMap() });
let Vs = dg(0);
const Rk = { sidebar: [{ name: "sidebar-root", selector: "aside.sidebar" }, { name: "sidebar-content", selector: "aside.sidebar > div:first-child" }, { name: "host-switcher", selector: '[data-testid="host-switcher"]' }, { name: "host-chip", selector: '[data-testid="host-switcher"] > div' }, { name: "host-badge", selector: ".sidebar__env-badge" }, { name: "host-name", selector: ".sidebar__env-host" }, { name: "host-meta", selector: '[data-testid="host-switcher"] > div > div:first-child > span:nth-child(3)' }, { name: "host-line", selector: ".sidebar__env-cwd" }, { name: "host-caret", selector: '[data-testid="host-switcher"] > span[aria-hidden="true"]' }, { name: "new-session-button", selector: 'button[data-testid^="new-session-"]', key: { self: !0, attr: "data-testid", strip: "new-session-" } }, { name: "new-session-icon", selector: 'button[data-testid^="new-session-"] > svg' }, { name: "new-session-label", selector: 'button[data-testid^="new-session-"]', textRange: !0 }, { name: "new-session-shortcut", selector: 'button[data-testid^="new-session-"] > span' }, { name: "search-sessions-button", selector: 'button[data-testid="sidebar-search-sessions"]' }, { name: "search-sessions-icon", selector: 'button[data-testid="sidebar-search-sessions"] > svg' }, { name: "overview", selector: '[data-testid="workspace-overview"]' }, { name: "overview-header", selector: '[data-testid="workspace-overview-header"]' }, { name: "overview-title", selector: '[data-testid="workspace-overview-title"]' }, { name: "projects-toggle", selector: '[data-testid="workspace-projects-collapse"]' }, { name: "projects-chevron", selector: '[data-testid="workspace-projects-collapse"] > svg' }, { name: "projects-rollup", selector: '[data-testid="workspace-projects-rollup"]' }, { name: "needs-you-button", selector: '[data-testid="workspace-needs-you"]' }, { name: "organize-button", selector: '[data-testid="workspace-organize"]' }, { name: "organize-icon", selector: '[data-testid="workspace-organize"] > svg' }, { name: "add-project-button", selector: '[data-testid="workspace-add-project"]' }, { name: "add-project-icon", selector: '[data-testid="workspace-add-project"] > svg' }, { name: "add-project-label", selector: '[data-testid="workspace-add-project"]', textRange: !0 }, { name: "project-list", selector: '[data-testid="project-list"]' }, { name: "project", selector: ".workspace-project", key: { self: !0, attr: "data-testid", strip: "workspace-project-" } }, { name: "project-header", selector: ".workspace-project > div:first-child", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-toggle", selector: '[data-testid^="project-toggle-"]', key: { self: !0, attr: "data-testid", strip: "project-toggle-" } }, { name: "project-chevron", selector: '[data-testid^="project-toggle-"] > svg:not([data-testid])', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-folder-icon", selector: '[data-testid="project-folder-icon"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-name", selector: '[data-testid^="project-toggle-"] strong', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-branch", selector: '[data-testid^="project-toggle-"] > span.whitespace-nowrap', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-dirty-mark", selector: '[data-testid^="project-toggle-"] > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-rollup", selector: '[data-testid^="project-rollup-"]', key: { self: !0, attr: "data-testid", strip: "project-rollup-" } }, { name: "project-rollup-badge", selector: '[data-testid^="project-rollup-"] > span', key: { closest: '[data-testid^="project-rollup-"]', attr: "data-testid", strip: "project-rollup-" } }, { name: "project-menu-button", selector: '[data-testid^="workspace-project-menu-"]', key: { self: !0, attr: "data-testid", strip: "workspace-project-menu-" } }, { name: "project-add-button", selector: ".workspace-project > div:first-child .worktree-menu__btn", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-workspaces", selector: ".workspace-project__workspaces", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "workspace", selector: '[data-testid="workspace-tree-root"] [data-testid^="workspace-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-button", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-icon", selector: '[data-testid="workspace-tree-root"] [data-testid="workspace-checkout-icon"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-name", selector: '[data-testid="workspace-tree-root"] strong[title="Double-click to rename"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-branch", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.items-baseline > span', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-dirty-mark", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-pinned-label", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.shrink-0:not([title])', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "hidden-worktrees-button", selector: '[data-testid^="workspace-hidden-"]', key: { self: !0, attr: "data-testid", strip: "workspace-hidden-" } }, { name: "session-row", selector: 'div[class~="group/row"]', key: { find: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-button", selector: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', key: { self: !0, attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark", selector: ".agent-mark", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark-icon", selector: ".agent-mark > span > *", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-title", selector: 'button[data-testid^="workspace-session-"] > span.whitespace-nowrap', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-row-detail", selector: '[data-testid="session-row-detail"]', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-row-project", selector: '[data-testid="session-row-project"]', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-title", selector: "button[data-session] span.truncate:not([data-testid])", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-detail", selector: '[data-testid="status-row-detail"]', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-state-badge", selector: '[data-testid^="session-state-"]', key: { self: !0, attr: "data-testid", strip: "session-state-" } }, { name: "session-menu-button", selector: '[data-testid^="session-menu-button-"]', key: { self: !0, attr: "data-testid", strip: "session-menu-button-" } }, { name: "session-fold-button", selector: '[data-testid^="session-fold-"]', key: { self: !0, attr: "data-testid", strip: "session-fold-" } }, { name: "session-elbow", selector: '[data-testid^="session-elbow-"]', key: { self: !0, attr: "data-testid", strip: "session-elbow-" } }, { name: "session-rollup", selector: '[data-testid^="session-rollup-"]', key: { self: !0, attr: "data-testid", strip: "session-rollup-" } }, { name: "bots", selector: '[data-testid="workspace-bots"]' }, { name: "bots-header", selector: '[data-testid="workspace-bots"] > div:first-child' }, { name: "bots-toggle", selector: '[data-testid="workspace-bots-collapse"]' }, { name: "bots-label", selector: '[data-testid="workspace-bots-collapse"]', textRange: !0 }, { name: "bots-chevron", selector: '[data-testid="workspace-bots-collapse"] > svg' }, { name: "bots-rollup", selector: '[data-testid="workspace-bots-rollup"]' }, { name: "chats", selector: '[data-testid="workspace-chats"]' }, { name: "chats-header", selector: '[data-testid="workspace-chats"] > div:first-child' }, { name: "chats-toggle", selector: '[data-testid="workspace-chats-collapse"]' }, { name: "chats-label", selector: '[data-testid="workspace-chats-collapse"]', textRange: !0 }, { name: "chats-chevron", selector: '[data-testid="workspace-chats-collapse"] > svg' }, { name: "chats-menu-button", selector: '[data-testid="workspace-chats-menu"]' }, { name: "chats-new-button", selector: '[data-testid="workspace-chats-new"]' }, { name: "chats-new-icon", selector: '[data-testid="workspace-chats-new"] > svg' }, { name: "status-view", selector: '[data-testid="workspace-status-view"]' }, { name: "status-section", selector: '[data-testid^="status-section-"]:not([data-testid^="status-section-title-"])', key: { self: !0, attr: "data-testid", strip: "status-section-" } }, { name: "status-heading", selector: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', key: { self: !0, attr: "data-testid" } }, { name: "status-heading-dot", selector: '[data-testid^="status-section-title-"] > span:first-child, [data-testid="status-no-sessions-title"] > span:first-child', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-label", selector: '[data-testid^="status-section-title-"] > span:nth-child(2), [data-testid="status-no-sessions-title"] > span:nth-child(2)', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-count", selector: '[data-testid^="status-section-title-"] > span[aria-label], [data-testid="status-no-sessions-title"] > span[aria-label]', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-note", selector: '[data-testid^="status-section-title-"] > span.truncate, [data-testid="status-no-sessions-title"] > span.truncate', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-project", selector: 'div[data-testid^="status-project-"]', key: { self: !0, attr: "data-testid", strip: "status-project-" } }, { name: "status-project-header", selector: 'div[data-testid^="status-project-"] > div:first-child', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-icon", selector: 'div[data-testid^="status-project-"] > div:first-child > svg', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-title", selector: '[data-testid="status-project-title"]', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-empty-project", selector: '[data-testid^="status-empty-project-"]', key: { self: !0, attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-icon", selector: '[data-testid^="status-empty-project-"] > button:first-child > svg', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-title", selector: '[data-testid^="status-empty-project-"] > button > span.whitespace-nowrap', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "settings-bar", selector: "aside.sidebar > div:last-child" }, { name: "settings-gear", selector: '[data-testid="settings-gear"]' }, { name: "settings-gear-icon", selector: '[data-testid="settings-gear"] > svg' }], tabs: [{ name: "tab-strip", selector: '[data-testid="tab-bar"]' }, { name: "tab-slot", selector: "[data-tab-entry]", key: { self: !0, attr: "data-tab-entry" } }, { name: "tab-separator", selector: '[data-testid="tab-separator"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab", selector: "button.tab-bar__tab", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon", selector: 'button.tab-bar__tab > span[aria-hidden="true"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon-glyph", selector: 'button.tab-bar__tab > span[aria-hidden="true"] > *', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-label", selector: "button.tab-bar__tab span.truncate", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-dirty", selector: 'button.tab-bar__tab span[aria-label="unsaved changes"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-stack-count", selector: '[data-testid^="tab-stack-count-"]', key: { self: !0, attr: "data-testid", strip: "tab-stack-count-" } }, { name: "tab-close", selector: '[data-tab-entry] > button[aria-label^="Close"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-close-glyph", selector: '[data-tab-entry] > button[aria-label^="Close"] > svg', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-new", selector: '[data-testid="tab-new"]' }, { name: "tab-new-glyph", selector: '[data-testid="tab-new"] > svg' }], status: [{ name: "status-bar", selector: "footer.status-bar" }, { name: "status-location", selector: ".status-bar__location" }, { name: "status-dot", selector: ".status-bar__location > span:first-child" }, { name: "status-host", selector: '[data-testid="status-host"]' }, { name: "status-cwd", selector: ".status-item--cwd" }, { name: "status-branch", selector: ".status-bar__branch" }, { name: "status-branch-icon", selector: ".status-bar__branch > svg" }, { name: "status-branch-name", selector: ".status-bar__branch > span" }, { name: "status-details", selector: ".status-bar__details" }, { name: "zoom-indicator", selector: '[data-testid="zoom-indicator"]' }, { name: "status-detail", selector: ".status-bar__details > span" }, { name: "status-usage", selector: ".status-bar__usage" }, { name: "usage-summary", selector: '[data-testid="usage-summary"]' }, { name: "usage-unavailable", selector: '[data-testid="usage-summary"] > span:only-child' }, { name: "usage-account", selector: '[data-testid="usage-summary"] > span.flex' }, { name: "usage-account-name", selector: '[data-testid="usage-summary"] > span.flex > span:first-child' }, { name: "usage-window", selector: '[data-testid="usage-summary"] > span.flex > span:not(:first-child)' }, { name: "status-connection", selector: '[data-testid="status-connection"]' }, { name: "status-connection-glyph", selector: '[data-testid="status-connection"] > svg' }], navigator: [{ name: "navigator-scrim", selector: "body > div.fixed.inset-0" }, { name: "navigator-panel", selector: '[data-testid="navigator"]' }, { name: "navigator-input", selector: '[data-testid="navigator-input"]' }, { name: "navigator-chips", selector: '[data-testid="navigator"] > div:nth-child(2)' }, { name: "navigator-chip", selector: '[data-testid^="navigator-filter-"]', key: { self: !0, attr: "data-testid", strip: "navigator-filter-" } }, { name: "navigator-list", selector: '[data-testid="navigator"] > div:nth-child(3)' }, { name: "navigator-notice", selector: '[data-testid="navigator"] > div:nth-child(3) > p[role]' }, { name: "navigator-empty", selector: '[data-testid="navigator"] div.text-center' }, { name: "navigator-command", selector: '[data-testid^="navigator-command-"]', key: { self: !0, attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-title", selector: '[data-testid^="navigator-command-"] > span:first-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-detail", selector: '[data-testid^="navigator-command-"] > span:last-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-row", selector: '[data-testid^="navigator-row-"]', key: { self: !0, attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-dot", selector: '[data-testid^="navigator-row-"] > :first-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-title", selector: '[data-testid^="navigator-row-"] > span:nth-child(2)', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-detail", selector: '[data-testid^="navigator-row-"] > span:last-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-note", selector: '[data-testid="navigator"] > p:last-child' }], "pane-menu": [{ name: "pane-menu", selector: '[data-testid="pane-context-menu"]' }, { name: "pane-menu-item", selector: '[data-testid="pane-context-menu"] > button', key: { self: !0, attr: "data-testid", strip: "pane-menu-" } }, { name: "pane-menu-divider", selector: '[data-testid="pane-context-menu"] > div.h-px' }, { name: "pane-menu-rename-row", selector: '[data-testid="pane-context-menu"] > div.flex' }, { name: "pane-menu-rename-input", selector: '[data-testid="pane-menu-rename-input"]' }, { name: "pane-menu-rename-confirm", selector: '[data-testid="pane-menu-rename-confirm"]' }], confirm: [{ name: "confirm-scrim", selector: "body > div.fixed.inset-0" }, { name: "confirm-panel", selector: '[data-testid="confirm-dialog"]' }, { name: "confirm-message", selector: ".confirm-dialog__message" }, { name: "confirm-extra", selector: '[data-testid="confirm-dialog"] > :not(.confirm-dialog__message):not(div.flex)' }, { name: "confirm-buttons", selector: '[data-testid="confirm-dialog"] > div.flex' }, { name: "close-guard-stop-sub-sessions", selector: '[data-testid="close-guard-stop-sub-sessions"]' }, { name: "confirm-cancel", selector: '[data-testid="confirm-cancel"]' }, { name: "confirm-accept", selector: '[data-testid="confirm-accept"]' }], dialog: [{ name: "dialog-scrim", selector: "body > div.fixed.inset-0" }, { name: "dialog-panel", selector: '[data-testid="file-name-dialog"]' }, { name: "dialog-title", selector: '[data-testid="file-name-dialog"] > h2' }, { name: "dialog-input", selector: '[data-testid="file-name-input"]' }, { name: "dialog-hint", selector: '[data-testid="file-name-dialog"] > p:not([role])' }, { name: "dialog-error", selector: '[data-testid="file-name-dialog"] > p[role="alert"]' }, { name: "dialog-buttons", selector: '[data-testid="file-name-dialog"] > div.flex' }, { name: "dialog-cancel", selector: '[data-testid="file-name-dialog"] > div.flex > button:first-child' }, { name: "dialog-confirm", selector: '[data-testid="file-name-confirm"]' }], toast: [{ name: "toast-stack", selector: '[data-testid="toast"]' }, { name: "toast-card", selector: '[data-testid="toast"] .animate-toast-in' }, { name: "toast-open", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"])' }, { name: "toast-mark", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > :first-child' }, { name: "toast-heading", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:first-child' }, { name: "toast-detail", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:nth-child(2)' }, { name: "toast-dismiss", selector: '[data-testid^="toast-dismiss-"]' }, { name: "toast-dismiss-glyph", selector: '[data-testid^="toast-dismiss-"] > svg' }], "pane-header": [{ name: "pane-header", selector: '[data-testid^="pane-header-"]', key: { self: !0, attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid])', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon-glyph", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid]) > *', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-name", selector: '[data-testid^="pane-header-"] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state", selector: '[data-testid^="pane-header-"] > span.flex[title]', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-dot", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.rounded-full', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-word", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-controls", selector: '[data-testid^="tile-controls-"]', key: { self: !0, attr: "data-testid", strip: "tile-controls-" } }, { name: "pane-expand", selector: '[data-testid^="tile-expand-"]', key: { self: !0, attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-expand-glyph", selector: '[data-testid^="tile-expand-"] > svg', key: { closest: '[data-testid^="tile-expand-"]', attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-close", selector: '[data-testid^="tile-close-"]', key: { self: !0, attr: "data-testid", strip: "tile-close-" } }, { name: "pane-close-glyph", selector: '[data-testid^="tile-close-"] > svg', key: { closest: '[data-testid^="tile-close-"]', attr: "data-testid", strip: "tile-close-" } }, { name: "pane-corner", selector: "div.pointer-events-auto.absolute" }], "new-session": [{ name: "launcher", selector: ".new-session-popover" }, { name: "launcher-filter", selector: '[data-testid="new-tab-filter"]' }, { name: "launcher-list", selector: "#new-tab-launcher-list" }, { name: "launcher-option", selector: '[role="option"]', key: { self: !0, attr: "data-testid" } }, { name: "launcher-option-icon", selector: '[role="option"] > :first-child:not(span.flex-1):not(kbd)', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-label", selector: '[role="option"] > span.flex-1', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-key", selector: '[role="option"] > kbd', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-note", selector: ".new-session-popover p[role]" }, { name: "agent-select", selector: '[data-testid="new-session-popover-agent"]' }, { name: "agent-manage", selector: ".new-session-popover > div:first-child > button:not([data-testid])" }, { name: "project-option", selector: '[data-testid^="project-option-"]', key: { self: !0, attr: "data-testid", strip: "project-option-" } }, { name: "project-option-name", selector: '[data-testid^="project-option-"]', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" }, textRange: !0 }, { name: "project-option-path", selector: '[data-testid^="project-option-"] > span', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" } }], "tab-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }, { name: "tab-menu-rename-form", selector: '[data-testid="tab-split-menu"] > form' }, { name: "tab-menu-rename-input", selector: '[data-testid="tab-menu-rename-input"]' }, { name: "tab-menu-rename-save", selector: '[data-testid="tab-split-menu"] > form > button' }], select: [{ name: "select-field", selector: '[data-testid="select-demo"]' }, { name: "select-field-label", selector: '[data-testid="select-demo"] > span.truncate' }, { name: "select-chevron", selector: '[data-testid="select-demo"] > svg' }, { name: "select-list", selector: '[role="listbox"]' }, { name: "select-option", selector: '[role="listbox"] > [role="option"]', key: { self: !0, attr: "data-value" } }, { name: "select-option-label", selector: '[role="listbox"] > [role="option"] > span.truncate, [role="listbox"] > [role="option"] > span > span.truncate:first-child', key: { closest: '[role="option"]', attr: "data-value" } }, { name: "select-option-description", selector: '[role="listbox"] > [role="option"] > span > span.truncate:nth-child(2)', key: { closest: '[role="option"]', attr: "data-value" } }, { name: "select-option-check", selector: '[role="listbox"] > [role="option"] > span[aria-hidden]', key: { closest: '[role="option"]', attr: "data-value" } }], "keybind-help": [{ name: "keybind-help-scrim", selector: "body > div.fixed.inset-0" }, { name: "keybind-help-panel", selector: '[data-testid="keybind-help"]' }, { name: "keybind-help-header", selector: '[data-testid="keybind-help"] > div:first-child' }, { name: "keybind-help-title", selector: '[data-testid="keybind-help"] h2' }, { name: "keybind-help-close", selector: '[aria-label="Close keybind help"]' }, { name: "keybind-help-close-glyph", selector: '[aria-label="Close keybind help"] > svg' }, { name: "keybind-help-search", selector: '[data-testid="keybind-help-search"]' }, { name: "keybind-help-list", selector: '[data-testid="keybind-help"] > div:last-child' }, { name: "keybind-help-empty", selector: '[data-testid="keybind-help"] div.text-center' }, { name: "keybind-help-group", selector: '[data-testid="keybind-help"] section' }, { name: "keybind-help-group-title", selector: '[data-testid="keybind-help"] section > h3' }, { name: "keybind-help-row", selector: '[data-testid="keybind-help"] li' }, { name: "keybind-help-keys", selector: '[data-testid="keybind-help"] li > kbd' }, { name: "keybind-help-description", selector: '[data-testid="keybind-help"] li > span' }], launcher: [{ name: "launcher-scrim", selector: "body > div.fixed.inset-0" }, { name: "launcher-panel", selector: '[data-testid="new-session-dialog"]' }, { name: "launcher-title", selector: '[data-testid="new-session-dialog"] > p' }, { name: "launcher-filter", selector: '[data-testid="new-session-filter"]' }, { name: "launcher-list", selector: "#new-session-list" }, { name: "launcher-row", selector: '[data-testid^="new-session-row-"]', key: { self: !0, attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-icon", selector: '[data-testid^="new-session-row-"] > :first-child:not(span):not(kbd)', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-label", selector: '[data-testid^="new-session-row-"] > span.shrink-0', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-detail", selector: '[data-testid^="new-session-row-"] > span.ml-auto', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-key", selector: '[data-testid^="new-session-row-"] > kbd', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-note", selector: "#new-session-list > p" }], "session-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }], "tab-drag": [{ name: "tab-drag-layer", selector: '[data-testid="tab-drag-layer"]' }, { name: "tab-drag-pane", selector: '[data-testid="tab-drag-layer"] > div.bg-surface-1\\/30' }, { name: "tab-drop-zone", selector: '[data-testid="tab-drop-zone"]', key: { self: !0, attr: "data-zone" } }, { name: "tab-drop-label", selector: '[data-testid="tab-drop-zone"] > span' }, { name: "tab-drag-ghost", selector: '[data-testid="tab-drag-ghost"]' }], start: [{ name: "start-panel", selector: '[data-testid="no-session-panel"], [data-testid="cli-start-panel"]' }, { name: "start-column", selector: '[data-testid$="-panel"] > div' }, { name: "start-logo", selector: '[data-testid="no-session-panel"] img' }, { name: "start-name", selector: '[data-testid$="-panel"] h1, [data-testid="no-session-panel"] h1, [data-testid="no-session-panel"] h2' }, { name: "start-hint", selector: '[data-testid$="-panel"] p' }, { name: "start-target", selector: '[data-testid="workspace-start-target"], [data-testid="cli-start-target"]' }, { name: "start-action", selector: '[data-testid="home-add-project"], [data-testid="no-session-create"], [data-testid^="workspace-start-"]:not([data-testid="workspace-start-target"]), [data-testid^="cli-start-agent-"]', key: { self: !0, attr: "data-testid" } }, { name: "start-status", selector: '[role="status"], [role="alert"]' }, { name: "start-status-action", selector: '[role="status"] > button, [role="alert"] > button' }, { name: "start-link", selector: '[data-testid$="-panel"] button.text-subtext-0' }, { name: "start-shortcut-row", selector: '[data-testid="no-session-panel"] dl > div' }, { name: "start-shortcut-label", selector: '[data-testid="no-session-panel"] dl dt' }, { name: "start-shortcut-key", selector: '[data-testid="no-session-panel"] dl kbd' }], "folder-browser": [{ name: "folder-browser", selector: '[data-testid="dir-browser"]' }, { name: "folder-browser-mode-toggle", selector: '[data-testid="dir-browser-mode-toggle"]' }, { name: "folder-browser-up", selector: '[data-testid="dir-browser-up"]' }, { name: "folder-browser-crumbs", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1' }, { name: "folder-browser-crumb", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1 button' }, { name: "folder-browser-filter", selector: '[data-testid="dir-browser-filter"]' }, { name: "folder-browser-list", selector: '[data-testid="dir-browser"] div.overflow-y-auto' }, { name: "folder-browser-entry", selector: '[data-testid^="dir-browser-entry-"]', key: { self: !0, attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-entry-name", selector: '[data-testid^="dir-browser-entry-"] > span:first-child', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-git", selector: '[data-testid^="dir-browser-entry-"] > span:last-child:not(:first-child)', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-note", selector: '[data-testid="dir-browser"] div.overflow-y-auto > div' }, { name: "folder-browser-use", selector: '[data-testid="dir-browser-use"]' }, { name: "folder-browser-path-input", selector: '[data-testid="project-path-input"]' }], instructions: [{ name: "instructions-scrim", selector: "body > div.fixed.inset-0" }, { name: "instructions-panel", selector: '[data-testid="instructions-dialog"]' }, { name: "instructions-title", selector: '[data-testid="instructions-dialog"] > h2' }, { name: "instructions-intro", selector: '[data-testid="instructions-dialog"] > p' }, { name: "instructions-label", selector: '[data-testid="instructions-dialog"] > label > span:first-child' }, { name: "instructions-count", selector: '[data-testid="instructions-count"]' }, { name: "instructions-text", selector: '[data-testid="instructions-text"]' }, { name: "instructions-folders", selector: '[data-testid="instructions-folders"]' }, { name: "instructions-error", selector: '[data-testid="instructions-error"]' }, { name: "instructions-cancel", selector: '[data-testid="instructions-dialog"] > div.flex.justify-end > button:first-child' }, { name: "instructions-save", selector: '[data-testid="instructions-save"]' }], memory: [{ name: "memory-scrim", selector: "body > div.fixed.inset-0", key: { self: !0, attr: "data-testid" } }, { name: "memory-panel", selector: '[data-testid="memory-dialog"]' }, { name: "memory-title", selector: '[data-testid="memory-dialog"] > h2' }, { name: "memory-intro", selector: '[data-testid="memory-dialog"] > p' }, { name: "memory-caps", selector: '[data-testid="memory-caps"]' }, { name: "memory-new", selector: '[data-testid="memory-new"]' }, { name: "memory-enabled", selector: '[data-testid="memory-enabled"]' }, { name: "memory-enabled-label", selector: '[data-testid="memory-dialog"] > label.flex > span' }, { name: "memory-note", selector: '[data-testid="memory-dialog"] > span.text-subtext-0' }, { name: "memory-row", selector: '[data-testid^="memory-row-"]', key: { self: !0, attr: "data-testid", strip: "memory-row-" } }, { name: "memory-open", selector: '[data-testid^="memory-open-"]', key: { self: !0, attr: "data-testid", strip: "memory-open-" } }, { name: "memory-file-title", selector: '[data-testid^="memory-row-"] button > span:first-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-summary", selector: '[data-testid^="memory-row-"] button > span.truncate', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-meta", selector: '[data-testid^="memory-row-"] button > span:last-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-delete", selector: '[data-testid^="memory-delete-"]', key: { self: !0, attr: "data-testid", strip: "memory-delete-" } }, { name: "memory-error", selector: '[data-testid="memory-error"]' }, { name: "memory-close", selector: '[data-testid="memory-dialog"] > div.flex.justify-end > button' }, { name: "memory-file-name", selector: '[data-testid="memory-file-name"]' }, { name: "memory-name", selector: '[data-testid="memory-name"]' }, { name: "memory-count", selector: '[data-testid="memory-count"]' }, { name: "memory-text", selector: '[data-testid="memory-text"]' }, { name: "memory-conflict", selector: '[data-testid="memory-conflict"]' }, { name: "memory-reload", selector: '[data-testid="memory-reload"]' }, { name: "memory-back", selector: '[data-testid="memory-back"]' }, { name: "memory-save", selector: '[data-testid="memory-save"]' }, { name: "memory-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "memory-confirm-message", selector: ".confirm-dialog__message" }], storage: [{ name: "storage-scrim", selector: "body > div.fixed.inset-0", key: { self: !0, attr: "data-testid" } }, { name: "storage-panel", selector: '[data-testid="storage-dialog"]' }, { name: "storage-title", selector: '[data-testid="storage-dialog"] > h2' }, { name: "storage-intro", selector: '[data-testid="storage-dialog"] > p' }, { name: "storage-summary", selector: '[data-testid="storage-summary"] > span' }, { name: "storage-scan", selector: '[data-testid="storage-scan"]' }, { name: "storage-cancel", selector: '[data-testid="storage-cancel"]' }, { name: "storage-list", selector: '[data-testid="storage-list"]' }, { name: "storage-group", selector: '[data-testid^="storage-group-toggle-"]', key: { self: !0, attr: "data-testid", strip: "storage-group-toggle-" } }, { name: "storage-group-tick", selector: '[data-testid^="storage-group-tick-"]', key: { self: !0, attr: "data-testid", strip: "storage-group-tick-" } }, { name: "storage-row", selector: '[data-testid^="storage-row-"]', key: { self: !0, attr: "data-testid", strip: "storage-row-" } }, { name: "storage-tick", selector: '[data-testid^="storage-tick-"]', key: { self: !0, attr: "data-testid", strip: "storage-tick-" } }, { name: "storage-row-label", selector: '[data-testid^="storage-row-"] > span > span:first-child > span:first-child', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-row-size", selector: '[data-testid^="storage-row-"] > span > span:first-child > span:last-child', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-row-path", selector: '[data-testid^="storage-row-"] > span > span:nth-child(2) > span:first-child', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-lock", selector: '[data-testid^="storage-lock-"]', key: { self: !0, attr: "data-testid", strip: "storage-lock-" } }, { name: "storage-warning", selector: '[data-testid^="storage-warning-"]', key: { self: !0, attr: "data-testid", strip: "storage-warning-" } }, { name: "storage-row-error", selector: '[data-testid^="storage-row-"] [role="alert"]', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-freed", selector: '[data-testid="storage-freed"]' }, { name: "storage-not-scanned", selector: '[data-testid="storage-not-scanned"]' }, { name: "storage-permissions", selector: '[data-testid="storage-permissions"]' }, { name: "storage-close", selector: '[data-testid="storage-dialog"] > div.flex.justify-end > button:first-child' }, { name: "storage-delete", selector: '[data-testid="storage-delete"]' }, { name: "storage-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "storage-confirm-message", selector: ".confirm-dialog__message" }, { name: "storage-confirm-paths", selector: '[data-testid="storage-confirm-paths"]' }, { name: "storage-confirm-warning", selector: '[data-testid^="storage-confirm-warning-"]', key: { self: !0, attr: "data-testid", strip: "storage-confirm-warning-" } }], worktree: [{ name: "worktree-plus", selector: '[data-testid^="worktree-menu-"]' }, { name: "worktree-popover", selector: '[role="dialog"][aria-label="Git worktrees"]' }, { name: "worktree-heading", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:first-child' }, { name: "worktree-project", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:last-child' }, { name: "worktree-list", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto' }, { name: "worktree-note", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto > div:not(.worktree-menu__entry)' }, { name: "worktree-entry", selector: '[data-testid^="worktree-entry-"]', key: { self: !0, attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-branch", selector: ".worktree-menu__entry-branch", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-badge", selector: '[data-testid^="worktree-entry-"] .worktree-menu__entry-branch > span', key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-path", selector: ".worktree-menu__entry-path", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-open", selector: '[data-testid^="worktree-open-"]', key: { self: !0, attr: "data-testid", strip: "worktree-open-" } }, { name: "worktree-remove", selector: '[data-testid^="worktree-remove-"]', key: { self: !0, attr: "data-testid", strip: "worktree-remove-" } }, { name: "worktree-error", selector: '[data-testid="worktree-error"]' }, { name: "worktree-new", selector: '[data-testid="worktree-new"]' }, { name: "worktree-name-input", selector: '[data-testid="worktree-name-input"]' }, { name: "worktree-start-input", selector: '[data-testid="worktree-start-input"]' }, { name: "worktree-branch-input", selector: '[data-testid="worktree-branch-input"]' }, { name: "worktree-parent-select", selector: '[data-testid="worktree-parent-select"]' }, { name: "worktree-new-branch", selector: '[data-testid="worktree-new-branch"]' }, { name: "worktree-path-input", selector: '[data-testid="worktree-path-input"]' }, { name: "worktree-agent-select", selector: '[data-testid="worktree-agent-select"]' }, { name: "worktree-create-cancel", selector: '[data-testid="worktree-create-cancel"]' }, { name: "worktree-create-submit", selector: '[data-testid="worktree-create-submit"]' }, { name: "worktree-setup-edit", selector: '[data-testid="worktree-setup-edit"]' }, { name: "worktree-run-setup", selector: '[data-testid="worktree-run-setup"]' }, { name: "worktree-setup-command", selector: '[data-testid="worktree-setup-command"]' }, { name: "worktree-setup-folder", selector: '[data-testid="worktree-setup-folder"]' }, { name: "worktree-setup-input", selector: '[data-testid="worktree-setup-input"]' }, { name: "worktree-setup-agents", selector: '[data-testid="worktree-setup-agents"]' }, { name: "worktree-setup-cancel", selector: '[data-testid="worktree-setup-cancel"]' }, { name: "worktree-setup-save", selector: '[data-testid="worktree-setup-save"]' }, { name: "worktree-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "worktree-confirm-message", selector: ".confirm-dialog__message" }, { name: "worktree-confirm-accept", selector: '[data-testid="confirm-accept"]' }, { name: "worktree-confirm-cancel", selector: '[data-testid="confirm-cancel"]' }], "terminal-search": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "term-search", selector: '[data-testid="term-search"]' }, { name: "term-search-input", selector: '[data-testid="term-search-input"]' }, { name: "term-search-button", selector: '[data-testid="term-search"] > button', key: { self: !0, attr: "title" } }], "agent-control": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "agent-control-chip", selector: '[data-testid="agent-control-chip"]' }, { name: "agent-control-label", selector: '[data-testid="agent-control-chip"] > span' }, { name: "agent-control-button", selector: '[data-testid="agent-control-chip"] > button' }, { name: "agent-control-error", selector: ".terminal__cli-error" }, { name: "agent-control-ended", selector: ".terminal__exited", key: { self: !0, attr: "data-testid" } }, { name: "agent-control-ended-text", selector: ".terminal__exited-text" }, { name: "agent-control-ended-button", selector: ".terminal__exited-actions > button", key: { self: !0, attr: "data-testid" } }], "phone-size": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "phone-size-notice", selector: '[data-testid="phone-size-notice"]' }, { name: "phone-size-chip", selector: '[data-testid="phone-size-chip"]' }, { name: "phone-size-heading", selector: '[data-testid="phone-size-notice"] span.font-semibold' }, { name: "phone-size-text", selector: '[data-testid="phone-size-notice"] span:not(.font-semibold)' }, { name: "phone-size-fold", selector: '[aria-label="Keep phone size and hide this"]' }, { name: "phone-size-button", selector: '[data-testid="phone-size-notice"] div.flex.flex-wrap > button, [data-testid="phone-size-chip"] > button' }], window: [{ name: "sidebar-card", selector: '[data-testid="sidebar-card"]' }, { name: "main-card", selector: '[data-testid="main-card"]' }, { name: "tools-card", selector: '[data-testid="tools-card"]' }, { name: "sidebar-toggle", selector: '[data-testid="sidebar-collapse-toggle"]' }, { name: "drawer-toggle", selector: '[data-testid="workspace-tools-toggle"]' }, { name: "resize-sidebar", selector: '[data-testid="resize-sidebar"]' }, { name: "resize-tools", selector: '[data-testid="resize-tools"]' }, { name: "tools-tab", selector: 'nav[aria-label="Files, Git and Browser"] > button' }, { name: "status-bar", selector: "footer.status-bar" }], settings: [{ name: "settings-modal", selector: '[data-testid="settings-modal"]' }, { name: "settings-nav-card", selector: '[data-testid="settings-modal"] > nav' }, { name: "settings-close", selector: '[data-testid="settings-close"]' }, { name: "settings-nav", selector: 'nav [data-testid^="settings-nav-"]', key: { self: !0, attr: "data-testid", strip: "settings-nav-" } }, { name: "settings-main-card", selector: '[data-testid="settings-modal"] > main' }, { name: "settings-search", selector: '[data-testid="settings-search"]' }, { name: "settings-title", selector: '[data-testid="settings-modal"] > main h1' }, { name: "settings-body", selector: '[data-testid="settings-modal"] .settings-modal__body' }, { name: "settings-group-title", selector: '[data-testid="settings-modal"] > main h3' }, { name: "settings-group-card", selector: '[data-testid="settings-modal"] > main section > div.rounded-ui' }, { name: "settings-row", selector: '[data-testid="settings-modal"] [data-setting-row]' }, { name: "settings-row-title", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:first-child' }, { name: "settings-row-description", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:nth-child(2)' }, { name: "settings-result-title", selector: '[data-testid^="settings-result-"] > h2' }], files: [{ name: "files-explorer", selector: '[data-testid="workspace-files-view"]' }, { name: "files-tree", selector: '[data-testid="workspace-file-tree-scroll"]' }, { name: "files-refresh", selector: '[aria-label="Refresh file tree"]' }, { name: "files-entry", selector: '[data-testid^="workspace-file-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-icon", selector: '[data-testid^="workspace-file-entry-"] > svg[data-file-icon]', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-name", selector: '[data-testid^="workspace-file-entry-"] > span.flex-1', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-pane", selector: '[data-testid="workspace-file-pane"]' }, { name: "files-file-title", selector: ".workspace-files__file-title > span:first-child" }, { name: "files-dirty", selector: '.workspace-files__file-title > span[title="Unsaved changes"]' }, { name: "files-ask-agent", selector: '[data-testid="workspace-file-ask-agent"]' }, { name: "files-ask-agent-label", selector: '[data-testid="workspace-file-ask-agent"]', textRange: !0 }, { name: "files-save", selector: ".workspace-files__save" }, { name: "files-markdown-view", selector: '[aria-label="Markdown view"]' }, { name: "files-markdown-preview-button", selector: '[aria-label="Markdown view"] > button:last-child' }, { name: "files-markdown-preview", selector: '[data-testid="workspace-markdown-preview"]' }, { name: "files-conflict", selector: '[data-testid="workspace-file-conflict"]' }, { name: "files-conflict-title", selector: '[data-testid="workspace-file-conflict"] > strong' }, { name: "files-conflict-action", selector: '[data-testid="workspace-file-conflict"] button' }, { name: "files-editor", selector: '[data-testid="workspace-file-editor-area"]' }, { name: "editor-text", selector: '[data-testid="workspace-file-editor-area"] .cm-scroller' }, { name: "files-asset", selector: '[data-testid="workspace-file-asset"]' }, { name: "files-asset-header", selector: '[data-testid="workspace-file-asset"] > header' }, { name: "files-asset-title", selector: '[data-testid="workspace-file-asset"] > header > strong' }, { name: "files-image-viewer", selector: '[data-testid="workspace-image-viewer"]' }, { name: "files-image-toolbar", selector: '[data-testid="workspace-image-viewer"] > [role="toolbar"]' }, { name: "files-image-status", selector: '[data-testid="workspace-image-info"]' }], review: [{ name: "review-root", selector: '[data-testid="workspace-git-review"]' }, { name: "git-refresh", selector: '[data-testid="git-refresh"]' }, { name: "git-header", selector: '[data-testid="git-header"]' }, { name: "git-status-pill", selector: '[data-testid="git-status-pill"]' }, { name: "git-open-tab", selector: '[data-testid="git-open-tab"]' }, { name: "git-toolbar", selector: '[data-testid="git-toolbar"]' }, { name: "git-diff-target", selector: '[data-testid="git-diff-target"]' }, { name: "git-turn-session", selector: '[data-testid="git-turn-session"]' }, { name: "git-status", selector: '[data-testid="git-status"]' }, { name: "git-change", selector: '[data-testid^="git-change-"]', key: { self: !0, attr: "data-testid", strip: "git-change-" } }, { name: "git-dir", selector: '[data-testid^="git-dir-"]', key: { self: !0, attr: "data-testid", strip: "git-dir-" } }, { name: "git-rail-toggle", selector: '[data-testid="git-rail-toggle"]' }, { name: "git-changes", selector: '[role="tree"][aria-label="Changed paths"]' }, { name: "git-diff", selector: '[data-testid="git-diff"]' }, { name: "git-diff-empty", selector: '[data-testid="git-diff-empty"]' }, { name: "git-file-header", selector: '[data-testid="git-diff"] article > header' }, { name: "git-hunk-header", selector: '[data-testid="git-diff"] section > div:first-child' }, { name: "git-diff-line", selector: '[data-testid="git-diff-line"]' }, { name: "git-line-comments", selector: '[data-testid="git-line-comments"]' }, { name: "git-comment-composer", selector: '[data-testid="git-comment-composer"]' }], chat: [{ name: "chat-root", selector: '[data-testid="native-cli-chat"]' }, { name: "chat-list", selector: ".chat__list" }, { name: "chat-empty", selector: ".chat__list > div > p" }, { name: "chat-user", selector: ".message--user" }, { name: "chat-assistant", selector: ".message--assistant" }, { name: "chat-markdown", selector: '[data-testid="chat-markdown"]' }, { name: "chat-ui", selector: '[data-testid="native-cli-perch-ui"]' }, { name: "chat-ui-callout", selector: '[data-ui="callout"]' }, { name: "chat-ui-stat", selector: '[data-ui="stats"] > div:not([data-ui-rest])' }, { name: "chat-ui-table", selector: '[data-ui="table"]' }, { name: "chat-ui-cell", selector: '[data-ui="table"] [role="cell"]' }, { name: "chat-ui-step", selector: '[data-ui="steps"] > li[data-state]' }, { name: "chat-ui-bar", selector: '[data-ui="bars"] > div:not([data-ui-rest])' }, { name: "chat-ui-bar-fill", selector: '[data-ui="bars"] > div:not([data-ui-rest]) > span:nth-child(2) > span' }, { name: "chat-run", selector: '[data-testid="native-cli-run"]' }, { name: "chat-run-summary", selector: '[data-testid="native-cli-run"] > summary' }, { name: "chat-run-label", selector: '[data-testid="native-cli-run"] > summary', textRange: !0 }, { name: "chat-run-step", selector: '[data-testid="native-cli-run"] [data-native-step]' }, { name: "chat-diff-card", selector: '[data-testid="native-cli-diff-card"]' }, { name: "chat-diff-toggle", selector: '[data-testid="native-cli-diff-card"] button[aria-expanded]' }, { name: "chat-diff-rows", selector: '[data-testid="native-cli-diff-rows"]' }, { name: "chat-diff-row", selector: '[data-testid="native-cli-diff-rows"] > div' }, { name: "chat-turn-rollup", selector: '[data-testid="native-cli-turn-rollup"]' }, { name: "chat-changed-files", selector: '[data-testid="native-cli-changed-files"]' }, { name: "chat-changed-file", selector: '[data-testid="native-cli-changed-files"] summary' }, { name: "chat-now", selector: '[data-testid="native-cli-now"]' }, { name: "chat-working", selector: '[data-testid="native-cli-working"]' }, { name: "chat-request", selector: '[data-testid="native-cli-request"]' }, { name: "chat-request-detail", selector: '[data-testid="native-cli-request-detail"]' }, { name: "chat-request-option", selector: '[data-testid^="native-cli-request-option-"]', key: { self: !0, attr: "data-testid", strip: "native-cli-request-option-" } }, { name: "chat-outbox", selector: "[data-native-outbox]" }, { name: "chat-sender-card", selector: '[data-testid="native-cli-sender-card"]' }, { name: "chat-sender-title", selector: '[data-testid="native-cli-sender-title"]' }, { name: "chat-sender-preview", selector: '[data-testid="native-cli-sender-preview"]' }, { name: "chat-sender-body", selector: '[data-testid="native-cli-sender-body"]' }, { name: "chat-rail", selector: '[data-testid="native-cli-rail"]' }, { name: "chat-rail-tick", selector: '[data-testid="native-cli-rail"] > button' }, { name: "chat-find", selector: '[data-testid="native-cli-find"]' }, { name: "chat-find-field", selector: '[aria-label="Find in chat"]' }, { name: "chat-find-count", selector: '[data-testid="native-cli-find-count"]' }, { name: "chat-chips", selector: '[data-testid="native-cli-chips"]' }, { name: "chat-tasks", selector: '[data-testid="native-cli-tasks"]' }, { name: "chat-tasks-chip", selector: '[data-testid="native-cli-tasks-chip"]' }, { name: "chat-decisions-chip", selector: '[data-testid="native-cli-decisions-chip"]' }, { name: "chat-control-bar", selector: '[data-testid="native-cli-control-bar"]' }, { name: "chat-composer-box", selector: ".chat__input" }, { name: "chat-composer", selector: '[data-testid="native-cli-composer"]' }, { name: "chat-add", selector: '[data-testid="native-cli-add"]' }, { name: "chat-add-menu", selector: '[role="menu"][aria-label="Add to message"]' }, { name: "chat-add-item", selector: '[role="menu"][aria-label="Add to message"] > button', key: { self: !0, attr: "data-testid", strip: "native-cli-add-" } }, { name: "chat-folder", selector: '[data-testid="native-cli-folder"]' }, { name: "chat-mode", selector: '[data-testid="native-cli-permission-mode"]' }, { name: "chat-model", selector: ".native-cli-chat__model" }, { name: "chat-context", selector: '[data-testid="native-cli-context"]' }, { name: "chat-send", selector: '.chat__input button[type="submit"]' }, { name: "chat-menu", selector: '[data-testid="native-cli-menu"]' }, { name: "chat-menu-option", selector: '[data-testid="native-cli-menu"] > [role="option"]' }] };
export {
  Rk as NAMED_ELEMENTS,
  tv as React,
  Hv as SCHEMA,
  Ak as SCROLL_AREAS,
  jk as STYLE_KEYS,
  Ok as describeToGpui,
  zk as jsxRuntime,
  Tk as mount,
  Ck as reactDom,
  Mk as sdk
};
