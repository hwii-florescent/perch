function Jc(n, a) {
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
const Tb = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active", "disabled", "enabled", "checked"]), Cb = /* @__PURE__ */ new Set(["not", "is", "where", "has", "nth-child"]), Mb = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "root", ...Tb]);
function bc(n) {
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
  return [bc(n.slice(a, r)), r];
}
function jb(n, a) {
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
function $c(n) {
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
function Ab(n, a) {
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
      const m = u[3] ?? u[4] ?? u[5];
      r.attrs.push({ name: bc(u[1]).toLowerCase(), op: u[2] ?? null, value: m === void 0 ? null : bc(m) }), a = c + 1, s = !0;
      continue;
    }
    if (i === ":") {
      if (n[a + 1] === ":") {
        const [m, b] = ar(n, a + 2), v = m.toLowerCase();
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
        if (!Cb.has(u)) throw new ge(`:${u}() is not supported`);
        const m = jb(n, a + 1), b = n.slice(a + 1, m).trim();
        if (a = m + 1, u === "nth-child") {
          if (!/^\d+$/.test(b)) throw new ge(`:nth-child(${b}) is not supported (only a number)`);
          r.pseudos.push({ name: u, n: Number(b) });
        } else {
          const v = $c(b).map(Wc);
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
      const [c, d] = ar(n, a);
      r.tag = c.toLowerCase(), a = d, s = !0;
      continue;
    }
    break;
  }
  if (!s) throw new ge(`empty compound selector at ${a} in ${JSON.stringify(n)}`);
  return [r, a];
}
function Wc(n) {
  const a = [];
  let r = 0, s = null;
  for (n = n.trim(); r < n.length; ) {
    const [i, c] = Ab(n, r);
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
const $f = /* @__PURE__ */ new Map();
function di(n) {
  let a = $f.get(n);
  return a || (a = $c(n).map(Wc), $f.set(n, a)), a;
}
function wp(n) {
  const a = [0, 0, 0], r = (s) => {
    a[0] += s[0], a[1] += s[1], a[2] += s[2];
  };
  for (const { compound: s } of n) {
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
function Ob(n, { name: a, op: r, value: s }) {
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
function _p(n, a) {
  for (const r of n.children) if (a(r) || _p(r, a)) return !0;
  return !1;
}
function kp(n, a, r, s) {
  if ((a.pseudoElement ?? null) !== (s ? r.pseudo ?? null : null) || a.tag && a.tag !== "*" && n.tagName !== a.tag || a.id && n.getAttribute("id") !== a.id) return !1;
  if (a.classes.length) {
    const i = n.classSet ?? new Set(n.classList ?? []);
    for (const c of a.classes) if (!i.has(c)) return !1;
  }
  for (const i of a.attrs) if (!Ob(n, i)) return !1;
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
        if (n.watchesDescendants = !0, !i.list.some(([{ compound: c }]) => _p(n, (d) => kp(d, c, r, !1)))) return !1;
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
    const { compound: m, combinator: b } = a[d];
    if (!kp(c, m, r, u)) return !1;
    if (d === 0) return !0;
    if (b === ">") return !!c.parentElement && i(c.parentElement, d - 1, !1);
    for (let v = c.parentElement; v; v = v.parentElement) if (i(v, d - 1, !1)) return !0;
    return !1;
  };
  return i(n, a.length - 1, s);
}
function Rb(n, a, r = {}) {
  return (typeof a == "string" ? di(a) : a).some((i) => vl(n, i, r));
}
function vc(n, a, r = {}) {
  return vl(n, a, r);
}
function vr(n, a, r = {}) {
  const s = di(a), i = [], c = (d) => {
    for (const u of d.children)
      s.some((m) => vl(u, m, r)) && i.push(u), c(u);
  };
  return c(n), i;
}
function Sp(n, a, r = {}) {
  const s = di(a);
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
let Db = 1;
class yc {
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
class Fc {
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
const Ys = () => ++Bb;
class fi {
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
class Pt extends Fc {
  constructor(a, r = {}, s = null) {
    super(), this.nodeType = 1, this.id = `n${Db++}`, this.tagName = a.toLowerCase(), this.props = r, this.childNodes = [], this.parentNode = null, this.ownerDocument = s, this.hidden = !1, this.state = { hover: !1, focus: !1, active: !1 }, this.bounds = null, this.version = 0, this.attrStamp = 0, this.stamp = 0;
  }
  /** Its props, attributes or state changed. */
  touch() {
    this.version++, this.attrStamp = Ys(), this.mark();
  }
  /** Its interaction `states` changed (`focus`, `hover`, ...): it is styled again, and what lies below it only when a
   * rule may read those states on it (`readsStateAbove`, given by the renderer). A focus moving into a long list
   * then restyles the few elements on its way, not every row that reads an ancestor's class. */
  touchState(a) {
    this.version++, (!wc || wc(this, a)) && (this.attrStamp = Ys()), this.mark();
  }
  /** Its subtree changed: it and its ancestors are described again (their styles are kept unless they changed). */
  mark() {
    this.ownerDocument && (this.ownerDocument.dirty = !0);
    const a = Ys();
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
    return vr(this, a);
  }
  querySelector(a) {
    return vr(this, a)[0] ?? null;
  }
  /** Where the engine last laid this element out (`HostDocument.measure`); else, before its first layout, a box the
   * engine reported another way (the direct children of a scroll area, a pressed element); else a zero box. */
  getBoundingClientRect() {
    const a = this.ownerDocument?.measure?.(this) ?? this.ownerDocument?.itemBounds?.(this.id) ?? this.bounds;
    return a ? new yc(a.x, a.y, a.width, a.height) : new yc();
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
let Ks = !1;
function zp(n) {
  return () => {
    let a, r = !1;
    const s = (i) => {
      const c = Ks;
      Ks = i < Np;
      try {
        a = n();
      } catch (d) {
        const u = d?.[Ep];
        if (!u) throw d;
        u.retries.push(() => {
          r || s(i + 1);
        });
      } finally {
        Ks = c;
      }
    };
    return s(0), () => {
      r = !0, typeof a == "function" && a();
    };
  };
}
const xc = "perch-dom:", Hb = /* @__PURE__ */ new Set(["children", "key", "ref", "dangerouslySetInnerHTML"]), Ub = { class: "className", for: "htmlFor", tabindex: "tabIndex" };
function Wf(n, a = []) {
  const r = new Set(a.map((i) => Ub[i] ?? i)), s = (i) => {
    if (!(i instanceof Pt)) return { x: i.data, ...i.hidden ? { h: 1 } : {} };
    const c = {};
    for (const [d, u] of Object.entries(i.props))
      Hb.has(d) || r.has(d) || u == null || typeof u == "function" || typeof u == "symbol" || (c[d] = u);
    return { t: i.tagName, p: c, c: i.childNodes.map(s), ...i.hidden ? { h: 1 } : {} };
  };
  return xc + JSON.stringify(s(n));
}
function qb(n, a) {
  if (typeof n != "string" || !n.startsWith(xc)) return null;
  let r;
  try {
    r = JSON.parse(n.slice(xc.length));
  } catch {
    return null;
  }
  const s = (c) => !!c && typeof c == "object" && !Array.isArray(c), i = (c) => {
    if (!s(c)) throw new Error("not a node");
    let d;
    if (typeof c.x == "string") d = new fi(c.x);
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
let wc = null;
function Yb(n) {
  wc = n;
}
function Io(n) {
  n.touchState(["focus", "focus-visible", "focus-within"]);
  for (let a = n.parentElement; a; a = a.parentElement) a.touchState(["focus-within"]);
}
class Kb extends Fc {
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
    if (Ks && (!s || this.stale?.())) throw { [Ep]: this };
    return s ?? null;
  }
  /** An element's `style` was written: the tree is described again once the writing script is done. */
  restyled() {
    this.dirty = !0, !this.restyling && (this.restyling = !0, queueMicrotask(() => {
      this.restyling = !1, this.dirty && this.afterCommit?.();
    }));
  }
  focus(a) {
    this.activeElement !== a || !a.state.focus ? (this.activeElement && this.activeElement !== a && this.blur(this.activeElement), this.activeElement = a, a.state.focus = !0, a.state.pointerFocus = this.lastInput === "pointer" && !Fs(a), Io(a), this.restyled()) : a.state.pointerFocus && this.lastInput === "key" && (a.state.pointerFocus = !1, Io(a), this.restyled()), this.perch?.focused?.(a);
  }
  blur(a) {
    a.state.focus = !1, Io(a), this.restyled(), this.activeElement === a && (this.activeElement = this.body);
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
class Vb extends Fc {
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
function Tp(n) {
  return {
    setTimeout: (a, r = 0, ...s) => n.setTimeout(() => a(...s), Math.max(0, Number(r) || 0)),
    clearTimeout: (a) => {
      a != null && n.clearTimeout(a);
    }
  };
}
let Qb = class {
  constructor(a) {
    this.type = String(a);
  }
};
const Ff = Symbol.for("perch.react.globals");
function Ie(n, a, r) {
  Object.defineProperty(n, a, { value: r, configurable: !0, writable: !0, enumerable: !1 });
}
function Xb(n, a = globalThis) {
  const r = new Kb(n), s = new Vb(n, r);
  r.defaultView = s;
  const i = n.storage ?? new Gb();
  if (typeof a.setTimeout != "function") {
    if (typeof n.setTimeout != "function") throw new Error("the engine has no setTimeout and the perch host gives none (perch.setTimeout)");
    const u = Tp(n);
    Ie(a, "setTimeout", u.setTimeout), Ie(a, "clearTimeout", u.clearTimeout);
  }
  typeof a.queueMicrotask != "function" && Ie(a, "queueMicrotask", (u) => {
    Promise.resolve().then(u);
  }), Ie(a, "requestAnimationFrame", (u) => a.setTimeout(() => u(Date.now()), 0)), Ie(a, "cancelAnimationFrame", (u) => a.clearTimeout(u));
  const c = { document: r, window: s, localStorage: i, HTMLElement: Pt, Element: Pt };
  for (const u of Object.keys(c))
    Object.defineProperty(a, u, { get: () => a[Ff]?.[u], configurable: !0, enumerable: !1 });
  a[Ff] = c, Ie(a, "DOMRect", yc), Ie(a, "getComputedStyle", Jb), typeof a.CSS?.escape != "function" && Ie(a, "CSS", { escape: Zb }), typeof a.Event != "function" && Ie(a, "Event", Qb), typeof a.ResizeObserver != "function" && Ie(a, "ResizeObserver", Lb);
  const d = a.navigator && typeof a.navigator == "object" ? a.navigator : {};
  if (!d.clipboard && n.clipboard)
    try {
      Ie(d, "clipboard", n.clipboard);
    } catch {
    }
  return a.navigator || Ie(a, "navigator", d), { document: r, window: s, globals: c };
}
function Zb(n) {
  const a = String(n);
  let r = "";
  for (let s = 0; s < a.length; s++) {
    const i = a.charCodeAt(s);
    i === 0 ? r += "�" : i >= 1 && i <= 31 || i === 127 || i >= 48 && i <= 57 && (s === 0 || s === 1 && a[0] === "-") ? r += `\\${i.toString(16)} ` : s === 0 && a === "-" ? r += "\\-" : i >= 128 || i === 45 || i === 95 || i >= 48 && i <= 57 || i >= 65 && i <= 90 || i >= 97 && i <= 122 ? r += a[s] : r += `\\${a[s]}`;
  }
  return r;
}
function Jb(n) {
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
function _c(n, a = !1) {
  if (!(a ? n?.tagName === "input" && Fs(n) : n?.tagName === "button" && !/^(button|reset)$/.test(String(n.props.type ?? "submit")) && !n.props.disabled)) return null;
  for (let s = n.parentElement; s; s = s.parentElement) if (s.tagName === "form") return s;
  return null;
}
const Fs = (n) => n?.tagName === "textarea" || n?.tagName === "input" && /^(text|search|url|email|tel|password|number|)$/.test(String(n.props.type ?? "")), kc = (n) => {
  for (let a = n.parentElement; a; a = a.parentElement) if (a.tagName === "form") return a.id;
  return null;
}, Cp = (n) => !n.props.disabled && (/^(button|input|select|textarea|summary)$/.test(n.tagName) || n.tagName === "a" && n.props.href != null || n.props.tabIndex != null);
function Cs(n, a) {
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
    const T = Number(y.props.tabIndex ?? 0), C = r.get(y.id), G = y.tagName !== "summary" || y.parentElement?.tagName === "details" && y.parentElement.children.find((K) => K.tagName === "summary") === y;
    if (!k && G && Cp(y) && !(T < 0) && !(y.tagName === "input" && y.props.type === "hidden") && C && !s.has(y.id) && C.style?.visibility !== "invisible" && (y.props["data-perch-engine"] == null || y.props.tabIndex != null) && d.push({ element: y, index: T || 0 }), y.props["data-perch-engine"] != null) return;
    if (y.tagName === "details" && !y.open) {
      u(y.children.find((K) => K.tagName === "summary"), k);
      return;
    }
    const S = y.tagName === "fieldset" && !!y.props.disabled, Z = S ? y.children.find((K) => K.tagName === "legend") : null;
    for (const K of y.children) u(K, k || S && K !== Z);
  };
  u(n.documentElement);
  const m = (y) => y.tagName !== "input" || y.props.type !== "radio" || !y.props.name ? null : `${kc(y) ?? ""}|${y.props.name}`, b = /* @__PURE__ */ new Map();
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
const If = globalThis.perch;
if (typeof globalThis.setTimeout != "function" && typeof If?.setTimeout == "function") {
  const n = Tp(If);
  globalThis.setTimeout = n.setTimeout, globalThis.clearTimeout = n.clearTimeout;
}
typeof globalThis.queueMicrotask != "function" && (globalThis.queueMicrotask = (n) => {
  Promise.resolve().then(n);
});
function Ic(n) {
  return n && n.__esModule && Object.prototype.hasOwnProperty.call(n, "default") ? n.default : n;
}
function $b(n) {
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
var Po = { exports: {} }, yt = {};
/**
 * @license React
 * react.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Pf;
function Wb() {
  if (Pf) return yt;
  Pf = 1;
  var n = Symbol.for("react.transitional.element"), a = Symbol.for("react.portal"), r = Symbol.for("react.fragment"), s = Symbol.for("react.strict_mode"), i = Symbol.for("react.profiler"), c = Symbol.for("react.consumer"), d = Symbol.for("react.context"), u = Symbol.for("react.forward_ref"), m = Symbol.for("react.suspense"), b = Symbol.for("react.memo"), v = Symbol.for("react.lazy"), h = Symbol.for("react.activity"), g = Symbol.iterator;
  function y(E) {
    return E === null || typeof E != "object" ? null : (E = g && E[g] || E["@@iterator"], typeof E == "function" ? E : null);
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
  function G(E, Y, P) {
    this.props = E, this.context = Y, this.refs = C, this.updater = P || k;
  }
  G.prototype.isReactComponent = {}, G.prototype.setState = function(E, Y) {
    if (typeof E != "object" && typeof E != "function" && E != null)
      throw Error(
        "takes an object of state variables to update or a function which returns an object of state variables."
      );
    this.updater.enqueueSetState(this, E, Y, "setState");
  }, G.prototype.forceUpdate = function(E) {
    this.updater.enqueueForceUpdate(this, E, "forceUpdate");
  };
  function S() {
  }
  S.prototype = G.prototype;
  function Z(E, Y, P) {
    this.props = E, this.context = Y, this.refs = C, this.updater = P || k;
  }
  var K = Z.prototype = new S();
  K.constructor = Z, T(K, G.prototype), K.isPureReactComponent = !0;
  var V = Array.isArray;
  function $() {
  }
  var _ = { H: null, A: null, T: null, S: null }, x = Object.prototype.hasOwnProperty;
  function N(E, Y, P) {
    var et = P.ref;
    return {
      $$typeof: n,
      type: E,
      key: Y,
      ref: et !== void 0 ? et : null,
      props: P
    };
  }
  function R(E, Y) {
    return N(E.type, Y, E.props);
  }
  function z(E) {
    return typeof E == "object" && E !== null && E.$$typeof === n;
  }
  function O(E) {
    var Y = { "=": "=0", ":": "=2" };
    return "$" + E.replace(/[=:]/g, function(P) {
      return Y[P];
    });
  }
  var H = /\/+/g;
  function j(E, Y) {
    return typeof E == "object" && E !== null && E.key != null ? O("" + E.key) : Y.toString(36);
  }
  function L(E) {
    switch (E.status) {
      case "fulfilled":
        return E.value;
      case "rejected":
        throw E.reason;
      default:
        switch (typeof E.status == "string" ? E.then($, $) : (E.status = "pending", E.then(
          function(Y) {
            E.status === "pending" && (E.status = "fulfilled", E.value = Y);
          },
          function(Y) {
            E.status === "pending" && (E.status = "rejected", E.reason = Y);
          }
        )), E.status) {
          case "fulfilled":
            return E.value;
          case "rejected":
            throw E.reason;
        }
    }
    throw E;
  }
  function A(E, Y, P, et, rt) {
    var ft = typeof E;
    (ft === "undefined" || ft === "boolean") && (E = null);
    var kt = !1;
    if (E === null) kt = !0;
    else
      switch (ft) {
        case "bigint":
        case "string":
        case "number":
          kt = !0;
          break;
        case "object":
          switch (E.$$typeof) {
            case n:
            case a:
              kt = !0;
              break;
            case v:
              return kt = E._init, A(
                kt(E._payload),
                Y,
                P,
                et,
                rt
              );
          }
      }
    if (kt)
      return rt = rt(E), kt = et === "" ? "." + j(E, 0) : et, V(rt) ? (P = "", kt != null && (P = kt.replace(H, "$&/") + "/"), A(rt, Y, P, "", function(cn) {
        return cn;
      })) : rt != null && (z(rt) && (rt = R(
        rt,
        P + (rt.key == null || E && E.key === rt.key ? "" : ("" + rt.key).replace(
          H,
          "$&/"
        ) + "/") + kt
      )), Y.push(rt)), 1;
    kt = 0;
    var Wt = et === "" ? "." : et + ":";
    if (V(E))
      for (var bt = 0; bt < E.length; bt++)
        et = E[bt], ft = Wt + j(et, bt), kt += A(
          et,
          Y,
          P,
          ft,
          rt
        );
    else if (bt = y(E), typeof bt == "function")
      for (E = bt.call(E), bt = 0; !(et = E.next()).done; )
        et = et.value, ft = Wt + j(et, bt++), kt += A(
          et,
          Y,
          P,
          ft,
          rt
        );
    else if (ft === "object") {
      if (typeof E.then == "function")
        return A(
          L(E),
          Y,
          P,
          et,
          rt
        );
      throw Y = String(E), Error(
        "Objects are not valid as a React child (found: " + (Y === "[object Object]" ? "object with keys {" + Object.keys(E).join(", ") + "}" : Y) + "). If you meant to render a collection of children, use an array instead."
      );
    }
    return kt;
  }
  function M(E, Y, P) {
    if (E == null) return E;
    var et = [], rt = 0;
    return A(E, et, "", "", function(ft) {
      return Y.call(P, ft, rt++);
    }), et;
  }
  function q(E) {
    if (E._status === -1) {
      var Y = E._result;
      Y = Y(), Y.then(
        function(P) {
          (E._status === 0 || E._status === -1) && (E._status = 1, E._result = P);
        },
        function(P) {
          (E._status === 0 || E._status === -1) && (E._status = 2, E._result = P);
        }
      ), E._status === -1 && (E._status = 0, E._result = Y);
    }
    if (E._status === 1) return E._result.default;
    throw E._result;
  }
  var W = typeof reportError == "function" ? reportError : function(E) {
    if (typeof window == "object" && typeof window.ErrorEvent == "function") {
      var Y = new window.ErrorEvent("error", {
        bubbles: !0,
        cancelable: !0,
        message: typeof E == "object" && E !== null && typeof E.message == "string" ? String(E.message) : String(E),
        error: E
      });
      if (!window.dispatchEvent(Y)) return;
    } else if (typeof process == "object" && typeof process.emit == "function") {
      process.emit("uncaughtException", E);
      return;
    }
    console.error(E);
  }, X = {
    map: M,
    forEach: function(E, Y, P) {
      M(
        E,
        function() {
          Y.apply(this, arguments);
        },
        P
      );
    },
    count: function(E) {
      var Y = 0;
      return M(E, function() {
        Y++;
      }), Y;
    },
    toArray: function(E) {
      return M(E, function(Y) {
        return Y;
      }) || [];
    },
    only: function(E) {
      if (!z(E))
        throw Error(
          "React.Children.only expected to receive a single React element child."
        );
      return E;
    }
  };
  return yt.Activity = h, yt.Children = X, yt.Component = G, yt.Fragment = r, yt.Profiler = i, yt.PureComponent = Z, yt.StrictMode = s, yt.Suspense = m, yt.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = _, yt.__COMPILER_RUNTIME = {
    __proto__: null,
    c: function(E) {
      return _.H.useMemoCache(E);
    }
  }, yt.cache = function(E) {
    return function() {
      return E.apply(null, arguments);
    };
  }, yt.cacheSignal = function() {
    return null;
  }, yt.cloneElement = function(E, Y, P) {
    if (E == null)
      throw Error(
        "The argument must be a React element, but you passed " + E + "."
      );
    var et = T({}, E.props), rt = E.key;
    if (Y != null)
      for (ft in Y.key !== void 0 && (rt = "" + Y.key), Y)
        !x.call(Y, ft) || ft === "key" || ft === "__self" || ft === "__source" || ft === "ref" && Y.ref === void 0 || (et[ft] = Y[ft]);
    var ft = arguments.length - 2;
    if (ft === 1) et.children = P;
    else if (1 < ft) {
      for (var kt = Array(ft), Wt = 0; Wt < ft; Wt++)
        kt[Wt] = arguments[Wt + 2];
      et.children = kt;
    }
    return N(E.type, rt, et);
  }, yt.createContext = function(E) {
    return E = {
      $$typeof: d,
      _currentValue: E,
      _currentValue2: E,
      _threadCount: 0,
      Provider: null,
      Consumer: null
    }, E.Provider = E, E.Consumer = {
      $$typeof: c,
      _context: E
    }, E;
  }, yt.createElement = function(E, Y, P) {
    var et, rt = {}, ft = null;
    if (Y != null)
      for (et in Y.key !== void 0 && (ft = "" + Y.key), Y)
        x.call(Y, et) && et !== "key" && et !== "__self" && et !== "__source" && (rt[et] = Y[et]);
    var kt = arguments.length - 2;
    if (kt === 1) rt.children = P;
    else if (1 < kt) {
      for (var Wt = Array(kt), bt = 0; bt < kt; bt++)
        Wt[bt] = arguments[bt + 2];
      rt.children = Wt;
    }
    if (E && E.defaultProps)
      for (et in kt = E.defaultProps, kt)
        rt[et] === void 0 && (rt[et] = kt[et]);
    return N(E, ft, rt);
  }, yt.createRef = function() {
    return { current: null };
  }, yt.forwardRef = function(E) {
    return { $$typeof: u, render: E };
  }, yt.isValidElement = z, yt.lazy = function(E) {
    return {
      $$typeof: v,
      _payload: { _status: -1, _result: E },
      _init: q
    };
  }, yt.memo = function(E, Y) {
    return {
      $$typeof: b,
      type: E,
      compare: Y === void 0 ? null : Y
    };
  }, yt.startTransition = function(E) {
    var Y = _.T, P = {};
    _.T = P;
    try {
      var et = E(), rt = _.S;
      rt !== null && rt(P, et), typeof et == "object" && et !== null && typeof et.then == "function" && et.then($, W);
    } catch (ft) {
      W(ft);
    } finally {
      Y !== null && P.types !== null && (Y.types = P.types), _.T = Y;
    }
  }, yt.unstable_useCacheRefresh = function() {
    return _.H.useCacheRefresh();
  }, yt.use = function(E) {
    return _.H.use(E);
  }, yt.useActionState = function(E, Y, P) {
    return _.H.useActionState(E, Y, P);
  }, yt.useCallback = function(E, Y) {
    return _.H.useCallback(E, Y);
  }, yt.useContext = function(E) {
    return _.H.useContext(E);
  }, yt.useDebugValue = function() {
  }, yt.useDeferredValue = function(E, Y) {
    return _.H.useDeferredValue(E, Y);
  }, yt.useEffect = function(E, Y) {
    return _.H.useEffect(E, Y);
  }, yt.useEffectEvent = function(E) {
    return _.H.useEffectEvent(E);
  }, yt.useId = function() {
    return _.H.useId();
  }, yt.useImperativeHandle = function(E, Y, P) {
    return _.H.useImperativeHandle(E, Y, P);
  }, yt.useInsertionEffect = function(E, Y) {
    return _.H.useInsertionEffect(E, Y);
  }, yt.useLayoutEffect = function(E, Y) {
    return _.H.useLayoutEffect(E, Y);
  }, yt.useMemo = function(E, Y) {
    return _.H.useMemo(E, Y);
  }, yt.useOptimistic = function(E, Y) {
    return _.H.useOptimistic(E, Y);
  }, yt.useReducer = function(E, Y, P) {
    return _.H.useReducer(E, Y, P);
  }, yt.useRef = function(E) {
    return _.H.useRef(E);
  }, yt.useState = function(E) {
    return _.H.useState(E);
  }, yt.useSyncExternalStore = function(E, Y, P) {
    return _.H.useSyncExternalStore(
      E,
      Y,
      P
    );
  }, yt.useTransition = function() {
    return _.H.useTransition();
  }, yt.version = "19.2.8", yt;
}
var tm;
function Fb() {
  return tm || (tm = 1, Po.exports = Wb()), Po.exports;
}
var U = Fb();
const Mp = /* @__PURE__ */ Ic(U), Ib = /* @__PURE__ */ Jc({
  __proto__: null,
  default: Mp
}, [U]);
//! "react" as the runtime bundles it, for its own code, the stock screens and every screen's `react` import: React
//! itself, with `useEffect` and `useLayoutEffect` run through `measured` (`dom.mjs`), so an effect that measures a
//! box the engine has not laid out yet runs again once it has (layout readback).
const Pb = Mp ?? Ib;
function ht(n, a) {
  return U.useEffect(zp(n), a);
}
function fa(n, a) {
  return U.useLayoutEffect(zp(n), a);
}
const tv = /* @__PURE__ */ Jc({
  __proto__: null,
  default: Pb,
  useEffect: ht,
  useLayoutEffect: fa
}, [U]);
var tc = { exports: {} }, lr = {};
/**
 * @license React
 * react-jsx-runtime.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var em;
function ev() {
  if (em) return lr;
  em = 1;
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
var nm;
function nv() {
  return nm || (nm = 1, tc.exports = ev()), tc.exports;
}
var B = nv();
const av = /* @__PURE__ */ Ic(B), Ek = /* @__PURE__ */ Jc({
  __proto__: null,
  default: av
}, [B]);
var ec = { exports: {} }, nc = { exports: {} };
const lv = /* @__PURE__ */ $b(tv);
var ac = { exports: {} }, lc = {};
/**
 * @license React
 * scheduler.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var am;
function rv() {
  return am || (am = 1, (function(n) {
    function a(A, M) {
      var q = A.length;
      A.push(M);
      t: for (; 0 < q; ) {
        var W = q - 1 >>> 1, X = A[W];
        if (0 < i(X, M))
          A[W] = M, A[q] = X, q = W;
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
        t: for (var W = 0, X = A.length, E = X >>> 1; W < E; ) {
          var Y = 2 * (W + 1) - 1, P = A[Y], et = Y + 1, rt = A[et];
          if (0 > i(P, q))
            et < X && 0 > i(rt, P) ? (A[W] = rt, A[et] = q, W = et) : (A[W] = P, A[Y] = q, W = Y);
          else if (et < X && 0 > i(rt, q))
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
    var m = [], b = [], v = 1, h = null, g = 3, y = !1, k = !1, T = !1, C = !1, G = typeof setTimeout == "function" ? setTimeout : null, S = typeof clearTimeout == "function" ? clearTimeout : null, Z = typeof setImmediate < "u" ? setImmediate : null;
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
          k = !0, $ || ($ = !0, O());
        else {
          var M = r(b);
          M !== null && L(V, M.startTime - A);
        }
    }
    var $ = !1, _ = -1, x = 5, N = -1;
    function R() {
      return C ? !0 : !(n.unstable_now() - N < x);
    }
    function z() {
      if (C = !1, $) {
        var A = n.unstable_now();
        N = A;
        var M = !0;
        try {
          t: {
            k = !1, T && (T = !1, S(_), _ = -1), y = !0;
            var q = g;
            try {
              e: {
                for (K(A), h = r(m); h !== null && !(h.expirationTime > A && R()); ) {
                  var W = h.callback;
                  if (typeof W == "function") {
                    h.callback = null, g = h.priorityLevel;
                    var X = W(
                      h.expirationTime <= A
                    );
                    if (A = n.unstable_now(), typeof X == "function") {
                      h.callback = X, K(A), M = !0;
                      break e;
                    }
                    h === r(m) && s(m), K(A);
                  } else s(m);
                  h = r(m);
                }
                if (h !== null) M = !0;
                else {
                  var E = r(b);
                  E !== null && L(
                    V,
                    E.startTime - A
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
          M ? O() : $ = !1;
        }
      }
    }
    var O;
    if (typeof Z == "function")
      O = function() {
        Z(z);
      };
    else if (typeof MessageChannel < "u") {
      var H = new MessageChannel(), j = H.port2;
      H.port1.onmessage = z, O = function() {
        j.postMessage(null);
      };
    } else
      O = function() {
        G(z, 0);
      };
    function L(A, M) {
      _ = G(function() {
        A(n.unstable_now());
      }, M);
    }
    n.unstable_IdlePriority = 5, n.unstable_ImmediatePriority = 1, n.unstable_LowPriority = 4, n.unstable_NormalPriority = 3, n.unstable_Profiling = null, n.unstable_UserBlockingPriority = 2, n.unstable_cancelCallback = function(A) {
      A.callback = null;
    }, n.unstable_forceFrameRate = function(A) {
      0 > A || 125 < A ? console.error(
        "forceFrameRate takes a positive int between 0 and 125, forcing frame rates higher than 125 fps is not supported"
      ) : x = 0 < A ? Math.floor(1e3 / A) : 5;
    }, n.unstable_getCurrentPriorityLevel = function() {
      return g;
    }, n.unstable_next = function(A) {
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
    }, n.unstable_requestPaint = function() {
      C = !0;
    }, n.unstable_runWithPriority = function(A, M) {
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
    }, n.unstable_scheduleCallback = function(A, M, q) {
      var W = n.unstable_now();
      switch (typeof q == "object" && q !== null ? (q = q.delay, q = typeof q == "number" && 0 < q ? W + q : W) : q = W, A) {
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
      return X = q + X, A = {
        id: v++,
        callback: M,
        priorityLevel: A,
        startTime: q,
        expirationTime: X,
        sortIndex: -1
      }, q > W ? (A.sortIndex = q, a(b, A), r(m) === null && A === r(b) && (T ? (S(_), _ = -1) : T = !0, L(V, q - W))) : (A.sortIndex = X, a(m, A), k || y || (k = !0, $ || ($ = !0, O()))), A;
    }, n.unstable_shouldYield = R, n.unstable_wrapCallback = function(A) {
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
    }, n.unstable_recoverFromCut = function() {
      !y && !$ || (y = !1, h = null, k = !1, $ = !1, r(m) !== null && (k = !0, $ = !0, O()));
    };
  })(lc)), lc;
}
var lm;
function jp() {
  return lm || (lm = 1, ac.exports = rv()), ac.exports;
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
var rm;
function sv() {
  return rm || (rm = 1, (function(n) {
    n.exports = function(a) {
      function r(t, e, l, o) {
        return new Og(t, e, l, o);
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
              if (p === o) return d(f), e;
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
        return l.stateNode.current === l ? t : e;
      }
      function m(t) {
        var e = t.tag;
        if (e === 5 || e === 26 || e === 27 || e === 6) return t;
        for (t = t.child; t !== null; ) {
          if (e = m(t), e !== null) return e;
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
        return t === null || typeof t != "object" ? null : (t = pf && t[pf] || t["@@iterator"], typeof t == "function" ? t : null);
      }
      function h(t) {
        if (t == null) return null;
        if (typeof t == "function")
          return t.$$typeof === Ug ? null : t.displayName || t.name || null;
        if (typeof t == "string") return t;
        switch (t) {
          case Xa:
            return "Fragment";
          case vo:
            return "Profiler";
          case ff:
            return "StrictMode";
          case xo:
            return "Suspense";
          case wo:
            return "SuspenseList";
          case ko:
            return "Activity";
        }
        if (typeof t == "object")
          switch (t.$$typeof) {
            case Qa:
              return "Portal";
            case $n:
              return t.displayName || "Context";
            case mf:
              return (t._context.displayName || "Context") + ".Consumer";
            case yo:
              var e = t.render;
              return t = t.displayName, t || (t = e.displayName || e.name || "", t = t !== "" ? "ForwardRef(" + t + ")" : "ForwardRef"), t;
            case _o:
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
      function y(t) {
        0 > $a || (t.current = Co[$a], Co[$a] = null, $a--);
      }
      function k(t, e) {
        $a++, Co[$a] = t.current, t.current = e;
      }
      function T(t) {
        return t >>>= 0, t === 0 ? 32 : 31 - (fb(t) / mb | 0) | 0;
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
        var f = 0, p = t.suspendedLanes, w = t.pingedLanes;
        t = t.warmLanes;
        var D = o & 134217727;
        return D !== 0 ? (o = D & ~p, o !== 0 ? f = C(o) : (w &= D, w !== 0 ? f = C(w) : l || (l = D & ~t, l !== 0 && (f = C(l))))) : (D = o & ~p, D !== 0 ? f = C(D) : w !== 0 ? f = C(w) : l || (l = o & ~t, l !== 0 && (f = C(l)))), f === 0 ? 0 : e !== 0 && e !== f && (e & p) === 0 && (p = f & -f, l = e & -e, p >= l || p === 32 && (l & 4194048) !== 0) ? e : f;
      }
      function S(t, e) {
        return (t.pendingLanes & ~(t.suspendedLanes & ~t.pingedLanes) & e) === 0;
      }
      function Z(t, e) {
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
        var t = cs;
        return cs <<= 1, (cs & 62914560) === 0 && (cs = 4194304), t;
      }
      function V(t) {
        for (var e = [], l = 0; 31 > l; l++) e.push(t);
        return e;
      }
      function $(t, e) {
        t.pendingLanes |= e, e !== 268435456 && (t.suspendedLanes = 0, t.pingedLanes = 0, t.warmLanes = 0);
      }
      function _(t, e, l, o, f, p) {
        var w = t.pendingLanes;
        t.pendingLanes = l, t.suspendedLanes = 0, t.pingedLanes = 0, t.warmLanes = 0, t.expiredLanes &= l, t.entangledLanes &= l, t.errorRecoveryDisabledLanes &= l, t.shellSuspendCounter = 0;
        var D = t.entanglements, I = t.expirationTimes, tt = t.hiddenUpdates;
        for (l = w & ~l; 0 < l; ) {
          var lt = 31 - Ue(l), nt = 1 << lt;
          D[lt] = 0, I[lt] = -1;
          var it = tt[lt];
          if (it !== null)
            for (tt[lt] = null, lt = 0; lt < it.length; lt++) {
              var xt = it[lt];
              xt !== null && (xt.lane &= -536870913);
            }
          l &= ~nt;
        }
        o !== 0 && x(t, o, 0), p !== 0 && f === 0 && t.tag !== 0 && (t.suspendedLanes |= p & ~(w & ~e));
      }
      function x(t, e, l) {
        t.pendingLanes |= e, t.suspendedLanes &= ~e;
        var o = 31 - Ue(e);
        t.entangledLanes |= e, t.entanglements[o] = t.entanglements[o] | 1073741824 | l & 261930;
      }
      function N(t, e) {
        var l = t.entangledLanes |= e;
        for (t = t.entanglements; l; ) {
          var o = 31 - Ue(l), f = 1 << o;
          f & e | t[o] & e && (t[o] |= e), l &= ~f;
        }
      }
      function R(t, e) {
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
      function H(t) {
        if (typeof vb == "function" && yb(t), qe && typeof qe.setStrictMode == "function")
          try {
            qe.setStrictMode(Ql, t);
          } catch {
          }
      }
      function j(t, e) {
        return t === e && (t !== 0 || 1 / t === 1 / e) || t !== t && e !== e;
      }
      function L(t) {
        if (Ao === void 0)
          try {
            throw Error();
          } catch (l) {
            var e = l.stack.trim().match(/\n( *(at )?)/);
            Ao = e && e[1] || "", Lf = -1 < l.stack.indexOf(`
    at`) ? " (<anonymous>)" : -1 < l.stack.indexOf("@") ? "@unknown:0:0" : "";
          }
        return `
` + Ao + t + Lf;
      }
      function A(t, e) {
        if (!t || Oo) return "";
        Oo = !0;
        var l = Error.prepareStackTrace;
        Error.prepareStackTrace = void 0;
        try {
          var o = {
            DetermineComponentFrameRoot: function() {
              try {
                if (e) {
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
                    } catch (xt) {
                      var it = xt;
                    }
                    Reflect.construct(t, [], nt);
                  } else {
                    try {
                      nt.call();
                    } catch (xt) {
                      it = xt;
                    }
                    t.call(nt.prototype);
                  }
                } else {
                  try {
                    throw Error();
                  } catch (xt) {
                    it = xt;
                  }
                  (nt = t()) && typeof nt.catch == "function" && nt.catch(function() {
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
          Oo = !1, Error.prepareStackTrace = l;
        }
        return (l = t ? t.displayName || t.name : "") ? L(l) : "";
      }
      function M(t, e) {
        switch (t.tag) {
          case 26:
          case 27:
          case 5:
            return L(t.type);
          case 16:
            return L("Lazy");
          case 13:
            return t.child !== e && e !== null ? L("Suspense Fallback") : L("Suspense");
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
          var e = "", l = null;
          do
            e += M(t, l), l = t, t = t.return;
          while (t);
          return e;
        } catch (o) {
          return `
Error generating stack: ` + o.message + `
` + o.stack;
        }
      }
      function W(t, e) {
        if (typeof t == "object" && t !== null) {
          var l = Gf.get(t);
          return l !== void 0 ? l : (e = {
            value: t,
            source: e,
            stack: q(e)
          }, Gf.set(t, e), e);
        }
        return {
          value: t,
          source: e,
          stack: q(e)
        };
      }
      function X(t, e) {
        Fa[Ia++] = Xl, Fa[Ia++] = ds, ds = t, Xl = e;
      }
      function E(t, e, l) {
        Ze[Je++] = hn, Ze[Je++] = gn, Ze[Je++] = Fn, Fn = t;
        var o = hn;
        t = gn;
        var f = 32 - Ue(o) - 1;
        o &= ~(1 << f), l += 1;
        var p = 32 - Ue(e) + f;
        if (30 < p) {
          var w = f - f % 5;
          p = (o & (1 << w) - 1).toString(32), o >>= w, f -= w, hn = 1 << 32 - Ue(e) + f | l << f | o, gn = p + t;
        } else
          hn = 1 << p | l << f | o, gn = t;
      }
      function Y(t) {
        t.return !== null && (X(t, 1), E(t, 1, 0));
      }
      function P(t) {
        for (; t === ds; )
          ds = Fa[--Ia], Fa[Ia] = null, Xl = Fa[--Ia], Fa[Ia] = null;
        for (; t === Fn; )
          Fn = Ze[--Je], Ze[Je] = null, gn = Ze[--Je], Ze[Je] = null, hn = Ze[--Je], Ze[Je] = null;
      }
      function et(t, e) {
        Ze[Je++] = hn, Ze[Je++] = gn, Ze[Je++] = Fn, hn = e.id, gn = e.overflow, Fn = t;
      }
      function rt(t, e) {
        k(In, e), k(Zl, t), k(me, null), t = Gg(e), y(me), k(me, t);
      }
      function ft() {
        y(me), y(Zl), y(In);
      }
      function kt(t) {
        t.memoizedState !== null && k(fs, t);
        var e = me.current, l = Yg(e, t.type);
        e !== l && (k(Zl, t), k(me, l));
      }
      function Wt(t) {
        Zl.current === t && (y(me), y(Zl)), fs.current === t && (y(fs), jn ? Na._currentValue = Za : Na._currentValue2 = Za);
      }
      function bt(t) {
        var e = Error(
          i(
            418,
            1 < arguments.length && arguments[1] !== void 0 && arguments[1] ? "text" : "HTML",
            ""
          )
        );
        throw ga(W(e, t)), Ro;
      }
      function cn(t, e) {
        if (!xe) throw Error(i(175));
        Y0(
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
        if (re ? e !== 3 && e !== 27 && (e !== 5 || zf(t.type) && !ss(t.type, t.memoizedProps)) && Yt && bt(t) : e !== 3 && (e !== 5 || zf(t.type) && !ss(t.type, t.memoizedProps)) && Yt && bt(t), un(t), e === 13) {
          if (!xe) throw Error(i(316));
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(i(317));
          Yt = Z0(t);
        } else if (e === 31) {
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(i(317));
          Yt = X0(t);
        } else
          Yt = re && e === 27 ? A0(
            t.type,
            Yt
          ) : pe ? Nf(t.stateNode) : null;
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
        jn ? (k(ms, e._currentValue), e._currentValue = l) : (k(ms, e._currentValue2), e._currentValue2 = l);
      }
      function Pe(t) {
        var e = ms.current;
        jn ? t._currentValue = e : t._currentValue2 = e, y(ms);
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
          var p = f.dependencies;
          if (p !== null) {
            var w = f.child;
            p = p.firstContext;
            t: for (; p !== null; ) {
              var D = p;
              p = f;
              for (var I = 0; I < e.length; I++)
                if (D.context === e[I]) {
                  p.lanes |= l, D = p.alternate, D !== null && (D.lanes |= l), qt(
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
            w.lanes |= l, p = w.alternate, p !== null && (p.lanes |= l), qt(w, l, t), w = null;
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
      function fn(t, e, l, o) {
        t = null;
        for (var f = e, p = !1; f !== null; ) {
          if (!p) {
            if ((f.flags & 524288) !== 0) p = !0;
            else if ((f.flags & 262144) !== 0) break;
          }
          if (f.tag === 10) {
            var w = f.alternate;
            if (w === null) throw Error(i(387));
            if (w = w.memoizedProps, w !== null) {
              var D = f.type;
              Le(f.pendingProps.value, w.value) || (t !== null ? t.push(D) : t = [D]);
            }
          } else if (f === fs.current) {
            if (w = f.alternate, w === null) throw Error(i(387));
            w.memoizedState.memoizedState !== f.memoizedState.memoizedState && (t !== null ? t.push(Na) : t = [Na]);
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
      function te(t) {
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
          controller: new wb(),
          data: /* @__PURE__ */ new Map(),
          refCount: 0
        };
      }
      function Te(t) {
        t.refCount--, t.refCount === 0 && _b(kb, function() {
          t.controller.abort();
        });
      }
      function kn() {
      }
      function Re(t) {
        t !== Pa && t.next === null && (Pa === null ? ps = Pa = t : Pa = Pa.next = t), hs = !0, Do || (Do = !0, gi());
      }
      function Yn(t, e) {
        if (!Bo && hs) {
          Bo = !0;
          do
            for (var l = !1, o = ps; o !== null; ) {
              if (t !== 0) {
                var f = o.pendingLanes;
                if (f === 0) var p = 0;
                else {
                  var w = o.suspendedLanes, D = o.pingedLanes;
                  p = (1 << 31 - Ue(42 | t) + 1) - 1, p &= f & ~(w & ~D), p = p & 201326741 ? p & 201326741 | 1 : p ? p | 2 : 0;
                }
                p !== 0 && (l = !0, Ar(o, p));
              } else
                p = Tt, p = G(
                  o,
                  o === Bt ? p : 0,
                  o.cancelPendingCommit !== null || o.timeoutHandle !== Ea
                ), (p & 3) === 0 || S(o, p) || (l = !0, Ar(o, p));
              o = o.next;
            }
          while (l);
          Bo = !1;
        }
      }
      function Cr() {
        Sn();
      }
      function Sn() {
        hs = Do = !1;
        var t = 0;
        Ta !== 0 && Fg() && (t = Ta);
        for (var e = Me(), l = null, o = ps; o !== null; ) {
          var f = o.next, p = Mr(o, e);
          p === 0 ? (o.next = null, l === null ? ps = f : l.next = f, f === null && (Pa = l)) : (l = o, (t !== 0 || (p & 3) !== 0) && (hs = !0)), o = f;
        }
        se !== 0 && se !== 5 || Yn(t), Ta !== 0 && (Ta = 0);
      }
      function Mr(t, e) {
        for (var l = t.suspendedLanes, o = t.pingedLanes, f = t.expirationTimes, p = t.pendingLanes & -62914561; 0 < p; ) {
          var w = 31 - Ue(p), D = 1 << w, I = f[w];
          I === -1 ? ((D & l) === 0 || (D & o) !== 0) && (f[w] = Z(D, e)) : I <= e && (t.expiredLanes |= D), p &= ~D;
        }
        if (e = Bt, l = Tt, l = G(
          t,
          t === e ? l : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== Ea
        ), o = t.callbackNode, l === 0 || t === e && (Rt === 2 || Rt === 9) || t.cancelPendingCommit !== null)
          return o !== null && o !== null && Mo(o), t.callbackNode = null, t.callbackPriority = 0;
        if ((l & 3) === 0 || S(t, l)) {
          if (e = l & -l, e === t.callbackPriority) return e;
          switch (o !== null && Mo(o), O(l)) {
            case 2:
            case 8:
              l = gb;
              break;
            case 32:
              l = jo;
              break;
            case 268435456:
              l = bb;
              break;
            default:
              l = jo;
          }
          return o = jr.bind(null, t), l = us(l, o), t.callbackPriority = e, t.callbackNode = l, e;
        }
        return o !== null && o !== null && Mo(o), t.callbackPriority = 2, t.callbackNode = null, 2;
      }
      function jr(t, e) {
        if (se !== 0 && se !== 5)
          return t.callbackNode = null, t.callbackPriority = 0, null;
        var l = t.callbackNode;
        if (Gl() && t.callbackNode !== l)
          return null;
        var o = Tt;
        return o = G(
          t,
          t === Bt ? o : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== Ea
        ), o === 0 ? null : (Ld(t, o, e), Mr(t, Me()), t.callbackNode != null && t.callbackNode === l ? jr.bind(null, t) : null);
      }
      function Ar(t, e) {
        if (Gl()) return null;
        Ld(t, e, !0);
      }
      function gi() {
        l0 ? r0(function() {
          (Nt & 6) !== 0 ? us(
            Uf,
            Cr
          ) : Sn();
        }) : us(
          Uf,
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
      function bi(t, e) {
        if (Jl === null) {
          var l = Jl = [];
          Ho = 0, tl = Tl(), el = {
            status: "pending",
            value: void 0,
            then: function(o) {
              l.push(o);
            }
          };
        }
        return Ho++, e.then(Or, Or), e;
      }
      function Or() {
        if (--Ho === 0 && Jl !== null) {
          el !== null && (el.status = "fulfilled");
          var t = Jl;
          Jl = null, tl = 0, el = null;
          for (var e = 0; e < t.length; e++) (0, t[e])();
        }
      }
      function vi(t, e) {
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
        e === null ? k(Ca, Ca.current) : k(Ca, e.pool);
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
          if (!xb.call(e, f) || !Le(t[f], e[f]))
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
        throw e.$$typeof === Bg ? Error(i(525)) : (t = Object.prototype.toString.call(e), Error(
          i(
            31,
            t === "[object Object]" ? "object with keys {" + Object.keys(e).join(", ") + "}" : t
          )
        ));
      }
      function du(t) {
        function e(J, Q) {
          if (t) {
            var F = J.deletions;
            F === null ? (J.deletions = [Q], J.flags |= 16) : F.push(Q);
          }
        }
        function l(J, Q) {
          if (!t) return null;
          for (; Q !== null; )
            e(J, Q), Q = Q.sibling;
          return null;
        }
        function o(J) {
          for (var Q = /* @__PURE__ */ new Map(); J !== null; )
            J.key !== null ? Q.set(J.key, J) : Q.set(J.index, J), J = J.sibling;
          return Q;
        }
        function f(J, Q) {
          return J = Mn(J, Q), J.index = 0, J.sibling = null, J;
        }
        function p(J, Q, F) {
          return J.index = F, t ? (F = J.alternate, F !== null ? (F = F.index, F < Q ? (J.flags |= 67108866, Q) : F) : (J.flags |= 67108866, Q)) : (J.flags |= 1048576, Q);
        }
        function w(J) {
          return t && J.alternate === null && (J.flags |= 67108866), J;
        }
        function D(J, Q, F, at) {
          return Q === null || Q.tag !== 6 ? (Q = po(F, J.mode, at), Q.return = J, Q) : (Q = f(Q, F), Q.return = J, Q);
        }
        function I(J, Q, F, at) {
          var pt = F.type;
          return pt === Xa ? lt(
            J,
            Q,
            F.props.children,
            at,
            F.key
          ) : Q !== null && (Q.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === Wn && vt(pt) === Q.type) ? (Q = f(Q, F.props), tn(Q, F), Q.return = J, Q) : (Q = as(
            F.type,
            F.key,
            F.props,
            null,
            J.mode,
            at
          ), tn(Q, F), Q.return = J, Q);
        }
        function tt(J, Q, F, at) {
          return Q === null || Q.tag !== 4 || Q.stateNode.containerInfo !== F.containerInfo || Q.stateNode.implementation !== F.implementation ? (Q = ho(F, J.mode, at), Q.return = J, Q) : (Q = f(Q, F.children || []), Q.return = J, Q);
        }
        function lt(J, Q, F, at, pt) {
          return Q === null || Q.tag !== 7 ? (Q = Sa(
            F,
            J.mode,
            at,
            pt
          ), Q.return = J, Q) : (Q = f(Q, F), Q.return = J, Q);
        }
        function nt(J, Q, F) {
          if (typeof Q == "string" && Q !== "" || typeof Q == "number" || typeof Q == "bigint")
            return Q = po(
              "" + Q,
              J.mode,
              F
            ), Q.return = J, Q;
          if (typeof Q == "object" && Q !== null) {
            switch (Q.$$typeof) {
              case ls:
                return F = as(
                  Q.type,
                  Q.key,
                  Q.props,
                  null,
                  J.mode,
                  F
                ), tn(F, Q), F.return = J, F;
              case Qa:
                return Q = ho(
                  Q,
                  J.mode,
                  F
                ), Q.return = J, Q;
              case Wn:
                return Q = vt(Q), nt(J, Q, F);
            }
            if (rs(Q) || v(Q))
              return Q = Sa(
                Q,
                J.mode,
                F,
                null
              ), Q.return = J, Q;
            if (typeof Q.then == "function")
              return nt(J, Zt(Q), F);
            if (Q.$$typeof === $n)
              return nt(
                J,
                ba(J, Q),
                F
              );
            Dr(J, Q);
          }
          return null;
        }
        function it(J, Q, F, at) {
          var pt = Q !== null ? Q.key : null;
          if (typeof F == "string" && F !== "" || typeof F == "number" || typeof F == "bigint")
            return pt !== null ? null : D(J, Q, "" + F, at);
          if (typeof F == "object" && F !== null) {
            switch (F.$$typeof) {
              case ls:
                return F.key === pt ? I(J, Q, F, at) : null;
              case Qa:
                return F.key === pt ? tt(J, Q, F, at) : null;
              case Wn:
                return F = vt(F), it(J, Q, F, at);
            }
            if (rs(F) || v(F))
              return pt !== null ? null : lt(J, Q, F, at, null);
            if (typeof F.then == "function")
              return it(
                J,
                Q,
                Zt(F),
                at
              );
            if (F.$$typeof === $n)
              return it(
                J,
                Q,
                ba(J, F),
                at
              );
            Dr(J, F);
          }
          return null;
        }
        function xt(J, Q, F, at, pt) {
          if (typeof at == "string" && at !== "" || typeof at == "number" || typeof at == "bigint")
            return J = J.get(F) || null, D(Q, J, "" + at, pt);
          if (typeof at == "object" && at !== null) {
            switch (at.$$typeof) {
              case ls:
                return J = J.get(
                  at.key === null ? F : at.key
                ) || null, I(Q, J, at, pt);
              case Qa:
                return J = J.get(
                  at.key === null ? F : at.key
                ) || null, tt(Q, J, at, pt);
              case Wn:
                return at = vt(at), xt(
                  J,
                  Q,
                  F,
                  at,
                  pt
                );
            }
            if (rs(at) || v(at))
              return J = J.get(F) || null, lt(Q, J, at, pt, null);
            if (typeof at.then == "function")
              return xt(
                J,
                Q,
                F,
                Zt(at),
                pt
              );
            if (at.$$typeof === $n)
              return xt(
                J,
                Q,
                F,
                ba(Q, at),
                pt
              );
            Dr(Q, at);
          }
          return null;
        }
        function he(J, Q, F, at) {
          for (var pt = null, Vt = null, gt = Q, At = Q = 0, de = null; gt !== null && At < F.length; At++) {
            gt.index > At ? (de = gt, gt = null) : de = gt.sibling;
            var Ot = it(
              J,
              gt,
              F[At],
              at
            );
            if (Ot === null) {
              gt === null && (gt = de);
              break;
            }
            t && gt && Ot.alternate === null && e(J, gt), Q = p(Ot, Q, At), Vt === null ? pt = Ot : Vt.sibling = Ot, Vt = Ot, gt = de;
          }
          if (At === F.length)
            return l(J, gt), Mt && X(J, At), pt;
          if (gt === null) {
            for (; At < F.length; At++)
              gt = nt(J, F[At], at), gt !== null && (Q = p(
                gt,
                Q,
                At
              ), Vt === null ? pt = gt : Vt.sibling = gt, Vt = gt);
            return Mt && X(J, At), pt;
          }
          for (gt = o(gt); At < F.length; At++)
            de = xt(
              gt,
              J,
              At,
              F[At],
              at
            ), de !== null && (t && de.alternate !== null && gt.delete(
              de.key === null ? At : de.key
            ), Q = p(
              de,
              Q,
              At
            ), Vt === null ? pt = de : Vt.sibling = de, Vt = de);
          return t && gt.forEach(function(ra) {
            return e(J, ra);
          }), Mt && X(J, At), pt;
        }
        function nr(J, Q, F, at) {
          if (F == null) throw Error(i(151));
          for (var pt = null, Vt = null, gt = Q, At = Q = 0, de = null, Ot = F.next(); gt !== null && !Ot.done; At++, Ot = F.next()) {
            gt.index > At ? (de = gt, gt = null) : de = gt.sibling;
            var ra = it(J, gt, Ot.value, at);
            if (ra === null) {
              gt === null && (gt = de);
              break;
            }
            t && gt && ra.alternate === null && e(J, gt), Q = p(ra, Q, At), Vt === null ? pt = ra : Vt.sibling = ra, Vt = ra, gt = de;
          }
          if (Ot.done)
            return l(J, gt), Mt && X(J, At), pt;
          if (gt === null) {
            for (; !Ot.done; At++, Ot = F.next())
              Ot = nt(J, Ot.value, at), Ot !== null && (Q = p(
                Ot,
                Q,
                At
              ), Vt === null ? pt = Ot : Vt.sibling = Ot, Vt = Ot);
            return Mt && X(J, At), pt;
          }
          for (gt = o(gt); !Ot.done; At++, Ot = F.next())
            Ot = xt(
              gt,
              J,
              At,
              Ot.value,
              at
            ), Ot !== null && (t && Ot.alternate !== null && gt.delete(Ot.key === null ? At : Ot.key), Q = p(Ot, Q, At), Vt === null ? pt = Ot : Vt.sibling = Ot, Vt = Ot);
          return t && gt.forEach(function(zb) {
            return e(J, zb);
          }), Mt && X(J, At), pt;
        }
        function Ra(J, Q, F, at) {
          if (typeof F == "object" && F !== null && F.type === Xa && F.key === null && (F = F.props.children), typeof F == "object" && F !== null) {
            switch (F.$$typeof) {
              case ls:
                t: {
                  for (var pt = F.key; Q !== null; ) {
                    if (Q.key === pt) {
                      if (pt = F.type, pt === Xa) {
                        if (Q.tag === 7) {
                          l(
                            J,
                            Q.sibling
                          ), at = f(
                            Q,
                            F.props.children
                          ), at.return = J, J = at;
                          break t;
                        }
                      } else if (Q.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === Wn && vt(pt) === Q.type) {
                        l(
                          J,
                          Q.sibling
                        ), at = f(Q, F.props), tn(at, F), at.return = J, J = at;
                        break t;
                      }
                      l(J, Q);
                      break;
                    } else e(J, Q);
                    Q = Q.sibling;
                  }
                  F.type === Xa ? (at = Sa(
                    F.props.children,
                    J.mode,
                    at,
                    F.key
                  ), at.return = J, J = at) : (at = as(
                    F.type,
                    F.key,
                    F.props,
                    null,
                    J.mode,
                    at
                  ), tn(at, F), at.return = J, J = at);
                }
                return w(J);
              case Qa:
                t: {
                  for (pt = F.key; Q !== null; ) {
                    if (Q.key === pt)
                      if (Q.tag === 4 && Q.stateNode.containerInfo === F.containerInfo && Q.stateNode.implementation === F.implementation) {
                        l(
                          J,
                          Q.sibling
                        ), at = f(
                          Q,
                          F.children || []
                        ), at.return = J, J = at;
                        break t;
                      } else {
                        l(J, Q);
                        break;
                      }
                    else e(J, Q);
                    Q = Q.sibling;
                  }
                  at = ho(F, J.mode, at), at.return = J, J = at;
                }
                return w(J);
              case Wn:
                return F = vt(F), Ra(
                  J,
                  Q,
                  F,
                  at
                );
            }
            if (rs(F))
              return he(
                J,
                Q,
                F,
                at
              );
            if (v(F)) {
              if (pt = v(F), typeof pt != "function")
                throw Error(i(150));
              return F = pt.call(F), nr(
                J,
                Q,
                F,
                at
              );
            }
            if (typeof F.then == "function")
              return Ra(
                J,
                Q,
                Zt(F),
                at
              );
            if (F.$$typeof === $n)
              return Ra(
                J,
                Q,
                ba(J, F),
                at
              );
            Dr(J, F);
          }
          return typeof F == "string" && F !== "" || typeof F == "number" || typeof F == "bigint" ? (F = "" + F, Q !== null && Q.tag === 6 ? (l(J, Q.sibling), at = f(Q, F), at.return = J, J = at) : (l(J, Q), at = po(F, J.mode, at), at.return = J, J = at), w(J)) : l(J, Q);
        }
        return function(J, Q, F, at) {
          try {
            $l = 0;
            var pt = Ra(
              J,
              Q,
              F,
              at
            );
            return al = null, pt;
          } catch (gt) {
            if (gt === nl || gt === gs) throw gt;
            var Vt = r(29, gt, null, J.mode);
            return Vt.lanes = at, Vt.return = J, Vt;
          } finally {
          }
        };
      }
      function Br() {
        for (var t = ll, e = qo = ll = 0; e < t; ) {
          var l = We[e];
          We[e++] = null;
          var o = We[e];
          We[e++] = null;
          var f = We[e];
          We[e++] = null;
          var p = We[e];
          if (We[e++] = null, o !== null && f !== null) {
            var w = o.pending;
            w === null ? f.next = f : (f.next = w.next, w.next = f), o.pending = f;
          }
          p !== 0 && fu(l, f, p);
        }
      }
      function Hr(t, e, l, o) {
        We[ll++] = t, We[ll++] = e, We[ll++] = l, We[ll++] = o, qo |= o, t.lanes |= o, t = t.alternate, t !== null && (t.lanes |= o);
      }
      function yi(t, e, l, o) {
        return Hr(t, e, l, o), Ur(t);
      }
      function xa(t, e) {
        return Hr(t, null, null, e), Ur(t);
      }
      function fu(t, e, l) {
        t.lanes |= l;
        var o = t.alternate;
        o !== null && (o.lanes |= l);
        for (var f = !1, p = t.return; p !== null; )
          p.childLanes |= l, o = p.alternate, o !== null && (o.childLanes |= l), p.tag === 22 && (t = p.stateNode, t === null || t._visibility & 1 || (f = !0)), t = p, p = p.return;
        return t.tag === 3 ? (p = t.stateNode, f && e !== null && (f = 31 - Ue(l), t = p.hiddenUpdates, o = t[f], o === null ? t[f] = [e] : o.push(e), e.lane = l | 536870912), p) : null;
      }
      function Ur(t) {
        if (50 < er)
          throw er = 0, Fo = null, Error(i(185));
        for (var e = t.return; e !== null; )
          t = e, e = t.return;
        return t.tag === 3 ? t.stateNode : null;
      }
      function xi(t) {
        t.updateQueue = {
          baseState: t.memoizedState,
          firstBaseUpdate: null,
          lastBaseUpdate: null,
          shared: { pending: null, lanes: 0, hiddenCallbacks: null },
          callbacks: null
        };
      }
      function wi(t, e) {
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
          return f === null ? e.next = e : (e.next = f.next, f.next = e), o.pending = e, e = Ur(t), fu(t, null, l), e;
        }
        return Hr(t, o, e, l), Ur(t);
      }
      function Ml(t, e, l) {
        if (e = e.updateQueue, e !== null && (e = e.shared, (l & 4194048) !== 0)) {
          var o = e.lanes;
          o &= t.pendingLanes, l |= o, e.lanes = l, N(t, l);
        }
      }
      function _i(t, e) {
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
            p === null ? f = p = e : p = p.next = e;
          } else f = p = e;
          l = {
            baseState: o.baseState,
            firstBaseUpdate: f,
            lastBaseUpdate: p,
            shared: o.shared,
            callbacks: o.callbacks
          }, t.updateQueue = l;
          return;
        }
        t = l.lastBaseUpdate, t === null ? l.firstBaseUpdate = e : t.next = e, l.lastBaseUpdate = e;
      }
      function jl() {
        if (Lo) {
          var t = el;
          if (t !== null) throw t;
        }
      }
      function Al(t, e, l, o) {
        Lo = !1;
        var f = t.updateQueue;
        ta = !1;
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
            var it = D.lane & -536870913, xt = it !== D.lane;
            if (xt ? (Tt & it) === it : (o & it) === it) {
              it !== 0 && it === tl && (Lo = !0), lt !== null && (lt = lt.next = {
                lane: 0,
                tag: D.tag,
                payload: D.payload,
                callback: null,
                next: null
              });
              t: {
                var he = t, nr = D;
                it = e;
                var Ra = l;
                switch (nr.tag) {
                  case 1:
                    if (he = nr.payload, typeof he == "function") {
                      nt = he.call(
                        Ra,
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
                    if (he = nr.payload, it = typeof he == "function" ? he.call(Ra, nt, it) : he, it == null) break t;
                    nt = bo({}, nt, it);
                    break t;
                  case 2:
                    ta = !0;
                }
              }
              it = D.callback, it !== null && (t.flags |= 64, xt && (t.flags |= 8192), xt = f.callbacks, xt === null ? f.callbacks = [it] : xt.push(it));
            } else
              xt = {
                lane: it,
                tag: D.tag,
                payload: D.payload,
                callback: D.callback,
                next: null
              }, lt === null ? (tt = lt = xt, I = nt) : lt = lt.next = xt, w |= it;
            if (D = D.next, D === null) {
              if (D = f.shared.pending, D === null)
                break;
              xt = D, D = xt.next, xt.next = null, f.lastBaseUpdate = xt, f.shared.pending = null;
            }
          } while (!0);
          lt === null && (I = nt), f.baseState = I, f.firstBaseUpdate = tt, f.lastBaseUpdate = lt, p === null && (f.shared.lanes = 0), na |= w, t.lanes = w, t.memoizedState = nt;
        }
      }
      function mu(t, e) {
        if (typeof t != "function")
          throw Error(i(191, t));
        t.call(e);
      }
      function pu(t, e) {
        var l = t.callbacks;
        if (l !== null)
          for (t.callbacks = null, t = 0; t < l.length; t++)
            mu(l[t], e);
      }
      function hu(t, e) {
        t = Bn, k(vs, t), k(rl, e), Bn = t | e.baseLanes;
      }
      function ki() {
        k(vs, Bn), k(rl, rl.current);
      }
      function Si() {
        Bn = vs.current, y(rl), y(vs);
      }
      function Qn(t) {
        var e = t.alternate;
        k(It, It.current & 1), k(Ge, t), Fe === null && (e === null || rl.current !== null || e.memoizedState !== null) && (Fe = t);
      }
      function Ei(t) {
        k(It, It.current), k(Ge, t), Fe === null && (Fe = t);
      }
      function gu(t) {
        t.tag === 22 ? (k(It, It.current), k(Ge, t), Fe === null && (Fe = t)) : Xn();
      }
      function Xn() {
        k(It, It.current), k(Ge, Ge.current);
      }
      function De(t) {
        y(Ge), Fe === t && (Fe = null), y(It);
      }
      function qr(t) {
        for (var e = t; e !== null; ) {
          if (e.tag === 13) {
            var l = e.memoizedState;
            if (l !== null && (l = l.dehydrated, l === null || No(l) || zo(l)))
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
      function Ni(t, e) {
        if (e === null) return !1;
        for (var l = 0; l < e.length && l < t.length; l++)
          if (!Le(t[l], e[l])) return !1;
        return !0;
      }
      function zi(t, e, l, o, f, p) {
        return Rn = p, _t = e, e.memoizedState = null, e.updateQueue = null, e.lanes = 0, mt.H = t === null || t.memoizedState === null ? Vf : Go, Aa = !1, p = l(o, f), Aa = !1, sl && (p = vu(
          e,
          l,
          o,
          f
        )), bu(t), p;
      }
      function bu(t) {
        mt.H = Fl;
        var e = Dt !== null && Dt.next !== null;
        if (Rn = 0, ee = Dt = _t = null, ys = !1, Wl = 0, il = null, e) throw Error(i(300));
        t === null || ne || (t = t.dependencies, t !== null && qa(t) && (ne = !0));
      }
      function vu(t, e, l, o) {
        _t = t;
        var f = 0;
        do {
          if (sl && (il = null), Wl = 0, sl = !1, 25 <= f) throw Error(i(301));
          if (f += 1, ee = Dt = null, t.updateQueue != null) {
            var p = t.updateQueue;
            p.lastEffect = null, p.events = null, p.stores = null, p.memoCache != null && (p.memoCache.index = 0);
          }
          mt.H = Qf, p = e(l, o);
        } while (sl);
        return p;
      }
      function fg() {
        var t = mt.H, e = t.useState()[0];
        return e = typeof e.then == "function" ? Ol(e) : e, t = t.useState()[0], (Dt !== null ? Dt.memoizedState : null) !== t && (_t.flags |= 1024), e;
      }
      function Ti() {
        var t = xs !== 0;
        return xs = 0, t;
      }
      function Ci(t, e, l) {
        e.updateQueue = t.updateQueue, e.flags &= -2053, t.lanes &= ~l;
      }
      function Mi(t) {
        if (ys) {
          for (t = t.memoizedState; t !== null; ) {
            var e = t.queue;
            e !== null && (e.pending = null), t = t.next;
          }
          ys = !1;
        }
        Rn = 0, ee = Dt = _t = null, sl = !1, Wl = xs = 0, il = null;
      }
      function _e() {
        var t = {
          memoizedState: null,
          baseState: null,
          baseQueue: null,
          queue: null,
          next: null
        };
        return ee === null ? _t.memoizedState = ee = t : ee = ee.next = t, ee;
      }
      function Ft() {
        if (Dt === null) {
          var t = _t.alternate;
          t = t !== null ? t.memoizedState : null;
        } else t = Dt.next;
        var e = ee === null ? _t.memoizedState : ee.next;
        if (e !== null)
          ee = e, Dt = t;
        else {
          if (t === null)
            throw _t.alternate === null ? Error(i(467)) : Error(i(310));
          Dt = t, t = {
            memoizedState: Dt.memoizedState,
            baseState: Dt.baseState,
            baseQueue: Dt.baseQueue,
            queue: Dt.queue,
            next: null
          }, ee === null ? _t.memoizedState = ee = t : ee = ee.next = t;
        }
        return ee;
      }
      function Lr() {
        return { lastEffect: null, events: null, stores: null, memoCache: null };
      }
      function Ol(t) {
        var e = Wl;
        return Wl += 1, il === null && (il = []), t = wt(il, t, e), e = _t, (ee === null ? e.memoizedState : ee.next) === null && (e = e.alternate, mt.H = e === null || e.memoizedState === null ? Vf : Go), t;
      }
      function Gr(t) {
        if (t !== null && typeof t == "object") {
          if (typeof t.then == "function") return Ol(t);
          if (t.$$typeof === $n) return te(t);
        }
        throw Error(i(438, String(t)));
      }
      function ji(t) {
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
            l[o] = Hg;
        return e.index++, l;
      }
      function Nn(t, e) {
        return typeof e == "function" ? e(t) : e;
      }
      function Yr(t) {
        var e = Ft();
        return Ai(e, Dt, t);
      }
      function Ai(t, e, l) {
        var o = t.queue;
        if (o === null) throw Error(i(311));
        o.lastRenderedReducer = l;
        var f = t.baseQueue, p = o.pending;
        if (p !== null) {
          if (f !== null) {
            var w = f.next;
            f.next = p.next, p.next = w;
          }
          e.baseQueue = f = p, o.pending = null;
        }
        if (p = t.baseState, f === null) t.memoizedState = p;
        else {
          e = f.next;
          var D = w = null, I = null, tt = e, lt = !1;
          do {
            var nt = tt.lane & -536870913;
            if (nt !== tt.lane ? (Tt & nt) === nt : (Rn & nt) === nt) {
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
                }), nt === tl && (lt = !0);
              else if ((Rn & it) === it) {
                tt = tt.next, it === tl && (lt = !0);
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
                }, I === null ? (D = I = nt, w = p) : I = I.next = nt, _t.lanes |= it, na |= it;
              nt = tt.action, Aa && l(p, nt), p = tt.hasEagerState ? tt.eagerState : l(p, nt);
            } else
              it = {
                lane: nt,
                revertLane: tt.revertLane,
                gesture: tt.gesture,
                action: tt.action,
                hasEagerState: tt.hasEagerState,
                eagerState: tt.eagerState,
                next: null
              }, I === null ? (D = I = it, w = p) : I = I.next = it, _t.lanes |= nt, na |= nt;
            tt = tt.next;
          } while (tt !== null && tt !== e);
          if (I === null ? w = p : I.next = D, !Le(p, t.memoizedState) && (ne = !0, lt && (l = el, l !== null)))
            throw l;
          t.memoizedState = p, t.baseState = w, t.baseQueue = I, o.lastRenderedState = p;
        }
        return f === null && (o.lanes = 0), [t.memoizedState, o.dispatch];
      }
      function Oi(t) {
        var e = Ft(), l = e.queue;
        if (l === null) throw Error(i(311));
        l.lastRenderedReducer = t;
        var o = l.dispatch, f = l.pending, p = e.memoizedState;
        if (f !== null) {
          l.pending = null;
          var w = f = f.next;
          do
            p = t(p, w.action), w = w.next;
          while (w !== f);
          Le(p, e.memoizedState) || (ne = !0), e.memoizedState = p, e.baseQueue === null && (e.baseState = p), l.lastRenderedState = p;
        }
        return [p, o];
      }
      function yu(t, e, l) {
        var o = _t, f = Ft(), p = Mt;
        if (p) {
          if (l === void 0)
            throw Error(i(407));
          l = l();
        } else l = e();
        var w = !Le(
          (Dt || f).memoizedState,
          l
        );
        if (w && (f.memoizedState = l, ne = !0), f = f.queue, Bi(_u.bind(null, o, f, t), [
          t
        ]), f.getSnapshot !== e || w || ee !== null && ee.memoizedState.tag & 1) {
          if (o.flags |= 2048, Ga(
            9,
            { destroy: void 0 },
            wu.bind(
              null,
              o,
              f,
              l,
              e
            ),
            null
          ), Bt === null) throw Error(i(349));
          p || (Rn & 127) !== 0 || xu(o, e, l);
        }
        return l;
      }
      function xu(t, e, l) {
        t.flags |= 16384, t = { getSnapshot: e, value: l }, e = _t.updateQueue, e === null ? (e = Lr(), _t.updateQueue = e, e.stores = [t]) : (l = e.stores, l === null ? e.stores = [t] : l.push(t));
      }
      function wu(t, e, l, o) {
        e.value = l, e.getSnapshot = o, ku(e) && Su(t);
      }
      function _u(t, e, l) {
        return l(function() {
          ku(e) && Su(t);
        });
      }
      function ku(t) {
        var e = t.getSnapshot;
        t = t.value;
        try {
          var l = e();
          return !Le(t, l);
        } catch {
          return !0;
        }
      }
      function Su(t) {
        var e = xa(t, 2);
        e !== null && Ce(e, t, 2);
      }
      function Ri(t) {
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
      function Eu(t, e, l, o) {
        return t.baseState = l, Ai(
          t,
          Dt,
          typeof o == "function" ? o : Nn
        );
      }
      function mg(t, e, l, o, f) {
        if (Qr(t)) throw Error(i(485));
        if (t = e.action, t !== null) {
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
          mt.T !== null ? l(!0) : p.isTransition = !1, o(p), l = e.pending, l === null ? (p.next = e.pending = p, Nu(e, p)) : (p.next = l.next, e.pending = l.next = p);
        }
      }
      function Nu(t, e) {
        var l = e.action, o = e.payload, f = t.state;
        if (e.isTransition) {
          var p = mt.T, w = {};
          mt.T = w;
          try {
            var D = l(f, o), I = mt.S;
            I !== null && I(w, D), zu(t, e, D);
          } catch (tt) {
            Di(t, e, tt);
          } finally {
            p !== null && w.types !== null && (p.types = w.types), mt.T = p;
          }
        } else
          try {
            p = l(f, o), zu(t, e, p);
          } catch (tt) {
            Di(t, e, tt);
          }
      }
      function zu(t, e, l) {
        l !== null && typeof l == "object" && typeof l.then == "function" ? l.then(
          function(o) {
            Tu(t, e, o);
          },
          function(o) {
            return Di(t, e, o);
          }
        ) : Tu(t, e, l);
      }
      function Tu(t, e, l) {
        e.status = "fulfilled", e.value = l, Cu(e), t.state = l, e = t.pending, e !== null && (l = e.next, l === e ? t.pending = null : (l = l.next, e.next = l, Nu(t, l)));
      }
      function Di(t, e, l) {
        var o = t.pending;
        if (t.pending = null, o !== null) {
          o = o.next;
          do
            e.status = "rejected", e.reason = l, Cu(e), e = e.next;
          while (e !== o);
        }
        t.action = null;
      }
      function Cu(t) {
        t = t.listeners;
        for (var e = 0; e < t.length; e++) (0, t[e])();
      }
      function Mu(t, e) {
        return e;
      }
      function ju(t, e) {
        if (Mt) {
          var l = Bt.formState;
          if (l !== null) {
            t: {
              var o = _t;
              if (Mt) {
                if (Yt) {
                  var f = M0(
                    Yt,
                    $e
                  );
                  if (f) {
                    Yt = Nf(f), o = j0(f);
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
          lastRenderedReducer: Mu,
          lastRenderedState: e
        }, l.queue = o, l = $u.bind(
          null,
          _t,
          o
        ), o.dispatch = l, o = Ri(!1);
        var p = Li.bind(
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
        }, o.queue = f, l = mg.bind(
          null,
          _t,
          f,
          p,
          l
        ), f.dispatch = l, o.memoizedState = t, [e, l, !1];
      }
      function Au(t) {
        var e = Ft();
        return Ou(e, Dt, t);
      }
      function Ou(t, e, l) {
        if (e = Ai(
          t,
          e,
          Mu
        )[0], t = Yr(Nn)[0], typeof e == "object" && e !== null && typeof e.then == "function")
          try {
            var o = Ol(e);
          } catch (w) {
            throw w === nl ? gs : w;
          }
        else o = e;
        e = Ft();
        var f = e.queue, p = f.dispatch;
        return l !== e.memoizedState && (_t.flags |= 2048, Ga(
          9,
          { destroy: void 0 },
          pg.bind(null, f, l),
          null
        )), [o, p, t];
      }
      function pg(t, e) {
        t.action = e;
      }
      function Ru(t) {
        var e = Ft(), l = Dt;
        if (l !== null)
          return Ou(e, l, t);
        Ft(), e = e.memoizedState, l = Ft();
        var o = l.queue.dispatch;
        return l.memoizedState = t, [e, o, !1];
      }
      function Ga(t, e, l, o) {
        return t = { tag: t, create: l, deps: o, inst: e, next: null }, e = _t.updateQueue, e === null && (e = Lr(), _t.updateQueue = e), l = e.lastEffect, l === null ? e.lastEffect = t.next = t : (o = l.next, l.next = t, t.next = o, e.lastEffect = t), t;
      }
      function Du() {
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
        var p = f.memoizedState.inst;
        Dt !== null && o !== null && Ni(o, Dt.memoizedState.deps) ? f.memoizedState = Ga(e, p, l, o) : (_t.flags |= t, f.memoizedState = Ga(
          1 | e,
          p,
          l,
          o
        ));
      }
      function Bu(t, e) {
        Kr(8390656, 8, t, e);
      }
      function Bi(t, e) {
        Vr(2048, 8, t, e);
      }
      function hg(t) {
        _t.flags |= 4;
        var e = _t.updateQueue;
        if (e === null)
          e = Lr(), _t.updateQueue = e, e.events = [t];
        else {
          var l = e.events;
          l === null ? e.events = [t] : l.push(t);
        }
      }
      function Hu(t) {
        var e = Ft().memoizedState;
        return hg({ ref: e, nextImpl: t }), function() {
          if ((Nt & 2) !== 0)
            throw Error(i(440));
          return e.impl.apply(void 0, arguments);
        };
      }
      function Uu(t, e) {
        return Vr(4, 2, t, e);
      }
      function qu(t, e) {
        return Vr(4, 4, t, e);
      }
      function Lu(t, e) {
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
      function Gu(t, e, l) {
        l = l != null ? l.concat([t]) : null, Vr(
          4,
          4,
          Lu.bind(null, e, t),
          l
        );
      }
      function Hi() {
      }
      function Yu(t, e) {
        var l = Ft();
        e = e === void 0 ? null : e;
        var o = l.memoizedState;
        return e !== null && Ni(e, o[1]) ? o[0] : (l.memoizedState = [t, e], t);
      }
      function Ku(t, e) {
        var l = Ft();
        e = e === void 0 ? null : e;
        var o = l.memoizedState;
        if (e !== null && Ni(e, o[1]))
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
      function Ui(t, e, l) {
        return l === void 0 || (Rn & 1073741824) !== 0 && (Tt & 261930) === 0 ? t.memoizedState = e : (t.memoizedState = l, t = qd(), _t.lanes |= t, na |= t, l);
      }
      function Vu(t, e, l, o) {
        return Le(l, e) ? l : rl.current !== null ? (t = Ui(t, l, o), Le(t, e) || (ne = !0), t) : (Rn & 42) === 0 || (Rn & 1073741824) !== 0 && (Tt & 261930) === 0 ? (ne = !0, t.memoizedState = l) : (t = qd(), _t.lanes |= t, na |= t, e);
      }
      function Qu(t, e, l, o, f) {
        var p = An();
        ce(
          p !== 0 && 8 > p ? p : 8
        );
        var w = mt.T, D = {};
        mt.T = D, Li(t, !1, e, l);
        try {
          var I = f(), tt = mt.S;
          if (tt !== null && tt(D, I), I !== null && typeof I == "object" && typeof I.then == "function") {
            var lt = vi(
              I,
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
        } catch (nt) {
          Rl(
            t,
            e,
            { then: function() {
            }, status: "rejected", reason: nt },
            Be()
          );
        } finally {
          ce(p), w !== null && D.types !== null && (w.types = D.types), mt.T = w;
        }
      }
      function Xu(t) {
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
      function qi() {
        return te(Na);
      }
      function Zu() {
        return Ft().memoizedState;
      }
      function Ju() {
        return Ft().memoizedState;
      }
      function gg(t) {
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
      function bg(t, e, l) {
        var o = Be();
        l = {
          lane: o,
          revertLane: 0,
          gesture: null,
          action: l,
          hasEagerState: !1,
          eagerState: null,
          next: null
        }, Qr(t) ? Wu(e, l) : (l = yi(t, e, l, o), l !== null && (Ce(l, t, o), Fu(l, e, o)));
      }
      function $u(t, e, l) {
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
        if (Qr(t)) Wu(e, f);
        else {
          var p = t.alternate;
          if (t.lanes === 0 && (p === null || p.lanes === 0) && (p = e.lastRenderedReducer, p !== null))
            try {
              var w = e.lastRenderedState, D = p(w, l);
              if (f.hasEagerState = !0, f.eagerState = D, Le(D, w))
                return Hr(t, e, f, 0), Bt === null && Br(), !1;
            } catch {
            } finally {
            }
          if (l = yi(t, e, f, o), l !== null)
            return Ce(l, t, o), Fu(l, e, o), !0;
        }
        return !1;
      }
      function Li(t, e, l, o) {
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
          e = yi(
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
      function Wu(t, e) {
        sl = ys = !0;
        var l = t.pending;
        l === null ? e.next = e : (e.next = l.next, l.next = e), t.pending = e;
      }
      function Fu(t, e, l) {
        if ((l & 4194048) !== 0) {
          var o = e.lanes;
          o &= t.pendingLanes, l |= o, e.lanes = l, N(t, l);
        }
      }
      function Gi(t, e, l, o) {
        e = t.memoizedState, l = l(o, e), l = l == null ? e : bo({}, e, l), t.memoizedState = l, t.lanes === 0 && (t.updateQueue.baseState = l);
      }
      function Iu(t, e, l, o, f, p, w) {
        return t = t.stateNode, typeof t.shouldComponentUpdate == "function" ? t.shouldComponentUpdate(o, p, w) : e.prototype && e.prototype.isPureReactComponent ? !ya(l, o) || !ya(f, p) : !0;
      }
      function Pu(t, e, l, o) {
        t = e.state, typeof e.componentWillReceiveProps == "function" && e.componentWillReceiveProps(l, o), typeof e.UNSAFE_componentWillReceiveProps == "function" && e.UNSAFE_componentWillReceiveProps(l, o), e.state !== t && Yo.enqueueReplaceState(e, e.state, null);
      }
      function wa(t, e) {
        var l = e;
        if ("ref" in e) {
          l = {};
          for (var o in e)
            o !== "ref" && (l[o] = e[o]);
        }
        if (t = t.defaultProps) {
          l === e && (l = bo({}, l));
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
      function td(t, e, l) {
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
      function Yi(t, e, l) {
        return l = Kn(l), l.tag = 3, l.payload = { element: null }, l.callback = function() {
          Xr(t, e);
        }, l;
      }
      function ed(t) {
        return t = Kn(t), t.tag = 3, t;
      }
      function nd(t, e, l, o) {
        var f = l.type.getDerivedStateFromError;
        if (typeof f == "function") {
          var p = o.value;
          t.payload = function() {
            return f(p);
          }, t.callback = function() {
            td(e, l, o);
          };
        }
        var w = l.stateNode;
        w !== null && typeof w.componentDidCatch == "function" && (t.callback = function() {
          td(e, l, o), typeof f != "function" && (aa === null ? aa = /* @__PURE__ */ new Set([this]) : aa.add(this));
          var D = o.stack;
          this.componentDidCatch(o.value, {
            componentStack: D !== null ? D : ""
          });
        });
      }
      function vg(t, e, l, o, f) {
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
                return Fe === null ? es() : l.alternate === null && $t === 0 && ($t = 3), l.flags &= -257, l.flags |= 65536, l.lanes = f, o === bs ? l.flags |= 16384 : (e = l.updateQueue, e === null ? l.updateQueue = /* @__PURE__ */ new Set([o]) : e.add(o), fo(t, o, f)), !1;
              case 22:
                return l.flags |= 65536, o === bs ? l.flags |= 16384 : (e = l.updateQueue, e === null ? (e = {
                  transitions: null,
                  markerInstances: null,
                  retryQueue: /* @__PURE__ */ new Set([o])
                }, l.updateQueue = e) : (l = e.retryQueue, l === null ? e.retryQueue = /* @__PURE__ */ new Set([o]) : l.add(o)), fo(t, o, f)), !1;
            }
            throw Error(i(435, l.tag));
          }
          return fo(t, o, f), es(), !1;
        }
        if (Mt)
          return e = Ge.current, e !== null ? ((e.flags & 65536) === 0 && (e.flags |= 256), e.flags |= 65536, e.lanes = f, o !== Ro && (t = Error(i(422), { cause: o }), ga(
            W(t, l)
          ))) : (o !== Ro && (e = Error(i(423), {
            cause: o
          }), ga(
            W(e, l)
          )), t = t.current.alternate, t.flags |= 65536, f &= -f, t.lanes |= f, o = W(o, l), f = Yi(
            t.stateNode,
            o,
            f
          ), _i(t, f), $t !== 4 && ($t = 2)), !1;
        var p = Error(i(520), { cause: o });
        if (p = W(p, l), Pl === null ? Pl = [p] : Pl.push(p), $t !== 4 && ($t = 2), e === null) return !0;
        o = W(o, l), l = e;
        do {
          switch (l.tag) {
            case 3:
              return l.flags |= 65536, t = f & -f, l.lanes |= t, t = Yi(l.stateNode, o, t), _i(l, t), !1;
            case 1:
              if (e = l.type, p = l.stateNode, (l.flags & 128) === 0 && (typeof e.getDerivedStateFromError == "function" || p !== null && typeof p.componentDidCatch == "function" && (aa === null || !aa.has(
                p
              ))))
                return l.flags |= 65536, f &= -f, l.lanes |= f, f = ed(f), nd(
                  f,
                  t,
                  l,
                  o
                ), _i(l, f), !1;
          }
          l = l.return;
        } while (l !== null);
        return !1;
      }
      function fe(t, e, l, o) {
        e.child = t === null ? Kf(e, null, l, o) : ja(
          e,
          t.child,
          l,
          o
        );
      }
      function ad(t, e, l, o, f) {
        l = l.render;
        var p = e.ref;
        if ("ref" in o) {
          var w = {};
          for (var D in o)
            D !== "ref" && (w[D] = o[D]);
        } else w = o;
        return wn(e), o = zi(
          t,
          e,
          l,
          w,
          p,
          f
        ), D = Ti(), t !== null && !ne ? (Ci(t, e, f), zn(t, e, f)) : (Mt && D && Y(e), e.flags |= 1, fe(t, e, o, f), e.child);
      }
      function ld(t, e, l, o, f) {
        if (t === null) {
          var p = l.type;
          return typeof p == "function" && !mo(p) && p.defaultProps === void 0 && l.compare === null ? (e.tag = 15, e.type = p, rd(
            t,
            e,
            p,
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
        if (p = t.child, !$i(t, f)) {
          var w = p.memoizedProps;
          if (l = l.compare, l = l !== null ? l : ya, l(w, o) && t.ref === e.ref)
            return zn(
              t,
              e,
              f
            );
        }
        return e.flags |= 1, t = Mn(p, o), t.ref = e.ref, t.return = e, e.child = t;
      }
      function rd(t, e, l, o, f) {
        if (t !== null) {
          var p = t.memoizedProps;
          if (ya(p, o) && t.ref === e.ref)
            if (ne = !1, e.pendingProps = o = p, $i(t, f))
              (t.flags & 131072) !== 0 && (ne = !0);
            else
              return e.lanes = t.lanes, zn(t, e, f);
        }
        return Ki(
          t,
          e,
          l,
          o,
          f
        );
      }
      function sd(t, e, l, o) {
        var f = o.children, p = t !== null ? t.memoizedState : null;
        if (t === null && e.stateNode === null && (e.stateNode = {
          _visibility: 1,
          _pendingMarkers: null,
          _retryCache: null,
          _transitions: null
        }), o.mode === "hidden") {
          if ((e.flags & 128) !== 0) {
            if (p = p !== null ? p.baseLanes | l : l, t !== null) {
              for (o = e.child = t.child, f = 0; o !== null; )
                f = f | o.lanes | o.childLanes, o = o.sibling;
              o = f & ~p;
            } else o = 0, e.child = null;
            return id(
              t,
              e,
              p,
              l,
              o
            );
          }
          if ((l & 536870912) !== 0)
            e.memoizedState = { baseLanes: 0, cachePool: null }, t !== null && La(
              e,
              p !== null ? p.cachePool : null
            ), p !== null ? hu(e, p) : ki(), gu(e);
          else
            return o = e.lanes = 536870912, id(
              t,
              e,
              p !== null ? p.baseLanes | l : l,
              l,
              o
            );
        } else
          p !== null ? (La(e, p.cachePool), hu(e, p), Xn(), e.memoizedState = null) : (t !== null && La(e, null), ki(), Xn());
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
      function id(t, e, l, o, f) {
        var p = Cl();
        return p = p === null ? null : {
          parent: jn ? Kt._currentValue : Kt._currentValue2,
          pool: p
        }, e.memoizedState = {
          baseLanes: l,
          cachePool: p
        }, t !== null && La(e, null), ki(), gu(e), t !== null && fn(t, e, o, !0), e.childLanes = f, null;
      }
      function Zr(t, e) {
        return e = $r(
          { mode: e.mode, children: e.children },
          t.mode
        ), e.ref = t.ref, t.child = e, e.return = t, e;
      }
      function od(t, e, l) {
        return ja(e, t.child, null, l), t = Zr(
          e,
          e.pendingProps
        ), t.flags |= 2, De(e), e.memoizedState = null, t;
      }
      function yg(t, e, l) {
        var o = e.pendingProps, f = (e.flags & 128) !== 0;
        if (e.flags &= -129, t === null) {
          if (Mt) {
            if (o.mode === "hidden")
              return t = Zr(e, o), e.lanes = 536870912, Dl(null, t);
            if (Ei(e), (t = Yt) ? (t = L0(
              t,
              $e
            ), t !== null && (e.memoizedState = {
              dehydrated: t,
              treeContext: Fn !== null ? { id: hn, overflow: gn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = rf(t), l.return = e, e.child = l, pe = e, Yt = null)) : t = null, t === null) throw bt(e);
            return e.lanes = 536870912, null;
          }
          return Zr(e, o);
        }
        var p = t.memoizedState;
        if (p !== null) {
          var w = p.dehydrated;
          if (Ei(e), f)
            if (e.flags & 256)
              e.flags &= -257, e = od(
                t,
                e,
                l
              );
            else if (e.memoizedState !== null)
              e.child = t.child, e.flags |= 128, e = null;
            else throw Error(i(558));
          else if (ne || fn(
            t,
            e,
            l,
            !1
          ), f = (l & t.childLanes) !== 0, ne || f) {
            if (o = Bt, o !== null && (w = R(o, l), w !== 0 && w !== p.retryLane))
              throw p.retryLane = w, xa(t, w), Ce(o, t, w), Ko;
            es(), e = od(
              t,
              e,
              l
            );
          } else
            t = p.treeContext, xe && (Yt = D0(w), pe = e, Mt = !0, Pn = null, $e = !1, t !== null && et(e, t)), e = Zr(e, o), e.flags |= 4096;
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
      function Ki(t, e, l, o, f) {
        return wn(e), l = zi(
          t,
          e,
          l,
          o,
          void 0,
          f
        ), o = Ti(), t !== null && !ne ? (Ci(t, e, f), zn(t, e, f)) : (Mt && o && Y(e), e.flags |= 1, fe(t, e, l, f), e.child);
      }
      function cd(t, e, l, o, f, p) {
        return wn(e), e.updateQueue = null, l = vu(
          e,
          o,
          l,
          f
        ), bu(t), o = Ti(), t !== null && !ne ? (Ci(t, e, p), zn(t, e, p)) : (Mt && o && Y(e), e.flags |= 1, fe(t, e, l, p), e.child);
      }
      function ud(t, e, l, o, f) {
        if (wn(e), e.stateNode === null) {
          var p = Wa, w = l.contextType;
          typeof w == "object" && w !== null && (p = te(w)), p = new l(o, p), e.memoizedState = p.state !== null && p.state !== void 0 ? p.state : null, p.updater = Yo, e.stateNode = p, p._reactInternals = e, p = e.stateNode, p.props = o, p.state = e.memoizedState, p.refs = {}, xi(e), w = l.contextType, p.context = typeof w == "object" && w !== null ? te(w) : Wa, p.state = e.memoizedState, w = l.getDerivedStateFromProps, typeof w == "function" && (Gi(
            e,
            l,
            w,
            o
          ), p.state = e.memoizedState), typeof l.getDerivedStateFromProps == "function" || typeof p.getSnapshotBeforeUpdate == "function" || typeof p.UNSAFE_componentWillMount != "function" && typeof p.componentWillMount != "function" || (w = p.state, typeof p.componentWillMount == "function" && p.componentWillMount(), typeof p.UNSAFE_componentWillMount == "function" && p.UNSAFE_componentWillMount(), w !== p.state && Yo.enqueueReplaceState(
            p,
            p.state,
            null
          ), Al(e, o, p, f), jl(), p.state = e.memoizedState), typeof p.componentDidMount == "function" && (e.flags |= 4194308), o = !0;
        } else if (t === null) {
          p = e.stateNode;
          var D = e.memoizedProps, I = wa(l, D);
          p.props = I;
          var tt = p.context, lt = l.contextType;
          w = Wa, typeof lt == "object" && lt !== null && (w = te(lt));
          var nt = l.getDerivedStateFromProps;
          lt = typeof nt == "function" || typeof p.getSnapshotBeforeUpdate == "function", D = e.pendingProps !== D, lt || typeof p.UNSAFE_componentWillReceiveProps != "function" && typeof p.componentWillReceiveProps != "function" || (D || tt !== w) && Pu(
            e,
            p,
            o,
            w
          ), ta = !1;
          var it = e.memoizedState;
          p.state = it, Al(e, o, p, f), jl(), tt = e.memoizedState, D || it !== tt || ta ? (typeof nt == "function" && (Gi(
            e,
            l,
            nt,
            o
          ), tt = e.memoizedState), (I = ta || Iu(
            e,
            l,
            I,
            o,
            it,
            tt,
            w
          )) ? (lt || typeof p.UNSAFE_componentWillMount != "function" && typeof p.componentWillMount != "function" || (typeof p.componentWillMount == "function" && p.componentWillMount(), typeof p.UNSAFE_componentWillMount == "function" && p.UNSAFE_componentWillMount()), typeof p.componentDidMount == "function" && (e.flags |= 4194308)) : (typeof p.componentDidMount == "function" && (e.flags |= 4194308), e.memoizedProps = o, e.memoizedState = tt), p.props = o, p.state = tt, p.context = w, o = I) : (typeof p.componentDidMount == "function" && (e.flags |= 4194308), o = !1);
        } else {
          p = e.stateNode, wi(t, e), w = e.memoizedProps, lt = wa(l, w), p.props = lt, nt = e.pendingProps, it = p.context, tt = l.contextType, I = Wa, typeof tt == "object" && tt !== null && (I = te(tt)), D = l.getDerivedStateFromProps, (tt = typeof D == "function" || typeof p.getSnapshotBeforeUpdate == "function") || typeof p.UNSAFE_componentWillReceiveProps != "function" && typeof p.componentWillReceiveProps != "function" || (w !== nt || it !== I) && Pu(
            e,
            p,
            o,
            I
          ), ta = !1, it = e.memoizedState, p.state = it, Al(e, o, p, f), jl();
          var xt = e.memoizedState;
          w !== nt || it !== xt || ta || t !== null && t.dependencies !== null && qa(t.dependencies) ? (typeof D == "function" && (Gi(
            e,
            l,
            D,
            o
          ), xt = e.memoizedState), (lt = ta || Iu(
            e,
            l,
            lt,
            o,
            it,
            xt,
            I
          ) || t !== null && t.dependencies !== null && qa(t.dependencies)) ? (tt || typeof p.UNSAFE_componentWillUpdate != "function" && typeof p.componentWillUpdate != "function" || (typeof p.componentWillUpdate == "function" && p.componentWillUpdate(o, xt, I), typeof p.UNSAFE_componentWillUpdate == "function" && p.UNSAFE_componentWillUpdate(
            o,
            xt,
            I
          )), typeof p.componentDidUpdate == "function" && (e.flags |= 4), typeof p.getSnapshotBeforeUpdate == "function" && (e.flags |= 1024)) : (typeof p.componentDidUpdate != "function" || w === t.memoizedProps && it === t.memoizedState || (e.flags |= 4), typeof p.getSnapshotBeforeUpdate != "function" || w === t.memoizedProps && it === t.memoizedState || (e.flags |= 1024), e.memoizedProps = o, e.memoizedState = xt), p.props = o, p.state = xt, p.context = I, o = lt) : (typeof p.componentDidUpdate != "function" || w === t.memoizedProps && it === t.memoizedState || (e.flags |= 4), typeof p.getSnapshotBeforeUpdate != "function" || w === t.memoizedProps && it === t.memoizedState || (e.flags |= 1024), o = !1);
        }
        return p = o, Jr(t, e), o = (e.flags & 128) !== 0, p || o ? (p = e.stateNode, l = o && typeof l.getDerivedStateFromError != "function" ? null : p.render(), e.flags |= 1, t !== null && o ? (e.child = ja(
          e,
          t.child,
          null,
          f
        ), e.child = ja(
          e,
          null,
          l,
          f
        )) : fe(t, e, l, f), e.memoizedState = p.state, t = e.child) : t = zn(
          t,
          e,
          f
        ), t;
      }
      function dd(t, e, l, o) {
        return ze(), e.flags |= 256, fe(t, e, l, o), e.child;
      }
      function Vi(t) {
        return { baseLanes: t, cachePool: Rr() };
      }
      function Qi(t, e, l) {
        return t = t !== null ? t.childLanes & ~l : 0, e && (t |= Ke), t;
      }
      function fd(t, e, l) {
        var o = e.pendingProps, f = !1, p = (e.flags & 128) !== 0, w;
        if ((w = p) || (w = t !== null && t.memoizedState === null ? !1 : (It.current & 2) !== 0), w && (f = !0, e.flags &= -129), w = (e.flags & 32) !== 0, e.flags &= -33, t === null) {
          if (Mt) {
            if (f ? Qn(e) : Xn(), (t = Yt) ? (t = G0(
              t,
              $e
            ), t !== null && (e.memoizedState = {
              dehydrated: t,
              treeContext: Fn !== null ? { id: hn, overflow: gn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = rf(t), l.return = e, e.child = l, pe = e, Yt = null)) : t = null, t === null) throw bt(e);
            return zo(t) ? e.lanes = 32 : e.lanes = 536870912, null;
          }
          var D = o.children;
          return o = o.fallback, f ? (Xn(), f = e.mode, D = $r(
            { mode: "hidden", children: D },
            f
          ), o = Sa(
            o,
            f,
            l,
            null
          ), D.return = e, o.return = e, D.sibling = o, e.child = D, o = e.child, o.memoizedState = Vi(l), o.childLanes = Qi(
            t,
            w,
            l
          ), e.memoizedState = Vo, Dl(null, o)) : (Qn(e), Xi(e, D));
        }
        var I = t.memoizedState;
        if (I !== null && (D = I.dehydrated, D !== null)) {
          if (p)
            e.flags & 256 ? (Qn(e), e.flags &= -257, e = Zi(
              t,
              e,
              l
            )) : e.memoizedState !== null ? (Xn(), e.child = t.child, e.flags |= 128, e = null) : (Xn(), D = o.fallback, f = e.mode, o = $r(
              { mode: "visible", children: o.children },
              f
            ), D = Sa(
              D,
              f,
              l,
              null
            ), D.flags |= 2, o.return = e, D.return = e, o.sibling = D, e.child = o, ja(
              e,
              t.child,
              null,
              l
            ), o = e.child, o.memoizedState = Vi(l), o.childLanes = Qi(
              t,
              w,
              l
            ), e.memoizedState = Vo, e = Dl(null, o));
          else if (Qn(e), zo(D))
            w = T0(D).digest, o = Error(i(419)), o.stack = "", o.digest = w, ga({ value: o, source: null, stack: null }), e = Zi(
              t,
              e,
              l
            );
          else if (ne || fn(
            t,
            e,
            l,
            !1
          ), w = (l & t.childLanes) !== 0, ne || w) {
            if (w = Bt, w !== null && (o = R(
              w,
              l
            ), o !== 0 && o !== I.retryLane))
              throw I.retryLane = o, xa(t, o), Ce(w, t, o), Ko;
            No(D) || es(), e = Zi(
              t,
              e,
              l
            );
          } else
            No(D) ? (e.flags |= 192, e.child = t.child, e = null) : (t = I.treeContext, xe && (Yt = B0(
              D
            ), pe = e, Mt = !0, Pn = null, $e = !1, t !== null && et(e, t)), e = Xi(
              e,
              o.children
            ), e.flags |= 4096);
          return e;
        }
        return f ? (Xn(), D = o.fallback, f = e.mode, I = t.child, p = I.sibling, o = Mn(I, {
          mode: "hidden",
          children: o.children
        }), o.subtreeFlags = I.subtreeFlags & 65011712, p !== null ? D = Mn(
          p,
          D
        ) : (D = Sa(
          D,
          f,
          l,
          null
        ), D.flags |= 2), D.return = e, o.return = e, o.sibling = D, e.child = o, Dl(null, o), o = e.child, D = t.child.memoizedState, D === null ? D = Vi(l) : (f = D.cachePool, f !== null ? (I = jn ? Kt._currentValue : Kt._currentValue2, f = f.parent !== I ? { parent: I, pool: I } : f) : f = Rr(), D = {
          baseLanes: D.baseLanes | l,
          cachePool: f
        }), o.memoizedState = D, o.childLanes = Qi(
          t,
          w,
          l
        ), e.memoizedState = Vo, Dl(t.child, o)) : (Qn(e), l = t.child, t = l.sibling, l = Mn(l, {
          mode: "visible",
          children: o.children
        }), l.return = e, l.sibling = null, t !== null && (w = e.deletions, w === null ? (e.deletions = [t], e.flags |= 16) : w.push(t)), e.child = l, e.memoizedState = null, l);
      }
      function Xi(t, e) {
        return e = $r(
          { mode: "visible", children: e },
          t.mode
        ), e.return = t, t.child = e;
      }
      function $r(t, e) {
        return t = r(22, t, null, e), t.lanes = 0, t;
      }
      function Zi(t, e, l) {
        return ja(e, t.child, null, l), t = Xi(
          e,
          e.pendingProps.children
        ), t.flags |= 2, e.memoizedState = null, t;
      }
      function md(t, e, l) {
        t.lanes |= e;
        var o = t.alternate;
        o !== null && (o.lanes |= e), qt(t.return, e, l);
      }
      function Ji(t, e, l, o, f, p) {
        var w = t.memoizedState;
        w === null ? t.memoizedState = {
          isBackwards: e,
          rendering: null,
          renderingStartTime: 0,
          last: o,
          tail: l,
          tailMode: f,
          treeForkCount: p
        } : (w.isBackwards = e, w.rendering = null, w.renderingStartTime = 0, w.last = o, w.tail = l, w.tailMode = f, w.treeForkCount = p);
      }
      function pd(t, e, l) {
        var o = e.pendingProps, f = o.revealOrder, p = o.tail;
        o = o.children;
        var w = It.current, D = (w & 2) !== 0;
        if (D ? (w = w & 1 | 2, e.flags |= 128) : w &= 1, k(It, w), fe(t, e, o, l), o = Mt ? Xl : 0, !D && t !== null && (t.flags & 128) !== 0)
          t: for (t = e.child; t !== null; ) {
            if (t.tag === 13)
              t.memoizedState !== null && md(t, l, e);
            else if (t.tag === 19)
              md(t, l, e);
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
            l = f, l === null ? (f = e.child, e.child = null) : (f = l.sibling, l.sibling = null), Ji(
              e,
              !1,
              f,
              l,
              p,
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
            Ji(
              e,
              !0,
              l,
              null,
              p,
              o
            );
            break;
          case "together":
            Ji(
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
      function $i(t, e) {
        return (t.lanes & e) !== 0 ? !0 : (t = t.dependencies, !!(t !== null && qa(t)));
      }
      function xg(t, e, l) {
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
              return e.flags |= 128, Ei(e), null;
            break;
          case 13:
            var o = e.memoizedState;
            if (o !== null)
              return o.dehydrated !== null ? (Qn(e), e.flags |= 128, null) : (l & e.child.childLanes) !== 0 ? fd(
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
                return pd(
                  t,
                  e,
                  l
                );
              e.flags |= 128;
            }
            if (f = e.memoizedState, f !== null && (f.rendering = null, f.tail = null, f.lastEffect = null), k(It, It.current), o) break;
            return null;
          case 22:
            return e.lanes = 0, sd(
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
      function hd(t, e, l) {
        if (t !== null)
          if (t.memoizedProps !== e.pendingProps)
            ne = !0;
          else {
            if (!$i(t, l) && (e.flags & 128) === 0)
              return ne = !1, xg(
                t,
                e,
                l
              );
            ne = (t.flags & 131072) !== 0;
          }
        else
          ne = !1, Mt && (e.flags & 1048576) !== 0 && E(e, Xl, e.index);
        switch (e.lanes = 0, e.tag) {
          case 16:
            t: {
              var o = e.pendingProps;
              if (t = vt(e.elementType), e.type = t, typeof t == "function")
                mo(t) ? (o = wa(t, o), e.tag = 1, e = ud(
                  null,
                  e,
                  t,
                  o,
                  l
                )) : (e.tag = 0, e = Ki(
                  null,
                  e,
                  t,
                  o,
                  l
                ));
              else {
                if (t != null) {
                  var f = t.$$typeof;
                  if (f === yo) {
                    e.tag = 11, e = ad(
                      null,
                      e,
                      t,
                      o,
                      l
                    );
                    break t;
                  } else if (f === _o) {
                    e.tag = 14, e = ld(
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
            return Ki(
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
            ), ud(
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
              var p = e.pendingProps;
              f = e.memoizedState, o = f.element, wi(t, e), Al(e, p, null, l);
              var w = e.memoizedState;
              if (p = w.cache, dn(e, Kt, p), p !== f.cache && zl(
                e,
                [Kt],
                l,
                !0
              ), jl(), p = w.element, xe && f.isDehydrated)
                if (f = {
                  element: p,
                  isDehydrated: !1,
                  cache: w.cache
                }, e.updateQueue.baseState = f, e.memoizedState = f, e.flags & 256) {
                  e = dd(
                    t,
                    e,
                    p,
                    l
                  );
                  break t;
                } else if (p !== o) {
                  o = W(
                    Error(i(424)),
                    e
                  ), ga(o), e = dd(
                    t,
                    e,
                    p,
                    l
                  );
                  break t;
                } else
                  for (xe && (Yt = R0(
                    e.stateNode.containerInfo
                  ), pe = e, Mt = !0, Pn = null, $e = !0), l = Kf(
                    e,
                    null,
                    p,
                    l
                  ), e.child = l; l; )
                    l.flags = l.flags & -3 | 4096, l = l.sibling;
              else {
                if (ze(), p === o) {
                  e = zn(
                    t,
                    e,
                    l
                  );
                  break t;
                }
                fe(t, e, p, l);
              }
              e = e.child;
            }
            return e;
          case 26:
            if (ln)
              return Jr(t, e), t === null ? (l = Cf(
                e.type,
                null,
                e.pendingProps,
                null
              )) ? e.memoizedState = l : Mt || (e.stateNode = ib(
                e.type,
                e.pendingProps,
                In.current,
                e
              )) : e.memoizedState = Cf(
                e.type,
                t.memoizedProps,
                e.pendingProps,
                t.memoizedState
              ), null;
          case 27:
            if (re)
              return kt(e), t === null && re && Mt && (o = e.stateNode = Df(
                e.type,
                e.pendingProps,
                In.current,
                me.current,
                !1
              ), pe = e, $e = !0, Yt = H0(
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
            return t === null && Mt && (lb(
              e.type,
              e.pendingProps,
              me.current
            ), (f = o = Yt) && (o = U0(
              o,
              e.type,
              e.pendingProps,
              $e
            ), o !== null ? (e.stateNode = o, pe = e, Yt = O0(o), $e = !1, f = !0) : f = !1), f || bt(e)), kt(e), f = e.type, p = e.pendingProps, w = t !== null ? t.memoizedProps : null, o = p.children, ss(f, p) ? o = null : w !== null && ss(f, w) && (e.flags |= 32), e.memoizedState !== null && (f = zi(
              t,
              e,
              fg,
              null,
              null,
              l
            ), jn ? Na._currentValue = f : Na._currentValue2 = f), Jr(t, e), fe(t, e, o, l), e.child;
          case 6:
            return t === null && Mt && (rb(
              e.pendingProps,
              me.current
            ), (t = l = Yt) && (l = q0(
              l,
              e.pendingProps,
              $e
            ), l !== null ? (e.stateNode = l, pe = e, Yt = null, t = !0) : t = !1), t || bt(e)), null;
          case 13:
            return fd(t, e, l);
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
            return ad(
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
            return f = e.type._context, o = e.pendingProps.children, wn(e), f = te(f), o = o(f), e.flags |= 1, fe(t, e, o, l), e.child;
          case 14:
            return ld(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 15:
            return rd(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 19:
            return pd(
              t,
              e,
              l
            );
          case 31:
            return yg(t, e, l);
          case 22:
            return sd(
              t,
              e,
              l,
              e.pendingProps
            );
          case 24:
            return wn(e), o = te(Kt), t === null ? (f = Cl(), f === null && (f = Bt, p = _n(), f.pooledCache = p, p.refCount++, p !== null && (f.pooledCacheLanes |= l), f = p), e.memoizedState = {
              parent: o,
              cache: f
            }, xi(e), dn(e, Kt, f)) : ((t.lanes & l) !== 0 && (wi(t, e), Al(e, null, null, l), jl()), f = t.memoizedState, p = e.memoizedState, f.parent !== o ? (f = { parent: o, cache: o }, e.memoizedState = f, e.lanes === 0 && (e.memoizedState = e.updateQueue.baseState = f), dn(e, Kt, o)) : (o = p.cache, dn(e, Kt, o), o !== f.cache && zl(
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
      function gd(t, e) {
        if (t !== null && t.child === e.child) return !1;
        if ((e.flags & 16) !== 0) return !0;
        for (t = e.child; t !== null; ) {
          if ((t.flags & 8218) !== 0 || (t.subtreeFlags & 8218) !== 0)
            return !0;
          t = t.sibling;
        }
        return !1;
      }
      function Wi(t, e, l, o) {
        if (ye)
          for (l = e.child; l !== null; ) {
            if (l.tag === 5 || l.tag === 6)
              So(t, l.stateNode);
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
        else if (pn)
          for (var f = e.child; f !== null; ) {
            if (f.tag === 5) {
              var p = f.stateNode;
              l && o && (p = Sf(
                p,
                f.type,
                f.memoizedProps
              )), So(t, p);
            } else if (f.tag === 6)
              p = f.stateNode, l && o && (p = Ef(
                p,
                f.memoizedProps
              )), So(t, p);
            else if (f.tag !== 4) {
              if (f.tag === 22 && f.memoizedState !== null)
                p = f.child, p !== null && (p.return = f), Wi(t, f, !0, !0);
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
      function bd(t, e, l, o) {
        var f = !1;
        if (pn)
          for (var p = e.child; p !== null; ) {
            if (p.tag === 5) {
              var w = p.stateNode;
              l && o && (w = Sf(
                w,
                p.type,
                p.memoizedProps
              )), _f(t, w);
            } else if (p.tag === 6)
              w = p.stateNode, l && o && (w = Ef(
                w,
                p.memoizedProps
              )), _f(t, w);
            else if (p.tag !== 4) {
              if (p.tag === 22 && p.memoizedState !== null)
                f = p.child, f !== null && (f.return = p), bd(t, p, !0, !0), f = !0;
              else if (p.child !== null) {
                p.child.return = p, p = p.child;
                continue;
              }
            }
            if (p === e) break;
            for (; p.sibling === null; ) {
              if (p.return === null || p.return === e)
                return f;
              p = p.return;
            }
            p.sibling.return = p.return, p = p.sibling;
          }
        return f;
      }
      function vd(t, e) {
        if (pn && gd(t, e)) {
          t = e.stateNode;
          var l = t.containerInfo, o = wf();
          bd(o, e, !1, !1), t.pendingChildren = o, en(e), z0(l, o);
        }
      }
      function Fi(t, e, l, o) {
        if (ye)
          t.memoizedProps !== o && en(e);
        else if (pn) {
          var f = t.stateNode, p = t.memoizedProps;
          if ((t = gd(t, e)) || p !== o) {
            var w = me.current;
            p = N0(
              f,
              l,
              p,
              o,
              !t,
              null
            ), p === f ? e.stateNode = f : (Wr(e), gf(
              p,
              l,
              o,
              w
            ) && en(e), e.stateNode = p, t && Wi(p, e, !1, !1));
          } else e.stateNode = f;
        }
      }
      function Ii(t, e, l, o, f) {
        if ((t.mode & 32) !== 0 && (l === null ? Pg(e, o) : t0(e, l, o))) {
          if (t.flags |= 16777216, (f & 335544128) === f || Eo(e, o))
            if (vf(t.stateNode, e, o))
              t.flags |= 8192;
            else if (Vd()) t.flags |= 8192;
            else
              throw Ma = bs, Uo;
        } else t.flags &= -16777217;
      }
      function yd(t, e) {
        if (cb(e)) {
          if (t.flags |= 16777216, !Rf(e))
            if (Vd()) t.flags |= 8192;
            else
              throw Ma = bs, Uo;
        } else t.flags &= -16777217;
      }
      function Fr(t, e) {
        e !== null && (t.flags |= 4), t.flags & 16384 && (e = t.tag !== 22 ? K() : 536870912, t.lanes |= e, ul |= e);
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
      function wg(t, e, l) {
        var o = e.pendingProps;
        switch (P(e), e.tag) {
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
            return l = e.stateNode, o = null, t !== null && (o = t.memoizedState.cache), e.memoizedState.cache !== o && (e.flags |= 2048), Pe(Kt), ft(), l.pendingContext && (l.context = l.pendingContext, l.pendingContext = null), (t === null || t.child === null) && (Ne(e) ? en(e) : t === null || t.memoizedState.isDehydrated && (e.flags & 256) === 0 || (e.flags |= 1024, Oe())), vd(t, e), Ht(e), null;
          case 26:
            if (ln) {
              var f = e.type, p = e.memoizedState;
              return t === null ? (en(e), p !== null ? (Ht(e), yd(
                e,
                p
              )) : (Ht(e), Ii(
                e,
                f,
                null,
                o,
                l
              ))) : p ? p !== t.memoizedState ? (en(e), Ht(e), yd(
                e,
                p
              )) : (Ht(e), e.flags &= -16777217) : (p = t.memoizedProps, ye ? p !== o && en(e) : Fi(
                t,
                e,
                f,
                o
              ), Ht(e), Ii(
                e,
                f,
                p,
                o,
                l
              )), null;
            }
          case 27:
            if (re) {
              if (Wt(e), l = In.current, f = e.type, t !== null && e.stateNode != null)
                ye ? t.memoizedProps !== o && en(e) : Fi(t, e, f, o);
              else {
                if (!o) {
                  if (e.stateNode === null)
                    throw Error(i(166));
                  return Ht(e), null;
                }
                t = me.current, Ne(e) ? cn(e, t) : (t = Df(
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
              Fi(t, e, f, o);
            else {
              if (!o) {
                if (e.stateNode === null)
                  throw Error(i(166));
                return Ht(e), null;
              }
              if (p = me.current, Ne(e))
                cn(e, p), I0(
                  e.stateNode,
                  f,
                  o,
                  p
                ) && (e.flags |= 64);
              else {
                var w = Qg(
                  f,
                  o,
                  In.current,
                  p,
                  e
                );
                Wr(e), Wi(w, e, !1, !1), e.stateNode = w, gf(
                  w,
                  f,
                  o,
                  p
                ) && en(e);
              }
            }
            return Ht(e), Ii(
              e,
              e.type,
              t === null ? null : t.memoizedProps,
              e.pendingProps,
              l
            ), null;
          case 6:
            if (t && e.stateNode != null)
              l = t.memoizedProps, ye ? l !== o && en(e) : pn && (l !== o ? (t = In.current, l = me.current, Wr(e), e.stateNode = bf(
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
                K0(
                  t,
                  l,
                  e,
                  o
                ) || bt(e, !0);
              } else
                Wr(e), e.stateNode = bf(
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
                  V0(t, e);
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
                  Q0(f, e);
                } else
                  ze(), (e.flags & 128) === 0 && (e.memoizedState = null), e.flags |= 4;
                Ht(e), f = !1;
              } else
                f = Oe(), t !== null && t.memoizedState !== null && (t.memoizedState.hydrationErrors = f), f = !0;
              if (!f)
                return e.flags & 256 ? (De(e), e) : (De(e), null);
            }
            return De(e), (e.flags & 128) !== 0 ? (e.lanes = l, e) : (l = o !== null, t = t !== null && t.memoizedState !== null, l && (o = e.child, f = null, o.alternate !== null && o.alternate.memoizedState !== null && o.alternate.memoizedState.cachePool !== null && (f = o.alternate.memoizedState.cachePool.pool), p = null, o.memoizedState !== null && o.memoizedState.cachePool !== null && (p = o.memoizedState.cachePool.pool), p !== f && (o.flags |= 2048)), l !== t && l && (e.child.flags |= 8192), Fr(e, e.updateQueue), Ht(e), null);
          case 4:
            return ft(), vd(t, e), t === null && $g(e.stateNode.containerInfo), Ht(e), null;
          case 10:
            return Pe(e.type), Ht(e), null;
          case 19:
            if (y(It), o = e.memoizedState, o === null) return Ht(e), null;
            if (f = (e.flags & 128) !== 0, p = o.rendering, p === null)
              if (f) Bl(o, !1);
              else {
                if ($t !== 0 || t !== null && (t.flags & 128) !== 0)
                  for (t = e.child; t !== null; ) {
                    if (p = qr(t), p !== null) {
                      for (e.flags |= 128, Bl(o, !1), t = p.updateQueue, e.updateQueue = t, Fr(e, t), e.subtreeFlags = 0, t = l, l = e.child; l !== null; )
                        lf(l, t), l = l.sibling;
                      return k(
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
                if (t = qr(p), t !== null) {
                  if (e.flags |= 128, f = !0, t = t.updateQueue, e.updateQueue = t, Fr(e, t), Bl(o, !0), o.tail === null && o.tailMode === "hidden" && !p.alternate && !Mt)
                    return Ht(e), null;
                } else
                  2 * Me() - o.renderingStartTime > tr && l !== 536870912 && (e.flags |= 128, f = !0, Bl(o, !1), e.lanes = 4194304);
              o.isBackwards ? (p.sibling = e.child, e.child = p) : (t = o.last, t !== null ? t.sibling = p : e.child = p, o.last = p);
            }
            return o.tail !== null ? (t = o.tail, o.rendering = t, o.tail = t.sibling, o.renderingStartTime = Me(), t.sibling = null, l = It.current, k(
              It,
              f ? l & 1 | 2 : l & 1
            ), Mt && X(e, o.treeForkCount), t) : (Ht(e), null);
          case 22:
          case 23:
            return De(e), Si(), o = e.memoizedState !== null, t !== null ? t.memoizedState !== null !== o && (e.flags |= 8192) : o && (e.flags |= 8192), o ? (l & 536870912) !== 0 && (e.flags & 128) === 0 && (Ht(e), e.subtreeFlags & 6 && (e.flags |= 8192)) : Ht(e), l = e.updateQueue, l !== null && Fr(e, l.retryQueue), l = null, t !== null && t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), o = null, e.memoizedState !== null && e.memoizedState.cachePool !== null && (o = e.memoizedState.cachePool.pool), o !== l && (e.flags |= 2048), t !== null && y(Ca), null;
          case 24:
            return l = null, t !== null && (l = t.memoizedState.cache), e.memoizedState.cache !== l && (e.flags |= 2048), Pe(Kt), Ht(e), null;
          case 25:
            return null;
          case 30:
            return null;
        }
        throw Error(i(156, e.tag));
      }
      function _g(t, e) {
        switch (P(e), e.tag) {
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
            return y(It), null;
          case 4:
            return ft(), null;
          case 10:
            return Pe(e.type), null;
          case 22:
          case 23:
            return De(e), Si(), t !== null && y(Ca), t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 24:
            return Pe(Kt), null;
          case 25:
            return null;
          default:
            return null;
        }
      }
      function xd(t, e) {
        switch (P(e), e.tag) {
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
            y(It);
            break;
          case 10:
            Pe(e.type);
            break;
          case 22:
          case 23:
            De(e), Si(), t !== null && y(Ca);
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
                var p = l.create, w = l.inst;
                o = p(), w.destroy = o;
              }
              l = l.next;
            } while (l !== f);
          }
        } catch (D) {
          jt(e, e.return, D);
        }
      }
      function Zn(t, e, l) {
        try {
          var o = e.updateQueue, f = o !== null ? o.lastEffect : null;
          if (f !== null) {
            var p = f.next;
            o = p;
            do {
              if ((o.tag & t) === t) {
                var w = o.inst, D = w.destroy;
                if (D !== void 0) {
                  w.destroy = void 0, f = e;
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
          jt(e, e.return, lt);
        }
      }
      function wd(t) {
        var e = t.updateQueue;
        if (e !== null) {
          var l = t.stateNode;
          try {
            pu(e, l);
          } catch (o) {
            jt(t, t.return, o);
          }
        }
      }
      function _d(t, e, l) {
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
      function kd(t) {
        var e = t.type, l = t.memoizedProps, o = t.stateNode;
        try {
          h0(o, e, l, t);
        } catch (f) {
          jt(t, t.return, f);
        }
      }
      function Pi(t, e, l) {
        try {
          g0(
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
      function Sd(t) {
        return t.tag === 5 || t.tag === 3 || (ln ? t.tag === 26 : !1) || (re ? t.tag === 27 && Ja(t.type) : !1) || t.tag === 4;
      }
      function to(t) {
        t: for (; ; ) {
          for (; t.sibling === null; ) {
            if (t.return === null || Sd(t.return)) return null;
            t = t.return;
          }
          for (t.sibling.return = t.return, t = t.sibling; t.tag !== 5 && t.tag !== 6 && t.tag !== 18; ) {
            if (re && t.tag === 27 && Ja(t.type) || t.flags & 2 || t.child === null || t.tag === 4) continue t;
            t.child.return = t, t = t.child;
          }
          if (!(t.flags & 2)) return t.stateNode;
        }
      }
      function eo(t, e, l) {
        var o = t.tag;
        if (o === 5 || o === 6)
          t = t.stateNode, e ? v0(l, t, e) : m0(l, t);
        else if (o !== 4 && (re && o === 27 && Ja(t.type) && (l = t.stateNode, e = null), t = t.child, t !== null))
          for (eo(t, e, l), t = t.sibling; t !== null; )
            eo(t, e, l), t = t.sibling;
      }
      function Ir(t, e, l) {
        var o = t.tag;
        if (o === 5 || o === 6)
          t = t.stateNode, e ? b0(l, t, e) : f0(l, t);
        else if (o !== 4 && (re && o === 27 && Ja(t.type) && (l = t.stateNode), t = t.child, t !== null))
          for (Ir(t, e, l), t = t.sibling; t !== null; )
            Ir(t, e, l), t = t.sibling;
      }
      function Ed(t, e, l) {
        t = t.containerInfo;
        try {
          kf(t, l);
        } catch (o) {
          jt(e, e.return, o);
        }
      }
      function Nd(t) {
        var e = t.stateNode, l = t.memoizedProps;
        try {
          db(
            t.type,
            l,
            e,
            t
          );
        } catch (o) {
          jt(t, t.return, o);
        }
      }
      function kg(t, e) {
        for (Kg(t.containerInfo), ue = e; ue !== null; )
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
                    var p = o.stateNode;
                    try {
                      var w = wa(
                        o.type,
                        f
                      );
                      e = p.getSnapshotBeforeUpdate(
                        w,
                        l
                      ), p.__reactInternalSnapshotBeforeUpdate = e;
                    } catch (D) {
                      jt(o, o.return, D);
                    }
                  }
                  break;
                case 3:
                  (e & 1024) !== 0 && ye && E0(t.stateNode.containerInfo);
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
      function zd(t, e, l) {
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
                } catch (w) {
                  jt(l, l.return, w);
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
                } catch (w) {
                  jt(
                    l,
                    l.return,
                    w
                  );
                }
              }
            o & 64 && wd(l), o & 512 && Ul(l, l.return);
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
                pu(o, t);
              } catch (w) {
                jt(l, l.return, w);
              }
            }
            break;
          case 27:
            re && e === null && o & 4 && Nd(l);
          case 26:
          case 5:
            if (Tn(t, l), e === null) {
              if (o & 4) kd(l);
              else if (o & 64) {
                t = l.type, e = l.memoizedProps, f = l.stateNode;
                try {
                  J0(
                    f,
                    t,
                    e,
                    l
                  );
                } catch (w) {
                  jt(l, l.return, w);
                }
              }
            }
            o & 512 && Ul(l, l.return);
            break;
          case 12:
            Tn(t, l);
            break;
          case 31:
            Tn(t, l), o & 4 && Cd(t, l);
            break;
          case 13:
            Tn(t, l), o & 4 && Md(t, l), o & 64 && (o = l.memoizedState, o !== null && (o = o.dehydrated, o !== null && (l = Mg.bind(
              null,
              l
            ), C0(o, l))));
            break;
          case 22:
            if (o = l.memoizedState !== null || Dn, !o) {
              e = e !== null && e.memoizedState !== null || ae, f = Dn;
              var p = ae;
              Dn = o, (ae = e) && !p ? Cn(
                t,
                l,
                (l.subtreeFlags & 8772) !== 0
              ) : Tn(t, l), Dn = f, ae = p;
            }
            break;
          case 30:
            break;
          default:
            Tn(t, l);
        }
      }
      function Td(t) {
        var e = t.alternate;
        e !== null && (t.alternate = null, Td(e)), t.child = null, t.deletions = null, t.sibling = null, t.tag === 5 && (e = t.stateNode, e !== null && Ig(e)), t.stateNode = null, t.return = null, t.dependencies = null, t.memoizedProps = null, t.memoizedState = null, t.pendingProps = null, t.stateNode = null, t.updateQueue = null;
      }
      function nn(t, e, l) {
        for (l = l.child; l !== null; )
          no(
            t,
            e,
            l
          ), l = l.sibling;
      }
      function no(t, e, l) {
        if (qe && typeof qe.onCommitFiberUnmount == "function")
          try {
            qe.onCommitFiberUnmount(Ql, l);
          } catch {
          }
        switch (l.tag) {
          case 26:
            if (ln) {
              ae || mn(l, e), nn(
                t,
                e,
                l
              ), l.memoizedState ? jf(l.memoizedState) : l.stateNode && Of(l.stateNode);
              break;
            }
          case 27:
            if (re) {
              ae || mn(l, e);
              var o = le, f = je;
              Ja(l.type) && (le = l.stateNode, je = !1), nn(
                t,
                e,
                l
              ), Bf(l.stateNode), le = o, je = f;
              break;
            }
          case 5:
            ae || mn(l, e);
          case 6:
            if (ye) {
              if (o = le, f = je, le = null, nn(
                t,
                e,
                l
              ), le = o, je = f, le !== null)
                if (je)
                  try {
                    x0(le, l.stateNode);
                  } catch (p) {
                    jt(
                      l,
                      e,
                      p
                    );
                  }
                else
                  try {
                    y0(le, l.stateNode);
                  } catch (p) {
                    jt(
                      l,
                      e,
                      p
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
            ye && le !== null && (je ? eb(
              le,
              l.stateNode
            ) : tb(le, l.stateNode));
            break;
          case 4:
            ye ? (o = le, f = je, le = l.stateNode.containerInfo, je = !0, nn(
              t,
              e,
              l
            ), le = o, je = f) : (pn && Ed(
              l.stateNode,
              l,
              wf()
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
            Zn(2, l, e), ae || Zn(4, l, e), nn(
              t,
              e,
              l
            );
            break;
          case 1:
            ae || (mn(l, e), o = l.stateNode, typeof o.componentWillUnmount == "function" && _d(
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
            ae = (o = ae) || l.memoizedState !== null, nn(
              t,
              e,
              l
            ), ae = o;
            break;
          default:
            nn(
              t,
              e,
              l
            );
        }
      }
      function Cd(t, e) {
        if (xe && e.memoizedState === null && (t = e.alternate, t !== null && (t = t.memoizedState, t !== null))) {
          t = t.dehydrated;
          try {
            W0(t);
          } catch (l) {
            jt(e, e.return, l);
          }
        }
      }
      function Md(t, e) {
        if (xe && e.memoizedState === null && (t = e.alternate, t !== null && (t = t.memoizedState, t !== null && (t = t.dehydrated, t !== null))))
          try {
            F0(t);
          } catch (l) {
            jt(e, e.return, l);
          }
      }
      function Sg(t) {
        switch (t.tag) {
          case 31:
          case 13:
          case 19:
            var e = t.stateNode;
            return e === null && (e = t.stateNode = new Xf()), e;
          case 22:
            return t = t.stateNode, e = t._retryCache, e === null && (e = t._retryCache = new Xf()), e;
          default:
            throw Error(i(435, t.tag));
        }
      }
      function Pr(t, e) {
        var l = Sg(t);
        e.forEach(function(o) {
          if (!l.has(o)) {
            l.add(o);
            var f = jg.bind(null, t, o);
            o.then(f, f);
          }
        });
      }
      function ve(t, e) {
        var l = e.deletions;
        if (l !== null)
          for (var o = 0; o < l.length; o++) {
            var f = l[o], p = t, w = e;
            if (ye) {
              var D = w;
              t: for (; D !== null; ) {
                switch (D.tag) {
                  case 27:
                    if (re) {
                      if (Ja(D.type)) {
                        le = D.stateNode, je = !1;
                        break t;
                      }
                      break;
                    }
                  case 5:
                    le = D.stateNode, je = !1;
                    break t;
                  case 3:
                  case 4:
                    le = D.stateNode.containerInfo, je = !0;
                    break t;
                }
                D = D.return;
              }
              if (le === null) throw Error(i(160));
              no(p, w, f), le = null, je = !1;
            } else no(p, w, f);
            p = f.alternate, p !== null && (p.return = null), f.return = null;
          }
        if (e.subtreeFlags & 13886)
          for (e = e.child; e !== null; )
            jd(e, t), e = e.sibling;
      }
      function jd(t, e) {
        var l = t.alternate, o = t.flags;
        switch (t.tag) {
          case 0:
          case 11:
          case 14:
          case 15:
            ve(e, t), ke(t), o & 4 && (Zn(3, t, t.return), Hl(3, t), Zn(5, t, t.return));
            break;
          case 1:
            ve(e, t), ke(t), o & 512 && (ae || l === null || mn(l, l.return)), o & 64 && Dn && (t = t.updateQueue, t !== null && (o = t.callbacks, o !== null && (l = t.shared.hiddenCallbacks, t.shared.hiddenCallbacks = l === null ? o : l.concat(o))));
            break;
          case 26:
            if (ln) {
              var f = rn;
              if (ve(e, t), ke(t), o & 512 && (ae || l === null || mn(l, l.return)), o & 4) {
                o = l !== null ? l.memoizedState : null;
                var p = t.memoizedState;
                l === null ? p === null ? t.stateNode === null ? t.stateNode = sb(
                  f,
                  t.type,
                  t.memoizedProps,
                  t
                ) : Af(
                  f,
                  t.type,
                  t.stateNode
                ) : t.stateNode = Mf(
                  f,
                  p,
                  t.memoizedProps
                ) : o !== p ? (o === null ? l.stateNode !== null && Of(l.stateNode) : jf(o), p === null ? Af(
                  f,
                  t.type,
                  t.stateNode
                ) : Mf(
                  f,
                  p,
                  t.memoizedProps
                )) : p === null && t.stateNode !== null && Pi(
                  t,
                  t.memoizedProps,
                  l.memoizedProps
                );
              }
              break;
            }
          case 27:
            if (re) {
              ve(e, t), ke(t), o & 512 && (ae || l === null || mn(l, l.return)), l !== null && o & 4 && Pi(
                t,
                t.memoizedProps,
                l.memoizedProps
              );
              break;
            }
          case 5:
            if (ve(e, t), ke(t), o & 512 && (ae || l === null || mn(l, l.return)), ye) {
              if (t.flags & 32) {
                f = t.stateNode;
                try {
                  xf(f);
                } catch (nt) {
                  jt(t, t.return, nt);
                }
              }
              o & 4 && t.stateNode != null && (f = t.memoizedProps, Pi(
                t,
                f,
                l !== null ? l.memoizedProps : f
              )), o & 1024 && (Qo = !0);
            } else
              pn && t.alternate !== null && (t.alternate.stateNode = t.stateNode);
            break;
          case 6:
            if (ve(e, t), ke(t), o & 4 && ye) {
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
            if (ln ? (ob(), f = rn, rn = To(e.containerInfo), ve(e, t), rn = f) : ve(e, t), ke(t), o & 4) {
              if (ye && xe && l !== null && l.memoizedState.isDehydrated)
                try {
                  $0(e.containerInfo);
                } catch (nt) {
                  jt(t, t.return, nt);
                }
              if (pn) {
                o = e.containerInfo, l = e.pendingChildren;
                try {
                  kf(o, l);
                } catch (nt) {
                  jt(t, t.return, nt);
                }
              }
            }
            Qo && (Qo = !1, Ad(t));
            break;
          case 4:
            ln ? (l = rn, rn = To(
              t.stateNode.containerInfo
            ), ve(e, t), ke(t), rn = l) : (ve(e, t), ke(t)), o & 4 && pn && Ed(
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
            var w = l !== null && l.memoizedState !== null, D = Dn, I = ae;
            if (Dn = D || f, ae = I || w, ve(e, t), ae = I, Dn = D, ke(t), o & 8192 && (e = t.stateNode, e._visibility = f ? e._visibility & -2 : e._visibility | 1, f && (l === null || w || Dn || ae || _a(t)), ye)) {
              t: if (l = null, ye)
                for (e = t; ; ) {
                  if (e.tag === 5 || ln && e.tag === 26) {
                    if (l === null) {
                      w = l = e;
                      try {
                        p = w.stateNode, f ? w0(p) : k0(
                          w.stateNode,
                          w.memoizedProps
                        );
                      } catch (nt) {
                        jt(w, w.return, nt);
                      }
                    }
                  } else if (e.tag === 6) {
                    if (l === null) {
                      w = e;
                      try {
                        var tt = w.stateNode;
                        f ? _0(tt) : S0(tt, w.memoizedProps);
                      } catch (nt) {
                        jt(w, w.return, nt);
                      }
                    }
                  } else if (e.tag === 18) {
                    if (l === null) {
                      w = e;
                      try {
                        var lt = w.stateNode;
                        f ? nb(lt) : ab(w.stateNode);
                      } catch (nt) {
                        jt(w, w.return, nt);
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
              if (Sd(o)) {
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
                    var f = l.stateNode, p = to(t);
                    Ir(t, p, f);
                    break;
                  }
                case 5:
                  var w = l.stateNode;
                  l.flags & 32 && (xf(w), l.flags &= -33);
                  var D = to(t);
                  Ir(t, D, w);
                  break;
                case 3:
                case 4:
                  var I = l.stateNode.containerInfo, tt = to(t);
                  eo(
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
        e & 4096 && (t.flags &= -4097);
      }
      function Ad(t) {
        if (t.subtreeFlags & 1024)
          for (t = t.child; t !== null; ) {
            var e = t;
            Ad(e), e.tag === 5 && e.flags & 1024 && a0(e.stateNode), t = t.sibling;
          }
      }
      function Tn(t, e) {
        if (e.subtreeFlags & 8772)
          for (e = e.child; e !== null; )
            zd(t, e.alternate, e), e = e.sibling;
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
              typeof l.componentWillUnmount == "function" && _d(
                e,
                e.return,
                l
              ), _a(e);
              break;
            case 27:
              re && Bf(e.stateNode);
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
          var o = e.alternate, f = t, p = e, w = p.flags;
          switch (p.tag) {
            case 0:
            case 11:
            case 15:
              Cn(
                f,
                p,
                l
              ), Hl(4, p);
              break;
            case 1:
              if (Cn(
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
                      mu(I[f], D);
                } catch (tt) {
                  jt(o, o.return, tt);
                }
              }
              l && w & 64 && wd(p), Ul(p, p.return);
              break;
            case 27:
              re && Nd(p);
            case 26:
            case 5:
              Cn(
                f,
                p,
                l
              ), l && o === null && w & 4 && kd(p), Ul(p, p.return);
              break;
            case 12:
              Cn(
                f,
                p,
                l
              );
              break;
            case 31:
              Cn(
                f,
                p,
                l
              ), l && w & 4 && Cd(f, p);
              break;
            case 13:
              Cn(
                f,
                p,
                l
              ), l && w & 4 && Md(f, p);
              break;
            case 22:
              p.memoizedState === null && Cn(
                f,
                p,
                l
              ), Ul(p, p.return);
              break;
            case 30:
              break;
            default:
              Cn(
                f,
                p,
                l
              );
          }
          e = e.sibling;
        }
      }
      function ao(t, e) {
        var l = null;
        t !== null && t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), t = null, e.memoizedState !== null && e.memoizedState.cachePool !== null && (t = e.memoizedState.cachePool.pool), t !== l && (t != null && t.refCount++, l != null && Te(l));
      }
      function lo(t, e) {
        t = null, e.alternate !== null && (t = e.alternate.memoizedState.cache), e = e.memoizedState.cache, e !== t && (e.refCount++, t != null && Te(t));
      }
      function an(t, e, l, o) {
        if (e.subtreeFlags & 10256)
          for (e = e.child; e !== null; )
            Od(
              t,
              e,
              l,
              o
            ), e = e.sibling;
      }
      function Od(t, e, l, o) {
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
                var p = e.memoizedProps, w = p.id, D = p.onPostCommit;
                typeof D == "function" && D(
                  w,
                  e.alternate === null ? "mount" : "update",
                  t.passiveEffectDuration,
                  -0
                );
              } catch (I) {
                jt(e, e.return, I);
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
            p = e.stateNode, w = e.alternate, e.memoizedState !== null ? p._visibility & 2 ? an(
              t,
              e,
              l,
              o
            ) : ql(
              t,
              e
            ) : p._visibility & 2 ? an(
              t,
              e,
              l,
              o
            ) : (p._visibility |= 2, Ya(
              t,
              e,
              l,
              o,
              (e.subtreeFlags & 10256) !== 0 || !1
            )), f & 2048 && ao(w, e);
            break;
          case 24:
            an(
              t,
              e,
              l,
              o
            ), f & 2048 && lo(e.alternate, e);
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
          var p = t, w = e, D = l, I = o, tt = w.flags;
          switch (w.tag) {
            case 0:
            case 11:
            case 15:
              Ya(
                p,
                w,
                D,
                I,
                f
              ), Hl(8, w);
              break;
            case 23:
              break;
            case 22:
              var lt = w.stateNode;
              w.memoizedState !== null ? lt._visibility & 2 ? Ya(
                p,
                w,
                D,
                I,
                f
              ) : ql(
                p,
                w
              ) : (lt._visibility |= 2, Ya(
                p,
                w,
                D,
                I,
                f
              )), f && tt & 2048 && ao(
                w.alternate,
                w
              );
              break;
            case 24:
              Ya(
                p,
                w,
                D,
                I,
                f
              ), f && tt & 2048 && lo(w.alternate, w);
              break;
            default:
              Ya(
                p,
                w,
                D,
                I,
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
                ql(l, o), f & 2048 && ao(
                  o.alternate,
                  o
                );
                break;
              case 24:
                ql(l, o), f & 2048 && lo(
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
            Rd(
              t,
              e,
              l
            ), t = t.sibling;
      }
      function Rd(t, e, l) {
        switch (t.tag) {
          case 26:
            if (ka(
              t,
              e,
              l
            ), t.flags & ol)
              if (t.memoizedState !== null)
                ub(
                  l,
                  rn,
                  t.memoizedState,
                  t.memoizedProps
                );
              else {
                var o = t.stateNode, f = t.type;
                t = t.memoizedProps, ((e & 335544128) === e || Eo(f, t)) && yf(l, o, f, t);
              }
            break;
          case 5:
            ka(
              t,
              e,
              l
            ), t.flags & ol && (o = t.stateNode, f = t.type, t = t.memoizedProps, ((e & 335544128) === e || Eo(f, t)) && yf(l, o, f, t));
            break;
          case 3:
          case 4:
            ln ? (o = rn, rn = To(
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
      function Dd(t) {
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
              ue = o, Hd(
                o,
                t
              );
            }
          Dd(t);
        }
        if (t.subtreeFlags & 10256)
          for (t = t.child; t !== null; )
            Bd(t), t = t.sibling;
      }
      function Bd(t) {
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
              ue = o, Hd(
                o,
                t
              );
            }
          Dd(t);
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
      function Hd(t, e) {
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
              var f = o.sibling, p = o.return;
              if (Td(o), o === l) {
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
      function ro(t) {
        var e = Jg(t);
        if (e != null) {
          if (typeof e.memoizedProps["data-testname"] != "string")
            throw Error(i(364));
          return e;
        }
        if (t = s0(t), t === null) throw Error(i(362));
        return t.stateNode.current;
      }
      function so(t, e) {
        var l = t.tag;
        switch (e.$$typeof) {
          case ws:
            if (t.type === e.value) return !0;
            break;
          case _s:
            t: {
              for (e = e.value, t = [t, 0], l = 0; l < t.length; ) {
                var o = t[l++], f = o.tag, p = t[l++], w = e[p];
                if (f !== 5 && f !== 26 && f !== 27 || !Vl(o)) {
                  for (; w != null && so(o, w); )
                    p++, w = e[p];
                  if (p === e.length) {
                    e = !0;
                    break t;
                  } else
                    for (o = o.child; o !== null; )
                      t.push(o, p), o = o.sibling;
                }
              }
              e = !1;
            }
            return e;
          case ks:
            if ((l === 5 || l === 26 || l === 27) && c0(t.stateNode, e.value))
              return !0;
            break;
          case Es:
            if ((l === 5 || l === 6 || l === 26 || l === 27) && (t = o0(t), t !== null && 0 <= t.indexOf(e.value)))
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
      function io(t) {
        switch (t.$$typeof) {
          case ws:
            return "<" + (h(t.value) || "Unknown") + ">";
          case _s:
            return ":has(" + (io(t) || "") + ")";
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
      function Ud(t, e) {
        var l = [];
        t = [t, 0];
        for (var o = 0; o < t.length; ) {
          var f = t[o++], p = f.tag, w = t[o++], D = e[w];
          if (p !== 5 && p !== 26 && p !== 27 || !Vl(f)) {
            for (; D != null && so(f, D); )
              w++, D = e[w];
            if (w === e.length) l.push(f);
            else
              for (f = f.child; f !== null; )
                t.push(f, w), f = f.sibling;
          }
        }
        return l;
      }
      function oo(t, e) {
        if (!Kl) throw Error(i(363));
        t = ro(t), t = Ud(t, e), e = [], t = Array.from(t);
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
        return (Nt & 2) !== 0 && Tt !== 0 ? Tt & -Tt : mt.T !== null ? Tl() : Wg();
      }
      function qd() {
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
        )), $(t, l), ((Nt & 2) === 0 || t !== Bt) && (t === Bt && ((Nt & 2) === 0 && (Oa |= l), $t === 4 && Jn(
          t,
          Tt,
          Ke,
          !1
        )), Re(t));
      }
      function Ld(t, e, l) {
        if ((Nt & 6) !== 0) throw Error(i(327));
        var o = !l && (e & 127) === 0 && (e & t.expiredLanes) === 0 || S(t, e), f = o ? zg(t, e) : uo(t, e, !0), p = o;
        do {
          if (f === 0) {
            cl && !o && Jn(t, e, 0, !1);
            break;
          } else {
            if (l = t.current.alternate, p && !Eg(l)) {
              f = uo(t, e, !1), p = !1;
              continue;
            }
            if (f === 2) {
              if (p = e, t.errorRecoveryDisabledLanes & p)
                var w = 0;
              else
                w = t.pendingLanes & -536870913, w = w !== 0 ? w : w & 536870912 ? 536870912 : 0;
              if (w !== 0) {
                e = w;
                t: {
                  var D = t;
                  f = Pl;
                  var I = xe && D.current.memoizedState.isDehydrated;
                  if (I && (Ka(D, w).flags |= 256), w = uo(
                    D,
                    w,
                    !1
                  ), w !== 2) {
                    if (Xo && !I) {
                      D.errorRecoveryDisabledLanes |= p, Oa |= p, f = 4;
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
              Ka(t, 0), Jn(t, e, 0, !0);
              break;
            }
            t: {
              switch (o = t, p = f, p) {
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
                ), G(o, 0, !0) !== 0) break t;
                Hn = e, o.timeoutHandle = Xg(
                  Gd.bind(
                    null,
                    o,
                    l,
                    Ae,
                    zs,
                    Jo,
                    e,
                    Ke,
                    Oa,
                    ul,
                    ea,
                    p,
                    "Throttled",
                    -0,
                    0
                  ),
                  f
                );
                break t;
              }
              Gd(
                o,
                l,
                Ae,
                zs,
                Jo,
                e,
                Ke,
                Oa,
                ul,
                ea,
                p,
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
      function Gd(t, e, l, o, f, p, w, D, I, tt, lt, nt, it, xt) {
        if (t.timeoutHandle = Ea, nt = e.subtreeFlags, nt & 8192 || (nt & 16785408) === 16785408) {
          nt = e0(), Rd(
            e,
            p,
            nt
          );
          var he = (p & 62914560) === p ? Ns - Me() : (p & 4194048) === p ? Zf - Me() : 0;
          if (he = n0(
            nt,
            he
          ), he !== null) {
            Hn = p, t.cancelPendingCommit = he(
              Wd.bind(
                null,
                t,
                e,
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
                xt
              )
            ), Jn(t, p, w, !tt);
            return;
          }
        }
        Wd(
          t,
          e,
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
        for (var e = t; ; ) {
          var l = e.tag;
          if ((l === 0 || l === 11 || l === 15) && e.flags & 16384 && (l = e.updateQueue, l !== null && (l = l.stores, l !== null)))
            for (var o = 0; o < l.length; o++) {
              var f = l[o], p = f.getSnapshot;
              f = f.value;
              try {
                if (!Le(p(), f)) return !1;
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
        e &= ~Zo, e &= ~Oa, t.suspendedLanes |= e, t.pingedLanes &= ~e, o && (t.warmLanes |= e), o = t.expirationTimes;
        for (var f = e; 0 < f; ) {
          var p = 31 - Ue(f), w = 1 << p;
          o[p] = -1, f &= ~w;
        }
        l !== 0 && x(t, l, e);
      }
      function Yd() {
        return (Nt & 6) === 0 ? (Yn(0), !1) : !0;
      }
      function co() {
        if (zt !== null) {
          if (Rt === 0)
            var t = zt.return;
          else
            t = zt, On = za = null, Mi(t), al = null, $l = 0, t = zt;
          for (; t !== null; )
            xd(t.alternate, t), t = t.return;
          zt = null;
        }
      }
      function Ka(t, e) {
        var l = t.timeoutHandle;
        l !== Ea && (t.timeoutHandle = Ea, Zg(l)), l = t.cancelPendingCommit, l !== null && (t.cancelPendingCommit = null, l()), Hn = 0, co(), Bt = t, zt = l = Mn(t.current, null), Tt = e, Rt = 0, Ye = null, ea = !1, cl = S(t, e), Xo = !1, ul = Ke = Zo = Oa = na = $t = 0, Ae = Pl = null, Jo = !1, (e & 8) !== 0 && (e |= e & 32);
        var o = t.entangledLanes;
        if (o !== 0)
          for (t = t.entanglements, o &= e; 0 < o; ) {
            var f = 31 - Ue(o), p = 1 << f;
            e |= t[f], o &= ~p;
          }
        return Bn = e, Br(), l;
      }
      function Kd(t, e) {
        _t = null, mt.H = Fl, e === nl || e === gs ? (e = Gt(), Rt = 3) : e === Uo ? (e = Gt(), Rt = 4) : Rt = e === Ko ? 8 : e !== null && typeof e == "object" && typeof e.then == "function" ? 6 : 1, Ye = e, zt === null && ($t = 1, Xr(
          t,
          W(e, t.current)
        ));
      }
      function Vd() {
        var t = Ge.current;
        return t === null ? !0 : (Tt & 4194048) === Tt ? Fe === null : (Tt & 62914560) === Tt || (Tt & 536870912) !== 0 ? t === Fe : !1;
      }
      function Qd() {
        var t = mt.H;
        return mt.H = Fl, t === null ? Fl : t;
      }
      function Xd() {
        var t = mt.A;
        return mt.A = Eb, t;
      }
      function es() {
        $t = 4, ea || (Tt & 4194048) !== Tt && Ge.current !== null || (cl = !0), (na & 134217727) === 0 && (Oa & 134217727) === 0 || Bt === null || Jn(
          Bt,
          Tt,
          Ke,
          !1
        );
      }
      function uo(t, e, l) {
        var o = Nt;
        Nt |= 2;
        var f = Qd(), p = Xd();
        (Bt !== t || Tt !== e) && (zs = null, Ka(t, e)), e = !1;
        var w = $t;
        t: do
          try {
            if (Rt !== 0 && zt !== null) {
              var D = zt, I = Ye;
              switch (Rt) {
                case 8:
                  co(), w = 6;
                  break t;
                case 3:
                case 2:
                case 9:
                case 6:
                  Ge.current === null && (e = !0);
                  var tt = Rt;
                  if (Rt = 0, Ye = null, Va(t, D, I, tt), l && cl) {
                    w = 0;
                    break t;
                  }
                  break;
                default:
                  tt = Rt, Rt = 0, Ye = null, Va(t, D, I, tt);
              }
            }
            Ng(), w = $t;
            break;
          } catch (lt) {
            Kd(t, lt);
          }
        while (!0);
        return e && t.shellSuspendCounter++, On = za = null, Nt = o, mt.H = f, mt.A = p, zt === null && (Bt = null, Tt = 0, Br()), w;
      }
      function Ng() {
        for (; zt !== null; ) Zd(zt);
      }
      function zg(t, e) {
        var l = Nt;
        Nt |= 2;
        var o = Qd(), f = Xd();
        Bt !== t || Tt !== e ? (zs = null, tr = Me() + 500, Ka(t, e)) : cl = S(
          t,
          e
        );
        t: do
          try {
            if (Rt !== 0 && zt !== null) {
              e = zt;
              var p = Ye;
              e: switch (Rt) {
                case 1:
                  Rt = 0, Ye = null, Va(t, e, p, 1);
                  break;
                case 2:
                case 9:
                  if (st(p)) {
                    Rt = 0, Ye = null, Jd(e);
                    break;
                  }
                  e = function() {
                    Rt !== 2 && Rt !== 9 || Bt !== t || (Rt = 7), Re(t);
                  }, p.then(e, e);
                  break t;
                case 3:
                  Rt = 7;
                  break t;
                case 4:
                  Rt = 5;
                  break t;
                case 7:
                  st(p) ? (Rt = 0, Ye = null, Jd(e)) : (Rt = 0, Ye = null, Va(t, e, p, 7));
                  break;
                case 5:
                  var w = null;
                  switch (zt.tag) {
                    case 26:
                      w = zt.memoizedState;
                    case 5:
                    case 27:
                      var D = zt, I = D.type, tt = D.pendingProps;
                      if (w ? Rf(w) : vf(D.stateNode, I, tt)) {
                        Rt = 0, Ye = null;
                        var lt = D.sibling;
                        if (lt !== null) zt = lt;
                        else {
                          var nt = D.return;
                          nt !== null ? (zt = nt, ns(nt)) : zt = null;
                        }
                        break e;
                      }
                  }
                  Rt = 0, Ye = null, Va(t, e, p, 5);
                  break;
                case 6:
                  Rt = 0, Ye = null, Va(t, e, p, 6);
                  break;
                case 8:
                  co(), $t = 6;
                  break t;
                default:
                  throw Error(i(462));
              }
            }
            Tg();
            break;
          } catch (it) {
            Kd(t, it);
          }
        while (!0);
        return On = za = null, mt.H = o, mt.A = f, Nt = l, zt !== null ? 0 : (Bt = null, Tt = 0, Br(), $t);
      }
      function Tg() {
        for (; zt !== null && !pb(); )
          Zd(zt);
      }
      function Zd(t) {
        var e = hd(
          t.alternate,
          t,
          Bn
        );
        t.memoizedProps = t.pendingProps, e === null ? ns(t) : zt = e;
      }
      function Jd(t) {
        var e = t, l = e.alternate;
        switch (e.tag) {
          case 15:
          case 0:
            e = cd(
              l,
              e,
              e.pendingProps,
              e.type,
              void 0,
              Tt
            );
            break;
          case 11:
            e = cd(
              l,
              e,
              e.pendingProps,
              e.type.render,
              e.ref,
              Tt
            );
            break;
          case 5:
            Mi(e);
          default:
            xd(l, e), e = zt = lf(e, Bn), e = hd(l, e, Bn);
        }
        t.memoizedProps = t.pendingProps, e === null ? ns(t) : zt = e;
      }
      function Va(t, e, l, o) {
        On = za = null, Mi(e), al = null, $l = 0;
        var f = e.return;
        try {
          if (vg(
            t,
            f,
            e,
            l,
            Tt
          )) {
            $t = 1, Xr(
              t,
              W(l, t.current)
            ), zt = null;
            return;
          }
        } catch (p) {
          if (f !== null) throw zt = f, p;
          $t = 1, Xr(
            t,
            W(l, t.current)
          ), zt = null;
          return;
        }
        e.flags & 32768 ? (Mt || o === 1 ? t = !0 : cl || (Tt & 536870912) !== 0 ? t = !1 : (ea = t = !0, (o === 2 || o === 9 || o === 3 || o === 6) && (o = Ge.current, o !== null && o.tag === 13 && (o.flags |= 16384))), $d(e, t)) : ns(e);
      }
      function ns(t) {
        var e = t;
        do {
          if ((e.flags & 32768) !== 0) {
            $d(
              e,
              ea
            );
            return;
          }
          t = e.return;
          var l = wg(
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
      function $d(t, e) {
        do {
          var l = _g(t.alternate, t);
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
      function Wd(t, e, l, o, f, p, w, D, I) {
        t.cancelPendingCommit = null;
        do
          Gl();
        while (se !== 0);
        if ((Nt & 6) !== 0) throw Error(i(327));
        if (e !== null) {
          if (e === t.current)
            throw Error(i(177));
          if (p = e.lanes | e.childLanes, p |= qo, _(
            t,
            l,
            p,
            w,
            D,
            I
          ), t === Bt && (zt = Bt = null, Tt = 0), dl = e, la = t, Hn = l, $o = p, Wo = f, Jf = o, (e.subtreeFlags & 10256) !== 0 || (e.flags & 10256) !== 0 ? (t.callbackNode = null, t.callbackPriority = 0, Ag(jo, function() {
            return ef(), null;
          })) : (t.callbackNode = null, t.callbackPriority = 0), o = (e.flags & 13878) !== 0, (e.subtreeFlags & 13878) !== 0 || o) {
            o = mt.T, mt.T = null, f = An(), ce(2), w = Nt, Nt |= 4;
            try {
              kg(t, e, l);
            } finally {
              Nt = w, ce(f), mt.T = o;
            }
          }
          se = 1, Fd(), Id(), Pd();
        }
      }
      function Fd() {
        if (se === 1) {
          se = 0;
          var t = la, e = dl, l = (e.flags & 13878) !== 0;
          if ((e.subtreeFlags & 13878) !== 0 || l) {
            l = mt.T, mt.T = null;
            var o = An();
            ce(2);
            var f = Nt;
            Nt |= 4;
            try {
              jd(e, t), Vg(t.containerInfo);
            } finally {
              Nt = f, ce(o), mt.T = l;
            }
          }
          t.current = e, se = 2;
        }
      }
      function Id() {
        if (se === 2) {
          se = 0;
          var t = la, e = dl, l = (e.flags & 8772) !== 0;
          if ((e.subtreeFlags & 8772) !== 0 || l) {
            l = mt.T, mt.T = null;
            var o = An();
            ce(2);
            var f = Nt;
            Nt |= 4;
            try {
              zd(t, e.alternate, e);
            } finally {
              Nt = f, ce(o), mt.T = l;
            }
          }
          se = 3;
        }
      }
      function Pd() {
        if (se === 4 || se === 3) {
          se = 0, hb();
          var t = la, e = dl, l = Hn, o = Jf;
          (e.subtreeFlags & 10256) !== 0 || (e.flags & 10256) !== 0 ? se = 5 : (se = 0, dl = la = null, tf(t, t.pendingLanes));
          var f = t.pendingLanes;
          if (f === 0 && (aa = null), O(l), e = e.stateNode, qe && typeof qe.onCommitFiberRoot == "function")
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
              for (var p = t.onRecoverableError, w = 0; w < o.length; w++) {
                var D = o[w];
                p(D.value, {
                  componentStack: D.stack
                });
              }
            } finally {
              mt.T = e, ce(f);
            }
          }
          (Hn & 3) !== 0 && Gl(), Re(t), f = t.pendingLanes, (l & 261930) !== 0 && (f & 42) !== 0 ? t === Fo ? er++ : (er = 0, Fo = t) : er = 0, xe && P0(), Yn(0);
        }
      }
      function tf(t, e) {
        (t.pooledCacheLanes &= e) === 0 && (e = t.pooledCache, e != null && (t.pooledCache = null, Te(e)));
      }
      function Gl() {
        return Fd(), Id(), Pd(), ef();
      }
      function ef() {
        if (se !== 5) return !1;
        var t = la, e = $o;
        $o = 0;
        var l = O(Hn), o = 32 > l ? 32 : l;
        l = mt.T;
        var f = An();
        try {
          ce(o), mt.T = null, o = Wo, Wo = null;
          var p = la, w = Hn;
          if (se = 0, dl = la = null, Hn = 0, (Nt & 6) !== 0)
            throw Error(i(331));
          var D = Nt;
          if (Nt |= 4, Bd(p.current), Od(
            p,
            p.current,
            w,
            o
          ), Nt = D, Yn(0, !1), qe && typeof qe.onPostCommitFiberRoot == "function")
            try {
              qe.onPostCommitFiberRoot(Ql, p);
            } catch {
            }
          return !0;
        } finally {
          ce(f), mt.T = l, tf(t, e);
        }
      }
      function nf(t, e, l) {
        e = W(l, e), e = Yi(t.stateNode, e, 2), t = Vn(t, e, 2), t !== null && ($(t, 2), Re(t));
      }
      function jt(t, e, l) {
        if (t.tag === 3)
          nf(t, t, l);
        else
          for (; e !== null; ) {
            if (e.tag === 3) {
              nf(
                e,
                t,
                l
              );
              break;
            } else if (e.tag === 1) {
              var o = e.stateNode;
              if (typeof e.type.getDerivedStateFromError == "function" || typeof o.componentDidCatch == "function" && (aa === null || !aa.has(o))) {
                t = W(l, t), l = ed(2), o = Vn(e, l, 2), o !== null && (nd(
                  l,
                  o,
                  e,
                  t
                ), $(o, 2), Re(o));
                break;
              }
            }
            e = e.return;
          }
      }
      function fo(t, e, l) {
        var o = t.pingCache;
        if (o === null) {
          o = t.pingCache = new Nb();
          var f = /* @__PURE__ */ new Set();
          o.set(e, f);
        } else
          f = o.get(e), f === void 0 && (f = /* @__PURE__ */ new Set(), o.set(e, f));
        f.has(l) || (Xo = !0, f.add(l), t = Cg.bind(null, t, e, l), e.then(t, t));
      }
      function Cg(t, e, l) {
        var o = t.pingCache;
        o !== null && o.delete(e), t.pingedLanes |= t.suspendedLanes & l, t.warmLanes &= ~l, Bt === t && (Tt & l) === l && ($t === 4 || $t === 3 && (Tt & 62914560) === Tt && 300 > Me() - Ns ? (Nt & 2) === 0 && Ka(t, 0) : Zo |= l, ul === Tt && (ul = 0)), Re(t);
      }
      function af(t, e) {
        e === 0 && (e = K()), t = xa(t, e), t !== null && ($(t, e), Re(t));
      }
      function Mg(t) {
        var e = t.memoizedState, l = 0;
        e !== null && (l = e.retryLane), af(t, l);
      }
      function jg(t, e) {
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
        o !== null && o.delete(e), af(t, l);
      }
      function Ag(t, e) {
        return us(t, e);
      }
      function Og(t, e, l, o) {
        this.tag = t, this.key = l, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.refCleanup = this.ref = null, this.pendingProps = e, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = o, this.subtreeFlags = this.flags = 0, this.deletions = null, this.childLanes = this.lanes = 0, this.alternate = null;
      }
      function mo(t) {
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
      function lf(t, e) {
        t.flags &= 65011714;
        var l = t.alternate;
        return l === null ? (t.childLanes = 0, t.lanes = e, t.child = null, t.subtreeFlags = 0, t.memoizedProps = null, t.memoizedState = null, t.updateQueue = null, t.dependencies = null, t.stateNode = null) : (t.childLanes = l.childLanes, t.lanes = l.lanes, t.child = l.child, t.subtreeFlags = 0, t.deletions = null, t.memoizedProps = l.memoizedProps, t.memoizedState = l.memoizedState, t.updateQueue = l.updateQueue, t.type = l.type, e = l.dependencies, t.dependencies = e === null ? null : {
          lanes: e.lanes,
          firstContext: e.firstContext
        }), t;
      }
      function as(t, e, l, o, f, p) {
        var w = 0;
        if (o = t, typeof t == "function") mo(t) && (w = 1);
        else if (typeof t == "string")
          w = ln && re ? Tf(t, l, me.current) ? 26 : Hf(t) ? 27 : 5 : ln ? Tf(
            t,
            l,
            me.current
          ) ? 26 : 5 : re && Hf(t) ? 27 : 5;
        else
          t: switch (t) {
            case ko:
              return t = r(31, l, e, f), t.elementType = ko, t.lanes = p, t;
            case Xa:
              return Sa(
                l.children,
                f,
                p,
                e
              );
            case ff:
              w = 8, f |= 24;
              break;
            case vo:
              return t = r(12, l, e, f | 2), t.elementType = vo, t.lanes = p, t;
            case xo:
              return t = r(13, l, e, f), t.elementType = xo, t.lanes = p, t;
            case wo:
              return t = r(19, l, e, f), t.elementType = wo, t.lanes = p, t;
            default:
              if (typeof t == "object" && t !== null)
                switch (t.$$typeof) {
                  case $n:
                    w = 10;
                    break t;
                  case mf:
                    w = 9;
                    break t;
                  case yo:
                    w = 11;
                    break t;
                  case _o:
                    w = 14;
                    break t;
                  case Wn:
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
        return e = r(w, l, e, f), e.elementType = t, e.type = o, e.lanes = p, e;
      }
      function Sa(t, e, l, o) {
        return t = r(7, t, o, e), t.lanes = l, t;
      }
      function po(t, e, l) {
        return t = r(6, t, null, e), t.lanes = l, t;
      }
      function rf(t) {
        var e = r(18, null, null, 0);
        return e.stateNode = t, e;
      }
      function ho(t, e, l) {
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
      function Rg(t, e, l, o, f, p, w, D, I) {
        this.tag = 1, this.containerInfo = t, this.pingCache = this.current = this.pendingChildren = null, this.timeoutHandle = Ea, this.callbackNode = this.next = this.pendingContext = this.context = this.cancelPendingCommit = null, this.callbackPriority = 0, this.expirationTimes = V(-1), this.entangledLanes = this.shellSuspendCounter = this.errorRecoveryDisabledLanes = this.expiredLanes = this.warmLanes = this.pingedLanes = this.suspendedLanes = this.pendingLanes = 0, this.entanglements = V(0), this.hiddenUpdates = V(null), this.identifierPrefix = o, this.onUncaughtError = f, this.onCaughtError = p, this.onRecoverableError = w, this.pooledCache = null, this.pooledCacheLanes = 0, this.formState = I, this.incompleteTransitions = /* @__PURE__ */ new Map();
      }
      function sf(t, e, l, o, f, p, w, D, I, tt, lt, nt) {
        return t = new Rg(
          t,
          e,
          l,
          w,
          I,
          tt,
          lt,
          nt,
          D
        ), e = 1, p === !0 && (e |= 24), p = r(3, null, null, e), t.current = p, p.stateNode = t, e = _n(), e.refCount++, t.pooledCache = e, e.refCount++, p.memoizedState = {
          element: o,
          isDehydrated: l,
          cache: e
        }, xi(p), t;
      }
      function of(t) {
        return t ? (t = Wa, t) : Wa;
      }
      function cf(t) {
        var e = t._reactInternals;
        if (e === void 0)
          throw typeof t.render == "function" ? Error(i(188)) : (t = Object.keys(t).join(","), Error(i(268, t)));
        return t = u(e), t = t !== null ? m(t) : null, t === null ? null : Yl(t.stateNode);
      }
      function uf(t, e, l, o, f, p) {
        f = of(f), o.context === null ? o.context = f : o.pendingContext = f, o = Kn(e), o.payload = { element: l }, p = p === void 0 ? null : p, p !== null && (o.callback = p), l = Vn(t, o, e), l !== null && (Ce(l, t, e), Ml(l, t, e));
      }
      function df(t, e) {
        if (t = t.memoizedState, t !== null && t.dehydrated !== null) {
          var l = t.retryLane;
          t.retryLane = l !== 0 && l < e ? l : e;
        }
      }
      function go(t, e) {
        df(t, e), (t = t.alternate) && df(t, e);
      }
      var Et = {}, Dg = lv, He = jp(), bo = Object.assign, Bg = Symbol.for("react.element"), ls = Symbol.for("react.transitional.element"), Qa = Symbol.for("react.portal"), Xa = Symbol.for("react.fragment"), ff = Symbol.for("react.strict_mode"), vo = Symbol.for("react.profiler"), mf = Symbol.for("react.consumer"), $n = Symbol.for("react.context"), yo = Symbol.for("react.forward_ref"), xo = Symbol.for("react.suspense"), wo = Symbol.for("react.suspense_list"), _o = Symbol.for("react.memo"), Wn = Symbol.for("react.lazy"), ko = Symbol.for("react.activity"), Hg = Symbol.for("react.memo_cache_sentinel"), pf = Symbol.iterator, Ug = Symbol.for("react.client.reference"), rs = Array.isArray, mt = Dg.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, qg = a.rendererVersion, Lg = a.rendererPackageName, hf = a.extraDevToolsConfig, Yl = a.getPublicInstance, Gg = a.getRootHostContext, Yg = a.getChildHostContext, Kg = a.prepareForCommit, Vg = a.resetAfterCommit, Qg = a.createInstance;
      a.cloneMutableInstance;
      var So = a.appendInitialChild, gf = a.finalizeInitialChildren, ss = a.shouldSetTextContent, bf = a.createTextInstance;
      a.cloneMutableTextInstance;
      var Xg = a.scheduleTimeout, Zg = a.cancelTimeout, Ea = a.noTimeout, jn = a.isPrimaryRenderer;
      a.warnsIfNotActing;
      var ye = a.supportsMutation, pn = a.supportsPersistence, xe = a.supportsHydration, Jg = a.getInstanceFromNode;
      a.beforeActiveInstanceBlur;
      var $g = a.preparePortalMount;
      a.prepareScopeUpdate, a.getInstanceFromScope;
      var ce = a.setCurrentUpdatePriority, An = a.getCurrentUpdatePriority, Wg = a.resolveUpdatePriority;
      a.trackSchedulerEvent, a.resolveEventType, a.resolveEventTimeStamp;
      var Fg = a.shouldAttemptEagerTransition, Ig = a.detachDeletedInstance;
      a.requestPostPaintCallback;
      var Pg = a.maySuspendCommit, t0 = a.maySuspendCommitOnUpdate, Eo = a.maySuspendCommitInSyncRender, vf = a.preloadInstance, e0 = a.startSuspendingCommit, yf = a.suspendInstance;
      a.suspendOnActiveViewTransition;
      var n0 = a.waitForCommitToBeReady;
      a.getSuspendedCommitReason;
      var Za = a.NotPendingTransition, Na = a.HostTransitionContext, a0 = a.resetFormInstance;
      a.bindToConsole;
      var l0 = a.supportsMicrotasks, r0 = a.scheduleMicrotask, Kl = a.supportsTestSelectors, s0 = a.findFiberRoot, i0 = a.getBoundingRect, o0 = a.getTextContent, Vl = a.isHiddenSubtree, c0 = a.matchAccessibilityRole, u0 = a.setFocusIfFocusable, d0 = a.setupIntersectionObserver, f0 = a.appendChild, m0 = a.appendChildToContainer, p0 = a.commitTextUpdate, h0 = a.commitMount, g0 = a.commitUpdate, b0 = a.insertBefore, v0 = a.insertInContainerBefore, y0 = a.removeChild, x0 = a.removeChildFromContainer, xf = a.resetTextContent, w0 = a.hideInstance, _0 = a.hideTextInstance, k0 = a.unhideInstance, S0 = a.unhideTextInstance;
      a.cancelViewTransitionName, a.cancelRootViewTransitionName, a.restoreRootViewTransitionName, a.cloneRootViewTransitionContainer, a.removeRootViewTransitionClone, a.measureClonedInstance, a.hasInstanceChanged, a.hasInstanceAffectedParent, a.startViewTransition, a.startGestureTransition, a.stopViewTransition, a.getCurrentGestureOffset, a.createViewTransitionInstance;
      var E0 = a.clearContainer;
      a.createFragmentInstance, a.updateFragmentInstanceFiber, a.commitNewChildToFragmentInstance, a.deleteChildFromFragmentInstance;
      var N0 = a.cloneInstance, wf = a.createContainerChildSet, _f = a.appendChildToContainerChildSet, z0 = a.finalizeContainerChildren, kf = a.replaceContainerChildren, Sf = a.cloneHiddenInstance, Ef = a.cloneHiddenTextInstance, No = a.isSuspenseInstancePending, zo = a.isSuspenseInstanceFallback, T0 = a.getSuspenseInstanceFallbackErrorDetails, C0 = a.registerSuspenseInstanceRetry, M0 = a.canHydrateFormStateMarker, j0 = a.isFormStateMarkerMatching, Nf = a.getNextHydratableSibling, A0 = a.getNextHydratableSiblingAfterSingleton, O0 = a.getFirstHydratableChild, R0 = a.getFirstHydratableChildWithinContainer, D0 = a.getFirstHydratableChildWithinActivityInstance, B0 = a.getFirstHydratableChildWithinSuspenseInstance, H0 = a.getFirstHydratableChildWithinSingleton, U0 = a.canHydrateInstance, q0 = a.canHydrateTextInstance, L0 = a.canHydrateActivityInstance, G0 = a.canHydrateSuspenseInstance, Y0 = a.hydrateInstance, K0 = a.hydrateTextInstance, V0 = a.hydrateActivityInstance, Q0 = a.hydrateSuspenseInstance, X0 = a.getNextHydratableInstanceAfterActivityInstance, Z0 = a.getNextHydratableInstanceAfterSuspenseInstance, J0 = a.commitHydratedInstance, $0 = a.commitHydratedContainer, W0 = a.commitHydratedActivityInstance, F0 = a.commitHydratedSuspenseInstance, I0 = a.finalizeHydratedChildren, P0 = a.flushHydrationEvents;
      a.clearActivityBoundary;
      var tb = a.clearSuspenseBoundary;
      a.clearActivityBoundaryFromContainer;
      var eb = a.clearSuspenseBoundaryFromContainer, nb = a.hideDehydratedBoundary, ab = a.unhideDehydratedBoundary, zf = a.shouldDeleteUnhydratedTailInstances;
      a.diffHydratedPropsForDevWarnings, a.diffHydratedTextForDevWarnings, a.describeHydratableInstanceForDevWarnings;
      var lb = a.validateHydratableInstance, rb = a.validateHydratableTextInstance, ln = a.supportsResources, Tf = a.isHostHoistableType, To = a.getHoistableRoot, Cf = a.getResource, Mf = a.acquireResource, jf = a.releaseResource, sb = a.hydrateHoistable, Af = a.mountHoistable, Of = a.unmountHoistable, ib = a.createHoistableInstance, ob = a.prepareToCommitHoistables, cb = a.mayResourceSuspendCommit, Rf = a.preloadResource, ub = a.suspendResource, re = a.supportsSingletons, Df = a.resolveSingletonInstance, db = a.acquireSingletonInstance, Bf = a.releaseSingletonInstance, Hf = a.isHostSingletonType, Ja = a.isSingletonScope, Co = [], $a = -1, Wa = {}, Ue = Math.clz32 ? Math.clz32 : T, fb = Math.log, mb = Math.LN2, is = 256, os = 262144, cs = 4194304, us = He.unstable_scheduleCallback, Mo = He.unstable_cancelCallback, pb = He.unstable_shouldYield, hb = He.unstable_requestPaint, Me = He.unstable_now, Uf = He.unstable_ImmediatePriority, gb = He.unstable_UserBlockingPriority, jo = He.unstable_NormalPriority, bb = He.unstable_IdlePriority, vb = He.log, yb = He.unstable_setDisableYieldValue, Ql = null, qe = null, Le = typeof Object.is == "function" ? Object.is : j, qf = typeof reportError == "function" ? reportError : function(t) {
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
      }, xb = Object.prototype.hasOwnProperty, Ao, Lf, Oo = !1, Gf = /* @__PURE__ */ new WeakMap(), Fa = [], Ia = 0, ds = null, Xl = 0, Ze = [], Je = 0, Fn = null, hn = 1, gn = "", me = g(null), Zl = g(null), In = g(null), fs = g(null), pe = null, Yt = null, Mt = !1, Pn = null, $e = !1, Ro = Error(i(519)), ms = g(null), za = null, On = null, wb = typeof AbortController < "u" ? AbortController : function() {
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
      }, _b = He.unstable_scheduleCallback, kb = He.unstable_NormalPriority, Kt = {
        $$typeof: $n,
        Consumer: null,
        Provider: null,
        _currentValue: null,
        _currentValue2: null,
        _threadCount: 0
      }, ps = null, Pa = null, Do = !1, hs = !1, Bo = !1, Ta = 0, Jl = null, Ho = 0, tl = 0, el = null, Yf = mt.S;
      mt.S = function(t, e) {
        Zf = Me(), typeof e == "object" && e !== null && typeof e.then == "function" && bi(t, e), Yf !== null && Yf(t, e);
      };
      var Ca = g(null), nl = Error(i(460)), Uo = Error(i(474)), gs = Error(i(542)), bs = { then: function() {
      } }, Ma = null, al = null, $l = 0, ja = du(!0), Kf = du(!1), We = [], ll = 0, qo = 0, ta = !1, Lo = !1, rl = g(null), vs = g(0), Ge = g(null), Fe = null, It = g(0), Rn = 0, _t = null, Dt = null, ee = null, ys = !1, sl = !1, Aa = !1, xs = 0, Wl = 0, il = null, Sb = 0, Fl = {
        readContext: te,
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
      var Vf = {
        readContext: te,
        use: Gr,
        useCallback: function(t, e) {
          return _e().memoizedState = [
            t,
            e === void 0 ? null : e
          ], t;
        },
        useContext: te,
        useEffect: Bu,
        useImperativeHandle: function(t, e, l) {
          l = l != null ? l.concat([t]) : null, Kr(
            4194308,
            4,
            Lu.bind(null, e, t),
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
          }, o.queue = t, t = t.dispatch = bg.bind(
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
          t = Ri(t);
          var e = t.queue, l = $u.bind(
            null,
            _t,
            e
          );
          return e.dispatch = l, [t.memoizedState, l];
        },
        useDebugValue: Hi,
        useDeferredValue: function(t, e) {
          var l = _e();
          return Ui(l, t, e);
        },
        useTransition: function() {
          var t = Ri(!1);
          return t = Qu.bind(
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
            (Tt & 127) !== 0 || xu(o, e, l);
          }
          f.memoizedState = l;
          var p = { value: l, getSnapshot: e };
          return f.queue = p, Bu(_u.bind(null, o, p, t), [
            t
          ]), o.flags |= 2048, Ga(
            9,
            { destroy: void 0 },
            wu.bind(
              null,
              o,
              p,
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
            l = Sb++, e = "_" + e + "r_" + l.toString(32) + "_";
          return t.memoizedState = e;
        },
        useHostTransitionStatus: qi,
        useFormState: ju,
        useActionState: ju,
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
          return e.queue = l, e = Li.bind(
            null,
            _t,
            !0,
            l
          ), l.dispatch = e, [t, e];
        },
        useMemoCache: ji,
        useCacheRefresh: function() {
          return _e().memoizedState = gg.bind(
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
      }, Go = {
        readContext: te,
        use: Gr,
        useCallback: Yu,
        useContext: te,
        useEffect: Bi,
        useImperativeHandle: Gu,
        useInsertionEffect: Uu,
        useLayoutEffect: qu,
        useMemo: Ku,
        useReducer: Yr,
        useRef: Du,
        useState: function() {
          return Yr(Nn);
        },
        useDebugValue: Hi,
        useDeferredValue: function(t, e) {
          var l = Ft();
          return Vu(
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
        useSyncExternalStore: yu,
        useId: Zu,
        useHostTransitionStatus: qi,
        useFormState: Au,
        useActionState: Au,
        useOptimistic: function(t, e) {
          var l = Ft();
          return Eu(l, Dt, t, e);
        },
        useMemoCache: ji,
        useCacheRefresh: Ju
      };
      Go.useEffectEvent = Hu;
      var Qf = {
        readContext: te,
        use: Gr,
        useCallback: Yu,
        useContext: te,
        useEffect: Bi,
        useImperativeHandle: Gu,
        useInsertionEffect: Uu,
        useLayoutEffect: qu,
        useMemo: Ku,
        useReducer: Oi,
        useRef: Du,
        useState: function() {
          return Oi(Nn);
        },
        useDebugValue: Hi,
        useDeferredValue: function(t, e) {
          var l = Ft();
          return Dt === null ? Ui(l, t, e) : Vu(
            l,
            Dt.memoizedState,
            t,
            e
          );
        },
        useTransition: function() {
          var t = Oi(Nn)[0], e = Ft().memoizedState;
          return [
            typeof t == "boolean" ? t : Ol(t),
            e
          ];
        },
        useSyncExternalStore: yu,
        useId: Zu,
        useHostTransitionStatus: qi,
        useFormState: Ru,
        useActionState: Ru,
        useOptimistic: function(t, e) {
          var l = Ft();
          return Dt !== null ? Eu(l, Dt, t, e) : (l.baseState = t, [t, l.queue.dispatch]);
        },
        useMemoCache: ji,
        useCacheRefresh: Ju
      };
      Qf.useEffectEvent = Hu;
      var Yo = {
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
      }, Ko = Error(i(461)), ne = !1, Vo = {
        dehydrated: null,
        treeContext: null,
        retryLane: 0,
        hydrationErrors: null
      }, Dn = !1, ae = !1, Qo = !1, Xf = typeof WeakSet == "function" ? WeakSet : Set, ue = null, le = null, je = !1, rn = null, ol = 8192, Eb = {
        getCacheForType: function(t) {
          var e = te(Kt), l = e.data.get(t);
          return l === void 0 && (l = t(), e.data.set(t, l)), l;
        },
        cacheSignal: function() {
          return te(Kt).controller.signal;
        }
      }, ws = 0, _s = 1, ks = 2, Ss = 3, Es = 4;
      if (typeof Symbol == "function" && Symbol.for) {
        var Il = Symbol.for;
        ws = Il("selector.component"), _s = Il("selector.has_pseudo_class"), ks = Il("selector.role"), Ss = Il("selector.test_id"), Es = Il("selector.text");
      }
      var Nb = typeof WeakMap == "function" ? WeakMap : Map, Nt = 0, Bt = null, zt = null, Tt = 0, Rt = 0, Ye = null, ea = !1, cl = !1, Xo = !1, Bn = 0, $t = 0, na = 0, Oa = 0, Zo = 0, Ke = 0, ul = 0, Pl = null, Ae = null, Jo = !1, Ns = 0, Zf = 0, tr = 1 / 0, zs = null, aa = null, se = 0, la = null, dl = null, Hn = 0, $o = 0, Wo = null, Jf = null, er = 0, Fo = null;
      return Et.attemptContinuousHydration = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var e = xa(t, 67108864);
          e !== null && Ce(e, t, 67108864), go(t, 67108864);
        }
      }, Et.attemptHydrationAtCurrentPriority = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var e = Be();
          e = z(e);
          var l = xa(t, e);
          l !== null && Ce(l, t, e), go(t, e);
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
            e = xa(t, 2), e !== null && Ce(e, t, 2), Yd(), go(t, 2);
        }
      }, Et.batchedUpdates = function(t, e) {
        return t(e);
      }, Et.createComponentSelector = function(t) {
        return { $$typeof: ws, value: t };
      }, Et.createContainer = function(t, e, l, o, f, p, w, D, I, tt) {
        return sf(
          t,
          e,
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
        return { $$typeof: _s, value: t };
      }, Et.createHydrationContainer = function(t, e, l, o, f, p, w, D, I, tt, lt, nt, it, xt) {
        return t = sf(
          l,
          o,
          !0,
          t,
          f,
          p,
          D,
          xt,
          I,
          tt,
          lt,
          nt
        ), t.context = of(null), l = t.current, o = Be(), o = z(o), f = Kn(o), f.callback = e ?? null, Vn(l, f, o), e = o, t.current.lanes = e, $(t, e), Re(t), t;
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
        qf(t);
      }, Et.defaultOnUncaughtError = function(t) {
        qf(t);
      }, Et.deferredUpdates = function(t) {
        var e = mt.T, l = An();
        try {
          return ce(32), mt.T = null, t();
        } finally {
          ce(l), mt.T = e;
        }
      }, Et.discreteUpdates = function(t, e, l, o, f) {
        var p = mt.T, w = An();
        try {
          return ce(2), mt.T = null, t(e, l, o, f);
        } finally {
          ce(w), mt.T = p, Nt === 0 && (tr = Me() + 500);
        }
      }, Et.findAllNodes = oo, Et.findBoundingRects = function(t, e) {
        if (!Kl) throw Error(i(363));
        e = oo(t, e), t = [];
        for (var l = 0; l < e.length; l++)
          t.push(i0(e[l]));
        for (e = t.length - 1; 0 < e; e--) {
          l = t[e];
          for (var o = l.x, f = o + l.width, p = l.y, w = p + l.height, D = e - 1; 0 <= D; D--)
            if (e !== D) {
              var I = t[D], tt = I.x, lt = tt + I.width, nt = I.y, it = nt + I.height;
              if (o >= tt && p >= nt && f <= lt && w <= it) {
                t.splice(e, 1);
                break;
              } else if (o !== tt || l.width !== I.width || it < p || nt > w) {
                if (!(p !== nt || l.height !== I.height || lt < o || tt > f)) {
                  tt > o && (I.width += tt - o, I.x = o), lt < f && (I.width = f - tt), t.splice(e, 1);
                  break;
                }
              } else {
                nt > p && (I.height += nt - p, I.y = p), it < w && (I.height = w - nt), t.splice(e, 1);
                break;
              }
            }
        }
        return t;
      }, Et.findHostInstance = cf, Et.findHostInstanceWithNoPortals = function(t) {
        return t = u(t), t = t !== null ? b(t) : null, t === null ? null : Yl(t.stateNode);
      }, Et.findHostInstanceWithWarning = function(t) {
        return cf(t);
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
      }, Et.flushSyncWork = Yd, Et.focusWithin = function(t, e) {
        if (!Kl) throw Error(i(363));
        for (t = ro(t), e = Ud(t, e), e = Array.from(e), t = 0; t < e.length; ) {
          var l = e[t++], o = l.tag;
          if (!Vl(l)) {
            if ((o === 5 || o === 26 || o === 27) && u0(l.stateNode))
              return !0;
            for (l = l.child; l !== null; )
              e.push(l), l = l.sibling;
          }
        }
        return !1;
      }, Et.getFindAllNodesFailureDescription = function(t, e) {
        if (!Kl) throw Error(i(363));
        var l = 0, o = [];
        t = [ro(t), 0];
        for (var f = 0; f < t.length; ) {
          var p = t[f++], w = p.tag, D = t[f++], I = e[D];
          if ((w !== 5 && w !== 26 && w !== 27 || !Vl(p)) && (so(p, I) && (o.push(io(I)), D++, D > l && (l = D)), D < e.length))
            for (p = p.child; p !== null; )
              t.push(p, D), p = p.sibling;
        }
        if (l < e.length) {
          for (t = []; l < e.length; l++)
            t.push(io(e[l]));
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
          version: qg,
          rendererPackageName: Lg,
          currentDispatcherRef: mt,
          reconcilerVersion: "19.2.0"
        };
        if (hf !== null && (t.rendererConfig = hf), typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u") t = !1;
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
        t = oo(t, e);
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
      }, Et.startHostTransition = function(t, e, l, o) {
        if (t.tag !== 5) throw Error(i(476));
        var f = Xu(t).queue;
        Qu(
          t,
          f,
          e,
          Za,
          l === null ? s : function() {
            var p = Xu(t);
            return p.next === null && (p = t.alternate.memoizedState), Rl(
              t,
              p.next.queue,
              {},
              Be()
            ), l(o);
          }
        );
      }, Et.updateContainer = function(t, e, l, o) {
        var f = e.current, p = Be();
        return uf(
          f,
          p,
          t,
          e,
          l,
          o
        ), p;
      }, Et.updateContainerSync = function(t, e, l, o) {
        return uf(
          e.current,
          2,
          t,
          e,
          l,
          o
        ), 2;
      }, Et;
    }, n.exports.default = n.exports, Object.defineProperty(n.exports, "__esModule", { value: !0 });
  })(nc)), nc.exports;
}
var sm;
function iv() {
  return sm || (sm = 1, ec.exports = sv()), ec.exports;
}
var ov = iv();
const Ap = /* @__PURE__ */ Ic(ov);
var cv = jp(), rc = { exports: {} }, Un = {};
/**
 * @license React
 * react-reconciler-constants.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var im;
function uv() {
  return im || (im = 1, Un.ConcurrentRoot = 1, Un.ContinuousEventPriority = 8, Un.DefaultEventPriority = 32, Un.DiscreteEventPriority = 2, Un.IdleEventPriority = 268435456, Un.LegacyRoot = 0, Un.NoEventPriority = 0), Un;
}
var om;
function dv() {
  return om || (om = 1, rc.exports = uv()), rc.exports;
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
const Op = ["accent", "panel-bg", "surface-0", "surface-1", "surface-dim", "overlay-0", "overlay-1", "text", "subtext-0", "mauve", "green", "yellow", "red", "blue", "teal", "peach", "backdrop", "card-bg"], Sc = 16, kr = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active"]), fv = [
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
], cm = {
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
}, Ec = ["font-size", "color", ...new Set([...Object.keys(Rp), ...Object.keys(Dp)].filter((n) => n !== "font-size" && n !== "color"))], pv = new Set(Ec);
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
function Nc(n, a, r = 0) {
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
    const m = n.slice(c + 4, u - 1), b = be(m, ","), v = b[0].trim(), h = b.length > 1 ? m.slice(m.indexOf(",") + 1).trim() : null;
    let g = a(v);
    if ((g == null || g === "initial") && (g = h), g == null) return null;
    const y = Nc(g, a, r + 1);
    if (y === null) return null;
    s += y, i = u;
  }
}
function hv(n) {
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
  const r = hv(n.trim().replace(/env\(\s*safe-area-inset-(?:top|right|bottom|left)\s*(?:,[^()]*)?\)/gi, "0px"));
  if (!r) return null;
  let s = 0;
  const i = ({ num: g, unit: y }) => {
    switch (y) {
      case "":
        return { px: 0, pct: 0, num: g, unitless: !0 };
      case "px":
        return { px: g, pct: 0, num: 0 };
      case "rem":
        return { px: g * Sc, pct: 0, num: 0 };
      case "em":
        return { px: g * (a.fontSize ?? Sc), pct: 0, num: 0 };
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
      return g.fn === "min" ? y.reduce((C, G) => T(G) < T(C) ? G : C) : g.fn === "max" ? y.reduce((C, G) => T(G) > T(C) ? G : C) : g.fn === "clamp" && y.length === 3 ? T(y[1]) < T(y[0]) ? y[0] : T(y[1]) > T(y[2]) ? y[2] : y[1] : null;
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
function zc(n, a) {
  const r = n.trim().toLowerCase();
  if (/^(auto|none|normal|fit-content|max-content|min-content|medium|thin|thick)$/.test(r))
    return r === "thin" ? { px: 1 } : r === "medium" ? { px: 3 } : r === "thick" ? { px: 5 } : r;
  const s = ma(r, a);
  return s ? s.unitless ? s.num === 0 ? { px: 0 } : { expr: n.trim() } : s.pct && (s.px || s.num) ? { expr: n.trim() } : s.pct ? { pct: s.pct } : { px: gv(s.px) } : { expr: n.trim() };
}
const gv = (n) => Number.isFinite(n) ? n : n > 0 ? 34e37 : -34e37, Ms = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0"), bv = ([n, a, r, s]) => `#${Ms(n)}${Ms(a)}${Ms(r)}${Ms(s * 255)}`;
function um(n) {
  const a = n.slice(1), r = a.length <= 4 ? a.split("").map((i) => i + i).join("") : a;
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(r)) return null;
  const s = (i) => parseInt(r.slice(i, i + 2), 16);
  return [s(0), s(2), s(4), r.length === 8 ? s(6) / 255 : 1];
}
function Is(n, a) {
  const r = n.trim().toLowerCase();
  if (r === "currentcolor") return "currentcolor";
  const s = /^perchtoken\(([a-z0-9-]+)\)$/.exec(r);
  if (s) {
    const b = a(s[1]), v = b && um(b);
    return v ? { rgba: v, token: s[1] } : null;
  }
  if (r.startsWith("#")) {
    const b = um(r);
    return b ? { rgba: b, token: null } : null;
  }
  if (cm[r]) return { rgba: [...cm[r]], token: null };
  const i = /^(rgba?|color-mix)\((.*)\)$/s.exec(r);
  if (!i) return null;
  if (i[1] === "color-mix") {
    const b = be(i[2], ",");
    if (b.length !== 3 || !/^in\s+(srgb|srgb-linear|oklab|lab|oklch|lch|hsl|xyz)/.test(b[0])) return null;
    const v = (H) => {
      const j = be(H), L = j.findIndex((q) => /%$/.test(q)), A = L >= 0 ? parseFloat(j[L]) / 100 : null;
      return { color: Is(j.filter((q, W) => W !== L).join(" "), a), pct: A };
    }, h = v(b[1]), g = v(b[2]);
    if (!h.color || !g.color || h.color === "currentcolor" || g.color === "currentcolor") return null;
    let y = h.pct, k = g.pct;
    y === null && k === null ? (y = 0.5, k = 0.5) : y === null ? y = 1 - k : k === null && (k = 1 - y);
    const T = y + k, C = T < 1 ? T : 1;
    y /= T, k /= T;
    const [G, S, Z, K] = h.color.rgba, [V, $, _, x] = g.color.rgba, N = K * y + x * k, R = (H, j) => N === 0 ? 0 : (H * K * y + j * x * k) / N, z = [R(G, V), R(S, $), R(Z, _), N * C], O = x === 0 ? h.color.token : K === 0 ? g.color.token : null;
    return { rgba: z, token: O };
  }
  const c = i[2].includes(",") ? be(i[2], ",") : be(i[2].replace("/", " / ")).filter((b) => b !== "/");
  if (c.length < 3) return null;
  const d = (b) => b.endsWith("%") ? parseFloat(b) / 100 * 255 : parseFloat(b), u = c[3] === void 0 ? 1 : c[3].endsWith("%") ? parseFloat(c[3]) / 100 : parseFloat(c[3]), m = [d(c[0]), d(c[1]), d(c[2]), u];
  return m.some((b) => Number.isNaN(b)) ? null : { rgba: m, token: null };
}
const dr = ["top", "right", "bottom", "left"], vv = ["top-left", "top-right", "bottom-right", "bottom-left"], js = (n) => [n[0], n[1] ?? n[0], n[2] ?? n[0], n[3] ?? n[1] ?? n[0]], dm = /* @__PURE__ */ new Set(["none", "hidden", "solid", "dashed", "dotted", "double", "groove", "ridge", "inset", "outset"]);
function Tc(n, a) {
  const r = a.trim(), s = () => be(r);
  switch (n) {
    case "padding":
    case "margin": {
      const i = js(s());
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
      const i = js(s());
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
      const i = n.split("-")[1], c = js(s());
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
        for (const m of s())
          dm.has(m) ? d = m : /^(thin|medium|thick|-?[\d.]|calc\()/.test(m) ? c = m : u = m;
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
      const i = js(be(r.split("/")[0]));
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
      return r === "none" ? [["background-color", "transparent"], ["background-image", "none"]] : Is(r, () => "#000000") ? [["background-color", r], ["background-image", "none"]] : [["background-color", "transparent"], ["background-image", r]];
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
      return Tc("gap", r);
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
        dm.has(u) || u === "auto" ? c = u : /^(thin|medium|thick|-?[\d.]|calc\()/.test(u) ? i = u : d = u;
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
      return [[n, r]];
  }
}
function yv(n, a) {
  return n ? be(n, ",").some((r) => {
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
          const T = zc(k, { viewport: a });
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
        const h = v[1] === "width" ? a.width : a.height, g = zc(v[3], { viewport: a }), y = typeof g == "object" && "px" in g ? g.px : NaN;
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
function xv(n, a) {
  const r = a[a.length - 1].compound;
  return mi(r)[0] ?? n;
}
function wv(n) {
  const a = (r) => r.some((s) => kr.has(s.name) || (s.list ?? []).some((i) => i.some(({ compound: c }) => a(c.pseudos))));
  return a(n[n.length - 1].compound.pseudos);
}
function _v(n) {
  const a = /* @__PURE__ */ new Set(), r = /* @__PURE__ */ new Set(), s = (i, c) => {
    i.forEach(({ compound: d }, u) => {
      const m = c && u === i.length - 1;
      for (const b of d.pseudos)
        if (kr.has(b.name) && (m ? a : r).add(b.name), b.list && b.name !== "not") for (const v of b.list) s(v, m);
    });
  };
  return s(n, !0), { subject: a, ancestor: r };
}
function mi(n) {
  const a = [...n.classes];
  for (const r of n.pseudos)
    if (!(r.name !== "is" && r.name !== "where"))
      for (const s of r.list) s.length === 1 && a.push(...mi(s[0].compound));
  return a;
}
function kv(n, a) {
  const r = (s, i) => {
    s.forEach(({ compound: c }, d) => {
      const u = i && d === s.length - 1, m = c.pseudos.filter((b) => kr.has(b.name)).map((b) => b.name);
      if (!u) for (const b of m) for (const v of mi(c)) a.add(`${b}:${v}`);
      for (const b of c.pseudos) if (b.list && b.name !== "not") for (const v of b.list) r(v, u);
    });
  };
  r(n, !0);
}
function Sv(n, a) {
  const r = (i, c = /* @__PURE__ */ new Set()) => {
    for (const d of i.pseudos) {
      kr.has(d.name) && c.add(d.name);
      for (const u of d.list ?? []) for (const m of u) r(m.compound, c);
    }
    return c;
  }, s = (i, c) => {
    i.forEach(({ compound: d }, u) => {
      if (u === i.length - 1) {
        for (const b of d.pseudos) for (const v of b.list ?? []) s(v);
        return;
      }
      const m = mi(d);
      for (const b of r(d)) for (const v of m.length ? m : ["*"]) a.add(`${b}:${v}`);
    });
  };
  s(n);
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
        for (const h of $c(u)) {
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
        const g = h.reads ??= Cc(h.steps);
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
        const b = m.reads ??= Cc(m.steps);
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
function Bp(n, a, r) {
  if (n.tag && n.tag !== "*" && n.tag !== a) return !1;
  for (const s of n.classes) if (!r.has(s)) return !1;
  for (const s of n.pseudos) {
    if (s.name === "has") return !0;
    if (s.name === "root" && a !== "html" || (s.name === "where" || s.name === "is") && s.list.every((i) => i.length === 1 && !Bp(i[0].compound, a, r))) return !1;
  }
  return !0;
}
const Nv = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "nth-child"]);
function zv(n) {
  const a = [];
  for (let r = n.length - 1; r > 0 && !(n[r].combinator !== " " && n[r].combinator !== ">"); r--)
    a.push(...n[r - 1].compound.classes);
  return a;
}
function Hp(n) {
  const a = n.parentElement;
  if (!a) return Tv;
  const r = Hp(a), s = n.aboveCache;
  if (s && s.parent === a && s.name === a.className && s.base === r) return s.set;
  const i = a.classSet, c = i.size === 0 ? r : /* @__PURE__ */ new Set([...r, ...i]);
  return n.aboveCache = { parent: a, name: a.className, base: r, set: c }, c;
}
const Tv = /* @__PURE__ */ new Set();
function Cv(n) {
  if (n.length !== 1) return !1;
  const { compound: a } = n[0];
  return !a.id && !a.attrs.length && a.pseudos.every((r) => kr.has(r.name) && r.name !== "focus-within");
}
function Up(n, a) {
  for (const { compound: r } of n) {
    for (const s of r.attrs) a.add(s.name);
    for (const s of r.pseudos) for (const i of s.list ?? []) Up(i, a);
  }
}
function Cc(n, a = !0, r = { anc: !1, pos: !1, nth: !1, ancPos: !1, has: !1, focusWithin: !1 }) {
  return n.forEach((s, i) => {
    const c = a && i === n.length - 1;
    c || (r.anc = !0);
    for (const d of s.compound.pseudos)
      if (Nv.has(d.name) && (c ? r.pos = !0 : r.ancPos = !0, d.name === "nth-child" && c && (r.nth = !0)), d.name === "has" && (r.has = !0), d.name === "focus-within" && (r.focusWithin = !0), d.list && d.name !== "has") for (const u of d.list) Cc(u, c, r);
  }), r;
}
const Mv = /* @__PURE__ */ new Set(["opacity", "z-index", "flex-grow", "flex-shrink", "font-weight", "line-height", "flex", "order", "-webkit-line-clamp", "zoom"]);
function fm(n) {
  if (!n || typeof n != "object") return [];
  const a = [];
  for (const [r, s] of Object.entries(n)) {
    if (s == null || s === "" || typeof s == "boolean") continue;
    const i = r.startsWith("--") ? r : r.replace(/[A-Z]/g, (d) => `-${d.toLowerCase()}`).replace(/^(webkit|moz|ms)-/, "-$1-"), c = typeof s == "number" && s !== 0 && !Mv.has(i) && !i.startsWith("--") ? `${s}px` : String(s);
    a.push([i, c]);
  }
  return a;
}
const jv = { className: "class", htmlFor: "for", tabIndex: "tabindex" };
function mm(n) {
  if (n.tagName !== "svg") return [];
  const a = [];
  for (const r of ["width", "height"]) {
    const s = n.getAttribute(r);
    s !== null && a.push([r, /^[\d.]+$/.test(s) ? `${s}px` : s]);
  }
  return a;
}
const Av = (n, a) => n.important - a.important || n.origin - a.origin || n.layer - a.layer || n.specificity[0] - a.specificity[0] || n.specificity[1] - a.specificity[1] || n.specificity[2] - a.specificity[2] || n.order - a.order;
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
    const r = mm(a), s = fm(a.inlineStyle ?? a.props?.style);
    return `${this.signature(a)}|${r.length ? JSON.stringify(r) : ""}|${s.length ? JSON.stringify(s) : ""}|${+!!a.hidden}`;
  }
  /** `matching` without the memo; with `live` true only the rules that read descendants or focus, false the others. */
  match(a, r, s = null, i = null, c = null) {
    const u = { state: (T, C, G) => {
      if (C === "disabled") return !!T.props?.disabled && ["button", "input", "select", "textarea", "fieldset"].includes(T.tagName);
      if (C === "enabled") return !T.props?.disabled && ["button", "input", "select", "textarea"].includes(T.tagName);
      if (C === "checked") return !!T.props?.checked;
      if (r === "*") return !0;
      if (C === "focus-within") {
        const S = T.ownerDocument?.activeElement;
        return !!S && S !== T.ownerDocument.body && typeof T.contains == "function" && T.contains(S);
      }
      return G ? r.has(C) : C === "focus-visible" ? !!T.state?.focus && !T.state?.pointerFocus : !!T.state?.[C];
    }, pseudo: s }, m = c === null ? this.sheet.candidates(a, s) : this.sheet.candidates(a, s, c), b = `${a.tagName} ${a.className}|${s ?? ""}|${c ?? ""}|${r === "*" ? "*" : [...r].sort().join(",")}`;
    let v = this.ownMatches.get(b);
    v || (v = new Set(m.filter((T) => T.own && this.mediaHolds(T) && vc(a, T.steps, u))), this.ownMatches.set(b, v));
    let h = null;
    const g = (T) => T.above.length ? (h ??= Hp(a), T.above.every((C) => h.has(C))) : !0, y = i && r !== "*" ? i[s ?? ""] ??= /* @__PURE__ */ new Map() : null, k = (T) => this.mediaHolds(T) && g(T) && vc(a, T.steps, u);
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
    const d = this.matching(a, s, i, c), u = i ? [] : mm(a), m = i ? [] : fm(a.inlineStyle ?? a.props?.style);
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
      const x = Nc(b.get(_), g);
      return h.delete(_), b.delete(_), m.set(_, x), (!d[_] || d[_].inherits) && (u[_] = x), x;
    };
    for (const _ of [...b.keys()]) g(_);
    const y = /* @__PURE__ */ new Map();
    for (const _ of c) {
      if (_.prop.startsWith("--")) continue;
      const x = Nc(_.value, v);
      if (x === null) {
        for (const [N] of Tc(_.prop, "unset")) y.set(N, { value: "unset", source: _.source, origin: _.origin });
        continue;
      }
      for (const [N, R] of Tc(_.prop, x)) y.set(N, { value: R, source: _.source, origin: _.origin });
    }
    const k = {}, T = {}, C = /* @__PURE__ */ new Set(), G = /* @__PURE__ */ new Set(), S = i?.values, Z = { fontSize: S?.["font-size"] ?? Sc, viewport: this.viewport }, K = (_, x) => {
      if (/currentcolor/i.test(x)) return this.parseValue(_, x, Z, k, S);
      const N = `${_}\0${x}\0${Z.fontSize}`;
      let R = this.parsed.get(N);
      return R === void 0 && this.parsed.set(N, R = this.parseValue(_, x, Z, k, S)), R;
    }, V = y.size ? [...Ec, ...[...y.keys()].filter((_) => !pv.has(_))] : Ec;
    for (const _ of V) {
      const x = y.get(_);
      let N = x?.value;
      const R = mv.has(_);
      if ((N === void 0 || N === "unset" || N === "revert" || N === "revert-layer") && (N = R ? "inherit" : "initial"), x && (T[_] = x.source, x.origin !== 0 && C.add(_)), N === "inherit" && S && _ in S) {
        k[_] = S[_], G.add(_);
        continue;
      }
      (N === "inherit" || N === "initial") && (N = R ? Dp[_] : Rp[_]), k[_] = K(_, N), _ === "font-size" && (Z.fontSize = k["font-size"]);
    }
    for (const _ of dr) {
      const x = k[`border-${_}-style`];
      (x === "none" || x === "hidden") && (k[`border-${_}-width`] = { px: 0 });
    }
    k["outline-style"] === "none" && (k["outline-width"] = { px: 0 });
    const $ = S?.display;
    return ($ === "flex" || $ === "inline-flex" || $ === "grid" || $ === "inline-grid") && k.position !== "absolute" && k.position !== "fixed" && (k.display = pm(k.display)), (k.position === "absolute" || k.position === "fixed") && (k.display = pm(k.display)), { values: k, sources: T, own: C, inherited: G, customs: u };
  }
  parseValue(a, r, s, i, c) {
    const d = String(r).trim();
    switch (a) {
      case "font-size": {
        const u = d.toLowerCase(), m = { "xx-small": 9, "x-small": 10, small: 13, medium: 16, large: 18, "x-large": 24, "xx-large": 32 };
        if (m[u]) return m[u];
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
        const m = parseFloat(u);
        return Number.isFinite(m) ? m : 400;
      }
      case "line-height": {
        const u = d.toLowerCase();
        if (u === "normal") return { normal: !0 };
        const m = ma(u, { fontSize: s.fontSize, viewport: s.viewport });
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
        const u = Is(d, (m) => this.themeHex(m));
        return u === "currentcolor" || !u ? c?.color ?? { rgba: [0, 0, 0, 1], token: null } : u;
      }
      case "background-color":
      case "border-top-color":
      case "border-right-color":
      case "border-bottom-color":
      case "border-left-color":
      case "outline-color": {
        const u = Is(d, (m) => this.themeHex(m));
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
        return zc(d, s);
      default:
        return d.toLowerCase().startsWith("var(") ? d : /^[a-z-]+$/i.test(d) ? d.toLowerCase() : d;
    }
  }
}
function pm(n) {
  return n === "inline" || n === "inline-block" || n === "contents" ? "block" : n === "inline-flex" ? "flex" : n === "inline-grid" ? "grid" : n;
}
const Ps = (n) => n && n.rgba ? { value: bv(n.rgba), token: n.token ?? null } : null, Rv = { 9.28: 11, 9.92: 12, 10.4: 12, 10.88: 13, 11: 13, 11.2: 13, 11.52: 13, 12: 15, 12.5: 15, 13: 16, 14: 17, 16: 19 };
function Dv(n, a) {
  const r = a?.(n);
  if (Number.isFinite(r)) return r;
  const s = Math.round(n * 100) / 100;
  return Rv[s] ?? Math.round(n * 1.2);
}
function mr(n, a) {
  const r = n["line-height"], s = n["font-size"];
  return r.normal ? Dv(s, a) : r.factor !== void 0 ? r.factor * s : r.px;
}
const Bv = (n) => be(n, ",").map((a) => a.trim().replace(/^["']|["']$/g, "")).join(", ");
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
const Hv = "perch-native-description/1", Ve = Symbol("display"), ti = {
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
for (const n of Uv) ti[n] = /^(w|h|min_|max_|top|right|bottom|left)/.test(n) ? "auto" : 0;
ti.rounded = 0;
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
]), Lv = /(-apple-system|blinkmacsystemfont|system-ui|segoe ui|sans-serif|times)/i, Gv = /(ui-monospace|sfmono|sf mono|menlo|monospace)/i, Yv = /^\s*["']?(ui-monospace|sfmono-regular|sf mono)["']?\s*(,|$)/i, Kv = (n) => Yv.test(n ?? "") ? ".AppleSystemUIFontMonospaced" : Gv.test(n) ? "Menlo" : /^\s*system-ui\s*$/i.test(n ?? "") ? ".AppleSystemUIFont" : Lv.test(n) ? ".SystemUIFont" : Bv(n).split(",")[0].trim(), qp = {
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
}, hm = Object.keys(qp), gm = Object.fromEntries(Object.entries(qp).flatMap(([n, a], r) => a.map((s) => [s, 1 << r]))), bm = { pointerdown: "mouse_down", mousedown: "mouse_down", click: "click", keydown: "key_down", pointerup: "mouse_up", mouseup: "mouse_up" }, Sr = (n) => {
  const a = n.props["data-testid"];
  if (a) return `${n.tagName}[data-testid="${a}"]`;
  if (n.props.id) return `${n.tagName}#${n.props.id}`;
  const r = n.classList.find((i) => !i.includes(":") && !i.includes("[")) ?? n.classList[0];
  if (r) return `${n.tagName}.${r}`;
  const s = n.parentElement;
  return s && s.tagName !== "body" ? `${Sr(s)} > ${n.tagName}` : n.tagName;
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
const Ln = (n) => {
  if (n != null) {
    if (typeof n == "string") return n === "auto" || n === "none" || n === "normal" ? "auto" : void 0;
    if ("px" in n) return Math.round(Math.min(Math.max(n.px, -9999), 9999) * 100) / 100;
    if ("pct" in n) return `${Math.round(n.pct * 1e3) / 1e3}%`;
  }
}, sc = /^(text|search|url|email|tel|password|number)$/, Qv = 162.13 / 12.8;
function Xv(n, a) {
  const r = typeof n == "object" && /^min\((.*)\)$/.exec(String(n?.expr ?? "").trim());
  if (!r) return;
  const s = be(r[1], ",").map((i) => ma(i.trim(), { fontSize: a })).filter((i) => i && !i.pct && !i.num).map((i) => i.px);
  return s.length ? Math.min(...s) : void 0;
}
function Zv(n, a) {
  if (typeof n != "object" || !n?.expr) return !1;
  const r = ma(n.expr, { fontSize: a["font-size"] }), s = (a["margin-left"]?.px ?? NaN) + (a["margin-right"]?.px ?? NaN);
  return !!r && !r.num && r.pct === 100 && Math.abs(r.px + s) < 0.01;
}
function Lp(n) {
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
function vm(n, a, r, s = !1) {
  const i = n.values, c = Lp(i);
  if (c?.length === 0) return;
  const d = i.transform && i.transform !== "none" ? "transform" : "translate", u = { fontSize: i["font-size"] }, m = (h, g) => {
    const y = ma(h, u);
    if (!(!y || y.unitless && y.num))
      return y.pct ? typeof g == "number" ? y.px + y.pct / 100 * g : void 0 : y.px;
  }, b = c ? m(c[0], a.w) : void 0, v = c ? m(c[1], a.h) : void 0;
  if (b === void 0 || v === void 0) {
    const h = !s && c ? c.map((g) => ma(g, u)) : null;
    if (h?.every((g) => g && !(g.unitless && g.num))) {
      a[Gp] = h.map((g) => [g.px, g.pct ?? 0]);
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
const Gp = Symbol("perch.shift");
function Jv(n, a, r) {
  const s = n.ownerDocument, i = s?.measure?.(n) ?? null;
  if (i) {
    const [[d, u], [m, b]] = r, v = d + u / 100 * i.width, h = m + b / 100 * i.height;
    v && (a.ml = (typeof a.ml == "number" ? a.ml : 0) + v), h && (a.mt = (typeof a.mt == "number" ? a.mt : 0) + h);
  }
  const c = i ? `${i.width}x${i.height}` : "";
  c === n.shiftSeen ? n.shiftTries = 0 : (n.shiftTries ?? 0) < Np && s?.retries && (n.shiftSeen = c, n.shiftTries = (n.shiftTries ?? 0) + 1, s.retries.push(() => s.afterCommit?.()));
}
function ei(n, a, r = null) {
  const s = n.values, i = {}, c = (K) => n.sources[K], d = (K) => n.sources[K] !== void 0, u = s.display;
  u === "none" ? i.display = "hidden" : u === "flex" || u === "inline-flex" ? i.display = "flex" : (u === "grid" || u === "inline-grid") && (i.display = "flex", i.flex_direction = "col", a("approximated", "display", u, c("display"), "one-column flex column"), s["grid-template-columns"] && s["grid-template-columns"] !== "none" && a("unsupported", "grid-template-columns", s["grid-template-columns"], c("grid-template-columns"))), n.element.hidden && (i.display = "hidden");
  const m = i.display === "flex";
  if (m && i.flex_direction !== "col") {
    const K = { row: "row", column: "col", "row-reverse": "row_reverse", "column-reverse": "col_reverse" }[s["flex-direction"]] ?? "row";
    i.flex_direction = K;
  }
  if (m) {
    (s["flex-wrap"] === "wrap" || s["flex-wrap"] === "wrap-reverse") && (i.flex_wrap = "wrap");
    const K = u === "grid" || u === "inline-grid", V = { "flex-start": "start", start: "start", "self-start": "start", "flex-end": "end", end: "end", "self-end": "end", center: "center", baseline: "baseline", "first baseline": "baseline" }[s["align-items"]];
    V && (i.items = V);
    let $ = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", "space-between": "between", "space-around": "around", "space-evenly": "evenly" }[s["justify-content"]];
    if (K) {
      const N = { center: "center", end: "end", "flex-end": "end", start: "start", "flex-start": "start" }[s["justify-items"]];
      N && (i.items = N), s["align-items"] === "center" && ($ = "center");
    }
    $ && (i.justify = $);
    const _ = Ln(s["row-gap"]), x = Ln(s["column-gap"]);
    typeof _ == "number" && _ && (i.gap_y = _), typeof x == "number" && x && !K && (i.gap_x = x);
  }
  s["flex-grow"] && (i.flex_grow = s["flex-grow"]), s["flex-shrink"] !== 1 && (i.flex_shrink = s["flex-shrink"]);
  const b = Ln(s["flex-basis"]);
  b !== void 0 && b !== "auto" && (i.flex_basis = b);
  const v = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", baseline: "baseline", stretch: "stretch" }[s["align-self"]];
  v && (i.self = v);
  for (const [K, V] of [["w", "width"], ["h", "height"], ["min_w", "min-width"], ["min_h", "min-height"], ["max_w", "max-width"], ["max_h", "max-height"]]) {
    const $ = s[V], _ = Ln($);
    if (_ === void 0 && V === "width" && Zv($, s)) {
      i.self = "stretch", a("approximated", V, $.expr, c(V), "stretched across its parent, inside its margins");
      continue;
    }
    const x = _ === void 0 && /^max-/.test(V) ? Xv($, s["font-size"]) : void 0;
    if (x !== void 0) {
      i[K] = x, a("approximated", V, $.expr, c(V), "the fixed bound of min()");
      continue;
    }
    if (_ === void 0) {
      typeof $ == "object" && $.expr ? a("unsupported", V, $.expr, c(V), "no calc() in the engine") : typeof $ == "string" && !["auto", "none"].includes($) && a("unsupported", V, $, c(V));
      continue;
    }
    _ !== "auto" && (i[K] = _);
  }
  typeof i.h == "number" && typeof i.max_h == "number" && i.h > i.max_h && (i.h = i.max_h);
  const h = ["top", "right", "bottom", "left"];
  for (const K of h) {
    const V = K[0];
    for (const [$, _] of [["p", "padding"], ["m", "margin"]]) {
      const x = s[`${_}-${K}`], N = Ln(x);
      if (N === void 0) {
        x?.expr && a("unsupported", `${_}-${K}`, x.expr, c(`${_}-${K}`), "no calc() in the engine");
        continue;
      }
      N !== 0 && (i[`${$}${V}`] = N);
    }
  }
  const g = s.position;
  if (g === "absolute" || g === "fixed") {
    i.position = "absolute", g === "fixed" && a("approximated", "position", "fixed", c("position"), "absolute in the overlay layer");
    for (const K of h) {
      const V = Ln(s[K]);
      V !== void 0 && V !== "auto" && (i[K] = V);
    }
    if (g === "fixed" && r && i.w === void 0 && i.right === void 0 && typeof i.left == "number") {
      const K = r.width - i.left - (typeof i.ml == "number" ? i.ml : 0) - (typeof i.mr == "number" ? i.mr : 0);
      i.max_w = typeof i.max_w == "number" ? Math.min(i.max_w, K) : K;
    }
    vm(n, i, a);
  } else g === "sticky" ? a("unsupported", "position", "sticky", c("position")) : Lp(s)?.length !== 0 && (i.position = "relative", vm(n, i, a, !0));
  s["z-index"] !== "auto" && d("z-index") && a("unsupported", "z-index", s["z-index"], c("z-index"), "paint order is tree order");
  for (const [K, V] of [["overflow_x", "overflow-x"], ["overflow_y", "overflow-y"]]) {
    const $ = s[V];
    $ === "hidden" || $ === "clip" ? i[K] = "hidden" : ($ === "auto" || $ === "scroll") && (i[K] = "scroll");
  }
  const y = (K) => K === "hidden" || K === "auto" || K === "scroll";
  y(s["overflow-x"]) && !i.overflow_y && (i.overflow_y = "hidden"), y(s["overflow-y"]) && !i.overflow_x && (i.overflow_x = "hidden"), (s.visibility === "hidden" || s.visibility === "collapse") && (i.visibility = "invisible");
  const k = s["background-color"];
  k?.unreadable ? a("unsupported", "background-color", k.unreadable, c("background-color")) : k?.rgba && k.rgba[3] > 0 && (i.bg = Ps(k)), s["background-image"] && s["background-image"] !== "none" && a("unsupported", "background-image", s["background-image"], c("background-image"));
  const T = h.map((K) => Ln(s[`border-${K}-width`]) || 0), C = [];
  h.forEach((K, V) => {
    if (!T[V]) return;
    i[`border_${K[0]}`] = T[V];
    const $ = s[`border-${K}-style`];
    $ !== "solid" && a("approximated", `border-${K}-style`, $, c(`border-${K}-style`), "drawn solid");
    const _ = Ps(s[`border-${K}-color`]);
    _ && C.push(_);
  }), C.length && (i.border_color = C[0], C.some((K) => K.value !== C[0].value) && a("approximated", "border-color", C.map((K) => K.value).join(" "), c("border-top-color"), "one border colour"));
  const G = (K) => {
    const V = Ln(s[`border-${K}-radius`]) || 0;
    if (typeof V != "string") return V;
    const $ = parseFloat(V) / 100, _ = [i.w, i.h].filter((x) => typeof x == "number");
    return V === "auto" || !($ > 0) ? 0 : _.length ? Math.round(Math.min($, 0.5) * Math.min(..._) * 100) / 100 : 9999;
  }, S = ["top-left", "top-right", "bottom-right", "bottom-left"].map(G);
  S.every((K) => K === S[0]) ? S[0] && (i.rounded = S[0]) : ["tl", "tr", "br", "bl"].forEach((K, V) => {
    S[V] && (i[`rounded_${K}`] = S[V]);
  }), s.opacity !== 1 && (i.opacity = Math.round(s.opacity * 1e3) / 1e3);
  const Z = s["box-shadow"];
  if (Z && Z !== "none" && be(Z, ",").some((K) => !/^0(px)?\s+0(px)?\s+(0(px)?\s+)?(0(px)?\s+)?(#0000|transparent|rgba?\(0,\s*0,\s*0,\s*0\))/.test(K.trim())) && (i.shadow = "lg", a("approximated", "box-shadow", Z, c("box-shadow"), "the engine's large shadow preset")), s.cursor && s.cursor !== "auto" && !n.inherited.has("cursor")) {
    const K = { pointer: "pointer", default: "default", text: "text", move: "move", "not-allowed": "not_allowed", grab: "move", grabbing: "move" }[s.cursor];
    K ? i.cursor = K : a("unsupported", "cursor", s.cursor, c("cursor"));
  }
  return s["text-overflow"] === "ellipsis" && (i.text_ellipsis = !0), s["text-decoration-line"] === "underline" ? i.underline = !0 : s["text-decoration-line"] && s["text-decoration-line"] !== "none" && a("unsupported", "text-decoration-line", s["text-decoration-line"], c("text-decoration-line")), i;
}
const $v = { "tabular-nums": "tnum", "proportional-nums": "pnum", "lining-nums": "lnum", "oldstyle-nums": "onum", "slashed-zero": "zero", "diagonal-fractions": "frac", "stacked-fractions": "afrc", ordinal: "ordn" };
function Yp(n) {
  if (!n || n === "normal") return "";
  const a = String(n).trim().split(/\s+/).map((r) => $v[r]);
  return a.every(Boolean) ? a.join(",") : null;
}
function ni(n, a) {
  const r = n.values, s = r["line-height"];
  return {
    text_color: Ps(r.color),
    text_size: Math.round(r["font-size"] * 1e3) / 1e3,
    font_features: Yp(r["font-variant-numeric"]) ?? "",
    font_weight: r["font-weight"],
    line_height: s.factor !== void 0 ? { factor: s.factor } : { px: Math.round(mr(r, a) * 1e3) / 1e3 },
    font_family: Kv(r["font-family"]),
    italic: r["font-style"] === "italic" || r["font-style"] === "oblique",
    whitespace: r["white-space"] === "nowrap" || r["white-space"] === "pre" ? "nowrap" : "normal",
    text_align: { center: "center", right: "right", end: "right" }[r["text-align"]] ?? "left"
  };
}
const ym = (n, a) => n.factor !== void 0 ? n.factor * a : n.px, Pc = (n, a) => JSON.stringify(n) === JSON.stringify(a);
function ai(n, a, r) {
  const s = {}, i = (u, m) => m.some((b) => !n.inherited.has(b));
  for (const [u, m] of [["text_color", ["color"]], ["text_size", ["font-size"]], ["font_weight", ["font-weight"]], ["font_family", ["font-family"]], ["italic", ["font-style"]], ["whitespace", ["white-space"]], ["text_align", ["text-align"]], ["font_features", ["font-variant-numeric"]]])
    (i(u, m) || !Pc(a[u], r[u])) && (s[u] = a[u]);
  const c = ym(a.line_height, a.text_size), d = r.line_height ? ym(r.line_height, a.text_size) : NaN;
  return (i("line_height", ["line-height"]) || !(Math.abs(c - d) <= 1e-3)) && (s.line_height = a.line_height), s;
}
const Wv = (n, a) => ({ ...n, ...a });
function li(n, a) {
  const r = {};
  for (const [s, i] of Object.entries(n))
    i && typeof i == "object" && "value" in i ? (r[s] = i.value, i.token && (a[s] = i.token)) : s === "line_height" ? r[s] = i.factor !== void 0 ? Math.round(i.factor * 1e3) / 1e3 : `${i.px}px` : s === "italic" ? i && (r.italic = !0) : r[s] = i;
  return r.italic === !1 && delete r.italic, r;
}
function Kp(n, a) {
  const r = {};
  for (const s of /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)])) {
    const i = n[s], c = a[s];
    Pc(i, c) || (r[s] = c === void 0 ? s in ti ? ti[s] : null : c);
  }
  return r;
}
function xm(n, a) {
  const r = n.values;
  for (const [s, i] of Object.entries(n.sources)) {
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
        r["outline-style"] !== "none" && s === "outline-style" && a("unsupported", "outline", `${Ln(r["outline-width"])}px ${r["outline-style"]} ${Ps(r["outline-color"])?.value ?? ""}`.trim(), i, "no outline in the engine (no focus ring)");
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
function Fv(n, a, r, s) {
  const i = s.cascade.sheet.depends(n), c = n.ownerDocument?.activeElement, d = !!c && c !== n.ownerDocument.body;
  if (i.has || i.focusWithin && d || !s.cascade.pass) {
    const g = _m(n, a, r, s), y = wm(n);
    return g.meta = y.meta, y.events.length && (g.extra.events = y.events), g;
  }
  const u = s.cascade.parts ??= /* @__PURE__ */ new Map(), m = `${s.cascade.partKey(n)}|${a ? pr(a.values) : ""}|${r ? pr(r) : ""}`;
  let b = u.get(m);
  b || (u.size > 2e4 && u.clear(), b = _m(n, a, r, s), b.computed = { ...b.computed, element: { hidden: !!n.hidden } }, u.set(m, b));
  const v = { ...b.extra };
  v.group && (v.group = ri(n)), v.group_hover && (v.group_hover = v.group_hover.map((g, y) => {
    let k = n;
    for (let T = 0; T < b.groupsUp[y]; T++) k = k.parentNode;
    return { ...g, group: ri(k) };
  }));
  const h = wm(n);
  return h.events.length && (v.events = h.events), {
    ...b,
    extra: v,
    meta: h.meta,
    reports: b.reports.length ? b.reports.map(([g, y, k, T, , C]) => [g, y, k, T, Sr(n), C]) : b.reports
  };
}
function wm(n) {
  const a = n.props, r = {};
  let s = 0;
  for (const c in a) {
    const d = a[c];
    if (typeof d == "function") {
      s |= gm[c] ?? 0;
      continue;
    }
    if (Xp.has(c) || d === void 0 || d === null || typeof d == "object") continue;
    const u = c.startsWith("aria-") || c.startsWith("data-");
    if (d === !1 && !u) continue;
    const m = c === "htmlFor" ? "for" : c === "tabIndex" ? "tabindex" : c;
    r[m] = typeof d == "boolean" ? u ? String(d) : "" : String(d);
  }
  const i = [];
  if (s) for (let c = 0; c < hm.length; c++) s & 1 << c && i.push(hm[c]);
  return !(s & gm.onClick) && (_c(n) || n.tagName === "summary" && n.parentElement?.tagName === "details" || n.tagName === "a" && typeof a.href == "string" && /^https?:\/\/\S+$/.test(a.href)) && i.push("click"), { meta: { tag: n.tagName, get classes() {
    return n.classList;
  }, attrs: r }, events: i };
}
function _m(n, a, r, s) {
  const i = Sr(n), c = {}, d = s.cascade.compute(n, a, n.state?.focus ? new Set(n.state.pointerFocus ? ["focus"] : ["focus", "focus-visible"]) : /* @__PURE__ */ new Set(), null, c), u = s.cascade.matching(n, "*").filter((S) => S.states.subject.size), m = [];
  for (const [S, Z] of Iv)
    u.some((K) => Z.some((V) => K.states.subject.has(V))) && m.push([S, s.cascade.compute(n, a, new Set(Z), null, c)]);
  const b = `${pr(d.shared)}|${pr(r)}|${+!!d.element.hidden}|${m.map(([S, Z]) => `${S}${pr(Z.shared)}`).join(",")}`;
  let v = (s.cascade.styled ??= /* @__PURE__ */ new Map()).get(b);
  v || s.cascade.styled.set(b, v = t1(d, m, r, s));
  const { style: h, tokens: g, shift: y, childText: k } = v, T = v.reports.map(([S, Z, K, V, $]) => [S, Z, K, V, i, $]), C = { ...v.extra }, G = [];
  if (s.cascade.sheet.tracks(n, "hover") && (C.group = ri(n), C.track_hover = !0), s.cascade.sheet.readsAncestor(n, "hover"))
    for (let S = n.parentNode, Z = 1; S?.state; S = S.parentNode, Z++) {
      if (!s.cascade.sheet.tracks(S, "hover")) continue;
      const K = S.state.hover;
      S.state.hover = !0;
      let V;
      const $ = s.cascade.pass;
      s.cascade.pass = null;
      try {
        V = s.cascade.compute(n, a);
      } finally {
        S.state.hover = K, s.cascade.pass = $;
      }
      const _ = {}, x = li({ ...ei(V, () => {
      }), ...ai(V, ni(V, s.measure), r) }, _), N = Kp(h, x);
      if (!Object.keys(N).length) continue;
      const R = Object.fromEntries(Object.entries(_).filter(([z]) => z in N));
      (C.group_hover ??= []).push({ group: ri(S), style: N, ...Object.keys(R).length ? { tokens: R } : {} }), G.push(Z);
    }
  if (/tabular/.test(String(d.values["font-variant-numeric"] ?? "")) && (C.tabular = !0), /^(anywhere|break-word)$/.test(String(d.values["overflow-wrap"] ?? "")) && (C.break_anywhere = !0), v.scrolls) {
    const S = Number.parseFloat(d.customs?.["--scrollbar-size"] ?? "");
    S > 0 && (C.scrollbar = S);
  }
  return d.values["pointer-events"] !== "none" && a?.values["pointer-events"] === "none" && (C.blocks_pointer = !0), d.values["pointer-events"] === "none" && (C.pointer_none = !0), { computed: d, style: h, tokens: g, extra: C, reports: T, childText: k, shift: y, groupsUp: G };
}
const Iv = [["hover", ["hover"]], ["focus", ["focus", "focus-visible"]], ["active", ["active", "hover"]]], km = /* @__PURE__ */ new WeakMap();
let Pv = 0;
function pr(n) {
  let a = km.get(n);
  return a === void 0 && km.set(n, a = ++Pv), a;
}
function t1(n, a, r, s) {
  const i = [], c = (y, k, T, C, G) => i.push([y, k, T, C ?? "(user agent)", G]), d = {}, u = ei(n, c, s.viewport);
  xm(n, c);
  const m = ni(n, s.measure), b = ai(n, m, r), v = li({ ...u, ...b }, d), h = {}, g = {};
  for (const [y, k] of a) {
    const T = {}, C = li({ ...ei(k, () => {
    }), ...ai(k, ni(k, s.measure), r) }, T);
    y === "focus" && xm(k, c), g[y] = C;
    const G = Kp(y === "active" && g.hover ? g.hover : v, C);
    if (Object.keys(G).length) {
      h[y] = G;
      const S = Object.fromEntries(Object.entries(T).filter(([Z]) => Z in G));
      Object.keys(S).length && (h[`${y}_tokens`] = S);
    }
  }
  return { style: v, tokens: d, shift: u[Gp], childText: Wv(r, b), extra: h, scrolls: u.overflow_y === "scroll", reports: i };
}
function e1(n, a, r, s) {
  const i = { before: null, after: null };
  for (const c of ["before", "after"]) {
    if (!s.cascade.matching(n, /* @__PURE__ */ new Set(), c).length) continue;
    const d = s.cascade.compute(n, a, /* @__PURE__ */ new Set(), c), u = String(d.values.content ?? "none").trim();
    if (u === "none" || u === "normal") continue;
    const m = /^(["'])(.*)\1$/.exec(u)?.[2] ?? "", b = (k, T, C, G, S) => s.add(k, T, C, G ?? "(user agent)", `${Sr(n)}::${c}`, S), v = {}, h = ei(d, b, s.viewport), y = { kind: "div", style: li({ ...h, ...ai(d, ni(d, s.measure), r) }, v), tokens: v, children: m ? [{ kind: "text", text: m }] : [] };
    Object.defineProperty(y, Ve, { value: d.values.display }), i[c] = y;
  }
  return i;
}
function n1(n, a, r) {
  if (!r.cascade.matching(n, /* @__PURE__ */ new Set(), "before").length) return null;
  const s = r.cascade.compute(n, a, /* @__PURE__ */ new Set(), "before").values;
  if (["none", "normal", void 0].includes(String(s.content).trim())) return null;
  const i = (C) => s[C]?.px ?? 0, c = /^rotate\((-?[\d.]+)deg\)$/.exec(String(s.transform ?? "").trim()), d = i("width"), u = i("border-right-width");
  if (!c || !d || !u || u !== i("border-bottom-width") || i("border-top-width") || i("border-left-width")) return null;
  const m = d / 2, b = m - u / 2, v = Number(c[1]) * Math.PI / 180, h = [[b, -b], [b, b], [-b, b]].map(([C, G]) => [C * Math.cos(v) - G * Math.sin(v), C * Math.sin(v) + G * Math.cos(v)]), g = m * Math.SQRT2 + u, y = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-g} ${-g} ${2 * g} ${2 * g}" fill="none" stroke="currentColor" stroke-width="${u}" stroke-linejoin="miter"><polyline points="${h.map(([C, G]) => `${+C.toFixed(3)},${+G.toFixed(3)}`).join(" ")}"/></svg>`, k = g - m, T = { kind: "svg", markup: y, tokens: {}, meta: { tag: "::before", classes: [], attrs: {} }, style: { w: 2 * g, h: 2 * g, ml: -k, mr: -k, flex_shrink: 0 } };
  return Object.defineProperty(T, Ve, { value: "block" }), T;
}
const ri = (n) => `~g${n.id}`, a1 = ["pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "border_t", "border_r", "border_b", "border_l", "bg"];
function l1(n) {
  return n.kind === "div" && n[Ve] === "inline" && !n.events?.length && !n.meta?.attrs?.["data-testid"] && !a1.some((a) => n.style?.[a]) && n.children?.every((a) => a.kind === "text");
}
function As(n, a) {
  const r = n[a], s = { ...r, style: { ...r.style } };
  return Object.defineProperty(s, Ve, { value: r[Ve] }), n[a] = s, s;
}
function r1(n) {
  const a = [];
  for (let r = n.parentElement; r?.parentElement; r = r.parentElement) {
    const s = r.parentElement.children;
    a.push(`${+(s[0] === r)}${+(s[s.length - 1] === r)}`);
  }
  return a.join("");
}
function Vp(n, a, r, s, i = 0, c = !0, d = !0, u = 0) {
  const m = s.cascade.sheet.depends(n), b = m.pos ? `${+c}${+d}${m.nth ? `:${u}` : ""}` : "", v = m.ancPos ? r1(n) : "";
  let h = s.cache.get(n);
  const g = h && h.version === n.version && h.parentValues === a?.values && h.inheritedText === r && h.pos === b && h.ancPos === v && (!m.anc || i <= h.at);
  if (g && h.node && h.stamp === n.stamp && !h.volatile && (!h.subAnc || i <= h.subAt)) {
    for (const C of h.log) s.add(...C);
    return h.node;
  }
  if (!g) {
    const C = Fv(n, a, r, s);
    h && Pc(h.part.childText, C.childText) && (C.childText = h.part.childText), h = { version: n.version, parentValues: a?.values, inheritedText: r, pos: b, ancPos: v, at: s.now, part: C }, s.cache.set(n, h);
  }
  const y = s.log.length, k = { volatile: !!h.part.shift || m.ancPos, subAnc: m.anc }, T = s1(n, h, s, Math.max(i, n.attrStamp), k);
  return Object.assign(h, { node: T, stamp: n.stamp, subAt: s.now, log: s.log.slice(y), volatile: k.volatile, subAnc: k.subAnc }), T;
}
function s1(n, a, r, s, i) {
  const { computed: c, tokens: d, extra: u, reports: m, childText: b } = a.part;
  for (const z of m) r.add(...z);
  const v = (z, O, H, j, L) => r.add(z, O, H, j, Sr(n), L), h = { ...a.part.style };
  a.part.shift && Jv(n, h, a.part.shift);
  const g = { kind: "div", id: n.id, style: h, tokens: d, meta: a.part.meta, ...u };
  Object.defineProperty(g, Ve, { value: c.values.display }), n.measured && n.ownerDocument?.measureKey && (g.measure = n.ownerDocument.measureKey(n));
  const y = n.tagName;
  if (n.props["data-perch-engine"] != null)
    return g.kind = "engine", g.engine = String(n.props["data-perch-engine"]), g.key = String(n.props["data-perch-key"] ?? ""), g;
  if (y === "svg")
    return g.kind = n.props["data-perch-image"] ? "image" : "svg", g.markup = u1(n), g;
  if (y === "input" || y === "textarea" || y === "select") {
    g.kind = "input", g.input_type = y === "input" ? String(n.props.type ?? "text") : y;
    for (const H of ["placeholder", "checked", "disabled"]) n.props[H] !== void 0 && (g[H] = n.props[H]);
    if (/^(checkbox|radio)$/.test(g.input_type) && (g.checked = n.checked), y !== "select" && (g.value = n.value), h.cursor === void 0 && !n.props.disabled && (y === "textarea" || sc.test(g.input_type)) && (h.cursor = "text"), n.state.focus && (y === "textarea" || sc.test(g.input_type)) && !n.props.disabled && !n.props.readOnly && (g.caret = !0), y === "input" && sc.test(g.input_type) && (g.field_w = Qv * c.values["font-size"]), y === "textarea" && h.h === void 0) {
      const H = c.values, j = (M) => M && typeof M == "object" && "px" in M ? M.px : 0, L = (M) => H[`border-${M}-style`] === "none" ? 0 : j(H[`border-${M}-width`]), A = Number(n.props.rows) > 0 ? Math.floor(Number(n.props.rows)) : 2;
      h.h = A * mr(H, r.measure) + j(H["padding-top"]) + j(H["padding-bottom"]) + L("top") + L("bottom");
    }
    const { before: z, after: O } = e1(n, c, b, r);
    return z || O ? g.children = [z, O].filter(Boolean) : g.checked && /^(checkbox|radio)$/.test(g.input_type) && (g.children = [{ kind: "div", style: { w: 12, text_size: 10, font_weight: 700, text_align: "center", line_height: "12px" }, tokens: {}, children: [{ kind: "text", text: "✓" }] }]), g;
  }
  if (y === "img") {
    g.kind = "image", g.src = n.props.src ?? null;
    const z = String(c.values["object-fit"] ?? "");
    /^(cover|contain|none|scale-down)$/.test(z) && (g.object_fit = z);
    for (const [O, H] of [["width", "w"], ["height", "h"]]) {
      const j = Number(n.props[O]);
      h[H] === void 0 && n.props[O] != null && Number.isFinite(j) && (h[H] = j);
    }
    return g;
  }
  const k = c.values["text-transform"], T = [];
  let C = !1, G = !1;
  const S = n.childNodes.reduce((z, O) => z + (O instanceof Pt ? 1 : 0), 0);
  let Z = 0;
  const K = y === "details" && !n.open ? n.children.find((z) => z.tagName === "summary") ?? null : void 0;
  for (const z of n.childNodes) {
    if (K !== void 0 && z !== K) continue;
    if (z instanceof fi) {
      if (z.hidden || z.data === "") continue;
      C = !0;
      const L = T[T.length - 1];
      if (L?.kind === "text")
        L.source = (L.source ?? L.text) + z.data, L.text = Em(L.source, k), L.text === L.source && delete L.source;
      else {
        const A = Em(z.data, k);
        T.push(A === z.data ? { kind: "text", text: A } : { kind: "text", text: A, source: z.data });
      }
      continue;
    }
    if (!(z instanceof Pt)) continue;
    const O = Vp(z, c, b, r, s, Z === 0, Z === S - 1, Z);
    Z++;
    const H = r.cache.get(z);
    i.volatile ||= H.volatile, i.subAnc ||= H.subAnc;
    const j = O[Ve];
    j === "inline" || j === "inline-block" || j === "inline-flex" ? C = !0 : j !== "none" && (G = !0), T.push(O);
  }
  if (y === "summary" && c.values.display === "list-item" && !/\bnone\b/.test(String(c.values["list-style-type"] ?? c.values["list-style"] ?? ""))) {
    const z = c.values["font-size"], O = { kind: "div", style: { w: Math.round((yr * z * 2 / 3 + 1) / 2 * 100) / 100 + 9, flex_shrink: 0, text_size: z * 0.6 }, tokens: {}, children: [{ kind: "text", text: n.parentElement?.open ? "▼" : "▶" }] };
    Object.defineProperty(O, Ve, { value: "inline-block" }), T.unshift(O), C = !0;
  }
  if (y === "summary") {
    const z = n1(n, c, r);
    z && T.unshift(z);
  }
  if (/(^|\s)inline-flex(\s|$)/.test(String(n.props?.className ?? "")) && h.w === void 0) {
    for (let z = 0; z < T.length; z++)
      if (T[z].style?.flex_grow && T[z].style.min_w === 0 && T[z].style.overflow_x === "hidden") {
        const O = As(T, z);
        delete O.style.flex_grow, delete O.style.flex_basis;
      }
  }
  const V = h.whitespace === "nowrap" || h.flex_shrink === 0, $ = (z) => l1(z) && !(V && z.style?.text_color !== void 0);
  if (!h.display && C && T.some((z) => z.kind !== "text") && T.every((z) => z.kind === "text" || $(z))) {
    const z = T.map((O) => O.kind === "text" ? O.text : O.children.map((H) => H.text).join("")).join("");
    v("approximated", "display", "inline text elements in a line of text", "(inline formatting)", "their text joined to the line, in its font"), T.splice(0, T.length, { kind: "text", text: z });
  }
  const _ = T.some((z) => z.kind !== "text");
  let x = T.length === 1 && T[0].kind !== "text" && /^inline-(block|flex)$/.test(T[0][Ve]) ? T[0] : null;
  if (!h.display && x) {
    x = As(T, 0);
    const z = r.cache.get(n.childNodes.find((H) => H.id === x.id))?.part.computed, O = z ? hr(c.values, r.measure) - Sm(z.values, r.measure, x) : 0;
    h.display = "flex", h.flex_direction = "col", h.items = "start", O > 0 && (x.style.mt = Math.round(((x.style.mt ?? 0) + O) * 100) / 100), v("approximated", "display", `${c.values.display} holding one ${x[Ve]} box`, "(inline formatting)", "a column, the box lowered to the line's baseline");
  } else if (!h.display && T.length === 1 && (T[0].kind === "svg" || T[0].kind === "image") && T[0][Ve] === "inline" && typeof T[0].style.h == "number") {
    const z = As(T, 0), O = hr(c.values, r.measure), H = mr(c.values, r.measure) - O, j = (L) => Math.round(L * 100) / 100;
    h.display = "flex", h.flex_direction = "col", h.items = "start", O > z.style.h && (z.style.mt = j((z.style.mt ?? 0) + O - z.style.h)), H > 0 && (z.style.mb = j((z.style.mb ?? 0) + H)), v("approximated", "display", `${c.values.display} holding one inline image`, "(inline formatting)", "a column, the image on the line's baseline");
  } else if (!h.display && C && _) {
    if (h.display = "flex", h.flex_direction = G ? "col" : "row", !G) h.items = "baseline";
    else {
      const z = (O) => T[O] && (T[O].kind === "text" || !/^(block|flex|grid|table|list-item)$/.test(T[O][Ve] ?? "block"));
      for (let O = 0; O < T.length; O++) {
        if (T[O].kind === "text" || !/^inline-(block|flex)$/.test(T[O][Ve])) continue;
        const H = As(T, O);
        if (H.style.self ??= "start", z(O - 1) || z(O + 1)) continue;
        const j = r.cache.get(n.childNodes.find((A) => A.id === H.id))?.part.computed, L = j ? hr(c.values, r.measure) - Sm(j.values, r.measure, H) : 0;
        L > 0 && (H.style.mt = Math.round(((H.style.mt ?? 0) + L) * 100) / 100);
      }
    }
    v("approximated", "display", `${c.values.display} with inline content`, "(inline formatting)", G ? "a column of its children" : "a row on the text baseline");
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
      const j = c.values["font-size"], L = Math.max(0.8, 1 + N / (0.55 * j)), A = Math.round(mr(c.values, r.measure) * 1e3) / 1e3;
      T[z] = { kind: "div", style: { text_size: Math.round(j * L * 1e3) / 1e3, line_height: `${A}px` }, tokens: {}, children: [O] };
    }
  return y === "button" && !h.display && T.length > 0 && T.every((z) => z.kind === "text") && (h.h !== void 0 || h.min_h !== void 0) && (h.display = "flex", h.flex_direction = "col", h.justify = "center"), g.children = T, g;
}
function i1(n, a) {
  if (!a) return null;
  let s = (a.self ? n : a.closest ? Sp(n, a.closest) : a.find ? vr(n, a.find)[0] : null)?.getAttribute(a.attr) ?? null;
  return s && a.strip && s.startsWith(a.strip) && (s = s.slice(a.strip.length)), s;
}
function o1(n, a, r) {
  const s = a.map((d) => [d, di(d.selector)]), i = /* @__PURE__ */ new Map(), c = (d) => {
    for (const u of d.children) {
      const m = r.get(u.id);
      if (m)
        for (const [b, v] of s) {
          const h = b.textRange ? "range_name" : "name";
          if (b.textRange && m[h] != null || !v.some((T) => vc(u, T))) continue;
          const g = i1(u, b.key), y = g == null ? i.get(b.name) ?? 0 : 0;
          g == null && i.set(b.name, y + 1);
          const k = g != null ? `${b.name}:${g}` : y ? `${b.name}@${y}` : b.name;
          m[h] == null ? m[h] = k : (m.also ??= []).push(k);
        }
      c(u);
    }
  };
  c(n.documentElement);
}
const yr = 0.9521, Qp = 0.2256, hr = (n, a) => (mr(n, a) - (yr + Qp) * n["font-size"]) / 2 + yr * n["font-size"];
function Sm(n, a, r) {
  const s = (m) => m && typeof m == "object" && "px" in m ? m.px : 0, i = n["border-top-style"] === "none" ? 0 : s(n["border-top-width"]), c = r?.children ?? [], d = c.length === 1 && (c[0].kind === "svg" || c[0].kind === "image") && typeof c[0].style.h == "number" ? c[0] : null, u = d ? Math.max(hr(n, a), (d.style.mt ?? 0) + d.style.h) : hr(n, a);
  return s(n["padding-top"]) + i + u;
}
const Em = (n, a) => a === "uppercase" ? n.toUpperCase() : a === "lowercase" ? n.toLowerCase() : a === "capitalize" ? n.replace(/\b\p{L}/gu, (r) => r.toUpperCase()) : n, Xp = /* @__PURE__ */ new Set(["children", "style", "className", "key", "ref", "dangerouslySetInnerHTML"]), c1 = (n) => n === "className" ? "class" : /^(viewBox|preserveAspectRatio|gradientUnits|gradientTransform|patternUnits|xmlns)$/.test(n) ? n : n.replace(/[A-Z]/g, (a) => `-${a.toLowerCase()}`), Nm = (n) => String(n).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
function u1(n) {
  if (n.props["data-perch-markup"]) return String(n.props["data-perch-markup"]);
  const a = (r) => {
    const s = [];
    for (const [c, d] of Object.entries(r.props))
      Xp.has(c) || typeof d == "function" || d === void 0 || d === null || d === !1 || typeof d == "object" || c.startsWith("data-") || c.startsWith("aria-") || c === "focusable" || c === "role" || c === "title" || s.push(`${c1(c)}="${Nm(d === !0 ? "" : d)}"`);
    r.tagName === "svg" && !r.props.xmlns && s.unshift('xmlns="http://www.w3.org/2000/svg"');
    const i = r.childNodes.map((c) => c instanceof fi ? Nm(c.data) : a(c)).join("");
    return `<${r.tagName}${s.length ? ` ${s.join(" ")}` : ""}>${i}</${r.tagName}>`;
  };
  return a(n);
}
function d1(n) {
  const a = n.theme?.() ?? {}, r = {};
  for (const s of Op) a[s] && (r[s] = a[s]);
  return r;
}
const f1 = { font_features: "" }, zm = /* @__PURE__ */ new WeakMap();
function m1(n, a, r, s) {
  const i = zm.get(n);
  if (i?.look === a) return i.cascade;
  const c = new Ov(n, { theme: r, viewport: s });
  return zm.set(n, { look: a, cascade: c }), c;
}
function p1(n, a, r, s = {}, i = null) {
  const c = d1(a), d = a.viewport?.() ?? { width: 1e3, height: 800 }, u = JSON.stringify([c, d]);
  (s.look !== u || s.sheet !== r) && Object.assign(s, { look: u, sheet: r, cache: /* @__PURE__ */ new WeakMap(), cascade: m1(r, u, c, d), top: null });
  const { cascade: m, cache: b } = s, v = new Vv(), h = [], y = { cascade: m, cache: b, viewport: d, findings: v, log: h, add: (...C) => {
    h.push(C), v.add(...C);
  }, now: Ys(), measure: a.lineHeight ? (C) => a.lineHeight(C) : null };
  s.top ??= m.compute(n.body, m.compute(n.documentElement, null));
  const k = n.body.children;
  m.pass = {};
  let T;
  try {
    T = k.map((C, G) => Vp(C, s.top, f1, y, 0, G === 0, G === k.length - 1, G));
  } finally {
    m.pass = null;
  }
  if (i?.length) {
    const C = /* @__PURE__ */ new Map(), G = (S) => {
      S.id && (C.set(S.id, S), delete S.name, delete S.range_name, delete S.also);
      for (const Z of S.children ?? []) G(Z);
    };
    T.forEach(G), o1(n, i, C);
  }
  return { schema: Hv, root: T[0] ?? null, overlays: T.slice(1), document_events: Zp(n), unsupported: y.findings.list() };
}
function Zp(n) {
  const a = /* @__PURE__ */ new Set();
  for (const r of [n, n.defaultView])
    for (const { type: s } of r?.listeners ?? []) bm[s] && a.add(bm[s]);
  return [...a].sort();
}
const fl = { layers: ["properties", "theme", "base", "utilities"], properties: { "--tw-translate-x": { inherits: !1, initial: "0" }, "--tw-translate-y": { inherits: !1, initial: "0" }, "--tw-translate-z": { inherits: !1, initial: "0" }, "--tw-rotate-x": { inherits: !1, initial: null }, "--tw-rotate-y": { inherits: !1, initial: null }, "--tw-rotate-z": { inherits: !1, initial: null }, "--tw-skew-x": { inherits: !1, initial: null }, "--tw-skew-y": { inherits: !1, initial: null }, "--tw-space-y-reverse": { inherits: !1, initial: "0" }, "--tw-border-style": { inherits: !1, initial: "solid" }, "--tw-leading": { inherits: !1, initial: null }, "--tw-font-weight": { inherits: !1, initial: null }, "--tw-tracking": { inherits: !1, initial: null }, "--tw-ordinal": { inherits: !1, initial: null }, "--tw-slashed-zero": { inherits: !1, initial: null }, "--tw-numeric-figure": { inherits: !1, initial: null }, "--tw-numeric-spacing": { inherits: !1, initial: null }, "--tw-numeric-fraction": { inherits: !1, initial: null }, "--tw-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-shadow-color": { inherits: !1, initial: null }, "--tw-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-inset-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-inset-shadow-color": { inherits: !1, initial: null }, "--tw-inset-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-ring-color": { inherits: !1, initial: null }, "--tw-ring-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-inset-ring-color": { inherits: !1, initial: null }, "--tw-inset-ring-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-ring-inset": { inherits: !1, initial: null }, "--tw-ring-offset-width": { inherits: !1, initial: "0" }, "--tw-ring-offset-color": { inherits: !1, initial: "#fff" }, "--tw-ring-offset-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-outline-style": { inherits: !1, initial: "solid" }, "--tw-blur": { inherits: !1, initial: null }, "--tw-brightness": { inherits: !1, initial: null }, "--tw-contrast": { inherits: !1, initial: null }, "--tw-grayscale": { inherits: !1, initial: null }, "--tw-hue-rotate": { inherits: !1, initial: null }, "--tw-invert": { inherits: !1, initial: null }, "--tw-opacity": { inherits: !1, initial: null }, "--tw-saturate": { inherits: !1, initial: null }, "--tw-sepia": { inherits: !1, initial: null }, "--tw-drop-shadow": { inherits: !1, initial: null }, "--tw-drop-shadow-color": { inherits: !1, initial: null }, "--tw-drop-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-drop-shadow-size": { inherits: !1, initial: null }, "--tw-backdrop-blur": { inherits: !1, initial: null }, "--tw-backdrop-brightness": { inherits: !1, initial: null }, "--tw-backdrop-contrast": { inherits: !1, initial: null }, "--tw-backdrop-grayscale": { inherits: !1, initial: null }, "--tw-backdrop-hue-rotate": { inherits: !1, initial: null }, "--tw-backdrop-invert": { inherits: !1, initial: null }, "--tw-backdrop-opacity": { inherits: !1, initial: null }, "--tw-backdrop-saturate": { inherits: !1, initial: null }, "--tw-backdrop-sepia": { inherits: !1, initial: null }, "--tw-duration": { inherits: !1, initial: null }, "--tw-ease": { inherits: !1, initial: null }, "--tw-content": { inherits: !1, initial: '""' } }, rules: [[":root, :host", null, 2, [["--spacing", ".25rem"], ["--text-xs", ".75rem"], ["--text-xs--line-height", "calc(1 / .75)"], ["--text-sm", ".875rem"], ["--text-sm--line-height", "calc(1.25 / .875)"], ["--font-weight-normal", "400"], ["--font-weight-medium", "500"], ["--font-weight-semibold", "600"], ["--font-weight-bold", "700"], ["--tracking-wide", ".025em"], ["--leading-tight", "1.25"], ["--leading-relaxed", "1.625"], ["--ease-out", "cubic-bezier(0, 0, .2, 1)"], ["--animate-pulse", "pulse 2s cubic-bezier(.4, 0, .6, 1) infinite"], ["--blur-xl", "24px"], ["--default-transition-duration", ".15s"], ["--default-transition-timing-function", "cubic-bezier(.4, 0, .2, 1)"], ["--animate-toast-in", "toast-in .2s cubic-bezier(.22, 1, .36, 1)"], ["--animate-host-pulse", "host-connecting-pulse 1.4s ease-in-out infinite"], ["--animate-drop-zone", "drop-zone-in .14s ease-out, drop-zone-pulse 1.2s ease-in-out .14s infinite"]]], ["::selection", null, 3, [["background", "var(--accent)"], ["color", "var(--panel-bg)"]]], [":where(input, textarea)::placeholder", null, 3, [["color", "var(--subtext-0)"], ["opacity", "1"]]], [":where(button, input, select, textarea)", null, 3, [["border", "0"]]], [':where(button, a[href], select, summary, [role="button"], [role="menuitem"]):focus-visible', null, 3, [["outline", "2px solid var(--accent)"], ["outline-offset", "-2px"]]], ["::-webkit-scrollbar", null, 3, [["width", "var(--scrollbar-size)"], ["height", "var(--scrollbar-size)"]]], ["::-webkit-scrollbar-track", null, 3, [["background", "none"]]], ["::-webkit-scrollbar-corner", null, 3, [["background", "none"]]], ["::-webkit-scrollbar-thumb", null, 3, [["background", "var(--text)"]]], ["::-webkit-scrollbar-thumb", null, 3, [["background", "color-mix(in srgb, var(--text) 20%, transparent)"]]], ["::-webkit-scrollbar-thumb", null, 3, [["border-radius", "var(--scrollbar-size)"]]], ["::-webkit-scrollbar-thumb:hover", null, 3, [["background", "var(--text)"]]], ["::-webkit-scrollbar-thumb:hover", null, 3, [["background", "color-mix(in srgb, var(--text) 40%, transparent)"]]], [".xterm .xterm-scrollable-element > .xterm-scrollbar > .xterm-slider", null, 3, [["border-radius", "var(--scrollbar-size)"]]], [".\\@container, .\\[container-type\\:inline-size\\]", null, 4, [["container-type", "inline-size"]]], [".pointer-events-auto", null, 4, [["pointer-events", "auto"]]], [".pointer-events-none", null, 4, [["pointer-events", "none"]]], [".collapse", null, 4, [["visibility", "collapse"]]], [".invisible", null, 4, [["visibility", "hidden"]]], [".visible", null, 4, [["visibility", "visible"]]], [".sr-only", null, 4, [["clip-path", "inset(50%)"], ["white-space", "nowrap"], ["border-width", "0"], ["width", "1px"], ["height", "1px"], ["margin", "-1px"], ["padding", "0"], ["position", "absolute"], ["overflow", "hidden"]]], [".absolute", null, 4, [["position", "absolute"]]], [".fixed", null, 4, [["position", "fixed"]]], [".relative", null, 4, [["position", "relative"]]], [".static", null, 4, [["position", "static"]]], [".sticky", null, 4, [["position", "sticky"]]], [".inset-0", null, 4, [["inset", "0"]]], [".inset-x-0", null, 4, [["inset-inline", "0"]]], [".inset-x-2", null, 4, [["inset-inline", "calc(var(--spacing) * 2)"]]], [".inset-y-0", null, 4, [["inset-block", "0"]]], [".-top-1", null, 4, [["top", "calc(var(--spacing) * -1)"]]], [".-top-1\\.5", null, 4, [["top", "calc(var(--spacing) * -1.5)"]]], [".top-0", null, 4, [["top", "0"]]], [".top-1", null, 4, [["top", "var(--spacing)"]]], [".top-1\\.5", null, 4, [["top", "calc(var(--spacing) * 1.5)"]]], [".top-1\\/2", null, 4, [["top", "50%"]]], [".top-2", null, 4, [["top", "calc(var(--spacing) * 2)"]]], [".top-3", null, 4, [["top", "calc(var(--spacing) * 3)"]]], [".top-4", null, 4, [["top", "calc(var(--spacing) * 4)"]]], [".top-\\[0\\.1rem\\]", null, 4, [["top", ".1rem"]]], [".top-\\[7px\\]", null, 4, [["top", "7px"]]], [".top-\\[18px\\]", null, 4, [["top", "18px"]]], [".top-\\[21px\\]", null, 4, [["top", "21px"]]], [".top-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-top\\)\\)\\]", null, 4, [["top", "max(.75rem, env(safe-area-inset-top))"]]], [".top-full", null, 4, [["top", "100%"]]], [".top-px", null, 4, [["top", "1px"]]], [".-right-1", null, 4, [["right", "calc(var(--spacing) * -1)"]]], [".-right-1\\.5", null, 4, [["right", "calc(var(--spacing) * -1.5)"]]], [".right-0", null, 4, [["right", "0"]]], [".right-1", null, 4, [["right", "var(--spacing)"]]], [".right-3", null, 4, [["right", "calc(var(--spacing) * 3)"]]], [".right-4", null, 4, [["right", "calc(var(--spacing) * 4)"]]], [".right-\\[0\\.8rem\\]", null, 4, [["right", ".8rem"]]], [".right-\\[0\\.25rem\\]", null, 4, [["right", ".25rem"]]], [".right-\\[1\\.6rem\\]", null, 4, [["right", "1.6rem"]]], [".right-\\[3px\\]", null, 4, [["right", "3px"]]], [".right-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-right\\)\\)\\]", null, 4, [["right", "max(.75rem, env(safe-area-inset-right))"]]], [".right-full", null, 4, [["right", "100%"]]], [".-bottom-\\[4px\\]", null, 4, [["bottom", "-4px"]]], [".bottom-0", null, 4, [["bottom", "0"]]], [".bottom-2", null, 4, [["bottom", "calc(var(--spacing) * 2)"]]], [".bottom-3", null, 4, [["bottom", "calc(var(--spacing) * 3)"]]], [".bottom-\\[0\\.8rem\\]", null, 4, [["bottom", ".8rem"]]], [".bottom-full", null, 4, [["bottom", "100%"]]], [".-left-8", null, 4, [["left", "calc(var(--spacing) * -8)"]]], [".-left-\\[2px\\]", null, 4, [["left", "-2px"]]], [".-left-\\[3px\\]", null, 4, [["left", "-3px"]]], [".-left-px", null, 4, [["left", "-1px"]]], [".left-0", null, 4, [["left", "0"]]], [".left-2", null, 4, [["left", "calc(var(--spacing) * 2)"]]], [".left-\\[0\\.1rem\\]", null, 4, [["left", ".1rem"]]], [".left-\\[3px\\]", null, 4, [["left", "3px"]]], [".left-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["left", "max(.75rem, env(safe-area-inset-left))"]]], [".left-full", null, 4, [["left", "100%"]]], [".left-px", null, 4, [["left", "1px"]]], [".isolate", null, 4, [["isolation", "isolate"]]], [".z-4", null, 4, [["z-index", "4"]]], [".z-5", null, 4, [["z-index", "5"]]], [".z-10", null, 4, [["z-index", "10"]]], [".z-20", null, 4, [["z-index", "20"]]], [".z-30", null, 4, [["z-index", "30"]]], [".z-40", null, 4, [["z-index", "40"]]], [".z-50", null, 4, [["z-index", "50"]]], [".z-\\[2\\]", null, 4, [["z-index", "2"]]], [".z-\\[3\\]", null, 4, [["z-index", "3"]]], [".z-\\[5\\]", null, 4, [["z-index", "5"]]], [".z-\\[1000\\]", null, 4, [["z-index", "1000"]]], [".z-\\[2000\\]", null, 4, [["z-index", "2000"]]], [".z-\\[2100\\]", null, 4, [["z-index", "2100"]]], [".z-\\[2200\\]", null, 4, [["z-index", "2200"]]], [".z-\\[3000\\]", null, 4, [["z-index", "3000"]]], [".z-\\[3100\\]", null, 4, [["z-index", "3100"]]], [".z-\\[4000\\]", null, 4, [["z-index", "4000"]]], [".z-\\[9998\\]", null, 4, [["z-index", "9998"]]], [".z-\\[9999\\]", null, 4, [["z-index", "9999"]]], [".z-\\[10000\\]", null, 4, [["z-index", "10000"]]], [".z-\\[10001\\]", null, 4, [["z-index", "10001"]]], [".z-auto", null, 4, [["z-index", "auto"]]], [".order-last", null, 4, [["order", "9999"]]], [".col-\\[1\\/-1\\]", null, 4, [["grid-column", "1 / -1"]]], [".container", null, 4, [["width", "100%"]]], [".container", ["(min-width: 40rem)"], 4, [["max-width", "40rem"]]], [".container", ["(min-width: 48rem)"], 4, [["max-width", "48rem"]]], [".container", ["(min-width: 64rem)"], 4, [["max-width", "64rem"]]], [".container", ["(min-width: 80rem)"], 4, [["max-width", "80rem"]]], [".container", ["(min-width: 96rem)"], 4, [["max-width", "96rem"]]], [".m-0", null, 4, [["margin", "0"]]], [".m-2", null, 4, [["margin", "calc(var(--spacing) * 2)"]]], [".m-auto", null, 4, [["margin", "auto"]]], [".mx-0", null, 4, [["margin-inline", "0"]]], [".mx-0\\.5", null, 4, [["margin-inline", "calc(var(--spacing) * .5)"]]], [".mx-2", null, 4, [["margin-inline", "calc(var(--spacing) * 2)"]]], [".mx-3", null, 4, [["margin-inline", "calc(var(--spacing) * 3)"]]], [".mx-\\[0\\.3rem\\]", null, 4, [["margin-inline", ".3rem"]]], [".mx-\\[0\\.5rem\\]", null, 4, [["margin-inline", ".5rem"]]], [".mx-\\[0\\.7rem\\]", null, 4, [["margin-inline", ".7rem"]]], [".mx-\\[0\\.65rem\\]", null, 4, [["margin-inline", ".65rem"]]], [".mx-\\[3px\\]", null, 4, [["margin-inline", "3px"]]], [".mx-\\[11px\\]", null, 4, [["margin-inline", "11px"]]], [".mx-auto", null, 4, [["margin-inline", "auto"]]], [".my-0\\.5", null, 4, [["margin-block", "calc(var(--spacing) * .5)"]]], [".my-1", null, 4, [["margin-block", "var(--spacing)"]]], [".my-2", null, 4, [["margin-block", "calc(var(--spacing) * 2)"]]], [".my-\\[0\\.2rem\\]", null, 4, [["margin-block", ".2rem"]]], [".my-\\[0\\.3rem\\]", null, 4, [["margin-block", ".3rem"]]], [".my-\\[0\\.6rem\\]", null, 4, [["margin-block", ".6rem"]]], [".my-\\[0\\.28rem\\]", null, 4, [["margin-block", ".28rem"]]], [".my-\\[0\\.45rem\\]", null, 4, [["margin-block", ".45rem"]]], [".my-\\[0\\.55rem\\]", null, 4, [["margin-block", ".55rem"]]], [".my-\\[3px\\]", null, 4, [["margin-block", "3px"]]], [".-mt-\\[2px\\]", null, 4, [["margin-top", "-2px"]]], [".mt-0", null, 4, [["margin-top", "0"]]], [".mt-0\\.5", null, 4, [["margin-top", "calc(var(--spacing) * .5)"]]], [".mt-1", null, 4, [["margin-top", "var(--spacing)"]]], [".mt-1\\.5", null, 4, [["margin-top", "calc(var(--spacing) * 1.5)"]]], [".mt-2", null, 4, [["margin-top", "calc(var(--spacing) * 2)"]]], [".mt-3", null, 4, [["margin-top", "calc(var(--spacing) * 3)"]]], [".mt-4", null, 4, [["margin-top", "calc(var(--spacing) * 4)"]]], [".mt-\\[0\\.1rem\\]", null, 4, [["margin-top", ".1rem"]]], [".mt-\\[0\\.2rem\\]", null, 4, [["margin-top", ".2rem"]]], [".mt-\\[0\\.3rem\\]", null, 4, [["margin-top", ".3rem"]]], [".mt-\\[0\\.4rem\\]", null, 4, [["margin-top", ".4rem"]]], [".mt-\\[0\\.5em\\]", null, 4, [["margin-top", ".5em"]]], [".mt-\\[0\\.15rem\\]", null, 4, [["margin-top", ".15rem"]]], [".mt-\\[0\\.35rem\\]", null, 4, [["margin-top", ".35rem"]]], [".-mr-1", null, 4, [["margin-right", "calc(var(--spacing) * -1)"]]], [".mr-1", null, 4, [["margin-right", "var(--spacing)"]]], [".mr-1\\.5", null, 4, [["margin-right", "calc(var(--spacing) * 1.5)"]]], [".mr-\\[0\\.3rem\\]", null, 4, [["margin-right", ".3rem"]]], [".mr-\\[0\\.7rem\\]", null, 4, [["margin-right", ".7rem"]]], [".mr-auto", null, 4, [["margin-right", "auto"]]], [".mb-0", null, 4, [["margin-bottom", "0"]]], [".mb-0\\.5", null, 4, [["margin-bottom", "calc(var(--spacing) * .5)"]]], [".mb-1", null, 4, [["margin-bottom", "var(--spacing)"]]], [".mb-1\\.5", null, 4, [["margin-bottom", "calc(var(--spacing) * 1.5)"]]], [".mb-2", null, 4, [["margin-bottom", "calc(var(--spacing) * 2)"]]], [".mb-3", null, 4, [["margin-bottom", "calc(var(--spacing) * 3)"]]], [".mb-4", null, 4, [["margin-bottom", "calc(var(--spacing) * 4)"]]], [".mb-8", null, 4, [["margin-bottom", "calc(var(--spacing) * 8)"]]], [".mb-\\[0\\.2rem\\]", null, 4, [["margin-bottom", ".2rem"]]], [".mb-\\[0\\.3rem\\]", null, 4, [["margin-bottom", ".3rem"]]], [".mb-\\[0\\.4rem\\]", null, 4, [["margin-bottom", ".4rem"]]], [".mb-\\[0\\.6rem\\]", null, 4, [["margin-bottom", ".6rem"]]], [".mb-\\[0\\.7rem\\]", null, 4, [["margin-bottom", ".7rem"]]], [".mb-\\[0\\.9rem\\]", null, 4, [["margin-bottom", ".9rem"]]], [".mb-\\[0\\.15rem\\]", null, 4, [["margin-bottom", ".15rem"]]], [".mb-\\[0\\.35rem\\]", null, 4, [["margin-bottom", ".35rem"]]], [".mb-\\[0\\.45rem\\]", null, 4, [["margin-bottom", ".45rem"]]], [".mb-\\[0\\.55rem\\]", null, 4, [["margin-bottom", ".55rem"]]], [".mb-\\[1\\.1rem\\]", null, 4, [["margin-bottom", "1.1rem"]]], [".-ml-0\\.5", null, 4, [["margin-left", "calc(var(--spacing) * -.5)"]]], [".-ml-1", null, 4, [["margin-left", "calc(var(--spacing) * -1)"]]], [".-ml-2", null, 4, [["margin-left", "calc(var(--spacing) * -2)"]]], [".ml-1", null, 4, [["margin-left", "var(--spacing)"]]], [".ml-2", null, 4, [["margin-left", "calc(var(--spacing) * 2)"]]], [".ml-4", null, 4, [["margin-left", "calc(var(--spacing) * 4)"]]], [".ml-\\[0\\.3rem\\]", null, 4, [["margin-left", ".3rem"]]], [".ml-\\[0\\.4rem\\]", null, 4, [["margin-left", ".4rem"]]], [".ml-\\[0\\.5rem\\]", null, 4, [["margin-left", ".5rem"]]], [".ml-\\[0\\.9rem\\]", null, 4, [["margin-left", ".9rem"]]], [".ml-\\[0\\.35rem\\]", null, 4, [["margin-left", ".35rem"]]], [".ml-\\[0\\.55rem\\]", null, 4, [["margin-left", ".55rem"]]], [".ml-\\[1\\.45rem\\]", null, 4, [["margin-left", "1.45rem"]]], [".ml-\\[1\\.375rem\\]", null, 4, [["margin-left", "1.375rem"]]], [".ml-\\[2\\.025rem\\]", null, 4, [["margin-left", "2.025rem"]]], [".ml-\\[2\\.375rem\\]", null, 4, [["margin-left", "2.375rem"]]], [".ml-\\[6\\.1rem\\]", null, 4, [["margin-left", "6.1rem"]]], [".ml-auto", null, 4, [["margin-left", "auto"]]], [".box-border", null, 4, [["box-sizing", "border-box"]]], [".\\!hidden", null, 4, [["display", "none", 1]]], [".\\[display\\:-webkit-box\\]", null, 4, [["display", "-webkit-box"]]], [".\\[display\\:var\\(--pane-grip\\,flex\\)\\]", null, 4, [["display", "var(--pane-grip, flex)"]]], [".block", null, 4, [["display", "block"]]], [".contents", null, 4, [["display", "contents"]]], [".flex", null, 4, [["display", "flex"]]], [".grid", null, 4, [["display", "grid"]]], [".hidden", null, 4, [["display", "none"]]], [".inline", null, 4, [["display", "inline"]]], [".inline-block", null, 4, [["display", "inline-block"]]], [".inline-flex", null, 4, [["display", "inline-flex"]]], [".table", null, 4, [["display", "table"]]], [".size-1", null, 4, [["width", "var(--spacing)"], ["height", "var(--spacing)"]]], [".size-1\\.5", null, 4, [["width", "calc(var(--spacing) * 1.5)"], ["height", "calc(var(--spacing) * 1.5)"]]], [".size-2", null, 4, [["width", "calc(var(--spacing) * 2)"], ["height", "calc(var(--spacing) * 2)"]]], [".size-3", null, 4, [["width", "calc(var(--spacing) * 3)"], ["height", "calc(var(--spacing) * 3)"]]], [".size-5", null, 4, [["width", "calc(var(--spacing) * 5)"], ["height", "calc(var(--spacing) * 5)"]]], [".size-6", null, 4, [["width", "calc(var(--spacing) * 6)"], ["height", "calc(var(--spacing) * 6)"]]], [".size-7", null, 4, [["width", "calc(var(--spacing) * 7)"], ["height", "calc(var(--spacing) * 7)"]]], [".size-8", null, 4, [["width", "calc(var(--spacing) * 8)"], ["height", "calc(var(--spacing) * 8)"]]], [".size-11", null, 4, [["width", "calc(var(--spacing) * 11)"], ["height", "calc(var(--spacing) * 11)"]]], [".size-14", null, 4, [["width", "calc(var(--spacing) * 14)"], ["height", "calc(var(--spacing) * 14)"]]], [".size-20", null, 4, [["width", "calc(var(--spacing) * 20)"], ["height", "calc(var(--spacing) * 20)"]]], [".size-\\[0\\.6rem\\]", null, 4, [["width", ".6rem"], ["height", ".6rem"]]], [".size-\\[1\\.2rem\\]", null, 4, [["width", "1.2rem"], ["height", "1.2rem"]]], [".size-\\[5px\\]", null, 4, [["width", "5px"], ["height", "5px"]]], [".size-\\[14px\\]", null, 4, [["width", "14px"], ["height", "14px"]]], [".size-\\[calc\\(14px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["width", "calc(14px * var(--zoom, 1))"], ["height", "calc(14px * var(--zoom, 1))"]]], [".size-full", null, 4, [["width", "100%"], ["height", "100%"]]], [".h-1", null, 4, [["height", "var(--spacing)"]]], [".h-1\\.5", null, 4, [["height", "calc(var(--spacing) * 1.5)"]]], [".h-2", null, 4, [["height", "calc(var(--spacing) * 2)"]]], [".h-3", null, 4, [["height", "calc(var(--spacing) * 3)"]]], [".h-4", null, 4, [["height", "calc(var(--spacing) * 4)"]]], [".h-5", null, 4, [["height", "calc(var(--spacing) * 5)"]]], [".h-6", null, 4, [["height", "calc(var(--spacing) * 6)"]]], [".h-7", null, 4, [["height", "calc(var(--spacing) * 7)"]]], [".h-8", null, 4, [["height", "calc(var(--spacing) * 8)"]]], [".h-9", null, 4, [["height", "calc(var(--spacing) * 9)"]]], [".h-11", null, 4, [["height", "calc(var(--spacing) * 11)"]]], [".h-12", null, 4, [["height", "calc(var(--spacing) * 12)"]]], [".h-20", null, 4, [["height", "calc(var(--spacing) * 20)"]]], [".h-44", null, 4, [["height", "calc(var(--spacing) * 44)"]]], [".h-\\[1\\.1rem\\]", null, 4, [["height", "1.1rem"]]], [".h-\\[1\\.3rem\\]", null, 4, [["height", "1.3rem"]]], [".h-\\[1\\.4rem\\]", null, 4, [["height", "1.4rem"]]], [".h-\\[1\\.25rem\\]", null, 4, [["height", "1.25rem"]]], [".h-\\[2px\\]", null, 4, [["height", "2px"]]], [".h-\\[5px\\]", null, 4, [["height", "5px"]]], [".h-\\[8rem\\]", null, 4, [["height", "8rem"]]], [".h-\\[14px\\]", null, 4, [["height", "14px"]]], [".h-\\[18px\\]", null, 4, [["height", "18px"]]], [".h-\\[26px\\]", null, 4, [["height", "26px"]]], [".h-\\[29px\\]", null, 4, [["height", "29px"]]], [".h-\\[43px\\]", null, 4, [["height", "43px"]]], [".h-\\[calc\\(100\\%-max\\(0\\.5rem\\,env\\(safe-area-inset-top\\)\\)\\)\\]", null, 4, [["height", "calc(100% - max(.5rem, env(safe-area-inset-top)))"]]], [".h-auto", null, 4, [["height", "auto"]]], [".h-full", null, 4, [["height", "100%"]]], [".h-px", null, 4, [["height", "1px"]]], [".max-h-24", null, 4, [["max-height", "calc(var(--spacing) * 24)"]]], [".max-h-40", null, 4, [["max-height", "calc(var(--spacing) * 40)"]]], [".max-h-48", null, 4, [["max-height", "calc(var(--spacing) * 48)"]]], [".max-h-56", null, 4, [["max-height", "calc(var(--spacing) * 56)"]]], [".max-h-72", null, 4, [["max-height", "calc(var(--spacing) * 72)"]]], [".max-h-\\[8rem\\]", null, 4, [["max-height", "8rem"]]], [".max-h-\\[13rem\\]", null, 4, [["max-height", "13rem"]]], [".max-h-\\[16rem\\]", null, 4, [["max-height", "16rem"]]], [".max-h-\\[30\\%\\]", null, 4, [["max-height", "30%"]]], [".max-h-\\[30vh\\]", null, 4, [["max-height", "30vh"]]], [".max-h-\\[35vh\\]", null, 4, [["max-height", "35vh"]]], [".max-h-\\[40\\%\\]", null, 4, [["max-height", "40%"]]], [".max-h-\\[40vh\\]", null, 4, [["max-height", "40vh"]]], [".max-h-\\[50dvh\\]", null, 4, [["max-height", "50dvh"]]], [".max-h-\\[50vh\\]", null, 4, [["max-height", "50vh"]]], [".max-h-\\[60\\%\\]", null, 4, [["max-height", "60%"]]], [".max-h-\\[70\\%\\]", null, 4, [["max-height", "70%"]]], [".max-h-\\[85vh\\]", null, 4, [["max-height", "85vh"]]], [".max-h-\\[90\\%\\]", null, 4, [["max-height", "90%"]]], [".max-h-\\[190px\\]", null, 4, [["max-height", "190px"]]], [".max-h-\\[240px\\]", null, 4, [["max-height", "240px"]]], [".max-h-\\[260px\\]", null, 4, [["max-height", "260px"]]], [".max-h-\\[calc\\(85vh-4rem\\)\\]", null, 4, [["max-height", "calc(85vh - 4rem)"]]], [".max-h-\\[calc\\(100dvh_-_2rem\\)\\]", null, 4, [["max-height", "calc(100dvh - 2rem)"]]], [".max-h-\\[calc\\(100dvh_-_4rem\\)\\]", null, 4, [["max-height", "calc(100dvh - 4rem)"]]], [".max-h-\\[min\\(420px\\,calc\\(100dvh_-_16vh_-_2rem\\)\\)\\]", null, 4, [["max-height", "min(420px, 100dvh - 16vh - 2rem)"]]], [".max-h-\\[min\\(480px\\,calc\\(100dvh_-_16vh_-_2rem\\)\\)\\]", null, 4, [["max-height", "min(480px, 100dvh - 16vh - 2rem)"]]], [".max-h-full", null, 4, [["max-height", "100%"]]], [".min-h-0", null, 4, [["min-height", "0"]]], [".min-h-6", null, 4, [["min-height", "calc(var(--spacing) * 6)"]]], [".min-h-7", null, 4, [["min-height", "calc(var(--spacing) * 7)"]]], [".min-h-8", null, 4, [["min-height", "calc(var(--spacing) * 8)"]]], [".min-h-9", null, 4, [["min-height", "calc(var(--spacing) * 9)"]]], [".min-h-10", null, 4, [["min-height", "calc(var(--spacing) * 10)"]]], [".min-h-11", null, 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".min-h-12", null, 4, [["min-height", "calc(var(--spacing) * 12)"]]], [".min-h-20", null, 4, [["min-height", "calc(var(--spacing) * 20)"]]], [".min-h-40", null, 4, [["min-height", "calc(var(--spacing) * 40)"]]], [".min-h-\\[1\\.5em\\]", null, 4, [["min-height", "1.5em"]]], [".min-h-\\[1\\.7rem\\]", null, 4, [["min-height", "1.7rem"]]], [".min-h-\\[1\\.8rem\\]", null, 4, [["min-height", "1.8rem"]]], [".min-h-\\[2\\.5rem\\]", null, 4, [["min-height", "2.5rem"]]], [".min-h-\\[3\\.2rem\\]", null, 4, [["min-height", "3.2rem"]]], [".min-h-\\[3\\.25rem\\]", null, 4, [["min-height", "3.25rem"]]], [".min-h-\\[6rem\\]", null, 4, [["min-height", "6rem"]]], [".min-h-\\[8rem\\]", null, 4, [["min-height", "8rem"]]], [".min-h-\\[10rem\\]", null, 4, [["min-height", "10rem"]]], [".min-h-\\[12rem\\]", null, 4, [["min-height", "12rem"]]], [".min-h-\\[13rem\\]", null, 4, [["min-height", "13rem"]]], [".min-h-\\[32px\\]", null, 4, [["min-height", "32px"]]], [".min-h-\\[44px\\]", null, 4, [["min-height", "44px"]]], [".min-h-\\[60px\\]", null, 4, [["min-height", "60px"]]], [".min-h-\\[100dvh\\]", null, 4, [["min-height", "100dvh"]]], [".min-h-\\[calc\\(22px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["min-height", "calc(22px * var(--zoom, 1))"]]], [".min-h-full", null, 4, [["min-height", "100%"]]], [".w-2", null, 4, [["width", "calc(var(--spacing) * 2)"]]], [".w-2\\.5", null, 4, [["width", "calc(var(--spacing) * 2.5)"]]], [".w-3", null, 4, [["width", "calc(var(--spacing) * 3)"]]], [".w-3\\.5", null, 4, [["width", "calc(var(--spacing) * 3.5)"]]], [".w-4", null, 4, [["width", "calc(var(--spacing) * 4)"]]], [".w-5", null, 4, [["width", "calc(var(--spacing) * 5)"]]], [".w-7", null, 4, [["width", "calc(var(--spacing) * 7)"]]], [".w-8", null, 4, [["width", "calc(var(--spacing) * 8)"]]], [".w-9", null, 4, [["width", "calc(var(--spacing) * 9)"]]], [".w-10", null, 4, [["width", "calc(var(--spacing) * 10)"]]], [".w-11", null, 4, [["width", "calc(var(--spacing) * 11)"]]], [".w-20", null, 4, [["width", "calc(var(--spacing) * 20)"]]], [".w-40", null, 4, [["width", "calc(var(--spacing) * 40)"]]], [".w-44", null, 4, [["width", "calc(var(--spacing) * 44)"]]], [".w-60", null, 4, [["width", "calc(var(--spacing) * 60)"]]], [".w-\\[0\\.7rem\\]", null, 4, [["width", ".7rem"]]], [".w-\\[0\\.9rem\\]", null, 4, [["width", ".9rem"]]], [".w-\\[1\\.1rem\\]", null, 4, [["width", "1.1rem"]]], [".w-\\[1\\.4rem\\]", null, 4, [["width", "1.4rem"]]], [".w-\\[1\\.5rem\\]", null, 4, [["width", "1.5rem"]]], [".w-\\[1\\.6rem\\]", null, 4, [["width", "1.6rem"]]], [".w-\\[1\\.25rem\\]", null, 4, [["width", "1.25rem"]]], [".w-\\[2\\.4rem\\]", null, 4, [["width", "2.4rem"]]], [".w-\\[2\\.25rem\\]", null, 4, [["width", "2.25rem"]]], [".w-\\[6rem\\]", null, 4, [["width", "6rem"]]], [".w-\\[11rem\\]", null, 4, [["width", "11rem"]]], [".w-\\[13px\\]", null, 4, [["width", "13px"]]], [".w-\\[15rem\\]", null, 4, [["width", "15rem"]]], [".w-\\[16rem\\]", null, 4, [["width", "16rem"]]], [".w-\\[18px\\]", null, 4, [["width", "18px"]]], [".w-\\[100cqi\\]", null, 4, [["width", "100cqi"]]], [".w-\\[300px\\]", null, 4, [["width", "300px"]]], [".w-\\[360px\\]", null, 4, [["width", "360px"]]], [".w-\\[calc\\(\\(100\\%-0\\.875rem\\)\\/8\\)\\]", null, 4, [["width", "calc(12.5% - .109375rem)"]]], [".w-\\[calc\\(100\\%_-_0\\.6rem\\)\\]", null, 4, [["width", "calc(100% - .6rem)"]]], [".w-\\[calc\\(100\\%_-_1rem\\)\\]", null, 4, [["width", "calc(100% - 1rem)"]]], [".w-\\[min\\(22rem\\,calc\\(100vw-3rem\\)\\)\\]", null, 4, [["width", "min(22rem, 100vw - 3rem)"]]], [".w-\\[min\\(26rem\\,80vw\\)\\]", null, 4, [["width", "min(26rem, 80vw)"]]], [".w-\\[min\\(26rem\\,100\\%\\)\\]", null, 4, [["width", "min(26rem, 100%)"]]], [".w-\\[min\\(28rem\\,calc\\(100vw-2\\.5rem\\)\\)\\]", null, 4, [["width", "min(28rem, 100vw - 2.5rem)"]]], [".w-\\[min\\(30rem\\,92vw\\)\\]", null, 4, [["width", "min(30rem, 92vw)"]]], [".w-\\[min\\(32rem\\,100\\%\\)\\]", null, 4, [["width", "min(32rem, 100%)"]]], [".w-\\[min\\(340px\\,calc\\(100vw-16px\\)\\)\\]", null, 4, [["width", "min(340px, 100vw - 16px)"]]], [".w-\\[min\\(360px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(360px, 100vw - 2rem)"]]], [".w-\\[min\\(420px\\,calc\\(100vw_-_16px\\)\\)\\]", null, 4, [["width", "min(420px, 100vw - 16px)"]]], [".w-\\[min\\(480px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(480px, 100vw - 2rem)"]]], [".w-\\[min\\(560px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(560px, 100vw - 2rem)"]]], [".w-\\[var\\(--sidebar-width\\,240px\\)\\]", null, 4, [["width", "var(--sidebar-width, 240px)"]]], [".w-\\[var\\(--tools-width\\)\\]", null, 4, [["width", "var(--tools-width)"]]], [".w-auto", null, 4, [["width", "auto"]]], [".w-full", null, 4, [["width", "100%"]]], [".w-px", null, 4, [["width", "1px"]]], [".max-w-24", null, 4, [["max-width", "calc(var(--spacing) * 24)"]]], [".max-w-32", null, 4, [["max-width", "calc(var(--spacing) * 32)"]]], [".max-w-\\[9rem\\]", null, 4, [["max-width", "9rem"]]], [".max-w-\\[10rem\\]", null, 4, [["max-width", "10rem"]]], [".max-w-\\[11rem\\]", null, 4, [["max-width", "11rem"]]], [".max-w-\\[12rem\\]", null, 4, [["max-width", "12rem"]]], [".max-w-\\[14rem\\]", null, 4, [["max-width", "14rem"]]], [".max-w-\\[16rem\\]", null, 4, [["max-width", "16rem"]]], [".max-w-\\[18rem\\]", null, 4, [["max-width", "18rem"]]], [".max-w-\\[24rem\\]", null, 4, [["max-width", "24rem"]]], [".max-w-\\[25\\%\\]", null, 4, [["max-width", "25%"]]], [".max-w-\\[26rem\\]", null, 4, [["max-width", "26rem"]]], [".max-w-\\[28rem\\]", null, 4, [["max-width", "28rem"]]], [".max-w-\\[35\\%\\]", null, 4, [["max-width", "35%"]]], [".max-w-\\[38\\%\\]", null, 4, [["max-width", "38%"]]], [".max-w-\\[40\\%\\]", null, 4, [["max-width", "40%"]]], [".max-w-\\[45\\%\\]", null, 4, [["max-width", "45%"]]], [".max-w-\\[46rem\\]", null, 4, [["max-width", "46rem"]]], [".max-w-\\[50\\%\\]", null, 4, [["max-width", "50%"]]], [".max-w-\\[55\\%\\]", null, 4, [["max-width", "55%"]]], [".max-w-\\[56rem\\]", null, 4, [["max-width", "56rem"]]], [".max-w-\\[85\\%\\]", null, 4, [["max-width", "85%"]]], [".max-w-\\[96px\\]", null, 4, [["max-width", "96px"]]], [".max-w-\\[140px\\]", null, 4, [["max-width", "140px"]]], [".max-w-\\[260px\\]", null, 4, [["max-width", "260px"]]], [".max-w-\\[320px\\]", null, 4, [["max-width", "320px"]]], [".max-w-\\[min\\(22rem\\,calc\\(100\\%-1\\.5rem\\)\\)\\]", null, 4, [["max-width", "min(22rem, 100% - 1.5rem)"]]], [".max-w-\\[min\\(30rem\\,calc\\(100\\%-1\\.6rem\\)\\)\\]", null, 4, [["max-width", "min(30rem, 100% - 1.6rem)"]]], [".max-w-\\[min\\(34rem\\,calc\\(100\\%-1\\.5rem\\)\\)\\]", null, 4, [["max-width", "min(34rem, 100% - 1.5rem)"]]], [".max-w-\\[min\\(42rem\\,calc\\(100cqi-6\\.9rem\\)\\)\\]", null, 4, [["max-width", "min(42rem, 100cqi - 6.9rem)"]]], [".max-w-\\[min\\(320px\\,calc\\(100vw_-_24px\\)\\)\\]", null, 4, [["max-width", "min(320px, 100vw - 24px)"]]], [".max-w-full", null, 4, [["max-width", "100%"]]], [".max-w-none", null, 4, [["max-width", "none"]]], [".min-w-0", null, 4, [["min-width", "0"]]], [".min-w-6", null, 4, [["min-width", "calc(var(--spacing) * 6)"]]], [".min-w-8", null, 4, [["min-width", "calc(var(--spacing) * 8)"]]], [".min-w-11", null, 4, [["min-width", "calc(var(--spacing) * 11)"]]], [".min-w-12", null, 4, [["min-width", "calc(var(--spacing) * 12)"]]], [".min-w-16", null, 4, [["min-width", "calc(var(--spacing) * 16)"]]], [".min-w-24", null, 4, [["min-width", "calc(var(--spacing) * 24)"]]], [".min-w-36", null, 4, [["min-width", "calc(var(--spacing) * 36)"]]], [".min-w-\\[1\\.25rem\\]", null, 4, [["min-width", "1.25rem"]]], [".min-w-\\[1\\.75rem\\]", null, 4, [["min-width", "1.75rem"]]], [".min-w-\\[3\\.5rem\\]", null, 4, [["min-width", "3.5rem"]]], [".min-w-\\[3rem\\]", null, 4, [["min-width", "3rem"]]], [".min-w-\\[4\\.75rem\\]", null, 4, [["min-width", "4.75rem"]]], [".min-w-\\[5\\.5rem\\]", null, 4, [["min-width", "5.5rem"]]], [".min-w-\\[5\\.375rem\\]", null, 4, [["min-width", "5.375rem"]]], [".min-w-\\[7rem\\]", null, 4, [["min-width", "7rem"]]], [".min-w-\\[8rem\\]", null, 4, [["min-width", "8rem"]]], [".min-w-\\[9rem\\]", null, 4, [["min-width", "9rem"]]], [".min-w-\\[14px\\]", null, 4, [["min-width", "14px"]]], [".min-w-\\[200px\\]", null, 4, [["min-width", "200px"]]], [".min-w-max", null, 4, [["min-width", "max-content"]]], [".flex-1", null, 4, [["flex", "1"]]], [".flex-\\[0_0_5rem\\]", null, 4, [["flex", "0 0 5rem"]]], [".flex-\\[0_0_8px\\]", null, 4, [["flex", "0 0 8px"]]], [".flex-\\[0_1_40\\%\\]", null, 4, [["flex", "0 40%"]]], [".flex-\\[1_1_8rem\\]", null, 4, [["flex", "8rem"]]], [".flex-\\[1_1_9rem\\]", null, 4, [["flex", "9rem"]]], [".flex-\\[1_1_100\\%\\]", null, 4, [["flex", "100%"]]], [".flex-\\[2\\]", null, 4, [["flex", "2"]]], [".flex-initial", null, 4, [["flex", "0 auto"]]], [".flex-none", null, 4, [["flex", "none"]]], [".shrink", null, 4, [["flex-shrink", "1"]]], [".shrink-0", null, 4, [["flex-shrink", "0"]]], [".shrink-\\[0\\.001\\]", null, 4, [["flex-shrink", ".001"]]], [".shrink-\\[2\\]", null, 4, [["flex-shrink", "2"]]], [".shrink-\\[9999\\]", null, 4, [["flex-shrink", "9999"]]], [".grow", null, 4, [["flex-grow", "1"]]], [".basis-0", null, 4, [["flex-basis", "0"]]], [".basis-\\[1\\.75rem\\]", null, 4, [["flex-basis", "1.75rem"]]], [".basis-\\[14rem\\]", null, 4, [["flex-basis", "14rem"]]], [".basis-full", null, 4, [["flex-basis", "100%"]]], [".-translate-y-1\\/2", null, 4, [["--tw-translate-y", "calc(calc(1 / 2 * 100%) * -1)"], ["translate", "var(--tw-translate-x) var(--tw-translate-y)"]]], [".\\[transform\\:translateY\\(-50\\%\\)\\]", null, 4, [["transform", "translateY(-50%)"]]], [".transform", null, 4, [["transform", "var(--tw-rotate-x, ) var(--tw-rotate-y, ) var(--tw-rotate-z, ) var(--tw-skew-x, ) var(--tw-skew-y, )"]]], [".animate-drop-zone", null, 4, [["animation", "var(--animate-drop-zone)"]]], [".animate-host-pulse", null, 4, [["animation", "var(--animate-host-pulse)"]]], [".animate-pulse", null, 4, [["animation", "var(--animate-pulse)"]]], [".animate-toast-in", null, 4, [["animation", "var(--animate-toast-in)"]]], [".cursor-col-resize", null, 4, [["cursor", "col-resize"]]], [".cursor-crosshair", null, 4, [["cursor", "crosshair"]]], [".cursor-default", null, 4, [["cursor", "default"]]], [".cursor-grab", null, 4, [["cursor", "grab"]]], [".cursor-grabbing", null, 4, [["cursor", "grabbing"]]], [".cursor-pointer", null, 4, [["cursor", "pointer"]]], [".cursor-row-resize", null, 4, [["cursor", "row-resize"]]], [".touch-none", null, 4, [["touch-action", "none"]]], [".resize", null, 4, [["resize", "both"]]], [".resize-none", null, 4, [["resize", "none"]]], [".resize-y", null, 4, [["resize", "vertical"]]], [".\\[scrollbar-width\\:none\\]", null, 4, [["scrollbar-width", "none"]]], [".list-decimal", null, 4, [["list-style-type", "decimal"]]], [".list-disc", null, 4, [["list-style-type", "disc"]]], [".list-none", null, 4, [["list-style-type", "none"]]], [".appearance-none", null, 4, [["appearance", "none"]]], [".grid-cols-8", null, 4, [["grid-template-columns", "repeat(8, minmax(0, 1fr))"]]], [".grid-cols-\\[1fr_auto_1fr\\]", null, 4, [["grid-template-columns", "1fr auto 1fr"]]], [".grid-cols-\\[2\\.5rem_2\\.5rem_0\\.9rem_minmax\\(0\\,1fr\\)\\]", null, 4, [["grid-template-columns", "2.5rem 2.5rem .9rem minmax(0, 1fr)"]]], [".grid-cols-\\[auto_minmax\\(0\\,1fr\\)\\]", null, 4, [["grid-template-columns", "auto minmax(0, 1fr)"]]], [".grid-cols-\\[repeat\\(2\\,minmax\\(0\\,1fr\\)\\)\\]", null, 4, [["grid-template-columns", "repeat(2, minmax(0, 1fr))"]]], [".flex-col", null, 4, [["flex-direction", "column"]]], [".flex-row", null, 4, [["flex-direction", "row"]]], [".flex-wrap", null, 4, [["flex-wrap", "wrap"]]], [".place-items-center", null, 4, [["place-items", "center"]]], [".content-center", null, 4, [["align-content", "center"]]], [".items-baseline", null, 4, [["align-items", "baseline"]]], [".items-center", null, 4, [["align-items", "center"]]], [".items-end", null, 4, [["align-items", "flex-end"]]], [".items-start", null, 4, [["align-items", "flex-start"]]], [".items-stretch", null, 4, [["align-items", "stretch"]]], [".justify-between", null, 4, [["justify-content", "space-between"]]], [".justify-center", null, 4, [["justify-content", "center"]]], [".justify-end", null, 4, [["justify-content", "flex-end"]]], [".justify-start", null, 4, [["justify-content", "flex-start"]]], [".justify-items-center", null, 4, [["justify-items", "center"]]], [".justify-items-start", null, 4, [["justify-items", "start"]]], [".gap-0", null, 4, [["gap", "0"]]], [".gap-0\\.5", null, 4, [["gap", "calc(var(--spacing) * .5)"]]], [".gap-1", null, 4, [["gap", "var(--spacing)"]]], [".gap-1\\.5", null, 4, [["gap", "calc(var(--spacing) * 1.5)"]]], [".gap-2", null, 4, [["gap", "calc(var(--spacing) * 2)"]]], [".gap-3", null, 4, [["gap", "calc(var(--spacing) * 3)"]]], [".gap-4", null, 4, [["gap", "calc(var(--spacing) * 4)"]]], [".gap-6", null, 4, [["gap", "calc(var(--spacing) * 6)"]]], [".gap-\\[0\\.1rem\\]", null, 4, [["gap", ".1rem"]]], [".gap-\\[0\\.2rem\\]", null, 4, [["gap", ".2rem"]]], [".gap-\\[0\\.3rem\\]", null, 4, [["gap", ".3rem"]]], [".gap-\\[0\\.4rem\\]", null, 4, [["gap", ".4rem"]]], [".gap-\\[0\\.05rem\\]", null, 4, [["gap", ".05rem"]]], [".gap-\\[0\\.6rem\\]", null, 4, [["gap", ".6rem"]]], [".gap-\\[0\\.8rem\\]", null, 4, [["gap", ".8rem"]]], [".gap-\\[0\\.15rem\\]", null, 4, [["gap", ".15rem"]]], [".gap-\\[0\\.16rem\\]", null, 4, [["gap", ".16rem"]]], [".gap-\\[0\\.25rem\\]", null, 4, [["gap", ".25rem"]]], [".gap-\\[0\\.32rem\\]", null, 4, [["gap", ".32rem"]]], [".gap-\\[0\\.35rem\\]", null, 4, [["gap", ".35rem"]]], [".gap-\\[0\\.45rem\\]", null, 4, [["gap", ".45rem"]]], [".gap-\\[0\\.55rem\\]", null, 4, [["gap", ".55rem"]]], [".gap-\\[0\\.65rem\\]", null, 4, [["gap", ".65rem"]]], [".gap-\\[0\\.85rem\\]", null, 4, [["gap", ".85rem"]]], [".gap-\\[2px\\]", null, 4, [["gap", "2px"]]], [".gap-\\[3px\\]", null, 4, [["gap", "3px"]]], [".gap-\\[7px\\]", null, 4, [["gap", "7px"]]], [".gap-\\[13px\\]", null, 4, [["gap", "13px"]]], [":where(.space-y-0\\.5 > :not(:last-child))", null, 4, [["--tw-space-y-reverse", "0"], ["margin-block-start", "calc(calc(var(--spacing) * .5) * var(--tw-space-y-reverse))"], ["margin-block-end", "calc(calc(var(--spacing) * .5) * calc(1 - var(--tw-space-y-reverse)))"]]], [".gap-x-2", null, 4, [["column-gap", "calc(var(--spacing) * 2)"]]], [".gap-x-3", null, 4, [["column-gap", "calc(var(--spacing) * 3)"]]], [".gap-x-4", null, 4, [["column-gap", "calc(var(--spacing) * 4)"]]], [".gap-x-\\[0\\.4rem\\]", null, 4, [["column-gap", ".4rem"]]], [".gap-x-\\[0\\.6rem\\]", null, 4, [["column-gap", ".6rem"]]], [".gap-y-1", null, 4, [["row-gap", "var(--spacing)"]]], [".gap-y-2", null, 4, [["row-gap", "calc(var(--spacing) * 2)"]]], [".gap-y-\\[0\\.3rem\\]", null, 4, [["row-gap", ".3rem"]]], [".self-center", null, 4, [["align-self", "center"]]], [".self-end", null, 4, [["align-self", "flex-end"]]], [".self-start", null, 4, [["align-self", "flex-start"]]], [".self-stretch", null, 4, [["align-self", "stretch"]]], [".justify-self-start", null, 4, [["justify-self", "flex-start"]]], [".truncate", null, 4, [["text-overflow", "ellipsis"], ["white-space", "nowrap"], ["overflow", "hidden"]]], [".overflow-auto", null, 4, [["overflow", "auto"]]], [".overflow-hidden", null, 4, [["overflow", "hidden"]]], [".overflow-visible", null, 4, [["overflow", "visible"]]], [".overflow-x-auto", null, 4, [["overflow-x", "auto"]]], [".overflow-x-hidden", null, 4, [["overflow-x", "hidden"]]], [".overflow-y-auto", null, 4, [["overflow-y", "auto"]]], [".overflow-y-hidden", null, 4, [["overflow-y", "hidden"]]], [".overscroll-contain", null, 4, [["overscroll-behavior", "contain"]]], [".overscroll-x-contain", null, 4, [["overscroll-behavior-x", "contain"]]], [".rounded, .rounded-\\[0\\.25rem\\]", null, 4, [["border-radius", ".25rem"]]], [".rounded-\\[1\\.5rem\\]", null, 4, [["border-radius", "1.5rem"]]], [".rounded-\\[2px\\]", null, 4, [["border-radius", "2px"]]], [".rounded-\\[3px\\]", null, 4, [["border-radius", "3px"]]], [".rounded-\\[6px\\]", null, 4, [["border-radius", "6px"]]], [".rounded-\\[12px\\]", null, 4, [["border-radius", "12px"]]], [".rounded-\\[50\\%\\]", null, 4, [["border-radius", "50%"]]], [".rounded-\\[999px\\]", null, 4, [["border-radius", "999px"]]], [".rounded-\\[calc\\(var\\(--radius\\)\\*2\\)\\]", null, 4, [["border-radius", "calc(var(--radius) * 2)"]]], [".rounded-\\[var\\(--card-radius\\,8px\\)\\]", null, 4, [["border-radius", "var(--card-radius, 8px)"]]], [".rounded-\\[var\\(--card-radius\\,12px\\)\\]", null, 4, [["border-radius", "var(--card-radius, 12px)"]]], [".rounded-full", null, 4, [["border-radius", "3.40282e38px"]]], [".rounded-none", null, 4, [["border-radius", "0"]]], [".rounded-soft", null, 4, [["border-radius", "var(--radius-pane)"]]], [".rounded-ui", null, 4, [["border-radius", "var(--radius)"]]], [".rounded-t-\\[12px\\]", null, 4, [["border-top-left-radius", "12px"], ["border-top-right-radius", "12px"]]], [".rounded-t-none", null, 4, [["border-top-left-radius", "0"], ["border-top-right-radius", "0"]]], [".rounded-br-\\[3px\\]", null, 4, [["border-bottom-right-radius", "3px"]]], [".rounded-bl-\\[3px\\]", null, 4, [["border-bottom-left-radius", "3px"]]], [".rounded-bl-\\[6px\\]", null, 4, [["border-bottom-left-radius", "6px"]]], [".border", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "1px"]]], [".border-0", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "0"]]], [".border-\\[1\\.5px\\]", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "1.5px"]]], [".border-t", null, 4, [["border-top-style", "var(--tw-border-style)"], ["border-top-width", "1px"]]], [".border-r", null, 4, [["border-right-style", "var(--tw-border-style)"], ["border-right-width", "1px"]]], [".border-b", null, 4, [["border-bottom-style", "var(--tw-border-style)"], ["border-bottom-width", "1px"]]], [".border-l", null, 4, [["border-left-style", "var(--tw-border-style)"], ["border-left-width", "1px"]]], [".border-l-\\[3px\\]", null, 4, [["border-left-style", "var(--tw-border-style)"], ["border-left-width", "3px"]]], [".border-solid", null, 4, [["--tw-border-style", "solid"], ["border-style", "solid"]]], [".border-accent", null, 4, [["border-color", "var(--accent)"]]], [".border-overlay-0", null, 4, [["border-color", "var(--overlay-0)"]]], [".border-overlay-1", null, 4, [["border-color", "var(--overlay-1)"]]], [".border-red", null, 4, [["border-color", "var(--red)"]]], [".border-subtext-0", null, 4, [["border-color", "var(--subtext-0)"]]], [".border-surface-0", null, 4, [["border-color", "var(--surface-0)"]]], [".border-surface-1", null, 4, [["border-color", "var(--surface-1)"]]], [".border-teal", null, 4, [["border-color", "var(--teal)"]]], [".border-yellow", null, 4, [["border-color", "var(--yellow)"]]], [".border-l-accent", null, 4, [["border-left-color", "var(--accent)"]]], [".border-l-green", null, 4, [["border-left-color", "var(--green)"]]], [".border-l-red", null, 4, [["border-left-color", "var(--red)"]]], [".border-l-yellow", null, 4, [["border-left-color", "var(--yellow)"]]], [".bg-\\[\\#161616\\]", null, 4, [["background-color", "#161616"]]], [".bg-\\[\\#fff\\]", null, 4, [["background-color", "#fff"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_8\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_8\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 8%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 12%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 15%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_22\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_22\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 22%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--blue\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--blue)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--blue\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--blue) 15%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--green\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--green)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--green\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--green) 9%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_7\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--red)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_7\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--red) 7%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--red)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--red) 9%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_42\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_42\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--surface-1) 42%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_70\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_70\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--surface-1) 70%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--text)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--text) 10%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_8\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--yellow)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_8\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--yellow) 8%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--yellow)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--yellow) 15%,transparent)"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["background-color", "#00000080"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.7\\)\\]", null, 4, [["background-color", "#000000b3"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.55\\)\\]", null, 4, [["background-color", "#0000008c"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.62\\)\\]", null, 4, [["background-color", "#0000009e"]]], [".bg-\\[var\\(--accent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[var\\(--backdrop\\)\\]", null, 4, [["background-color", "var(--backdrop)"]]], [".bg-\\[var\\(--bg\\)\\]", null, 4, [["background-color", "var(--bg)"]]], [".bg-\\[var\\(--card-bg\\)\\]", null, 4, [["background-color", "var(--card-bg)"]]], [".bg-\\[var\\(--picker-bg\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--picker-bg, var(--panel-bg))"]]], [".bg-\\[var\\(--surface-1\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[var\\(--workspace-tools-bg\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--workspace-tools-bg, var(--panel-bg))"]]], [".bg-accent, .bg-accent\\/10", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/10", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 10%, transparent)"]]], [".bg-accent\\/15", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 15%, transparent)"]]], [".bg-accent\\/35", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/35", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 35%, transparent)"]]], [".bg-fg", null, 4, [["background-color", "var(--text)"]]], [".bg-green, .bg-green\\/15", null, 4, [["background-color", "var(--green)"]]], [".bg-green\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--green) 15%, transparent)"]]], [".bg-overlay-0", null, 4, [["background-color", "var(--overlay-0)"]]], [".bg-overlay-1", null, 4, [["background-color", "var(--overlay-1)"]]], [".bg-panel-bg", null, 4, [["background-color", "var(--panel-bg)"]]], [".bg-red, .bg-red\\/15", null, 4, [["background-color", "var(--red)"]]], [".bg-red\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--red) 15%, transparent)"]]], [".bg-subtext-0", null, 4, [["background-color", "var(--subtext-0)"]]], [".bg-surface-0", null, 4, [["background-color", "var(--surface-0)"]]], [".bg-surface-1, .bg-surface-1\\/30", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/30", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 30%, transparent)"]]], [".bg-surface-1\\/60", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/60", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 60%, transparent)"]]], [".bg-surface-1\\/70", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/70", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 70%, transparent)"]]], [".bg-transparent", null, 4, [["background-color", "#0000"]]], [".bg-yellow", null, 4, [["background-color", "var(--yellow)"]]], [".object-contain", null, 4, [["object-fit", "contain"]]], [".object-cover", null, 4, [["object-fit", "cover"]]], [".p-0", null, 4, [["padding", "0"]]], [".p-0\\.5", null, 4, [["padding", "calc(var(--spacing) * .5)"]]], [".p-1", null, 4, [["padding", "var(--spacing)"]]], [".p-2", null, 4, [["padding", "calc(var(--spacing) * 2)"]]], [".p-3", null, 4, [["padding", "calc(var(--spacing) * 3)"]]], [".p-4", null, 4, [["padding", "calc(var(--spacing) * 4)"]]], [".p-5", null, 4, [["padding", "calc(var(--spacing) * 5)"]]], [".p-6", null, 4, [["padding", "calc(var(--spacing) * 6)"]]], [".p-\\[0\\.2rem\\]", null, 4, [["padding", ".2rem"]]], [".p-\\[0\\.4rem\\]", null, 4, [["padding", ".4rem"]]], [".p-\\[0\\.5rem\\]", null, 4, [["padding", ".5rem"]]], [".p-\\[0\\.9rem\\]", null, 4, [["padding", ".9rem"]]], [".p-\\[0\\.35rem\\]", null, 4, [["padding", ".35rem"]]], [".p-\\[0\\.45rem\\]", null, 4, [["padding", ".45rem"]]], [".p-\\[0\\.55rem\\]", null, 4, [["padding", ".55rem"]]], [".p-\\[0\\.65rem\\]", null, 4, [["padding", ".65rem"]]], [".px-0", null, 4, [["padding-inline", "0"]]], [".px-1", null, 4, [["padding-inline", "var(--spacing)"]]], [".px-1\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 1.5)"]]], [".px-2", null, 4, [["padding-inline", "calc(var(--spacing) * 2)"]]], [".px-2\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 2.5)"]]], [".px-3", null, 4, [["padding-inline", "calc(var(--spacing) * 3)"]]], [".px-3\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 3.5)"]]], [".px-4", null, 4, [["padding-inline", "calc(var(--spacing) * 4)"]]], [".px-8", null, 4, [["padding-inline", "calc(var(--spacing) * 8)"]]], [".px-\\[0\\.2rem\\]", null, 4, [["padding-inline", ".2rem"]]], [".px-\\[0\\.3rem\\]", null, 4, [["padding-inline", ".3rem"]]], [".px-\\[0\\.4rem\\]", null, 4, [["padding-inline", ".4rem"]]], [".px-\\[0\\.5rem\\]", null, 4, [["padding-inline", ".5rem"]]], [".px-\\[0\\.6rem\\]", null, 4, [["padding-inline", ".6rem"]]], [".px-\\[0\\.7rem\\]", null, 4, [["padding-inline", ".7rem"]]], [".px-\\[0\\.8rem\\]", null, 4, [["padding-inline", ".8rem"]]], [".px-\\[0\\.9rem\\]", null, 4, [["padding-inline", ".9rem"]]], [".px-\\[0\\.26rem\\]", null, 4, [["padding-inline", ".26rem"]]], [".px-\\[0\\.28rem\\]", null, 4, [["padding-inline", ".28rem"]]], [".px-\\[0\\.35rem\\]", null, 4, [["padding-inline", ".35rem"]]], [".px-\\[0\\.42rem\\]", null, 4, [["padding-inline", ".42rem"]]], [".px-\\[0\\.45rem\\]", null, 4, [["padding-inline", ".45rem"]]], [".px-\\[0\\.48rem\\]", null, 4, [["padding-inline", ".48rem"]]], [".px-\\[0\\.55rem\\]", null, 4, [["padding-inline", ".55rem"]]], [".px-\\[0\\.65rem\\]", null, 4, [["padding-inline", ".65rem"]]], [".px-\\[0\\.75rem\\]", null, 4, [["padding-inline", ".75rem"]]], [".px-\\[0\\.85rem\\]", null, 4, [["padding-inline", ".85rem"]]], [".px-\\[1\\.4rem\\]", null, 4, [["padding-inline", "1.4rem"]]], [".px-\\[3px\\]", null, 4, [["padding-inline", "3px"]]], [".px-\\[10px\\]", null, 4, [["padding-inline", "10px"]]], [".px-\\[11px\\]", null, 4, [["padding-inline", "11px"]]], [".py-0", null, 4, [["padding-block", "0"]]], [".py-0\\.5", null, 4, [["padding-block", "calc(var(--spacing) * .5)"]]], [".py-1", null, 4, [["padding-block", "var(--spacing)"]]], [".py-1\\.5", null, 4, [["padding-block", "calc(var(--spacing) * 1.5)"]]], [".py-2", null, 4, [["padding-block", "calc(var(--spacing) * 2)"]]], [".py-3", null, 4, [["padding-block", "calc(var(--spacing) * 3)"]]], [".py-4", null, 4, [["padding-block", "calc(var(--spacing) * 4)"]]], [".py-8", null, 4, [["padding-block", "calc(var(--spacing) * 8)"]]], [".py-\\[0\\.1rem\\]", null, 4, [["padding-block", ".1rem"]]], [".py-\\[0\\.2rem\\]", null, 4, [["padding-block", ".2rem"]]], [".py-\\[0\\.3rem\\]", null, 4, [["padding-block", ".3rem"]]], [".py-\\[0\\.4em\\]", null, 4, [["padding-block", ".4em"]]], [".py-\\[0\\.4rem\\]", null, 4, [["padding-block", ".4rem"]]], [".py-\\[0\\.05rem\\]", null, 4, [["padding-block", ".05rem"]]], [".py-\\[0\\.6rem\\]", null, 4, [["padding-block", ".6rem"]]], [".py-\\[0\\.8rem\\]", null, 4, [["padding-block", ".8rem"]]], [".py-\\[0\\.12rem\\]", null, 4, [["padding-block", ".12rem"]]], [".py-\\[0\\.14rem\\]", null, 4, [["padding-block", ".14rem"]]], [".py-\\[0\\.15rem\\]", null, 4, [["padding-block", ".15rem"]]], [".py-\\[0\\.18rem\\]", null, 4, [["padding-block", ".18rem"]]], [".py-\\[0\\.25rem\\]", null, 4, [["padding-block", ".25rem"]]], [".py-\\[0\\.28rem\\]", null, 4, [["padding-block", ".28rem"]]], [".py-\\[0\\.32rem\\]", null, 4, [["padding-block", ".32rem"]]], [".py-\\[0\\.35em\\]", null, 4, [["padding-block", ".35em"]]], [".py-\\[0\\.35rem\\]", null, 4, [["padding-block", ".35rem"]]], [".py-\\[0\\.42rem\\]", null, 4, [["padding-block", ".42rem"]]], [".py-\\[0\\.45rem\\]", null, 4, [["padding-block", ".45rem"]]], [".py-\\[0\\.55rem\\]", null, 4, [["padding-block", ".55rem"]]], [".py-\\[0\\.65rem\\]", null, 4, [["padding-block", ".65rem"]]], [".py-\\[2px\\]", null, 4, [["padding-block", "2px"]]], [".py-\\[3px\\]", null, 4, [["padding-block", "3px"]]], [".py-\\[6px\\]", null, 4, [["padding-block", "6px"]]], [".py-px", null, 4, [["padding-block", "1px"]]], [".pt-1", null, 4, [["padding-top", "var(--spacing)"]]], [".pt-2", null, 4, [["padding-top", "calc(var(--spacing) * 2)"]]], [".pt-2\\.5", null, 4, [["padding-top", "calc(var(--spacing) * 2.5)"]]], [".pt-3", null, 4, [["padding-top", "calc(var(--spacing) * 3)"]]], [".pt-4", null, 4, [["padding-top", "calc(var(--spacing) * 4)"]]], [".pt-5", null, 4, [["padding-top", "calc(var(--spacing) * 5)"]]], [".pt-\\[0\\.2rem\\]", null, 4, [["padding-top", ".2rem"]]], [".pt-\\[0\\.4rem\\]", null, 4, [["padding-top", ".4rem"]]], [".pt-\\[0\\.6rem\\]", null, 4, [["padding-top", ".6rem"]]], [".pt-\\[0\\.85rem\\]", null, 4, [["padding-top", ".85rem"]]], [".pt-\\[2px\\]", null, 4, [["padding-top", "2px"]]], [".pt-\\[12vh\\]", null, 4, [["padding-top", "12vh"]]], [".pt-\\[env\\(safe-area-inset-top\\)\\]", null, 4, [["padding-top", "env(safe-area-inset-top)"]]], [".pt-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-top\\)\\)\\]", null, 4, [["padding-top", "max(.5rem, env(safe-area-inset-top))"]]], [".pr-0\\.5", null, 4, [["padding-right", "calc(var(--spacing) * .5)"]]], [".pr-1", null, 4, [["padding-right", "var(--spacing)"]]], [".pr-1\\.5", null, 4, [["padding-right", "calc(var(--spacing) * 1.5)"]]], [".pr-2", null, 4, [["padding-right", "calc(var(--spacing) * 2)"]]], [".pr-3", null, 4, [["padding-right", "calc(var(--spacing) * 3)"]]], [".pr-12", null, 4, [["padding-right", "calc(var(--spacing) * 12)"]]], [".pr-\\[0\\.6rem\\]", null, 4, [["padding-right", ".6rem"]]], [".pr-\\[0\\.7rem\\]", null, 4, [["padding-right", ".7rem"]]], [".pr-\\[0\\.35rem\\]", null, 4, [["padding-right", ".35rem"]]], [".pr-\\[0\\.45rem\\]", null, 4, [["padding-right", ".45rem"]]], [".pr-\\[0\\.55rem\\]", null, 4, [["padding-right", ".55rem"]]], [".pr-\\[3px\\]", null, 4, [["padding-right", "3px"]]], [".pr-\\[env\\(safe-area-inset-right\\)\\]", null, 4, [["padding-right", "env(safe-area-inset-right)"]]], [".pr-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-right\\)\\)\\]", null, 4, [["padding-right", "max(.5rem, env(safe-area-inset-right))"]]], [".pb-1", null, 4, [["padding-bottom", "var(--spacing)"]]], [".pb-1\\.5", null, 4, [["padding-bottom", "calc(var(--spacing) * 1.5)"]]], [".pb-2", null, 4, [["padding-bottom", "calc(var(--spacing) * 2)"]]], [".pb-3", null, 4, [["padding-bottom", "calc(var(--spacing) * 3)"]]], [".pb-4", null, 4, [["padding-bottom", "calc(var(--spacing) * 4)"]]], [".pb-8", null, 4, [["padding-bottom", "calc(var(--spacing) * 8)"]]], [".pb-\\[0\\.3rem\\]", null, 4, [["padding-bottom", ".3rem"]]], [".pb-\\[0\\.4rem\\]", null, 4, [["padding-bottom", ".4rem"]]], [".pb-\\[0\\.25rem\\]", null, 4, [["padding-bottom", ".25rem"]]], [".pb-\\[0\\.55rem\\]", null, 4, [["padding-bottom", ".55rem"]]], [".pb-\\[1\\.4rem\\]", null, 4, [["padding-bottom", "1.4rem"]]], [".pb-\\[calc\\(1\\.5rem\\+env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "calc(1.5rem + env(safe-area-inset-bottom))"]]], [".pb-\\[calc\\(1rem\\+env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "calc(1rem + env(safe-area-inset-bottom))"]]], [".pb-\\[env\\(safe-area-inset-bottom\\)\\]", null, 4, [["padding-bottom", "env(safe-area-inset-bottom)"]]], [".pb-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "max(.5rem, env(safe-area-inset-bottom))"]]], [".pl-1", null, 4, [["padding-left", "var(--spacing)"]]], [".pl-2", null, 4, [["padding-left", "calc(var(--spacing) * 2)"]]], [".pl-3", null, 4, [["padding-left", "calc(var(--spacing) * 3)"]]], [".pl-4", null, 4, [["padding-left", "calc(var(--spacing) * 4)"]]], [".pl-5", null, 4, [["padding-left", "calc(var(--spacing) * 5)"]]], [".pl-6", null, 4, [["padding-left", "calc(var(--spacing) * 6)"]]], [".pl-\\[0\\.45rem\\]", null, 4, [["padding-left", ".45rem"]]], [".pl-\\[0\\.75rem\\]", null, 4, [["padding-left", ".75rem"]]], [".pl-\\[0\\.85rem\\]", null, 4, [["padding-left", ".85rem"]]], [".pl-\\[1\\.2rem\\]", null, 4, [["padding-left", "1.2rem"]]], [".pl-\\[1\\.55rem\\]", null, 4, [["padding-left", "1.55rem"]]], [".pl-\\[1\\.075rem\\]", null, 4, [["padding-left", "1.075rem"]]], [".pl-\\[1\\.525rem\\]", null, 4, [["padding-left", "1.525rem"]]], [".pl-\\[1\\.875rem\\]", null, 4, [["padding-left", "1.875rem"]]], [".pl-\\[85px\\]", null, 4, [["padding-left", "85px"]]], [".pl-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["padding-left", "max(.5rem, env(safe-area-inset-left))"]]], [".pl-\\[max\\(0\\.25rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["padding-left", "max(.25rem, env(safe-area-inset-left))"]]], [".text-center", null, 4, [["text-align", "center"]]], [".text-left", null, 4, [["text-align", "left"]]], [".text-right", null, 4, [["text-align", "right"]]], [".\\[font-family\\:inherit\\]", null, 4, [["font-family", "inherit"]]], [".\\[font-family\\:ui-monospace\\,SFMono-Regular\\,Menlo\\,monospace\\]", null, 4, [["font-family", "ui-monospace, SFMono-Regular, Menlo, monospace"]]], [".\\[font-family\\:var\\(--font-mono\\)\\], .font-mono", null, 4, [["font-family", "var(--font-mono)"]]], [".text-sm", null, 4, [["font-size", "var(--text-sm)"], ["line-height", "var(--tw-leading, var(--text-sm--line-height))"]]], [".text-xs", null, 4, [["font-size", "var(--text-xs)"], ["line-height", "var(--tw-leading, var(--text-xs--line-height))"]]], [".\\[font-size\\:inherit\\]", null, 4, [["font-size", "inherit"]]], [".text-\\[0\\.6rem\\]", null, 4, [["font-size", ".6rem"]]], [".text-\\[0\\.7rem\\]", null, 4, [["font-size", ".7rem"]]], [".text-\\[0\\.8em\\]", null, 4, [["font-size", ".8em"]]], [".text-\\[0\\.8rem\\]", null, 4, [["font-size", ".8rem"]]], [".text-\\[0\\.9em\\]", null, 4, [["font-size", ".9em"]]], [".text-\\[0\\.9rem\\]", null, 4, [["font-size", ".9rem"]]], [".text-\\[0\\.54rem\\]", null, 4, [["font-size", ".54rem"]]], [".text-\\[0\\.58rem\\]", null, 4, [["font-size", ".58rem"]]], [".text-\\[0\\.62rem\\]", null, 4, [["font-size", ".62rem"]]], [".text-\\[0\\.63rem\\]", null, 4, [["font-size", ".63rem"]]], [".text-\\[0\\.64rem\\]", null, 4, [["font-size", ".64rem"]]], [".text-\\[0\\.65rem\\]", null, 4, [["font-size", ".65rem"]]], [".text-\\[0\\.66rem\\]", null, 4, [["font-size", ".66rem"]]], [".text-\\[0\\.66rem\\]\\!", null, 4, [["font-size", ".66rem", 1]]], [".text-\\[0\\.68rem\\]", null, 4, [["font-size", ".68rem"]]], [".text-\\[0\\.72rem\\]", null, 4, [["font-size", ".72rem"]]], [".text-\\[0\\.74rem\\]", null, 4, [["font-size", ".74rem"]]], [".text-\\[0\\.75rem\\]", null, 4, [["font-size", ".75rem"]]], [".text-\\[0\\.76rem\\]", null, 4, [["font-size", ".76rem"]]], [".text-\\[0\\.77rem\\]", null, 4, [["font-size", ".77rem"]]], [".text-\\[0\\.78rem\\]", null, 4, [["font-size", ".78rem"]]], [".text-\\[0\\.82rem\\]", null, 4, [["font-size", ".82rem"]]], [".text-\\[0\\.83rem\\]", null, 4, [["font-size", ".83rem"]]], [".text-\\[0\\.85rem\\]", null, 4, [["font-size", ".85rem"]]], [".text-\\[0\\.88rem\\]", null, 4, [["font-size", ".88rem"]]], [".text-\\[0\\.92em\\]", null, 4, [["font-size", ".92em"]]], [".text-\\[0\\.95rem\\]", null, 4, [["font-size", ".95rem"]]], [".text-\\[0\\.875rem\\]", null, 4, [["font-size", ".875rem"]]], [".text-\\[1\\.1rem\\]", null, 4, [["font-size", "1.1rem"]]], [".text-\\[1\\.4em\\]", null, 4, [["font-size", "1.4em"]]], [".text-\\[1\\.6rem\\]", null, 4, [["font-size", "1.6rem"]]], [".text-\\[1\\.15rem\\]", null, 4, [["font-size", "1.15rem"]]], [".text-\\[1rem\\]", null, 4, [["font-size", "1rem"]]], [".text-\\[2\\.4rem\\]", null, 4, [["font-size", "2.4rem"]]], [".text-\\[9px\\]", null, 4, [["font-size", "9px"]]], [".text-\\[10px\\]", null, 4, [["font-size", "10px"]]], [".text-\\[11px\\]", null, 4, [["font-size", "11px"]]], [".text-\\[12\\.5px\\]", null, 4, [["font-size", "12.5px"]]], [".text-\\[12px\\]", null, 4, [["font-size", "12px"]]], [".text-\\[13px\\]", null, 4, [["font-size", "13px"]]], [".text-\\[14px\\]", null, 4, [["font-size", "14px"]]], [".text-\\[calc\\(0\\.95rem\\*var\\(--chat-font-scale\\,1\\)\\)\\]", null, 4, [["font-size", "calc(.95rem * var(--chat-font-scale, 1))"]]], [".text-\\[length\\:calc\\(13px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["font-size", "calc(13px * var(--zoom, 1))"]]], [".leading-4", null, 4, [["--tw-leading", "calc(var(--spacing) * 4)"], ["line-height", "calc(var(--spacing) * 4)"]]], [".leading-\\[1\\.1\\]", null, 4, [["--tw-leading", "1.1"], ["line-height", "1.1"]]], [".leading-\\[1\\.2\\]", null, 4, [["--tw-leading", "1.2"], ["line-height", "1.2"]]], [".leading-\\[1\\.3\\]", null, 4, [["--tw-leading", "1.3"], ["line-height", "1.3"]]], [".leading-\\[1\\.4\\]", null, 4, [["--tw-leading", "1.4"], ["line-height", "1.4"]]], [".leading-\\[1\\.5\\]", null, 4, [["--tw-leading", "1.5"], ["line-height", "1.5"]]], [".leading-\\[1\\.6\\]", null, 4, [["--tw-leading", "1.6"], ["line-height", "1.6"]]], [".leading-\\[1\\.45\\]", null, 4, [["--tw-leading", "1.45"], ["line-height", "1.45"]]], [".leading-\\[18px\\]", null, 4, [["--tw-leading", "18px"], ["line-height", "18px"]]], [".leading-none", null, 4, [["--tw-leading", "1"], ["line-height", "1"]]], [".leading-relaxed", null, 4, [["--tw-leading", "var(--leading-relaxed)"], ["line-height", "var(--leading-relaxed)"]]], [".leading-tight", null, 4, [["--tw-leading", "var(--leading-tight)"], ["line-height", "var(--leading-tight)"]]], [".\\[line-height\\:inherit\\]", null, 4, [["line-height", "inherit"]]], [".font-bold", null, 4, [["--tw-font-weight", "var(--font-weight-bold)"], ["font-weight", "var(--font-weight-bold)"]]], [".font-medium", null, 4, [["--tw-font-weight", "var(--font-weight-medium)"], ["font-weight", "var(--font-weight-medium)"]]], [".font-normal", null, 4, [["--tw-font-weight", "var(--font-weight-normal)"], ["font-weight", "var(--font-weight-normal)"]]], [".font-semibold", null, 4, [["--tw-font-weight", "var(--font-weight-semibold)"], ["font-weight", "var(--font-weight-semibold)"]]], [".\\[font-weight\\:inherit\\]", null, 4, [["font-weight", "inherit"]]], [".tracking-\\[-0\\.02em\\]", null, 4, [["--tw-tracking", "-.02em"], ["letter-spacing", "-.02em"]]], [".tracking-\\[0\\.03em\\]", null, 4, [["--tw-tracking", ".03em"], ["letter-spacing", ".03em"]]], [".tracking-\\[0\\.04em\\]", null, 4, [["--tw-tracking", ".04em"], ["letter-spacing", ".04em"]]], [".tracking-\\[0\\.06em\\]", null, 4, [["--tw-tracking", ".06em"], ["letter-spacing", ".06em"]]], [".tracking-\\[0\\.08em\\]", null, 4, [["--tw-tracking", ".08em"], ["letter-spacing", ".08em"]]], [".tracking-\\[0\\.09em\\]", null, 4, [["--tw-tracking", ".09em"], ["letter-spacing", ".09em"]]], [".tracking-\\[0\\.22em\\]", null, 4, [["--tw-tracking", ".22em"], ["letter-spacing", ".22em"]]], [".tracking-wide", null, 4, [["--tw-tracking", "var(--tracking-wide)"], ["letter-spacing", "var(--tracking-wide)"]]], [".\\[overflow-wrap\\:anywhere\\]", null, 4, [["overflow-wrap", "anywhere"]]], [".break-words", null, 4, [["overflow-wrap", "break-word"]]], [".\\[word-break\\:break-word\\]", null, 4, [["word-break", "break-word"]]], [".text-ellipsis", null, 4, [["text-overflow", "ellipsis"]]], [".whitespace-normal", null, 4, [["white-space", "normal"]]], [".whitespace-nowrap", null, 4, [["white-space", "nowrap"]]], [".whitespace-pre", null, 4, [["white-space", "pre"]]], [".whitespace-pre-wrap", null, 4, [["white-space", "pre-wrap"]]], [".\\[tab-size\\:2\\]", null, 4, [["tab-size", "2"]]], [".text-\\[color\\:var\\(--git-muted\\)\\]", null, 4, [["color", "var(--git-muted)"]]], [".text-\\[var\\(--subtext-0\\)\\]", null, 4, [["color", "var(--subtext-0)"]]], [".text-\\[var\\(--text\\)\\]", null, 4, [["color", "var(--text)"]]], [".text-accent", null, 4, [["color", "var(--accent)"]]], [".text-blue", null, 4, [["color", "var(--blue)"]]], [".text-current", null, 4, [["color", "currentColor"]]], [".text-fg", null, 4, [["color", "var(--text)"]]], [".text-green", null, 4, [["color", "var(--green)"]]], [".text-inherit", null, 4, [["color", "inherit"]]], [".text-mauve", null, 4, [["color", "var(--mauve)"]]], [".text-overlay-0", null, 4, [["color", "var(--overlay-0)"]]], [".text-overlay-1", null, 4, [["color", "var(--overlay-1)"]]], [".text-panel-bg", null, 4, [["color", "var(--panel-bg)"]]], [".text-peach", null, 4, [["color", "var(--peach)"]]], [".text-red", null, 4, [["color", "var(--red)"]]], [".text-red\\!", null, 4, [["color", "var(--red)", 1]]], [".text-subtext-0", null, 4, [["color", "var(--subtext-0)"]]], [".text-yellow", null, 4, [["color", "var(--yellow)"]]], [".capitalize", null, 4, [["text-transform", "capitalize"]]], [".uppercase", null, 4, [["text-transform", "uppercase"]]], [".italic", null, 4, [["font-style", "italic"]]], [".not-italic", null, 4, [["font-style", "normal"]]], [".tabular-nums", null, 4, [["--tw-numeric-spacing", "tabular-nums"], ["font-variant-numeric", "var(--tw-ordinal, ) var(--tw-slashed-zero, ) var(--tw-numeric-figure, ) var(--tw-numeric-spacing, ) var(--tw-numeric-fraction, )"]]], [".\\[font-variant-numeric\\:tabular-nums\\]", null, 4, [["font-variant-numeric", "tabular-nums"]]], [".line-through", null, 4, [["text-decoration-line", "line-through"]]], [".no-underline", null, 4, [["text-decoration-line", "none"]]], [".underline", null, 4, [["text-decoration-line", "underline"]]], [".underline-offset-2", null, 4, [["text-underline-offset", "2px"]]], [".opacity-0", null, 4, [["opacity", "0"]]], [".opacity-40", null, 4, [["opacity", ".4"]]], [".opacity-60", null, 4, [["opacity", ".6"]]], [".opacity-70", null, 4, [["opacity", ".7"]]], [".opacity-75", null, 4, [["opacity", ".75"]]], [".opacity-80", null, 4, [["opacity", ".8"]]], [".opacity-100", null, 4, [["opacity", "1"]]], [".opacity-\\[0\\.72\\]", null, 4, [["opacity", ".72"]]], [".shadow", null, 4, [["--tw-shadow", "0 1px 3px 0 var(--tw-shadow-color, #0000001a), 0 1px 2px -1px var(--tw-shadow-color, #0000001a)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_1px_4px_rgba\\(0\\,0\\,0\\,0\\.4\\)\\]", null, 4, [["--tw-shadow", "0 1px 4px var(--tw-shadow-color, #0006)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_2px_8px_rgba\\(0\\,0\\,0\\,0\\.4\\)\\]", null, 4, [["--tw-shadow", "0 2px 8px var(--tw-shadow-color, #0006)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_2px_8px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 2px 8px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_6px_20px_rgba\\(0\\,0\\,0\\,0\\.3\\)\\]", null, 4, [["--tw-shadow", "0 6px 20px var(--tw-shadow-color, #0000004d)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_24px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 8px 24px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_24px_rgba\\(0\\,0\\,0\\,0\\.45\\)\\]", null, 4, [["--tw-shadow", "0 8px 24px var(--tw-shadow-color, #00000073)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_32px_rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["--tw-shadow", "0 8px 32px var(--tw-shadow-color, #00000080)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_32px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 8px 32px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_12px_32px_rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["--tw-shadow", "0 12px 32px var(--tw-shadow-color, #00000080)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_16px_48px_rgba\\(0\\,0\\,0\\,0\\.55\\)\\]", null, 4, [["--tw-shadow", "0 16px 48px var(--tw-shadow-color, #0000008c)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[inset_0_0_24px_var\\(--accent\\)\\]", null, 4, [["--tw-shadow", "inset 0 0 24px var(--tw-shadow-color, var(--accent))"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-lg", null, 4, [["--tw-shadow", "0 10px 15px -3px var(--tw-shadow-color, #0000001a), 0 4px 6px -4px var(--tw-shadow-color, #0000001a)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".ring", null, 4, [["--tw-ring-shadow", "var(--tw-ring-inset, ) 0 0 0 calc(1px + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".\\[box-shadow\\:0_1px_2px_rgba\\(0\\,0\\,0\\,0\\.3\\)\\]", null, 4, [["box-shadow", "0 1px 2px #0000004d"]]], [".\\[box-shadow\\:0_4px_14px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["box-shadow", "0 4px 14px #00000059"]]], [".\\[box-shadow\\:none\\]", null, 4, [["box-shadow", "none"]]], [".\\[outline\\:none\\]", null, 4, [["outline", "none"]]], [".outline, .outline-1", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".outline-2", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "2px"]]], [".outline-accent", null, 4, [["outline-color", "var(--accent)"]]], [".blur", null, 4, [["--tw-blur", "blur(8px)"], ["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".\\!filter", null, 4, [["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )", 1]]], [".\\[filter\\:drop-shadow\\(0_6px_10px_rgba\\(0\\,0\\,0\\,0\\.45\\)\\)\\]", null, 4, [["filter", "drop-shadow(0 6px 10px #00000073)"]]], [".filter", null, 4, [["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".backdrop-blur-xl", null, 4, [["--tw-backdrop-blur", "blur(var(--blur-xl))"], ["-webkit-backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"], ["backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"]]], [".backdrop-saturate-150", null, 4, [["--tw-backdrop-saturate", "saturate(150%)"], ["-webkit-backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"], ["backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"]]], [".transition", null, 4, [["transition-property", "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from, --tw-gradient-via, --tw-gradient-to, opacity, box-shadow, transform, translate, scale, rotate, filter, -webkit-backdrop-filter, backdrop-filter, display, content-visibility, overlay, pointer-events"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".transition-\\[left\\,top\\,width\\,height\\]", null, 4, [["transition-property", "left, top, width, height"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".transition-opacity", null, 4, [["transition-property", "opacity"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".duration-150", null, 4, [["--tw-duration", ".15s"], ["transition-duration", ".15s"]]], [".ease-out", null, 4, [["--tw-ease", "var(--ease-out)"], ["transition-timing-function", "var(--ease-out)"]]], [".outline-none", null, 4, [["--tw-outline-style", "none"], ["outline-style", "none"]]], [".outline-solid", null, 4, [["--tw-outline-style", "solid"], ["outline-style", "solid"]]], [".select-none", null, 4, [["-webkit-user-select", "none"], ["user-select", "none"]]], [".select-text", null, 4, [["-webkit-user-select", "text"], ["user-select", "text"]]], [".\\[--panel-bg\\:var\\(--surface-dim\\)\\]", null, 4, [["--panel-bg", "var(--surface-dim)"]]], [".\\[--picker-bg\\:var\\(--surface-0\\)\\]", null, 4, [["--picker-bg", "var(--surface-0)"]]], [".\\[--radius\\:var\\(--radius-pane\\)\\]", null, 4, [["--radius", "var(--radius-pane)"]]], [".\\[--workspace-tools-bg\\:transparent\\]", null, 4, [["--workspace-tools-bg", "transparent"]]], [".\\[-webkit-box-orient\\:vertical\\]", null, 4, [["-webkit-box-orient", "vertical"]]], [".\\[-webkit-line-clamp\\:3\\]", null, 4, [["-webkit-line-clamp", "3"]]], [".\\[-webkit-touch-callout\\:none\\]", null, 4, [["-webkit-touch-callout", "none"]]], [".\\[background\\:none\\]", null, 4, [["background", "none"]]], [".\\[border-bottom\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-bottom", "1px solid var(--git-border)"]]], [".\\[border-right\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-right", "1px solid var(--git-border)"]]], [".\\[border-top\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-top", "1px solid var(--git-border)"]]], [".\\[border\\:0\\]", null, 4, [["border", "0"]]], [".\\[border\\:none\\]", null, 4, [["border", "none"]]], [".\\[font\\:1\\.15rem\\/1_var\\(--font-mono\\)\\]", null, 4, [["font", "1.15rem/1 var(--font-mono)"]]], [".\\[font\\:1rem\\/1\\.2_var\\(--font-mono\\)\\]", null, 4, [["font", "1rem/1.2 var(--font-mono)"]]], [".\\[font\\:inherit\\]", null, 4, [["font", "inherit"]]], [".\\[transition\\:background_0\\.1s_ease\\]", null, 4, [["transition", "background .1s"]]], [".\\[transition\\:background_0\\.12s_ease\\]", null, 4, [["transition", "background .12s"]]], [".\\[transition\\:background_0\\.15s_ease\\]", null, 4, [["transition", "background .15s"]]], [".\\[transition\\:color_0\\.1s_ease\\,background_0\\.1s_ease\\]", null, 4, [["transition", "color .1s, background .1s"]]], [".\\[transition\\:color_0\\.12s_ease\\,background_0\\.12s_ease\\]", null, 4, [["transition", "color .12s, background .12s"]]], [".\\[transition\\:color_0\\.15s_ease\\]", null, 4, [["transition", "color .15s"]]], [".\\[transition\\:opacity_0\\.12s_ease\\]", null, 4, [["transition", "opacity .12s"]]], [".\\[transition\\:transform_0\\.15s_ease\\,background_0\\.15s_ease\\]", null, 4, [["transition", "transform .15s, background .15s"]]], [".not-has-\\[\\[data-setting-row\\]\\]\\:hidden:not(:has([data-setting-row]))", null, 4, [["display", "none"]]], [".group-focus-within\\:flex:is(:where(.group):focus-within *)", null, 4, [["display", "flex"]]], [".group-focus-within\\/act\\:opacity-100:is(:where(.group\\/act):focus-within *), .group-focus-within\\/ph\\:opacity-100:is(:where(.group\\/ph):focus-within *)", null, 4, [["opacity", "1"]]], [".group-focus-within\\/row\\:opacity-0:is(:where(.group\\/row):focus-within *)", null, 4, [["opacity", "0"]]], [".group-focus-within\\/row\\:opacity-100:is(:where(.group\\/row):focus-within *)", null, 4, [["opacity", "1"]]], [".group-hover\\:flex:is(:where(.group):hover *)", null, 4, [["display", "flex"]]], [".group-hover\\:opacity-100:is(:where(.group):hover *), .group-hover\\/act\\:opacity-100:is(:where(.group\\/act):hover *), .group-hover\\/frow\\:opacity-100:is(:where(.group\\/frow):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/line\\:opacity-90:is(:where(.group\\/line):hover *)", null, 4, [["opacity", ".9"]]], [".group-hover\\/oh\\:opacity-100:is(:where(.group\\/oh):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/ph\\:text-fg:is(:where(.group\\/ph):hover *)", null, 4, [["color", "var(--text)"]]], [".group-hover\\/ph\\:opacity-100:is(:where(.group\\/ph):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/row\\:text-fg:is(:where(.group\\/row):hover *)", null, 4, [["color", "var(--text)"]]], [".group-hover\\/row\\:opacity-0:is(:where(.group\\/row):hover *)", null, 4, [["opacity", "0"]]], [".group-hover\\/row\\:opacity-100:is(:where(.group\\/row):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/submenu\\:block:is(:where(.group\\/submenu):hover *)", null, 4, [["display", "block"]]], [".group-hover\\/tab\\:opacity-0:is(:where(.group\\/tab):hover *)", null, 4, [["opacity", "0"]]], [".group-hover\\/tab\\:opacity-100:is(:where(.group\\/tab):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/ws\\:text-fg:is(:where(.group\\/ws):hover *)", null, 4, [["color", "var(--text)"]]], [".group-focus\\/tree\\:ring-1:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-shadow", "var(--tw-ring-inset, ) 0 0 0 calc(1px + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".group-focus\\/tree\\:ring-overlay-1:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-color", "var(--overlay-1)"]]], [".group-focus\\/tree\\:ring-inset:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-inset", "inset"]]], ['.group-aria-checked\\:\\[transform\\:translateX\\(1\\.1rem\\)\\]:is(:where(.group)[aria-checked="true"] *)', null, 4, [["transform", "translateX(1.1rem)"]]], ['.group-aria-checked\\:border-accent:is(:where(.group)[aria-checked="true"] *)', null, 4, [["border-color", "var(--accent)"]]], ['.group-aria-checked\\:bg-accent:is(:where(.group)[aria-checked="true"] *)', null, 4, [["background-color", "var(--accent)"]]], ['.group-aria-checked\\:bg-panel-bg:is(:where(.group)[aria-checked="true"] *)', null, 4, [["background-color", "var(--panel-bg)"]]], ['.group-aria-checked\\:text-accent:is(:where(.group)[aria-checked="true"] *), .group-aria-\\[checked\\=false\\]\\:text-accent:is(:where(.group)[aria-checked="false"] *)', null, 4, [["color", "var(--accent)"]]], [".placeholder\\:text-subtext-0::placeholder", null, 4, [["color", "var(--subtext-0)"]]], [".before\\:absolute:before", null, 4, [["content", "var(--tw-content)"], ["position", "absolute"]]], [".before\\:top-\\[calc\\(0\\.15rem-1px\\)\\]:before", null, 4, [["content", "var(--tw-content)"], ["top", "calc(.15rem - 1px)"]]], [".before\\:left-\\[calc\\(0\\.15rem-1px\\)\\]:before", null, 4, [["content", "var(--tw-content)"], ["left", "calc(.15rem - 1px)"]]], [".before\\:h-\\[0\\.95rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["height", ".95rem"]]], [".before\\:w-\\[0\\.95rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["width", ".95rem"]]], [".before\\:rounded-full:before", null, 4, [["content", "var(--tw-content)"], ["border-radius", "3.40282e38px"]]], [".before\\:bg-fg:before", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--text)"]]], [".before\\:content-\\[\\'\\'\\]:before", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".before\\:\\[transition\\:transform_0\\.12s_ease\\]:before", null, 4, [["content", "var(--tw-content)"], ["transition", "transform .12s"]]], [".after\\:absolute:after", null, 4, [["content", "var(--tw-content)"], ["position", "absolute"]]], [".after\\:inset-0:after", null, 4, [["content", "var(--tw-content)"], ["inset", "0"]]], [".after\\:inset-x-0:after", null, 4, [["content", "var(--tw-content)"], ["inset-inline", "0"]]], [".after\\:-inset-y-2:after", null, 4, [["content", "var(--tw-content)"], ["inset-block", "calc(var(--spacing) * -2)"]]], [".after\\:m-auto:after", null, 4, [["content", "var(--tw-content)"], ["margin", "auto"]]], [".after\\:h-8:after", null, 4, [["content", "var(--tw-content)"], ["height", "calc(var(--spacing) * 8)"]]], [".after\\:h-12:after", null, 4, [["content", "var(--tw-content)"], ["height", "calc(var(--spacing) * 12)"]]], [".after\\:h-\\[3px\\]:after", null, 4, [["content", "var(--tw-content)"], ["height", "3px"]]], [".after\\:w-8:after", null, 4, [["content", "var(--tw-content)"], ["width", "calc(var(--spacing) * 8)"]]], [".after\\:w-\\[3px\\]:after", null, 4, [["content", "var(--tw-content)"], ["width", "3px"]]], [".after\\:rounded-full:after", null, 4, [["content", "var(--tw-content)"], ["border-radius", "3.40282e38px"]]], [".after\\:bg-transparent:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "#0000"]]], [".after\\:content-\\[\\'\\'\\]:after", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".last\\:border-b-0:last-child", null, 4, [["border-bottom-style", "var(--tw-border-style)"], ["border-bottom-width", "0"]]], [".checked\\:border-accent:checked", null, 4, [["border-color", "var(--accent)"]]], [".checked\\:bg-accent:checked", null, 4, [["background-color", "var(--accent)"]]], [".checked\\:before\\:translate-x-\\[1rem\\]:checked:before", null, 4, [["content", "var(--tw-content)"], ["--tw-translate-x", "1rem"], ["translate", "var(--tw-translate-x) var(--tw-translate-y)"]]], [".checked\\:before\\:bg-panel-bg:checked:before", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--panel-bg)"]]], [".focus-within\\:bg-surface-1:focus-within", null, 4, [["background-color", "var(--surface-1)"]]], [".focus-within\\:outline:focus-within, .focus-within\\:outline-1:focus-within", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus-within\\:outline-fg:focus-within", null, 4, [["outline-color", "var(--text)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 12%,transparent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 15%,transparent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]:hover", null, 4, [["background-color", "var(--text)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--text) 10%,var(--panel-bg))"]]], [".hover\\:bg-\\[var\\(--surface-0\\)\\]:hover", null, 4, [["background-color", "var(--surface-0)"]]], [".hover\\:bg-accent:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-overlay-0:hover", null, 4, [["background-color", "var(--overlay-0)"]]], [".hover\\:bg-panel-bg:hover", null, 4, [["background-color", "var(--panel-bg)"]]], [".hover\\:bg-surface-0:hover", null, 4, [["background-color", "var(--surface-0)"]]], [".hover\\:bg-surface-1:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".hover\\:bg-transparent:hover", null, 4, [["background-color", "#0000"]]], [".hover\\:text-accent:hover", null, 4, [["color", "var(--accent)"]]], [".hover\\:text-fg:hover", null, 4, [["color", "var(--text)"]]], [".hover\\:text-inherit:hover", null, 4, [["color", "inherit"]]], [".hover\\:text-overlay-0:hover", null, 4, [["color", "var(--overlay-0)"]]], [".hover\\:text-panel-bg:hover", null, 4, [["color", "var(--panel-bg)"]]], [".hover\\:text-red:hover", null, 4, [["color", "var(--red)"]]], [".hover\\:text-subtext-0:hover", null, 4, [["color", "var(--subtext-0)"]]], [".hover\\:text-yellow:hover", null, 4, [["color", "var(--yellow)"]]], [".hover\\:underline:hover", null, 4, [["text-decoration-line", "underline"]]], [".hover\\:opacity-60:hover", null, 4, [["opacity", ".6"]]], [".hover\\:opacity-100\\!:hover", null, 4, [["opacity", "1", 1]]], [".hover\\:opacity-\\[0\\.85\\]:hover", null, 4, [["opacity", ".85"]]], [".hover\\:brightness-110:hover", null, 4, [["--tw-brightness", "brightness(110%)"], ["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".hover\\:\\[filter\\:brightness\\(1\\.08\\)\\]:hover", null, 4, [["filter", "brightness(1.08)"]]], [".hover\\:after\\:bg-overlay-1:hover:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--overlay-1)"]]], [".focus\\:\\[outline\\:1px_solid_var\\(--accent\\)\\]:focus", null, 4, [["outline", "1px solid var(--accent)"]]], [".focus\\:outline:focus, .focus\\:outline-1:focus", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus\\:outline-fg:focus", null, 4, [["outline-color", "var(--text)"]]], [".focus\\:outline-none:focus", null, 4, [["--tw-outline-style", "none"], ["outline-style", "none"]]], [".focus-visible\\:bg-accent:focus-visible", null, 4, [["background-color", "var(--accent)"]]], [".focus-visible\\:bg-surface-0:focus-visible", null, 4, [["background-color", "var(--surface-0)"]]], [".focus-visible\\:bg-surface-1:focus-visible", null, 4, [["background-color", "var(--surface-1)"]]], [".focus-visible\\:text-accent:focus-visible", null, 4, [["color", "var(--accent)"]]], [".focus-visible\\:text-fg:focus-visible", null, 4, [["color", "var(--text)"]]], [".focus-visible\\:text-panel-bg:focus-visible", null, 4, [["color", "var(--panel-bg)"]]], [".focus-visible\\:text-red:focus-visible", null, 4, [["color", "var(--red)"]]], [".focus-visible\\:text-yellow:focus-visible", null, 4, [["color", "var(--yellow)"]]], [".focus-visible\\:underline:focus-visible", null, 4, [["text-decoration-line", "underline"]]], [".focus-visible\\:opacity-100:focus-visible", null, 4, [["opacity", "1"]]], [".focus-visible\\:\\[outline\\:1px_solid_var\\(--accent\\)\\]:focus-visible", null, 4, [["outline", "1px solid var(--accent)"]]], [".focus-visible\\:\\[outline\\:1px_solid_var\\(--overlay-1\\)\\]:focus-visible", null, 4, [["outline", "1px solid var(--overlay-1)"]]], [".focus-visible\\:\\[outline\\:2px_solid_var\\(--accent\\)\\]:focus-visible", null, 4, [["outline", "2px solid var(--accent)"]]], [".focus-visible\\:outline:focus-visible, .focus-visible\\:outline-1:focus-visible", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus-visible\\:\\[outline-offset\\:-1px\\]:focus-visible", null, 4, [["outline-offset", "-1px"]]], [".focus-visible\\:\\[outline-offset\\:-2px\\]:focus-visible", null, 4, [["outline-offset", "-2px"]]], [".focus-visible\\:\\[outline-offset\\:2px\\]:focus-visible", null, 4, [["outline-offset", "2px"]]], [".focus-visible\\:outline-offset-1:focus-visible", null, 4, [["outline-offset", "1px"]]], [".focus-visible\\:outline-fg:focus-visible", null, 4, [["outline-color", "var(--text)"]]], [".focus-visible\\:after\\:bg-accent:focus-visible:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--accent)"]]], [".active\\:cursor-grabbing:active", null, 4, [["cursor", "grabbing"]]], [".active\\:bg-surface-1:active", null, 4, [["background-color", "var(--surface-1)"]]], [".active\\:text-fg:active", null, 4, [["color", "var(--text)"]]], [".active\\:after\\:bg-accent:active:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--accent)"]]], [".enabled\\:hover\\:bg-surface-1:enabled:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".enabled\\:hover\\:text-fg:enabled:hover", null, 4, [["color", "var(--text)"]]], [".disabled\\:cursor-default:disabled", null, 4, [["cursor", "default"]]], [".disabled\\:cursor-not-allowed:disabled", null, 4, [["cursor", "not-allowed"]]], [".disabled\\:cursor-not-allowed\\!:disabled", null, 4, [["cursor", "not-allowed", 1]]], [".disabled\\:cursor-wait:disabled", null, 4, [["cursor", "wait"]]], [".disabled\\:bg-transparent:disabled", null, 4, [["background-color", "#0000"]]], [".disabled\\:text-fg:disabled", null, 4, [["color", "var(--text)"]]], [".disabled\\:opacity-40:disabled", null, 4, [["opacity", ".4"]]], [".disabled\\:opacity-50:disabled", null, 4, [["opacity", ".5"]]], [".disabled\\:opacity-60:disabled", null, 4, [["opacity", ".6"]]], [".disabled\\:opacity-\\[0\\.45\\]:disabled", null, 4, [["opacity", ".45"]]], [".disabled\\:opacity-\\[0\\.55\\]:disabled", null, 4, [["opacity", ".55"]]], [":where(.app--mac-desktop) .in-\\[\\.app--mac-desktop\\]\\:pl-\\[84px\\]", null, 4, [["padding-left", "84px"]]], [".has-\\[\\:checked\\]\\:bg-surface-0:has(:checked)", null, 4, [["background-color", "var(--surface-0)"]]], [".has-\\[\\:checked\\]\\:text-fg:has(:checked)", null, 4, [["color", "var(--text)"]]], [".has-\\[\\:focus-visible\\]\\:bg-surface-0:has(:focus-visible)", null, 4, [["background-color", "var(--surface-0)"]]], ['.aria-disabled\\:cursor-not-allowed[aria-disabled="true"]', null, 4, [["cursor", "not-allowed"]]], ['.aria-disabled\\:opacity-40[aria-disabled="true"]', null, 4, [["opacity", ".4"]]], ['.aria-expanded\\:bg-surface-1[aria-expanded="true"]', null, 4, [["background-color", "var(--surface-1)"]]], ['.aria-expanded\\:opacity-100[aria-expanded="true"]', null, 4, [["opacity", "1"]]], [".motion-reduce\\:animate-none", ["(prefers-reduced-motion: reduce)"], 4, [["animation", "none"]]], [".max-\\[900px\\]\\:hidden", ["not all and (min-width: 900px)"], 4, [["display", "none"]]], [".max-\\[700px\\]\\:static", ["not all and (min-width: 700px)"], 4, [["position", "static"]]], [".max-\\[700px\\]\\:hidden", ["not all and (min-width: 700px)"], 4, [["display", "none"]]], [".max-\\[700px\\]\\:size-11", ["not all and (min-width: 700px)"], 4, [["width", "calc(var(--spacing) * 11)"], ["height", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:h-9", ["not all and (min-width: 700px)"], 4, [["height", "calc(var(--spacing) * 9)"]]], [".max-\\[700px\\]\\:h-12", ["not all and (min-width: 700px)"], 4, [["height", "calc(var(--spacing) * 12)"]]], [".max-\\[700px\\]\\:min-h-11", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:w-24", ["not all and (min-width: 700px)"], 4, [["width", "calc(var(--spacing) * 24)"]]], [".max-\\[700px\\]\\:min-w-11", ["not all and (min-width: 700px)"], 4, [["min-width", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:flex-1", ["not all and (min-width: 700px)"], 4, [["flex", "1"]]], [".max-\\[700px\\]\\:flex-\\[1_1_6rem\\]", ["not all and (min-width: 700px)"], 4, [["flex", "6rem"]]], [".max-\\[700px\\]\\:flex-\\[1_1_100\\%\\]", ["not all and (min-width: 700px)"], 4, [["flex", "100%"]]], [".max-\\[700px\\]\\:basis-56", ["not all and (min-width: 700px)"], 4, [["flex-basis", "calc(var(--spacing) * 56)"]]], [".max-\\[700px\\]\\:basis-full", ["not all and (min-width: 700px)"], 4, [["flex-basis", "100%"]]], [".max-\\[700px\\]\\:flex-wrap", ["not all and (min-width: 700px)"], 4, [["flex-wrap", "wrap"]]], [".max-\\[700px\\]\\:gap-y-2", ["not all and (min-width: 700px)"], 4, [["row-gap", "calc(var(--spacing) * 2)"]]], [".max-\\[700px\\]\\:bg-transparent", ["not all and (min-width: 700px)"], 4, [["background-color", "#0000"]]], [".min-\\[701px\\]\\:top-\\[10px\\]", ["(min-width: 701px)"], 4, [["top", "10px"]]], [".min-\\[701px\\]\\:top-\\[14px\\]", ["(min-width: 701px)"], 4, [["top", "14px"]]], [".min-\\[701px\\]\\:left-auto", ["(min-width: 701px)"], 4, [["left", "auto"]]], [".min-\\[701px\\]\\:my-\\[3px\\]", ["(min-width: 701px)"], 4, [["margin-block", "3px"]]], [".min-\\[701px\\]\\:block", ["(min-width: 701px)"], 4, [["display", "block"]]], [".min-\\[701px\\]\\:hidden", ["(min-width: 701px)"], 4, [["display", "none"]]], [".min-\\[701px\\]\\:min-h-6", ["(min-width: 701px)"], 4, [["min-height", "calc(var(--spacing) * 6)"]]], [".min-\\[701px\\]\\:min-h-7", ["(min-width: 701px)"], 4, [["min-height", "calc(var(--spacing) * 7)"]]], [".min-\\[701px\\]\\:w-7", ["(min-width: 701px)"], 4, [["width", "calc(var(--spacing) * 7)"]]], [".min-\\[701px\\]\\:w-80", ["(min-width: 701px)"], 4, [["width", "calc(var(--spacing) * 80)"]]], [".min-\\[701px\\]\\:rounded-ui", ["(min-width: 701px)"], 4, [["border-radius", "var(--radius)"]]], [".min-\\[701px\\]\\:px-4", ["(min-width: 701px)"], 4, [["padding-inline", "calc(var(--spacing) * 4)"]]], [".min-\\[701px\\]\\:py-0", ["(min-width: 701px)"], 4, [["padding-block", "0"]]], [".min-\\[701px\\]\\:pr-\\[3px\\]", ["(min-width: 701px)"], 4, [["padding-right", "3px"]]], [".min-\\[701px\\]\\:pl-\\[3px\\]", ["(min-width: 701px)"], 4, [["padding-left", "3px"]]], [".min-\\[701px\\]\\:pl-\\[11px\\]", ["(min-width: 701px)"], 4, [["padding-left", "11px"]]], [".min-\\[701px\\]\\:text-\\[12\\.5px\\]", ["(min-width: 701px)"], 4, [["font-size", "12.5px"]]], [".min-\\[701px\\]\\:text-\\[12px\\]", ["(min-width: 701px)"], 4, [["font-size", "12px"]]], [".min-\\[701px\\]\\:font-medium", ["(min-width: 701px)"], 4, [["--tw-font-weight", "var(--font-weight-medium)"], ["font-weight", "var(--font-weight-medium)"]]], [".min-\\[701px\\]\\:text-subtext-0", ["(min-width: 701px)"], 4, [["color", "var(--subtext-0)"]]], [".min-\\[900px\\]\\:inline", ["(min-width: 900px)"], 4, [["display", "inline"]]], [".\\@max-\\[600px\\]\\:h-\\[45\\%\\]", ["not (min-width: 600px)"], 4, [["height", "45%"]]], [".\\@max-\\[600px\\]\\:w-full", ["not (min-width: 600px)"], 4, [["width", "100%"]]], [".\\@max-\\[600px\\]\\:flex-col", ["not (min-width: 600px)"], 4, [["flex-direction", "column"]]], [".\\@max-\\[460px\\]\\:mx-1", ["not (min-width: 460px)"], 4, [["margin-inline", "var(--spacing)"]]], [".\\@max-\\[460px\\]\\:hidden", ["not (min-width: 460px)"], 4, [["display", "none"]]], [".\\@min-\\[461px\\]\\:flex", ["(min-width: 461px)"], 4, [["display", "flex"]]], [".pointer-coarse\\:opacity-100", ["(pointer: coarse)"], 4, [["opacity", "1"]]], [".max-\\[700px\\]\\:\\[\\&_button\\]\\:min-h-11 button", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".\\[\\&_pre\\]\\:m-\\[0\\.2rem_0_0\\.3rem_1\\.2rem\\] pre", null, 4, [["margin", ".2rem 0 .3rem 1.2rem"]]], [".\\[\\&_pre\\]\\:max-h-72 pre", null, 4, [["max-height", "calc(var(--spacing) * 72)"]]], [".\\[\\&_pre\\]\\:overflow-auto pre", null, 4, [["overflow", "auto"]]], [".\\[\\&_pre\\]\\:rounded-ui pre", null, 4, [["border-radius", "var(--radius)"]]], [".\\[\\&_pre\\]\\:bg-surface-0 pre", null, 4, [["background-color", "var(--surface-0)"]]], [".\\[\\&_pre\\]\\:p-2 pre", null, 4, [["padding", "calc(var(--spacing) * 2)"]]], [".\\[\\&_pre\\]\\:text-\\[0\\.78rem\\] pre", null, 4, [["font-size", ".78rem"]]], [".\\[\\&_pre\\]\\:\\[overflow-wrap\\:anywhere\\] pre", null, 4, [["overflow-wrap", "anywhere"]]], [".\\[\\&_pre\\]\\:whitespace-pre-wrap pre", null, 4, [["white-space", "pre-wrap"]]], [".\\[\\&_pre\\]\\:text-fg pre, .\\[\\&_strong\\]\\:text-fg strong", null, 4, [["color", "var(--text)"]]], [".\\[\\&_summary\\]\\:cursor-pointer summary", null, 4, [["cursor", "pointer"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:bg-surface-1:hover:not(:disabled)", null, 4, [["background-color", "var(--surface-1)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-accent:hover:not(:disabled)", null, 4, [["color", "var(--accent)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-fg:hover:not(:disabled)", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-red:hover:not(:disabled)", null, 4, [["color", "var(--red)"]]], [".\\[\\&\\:not\\(\\:has\\(\\[data-setting-row\\]\\)\\)\\>\\[data-none\\]\\]\\:block:not(:has([data-setting-row])) > [data-none]", null, 4, [["display", "block"]]], [".\\[\\&\\>\\*\\]\\:min-h-0 > *", null, 4, [["min-height", "0"]]], [".\\[\\&\\>\\*\\]\\:min-w-0 > *", null, 4, [["min-width", "0"]]], [".\\[\\&\\>\\*\\]\\:flex-1 > *", null, 4, [["flex", "1"]]], [".\\[\\&\\>\\*\\]\\:shrink-0 > *", null, 4, [["flex-shrink", "0"]]], [".\\[\\&\\>li\\]\\:text-\\[0\\.85rem\\] > li", null, 4, [["font-size", ".85rem"]]], [".\\[\\&\\>li\\]\\:leading-\\[1\\.5\\] > li", null, 4, [["--tw-leading", "1.5"], ["line-height", "1.5"]]], [".\\[\\&\\>li\\]\\:text-fg > li", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\>summary\\]\\:flex > summary", null, 4, [["display", "flex"]]], [".\\[\\&\\>summary\\]\\:cursor-pointer > summary", null, 4, [["cursor", "pointer"]]], [".\\[\\&\\>summary\\]\\:list-none > summary", null, 4, [["list-style-type", "none"]]], [".\\[\\&\\>summary\\]\\:items-center > summary", null, 4, [["align-items", "center"]]], [".\\[\\&\\>summary\\]\\:gap-\\[0\\.4rem\\] > summary", null, 4, [["gap", ".4rem"]]], [".\\[\\&\\>summary\\]\\:rounded-ui > summary", null, 4, [["border-radius", "var(--radius)"]]], [".\\[\\&\\>summary\\]\\:px-\\[0\\.4rem\\] > summary", null, 4, [["padding-inline", ".4rem"]]], [".\\[\\&\\>summary\\]\\:py-\\[0\\.25rem\\] > summary", null, 4, [["padding-block", ".25rem"]]], [".\\[\\&\\>summary\\]\\:select-none > summary", null, 4, [["-webkit-user-select", "none"], ["user-select", "none"]]], [".\\[\\&\\>summary\\]\\:before\\:inline-block > summary:before", null, 4, [["content", "var(--tw-content)"], ["display", "inline-block"]]], [".\\[\\&\\>summary\\]\\:before\\:size-\\[0\\.4rem\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["width", ".4rem"], ["height", ".4rem"]]], [".\\[\\&\\>summary\\]\\:before\\:shrink-0 > summary:before", null, 4, [["content", "var(--tw-content)"], ["flex-shrink", "0"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[transform\\:rotate\\(-45deg\\)\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transform", "rotate(-45deg)"]]], [".\\[\\&\\>summary\\]\\:before\\:content-\\[\\'\\'\\] > summary:before", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[border-bottom\\:1\\.3px_solid_currentColor\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["border-bottom", "1.3px solid"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[border-right\\:1\\.3px_solid_currentColor\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["border-right", "1.3px solid"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[transition\\:transform_0\\.15s_ease\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transition", "transform .15s"]]], [".\\[\\&\\>summary\\:hover\\]\\:bg-surface-1 > summary:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".\\[\\&\\>summary\\:hover\\]\\:text-fg > summary:hover", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\[open\\]\\>summary\\]\\:before\\:\\[transform\\:rotate\\(45deg\\)\\][open] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transform", "rotate(45deg)"]]], [".app--mobile .\\[\\.app--mobile_\\&\\]\\:min-h-11", null, 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".app--mobile .\\[\\.app--mobile_\\&\\]\\:min-h-\\[44px\\]", null, 4, [["min-height", "44px"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-h-11", ["(max-width: 460px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-h-\\[2\\.5rem\\]", ["(max-width: 460px)"], 4, [["min-height", "2.5rem"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-\\[1_1_100\\%\\]", ["(max-width: 460px)"], 4, [["flex", "100%"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:grid-cols-\\[1fr\\]", ["(max-width: 460px)"], 4, [["grid-template-columns", "1fr"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-col", ["(max-width: 460px)"], 4, [["flex-direction", "column"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:items-start", ["(max-width: 460px)"], 4, [["align-items", "flex-start"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:\\[border-right\\:none\\]", ["(max-width: 460px)"], 4, [["border-right", "none"]]], [".\\[\\@container\\(max-width\\:700px\\)\\]\\:ml-\\[5\\.2rem\\]", ["(max-width: 700px)"], 4, [["margin-left", "5.2rem"]]], [".\\[\\@container\\(max-width\\:700px\\)\\]\\:grid-cols-\\[2\\.1rem_2\\.1rem_0\\.8rem_minmax\\(0\\,1fr\\)\\]", ["(max-width: 700px)"], 4, [["grid-template-columns", "2.1rem 2.1rem .8rem minmax(0, 1fr)"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:static", ["(hover: none)"], 4, [["position", "static"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:bg-transparent", ["(hover: none)"], 4, [["background-color", "#0000"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:opacity-60", ["(hover: none)"], 4, [["opacity", ".6"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:opacity-100", ["(hover: none)"], 4, [["opacity", "1"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:h-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["height", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:min-h-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["min-height", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:w-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["width", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:min-w-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["min-width", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:px-\\[0\\.65rem\\]", ["(max-width: 700px)"], 4, [["padding-inline", ".65rem"]]], ["div:hover > .\\[div\\:hover\\>\\&\\]\\:opacity-100", null, 4, [["opacity", "1"]]], [":root", null, 1e3, [["color-scheme", "dark"], ["--scrollbar-size", "6px"], ["--accent", "#c8c8c8"], ["--panel-bg", "#161616"], ["--surface-0", "#262626"], ["--surface-1", "#333"], ["--surface-dim", "#1c1c1c"], ["--backdrop", "#050505"], ["--overlay-0", "#3a3a3a"], ["--overlay-1", "#9b9b9b"], ["--text", "#d8d8d8"], ["--subtext-0", "#9b9b9b"], ["--mauve", "#a993c9"], ["--green", "#7fb685"], ["--yellow", "#d3b46a"], ["--red", "#df8c8c"], ["--blue", "#7aa2d7"], ["--teal", "#7fb8b8"], ["--peach", "#d39a6a"], ["--bg", "var(--panel-bg)"], ["--surface", "var(--surface-0)"], ["--surface-alt", "var(--surface-1)"], ["--border", "var(--overlay-0)"], ["--muted", "var(--subtext-0)"], ["--danger", "var(--red)"], ["--radius", "8px"], ["--radius-pane", "8px"], ["accent-color", "var(--accent)"], ["--font-ui", '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'], ["--font-mono", `ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono",
    monospace`], ["font-family", "var(--font-ui)"]]], ["code, pre, kbd, samp", null, 1e3, [["font-family", "var(--font-mono)"]]], ["*", null, 1e3, [["box-sizing", "border-box"]]], ["html, body, #root", null, 1e3, [["height", "100%"], ["margin", "0"]]], ["html", null, 1e3, [["overscroll-behavior", "none"], ["--shell-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--shell-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--shell-bg", "color-mix(in srgb, var(--panel-bg) 86%, transparent)"]]], ["html", null, 1e3, [["--backdrop-bg", "var(--backdrop)"], ["--card-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--backdrop-bg", "var(--backdrop)"]]], ["html[data-glass]", null, 1e3, [["--backdrop-bg", "color-mix(in srgb, var(--backdrop) 86%, transparent)"]]], ["html[data-glass]", null, 1e3, [["--card-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--card-bg", "color-mix(in srgb, var(--panel-bg) 86%, transparent)"]]], ['body:has(.app--cards, .app--mobile), .app--cards .dock-area:has([data-testid="split-canvas"]:not([data-split="0"]))', null, 1e3, [["background", "var(--backdrop-bg)"]]], ["body", null, 1e3, [["background", "var(--shell-bg)"], ["color", "var(--text)"], ["overscroll-behavior", "none"], ["-webkit-tap-highlight-color", "transparent"], ["line-height", "1.3"]]], [".app", null, 1e3, [["flex-direction", "column"], ["height", "100dvh"], ["display", "flex"]]], [".app--mobile", null, 1e3, [["inset", "var(--visible-top, 0px) 0 auto 0"], ["height", "var(--visible-height, 100dvh)"], ["position", "fixed"]]], [".mobile-drawer-backdrop", null, 1e3, [["animation", ".15s ease-out mobile-fade"]]], [".mobile-drawer--left", null, 1e3, [["animation", ".2s cubic-bezier(.2, .8, .2, 1) mobile-slide-left"]]], [".mobile-drawer--right", null, 1e3, [["animation", ".2s cubic-bezier(.2, .8, .2, 1) mobile-slide-right"]]], [".mobile-sheet", null, 1e3, [["animation", ".22s cubic-bezier(.2, .8, .2, 1) mobile-rise"]]], [".mobile-drawer-backdrop, .mobile-drawer, .mobile-sheet", ["(prefers-reduced-motion: reduce)"], 1e3, [["animation", "none"]]], [".layout-drawer", null, 1e3, [["transform", "translateX(var(--float-hide, 0))"], ["transition", "transform .18s"]]], [".layout-drawer:hover, .layout-drawer:focus-within", null, 1e3, [["--float-hide", "0px"]]], [".dockview-theme-perch", null, 1e3, [["--dv-color-abyss-dark", "var(--panel-bg)"], ["--dv-color-abyss", "var(--surface-0)"], ["--dv-color-abyss-light", "var(--surface-1)"], ["--dv-color-abyss-lighter", "var(--overlay-0)"], ["--dv-color-abyss-accent", "var(--accent)"], ["--dv-color-abyss-primary-text", "var(--text)"], ["--dv-color-abyss-secondary-text", "var(--subtext-0)"], ["--dv-group-view-background-color", "var(--panel-bg)"], ["--dv-tabs-and-actions-container-background-color", "var(--surface-0)"], ["--dv-activegroup-visiblepanel-tab-background-color", "var(--panel-bg)"], ["--dv-activegroup-hiddenpanel-tab-background-color", "var(--surface-0)"], ["--dv-inactivegroup-visiblepanel-tab-background-color", "var(--panel-bg)"], ["--dv-inactivegroup-hiddenpanel-tab-background-color", "var(--surface-0)"], ["--dv-tab-divider-color", "var(--overlay-0)"], ["--dv-activegroup-visiblepanel-tab-color", "var(--text)"], ["--dv-activegroup-hiddenpanel-tab-color", "var(--subtext-0)"], ["--dv-inactivegroup-visiblepanel-tab-color", "var(--subtext-0)"], ["--dv-inactivegroup-hiddenpanel-tab-color", "var(--subtext-0)"], ["--dv-separator-border", "var(--overlay-0)"], ["--dv-paneview-header-border-color", "var(--overlay-0)"], ["--dv-tabs-and-actions-container-font-size", ".82rem"], ["--dv-tabs-and-actions-container-height", "2.1rem"]]], [".dockview-theme-perch .dv-tabs-and-actions-container", null, 1e3, [["z-index", "1"], ["position", "relative"]]], [".pane-tab", null, 1e3, [["align-items", "center"], ["width", "100%"], ["height", "100%"], ["display", "flex"]]], [".pane-tab__agent-badge", null, 1e3, [["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["flex-shrink", "0"], ["margin-right", ".4rem"], ["font-size", ".78em"]]], ['.pane-tab[data-testid="pane-tab-chat"] .dv-default-tab-action', null, 1e3, [["display", "none"]]], [".dockview-group-action", null, 1e3, [["border-radius", "var(--radius)"], ["width", "1.5rem"], ["height", "1.5rem"], ["color", "var(--subtext-0)"], ["cursor", "pointer"], ["background", "none"], ["border", "none"], ["justify-content", "center"], ["align-self", "center"], ["align-items", "center"], ["margin", "0 .15rem"], ["font-size", "1rem"], ["line-height", "1"], ["transition", "color .1s, background .1s"], ["display", "flex"]]], [".dockview-group-action:hover", null, 1e3, [["color", "var(--text)"], ["background", "var(--surface-1)"]]], [".dockview-theme-perch .dv-view-container > .dv-view:has(.dv-inactive-group)", ["(max-width: 700px)"], 1e3, [["display", "none"]]], [".dockview-theme-perch .dv-view-container > .dv-view:has(.dv-active-group)", ["(max-width: 700px)"], 1e3, [["width", "100%", 1], ["left", "0", 1]]], [".chat", null, 1e3, [["isolation", "isolate"], ["flex-direction", "column"], ["flex", "1"], ["height", "100%"], ["min-height", "0"], ["display", "flex"]]], [".message__markdown p", null, 1e3, [["margin", "0 0 .5em"]]], [".message__markdown p:last-child", null, 1e3, [["margin-bottom", "0"]]], [".message__markdown h1, .message__markdown h2, .message__markdown h3, .message__markdown h4", null, 1e3, [["margin", ".6em 0 .3em"], ["line-height", "1.25"]]], [".message__markdown h1", null, 1e3, [["font-size", "1.25em"]]], [".message__markdown h2", null, 1e3, [["font-size", "1.12em"]]], [".message__markdown h3", null, 1e3, [["font-size", "1em"]]], [".message__markdown > * + *", null, 1e3, [["margin-top", ".5em"]]], [".message__markdown table", null, 1e3, [["border-collapse", "separate"], ["border-spacing", "0"], ["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["max-width", "100%"], ["margin", ".5em 0"], ["font-size", ".92em"], ["display", "block"], ["overflow-x", "auto"]]], [".message__markdown th, .message__markdown td", null, 1e3, [["text-align", "left"], ["vertical-align", "top"], ["border-bottom", "1px solid var(--surface-1)"], ["padding", ".35em .75em"]]], [".message__markdown th", null, 1e3, [["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["background", "var(--surface-1)"], ["font-weight", "600"]]], [".message__markdown tbody tr:last-child td", null, 1e3, [["border-bottom", "0"]]], [".message__markdown tbody tr:hover td", null, 1e3, [["background", "var(--surface-1)"]]], [".md-code", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["overflow", "hidden"]]], [".md-code__bar", null, 1e3, [["color", "var(--subtext-0)"], ["background", "var(--surface-1)"], ["justify-content", "space-between"], ["align-items", "center"], ["padding", ".1rem .4rem .1rem .75rem"], ["font-size", ".75em"], ["display", "flex"]]], [".message__markdown .md-code pre", null, 1e3, [["background", "none"], ["border-radius", "0"], ["margin", "0"]]], [".hl-keyword", null, 1e3, [["color", "var(--mauve)"]]], [".hl-string", null, 1e3, [["color", "var(--green)"]]], [".hl-number", null, 1e3, [["color", "var(--peach)"]]], [".hl-function", null, 1e3, [["color", "var(--blue)"]]], [".hl-type", null, 1e3, [["color", "var(--yellow)"]]], [".hl-tag", null, 1e3, [["color", "var(--teal)"]]], [".hl-comment", null, 1e3, [["color", "var(--overlay-1)"], ["font-style", "italic"]]], [".message__markdown ul, .message__markdown ol", null, 1e3, [["margin", ".3em 0 .5em 1.3em"], ["padding", "0"]]], [".message__markdown li", null, 1e3, [["margin-bottom", ".2em"]]], [".message__markdown code", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", ".25rem"], ["padding", ".1em .35em"], ["font-family", "ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace"], ["font-size", ".88em"]]], [".message__markdown pre", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["margin", ".4em 0"], ["padding", ".6rem .75rem"], ["position", "relative"], ["overflow-x", "auto"]]], [".message__markdown pre code", null, 1e3, [["background", "none"], ["border", "none"], ["padding", "0"], ["font-size", ".85em"]]], [".message__markdown a", null, 1e3, [["color", "var(--accent)"], ["text-decoration", "underline"]]], [".message__markdown blockquote", null, 1e3, [["border-left", "3px solid var(--overlay-0)"], ["color", "var(--subtext-0)"], ["margin", ".4em 0"], ["padding", ".1em .6em"]]], [".message__markdown hr", null, 1e3, [["border", "none"], ["border-top", "1px solid var(--overlay-0)"], ["margin", ".75em 0"]]], [".file-markdown", null, 1e3, [["overflow-wrap", "anywhere"]]], [".file-markdown img", null, 1e3, [["max-width", "100%"]]], [".file-markdown table", null, 1e3, [["border-collapse", "collapse"], ["margin", ".4em 0"], ["display", "block"], ["overflow-x", "auto"]]], [".file-markdown th, .file-markdown td", null, 1e3, [["border", "1px solid var(--overlay-0)"], ["padding", ".2em .5em"]]], [".file-markdown .md-placeholder", null, 1e3, [["color", "var(--subtext-0)"], ["border", "1px dashed var(--overlay-0)"], ["border-radius", ".25rem"], ["padding", ".05em .35em"], ["font-size", ".9em"]]], [".terminal", null, 1e3, [["min-width", "0"], ["min-height", "0"], ["padding", "var(--terminal-padding, 0)"], ["opacity", "var(--terminal-opacity, 1)"], ["flex", "1"], ["display", "flex"], ["position", "relative"]]], [".terminal__surface", null, 1e3, [["flex", "1"], ["min-width", "0"], ["min-height", "0"], ["overflow", "hidden"]]], [".terminal__surface .xterm", null, 1e3, [["height", "100%"]]], [".terminal__surface .xterm:not(.allow-transparency) .xterm-viewport", null, 1e3, [["background-color", "#0000"]]], [".terminal__surface .xterm-scrollable-element", null, 1e3, [["position", "static", 1]]], [".terminal__surface .xterm-decoration-overview-ruler, .no-pane-scrollbars .terminal__surface .xterm-scrollable-element > .xterm-scrollbar", null, 1e3, [["display", "none"]]], [".terminal--persistent", null, 1e3, [["flex-direction", "column"]]], [".terminal__toolbar", null, 1e3, [["color", "var(--subtext-0)"], ["align-items", "center"], ["gap", ".5rem"], ["padding", ".25rem 1.5rem .25rem .5rem"], ["font-size", ".8rem"], ["display", "flex"]]], [".terminal__toolbar button", null, 1e3, [["border-radius", "var(--radius)"], ["min-height", "32px"], ["color", "var(--text)"], ["background", "var(--surface-0)"], ["border", "0"], ["padding", ".25rem .5rem"]]], [".terminal__toolbar--overlay", null, 1e3, [["z-index", "2"], ["border-radius", "var(--radius)"], ["background", "var(--surface-1)"], ["padding", ".2rem .3rem .2rem .6rem"], ["position", "absolute"], ["top", ".4rem"], ["right", ".9rem"], ["box-shadow", "0 2px 8px #00000040"]]], [".terminal__connection", null, 1e3, [["margin-right", "auto"]]], [".terminal__toolbar button:disabled", null, 1e3, [["opacity", ".5"]]], [".terminal__notice", null, 1e3, [["color", "var(--subtext-0)"], ["padding", ".75rem"], ["font-size", ".85rem"]]], [".app--mobile .terminal__toolbar button", null, 1e3, [["min-height", "44px"]]], [".app--mobile .terminal__connection", null, 1e3, [["display", "none"]]], [".app--mobile .terminal__toolbar", null, 1e3, [["padding-right", ".5rem"]]], [".terminal__exited", null, 1e3, [["background", "var(--surface-1)"], ["border-radius", "var(--radius)"], ["color", "var(--subtext-0)"], ["padding", ".35rem .75rem"], ["font-size", ".85rem"], ["position", "absolute"], ["bottom", ".75rem"], ["left", "50%"], ["transform", "translateX(-50%)"]]], [".terminal__exited--cli", null, 1e3, [["background", "var(--panel-bg)"], ["flex-direction", "column"], ["align-items", "center"], ["gap", ".6rem"], ["padding", ".9rem 1.1rem"], ["display", "flex"], ["top", "50%"], ["bottom", "auto"], ["transform", "translate(-50%, -50%)"], ["box-shadow", "0 6px 24px #00000059"]]], [".terminal__exited-actions", null, 1e3, [["gap", ".5rem"], ["display", "flex"]]], [".terminal__cli-error", null, 1e3, [["background", "var(--red)"], ["position", "absolute"], ["bottom", ".75rem"], ["left", "50%"], ["transform", "translateX(-50%)"]]], [".terminal__cli-error", null, 1e3, [["background", "color-mix(in srgb, var(--red) 20%, var(--panel-bg))"]]], [".terminal__cli-error", null, 1e3, [["border-radius", "var(--radius)"], ["color", "var(--red)"], ["text-align", "center"], ["white-space", "pre-wrap"], ["word-break", "break-word"], ["max-width", "90%"], ["padding", ".35rem .75rem"], ["font-size", ".85rem"]]], [".mobile-pane-shell__content > .chat, .mobile-pane-shell__content > .terminal, .mobile-pane-shell__content > .workspace-files, .mobile-pane-shell__content > .workspace-git", null, 1e3, [["flex", "1"], ["width", "100%"], ["min-width", "0"], ["height", "100%"], ["min-height", "0"]]], [".terminal__host", null, 1e3, [["width", "100%"], ["height", "100%"], ["overflow", "hidden"]]], [".workspace-git", null, 1e3, [["--git-border", "var(--overlay-0)"]]], [".workspace-git", null, 1e3, [["--git-border", "color-mix(in srgb, var(--overlay-0) 72%, transparent)"]]], [".workspace-git", null, 1e3, [["--git-muted", "var(--subtext-0)"], ["width", "100%"], ["min-width", "0"], ["height", "100%"], ["min-height", "0"], ["color", "var(--text)"], ["background", "var(--workspace-tools-bg, var(--panel-bg))"], ["flex-direction", "column"], ["font-size", ".78rem"], ["display", "flex"], ["position", "relative"], ["overflow", "hidden"], ["container-type", "inline-size"]]], [".workspace-git button, .workspace-git input, .workspace-git textarea", null, 1e3, [["font", "inherit"]]], [".workspace-git button", null, 1e3, [["cursor", "pointer"]]], ['.workspace-git button:focus-visible, .workspace-git input:focus-visible, .workspace-git textarea:focus-visible, .workspace-git [role="button"]:focus-visible', null, 1e3, [["outline", "2px solid var(--accent)"], ["outline-offset", "1px"]]], [".workspace-git__diff", null, 1e3, [["container-type", "inline-size"]]], [".workspace-git__line-comment-thread", null, 1e3, [["max-width", "max(0px, min(42rem, 100cqi - 6.9rem))"], ["position", "sticky"], ["left", "0"]]], [".workspace-git__comment-composer", null, 1e3, [["max-width", "max(0px, 100cqi - 1.4rem)"], ["position", "sticky"], ["left", "0"]]], [".workspace-git__line-comment-thread", ["(max-width: 700px)"], 1e3, [["max-width", "max(0px, 100cqi - 5.6rem)"]]], [".dockview-group-action--split-session", null, 1e3, [["font-size", "13px"]]], [".session-split-popover", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["background", "var(--surface-1)"], ["border-radius", "var(--radius)"], ["box-shadow", "0 8px 24px rgba(0, 0, 0, 0.45)"], ["padding", "4px"], ["font-size", "12.5px"], ["color", "var(--text)"], ["overflow", "hidden"]]], [".session-split-popover__header", null, 1e3, [["padding", "6px 8px 4px"], ["font-size", "11px"], ["text-transform", "uppercase"], ["letter-spacing", "0.04em"], ["color", "var(--subtext-0)"]]], [".session-split-popover__empty", null, 1e3, [["padding", "8px"], ["color", "var(--subtext-0)"]]], [".session-split-popover__list", null, 1e3, [["overflow-y", "auto"]]], [".session-split-popover__item", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["align-items", "flex-start"], ["gap", "1px"], ["width", "100%"], ["padding", "6px 8px"], ["border", "none"], ["border-radius", "4px"], ["background", "transparent"], ["color", "inherit"], ["text-align", "left"], ["cursor", "grab"]]], [".session-split-popover__item:hover", null, 1e3, [["background", "var(--surface-0)"]]], [".session-split-popover__item-title", null, 1e3, [["font-weight", "500"], ["white-space", "nowrap"], ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["max-width", "100%"]]], [".session-split-popover__item-cwd", null, 1e3, [["font-size", "11px"], ["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["max-width", "100%"]]], [".session-split-popover__item-badge", null, 1e3, [["align-self", "flex-end"], ["font-size", "10px"], ["color", "var(--accent)"], ["margin-top", "-14px"]]], [".inactive-session-pane", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["align-items", "center"], ["justify-content", "center"], ["gap", "10px"], ["height", "100%"], ["padding", "24px"], ["text-align", "center"], ["color", "var(--subtext-0)"]]], [".inactive-session-pane__title", null, 1e3, [["font-size", "14px"], ["font-weight", "500"], ["color", "var(--text)"]]], [".inactive-session-pane__cwd", null, 1e3, [["font-size", "12px"], ["color", "var(--subtext-0)"], ["word-break", "break-all"]]], [".inactive-session-pane__note", null, 1e3, [["font-size", "12px"], ["max-width", "320px"], ["line-height", "1.5"]]], [".inactive-session-pane__switch", null, 1e3, [["margin-top", "4px"], ["padding", "6px 14px"], ["border-radius", "var(--radius)"], ["border", "0"], ["background", "var(--surface-0)"], ["color", "var(--text)"], ["cursor", "pointer"], ["font-size", "12.5px"]]], [".inactive-session-pane__switch:hover", null, 1e3, [["background", "var(--surface-1)"]]]], skipped: { "@supports evaluated false": 2, "@keyframes": 9 }, digest: "a483240ad8889e33" };
//! The app's compiled stylesheet as a table (`build.mjs` writes it from Vite + Tailwind's output and bundles it as
//! `virtual:perch-css-table`), parsed once on first use.
const ml = globalThis[Symbol.for("perch.styleSheets")] ??= /* @__PURE__ */ new Map();
let rr = null;
function Jp() {
  return rr || (rr = fl.digest && ml.get(fl.digest) || new Ev(fl), fl.digest && !ml.has(fl.digest) && (ml.size >= 4 && ml.delete(ml.keys().next().value), ml.set(fl.digest, rr)), rr);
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
Yb((n, a) => Jp().readsStateAbove(n, a));
let da = yl.NoEventPriority;
function h1(n, a) {
  const r = /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)]);
  for (const s of r) {
    if (s === "children") continue;
    const i = n[s], c = a[s];
    if (!(i === c || typeof i == "function" && typeof c == "function") && !(s === "style" && i && c && typeof i == "object" && typeof c == "object" && [.../* @__PURE__ */ new Set([...Object.keys(i), ...Object.keys(c)])].every((u) => i[u] === c[u])))
      return !0;
  }
  return !1;
}
function Tm(n, a) {
  for (const r of qb(a.dangerouslySetInnerHTML?.__html, n.ownerDocument) ?? []) n.appendChild(r);
  return n;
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
  createInstance: (n, a, r) => Tm(new Pt(n, a, r.ownerDocument), a),
  createTextInstance: (n, a) => new fi(n),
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
      Tm(n, s);
    }
    r.open !== s.open && delete n.opened, h1(r, s) && n.touch();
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
let Ee = Ap($p), Mc = 0;
function Cm() {
  Ee.isAlreadyRendering() && (cv.unstable_recoverFromCut?.(), Ee = Ap($p), Mc += 1, da = yl.NoEventPriority);
}
const Er = (n, a, r = null) => Ee.createPortal(n, a, null, r), g1 = {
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
}, Mm = (n, a) => ({
  files: n,
  items: n.map((r) => ({ kind: "file", type: r.type, getAsFile: () => r })),
  types: [...n.length ? ["Files"] : [], ...a ? ["text/plain"] : []],
  getData: (r) => /^text(\/plain)?$/i.test(r) ? a : ""
}), b1 = /* @__PURE__ */ new Set(["click", "dblclick", "mousedown", "mouseup"]), v1 = /* @__PURE__ */ new Set(["scroll", "mouseenter", "mouseleave", "pointerenter", "pointerleave"]), y1 = /* @__PURE__ */ new Set(["button", "input", "select", "textarea", "fieldset"]), x1 = (n) => {
  let a = null;
  for (let r = n; r instanceof Pt; a = r, r = r.parentNode)
    if (!(!r.props.disabled || !y1.has(r.tagName)) && !(r.tagName === "fieldset" && a?.tagName === "legend" && r.children.find((s) => s.tagName === "legend") === a))
      return !0;
  return !1;
};
class jm {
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
  if (n instanceof Pt) {
    const s = g1[a.type], i = s && n.props[r ? `${s}Capture` : s];
    typeof i == "function" && i(a);
  }
}
function Nk(n, a, r = {}) {
  const { document: s, window: i, globals: c } = Xb(n), d = new Pt("div", { id: "root", style: r.container ?? {} }, s);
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
  const C = () => (y += 1, T += 1, s.dirty = !1, m = p1(s, n, Jp(), h, r.names), v = b(), n.render?.(m), m);
  Cm();
  const G = Mc, S = () => (Cm(), G === Mc), Z = () => {
    S() && (Ee.flushPassiveEffects(), Ee.flushSyncWork(), b() !== v && (v = b(), m.document_events = Zp(s)));
  };
  s.afterCommit = C, s.chooseFiles = (j) => {
    j.props.disabled || Promise.resolve(s.perch?.pickFiles?.(!!j.props.multiple)).then((L) => {
      if (!(!L?.length || !S())) {
        j.picked = L;
        try {
          H.dispatch(j, "change", {});
        } finally {
          delete j.picked;
        }
      }
    }, (L) => {
      S() && n.error?.(L);
    });
  };
  const K = (j) => {
    u.push(j), n.error?.(j);
  }, V = Ee.createContainer(d, yl.ConcurrentRoot, null, !1, null, "", K, K, K, null);
  Ee.updateContainerSync(U.createElement(a, r.props ?? {}), V, null, null), Ee.flushSyncWork(), Z();
  const $ = (j) => {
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
    if (!S()) return;
    const L = da;
    da = yl.DiscreteEventPriority, _++;
    try {
      return j();
    } finally {
      da = L, --_ === 0 && (Ee.flushSyncWork(), Z());
    }
  };
  let N = null;
  const R = (j, L, A) => {
    if (j.scrollIntoView({ block: "nearest" }), H.focus(j.id), L && !s.documentElement.contains(j)) {
      const M = Cs(s, m), q = L.indexOf(j), W = M[Math.max(0, Math.min(A ? q - 1 : q, M.length - 1))];
      W ? R(W) : s.activeElement = s.body;
    }
  }, z = (j, L) => {
    const A = Cs(s, m), M = A.indexOf(j);
    let q;
    if (M >= 0) q = A[M + (L ? -1 : 1)];
    else if (j === s.body || !A.order.has(j)) q = L ? A.at(-1) : A[0];
    else {
      const W = A.order.get(j), X = A.filter((E) => Number(E.props.tabIndex ?? 0) <= 0);
      q = L ? X.reverse().find((E) => A.order.get(E) < W) : X.find((E) => A.order.get(E) > W);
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
      const M = typeof j == "string" ? $(j) : j;
      if (!M || ((L === "pointerdown" || L === "mousedown") && (s.lastInput = "pointer"), b1.has(L) && x1(M))) return !1;
      const q = new jm(L, A, M), W = [];
      for (let Y = M; Y; Y = v1.has(L) ? null : Y.parentNode) W.push(Y);
      const X = [...W, s, i];
      x(() => {
        for (let Y = X.length - 1; Y > 0 && !q.propagationStopped; Y--) sa(X[Y], q, !0);
        q.propagationStopped || (sa(M, q, !0), q.propagationStopped || sa(M, q, !1));
        for (let Y = 1; Y < X.length && !q.propagationStopped; Y++) sa(X[Y], q, !1);
      });
      const E = L === "click" && !q.defaultPrevented ? _c(M) : null;
      if (E && H.dispatch(E, "submit", {}), L === "click" && !q.defaultPrevented) {
        const Y = M.closest?.("summary"), P = Y?.parentElement;
        P?.tagName === "details" && P.children.find((et) => et.tagName === "summary") === Y && (P.opened = !P.open, P.touch(), C());
      }
      if (L === "click" && !q.defaultPrevented)
        for (let Y = M; Y; Y = Y.parentNode) {
          if (Y.tagName !== "a") continue;
          const P = Y.props?.href;
          typeof P == "string" && /^https?:\/\/\S+$/.test(P) && n.openLink?.(P, q);
          break;
        }
      return !q.defaultPrevented;
    },
    /** A press outside an overlay, as the page's document and window hear it: `id` (else the body) is the event's
     * target, but only listeners on `document` and `window` run. The element's own handlers wait for its own press,
     * which follows (GPUI calls an outside listener first), so they run once. */
    dispatchOutside(j, L, A = {}) {
      const M = new jm(L, A, (typeof j == "string" ? $(j) : j) ?? s.body);
      x(() => {
        sa(i, M, !0), M.propagationStopped || sa(s, M, !0), M.propagationStopped || sa(s, M, !1), M.propagationStopped || sa(i, M, !1);
      });
    },
    /** Whether the source listens for `type` on `window` or `document` (a page recording a key press does). */
    listensFor: (j) => [s, i].some((L) => L.listeners.some((A) => A.type === j)),
    /** A key pressed while the screen has the keyboard (`init`: the DOM's `key`, modifiers, `repeat`), at the
     * focused element. When nothing prevented it and that element is a text field, the key edits the field as a
     * browser would: a character is typed at the end (or replaces the text when all of it is selected), Backspace
     * deletes the last one, and the field gets `input` and `change` events with its new `value`. Returns whether the
     * source took the key (prevented it, or a field changed). */
    key(j) {
      _ = 0;
      const L = s.activeElement, A = L && L !== s.body && s.documentElement.contains(L) ? L : s.body;
      if (s.lastInput = "key", !H.dispatch(A, "keydown", j)) return !0;
      if (!(A === s.body || s.documentElement.contains(A)) && j.key !== "Tab") return !1;
      const W = j.key === "Enter" && !j.isComposing ? _c(A, !0) : null;
      if (W)
        return H.dispatch(W, "submit", {}), !0;
      if (j.key === "Tab" && !j.ctrlKey && !j.metaKey && !j.altKey) return z(A, !!j.shiftKey);
      if (!j.repeat && !j.ctrlKey && !j.metaKey && !j.altKey && !j.isComposing && O(A, j.key)) return !0;
      if (!Fs(A) || A.props.disabled || A.props.readOnly) return !1;
      if ((j.ctrlKey || j.metaKey) && !j.altKey && !j.shiftKey && j.key.toLowerCase() === "a")
        return A.selectedAll = !0, !0;
      const X = (j.ctrlKey || j.metaKey) && !j.altKey && !j.shiftKey && j.key.toLowerCase() === "v", E = X ? s.perch?.pasteData?.() : null;
      if (X && !E) return !1;
      if (E && (!H.dispatch(A, "paste", { clipboardData: Mm(E.files ?? [], E.text ?? "") }) || !E.text)) return !0;
      if (!E && (j.ctrlKey || j.metaKey)) return !1;
      const Y = A.selectedAll;
      A.selectedAll = !1;
      const P = A.value, et = j.key === "Backspace" || Y && j.key === "Delete", rt = E ? A.tagName === "textarea" ? E.text : E.text.replace(/\r?\n/g, "") : [...j.key].length === 1 ? j.key : null, ft = et ? Y ? "" : P.slice(0, -1) : rt !== null ? (Y ? "" : P) + rt : P;
      return ft === P ? !1 : (A.value = ft, H.dispatch(A, "input", { data: rt ?? j.key }), H.dispatch(A, "change", {}), A.props.value !== void 0 && delete A.edit, A.touch(), C(), !0);
    },
    /** Files dropped from outside on node `id` (absolute `paths`): a `drop` event whose `dataTransfer` holds them as
     * `File`s (`perch.droppedFiles`). */
    drop(j, L) {
      const A = s.perch?.droppedFiles?.(L) ?? [];
      A.length && H.dispatch(j, "drop", { dataTransfer: Mm(A, "") });
    },
    /** The id of the innermost element whose last known box (measured, or recorded at a press) holds the window
     * point (`x`, `y`), or null. A press outside an overlay reaches the document before the element beneath it is
     * pressed (GPUI calls an outside listener first), so this is how the document's press names its target. */
    targetAt(j, L) {
      let A = null, M = 1 / 0;
      const q = s.perch?.bounds, W = (E) => (E.measured && typeof q == "function" && s.measureKey ? q(s.measureKey(E)) : null) ?? E.bounds, X = (E) => {
        const Y = W(E);
        Y && Y.width > 0 && Y.height > 0 && j >= Y.x && j < Y.x + Y.width && L >= Y.y && L < Y.y + Y.height && Y.width * Y.height <= M && (A = E, M = Y.width * Y.height);
        for (const P of E.children ?? []) X(P);
      };
      return X(s.documentElement), A?.id ?? null;
    },
    /** The engine's box for node `id` (window coordinates, logical px), for `getBoundingClientRect`. */
    setBounds(j, L) {
      const A = $(j);
      A && (A.bounds = { x: L.x, y: L.y, width: L.width, height: L.height });
    },
    /** A click on a check box or radio button (`id`): the `click` event, then, unless the source prevented it, the
     * box ticked as a browser ticks it (a radio button only on), with `input` and `change` events. */
    toggle(j, L = 1) {
      const A = $(j);
      if (!A || A.props.disabled || !H.dispatch(j, "click", { button: 0, detail: L })) return;
      const M = A.props.type === "radio";
      if (M && A.checked) return;
      const q = [];
      if (A.checked = M ? !0 : !A.checked, M && A.props.name)
        for (const W of s.querySelectorAll('input[type="radio"]'))
          W !== A && W.checked && W.props.name === A.props.name && kc(W) === kc(A) && (W.checked = !1, q.push(W));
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
    hovered: (j) => !!$(j)?.state.hover,
    hover(j, L) {
      const A = $(j);
      !A || A.state.hover === L || (A.state.hover = L, A.touchState(["hover"]), C());
    },
    focus(j) {
      const L = $(j);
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
      const L = Cs(s, m), M = (j === "restore" && N ? L.find((q) => q.id === N) : null) ?? (j === "last" ? L.at(-1) : L[0]);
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
      return { active: M && M !== s.body ? A(M) : null, order: Cs(s, m).map(A), describes: T };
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
      let A = typeof j == "string" ? $(j) : j;
      for (; A && !(A instanceof Pt && typeof A.props.onKeyDown == "function" && Cp(A)); ) A = A.parentNode;
      const M = s.activeElement;
      M && M !== s.body && !M.state.pointerFocus && !Fs(M) && (!A || A === M) && (M.state.pointerFocus = !0, M.touchState(["focus-visible"]), C()), !(!A || A === M) && (H.focus(A.id), A.state.pointerFocus = !0, A.touchState(["focus-visible"]), C());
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
    flush: Z,
    /** React was replaced since this tree was mounted (`fresh`): the tree is to be mounted again. */
    dead: () => !S(),
    update(j) {
      S() && (Ee.updateContainerSync(U.createElement(a, j ?? {}), V, null, null), Ee.flushSyncWork(), Z());
    },
    unmount() {
      S() && (Ee.updateContainerSync(null, V, null, null), Ee.flushSyncWork(), Ee.flushPassiveEffects()), s.afterCommit = null, s.retries.length = 0, n.forgetBounds?.(g);
    }
  };
  return H;
}
//! `react-dom` for a screen on the native renderer: `createPortal` (into `document.body`, the overlay layer) and
//! `flushSync`. Nothing of the browser renderer.
const pi = (n) => Ee.flushSyncFromReconciler(n), w1 = { createPortal: Er, flushSync: pi }, zk = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  createPortal: Er,
  default: w1,
  flushSync: pi
}, Symbol.toStringTag, { value: "Module" }));
function Wp(n) {
  var a, r, s = "";
  if (typeof n == "string" || typeof n == "number") s += n;
  else if (typeof n == "object") if (Array.isArray(n)) {
    var i = n.length;
    for (a = 0; a < i; a++) n[a] && (r = Wp(n[a])) && (s && (s += " "), s += r);
  } else for (r in n) n[r] && (s && (s += " "), s += r);
  return s;
}
function Fp() {
  for (var n, a, r = 0, s = "", i = arguments.length; r < i; r++) (n = arguments[r]) && (a = Wp(n)) && (s && (s += " "), s += a);
  return s;
}
const _1 = (n, a) => {
  const r = new Array(n.length + a.length);
  for (let s = 0; s < n.length; s++)
    r[s] = n[s];
  for (let s = 0; s < a.length; s++)
    r[n.length + s] = a[s];
  return r;
}, k1 = (n, a) => ({
  classGroupId: n,
  validator: a
}), Ip = (n = /* @__PURE__ */ new Map(), a = null, r) => ({
  nextPart: n,
  validators: a,
  classGroupId: r
}), si = "-", Am = [], S1 = "arbitrary..", E1 = (n) => {
  const a = z1(n), {
    conflictingClassGroups: r,
    conflictingClassGroupModifiers: s
  } = n;
  return {
    getClassGroupId: (d) => {
      if (d.startsWith("[") && d.endsWith("]"))
        return N1(d);
      const u = d.split(si), m = u[0] === "" && u.length > 1 ? 1 : 0;
      return Pp(u, m, a);
    },
    getConflictingClassGroupIds: (d, u) => {
      if (u) {
        const m = s[d], b = r[d];
        return m ? b ? _1(b, m) : m : b || Am;
      }
      return r[d] || Am;
    }
  };
}, Pp = (n, a, r) => {
  if (n.length - a === 0)
    return r.classGroupId;
  const i = n[a], c = r.nextPart.get(i);
  if (c) {
    const b = Pp(n, a + 1, c);
    if (b) return b;
  }
  const d = r.validators;
  if (d === null)
    return;
  const u = a === 0 ? n.join(si) : n.slice(a).join(si), m = d.length;
  for (let b = 0; b < m; b++) {
    const v = d[b];
    if (v.validator(u))
      return v.classGroupId;
  }
}, N1 = (n) => n.slice(1, -1).indexOf(":") === -1 ? void 0 : (() => {
  const a = n.slice(1, -1), r = a.indexOf(":"), s = a.slice(0, r);
  return s ? S1 + s : void 0;
})(), z1 = (n) => {
  const {
    theme: a,
    classGroups: r
  } = n;
  return T1(r, a);
}, T1 = (n, a) => {
  const r = Ip();
  for (const s in n) {
    const i = n[s];
    tu(i, r, s, a);
  }
  return r;
}, tu = (n, a, r, s) => {
  const i = n.length;
  for (let c = 0; c < i; c++) {
    const d = n[c];
    C1(d, a, r, s);
  }
}, C1 = (n, a, r, s) => {
  if (typeof n == "string") {
    M1(n, a, r);
    return;
  }
  if (typeof n == "function") {
    j1(n, a, r, s);
    return;
  }
  A1(n, a, r, s);
}, M1 = (n, a, r) => {
  const s = n === "" ? a : th(a, n);
  s.classGroupId = r;
}, j1 = (n, a, r, s) => {
  if (O1(n)) {
    tu(n(s), a, r, s);
    return;
  }
  a.validators === null && (a.validators = []), a.validators.push(k1(r, n));
}, A1 = (n, a, r, s) => {
  const i = Object.entries(n), c = i.length;
  for (let d = 0; d < c; d++) {
    const [u, m] = i[d];
    tu(m, th(a, u), r, s);
  }
}, th = (n, a) => {
  let r = n;
  const s = a.split(si), i = s.length;
  for (let c = 0; c < i; c++) {
    const d = s[c];
    let u = r.nextPart.get(d);
    u || (u = Ip(), r.nextPart.set(d, u)), r = u;
  }
  return r;
}, O1 = (n) => "isThemeGetter" in n && n.isThemeGetter === !0, R1 = (n) => {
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
}, jc = "!", Om = ":", D1 = [], Rm = (n, a, r, s, i) => ({
  modifiers: n,
  hasImportantModifier: a,
  baseClassName: r,
  maybePostfixModifierPosition: s,
  isExternal: i
}), B1 = (n) => {
  const {
    prefix: a,
    experimentalParseClassName: r
  } = n;
  let s = (i) => {
    const c = [];
    let d = 0, u = 0, m = 0, b;
    const v = i.length;
    for (let T = 0; T < v; T++) {
      const C = i[T];
      if (d === 0 && u === 0) {
        if (C === Om) {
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
    h.endsWith(jc) ? (g = h.slice(0, -1), y = !0) : (
      /**
       * In Tailwind CSS v3 the important modifier was at the start of the base class name. This is still supported for legacy reasons.
       * @see https://github.com/dcastil/tailwind-merge/issues/513#issuecomment-2614029864
       */
      h.startsWith(jc) && (g = h.slice(1), y = !0)
    );
    const k = b && b > m ? b - m : void 0;
    return Rm(c, y, g, k);
  };
  if (a) {
    const i = a + Om, c = s;
    s = (d) => d.startsWith(i) ? c(d.slice(i.length)) : Rm(D1, !1, d, void 0, !0);
  }
  if (r) {
    const i = s;
    s = (c) => r({
      className: c,
      parseClassName: i
    });
  }
  return s;
}, H1 = (n) => {
  const a = /* @__PURE__ */ new Map();
  return n.orderSensitiveModifiers.forEach((r, s) => {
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
}, U1 = (n) => ({
  cache: R1(n.cacheSize),
  parseClassName: B1(n),
  sortModifiers: H1(n),
  postfixLookupClassGroupIds: q1(n),
  ...E1(n)
}), q1 = (n) => {
  const a = /* @__PURE__ */ Object.create(null), r = n.postfixLookupClassGroups;
  if (r)
    for (let s = 0; s < r.length; s++)
      a[r[s]] = !0;
  return a;
}, L1 = /\s+/, G1 = (n, a) => {
  const {
    parseClassName: r,
    getClassGroupId: s,
    getConflictingClassGroupIds: i,
    sortModifiers: c,
    postfixLookupClassGroupIds: d
  } = a, u = [], m = n.trim().split(L1);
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
    let G = !!C, S;
    if (G) {
      const _ = T.substring(0, C);
      S = s(_);
      const x = S && d[S] ? s(T) : void 0;
      x && x !== S && (S = x, G = !1);
    } else
      S = s(T);
    if (!S) {
      if (!G) {
        b = h + (b.length > 0 ? " " + b : b);
        continue;
      }
      if (S = s(T), !S) {
        b = h + (b.length > 0 ? " " + b : b);
        continue;
      }
      G = !1;
    }
    const Z = y.length === 0 ? "" : y.length === 1 ? y[0] : c(y).join(":"), K = k ? Z + jc : Z, V = K + S;
    if (u.indexOf(V) > -1)
      continue;
    u.push(V);
    const $ = i(S, G);
    for (let _ = 0; _ < $.length; ++_) {
      const x = $[_];
      u.push(K + x);
    }
    b = h + (b.length > 0 ? " " + b : b);
  }
  return b;
}, Y1 = (...n) => {
  let a = 0, r, s, i = "";
  for (; a < n.length; )
    (r = n[a++]) && (s = eh(r)) && (i && (i += " "), i += s);
  return i;
}, eh = (n) => {
  if (typeof n == "string")
    return n;
  let a, r = "";
  for (let s = 0; s < n.length; s++)
    n[s] && (a = eh(n[s])) && (r && (r += " "), r += a);
  return r;
}, K1 = (n, ...a) => {
  let r, s, i, c;
  const d = (m) => {
    const b = a.reduce((v, h) => h(v), n());
    return r = U1(b), s = r.cache.get, i = r.cache.set, c = u, u(m);
  }, u = (m) => {
    const b = s(m);
    if (b)
      return b;
    const v = G1(m, r);
    return i(m, v), v;
  };
  return c = d, (...m) => c(Y1(...m));
}, V1 = [], ie = (n) => {
  const a = (r) => r[n] || V1;
  return a.isThemeGetter = !0, a.themeKey = n, a;
}, nh = /^\[(?:(\w[\w-]*):)?(.+)\]$/i, ah = /^\((?:(\w[\w-]*):)?(.+)\)$/i, Q1 = /^\d+(?:\.\d+)?\/\d+(?:\.\d+)?$/, X1 = /^(\d+(\.\d+)?)?(xs|sm|md|lg|xl)$/, Z1 = /\d+(%|px|r?em|[sdl]?v([hwib]|min|max)|pt|pc|in|cm|mm|cap|ch|ex|r?lh|cq(w|h|i|b|min|max))|\b(calc|min|max|clamp)\(.+\)|^0$/, J1 = /^(rgba?|hsla?|hwb|(ok)?(lab|lch)|color-mix|color|light-dark)\(.+\)$/, $1 = /^(inset_)?-?((\d+)?\.?(\d+)[a-z]+|0)_-?((\d+)?\.?(\d+)[a-z]+|0)/, W1 = /^(url|image|image-set|cross-fade|element|(repeating-)?(linear|radial|conic)-gradient)\(.+\)$/, ia = (n) => Q1.test(n), St = (n) => !!n && !Number.isNaN(Number(n)), bn = (n) => !!n && Number.isInteger(Number(n)), ic = (n) => n.endsWith("%") && St(n.slice(0, -1)), qn = (n) => X1.test(n), lh = () => !0, F1 = (n) => (
  // `colorFunctionRegex` check is necessary because color functions can have percentages in them which which would be incorrectly classified as lengths.
  // For example, `hsl(0 0% 0%)` would be classified as a length without this check.
  // I could also use lookbehind assertion in `lengthUnitRegex` but that isn't supported widely enough.
  Z1.test(n) && !J1.test(n)
), eu = () => !1, I1 = (n) => $1.test(n), P1 = (n) => W1.test(n), ty = (n) => !ot(n) && !ut(n), ey = (n) => n.startsWith("@container") && (n[10] === "/" && n[11] !== void 0 || n[11] === "s" && n[16] !== void 0 && n.startsWith("-size/", 10) || n[11] === "n" && n[18] !== void 0 && n.startsWith("-normal/", 10)), ny = (n) => pa(n, ih, eu), ot = (n) => nh.test(n), Da = (n) => pa(n, oh, F1), Dm = (n) => pa(n, uy, St), ay = (n) => pa(n, uh, lh), ly = (n) => pa(n, ch, eu), Bm = (n) => pa(n, rh, eu), ry = (n) => pa(n, sh, P1), Os = (n) => pa(n, dh, I1), ut = (n) => ah.test(n), sr = (n) => Ua(n, oh), sy = (n) => Ua(n, ch), Hm = (n) => Ua(n, rh), iy = (n) => Ua(n, ih), oy = (n) => Ua(n, sh), Rs = (n) => Ua(n, dh, !0), cy = (n) => Ua(n, uh, !0), pa = (n, a, r) => {
  const s = nh.exec(n);
  return s ? s[1] ? a(s[1]) : r(s[2]) : !1;
}, Ua = (n, a, r = !1) => {
  const s = ah.exec(n);
  return s ? s[1] ? a(s[1]) : r : !1;
}, rh = (n) => n === "position" || n === "percentage", sh = (n) => n === "image" || n === "url", ih = (n) => n === "length" || n === "size" || n === "bg-size", oh = (n) => n === "length", uy = (n) => n === "number", ch = (n) => n === "family-name", uh = (n) => n === "number" || n === "weight", dh = (n) => n === "shadow", dy = () => {
  const n = ie("color"), a = ie("font"), r = ie("text"), s = ie("font-weight"), i = ie("tracking"), c = ie("leading"), d = ie("breakpoint"), u = ie("container"), m = ie("spacing"), b = ie("radius"), v = ie("shadow"), h = ie("inset-shadow"), g = ie("text-shadow"), y = ie("drop-shadow"), k = ie("blur"), T = ie("perspective"), C = ie("aspect"), G = ie("ease"), S = ie("animate"), Z = () => ["auto", "avoid", "all", "avoid-page", "page", "left", "right", "column"], K = () => [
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
  ], V = () => [...K(), ut, ot], $ = () => ["auto", "hidden", "clip", "visible", "scroll"], _ = () => ["auto", "contain", "none"], x = () => [ut, ot, m], N = () => [ia, "full", "auto", ...x()], R = () => [bn, "none", "subgrid", ut, ot], z = () => ["auto", {
    span: ["full", bn, ut, ot]
  }, bn, ut, ot], O = () => [bn, "auto", ut, ot], H = () => ["auto", "min", "max", "fr", ut, ot], j = () => ["start", "end", "center", "between", "around", "evenly", "stretch", "baseline", "center-safe", "end-safe"], L = () => ["start", "end", "center", "stretch", "center-safe", "end-safe"], A = () => ["auto", ...x()], M = () => [ia, "auto", "full", "dvw", "dvh", "lvw", "lvh", "svw", "svh", "min", "max", "fit", ...x()], q = () => [u, ia, "screen", "full", "dvw", "lvw", "svw", "min", "max", "fit", ...x()], W = () => [ia, "screen", "full", "lh", "dvh", "lvh", "svh", "min", "max", "fit", ...x()], X = () => [n, ut, ot], E = () => [...K(), Hm, Bm, {
    position: [ut, ot]
  }], Y = () => ["no-repeat", {
    repeat: ["", "x", "y", "space", "round"]
  }], P = () => ["auto", "cover", "contain", iy, ny, {
    size: [ut, ot]
  }], et = () => [ic, sr, Da], rt = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    "full",
    b,
    ut,
    ot
  ], ft = () => ["", St, sr, Da], kt = () => ["solid", "dashed", "dotted", "double"], Wt = () => ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"], bt = () => [St, ic, Hm, Bm], cn = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    k,
    ut,
    ot
  ], un = () => ["none", St, ut, ot], Ne = () => ["none", St, ut, ot], ze = () => [St, ut, ot], Oe = () => [ia, "full", ...x()];
  return {
    cacheSize: 500,
    theme: {
      animate: ["spin", "ping", "pulse", "bounce"],
      aspect: ["video"],
      blur: [qn],
      breakpoint: [qn],
      color: [lh],
      container: [qn],
      "drop-shadow": [qn],
      ease: ["in", "out", "in-out"],
      font: [ty],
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
        aspect: ["auto", "square", ia, ot, ut, C]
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
      "container-named": [ey],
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
        "break-after": Z()
      }],
      /**
       * Break Before
       * @see https://tailwindcss.com/docs/break-before
       */
      "break-before": [{
        "break-before": Z()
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
        overflow: $()
      }],
      /**
       * Overflow X
       * @see https://tailwindcss.com/docs/overflow
       */
      "overflow-x": [{
        "overflow-x": $()
      }],
      /**
       * Overflow Y
       * @see https://tailwindcss.com/docs/overflow
       */
      "overflow-y": [{
        "overflow-y": $()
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
        basis: [ia, "full", "auto", u, ...x()]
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
        font: [s, cy, ay]
      }],
      /**
       * Font Stretch
       * @see https://tailwindcss.com/docs/font-stretch
       */
      "font-stretch": [{
        "font-stretch": ["ultra-condensed", "extra-condensed", "condensed", "semi-condensed", "normal", "semi-expanded", "expanded", "extra-expanded", "ultra-expanded", ic, ot]
      }],
      /**
       * Font Family
       * @see https://tailwindcss.com/docs/font-family
       */
      "font-family": [{
        font: [sy, ly, a]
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
        "line-clamp": [St, "none", ut, Dm]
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
        indent: x()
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
        bg: E()
      }],
      /**
       * Background Repeat
       * @see https://tailwindcss.com/docs/background-repeat
       */
      "bg-repeat": [{
        bg: Y()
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
          }, bn, ut, ot],
          radial: ["", ut, ot],
          conic: ["", bn, ut, ot]
        }, oy, ry]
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
          Rs,
          Os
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
        "inset-shadow": ["none", h, Rs, Os]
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
        "text-shadow": ["none", g, Rs, Os]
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
        "mask-radial-at": K()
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
        mask: E()
      }],
      /**
       * Mask Repeat
       * @see https://tailwindcss.com/docs/mask-repeat
       */
      "mask-repeat": [{
        mask: Y()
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
          y,
          Rs,
          Os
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
        ease: ["linear", "initial", G, ut, ot]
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
        animate: ["none", S, ut, ot]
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
        "perspective-origin": V()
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
        stroke: [St, sr, Da, Dm]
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
}, fy = /* @__PURE__ */ K1(dy);
function Ct(...n) {
  return fy(Fp(n));
}
function my(n, a, r) {
  return n.filter((s, i) => i !== a && (s.start + s.end) / 2 < r).length;
}
function py(n, a, r, s) {
  const i = n.map(() => 0), c = n[a];
  if (!c) return i;
  const d = n[a + 1], u = n[a - 1], m = c.end - c.start + (d ? d.start - c.end : u ? c.start - u.end : 0);
  return n.forEach((b, v) => {
    a < r && v > a && v <= r ? i[v] = -m : r < a && v >= r && v < a && (i[v] = m);
  }), i[a] = Math.min(Math.max(s, n[0].start - c.start), n[n.length - 1].end - c.end), i;
}
const Um = ["transform", "transition", "zIndex", "filter", "pointerEvents", "position"];
function hy(n, a) {
  for (let r = n.parentElement; r; r = r.parentElement) {
    const s = getComputedStyle(r)[a === "x" ? "overflowX" : "overflowY"];
    if ((s === "auto" || s === "scroll") && (a === "x" ? r.scrollWidth > r.clientWidth : r.scrollHeight > r.clientHeight)) return r;
  }
  return null;
}
function gy(n, a, r, s) {
  const i = n[a] ? hy(n[a], r) : null, c = () => i ? r === "x" ? i.scrollLeft : i.scrollTop : 0, d = (C) => (r === "x" ? C.clientX : C.clientY) + c(), u = d(s), m = c(), b = n.map((C) => {
    const G = C.getBoundingClientRect();
    return r === "x" ? { start: G.left + m, end: G.right + m } : { start: G.top + m, end: G.bottom + m };
  }), v = n.map((C) => Um.map((G) => C.style[G])), h = typeof matchMedia == "function" && matchMedia("(prefers-reduced-motion: reduce)").matches, g = r === "x" ? "translateX" : "translateY";
  let y = !1;
  const k = { to: a };
  n.forEach((C, G) => {
    if (C.style.pointerEvents = "none", G !== a) {
      h || (C.style.transition = "transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)");
      return;
    }
    getComputedStyle(C).position === "static" && (C.style.position = "relative"), C.style.zIndex = "30", C.style.filter = "drop-shadow(0 6px 10px rgba(0, 0, 0, 0.45))";
  });
  const T = (C, G) => {
    k.to = C, py(b, a, C, G).forEach((S, Z) => {
      n[Z].style.transform = S ? `${g}(${S}px)` : "";
    });
  };
  return {
    from: a,
    get to() {
      return k.to;
    },
    slot: (C) => my(b, a, d(C)),
    apply: (C, G) => {
      y || T(C, d(G) - u);
    },
    rest: () => {
      y || T(a, 0);
    },
    end: () => {
      y || (y = !0, n.forEach((C, G) => Um.forEach((S, Z) => {
        C.style[S] = v[G][Z];
      })));
    }
  };
}
const by = 5;
let oc = !1;
function vy(n, a) {
  if (n.button !== 0 || oc) return;
  const r = { clientX: n.clientX, clientY: n.clientY }, s = n.currentTarget, i = n.pointerId;
  let c = null, d, u = !1;
  const m = { cursor: document.body.style.cursor, userSelect: document.body.style.userSelect }, b = (k) => {
    if (u) return;
    u = !0, window.removeEventListener("pointermove", v), window.removeEventListener("pointerup", h), window.removeEventListener("pointercancel", g), window.removeEventListener("keydown", y, !0), window.removeEventListener("blur", g), s.removeEventListener("lostpointercapture", g);
    try {
      s.releasePointerCapture(i);
    } catch {
    }
    if (!c) return;
    oc = !1, document.body.style.cursor = m.cursor, document.body.style.userSelect = m.userSelect, c.end();
    const T = (C) => C.stopPropagation();
    window.addEventListener("click", T, { capture: !0, once: !0 }), setTimeout(() => window.removeEventListener("click", T, !0), 0), d?.(), a.onEnd(k, c);
  }, v = (k) => {
    if (!c) {
      if (Math.hypot(k.clientX - r.clientX, k.clientY - r.clientY) < by) return;
      const T = a.items();
      c = gy(T, a.from(T), a.axis, r), oc = !0, document.body.style.cursor = "grabbing", document.body.style.userSelect = "none";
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
const fh = typeof navigator < "u" && /Mac/i.test(navigator.platform), ii = {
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
for (let n = 1; n <= 12; n++) ii[`f${n}`] = `F${n}`;
const yy = Object.fromEntries(Object.entries(ii).map(([n, a]) => [a, n])), xy = {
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
function wy(n) {
  const a = /^Key([A-Z])$/.exec(n) ?? /^Digit(\d)$/.exec(n);
  return a ? a[1].toLowerCase() : yy[n];
}
const qm = /* @__PURE__ */ new Map();
function mh(n, a = fh) {
  const r = `${a}|${n}`, s = qm.get(r);
  if (s) return s;
  const i = { cmd: !1, ctrl: !1, shift: !1, alt: !1, code: "" };
  for (const c of n.split("+"))
    if (c === "mod")
      a ? i.cmd = !0 : (i.ctrl = !0, i.shift = !0);
    else if (c === "cmd" || c === "ctrl" || c === "shift" || c === "alt") i[c] = !0;
    else if (/^[a-z]$/.test(c))
      i.code = `Key${c.toUpperCase()}`, i.letter = c;
    else if (/^[0-9]$/.test(c)) i.code = `Digit${c}`;
    else if (ii[c]) i.code = ii[c];
    else throw new Error(`unknown key "${c}" in "${n}"`);
  if (!i.code) throw new Error(`no key in "${n}"`);
  return qm.set(r, i), i;
}
new Set(["cmd+q", "cmd+h", "cmd+alt+h", "cmd+m", "cmd+ctrl+f", "cmd+z", "cmd+shift+z", "cmd+x", "cmd+c", "cmd+v", "cmd+a"].map((n) => {
  const a = mh(n, !0);
  return [a.cmd && "cmd", a.ctrl && "ctrl", a.alt && "alt", a.shift && "shift", a.code].filter(Boolean).join("+");
}));
function _y(n, a = fh) {
  const r = mh(n, a), s = ky(wy(r.code) ?? "");
  return a ? `${r.ctrl ? "⌃" : ""}${r.alt ? "⌥" : ""}${r.shift ? "⇧" : ""}${r.cmd ? "⌘" : ""}${s}` : [r.ctrl && "Ctrl", r.alt && "Alt", r.shift && "Shift", s].filter(Boolean).join("+");
}
const ky = (n) => xy[n] ?? n.toUpperCase(), Lm = (n) => typeof n == "boolean" ? `${n}` : n === 0 ? "0" : n, Gm = Fp, hi = (n, a) => (r) => {
  var s;
  if (a?.variants == null) return Gm(n, r?.class, r?.className);
  const { variants: i, defaultVariants: c } = a, d = Object.keys(i).map((b) => {
    const v = r?.[b], h = c?.[b];
    if (v === null) return null;
    const g = Lm(v) || Lm(h);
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
  return Gm(n, d, m, r?.class, r?.className);
}, Sy = hi(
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
), Ey = hi(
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
function Ny({ className: n, ...a } = {}) {
  return Ct(Ey(a), n);
}
const ph = "shrink-0 cursor-pointer rounded-ui bg-transparent px-[0.2rem] py-[0.1rem] text-[0.8rem] leading-none text-subtext-0 [font-family:inherit] [border:none] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-accent", Nr = "cursor-pointer rounded-ui bg-transparent text-subtext-0 [border:0] [font-family:inherit] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg disabled:cursor-not-allowed disabled:opacity-40", zy = hi(`${Nr} shrink-0 focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:-2px]`, {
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
function Ty({ className: n, ...a } = {}) {
  return Ct(zy(a), n);
}
const zr = "overflow-hidden rounded-ui bg-surface-1 py-[0.3rem] shadow-[0_8px_24px_rgba(0,0,0,0.45)]", oi = hi(
  "pane-context-menu__item block w-full cursor-pointer bg-transparent px-[0.9rem] py-[0.45rem] text-left text-[0.82rem] [border:none] [font-family:inherit] [transition:background_0.1s_ease] hover:bg-surface-0 disabled:cursor-not-allowed disabled:bg-transparent disabled:opacity-40",
  { variants: { danger: { true: "text-red", false: "text-fg" } }, defaultVariants: { danger: !1 } }
), Cy = "my-1 h-px bg-overlay-0";
function My({ size: n = 14, className: a }) {
  return /* @__PURE__ */ B.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true", children: [
    /* @__PURE__ */ B.jsx("circle", { cx: "3.5", cy: "8", r: "1.1" }),
    /* @__PURE__ */ B.jsx("circle", { cx: "8", cy: "8", r: "1.1" }),
    /* @__PURE__ */ B.jsx("circle", { cx: "12.5", cy: "8", r: "1.1" })
  ] });
}
function jy({ size: n = 16, className: a }) {
  return /* @__PURE__ */ B.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ B.jsx("path", { d: "M6.6 1.8h2.8l.4 1.6 1.1.6 1.5-.6 1.4 2.4-1.2 1.1v1.3l1.2 1.1-1.4 2.4-1.5-.6-1.1.6-.4 1.6H6.6l-.4-1.6-1.1-.6-1.5.6-1.4-2.4 1.2-1.1V7.3L2.2 6.2l1.4-2.4 1.5.6 1.1-.6z" }),
    /* @__PURE__ */ B.jsx("circle", { cx: "8", cy: "8", r: "2" })
  ] });
}
function Ay({ size: n = 14, className: a }) {
  return /* @__PURE__ */ B.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ B.jsx("path", { d: "M3.5 3.5l9 9M12.5 3.5l-9 9" }) });
}
function hh({ size: n = 14, className: a }) {
  return /* @__PURE__ */ B.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ B.jsx("path", { d: "M8 2.5v11M2.5 8h11" }) });
}
function Oy({ size: n = 14, className: a }) {
  return /* @__PURE__ */ B.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ B.jsx("rect", { x: "5.5", y: "5.5", width: "8", height: "8", rx: "1.5" }),
    /* @__PURE__ */ B.jsx("path", { d: "M10.5 3.5V3A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" })
  ] });
}
function Ry({ size: n = 14, className: a }) {
  return /* @__PURE__ */ B.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ B.jsx("path", { d: "M3 8.5l3.2 3.2L13 4.5" }) });
}
const Ym = {
  connected: "host-state--connected bg-accent",
  connecting: "host-state--connecting animate-host-pulse bg-yellow",
  error: "host-state--error bg-red",
  disabled: "host-state--disabled bg-subtext-0"
};
function Dy({ state: n, error: a }) {
  return /* @__PURE__ */ B.jsx(
    "span",
    {
      className: Ct("host-state inline-block h-2 w-2 shrink-0 rounded-[50%]", Ym[n] ?? Ym.disabled),
      title: n === "error" && a ? a : n
    }
  );
}
function By({ title: n, onClose: a, children: r, testId: s }) {
  return Er(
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
            "aria-label": n,
            "data-testid": s,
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
const Hy = ["claude", "codex", "pi", "omp"].map((n) => ({ value: n, label: n })), gh = "rounded-ui bg-surface-1 px-2 py-1 text-inherit [border:0] [font:inherit]", Uy = "Another view holds this terminal's input. Take control of the terminal to answer these.", qy = "This bot is stopped. Start it to approve a task or deliver a message.";
function Ly(n) {
  return [n.projectId ? `in ${n.projectName ?? "a Project that is gone"}` : void 0, n.agent, n.model, n.effort ? `effort ${n.effort}` : void 0, n.worktree ? "own worktree" : void 0].filter(Boolean).join(" · ");
}
function Gy(n) {
  return [n.fromProvider, n.fromLabel && `“${n.fromLabel}”`].filter(Boolean).join(" ") || "another session";
}
const Yy = { telegram: "Telegram", slack: "Slack", schedule: "Schedule", github: "GitHub", linear: "Linear", fake: "Test source" };
function Ac(n) {
  return [Yy[n.source] ?? n.source, n.senderName].filter(Boolean).join(" · ");
}
function Ky(n) {
  return n.task.trim().split(`
`)[0] || "Task";
}
function Vy(n) {
  return n.flatMap((a) => a.items.filter((r) => r.state === "pending").map((r) => ({ card: a, item: r })));
}
function Qy({ card: n, item: a, canAct: r, canCancel: s, back: i, run: c, here: d }) {
  const u = n.efforts ?? {}, [m, b] = U.useState(a.agent), [v, h] = U.useState(a.model ?? ""), [g, y] = U.useState(a.effort ?? ""), [k, T] = U.useState(a.worktree);
  return /* @__PURE__ */ B.jsxs("div", { className: "grid gap-2 text-[0.8rem]", "data-testid": "native-cli-suggestion-details", children: [
    /* @__PURE__ */ B.jsx("div", { className: "max-h-48 overflow-y-auto whitespace-pre-wrap rounded-ui bg-surface-0 p-2", "data-testid": "native-cli-suggestion-task", children: a.task }),
    /* @__PURE__ */ B.jsxs("div", { className: "flex flex-wrap items-center gap-2", "data-testid": "native-cli-suggestion-options-form", children: [
      /* @__PURE__ */ B.jsxs("label", { className: "flex items-center gap-1", children: [
        "Agent",
        /* @__PURE__ */ B.jsx(Yc, { value: m, ariaLabel: "Agent", testId: "native-cli-suggestion-agent", onChange: b, options: Hy })
      ] }),
      /* @__PURE__ */ B.jsxs("label", { className: "flex items-center gap-1", children: [
        "Model",
        /* @__PURE__ */ B.jsx("input", { type: "text", value: v, placeholder: "the agent's default", "aria-label": "Model", "data-testid": "native-cli-suggestion-model", onChange: (C) => h(C.target.value), className: Ct(gh, "w-40") })
      ] }),
      u[m] ? /* @__PURE__ */ B.jsxs("label", { className: "flex items-center gap-1", children: [
        "Effort",
        /* @__PURE__ */ B.jsx(
          Yc,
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
function Xy({ posts: n, canAct: a, act: r }) {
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
    /* @__PURE__ */ B.jsx("ul", { className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0", children: n.map((h) => {
      const g = u[h.id];
      return /* @__PURE__ */ B.jsxs("li", { className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]", "data-testid": "native-cli-outbox-post", "data-post": h.id, children: [
        /* @__PURE__ */ B.jsxs("div", { className: "flex items-center gap-2", children: [
          /* @__PURE__ */ B.jsxs("span", { className: "min-w-0 flex-1 truncate text-subtext-0", "data-testid": "native-cli-outbox-to", children: [
            h.kind === "report" ? "Report to " : "Reply to ",
            Ac(h)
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
function Zy(n) {
  if (n.state === "unresolved") return `Message from ${Ac(n)} may not have reached the bot`;
  const a = `${n.kind === "report" ? "Report" : "Reply"} to ${Ac(n)}`;
  return n.state === "failed" ? `${a} not sent` : `${a} may not have been sent`;
}
function Jy({ posts: n, canAct: a, act: r }) {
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
    /* @__PURE__ */ B.jsx("ul", { className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0", children: n.map((m) => {
      const b = m.state === "unresolved" ? "deliver_again" : "retry_post";
      return /* @__PURE__ */ B.jsxs("li", { className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]", "data-testid": "native-cli-unsent-post", "data-post": m.id, "data-state": m.state, children: [
        /* @__PURE__ */ B.jsxs("div", { className: "flex items-center gap-2", children: [
          /* @__PURE__ */ B.jsx("span", { className: "min-w-0 flex-1 truncate text-subtext-0", title: m.reason, "data-testid": "native-cli-unsent-line", children: Zy(m) }),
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
function $y({ held: n, canAct: a, act: r, onOpen: s }) {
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
    /* @__PURE__ */ B.jsx("ul", { className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0", children: n.map((v) => /* @__PURE__ */ B.jsxs("li", { className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]", "data-testid": "native-cli-held", "data-held": v.id, children: [
      /* @__PURE__ */ B.jsxs("div", { className: "flex items-center gap-2", children: [
        /* @__PURE__ */ B.jsx("span", { className: "min-w-0 flex-1 truncate text-subtext-0", "data-testid": "native-cli-held-from", children: Gy(v) }),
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
    n.length > 1 && /* @__PURE__ */ B.jsxs("div", { className: "flex justify-end gap-2", children: [
      /* @__PURE__ */ B.jsx("button", { type: "button", disabled: m, "data-testid": "native-cli-held-discard-all", onClick: () => void b({ action: "discard_all" }), className: oe({ size: "sm" }), children: "Discard all" }),
      /* @__PURE__ */ B.jsxs("button", { type: "button", disabled: m, "data-testid": "native-cli-held-deliver-all", onClick: () => void b({ action: "deliver_all" }), className: oe({ size: "sm", variant: "soft" }), children: [
        "Deliver all (",
        n.length,
        ")"
      ] })
    ] })
  ] });
}
function Wy({ cards: n, canAct: a, onAct: r, onClose: s, inbound: i, onSendHere: c }) {
  const [d, u] = U.useState(!1), [m, b] = U.useState({}), [v, h] = U.useState(null), g = U.useRef([]), y = Vy(n), k = y.find((z) => z.item.id === v), T = i?.state.held ?? [], C = (i?.state.posts ?? []).filter((z) => z.state === "held"), G = (i?.state.posts ?? []).filter((z) => z.kind !== "refusal" && ["failed", "unconfirmed", "unresolved"].includes(z.state)), S = y.length + T.length + C.length + G.length;
  ht(() => {
    S || s();
  }, [S, s]);
  const Z = i?.state.stopped === !0, K = a || Z, V = !a || d, $ = !K || d, _ = (z, O) => {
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
  return /* @__PURE__ */ B.jsxs(Wh, { title: k ? "Pending decision" : `Pending decisions (${S})`, onClose: s, testId: "terminal-decisions", children: [
    !a && (!Z || y.length + T.length > 0) && /* @__PURE__ */ B.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-lease", children: Z ? qy : Uy }),
    k ? /* @__PURE__ */ B.jsxs(B.Fragment, { children: [
      m[k.item.id] && /* @__PURE__ */ B.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: m[k.item.id] }),
      /* @__PURE__ */ B.jsx(
        Qy,
        {
          card: k.card,
          item: k.item,
          canAct: !V,
          canCancel: !$,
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
                /* @__PURE__ */ B.jsx("span", { className: "truncate", "data-testid": "native-cli-suggestion-name", children: Ky(O) }),
                m[O.id] ? /* @__PURE__ */ B.jsx("span", { className: "truncate text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: m[O.id] }) : /* @__PURE__ */ B.jsx("span", { className: "truncate text-subtext-0", "data-testid": "native-cli-suggestion-options", children: Ly(O) })
              ] }),
              /* @__PURE__ */ B.jsx("button", { type: "button", disabled: V, "data-testid": "native-cli-suggestion-approve", onClick: () => void x(O.id, z.id, { action: "start", suggestionId: O.id }), className: oe({ size: "sm", variant: "soft" }), children: "Approve" }),
              /* @__PURE__ */ B.jsx("button", { type: "button", disabled: $, "data-testid": "native-cli-suggestion-cancel", onClick: () => void x(O.id, z.id, { action: "dismiss", suggestionId: O.id }), className: oe({ size: "sm" }), children: "Cancel" })
            ]
          },
          O.id
        )) }),
        m.all && /* @__PURE__ */ B.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: m.all }),
        /* @__PURE__ */ B.jsxs("div", { className: "flex justify-end gap-2", children: [
          /* @__PURE__ */ B.jsx("button", { type: "button", disabled: $, "data-testid": "native-cli-suggestion-cancel-all", onClick: () => void N({ action: "dismiss" }), className: oe({ size: "sm" }), children: "Cancel all" }),
          /* @__PURE__ */ B.jsx("button", { type: "button", disabled: V, "data-testid": "native-cli-suggestion-approve-all", onClick: () => void N({ action: "start_all" }), className: oe({ size: "sm", variant: "soft" }), children: "Approve all" })
        ] })
      ] }),
      i && C.length > 0 && /* @__PURE__ */ B.jsx(Xy, { posts: C, canAct: K, act: i.act }),
      i && G.length > 0 && /* @__PURE__ */ B.jsx(Jy, { posts: G, canAct: K, act: i.act }),
      i && T.length > 0 && /* @__PURE__ */ B.jsx($y, { held: T, canAct: a, act: i.act, onOpen: i.onOpen })
    ] })
  ] });
}
const bh = 200, vh = 20, Fy = 20, Iy = ["info", "success", "warning", "error"], Py = ["todo", "doing", "done", "failed"], Se = (n) => typeof n == "string" ? n : typeof n == "number" || typeof n == "boolean" ? String(n) : void 0, tx = (n) => {
  try {
    const a = Number(n);
    return Number.isFinite(a) ? a : 0;
  } catch {
    return 0;
  }
}, cc = (n) => Iy.includes(n) ? n : void 0, uc = (n) => Array.isArray(n) && n.length <= bh && n.every((a) => a && typeof a == "object" && !Array.isArray(a)) ? n : null;
function ex(n) {
  if (!n || typeof n != "object") return null;
  const a = n;
  switch (a.type) {
    case "callout": {
      const r = Se(a.text);
      return r === void 0 ? null : { type: "callout", tone: cc(a.tone) ?? "info", text: r, ...Se(a.title) ? { title: Se(a.title) } : {} };
    }
    case "stats": {
      const r = uc(a.items);
      return r ? { type: "stats", items: r.map((s) => ({ label: Se(s.label) ?? "", value: Se(s.value) ?? "", ...Se(s.hint) ? { hint: Se(s.hint) } : {}, ...cc(s.tone) ? { tone: cc(s.tone) } : {} })) } : null;
    }
    case "table":
      return !Array.isArray(a.columns) || !Array.isArray(a.rows) || a.columns.length > vh || a.rows.length > bh || !a.rows.every(Array.isArray) ? null : { type: "table", columns: a.columns.map((r) => Se(r) ?? ""), rows: a.rows.map((r) => r.map((s) => Se(s) ?? "")), ...Se(a.caption) ? { caption: Se(a.caption) } : {} };
    case "steps": {
      const r = uc(a.items);
      return r ? { type: "steps", items: r.map((s) => ({ text: Se(s.text) ?? "", state: Py.includes(s.state) ? s.state : "todo" })) } : null;
    }
    case "bars": {
      const r = uc(a.items);
      return r ? { type: "bars", items: r.map((s) => ({ label: Se(s.label) ?? "", value: tx(s.value) })), ...Se(a.title) ? { title: Se(a.title) } : {} } : null;
    }
    default:
      return null;
  }
}
function nx(n) {
  let a;
  try {
    a = JSON.parse(n);
  } catch {
    return null;
  }
  const r = Array.isArray(a) ? a : [a];
  if (!r.length || r.length > 20) return null;
  const s = r.map(ex);
  return s.every((i) => i !== null) ? s : null;
}
const ax = ["mermaid", "math"], lx = "chat.diagrams.v1", rx = 20, Km = 16 * 1024, sx = /^[ \t>*+\-\d.)]*(?:`{3,}|~{3,})[ \t]*(?:mermaid|math)(?![\w-])/m, ix = (n) => (n.includes("math") || n.includes("mermaid")) && sx.test(n);
function ox(n) {
  if (n.length * 3 <= Km) return !0;
  let a = 0;
  for (const r of n) {
    const s = r.codePointAt(0) ?? 0;
    a += s < 128 ? 1 : s < 2048 ? 2 : s < 65536 ? 3 : 4;
  }
  return a <= Km;
}
const cx = (n) => ax.includes(n), ux = /^( *)(`{3,}|~{3,})(.*)$/, dx = /^ {0,3}(?:[-+*]|\d{1,9}[.)]) {1,4}/;
function ir(n, a = 3) {
  const r = ux.exec(n), s = r?.[2] ?? "", i = (r?.[1] ?? "").length;
  return r && i <= a ? { indent: i, char: s.charAt(0), length: s.length, info: r[3] ?? "" } : null;
}
const fx = (n, a) => a.char === n.char && a.length >= n.length && !a.info.trim(), mx = (n) => !(n.char === "`" && n.info.includes("`")), px = "address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul", hx = [
  [/^ {0,3}<(?:script|pre|style|textarea)(?=[\s>]|$)/i, /<\/(?:script|pre|style|textarea)>/i],
  [/^ {0,3}<!--/, /-->/],
  [/^ {0,3}<\?/, /\?>/],
  [/^ {0,3}<![A-Za-z]/, />/],
  [/^ {0,3}<!\[CDATA\[/, /\]\]>/],
  [new RegExp(`^ {0,3}</?(?:${px})(?=[\\s/>]|$)`, "i"), ""]
], gx = /^ {0,3}<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>]*)?\/?>\s*$/;
function bx(n, a) {
  if (!/^ {0,3}</.test(n)) return null;
  for (const [r, s] of hx) {
    const i = r.exec(n);
    if (i) return { end: s, rest: n.slice(i[0].length) };
  }
  return a && gx.test(n) ? { end: "", rest: "" } : null;
}
const vx = (n) => n.trimEnd().endsWith("$$");
function yx(n) {
  if (!n.includes("$$")) return n;
  const a = n.split(/\r?\n/), r = new Array(a.length + 1).fill(a.length);
  for (let u = a.length - 1; u >= 0; u--) {
    const m = a[u] ?? "";
    r[u] = !m.trim() || ir(m) || vx(m) ? u : r[u + 1] ?? a.length;
  }
  const s = [];
  let i = null, c = null, d = !1;
  for (let u = 0; u < a.length; u++) {
    const m = a[u] ?? "";
    if (i?.within && m.trim() && m.length - m.trimStart().length < i.within && (i = null), i) {
      const G = ir(m, i.within + 3);
      G && fx(i, G) && (i = null), s.push(m);
      continue;
    }
    if (c !== null) {
      (c === "" ? !m.trim() : c.test(m)) && (c = null), s.push(m);
      continue;
    }
    const b = dx.exec(m), v = ir(m) ?? (b ? ir(m.slice(b[0].length), 0) : null);
    if (v && mx(v)) {
      i = { ...v, within: b ? b[0].length : 0 }, s.push(m);
      continue;
    }
    const h = bx(m, !(a[u - 1] ?? "").trim());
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
      const G = r[u + 1] ?? a.length, S = a[G] ?? "", Z = S.trimEnd().slice(0, -2);
      S.trim() && !ir(S) && !Z.includes("$$") && (y = [m.slice(2), ...a.slice(u + 1, G), Z].filter((K, V, $) => K.trim() || V > 0 && V < $.length - 1), k = G);
    }
    if (!y || !y.join("").trim()) {
      s.push(m);
      continue;
    }
    let T = 2;
    for (const G of y) for (const S of G.match(/`+/g) ?? []) T = Math.max(T, S.length);
    const C = "`".repeat(T + 1);
    s.push(`${C}math`);
    for (const G of y) s.push(G);
    s.push(C), u = k, d = !0;
  }
  return d ? s.join(`
`) : n;
}
//! markdown.mjs: how much of a Markdown file the preview renders, cut where the web cuts it (`renderFilePreview` in
//! `packages/web/src/markdown.ts`), and where an agent's message lifts its `perch-ui` blocks out of the Markdown, as
//! the web's `ChatMarkdown` does (`uiSegments`), with its Mermaid diagrams and display math when the core draws them.
//! The documents themselves are drawn by the window's Markdown engine
//! (`MarkdownPreview` and `Markdown` in `sdk.mjs`, `perch-markdown`).
const Vs = 2e5;
function xx(n) {
  if (n.length <= Vs) return { source: n, truncated: !1 };
  const a = n.lastIndexOf(`
`, Vs);
  return { source: n.slice(0, a > 0 ? a : Vs), truncated: !0 };
}
function wx(n) {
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
const _x = /^( {0,3})(`{3,}|~{3,})(.*)$/, kx = /^ {0,3}\[[^\]]+\]:[ \t]*(?:<[^>]*>|[^\s<]\S*)(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/, Vm = /^ {0,3}(#{1,6}(\s|$)|([-*_])(\s*\3){2,}\s*$)/, Sx = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+|$)/, Ex = /^ {0,3}([-*+]|1[.)])[ \t]+\S/, Qm = (n) => n.length - n.trimStart().length, Xm = /* @__PURE__ */ new Map();
function Zm(n, a, r) {
  const s = `${a} ${r}`;
  let i = Xm.get(s);
  if (!i) {
    const c = r ? "```|~~~|#|>|<(?:[a-z].*>|!--)|(?:[-*+]|\\d{1,9}[.)])(?:[ \\t]|$)" : "```|~~~|#";
    Xm.set(s, i = new RegExp(`^ {0,${Math.min(3, a - 1)}}(?:${c}|([-*_])(?: *\\1){2,} *$)`, "i"));
  }
  return i.test(n) || !r && /^ {4,}\S/.test(n);
}
const yh = /^ {0,3}<(pre|script|style|textarea)(\s|>|$)/i, xh = /^ {0,3}<\/?(address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|meta|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(\s|\/?>|$)/i, Nx = new RegExp(yh.source), zx = new RegExp(xh.source), Tx = /^ {0,3}<\/?(?!script|pre|style|textarea)[a-z][\w-]*(\s[^<>]*)?\/?>\s*$/i, Oc = /^\s*$/, Cx = /^ {0,3}(=+|-+) *$/;
function Mx(n, a, r = "") {
  if (a) {
    if (/^ {0,3}<\?/.test(n)) return /\?>/;
    if (/^ {0,3}<!\[CDATA\[/.test(n)) return /\]\]>/;
    if (/^ {0,3}<![a-z]/i.test(n)) return />/;
  } else if (!n.startsWith("<") || Cx.test(r)) return null;
  const s = (a ? yh : Nx).exec(n);
  return s ? new RegExp(`</${s[1]}>`, "i") : /^ {0,3}<!--/.test(n) ? /-->/ : (a ? xh : zx).test(n) || a && Tx.test(n) ? Oc : null;
}
function jx(n, a = !1, r = !1) {
  const s = r ? yx(String(n ?? "")) : String(n ?? "");
  if (!s.includes("perch-ui") && !(r && ix(s))) return [{ kind: "markdown", text: s }];
  const i = s.split(/\r?\n/), c = [], d = /* @__PURE__ */ new Map();
  let u = 0, m = 0, b = 0;
  const v = (V) => {
    const $ = i.slice(u, V).join(`
`);
    if (!$.trim()) return null;
    const _ = { kind: "markdown", text: $ };
    return c.push(_), d.set(_, [u, V]), _;
  }, h = (V, $) => {
    const _ = m < Fy ? nx(i.slice(V + 1, $).join(`
`)) : null;
    _ && (m += 1, v(V), c.push({ kind: "ui", blocks: _ }), u = $ + 1);
  }, g = (V, $, _, x) => {
    if (b >= rx) return;
    const N = new RegExp(`^ {0,${x}}`), R = i.slice(V + 1, $).map((z) => z.replace(N, "")).join(`
`);
    ox(R) && (b += 1, v(V), c.push({ kind: "diagram", lang: _, source: R }), u = $ + 1);
  }, y = [];
  let k = null, T = -1, C = -1, G = null, S = null;
  for (let V = 0; V < i.length; V++) {
    const $ = i[V], _ = !$.trim(), x = (z) => !_ && Qm($) < z.width && (z.blank || Zm($, z.width, !0) || Zm((i[V - 1] ?? "").slice(z.width), z.width, !1));
    let N = !1;
    if (k?.item && x(k.item) && (k = G = null, N = !0), _ && (k?.item ?? G) && ((k?.item ?? G).blank = !0), _ && !k && G?.empty && G.at === V - 1 && (G = null), S) {
      S.test($) && (S !== Oc && (T = V), S = null);
      continue;
    }
    const R = _x.exec($);
    if (k)
      R && R[2][0] === k.marker[0] && R[2].length >= k.marker.length && !R[3].trim() && (k.ui ? h(k.open, V) : k.diagram && g(k.open, V, k.diagram, k.indent), k = null, T = V);
    else {
      G && x(G) && (G = null, N = !0);
      const z = N || V === 0 || !i[V - 1].trim() || y.at(-1)?.[0] === V - 1 || T === V - 1 || C === V - 1 || Vm.test(i[V - 1]);
      z && !G && /^ {4,}\S/.test($) && (C = V);
      const O = Sx.exec($);
      if (O && !Vm.test($) && (z || G || Ex.test($))) {
        const L = O[3].replace(/\t/g, "   ").length, A = !$.slice(O[0].length).trim(), M = O[1].length + O[2].length + (L >= 1 && L <= 4 && !A ? L : 1);
        (!G || Qm($) < G.width) && (G = { width: M, blank: A, empty: A, at: V });
      }
      const H = G ? null : Mx($, z, i[V + 1]);
      if (H) {
        H !== Oc && H.test($) ? T = V : S = H;
        continue;
      }
      if (z && kx.test($) && y.push([V, $]), !R || R[2][0] === "`" && R[3].includes("`")) continue;
      const j = R[3].trim().split(/\s+/)[0];
      k = { marker: R[2], open: V, indent: R[1].length, ui: R[1] === "" && j === "perch-ui", diagram: r && (R[1] === "" || !G) && cx(j) ? j : null, item: G && R[1].length >= G.width ? G : null };
    }
  }
  if (k?.ui && !a && h(k.open, i.length), !c.length) return [{ kind: "markdown", text: s }];
  const Z = k !== null && k.open >= u, K = v(i.length);
  for (const [V, [$, _]] of d) {
    if (Z && V === K) continue;
    const x = y.filter(([N]) => N < $ || N >= _).map(([, N]) => N);
    x.length && (V.refs = `

${x.join(`
`)}`);
  }
  return c;
}
const Jm = { info: "text-accent", success: "text-green", warning: "text-yellow", error: "text-red" }, Ax = { info: "border-l-accent", success: "border-l-green", warning: "border-l-yellow", error: "border-l-red" }, Ox = { todo: "○", doing: "◐", done: "✓", failed: "✕" }, Rx = { todo: "text-subtext-0", doing: "text-accent", done: "text-green", failed: "text-red" }, Dx = "basis-0 px-3 py-[0.35em] [overflow-wrap:anywhere]", Bx = 8, $m = (n) => n.reduce((a, r) => a + Math.min(r, Bx), 0) * 6 / 10, nu = 400;
function wh(n, a) {
  const r = Math.min(vh, Math.max(n.length, ...a.map((s) => s.length)));
  return Array.from({ length: r }, (s, i) => Math.min(30, Math.max(4, (n[i] ?? "").length, ...a.map((c) => (c[i] ?? "").length))));
}
function Hx(n) {
  switch (n.type) {
    case "callout":
      return { fixed: 3, item: 0, count: 0 };
    case "stats":
      return { fixed: 2, item: 4, count: n.items.length };
    case "table": {
      const a = wh(n.columns, n.rows).length;
      return { fixed: 5 + a + (n.caption ? 1 : 0), item: 1 + a, count: n.rows.length };
    }
    case "steps":
      return { fixed: 3, item: 3, count: n.items.length };
    case "bars":
      return { fixed: 2 + (n.title ? 1 : 0), item: 5, count: n.items.length };
  }
}
function _h(n, a = nu) {
  let r = !0;
  return { shown: n.map((i) => {
    const { fixed: c, item: d, count: u } = Hx(i);
    if (!r || c > a)
      return r = !1, null;
    a -= c;
    const m = d ? Math.min(u, Math.floor(a / d)) : 0;
    return a -= m * d, m;
  }), left: r ? a : 0 };
}
const pl = ({ count: n, noun: a, className: r }) => n > 0 ? /* @__PURE__ */ B.jsxs("div", { className: Ct("text-subtext-0", r), "data-ui-rest": !0, children: [
  n,
  " more ",
  a,
  n === 1 ? "" : "s",
  " not shown"
] }) : null;
function Ux({ blocks: n, budget: a = nu }) {
  const { shown: r } = _h(n, a);
  return /* @__PURE__ */ B.jsxs("div", { className: "mt-[0.5em] mb-2 flex flex-col gap-2 text-[0.9em]", "data-testid": "native-cli-perch-ui", children: [
    n.map((s, i) => {
      if (r[i] === null) return null;
      switch (s.type) {
        case "callout":
          return /* @__PURE__ */ B.jsxs("div", { "data-ui": "callout", role: "note", className: Ct("rounded-soft border-l-[3px] bg-surface-0 px-3 py-2", Ax[s.tone]), children: [
            s.title && /* @__PURE__ */ B.jsx("strong", { className: Ct("block font-semibold", Jm[s.tone]), children: s.title }),
            /* @__PURE__ */ B.jsx("span", { className: "whitespace-pre-wrap", children: s.text })
          ] }, i);
        case "stats": {
          const c = s.items.slice(0, r[i] ?? 0);
          return /* @__PURE__ */ B.jsxs("div", { "data-ui": "stats", className: "flex flex-wrap gap-2", children: [
            c.map((d, u) => /* @__PURE__ */ B.jsxs("div", { className: "min-w-0 flex-[1_1_8rem] rounded-soft bg-surface-0 px-3 py-2", children: [
              /* @__PURE__ */ B.jsx("div", { className: "text-[0.8em] text-subtext-0", children: d.label }),
              /* @__PURE__ */ B.jsx("div", { className: Ct("text-[1.4em] leading-tight font-semibold tabular-nums", d.tone && Jm[d.tone]), children: d.value }),
              d.hint && /* @__PURE__ */ B.jsx("div", { className: "text-[0.8em] text-subtext-0", children: d.hint })
            ] }, u)),
            /* @__PURE__ */ B.jsx(pl, { count: s.items.length - c.length, noun: "tile", className: "basis-full" })
          ] }, i);
        }
        case "table": {
          const c = wh(s.columns, s.rows), d = s.rows.slice(0, r[i] ?? 0), u = Math.max(s.columns.length, ...s.rows.map((v) => v.length)) - c.length, m = c.map((v) => `calc(${$m([v])}em + 1.5rem)`), b = (v, h) => c.map((g, y) => /* @__PURE__ */ B.jsx("div", { role: h, className: Dx, style: { flexGrow: g, minWidth: m[y] }, children: v[y] ?? "" }, y));
          return /* @__PURE__ */ B.jsxs("div", { "data-ui": "table", tabIndex: 0, role: "region", "aria-label": s.caption || "Table", className: "overflow-x-auto rounded-soft bg-surface-0 text-[0.92em]", children: [
            /* @__PURE__ */ B.jsxs("div", { role: "table", "aria-label": s.caption, style: { minWidth: `calc(${$m(c)}em + ${c.length * 1.5}rem)` }, children: [
              s.caption && /* @__PURE__ */ B.jsx("div", { "aria-hidden": !0, className: "px-3 py-[0.4em] text-subtext-0", children: s.caption }),
              /* @__PURE__ */ B.jsx("div", { role: "row", className: "flex bg-surface-1 font-semibold text-subtext-0", children: b(s.columns, "columnheader") }),
              d.map((v, h) => /* @__PURE__ */ B.jsx("div", { role: "row", className: "flex border-b border-surface-1 last:border-b-0 hover:bg-surface-1", children: b(v, "cell") }, h))
            ] }),
            /* @__PURE__ */ B.jsx(pl, { count: s.rows.length - d.length, noun: "row", className: "px-3 py-[0.35em]" }),
            /* @__PURE__ */ B.jsx(pl, { count: u, noun: "column", className: "px-3 py-[0.35em]" })
          ] }, i);
        }
        case "steps": {
          const c = s.items.slice(0, r[i] ?? 0);
          return /* @__PURE__ */ B.jsxs("ul", { "data-ui": "steps", className: "m-0 flex list-none flex-col gap-1 rounded-soft bg-surface-0 px-3 py-2", children: [
            c.map((d, u) => /* @__PURE__ */ B.jsxs("li", { className: "flex gap-2", "data-state": d.state, children: [
              /* @__PURE__ */ B.jsx("span", { "aria-label": d.state, className: Ct("w-4 shrink-0 text-center", Rx[d.state]), children: Ox[d.state] }),
              /* @__PURE__ */ B.jsx("span", { className: d.state === "done" ? "text-subtext-0" : void 0, children: d.text })
            ] }, u)),
            c.length < s.items.length && /* @__PURE__ */ B.jsx("li", { children: /* @__PURE__ */ B.jsx(pl, { count: s.items.length - c.length, noun: "step" }) })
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
            /* @__PURE__ */ B.jsx(pl, { count: s.items.length - c.length, noun: "bar" })
          ] }, i);
        }
      }
    }),
    /* @__PURE__ */ B.jsx(pl, { count: r.filter((s) => s === null).length, noun: "block" })
  ] });
}
//! The host this copy of the runtime serves (`bindHost`, from the screen's `screen.js`). Each screen's folder has its
//! own runtime, and each copy of the screen (each pane's header, each time a floating screen opens) its own host, but
//! the mods share one script context: `globalThis.perch` is not this folder's. `@perch/sdk` and the web modules the
//! native chat runs on (`chat/`) read it here.
let Qs = null;
const qx = (n) => {
  Qs = n;
};
function ct() {
  const n = (typeof Qs == "function" ? Qs() : Qs) ?? globalThis.perch;
  if (!n) throw new Error("@perch/sdk: no perch host (globalThis.perch) is set");
  return n;
}
const Ds = 4, or = 8, Lx = "flex w-full cursor-pointer items-center justify-between gap-3 px-[0.9rem] py-[0.4rem] text-left text-[0.82rem] text-fg max-[700px]:min-h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-40", Wm = (n) => n.text ?? (typeof n.label == "string" ? n.label : n.value);
function Gx({ value: n, onChange: a, options: r, className: s, ariaLabel: i, testId: c, id: d, title: u, disabled: m, placeholder: b, freeText: v, onKeyDown: h }) {
  const g = U.useId(), [y, k] = U.useState(!1), [T, C] = U.useState(-1), [G, S] = U.useState(!1), Z = U.useRef(null), K = U.useRef(null), [V, $] = U.useState(null), [_, x] = U.useState(!1), N = U.useRef({ text: "", at: 0 }), R = v && G && n ? r.filter((E) => Wm(E).toLowerCase().includes(n.toLowerCase()) || E.value.toLowerCase().includes(n.toLowerCase())) : r, z = r.find((E) => E.value === n), O = (E) => `${g}-${E}`;
  function H(E) {
    m || (C(E), k(!0));
  }
  function j() {
    k(!1), S(!1), C(-1);
  }
  function L(E) {
    !E || E.disabled || (a(E.value), j());
  }
  function A(E, Y) {
    for (let P = 1; P <= R.length; P++) {
      const et = (E + Y * P + R.length * P) % R.length;
      if (!R[et].disabled) return et;
    }
    return E;
  }
  const M = () => R.findIndex((E) => !E.disabled), q = () => R.length - 1 - [...R].reverse().findIndex((E) => !E.disabled);
  fa(() => {
    if (!y || !Z.current) {
      $(null);
      return;
    }
    const E = Z.current.getBoundingClientRect(), Y = window.innerHeight - E.bottom - Ds - or, P = E.top - Ds - or, et = Y < 160 && P > Y;
    $({
      // A row across the window (less its margins) holding the list at the trigger's left edge.
      row: { left: or, width: window.innerWidth - 2 * or, ...et ? { bottom: window.innerHeight - E.top + Ds } : { top: E.bottom + Ds } },
      start: Math.max(0, E.left - or),
      maxHeight: Math.min(et ? P : Y, 320)
    });
  }, [y, R.length]), fa(() => {
    const E = K.current;
    x(!!E && E.scrollHeight > E.clientHeight + 1);
  }, [y, V, R.length]), ht(() => {
    if (!y) return;
    const E = (Y) => {
      const P = Y.target;
      (P === document || P instanceof Node && Z.current && P.contains(Z.current)) && j();
    };
    return window.addEventListener("resize", j), window.addEventListener("scroll", E, !0), () => {
      window.removeEventListener("resize", j), window.removeEventListener("scroll", E, !0);
    };
  }, [y]), ht(() => {
    const E = y && T >= 0 ? document.getElementById(O(T)) : null, Y = K.current;
    !E || !Y || (E.offsetTop < Y.scrollTop ? Y.scrollTop = E.offsetTop : E.offsetTop + E.offsetHeight > Y.scrollTop + Y.clientHeight && (Y.scrollTop = E.offsetTop + E.offsetHeight - Y.clientHeight));
  }, [y, T, V]), Sh(y, (E) => {
    E || j();
  }, Z, K);
  function W(E) {
    if (E.nativeEvent.isComposing) return;
    const Y = () => {
      E.preventDefault(), E.stopPropagation();
    }, { key: P } = E;
    if (y) {
      if (P === "Escape") {
        Y(), j();
        return;
      } else if (P === "Tab")
        j();
      else if (P === "ArrowDown" || P === "ArrowUp") {
        Y(), R.length && C(T < 0 ? P === "ArrowDown" ? M() : q() : A(T, P === "ArrowDown" ? 1 : -1));
        return;
      } else if (P === "Home" && !v) {
        Y(), C(M());
        return;
      } else if (P === "End" && !v) {
        Y(), C(q());
        return;
      } else if (P === "Enter" || P === " " && !v) {
        if (T >= 0 && R[T]) {
          Y(), L(R[T]);
          return;
        }
        if (!v) {
          Y(), j();
          return;
        }
      } else if (!v && P.length === 1 && !E.metaKey && !E.ctrlKey && !E.altKey) {
        const et = Date.now();
        N.current = { text: (et - N.current.at > 600 ? "" : N.current.text) + P.toLowerCase(), at: et };
        const rt = Math.max(T, 0), ft = [...R.slice(rt + (N.current.text.length === 1 ? 1 : 0)), ...R.slice(0, rt + 1)].find((kt) => !kt.disabled && Wm(kt).toLowerCase().startsWith(N.current.text));
        ft && (Y(), C(R.indexOf(ft)));
        return;
      }
    } else if (P === "ArrowDown" || P === "ArrowUp" || !v && (P === "Enter" || P === " ")) {
      Y(), H(Math.max(0, R.findIndex((et) => et.value === n)));
      return;
    }
    h?.(E);
  }
  const X = {
    ref: (E) => {
      Z.current = E;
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
        ...X,
        type: "text",
        role: "combobox",
        "aria-autocomplete": "list",
        autoComplete: "off",
        placeholder: b,
        className: s,
        value: n,
        onChange: (E) => {
          a(E.target.value), S(!0), y ? C(-1) : (C(-1), k(!0));
        },
        onBlur: () => j()
      }
    ) : /* @__PURE__ */ B.jsxs(
      "button",
      {
        ...X,
        type: "button",
        role: "combobox",
        "aria-haspopup": "listbox",
        "data-value": n,
        className: Ct("inline-flex items-center justify-between gap-2 text-left [font-family:inherit] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50", s),
        onClick: () => y ? j() : H(Math.max(0, R.findIndex((E) => E.value === n))),
        children: [
          /* @__PURE__ */ B.jsx("span", { className: "min-w-0 flex-1 truncate", children: z ? z.label : b ?? "" }),
          /* @__PURE__ */ B.jsx(su, { open: !0, className: "shrink-0 text-subtext-0" })
        ]
      }
    ),
    y && R.length > 0 && V && Er(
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
            className: Ct("pointer-events-auto max-w-full shrink-0", zr),
            style: { maxHeight: V.maxHeight, overflowY: "auto", ..._ ? { scrollbarGutter: "stable" } : {} },
            onMouseDown: (E) => {
              E.preventDefault(), E.stopPropagation();
            },
            onClick: (E) => E.stopPropagation(),
            children: R.map((E, Y) => /* @__PURE__ */ B.jsxs(
              "div",
              {
                id: O(Y),
                role: "option",
                "aria-selected": E.value === n,
                "aria-disabled": E.disabled || void 0,
                "data-value": E.value,
                className: Ct(Lx, Y === T && !E.disabled && "bg-surface-0"),
                onMouseEnter: () => {
                  E.disabled || C(Y);
                },
                onClick: () => L(E),
                children: [
                  E.description ? /* @__PURE__ */ B.jsxs("span", { className: "flex min-w-0 flex-col", children: [
                    /* @__PURE__ */ B.jsx("span", { className: "truncate", children: E.label }),
                    /* @__PURE__ */ B.jsx("span", { className: "truncate text-[0.7rem] text-subtext-0", children: E.description })
                  ] }) : /* @__PURE__ */ B.jsx("span", { className: "min-w-0 truncate", children: E.label }),
                  E.value === n && /* @__PURE__ */ B.jsx("span", { "aria-hidden": "true", className: "shrink-0 text-accent", children: "✓" })
                ]
              },
              E.value
            ))
          }
        )
      ] }),
      document.body
    )
  ] });
}
const Fm = 230, Yx = 370;
function Kx({ x: n, y: a, readOnly: r, canUndo: s, canRedo: i, hasSelection: c, onClose: d, actions: u }) {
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
  const b = (g, y) => Gc(Vh ? g : y), v = (g, y, k, T, C = !1) => /* @__PURE__ */ B.jsxs("button", { type: "button", className: Ct(Qh(), "flex items-center justify-between gap-6"), "data-testid": k, disabled: C, onClick: y, children: [
    /* @__PURE__ */ B.jsx("span", { children: g }),
    /* @__PURE__ */ B.jsx("span", { className: "text-[0.72rem] text-subtext-0", children: T })
  ] }), h = u.askAgent;
  return Er(
    /* @__PURE__ */ B.jsxs(
      "div",
      {
        ref: m,
        className: zr,
        "data-testid": "editor-context-menu",
        style: {
          position: "fixed",
          top: Math.max(8, Math.min(a, window.innerHeight - Yx - 8)),
          left: Math.max(8, Math.min(n, window.innerWidth - Fm - 8)),
          zIndex: 9999,
          minWidth: Fm
        },
        onContextMenu: (g) => g.preventDefault(),
        children: [
          h && /* @__PURE__ */ B.jsxs(B.Fragment, { children: [
            v(c ? "Ask agent about selection…" : "Ask agent about file…", h, "editor-menu-ask-agent", ""),
            /* @__PURE__ */ B.jsx("div", { className: Js })
          ] }),
          v("Undo", u.undo, "editor-menu-undo", b("cmd+z", "ctrl+z"), r || !s),
          v("Redo", u.redo, "editor-menu-redo", b("cmd+shift+z", "ctrl+y"), r || !i),
          /* @__PURE__ */ B.jsx("div", { className: Js }),
          v("Cut", u.cut, "editor-menu-cut", b("cmd+x", "ctrl+x"), r || !c),
          v("Copy", u.copy, "editor-menu-copy", b("cmd+c", "ctrl+c"), !c),
          v("Paste", u.paste, "editor-menu-paste", b("cmd+v", "ctrl+v"), r),
          v("Select All", u.selectAll, "editor-menu-select-all", b("cmd+a", "ctrl+a")),
          /* @__PURE__ */ B.jsx("div", { className: Js }),
          v("Find…", u.find, "editor-menu-find", b("cmd+f", "ctrl+f")),
          !r && v("Replace…", u.replace, "editor-menu-replace", b("cmd+alt+f", "ctrl+h")),
          v("Go to Line…", u.gotoLine, "editor-menu-goto", Gc("ctrl+g"))
        ]
      }
    ),
    document.body
  );
}
const Vx = "box-border min-h-[44px] cursor-pointer rounded-ui bg-transparent px-[0.7rem] py-[0.45rem] text-subtext-0 no-underline [border:0] [font-family:inherit] [font-weight:inherit] [line-height:inherit] text-[0.85rem] hover:bg-surface-1 hover:text-fg focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:2px] disabled:cursor-default disabled:opacity-[0.55]", Qx = "m-0 mt-[0.4rem] text-[0.78rem] text-subtext-0", Xx = "m-0 mb-2 text-[0.82rem] text-subtext-0", kh = "rounded-ui bg-surface-1 text-fg [font-family:inherit]", au = `${kh} px-2 py-[0.3rem] text-[0.8rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, Zx = `${au} min-w-[5.5rem] shrink-0`, lu = `${kh} min-h-[1.7rem] min-w-0 px-[0.55rem] py-[0.35rem] text-[0.82rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, Jx = `${lu} flex-1 max-[700px]:flex-[1_1_100%]`, $x = `${lu} w-20 flex-[0_0_5rem] max-[700px]:w-24 max-[700px]:flex-[1_1_6rem]`, Wx = `${lu} flex-[1_1_100%]`, Fx = "flex flex-wrap items-center gap-[0.4rem]", Ix = "m-0 mb-2 flex list-none flex-col gap-[0.3rem] p-0", Px = "flex items-center gap-2 max-[700px]:flex-wrap rounded-ui bg-surface-1 px-2 py-[0.35rem] text-[0.82rem]", tw = `settings-modal__host-row ${Px}`, ew = "min-w-0 overflow-hidden font-semibold text-ellipsis whitespace-nowrap text-fg", nw = "min-w-0 flex-1 max-[700px]:basis-full overflow-hidden text-[0.78rem] text-ellipsis whitespace-nowrap text-subtext-0", ru = "shrink-0 cursor-pointer rounded-ui px-[0.7rem] py-[0.35rem] max-[700px]:min-h-11 text-[0.82rem] [border:none] [font-family:inherit] [transition:opacity_0.12s_ease] hover:opacity-[0.85] disabled:cursor-default disabled:opacity-[0.55]", aw = `${ru} bg-accent font-semibold text-panel-bg`, lw = `${ru} bg-surface-1 text-fg`, rw = `${ru} bg-surface-1 text-red`;
function su({ open: n, size: a = 12, className: r }) {
  return /* @__PURE__ */ B.jsx("svg", { className: r, width: a, height: a, viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ B.jsx("path", { d: n ? "M2.5 4.5 6 8l3.5-3.5" : "M4.5 2.5 8 6l-3.5 3.5" }) });
}
function sw({ label: n, items: a, testId: r, side: s = "right", up: i = !1, maxHeight: c = 320 }) {
  const [d, u] = U.useState(!1), [m, b] = U.useState(!1), v = U.useRef(null), h = U.useRef(null), g = () => [...h.current?.querySelectorAll('[role="menuitem"]') ?? []];
  ht(() => {
    d && m && (g()[0]?.focus(), b(!1));
  }, [d, m]);
  const y = () => {
    u(!0), b(!0);
  }, k = (C) => {
    (C.key === "ArrowRight" || C.key === "Enter" || C.key === " ") && (C.preventDefault(), y());
  }, T = (C) => {
    const G = g(), S = G.findIndex((Z) => Z === document.activeElement);
    C.key === "ArrowDown" || C.key === "ArrowUp" ? (C.preventDefault(), G[(S + (C.key === "ArrowDown" ? 1 : G.length - 1)) % G.length]?.focus()) : (C.key === "ArrowLeft" || C.key === "Escape") && (C.preventDefault(), C.stopPropagation(), u(!1), v.current?.focus());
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
        className: Ct(oi(), "flex items-center justify-between gap-2"),
        "data-testid": r,
        onClick: () => d ? u(!1) : y(),
        onKeyDown: k,
        children: [
          /* @__PURE__ */ B.jsx("span", { className: "truncate", children: n }),
          /* @__PURE__ */ B.jsx(su, { open: !1, size: 10 })
        ]
      }
    ),
    /* @__PURE__ */ B.jsx(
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
        children: a.map((C) => /* @__PURE__ */ B.jsx("button", { type: "button", role: "menuitem", className: oi(), "data-testid": C.testId, onClick: C.onSelect, children: /* @__PURE__ */ B.jsx("span", { className: "block truncate", children: C.label }) }, C.key))
      }
    )
  ] });
}
function iw({ checked: n, onSelect: a, children: r, testId: s, className: i }) {
  return /* @__PURE__ */ B.jsxs("button", { type: "button", role: "menuitemcheckbox", "aria-checked": n, "data-testid": s, className: Ct(oi(), "flex items-center justify-between gap-3", i), onClick: a, children: [
    /* @__PURE__ */ B.jsx("span", { className: "min-w-0 truncate", children: r }),
    n && /* @__PURE__ */ B.jsx("span", { "aria-hidden": "true", className: "shrink-0 text-accent", children: "✓" })
  ] });
}
function ow(n) {
  return n.blocked && !n.stale ? "blocked" : n.status === "running" && !n.stale ? "working" : n.unseen ? "done" : "idle";
}
const Rc = {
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
function Dc(n, a) {
  return !!n.parentSessionId && n.parentSessionId !== n.id && a.some((r) => r.id === n.parentSessionId);
}
function cw(n) {
  const a = /* @__PURE__ */ new Map();
  for (const r of n)
    Dc(r, n) && a.set(r.parentSessionId, [...a.get(r.parentSessionId) ?? [], r]);
  return a.size ? n.filter((r) => !Dc(r, n)).flatMap((r) => [r, ...a.get(r.id) ?? []]) : n;
}
const Bs = 6, Im = 8;
function uw(n, a = {}) {
  const { minWidth: r = 220, align: s = "right", minSpaceAbove: i = 100 } = a, c = n.getBoundingClientRect(), d = window.innerWidth, u = window.innerHeight, m = s === "right" ? { right: Math.max(0, d - c.right) } : { left: Math.max(0, c.left) }, b = c.top - Bs - Im, v = u - c.bottom - Bs - Im;
  return b >= i ? {
    position: "fixed",
    bottom: u - c.top + Bs,
    ...m,
    minWidth: r,
    maxHeight: Math.min(b, u * 0.75),
    overflowY: "auto"
  } : {
    position: "fixed",
    top: c.bottom + Bs,
    ...m,
    minWidth: r,
    maxHeight: Math.min(v, u * 0.75),
    overflowY: "auto"
  };
}
function Sh(n, a, r, s) {
  ht(() => {
    if (!n) return;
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
  }, [n]);
}
function dw({ icon: n, fallback: a }) {
  const [r, s] = U.useState(!1);
  return ht(() => s(!1), [n]), !n || r ? /* @__PURE__ */ B.jsx(B.Fragment, { children: a }) : /* @__PURE__ */ B.jsx("img", { src: n, alt: "", width: 14, height: 14, className: "size-[14px] rounded-[2px] object-contain", referrerPolicy: "no-referrer", onError: () => s(!0) });
}
const fw = ["application/zip", "application/x-tar", "application/gzip"];
function Eh(n) {
  const a = n ?? "";
  if (a.startsWith("image/")) return "image";
  if (a.startsWith("video/")) return "video";
  if (a.startsWith("audio/")) return "audio";
  if (a === "application/pdf") return "pdf";
  if (fw.includes(a)) return "archive";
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
const mw = 50 * 1024 * 1024, Pm = 1.25, pw = 0.05, hw = 16384, gw = "inline-flex items-center justify-center", Hs = Ct(Nr, gw, "min-h-8 min-w-8 px-2 text-[0.75rem] max-[700px]:min-h-11 max-[700px]:min-w-11"), dc = Ct(Nr, "inline-flex min-h-8 items-center px-2"), bw = { pdf: "PDF document", audio: "Audio", video: "Video" };
let vw = 0;
function yw(n) {
  return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
function xw(n, a, r) {
  const s = a ? Math.min(8, hw / Math.max(a.width, a.height)) : 1, i = r === "in" ? n * Pm : r === "out" ? n / Pm : 1;
  return Math.min(s, Math.max(Math.min(pw, s), i));
}
function ww(n, a) {
  return typeof n != "string" || !n.startsWith("/") ? null : `${n.replace(/\/+$/, "")}/${a.replace(/^\/+/, "")}`;
}
function _w({ media: n, workspaceId: a, metadata: r, onFail: s }) {
  const i = U.useMemo(() => `media-${++vw}`, []), [c, d] = U.useState(null), [u, m] = U.useState("fit");
  ht(() => {
    let k = !0;
    return n.open(i, { workspaceId: a, path: r.path, mediaType: r.mediaType ?? "", size: r.size }).then((T) => {
      k && d(T ?? { width: 0, height: 0 });
    }, (T) => {
      k && s(String(T?.message ?? T));
    }), () => {
      k = !1, n.release(i);
    };
  }, [i]), ht(() => {
    n.setZoom(i, u === "fit" ? null : u);
  }, [i, u]);
  const b = c !== null && c.width > 0 && c.height > 0, v = () => u !== "fit" ? u : n.fitScale(i) ?? 1, h = (k) => m(xw(v(), c, k)), g = (k) => {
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
      U.createElement("button", { type: "button", className: Hs, "aria-label": "Zoom out", title: "Zoom out (-)", disabled: !b, onClick: () => h("out") }, "−"),
      U.createElement("button", { type: "button", className: Hs, "aria-label": "Zoom in", title: "Zoom in (+)", disabled: !b, onClick: () => h("in") }, "+"),
      U.createElement("button", { type: "button", className: Ct(Hs, u === "fit" && "text-fg"), "aria-pressed": u === "fit", onClick: () => m("fit") }, "Fit"),
      U.createElement("button", { type: "button", className: Ct(Hs, u === 1 && "text-fg"), "aria-pressed": u === 1, title: "Actual size (0)", disabled: !b, onClick: () => h("actual") }, "100%"),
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
function kw({ workspaceId: n, metadata: a, perch: r }) {
  const [s, i] = U.useState(!1), c = r.mediaFile?.(n, a.path) ?? { root: null, extraction: null }, d = c.extraction, u = Eh(a.mediaType), m = ww(c.root, a.path), b = m === null, v = u === "archive", h = u === "image" && a.size > mw, g = u !== void 0 && !v && !b && !h;
  let y = "Open this file in Quick Look or its default app.";
  b ? y = "Use your SSH tools to download this file. Perch will not open a remote path on this machine." : v && (y = "Extract into a new folder beside this archive. Existing files are never overwritten.");
  let k = "No preview for this file type";
  b ? k = "Remote media is not available yet" : v ? k = "Compressed archive" : h ? (k = "Image too large to preview", y = `This image is ${Math.round(a.size / 1048576)} MB. Open it in Quick Look or its default app.`) : s && (k = "Preview unavailable", u === "image" && (y = "The image may be corrupt or in a format Perch cannot decode. Open it in Quick Look or its default app."));
  const T = (G) => {
    try {
      r.media[G](m);
    } catch (S) {
      console.error(`perch-media ${G}: ${S?.message ?? S}`);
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
        { type: "button", className: dc, disabled: d?.state === "loading", onClick: () => r.command("files.extract", { workspaceId: n, path: a.path }) },
        d?.state === "loading" ? "Extracting…" : "Extract"
      ),
      !b && U.createElement("button", { type: "button", className: dc, onClick: () => T("quickLook") }, "Quick Look"),
      !b && U.createElement("button", { type: "button", className: dc, onClick: () => T("openDefault") }, "Open with Default App")
    ),
    d?.state === "ready" && U.createElement("p", { role: "status", className: "m-0 px-3 py-2 text-[0.75rem] text-subtext-0" }, `Extracted to ${d.destination}. Find it in the file tree.`),
    d?.state === "error" && U.createElement("p", { role: "alert", className: "m-0 px-3 py-2 text-[0.75rem] text-red" }, d.error),
    !g || s ? U.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0" },
      U.createElement("strong", { className: "text-fg" }, k),
      U.createElement("span", null, y)
    ) : u === "image" ? U.createElement(_w, { media: r.media, workspaceId: n, metadata: a, onFail: () => i(!0) }) : C && U.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0", "data-testid": "workspace-file-card" },
      U.createElement("strong", { className: "text-fg" }, a.name),
      U.createElement("span", null, `${bw[u]} · ${yw(a.size)}`),
      U.createElement("span", null, "Perch does not play or render this file. Open it in Quick Look or its default app.")
    )
  );
}
function Sw(n, a = !1) {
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
const Ew = {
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
function Nw({ name: n, directory: a = !1, open: r = !1 }) {
  const { kind: s, tone: i, text: c } = Sw(n, a);
  return /* @__PURE__ */ B.jsxs("svg", { className: Ct("size-[calc(14px*var(--zoom,1))] shrink-0", i), "data-file-icon": s, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.25", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    s === "react" ? /* @__PURE__ */ B.jsxs(B.Fragment, { children: [
      /* @__PURE__ */ B.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5" }),
      /* @__PURE__ */ B.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(60 8 8)" }),
      /* @__PURE__ */ B.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(120 8 8)" }),
      /* @__PURE__ */ B.jsx("circle", { cx: "8", cy: "8", r: "1" })
    ] }) : c ? /* @__PURE__ */ B.jsx("text", { x: "8", y: "11", textAnchor: "middle", fill: "currentColor", stroke: "none", fontSize: "8", fontWeight: "600", fontFamily: "var(--font-mono)", children: c }) : /* @__PURE__ */ B.jsx("path", { d: s === "folder" && r ? "M2 5V3h4l2 2h5v2M2 7h13l-2 6H2z" : Ew[s] }),
    s === "branch" && /* @__PURE__ */ B.jsxs(B.Fragment, { children: [
      /* @__PURE__ */ B.jsx("circle", { cx: "4", cy: "3", r: "1.5" }),
      /* @__PURE__ */ B.jsx("circle", { cx: "4", cy: "13", r: "1.5" }),
      /* @__PURE__ */ B.jsx("circle", { cx: "12", cy: "3", r: "1.5" })
    ] }),
    s === "image" && /* @__PURE__ */ B.jsx("circle", { cx: "10.5", cy: "5", r: "1" })
  ] });
}
const zw = { unmodified: "", modified: "M", added: "A", deleted: "D", renamed: "R", copied: "C", typeChanged: "T", untracked: "U", ignored: "I", conflicted: "!" }, tp = (n) => typeof n == "string" ? zw[n] ?? "?" : "?", ep = (n) => typeof n == "string" ? n === "unmodified" ? "unmodified" : n === "typeChanged" ? "type changed" : n : `unknown (${n.unknown})`;
function Nh(n) {
  const a = tp(n.index), r = tp(n.worktree), s = a === "!" || r === "!", i = s ? "!" : n.staged && n.unstaged ? `${a || "?"}/${r || "?"}` : n.staged ? a : r || a, c = `Git · Index: ${ep(n.index)}; working tree: ${ep(n.worktree)}${n.originalPath ? `; from ${n.originalPath}` : ""}`, d = s || i.includes("D") ? "text-red" : i === "U" || i === "A" || i === "C" ? "text-green" : i.includes("?") || i === "I" ? "text-subtext-0" : "text-yellow";
  return { label: i, title: c, tone: d };
}
function Tw(n) {
  const a = /* @__PURE__ */ new Map();
  for (const r of n) {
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
function Cw({ decoration: n, directory: a = !1 }) {
  if (!n) return null;
  if (a && n.containsChanges) return /* @__PURE__ */ B.jsx("span", { className: Ct("ml-1 size-1 shrink-0 rounded-full", n.conflicted ? "bg-red" : "bg-yellow"), role: "img", "aria-label": n.conflicted ? "Contains Git conflicts" : "Contains Git changes", title: n.conflicted ? "Contains Git conflicts" : "Contains Git changes", "data-testid": "file-git-summary" });
  if (!n.entry) return null;
  const { label: r, title: s, tone: i } = Nh(n.entry);
  return r ? /* @__PURE__ */ B.jsx("span", { className: Ct("ml-1 shrink-0 text-[10px] tabular-nums [font-family:var(--font-mono)]", i), "aria-label": s, title: s, "data-testid": "file-git-marker", children: r }) : null;
}
const Mw = "mode-switch group ml-auto flex items-center gap-[0.4rem] bg-transparent p-[0.2rem] [border:none] [font-family:inherit]", zh = "text-[0.72rem] font-semibold tracking-[0.03em] text-overlay-1 uppercase [transition:color_0.15s_ease]", jw = `${zh} group-aria-[checked=false]:text-accent`, Aw = `${zh} group-aria-checked:text-accent`, Ow = "relative h-[1.3rem] w-[2.4rem] shrink-0 rounded-[999px] border border-overlay-0 bg-surface-1 [transition:background_0.15s_ease] group-aria-checked:border-accent group-aria-checked:bg-panel-bg", Rw = "absolute top-px left-px h-[1.1rem] w-[1.1rem] rounded-[50%] bg-fg [box-shadow:0_1px_2px_rgba(0,0,0,0.3)] [transition:transform_0.15s_ease,background_0.15s_ease] group-aria-checked:bg-accent group-aria-checked:[transform:translateX(1.1rem)]";
function Dw({
  mode: n,
  onChange: a,
  testId: r = "mode-switch",
  disabled: s = !1
}) {
  const i = n === "cli";
  return /* @__PURE__ */ B.jsxs(
    "button",
    {
      type: "button",
      className: Mw,
      "data-testid": r,
      role: "switch",
      "aria-checked": i,
      "aria-label": "Toggle UI / CLI mode",
      disabled: s,
      onClick: () => a(i ? "ui" : "cli"),
      children: [
        /* @__PURE__ */ B.jsx("span", { className: Ct("mode-switch__label mode-switch__label--ui", jw), children: "UI" }),
        /* @__PURE__ */ B.jsx("span", { className: Ct("mode-switch__track", Ow), children: /* @__PURE__ */ B.jsx("span", { className: Ct("mode-switch__thumb", Rw) }) }),
        /* @__PURE__ */ B.jsx("span", { className: Ct("mode-switch__label mode-switch__label--cli", Aw), children: "CLI" })
      ]
    }
  );
}
const Nl = function(n, a) {
  let i = n;
  const c = fr[a];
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
    })(u), g(0, 0), g(u - 7, 0), g(0, u - 7), T(), k(), G(_, x), i >= 7 && C(_), m == null && (m = K(i, c, b)), S(m, x);
  }, g = function(_, x) {
    for (let N = -1; N <= 7; N += 1)
      if (!(_ + N <= -1 || u <= _ + N))
        for (let R = -1; R <= 7; R += 1)
          x + R <= -1 || u <= x + R || (0 <= N && N <= 6 && (R == 0 || R == 6) || 0 <= R && R <= 6 && (N == 0 || N == 6) || 2 <= N && N <= 4 && 2 <= R && R <= 4 ? d[_ + N][x + R] = !0 : d[_ + N][x + R] = !1);
  }, y = function() {
    let _ = 0, x = 0;
    for (let N = 0; N < 8; N += 1) {
      h(!0, N);
      const R = ca.getLostPoint(v);
      (N == 0 || _ > R) && (_ = R, x = N);
    }
    return x;
  }, k = function() {
    for (let _ = 8; _ < u - 8; _ += 1)
      d[_][6] == null && (d[_][6] = _ % 2 == 0);
    for (let _ = 8; _ < u - 8; _ += 1)
      d[6][_] == null && (d[6][_] = _ % 2 == 0);
  }, T = function() {
    const _ = ca.getPatternPosition(i);
    for (let x = 0; x < _.length; x += 1)
      for (let N = 0; N < _.length; N += 1) {
        const R = _[x], z = _[N];
        if (d[R][z] == null)
          for (let O = -2; O <= 2; O += 1)
            for (let H = -2; H <= 2; H += 1)
              O == -2 || O == 2 || H == -2 || H == 2 || O == 0 && H == 0 ? d[R + O][z + H] = !0 : d[R + O][z + H] = !1;
      }
  }, C = function(_) {
    const x = ca.getBCHTypeNumber(i);
    for (let N = 0; N < 18; N += 1) {
      const R = !_ && (x >> N & 1) == 1;
      d[Math.floor(N / 3)][N % 3 + u - 8 - 3] = R;
    }
    for (let N = 0; N < 18; N += 1) {
      const R = !_ && (x >> N & 1) == 1;
      d[N % 3 + u - 8 - 3][Math.floor(N / 3)] = R;
    }
  }, G = function(_, x) {
    const N = c << 3 | x, R = ca.getBCHTypeInfo(N);
    for (let z = 0; z < 15; z += 1) {
      const O = !_ && (R >> z & 1) == 1;
      z < 6 ? d[z][8] = O : z < 8 ? d[z + 1][8] = O : d[u - 15 + z][8] = O;
    }
    for (let z = 0; z < 15; z += 1) {
      const O = !_ && (R >> z & 1) == 1;
      z < 8 ? d[8][u - z - 1] = O : z < 9 ? d[8][15 - z - 1 + 1] = O : d[8][15 - z - 1] = O;
    }
    d[u - 8][8] = !_;
  }, S = function(_, x) {
    let N = -1, R = u - 1, z = 7, O = 0;
    const H = ca.getMaskFunction(x);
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
  }, Z = function(_, x) {
    let N = 0, R = 0, z = 0;
    const O = new Array(x.length), H = new Array(x.length);
    for (let M = 0; M < x.length; M += 1) {
      const q = x[M].dataCount, W = x[M].totalCount - q;
      R = Math.max(R, q), z = Math.max(z, W), O[M] = new Array(q);
      for (let P = 0; P < O[M].length; P += 1)
        O[M][P] = 255 & _.getBuffer()[P + N];
      N += q;
      const X = ca.getErrorCorrectPolynomial(W), Y = xr(O[M], X.getLength() - 1).mod(X);
      H[M] = new Array(X.getLength() - 1);
      for (let P = 0; P < H[M].length; P += 1) {
        const et = P + Y.getLength() - H[M].length;
        H[M][P] = et >= 0 ? Y.getAt(et) : 0;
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
    const R = np.getRSBlocks(_, x), z = ap();
    for (let H = 0; H < N.length; H += 1) {
      const j = N[H];
      z.put(j.getMode(), 4), z.put(j.getLength(), ca.getLengthInBits(j.getMode(), _)), j.write(z);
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
    return Z(z, R);
  };
  v.addData = function(_, x) {
    x = x || "Byte";
    let N = null;
    switch (x) {
      case "Numeric":
        N = Bw(_);
        break;
      case "Alphanumeric":
        N = Hw(_);
        break;
      case "Byte":
        N = Uw(_);
        break;
      case "Kanji":
        N = qw(_);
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
        const x = np.getRSBlocks(_, c), N = ap();
        for (let z = 0; z < b.length; z++) {
          const O = b[z];
          N.put(O.getMode(), 4), N.put(O.getLength(), ca.getLengthInBits(O.getMode(), _)), O.write(N);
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
    return Kw(N, N, function(O, H) {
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
  }, $ = function(_) {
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
      return $(x);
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
    const i = Gw(n), c = function() {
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
        return function(u, m) {
          return (u + m) % 2 == 0;
        };
      case oa.PATTERN001:
        return function(u, m) {
          return u % 2 == 0;
        };
      case oa.PATTERN010:
        return function(u, m) {
          return m % 3 == 0;
        };
      case oa.PATTERN011:
        return function(u, m) {
          return (u + m) % 3 == 0;
        };
      case oa.PATTERN100:
        return function(u, m) {
          return (Math.floor(u / 2) + Math.floor(m / 3)) % 2 == 0;
        };
      case oa.PATTERN101:
        return function(u, m) {
          return u * m % 2 + u * m % 3 == 0;
        };
      case oa.PATTERN110:
        return function(u, m) {
          return (u * m % 2 + u * m % 3) % 2 == 0;
        };
      case oa.PATTERN111:
        return function(u, m) {
          return (u * m % 3 + (u + m) % 2) % 2 == 0;
        };
      default:
        throw "bad maskPattern:" + d;
    }
  }, i.getErrorCorrectPolynomial = function(d) {
    let u = xr([1], 0);
    for (let m = 0; m < d; m += 1)
      u = u.multiply(xr([1, ua.gexp(m)], 0));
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
}, np = (function() {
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
    const u = d.length / 3, m = [];
    for (let b = 0; b < u; b += 1) {
      const v = d[b * 3 + 0], h = d[b * 3 + 1], g = d[b * 3 + 2];
      for (let y = 0; y < v; y += 1)
        m.push(a(h, g));
    }
    return m;
  }, r;
})(), ap = function() {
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
}, Bw = function(n) {
  const a = we.MODE_NUMBER, r = n, s = {};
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
}, Hw = function(n) {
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
}, Uw = function(n) {
  const a = we.MODE_8BIT_BYTE, r = Nl.stringToBytes(n), s = {};
  return s.getMode = function() {
    return a;
  }, s.getLength = function(i) {
    return r.length;
  }, s.write = function(i) {
    for (let c = 0; c < r.length; c += 1)
      i.put(r[c], 8);
  }, s;
}, qw = function(n) {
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
}, Lw = function() {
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
      for (let m = 0; m < u; m += 1)
        s += "=";
    }
  }, i.toString = function() {
    return s;
  }, i;
}, Gw = function(n) {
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
}, Yw = function(n, a) {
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
    for (let S = 0; S < v; S += 1)
      y.add(String.fromCharCode(S));
    y.add(String.fromCharCode(v)), y.add(String.fromCharCode(h));
    const k = Th(), T = d(k);
    T.write(v, g);
    let C = 0, G = String.fromCharCode(i[C]);
    for (C += 1; C < i.length; ) {
      const S = String.fromCharCode(i[C]);
      C += 1, y.contains(G + S) ? G = G + S : (T.write(y.indexOf(G), g), y.size() < 4095 && (y.size() == 1 << g && (g += 1), y.add(G + S)), G = S);
    }
    return T.write(y.indexOf(G), g), T.write(h, g), T.flush(), k.toByteArray();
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
}, Kw = function(n, a, r) {
  const s = Yw(n, a);
  for (let u = 0; u < a; u += 1)
    for (let m = 0; m < n; m += 1)
      s.setPixel(m, u, r(m, u));
  const i = Th();
  s.write(i);
  const c = Lw(), d = i.toByteArray();
  for (let u = 0; u < d.length; u += 1)
    c.writeByte(d[u]);
  return c.flush(), "data:image/gif;base64," + c;
};
Nl.stringToBytes;
function Vw({ text: n }) {
  const { size: a, path: r } = U.useMemo(() => {
    const s = Nl(0, "M");
    s.addData(n), s.make();
    const i = s.getModuleCount();
    let c = "";
    for (let d = 0; d < i; d++)
      for (let u = 0; u < i; u++) s.isDark(d, u) && (c += `M${u} ${d}h1v1h-1z`);
    return { size: i, path: c };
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
const wr = U.createContext(""), Bc = (n, a) => typeof n == "string" && n.toLowerCase().includes(a);
function Qw({ title: n, description: a, children: r, testId: s, ariaLabel: i }) {
  const c = U.useContext(wr), d = c !== "" && Bc(n, c);
  return (
    // While searching, a group with no matching row (and no matching title) hides itself.
    /* @__PURE__ */ B.jsxs("section", { className: c && !d ? "mb-8 not-has-[[data-setting-row]]:hidden" : "mb-8", "data-testid": s, "aria-label": i, children: [
      n && /* @__PURE__ */ B.jsx("h3", { className: `m-0 text-[0.9rem] font-medium text-fg ${a ? "mb-1" : "mb-3"}`, children: n }),
      a && /* @__PURE__ */ B.jsx("p", { className: "m-0 mb-3 text-[0.8rem] text-subtext-0", children: a }),
      /* @__PURE__ */ B.jsx("div", { className: "rounded-ui bg-surface-0 px-4", children: /* @__PURE__ */ B.jsx(wr.Provider, { value: d ? "" : c, children: r }) })
    ] })
  );
}
const Xw = /* @__PURE__ */ new Set(["input", "select", "textarea"]), Zw = (n, a) => {
  if (!U.isValidElement(n) || typeof n.type != "string" || !Xw.has(n.type)) return n;
  const r = n.props;
  return r["aria-label"] || r["aria-labelledby"] ? n : U.cloneElement(n, { "aria-labelledby": a });
};
function Jw({ title: n, description: a, children: r, testId: s }) {
  const i = U.useContext(wr), c = U.useId();
  return i && !Bc(n, i) && !Bc(a, i) ? null : /* @__PURE__ */ B.jsxs("div", { "data-setting-row": !0, "data-testid": s, className: "flex items-center justify-between gap-6 py-[0.8rem] max-[700px]:flex-wrap max-[700px]:gap-y-2", children: [
    /* @__PURE__ */ B.jsxs("div", { className: "min-w-0 max-[700px]:flex-1 max-[700px]:basis-56", children: [
      /* @__PURE__ */ B.jsx("div", { id: c, className: "text-[0.85rem] text-fg", children: n }),
      a && /* @__PURE__ */ B.jsx("div", { className: "mt-[0.15rem] text-[0.75rem] text-subtext-0", children: a })
    ] }),
    r && /* @__PURE__ */ B.jsx("div", { className: "flex shrink-0 items-center gap-2", children: U.Children.map(r, (d) => Zw(d, c)) })
  ] });
}
function $w({ checked: n, onChange: a, testId: r, label: s, disabled: i }) {
  return /* @__PURE__ */ B.jsx(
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
const Ww = () => U.useContext(wr), Fw = {
  select: au,
  selectHost: Zx,
  input: Jx,
  inputPort: $x,
  inputWide: Wx,
  addRow: Fx,
  list: Ix,
  hostRow: tw,
  name: ew,
  addr: nw,
  muted: Qx,
  empty: Xx,
  primary: aw,
  secondary: lw,
  danger: rw,
  catalogToggle: Vx
};
//! State the host keeps for a resource rather than for one view of it (`useResourceState`, `@perch/sdk` 1.4): a
//! review's unsent commit message and comment, its pending batch and its operation id, keyed by the screen's
//! own name for the resource (`review:<workspace>:commit`). Every view and copy that names the same key shares the
//! value, and it outlives a reload or swap of the screen's code, a released hidden copy and the phone/desktop
//! layouts trading places. In memory: a page reload starts empty (durable drafts live in their own services).
const Iw = 512, yn = globalThis.__perchResources ??= /* @__PURE__ */ new Map(), gr = /* @__PURE__ */ new Map();
function Ch(n, a) {
  yn.delete(n), yn.set(n, a);
  for (const r of yn.keys()) {
    if (yn.size <= Iw) break;
    gr.get(r)?.size || yn.delete(r);
  }
}
function Pw(n, a) {
  return yn.has(n) ? yn.get(n) : a;
}
function t4(n, a, r) {
  const s = Pw(n, r), i = typeof a == "function" ? a(s) : a;
  if (!(yn.has(n) && Object.is(i, s))) {
    Ch(n, i);
    for (const c of [...gr.get(n) ?? []]) c();
  }
}
function e4(n, a) {
  if (typeof n != "string" || !n) throw new Error("useResourceState needs a non-empty key.");
  yn.has(n) || Ch(n, a);
  const r = U.useCallback((c) => {
    const d = gr.get(n) ?? /* @__PURE__ */ new Set();
    return gr.set(n, d), d.add(c), () => {
      d.delete(c), d.size || gr.delete(n);
    };
  }, [n]), s = U.useSyncExternalStore(r, () => yn.get(n)), i = U.useCallback((c) => t4(n, c, a), [n]);
  return [s, i];
}
const n4 = "[--radius:var(--radius-pane)] rounded-soft bg-surface-1/70 shadow-[0_6px_20px_rgba(0,0,0,0.3)] backdrop-blur-xl backdrop-saturate-150", a4 = "hover:bg-transparent hover:text-subtext-0 active:bg-surface-1 active:text-fg";
function l4(n, a = 48, r) {
  const s = r?.replace(/\/+$/, ""), i = s && n === s ? "~" : s && n.startsWith(`${s}/`) ? `~${n.slice(s.length)}` : n;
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
const Hc = /* @__PURE__ */ new Set(), lp = /* @__PURE__ */ new Set(), r4 = (n) => n.type.startsWith("agent.ui.") || n.generation !== void 0;
function ci(n) {
  for (const a of [...Hc])
    try {
      a(n);
    } catch (r) {
      console.error(`chat: ${r?.message ?? r}`);
    }
}
let rp = null;
function s4() {
  const n = ct().chatBroadcasts(rp);
  rp = n.seq;
  for (const a of n.messages) ci(a);
}
async function iu(n) {
  const a = await ct().chatExchange(n.sessionId ?? "", n, r4(n));
  return a && typeof a == "object" && n.requestId !== void 0 ? { ...a, requestId: n.requestId } : a;
}
const Xt = {
  send(n) {
    iu(n).then(ci, (a) => {
      n.requestId !== void 0 && ci({ type: "error", requestId: n.requestId, message: String(a?.message ?? a) });
    });
  },
  onMessage(n) {
    return Hc.add(n), () => Hc.delete(n);
  },
  // ponytail: the window's connection drops are not told here; a request the core never answers times out as the
  // web's does. Tell these listeners from `chatStore().connected` if a module needs the drop itself.
  onConnectionChange(n) {
    return lp.add(n), () => lp.delete(n);
  }
};
//! The native `store` for the web's chat modules: the parts of the web's Zustand store they read (`usePerchStore`),
//! from the window's own data (`perch.chatStore()`), plus the composer's commands (`commands.list`) asked here.
let br = {};
const fc = /* @__PURE__ */ new Set(), Uc = /* @__PURE__ */ new Set(), i4 = () => {
  for (const n of [...Uc]) n();
};
function o4(n) {
  !n || fc.has(n) || (fc.add(n), iu({ type: "commands.list", sessionId: n }).then((a) => {
    a?.type === "commands.list" && (br = { ...br, [n]: { claude: a.claude ?? [], codex: a.codex ?? [], pi: a.pi ?? [], omp: a.omp ?? [] } }, i4());
  }, () => fc.delete(n)));
}
const c4 = (n) => {
  ct().command("session.open", { id: n });
};
let Us = null;
function Mh() {
  const n = ct().chatStore();
  if (Us?.window === n && Us.commands === br) return Us.state;
  const a = {
    connected: n.connected,
    sessions: n.sessions,
    activeHostId: "local",
    workspaceProjects: n.workspaceProjects,
    serverInfo: { capabilities: n.capabilities },
    workspaceCapabilitiesByHost: n.hostCapabilities,
    sessionCommands: br,
    fetchCommands: o4,
    switchSession: c4
  };
  return Us = { window: n, commands: br, state: a }, a;
}
function u4(n) {
  Uc.add(n);
  const a = ct().subscribe(n);
  return () => {
    Uc.delete(n), a();
  };
}
function Ut(n) {
  return U.useSyncExternalStore(u4, () => n(Mh()));
}
Ut.getState = Mh;
//! The native `agentTerminals.ts`: the chat does not open a terminal of its own. It rides on the one its tab already
//! attached (`perch.chatView`: attached, who holds the input), so switching between the tab's Chat and Terminal opens,
//! releases and resizes nothing, and typing in either is one input lease (the window fills a frame's `generation`).
function d4(n) {
  return ct().chatView(n)?.controlling ? null : void 0;
}
function f4(n) {
  return U.useSyncExternalStore((a) => ct().subscribe(a), () => !ct().chatView(n)?.down);
}
function m4(n, a, r, s, i, c, d) {
  let u = !1, m = !1, b = null, v = !1, h;
  const g = new Promise((T) => {
    h = T;
  }), y = () => {
    if (u) return;
    s4();
    const T = ct().chatView(n);
    T !== b && (b = T, pi(() => {
      !m && T.live && (m = !0, i(n, T.lifecycle ?? {}, ""), h()), m && d(T.lifecycle, T.controlling, !1);
    }), T.exited && !v && ci({ type: "terminal.exit", terminalId: n }), v = T.exited);
  }, k = ct().subscribe(y);
  return y(), {
    ready: g,
    release: () => {
      u = !0, k();
    },
    takeControl: async (T = !1) => {
      const C = ct().chatView(n);
      u || C.controlling || T && C.inputElsewhere || ct().chatTakeControl(n);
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
class Xs extends Error {
  constructor(a, r = !1) {
    super(a), this.uncertain = r;
  }
}
function sp(n, a, r, s, i) {
  const c = s.filter(([d, u]) => i.get(d)?.[0] !== u).map(([d]) => d);
  if (c.length) for (const [d, u, m] of ct().chatParts(n, a, r, c)) i.set(d, [u, m]);
  if (i.size > s.length) {
    const d = new Set(s.map(([u]) => u));
    for (const u of i.keys()) d.has(u) || i.delete(u);
  }
  return s.map(([d]) => i.get(d)?.[1]).filter((d) => d !== void 0);
}
function p4(n, a, r) {
  const s = /* @__PURE__ */ new Map(), i = /* @__PURE__ */ new Map();
  let c = null, d = !1;
  const u = () => {
    if (d) return;
    const b = ct().chatFeed(n, a);
    if (!b || b.revision === c) return;
    c = b.revision;
    const v = { ...b.head, messages: sp(n, a, "messages", b.messages, s) };
    b.head.transcript && (v.transcript = { ...b.head.transcript, blocks: sp(n, a, "blocks", b.blocks, i) }), pi(() => r(v));
  }, m = ct().subscribe(u);
  return u(), () => {
    d = !0, m();
  };
}
const h4 = 15e3;
let mc = 0;
function Gn(n) {
  return mc >= 32 ? Promise.reject(new Error("Too many pending actions. Wait for the CLI to respond.")) : (mc++, new Promise((a, r) => {
    const s = setTimeout(() => r(new Xs("The CLI has not confirmed this action. Reconnect to inspect the conversation before sending again.", !0)), h4);
    iu(n).then((i) => {
      i?.type === "error" ? r(new Xs(i.message, i.code === "native_ui_delivery_unconfirmed")) : i?.sessionId !== n.sessionId || i.type === "agent.ui.snapshot" && i.providerId !== n.providerId ? r(new Error("Unexpected native CLI response")) : a(i);
    }, (i) => {
      const c = String(i?.message ?? i);
      r(new Xs(c, !c.includes("Nothing was sent")));
    }).finally(() => {
      clearTimeout(s), mc--;
    });
  }));
}
const g4 = "perch.sendWhileWorking", b4 = () => {
  try {
    return localStorage.getItem(g4) === "queue" ? "queue" : "steer";
  } catch {
    return "steer";
  }
};
let v4 = b4();
const ip = /* @__PURE__ */ new Set(), y4 = () => U.useSyncExternalStore((n) => (ip.add(n), () => {
  ip.delete(n);
}), () => v4), x4 = (n, a) => a ? n === "steer" ? "queue" : "steer" : n;
function Qt() {
  if (typeof crypto < "u" && typeof crypto.randomUUID == "function")
    return crypto.randomUUID();
  const n = new Uint8Array(16);
  crypto.getRandomValues(n), n[6] = n[6] & 15 | 64, n[8] = n[8] & 63 | 128;
  const a = Array.from(n, (r) => r.toString(16).padStart(2, "0")).join("");
  return `${a.slice(0, 8)}-${a.slice(8, 12)}-${a.slice(12, 16)}-${a.slice(16, 20)}-${a.slice(20)}`;
}
const w4 = "perch.viewerId";
let _4;
function k4() {
  try {
    return sessionStorage.getItem(w4) ?? void 0;
  } catch {
    return;
  }
}
const S4 = () => _4 ??= k4() ?? Qt(), jh = (n) => `${n}@${S4()}`;
function E4(n, a) {
  return `
${n}
`.includes(`
${a}
`) ? n : n ? `${n}
${a}` : a;
}
const Ah = "perch.nativeDrafts", N4 = 50, z4 = 168 * 36e5;
function Oh(n) {
  try {
    const a = JSON.parse(localStorage.getItem(jh(Ah)) ?? "{}");
    return !a || typeof a != "object" ? {} : Object.fromEntries(Object.entries(a).filter(([, r]) => typeof r?.text == "string" && n - r.at < z4));
  } catch {
    return {};
  }
}
function T4(n, a = Date.now()) {
  const r = Oh(a)[n];
  return { text: r?.text ?? "", ...typeof r?.operationId == "string" && r.operationId ? { operationId: r.operationId } : {} };
}
function Rh(n, a, r = Date.now(), s) {
  const i = Oh(r);
  a.trim() ? i[n] = { text: a, at: r, ...s ? { operationId: s } : {} } : delete i[n];
  const c = Object.entries(i).sort((d, u) => u[1].at - d[1].at).slice(0, N4);
  try {
    localStorage.setItem(jh(Ah), JSON.stringify(Object.fromEntries(c)));
  } catch {
  }
}
function op(n, a, r) {
  const s = n.slice(0, Math.max(0, Math.min(a, n.length))), i = s.lastIndexOf(r);
  if (i === -1) return null;
  const c = s.slice(i + r.length);
  return /\s/.test(c) || i > 0 && !/\s/.test(s[i - 1]) ? null : { start: i, query: c };
}
const C4 = 200;
function M4(n, a) {
  const r = a.toLowerCase(), s = [], i = [];
  for (const d of n) {
    const u = d.name.toLowerCase();
    r === "" || u.startsWith(r) ? s.push(d) : u.includes(r) && i.push(d);
  }
  const c = (d, u) => d.name.localeCompare(u.name);
  return s.sort(c), i.sort(c), [...s, ...i].slice(0, C4);
}
function j4(n, a, r, s) {
  const i = n.slice(0, a.start), c = n.slice(a.start + r.length + a.query.length), d = `${r}${s} `;
  return { text: `${i}${d}${c}`, caret: i.length + d.length };
}
const A4 = { claude: ["/"], codex: ["/", "$"], pi: ["/"], omp: ["/"] };
function O4(n, a, r) {
  return n !== "codex" ? !0 : a === "$" ? r === "skill" : r !== "skill";
}
function Dh(n, a, r) {
  const s = op(n, a, "@");
  let i = null;
  for (const c of A4[r] ?? []) {
    const d = op(n, a, c);
    d && (c !== "/" || d.start === 0) && (!i || d.start > i.token.start) && (i = { kind: "command", sigil: c, token: d });
  }
  return s && (!i || s.start > i.token.start) ? { kind: "file", sigil: "@", token: s } : i;
}
function R4(n) {
  return /\s/.test(n) ? `"${n}"` : n;
}
function D4(n, a, r) {
  return j4(n, a.token, a.sigil, a.kind === "file" ? R4(r) : r);
}
function B4(n, a) {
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
const H4 = 128, U4 = 64 * 1024, gl = /* @__PURE__ */ new Map(), Zs = /* @__PURE__ */ new Map(), q4 = (n, a) => JSON.stringify([n, a]), cp = (n, a) => n?.messages.filter((r) => r.role === "user" && r.text.trim() === a.trim()).length ?? 0;
function xn(n) {
  let a = gl.get(n);
  if (!a) {
    const r = T4(n);
    for (a = { draft: { text: r.text, operationId: r.operationId ?? Qt(), images: [] }, outbox: null, receipts: [], error: null }, gl.set(n, a); gl.size > H4; ) {
      const s = [...gl].find(([, i]) => !i.outbox || i.outbox.phase !== "sending")?.[0];
      if (!s || s === n) break;
      gl.delete(s);
    }
  }
  return a;
}
function on(n, a) {
  gl.set(n, { ...xn(n), ...a });
  for (const r of [...Zs.get(n) ?? []]) r();
}
function L4(n) {
  const a = U.useCallback((r) => {
    const s = Zs.get(n) ?? /* @__PURE__ */ new Set();
    return Zs.set(n, s), s.add(r), () => {
      s.delete(r), s.size || Zs.delete(n);
    };
  }, [n]);
  return U.useSyncExternalStore(a, () => xn(n));
}
function Bh(n, a, r = xn(n).draft.images) {
  if (new TextEncoder().encode(a).length > U4) return !1;
  const s = Qt();
  return on(n, { draft: { text: a, operationId: s, images: r }, error: null }), Rh(n, a, void 0, s), !0;
}
function up(n, a) {
  xn(n).draft.operationId === a && (on(n, { draft: { text: "", operationId: Qt(), images: [] } }), Rh(n, ""));
}
async function G4(n, a) {
  const { draft: r, outbox: s } = xn(n);
  if (s?.phase === "sending" || !r.text.trim() && !r.images.length) return { kind: "busy" };
  const i = B4(r.text, r.images.map((u) => u.path)), c = { operationId: r.operationId, text: i, draft: { text: r.text, images: r.images }, phase: "sending", baseline: a.baseline(i) };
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
    return up(n, r.operationId), u.command ? (d() && on(n, { outbox: null }), { kind: "command", command: r.text.trim() }) : (d() && on(n, { outbox: { ...c, phase: "delivered" } }), { kind: "sent" });
  } catch (u) {
    const m = u.message;
    return u instanceof Xs && u.uncertain ? (up(n, r.operationId), d() && on(n, { outbox: { ...c, phase: "unconfirmed" }, error: m }), { kind: "unconfirmed", error: m }) : (on(n, { ...d() ? { outbox: null } : {}, error: m }), { kind: "failed", error: m });
  }
}
function pc(n, a) {
  const { outbox: r } = xn(n);
  r && (!a || r.operationId === a) && on(n, { outbox: null });
}
function Y4(n) {
  const { outbox: a } = xn(n);
  return !a || a.phase !== "unconfirmed" ? !1 : (Bh(n, a.draft.text, a.draft.images), on(n, { outbox: null, error: null }), !0);
}
const K4 = (n) => {
  xn(n).error !== null && on(n, { error: null });
};
function V4(n, a) {
  on(n, { receipts: [...xn(n).receipts, a].slice(-20) });
}
function Q4(n, a, r) {
  const [s, i] = U.useState([]);
  return ht(() => {
    if (!r || !n || a === null) {
      i([]);
      return;
    }
    const c = Qt();
    let d = !1;
    const u = Xt.onMessage((b) => {
      d || !("requestId" in b) || b.requestId !== c || (d = !0, i(b.type === "fs.search.result" ? b.entries.filter((v) => v.kind === "file") : []));
    }), m = setTimeout(() => Xt.send({ type: "fs.search", requestId: c, workspaceId: n, query: a }), 120);
    return () => {
      d = !0, clearTimeout(m), u();
    };
  }, [n, a, r]), s;
}
const X4 = 20;
function Z4({ text: n, caret: a, sessionId: r, providerId: s, enabled: i }) {
  const c = i ? Dh(n, a, s) : null, [d, u] = U.useState(null), [m, b] = U.useState(0);
  ht(() => {
    c || u(null);
  }, [c]);
  const v = c && d !== c.token.start ? c : null, h = Ut((K) => K.sessions.find((V) => V.id === r)), g = Ut((K) => K.sessionCommands[r]), y = Ut((K) => K.fetchCommands), k = h?.hostId ?? "local", T = Ut((K) => k === "local" ? K.serverInfo?.capabilities : K.workspaceCapabilitiesByHost[k]);
  ht(() => {
    v?.kind === "command" && y(r);
  }, [v?.kind, r, y]);
  const C = v?.token.query ?? "", G = Q4(h?.workspaceId, v?.kind === "file" && C !== "" ? C : null, T?.includes("fs.search") === !0), S = U.useMemo(() => {
    if (!v) return [];
    if (v.kind === "file") return G.slice(0, X4).map((V) => ({ key: V.path, label: V.path }));
    const K = (g?.[s] ?? []).filter((V) => O4(s, v.sigil, V.kind));
    return M4(K, C).map((V) => {
      const $ = [V.argumentHint, V.description].filter(Boolean).join("  ");
      return { key: V.name, label: `${v.sigil}${V.name}`, ...$ ? { detail: $ } : {} };
    });
  }, [v, G, g, s, C]);
  return ht(() => {
    b(0);
  }, [v?.kind, C, S.length]), {
    open: v !== null && S.length > 0,
    items: S,
    active: m,
    setActive: b,
    label: v?.kind === "file" ? "Files" : "Commands",
    dismiss: () => {
      c && u(c.token.start);
    },
    move: (K) => b((V) => (V + K + S.length) % S.length),
    /** The text after picking item `index`, or null when no menu is open. */
    pick: (K) => v && S[K] ? D4(n, v, S[K].key) : null
  };
}
//! The native `gitReviewStore.ts` for the chat: only whether a workspace's Git can be asked (`useLastTurnChanges`).
function J4(n, a = Ut.getState()) {
  const r = a.sessions.find((i) => i.workspaceId === n)?.hostId ?? "local", s = r === "local" ? a.serverInfo?.capabilities : a.workspaceCapabilitiesByHost[r];
  return a.connected && s?.includes("git.status") === !0;
}
function $4(n, a, r, s) {
  const [i, c] = U.useState(null);
  return ht(() => {
    if (s || c(null), !n || !s || !J4(n)) return;
    const d = Qt();
    let u = !1;
    const m = Xt.onMessage((v) => {
      if (u || !("requestId" in v) || v.requestId !== d) return;
      if (u = !0, v.type !== "git.status.result") {
        c(null);
        return;
      }
      const h = v.lastAgentTurn ?? null;
      c(h && h.sessionId === a && (h.state ?? "complete") === "complete" && h.afterRef && h.changedPaths.length ? h : null);
    }), b = setTimeout(() => Xt.send(Hh({ type: "git.status", requestId: d, workspaceId: n, sessionId: a }, r)), 600);
    return () => {
      u = !0, clearTimeout(b), m();
    };
  }, [n, a, r, s]), i;
}
function Hh(n, a) {
  return a !== "local" ? { ...n, hostId: a } : n;
}
const W4 = 600;
function F4({ sessionId: n, providerId: a, available: r, list: s, revision: i }) {
  const [c, d] = U.useState(null), [u, m] = U.useState(!1), [b, v] = U.useState(!1), h = U.useRef(!1), g = U.useRef(null), y = U.useRef(void 0), k = `${n}:${a}`;
  ht(() => {
    v(!1);
  }, [k]), ht(() => () => window.clearTimeout(y.current), []);
  const T = U.useCallback(() => {
    if (h.current) return;
    h.current = !0, m(!0);
    const Z = s.current;
    g.current = Z ? { height: Z.scrollHeight, top: Z.scrollTop } : null, Gn({ type: "agent.ui.older", requestId: Qt(), sessionId: n, providerId: a }).then((K) => {
      K.type === "agent.ui.older.result" && ((K.outcome === "failed" || K.outcome === "unchanged") && v(!0), window.clearTimeout(y.current), y.current = window.setTimeout(() => {
        g.current = null;
      }, 3e3));
    }).catch(() => {
      v(!0), g.current = null;
    }).finally(() => {
      h.current = !1, m(!1);
    });
  }, [s, n, a]);
  fa(() => {
    const Z = g.current, K = s.current;
    !Z || !K || K.scrollHeight === Z.height || (K.scrollTop = Z.top + K.scrollHeight - Z.height, g.current = null);
  }, [i, s]);
  const G = typeof IntersectionObserver < "u" && !b, S = G && r && !u;
  return ht(() => {
    const Z = s.current;
    if (!S || !c || !Z) return;
    const K = new IntersectionObserver((V) => {
      V.at(-1)?.isIntersecting && T();
    }, { root: Z, rootMargin: `${W4}px 0px 0px 0px` });
    return K.observe(c), () => K.disconnect();
  }, [S, c, s, T, i]), { sentinelRef: d, loading: u, auto: G, loadNow: () => {
    v(!1), T();
  } };
}
function I4(n, a, r, s, i) {
  const [c, d] = U.useState([]);
  return ht(() => {
    if (!i || !r?.trim()) {
      d([]);
      return;
    }
    let u = !0;
    const m = setTimeout(() => {
      Gn({ type: "agent.ui.find", requestId: Qt(), sessionId: n, providerId: a, query: r }).then((b) => {
        u && b.type === "agent.ui.found" && d(b.blocks);
      }).catch(() => {
        u && d([]);
      });
    }, 150);
    return () => {
      u = !1, clearTimeout(m);
    };
  }, [n, a, r, s, i]), c;
}
const P4 = "inbound.v1", t2 = 5e3, e2 = 3e4, dp = { mode: "accept", held: [] }, xl = /* @__PURE__ */ new Map(), qc = /* @__PURE__ */ new Set(), wl = /* @__PURE__ */ new Map(), Uh = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look again before trying twice." };
Xt.onMessage((n) => {
  if (n.type === "inbound.state") {
    const a = n.mode === "hold" || n.mode === "refuse" ? n.mode : "accept";
    xl.get(n.requestId)?.(n.error ? null : { mode: a, held: n.held, posts: n.posts ?? [], ...n.stopped ? { stopped: !0 } : {} }), xl.delete(n.requestId);
  } else if (n.type === "inbound.changed")
    for (const a of qc) a(n.sessionId);
  else n.type === "inbound.act.result" && (wl.get(n.requestId)?.({ outcome: n.outcome, reason: n.reason, count: n.count }), wl.delete(n.requestId));
});
Xt.onConnectionChange((n) => {
  if (!n) {
    for (const [a, r] of xl)
      r(null), xl.delete(a);
    for (const [a, r] of wl)
      wl.delete(a), r(Uh);
  }
});
function n2(n) {
  const a = Qt();
  return new Promise((r) => {
    xl.set(a, r), setTimeout(() => {
      xl.delete(a) && r(null);
    }, t2);
    const s = Ut.getState().serverInfo?.capabilities?.includes("bots.v1") ?? !1;
    Xt.send({ type: "inbound.get", requestId: a, sessionId: n, ...s ? { bots: !0 } : {} });
  });
}
function a2(n) {
  const a = Qt();
  return new Promise((r) => {
    wl.set(a, r), setTimeout(() => {
      wl.delete(a) && r(Uh);
    }, e2), Xt.send({ type: "inbound.act", requestId: a, ...n });
  });
}
function l2() {
  return Ut((n) => n.serverInfo?.capabilities?.includes(P4) === !0);
}
function r2(n) {
  const a = Ut((v) => v.connected), r = Ut((v) => (v.sessions.find((h) => h.id === n)?.hostId ?? "local") === "local"), s = l2(), [i, c] = U.useState({ sessionId: n, state: dp }), d = a && r && s, u = U.useRef(!0), m = U.useRef({ asked: 0, shown: 0 });
  ht(() => (u.current = !0, () => {
    u.current = !1;
  }), []);
  const b = U.useCallback(() => {
    if (!d) return;
    const v = ++m.current.asked;
    n2(n).then((h) => {
      !u.current || !h || v < m.current.shown || (m.current.shown = v, c({ sessionId: n, state: h }));
    });
  }, [d, n]);
  return ht(() => {
    b();
  }, [b]), ht(() => {
    if (!d) return;
    const v = (h) => {
      h === n && b();
    };
    return qc.add(v), () => {
      qc.delete(v);
    };
  }, [d, n, b]), { state: d && i.sessionId === n ? i.state : dp, refresh: b };
}
const s2 = "crew.v1", i2 = 250, o2 = 5e3, c2 = 5e3, _l = /* @__PURE__ */ new Map();
Xt.onMessage((n) => {
  n.type === "crew.state" && (_l.get(n.requestId)?.(n.error ? null : n.rows), _l.delete(n.requestId));
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of _l)
    r(null), _l.delete(a);
});
function hc(n) {
  const a = Qt();
  return new Promise((r) => {
    _l.set(a, r), setTimeout(() => {
      _l.delete(a) && r(null);
    }, o2), Xt.send({ type: "crew.get", requestId: a, sessionId: n });
  });
}
const u2 = 45e3, kl = /* @__PURE__ */ new Map(), qh = { outcome: "not_confirmed", reason: "Perch did not hear back, so it cannot say what happened" };
Xt.onMessage((n) => {
  if (n.type !== "crew.act.result") return;
  const a = n, r = kl.get(a.requestId);
  if (!r) return;
  const s = { outcome: a.outcome, ...a.reason ? { reason: a.reason } : {} };
  a.done ? (kl.delete(a.requestId), r.settle(s)) : r.progress(s);
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of kl)
    kl.delete(a), r.settle(qh);
});
function d2(n, a = () => {
}) {
  const r = Qt();
  return new Promise((s) => {
    kl.set(r, { progress: a, settle: s }), setTimeout(() => {
      kl.delete(r) && s(qh);
    }, u2), Xt.send({ type: "crew.act", requestId: r, ...n });
  });
}
function f2(n, a) {
  const s = n.find((i) => i.id === a)?.parentSessionId ?? a;
  return JSON.stringify(n.filter((i) => i.id === s || i.parentSessionId === s).map((i) => [i.id, i.status, i.blocked ?? !1, i.unseen ?? !1, i.title]));
}
function m2(n) {
  const a = Ut((h) => h.connected), r = Ut((h) => (h.sessions.find((g) => g.id === n)?.hostId ?? "local") === "local"), s = Ut((h) => h.serverInfo?.capabilities?.includes(s2) === !0), i = Ut((h) => h.sessions), c = U.useMemo(() => f2(i, n), [i, n]), [d, u] = U.useState({ sessionId: n, rows: [] }), m = a && r && s, b = U.useRef(!0);
  ht(() => (b.current = !0, () => {
    b.current = !1;
  }), []);
  const v = U.useCallback(() => {
    m && hc(n).then((h) => {
      b.current && h && u({ sessionId: n, rows: h });
    });
  }, [m, n]);
  return ht(() => {
    if (!m) return;
    let h = !0, g;
    const y = setTimeout(() => {
      hc(n).then((k) => {
        !h || !k || (u({ sessionId: n, rows: k }), k.some((T) => T.branch && !T.pr) && (g = setTimeout(() => void hc(n).then((T) => {
          h && T && u({ sessionId: n, rows: T });
        }), c2)));
      });
    }, i2);
    return () => {
      h = !1, clearTimeout(y), clearTimeout(g);
    };
  }, [m, n, c]), { rows: m && d.sessionId === n ? d.rows : [], refresh: v };
}
const p2 = "suggestions.v1", h2 = 150, g2 = 5e3, b2 = 12e4, Sl = /* @__PURE__ */ new Map(), Lc = /* @__PURE__ */ new Set();
Xt.onMessage((n) => {
  if (n.type === "suggestions.state")
    Sl.get(n.requestId)?.(n.error ? null : n.cards), Sl.delete(n.requestId);
  else if (n.type === "suggestions.changed")
    for (const a of Lc) a(n.sessionId);
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of Sl)
    r(null), Sl.delete(a);
});
function v2(n) {
  const a = Qt();
  return new Promise((r) => {
    Sl.set(a, r), setTimeout(() => {
      Sl.delete(a) && r(null);
    }, g2), Xt.send({ type: "suggestions.get", requestId: a, sessionId: n });
  });
}
const El = /* @__PURE__ */ new Map(), Lh = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look at the card before trying again." };
Xt.onMessage((n) => {
  n.type === "suggestion.act.result" && (El.get(n.requestId)?.({ outcome: n.outcome, reason: n.reason, results: n.results }), El.delete(n.requestId));
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of El)
    El.delete(a), r(Lh);
});
function y2(n) {
  const a = Qt();
  return new Promise((r) => {
    El.set(a, r), setTimeout(() => {
      El.delete(a) && r(Lh);
    }, b2), Xt.send({ type: "suggestion.act", requestId: a, ...n });
  });
}
function x2(n) {
  const a = Ut((h) => h.connected), r = Ut((h) => (h.sessions.find((g) => g.id === n)?.hostId ?? "local") === "local"), s = Ut((h) => h.serverInfo?.capabilities?.includes(p2) === !0), i = Ut((h) => JSON.stringify(h.sessions.filter((g) => g.parentSessionId === n).map((g) => [g.id, g.status, g.blocked ?? !1]))), [c, d] = U.useState({ sessionId: n, cards: [] }), u = a && r && s, m = U.useRef(!0), b = U.useRef({ asked: 0, shown: 0 });
  ht(() => (m.current = !0, () => {
    m.current = !1;
  }), []);
  const v = U.useCallback(() => {
    if (!u) return;
    const h = ++b.current.asked;
    v2(n).then((g) => {
      !m.current || !g || h < b.current.shown || (b.current.shown = h, d({ sessionId: n, cards: g }));
    });
  }, [u, n]);
  return ht(() => {
    if (!u) return;
    const h = setTimeout(v, h2);
    return () => clearTimeout(h);
  }, [u, v, i]), ht(() => {
    if (!u) return;
    const h = (g) => {
      g === n && v();
    };
    return Lc.add(h), () => {
      Lc.delete(h);
    };
  }, [u, n, v]), { cards: u && c.sessionId === n ? c.cards : [], refresh: v };
}
//! The native `attachments.ts`: a file the window handed the screen (a paste, a drop or a pick, `chat_files.rs`), named
//! by the opaque `handle` the window gave it for that gesture, is staged by the window, which posts it to the core's
//! `upload` endpoint as the web does (`perch.chatUpload`), and comes back as the absolute path `chat.send`'s prompt carries.
const cr = /* @__PURE__ */ new Map();
function w2(n) {
  const [a, r] = U.useState(() => cr.get(n));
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
async function _2(n, a) {
  if (typeof a?.handle != "string") throw new Error(`${a?.name ?? "This file"} cannot be attached: the window has no copy of it.`);
  const r = await ct().chatUpload(n, a.handle);
  return { path: r.path, name: r.name || a.name, id: `${Date.now()}-${Math.random().toString(36).slice(2)}` };
}
function k2(n) {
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
async function fp(n, a) {
  const r = await n;
  if (r.type !== "agent.ui.result" || !r.accepted) throw new Error(a);
}
function S2({ sessionId: n, providerId: a, terminalProviderId: r = a, caret: s = 0, listRef: i, find: c = null }) {
  const d = Ut((st) => st.connected), u = f4(n), m = d && u, b = y4(), v = q4(n, a), h = L4(v), { text: g, images: y } = h.draft, k = h.outbox, [T, C] = U.useState(0), G = U.useRef(g);
  G.current = g;
  const S = U.useRef(y);
  S.current = y;
  const Z = U.useRef(null), K = U.useRef(null), V = Ut((st) => st.sessions.find((wt) => wt.id === n)), $ = Ut((st) => st.activeHostId), _ = V?.hostId ?? $, x = V?.workspaceId, N = V?.cwd, R = Ut((st) => V?.cwd ? st.workspaceProjects.some((vt) => vt.id === V.projectId && k2(vt)) ? "Quickchat" : V.cwd.replace(/\/+$/, "").split("/").pop() || V.cwd : ""), z = Ut((st) => _ === "local" ? st.serverInfo?.capabilities : st.workspaceCapabilitiesByHost[_]), O = z?.includes("fs.links") === !0, H = z?.includes("agent.ui.options") === !0, { rows: j, refresh: L } = m2(n), A = Ut((st) => st.serverInfo?.capabilities?.includes("crew.actions.v1") === !0), { cards: M } = x2(n), { state: q } = r2(n), W = U.useMemo(() => O && x ? { workspaceId: x, hostId: _ } : void 0, [O, x, _]), [X, E] = U.useState(null), [Y, P] = U.useState(null), [et, rt] = U.useState(!1), [ft, kt] = U.useState(!1), [Wt, bt] = U.useState(!1), [cn, un] = U.useState(!1), [Ne, ze] = U.useState(!1), Oe = U.useRef(null);
  Oe.current = X;
  const [ga, dn] = U.useState(null), Pe = ga ?? h.error, qt = U.useCallback((st) => {
    dn(st), st === null && K4(v);
  }, [v]), [zl, fn] = U.useState(null), [qa, wn] = U.useState(0), [te, ba] = U.useState(!1), va = U.useRef(null), _n = U.useRef(null), Te = () => _n.current ? d4(_n.current) : void 0;
  ht(() => {
    if (!m) {
      rt(!1);
      return;
    }
    let st = !1, wt = !1;
    E(null), qt(null), rt(!1), kt(!1), bt(!1), ba(!1);
    const vt = p4(n, a, (Zt) => {
      st || E(Zt);
    }), Gt = m4(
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
        st || (P(Zt), rt(tn));
      }
    );
    va.current = Gt;
    const En = Xt.onMessage((Zt) => {
      Zt.type === "terminal.exit" && Zt.terminalId === _n.current && !st && (ba(!0), rt(!1), E(null), qt("The CLI exited. Switch to CLI view to restart it."));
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
  }, [m, n, a, r, qa, qt]), ht(() => {
    k && k.phase !== "sending" && cp(X, k.text) > k.baseline && pc(v, k.operationId);
  }, [X, k, v]), ht(() => {
    if (k?.phase !== "delivered") return;
    const st = setTimeout(() => pc(v, k.operationId), 8e3);
    return () => clearTimeout(st);
  }, [k, v]);
  const kn = U.useCallback((st, wt = S.current) => {
    Bh(v, st, wt) && (G.current = st, S.current = wt);
  }, [v]), Re = et && !!X && !X.running && !X.blocked;
  ht(() => {
    !Re || K.current === v || (K.current = v, Z.current = null, Gn({ type: "agent.ui.draft", requestId: Qt(), sessionId: n, providerId: a }).then((st) => {
      if (st.type !== "agent.ui.drafted" || !st.text) return;
      Z.current = st.text;
      const wt = E4(G.current, st.text);
      wt !== G.current && kn(wt);
    }).catch(() => {
    }));
  }, [Re, v, n, a, kn]);
  const Yn = Z4({ text: g, caret: s, sessionId: n, providerId: a, enabled: m && et && !!X }), Cr = !!X && !X.running && X.messages.length > 0, Sn = $4(x, n, _, Cr), Mr = U.useCallback((st) => new Promise((wt, vt) => {
    if (!Sn || !x) {
      vt(new Error("No turn to compare."));
      return;
    }
    const Gt = Qt(), En = Xt.onMessage((Zt) => {
      !("requestId" in Zt) || Zt.requestId !== Gt || (En(), Zt.type === "git.diff.result" ? wt(Zt.files) : vt(new Error("This change could not be loaded.")));
    });
    Xt.send(Hh({ type: "git.diff", requestId: Gt, workspaceId: x, target: { kind: "compare", base: Sn.beforeRef, ...Sn.afterRef ? { head: Sn.afterRef } : {} }, path: st }, _));
  }), [Sn, x, _]), jr = U.useRef(null), Ar = F4({ sessionId: n, providerId: a, available: !!X?.canLoadOlder, list: i ?? jr, revision: X?.revision }), gi = I4(n, a, c, X?.revision, !!X?.transcript);
  async function Tl(st) {
    if (st.length) {
      if (_ !== "local") {
        qt("Attachments work for sessions on this computer only.");
        return;
      }
      qt(null), C((wt) => wt + st.length);
      for (const wt of st)
        try {
          const vt = await _2(n, wt);
          kn(G.current, [...S.current, { ...vt, file: wt }]);
        } catch (vt) {
          qt(vt.message);
        } finally {
          C((vt) => vt - 1);
        }
    }
  }
  async function bi() {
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
    if (wt === void 0 || ft || k?.phase === "sending" || !m || T || !G.current.trim() && !S.current.length) return;
    qt(null), fn(null);
    const vt = await G4(v, {
      sessionId: n,
      providerId: a,
      generation: wt,
      baseline: (Gt) => cp(Oe.current, Gt),
      ...Oe.current?.running ? { delivery: x4(b, st) } : {},
      ...Z.current ? { replaces: Z.current } : {}
    });
    (vt.kind === "sent" || vt.kind === "command" || vt.kind === "unconfirmed") && (Z.current = null), vt.kind === "command" && fn(vt.command);
  }
  async function vi(st) {
    const wt = Te();
    if (wt === void 0 || !m) return { ok: !1, reason: "Take control of this chat first" };
    try {
      const vt = await Gn({ type: "agent.ui.prompt", requestId: Qt(), sessionId: n, providerId: a, generation: wt, operationId: Qt(), text: st });
      return vt.type === "agent.ui.result" && vt.accepted ? { ok: !0 } : { ok: !1, reason: "The CLI did not accept the message" };
    } catch (vt) {
      return { ok: !1, reason: vt.message };
    }
  }
  async function Cl(st) {
    const wt = Oe.current?.request, vt = Te();
    if (!(!wt || vt === void 0 || cn || !m)) {
      un(!0), qt(null);
      try {
        await fp(Gn({ type: "agent.ui.answer", requestId: Qt(), sessionId: n, providerId: a, generation: vt, promptId: wt.id, key: st }), "The CLI did not accept this answer."), V4(v, { id: `${wt.id}:${Date.now()}`, title: wt.title, label: wt.options.find((Gt) => Gt.key === st)?.label ?? st });
      } catch (Gt) {
        qt(Gt.message);
      } finally {
        un(!1);
      }
    }
  }
  async function La(st, wt) {
    const vt = Te();
    if (!(vt === void 0 || Ne || !m)) {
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
    if (!(st === void 0 || Wt || !m)) {
      bt(!0), qt(null);
      try {
        await fp(Gn({ type: "agent.ui.cancel", requestId: Qt(), sessionId: n, providerId: a, generation: st }), "The CLI did not accept this action.");
      } catch (wt) {
        qt(wt.message);
      } finally {
        bt(!1);
      }
    }
  }
  const ya = { outcome: "refused", reason: "Take control of this chat first" };
  return {
    connected: m,
    controlling: et,
    exited: te,
    snapshot: X,
    error: Pe,
    setError: qt,
    inputElsewhere: !!Y?.inputOwner && !et,
    canTakeControl: !!Y && m && !ft && !te,
    takingControl: ft,
    reconnect: () => wn((st) => st + 1),
    hostId: _,
    workspaceId: x,
    folder: N ? { path: N, name: R } : null,
    fileLinks: W,
    whileWorking: b,
    draft: { text: g, images: y },
    outbox: k,
    receipts: h.receipts,
    uploading: T > 0,
    edit: kn,
    send: Or,
    attach: Tl,
    restoreUnconfirmed: () => Y4(v) ? (qt(null), !0) : !1,
    dismissOutbox: (st) => pc(v, st),
    ranCommand: zl,
    dismissRanCommand: () => fn(null),
    takeControl: bi,
    answer: Cl,
    answering: cn,
    stop: Rr,
    stopping: Wt,
    options: H ? { changing: Ne, change: La } : void 0,
    menu: { ...Yn, slashCommands: Dh("/", 1, a) !== null },
    family: {
      rows: j,
      refresh: L,
      act: A ? (st, wt, vt, Gt) => {
        const En = Te();
        return En === void 0 ? Promise.resolve(ya) : d2({ sessionId: n, childSessionId: st, action: wt, generation: En, ...vt ? { text: vt } : {} }, Gt);
      } : void 0
    },
    suggestions: {
      cards: M,
      sendHere: vi,
      act: (st, wt) => {
        const vt = Te();
        return vt === void 0 && !(q.stopped && wt.action === "dismiss") ? Promise.resolve(ya) : y2({ sessionId: n, cardId: st, ...vt === void 0 ? {} : { generation: vt }, ...wt });
      }
    },
    // Deliver and discard go under this chat's input lease, like typing in it; the mode, and a stopped bot's posts, need none.
    inbound: { state: q, act: (st) => a2({ sessionId: n, ...st, generation: Te() }) },
    lastTurn: Sn,
    loadTurnDiff: Mr,
    older: Ar,
    findHits: gi,
    openSession: (st) => Ut.getState().switchSession(st)
  };
}
const E2 = 1500;
function N2({ text: n, className: a, label: r = "Copy message", testId: s = "copy-message" }) {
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
        navigator.clipboard?.writeText(n).then(() => {
          c(!0), window.clearTimeout(d.current), d.current = window.setTimeout(() => c(!1), E2);
        }, () => {
        });
      },
      className: Ct("flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-ui bg-transparent text-subtext-0 [border:0] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg", i && "text-green", a),
      children: i ? /* @__PURE__ */ B.jsx(Ry, {}) : /* @__PURE__ */ B.jsx(Oy, {})
    }
  );
}
const Gh = "flex w-full cursor-pointer flex-col items-start gap-[0.1rem] px-[0.75rem] py-[0.35rem] text-left [border:none] [transition:background_0.1s_ease] hover:bg-surface-0", z2 = `${Gh} bg-surface-0`, T2 = `${Gh} bg-transparent`, Yh = "text-[0.82rem] [font-family:var(--font-mono)]", C2 = `${Yh} text-accent`, M2 = `${Yh} text-fg`, j2 = "text-[0.72rem] text-subtext-0";
function A2({ items: n, active: a, label: r, optionId: s, onPick: i, onHover: c }) {
  const d = U.useRef(null);
  return ht(() => {
    d.current?.scrollIntoView({ block: "nearest" });
  }, [a]), /* @__PURE__ */ B.jsx("div", { role: "listbox", "aria-label": r, "data-testid": "native-cli-menu", className: Ct("absolute inset-x-2 bottom-full z-10 mb-1 max-h-56 overflow-y-auto", zr), children: n.map((u, m) => /* @__PURE__ */ B.jsxs(
    "button",
    {
      id: s(m),
      ref: m === a ? d : void 0,
      type: "button",
      role: "option",
      "aria-selected": m === a,
      className: m === a ? z2 : T2,
      onMouseDown: (b) => {
        b.preventDefault(), i(m);
      },
      onMouseEnter: () => c(m),
      children: [
        /* @__PURE__ */ B.jsx("span", { className: m === a ? C2 : M2, children: u.label }),
        u.detail && /* @__PURE__ */ B.jsx("span", { className: j2, children: u.detail })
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
const O2 = "1.3.0", Kh = (n) => ct().subscribe?.(n) ?? (() => {
}), R2 = uw;
function D2() {
  return typeof globalThis.crypto?.randomUUID == "function" ? globalThis.crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (n) => {
    const a = Math.floor(Math.random() * 16);
    return (n === "x" ? a : a & 3 | 8).toString(16);
  });
}
const Vh = globalThis.perch?.isMac !== !1, Gc = (n) => _y(n, ct().isMac !== !1), B2 = (n) => Sy(n), H2 = ({ className: n, ...a } = {}) => Ct(Ny(a), n), oe = Ty, Qh = (n) => oi(n), Js = Cy, U2 = Nr, q2 = ph, L2 = (n) => Rc[n].color, G2 = (n, a) => ct().shortcutFor?.(n, a) ?? null, Xh = (n) => ct().shortcutLabel?.(n) ?? null, Y2 = (n, a) => {
  const r = Xh(a);
  return r ? `${n} (${r})` : n;
};
function K2(n) {
  const a = ou(), r = a?.quickchat?.path;
  return r?.startsWith("/") && (n === void 0 || n === a.hostId) ? r : void 0;
}
const Tr = (n, a) => ct().command(n, a ?? {}) !== !1, V2 = (n, a, r) => ct().startSession?.(n, a, r), Q2 = globalThis.perch?.pickFolder ? (n) => ct().pickFolder(n) : null;
function Lt(n) {
  const a = U.useRef(n);
  return a.current = n, U.useSyncExternalStore(Kh, () => a.current(ct()));
}
const ou = (n = {}) => Lt((a) => a.navigation({ showTerminals: !!n.showTerminals, sortByAttention: !!n.sortByAttention })), X2 = () => Lt((n) => n.hosts()), Z2 = () => Lt((n) => n.sessionFolders());
function J2() {
  const n = Lt((a) => a.addProject?.() ?? $2);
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
const $2 = Object.freeze({ status: "idle" }), Zh = "perch.lastAgentChoice", W2 = Object.freeze({ connected: !1, discovery: !1, state: "ready", choices: [] }), F2 = () => {
  const n = ct().storage?.getItem(Zh);
  return n === "claude" || n === "codex" ? n : "claude";
}, I2 = Object.freeze({ items: [] });
function P2() {
  const n = Lt((a) => a.notifications?.() ?? I2);
  return U.useMemo(() => ({
    items: n.items ?? [],
    open: (a) => ct().command("notification.open", { id: a }),
    dismiss: (a) => ct().command("notification.dismiss", { id: a })
  }), [n]);
}
function t_(n) {
  const a = Lt((i) => i.agentChoices?.(n) ?? W2), [r, s] = U.useState(F2);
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
function e_(n) {
  ht(() => ct().onRequest?.("add-project", n) ?? void 0, [n]);
}
function n_(n) {
  const a = n.map((r) => ({ id: r.id, parentSessionId: r.parentId, session: r }));
  return cw(a).map((r) => ({ session: r.session, nested: Dc(r, a) }));
}
function a_({ id: n, plain: a, className: r }) {
  const s = Lt((b) => b.session(n));
  if (!s) return null;
  const i = s.state ?? ow(s), c = Rc[i]?.color ?? Rc.unknown.color, d = s.provider, u = d === "claude" || d === "claude-agent-teams" || d === "omp", m = a ? Ct("agent-mark", "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full leading-none", r) : Ct("agent-status-dot", `agent-status-dot--${i}`, "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] bg-panel-bg leading-none", r);
  return U.createElement(
    "span",
    { className: m, style: a ? void 0 : { borderColor: c }, "data-provider": d ?? "unknown", title: a ? d ?? "Agent" : `${d ?? "Agent"} · ${i}`, "aria-hidden": "true" },
    U.createElement("span", { className: Ct("inline-flex text-fg", u && "rounded-full bg-[#161616]") }, U.createElement(Jh, { provider: d, size: 14 }))
  );
}
function Jh({ provider: n, size: a = 14 }) {
  const r = ct().agentIcon?.(n, a) ?? null, s = r?.markup ?? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="currentColor"/></svg>';
  return U.createElement("svg", { width: a, height: a, "aria-hidden": "true", "data-agent-icon": n ?? "unknown", "data-perch-markup": s, ...r && r.tint === !1 ? { "data-perch-image": "true" } : {} });
}
const l_ = ({ children: n }) => U.createElement(U.Fragment, null, n);
function r_(n, a) {
  const r = U.useRef(a);
  return r.current = a, ht(() => {
    const s = ct();
    if (!s.openOverlay) throw new Error(`@perch/sdk: the host draws no overlays (perch.openOverlay), so ${n} cannot open`);
    const i = {};
    for (const [d, u] of Object.entries(r.current))
      i[d] = typeof u == "function" ? (...m) => r.current[d]?.(...m) : u;
    const c = s.openOverlay(n, i);
    return () => s.closeOverlay?.(c);
  }, [n]), null;
}
const ha = (n) => function(r) {
  return r_(n, r);
}, s_ = ha("session-menu"), i_ = ha("new-session-menu"), o_ = ha("confirm");
let $h = null;
const c_ = (n) => {
  $h = n;
};
function u_(n) {
  return U.createElement($h ?? o_, n);
}
function Yc({ className: n = au, ...a }) {
  return U.createElement(Gx, { ...a, className: n });
}
let Kc = null;
const d_ = (n) => {
  Kc = n;
}, f_ = ha("folder-browser");
function m_(n) {
  return Kc ? U.createElement(Kc, { ...n, browse: (a) => ct().browse(n.hostId, a) }) : U.createElement(f_, n);
}
const p_ = ha("instructions"), h_ = ha("memory"), Wh = By, g_ = Wy;
let cu = null;
const b_ = (n) => {
  cu = n;
};
function v_(n) {
  if (cu) return U.createElement(x_, n);
  const { hostId: a, path: r, className: s } = n, i = U.useRef(null);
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
const Vc = "Perch did not answer.";
function ur(n) {
  return n ? n.type === "worktree.error" ? { error: n.message, dirty: !!n.dirty } : n.error ? { error: String(n.error) } : {} : { error: Vc };
}
function y_(n, a, r = ct()) {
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
const mp = 5 * 6e4;
function Fh(n, a, r, s = ct()) {
  const i = Date.now() + mp;
  let c = !1, d = () => {
  };
  const u = () => {
    c = !0, d(), clearTimeout(b);
  }, m = () => {
    if (!c) {
      if (Date.now() >= i) return u();
      y_(n, a, s) && (u(), s.startSession?.(n, a, r));
    }
  }, b = setTimeout(u, mp);
  d = s.subscribe?.(m) ?? (() => {
  }), m();
}
function x_({ hostId: n, path: a, className: r, worktrees: s, request: i, parentChoices: c, emptyAgent: d, ...u }) {
  const [m, b] = U.useState(s), v = (H) => !!ct().coreCan?.(H, n), h = ou(), g = `${n}:${a}`, y = U.useMemo(() => {
    if (Array.isArray(c)) return c;
    if (!v("workspace.nest")) return [];
    const H = h?.projects?.find((A) => A.hostId === n && A.repoPath === a), j = [], L = (A, M) => {
      for (const q of A ?? [])
        M && j.push({ id: q.id, name: q.name, path: q.path }), L(q.children, !0);
    };
    return L(H?.workspaces, !1), j;
  }, [c, h, n, a]), k = n === "local" && v("worktree.job"), T = u.setupSupported ?? (n === "local" && v("project.setup.v1") && !!h?.projects?.some((H) => H.hostId === n && H.repoPath === a)), C = Lt((H) => H.worktreeSetup?.(n, a) ?? null), G = u.setup !== void 0 ? u.setup : C, S = u.deleteSupported ?? v("worktree.delete"), Z = u.startFromSupported ?? v("worktree.startFrom"), K = Lt((H) => H.emptyWorkspaceAgent?.() ?? void 0), V = d ?? K ?? void 0, $ = Lt((H) => H.worktreeMenuRequest?.() ?? null), _ = $?.projectKey === g ? $.nonce : null, x = U.useMemo(() => i ?? (_ == null ? null : $), [i, _]), [N, R] = U.useState(x);
  ht(() => {
    x && R(x);
  }, [x]);
  const z = U.useRef({});
  z.current = { background: k, deleteSupported: S, setupSupported: T, projectId: h?.projects?.find((H) => H.hostId === n && H.repoPath === a)?.id };
  const O = U.useMemo(() => {
    const H = (j, L) => ct().ask(j, { hostId: n, repoPath: a, ...L });
    return {
      list: async () => {
        const j = await H("worktree.list", {});
        return j?.type === "worktree.list.result" && b({ worktrees: j.worktrees ?? [], defaultRoot: j.defaultRoot ?? "", baseRef: j.baseRef, refs: j.refs ?? [] }), ur(j);
      },
      create: async ({ branch: j, newBranch: L, path: A, extra: M, agent: q, runSetup: W, setupFolder: X }) => {
        const { background: E, setupSupported: Y } = z.current, P = {
          branch: j,
          newBranch: !!L,
          path: A ?? null,
          name: M?.name ?? null,
          startFrom: M?.startFrom ?? null,
          parentWorkspaceId: M?.parentWorkspaceId ?? null,
          ...Y && W ? { runSetup: W, setupFolder: X ?? null } : {}
        }, et = await H(E ? "worktree.job.start" : "worktree.create", P), rt = E ? "worktree.job.started" : "worktree.done";
        if (et?.type !== rt) return { error: ur(et).error ?? Vc };
        const ft = E ? et.job?.path : et.path;
        return q && ft && Fh(n, ft, q), { background: E, setup: E ? void 0 : et.setup ?? void 0 };
      },
      // Sets (null clears) the project's setup command; runs nothing.
      saveSetup: async (j, L) => {
        const { projectId: A } = z.current;
        if (!A) return { error: "This folder is not a Project here." };
        try {
          const M = await ct().ask("project.setup", { projectId: A, command: j ?? null, forAgents: !!L });
          return M?.type === "project.updated" ? {} : { error: ur(M).error ?? Vc };
        } catch (M) {
          return { error: String(M?.message ?? M) };
        }
      },
      openSession: (j) => Tr("session.open", { id: j }),
      remove: async (j, L) => {
        const A = await H("worktree.remove", { path: j, force: !!L, deleteBranch: z.current.deleteSupported });
        return { ...ur(A), preservedBranch: A?.type === "worktree.done" ? A.preservedBranch ?? void 0 : void 0 };
      },
      deleteBranch: async (j, L) => ur(await H("worktree.branch.delete", { branch: j, expectedHead: L })),
      open: (j) => ct().startSession?.(n, j, "terminal"),
      // The window forgets the request; the screen keeps it until a newer one, as clearing it would re-run (and so
      // cancel) the screen's effect that a measurement put off until the next frame (`measured`).
      takeRequest: () => ct().takeWorktreeRequest?.()
    };
  }, [n, a]);
  return U.createElement(cu, {
    hostId: n,
    cwd: a,
    projectKey: g,
    className: r,
    worktrees: m,
    background: k,
    startFromSupported: Z,
    deleteSupported: S,
    parentChoices: y,
    emptyAgent: V,
    request: N,
    actions: O,
    setupSupported: T,
    setup: G
  });
}
const w_ = (n, a) => {
  if (!ct().followPointer?.(n)) return;
  const r = a.items();
  for (const s of r) s.getBoundingClientRect();
  r[0]?.parentElement?.getBoundingClientRect(), vy(n, a);
}, __ = () => Lt((n) => n.workspaceTabs());
function k_({ visual: n, full: a }) {
  const r = a ? `${n.id}#full` : n.id;
  return ht(() => () => ct().engines?.release("chat-visual", r), [r]), U.createElement("div", { "data-perch-engine": "chat-visual", "data-perch-key": r, role: "img", "aria-label": n.title, "data-testid": "chat-visual-image", className: "size-full" });
}
let S_ = 0;
function pp({ text: n, refs: a = "", outer: r, after: s }) {
  const i = ct().markdown, c = U.useMemo(() => `chat-markdown-${++S_}`, []);
  fa(() => {
    i?.show(c, (n ?? "") + a);
  }, [c, n, a]), ht(() => () => i?.release(c), [c]);
  let { top: d, bottom: u } = wx(n);
  return s && (d = Math.max(d, 0.5)), U.createElement("div", { className: r ? "message__markdown min-w-0" : "min-w-0", "data-testid": r ? "chat-markdown" : void 0, "data-perch-engine": "chat-markdown", "data-perch-key": c, style: d || u ? { marginTop: `${d}em`, marginBottom: `${u}em` } : void 0 });
}
const hl = /* @__PURE__ */ new Map();
function E_({ lang: n, source: a }) {
  const r = `${n}:${a}`;
  return fa(() => (hl.set(r, (hl.get(r) ?? 0) + 1), () => void hl.set(r, (hl.get(r) ?? 1) - 1)), [r]), ht(() => () => {
    hl.get(r) === 0 && (hl.delete(r), ct().engines?.release("chat-diagram", r));
  }, [r]), U.createElement("div", { className: "my-2 min-w-0", "data-perch-engine": "chat-diagram", "data-perch-key": r, role: "img", "aria-label": a.slice(0, 500), "data-testid": "chat-diagram" });
}
function N_({ text: n, streaming: a = !1 }) {
  const r = !!ct().coreCan?.(lx), s = U.useMemo(() => jx(n, a, r), [n, a, r]);
  if (s.length === 1 && s[0].kind === "markdown") return U.createElement(pp, { text: s[0].text, outer: !0 });
  let i = nu;
  return U.createElement(
    "div",
    { className: "message__markdown min-w-0", "data-testid": "chat-markdown" },
    s.map((c, d) => {
      if (c.kind === "diagram") return U.createElement(E_, { key: `diagram-${d}`, lang: c.lang, source: c.source });
      if (c.kind !== "ui") return U.createElement(pp, { key: `markdown-${d}`, text: c.text, refs: c.refs, after: d > 0 });
      const u = i;
      return i = _h(c.blocks, u).left, U.createElement(Ux, { key: `ui-${d}`, blocks: c.blocks, budget: u });
    })
  );
}
let z_ = 0;
function T_({ path: n, content: a }) {
  const { source: r, truncated: s } = xx(a ?? ""), i = ct().markdown, c = U.useMemo(() => `markdown-${++z_}`, []);
  return fa(() => {
    i?.show(c, r);
  }, [c, r]), ht(() => () => i?.release(c), [c]), U.createElement(
    "div",
    { className: "min-h-0 min-w-0 flex-1 overflow-auto px-4 py-3 text-[0.8rem]", style: { display: "flex", flexDirection: "column" }, tabIndex: 0, role: "region", "aria-label": `Rendered preview of ${n}`, "data-testid": "workspace-markdown-preview" },
    s && U.createElement(
      "p",
      { role: "status", className: "mt-0 text-[0.7rem] text-yellow", "data-testid": "workspace-markdown-truncated" },
      `This document is large: only the first ${Vs.toLocaleString()} characters are rendered. Switch to Source to see all of it.`
    ),
    U.createElement(
      "div",
      { className: "message__markdown file-markdown", style: { display: "flex", flexDirection: "column", flex: "1 1 0%", minHeight: 0 } },
      U.createElement("div", { "data-perch-engine": "markdown", "data-perch-key": c, className: "min-h-0 min-w-0 flex-1" })
    )
  );
}
const C_ = ha("file-menu"), M_ = /* @__PURE__ */ new Map(), j_ = ["requestTree", "searchFiles", "openFile", "reloadFile", "requestPreview", "updateDraft", "saveFile", "overwriteFile", "setWrap"];
function A_(n, a = {}) {
  const r = Lt((g) => g.workspaceFiles(n)), s = !!a.git, i = r.git?.entries, c = U.useMemo(() => s && i?.length ? Tw(i) : M_, [i, s]), d = r.trees?.[""]?.state === "ready", { isGit: u, ready: m } = r.git ?? {};
  ht(() => {
    s && u && m && d && ct().gitReview?.(n)?.statusState !== "loading" && ct().gitDo("refreshStatus", n).catch(() => {
    });
  }, [s, u, m, d, n]);
  const b = U.useMemo(() => Object.fromEntries(j_.map((g) => [g, (...y) => (ct().filesDo(g, n, ...y), null)])), [n]), v = Lt((g) => !!g.contextBridgeAvailable?.(n)), h = U.useMemo(() => v ? (g) => {
    if (g.kind !== "editor") return ct().askAgent(n, g);
    const y = ct().workspaceFiles(n)?.documents?.[g.path];
    return ct().askAgent(n, { ...g, dirty: y?.content !== y?.savedContent });
  } : void 0, [v, n]);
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
const O_ = () => Lt((n) => n.statusLine()), R_ = () => Lt((n) => n.zoom()), D_ = () => Lt((n) => n.paneLook()), B_ = () => Lt((n) => n.keybindings?.() ?? []), H_ = Object.freeze({ usage: Object.freeze([]), updatedAt: 0, spend: null, redeemResult: null });
function U_(n) {
  const a = !!n?.keepFresh, r = Lt((i) => i.statusLine?.().connected ?? !1), s = Lt((i) => i.planUsage?.() ?? H_);
  return ht(() => {
    if (!a || !r) return;
    let i;
    const c = () => {
      ct().command("usage.get"), i = setTimeout(c, 18e4);
    };
    return c(), () => clearTimeout(i);
  }, [a, r]), s;
}
const q_ = () => ct().command("usage.get", { force: !0 }), L_ = (n) => ct().command("usage.redeemReset", { accountId: n }), G_ = () => Tr("app.zoom_reset"), Y_ = {
  focused: "bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] hover:bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] text-fg font-semibold",
  visible: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg",
  hidden: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg"
}, K_ = (n, a, r) => ct().beginTabDrag?.(n, a, r);
function V_(n) {
  ht(() => ct().onRequest?.("new-tab", n) ?? void 0, [n]);
}
const Q_ = (n) => Tr("browser.open", { workspaceId: n }), X_ = (n, a) => Tr("file.open", { workspaceId: n, path: a }), Z_ = () => null, J_ = () => null, $_ = ha("new-file"), W_ = [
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
], F_ = /* @__PURE__ */ new Set(["discardPreview", "commitPreview", "previewBatch", "sendBatch"]);
function I_(n) {
  const a = {};
  for (const r of W_)
    a[r] = (...s) => {
      const i = ct().gitDo(r, n, ...s);
      return F_.has(r) ? i.then((c) => c ?? null, () => null) : (i.catch?.((c) => console.error(`perch: ${r}: ${c?.message ?? c}`)), null);
    };
  return a;
}
function P_(n) {
  const a = Lt((s) => s.gitReview(n)), r = U.useMemo(() => I_(n), [n]);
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
function Ih(n) {
  const { workspaceId: a } = n, r = `diff:${a}:${U.useId()}`, s = ct(), i = U.useRef(null);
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
  const c = Lt((m) => m.gitReview(a)).comments ?? [], d = U.useSyncExternalStore(Kh, () => s.diff.seq(r)), u = U.useRef(n);
  return u.current = n, ht(() => {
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
  }, [d, r]), U.createElement("div", { "data-perch-engine": "diff", "data-perch-key": r, "data-testid": "git-diff", className: n.className ?? "min-h-0 flex-1" });
}
Ih.splitLayout = !0;
function tk(n) {
  return U.createElement(kw, { ...n, perch: ct() });
}
function ek(n, a) {
  const r = n.selection(a);
  if (r) return r;
  const s = n.value(a), i = s.split(`
`).length - (s.endsWith(`
`) && s.length ? 1 : 0);
  return { text: s, startLine: 1, endLine: Math.max(1, i) };
}
function nk({ onGo: n, onClose: a }) {
  const [r, s] = U.useState(""), i = (c) => {
    c?.preventDefault?.();
    const [d, u] = r.split(":").map((m) => Number.parseInt(m, 10));
    Number.isFinite(d) ? n(d, Number.isFinite(u) ? u : 1) : a();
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
    U.createElement("button", { type: "button", className: Nr, onClick: i }, "OK")
  );
}
function ak({ value: n, onChange: a, onSave: r, onCaret: s, readOnly: i, wrap: c, label: d, path: u, docKey: m, onAskAgent: b, ref: v }) {
  const h = ct().editor, g = U.useRef(null);
  g.current = { onChange: a, onSave: r, onCaret: s, onAskAgent: b };
  const [y, , k] = String(m).split("\0"), T = !!h && k !== void 0 && /^\d+$/.test(k), C = Lt((N) => T ? N.workspaceFiles(y)?.carets?.[m] ?? null : null);
  ht(() => {
    C && g.current.onCaret?.({ line: C.line, col: C.col });
  }, [C?.line, C?.col]);
  const G = U.useRef(n), [S, Z] = U.useState(null), [K, V] = U.useState(!1), $ = () => {
    if (!h || !g.current.onAskAgent) return;
    const { text: N, startLine: R, endLine: z } = ek(h, m);
    g.current.onAskAgent(N, R, z);
  };
  if (U.useImperativeHandle(v, () => ({
    openGoto: () => V(!0),
    focus: () => h?.focus(m),
    askAgent: $
  }), [m]), fa(() => {
    if (!h) return;
    h.open(m, { path: u, value: n, readonly: !!i, wrap: !!c, label: d }), G.current = n;
    const N = h.watch(m, (R) => {
      for (const z of R)
        if (z.type === "change") {
          const O = h.value(m);
          G.current = O, g.current.onChange?.(O);
        } else z.type === "caret" ? g.current.onCaret?.({ line: z.line, col: z.col }) : z.type === "save" ? g.current.onSave?.() : z.type === "goto" ? V(!0) : z.type === "contextmenu" && Z({ x: z.x, y: z.y });
    });
    return () => {
      N(), h.park(m);
    };
  }, [m]), ht(() => {
    !h || T || n === G.current || (G.current = n, h.setValue(m, n, { external: !0 }));
  }, [m, n]), ht(() => {
    h?.setReadonly(m, !!i);
  }, [m, i]), ht(() => {
    h?.setWrap(m, !!c);
  }, [m, c]), !h)
    return U.createElement("textarea", { className: "h-full min-h-0 w-full flex-1 bg-transparent font-mono text-text", "aria-label": d, value: n, readOnly: i, onChange: (N) => a?.(N.target.value) });
  const _ = (N) => () => {
    Z(null), N(), h.focus(m);
  }, x = S ? !!h.selection(m) : !1;
  return U.createElement(
    "div",
    { className: "relative flex h-full min-h-0 min-w-0 flex-1 flex-col", "aria-label": d },
    K && U.createElement(nk, {
      onGo: (N, R) => {
        V(!1), h.goTo(m, N, R), h.focus(m);
      },
      onClose: () => {
        V(!1), h.focus(m);
      }
    }),
    U.createElement("div", { "data-perch-engine": "editor", "data-perch-key": m, className: "min-h-0 min-w-0 flex-1" }),
    S && U.createElement(Kx, {
      x: S.x,
      y: S.y,
      readOnly: !!i,
      canUndo: h.canUndo(m),
      canRedo: h.canRedo(m),
      hasSelection: x,
      onClose: () => Z(null),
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
          Z(null), V(!0);
        },
        ...b ? { askAgent: () => {
          Z(null), $();
        } } : {}
      }
    })
  );
}
const lk = Object.freeze({ pages: [], shownId: null, tabCount: 0 });
function rk(n) {
  const a = Lt((r) => r.browserPages?.(n) ?? lk);
  return U.useMemo(() => {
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
function sk({ pageId: n, active: a }) {
  const r = `drawer
${n}`;
  return ht(() => {
    a && ct().command("browser.focus", { key: r });
  }, [a, r]), U.createElement("div", {
    "data-perch-engine": "browser",
    "data-perch-key": r,
    "data-testid": "browser-page",
    style: { display: "flex", flex: "1 1 0%", minHeight: 0, minWidth: 0 }
  });
}
const Tk = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  AgentIcon: Jh,
  BrowserPage: sk,
  ChatVisual: k_,
  Chevron: su,
  CloseIcon: Ay,
  CodeEditor: ak,
  ConfirmDialog: u_,
  CopyButton: N2,
  DecisionsDialog: g_,
  Dialog: Wh,
  DiffView: Ih,
  EllipsisIcon: My,
  FileAsset: tk,
  FileEntryMenu: C_,
  FileIcon: Nw,
  FolderBrowser: m_,
  GearIcon: jy,
  GitMarker: Cw,
  HostStateDot: Dy,
  InstructionsDialog: p_,
  Markdown: N_,
  MarkdownPreview: T_,
  MemoryDialog: h_,
  MenuCheckItem: iw,
  ModeSwitch: Dw,
  NewFilePrompt: $_,
  NewSessionMenu: i_,
  PageIcon: dw,
  PlusIcon: hh,
  QrCode: Vw,
  Select: Yc,
  SessionDot: a_,
  SessionMenu: s_,
  SettingRow: Jw,
  SettingsGroup: Qw,
  SettingsQuery: wr,
  SlashPopover: A2,
  Slot: l_,
  Submenu: sw,
  Switch: $w,
  TabDragLayer: J_,
  TabMenu: Z_,
  WorktreeMenu: v_,
  agentStateColor: L2,
  anchoredPopoverStyle: R2,
  assetKind: Eh,
  beginReorderDrag: w_,
  beginTabDrag: K_,
  bindHost: qx,
  buttonClass: oe,
  cn: Ct,
  drawConfirmationsInPlace: c_,
  drawFolderBrowserInPlace: d_,
  drawWorktreeInPlace: b_,
  formatPath: l4,
  ghostButton: U2,
  glassClass: n4,
  iconButton: q2,
  isMac: Vh,
  keyLabel: Gc,
  menuDividerClass: Js,
  menuItemClass: Qh,
  menuPanel: zr,
  nestSessions: n_,
  newId: D2,
  openBrowserTab: Q_,
  openFileTab: X_,
  pickFolder: Q2,
  redeemUsageReset: L_,
  refreshUsage: q_,
  resetZoom: G_,
  rowActionClass: H2,
  runCommand: Tr,
  segmentClass: B2,
  settingsClass: Fw,
  shortcutFor: G2,
  shortcutLabel: Xh,
  startPaneWhenReady: Fh,
  startSession: V2,
  tabStateClass: Y_,
  tapButtonClass: a4,
  tip: Y2,
  useAddProject: J2,
  useAddProjectRequest: e_,
  useAgentChoices: t_,
  useAttachmentPreview: w2,
  useBrowserPages: rk,
  useDismissOnOutsideClick: Sh,
  useGitReview: P_,
  useHome: K2,
  useHostSnapshot: Lt,
  useHosts: X2,
  useKeybindings: B_,
  useNativeChat: S2,
  useNavigation: ou,
  useNewTabRequest: V_,
  useNotifications: P2,
  usePaneLook: D_,
  usePlanUsage: U_,
  useResourceState: e4,
  useSessionFolders: Z2,
  useSettingsQuery: Ww,
  useStatusLine: O_,
  useWorkspaceFiles: A_,
  useWorkspaceTabs: __,
  useZoom: R_,
  version: O2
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
const uu = {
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
  uu[n] = (a, r) => a[n](r);
const Ck = Object.keys(uu);
function gc(n, a) {
  for (const [r, s] of Object.entries(a)) {
    const i = uu[r];
    if (!i) throw new Error(`the description key ${r} has no GPUI builder`);
    s != null && (n = i(n, s));
  }
  return n;
}
const Ba = (n) => ({ clientX: n?.position?.x ?? 0, clientY: n?.position?.y ?? 0, ...Ph(n) }), Ph = (n) => {
  const a = n?.modifiers ?? {};
  return { metaKey: !!a.platform, ctrlKey: !!a.control, shiftKey: !!a.shift, altKey: !!a.alt };
}, Qc = /* @__PURE__ */ new WeakSet(), $s = /* @__PURE__ */ new WeakSet(), Ws = /* @__PURE__ */ new WeakSet();
function hp(n, a, r) {
  const s = n.pressed, i = Ba(r);
  return s && s.x === i.clientX && s.y === i.clientY ? s.id : a;
}
function ik(n, a, r, s) {
  if (n.name) return n.name;
  if (!(a.size || n.hover || n.focus || n.active || n.track_hover && ui.has(n.group) || r || s)) return null;
  const i = n.meta?.attrs["data-testid"];
  return i ? `~${n.id}:${i}` : `~${n.id}`;
}
const tg = (n) => (n.children ?? []).some((a) => a.kind === "text" ? String(a.text ?? "").trim() !== "" : tg(a));
function ok(n) {
  const a = n.meta?.attrs;
  return a && (a.title || (n.meta.tag === "button" && a["aria-label"] && !tg(n) ? a["aria-label"] : "") || a["data-overflow-title"]) || "";
}
const eg = (n, a = !1) => (n.children ?? []).some((r) => r.kind === "text" ? !a || /\s/.test(String(r.text ?? "").trim()) : r.kind === "div" && r.style?.flex_direction !== "row" && r.style?.whitespace !== "nowrap" && eg(r, !0)), Xe = (n) => n.style?.display !== "hidden";
let ui = /* @__PURE__ */ new Set(), bl = null, gp = null, bp = "nearest";
const Mk = 8;
let ck = 0;
function uk(n, a, r) {
  const s = n.scrolls ?? (n.scroll ? [n.scroll] : []);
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
  c.seen = ++ck;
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
function ng(n, a) {
  for (const r of n.children ?? []) {
    if (r.kind === "text") continue;
    if (r.id === a) return [r];
    const s = ng(r, a);
    if (s.length) return [r, ...s];
  }
  return [];
}
let Xc = null;
const vp = /* @__PURE__ */ new WeakMap();
function ag(n, a = /* @__PURE__ */ new Set()) {
  let r = vp.get(n);
  if (!r) {
    r = /* @__PURE__ */ new Set();
    for (const { group: s, style: i } of n.group_hover ?? []) "display" in i && r.add(s);
    for (const s of n.children ?? []) if (s.kind !== "text") for (const i of ag(s)) r.add(i);
    vp.set(n, r);
  }
  for (const s of r) a.add(s);
  return a;
}
let vn = null;
const dk = (n, a, r, s, i, c, d) => `${+a}|${r}|${s.text_size}|${s.line_height}|${s.whitespace}|${s.text_ellipsis}|${+i}|${c ? `${c.group}|${c.color}` : ""}|${+Qc.has(n)}|${+$s.has(n)}|${+Ws.has(n)}|${d.get(n)?.flex_basis ?? ""}`, fk = 64, yp = /* @__PURE__ */ new WeakMap();
function lg(n) {
  let a = yp.get(n);
  if (a === void 0) {
    a = 1;
    for (const r of n.children ?? []) r.kind !== "text" && (a += lg(r));
    yp.set(n, a);
  }
  return a;
}
const xp = /* @__PURE__ */ new WeakMap();
function rg(n) {
  let a = xp.get(n);
  return a === void 0 && (a = n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll" || (n.children ?? []).some((r) => r.kind !== "text" && rg(r)), xp.set(n, a)), a;
}
function sg(n, a, r, s) {
  let i = mk(a.get(n), r.get(n));
  if (n.kind === "text") return i;
  for (const c of n.children ?? []) sg(c, a, r, s) || (i = !1);
  return i && s.add(n), i;
}
function mk(n, a) {
  if (n === a) return !0;
  if (!n || !a) return !1;
  const r = Object.keys(n);
  if (r.length !== Object.keys(a).length) return !1;
  for (const s of r) if (n[s] !== a[s]) return !1;
  return !0;
}
function Zc(n, a, r, s, i = !1, c = !1, d = null, u = {}, m = !1, b = /* @__PURE__ */ new Map(), v = null) {
  if (n.kind === "text") return b.get(n)?.text ?? n.text;
  const h = vn && !i && !rg(n) && !bl?.has(n.id) && lg(n) <= fk ? dk(n, c, d, u, m, v, b) : null;
  if (h !== null && vn.clean.has(n)) {
    const y = vn.from.get(n), k = y?.key === h ? a.reuse(y.id, vn.generation) : null;
    if (k)
      return vn.next.set(n, { id: k.__id, key: h }), k;
  }
  const g = pk(n, a, r, s, i, c, d, u, m, b, v);
  return h !== null && vn.next.set(n, { id: g.__id, key: h }), g;
}
function pk(n, a, r, s, i, c, d, u, m, b, v) {
  const h = Qc.has(n);
  c ||= n.style.opacity === 0 || n.style.visibility === "invisible" || n.style.display === "hidden";
  const g = c && !!n.name;
  c && (n.name || n.range_name) && (n = { ...n, range_name: void 0, also: void 0 }), n.style.text_color !== void 0 && (v = null), d = n.style.text_color ?? d;
  const y = !!n.hover?.text_color && ug(n), k = n.group ?? (y ? `~g${n.id}` : null);
  y && (v = { group: k, color: n.hover.text_color }), u = { ...u };
  for (const M of ["text_size", "line_height", "whitespace", "text_ellipsis"]) n.style[M] !== void 0 && (u[M] = n.style[M]);
  const T = new Set(n.events ?? []), C = i ? { count: 0, hits: /* @__PURE__ */ new Set(), at: null } : !c && !n.pointer_none && n.style.position === "absolute" ? Xc : null, G = C ? C.count++ : -1;
  i && (Xc = C);
  let S;
  if (n.kind === "image" && !n.markup ? (S = a.image(n.src), n.object_fit && (S = S.object_fit(n.object_fit))) : S = a.div(), n.kind === "engine" && (S = S.child(s.engine ? s.engine(n.engine, n.key) : a.div())), n.markup && n.kind === "svg" && v && v.color !== d) {
    const { group: M, color: q } = v, W = () => a.div().absolute().top(0).left(0).size_full();
    S = S.child(W().group_hover(M, (X) => X.invisible()).child(s.icon(`~icon-${n.id}`, n.markup, d))).child(W().invisible().group_hover(M, (X) => X.visible()).child(s.icon(`~icon-${n.id}-hover`, n.markup, q)));
  } else n.markup && (S = S.child(s.icon(`~icon-${n.id}`, n.markup, n.kind === "svg" ? d : "")));
  const Z = c ? "" : ok(n), K = ik(n, T, !!C, !!Z);
  if (K && (S = S.id(K)), g && S.unprobed && (S = S.unprobed()), Z && (S = S.tooltip(Z, !n.meta.attrs.title && Z === n.meta.attrs["data-overflow-title"])), n.measure && (S = S.measure(n.measure)), bl?.has(n.id) && !(n.children ?? []).some((M) => bl.has(M.id)) && (bl = null, S = S.reveal_in(gp, bp)), n.name && S.also_named) for (const M of n.also ?? []) S = S.also_named(M);
  S = gc(S, { ...n.style, ...b.get(n) });
  const V = u.whitespace !== "nowrap" && !u.text_ellipsis;
  m && V && n.style.flex_shrink !== 0 && n.style.min_w === void 0 && eg(n) && (S = S.min_w(0));
  for (const M of ["hover", "focus", "active"]) n[M] && (S = S[M]((q) => gc(q, n[M])));
  k && (S = S.group(k));
  for (const { group: M, style: q } of n.group_hover ?? []) {
    const { display: W, ...X } = q;
    Object.keys(X).length && (S = S.group_hover(M, (E) => gc(E, X)));
  }
  const $ = (n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll") && r.document ? uk(a, r, n.id) : null;
  if ($) {
    const { scroll: M } = $, q = r.document.scrollTarget;
    (q ? (n.children ?? []).filter(Xe).findIndex((E) => cg(E, q.id)) : -1) >= 0 && (r.document.scrollTarget = null, bl = new Set(ng(n, q.id).map((E) => E.id)), gp = M, bp = r.document.scrollBlock), S = S.track_scroll(M), $.ids = (n.children ?? []).filter(Xe).map((E) => E.id);
    const X = r.document.scrollTo;
    X?.id === n.id && M.set_scroll_top && (r.document.scrollTo = null, M.set_scroll_top(X.top));
  }
  const _ = n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll";
  n.style.overflow_x === "scroll" && n.meta.attrs["data-edge-fades"] !== void 0 && (S = S.edge_fades());
  const x = i && !n.pointer_none || n.blocks_pointer;
  if ((_ && $s.has(n) || x) && (S = S.on_scroll_wheel((M, q) => q.stop_propagation?.())), _ && T.has("scroll") && (n.meta.attrs["data-scroll-edges"] !== void 0 ? S = S.on_scroll_edges((M) => {
    r.dispatch(n.id, "scroll", {}), M.notify();
  }) : S = S.on_scroll_wheel((M, q) => {
    r.dispatch(n.id, "scroll", {}), q.notify();
  })), _ && n.meta.attrs["data-keep-place"] !== void 0 && (S = S.keep_place(String(n.meta.attrs["data-keep-place"]))), _ || $s.has(n)) for (const M of n.children ?? []) M.kind !== "text" && $s.add(M);
  n.kind === "input" && !n.disabled && (S = S.on_mouse_down("left", (M, q) => {
    M.bounds && r.setBounds(n.id, M.bounds), r.focus(n.id), q.notify();
  }));
  const N = n.kind === "input" ? n : n.meta?.tag === "label" ? og(n) : null;
  N && !N.disabled && /^(checkbox|radio)$/.test(N.input_type) && (S = S.on_click((M, q) => {
    q.stop_propagation?.(), r.toggle(N.id), q.notify();
  }));
  const R = ["click", "double_click", "context_menu", "mouse_down", "mouse_up"].some((M) => T.has(M));
  if (R || h) for (const M of n.children ?? []) M.kind !== "text" && Qc.add(M);
  if (R && (S = S.on_mouse_down("left", (M, q) => {
    q.stop_propagation?.(), M.bounds && r.setBounds(n.id, M.bounds);
    const W = { ...Ba(M), button: 0, buttons: 1, detail: M.click_count }, X = hp(r, n.id, M);
    r.pressed = null, r.dispatch(X, "pointerdown", { ...W, pointerType: "mouse" }), r.dispatch(X, "mousedown", W) && r.pressFocus?.(X), q.notify();
  }), S = S.on_mouse_down("right", (M, q) => {
    q.stop_propagation?.(), M.bounds && r.setBounds(n.id, M.bounds);
    const W = hp(r, n.id, M);
    r.pressed = null, r.dispatch(W, "contextmenu", { ...Ba(M), button: 2 }), q.notify();
  }), S = S.on_mouse_up("left", (M, q) => {
    q.stop_propagation?.();
    const W = { ...Ba(M), button: 0 };
    r.dispatch(n.id, "pointerup", { ...W, pointerType: "mouse" }), r.dispatch(n.id, "mouseup", W), q.notify();
  }), S = S.on_click((M, q) => {
    r.dispatch(n.id, M.click_count === 2 && T.has("double_click") ? "dblclick" : "click", { detail: M.click_count, button: 0, ...Ph(M) }), q.notify();
  })), n.blocks_pointer && !R)
    for (const M of ["left", "right"]) S = S.on_mouse_down(M, (q, W) => W.stop_propagation?.());
  else if (h && !R)
    for (const M of ["left", "right"])
      S = S.on_mouse_down(M, (q) => {
        const W = Ba(q);
        (r.pressed?.x !== W.clientX || r.pressed?.y !== W.clientY) && (r.pressed = { id: n.id, x: W.clientX, y: W.clientY });
      });
  if (T.has("drop") || Ws.has(n)) for (const M of n.children ?? []) M.kind !== "text" && Ws.add(M);
  (T.has("drop") || R && Ws.has(n)) && (S = S.on_drop((M, q) => {
    r.drop(n.id, M.paths ?? []), q.notify();
  })), T.has("mouse_move") && (S = S.on_mouse_move((M) => {
    const q = Ba(M);
    r.dispatch(n.id, "pointermove", { ...q, pointerType: "mouse" }), r.dispatch(n.id, "mousemove", q);
  }));
  const O = n.track_hover && ui.has(n.group);
  if ((O || T.has("hover")) && (S = S.on_hover((M, q) => {
    if (T.has("hover")) for (const W of M ? ["pointerenter", "mouseenter"] : ["pointerleave", "mouseleave"]) r.dispatch(n.id, W, { pointerType: "mouse" });
    O && (r.hover(n.id, M), q.notify());
  })), C && (S = S.on_mouse_down_out((M, q) => {
    const W = Ba(M), X = `${W.clientX},${W.clientY}`;
    if (C.at !== X && (C.at = X, C.hits = /* @__PURE__ */ new Set()), C.hits.add(G), C.hits.size < C.count) return;
    C.at = null;
    const E = r.targetAt?.(W.clientX, W.clientY), Y = E ? r.dispatchOutside : r.dispatch;
    Y(E ?? r.document.body.id, "pointerdown", { ...W, pointerType: "mouse" }), Y(E ?? r.document.body.id, "mousedown", W), q.notify();
  })), n.kind === "input" && !/^(checkbox|radio|range|color|file|select)$/.test(n.input_type)) {
    const M = n.value ? String(n.value) : String(n.placeholder ?? "");
    let q = a.div().whitespace_nowrap().overflow_x_hidden();
    const W = Ha(u);
    if (W && (q = q.h(W)), n.input_type === "textarea" && n.value) {
      const X = String(n.value).split(`
`);
      S = S.flex().flex_col(), X.forEach((E, Y) => {
        let P = a.div().flex_none();
        if (W && (P = P.min_h(W)), n.caret && Y === X.length - 1) {
          const et = a.div().w(1).flex_none().bg(d ?? "#ffffff").loop("opacity", { from: 1, to: 0, period: 800, easing: "linear" });
          P = P.flex().flex_row().flex_wrap();
          for (const rt of E.match(/\S+\s*|\s+/g) ?? []) P = P.child(a.div().flex_none().child(rt));
          P = P.child(W ? et.h(W) : et);
        } else E && (P = P.child(E));
        S = S.child(P);
      });
    } else {
      !n.value && d && (q = q.text_color(gk(d)));
      const X = n.input_type === "password" && n.value ? "•".repeat([...M].length) : M;
      if (n.caret) {
        const E = a.div().w(1).flex_none().bg(d ?? "#ffffff").loop("opacity", { from: 1, to: 0, period: 800, easing: "linear" });
        q = q.flex().flex_row(), q = n.value ? q.child(X).child(E) : M ? q.child(E.mr(-1)).child(M) : q.child(E.h(W ?? Math.round((u.text_size ?? 13) * 1.2))), S = S.child(q);
      } else M && (S = S.child(q.child(X)));
    }
    n.field_w && (S = S.child(a.div().w(n.field_w).h(0))), n.input_type !== "textarea" && (S = S.flex().flex_col().justify_center());
  }
  const H = u.whitespace === "nowrap" ? Ha(u) : null, j = n.style.display === "flex" && !String(n.style.flex_direction ?? "row").startsWith("col");
  let L = !n.range_name;
  const A = n.style.display === "flex" && String(n.style.flex_direction ?? "row").startsWith("col") && (n.style.h === void 0 || n.style.h === "auto") && typeof n.style.max_h == "number";
  for (const M of (n.children ?? []).filter(Xe)) {
    const q = M.style?.flex_basis;
    A && M.style.flex_grow > 0 && (q === 0 || typeof q == "string" && q.endsWith("%")) && b.set(M, { ...b.get(M), flex_basis: "auto" });
    let W = Zc(M, a, r, s, !1, c, d, u, j && M.style?.position !== "absolute", b, v);
    const X = !L && (M.kind === "text" || !M.meta), E = M.kind === "text" ? b.get(M)?.h ?? H : null, Y = M.kind === "text" ? b.get(M)?.w : void 0;
    if (X || E || Y !== void 0) {
      let P = a.div();
      X && (P = P.id(n.range_name)), X && !j && n.style.display === "flex" && (P = P[`self_${hk[u.text_align] ?? "start"}`]().max_w("100%")), E && (P = P.h(E)), Y !== void 0 && (P = P.w(Y).flex_none().whitespace_nowrap()), W = P.child(W), L ||= X;
    }
    S = S.child(W);
  }
  return S;
}
const hk = { center: "center", right: "end", end: "end" };
function gk(n) {
  const a = String(n);
  if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(a)) return n;
  const r = a.length === 9 ? Number.parseInt(a.slice(7), 16) : 255;
  return `${a.slice(0, 7)}${Math.round(r / 2).toString(16).padStart(2, "0")}`;
}
const ig = /^(?:[!-,.-~]+|\S)$/u, og = (n) => {
  for (const a of n.children ?? []) {
    if (a.kind === "input" && /^(checkbox|radio)$/.test(a.input_type)) return a;
    const r = a.kind === "text" ? null : og(a);
    if (r) return r;
  }
  return null;
}, cg = (n, a) => n.id === a || (n.children ?? []).some((r) => r.kind !== "text" && cg(r, a)), ug = (n) => !!n.markup || (n.children ?? []).some((a) => a.kind !== "text" && ug(a));
function Ha(n) {
  const a = n.line_height;
  return typeof a == "string" && a.endsWith("px") ? Number.parseFloat(a) : typeof a == "number" && typeof n.text_size == "number" ? a * n.text_size : null;
}
function jk(n, a, r, s, i = 0, c = !1) {
  const d = [n.root, ...n.overlays];
  ui = /* @__PURE__ */ new Set(), Xc = null;
  for (const y of d) ag(y, ui);
  const u = /* @__PURE__ */ new Map();
  s.measure && yk(d, s.measure, u);
  const m = i > 0 ? kk(d, i, u) : /* @__PURE__ */ new Map();
  i > 0 && s.measure && bk(d, i, s.measure, m), wk(d, m), xk(d, m);
  for (const [y, k] of u) m.set(y, { ...m.get(y), ...k });
  const b = a.reuse && a.renderGeneration ? r.retained ??= { built: /* @__PURE__ */ new Map(), overrides: /* @__PURE__ */ new Map(), generation: -1 } : null, v = new Map(m);
  b && n.root && (vn = { from: b.built, generation: b.generation, clean: /* @__PURE__ */ new Set(), next: /* @__PURE__ */ new Map() }, sg(n.root, m, b.overrides, vn.clean));
  let h;
  try {
    h = a.div().relative().size_full().child(Zc(n.root, a, r, s, !1, !1, null, {}, !1, m)), b && Object.assign(b, { built: vn?.next ?? /* @__PURE__ */ new Map(), overrides: v, generation: a.renderGeneration() ?? -1 });
  } finally {
    vn = null, bl = null;
  }
  let g = c && n.overlays.length ? a.div().relative().size_full().window_layer() : h;
  for (const y of n.overlays) g = g.child(Zc(y, a, r, s, !0, !1, null, {}, !1, m));
  return g === h ? h : h.child(g);
}
function bk(n, a, r, s) {
  (qs.scale !== a || qs.measure !== r) && (qs = { scale: a, measure: r, widths: /* @__PURE__ */ new WeakMap(), fonts: /* @__PURE__ */ new WeakMap(), keys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap() });
  const { widths: i, fonts: c, keys: d, visits: u } = qs, m = [], b = (S, Z) => s.set(S, { ...s.get(S), ...Z }), v = (S, Z) => {
    m.push(S, Z), b(S, Z);
  }, h = ["text_size", "font_weight", "font_family", "italic", "whitespace", "text_ellipsis"];
  function g(S, Z, K) {
    if (S.kind === "text") {
      if (!(Z.whitespace === "nowrap" || ig.test(S.text)) || Z.text_ellipsis || K || typeof Z.text_size != "number") return NaN;
      const O = r(S.text, { size: Z.text_size, weight: Z.font_weight ?? 400, family: Z.font_family ?? ".SystemUIFont", italic: !!Z.italic });
      return Number.isFinite(O) ? O : NaN;
    }
    if (!Xe(S) || S.kind === "input" || S.kind === "engine" || S.markup) return y(S);
    const V = `${Z.text_size}|${Z.font_weight}|${Z.font_family}|${Z.italic}|${Z.whitespace}|${Z.text_ellipsis}|${+K}`;
    if (d.get(S) === V && i.has(S)) return i.get(S);
    d.set(S, V);
    const $ = { ...Z };
    for (const z of h) S.style[z] !== void 0 && ($[z] = S.style[z]);
    $.text_ellipsis = !!S.style.text_ellipsis, c.set(S, $);
    const _ = S.style, x = (S.children ?? []).filter(sn), N = x.map((z) => g(z, $, K || !!S.tabular));
    let R = y(S);
    if (!Number.isFinite(R) && _.w === void 0) {
      const z = x.map((H, j) => N[j] + (H.kind === "text" ? 0 : dt(H.style.ml) + dt(H.style.mr)));
      let O;
      x.length ? Qe(S) ? O = x.some((H) => H.kind !== "text" && H.style.flex_grow > 0) || _.flex_wrap === "wrap" ? NaN : z.reduce((H, j) => H + j, 0) + dt(_.gap_x) * (x.length - 1) : O = Math.max(...z) : O = 0, R = O + dt(_.pl) + dt(_.pr) + dt(_.border_l) + dt(_.border_r), typeof _.min_w == "number" && (R = Math.max(R, _.min_w)), typeof _.max_w == "number" && (R = Math.min(R, _.max_w));
    }
    return i.set(S, R), R;
  }
  const y = (S) => typeof S.style?.w == "number" ? S.style.w : NaN, k = () => ({ exact: 0, laid: 0 }), T = (S, Z) => {
    if (!Number.isFinite(Z))
      return Object.assign(S, k()), NaN;
    S.exact += Z;
    const K = Math.round(S.exact * a + 1e-9) / a, V = K - S.laid;
    return S.laid = K, V;
  }, C = (S) => Qe(S) && S.style.flex_wrap !== "wrap" && (S.style.justify ?? "start") === "start";
  function G(S) {
    if (!S || S.kind === "text" || !Xe(S)) return;
    const Z = d.get(S), K = u.get(S);
    if (K && Z !== void 0 && K.key === Z) {
      for (let _ = 0; _ < K.log.length; _ += 2)
        m.push(K.log[_], K.log[_ + 1]), b(K.log[_], K.log[_ + 1]);
      return;
    }
    const V = m.length, $ = (S.children ?? []).filter(sn);
    if (C(S) && $.length > 1) {
      const _ = dt(S.style.gap_x), x = k(), N = !(_ && $.some((R) => R.kind === "text" || !Number.isFinite(dt(R.style.ml))));
      v(S, { border_l: T(x, dt(S.style.border_l)), pl: T(x, dt(S.style.pl)) }), N && _ && v(S, { gap_x: 0 }), $.forEach((R, z) => {
        const O = (z && N ? _ : 0) + (R.kind === "text" ? 0 : dt(R.style.ml));
        if (R.kind === "text")
          O && Object.assign(x, k());
        else {
          const A = T(x, O);
          Number.isFinite(A) && v(R, { ml: A });
        }
        const H = R.kind === "text" ? c.get(S) ?? {} : null, j = R.kind === "text" ? g(R, H, !!S.tabular) : i.get(R);
        if ((R.kind === "text" || !(R.style.flex_grow > 0)) && Number.isFinite(j)) {
          const A = { w: T(x, j) };
          R.kind !== "text" && typeof R.style.w != "number" && R.style.min_w === void 0 && (A.whitespace = "nowrap", A.flex_shrink = 0), v(R, A);
        } else Object.assign(x, k());
        if (R.kind !== "text") {
          const A = T(x, dt(R.style.mr));
          Number.isFinite(A) && v(R, { mr: A });
        }
      });
    }
    for (const _ of S.children ?? []) _.kind !== "text" && G(_);
    Z !== void 0 && u.set(S, { key: Z, log: m.slice(V) });
  }
  for (const S of n)
    S && (g(S, {}, !1), G(S));
}
let qs = { scale: 0, measure: null };
const vk = /(?<= +)(?=[^ ])|(?<=[\p{L}\p{N}]-)(?=[\p{L}\p{N}])/u;
function yk(n, a, r) {
  const s = ["text_size", "font_weight", "font_family", "italic", "line_height"], i = (v) => typeof v == "number" ? v : 0, c = (v, h) => h && _r(h) && !Qe(h) && v.style.position !== "absolute" && !["start", "center", "end"].includes(v.style.self) && !["start", "center", "end"].includes(h.style.items);
  Ls.measure !== a && (Ls = { measure: a, walks: /* @__PURE__ */ new WeakMap() });
  const d = [], u = (v, h) => {
    d.push(v, h), r.set(v, { ...r.get(v), ...h });
  }, m = (v, h, g, y) => {
    if (!v || v.kind === "text" || !Xe(v)) return;
    const k = `${g}|${+c(v, h)}|${y.text_size}|${y.font_weight}|${y.font_family}|${y.italic}|${y.line_height}`, T = Ls.walks.get(v);
    if (T?.key === k) {
      for (let G = 0; G < T.log.length; G += 2) u(T.log[G], T.log[G + 1]);
      return;
    }
    const C = d.length;
    b(v, h, g, y), Ls.walks.set(v, { key: k, log: d.slice(C) });
  }, b = (v, h, g, y) => {
    const k = v.style;
    let T = typeof k.w == "number" ? k.w : k.w === "100%" ? g : c(v, h) ? g - i(k.ml) - i(k.mr) : NaN;
    typeof k.max_w == "number" && (T = Math.min(T, k.max_w));
    const C = T - i(k.pl) - i(k.pr) - i(k.border_l) - i(k.border_r), G = { ...y };
    for (const Z of s) k[Z] !== void 0 && (G[Z] = k[Z]);
    const S = v.children ?? [];
    if (v.break_anywhere && Number.isFinite(C) && C > 0 && typeof G.text_size == "number" && S.length && S.every((Z) => Z.kind === "text")) {
      const Z = { size: G.text_size, weight: G.font_weight ?? 400, family: G.font_family ?? ".SystemUIFont", italic: !!G.italic }, K = (_) => a(_.trimEnd(), Z) <= C + 0.01;
      let V = 0;
      for (const _ of S) {
        const x = [];
        for (const R of _.text.split(`
`)) {
          let z = "";
          for (const O of R.split(vk)) {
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
      const $ = Ha(G);
      Number.isFinite(V) && $ && k.h === void 0 && S.length === 1 && u(v, { h: V * $ + i(k.pt) + i(k.pb) + i(k.border_t) + i(k.border_b) });
    }
    for (const Z of S) m(Z, v, Qe(v) ? NaN : C, G);
  };
  for (const v of n) m(v, null, NaN, {});
}
let Ls = { measure: null };
function xk(n, a) {
  const r = (s, i, c) => {
    if (!s || s.kind === "text" || !Xe(s)) return;
    const d = s.style, u = c?.style.display === "flex" && _r(c) && (d.w === void 0 || d.w === "auto") && !d.min_w && (d.self && d.self !== "auto" ? d.self : c.style.items ?? "stretch") !== "stretch", m = Qe(s) && (d.flex_wrap ?? "nowrap") !== "nowrap", b = d.position === "absolute" ? d.w === void 0 && (d.left === void 0 || d.right === void 0) : !m && i && typeof d.w != "number";
    if ((b || !m && u && d.position !== "absolute") && Qe(s))
      for (const h of s.children ?? []) {
        const g = h.kind === "text" ? void 0 : h.style.flex_basis;
        h.kind !== "text" && h.style.flex_grow > 0 && (g === 0 || typeof g == "string" && g.endsWith("%")) && a.set(h, { ...a.get(h), flex_basis: "auto" });
      }
    for (const h of s.children ?? []) r(h, b, s);
  };
  for (const s of n) r(s, !1, null);
}
function wk(n, a) {
  const r = a.heights ?? /* @__PURE__ */ new Map(), s = (m) => r.get(m), i = (m) => {
    const b = s(m);
    if (Number.isFinite(b)) return b;
    if (m.kind === "text" || !Xe(m)) return 0;
    const v = m.style, h = typeof v.min_h == "number" ? v.min_h : 0, g = (m.children ?? []).filter(sn), y = g.map((C) => i(C) + (C.kind === "text" ? 0 : Math.max(0, dt(C.style.mt) || 0) + Math.max(0, dt(C.style.mb) || 0))), k = g.length ? Qe(m) ? Math.max(...y) : y.reduce((C, G) => C + G, 0) + (v.display === "flex" ? (dt(v.gap_y) || 0) * (g.length - 1) : 0) : 0, T = [v.pt, v.pb, v.border_t, v.border_b].reduce((C, G) => C + (dt(G) || 0), 0);
    return Math.max(h, k + T);
  }, c = (m) => !(m.children ?? []).filter(sn).length || Qe(m) ? NaN : i({ ...m, style: { ...m.style, h: void 0, max_h: void 0, min_h: void 0 } }), d = (m, b) => {
    const v = m.style;
    if (typeof v.h == "number") return v.h;
    if (typeof v.max_h == "number") return v.max_h;
    if (!b || !_r(b) || Qe(b)) return NaN;
    const h = b.style, g = typeof h.h == "number" ? h.h : typeof h.max_h == "number" ? h.max_h : NaN, y = (b.children ?? []).filter(sn);
    let k = 0;
    for (const C of y) {
      if (C === m) continue;
      const G = s(C);
      if (!Number.isFinite(G)) return NaN;
      k += G + (C.kind === "text" ? 0 : dt(C.style.mt) + dt(C.style.mb));
    }
    const T = h.display === "flex" ? dt(h.gap_y) * Math.max(0, y.length - 1) : 0;
    return g - dt(h.pt) - dt(h.pb) - dt(h.border_t) - dt(h.border_b) - k - T - dt(v.mt) - dt(v.mb);
  }, u = (m, b) => {
    if (!(!m || m.kind === "text" || !Xe(m))) {
      if (m.scrollbar > 0 && m.style.overflow_y === "scroll") {
        const v = c(m), h = d(m, b);
        Number.isFinite(v) && Number.isFinite(h) && v > h + 0.01 && a.set(m, { ...a.get(m), pr: dt(m.style.pr) + m.scrollbar });
      }
      for (const v of m.children ?? []) u(v, m);
    }
  };
  for (const m of n) u(m, null);
}
const _k = ["text_size", "line_height", "whitespace", "text_ellipsis"], dt = (n) => n == null ? 0 : typeof n == "number" ? n : NaN, _r = (n) => n.style.display === "flex" ? n.style.flex_direction === "col" : !0, Qe = (n) => n.style.display === "flex" && (n.style.flex_direction ?? "row") === "row", sn = (n) => n.kind === "text" || Xe(n) && n.style.position !== "absolute";
function kk(n, a, r = /* @__PURE__ */ new Map()) {
  const s = [...r.values()].map((x) => x.h ?? "").join(",");
  (Gs.scale !== a || Gs.brokenKey !== s) && (Gs = { ...dg(a), brokenKey: s });
  const { heights: i, texts: c, textKeys: d, visits: u, places: m } = Gs, b = /* @__PURE__ */ new Map(), v = [], h = (x, N) => {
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
    if (x.kind === "text") return N.whitespace === "nowrap" || ig.test(x.text) ? Ha(N) ?? NaN : NaN;
    const R = `${N.text_size}|${N.line_height}|${N.whitespace}|${N.text_ellipsis}`;
    if (d.get(x) === R && i.has(x)) return i.get(x);
    let z = N;
    for (const A of _k) x.style[A] !== void 0 && x.style[A] !== z[A] && (z === N && (z = { ...N }), z[A] = x.style[A]);
    d.set(x, R), c.set(x, z);
    const O = x.style, H = (x.children ?? []).filter(sn), j = H.map((A) => k(A, z));
    let L;
    if (r.get(x)?.h !== void 0) L = r.get(x).h;
    else if (O.h !== void 0 && O.h !== "auto") L = dt(O.h);
    else if (x.kind === "engine") L = NaN;
    else if (x.kind === "input")
      L = (x.input_type === "textarea" || x.input_type === "select" ? NaN : Ha(z) ?? NaN) + dt(O.pt) + dt(O.pb) + dt(O.border_t) + dt(O.border_b), O.min_h !== void 0 && (L = Math.max(L, dt(O.min_h)));
    else {
      const A = H.map((q, W) => (q.kind === "text" ? 0 : dt(q.style.mt) + dt(q.style.mb)) + j[W]);
      let M;
      if (Qe(x)) M = O.flex_wrap === "wrap" ? NaN : O.items === "baseline" ? C(H, j, z) : Math.max(0, ...A);
      else if (_r(x)) {
        const q = H.some((X) => X.kind !== "text" && (X.style.flex_grow > 0 || X.style.flex_basis !== void 0)), W = O.display !== "flex" && H.some((X) => X.kind !== "text" && (dt(X.style.mt) || dt(X.style.mb)));
        M = q || W ? NaN : A.reduce((X, E) => X + E, 0) + (O.display === "flex" ? dt(O.gap_y) * Math.max(0, H.length - 1) : 0);
      } else M = NaN;
      L = M + dt(O.pt) + dt(O.pb) + dt(O.border_t) + dt(O.border_b), O.min_h !== void 0 && (L = Math.max(L, dt(O.min_h))), O.max_h !== void 0 && (L = Math.min(L, dt(O.max_h)));
    }
    return i.set(x, L), L;
  }
  const T = (x) => (Ha(x) - (yr + Qp) * x.text_size) / 2 + yr * x.text_size;
  function C(x, N, R) {
    let z = 0, O = 0;
    for (const [H, j] of x.entries()) {
      const L = j.kind === "text" ? R : c.get(j);
      if (!(j.kind === "text" || (j.children ?? []).filter(sn).every((W) => W.kind === "text")) || !Number.isFinite(N[H]) || typeof L.text_size != "number") return NaN;
      const M = j.kind === "text" ? {} : j.style, q = dt(M.mt) + dt(M.border_t) + dt(M.pt) + T(L);
      z = Math.max(z, q), O = Math.max(O, dt(M.mt) + N[H] + dt(M.mb) - q);
    }
    return z + O;
  }
  const G = () => ({ exact: 0, laid: 0 }), S = (x, N) => {
    if (!Number.isFinite(N))
      return Object.assign(x, G()), NaN;
    x.exact += N;
    const R = Math.round(x.exact * a + 1e-9) / a, z = R - x.laid;
    return x.laid = R, z;
  };
  function Z(x) {
    if (x.kind === "text" || !Xe(x)) return;
    const N = d.get(x), R = u.get(x);
    if (R && N !== void 0 && R.key === N) return y(R.log);
    const z = v.length;
    for (const O of (x.children ?? []).filter((H) => H.kind !== "text" && Xe(H) && H.style.position === "absolute")) Z(O);
    if (_r(x) && !Qe(x)) {
      const O = G();
      g(x, { border_t: S(O, dt(x.style.border_t)), pt: S(O, dt(x.style.pt)) }), K(x, O);
    } else for (const O of (x.children ?? []).filter(sn)) O.kind !== "text" && Z(O);
    N !== void 0 && u.set(x, { key: N, log: v.slice(z) });
  }
  function K(x, N) {
    const R = (x.children ?? []).filter(sn), z = x.style.display === "flex" ? dt(x.style.gap_y) : 0;
    if (z && R.some((O) => O.kind === "text")) {
      for (const O of R) O.kind !== "text" && Z(O);
      return !1;
    }
    return z && g(x, { gap_y: 0 }), R.forEach((O, H) => {
      if (O.kind === "text") {
        const j = k(O, c.get(x) ?? {});
        Number.isFinite(j) ? g(O, { h: S(N, j) }) : Object.assign(N, G());
        return;
      }
      if (g(O, { mt: S(N, (H ? z : 0) + dt(O.style.mt)) }), Number.isFinite(i.get(O))) $(O, N);
      else if (V(O)) {
        const j = O.style;
        g(O, { border_t: S(N, dt(j.border_t)), pt: S(N, dt(j.pt)) }), g(O, { pb: S(N, dt(j.pb)), border_b: S(N, dt(j.border_b)) });
      } else
        Z(O), Object.assign(N, G());
      g(O, { mb: S(N, dt(O.style.mb)) });
    }), !0;
  }
  function V(x) {
    const N = x.style, R = (x.children ?? []).filter(sn), z = Ha(c.get(x) ?? {});
    return x.kind === "div" && !Qe(x) && R.length > 0 && R.every((O) => O.kind === "text") && Number.isInteger(z) && [N.h, N.min_h, N.max_h].every((O) => O === void 0 || O === "auto");
  }
  function $(x, N) {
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
    for (const L of (x.children ?? []).filter((A) => A.kind !== "text" && Xe(A) && A.style.position === "absolute")) Z(L);
    const z = N.laid, O = N.exact;
    g(x, { border_t: S(N, dt(R.border_t)), pt: S(N, dt(R.pt)) });
    const H = R.h !== void 0 && R.h !== "auto" || r.get(x)?.h !== void 0, j = i.get(x) - dt(R.pt) - dt(R.pb) - dt(R.border_t) - dt(R.border_b);
    if (x.kind === "input")
      H || S(N, j);
    else if (Qe(x) || H && (R.justify ?? "start") !== "start") {
      for (const L of (x.children ?? []).filter(sn)) L.kind !== "text" && Z(L);
      H || S(N, j);
    } else !K(x, N) && !H && S(N, j);
    if (H) {
      N.exact = O + i.get(x), N.laid = Math.round(N.exact * a + 1e-9) / a, g(x, { h: N.laid - z });
      return;
    }
    g(x, { pb: S(N, dt(R.pb)), border_b: S(N, dt(R.border_b)) }), g(x, { h: N.laid - z });
  }
  for (const x of n)
    k(x, {}), Z(x);
  return Object.defineProperty(b, "heights", { value: i }), b;
}
const dg = (n) => ({ scale: n, heights: /* @__PURE__ */ new WeakMap(), texts: /* @__PURE__ */ new WeakMap(), textKeys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap(), places: /* @__PURE__ */ new WeakMap() });
let Gs = dg(0);
const Ak = { sidebar: [{ name: "sidebar-root", selector: "aside.sidebar" }, { name: "sidebar-content", selector: "aside.sidebar > div:first-child" }, { name: "host-switcher", selector: '[data-testid="host-switcher"]' }, { name: "host-chip", selector: '[data-testid="host-switcher"] > div' }, { name: "host-badge", selector: ".sidebar__env-badge" }, { name: "host-name", selector: ".sidebar__env-host" }, { name: "host-meta", selector: '[data-testid="host-switcher"] > div > div:first-child > span:nth-child(3)' }, { name: "host-line", selector: ".sidebar__env-cwd" }, { name: "host-caret", selector: '[data-testid="host-switcher"] > span[aria-hidden="true"]' }, { name: "new-session-button", selector: 'button[data-testid^="new-session-"]', key: { self: !0, attr: "data-testid", strip: "new-session-" } }, { name: "new-session-icon", selector: 'button[data-testid^="new-session-"] > svg' }, { name: "new-session-label", selector: 'button[data-testid^="new-session-"]', textRange: !0 }, { name: "new-session-shortcut", selector: 'button[data-testid^="new-session-"] > span' }, { name: "search-sessions-button", selector: 'button[data-testid="sidebar-search-sessions"]' }, { name: "search-sessions-icon", selector: 'button[data-testid="sidebar-search-sessions"] > svg' }, { name: "overview", selector: '[data-testid="workspace-overview"]' }, { name: "overview-header", selector: '[data-testid="workspace-overview-header"]' }, { name: "overview-title", selector: '[data-testid="workspace-overview-title"]' }, { name: "projects-toggle", selector: '[data-testid="workspace-projects-collapse"]' }, { name: "projects-chevron", selector: '[data-testid="workspace-projects-collapse"] > svg' }, { name: "projects-rollup", selector: '[data-testid="workspace-projects-rollup"]' }, { name: "needs-you-button", selector: '[data-testid="workspace-needs-you"]' }, { name: "organize-button", selector: '[data-testid="workspace-organize"]' }, { name: "organize-icon", selector: '[data-testid="workspace-organize"] > svg' }, { name: "add-project-button", selector: '[data-testid="workspace-add-project"]' }, { name: "add-project-icon", selector: '[data-testid="workspace-add-project"] > svg' }, { name: "add-project-label", selector: '[data-testid="workspace-add-project"]', textRange: !0 }, { name: "project-list", selector: '[data-testid="project-list"]' }, { name: "project", selector: ".workspace-project", key: { self: !0, attr: "data-testid", strip: "workspace-project-" } }, { name: "project-header", selector: ".workspace-project > div:first-child", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-toggle", selector: '[data-testid^="project-toggle-"]', key: { self: !0, attr: "data-testid", strip: "project-toggle-" } }, { name: "project-chevron", selector: '[data-testid^="project-toggle-"] > svg:not([data-testid])', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-folder-icon", selector: '[data-testid="project-folder-icon"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-name", selector: '[data-testid^="project-toggle-"] strong', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-branch", selector: '[data-testid^="project-toggle-"] > span.whitespace-nowrap', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-dirty-mark", selector: '[data-testid^="project-toggle-"] > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-rollup", selector: '[data-testid^="project-rollup-"]', key: { self: !0, attr: "data-testid", strip: "project-rollup-" } }, { name: "project-rollup-badge", selector: '[data-testid^="project-rollup-"] > span', key: { closest: '[data-testid^="project-rollup-"]', attr: "data-testid", strip: "project-rollup-" } }, { name: "project-menu-button", selector: '[data-testid^="workspace-project-menu-"]', key: { self: !0, attr: "data-testid", strip: "workspace-project-menu-" } }, { name: "project-add-button", selector: ".workspace-project > div:first-child .worktree-menu__btn", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-workspaces", selector: ".workspace-project__workspaces", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "workspace", selector: '[data-testid="workspace-tree-root"] [data-testid^="workspace-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-button", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-icon", selector: '[data-testid="workspace-tree-root"] [data-testid="workspace-checkout-icon"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-name", selector: '[data-testid="workspace-tree-root"] strong[title="Double-click to rename"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-branch", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.items-baseline > span', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-dirty-mark", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-pinned-label", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.shrink-0:not([title])', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "hidden-worktrees-button", selector: '[data-testid^="workspace-hidden-"]', key: { self: !0, attr: "data-testid", strip: "workspace-hidden-" } }, { name: "session-row", selector: 'div[class~="group/row"]', key: { find: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-button", selector: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', key: { self: !0, attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark", selector: ".agent-mark", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark-icon", selector: ".agent-mark > span > *", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-title", selector: 'button[data-testid^="workspace-session-"] > span.whitespace-nowrap', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-row-detail", selector: '[data-testid="session-row-detail"]', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-row-project", selector: '[data-testid="session-row-project"]', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-title", selector: "button[data-session] span.truncate:not([data-testid])", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-detail", selector: '[data-testid="status-row-detail"]', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-state-badge", selector: '[data-testid^="session-state-"]', key: { self: !0, attr: "data-testid", strip: "session-state-" } }, { name: "session-menu-button", selector: '[data-testid^="session-menu-button-"]', key: { self: !0, attr: "data-testid", strip: "session-menu-button-" } }, { name: "session-fold-button", selector: '[data-testid^="session-fold-"]', key: { self: !0, attr: "data-testid", strip: "session-fold-" } }, { name: "session-elbow", selector: '[data-testid^="session-elbow-"]', key: { self: !0, attr: "data-testid", strip: "session-elbow-" } }, { name: "session-rollup", selector: '[data-testid^="session-rollup-"]', key: { self: !0, attr: "data-testid", strip: "session-rollup-" } }, { name: "bots", selector: '[data-testid="workspace-bots"]' }, { name: "bots-header", selector: '[data-testid="workspace-bots"] > div:first-child' }, { name: "bots-toggle", selector: '[data-testid="workspace-bots-collapse"]' }, { name: "bots-label", selector: '[data-testid="workspace-bots-collapse"]', textRange: !0 }, { name: "bots-chevron", selector: '[data-testid="workspace-bots-collapse"] > svg' }, { name: "bots-rollup", selector: '[data-testid="workspace-bots-rollup"]' }, { name: "chats", selector: '[data-testid="workspace-chats"]' }, { name: "chats-header", selector: '[data-testid="workspace-chats"] > div:first-child' }, { name: "chats-toggle", selector: '[data-testid="workspace-chats-collapse"]' }, { name: "chats-label", selector: '[data-testid="workspace-chats-collapse"]', textRange: !0 }, { name: "chats-chevron", selector: '[data-testid="workspace-chats-collapse"] > svg' }, { name: "chats-menu-button", selector: '[data-testid="workspace-chats-menu"]' }, { name: "chats-new-button", selector: '[data-testid="workspace-chats-new"]' }, { name: "chats-new-icon", selector: '[data-testid="workspace-chats-new"] > svg' }, { name: "status-view", selector: '[data-testid="workspace-status-view"]' }, { name: "status-section", selector: '[data-testid^="status-section-"]:not([data-testid^="status-section-title-"])', key: { self: !0, attr: "data-testid", strip: "status-section-" } }, { name: "status-heading", selector: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', key: { self: !0, attr: "data-testid" } }, { name: "status-heading-dot", selector: '[data-testid^="status-section-title-"] > span:first-child, [data-testid="status-no-sessions-title"] > span:first-child', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-label", selector: '[data-testid^="status-section-title-"] > span:nth-child(2), [data-testid="status-no-sessions-title"] > span:nth-child(2)', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-count", selector: '[data-testid^="status-section-title-"] > span[aria-label], [data-testid="status-no-sessions-title"] > span[aria-label]', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-note", selector: '[data-testid^="status-section-title-"] > span.truncate, [data-testid="status-no-sessions-title"] > span.truncate', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-project", selector: 'div[data-testid^="status-project-"]', key: { self: !0, attr: "data-testid", strip: "status-project-" } }, { name: "status-project-header", selector: 'div[data-testid^="status-project-"] > div:first-child', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-icon", selector: 'div[data-testid^="status-project-"] > div:first-child > svg', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-title", selector: '[data-testid="status-project-title"]', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-empty-project", selector: '[data-testid^="status-empty-project-"]', key: { self: !0, attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-icon", selector: '[data-testid^="status-empty-project-"] > button:first-child > svg', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-title", selector: '[data-testid^="status-empty-project-"] > button > span.whitespace-nowrap', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "settings-bar", selector: "aside.sidebar > div:last-child" }, { name: "settings-gear", selector: '[data-testid="settings-gear"]' }, { name: "settings-gear-icon", selector: '[data-testid="settings-gear"] > svg' }], tabs: [{ name: "tab-strip", selector: '[data-testid="tab-bar"]' }, { name: "tab-slot", selector: "[data-tab-entry]", key: { self: !0, attr: "data-tab-entry" } }, { name: "tab-separator", selector: '[data-testid="tab-separator"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab", selector: "button.tab-bar__tab", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon", selector: 'button.tab-bar__tab > span[aria-hidden="true"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon-glyph", selector: 'button.tab-bar__tab > span[aria-hidden="true"] > *', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-label", selector: "button.tab-bar__tab span.truncate", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-dirty", selector: 'button.tab-bar__tab span[aria-label="unsaved changes"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-stack-count", selector: '[data-testid^="tab-stack-count-"]', key: { self: !0, attr: "data-testid", strip: "tab-stack-count-" } }, { name: "tab-close", selector: '[data-tab-entry] > button[aria-label^="Close"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-close-glyph", selector: '[data-tab-entry] > button[aria-label^="Close"] > svg', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-new", selector: '[data-testid="tab-new"]' }, { name: "tab-new-glyph", selector: '[data-testid="tab-new"] > svg' }], status: [{ name: "status-bar", selector: "footer.status-bar" }, { name: "status-location", selector: ".status-bar__location" }, { name: "status-dot", selector: ".status-bar__location > span:first-child" }, { name: "status-host", selector: '[data-testid="status-host"]' }, { name: "status-cwd", selector: ".status-item--cwd" }, { name: "status-branch", selector: ".status-bar__branch" }, { name: "status-branch-icon", selector: ".status-bar__branch > svg" }, { name: "status-branch-name", selector: ".status-bar__branch > span" }, { name: "status-details", selector: ".status-bar__details" }, { name: "zoom-indicator", selector: '[data-testid="zoom-indicator"]' }, { name: "status-detail", selector: ".status-bar__details > span" }, { name: "status-usage", selector: ".status-bar__usage" }, { name: "usage-summary", selector: '[data-testid="usage-summary"]' }, { name: "usage-unavailable", selector: '[data-testid="usage-summary"] > span:only-child' }, { name: "usage-account", selector: '[data-testid="usage-summary"] > span.flex' }, { name: "usage-account-name", selector: '[data-testid="usage-summary"] > span.flex > span:first-child' }, { name: "usage-window", selector: '[data-testid="usage-summary"] > span.flex > span:not(:first-child)' }, { name: "status-connection", selector: '[data-testid="status-connection"]' }, { name: "status-connection-glyph", selector: '[data-testid="status-connection"] > svg' }], navigator: [{ name: "navigator-scrim", selector: "body > div.fixed.inset-0" }, { name: "navigator-panel", selector: '[data-testid="navigator"]' }, { name: "navigator-input", selector: '[data-testid="navigator-input"]' }, { name: "navigator-chips", selector: '[data-testid="navigator"] > div:nth-child(2)' }, { name: "navigator-chip", selector: '[data-testid^="navigator-filter-"]', key: { self: !0, attr: "data-testid", strip: "navigator-filter-" } }, { name: "navigator-list", selector: '[data-testid="navigator"] > div:nth-child(3)' }, { name: "navigator-notice", selector: '[data-testid="navigator"] > div:nth-child(3) > p[role]' }, { name: "navigator-empty", selector: '[data-testid="navigator"] div.text-center' }, { name: "navigator-command", selector: '[data-testid^="navigator-command-"]', key: { self: !0, attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-title", selector: '[data-testid^="navigator-command-"] > span:first-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-detail", selector: '[data-testid^="navigator-command-"] > span:last-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-row", selector: '[data-testid^="navigator-row-"]', key: { self: !0, attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-dot", selector: '[data-testid^="navigator-row-"] > :first-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-title", selector: '[data-testid^="navigator-row-"] > span:nth-child(2)', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-detail", selector: '[data-testid^="navigator-row-"] > span:last-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-note", selector: '[data-testid="navigator"] > p:last-child' }], "pane-menu": [{ name: "pane-menu", selector: '[data-testid="pane-context-menu"]' }, { name: "pane-menu-item", selector: '[data-testid="pane-context-menu"] > button', key: { self: !0, attr: "data-testid", strip: "pane-menu-" } }, { name: "pane-menu-divider", selector: '[data-testid="pane-context-menu"] > div.h-px' }, { name: "pane-menu-rename-row", selector: '[data-testid="pane-context-menu"] > div.flex' }, { name: "pane-menu-rename-input", selector: '[data-testid="pane-menu-rename-input"]' }, { name: "pane-menu-rename-confirm", selector: '[data-testid="pane-menu-rename-confirm"]' }], confirm: [{ name: "confirm-scrim", selector: "body > div.fixed.inset-0" }, { name: "confirm-panel", selector: '[data-testid="confirm-dialog"]' }, { name: "confirm-message", selector: ".confirm-dialog__message" }, { name: "confirm-extra", selector: '[data-testid="confirm-dialog"] > :not(.confirm-dialog__message):not(div.flex)' }, { name: "confirm-buttons", selector: '[data-testid="confirm-dialog"] > div.flex' }, { name: "close-guard-stop-sub-sessions", selector: '[data-testid="close-guard-stop-sub-sessions"]' }, { name: "confirm-cancel", selector: '[data-testid="confirm-cancel"]' }, { name: "confirm-accept", selector: '[data-testid="confirm-accept"]' }], dialog: [{ name: "dialog-scrim", selector: "body > div.fixed.inset-0" }, { name: "dialog-panel", selector: '[data-testid="file-name-dialog"]' }, { name: "dialog-title", selector: '[data-testid="file-name-dialog"] > h2' }, { name: "dialog-input", selector: '[data-testid="file-name-input"]' }, { name: "dialog-hint", selector: '[data-testid="file-name-dialog"] > p:not([role])' }, { name: "dialog-error", selector: '[data-testid="file-name-dialog"] > p[role="alert"]' }, { name: "dialog-buttons", selector: '[data-testid="file-name-dialog"] > div.flex' }, { name: "dialog-cancel", selector: '[data-testid="file-name-dialog"] > div.flex > button:first-child' }, { name: "dialog-confirm", selector: '[data-testid="file-name-confirm"]' }], toast: [{ name: "toast-stack", selector: '[data-testid="toast"]' }, { name: "toast-card", selector: '[data-testid="toast"] .animate-toast-in' }, { name: "toast-open", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"])' }, { name: "toast-mark", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > :first-child' }, { name: "toast-heading", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:first-child' }, { name: "toast-detail", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:nth-child(2)' }, { name: "toast-dismiss", selector: '[data-testid^="toast-dismiss-"]' }, { name: "toast-dismiss-glyph", selector: '[data-testid^="toast-dismiss-"] > svg' }], "pane-header": [{ name: "pane-header", selector: '[data-testid^="pane-header-"]', key: { self: !0, attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid])', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon-glyph", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid]) > *', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-name", selector: '[data-testid^="pane-header-"] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state", selector: '[data-testid^="pane-header-"] > span.flex[title]', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-dot", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.rounded-full', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-word", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-controls", selector: '[data-testid^="tile-controls-"]', key: { self: !0, attr: "data-testid", strip: "tile-controls-" } }, { name: "pane-expand", selector: '[data-testid^="tile-expand-"]', key: { self: !0, attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-expand-glyph", selector: '[data-testid^="tile-expand-"] > svg', key: { closest: '[data-testid^="tile-expand-"]', attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-close", selector: '[data-testid^="tile-close-"]', key: { self: !0, attr: "data-testid", strip: "tile-close-" } }, { name: "pane-close-glyph", selector: '[data-testid^="tile-close-"] > svg', key: { closest: '[data-testid^="tile-close-"]', attr: "data-testid", strip: "tile-close-" } }, { name: "pane-corner", selector: "div.pointer-events-auto.absolute" }], "new-session": [{ name: "launcher", selector: ".new-session-popover" }, { name: "launcher-filter", selector: '[data-testid="new-tab-filter"]' }, { name: "launcher-list", selector: "#new-tab-launcher-list" }, { name: "launcher-option", selector: '[role="option"]', key: { self: !0, attr: "data-testid" } }, { name: "launcher-option-icon", selector: '[role="option"] > :first-child:not(span.flex-1):not(kbd)', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-label", selector: '[role="option"] > span.flex-1', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-key", selector: '[role="option"] > kbd', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-note", selector: ".new-session-popover p[role]" }, { name: "agent-select", selector: '[data-testid="new-session-popover-agent"]' }, { name: "agent-manage", selector: ".new-session-popover > div:first-child > button:not([data-testid])" }, { name: "project-option", selector: '[data-testid^="project-option-"]', key: { self: !0, attr: "data-testid", strip: "project-option-" } }, { name: "project-option-name", selector: '[data-testid^="project-option-"]', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" }, textRange: !0 }, { name: "project-option-path", selector: '[data-testid^="project-option-"] > span', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" } }], "tab-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }, { name: "tab-menu-rename-form", selector: '[data-testid="tab-split-menu"] > form' }, { name: "tab-menu-rename-input", selector: '[data-testid="tab-menu-rename-input"]' }, { name: "tab-menu-rename-save", selector: '[data-testid="tab-split-menu"] > form > button' }], select: [{ name: "select-field", selector: '[data-testid="select-demo"]' }, { name: "select-field-label", selector: '[data-testid="select-demo"] > span.truncate' }, { name: "select-chevron", selector: '[data-testid="select-demo"] > svg' }, { name: "select-list", selector: '[role="listbox"]' }, { name: "select-option", selector: '[role="listbox"] > [role="option"]', key: { self: !0, attr: "data-value" } }, { name: "select-option-label", selector: '[role="listbox"] > [role="option"] > span.truncate, [role="listbox"] > [role="option"] > span > span.truncate:first-child', key: { closest: '[role="option"]', attr: "data-value" } }, { name: "select-option-description", selector: '[role="listbox"] > [role="option"] > span > span.truncate:nth-child(2)', key: { closest: '[role="option"]', attr: "data-value" } }, { name: "select-option-check", selector: '[role="listbox"] > [role="option"] > span[aria-hidden]', key: { closest: '[role="option"]', attr: "data-value" } }], "keybind-help": [{ name: "keybind-help-scrim", selector: "body > div.fixed.inset-0" }, { name: "keybind-help-panel", selector: '[data-testid="keybind-help"]' }, { name: "keybind-help-header", selector: '[data-testid="keybind-help"] > div:first-child' }, { name: "keybind-help-title", selector: '[data-testid="keybind-help"] h2' }, { name: "keybind-help-close", selector: '[aria-label="Close keybind help"]' }, { name: "keybind-help-close-glyph", selector: '[aria-label="Close keybind help"] > svg' }, { name: "keybind-help-search", selector: '[data-testid="keybind-help-search"]' }, { name: "keybind-help-list", selector: '[data-testid="keybind-help"] > div:last-child' }, { name: "keybind-help-empty", selector: '[data-testid="keybind-help"] div.text-center' }, { name: "keybind-help-group", selector: '[data-testid="keybind-help"] section' }, { name: "keybind-help-group-title", selector: '[data-testid="keybind-help"] section > h3' }, { name: "keybind-help-row", selector: '[data-testid="keybind-help"] li' }, { name: "keybind-help-keys", selector: '[data-testid="keybind-help"] li > kbd' }, { name: "keybind-help-description", selector: '[data-testid="keybind-help"] li > span' }], launcher: [{ name: "launcher-scrim", selector: "body > div.fixed.inset-0" }, { name: "launcher-panel", selector: '[data-testid="new-session-dialog"]' }, { name: "launcher-title", selector: '[data-testid="new-session-dialog"] > p' }, { name: "launcher-filter", selector: '[data-testid="new-session-filter"]' }, { name: "launcher-list", selector: "#new-session-list" }, { name: "launcher-row", selector: '[data-testid^="new-session-row-"]', key: { self: !0, attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-icon", selector: '[data-testid^="new-session-row-"] > :first-child:not(span):not(kbd)', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-label", selector: '[data-testid^="new-session-row-"] > span.shrink-0', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-detail", selector: '[data-testid^="new-session-row-"] > span.ml-auto', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-key", selector: '[data-testid^="new-session-row-"] > kbd', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-note", selector: "#new-session-list > p" }], "session-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }], "tab-drag": [{ name: "tab-drag-layer", selector: '[data-testid="tab-drag-layer"]' }, { name: "tab-drag-pane", selector: '[data-testid="tab-drag-layer"] > div.bg-surface-1\\/30' }, { name: "tab-drop-zone", selector: '[data-testid="tab-drop-zone"]', key: { self: !0, attr: "data-zone" } }, { name: "tab-drop-label", selector: '[data-testid="tab-drop-zone"] > span' }, { name: "tab-drag-ghost", selector: '[data-testid="tab-drag-ghost"]' }], start: [{ name: "start-panel", selector: '[data-testid="no-session-panel"], [data-testid="cli-start-panel"]' }, { name: "start-column", selector: '[data-testid$="-panel"] > div' }, { name: "start-logo", selector: '[data-testid="no-session-panel"] img' }, { name: "start-name", selector: '[data-testid$="-panel"] h1, [data-testid="no-session-panel"] h1, [data-testid="no-session-panel"] h2' }, { name: "start-hint", selector: '[data-testid$="-panel"] p' }, { name: "start-target", selector: '[data-testid="workspace-start-target"], [data-testid="cli-start-target"]' }, { name: "start-action", selector: '[data-testid="home-add-project"], [data-testid="no-session-create"], [data-testid^="workspace-start-"]:not([data-testid="workspace-start-target"]), [data-testid^="cli-start-agent-"]', key: { self: !0, attr: "data-testid" } }, { name: "start-status", selector: '[role="status"], [role="alert"]' }, { name: "start-status-action", selector: '[role="status"] > button, [role="alert"] > button' }, { name: "start-link", selector: '[data-testid$="-panel"] button.text-subtext-0' }, { name: "start-shortcut-row", selector: '[data-testid="no-session-panel"] dl > div' }, { name: "start-shortcut-label", selector: '[data-testid="no-session-panel"] dl dt' }, { name: "start-shortcut-key", selector: '[data-testid="no-session-panel"] dl kbd' }], "folder-browser": [{ name: "folder-browser", selector: '[data-testid="dir-browser"]' }, { name: "folder-browser-mode-toggle", selector: '[data-testid="dir-browser-mode-toggle"]' }, { name: "folder-browser-up", selector: '[data-testid="dir-browser-up"]' }, { name: "folder-browser-crumbs", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1' }, { name: "folder-browser-crumb", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1 button' }, { name: "folder-browser-filter", selector: '[data-testid="dir-browser-filter"]' }, { name: "folder-browser-list", selector: '[data-testid="dir-browser"] div.overflow-y-auto' }, { name: "folder-browser-entry", selector: '[data-testid^="dir-browser-entry-"]', key: { self: !0, attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-entry-name", selector: '[data-testid^="dir-browser-entry-"] > span:first-child', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-git", selector: '[data-testid^="dir-browser-entry-"] > span:last-child:not(:first-child)', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-note", selector: '[data-testid="dir-browser"] div.overflow-y-auto > div' }, { name: "folder-browser-use", selector: '[data-testid="dir-browser-use"]' }, { name: "folder-browser-path-input", selector: '[data-testid="project-path-input"]' }], instructions: [{ name: "instructions-scrim", selector: "body > div.fixed.inset-0" }, { name: "instructions-panel", selector: '[data-testid="instructions-dialog"]' }, { name: "instructions-title", selector: '[data-testid="instructions-dialog"] > h2' }, { name: "instructions-intro", selector: '[data-testid="instructions-dialog"] > p' }, { name: "instructions-label", selector: '[data-testid="instructions-dialog"] > label > span:first-child' }, { name: "instructions-count", selector: '[data-testid="instructions-count"]' }, { name: "instructions-text", selector: '[data-testid="instructions-text"]' }, { name: "instructions-folders", selector: '[data-testid="instructions-folders"]' }, { name: "instructions-error", selector: '[data-testid="instructions-error"]' }, { name: "instructions-cancel", selector: '[data-testid="instructions-dialog"] > div.flex.justify-end > button:first-child' }, { name: "instructions-save", selector: '[data-testid="instructions-save"]' }], memory: [{ name: "memory-scrim", selector: "body > div.fixed.inset-0", key: { self: !0, attr: "data-testid" } }, { name: "memory-panel", selector: '[data-testid="memory-dialog"]' }, { name: "memory-title", selector: '[data-testid="memory-dialog"] > h2' }, { name: "memory-intro", selector: '[data-testid="memory-dialog"] > p' }, { name: "memory-caps", selector: '[data-testid="memory-caps"]' }, { name: "memory-new", selector: '[data-testid="memory-new"]' }, { name: "memory-enabled", selector: '[data-testid="memory-enabled"]' }, { name: "memory-enabled-label", selector: '[data-testid="memory-dialog"] > label.flex > span' }, { name: "memory-note", selector: '[data-testid="memory-dialog"] > span.text-subtext-0' }, { name: "memory-row", selector: '[data-testid^="memory-row-"]', key: { self: !0, attr: "data-testid", strip: "memory-row-" } }, { name: "memory-open", selector: '[data-testid^="memory-open-"]', key: { self: !0, attr: "data-testid", strip: "memory-open-" } }, { name: "memory-file-title", selector: '[data-testid^="memory-row-"] button > span:first-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-summary", selector: '[data-testid^="memory-row-"] button > span.truncate', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-meta", selector: '[data-testid^="memory-row-"] button > span:last-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-delete", selector: '[data-testid^="memory-delete-"]', key: { self: !0, attr: "data-testid", strip: "memory-delete-" } }, { name: "memory-error", selector: '[data-testid="memory-error"]' }, { name: "memory-close", selector: '[data-testid="memory-dialog"] > div.flex.justify-end > button' }, { name: "memory-file-name", selector: '[data-testid="memory-file-name"]' }, { name: "memory-name", selector: '[data-testid="memory-name"]' }, { name: "memory-count", selector: '[data-testid="memory-count"]' }, { name: "memory-text", selector: '[data-testid="memory-text"]' }, { name: "memory-conflict", selector: '[data-testid="memory-conflict"]' }, { name: "memory-reload", selector: '[data-testid="memory-reload"]' }, { name: "memory-back", selector: '[data-testid="memory-back"]' }, { name: "memory-save", selector: '[data-testid="memory-save"]' }, { name: "memory-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "memory-confirm-message", selector: ".confirm-dialog__message" }], storage: [{ name: "storage-scrim", selector: "body > div.fixed.inset-0", key: { self: !0, attr: "data-testid" } }, { name: "storage-panel", selector: '[data-testid="storage-dialog"]' }, { name: "storage-title", selector: '[data-testid="storage-dialog"] > h2' }, { name: "storage-intro", selector: '[data-testid="storage-dialog"] > p' }, { name: "storage-summary", selector: '[data-testid="storage-summary"] > span' }, { name: "storage-scan", selector: '[data-testid="storage-scan"]' }, { name: "storage-cancel", selector: '[data-testid="storage-cancel"]' }, { name: "storage-list", selector: '[data-testid="storage-list"]' }, { name: "storage-group", selector: '[data-testid^="storage-group-toggle-"]', key: { self: !0, attr: "data-testid", strip: "storage-group-toggle-" } }, { name: "storage-group-tick", selector: '[data-testid^="storage-group-tick-"]', key: { self: !0, attr: "data-testid", strip: "storage-group-tick-" } }, { name: "storage-row", selector: '[data-testid^="storage-row-"]', key: { self: !0, attr: "data-testid", strip: "storage-row-" } }, { name: "storage-tick", selector: '[data-testid^="storage-tick-"]', key: { self: !0, attr: "data-testid", strip: "storage-tick-" } }, { name: "storage-row-label", selector: '[data-testid^="storage-row-"] > span > span:first-child > span:first-child', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-row-size", selector: '[data-testid^="storage-row-"] > span > span:first-child > span:last-child', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-row-path", selector: '[data-testid^="storage-row-"] > span > span:nth-child(2) > span:first-child', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-lock", selector: '[data-testid^="storage-lock-"]', key: { self: !0, attr: "data-testid", strip: "storage-lock-" } }, { name: "storage-warning", selector: '[data-testid^="storage-warning-"]', key: { self: !0, attr: "data-testid", strip: "storage-warning-" } }, { name: "storage-row-error", selector: '[data-testid^="storage-row-"] [role="alert"]', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-freed", selector: '[data-testid="storage-freed"]' }, { name: "storage-not-scanned", selector: '[data-testid="storage-not-scanned"]' }, { name: "storage-permissions", selector: '[data-testid="storage-permissions"]' }, { name: "storage-close", selector: '[data-testid="storage-dialog"] > div.flex.justify-end > button:first-child' }, { name: "storage-delete", selector: '[data-testid="storage-delete"]' }, { name: "storage-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "storage-confirm-message", selector: ".confirm-dialog__message" }, { name: "storage-confirm-paths", selector: '[data-testid="storage-confirm-paths"]' }, { name: "storage-confirm-warning", selector: '[data-testid^="storage-confirm-warning-"]', key: { self: !0, attr: "data-testid", strip: "storage-confirm-warning-" } }], worktree: [{ name: "worktree-plus", selector: '[data-testid^="worktree-menu-"]' }, { name: "worktree-popover", selector: '[role="dialog"][aria-label="Git worktrees"]' }, { name: "worktree-heading", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:first-child' }, { name: "worktree-project", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:last-child' }, { name: "worktree-list", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto' }, { name: "worktree-note", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto > div:not(.worktree-menu__entry)' }, { name: "worktree-entry", selector: '[data-testid^="worktree-entry-"]', key: { self: !0, attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-branch", selector: ".worktree-menu__entry-branch", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-badge", selector: '[data-testid^="worktree-entry-"] .worktree-menu__entry-branch > span', key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-path", selector: ".worktree-menu__entry-path", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-open", selector: '[data-testid^="worktree-open-"]', key: { self: !0, attr: "data-testid", strip: "worktree-open-" } }, { name: "worktree-remove", selector: '[data-testid^="worktree-remove-"]', key: { self: !0, attr: "data-testid", strip: "worktree-remove-" } }, { name: "worktree-error", selector: '[data-testid="worktree-error"]' }, { name: "worktree-new", selector: '[data-testid="worktree-new"]' }, { name: "worktree-name-input", selector: '[data-testid="worktree-name-input"]' }, { name: "worktree-start-input", selector: '[data-testid="worktree-start-input"]' }, { name: "worktree-branch-input", selector: '[data-testid="worktree-branch-input"]' }, { name: "worktree-parent-select", selector: '[data-testid="worktree-parent-select"]' }, { name: "worktree-new-branch", selector: '[data-testid="worktree-new-branch"]' }, { name: "worktree-path-input", selector: '[data-testid="worktree-path-input"]' }, { name: "worktree-agent-select", selector: '[data-testid="worktree-agent-select"]' }, { name: "worktree-create-cancel", selector: '[data-testid="worktree-create-cancel"]' }, { name: "worktree-create-submit", selector: '[data-testid="worktree-create-submit"]' }, { name: "worktree-setup-edit", selector: '[data-testid="worktree-setup-edit"]' }, { name: "worktree-run-setup", selector: '[data-testid="worktree-run-setup"]' }, { name: "worktree-setup-command", selector: '[data-testid="worktree-setup-command"]' }, { name: "worktree-setup-folder", selector: '[data-testid="worktree-setup-folder"]' }, { name: "worktree-setup-input", selector: '[data-testid="worktree-setup-input"]' }, { name: "worktree-setup-agents", selector: '[data-testid="worktree-setup-agents"]' }, { name: "worktree-setup-cancel", selector: '[data-testid="worktree-setup-cancel"]' }, { name: "worktree-setup-save", selector: '[data-testid="worktree-setup-save"]' }, { name: "worktree-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "worktree-confirm-message", selector: ".confirm-dialog__message" }, { name: "worktree-confirm-accept", selector: '[data-testid="confirm-accept"]' }, { name: "worktree-confirm-cancel", selector: '[data-testid="confirm-cancel"]' }], "terminal-search": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "term-search", selector: '[data-testid="term-search"]' }, { name: "term-search-input", selector: '[data-testid="term-search-input"]' }, { name: "term-search-button", selector: '[data-testid="term-search"] > button', key: { self: !0, attr: "title" } }], "agent-control": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "agent-control-chip", selector: '[data-testid="agent-control-chip"]' }, { name: "agent-control-label", selector: '[data-testid="agent-control-chip"] > span' }, { name: "agent-control-button", selector: '[data-testid="agent-control-chip"] > button' }, { name: "agent-control-error", selector: ".terminal__cli-error" }, { name: "agent-control-ended", selector: ".terminal__exited", key: { self: !0, attr: "data-testid" } }, { name: "agent-control-ended-text", selector: ".terminal__exited-text" }, { name: "agent-control-ended-button", selector: ".terminal__exited-actions > button", key: { self: !0, attr: "data-testid" } }], "phone-size": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "phone-size-notice", selector: '[data-testid="phone-size-notice"]' }, { name: "phone-size-chip", selector: '[data-testid="phone-size-chip"]' }, { name: "phone-size-heading", selector: '[data-testid="phone-size-notice"] span.font-semibold' }, { name: "phone-size-text", selector: '[data-testid="phone-size-notice"] span:not(.font-semibold)' }, { name: "phone-size-fold", selector: '[aria-label="Keep phone size and hide this"]' }, { name: "phone-size-button", selector: '[data-testid="phone-size-notice"] div.flex.flex-wrap > button, [data-testid="phone-size-chip"] > button' }], window: [{ name: "sidebar-card", selector: '[data-testid="sidebar-card"]' }, { name: "main-card", selector: '[data-testid="main-card"]' }, { name: "tools-card", selector: '[data-testid="tools-card"]' }, { name: "sidebar-toggle", selector: '[data-testid="sidebar-collapse-toggle"]' }, { name: "drawer-toggle", selector: '[data-testid="workspace-tools-toggle"]' }, { name: "resize-sidebar", selector: '[data-testid="resize-sidebar"]' }, { name: "resize-tools", selector: '[data-testid="resize-tools"]' }, { name: "tools-tab", selector: 'nav[aria-label="Files, Git and Browser"] > button' }, { name: "status-bar", selector: "footer.status-bar" }], settings: [{ name: "settings-modal", selector: '[data-testid="settings-modal"]' }, { name: "settings-nav-card", selector: '[data-testid="settings-modal"] > nav' }, { name: "settings-close", selector: '[data-testid="settings-close"]' }, { name: "settings-nav", selector: 'nav [data-testid^="settings-nav-"]', key: { self: !0, attr: "data-testid", strip: "settings-nav-" } }, { name: "settings-main-card", selector: '[data-testid="settings-modal"] > main' }, { name: "settings-search", selector: '[data-testid="settings-search"]' }, { name: "settings-title", selector: '[data-testid="settings-modal"] > main h1' }, { name: "settings-body", selector: '[data-testid="settings-modal"] .settings-modal__body' }, { name: "settings-group-title", selector: '[data-testid="settings-modal"] > main h3' }, { name: "settings-group-card", selector: '[data-testid="settings-modal"] > main section > div.rounded-ui' }, { name: "settings-row", selector: '[data-testid="settings-modal"] [data-setting-row]' }, { name: "settings-row-title", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:first-child' }, { name: "settings-row-description", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:nth-child(2)' }, { name: "settings-result-title", selector: '[data-testid^="settings-result-"] > h2' }], files: [{ name: "files-explorer", selector: '[data-testid="workspace-files-view"]' }, { name: "files-tree", selector: '[data-testid="workspace-file-tree-scroll"]' }, { name: "files-refresh", selector: '[aria-label="Refresh file tree"]' }, { name: "files-entry", selector: '[data-testid^="workspace-file-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-icon", selector: '[data-testid^="workspace-file-entry-"] > svg[data-file-icon]', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-name", selector: '[data-testid^="workspace-file-entry-"] > span.flex-1', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-pane", selector: '[data-testid="workspace-file-pane"]' }, { name: "files-file-title", selector: ".workspace-files__file-title > span:first-child" }, { name: "files-dirty", selector: '.workspace-files__file-title > span[title="Unsaved changes"]' }, { name: "files-ask-agent", selector: '[data-testid="workspace-file-ask-agent"]' }, { name: "files-ask-agent-label", selector: '[data-testid="workspace-file-ask-agent"]', textRange: !0 }, { name: "files-save", selector: ".workspace-files__save" }, { name: "files-markdown-view", selector: '[aria-label="Markdown view"]' }, { name: "files-markdown-preview-button", selector: '[aria-label="Markdown view"] > button:last-child' }, { name: "files-markdown-preview", selector: '[data-testid="workspace-markdown-preview"]' }, { name: "files-conflict", selector: '[data-testid="workspace-file-conflict"]' }, { name: "files-conflict-title", selector: '[data-testid="workspace-file-conflict"] > strong' }, { name: "files-conflict-action", selector: '[data-testid="workspace-file-conflict"] button' }, { name: "files-editor", selector: '[data-testid="workspace-file-editor-area"]' }, { name: "editor-text", selector: '[data-testid="workspace-file-editor-area"] .cm-scroller' }, { name: "files-asset", selector: '[data-testid="workspace-file-asset"]' }, { name: "files-asset-header", selector: '[data-testid="workspace-file-asset"] > header' }, { name: "files-asset-title", selector: '[data-testid="workspace-file-asset"] > header > strong' }, { name: "files-image-viewer", selector: '[data-testid="workspace-image-viewer"]' }, { name: "files-image-toolbar", selector: '[data-testid="workspace-image-viewer"] > [role="toolbar"]' }, { name: "files-image-status", selector: '[data-testid="workspace-image-info"]' }], review: [{ name: "review-root", selector: '[data-testid="workspace-git-review"]' }, { name: "git-refresh", selector: '[data-testid="git-refresh"]' }, { name: "git-header", selector: '[data-testid="git-header"]' }, { name: "git-status-pill", selector: '[data-testid="git-status-pill"]' }, { name: "git-open-tab", selector: '[data-testid="git-open-tab"]' }, { name: "git-toolbar", selector: '[data-testid="git-toolbar"]' }, { name: "git-diff-target", selector: '[data-testid="git-diff-target"]' }, { name: "git-turn-session", selector: '[data-testid="git-turn-session"]' }, { name: "git-status", selector: '[data-testid="git-status"]' }, { name: "git-change", selector: '[data-testid^="git-change-"]', key: { self: !0, attr: "data-testid", strip: "git-change-" } }, { name: "git-dir", selector: '[data-testid^="git-dir-"]', key: { self: !0, attr: "data-testid", strip: "git-dir-" } }, { name: "git-rail-toggle", selector: '[data-testid="git-rail-toggle"]' }, { name: "git-changes", selector: '[role="tree"][aria-label="Changed paths"]' }, { name: "git-diff", selector: '[data-testid="git-diff"]' }, { name: "git-diff-empty", selector: '[data-testid="git-diff-empty"]' }, { name: "git-file-header", selector: '[data-testid="git-diff"] article > header' }, { name: "git-hunk-header", selector: '[data-testid="git-diff"] section > div:first-child' }, { name: "git-diff-line", selector: '[data-testid="git-diff-line"]' }, { name: "git-line-comments", selector: '[data-testid="git-line-comments"]' }, { name: "git-comment-composer", selector: '[data-testid="git-comment-composer"]' }], chat: [{ name: "chat-root", selector: '[data-testid="native-cli-chat"]' }, { name: "chat-list", selector: ".chat__list" }, { name: "chat-empty", selector: ".chat__list > div > p" }, { name: "chat-user", selector: ".message--user" }, { name: "chat-assistant", selector: ".message--assistant" }, { name: "chat-markdown", selector: '[data-testid="chat-markdown"]' }, { name: "chat-ui", selector: '[data-testid="native-cli-perch-ui"]' }, { name: "chat-ui-callout", selector: '[data-ui="callout"]' }, { name: "chat-ui-stat", selector: '[data-ui="stats"] > div:not([data-ui-rest])' }, { name: "chat-ui-table", selector: '[data-ui="table"]' }, { name: "chat-ui-cell", selector: '[data-ui="table"] [role="cell"]' }, { name: "chat-ui-step", selector: '[data-ui="steps"] > li[data-state]' }, { name: "chat-ui-bar", selector: '[data-ui="bars"] > div:not([data-ui-rest])' }, { name: "chat-ui-bar-fill", selector: '[data-ui="bars"] > div:not([data-ui-rest]) > span:nth-child(2) > span' }, { name: "chat-run", selector: '[data-testid="native-cli-run"]' }, { name: "chat-run-summary", selector: '[data-testid="native-cli-run"] > summary' }, { name: "chat-run-label", selector: '[data-testid="native-cli-run"] > summary', textRange: !0 }, { name: "chat-run-step", selector: '[data-testid="native-cli-run"] [data-native-step]' }, { name: "chat-diff-card", selector: '[data-testid="native-cli-diff-card"]' }, { name: "chat-diff-toggle", selector: '[data-testid="native-cli-diff-card"] button[aria-expanded]' }, { name: "chat-diff-rows", selector: '[data-testid="native-cli-diff-rows"]' }, { name: "chat-diff-row", selector: '[data-testid="native-cli-diff-rows"] > div' }, { name: "chat-turn-rollup", selector: '[data-testid="native-cli-turn-rollup"]' }, { name: "chat-changed-files", selector: '[data-testid="native-cli-changed-files"]' }, { name: "chat-changed-file", selector: '[data-testid="native-cli-changed-files"] summary' }, { name: "chat-now", selector: '[data-testid="native-cli-now"]' }, { name: "chat-working", selector: '[data-testid="native-cli-working"]' }, { name: "chat-request", selector: '[data-testid="native-cli-request"]' }, { name: "chat-request-detail", selector: '[data-testid="native-cli-request-detail"]' }, { name: "chat-request-option", selector: '[data-testid^="native-cli-request-option-"]', key: { self: !0, attr: "data-testid", strip: "native-cli-request-option-" } }, { name: "chat-outbox", selector: "[data-native-outbox]" }, { name: "chat-sender-card", selector: '[data-testid="native-cli-sender-card"]' }, { name: "chat-sender-title", selector: '[data-testid="native-cli-sender-title"]' }, { name: "chat-sender-preview", selector: '[data-testid="native-cli-sender-preview"]' }, { name: "chat-sender-body", selector: '[data-testid="native-cli-sender-body"]' }, { name: "chat-rail", selector: '[data-testid="native-cli-rail"]' }, { name: "chat-rail-tick", selector: '[data-testid="native-cli-rail"] > button' }, { name: "chat-find", selector: '[data-testid="native-cli-find"]' }, { name: "chat-find-field", selector: '[aria-label="Find in chat"]' }, { name: "chat-find-count", selector: '[data-testid="native-cli-find-count"]' }, { name: "chat-chips", selector: '[data-testid="native-cli-chips"]' }, { name: "chat-tasks", selector: '[data-testid="native-cli-tasks"]' }, { name: "chat-tasks-chip", selector: '[data-testid="native-cli-tasks-chip"]' }, { name: "chat-decisions-chip", selector: '[data-testid="native-cli-decisions-chip"]' }, { name: "chat-control-bar", selector: '[data-testid="native-cli-control-bar"]' }, { name: "chat-composer-box", selector: ".chat__input" }, { name: "chat-composer", selector: '[data-testid="native-cli-composer"]' }, { name: "chat-add", selector: '[data-testid="native-cli-add"]' }, { name: "chat-add-menu", selector: '[role="menu"][aria-label="Add to message"]' }, { name: "chat-add-item", selector: '[role="menu"][aria-label="Add to message"] > button', key: { self: !0, attr: "data-testid", strip: "native-cli-add-" } }, { name: "chat-folder", selector: '[data-testid="native-cli-folder"]' }, { name: "chat-mode", selector: '[data-testid="native-cli-permission-mode"]' }, { name: "chat-model", selector: ".native-cli-chat__model" }, { name: "chat-context", selector: '[data-testid="native-cli-context"]' }, { name: "chat-send", selector: '.chat__input button[type="submit"]' }, { name: "chat-menu", selector: '[data-testid="native-cli-menu"]' }, { name: "chat-menu-option", selector: '[data-testid="native-cli-menu"] > [role="option"]' }] };
export {
  Ak as NAMED_ELEMENTS,
  tv as React,
  Hv as SCHEMA,
  Mk as SCROLL_AREAS,
  Ck as STYLE_KEYS,
  jk as describeToGpui,
  Ek as jsxRuntime,
  Nk as mount,
  zk as reactDom,
  Tk as sdk
};
