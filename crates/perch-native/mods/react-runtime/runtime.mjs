function Gc(n, a) {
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
const _b = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active", "disabled", "enabled", "checked"]), kb = /* @__PURE__ */ new Set(["not", "is", "where", "has", "nth-child"]), Sb = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "root", ..._b]);
function dc(n) {
  return n.replace(/\\(?:([0-9a-fA-F]{1,6})\s?|([\s\S]))/g, (a, r, i) => r ? String.fromCodePoint(parseInt(r, 16)) : i);
}
function nr(n, a) {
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
  return [dc(n.slice(a, r)), r];
}
function Eb(n, a) {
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
function Yc(n) {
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
function Nb(n, a) {
  const r = { tag: null, id: null, classes: [], attrs: [], pseudos: [], pseudoElement: null };
  let i = !1;
  for (; a < n.length; ) {
    const s = n[a];
    if (s === "*") {
      r.tag = "*", a++, i = !0;
      continue;
    }
    if (s === ".") {
      const [c, f] = nr(n, a + 1);
      r.classes.push(c), a = f, i = !0;
      continue;
    }
    if (s === "#") {
      const [c, f] = nr(n, a + 1);
      r.id = c, a = f, i = !0;
      continue;
    }
    if (s === "[") {
      const c = n.indexOf("]", a);
      if (c < 0) throw new he(`unclosed [ in ${JSON.stringify(n)}`);
      const f = n.slice(a + 1, c).trim(), u = /^([^\s~^$*|=]+)\s*(?:([~^$*|]?=)\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^\s"'\]]+)))?\s*(i)?$/.exec(f);
      if (!u) throw new he(`cannot read the attribute selector [${f}]`);
      const p = u[3] ?? u[4] ?? u[5];
      r.attrs.push({ name: dc(u[1]).toLowerCase(), op: u[2] ?? null, value: p === void 0 ? null : dc(p) }), a = c + 1, i = !0;
      continue;
    }
    if (s === ":") {
      if (n[a + 1] === ":") {
        const [p, v] = nr(n, a + 2), b = p.toLowerCase();
        if (b !== "before" && b !== "after") throw new he(`::${b} is not supported`);
        if (r.pseudoElement = b, a = v, i = !0, a < n.length && !/[\s>]/.test(n[a])) throw new he(`nothing may follow ::${b} in ${JSON.stringify(n)}`);
        break;
      }
      const [c, f] = nr(n, a + 1);
      a = f;
      const u = c.toLowerCase();
      if ((u === "before" || u === "after") && n[a] !== "(") {
        if (r.pseudoElement = u, i = !0, a < n.length && !/[\s>]/.test(n[a])) throw new he(`nothing may follow :${u} in ${JSON.stringify(n)}`);
        break;
      }
      if (n[a] === "(") {
        if (!kb.has(u)) throw new he(`:${u}() is not supported`);
        const p = Eb(n, a + 1), v = n.slice(a + 1, p).trim();
        if (a = p + 1, u === "nth-child") {
          if (!/^\d+$/.test(v)) throw new he(`:nth-child(${v}) is not supported (only a number)`);
          r.pseudos.push({ name: u, n: Number(v) });
        } else {
          const b = Yc(v).map(Kc);
          if (u === "has" && b.some((g) => g.length !== 1)) throw new he(`:has(${v}) is not supported (only a compound selector)`);
          r.pseudos.push({ name: u, list: b });
        }
      } else {
        if (!Sb.has(u)) throw new he(`:${u} is not supported`);
        r.pseudos.push({ name: u });
      }
      i = !0;
      continue;
    }
    if (/[A-Za-z_\-\\]/.test(s) && !i) {
      const [c, f] = nr(n, a);
      r.tag = c.toLowerCase(), a = f, i = !0;
      continue;
    }
    break;
  }
  if (!i) throw new he(`empty compound selector at ${a} in ${JSON.stringify(n)}`);
  return [r, a];
}
function Kc(n) {
  const a = [];
  let r = 0, i = null;
  for (n = n.trim(); r < n.length; ) {
    const [s, c] = Nb(n, r);
    if (a.at(-1)?.compound.pseudoElement) throw new he(`::${a.at(-1).compound.pseudoElement} must end ${JSON.stringify(n)}`);
    a.push({ compound: s, combinator: i }), r = c;
    let f = !1;
    for (; n[r] === " " || n[r] === `
` || n[r] === "	"; )
      r++, f = !0;
    if (r >= n.length) break;
    const u = n[r];
    if (u === ">")
      for (i = ">", r++; n[r] === " "; ) r++;
    else {
      if (u === "+" || u === "~") throw new he(`the ${u} combinator is not supported`);
      if (f) i = " ";
      else throw new he(`unexpected ${JSON.stringify(u)} in ${JSON.stringify(n)}`);
    }
  }
  if (!a.length) throw new he("empty selector");
  return a;
}
const Yf = /* @__PURE__ */ new Map();
function is(n) {
  let a = Yf.get(n);
  return a || (a = Yc(n).map(Kc), Yf.set(n, a)), a;
}
function hp(n) {
  const a = [0, 0, 0], r = (i) => {
    a[0] += i[0], a[1] += i[1], a[2] += i[2];
  };
  for (const { compound: i } of n) {
    i.id && a[0]++, a[1] += i.classes.length + i.attrs.length, i.tag && i.tag !== "*" && a[2]++, i.pseudoElement && a[2]++;
    for (const s of i.pseudos)
      if (s.name !== "where")
        if (s.list) {
          const c = s.list.map(hp).sort((f, u) => u[0] - f[0] || u[1] - f[1] || u[2] - f[2])[0];
          r(c);
        } else a[1]++;
  }
  return a;
}
function zb(n, { name: a, op: r, value: i }) {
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
function Ei(n) {
  return n.parentElement ? n.parentElement.children : [n];
}
function gp(n, a) {
  for (const r of n.children) if (a(r) || gp(r, a)) return !0;
  return !1;
}
function bp(n, a, r, i) {
  if ((a.pseudoElement ?? null) !== (i ? r.pseudo ?? null : null) || a.tag && a.tag !== "*" && n.tagName !== a.tag || a.id && n.getAttribute("id") !== a.id) return !1;
  if (a.classes.length) {
    const s = n.classSet ?? new Set(n.classList ?? []);
    for (const c of a.classes) if (!s.has(c)) return !1;
  }
  for (const s of a.attrs) if (!zb(n, s)) return !1;
  for (const s of a.pseudos)
    switch (s.name) {
      case "first-child":
        if (Ei(n)[0] !== n) return !1;
        break;
      case "only-child":
        if (Ei(n).length !== 1) return !1;
        break;
      case "last-child": {
        const c = Ei(n);
        if (c[c.length - 1] !== n) return !1;
        break;
      }
      case "nth-child":
        if (Ei(n).indexOf(n) !== s.n - 1) return !1;
        break;
      case "root":
        if (!n.isDocumentRoot) return !1;
        break;
      case "not":
        if (s.list.some((c) => gl(n, c, r, i))) return !1;
        break;
      case "has":
        if (n.watchesDescendants = !0, !s.list.some(([{ compound: c }]) => gp(n, (f) => bp(f, c, r, !1)))) return !1;
        break;
      case "is":
      case "where":
        if (!s.list.some((c) => gl(n, c, r, i))) return !1;
        break;
      default:
        if (!r.state || !r.state(n, s.name, i)) return !1;
    }
  return !0;
}
function gl(n, a, r, i = !0) {
  const s = (c, f, u) => {
    const { compound: p, combinator: v } = a[f];
    if (!bp(c, p, r, u)) return !1;
    if (f === 0) return !0;
    if (v === ">") return !!c.parentElement && s(c.parentElement, f - 1, !1);
    for (let b = c.parentElement; b; b = b.parentElement) if (s(b, f - 1, !1)) return !0;
    return !1;
  };
  return s(n, a.length - 1, i);
}
function Tb(n, a, r = {}) {
  return (typeof a == "string" ? is(a) : a).some((s) => gl(n, s, r));
}
function fc(n, a, r = {}) {
  return gl(n, a, r);
}
function gr(n, a, r = {}) {
  const i = is(a), s = [], c = (f) => {
    for (const u of f.children)
      i.some((p) => gl(u, p, r)) && s.push(u), c(u);
  };
  return c(n), s;
}
function vp(n, a, r = {}) {
  const i = is(a);
  for (let s = n; s; s = s.parentElement) if (i.some((c) => gl(s, c, r))) return s;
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
let Cb = 1;
class mc {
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
class Vc {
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
let Mb = 0;
const Ui = () => ++Mb;
class ss {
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
class se extends Vc {
  constructor(a, r = {}, i = null) {
    super(), this.nodeType = 1, this.id = `n${Cb++}`, this.tagName = a.toLowerCase(), this.props = r, this.childNodes = [], this.parentNode = null, this.ownerDocument = i, this.hidden = !1, this.state = { hover: !1, focus: !1, active: !1 }, this.bounds = null, this.version = 0, this.attrStamp = 0, this.stamp = 0;
  }
  /** Its props, attributes or state changed. */
  touch() {
    this.version++, this.attrStamp = Ui(), this.mark();
  }
  /** Its interaction `states` changed (`focus`, `hover`, ...): it is styled again, and what lies below it only when a
   * rule may read those states on it (`readsStateAbove`, given by the renderer). A focus moving into a long list
   * then restyles the few elements on its way, not every row that reads an ancestor's class. */
  touchState(a) {
    this.version++, (!hc || hc(this, a)) && (this.attrStamp = Ui()), this.mark();
  }
  /** Its subtree changed: it and its ancestors are described again (their styles are kept unless they changed). */
  mark() {
    const a = Ui();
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
    return Tb(this, a);
  }
  closest(a) {
    return vp(this, a);
  }
  querySelectorAll(a) {
    return gr(this, a);
  }
  querySelector(a) {
    return gr(this, a)[0] ?? null;
  }
  /** Where the engine last laid this element out (`HostDocument.measure`); else, before its first layout, a box the
   * engine reported another way (the direct children of a scroll area, a pressed element); else a zero box. */
  getBoundingClientRect() {
    const a = this.ownerDocument?.measure?.(this) ?? this.ownerDocument?.itemBounds?.(this.id) ?? this.bounds;
    return a ? new mc(a.x, a.y, a.width, a.height) : new mc();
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
    const a = this, r = (f) => String(f).startsWith("--") ? String(f) : String(f).replace(/-([a-z])/g, (u, p) => p.toUpperCase()), i = (f) => {
      const u = a.props.style?.[f];
      return u == null || typeof u == "boolean" ? "" : typeof u == "number" && u !== 0 ? `${u}px` : String(u);
    }, s = (f) => a.inline && f in a.inline ? a.inline[f] : i(f), c = (f, u) => {
      const p = u == null ? "" : String(u);
      s(f) !== p && (a.inline ??= {}, p === i(f) ? delete a.inline[f] : a.inline[f] = p, a.touch(), a.ownerDocument?.restyled());
    };
    return this.styleView = new Proxy({}, {
      get: (f, u) => {
        if (typeof u == "string")
          return u === "setProperty" ? (p, v) => c(r(p), v) : u === "removeProperty" ? (p) => {
            const v = s(r(p));
            return c(r(p), ""), v;
          } : u === "getPropertyValue" ? (p) => s(r(p)) : s(u);
      },
      set: (f, u, p) => (typeof u == "string" && c(u, p), !0)
    }), this.styleView;
  }
  /** What the cascade reads as this element's inline style: its props' `style` under what was written to `style`. */
  get inlineStyle() {
    return this.inline ? { ...this.props.style, ...this.inline } : this.props.style;
  }
  /** This element and what is in it, as this shim's own markup (`markup`), which `dangerouslySetInnerHTML` takes. */
  get outerHTML() {
    return Kf(this);
  }
  /** `outerHTML` without the attributes named in `omit` (by their DOM names), as the web's drag strips its copy. */
  copyMarkup(a = []) {
    return Kf(this, a);
  }
}
const yp = Symbol("perch.stale-layout"), xp = 3;
let qi = !1;
function wp(n) {
  return () => {
    let a, r = !1;
    const i = (s) => {
      const c = qi;
      qi = s < xp;
      try {
        a = n();
      } catch (f) {
        const u = f?.[yp];
        if (!u) throw f;
        u.retries.push(() => {
          r || i(s + 1);
        });
      } finally {
        qi = c;
      }
    };
    return i(0), () => {
      r = !0, typeof a == "function" && a();
    };
  };
}
const pc = "perch-dom:", jb = /* @__PURE__ */ new Set(["children", "key", "ref", "dangerouslySetInnerHTML"]), Ab = { class: "className", for: "htmlFor", tabindex: "tabIndex" };
function Kf(n, a = []) {
  const r = new Set(a.map((s) => Ab[s] ?? s)), i = (s) => {
    if (!(s instanceof se)) return { x: s.data, ...s.hidden ? { h: 1 } : {} };
    const c = {};
    for (const [f, u] of Object.entries(s.props))
      jb.has(f) || r.has(f) || u == null || typeof u == "function" || typeof u == "symbol" || (c[f] = u);
    return { t: s.tagName, p: c, c: s.childNodes.map(i), ...s.hidden ? { h: 1 } : {} };
  };
  return pc + JSON.stringify(i(n));
}
function Ob(n, a) {
  if (typeof n != "string" || !n.startsWith(pc)) return null;
  let r;
  try {
    r = JSON.parse(n.slice(pc.length));
  } catch {
    return null;
  }
  const i = (c) => !!c && typeof c == "object" && !Array.isArray(c), s = (c) => {
    if (!i(c)) throw new Error("not a node");
    let f;
    if (typeof c.x == "string") f = new ss(c.x);
    else {
      if (typeof c.t != "string" || !/^[a-z][a-z0-9-]*$/i.test(c.t) || !i(c.p) || !Array.isArray(c.c)) throw new Error("not an element");
      f = new se(c.t, c.p, a);
      for (const u of c.c) f.appendChild(s(u));
    }
    return f.hidden = c.h === 1, f;
  };
  try {
    return [s(r)];
  } catch {
    return null;
  }
}
class Rb {
  observe() {
  }
  unobserve() {
  }
  disconnect() {
  }
}
class Db {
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
let hc = null;
function Bb(n) {
  hc = n;
}
function Vf(n) {
  n.touchState(["focus", "focus-visible", "focus-within"]);
  for (let a = n.parentElement; a; a = a.parentElement) a.touchState(["focus-within"]);
}
class Hb extends Vc {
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
    if (qi && (!i || this.stale?.())) throw { [yp]: this };
    return i ?? null;
  }
  /** An element's `style` was written: the tree is described again once the writing script is done. */
  restyled() {
    this.restyling || (this.restyling = !0, queueMicrotask(() => {
      this.restyling = !1, this.afterCommit?.();
    }));
  }
  focus(a) {
    (this.activeElement !== a || !a.state.focus) && (this.activeElement && this.activeElement !== a && this.blur(this.activeElement), this.activeElement = a, a.state.focus = !0, a.state.pointerFocus = !1, Vf(a), this.restyled()), this.perch?.focused?.(a);
  }
  blur(a) {
    a.state.focus = !1, Vf(a), this.restyled(), this.activeElement === a && (this.activeElement = this.body);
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
    return gr(this.documentElement, a);
  }
  querySelector(a) {
    return this.querySelectorAll(a)[0] ?? null;
  }
  /** The element whose `id` prop is `id` (React's `useId` ids are not selectors). */
  getElementById(a) {
    return gr(this.documentElement, "*").find((r) => r.props?.id === a) ?? null;
  }
}
class Ub extends Vc {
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
function _p(n) {
  return {
    setTimeout: (a, r = 0, ...i) => n.setTimeout(() => a(...i), Math.max(0, Number(r) || 0)),
    clearTimeout: (a) => {
      a != null && n.clearTimeout(a);
    }
  };
}
let qb = class {
  constructor(a) {
    this.type = String(a);
  }
};
const Qf = Symbol.for("perch.react.globals");
function Fe(n, a, r) {
  Object.defineProperty(n, a, { value: r, configurable: !0, writable: !0, enumerable: !1 });
}
function Lb(n, a = globalThis) {
  const r = new Hb(n), i = new Ub(n, r);
  r.defaultView = i;
  const s = n.storage ?? new Db();
  if (typeof a.setTimeout != "function") {
    if (typeof n.setTimeout != "function") throw new Error("the engine has no setTimeout and the perch host gives none (perch.setTimeout)");
    const u = _p(n);
    Fe(a, "setTimeout", u.setTimeout), Fe(a, "clearTimeout", u.clearTimeout);
  }
  typeof a.queueMicrotask != "function" && Fe(a, "queueMicrotask", (u) => {
    Promise.resolve().then(u);
  }), Fe(a, "requestAnimationFrame", (u) => a.setTimeout(() => u(Date.now()), 0)), Fe(a, "cancelAnimationFrame", (u) => a.clearTimeout(u));
  const c = { document: r, window: i, localStorage: s, HTMLElement: se, Element: se };
  for (const u of Object.keys(c))
    Object.defineProperty(a, u, { get: () => a[Qf]?.[u], configurable: !0, enumerable: !1 });
  a[Qf] = c, Fe(a, "DOMRect", mc), Fe(a, "getComputedStyle", Yb), typeof a.CSS?.escape != "function" && Fe(a, "CSS", { escape: Gb }), typeof a.Event != "function" && Fe(a, "Event", qb), typeof a.ResizeObserver != "function" && Fe(a, "ResizeObserver", Rb);
  const f = a.navigator && typeof a.navigator == "object" ? a.navigator : {};
  if (!f.clipboard && n.clipboard)
    try {
      Fe(f, "clipboard", n.clipboard);
    } catch {
    }
  return a.navigator || Fe(a, "navigator", f), { document: r, window: i, globals: c };
}
function Gb(n) {
  const a = String(n);
  let r = "";
  for (let i = 0; i < a.length; i++) {
    const s = a.charCodeAt(i);
    s === 0 ? r += "�" : s >= 1 && s <= 31 || s === 127 || s >= 48 && s <= 57 && (i === 0 || i === 1 && a[0] === "-") ? r += `\\${s.toString(16)} ` : i === 0 && a === "-" ? r += "\\-" : s >= 128 || s === 45 || s === 95 || s >= 48 && s <= 57 || s >= 65 && s <= 90 || s >= 97 && s <= 122 ? r += a[i] : r += `\\${a[i]}`;
  }
  return r;
}
function Yb(n) {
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
function gc(n, a = !1) {
  if (!(a ? n?.tagName === "input" && kp(n) : n?.tagName === "button" && !/^(button|reset)$/.test(String(n.props.type ?? "submit")) && !n.props.disabled)) return null;
  for (let i = n.parentElement; i; i = i.parentElement) if (i.tagName === "form") return i;
  return null;
}
const kp = (n) => n?.tagName === "textarea" || n?.tagName === "input" && /^(text|search|url|email|tel|password|number|)$/.test(String(n.props.type ?? ""));
//! Evaluated before anything else in the runtime bundle: React's scheduler reads `setTimeout` and `queueMicrotask`
//! once, when it loads, so an engine without them (QuickJS) gets the host's (`perch.setTimeout`) first.
const Xf = globalThis.perch;
if (typeof globalThis.setTimeout != "function" && typeof Xf?.setTimeout == "function") {
  const n = _p(Xf);
  globalThis.setTimeout = n.setTimeout, globalThis.clearTimeout = n.clearTimeout;
}
typeof globalThis.queueMicrotask != "function" && (globalThis.queueMicrotask = (n) => {
  Promise.resolve().then(n);
});
function Qc(n) {
  return n && n.__esModule && Object.prototype.hasOwnProperty.call(n, "default") ? n.default : n;
}
function Kb(n) {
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
var Zo = { exports: {} }, yt = {};
/**
 * @license React
 * react.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Zf;
function Vb() {
  if (Zf) return yt;
  Zf = 1;
  var n = Symbol.for("react.transitional.element"), a = Symbol.for("react.portal"), r = Symbol.for("react.fragment"), i = Symbol.for("react.strict_mode"), s = Symbol.for("react.profiler"), c = Symbol.for("react.consumer"), f = Symbol.for("react.context"), u = Symbol.for("react.forward_ref"), p = Symbol.for("react.suspense"), v = Symbol.for("react.memo"), b = Symbol.for("react.lazy"), g = Symbol.for("react.activity"), y = Symbol.iterator;
  function S(j) {
    return j === null || typeof j != "object" ? null : (j = y && j[y] || j["@@iterator"], typeof j == "function" ? j : null);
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
  function K(j, F, tt) {
    this.props = j, this.context = F, this.refs = C, this.updater = tt || N;
  }
  K.prototype.isReactComponent = {}, K.prototype.setState = function(j, F) {
    if (typeof j != "object" && typeof j != "function" && j != null)
      throw Error(
        "takes an object of state variables to update or a function which returns an object of state variables."
      );
    this.updater.enqueueSetState(this, j, F, "setState");
  }, K.prototype.forceUpdate = function(j) {
    this.updater.enqueueForceUpdate(this, j, "forceUpdate");
  };
  function k() {
  }
  k.prototype = K.prototype;
  function Y(j, F, tt) {
    this.props = j, this.context = F, this.refs = C, this.updater = tt || N;
  }
  var q = Y.prototype = new k();
  q.constructor = Y, T(q, K.prototype), q.isPureReactComponent = !0;
  var X = Array.isArray;
  function I() {
  }
  var w = { H: null, A: null, T: null, S: null }, h = Object.prototype.hasOwnProperty;
  function x(j, F, tt) {
    var lt = tt.ref;
    return {
      $$typeof: n,
      type: j,
      key: F,
      ref: lt !== void 0 ? lt : null,
      props: tt
    };
  }
  function z(j, F) {
    return x(j.type, F, j.props);
  }
  function E(j) {
    return typeof j == "object" && j !== null && j.$$typeof === n;
  }
  function M(j) {
    var F = { "=": "=0", ":": "=2" };
    return "$" + j.replace(/[=:]/g, function(tt) {
      return F[tt];
    });
  }
  var H = /\/+/g;
  function Z(j, F) {
    return typeof j == "object" && j !== null && j.key != null ? M("" + j.key) : F.toString(36);
  }
  function W(j) {
    switch (j.status) {
      case "fulfilled":
        return j.value;
      case "rejected":
        throw j.reason;
      default:
        switch (typeof j.status == "string" ? j.then(I, I) : (j.status = "pending", j.then(
          function(F) {
            j.status === "pending" && (j.status = "fulfilled", j.value = F);
          },
          function(F) {
            j.status === "pending" && (j.status = "rejected", j.reason = F);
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
  function R(j, F, tt, lt, rt) {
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
            case b:
              return St = j._init, R(
                St(j._payload),
                F,
                tt,
                lt,
                rt
              );
          }
      }
    if (St)
      return rt = rt(j), St = lt === "" ? "." + Z(j, 0) : lt, X(rt) ? (tt = "", St != null && (tt = St.replace(H, "$&/") + "/"), R(rt, F, tt, "", function(cn) {
        return cn;
      })) : rt != null && (E(rt) && (rt = z(
        rt,
        tt + (rt.key == null || j && j.key === rt.key ? "" : ("" + rt.key).replace(
          H,
          "$&/"
        ) + "/") + St
      )), F.push(rt)), 1;
    St = 0;
    var Wt = lt === "" ? "." : lt + ":";
    if (X(j))
      for (var bt = 0; bt < j.length; bt++)
        lt = j[bt], ft = Wt + Z(lt, bt), St += R(
          lt,
          F,
          tt,
          ft,
          rt
        );
    else if (bt = S(j), typeof bt == "function")
      for (j = bt.call(j), bt = 0; !(lt = j.next()).done; )
        lt = lt.value, ft = Wt + Z(lt, bt++), St += R(
          lt,
          F,
          tt,
          ft,
          rt
        );
    else if (ft === "object") {
      if (typeof j.then == "function")
        return R(
          W(j),
          F,
          tt,
          lt,
          rt
        );
      throw F = String(j), Error(
        "Objects are not valid as a React child (found: " + (F === "[object Object]" ? "object with keys {" + Object.keys(j).join(", ") + "}" : F) + "). If you meant to render a collection of children, use an array instead."
      );
    }
    return St;
  }
  function A(j, F, tt) {
    if (j == null) return j;
    var lt = [], rt = 0;
    return R(j, lt, "", "", function(ft) {
      return F.call(tt, ft, rt++);
    }), lt;
  }
  function V(j) {
    if (j._status === -1) {
      var F = j._result;
      F = F(), F.then(
        function(tt) {
          (j._status === 0 || j._status === -1) && (j._status = 1, j._result = tt);
        },
        function(tt) {
          (j._status === 0 || j._status === -1) && (j._status = 2, j._result = tt);
        }
      ), j._status === -1 && (j._status = 0, j._result = F);
    }
    if (j._status === 1) return j._result.default;
    throw j._result;
  }
  var U = typeof reportError == "function" ? reportError : function(j) {
    if (typeof window == "object" && typeof window.ErrorEvent == "function") {
      var F = new window.ErrorEvent("error", {
        bubbles: !0,
        cancelable: !0,
        message: typeof j == "object" && j !== null && typeof j.message == "string" ? String(j.message) : String(j),
        error: j
      });
      if (!window.dispatchEvent(F)) return;
    } else if (typeof process == "object" && typeof process.emit == "function") {
      process.emit("uncaughtException", j);
      return;
    }
    console.error(j);
  }, G = {
    map: A,
    forEach: function(j, F, tt) {
      A(
        j,
        function() {
          F.apply(this, arguments);
        },
        tt
      );
    },
    count: function(j) {
      var F = 0;
      return A(j, function() {
        F++;
      }), F;
    },
    toArray: function(j) {
      return A(j, function(F) {
        return F;
      }) || [];
    },
    only: function(j) {
      if (!E(j))
        throw Error(
          "React.Children.only expected to receive a single React element child."
        );
      return j;
    }
  };
  return yt.Activity = g, yt.Children = G, yt.Component = K, yt.Fragment = r, yt.Profiler = s, yt.PureComponent = Y, yt.StrictMode = i, yt.Suspense = p, yt.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = w, yt.__COMPILER_RUNTIME = {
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
  }, yt.cloneElement = function(j, F, tt) {
    if (j == null)
      throw Error(
        "The argument must be a React element, but you passed " + j + "."
      );
    var lt = T({}, j.props), rt = j.key;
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
    return x(j.type, rt, lt);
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
  }, yt.createElement = function(j, F, tt) {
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
    if (j && j.defaultProps)
      for (lt in St = j.defaultProps, St)
        rt[lt] === void 0 && (rt[lt] = St[lt]);
    return x(j, ft, rt);
  }, yt.createRef = function() {
    return { current: null };
  }, yt.forwardRef = function(j) {
    return { $$typeof: u, render: j };
  }, yt.isValidElement = E, yt.lazy = function(j) {
    return {
      $$typeof: b,
      _payload: { _status: -1, _result: j },
      _init: V
    };
  }, yt.memo = function(j, F) {
    return {
      $$typeof: v,
      type: j,
      compare: F === void 0 ? null : F
    };
  }, yt.startTransition = function(j) {
    var F = w.T, tt = {};
    w.T = tt;
    try {
      var lt = j(), rt = w.S;
      rt !== null && rt(tt, lt), typeof lt == "object" && lt !== null && typeof lt.then == "function" && lt.then(I, U);
    } catch (ft) {
      U(ft);
    } finally {
      F !== null && tt.types !== null && (F.types = tt.types), w.T = F;
    }
  }, yt.unstable_useCacheRefresh = function() {
    return w.H.useCacheRefresh();
  }, yt.use = function(j) {
    return w.H.use(j);
  }, yt.useActionState = function(j, F, tt) {
    return w.H.useActionState(j, F, tt);
  }, yt.useCallback = function(j, F) {
    return w.H.useCallback(j, F);
  }, yt.useContext = function(j) {
    return w.H.useContext(j);
  }, yt.useDebugValue = function() {
  }, yt.useDeferredValue = function(j, F) {
    return w.H.useDeferredValue(j, F);
  }, yt.useEffect = function(j, F) {
    return w.H.useEffect(j, F);
  }, yt.useEffectEvent = function(j) {
    return w.H.useEffectEvent(j);
  }, yt.useId = function() {
    return w.H.useId();
  }, yt.useImperativeHandle = function(j, F, tt) {
    return w.H.useImperativeHandle(j, F, tt);
  }, yt.useInsertionEffect = function(j, F) {
    return w.H.useInsertionEffect(j, F);
  }, yt.useLayoutEffect = function(j, F) {
    return w.H.useLayoutEffect(j, F);
  }, yt.useMemo = function(j, F) {
    return w.H.useMemo(j, F);
  }, yt.useOptimistic = function(j, F) {
    return w.H.useOptimistic(j, F);
  }, yt.useReducer = function(j, F, tt) {
    return w.H.useReducer(j, F, tt);
  }, yt.useRef = function(j) {
    return w.H.useRef(j);
  }, yt.useState = function(j) {
    return w.H.useState(j);
  }, yt.useSyncExternalStore = function(j, F, tt) {
    return w.H.useSyncExternalStore(
      j,
      F,
      tt
    );
  }, yt.useTransition = function() {
    return w.H.useTransition();
  }, yt.version = "19.2.8", yt;
}
var Jf;
function Qb() {
  return Jf || (Jf = 1, Zo.exports = Vb()), Zo.exports;
}
var B = Qb();
const Sp = /* @__PURE__ */ Qc(B), Xb = /* @__PURE__ */ Gc({
  __proto__: null,
  default: Sp
}, [B]);
//! "react" as the runtime bundles it, for its own code, the stock screens and every screen's `react` import: React
//! itself, with `useEffect` and `useLayoutEffect` run through `measured` (`dom.mjs`), so an effect that measures a
//! box the engine has not laid out yet runs again once it has (layout readback).
const Zb = Sp ?? Xb;
function ht(n, a) {
  return B.useEffect(wp(n), a);
}
function Sl(n, a) {
  return B.useLayoutEffect(wp(n), a);
}
const Jb = /* @__PURE__ */ Gc({
  __proto__: null,
  default: Zb,
  useEffect: ht,
  useLayoutEffect: Sl
}, [B]);
var Jo = { exports: {} }, ar = {};
/**
 * @license React
 * react-jsx-runtime.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var $f;
function $b() {
  if ($f) return ar;
  $f = 1;
  var n = Symbol.for("react.transitional.element"), a = Symbol.for("react.fragment");
  function r(i, s, c) {
    var f = null;
    if (c !== void 0 && (f = "" + c), s.key !== void 0 && (f = "" + s.key), "key" in s) {
      c = {};
      for (var u in s)
        u !== "key" && (c[u] = s[u]);
    } else c = s;
    return s = c.ref, {
      $$typeof: n,
      type: i,
      key: f,
      ref: s !== void 0 ? s : null,
      props: c
    };
  }
  return ar.Fragment = a, ar.jsx = r, ar.jsxs = r, ar;
}
var Wf;
function Wb() {
  return Wf || (Wf = 1, Jo.exports = $b()), Jo.exports;
}
var D = Wb();
const Fb = /* @__PURE__ */ Qc(D), I_ = /* @__PURE__ */ Gc({
  __proto__: null,
  default: Fb
}, [D]);
var $o = { exports: {} }, Wo = { exports: {} };
const Ib = /* @__PURE__ */ Kb(Jb);
var Fo = { exports: {} }, Io = {};
/**
 * @license React
 * scheduler.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Ff;
function Pb() {
  return Ff || (Ff = 1, (function(n) {
    function a(R, A) {
      var V = R.length;
      R.push(A);
      t: for (; 0 < V; ) {
        var U = V - 1 >>> 1, G = R[U];
        if (0 < s(G, A))
          R[U] = A, R[V] = G, V = U;
        else break t;
      }
    }
    function r(R) {
      return R.length === 0 ? null : R[0];
    }
    function i(R) {
      if (R.length === 0) return null;
      var A = R[0], V = R.pop();
      if (V !== A) {
        R[0] = V;
        t: for (var U = 0, G = R.length, j = G >>> 1; U < j; ) {
          var F = 2 * (U + 1) - 1, tt = R[F], lt = F + 1, rt = R[lt];
          if (0 > s(tt, V))
            lt < G && 0 > s(rt, tt) ? (R[U] = rt, R[lt] = V, U = lt) : (R[U] = tt, R[F] = V, U = F);
          else if (lt < G && 0 > s(rt, V))
            R[U] = rt, R[lt] = V, U = lt;
          else break t;
        }
      }
      return A;
    }
    function s(R, A) {
      var V = R.sortIndex - A.sortIndex;
      return V !== 0 ? V : R.id - A.id;
    }
    if (n.unstable_now = void 0, typeof performance == "object" && typeof performance.now == "function") {
      var c = performance;
      n.unstable_now = function() {
        return c.now();
      };
    } else {
      var f = Date, u = f.now();
      n.unstable_now = function() {
        return f.now() - u;
      };
    }
    var p = [], v = [], b = 1, g = null, y = 3, S = !1, N = !1, T = !1, C = !1, K = typeof setTimeout == "function" ? setTimeout : null, k = typeof clearTimeout == "function" ? clearTimeout : null, Y = typeof setImmediate < "u" ? setImmediate : null;
    function q(R) {
      for (var A = r(v); A !== null; ) {
        if (A.callback === null) i(v);
        else if (A.startTime <= R)
          i(v), A.sortIndex = A.expirationTime, a(p, A);
        else break;
        A = r(v);
      }
    }
    function X(R) {
      if (T = !1, q(R), !N)
        if (r(p) !== null)
          N = !0, I || (I = !0, M());
        else {
          var A = r(v);
          A !== null && W(X, A.startTime - R);
        }
    }
    var I = !1, w = -1, h = 5, x = -1;
    function z() {
      return C ? !0 : !(n.unstable_now() - x < h);
    }
    function E() {
      if (C = !1, I) {
        var R = n.unstable_now();
        x = R;
        var A = !0;
        try {
          t: {
            N = !1, T && (T = !1, k(w), w = -1), S = !0;
            var V = y;
            try {
              e: {
                for (q(R), g = r(p); g !== null && !(g.expirationTime > R && z()); ) {
                  var U = g.callback;
                  if (typeof U == "function") {
                    g.callback = null, y = g.priorityLevel;
                    var G = U(
                      g.expirationTime <= R
                    );
                    if (R = n.unstable_now(), typeof G == "function") {
                      g.callback = G, q(R), A = !0;
                      break e;
                    }
                    g === r(p) && i(p), q(R);
                  } else i(p);
                  g = r(p);
                }
                if (g !== null) A = !0;
                else {
                  var j = r(v);
                  j !== null && W(
                    X,
                    j.startTime - R
                  ), A = !1;
                }
              }
              break t;
            } finally {
              g = null, y = V, S = !1;
            }
            A = void 0;
          }
        } finally {
          A ? M() : I = !1;
        }
      }
    }
    var M;
    if (typeof Y == "function")
      M = function() {
        Y(E);
      };
    else if (typeof MessageChannel < "u") {
      var H = new MessageChannel(), Z = H.port2;
      H.port1.onmessage = E, M = function() {
        Z.postMessage(null);
      };
    } else
      M = function() {
        K(E, 0);
      };
    function W(R, A) {
      w = K(function() {
        R(n.unstable_now());
      }, A);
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
          var A = 3;
          break;
        default:
          A = y;
      }
      var V = y;
      y = A;
      try {
        return R();
      } finally {
        y = V;
      }
    }, n.unstable_requestPaint = function() {
      C = !0;
    }, n.unstable_runWithPriority = function(R, A) {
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
        return A();
      } finally {
        y = V;
      }
    }, n.unstable_scheduleCallback = function(R, A, V) {
      var U = n.unstable_now();
      switch (typeof V == "object" && V !== null ? (V = V.delay, V = typeof V == "number" && 0 < V ? U + V : U) : V = U, R) {
        case 1:
          var G = -1;
          break;
        case 2:
          G = 250;
          break;
        case 5:
          G = 1073741823;
          break;
        case 4:
          G = 1e4;
          break;
        default:
          G = 5e3;
      }
      return G = V + G, R = {
        id: b++,
        callback: A,
        priorityLevel: R,
        startTime: V,
        expirationTime: G,
        sortIndex: -1
      }, V > U ? (R.sortIndex = V, a(v, R), r(p) === null && R === r(v) && (T ? (k(w), w = -1) : T = !0, W(X, V - U))) : (R.sortIndex = G, a(p, R), N || S || (N = !0, I || (I = !0, M()))), R;
    }, n.unstable_shouldYield = z, n.unstable_wrapCallback = function(R) {
      var A = y;
      return function() {
        var V = y;
        y = A;
        try {
          return R.apply(this, arguments);
        } finally {
          y = V;
        }
      };
    }, n.unstable_recoverFromCut = function() {
      !S && !I || (S = !1, g = null, N = !1, I = !1, r(p) !== null && (N = !0, I = !0, M()));
    };
  })(Io)), Io;
}
var If;
function Ep() {
  return If || (If = 1, Fo.exports = Pb()), Fo.exports;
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
var Pf;
function tv() {
  return Pf || (Pf = 1, (function(n) {
    n.exports = function(a) {
      function r(t, e, l, o) {
        return new zg(t, e, l, o);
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
      function u(t) {
        var e = t.alternate;
        if (!e) {
          if (e = c(t), e === null) throw Error(s(188));
          return e !== t ? null : t;
        }
        for (var l = t, o = e; ; ) {
          var d = l.return;
          if (d === null) break;
          var m = d.alternate;
          if (m === null) {
            if (o = d.return, o !== null) {
              l = o;
              continue;
            }
            break;
          }
          if (d.child === m.child) {
            for (m = d.child; m; ) {
              if (m === l) return f(d), t;
              if (m === o) return f(d), e;
              m = m.sibling;
            }
            throw Error(s(188));
          }
          if (l.return !== o.return) l = d, o = m;
          else {
            for (var _ = !1, O = d.child; O; ) {
              if (O === l) {
                _ = !0, l = d, o = m;
                break;
              }
              if (O === o) {
                _ = !0, o = d, l = m;
                break;
              }
              O = O.sibling;
            }
            if (!_) {
              for (O = m.child; O; ) {
                if (O === l) {
                  _ = !0, l = m, o = d;
                  break;
                }
                if (O === o) {
                  _ = !0, o = m, l = d;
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
        return t === null || typeof t != "object" ? null : (t = sf && t[sf] || t["@@iterator"], typeof t == "function" ? t : null);
      }
      function g(t) {
        if (t == null) return null;
        if (typeof t == "function")
          return t.$$typeof === Ag ? null : t.displayName || t.name || null;
        if (typeof t == "string") return t;
        switch (t) {
          case Qa:
            return "Fragment";
          case mo:
            return "Profiler";
          case lf:
            return "StrictMode";
          case ho:
            return "Suspense";
          case go:
            return "SuspenseList";
          case vo:
            return "Activity";
        }
        if (typeof t == "object")
          switch (t.$$typeof) {
            case Va:
              return "Portal";
            case $n:
              return t.displayName || "Context";
            case rf:
              return (t._context.displayName || "Context") + ".Consumer";
            case po:
              var e = t.render;
              return t = t.displayName, t || (t = e.displayName || e.name || "", t = t !== "" ? "ForwardRef(" + t + ")" : "ForwardRef"), t;
            case bo:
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
      function S(t) {
        0 > Ja || (t.current = So[Ja], So[Ja] = null, Ja--);
      }
      function N(t, e) {
        Ja++, So[Ja] = t.current, t.current = e;
      }
      function T(t) {
        return t >>>= 0, t === 0 ? 32 : 31 - (ib(t) / sb | 0) | 0;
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
      function K(t, e, l) {
        var o = t.pendingLanes;
        if (o === 0) return 0;
        var d = 0, m = t.suspendedLanes, _ = t.pingedLanes;
        t = t.warmLanes;
        var O = o & 134217727;
        return O !== 0 ? (o = O & ~m, o !== 0 ? d = C(o) : (_ &= O, _ !== 0 ? d = C(_) : l || (l = O & ~t, l !== 0 && (d = C(l))))) : (O = o & ~m, O !== 0 ? d = C(O) : _ !== 0 ? d = C(_) : l || (l = o & ~t, l !== 0 && (d = C(l)))), d === 0 ? 0 : e !== 0 && e !== d && (e & m) === 0 && (m = d & -d, l = e & -e, m >= l || m === 32 && (l & 4194048) !== 0) ? e : d;
      }
      function k(t, e) {
        return (t.pendingLanes & ~(t.suspendedLanes & ~t.pingedLanes) & e) === 0;
      }
      function Y(t, e) {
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
      function q() {
        var t = ii;
        return ii <<= 1, (ii & 62914560) === 0 && (ii = 4194304), t;
      }
      function X(t) {
        for (var e = [], l = 0; 31 > l; l++) e.push(t);
        return e;
      }
      function I(t, e) {
        t.pendingLanes |= e, e !== 268435456 && (t.suspendedLanes = 0, t.pingedLanes = 0, t.warmLanes = 0);
      }
      function w(t, e, l, o, d, m) {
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
        o !== 0 && h(t, o, 0), m !== 0 && d === 0 && t.tag !== 0 && (t.suspendedLanes |= m & ~(_ & ~e));
      }
      function h(t, e, l) {
        t.pendingLanes |= e, t.suspendedLanes &= ~e;
        var o = 31 - Ue(e);
        t.entangledLanes |= e, t.entanglements[o] = t.entanglements[o] | 1073741824 | l & 261930;
      }
      function x(t, e) {
        var l = t.entangledLanes |= e;
        for (t = t.entanglements; l; ) {
          var o = 31 - Ue(l), d = 1 << o;
          d & e | t[o] & e && (t[o] |= e), l &= ~d;
        }
      }
      function z(t, e) {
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
      function H(t) {
        if (typeof fb == "function" && mb(t), qe && typeof qe.setStrictMode == "function")
          try {
            qe.setStrictMode(Vl, t);
          } catch {
          }
      }
      function Z(t, e) {
        return t === e && (t !== 0 || 1 / t === 1 / e) || t !== t && e !== e;
      }
      function W(t) {
        if (zo === void 0)
          try {
            throw Error();
          } catch (l) {
            var e = l.stack.trim().match(/\n( *(at )?)/);
            zo = e && e[1] || "", Of = -1 < l.stack.indexOf(`
    at`) ? " (<anonymous>)" : -1 < l.stack.indexOf("@") ? "@unknown:0:0" : "";
          }
        return `
` + zo + t + Of;
      }
      function R(t, e) {
        if (!t || To) return "";
        To = !0;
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
          var d = Object.getOwnPropertyDescriptor(
            o.DetermineComponentFrameRoot,
            "name"
          );
          d && d.configurable && Object.defineProperty(
            o.DetermineComponentFrameRoot,
            "name",
            { value: "DetermineComponentFrameRoot" }
          );
          var m = o.DetermineComponentFrameRoot(), _ = m[0], O = m[1];
          if (_ && O) {
            var $ = _.split(`
`), P = O.split(`
`);
            for (d = o = 0; o < $.length && !$[o].includes("DetermineComponentFrameRoot"); )
              o++;
            for (; d < P.length && !P[d].includes(
              "DetermineComponentFrameRoot"
            ); )
              d++;
            if (o === $.length || d === P.length)
              for (o = $.length - 1, d = P.length - 1; 1 <= o && 0 <= d && $[o] !== P[d]; )
                d--;
            for (; 1 <= o && 0 <= d; o--, d--)
              if ($[o] !== P[d]) {
                if (o !== 1 || d !== 1)
                  do
                    if (o--, d--, 0 > d || $[o] !== P[d]) {
                      var at = `
` + $[o].replace(" at new ", " at ");
                      return t.displayName && at.includes("<anonymous>") && (at = at.replace("<anonymous>", t.displayName)), at;
                    }
                  while (1 <= o && 0 <= d);
                break;
              }
          }
        } finally {
          To = !1, Error.prepareStackTrace = l;
        }
        return (l = t ? t.displayName || t.name : "") ? W(l) : "";
      }
      function A(t, e) {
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
            e += A(t, l), l = t, t = t.return;
          while (t);
          return e;
        } catch (o) {
          return `
Error generating stack: ` + o.message + `
` + o.stack;
        }
      }
      function U(t, e) {
        if (typeof t == "object" && t !== null) {
          var l = Rf.get(t);
          return l !== void 0 ? l : (e = {
            value: t,
            source: e,
            stack: V(e)
          }, Rf.set(t, e), e);
        }
        return {
          value: t,
          source: e,
          stack: V(e)
        };
      }
      function G(t, e) {
        Wa[Fa++] = Ql, Wa[Fa++] = oi, oi = t, Ql = e;
      }
      function j(t, e, l) {
        Xe[Ze++] = hn, Xe[Ze++] = gn, Xe[Ze++] = Fn, Fn = t;
        var o = hn;
        t = gn;
        var d = 32 - Ue(o) - 1;
        o &= ~(1 << d), l += 1;
        var m = 32 - Ue(e) + d;
        if (30 < m) {
          var _ = d - d % 5;
          m = (o & (1 << _) - 1).toString(32), o >>= _, d -= _, hn = 1 << 32 - Ue(e) + d | l << d | o, gn = m + t;
        } else
          hn = 1 << m | l << d | o, gn = t;
      }
      function F(t) {
        t.return !== null && (G(t, 1), j(t, 1, 0));
      }
      function tt(t) {
        for (; t === oi; )
          oi = Wa[--Fa], Wa[Fa] = null, Ql = Wa[--Fa], Wa[Fa] = null;
        for (; t === Fn; )
          Fn = Xe[--Ze], Xe[Ze] = null, gn = Xe[--Ze], Xe[Ze] = null, hn = Xe[--Ze], Xe[Ze] = null;
      }
      function lt(t, e) {
        Xe[Ze++] = hn, Xe[Ze++] = gn, Xe[Ze++] = Fn, hn = e.id, gn = e.overflow, Fn = t;
      }
      function rt(t, e) {
        N(In, e), N(Xl, t), N(fe, null), t = Dg(e), S(fe), N(fe, t);
      }
      function ft() {
        S(fe), S(Xl), S(In);
      }
      function St(t) {
        t.memoizedState !== null && N(ci, t);
        var e = fe.current, l = Bg(e, t.type);
        e !== l && (N(Xl, t), N(fe, l));
      }
      function Wt(t) {
        Xl.current === t && (S(fe), S(Xl)), ci.current === t && (S(ci), jn ? Ea._currentValue = Xa : Ea._currentValue2 = Xa);
      }
      function bt(t) {
        var e = Error(
          s(
            418,
            1 < arguments.length && arguments[1] !== void 0 && arguments[1] ? "text" : "HTML",
            ""
          )
        );
        throw ha(U(e, t)), Co;
      }
      function cn(t, e) {
        if (!xe) throw Error(s(175));
        B0(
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
        if (le ? e !== 3 && e !== 27 && (e !== 5 || xf(t.type) && !ai(t.type, t.memoizedProps)) && Yt && bt(t) : e !== 3 && (e !== 5 || xf(t.type) && !ai(t.type, t.memoizedProps)) && Yt && bt(t), un(t), e === 13) {
          if (!xe) throw Error(s(316));
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(s(317));
          Yt = G0(t);
        } else if (e === 31) {
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(s(317));
          Yt = L0(t);
        } else
          Yt = le && e === 27 ? N0(
            t.type,
            Yt
          ) : me ? yf(t.stateNode) : null;
        return !0;
      }
      function ze() {
        xe && (Yt = me = null, Ct = !1);
      }
      function Oe() {
        var t = Pn;
        return t !== null && (Ae === null ? Ae = t : Ae.push.apply(
          Ae,
          t
        ), Pn = null), t;
      }
      function ha(t) {
        Pn === null ? Pn = [t] : Pn.push(t);
      }
      function dn(t, e, l) {
        jn ? (N(ui, e._currentValue), e._currentValue = l) : (N(ui, e._currentValue2), e._currentValue2 = l);
      }
      function Pe(t) {
        var e = ui.current;
        jn ? t._currentValue = e : t._currentValue2 = e, S(ui);
      }
      function qt(t, e, l) {
        for (; t !== null; ) {
          var o = t.alternate;
          if ((t.childLanes & e) !== e ? (t.childLanes |= e, o !== null && (o.childLanes |= e)) : o !== null && (o.childLanes & e) !== e && (o.childLanes |= e), t === l) break;
          t = t.return;
        }
      }
      function Nl(t, e, l, o) {
        var d = t.child;
        for (d !== null && (d.return = t); d !== null; ) {
          var m = d.dependencies;
          if (m !== null) {
            var _ = d.child;
            m = m.firstContext;
            t: for (; m !== null; ) {
              var O = m;
              m = d;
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
          } else if (d.tag === 18) {
            if (_ = d.return, _ === null) throw Error(s(341));
            _.lanes |= l, m = _.alternate, m !== null && (m.lanes |= l), qt(_, l, t), _ = null;
          } else _ = d.child;
          if (_ !== null) _.return = d;
          else
            for (_ = d; _ !== null; ) {
              if (_ === t) {
                _ = null;
                break;
              }
              if (d = _.sibling, d !== null) {
                d.return = _.return, _ = d;
                break;
              }
              _ = _.return;
            }
          d = _;
        }
      }
      function fn(t, e, l, o) {
        t = null;
        for (var d = e, m = !1; d !== null; ) {
          if (!m) {
            if ((d.flags & 524288) !== 0) m = !0;
            else if ((d.flags & 262144) !== 0) break;
          }
          if (d.tag === 10) {
            var _ = d.alternate;
            if (_ === null) throw Error(s(387));
            if (_ = _.memoizedProps, _ !== null) {
              var O = d.type;
              Le(d.pendingProps.value, _.value) || (t !== null ? t.push(O) : t = [O]);
            }
          } else if (d === ci.current) {
            if (_ = d.alternate, _ === null) throw Error(s(387));
            _.memoizedState.memoizedState !== d.memoizedState.memoizedState && (t !== null ? t.push(Ea) : t = [Ea]);
          }
          d = d.return;
        }
        t !== null && Nl(
          e,
          t,
          l,
          o
        ), e.flags |= 262144;
      }
      function Ua(t) {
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
        Na = t, On = null, t = t.dependencies, t !== null && (t.firstContext = null);
      }
      function Pt(t) {
        return ba(Na, t);
      }
      function ga(t, e) {
        return Na === null && wn(t), ba(t, e);
      }
      function ba(t, e) {
        var l = jn ? e._currentValue : e._currentValue2;
        if (e = { context: e, memoizedValue: l, next: null }, On === null) {
          if (t === null) throw Error(s(308));
          On = e, t.dependencies = { lanes: 0, firstContext: e }, t.flags |= 524288;
        } else On = On.next = e;
        return l;
      }
      function _n() {
        return {
          controller: new hb(),
          data: /* @__PURE__ */ new Map(),
          refCount: 0
        };
      }
      function Te(t) {
        t.refCount--, t.refCount === 0 && gb(bb, function() {
          t.controller.abort();
        });
      }
      function kn() {
      }
      function Re(t) {
        t !== Ia && t.next === null && (Ia === null ? di = Ia = t : Ia = Ia.next = t), fi = !0, Mo || (Mo = !0, ds());
      }
      function Yn(t, e) {
        if (!jo && fi) {
          jo = !0;
          do
            for (var l = !1, o = di; o !== null; ) {
              if (t !== 0) {
                var d = o.pendingLanes;
                if (d === 0) var m = 0;
                else {
                  var _ = o.suspendedLanes, O = o.pingedLanes;
                  m = (1 << 31 - Ue(42 | t) + 1) - 1, m &= d & ~(_ & ~O), m = m & 201326741 ? m & 201326741 | 1 : m ? m | 2 : 0;
                }
                m !== 0 && (l = !0, Cr(o, m));
              } else
                m = Tt, m = K(
                  o,
                  o === Bt ? m : 0,
                  o.cancelPendingCommit !== null || o.timeoutHandle !== Sa
                ), (m & 3) === 0 || k(o, m) || (l = !0, Cr(o, m));
              o = o.next;
            }
          while (l);
          jo = !1;
        }
      }
      function Nr() {
        Sn();
      }
      function Sn() {
        fi = Mo = !1;
        var t = 0;
        za !== 0 && Qg() && (t = za);
        for (var e = Me(), l = null, o = di; o !== null; ) {
          var d = o.next, m = zr(o, e);
          m === 0 ? (o.next = null, l === null ? di = d : l.next = d, d === null && (Ia = l)) : (l = o, (t !== 0 || (m & 3) !== 0) && (fi = !0)), o = d;
        }
        re !== 0 && re !== 5 || Yn(t), za !== 0 && (za = 0);
      }
      function zr(t, e) {
        for (var l = t.suspendedLanes, o = t.pingedLanes, d = t.expirationTimes, m = t.pendingLanes & -62914561; 0 < m; ) {
          var _ = 31 - Ue(m), O = 1 << _, $ = d[_];
          $ === -1 ? ((O & l) === 0 || (O & o) !== 0) && (d[_] = Y(O, e)) : $ <= e && (t.expiredLanes |= O), m &= ~O;
        }
        if (e = Bt, l = Tt, l = K(
          t,
          t === e ? l : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== Sa
        ), o = t.callbackNode, l === 0 || t === e && (Rt === 2 || Rt === 9) || t.cancelPendingCommit !== null)
          return o !== null && o !== null && Eo(o), t.callbackNode = null, t.callbackPriority = 0;
        if ((l & 3) === 0 || k(t, l)) {
          if (e = l & -l, e === t.callbackPriority) return e;
          switch (o !== null && Eo(o), M(l)) {
            case 2:
            case 8:
              l = ub;
              break;
            case 32:
              l = No;
              break;
            case 268435456:
              l = db;
              break;
            default:
              l = No;
          }
          return o = Tr.bind(null, t), l = si(l, o), t.callbackPriority = e, t.callbackNode = l, e;
        }
        return o !== null && o !== null && Eo(o), t.callbackPriority = 2, t.callbackNode = null, 2;
      }
      function Tr(t, e) {
        if (re !== 0 && re !== 5)
          return t.callbackNode = null, t.callbackPriority = 0, null;
        var l = t.callbackNode;
        if (Ll() && t.callbackNode !== l)
          return null;
        var o = Tt;
        return o = K(
          t,
          t === Bt ? o : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== Sa
        ), o === 0 ? null : (Od(t, o, e), zr(t, Me()), t.callbackNode != null && t.callbackNode === l ? Tr.bind(null, t) : null);
      }
      function Cr(t, e) {
        if (Ll()) return null;
        Od(t, e, !0);
      }
      function ds() {
        Ig ? Pg(function() {
          (Nt & 6) !== 0 ? si(
            jf,
            Nr
          ) : Sn();
        }) : si(
          jf,
          Nr
        );
      }
      function zl() {
        if (za === 0) {
          var t = Pa;
          t === 0 && (t = li, li <<= 1, (li & 261888) === 0 && (li = 256)), za = t;
        }
        return za;
      }
      function fs(t, e) {
        if (Zl === null) {
          var l = Zl = [];
          Ao = 0, Pa = zl(), tl = {
            status: "pending",
            value: void 0,
            then: function(o) {
              l.push(o);
            }
          };
        }
        return Ao++, e.then(Mr, Mr), e;
      }
      function Mr() {
        if (--Ao === 0 && Zl !== null) {
          tl !== null && (tl.status = "fulfilled");
          var t = Zl;
          Zl = null, Pa = 0, tl = null;
          for (var e = 0; e < t.length; e++) (0, t[e])();
        }
      }
      function ms(t, e) {
        var l = [], o = {
          status: "pending",
          value: null,
          reason: null,
          then: function(d) {
            l.push(d);
          }
        };
        return t.then(
          function() {
            o.status = "fulfilled", o.value = e;
            for (var d = 0; d < l.length; d++) (0, l[d])(e);
          },
          function(d) {
            for (o.status = "rejected", o.reason = d, d = 0; d < l.length; d++)
              (0, l[d])(void 0);
          }
        ), o;
      }
      function Tl() {
        var t = Ta.current;
        return t !== null ? t : Bt.pooledCache;
      }
      function qa(t, e) {
        e === null ? N(Ta, Ta.current) : N(Ta, e.pool);
      }
      function jr() {
        var t = Tl();
        return t === null ? null : {
          parent: jn ? Kt._currentValue : Kt._currentValue2,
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
          var d = l[o];
          if (!pb.call(e, d) || !Le(t[d], e[d]))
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
                    var d = e;
                    d.status = "fulfilled", d.value = o;
                  }
                },
                function(o) {
                  if (e.status === "pending") {
                    var d = e;
                    d.status = "rejected", d.reason = o;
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
            throw Ca = e, el;
        }
      }
      function vt(t) {
        try {
          var e = t._init;
          return e(t._payload);
        } catch (l) {
          throw l !== null && typeof l == "object" && typeof l.then == "function" ? (Ca = l, el) : l;
        }
      }
      function Gt() {
        if (Ca === null) throw Error(s(459));
        var t = Ca;
        return Ca = null, t;
      }
      function En(t) {
        if (t === el || t === mi)
          throw Error(s(483));
      }
      function Zt(t) {
        var e = Jl;
        return Jl += 1, nl === null && (nl = []), _t(nl, t, e);
      }
      function tn(t, e) {
        e = e.props.ref, t.ref = e !== void 0 ? e : null;
      }
      function Ar(t, e) {
        throw e.$$typeof === Mg ? Error(s(525)) : (t = Object.prototype.toString.call(e), Error(
          s(
            31,
            t === "[object Object]" ? "object with keys {" + Object.keys(e).join(", ") + "}" : t
          )
        ));
      }
      function lu(t) {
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
        function d(Q, L) {
          return Q = Mn(Q, L), Q.index = 0, Q.sibling = null, Q;
        }
        function m(Q, L, J) {
          return Q.index = J, t ? (J = Q.alternate, J !== null ? (J = J.index, J < L ? (Q.flags |= 67108866, L) : J) : (Q.flags |= 67108866, L)) : (Q.flags |= 1048576, L);
        }
        function _(Q) {
          return t && Q.alternate === null && (Q.flags |= 67108866), Q;
        }
        function O(Q, L, J, nt) {
          return L === null || L.tag !== 6 ? (L = oo(J, Q.mode, nt), L.return = Q, L) : (L = d(L, J), L.return = Q, L);
        }
        function $(Q, L, J, nt) {
          var pt = J.type;
          return pt === Qa ? at(
            Q,
            L,
            J.props.children,
            nt,
            J.key
          ) : L !== null && (L.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === Wn && vt(pt) === L.type) ? (L = d(L, J.props), tn(L, J), L.return = Q, L) : (L = ti(
            J.type,
            J.key,
            J.props,
            null,
            Q.mode,
            nt
          ), tn(L, J), L.return = Q, L);
        }
        function P(Q, L, J, nt) {
          return L === null || L.tag !== 4 || L.stateNode.containerInfo !== J.containerInfo || L.stateNode.implementation !== J.implementation ? (L = co(J, Q.mode, nt), L.return = Q, L) : (L = d(L, J.children || []), L.return = Q, L);
        }
        function at(Q, L, J, nt, pt) {
          return L === null || L.tag !== 7 ? (L = ka(
            J,
            Q.mode,
            nt,
            pt
          ), L.return = Q, L) : (L = d(L, J), L.return = Q, L);
        }
        function et(Q, L, J) {
          if (typeof L == "string" && L !== "" || typeof L == "number" || typeof L == "bigint")
            return L = oo(
              "" + L,
              Q.mode,
              J
            ), L.return = Q, L;
          if (typeof L == "object" && L !== null) {
            switch (L.$$typeof) {
              case ei:
                return J = ti(
                  L.type,
                  L.key,
                  L.props,
                  null,
                  Q.mode,
                  J
                ), tn(J, L), J.return = Q, J;
              case Va:
                return L = co(
                  L,
                  Q.mode,
                  J
                ), L.return = Q, L;
              case Wn:
                return L = vt(L), et(Q, L, J);
            }
            if (ni(L) || b(L))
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
            Ar(Q, L);
          }
          return null;
        }
        function st(Q, L, J, nt) {
          var pt = L !== null ? L.key : null;
          if (typeof J == "string" && J !== "" || typeof J == "number" || typeof J == "bigint")
            return pt !== null ? null : O(Q, L, "" + J, nt);
          if (typeof J == "object" && J !== null) {
            switch (J.$$typeof) {
              case ei:
                return J.key === pt ? $(Q, L, J, nt) : null;
              case Va:
                return J.key === pt ? P(Q, L, J, nt) : null;
              case Wn:
                return J = vt(J), st(Q, L, J, nt);
            }
            if (ni(J) || b(J))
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
            Ar(Q, J);
          }
          return null;
        }
        function xt(Q, L, J, nt, pt) {
          if (typeof nt == "string" && nt !== "" || typeof nt == "number" || typeof nt == "bigint")
            return Q = Q.get(J) || null, O(L, Q, "" + nt, pt);
          if (typeof nt == "object" && nt !== null) {
            switch (nt.$$typeof) {
              case ei:
                return Q = Q.get(
                  nt.key === null ? J : nt.key
                ) || null, $(L, Q, nt, pt);
              case Va:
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
            if (ni(nt) || b(nt))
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
            Ar(L, nt);
          }
          return null;
        }
        function pe(Q, L, J, nt) {
          for (var pt = null, Vt = null, gt = L, At = L = 0, ue = null; gt !== null && At < J.length; At++) {
            gt.index > At ? (ue = gt, gt = null) : ue = gt.sibling;
            var Ot = st(
              Q,
              gt,
              J[At],
              nt
            );
            if (Ot === null) {
              gt === null && (gt = ue);
              break;
            }
            t && gt && Ot.alternate === null && e(Q, gt), L = m(Ot, L, At), Vt === null ? pt = Ot : Vt.sibling = Ot, Vt = Ot, gt = ue;
          }
          if (At === J.length)
            return l(Q, gt), Ct && G(Q, At), pt;
          if (gt === null) {
            for (; At < J.length; At++)
              gt = et(Q, J[At], nt), gt !== null && (L = m(
                gt,
                L,
                At
              ), Vt === null ? pt = gt : Vt.sibling = gt, Vt = gt);
            return Ct && G(Q, At), pt;
          }
          for (gt = o(gt); At < J.length; At++)
            ue = xt(
              gt,
              Q,
              At,
              J[At],
              nt
            ), ue !== null && (t && ue.alternate !== null && gt.delete(
              ue.key === null ? At : ue.key
            ), L = m(
              ue,
              L,
              At
            ), Vt === null ? pt = ue : Vt.sibling = ue, Vt = ue);
          return t && gt.forEach(function(ra) {
            return e(Q, ra);
          }), Ct && G(Q, At), pt;
        }
        function er(Q, L, J, nt) {
          if (J == null) throw Error(s(151));
          for (var pt = null, Vt = null, gt = L, At = L = 0, ue = null, Ot = J.next(); gt !== null && !Ot.done; At++, Ot = J.next()) {
            gt.index > At ? (ue = gt, gt = null) : ue = gt.sibling;
            var ra = st(Q, gt, Ot.value, nt);
            if (ra === null) {
              gt === null && (gt = ue);
              break;
            }
            t && gt && ra.alternate === null && e(Q, gt), L = m(ra, L, At), Vt === null ? pt = ra : Vt.sibling = ra, Vt = ra, gt = ue;
          }
          if (Ot.done)
            return l(Q, gt), Ct && G(Q, At), pt;
          if (gt === null) {
            for (; !Ot.done; At++, Ot = J.next())
              Ot = et(Q, Ot.value, nt), Ot !== null && (L = m(
                Ot,
                L,
                At
              ), Vt === null ? pt = Ot : Vt.sibling = Ot, Vt = Ot);
            return Ct && G(Q, At), pt;
          }
          for (gt = o(gt); !Ot.done; At++, Ot = J.next())
            Ot = xt(
              gt,
              Q,
              At,
              Ot.value,
              nt
            ), Ot !== null && (t && Ot.alternate !== null && gt.delete(Ot.key === null ? At : Ot.key), L = m(Ot, L, At), Vt === null ? pt = Ot : Vt.sibling = Ot, Vt = Ot);
          return t && gt.forEach(function(wb) {
            return e(Q, wb);
          }), Ct && G(Q, At), pt;
        }
        function Oa(Q, L, J, nt) {
          if (typeof J == "object" && J !== null && J.type === Qa && J.key === null && (J = J.props.children), typeof J == "object" && J !== null) {
            switch (J.$$typeof) {
              case ei:
                t: {
                  for (var pt = J.key; L !== null; ) {
                    if (L.key === pt) {
                      if (pt = J.type, pt === Qa) {
                        if (L.tag === 7) {
                          l(
                            Q,
                            L.sibling
                          ), nt = d(
                            L,
                            J.props.children
                          ), nt.return = Q, Q = nt;
                          break t;
                        }
                      } else if (L.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === Wn && vt(pt) === L.type) {
                        l(
                          Q,
                          L.sibling
                        ), nt = d(L, J.props), tn(nt, J), nt.return = Q, Q = nt;
                        break t;
                      }
                      l(Q, L);
                      break;
                    } else e(Q, L);
                    L = L.sibling;
                  }
                  J.type === Qa ? (nt = ka(
                    J.props.children,
                    Q.mode,
                    nt,
                    J.key
                  ), nt.return = Q, Q = nt) : (nt = ti(
                    J.type,
                    J.key,
                    J.props,
                    null,
                    Q.mode,
                    nt
                  ), tn(nt, J), nt.return = Q, Q = nt);
                }
                return _(Q);
              case Va:
                t: {
                  for (pt = J.key; L !== null; ) {
                    if (L.key === pt)
                      if (L.tag === 4 && L.stateNode.containerInfo === J.containerInfo && L.stateNode.implementation === J.implementation) {
                        l(
                          Q,
                          L.sibling
                        ), nt = d(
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
                  nt = co(J, Q.mode, nt), nt.return = Q, Q = nt;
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
            if (ni(J))
              return pe(
                Q,
                L,
                J,
                nt
              );
            if (b(J)) {
              if (pt = b(J), typeof pt != "function")
                throw Error(s(150));
              return J = pt.call(J), er(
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
            Ar(Q, J);
          }
          return typeof J == "string" && J !== "" || typeof J == "number" || typeof J == "bigint" ? (J = "" + J, L !== null && L.tag === 6 ? (l(Q, L.sibling), nt = d(L, J), nt.return = Q, Q = nt) : (l(Q, L), nt = oo(J, Q.mode, nt), nt.return = Q, Q = nt), _(Q)) : l(Q, L);
        }
        return function(Q, L, J, nt) {
          try {
            Jl = 0;
            var pt = Oa(
              Q,
              L,
              J,
              nt
            );
            return nl = null, pt;
          } catch (gt) {
            if (gt === el || gt === mi) throw gt;
            var Vt = r(29, gt, null, Q.mode);
            return Vt.lanes = nt, Vt.return = Q, Vt;
          } finally {
          }
        };
      }
      function Or() {
        for (var t = al, e = Ro = al = 0; e < t; ) {
          var l = $e[e];
          $e[e++] = null;
          var o = $e[e];
          $e[e++] = null;
          var d = $e[e];
          $e[e++] = null;
          var m = $e[e];
          if ($e[e++] = null, o !== null && d !== null) {
            var _ = o.pending;
            _ === null ? d.next = d : (d.next = _.next, _.next = d), o.pending = d;
          }
          m !== 0 && ru(l, d, m);
        }
      }
      function Rr(t, e, l, o) {
        $e[al++] = t, $e[al++] = e, $e[al++] = l, $e[al++] = o, Ro |= o, t.lanes |= o, t = t.alternate, t !== null && (t.lanes |= o);
      }
      function ps(t, e, l, o) {
        return Rr(t, e, l, o), Dr(t);
      }
      function ya(t, e) {
        return Rr(t, null, null, e), Dr(t);
      }
      function ru(t, e, l) {
        t.lanes |= l;
        var o = t.alternate;
        o !== null && (o.lanes |= l);
        for (var d = !1, m = t.return; m !== null; )
          m.childLanes |= l, o = m.alternate, o !== null && (o.childLanes |= l), m.tag === 22 && (t = m.stateNode, t === null || t._visibility & 1 || (d = !0)), t = m, m = m.return;
        return t.tag === 3 ? (m = t.stateNode, d && e !== null && (d = 31 - Ue(l), t = m.hiddenUpdates, o = t[d], o === null ? t[d] = [e] : o.push(e), e.lane = l | 536870912), m) : null;
      }
      function Dr(t) {
        if (50 < tr)
          throw tr = 0, Xo = null, Error(s(185));
        for (var e = t.return; e !== null; )
          t = e, e = t.return;
        return t.tag === 3 ? t.stateNode : null;
      }
      function hs(t) {
        t.updateQueue = {
          baseState: t.memoizedState,
          firstBaseUpdate: null,
          lastBaseUpdate: null,
          shared: { pending: null, lanes: 0, hiddenCallbacks: null },
          callbacks: null
        };
      }
      function gs(t, e) {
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
          var d = o.pending;
          return d === null ? e.next = e : (e.next = d.next, d.next = e), o.pending = e, e = Dr(t), ru(t, null, l), e;
        }
        return Rr(t, o, e, l), Dr(t);
      }
      function Cl(t, e, l) {
        if (e = e.updateQueue, e !== null && (e = e.shared, (l & 4194048) !== 0)) {
          var o = e.lanes;
          o &= t.pendingLanes, l |= o, e.lanes = l, x(t, l);
        }
      }
      function bs(t, e) {
        var l = t.updateQueue, o = t.alternate;
        if (o !== null && (o = o.updateQueue, l === o)) {
          var d = null, m = null;
          if (l = l.firstBaseUpdate, l !== null) {
            do {
              var _ = {
                lane: l.lane,
                tag: l.tag,
                payload: l.payload,
                callback: null,
                next: null
              };
              m === null ? d = m = _ : m = m.next = _, l = l.next;
            } while (l !== null);
            m === null ? d = m = e : m = m.next = e;
          } else d = m = e;
          l = {
            baseState: o.baseState,
            firstBaseUpdate: d,
            lastBaseUpdate: m,
            shared: o.shared,
            callbacks: o.callbacks
          }, t.updateQueue = l;
          return;
        }
        t = l.lastBaseUpdate, t === null ? l.firstBaseUpdate = e : t.next = e, l.lastBaseUpdate = e;
      }
      function Ml() {
        if (Do) {
          var t = tl;
          if (t !== null) throw t;
        }
      }
      function jl(t, e, l, o) {
        Do = !1;
        var d = t.updateQueue;
        ta = !1;
        var m = d.firstBaseUpdate, _ = d.lastBaseUpdate, O = d.shared.pending;
        if (O !== null) {
          d.shared.pending = null;
          var $ = O, P = $.next;
          $.next = null, _ === null ? m = P : _.next = P, _ = $;
          var at = t.alternate;
          at !== null && (at = at.updateQueue, O = at.lastBaseUpdate, O !== _ && (O === null ? at.firstBaseUpdate = P : O.next = P, at.lastBaseUpdate = $));
        }
        if (m !== null) {
          var et = d.baseState;
          _ = 0, at = P = $ = null, O = m;
          do {
            var st = O.lane & -536870913, xt = st !== O.lane;
            if (xt ? (Tt & st) === st : (o & st) === st) {
              st !== 0 && st === Pa && (Do = !0), at !== null && (at = at.next = {
                lane: 0,
                tag: O.tag,
                payload: O.payload,
                callback: null,
                next: null
              });
              t: {
                var pe = t, er = O;
                st = e;
                var Oa = l;
                switch (er.tag) {
                  case 1:
                    if (pe = er.payload, typeof pe == "function") {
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
                    if (pe = er.payload, st = typeof pe == "function" ? pe.call(Oa, et, st) : pe, st == null) break t;
                    et = fo({}, et, st);
                    break t;
                  case 2:
                    ta = !0;
                }
              }
              st = O.callback, st !== null && (t.flags |= 64, xt && (t.flags |= 8192), xt = d.callbacks, xt === null ? d.callbacks = [st] : xt.push(st));
            } else
              xt = {
                lane: st,
                tag: O.tag,
                payload: O.payload,
                callback: O.callback,
                next: null
              }, at === null ? (P = at = xt, $ = et) : at = at.next = xt, _ |= st;
            if (O = O.next, O === null) {
              if (O = d.shared.pending, O === null)
                break;
              xt = O, O = xt.next, xt.next = null, d.lastBaseUpdate = xt, d.shared.pending = null;
            }
          } while (!0);
          at === null && ($ = et), d.baseState = $, d.firstBaseUpdate = P, d.lastBaseUpdate = at, m === null && (d.shared.lanes = 0), na |= _, t.lanes = _, t.memoizedState = et;
        }
      }
      function iu(t, e) {
        if (typeof t != "function")
          throw Error(s(191, t));
        t.call(e);
      }
      function su(t, e) {
        var l = t.callbacks;
        if (l !== null)
          for (t.callbacks = null, t = 0; t < l.length; t++)
            iu(l[t], e);
      }
      function ou(t, e) {
        t = Bn, N(hi, t), N(ll, e), Bn = t | e.baseLanes;
      }
      function vs() {
        N(hi, Bn), N(ll, ll.current);
      }
      function ys() {
        Bn = hi.current, S(ll), S(hi);
      }
      function Qn(t) {
        var e = t.alternate;
        N(It, It.current & 1), N(Ge, t), We === null && (e === null || ll.current !== null || e.memoizedState !== null) && (We = t);
      }
      function xs(t) {
        N(It, It.current), N(Ge, t), We === null && (We = t);
      }
      function cu(t) {
        t.tag === 22 ? (N(It, It.current), N(Ge, t), We === null && (We = t)) : Xn();
      }
      function Xn() {
        N(It, It.current), N(Ge, Ge.current);
      }
      function De(t) {
        S(Ge), We === t && (We = null), S(It);
      }
      function Br(t) {
        for (var e = t; e !== null; ) {
          if (e.tag === 13) {
            var l = e.memoizedState;
            if (l !== null && (l = l.dehydrated, l === null || wo(l) || _o(l)))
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
      function ws(t, e) {
        if (e === null) return !1;
        for (var l = 0; l < e.length && l < t.length; l++)
          if (!Le(t[l], e[l])) return !1;
        return !0;
      }
      function _s(t, e, l, o, d, m) {
        return Rn = m, wt = e, e.memoizedState = null, e.updateQueue = null, e.lanes = 0, mt.H = t === null || t.memoizedState === null ? Hf : Bo, ja = !1, m = l(o, d), ja = !1, rl && (m = du(
          e,
          l,
          o,
          d
        )), uu(t), m;
      }
      function uu(t) {
        mt.H = Wl;
        var e = Dt !== null && Dt.next !== null;
        if (Rn = 0, te = Dt = wt = null, gi = !1, $l = 0, il = null, e) throw Error(s(300));
        t === null || ee || (t = t.dependencies, t !== null && Ua(t) && (ee = !0));
      }
      function du(t, e, l, o) {
        wt = t;
        var d = 0;
        do {
          if (rl && (il = null), $l = 0, rl = !1, 25 <= d) throw Error(s(301));
          if (d += 1, te = Dt = null, t.updateQueue != null) {
            var m = t.updateQueue;
            m.lastEffect = null, m.events = null, m.stores = null, m.memoCache != null && (m.memoCache.index = 0);
          }
          mt.H = Uf, m = e(l, o);
        } while (rl);
        return m;
      }
      function ig() {
        var t = mt.H, e = t.useState()[0];
        return e = typeof e.then == "function" ? Al(e) : e, t = t.useState()[0], (Dt !== null ? Dt.memoizedState : null) !== t && (wt.flags |= 1024), e;
      }
      function ks() {
        var t = bi !== 0;
        return bi = 0, t;
      }
      function Ss(t, e, l) {
        e.updateQueue = t.updateQueue, e.flags &= -2053, t.lanes &= ~l;
      }
      function Es(t) {
        if (gi) {
          for (t = t.memoizedState; t !== null; ) {
            var e = t.queue;
            e !== null && (e.pending = null), t = t.next;
          }
          gi = !1;
        }
        Rn = 0, te = Dt = wt = null, rl = !1, $l = bi = 0, il = null;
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
      function Hr() {
        return { lastEffect: null, events: null, stores: null, memoCache: null };
      }
      function Al(t) {
        var e = $l;
        return $l += 1, il === null && (il = []), t = _t(il, t, e), e = wt, (te === null ? e.memoizedState : te.next) === null && (e = e.alternate, mt.H = e === null || e.memoizedState === null ? Hf : Bo), t;
      }
      function Ur(t) {
        if (t !== null && typeof t == "object") {
          if (typeof t.then == "function") return Al(t);
          if (t.$$typeof === $n) return Pt(t);
        }
        throw Error(s(438, String(t)));
      }
      function Ns(t) {
        var e = null, l = wt.updateQueue;
        if (l !== null && (e = l.memoCache), e == null) {
          var o = wt.alternate;
          o !== null && (o = o.updateQueue, o !== null && (o = o.memoCache, o != null && (e = {
            data: o.data.map(function(d) {
              return d.slice();
            }),
            index: 0
          })));
        }
        if (e == null && (e = { data: [], index: 0 }), l === null && (l = Hr(), wt.updateQueue = l), l.memoCache = e, l = e.data[e.index], l === void 0)
          for (l = e.data[e.index] = Array(t), o = 0; o < t; o++)
            l[o] = jg;
        return e.index++, l;
      }
      function Nn(t, e) {
        return typeof e == "function" ? e(t) : e;
      }
      function qr(t) {
        var e = Ft();
        return zs(e, Dt, t);
      }
      function zs(t, e, l) {
        var o = t.queue;
        if (o === null) throw Error(s(311));
        o.lastRenderedReducer = l;
        var d = t.baseQueue, m = o.pending;
        if (m !== null) {
          if (d !== null) {
            var _ = d.next;
            d.next = m.next, m.next = _;
          }
          e.baseQueue = d = m, o.pending = null;
        }
        if (m = t.baseState, d === null) t.memoizedState = m;
        else {
          e = d.next;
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
                }), et === Pa && (at = !0);
              else if ((Rn & st) === st) {
                P = P.next, st === Pa && (at = !0);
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
              et = P.action, ja && l(m, et), m = P.hasEagerState ? P.eagerState : l(m, et);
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
          if ($ === null ? _ = m : $.next = O, !Le(m, t.memoizedState) && (ee = !0, at && (l = tl, l !== null)))
            throw l;
          t.memoizedState = m, t.baseState = _, t.baseQueue = $, o.lastRenderedState = m;
        }
        return d === null && (o.lanes = 0), [t.memoizedState, o.dispatch];
      }
      function Ts(t) {
        var e = Ft(), l = e.queue;
        if (l === null) throw Error(s(311));
        l.lastRenderedReducer = t;
        var o = l.dispatch, d = l.pending, m = e.memoizedState;
        if (d !== null) {
          l.pending = null;
          var _ = d = d.next;
          do
            m = t(m, _.action), _ = _.next;
          while (_ !== d);
          Le(m, e.memoizedState) || (ee = !0), e.memoizedState = m, e.baseQueue === null && (e.baseState = m), l.lastRenderedState = m;
        }
        return [m, o];
      }
      function fu(t, e, l) {
        var o = wt, d = Ft(), m = Ct;
        if (m) {
          if (l === void 0)
            throw Error(s(407));
          l = l();
        } else l = e();
        var _ = !Le(
          (Dt || d).memoizedState,
          l
        );
        if (_ && (d.memoizedState = l, ee = !0), d = d.queue, js(hu.bind(null, o, d, t), [
          t
        ]), d.getSnapshot !== e || _ || te !== null && te.memoizedState.tag & 1) {
          if (o.flags |= 2048, La(
            9,
            { destroy: void 0 },
            pu.bind(
              null,
              o,
              d,
              l,
              e
            ),
            null
          ), Bt === null) throw Error(s(349));
          m || (Rn & 127) !== 0 || mu(o, e, l);
        }
        return l;
      }
      function mu(t, e, l) {
        t.flags |= 16384, t = { getSnapshot: e, value: l }, e = wt.updateQueue, e === null ? (e = Hr(), wt.updateQueue = e, e.stores = [t]) : (l = e.stores, l === null ? e.stores = [t] : l.push(t));
      }
      function pu(t, e, l, o) {
        e.value = l, e.getSnapshot = o, gu(e) && bu(t);
      }
      function hu(t, e, l) {
        return l(function() {
          gu(e) && bu(t);
        });
      }
      function gu(t) {
        var e = t.getSnapshot;
        t = t.value;
        try {
          var l = e();
          return !Le(t, l);
        } catch {
          return !0;
        }
      }
      function bu(t) {
        var e = ya(t, 2);
        e !== null && Ce(e, t, 2);
      }
      function Cs(t) {
        var e = _e();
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
        return e.memoizedState = e.baseState = t, e.queue = {
          pending: null,
          lanes: 0,
          dispatch: null,
          lastRenderedReducer: Nn,
          lastRenderedState: t
        }, e;
      }
      function vu(t, e, l, o) {
        return t.baseState = l, zs(
          t,
          Dt,
          typeof o == "function" ? o : Nn
        );
      }
      function sg(t, e, l, o, d) {
        if (Yr(t)) throw Error(s(485));
        if (t = e.action, t !== null) {
          var m = {
            payload: d,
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
          mt.T !== null ? l(!0) : m.isTransition = !1, o(m), l = e.pending, l === null ? (m.next = e.pending = m, yu(e, m)) : (m.next = l.next, e.pending = l.next = m);
        }
      }
      function yu(t, e) {
        var l = e.action, o = e.payload, d = t.state;
        if (e.isTransition) {
          var m = mt.T, _ = {};
          mt.T = _;
          try {
            var O = l(d, o), $ = mt.S;
            $ !== null && $(_, O), xu(t, e, O);
          } catch (P) {
            Ms(t, e, P);
          } finally {
            m !== null && _.types !== null && (m.types = _.types), mt.T = m;
          }
        } else
          try {
            m = l(d, o), xu(t, e, m);
          } catch (P) {
            Ms(t, e, P);
          }
      }
      function xu(t, e, l) {
        l !== null && typeof l == "object" && typeof l.then == "function" ? l.then(
          function(o) {
            wu(t, e, o);
          },
          function(o) {
            return Ms(t, e, o);
          }
        ) : wu(t, e, l);
      }
      function wu(t, e, l) {
        e.status = "fulfilled", e.value = l, _u(e), t.state = l, e = t.pending, e !== null && (l = e.next, l === e ? t.pending = null : (l = l.next, e.next = l, yu(t, l)));
      }
      function Ms(t, e, l) {
        var o = t.pending;
        if (t.pending = null, o !== null) {
          o = o.next;
          do
            e.status = "rejected", e.reason = l, _u(e), e = e.next;
          while (e !== o);
        }
        t.action = null;
      }
      function _u(t) {
        t = t.listeners;
        for (var e = 0; e < t.length; e++) (0, t[e])();
      }
      function ku(t, e) {
        return e;
      }
      function Su(t, e) {
        if (Ct) {
          var l = Bt.formState;
          if (l !== null) {
            t: {
              var o = wt;
              if (Ct) {
                if (Yt) {
                  var d = S0(
                    Yt,
                    Je
                  );
                  if (d) {
                    Yt = yf(d), o = E0(d);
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
          lastRenderedReducer: ku,
          lastRenderedState: e
        }, l.queue = o, l = Yu.bind(
          null,
          wt,
          o
        ), o.dispatch = l, o = Cs(!1);
        var m = Ds.bind(
          null,
          wt,
          !1,
          o.queue
        );
        return o = _e(), d = {
          state: e,
          dispatch: null,
          action: t,
          pending: null
        }, o.queue = d, l = sg.bind(
          null,
          wt,
          d,
          m,
          l
        ), d.dispatch = l, o.memoizedState = t, [e, l, !1];
      }
      function Eu(t) {
        var e = Ft();
        return Nu(e, Dt, t);
      }
      function Nu(t, e, l) {
        if (e = zs(
          t,
          e,
          ku
        )[0], t = qr(Nn)[0], typeof e == "object" && e !== null && typeof e.then == "function")
          try {
            var o = Al(e);
          } catch (_) {
            throw _ === el ? mi : _;
          }
        else o = e;
        e = Ft();
        var d = e.queue, m = d.dispatch;
        return l !== e.memoizedState && (wt.flags |= 2048, La(
          9,
          { destroy: void 0 },
          og.bind(null, d, l),
          null
        )), [o, m, t];
      }
      function og(t, e) {
        t.action = e;
      }
      function zu(t) {
        var e = Ft(), l = Dt;
        if (l !== null)
          return Nu(e, l, t);
        Ft(), e = e.memoizedState, l = Ft();
        var o = l.queue.dispatch;
        return l.memoizedState = t, [e, o, !1];
      }
      function La(t, e, l, o) {
        return t = { tag: t, create: l, deps: o, inst: e, next: null }, e = wt.updateQueue, e === null && (e = Hr(), wt.updateQueue = e), l = e.lastEffect, l === null ? e.lastEffect = t.next = t : (o = l.next, l.next = t, t.next = o, e.lastEffect = t), t;
      }
      function Tu() {
        return Ft().memoizedState;
      }
      function Lr(t, e, l, o) {
        var d = _e();
        wt.flags |= t, d.memoizedState = La(
          1 | e,
          { destroy: void 0 },
          l,
          o === void 0 ? null : o
        );
      }
      function Gr(t, e, l, o) {
        var d = Ft();
        o = o === void 0 ? null : o;
        var m = d.memoizedState.inst;
        Dt !== null && o !== null && ws(o, Dt.memoizedState.deps) ? d.memoizedState = La(e, m, l, o) : (wt.flags |= t, d.memoizedState = La(
          1 | e,
          m,
          l,
          o
        ));
      }
      function Cu(t, e) {
        Lr(8390656, 8, t, e);
      }
      function js(t, e) {
        Gr(2048, 8, t, e);
      }
      function cg(t) {
        wt.flags |= 4;
        var e = wt.updateQueue;
        if (e === null)
          e = Hr(), wt.updateQueue = e, e.events = [t];
        else {
          var l = e.events;
          l === null ? e.events = [t] : l.push(t);
        }
      }
      function Mu(t) {
        var e = Ft().memoizedState;
        return cg({ ref: e, nextImpl: t }), function() {
          if ((Nt & 2) !== 0)
            throw Error(s(440));
          return e.impl.apply(void 0, arguments);
        };
      }
      function ju(t, e) {
        return Gr(4, 2, t, e);
      }
      function Au(t, e) {
        return Gr(4, 4, t, e);
      }
      function Ou(t, e) {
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
      function Ru(t, e, l) {
        l = l != null ? l.concat([t]) : null, Gr(
          4,
          4,
          Ou.bind(null, e, t),
          l
        );
      }
      function As() {
      }
      function Du(t, e) {
        var l = Ft();
        e = e === void 0 ? null : e;
        var o = l.memoizedState;
        return e !== null && ws(e, o[1]) ? o[0] : (l.memoizedState = [t, e], t);
      }
      function Bu(t, e) {
        var l = Ft();
        e = e === void 0 ? null : e;
        var o = l.memoizedState;
        if (e !== null && ws(e, o[1]))
          return o[0];
        if (o = t(), ja) {
          H(!0);
          try {
            t();
          } finally {
            H(!1);
          }
        }
        return l.memoizedState = [o, e], o;
      }
      function Os(t, e, l) {
        return l === void 0 || (Rn & 1073741824) !== 0 && (Tt & 261930) === 0 ? t.memoizedState = e : (t.memoizedState = l, t = Ad(), wt.lanes |= t, na |= t, l);
      }
      function Hu(t, e, l, o) {
        return Le(l, e) ? l : ll.current !== null ? (t = Os(t, l, o), Le(t, e) || (ee = !0), t) : (Rn & 42) === 0 || (Rn & 1073741824) !== 0 && (Tt & 261930) === 0 ? (ee = !0, t.memoizedState = l) : (t = Ad(), wt.lanes |= t, na |= t, e);
      }
      function Uu(t, e, l, o, d) {
        var m = An();
        oe(
          m !== 0 && 8 > m ? m : 8
        );
        var _ = mt.T, O = {};
        mt.T = O, Ds(t, !1, e, l);
        try {
          var $ = d(), P = mt.S;
          if (P !== null && P(O, $), $ !== null && typeof $ == "object" && typeof $.then == "function") {
            var at = ms(
              $,
              o
            );
            Ol(
              t,
              e,
              at,
              Be(t)
            );
          } else
            Ol(
              t,
              e,
              o,
              Be(t)
            );
        } catch (et) {
          Ol(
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
      function qu(t) {
        var e = t.memoizedState;
        if (e !== null) return e;
        e = {
          memoizedState: Xa,
          baseState: Xa,
          baseQueue: null,
          queue: {
            pending: null,
            lanes: 0,
            dispatch: null,
            lastRenderedReducer: Nn,
            lastRenderedState: Xa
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
      function Rs() {
        return Pt(Ea);
      }
      function Lu() {
        return Ft().memoizedState;
      }
      function Gu() {
        return Ft().memoizedState;
      }
      function ug(t) {
        for (var e = t.return; e !== null; ) {
          switch (e.tag) {
            case 24:
            case 3:
              var l = Be();
              t = Kn(l);
              var o = Vn(e, t, l);
              o !== null && (Ce(o, e, l), Cl(o, e, l)), e = { cache: _n() }, t.payload = e;
              return;
          }
          e = e.return;
        }
      }
      function dg(t, e, l) {
        var o = Be();
        l = {
          lane: o,
          revertLane: 0,
          gesture: null,
          action: l,
          hasEagerState: !1,
          eagerState: null,
          next: null
        }, Yr(t) ? Ku(e, l) : (l = ps(t, e, l, o), l !== null && (Ce(l, t, o), Vu(l, e, o)));
      }
      function Yu(t, e, l) {
        var o = Be();
        Ol(t, e, l, o);
      }
      function Ol(t, e, l, o) {
        var d = {
          lane: o,
          revertLane: 0,
          gesture: null,
          action: l,
          hasEagerState: !1,
          eagerState: null,
          next: null
        };
        if (Yr(t)) Ku(e, d);
        else {
          var m = t.alternate;
          if (t.lanes === 0 && (m === null || m.lanes === 0) && (m = e.lastRenderedReducer, m !== null))
            try {
              var _ = e.lastRenderedState, O = m(_, l);
              if (d.hasEagerState = !0, d.eagerState = O, Le(O, _))
                return Rr(t, e, d, 0), Bt === null && Or(), !1;
            } catch {
            } finally {
            }
          if (l = ps(t, e, d, o), l !== null)
            return Ce(l, t, o), Vu(l, e, o), !0;
        }
        return !1;
      }
      function Ds(t, e, l, o) {
        if (o = {
          lane: 2,
          revertLane: zl(),
          gesture: null,
          action: o,
          hasEagerState: !1,
          eagerState: null,
          next: null
        }, Yr(t)) {
          if (e) throw Error(s(479));
        } else
          e = ps(
            t,
            l,
            o,
            2
          ), e !== null && Ce(e, t, 2);
      }
      function Yr(t) {
        var e = t.alternate;
        return t === wt || e !== null && e === wt;
      }
      function Ku(t, e) {
        rl = gi = !0;
        var l = t.pending;
        l === null ? e.next = e : (e.next = l.next, l.next = e), t.pending = e;
      }
      function Vu(t, e, l) {
        if ((l & 4194048) !== 0) {
          var o = e.lanes;
          o &= t.pendingLanes, l |= o, e.lanes = l, x(t, l);
        }
      }
      function Bs(t, e, l, o) {
        e = t.memoizedState, l = l(o, e), l = l == null ? e : fo({}, e, l), t.memoizedState = l, t.lanes === 0 && (t.updateQueue.baseState = l);
      }
      function Qu(t, e, l, o, d, m, _) {
        return t = t.stateNode, typeof t.shouldComponentUpdate == "function" ? t.shouldComponentUpdate(o, m, _) : e.prototype && e.prototype.isPureReactComponent ? !va(l, o) || !va(d, m) : !0;
      }
      function Xu(t, e, l, o) {
        t = e.state, typeof e.componentWillReceiveProps == "function" && e.componentWillReceiveProps(l, o), typeof e.UNSAFE_componentWillReceiveProps == "function" && e.UNSAFE_componentWillReceiveProps(l, o), e.state !== t && Ho.enqueueReplaceState(e, e.state, null);
      }
      function xa(t, e) {
        var l = e;
        if ("ref" in e) {
          l = {};
          for (var o in e)
            o !== "ref" && (l[o] = e[o]);
        }
        if (t = t.defaultProps) {
          l === e && (l = fo({}, l));
          for (var d in t)
            l[d] === void 0 && (l[d] = t[d]);
        }
        return l;
      }
      function Kr(t, e) {
        try {
          var l = t.onUncaughtError;
          l(e.value, { componentStack: e.stack });
        } catch (o) {
          setTimeout(function() {
            throw o;
          });
        }
      }
      function Zu(t, e, l) {
        try {
          var o = t.onCaughtError;
          o(l.value, {
            componentStack: l.stack,
            errorBoundary: e.tag === 1 ? e.stateNode : null
          });
        } catch (d) {
          setTimeout(function() {
            throw d;
          });
        }
      }
      function Hs(t, e, l) {
        return l = Kn(l), l.tag = 3, l.payload = { element: null }, l.callback = function() {
          Kr(t, e);
        }, l;
      }
      function Ju(t) {
        return t = Kn(t), t.tag = 3, t;
      }
      function $u(t, e, l, o) {
        var d = l.type.getDerivedStateFromError;
        if (typeof d == "function") {
          var m = o.value;
          t.payload = function() {
            return d(m);
          }, t.callback = function() {
            Zu(e, l, o);
          };
        }
        var _ = l.stateNode;
        _ !== null && typeof _.componentDidCatch == "function" && (t.callback = function() {
          Zu(e, l, o), typeof d != "function" && (aa === null ? aa = /* @__PURE__ */ new Set([this]) : aa.add(this));
          var O = o.stack;
          this.componentDidCatch(o.value, {
            componentStack: O !== null ? O : ""
          });
        });
      }
      function fg(t, e, l, o, d) {
        if (l.flags |= 32768, o !== null && typeof o == "object" && typeof o.then == "function") {
          if (e = l.alternate, e !== null && fn(
            e,
            l,
            d,
            !0
          ), l = Ge.current, l !== null) {
            switch (l.tag) {
              case 31:
              case 13:
                return We === null ? Ir() : l.alternate === null && $t === 0 && ($t = 3), l.flags &= -257, l.flags |= 65536, l.lanes = d, o === pi ? l.flags |= 16384 : (e = l.updateQueue, e === null ? l.updateQueue = /* @__PURE__ */ new Set([o]) : e.add(o), io(t, o, d)), !1;
              case 22:
                return l.flags |= 65536, o === pi ? l.flags |= 16384 : (e = l.updateQueue, e === null ? (e = {
                  transitions: null,
                  markerInstances: null,
                  retryQueue: /* @__PURE__ */ new Set([o])
                }, l.updateQueue = e) : (l = e.retryQueue, l === null ? e.retryQueue = /* @__PURE__ */ new Set([o]) : l.add(o)), io(t, o, d)), !1;
            }
            throw Error(s(435, l.tag));
          }
          return io(t, o, d), Ir(), !1;
        }
        if (Ct)
          return e = Ge.current, e !== null ? ((e.flags & 65536) === 0 && (e.flags |= 256), e.flags |= 65536, e.lanes = d, o !== Co && (t = Error(s(422), { cause: o }), ha(
            U(t, l)
          ))) : (o !== Co && (e = Error(s(423), {
            cause: o
          }), ha(
            U(e, l)
          )), t = t.current.alternate, t.flags |= 65536, d &= -d, t.lanes |= d, o = U(o, l), d = Hs(
            t.stateNode,
            o,
            d
          ), bs(t, d), $t !== 4 && ($t = 2)), !1;
        var m = Error(s(520), { cause: o });
        if (m = U(m, l), Il === null ? Il = [m] : Il.push(m), $t !== 4 && ($t = 2), e === null) return !0;
        o = U(o, l), l = e;
        do {
          switch (l.tag) {
            case 3:
              return l.flags |= 65536, t = d & -d, l.lanes |= t, t = Hs(l.stateNode, o, t), bs(l, t), !1;
            case 1:
              if (e = l.type, m = l.stateNode, (l.flags & 128) === 0 && (typeof e.getDerivedStateFromError == "function" || m !== null && typeof m.componentDidCatch == "function" && (aa === null || !aa.has(
                m
              ))))
                return l.flags |= 65536, d &= -d, l.lanes |= d, d = Ju(d), $u(
                  d,
                  t,
                  l,
                  o
                ), bs(l, d), !1;
          }
          l = l.return;
        } while (l !== null);
        return !1;
      }
      function de(t, e, l, o) {
        e.child = t === null ? Bf(e, null, l, o) : Ma(
          e,
          t.child,
          l,
          o
        );
      }
      function Wu(t, e, l, o, d) {
        l = l.render;
        var m = e.ref;
        if ("ref" in o) {
          var _ = {};
          for (var O in o)
            O !== "ref" && (_[O] = o[O]);
        } else _ = o;
        return wn(e), o = _s(
          t,
          e,
          l,
          _,
          m,
          d
        ), O = ks(), t !== null && !ee ? (Ss(t, e, d), zn(t, e, d)) : (Ct && O && F(e), e.flags |= 1, de(t, e, o, d), e.child);
      }
      function Fu(t, e, l, o, d) {
        if (t === null) {
          var m = l.type;
          return typeof m == "function" && !so(m) && m.defaultProps === void 0 && l.compare === null ? (e.tag = 15, e.type = m, Iu(
            t,
            e,
            m,
            o,
            d
          )) : (t = ti(
            l.type,
            null,
            o,
            e,
            e.mode,
            d
          ), t.ref = e.ref, t.return = e, e.child = t);
        }
        if (m = t.child, !Vs(t, d)) {
          var _ = m.memoizedProps;
          if (l = l.compare, l = l !== null ? l : va, l(_, o) && t.ref === e.ref)
            return zn(
              t,
              e,
              d
            );
        }
        return e.flags |= 1, t = Mn(m, o), t.ref = e.ref, t.return = e, e.child = t;
      }
      function Iu(t, e, l, o, d) {
        if (t !== null) {
          var m = t.memoizedProps;
          if (va(m, o) && t.ref === e.ref)
            if (ee = !1, e.pendingProps = o = m, Vs(t, d))
              (t.flags & 131072) !== 0 && (ee = !0);
            else
              return e.lanes = t.lanes, zn(t, e, d);
        }
        return Us(
          t,
          e,
          l,
          o,
          d
        );
      }
      function Pu(t, e, l, o) {
        var d = o.children, m = t !== null ? t.memoizedState : null;
        if (t === null && e.stateNode === null && (e.stateNode = {
          _visibility: 1,
          _pendingMarkers: null,
          _retryCache: null,
          _transitions: null
        }), o.mode === "hidden") {
          if ((e.flags & 128) !== 0) {
            if (m = m !== null ? m.baseLanes | l : l, t !== null) {
              for (o = e.child = t.child, d = 0; o !== null; )
                d = d | o.lanes | o.childLanes, o = o.sibling;
              o = d & ~m;
            } else o = 0, e.child = null;
            return td(
              t,
              e,
              m,
              l,
              o
            );
          }
          if ((l & 536870912) !== 0)
            e.memoizedState = { baseLanes: 0, cachePool: null }, t !== null && qa(
              e,
              m !== null ? m.cachePool : null
            ), m !== null ? ou(e, m) : vs(), cu(e);
          else
            return o = e.lanes = 536870912, td(
              t,
              e,
              m !== null ? m.baseLanes | l : l,
              l,
              o
            );
        } else
          m !== null ? (qa(e, m.cachePool), ou(e, m), Xn(), e.memoizedState = null) : (t !== null && qa(e, null), vs(), Xn());
        return de(t, e, d, l), e.child;
      }
      function Rl(t, e) {
        return t !== null && t.tag === 22 || e.stateNode !== null || (e.stateNode = {
          _visibility: 1,
          _pendingMarkers: null,
          _retryCache: null,
          _transitions: null
        }), e.sibling;
      }
      function td(t, e, l, o, d) {
        var m = Tl();
        return m = m === null ? null : {
          parent: jn ? Kt._currentValue : Kt._currentValue2,
          pool: m
        }, e.memoizedState = {
          baseLanes: l,
          cachePool: m
        }, t !== null && qa(e, null), vs(), cu(e), t !== null && fn(t, e, o, !0), e.childLanes = d, null;
      }
      function Vr(t, e) {
        return e = Xr(
          { mode: e.mode, children: e.children },
          t.mode
        ), e.ref = t.ref, t.child = e, e.return = t, e;
      }
      function ed(t, e, l) {
        return Ma(e, t.child, null, l), t = Vr(
          e,
          e.pendingProps
        ), t.flags |= 2, De(e), e.memoizedState = null, t;
      }
      function mg(t, e, l) {
        var o = e.pendingProps, d = (e.flags & 128) !== 0;
        if (e.flags &= -129, t === null) {
          if (Ct) {
            if (o.mode === "hidden")
              return t = Vr(e, o), e.lanes = 536870912, Rl(null, t);
            if (xs(e), (t = Yt) ? (t = R0(
              t,
              Je
            ), t !== null && (e.memoizedState = {
              dehydrated: t,
              treeContext: Fn !== null ? { id: hn, overflow: gn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = Id(t), l.return = e, e.child = l, me = e, Yt = null)) : t = null, t === null) throw bt(e);
            return e.lanes = 536870912, null;
          }
          return Vr(e, o);
        }
        var m = t.memoizedState;
        if (m !== null) {
          var _ = m.dehydrated;
          if (xs(e), d)
            if (e.flags & 256)
              e.flags &= -257, e = ed(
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
          ), d = (l & t.childLanes) !== 0, ee || d) {
            if (o = Bt, o !== null && (_ = z(o, l), _ !== 0 && _ !== m.retryLane))
              throw m.retryLane = _, ya(t, _), Ce(o, t, _), Uo;
            Ir(), e = ed(
              t,
              e,
              l
            );
          } else
            t = m.treeContext, xe && (Yt = C0(_), me = e, Ct = !0, Pn = null, Je = !1, t !== null && lt(e, t)), e = Vr(e, o), e.flags |= 4096;
          return e;
        }
        return t = Mn(t.child, {
          mode: o.mode,
          children: o.children
        }), t.ref = e.ref, e.child = t, t.return = e, t;
      }
      function Qr(t, e) {
        var l = e.ref;
        if (l === null)
          t !== null && t.ref !== null && (e.flags |= 4194816);
        else {
          if (typeof l != "function" && typeof l != "object")
            throw Error(s(284));
          (t === null || t.ref !== l) && (e.flags |= 4194816);
        }
      }
      function Us(t, e, l, o, d) {
        return wn(e), l = _s(
          t,
          e,
          l,
          o,
          void 0,
          d
        ), o = ks(), t !== null && !ee ? (Ss(t, e, d), zn(t, e, d)) : (Ct && o && F(e), e.flags |= 1, de(t, e, l, d), e.child);
      }
      function nd(t, e, l, o, d, m) {
        return wn(e), e.updateQueue = null, l = du(
          e,
          o,
          l,
          d
        ), uu(t), o = ks(), t !== null && !ee ? (Ss(t, e, m), zn(t, e, m)) : (Ct && o && F(e), e.flags |= 1, de(t, e, l, m), e.child);
      }
      function ad(t, e, l, o, d) {
        if (wn(e), e.stateNode === null) {
          var m = $a, _ = l.contextType;
          typeof _ == "object" && _ !== null && (m = Pt(_)), m = new l(o, m), e.memoizedState = m.state !== null && m.state !== void 0 ? m.state : null, m.updater = Ho, e.stateNode = m, m._reactInternals = e, m = e.stateNode, m.props = o, m.state = e.memoizedState, m.refs = {}, hs(e), _ = l.contextType, m.context = typeof _ == "object" && _ !== null ? Pt(_) : $a, m.state = e.memoizedState, _ = l.getDerivedStateFromProps, typeof _ == "function" && (Bs(
            e,
            l,
            _,
            o
          ), m.state = e.memoizedState), typeof l.getDerivedStateFromProps == "function" || typeof m.getSnapshotBeforeUpdate == "function" || typeof m.UNSAFE_componentWillMount != "function" && typeof m.componentWillMount != "function" || (_ = m.state, typeof m.componentWillMount == "function" && m.componentWillMount(), typeof m.UNSAFE_componentWillMount == "function" && m.UNSAFE_componentWillMount(), _ !== m.state && Ho.enqueueReplaceState(
            m,
            m.state,
            null
          ), jl(e, o, m, d), Ml(), m.state = e.memoizedState), typeof m.componentDidMount == "function" && (e.flags |= 4194308), o = !0;
        } else if (t === null) {
          m = e.stateNode;
          var O = e.memoizedProps, $ = xa(l, O);
          m.props = $;
          var P = m.context, at = l.contextType;
          _ = $a, typeof at == "object" && at !== null && (_ = Pt(at));
          var et = l.getDerivedStateFromProps;
          at = typeof et == "function" || typeof m.getSnapshotBeforeUpdate == "function", O = e.pendingProps !== O, at || typeof m.UNSAFE_componentWillReceiveProps != "function" && typeof m.componentWillReceiveProps != "function" || (O || P !== _) && Xu(
            e,
            m,
            o,
            _
          ), ta = !1;
          var st = e.memoizedState;
          m.state = st, jl(e, o, m, d), Ml(), P = e.memoizedState, O || st !== P || ta ? (typeof et == "function" && (Bs(
            e,
            l,
            et,
            o
          ), P = e.memoizedState), ($ = ta || Qu(
            e,
            l,
            $,
            o,
            st,
            P,
            _
          )) ? (at || typeof m.UNSAFE_componentWillMount != "function" && typeof m.componentWillMount != "function" || (typeof m.componentWillMount == "function" && m.componentWillMount(), typeof m.UNSAFE_componentWillMount == "function" && m.UNSAFE_componentWillMount()), typeof m.componentDidMount == "function" && (e.flags |= 4194308)) : (typeof m.componentDidMount == "function" && (e.flags |= 4194308), e.memoizedProps = o, e.memoizedState = P), m.props = o, m.state = P, m.context = _, o = $) : (typeof m.componentDidMount == "function" && (e.flags |= 4194308), o = !1);
        } else {
          m = e.stateNode, gs(t, e), _ = e.memoizedProps, at = xa(l, _), m.props = at, et = e.pendingProps, st = m.context, P = l.contextType, $ = $a, typeof P == "object" && P !== null && ($ = Pt(P)), O = l.getDerivedStateFromProps, (P = typeof O == "function" || typeof m.getSnapshotBeforeUpdate == "function") || typeof m.UNSAFE_componentWillReceiveProps != "function" && typeof m.componentWillReceiveProps != "function" || (_ !== et || st !== $) && Xu(
            e,
            m,
            o,
            $
          ), ta = !1, st = e.memoizedState, m.state = st, jl(e, o, m, d), Ml();
          var xt = e.memoizedState;
          _ !== et || st !== xt || ta || t !== null && t.dependencies !== null && Ua(t.dependencies) ? (typeof O == "function" && (Bs(
            e,
            l,
            O,
            o
          ), xt = e.memoizedState), (at = ta || Qu(
            e,
            l,
            at,
            o,
            st,
            xt,
            $
          ) || t !== null && t.dependencies !== null && Ua(t.dependencies)) ? (P || typeof m.UNSAFE_componentWillUpdate != "function" && typeof m.componentWillUpdate != "function" || (typeof m.componentWillUpdate == "function" && m.componentWillUpdate(o, xt, $), typeof m.UNSAFE_componentWillUpdate == "function" && m.UNSAFE_componentWillUpdate(
            o,
            xt,
            $
          )), typeof m.componentDidUpdate == "function" && (e.flags |= 4), typeof m.getSnapshotBeforeUpdate == "function" && (e.flags |= 1024)) : (typeof m.componentDidUpdate != "function" || _ === t.memoizedProps && st === t.memoizedState || (e.flags |= 4), typeof m.getSnapshotBeforeUpdate != "function" || _ === t.memoizedProps && st === t.memoizedState || (e.flags |= 1024), e.memoizedProps = o, e.memoizedState = xt), m.props = o, m.state = xt, m.context = $, o = at) : (typeof m.componentDidUpdate != "function" || _ === t.memoizedProps && st === t.memoizedState || (e.flags |= 4), typeof m.getSnapshotBeforeUpdate != "function" || _ === t.memoizedProps && st === t.memoizedState || (e.flags |= 1024), o = !1);
        }
        return m = o, Qr(t, e), o = (e.flags & 128) !== 0, m || o ? (m = e.stateNode, l = o && typeof l.getDerivedStateFromError != "function" ? null : m.render(), e.flags |= 1, t !== null && o ? (e.child = Ma(
          e,
          t.child,
          null,
          d
        ), e.child = Ma(
          e,
          null,
          l,
          d
        )) : de(t, e, l, d), e.memoizedState = m.state, t = e.child) : t = zn(
          t,
          e,
          d
        ), t;
      }
      function ld(t, e, l, o) {
        return ze(), e.flags |= 256, de(t, e, l, o), e.child;
      }
      function qs(t) {
        return { baseLanes: t, cachePool: jr() };
      }
      function Ls(t, e, l) {
        return t = t !== null ? t.childLanes & ~l : 0, e && (t |= Ke), t;
      }
      function rd(t, e, l) {
        var o = e.pendingProps, d = !1, m = (e.flags & 128) !== 0, _;
        if ((_ = m) || (_ = t !== null && t.memoizedState === null ? !1 : (It.current & 2) !== 0), _ && (d = !0, e.flags &= -129), _ = (e.flags & 32) !== 0, e.flags &= -33, t === null) {
          if (Ct) {
            if (d ? Qn(e) : Xn(), (t = Yt) ? (t = D0(
              t,
              Je
            ), t !== null && (e.memoizedState = {
              dehydrated: t,
              treeContext: Fn !== null ? { id: hn, overflow: gn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = Id(t), l.return = e, e.child = l, me = e, Yt = null)) : t = null, t === null) throw bt(e);
            return _o(t) ? e.lanes = 32 : e.lanes = 536870912, null;
          }
          var O = o.children;
          return o = o.fallback, d ? (Xn(), d = e.mode, O = Xr(
            { mode: "hidden", children: O },
            d
          ), o = ka(
            o,
            d,
            l,
            null
          ), O.return = e, o.return = e, O.sibling = o, e.child = O, o = e.child, o.memoizedState = qs(l), o.childLanes = Ls(
            t,
            _,
            l
          ), e.memoizedState = qo, Rl(null, o)) : (Qn(e), Gs(e, O));
        }
        var $ = t.memoizedState;
        if ($ !== null && (O = $.dehydrated, O !== null)) {
          if (m)
            e.flags & 256 ? (Qn(e), e.flags &= -257, e = Ys(
              t,
              e,
              l
            )) : e.memoizedState !== null ? (Xn(), e.child = t.child, e.flags |= 128, e = null) : (Xn(), O = o.fallback, d = e.mode, o = Xr(
              { mode: "visible", children: o.children },
              d
            ), O = ka(
              O,
              d,
              l,
              null
            ), O.flags |= 2, o.return = e, O.return = e, o.sibling = O, e.child = o, Ma(
              e,
              t.child,
              null,
              l
            ), o = e.child, o.memoizedState = qs(l), o.childLanes = Ls(
              t,
              _,
              l
            ), e.memoizedState = qo, e = Rl(null, o));
          else if (Qn(e), _o(O))
            _ = _0(O).digest, o = Error(s(419)), o.stack = "", o.digest = _, ha({ value: o, source: null, stack: null }), e = Ys(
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
              throw $.retryLane = o, ya(t, o), Ce(_, t, o), Uo;
            wo(O) || Ir(), e = Ys(
              t,
              e,
              l
            );
          } else
            wo(O) ? (e.flags |= 192, e.child = t.child, e = null) : (t = $.treeContext, xe && (Yt = M0(
              O
            ), me = e, Ct = !0, Pn = null, Je = !1, t !== null && lt(e, t)), e = Gs(
              e,
              o.children
            ), e.flags |= 4096);
          return e;
        }
        return d ? (Xn(), O = o.fallback, d = e.mode, $ = t.child, m = $.sibling, o = Mn($, {
          mode: "hidden",
          children: o.children
        }), o.subtreeFlags = $.subtreeFlags & 65011712, m !== null ? O = Mn(
          m,
          O
        ) : (O = ka(
          O,
          d,
          l,
          null
        ), O.flags |= 2), O.return = e, o.return = e, o.sibling = O, e.child = o, Rl(null, o), o = e.child, O = t.child.memoizedState, O === null ? O = qs(l) : (d = O.cachePool, d !== null ? ($ = jn ? Kt._currentValue : Kt._currentValue2, d = d.parent !== $ ? { parent: $, pool: $ } : d) : d = jr(), O = {
          baseLanes: O.baseLanes | l,
          cachePool: d
        }), o.memoizedState = O, o.childLanes = Ls(
          t,
          _,
          l
        ), e.memoizedState = qo, Rl(t.child, o)) : (Qn(e), l = t.child, t = l.sibling, l = Mn(l, {
          mode: "visible",
          children: o.children
        }), l.return = e, l.sibling = null, t !== null && (_ = e.deletions, _ === null ? (e.deletions = [t], e.flags |= 16) : _.push(t)), e.child = l, e.memoizedState = null, l);
      }
      function Gs(t, e) {
        return e = Xr(
          { mode: "visible", children: e },
          t.mode
        ), e.return = t, t.child = e;
      }
      function Xr(t, e) {
        return t = r(22, t, null, e), t.lanes = 0, t;
      }
      function Ys(t, e, l) {
        return Ma(e, t.child, null, l), t = Gs(
          e,
          e.pendingProps.children
        ), t.flags |= 2, e.memoizedState = null, t;
      }
      function id(t, e, l) {
        t.lanes |= e;
        var o = t.alternate;
        o !== null && (o.lanes |= e), qt(t.return, e, l);
      }
      function Ks(t, e, l, o, d, m) {
        var _ = t.memoizedState;
        _ === null ? t.memoizedState = {
          isBackwards: e,
          rendering: null,
          renderingStartTime: 0,
          last: o,
          tail: l,
          tailMode: d,
          treeForkCount: m
        } : (_.isBackwards = e, _.rendering = null, _.renderingStartTime = 0, _.last = o, _.tail = l, _.tailMode = d, _.treeForkCount = m);
      }
      function sd(t, e, l) {
        var o = e.pendingProps, d = o.revealOrder, m = o.tail;
        o = o.children;
        var _ = It.current, O = (_ & 2) !== 0;
        if (O ? (_ = _ & 1 | 2, e.flags |= 128) : _ &= 1, N(It, _), de(t, e, o, l), o = Ct ? Ql : 0, !O && t !== null && (t.flags & 128) !== 0)
          t: for (t = e.child; t !== null; ) {
            if (t.tag === 13)
              t.memoizedState !== null && id(t, l, e);
            else if (t.tag === 19)
              id(t, l, e);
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
        switch (d) {
          case "forwards":
            for (l = e.child, d = null; l !== null; )
              t = l.alternate, t !== null && Br(t) === null && (d = l), l = l.sibling;
            l = d, l === null ? (d = e.child, e.child = null) : (d = l.sibling, l.sibling = null), Ks(
              e,
              !1,
              d,
              l,
              m,
              o
            );
            break;
          case "backwards":
          case "unstable_legacy-backwards":
            for (l = null, d = e.child, e.child = null; d !== null; ) {
              if (t = d.alternate, t !== null && Br(t) === null) {
                e.child = d;
                break;
              }
              t = d.sibling, d.sibling = l, l = d, d = t;
            }
            Ks(
              e,
              !0,
              l,
              null,
              m,
              o
            );
            break;
          case "together":
            Ks(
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
      function Vs(t, e) {
        return (t.lanes & e) !== 0 ? !0 : (t = t.dependencies, !!(t !== null && Ua(t)));
      }
      function pg(t, e, l) {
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
              return e.flags |= 128, xs(e), null;
            break;
          case 13:
            var o = e.memoizedState;
            if (o !== null)
              return o.dehydrated !== null ? (Qn(e), e.flags |= 128, null) : (l & e.child.childLanes) !== 0 ? rd(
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
            var d = (t.flags & 128) !== 0;
            if (o = (l & e.childLanes) !== 0, o || (fn(
              t,
              e,
              l,
              !1
            ), o = (l & e.childLanes) !== 0), d) {
              if (o)
                return sd(
                  t,
                  e,
                  l
                );
              e.flags |= 128;
            }
            if (d = e.memoizedState, d !== null && (d.rendering = null, d.tail = null, d.lastEffect = null), N(It, It.current), o) break;
            return null;
          case 22:
            return e.lanes = 0, Pu(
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
      function od(t, e, l) {
        if (t !== null)
          if (t.memoizedProps !== e.pendingProps)
            ee = !0;
          else {
            if (!Vs(t, l) && (e.flags & 128) === 0)
              return ee = !1, pg(
                t,
                e,
                l
              );
            ee = (t.flags & 131072) !== 0;
          }
        else
          ee = !1, Ct && (e.flags & 1048576) !== 0 && j(e, Ql, e.index);
        switch (e.lanes = 0, e.tag) {
          case 16:
            t: {
              var o = e.pendingProps;
              if (t = vt(e.elementType), e.type = t, typeof t == "function")
                so(t) ? (o = xa(t, o), e.tag = 1, e = ad(
                  null,
                  e,
                  t,
                  o,
                  l
                )) : (e.tag = 0, e = Us(
                  null,
                  e,
                  t,
                  o,
                  l
                ));
              else {
                if (t != null) {
                  var d = t.$$typeof;
                  if (d === po) {
                    e.tag = 11, e = Wu(
                      null,
                      e,
                      t,
                      o,
                      l
                    );
                    break t;
                  } else if (d === bo) {
                    e.tag = 14, e = Fu(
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
            return Us(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 1:
            return o = e.type, d = xa(
              o,
              e.pendingProps
            ), ad(
              t,
              e,
              o,
              d,
              l
            );
          case 3:
            t: {
              if (rt(
                e,
                e.stateNode.containerInfo
              ), t === null) throw Error(s(387));
              var m = e.pendingProps;
              d = e.memoizedState, o = d.element, gs(t, e), jl(e, m, null, l);
              var _ = e.memoizedState;
              if (m = _.cache, dn(e, Kt, m), m !== d.cache && Nl(
                e,
                [Kt],
                l,
                !0
              ), Ml(), m = _.element, xe && d.isDehydrated)
                if (d = {
                  element: m,
                  isDehydrated: !1,
                  cache: _.cache
                }, e.updateQueue.baseState = d, e.memoizedState = d, e.flags & 256) {
                  e = ld(
                    t,
                    e,
                    m,
                    l
                  );
                  break t;
                } else if (m !== o) {
                  o = U(
                    Error(s(424)),
                    e
                  ), ha(o), e = ld(
                    t,
                    e,
                    m,
                    l
                  );
                  break t;
                } else
                  for (xe && (Yt = T0(
                    e.stateNode.containerInfo
                  ), me = e, Ct = !0, Pn = null, Je = !0), l = Bf(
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
              return Qr(t, e), t === null ? (l = _f(
                e.type,
                null,
                e.pendingProps,
                null
              )) ? e.memoizedState = l : Ct || (e.stateNode = eb(
                e.type,
                e.pendingProps,
                In.current,
                e
              )) : e.memoizedState = _f(
                e.type,
                t.memoizedProps,
                e.pendingProps,
                t.memoizedState
              ), null;
          case 27:
            if (le)
              return St(e), t === null && le && Ct && (o = e.stateNode = Tf(
                e.type,
                e.pendingProps,
                In.current,
                fe.current,
                !1
              ), me = e, Je = !0, Yt = j0(
                e.type,
                o,
                Yt
              )), de(
                t,
                e,
                e.pendingProps.children,
                l
              ), Qr(t, e), t === null && (e.flags |= 4194304), e.child;
          case 5:
            return t === null && Ct && (I0(
              e.type,
              e.pendingProps,
              fe.current
            ), (d = o = Yt) && (o = A0(
              o,
              e.type,
              e.pendingProps,
              Je
            ), o !== null ? (e.stateNode = o, me = e, Yt = z0(o), Je = !1, d = !0) : d = !1), d || bt(e)), St(e), d = e.type, m = e.pendingProps, _ = t !== null ? t.memoizedProps : null, o = m.children, ai(d, m) ? o = null : _ !== null && ai(d, _) && (e.flags |= 32), e.memoizedState !== null && (d = _s(
              t,
              e,
              ig,
              null,
              null,
              l
            ), jn ? Ea._currentValue = d : Ea._currentValue2 = d), Qr(t, e), de(t, e, o, l), e.child;
          case 6:
            return t === null && Ct && (P0(
              e.pendingProps,
              fe.current
            ), (t = l = Yt) && (l = O0(
              l,
              e.pendingProps,
              Je
            ), l !== null ? (e.stateNode = l, me = e, Yt = null, t = !0) : t = !1), t || bt(e)), null;
          case 13:
            return rd(t, e, l);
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
            return Wu(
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
            return d = e.type._context, o = e.pendingProps.children, wn(e), d = Pt(d), o = o(d), e.flags |= 1, de(t, e, o, l), e.child;
          case 14:
            return Fu(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 15:
            return Iu(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 19:
            return sd(
              t,
              e,
              l
            );
          case 31:
            return mg(t, e, l);
          case 22:
            return Pu(
              t,
              e,
              l,
              e.pendingProps
            );
          case 24:
            return wn(e), o = Pt(Kt), t === null ? (d = Tl(), d === null && (d = Bt, m = _n(), d.pooledCache = m, m.refCount++, m !== null && (d.pooledCacheLanes |= l), d = m), e.memoizedState = {
              parent: o,
              cache: d
            }, hs(e), dn(e, Kt, d)) : ((t.lanes & l) !== 0 && (gs(t, e), jl(e, null, null, l), Ml()), d = t.memoizedState, m = e.memoizedState, d.parent !== o ? (d = { parent: o, cache: o }, e.memoizedState = d, e.lanes === 0 && (e.memoizedState = e.updateQueue.baseState = d), dn(e, Kt, o)) : (o = m.cache, dn(e, Kt, o), o !== d.cache && Nl(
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
      function Zr(t) {
        pn && (t.flags |= 8);
      }
      function cd(t, e) {
        if (t !== null && t.child === e.child) return !1;
        if ((e.flags & 16) !== 0) return !0;
        for (t = e.child; t !== null; ) {
          if ((t.flags & 8218) !== 0 || (t.subtreeFlags & 8218) !== 0)
            return !0;
          t = t.sibling;
        }
        return !1;
      }
      function Qs(t, e, l, o) {
        if (ye)
          for (l = e.child; l !== null; ) {
            if (l.tag === 5 || l.tag === 6)
              yo(t, l.stateNode);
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
          for (var d = e.child; d !== null; ) {
            if (d.tag === 5) {
              var m = d.stateNode;
              l && o && (m = bf(
                m,
                d.type,
                d.memoizedProps
              )), yo(t, m);
            } else if (d.tag === 6)
              m = d.stateNode, l && o && (m = vf(
                m,
                d.memoizedProps
              )), yo(t, m);
            else if (d.tag !== 4) {
              if (d.tag === 22 && d.memoizedState !== null)
                m = d.child, m !== null && (m.return = d), Qs(t, d, !0, !0);
              else if (d.child !== null) {
                d.child.return = d, d = d.child;
                continue;
              }
            }
            if (d === e) break;
            for (; d.sibling === null; ) {
              if (d.return === null || d.return === e)
                return;
              d = d.return;
            }
            d.sibling.return = d.return, d = d.sibling;
          }
      }
      function ud(t, e, l, o) {
        var d = !1;
        if (pn)
          for (var m = e.child; m !== null; ) {
            if (m.tag === 5) {
              var _ = m.stateNode;
              l && o && (_ = bf(
                _,
                m.type,
                m.memoizedProps
              )), hf(t, _);
            } else if (m.tag === 6)
              _ = m.stateNode, l && o && (_ = vf(
                _,
                m.memoizedProps
              )), hf(t, _);
            else if (m.tag !== 4) {
              if (m.tag === 22 && m.memoizedState !== null)
                d = m.child, d !== null && (d.return = m), ud(t, m, !0, !0), d = !0;
              else if (m.child !== null) {
                m.child.return = m, m = m.child;
                continue;
              }
            }
            if (m === e) break;
            for (; m.sibling === null; ) {
              if (m.return === null || m.return === e)
                return d;
              m = m.return;
            }
            m.sibling.return = m.return, m = m.sibling;
          }
        return d;
      }
      function dd(t, e) {
        if (pn && cd(t, e)) {
          t = e.stateNode;
          var l = t.containerInfo, o = pf();
          ud(o, e, !1, !1), t.pendingChildren = o, en(e), w0(l, o);
        }
      }
      function Xs(t, e, l, o) {
        if (ye)
          t.memoizedProps !== o && en(e);
        else if (pn) {
          var d = t.stateNode, m = t.memoizedProps;
          if ((t = cd(t, e)) || m !== o) {
            var _ = fe.current;
            m = x0(
              d,
              l,
              m,
              o,
              !t,
              null
            ), m === d ? e.stateNode = d : (Zr(e), cf(
              m,
              l,
              o,
              _
            ) && en(e), e.stateNode = m, t && Qs(m, e, !1, !1));
          } else e.stateNode = d;
        }
      }
      function Zs(t, e, l, o, d) {
        if ((t.mode & 32) !== 0 && (l === null ? Zg(e, o) : Jg(e, l, o))) {
          if (t.flags |= 16777216, (d & 335544128) === d || xo(e, o))
            if (df(t.stateNode, e, o))
              t.flags |= 8192;
            else if (Hd()) t.flags |= 8192;
            else
              throw Ca = pi, Oo;
        } else t.flags &= -16777217;
      }
      function fd(t, e) {
        if (ab(e)) {
          if (t.flags |= 16777216, !zf(e))
            if (Hd()) t.flags |= 8192;
            else
              throw Ca = pi, Oo;
        } else t.flags &= -16777217;
      }
      function Jr(t, e) {
        e !== null && (t.flags |= 4), t.flags & 16384 && (e = t.tag !== 22 ? q() : 536870912, t.lanes |= e, cl |= e);
      }
      function Dl(t, e) {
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
          for (var d = t.child; d !== null; )
            l |= d.lanes | d.childLanes, o |= d.subtreeFlags & 65011712, o |= d.flags & 65011712, d.return = t, d = d.sibling;
        else
          for (d = t.child; d !== null; )
            l |= d.lanes | d.childLanes, o |= d.subtreeFlags, o |= d.flags, d.return = t, d = d.sibling;
        return t.subtreeFlags |= o, t.childLanes = l, e;
      }
      function hg(t, e, l) {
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
            return l = e.stateNode, o = null, t !== null && (o = t.memoizedState.cache), e.memoizedState.cache !== o && (e.flags |= 2048), Pe(Kt), ft(), l.pendingContext && (l.context = l.pendingContext, l.pendingContext = null), (t === null || t.child === null) && (Ne(e) ? en(e) : t === null || t.memoizedState.isDehydrated && (e.flags & 256) === 0 || (e.flags |= 1024, Oe())), dd(t, e), Ht(e), null;
          case 26:
            if (ln) {
              var d = e.type, m = e.memoizedState;
              return t === null ? (en(e), m !== null ? (Ht(e), fd(
                e,
                m
              )) : (Ht(e), Zs(
                e,
                d,
                null,
                o,
                l
              ))) : m ? m !== t.memoizedState ? (en(e), Ht(e), fd(
                e,
                m
              )) : (Ht(e), e.flags &= -16777217) : (m = t.memoizedProps, ye ? m !== o && en(e) : Xs(
                t,
                e,
                d,
                o
              ), Ht(e), Zs(
                e,
                d,
                m,
                o,
                l
              )), null;
            }
          case 27:
            if (le) {
              if (Wt(e), l = In.current, d = e.type, t !== null && e.stateNode != null)
                ye ? t.memoizedProps !== o && en(e) : Xs(t, e, d, o);
              else {
                if (!o) {
                  if (e.stateNode === null)
                    throw Error(s(166));
                  return Ht(e), null;
                }
                t = fe.current, Ne(e) ? cn(e, t) : (t = Tf(
                  d,
                  o,
                  l,
                  t,
                  !0
                ), e.stateNode = t, en(e));
              }
              return Ht(e), null;
            }
          case 5:
            if (Wt(e), d = e.type, t !== null && e.stateNode != null)
              Xs(t, e, d, o);
            else {
              if (!o) {
                if (e.stateNode === null)
                  throw Error(s(166));
                return Ht(e), null;
              }
              if (m = fe.current, Ne(e))
                cn(e, m), X0(
                  e.stateNode,
                  d,
                  o,
                  m
                ) && (e.flags |= 64);
              else {
                var _ = qg(
                  d,
                  o,
                  In.current,
                  m,
                  e
                );
                Zr(e), Qs(_, e, !1, !1), e.stateNode = _, cf(
                  _,
                  d,
                  o,
                  m
                ) && en(e);
              }
            }
            return Ht(e), Zs(
              e,
              e.type,
              t === null ? null : t.memoizedProps,
              e.pendingProps,
              l
            ), null;
          case 6:
            if (t && e.stateNode != null)
              l = t.memoizedProps, ye ? l !== o && en(e) : pn && (l !== o ? (t = In.current, l = fe.current, Zr(e), e.stateNode = uf(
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
                if (t = e.stateNode, l = e.memoizedProps, o = null, d = me, d !== null)
                  switch (d.tag) {
                    case 27:
                    case 5:
                      o = d.memoizedProps;
                  }
                H0(
                  t,
                  l,
                  e,
                  o
                ) || bt(e, !0);
              } else
                Zr(e), e.stateNode = uf(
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
                  U0(t, e);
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
              if (d = Ne(e), o !== null && o.dehydrated !== null) {
                if (t === null) {
                  if (!d) throw Error(s(318));
                  if (!xe) throw Error(s(344));
                  if (d = e.memoizedState, d = d !== null ? d.dehydrated : null, !d) throw Error(s(317));
                  q0(d, e);
                } else
                  ze(), (e.flags & 128) === 0 && (e.memoizedState = null), e.flags |= 4;
                Ht(e), d = !1;
              } else
                d = Oe(), t !== null && t.memoizedState !== null && (t.memoizedState.hydrationErrors = d), d = !0;
              if (!d)
                return e.flags & 256 ? (De(e), e) : (De(e), null);
            }
            return De(e), (e.flags & 128) !== 0 ? (e.lanes = l, e) : (l = o !== null, t = t !== null && t.memoizedState !== null, l && (o = e.child, d = null, o.alternate !== null && o.alternate.memoizedState !== null && o.alternate.memoizedState.cachePool !== null && (d = o.alternate.memoizedState.cachePool.pool), m = null, o.memoizedState !== null && o.memoizedState.cachePool !== null && (m = o.memoizedState.cachePool.pool), m !== d && (o.flags |= 2048)), l !== t && l && (e.child.flags |= 8192), Jr(e, e.updateQueue), Ht(e), null);
          case 4:
            return ft(), dd(t, e), t === null && Kg(e.stateNode.containerInfo), Ht(e), null;
          case 10:
            return Pe(e.type), Ht(e), null;
          case 19:
            if (S(It), o = e.memoizedState, o === null) return Ht(e), null;
            if (d = (e.flags & 128) !== 0, m = o.rendering, m === null)
              if (d) Dl(o, !1);
              else {
                if ($t !== 0 || t !== null && (t.flags & 128) !== 0)
                  for (t = e.child; t !== null; ) {
                    if (m = Br(t), m !== null) {
                      for (e.flags |= 128, Dl(o, !1), t = m.updateQueue, e.updateQueue = t, Jr(e, t), e.subtreeFlags = 0, t = l, l = e.child; l !== null; )
                        Fd(l, t), l = l.sibling;
                      return N(
                        It,
                        It.current & 1 | 2
                      ), Ct && G(e, o.treeForkCount), e.child;
                    }
                    t = t.sibling;
                  }
                o.tail !== null && Me() > Pl && (e.flags |= 128, d = !0, Dl(o, !1), e.lanes = 4194304);
              }
            else {
              if (!d)
                if (t = Br(m), t !== null) {
                  if (e.flags |= 128, d = !0, t = t.updateQueue, e.updateQueue = t, Jr(e, t), Dl(o, !0), o.tail === null && o.tailMode === "hidden" && !m.alternate && !Ct)
                    return Ht(e), null;
                } else
                  2 * Me() - o.renderingStartTime > Pl && l !== 536870912 && (e.flags |= 128, d = !0, Dl(o, !1), e.lanes = 4194304);
              o.isBackwards ? (m.sibling = e.child, e.child = m) : (t = o.last, t !== null ? t.sibling = m : e.child = m, o.last = m);
            }
            return o.tail !== null ? (t = o.tail, o.rendering = t, o.tail = t.sibling, o.renderingStartTime = Me(), t.sibling = null, l = It.current, N(
              It,
              d ? l & 1 | 2 : l & 1
            ), Ct && G(e, o.treeForkCount), t) : (Ht(e), null);
          case 22:
          case 23:
            return De(e), ys(), o = e.memoizedState !== null, t !== null ? t.memoizedState !== null !== o && (e.flags |= 8192) : o && (e.flags |= 8192), o ? (l & 536870912) !== 0 && (e.flags & 128) === 0 && (Ht(e), e.subtreeFlags & 6 && (e.flags |= 8192)) : Ht(e), l = e.updateQueue, l !== null && Jr(e, l.retryQueue), l = null, t !== null && t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), o = null, e.memoizedState !== null && e.memoizedState.cachePool !== null && (o = e.memoizedState.cachePool.pool), o !== l && (e.flags |= 2048), t !== null && S(Ta), null;
          case 24:
            return l = null, t !== null && (l = t.memoizedState.cache), e.memoizedState.cache !== l && (e.flags |= 2048), Pe(Kt), Ht(e), null;
          case 25:
            return null;
          case 30:
            return null;
        }
        throw Error(s(156, e.tag));
      }
      function gg(t, e) {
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
            return S(It), null;
          case 4:
            return ft(), null;
          case 10:
            return Pe(e.type), null;
          case 22:
          case 23:
            return De(e), ys(), t !== null && S(Ta), t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 24:
            return Pe(Kt), null;
          case 25:
            return null;
          default:
            return null;
        }
      }
      function md(t, e) {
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
            S(It);
            break;
          case 10:
            Pe(e.type);
            break;
          case 22:
          case 23:
            De(e), ys(), t !== null && S(Ta);
            break;
          case 24:
            Pe(Kt);
        }
      }
      function Bl(t, e) {
        try {
          var l = e.updateQueue, o = l !== null ? l.lastEffect : null;
          if (o !== null) {
            var d = o.next;
            l = d;
            do {
              if ((l.tag & t) === t) {
                o = void 0;
                var m = l.create, _ = l.inst;
                o = m(), _.destroy = o;
              }
              l = l.next;
            } while (l !== d);
          }
        } catch (O) {
          jt(e, e.return, O);
        }
      }
      function Zn(t, e, l) {
        try {
          var o = e.updateQueue, d = o !== null ? o.lastEffect : null;
          if (d !== null) {
            var m = d.next;
            o = m;
            do {
              if ((o.tag & t) === t) {
                var _ = o.inst, O = _.destroy;
                if (O !== void 0) {
                  _.destroy = void 0, d = e;
                  var $ = l, P = O;
                  try {
                    P();
                  } catch (at) {
                    jt(
                      d,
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
          jt(e, e.return, at);
        }
      }
      function pd(t) {
        var e = t.updateQueue;
        if (e !== null) {
          var l = t.stateNode;
          try {
            su(e, l);
          } catch (o) {
            jt(t, t.return, o);
          }
        }
      }
      function hd(t, e, l) {
        l.props = xa(
          t.type,
          t.memoizedProps
        ), l.state = t.memoizedState;
        try {
          l.componentWillUnmount();
        } catch (o) {
          jt(t, e, o);
        }
      }
      function Hl(t, e) {
        try {
          var l = t.ref;
          if (l !== null) {
            switch (t.tag) {
              case 26:
              case 27:
              case 5:
                var o = Gl(t.stateNode);
                break;
              case 30:
                o = t.stateNode;
                break;
              default:
                o = t.stateNode;
            }
            typeof l == "function" ? t.refCleanup = l(o) : l.current = o;
          }
        } catch (d) {
          jt(t, e, d);
        }
      }
      function mn(t, e) {
        var l = t.ref, o = t.refCleanup;
        if (l !== null)
          if (typeof o == "function")
            try {
              o();
            } catch (d) {
              jt(t, e, d);
            } finally {
              t.refCleanup = null, t = t.alternate, t != null && (t.refCleanup = null);
            }
          else if (typeof l == "function")
            try {
              l(null);
            } catch (d) {
              jt(t, e, d);
            }
          else l.current = null;
      }
      function gd(t) {
        var e = t.type, l = t.memoizedProps, o = t.stateNode;
        try {
          c0(o, e, l, t);
        } catch (d) {
          jt(t, t.return, d);
        }
      }
      function Js(t, e, l) {
        try {
          u0(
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
      function bd(t) {
        return t.tag === 5 || t.tag === 3 || (ln ? t.tag === 26 : !1) || (le ? t.tag === 27 && Za(t.type) : !1) || t.tag === 4;
      }
      function $s(t) {
        t: for (; ; ) {
          for (; t.sibling === null; ) {
            if (t.return === null || bd(t.return)) return null;
            t = t.return;
          }
          for (t.sibling.return = t.return, t = t.sibling; t.tag !== 5 && t.tag !== 6 && t.tag !== 18; ) {
            if (le && t.tag === 27 && Za(t.type) || t.flags & 2 || t.child === null || t.tag === 4) continue t;
            t.child.return = t, t = t.child;
          }
          if (!(t.flags & 2)) return t.stateNode;
        }
      }
      function Ws(t, e, l) {
        var o = t.tag;
        if (o === 5 || o === 6)
          t = t.stateNode, e ? f0(l, t, e) : s0(l, t);
        else if (o !== 4 && (le && o === 27 && Za(t.type) && (l = t.stateNode, e = null), t = t.child, t !== null))
          for (Ws(t, e, l), t = t.sibling; t !== null; )
            Ws(t, e, l), t = t.sibling;
      }
      function $r(t, e, l) {
        var o = t.tag;
        if (o === 5 || o === 6)
          t = t.stateNode, e ? d0(l, t, e) : i0(l, t);
        else if (o !== 4 && (le && o === 27 && Za(t.type) && (l = t.stateNode), t = t.child, t !== null))
          for ($r(t, e, l), t = t.sibling; t !== null; )
            $r(t, e, l), t = t.sibling;
      }
      function vd(t, e, l) {
        t = t.containerInfo;
        try {
          gf(t, l);
        } catch (o) {
          jt(e, e.return, o);
        }
      }
      function yd(t) {
        var e = t.stateNode, l = t.memoizedProps;
        try {
          rb(
            t.type,
            l,
            e,
            t
          );
        } catch (o) {
          jt(t, t.return, o);
        }
      }
      function bg(t, e) {
        for (Hg(t.containerInfo), ce = e; ce !== null; )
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
                      var d = e[o];
                      d.ref.impl = d.nextImpl;
                    }
                  break;
                case 11:
                case 15:
                  break;
                case 1:
                  if ((e & 1024) !== 0 && l !== null) {
                    e = void 0, o = t, d = l.memoizedProps, l = l.memoizedState;
                    var m = o.stateNode;
                    try {
                      var _ = xa(
                        o.type,
                        d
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
                  (e & 1024) !== 0 && ye && y0(t.stateNode.containerInfo);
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
      function xd(t, e, l) {
        var o = l.flags;
        switch (l.tag) {
          case 0:
          case 11:
          case 15:
            Tn(t, l), o & 4 && Bl(5, l);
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
                var d = xa(
                  l.type,
                  e.memoizedProps
                );
                e = e.memoizedState;
                try {
                  t.componentDidUpdate(
                    d,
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
            o & 64 && pd(l), o & 512 && Hl(l, l.return);
            break;
          case 3:
            if (Tn(t, l), o & 64 && (o = l.updateQueue, o !== null)) {
              if (t = null, l.child !== null)
                switch (l.child.tag) {
                  case 27:
                  case 5:
                    t = Gl(l.child.stateNode);
                    break;
                  case 1:
                    t = l.child.stateNode;
                }
              try {
                su(o, t);
              } catch (_) {
                jt(l, l.return, _);
              }
            }
            break;
          case 27:
            le && e === null && o & 4 && yd(l);
          case 26:
          case 5:
            if (Tn(t, l), e === null) {
              if (o & 4) gd(l);
              else if (o & 64) {
                t = l.type, e = l.memoizedProps, d = l.stateNode;
                try {
                  Y0(
                    d,
                    t,
                    e,
                    l
                  );
                } catch (_) {
                  jt(l, l.return, _);
                }
              }
            }
            o & 512 && Hl(l, l.return);
            break;
          case 12:
            Tn(t, l);
            break;
          case 31:
            Tn(t, l), o & 4 && _d(t, l);
            break;
          case 13:
            Tn(t, l), o & 4 && kd(t, l), o & 64 && (o = l.memoizedState, o !== null && (o = o.dehydrated, o !== null && (l = Sg.bind(
              null,
              l
            ), k0(o, l))));
            break;
          case 22:
            if (o = l.memoizedState !== null || Dn, !o) {
              e = e !== null && e.memoizedState !== null || ne, d = Dn;
              var m = ne;
              Dn = o, (ne = e) && !m ? Cn(
                t,
                l,
                (l.subtreeFlags & 8772) !== 0
              ) : Tn(t, l), Dn = d, ne = m;
            }
            break;
          case 30:
            break;
          default:
            Tn(t, l);
        }
      }
      function wd(t) {
        var e = t.alternate;
        e !== null && (t.alternate = null, wd(e)), t.child = null, t.deletions = null, t.sibling = null, t.tag === 5 && (e = t.stateNode, e !== null && Xg(e)), t.stateNode = null, t.return = null, t.dependencies = null, t.memoizedProps = null, t.memoizedState = null, t.pendingProps = null, t.stateNode = null, t.updateQueue = null;
      }
      function nn(t, e, l) {
        for (l = l.child; l !== null; )
          Fs(
            t,
            e,
            l
          ), l = l.sibling;
      }
      function Fs(t, e, l) {
        if (qe && typeof qe.onCommitFiberUnmount == "function")
          try {
            qe.onCommitFiberUnmount(Vl, l);
          } catch {
          }
        switch (l.tag) {
          case 26:
            if (ln) {
              ne || mn(l, e), nn(
                t,
                e,
                l
              ), l.memoizedState ? Sf(l.memoizedState) : l.stateNode && Nf(l.stateNode);
              break;
            }
          case 27:
            if (le) {
              ne || mn(l, e);
              var o = ae, d = je;
              Za(l.type) && (ae = l.stateNode, je = !1), nn(
                t,
                e,
                l
              ), Cf(l.stateNode), ae = o, je = d;
              break;
            }
          case 5:
            ne || mn(l, e);
          case 6:
            if (ye) {
              if (o = ae, d = je, ae = null, nn(
                t,
                e,
                l
              ), ae = o, je = d, ae !== null)
                if (je)
                  try {
                    p0(ae, l.stateNode);
                  } catch (m) {
                    jt(
                      l,
                      e,
                      m
                    );
                  }
                else
                  try {
                    m0(ae, l.stateNode);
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
            ye && ae !== null && (je ? $0(
              ae,
              l.stateNode
            ) : J0(ae, l.stateNode));
            break;
          case 4:
            ye ? (o = ae, d = je, ae = l.stateNode.containerInfo, je = !0, nn(
              t,
              e,
              l
            ), ae = o, je = d) : (pn && vd(
              l.stateNode,
              l,
              pf()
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
            ne || (mn(l, e), o = l.stateNode, typeof o.componentWillUnmount == "function" && hd(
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
      function _d(t, e) {
        if (xe && e.memoizedState === null && (t = e.alternate, t !== null && (t = t.memoizedState, t !== null))) {
          t = t.dehydrated;
          try {
            V0(t);
          } catch (l) {
            jt(e, e.return, l);
          }
        }
      }
      function kd(t, e) {
        if (xe && e.memoizedState === null && (t = e.alternate, t !== null && (t = t.memoizedState, t !== null && (t = t.dehydrated, t !== null))))
          try {
            Q0(t);
          } catch (l) {
            jt(e, e.return, l);
          }
      }
      function vg(t) {
        switch (t.tag) {
          case 31:
          case 13:
          case 19:
            var e = t.stateNode;
            return e === null && (e = t.stateNode = new qf()), e;
          case 22:
            return t = t.stateNode, e = t._retryCache, e === null && (e = t._retryCache = new qf()), e;
          default:
            throw Error(s(435, t.tag));
        }
      }
      function Wr(t, e) {
        var l = vg(t);
        e.forEach(function(o) {
          if (!l.has(o)) {
            l.add(o);
            var d = Eg.bind(null, t, o);
            o.then(d, d);
          }
        });
      }
      function ve(t, e) {
        var l = e.deletions;
        if (l !== null)
          for (var o = 0; o < l.length; o++) {
            var d = l[o], m = t, _ = e;
            if (ye) {
              var O = _;
              t: for (; O !== null; ) {
                switch (O.tag) {
                  case 27:
                    if (le) {
                      if (Za(O.type)) {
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
              if (ae === null) throw Error(s(160));
              Fs(m, _, d), ae = null, je = !1;
            } else Fs(m, _, d);
            m = d.alternate, m !== null && (m.return = null), d.return = null;
          }
        if (e.subtreeFlags & 13886)
          for (e = e.child; e !== null; )
            Sd(e, t), e = e.sibling;
      }
      function Sd(t, e) {
        var l = t.alternate, o = t.flags;
        switch (t.tag) {
          case 0:
          case 11:
          case 14:
          case 15:
            ve(e, t), ke(t), o & 4 && (Zn(3, t, t.return), Bl(3, t), Zn(5, t, t.return));
            break;
          case 1:
            ve(e, t), ke(t), o & 512 && (ne || l === null || mn(l, l.return)), o & 64 && Dn && (t = t.updateQueue, t !== null && (o = t.callbacks, o !== null && (l = t.shared.hiddenCallbacks, t.shared.hiddenCallbacks = l === null ? o : l.concat(o))));
            break;
          case 26:
            if (ln) {
              var d = rn;
              if (ve(e, t), ke(t), o & 512 && (ne || l === null || mn(l, l.return)), o & 4) {
                o = l !== null ? l.memoizedState : null;
                var m = t.memoizedState;
                l === null ? m === null ? t.stateNode === null ? t.stateNode = tb(
                  d,
                  t.type,
                  t.memoizedProps,
                  t
                ) : Ef(
                  d,
                  t.type,
                  t.stateNode
                ) : t.stateNode = kf(
                  d,
                  m,
                  t.memoizedProps
                ) : o !== m ? (o === null ? l.stateNode !== null && Nf(l.stateNode) : Sf(o), m === null ? Ef(
                  d,
                  t.type,
                  t.stateNode
                ) : kf(
                  d,
                  m,
                  t.memoizedProps
                )) : m === null && t.stateNode !== null && Js(
                  t,
                  t.memoizedProps,
                  l.memoizedProps
                );
              }
              break;
            }
          case 27:
            if (le) {
              ve(e, t), ke(t), o & 512 && (ne || l === null || mn(l, l.return)), l !== null && o & 4 && Js(
                t,
                t.memoizedProps,
                l.memoizedProps
              );
              break;
            }
          case 5:
            if (ve(e, t), ke(t), o & 512 && (ne || l === null || mn(l, l.return)), ye) {
              if (t.flags & 32) {
                d = t.stateNode;
                try {
                  mf(d);
                } catch (et) {
                  jt(t, t.return, et);
                }
              }
              o & 4 && t.stateNode != null && (d = t.memoizedProps, Js(
                t,
                d,
                l !== null ? l.memoizedProps : d
              )), o & 1024 && (Lo = !0);
            } else
              pn && t.alternate !== null && (t.alternate.stateNode = t.stateNode);
            break;
          case 6:
            if (ve(e, t), ke(t), o & 4 && ye) {
              if (t.stateNode === null)
                throw Error(s(162));
              o = t.memoizedProps, l = l !== null ? l.memoizedProps : o, d = t.stateNode;
              try {
                o0(d, l, o);
              } catch (et) {
                jt(t, t.return, et);
              }
            }
            break;
          case 3:
            if (ln ? (nb(), d = rn, rn = ko(e.containerInfo), ve(e, t), rn = d) : ve(e, t), ke(t), o & 4) {
              if (ye && xe && l !== null && l.memoizedState.isDehydrated)
                try {
                  K0(e.containerInfo);
                } catch (et) {
                  jt(t, t.return, et);
                }
              if (pn) {
                o = e.containerInfo, l = e.pendingChildren;
                try {
                  gf(o, l);
                } catch (et) {
                  jt(t, t.return, et);
                }
              }
            }
            Lo && (Lo = !1, Ed(t));
            break;
          case 4:
            ln ? (l = rn, rn = ko(
              t.stateNode.containerInfo
            ), ve(e, t), ke(t), rn = l) : (ve(e, t), ke(t)), o & 4 && pn && vd(
              t.stateNode,
              t,
              t.stateNode.pendingChildren
            );
            break;
          case 12:
            ve(e, t), ke(t);
            break;
          case 31:
            ve(e, t), ke(t), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, Wr(t, o)));
            break;
          case 13:
            ve(e, t), ke(t), t.child.flags & 8192 && t.memoizedState !== null != (l !== null && l.memoizedState !== null) && (ki = Me()), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, Wr(t, o)));
            break;
          case 22:
            d = t.memoizedState !== null;
            var _ = l !== null && l.memoizedState !== null, O = Dn, $ = ne;
            if (Dn = O || d, ne = $ || _, ve(e, t), ne = $, Dn = O, ke(t), o & 8192 && (e = t.stateNode, e._visibility = d ? e._visibility & -2 : e._visibility | 1, d && (l === null || _ || Dn || ne || wa(t)), ye)) {
              t: if (l = null, ye)
                for (e = t; ; ) {
                  if (e.tag === 5 || ln && e.tag === 26) {
                    if (l === null) {
                      _ = l = e;
                      try {
                        m = _.stateNode, d ? h0(m) : b0(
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
                        var P = _.stateNode;
                        d ? g0(P) : v0(P, _.memoizedProps);
                      } catch (et) {
                        jt(_, _.return, et);
                      }
                    }
                  } else if (e.tag === 18) {
                    if (l === null) {
                      _ = e;
                      try {
                        var at = _.stateNode;
                        d ? W0(at) : F0(_.stateNode);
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
            o & 4 && (o = t.updateQueue, o !== null && (l = o.retryQueue, l !== null && (o.retryQueue = null, Wr(t, l))));
            break;
          case 19:
            ve(e, t), ke(t), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, Wr(t, o)));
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
              if (bd(o)) {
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
                    var d = l.stateNode, m = $s(t);
                    $r(t, m, d);
                    break;
                  }
                case 5:
                  var _ = l.stateNode;
                  l.flags & 32 && (mf(_), l.flags &= -33);
                  var O = $s(t);
                  $r(t, O, _);
                  break;
                case 3:
                case 4:
                  var $ = l.stateNode.containerInfo, P = $s(t);
                  Ws(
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
            jt(t, t.return, at);
          }
          t.flags &= -3;
        }
        e & 4096 && (t.flags &= -4097);
      }
      function Ed(t) {
        if (t.subtreeFlags & 1024)
          for (t = t.child; t !== null; ) {
            var e = t;
            Ed(e), e.tag === 5 && e.flags & 1024 && Fg(e.stateNode), t = t.sibling;
          }
      }
      function Tn(t, e) {
        if (e.subtreeFlags & 8772)
          for (e = e.child; e !== null; )
            xd(t, e.alternate, e), e = e.sibling;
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
              typeof l.componentWillUnmount == "function" && hd(
                e,
                e.return,
                l
              ), wa(e);
              break;
            case 27:
              le && Cf(e.stateNode);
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
          var o = e.alternate, d = t, m = e, _ = m.flags;
          switch (m.tag) {
            case 0:
            case 11:
            case 15:
              Cn(
                d,
                m,
                l
              ), Bl(4, m);
              break;
            case 1:
              if (Cn(
                d,
                m,
                l
              ), o = m, d = o.stateNode, typeof d.componentDidMount == "function")
                try {
                  d.componentDidMount();
                } catch (P) {
                  jt(o, o.return, P);
                }
              if (o = m, d = o.updateQueue, d !== null) {
                var O = o.stateNode;
                try {
                  var $ = d.shared.hiddenCallbacks;
                  if ($ !== null)
                    for (d.shared.hiddenCallbacks = null, d = 0; d < $.length; d++)
                      iu($[d], O);
                } catch (P) {
                  jt(o, o.return, P);
                }
              }
              l && _ & 64 && pd(m), Hl(m, m.return);
              break;
            case 27:
              le && yd(m);
            case 26:
            case 5:
              Cn(
                d,
                m,
                l
              ), l && o === null && _ & 4 && gd(m), Hl(m, m.return);
              break;
            case 12:
              Cn(
                d,
                m,
                l
              );
              break;
            case 31:
              Cn(
                d,
                m,
                l
              ), l && _ & 4 && _d(d, m);
              break;
            case 13:
              Cn(
                d,
                m,
                l
              ), l && _ & 4 && kd(d, m);
              break;
            case 22:
              m.memoizedState === null && Cn(
                d,
                m,
                l
              ), Hl(m, m.return);
              break;
            case 30:
              break;
            default:
              Cn(
                d,
                m,
                l
              );
          }
          e = e.sibling;
        }
      }
      function Is(t, e) {
        var l = null;
        t !== null && t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), t = null, e.memoizedState !== null && e.memoizedState.cachePool !== null && (t = e.memoizedState.cachePool.pool), t !== l && (t != null && t.refCount++, l != null && Te(l));
      }
      function Ps(t, e) {
        t = null, e.alternate !== null && (t = e.alternate.memoizedState.cache), e = e.memoizedState.cache, e !== t && (e.refCount++, t != null && Te(t));
      }
      function an(t, e, l, o) {
        if (e.subtreeFlags & 10256)
          for (e = e.child; e !== null; )
            Nd(
              t,
              e,
              l,
              o
            ), e = e.sibling;
      }
      function Nd(t, e, l, o) {
        var d = e.flags;
        switch (e.tag) {
          case 0:
          case 11:
          case 15:
            an(
              t,
              e,
              l,
              o
            ), d & 2048 && Bl(9, e);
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
            ), d & 2048 && (t = null, e.alternate !== null && (t = e.alternate.memoizedState.cache), e = e.memoizedState.cache, e !== t && (e.refCount++, t != null && Te(t)));
            break;
          case 12:
            if (d & 2048) {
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
                jt(e, e.return, $);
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
            ) : Ul(
              t,
              e
            ) : m._visibility & 2 ? an(
              t,
              e,
              l,
              o
            ) : (m._visibility |= 2, Ga(
              t,
              e,
              l,
              o,
              (e.subtreeFlags & 10256) !== 0 || !1
            )), d & 2048 && Is(_, e);
            break;
          case 24:
            an(
              t,
              e,
              l,
              o
            ), d & 2048 && Ps(e.alternate, e);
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
      function Ga(t, e, l, o, d) {
        for (d = d && ((e.subtreeFlags & 10256) !== 0 || !1), e = e.child; e !== null; ) {
          var m = t, _ = e, O = l, $ = o, P = _.flags;
          switch (_.tag) {
            case 0:
            case 11:
            case 15:
              Ga(
                m,
                _,
                O,
                $,
                d
              ), Bl(8, _);
              break;
            case 23:
              break;
            case 22:
              var at = _.stateNode;
              _.memoizedState !== null ? at._visibility & 2 ? Ga(
                m,
                _,
                O,
                $,
                d
              ) : Ul(
                m,
                _
              ) : (at._visibility |= 2, Ga(
                m,
                _,
                O,
                $,
                d
              )), d && P & 2048 && Is(
                _.alternate,
                _
              );
              break;
            case 24:
              Ga(
                m,
                _,
                O,
                $,
                d
              ), d && P & 2048 && Ps(_.alternate, _);
              break;
            default:
              Ga(
                m,
                _,
                O,
                $,
                d
              );
          }
          e = e.sibling;
        }
      }
      function Ul(t, e) {
        if (e.subtreeFlags & 10256)
          for (e = e.child; e !== null; ) {
            var l = t, o = e, d = o.flags;
            switch (o.tag) {
              case 22:
                Ul(l, o), d & 2048 && Is(
                  o.alternate,
                  o
                );
                break;
              case 24:
                Ul(l, o), d & 2048 && Ps(
                  o.alternate,
                  o
                );
                break;
              default:
                Ul(l, o);
            }
            e = e.sibling;
          }
      }
      function _a(t, e, l) {
        if (t.subtreeFlags & sl)
          for (t = t.child; t !== null; )
            zd(
              t,
              e,
              l
            ), t = t.sibling;
      }
      function zd(t, e, l) {
        switch (t.tag) {
          case 26:
            if (_a(
              t,
              e,
              l
            ), t.flags & sl)
              if (t.memoizedState !== null)
                lb(
                  l,
                  rn,
                  t.memoizedState,
                  t.memoizedProps
                );
              else {
                var o = t.stateNode, d = t.type;
                t = t.memoizedProps, ((e & 335544128) === e || xo(d, t)) && ff(l, o, d, t);
              }
            break;
          case 5:
            _a(
              t,
              e,
              l
            ), t.flags & sl && (o = t.stateNode, d = t.type, t = t.memoizedProps, ((e & 335544128) === e || xo(d, t)) && ff(l, o, d, t));
            break;
          case 3:
          case 4:
            ln ? (o = rn, rn = ko(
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
            t.memoizedState === null && (o = t.alternate, o !== null && o.memoizedState !== null ? (o = sl, sl = 16777216, _a(
              t,
              e,
              l
            ), sl = o) : _a(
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
      function Td(t) {
        var e = t.alternate;
        if (e !== null && (t = e.child, t !== null)) {
          e.child = null;
          do
            e = t.sibling, t.sibling = null, t = e;
          while (t !== null);
        }
      }
      function ql(t) {
        var e = t.deletions;
        if ((t.flags & 16) !== 0) {
          if (e !== null)
            for (var l = 0; l < e.length; l++) {
              var o = e[l];
              ce = o, Md(
                o,
                t
              );
            }
          Td(t);
        }
        if (t.subtreeFlags & 10256)
          for (t = t.child; t !== null; )
            Cd(t), t = t.sibling;
      }
      function Cd(t) {
        switch (t.tag) {
          case 0:
          case 11:
          case 15:
            ql(t), t.flags & 2048 && Zn(9, t, t.return);
            break;
          case 3:
            ql(t);
            break;
          case 12:
            ql(t);
            break;
          case 22:
            var e = t.stateNode;
            t.memoizedState !== null && e._visibility & 2 && (t.return === null || t.return.tag !== 13) ? (e._visibility &= -3, Fr(t)) : ql(t);
            break;
          default:
            ql(t);
        }
      }
      function Fr(t) {
        var e = t.deletions;
        if ((t.flags & 16) !== 0) {
          if (e !== null)
            for (var l = 0; l < e.length; l++) {
              var o = e[l];
              ce = o, Md(
                o,
                t
              );
            }
          Td(t);
        }
        for (t = t.child; t !== null; ) {
          switch (e = t, e.tag) {
            case 0:
            case 11:
            case 15:
              Zn(8, e, e.return), Fr(e);
              break;
            case 22:
              l = e.stateNode, l._visibility & 2 && (l._visibility &= -3, Fr(e));
              break;
            default:
              Fr(e);
          }
          t = t.sibling;
        }
      }
      function Md(t, e) {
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
              var d = o.sibling, m = o.return;
              if (wd(o), o === l) {
                ce = null;
                break t;
              }
              if (d !== null) {
                d.return = m, ce = d;
                break t;
              }
              ce = m;
            }
        }
      }
      function to(t) {
        var e = Yg(t);
        if (e != null) {
          if (typeof e.memoizedProps["data-testname"] != "string")
            throw Error(s(364));
          return e;
        }
        if (t = t0(t), t === null) throw Error(s(362));
        return t.stateNode.current;
      }
      function eo(t, e) {
        var l = t.tag;
        switch (e.$$typeof) {
          case vi:
            if (t.type === e.value) return !0;
            break;
          case yi:
            t: {
              for (e = e.value, t = [t, 0], l = 0; l < t.length; ) {
                var o = t[l++], d = o.tag, m = t[l++], _ = e[m];
                if (d !== 5 && d !== 26 && d !== 27 || !Kl(o)) {
                  for (; _ != null && eo(o, _); )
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
          case xi:
            if ((l === 5 || l === 26 || l === 27) && a0(t.stateNode, e.value))
              return !0;
            break;
          case _i:
            if ((l === 5 || l === 6 || l === 26 || l === 27) && (t = n0(t), t !== null && 0 <= t.indexOf(e.value)))
              return !0;
            break;
          case wi:
            if ((l === 5 || l === 26 || l === 27) && (t = t.memoizedProps["data-testname"], typeof t == "string" && t.toLowerCase() === e.value.toLowerCase()))
              return !0;
            break;
          default:
            throw Error(s(365));
        }
        return !1;
      }
      function no(t) {
        switch (t.$$typeof) {
          case vi:
            return "<" + (g(t.value) || "Unknown") + ">";
          case yi:
            return ":has(" + (no(t) || "") + ")";
          case xi:
            return '[role="' + t.value + '"]';
          case _i:
            return '"' + t.value + '"';
          case wi:
            return '[data-testname="' + t.value + '"]';
          default:
            throw Error(s(365));
        }
      }
      function jd(t, e) {
        var l = [];
        t = [t, 0];
        for (var o = 0; o < t.length; ) {
          var d = t[o++], m = d.tag, _ = t[o++], O = e[_];
          if (m !== 5 && m !== 26 && m !== 27 || !Kl(d)) {
            for (; O != null && eo(d, O); )
              _++, O = e[_];
            if (_ === e.length) l.push(d);
            else
              for (d = d.child; d !== null; )
                t.push(d, _), d = d.sibling;
          }
        }
        return l;
      }
      function ao(t, e) {
        if (!Yl) throw Error(s(363));
        t = to(t), t = jd(t, e), e = [], t = Array.from(t);
        for (var l = 0; l < t.length; ) {
          var o = t[l++], d = o.tag;
          if (d === 5 || d === 26 || d === 27)
            Kl(o) || e.push(o.stateNode);
          else
            for (o = o.child; o !== null; )
              t.push(o), o = o.sibling;
        }
        return e;
      }
      function Be() {
        return (Nt & 2) !== 0 && Tt !== 0 ? Tt & -Tt : mt.T !== null ? zl() : Vg();
      }
      function Ad() {
        if (Ke === 0)
          if ((Tt & 536870912) === 0 || Ct) {
            var t = ri;
            ri <<= 1, (ri & 3932160) === 0 && (ri = 262144), Ke = t;
          } else Ke = 536870912;
        return t = Ge.current, t !== null && (t.flags |= 32), Ke;
      }
      function Ce(t, e, l) {
        (t === Bt && (Rt === 2 || Rt === 9) || t.cancelPendingCommit !== null) && (Ya(t, 0), Jn(
          t,
          Tt,
          Ke,
          !1
        )), I(t, l), ((Nt & 2) === 0 || t !== Bt) && (t === Bt && ((Nt & 2) === 0 && (Aa |= l), $t === 4 && Jn(
          t,
          Tt,
          Ke,
          !1
        )), Re(t));
      }
      function Od(t, e, l) {
        if ((Nt & 6) !== 0) throw Error(s(327));
        var o = !l && (e & 127) === 0 && (e & t.expiredLanes) === 0 || k(t, e), d = o ? wg(t, e) : ro(t, e, !0), m = o;
        do {
          if (d === 0) {
            ol && !o && Jn(t, e, 0, !1);
            break;
          } else {
            if (l = t.current.alternate, m && !yg(l)) {
              d = ro(t, e, !1), m = !1;
              continue;
            }
            if (d === 2) {
              if (m = e, t.errorRecoveryDisabledLanes & m)
                var _ = 0;
              else
                _ = t.pendingLanes & -536870913, _ = _ !== 0 ? _ : _ & 536870912 ? 536870912 : 0;
              if (_ !== 0) {
                e = _;
                t: {
                  var O = t;
                  d = Il;
                  var $ = xe && O.current.memoizedState.isDehydrated;
                  if ($ && (Ya(O, _).flags |= 256), _ = ro(
                    O,
                    _,
                    !1
                  ), _ !== 2) {
                    if (Go && !$) {
                      O.errorRecoveryDisabledLanes |= m, Aa |= m, d = 4;
                      break t;
                    }
                    m = Ae, Ae = d, m !== null && (Ae === null ? Ae = m : Ae.push.apply(
                      Ae,
                      m
                    ));
                  }
                  d = _;
                }
                if (m = !1, d !== 2) continue;
              }
            }
            if (d === 1) {
              Ya(t, 0), Jn(t, e, 0, !0);
              break;
            }
            t: {
              switch (o = t, m = d, m) {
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
                  Ae = null;
                  break;
                case 3:
                case 5:
                  break;
                default:
                  throw Error(s(329));
              }
              if ((e & 62914560) === e && (d = ki + 300 - Me(), 10 < d)) {
                if (Jn(
                  o,
                  e,
                  Ke,
                  !ea
                ), K(o, 0, !0) !== 0) break t;
                Hn = e, o.timeoutHandle = Lg(
                  Rd.bind(
                    null,
                    o,
                    l,
                    Ae,
                    Si,
                    Ko,
                    e,
                    Ke,
                    Aa,
                    cl,
                    ea,
                    m,
                    "Throttled",
                    -0,
                    0
                  ),
                  d
                );
                break t;
              }
              Rd(
                o,
                l,
                Ae,
                Si,
                Ko,
                e,
                Ke,
                Aa,
                cl,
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
      function Rd(t, e, l, o, d, m, _, O, $, P, at, et, st, xt) {
        if (t.timeoutHandle = Sa, et = e.subtreeFlags, et & 8192 || (et & 16785408) === 16785408) {
          et = $g(), zd(
            e,
            m,
            et
          );
          var pe = (m & 62914560) === m ? ki - Me() : (m & 4194048) === m ? Lf - Me() : 0;
          if (pe = Wg(
            et,
            pe
          ), pe !== null) {
            Hn = m, t.cancelPendingCommit = pe(
              Kd.bind(
                null,
                t,
                e,
                m,
                l,
                o,
                d,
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
        Kd(
          t,
          e,
          m,
          l,
          o,
          d,
          _,
          O,
          $
        );
      }
      function yg(t) {
        for (var e = t; ; ) {
          var l = e.tag;
          if ((l === 0 || l === 11 || l === 15) && e.flags & 16384 && (l = e.updateQueue, l !== null && (l = l.stores, l !== null)))
            for (var o = 0; o < l.length; o++) {
              var d = l[o], m = d.getSnapshot;
              d = d.value;
              try {
                if (!Le(m(), d)) return !1;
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
        e &= ~Yo, e &= ~Aa, t.suspendedLanes |= e, t.pingedLanes &= ~e, o && (t.warmLanes |= e), o = t.expirationTimes;
        for (var d = e; 0 < d; ) {
          var m = 31 - Ue(d), _ = 1 << m;
          o[m] = -1, d &= ~_;
        }
        l !== 0 && h(t, l, e);
      }
      function Dd() {
        return (Nt & 6) === 0 ? (Yn(0), !1) : !0;
      }
      function lo() {
        if (zt !== null) {
          if (Rt === 0)
            var t = zt.return;
          else
            t = zt, On = Na = null, Es(t), nl = null, Jl = 0, t = zt;
          for (; t !== null; )
            md(t.alternate, t), t = t.return;
          zt = null;
        }
      }
      function Ya(t, e) {
        var l = t.timeoutHandle;
        l !== Sa && (t.timeoutHandle = Sa, Gg(l)), l = t.cancelPendingCommit, l !== null && (t.cancelPendingCommit = null, l()), Hn = 0, lo(), Bt = t, zt = l = Mn(t.current, null), Tt = e, Rt = 0, Ye = null, ea = !1, ol = k(t, e), Go = !1, cl = Ke = Yo = Aa = na = $t = 0, Ae = Il = null, Ko = !1, (e & 8) !== 0 && (e |= e & 32);
        var o = t.entangledLanes;
        if (o !== 0)
          for (t = t.entanglements, o &= e; 0 < o; ) {
            var d = 31 - Ue(o), m = 1 << d;
            e |= t[d], o &= ~m;
          }
        return Bn = e, Or(), l;
      }
      function Bd(t, e) {
        wt = null, mt.H = Wl, e === el || e === mi ? (e = Gt(), Rt = 3) : e === Oo ? (e = Gt(), Rt = 4) : Rt = e === Uo ? 8 : e !== null && typeof e == "object" && typeof e.then == "function" ? 6 : 1, Ye = e, zt === null && ($t = 1, Kr(
          t,
          U(e, t.current)
        ));
      }
      function Hd() {
        var t = Ge.current;
        return t === null ? !0 : (Tt & 4194048) === Tt ? We === null : (Tt & 62914560) === Tt || (Tt & 536870912) !== 0 ? t === We : !1;
      }
      function Ud() {
        var t = mt.H;
        return mt.H = Wl, t === null ? Wl : t;
      }
      function qd() {
        var t = mt.A;
        return mt.A = yb, t;
      }
      function Ir() {
        $t = 4, ea || (Tt & 4194048) !== Tt && Ge.current !== null || (ol = !0), (na & 134217727) === 0 && (Aa & 134217727) === 0 || Bt === null || Jn(
          Bt,
          Tt,
          Ke,
          !1
        );
      }
      function ro(t, e, l) {
        var o = Nt;
        Nt |= 2;
        var d = Ud(), m = qd();
        (Bt !== t || Tt !== e) && (Si = null, Ya(t, e)), e = !1;
        var _ = $t;
        t: do
          try {
            if (Rt !== 0 && zt !== null) {
              var O = zt, $ = Ye;
              switch (Rt) {
                case 8:
                  lo(), _ = 6;
                  break t;
                case 3:
                case 2:
                case 9:
                case 6:
                  Ge.current === null && (e = !0);
                  var P = Rt;
                  if (Rt = 0, Ye = null, Ka(t, O, $, P), l && ol) {
                    _ = 0;
                    break t;
                  }
                  break;
                default:
                  P = Rt, Rt = 0, Ye = null, Ka(t, O, $, P);
              }
            }
            xg(), _ = $t;
            break;
          } catch (at) {
            Bd(t, at);
          }
        while (!0);
        return e && t.shellSuspendCounter++, On = Na = null, Nt = o, mt.H = d, mt.A = m, zt === null && (Bt = null, Tt = 0, Or()), _;
      }
      function xg() {
        for (; zt !== null; ) Ld(zt);
      }
      function wg(t, e) {
        var l = Nt;
        Nt |= 2;
        var o = Ud(), d = qd();
        Bt !== t || Tt !== e ? (Si = null, Pl = Me() + 500, Ya(t, e)) : ol = k(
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
                  Rt = 0, Ye = null, Ka(t, e, m, 1);
                  break;
                case 2:
                case 9:
                  if (it(m)) {
                    Rt = 0, Ye = null, Gd(e);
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
                  it(m) ? (Rt = 0, Ye = null, Gd(e)) : (Rt = 0, Ye = null, Ka(t, e, m, 7));
                  break;
                case 5:
                  var _ = null;
                  switch (zt.tag) {
                    case 26:
                      _ = zt.memoizedState;
                    case 5:
                    case 27:
                      var O = zt, $ = O.type, P = O.pendingProps;
                      if (_ ? zf(_) : df(O.stateNode, $, P)) {
                        Rt = 0, Ye = null;
                        var at = O.sibling;
                        if (at !== null) zt = at;
                        else {
                          var et = O.return;
                          et !== null ? (zt = et, Pr(et)) : zt = null;
                        }
                        break e;
                      }
                  }
                  Rt = 0, Ye = null, Ka(t, e, m, 5);
                  break;
                case 6:
                  Rt = 0, Ye = null, Ka(t, e, m, 6);
                  break;
                case 8:
                  lo(), $t = 6;
                  break t;
                default:
                  throw Error(s(462));
              }
            }
            _g();
            break;
          } catch (st) {
            Bd(t, st);
          }
        while (!0);
        return On = Na = null, mt.H = o, mt.A = d, Nt = l, zt !== null ? 0 : (Bt = null, Tt = 0, Or(), $t);
      }
      function _g() {
        for (; zt !== null && !ob(); )
          Ld(zt);
      }
      function Ld(t) {
        var e = od(
          t.alternate,
          t,
          Bn
        );
        t.memoizedProps = t.pendingProps, e === null ? Pr(t) : zt = e;
      }
      function Gd(t) {
        var e = t, l = e.alternate;
        switch (e.tag) {
          case 15:
          case 0:
            e = nd(
              l,
              e,
              e.pendingProps,
              e.type,
              void 0,
              Tt
            );
            break;
          case 11:
            e = nd(
              l,
              e,
              e.pendingProps,
              e.type.render,
              e.ref,
              Tt
            );
            break;
          case 5:
            Es(e);
          default:
            md(l, e), e = zt = Fd(e, Bn), e = od(l, e, Bn);
        }
        t.memoizedProps = t.pendingProps, e === null ? Pr(t) : zt = e;
      }
      function Ka(t, e, l, o) {
        On = Na = null, Es(e), nl = null, Jl = 0;
        var d = e.return;
        try {
          if (fg(
            t,
            d,
            e,
            l,
            Tt
          )) {
            $t = 1, Kr(
              t,
              U(l, t.current)
            ), zt = null;
            return;
          }
        } catch (m) {
          if (d !== null) throw zt = d, m;
          $t = 1, Kr(
            t,
            U(l, t.current)
          ), zt = null;
          return;
        }
        e.flags & 32768 ? (Ct || o === 1 ? t = !0 : ol || (Tt & 536870912) !== 0 ? t = !1 : (ea = t = !0, (o === 2 || o === 9 || o === 3 || o === 6) && (o = Ge.current, o !== null && o.tag === 13 && (o.flags |= 16384))), Yd(e, t)) : Pr(e);
      }
      function Pr(t) {
        var e = t;
        do {
          if ((e.flags & 32768) !== 0) {
            Yd(
              e,
              ea
            );
            return;
          }
          t = e.return;
          var l = hg(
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
      function Yd(t, e) {
        do {
          var l = gg(t.alternate, t);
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
      function Kd(t, e, l, o, d, m, _, O, $) {
        t.cancelPendingCommit = null;
        do
          Ll();
        while (re !== 0);
        if ((Nt & 6) !== 0) throw Error(s(327));
        if (e !== null) {
          if (e === t.current)
            throw Error(s(177));
          if (m = e.lanes | e.childLanes, m |= Ro, w(
            t,
            l,
            m,
            _,
            O,
            $
          ), t === Bt && (zt = Bt = null, Tt = 0), ul = e, la = t, Hn = l, Vo = m, Qo = d, Gf = o, (e.subtreeFlags & 10256) !== 0 || (e.flags & 10256) !== 0 ? (t.callbackNode = null, t.callbackPriority = 0, Ng(No, function() {
            return Jd(), null;
          })) : (t.callbackNode = null, t.callbackPriority = 0), o = (e.flags & 13878) !== 0, (e.subtreeFlags & 13878) !== 0 || o) {
            o = mt.T, mt.T = null, d = An(), oe(2), _ = Nt, Nt |= 4;
            try {
              bg(t, e, l);
            } finally {
              Nt = _, oe(d), mt.T = o;
            }
          }
          re = 1, Vd(), Qd(), Xd();
        }
      }
      function Vd() {
        if (re === 1) {
          re = 0;
          var t = la, e = ul, l = (e.flags & 13878) !== 0;
          if ((e.subtreeFlags & 13878) !== 0 || l) {
            l = mt.T, mt.T = null;
            var o = An();
            oe(2);
            var d = Nt;
            Nt |= 4;
            try {
              Sd(e, t), Ug(t.containerInfo);
            } finally {
              Nt = d, oe(o), mt.T = l;
            }
          }
          t.current = e, re = 2;
        }
      }
      function Qd() {
        if (re === 2) {
          re = 0;
          var t = la, e = ul, l = (e.flags & 8772) !== 0;
          if ((e.subtreeFlags & 8772) !== 0 || l) {
            l = mt.T, mt.T = null;
            var o = An();
            oe(2);
            var d = Nt;
            Nt |= 4;
            try {
              xd(t, e.alternate, e);
            } finally {
              Nt = d, oe(o), mt.T = l;
            }
          }
          re = 3;
        }
      }
      function Xd() {
        if (re === 4 || re === 3) {
          re = 0, cb();
          var t = la, e = ul, l = Hn, o = Gf;
          (e.subtreeFlags & 10256) !== 0 || (e.flags & 10256) !== 0 ? re = 5 : (re = 0, ul = la = null, Zd(t, t.pendingLanes));
          var d = t.pendingLanes;
          if (d === 0 && (aa = null), M(l), e = e.stateNode, qe && typeof qe.onCommitFiberRoot == "function")
            try {
              qe.onCommitFiberRoot(
                Vl,
                e,
                void 0,
                (e.current.flags & 128) === 128
              );
            } catch {
            }
          if (o !== null) {
            e = mt.T, d = An(), oe(2), mt.T = null;
            try {
              for (var m = t.onRecoverableError, _ = 0; _ < o.length; _++) {
                var O = o[_];
                m(O.value, {
                  componentStack: O.stack
                });
              }
            } finally {
              mt.T = e, oe(d);
            }
          }
          (Hn & 3) !== 0 && Ll(), Re(t), d = t.pendingLanes, (l & 261930) !== 0 && (d & 42) !== 0 ? t === Xo ? tr++ : (tr = 0, Xo = t) : tr = 0, xe && Z0(), Yn(0);
        }
      }
      function Zd(t, e) {
        (t.pooledCacheLanes &= e) === 0 && (e = t.pooledCache, e != null && (t.pooledCache = null, Te(e)));
      }
      function Ll() {
        return Vd(), Qd(), Xd(), Jd();
      }
      function Jd() {
        if (re !== 5) return !1;
        var t = la, e = Vo;
        Vo = 0;
        var l = M(Hn), o = 32 > l ? 32 : l;
        l = mt.T;
        var d = An();
        try {
          oe(o), mt.T = null, o = Qo, Qo = null;
          var m = la, _ = Hn;
          if (re = 0, ul = la = null, Hn = 0, (Nt & 6) !== 0)
            throw Error(s(331));
          var O = Nt;
          if (Nt |= 4, Cd(m.current), Nd(
            m,
            m.current,
            _,
            o
          ), Nt = O, Yn(0, !1), qe && typeof qe.onPostCommitFiberRoot == "function")
            try {
              qe.onPostCommitFiberRoot(Vl, m);
            } catch {
            }
          return !0;
        } finally {
          oe(d), mt.T = l, Zd(t, e);
        }
      }
      function $d(t, e, l) {
        e = U(l, e), e = Hs(t.stateNode, e, 2), t = Vn(t, e, 2), t !== null && (I(t, 2), Re(t));
      }
      function jt(t, e, l) {
        if (t.tag === 3)
          $d(t, t, l);
        else
          for (; e !== null; ) {
            if (e.tag === 3) {
              $d(
                e,
                t,
                l
              );
              break;
            } else if (e.tag === 1) {
              var o = e.stateNode;
              if (typeof e.type.getDerivedStateFromError == "function" || typeof o.componentDidCatch == "function" && (aa === null || !aa.has(o))) {
                t = U(l, t), l = Ju(2), o = Vn(e, l, 2), o !== null && ($u(
                  l,
                  o,
                  e,
                  t
                ), I(o, 2), Re(o));
                break;
              }
            }
            e = e.return;
          }
      }
      function io(t, e, l) {
        var o = t.pingCache;
        if (o === null) {
          o = t.pingCache = new xb();
          var d = /* @__PURE__ */ new Set();
          o.set(e, d);
        } else
          d = o.get(e), d === void 0 && (d = /* @__PURE__ */ new Set(), o.set(e, d));
        d.has(l) || (Go = !0, d.add(l), t = kg.bind(null, t, e, l), e.then(t, t));
      }
      function kg(t, e, l) {
        var o = t.pingCache;
        o !== null && o.delete(e), t.pingedLanes |= t.suspendedLanes & l, t.warmLanes &= ~l, Bt === t && (Tt & l) === l && ($t === 4 || $t === 3 && (Tt & 62914560) === Tt && 300 > Me() - ki ? (Nt & 2) === 0 && Ya(t, 0) : Yo |= l, cl === Tt && (cl = 0)), Re(t);
      }
      function Wd(t, e) {
        e === 0 && (e = q()), t = ya(t, e), t !== null && (I(t, e), Re(t));
      }
      function Sg(t) {
        var e = t.memoizedState, l = 0;
        e !== null && (l = e.retryLane), Wd(t, l);
      }
      function Eg(t, e) {
        var l = 0;
        switch (t.tag) {
          case 31:
          case 13:
            var o = t.stateNode, d = t.memoizedState;
            d !== null && (l = d.retryLane);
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
        o !== null && o.delete(e), Wd(t, l);
      }
      function Ng(t, e) {
        return si(t, e);
      }
      function zg(t, e, l, o) {
        this.tag = t, this.key = l, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.refCleanup = this.ref = null, this.pendingProps = e, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = o, this.subtreeFlags = this.flags = 0, this.deletions = null, this.childLanes = this.lanes = 0, this.alternate = null;
      }
      function so(t) {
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
      function Fd(t, e) {
        t.flags &= 65011714;
        var l = t.alternate;
        return l === null ? (t.childLanes = 0, t.lanes = e, t.child = null, t.subtreeFlags = 0, t.memoizedProps = null, t.memoizedState = null, t.updateQueue = null, t.dependencies = null, t.stateNode = null) : (t.childLanes = l.childLanes, t.lanes = l.lanes, t.child = l.child, t.subtreeFlags = 0, t.deletions = null, t.memoizedProps = l.memoizedProps, t.memoizedState = l.memoizedState, t.updateQueue = l.updateQueue, t.type = l.type, e = l.dependencies, t.dependencies = e === null ? null : {
          lanes: e.lanes,
          firstContext: e.firstContext
        }), t;
      }
      function ti(t, e, l, o, d, m) {
        var _ = 0;
        if (o = t, typeof t == "function") so(t) && (_ = 1);
        else if (typeof t == "string")
          _ = ln && le ? wf(t, l, fe.current) ? 26 : Mf(t) ? 27 : 5 : ln ? wf(
            t,
            l,
            fe.current
          ) ? 26 : 5 : le && Mf(t) ? 27 : 5;
        else
          t: switch (t) {
            case vo:
              return t = r(31, l, e, d), t.elementType = vo, t.lanes = m, t;
            case Qa:
              return ka(
                l.children,
                d,
                m,
                e
              );
            case lf:
              _ = 8, d |= 24;
              break;
            case mo:
              return t = r(12, l, e, d | 2), t.elementType = mo, t.lanes = m, t;
            case ho:
              return t = r(13, l, e, d), t.elementType = ho, t.lanes = m, t;
            case go:
              return t = r(19, l, e, d), t.elementType = go, t.lanes = m, t;
            default:
              if (typeof t == "object" && t !== null)
                switch (t.$$typeof) {
                  case $n:
                    _ = 10;
                    break t;
                  case rf:
                    _ = 9;
                    break t;
                  case po:
                    _ = 11;
                    break t;
                  case bo:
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
        return e = r(_, l, e, d), e.elementType = t, e.type = o, e.lanes = m, e;
      }
      function ka(t, e, l, o) {
        return t = r(7, t, o, e), t.lanes = l, t;
      }
      function oo(t, e, l) {
        return t = r(6, t, null, e), t.lanes = l, t;
      }
      function Id(t) {
        var e = r(18, null, null, 0);
        return e.stateNode = t, e;
      }
      function co(t, e, l) {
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
      function Tg(t, e, l, o, d, m, _, O, $) {
        this.tag = 1, this.containerInfo = t, this.pingCache = this.current = this.pendingChildren = null, this.timeoutHandle = Sa, this.callbackNode = this.next = this.pendingContext = this.context = this.cancelPendingCommit = null, this.callbackPriority = 0, this.expirationTimes = X(-1), this.entangledLanes = this.shellSuspendCounter = this.errorRecoveryDisabledLanes = this.expiredLanes = this.warmLanes = this.pingedLanes = this.suspendedLanes = this.pendingLanes = 0, this.entanglements = X(0), this.hiddenUpdates = X(null), this.identifierPrefix = o, this.onUncaughtError = d, this.onCaughtError = m, this.onRecoverableError = _, this.pooledCache = null, this.pooledCacheLanes = 0, this.formState = $, this.incompleteTransitions = /* @__PURE__ */ new Map();
      }
      function Pd(t, e, l, o, d, m, _, O, $, P, at, et) {
        return t = new Tg(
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
        }, hs(m), t;
      }
      function tf(t) {
        return t ? (t = $a, t) : $a;
      }
      function ef(t) {
        var e = t._reactInternals;
        if (e === void 0)
          throw typeof t.render == "function" ? Error(s(188)) : (t = Object.keys(t).join(","), Error(s(268, t)));
        return t = u(e), t = t !== null ? p(t) : null, t === null ? null : Gl(t.stateNode);
      }
      function nf(t, e, l, o, d, m) {
        d = tf(d), o.context === null ? o.context = d : o.pendingContext = d, o = Kn(e), o.payload = { element: l }, m = m === void 0 ? null : m, m !== null && (o.callback = m), l = Vn(t, o, e), l !== null && (Ce(l, t, e), Cl(l, t, e));
      }
      function af(t, e) {
        if (t = t.memoizedState, t !== null && t.dehydrated !== null) {
          var l = t.retryLane;
          t.retryLane = l !== 0 && l < e ? l : e;
        }
      }
      function uo(t, e) {
        af(t, e), (t = t.alternate) && af(t, e);
      }
      var Et = {}, Cg = Ib, He = Ep(), fo = Object.assign, Mg = Symbol.for("react.element"), ei = Symbol.for("react.transitional.element"), Va = Symbol.for("react.portal"), Qa = Symbol.for("react.fragment"), lf = Symbol.for("react.strict_mode"), mo = Symbol.for("react.profiler"), rf = Symbol.for("react.consumer"), $n = Symbol.for("react.context"), po = Symbol.for("react.forward_ref"), ho = Symbol.for("react.suspense"), go = Symbol.for("react.suspense_list"), bo = Symbol.for("react.memo"), Wn = Symbol.for("react.lazy"), vo = Symbol.for("react.activity"), jg = Symbol.for("react.memo_cache_sentinel"), sf = Symbol.iterator, Ag = Symbol.for("react.client.reference"), ni = Array.isArray, mt = Cg.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, Og = a.rendererVersion, Rg = a.rendererPackageName, of = a.extraDevToolsConfig, Gl = a.getPublicInstance, Dg = a.getRootHostContext, Bg = a.getChildHostContext, Hg = a.prepareForCommit, Ug = a.resetAfterCommit, qg = a.createInstance;
      a.cloneMutableInstance;
      var yo = a.appendInitialChild, cf = a.finalizeInitialChildren, ai = a.shouldSetTextContent, uf = a.createTextInstance;
      a.cloneMutableTextInstance;
      var Lg = a.scheduleTimeout, Gg = a.cancelTimeout, Sa = a.noTimeout, jn = a.isPrimaryRenderer;
      a.warnsIfNotActing;
      var ye = a.supportsMutation, pn = a.supportsPersistence, xe = a.supportsHydration, Yg = a.getInstanceFromNode;
      a.beforeActiveInstanceBlur;
      var Kg = a.preparePortalMount;
      a.prepareScopeUpdate, a.getInstanceFromScope;
      var oe = a.setCurrentUpdatePriority, An = a.getCurrentUpdatePriority, Vg = a.resolveUpdatePriority;
      a.trackSchedulerEvent, a.resolveEventType, a.resolveEventTimeStamp;
      var Qg = a.shouldAttemptEagerTransition, Xg = a.detachDeletedInstance;
      a.requestPostPaintCallback;
      var Zg = a.maySuspendCommit, Jg = a.maySuspendCommitOnUpdate, xo = a.maySuspendCommitInSyncRender, df = a.preloadInstance, $g = a.startSuspendingCommit, ff = a.suspendInstance;
      a.suspendOnActiveViewTransition;
      var Wg = a.waitForCommitToBeReady;
      a.getSuspendedCommitReason;
      var Xa = a.NotPendingTransition, Ea = a.HostTransitionContext, Fg = a.resetFormInstance;
      a.bindToConsole;
      var Ig = a.supportsMicrotasks, Pg = a.scheduleMicrotask, Yl = a.supportsTestSelectors, t0 = a.findFiberRoot, e0 = a.getBoundingRect, n0 = a.getTextContent, Kl = a.isHiddenSubtree, a0 = a.matchAccessibilityRole, l0 = a.setFocusIfFocusable, r0 = a.setupIntersectionObserver, i0 = a.appendChild, s0 = a.appendChildToContainer, o0 = a.commitTextUpdate, c0 = a.commitMount, u0 = a.commitUpdate, d0 = a.insertBefore, f0 = a.insertInContainerBefore, m0 = a.removeChild, p0 = a.removeChildFromContainer, mf = a.resetTextContent, h0 = a.hideInstance, g0 = a.hideTextInstance, b0 = a.unhideInstance, v0 = a.unhideTextInstance;
      a.cancelViewTransitionName, a.cancelRootViewTransitionName, a.restoreRootViewTransitionName, a.cloneRootViewTransitionContainer, a.removeRootViewTransitionClone, a.measureClonedInstance, a.hasInstanceChanged, a.hasInstanceAffectedParent, a.startViewTransition, a.startGestureTransition, a.stopViewTransition, a.getCurrentGestureOffset, a.createViewTransitionInstance;
      var y0 = a.clearContainer;
      a.createFragmentInstance, a.updateFragmentInstanceFiber, a.commitNewChildToFragmentInstance, a.deleteChildFromFragmentInstance;
      var x0 = a.cloneInstance, pf = a.createContainerChildSet, hf = a.appendChildToContainerChildSet, w0 = a.finalizeContainerChildren, gf = a.replaceContainerChildren, bf = a.cloneHiddenInstance, vf = a.cloneHiddenTextInstance, wo = a.isSuspenseInstancePending, _o = a.isSuspenseInstanceFallback, _0 = a.getSuspenseInstanceFallbackErrorDetails, k0 = a.registerSuspenseInstanceRetry, S0 = a.canHydrateFormStateMarker, E0 = a.isFormStateMarkerMatching, yf = a.getNextHydratableSibling, N0 = a.getNextHydratableSiblingAfterSingleton, z0 = a.getFirstHydratableChild, T0 = a.getFirstHydratableChildWithinContainer, C0 = a.getFirstHydratableChildWithinActivityInstance, M0 = a.getFirstHydratableChildWithinSuspenseInstance, j0 = a.getFirstHydratableChildWithinSingleton, A0 = a.canHydrateInstance, O0 = a.canHydrateTextInstance, R0 = a.canHydrateActivityInstance, D0 = a.canHydrateSuspenseInstance, B0 = a.hydrateInstance, H0 = a.hydrateTextInstance, U0 = a.hydrateActivityInstance, q0 = a.hydrateSuspenseInstance, L0 = a.getNextHydratableInstanceAfterActivityInstance, G0 = a.getNextHydratableInstanceAfterSuspenseInstance, Y0 = a.commitHydratedInstance, K0 = a.commitHydratedContainer, V0 = a.commitHydratedActivityInstance, Q0 = a.commitHydratedSuspenseInstance, X0 = a.finalizeHydratedChildren, Z0 = a.flushHydrationEvents;
      a.clearActivityBoundary;
      var J0 = a.clearSuspenseBoundary;
      a.clearActivityBoundaryFromContainer;
      var $0 = a.clearSuspenseBoundaryFromContainer, W0 = a.hideDehydratedBoundary, F0 = a.unhideDehydratedBoundary, xf = a.shouldDeleteUnhydratedTailInstances;
      a.diffHydratedPropsForDevWarnings, a.diffHydratedTextForDevWarnings, a.describeHydratableInstanceForDevWarnings;
      var I0 = a.validateHydratableInstance, P0 = a.validateHydratableTextInstance, ln = a.supportsResources, wf = a.isHostHoistableType, ko = a.getHoistableRoot, _f = a.getResource, kf = a.acquireResource, Sf = a.releaseResource, tb = a.hydrateHoistable, Ef = a.mountHoistable, Nf = a.unmountHoistable, eb = a.createHoistableInstance, nb = a.prepareToCommitHoistables, ab = a.mayResourceSuspendCommit, zf = a.preloadResource, lb = a.suspendResource, le = a.supportsSingletons, Tf = a.resolveSingletonInstance, rb = a.acquireSingletonInstance, Cf = a.releaseSingletonInstance, Mf = a.isHostSingletonType, Za = a.isSingletonScope, So = [], Ja = -1, $a = {}, Ue = Math.clz32 ? Math.clz32 : T, ib = Math.log, sb = Math.LN2, li = 256, ri = 262144, ii = 4194304, si = He.unstable_scheduleCallback, Eo = He.unstable_cancelCallback, ob = He.unstable_shouldYield, cb = He.unstable_requestPaint, Me = He.unstable_now, jf = He.unstable_ImmediatePriority, ub = He.unstable_UserBlockingPriority, No = He.unstable_NormalPriority, db = He.unstable_IdlePriority, fb = He.log, mb = He.unstable_setDisableYieldValue, Vl = null, qe = null, Le = typeof Object.is == "function" ? Object.is : Z, Af = typeof reportError == "function" ? reportError : function(t) {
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
      }, pb = Object.prototype.hasOwnProperty, zo, Of, To = !1, Rf = /* @__PURE__ */ new WeakMap(), Wa = [], Fa = 0, oi = null, Ql = 0, Xe = [], Ze = 0, Fn = null, hn = 1, gn = "", fe = y(null), Xl = y(null), In = y(null), ci = y(null), me = null, Yt = null, Ct = !1, Pn = null, Je = !1, Co = Error(s(519)), ui = y(null), Na = null, On = null, hb = typeof AbortController < "u" ? AbortController : function() {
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
      }, gb = He.unstable_scheduleCallback, bb = He.unstable_NormalPriority, Kt = {
        $$typeof: $n,
        Consumer: null,
        Provider: null,
        _currentValue: null,
        _currentValue2: null,
        _threadCount: 0
      }, di = null, Ia = null, Mo = !1, fi = !1, jo = !1, za = 0, Zl = null, Ao = 0, Pa = 0, tl = null, Df = mt.S;
      mt.S = function(t, e) {
        Lf = Me(), typeof e == "object" && e !== null && typeof e.then == "function" && fs(t, e), Df !== null && Df(t, e);
      };
      var Ta = y(null), el = Error(s(460)), Oo = Error(s(474)), mi = Error(s(542)), pi = { then: function() {
      } }, Ca = null, nl = null, Jl = 0, Ma = lu(!0), Bf = lu(!1), $e = [], al = 0, Ro = 0, ta = !1, Do = !1, ll = y(null), hi = y(0), Ge = y(null), We = null, It = y(0), Rn = 0, wt = null, Dt = null, te = null, gi = !1, rl = !1, ja = !1, bi = 0, $l = 0, il = null, vb = 0, Wl = {
        readContext: Pt,
        use: Ur,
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
      Wl.useEffectEvent = Jt;
      var Hf = {
        readContext: Pt,
        use: Ur,
        useCallback: function(t, e) {
          return _e().memoizedState = [
            t,
            e === void 0 ? null : e
          ], t;
        },
        useContext: Pt,
        useEffect: Cu,
        useImperativeHandle: function(t, e, l) {
          l = l != null ? l.concat([t]) : null, Lr(
            4194308,
            4,
            Ou.bind(null, e, t),
            l
          );
        },
        useLayoutEffect: function(t, e) {
          return Lr(4194308, 4, t, e);
        },
        useInsertionEffect: function(t, e) {
          Lr(4, 2, t, e);
        },
        useMemo: function(t, e) {
          var l = _e();
          e = e === void 0 ? null : e;
          var o = t();
          if (ja) {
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
            var d = l(e);
            if (ja) {
              H(!0);
              try {
                l(e);
              } finally {
                H(!1);
              }
            }
          } else d = e;
          return o.memoizedState = o.baseState = d, t = {
            pending: null,
            lanes: 0,
            dispatch: null,
            lastRenderedReducer: t,
            lastRenderedState: d
          }, o.queue = t, t = t.dispatch = dg.bind(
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
          t = Cs(t);
          var e = t.queue, l = Yu.bind(
            null,
            wt,
            e
          );
          return e.dispatch = l, [t.memoizedState, l];
        },
        useDebugValue: As,
        useDeferredValue: function(t, e) {
          var l = _e();
          return Os(l, t, e);
        },
        useTransition: function() {
          var t = Cs(!1);
          return t = Uu.bind(
            null,
            wt,
            t.queue,
            !0,
            !1
          ), _e().memoizedState = t, [!1, t];
        },
        useSyncExternalStore: function(t, e, l) {
          var o = wt, d = _e();
          if (Ct) {
            if (l === void 0)
              throw Error(s(407));
            l = l();
          } else {
            if (l = e(), Bt === null)
              throw Error(s(349));
            (Tt & 127) !== 0 || mu(o, e, l);
          }
          d.memoizedState = l;
          var m = { value: l, getSnapshot: e };
          return d.queue = m, Cu(hu.bind(null, o, m, t), [
            t
          ]), o.flags |= 2048, La(
            9,
            { destroy: void 0 },
            pu.bind(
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
            l = (o & ~(1 << 32 - Ue(o) - 1)).toString(32) + l, e = "_" + e + "R_" + l, l = bi++, 0 < l && (e += "H" + l.toString(32)), e += "_";
          } else
            l = vb++, e = "_" + e + "r_" + l.toString(32) + "_";
          return t.memoizedState = e;
        },
        useHostTransitionStatus: Rs,
        useFormState: Su,
        useActionState: Su,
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
          return e.queue = l, e = Ds.bind(
            null,
            wt,
            !0,
            l
          ), l.dispatch = e, [t, e];
        },
        useMemoCache: Ns,
        useCacheRefresh: function() {
          return _e().memoizedState = ug.bind(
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
      }, Bo = {
        readContext: Pt,
        use: Ur,
        useCallback: Du,
        useContext: Pt,
        useEffect: js,
        useImperativeHandle: Ru,
        useInsertionEffect: ju,
        useLayoutEffect: Au,
        useMemo: Bu,
        useReducer: qr,
        useRef: Tu,
        useState: function() {
          return qr(Nn);
        },
        useDebugValue: As,
        useDeferredValue: function(t, e) {
          var l = Ft();
          return Hu(
            l,
            Dt.memoizedState,
            t,
            e
          );
        },
        useTransition: function() {
          var t = qr(Nn)[0], e = Ft().memoizedState;
          return [
            typeof t == "boolean" ? t : Al(t),
            e
          ];
        },
        useSyncExternalStore: fu,
        useId: Lu,
        useHostTransitionStatus: Rs,
        useFormState: Eu,
        useActionState: Eu,
        useOptimistic: function(t, e) {
          var l = Ft();
          return vu(l, Dt, t, e);
        },
        useMemoCache: Ns,
        useCacheRefresh: Gu
      };
      Bo.useEffectEvent = Mu;
      var Uf = {
        readContext: Pt,
        use: Ur,
        useCallback: Du,
        useContext: Pt,
        useEffect: js,
        useImperativeHandle: Ru,
        useInsertionEffect: ju,
        useLayoutEffect: Au,
        useMemo: Bu,
        useReducer: Ts,
        useRef: Tu,
        useState: function() {
          return Ts(Nn);
        },
        useDebugValue: As,
        useDeferredValue: function(t, e) {
          var l = Ft();
          return Dt === null ? Os(l, t, e) : Hu(
            l,
            Dt.memoizedState,
            t,
            e
          );
        },
        useTransition: function() {
          var t = Ts(Nn)[0], e = Ft().memoizedState;
          return [
            typeof t == "boolean" ? t : Al(t),
            e
          ];
        },
        useSyncExternalStore: fu,
        useId: Lu,
        useHostTransitionStatus: Rs,
        useFormState: zu,
        useActionState: zu,
        useOptimistic: function(t, e) {
          var l = Ft();
          return Dt !== null ? vu(l, Dt, t, e) : (l.baseState = t, [t, l.queue.dispatch]);
        },
        useMemoCache: Ns,
        useCacheRefresh: Gu
      };
      Uf.useEffectEvent = Mu;
      var Ho = {
        enqueueSetState: function(t, e, l) {
          t = t._reactInternals;
          var o = Be(), d = Kn(o);
          d.payload = e, l != null && (d.callback = l), e = Vn(t, d, o), e !== null && (Ce(e, t, o), Cl(e, t, o));
        },
        enqueueReplaceState: function(t, e, l) {
          t = t._reactInternals;
          var o = Be(), d = Kn(o);
          d.tag = 1, d.payload = e, l != null && (d.callback = l), e = Vn(t, d, o), e !== null && (Ce(e, t, o), Cl(e, t, o));
        },
        enqueueForceUpdate: function(t, e) {
          t = t._reactInternals;
          var l = Be(), o = Kn(l);
          o.tag = 2, e != null && (o.callback = e), e = Vn(t, o, l), e !== null && (Ce(e, t, l), Cl(e, t, l));
        }
      }, Uo = Error(s(461)), ee = !1, qo = {
        dehydrated: null,
        treeContext: null,
        retryLane: 0,
        hydrationErrors: null
      }, Dn = !1, ne = !1, Lo = !1, qf = typeof WeakSet == "function" ? WeakSet : Set, ce = null, ae = null, je = !1, rn = null, sl = 8192, yb = {
        getCacheForType: function(t) {
          var e = Pt(Kt), l = e.data.get(t);
          return l === void 0 && (l = t(), e.data.set(t, l)), l;
        },
        cacheSignal: function() {
          return Pt(Kt).controller.signal;
        }
      }, vi = 0, yi = 1, xi = 2, wi = 3, _i = 4;
      if (typeof Symbol == "function" && Symbol.for) {
        var Fl = Symbol.for;
        vi = Fl("selector.component"), yi = Fl("selector.has_pseudo_class"), xi = Fl("selector.role"), wi = Fl("selector.test_id"), _i = Fl("selector.text");
      }
      var xb = typeof WeakMap == "function" ? WeakMap : Map, Nt = 0, Bt = null, zt = null, Tt = 0, Rt = 0, Ye = null, ea = !1, ol = !1, Go = !1, Bn = 0, $t = 0, na = 0, Aa = 0, Yo = 0, Ke = 0, cl = 0, Il = null, Ae = null, Ko = !1, ki = 0, Lf = 0, Pl = 1 / 0, Si = null, aa = null, re = 0, la = null, ul = null, Hn = 0, Vo = 0, Qo = null, Gf = null, tr = 0, Xo = null;
      return Et.attemptContinuousHydration = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var e = ya(t, 67108864);
          e !== null && Ce(e, t, 67108864), uo(t, 67108864);
        }
      }, Et.attemptHydrationAtCurrentPriority = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var e = Be();
          e = E(e);
          var l = ya(t, e);
          l !== null && Ce(l, t, e), uo(t, e);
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
                Re(t), (Nt & 6) === 0 && (Pl = Me() + 500, Yn(0));
              }
            }
            break;
          case 31:
          case 13:
            e = ya(t, 2), e !== null && Ce(e, t, 2), Dd(), uo(t, 2);
        }
      }, Et.batchedUpdates = function(t, e) {
        return t(e);
      }, Et.createComponentSelector = function(t) {
        return { $$typeof: vi, value: t };
      }, Et.createContainer = function(t, e, l, o, d, m, _, O, $, P) {
        return Pd(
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
        return { $$typeof: yi, value: t };
      }, Et.createHydrationContainer = function(t, e, l, o, d, m, _, O, $, P, at, et, st, xt) {
        return t = Pd(
          l,
          o,
          !0,
          t,
          d,
          m,
          O,
          xt,
          $,
          P,
          at,
          et
        ), t.context = tf(null), l = t.current, o = Be(), o = E(o), d = Kn(o), d.callback = e ?? null, Vn(l, d, o), e = o, t.current.lanes = e, I(t, e), Re(t), t;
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
        return { $$typeof: xi, value: t };
      }, Et.createTestNameSelector = function(t) {
        return { $$typeof: wi, value: t };
      }, Et.createTextSelector = function(t) {
        return { $$typeof: _i, value: t };
      }, Et.defaultOnCaughtError = function(t) {
        console.error(t);
      }, Et.defaultOnRecoverableError = function(t) {
        Af(t);
      }, Et.defaultOnUncaughtError = function(t) {
        Af(t);
      }, Et.deferredUpdates = function(t) {
        var e = mt.T, l = An();
        try {
          return oe(32), mt.T = null, t();
        } finally {
          oe(l), mt.T = e;
        }
      }, Et.discreteUpdates = function(t, e, l, o, d) {
        var m = mt.T, _ = An();
        try {
          return oe(2), mt.T = null, t(e, l, o, d);
        } finally {
          oe(_), mt.T = m, Nt === 0 && (Pl = Me() + 500);
        }
      }, Et.findAllNodes = ao, Et.findBoundingRects = function(t, e) {
        if (!Yl) throw Error(s(363));
        e = ao(t, e), t = [];
        for (var l = 0; l < e.length; l++)
          t.push(e0(e[l]));
        for (e = t.length - 1; 0 < e; e--) {
          l = t[e];
          for (var o = l.x, d = o + l.width, m = l.y, _ = m + l.height, O = e - 1; 0 <= O; O--)
            if (e !== O) {
              var $ = t[O], P = $.x, at = P + $.width, et = $.y, st = et + $.height;
              if (o >= P && m >= et && d <= at && _ <= st) {
                t.splice(e, 1);
                break;
              } else if (o !== P || l.width !== $.width || st < m || et > _) {
                if (!(m !== et || l.height !== $.height || at < o || P > d)) {
                  P > o && ($.width += P - o, $.x = o), at < d && ($.width = d - P), t.splice(e, 1);
                  break;
                }
              } else {
                et > m && ($.height += et - m, $.y = m), st < _ && ($.height = _ - et), t.splice(e, 1);
                break;
              }
            }
        }
        return t;
      }, Et.findHostInstance = ef, Et.findHostInstanceWithNoPortals = function(t) {
        return t = u(t), t = t !== null ? v(t) : null, t === null ? null : Gl(t.stateNode);
      }, Et.findHostInstanceWithWarning = function(t) {
        return ef(t);
      }, Et.flushPassiveEffects = Ll, Et.flushSyncFromReconciler = function(t) {
        var e = Nt;
        Nt |= 1;
        var l = mt.T, o = An();
        try {
          if (oe(2), mt.T = null, t)
            return t();
        } finally {
          oe(o), mt.T = l, Nt = e, (Nt & 6) === 0 && Yn(0);
        }
      }, Et.flushSyncWork = Dd, Et.focusWithin = function(t, e) {
        if (!Yl) throw Error(s(363));
        for (t = to(t), e = jd(t, e), e = Array.from(e), t = 0; t < e.length; ) {
          var l = e[t++], o = l.tag;
          if (!Kl(l)) {
            if ((o === 5 || o === 26 || o === 27) && l0(l.stateNode))
              return !0;
            for (l = l.child; l !== null; )
              e.push(l), l = l.sibling;
          }
        }
        return !1;
      }, Et.getFindAllNodesFailureDescription = function(t, e) {
        if (!Yl) throw Error(s(363));
        var l = 0, o = [];
        t = [to(t), 0];
        for (var d = 0; d < t.length; ) {
          var m = t[d++], _ = m.tag, O = t[d++], $ = e[O];
          if ((_ !== 5 && _ !== 26 && _ !== 27 || !Kl(m)) && (eo(m, $) && (o.push(no($)), O++, O > l && (l = O)), O < e.length))
            for (m = m.child; m !== null; )
              t.push(m, O), m = m.sibling;
        }
        if (l < e.length) {
          for (t = []; l < e.length; l++)
            t.push(no(e[l]));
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
            return Gl(t.child.stateNode);
          default:
            return t.child.stateNode;
        }
      }, Et.injectIntoDevTools = function() {
        var t = {
          bundleType: 0,
          version: Og,
          rendererPackageName: Rg,
          currentDispatcherRef: mt,
          reconcilerVersion: "19.2.0"
        };
        if (of !== null && (t.rendererConfig = of), typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u") t = !1;
        else {
          var e = __REACT_DEVTOOLS_GLOBAL_HOOK__;
          if (e.isDisabled || !e.supportsFiber) t = !0;
          else {
            try {
              Vl = e.inject(t), qe = e;
            } catch {
            }
            t = !!e.checkDCE;
          }
        }
        return t;
      }, Et.isAlreadyRendering = function() {
        return (Nt & 6) !== 0;
      }, Et.observeVisibleRects = function(t, e, l, o) {
        if (!Yl) throw Error(s(363));
        t = ao(t, e);
        var d = r0(
          t,
          l,
          o
        ).disconnect;
        return {
          disconnect: function() {
            d();
          }
        };
      }, Et.shouldError = function() {
        return null;
      }, Et.shouldSuspend = function() {
        return !1;
      }, Et.startHostTransition = function(t, e, l, o) {
        if (t.tag !== 5) throw Error(s(476));
        var d = qu(t).queue;
        Uu(
          t,
          d,
          e,
          Xa,
          l === null ? i : function() {
            var m = qu(t);
            return m.next === null && (m = t.alternate.memoizedState), Ol(
              t,
              m.next.queue,
              {},
              Be()
            ), l(o);
          }
        );
      }, Et.updateContainer = function(t, e, l, o) {
        var d = e.current, m = Be();
        return nf(
          d,
          m,
          t,
          e,
          l,
          o
        ), m;
      }, Et.updateContainerSync = function(t, e, l, o) {
        return nf(
          e.current,
          2,
          t,
          e,
          l,
          o
        ), 2;
      }, Et;
    }, n.exports.default = n.exports, Object.defineProperty(n.exports, "__esModule", { value: !0 });
  })(Wo)), Wo.exports;
}
var tm;
function ev() {
  return tm || (tm = 1, $o.exports = tv()), $o.exports;
}
var nv = ev();
const Np = /* @__PURE__ */ Qc(nv);
var av = Ep(), Po = { exports: {} }, Un = {};
/**
 * @license React
 * react-reconciler-constants.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var em;
function lv() {
  return em || (em = 1, Un.ConcurrentRoot = 1, Un.ContinuousEventPriority = 8, Un.DefaultEventPriority = 32, Un.DiscreteEventPriority = 2, Un.IdleEventPriority = 268435456, Un.LegacyRoot = 0, Un.NoEventPriority = 0), Un;
}
var nm;
function rv() {
  return nm || (nm = 1, Po.exports = lv()), Po.exports;
}
var bl = rv();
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
const zp = ["accent", "panel-bg", "surface-0", "surface-1", "surface-dim", "overlay-0", "overlay-1", "text", "subtext-0", "mauve", "green", "yellow", "red", "blue", "teal", "peach", "backdrop", "card-bg"], bc = 16, xr = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active"]), iv = [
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
], am = {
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
}, sv = /* @__PURE__ */ new Set([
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
]), Tp = {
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
}, Cp = {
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
}, vc = ["font-size", "color", ...new Set([...Object.keys(Tp), ...Object.keys(Cp)].filter((n) => n !== "font-size" && n !== "color"))], ov = new Set(vc);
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
function yc(n, a, r = 0) {
  if (r > 32) return null;
  let i = "", s = 0;
  for (; ; ) {
    const c = n.indexOf("var(", s);
    if (c < 0)
      return i += n.slice(s), i;
    i += n.slice(s, c);
    let f = 1, u = c + 4;
    for (; u < n.length && f; u++)
      n[u] === "(" ? f++ : n[u] === ")" && f--;
    const p = n.slice(c + 4, u - 1), v = ge(p, ","), b = v[0].trim(), g = v.length > 1 ? p.slice(p.indexOf(",") + 1).trim() : null;
    let y = a(b);
    if ((y == null || y === "initial") && (y = g), y == null) return null;
    const S = yc(y, a, r + 1);
    if (S === null) return null;
    i += S, s = u;
  }
}
function cv(n) {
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
  const r = cv(n.trim().replace(/env\(\s*safe-area-inset-(?:top|right|bottom|left)\s*(?:,[^()]*)?\)/gi, "0px"));
  if (!r) return null;
  let i = 0;
  const s = ({ num: y, unit: S }) => {
    switch (S) {
      case "":
        return { px: 0, pct: 0, num: y, unitless: !0 };
      case "px":
        return { px: y, pct: 0, num: 0 };
      case "rem":
        return { px: y * bc, pct: 0, num: 0 };
      case "em":
        return { px: y * (a.fontSize ?? bc), pct: 0, num: 0 };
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
  }, c = (y, S, N) => y && S ? { px: y.px + N * S.px, pct: y.pct + N * S.pct, num: y.num + N * S.num, unitless: y.unitless && S.unitless } : null, f = (y, S) => y ? { px: y.px * S, pct: y.pct * S, num: y.num * S, unitless: y.unitless } : null, u = (y) => y && y.unitless;
  function p() {
    const y = r[i++];
    if (!y) return null;
    if (y.num !== void 0) return s(y);
    if (y.op === "(") {
      const S = b();
      return r[i]?.op !== ")" ? null : (i++, S);
    }
    if (y.op === "-" || y.op === "+") {
      const S = p();
      return y.op === "-" ? f(S, -1) : S;
    }
    if (y.fn) {
      const S = [];
      for (; ; ) {
        S.push(b());
        const C = r[i++];
        if (!C) return null;
        if (C.op === ")") break;
        if (C.op !== ",") return null;
      }
      if (S.some((C) => !C)) return null;
      if (y.fn === "calc") return S[0];
      if (!(S.every((C) => !C.pct) || S.every((C) => !C.px && !C.num))) return null;
      const T = (C) => C.px + C.pct + C.num;
      return y.fn === "min" ? S.reduce((C, K) => T(K) < T(C) ? K : C) : y.fn === "max" ? S.reduce((C, K) => T(K) > T(C) ? K : C) : y.fn === "clamp" && S.length === 3 ? T(S[1]) < T(S[0]) ? S[0] : T(S[1]) > T(S[2]) ? S[2] : S[1] : null;
    }
    return null;
  }
  function v() {
    let y = p();
    for (; r[i] && (r[i].op === "*" || r[i].op === "/"); ) {
      const S = r[i++].op, N = p();
      if (!y || !N) return null;
      S === "*" ? y = u(N) ? f(y, N.num) : u(y) ? f(N, y.num) : null : y = u(N) && N.num !== 0 ? f(y, 1 / N.num) : null;
    }
    return y;
  }
  function b() {
    let y = v();
    for (; r[i] && (r[i].op === "+" || r[i].op === "-"); ) {
      const S = r[i++].op;
      y = c(y, v(), S === "-" ? -1 : 1);
    }
    return y;
  }
  const g = b();
  return i !== r.length || !g ? null : g;
}
function xc(n, a) {
  const r = n.trim().toLowerCase();
  if (/^(auto|none|normal|fit-content|max-content|min-content|medium|thin|thick)$/.test(r))
    return r === "thin" ? { px: 1 } : r === "medium" ? { px: 3 } : r === "thick" ? { px: 5 } : r;
  const i = fa(r, a);
  return i ? i.unitless ? i.num === 0 ? { px: 0 } : { expr: n.trim() } : i.pct && (i.px || i.num) ? { expr: n.trim() } : i.pct ? { pct: i.pct } : { px: uv(i.px) } : { expr: n.trim() };
}
const uv = (n) => Number.isFinite(n) ? n : n > 0 ? 34e37 : -34e37, Ni = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0"), dv = ([n, a, r, i]) => `#${Ni(n)}${Ni(a)}${Ni(r)}${Ni(i * 255)}`;
function lm(n) {
  const a = n.slice(1), r = a.length <= 4 ? a.split("").map((s) => s + s).join("") : a;
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(r)) return null;
  const i = (s) => parseInt(r.slice(s, s + 2), 16);
  return [i(0), i(2), i(4), r.length === 8 ? i(6) / 255 : 1];
}
function Zi(n, a) {
  const r = n.trim().toLowerCase();
  if (r === "currentcolor") return "currentcolor";
  const i = /^perchtoken\(([a-z0-9-]+)\)$/.exec(r);
  if (i) {
    const v = a(i[1]), b = v && lm(v);
    return b ? { rgba: b, token: i[1] } : null;
  }
  if (r.startsWith("#")) {
    const v = lm(r);
    return v ? { rgba: v, token: null } : null;
  }
  if (am[r]) return { rgba: [...am[r]], token: null };
  const s = /^(rgba?|color-mix)\((.*)\)$/s.exec(r);
  if (!s) return null;
  if (s[1] === "color-mix") {
    const v = ge(s[2], ",");
    if (v.length !== 3 || !/^in\s+(srgb|srgb-linear|oklab|lab|oklch|lch|hsl|xyz)/.test(v[0])) return null;
    const b = (H) => {
      const Z = ge(H), W = Z.findIndex((V) => /%$/.test(V)), R = W >= 0 ? parseFloat(Z[W]) / 100 : null;
      return { color: Zi(Z.filter((V, U) => U !== W).join(" "), a), pct: R };
    }, g = b(v[1]), y = b(v[2]);
    if (!g.color || !y.color || g.color === "currentcolor" || y.color === "currentcolor") return null;
    let S = g.pct, N = y.pct;
    S === null && N === null ? (S = 0.5, N = 0.5) : S === null ? S = 1 - N : N === null && (N = 1 - S);
    const T = S + N, C = T < 1 ? T : 1;
    S /= T, N /= T;
    const [K, k, Y, q] = g.color.rgba, [X, I, w, h] = y.color.rgba, x = q * S + h * N, z = (H, Z) => x === 0 ? 0 : (H * q * S + Z * h * N) / x, E = [z(K, X), z(k, I), z(Y, w), x * C], M = h === 0 ? g.color.token : q === 0 ? y.color.token : null;
    return { rgba: E, token: M };
  }
  const c = s[2].includes(",") ? ge(s[2], ",") : ge(s[2].replace("/", " / ")).filter((v) => v !== "/");
  if (c.length < 3) return null;
  const f = (v) => v.endsWith("%") ? parseFloat(v) / 100 * 255 : parseFloat(v), u = c[3] === void 0 ? 1 : c[3].endsWith("%") ? parseFloat(c[3]) / 100 : parseFloat(c[3]), p = [f(c[0]), f(c[1]), f(c[2]), u];
  return p.some((v) => Number.isNaN(v)) ? null : { rgba: p, token: null };
}
const cr = ["top", "right", "bottom", "left"], fv = ["top-left", "top-right", "bottom-right", "bottom-left"], zi = (n) => [n[0], n[1] ?? n[0], n[2] ?? n[0], n[3] ?? n[1] ?? n[0]], rm = /* @__PURE__ */ new Set(["none", "hidden", "solid", "dashed", "dotted", "double", "groove", "ridge", "inset", "outset"]);
function wc(n, a) {
  const r = a.trim(), i = () => ge(r);
  switch (n) {
    case "padding":
    case "margin": {
      const s = zi(i());
      return cr.map((c, f) => [`${n}-${c}`, s[f]]);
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
      const s = zi(i());
      return cr.map((c, f) => [c, s[f]]);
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
      const s = n.split("-")[1], c = zi(i());
      return cr.map((f, u) => [`border-${f}-${s}`, c[u]]);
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
      const s = n === "border" ? cr : n === "border-inline" ? ["left", "right"] : n === "border-block" ? ["top", "bottom"] : n === "border-inline-start" ? ["left"] : n === "border-inline-end" ? ["right"] : [n.slice(7)];
      let c = "medium", f = "none", u = "currentcolor";
      if (r !== "none" && r !== "0")
        for (const p of i())
          rm.has(p) ? f = p : /^(thin|medium|thick|-?[\d.]|calc\()/.test(p) ? c = p : u = p;
      else r === "0" && (c = "0");
      return s.flatMap((p) => [[`border-${p}-width`, c], [`border-${p}-style`, f], [`border-${p}-color`, u]]);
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
      const s = zi(ge(r.split("/")[0]));
      return fv.map((c, f) => [`border-${c}-radius`, s[f]]);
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
      return r === "none" ? [["background-color", "transparent"], ["background-image", "none"]] : Zi(r, () => "#000000") ? [["background-color", r], ["background-image", "none"]] : [["background-color", "transparent"], ["background-image", r]];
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
      return wc("gap", r);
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
      const s = i(), c = s.filter((u) => /^[\d.]+$/.test(u)), f = s.find((u) => !/^[\d.]+$/.test(u));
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
      for (const u of i())
        rm.has(u) || u === "auto" ? c = u : /^(thin|medium|thick|-?[\d.]|calc\()/.test(u) ? s = u : f = u;
      return [["outline-width", s], ["outline-style", c], ["outline-color", f]];
    }
    case "transition": {
      if (r === "none") return [["transition-property", "none"], ["transition-duration", "0s"]];
      const s = ge(r, ","), c = s.map((u) => ge(u).find((p) => !/^[\d.]+m?s$/.test(p) && !/^(ease|linear|step|cubic)/.test(p)) ?? "all"), f = s.map((u) => ge(u).find((p) => /^[\d.]+m?s$/.test(p)) ?? "0s");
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
function mv(n, a) {
  return n ? ge(n, ",").some((r) => {
    let i = r.trim().toLowerCase(), s = !1;
    i.startsWith("not ") && (s = !0, i = i.slice(4)), i.startsWith("only ") && (i = i.slice(5));
    const c = i.split(/\s+and\s+/).every((f) => {
      if (f = f.trim(), f === "all" || f === "screen") return !0;
      if (f === "print") return !1;
      const u = /^\((.+)\)$/.exec(f);
      if (!u) return !1;
      const p = u[1].trim(), v = /^([a-z-]+)\s*:\s*(.+)$/.exec(p);
      if (v) {
        const [, g, y] = v, S = (N) => {
          const T = xc(N, { viewport: a });
          return typeof T == "object" && "px" in T ? T.px : NaN;
        };
        switch (g) {
          case "min-width":
            return a.width >= S(y);
          case "max-width":
            return a.width <= S(y);
          case "min-height":
            return a.height >= S(y);
          case "max-height":
            return a.height <= S(y);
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
        const g = b[1] === "width" ? a.width : a.height, y = xc(b[3], { viewport: a }), S = typeof y == "object" && "px" in y ? y.px : NaN;
        switch (b[2]) {
          case ">=":
            return g >= S;
          case "<=":
            return g <= S;
          case ">":
            return g > S;
          case "<":
            return g < S;
          default:
            return g === S;
        }
      }
      return !1;
    });
    return s ? !c : c;
  }) : !0;
}
function pv(n, a) {
  const r = a[a.length - 1].compound;
  return os(r)[0] ?? n;
}
function hv(n) {
  const a = (r) => r.some((i) => xr.has(i.name) || (i.list ?? []).some((s) => s.some(({ compound: c }) => a(c.pseudos))));
  return a(n[n.length - 1].compound.pseudos);
}
function gv(n) {
  const a = /* @__PURE__ */ new Set(), r = /* @__PURE__ */ new Set(), i = (s, c) => {
    s.forEach(({ compound: f }, u) => {
      const p = c && u === s.length - 1;
      for (const v of f.pseudos)
        if (xr.has(v.name) && (p ? a : r).add(v.name), v.list && v.name !== "not") for (const b of v.list) i(b, p);
    });
  };
  return i(n, !0), { subject: a, ancestor: r };
}
function os(n) {
  const a = [...n.classes];
  for (const r of n.pseudos)
    if (!(r.name !== "is" && r.name !== "where"))
      for (const i of r.list) i.length === 1 && a.push(...os(i[0].compound));
  return a;
}
function bv(n, a) {
  const r = (i, s) => {
    i.forEach(({ compound: c }, f) => {
      const u = s && f === i.length - 1, p = c.pseudos.filter((v) => xr.has(v.name)).map((v) => v.name);
      if (!u) for (const v of p) for (const b of os(c)) a.add(`${v}:${b}`);
      for (const v of c.pseudos) if (v.list && v.name !== "not") for (const b of v.list) r(b, u);
    });
  };
  r(n, !0);
}
function vv(n, a) {
  const r = (s, c = /* @__PURE__ */ new Set()) => {
    for (const f of s.pseudos) {
      xr.has(f.name) && c.add(f.name);
      for (const u of f.list ?? []) for (const p of u) r(p.compound, c);
    }
    return c;
  }, i = (s, c) => {
    s.forEach(({ compound: f }, u) => {
      if (u === s.length - 1) {
        for (const v of f.pseudos) for (const b of v.list ?? []) i(b);
        return;
      }
      const p = os(f);
      for (const v of r(f)) for (const b of p.length ? p : ["*"]) a.add(`${v}:${b}`);
    });
  };
  i(n);
}
class yv {
  constructor(a) {
    this.properties = a.properties ?? {}, this.rules = [], this.skipped = 0, this.index = /* @__PURE__ */ new Map(), this.trackedStates = /* @__PURE__ */ new Set(), this.stateReads = /* @__PURE__ */ new Set(), this.dependsCache = /* @__PURE__ */ new Map(), this.candidateCache = /* @__PURE__ */ new Map(), this.selectorAttrs = /* @__PURE__ */ new Set(), this.subjectAttrs = /* @__PURE__ */ new Set();
    const r = (c, f) => {
      const u = f[f.length - 1].compound;
      for (const v of u.attrs) this.subjectAttrs.add(v.name);
      const p = u.classes.length ? `.${u.classes[0]}` : u.tag && u.tag !== "*" ? u.tag : "*";
      this.index.has(p) || this.index.set(p, []), this.index.get(p).push(c);
    };
    let i = 0;
    const s = (c, f) => {
      for (const [u, p, v, b] of c)
        for (const g of Yc(u)) {
          let y;
          try {
            y = Kc(g);
          } catch (C) {
            if (C instanceof he) {
              this.skipped++;
              continue;
            }
            throw C;
          }
          const S = gv(y);
          Ap(y, this.selectorAttrs), bv(y, this.trackedStates), vv(y, this.stateReads);
          const N = y[y.length - 1].compound.pseudoElement, T = { steps: y, media: p, layer: v, origin: f, order: i++, specificity: hp(y), decls: b, states: S, pseudo: N, own: kv(y), assumed: hv(y), above: wv(y), source: f === 0 ? `ua:${y[y.length - 1].compound.tag ?? "*"}` : pv(g, y) };
          this.rules.push(T), r(T, y);
        }
    };
    s(iv.map(([c, f]) => [c, null, 0, Object.entries(f)]), 0), s(a.rules, 1);
  }
  /** Rules that may match `element` (by its classes, its tag, and the universal ones), or its `pseudo` box
   * (`before`, `after`). */
  candidates(a, r = null, i = null) {
    const s = `${a.tagName} ${a.className}|${r ?? ""}|${i ?? ""}`, c = this.candidateCache.get(s);
    if (c) return c;
    if (i !== null) {
      const b = this.candidates(a, r).filter((g) => {
        const y = g.reads ??= _c(g.steps);
        return (y.has || y.focusWithin) === i;
      });
      return this.candidateCache.set(s, b), b;
    }
    const f = [], u = /* @__PURE__ */ new Set(), p = new Set(a.classList), v = (b) => {
      if (b) for (const g of b) !u.has(g) && g.pseudo === r && (u.add(g), Mp(g.steps[g.steps.length - 1].compound, a.tagName, p) && f.push(g));
    };
    for (const b of a.classList) v(this.index.get(`.${b}`));
    return v(this.index.get(a.tagName)), v(this.index.get("*")), this.candidateCache.set(s, f), f;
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
    const c = /* @__PURE__ */ new Set(), f = (u) => {
      for (const p of u ?? []) {
        if (c.has(p) || !p.steps[p.steps.length - 1].compound.attrs.every((b) => r(b.name))) continue;
        c.add(p);
        const v = p.reads ??= _c(p.steps);
        s.anc ||= v.anc, s.pos ||= v.pos, s.nth ||= v.nth, s.ancPos ||= v.ancPos, s.has ||= v.has, s.focusWithin ||= v.focusWithin;
      }
    };
    for (const u of a.classList) f(this.index.get(`.${u}`));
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
function Mp(n, a, r) {
  if (n.tag && n.tag !== "*" && n.tag !== a) return !1;
  for (const i of n.classes) if (!r.has(i)) return !1;
  for (const i of n.pseudos) {
    if (i.name === "has") return !0;
    if (i.name === "root" && a !== "html" || (i.name === "where" || i.name === "is") && i.list.every((s) => s.length === 1 && !Mp(s[0].compound, a, r))) return !1;
  }
  return !0;
}
const xv = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "nth-child"]);
function wv(n) {
  const a = [];
  for (let r = n.length - 1; r > 0 && !(n[r].combinator !== " " && n[r].combinator !== ">"); r--)
    a.push(...n[r - 1].compound.classes);
  return a;
}
function jp(n) {
  const a = n.parentElement;
  if (!a) return _v;
  const r = jp(a), i = n.aboveCache;
  if (i && i.parent === a && i.name === a.className && i.base === r) return i.set;
  const s = a.classSet, c = s.size === 0 ? r : /* @__PURE__ */ new Set([...r, ...s]);
  return n.aboveCache = { parent: a, name: a.className, base: r, set: c }, c;
}
const _v = /* @__PURE__ */ new Set();
function kv(n) {
  if (n.length !== 1) return !1;
  const { compound: a } = n[0];
  return !a.id && !a.attrs.length && a.pseudos.every((r) => xr.has(r.name) && r.name !== "focus-within");
}
function Ap(n, a) {
  for (const { compound: r } of n) {
    for (const i of r.attrs) a.add(i.name);
    for (const i of r.pseudos) for (const s of i.list ?? []) Ap(s, a);
  }
}
function _c(n, a = !0, r = { anc: !1, pos: !1, nth: !1, ancPos: !1, has: !1, focusWithin: !1 }) {
  return n.forEach((i, s) => {
    const c = a && s === n.length - 1;
    c || (r.anc = !0);
    for (const f of i.compound.pseudos)
      if (xv.has(f.name) && (c ? r.pos = !0 : r.ancPos = !0, f.name === "nth-child" && c && (r.nth = !0)), f.name === "has" && (r.has = !0), f.name === "focus-within" && (r.focusWithin = !0), f.list && f.name !== "has") for (const u of f.list) _c(u, c, r);
  }), r;
}
const Sv = /* @__PURE__ */ new Set(["opacity", "z-index", "flex-grow", "flex-shrink", "font-weight", "line-height", "flex", "order", "-webkit-line-clamp", "zoom"]);
function im(n) {
  if (!n || typeof n != "object") return [];
  const a = [];
  for (const [r, i] of Object.entries(n)) {
    if (i == null || i === "" || typeof i == "boolean") continue;
    const s = r.startsWith("--") ? r : r.replace(/[A-Z]/g, (f) => `-${f.toLowerCase()}`).replace(/^(webkit|moz|ms)-/, "-$1-"), c = typeof i == "number" && i !== 0 && !Sv.has(s) && !s.startsWith("--") ? `${i}px` : String(i);
    a.push([s, c]);
  }
  return a;
}
const Ev = { className: "class", htmlFor: "for", tabIndex: "tabindex" };
function sm(n) {
  if (n.tagName !== "svg") return [];
  const a = [];
  for (const r of ["width", "height"]) {
    const i = n.getAttribute(r);
    i !== null && a.push([r, /^[\d.]+$/.test(i) ? `${i}px` : i]);
  }
  return a;
}
const Nv = (n, a) => n.important - a.important || n.origin - a.origin || n.layer - a.layer || n.specificity[0] - a.specificity[0] || n.specificity[1] - a.specificity[1] || n.specificity[2] - a.specificity[2] || n.order - a.order;
class zv {
  constructor(a, { theme: r, viewport: i }) {
    this.sheet = a, this.theme = r, this.viewport = i, this.parsed = /* @__PURE__ */ new Map(), this.computed = /* @__PURE__ */ new WeakMap(), this.rootComputed = /* @__PURE__ */ new Map(), this.media = /* @__PURE__ */ new Map(), this.ownMatches = /* @__PURE__ */ new Map(), this.pass = null, this.matched = /* @__PURE__ */ new Map(), this.signatures = /* @__PURE__ */ new Map(), this.nextSignature = 0;
  }
  mediaHolds(a) {
    if (!a.media) return !0;
    for (const r of a.media) {
      let i = this.media.get(r);
      if (i === void 0 && this.media.set(r, i = mv(r, this.viewport)), !i) return !1;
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
    const u = this.match(a, r, i, s, !0);
    return u.length ? [...f, ...u] : f;
  }
  /** A number for what a selector can read of `element` and its ancestors (tag, classes, id, the attributes some
   * selector reads, state, position among its siblings, being the root): equal numbers match the same rules. Worked
   * out once per element per describe pass. */
  signature(a) {
    if (!a) return -1;
    const r = a.signatureIn;
    if (r && r.pass === this.pass) return r.id;
    const i = a.parentElement, s = this.sheet.depends(a), c = (y) => {
      let S = y.parentElement.kidsIn;
      return (!S || S.pass !== this.pass) && (y.parentElement.kidsIn = S = { pass: this.pass, list: y.parentElement.children }), `${S.list.indexOf(y)}/${S.list.length}.`;
    };
    let f = s.pos && i ? c(a) : "";
    if (s.ancPos) for (let y = i; y?.parentElement; y = y.parentElement) f += c(y);
    let u = "";
    for (const y in a.props ?? {}) {
      const S = Ev[y] ?? y;
      if (!this.sheet.selectorAttrs.has(S)) continue;
      const N = a.getAttribute(S);
      N !== null && (u += `${S}=${N}`);
    }
    a.tagName === "details" && !("open" in (a.props ?? {})) && this.sheet.selectorAttrs.has("open") && a.getAttribute("open") !== null && (u += "open=");
    const p = a.state, v = a.props ?? {}, b = `${this.signature(i)}\0${a.tagName} ${a.className}#${a.getAttribute?.("id") ?? ""}[${u}]${+!!p?.hover}${+!!p?.focus}${+!!p?.active}${+!!p?.pointerFocus}${+!!v.disabled}${+!!v.checked}${+!!a.isDocumentRoot}@${f}`;
    let g = this.signatures.get(b);
    return g === void 0 && this.signatures.set(b, g = this.nextSignature++), a.signatureIn = { pass: this.pass, id: g }, g;
  }
  /** Everything of `element` its own style is computed from, its parent's style aside (`signature`, presentational
   * attributes, inline style, `hidden`): elements with equal keys under one parent style compute alike. */
  partKey(a) {
    const r = sm(a), i = im(a.inlineStyle ?? a.props?.style);
    return `${this.signature(a)}|${r.length ? JSON.stringify(r) : ""}|${i.length ? JSON.stringify(i) : ""}|${+!!a.hidden}`;
  }
  /** `matching` without the memo; with `live` true only the rules that read descendants or focus, false the others. */
  match(a, r, i = null, s = null, c = null) {
    const u = { state: (T, C, K) => {
      if (C === "disabled") return !!T.props?.disabled && ["button", "input", "select", "textarea", "fieldset"].includes(T.tagName);
      if (C === "enabled") return !T.props?.disabled && ["button", "input", "select", "textarea"].includes(T.tagName);
      if (C === "checked") return !!T.props?.checked;
      if (r === "*") return !0;
      if (C === "focus-within") {
        const k = T.ownerDocument?.activeElement;
        return !!k && k !== T.ownerDocument.body && typeof T.contains == "function" && T.contains(k);
      }
      return K ? r.has(C) : C === "focus-visible" ? !!T.state?.focus && !T.state?.pointerFocus : !!T.state?.[C];
    }, pseudo: i }, p = c === null ? this.sheet.candidates(a, i) : this.sheet.candidates(a, i, c), v = `${a.tagName} ${a.className}|${i ?? ""}|${c ?? ""}|${r === "*" ? "*" : [...r].sort().join(",")}`;
    let b = this.ownMatches.get(v);
    b || (b = new Set(p.filter((T) => T.own && this.mediaHolds(T) && fc(a, T.steps, u))), this.ownMatches.set(v, b));
    let g = null;
    const y = (T) => T.above.length ? (g ??= jp(a), T.above.every((C) => g.has(C))) : !0, S = s && r !== "*" ? s[i ?? ""] ??= /* @__PURE__ */ new Map() : null, N = (T) => this.mediaHolds(T) && y(T) && fc(a, T.steps, u);
    return p.filter((T) => {
      if (T.own) return b.has(T);
      if (!S || T.assumed) return N(T);
      let C = S.get(T);
      return C === void 0 && S.set(T, C = N(T)), C;
    });
  }
  /** `element`'s computed style, or with `pseudo` (`before`, `after`) that of its pseudo-element's box, whose parent
   * is the element (pass the element's own computed style as `parent`). */
  compute(a, r, i = /* @__PURE__ */ new Set(), s = null, c = null) {
    const f = this.matching(a, i, s, c), u = s ? [] : sm(a), p = s ? [] : im(a.inlineStyle ?? a.props?.style);
    let v = this.rootComputed;
    r && (v = this.computed.get(r.values), v || this.computed.set(r.values, v = /* @__PURE__ */ new Map()));
    const b = `${f.map((y) => y.order).join(",")}|${u.length ? JSON.stringify(u) : ""}|${p.length ? JSON.stringify(p) : ""}`;
    let g = v.get(b);
    return g || v.set(b, g = this.cascade(f, u, p, r)), { ...g, rules: f, element: a, shared: g };
  }
  /** The computed style from the matched `rules`, presentational `attrs`, `inline` declarations and the parent's. */
  cascade(a, r, i, s) {
    const c = [];
    for (const w of a)
      for (const [h, x, z] of w.decls) c.push({ prop: h, value: x, important: z ? 1 : 0, origin: w.origin === 0 ? 0 : 2, layer: w.layer, specificity: w.specificity, order: w.order, source: w.source });
    for (const [w, h] of r) c.push({ prop: w, value: h, important: 0, origin: 1, layer: 0, specificity: [0, 0, 0], order: 0, source: `attr:${w}` });
    for (const [w, h] of i) c.push({ prop: w, value: h, important: 0, origin: 3, layer: 0, specificity: [1, 0, 0], order: 0, source: "style" });
    c.sort(Nv);
    const f = this.sheet.properties, u = Object.create(s?.customs ?? null), p = /* @__PURE__ */ new Map(), v = /* @__PURE__ */ new Map();
    for (const w of c) w.prop.startsWith("--") && v.set(w.prop, w.value);
    if (!s && this.theme) for (const w of zp) this.theme[w] && v.set(`--${w}`, `perchtoken(${w})`);
    const b = (w) => {
      if (p.has(w)) return p.get(w);
      const h = f[w];
      return h && !h.inherits ? h.initial ?? null : w in u ? u[w] : h?.initial ?? null;
    }, g = /* @__PURE__ */ new Set(), y = (w) => {
      if (!v.has(w)) return b(w);
      if (g.has(w)) return null;
      g.add(w);
      const h = yc(v.get(w), y);
      return g.delete(w), v.delete(w), p.set(w, h), (!f[w] || f[w].inherits) && (u[w] = h), h;
    };
    for (const w of [...v.keys()]) y(w);
    const S = /* @__PURE__ */ new Map();
    for (const w of c) {
      if (w.prop.startsWith("--")) continue;
      const h = yc(w.value, b);
      if (h === null) {
        for (const [x] of wc(w.prop, "unset")) S.set(x, { value: "unset", source: w.source, origin: w.origin });
        continue;
      }
      for (const [x, z] of wc(w.prop, h)) S.set(x, { value: z, source: w.source, origin: w.origin });
    }
    const N = {}, T = {}, C = /* @__PURE__ */ new Set(), K = /* @__PURE__ */ new Set(), k = s?.values, Y = { fontSize: k?.["font-size"] ?? bc, viewport: this.viewport }, q = (w, h) => {
      if (/currentcolor/i.test(h)) return this.parseValue(w, h, Y, N, k);
      const x = `${w}\0${h}\0${Y.fontSize}`;
      let z = this.parsed.get(x);
      return z === void 0 && this.parsed.set(x, z = this.parseValue(w, h, Y, N, k)), z;
    }, X = S.size ? [...vc, ...[...S.keys()].filter((w) => !ov.has(w))] : vc;
    for (const w of X) {
      const h = S.get(w);
      let x = h?.value;
      const z = sv.has(w);
      if ((x === void 0 || x === "unset" || x === "revert" || x === "revert-layer") && (x = z ? "inherit" : "initial"), h && (T[w] = h.source, h.origin !== 0 && C.add(w)), x === "inherit" && k && w in k) {
        N[w] = k[w], K.add(w);
        continue;
      }
      (x === "inherit" || x === "initial") && (x = z ? Cp[w] : Tp[w]), N[w] = q(w, x), w === "font-size" && (Y.fontSize = N["font-size"]);
    }
    for (const w of cr) {
      const h = N[`border-${w}-style`];
      (h === "none" || h === "hidden") && (N[`border-${w}-width`] = { px: 0 });
    }
    N["outline-style"] === "none" && (N["outline-width"] = { px: 0 });
    const I = k?.display;
    return (I === "flex" || I === "inline-flex" || I === "grid" || I === "inline-grid") && N.position !== "absolute" && N.position !== "fixed" && (N.display = om(N.display)), (N.position === "absolute" || N.position === "fixed") && (N.display = om(N.display)), { values: N, sources: T, own: C, inherited: K, customs: u };
  }
  parseValue(a, r, i, s, c) {
    const f = String(r).trim();
    switch (a) {
      case "font-size": {
        const u = f.toLowerCase(), p = { "xx-small": 9, "x-small": 10, small: 13, medium: 16, large: 18, "x-large": 24, "xx-large": 32 };
        if (p[u]) return p[u];
        if (u === "smaller") return i.fontSize / 1.2;
        if (u === "larger") return i.fontSize * 1.2;
        const v = fa(u, { fontSize: i.fontSize, viewport: i.viewport });
        return !v || v.num ? i.fontSize : v.px + v.pct / 100 * i.fontSize;
      }
      case "font-weight": {
        const u = f.toLowerCase();
        if (u === "normal") return 400;
        if (u === "bold") return 700;
        if (u === "bolder") return (c?.["font-weight"] ?? 400) >= 600 ? 900 : 700;
        if (u === "lighter") return (c?.["font-weight"] ?? 400) >= 600 ? 400 : 100;
        const p = parseFloat(u);
        return Number.isFinite(p) ? p : 400;
      }
      case "line-height": {
        const u = f.toLowerCase();
        if (u === "normal") return { normal: !0 };
        const p = fa(u, { fontSize: i.fontSize, viewport: i.viewport });
        return p ? p.unitless ? { factor: p.num } : { px: p.px + p.pct / 100 * i.fontSize } : { normal: !0 };
      }
      case "font-family":
        return f;
      case "opacity":
      case "flex-grow":
      case "flex-shrink": {
        const u = f.endsWith("%") ? parseFloat(f) / 100 : parseFloat(f);
        return Number.isFinite(u) ? u : parseFloat(a === "flex-shrink" || a === "opacity" ? 1 : 0);
      }
      case "color": {
        const u = Zi(f, (p) => this.themeHex(p));
        return u === "currentcolor" || !u ? c?.color ?? { rgba: [0, 0, 0, 1], token: null } : u;
      }
      case "background-color":
      case "border-top-color":
      case "border-right-color":
      case "border-bottom-color":
      case "border-left-color":
      case "outline-color": {
        const u = Zi(f, (p) => this.themeHex(p));
        return u === "currentcolor" ? s.color : u ?? { rgba: [0, 0, 0, 0], token: null, unreadable: f };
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
        return xc(f, i);
      default:
        return f.toLowerCase().startsWith("var(") ? f : /^[a-z-]+$/i.test(f) ? f.toLowerCase() : f;
    }
  }
}
function om(n) {
  return n === "inline" || n === "inline-block" || n === "contents" ? "block" : n === "inline-flex" ? "flex" : n === "inline-grid" ? "grid" : n;
}
const Ji = (n) => n && n.rgba ? { value: dv(n.rgba), token: n.token ?? null } : null, Tv = { 9.28: 11, 9.92: 12, 10.4: 12, 10.88: 13, 11: 13, 11.2: 13, 11.52: 13, 12: 15, 12.5: 15, 13: 16, 14: 17, 16: 19 };
function Cv(n, a) {
  const r = a?.(n);
  if (Number.isFinite(r)) return r;
  const i = Math.round(n * 100) / 100;
  return Tv[i] ?? Math.round(n * 1.2);
}
function dr(n, a) {
  const r = n["line-height"], i = n["font-size"];
  return r.normal ? Cv(i, a) : r.factor !== void 0 ? r.factor * i : r.px;
}
const Mv = (n) => ge(n, ",").map((a) => a.trim().replace(/^["']|["']$/g, "")).join(", ");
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
const jv = "perch-native-description/1", Ve = Symbol("display"), $i = {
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
}, Av = ["w", "h", "min_w", "min_h", "max_w", "max_h", "top", "right", "bottom", "left", "pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "gap_x", "gap_y", "border_t", "border_r", "border_b", "border_l", "rounded_tl", "rounded_tr", "rounded_br", "rounded_bl"];
for (const n of Av) $i[n] = /^(w|h|min_|max_|top|right|bottom|left)/.test(n) ? "auto" : 0;
$i.rounded = 0;
const Ov = /* @__PURE__ */ new Set([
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
]), Rv = /(-apple-system|blinkmacsystemfont|system-ui|segoe ui|sans-serif|times)/i, Dv = /(ui-monospace|sfmono|sf mono|menlo|monospace)/i, Bv = /^\s*["']?(ui-monospace|sfmono-regular|sf mono)["']?\s*(,|$)/i, Hv = (n) => Bv.test(n ?? "") ? ".AppleSystemUIFontMonospaced" : Dv.test(n) ? "Menlo" : /^\s*system-ui\s*$/i.test(n ?? "") ? ".AppleSystemUIFont" : Rv.test(n) ? ".SystemUIFont" : Mv(n).split(",")[0].trim(), Op = {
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
}, cm = Object.keys(Op), um = Object.fromEntries(Object.entries(Op).flatMap(([n, a], r) => a.map((i) => [i, 1 << r]))), dm = { pointerdown: "mouse_down", mousedown: "mouse_down", click: "click", keydown: "key_down", pointerup: "mouse_up", mouseup: "mouse_up" }, wr = (n) => {
  const a = n.props["data-testid"];
  if (a) return `${n.tagName}[data-testid="${a}"]`;
  if (n.props.id) return `${n.tagName}#${n.props.id}`;
  const r = n.classList.find((s) => !s.includes(":") && !s.includes("[")) ?? n.classList[0];
  if (r) return `${n.tagName}.${r}`;
  const i = n.parentElement;
  return i && i.tagName !== "body" ? `${wr(i)} > ${n.tagName}` : n.tagName;
};
class Uv {
  constructor() {
    this.map = /* @__PURE__ */ new Map();
  }
  add(a, r, i, s, c, f = "") {
    const u = `${a}|${r}|${i}|${s}`, p = this.map.get(u);
    if (p) {
      !p.elements.includes(c) && p.elements.length < 4 && p.elements.push(c), p.count++;
      return;
    }
    this.map.set(u, { kind: a, property: r, value: String(i), class: s ?? null, elements: [c], count: 1, ...f ? { note: f } : {} });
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
}, tc = /^(text|search|url|email|tel|password|number)$/, qv = 162.13 / 12.8;
function Lv(n, a) {
  const r = typeof n == "object" && /^min\((.*)\)$/.exec(String(n?.expr ?? "").trim());
  if (!r) return;
  const i = ge(r[1], ",").map((s) => fa(s.trim(), { fontSize: a })).filter((s) => s && !s.pct && !s.num).map((s) => s.px);
  return i.length ? Math.min(...i) : void 0;
}
function Gv(n, a) {
  if (typeof n != "object" || !n?.expr) return !1;
  const r = fa(n.expr, { fontSize: a["font-size"] }), i = (a["margin-left"]?.px ?? NaN) + (a["margin-right"]?.px ?? NaN);
  return !!r && !r.num && r.pct === 100 && Math.abs(r.px + i) < 0.01;
}
function Rp(n) {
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
function fm(n, a, r, i = !1) {
  const s = n.values, c = Rp(s);
  if (c?.length === 0) return;
  const f = s.transform && s.transform !== "none" ? "transform" : "translate", u = { fontSize: s["font-size"] }, p = (g, y) => {
    const S = fa(g, u);
    if (!(!S || S.unitless && S.num))
      return S.pct ? typeof y == "number" ? S.px + S.pct / 100 * y : void 0 : S.px;
  }, v = c ? p(c[0], a.w) : void 0, b = c ? p(c[1], a.h) : void 0;
  if (v === void 0 || b === void 0) {
    const g = !i && c ? c.map((y) => fa(y, u)) : null;
    if (g?.every((y) => y && !(y.unitless && y.num))) {
      a[Dp] = g.map((y) => [y.px, y.pct ?? 0]);
      return;
    }
    r("unsupported", f, s[f], n.sources[f]);
    return;
  }
  if (i) {
    v && (a.left = v), b && (a.top = b);
    return;
  }
  v && (a.ml = (a.ml ?? 0) + v), b && (a.mt = (a.mt ?? 0) + b);
}
const Dp = Symbol("perch.shift");
function Yv(n, a, r) {
  const i = n.ownerDocument, s = i?.measure?.(n) ?? null;
  if (s) {
    const [[f, u], [p, v]] = r, b = f + u / 100 * s.width, g = p + v / 100 * s.height;
    b && (a.ml = (typeof a.ml == "number" ? a.ml : 0) + b), g && (a.mt = (typeof a.mt == "number" ? a.mt : 0) + g);
  }
  const c = s ? `${s.width}x${s.height}` : "";
  c === n.shiftSeen ? n.shiftTries = 0 : (n.shiftTries ?? 0) < xp && i?.retries && (n.shiftSeen = c, n.shiftTries = (n.shiftTries ?? 0) + 1, i.retries.push(() => i.afterCommit?.()));
}
function Wi(n, a, r = null) {
  const i = n.values, s = {}, c = (q) => n.sources[q], f = (q) => n.sources[q] !== void 0, u = i.display;
  u === "none" ? s.display = "hidden" : u === "flex" || u === "inline-flex" ? s.display = "flex" : (u === "grid" || u === "inline-grid") && (s.display = "flex", s.flex_direction = "col", a("approximated", "display", u, c("display"), "one-column flex column"), i["grid-template-columns"] && i["grid-template-columns"] !== "none" && a("unsupported", "grid-template-columns", i["grid-template-columns"], c("grid-template-columns"))), n.element.hidden && (s.display = "hidden");
  const p = s.display === "flex";
  if (p && s.flex_direction !== "col") {
    const q = { row: "row", column: "col", "row-reverse": "row_reverse", "column-reverse": "col_reverse" }[i["flex-direction"]] ?? "row";
    s.flex_direction = q;
  }
  if (p) {
    (i["flex-wrap"] === "wrap" || i["flex-wrap"] === "wrap-reverse") && (s.flex_wrap = "wrap");
    const q = u === "grid" || u === "inline-grid", X = { "flex-start": "start", start: "start", "self-start": "start", "flex-end": "end", end: "end", "self-end": "end", center: "center", baseline: "baseline", "first baseline": "baseline" }[i["align-items"]];
    X && (s.items = X);
    let I = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", "space-between": "between", "space-around": "around", "space-evenly": "evenly" }[i["justify-content"]];
    if (q) {
      const x = { center: "center", end: "end", "flex-end": "end", start: "start", "flex-start": "start" }[i["justify-items"]];
      x && (s.items = x), i["align-items"] === "center" && (I = "center");
    }
    I && (s.justify = I);
    const w = Ln(i["row-gap"]), h = Ln(i["column-gap"]);
    typeof w == "number" && w && (s.gap_y = w), typeof h == "number" && h && !q && (s.gap_x = h);
  }
  i["flex-grow"] && (s.flex_grow = i["flex-grow"]), i["flex-shrink"] !== 1 && (s.flex_shrink = i["flex-shrink"]);
  const v = Ln(i["flex-basis"]);
  v !== void 0 && v !== "auto" && (s.flex_basis = v);
  const b = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", baseline: "baseline", stretch: "stretch" }[i["align-self"]];
  b && (s.self = b);
  for (const [q, X] of [["w", "width"], ["h", "height"], ["min_w", "min-width"], ["min_h", "min-height"], ["max_w", "max-width"], ["max_h", "max-height"]]) {
    const I = i[X], w = Ln(I);
    if (w === void 0 && X === "width" && Gv(I, i)) {
      s.self = "stretch", a("approximated", X, I.expr, c(X), "stretched across its parent, inside its margins");
      continue;
    }
    const h = w === void 0 && /^max-/.test(X) ? Lv(I, i["font-size"]) : void 0;
    if (h !== void 0) {
      s[q] = h, a("approximated", X, I.expr, c(X), "the fixed bound of min()");
      continue;
    }
    if (w === void 0) {
      typeof I == "object" && I.expr ? a("unsupported", X, I.expr, c(X), "no calc() in the engine") : typeof I == "string" && !["auto", "none"].includes(I) && a("unsupported", X, I, c(X));
      continue;
    }
    w !== "auto" && (s[q] = w);
  }
  typeof s.h == "number" && typeof s.max_h == "number" && s.h > s.max_h && (s.h = s.max_h);
  const g = ["top", "right", "bottom", "left"];
  for (const q of g) {
    const X = q[0];
    for (const [I, w] of [["p", "padding"], ["m", "margin"]]) {
      const h = i[`${w}-${q}`], x = Ln(h);
      if (x === void 0) {
        h?.expr && a("unsupported", `${w}-${q}`, h.expr, c(`${w}-${q}`), "no calc() in the engine");
        continue;
      }
      x !== 0 && (s[`${I}${X}`] = x);
    }
  }
  const y = i.position;
  if (y === "absolute" || y === "fixed") {
    s.position = "absolute", y === "fixed" && a("approximated", "position", "fixed", c("position"), "absolute in the overlay layer");
    for (const q of g) {
      const X = Ln(i[q]);
      X !== void 0 && X !== "auto" && (s[q] = X);
    }
    if (y === "fixed" && r && s.w === void 0 && s.right === void 0 && typeof s.left == "number") {
      const q = r.width - s.left - (typeof s.ml == "number" ? s.ml : 0) - (typeof s.mr == "number" ? s.mr : 0);
      s.max_w = typeof s.max_w == "number" ? Math.min(s.max_w, q) : q;
    }
    fm(n, s, a);
  } else y === "sticky" ? a("unsupported", "position", "sticky", c("position")) : Rp(i)?.length !== 0 && (s.position = "relative", fm(n, s, a, !0));
  i["z-index"] !== "auto" && f("z-index") && a("unsupported", "z-index", i["z-index"], c("z-index"), "paint order is tree order");
  for (const [q, X] of [["overflow_x", "overflow-x"], ["overflow_y", "overflow-y"]]) {
    const I = i[X];
    I === "hidden" || I === "clip" ? s[q] = "hidden" : (I === "auto" || I === "scroll") && (s[q] = "scroll");
  }
  const S = (q) => q === "hidden" || q === "auto" || q === "scroll";
  S(i["overflow-x"]) && !s.overflow_y && (s.overflow_y = "hidden"), S(i["overflow-y"]) && !s.overflow_x && (s.overflow_x = "hidden"), (i.visibility === "hidden" || i.visibility === "collapse") && (s.visibility = "invisible");
  const N = i["background-color"];
  N?.unreadable ? a("unsupported", "background-color", N.unreadable, c("background-color")) : N?.rgba && N.rgba[3] > 0 && (s.bg = Ji(N)), i["background-image"] && i["background-image"] !== "none" && a("unsupported", "background-image", i["background-image"], c("background-image"));
  const T = g.map((q) => Ln(i[`border-${q}-width`]) || 0), C = [];
  g.forEach((q, X) => {
    if (!T[X]) return;
    s[`border_${q[0]}`] = T[X];
    const I = i[`border-${q}-style`];
    I !== "solid" && a("approximated", `border-${q}-style`, I, c(`border-${q}-style`), "drawn solid");
    const w = Ji(i[`border-${q}-color`]);
    w && C.push(w);
  }), C.length && (s.border_color = C[0], C.some((q) => q.value !== C[0].value) && a("approximated", "border-color", C.map((q) => q.value).join(" "), c("border-top-color"), "one border colour"));
  const K = (q) => {
    const X = Ln(i[`border-${q}-radius`]) || 0;
    if (typeof X != "string") return X;
    const I = parseFloat(X) / 100, w = [s.w, s.h].filter((h) => typeof h == "number");
    return X === "auto" || !(I > 0) ? 0 : w.length ? Math.round(Math.min(I, 0.5) * Math.min(...w) * 100) / 100 : 9999;
  }, k = ["top-left", "top-right", "bottom-right", "bottom-left"].map(K);
  k.every((q) => q === k[0]) ? k[0] && (s.rounded = k[0]) : ["tl", "tr", "br", "bl"].forEach((q, X) => {
    k[X] && (s[`rounded_${q}`] = k[X]);
  }), i.opacity !== 1 && (s.opacity = Math.round(i.opacity * 1e3) / 1e3);
  const Y = i["box-shadow"];
  if (Y && Y !== "none" && ge(Y, ",").some((q) => !/^0(px)?\s+0(px)?\s+(0(px)?\s+)?(0(px)?\s+)?(#0000|transparent|rgba?\(0,\s*0,\s*0,\s*0\))/.test(q.trim())) && (s.shadow = "lg", a("approximated", "box-shadow", Y, c("box-shadow"), "the engine's large shadow preset")), i.cursor && i.cursor !== "auto" && !n.inherited.has("cursor")) {
    const q = { pointer: "pointer", default: "default", text: "text", move: "move", "not-allowed": "not_allowed", grab: "move", grabbing: "move" }[i.cursor];
    q ? s.cursor = q : a("unsupported", "cursor", i.cursor, c("cursor"));
  }
  return i["text-overflow"] === "ellipsis" && (s.text_ellipsis = !0), i["text-decoration-line"] === "underline" ? s.underline = !0 : i["text-decoration-line"] && i["text-decoration-line"] !== "none" && a("unsupported", "text-decoration-line", i["text-decoration-line"], c("text-decoration-line")), s;
}
const Kv = { "tabular-nums": "tnum", "proportional-nums": "pnum", "lining-nums": "lnum", "oldstyle-nums": "onum", "slashed-zero": "zero", "diagonal-fractions": "frac", "stacked-fractions": "afrc", ordinal: "ordn" };
function Bp(n) {
  if (!n || n === "normal") return "";
  const a = String(n).trim().split(/\s+/).map((r) => Kv[r]);
  return a.every(Boolean) ? a.join(",") : null;
}
function Fi(n, a) {
  const r = n.values, i = r["line-height"];
  return {
    text_color: Ji(r.color),
    text_size: Math.round(r["font-size"] * 1e3) / 1e3,
    font_features: Bp(r["font-variant-numeric"]) ?? "",
    font_weight: r["font-weight"],
    line_height: i.factor !== void 0 ? { factor: i.factor } : { px: Math.round(dr(r, a) * 1e3) / 1e3 },
    font_family: Hv(r["font-family"]),
    italic: r["font-style"] === "italic" || r["font-style"] === "oblique",
    whitespace: r["white-space"] === "nowrap" || r["white-space"] === "pre" ? "nowrap" : "normal",
    text_align: { center: "center", right: "right", end: "right" }[r["text-align"]] ?? "left"
  };
}
const mm = (n, a) => n.factor !== void 0 ? n.factor * a : n.px, Xc = (n, a) => JSON.stringify(n) === JSON.stringify(a);
function Ii(n, a, r) {
  const i = {}, s = (u, p) => p.some((v) => !n.inherited.has(v));
  for (const [u, p] of [["text_color", ["color"]], ["text_size", ["font-size"]], ["font_weight", ["font-weight"]], ["font_family", ["font-family"]], ["italic", ["font-style"]], ["whitespace", ["white-space"]], ["text_align", ["text-align"]], ["font_features", ["font-variant-numeric"]]])
    (s(u, p) || !Xc(a[u], r[u])) && (i[u] = a[u]);
  const c = mm(a.line_height, a.text_size), f = r.line_height ? mm(r.line_height, a.text_size) : NaN;
  return (s("line_height", ["line-height"]) || !(Math.abs(c - f) <= 1e-3)) && (i.line_height = a.line_height), i;
}
const Vv = (n, a) => ({ ...n, ...a });
function Pi(n, a) {
  const r = {};
  for (const [i, s] of Object.entries(n))
    s && typeof s == "object" && "value" in s ? (r[i] = s.value, s.token && (a[i] = s.token)) : i === "line_height" ? r[i] = s.factor !== void 0 ? Math.round(s.factor * 1e3) / 1e3 : `${s.px}px` : i === "italic" ? s && (r.italic = !0) : r[i] = s;
  return r.italic === !1 && delete r.italic, r;
}
function Hp(n, a) {
  const r = {};
  for (const i of /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)])) {
    const s = n[i], c = a[i];
    Xc(s, c) || (r[i] = c === void 0 ? i in $i ? $i[i] : null : c);
  }
  return r;
}
function pm(n, a) {
  const r = n.values;
  for (const [i, s] of Object.entries(n.sources)) {
    if (i.startsWith("--") || Ov.has(i) || s.startsWith("ua:")) continue;
    const c = r[i];
    switch (i) {
      case "letter-spacing":
        c !== "normal" && c?.px !== 0 && a("approximated", i, c?.px !== void 0 ? `${Math.round(c.px * 1e3) / 1e3}px` : c, s, c?.px < 0 ? "the run's box is as wide as with the spacing (the glyphs reach past it; where the element clips, the run is drawn smaller to fit)" : "the run is as wide as with the spacing (room after it), the letters are not spread");
        break;
      case "font-variant-numeric":
        c !== "normal" && Bp(c) === null && a("unsupported", i, c, s);
        break;
      case "text-transform":
        c !== "none" && a("approximated", i, c, s, "applied to the text in JS");
        break;
      case "transition-property":
      case "transition-duration": {
        const f = r["transition-duration"];
        i === "transition-property" && f && ge(f, ",").some((u) => parseFloat(u) > 0) && r["transition-property"] !== "none" && a("unsupported", "transition", `${r["transition-property"]} ${f}`, s, "changes are instant (the engine animates only opacity and size)");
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
        r["outline-style"] !== "none" && i === "outline-style" && a("unsupported", "outline", `${Ln(r["outline-width"])}px ${r["outline-style"]} ${Ji(r["outline-color"])?.value ?? ""}`.trim(), s, "no outline in the engine (no focus ring)");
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
function Qv(n, a, r, i) {
  const s = i.cascade.sheet.depends(n), c = n.ownerDocument?.activeElement, f = !!c && c !== n.ownerDocument.body;
  if (s.has || s.focusWithin && f || !i.cascade.pass) {
    const y = gm(n, a, r, i), S = hm(n);
    return y.meta = S.meta, S.events.length && (y.extra.events = S.events), y;
  }
  const u = i.cascade.parts ??= /* @__PURE__ */ new Map(), p = `${i.cascade.partKey(n)}|${a ? fr(a.values) : ""}|${r ? fr(r) : ""}`;
  let v = u.get(p);
  v || (u.size > 2e4 && u.clear(), v = gm(n, a, r, i), v.computed = { ...v.computed, element: { hidden: !!n.hidden } }, u.set(p, v));
  const b = { ...v.extra };
  b.group && (b.group = ts(n)), b.group_hover && (b.group_hover = b.group_hover.map((y, S) => {
    let N = n;
    for (let T = 0; T < v.groupsUp[S]; T++) N = N.parentNode;
    return { ...y, group: ts(N) };
  }));
  const g = hm(n);
  return g.events.length && (b.events = g.events), {
    ...v,
    extra: b,
    meta: g.meta,
    reports: v.reports.length ? v.reports.map(([y, S, N, T, , C]) => [y, S, N, T, wr(n), C]) : v.reports
  };
}
function hm(n) {
  const a = n.props, r = {};
  let i = 0;
  for (const c in a) {
    const f = a[c];
    if (typeof f == "function") {
      i |= um[c] ?? 0;
      continue;
    }
    if (Lp.has(c) || f === void 0 || f === null || typeof f == "object") continue;
    const u = c.startsWith("aria-") || c.startsWith("data-");
    if (f === !1 && !u) continue;
    const p = c === "htmlFor" ? "for" : c === "tabIndex" ? "tabindex" : c;
    r[p] = typeof f == "boolean" ? u ? String(f) : "" : String(f);
  }
  const s = [];
  if (i) for (let c = 0; c < cm.length; c++) i & 1 << c && s.push(cm[c]);
  return !(i & um.onClick) && (gc(n) || n.tagName === "summary" && n.parentElement?.tagName === "details") && s.push("click"), { meta: { tag: n.tagName, get classes() {
    return n.classList;
  }, attrs: r }, events: s };
}
function gm(n, a, r, i) {
  const s = wr(n), c = {}, f = i.cascade.compute(n, a, /* @__PURE__ */ new Set(), null, c), u = i.cascade.matching(n, "*").filter((k) => k.states.subject.size), p = [];
  for (const [k, Y] of Xv)
    u.some((q) => Y.some((X) => q.states.subject.has(X))) && p.push([k, i.cascade.compute(n, a, new Set(Y), null, c)]);
  const v = `${fr(f.shared)}|${fr(r)}|${+!!f.element.hidden}|${p.map(([k, Y]) => `${k}${fr(Y.shared)}`).join(",")}`;
  let b = (i.cascade.styled ??= /* @__PURE__ */ new Map()).get(v);
  b || i.cascade.styled.set(v, b = Jv(f, p, r, i));
  const { style: g, tokens: y, shift: S, childText: N } = b, T = b.reports.map(([k, Y, q, X, I]) => [k, Y, q, X, s, I]), C = { ...b.extra }, K = [];
  if (i.cascade.sheet.tracks(n, "hover") && (C.group = ts(n), C.track_hover = !0), i.cascade.sheet.readsAncestor(n, "hover"))
    for (let k = n.parentNode, Y = 1; k?.state; k = k.parentNode, Y++) {
      if (!i.cascade.sheet.tracks(k, "hover")) continue;
      const q = k.state.hover;
      k.state.hover = !0;
      let X;
      const I = i.cascade.pass;
      i.cascade.pass = null;
      try {
        X = i.cascade.compute(n, a);
      } finally {
        k.state.hover = q, i.cascade.pass = I;
      }
      const w = {}, h = Pi({ ...Wi(X, () => {
      }), ...Ii(X, Fi(X, i.measure), r) }, w), x = Hp(g, h);
      if (!Object.keys(x).length) continue;
      const z = Object.fromEntries(Object.entries(w).filter(([E]) => E in x));
      (C.group_hover ??= []).push({ group: ts(k), style: x, ...Object.keys(z).length ? { tokens: z } : {} }), K.push(Y);
    }
  if (/tabular/.test(String(f.values["font-variant-numeric"] ?? "")) && (C.tabular = !0), /^(anywhere|break-word)$/.test(String(f.values["overflow-wrap"] ?? "")) && (C.break_anywhere = !0), b.scrolls) {
    const k = Number.parseFloat(f.customs?.["--scrollbar-size"] ?? "");
    k > 0 && (C.scrollbar = k);
  }
  return f.values["pointer-events"] !== "none" && a?.values["pointer-events"] === "none" && (C.blocks_pointer = !0), f.values["pointer-events"] === "none" && (C.pointer_none = !0), { computed: f, style: g, tokens: y, extra: C, reports: T, childText: N, shift: S, groupsUp: K };
}
const Xv = [["hover", ["hover"]], ["focus", ["focus", "focus-visible"]], ["active", ["active", "hover"]]], bm = /* @__PURE__ */ new WeakMap();
let Zv = 0;
function fr(n) {
  let a = bm.get(n);
  return a === void 0 && bm.set(n, a = ++Zv), a;
}
function Jv(n, a, r, i) {
  const s = [], c = (S, N, T, C, K) => s.push([S, N, T, C ?? "(user agent)", K]), f = {}, u = Wi(n, c, i.viewport);
  pm(n, c);
  const p = Fi(n, i.measure), v = Ii(n, p, r), b = Pi({ ...u, ...v }, f), g = {}, y = {};
  for (const [S, N] of a) {
    const T = {}, C = Pi({ ...Wi(N, () => {
    }), ...Ii(N, Fi(N, i.measure), r) }, T);
    S === "focus" && pm(N, c), y[S] = C;
    const K = Hp(S === "active" && y.hover ? y.hover : b, C);
    if (Object.keys(K).length) {
      g[S] = K;
      const k = Object.fromEntries(Object.entries(T).filter(([Y]) => Y in K));
      Object.keys(k).length && (g[`${S}_tokens`] = k);
    }
  }
  return { style: b, tokens: f, shift: u[Dp], childText: Vv(r, v), extra: g, scrolls: u.overflow_y === "scroll", reports: s };
}
function $v(n, a, r, i) {
  const s = { before: null, after: null };
  for (const c of ["before", "after"]) {
    if (!i.cascade.matching(n, /* @__PURE__ */ new Set(), c).length) continue;
    const f = i.cascade.compute(n, a, /* @__PURE__ */ new Set(), c), u = String(f.values.content ?? "none").trim();
    if (u === "none" || u === "normal") continue;
    const p = /^(["'])(.*)\1$/.exec(u)?.[2] ?? "", v = (N, T, C, K, k) => i.add(N, T, C, K ?? "(user agent)", `${wr(n)}::${c}`, k), b = {}, g = Wi(f, v, i.viewport), S = { kind: "div", style: Pi({ ...g, ...Ii(f, Fi(f, i.measure), r) }, b), tokens: b, children: p ? [{ kind: "text", text: p }] : [] };
    Object.defineProperty(S, Ve, { value: f.values.display }), s[c] = S;
  }
  return s;
}
function Wv(n, a, r) {
  if (!r.cascade.matching(n, /* @__PURE__ */ new Set(), "before").length) return null;
  const i = r.cascade.compute(n, a, /* @__PURE__ */ new Set(), "before").values;
  if (["none", "normal", void 0].includes(String(i.content).trim())) return null;
  const s = (C) => i[C]?.px ?? 0, c = /^rotate\((-?[\d.]+)deg\)$/.exec(String(i.transform ?? "").trim()), f = s("width"), u = s("border-right-width");
  if (!c || !f || !u || u !== s("border-bottom-width") || s("border-top-width") || s("border-left-width")) return null;
  const p = f / 2, v = p - u / 2, b = Number(c[1]) * Math.PI / 180, g = [[v, -v], [v, v], [-v, v]].map(([C, K]) => [C * Math.cos(b) - K * Math.sin(b), C * Math.sin(b) + K * Math.cos(b)]), y = p * Math.SQRT2 + u, S = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-y} ${-y} ${2 * y} ${2 * y}" fill="none" stroke="currentColor" stroke-width="${u}" stroke-linejoin="miter"><polyline points="${g.map(([C, K]) => `${+C.toFixed(3)},${+K.toFixed(3)}`).join(" ")}"/></svg>`, N = y - p, T = { kind: "svg", markup: S, tokens: {}, meta: { tag: "::before", classes: [], attrs: {} }, style: { w: 2 * y, h: 2 * y, ml: -N, mr: -N, flex_shrink: 0 } };
  return Object.defineProperty(T, Ve, { value: "block" }), T;
}
const ts = (n) => `~g${n.id}`, Fv = ["pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "border_t", "border_r", "border_b", "border_l", "bg"];
function Iv(n) {
  return n.kind === "div" && n[Ve] === "inline" && !n.events?.length && !n.meta?.attrs?.["data-testid"] && !Fv.some((a) => n.style?.[a]) && n.children?.every((a) => a.kind === "text");
}
function Ti(n, a) {
  const r = n[a], i = { ...r, style: { ...r.style } };
  return Object.defineProperty(i, Ve, { value: r[Ve] }), n[a] = i, i;
}
function Pv(n) {
  const a = [];
  for (let r = n.parentElement; r?.parentElement; r = r.parentElement) {
    const i = r.parentElement.children;
    a.push(`${+(i[0] === r)}${+(i[i.length - 1] === r)}`);
  }
  return a.join("");
}
function Up(n, a, r, i, s = 0, c = !0, f = !0, u = 0) {
  const p = i.cascade.sheet.depends(n), v = p.pos ? `${+c}${+f}${p.nth ? `:${u}` : ""}` : "", b = p.ancPos ? Pv(n) : "";
  let g = i.cache.get(n);
  const y = g && g.version === n.version && g.parentValues === a?.values && g.inheritedText === r && g.pos === v && g.ancPos === b && (!p.anc || s <= g.at);
  if (y && g.node && g.stamp === n.stamp && !g.volatile && (!g.subAnc || s <= g.subAt)) {
    for (const C of g.log) i.add(...C);
    return g.node;
  }
  if (!y) {
    const C = Qv(n, a, r, i);
    g && Xc(g.part.childText, C.childText) && (C.childText = g.part.childText), g = { version: n.version, parentValues: a?.values, inheritedText: r, pos: v, ancPos: b, at: i.now, part: C }, i.cache.set(n, g);
  }
  const S = i.log.length, N = { volatile: !!g.part.shift || p.ancPos, subAnc: p.anc }, T = t1(n, g, i, Math.max(s, n.attrStamp), N);
  return Object.assign(g, { node: T, stamp: n.stamp, subAt: i.now, log: i.log.slice(S), volatile: N.volatile, subAnc: N.subAnc }), T;
}
function t1(n, a, r, i, s) {
  const { computed: c, tokens: f, extra: u, reports: p, childText: v } = a.part;
  for (const E of p) r.add(...E);
  const b = (E, M, H, Z, W) => r.add(E, M, H, Z, wr(n), W), g = { ...a.part.style };
  a.part.shift && Yv(n, g, a.part.shift);
  const y = { kind: "div", id: n.id, style: g, tokens: f, meta: a.part.meta, ...u };
  Object.defineProperty(y, Ve, { value: c.values.display }), n.measured && n.ownerDocument?.measureKey && (y.measure = n.ownerDocument.measureKey(n));
  const S = n.tagName;
  if (n.props["data-perch-engine"] != null)
    return y.kind = "engine", y.engine = String(n.props["data-perch-engine"]), y.key = String(n.props["data-perch-key"] ?? ""), y;
  if (S === "svg")
    return y.kind = n.props["data-perch-image"] ? "image" : "svg", y.markup = l1(n), y;
  if (S === "input" || S === "textarea" || S === "select") {
    y.kind = "input", y.input_type = S === "input" ? String(n.props.type ?? "text") : S;
    for (const H of ["placeholder", "checked", "disabled"]) n.props[H] !== void 0 && (y[H] = n.props[H]);
    if (/^(checkbox|radio)$/.test(y.input_type) && (y.checked = n.checked), S !== "select" && (y.value = n.value), g.cursor === void 0 && !n.props.disabled && (S === "textarea" || tc.test(y.input_type)) && (g.cursor = "text"), n.state.focus && (S === "textarea" || tc.test(y.input_type)) && !n.props.disabled && !n.props.readOnly && (y.caret = !0), S === "input" && tc.test(y.input_type) && (y.field_w = qv * c.values["font-size"]), S === "textarea" && g.h === void 0) {
      const H = c.values, Z = (A) => A && typeof A == "object" && "px" in A ? A.px : 0, W = (A) => H[`border-${A}-style`] === "none" ? 0 : Z(H[`border-${A}-width`]), R = Number(n.props.rows) > 0 ? Math.floor(Number(n.props.rows)) : 2;
      g.h = R * dr(H, r.measure) + Z(H["padding-top"]) + Z(H["padding-bottom"]) + W("top") + W("bottom");
    }
    const { before: E, after: M } = $v(n, c, v, r);
    return E || M ? y.children = [E, M].filter(Boolean) : y.checked && /^(checkbox|radio)$/.test(y.input_type) && (y.children = [{ kind: "div", style: { w: 12, text_size: 10, font_weight: 700, text_align: "center", line_height: "12px" }, tokens: {}, children: [{ kind: "text", text: "✓" }] }]), y;
  }
  if (S === "img") {
    y.kind = "image", y.src = n.props.src ?? null;
    const E = String(c.values["object-fit"] ?? "");
    /^(cover|contain|none|scale-down)$/.test(E) && (y.object_fit = E);
    for (const [M, H] of [["width", "w"], ["height", "h"]]) {
      const Z = Number(n.props[M]);
      g[H] === void 0 && n.props[M] != null && Number.isFinite(Z) && (g[H] = Z);
    }
    return y;
  }
  const N = c.values["text-transform"], T = [];
  let C = !1, K = !1;
  const k = n.childNodes.reduce((E, M) => E + (M instanceof se ? 1 : 0), 0);
  let Y = 0;
  const q = S === "details" && !n.open ? n.children.find((E) => E.tagName === "summary") ?? null : void 0;
  for (const E of n.childNodes) {
    if (q !== void 0 && E !== q) continue;
    if (E instanceof ss) {
      if (E.hidden || E.data === "") continue;
      C = !0;
      const W = T[T.length - 1];
      if (W?.kind === "text")
        W.source = (W.source ?? W.text) + E.data, W.text = ym(W.source, N), W.text === W.source && delete W.source;
      else {
        const R = ym(E.data, N);
        T.push(R === E.data ? { kind: "text", text: R } : { kind: "text", text: R, source: E.data });
      }
      continue;
    }
    if (!(E instanceof se)) continue;
    const M = Up(E, c, v, r, i, Y === 0, Y === k - 1, Y);
    Y++;
    const H = r.cache.get(E);
    s.volatile ||= H.volatile, s.subAnc ||= H.subAnc;
    const Z = M[Ve];
    Z === "inline" || Z === "inline-block" || Z === "inline-flex" ? C = !0 : Z !== "none" && (K = !0), T.push(M);
  }
  if (S === "summary" && c.values.display === "list-item" && !/\bnone\b/.test(String(c.values["list-style-type"] ?? c.values["list-style"] ?? ""))) {
    const E = c.values["font-size"], M = { kind: "div", style: { w: Math.round((br * E * 2 / 3 + 1) / 2 * 100) / 100 + 9, flex_shrink: 0, text_size: E * 0.6 }, tokens: {}, children: [{ kind: "text", text: n.parentElement?.open ? "▼" : "▶" }] };
    Object.defineProperty(M, Ve, { value: "inline-block" }), T.unshift(M), C = !0;
  }
  if (S === "summary") {
    const E = Wv(n, c, r);
    E && T.unshift(E);
  }
  if (/(^|\s)inline-flex(\s|$)/.test(String(n.props?.className ?? "")) && g.w === void 0) {
    for (let E = 0; E < T.length; E++)
      if (T[E].style?.flex_grow && T[E].style.min_w === 0 && T[E].style.overflow_x === "hidden") {
        const M = Ti(T, E);
        delete M.style.flex_grow, delete M.style.flex_basis;
      }
  }
  const X = g.whitespace === "nowrap" || g.flex_shrink === 0, I = (E) => Iv(E) && !(X && E.style?.text_color !== void 0);
  if (!g.display && C && T.some((E) => E.kind !== "text") && T.every((E) => E.kind === "text" || I(E))) {
    const E = T.map((M) => M.kind === "text" ? M.text : M.children.map((H) => H.text).join("")).join("");
    b("approximated", "display", "inline text elements in a line of text", "(inline formatting)", "their text joined to the line, in its font"), T.splice(0, T.length, { kind: "text", text: E });
  }
  const w = T.some((E) => E.kind !== "text");
  let h = T.length === 1 && T[0].kind !== "text" && /^inline-(block|flex)$/.test(T[0][Ve]) ? T[0] : null;
  if (!g.display && h) {
    h = Ti(T, 0);
    const E = r.cache.get(n.childNodes.find((H) => H.id === h.id))?.part.computed, M = E ? mr(c.values, r.measure) - vm(E.values, r.measure, h) : 0;
    g.display = "flex", g.flex_direction = "col", g.items = "start", M > 0 && (h.style.mt = Math.round(((h.style.mt ?? 0) + M) * 100) / 100), b("approximated", "display", `${c.values.display} holding one ${h[Ve]} box`, "(inline formatting)", "a column, the box lowered to the line's baseline");
  } else if (!g.display && T.length === 1 && (T[0].kind === "svg" || T[0].kind === "image") && T[0][Ve] === "inline" && typeof T[0].style.h == "number") {
    const E = Ti(T, 0), M = mr(c.values, r.measure), H = dr(c.values, r.measure) - M, Z = (W) => Math.round(W * 100) / 100;
    g.display = "flex", g.flex_direction = "col", g.items = "start", M > E.style.h && (E.style.mt = Z((E.style.mt ?? 0) + M - E.style.h)), H > 0 && (E.style.mb = Z((E.style.mb ?? 0) + H)), b("approximated", "display", `${c.values.display} holding one inline image`, "(inline formatting)", "a column, the image on the line's baseline");
  } else if (!g.display && C && w) {
    if (g.display = "flex", g.flex_direction = K ? "col" : "row", !K) g.items = "baseline";
    else {
      const E = (M) => T[M] && (T[M].kind === "text" || !/^(block|flex|grid|table|list-item)$/.test(T[M][Ve] ?? "block"));
      for (let M = 0; M < T.length; M++) {
        if (T[M].kind === "text" || !/^inline-(block|flex)$/.test(T[M][Ve])) continue;
        const H = Ti(T, M);
        if (H.style.self ??= "start", E(M - 1) || E(M + 1)) continue;
        const Z = r.cache.get(n.childNodes.find((R) => R.id === H.id))?.part.computed, W = Z ? mr(c.values, r.measure) - vm(Z.values, r.measure, H) : 0;
        W > 0 && (H.style.mt = Math.round(((H.style.mt ?? 0) + W) * 100) / 100);
      }
    }
    b("approximated", "display", `${c.values.display} with inline content`, "(inline formatting)", K ? "a column of its children" : "a row on the text baseline");
  }
  const x = c.values["letter-spacing"]?.px, z = c.values["overflow-x"] !== "visible";
  if (x)
    for (let E = 0; E < T.length; E++) {
      const M = T[E];
      if (M.kind !== "text") continue;
      const H = Math.round(x * [...M.text].length * 1e3) / 1e3;
      if (x > 0 || !z) {
        T[E] = { kind: "div", style: { pr: H }, tokens: {}, children: [M] };
        continue;
      }
      const Z = c.values["font-size"], W = Math.max(0.8, 1 + x / (0.55 * Z)), R = Math.round(dr(c.values, r.measure) * 1e3) / 1e3;
      T[E] = { kind: "div", style: { text_size: Math.round(Z * W * 1e3) / 1e3, line_height: `${R}px` }, tokens: {}, children: [M] };
    }
  return S === "button" && !g.display && T.length > 0 && T.every((E) => E.kind === "text") && (g.h !== void 0 || g.min_h !== void 0) && (g.display = "flex", g.flex_direction = "col", g.justify = "center"), y.children = T, y;
}
function e1(n, a) {
  if (!a) return null;
  let i = (a.self ? n : a.closest ? vp(n, a.closest) : a.find ? gr(n, a.find)[0] : null)?.getAttribute(a.attr) ?? null;
  return i && a.strip && i.startsWith(a.strip) && (i = i.slice(a.strip.length)), i;
}
function n1(n, a, r) {
  const i = a.map((f) => [f, is(f.selector)]), s = /* @__PURE__ */ new Map(), c = (f) => {
    for (const u of f.children) {
      const p = r.get(u.id);
      if (p)
        for (const [v, b] of i) {
          const g = v.textRange ? "range_name" : "name";
          if (v.textRange && p[g] != null || !b.some((T) => fc(u, T))) continue;
          const y = e1(u, v.key), S = y == null ? s.get(v.name) ?? 0 : 0;
          y == null && s.set(v.name, S + 1);
          const N = y != null ? `${v.name}:${y}` : S ? `${v.name}@${S}` : v.name;
          p[g] == null ? p[g] = N : (p.also ??= []).push(N);
        }
      c(u);
    }
  };
  c(n.documentElement);
}
const br = 0.9521, qp = 0.2256, mr = (n, a) => (dr(n, a) - (br + qp) * n["font-size"]) / 2 + br * n["font-size"];
function vm(n, a, r) {
  const i = (p) => p && typeof p == "object" && "px" in p ? p.px : 0, s = n["border-top-style"] === "none" ? 0 : i(n["border-top-width"]), c = r?.children ?? [], f = c.length === 1 && (c[0].kind === "svg" || c[0].kind === "image") && typeof c[0].style.h == "number" ? c[0] : null, u = f ? Math.max(mr(n, a), (f.style.mt ?? 0) + f.style.h) : mr(n, a);
  return i(n["padding-top"]) + s + u;
}
const ym = (n, a) => a === "uppercase" ? n.toUpperCase() : a === "lowercase" ? n.toLowerCase() : a === "capitalize" ? n.replace(/\b\p{L}/gu, (r) => r.toUpperCase()) : n, Lp = /* @__PURE__ */ new Set(["children", "style", "className", "key", "ref", "dangerouslySetInnerHTML"]), a1 = (n) => n === "className" ? "class" : /^(viewBox|preserveAspectRatio|gradientUnits|gradientTransform|patternUnits|xmlns)$/.test(n) ? n : n.replace(/[A-Z]/g, (a) => `-${a.toLowerCase()}`), xm = (n) => String(n).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
function l1(n) {
  if (n.props["data-perch-markup"]) return String(n.props["data-perch-markup"]);
  const a = (r) => {
    const i = [];
    for (const [c, f] of Object.entries(r.props))
      Lp.has(c) || typeof f == "function" || f === void 0 || f === null || f === !1 || typeof f == "object" || c.startsWith("data-") || c.startsWith("aria-") || c === "focusable" || c === "role" || c === "title" || i.push(`${a1(c)}="${xm(f === !0 ? "" : f)}"`);
    r.tagName === "svg" && !r.props.xmlns && i.unshift('xmlns="http://www.w3.org/2000/svg"');
    const s = r.childNodes.map((c) => c instanceof ss ? xm(c.data) : a(c)).join("");
    return `<${r.tagName}${i.length ? ` ${i.join(" ")}` : ""}>${s}</${r.tagName}>`;
  };
  return a(n);
}
function r1(n) {
  const a = n.theme?.() ?? {}, r = {};
  for (const i of zp) a[i] && (r[i] = a[i]);
  return r;
}
const i1 = { font_features: "" }, wm = /* @__PURE__ */ new WeakMap();
function s1(n, a, r, i) {
  const s = wm.get(n);
  if (s?.look === a) return s.cascade;
  const c = new zv(n, { theme: r, viewport: i });
  return wm.set(n, { look: a, cascade: c }), c;
}
function o1(n, a, r, i = {}, s = null) {
  const c = r1(a), f = a.viewport?.() ?? { width: 1e3, height: 800 }, u = JSON.stringify([c, f]);
  (i.look !== u || i.sheet !== r) && Object.assign(i, { look: u, sheet: r, cache: /* @__PURE__ */ new WeakMap(), cascade: s1(r, u, c, f), top: null });
  const { cascade: p, cache: v } = i, b = new Uv(), g = [], S = { cascade: p, cache: v, viewport: f, findings: b, log: g, add: (...C) => {
    g.push(C), b.add(...C);
  }, now: Ui(), measure: a.lineHeight ? (C) => a.lineHeight(C) : null };
  i.top ??= p.compute(n.body, p.compute(n.documentElement, null));
  const N = n.body.children;
  p.pass = {};
  let T;
  try {
    T = N.map((C, K) => Up(C, i.top, i1, S, 0, K === 0, K === N.length - 1, K));
  } finally {
    p.pass = null;
  }
  if (s?.length) {
    const C = /* @__PURE__ */ new Map(), K = (k) => {
      k.id && (C.set(k.id, k), delete k.name, delete k.range_name, delete k.also);
      for (const Y of k.children ?? []) K(Y);
    };
    T.forEach(K), n1(n, s, C);
  }
  return { schema: jv, root: T[0] ?? null, overlays: T.slice(1), document_events: Gp(n), unsupported: S.findings.list() };
}
function Gp(n) {
  const a = /* @__PURE__ */ new Set();
  for (const r of [n, n.defaultView])
    for (const { type: i } of r?.listeners ?? []) dm[i] && a.add(dm[i]);
  return [...a].sort();
}
const dl = { layers: ["properties", "theme", "base", "utilities"], properties: { "--tw-translate-x": { inherits: !1, initial: "0" }, "--tw-translate-y": { inherits: !1, initial: "0" }, "--tw-translate-z": { inherits: !1, initial: "0" }, "--tw-rotate-x": { inherits: !1, initial: null }, "--tw-rotate-y": { inherits: !1, initial: null }, "--tw-rotate-z": { inherits: !1, initial: null }, "--tw-skew-x": { inherits: !1, initial: null }, "--tw-skew-y": { inherits: !1, initial: null }, "--tw-space-y-reverse": { inherits: !1, initial: "0" }, "--tw-border-style": { inherits: !1, initial: "solid" }, "--tw-leading": { inherits: !1, initial: null }, "--tw-font-weight": { inherits: !1, initial: null }, "--tw-tracking": { inherits: !1, initial: null }, "--tw-ordinal": { inherits: !1, initial: null }, "--tw-slashed-zero": { inherits: !1, initial: null }, "--tw-numeric-figure": { inherits: !1, initial: null }, "--tw-numeric-spacing": { inherits: !1, initial: null }, "--tw-numeric-fraction": { inherits: !1, initial: null }, "--tw-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-shadow-color": { inherits: !1, initial: null }, "--tw-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-inset-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-inset-shadow-color": { inherits: !1, initial: null }, "--tw-inset-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-ring-color": { inherits: !1, initial: null }, "--tw-ring-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-inset-ring-color": { inherits: !1, initial: null }, "--tw-inset-ring-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-ring-inset": { inherits: !1, initial: null }, "--tw-ring-offset-width": { inherits: !1, initial: "0" }, "--tw-ring-offset-color": { inherits: !1, initial: "#fff" }, "--tw-ring-offset-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-outline-style": { inherits: !1, initial: "solid" }, "--tw-blur": { inherits: !1, initial: null }, "--tw-brightness": { inherits: !1, initial: null }, "--tw-contrast": { inherits: !1, initial: null }, "--tw-grayscale": { inherits: !1, initial: null }, "--tw-hue-rotate": { inherits: !1, initial: null }, "--tw-invert": { inherits: !1, initial: null }, "--tw-opacity": { inherits: !1, initial: null }, "--tw-saturate": { inherits: !1, initial: null }, "--tw-sepia": { inherits: !1, initial: null }, "--tw-drop-shadow": { inherits: !1, initial: null }, "--tw-drop-shadow-color": { inherits: !1, initial: null }, "--tw-drop-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-drop-shadow-size": { inherits: !1, initial: null }, "--tw-backdrop-blur": { inherits: !1, initial: null }, "--tw-backdrop-brightness": { inherits: !1, initial: null }, "--tw-backdrop-contrast": { inherits: !1, initial: null }, "--tw-backdrop-grayscale": { inherits: !1, initial: null }, "--tw-backdrop-hue-rotate": { inherits: !1, initial: null }, "--tw-backdrop-invert": { inherits: !1, initial: null }, "--tw-backdrop-opacity": { inherits: !1, initial: null }, "--tw-backdrop-saturate": { inherits: !1, initial: null }, "--tw-backdrop-sepia": { inherits: !1, initial: null }, "--tw-duration": { inherits: !1, initial: null }, "--tw-ease": { inherits: !1, initial: null }, "--tw-content": { inherits: !1, initial: '""' } }, rules: [[":root, :host", null, 2, [["--spacing", ".25rem"], ["--text-xs", ".75rem"], ["--text-xs--line-height", "calc(1 / .75)"], ["--text-sm", ".875rem"], ["--text-sm--line-height", "calc(1.25 / .875)"], ["--font-weight-normal", "400"], ["--font-weight-medium", "500"], ["--font-weight-semibold", "600"], ["--font-weight-bold", "700"], ["--tracking-wide", ".025em"], ["--leading-tight", "1.25"], ["--leading-relaxed", "1.625"], ["--ease-out", "cubic-bezier(0, 0, .2, 1)"], ["--animate-pulse", "pulse 2s cubic-bezier(.4, 0, .6, 1) infinite"], ["--blur-xl", "24px"], ["--default-transition-duration", ".15s"], ["--default-transition-timing-function", "cubic-bezier(.4, 0, .2, 1)"], ["--animate-toast-in", "toast-in .2s cubic-bezier(.22, 1, .36, 1)"], ["--animate-host-pulse", "host-connecting-pulse 1.4s ease-in-out infinite"], ["--animate-drop-zone", "drop-zone-in .14s ease-out, drop-zone-pulse 1.2s ease-in-out .14s infinite"]]], ["::selection", null, 3, [["background", "var(--accent)"], ["color", "var(--panel-bg)"]]], [":where(input, textarea)::placeholder", null, 3, [["color", "var(--subtext-0)"], ["opacity", "1"]]], [":where(button, input, select, textarea)", null, 3, [["border", "0"]]], [':where(button, a[href], select, summary, [role="button"], [role="menuitem"]):focus-visible', null, 3, [["outline", "2px solid var(--accent)"], ["outline-offset", "-2px"]]], ["::-webkit-scrollbar", null, 3, [["width", "var(--scrollbar-size)"], ["height", "var(--scrollbar-size)"]]], ["::-webkit-scrollbar-track", null, 3, [["background", "none"]]], ["::-webkit-scrollbar-corner", null, 3, [["background", "none"]]], ["::-webkit-scrollbar-thumb", null, 3, [["background", "var(--text)"]]], ["::-webkit-scrollbar-thumb", null, 3, [["background", "color-mix(in srgb, var(--text) 20%, transparent)"]]], ["::-webkit-scrollbar-thumb", null, 3, [["border-radius", "var(--scrollbar-size)"]]], ["::-webkit-scrollbar-thumb:hover", null, 3, [["background", "var(--text)"]]], ["::-webkit-scrollbar-thumb:hover", null, 3, [["background", "color-mix(in srgb, var(--text) 40%, transparent)"]]], [".xterm .xterm-scrollable-element > .xterm-scrollbar > .xterm-slider", null, 3, [["border-radius", "var(--scrollbar-size)"]]], [".\\@container, .\\[container-type\\:inline-size\\]", null, 4, [["container-type", "inline-size"]]], [".pointer-events-auto", null, 4, [["pointer-events", "auto"]]], [".pointer-events-none", null, 4, [["pointer-events", "none"]]], [".collapse", null, 4, [["visibility", "collapse"]]], [".invisible", null, 4, [["visibility", "hidden"]]], [".visible", null, 4, [["visibility", "visible"]]], [".sr-only", null, 4, [["clip-path", "inset(50%)"], ["white-space", "nowrap"], ["border-width", "0"], ["width", "1px"], ["height", "1px"], ["margin", "-1px"], ["padding", "0"], ["position", "absolute"], ["overflow", "hidden"]]], [".absolute", null, 4, [["position", "absolute"]]], [".fixed", null, 4, [["position", "fixed"]]], [".relative", null, 4, [["position", "relative"]]], [".static", null, 4, [["position", "static"]]], [".sticky", null, 4, [["position", "sticky"]]], [".inset-0", null, 4, [["inset", "0"]]], [".inset-x-0", null, 4, [["inset-inline", "0"]]], [".inset-x-2", null, 4, [["inset-inline", "calc(var(--spacing) * 2)"]]], [".inset-y-0", null, 4, [["inset-block", "0"]]], [".-top-1", null, 4, [["top", "calc(var(--spacing) * -1)"]]], [".-top-1\\.5", null, 4, [["top", "calc(var(--spacing) * -1.5)"]]], [".top-0", null, 4, [["top", "0"]]], [".top-1", null, 4, [["top", "var(--spacing)"]]], [".top-1\\.5", null, 4, [["top", "calc(var(--spacing) * 1.5)"]]], [".top-1\\/2", null, 4, [["top", "50%"]]], [".top-2", null, 4, [["top", "calc(var(--spacing) * 2)"]]], [".top-3", null, 4, [["top", "calc(var(--spacing) * 3)"]]], [".top-4", null, 4, [["top", "calc(var(--spacing) * 4)"]]], [".top-\\[0\\.1rem\\]", null, 4, [["top", ".1rem"]]], [".top-\\[7px\\]", null, 4, [["top", "7px"]]], [".top-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-top\\)\\)\\]", null, 4, [["top", "max(.75rem, env(safe-area-inset-top))"]]], [".top-full", null, 4, [["top", "100%"]]], [".top-px", null, 4, [["top", "1px"]]], [".-right-1", null, 4, [["right", "calc(var(--spacing) * -1)"]]], [".-right-1\\.5", null, 4, [["right", "calc(var(--spacing) * -1.5)"]]], [".right-0", null, 4, [["right", "0"]]], [".right-1", null, 4, [["right", "var(--spacing)"]]], [".right-3", null, 4, [["right", "calc(var(--spacing) * 3)"]]], [".right-4", null, 4, [["right", "calc(var(--spacing) * 4)"]]], [".right-\\[0\\.8rem\\]", null, 4, [["right", ".8rem"]]], [".right-\\[0\\.25rem\\]", null, 4, [["right", ".25rem"]]], [".right-\\[1\\.6rem\\]", null, 4, [["right", "1.6rem"]]], [".right-\\[3px\\]", null, 4, [["right", "3px"]]], [".right-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-right\\)\\)\\]", null, 4, [["right", "max(.75rem, env(safe-area-inset-right))"]]], [".right-full", null, 4, [["right", "100%"]]], [".-bottom-\\[4px\\]", null, 4, [["bottom", "-4px"]]], [".bottom-0", null, 4, [["bottom", "0"]]], [".bottom-2", null, 4, [["bottom", "calc(var(--spacing) * 2)"]]], [".bottom-3", null, 4, [["bottom", "calc(var(--spacing) * 3)"]]], [".bottom-\\[0\\.8rem\\]", null, 4, [["bottom", ".8rem"]]], [".bottom-full", null, 4, [["bottom", "100%"]]], [".-left-8", null, 4, [["left", "calc(var(--spacing) * -8)"]]], [".-left-\\[2px\\]", null, 4, [["left", "-2px"]]], [".-left-\\[3px\\]", null, 4, [["left", "-3px"]]], [".-left-px", null, 4, [["left", "-1px"]]], [".left-0", null, 4, [["left", "0"]]], [".left-2", null, 4, [["left", "calc(var(--spacing) * 2)"]]], [".left-\\[0\\.1rem\\]", null, 4, [["left", ".1rem"]]], [".left-\\[3px\\]", null, 4, [["left", "3px"]]], [".left-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["left", "max(.75rem, env(safe-area-inset-left))"]]], [".left-full", null, 4, [["left", "100%"]]], [".left-px", null, 4, [["left", "1px"]]], [".isolate", null, 4, [["isolation", "isolate"]]], [".z-4", null, 4, [["z-index", "4"]]], [".z-5", null, 4, [["z-index", "5"]]], [".z-10", null, 4, [["z-index", "10"]]], [".z-20", null, 4, [["z-index", "20"]]], [".z-30", null, 4, [["z-index", "30"]]], [".z-40", null, 4, [["z-index", "40"]]], [".z-50", null, 4, [["z-index", "50"]]], [".z-\\[2\\]", null, 4, [["z-index", "2"]]], [".z-\\[3\\]", null, 4, [["z-index", "3"]]], [".z-\\[5\\]", null, 4, [["z-index", "5"]]], [".z-\\[1000\\]", null, 4, [["z-index", "1000"]]], [".z-\\[2000\\]", null, 4, [["z-index", "2000"]]], [".z-\\[2100\\]", null, 4, [["z-index", "2100"]]], [".z-\\[2200\\]", null, 4, [["z-index", "2200"]]], [".z-\\[3000\\]", null, 4, [["z-index", "3000"]]], [".z-\\[3100\\]", null, 4, [["z-index", "3100"]]], [".z-\\[4000\\]", null, 4, [["z-index", "4000"]]], [".z-\\[9998\\]", null, 4, [["z-index", "9998"]]], [".z-\\[9999\\]", null, 4, [["z-index", "9999"]]], [".z-\\[10000\\]", null, 4, [["z-index", "10000"]]], [".z-\\[10001\\]", null, 4, [["z-index", "10001"]]], [".z-auto", null, 4, [["z-index", "auto"]]], [".order-last", null, 4, [["order", "9999"]]], [".col-\\[1\\/-1\\]", null, 4, [["grid-column", "1 / -1"]]], [".container", null, 4, [["width", "100%"]]], [".container", ["(min-width: 40rem)"], 4, [["max-width", "40rem"]]], [".container", ["(min-width: 48rem)"], 4, [["max-width", "48rem"]]], [".container", ["(min-width: 64rem)"], 4, [["max-width", "64rem"]]], [".container", ["(min-width: 80rem)"], 4, [["max-width", "80rem"]]], [".container", ["(min-width: 96rem)"], 4, [["max-width", "96rem"]]], [".m-0", null, 4, [["margin", "0"]]], [".m-2", null, 4, [["margin", "calc(var(--spacing) * 2)"]]], [".m-auto", null, 4, [["margin", "auto"]]], [".mx-0", null, 4, [["margin-inline", "0"]]], [".mx-0\\.5", null, 4, [["margin-inline", "calc(var(--spacing) * .5)"]]], [".mx-2", null, 4, [["margin-inline", "calc(var(--spacing) * 2)"]]], [".mx-3", null, 4, [["margin-inline", "calc(var(--spacing) * 3)"]]], [".mx-\\[0\\.3rem\\]", null, 4, [["margin-inline", ".3rem"]]], [".mx-\\[0\\.5rem\\]", null, 4, [["margin-inline", ".5rem"]]], [".mx-\\[0\\.7rem\\]", null, 4, [["margin-inline", ".7rem"]]], [".mx-\\[0\\.65rem\\]", null, 4, [["margin-inline", ".65rem"]]], [".mx-\\[3px\\]", null, 4, [["margin-inline", "3px"]]], [".mx-\\[11px\\]", null, 4, [["margin-inline", "11px"]]], [".mx-auto", null, 4, [["margin-inline", "auto"]]], [".my-0\\.5", null, 4, [["margin-block", "calc(var(--spacing) * .5)"]]], [".my-1", null, 4, [["margin-block", "var(--spacing)"]]], [".my-2", null, 4, [["margin-block", "calc(var(--spacing) * 2)"]]], [".my-\\[0\\.2rem\\]", null, 4, [["margin-block", ".2rem"]]], [".my-\\[0\\.3rem\\]", null, 4, [["margin-block", ".3rem"]]], [".my-\\[0\\.6rem\\]", null, 4, [["margin-block", ".6rem"]]], [".my-\\[0\\.28rem\\]", null, 4, [["margin-block", ".28rem"]]], [".my-\\[0\\.45rem\\]", null, 4, [["margin-block", ".45rem"]]], [".my-\\[0\\.55rem\\]", null, 4, [["margin-block", ".55rem"]]], [".my-\\[3px\\]", null, 4, [["margin-block", "3px"]]], [".-mt-\\[2px\\]", null, 4, [["margin-top", "-2px"]]], [".mt-0", null, 4, [["margin-top", "0"]]], [".mt-0\\.5", null, 4, [["margin-top", "calc(var(--spacing) * .5)"]]], [".mt-1", null, 4, [["margin-top", "var(--spacing)"]]], [".mt-1\\.5", null, 4, [["margin-top", "calc(var(--spacing) * 1.5)"]]], [".mt-2", null, 4, [["margin-top", "calc(var(--spacing) * 2)"]]], [".mt-3", null, 4, [["margin-top", "calc(var(--spacing) * 3)"]]], [".mt-4", null, 4, [["margin-top", "calc(var(--spacing) * 4)"]]], [".mt-\\[0\\.1rem\\]", null, 4, [["margin-top", ".1rem"]]], [".mt-\\[0\\.2rem\\]", null, 4, [["margin-top", ".2rem"]]], [".mt-\\[0\\.3rem\\]", null, 4, [["margin-top", ".3rem"]]], [".mt-\\[0\\.4rem\\]", null, 4, [["margin-top", ".4rem"]]], [".mt-\\[0\\.5em\\]", null, 4, [["margin-top", ".5em"]]], [".mt-\\[0\\.15rem\\]", null, 4, [["margin-top", ".15rem"]]], [".mt-\\[0\\.35rem\\]", null, 4, [["margin-top", ".35rem"]]], [".-mr-1", null, 4, [["margin-right", "calc(var(--spacing) * -1)"]]], [".mr-1", null, 4, [["margin-right", "var(--spacing)"]]], [".mr-1\\.5", null, 4, [["margin-right", "calc(var(--spacing) * 1.5)"]]], [".mr-\\[0\\.3rem\\]", null, 4, [["margin-right", ".3rem"]]], [".mr-\\[0\\.7rem\\]", null, 4, [["margin-right", ".7rem"]]], [".mr-auto", null, 4, [["margin-right", "auto"]]], [".mb-0", null, 4, [["margin-bottom", "0"]]], [".mb-0\\.5", null, 4, [["margin-bottom", "calc(var(--spacing) * .5)"]]], [".mb-1", null, 4, [["margin-bottom", "var(--spacing)"]]], [".mb-1\\.5", null, 4, [["margin-bottom", "calc(var(--spacing) * 1.5)"]]], [".mb-2", null, 4, [["margin-bottom", "calc(var(--spacing) * 2)"]]], [".mb-3", null, 4, [["margin-bottom", "calc(var(--spacing) * 3)"]]], [".mb-4", null, 4, [["margin-bottom", "calc(var(--spacing) * 4)"]]], [".mb-8", null, 4, [["margin-bottom", "calc(var(--spacing) * 8)"]]], [".mb-\\[0\\.2rem\\]", null, 4, [["margin-bottom", ".2rem"]]], [".mb-\\[0\\.3rem\\]", null, 4, [["margin-bottom", ".3rem"]]], [".mb-\\[0\\.4rem\\]", null, 4, [["margin-bottom", ".4rem"]]], [".mb-\\[0\\.6rem\\]", null, 4, [["margin-bottom", ".6rem"]]], [".mb-\\[0\\.7rem\\]", null, 4, [["margin-bottom", ".7rem"]]], [".mb-\\[0\\.9rem\\]", null, 4, [["margin-bottom", ".9rem"]]], [".mb-\\[0\\.15rem\\]", null, 4, [["margin-bottom", ".15rem"]]], [".mb-\\[0\\.35rem\\]", null, 4, [["margin-bottom", ".35rem"]]], [".mb-\\[0\\.45rem\\]", null, 4, [["margin-bottom", ".45rem"]]], [".mb-\\[0\\.55rem\\]", null, 4, [["margin-bottom", ".55rem"]]], [".mb-\\[1\\.1rem\\]", null, 4, [["margin-bottom", "1.1rem"]]], [".-ml-0\\.5", null, 4, [["margin-left", "calc(var(--spacing) * -.5)"]]], [".-ml-1", null, 4, [["margin-left", "calc(var(--spacing) * -1)"]]], [".-ml-2", null, 4, [["margin-left", "calc(var(--spacing) * -2)"]]], [".ml-1", null, 4, [["margin-left", "var(--spacing)"]]], [".ml-2", null, 4, [["margin-left", "calc(var(--spacing) * 2)"]]], [".ml-4", null, 4, [["margin-left", "calc(var(--spacing) * 4)"]]], [".ml-\\[0\\.3rem\\]", null, 4, [["margin-left", ".3rem"]]], [".ml-\\[0\\.4rem\\]", null, 4, [["margin-left", ".4rem"]]], [".ml-\\[0\\.5rem\\]", null, 4, [["margin-left", ".5rem"]]], [".ml-\\[0\\.9rem\\]", null, 4, [["margin-left", ".9rem"]]], [".ml-\\[0\\.35rem\\]", null, 4, [["margin-left", ".35rem"]]], [".ml-\\[0\\.55rem\\]", null, 4, [["margin-left", ".55rem"]]], [".ml-\\[1\\.45rem\\]", null, 4, [["margin-left", "1.45rem"]]], [".ml-\\[1\\.375rem\\]", null, 4, [["margin-left", "1.375rem"]]], [".ml-\\[2\\.025rem\\]", null, 4, [["margin-left", "2.025rem"]]], [".ml-\\[2\\.375rem\\]", null, 4, [["margin-left", "2.375rem"]]], [".ml-\\[6\\.1rem\\]", null, 4, [["margin-left", "6.1rem"]]], [".ml-auto", null, 4, [["margin-left", "auto"]]], [".box-border", null, 4, [["box-sizing", "border-box"]]], [".\\!hidden", null, 4, [["display", "none", 1]]], [".\\[display\\:-webkit-box\\]", null, 4, [["display", "-webkit-box"]]], [".\\[display\\:var\\(--pane-grip\\,flex\\)\\]", null, 4, [["display", "var(--pane-grip, flex)"]]], [".block", null, 4, [["display", "block"]]], [".contents", null, 4, [["display", "contents"]]], [".flex", null, 4, [["display", "flex"]]], [".grid", null, 4, [["display", "grid"]]], [".hidden", null, 4, [["display", "none"]]], [".inline", null, 4, [["display", "inline"]]], [".inline-block", null, 4, [["display", "inline-block"]]], [".inline-flex", null, 4, [["display", "inline-flex"]]], [".table", null, 4, [["display", "table"]]], [".size-1", null, 4, [["width", "var(--spacing)"], ["height", "var(--spacing)"]]], [".size-1\\.5", null, 4, [["width", "calc(var(--spacing) * 1.5)"], ["height", "calc(var(--spacing) * 1.5)"]]], [".size-2", null, 4, [["width", "calc(var(--spacing) * 2)"], ["height", "calc(var(--spacing) * 2)"]]], [".size-3", null, 4, [["width", "calc(var(--spacing) * 3)"], ["height", "calc(var(--spacing) * 3)"]]], [".size-5", null, 4, [["width", "calc(var(--spacing) * 5)"], ["height", "calc(var(--spacing) * 5)"]]], [".size-6", null, 4, [["width", "calc(var(--spacing) * 6)"], ["height", "calc(var(--spacing) * 6)"]]], [".size-7", null, 4, [["width", "calc(var(--spacing) * 7)"], ["height", "calc(var(--spacing) * 7)"]]], [".size-8", null, 4, [["width", "calc(var(--spacing) * 8)"], ["height", "calc(var(--spacing) * 8)"]]], [".size-11", null, 4, [["width", "calc(var(--spacing) * 11)"], ["height", "calc(var(--spacing) * 11)"]]], [".size-14", null, 4, [["width", "calc(var(--spacing) * 14)"], ["height", "calc(var(--spacing) * 14)"]]], [".size-20", null, 4, [["width", "calc(var(--spacing) * 20)"], ["height", "calc(var(--spacing) * 20)"]]], [".size-\\[0\\.6rem\\]", null, 4, [["width", ".6rem"], ["height", ".6rem"]]], [".size-\\[1\\.2rem\\]", null, 4, [["width", "1.2rem"], ["height", "1.2rem"]]], [".size-\\[5px\\]", null, 4, [["width", "5px"], ["height", "5px"]]], [".size-\\[14px\\]", null, 4, [["width", "14px"], ["height", "14px"]]], [".size-\\[calc\\(14px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["width", "calc(14px * var(--zoom, 1))"], ["height", "calc(14px * var(--zoom, 1))"]]], [".size-full", null, 4, [["width", "100%"], ["height", "100%"]]], [".h-1", null, 4, [["height", "var(--spacing)"]]], [".h-1\\.5", null, 4, [["height", "calc(var(--spacing) * 1.5)"]]], [".h-2", null, 4, [["height", "calc(var(--spacing) * 2)"]]], [".h-3", null, 4, [["height", "calc(var(--spacing) * 3)"]]], [".h-4", null, 4, [["height", "calc(var(--spacing) * 4)"]]], [".h-5", null, 4, [["height", "calc(var(--spacing) * 5)"]]], [".h-6", null, 4, [["height", "calc(var(--spacing) * 6)"]]], [".h-7", null, 4, [["height", "calc(var(--spacing) * 7)"]]], [".h-8", null, 4, [["height", "calc(var(--spacing) * 8)"]]], [".h-9", null, 4, [["height", "calc(var(--spacing) * 9)"]]], [".h-11", null, 4, [["height", "calc(var(--spacing) * 11)"]]], [".h-12", null, 4, [["height", "calc(var(--spacing) * 12)"]]], [".h-20", null, 4, [["height", "calc(var(--spacing) * 20)"]]], [".h-44", null, 4, [["height", "calc(var(--spacing) * 44)"]]], [".h-\\[1\\.1rem\\]", null, 4, [["height", "1.1rem"]]], [".h-\\[1\\.3rem\\]", null, 4, [["height", "1.3rem"]]], [".h-\\[1\\.4rem\\]", null, 4, [["height", "1.4rem"]]], [".h-\\[1\\.25rem\\]", null, 4, [["height", "1.25rem"]]], [".h-\\[2px\\]", null, 4, [["height", "2px"]]], [".h-\\[5px\\]", null, 4, [["height", "5px"]]], [".h-\\[14px\\]", null, 4, [["height", "14px"]]], [".h-\\[18px\\]", null, 4, [["height", "18px"]]], [".h-\\[26px\\]", null, 4, [["height", "26px"]]], [".h-\\[29px\\]", null, 4, [["height", "29px"]]], [".h-\\[43px\\]", null, 4, [["height", "43px"]]], [".h-\\[calc\\(100\\%-max\\(0\\.5rem\\,env\\(safe-area-inset-top\\)\\)\\)\\]", null, 4, [["height", "calc(100% - max(.5rem, env(safe-area-inset-top)))"]]], [".h-full", null, 4, [["height", "100%"]]], [".h-px", null, 4, [["height", "1px"]]], [".max-h-24", null, 4, [["max-height", "calc(var(--spacing) * 24)"]]], [".max-h-40", null, 4, [["max-height", "calc(var(--spacing) * 40)"]]], [".max-h-48", null, 4, [["max-height", "calc(var(--spacing) * 48)"]]], [".max-h-56", null, 4, [["max-height", "calc(var(--spacing) * 56)"]]], [".max-h-72", null, 4, [["max-height", "calc(var(--spacing) * 72)"]]], [".max-h-\\[8rem\\]", null, 4, [["max-height", "8rem"]]], [".max-h-\\[13rem\\]", null, 4, [["max-height", "13rem"]]], [".max-h-\\[16rem\\]", null, 4, [["max-height", "16rem"]]], [".max-h-\\[30\\%\\]", null, 4, [["max-height", "30%"]]], [".max-h-\\[30vh\\]", null, 4, [["max-height", "30vh"]]], [".max-h-\\[35vh\\]", null, 4, [["max-height", "35vh"]]], [".max-h-\\[40\\%\\]", null, 4, [["max-height", "40%"]]], [".max-h-\\[40vh\\]", null, 4, [["max-height", "40vh"]]], [".max-h-\\[50dvh\\]", null, 4, [["max-height", "50dvh"]]], [".max-h-\\[50vh\\]", null, 4, [["max-height", "50vh"]]], [".max-h-\\[60\\%\\]", null, 4, [["max-height", "60%"]]], [".max-h-\\[70\\%\\]", null, 4, [["max-height", "70%"]]], [".max-h-\\[85vh\\]", null, 4, [["max-height", "85vh"]]], [".max-h-\\[90\\%\\]", null, 4, [["max-height", "90%"]]], [".max-h-\\[190px\\]", null, 4, [["max-height", "190px"]]], [".max-h-\\[240px\\]", null, 4, [["max-height", "240px"]]], [".max-h-\\[260px\\]", null, 4, [["max-height", "260px"]]], [".max-h-\\[calc\\(85vh-4rem\\)\\]", null, 4, [["max-height", "calc(85vh - 4rem)"]]], [".max-h-\\[calc\\(100dvh_-_2rem\\)\\]", null, 4, [["max-height", "calc(100dvh - 2rem)"]]], [".max-h-\\[calc\\(100dvh_-_4rem\\)\\]", null, 4, [["max-height", "calc(100dvh - 4rem)"]]], [".max-h-\\[min\\(420px\\,calc\\(100dvh_-_16vh_-_2rem\\)\\)\\]", null, 4, [["max-height", "min(420px, 100dvh - 16vh - 2rem)"]]], [".max-h-\\[min\\(480px\\,calc\\(100dvh_-_16vh_-_2rem\\)\\)\\]", null, 4, [["max-height", "min(480px, 100dvh - 16vh - 2rem)"]]], [".max-h-full", null, 4, [["max-height", "100%"]]], [".min-h-0", null, 4, [["min-height", "0"]]], [".min-h-6", null, 4, [["min-height", "calc(var(--spacing) * 6)"]]], [".min-h-7", null, 4, [["min-height", "calc(var(--spacing) * 7)"]]], [".min-h-8", null, 4, [["min-height", "calc(var(--spacing) * 8)"]]], [".min-h-9", null, 4, [["min-height", "calc(var(--spacing) * 9)"]]], [".min-h-10", null, 4, [["min-height", "calc(var(--spacing) * 10)"]]], [".min-h-11", null, 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".min-h-12", null, 4, [["min-height", "calc(var(--spacing) * 12)"]]], [".min-h-20", null, 4, [["min-height", "calc(var(--spacing) * 20)"]]], [".min-h-40", null, 4, [["min-height", "calc(var(--spacing) * 40)"]]], [".min-h-\\[1\\.5em\\]", null, 4, [["min-height", "1.5em"]]], [".min-h-\\[1\\.7rem\\]", null, 4, [["min-height", "1.7rem"]]], [".min-h-\\[1\\.8rem\\]", null, 4, [["min-height", "1.8rem"]]], [".min-h-\\[2\\.5rem\\]", null, 4, [["min-height", "2.5rem"]]], [".min-h-\\[3\\.2rem\\]", null, 4, [["min-height", "3.2rem"]]], [".min-h-\\[3\\.25rem\\]", null, 4, [["min-height", "3.25rem"]]], [".min-h-\\[6rem\\]", null, 4, [["min-height", "6rem"]]], [".min-h-\\[8rem\\]", null, 4, [["min-height", "8rem"]]], [".min-h-\\[10rem\\]", null, 4, [["min-height", "10rem"]]], [".min-h-\\[12rem\\]", null, 4, [["min-height", "12rem"]]], [".min-h-\\[13rem\\]", null, 4, [["min-height", "13rem"]]], [".min-h-\\[32px\\]", null, 4, [["min-height", "32px"]]], [".min-h-\\[44px\\]", null, 4, [["min-height", "44px"]]], [".min-h-\\[60px\\]", null, 4, [["min-height", "60px"]]], [".min-h-\\[100dvh\\]", null, 4, [["min-height", "100dvh"]]], [".min-h-\\[calc\\(22px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["min-height", "calc(22px * var(--zoom, 1))"]]], [".min-h-full", null, 4, [["min-height", "100%"]]], [".w-2", null, 4, [["width", "calc(var(--spacing) * 2)"]]], [".w-2\\.5", null, 4, [["width", "calc(var(--spacing) * 2.5)"]]], [".w-3", null, 4, [["width", "calc(var(--spacing) * 3)"]]], [".w-3\\.5", null, 4, [["width", "calc(var(--spacing) * 3.5)"]]], [".w-4", null, 4, [["width", "calc(var(--spacing) * 4)"]]], [".w-5", null, 4, [["width", "calc(var(--spacing) * 5)"]]], [".w-7", null, 4, [["width", "calc(var(--spacing) * 7)"]]], [".w-8", null, 4, [["width", "calc(var(--spacing) * 8)"]]], [".w-9", null, 4, [["width", "calc(var(--spacing) * 9)"]]], [".w-10", null, 4, [["width", "calc(var(--spacing) * 10)"]]], [".w-11", null, 4, [["width", "calc(var(--spacing) * 11)"]]], [".w-20", null, 4, [["width", "calc(var(--spacing) * 20)"]]], [".w-40", null, 4, [["width", "calc(var(--spacing) * 40)"]]], [".w-44", null, 4, [["width", "calc(var(--spacing) * 44)"]]], [".w-60", null, 4, [["width", "calc(var(--spacing) * 60)"]]], [".w-\\[0\\.7rem\\]", null, 4, [["width", ".7rem"]]], [".w-\\[0\\.9rem\\]", null, 4, [["width", ".9rem"]]], [".w-\\[1\\.1rem\\]", null, 4, [["width", "1.1rem"]]], [".w-\\[1\\.4rem\\]", null, 4, [["width", "1.4rem"]]], [".w-\\[1\\.5rem\\]", null, 4, [["width", "1.5rem"]]], [".w-\\[1\\.6rem\\]", null, 4, [["width", "1.6rem"]]], [".w-\\[1\\.25rem\\]", null, 4, [["width", "1.25rem"]]], [".w-\\[2\\.4rem\\]", null, 4, [["width", "2.4rem"]]], [".w-\\[2\\.25rem\\]", null, 4, [["width", "2.25rem"]]], [".w-\\[6rem\\]", null, 4, [["width", "6rem"]]], [".w-\\[11rem\\]", null, 4, [["width", "11rem"]]], [".w-\\[13px\\]", null, 4, [["width", "13px"]]], [".w-\\[15rem\\]", null, 4, [["width", "15rem"]]], [".w-\\[16rem\\]", null, 4, [["width", "16rem"]]], [".w-\\[18px\\]", null, 4, [["width", "18px"]]], [".w-\\[100cqi\\]", null, 4, [["width", "100cqi"]]], [".w-\\[300px\\]", null, 4, [["width", "300px"]]], [".w-\\[calc\\(\\(100\\%-0\\.875rem\\)\\/8\\)\\]", null, 4, [["width", "calc(12.5% - .109375rem)"]]], [".w-\\[calc\\(100\\%_-_0\\.6rem\\)\\]", null, 4, [["width", "calc(100% - .6rem)"]]], [".w-\\[calc\\(100\\%_-_1rem\\)\\]", null, 4, [["width", "calc(100% - 1rem)"]]], [".w-\\[min\\(22rem\\,calc\\(100vw-3rem\\)\\)\\]", null, 4, [["width", "min(22rem, 100vw - 3rem)"]]], [".w-\\[min\\(26rem\\,80vw\\)\\]", null, 4, [["width", "min(26rem, 80vw)"]]], [".w-\\[min\\(26rem\\,100\\%\\)\\]", null, 4, [["width", "min(26rem, 100%)"]]], [".w-\\[min\\(28rem\\,calc\\(100vw-2\\.5rem\\)\\)\\]", null, 4, [["width", "min(28rem, 100vw - 2.5rem)"]]], [".w-\\[min\\(30rem\\,92vw\\)\\]", null, 4, [["width", "min(30rem, 92vw)"]]], [".w-\\[min\\(32rem\\,100\\%\\)\\]", null, 4, [["width", "min(32rem, 100%)"]]], [".w-\\[min\\(340px\\,calc\\(100vw-16px\\)\\)\\]", null, 4, [["width", "min(340px, 100vw - 16px)"]]], [".w-\\[min\\(360px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(360px, 100vw - 2rem)"]]], [".w-\\[min\\(420px\\,calc\\(100vw_-_16px\\)\\)\\]", null, 4, [["width", "min(420px, 100vw - 16px)"]]], [".w-\\[min\\(480px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(480px, 100vw - 2rem)"]]], [".w-\\[min\\(560px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(560px, 100vw - 2rem)"]]], [".w-\\[var\\(--sidebar-width\\,240px\\)\\]", null, 4, [["width", "var(--sidebar-width, 240px)"]]], [".w-\\[var\\(--tools-width\\)\\]", null, 4, [["width", "var(--tools-width)"]]], [".w-auto", null, 4, [["width", "auto"]]], [".w-full", null, 4, [["width", "100%"]]], [".w-px", null, 4, [["width", "1px"]]], [".max-w-24", null, 4, [["max-width", "calc(var(--spacing) * 24)"]]], [".max-w-32", null, 4, [["max-width", "calc(var(--spacing) * 32)"]]], [".max-w-\\[9rem\\]", null, 4, [["max-width", "9rem"]]], [".max-w-\\[10rem\\]", null, 4, [["max-width", "10rem"]]], [".max-w-\\[11rem\\]", null, 4, [["max-width", "11rem"]]], [".max-w-\\[12rem\\]", null, 4, [["max-width", "12rem"]]], [".max-w-\\[14rem\\]", null, 4, [["max-width", "14rem"]]], [".max-w-\\[16rem\\]", null, 4, [["max-width", "16rem"]]], [".max-w-\\[18rem\\]", null, 4, [["max-width", "18rem"]]], [".max-w-\\[24rem\\]", null, 4, [["max-width", "24rem"]]], [".max-w-\\[25\\%\\]", null, 4, [["max-width", "25%"]]], [".max-w-\\[26rem\\]", null, 4, [["max-width", "26rem"]]], [".max-w-\\[28rem\\]", null, 4, [["max-width", "28rem"]]], [".max-w-\\[35\\%\\]", null, 4, [["max-width", "35%"]]], [".max-w-\\[38\\%\\]", null, 4, [["max-width", "38%"]]], [".max-w-\\[40\\%\\]", null, 4, [["max-width", "40%"]]], [".max-w-\\[45\\%\\]", null, 4, [["max-width", "45%"]]], [".max-w-\\[46rem\\]", null, 4, [["max-width", "46rem"]]], [".max-w-\\[50\\%\\]", null, 4, [["max-width", "50%"]]], [".max-w-\\[55\\%\\]", null, 4, [["max-width", "55%"]]], [".max-w-\\[56rem\\]", null, 4, [["max-width", "56rem"]]], [".max-w-\\[85\\%\\]", null, 4, [["max-width", "85%"]]], [".max-w-\\[140px\\]", null, 4, [["max-width", "140px"]]], [".max-w-\\[260px\\]", null, 4, [["max-width", "260px"]]], [".max-w-\\[320px\\]", null, 4, [["max-width", "320px"]]], [".max-w-\\[min\\(22rem\\,calc\\(100\\%-1\\.5rem\\)\\)\\]", null, 4, [["max-width", "min(22rem, 100% - 1.5rem)"]]], [".max-w-\\[min\\(30rem\\,calc\\(100\\%-1\\.6rem\\)\\)\\]", null, 4, [["max-width", "min(30rem, 100% - 1.6rem)"]]], [".max-w-\\[min\\(34rem\\,calc\\(100\\%-1\\.5rem\\)\\)\\]", null, 4, [["max-width", "min(34rem, 100% - 1.5rem)"]]], [".max-w-\\[min\\(42rem\\,calc\\(100cqi-6\\.9rem\\)\\)\\]", null, 4, [["max-width", "min(42rem, 100cqi - 6.9rem)"]]], [".max-w-\\[min\\(320px\\,calc\\(100vw_-_24px\\)\\)\\]", null, 4, [["max-width", "min(320px, 100vw - 24px)"]]], [".max-w-full", null, 4, [["max-width", "100%"]]], [".max-w-none", null, 4, [["max-width", "none"]]], [".min-w-0", null, 4, [["min-width", "0"]]], [".min-w-6", null, 4, [["min-width", "calc(var(--spacing) * 6)"]]], [".min-w-8", null, 4, [["min-width", "calc(var(--spacing) * 8)"]]], [".min-w-11", null, 4, [["min-width", "calc(var(--spacing) * 11)"]]], [".min-w-12", null, 4, [["min-width", "calc(var(--spacing) * 12)"]]], [".min-w-16", null, 4, [["min-width", "calc(var(--spacing) * 16)"]]], [".min-w-24", null, 4, [["min-width", "calc(var(--spacing) * 24)"]]], [".min-w-36", null, 4, [["min-width", "calc(var(--spacing) * 36)"]]], [".min-w-\\[1\\.25rem\\]", null, 4, [["min-width", "1.25rem"]]], [".min-w-\\[3\\.5rem\\]", null, 4, [["min-width", "3.5rem"]]], [".min-w-\\[4\\.5rem\\]", null, 4, [["min-width", "4.5rem"]]], [".min-w-\\[4\\.75rem\\]", null, 4, [["min-width", "4.75rem"]]], [".min-w-\\[5\\.5rem\\]", null, 4, [["min-width", "5.5rem"]]], [".min-w-\\[7rem\\]", null, 4, [["min-width", "7rem"]]], [".min-w-\\[8rem\\]", null, 4, [["min-width", "8rem"]]], [".min-w-\\[9rem\\]", null, 4, [["min-width", "9rem"]]], [".min-w-\\[14px\\]", null, 4, [["min-width", "14px"]]], [".min-w-\\[200px\\]", null, 4, [["min-width", "200px"]]], [".min-w-max", null, 4, [["min-width", "max-content"]]], [".flex-1", null, 4, [["flex", "1"]]], [".flex-\\[0_0_5rem\\]", null, 4, [["flex", "0 0 5rem"]]], [".flex-\\[0_0_8px\\]", null, 4, [["flex", "0 0 8px"]]], [".flex-\\[0_1_40\\%\\]", null, 4, [["flex", "0 40%"]]], [".flex-\\[1_1_8rem\\]", null, 4, [["flex", "8rem"]]], [".flex-\\[1_1_9rem\\]", null, 4, [["flex", "9rem"]]], [".flex-\\[1_1_100\\%\\]", null, 4, [["flex", "100%"]]], [".flex-\\[2\\]", null, 4, [["flex", "2"]]], [".flex-initial", null, 4, [["flex", "0 auto"]]], [".flex-none", null, 4, [["flex", "none"]]], [".shrink", null, 4, [["flex-shrink", "1"]]], [".shrink-0", null, 4, [["flex-shrink", "0"]]], [".shrink-\\[0\\.001\\]", null, 4, [["flex-shrink", ".001"]]], [".shrink-\\[2\\]", null, 4, [["flex-shrink", "2"]]], [".grow", null, 4, [["flex-grow", "1"]]], [".basis-0", null, 4, [["flex-basis", "0"]]], [".basis-\\[14rem\\]", null, 4, [["flex-basis", "14rem"]]], [".basis-full", null, 4, [["flex-basis", "100%"]]], [".-translate-y-1\\/2", null, 4, [["--tw-translate-y", "calc(calc(1 / 2 * 100%) * -1)"], ["translate", "var(--tw-translate-x) var(--tw-translate-y)"]]], [".\\[transform\\:translateY\\(-50\\%\\)\\]", null, 4, [["transform", "translateY(-50%)"]]], [".transform", null, 4, [["transform", "var(--tw-rotate-x, ) var(--tw-rotate-y, ) var(--tw-rotate-z, ) var(--tw-skew-x, ) var(--tw-skew-y, )"]]], [".animate-drop-zone", null, 4, [["animation", "var(--animate-drop-zone)"]]], [".animate-host-pulse", null, 4, [["animation", "var(--animate-host-pulse)"]]], [".animate-pulse", null, 4, [["animation", "var(--animate-pulse)"]]], [".animate-toast-in", null, 4, [["animation", "var(--animate-toast-in)"]]], [".cursor-col-resize", null, 4, [["cursor", "col-resize"]]], [".cursor-crosshair", null, 4, [["cursor", "crosshair"]]], [".cursor-default", null, 4, [["cursor", "default"]]], [".cursor-grab", null, 4, [["cursor", "grab"]]], [".cursor-grabbing", null, 4, [["cursor", "grabbing"]]], [".cursor-pointer", null, 4, [["cursor", "pointer"]]], [".cursor-row-resize", null, 4, [["cursor", "row-resize"]]], [".touch-none", null, 4, [["touch-action", "none"]]], [".resize", null, 4, [["resize", "both"]]], [".resize-none", null, 4, [["resize", "none"]]], [".resize-y", null, 4, [["resize", "vertical"]]], [".\\[scrollbar-width\\:none\\]", null, 4, [["scrollbar-width", "none"]]], [".list-decimal", null, 4, [["list-style-type", "decimal"]]], [".list-disc", null, 4, [["list-style-type", "disc"]]], [".list-none", null, 4, [["list-style-type", "none"]]], [".appearance-none", null, 4, [["appearance", "none"]]], [".grid-cols-8", null, 4, [["grid-template-columns", "repeat(8, minmax(0, 1fr))"]]], [".grid-cols-\\[1fr_auto_1fr\\]", null, 4, [["grid-template-columns", "1fr auto 1fr"]]], [".grid-cols-\\[2\\.5rem_2\\.5rem_0\\.9rem_minmax\\(0\\,1fr\\)\\]", null, 4, [["grid-template-columns", "2.5rem 2.5rem .9rem minmax(0, 1fr)"]]], [".grid-cols-\\[auto_minmax\\(0\\,1fr\\)\\]", null, 4, [["grid-template-columns", "auto minmax(0, 1fr)"]]], [".grid-cols-\\[repeat\\(2\\,minmax\\(0\\,1fr\\)\\)\\]", null, 4, [["grid-template-columns", "repeat(2, minmax(0, 1fr))"]]], [".flex-col", null, 4, [["flex-direction", "column"]]], [".flex-row", null, 4, [["flex-direction", "row"]]], [".flex-wrap", null, 4, [["flex-wrap", "wrap"]]], [".place-items-center", null, 4, [["place-items", "center"]]], [".content-center", null, 4, [["align-content", "center"]]], [".items-baseline", null, 4, [["align-items", "baseline"]]], [".items-center", null, 4, [["align-items", "center"]]], [".items-end", null, 4, [["align-items", "flex-end"]]], [".items-start", null, 4, [["align-items", "flex-start"]]], [".items-stretch", null, 4, [["align-items", "stretch"]]], [".justify-between", null, 4, [["justify-content", "space-between"]]], [".justify-center", null, 4, [["justify-content", "center"]]], [".justify-end", null, 4, [["justify-content", "flex-end"]]], [".justify-start", null, 4, [["justify-content", "flex-start"]]], [".justify-items-center", null, 4, [["justify-items", "center"]]], [".justify-items-start", null, 4, [["justify-items", "start"]]], [".gap-0", null, 4, [["gap", "0"]]], [".gap-0\\.5", null, 4, [["gap", "calc(var(--spacing) * .5)"]]], [".gap-1", null, 4, [["gap", "var(--spacing)"]]], [".gap-1\\.5", null, 4, [["gap", "calc(var(--spacing) * 1.5)"]]], [".gap-2", null, 4, [["gap", "calc(var(--spacing) * 2)"]]], [".gap-3", null, 4, [["gap", "calc(var(--spacing) * 3)"]]], [".gap-4", null, 4, [["gap", "calc(var(--spacing) * 4)"]]], [".gap-6", null, 4, [["gap", "calc(var(--spacing) * 6)"]]], [".gap-\\[0\\.1rem\\]", null, 4, [["gap", ".1rem"]]], [".gap-\\[0\\.2rem\\]", null, 4, [["gap", ".2rem"]]], [".gap-\\[0\\.3rem\\]", null, 4, [["gap", ".3rem"]]], [".gap-\\[0\\.4rem\\]", null, 4, [["gap", ".4rem"]]], [".gap-\\[0\\.05rem\\]", null, 4, [["gap", ".05rem"]]], [".gap-\\[0\\.6rem\\]", null, 4, [["gap", ".6rem"]]], [".gap-\\[0\\.8rem\\]", null, 4, [["gap", ".8rem"]]], [".gap-\\[0\\.15rem\\]", null, 4, [["gap", ".15rem"]]], [".gap-\\[0\\.16rem\\]", null, 4, [["gap", ".16rem"]]], [".gap-\\[0\\.32rem\\]", null, 4, [["gap", ".32rem"]]], [".gap-\\[0\\.35rem\\]", null, 4, [["gap", ".35rem"]]], [".gap-\\[0\\.45rem\\]", null, 4, [["gap", ".45rem"]]], [".gap-\\[0\\.55rem\\]", null, 4, [["gap", ".55rem"]]], [".gap-\\[0\\.65rem\\]", null, 4, [["gap", ".65rem"]]], [".gap-\\[0\\.85rem\\]", null, 4, [["gap", ".85rem"]]], [".gap-\\[2px\\]", null, 4, [["gap", "2px"]]], [".gap-\\[3px\\]", null, 4, [["gap", "3px"]]], [".gap-\\[7px\\]", null, 4, [["gap", "7px"]]], [".gap-\\[13px\\]", null, 4, [["gap", "13px"]]], [":where(.space-y-0\\.5 > :not(:last-child))", null, 4, [["--tw-space-y-reverse", "0"], ["margin-block-start", "calc(calc(var(--spacing) * .5) * var(--tw-space-y-reverse))"], ["margin-block-end", "calc(calc(var(--spacing) * .5) * calc(1 - var(--tw-space-y-reverse)))"]]], [".gap-x-2", null, 4, [["column-gap", "calc(var(--spacing) * 2)"]]], [".gap-x-3", null, 4, [["column-gap", "calc(var(--spacing) * 3)"]]], [".gap-x-4", null, 4, [["column-gap", "calc(var(--spacing) * 4)"]]], [".gap-x-\\[0\\.4rem\\]", null, 4, [["column-gap", ".4rem"]]], [".gap-x-\\[0\\.6rem\\]", null, 4, [["column-gap", ".6rem"]]], [".gap-y-1", null, 4, [["row-gap", "var(--spacing)"]]], [".gap-y-2", null, 4, [["row-gap", "calc(var(--spacing) * 2)"]]], [".gap-y-\\[0\\.3rem\\]", null, 4, [["row-gap", ".3rem"]]], [".self-center", null, 4, [["align-self", "center"]]], [".self-end", null, 4, [["align-self", "flex-end"]]], [".self-start", null, 4, [["align-self", "flex-start"]]], [".self-stretch", null, 4, [["align-self", "stretch"]]], [".justify-self-start", null, 4, [["justify-self", "flex-start"]]], [".truncate", null, 4, [["text-overflow", "ellipsis"], ["white-space", "nowrap"], ["overflow", "hidden"]]], [".overflow-auto", null, 4, [["overflow", "auto"]]], [".overflow-hidden", null, 4, [["overflow", "hidden"]]], [".overflow-visible", null, 4, [["overflow", "visible"]]], [".overflow-x-auto", null, 4, [["overflow-x", "auto"]]], [".overflow-x-hidden", null, 4, [["overflow-x", "hidden"]]], [".overflow-y-auto", null, 4, [["overflow-y", "auto"]]], [".overflow-y-hidden", null, 4, [["overflow-y", "hidden"]]], [".overscroll-contain", null, 4, [["overscroll-behavior", "contain"]]], [".overscroll-x-contain", null, 4, [["overscroll-behavior-x", "contain"]]], [".rounded, .rounded-\\[0\\.25rem\\]", null, 4, [["border-radius", ".25rem"]]], [".rounded-\\[1\\.5rem\\]", null, 4, [["border-radius", "1.5rem"]]], [".rounded-\\[2px\\]", null, 4, [["border-radius", "2px"]]], [".rounded-\\[3px\\]", null, 4, [["border-radius", "3px"]]], [".rounded-\\[6px\\]", null, 4, [["border-radius", "6px"]]], [".rounded-\\[12px\\]", null, 4, [["border-radius", "12px"]]], [".rounded-\\[50\\%\\]", null, 4, [["border-radius", "50%"]]], [".rounded-\\[999px\\]", null, 4, [["border-radius", "999px"]]], [".rounded-\\[calc\\(var\\(--radius\\)\\*2\\)\\]", null, 4, [["border-radius", "calc(var(--radius) * 2)"]]], [".rounded-\\[var\\(--card-radius\\,8px\\)\\]", null, 4, [["border-radius", "var(--card-radius, 8px)"]]], [".rounded-\\[var\\(--card-radius\\,12px\\)\\]", null, 4, [["border-radius", "var(--card-radius, 12px)"]]], [".rounded-full", null, 4, [["border-radius", "3.40282e38px"]]], [".rounded-none", null, 4, [["border-radius", "0"]]], [".rounded-soft", null, 4, [["border-radius", "var(--radius-pane)"]]], [".rounded-ui", null, 4, [["border-radius", "var(--radius)"]]], [".rounded-t-\\[12px\\]", null, 4, [["border-top-left-radius", "12px"], ["border-top-right-radius", "12px"]]], [".rounded-t-none", null, 4, [["border-top-left-radius", "0"], ["border-top-right-radius", "0"]]], [".rounded-br-\\[3px\\]", null, 4, [["border-bottom-right-radius", "3px"]]], [".rounded-bl-\\[3px\\]", null, 4, [["border-bottom-left-radius", "3px"]]], [".rounded-bl-\\[6px\\]", null, 4, [["border-bottom-left-radius", "6px"]]], [".border", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "1px"]]], [".border-0", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "0"]]], [".border-\\[1\\.5px\\]", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "1.5px"]]], [".border-t", null, 4, [["border-top-style", "var(--tw-border-style)"], ["border-top-width", "1px"]]], [".border-r", null, 4, [["border-right-style", "var(--tw-border-style)"], ["border-right-width", "1px"]]], [".border-b", null, 4, [["border-bottom-style", "var(--tw-border-style)"], ["border-bottom-width", "1px"]]], [".border-l", null, 4, [["border-left-style", "var(--tw-border-style)"], ["border-left-width", "1px"]]], [".border-l-\\[3px\\]", null, 4, [["border-left-style", "var(--tw-border-style)"], ["border-left-width", "3px"]]], [".border-solid", null, 4, [["--tw-border-style", "solid"], ["border-style", "solid"]]], [".border-accent", null, 4, [["border-color", "var(--accent)"]]], [".border-overlay-0", null, 4, [["border-color", "var(--overlay-0)"]]], [".border-overlay-1", null, 4, [["border-color", "var(--overlay-1)"]]], [".border-red", null, 4, [["border-color", "var(--red)"]]], [".border-subtext-0", null, 4, [["border-color", "var(--subtext-0)"]]], [".border-surface-0", null, 4, [["border-color", "var(--surface-0)"]]], [".border-surface-1", null, 4, [["border-color", "var(--surface-1)"]]], [".border-teal", null, 4, [["border-color", "var(--teal)"]]], [".border-yellow", null, 4, [["border-color", "var(--yellow)"]]], [".border-l-accent", null, 4, [["border-left-color", "var(--accent)"]]], [".border-l-green", null, 4, [["border-left-color", "var(--green)"]]], [".border-l-red", null, 4, [["border-left-color", "var(--red)"]]], [".border-l-yellow", null, 4, [["border-left-color", "var(--yellow)"]]], [".bg-\\[\\#161616\\]", null, 4, [["background-color", "#161616"]]], [".bg-\\[\\#fff\\]", null, 4, [["background-color", "#fff"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_8\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_8\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 8%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 12%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 15%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_22\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_22\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 22%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--blue\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--blue)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--blue\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--blue) 15%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--green\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--green)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--green\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--green) 9%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_7\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--red)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_7\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--red) 7%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--red)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--red) 9%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_42\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_42\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--surface-1) 42%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_70\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_70\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--surface-1) 70%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--text)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--text) 10%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_8\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--yellow)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_8\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--yellow) 8%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--yellow)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--yellow) 15%,transparent)"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["background-color", "#00000080"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.7\\)\\]", null, 4, [["background-color", "#000000b3"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.55\\)\\]", null, 4, [["background-color", "#0000008c"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.62\\)\\]", null, 4, [["background-color", "#0000009e"]]], [".bg-\\[var\\(--accent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[var\\(--backdrop\\)\\]", null, 4, [["background-color", "var(--backdrop)"]]], [".bg-\\[var\\(--bg\\)\\]", null, 4, [["background-color", "var(--bg)"]]], [".bg-\\[var\\(--card-bg\\)\\]", null, 4, [["background-color", "var(--card-bg)"]]], [".bg-\\[var\\(--picker-bg\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--picker-bg, var(--panel-bg))"]]], [".bg-\\[var\\(--surface-1\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[var\\(--workspace-tools-bg\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--workspace-tools-bg, var(--panel-bg))"]]], [".bg-accent, .bg-accent\\/10", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/10", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 10%, transparent)"]]], [".bg-accent\\/15", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 15%, transparent)"]]], [".bg-accent\\/35", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/35", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 35%, transparent)"]]], [".bg-fg", null, 4, [["background-color", "var(--text)"]]], [".bg-green, .bg-green\\/15", null, 4, [["background-color", "var(--green)"]]], [".bg-green\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--green) 15%, transparent)"]]], [".bg-overlay-0", null, 4, [["background-color", "var(--overlay-0)"]]], [".bg-overlay-1", null, 4, [["background-color", "var(--overlay-1)"]]], [".bg-panel-bg", null, 4, [["background-color", "var(--panel-bg)"]]], [".bg-red, .bg-red\\/15", null, 4, [["background-color", "var(--red)"]]], [".bg-red\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--red) 15%, transparent)"]]], [".bg-subtext-0", null, 4, [["background-color", "var(--subtext-0)"]]], [".bg-surface-0", null, 4, [["background-color", "var(--surface-0)"]]], [".bg-surface-1, .bg-surface-1\\/30", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/30", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 30%, transparent)"]]], [".bg-surface-1\\/60", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/60", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 60%, transparent)"]]], [".bg-surface-1\\/70", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/70", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 70%, transparent)"]]], [".bg-transparent", null, 4, [["background-color", "#0000"]]], [".bg-yellow", null, 4, [["background-color", "var(--yellow)"]]], [".object-contain", null, 4, [["object-fit", "contain"]]], [".object-cover", null, 4, [["object-fit", "cover"]]], [".p-0", null, 4, [["padding", "0"]]], [".p-0\\.5", null, 4, [["padding", "calc(var(--spacing) * .5)"]]], [".p-1", null, 4, [["padding", "var(--spacing)"]]], [".p-2", null, 4, [["padding", "calc(var(--spacing) * 2)"]]], [".p-3", null, 4, [["padding", "calc(var(--spacing) * 3)"]]], [".p-4", null, 4, [["padding", "calc(var(--spacing) * 4)"]]], [".p-5", null, 4, [["padding", "calc(var(--spacing) * 5)"]]], [".p-6", null, 4, [["padding", "calc(var(--spacing) * 6)"]]], [".p-\\[0\\.2rem\\]", null, 4, [["padding", ".2rem"]]], [".p-\\[0\\.4rem\\]", null, 4, [["padding", ".4rem"]]], [".p-\\[0\\.5rem\\]", null, 4, [["padding", ".5rem"]]], [".p-\\[0\\.9rem\\]", null, 4, [["padding", ".9rem"]]], [".p-\\[0\\.35rem\\]", null, 4, [["padding", ".35rem"]]], [".p-\\[0\\.45rem\\]", null, 4, [["padding", ".45rem"]]], [".p-\\[0\\.55rem\\]", null, 4, [["padding", ".55rem"]]], [".p-\\[0\\.65rem\\]", null, 4, [["padding", ".65rem"]]], [".px-0", null, 4, [["padding-inline", "0"]]], [".px-1", null, 4, [["padding-inline", "var(--spacing)"]]], [".px-1\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 1.5)"]]], [".px-2", null, 4, [["padding-inline", "calc(var(--spacing) * 2)"]]], [".px-2\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 2.5)"]]], [".px-3", null, 4, [["padding-inline", "calc(var(--spacing) * 3)"]]], [".px-3\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 3.5)"]]], [".px-4", null, 4, [["padding-inline", "calc(var(--spacing) * 4)"]]], [".px-8", null, 4, [["padding-inline", "calc(var(--spacing) * 8)"]]], [".px-\\[0\\.2rem\\]", null, 4, [["padding-inline", ".2rem"]]], [".px-\\[0\\.3rem\\]", null, 4, [["padding-inline", ".3rem"]]], [".px-\\[0\\.4rem\\]", null, 4, [["padding-inline", ".4rem"]]], [".px-\\[0\\.5rem\\]", null, 4, [["padding-inline", ".5rem"]]], [".px-\\[0\\.6rem\\]", null, 4, [["padding-inline", ".6rem"]]], [".px-\\[0\\.7rem\\]", null, 4, [["padding-inline", ".7rem"]]], [".px-\\[0\\.8rem\\]", null, 4, [["padding-inline", ".8rem"]]], [".px-\\[0\\.9rem\\]", null, 4, [["padding-inline", ".9rem"]]], [".px-\\[0\\.26rem\\]", null, 4, [["padding-inline", ".26rem"]]], [".px-\\[0\\.28rem\\]", null, 4, [["padding-inline", ".28rem"]]], [".px-\\[0\\.35rem\\]", null, 4, [["padding-inline", ".35rem"]]], [".px-\\[0\\.42rem\\]", null, 4, [["padding-inline", ".42rem"]]], [".px-\\[0\\.45rem\\]", null, 4, [["padding-inline", ".45rem"]]], [".px-\\[0\\.48rem\\]", null, 4, [["padding-inline", ".48rem"]]], [".px-\\[0\\.55rem\\]", null, 4, [["padding-inline", ".55rem"]]], [".px-\\[0\\.65rem\\]", null, 4, [["padding-inline", ".65rem"]]], [".px-\\[0\\.75rem\\]", null, 4, [["padding-inline", ".75rem"]]], [".px-\\[0\\.85rem\\]", null, 4, [["padding-inline", ".85rem"]]], [".px-\\[1\\.4rem\\]", null, 4, [["padding-inline", "1.4rem"]]], [".px-\\[3px\\]", null, 4, [["padding-inline", "3px"]]], [".px-\\[10px\\]", null, 4, [["padding-inline", "10px"]]], [".px-\\[11px\\]", null, 4, [["padding-inline", "11px"]]], [".py-0", null, 4, [["padding-block", "0"]]], [".py-0\\.5", null, 4, [["padding-block", "calc(var(--spacing) * .5)"]]], [".py-1", null, 4, [["padding-block", "var(--spacing)"]]], [".py-1\\.5", null, 4, [["padding-block", "calc(var(--spacing) * 1.5)"]]], [".py-2", null, 4, [["padding-block", "calc(var(--spacing) * 2)"]]], [".py-3", null, 4, [["padding-block", "calc(var(--spacing) * 3)"]]], [".py-4", null, 4, [["padding-block", "calc(var(--spacing) * 4)"]]], [".py-8", null, 4, [["padding-block", "calc(var(--spacing) * 8)"]]], [".py-\\[0\\.1rem\\]", null, 4, [["padding-block", ".1rem"]]], [".py-\\[0\\.2rem\\]", null, 4, [["padding-block", ".2rem"]]], [".py-\\[0\\.3rem\\]", null, 4, [["padding-block", ".3rem"]]], [".py-\\[0\\.4em\\]", null, 4, [["padding-block", ".4em"]]], [".py-\\[0\\.4rem\\]", null, 4, [["padding-block", ".4rem"]]], [".py-\\[0\\.05rem\\]", null, 4, [["padding-block", ".05rem"]]], [".py-\\[0\\.6rem\\]", null, 4, [["padding-block", ".6rem"]]], [".py-\\[0\\.8rem\\]", null, 4, [["padding-block", ".8rem"]]], [".py-\\[0\\.12rem\\]", null, 4, [["padding-block", ".12rem"]]], [".py-\\[0\\.14rem\\]", null, 4, [["padding-block", ".14rem"]]], [".py-\\[0\\.15rem\\]", null, 4, [["padding-block", ".15rem"]]], [".py-\\[0\\.18rem\\]", null, 4, [["padding-block", ".18rem"]]], [".py-\\[0\\.28rem\\]", null, 4, [["padding-block", ".28rem"]]], [".py-\\[0\\.32rem\\]", null, 4, [["padding-block", ".32rem"]]], [".py-\\[0\\.35em\\]", null, 4, [["padding-block", ".35em"]]], [".py-\\[0\\.35rem\\]", null, 4, [["padding-block", ".35rem"]]], [".py-\\[0\\.42rem\\]", null, 4, [["padding-block", ".42rem"]]], [".py-\\[0\\.45rem\\]", null, 4, [["padding-block", ".45rem"]]], [".py-\\[0\\.55rem\\]", null, 4, [["padding-block", ".55rem"]]], [".py-\\[0\\.65rem\\]", null, 4, [["padding-block", ".65rem"]]], [".py-\\[2px\\]", null, 4, [["padding-block", "2px"]]], [".py-\\[3px\\]", null, 4, [["padding-block", "3px"]]], [".py-\\[6px\\]", null, 4, [["padding-block", "6px"]]], [".py-px", null, 4, [["padding-block", "1px"]]], [".pt-1", null, 4, [["padding-top", "var(--spacing)"]]], [".pt-2", null, 4, [["padding-top", "calc(var(--spacing) * 2)"]]], [".pt-2\\.5", null, 4, [["padding-top", "calc(var(--spacing) * 2.5)"]]], [".pt-3", null, 4, [["padding-top", "calc(var(--spacing) * 3)"]]], [".pt-4", null, 4, [["padding-top", "calc(var(--spacing) * 4)"]]], [".pt-5", null, 4, [["padding-top", "calc(var(--spacing) * 5)"]]], [".pt-\\[0\\.2rem\\]", null, 4, [["padding-top", ".2rem"]]], [".pt-\\[0\\.4rem\\]", null, 4, [["padding-top", ".4rem"]]], [".pt-\\[0\\.6rem\\]", null, 4, [["padding-top", ".6rem"]]], [".pt-\\[0\\.85rem\\]", null, 4, [["padding-top", ".85rem"]]], [".pt-\\[2px\\]", null, 4, [["padding-top", "2px"]]], [".pt-\\[12vh\\]", null, 4, [["padding-top", "12vh"]]], [".pt-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-top\\)\\)\\]", null, 4, [["padding-top", "max(.5rem, env(safe-area-inset-top))"]]], [".pr-0\\.5", null, 4, [["padding-right", "calc(var(--spacing) * .5)"]]], [".pr-1", null, 4, [["padding-right", "var(--spacing)"]]], [".pr-1\\.5", null, 4, [["padding-right", "calc(var(--spacing) * 1.5)"]]], [".pr-2", null, 4, [["padding-right", "calc(var(--spacing) * 2)"]]], [".pr-3", null, 4, [["padding-right", "calc(var(--spacing) * 3)"]]], [".pr-12", null, 4, [["padding-right", "calc(var(--spacing) * 12)"]]], [".pr-\\[0\\.6rem\\]", null, 4, [["padding-right", ".6rem"]]], [".pr-\\[0\\.7rem\\]", null, 4, [["padding-right", ".7rem"]]], [".pr-\\[0\\.35rem\\]", null, 4, [["padding-right", ".35rem"]]], [".pr-\\[0\\.45rem\\]", null, 4, [["padding-right", ".45rem"]]], [".pr-\\[0\\.55rem\\]", null, 4, [["padding-right", ".55rem"]]], [".pr-\\[3px\\]", null, 4, [["padding-right", "3px"]]], [".pr-\\[env\\(safe-area-inset-right\\)\\]", null, 4, [["padding-right", "env(safe-area-inset-right)"]]], [".pr-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-right\\)\\)\\]", null, 4, [["padding-right", "max(.5rem, env(safe-area-inset-right))"]]], [".pb-1", null, 4, [["padding-bottom", "var(--spacing)"]]], [".pb-1\\.5", null, 4, [["padding-bottom", "calc(var(--spacing) * 1.5)"]]], [".pb-2", null, 4, [["padding-bottom", "calc(var(--spacing) * 2)"]]], [".pb-3", null, 4, [["padding-bottom", "calc(var(--spacing) * 3)"]]], [".pb-4", null, 4, [["padding-bottom", "calc(var(--spacing) * 4)"]]], [".pb-8", null, 4, [["padding-bottom", "calc(var(--spacing) * 8)"]]], [".pb-\\[0\\.3rem\\]", null, 4, [["padding-bottom", ".3rem"]]], [".pb-\\[0\\.4rem\\]", null, 4, [["padding-bottom", ".4rem"]]], [".pb-\\[0\\.25rem\\]", null, 4, [["padding-bottom", ".25rem"]]], [".pb-\\[0\\.55rem\\]", null, 4, [["padding-bottom", ".55rem"]]], [".pb-\\[1\\.4rem\\]", null, 4, [["padding-bottom", "1.4rem"]]], [".pb-\\[calc\\(1\\.5rem\\+env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "calc(1.5rem + env(safe-area-inset-bottom))"]]], [".pb-\\[calc\\(1rem\\+env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "calc(1rem + env(safe-area-inset-bottom))"]]], [".pb-\\[env\\(safe-area-inset-bottom\\)\\]", null, 4, [["padding-bottom", "env(safe-area-inset-bottom)"]]], [".pb-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "max(.5rem, env(safe-area-inset-bottom))"]]], [".pl-1", null, 4, [["padding-left", "var(--spacing)"]]], [".pl-2", null, 4, [["padding-left", "calc(var(--spacing) * 2)"]]], [".pl-3", null, 4, [["padding-left", "calc(var(--spacing) * 3)"]]], [".pl-4", null, 4, [["padding-left", "calc(var(--spacing) * 4)"]]], [".pl-5", null, 4, [["padding-left", "calc(var(--spacing) * 5)"]]], [".pl-6", null, 4, [["padding-left", "calc(var(--spacing) * 6)"]]], [".pl-\\[0\\.45rem\\]", null, 4, [["padding-left", ".45rem"]]], [".pl-\\[0\\.75rem\\]", null, 4, [["padding-left", ".75rem"]]], [".pl-\\[0\\.85rem\\]", null, 4, [["padding-left", ".85rem"]]], [".pl-\\[1\\.2rem\\]", null, 4, [["padding-left", "1.2rem"]]], [".pl-\\[1\\.55rem\\]", null, 4, [["padding-left", "1.55rem"]]], [".pl-\\[1\\.075rem\\]", null, 4, [["padding-left", "1.075rem"]]], [".pl-\\[1\\.525rem\\]", null, 4, [["padding-left", "1.525rem"]]], [".pl-\\[1\\.875rem\\]", null, 4, [["padding-left", "1.875rem"]]], [".pl-\\[85px\\]", null, 4, [["padding-left", "85px"]]], [".pl-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["padding-left", "max(.5rem, env(safe-area-inset-left))"]]], [".pl-\\[max\\(0\\.25rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["padding-left", "max(.25rem, env(safe-area-inset-left))"]]], [".text-center", null, 4, [["text-align", "center"]]], [".text-left", null, 4, [["text-align", "left"]]], [".text-right", null, 4, [["text-align", "right"]]], [".\\[font-family\\:inherit\\]", null, 4, [["font-family", "inherit"]]], [".\\[font-family\\:ui-monospace\\,SFMono-Regular\\,Menlo\\,monospace\\]", null, 4, [["font-family", "ui-monospace, SFMono-Regular, Menlo, monospace"]]], [".\\[font-family\\:var\\(--font-mono\\)\\], .font-mono", null, 4, [["font-family", "var(--font-mono)"]]], [".text-sm", null, 4, [["font-size", "var(--text-sm)"], ["line-height", "var(--tw-leading, var(--text-sm--line-height))"]]], [".text-xs", null, 4, [["font-size", "var(--text-xs)"], ["line-height", "var(--tw-leading, var(--text-xs--line-height))"]]], [".\\[font-size\\:inherit\\]", null, 4, [["font-size", "inherit"]]], [".text-\\[0\\.6rem\\]", null, 4, [["font-size", ".6rem"]]], [".text-\\[0\\.7rem\\]", null, 4, [["font-size", ".7rem"]]], [".text-\\[0\\.8em\\]", null, 4, [["font-size", ".8em"]]], [".text-\\[0\\.8rem\\]", null, 4, [["font-size", ".8rem"]]], [".text-\\[0\\.9em\\]", null, 4, [["font-size", ".9em"]]], [".text-\\[0\\.9rem\\]", null, 4, [["font-size", ".9rem"]]], [".text-\\[0\\.54rem\\]", null, 4, [["font-size", ".54rem"]]], [".text-\\[0\\.58rem\\]", null, 4, [["font-size", ".58rem"]]], [".text-\\[0\\.62rem\\]", null, 4, [["font-size", ".62rem"]]], [".text-\\[0\\.63rem\\]", null, 4, [["font-size", ".63rem"]]], [".text-\\[0\\.64rem\\]", null, 4, [["font-size", ".64rem"]]], [".text-\\[0\\.65rem\\]", null, 4, [["font-size", ".65rem"]]], [".text-\\[0\\.66rem\\]", null, 4, [["font-size", ".66rem"]]], [".text-\\[0\\.66rem\\]\\!", null, 4, [["font-size", ".66rem", 1]]], [".text-\\[0\\.68rem\\]", null, 4, [["font-size", ".68rem"]]], [".text-\\[0\\.72rem\\]", null, 4, [["font-size", ".72rem"]]], [".text-\\[0\\.74rem\\]", null, 4, [["font-size", ".74rem"]]], [".text-\\[0\\.75rem\\]", null, 4, [["font-size", ".75rem"]]], [".text-\\[0\\.76rem\\]", null, 4, [["font-size", ".76rem"]]], [".text-\\[0\\.77rem\\]", null, 4, [["font-size", ".77rem"]]], [".text-\\[0\\.78rem\\]", null, 4, [["font-size", ".78rem"]]], [".text-\\[0\\.82rem\\]", null, 4, [["font-size", ".82rem"]]], [".text-\\[0\\.83rem\\]", null, 4, [["font-size", ".83rem"]]], [".text-\\[0\\.85rem\\]", null, 4, [["font-size", ".85rem"]]], [".text-\\[0\\.88rem\\]", null, 4, [["font-size", ".88rem"]]], [".text-\\[0\\.92em\\]", null, 4, [["font-size", ".92em"]]], [".text-\\[0\\.95rem\\]", null, 4, [["font-size", ".95rem"]]], [".text-\\[0\\.875rem\\]", null, 4, [["font-size", ".875rem"]]], [".text-\\[1\\.1rem\\]", null, 4, [["font-size", "1.1rem"]]], [".text-\\[1\\.4em\\]", null, 4, [["font-size", "1.4em"]]], [".text-\\[1\\.6rem\\]", null, 4, [["font-size", "1.6rem"]]], [".text-\\[1\\.15rem\\]", null, 4, [["font-size", "1.15rem"]]], [".text-\\[1rem\\]", null, 4, [["font-size", "1rem"]]], [".text-\\[2\\.4rem\\]", null, 4, [["font-size", "2.4rem"]]], [".text-\\[9px\\]", null, 4, [["font-size", "9px"]]], [".text-\\[10px\\]", null, 4, [["font-size", "10px"]]], [".text-\\[11px\\]", null, 4, [["font-size", "11px"]]], [".text-\\[12\\.5px\\]", null, 4, [["font-size", "12.5px"]]], [".text-\\[12px\\]", null, 4, [["font-size", "12px"]]], [".text-\\[13px\\]", null, 4, [["font-size", "13px"]]], [".text-\\[14px\\]", null, 4, [["font-size", "14px"]]], [".text-\\[calc\\(0\\.95rem\\*var\\(--chat-font-scale\\,1\\)\\)\\]", null, 4, [["font-size", "calc(.95rem * var(--chat-font-scale, 1))"]]], [".text-\\[length\\:calc\\(13px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["font-size", "calc(13px * var(--zoom, 1))"]]], [".leading-4", null, 4, [["--tw-leading", "calc(var(--spacing) * 4)"], ["line-height", "calc(var(--spacing) * 4)"]]], [".leading-\\[1\\.1\\]", null, 4, [["--tw-leading", "1.1"], ["line-height", "1.1"]]], [".leading-\\[1\\.2\\]", null, 4, [["--tw-leading", "1.2"], ["line-height", "1.2"]]], [".leading-\\[1\\.3\\]", null, 4, [["--tw-leading", "1.3"], ["line-height", "1.3"]]], [".leading-\\[1\\.4\\]", null, 4, [["--tw-leading", "1.4"], ["line-height", "1.4"]]], [".leading-\\[1\\.5\\]", null, 4, [["--tw-leading", "1.5"], ["line-height", "1.5"]]], [".leading-\\[1\\.6\\]", null, 4, [["--tw-leading", "1.6"], ["line-height", "1.6"]]], [".leading-\\[1\\.45\\]", null, 4, [["--tw-leading", "1.45"], ["line-height", "1.45"]]], [".leading-\\[18px\\]", null, 4, [["--tw-leading", "18px"], ["line-height", "18px"]]], [".leading-none", null, 4, [["--tw-leading", "1"], ["line-height", "1"]]], [".leading-relaxed", null, 4, [["--tw-leading", "var(--leading-relaxed)"], ["line-height", "var(--leading-relaxed)"]]], [".leading-tight", null, 4, [["--tw-leading", "var(--leading-tight)"], ["line-height", "var(--leading-tight)"]]], [".\\[line-height\\:inherit\\]", null, 4, [["line-height", "inherit"]]], [".font-bold", null, 4, [["--tw-font-weight", "var(--font-weight-bold)"], ["font-weight", "var(--font-weight-bold)"]]], [".font-medium", null, 4, [["--tw-font-weight", "var(--font-weight-medium)"], ["font-weight", "var(--font-weight-medium)"]]], [".font-normal", null, 4, [["--tw-font-weight", "var(--font-weight-normal)"], ["font-weight", "var(--font-weight-normal)"]]], [".font-semibold", null, 4, [["--tw-font-weight", "var(--font-weight-semibold)"], ["font-weight", "var(--font-weight-semibold)"]]], [".\\[font-weight\\:inherit\\]", null, 4, [["font-weight", "inherit"]]], [".tracking-\\[-0\\.02em\\]", null, 4, [["--tw-tracking", "-.02em"], ["letter-spacing", "-.02em"]]], [".tracking-\\[0\\.03em\\]", null, 4, [["--tw-tracking", ".03em"], ["letter-spacing", ".03em"]]], [".tracking-\\[0\\.04em\\]", null, 4, [["--tw-tracking", ".04em"], ["letter-spacing", ".04em"]]], [".tracking-\\[0\\.06em\\]", null, 4, [["--tw-tracking", ".06em"], ["letter-spacing", ".06em"]]], [".tracking-\\[0\\.08em\\]", null, 4, [["--tw-tracking", ".08em"], ["letter-spacing", ".08em"]]], [".tracking-\\[0\\.09em\\]", null, 4, [["--tw-tracking", ".09em"], ["letter-spacing", ".09em"]]], [".tracking-\\[0\\.22em\\]", null, 4, [["--tw-tracking", ".22em"], ["letter-spacing", ".22em"]]], [".tracking-wide", null, 4, [["--tw-tracking", "var(--tracking-wide)"], ["letter-spacing", "var(--tracking-wide)"]]], [".\\[overflow-wrap\\:anywhere\\]", null, 4, [["overflow-wrap", "anywhere"]]], [".break-words", null, 4, [["overflow-wrap", "break-word"]]], [".\\[word-break\\:break-word\\]", null, 4, [["word-break", "break-word"]]], [".text-ellipsis", null, 4, [["text-overflow", "ellipsis"]]], [".whitespace-normal", null, 4, [["white-space", "normal"]]], [".whitespace-nowrap", null, 4, [["white-space", "nowrap"]]], [".whitespace-pre", null, 4, [["white-space", "pre"]]], [".whitespace-pre-wrap", null, 4, [["white-space", "pre-wrap"]]], [".\\[tab-size\\:2\\]", null, 4, [["tab-size", "2"]]], [".text-\\[color\\:var\\(--git-muted\\)\\]", null, 4, [["color", "var(--git-muted)"]]], [".text-\\[var\\(--subtext-0\\)\\]", null, 4, [["color", "var(--subtext-0)"]]], [".text-\\[var\\(--text\\)\\]", null, 4, [["color", "var(--text)"]]], [".text-accent", null, 4, [["color", "var(--accent)"]]], [".text-blue", null, 4, [["color", "var(--blue)"]]], [".text-current", null, 4, [["color", "currentColor"]]], [".text-fg", null, 4, [["color", "var(--text)"]]], [".text-green", null, 4, [["color", "var(--green)"]]], [".text-inherit", null, 4, [["color", "inherit"]]], [".text-mauve", null, 4, [["color", "var(--mauve)"]]], [".text-overlay-0", null, 4, [["color", "var(--overlay-0)"]]], [".text-overlay-1", null, 4, [["color", "var(--overlay-1)"]]], [".text-panel-bg", null, 4, [["color", "var(--panel-bg)"]]], [".text-peach", null, 4, [["color", "var(--peach)"]]], [".text-red", null, 4, [["color", "var(--red)"]]], [".text-red\\!", null, 4, [["color", "var(--red)", 1]]], [".text-subtext-0", null, 4, [["color", "var(--subtext-0)"]]], [".text-yellow", null, 4, [["color", "var(--yellow)"]]], [".capitalize", null, 4, [["text-transform", "capitalize"]]], [".uppercase", null, 4, [["text-transform", "uppercase"]]], [".italic", null, 4, [["font-style", "italic"]]], [".not-italic", null, 4, [["font-style", "normal"]]], [".tabular-nums", null, 4, [["--tw-numeric-spacing", "tabular-nums"], ["font-variant-numeric", "var(--tw-ordinal, ) var(--tw-slashed-zero, ) var(--tw-numeric-figure, ) var(--tw-numeric-spacing, ) var(--tw-numeric-fraction, )"]]], [".\\[font-variant-numeric\\:tabular-nums\\]", null, 4, [["font-variant-numeric", "tabular-nums"]]], [".line-through", null, 4, [["text-decoration-line", "line-through"]]], [".no-underline", null, 4, [["text-decoration-line", "none"]]], [".underline", null, 4, [["text-decoration-line", "underline"]]], [".underline-offset-2", null, 4, [["text-underline-offset", "2px"]]], [".opacity-0", null, 4, [["opacity", "0"]]], [".opacity-40", null, 4, [["opacity", ".4"]]], [".opacity-60", null, 4, [["opacity", ".6"]]], [".opacity-70", null, 4, [["opacity", ".7"]]], [".opacity-75", null, 4, [["opacity", ".75"]]], [".opacity-80", null, 4, [["opacity", ".8"]]], [".opacity-100", null, 4, [["opacity", "1"]]], [".opacity-\\[0\\.72\\]", null, 4, [["opacity", ".72"]]], [".shadow", null, 4, [["--tw-shadow", "0 1px 3px 0 var(--tw-shadow-color, #0000001a), 0 1px 2px -1px var(--tw-shadow-color, #0000001a)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_1px_4px_rgba\\(0\\,0\\,0\\,0\\.4\\)\\]", null, 4, [["--tw-shadow", "0 1px 4px var(--tw-shadow-color, #0006)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_2px_8px_rgba\\(0\\,0\\,0\\,0\\.4\\)\\]", null, 4, [["--tw-shadow", "0 2px 8px var(--tw-shadow-color, #0006)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_2px_8px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 2px 8px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_6px_20px_rgba\\(0\\,0\\,0\\,0\\.3\\)\\]", null, 4, [["--tw-shadow", "0 6px 20px var(--tw-shadow-color, #0000004d)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_24px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 8px 24px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_24px_rgba\\(0\\,0\\,0\\,0\\.45\\)\\]", null, 4, [["--tw-shadow", "0 8px 24px var(--tw-shadow-color, #00000073)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_32px_rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["--tw-shadow", "0 8px 32px var(--tw-shadow-color, #00000080)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_32px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 8px 32px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_12px_32px_rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["--tw-shadow", "0 12px 32px var(--tw-shadow-color, #00000080)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_16px_48px_rgba\\(0\\,0\\,0\\,0\\.55\\)\\]", null, 4, [["--tw-shadow", "0 16px 48px var(--tw-shadow-color, #0000008c)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[inset_0_0_24px_var\\(--accent\\)\\]", null, 4, [["--tw-shadow", "inset 0 0 24px var(--tw-shadow-color, var(--accent))"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-lg", null, 4, [["--tw-shadow", "0 10px 15px -3px var(--tw-shadow-color, #0000001a), 0 4px 6px -4px var(--tw-shadow-color, #0000001a)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".ring", null, 4, [["--tw-ring-shadow", "var(--tw-ring-inset, ) 0 0 0 calc(1px + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".\\[box-shadow\\:0_1px_2px_rgba\\(0\\,0\\,0\\,0\\.3\\)\\]", null, 4, [["box-shadow", "0 1px 2px #0000004d"]]], [".\\[box-shadow\\:0_4px_14px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["box-shadow", "0 4px 14px #00000059"]]], [".\\[box-shadow\\:none\\]", null, 4, [["box-shadow", "none"]]], [".\\[outline\\:none\\]", null, 4, [["outline", "none"]]], [".outline, .outline-1", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".outline-2", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "2px"]]], [".outline-accent", null, 4, [["outline-color", "var(--accent)"]]], [".blur", null, 4, [["--tw-blur", "blur(8px)"], ["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".\\!filter", null, 4, [["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )", 1]]], [".\\[filter\\:drop-shadow\\(0_6px_10px_rgba\\(0\\,0\\,0\\,0\\.45\\)\\)\\]", null, 4, [["filter", "drop-shadow(0 6px 10px #00000073)"]]], [".filter", null, 4, [["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".backdrop-blur-xl", null, 4, [["--tw-backdrop-blur", "blur(var(--blur-xl))"], ["-webkit-backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"], ["backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"]]], [".backdrop-saturate-150", null, 4, [["--tw-backdrop-saturate", "saturate(150%)"], ["-webkit-backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"], ["backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"]]], [".transition", null, 4, [["transition-property", "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from, --tw-gradient-via, --tw-gradient-to, opacity, box-shadow, transform, translate, scale, rotate, filter, -webkit-backdrop-filter, backdrop-filter, display, content-visibility, overlay, pointer-events"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".transition-\\[left\\,top\\,width\\,height\\]", null, 4, [["transition-property", "left, top, width, height"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".transition-opacity", null, 4, [["transition-property", "opacity"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".duration-150", null, 4, [["--tw-duration", ".15s"], ["transition-duration", ".15s"]]], [".ease-out", null, 4, [["--tw-ease", "var(--ease-out)"], ["transition-timing-function", "var(--ease-out)"]]], [".outline-none", null, 4, [["--tw-outline-style", "none"], ["outline-style", "none"]]], [".outline-solid", null, 4, [["--tw-outline-style", "solid"], ["outline-style", "solid"]]], [".select-none", null, 4, [["-webkit-user-select", "none"], ["user-select", "none"]]], [".select-text", null, 4, [["-webkit-user-select", "text"], ["user-select", "text"]]], [".\\[--panel-bg\\:var\\(--surface-dim\\)\\]", null, 4, [["--panel-bg", "var(--surface-dim)"]]], [".\\[--picker-bg\\:var\\(--surface-0\\)\\]", null, 4, [["--picker-bg", "var(--surface-0)"]]], [".\\[--radius\\:var\\(--radius-pane\\)\\]", null, 4, [["--radius", "var(--radius-pane)"]]], [".\\[--workspace-tools-bg\\:transparent\\]", null, 4, [["--workspace-tools-bg", "transparent"]]], [".\\[-webkit-box-orient\\:vertical\\]", null, 4, [["-webkit-box-orient", "vertical"]]], [".\\[-webkit-line-clamp\\:3\\]", null, 4, [["-webkit-line-clamp", "3"]]], [".\\[-webkit-touch-callout\\:none\\]", null, 4, [["-webkit-touch-callout", "none"]]], [".\\[background\\:none\\]", null, 4, [["background", "none"]]], [".\\[border-bottom\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-bottom", "1px solid var(--git-border)"]]], [".\\[border-right\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-right", "1px solid var(--git-border)"]]], [".\\[border-top\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-top", "1px solid var(--git-border)"]]], [".\\[border\\:0\\]", null, 4, [["border", "0"]]], [".\\[border\\:none\\]", null, 4, [["border", "none"]]], [".\\[font\\:1\\.15rem\\/1_var\\(--font-mono\\)\\]", null, 4, [["font", "1.15rem/1 var(--font-mono)"]]], [".\\[font\\:1rem\\/1\\.2_var\\(--font-mono\\)\\]", null, 4, [["font", "1rem/1.2 var(--font-mono)"]]], [".\\[font\\:inherit\\]", null, 4, [["font", "inherit"]]], [".\\[transition\\:background_0\\.1s_ease\\]", null, 4, [["transition", "background .1s"]]], [".\\[transition\\:background_0\\.12s_ease\\]", null, 4, [["transition", "background .12s"]]], [".\\[transition\\:background_0\\.15s_ease\\]", null, 4, [["transition", "background .15s"]]], [".\\[transition\\:color_0\\.1s_ease\\,background_0\\.1s_ease\\]", null, 4, [["transition", "color .1s, background .1s"]]], [".\\[transition\\:color_0\\.12s_ease\\,background_0\\.12s_ease\\]", null, 4, [["transition", "color .12s, background .12s"]]], [".\\[transition\\:color_0\\.15s_ease\\]", null, 4, [["transition", "color .15s"]]], [".\\[transition\\:opacity_0\\.12s_ease\\]", null, 4, [["transition", "opacity .12s"]]], [".\\[transition\\:transform_0\\.15s_ease\\,background_0\\.15s_ease\\]", null, 4, [["transition", "transform .15s, background .15s"]]], [".not-has-\\[\\[data-setting-row\\]\\]\\:hidden:not(:has([data-setting-row]))", null, 4, [["display", "none"]]], [".group-focus-within\\:flex:is(:where(.group):focus-within *)", null, 4, [["display", "flex"]]], [".group-focus-within\\/act\\:opacity-100:is(:where(.group\\/act):focus-within *), .group-focus-within\\/ph\\:opacity-100:is(:where(.group\\/ph):focus-within *)", null, 4, [["opacity", "1"]]], [".group-focus-within\\/row\\:opacity-0:is(:where(.group\\/row):focus-within *)", null, 4, [["opacity", "0"]]], [".group-focus-within\\/row\\:opacity-100:is(:where(.group\\/row):focus-within *)", null, 4, [["opacity", "1"]]], [".group-hover\\:flex:is(:where(.group):hover *)", null, 4, [["display", "flex"]]], [".group-hover\\:opacity-100:is(:where(.group):hover *), .group-hover\\/act\\:opacity-100:is(:where(.group\\/act):hover *), .group-hover\\/frow\\:opacity-100:is(:where(.group\\/frow):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/line\\:opacity-90:is(:where(.group\\/line):hover *)", null, 4, [["opacity", ".9"]]], [".group-hover\\/oh\\:opacity-100:is(:where(.group\\/oh):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/ph\\:text-fg:is(:where(.group\\/ph):hover *)", null, 4, [["color", "var(--text)"]]], [".group-hover\\/ph\\:opacity-100:is(:where(.group\\/ph):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/row\\:text-fg:is(:where(.group\\/row):hover *)", null, 4, [["color", "var(--text)"]]], [".group-hover\\/row\\:opacity-0:is(:where(.group\\/row):hover *)", null, 4, [["opacity", "0"]]], [".group-hover\\/row\\:opacity-100:is(:where(.group\\/row):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/submenu\\:block:is(:where(.group\\/submenu):hover *)", null, 4, [["display", "block"]]], [".group-hover\\/tab\\:opacity-0:is(:where(.group\\/tab):hover *)", null, 4, [["opacity", "0"]]], [".group-hover\\/tab\\:opacity-100:is(:where(.group\\/tab):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/ws\\:text-fg:is(:where(.group\\/ws):hover *)", null, 4, [["color", "var(--text)"]]], [".group-focus\\/tree\\:ring-1:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-shadow", "var(--tw-ring-inset, ) 0 0 0 calc(1px + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".group-focus\\/tree\\:ring-overlay-1:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-color", "var(--overlay-1)"]]], [".group-focus\\/tree\\:ring-inset:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-inset", "inset"]]], ['.group-aria-checked\\:\\[transform\\:translateX\\(1\\.1rem\\)\\]:is(:where(.group)[aria-checked="true"] *)', null, 4, [["transform", "translateX(1.1rem)"]]], ['.group-aria-checked\\:border-accent:is(:where(.group)[aria-checked="true"] *)', null, 4, [["border-color", "var(--accent)"]]], ['.group-aria-checked\\:bg-accent:is(:where(.group)[aria-checked="true"] *)', null, 4, [["background-color", "var(--accent)"]]], ['.group-aria-checked\\:bg-panel-bg:is(:where(.group)[aria-checked="true"] *)', null, 4, [["background-color", "var(--panel-bg)"]]], ['.group-aria-checked\\:text-accent:is(:where(.group)[aria-checked="true"] *), .group-aria-\\[checked\\=false\\]\\:text-accent:is(:where(.group)[aria-checked="false"] *)', null, 4, [["color", "var(--accent)"]]], [".placeholder\\:text-subtext-0::placeholder", null, 4, [["color", "var(--subtext-0)"]]], [".before\\:absolute:before", null, 4, [["content", "var(--tw-content)"], ["position", "absolute"]]], [".before\\:top-\\[calc\\(0\\.15rem-1px\\)\\]:before", null, 4, [["content", "var(--tw-content)"], ["top", "calc(.15rem - 1px)"]]], [".before\\:left-\\[calc\\(0\\.15rem-1px\\)\\]:before", null, 4, [["content", "var(--tw-content)"], ["left", "calc(.15rem - 1px)"]]], [".before\\:h-\\[0\\.95rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["height", ".95rem"]]], [".before\\:w-\\[0\\.95rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["width", ".95rem"]]], [".before\\:rounded-full:before", null, 4, [["content", "var(--tw-content)"], ["border-radius", "3.40282e38px"]]], [".before\\:bg-fg:before", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--text)"]]], [".before\\:content-\\[\\'\\'\\]:before", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".before\\:\\[transition\\:transform_0\\.12s_ease\\]:before", null, 4, [["content", "var(--tw-content)"], ["transition", "transform .12s"]]], [".after\\:absolute:after", null, 4, [["content", "var(--tw-content)"], ["position", "absolute"]]], [".after\\:inset-0:after", null, 4, [["content", "var(--tw-content)"], ["inset", "0"]]], [".after\\:inset-x-0:after", null, 4, [["content", "var(--tw-content)"], ["inset-inline", "0"]]], [".after\\:-inset-y-2:after", null, 4, [["content", "var(--tw-content)"], ["inset-block", "calc(var(--spacing) * -2)"]]], [".after\\:m-auto:after", null, 4, [["content", "var(--tw-content)"], ["margin", "auto"]]], [".after\\:h-8:after", null, 4, [["content", "var(--tw-content)"], ["height", "calc(var(--spacing) * 8)"]]], [".after\\:h-12:after", null, 4, [["content", "var(--tw-content)"], ["height", "calc(var(--spacing) * 12)"]]], [".after\\:h-\\[3px\\]:after", null, 4, [["content", "var(--tw-content)"], ["height", "3px"]]], [".after\\:w-8:after", null, 4, [["content", "var(--tw-content)"], ["width", "calc(var(--spacing) * 8)"]]], [".after\\:w-\\[3px\\]:after", null, 4, [["content", "var(--tw-content)"], ["width", "3px"]]], [".after\\:rounded-full:after", null, 4, [["content", "var(--tw-content)"], ["border-radius", "3.40282e38px"]]], [".after\\:bg-transparent:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "#0000"]]], [".after\\:content-\\[\\'\\'\\]:after", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".last\\:border-b-0:last-child", null, 4, [["border-bottom-style", "var(--tw-border-style)"], ["border-bottom-width", "0"]]], [".checked\\:border-accent:checked", null, 4, [["border-color", "var(--accent)"]]], [".checked\\:bg-accent:checked", null, 4, [["background-color", "var(--accent)"]]], [".checked\\:before\\:translate-x-\\[1rem\\]:checked:before", null, 4, [["content", "var(--tw-content)"], ["--tw-translate-x", "1rem"], ["translate", "var(--tw-translate-x) var(--tw-translate-y)"]]], [".checked\\:before\\:bg-panel-bg:checked:before", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--panel-bg)"]]], [".focus-within\\:bg-surface-1:focus-within", null, 4, [["background-color", "var(--surface-1)"]]], [".focus-within\\:outline:focus-within, .focus-within\\:outline-1:focus-within", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus-within\\:outline-fg:focus-within", null, 4, [["outline-color", "var(--text)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 12%,transparent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 15%,transparent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]:hover", null, 4, [["background-color", "var(--text)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--text) 10%,var(--panel-bg))"]]], [".hover\\:bg-\\[var\\(--surface-0\\)\\]:hover", null, 4, [["background-color", "var(--surface-0)"]]], [".hover\\:bg-accent:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-overlay-0:hover", null, 4, [["background-color", "var(--overlay-0)"]]], [".hover\\:bg-panel-bg:hover", null, 4, [["background-color", "var(--panel-bg)"]]], [".hover\\:bg-surface-0:hover", null, 4, [["background-color", "var(--surface-0)"]]], [".hover\\:bg-surface-1:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".hover\\:bg-transparent:hover", null, 4, [["background-color", "#0000"]]], [".hover\\:text-accent:hover", null, 4, [["color", "var(--accent)"]]], [".hover\\:text-fg:hover", null, 4, [["color", "var(--text)"]]], [".hover\\:text-inherit:hover", null, 4, [["color", "inherit"]]], [".hover\\:text-overlay-0:hover", null, 4, [["color", "var(--overlay-0)"]]], [".hover\\:text-panel-bg:hover", null, 4, [["color", "var(--panel-bg)"]]], [".hover\\:text-red:hover", null, 4, [["color", "var(--red)"]]], [".hover\\:text-subtext-0:hover", null, 4, [["color", "var(--subtext-0)"]]], [".hover\\:text-yellow:hover", null, 4, [["color", "var(--yellow)"]]], [".hover\\:underline:hover", null, 4, [["text-decoration-line", "underline"]]], [".hover\\:opacity-60:hover", null, 4, [["opacity", ".6"]]], [".hover\\:opacity-100\\!:hover", null, 4, [["opacity", "1", 1]]], [".hover\\:opacity-\\[0\\.85\\]:hover", null, 4, [["opacity", ".85"]]], [".hover\\:brightness-110:hover", null, 4, [["--tw-brightness", "brightness(110%)"], ["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".hover\\:\\[filter\\:brightness\\(1\\.08\\)\\]:hover", null, 4, [["filter", "brightness(1.08)"]]], [".hover\\:after\\:bg-overlay-1:hover:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--overlay-1)"]]], [".focus\\:\\[outline\\:1px_solid_var\\(--accent\\)\\]:focus", null, 4, [["outline", "1px solid var(--accent)"]]], [".focus\\:outline:focus, .focus\\:outline-1:focus", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus\\:outline-fg:focus", null, 4, [["outline-color", "var(--text)"]]], [".focus\\:outline-none:focus", null, 4, [["--tw-outline-style", "none"], ["outline-style", "none"]]], [".focus-visible\\:bg-accent:focus-visible", null, 4, [["background-color", "var(--accent)"]]], [".focus-visible\\:bg-surface-0:focus-visible", null, 4, [["background-color", "var(--surface-0)"]]], [".focus-visible\\:bg-surface-1:focus-visible", null, 4, [["background-color", "var(--surface-1)"]]], [".focus-visible\\:text-accent:focus-visible", null, 4, [["color", "var(--accent)"]]], [".focus-visible\\:text-fg:focus-visible", null, 4, [["color", "var(--text)"]]], [".focus-visible\\:text-panel-bg:focus-visible", null, 4, [["color", "var(--panel-bg)"]]], [".focus-visible\\:text-red:focus-visible", null, 4, [["color", "var(--red)"]]], [".focus-visible\\:text-yellow:focus-visible", null, 4, [["color", "var(--yellow)"]]], [".focus-visible\\:underline:focus-visible", null, 4, [["text-decoration-line", "underline"]]], [".focus-visible\\:opacity-100:focus-visible", null, 4, [["opacity", "1"]]], [".focus-visible\\:\\[outline\\:1px_solid_var\\(--accent\\)\\]:focus-visible", null, 4, [["outline", "1px solid var(--accent)"]]], [".focus-visible\\:\\[outline\\:1px_solid_var\\(--overlay-1\\)\\]:focus-visible", null, 4, [["outline", "1px solid var(--overlay-1)"]]], [".focus-visible\\:\\[outline\\:2px_solid_var\\(--accent\\)\\]:focus-visible", null, 4, [["outline", "2px solid var(--accent)"]]], [".focus-visible\\:outline:focus-visible, .focus-visible\\:outline-1:focus-visible", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus-visible\\:\\[outline-offset\\:-1px\\]:focus-visible", null, 4, [["outline-offset", "-1px"]]], [".focus-visible\\:\\[outline-offset\\:-2px\\]:focus-visible", null, 4, [["outline-offset", "-2px"]]], [".focus-visible\\:\\[outline-offset\\:2px\\]:focus-visible", null, 4, [["outline-offset", "2px"]]], [".focus-visible\\:outline-offset-1:focus-visible", null, 4, [["outline-offset", "1px"]]], [".focus-visible\\:outline-fg:focus-visible", null, 4, [["outline-color", "var(--text)"]]], [".focus-visible\\:after\\:bg-accent:focus-visible:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--accent)"]]], [".active\\:cursor-grabbing:active", null, 4, [["cursor", "grabbing"]]], [".active\\:bg-surface-1:active", null, 4, [["background-color", "var(--surface-1)"]]], [".active\\:text-fg:active", null, 4, [["color", "var(--text)"]]], [".active\\:after\\:bg-accent:active:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--accent)"]]], [".enabled\\:hover\\:bg-surface-1:enabled:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".enabled\\:hover\\:text-fg:enabled:hover", null, 4, [["color", "var(--text)"]]], [".disabled\\:cursor-default:disabled", null, 4, [["cursor", "default"]]], [".disabled\\:cursor-not-allowed:disabled", null, 4, [["cursor", "not-allowed"]]], [".disabled\\:cursor-not-allowed\\!:disabled", null, 4, [["cursor", "not-allowed", 1]]], [".disabled\\:cursor-wait:disabled", null, 4, [["cursor", "wait"]]], [".disabled\\:bg-transparent:disabled", null, 4, [["background-color", "#0000"]]], [".disabled\\:text-fg:disabled", null, 4, [["color", "var(--text)"]]], [".disabled\\:opacity-40:disabled", null, 4, [["opacity", ".4"]]], [".disabled\\:opacity-50:disabled", null, 4, [["opacity", ".5"]]], [".disabled\\:opacity-60:disabled", null, 4, [["opacity", ".6"]]], [".disabled\\:opacity-\\[0\\.45\\]:disabled", null, 4, [["opacity", ".45"]]], [".disabled\\:opacity-\\[0\\.55\\]:disabled", null, 4, [["opacity", ".55"]]], [":where(.app--mac-desktop) .in-\\[\\.app--mac-desktop\\]\\:pl-\\[84px\\]", null, 4, [["padding-left", "84px"]]], [".has-\\[\\:checked\\]\\:bg-surface-0:has(:checked)", null, 4, [["background-color", "var(--surface-0)"]]], [".has-\\[\\:checked\\]\\:text-fg:has(:checked)", null, 4, [["color", "var(--text)"]]], [".has-\\[\\:focus-visible\\]\\:bg-surface-0:has(:focus-visible)", null, 4, [["background-color", "var(--surface-0)"]]], ['.aria-disabled\\:cursor-not-allowed[aria-disabled="true"]', null, 4, [["cursor", "not-allowed"]]], ['.aria-disabled\\:opacity-40[aria-disabled="true"]', null, 4, [["opacity", ".4"]]], ['.aria-expanded\\:bg-surface-1[aria-expanded="true"]', null, 4, [["background-color", "var(--surface-1)"]]], ['.aria-expanded\\:opacity-100[aria-expanded="true"]', null, 4, [["opacity", "1"]]], [".motion-reduce\\:animate-none", ["(prefers-reduced-motion: reduce)"], 4, [["animation", "none"]]], [".max-\\[900px\\]\\:hidden", ["not all and (min-width: 900px)"], 4, [["display", "none"]]], [".max-\\[700px\\]\\:static", ["not all and (min-width: 700px)"], 4, [["position", "static"]]], [".max-\\[700px\\]\\:hidden", ["not all and (min-width: 700px)"], 4, [["display", "none"]]], [".max-\\[700px\\]\\:size-11", ["not all and (min-width: 700px)"], 4, [["width", "calc(var(--spacing) * 11)"], ["height", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:h-9", ["not all and (min-width: 700px)"], 4, [["height", "calc(var(--spacing) * 9)"]]], [".max-\\[700px\\]\\:h-12", ["not all and (min-width: 700px)"], 4, [["height", "calc(var(--spacing) * 12)"]]], [".max-\\[700px\\]\\:min-h-11", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:w-24", ["not all and (min-width: 700px)"], 4, [["width", "calc(var(--spacing) * 24)"]]], [".max-\\[700px\\]\\:min-w-11", ["not all and (min-width: 700px)"], 4, [["min-width", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:flex-1", ["not all and (min-width: 700px)"], 4, [["flex", "1"]]], [".max-\\[700px\\]\\:flex-\\[1_1_6rem\\]", ["not all and (min-width: 700px)"], 4, [["flex", "6rem"]]], [".max-\\[700px\\]\\:flex-\\[1_1_100\\%\\]", ["not all and (min-width: 700px)"], 4, [["flex", "100%"]]], [".max-\\[700px\\]\\:basis-56", ["not all and (min-width: 700px)"], 4, [["flex-basis", "calc(var(--spacing) * 56)"]]], [".max-\\[700px\\]\\:basis-full", ["not all and (min-width: 700px)"], 4, [["flex-basis", "100%"]]], [".max-\\[700px\\]\\:flex-wrap", ["not all and (min-width: 700px)"], 4, [["flex-wrap", "wrap"]]], [".max-\\[700px\\]\\:gap-y-2", ["not all and (min-width: 700px)"], 4, [["row-gap", "calc(var(--spacing) * 2)"]]], [".max-\\[700px\\]\\:bg-transparent", ["not all and (min-width: 700px)"], 4, [["background-color", "#0000"]]], [".min-\\[701px\\]\\:top-\\[10px\\]", ["(min-width: 701px)"], 4, [["top", "10px"]]], [".min-\\[701px\\]\\:left-auto", ["(min-width: 701px)"], 4, [["left", "auto"]]], [".min-\\[701px\\]\\:my-\\[3px\\]", ["(min-width: 701px)"], 4, [["margin-block", "3px"]]], [".min-\\[701px\\]\\:block", ["(min-width: 701px)"], 4, [["display", "block"]]], [".min-\\[701px\\]\\:hidden", ["(min-width: 701px)"], 4, [["display", "none"]]], [".min-\\[701px\\]\\:min-h-6", ["(min-width: 701px)"], 4, [["min-height", "calc(var(--spacing) * 6)"]]], [".min-\\[701px\\]\\:min-h-7", ["(min-width: 701px)"], 4, [["min-height", "calc(var(--spacing) * 7)"]]], [".min-\\[701px\\]\\:w-80", ["(min-width: 701px)"], 4, [["width", "calc(var(--spacing) * 80)"]]], [".min-\\[701px\\]\\:rounded-ui", ["(min-width: 701px)"], 4, [["border-radius", "var(--radius)"]]], [".min-\\[701px\\]\\:px-4", ["(min-width: 701px)"], 4, [["padding-inline", "calc(var(--spacing) * 4)"]]], [".min-\\[701px\\]\\:py-0", ["(min-width: 701px)"], 4, [["padding-block", "0"]]], [".min-\\[701px\\]\\:pr-\\[3px\\]", ["(min-width: 701px)"], 4, [["padding-right", "3px"]]], [".min-\\[701px\\]\\:pl-\\[11px\\]", ["(min-width: 701px)"], 4, [["padding-left", "11px"]]], [".min-\\[701px\\]\\:text-\\[12\\.5px\\]", ["(min-width: 701px)"], 4, [["font-size", "12.5px"]]], [".min-\\[701px\\]\\:text-\\[12px\\]", ["(min-width: 701px)"], 4, [["font-size", "12px"]]], [".min-\\[701px\\]\\:font-medium", ["(min-width: 701px)"], 4, [["--tw-font-weight", "var(--font-weight-medium)"], ["font-weight", "var(--font-weight-medium)"]]], [".min-\\[701px\\]\\:text-subtext-0", ["(min-width: 701px)"], 4, [["color", "var(--subtext-0)"]]], [".min-\\[900px\\]\\:inline", ["(min-width: 900px)"], 4, [["display", "inline"]]], [".\\@max-\\[600px\\]\\:h-\\[45\\%\\]", ["not (min-width: 600px)"], 4, [["height", "45%"]]], [".\\@max-\\[600px\\]\\:w-full", ["not (min-width: 600px)"], 4, [["width", "100%"]]], [".\\@max-\\[600px\\]\\:flex-col", ["not (min-width: 600px)"], 4, [["flex-direction", "column"]]], [".\\@max-\\[460px\\]\\:mx-1", ["not (min-width: 460px)"], 4, [["margin-inline", "var(--spacing)"]]], [".\\@max-\\[460px\\]\\:hidden", ["not (min-width: 460px)"], 4, [["display", "none"]]], [".\\@min-\\[461px\\]\\:flex", ["(min-width: 461px)"], 4, [["display", "flex"]]], [".pointer-coarse\\:opacity-100", ["(pointer: coarse)"], 4, [["opacity", "1"]]], [".max-\\[700px\\]\\:\\[\\&_button\\]\\:min-h-11 button", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".\\[\\&_pre\\]\\:m-\\[0\\.2rem_0_0\\.3rem_1\\.2rem\\] pre", null, 4, [["margin", ".2rem 0 .3rem 1.2rem"]]], [".\\[\\&_pre\\]\\:max-h-72 pre", null, 4, [["max-height", "calc(var(--spacing) * 72)"]]], [".\\[\\&_pre\\]\\:overflow-auto pre", null, 4, [["overflow", "auto"]]], [".\\[\\&_pre\\]\\:rounded-ui pre", null, 4, [["border-radius", "var(--radius)"]]], [".\\[\\&_pre\\]\\:bg-surface-0 pre", null, 4, [["background-color", "var(--surface-0)"]]], [".\\[\\&_pre\\]\\:p-2 pre", null, 4, [["padding", "calc(var(--spacing) * 2)"]]], [".\\[\\&_pre\\]\\:text-\\[0\\.78rem\\] pre", null, 4, [["font-size", ".78rem"]]], [".\\[\\&_pre\\]\\:\\[overflow-wrap\\:anywhere\\] pre", null, 4, [["overflow-wrap", "anywhere"]]], [".\\[\\&_pre\\]\\:whitespace-pre-wrap pre", null, 4, [["white-space", "pre-wrap"]]], [".\\[\\&_pre\\]\\:text-fg pre, .\\[\\&_strong\\]\\:text-fg strong", null, 4, [["color", "var(--text)"]]], [".\\[\\&_summary\\]\\:cursor-pointer summary", null, 4, [["cursor", "pointer"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:bg-surface-1:hover:not(:disabled)", null, 4, [["background-color", "var(--surface-1)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-accent:hover:not(:disabled)", null, 4, [["color", "var(--accent)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-fg:hover:not(:disabled)", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-red:hover:not(:disabled)", null, 4, [["color", "var(--red)"]]], [".\\[\\&\\:not\\(\\:has\\(\\[data-setting-row\\]\\)\\)\\>\\[data-none\\]\\]\\:block:not(:has([data-setting-row])) > [data-none]", null, 4, [["display", "block"]]], [".\\[\\&\\>\\*\\]\\:min-h-0 > *", null, 4, [["min-height", "0"]]], [".\\[\\&\\>\\*\\]\\:min-w-0 > *", null, 4, [["min-width", "0"]]], [".\\[\\&\\>\\*\\]\\:flex-1 > *", null, 4, [["flex", "1"]]], [".\\[\\&\\>\\*\\]\\:shrink-0 > *", null, 4, [["flex-shrink", "0"]]], [".\\[\\&\\>li\\]\\:text-\\[0\\.85rem\\] > li", null, 4, [["font-size", ".85rem"]]], [".\\[\\&\\>li\\]\\:leading-\\[1\\.5\\] > li", null, 4, [["--tw-leading", "1.5"], ["line-height", "1.5"]]], [".\\[\\&\\>li\\]\\:text-fg > li", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\>summary\\]\\:flex > summary", null, 4, [["display", "flex"]]], [".\\[\\&\\>summary\\]\\:cursor-pointer > summary", null, 4, [["cursor", "pointer"]]], [".\\[\\&\\>summary\\]\\:list-none > summary", null, 4, [["list-style-type", "none"]]], [".\\[\\&\\>summary\\]\\:items-center > summary", null, 4, [["align-items", "center"]]], [".\\[\\&\\>summary\\]\\:gap-\\[0\\.4rem\\] > summary", null, 4, [["gap", ".4rem"]]], [".\\[\\&\\>summary\\]\\:rounded-ui > summary", null, 4, [["border-radius", "var(--radius)"]]], [".\\[\\&\\>summary\\]\\:px-\\[0\\.4rem\\] > summary", null, 4, [["padding-inline", ".4rem"]]], [".\\[\\&\\>summary\\]\\:py-\\[0\\.25rem\\] > summary", null, 4, [["padding-block", ".25rem"]]], [".\\[\\&\\>summary\\]\\:select-none > summary", null, 4, [["-webkit-user-select", "none"], ["user-select", "none"]]], [".\\[\\&\\>summary\\]\\:before\\:inline-block > summary:before", null, 4, [["content", "var(--tw-content)"], ["display", "inline-block"]]], [".\\[\\&\\>summary\\]\\:before\\:size-\\[0\\.4rem\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["width", ".4rem"], ["height", ".4rem"]]], [".\\[\\&\\>summary\\]\\:before\\:shrink-0 > summary:before", null, 4, [["content", "var(--tw-content)"], ["flex-shrink", "0"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[transform\\:rotate\\(-45deg\\)\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transform", "rotate(-45deg)"]]], [".\\[\\&\\>summary\\]\\:before\\:content-\\[\\'\\'\\] > summary:before", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[border-bottom\\:1\\.3px_solid_currentColor\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["border-bottom", "1.3px solid"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[border-right\\:1\\.3px_solid_currentColor\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["border-right", "1.3px solid"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[transition\\:transform_0\\.15s_ease\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transition", "transform .15s"]]], [".\\[\\&\\>summary\\:hover\\]\\:bg-surface-1 > summary:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".\\[\\&\\>summary\\:hover\\]\\:text-fg > summary:hover", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\[open\\]\\>summary\\]\\:before\\:\\[transform\\:rotate\\(45deg\\)\\][open] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transform", "rotate(45deg)"]]], [".app--mobile .\\[\\.app--mobile_\\&\\]\\:min-h-11", null, 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".app--mobile .\\[\\.app--mobile_\\&\\]\\:min-h-\\[44px\\]", null, 4, [["min-height", "44px"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-h-11", ["(max-width: 460px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-h-\\[2\\.5rem\\]", ["(max-width: 460px)"], 4, [["min-height", "2.5rem"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-\\[1_1_100\\%\\]", ["(max-width: 460px)"], 4, [["flex", "100%"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:grid-cols-\\[1fr\\]", ["(max-width: 460px)"], 4, [["grid-template-columns", "1fr"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-col", ["(max-width: 460px)"], 4, [["flex-direction", "column"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:items-start", ["(max-width: 460px)"], 4, [["align-items", "flex-start"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:\\[border-right\\:none\\]", ["(max-width: 460px)"], 4, [["border-right", "none"]]], [".\\[\\@container\\(max-width\\:700px\\)\\]\\:ml-\\[5\\.2rem\\]", ["(max-width: 700px)"], 4, [["margin-left", "5.2rem"]]], [".\\[\\@container\\(max-width\\:700px\\)\\]\\:grid-cols-\\[2\\.1rem_2\\.1rem_0\\.8rem_minmax\\(0\\,1fr\\)\\]", ["(max-width: 700px)"], 4, [["grid-template-columns", "2.1rem 2.1rem .8rem minmax(0, 1fr)"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:static", ["(hover: none)"], 4, [["position", "static"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:bg-transparent", ["(hover: none)"], 4, [["background-color", "#0000"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:opacity-60", ["(hover: none)"], 4, [["opacity", ".6"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:opacity-100", ["(hover: none)"], 4, [["opacity", "1"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:h-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["height", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:min-h-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["min-height", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:w-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["width", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:min-w-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["min-width", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:px-\\[0\\.65rem\\]", ["(max-width: 700px)"], 4, [["padding-inline", ".65rem"]]], ["div:hover > .\\[div\\:hover\\>\\&\\]\\:opacity-100", null, 4, [["opacity", "1"]]], [":root", null, 1e3, [["color-scheme", "dark"], ["--scrollbar-size", "6px"], ["--accent", "#c8c8c8"], ["--panel-bg", "#161616"], ["--surface-0", "#262626"], ["--surface-1", "#333"], ["--surface-dim", "#1c1c1c"], ["--backdrop", "#050505"], ["--overlay-0", "#3a3a3a"], ["--overlay-1", "#9b9b9b"], ["--text", "#d8d8d8"], ["--subtext-0", "#9b9b9b"], ["--mauve", "#a993c9"], ["--green", "#7fb685"], ["--yellow", "#d3b46a"], ["--red", "#df8c8c"], ["--blue", "#7aa2d7"], ["--teal", "#7fb8b8"], ["--peach", "#d39a6a"], ["--bg", "var(--panel-bg)"], ["--surface", "var(--surface-0)"], ["--surface-alt", "var(--surface-1)"], ["--border", "var(--overlay-0)"], ["--muted", "var(--subtext-0)"], ["--danger", "var(--red)"], ["--radius", "8px"], ["--radius-pane", "8px"], ["accent-color", "var(--accent)"], ["--font-ui", '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'], ["--font-mono", `ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono",
    monospace`], ["font-family", "var(--font-ui)"]]], ["code, pre, kbd, samp", null, 1e3, [["font-family", "var(--font-mono)"]]], ["*", null, 1e3, [["box-sizing", "border-box"]]], ["html, body, #root", null, 1e3, [["height", "100%"], ["margin", "0"]]], ["html", null, 1e3, [["overscroll-behavior", "none"], ["--shell-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--shell-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--shell-bg", "color-mix(in srgb, var(--panel-bg) 86%, transparent)"]]], ["html", null, 1e3, [["--backdrop-bg", "var(--backdrop)"], ["--card-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--backdrop-bg", "var(--backdrop)"]]], ["html[data-glass]", null, 1e3, [["--backdrop-bg", "color-mix(in srgb, var(--backdrop) 86%, transparent)"]]], ["html[data-glass]", null, 1e3, [["--card-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--card-bg", "color-mix(in srgb, var(--panel-bg) 86%, transparent)"]]], ['body:has(.app--cards, .app--mobile), .app--cards .dock-area:has([data-testid="split-canvas"]:not([data-split="0"]))', null, 1e3, [["background", "var(--backdrop-bg)"]]], ["body", null, 1e3, [["background", "var(--shell-bg)"], ["color", "var(--text)"], ["overscroll-behavior", "none"], ["-webkit-tap-highlight-color", "transparent"], ["line-height", "1.3"]]], [".app", null, 1e3, [["flex-direction", "column"], ["height", "100dvh"], ["display", "flex"]]], [".app--mobile", null, 1e3, [["inset", "var(--visible-top, 0px) 0 auto 0"], ["height", "var(--visible-height, 100dvh)"], ["position", "fixed"]]], [".mobile-drawer-backdrop", null, 1e3, [["animation", ".15s ease-out mobile-fade"]]], [".mobile-drawer--left", null, 1e3, [["animation", ".2s cubic-bezier(.2, .8, .2, 1) mobile-slide-left"]]], [".mobile-drawer--right", null, 1e3, [["animation", ".2s cubic-bezier(.2, .8, .2, 1) mobile-slide-right"]]], [".mobile-sheet", null, 1e3, [["animation", ".22s cubic-bezier(.2, .8, .2, 1) mobile-rise"]]], [".mobile-drawer-backdrop, .mobile-drawer, .mobile-sheet", ["(prefers-reduced-motion: reduce)"], 1e3, [["animation", "none"]]], [".layout-drawer", null, 1e3, [["transform", "translateX(var(--float-hide, 0))"], ["transition", "transform .18s"]]], [".layout-drawer:hover, .layout-drawer:focus-within", null, 1e3, [["--float-hide", "0px"]]], [".dockview-theme-perch", null, 1e3, [["--dv-color-abyss-dark", "var(--panel-bg)"], ["--dv-color-abyss", "var(--surface-0)"], ["--dv-color-abyss-light", "var(--surface-1)"], ["--dv-color-abyss-lighter", "var(--overlay-0)"], ["--dv-color-abyss-accent", "var(--accent)"], ["--dv-color-abyss-primary-text", "var(--text)"], ["--dv-color-abyss-secondary-text", "var(--subtext-0)"], ["--dv-group-view-background-color", "var(--panel-bg)"], ["--dv-tabs-and-actions-container-background-color", "var(--surface-0)"], ["--dv-activegroup-visiblepanel-tab-background-color", "var(--panel-bg)"], ["--dv-activegroup-hiddenpanel-tab-background-color", "var(--surface-0)"], ["--dv-inactivegroup-visiblepanel-tab-background-color", "var(--panel-bg)"], ["--dv-inactivegroup-hiddenpanel-tab-background-color", "var(--surface-0)"], ["--dv-tab-divider-color", "var(--overlay-0)"], ["--dv-activegroup-visiblepanel-tab-color", "var(--text)"], ["--dv-activegroup-hiddenpanel-tab-color", "var(--subtext-0)"], ["--dv-inactivegroup-visiblepanel-tab-color", "var(--subtext-0)"], ["--dv-inactivegroup-hiddenpanel-tab-color", "var(--subtext-0)"], ["--dv-separator-border", "var(--overlay-0)"], ["--dv-paneview-header-border-color", "var(--overlay-0)"], ["--dv-tabs-and-actions-container-font-size", ".82rem"], ["--dv-tabs-and-actions-container-height", "2.1rem"]]], [".dockview-theme-perch .dv-tabs-and-actions-container", null, 1e3, [["z-index", "1"], ["position", "relative"]]], [".pane-tab", null, 1e3, [["align-items", "center"], ["width", "100%"], ["height", "100%"], ["display", "flex"]]], [".pane-tab__agent-badge", null, 1e3, [["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["flex-shrink", "0"], ["margin-right", ".4rem"], ["font-size", ".78em"]]], ['.pane-tab[data-testid="pane-tab-chat"] .dv-default-tab-action', null, 1e3, [["display", "none"]]], [".dockview-group-action", null, 1e3, [["border-radius", "var(--radius)"], ["width", "1.5rem"], ["height", "1.5rem"], ["color", "var(--subtext-0)"], ["cursor", "pointer"], ["background", "none"], ["border", "none"], ["justify-content", "center"], ["align-self", "center"], ["align-items", "center"], ["margin", "0 .15rem"], ["font-size", "1rem"], ["line-height", "1"], ["transition", "color .1s, background .1s"], ["display", "flex"]]], [".dockview-group-action:hover", null, 1e3, [["color", "var(--text)"], ["background", "var(--surface-1)"]]], [".dockview-theme-perch .dv-view-container > .dv-view:has(.dv-inactive-group)", ["(max-width: 700px)"], 1e3, [["display", "none"]]], [".dockview-theme-perch .dv-view-container > .dv-view:has(.dv-active-group)", ["(max-width: 700px)"], 1e3, [["width", "100%", 1], ["left", "0", 1]]], [".chat", null, 1e3, [["isolation", "isolate"], ["flex-direction", "column"], ["flex", "1"], ["height", "100%"], ["min-height", "0"], ["display", "flex"]]], [".message__markdown p", null, 1e3, [["margin", "0 0 .5em"]]], [".message__markdown p:last-child", null, 1e3, [["margin-bottom", "0"]]], [".message__markdown h1, .message__markdown h2, .message__markdown h3, .message__markdown h4", null, 1e3, [["margin", ".6em 0 .3em"], ["line-height", "1.25"]]], [".message__markdown h1", null, 1e3, [["font-size", "1.25em"]]], [".message__markdown h2", null, 1e3, [["font-size", "1.12em"]]], [".message__markdown h3", null, 1e3, [["font-size", "1em"]]], [".message__markdown > * + *", null, 1e3, [["margin-top", ".5em"]]], [".message__markdown table", null, 1e3, [["border-collapse", "separate"], ["border-spacing", "0"], ["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["max-width", "100%"], ["margin", ".5em 0"], ["font-size", ".92em"], ["display", "block"], ["overflow-x", "auto"]]], [".message__markdown th, .message__markdown td", null, 1e3, [["text-align", "left"], ["vertical-align", "top"], ["border-bottom", "1px solid var(--surface-1)"], ["padding", ".35em .75em"]]], [".message__markdown th", null, 1e3, [["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["background", "var(--surface-1)"], ["font-weight", "600"]]], [".message__markdown tbody tr:last-child td", null, 1e3, [["border-bottom", "0"]]], [".message__markdown tbody tr:hover td", null, 1e3, [["background", "var(--surface-1)"]]], [".md-code", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["overflow", "hidden"]]], [".md-code__bar", null, 1e3, [["color", "var(--subtext-0)"], ["background", "var(--surface-1)"], ["justify-content", "space-between"], ["align-items", "center"], ["padding", ".1rem .4rem .1rem .75rem"], ["font-size", ".75em"], ["display", "flex"]]], [".message__markdown .md-code pre", null, 1e3, [["background", "none"], ["border-radius", "0"], ["margin", "0"]]], [".hl-keyword", null, 1e3, [["color", "var(--mauve)"]]], [".hl-string", null, 1e3, [["color", "var(--green)"]]], [".hl-number", null, 1e3, [["color", "var(--peach)"]]], [".hl-function", null, 1e3, [["color", "var(--blue)"]]], [".hl-type", null, 1e3, [["color", "var(--yellow)"]]], [".hl-tag", null, 1e3, [["color", "var(--teal)"]]], [".hl-comment", null, 1e3, [["color", "var(--overlay-1)"], ["font-style", "italic"]]], [".message__markdown ul, .message__markdown ol", null, 1e3, [["margin", ".3em 0 .5em 1.3em"], ["padding", "0"]]], [".message__markdown li", null, 1e3, [["margin-bottom", ".2em"]]], [".message__markdown code", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", ".25rem"], ["padding", ".1em .35em"], ["font-family", "ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace"], ["font-size", ".88em"]]], [".message__markdown pre", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["margin", ".4em 0"], ["padding", ".6rem .75rem"], ["position", "relative"], ["overflow-x", "auto"]]], [".message__markdown pre code", null, 1e3, [["background", "none"], ["border", "none"], ["padding", "0"], ["font-size", ".85em"]]], [".message__markdown a", null, 1e3, [["color", "var(--accent)"], ["text-decoration", "underline"]]], [".message__markdown blockquote", null, 1e3, [["border-left", "3px solid var(--overlay-0)"], ["color", "var(--subtext-0)"], ["margin", ".4em 0"], ["padding", ".1em .6em"]]], [".message__markdown hr", null, 1e3, [["border", "none"], ["border-top", "1px solid var(--overlay-0)"], ["margin", ".75em 0"]]], [".file-markdown", null, 1e3, [["overflow-wrap", "anywhere"]]], [".file-markdown img", null, 1e3, [["max-width", "100%"]]], [".file-markdown table", null, 1e3, [["border-collapse", "collapse"], ["margin", ".4em 0"], ["display", "block"], ["overflow-x", "auto"]]], [".file-markdown th, .file-markdown td", null, 1e3, [["border", "1px solid var(--overlay-0)"], ["padding", ".2em .5em"]]], [".file-markdown .md-placeholder", null, 1e3, [["color", "var(--subtext-0)"], ["border", "1px dashed var(--overlay-0)"], ["border-radius", ".25rem"], ["padding", ".05em .35em"], ["font-size", ".9em"]]], [".terminal", null, 1e3, [["min-width", "0"], ["min-height", "0"], ["padding", "var(--terminal-padding, 0)"], ["opacity", "var(--terminal-opacity, 1)"], ["flex", "1"], ["display", "flex"], ["position", "relative"]]], [".terminal__surface", null, 1e3, [["flex", "1"], ["min-width", "0"], ["min-height", "0"], ["overflow", "hidden"]]], [".terminal__surface .xterm", null, 1e3, [["height", "100%"]]], [".terminal__surface .xterm:not(.allow-transparency) .xterm-viewport", null, 1e3, [["background-color", "#0000"]]], [".terminal__surface .xterm-scrollable-element", null, 1e3, [["position", "static", 1]]], [".terminal__surface .xterm-decoration-overview-ruler, .no-pane-scrollbars .terminal__surface .xterm-scrollable-element > .xterm-scrollbar", null, 1e3, [["display", "none"]]], [".terminal--persistent", null, 1e3, [["flex-direction", "column"]]], [".terminal__toolbar", null, 1e3, [["color", "var(--subtext-0)"], ["align-items", "center"], ["gap", ".5rem"], ["padding", ".25rem 1.5rem .25rem .5rem"], ["font-size", ".8rem"], ["display", "flex"]]], [".terminal__toolbar button", null, 1e3, [["border-radius", "var(--radius)"], ["min-height", "32px"], ["color", "var(--text)"], ["background", "var(--surface-0)"], ["border", "0"], ["padding", ".25rem .5rem"]]], [".terminal__toolbar--overlay", null, 1e3, [["z-index", "2"], ["border-radius", "var(--radius)"], ["background", "var(--surface-1)"], ["padding", ".2rem .3rem .2rem .6rem"], ["position", "absolute"], ["top", ".4rem"], ["right", ".9rem"], ["box-shadow", "0 2px 8px #00000040"]]], [".terminal__connection", null, 1e3, [["margin-right", "auto"]]], [".terminal__toolbar button:disabled", null, 1e3, [["opacity", ".5"]]], [".terminal__notice", null, 1e3, [["color", "var(--subtext-0)"], ["padding", ".75rem"], ["font-size", ".85rem"]]], [".app--mobile .terminal__toolbar button", null, 1e3, [["min-height", "44px"]]], [".app--mobile .terminal__connection", null, 1e3, [["display", "none"]]], [".app--mobile .terminal__toolbar", null, 1e3, [["padding-right", ".5rem"]]], [".terminal__exited", null, 1e3, [["background", "var(--surface-1)"], ["border-radius", "var(--radius)"], ["color", "var(--subtext-0)"], ["padding", ".35rem .75rem"], ["font-size", ".85rem"], ["position", "absolute"], ["bottom", ".75rem"], ["left", "50%"], ["transform", "translateX(-50%)"]]], [".terminal__exited--cli", null, 1e3, [["background", "var(--panel-bg)"], ["flex-direction", "column"], ["align-items", "center"], ["gap", ".6rem"], ["padding", ".9rem 1.1rem"], ["display", "flex"], ["top", "50%"], ["bottom", "auto"], ["transform", "translate(-50%, -50%)"], ["box-shadow", "0 6px 24px #00000059"]]], [".terminal__exited-actions", null, 1e3, [["gap", ".5rem"], ["display", "flex"]]], [".terminal__cli-error", null, 1e3, [["background", "var(--red)"], ["position", "absolute"], ["bottom", ".75rem"], ["left", "50%"], ["transform", "translateX(-50%)"]]], [".terminal__cli-error", null, 1e3, [["background", "color-mix(in srgb, var(--red) 20%, var(--panel-bg))"]]], [".terminal__cli-error", null, 1e3, [["border-radius", "var(--radius)"], ["color", "var(--red)"], ["text-align", "center"], ["white-space", "pre-wrap"], ["word-break", "break-word"], ["max-width", "90%"], ["padding", ".35rem .75rem"], ["font-size", ".85rem"]]], [".mobile-pane-shell__content > .chat, .mobile-pane-shell__content > .terminal, .mobile-pane-shell__content > .workspace-files, .mobile-pane-shell__content > .workspace-git", null, 1e3, [["flex", "1"], ["width", "100%"], ["min-width", "0"], ["height", "100%"], ["min-height", "0"]]], [".terminal__host", null, 1e3, [["width", "100%"], ["height", "100%"], ["overflow", "hidden"]]], [".workspace-git", null, 1e3, [["--git-border", "var(--overlay-0)"]]], [".workspace-git", null, 1e3, [["--git-border", "color-mix(in srgb, var(--overlay-0) 72%, transparent)"]]], [".workspace-git", null, 1e3, [["--git-muted", "var(--subtext-0)"], ["width", "100%"], ["min-width", "0"], ["height", "100%"], ["min-height", "0"], ["color", "var(--text)"], ["background", "var(--workspace-tools-bg, var(--panel-bg))"], ["flex-direction", "column"], ["font-size", ".78rem"], ["display", "flex"], ["position", "relative"], ["overflow", "hidden"], ["container-type", "inline-size"]]], [".workspace-git button, .workspace-git input, .workspace-git textarea", null, 1e3, [["font", "inherit"]]], [".workspace-git button", null, 1e3, [["cursor", "pointer"]]], ['.workspace-git button:focus-visible, .workspace-git input:focus-visible, .workspace-git textarea:focus-visible, .workspace-git [role="button"]:focus-visible', null, 1e3, [["outline", "2px solid var(--accent)"], ["outline-offset", "1px"]]], [".workspace-git__diff", null, 1e3, [["container-type", "inline-size"]]], [".workspace-git__line-comment-thread", null, 1e3, [["max-width", "max(0px, min(42rem, 100cqi - 6.9rem))"], ["position", "sticky"], ["left", "0"]]], [".workspace-git__comment-composer", null, 1e3, [["max-width", "max(0px, 100cqi - 1.4rem)"], ["position", "sticky"], ["left", "0"]]], [".workspace-git__line-comment-thread", ["(max-width: 700px)"], 1e3, [["max-width", "max(0px, 100cqi - 5.6rem)"]]], [".dockview-group-action--split-session", null, 1e3, [["font-size", "13px"]]], [".session-split-popover", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["background", "var(--surface-1)"], ["border-radius", "var(--radius)"], ["box-shadow", "0 8px 24px rgba(0, 0, 0, 0.45)"], ["padding", "4px"], ["font-size", "12.5px"], ["color", "var(--text)"], ["overflow", "hidden"]]], [".session-split-popover__header", null, 1e3, [["padding", "6px 8px 4px"], ["font-size", "11px"], ["text-transform", "uppercase"], ["letter-spacing", "0.04em"], ["color", "var(--subtext-0)"]]], [".session-split-popover__empty", null, 1e3, [["padding", "8px"], ["color", "var(--subtext-0)"]]], [".session-split-popover__list", null, 1e3, [["overflow-y", "auto"]]], [".session-split-popover__item", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["align-items", "flex-start"], ["gap", "1px"], ["width", "100%"], ["padding", "6px 8px"], ["border", "none"], ["border-radius", "4px"], ["background", "transparent"], ["color", "inherit"], ["text-align", "left"], ["cursor", "grab"]]], [".session-split-popover__item:hover", null, 1e3, [["background", "var(--surface-0)"]]], [".session-split-popover__item-title", null, 1e3, [["font-weight", "500"], ["white-space", "nowrap"], ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["max-width", "100%"]]], [".session-split-popover__item-cwd", null, 1e3, [["font-size", "11px"], ["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["max-width", "100%"]]], [".session-split-popover__item-badge", null, 1e3, [["align-self", "flex-end"], ["font-size", "10px"], ["color", "var(--accent)"], ["margin-top", "-14px"]]], [".inactive-session-pane", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["align-items", "center"], ["justify-content", "center"], ["gap", "10px"], ["height", "100%"], ["padding", "24px"], ["text-align", "center"], ["color", "var(--subtext-0)"]]], [".inactive-session-pane__title", null, 1e3, [["font-size", "14px"], ["font-weight", "500"], ["color", "var(--text)"]]], [".inactive-session-pane__cwd", null, 1e3, [["font-size", "12px"], ["color", "var(--subtext-0)"], ["word-break", "break-all"]]], [".inactive-session-pane__note", null, 1e3, [["font-size", "12px"], ["max-width", "320px"], ["line-height", "1.5"]]], [".inactive-session-pane__switch", null, 1e3, [["margin-top", "4px"], ["padding", "6px 14px"], ["border-radius", "var(--radius)"], ["border", "0"], ["background", "var(--surface-0)"], ["color", "var(--text)"], ["cursor", "pointer"], ["font-size", "12.5px"]]], [".inactive-session-pane__switch:hover", null, 1e3, [["background", "var(--surface-1)"]]]], skipped: { "@supports evaluated false": 2, "@keyframes": 9 }, digest: "4628857a709059cd" };
//! The app's compiled stylesheet as a table (`build.mjs` writes it from Vite + Tailwind's output and bundles it as
//! `virtual:perch-css-table`), parsed once on first use.
const fl = globalThis[Symbol.for("perch.styleSheets")] ??= /* @__PURE__ */ new Map();
let lr = null;
function Yp() {
  return lr || (lr = dl.digest && fl.get(dl.digest) || new yv(dl), dl.digest && !fl.has(dl.digest) && (fl.size >= 4 && fl.delete(fl.keys().next().value), fl.set(dl.digest, lr)), lr);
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
Bb((n, a) => Yp().readsStateAbove(n, a));
let da = bl.NoEventPriority;
function c1(n, a) {
  const r = /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)]);
  for (const i of r) {
    if (i === "children") continue;
    const s = n[i], c = a[i];
    if (!(s === c || typeof s == "function" && typeof c == "function") && !(i === "style" && s && c && typeof s == "object" && typeof c == "object" && [.../* @__PURE__ */ new Set([...Object.keys(s), ...Object.keys(c)])].every((u) => s[u] === c[u])))
      return !0;
  }
  return !1;
}
const u1 = (n) => !n.props.disabled && (/^(button|input|select|textarea)$/.test(n.tagName) || n.tagName === "a" && n.props.href != null || n.props.tabIndex != null);
function _m(n, a) {
  for (const r of Ob(a.dangerouslySetInnerHTML?.__html, n.ownerDocument) ?? []) n.appendChild(r);
  return n;
}
const Kp = {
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
  createInstance: (n, a, r) => _m(new se(n, a, r.ownerDocument), a),
  createTextInstance: (n, a) => new ss(n),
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
      _m(n, i);
    }
    r.open !== i.open && delete n.opened, c1(r, i) && n.touch();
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
let Ee = Np(Kp), kc = 0;
function km() {
  Ee.isAlreadyRendering() && (av.unstable_recoverFromCut?.(), Ee = Np(Kp), kc += 1, da = bl.NoEventPriority);
}
const _r = (n, a, r = null) => Ee.createPortal(n, a, null, r), d1 = {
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
}, Sm = (n, a) => ({
  files: n,
  items: n.map((r) => ({ kind: "file", type: r.type, getAsFile: () => r })),
  types: [...n.length ? ["Files"] : [], ...a ? ["text/plain"] : []],
  getData: (r) => /^text(\/plain)?$/i.test(r) ? a : ""
}), f1 = /* @__PURE__ */ new Set(["click", "dblclick", "mousedown", "mouseup"]), m1 = /* @__PURE__ */ new Set(["scroll", "mouseenter", "mouseleave", "pointerenter", "pointerleave"]), p1 = /* @__PURE__ */ new Set(["button", "input", "select", "textarea", "fieldset"]), h1 = (n) => {
  for (let a = n; a instanceof se; a = a.parentNode) if (a.props.disabled && p1.has(a.tagName)) return !0;
  return !1;
};
class Em {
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
    const i = d1[a.type], s = i && n.props[r ? `${i}Capture` : i];
    typeof s == "function" && s(a);
  }
}
function P_(n, a, r = {}) {
  const { document: i, window: s, globals: c } = Lb(n), f = new se("div", { id: "root", style: r.container ?? {} }, i);
  i.body.appendChild(f);
  const u = [];
  let p = null;
  const v = () => [i, s].map((h) => h.listeners.map((x) => `${x.type}:${x.capture}`).sort().join(",")).join("|");
  let b = "";
  const g = {}, y = `m${Math.random().toString(36).slice(2, 10)}:`;
  let S = 0, N = -1;
  i.measureKey = (h) => y + h.id, i.stale = () => N !== S, i.computed = (h) => {
    if (!g.cascade || !g.top) return null;
    const x = [];
    for (let E = h; E instanceof se && E !== i.body; E = E.parentNode) x.unshift(E);
    let z = g.top;
    for (const E of x) z = g.cascade.compute(E, z);
    return z.values;
  };
  const T = () => (S += 1, p = o1(i, n, Yp(), g, r.names), b = v(), n.render?.(p), p);
  km();
  const C = kc, K = () => (km(), C === kc), k = () => {
    K() && (Ee.flushPassiveEffects(), Ee.flushSyncWork(), v() !== b && (b = v(), p.document_events = Gp(i)));
  };
  i.afterCommit = T, i.chooseFiles = (h) => {
    h.props.disabled || Promise.resolve(i.perch?.pickFiles?.(!!h.props.multiple)).then((x) => {
      if (!(!x?.length || !K())) {
        h.picked = x;
        try {
          w.dispatch(h, "change", {});
        } finally {
          delete h.picked;
        }
      }
    }, (x) => {
      K() && n.error?.(x);
    });
  };
  const Y = (h) => {
    u.push(h), n.error?.(h);
  }, q = Ee.createContainer(f, bl.ConcurrentRoot, null, !1, null, "", Y, Y, Y, null);
  Ee.updateContainerSync(B.createElement(a, r.props ?? {}), q, null, null), Ee.flushSyncWork(), k();
  const X = (h) => {
    const x = (z) => {
      if (z.id === h) return z;
      for (const E of z.children) {
        const M = x(E);
        if (M) return M;
      }
      return null;
    };
    return x(i.documentElement);
  }, I = (h) => {
    if (!K()) return;
    const x = da;
    da = bl.DiscreteEventPriority;
    try {
      return h();
    } finally {
      da = x, Ee.flushSyncWork(), k();
    }
  }, w = {
    document: i,
    window: s,
    /** What `window`, `document` and `localStorage` read while this screen runs (`dom.mjs`'s `GLOBALS`). */
    globals: c,
    container: f,
    errors: u,
    /** The latest description (after the last commit or state change). */
    get description() {
      return p;
    },
    describe: T,
    /** Runs a DOM event of `type` at node `id`; false when the node is gone. */
    dispatch(h, x, z = {}) {
      const E = typeof h == "string" ? X(h) : h;
      if (!E || f1.has(x) && h1(E)) return !1;
      const M = new Em(x, z, E), H = [];
      for (let R = E; R; R = m1.has(x) ? null : R.parentNode) H.push(R);
      const Z = [...H, i, s];
      I(() => {
        for (let R = Z.length - 1; R > 0 && !M.propagationStopped; R--) ia(Z[R], M, !0);
        M.propagationStopped || (ia(E, M, !0), M.propagationStopped || ia(E, M, !1));
        for (let R = 1; R < Z.length && !M.propagationStopped; R++) ia(Z[R], M, !1);
      });
      const W = x === "click" && !M.defaultPrevented ? gc(E) : null;
      if (W && w.dispatch(W, "submit", {}), x === "click" && !M.defaultPrevented) {
        const R = E.closest?.("summary"), A = R?.parentElement;
        A?.tagName === "details" && A.children.find((V) => V.tagName === "summary") === R && (A.opened = !A.open, A.touch(), T());
      }
      if (x === "click" && !M.defaultPrevented)
        for (let R = E; R; R = R.parentNode) {
          if (R.tagName !== "a") continue;
          const A = R.props?.href;
          typeof A == "string" && /^https:\/\/\S+$/.test(A) && n.openLink?.(A);
          break;
        }
      return !M.defaultPrevented;
    },
    /** A press outside an overlay, as the page's document and window hear it: `id` (else the body) is the event's
     * target, but only listeners on `document` and `window` run. The element's own handlers wait for its own press,
     * which follows (GPUI calls an outside listener first), so they run once. */
    dispatchOutside(h, x, z = {}) {
      const E = new Em(x, z, (typeof h == "string" ? X(h) : h) ?? i.body);
      I(() => {
        ia(s, E, !0), E.propagationStopped || ia(i, E, !0), E.propagationStopped || ia(i, E, !1), E.propagationStopped || ia(s, E, !1);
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
      const E = h.key === "Enter" && !h.isComposing ? gc(x, !0) : null;
      if (E)
        return w.dispatch(E, "submit", {}), !0;
      if (!kp(x) || x.props.disabled || x.props.readOnly) return !1;
      if ((h.ctrlKey || h.metaKey) && !h.altKey && !h.shiftKey && h.key.toLowerCase() === "a")
        return x.selectedAll = !0, !0;
      const M = (h.ctrlKey || h.metaKey) && !h.altKey && !h.shiftKey && h.key.toLowerCase() === "v", H = M ? i.perch?.pasteData?.() : null;
      if (M && !H) return !1;
      if (H && (!w.dispatch(x, "paste", { clipboardData: Sm(H.files ?? [], H.text ?? "") }) || !H.text)) return !0;
      if (!H && (h.ctrlKey || h.metaKey)) return !1;
      const Z = x.selectedAll;
      x.selectedAll = !1;
      const W = x.value, R = h.key === "Backspace" || Z && h.key === "Delete", A = H ? x.tagName === "textarea" ? H.text : H.text.replace(/\r?\n/g, "") : [...h.key].length === 1 ? h.key : null, V = R ? Z ? "" : W.slice(0, -1) : A !== null ? (Z ? "" : W) + A : W;
      return V === W ? !1 : (x.value = V, w.dispatch(x, "input", { data: A ?? h.key }), w.dispatch(x, "change", {}), x.props.value !== void 0 && delete x.edit, x.touch(), T(), !0);
    },
    /** Files dropped from outside on node `id` (absolute `paths`): a `drop` event whose `dataTransfer` holds them as
     * `File`s (`perch.droppedFiles`). */
    drop(h, x) {
      const z = i.perch?.droppedFiles?.(x) ?? [];
      z.length && w.dispatch(h, "drop", { dataTransfer: Sm(z, "") });
    },
    /** The id of the innermost element whose last known box (measured, or recorded at a press) holds the window
     * point (`x`, `y`), or null. A press outside an overlay reaches the document before the element beneath it is
     * pressed (GPUI calls an outside listener first), so this is how the document's press names its target. */
    targetAt(h, x) {
      let z = null, E = 1 / 0;
      const M = i.perch?.bounds, H = (W) => (W.measured && typeof M == "function" && i.measureKey ? M(i.measureKey(W)) : null) ?? W.bounds, Z = (W) => {
        const R = H(W);
        R && R.width > 0 && R.height > 0 && h >= R.x && h < R.x + R.width && x >= R.y && x < R.y + R.height && R.width * R.height <= E && (z = W, E = R.width * R.height);
        for (const A of W.children ?? []) Z(A);
      };
      return Z(i.documentElement), z?.id ?? null;
    },
    /** The engine's box for node `id` (window coordinates, logical px), for `getBoundingClientRect`. */
    setBounds(h, x) {
      const z = X(h);
      z && (z.bounds = { x: x.x, y: x.y, width: x.width, height: x.height });
    },
    /** A click on a check box or radio button (`id`): the `click` event, then, unless the source prevented it, the
     * box ticked as a browser ticks it (a radio button only on), with `input` and `change` events. */
    toggle(h) {
      const x = X(h);
      if (!x || x.props.disabled || !w.dispatch(h, "click", { button: 0, detail: 1 })) return;
      const z = x.props.type === "radio";
      z && x.checked || (x.checked = z ? !0 : !x.checked, w.dispatch(h, "input", {}), w.dispatch(h, "change", {}), x.props.checked !== void 0 && delete x.ticked, x.touch(), T());
    },
    /** A left click as the engine reports one: press then release on the same node. */
    click(h, x = {}) {
      const z = { button: 0, buttons: 1, pointerType: "mouse", ...x };
      for (const E of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) w.dispatch(h, E, z);
    },
    /** The pointer entered (`on`) or left node `id` (one the description marks `track_hover`): its `:hover` state,
     * which a descendant's group variant reads. The element's own `hover:` styles are the engine's hover style. */
    /** Whether the pointer is over node `id`, as `hover` last said. */
    hovered: (h) => !!X(h)?.state.hover,
    hover(h, x) {
      const z = X(h);
      !z || z.state.hover === x || (z.state.hover = x, z.touchState(["hover"]), T());
    },
    focus(h) {
      const x = X(h);
      x && (I(() => {
        const z = i.activeElement;
        z && z !== x && z !== i.body && w.dispatch(z, "blur"), i.focus(x), w.dispatch(x, "focus");
      }), T());
    },
    /** The keyboard left the screen (a press on a terminal): its focused element loses the focus and gets `blur`, as
     * a page's field does when the focus moves out of it, so a field that ends on blur (a rename) ends. */
    blur() {
      const h = i.activeElement;
      !h || h === i.body || (I(() => {
        w.dispatch(h, "blur"), i.blur(h);
      }), T());
    },
    /** A press at node `id` that nothing prevented: the browser's default focuses the element pressed. Only an element
     * that listens for keys (`onKeyDown`) is focused, so a press elsewhere leaves the keyboard where it was; the focus
     * is not `:focus-visible`, as after a pointer press in a browser. */
    // ponytail: a browser focuses every focusable element pressed; here only one with its own key handler, so a
    // screen's ordinary buttons do not take the keyboard from a terminal.
    pressFocus(h) {
      let z = typeof h == "string" ? X(h) : h;
      for (; z && !(z instanceof se && typeof z.props.onKeyDown == "function" && u1(z)); ) z = z.parentNode;
      !z || z === i.activeElement || (w.focus(z.id), z.state.pointerFocus = !0, z.touchState(["focus-visible"]), T());
    },
    /** The engine is drawing the latest description: the boxes measured in this frame's layout are the tree's.
     * Returns whether effects wait for that layout (`measured`); run them with `retry` once the frame is drawn. */
    drawing() {
      return N = S, i.retries.length > 0;
    },
    /** Runs the effects that waited for a fresh layout. */
    retry() {
      const h = i.retries.splice(0);
      for (const x of h) x();
    },
    /** Runs effects React has scheduled (the engine calls it after a frame). */
    flush: k,
    /** React was replaced since this tree was mounted (`fresh`): the tree is to be mounted again. */
    dead: () => !K(),
    update(h) {
      K() && (Ee.updateContainerSync(B.createElement(a, h ?? {}), q, null, null), Ee.flushSyncWork(), k());
    },
    unmount() {
      K() && (Ee.updateContainerSync(null, q, null, null), Ee.flushSyncWork(), Ee.flushPassiveEffects()), i.afterCommit = null, i.retries.length = 0, n.forgetBounds?.(y);
    }
  };
  return w;
}
//! `react-dom` for a screen on the native renderer: `createPortal` (into `document.body`, the overlay layer) and
//! `flushSync`. Nothing of the browser renderer.
const cs = (n) => Ee.flushSyncFromReconciler(n), g1 = { createPortal: _r, flushSync: cs }, tk = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  createPortal: _r,
  default: g1,
  flushSync: cs
}, Symbol.toStringTag, { value: "Module" }));
function Vp(n) {
  var a, r, i = "";
  if (typeof n == "string" || typeof n == "number") i += n;
  else if (typeof n == "object") if (Array.isArray(n)) {
    var s = n.length;
    for (a = 0; a < s; a++) n[a] && (r = Vp(n[a])) && (i && (i += " "), i += r);
  } else for (r in n) n[r] && (i && (i += " "), i += r);
  return i;
}
function Qp() {
  for (var n, a, r = 0, i = "", s = arguments.length; r < s; r++) (n = arguments[r]) && (a = Vp(n)) && (i && (i += " "), i += a);
  return i;
}
const b1 = (n, a) => {
  const r = new Array(n.length + a.length);
  for (let i = 0; i < n.length; i++)
    r[i] = n[i];
  for (let i = 0; i < a.length; i++)
    r[n.length + i] = a[i];
  return r;
}, v1 = (n, a) => ({
  classGroupId: n,
  validator: a
}), Xp = (n = /* @__PURE__ */ new Map(), a = null, r) => ({
  nextPart: n,
  validators: a,
  classGroupId: r
}), es = "-", Nm = [], y1 = "arbitrary..", x1 = (n) => {
  const a = _1(n), {
    conflictingClassGroups: r,
    conflictingClassGroupModifiers: i
  } = n;
  return {
    getClassGroupId: (f) => {
      if (f.startsWith("[") && f.endsWith("]"))
        return w1(f);
      const u = f.split(es), p = u[0] === "" && u.length > 1 ? 1 : 0;
      return Zp(u, p, a);
    },
    getConflictingClassGroupIds: (f, u) => {
      if (u) {
        const p = i[f], v = r[f];
        return p ? v ? b1(v, p) : p : v || Nm;
      }
      return r[f] || Nm;
    }
  };
}, Zp = (n, a, r) => {
  if (n.length - a === 0)
    return r.classGroupId;
  const s = n[a], c = r.nextPart.get(s);
  if (c) {
    const v = Zp(n, a + 1, c);
    if (v) return v;
  }
  const f = r.validators;
  if (f === null)
    return;
  const u = a === 0 ? n.join(es) : n.slice(a).join(es), p = f.length;
  for (let v = 0; v < p; v++) {
    const b = f[v];
    if (b.validator(u))
      return b.classGroupId;
  }
}, w1 = (n) => n.slice(1, -1).indexOf(":") === -1 ? void 0 : (() => {
  const a = n.slice(1, -1), r = a.indexOf(":"), i = a.slice(0, r);
  return i ? y1 + i : void 0;
})(), _1 = (n) => {
  const {
    theme: a,
    classGroups: r
  } = n;
  return k1(r, a);
}, k1 = (n, a) => {
  const r = Xp();
  for (const i in n) {
    const s = n[i];
    Zc(s, r, i, a);
  }
  return r;
}, Zc = (n, a, r, i) => {
  const s = n.length;
  for (let c = 0; c < s; c++) {
    const f = n[c];
    S1(f, a, r, i);
  }
}, S1 = (n, a, r, i) => {
  if (typeof n == "string") {
    E1(n, a, r);
    return;
  }
  if (typeof n == "function") {
    N1(n, a, r, i);
    return;
  }
  z1(n, a, r, i);
}, E1 = (n, a, r) => {
  const i = n === "" ? a : Jp(a, n);
  i.classGroupId = r;
}, N1 = (n, a, r, i) => {
  if (T1(n)) {
    Zc(n(i), a, r, i);
    return;
  }
  a.validators === null && (a.validators = []), a.validators.push(v1(r, n));
}, z1 = (n, a, r, i) => {
  const s = Object.entries(n), c = s.length;
  for (let f = 0; f < c; f++) {
    const [u, p] = s[f];
    Zc(p, Jp(a, u), r, i);
  }
}, Jp = (n, a) => {
  let r = n;
  const i = a.split(es), s = i.length;
  for (let c = 0; c < s; c++) {
    const f = i[c];
    let u = r.nextPart.get(f);
    u || (u = Xp(), r.nextPart.set(f, u)), r = u;
  }
  return r;
}, T1 = (n) => "isThemeGetter" in n && n.isThemeGetter === !0, C1 = (n) => {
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
}, Sc = "!", zm = ":", M1 = [], Tm = (n, a, r, i, s) => ({
  modifiers: n,
  hasImportantModifier: a,
  baseClassName: r,
  maybePostfixModifierPosition: i,
  isExternal: s
}), j1 = (n) => {
  const {
    prefix: a,
    experimentalParseClassName: r
  } = n;
  let i = (s) => {
    const c = [];
    let f = 0, u = 0, p = 0, v;
    const b = s.length;
    for (let T = 0; T < b; T++) {
      const C = s[T];
      if (f === 0 && u === 0) {
        if (C === zm) {
          c.push(s.slice(p, T)), p = T + 1;
          continue;
        }
        if (C === "/") {
          v = T;
          continue;
        }
      }
      C === "[" ? f++ : C === "]" ? f-- : C === "(" ? u++ : C === ")" && u--;
    }
    const g = c.length === 0 ? s : s.slice(p);
    let y = g, S = !1;
    g.endsWith(Sc) ? (y = g.slice(0, -1), S = !0) : (
      /**
       * In Tailwind CSS v3 the important modifier was at the start of the base class name. This is still supported for legacy reasons.
       * @see https://github.com/dcastil/tailwind-merge/issues/513#issuecomment-2614029864
       */
      g.startsWith(Sc) && (y = g.slice(1), S = !0)
    );
    const N = v && v > p ? v - p : void 0;
    return Tm(c, S, y, N);
  };
  if (a) {
    const s = a + zm, c = i;
    i = (f) => f.startsWith(s) ? c(f.slice(s.length)) : Tm(M1, !1, f, void 0, !0);
  }
  if (r) {
    const s = i;
    i = (c) => r({
      className: c,
      parseClassName: s
    });
  }
  return i;
}, A1 = (n) => {
  const a = /* @__PURE__ */ new Map();
  return n.orderSensitiveModifiers.forEach((r, i) => {
    a.set(r, 1e6 + i);
  }), (r) => {
    const i = [];
    let s = [];
    for (let c = 0; c < r.length; c++) {
      const f = r[c], u = f[0] === "[", p = a.has(f);
      u || p ? (s.length > 0 && (s.sort(), i.push(...s), s = []), i.push(f)) : s.push(f);
    }
    return s.length > 0 && (s.sort(), i.push(...s)), i;
  };
}, O1 = (n) => ({
  cache: C1(n.cacheSize),
  parseClassName: j1(n),
  sortModifiers: A1(n),
  postfixLookupClassGroupIds: R1(n),
  ...x1(n)
}), R1 = (n) => {
  const a = /* @__PURE__ */ Object.create(null), r = n.postfixLookupClassGroups;
  if (r)
    for (let i = 0; i < r.length; i++)
      a[r[i]] = !0;
  return a;
}, D1 = /\s+/, B1 = (n, a) => {
  const {
    parseClassName: r,
    getClassGroupId: i,
    getConflictingClassGroupIds: s,
    sortModifiers: c,
    postfixLookupClassGroupIds: f
  } = a, u = [], p = n.trim().split(D1);
  let v = "";
  for (let b = p.length - 1; b >= 0; b -= 1) {
    const g = p[b], {
      isExternal: y,
      modifiers: S,
      hasImportantModifier: N,
      baseClassName: T,
      maybePostfixModifierPosition: C
    } = r(g);
    if (y) {
      v = g + (v.length > 0 ? " " + v : v);
      continue;
    }
    let K = !!C, k;
    if (K) {
      const w = T.substring(0, C);
      k = i(w);
      const h = k && f[k] ? i(T) : void 0;
      h && h !== k && (k = h, K = !1);
    } else
      k = i(T);
    if (!k) {
      if (!K) {
        v = g + (v.length > 0 ? " " + v : v);
        continue;
      }
      if (k = i(T), !k) {
        v = g + (v.length > 0 ? " " + v : v);
        continue;
      }
      K = !1;
    }
    const Y = S.length === 0 ? "" : S.length === 1 ? S[0] : c(S).join(":"), q = N ? Y + Sc : Y, X = q + k;
    if (u.indexOf(X) > -1)
      continue;
    u.push(X);
    const I = s(k, K);
    for (let w = 0; w < I.length; ++w) {
      const h = I[w];
      u.push(q + h);
    }
    v = g + (v.length > 0 ? " " + v : v);
  }
  return v;
}, H1 = (...n) => {
  let a = 0, r, i, s = "";
  for (; a < n.length; )
    (r = n[a++]) && (i = $p(r)) && (s && (s += " "), s += i);
  return s;
}, $p = (n) => {
  if (typeof n == "string")
    return n;
  let a, r = "";
  for (let i = 0; i < n.length; i++)
    n[i] && (a = $p(n[i])) && (r && (r += " "), r += a);
  return r;
}, U1 = (n, ...a) => {
  let r, i, s, c;
  const f = (p) => {
    const v = a.reduce((b, g) => g(b), n());
    return r = O1(v), i = r.cache.get, s = r.cache.set, c = u, u(p);
  }, u = (p) => {
    const v = i(p);
    if (v)
      return v;
    const b = B1(p, r);
    return s(p, b), b;
  };
  return c = f, (...p) => c(H1(...p));
}, q1 = [], ie = (n) => {
  const a = (r) => r[n] || q1;
  return a.isThemeGetter = !0, a.themeKey = n, a;
}, Wp = /^\[(?:(\w[\w-]*):)?(.+)\]$/i, Fp = /^\((?:(\w[\w-]*):)?(.+)\)$/i, L1 = /^\d+(?:\.\d+)?\/\d+(?:\.\d+)?$/, G1 = /^(\d+(\.\d+)?)?(xs|sm|md|lg|xl)$/, Y1 = /\d+(%|px|r?em|[sdl]?v([hwib]|min|max)|pt|pc|in|cm|mm|cap|ch|ex|r?lh|cq(w|h|i|b|min|max))|\b(calc|min|max|clamp)\(.+\)|^0$/, K1 = /^(rgba?|hsla?|hwb|(ok)?(lab|lch)|color-mix|color|light-dark)\(.+\)$/, V1 = /^(inset_)?-?((\d+)?\.?(\d+)[a-z]+|0)_-?((\d+)?\.?(\d+)[a-z]+|0)/, Q1 = /^(url|image|image-set|cross-fade|element|(repeating-)?(linear|radial|conic)-gradient)\(.+\)$/, sa = (n) => L1.test(n), kt = (n) => !!n && !Number.isNaN(Number(n)), bn = (n) => !!n && Number.isInteger(Number(n)), ec = (n) => n.endsWith("%") && kt(n.slice(0, -1)), qn = (n) => G1.test(n), Ip = () => !0, X1 = (n) => (
  // `colorFunctionRegex` check is necessary because color functions can have percentages in them which which would be incorrectly classified as lengths.
  // For example, `hsl(0 0% 0%)` would be classified as a length without this check.
  // I could also use lookbehind assertion in `lengthUnitRegex` but that isn't supported widely enough.
  Y1.test(n) && !K1.test(n)
), Jc = () => !1, Z1 = (n) => V1.test(n), J1 = (n) => Q1.test(n), $1 = (n) => !ot(n) && !ct(n), W1 = (n) => n.startsWith("@container") && (n[10] === "/" && n[11] !== void 0 || n[11] === "s" && n[16] !== void 0 && n.startsWith("-size/", 10) || n[11] === "n" && n[18] !== void 0 && n.startsWith("-normal/", 10)), F1 = (n) => ma(n, eh, Jc), ot = (n) => Wp.test(n), Ra = (n) => ma(n, nh, X1), Cm = (n) => ma(n, ry, kt), I1 = (n) => ma(n, lh, Ip), P1 = (n) => ma(n, ah, Jc), Mm = (n) => ma(n, Pp, Jc), ty = (n) => ma(n, th, J1), Ci = (n) => ma(n, rh, Z1), ct = (n) => Fp.test(n), rr = (n) => Ha(n, nh), ey = (n) => Ha(n, ah), jm = (n) => Ha(n, Pp), ny = (n) => Ha(n, eh), ay = (n) => Ha(n, th), Mi = (n) => Ha(n, rh, !0), ly = (n) => Ha(n, lh, !0), ma = (n, a, r) => {
  const i = Wp.exec(n);
  return i ? i[1] ? a(i[1]) : r(i[2]) : !1;
}, Ha = (n, a, r = !1) => {
  const i = Fp.exec(n);
  return i ? i[1] ? a(i[1]) : r : !1;
}, Pp = (n) => n === "position" || n === "percentage", th = (n) => n === "image" || n === "url", eh = (n) => n === "length" || n === "size" || n === "bg-size", nh = (n) => n === "length", ry = (n) => n === "number", ah = (n) => n === "family-name", lh = (n) => n === "number" || n === "weight", rh = (n) => n === "shadow", iy = () => {
  const n = ie("color"), a = ie("font"), r = ie("text"), i = ie("font-weight"), s = ie("tracking"), c = ie("leading"), f = ie("breakpoint"), u = ie("container"), p = ie("spacing"), v = ie("radius"), b = ie("shadow"), g = ie("inset-shadow"), y = ie("text-shadow"), S = ie("drop-shadow"), N = ie("blur"), T = ie("perspective"), C = ie("aspect"), K = ie("ease"), k = ie("animate"), Y = () => ["auto", "avoid", "all", "avoid-page", "page", "left", "right", "column"], q = () => [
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
  ], X = () => [...q(), ct, ot], I = () => ["auto", "hidden", "clip", "visible", "scroll"], w = () => ["auto", "contain", "none"], h = () => [ct, ot, p], x = () => [sa, "full", "auto", ...h()], z = () => [bn, "none", "subgrid", ct, ot], E = () => ["auto", {
    span: ["full", bn, ct, ot]
  }, bn, ct, ot], M = () => [bn, "auto", ct, ot], H = () => ["auto", "min", "max", "fr", ct, ot], Z = () => ["start", "end", "center", "between", "around", "evenly", "stretch", "baseline", "center-safe", "end-safe"], W = () => ["start", "end", "center", "stretch", "center-safe", "end-safe"], R = () => ["auto", ...h()], A = () => [sa, "auto", "full", "dvw", "dvh", "lvw", "lvh", "svw", "svh", "min", "max", "fit", ...h()], V = () => [u, sa, "screen", "full", "dvw", "lvw", "svw", "min", "max", "fit", ...h()], U = () => [sa, "screen", "full", "lh", "dvh", "lvh", "svh", "min", "max", "fit", ...h()], G = () => [n, ct, ot], j = () => [...q(), jm, Mm, {
    position: [ct, ot]
  }], F = () => ["no-repeat", {
    repeat: ["", "x", "y", "space", "round"]
  }], tt = () => ["auto", "cover", "contain", ny, F1, {
    size: [ct, ot]
  }], lt = () => [ec, rr, Ra], rt = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    "full",
    v,
    ct,
    ot
  ], ft = () => ["", kt, rr, Ra], St = () => ["solid", "dashed", "dotted", "double"], Wt = () => ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"], bt = () => [kt, ec, jm, Mm], cn = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    N,
    ct,
    ot
  ], un = () => ["none", kt, ct, ot], Ne = () => ["none", kt, ct, ot], ze = () => [kt, ct, ot], Oe = () => [sa, "full", ...h()];
  return {
    cacheSize: 500,
    theme: {
      animate: ["spin", "ping", "pulse", "bounce"],
      aspect: ["video"],
      blur: [qn],
      breakpoint: [qn],
      color: [Ip],
      container: [qn],
      "drop-shadow": [qn],
      ease: ["in", "out", "in-out"],
      font: [$1],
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
        aspect: ["auto", "square", sa, ot, ct, C]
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
      "container-named": [W1],
      /**
       * Columns
       * @see https://tailwindcss.com/docs/columns
       */
      columns: [{
        columns: [kt, "auto", ot, ct, u]
      }],
      /**
       * Break After
       * @see https://tailwindcss.com/docs/break-after
       */
      "break-after": [{
        "break-after": Y()
      }],
      /**
       * Break Before
       * @see https://tailwindcss.com/docs/break-before
       */
      "break-before": [{
        "break-before": Y()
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
        object: X()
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
        z: [bn, "auto", ct, ot]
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
        flex: [kt, sa, "auto", "initial", "none", ot]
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
        order: [bn, "first", "last", "none", ct, ot]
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
        "grid-rows": z()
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
        content: ["normal", ...Z()]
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
        "place-content": Z()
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
        size: A()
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
        block: ["auto", ...U()]
      }],
      /**
       * Min-Block Size
       * @see https://tailwindcss.com/docs/min-block-size
       */
      "min-block-size": [{
        "min-block": ["auto", ...U()]
      }],
      /**
       * Max-Block Size
       * @see https://tailwindcss.com/docs/max-block-size
       */
      "max-block-size": [{
        "max-block": ["none", ...U()]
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
            screen: [f]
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
        text: ["base", r, rr, Ra]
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
        font: [i, ly, I1]
      }],
      /**
       * Font Stretch
       * @see https://tailwindcss.com/docs/font-stretch
       */
      "font-stretch": [{
        "font-stretch": ["ultra-condensed", "extra-condensed", "condensed", "semi-condensed", "normal", "semi-expanded", "expanded", "extra-expanded", "ultra-expanded", ec, ot]
      }],
      /**
       * Font Family
       * @see https://tailwindcss.com/docs/font-family
       */
      "font-family": [{
        font: [ey, P1, a]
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
        "line-clamp": [kt, "none", ct, Cm]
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
        placeholder: G()
      }],
      /**
       * Text Color
       * @see https://tailwindcss.com/docs/text-color
       */
      "text-color": [{
        text: G()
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
        decoration: [kt, "from-font", "auto", ct, Ra]
      }],
      /**
       * Text Decoration Color
       * @see https://tailwindcss.com/docs/text-decoration-color
       */
      "text-decoration-color": [{
        decoration: G()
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
        tab: [bn, ct, ot]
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
        bg: j()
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
          }, bn, ct, ot],
          radial: ["", ct, ot],
          conic: ["", bn, ct, ot]
        }, ay, ty]
      }],
      /**
       * Background Color
       * @see https://tailwindcss.com/docs/background-color
       */
      "bg-color": [{
        bg: G()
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
        from: G()
      }],
      /**
       * Gradient Color Stops Via
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-via": [{
        via: G()
      }],
      /**
       * Gradient Color Stops To
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-to": [{
        to: G()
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
        border: G()
      }],
      /**
       * Border Color Inline
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-x": [{
        "border-x": G()
      }],
      /**
       * Border Color Block
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-y": [{
        "border-y": G()
      }],
      /**
       * Border Color Inline Start
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-s": [{
        "border-s": G()
      }],
      /**
       * Border Color Inline End
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-e": [{
        "border-e": G()
      }],
      /**
       * Border Color Block Start
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-bs": [{
        "border-bs": G()
      }],
      /**
       * Border Color Block End
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-be": [{
        "border-be": G()
      }],
      /**
       * Border Color Top
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-t": [{
        "border-t": G()
      }],
      /**
       * Border Color Right
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-r": [{
        "border-r": G()
      }],
      /**
       * Border Color Bottom
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-b": [{
        "border-b": G()
      }],
      /**
       * Border Color Left
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-l": [{
        "border-l": G()
      }],
      /**
       * Divide Color
       * @see https://tailwindcss.com/docs/divide-color
       */
      "divide-color": [{
        divide: G()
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
        outline: ["", kt, rr, Ra]
      }],
      /**
       * Outline Color
       * @see https://tailwindcss.com/docs/outline-color
       */
      "outline-color": [{
        outline: G()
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
          Mi,
          Ci
        ]
      }],
      /**
       * Box Shadow Color
       * @see https://tailwindcss.com/docs/box-shadow#setting-the-shadow-color
       */
      "shadow-color": [{
        shadow: G()
      }],
      /**
       * Inset Box Shadow
       * @see https://tailwindcss.com/docs/box-shadow#adding-an-inset-shadow
       */
      "inset-shadow": [{
        "inset-shadow": ["none", g, Mi, Ci]
      }],
      /**
       * Inset Box Shadow Color
       * @see https://tailwindcss.com/docs/box-shadow#setting-the-inset-shadow-color
       */
      "inset-shadow-color": [{
        "inset-shadow": G()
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
        ring: G()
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
        "ring-offset": G()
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
        "inset-ring": G()
      }],
      /**
       * Text Shadow
       * @see https://tailwindcss.com/docs/text-shadow
       */
      "text-shadow": [{
        "text-shadow": ["none", y, Mi, Ci]
      }],
      /**
       * Text Shadow Color
       * @see https://tailwindcss.com/docs/text-shadow#setting-the-shadow-color
       */
      "text-shadow-color": [{
        "text-shadow": G()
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
        "mask-linear-from": G()
      }],
      "mask-image-linear-to-color": [{
        "mask-linear-to": G()
      }],
      "mask-image-t-from-pos": [{
        "mask-t-from": bt()
      }],
      "mask-image-t-to-pos": [{
        "mask-t-to": bt()
      }],
      "mask-image-t-from-color": [{
        "mask-t-from": G()
      }],
      "mask-image-t-to-color": [{
        "mask-t-to": G()
      }],
      "mask-image-r-from-pos": [{
        "mask-r-from": bt()
      }],
      "mask-image-r-to-pos": [{
        "mask-r-to": bt()
      }],
      "mask-image-r-from-color": [{
        "mask-r-from": G()
      }],
      "mask-image-r-to-color": [{
        "mask-r-to": G()
      }],
      "mask-image-b-from-pos": [{
        "mask-b-from": bt()
      }],
      "mask-image-b-to-pos": [{
        "mask-b-to": bt()
      }],
      "mask-image-b-from-color": [{
        "mask-b-from": G()
      }],
      "mask-image-b-to-color": [{
        "mask-b-to": G()
      }],
      "mask-image-l-from-pos": [{
        "mask-l-from": bt()
      }],
      "mask-image-l-to-pos": [{
        "mask-l-to": bt()
      }],
      "mask-image-l-from-color": [{
        "mask-l-from": G()
      }],
      "mask-image-l-to-color": [{
        "mask-l-to": G()
      }],
      "mask-image-x-from-pos": [{
        "mask-x-from": bt()
      }],
      "mask-image-x-to-pos": [{
        "mask-x-to": bt()
      }],
      "mask-image-x-from-color": [{
        "mask-x-from": G()
      }],
      "mask-image-x-to-color": [{
        "mask-x-to": G()
      }],
      "mask-image-y-from-pos": [{
        "mask-y-from": bt()
      }],
      "mask-image-y-to-pos": [{
        "mask-y-to": bt()
      }],
      "mask-image-y-from-color": [{
        "mask-y-from": G()
      }],
      "mask-image-y-to-color": [{
        "mask-y-to": G()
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
        "mask-radial-from": G()
      }],
      "mask-image-radial-to-color": [{
        "mask-radial-to": G()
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
        "mask-radial-at": q()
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
        "mask-conic-from": G()
      }],
      "mask-image-conic-to-color": [{
        "mask-conic-to": G()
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
        blur: cn()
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
          S,
          Mi,
          Ci
        ]
      }],
      /**
       * Drop Shadow Color
       * @see https://tailwindcss.com/docs/filter-drop-shadow#setting-the-shadow-color
       */
      "drop-shadow-color": [{
        "drop-shadow": G()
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
        "backdrop-blur": cn()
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
        ease: ["linear", "initial", K, ct, ot]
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
        animate: ["none", k, ct, ot]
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
        perspective: [T, ct, ot]
      }],
      /**
       * Perspective Origin
       * @see https://tailwindcss.com/docs/perspective-origin
       */
      "perspective-origin": [{
        "perspective-origin": X()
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
        transform: [ct, ot, "", "none", "gpu", "cpu"]
      }],
      /**
       * Transform Origin
       * @see https://tailwindcss.com/docs/transform-origin
       */
      "transform-origin": [{
        origin: X()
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
        zoom: [bn, ct, ot]
      }],
      // ---------------------
      // --- Interactivity ---
      // ---------------------
      /**
       * Accent Color
       * @see https://tailwindcss.com/docs/accent-color
       */
      accent: [{
        accent: G()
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
        caret: G()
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
        "scrollbar-thumb": G()
      }],
      /**
       * Scrollbar Track Color
       * @see https://tailwindcss.com/docs/scrollbar-color
       */
      "scrollbar-track-color": [{
        "scrollbar-track": G()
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
        fill: ["none", ...G()]
      }],
      /**
       * Stroke Width
       * @see https://tailwindcss.com/docs/stroke-width
       */
      "stroke-w": [{
        stroke: [kt, rr, Ra, Cm]
      }],
      /**
       * Stroke
       * @see https://tailwindcss.com/docs/stroke
       */
      stroke: [{
        stroke: ["none", ...G()]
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
}, sy = /* @__PURE__ */ U1(iy);
function Mt(...n) {
  return sy(Qp(n));
}
function oy(n, a, r) {
  return n.filter((i, s) => s !== a && (i.start + i.end) / 2 < r).length;
}
function cy(n, a, r, i) {
  const s = n.map(() => 0), c = n[a];
  if (!c) return s;
  const f = n[a + 1], u = n[a - 1], p = c.end - c.start + (f ? f.start - c.end : u ? c.start - u.end : 0);
  return n.forEach((v, b) => {
    a < r && b > a && b <= r ? s[b] = -p : r < a && b >= r && b < a && (s[b] = p);
  }), s[a] = Math.min(Math.max(i, n[0].start - c.start), n[n.length - 1].end - c.end), s;
}
const Am = ["transform", "transition", "zIndex", "filter", "pointerEvents", "position"];
function uy(n, a) {
  for (let r = n.parentElement; r; r = r.parentElement) {
    const i = getComputedStyle(r)[a === "x" ? "overflowX" : "overflowY"];
    if ((i === "auto" || i === "scroll") && (a === "x" ? r.scrollWidth > r.clientWidth : r.scrollHeight > r.clientHeight)) return r;
  }
  return null;
}
function dy(n, a, r, i) {
  const s = n[a] ? uy(n[a], r) : null, c = () => s ? r === "x" ? s.scrollLeft : s.scrollTop : 0, f = (C) => (r === "x" ? C.clientX : C.clientY) + c(), u = f(i), p = c(), v = n.map((C) => {
    const K = C.getBoundingClientRect();
    return r === "x" ? { start: K.left + p, end: K.right + p } : { start: K.top + p, end: K.bottom + p };
  }), b = n.map((C) => Am.map((K) => C.style[K])), g = typeof matchMedia == "function" && matchMedia("(prefers-reduced-motion: reduce)").matches, y = r === "x" ? "translateX" : "translateY";
  let S = !1;
  const N = { to: a };
  n.forEach((C, K) => {
    if (C.style.pointerEvents = "none", K !== a) {
      g || (C.style.transition = "transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)");
      return;
    }
    getComputedStyle(C).position === "static" && (C.style.position = "relative"), C.style.zIndex = "30", C.style.filter = "drop-shadow(0 6px 10px rgba(0, 0, 0, 0.45))";
  });
  const T = (C, K) => {
    N.to = C, cy(v, a, C, K).forEach((k, Y) => {
      n[Y].style.transform = k ? `${y}(${k}px)` : "";
    });
  };
  return {
    from: a,
    get to() {
      return N.to;
    },
    slot: (C) => oy(v, a, f(C)),
    apply: (C, K) => {
      S || T(C, f(K) - u);
    },
    rest: () => {
      S || T(a, 0);
    },
    end: () => {
      S || (S = !0, n.forEach((C, K) => Am.forEach((k, Y) => {
        C.style[k] = b[K][Y];
      })));
    }
  };
}
const fy = 5;
let nc = !1;
function my(n, a) {
  if (n.button !== 0 || nc) return;
  const r = { clientX: n.clientX, clientY: n.clientY }, i = n.currentTarget, s = n.pointerId;
  let c = null, f, u = !1;
  const p = { cursor: document.body.style.cursor, userSelect: document.body.style.userSelect }, v = (N) => {
    if (u) return;
    u = !0, window.removeEventListener("pointermove", b), window.removeEventListener("pointerup", g), window.removeEventListener("pointercancel", y), window.removeEventListener("keydown", S, !0), window.removeEventListener("blur", y), i.removeEventListener("lostpointercapture", y);
    try {
      i.releasePointerCapture(s);
    } catch {
    }
    if (!c) return;
    nc = !1, document.body.style.cursor = p.cursor, document.body.style.userSelect = p.userSelect, c.end();
    const T = (C) => C.stopPropagation();
    window.addEventListener("click", T, { capture: !0, once: !0 }), setTimeout(() => window.removeEventListener("click", T, !0), 0), f?.(), a.onEnd(N, c);
  }, b = (N) => {
    if (!c) {
      if (Math.hypot(N.clientX - r.clientX, N.clientY - r.clientY) < fy) return;
      const T = a.items();
      c = dy(T, a.from(T), a.axis, r), nc = !0, document.body.style.cursor = "grabbing", document.body.style.userSelect = "none";
      try {
        i.setPointerCapture(s);
      } catch {
      }
      i.addEventListener("lostpointercapture", y);
      const C = a.onStart?.();
      f = typeof C == "function" ? C : void 0;
    }
    a.onMove(N, c);
  }, g = () => v(!0), y = () => v(!1), S = (N) => {
    N.key === "Escape" && (N.stopPropagation(), v(!1));
  };
  window.addEventListener("pointermove", b), window.addEventListener("pointerup", g), window.addEventListener("pointercancel", y), window.addEventListener("keydown", S, !0), window.addEventListener("blur", y);
}
const ih = typeof navigator < "u" && /Mac/i.test(navigator.platform), ns = {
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
for (let n = 1; n <= 12; n++) ns[`f${n}`] = `F${n}`;
const py = Object.fromEntries(Object.entries(ns).map(([n, a]) => [a, n])), hy = {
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
function gy(n) {
  const a = /^Key([A-Z])$/.exec(n) ?? /^Digit(\d)$/.exec(n);
  return a ? a[1].toLowerCase() : py[n];
}
const Om = /* @__PURE__ */ new Map();
function sh(n, a = ih) {
  const r = `${a}|${n}`, i = Om.get(r);
  if (i) return i;
  const s = { cmd: !1, ctrl: !1, shift: !1, alt: !1, code: "" };
  for (const c of n.split("+"))
    if (c === "mod")
      a ? s.cmd = !0 : (s.ctrl = !0, s.shift = !0);
    else if (c === "cmd" || c === "ctrl" || c === "shift" || c === "alt") s[c] = !0;
    else if (/^[a-z]$/.test(c))
      s.code = `Key${c.toUpperCase()}`, s.letter = c;
    else if (/^[0-9]$/.test(c)) s.code = `Digit${c}`;
    else if (ns[c]) s.code = ns[c];
    else throw new Error(`unknown key "${c}" in "${n}"`);
  if (!s.code) throw new Error(`no key in "${n}"`);
  return Om.set(r, s), s;
}
new Set(["cmd+q", "cmd+h", "cmd+alt+h", "cmd+m", "cmd+ctrl+f", "cmd+z", "cmd+shift+z", "cmd+x", "cmd+c", "cmd+v", "cmd+a"].map((n) => {
  const a = sh(n, !0);
  return [a.cmd && "cmd", a.ctrl && "ctrl", a.alt && "alt", a.shift && "shift", a.code].filter(Boolean).join("+");
}));
function by(n, a = ih) {
  const r = sh(n, a), i = vy(gy(r.code) ?? "");
  return a ? `${r.ctrl ? "⌃" : ""}${r.alt ? "⌥" : ""}${r.shift ? "⇧" : ""}${r.cmd ? "⌘" : ""}${i}` : [r.ctrl && "Ctrl", r.alt && "Alt", r.shift && "Shift", i].filter(Boolean).join("+");
}
const vy = (n) => hy[n] ?? n.toUpperCase(), Rm = (n) => typeof n == "boolean" ? `${n}` : n === 0 ? "0" : n, Dm = Qp, us = (n, a) => (r) => {
  var i;
  if (a?.variants == null) return Dm(n, r?.class, r?.className);
  const { variants: s, defaultVariants: c } = a, f = Object.keys(s).map((v) => {
    const b = r?.[v], g = c?.[v];
    if (b === null) return null;
    const y = Rm(b) || Rm(g);
    return s[v][y];
  }), u = r && Object.entries(r).reduce((v, b) => {
    let [g, y] = b;
    return y === void 0 || (v[g] = y), v;
  }, {}), p = a == null || (i = a.compoundVariants) === null || i === void 0 ? void 0 : i.reduce((v, b) => {
    let { class: g, className: y, ...S } = b;
    return Object.entries(S).every((N) => {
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
  return Dm(n, f, p, r?.class, r?.className);
}, yy = us(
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
), xy = us(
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
function wy({ className: n, ...a } = {}) {
  return Mt(xy(a), n);
}
const oh = "shrink-0 cursor-pointer rounded-ui bg-transparent px-[0.2rem] py-[0.1rem] text-[0.8rem] leading-none text-subtext-0 [font-family:inherit] [border:none] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-accent", kr = "cursor-pointer rounded-ui bg-transparent text-subtext-0 [border:0] [font-family:inherit] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg disabled:cursor-not-allowed disabled:opacity-40", _y = us(`${kr} shrink-0 focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:-2px]`, {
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
function ky({ className: n, ...a } = {}) {
  return Mt(_y(a), n);
}
const Sr = "overflow-hidden rounded-ui bg-surface-1 py-[0.3rem] shadow-[0_8px_24px_rgba(0,0,0,0.45)]", Ec = us(
  "pane-context-menu__item block w-full cursor-pointer bg-transparent px-[0.9rem] py-[0.45rem] text-left text-[0.82rem] [border:none] [font-family:inherit] [transition:background_0.1s_ease] hover:bg-surface-0 disabled:cursor-not-allowed disabled:bg-transparent disabled:opacity-40",
  { variants: { danger: { true: "text-red", false: "text-fg" } }, defaultVariants: { danger: !1 } }
), Sy = "my-1 h-px bg-overlay-0";
function Ey({ size: n = 14, className: a }) {
  return /* @__PURE__ */ D.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true", children: [
    /* @__PURE__ */ D.jsx("circle", { cx: "3.5", cy: "8", r: "1.1" }),
    /* @__PURE__ */ D.jsx("circle", { cx: "8", cy: "8", r: "1.1" }),
    /* @__PURE__ */ D.jsx("circle", { cx: "12.5", cy: "8", r: "1.1" })
  ] });
}
function Ny({ size: n = 16, className: a }) {
  return /* @__PURE__ */ D.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ D.jsx("path", { d: "M6.6 1.8h2.8l.4 1.6 1.1.6 1.5-.6 1.4 2.4-1.2 1.1v1.3l1.2 1.1-1.4 2.4-1.5-.6-1.1.6-.4 1.6H6.6l-.4-1.6-1.1-.6-1.5.6-1.4-2.4 1.2-1.1V7.3L2.2 6.2l1.4-2.4 1.5.6 1.1-.6z" }),
    /* @__PURE__ */ D.jsx("circle", { cx: "8", cy: "8", r: "2" })
  ] });
}
function zy({ size: n = 14, className: a }) {
  return /* @__PURE__ */ D.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ D.jsx("path", { d: "M3.5 3.5l9 9M12.5 3.5l-9 9" }) });
}
function ch({ size: n = 14, className: a }) {
  return /* @__PURE__ */ D.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ D.jsx("path", { d: "M8 2.5v11M2.5 8h11" }) });
}
function Ty({ size: n = 14, className: a }) {
  return /* @__PURE__ */ D.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ D.jsx("rect", { x: "5.5", y: "5.5", width: "8", height: "8", rx: "1.5" }),
    /* @__PURE__ */ D.jsx("path", { d: "M10.5 3.5V3A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" })
  ] });
}
function Cy({ size: n = 14, className: a }) {
  return /* @__PURE__ */ D.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ D.jsx("path", { d: "M3 8.5l3.2 3.2L13 4.5" }) });
}
const Bm = {
  connected: "host-state--connected bg-accent",
  connecting: "host-state--connecting animate-host-pulse bg-yellow",
  error: "host-state--error bg-red",
  disabled: "host-state--disabled bg-subtext-0"
};
function My({ state: n, error: a }) {
  return /* @__PURE__ */ D.jsx(
    "span",
    {
      className: Mt("host-state inline-block h-2 w-2 shrink-0 rounded-[50%]", Bm[n] ?? Bm.disabled),
      title: n === "error" && a ? a : n
    }
  );
}
function jy({ title: n, onClose: a, children: r, testId: i }) {
  return _r(
    /* @__PURE__ */ D.jsx(
      "div",
      {
        className: "fixed inset-0 z-[2100] flex items-center justify-center bg-[rgba(0,0,0,0.55)]",
        onMouseDown: (s) => {
          s.target === s.currentTarget && a();
        },
        onKeyDown: (s) => {
          s.key === "Escape" && a();
        },
        children: /* @__PURE__ */ D.jsxs(
          "div",
          {
            className: "grid max-h-[85vh] w-[min(30rem,92vw)] gap-[0.6rem] overflow-y-auto rounded-ui bg-panel-bg p-4 shadow-[0_8px_32px_rgba(0,0,0,0.5)]",
            role: "dialog",
            "aria-modal": "true",
            "aria-label": n,
            "data-testid": i,
            children: [
              /* @__PURE__ */ D.jsx("h2", { className: "m-0 text-[0.9rem] font-semibold text-fg", children: n }),
              r
            ]
          }
        )
      }
    ),
    document.body
  );
}
const Ay = ["claude", "codex", "pi", "omp"].map((n) => ({ value: n, label: n })), uh = "rounded-ui bg-surface-1 px-2 py-1 text-inherit [border:0] [font:inherit]", Oy = "Another view holds this terminal's input. Take control of the terminal to answer these.";
function Ry(n) {
  return [n.projectId ? `in ${n.projectName ?? "a Project that is gone"}` : void 0, n.agent, n.model, n.effort ? `effort ${n.effort}` : void 0, n.worktree ? "own worktree" : void 0].filter(Boolean).join(" · ");
}
function Dy(n) {
  return [n.fromProvider, n.fromLabel && `“${n.fromLabel}”`].filter(Boolean).join(" ") || "another session";
}
const By = { telegram: "Telegram", slack: "Slack", schedule: "Schedule", github: "GitHub", linear: "Linear", fake: "Test source" };
function Hy(n) {
  return [By[n.source] ?? n.source, n.senderName].filter(Boolean).join(" · ");
}
function Uy(n) {
  return n.task.trim().split(`
`)[0] || "Task";
}
function qy(n) {
  return n.flatMap((a) => a.items.filter((r) => r.state === "pending").map((r) => ({ card: a, item: r })));
}
function Ly({ card: n, item: a, canAct: r, back: i, run: s, here: c }) {
  const f = n.efforts ?? {}, [u, p] = B.useState(a.agent), [v, b] = B.useState(a.model ?? ""), [g, y] = B.useState(a.effort ?? ""), [S, N] = B.useState(a.worktree);
  return /* @__PURE__ */ D.jsxs("div", { className: "grid gap-2 text-[0.8rem]", "data-testid": "native-cli-suggestion-details", children: [
    /* @__PURE__ */ D.jsx("div", { className: "max-h-48 overflow-y-auto whitespace-pre-wrap rounded-ui bg-surface-0 p-2", "data-testid": "native-cli-suggestion-task", children: a.task }),
    /* @__PURE__ */ D.jsxs("div", { className: "flex flex-wrap items-center gap-2", "data-testid": "native-cli-suggestion-options-form", children: [
      /* @__PURE__ */ D.jsxs("label", { className: "flex items-center gap-1", children: [
        "Agent",
        /* @__PURE__ */ D.jsx(Dc, { value: u, ariaLabel: "Agent", testId: "native-cli-suggestion-agent", onChange: p, options: Ay })
      ] }),
      /* @__PURE__ */ D.jsxs("label", { className: "flex items-center gap-1", children: [
        "Model",
        /* @__PURE__ */ D.jsx("input", { type: "text", value: v, placeholder: "the agent's default", "aria-label": "Model", "data-testid": "native-cli-suggestion-model", onChange: (T) => b(T.target.value), className: Mt(uh, "w-40") })
      ] }),
      f[u] ? /* @__PURE__ */ D.jsxs("label", { className: "flex items-center gap-1", children: [
        "Effort",
        /* @__PURE__ */ D.jsx(
          Dc,
          {
            value: f[u].includes(g) ? g : "",
            ariaLabel: "Effort",
            testId: "native-cli-suggestion-effort",
            onChange: y,
            options: [{ value: "", label: "the agent's default" }, ...f[u].map((T) => ({ value: T, label: T }))]
          }
        )
      ] }) : /* @__PURE__ */ D.jsxs("span", { className: "text-subtext-0", "data-testid": "native-cli-suggestion-no-effort", children: [
        u,
        " has no effort setting"
      ] }),
      /* @__PURE__ */ D.jsxs("label", { className: "flex items-center gap-1", children: [
        /* @__PURE__ */ D.jsx("input", { type: "checkbox", checked: S, "aria-label": "Own git worktree", "data-testid": "native-cli-suggestion-worktree", onChange: (T) => N(T.target.checked) }),
        "Own worktree"
      ] })
    ] }),
    /* @__PURE__ */ D.jsxs("div", { className: "flex justify-end gap-2", children: [
      /* @__PURE__ */ D.jsx("button", { type: "button", "data-testid": "native-cli-suggestion-back", onClick: i, className: be({ size: "sm" }), children: "Back" }),
      c && /* @__PURE__ */ D.jsx("button", { type: "button", disabled: !r, "data-testid": "native-cli-suggestion-here", onClick: c, className: be({ size: "sm" }), children: "Do it here" }),
      /* @__PURE__ */ D.jsx("button", { type: "button", disabled: !r, "data-testid": "native-cli-suggestion-cancel", onClick: () => s({ action: "dismiss" }), className: be({ size: "sm" }), children: "Cancel" }),
      /* @__PURE__ */ D.jsx("button", { type: "button", disabled: !r, "data-testid": "native-cli-suggestion-approve", onClick: () => s({ action: "start", agent: u, model: v.trim(), effort: f[u]?.includes(g) ? g : "", worktree: S }), className: be({ size: "sm", variant: "soft" }), children: "Approve" })
    ] })
  ] });
}
function Gy({ posts: n, canAct: a, act: r }) {
  const [i, s] = B.useState(!1), [c, f] = B.useState(""), [u, p] = B.useState({}), v = !a || i, b = async (g) => {
    s(!0), f("");
    try {
      const y = await r(g);
      if (y.outcome === "refused") f(y.reason || "Perch refused");
      else if ("postId" in g) {
        const S = g.postId;
        p((N) => {
          const T = { ...N };
          return delete T[S], T;
        });
      }
    } finally {
      s(!1);
    }
  };
  return /* @__PURE__ */ D.jsxs("section", { "aria-label": "Replies waiting to be posted", className: "grid gap-1", "data-testid": "native-cli-outbox", children: [
    /* @__PURE__ */ D.jsx("h3", { className: "m-0 text-[0.8rem] font-semibold text-subtext-0", children: "Replies waiting to be posted" }),
    /* @__PURE__ */ D.jsx("ul", { className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0", children: n.map((g) => {
      const y = u[g.id];
      return /* @__PURE__ */ D.jsxs("li", { className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]", "data-testid": "native-cli-outbox-post", "data-post": g.id, children: [
        /* @__PURE__ */ D.jsxs("div", { className: "flex items-center gap-2", children: [
          /* @__PURE__ */ D.jsxs("span", { className: "min-w-0 flex-1 truncate text-subtext-0", "data-testid": "native-cli-outbox-to", children: [
            g.kind === "report" ? "Report to " : "Reply to ",
            Hy(g)
          ] }),
          /* @__PURE__ */ D.jsx("button", { type: "button", disabled: v, "data-testid": "native-cli-outbox-post-button", onClick: () => void b(y === void 0 ? { action: "post", postId: g.id } : { action: "post", postId: g.id, text: y }), className: be({ size: "sm", variant: "soft" }), children: "Post" }),
          /* @__PURE__ */ D.jsx("button", { type: "button", disabled: v || y !== void 0, "data-testid": "native-cli-outbox-edit", onClick: () => p((S) => ({ ...S, [g.id]: g.text })), className: be({ size: "sm" }), children: "Edit" }),
          /* @__PURE__ */ D.jsx("button", { type: "button", disabled: v, "data-testid": "native-cli-outbox-discard", onClick: () => void b({ action: "discard_post", postId: g.id }), className: be({ size: "sm" }), children: "Discard" })
        ] }),
        y === void 0 ? /* @__PURE__ */ D.jsx("p", { className: "m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]", "data-testid": "native-cli-outbox-text", children: g.text }) : /* @__PURE__ */ D.jsx("textarea", { "aria-label": "Reply text", "data-testid": "native-cli-outbox-editor", value: y, rows: 4, onChange: (S) => p((N) => ({ ...N, [g.id]: S.target.value })), className: Mt(uh, "w-full resize-y") }),
        g.file && /* @__PURE__ */ D.jsxs("span", { className: "text-subtext-0", children: [
          "File: ",
          /* @__PURE__ */ D.jsx("code", { children: g.file })
        ] })
      ] }, g.id);
    }) }),
    c && /* @__PURE__ */ D.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-outbox-note", children: c })
  ] });
}
function Yy({ held: n, canAct: a, act: r, onOpen: i }) {
  const [s, c] = B.useState(!1), [f, u] = B.useState(""), p = !a || s, v = async (b) => {
    c(!0), u("");
    try {
      const g = await r(b);
      g.outcome === "refused" && u(g.reason || "Perch refused");
    } finally {
      c(!1);
    }
  };
  return /* @__PURE__ */ D.jsxs("section", { "aria-label": "Messages waiting for you", className: "grid gap-1", "data-testid": "native-cli-inbound", children: [
    /* @__PURE__ */ D.jsx("h3", { className: "m-0 text-[0.8rem] font-semibold text-subtext-0", children: "Messages waiting for you" }),
    /* @__PURE__ */ D.jsx("ul", { className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0", children: n.map((b) => /* @__PURE__ */ D.jsxs("li", { className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]", "data-testid": "native-cli-held", "data-held": b.id, children: [
      /* @__PURE__ */ D.jsxs("div", { className: "flex items-center gap-2", children: [
        /* @__PURE__ */ D.jsx("span", { className: "min-w-0 flex-1 truncate text-subtext-0", "data-testid": "native-cli-held-from", children: Dy(b) }),
        /* @__PURE__ */ D.jsx("button", { type: "button", "data-testid": "native-cli-held-open", onClick: () => i(b.fromSessionId), className: be({ size: "sm" }), children: "Open" }),
        /* @__PURE__ */ D.jsx("button", { type: "button", disabled: p, "data-testid": "native-cli-held-deliver", onClick: () => void v({ action: "deliver", messageId: b.id }), className: be({ size: "sm", variant: "soft" }), children: "Deliver" }),
        /* @__PURE__ */ D.jsx("button", { type: "button", disabled: p, "data-testid": "native-cli-held-discard", onClick: () => void v({ action: "discard", messageId: b.id }), className: be({ size: "sm" }), children: "Discard" })
      ] }),
      /* @__PURE__ */ D.jsxs("p", { className: "m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]", "data-testid": "native-cli-held-text", children: [
        b.text,
        b.truncated ? " …" : ""
      ] })
    ] }, b.id)) }),
    f && /* @__PURE__ */ D.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-inbound-note", children: f }),
    n.length > 1 && /* @__PURE__ */ D.jsxs("div", { className: "flex justify-end gap-2", children: [
      /* @__PURE__ */ D.jsx("button", { type: "button", disabled: p, "data-testid": "native-cli-held-discard-all", onClick: () => void v({ action: "discard_all" }), className: be({ size: "sm" }), children: "Discard all" }),
      /* @__PURE__ */ D.jsxs("button", { type: "button", disabled: p, "data-testid": "native-cli-held-deliver-all", onClick: () => void v({ action: "deliver_all" }), className: be({ size: "sm", variant: "soft" }), children: [
        "Deliver all (",
        n.length,
        ")"
      ] })
    ] })
  ] });
}
function Ky({ cards: n, canAct: a, onAct: r, onClose: i, inbound: s, onSendHere: c }) {
  const [f, u] = B.useState(!1), [p, v] = B.useState({}), [b, g] = B.useState(null), y = B.useRef([]), S = qy(n), N = S.find((w) => w.item.id === b), T = s?.state.held ?? [], C = (s?.state.posts ?? []).filter((w) => w.state === "held"), K = S.length + T.length + C.length;
  ht(() => {
    K || i();
  }, [K, i]);
  const k = !a || f, Y = (w, h) => {
    const x = h.outcome === "started" || h.outcome === "dismissed" || h.outcome === "handed";
    v((z) => ({ ...z, [w]: x ? "" : h.reason || (h.outcome === "partial" ? "Some tasks were not started" : "Perch refused") }));
  }, q = async (w, h, x) => {
    u(!0);
    try {
      Y(w, await r(h, x));
    } finally {
      u(!1);
    }
  }, X = async (w) => {
    u(!0);
    try {
      let h = "";
      for (const x of new Set(S.map((z) => z.card))) {
        const z = await r(x.id, w);
        !(z.outcome === "started" || z.outcome === "dismissed" || z.outcome === "handed") && !h && (h = z.reason || "Perch refused");
      }
      v((x) => ({ ...x, all: h }));
    } finally {
      u(!1);
    }
  }, I = async (w, h) => {
    if (c) {
      u(!0);
      try {
        const x = await c(h.task);
        x.ok ? Y(h.id, await r(w, { action: "handed", suggestionId: h.id })) : v((z) => ({ ...z, [h.id]: x.reason || "The message was not sent" }));
      } finally {
        u(!1);
      }
    }
  };
  return /* @__PURE__ */ D.jsxs(Vh, { title: N ? "Pending decision" : `Pending decisions (${K})`, onClose: i, testId: "terminal-decisions", children: [
    !a && /* @__PURE__ */ D.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-lease", children: Oy }),
    N ? /* @__PURE__ */ D.jsxs(D.Fragment, { children: [
      p[N.item.id] && /* @__PURE__ */ D.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: p[N.item.id] }),
      /* @__PURE__ */ D.jsx(
        Ly,
        {
          card: N.card,
          item: N.item,
          canAct: !k,
          back: () => g(null),
          run: (w) => void q(N.item.id, N.card.id, { ...w, suggestionId: N.item.id }),
          here: c ? () => void I(N.card.id, N.item) : void 0
        },
        N.item.id
      )
    ] }) : /* @__PURE__ */ D.jsxs(D.Fragment, { children: [
      S.length > 0 && /* @__PURE__ */ D.jsxs(D.Fragment, { children: [
        /* @__PURE__ */ D.jsx("ul", { className: "m-0 grid max-h-[50vh] list-none gap-1 overflow-y-auto p-0", "aria-label": "Pending decisions", children: S.map(({ card: w, item: h }, x) => /* @__PURE__ */ D.jsxs(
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
              z.nativeEvent.isComposing || (z.key === "Enter" && z.target === z.currentTarget && !k ? (z.preventDefault(), q(h.id, w.id, { action: "start", suggestionId: h.id })) : z.key === "ArrowDown" ? (z.preventDefault(), y.current[x + 1]?.focus()) : z.key === "ArrowUp" && (z.preventDefault(), y.current[x - 1]?.focus()));
            },
            children: [
              /* @__PURE__ */ D.jsxs("button", { type: "button", title: h.task, "data-testid": "native-cli-suggestion-open", onClick: () => g(h.id), className: "grid min-w-0 flex-1 gap-0.5 text-left text-inherit [background:none] [border:0] [font:inherit]", children: [
                /* @__PURE__ */ D.jsx("span", { className: "truncate", "data-testid": "native-cli-suggestion-name", children: Uy(h) }),
                p[h.id] ? /* @__PURE__ */ D.jsx("span", { className: "truncate text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: p[h.id] }) : /* @__PURE__ */ D.jsx("span", { className: "truncate text-subtext-0", "data-testid": "native-cli-suggestion-options", children: Ry(h) })
              ] }),
              /* @__PURE__ */ D.jsx("button", { type: "button", disabled: k, "data-testid": "native-cli-suggestion-approve", onClick: () => void q(h.id, w.id, { action: "start", suggestionId: h.id }), className: be({ size: "sm", variant: "soft" }), children: "Approve" }),
              /* @__PURE__ */ D.jsx("button", { type: "button", disabled: k, "data-testid": "native-cli-suggestion-cancel", onClick: () => void q(h.id, w.id, { action: "dismiss", suggestionId: h.id }), className: be({ size: "sm" }), children: "Cancel" })
            ]
          },
          h.id
        )) }),
        p.all && /* @__PURE__ */ D.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: p.all }),
        /* @__PURE__ */ D.jsxs("div", { className: "flex justify-end gap-2", children: [
          /* @__PURE__ */ D.jsx("button", { type: "button", disabled: k, "data-testid": "native-cli-suggestion-cancel-all", onClick: () => void X({ action: "dismiss" }), className: be({ size: "sm" }), children: "Cancel all" }),
          /* @__PURE__ */ D.jsx("button", { type: "button", disabled: k, "data-testid": "native-cli-suggestion-approve-all", onClick: () => void X({ action: "start_all" }), className: be({ size: "sm", variant: "soft" }), children: "Approve all" })
        ] })
      ] }),
      s && C.length > 0 && /* @__PURE__ */ D.jsx(Gy, { posts: C, canAct: a, act: s.act }),
      s && T.length > 0 && /* @__PURE__ */ D.jsx(Yy, { held: T, canAct: a, act: s.act, onOpen: s.onOpen })
    ] })
  ] });
}
const dh = 200, fh = 20, Vy = 20, Qy = ["info", "success", "warning", "error"], Xy = ["todo", "doing", "done", "failed"], Se = (n) => typeof n == "string" ? n : typeof n == "number" || typeof n == "boolean" ? String(n) : void 0, Zy = (n) => {
  try {
    const a = Number(n);
    return Number.isFinite(a) ? a : 0;
  } catch {
    return 0;
  }
}, ac = (n) => Qy.includes(n) ? n : void 0, lc = (n) => Array.isArray(n) && n.length <= dh && n.every((a) => a && typeof a == "object" && !Array.isArray(a)) ? n : null;
function Jy(n) {
  if (!n || typeof n != "object") return null;
  const a = n;
  switch (a.type) {
    case "callout": {
      const r = Se(a.text);
      return r === void 0 ? null : { type: "callout", tone: ac(a.tone) ?? "info", text: r, ...Se(a.title) ? { title: Se(a.title) } : {} };
    }
    case "stats": {
      const r = lc(a.items);
      return r ? { type: "stats", items: r.map((i) => ({ label: Se(i.label) ?? "", value: Se(i.value) ?? "", ...Se(i.hint) ? { hint: Se(i.hint) } : {}, ...ac(i.tone) ? { tone: ac(i.tone) } : {} })) } : null;
    }
    case "table":
      return !Array.isArray(a.columns) || !Array.isArray(a.rows) || a.columns.length > fh || a.rows.length > dh || !a.rows.every(Array.isArray) ? null : { type: "table", columns: a.columns.map((r) => Se(r) ?? ""), rows: a.rows.map((r) => r.map((i) => Se(i) ?? "")), ...Se(a.caption) ? { caption: Se(a.caption) } : {} };
    case "steps": {
      const r = lc(a.items);
      return r ? { type: "steps", items: r.map((i) => ({ text: Se(i.text) ?? "", state: Xy.includes(i.state) ? i.state : "todo" })) } : null;
    }
    case "bars": {
      const r = lc(a.items);
      return r ? { type: "bars", items: r.map((i) => ({ label: Se(i.label) ?? "", value: Zy(i.value) })), ...Se(a.title) ? { title: Se(a.title) } : {} } : null;
    }
    default:
      return null;
  }
}
function $y(n) {
  let a;
  try {
    a = JSON.parse(n);
  } catch {
    return null;
  }
  const r = Array.isArray(a) ? a : [a];
  if (!r.length || r.length > 20) return null;
  const i = r.map(Jy);
  return i.every((s) => s !== null) ? i : null;
}
//! markdown.mjs: how much of a Markdown file the preview renders, cut where the web cuts it (`renderFilePreview` in
//! `packages/web/src/markdown.ts`), and where an agent's message lifts its `perch-ui` blocks out of the Markdown, as
//! the web's `ChatMarkdown` does (`uiSegments`). The documents themselves are drawn by the window's Markdown engine
//! (`MarkdownPreview` and `Markdown` in `sdk.mjs`, `perch-markdown`).
const Li = 2e5;
function Wy(n) {
  if (n.length <= Li) return { source: n, truncated: !1 };
  const a = n.lastIndexOf(`
`, Li);
  return { source: n.slice(0, a > 0 ? a : Li), truncated: !0 };
}
function Fy(n) {
  const a = String(n ?? "").trim().split(/\n\s*\n/), r = (i, s) => {
    if (/^\s*(```|~~~)/.test(i)) return 0;
    const c = (s === "top" ? i.split(`
`)[0] : i.split(`
`).pop()) ?? "", f = i.split(`
`)[0], u = /^\s*(#{1,6})\s/.exec(s === "top" ? f : c);
    return u ? Math.round((s === "top" ? 0.6 : 0.3) * [1.25, 1.12, 1, 1, 1, 1][u[1].length - 1] * 1e4) / 1e4 : /^\s*([-*+]|\d+[.)])\s/.test(f) ? s === "top" ? 0.3 : 0.5 : /^\s*\|/.test(f) ? 0.46 : /^\s*>/.test(f) ? 0.4 : /^\s*([-*_])(\s*\1){2,}\s*$/.test(c) ? 0.75 : 0;
  };
  return { top: r(a[0] ?? "", "top"), bottom: r(a[a.length - 1] ?? "", "bottom") };
}
const Iy = /^( {0,3})(`{3,}|~{3,})(.*)$/, Py = /^ {0,3}\[[^\]]+\]:[ \t]*(?:<[^>]*>|[^\s<]\S*)(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/, Hm = /^ {0,3}(#{1,6}(\s|$)|([-*_])(\s*\3){2,}\s*$)/, tx = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+|$)/, ex = /^ {0,3}([-*+]|1[.)])[ \t]+\S/, Um = (n) => n.length - n.trimStart().length, qm = /* @__PURE__ */ new Map();
function Lm(n, a, r) {
  const i = `${a} ${r}`;
  let s = qm.get(i);
  if (!s) {
    const c = r ? "```|~~~|#|>|<(?:[a-z].*>|!--)|(?:[-*+]|\\d{1,9}[.)])(?:[ \\t]|$)" : "```|~~~|#";
    qm.set(i, s = new RegExp(`^ {0,${Math.min(3, a - 1)}}(?:${c}|([-*_])(?: *\\1){2,} *$)`, "i"));
  }
  return s.test(n) || !r && /^ {4,}\S/.test(n);
}
const mh = /^ {0,3}<(pre|script|style|textarea)(\s|>|$)/i, ph = /^ {0,3}<\/?(address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|meta|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(\s|\/?>|$)/i, nx = new RegExp(mh.source), ax = new RegExp(ph.source), lx = /^ {0,3}<\/?(?!script|pre|style|textarea)[a-z][\w-]*(\s[^<>]*)?\/?>\s*$/i, Nc = /^\s*$/, rx = /^ {0,3}(=+|-+) *$/;
function ix(n, a, r = "") {
  if (a) {
    if (/^ {0,3}<\?/.test(n)) return /\?>/;
    if (/^ {0,3}<!\[CDATA\[/.test(n)) return /\]\]>/;
    if (/^ {0,3}<![a-z]/i.test(n)) return />/;
  } else if (!n.startsWith("<") || rx.test(r)) return null;
  const i = (a ? mh : nx).exec(n);
  return i ? new RegExp(`</${i[1]}>`, "i") : /^ {0,3}<!--/.test(n) ? /-->/ : (a ? ph : ax).test(n) || a && lx.test(n) ? Nc : null;
}
function sx(n, a = !1) {
  const r = String(n ?? "");
  if (!r.includes("perch-ui")) return [{ kind: "markdown", text: r }];
  const i = r.split(/\r?\n/), s = [], c = /* @__PURE__ */ new Map();
  let f = 0, u = 0;
  const p = (k) => {
    const Y = i.slice(f, k).join(`
`);
    if (!Y.trim()) return null;
    const q = { kind: "markdown", text: Y };
    return s.push(q), c.set(q, [f, k]), q;
  }, v = (k, Y) => {
    const q = u < Vy ? $y(i.slice(k + 1, Y).join(`
`)) : null;
    q && (u += 1, p(k), s.push({ kind: "ui", blocks: q }), f = Y + 1);
  }, b = [];
  let g = null, y = -1, S = -1, N = null, T = null;
  for (let k = 0; k < i.length; k++) {
    const Y = i[k], q = !Y.trim(), X = (h) => !q && Um(Y) < h.width && (h.blank || Lm(Y, h.width, !0) || Lm((i[k - 1] ?? "").slice(h.width), h.width, !1));
    let I = !1;
    if (g?.item && X(g.item) && (g = N = null, I = !0), q && (g?.item ?? N) && ((g?.item ?? N).blank = !0), q && !g && N?.empty && N.at === k - 1 && (N = null), T) {
      T.test(Y) && (T !== Nc && (y = k), T = null);
      continue;
    }
    const w = Iy.exec(Y);
    if (g)
      w && w[2][0] === g.marker[0] && w[2].length >= g.marker.length && !w[3].trim() && (g.ui && v(g.open, k), g = null, y = k);
    else {
      N && X(N) && (N = null, I = !0);
      const h = I || k === 0 || !i[k - 1].trim() || b.at(-1)?.[0] === k - 1 || y === k - 1 || S === k - 1 || Hm.test(i[k - 1]);
      h && !N && /^ {4,}\S/.test(Y) && (S = k);
      const x = tx.exec(Y);
      if (x && !Hm.test(Y) && (h || N || ex.test(Y))) {
        const E = x[3].replace(/\t/g, "   ").length, M = !Y.slice(x[0].length).trim(), H = x[1].length + x[2].length + (E >= 1 && E <= 4 && !M ? E : 1);
        (!N || Um(Y) < N.width) && (N = { width: H, blank: M, empty: M, at: k });
      }
      const z = N ? null : ix(Y, h, i[k + 1]);
      if (z) {
        z !== Nc && z.test(Y) ? y = k : T = z;
        continue;
      }
      if (h && Py.test(Y) && b.push([k, Y]), !w || w[2][0] === "`" && w[3].includes("`")) continue;
      g = { marker: w[2], open: k, ui: w[1] === "" && w[3].trim().split(/\s+/)[0] === "perch-ui", item: N && w[1].length >= N.width ? N : null };
    }
  }
  if (g?.ui && !a && v(g.open, i.length), !s.length) return [{ kind: "markdown", text: r }];
  const C = g !== null && g.open >= f, K = p(i.length);
  for (const [k, [Y, q]] of c) {
    if (C && k === K) continue;
    const X = b.filter(([I]) => I < Y || I >= q).map(([, I]) => I);
    X.length && (k.refs = `

${X.join(`
`)}`);
  }
  return s;
}
const Gm = { info: "text-accent", success: "text-green", warning: "text-yellow", error: "text-red" }, ox = { info: "border-l-accent", success: "border-l-green", warning: "border-l-yellow", error: "border-l-red" }, cx = { todo: "○", doing: "◐", done: "✓", failed: "✕" }, ux = { todo: "text-subtext-0", doing: "text-accent", done: "text-green", failed: "text-red" }, dx = "basis-0 px-3 py-[0.35em] [overflow-wrap:anywhere]", fx = 8, Ym = (n) => n.reduce((a, r) => a + Math.min(r, fx), 0) * 6 / 10, $c = 400;
function hh(n, a) {
  const r = Math.min(fh, Math.max(n.length, ...a.map((i) => i.length)));
  return Array.from({ length: r }, (i, s) => Math.min(30, Math.max(4, (n[s] ?? "").length, ...a.map((c) => (c[s] ?? "").length))));
}
function mx(n) {
  switch (n.type) {
    case "callout":
      return { fixed: 3, item: 0, count: 0 };
    case "stats":
      return { fixed: 2, item: 4, count: n.items.length };
    case "table": {
      const a = hh(n.columns, n.rows).length;
      return { fixed: 5 + a + (n.caption ? 1 : 0), item: 1 + a, count: n.rows.length };
    }
    case "steps":
      return { fixed: 3, item: 3, count: n.items.length };
    case "bars":
      return { fixed: 2 + (n.title ? 1 : 0), item: 5, count: n.items.length };
  }
}
function gh(n, a = $c) {
  let r = !0;
  return { shown: n.map((s) => {
    const { fixed: c, item: f, count: u } = mx(s);
    if (!r || c > a)
      return r = !1, null;
    a -= c;
    const p = f ? Math.min(u, Math.floor(a / f)) : 0;
    return a -= p * f, p;
  }), left: r ? a : 0 };
}
const ml = ({ count: n, noun: a, className: r }) => n > 0 ? /* @__PURE__ */ D.jsxs("div", { className: Mt("text-subtext-0", r), "data-ui-rest": !0, children: [
  n,
  " more ",
  a,
  n === 1 ? "" : "s",
  " not shown"
] }) : null;
function px({ blocks: n, budget: a = $c }) {
  const { shown: r } = gh(n, a);
  return /* @__PURE__ */ D.jsxs("div", { className: "mt-[0.5em] mb-2 flex flex-col gap-2 text-[0.9em]", "data-testid": "native-cli-perch-ui", children: [
    n.map((i, s) => {
      if (r[s] === null) return null;
      switch (i.type) {
        case "callout":
          return /* @__PURE__ */ D.jsxs("div", { "data-ui": "callout", role: "note", className: Mt("rounded-soft border-l-[3px] bg-surface-0 px-3 py-2", ox[i.tone]), children: [
            i.title && /* @__PURE__ */ D.jsx("strong", { className: Mt("block font-semibold", Gm[i.tone]), children: i.title }),
            /* @__PURE__ */ D.jsx("span", { className: "whitespace-pre-wrap", children: i.text })
          ] }, s);
        case "stats": {
          const c = i.items.slice(0, r[s] ?? 0);
          return /* @__PURE__ */ D.jsxs("div", { "data-ui": "stats", className: "flex flex-wrap gap-2", children: [
            c.map((f, u) => /* @__PURE__ */ D.jsxs("div", { className: "min-w-0 flex-[1_1_8rem] rounded-soft bg-surface-0 px-3 py-2", children: [
              /* @__PURE__ */ D.jsx("div", { className: "text-[0.8em] text-subtext-0", children: f.label }),
              /* @__PURE__ */ D.jsx("div", { className: Mt("text-[1.4em] leading-tight font-semibold tabular-nums", f.tone && Gm[f.tone]), children: f.value }),
              f.hint && /* @__PURE__ */ D.jsx("div", { className: "text-[0.8em] text-subtext-0", children: f.hint })
            ] }, u)),
            /* @__PURE__ */ D.jsx(ml, { count: i.items.length - c.length, noun: "tile", className: "basis-full" })
          ] }, s);
        }
        case "table": {
          const c = hh(i.columns, i.rows), f = i.rows.slice(0, r[s] ?? 0), u = Math.max(i.columns.length, ...i.rows.map((b) => b.length)) - c.length, p = c.map((b) => `calc(${Ym([b])}em + 1.5rem)`), v = (b, g) => c.map((y, S) => /* @__PURE__ */ D.jsx("div", { role: g, className: dx, style: { flexGrow: y, minWidth: p[S] }, children: b[S] ?? "" }, S));
          return /* @__PURE__ */ D.jsxs("div", { "data-ui": "table", tabIndex: 0, role: "region", "aria-label": i.caption || "Table", className: "overflow-x-auto rounded-soft bg-surface-0 text-[0.92em]", children: [
            /* @__PURE__ */ D.jsxs("div", { role: "table", "aria-label": i.caption, style: { minWidth: `calc(${Ym(c)}em + ${c.length * 1.5}rem)` }, children: [
              i.caption && /* @__PURE__ */ D.jsx("div", { "aria-hidden": !0, className: "px-3 py-[0.4em] text-subtext-0", children: i.caption }),
              /* @__PURE__ */ D.jsx("div", { role: "row", className: "flex bg-surface-1 font-semibold text-subtext-0", children: v(i.columns, "columnheader") }),
              f.map((b, g) => /* @__PURE__ */ D.jsx("div", { role: "row", className: "flex border-b border-surface-1 last:border-b-0 hover:bg-surface-1", children: v(b, "cell") }, g))
            ] }),
            /* @__PURE__ */ D.jsx(ml, { count: i.rows.length - f.length, noun: "row", className: "px-3 py-[0.35em]" }),
            /* @__PURE__ */ D.jsx(ml, { count: u, noun: "column", className: "px-3 py-[0.35em]" })
          ] }, s);
        }
        case "steps": {
          const c = i.items.slice(0, r[s] ?? 0);
          return /* @__PURE__ */ D.jsxs("ul", { "data-ui": "steps", className: "m-0 flex list-none flex-col gap-1 rounded-soft bg-surface-0 px-3 py-2", children: [
            c.map((f, u) => /* @__PURE__ */ D.jsxs("li", { className: "flex gap-2", "data-state": f.state, children: [
              /* @__PURE__ */ D.jsx("span", { "aria-label": f.state, className: Mt("w-4 shrink-0 text-center", ux[f.state]), children: cx[f.state] }),
              /* @__PURE__ */ D.jsx("span", { className: f.state === "done" ? "text-subtext-0" : void 0, children: f.text })
            ] }, u)),
            c.length < i.items.length && /* @__PURE__ */ D.jsx("li", { children: /* @__PURE__ */ D.jsx(ml, { count: i.items.length - c.length, noun: "step" }) })
          ] }, s);
        }
        case "bars": {
          const c = i.items.slice(0, r[s] ?? 0), f = Math.max(...i.items.map((u) => u.value), 0) || 1;
          return /* @__PURE__ */ D.jsxs("div", { "data-ui": "bars", className: "rounded-soft bg-surface-0 px-3 py-2", children: [
            i.title && /* @__PURE__ */ D.jsx("strong", { className: "mb-1 block font-semibold", children: i.title }),
            c.map((u, p) => /* @__PURE__ */ D.jsxs("div", { className: "flex items-center gap-2 py-0.5", children: [
              /* @__PURE__ */ D.jsx("span", { className: "w-40 min-w-16 truncate text-subtext-0", title: u.label, children: u.label }),
              /* @__PURE__ */ D.jsx("span", { className: "h-2 min-w-0 flex-1 rounded-full bg-surface-1", children: /* @__PURE__ */ D.jsx("span", { className: "block h-full rounded-full bg-accent", style: { width: `${Math.max(0, u.value) / f * 100}%` } }) }),
              /* @__PURE__ */ D.jsx("span", { className: "shrink-0 tabular-nums", children: u.value })
            ] }, p)),
            /* @__PURE__ */ D.jsx(ml, { count: i.items.length - c.length, noun: "bar" })
          ] }, s);
        }
      }
    }),
    /* @__PURE__ */ D.jsx(ml, { count: r.filter((i) => i === null).length, noun: "block" })
  ] });
}
//! The host this copy of the runtime serves (`bindHost`, from the screen's `screen.js`). Each screen's folder has its
//! own runtime, and each copy of the screen (each pane's header, each time a floating screen opens) its own host, but
//! the mods share one script context: `globalThis.perch` is not this folder's. `@perch/sdk` and the web modules the
//! native chat runs on (`chat/`) read it here.
let Gi = null;
const hx = (n) => {
  Gi = n;
};
function dt() {
  const n = (typeof Gi == "function" ? Gi() : Gi) ?? globalThis.perch;
  if (!n) throw new Error("@perch/sdk: no perch host (globalThis.perch) is set");
  return n;
}
const ji = 4, ir = 8, gx = "flex w-full cursor-pointer items-center justify-between gap-3 px-[0.9rem] py-[0.4rem] text-left text-[0.82rem] text-fg max-[700px]:min-h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-40", Km = (n) => n.text ?? (typeof n.label == "string" ? n.label : n.value);
function bx({ value: n, onChange: a, options: r, className: i, ariaLabel: s, testId: c, id: f, title: u, disabled: p, placeholder: v, freeText: b, onKeyDown: g }) {
  const y = B.useId(), [S, N] = B.useState(!1), [T, C] = B.useState(-1), [K, k] = B.useState(!1), Y = B.useRef(null), q = B.useRef(null), [X, I] = B.useState(null), w = B.useRef({ text: "", at: 0 }), h = b && K && n ? r.filter((U) => Km(U).toLowerCase().includes(n.toLowerCase()) || U.value.toLowerCase().includes(n.toLowerCase())) : r, x = r.find((U) => U.value === n), z = (U) => `${y}-${U}`;
  function E(U) {
    p || (C(U), N(!0));
  }
  function M() {
    N(!1), k(!1), C(-1);
  }
  function H(U) {
    !U || U.disabled || (a(U.value), M());
  }
  function Z(U, G) {
    for (let j = 1; j <= h.length; j++) {
      const F = (U + G * j + h.length * j) % h.length;
      if (!h[F].disabled) return F;
    }
    return U;
  }
  const W = () => h.findIndex((U) => !U.disabled), R = () => h.length - 1 - [...h].reverse().findIndex((U) => !U.disabled);
  Sl(() => {
    if (!S || !Y.current) {
      I(null);
      return;
    }
    const U = Y.current.getBoundingClientRect(), G = window.innerHeight - U.bottom - ji - ir, j = U.top - ji - ir, F = G < 160 && j > G;
    I({
      // A row across the window (less its margins) holding the list at the trigger's left edge.
      row: { left: ir, width: window.innerWidth - 2 * ir, ...F ? { bottom: window.innerHeight - U.top + ji } : { top: U.bottom + ji } },
      start: Math.max(0, U.left - ir),
      maxHeight: Math.min(F ? j : G, 320)
    });
  }, [S, h.length]), ht(() => {
    if (!S) return;
    const U = (G) => {
      const j = G.target;
      (j === document || j instanceof Node && Y.current && j.contains(Y.current)) && M();
    };
    return window.addEventListener("resize", M), window.addEventListener("scroll", U, !0), () => {
      window.removeEventListener("resize", M), window.removeEventListener("scroll", U, !0);
    };
  }, [S]), ht(() => {
    const U = S && T >= 0 ? document.getElementById(z(T)) : null, G = q.current;
    !U || !G || (U.offsetTop < G.scrollTop ? G.scrollTop = U.offsetTop : U.offsetTop + U.offsetHeight > G.scrollTop + G.clientHeight && (G.scrollTop = U.offsetTop + U.offsetHeight - G.clientHeight));
  }, [S, T, X]), vh(S, (U) => {
    U || M();
  }, Y, q);
  function A(U) {
    if (U.nativeEvent.isComposing) return;
    const G = () => {
      U.preventDefault(), U.stopPropagation();
    }, { key: j } = U;
    if (S) {
      if (j === "Escape") {
        G(), M();
        return;
      } else if (j === "Tab")
        M();
      else if (j === "ArrowDown" || j === "ArrowUp") {
        G(), h.length && C(T < 0 ? j === "ArrowDown" ? W() : R() : Z(T, j === "ArrowDown" ? 1 : -1));
        return;
      } else if (j === "Home" && !b) {
        G(), C(W());
        return;
      } else if (j === "End" && !b) {
        G(), C(R());
        return;
      } else if (j === "Enter" || j === " " && !b) {
        if (T >= 0 && h[T]) {
          G(), H(h[T]);
          return;
        }
        if (!b) {
          G(), M();
          return;
        }
      } else if (!b && j.length === 1 && !U.metaKey && !U.ctrlKey && !U.altKey) {
        const F = Date.now();
        w.current = { text: (F - w.current.at > 600 ? "" : w.current.text) + j.toLowerCase(), at: F };
        const tt = Math.max(T, 0), lt = [...h.slice(tt + (w.current.text.length === 1 ? 1 : 0)), ...h.slice(0, tt + 1)].find((rt) => !rt.disabled && Km(rt).toLowerCase().startsWith(w.current.text));
        lt && (G(), C(h.indexOf(lt)));
        return;
      }
    } else if (j === "ArrowDown" || j === "ArrowUp" || !b && (j === "Enter" || j === " ")) {
      G(), E(Math.max(0, h.findIndex((F) => F.value === n)));
      return;
    }
    g?.(U);
  }
  const V = {
    ref: (U) => {
      Y.current = U;
    },
    id: f,
    title: u,
    disabled: p,
    "aria-label": s,
    "aria-expanded": S,
    "aria-controls": S ? y : void 0,
    "aria-activedescendant": S && T >= 0 ? z(T) : void 0,
    "data-testid": c,
    onKeyDown: A
  };
  return /* @__PURE__ */ D.jsxs(D.Fragment, { children: [
    b ? /* @__PURE__ */ D.jsx(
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
        onChange: (U) => {
          a(U.target.value), k(!0), S ? C(-1) : (C(-1), N(!0));
        },
        onBlur: () => M()
      }
    ) : /* @__PURE__ */ D.jsxs(
      "button",
      {
        ...V,
        type: "button",
        role: "combobox",
        "aria-haspopup": "listbox",
        "data-value": n,
        className: Mt("inline-flex items-center justify-between gap-2 text-left [font-family:inherit] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50", i),
        onClick: () => S ? M() : E(Math.max(0, h.findIndex((U) => U.value === n))),
        children: [
          /* @__PURE__ */ D.jsx("span", { className: "min-w-0 flex-1 truncate", children: x ? x.label : v ?? "" }),
          /* @__PURE__ */ D.jsx(Pc, { open: !0, className: "shrink-0 text-subtext-0" })
        ]
      }
    ),
    S && h.length > 0 && X && _r(
      // The list is as wide as its longest label (a session title, a path), never wider than the row. Where it would
      // pass the window's right edge, the space before it gives way and it slides back inside: the layout places it,
      // in the same frame, with nothing measured but the trigger.
      /* @__PURE__ */ D.jsxs("div", { className: "pointer-events-none fixed z-[9999] flex items-start", style: X.row, children: [
        /* @__PURE__ */ D.jsx("div", { "aria-hidden": "true", className: "min-w-0 shrink", style: { flexBasis: X.start } }),
        /* @__PURE__ */ D.jsx(
          "div",
          {
            ref: q,
            id: y,
            role: "listbox",
            "aria-label": s,
            className: Mt("pointer-events-auto max-w-full shrink-0", Sr),
            style: { maxHeight: X.maxHeight, overflowY: "auto" },
            onMouseDown: (U) => {
              U.preventDefault(), U.stopPropagation();
            },
            onClick: (U) => U.stopPropagation(),
            children: h.map((U, G) => /* @__PURE__ */ D.jsxs(
              "div",
              {
                id: z(G),
                role: "option",
                "aria-selected": U.value === n,
                "aria-disabled": U.disabled || void 0,
                "data-value": U.value,
                className: Mt(gx, G === T && !U.disabled && "bg-surface-0"),
                onMouseEnter: () => {
                  U.disabled || C(G);
                },
                onClick: () => H(U),
                children: [
                  /* @__PURE__ */ D.jsx("span", { className: "min-w-0 truncate", children: U.label }),
                  U.value === n && /* @__PURE__ */ D.jsx("span", { "aria-hidden": "true", className: "shrink-0 text-accent", children: "✓" })
                ]
              },
              U.value
            ))
          }
        )
      ] }),
      document.body
    )
  ] });
}
const Vm = 230, vx = 370;
function yx({ x: n, y: a, readOnly: r, canUndo: i, canRedo: s, hasSelection: c, onClose: f, actions: u }) {
  const p = B.useRef(null);
  ht(() => {
    const y = (N) => {
      p.current?.contains(N.target) || f();
    }, S = (N) => {
      N.key === "Escape" && (N.preventDefault(), f());
    };
    return document.addEventListener("mousedown", y), document.addEventListener("keydown", S), window.addEventListener("blur", f), window.addEventListener("resize", f), () => {
      document.removeEventListener("mousedown", y), document.removeEventListener("keydown", S), window.removeEventListener("blur", f), window.removeEventListener("resize", f);
    };
  }, [f]);
  const v = (y, S) => Rc(Uh ? y : S), b = (y, S, N, T, C = !1) => /* @__PURE__ */ D.jsxs("button", { type: "button", className: Mt(qh(), "flex items-center justify-between gap-6"), "data-testid": N, disabled: C, onClick: S, children: [
    /* @__PURE__ */ D.jsx("span", { children: y }),
    /* @__PURE__ */ D.jsx("span", { className: "text-[0.72rem] text-subtext-0", children: T })
  ] }), g = u.askAgent;
  return _r(
    /* @__PURE__ */ D.jsxs(
      "div",
      {
        ref: p,
        className: Sr,
        "data-testid": "editor-context-menu",
        style: {
          position: "fixed",
          top: Math.max(8, Math.min(a, window.innerHeight - vx - 8)),
          left: Math.max(8, Math.min(n, window.innerWidth - Vm - 8)),
          zIndex: 9999,
          minWidth: Vm
        },
        onContextMenu: (y) => y.preventDefault(),
        children: [
          g && /* @__PURE__ */ D.jsxs(D.Fragment, { children: [
            b(c ? "Ask agent about selection…" : "Ask agent about file…", g, "editor-menu-ask-agent", ""),
            /* @__PURE__ */ D.jsx("div", { className: Vi })
          ] }),
          b("Undo", u.undo, "editor-menu-undo", v("cmd+z", "ctrl+z"), r || !i),
          b("Redo", u.redo, "editor-menu-redo", v("cmd+shift+z", "ctrl+y"), r || !s),
          /* @__PURE__ */ D.jsx("div", { className: Vi }),
          b("Cut", u.cut, "editor-menu-cut", v("cmd+x", "ctrl+x"), r || !c),
          b("Copy", u.copy, "editor-menu-copy", v("cmd+c", "ctrl+c"), !c),
          b("Paste", u.paste, "editor-menu-paste", v("cmd+v", "ctrl+v"), r),
          b("Select All", u.selectAll, "editor-menu-select-all", v("cmd+a", "ctrl+a")),
          /* @__PURE__ */ D.jsx("div", { className: Vi }),
          b("Find…", u.find, "editor-menu-find", v("cmd+f", "ctrl+f")),
          !r && b("Replace…", u.replace, "editor-menu-replace", v("cmd+alt+f", "ctrl+h")),
          b("Go to Line…", u.gotoLine, "editor-menu-goto", Rc("ctrl+g"))
        ]
      }
    ),
    document.body
  );
}
const xx = "box-border min-h-[44px] cursor-pointer rounded-ui bg-transparent px-[0.7rem] py-[0.45rem] text-subtext-0 no-underline [border:0] [font-family:inherit] [font-weight:inherit] [line-height:inherit] text-[0.85rem] hover:bg-surface-1 hover:text-fg focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:2px] disabled:cursor-default disabled:opacity-[0.55]", wx = "m-0 mt-[0.4rem] text-[0.78rem] text-subtext-0", _x = "m-0 mb-2 text-[0.82rem] text-subtext-0", bh = "rounded-ui bg-surface-1 text-fg [font-family:inherit]", Wc = `${bh} px-2 py-[0.3rem] text-[0.8rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, kx = `${Wc} min-w-[5.5rem] shrink-0`, Fc = `${bh} min-h-[1.7rem] min-w-0 px-[0.55rem] py-[0.35rem] text-[0.82rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, Sx = `${Fc} flex-1 max-[700px]:flex-[1_1_100%]`, Ex = `${Fc} w-20 flex-[0_0_5rem] max-[700px]:w-24 max-[700px]:flex-[1_1_6rem]`, Nx = `${Fc} flex-[1_1_100%]`, zx = "flex flex-wrap items-center gap-[0.4rem]", Tx = "m-0 mb-2 flex list-none flex-col gap-[0.3rem] p-0", Cx = "flex items-center gap-2 max-[700px]:flex-wrap rounded-ui bg-surface-1 px-2 py-[0.35rem] text-[0.82rem]", Mx = `settings-modal__host-row ${Cx}`, jx = "min-w-0 overflow-hidden font-semibold text-ellipsis whitespace-nowrap text-fg", Ax = "min-w-0 flex-1 max-[700px]:basis-full overflow-hidden text-[0.78rem] text-ellipsis whitespace-nowrap text-subtext-0", Ic = "shrink-0 cursor-pointer rounded-ui px-[0.7rem] py-[0.35rem] max-[700px]:min-h-11 text-[0.82rem] [border:none] [font-family:inherit] [transition:opacity_0.12s_ease] hover:opacity-[0.85] disabled:cursor-default disabled:opacity-[0.55]", Ox = `${Ic} bg-accent font-semibold text-panel-bg`, Rx = `${Ic} bg-surface-1 text-fg`, Dx = `${Ic} bg-surface-1 text-red`;
function Pc({ open: n, size: a = 12, className: r }) {
  return /* @__PURE__ */ D.jsx("svg", { className: r, width: a, height: a, viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ D.jsx("path", { d: n ? "M2.5 4.5 6 8l3.5-3.5" : "M4.5 2.5 8 6l-3.5 3.5" }) });
}
function Bx({ label: n, items: a, testId: r, side: i = "right", up: s = !1, maxHeight: c = 320 }) {
  const [f, u] = B.useState(!1), [p, v] = B.useState(!1), b = B.useRef(null), g = B.useRef(null), y = () => [...g.current?.querySelectorAll('[role="menuitem"]') ?? []];
  ht(() => {
    f && p && (y()[0]?.focus(), v(!1));
  }, [f, p]);
  const S = () => {
    u(!0), v(!0);
  }, N = (C) => {
    (C.key === "ArrowRight" || C.key === "Enter" || C.key === " ") && (C.preventDefault(), S());
  }, T = (C) => {
    const K = y(), k = K.findIndex((Y) => Y === document.activeElement);
    C.key === "ArrowDown" || C.key === "ArrowUp" ? (C.preventDefault(), K[(k + (C.key === "ArrowDown" ? 1 : K.length - 1)) % K.length]?.focus()) : (C.key === "ArrowLeft" || C.key === "Escape") && (C.preventDefault(), C.stopPropagation(), u(!1), b.current?.focus());
  };
  return /* @__PURE__ */ D.jsxs("div", { className: "group/submenu relative", children: [
    /* @__PURE__ */ D.jsxs(
      "button",
      {
        ref: b,
        type: "button",
        role: "menuitem",
        "aria-haspopup": "menu",
        "aria-expanded": f,
        className: Mt(Ec(), "flex items-center justify-between gap-2"),
        "data-testid": r,
        onClick: () => f ? u(!1) : S(),
        onKeyDown: N,
        children: [
          /* @__PURE__ */ D.jsx("span", { className: "truncate", children: n }),
          /* @__PURE__ */ D.jsx(Pc, { open: !1, size: 10 })
        ]
      }
    ),
    /* @__PURE__ */ D.jsx(
      "div",
      {
        ref: g,
        role: "menu",
        "aria-label": n,
        className: Mt(
          Sr,
          "absolute z-10 w-60 overflow-y-auto",
          i === "right" ? "left-full" : "right-full",
          s ? "bottom-0" : "top-0",
          f ? "block" : "hidden group-hover/submenu:block"
        ),
        style: { maxHeight: c },
        onKeyDown: T,
        children: a.map((C) => /* @__PURE__ */ D.jsx("button", { type: "button", role: "menuitem", className: Ec(), "data-testid": C.testId, onClick: C.onSelect, children: /* @__PURE__ */ D.jsx("span", { className: "block truncate", children: C.label }) }, C.key))
      }
    )
  ] });
}
function Hx(n) {
  return n.blocked && !n.stale ? "blocked" : n.status === "running" && !n.stale ? "working" : n.unseen ? "done" : "idle";
}
const zc = {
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
function Tc(n, a) {
  return !!n.parentSessionId && n.parentSessionId !== n.id && a.some((r) => r.id === n.parentSessionId);
}
function Ux(n) {
  const a = /* @__PURE__ */ new Map();
  for (const r of n)
    Tc(r, n) && a.set(r.parentSessionId, [...a.get(r.parentSessionId) ?? [], r]);
  return a.size ? n.filter((r) => !Tc(r, n)).flatMap((r) => [r, ...a.get(r.id) ?? []]) : n;
}
const Ai = 6, Qm = 8;
function qx(n, a = {}) {
  const { minWidth: r = 220, align: i = "right", minSpaceAbove: s = 100 } = a, c = n.getBoundingClientRect(), f = window.innerWidth, u = window.innerHeight, p = i === "right" ? { right: Math.max(0, f - c.right) } : { left: Math.max(0, c.left) }, v = c.top - Ai - Qm, b = u - c.bottom - Ai - Qm;
  return v >= s ? {
    position: "fixed",
    bottom: u - c.top + Ai,
    ...p,
    minWidth: r,
    maxHeight: Math.min(v, u * 0.75),
    overflowY: "auto"
  } : {
    position: "fixed",
    top: c.bottom + Ai,
    ...p,
    minWidth: r,
    maxHeight: Math.min(b, u * 0.75),
    overflowY: "auto"
  };
}
function vh(n, a, r, i) {
  ht(() => {
    if (!n) return;
    function s(f) {
      const u = f.target, p = r.current?.contains(u) ?? !1, v = i.current?.contains(u) ?? !1;
      !p && !v && a(!1);
    }
    function c(f) {
      f.key === "Escape" && a(!1);
    }
    return document.addEventListener("mousedown", s), document.addEventListener("keydown", c), () => {
      document.removeEventListener("mousedown", s), document.removeEventListener("keydown", c);
    };
  }, [n]);
}
function Lx({ icon: n, fallback: a }) {
  const [r, i] = B.useState(!1);
  return ht(() => i(!1), [n]), !n || r ? /* @__PURE__ */ D.jsx(D.Fragment, { children: a }) : /* @__PURE__ */ D.jsx("img", { src: n, alt: "", width: 14, height: 14, className: "size-[14px] rounded-[2px] object-contain", referrerPolicy: "no-referrer", onError: () => i(!0) });
}
const Gx = ["application/zip", "application/x-tar", "application/gzip"];
function yh(n) {
  const a = n ?? "";
  if (a.startsWith("image/")) return "image";
  if (a.startsWith("video/")) return "video";
  if (a.startsWith("audio/")) return "audio";
  if (a === "application/pdf") return "pdf";
  if (Gx.includes(a)) return "archive";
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
const Yx = 50 * 1024 * 1024, Xm = 1.25, Kx = 0.05, Vx = 16384, Qx = "inline-flex items-center justify-center", Oi = Mt(kr, Qx, "min-h-8 min-w-8 px-2 text-[0.75rem] max-[700px]:min-h-11 max-[700px]:min-w-11"), rc = Mt(kr, "inline-flex min-h-8 items-center px-2"), Xx = { pdf: "PDF document", audio: "Audio", video: "Video" };
let Zx = 0;
function Jx(n) {
  return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
function $x(n, a, r) {
  const i = a ? Math.min(8, Vx / Math.max(a.width, a.height)) : 1, s = r === "in" ? n * Xm : r === "out" ? n / Xm : 1;
  return Math.min(i, Math.max(Math.min(Kx, i), s));
}
function Wx(n, a) {
  return typeof n != "string" || !n.startsWith("/") ? null : `${n.replace(/\/+$/, "")}/${a.replace(/^\/+/, "")}`;
}
function Fx({ media: n, workspaceId: a, metadata: r, onFail: i }) {
  const s = B.useMemo(() => `media-${++Zx}`, []), [c, f] = B.useState(null), [u, p] = B.useState("fit");
  ht(() => {
    let N = !0;
    return n.open(s, { workspaceId: a, path: r.path, mediaType: r.mediaType ?? "", size: r.size }).then((T) => {
      N && f(T ?? { width: 0, height: 0 });
    }, (T) => {
      N && i(String(T?.message ?? T));
    }), () => {
      N = !1, n.release(s);
    };
  }, [s]), ht(() => {
    n.setZoom(s, u === "fit" ? null : u);
  }, [s, u]);
  const v = c !== null && c.width > 0 && c.height > 0, b = () => u !== "fit" ? u : n.fitScale(s) ?? 1, g = (N) => p($x(b(), c, N)), y = (N) => {
    if (!(N.metaKey || N.ctrlKey || N.altKey || !v)) {
      if (N.key === "+" || N.key === "=") g("in");
      else if (N.key === "-") g("out");
      else if (N.key === "0") g("actual");
      else return;
      N.preventDefault();
    }
  }, S = u === "fit" ? "Fit" : `${Math.round(u * 100)}%`;
  return B.createElement(
    "div",
    { className: "flex min-h-0 min-w-0 flex-1 flex-col", "data-testid": "workspace-image-viewer" },
    B.createElement(
      "div",
      { className: "flex shrink-0 flex-wrap items-center gap-1 px-3 py-1 text-[0.72rem] text-subtext-0", role: "toolbar", "aria-label": "Image view" },
      B.createElement("button", { type: "button", className: Oi, "aria-label": "Zoom out", title: "Zoom out (-)", disabled: !v, onClick: () => g("out") }, "−"),
      B.createElement("button", { type: "button", className: Oi, "aria-label": "Zoom in", title: "Zoom in (+)", disabled: !v, onClick: () => g("in") }, "+"),
      B.createElement("button", { type: "button", className: Mt(Oi, u === "fit" && "text-fg"), "aria-pressed": u === "fit", onClick: () => p("fit") }, "Fit"),
      B.createElement("button", { type: "button", className: Mt(Oi, u === 1 && "text-fg"), "aria-pressed": u === 1, title: "Actual size (0)", disabled: !v, onClick: () => g("actual") }, "100%"),
      B.createElement("span", { role: "status", className: "px-1", "data-testid": "workspace-image-info" }, v ? `${c.width} × ${c.height} · ${S}` : "")
    ),
    B.createElement("div", {
      className: "flex min-h-0 min-w-0 flex-1",
      tabIndex: 0,
      "aria-label": `${r.name} image. Plus and minus zoom, 0 shows actual size, arrow keys pan.`,
      onKeyDown: y
    }, c === null ? B.createElement("span", { className: "m-auto text-[0.8rem] text-subtext-0", role: "status" }, "Loading…") : B.createElement("div", { className: "relative min-h-0 min-w-0 flex-1", "data-perch-engine": "image", "data-perch-key": s, "data-testid": "workspace-file-image" }))
  );
}
function Ix({ workspaceId: n, metadata: a, perch: r }) {
  const [i, s] = B.useState(!1), c = r.mediaFile?.(n, a.path) ?? { root: null, extraction: null }, f = c.extraction, u = yh(a.mediaType), p = Wx(c.root, a.path), v = p === null, b = u === "archive", g = u === "image" && a.size > Yx, y = u !== void 0 && !b && !v && !g;
  let S = "Open this file in Quick Look or its default app.";
  v ? S = "Use your SSH tools to download this file. Perch will not open a remote path on this machine." : b && (S = "Extract into a new folder beside this archive. Existing files are never overwritten.");
  let N = "No preview for this file type";
  v ? N = "Remote media is not available yet" : b ? N = "Compressed archive" : g ? (N = "Image too large to preview", S = `This image is ${Math.round(a.size / 1048576)} MB. Open it in Quick Look or its default app.`) : i && (N = "Preview unavailable", u === "image" && (S = "The image may be corrupt or in a format Perch cannot decode. Open it in Quick Look or its default app."));
  const T = (K) => {
    try {
      r.media[K](p);
    } catch (k) {
      console.error(`perch-media ${K}: ${k?.message ?? k}`);
    }
  }, C = u === "pdf" || u === "audio" || u === "video";
  return B.createElement(
    "section",
    { className: "flex min-h-0 min-w-0 flex-1 flex-col", "aria-label": `Previewing ${a.path}`, "data-testid": "workspace-file-asset" },
    B.createElement(
      "header",
      { className: "flex shrink-0 flex-wrap items-center gap-2 px-3 py-2 text-[0.75rem]" },
      B.createElement("strong", { className: "min-w-0 flex-1 truncate", title: a.path }, a.path),
      b && B.createElement(
        "button",
        { type: "button", className: rc, disabled: f?.state === "loading", onClick: () => r.command("files.extract", { workspaceId: n, path: a.path }) },
        f?.state === "loading" ? "Extracting…" : "Extract"
      ),
      !v && B.createElement("button", { type: "button", className: rc, onClick: () => T("quickLook") }, "Quick Look"),
      !v && B.createElement("button", { type: "button", className: rc, onClick: () => T("openDefault") }, "Open with Default App")
    ),
    f?.state === "ready" && B.createElement("p", { role: "status", className: "m-0 px-3 py-2 text-[0.75rem] text-subtext-0" }, `Extracted to ${f.destination}. Find it in the file tree.`),
    f?.state === "error" && B.createElement("p", { role: "alert", className: "m-0 px-3 py-2 text-[0.75rem] text-red" }, f.error),
    !y || i ? B.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0" },
      B.createElement("strong", { className: "text-fg" }, N),
      B.createElement("span", null, S)
    ) : u === "image" ? B.createElement(Fx, { media: r.media, workspaceId: n, metadata: a, onFail: () => s(!0) }) : C && B.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0", "data-testid": "workspace-file-card" },
      B.createElement("strong", { className: "text-fg" }, a.name),
      B.createElement("span", null, `${Xx[u]} · ${Jx(a.size)}`),
      B.createElement("span", null, "Perch does not play or render this file. Open it in Quick Look or its default app.")
    )
  );
}
function Px(n, a = !1) {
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
const tw = {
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
function ew({ name: n, directory: a = !1, open: r = !1 }) {
  const { kind: i, tone: s, text: c } = Px(n, a);
  return /* @__PURE__ */ D.jsxs("svg", { className: Mt("size-[calc(14px*var(--zoom,1))] shrink-0", s), "data-file-icon": i, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.25", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    i === "react" ? /* @__PURE__ */ D.jsxs(D.Fragment, { children: [
      /* @__PURE__ */ D.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5" }),
      /* @__PURE__ */ D.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(60 8 8)" }),
      /* @__PURE__ */ D.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(120 8 8)" }),
      /* @__PURE__ */ D.jsx("circle", { cx: "8", cy: "8", r: "1" })
    ] }) : c ? /* @__PURE__ */ D.jsx("text", { x: "8", y: "11", textAnchor: "middle", fill: "currentColor", stroke: "none", fontSize: "8", fontWeight: "600", fontFamily: "var(--font-mono)", children: c }) : /* @__PURE__ */ D.jsx("path", { d: i === "folder" && r ? "M2 5V3h4l2 2h5v2M2 7h13l-2 6H2z" : tw[i] }),
    i === "branch" && /* @__PURE__ */ D.jsxs(D.Fragment, { children: [
      /* @__PURE__ */ D.jsx("circle", { cx: "4", cy: "3", r: "1.5" }),
      /* @__PURE__ */ D.jsx("circle", { cx: "4", cy: "13", r: "1.5" }),
      /* @__PURE__ */ D.jsx("circle", { cx: "12", cy: "3", r: "1.5" })
    ] }),
    i === "image" && /* @__PURE__ */ D.jsx("circle", { cx: "10.5", cy: "5", r: "1" })
  ] });
}
const nw = { unmodified: "", modified: "M", added: "A", deleted: "D", renamed: "R", copied: "C", typeChanged: "T", untracked: "U", ignored: "I", conflicted: "!" }, Zm = (n) => typeof n == "string" ? nw[n] ?? "?" : "?", Jm = (n) => typeof n == "string" ? n === "unmodified" ? "unmodified" : n === "typeChanged" ? "type changed" : n : `unknown (${n.unknown})`;
function xh(n) {
  const a = Zm(n.index), r = Zm(n.worktree), i = a === "!" || r === "!", s = i ? "!" : n.staged && n.unstaged ? `${a || "?"}/${r || "?"}` : n.staged ? a : r || a, c = `Git · Index: ${Jm(n.index)}; working tree: ${Jm(n.worktree)}${n.originalPath ? `; from ${n.originalPath}` : ""}`, f = i || s.includes("D") ? "text-red" : s === "U" || s === "A" || s === "C" ? "text-green" : s.includes("?") || s === "I" ? "text-subtext-0" : "text-yellow";
  return { label: s, title: c, tone: f };
}
function aw(n) {
  const a = /* @__PURE__ */ new Map();
  for (const r of n) {
    const i = r.path.replace(/\/+$/, "");
    if (a.set(i, { ...a.get(i), entry: r }), !xh(r).label || r.index === "ignored" || r.worktree === "ignored") continue;
    const s = [i];
    r.originalPath && (r.index === "renamed" || r.worktree === "renamed") && s.push(r.originalPath);
    for (const c of s) {
      let f = c.lastIndexOf("/");
      for (; f > 0; ) {
        const u = c.slice(0, f), p = a.get(u);
        a.set(u, { ...p, containsChanges: !0, conflicted: p?.conflicted || r.index === "conflicted" || r.worktree === "conflicted" }), f = u.lastIndexOf("/");
      }
    }
  }
  return a;
}
function lw({ decoration: n, directory: a = !1 }) {
  if (!n) return null;
  if (a && n.containsChanges) return /* @__PURE__ */ D.jsx("span", { className: Mt("ml-1 size-1 shrink-0 rounded-full", n.conflicted ? "bg-red" : "bg-yellow"), role: "img", "aria-label": n.conflicted ? "Contains Git conflicts" : "Contains Git changes", title: n.conflicted ? "Contains Git conflicts" : "Contains Git changes", "data-testid": "file-git-summary" });
  if (!n.entry) return null;
  const { label: r, title: i, tone: s } = xh(n.entry);
  return r ? /* @__PURE__ */ D.jsx("span", { className: Mt("ml-1 shrink-0 text-[10px] tabular-nums [font-family:var(--font-mono)]", s), "aria-label": i, title: i, "data-testid": "file-git-marker", children: r }) : null;
}
const rw = "mode-switch group ml-auto flex items-center gap-[0.4rem] bg-transparent p-[0.2rem] [border:none] [font-family:inherit]", wh = "text-[0.72rem] font-semibold tracking-[0.03em] text-overlay-1 uppercase [transition:color_0.15s_ease]", iw = `${wh} group-aria-[checked=false]:text-accent`, sw = `${wh} group-aria-checked:text-accent`, ow = "relative h-[1.3rem] w-[2.4rem] shrink-0 rounded-[999px] border border-overlay-0 bg-surface-1 [transition:background_0.15s_ease] group-aria-checked:border-accent group-aria-checked:bg-panel-bg", cw = "absolute top-px left-px h-[1.1rem] w-[1.1rem] rounded-[50%] bg-fg [box-shadow:0_1px_2px_rgba(0,0,0,0.3)] [transition:transform_0.15s_ease,background_0.15s_ease] group-aria-checked:bg-accent group-aria-checked:[transform:translateX(1.1rem)]";
function uw({
  mode: n,
  onChange: a,
  testId: r = "mode-switch",
  disabled: i = !1
}) {
  const s = n === "cli";
  return /* @__PURE__ */ D.jsxs(
    "button",
    {
      type: "button",
      className: rw,
      "data-testid": r,
      role: "switch",
      "aria-checked": s,
      "aria-label": "Toggle UI / CLI mode",
      disabled: i,
      onClick: () => a(s ? "ui" : "cli"),
      children: [
        /* @__PURE__ */ D.jsx("span", { className: Mt("mode-switch__label mode-switch__label--ui", iw), children: "UI" }),
        /* @__PURE__ */ D.jsx("span", { className: Mt("mode-switch__track", ow), children: /* @__PURE__ */ D.jsx("span", { className: Mt("mode-switch__thumb", cw) }) }),
        /* @__PURE__ */ D.jsx("span", { className: Mt("mode-switch__label mode-switch__label--cli", sw), children: "CLI" })
      ]
    }
  );
}
const El = function(n, a) {
  let s = n;
  const c = ur[a];
  let f = null, u = 0, p = null;
  const v = [], b = {}, g = function(w, h) {
    u = s * 4 + 17, f = (function(x) {
      const z = new Array(x);
      for (let E = 0; E < x; E += 1) {
        z[E] = new Array(x);
        for (let M = 0; M < x; M += 1)
          z[E][M] = null;
      }
      return z;
    })(u), y(0, 0), y(u - 7, 0), y(0, u - 7), T(), N(), K(w, h), s >= 7 && C(w), p == null && (p = q(s, c, v)), k(p, h);
  }, y = function(w, h) {
    for (let x = -1; x <= 7; x += 1)
      if (!(w + x <= -1 || u <= w + x))
        for (let z = -1; z <= 7; z += 1)
          h + z <= -1 || u <= h + z || (0 <= x && x <= 6 && (z == 0 || z == 6) || 0 <= z && z <= 6 && (x == 0 || x == 6) || 2 <= x && x <= 4 && 2 <= z && z <= 4 ? f[w + x][h + z] = !0 : f[w + x][h + z] = !1);
  }, S = function() {
    let w = 0, h = 0;
    for (let x = 0; x < 8; x += 1) {
      g(!0, x);
      const z = ca.getLostPoint(b);
      (x == 0 || w > z) && (w = z, h = x);
    }
    return h;
  }, N = function() {
    for (let w = 8; w < u - 8; w += 1)
      f[w][6] == null && (f[w][6] = w % 2 == 0);
    for (let w = 8; w < u - 8; w += 1)
      f[6][w] == null && (f[6][w] = w % 2 == 0);
  }, T = function() {
    const w = ca.getPatternPosition(s);
    for (let h = 0; h < w.length; h += 1)
      for (let x = 0; x < w.length; x += 1) {
        const z = w[h], E = w[x];
        if (f[z][E] == null)
          for (let M = -2; M <= 2; M += 1)
            for (let H = -2; H <= 2; H += 1)
              M == -2 || M == 2 || H == -2 || H == 2 || M == 0 && H == 0 ? f[z + M][E + H] = !0 : f[z + M][E + H] = !1;
      }
  }, C = function(w) {
    const h = ca.getBCHTypeNumber(s);
    for (let x = 0; x < 18; x += 1) {
      const z = !w && (h >> x & 1) == 1;
      f[Math.floor(x / 3)][x % 3 + u - 8 - 3] = z;
    }
    for (let x = 0; x < 18; x += 1) {
      const z = !w && (h >> x & 1) == 1;
      f[x % 3 + u - 8 - 3][Math.floor(x / 3)] = z;
    }
  }, K = function(w, h) {
    const x = c << 3 | h, z = ca.getBCHTypeInfo(x);
    for (let E = 0; E < 15; E += 1) {
      const M = !w && (z >> E & 1) == 1;
      E < 6 ? f[E][8] = M : E < 8 ? f[E + 1][8] = M : f[u - 15 + E][8] = M;
    }
    for (let E = 0; E < 15; E += 1) {
      const M = !w && (z >> E & 1) == 1;
      E < 8 ? f[8][u - E - 1] = M : E < 9 ? f[8][15 - E - 1 + 1] = M : f[8][15 - E - 1] = M;
    }
    f[u - 8][8] = !w;
  }, k = function(w, h) {
    let x = -1, z = u - 1, E = 7, M = 0;
    const H = ca.getMaskFunction(h);
    for (let Z = u - 1; Z > 0; Z -= 2)
      for (Z == 6 && (Z -= 1); ; ) {
        for (let W = 0; W < 2; W += 1)
          if (f[z][Z - W] == null) {
            let R = !1;
            M < w.length && (R = (w[M] >>> E & 1) == 1), H(z, Z - W) && (R = !R), f[z][Z - W] = R, E -= 1, E == -1 && (M += 1, E = 7);
          }
        if (z += x, z < 0 || u <= z) {
          z -= x, x = -x;
          break;
        }
      }
  }, Y = function(w, h) {
    let x = 0, z = 0, E = 0;
    const M = new Array(h.length), H = new Array(h.length);
    for (let A = 0; A < h.length; A += 1) {
      const V = h[A].dataCount, U = h[A].totalCount - V;
      z = Math.max(z, V), E = Math.max(E, U), M[A] = new Array(V);
      for (let tt = 0; tt < M[A].length; tt += 1)
        M[A][tt] = 255 & w.getBuffer()[tt + x];
      x += V;
      const G = ca.getErrorCorrectPolynomial(U), F = vr(M[A], G.getLength() - 1).mod(G);
      H[A] = new Array(G.getLength() - 1);
      for (let tt = 0; tt < H[A].length; tt += 1) {
        const lt = tt + F.getLength() - H[A].length;
        H[A][tt] = lt >= 0 ? F.getAt(lt) : 0;
      }
    }
    let Z = 0;
    for (let A = 0; A < h.length; A += 1)
      Z += h[A].totalCount;
    const W = new Array(Z);
    let R = 0;
    for (let A = 0; A < z; A += 1)
      for (let V = 0; V < h.length; V += 1)
        A < M[V].length && (W[R] = M[V][A], R += 1);
    for (let A = 0; A < E; A += 1)
      for (let V = 0; V < h.length; V += 1)
        A < H[V].length && (W[R] = H[V][A], R += 1);
    return W;
  }, q = function(w, h, x) {
    const z = $m.getRSBlocks(w, h), E = Wm();
    for (let H = 0; H < x.length; H += 1) {
      const Z = x[H];
      E.put(Z.getMode(), 4), E.put(Z.getLength(), ca.getLengthInBits(Z.getMode(), w)), Z.write(E);
    }
    let M = 0;
    for (let H = 0; H < z.length; H += 1)
      M += z[H].dataCount;
    if (E.getLengthInBits() > M * 8)
      throw "code length overflow. (" + E.getLengthInBits() + ">" + M * 8 + ")";
    for (E.getLengthInBits() + 4 <= M * 8 && E.put(0, 4); E.getLengthInBits() % 8 != 0; )
      E.putBit(!1);
    for (; !(E.getLengthInBits() >= M * 8 || (E.put(236, 8), E.getLengthInBits() >= M * 8)); )
      E.put(17, 8);
    return Y(E, z);
  };
  b.addData = function(w, h) {
    h = h || "Byte";
    let x = null;
    switch (h) {
      case "Numeric":
        x = dw(w);
        break;
      case "Alphanumeric":
        x = fw(w);
        break;
      case "Byte":
        x = mw(w);
        break;
      case "Kanji":
        x = pw(w);
        break;
      default:
        throw "mode:" + h;
    }
    v.push(x), p = null;
  }, b.isDark = function(w, h) {
    if (w < 0 || u <= w || h < 0 || u <= h)
      throw w + "," + h;
    return f[w][h];
  }, b.getModuleCount = function() {
    return u;
  }, b.make = function() {
    if (s < 1) {
      let w = 1;
      for (; w < 40; w++) {
        const h = $m.getRSBlocks(w, c), x = Wm();
        for (let E = 0; E < v.length; E++) {
          const M = v[E];
          x.put(M.getMode(), 4), x.put(M.getLength(), ca.getLengthInBits(M.getMode(), w)), M.write(x);
        }
        let z = 0;
        for (let E = 0; E < h.length; E++)
          z += h[E].dataCount;
        if (x.getLengthInBits() <= z * 8)
          break;
      }
      s = w;
    }
    g(!1, S());
  }, b.createTableTag = function(w, h) {
    w = w || 2, h = typeof h > "u" ? w * 4 : h;
    let x = "";
    x += '<table style="', x += " border-width: 0px; border-style: none;", x += " border-collapse: collapse;", x += " padding: 0px; margin: " + h + "px;", x += '">', x += "<tbody>";
    for (let z = 0; z < b.getModuleCount(); z += 1) {
      x += "<tr>";
      for (let E = 0; E < b.getModuleCount(); E += 1)
        x += '<td style="', x += " border-width: 0px; border-style: none;", x += " border-collapse: collapse;", x += " padding: 0px; margin: 0px;", x += " width: " + w + "px;", x += " height: " + w + "px;", x += " background-color: ", x += b.isDark(z, E) ? "#000000" : "#ffffff", x += ";", x += '"/>';
      x += "</tr>";
    }
    return x += "</tbody>", x += "</table>", x;
  }, b.createSvgTag = function(w, h, x, z) {
    let E = {};
    typeof arguments[0] == "object" && (E = arguments[0], w = E.cellSize, h = E.margin, x = E.alt, z = E.title), w = w || 2, h = typeof h > "u" ? w * 4 : h, x = typeof x == "string" ? { text: x } : x || {}, x.text = x.text || null, x.id = x.text ? x.id || "qrcode-description" : null, z = typeof z == "string" ? { text: z } : z || {}, z.text = z.text || null, z.id = z.text ? z.id || "qrcode-title" : null;
    const M = b.getModuleCount() * w + h * 2;
    let H, Z, W, R, A = "", V;
    for (V = "l" + w + ",0 0," + w + " -" + w + ",0 0,-" + w + "z ", A += '<svg version="1.1" xmlns="http://www.w3.org/2000/svg"', A += E.scalable ? "" : ' width="' + M + 'px" height="' + M + 'px"', A += ' viewBox="0 0 ' + M + " " + M + '" ', A += ' preserveAspectRatio="xMinYMin meet"', A += z.text || x.text ? ' role="img" aria-labelledby="' + X([z.id, x.id].join(" ").trim()) + '"' : "", A += ">", A += z.text ? '<title id="' + X(z.id) + '">' + X(z.text) + "</title>" : "", A += x.text ? '<description id="' + X(x.id) + '">' + X(x.text) + "</description>" : "", A += '<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>', A += '<path d="', W = 0; W < b.getModuleCount(); W += 1)
      for (R = W * w + h, H = 0; H < b.getModuleCount(); H += 1)
        b.isDark(W, H) && (Z = H * w + h, A += "M" + Z + "," + R + V);
    return A += '" stroke="transparent" fill="black"/>', A += "</svg>", A;
  }, b.createDataURL = function(w, h) {
    w = w || 2, h = typeof h > "u" ? w * 4 : h;
    const x = b.getModuleCount() * w + h * 2, z = h, E = x - h;
    return vw(x, x, function(M, H) {
      if (z <= M && M < E && z <= H && H < E) {
        const Z = Math.floor((M - z) / w), W = Math.floor((H - z) / w);
        return b.isDark(W, Z) ? 0 : 1;
      } else
        return 1;
    });
  }, b.createImgTag = function(w, h, x) {
    w = w || 2, h = typeof h > "u" ? w * 4 : h;
    const z = b.getModuleCount() * w + h * 2;
    let E = "";
    return E += "<img", E += ' src="', E += b.createDataURL(w, h), E += '"', E += ' width="', E += z, E += '"', E += ' height="', E += z, E += '"', x && (E += ' alt="', E += X(x), E += '"'), E += "/>", E;
  };
  const X = function(w) {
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
  }, I = function(w) {
    w = typeof w > "u" ? 2 : w;
    const x = b.getModuleCount() * 1 + w * 2, z = w, E = x - w;
    let M, H, Z, W, R;
    const A = {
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
    let U = "";
    for (M = 0; M < x; M += 2) {
      for (Z = Math.floor((M - z) / 1), W = Math.floor((M + 1 - z) / 1), H = 0; H < x; H += 1)
        R = "█", z <= H && H < E && z <= M && M < E && b.isDark(Z, Math.floor((H - z) / 1)) && (R = " "), z <= H && H < E && z <= M + 1 && M + 1 < E && b.isDark(W, Math.floor((H - z) / 1)) ? R += " " : R += "█", U += w < 1 && M + 1 >= E ? V[R] : A[R];
      U += `
`;
    }
    return x % 2 && w > 0 ? U.substring(0, U.length - x - 1) + Array(x + 1).join("▀") : U.substring(0, U.length - 1);
  };
  return b.createASCII = function(w, h) {
    if (w = w || 1, w < 2)
      return I(h);
    w -= 1, h = typeof h > "u" ? w * 2 : h;
    const x = b.getModuleCount() * w + h * 2, z = h, E = x - h;
    let M, H, Z, W;
    const R = Array(w + 1).join("██"), A = Array(w + 1).join("  ");
    let V = "", U = "";
    for (M = 0; M < x; M += 1) {
      for (Z = Math.floor((M - z) / w), U = "", H = 0; H < x; H += 1)
        W = 1, z <= H && H < E && z <= M && M < E && b.isDark(Z, Math.floor((H - z) / w)) && (W = 0), U += W ? R : A;
      for (Z = 0; Z < w; Z += 1)
        V += U + `
`;
    }
    return V.substring(0, V.length - 1);
  }, b.renderTo2dContext = function(w, h) {
    h = h || 2;
    const x = b.getModuleCount();
    for (let z = 0; z < x; z++)
      for (let E = 0; E < x; E++)
        w.fillStyle = b.isDark(z, E) ? "black" : "white", w.fillRect(E * h, z * h, h, h);
  }, b;
};
El.stringToBytes = function(n) {
  const a = [];
  for (let r = 0; r < n.length; r += 1) {
    const i = n.charCodeAt(r);
    a.push(i & 255);
  }
  return a;
};
El.createStringToBytes = function(n, a) {
  const r = (function() {
    const s = gw(n), c = function() {
      const p = s.read();
      if (p == -1) throw "eof";
      return p;
    };
    let f = 0;
    const u = {};
    for (; ; ) {
      const p = s.read();
      if (p == -1) break;
      const v = c(), b = c(), g = c(), y = String.fromCharCode(p << 8 | v), S = b << 8 | g;
      u[y] = S, f += 1;
    }
    if (f != a)
      throw f + " != " + a;
    return u;
  })(), i = 63;
  return function(s) {
    const c = [];
    for (let f = 0; f < s.length; f += 1) {
      const u = s.charCodeAt(f);
      if (u < 128)
        c.push(u);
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
}, ur = {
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
  ], a = 1335, r = 7973, i = 21522, s = {}, c = function(f) {
    let u = 0;
    for (; f != 0; )
      u += 1, f >>>= 1;
    return u;
  };
  return s.getBCHTypeInfo = function(f) {
    let u = f << 10;
    for (; c(u) - c(a) >= 0; )
      u ^= a << c(u) - c(a);
    return (f << 10 | u) ^ i;
  }, s.getBCHTypeNumber = function(f) {
    let u = f << 12;
    for (; c(u) - c(r) >= 0; )
      u ^= r << c(u) - c(r);
    return f << 12 | u;
  }, s.getPatternPosition = function(f) {
    return n[f - 1];
  }, s.getMaskFunction = function(f) {
    switch (f) {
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
        throw "bad maskPattern:" + f;
    }
  }, s.getErrorCorrectPolynomial = function(f) {
    let u = vr([1], 0);
    for (let p = 0; p < f; p += 1)
      u = u.multiply(vr([1, ua.gexp(p)], 0));
    return u;
  }, s.getLengthInBits = function(f, u) {
    if (1 <= u && u < 10)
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
    else if (u < 27)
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
    else if (u < 41)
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
      throw "type:" + u;
  }, s.getLostPoint = function(f) {
    const u = f.getModuleCount();
    let p = 0;
    for (let g = 0; g < u; g += 1)
      for (let y = 0; y < u; y += 1) {
        let S = 0;
        const N = f.isDark(g, y);
        for (let T = -1; T <= 1; T += 1)
          if (!(g + T < 0 || u <= g + T))
            for (let C = -1; C <= 1; C += 1)
              y + C < 0 || u <= y + C || T == 0 && C == 0 || N == f.isDark(g + T, y + C) && (S += 1);
        S > 5 && (p += 3 + S - 5);
      }
    for (let g = 0; g < u - 1; g += 1)
      for (let y = 0; y < u - 1; y += 1) {
        let S = 0;
        f.isDark(g, y) && (S += 1), f.isDark(g + 1, y) && (S += 1), f.isDark(g, y + 1) && (S += 1), f.isDark(g + 1, y + 1) && (S += 1), (S == 0 || S == 4) && (p += 3);
      }
    for (let g = 0; g < u; g += 1)
      for (let y = 0; y < u - 6; y += 1)
        f.isDark(g, y) && !f.isDark(g, y + 1) && f.isDark(g, y + 2) && f.isDark(g, y + 3) && f.isDark(g, y + 4) && !f.isDark(g, y + 5) && f.isDark(g, y + 6) && (p += 40);
    for (let g = 0; g < u; g += 1)
      for (let y = 0; y < u - 6; y += 1)
        f.isDark(y, g) && !f.isDark(y + 1, g) && f.isDark(y + 2, g) && f.isDark(y + 3, g) && f.isDark(y + 4, g) && !f.isDark(y + 5, g) && f.isDark(y + 6, g) && (p += 40);
    let v = 0;
    for (let g = 0; g < u; g += 1)
      for (let y = 0; y < u; y += 1)
        f.isDark(y, g) && (v += 1);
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
})(), vr = function(n, a) {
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
      for (let u = 0; u < s.getLength(); u += 1)
        c[f + u] ^= ua.gexp(ua.glog(i.getAt(f)) + ua.glog(s.getAt(u)));
    return vr(c, 0);
  }, i.mod = function(s) {
    if (i.getLength() - s.getLength() < 0)
      return i;
    const c = ua.glog(i.getAt(0)) - ua.glog(s.getAt(0)), f = new Array(i.getLength());
    for (let u = 0; u < i.getLength(); u += 1)
      f[u] = i.getAt(u);
    for (let u = 0; u < s.getLength(); u += 1)
      f[u] ^= ua.gexp(ua.glog(s.getAt(u)) + c);
    return vr(f, 0).mod(s);
  }, i;
}, $m = (function() {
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
      case ur.L:
        return n[(s - 1) * 4 + 0];
      case ur.M:
        return n[(s - 1) * 4 + 1];
      case ur.Q:
        return n[(s - 1) * 4 + 2];
      case ur.H:
        return n[(s - 1) * 4 + 3];
      default:
        return;
    }
  };
  return r.getRSBlocks = function(s, c) {
    const f = i(s, c);
    if (typeof f > "u")
      throw "bad rs block @ typeNumber:" + s + "/errorCorrectionLevel:" + c;
    const u = f.length / 3, p = [];
    for (let v = 0; v < u; v += 1) {
      const b = f[v * 3 + 0], g = f[v * 3 + 1], y = f[v * 3 + 2];
      for (let S = 0; S < b; S += 1)
        p.push(a(g, y));
    }
    return p;
  }, r;
})(), Wm = function() {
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
}, dw = function(n) {
  const a = we.MODE_NUMBER, r = n, i = {};
  i.getMode = function() {
    return a;
  }, i.getLength = function(f) {
    return r.length;
  }, i.write = function(f) {
    const u = r;
    let p = 0;
    for (; p + 2 < u.length; )
      f.put(s(u.substring(p, p + 3)), 10), p += 3;
    p < u.length && (u.length - p == 1 ? f.put(s(u.substring(p, p + 1)), 4) : u.length - p == 2 && f.put(s(u.substring(p, p + 2)), 7));
  };
  const s = function(f) {
    let u = 0;
    for (let p = 0; p < f.length; p += 1)
      u = u * 10 + c(f.charAt(p));
    return u;
  }, c = function(f) {
    if ("0" <= f && f <= "9")
      return f.charCodeAt(0) - 48;
    throw "illegal char :" + f;
  };
  return i;
}, fw = function(n) {
  const a = we.MODE_ALPHA_NUM, r = n, i = {};
  i.getMode = function() {
    return a;
  }, i.getLength = function(c) {
    return r.length;
  }, i.write = function(c) {
    const f = r;
    let u = 0;
    for (; u + 1 < f.length; )
      c.put(
        s(f.charAt(u)) * 45 + s(f.charAt(u + 1)),
        11
      ), u += 2;
    u < f.length && c.put(s(f.charAt(u)), 6);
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
}, mw = function(n) {
  const a = we.MODE_8BIT_BYTE, r = El.stringToBytes(n), i = {};
  return i.getMode = function() {
    return a;
  }, i.getLength = function(s) {
    return r.length;
  }, i.write = function(s) {
    for (let c = 0; c < r.length; c += 1)
      s.put(r[c], 8);
  }, i;
}, pw = function(n) {
  const a = we.MODE_KANJI, r = El.stringToBytes;
  (function(c, f) {
    const u = r(c);
    if (u.length != 2 || (u[0] << 8 | u[1]) != f)
      throw "sjis not supported.";
  })("友", 38726);
  const i = r(n), s = {};
  return s.getMode = function() {
    return a;
  }, s.getLength = function(c) {
    return ~~(i.length / 2);
  }, s.write = function(c) {
    const f = i;
    let u = 0;
    for (; u + 1 < f.length; ) {
      let p = (255 & f[u]) << 8 | 255 & f[u + 1];
      if (33088 <= p && p <= 40956)
        p -= 33088;
      else if (57408 <= p && p <= 60351)
        p -= 49472;
      else
        throw "illegal char at " + (u + 1) + "/" + p;
      p = (p >>> 8 & 255) * 192 + (p & 255), c.put(p, 13), u += 2;
    }
    if (u < f.length)
      throw "illegal char at " + (u + 1);
  }, s;
}, _h = function() {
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
}, hw = function() {
  let n = 0, a = 0, r = 0, i = "";
  const s = {}, c = function(u) {
    i += String.fromCharCode(f(u & 63));
  }, f = function(u) {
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
}, gw = function(n) {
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
    const u = i >>> s - 8 & 255;
    return s -= 8, u;
  };
  const f = function(u) {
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
}, bw = function(n, a) {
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
  const f = function(v) {
    const b = v;
    let g = 0, y = 0;
    const S = {};
    return S.write = function(N, T) {
      if (N >>> T)
        throw "length over";
      for (; g + T >= 8; )
        b.writeByte(255 & (N << g | y)), T -= 8 - g, N >>>= 8 - g, y = 0, g = 0;
      y = N << g | y, g = g + T;
    }, S.flush = function() {
      g > 0 && b.writeByte(y);
    }, S;
  }, u = function(v) {
    const b = 1 << v, g = (1 << v) + 1;
    let y = v + 1;
    const S = p();
    for (let k = 0; k < b; k += 1)
      S.add(String.fromCharCode(k));
    S.add(String.fromCharCode(b)), S.add(String.fromCharCode(g));
    const N = _h(), T = f(N);
    T.write(b, y);
    let C = 0, K = String.fromCharCode(s[C]);
    for (C += 1; C < s.length; ) {
      const k = String.fromCharCode(s[C]);
      C += 1, S.contains(K + k) ? K = K + k : (T.write(S.indexOf(K), y), S.size() < 4095 && (S.size() == 1 << y && (y += 1), S.add(K + k)), K = k);
    }
    return T.write(S.indexOf(K), y), T.write(g, y), T.flush(), N.toByteArray();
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
}, vw = function(n, a, r) {
  const i = bw(n, a);
  for (let u = 0; u < a; u += 1)
    for (let p = 0; p < n; p += 1)
      i.setPixel(p, u, r(p, u));
  const s = _h();
  i.write(s);
  const c = hw(), f = s.toByteArray();
  for (let u = 0; u < f.length; u += 1)
    c.writeByte(f[u]);
  return c.flush(), "data:image/gif;base64," + c;
};
El.stringToBytes;
function yw({ text: n }) {
  const { size: a, path: r } = B.useMemo(() => {
    const i = El(0, "M");
    i.addData(n), i.make();
    const s = i.getModuleCount();
    let c = "";
    for (let f = 0; f < s; f++)
      for (let u = 0; u < s; u++) i.isDark(f, u) && (c += `M${u} ${f}h1v1h-1z`);
    return { size: s, path: c };
  }, [n]);
  return /* @__PURE__ */ D.jsxs(
    "svg",
    {
      viewBox: `-4 -4 ${a + 8} ${a + 8}`,
      shapeRendering: "crispEdges",
      role: "img",
      "aria-label": "Pairing QR code",
      "data-testid": "pair-qr",
      className: "h-44 w-44 shrink-0 rounded-ui",
      children: [
        /* @__PURE__ */ D.jsx("rect", { x: -4, y: -4, width: a + 8, height: a + 8, fill: "#fff" }),
        /* @__PURE__ */ D.jsx("path", { d: r, fill: "#000" })
      ]
    }
  );
}
const yr = B.createContext(""), Cc = (n, a) => typeof n == "string" && n.toLowerCase().includes(a);
function xw({ title: n, description: a, children: r, testId: i, ariaLabel: s }) {
  const c = B.useContext(yr), f = c !== "" && Cc(n, c);
  return (
    // While searching, a group with no matching row (and no matching title) hides itself.
    /* @__PURE__ */ D.jsxs("section", { className: c && !f ? "mb-8 not-has-[[data-setting-row]]:hidden" : "mb-8", "data-testid": i, "aria-label": s, children: [
      n && /* @__PURE__ */ D.jsx("h3", { className: `m-0 text-[0.9rem] font-medium text-fg ${a ? "mb-1" : "mb-3"}`, children: n }),
      a && /* @__PURE__ */ D.jsx("p", { className: "m-0 mb-3 text-[0.8rem] text-subtext-0", children: a }),
      /* @__PURE__ */ D.jsx("div", { className: "rounded-ui bg-surface-0 px-4", children: /* @__PURE__ */ D.jsx(yr.Provider, { value: f ? "" : c, children: r }) })
    ] })
  );
}
const ww = /* @__PURE__ */ new Set(["input", "select", "textarea"]), _w = (n, a) => {
  if (!B.isValidElement(n) || typeof n.type != "string" || !ww.has(n.type)) return n;
  const r = n.props;
  return r["aria-label"] || r["aria-labelledby"] ? n : B.cloneElement(n, { "aria-labelledby": a });
};
function kw({ title: n, description: a, children: r, testId: i }) {
  const s = B.useContext(yr), c = B.useId();
  return s && !Cc(n, s) && !Cc(a, s) ? null : /* @__PURE__ */ D.jsxs("div", { "data-setting-row": !0, "data-testid": i, className: "flex items-center justify-between gap-6 py-[0.8rem] max-[700px]:flex-wrap max-[700px]:gap-y-2", children: [
    /* @__PURE__ */ D.jsxs("div", { className: "min-w-0 max-[700px]:flex-1 max-[700px]:basis-56", children: [
      /* @__PURE__ */ D.jsx("div", { id: c, className: "text-[0.85rem] text-fg", children: n }),
      a && /* @__PURE__ */ D.jsx("div", { className: "mt-[0.15rem] text-[0.75rem] text-subtext-0", children: a })
    ] }),
    r && /* @__PURE__ */ D.jsx("div", { className: "flex shrink-0 items-center gap-2", children: B.Children.map(r, (f) => _w(f, c)) })
  ] });
}
function Sw({ checked: n, onChange: a, testId: r, label: i, disabled: s }) {
  return /* @__PURE__ */ D.jsx(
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
const Ew = () => B.useContext(yr), Nw = {
  select: Wc,
  selectHost: kx,
  input: Sx,
  inputPort: Ex,
  inputWide: Nx,
  addRow: zx,
  list: Tx,
  hostRow: Mx,
  name: jx,
  addr: Ax,
  muted: wx,
  empty: _x,
  primary: Ox,
  secondary: Rx,
  danger: Dx,
  catalogToggle: xx
};
//! State the host keeps for a resource rather than for one view of it (`useResourceState`, `@perch/sdk` 1.4): a
//! review's unsent commit message and comment, its pending batch and its operation id, keyed by the screen's
//! own name for the resource (`review:<workspace>:commit`). Every view and copy that names the same key shares the
//! value, and it outlives a reload or swap of the screen's code, a released hidden copy and the phone/desktop
//! layouts trading places. In memory: a page reload starts empty (durable drafts live in their own services).
const zw = 512, yn = globalThis.__perchResources ??= /* @__PURE__ */ new Map(), pr = /* @__PURE__ */ new Map();
function kh(n, a) {
  yn.delete(n), yn.set(n, a);
  for (const r of yn.keys()) {
    if (yn.size <= zw) break;
    pr.get(r)?.size || yn.delete(r);
  }
}
function Tw(n, a) {
  return yn.has(n) ? yn.get(n) : a;
}
function Cw(n, a, r) {
  const i = Tw(n, r), s = typeof a == "function" ? a(i) : a;
  if (!(yn.has(n) && Object.is(s, i))) {
    kh(n, s);
    for (const c of [...pr.get(n) ?? []]) c();
  }
}
function Mw(n, a) {
  if (typeof n != "string" || !n) throw new Error("useResourceState needs a non-empty key.");
  yn.has(n) || kh(n, a);
  const r = B.useCallback((c) => {
    const f = pr.get(n) ?? /* @__PURE__ */ new Set();
    return pr.set(n, f), f.add(c), () => {
      f.delete(c), f.size || pr.delete(n);
    };
  }, [n]), i = B.useSyncExternalStore(r, () => yn.get(n)), s = B.useCallback((c) => Cw(n, c, a), [n]);
  return [i, s];
}
const jw = "[--radius:var(--radius-pane)] rounded-soft bg-surface-1/70 shadow-[0_6px_20px_rgba(0,0,0,0.3)] backdrop-blur-xl backdrop-saturate-150", Aw = "hover:bg-transparent hover:text-subtext-0 active:bg-surface-1 active:text-fg";
function Ow(n, a = 48, r) {
  const i = r?.replace(/\/+$/, ""), s = i && n === i ? "~" : i && n.startsWith(`${i}/`) ? `~${n.slice(i.length)}` : n;
  if (s.length <= a) return s;
  const [c = "", ...f] = s.split("/"), u = [f.pop() ?? ""];
  for (; f.length && `${c}/…/${f[f.length - 1]}/${u.join("/")}`.length <= a; ) u.unshift(f.pop());
  const p = u.join("/"), v = a - c.length - 3;
  if (p.length <= v) return `${c}/…/${p}`;
  const b = Math.max(1, Math.floor((v - 1) / 2));
  return `${c}/…/${p.slice(0, Math.max(1, v - 1 - b))}…${p.slice(-b)}`;
}
//! The native `ws.ts` for the web's chat modules (`chatSession.ts` and what it imports): no socket of its own. A message
//! goes to the core through the window (`perch.chatExchange`): the agent's `agent.ui.*` and any that carries an input
//! lease (`generation`) on the agent tab's own terminal connection, which holds that lease, and the rest on the
//! window's. The core's reply comes back to the modules' `onMessage` listeners under the request id they sent.
const Mc = /* @__PURE__ */ new Set(), Fm = /* @__PURE__ */ new Set(), Rw = (n) => n.type.startsWith("agent.ui.") || Object.hasOwn(n, "generation");
function as(n) {
  for (const a of [...Mc])
    try {
      a(n);
    } catch (r) {
      console.error(`chat: ${r?.message ?? r}`);
    }
}
let Im = null;
function Dw() {
  const n = dt().chatBroadcasts(Im);
  Im = n.seq;
  for (const a of n.messages) as(a);
}
async function tu(n) {
  const a = await dt().chatExchange(n.sessionId ?? "", n, Rw(n));
  return a && typeof a == "object" && n.requestId !== void 0 ? { ...a, requestId: n.requestId } : a;
}
const Xt = {
  send(n) {
    tu(n).then(as, (a) => {
      n.requestId !== void 0 && as({ type: "error", requestId: n.requestId, message: String(a?.message ?? a) });
    });
  },
  onMessage(n) {
    return Mc.add(n), () => Mc.delete(n);
  },
  // ponytail: the window's connection drops are not told here; a request the core never answers times out as the
  // web's does. Tell these listeners from `chatStore().connected` if a module needs the drop itself.
  onConnectionChange(n) {
    return Fm.add(n), () => Fm.delete(n);
  }
};
//! The native `store` for the web's chat modules: the parts of the web's Zustand store they read (`usePerchStore`),
//! from the window's own data (`perch.chatStore()`), plus the composer's commands (`commands.list`) asked here.
let hr = {};
const ic = /* @__PURE__ */ new Set(), jc = /* @__PURE__ */ new Set(), Bw = () => {
  for (const n of [...jc]) n();
};
function Hw(n) {
  !n || ic.has(n) || (ic.add(n), tu({ type: "commands.list", sessionId: n }).then((a) => {
    a?.type === "commands.list" && (hr = { ...hr, [n]: { claude: a.claude ?? [], codex: a.codex ?? [], pi: a.pi ?? [], omp: a.omp ?? [] } }, Bw());
  }, () => ic.delete(n)));
}
const Uw = (n) => {
  dt().command("session.open", { id: n });
};
let Ri = null;
function Sh() {
  const n = dt().chatStore();
  if (Ri?.window === n && Ri.commands === hr) return Ri.state;
  const a = {
    connected: n.connected,
    sessions: n.sessions,
    activeHostId: "local",
    workspaceProjects: n.workspaceProjects,
    serverInfo: { capabilities: n.capabilities },
    workspaceCapabilitiesByHost: n.hostCapabilities,
    sessionCommands: hr,
    fetchCommands: Hw,
    switchSession: Uw
  };
  return Ri = { window: n, commands: hr, state: a }, a;
}
function qw(n) {
  jc.add(n);
  const a = dt().subscribe(n);
  return () => {
    jc.delete(n), a();
  };
}
function Ut(n) {
  return B.useSyncExternalStore(qw, () => n(Sh()));
}
Ut.getState = Sh;
//! The native `agentTerminals.ts`: the chat does not open a terminal of its own. It rides on the one its tab already
//! attached (`perch.chatView`: attached, who holds the input), so switching between the tab's Chat and Terminal opens,
//! releases and resizes nothing, and typing in either is one input lease (the window fills a frame's `generation`).
function Lw(n) {
  return dt().chatView(n)?.controlling ? null : void 0;
}
function Gw(n) {
  return B.useSyncExternalStore((a) => dt().subscribe(a), () => !dt().chatView(n)?.down);
}
function Yw(n, a, r, i, s, c, f) {
  let u = !1, p = !1, v = null, b = !1, g;
  const y = new Promise((T) => {
    g = T;
  }), S = () => {
    if (u) return;
    Dw();
    const T = dt().chatView(n);
    T !== v && (v = T, cs(() => {
      !p && T.live && (p = !0, s(n, T.lifecycle ?? {}, ""), g()), p && f(T.lifecycle, T.controlling, !1);
    }), T.exited && !b && as({ type: "terminal.exit", terminalId: n }), b = T.exited);
  }, N = dt().subscribe(S);
  return S(), {
    ready: y,
    release: () => {
      u = !0, N();
    },
    takeControl: async (T = !1) => {
      const C = dt().chatView(n);
      u || C.controlling || T && C.inputElsewhere || dt().chatTakeControl(n);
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
class Yi extends Error {
  constructor(a, r = !1) {
    super(a), this.uncertain = r;
  }
}
function Pm(n, a, r, i, s) {
  const c = i.filter(([f, u]) => s.get(f)?.[0] !== u).map(([f]) => f);
  if (c.length) for (const [f, u, p] of dt().chatParts(n, a, r, c)) s.set(f, [u, p]);
  if (s.size > i.length) {
    const f = new Set(i.map(([u]) => u));
    for (const u of s.keys()) f.has(u) || s.delete(u);
  }
  return i.map(([f]) => s.get(f)?.[1]).filter((f) => f !== void 0);
}
function Kw(n, a, r) {
  const i = /* @__PURE__ */ new Map(), s = /* @__PURE__ */ new Map();
  let c = null, f = !1;
  const u = () => {
    if (f) return;
    const v = dt().chatFeed(n, a);
    if (!v || v.revision === c) return;
    c = v.revision;
    const b = { ...v.head, messages: Pm(n, a, "messages", v.messages, i) };
    v.head.transcript && (b.transcript = { ...v.head.transcript, blocks: Pm(n, a, "blocks", v.blocks, s) }), cs(() => r(b));
  }, p = dt().subscribe(u);
  return u(), () => {
    f = !0, p();
  };
}
const Vw = 15e3;
let sc = 0;
function Gn(n) {
  return sc >= 32 ? Promise.reject(new Error("Too many pending actions. Wait for the CLI to respond.")) : (sc++, new Promise((a, r) => {
    const i = setTimeout(() => r(new Yi("The CLI has not confirmed this action. Reconnect to inspect the conversation before sending again.", !0)), Vw);
    tu(n).then((s) => {
      s?.type === "error" ? r(new Yi(s.message, s.code === "native_ui_delivery_unconfirmed")) : s?.sessionId !== n.sessionId || s.type === "agent.ui.snapshot" && s.providerId !== n.providerId ? r(new Error("Unexpected native CLI response")) : a(s);
    }, (s) => {
      const c = String(s?.message ?? s);
      r(new Yi(c, !c.includes("Nothing was sent")));
    }).finally(() => {
      clearTimeout(i), sc--;
    });
  }));
}
const Qw = "perch.sendWhileWorking", Xw = () => {
  try {
    return localStorage.getItem(Qw) === "queue" ? "queue" : "steer";
  } catch {
    return "steer";
  }
};
let Zw = Xw();
const tp = /* @__PURE__ */ new Set(), Jw = () => B.useSyncExternalStore((n) => (tp.add(n), () => {
  tp.delete(n);
}), () => Zw), $w = (n, a) => a ? n === "steer" ? "queue" : "steer" : n;
function Qt() {
  if (typeof crypto < "u" && typeof crypto.randomUUID == "function")
    return crypto.randomUUID();
  const n = new Uint8Array(16);
  crypto.getRandomValues(n), n[6] = n[6] & 15 | 64, n[8] = n[8] & 63 | 128;
  const a = Array.from(n, (r) => r.toString(16).padStart(2, "0")).join("");
  return `${a.slice(0, 8)}-${a.slice(8, 12)}-${a.slice(12, 16)}-${a.slice(16, 20)}-${a.slice(20)}`;
}
const Ww = "perch.viewerId";
let Fw;
function Iw() {
  try {
    return sessionStorage.getItem(Ww) ?? void 0;
  } catch {
    return;
  }
}
const Pw = () => Fw ??= Iw() ?? Qt(), Eh = (n) => `${n}@${Pw()}`;
function t4(n, a) {
  return `
${n}
`.includes(`
${a}
`) ? n : n ? `${n}
${a}` : a;
}
const Nh = "perch.nativeDrafts", e4 = 50, n4 = 168 * 36e5;
function zh(n) {
  try {
    const a = JSON.parse(localStorage.getItem(Eh(Nh)) ?? "{}");
    return !a || typeof a != "object" ? {} : Object.fromEntries(Object.entries(a).filter(([, r]) => typeof r?.text == "string" && n - r.at < n4));
  } catch {
    return {};
  }
}
function a4(n, a = Date.now()) {
  const r = zh(a)[n];
  return { text: r?.text ?? "", ...typeof r?.operationId == "string" && r.operationId ? { operationId: r.operationId } : {} };
}
function Th(n, a, r = Date.now(), i) {
  const s = zh(r);
  a.trim() ? s[n] = { text: a, at: r, ...i ? { operationId: i } : {} } : delete s[n];
  const c = Object.entries(s).sort((f, u) => u[1].at - f[1].at).slice(0, e4);
  try {
    localStorage.setItem(Eh(Nh), JSON.stringify(Object.fromEntries(c)));
  } catch {
  }
}
function ep(n, a, r) {
  const i = n.slice(0, Math.max(0, Math.min(a, n.length))), s = i.lastIndexOf(r);
  if (s === -1) return null;
  const c = i.slice(s + r.length);
  return /\s/.test(c) || s > 0 && !/\s/.test(i[s - 1]) ? null : { start: s, query: c };
}
const l4 = 200;
function r4(n, a) {
  const r = a.toLowerCase(), i = [], s = [];
  for (const f of n) {
    const u = f.name.toLowerCase();
    r === "" || u.startsWith(r) ? i.push(f) : u.includes(r) && s.push(f);
  }
  const c = (f, u) => f.name.localeCompare(u.name);
  return i.sort(c), s.sort(c), [...i, ...s].slice(0, l4);
}
function i4(n, a, r, i) {
  const s = n.slice(0, a.start), c = n.slice(a.start + r.length + a.query.length), f = `${r}${i} `;
  return { text: `${s}${f}${c}`, caret: s.length + f.length };
}
const s4 = { claude: ["/"], codex: ["/", "$"], pi: ["/"], omp: ["/"] };
function o4(n, a, r) {
  return n !== "codex" ? !0 : a === "$" ? r === "skill" : r !== "skill";
}
function Ch(n, a, r) {
  const i = ep(n, a, "@");
  let s = null;
  for (const c of s4[r] ?? []) {
    const f = ep(n, a, c);
    f && (c !== "/" || f.start === 0) && (!s || f.start > s.token.start) && (s = { kind: "command", sigil: c, token: f });
  }
  return i && (!s || i.start > s.token.start) ? { kind: "file", sigil: "@", token: i } : s;
}
function c4(n) {
  return /\s/.test(n) ? `"${n}"` : n;
}
function u4(n, a, r) {
  return i4(n, a.token, a.sigil, a.kind === "file" ? c4(r) : r);
}
function d4(n, a) {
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
const f4 = 128, m4 = 64 * 1024, pl = /* @__PURE__ */ new Map(), Ki = /* @__PURE__ */ new Map(), p4 = (n, a) => JSON.stringify([n, a]), np = (n, a) => n?.messages.filter((r) => r.role === "user" && r.text.trim() === a.trim()).length ?? 0;
function xn(n) {
  let a = pl.get(n);
  if (!a) {
    const r = a4(n);
    for (a = { draft: { text: r.text, operationId: r.operationId ?? Qt(), images: [] }, outbox: null, receipts: [], error: null }, pl.set(n, a); pl.size > f4; ) {
      const i = [...pl].find(([, s]) => !s.outbox || s.outbox.phase !== "sending")?.[0];
      if (!i || i === n) break;
      pl.delete(i);
    }
  }
  return a;
}
function on(n, a) {
  pl.set(n, { ...xn(n), ...a });
  for (const r of [...Ki.get(n) ?? []]) r();
}
function h4(n) {
  const a = B.useCallback((r) => {
    const i = Ki.get(n) ?? /* @__PURE__ */ new Set();
    return Ki.set(n, i), i.add(r), () => {
      i.delete(r), i.size || Ki.delete(n);
    };
  }, [n]);
  return B.useSyncExternalStore(a, () => xn(n));
}
function Mh(n, a, r = xn(n).draft.images) {
  if (new TextEncoder().encode(a).length > m4) return !1;
  const i = Qt();
  return on(n, { draft: { text: a, operationId: i, images: r }, error: null }), Th(n, a, void 0, i), !0;
}
function ap(n, a) {
  xn(n).draft.operationId === a && (on(n, { draft: { text: "", operationId: Qt(), images: [] } }), Th(n, ""));
}
async function g4(n, a) {
  const { draft: r, outbox: i } = xn(n);
  if (i?.phase === "sending" || !r.text.trim() && !r.images.length) return { kind: "busy" };
  const s = d4(r.text, r.images.map((u) => u.path)), c = { operationId: r.operationId, text: s, draft: { text: r.text, images: r.images }, phase: "sending", baseline: a.baseline(s) };
  on(n, { outbox: c, error: null });
  const f = () => xn(n).outbox?.operationId === c.operationId;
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
    return ap(n, r.operationId), u.command ? (f() && on(n, { outbox: null }), { kind: "command", command: r.text.trim() }) : (f() && on(n, { outbox: { ...c, phase: "delivered" } }), { kind: "sent" });
  } catch (u) {
    const p = u.message;
    return u instanceof Yi && u.uncertain ? (ap(n, r.operationId), f() && on(n, { outbox: { ...c, phase: "unconfirmed" }, error: p }), { kind: "unconfirmed", error: p }) : (on(n, { ...f() ? { outbox: null } : {}, error: p }), { kind: "failed", error: p });
  }
}
function oc(n, a) {
  const { outbox: r } = xn(n);
  r && (!a || r.operationId === a) && on(n, { outbox: null });
}
function b4(n) {
  const { outbox: a } = xn(n);
  return !a || a.phase !== "unconfirmed" ? !1 : (Mh(n, a.draft.text, a.draft.images), on(n, { outbox: null, error: null }), !0);
}
const v4 = (n) => {
  xn(n).error !== null && on(n, { error: null });
};
function y4(n, a) {
  on(n, { receipts: [...xn(n).receipts, a].slice(-20) });
}
function x4(n, a, r) {
  const [i, s] = B.useState([]);
  return ht(() => {
    if (!r || !n || a === null) {
      s([]);
      return;
    }
    const c = Qt();
    let f = !1;
    const u = Xt.onMessage((v) => {
      f || !("requestId" in v) || v.requestId !== c || (f = !0, s(v.type === "fs.search.result" ? v.entries.filter((b) => b.kind === "file") : []));
    }), p = setTimeout(() => Xt.send({ type: "fs.search", requestId: c, workspaceId: n, query: a }), 120);
    return () => {
      f = !0, clearTimeout(p), u();
    };
  }, [n, a, r]), i;
}
const w4 = 20;
function _4({ text: n, caret: a, sessionId: r, providerId: i, enabled: s }) {
  const c = s ? Ch(n, a, i) : null, [f, u] = B.useState(null), [p, v] = B.useState(0);
  ht(() => {
    c || u(null);
  }, [c]);
  const b = c && f !== c.token.start ? c : null, g = Ut((q) => q.sessions.find((X) => X.id === r)), y = Ut((q) => q.sessionCommands[r]), S = Ut((q) => q.fetchCommands), N = g?.hostId ?? "local", T = Ut((q) => N === "local" ? q.serverInfo?.capabilities : q.workspaceCapabilitiesByHost[N]);
  ht(() => {
    b?.kind === "command" && S(r);
  }, [b?.kind, r, S]);
  const C = b?.token.query ?? "", K = x4(g?.workspaceId, b?.kind === "file" && C !== "" ? C : null, T?.includes("fs.search") === !0), k = B.useMemo(() => {
    if (!b) return [];
    if (b.kind === "file") return K.slice(0, w4).map((X) => ({ key: X.path, label: X.path }));
    const q = (y?.[i] ?? []).filter((X) => o4(i, b.sigil, X.kind));
    return r4(q, C).map((X) => {
      const I = [X.argumentHint, X.description].filter(Boolean).join("  ");
      return { key: X.name, label: `${b.sigil}${X.name}`, ...I ? { detail: I } : {} };
    });
  }, [b, K, y, i, C]);
  return ht(() => {
    v(0);
  }, [b?.kind, C, k.length]), {
    open: b !== null && k.length > 0,
    items: k,
    active: p,
    setActive: v,
    label: b?.kind === "file" ? "Files" : "Commands",
    dismiss: () => {
      c && u(c.token.start);
    },
    move: (q) => v((X) => (X + q + k.length) % k.length),
    /** The text after picking item `index`, or null when no menu is open. */
    pick: (q) => b && k[q] ? u4(n, b, k[q].key) : null
  };
}
//! The native `gitReviewStore.ts` for the chat: only whether a workspace's Git can be asked (`useLastTurnChanges`).
function k4(n, a = Ut.getState()) {
  const r = a.sessions.find((s) => s.workspaceId === n)?.hostId ?? "local", i = r === "local" ? a.serverInfo?.capabilities : a.workspaceCapabilitiesByHost[r];
  return a.connected && i?.includes("git.status") === !0;
}
function S4(n, a, r, i) {
  const [s, c] = B.useState(null);
  return ht(() => {
    if (i || c(null), !n || !i || !k4(n)) return;
    const f = Qt();
    let u = !1;
    const p = Xt.onMessage((b) => {
      if (u || !("requestId" in b) || b.requestId !== f) return;
      if (u = !0, b.type !== "git.status.result") {
        c(null);
        return;
      }
      const g = b.lastAgentTurn ?? null;
      c(g && g.sessionId === a && (g.state ?? "complete") === "complete" && g.afterRef && g.changedPaths.length ? g : null);
    }), v = setTimeout(() => Xt.send(jh({ type: "git.status", requestId: f, workspaceId: n, sessionId: a }, r)), 600);
    return () => {
      u = !0, clearTimeout(v), p();
    };
  }, [n, a, r, i]), s;
}
function jh(n, a) {
  return a !== "local" ? { ...n, hostId: a } : n;
}
const E4 = 600;
function N4({ sessionId: n, providerId: a, available: r, list: i, revision: s }) {
  const [c, f] = B.useState(null), [u, p] = B.useState(!1), [v, b] = B.useState(!1), g = B.useRef(!1), y = B.useRef(null), S = B.useRef(void 0), N = `${n}:${a}`;
  ht(() => {
    b(!1);
  }, [N]), ht(() => () => window.clearTimeout(S.current), []);
  const T = B.useCallback(() => {
    if (g.current) return;
    g.current = !0, p(!0);
    const Y = i.current;
    y.current = Y ? { height: Y.scrollHeight, top: Y.scrollTop } : null, Gn({ type: "agent.ui.older", requestId: Qt(), sessionId: n, providerId: a }).then((q) => {
      q.type === "agent.ui.older.result" && ((q.outcome === "failed" || q.outcome === "unchanged") && b(!0), window.clearTimeout(S.current), S.current = window.setTimeout(() => {
        y.current = null;
      }, 3e3));
    }).catch(() => {
      b(!0), y.current = null;
    }).finally(() => {
      g.current = !1, p(!1);
    });
  }, [i, n, a]);
  Sl(() => {
    const Y = y.current, q = i.current;
    !Y || !q || q.scrollHeight === Y.height || (q.scrollTop = Y.top + q.scrollHeight - Y.height, y.current = null);
  }, [s, i]);
  const K = typeof IntersectionObserver < "u" && !v, k = K && r && !u;
  return ht(() => {
    const Y = i.current;
    if (!k || !c || !Y) return;
    const q = new IntersectionObserver((X) => {
      X.at(-1)?.isIntersecting && T();
    }, { root: Y, rootMargin: `${E4}px 0px 0px 0px` });
    return q.observe(c), () => q.disconnect();
  }, [k, c, i, T, s]), { sentinelRef: f, loading: u, auto: K, loadNow: () => {
    b(!1), T();
  } };
}
function z4(n, a, r, i, s) {
  const [c, f] = B.useState([]);
  return ht(() => {
    if (!s || !r?.trim()) {
      f([]);
      return;
    }
    let u = !0;
    const p = setTimeout(() => {
      Gn({ type: "agent.ui.find", requestId: Qt(), sessionId: n, providerId: a, query: r }).then((v) => {
        u && v.type === "agent.ui.found" && f(v.blocks);
      }).catch(() => {
        u && f([]);
      });
    }, 150);
    return () => {
      u = !1, clearTimeout(p);
    };
  }, [n, a, r, i, s]), c;
}
const T4 = "inbound.v1", C4 = 5e3, M4 = 3e4, lp = { mode: "accept", held: [] }, vl = /* @__PURE__ */ new Map(), Ac = /* @__PURE__ */ new Set(), yl = /* @__PURE__ */ new Map(), Ah = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look again before trying twice." };
Xt.onMessage((n) => {
  if (n.type === "inbound.state") {
    const a = n.mode === "hold" || n.mode === "refuse" ? n.mode : "accept";
    vl.get(n.requestId)?.(n.error ? null : { mode: a, held: n.held, posts: n.posts ?? [] }), vl.delete(n.requestId);
  } else if (n.type === "inbound.changed")
    for (const a of Ac) a(n.sessionId);
  else n.type === "inbound.act.result" && (yl.get(n.requestId)?.({ outcome: n.outcome, reason: n.reason, count: n.count }), yl.delete(n.requestId));
});
Xt.onConnectionChange((n) => {
  if (!n) {
    for (const [a, r] of vl)
      r(null), vl.delete(a);
    for (const [a, r] of yl)
      yl.delete(a), r(Ah);
  }
});
function j4(n) {
  const a = Qt();
  return new Promise((r) => {
    vl.set(a, r), setTimeout(() => {
      vl.delete(a) && r(null);
    }, C4);
    const i = Ut.getState().serverInfo?.capabilities?.includes("bots.v1") ?? !1;
    Xt.send({ type: "inbound.get", requestId: a, sessionId: n, ...i ? { bots: !0 } : {} });
  });
}
function A4(n) {
  const a = Qt();
  return new Promise((r) => {
    yl.set(a, r), setTimeout(() => {
      yl.delete(a) && r(Ah);
    }, M4), Xt.send({ type: "inbound.act", requestId: a, ...n });
  });
}
function O4() {
  return Ut((n) => n.serverInfo?.capabilities?.includes(T4) === !0);
}
function R4(n) {
  const a = Ut((v) => v.connected), r = Ut((v) => (v.sessions.find((b) => b.id === n)?.hostId ?? "local") === "local"), i = O4(), [s, c] = B.useState({ sessionId: n, state: lp }), f = a && r && i, u = B.useRef(!0);
  ht(() => (u.current = !0, () => {
    u.current = !1;
  }), []);
  const p = B.useCallback(() => {
    f && j4(n).then((v) => {
      u.current && v && c({ sessionId: n, state: v });
    });
  }, [f, n]);
  return ht(() => {
    p();
  }, [p]), ht(() => {
    if (!f) return;
    const v = (b) => {
      b === n && p();
    };
    return Ac.add(v), () => {
      Ac.delete(v);
    };
  }, [f, n, p]), { state: f && s.sessionId === n ? s.state : lp, refresh: p };
}
const D4 = "crew.v1", B4 = 250, H4 = 5e3, U4 = 5e3, xl = /* @__PURE__ */ new Map();
Xt.onMessage((n) => {
  n.type === "crew.state" && (xl.get(n.requestId)?.(n.error ? null : n.rows), xl.delete(n.requestId));
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of xl)
    r(null), xl.delete(a);
});
function cc(n) {
  const a = Qt();
  return new Promise((r) => {
    xl.set(a, r), setTimeout(() => {
      xl.delete(a) && r(null);
    }, H4), Xt.send({ type: "crew.get", requestId: a, sessionId: n });
  });
}
const q4 = 45e3, wl = /* @__PURE__ */ new Map(), Oh = { outcome: "not_confirmed", reason: "Perch did not hear back, so it cannot say what happened" };
Xt.onMessage((n) => {
  if (n.type !== "crew.act.result") return;
  const a = n, r = wl.get(a.requestId);
  if (!r) return;
  const i = { outcome: a.outcome, ...a.reason ? { reason: a.reason } : {} };
  a.done ? (wl.delete(a.requestId), r.settle(i)) : r.progress(i);
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of wl)
    wl.delete(a), r.settle(Oh);
});
function L4(n, a = () => {
}) {
  const r = Qt();
  return new Promise((i) => {
    wl.set(r, { progress: a, settle: i }), setTimeout(() => {
      wl.delete(r) && i(Oh);
    }, q4), Xt.send({ type: "crew.act", requestId: r, ...n });
  });
}
function G4(n, a) {
  const i = n.find((s) => s.id === a)?.parentSessionId ?? a;
  return JSON.stringify(n.filter((s) => s.id === i || s.parentSessionId === i).map((s) => [s.id, s.status, s.blocked ?? !1, s.unseen ?? !1, s.title]));
}
function Y4(n) {
  const a = Ut((g) => g.connected), r = Ut((g) => (g.sessions.find((y) => y.id === n)?.hostId ?? "local") === "local"), i = Ut((g) => g.serverInfo?.capabilities?.includes(D4) === !0), s = Ut((g) => g.sessions), c = B.useMemo(() => G4(s, n), [s, n]), [f, u] = B.useState({ sessionId: n, rows: [] }), p = a && r && i, v = B.useRef(!0);
  ht(() => (v.current = !0, () => {
    v.current = !1;
  }), []);
  const b = B.useCallback(() => {
    p && cc(n).then((g) => {
      v.current && g && u({ sessionId: n, rows: g });
    });
  }, [p, n]);
  return ht(() => {
    if (!p) return;
    let g = !0, y;
    const S = setTimeout(() => {
      cc(n).then((N) => {
        !g || !N || (u({ sessionId: n, rows: N }), N.some((T) => T.branch && !T.pr) && (y = setTimeout(() => void cc(n).then((T) => {
          g && T && u({ sessionId: n, rows: T });
        }), U4)));
      });
    }, B4);
    return () => {
      g = !1, clearTimeout(S), clearTimeout(y);
    };
  }, [p, n, c]), { rows: p && f.sessionId === n ? f.rows : [], refresh: b };
}
const K4 = "suggestions.v1", V4 = 150, Q4 = 5e3, X4 = 12e4, _l = /* @__PURE__ */ new Map(), Oc = /* @__PURE__ */ new Set();
Xt.onMessage((n) => {
  if (n.type === "suggestions.state")
    _l.get(n.requestId)?.(n.error ? null : n.cards), _l.delete(n.requestId);
  else if (n.type === "suggestions.changed")
    for (const a of Oc) a(n.sessionId);
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of _l)
    r(null), _l.delete(a);
});
function rp(n) {
  const a = Qt();
  return new Promise((r) => {
    _l.set(a, r), setTimeout(() => {
      _l.delete(a) && r(null);
    }, Q4), Xt.send({ type: "suggestions.get", requestId: a, sessionId: n });
  });
}
const kl = /* @__PURE__ */ new Map(), Rh = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look at the card before trying again." };
Xt.onMessage((n) => {
  n.type === "suggestion.act.result" && (kl.get(n.requestId)?.({ outcome: n.outcome, reason: n.reason, results: n.results }), kl.delete(n.requestId));
});
Xt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of kl)
    kl.delete(a), r(Rh);
});
function Z4(n) {
  const a = Qt();
  return new Promise((r) => {
    kl.set(a, r), setTimeout(() => {
      kl.delete(a) && r(Rh);
    }, X4), Xt.send({ type: "suggestion.act", requestId: a, ...n });
  });
}
function J4(n) {
  const a = Ut((b) => b.connected), r = Ut((b) => (b.sessions.find((g) => g.id === n)?.hostId ?? "local") === "local"), i = Ut((b) => b.serverInfo?.capabilities?.includes(K4) === !0), s = Ut((b) => JSON.stringify(b.sessions.filter((g) => g.parentSessionId === n).map((g) => [g.id, g.status, g.blocked ?? !1]))), [c, f] = B.useState({ sessionId: n, cards: [] }), u = a && r && i, p = B.useRef(!0);
  ht(() => (p.current = !0, () => {
    p.current = !1;
  }), []);
  const v = B.useCallback(() => {
    u && rp(n).then((b) => {
      p.current && b && f({ sessionId: n, cards: b });
    });
  }, [u, n]);
  return ht(() => {
    if (!u) return;
    let b = !0;
    const g = setTimeout(() => {
      rp(n).then((y) => {
        b && y && f({ sessionId: n, cards: y });
      });
    }, V4);
    return () => {
      b = !1, clearTimeout(g);
    };
  }, [u, n, s]), ht(() => {
    if (!u) return;
    const b = (g) => {
      g === n && v();
    };
    return Oc.add(b), () => {
      Oc.delete(b);
    };
  }, [u, n, v]), { cards: u && c.sessionId === n ? c.cards : [], refresh: v };
}
//! The native `attachments.ts`: a file the window handed the screen (a paste, a drop or a pick, `chat_files.rs`), named
//! by the opaque `handle` the window gave it for that gesture, is staged by the window, which posts it to the core's
//! `upload` endpoint as the web does (`perch.chatUpload`), and comes back as the absolute path `chat.send`'s prompt carries.
const sr = /* @__PURE__ */ new Map();
function $4(n) {
  const [a, r] = B.useState(() => sr.get(n));
  return ht(() => {
    if (sr.has(n)) {
      r(sr.get(n));
      return;
    }
    r(void 0);
    let i = !0;
    return dt().chatPicture(n).then((s) => {
      sr.set(n, s), i && r(s);
    }, () => {
      sr.set(n, null), i && r(null);
    }), () => {
      i = !1;
    };
  }, [n]), a;
}
async function W4(n, a) {
  if (typeof a?.handle != "string") throw new Error(`${a?.name ?? "This file"} cannot be attached: the window has no copy of it.`);
  const r = await dt().chatUpload(n, a.handle);
  return { path: r.path, name: r.name || a.name, id: `${Date.now()}-${Math.random().toString(36).slice(2)}` };
}
function F4(n) {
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
async function ip(n, a) {
  const r = await n;
  if (r.type !== "agent.ui.result" || !r.accepted) throw new Error(a);
}
function I4({ sessionId: n, providerId: a, terminalProviderId: r = a, caret: i = 0, listRef: s, find: c = null }) {
  const f = Ut((it) => it.connected), u = Gw(n), p = f && u, v = Jw(), b = p4(n, a), g = h4(b), { text: y, images: S } = g.draft, N = g.outbox, [T, C] = B.useState(0), K = B.useRef(y);
  K.current = y;
  const k = B.useRef(S);
  k.current = S;
  const Y = B.useRef(null), q = B.useRef(null), X = Ut((it) => it.sessions.find((_t) => _t.id === n)), I = Ut((it) => it.activeHostId), w = X?.hostId ?? I, h = X?.workspaceId, x = X?.cwd, z = Ut((it) => X?.cwd ? it.workspaceProjects.some((vt) => vt.id === X.projectId && F4(vt)) ? "Quickchat" : X.cwd.replace(/\/+$/, "").split("/").pop() || X.cwd : ""), E = Ut((it) => w === "local" ? it.serverInfo?.capabilities : it.workspaceCapabilitiesByHost[w]), M = E?.includes("fs.links") === !0, H = E?.includes("agent.ui.options") === !0, { rows: Z, refresh: W } = Y4(n), R = Ut((it) => it.serverInfo?.capabilities?.includes("crew.actions.v1") === !0), { cards: A } = J4(n), { state: V } = R4(n), U = B.useMemo(() => M && h ? { workspaceId: h, hostId: w } : void 0, [M, h, w]), [G, j] = B.useState(null), [F, tt] = B.useState(null), [lt, rt] = B.useState(!1), [ft, St] = B.useState(!1), [Wt, bt] = B.useState(!1), [cn, un] = B.useState(!1), [Ne, ze] = B.useState(!1), Oe = B.useRef(null);
  Oe.current = G;
  const [ha, dn] = B.useState(null), Pe = ha ?? g.error, qt = B.useCallback((it) => {
    dn(it), it === null && v4(b);
  }, [b]), [Nl, fn] = B.useState(null), [Ua, wn] = B.useState(0), [Pt, ga] = B.useState(!1), ba = B.useRef(null), _n = B.useRef(null), Te = () => _n.current ? Lw(_n.current) : void 0;
  ht(() => {
    if (!p) {
      rt(!1);
      return;
    }
    let it = !1, _t = !1;
    j(null), qt(null), rt(!1), St(!1), bt(!1), ga(!1);
    const vt = Kw(n, a, (Zt) => {
      it || j(Zt);
    }), Gt = Yw(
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
      Zt.type === "terminal.exit" && Zt.terminalId === _n.current && !it && (ga(!0), rt(!1), j(null), qt("The CLI exited. Switch to CLI view to restart it."));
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
  }, [p, n, a, r, Ua, qt]), ht(() => {
    N && N.phase !== "sending" && np(G, N.text) > N.baseline && oc(b, N.operationId);
  }, [G, N, b]), ht(() => {
    if (N?.phase !== "delivered") return;
    const it = setTimeout(() => oc(b, N.operationId), 8e3);
    return () => clearTimeout(it);
  }, [N, b]);
  const kn = B.useCallback((it, _t = k.current) => {
    Mh(b, it, _t) && (K.current = it, k.current = _t);
  }, [b]), Re = lt && !!G && !G.running && !G.blocked;
  ht(() => {
    !Re || q.current === b || (q.current = b, Y.current = null, Gn({ type: "agent.ui.draft", requestId: Qt(), sessionId: n, providerId: a }).then((it) => {
      if (it.type !== "agent.ui.drafted" || !it.text) return;
      Y.current = it.text;
      const _t = t4(K.current, it.text);
      _t !== K.current && kn(_t);
    }).catch(() => {
    }));
  }, [Re, b, n, a, kn]);
  const Yn = _4({ text: y, caret: i, sessionId: n, providerId: a, enabled: p && lt && !!G }), Nr = !!G && !G.running && G.messages.length > 0, Sn = S4(h, n, w, Nr), zr = B.useCallback((it) => new Promise((_t, vt) => {
    if (!Sn || !h) {
      vt(new Error("No turn to compare."));
      return;
    }
    const Gt = Qt(), En = Xt.onMessage((Zt) => {
      !("requestId" in Zt) || Zt.requestId !== Gt || (En(), Zt.type === "git.diff.result" ? _t(Zt.files) : vt(new Error("This change could not be loaded.")));
    });
    Xt.send(jh({ type: "git.diff", requestId: Gt, workspaceId: h, target: { kind: "compare", base: Sn.beforeRef, ...Sn.afterRef ? { head: Sn.afterRef } : {} }, path: it }, w));
  }), [Sn, h, w]), Tr = B.useRef(null), Cr = N4({ sessionId: n, providerId: a, available: !!G?.canLoadOlder, list: s ?? Tr, revision: G?.revision }), ds = z4(n, a, c, G?.revision, !!G?.transcript);
  async function zl(it) {
    if (it.length) {
      if (w !== "local") {
        qt("Attachments work for sessions on this computer only.");
        return;
      }
      qt(null), C((_t) => _t + it.length);
      for (const _t of it)
        try {
          const vt = await W4(n, _t);
          kn(K.current, [...k.current, { ...vt, file: _t }]);
        } catch (vt) {
          qt(vt.message);
        } finally {
          C((vt) => vt - 1);
        }
    }
  }
  async function fs() {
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
  async function Mr(it = !1) {
    const _t = Te();
    if (_t === void 0 || ft || N?.phase === "sending" || !p || T || !K.current.trim() && !k.current.length) return;
    qt(null), fn(null);
    const vt = await g4(b, {
      sessionId: n,
      providerId: a,
      generation: _t,
      baseline: (Gt) => np(Oe.current, Gt),
      ...Oe.current?.running ? { delivery: $w(v, it) } : {},
      ...Y.current ? { replaces: Y.current } : {}
    });
    (vt.kind === "sent" || vt.kind === "command" || vt.kind === "unconfirmed") && (Y.current = null), vt.kind === "command" && fn(vt.command);
  }
  async function ms(it) {
    const _t = Te();
    if (_t === void 0 || !p) return { ok: !1, reason: "Take control of this chat first" };
    try {
      const vt = await Gn({ type: "agent.ui.prompt", requestId: Qt(), sessionId: n, providerId: a, generation: _t, operationId: Qt(), text: it });
      return vt.type === "agent.ui.result" && vt.accepted ? { ok: !0 } : { ok: !1, reason: "The CLI did not accept the message" };
    } catch (vt) {
      return { ok: !1, reason: vt.message };
    }
  }
  async function Tl(it) {
    const _t = Oe.current?.request, vt = Te();
    if (!(!_t || vt === void 0 || cn || !p)) {
      un(!0), qt(null);
      try {
        await ip(Gn({ type: "agent.ui.answer", requestId: Qt(), sessionId: n, providerId: a, generation: vt, promptId: _t.id, key: it }), "The CLI did not accept this answer."), y4(b, { id: `${_t.id}:${Date.now()}`, title: _t.title, label: _t.options.find((Gt) => Gt.key === it)?.label ?? it });
      } catch (Gt) {
        qt(Gt.message);
      } finally {
        un(!1);
      }
    }
  }
  async function qa(it, _t) {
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
  async function jr() {
    const it = Te();
    if (!(it === void 0 || Wt || !p)) {
      bt(!0), qt(null);
      try {
        await ip(Gn({ type: "agent.ui.cancel", requestId: Qt(), sessionId: n, providerId: a, generation: it }), "The CLI did not accept this action.");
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
    snapshot: G,
    error: Pe,
    setError: qt,
    inputElsewhere: !!F?.inputOwner && !lt,
    canTakeControl: !!F && p && !ft && !Pt,
    takingControl: ft,
    reconnect: () => wn((it) => it + 1),
    hostId: w,
    workspaceId: h,
    folder: x ? { path: x, name: z } : null,
    fileLinks: U,
    whileWorking: v,
    draft: { text: y, images: S },
    outbox: N,
    receipts: g.receipts,
    uploading: T > 0,
    edit: kn,
    send: Mr,
    attach: zl,
    restoreUnconfirmed: () => b4(b) ? (qt(null), !0) : !1,
    dismissOutbox: (it) => oc(b, it),
    ranCommand: Nl,
    dismissRanCommand: () => fn(null),
    takeControl: fs,
    answer: Tl,
    answering: cn,
    stop: jr,
    stopping: Wt,
    options: H ? { changing: Ne, change: qa } : void 0,
    menu: { ...Yn, slashCommands: Ch("/", 1, a) !== null },
    family: {
      rows: Z,
      refresh: W,
      act: R ? (it, _t, vt, Gt) => {
        const En = Te();
        return En === void 0 ? Promise.resolve(va) : L4({ sessionId: n, childSessionId: it, action: _t, generation: En, ...vt ? { text: vt } : {} }, Gt);
      } : void 0
    },
    suggestions: {
      cards: A,
      sendHere: ms,
      act: (it, _t) => {
        const vt = Te();
        return vt === void 0 ? Promise.resolve(va) : Z4({ sessionId: n, cardId: it, generation: vt, ..._t });
      }
    },
    // Deliver and discard go under this chat's input lease, like typing in it; the mode needs none.
    inbound: { state: V, act: (it) => A4({ sessionId: n, ...it, generation: Te() }) },
    lastTurn: Sn,
    loadTurnDiff: zr,
    older: Cr,
    findHits: ds,
    openSession: (it) => Ut.getState().switchSession(it)
  };
}
const P4 = 1500;
function t2({ text: n, className: a, label: r = "Copy message", testId: i = "copy-message" }) {
  const [s, c] = B.useState(!1), f = B.useRef(void 0);
  ht(() => () => window.clearTimeout(f.current), []);
  const u = s ? "Copied" : r;
  return /* @__PURE__ */ D.jsx(
    "button",
    {
      type: "button",
      "data-testid": i,
      "aria-label": u,
      title: u,
      onClick: () => {
        navigator.clipboard?.writeText(n).then(() => {
          c(!0), window.clearTimeout(f.current), f.current = window.setTimeout(() => c(!1), P4);
        }, () => {
        });
      },
      className: Mt("flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-ui bg-transparent text-subtext-0 [border:0] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg", s && "text-green", a),
      children: s ? /* @__PURE__ */ D.jsx(Cy, {}) : /* @__PURE__ */ D.jsx(Ty, {})
    }
  );
}
const Dh = "flex w-full cursor-pointer flex-col items-start gap-[0.1rem] px-[0.75rem] py-[0.35rem] text-left [border:none] [transition:background_0.1s_ease] hover:bg-surface-0", e2 = `${Dh} bg-surface-0`, n2 = `${Dh} bg-transparent`, Bh = "text-[0.82rem] [font-family:var(--font-mono)]", a2 = `${Bh} text-accent`, l2 = `${Bh} text-fg`, r2 = "text-[0.72rem] text-subtext-0";
function i2({ items: n, active: a, label: r, optionId: i, onPick: s, onHover: c }) {
  const f = B.useRef(null);
  return ht(() => {
    f.current?.scrollIntoView({ block: "nearest" });
  }, [a]), /* @__PURE__ */ D.jsx("div", { role: "listbox", "aria-label": r, "data-testid": "native-cli-menu", className: Mt("absolute inset-x-2 bottom-full z-10 mb-1 max-h-56 overflow-y-auto", Sr), children: n.map((u, p) => /* @__PURE__ */ D.jsxs(
    "button",
    {
      id: i(p),
      ref: p === a ? f : void 0,
      type: "button",
      role: "option",
      "aria-selected": p === a,
      className: p === a ? e2 : n2,
      onMouseDown: (v) => {
        v.preventDefault(), s(p);
      },
      onMouseEnter: () => c(p),
      children: [
        /* @__PURE__ */ D.jsx("span", { className: p === a ? a2 : l2, children: u.label }),
        u.detail && /* @__PURE__ */ D.jsx("span", { className: r2, children: u.detail })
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
const s2 = "1.3.0", Hh = (n) => dt().subscribe?.(n) ?? (() => {
}), o2 = qx;
function c2() {
  return typeof globalThis.crypto?.randomUUID == "function" ? globalThis.crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (n) => {
    const a = Math.floor(Math.random() * 16);
    return (n === "x" ? a : a & 3 | 8).toString(16);
  });
}
const Uh = globalThis.perch?.isMac !== !1, Rc = (n) => by(n, dt().isMac !== !1), u2 = (n) => yy(n), d2 = ({ className: n, ...a } = {}) => Mt(wy(a), n), be = ky, qh = (n) => Ec(n), Vi = Sy, f2 = kr, m2 = oh, p2 = (n) => zc[n].color, h2 = (n, a) => dt().shortcutFor?.(n, a) ?? null, Lh = (n) => dt().shortcutLabel?.(n) ?? null, g2 = (n, a) => {
  const r = Lh(a);
  return r ? `${n} (${r})` : n;
};
function b2(n) {
  const a = eu(), r = a?.quickchat?.path;
  return r?.startsWith("/") && (n === void 0 || n === a.hostId) ? r : void 0;
}
const Er = (n, a) => dt().command(n, a ?? {}) !== !1, v2 = (n, a, r) => dt().startSession?.(n, a, r), y2 = globalThis.perch?.pickFolder ? (n) => dt().pickFolder(n) : null;
function Lt(n) {
  const a = B.useRef(n);
  return a.current = n, B.useSyncExternalStore(Hh, () => a.current(dt()));
}
const eu = (n = {}) => Lt((a) => a.navigation({ showTerminals: !!n.showTerminals, sortByAttention: !!n.sortByAttention })), x2 = () => Lt((n) => n.hosts()), w2 = () => Lt((n) => n.sessionFolders());
function _2() {
  const n = Lt((a) => a.addProject?.() ?? k2);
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
const k2 = Object.freeze({ status: "idle" }), Gh = "perch.lastAgentChoice", S2 = Object.freeze({ connected: !1, discovery: !1, state: "ready", choices: [] }), E2 = () => {
  const n = dt().storage?.getItem(Gh);
  return n === "claude" || n === "codex" ? n : "claude";
}, N2 = Object.freeze({ items: [] });
function z2() {
  const n = Lt((a) => a.notifications?.() ?? N2);
  return B.useMemo(() => ({
    items: n.items ?? [],
    open: (a) => dt().command("notification.open", { id: a }),
    dismiss: (a) => dt().command("notification.dismiss", { id: a })
  }), [n]);
}
function T2(n) {
  const a = Lt((s) => s.agentChoices?.(n) ?? S2), [r, i] = B.useState(E2);
  return B.useMemo(() => ({
    connected: !!a.connected,
    discovery: !!a.discovery,
    choices: a.choices ?? [],
    lastChoice: r,
    state: a.state ?? "ready",
    error: a.state === "error" ? a.error : void 0,
    rememberChoice: (s) => {
      s !== "claude" && s !== "codex" || (dt().storage?.setItem(Gh, s), i(s));
    },
    manage: () => dt().command("agents.manage", {})
  }), [a, r]);
}
function C2(n) {
  ht(() => dt().onRequest?.("add-project", n) ?? void 0, [n]);
}
function M2(n) {
  const a = n.map((r) => ({ id: r.id, parentSessionId: r.parentId, session: r }));
  return Ux(a).map((r) => ({ session: r.session, nested: Tc(r, a) }));
}
function j2({ id: n, plain: a, className: r }) {
  const i = Lt((v) => v.session(n));
  if (!i) return null;
  const s = i.state ?? Hx(i), c = zc[s]?.color ?? zc.unknown.color, f = i.provider, u = f === "claude" || f === "claude-agent-teams" || f === "omp", p = a ? Mt("agent-mark", "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full leading-none", r) : Mt("agent-status-dot", `agent-status-dot--${s}`, "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] bg-panel-bg leading-none", r);
  return B.createElement(
    "span",
    { className: p, style: a ? void 0 : { borderColor: c }, "data-provider": f ?? "unknown", title: a ? f ?? "Agent" : `${f ?? "Agent"} · ${s}`, "aria-hidden": "true" },
    B.createElement("span", { className: Mt("inline-flex text-fg", u && "rounded-full bg-[#161616]") }, B.createElement(Yh, { provider: f, size: 14 }))
  );
}
function Yh({ provider: n, size: a = 14 }) {
  const r = dt().agentIcon?.(n, a) ?? null, i = r?.markup ?? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="currentColor"/></svg>';
  return B.createElement("svg", { width: a, height: a, "aria-hidden": "true", "data-agent-icon": n ?? "unknown", "data-perch-markup": i, ...r && r.tint === !1 ? { "data-perch-image": "true" } : {} });
}
const A2 = ({ children: n }) => B.createElement(B.Fragment, null, n);
function O2(n, a) {
  const r = B.useRef(a);
  return r.current = a, ht(() => {
    const i = dt();
    if (!i.openOverlay) throw new Error(`@perch/sdk: the host draws no overlays (perch.openOverlay), so ${n} cannot open`);
    const s = {};
    for (const [f, u] of Object.entries(r.current))
      s[f] = typeof u == "function" ? (...p) => r.current[f]?.(...p) : u;
    const c = i.openOverlay(n, s);
    return () => i.closeOverlay?.(c);
  }, [n]), null;
}
const pa = (n) => function(r) {
  return O2(n, r);
}, R2 = pa("session-menu"), D2 = pa("new-session-menu"), B2 = pa("confirm");
let Kh = null;
const H2 = (n) => {
  Kh = n;
};
function U2(n) {
  return B.createElement(Kh ?? B2, n);
}
function Dc({ className: n = Wc, ...a }) {
  return B.createElement(bx, { ...a, className: n });
}
let Bc = null;
const q2 = (n) => {
  Bc = n;
}, L2 = pa("folder-browser");
function G2(n) {
  return Bc ? B.createElement(Bc, { ...n, browse: (a) => dt().browse(n.hostId, a) }) : B.createElement(L2, n);
}
const Y2 = pa("instructions"), K2 = pa("memory"), Vh = jy, V2 = Ky;
let nu = null;
const Q2 = (n) => {
  nu = n;
};
function X2(n) {
  if (nu) return B.createElement(J2, n);
  const { hostId: a, path: r, className: i } = n, s = B.useRef(null);
  return B.createElement(
    "button",
    {
      type: "button",
      ref: s,
      className: Mt("worktree-menu__btn", oh, i),
      "data-testid": `worktree-menu-${a}-${r}`,
      title: "New workspace (a git worktree)",
      "aria-label": "New workspace",
      "aria-expanded": !1,
      onClick: () => dt().openOverlay?.("worktree", { hostId: a, cwd: r, anchor: s.current?.getBoundingClientRect() })
    },
    B.createElement(ch, null)
  );
}
const Hc = "Perch did not answer.";
function or(n) {
  return n ? n.type === "worktree.error" ? { error: n.message, dirty: !!n.dirty } : n.error ? { error: String(n.error) } : {} : { error: Hc };
}
function Z2(n, a, r = dt()) {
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
const sp = 5 * 6e4;
function Qh(n, a, r, i = dt()) {
  const s = Date.now() + sp;
  let c = !1, f = () => {
  };
  const u = () => {
    c = !0, f(), clearTimeout(v);
  }, p = () => {
    if (!c) {
      if (Date.now() >= s) return u();
      Z2(n, a, i) && (u(), i.startSession?.(n, a, r));
    }
  }, v = setTimeout(u, sp);
  f = i.subscribe?.(p) ?? (() => {
  }), p();
}
function J2({ hostId: n, path: a, className: r, worktrees: i, request: s, parentChoices: c, emptyAgent: f, ...u }) {
  const [p, v] = B.useState(i), b = (H) => !!dt().coreCan?.(H, n), g = eu(), y = `${n}:${a}`, S = B.useMemo(() => {
    if (Array.isArray(c)) return c;
    if (!b("workspace.nest")) return [];
    const H = g?.projects?.find((R) => R.hostId === n && R.repoPath === a), Z = [], W = (R, A) => {
      for (const V of R ?? [])
        A && Z.push({ id: V.id, name: V.name, path: V.path }), W(V.children, !0);
    };
    return W(H?.workspaces, !1), Z;
  }, [c, g, n, a]), N = n === "local" && b("worktree.job"), T = u.setupSupported ?? (n === "local" && b("project.setup.v1") && !!g?.projects?.some((H) => H.hostId === n && H.repoPath === a)), C = Lt((H) => H.worktreeSetup?.(n, a) ?? null), K = u.setup !== void 0 ? u.setup : C, k = u.deleteSupported ?? b("worktree.delete"), Y = u.startFromSupported ?? b("worktree.startFrom"), q = Lt((H) => H.emptyWorkspaceAgent?.() ?? void 0), X = f ?? q ?? void 0, I = Lt((H) => H.worktreeMenuRequest?.() ?? null), w = I?.projectKey === y ? I.nonce : null, h = B.useMemo(() => s ?? (w == null ? null : I), [s, w]), [x, z] = B.useState(h);
  ht(() => {
    h && z(h);
  }, [h]);
  const E = B.useRef({});
  E.current = { background: N, deleteSupported: k, setupSupported: T, projectId: g?.projects?.find((H) => H.hostId === n && H.repoPath === a)?.id };
  const M = B.useMemo(() => {
    const H = (Z, W) => dt().ask(Z, { hostId: n, repoPath: a, ...W });
    return {
      list: async () => {
        const Z = await H("worktree.list", {});
        return Z?.type === "worktree.list.result" && v({ worktrees: Z.worktrees ?? [], defaultRoot: Z.defaultRoot ?? "", baseRef: Z.baseRef, refs: Z.refs ?? [] }), or(Z);
      },
      create: async ({ branch: Z, newBranch: W, path: R, extra: A, agent: V, runSetup: U, setupFolder: G }) => {
        const { background: j, setupSupported: F } = E.current, tt = {
          branch: Z,
          newBranch: !!W,
          path: R ?? null,
          name: A?.name ?? null,
          startFrom: A?.startFrom ?? null,
          parentWorkspaceId: A?.parentWorkspaceId ?? null,
          ...F && U ? { runSetup: U, setupFolder: G ?? null } : {}
        }, lt = await H(j ? "worktree.job.start" : "worktree.create", tt), rt = j ? "worktree.job.started" : "worktree.done";
        if (lt?.type !== rt) return { error: or(lt).error ?? Hc };
        const ft = j ? lt.job?.path : lt.path;
        return V && ft && Qh(n, ft, V), { background: j, setup: j ? void 0 : lt.setup ?? void 0 };
      },
      // Sets (null clears) the project's setup command; runs nothing.
      saveSetup: async (Z, W) => {
        const { projectId: R } = E.current;
        if (!R) return { error: "This folder is not a Project here." };
        try {
          const A = await dt().ask("project.setup", { projectId: R, command: Z ?? null, forAgents: !!W });
          return A?.type === "project.updated" ? {} : { error: or(A).error ?? Hc };
        } catch (A) {
          return { error: String(A?.message ?? A) };
        }
      },
      openSession: (Z) => Er("session.open", { id: Z }),
      remove: async (Z, W) => {
        const R = await H("worktree.remove", { path: Z, force: !!W, deleteBranch: E.current.deleteSupported });
        return { ...or(R), preservedBranch: R?.type === "worktree.done" ? R.preservedBranch ?? void 0 : void 0 };
      },
      deleteBranch: async (Z, W) => or(await H("worktree.branch.delete", { branch: Z, expectedHead: W })),
      open: (Z) => dt().startSession?.(n, Z, "terminal"),
      // The window forgets the request; the screen keeps it until a newer one, as clearing it would re-run (and so
      // cancel) the screen's effect that a measurement put off until the next frame (`measured`).
      takeRequest: () => dt().takeWorktreeRequest?.()
    };
  }, [n, a]);
  return B.createElement(nu, {
    hostId: n,
    cwd: a,
    projectKey: y,
    className: r,
    worktrees: p,
    background: N,
    startFromSupported: Y,
    deleteSupported: k,
    parentChoices: S,
    emptyAgent: X,
    request: x,
    actions: M,
    setupSupported: T,
    setup: K
  });
}
const $2 = (n, a) => {
  if (!dt().followPointer?.(n)) return;
  const r = a.items();
  for (const i of r) i.getBoundingClientRect();
  r[0]?.parentElement?.getBoundingClientRect(), my(n, a);
}, W2 = () => Lt((n) => n.workspaceTabs());
function F2({ visual: n, full: a }) {
  const r = a ? `${n.id}#full` : n.id;
  return ht(() => () => dt().engines?.release("chat-visual", r), [r]), B.createElement("div", { "data-perch-engine": "chat-visual", "data-perch-key": r, role: "img", "aria-label": n.title, "data-testid": "chat-visual-image", className: "size-full" });
}
let I2 = 0;
function op({ text: n, refs: a = "", outer: r, after: i }) {
  const s = dt().markdown, c = B.useMemo(() => `chat-markdown-${++I2}`, []);
  Sl(() => {
    s?.show(c, (n ?? "") + a);
  }, [c, n, a]), ht(() => () => s?.release(c), [c]);
  let { top: f, bottom: u } = Fy(n);
  return i && (f = Math.max(f, 0.5)), B.createElement("div", { className: r ? "message__markdown min-w-0" : "min-w-0", "data-testid": r ? "chat-markdown" : void 0, "data-perch-engine": "chat-markdown", "data-perch-key": c, style: f || u ? { marginTop: `${f}em`, marginBottom: `${u}em` } : void 0 });
}
function P2({ text: n, streaming: a = !1 }) {
  const r = B.useMemo(() => sx(n, a), [n, a]);
  if (r.length === 1 && r[0].kind === "markdown") return B.createElement(op, { text: r[0].text, outer: !0 });
  let i = $c;
  return B.createElement(
    "div",
    { className: "message__markdown min-w-0", "data-testid": "chat-markdown" },
    r.map((s, c) => {
      if (s.kind !== "ui") return B.createElement(op, { key: `markdown-${c}`, text: s.text, refs: s.refs, after: c > 0 });
      const f = i;
      return i = gh(s.blocks, f).left, B.createElement(px, { key: `ui-${c}`, blocks: s.blocks, budget: f });
    })
  );
}
let t_ = 0;
function e_({ path: n, content: a }) {
  const { source: r, truncated: i } = Wy(a ?? ""), s = dt().markdown, c = B.useMemo(() => `markdown-${++t_}`, []);
  return Sl(() => {
    s?.show(c, r);
  }, [c, r]), ht(() => () => s?.release(c), [c]), B.createElement(
    "div",
    { className: "min-h-0 min-w-0 flex-1 overflow-auto px-4 py-3 text-[0.8rem]", style: { display: "flex", flexDirection: "column" }, tabIndex: 0, role: "region", "aria-label": `Rendered preview of ${n}`, "data-testid": "workspace-markdown-preview" },
    i && B.createElement(
      "p",
      { role: "status", className: "mt-0 text-[0.7rem] text-yellow", "data-testid": "workspace-markdown-truncated" },
      `This document is large: only the first ${Li.toLocaleString()} characters are rendered. Switch to Source to see all of it.`
    ),
    B.createElement(
      "div",
      { className: "message__markdown file-markdown", style: { display: "flex", flexDirection: "column", flex: "1 1 0%", minHeight: 0 } },
      B.createElement("div", { "data-perch-engine": "markdown", "data-perch-key": c, className: "min-h-0 min-w-0 flex-1" })
    )
  );
}
const n_ = pa("file-menu"), a_ = /* @__PURE__ */ new Map(), l_ = ["requestTree", "searchFiles", "openFile", "reloadFile", "requestPreview", "updateDraft", "saveFile", "overwriteFile", "setWrap"];
function r_(n, a = {}) {
  const r = Lt((y) => y.workspaceFiles(n)), i = !!a.git, s = r.git?.entries, c = B.useMemo(() => i && s?.length ? aw(s) : a_, [s, i]), f = r.trees?.[""]?.state === "ready", { isGit: u, ready: p } = r.git ?? {};
  ht(() => {
    i && u && p && f && dt().gitReview?.(n)?.statusState !== "loading" && dt().gitDo("refreshStatus", n).catch(() => {
    });
  }, [i, u, p, f, n]);
  const v = B.useMemo(() => Object.fromEntries(l_.map((y) => [y, (...S) => (dt().filesDo(y, n, ...S), null)])), [n]), b = Lt((y) => !!y.contextBridgeAvailable?.(n)), g = B.useMemo(() => b ? (y) => {
    if (y.kind !== "editor") return dt().askAgent(n, y);
    const S = dt().workspaceFiles(n)?.documents?.[y.path];
    return dt().askAgent(n, { ...y, dirty: S?.content !== S?.savedContent });
  } : void 0, [b, n]);
  return B.useMemo(() => ({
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
const i_ = () => Lt((n) => n.statusLine()), s_ = () => Lt((n) => n.zoom()), o_ = () => Lt((n) => n.paneLook()), c_ = () => Lt((n) => n.keybindings?.() ?? []), u_ = Object.freeze({ usage: Object.freeze([]), updatedAt: 0, spend: null, redeemResult: null });
function d_(n) {
  const a = !!n?.keepFresh, r = Lt((s) => s.statusLine?.().connected ?? !1), i = Lt((s) => s.planUsage?.() ?? u_);
  return ht(() => {
    if (!a || !r) return;
    let s;
    const c = () => {
      dt().command("usage.get"), s = setTimeout(c, 18e4);
    };
    return c(), () => clearTimeout(s);
  }, [a, r]), i;
}
const f_ = () => dt().command("usage.get", { force: !0 }), m_ = (n) => dt().command("usage.redeemReset", { accountId: n }), p_ = () => Er("app.zoom_reset"), h_ = {
  focused: "bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] hover:bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] text-fg font-semibold",
  visible: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg",
  hidden: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg"
}, g_ = (n, a, r) => dt().beginTabDrag?.(n, a, r);
function b_(n) {
  ht(() => dt().onRequest?.("new-tab", n) ?? void 0, [n]);
}
const v_ = (n) => Er("browser.open", { workspaceId: n }), y_ = (n, a) => Er("file.open", { workspaceId: n, path: a }), x_ = () => null, w_ = () => null, __ = pa("new-file"), k_ = [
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
], S_ = /* @__PURE__ */ new Set(["discardPreview", "commitPreview", "previewBatch", "sendBatch"]);
function E_(n) {
  const a = {};
  for (const r of k_)
    a[r] = (...i) => {
      const s = dt().gitDo(r, n, ...i);
      return S_.has(r) ? s.then((c) => c ?? null, () => null) : (s.catch?.((c) => console.error(`perch: ${r}: ${c?.message ?? c}`)), null);
    };
  return a;
}
function N_(n) {
  const a = Lt((i) => i.gitReview(n)), r = B.useMemo(() => E_(n), [n]);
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
function Xh(n) {
  const { workspaceId: a } = n, r = `diff:${a}:${B.useId()}`, i = dt(), s = B.useRef(null);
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
  const c = Lt((p) => p.gitReview(a)).comments ?? [], f = B.useSyncExternalStore(Hh, () => i.diff.seq(r)), u = B.useRef(n);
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
  }, [f, r]), B.createElement("div", { "data-perch-engine": "diff", "data-perch-key": r, "data-testid": "git-diff", className: n.className ?? "min-h-0 flex-1" });
}
Xh.splitLayout = !0;
function z_(n) {
  return B.createElement(Ix, { ...n, perch: dt() });
}
function T_(n, a) {
  const r = n.selection(a);
  if (r) return r;
  const i = n.value(a), s = i.split(`
`).length - (i.endsWith(`
`) && i.length ? 1 : 0);
  return { text: i, startLine: 1, endLine: Math.max(1, s) };
}
function C_({ onGo: n, onClose: a }) {
  const [r, i] = B.useState(""), s = (c) => {
    c?.preventDefault?.();
    const [f, u] = r.split(":").map((p) => Number.parseInt(p, 10));
    Number.isFinite(f) ? n(f, Number.isFinite(u) ? u : 1) : a();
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
      onChange: (c) => i(c.target.value),
      onKeyDown: (c) => {
        c.key === "Escape" ? (c.preventDefault(), a()) : c.key === "Enter" && s(c);
      }
    }),
    B.createElement("button", { type: "button", className: kr, onClick: s }, "OK")
  );
}
function M_({ value: n, onChange: a, onSave: r, onCaret: i, readOnly: s, wrap: c, label: f, path: u, docKey: p, onAskAgent: v, ref: b }) {
  const g = dt().editor, y = B.useRef(null);
  y.current = { onChange: a, onSave: r, onCaret: i, onAskAgent: v };
  const [S, , N] = String(p).split("\0"), T = !!g && N !== void 0 && /^\d+$/.test(N), C = Lt((x) => T ? x.workspaceFiles(S)?.carets?.[p] ?? null : null);
  ht(() => {
    C && y.current.onCaret?.({ line: C.line, col: C.col });
  }, [C?.line, C?.col]);
  const K = B.useRef(n), [k, Y] = B.useState(null), [q, X] = B.useState(!1), I = () => {
    if (!g || !y.current.onAskAgent) return;
    const { text: x, startLine: z, endLine: E } = T_(g, p);
    y.current.onAskAgent(x, z, E);
  };
  if (B.useImperativeHandle(b, () => ({
    openGoto: () => X(!0),
    focus: () => g?.focus(p),
    askAgent: I
  }), [p]), Sl(() => {
    if (!g) return;
    g.open(p, { path: u, value: n, readonly: !!s, wrap: !!c, label: f }), K.current = n;
    const x = g.watch(p, (z) => {
      for (const E of z)
        if (E.type === "change") {
          const M = g.value(p);
          K.current = M, y.current.onChange?.(M);
        } else E.type === "caret" ? y.current.onCaret?.({ line: E.line, col: E.col }) : E.type === "save" ? y.current.onSave?.() : E.type === "goto" ? X(!0) : E.type === "contextmenu" && Y({ x: E.x, y: E.y });
    });
    return () => {
      x(), g.park(p);
    };
  }, [p]), ht(() => {
    !g || T || n === K.current || (K.current = n, g.setValue(p, n, { external: !0 }));
  }, [p, n]), ht(() => {
    g?.setReadonly(p, !!s);
  }, [p, s]), ht(() => {
    g?.setWrap(p, !!c);
  }, [p, c]), !g)
    return B.createElement("textarea", { className: "h-full min-h-0 w-full flex-1 bg-transparent font-mono text-text", "aria-label": f, value: n, readOnly: s, onChange: (x) => a?.(x.target.value) });
  const w = (x) => () => {
    Y(null), x(), g.focus(p);
  }, h = k ? !!g.selection(p) : !1;
  return B.createElement(
    "div",
    { className: "relative flex h-full min-h-0 min-w-0 flex-1 flex-col", "aria-label": f },
    q && B.createElement(C_, {
      onGo: (x, z) => {
        X(!1), g.goTo(p, x, z), g.focus(p);
      },
      onClose: () => {
        X(!1), g.focus(p);
      }
    }),
    B.createElement("div", { "data-perch-engine": "editor", "data-perch-key": p, className: "min-h-0 min-w-0 flex-1" }),
    k && B.createElement(yx, {
      x: k.x,
      y: k.y,
      readOnly: !!s,
      canUndo: g.canUndo(p),
      canRedo: g.canRedo(p),
      hasSelection: h,
      onClose: () => Y(null),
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
          Y(null), X(!0);
        },
        ...v ? { askAgent: () => {
          Y(null), I();
        } } : {}
      }
    })
  );
}
const j_ = Object.freeze({ pages: [], shownId: null, tabCount: 0 });
function A_(n) {
  const a = Lt((r) => r.browserPages?.(n) ?? j_);
  return B.useMemo(() => {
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
function O_({ pageId: n, active: a }) {
  const r = `drawer
${n}`;
  return ht(() => {
    a && dt().command("browser.focus", { key: r });
  }, [a, r]), B.createElement("div", {
    "data-perch-engine": "browser",
    "data-perch-key": r,
    "data-testid": "browser-page",
    style: { display: "flex", flex: "1 1 0%", minHeight: 0, minWidth: 0 }
  });
}
const ek = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  AgentIcon: Yh,
  BrowserPage: O_,
  ChatVisual: F2,
  Chevron: Pc,
  CloseIcon: zy,
  CodeEditor: M_,
  ConfirmDialog: U2,
  CopyButton: t2,
  DecisionsDialog: V2,
  Dialog: Vh,
  DiffView: Xh,
  EllipsisIcon: Ey,
  FileAsset: z_,
  FileEntryMenu: n_,
  FileIcon: ew,
  FolderBrowser: G2,
  GearIcon: Ny,
  GitMarker: lw,
  HostStateDot: My,
  InstructionsDialog: Y2,
  Markdown: P2,
  MarkdownPreview: e_,
  MemoryDialog: K2,
  ModeSwitch: uw,
  NewFilePrompt: __,
  NewSessionMenu: D2,
  PageIcon: Lx,
  PlusIcon: ch,
  QrCode: yw,
  Select: Dc,
  SessionDot: j2,
  SessionMenu: R2,
  SettingRow: kw,
  SettingsGroup: xw,
  SettingsQuery: yr,
  SlashPopover: i2,
  Slot: A2,
  Submenu: Bx,
  Switch: Sw,
  TabDragLayer: w_,
  TabMenu: x_,
  WorktreeMenu: X2,
  agentStateColor: p2,
  anchoredPopoverStyle: o2,
  assetKind: yh,
  beginReorderDrag: $2,
  beginTabDrag: g_,
  bindHost: hx,
  buttonClass: be,
  cn: Mt,
  drawConfirmationsInPlace: H2,
  drawFolderBrowserInPlace: q2,
  drawWorktreeInPlace: Q2,
  formatPath: Ow,
  ghostButton: f2,
  glassClass: jw,
  iconButton: m2,
  isMac: Uh,
  keyLabel: Rc,
  menuDividerClass: Vi,
  menuItemClass: qh,
  menuPanel: Sr,
  nestSessions: M2,
  newId: c2,
  openBrowserTab: v_,
  openFileTab: y_,
  pickFolder: y2,
  redeemUsageReset: m_,
  refreshUsage: f_,
  resetZoom: p_,
  rowActionClass: d2,
  runCommand: Er,
  segmentClass: u2,
  settingsClass: Nw,
  shortcutFor: h2,
  shortcutLabel: Lh,
  startPaneWhenReady: Qh,
  startSession: v2,
  tabStateClass: h_,
  tapButtonClass: Aw,
  tip: g2,
  useAddProject: _2,
  useAddProjectRequest: C2,
  useAgentChoices: T2,
  useAttachmentPreview: $4,
  useBrowserPages: A_,
  useDismissOnOutsideClick: vh,
  useGitReview: N_,
  useHome: b2,
  useHostSnapshot: Lt,
  useHosts: x2,
  useKeybindings: c_,
  useNativeChat: I4,
  useNavigation: eu,
  useNewTabRequest: b_,
  useNotifications: z2,
  usePaneLook: o_,
  usePlanUsage: d_,
  useResourceState: Mw,
  useSessionFolders: w2,
  useSettingsQuery: Ew,
  useStatusLine: i_,
  useWorkspaceFiles: r_,
  useWorkspaceTabs: W2,
  useZoom: s_,
  version: s2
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
const au = {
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
  au[n] = (a, r) => a[n](r);
const nk = Object.keys(au);
function uc(n, a) {
  for (const [r, i] of Object.entries(a)) {
    const s = au[r];
    if (!s) throw new Error(`the description key ${r} has no GPUI builder`);
    i != null && (n = s(n, i));
  }
  return n;
}
const Da = (n) => ({ clientX: n?.position?.x ?? 0, clientY: n?.position?.y ?? 0, ...Zh(n) }), Zh = (n) => {
  const a = n?.modifiers ?? {};
  return { metaKey: !!a.platform, ctrlKey: !!a.control, shiftKey: !!a.shift, altKey: !!a.alt };
}, Uc = /* @__PURE__ */ new WeakSet(), Qi = /* @__PURE__ */ new WeakSet(), Xi = /* @__PURE__ */ new WeakSet();
function cp(n, a, r) {
  const i = n.pressed, s = Da(r);
  return i && i.x === s.clientX && i.y === s.clientY ? i.id : a;
}
function R_(n, a, r, i) {
  if (n.name) return n.name;
  if (!(a.size || n.hover || n.focus || n.active || n.track_hover && ls.has(n.group) || r || i)) return null;
  const s = n.meta?.attrs["data-testid"];
  return s ? `~${n.id}:${s}` : `~${n.id}`;
}
const Jh = (n) => (n.children ?? []).some((a) => a.kind === "text" ? String(a.text ?? "").trim() !== "" : Jh(a));
function D_(n) {
  const a = n.meta?.attrs;
  return a && (a.title || (n.meta.tag === "button" && a["aria-label"] && !Jh(n) ? a["aria-label"] : "") || a["data-overflow-title"]) || "";
}
const $h = (n, a = !1) => (n.children ?? []).some((r) => r.kind === "text" ? !a || /\s/.test(String(r.text ?? "").trim()) : r.kind === "div" && r.style?.flex_direction !== "row" && r.style?.whitespace !== "nowrap" && $h(r, !0)), Qe = (n) => n.style?.display !== "hidden";
let ls = /* @__PURE__ */ new Set(), hl = null, up = null, dp = "nearest";
const ak = 8;
let B_ = 0;
function H_(n, a, r) {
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
  c.seen = ++B_;
  const f = a.document;
  return f.scrollArea || (f.itemBounds = (u) => {
    for (const p of s.values()) {
      const v = p.ids.indexOf(u);
      if (v >= 0) return p.scroll.item_bounds?.(v) ?? null;
    }
    return null;
  }, f.scrollArea = (u) => {
    const p = s.get(u)?.scroll.scroll_top?.();
    return p?.height ? p : null;
  }), c;
}
function Wh(n, a) {
  for (const r of n.children ?? []) {
    if (r.kind === "text") continue;
    if (r.id === a) return [r];
    const i = Wh(r, a);
    if (i.length) return [r, ...i];
  }
  return [];
}
let qc = null;
const fp = /* @__PURE__ */ new WeakMap();
function Fh(n, a = /* @__PURE__ */ new Set()) {
  let r = fp.get(n);
  if (!r) {
    r = /* @__PURE__ */ new Set();
    for (const { group: i, style: s } of n.group_hover ?? []) "display" in s && r.add(i);
    for (const i of n.children ?? []) if (i.kind !== "text") for (const s of Fh(i)) r.add(s);
    fp.set(n, r);
  }
  for (const i of r) a.add(i);
  return a;
}
let vn = null;
const U_ = (n, a, r, i, s, c, f) => `${+a}|${r}|${i.text_size}|${i.line_height}|${i.whitespace}|${i.text_ellipsis}|${+s}|${c ? `${c.group}|${c.color}` : ""}|${+Uc.has(n)}|${+Qi.has(n)}|${+Xi.has(n)}|${f.get(n)?.flex_basis ?? ""}`, q_ = 64, mp = /* @__PURE__ */ new WeakMap();
function Ih(n) {
  let a = mp.get(n);
  if (a === void 0) {
    a = 1;
    for (const r of n.children ?? []) r.kind !== "text" && (a += Ih(r));
    mp.set(n, a);
  }
  return a;
}
const pp = /* @__PURE__ */ new WeakMap();
function Ph(n) {
  let a = pp.get(n);
  return a === void 0 && (a = n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll" || (n.children ?? []).some((r) => r.kind !== "text" && Ph(r)), pp.set(n, a)), a;
}
function tg(n, a, r, i) {
  let s = L_(a.get(n), r.get(n));
  if (n.kind === "text") return s;
  for (const c of n.children ?? []) tg(c, a, r, i) || (s = !1);
  return s && i.add(n), s;
}
function L_(n, a) {
  if (n === a) return !0;
  if (!n || !a) return !1;
  const r = Object.keys(n);
  if (r.length !== Object.keys(a).length) return !1;
  for (const i of r) if (n[i] !== a[i]) return !1;
  return !0;
}
function Lc(n, a, r, i, s = !1, c = !1, f = null, u = {}, p = !1, v = /* @__PURE__ */ new Map(), b = null) {
  if (n.kind === "text") return v.get(n)?.text ?? n.text;
  const g = vn && !s && !Ph(n) && !hl?.has(n.id) && Ih(n) <= q_ ? U_(n, c, f, u, p, b, v) : null;
  if (g !== null && vn.clean.has(n)) {
    const S = vn.from.get(n), N = S?.key === g ? a.reuse(S.id, vn.generation) : null;
    if (N)
      return vn.next.set(n, { id: N.__id, key: g }), N;
  }
  const y = G_(n, a, r, i, s, c, f, u, p, v, b);
  return g !== null && vn.next.set(n, { id: y.__id, key: g }), y;
}
function G_(n, a, r, i, s, c, f, u, p, v, b) {
  const g = Uc.has(n);
  c ||= n.style.opacity === 0 || n.style.visibility === "invisible" || n.style.display === "hidden";
  const y = c && !!n.name;
  c && (n.name || n.range_name) && (n = { ...n, range_name: void 0, also: void 0 }), n.style.text_color !== void 0 && (b = null), f = n.style.text_color ?? f;
  const S = !!n.hover?.text_color && lg(n), N = n.group ?? (S ? `~g${n.id}` : null);
  S && (b = { group: N, color: n.hover.text_color }), u = { ...u };
  for (const A of ["text_size", "line_height", "whitespace", "text_ellipsis"]) n.style[A] !== void 0 && (u[A] = n.style[A]);
  const T = new Set(n.events ?? []), C = s ? { count: 0, hits: /* @__PURE__ */ new Set(), at: null } : !c && !n.pointer_none && n.style.position === "absolute" ? qc : null, K = C ? C.count++ : -1;
  s && (qc = C);
  let k;
  if (n.kind === "image" && !n.markup ? (k = a.image(n.src), n.object_fit && (k = k.object_fit(n.object_fit))) : k = a.div(), n.kind === "engine" && (k = k.child(i.engine ? i.engine(n.engine, n.key) : a.div())), n.markup && n.kind === "svg" && b && b.color !== f) {
    const { group: A, color: V } = b, U = () => a.div().absolute().top(0).left(0).size_full();
    k = k.child(U().group_hover(A, (G) => G.invisible()).child(i.icon(`~icon-${n.id}`, n.markup, f))).child(U().invisible().group_hover(A, (G) => G.visible()).child(i.icon(`~icon-${n.id}-hover`, n.markup, V)));
  } else n.markup && (k = k.child(i.icon(`~icon-${n.id}`, n.markup, n.kind === "svg" ? f : "")));
  const Y = c ? "" : D_(n), q = R_(n, T, !!C, !!Y);
  if (q && (k = k.id(q)), y && k.unprobed && (k = k.unprobed()), Y && (k = k.tooltip(Y, !n.meta.attrs.title && Y === n.meta.attrs["data-overflow-title"])), n.measure && (k = k.measure(n.measure)), hl?.has(n.id) && !(n.children ?? []).some((A) => hl.has(A.id)) && (hl = null, k = k.reveal_in(up, dp)), n.name && k.also_named) for (const A of n.also ?? []) k = k.also_named(A);
  k = uc(k, { ...n.style, ...v.get(n) });
  const X = u.whitespace !== "nowrap" && !u.text_ellipsis;
  p && X && n.style.flex_shrink !== 0 && n.style.min_w === void 0 && $h(n) && (k = k.min_w(0));
  for (const A of ["hover", "focus", "active"]) n[A] && (k = k[A]((V) => uc(V, n[A])));
  N && (k = k.group(N));
  for (const { group: A, style: V } of n.group_hover ?? []) {
    const { display: U, ...G } = V;
    Object.keys(G).length && (k = k.group_hover(A, (j) => uc(j, G)));
  }
  const I = (n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll") && r.document ? H_(a, r, n.id) : null;
  if (I) {
    const { scroll: A } = I, V = r.document.scrollTarget;
    (V ? (n.children ?? []).filter(Qe).findIndex((j) => ag(j, V.id)) : -1) >= 0 && (r.document.scrollTarget = null, hl = new Set(Wh(n, V.id).map((j) => j.id)), up = A, dp = r.document.scrollBlock), k = k.track_scroll(A), I.ids = (n.children ?? []).filter(Qe).map((j) => j.id);
    const G = r.document.scrollTo;
    G?.id === n.id && A.set_scroll_top && (r.document.scrollTo = null, A.set_scroll_top(G.top));
  }
  const w = n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll";
  n.style.overflow_x === "scroll" && n.meta.attrs["data-edge-fades"] !== void 0 && (k = k.edge_fades());
  const h = s && !n.pointer_none || n.blocks_pointer;
  if ((w && Qi.has(n) || h) && (k = k.on_scroll_wheel((A, V) => V.stop_propagation?.())), w && T.has("scroll") && (n.meta.attrs["data-scroll-edges"] !== void 0 ? k = k.on_scroll_edges((A) => {
    r.dispatch(n.id, "scroll", {}), A.notify();
  }) : k = k.on_scroll_wheel((A, V) => {
    r.dispatch(n.id, "scroll", {}), V.notify();
  })), w && n.meta.attrs["data-keep-place"] !== void 0 && (k = k.keep_place(String(n.meta.attrs["data-keep-place"]))), w || Qi.has(n)) for (const A of n.children ?? []) A.kind !== "text" && Qi.add(A);
  n.kind === "input" && !n.disabled && (k = k.on_mouse_down("left", (A, V) => {
    A.bounds && r.setBounds(n.id, A.bounds), r.focus(n.id), V.notify();
  }));
  const x = n.kind === "input" ? n : n.meta?.tag === "label" ? ng(n) : null;
  x && !x.disabled && /^(checkbox|radio)$/.test(x.input_type) && (k = k.on_click((A, V) => {
    V.stop_propagation?.(), r.toggle(x.id), V.notify();
  }));
  const z = ["click", "double_click", "context_menu", "mouse_down", "mouse_up"].some((A) => T.has(A));
  if (z || g) for (const A of n.children ?? []) A.kind !== "text" && Uc.add(A);
  if (z && (k = k.on_mouse_down("left", (A, V) => {
    V.stop_propagation?.(), A.bounds && r.setBounds(n.id, A.bounds);
    const U = { ...Da(A), button: 0, buttons: 1, detail: A.click_count }, G = cp(r, n.id, A);
    r.pressed = null, r.dispatch(G, "pointerdown", { ...U, pointerType: "mouse" }), r.dispatch(G, "mousedown", U) && r.pressFocus?.(G), V.notify();
  }), k = k.on_mouse_down("right", (A, V) => {
    V.stop_propagation?.(), A.bounds && r.setBounds(n.id, A.bounds);
    const U = cp(r, n.id, A);
    r.pressed = null, r.dispatch(U, "contextmenu", { ...Da(A), button: 2 }), V.notify();
  }), k = k.on_mouse_up("left", (A, V) => {
    V.stop_propagation?.();
    const U = { ...Da(A), button: 0 };
    r.dispatch(n.id, "pointerup", { ...U, pointerType: "mouse" }), r.dispatch(n.id, "mouseup", U), V.notify();
  }), k = k.on_click((A, V) => {
    r.dispatch(n.id, A.click_count === 2 && T.has("double_click") ? "dblclick" : "click", { detail: A.click_count, button: 0, ...Zh(A) }), V.notify();
  })), n.blocks_pointer && !z)
    for (const A of ["left", "right"]) k = k.on_mouse_down(A, (V, U) => U.stop_propagation?.());
  else if (g && !z)
    for (const A of ["left", "right"])
      k = k.on_mouse_down(A, (V) => {
        const U = Da(V);
        (r.pressed?.x !== U.clientX || r.pressed?.y !== U.clientY) && (r.pressed = { id: n.id, x: U.clientX, y: U.clientY });
      });
  if (T.has("drop") || Xi.has(n)) for (const A of n.children ?? []) A.kind !== "text" && Xi.add(A);
  (T.has("drop") || z && Xi.has(n)) && (k = k.on_drop((A, V) => {
    r.drop(n.id, A.paths ?? []), V.notify();
  })), T.has("mouse_move") && (k = k.on_mouse_move((A) => {
    const V = Da(A);
    r.dispatch(n.id, "pointermove", { ...V, pointerType: "mouse" }), r.dispatch(n.id, "mousemove", V);
  }));
  const M = n.track_hover && ls.has(n.group);
  if ((M || T.has("hover")) && (k = k.on_hover((A, V) => {
    if (T.has("hover")) for (const U of A ? ["pointerenter", "mouseenter"] : ["pointerleave", "mouseleave"]) r.dispatch(n.id, U, { pointerType: "mouse" });
    M && (r.hover(n.id, A), V.notify());
  })), C && (k = k.on_mouse_down_out((A, V) => {
    const U = Da(A), G = `${U.clientX},${U.clientY}`;
    if (C.at !== G && (C.at = G, C.hits = /* @__PURE__ */ new Set()), C.hits.add(K), C.hits.size < C.count) return;
    C.at = null;
    const j = r.targetAt?.(U.clientX, U.clientY), F = j ? r.dispatchOutside : r.dispatch;
    F(j ?? r.document.body.id, "pointerdown", { ...U, pointerType: "mouse" }), F(j ?? r.document.body.id, "mousedown", U), V.notify();
  })), n.kind === "input" && !/^(checkbox|radio|range|color|file|select)$/.test(n.input_type)) {
    const A = n.value ? String(n.value) : String(n.placeholder ?? "");
    let V = a.div().whitespace_nowrap().overflow_x_hidden();
    const U = Ba(u);
    if (U && (V = V.h(U)), n.input_type === "textarea" && n.value) {
      const G = String(n.value).split(`
`);
      k = k.flex().flex_col(), G.forEach((j, F) => {
        let tt = a.div().flex_none();
        if (U && (tt = tt.min_h(U)), n.caret && F === G.length - 1) {
          const lt = a.div().w(1).flex_none().bg(f ?? "#ffffff").loop("opacity", { from: 1, to: 0, period: 800, easing: "linear" });
          tt = tt.flex().flex_row().flex_wrap();
          for (const rt of j.match(/\S+\s*|\s+/g) ?? []) tt = tt.child(a.div().flex_none().child(rt));
          tt = tt.child(U ? lt.h(U) : lt);
        } else j && (tt = tt.child(j));
        k = k.child(tt);
      });
    } else {
      !n.value && f && (V = V.text_color(K_(f)));
      const G = n.input_type === "password" && n.value ? "•".repeat([...A].length) : A;
      if (n.caret) {
        const j = a.div().w(1).flex_none().bg(f ?? "#ffffff").loop("opacity", { from: 1, to: 0, period: 800, easing: "linear" });
        V = V.flex().flex_row(), V = n.value ? V.child(G).child(j) : A ? V.child(j.mr(-1)).child(A) : V.child(j.h(U ?? Math.round((u.text_size ?? 13) * 1.2))), k = k.child(V);
      } else A && (k = k.child(V.child(G)));
    }
    n.field_w && (k = k.child(a.div().w(n.field_w).h(0))), n.input_type !== "textarea" && (k = k.flex().flex_col().justify_center());
  }
  const H = u.whitespace === "nowrap" ? Ba(u) : null, Z = n.style.display === "flex" && !String(n.style.flex_direction ?? "row").startsWith("col");
  let W = !n.range_name;
  const R = n.style.display === "flex" && String(n.style.flex_direction ?? "row").startsWith("col") && (n.style.h === void 0 || n.style.h === "auto") && typeof n.style.max_h == "number";
  for (const A of (n.children ?? []).filter(Qe)) {
    const V = A.style?.flex_basis;
    R && A.style.flex_grow > 0 && (V === 0 || typeof V == "string" && V.endsWith("%")) && v.set(A, { ...v.get(A), flex_basis: "auto" });
    let U = Lc(A, a, r, i, !1, c, f, u, Z && A.style?.position !== "absolute", v, b);
    const G = !W && (A.kind === "text" || !A.meta), j = A.kind === "text" ? v.get(A)?.h ?? H : null, F = A.kind === "text" ? v.get(A)?.w : void 0;
    if (G || j || F !== void 0) {
      let tt = a.div();
      G && (tt = tt.id(n.range_name)), G && !Z && n.style.display === "flex" && (tt = tt[`self_${Y_[u.text_align] ?? "start"}`]().max_w("100%")), j && (tt = tt.h(j)), F !== void 0 && (tt = tt.w(F).flex_none().whitespace_nowrap()), U = tt.child(U), W ||= G;
    }
    k = k.child(U);
  }
  return k;
}
const Y_ = { center: "center", right: "end", end: "end" };
function K_(n) {
  const a = String(n);
  if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(a)) return n;
  const r = a.length === 9 ? Number.parseInt(a.slice(7), 16) : 255;
  return `${a.slice(0, 7)}${Math.round(r / 2).toString(16).padStart(2, "0")}`;
}
const eg = /^(?:[!-,.-~]+|\S)$/u, ng = (n) => {
  for (const a of n.children ?? []) {
    if (a.kind === "input" && /^(checkbox|radio)$/.test(a.input_type)) return a;
    const r = a.kind === "text" ? null : ng(a);
    if (r) return r;
  }
  return null;
}, ag = (n, a) => n.id === a || (n.children ?? []).some((r) => r.kind !== "text" && ag(r, a)), lg = (n) => !!n.markup || (n.children ?? []).some((a) => a.kind !== "text" && lg(a));
function Ba(n) {
  const a = n.line_height;
  return typeof a == "string" && a.endsWith("px") ? Number.parseFloat(a) : typeof a == "number" && typeof n.text_size == "number" ? a * n.text_size : null;
}
function lk(n, a, r, i, s = 0, c = !1) {
  const f = [n.root, ...n.overlays];
  ls = /* @__PURE__ */ new Set(), qc = null;
  for (const S of f) Fh(S, ls);
  const u = /* @__PURE__ */ new Map();
  i.measure && X_(f, i.measure, u);
  const p = s > 0 ? W_(f, s, u) : /* @__PURE__ */ new Map();
  s > 0 && i.measure && V_(f, s, i.measure, p), J_(f, p), Z_(f, p);
  for (const [S, N] of u) p.set(S, { ...p.get(S), ...N });
  const v = a.reuse && a.renderGeneration ? r.retained ??= { built: /* @__PURE__ */ new Map(), overrides: /* @__PURE__ */ new Map(), generation: -1 } : null, b = new Map(p);
  v && n.root && (vn = { from: v.built, generation: v.generation, clean: /* @__PURE__ */ new Set(), next: /* @__PURE__ */ new Map() }, tg(n.root, p, v.overrides, vn.clean));
  let g;
  try {
    g = a.div().relative().size_full().child(Lc(n.root, a, r, i, !1, !1, null, {}, !1, p)), v && Object.assign(v, { built: vn?.next ?? /* @__PURE__ */ new Map(), overrides: b, generation: a.renderGeneration() ?? -1 });
  } finally {
    vn = null, hl = null;
  }
  let y = c && n.overlays.length ? a.div().relative().size_full().window_layer() : g;
  for (const S of n.overlays) y = y.child(Lc(S, a, r, i, !0, !1, null, {}, !1, p));
  return y === g ? g : g.child(y);
}
function V_(n, a, r, i) {
  (Di.scale !== a || Di.measure !== r) && (Di = { scale: a, measure: r, widths: /* @__PURE__ */ new WeakMap(), fonts: /* @__PURE__ */ new WeakMap(), keys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap() });
  const { widths: s, fonts: c, keys: f, visits: u } = Di, p = [], v = (k, Y) => i.set(k, { ...i.get(k), ...Y }), b = (k, Y) => {
    p.push(k, Y), v(k, Y);
  }, g = ["text_size", "font_weight", "font_family", "italic", "whitespace", "text_ellipsis"];
  function y(k, Y, q) {
    if (k.kind === "text") {
      if (!(Y.whitespace === "nowrap" || eg.test(k.text)) || Y.text_ellipsis || q || typeof Y.text_size != "number") return NaN;
      const M = r(k.text, { size: Y.text_size, weight: Y.font_weight ?? 400, family: Y.font_family ?? ".SystemUIFont", italic: !!Y.italic });
      return Number.isFinite(M) ? M : NaN;
    }
    if (!Qe(k) || k.kind === "input" || k.kind === "engine" || k.markup) return S(k);
    const X = `${Y.text_size}|${Y.font_weight}|${Y.font_family}|${Y.italic}|${Y.whitespace}|${Y.text_ellipsis}|${+q}`;
    if (f.get(k) === X && s.has(k)) return s.get(k);
    f.set(k, X);
    const I = { ...Y };
    for (const E of g) k.style[E] !== void 0 && (I[E] = k.style[E]);
    I.text_ellipsis = !!k.style.text_ellipsis, c.set(k, I);
    const w = k.style, h = (k.children ?? []).filter(sn), x = h.map((E) => y(E, I, q || !!k.tabular));
    let z = S(k);
    if (!Number.isFinite(z) && w.w === void 0) {
      const E = h.map((H, Z) => x[Z] + (H.kind === "text" ? 0 : ut(H.style.ml) + ut(H.style.mr)));
      let M;
      h.length ? Ie(k) ? M = h.some((H) => H.kind !== "text" && H.style.flex_grow > 0) || w.flex_wrap === "wrap" ? NaN : E.reduce((H, Z) => H + Z, 0) + ut(w.gap_x) * (h.length - 1) : M = Math.max(...E) : M = 0, z = M + ut(w.pl) + ut(w.pr) + ut(w.border_l) + ut(w.border_r), typeof w.min_w == "number" && (z = Math.max(z, w.min_w)), typeof w.max_w == "number" && (z = Math.min(z, w.max_w));
    }
    return s.set(k, z), z;
  }
  const S = (k) => typeof k.style?.w == "number" ? k.style.w : NaN, N = () => ({ exact: 0, laid: 0 }), T = (k, Y) => {
    if (!Number.isFinite(Y))
      return Object.assign(k, N()), NaN;
    k.exact += Y;
    const q = Math.round(k.exact * a + 1e-9) / a, X = q - k.laid;
    return k.laid = q, X;
  }, C = (k) => Ie(k) && k.style.flex_wrap !== "wrap" && (k.style.justify ?? "start") === "start";
  function K(k) {
    if (!k || k.kind === "text" || !Qe(k)) return;
    const Y = f.get(k), q = u.get(k);
    if (q && Y !== void 0 && q.key === Y) {
      for (let w = 0; w < q.log.length; w += 2)
        p.push(q.log[w], q.log[w + 1]), v(q.log[w], q.log[w + 1]);
      return;
    }
    const X = p.length, I = (k.children ?? []).filter(sn);
    if (C(k) && I.length > 1) {
      const w = ut(k.style.gap_x), h = N(), x = !(w && I.some((z) => z.kind === "text" || !Number.isFinite(ut(z.style.ml))));
      b(k, { border_l: T(h, ut(k.style.border_l)), pl: T(h, ut(k.style.pl)) }), x && w && b(k, { gap_x: 0 }), I.forEach((z, E) => {
        const M = (E && x ? w : 0) + (z.kind === "text" ? 0 : ut(z.style.ml));
        if (z.kind === "text")
          M && Object.assign(h, N());
        else {
          const R = T(h, M);
          Number.isFinite(R) && b(z, { ml: R });
        }
        const H = z.kind === "text" ? c.get(k) ?? {} : null, Z = z.kind === "text" ? y(z, H, !!k.tabular) : s.get(z);
        if ((z.kind === "text" || !(z.style.flex_grow > 0)) && Number.isFinite(Z)) {
          const R = { w: T(h, Z) };
          z.kind !== "text" && typeof z.style.w != "number" && z.style.min_w === void 0 && (R.whitespace = "nowrap", R.flex_shrink = 0), b(z, R);
        } else Object.assign(h, N());
        if (z.kind !== "text") {
          const R = T(h, ut(z.style.mr));
          Number.isFinite(R) && b(z, { mr: R });
        }
      });
    }
    for (const w of k.children ?? []) w.kind !== "text" && K(w);
    Y !== void 0 && u.set(k, { key: Y, log: p.slice(X) });
  }
  for (const k of n)
    k && (y(k, {}, !1), K(k));
}
let Di = { scale: 0, measure: null };
const Q_ = /(?<= +)(?=[^ ])|(?<=[\p{L}\p{N}]-)(?=[\p{L}\p{N}])/u;
function X_(n, a, r) {
  const i = ["text_size", "font_weight", "font_family", "italic", "line_height"], s = (b) => typeof b == "number" ? b : 0, c = (b, g) => g && rs(g) && !Ie(g) && b.style.position !== "absolute" && !["start", "center", "end"].includes(b.style.self) && !["start", "center", "end"].includes(g.style.items);
  Bi.measure !== a && (Bi = { measure: a, walks: /* @__PURE__ */ new WeakMap() });
  const f = [], u = (b, g) => {
    f.push(b, g), r.set(b, { ...r.get(b), ...g });
  }, p = (b, g, y, S) => {
    if (!b || b.kind === "text" || !Qe(b)) return;
    const N = `${y}|${+c(b, g)}|${S.text_size}|${S.font_weight}|${S.font_family}|${S.italic}|${S.line_height}`, T = Bi.walks.get(b);
    if (T?.key === N) {
      for (let K = 0; K < T.log.length; K += 2) u(T.log[K], T.log[K + 1]);
      return;
    }
    const C = f.length;
    v(b, g, y, S), Bi.walks.set(b, { key: N, log: f.slice(C) });
  }, v = (b, g, y, S) => {
    const N = b.style;
    let T = typeof N.w == "number" ? N.w : N.w === "100%" ? y : c(b, g) ? y - s(N.ml) - s(N.mr) : NaN;
    typeof N.max_w == "number" && (T = Math.min(T, N.max_w));
    const C = T - s(N.pl) - s(N.pr) - s(N.border_l) - s(N.border_r), K = { ...S };
    for (const Y of i) N[Y] !== void 0 && (K[Y] = N[Y]);
    const k = b.children ?? [];
    if (b.break_anywhere && Number.isFinite(C) && C > 0 && typeof K.text_size == "number" && k.length && k.every((Y) => Y.kind === "text")) {
      const Y = { size: K.text_size, weight: K.font_weight ?? 400, family: K.font_family ?? ".SystemUIFont", italic: !!K.italic }, q = (w) => a(w.trimEnd(), Y) <= C + 0.01;
      let X = 0;
      for (const w of k) {
        const h = [];
        for (const z of w.text.split(`
`)) {
          let E = "";
          for (const M of z.split(Q_)) {
            if (q(E + M)) {
              E += M;
              continue;
            }
            E && h.push(E.trimEnd()), E = "";
            for (const H of M)
              E && !q(E + H) && (h.push(E), E = ""), E += H;
          }
          h.push(E.trimEnd());
        }
        const x = h.join(`
`);
        h.every((z) => !z || q(z)) ? x !== w.text && u(w, { text: x }) : X = NaN, X += h.length;
      }
      const I = Ba(K);
      Number.isFinite(X) && I && N.h === void 0 && k.length === 1 && u(b, { h: X * I + s(N.pt) + s(N.pb) + s(N.border_t) + s(N.border_b) });
    }
    for (const Y of k) p(Y, b, Ie(b) ? NaN : C, K);
  };
  for (const b of n) p(b, null, NaN, {});
}
let Bi = { measure: null };
function Z_(n, a) {
  const r = (i, s) => {
    if (!i || i.kind === "text" || !Qe(i)) return;
    const c = i.style, f = c.position === "absolute" ? c.w === void 0 && (c.left === void 0 || c.right === void 0) : s && typeof c.w != "number";
    if (f && Ie(i))
      for (const u of i.children ?? []) {
        const p = u.kind === "text" ? void 0 : u.style.flex_basis;
        u.kind !== "text" && u.style.flex_grow > 0 && (p === 0 || typeof p == "string" && p.endsWith("%")) && a.set(u, { ...a.get(u), flex_basis: "auto" });
      }
    for (const u of i.children ?? []) r(u, f);
  };
  for (const i of n) r(i, !1);
}
function J_(n, a) {
  const r = a.heights ?? /* @__PURE__ */ new Map(), i = (p) => r.get(p), s = (p) => {
    const v = i(p);
    if (Number.isFinite(v)) return v;
    if (p.kind === "text" || !Qe(p)) return 0;
    const b = p.style, g = typeof b.min_h == "number" ? b.min_h : 0, y = (p.children ?? []).filter(sn), S = y.map((C) => s(C) + (C.kind === "text" ? 0 : Math.max(0, ut(C.style.mt) || 0) + Math.max(0, ut(C.style.mb) || 0))), N = y.length ? Ie(p) ? Math.max(...S) : S.reduce((C, K) => C + K, 0) + (b.display === "flex" ? (ut(b.gap_y) || 0) * (y.length - 1) : 0) : 0, T = [b.pt, b.pb, b.border_t, b.border_b].reduce((C, K) => C + (ut(K) || 0), 0);
    return Math.max(g, N + T);
  }, c = (p) => !(p.children ?? []).filter(sn).length || Ie(p) ? NaN : s({ ...p, style: { ...p.style, h: void 0, max_h: void 0, min_h: void 0 } }), f = (p, v) => {
    const b = p.style;
    if (typeof b.h == "number") return b.h;
    if (typeof b.max_h == "number") return b.max_h;
    if (!v || !rs(v) || Ie(v)) return NaN;
    const g = v.style, y = typeof g.h == "number" ? g.h : typeof g.max_h == "number" ? g.max_h : NaN, S = (v.children ?? []).filter(sn);
    let N = 0;
    for (const C of S) {
      if (C === p) continue;
      const K = i(C);
      if (!Number.isFinite(K)) return NaN;
      N += K + (C.kind === "text" ? 0 : ut(C.style.mt) + ut(C.style.mb));
    }
    const T = g.display === "flex" ? ut(g.gap_y) * Math.max(0, S.length - 1) : 0;
    return y - ut(g.pt) - ut(g.pb) - ut(g.border_t) - ut(g.border_b) - N - T - ut(b.mt) - ut(b.mb);
  }, u = (p, v) => {
    if (!(!p || p.kind === "text" || !Qe(p))) {
      if (p.scrollbar > 0 && p.style.overflow_y === "scroll") {
        const b = c(p), g = f(p, v);
        Number.isFinite(b) && Number.isFinite(g) && b > g + 0.01 && a.set(p, { ...a.get(p), pr: ut(p.style.pr) + p.scrollbar });
      }
      for (const b of p.children ?? []) u(b, p);
    }
  };
  for (const p of n) u(p, null);
}
const $_ = ["text_size", "line_height", "whitespace", "text_ellipsis"], ut = (n) => n == null ? 0 : typeof n == "number" ? n : NaN, rs = (n) => n.style.display === "flex" ? n.style.flex_direction === "col" : !0, Ie = (n) => n.style.display === "flex" && (n.style.flex_direction ?? "row") === "row", sn = (n) => n.kind === "text" || Qe(n) && n.style.position !== "absolute";
function W_(n, a, r = /* @__PURE__ */ new Map()) {
  const i = [...r.values()].map((h) => h.h ?? "").join(",");
  (Hi.scale !== a || Hi.brokenKey !== i) && (Hi = { ...rg(a), brokenKey: i });
  const { heights: s, texts: c, textKeys: f, visits: u, places: p } = Hi, v = /* @__PURE__ */ new Map(), b = [], g = (h, x) => {
    const z = v.get(h);
    v.set(h, z ? { ...z, ...x } : x);
  }, y = (h, x) => {
    let z = null;
    for (const E in x)
      Number.isFinite(x[E]) && ((z ??= {})[E] = x[E]);
    z && (b.push(h, z), g(h, z));
  }, S = (h) => {
    for (let x = 0; x < h.length; x += 2)
      b.push(h[x], h[x + 1]), g(h[x], h[x + 1]);
  };
  function N(h, x) {
    if (h.kind === "text") return x.whitespace === "nowrap" || eg.test(h.text) ? Ba(x) ?? NaN : NaN;
    const z = `${x.text_size}|${x.line_height}|${x.whitespace}|${x.text_ellipsis}`;
    if (f.get(h) === z && s.has(h)) return s.get(h);
    let E = x;
    for (const R of $_) h.style[R] !== void 0 && h.style[R] !== E[R] && (E === x && (E = { ...x }), E[R] = h.style[R]);
    f.set(h, z), c.set(h, E);
    const M = h.style, H = (h.children ?? []).filter(sn), Z = H.map((R) => N(R, E));
    let W;
    if (r.get(h)?.h !== void 0) W = r.get(h).h;
    else if (M.h !== void 0 && M.h !== "auto") W = ut(M.h);
    else if (h.kind === "engine") W = NaN;
    else if (h.kind === "input")
      W = (h.input_type === "textarea" || h.input_type === "select" ? NaN : Ba(E) ?? NaN) + ut(M.pt) + ut(M.pb) + ut(M.border_t) + ut(M.border_b), M.min_h !== void 0 && (W = Math.max(W, ut(M.min_h)));
    else {
      const R = H.map((V, U) => (V.kind === "text" ? 0 : ut(V.style.mt) + ut(V.style.mb)) + Z[U]);
      let A;
      if (Ie(h)) A = M.flex_wrap === "wrap" ? NaN : M.items === "baseline" ? C(H, Z, E) : Math.max(0, ...R);
      else if (rs(h)) {
        const V = H.some((G) => G.kind !== "text" && (G.style.flex_grow > 0 || G.style.flex_basis !== void 0)), U = M.display !== "flex" && H.some((G) => G.kind !== "text" && (ut(G.style.mt) || ut(G.style.mb)));
        A = V || U ? NaN : R.reduce((G, j) => G + j, 0) + (M.display === "flex" ? ut(M.gap_y) * Math.max(0, H.length - 1) : 0);
      } else A = NaN;
      W = A + ut(M.pt) + ut(M.pb) + ut(M.border_t) + ut(M.border_b), M.min_h !== void 0 && (W = Math.max(W, ut(M.min_h))), M.max_h !== void 0 && (W = Math.min(W, ut(M.max_h)));
    }
    return s.set(h, W), W;
  }
  const T = (h) => (Ba(h) - (br + qp) * h.text_size) / 2 + br * h.text_size;
  function C(h, x, z) {
    let E = 0, M = 0;
    for (const [H, Z] of h.entries()) {
      const W = Z.kind === "text" ? z : c.get(Z);
      if (!(Z.kind === "text" || (Z.children ?? []).filter(sn).every((U) => U.kind === "text")) || !Number.isFinite(x[H]) || typeof W.text_size != "number") return NaN;
      const A = Z.kind === "text" ? {} : Z.style, V = ut(A.mt) + ut(A.border_t) + ut(A.pt) + T(W);
      E = Math.max(E, V), M = Math.max(M, ut(A.mt) + x[H] + ut(A.mb) - V);
    }
    return E + M;
  }
  const K = () => ({ exact: 0, laid: 0 }), k = (h, x) => {
    if (!Number.isFinite(x))
      return Object.assign(h, K()), NaN;
    h.exact += x;
    const z = Math.round(h.exact * a + 1e-9) / a, E = z - h.laid;
    return h.laid = z, E;
  };
  function Y(h) {
    if (h.kind === "text" || !Qe(h)) return;
    const x = f.get(h), z = u.get(h);
    if (z && x !== void 0 && z.key === x) return S(z.log);
    const E = b.length;
    for (const M of (h.children ?? []).filter((H) => H.kind !== "text" && Qe(H) && H.style.position === "absolute")) Y(M);
    if (rs(h) && !Ie(h)) {
      const M = K();
      y(h, { border_t: k(M, ut(h.style.border_t)), pt: k(M, ut(h.style.pt)) }), q(h, M);
    } else for (const M of (h.children ?? []).filter(sn)) M.kind !== "text" && Y(M);
    x !== void 0 && u.set(h, { key: x, log: b.slice(E) });
  }
  function q(h, x) {
    const z = (h.children ?? []).filter(sn), E = h.style.display === "flex" ? ut(h.style.gap_y) : 0;
    if (E && z.some((M) => M.kind === "text")) {
      for (const M of z) M.kind !== "text" && Y(M);
      return !1;
    }
    return E && y(h, { gap_y: 0 }), z.forEach((M, H) => {
      if (M.kind === "text") {
        const Z = N(M, c.get(h) ?? {});
        Number.isFinite(Z) ? y(M, { h: k(x, Z) }) : Object.assign(x, K());
        return;
      }
      if (y(M, { mt: k(x, (H ? E : 0) + ut(M.style.mt)) }), Number.isFinite(s.get(M))) I(M, x);
      else if (X(M)) {
        const Z = M.style;
        y(M, { border_t: k(x, ut(Z.border_t)), pt: k(x, ut(Z.pt)) }), y(M, { pb: k(x, ut(Z.pb)), border_b: k(x, ut(Z.border_b)) });
      } else
        Y(M), Object.assign(x, K());
      y(M, { mb: k(x, ut(M.style.mb)) });
    }), !0;
  }
  function X(h) {
    const x = h.style, z = (h.children ?? []).filter(sn), E = Ba(c.get(h) ?? {});
    return h.kind === "div" && !Ie(h) && z.length > 0 && z.every((M) => M.kind === "text") && Number.isInteger(E) && [x.h, x.min_h, x.max_h].every((M) => M === void 0 || M === "auto");
  }
  function I(h, x) {
    const z = `${f.get(h)}|${Math.round((x.exact - x.laid) * 1e6)}`, E = p.get(h);
    if (E && E.key === z) {
      S(E.log), x.exact += E.exact, x.laid += E.laid;
      return;
    }
    const M = b.length, [H, Z] = [x.exact, x.laid];
    w(h, x), p.set(h, { key: z, log: b.slice(M), exact: x.exact - H, laid: x.laid - Z });
  }
  function w(h, x) {
    const z = h.style;
    for (const W of (h.children ?? []).filter((R) => R.kind !== "text" && Qe(R) && R.style.position === "absolute")) Y(W);
    const E = x.laid, M = x.exact;
    y(h, { border_t: k(x, ut(z.border_t)), pt: k(x, ut(z.pt)) });
    const H = z.h !== void 0 && z.h !== "auto" || r.get(h)?.h !== void 0, Z = s.get(h) - ut(z.pt) - ut(z.pb) - ut(z.border_t) - ut(z.border_b);
    if (h.kind === "input")
      H || k(x, Z);
    else if (Ie(h) || H && (z.justify ?? "start") !== "start") {
      for (const W of (h.children ?? []).filter(sn)) W.kind !== "text" && Y(W);
      H || k(x, Z);
    } else !q(h, x) && !H && k(x, Z);
    if (H) {
      x.exact = M + s.get(h), x.laid = Math.round(x.exact * a + 1e-9) / a, y(h, { h: x.laid - E });
      return;
    }
    y(h, { pb: k(x, ut(z.pb)), border_b: k(x, ut(z.border_b)) }), y(h, { h: x.laid - E });
  }
  for (const h of n)
    N(h, {}), Y(h);
  return Object.defineProperty(v, "heights", { value: s }), v;
}
const rg = (n) => ({ scale: n, heights: /* @__PURE__ */ new WeakMap(), texts: /* @__PURE__ */ new WeakMap(), textKeys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap(), places: /* @__PURE__ */ new WeakMap() });
let Hi = rg(0);
const rk = { sidebar: [{ name: "sidebar-root", selector: "aside.sidebar" }, { name: "sidebar-content", selector: "aside.sidebar > div:first-child" }, { name: "host-switcher", selector: '[data-testid="host-switcher"]' }, { name: "host-chip", selector: '[data-testid="host-switcher"] > div' }, { name: "host-badge", selector: ".sidebar__env-badge" }, { name: "host-name", selector: ".sidebar__env-host" }, { name: "host-meta", selector: '[data-testid="host-switcher"] > div > div:first-child > span:nth-child(3)' }, { name: "host-line", selector: ".sidebar__env-cwd" }, { name: "host-caret", selector: '[data-testid="host-switcher"] > span[aria-hidden="true"]' }, { name: "new-session-button", selector: 'button[data-testid^="new-session-"]', key: { self: !0, attr: "data-testid", strip: "new-session-" } }, { name: "new-session-icon", selector: 'button[data-testid^="new-session-"] > svg' }, { name: "new-session-label", selector: 'button[data-testid^="new-session-"]', textRange: !0 }, { name: "new-session-shortcut", selector: 'button[data-testid^="new-session-"] > span' }, { name: "overview", selector: '[data-testid="workspace-overview"]' }, { name: "overview-header", selector: '[data-testid="workspace-overview"] > div:first-child' }, { name: "overview-title", selector: '[data-testid="workspace-overview"] > div:first-child > div:first-child > span:first-child' }, { name: "needs-you-button", selector: '[data-testid="workspace-needs-you"]' }, { name: "organize-button", selector: '[data-testid="workspace-organize"]' }, { name: "organize-icon", selector: '[data-testid="workspace-organize"] > svg' }, { name: "add-project-button", selector: '[data-testid="workspace-add-project"]' }, { name: "add-project-icon", selector: '[data-testid="workspace-add-project"] > svg' }, { name: "add-project-label", selector: '[data-testid="workspace-add-project"]', textRange: !0 }, { name: "project-list", selector: '[data-testid="project-list"]' }, { name: "project", selector: ".workspace-project", key: { self: !0, attr: "data-testid", strip: "workspace-project-" } }, { name: "project-header", selector: ".workspace-project > div:first-child", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-toggle", selector: '[data-testid^="project-toggle-"]', key: { self: !0, attr: "data-testid", strip: "project-toggle-" } }, { name: "project-chevron", selector: '[data-testid^="project-toggle-"] > svg:not([data-testid])', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-folder-icon", selector: '[data-testid="project-folder-icon"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-name", selector: '[data-testid^="project-toggle-"] strong', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-branch", selector: '[data-testid^="project-toggle-"] > span.whitespace-nowrap', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-dirty-mark", selector: '[data-testid^="project-toggle-"] > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-rollup", selector: '[data-testid^="project-rollup-"]', key: { self: !0, attr: "data-testid", strip: "project-rollup-" } }, { name: "project-rollup-badge", selector: '[data-testid^="project-rollup-"] > span', key: { closest: '[data-testid^="project-rollup-"]', attr: "data-testid", strip: "project-rollup-" } }, { name: "project-menu-button", selector: '[data-testid^="workspace-project-menu-"]', key: { self: !0, attr: "data-testid", strip: "workspace-project-menu-" } }, { name: "project-add-button", selector: ".workspace-project > div:first-child .worktree-menu__btn", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-workspaces", selector: ".workspace-project__workspaces", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "workspace", selector: '[data-testid="workspace-tree-root"] [data-testid^="workspace-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-button", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-icon", selector: '[data-testid="workspace-tree-root"] [data-testid="workspace-checkout-icon"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-name", selector: '[data-testid="workspace-tree-root"] strong[title="Double-click to rename"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-branch", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.items-baseline > span', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-dirty-mark", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-pinned-label", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.shrink-0:not([title])', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "hidden-worktrees-button", selector: '[data-testid^="workspace-hidden-"]', key: { self: !0, attr: "data-testid", strip: "workspace-hidden-" } }, { name: "session-row", selector: 'div[class~="group/row"]', key: { find: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-button", selector: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', key: { self: !0, attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark", selector: ".agent-mark", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark-icon", selector: ".agent-mark > span > *", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-title", selector: 'button[data-testid^="workspace-session-"] > span.whitespace-nowrap', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-title", selector: "button[data-session] span.truncate:not([data-testid])", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-detail", selector: '[data-testid="status-row-detail"]', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-state-badge", selector: '[data-testid^="session-state-"]', key: { self: !0, attr: "data-testid", strip: "session-state-" } }, { name: "session-menu-button", selector: '[data-testid^="session-menu-button-"]', key: { self: !0, attr: "data-testid", strip: "session-menu-button-" } }, { name: "session-fold-button", selector: '[data-testid^="session-fold-"]', key: { self: !0, attr: "data-testid", strip: "session-fold-" } }, { name: "session-elbow", selector: '[data-testid^="session-elbow-"]', key: { self: !0, attr: "data-testid", strip: "session-elbow-" } }, { name: "session-rollup", selector: '[data-testid^="session-rollup-"]', key: { self: !0, attr: "data-testid", strip: "session-rollup-" } }, { name: "chats", selector: '[data-testid="workspace-chats"]' }, { name: "chats-header", selector: '[data-testid="workspace-chats"] > div:first-child' }, { name: "chats-toggle", selector: '[data-testid="workspace-chats-collapse"]' }, { name: "chats-label", selector: '[data-testid="workspace-chats-collapse"]', textRange: !0 }, { name: "chats-chevron", selector: '[data-testid="workspace-chats-collapse"] > svg' }, { name: "chats-menu-button", selector: '[data-testid="workspace-chats-menu"]' }, { name: "chats-new-button", selector: '[data-testid="workspace-chats-new"]' }, { name: "chats-new-icon", selector: '[data-testid="workspace-chats-new"] > svg' }, { name: "status-view", selector: '[data-testid="workspace-status-view"]' }, { name: "status-section", selector: '[data-testid^="status-section-"]:not([data-testid^="status-section-title-"])', key: { self: !0, attr: "data-testid", strip: "status-section-" } }, { name: "status-heading", selector: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', key: { self: !0, attr: "data-testid" } }, { name: "status-heading-dot", selector: '[data-testid^="status-section-title-"] > span:first-child, [data-testid="status-no-sessions-title"] > span:first-child', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-label", selector: '[data-testid^="status-section-title-"] > span:nth-child(2), [data-testid="status-no-sessions-title"] > span:nth-child(2)', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-count", selector: '[data-testid^="status-section-title-"] > span[aria-label], [data-testid="status-no-sessions-title"] > span[aria-label]', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-note", selector: '[data-testid^="status-section-title-"] > span.truncate, [data-testid="status-no-sessions-title"] > span.truncate', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-project", selector: 'div[data-testid^="status-project-"]', key: { self: !0, attr: "data-testid", strip: "status-project-" } }, { name: "status-project-header", selector: 'div[data-testid^="status-project-"] > div:first-child', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-icon", selector: 'div[data-testid^="status-project-"] > div:first-child > svg', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-title", selector: '[data-testid="status-project-title"]', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-empty-project", selector: '[data-testid^="status-empty-project-"]', key: { self: !0, attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-icon", selector: '[data-testid^="status-empty-project-"] > button:first-child > svg', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-title", selector: '[data-testid^="status-empty-project-"] > button > span.whitespace-nowrap', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "settings-bar", selector: "aside.sidebar > div:last-child" }, { name: "settings-gear", selector: '[data-testid="settings-gear"]' }, { name: "settings-gear-icon", selector: '[data-testid="settings-gear"] > svg' }], tabs: [{ name: "tab-strip", selector: '[data-testid="tab-bar"]' }, { name: "tab-slot", selector: "[data-tab-entry]", key: { self: !0, attr: "data-tab-entry" } }, { name: "tab-separator", selector: '[data-testid="tab-separator"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab", selector: "button.tab-bar__tab", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon", selector: 'button.tab-bar__tab > span[aria-hidden="true"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon-glyph", selector: 'button.tab-bar__tab > span[aria-hidden="true"] > *', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-label", selector: "button.tab-bar__tab span.truncate", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-dirty", selector: 'button.tab-bar__tab span[aria-label="unsaved changes"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-stack-count", selector: '[data-testid^="tab-stack-count-"]', key: { self: !0, attr: "data-testid", strip: "tab-stack-count-" } }, { name: "tab-close", selector: '[data-tab-entry] > button[aria-label^="Close"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-close-glyph", selector: '[data-tab-entry] > button[aria-label^="Close"] > svg', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-new", selector: '[data-testid="tab-new"]' }, { name: "tab-new-glyph", selector: '[data-testid="tab-new"] > svg' }], status: [{ name: "status-bar", selector: "footer.status-bar" }, { name: "status-location", selector: ".status-bar__location" }, { name: "status-dot", selector: ".status-bar__location > span:first-child" }, { name: "status-host", selector: '[data-testid="status-host"]' }, { name: "status-cwd", selector: ".status-item--cwd" }, { name: "status-branch", selector: ".status-bar__branch" }, { name: "status-branch-icon", selector: ".status-bar__branch > svg" }, { name: "status-branch-name", selector: ".status-bar__branch > span" }, { name: "status-details", selector: ".status-bar__details" }, { name: "zoom-indicator", selector: '[data-testid="zoom-indicator"]' }, { name: "status-detail", selector: ".status-bar__details > span" }, { name: "status-usage", selector: ".status-bar__usage" }, { name: "usage-summary", selector: '[data-testid="usage-summary"]' }, { name: "usage-unavailable", selector: '[data-testid="usage-summary"] > span:only-child' }, { name: "usage-account", selector: '[data-testid="usage-summary"] > span.flex' }, { name: "usage-account-name", selector: '[data-testid="usage-summary"] > span.flex > span:first-child' }, { name: "usage-window", selector: '[data-testid="usage-summary"] > span.flex > span:not(:first-child)' }, { name: "status-connection", selector: '[data-testid="status-connection"]' }, { name: "status-connection-glyph", selector: '[data-testid="status-connection"] > svg' }], navigator: [{ name: "navigator-scrim", selector: "body > div.fixed.inset-0" }, { name: "navigator-panel", selector: '[data-testid="navigator"]' }, { name: "navigator-input", selector: '[data-testid="navigator-input"]' }, { name: "navigator-chips", selector: '[data-testid="navigator"] > div:nth-child(2)' }, { name: "navigator-chip", selector: '[data-testid^="navigator-filter-"]', key: { self: !0, attr: "data-testid", strip: "navigator-filter-" } }, { name: "navigator-list", selector: '[data-testid="navigator"] > div:nth-child(3)' }, { name: "navigator-notice", selector: '[data-testid="navigator"] > div:nth-child(3) > p[role]' }, { name: "navigator-empty", selector: '[data-testid="navigator"] div.text-center' }, { name: "navigator-command", selector: '[data-testid^="navigator-command-"]', key: { self: !0, attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-title", selector: '[data-testid^="navigator-command-"] > span:first-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-detail", selector: '[data-testid^="navigator-command-"] > span:last-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-row", selector: '[data-testid^="navigator-row-"]', key: { self: !0, attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-dot", selector: '[data-testid^="navigator-row-"] > :first-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-title", selector: '[data-testid^="navigator-row-"] > span:nth-child(2)', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-detail", selector: '[data-testid^="navigator-row-"] > span:last-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-note", selector: '[data-testid="navigator"] > p:last-child' }], "pane-menu": [{ name: "pane-menu", selector: '[data-testid="pane-context-menu"]' }, { name: "pane-menu-item", selector: '[data-testid="pane-context-menu"] > button', key: { self: !0, attr: "data-testid", strip: "pane-menu-" } }, { name: "pane-menu-divider", selector: '[data-testid="pane-context-menu"] > div.h-px' }, { name: "pane-menu-rename-row", selector: '[data-testid="pane-context-menu"] > div.flex' }, { name: "pane-menu-rename-input", selector: '[data-testid="pane-menu-rename-input"]' }, { name: "pane-menu-rename-confirm", selector: '[data-testid="pane-menu-rename-confirm"]' }], confirm: [{ name: "confirm-scrim", selector: "body > div.fixed.inset-0" }, { name: "confirm-panel", selector: '[data-testid="confirm-dialog"]' }, { name: "confirm-message", selector: ".confirm-dialog__message" }, { name: "confirm-extra", selector: '[data-testid="confirm-dialog"] > :not(.confirm-dialog__message):not(div.flex)' }, { name: "confirm-buttons", selector: '[data-testid="confirm-dialog"] > div.flex' }, { name: "close-guard-stop-sub-sessions", selector: '[data-testid="close-guard-stop-sub-sessions"]' }, { name: "confirm-cancel", selector: '[data-testid="confirm-cancel"]' }, { name: "confirm-accept", selector: '[data-testid="confirm-accept"]' }], dialog: [{ name: "dialog-scrim", selector: "body > div.fixed.inset-0" }, { name: "dialog-panel", selector: '[data-testid="file-name-dialog"]' }, { name: "dialog-title", selector: '[data-testid="file-name-dialog"] > h2' }, { name: "dialog-input", selector: '[data-testid="file-name-input"]' }, { name: "dialog-hint", selector: '[data-testid="file-name-dialog"] > p:not([role])' }, { name: "dialog-error", selector: '[data-testid="file-name-dialog"] > p[role="alert"]' }, { name: "dialog-buttons", selector: '[data-testid="file-name-dialog"] > div.flex' }, { name: "dialog-cancel", selector: '[data-testid="file-name-dialog"] > div.flex > button:first-child' }, { name: "dialog-confirm", selector: '[data-testid="file-name-confirm"]' }], toast: [{ name: "toast-stack", selector: '[data-testid="toast"]' }, { name: "toast-card", selector: '[data-testid="toast"] .animate-toast-in' }, { name: "toast-open", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"])' }, { name: "toast-mark", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > :first-child' }, { name: "toast-heading", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:first-child' }, { name: "toast-detail", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:nth-child(2)' }, { name: "toast-dismiss", selector: '[data-testid^="toast-dismiss-"]' }, { name: "toast-dismiss-glyph", selector: '[data-testid^="toast-dismiss-"] > svg' }], "pane-header": [{ name: "pane-header", selector: '[data-testid^="pane-header-"]', key: { self: !0, attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid])', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon-glyph", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid]) > *', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-name", selector: '[data-testid^="pane-header-"] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state", selector: '[data-testid^="pane-header-"] > span.flex[title]', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-dot", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.rounded-full', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-word", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-controls", selector: '[data-testid^="tile-controls-"]', key: { self: !0, attr: "data-testid", strip: "tile-controls-" } }, { name: "pane-expand", selector: '[data-testid^="tile-expand-"]', key: { self: !0, attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-expand-glyph", selector: '[data-testid^="tile-expand-"] > svg', key: { closest: '[data-testid^="tile-expand-"]', attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-close", selector: '[data-testid^="tile-close-"]', key: { self: !0, attr: "data-testid", strip: "tile-close-" } }, { name: "pane-close-glyph", selector: '[data-testid^="tile-close-"] > svg', key: { closest: '[data-testid^="tile-close-"]', attr: "data-testid", strip: "tile-close-" } }, { name: "pane-corner", selector: "div.pointer-events-auto.absolute" }], "new-session": [{ name: "launcher", selector: ".new-session-popover" }, { name: "launcher-filter", selector: '[data-testid="new-tab-filter"]' }, { name: "launcher-list", selector: "#new-tab-launcher-list" }, { name: "launcher-option", selector: '[role="option"]', key: { self: !0, attr: "data-testid" } }, { name: "launcher-option-icon", selector: '[role="option"] > :first-child:not(span.flex-1):not(kbd)', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-label", selector: '[role="option"] > span.flex-1', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-key", selector: '[role="option"] > kbd', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-note", selector: ".new-session-popover p[role]" }, { name: "agent-select", selector: '[data-testid="new-session-popover-agent"]' }, { name: "agent-manage", selector: ".new-session-popover > div:first-child > button:not([data-testid])" }, { name: "project-option", selector: '[data-testid^="project-option-"]', key: { self: !0, attr: "data-testid", strip: "project-option-" } }, { name: "project-option-name", selector: '[data-testid^="project-option-"]', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" }, textRange: !0 }, { name: "project-option-path", selector: '[data-testid^="project-option-"] > span', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" } }], "tab-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }, { name: "tab-menu-rename-form", selector: '[data-testid="tab-split-menu"] > form' }, { name: "tab-menu-rename-input", selector: '[data-testid="tab-menu-rename-input"]' }, { name: "tab-menu-rename-save", selector: '[data-testid="tab-split-menu"] > form > button' }], select: [{ name: "select-field", selector: '[data-testid="select-demo"]' }, { name: "select-field-label", selector: '[data-testid="select-demo"] > span.truncate' }, { name: "select-chevron", selector: '[data-testid="select-demo"] > svg' }, { name: "select-list", selector: '[role="listbox"]' }, { name: "select-option", selector: '[role="listbox"] > [role="option"]', key: { self: !0, attr: "data-value" } }, { name: "select-option-label", selector: '[role="listbox"] > [role="option"] > span.truncate', key: { closest: '[role="option"]', attr: "data-value" } }, { name: "select-option-check", selector: '[role="listbox"] > [role="option"] > span[aria-hidden]', key: { closest: '[role="option"]', attr: "data-value" } }], "keybind-help": [{ name: "keybind-help-scrim", selector: "body > div.fixed.inset-0" }, { name: "keybind-help-panel", selector: '[data-testid="keybind-help"]' }, { name: "keybind-help-header", selector: '[data-testid="keybind-help"] > div:first-child' }, { name: "keybind-help-title", selector: '[data-testid="keybind-help"] h2' }, { name: "keybind-help-close", selector: '[aria-label="Close keybind help"]' }, { name: "keybind-help-close-glyph", selector: '[aria-label="Close keybind help"] > svg' }, { name: "keybind-help-search", selector: '[data-testid="keybind-help-search"]' }, { name: "keybind-help-list", selector: '[data-testid="keybind-help"] > div:last-child' }, { name: "keybind-help-empty", selector: '[data-testid="keybind-help"] div.text-center' }, { name: "keybind-help-group", selector: '[data-testid="keybind-help"] section' }, { name: "keybind-help-group-title", selector: '[data-testid="keybind-help"] section > h3' }, { name: "keybind-help-row", selector: '[data-testid="keybind-help"] li' }, { name: "keybind-help-keys", selector: '[data-testid="keybind-help"] li > kbd' }, { name: "keybind-help-description", selector: '[data-testid="keybind-help"] li > span' }], launcher: [{ name: "launcher-scrim", selector: "body > div.fixed.inset-0" }, { name: "launcher-panel", selector: '[data-testid="new-session-dialog"]' }, { name: "launcher-title", selector: '[data-testid="new-session-dialog"] > p' }, { name: "launcher-filter", selector: '[data-testid="new-session-filter"]' }, { name: "launcher-list", selector: "#new-session-list" }, { name: "launcher-row", selector: '[data-testid^="new-session-row-"]', key: { self: !0, attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-icon", selector: '[data-testid^="new-session-row-"] > :first-child:not(span):not(kbd)', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-label", selector: '[data-testid^="new-session-row-"] > span.shrink-0', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-detail", selector: '[data-testid^="new-session-row-"] > span.ml-auto', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-key", selector: '[data-testid^="new-session-row-"] > kbd', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-note", selector: "#new-session-list > p" }], "session-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }], "tab-drag": [{ name: "tab-drag-layer", selector: '[data-testid="tab-drag-layer"]' }, { name: "tab-drag-pane", selector: '[data-testid="tab-drag-layer"] > div.bg-surface-1\\/30' }, { name: "tab-drop-zone", selector: '[data-testid="tab-drop-zone"]', key: { self: !0, attr: "data-zone" } }, { name: "tab-drop-label", selector: '[data-testid="tab-drop-zone"] > span' }, { name: "tab-drag-ghost", selector: '[data-testid="tab-drag-ghost"]' }], start: [{ name: "start-panel", selector: '[data-testid="no-session-panel"], [data-testid="cli-start-panel"]' }, { name: "start-column", selector: '[data-testid$="-panel"] > div' }, { name: "start-logo", selector: '[data-testid="no-session-panel"] img' }, { name: "start-name", selector: '[data-testid$="-panel"] h1, [data-testid="no-session-panel"] h1, [data-testid="no-session-panel"] h2' }, { name: "start-hint", selector: '[data-testid$="-panel"] p' }, { name: "start-target", selector: '[data-testid="workspace-start-target"], [data-testid="cli-start-target"]' }, { name: "start-action", selector: '[data-testid="home-add-project"], [data-testid="no-session-create"], [data-testid^="workspace-start-"]:not([data-testid="workspace-start-target"]), [data-testid^="cli-start-agent-"]', key: { self: !0, attr: "data-testid" } }, { name: "start-status", selector: '[role="status"], [role="alert"]' }, { name: "start-status-action", selector: '[role="status"] > button, [role="alert"] > button' }, { name: "start-link", selector: '[data-testid$="-panel"] button.text-subtext-0' }, { name: "start-shortcut-row", selector: '[data-testid="no-session-panel"] dl > div' }, { name: "start-shortcut-label", selector: '[data-testid="no-session-panel"] dl dt' }, { name: "start-shortcut-key", selector: '[data-testid="no-session-panel"] dl kbd' }], "folder-browser": [{ name: "folder-browser", selector: '[data-testid="dir-browser"]' }, { name: "folder-browser-mode-toggle", selector: '[data-testid="dir-browser-mode-toggle"]' }, { name: "folder-browser-up", selector: '[data-testid="dir-browser-up"]' }, { name: "folder-browser-crumbs", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1' }, { name: "folder-browser-crumb", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1 button' }, { name: "folder-browser-filter", selector: '[data-testid="dir-browser-filter"]' }, { name: "folder-browser-list", selector: '[data-testid="dir-browser"] div.overflow-y-auto' }, { name: "folder-browser-entry", selector: '[data-testid^="dir-browser-entry-"]', key: { self: !0, attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-entry-name", selector: '[data-testid^="dir-browser-entry-"] > span:first-child', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-git", selector: '[data-testid^="dir-browser-entry-"] > span:last-child:not(:first-child)', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-note", selector: '[data-testid="dir-browser"] div.overflow-y-auto > div' }, { name: "folder-browser-use", selector: '[data-testid="dir-browser-use"]' }, { name: "folder-browser-path-input", selector: '[data-testid="project-path-input"]' }], instructions: [{ name: "instructions-scrim", selector: "body > div.fixed.inset-0" }, { name: "instructions-panel", selector: '[data-testid="instructions-dialog"]' }, { name: "instructions-title", selector: '[data-testid="instructions-dialog"] > h2' }, { name: "instructions-intro", selector: '[data-testid="instructions-dialog"] > p' }, { name: "instructions-label", selector: '[data-testid="instructions-dialog"] > label > span:first-child' }, { name: "instructions-count", selector: '[data-testid="instructions-count"]' }, { name: "instructions-text", selector: '[data-testid="instructions-text"]' }, { name: "instructions-folders", selector: '[data-testid="instructions-folders"]' }, { name: "instructions-error", selector: '[data-testid="instructions-error"]' }, { name: "instructions-cancel", selector: '[data-testid="instructions-dialog"] > div.flex.justify-end > button:first-child' }, { name: "instructions-save", selector: '[data-testid="instructions-save"]' }], memory: [{ name: "memory-scrim", selector: "body > div.fixed.inset-0", key: { self: !0, attr: "data-testid" } }, { name: "memory-panel", selector: '[data-testid="memory-dialog"]' }, { name: "memory-title", selector: '[data-testid="memory-dialog"] > h2' }, { name: "memory-intro", selector: '[data-testid="memory-dialog"] > p' }, { name: "memory-caps", selector: '[data-testid="memory-caps"]' }, { name: "memory-new", selector: '[data-testid="memory-new"]' }, { name: "memory-enabled", selector: '[data-testid="memory-enabled"]' }, { name: "memory-enabled-label", selector: '[data-testid="memory-dialog"] > label.flex > span' }, { name: "memory-note", selector: '[data-testid="memory-dialog"] > span.text-subtext-0' }, { name: "memory-row", selector: '[data-testid^="memory-row-"]', key: { self: !0, attr: "data-testid", strip: "memory-row-" } }, { name: "memory-open", selector: '[data-testid^="memory-open-"]', key: { self: !0, attr: "data-testid", strip: "memory-open-" } }, { name: "memory-file-title", selector: '[data-testid^="memory-row-"] button > span:first-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-summary", selector: '[data-testid^="memory-row-"] button > span.truncate', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-meta", selector: '[data-testid^="memory-row-"] button > span:last-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-delete", selector: '[data-testid^="memory-delete-"]', key: { self: !0, attr: "data-testid", strip: "memory-delete-" } }, { name: "memory-error", selector: '[data-testid="memory-error"]' }, { name: "memory-close", selector: '[data-testid="memory-dialog"] > div.flex.justify-end > button' }, { name: "memory-file-name", selector: '[data-testid="memory-file-name"]' }, { name: "memory-name", selector: '[data-testid="memory-name"]' }, { name: "memory-count", selector: '[data-testid="memory-count"]' }, { name: "memory-text", selector: '[data-testid="memory-text"]' }, { name: "memory-conflict", selector: '[data-testid="memory-conflict"]' }, { name: "memory-reload", selector: '[data-testid="memory-reload"]' }, { name: "memory-back", selector: '[data-testid="memory-back"]' }, { name: "memory-save", selector: '[data-testid="memory-save"]' }, { name: "memory-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "memory-confirm-message", selector: ".confirm-dialog__message" }], storage: [{ name: "storage-scrim", selector: "body > div.fixed.inset-0", key: { self: !0, attr: "data-testid" } }, { name: "storage-panel", selector: '[data-testid="storage-dialog"]' }, { name: "storage-title", selector: '[data-testid="storage-dialog"] > h2' }, { name: "storage-intro", selector: '[data-testid="storage-dialog"] > p' }, { name: "storage-summary", selector: '[data-testid="storage-summary"] > span' }, { name: "storage-scan", selector: '[data-testid="storage-scan"]' }, { name: "storage-cancel", selector: '[data-testid="storage-cancel"]' }, { name: "storage-list", selector: '[data-testid="storage-list"]' }, { name: "storage-group", selector: '[data-testid^="storage-group-toggle-"]', key: { self: !0, attr: "data-testid", strip: "storage-group-toggle-" } }, { name: "storage-group-tick", selector: '[data-testid^="storage-group-tick-"]', key: { self: !0, attr: "data-testid", strip: "storage-group-tick-" } }, { name: "storage-row", selector: '[data-testid^="storage-row-"]', key: { self: !0, attr: "data-testid", strip: "storage-row-" } }, { name: "storage-tick", selector: '[data-testid^="storage-tick-"]', key: { self: !0, attr: "data-testid", strip: "storage-tick-" } }, { name: "storage-row-label", selector: '[data-testid^="storage-row-"] > span > span:first-child > span:first-child', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-row-size", selector: '[data-testid^="storage-row-"] > span > span:first-child > span:last-child', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-row-path", selector: '[data-testid^="storage-row-"] > span > span:nth-child(2) > span:first-child', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-lock", selector: '[data-testid^="storage-lock-"]', key: { self: !0, attr: "data-testid", strip: "storage-lock-" } }, { name: "storage-warning", selector: '[data-testid^="storage-warning-"]', key: { self: !0, attr: "data-testid", strip: "storage-warning-" } }, { name: "storage-row-error", selector: '[data-testid^="storage-row-"] [role="alert"]', key: { closest: '[data-testid^="storage-row-"]', attr: "data-testid", strip: "storage-row-" } }, { name: "storage-freed", selector: '[data-testid="storage-freed"]' }, { name: "storage-not-scanned", selector: '[data-testid="storage-not-scanned"]' }, { name: "storage-permissions", selector: '[data-testid="storage-permissions"]' }, { name: "storage-close", selector: '[data-testid="storage-dialog"] > div.flex.justify-end > button:first-child' }, { name: "storage-delete", selector: '[data-testid="storage-delete"]' }, { name: "storage-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "storage-confirm-message", selector: ".confirm-dialog__message" }, { name: "storage-confirm-paths", selector: '[data-testid="storage-confirm-paths"]' }, { name: "storage-confirm-warning", selector: '[data-testid^="storage-confirm-warning-"]', key: { self: !0, attr: "data-testid", strip: "storage-confirm-warning-" } }], worktree: [{ name: "worktree-plus", selector: '[data-testid^="worktree-menu-"]' }, { name: "worktree-popover", selector: '[role="dialog"][aria-label="Git worktrees"]' }, { name: "worktree-heading", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:first-child' }, { name: "worktree-project", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:last-child' }, { name: "worktree-list", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto' }, { name: "worktree-note", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto > div:not(.worktree-menu__entry)' }, { name: "worktree-entry", selector: '[data-testid^="worktree-entry-"]', key: { self: !0, attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-branch", selector: ".worktree-menu__entry-branch", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-badge", selector: '[data-testid^="worktree-entry-"] .worktree-menu__entry-branch > span', key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-path", selector: ".worktree-menu__entry-path", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-open", selector: '[data-testid^="worktree-open-"]', key: { self: !0, attr: "data-testid", strip: "worktree-open-" } }, { name: "worktree-remove", selector: '[data-testid^="worktree-remove-"]', key: { self: !0, attr: "data-testid", strip: "worktree-remove-" } }, { name: "worktree-error", selector: '[data-testid="worktree-error"]' }, { name: "worktree-new", selector: '[data-testid="worktree-new"]' }, { name: "worktree-name-input", selector: '[data-testid="worktree-name-input"]' }, { name: "worktree-start-input", selector: '[data-testid="worktree-start-input"]' }, { name: "worktree-branch-input", selector: '[data-testid="worktree-branch-input"]' }, { name: "worktree-parent-select", selector: '[data-testid="worktree-parent-select"]' }, { name: "worktree-new-branch", selector: '[data-testid="worktree-new-branch"]' }, { name: "worktree-path-input", selector: '[data-testid="worktree-path-input"]' }, { name: "worktree-agent-select", selector: '[data-testid="worktree-agent-select"]' }, { name: "worktree-create-cancel", selector: '[data-testid="worktree-create-cancel"]' }, { name: "worktree-create-submit", selector: '[data-testid="worktree-create-submit"]' }, { name: "worktree-setup-edit", selector: '[data-testid="worktree-setup-edit"]' }, { name: "worktree-run-setup", selector: '[data-testid="worktree-run-setup"]' }, { name: "worktree-setup-command", selector: '[data-testid="worktree-setup-command"]' }, { name: "worktree-setup-folder", selector: '[data-testid="worktree-setup-folder"]' }, { name: "worktree-setup-input", selector: '[data-testid="worktree-setup-input"]' }, { name: "worktree-setup-agents", selector: '[data-testid="worktree-setup-agents"]' }, { name: "worktree-setup-cancel", selector: '[data-testid="worktree-setup-cancel"]' }, { name: "worktree-setup-save", selector: '[data-testid="worktree-setup-save"]' }, { name: "worktree-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "worktree-confirm-message", selector: ".confirm-dialog__message" }, { name: "worktree-confirm-accept", selector: '[data-testid="confirm-accept"]' }, { name: "worktree-confirm-cancel", selector: '[data-testid="confirm-cancel"]' }], "terminal-search": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "term-search", selector: '[data-testid="term-search"]' }, { name: "term-search-input", selector: '[data-testid="term-search-input"]' }, { name: "term-search-button", selector: '[data-testid="term-search"] > button', key: { self: !0, attr: "title" } }], "agent-control": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "agent-control-chip", selector: '[data-testid="agent-control-chip"]' }, { name: "agent-control-label", selector: '[data-testid="agent-control-chip"] > span' }, { name: "agent-control-button", selector: '[data-testid="agent-control-chip"] > button' }, { name: "agent-control-error", selector: ".terminal__cli-error" }, { name: "agent-control-ended", selector: ".terminal__exited", key: { self: !0, attr: "data-testid" } }, { name: "agent-control-ended-text", selector: ".terminal__exited-text" }, { name: "agent-control-ended-button", selector: ".terminal__exited-actions > button", key: { self: !0, attr: "data-testid" } }], "phone-size": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "phone-size-notice", selector: '[data-testid="phone-size-notice"]' }, { name: "phone-size-chip", selector: '[data-testid="phone-size-chip"]' }, { name: "phone-size-heading", selector: '[data-testid="phone-size-notice"] span.font-semibold' }, { name: "phone-size-text", selector: '[data-testid="phone-size-notice"] span:not(.font-semibold)' }, { name: "phone-size-fold", selector: '[aria-label="Keep phone size and hide this"]' }, { name: "phone-size-button", selector: '[data-testid="phone-size-notice"] div.flex.flex-wrap > button, [data-testid="phone-size-chip"] > button' }], window: [{ name: "sidebar-card", selector: '[data-testid="sidebar-card"]' }, { name: "main-card", selector: '[data-testid="main-card"]' }, { name: "tools-card", selector: '[data-testid="tools-card"]' }, { name: "sidebar-toggle", selector: '[data-testid="sidebar-collapse-toggle"]' }, { name: "drawer-toggle", selector: '[data-testid="workspace-tools-toggle"]' }, { name: "resize-sidebar", selector: '[data-testid="resize-sidebar"]' }, { name: "resize-tools", selector: '[data-testid="resize-tools"]' }, { name: "tools-tab", selector: 'nav[aria-label="Files, Git and Browser"] > button' }, { name: "status-bar", selector: "footer.status-bar" }], settings: [{ name: "settings-modal", selector: '[data-testid="settings-modal"]' }, { name: "settings-nav-card", selector: '[data-testid="settings-modal"] > nav' }, { name: "settings-close", selector: '[data-testid="settings-close"]' }, { name: "settings-nav", selector: 'nav [data-testid^="settings-nav-"]', key: { self: !0, attr: "data-testid", strip: "settings-nav-" } }, { name: "settings-main-card", selector: '[data-testid="settings-modal"] > main' }, { name: "settings-search", selector: '[data-testid="settings-search"]' }, { name: "settings-title", selector: '[data-testid="settings-modal"] > main h1' }, { name: "settings-body", selector: '[data-testid="settings-modal"] .settings-modal__body' }, { name: "settings-group-title", selector: '[data-testid="settings-modal"] > main h3' }, { name: "settings-group-card", selector: '[data-testid="settings-modal"] > main section > div.rounded-ui' }, { name: "settings-row", selector: '[data-testid="settings-modal"] [data-setting-row]' }, { name: "settings-row-title", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:first-child' }, { name: "settings-row-description", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:nth-child(2)' }, { name: "settings-result-title", selector: '[data-testid^="settings-result-"] > h2' }], files: [{ name: "files-explorer", selector: '[data-testid="workspace-files-view"]' }, { name: "files-tree", selector: '[data-testid="workspace-file-tree-scroll"]' }, { name: "files-refresh", selector: '[aria-label="Refresh file tree"]' }, { name: "files-entry", selector: '[data-testid^="workspace-file-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-icon", selector: '[data-testid^="workspace-file-entry-"] > svg[data-file-icon]', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-name", selector: '[data-testid^="workspace-file-entry-"] > span.flex-1', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-pane", selector: '[data-testid="workspace-file-pane"]' }, { name: "files-file-title", selector: ".workspace-files__file-title > span:first-child" }, { name: "files-dirty", selector: '.workspace-files__file-title > span[title="Unsaved changes"]' }, { name: "files-ask-agent", selector: '[data-testid="workspace-file-ask-agent"]' }, { name: "files-ask-agent-label", selector: '[data-testid="workspace-file-ask-agent"]', textRange: !0 }, { name: "files-save", selector: ".workspace-files__save" }, { name: "files-markdown-view", selector: '[aria-label="Markdown view"]' }, { name: "files-markdown-preview-button", selector: '[aria-label="Markdown view"] > button:last-child' }, { name: "files-markdown-preview", selector: '[data-testid="workspace-markdown-preview"]' }, { name: "files-conflict", selector: '[data-testid="workspace-file-conflict"]' }, { name: "files-conflict-title", selector: '[data-testid="workspace-file-conflict"] > strong' }, { name: "files-conflict-action", selector: '[data-testid="workspace-file-conflict"] button' }, { name: "files-editor", selector: '[data-testid="workspace-file-editor-area"]' }, { name: "editor-text", selector: '[data-testid="workspace-file-editor-area"] .cm-scroller' }, { name: "files-asset", selector: '[data-testid="workspace-file-asset"]' }, { name: "files-asset-header", selector: '[data-testid="workspace-file-asset"] > header' }, { name: "files-asset-title", selector: '[data-testid="workspace-file-asset"] > header > strong' }, { name: "files-image-viewer", selector: '[data-testid="workspace-image-viewer"]' }, { name: "files-image-toolbar", selector: '[data-testid="workspace-image-viewer"] > [role="toolbar"]' }, { name: "files-image-status", selector: '[data-testid="workspace-image-info"]' }], review: [{ name: "review-root", selector: '[data-testid="workspace-git-review"]' }, { name: "git-refresh", selector: '[data-testid="git-refresh"]' }, { name: "git-header", selector: '[data-testid="git-header"]' }, { name: "git-status-pill", selector: '[data-testid="git-status-pill"]' }, { name: "git-open-tab", selector: '[data-testid="git-open-tab"]' }, { name: "git-toolbar", selector: '[data-testid="git-toolbar"]' }, { name: "git-diff-target", selector: '[data-testid="git-diff-target"]' }, { name: "git-turn-session", selector: '[data-testid="git-turn-session"]' }, { name: "git-status", selector: '[data-testid="git-status"]' }, { name: "git-change", selector: '[data-testid^="git-change-"]', key: { self: !0, attr: "data-testid", strip: "git-change-" } }, { name: "git-dir", selector: '[data-testid^="git-dir-"]', key: { self: !0, attr: "data-testid", strip: "git-dir-" } }, { name: "git-rail-toggle", selector: '[data-testid="git-rail-toggle"]' }, { name: "git-changes", selector: '[role="tree"][aria-label="Changed paths"]' }, { name: "git-diff", selector: '[data-testid="git-diff"]' }, { name: "git-diff-empty", selector: '[data-testid="git-diff-empty"]' }, { name: "git-file-header", selector: '[data-testid="git-diff"] article > header' }, { name: "git-hunk-header", selector: '[data-testid="git-diff"] section > div:first-child' }, { name: "git-diff-line", selector: '[data-testid="git-diff-line"]' }, { name: "git-line-comments", selector: '[data-testid="git-line-comments"]' }, { name: "git-comment-composer", selector: '[data-testid="git-comment-composer"]' }], chat: [{ name: "chat-root", selector: '[data-testid="native-cli-chat"]' }, { name: "chat-list", selector: ".chat__list" }, { name: "chat-empty", selector: ".chat__list > div > p" }, { name: "chat-user", selector: ".message--user" }, { name: "chat-assistant", selector: ".message--assistant" }, { name: "chat-markdown", selector: '[data-testid="chat-markdown"]' }, { name: "chat-ui", selector: '[data-testid="native-cli-perch-ui"]' }, { name: "chat-ui-callout", selector: '[data-ui="callout"]' }, { name: "chat-ui-stat", selector: '[data-ui="stats"] > div:not([data-ui-rest])' }, { name: "chat-ui-table", selector: '[data-ui="table"]' }, { name: "chat-ui-cell", selector: '[data-ui="table"] [role="cell"]' }, { name: "chat-ui-step", selector: '[data-ui="steps"] > li[data-state]' }, { name: "chat-ui-bar", selector: '[data-ui="bars"] > div:not([data-ui-rest])' }, { name: "chat-ui-bar-fill", selector: '[data-ui="bars"] > div:not([data-ui-rest]) > span:nth-child(2) > span' }, { name: "chat-run", selector: '[data-testid="native-cli-run"]' }, { name: "chat-run-summary", selector: '[data-testid="native-cli-run"] > summary' }, { name: "chat-run-label", selector: '[data-testid="native-cli-run"] > summary', textRange: !0 }, { name: "chat-run-step", selector: '[data-testid="native-cli-run"] [data-native-step]' }, { name: "chat-diff-card", selector: '[data-testid="native-cli-diff-card"]' }, { name: "chat-diff-toggle", selector: '[data-testid="native-cli-diff-card"] button[aria-expanded]' }, { name: "chat-diff-rows", selector: '[data-testid="native-cli-diff-rows"]' }, { name: "chat-diff-row", selector: '[data-testid="native-cli-diff-rows"] > div' }, { name: "chat-turn-rollup", selector: '[data-testid="native-cli-turn-rollup"]' }, { name: "chat-changed-files", selector: '[data-testid="native-cli-changed-files"]' }, { name: "chat-changed-file", selector: '[data-testid="native-cli-changed-files"] summary' }, { name: "chat-now", selector: '[data-testid="native-cli-now"]' }, { name: "chat-working", selector: '[data-testid="native-cli-working"]' }, { name: "chat-request", selector: '[data-testid="native-cli-request"]' }, { name: "chat-request-detail", selector: '[data-testid="native-cli-request-detail"]' }, { name: "chat-request-option", selector: '[data-testid^="native-cli-request-option-"]', key: { self: !0, attr: "data-testid", strip: "native-cli-request-option-" } }, { name: "chat-outbox", selector: "[data-native-outbox]" }, { name: "chat-sender-card", selector: '[data-testid="native-cli-sender-card"]' }, { name: "chat-sender-title", selector: '[data-testid="native-cli-sender-title"]' }, { name: "chat-sender-preview", selector: '[data-testid="native-cli-sender-preview"]' }, { name: "chat-sender-body", selector: '[data-testid="native-cli-sender-body"]' }, { name: "chat-rail", selector: '[data-testid="native-cli-rail"]' }, { name: "chat-rail-tick", selector: '[data-testid="native-cli-rail"] > button' }, { name: "chat-find", selector: '[data-testid="native-cli-find"]' }, { name: "chat-find-field", selector: '[aria-label="Find in chat"]' }, { name: "chat-find-count", selector: '[data-testid="native-cli-find-count"]' }, { name: "chat-chips", selector: '[data-testid="native-cli-chips"]' }, { name: "chat-tasks", selector: '[data-testid="native-cli-tasks"]' }, { name: "chat-tasks-chip", selector: '[data-testid="native-cli-tasks-chip"]' }, { name: "chat-decisions-chip", selector: '[data-testid="native-cli-decisions-chip"]' }, { name: "chat-control-bar", selector: '[data-testid="native-cli-control-bar"]' }, { name: "chat-composer-box", selector: ".chat__input" }, { name: "chat-composer", selector: '[data-testid="native-cli-composer"]' }, { name: "chat-add", selector: '[data-testid="native-cli-add"]' }, { name: "chat-add-menu", selector: '[role="menu"][aria-label="Add to message"]' }, { name: "chat-add-item", selector: '[role="menu"][aria-label="Add to message"] > button', key: { self: !0, attr: "data-testid", strip: "native-cli-add-" } }, { name: "chat-folder", selector: '[data-testid="native-cli-folder"]' }, { name: "chat-mode", selector: '[data-testid="native-cli-permission-mode"]' }, { name: "chat-model", selector: ".native-cli-chat__model" }, { name: "chat-context", selector: '[data-testid="native-cli-context"]' }, { name: "chat-send", selector: '.chat__input button[type="submit"]' }, { name: "chat-menu", selector: '[data-testid="native-cli-menu"]' }, { name: "chat-menu-option", selector: '[data-testid="native-cli-menu"] > [role="option"]' }] };
export {
  rk as NAMED_ELEMENTS,
  Jb as React,
  jv as SCHEMA,
  ak as SCROLL_AREAS,
  nk as STYLE_KEYS,
  lk as describeToGpui,
  I_ as jsxRuntime,
  P_ as mount,
  tk as reactDom,
  ek as sdk
};
