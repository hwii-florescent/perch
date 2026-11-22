function Oc(n, a) {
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
const $0 = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active", "disabled", "enabled", "checked"]), F0 = /* @__PURE__ */ new Set(["not", "is", "where", "has", "nth-child"]), I0 = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "root", ...$0]);
function lc(n) {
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
  return [lc(n.slice(a, r)), r];
}
function P0(n, a) {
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
function Rc(n) {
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
function tb(n, a) {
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
      r.attrs.push({ name: lc(d[1]).toLowerCase(), op: d[2] ?? null, value: p === void 0 ? null : lc(p) }), a = c + 1, i = !0;
      continue;
    }
    if (s === ":") {
      if (n[a + 1] === ":") {
        const [p, g] = tr(n, a + 2), y = p.toLowerCase();
        if (y !== "before" && y !== "after") throw new he(`::${y} is not supported`);
        if (r.pseudoElement = y, a = g, i = !0, a < n.length && !/[\s>]/.test(n[a])) throw new he(`nothing may follow ::${y} in ${JSON.stringify(n)}`);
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
        if (!F0.has(d)) throw new he(`:${d}() is not supported`);
        const p = P0(n, a + 1), g = n.slice(a + 1, p).trim();
        if (a = p + 1, d === "nth-child") {
          if (!/^\d+$/.test(g)) throw new he(`:nth-child(${g}) is not supported (only a number)`);
          r.pseudos.push({ name: d, n: Number(g) });
        } else {
          const y = Rc(g).map(Dc);
          if (d === "has" && y.some((v) => v.length !== 1)) throw new he(`:has(${g}) is not supported (only a compound selector)`);
          r.pseudos.push({ name: d, list: y });
        }
      } else {
        if (!I0.has(d)) throw new he(`:${d} is not supported`);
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
function Dc(n) {
  const a = [];
  let r = 0, i = null;
  for (n = n.trim(); r < n.length; ) {
    const [s, c] = tb(n, r);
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
const Of = /* @__PURE__ */ new Map();
function ts(n) {
  let a = Of.get(n);
  return a || (a = Rc(n).map(Dc), Of.set(n, a)), a;
}
function Fm(n) {
  const a = [0, 0, 0], r = (i) => {
    a[0] += i[0], a[1] += i[1], a[2] += i[2];
  };
  for (const { compound: i } of n) {
    i.id && a[0]++, a[1] += i.classes.length + i.attrs.length, i.tag && i.tag !== "*" && a[2]++, i.pseudoElement && a[2]++;
    for (const s of i.pseudos)
      if (s.name !== "where")
        if (s.list) {
          const c = s.list.map(Fm).sort((f, d) => d[0] - f[0] || d[1] - f[1] || d[2] - f[2])[0];
          r(c);
        } else a[1]++;
  }
  return a;
}
function eb(n, { name: a, op: r, value: i }) {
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
function xi(n) {
  return n.parentElement ? n.parentElement.children : [n];
}
function Im(n, a) {
  for (const r of n.children) if (a(r) || Im(r, a)) return !0;
  return !1;
}
function Pm(n, a, r, i) {
  if ((a.pseudoElement ?? null) !== (i ? r.pseudo ?? null : null) || a.tag && a.tag !== "*" && n.tagName !== a.tag || a.id && n.getAttribute("id") !== a.id) return !1;
  if (a.classes.length) {
    const s = n.classSet ?? new Set(n.classList ?? []);
    for (const c of a.classes) if (!s.has(c)) return !1;
  }
  for (const s of a.attrs) if (!eb(n, s)) return !1;
  for (const s of a.pseudos)
    switch (s.name) {
      case "first-child":
        if (xi(n)[0] !== n) return !1;
        break;
      case "only-child":
        if (xi(n).length !== 1) return !1;
        break;
      case "last-child": {
        const c = xi(n);
        if (c[c.length - 1] !== n) return !1;
        break;
      }
      case "nth-child":
        if (xi(n).indexOf(n) !== s.n - 1) return !1;
        break;
      case "root":
        if (!n.isDocumentRoot) return !1;
        break;
      case "not":
        if (s.list.some((c) => pl(n, c, r, i))) return !1;
        break;
      case "has":
        if (n.watchesDescendants = !0, !s.list.some(([{ compound: c }]) => Im(n, (f) => Pm(f, c, r, !1)))) return !1;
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
    const { compound: p, combinator: g } = a[f];
    if (!Pm(c, p, r, d)) return !1;
    if (f === 0) return !0;
    if (g === ">") return !!c.parentElement && s(c.parentElement, f - 1, !1);
    for (let y = c.parentElement; y; y = y.parentElement) if (s(y, f - 1, !1)) return !0;
    return !1;
  };
  return s(n, a.length - 1, i);
}
function nb(n, a, r = {}) {
  return (typeof a == "string" ? ts(a) : a).some((s) => pl(n, s, r));
}
function rc(n, a, r = {}) {
  return pl(n, a, r);
}
function fr(n, a, r = {}) {
  const i = ts(a), s = [], c = (f) => {
    for (const d of f.children)
      i.some((p) => pl(d, p, r)) && s.push(d), c(d);
  };
  return c(n), s;
}
function tp(n, a, r = {}) {
  const i = ts(a);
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
//! and (where the engine has none) `setTimeout`/`clearTimeout`/`queueMicrotask` on `globalThis`, so a module that
//! names them as globals runs unchanged. `window`, `document`, `localStorage` and `HTMLElement` read the record at
//! `globalThis[GLOBALS]`, which each mount sets to its own and a host running several screens in one script context
//! sets to the running screen's.
let ab = 1;
class ic {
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
class Bc {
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
let lb = 0;
const sc = () => ++lb;
class es {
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
class le extends Bc {
  constructor(a, r = {}, i = null) {
    super(), this.nodeType = 1, this.id = `n${ab++}`, this.tagName = a.toLowerCase(), this.props = r, this.childNodes = [], this.parentNode = null, this.ownerDocument = i, this.hidden = !1, this.state = { hover: !1, focus: !1, active: !1 }, this.bounds = null, this.version = 0, this.attrStamp = 0, this.stamp = 0;
  }
  /** Its props, attributes or state changed. */
  touch() {
    this.version++, this.attrStamp = sc(), this.mark();
  }
  /** Its subtree changed: it and its ancestors are described again (their styles are kept unless they changed). */
  mark() {
    const a = sc();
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
    return nb(this, a);
  }
  closest(a) {
    return tp(this, a);
  }
  querySelectorAll(a) {
    return fr(this, a);
  }
  querySelector(a) {
    return fr(this, a)[0] ?? null;
  }
  /** Where the engine last laid this element out (`HostDocument.measure`); else, before its first layout, a box the
   * engine reported another way (the direct children of a scroll area, a pressed element); else a zero box. */
  getBoundingClientRect() {
    const a = this.ownerDocument?.measure?.(this) ?? this.ownerDocument?.itemBounds?.(this.id) ?? this.bounds;
    return a ? new ic(a.x, a.y, a.width, a.height) : new ic();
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
          return d === "setProperty" ? (p, g) => c(r(p), g) : d === "removeProperty" ? (p) => {
            const g = s(r(p));
            return c(r(p), ""), g;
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
    return Rf(this);
  }
  /** `outerHTML` without the attributes named in `omit` (by their DOM names), as the web's drag strips its copy. */
  copyMarkup(a = []) {
    return Rf(this, a);
  }
}
const ep = Symbol("perch.stale-layout"), np = 3;
let Ri = !1;
function ap(n) {
  return () => {
    let a, r = !1;
    const i = (s) => {
      const c = Ri;
      Ri = s < np;
      try {
        a = n();
      } catch (f) {
        const d = f?.[ep];
        if (!d) throw f;
        d.retries.push(() => {
          r || i(s + 1);
        });
      } finally {
        Ri = c;
      }
    };
    return i(0), () => {
      r = !0, typeof a == "function" && a();
    };
  };
}
const oc = "perch-dom:", rb = /* @__PURE__ */ new Set(["children", "key", "ref", "dangerouslySetInnerHTML"]), ib = { class: "className", for: "htmlFor", tabindex: "tabIndex" };
function Rf(n, a = []) {
  const r = new Set(a.map((s) => ib[s] ?? s)), i = (s) => {
    if (!(s instanceof le)) return { x: s.data, ...s.hidden ? { h: 1 } : {} };
    const c = {};
    for (const [f, d] of Object.entries(s.props))
      rb.has(f) || r.has(f) || d == null || typeof d == "function" || typeof d == "symbol" || (c[f] = d);
    return { t: s.tagName, p: c, c: s.childNodes.map(i), ...s.hidden ? { h: 1 } : {} };
  };
  return oc + JSON.stringify(i(n));
}
function sb(n, a) {
  if (typeof n != "string" || !n.startsWith(oc)) return null;
  let r;
  try {
    r = JSON.parse(n.slice(oc.length));
  } catch {
    return null;
  }
  const i = (c) => !!c && typeof c == "object" && !Array.isArray(c), s = (c) => {
    if (!i(c)) throw new Error("not a node");
    let f;
    if (typeof c.x == "string") f = new es(c.x);
    else {
      if (typeof c.t != "string" || !/^[a-z][a-z0-9-]*$/i.test(c.t) || !i(c.p) || !Array.isArray(c.c)) throw new Error("not an element");
      f = new le(c.t, c.p, a);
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
class ob {
  observe() {
  }
  unobserve() {
  }
  disconnect() {
  }
}
class cb {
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
function Df(n) {
  for (let a = n; a instanceof le; a = a.parentElement) a.touch();
}
class ub extends Bc {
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
    if (Ri && (!i || this.stale?.())) throw { [ep]: this };
    return i ?? null;
  }
  /** An element's `style` was written: the tree is described again once the writing script is done. */
  restyled() {
    this.restyling || (this.restyling = !0, queueMicrotask(() => {
      this.restyling = !1, this.afterCommit?.();
    }));
  }
  focus(a) {
    (this.activeElement !== a || !a.state.focus) && (this.activeElement && this.activeElement !== a && this.blur(this.activeElement), this.activeElement = a, a.state.focus = !0, a.state.pointerFocus = !1, Df(a), this.restyled()), this.perch?.focused?.(a);
  }
  blur(a) {
    a.state.focus = !1, Df(a), this.restyled(), this.activeElement === a && (this.activeElement = this.body);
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
    return fr(this.documentElement, a);
  }
  querySelector(a) {
    return this.querySelectorAll(a)[0] ?? null;
  }
  /** The element whose `id` prop is `id` (React's `useId` ids are not selectors). */
  getElementById(a) {
    return fr(this.documentElement, "*").find((r) => r.props?.id === a) ?? null;
  }
}
class db extends Bc {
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
function lp(n) {
  return {
    setTimeout: (a, r = 0, ...i) => n.setTimeout(() => a(...i), Math.max(0, Number(r) || 0)),
    clearTimeout: (a) => {
      a != null && n.clearTimeout(a);
    }
  };
}
const Bf = Symbol.for("perch.react.globals");
function ln(n, a, r) {
  Object.defineProperty(n, a, { value: r, configurable: !0, writable: !0, enumerable: !1 });
}
function fb(n, a = globalThis) {
  const r = new ub(n), i = new db(n, r);
  r.defaultView = i;
  const s = n.storage ?? new cb();
  if (typeof a.setTimeout != "function") {
    if (typeof n.setTimeout != "function") throw new Error("the engine has no setTimeout and the perch host gives none (perch.setTimeout)");
    const d = lp(n);
    ln(a, "setTimeout", d.setTimeout), ln(a, "clearTimeout", d.clearTimeout);
  }
  typeof a.queueMicrotask != "function" && ln(a, "queueMicrotask", (d) => {
    Promise.resolve().then(d);
  }), ln(a, "requestAnimationFrame", (d) => a.setTimeout(() => d(Date.now()), 0)), ln(a, "cancelAnimationFrame", (d) => a.clearTimeout(d));
  const c = { document: r, window: i, localStorage: s, HTMLElement: le, Element: le };
  for (const d of Object.keys(c))
    Object.defineProperty(a, d, { get: () => a[Bf]?.[d], configurable: !0, enumerable: !1 });
  a[Bf] = c, ln(a, "DOMRect", ic), ln(a, "getComputedStyle", pb), typeof a.CSS?.escape != "function" && ln(a, "CSS", { escape: mb }), typeof a.ResizeObserver != "function" && ln(a, "ResizeObserver", ob);
  const f = a.navigator && typeof a.navigator == "object" ? a.navigator : {};
  if (!f.clipboard && n.clipboard)
    try {
      ln(f, "clipboard", n.clipboard);
    } catch {
    }
  return a.navigator || ln(a, "navigator", f), { document: r, window: i, globals: c };
}
function mb(n) {
  const a = String(n);
  let r = "";
  for (let i = 0; i < a.length; i++) {
    const s = a.charCodeAt(i);
    s === 0 ? r += "�" : s >= 1 && s <= 31 || s === 127 || s >= 48 && s <= 57 && (i === 0 || i === 1 && a[0] === "-") ? r += `\\${s.toString(16)} ` : i === 0 && a === "-" ? r += "\\-" : s >= 128 || s === 45 || s === 95 || s >= 48 && s <= 57 || s >= 65 && s <= 90 || s >= 97 && s <= 122 ? r += a[i] : r += `\\${a[i]}`;
  }
  return r;
}
function pb(n) {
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
function cc(n, a = !1) {
  if (!(a ? n?.tagName === "input" && rp(n) : n?.tagName === "button" && !/^(button|reset)$/.test(String(n.props.type ?? "submit")) && !n.props.disabled)) return null;
  for (let i = n.parentElement; i; i = i.parentElement) if (i.tagName === "form") return i;
  return null;
}
const rp = (n) => n?.tagName === "textarea" || n?.tagName === "input" && /^(text|search|url|email|tel|password|number|)$/.test(String(n.props.type ?? ""));
//! Evaluated before anything else in the runtime bundle: React's scheduler reads `setTimeout` and `queueMicrotask`
//! once, when it loads, so an engine without them (QuickJS) gets the host's (`perch.setTimeout`) first.
const Hf = globalThis.perch;
if (typeof globalThis.setTimeout != "function" && typeof Hf?.setTimeout == "function") {
  const n = lp(Hf);
  globalThis.setTimeout = n.setTimeout, globalThis.clearTimeout = n.clearTimeout;
}
typeof globalThis.queueMicrotask != "function" && (globalThis.queueMicrotask = (n) => {
  Promise.resolve().then(n);
});
function Hc(n) {
  return n && n.__esModule && Object.prototype.hasOwnProperty.call(n, "default") ? n.default : n;
}
function hb(n) {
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
var Yo = { exports: {} }, vt = {};
/**
 * @license React
 * react.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Uf;
function gb() {
  if (Uf) return vt;
  Uf = 1;
  var n = Symbol.for("react.transitional.element"), a = Symbol.for("react.portal"), r = Symbol.for("react.fragment"), i = Symbol.for("react.strict_mode"), s = Symbol.for("react.profiler"), c = Symbol.for("react.consumer"), f = Symbol.for("react.context"), d = Symbol.for("react.forward_ref"), p = Symbol.for("react.suspense"), g = Symbol.for("react.memo"), y = Symbol.for("react.lazy"), v = Symbol.for("react.activity"), b = Symbol.iterator;
  function k(j) {
    return j === null || typeof j != "object" ? null : (j = b && j[b] || j["@@iterator"], typeof j == "function" ? j : null);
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
  }, E = Object.assign, M = {};
  function L(j, W, at) {
    this.props = j, this.context = W, this.refs = M, this.updater = at || C;
  }
  L.prototype.isReactComponent = {}, L.prototype.setState = function(j, W) {
    if (typeof j != "object" && typeof j != "function" && j != null)
      throw Error(
        "takes an object of state variables to update or a function which returns an object of state variables."
      );
    this.updater.enqueueSetState(this, j, W, "setState");
  }, L.prototype.forceUpdate = function(j) {
    this.updater.enqueueForceUpdate(this, j, "forceUpdate");
  };
  function N() {
  }
  N.prototype = L.prototype;
  function D(j, W, at) {
    this.props = j, this.context = W, this.refs = M, this.updater = at || C;
  }
  var Q = D.prototype = new N();
  Q.constructor = D, E(Q, L.prototype), Q.isPureReactComponent = !0;
  var J = Array.isArray;
  function I() {
  }
  var w = { H: null, A: null, T: null, S: null }, h = Object.prototype.hasOwnProperty;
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
  function S(j) {
    return typeof j == "object" && j !== null && j.$$typeof === n;
  }
  function A(j) {
    var W = { "=": "=0", ":": "=2" };
    return "$" + j.replace(/[=:]/g, function(at) {
      return W[at];
    });
  }
  var H = /\/+/g;
  function F(j, W) {
    return typeof j == "object" && j !== null && j.key != null ? A("" + j.key) : W.toString(36);
  }
  function $(j) {
    switch (j.status) {
      case "fulfilled":
        return j.value;
      case "rejected":
        throw j.reason;
      default:
        switch (typeof j.status == "string" ? j.then(I, I) : (j.status = "pending", j.then(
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
  function T(j, W, at, lt, ut) {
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
              return St = j._init, T(
                St(j._payload),
                W,
                at,
                lt,
                ut
              );
          }
      }
    if (St)
      return ut = ut(j), St = lt === "" ? "." + F(j, 0) : lt, J(ut) ? (at = "", St != null && (at = St.replace(H, "$&/") + "/"), T(ut, W, at, "", function(on) {
        return on;
      })) : ut != null && (S(ut) && (ut = z(
        ut,
        at + (ut.key == null || j && j.key === ut.key ? "" : ("" + ut.key).replace(
          H,
          "$&/"
        ) + "/") + St
      )), W.push(ut)), 1;
    St = 0;
    var $t = lt === "" ? "." : lt + ":";
    if (J(j))
      for (var bt = 0; bt < j.length; bt++)
        lt = j[bt], ft = $t + F(lt, bt), St += T(
          lt,
          W,
          at,
          ft,
          ut
        );
    else if (bt = k(j), typeof bt == "function")
      for (j = bt.call(j), bt = 0; !(lt = j.next()).done; )
        lt = lt.value, ft = $t + F(lt, bt++), St += T(
          lt,
          W,
          at,
          ft,
          ut
        );
    else if (ft === "object") {
      if (typeof j.then == "function")
        return T(
          $(j),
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
  function R(j, W, at) {
    if (j == null) return j;
    var lt = [], ut = 0;
    return T(j, lt, "", "", function(ft) {
      return W.call(at, ft, ut++);
    }), lt;
  }
  function K(j) {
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
  var q = typeof reportError == "function" ? reportError : function(j) {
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
  }, G = {
    map: R,
    forEach: function(j, W, at) {
      R(
        j,
        function() {
          W.apply(this, arguments);
        },
        at
      );
    },
    count: function(j) {
      var W = 0;
      return R(j, function() {
        W++;
      }), W;
    },
    toArray: function(j) {
      return R(j, function(W) {
        return W;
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
  return vt.Activity = v, vt.Children = G, vt.Component = L, vt.Fragment = r, vt.Profiler = s, vt.PureComponent = D, vt.StrictMode = i, vt.Suspense = p, vt.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = w, vt.__COMPILER_RUNTIME = {
    __proto__: null,
    c: function(j) {
      return w.H.useMemoCache(j);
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
    var lt = E({}, j.props), ut = j.key;
    if (W != null)
      for (ft in W.key !== void 0 && (ut = "" + W.key), W)
        !h.call(W, ft) || ft === "key" || ft === "__self" || ft === "__source" || ft === "ref" && W.ref === void 0 || (lt[ft] = W[ft]);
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
        h.call(W, lt) && lt !== "key" && lt !== "__self" && lt !== "__source" && (ut[lt] = W[lt]);
    var St = arguments.length - 2;
    if (St === 1) ut.children = at;
    else if (1 < St) {
      for (var $t = Array(St), bt = 0; bt < St; bt++)
        $t[bt] = arguments[bt + 2];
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
  }, vt.isValidElement = S, vt.lazy = function(j) {
    return {
      $$typeof: y,
      _payload: { _status: -1, _result: j },
      _init: K
    };
  }, vt.memo = function(j, W) {
    return {
      $$typeof: g,
      type: j,
      compare: W === void 0 ? null : W
    };
  }, vt.startTransition = function(j) {
    var W = w.T, at = {};
    w.T = at;
    try {
      var lt = j(), ut = w.S;
      ut !== null && ut(at, lt), typeof lt == "object" && lt !== null && typeof lt.then == "function" && lt.then(I, q);
    } catch (ft) {
      q(ft);
    } finally {
      W !== null && at.types !== null && (W.types = at.types), w.T = W;
    }
  }, vt.unstable_useCacheRefresh = function() {
    return w.H.useCacheRefresh();
  }, vt.use = function(j) {
    return w.H.use(j);
  }, vt.useActionState = function(j, W, at) {
    return w.H.useActionState(j, W, at);
  }, vt.useCallback = function(j, W) {
    return w.H.useCallback(j, W);
  }, vt.useContext = function(j) {
    return w.H.useContext(j);
  }, vt.useDebugValue = function() {
  }, vt.useDeferredValue = function(j, W) {
    return w.H.useDeferredValue(j, W);
  }, vt.useEffect = function(j, W) {
    return w.H.useEffect(j, W);
  }, vt.useEffectEvent = function(j) {
    return w.H.useEffectEvent(j);
  }, vt.useId = function() {
    return w.H.useId();
  }, vt.useImperativeHandle = function(j, W, at) {
    return w.H.useImperativeHandle(j, W, at);
  }, vt.useInsertionEffect = function(j, W) {
    return w.H.useInsertionEffect(j, W);
  }, vt.useLayoutEffect = function(j, W) {
    return w.H.useLayoutEffect(j, W);
  }, vt.useMemo = function(j, W) {
    return w.H.useMemo(j, W);
  }, vt.useOptimistic = function(j, W) {
    return w.H.useOptimistic(j, W);
  }, vt.useReducer = function(j, W, at) {
    return w.H.useReducer(j, W, at);
  }, vt.useRef = function(j) {
    return w.H.useRef(j);
  }, vt.useState = function(j) {
    return w.H.useState(j);
  }, vt.useSyncExternalStore = function(j, W, at) {
    return w.H.useSyncExternalStore(
      j,
      W,
      at
    );
  }, vt.useTransition = function() {
    return w.H.useTransition();
  }, vt.version = "19.2.8", vt;
}
var qf;
function bb() {
  return qf || (qf = 1, Yo.exports = gb()), Yo.exports;
}
var B = bb();
const ip = /* @__PURE__ */ Hc(B), vb = /* @__PURE__ */ Oc({
  __proto__: null,
  default: ip
}, [B]);
//! "react" as the runtime bundles it, for its own code, the stock screens and every screen's `react` import: React
//! itself, with `useEffect` and `useLayoutEffect` run through `measured` (`dom.mjs`), so an effect that measures a
//! box the engine has not laid out yet runs again once it has (layout readback).
const yb = ip ?? vb;
function gt(n, a) {
  return B.useEffect(ap(n), a);
}
function Ba(n, a) {
  return B.useLayoutEffect(ap(n), a);
}
const xb = /* @__PURE__ */ Oc({
  __proto__: null,
  default: yb,
  useEffect: gt,
  useLayoutEffect: Ba
}, [B]);
var Vo = { exports: {} }, er = {};
/**
 * @license React
 * react-jsx-runtime.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Lf;
function wb() {
  if (Lf) return er;
  Lf = 1;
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
var Gf;
function _b() {
  return Gf || (Gf = 1, Vo.exports = wb()), Vo.exports;
}
var V = _b();
const kb = /* @__PURE__ */ Hc(V), K2 = /* @__PURE__ */ Oc({
  __proto__: null,
  default: kb
}, [V]);
var Ko = { exports: {} }, Qo = { exports: {} };
const Sb = /* @__PURE__ */ hb(xb);
var Xo = { exports: {} }, Zo = {};
/**
 * @license React
 * scheduler.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Yf;
function Eb() {
  return Yf || (Yf = 1, (function(n) {
    function a(T, R) {
      var K = T.length;
      T.push(R);
      t: for (; 0 < K; ) {
        var q = K - 1 >>> 1, G = T[q];
        if (0 < s(G, R))
          T[q] = R, T[K] = G, K = q;
        else break t;
      }
    }
    function r(T) {
      return T.length === 0 ? null : T[0];
    }
    function i(T) {
      if (T.length === 0) return null;
      var R = T[0], K = T.pop();
      if (K !== R) {
        T[0] = K;
        t: for (var q = 0, G = T.length, j = G >>> 1; q < j; ) {
          var W = 2 * (q + 1) - 1, at = T[W], lt = W + 1, ut = T[lt];
          if (0 > s(at, K))
            lt < G && 0 > s(ut, at) ? (T[q] = ut, T[lt] = K, q = lt) : (T[q] = at, T[W] = K, q = W);
          else if (lt < G && 0 > s(ut, K))
            T[q] = ut, T[lt] = K, q = lt;
          else break t;
        }
      }
      return R;
    }
    function s(T, R) {
      var K = T.sortIndex - R.sortIndex;
      return K !== 0 ? K : T.id - R.id;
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
    var p = [], g = [], y = 1, v = null, b = 3, k = !1, C = !1, E = !1, M = !1, L = typeof setTimeout == "function" ? setTimeout : null, N = typeof clearTimeout == "function" ? clearTimeout : null, D = typeof setImmediate < "u" ? setImmediate : null;
    function Q(T) {
      for (var R = r(g); R !== null; ) {
        if (R.callback === null) i(g);
        else if (R.startTime <= T)
          i(g), R.sortIndex = R.expirationTime, a(p, R);
        else break;
        R = r(g);
      }
    }
    function J(T) {
      if (E = !1, Q(T), !C)
        if (r(p) !== null)
          C = !0, I || (I = !0, A());
        else {
          var R = r(g);
          R !== null && $(J, R.startTime - T);
        }
    }
    var I = !1, w = -1, h = 5, x = -1;
    function z() {
      return M ? !0 : !(n.unstable_now() - x < h);
    }
    function S() {
      if (M = !1, I) {
        var T = n.unstable_now();
        x = T;
        var R = !0;
        try {
          t: {
            C = !1, E && (E = !1, N(w), w = -1), k = !0;
            var K = b;
            try {
              e: {
                for (Q(T), v = r(p); v !== null && !(v.expirationTime > T && z()); ) {
                  var q = v.callback;
                  if (typeof q == "function") {
                    v.callback = null, b = v.priorityLevel;
                    var G = q(
                      v.expirationTime <= T
                    );
                    if (T = n.unstable_now(), typeof G == "function") {
                      v.callback = G, Q(T), R = !0;
                      break e;
                    }
                    v === r(p) && i(p), Q(T);
                  } else i(p);
                  v = r(p);
                }
                if (v !== null) R = !0;
                else {
                  var j = r(g);
                  j !== null && $(
                    J,
                    j.startTime - T
                  ), R = !1;
                }
              }
              break t;
            } finally {
              v = null, b = K, k = !1;
            }
            R = void 0;
          }
        } finally {
          R ? A() : I = !1;
        }
      }
    }
    var A;
    if (typeof D == "function")
      A = function() {
        D(S);
      };
    else if (typeof MessageChannel < "u") {
      var H = new MessageChannel(), F = H.port2;
      H.port1.onmessage = S, A = function() {
        F.postMessage(null);
      };
    } else
      A = function() {
        L(S, 0);
      };
    function $(T, R) {
      w = L(function() {
        T(n.unstable_now());
      }, R);
    }
    n.unstable_IdlePriority = 5, n.unstable_ImmediatePriority = 1, n.unstable_LowPriority = 4, n.unstable_NormalPriority = 3, n.unstable_Profiling = null, n.unstable_UserBlockingPriority = 2, n.unstable_cancelCallback = function(T) {
      T.callback = null;
    }, n.unstable_forceFrameRate = function(T) {
      0 > T || 125 < T ? console.error(
        "forceFrameRate takes a positive int between 0 and 125, forcing frame rates higher than 125 fps is not supported"
      ) : h = 0 < T ? Math.floor(1e3 / T) : 5;
    }, n.unstable_getCurrentPriorityLevel = function() {
      return b;
    }, n.unstable_next = function(T) {
      switch (b) {
        case 1:
        case 2:
        case 3:
          var R = 3;
          break;
        default:
          R = b;
      }
      var K = b;
      b = R;
      try {
        return T();
      } finally {
        b = K;
      }
    }, n.unstable_requestPaint = function() {
      M = !0;
    }, n.unstable_runWithPriority = function(T, R) {
      switch (T) {
        case 1:
        case 2:
        case 3:
        case 4:
        case 5:
          break;
        default:
          T = 3;
      }
      var K = b;
      b = T;
      try {
        return R();
      } finally {
        b = K;
      }
    }, n.unstable_scheduleCallback = function(T, R, K) {
      var q = n.unstable_now();
      switch (typeof K == "object" && K !== null ? (K = K.delay, K = typeof K == "number" && 0 < K ? q + K : q) : K = q, T) {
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
      return G = K + G, T = {
        id: y++,
        callback: R,
        priorityLevel: T,
        startTime: K,
        expirationTime: G,
        sortIndex: -1
      }, K > q ? (T.sortIndex = K, a(g, T), r(p) === null && T === r(g) && (E ? (N(w), w = -1) : E = !0, $(J, K - q))) : (T.sortIndex = G, a(p, T), C || k || (C = !0, I || (I = !0, A()))), T;
    }, n.unstable_shouldYield = z, n.unstable_wrapCallback = function(T) {
      var R = b;
      return function() {
        var K = b;
        b = R;
        try {
          return T.apply(this, arguments);
        } finally {
          b = K;
        }
      };
    }, n.unstable_recoverFromCut = function() {
      !k && !I || (k = !1, v = null, C = !1, I = !1, r(p) !== null && (C = !0, I = !0, A()));
    };
  })(Zo)), Zo;
}
var Vf;
function sp() {
  return Vf || (Vf = 1, Xo.exports = Eb()), Xo.exports;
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
var Kf;
function Nb() {
  return Kf || (Kf = 1, (function(n) {
    n.exports = function(a) {
      function r(t, e, l, o) {
        return new eg(t, e, l, o);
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
        return t === null || typeof t != "object" ? null : (t = Fd && t[Fd] || t["@@iterator"], typeof t == "function" ? t : null);
      }
      function v(t) {
        if (t == null) return null;
        if (typeof t == "function")
          return t.$$typeof === ig ? null : t.displayName || t.name || null;
        if (typeof t == "string") return t;
        switch (t) {
          case Ka:
            return "Fragment";
          case so:
            return "Profiler";
          case Wd:
            return "StrictMode";
          case co:
            return "Suspense";
          case uo:
            return "SuspenseList";
          case mo:
            return "Activity";
        }
        if (typeof t == "object")
          switch (t.$$typeof) {
            case Va:
              return "Portal";
            case Zn:
              return t.displayName || "Context";
            case $d:
              return (t._context.displayName || "Context") + ".Consumer";
            case oo:
              var e = t.render;
              return t = t.displayName, t || (t = e.displayName || e.name || "", t = t !== "" ? "ForwardRef(" + t + ")" : "ForwardRef"), t;
            case fo:
              return e = t.displayName || null, e !== null ? e : v(t.type) || "Memo";
            case Jn:
              e = t._payload, t = t._init;
              try {
                return v(t(e));
              } catch {
              }
          }
        return null;
      }
      function b(t) {
        return { current: t };
      }
      function k(t) {
        0 > Za || (t.current = yo[Za], yo[Za] = null, Za--);
      }
      function C(t, e) {
        Za++, yo[Za] = t.current, t.current = e;
      }
      function E(t) {
        return t >>>= 0, t === 0 ? 32 : 31 - (R0(t) / D0 | 0) | 0;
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
      function L(t, e, l) {
        var o = t.pendingLanes;
        if (o === 0) return 0;
        var u = 0, m = t.suspendedLanes, _ = t.pingedLanes;
        t = t.warmLanes;
        var O = o & 134217727;
        return O !== 0 ? (o = O & ~m, o !== 0 ? u = M(o) : (_ &= O, _ !== 0 ? u = M(_) : l || (l = O & ~t, l !== 0 && (u = M(l))))) : (O = o & ~m, O !== 0 ? u = M(O) : _ !== 0 ? u = M(_) : l || (l = o & ~t, l !== 0 && (u = M(l)))), u === 0 ? 0 : e !== 0 && e !== u && (e & m) === 0 && (m = u & -u, l = e & -e, m >= l || m === 32 && (l & 4194048) !== 0) ? e : u;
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
      function Q() {
        var t = ei;
        return ei <<= 1, (ei & 62914560) === 0 && (ei = 4194304), t;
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
        var O = t.entanglements, Z = t.expirationTimes, P = t.hiddenUpdates;
        for (l = _ & ~l; 0 < l; ) {
          var nt = 31 - Be(l), tt = 1 << nt;
          O[nt] = 0, Z[nt] = -1;
          var it = P[nt];
          if (it !== null)
            for (P[nt] = null, nt = 0; nt < it.length; nt++) {
              var xt = it[nt];
              xt !== null && (xt.lane &= -536870913);
            }
          l &= ~tt;
        }
        o !== 0 && h(t, o, 0), m !== 0 && u === 0 && t.tag !== 0 && (t.suspendedLanes |= m & ~(_ & ~e));
      }
      function h(t, e, l) {
        t.pendingLanes |= e, t.suspendedLanes &= ~e;
        var o = 31 - Be(e);
        t.entangledLanes |= e, t.entanglements[o] = t.entanglements[o] | 1073741824 | l & 261930;
      }
      function x(t, e) {
        var l = t.entangledLanes |= e;
        for (t = t.entanglements; l; ) {
          var o = 31 - Be(l), u = 1 << o;
          u & e | t[o] & e && (t[o] |= e), l &= ~u;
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
      function A(t) {
        return t &= -t, 2 < t ? 8 < t ? (t & 134217727) !== 0 ? 32 : 268435456 : 8 : 2;
      }
      function H(t) {
        if (typeof L0 == "function" && G0(t), He && typeof He.setStrictMode == "function")
          try {
            He.setStrictMode(Yl, t);
          } catch {
          }
      }
      function F(t, e) {
        return t === e && (t !== 0 || 1 / t === 1 / e) || t !== t && e !== e;
      }
      function $(t) {
        if (_o === void 0)
          try {
            throw Error();
          } catch (l) {
            var e = l.stack.trim().match(/\n( *(at )?)/);
            _o = e && e[1] || "", Sf = -1 < l.stack.indexOf(`
    at`) ? " (<anonymous>)" : -1 < l.stack.indexOf("@") ? "@unknown:0:0" : "";
          }
        return `
` + _o + t + Sf;
      }
      function T(t, e) {
        if (!t || ko) return "";
        ko = !0;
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
            var Z = _.split(`
`), P = O.split(`
`);
            for (u = o = 0; o < Z.length && !Z[o].includes("DetermineComponentFrameRoot"); )
              o++;
            for (; u < P.length && !P[u].includes(
              "DetermineComponentFrameRoot"
            ); )
              u++;
            if (o === Z.length || u === P.length)
              for (o = Z.length - 1, u = P.length - 1; 1 <= o && 0 <= u && Z[o] !== P[u]; )
                u--;
            for (; 1 <= o && 0 <= u; o--, u--)
              if (Z[o] !== P[u]) {
                if (o !== 1 || u !== 1)
                  do
                    if (o--, u--, 0 > u || Z[o] !== P[u]) {
                      var nt = `
` + Z[o].replace(" at new ", " at ");
                      return t.displayName && nt.includes("<anonymous>") && (nt = nt.replace("<anonymous>", t.displayName)), nt;
                    }
                  while (1 <= o && 0 <= u);
                break;
              }
          }
        } finally {
          ko = !1, Error.prepareStackTrace = l;
        }
        return (l = t ? t.displayName || t.name : "") ? $(l) : "";
      }
      function R(t, e) {
        switch (t.tag) {
          case 26:
          case 27:
          case 5:
            return $(t.type);
          case 16:
            return $("Lazy");
          case 13:
            return t.child !== e && e !== null ? $("Suspense Fallback") : $("Suspense");
          case 19:
            return $("SuspenseList");
          case 0:
          case 15:
            return T(t.type, !1);
          case 11:
            return T(t.type.render, !1);
          case 1:
            return T(t.type, !0);
          case 31:
            return $("Activity");
          default:
            return "";
        }
      }
      function K(t) {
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
          var l = Ef.get(t);
          return l !== void 0 ? l : (e = {
            value: t,
            source: e,
            stack: K(e)
          }, Ef.set(t, e), e);
        }
        return {
          value: t,
          source: e,
          stack: K(e)
        };
      }
      function G(t, e) {
        Wa[$a++] = Vl, Wa[$a++] = ai, ai = t, Vl = e;
      }
      function j(t, e, l) {
        Qe[Xe++] = hn, Qe[Xe++] = gn, Qe[Xe++] = Wn, Wn = t;
        var o = hn;
        t = gn;
        var u = 32 - Be(o) - 1;
        o &= ~(1 << u), l += 1;
        var m = 32 - Be(e) + u;
        if (30 < m) {
          var _ = u - u % 5;
          m = (o & (1 << _) - 1).toString(32), o >>= _, u -= _, hn = 1 << 32 - Be(e) + u | l << u | o, gn = m + t;
        } else
          hn = 1 << m | l << u | o, gn = t;
      }
      function W(t) {
        t.return !== null && (G(t, 1), j(t, 1, 0));
      }
      function at(t) {
        for (; t === ai; )
          ai = Wa[--$a], Wa[$a] = null, Vl = Wa[--$a], Wa[$a] = null;
        for (; t === Wn; )
          Wn = Qe[--Xe], Qe[Xe] = null, gn = Qe[--Xe], Qe[Xe] = null, hn = Qe[--Xe], Qe[Xe] = null;
      }
      function lt(t, e) {
        Qe[Xe++] = hn, Qe[Xe++] = gn, Qe[Xe++] = Wn, hn = e.id, gn = e.overflow, Wn = t;
      }
      function ut(t, e) {
        C($n, e), C(Kl, t), C(fe, null), t = cg(e), k(fe), C(fe, t);
      }
      function ft() {
        k(fe), k(Kl), k($n);
      }
      function St(t) {
        t.memoizedState !== null && C(li, t);
        var e = fe.current, l = ug(e, t.type);
        e !== l && (C(Kl, t), C(fe, l));
      }
      function $t(t) {
        Kl.current === t && (k(fe), k(Kl)), li.current === t && (k(li), Nn ? Sa._currentValue = Qa : Sa._currentValue2 = Qa);
      }
      function bt(t) {
        var e = Error(
          s(
            418,
            1 < arguments.length && arguments[1] !== void 0 && arguments[1] ? "text" : "HTML",
            ""
          )
        );
        throw pa(q(e, t)), So;
      }
      function on(t, e) {
        if (!xe) throw Error(s(175));
        u0(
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
      function be(t) {
        if (!xe || t !== me) return !1;
        if (!Ct) return cn(t), Ct = !0, !1;
        var e = t.tag;
        if (re ? e !== 3 && e !== 27 && (e !== 5 || df(t.type) && !Ir(t.type, t.memoizedProps)) && Gt && bt(t) : e !== 3 && (e !== 5 || df(t.type) && !Ir(t.type, t.memoizedProps)) && Gt && bt(t), cn(t), e === 13) {
          if (!xe) throw Error(s(316));
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(s(317));
          Gt = h0(t);
        } else if (e === 31) {
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(s(317));
          Gt = p0(t);
        } else
          Gt = re && e === 27 ? t0(
            t.type,
            Gt
          ) : me ? uf(t.stateNode) : null;
        return !0;
      }
      function Ae() {
        xe && (Gt = me = null, Ct = !1);
      }
      function un() {
        var t = Fn;
        return t !== null && (Ce === null ? Ce = t : Ce.push.apply(
          Ce,
          t
        ), Fn = null), t;
      }
      function pa(t) {
        Fn === null ? Fn = [t] : Fn.push(t);
      }
      function Ot(t, e, l) {
        Nn ? (C(ri, e._currentValue), e._currentValue = l) : (C(ri, e._currentValue2), e._currentValue2 = l);
      }
      function Fe(t) {
        var e = ri.current;
        Nn ? t._currentValue = e : t._currentValue2 = e, k(ri);
      }
      function ha(t, e, l) {
        for (; t !== null; ) {
          var o = t.alternate;
          if ((t.childLanes & e) !== e ? (t.childLanes |= e, o !== null && (o.childLanes |= e)) : o !== null && (o.childLanes & e) !== e && (o.childLanes |= e), t === l) break;
          t = t.return;
        }
      }
      function kl(t, e, l, o) {
        var u = t.child;
        for (u !== null && (u.return = t); u !== null; ) {
          var m = u.dependencies;
          if (m !== null) {
            var _ = u.child;
            m = m.firstContext;
            t: for (; m !== null; ) {
              var O = m;
              m = u;
              for (var Z = 0; Z < e.length; Z++)
                if (O.context === e[Z]) {
                  m.lanes |= l, O = m.alternate, O !== null && (O.lanes |= l), ha(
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
            _.lanes |= l, m = _.alternate, m !== null && (m.lanes |= l), ha(_, l, t), _ = null;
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
      function Hn(t, e, l, o) {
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
              Ue(u.pendingProps.value, _.value) || (t !== null ? t.push(O) : t = [O]);
            }
          } else if (u === li.current) {
            if (_ = u.alternate, _ === null) throw Error(s(387));
            _.memoizedState.memoizedState !== u.memoizedState.memoizedState && (t !== null ? t.push(Sa) : t = [Sa]);
          }
          u = u.return;
        }
        t !== null && kl(
          e,
          t,
          l,
          o
        ), e.flags |= 262144;
      }
      function ga(t) {
        for (t = t.firstContext; t !== null; ) {
          var e = t.context;
          if (!Ue(
            Nn ? e._currentValue : e._currentValue2,
            t.memoizedValue
          ))
            return !0;
          t = t.next;
        }
        return !1;
      }
      function dn(t) {
        Ea = t, Tn = null, t = t.dependencies, t !== null && (t.firstContext = null);
      }
      function Zt(t) {
        return Ie(Ea, t);
      }
      function fn(t, e) {
        return Ea === null && dn(t), Ie(t, e);
      }
      function Ie(t, e) {
        var l = Nn ? e._currentValue : e._currentValue2;
        if (e = { context: e, memoizedValue: l, next: null }, Tn === null) {
          if (t === null) throw Error(s(308));
          Tn = e, t.dependencies = { lanes: 0, firstContext: e }, t.flags |= 524288;
        } else Tn = Tn.next = e;
        return l;
      }
      function Un() {
        return {
          controller: new V0(),
          data: /* @__PURE__ */ new Map(),
          refCount: 0
        };
      }
      function qn(t) {
        t.refCount--, t.refCount === 0 && K0(Q0, function() {
          t.controller.abort();
        });
      }
      function Ua() {
      }
      function Ke(t) {
        t !== Fa && t.next === null && (Fa === null ? ii = Fa = t : Fa = Fa.next = t), si = !0, Eo || (Eo = !0, is());
      }
      function je(t, e) {
        if (!No && si) {
          No = !0;
          do
            for (var l = !1, o = ii; o !== null; ) {
              if (t !== 0) {
                var u = o.pendingLanes;
                if (u === 0) var m = 0;
                else {
                  var _ = o.suspendedLanes, O = o.pingedLanes;
                  m = (1 << 31 - Be(42 | t) + 1) - 1, m &= u & ~(_ & ~O), m = m & 201326741 ? m & 201326741 | 1 : m ? m | 2 : 0;
                }
                m !== 0 && (l = !0, Sr(o, m));
              } else
                m = Tt, m = L(
                  o,
                  o === Ht ? m : 0,
                  o.cancelPendingCommit !== null || o.timeoutHandle !== ka
                ), (m & 3) === 0 || N(o, m) || (l = !0, Sr(o, m));
              o = o.next;
            }
          while (l);
          No = !1;
        }
      }
      function xr() {
        wr();
      }
      function wr() {
        si = Eo = !1;
        var t = 0;
        Na !== 0 && yg() && (t = Na);
        for (var e = ze(), l = null, o = ii; o !== null; ) {
          var u = o.next, m = _r(o, e);
          m === 0 ? (o.next = null, l === null ? ii = u : l.next = u, u === null && (Fa = l)) : (l = o, (t !== 0 || (m & 3) !== 0) && (si = !0)), o = u;
        }
        ie !== 0 && ie !== 5 || je(t), Na !== 0 && (Na = 0);
      }
      function _r(t, e) {
        for (var l = t.suspendedLanes, o = t.pingedLanes, u = t.expirationTimes, m = t.pendingLanes & -62914561; 0 < m; ) {
          var _ = 31 - Be(m), O = 1 << _, Z = u[_];
          Z === -1 ? ((O & l) === 0 || (O & o) !== 0) && (u[_] = D(O, e)) : Z <= e && (t.expiredLanes |= O), m &= ~O;
        }
        if (e = Ht, l = Tt, l = L(
          t,
          t === e ? l : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== ka
        ), o = t.callbackNode, l === 0 || t === e && (Rt === 2 || Rt === 9) || t.cancelPendingCommit !== null)
          return o !== null && o !== null && xo(o), t.callbackNode = null, t.callbackPriority = 0;
        if ((l & 3) === 0 || N(t, l)) {
          if (e = l & -l, e === t.callbackPriority) return e;
          switch (o !== null && xo(o), A(l)) {
            case 2:
            case 8:
              l = U0;
              break;
            case 32:
              l = wo;
              break;
            case 268435456:
              l = q0;
              break;
            default:
              l = wo;
          }
          return o = kr.bind(null, t), l = ni(l, o), t.callbackPriority = e, t.callbackNode = l, e;
        }
        return o !== null && o !== null && xo(o), t.callbackPriority = 2, t.callbackNode = null, 2;
      }
      function kr(t, e) {
        if (ie !== 0 && ie !== 5)
          return t.callbackNode = null, t.callbackPriority = 0, null;
        var l = t.callbackNode;
        if (Ul() && t.callbackNode !== l)
          return null;
        var o = Tt;
        return o = L(
          t,
          t === Ht ? o : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== ka
        ), o === 0 ? null : (Sd(t, o, e), _r(t, ze()), t.callbackNode != null && t.callbackNode === l ? kr.bind(null, t) : null);
      }
      function Sr(t, e) {
        if (Ul()) return null;
        Sd(t, e, !0);
      }
      function is() {
        Ng ? zg(function() {
          (Nt & 6) !== 0 ? ni(
            _f,
            xr
          ) : wr();
        }) : ni(
          _f,
          xr
        );
      }
      function Sl() {
        if (Na === 0) {
          var t = Ia;
          t === 0 && (t = Pr, Pr <<= 1, (Pr & 261888) === 0 && (Pr = 256)), Na = t;
        }
        return Na;
      }
      function ss(t, e) {
        if (Ql === null) {
          var l = Ql = [];
          zo = 0, Ia = Sl(), Pa = {
            status: "pending",
            value: void 0,
            then: function(o) {
              l.push(o);
            }
          };
        }
        return zo++, e.then(Er, Er), e;
      }
      function Er() {
        if (--zo === 0 && Ql !== null) {
          Pa !== null && (Pa.status = "fulfilled");
          var t = Ql;
          Ql = null, Ia = 0, Pa = null;
          for (var e = 0; e < t.length; e++) (0, t[e])();
        }
      }
      function os(t, e) {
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
      function El() {
        var t = za.current;
        return t !== null ? t : Ht.pooledCache;
      }
      function ba(t, e) {
        e === null ? C(za, za.current) : C(za, e.pool);
      }
      function rt() {
        var t = El();
        return t === null ? null : {
          parent: Nn ? Yt._currentValue : Yt._currentValue2,
          pool: t
        };
      }
      function yt(t, e) {
        if (Ue(t, e)) return !0;
        if (typeof t != "object" || t === null || typeof e != "object" || e === null)
          return !1;
        var l = Object.keys(t), o = Object.keys(e);
        if (l.length !== o.length) return !1;
        for (o = 0; o < l.length; o++) {
          var u = l[o];
          if (!Y0.call(e, u) || !Ue(t[u], e[u]))
            return !1;
        }
        return !0;
      }
      function _t(t) {
        return t = t.status, t === "fulfilled" || t === "rejected";
      }
      function Lt(t, e, l) {
        switch (l = t[l], l === void 0 ? t.push(e) : l !== e && (e.then(Ua, Ua), e = l), e.status) {
          case "fulfilled":
            return e.value;
          case "rejected":
            throw t = e.reason, Ln(t), t;
          default:
            if (typeof e.status == "string") e.then(Ua, Ua);
            else {
              if (t = Ht, t !== null && 100 < t.shellSuspendCounter)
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
                throw t = e.reason, Ln(t), t;
            }
            throw Ta = e, tl;
        }
      }
      function Ee(t) {
        try {
          var e = t._init;
          return e(t._payload);
        } catch (l) {
          throw l !== null && typeof l == "object" && typeof l.then == "function" ? (Ta = l, tl) : l;
        }
      }
      function Pt() {
        if (Ta === null) throw Error(s(459));
        var t = Ta;
        return Ta = null, t;
      }
      function Ln(t) {
        if (t === tl || t === oi)
          throw Error(s(483));
      }
      function Nr(t) {
        var e = Xl;
        return Xl += 1, el === null && (el = []), Lt(el, t, e);
      }
      function Nl(t, e) {
        e = e.props.ref, t.ref = e !== void 0 ? e : null;
      }
      function zr(t, e) {
        throw e.$$typeof === lg ? Error(s(525)) : (t = Object.prototype.toString.call(e), Error(
          s(
            31,
            t === "[object Object]" ? "object with keys {" + Object.keys(e).join(", ") + "}" : t
          )
        ));
      }
      function Wc(t) {
        function e(Y, U) {
          if (t) {
            var X = Y.deletions;
            X === null ? (Y.deletions = [U], Y.flags |= 16) : X.push(U);
          }
        }
        function l(Y, U) {
          if (!t) return null;
          for (; U !== null; )
            e(Y, U), U = U.sibling;
          return null;
        }
        function o(Y) {
          for (var U = /* @__PURE__ */ new Map(); Y !== null; )
            Y.key !== null ? U.set(Y.key, Y) : U.set(Y.index, Y), Y = Y.sibling;
          return U;
        }
        function u(Y, U) {
          return Y = En(Y, U), Y.index = 0, Y.sibling = null, Y;
        }
        function m(Y, U, X) {
          return Y.index = X, t ? (X = Y.alternate, X !== null ? (X = X.index, X < U ? (Y.flags |= 67108866, U) : X) : (Y.flags |= 67108866, U)) : (Y.flags |= 1048576, U);
        }
        function _(Y) {
          return t && Y.alternate === null && (Y.flags |= 67108866), Y;
        }
        function O(Y, U, X, et) {
          return U === null || U.tag !== 6 ? (U = ao(X, Y.mode, et), U.return = Y, U) : (U = u(U, X), U.return = Y, U);
        }
        function Z(Y, U, X, et) {
          var pt = X.type;
          return pt === Ka ? nt(
            Y,
            U,
            X.props.children,
            et,
            X.key
          ) : U !== null && (U.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === Jn && Ee(pt) === U.type) ? (U = u(U, X.props), Nl(U, X), U.return = Y, U) : (U = Wr(
            X.type,
            X.key,
            X.props,
            null,
            Y.mode,
            et
          ), Nl(U, X), U.return = Y, U);
        }
        function P(Y, U, X, et) {
          return U === null || U.tag !== 4 || U.stateNode.containerInfo !== X.containerInfo || U.stateNode.implementation !== X.implementation ? (U = lo(X, Y.mode, et), U.return = Y, U) : (U = u(U, X.children || []), U.return = Y, U);
        }
        function nt(Y, U, X, et, pt) {
          return U === null || U.tag !== 7 ? (U = _a(
            X,
            Y.mode,
            et,
            pt
          ), U.return = Y, U) : (U = u(U, X), U.return = Y, U);
        }
        function tt(Y, U, X) {
          if (typeof U == "string" && U !== "" || typeof U == "number" || typeof U == "bigint")
            return U = ao(
              "" + U,
              Y.mode,
              X
            ), U.return = Y, U;
          if (typeof U == "object" && U !== null) {
            switch (U.$$typeof) {
              case $r:
                return X = Wr(
                  U.type,
                  U.key,
                  U.props,
                  null,
                  Y.mode,
                  X
                ), Nl(X, U), X.return = Y, X;
              case Va:
                return U = lo(
                  U,
                  Y.mode,
                  X
                ), U.return = Y, U;
              case Jn:
                return U = Ee(U), tt(Y, U, X);
            }
            if (Fr(U) || y(U))
              return U = _a(
                U,
                Y.mode,
                X,
                null
              ), U.return = Y, U;
            if (typeof U.then == "function")
              return tt(Y, Nr(U), X);
            if (U.$$typeof === Zn)
              return tt(
                Y,
                fn(Y, U),
                X
              );
            zr(Y, U);
          }
          return null;
        }
        function it(Y, U, X, et) {
          var pt = U !== null ? U.key : null;
          if (typeof X == "string" && X !== "" || typeof X == "number" || typeof X == "bigint")
            return pt !== null ? null : O(Y, U, "" + X, et);
          if (typeof X == "object" && X !== null) {
            switch (X.$$typeof) {
              case $r:
                return X.key === pt ? Z(Y, U, X, et) : null;
              case Va:
                return X.key === pt ? P(Y, U, X, et) : null;
              case Jn:
                return X = Ee(X), it(Y, U, X, et);
            }
            if (Fr(X) || y(X))
              return pt !== null ? null : nt(Y, U, X, et, null);
            if (typeof X.then == "function")
              return it(
                Y,
                U,
                Nr(X),
                et
              );
            if (X.$$typeof === Zn)
              return it(
                Y,
                U,
                fn(Y, X),
                et
              );
            zr(Y, X);
          }
          return null;
        }
        function xt(Y, U, X, et, pt) {
          if (typeof et == "string" && et !== "" || typeof et == "number" || typeof et == "bigint")
            return Y = Y.get(X) || null, O(U, Y, "" + et, pt);
          if (typeof et == "object" && et !== null) {
            switch (et.$$typeof) {
              case $r:
                return Y = Y.get(
                  et.key === null ? X : et.key
                ) || null, Z(U, Y, et, pt);
              case Va:
                return Y = Y.get(
                  et.key === null ? X : et.key
                ) || null, P(U, Y, et, pt);
              case Jn:
                return et = Ee(et), xt(
                  Y,
                  U,
                  X,
                  et,
                  pt
                );
            }
            if (Fr(et) || y(et))
              return Y = Y.get(X) || null, nt(U, Y, et, pt, null);
            if (typeof et.then == "function")
              return xt(
                Y,
                U,
                X,
                Nr(et),
                pt
              );
            if (et.$$typeof === Zn)
              return xt(
                Y,
                U,
                X,
                fn(U, et),
                pt
              );
            zr(U, et);
          }
          return null;
        }
        function pe(Y, U, X, et) {
          for (var pt = null, Vt = null, ht = U, At = U = 0, ue = null; ht !== null && At < X.length; At++) {
            ht.index > At ? (ue = ht, ht = null) : ue = ht.sibling;
            var jt = it(
              Y,
              ht,
              X[At],
              et
            );
            if (jt === null) {
              ht === null && (ht = ue);
              break;
            }
            t && ht && jt.alternate === null && e(Y, ht), U = m(jt, U, At), Vt === null ? pt = jt : Vt.sibling = jt, Vt = jt, ht = ue;
          }
          if (At === X.length)
            return l(Y, ht), Ct && G(Y, At), pt;
          if (ht === null) {
            for (; At < X.length; At++)
              ht = tt(Y, X[At], et), ht !== null && (U = m(
                ht,
                U,
                At
              ), Vt === null ? pt = ht : Vt.sibling = ht, Vt = ht);
            return Ct && G(Y, At), pt;
          }
          for (ht = o(ht); At < X.length; At++)
            ue = xt(
              ht,
              Y,
              At,
              X[At],
              et
            ), ue !== null && (t && ue.alternate !== null && ht.delete(
              ue.key === null ? At : ue.key
            ), U = m(
              ue,
              U,
              At
            ), Vt === null ? pt = ue : Vt.sibling = ue, Vt = ue);
          return t && ht.forEach(function(aa) {
            return e(Y, aa);
          }), Ct && G(Y, At), pt;
        }
        function Pl(Y, U, X, et) {
          if (X == null) throw Error(s(151));
          for (var pt = null, Vt = null, ht = U, At = U = 0, ue = null, jt = X.next(); ht !== null && !jt.done; At++, jt = X.next()) {
            ht.index > At ? (ue = ht, ht = null) : ue = ht.sibling;
            var aa = it(Y, ht, jt.value, et);
            if (aa === null) {
              ht === null && (ht = ue);
              break;
            }
            t && ht && aa.alternate === null && e(Y, ht), U = m(aa, U, At), Vt === null ? pt = aa : Vt.sibling = aa, Vt = aa, ht = ue;
          }
          if (jt.done)
            return l(Y, ht), Ct && G(Y, At), pt;
          if (ht === null) {
            for (; !jt.done; At++, jt = X.next())
              jt = tt(Y, jt.value, et), jt !== null && (U = m(
                jt,
                U,
                At
              ), Vt === null ? pt = jt : Vt.sibling = jt, Vt = jt);
            return Ct && G(Y, At), pt;
          }
          for (ht = o(ht); !jt.done; At++, jt = X.next())
            jt = xt(
              ht,
              Y,
              At,
              jt.value,
              et
            ), jt !== null && (t && jt.alternate !== null && ht.delete(jt.key === null ? At : jt.key), U = m(jt, U, At), Vt === null ? pt = jt : Vt.sibling = jt, Vt = jt);
          return t && ht.forEach(function(W0) {
            return e(Y, W0);
          }), Ct && G(Y, At), pt;
        }
        function ja(Y, U, X, et) {
          if (typeof X == "object" && X !== null && X.type === Ka && X.key === null && (X = X.props.children), typeof X == "object" && X !== null) {
            switch (X.$$typeof) {
              case $r:
                t: {
                  for (var pt = X.key; U !== null; ) {
                    if (U.key === pt) {
                      if (pt = X.type, pt === Ka) {
                        if (U.tag === 7) {
                          l(
                            Y,
                            U.sibling
                          ), et = u(
                            U,
                            X.props.children
                          ), et.return = Y, Y = et;
                          break t;
                        }
                      } else if (U.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === Jn && Ee(pt) === U.type) {
                        l(
                          Y,
                          U.sibling
                        ), et = u(U, X.props), Nl(et, X), et.return = Y, Y = et;
                        break t;
                      }
                      l(Y, U);
                      break;
                    } else e(Y, U);
                    U = U.sibling;
                  }
                  X.type === Ka ? (et = _a(
                    X.props.children,
                    Y.mode,
                    et,
                    X.key
                  ), et.return = Y, Y = et) : (et = Wr(
                    X.type,
                    X.key,
                    X.props,
                    null,
                    Y.mode,
                    et
                  ), Nl(et, X), et.return = Y, Y = et);
                }
                return _(Y);
              case Va:
                t: {
                  for (pt = X.key; U !== null; ) {
                    if (U.key === pt)
                      if (U.tag === 4 && U.stateNode.containerInfo === X.containerInfo && U.stateNode.implementation === X.implementation) {
                        l(
                          Y,
                          U.sibling
                        ), et = u(
                          U,
                          X.children || []
                        ), et.return = Y, Y = et;
                        break t;
                      } else {
                        l(Y, U);
                        break;
                      }
                    else e(Y, U);
                    U = U.sibling;
                  }
                  et = lo(X, Y.mode, et), et.return = Y, Y = et;
                }
                return _(Y);
              case Jn:
                return X = Ee(X), ja(
                  Y,
                  U,
                  X,
                  et
                );
            }
            if (Fr(X))
              return pe(
                Y,
                U,
                X,
                et
              );
            if (y(X)) {
              if (pt = y(X), typeof pt != "function")
                throw Error(s(150));
              return X = pt.call(X), Pl(
                Y,
                U,
                X,
                et
              );
            }
            if (typeof X.then == "function")
              return ja(
                Y,
                U,
                Nr(X),
                et
              );
            if (X.$$typeof === Zn)
              return ja(
                Y,
                U,
                fn(Y, X),
                et
              );
            zr(Y, X);
          }
          return typeof X == "string" && X !== "" || typeof X == "number" || typeof X == "bigint" ? (X = "" + X, U !== null && U.tag === 6 ? (l(Y, U.sibling), et = u(U, X), et.return = Y, Y = et) : (l(Y, U), et = ao(X, Y.mode, et), et.return = Y, Y = et), _(Y)) : l(Y, U);
        }
        return function(Y, U, X, et) {
          try {
            Xl = 0;
            var pt = ja(
              Y,
              U,
              X,
              et
            );
            return el = null, pt;
          } catch (ht) {
            if (ht === tl || ht === oi) throw ht;
            var Vt = r(29, ht, null, Y.mode);
            return Vt.lanes = et, Vt.return = Y, Vt;
          } finally {
          }
        };
      }
      function Tr() {
        for (var t = nl, e = Co = nl = 0; e < t; ) {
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
          m !== 0 && $c(l, u, m);
        }
      }
      function Cr(t, e, l, o) {
        Je[nl++] = t, Je[nl++] = e, Je[nl++] = l, Je[nl++] = o, Co |= o, t.lanes |= o, t = t.alternate, t !== null && (t.lanes |= o);
      }
      function cs(t, e, l, o) {
        return Cr(t, e, l, o), Mr(t);
      }
      function va(t, e) {
        return Cr(t, null, null, e), Mr(t);
      }
      function $c(t, e, l) {
        t.lanes |= l;
        var o = t.alternate;
        o !== null && (o.lanes |= l);
        for (var u = !1, m = t.return; m !== null; )
          m.childLanes |= l, o = m.alternate, o !== null && (o.childLanes |= l), m.tag === 22 && (t = m.stateNode, t === null || t._visibility & 1 || (u = !0)), t = m, m = m.return;
        return t.tag === 3 ? (m = t.stateNode, u && e !== null && (u = 31 - Be(l), t = m.hiddenUpdates, o = t[u], o === null ? t[u] = [e] : o.push(e), e.lane = l | 536870912), m) : null;
      }
      function Mr(t) {
        if (50 < Il)
          throw Il = 0, Go = null, Error(s(185));
        for (var e = t.return; e !== null; )
          t = e, e = t.return;
        return t.tag === 3 ? t.stateNode : null;
      }
      function us(t) {
        t.updateQueue = {
          baseState: t.memoizedState,
          firstBaseUpdate: null,
          lastBaseUpdate: null,
          shared: { pending: null, lanes: 0, hiddenCallbacks: null },
          callbacks: null
        };
      }
      function ds(t, e) {
        t = t.updateQueue, e.updateQueue === t && (e.updateQueue = {
          baseState: t.baseState,
          firstBaseUpdate: t.firstBaseUpdate,
          lastBaseUpdate: t.lastBaseUpdate,
          shared: t.shared,
          callbacks: null
        });
      }
      function Gn(t) {
        return { lane: t, tag: 0, payload: null, callback: null, next: null };
      }
      function Yn(t, e, l) {
        var o = t.updateQueue;
        if (o === null) return null;
        if (o = o.shared, (Nt & 2) !== 0) {
          var u = o.pending;
          return u === null ? e.next = e : (e.next = u.next, u.next = e), o.pending = e, e = Mr(t), $c(t, null, l), e;
        }
        return Cr(t, o, e, l), Mr(t);
      }
      function zl(t, e, l) {
        if (e = e.updateQueue, e !== null && (e = e.shared, (l & 4194048) !== 0)) {
          var o = e.lanes;
          o &= t.pendingLanes, l |= o, e.lanes = l, x(t, l);
        }
      }
      function fs(t, e) {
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
        if (Mo) {
          var t = Pa;
          if (t !== null) throw t;
        }
      }
      function Cl(t, e, l, o) {
        Mo = !1;
        var u = t.updateQueue;
        In = !1;
        var m = u.firstBaseUpdate, _ = u.lastBaseUpdate, O = u.shared.pending;
        if (O !== null) {
          u.shared.pending = null;
          var Z = O, P = Z.next;
          Z.next = null, _ === null ? m = P : _.next = P, _ = Z;
          var nt = t.alternate;
          nt !== null && (nt = nt.updateQueue, O = nt.lastBaseUpdate, O !== _ && (O === null ? nt.firstBaseUpdate = P : O.next = P, nt.lastBaseUpdate = Z));
        }
        if (m !== null) {
          var tt = u.baseState;
          _ = 0, nt = P = Z = null, O = m;
          do {
            var it = O.lane & -536870913, xt = it !== O.lane;
            if (xt ? (Tt & it) === it : (o & it) === it) {
              it !== 0 && it === Ia && (Mo = !0), nt !== null && (nt = nt.next = {
                lane: 0,
                tag: O.tag,
                payload: O.payload,
                callback: null,
                next: null
              });
              t: {
                var pe = t, Pl = O;
                it = e;
                var ja = l;
                switch (Pl.tag) {
                  case 1:
                    if (pe = Pl.payload, typeof pe == "function") {
                      tt = pe.call(
                        ja,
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
                    if (pe = Pl.payload, it = typeof pe == "function" ? pe.call(ja, tt, it) : pe, it == null) break t;
                    tt = io({}, tt, it);
                    break t;
                  case 2:
                    In = !0;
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
              }, nt === null ? (P = nt = xt, Z = tt) : nt = nt.next = xt, _ |= it;
            if (O = O.next, O === null) {
              if (O = u.shared.pending, O === null)
                break;
              xt = O, O = xt.next, xt.next = null, u.lastBaseUpdate = xt, u.shared.pending = null;
            }
          } while (!0);
          nt === null && (Z = tt), u.baseState = Z, u.firstBaseUpdate = P, u.lastBaseUpdate = nt, m === null && (u.shared.lanes = 0), ta |= _, t.lanes = _, t.memoizedState = tt;
        }
      }
      function Fc(t, e) {
        if (typeof t != "function")
          throw Error(s(191, t));
        t.call(e);
      }
      function Ic(t, e) {
        var l = t.callbacks;
        if (l !== null)
          for (t.callbacks = null, t = 0; t < l.length; t++)
            Fc(l[t], e);
      }
      function Pc(t, e) {
        t = An, C(ui, t), C(al, e), An = t | e.baseLanes;
      }
      function ms() {
        C(ui, An), C(al, al.current);
      }
      function ps() {
        An = ui.current, k(al), k(ui);
      }
      function Vn(t) {
        var e = t.alternate;
        C(It, It.current & 1), C(qe, t), We === null && (e === null || al.current !== null || e.memoizedState !== null) && (We = t);
      }
      function hs(t) {
        C(It, It.current), C(qe, t), We === null && (We = t);
      }
      function tu(t) {
        t.tag === 22 ? (C(It, It.current), C(qe, t), We === null && (We = t)) : Kn();
      }
      function Kn() {
        C(It, It.current), C(qe, qe.current);
      }
      function Oe(t) {
        k(qe), We === t && (We = null), k(It);
      }
      function Ar(t) {
        for (var e = t; e !== null; ) {
          if (e.tag === 13) {
            var l = e.memoizedState;
            if (l !== null && (l = l.dehydrated, l === null || go(l) || bo(l)))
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
      function gs(t, e) {
        if (e === null) return !1;
        for (var l = 0; l < e.length && l < t.length; l++)
          if (!Ue(t[l], e[l])) return !1;
        return !0;
      }
      function bs(t, e, l, o, u, m) {
        return Cn = m, wt = e, e.memoizedState = null, e.updateQueue = null, e.lanes = 0, mt.H = t === null || t.memoizedState === null ? Tf : Ao, Ma = !1, m = l(o, u), Ma = !1, ll && (m = nu(
          e,
          l,
          o,
          u
        )), eu(t), m;
      }
      function eu(t) {
        mt.H = Jl;
        var e = Bt !== null && Bt.next !== null;
        if (Cn = 0, te = Bt = wt = null, di = !1, Zl = 0, rl = null, e) throw Error(s(300));
        t === null || ee || (t = t.dependencies, t !== null && ga(t) && (ee = !0));
      }
      function nu(t, e, l, o) {
        wt = t;
        var u = 0;
        do {
          if (ll && (rl = null), Zl = 0, ll = !1, 25 <= u) throw Error(s(301));
          if (u += 1, te = Bt = null, t.updateQueue != null) {
            var m = t.updateQueue;
            m.lastEffect = null, m.events = null, m.stores = null, m.memoCache != null && (m.memoCache.index = 0);
          }
          mt.H = Cf, m = e(l, o);
        } while (ll);
        return m;
      }
      function Rh() {
        var t = mt.H, e = t.useState()[0];
        return e = typeof e.then == "function" ? Ml(e) : e, t = t.useState()[0], (Bt !== null ? Bt.memoizedState : null) !== t && (wt.flags |= 1024), e;
      }
      function vs() {
        var t = fi !== 0;
        return fi = 0, t;
      }
      function ys(t, e, l) {
        e.updateQueue = t.updateQueue, e.flags &= -2053, t.lanes &= ~l;
      }
      function xs(t) {
        if (di) {
          for (t = t.memoizedState; t !== null; ) {
            var e = t.queue;
            e !== null && (e.pending = null), t = t.next;
          }
          di = !1;
        }
        Cn = 0, te = Bt = wt = null, ll = !1, Zl = fi = 0, rl = null;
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
        if (Bt === null) {
          var t = wt.alternate;
          t = t !== null ? t.memoizedState : null;
        } else t = Bt.next;
        var e = te === null ? wt.memoizedState : te.next;
        if (e !== null)
          te = e, Bt = t;
        else {
          if (t === null)
            throw wt.alternate === null ? Error(s(467)) : Error(s(310));
          Bt = t, t = {
            memoizedState: Bt.memoizedState,
            baseState: Bt.baseState,
            baseQueue: Bt.baseQueue,
            queue: Bt.queue,
            next: null
          }, te === null ? wt.memoizedState = te = t : te = te.next = t;
        }
        return te;
      }
      function jr() {
        return { lastEffect: null, events: null, stores: null, memoCache: null };
      }
      function Ml(t) {
        var e = Zl;
        return Zl += 1, rl === null && (rl = []), t = Lt(rl, t, e), e = wt, (te === null ? e.memoizedState : te.next) === null && (e = e.alternate, mt.H = e === null || e.memoizedState === null ? Tf : Ao), t;
      }
      function Or(t) {
        if (t !== null && typeof t == "object") {
          if (typeof t.then == "function") return Ml(t);
          if (t.$$typeof === Zn) return Zt(t);
        }
        throw Error(s(438, String(t)));
      }
      function ws(t) {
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
        if (e == null && (e = { data: [], index: 0 }), l === null && (l = jr(), wt.updateQueue = l), l.memoCache = e, l = e.data[e.index], l === void 0)
          for (l = e.data[e.index] = Array(t), o = 0; o < t; o++)
            l[o] = rg;
        return e.index++, l;
      }
      function wn(t, e) {
        return typeof e == "function" ? e(t) : e;
      }
      function Rr(t) {
        var e = Ft();
        return _s(e, Bt, t);
      }
      function _s(t, e, l) {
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
          var O = _ = null, Z = null, P = e, nt = !1;
          do {
            var tt = P.lane & -536870913;
            if (tt !== P.lane ? (Tt & tt) === tt : (Cn & tt) === tt) {
              var it = P.revertLane;
              if (it === 0)
                Z !== null && (Z = Z.next = {
                  lane: 0,
                  revertLane: 0,
                  gesture: null,
                  action: P.action,
                  hasEagerState: P.hasEagerState,
                  eagerState: P.eagerState,
                  next: null
                }), tt === Ia && (nt = !0);
              else if ((Cn & it) === it) {
                P = P.next, it === Ia && (nt = !0);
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
                }, Z === null ? (O = Z = tt, _ = m) : Z = Z.next = tt, wt.lanes |= it, ta |= it;
              tt = P.action, Ma && l(m, tt), m = P.hasEagerState ? P.eagerState : l(m, tt);
            } else
              it = {
                lane: tt,
                revertLane: P.revertLane,
                gesture: P.gesture,
                action: P.action,
                hasEagerState: P.hasEagerState,
                eagerState: P.eagerState,
                next: null
              }, Z === null ? (O = Z = it, _ = m) : Z = Z.next = it, wt.lanes |= tt, ta |= tt;
            P = P.next;
          } while (P !== null && P !== e);
          if (Z === null ? _ = m : Z.next = O, !Ue(m, t.memoizedState) && (ee = !0, nt && (l = Pa, l !== null)))
            throw l;
          t.memoizedState = m, t.baseState = _, t.baseQueue = Z, o.lastRenderedState = m;
        }
        return u === null && (o.lanes = 0), [t.memoizedState, o.dispatch];
      }
      function ks(t) {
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
          Ue(m, e.memoizedState) || (ee = !0), e.memoizedState = m, e.baseQueue === null && (e.baseState = m), l.lastRenderedState = m;
        }
        return [m, o];
      }
      function au(t, e, l) {
        var o = wt, u = Ft(), m = Ct;
        if (m) {
          if (l === void 0)
            throw Error(s(407));
          l = l();
        } else l = e();
        var _ = !Ue(
          (Bt || u).memoizedState,
          l
        );
        if (_ && (u.memoizedState = l, ee = !0), u = u.queue, Ns(iu.bind(null, o, u, t), [
          t
        ]), u.getSnapshot !== e || _ || te !== null && te.memoizedState.tag & 1) {
          if (o.flags |= 2048, qa(
            9,
            { destroy: void 0 },
            ru.bind(
              null,
              o,
              u,
              l,
              e
            ),
            null
          ), Ht === null) throw Error(s(349));
          m || (Cn & 127) !== 0 || lu(o, e, l);
        }
        return l;
      }
      function lu(t, e, l) {
        t.flags |= 16384, t = { getSnapshot: e, value: l }, e = wt.updateQueue, e === null ? (e = jr(), wt.updateQueue = e, e.stores = [t]) : (l = e.stores, l === null ? e.stores = [t] : l.push(t));
      }
      function ru(t, e, l, o) {
        e.value = l, e.getSnapshot = o, su(e) && ou(t);
      }
      function iu(t, e, l) {
        return l(function() {
          su(e) && ou(t);
        });
      }
      function su(t) {
        var e = t.getSnapshot;
        t = t.value;
        try {
          var l = e();
          return !Ue(t, l);
        } catch {
          return !0;
        }
      }
      function ou(t) {
        var e = va(t, 2);
        e !== null && Ne(e, t, 2);
      }
      function Ss(t) {
        var e = _e();
        if (typeof t == "function") {
          var l = t;
          if (t = l(), Ma) {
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
          lastRenderedReducer: wn,
          lastRenderedState: t
        }, e;
      }
      function cu(t, e, l, o) {
        return t.baseState = l, _s(
          t,
          Bt,
          typeof o == "function" ? o : wn
        );
      }
      function Dh(t, e, l, o, u) {
        if (Hr(t)) throw Error(s(485));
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
          mt.T !== null ? l(!0) : m.isTransition = !1, o(m), l = e.pending, l === null ? (m.next = e.pending = m, uu(e, m)) : (m.next = l.next, e.pending = l.next = m);
        }
      }
      function uu(t, e) {
        var l = e.action, o = e.payload, u = t.state;
        if (e.isTransition) {
          var m = mt.T, _ = {};
          mt.T = _;
          try {
            var O = l(u, o), Z = mt.S;
            Z !== null && Z(_, O), du(t, e, O);
          } catch (P) {
            Es(t, e, P);
          } finally {
            m !== null && _.types !== null && (m.types = _.types), mt.T = m;
          }
        } else
          try {
            m = l(u, o), du(t, e, m);
          } catch (P) {
            Es(t, e, P);
          }
      }
      function du(t, e, l) {
        l !== null && typeof l == "object" && typeof l.then == "function" ? l.then(
          function(o) {
            fu(t, e, o);
          },
          function(o) {
            return Es(t, e, o);
          }
        ) : fu(t, e, l);
      }
      function fu(t, e, l) {
        e.status = "fulfilled", e.value = l, mu(e), t.state = l, e = t.pending, e !== null && (l = e.next, l === e ? t.pending = null : (l = l.next, e.next = l, uu(t, l)));
      }
      function Es(t, e, l) {
        var o = t.pending;
        if (t.pending = null, o !== null) {
          o = o.next;
          do
            e.status = "rejected", e.reason = l, mu(e), e = e.next;
          while (e !== o);
        }
        t.action = null;
      }
      function mu(t) {
        t = t.listeners;
        for (var e = 0; e < t.length; e++) (0, t[e])();
      }
      function pu(t, e) {
        return e;
      }
      function hu(t, e) {
        if (Ct) {
          var l = Ht.formState;
          if (l !== null) {
            t: {
              var o = wt;
              if (Ct) {
                if (Gt) {
                  var u = Ig(
                    Gt,
                    Ze
                  );
                  if (u) {
                    Gt = uf(u), o = Pg(u);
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
          lastRenderedReducer: pu,
          lastRenderedState: e
        }, l.queue = o, l = Ou.bind(
          null,
          wt,
          o
        ), o.dispatch = l, o = Ss(!1);
        var m = Ms.bind(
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
        }, o.queue = u, l = Dh.bind(
          null,
          wt,
          u,
          m,
          l
        ), u.dispatch = l, o.memoizedState = t, [e, l, !1];
      }
      function gu(t) {
        var e = Ft();
        return bu(e, Bt, t);
      }
      function bu(t, e, l) {
        if (e = _s(
          t,
          e,
          pu
        )[0], t = Rr(wn)[0], typeof e == "object" && e !== null && typeof e.then == "function")
          try {
            var o = Ml(e);
          } catch (_) {
            throw _ === tl ? oi : _;
          }
        else o = e;
        e = Ft();
        var u = e.queue, m = u.dispatch;
        return l !== e.memoizedState && (wt.flags |= 2048, qa(
          9,
          { destroy: void 0 },
          Bh.bind(null, u, l),
          null
        )), [o, m, t];
      }
      function Bh(t, e) {
        t.action = e;
      }
      function vu(t) {
        var e = Ft(), l = Bt;
        if (l !== null)
          return bu(e, l, t);
        Ft(), e = e.memoizedState, l = Ft();
        var o = l.queue.dispatch;
        return l.memoizedState = t, [e, o, !1];
      }
      function qa(t, e, l, o) {
        return t = { tag: t, create: l, deps: o, inst: e, next: null }, e = wt.updateQueue, e === null && (e = jr(), wt.updateQueue = e), l = e.lastEffect, l === null ? e.lastEffect = t.next = t : (o = l.next, l.next = t, t.next = o, e.lastEffect = t), t;
      }
      function yu() {
        return Ft().memoizedState;
      }
      function Dr(t, e, l, o) {
        var u = _e();
        wt.flags |= t, u.memoizedState = qa(
          1 | e,
          { destroy: void 0 },
          l,
          o === void 0 ? null : o
        );
      }
      function Br(t, e, l, o) {
        var u = Ft();
        o = o === void 0 ? null : o;
        var m = u.memoizedState.inst;
        Bt !== null && o !== null && gs(o, Bt.memoizedState.deps) ? u.memoizedState = qa(e, m, l, o) : (wt.flags |= t, u.memoizedState = qa(
          1 | e,
          m,
          l,
          o
        ));
      }
      function xu(t, e) {
        Dr(8390656, 8, t, e);
      }
      function Ns(t, e) {
        Br(2048, 8, t, e);
      }
      function Hh(t) {
        wt.flags |= 4;
        var e = wt.updateQueue;
        if (e === null)
          e = jr(), wt.updateQueue = e, e.events = [t];
        else {
          var l = e.events;
          l === null ? e.events = [t] : l.push(t);
        }
      }
      function wu(t) {
        var e = Ft().memoizedState;
        return Hh({ ref: e, nextImpl: t }), function() {
          if ((Nt & 2) !== 0)
            throw Error(s(440));
          return e.impl.apply(void 0, arguments);
        };
      }
      function _u(t, e) {
        return Br(4, 2, t, e);
      }
      function ku(t, e) {
        return Br(4, 4, t, e);
      }
      function Su(t, e) {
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
      function Eu(t, e, l) {
        l = l != null ? l.concat([t]) : null, Br(
          4,
          4,
          Su.bind(null, e, t),
          l
        );
      }
      function zs() {
      }
      function Nu(t, e) {
        var l = Ft();
        e = e === void 0 ? null : e;
        var o = l.memoizedState;
        return e !== null && gs(e, o[1]) ? o[0] : (l.memoizedState = [t, e], t);
      }
      function zu(t, e) {
        var l = Ft();
        e = e === void 0 ? null : e;
        var o = l.memoizedState;
        if (e !== null && gs(e, o[1]))
          return o[0];
        if (o = t(), Ma) {
          H(!0);
          try {
            t();
          } finally {
            H(!1);
          }
        }
        return l.memoizedState = [o, e], o;
      }
      function Ts(t, e, l) {
        return l === void 0 || (Cn & 1073741824) !== 0 && (Tt & 261930) === 0 ? t.memoizedState = e : (t.memoizedState = l, t = kd(), wt.lanes |= t, ta |= t, l);
      }
      function Tu(t, e, l, o) {
        return Ue(l, e) ? l : al.current !== null ? (t = Ts(t, l, o), Ue(t, e) || (ee = !0), t) : (Cn & 42) === 0 || (Cn & 1073741824) !== 0 && (Tt & 261930) === 0 ? (ee = !0, t.memoizedState = l) : (t = kd(), wt.lanes |= t, ta |= t, e);
      }
      function Cu(t, e, l, o, u) {
        var m = zn();
        oe(
          m !== 0 && 8 > m ? m : 8
        );
        var _ = mt.T, O = {};
        mt.T = O, Ms(t, !1, e, l);
        try {
          var Z = u(), P = mt.S;
          if (P !== null && P(O, Z), Z !== null && typeof Z == "object" && typeof Z.then == "function") {
            var nt = os(
              Z,
              o
            );
            Al(
              t,
              e,
              nt,
              Re(t)
            );
          } else
            Al(
              t,
              e,
              o,
              Re(t)
            );
        } catch (tt) {
          Al(
            t,
            e,
            { then: function() {
            }, status: "rejected", reason: tt },
            Re()
          );
        } finally {
          oe(m), _ !== null && O.types !== null && (_.types = O.types), mt.T = _;
        }
      }
      function Mu(t) {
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
            lastRenderedReducer: wn,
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
            lastRenderedReducer: wn,
            lastRenderedState: l
          },
          next: null
        }, t.memoizedState = e, t = t.alternate, t !== null && (t.memoizedState = e), e;
      }
      function Cs() {
        return Zt(Sa);
      }
      function Au() {
        return Ft().memoizedState;
      }
      function ju() {
        return Ft().memoizedState;
      }
      function Uh(t) {
        for (var e = t.return; e !== null; ) {
          switch (e.tag) {
            case 24:
            case 3:
              var l = Re();
              t = Gn(l);
              var o = Yn(e, t, l);
              o !== null && (Ne(o, e, l), zl(o, e, l)), e = { cache: Un() }, t.payload = e;
              return;
          }
          e = e.return;
        }
      }
      function qh(t, e, l) {
        var o = Re();
        l = {
          lane: o,
          revertLane: 0,
          gesture: null,
          action: l,
          hasEagerState: !1,
          eagerState: null,
          next: null
        }, Hr(t) ? Ru(e, l) : (l = cs(t, e, l, o), l !== null && (Ne(l, t, o), Du(l, e, o)));
      }
      function Ou(t, e, l) {
        var o = Re();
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
        if (Hr(t)) Ru(e, u);
        else {
          var m = t.alternate;
          if (t.lanes === 0 && (m === null || m.lanes === 0) && (m = e.lastRenderedReducer, m !== null))
            try {
              var _ = e.lastRenderedState, O = m(_, l);
              if (u.hasEagerState = !0, u.eagerState = O, Ue(O, _))
                return Cr(t, e, u, 0), Ht === null && Tr(), !1;
            } catch {
            } finally {
            }
          if (l = cs(t, e, u, o), l !== null)
            return Ne(l, t, o), Du(l, e, o), !0;
        }
        return !1;
      }
      function Ms(t, e, l, o) {
        if (o = {
          lane: 2,
          revertLane: Sl(),
          gesture: null,
          action: o,
          hasEagerState: !1,
          eagerState: null,
          next: null
        }, Hr(t)) {
          if (e) throw Error(s(479));
        } else
          e = cs(
            t,
            l,
            o,
            2
          ), e !== null && Ne(e, t, 2);
      }
      function Hr(t) {
        var e = t.alternate;
        return t === wt || e !== null && e === wt;
      }
      function Ru(t, e) {
        ll = di = !0;
        var l = t.pending;
        l === null ? e.next = e : (e.next = l.next, l.next = e), t.pending = e;
      }
      function Du(t, e, l) {
        if ((l & 4194048) !== 0) {
          var o = e.lanes;
          o &= t.pendingLanes, l |= o, e.lanes = l, x(t, l);
        }
      }
      function As(t, e, l, o) {
        e = t.memoizedState, l = l(o, e), l = l == null ? e : io({}, e, l), t.memoizedState = l, t.lanes === 0 && (t.updateQueue.baseState = l);
      }
      function Bu(t, e, l, o, u, m, _) {
        return t = t.stateNode, typeof t.shouldComponentUpdate == "function" ? t.shouldComponentUpdate(o, m, _) : e.prototype && e.prototype.isPureReactComponent ? !yt(l, o) || !yt(u, m) : !0;
      }
      function Hu(t, e, l, o) {
        t = e.state, typeof e.componentWillReceiveProps == "function" && e.componentWillReceiveProps(l, o), typeof e.UNSAFE_componentWillReceiveProps == "function" && e.UNSAFE_componentWillReceiveProps(l, o), e.state !== t && jo.enqueueReplaceState(e, e.state, null);
      }
      function ya(t, e) {
        var l = e;
        if ("ref" in e) {
          l = {};
          for (var o in e)
            o !== "ref" && (l[o] = e[o]);
        }
        if (t = t.defaultProps) {
          l === e && (l = io({}, l));
          for (var u in t)
            l[u] === void 0 && (l[u] = t[u]);
        }
        return l;
      }
      function Ur(t, e) {
        try {
          var l = t.onUncaughtError;
          l(e.value, { componentStack: e.stack });
        } catch (o) {
          setTimeout(function() {
            throw o;
          });
        }
      }
      function Uu(t, e, l) {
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
      function js(t, e, l) {
        return l = Gn(l), l.tag = 3, l.payload = { element: null }, l.callback = function() {
          Ur(t, e);
        }, l;
      }
      function qu(t) {
        return t = Gn(t), t.tag = 3, t;
      }
      function Lu(t, e, l, o) {
        var u = l.type.getDerivedStateFromError;
        if (typeof u == "function") {
          var m = o.value;
          t.payload = function() {
            return u(m);
          }, t.callback = function() {
            Uu(e, l, o);
          };
        }
        var _ = l.stateNode;
        _ !== null && typeof _.componentDidCatch == "function" && (t.callback = function() {
          Uu(e, l, o), typeof u != "function" && (ea === null ? ea = /* @__PURE__ */ new Set([this]) : ea.add(this));
          var O = o.stack;
          this.componentDidCatch(o.value, {
            componentStack: O !== null ? O : ""
          });
        });
      }
      function Lh(t, e, l, o, u) {
        if (l.flags |= 32768, o !== null && typeof o == "object" && typeof o.then == "function") {
          if (e = l.alternate, e !== null && Hn(
            e,
            l,
            u,
            !0
          ), l = qe.current, l !== null) {
            switch (l.tag) {
              case 31:
              case 13:
                return We === null ? Zr() : l.alternate === null && Wt === 0 && (Wt = 3), l.flags &= -257, l.flags |= 65536, l.lanes = u, o === ci ? l.flags |= 16384 : (e = l.updateQueue, e === null ? l.updateQueue = /* @__PURE__ */ new Set([o]) : e.add(o), eo(t, o, u)), !1;
              case 22:
                return l.flags |= 65536, o === ci ? l.flags |= 16384 : (e = l.updateQueue, e === null ? (e = {
                  transitions: null,
                  markerInstances: null,
                  retryQueue: /* @__PURE__ */ new Set([o])
                }, l.updateQueue = e) : (l = e.retryQueue, l === null ? e.retryQueue = /* @__PURE__ */ new Set([o]) : l.add(o)), eo(t, o, u)), !1;
            }
            throw Error(s(435, l.tag));
          }
          return eo(t, o, u), Zr(), !1;
        }
        if (Ct)
          return e = qe.current, e !== null ? ((e.flags & 65536) === 0 && (e.flags |= 256), e.flags |= 65536, e.lanes = u, o !== So && (t = Error(s(422), { cause: o }), pa(
            q(t, l)
          ))) : (o !== So && (e = Error(s(423), {
            cause: o
          }), pa(
            q(e, l)
          )), t = t.current.alternate, t.flags |= 65536, u &= -u, t.lanes |= u, o = q(o, l), u = js(
            t.stateNode,
            o,
            u
          ), fs(t, u), Wt !== 4 && (Wt = 2)), !1;
        var m = Error(s(520), { cause: o });
        if (m = q(m, l), $l === null ? $l = [m] : $l.push(m), Wt !== 4 && (Wt = 2), e === null) return !0;
        o = q(o, l), l = e;
        do {
          switch (l.tag) {
            case 3:
              return l.flags |= 65536, t = u & -u, l.lanes |= t, t = js(l.stateNode, o, t), fs(l, t), !1;
            case 1:
              if (e = l.type, m = l.stateNode, (l.flags & 128) === 0 && (typeof e.getDerivedStateFromError == "function" || m !== null && typeof m.componentDidCatch == "function" && (ea === null || !ea.has(
                m
              ))))
                return l.flags |= 65536, u &= -u, l.lanes |= u, u = qu(u), Lu(
                  u,
                  t,
                  l,
                  o
                ), fs(l, u), !1;
          }
          l = l.return;
        } while (l !== null);
        return !1;
      }
      function de(t, e, l, o) {
        e.child = t === null ? zf(e, null, l, o) : Ca(
          e,
          t.child,
          l,
          o
        );
      }
      function Gu(t, e, l, o, u) {
        l = l.render;
        var m = e.ref;
        if ("ref" in o) {
          var _ = {};
          for (var O in o)
            O !== "ref" && (_[O] = o[O]);
        } else _ = o;
        return dn(e), o = bs(
          t,
          e,
          l,
          _,
          m,
          u
        ), O = vs(), t !== null && !ee ? (ys(t, e, u), _n(t, e, u)) : (Ct && O && W(e), e.flags |= 1, de(t, e, o, u), e.child);
      }
      function Yu(t, e, l, o, u) {
        if (t === null) {
          var m = l.type;
          return typeof m == "function" && !no(m) && m.defaultProps === void 0 && l.compare === null ? (e.tag = 15, e.type = m, Vu(
            t,
            e,
            m,
            o,
            u
          )) : (t = Wr(
            l.type,
            null,
            o,
            e,
            e.mode,
            u
          ), t.ref = e.ref, t.return = e, e.child = t);
        }
        if (m = t.child, !qs(t, u)) {
          var _ = m.memoizedProps;
          if (l = l.compare, l = l !== null ? l : yt, l(_, o) && t.ref === e.ref)
            return _n(
              t,
              e,
              u
            );
        }
        return e.flags |= 1, t = En(m, o), t.ref = e.ref, t.return = e, e.child = t;
      }
      function Vu(t, e, l, o, u) {
        if (t !== null) {
          var m = t.memoizedProps;
          if (yt(m, o) && t.ref === e.ref)
            if (ee = !1, e.pendingProps = o = m, qs(t, u))
              (t.flags & 131072) !== 0 && (ee = !0);
            else
              return e.lanes = t.lanes, _n(t, e, u);
        }
        return Os(
          t,
          e,
          l,
          o,
          u
        );
      }
      function Ku(t, e, l, o) {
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
            return Qu(
              t,
              e,
              m,
              l,
              o
            );
          }
          if ((l & 536870912) !== 0)
            e.memoizedState = { baseLanes: 0, cachePool: null }, t !== null && ba(
              e,
              m !== null ? m.cachePool : null
            ), m !== null ? Pc(e, m) : ms(), tu(e);
          else
            return o = e.lanes = 536870912, Qu(
              t,
              e,
              m !== null ? m.baseLanes | l : l,
              l,
              o
            );
        } else
          m !== null ? (ba(e, m.cachePool), Pc(e, m), Kn(), e.memoizedState = null) : (t !== null && ba(e, null), ms(), Kn());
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
      function Qu(t, e, l, o, u) {
        var m = El();
        return m = m === null ? null : {
          parent: Nn ? Yt._currentValue : Yt._currentValue2,
          pool: m
        }, e.memoizedState = {
          baseLanes: l,
          cachePool: m
        }, t !== null && ba(e, null), ms(), tu(e), t !== null && Hn(t, e, o, !0), e.childLanes = u, null;
      }
      function qr(t, e) {
        return e = Gr(
          { mode: e.mode, children: e.children },
          t.mode
        ), e.ref = t.ref, t.child = e, e.return = t, e;
      }
      function Xu(t, e, l) {
        return Ca(e, t.child, null, l), t = qr(
          e,
          e.pendingProps
        ), t.flags |= 2, Oe(e), e.memoizedState = null, t;
      }
      function Gh(t, e, l) {
        var o = e.pendingProps, u = (e.flags & 128) !== 0;
        if (e.flags &= -129, t === null) {
          if (Ct) {
            if (o.mode === "hidden")
              return t = qr(e, o), e.lanes = 536870912, jl(null, t);
            if (hs(e), (t = Gt) ? (t = o0(
              t,
              Ze
            ), t !== null && (e.memoizedState = {
              dehydrated: t,
              treeContext: Wn !== null ? { id: hn, overflow: gn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = Vd(t), l.return = e, e.child = l, me = e, Gt = null)) : t = null, t === null) throw bt(e);
            return e.lanes = 536870912, null;
          }
          return qr(e, o);
        }
        var m = t.memoizedState;
        if (m !== null) {
          var _ = m.dehydrated;
          if (hs(e), u)
            if (e.flags & 256)
              e.flags &= -257, e = Xu(
                t,
                e,
                l
              );
            else if (e.memoizedState !== null)
              e.child = t.child, e.flags |= 128, e = null;
            else throw Error(s(558));
          else if (ee || Hn(
            t,
            e,
            l,
            !1
          ), u = (l & t.childLanes) !== 0, ee || u) {
            if (o = Ht, o !== null && (_ = z(o, l), _ !== 0 && _ !== m.retryLane))
              throw m.retryLane = _, va(t, _), Ne(o, t, _), Oo;
            Zr(), e = Xu(
              t,
              e,
              l
            );
          } else
            t = m.treeContext, xe && (Gt = a0(_), me = e, Ct = !0, Fn = null, Ze = !1, t !== null && lt(e, t)), e = qr(e, o), e.flags |= 4096;
          return e;
        }
        return t = En(t.child, {
          mode: o.mode,
          children: o.children
        }), t.ref = e.ref, e.child = t, t.return = e, t;
      }
      function Lr(t, e) {
        var l = e.ref;
        if (l === null)
          t !== null && t.ref !== null && (e.flags |= 4194816);
        else {
          if (typeof l != "function" && typeof l != "object")
            throw Error(s(284));
          (t === null || t.ref !== l) && (e.flags |= 4194816);
        }
      }
      function Os(t, e, l, o, u) {
        return dn(e), l = bs(
          t,
          e,
          l,
          o,
          void 0,
          u
        ), o = vs(), t !== null && !ee ? (ys(t, e, u), _n(t, e, u)) : (Ct && o && W(e), e.flags |= 1, de(t, e, l, u), e.child);
      }
      function Zu(t, e, l, o, u, m) {
        return dn(e), e.updateQueue = null, l = nu(
          e,
          o,
          l,
          u
        ), eu(t), o = vs(), t !== null && !ee ? (ys(t, e, m), _n(t, e, m)) : (Ct && o && W(e), e.flags |= 1, de(t, e, l, m), e.child);
      }
      function Ju(t, e, l, o, u) {
        if (dn(e), e.stateNode === null) {
          var m = Ja, _ = l.contextType;
          typeof _ == "object" && _ !== null && (m = Zt(_)), m = new l(o, m), e.memoizedState = m.state !== null && m.state !== void 0 ? m.state : null, m.updater = jo, e.stateNode = m, m._reactInternals = e, m = e.stateNode, m.props = o, m.state = e.memoizedState, m.refs = {}, us(e), _ = l.contextType, m.context = typeof _ == "object" && _ !== null ? Zt(_) : Ja, m.state = e.memoizedState, _ = l.getDerivedStateFromProps, typeof _ == "function" && (As(
            e,
            l,
            _,
            o
          ), m.state = e.memoizedState), typeof l.getDerivedStateFromProps == "function" || typeof m.getSnapshotBeforeUpdate == "function" || typeof m.UNSAFE_componentWillMount != "function" && typeof m.componentWillMount != "function" || (_ = m.state, typeof m.componentWillMount == "function" && m.componentWillMount(), typeof m.UNSAFE_componentWillMount == "function" && m.UNSAFE_componentWillMount(), _ !== m.state && jo.enqueueReplaceState(
            m,
            m.state,
            null
          ), Cl(e, o, m, u), Tl(), m.state = e.memoizedState), typeof m.componentDidMount == "function" && (e.flags |= 4194308), o = !0;
        } else if (t === null) {
          m = e.stateNode;
          var O = e.memoizedProps, Z = ya(l, O);
          m.props = Z;
          var P = m.context, nt = l.contextType;
          _ = Ja, typeof nt == "object" && nt !== null && (_ = Zt(nt));
          var tt = l.getDerivedStateFromProps;
          nt = typeof tt == "function" || typeof m.getSnapshotBeforeUpdate == "function", O = e.pendingProps !== O, nt || typeof m.UNSAFE_componentWillReceiveProps != "function" && typeof m.componentWillReceiveProps != "function" || (O || P !== _) && Hu(
            e,
            m,
            o,
            _
          ), In = !1;
          var it = e.memoizedState;
          m.state = it, Cl(e, o, m, u), Tl(), P = e.memoizedState, O || it !== P || In ? (typeof tt == "function" && (As(
            e,
            l,
            tt,
            o
          ), P = e.memoizedState), (Z = In || Bu(
            e,
            l,
            Z,
            o,
            it,
            P,
            _
          )) ? (nt || typeof m.UNSAFE_componentWillMount != "function" && typeof m.componentWillMount != "function" || (typeof m.componentWillMount == "function" && m.componentWillMount(), typeof m.UNSAFE_componentWillMount == "function" && m.UNSAFE_componentWillMount()), typeof m.componentDidMount == "function" && (e.flags |= 4194308)) : (typeof m.componentDidMount == "function" && (e.flags |= 4194308), e.memoizedProps = o, e.memoizedState = P), m.props = o, m.state = P, m.context = _, o = Z) : (typeof m.componentDidMount == "function" && (e.flags |= 4194308), o = !1);
        } else {
          m = e.stateNode, ds(t, e), _ = e.memoizedProps, nt = ya(l, _), m.props = nt, tt = e.pendingProps, it = m.context, P = l.contextType, Z = Ja, typeof P == "object" && P !== null && (Z = Zt(P)), O = l.getDerivedStateFromProps, (P = typeof O == "function" || typeof m.getSnapshotBeforeUpdate == "function") || typeof m.UNSAFE_componentWillReceiveProps != "function" && typeof m.componentWillReceiveProps != "function" || (_ !== tt || it !== Z) && Hu(
            e,
            m,
            o,
            Z
          ), In = !1, it = e.memoizedState, m.state = it, Cl(e, o, m, u), Tl();
          var xt = e.memoizedState;
          _ !== tt || it !== xt || In || t !== null && t.dependencies !== null && ga(t.dependencies) ? (typeof O == "function" && (As(
            e,
            l,
            O,
            o
          ), xt = e.memoizedState), (nt = In || Bu(
            e,
            l,
            nt,
            o,
            it,
            xt,
            Z
          ) || t !== null && t.dependencies !== null && ga(t.dependencies)) ? (P || typeof m.UNSAFE_componentWillUpdate != "function" && typeof m.componentWillUpdate != "function" || (typeof m.componentWillUpdate == "function" && m.componentWillUpdate(o, xt, Z), typeof m.UNSAFE_componentWillUpdate == "function" && m.UNSAFE_componentWillUpdate(
            o,
            xt,
            Z
          )), typeof m.componentDidUpdate == "function" && (e.flags |= 4), typeof m.getSnapshotBeforeUpdate == "function" && (e.flags |= 1024)) : (typeof m.componentDidUpdate != "function" || _ === t.memoizedProps && it === t.memoizedState || (e.flags |= 4), typeof m.getSnapshotBeforeUpdate != "function" || _ === t.memoizedProps && it === t.memoizedState || (e.flags |= 1024), e.memoizedProps = o, e.memoizedState = xt), m.props = o, m.state = xt, m.context = Z, o = nt) : (typeof m.componentDidUpdate != "function" || _ === t.memoizedProps && it === t.memoizedState || (e.flags |= 4), typeof m.getSnapshotBeforeUpdate != "function" || _ === t.memoizedProps && it === t.memoizedState || (e.flags |= 1024), o = !1);
        }
        return m = o, Lr(t, e), o = (e.flags & 128) !== 0, m || o ? (m = e.stateNode, l = o && typeof l.getDerivedStateFromError != "function" ? null : m.render(), e.flags |= 1, t !== null && o ? (e.child = Ca(
          e,
          t.child,
          null,
          u
        ), e.child = Ca(
          e,
          null,
          l,
          u
        )) : de(t, e, l, u), e.memoizedState = m.state, t = e.child) : t = _n(
          t,
          e,
          u
        ), t;
      }
      function Wu(t, e, l, o) {
        return Ae(), e.flags |= 256, de(t, e, l, o), e.child;
      }
      function Rs(t) {
        return { baseLanes: t, cachePool: rt() };
      }
      function Ds(t, e, l) {
        return t = t !== null ? t.childLanes & ~l : 0, e && (t |= Ge), t;
      }
      function $u(t, e, l) {
        var o = e.pendingProps, u = !1, m = (e.flags & 128) !== 0, _;
        if ((_ = m) || (_ = t !== null && t.memoizedState === null ? !1 : (It.current & 2) !== 0), _ && (u = !0, e.flags &= -129), _ = (e.flags & 32) !== 0, e.flags &= -33, t === null) {
          if (Ct) {
            if (u ? Vn(e) : Kn(), (t = Gt) ? (t = c0(
              t,
              Ze
            ), t !== null && (e.memoizedState = {
              dehydrated: t,
              treeContext: Wn !== null ? { id: hn, overflow: gn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = Vd(t), l.return = e, e.child = l, me = e, Gt = null)) : t = null, t === null) throw bt(e);
            return bo(t) ? e.lanes = 32 : e.lanes = 536870912, null;
          }
          var O = o.children;
          return o = o.fallback, u ? (Kn(), u = e.mode, O = Gr(
            { mode: "hidden", children: O },
            u
          ), o = _a(
            o,
            u,
            l,
            null
          ), O.return = e, o.return = e, O.sibling = o, e.child = O, o = e.child, o.memoizedState = Rs(l), o.childLanes = Ds(
            t,
            _,
            l
          ), e.memoizedState = Ro, jl(null, o)) : (Vn(e), Bs(e, O));
        }
        var Z = t.memoizedState;
        if (Z !== null && (O = Z.dehydrated, O !== null)) {
          if (m)
            e.flags & 256 ? (Vn(e), e.flags &= -257, e = Hs(
              t,
              e,
              l
            )) : e.memoizedState !== null ? (Kn(), e.child = t.child, e.flags |= 128, e = null) : (Kn(), O = o.fallback, u = e.mode, o = Gr(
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
            ), o = e.child, o.memoizedState = Rs(l), o.childLanes = Ds(
              t,
              _,
              l
            ), e.memoizedState = Ro, e = jl(null, o));
          else if (Vn(e), bo(O))
            _ = $g(O).digest, o = Error(s(419)), o.stack = "", o.digest = _, pa({ value: o, source: null, stack: null }), e = Hs(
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
            if (_ = Ht, _ !== null && (o = z(
              _,
              l
            ), o !== 0 && o !== Z.retryLane))
              throw Z.retryLane = o, va(t, o), Ne(_, t, o), Oo;
            go(O) || Zr(), e = Hs(
              t,
              e,
              l
            );
          } else
            go(O) ? (e.flags |= 192, e.child = t.child, e = null) : (t = Z.treeContext, xe && (Gt = l0(
              O
            ), me = e, Ct = !0, Fn = null, Ze = !1, t !== null && lt(e, t)), e = Bs(
              e,
              o.children
            ), e.flags |= 4096);
          return e;
        }
        return u ? (Kn(), O = o.fallback, u = e.mode, Z = t.child, m = Z.sibling, o = En(Z, {
          mode: "hidden",
          children: o.children
        }), o.subtreeFlags = Z.subtreeFlags & 65011712, m !== null ? O = En(
          m,
          O
        ) : (O = _a(
          O,
          u,
          l,
          null
        ), O.flags |= 2), O.return = e, o.return = e, o.sibling = O, e.child = o, jl(null, o), o = e.child, O = t.child.memoizedState, O === null ? O = Rs(l) : (u = O.cachePool, u !== null ? (Z = Nn ? Yt._currentValue : Yt._currentValue2, u = u.parent !== Z ? { parent: Z, pool: Z } : u) : u = rt(), O = {
          baseLanes: O.baseLanes | l,
          cachePool: u
        }), o.memoizedState = O, o.childLanes = Ds(
          t,
          _,
          l
        ), e.memoizedState = Ro, jl(t.child, o)) : (Vn(e), l = t.child, t = l.sibling, l = En(l, {
          mode: "visible",
          children: o.children
        }), l.return = e, l.sibling = null, t !== null && (_ = e.deletions, _ === null ? (e.deletions = [t], e.flags |= 16) : _.push(t)), e.child = l, e.memoizedState = null, l);
      }
      function Bs(t, e) {
        return e = Gr(
          { mode: "visible", children: e },
          t.mode
        ), e.return = t, t.child = e;
      }
      function Gr(t, e) {
        return t = r(22, t, null, e), t.lanes = 0, t;
      }
      function Hs(t, e, l) {
        return Ca(e, t.child, null, l), t = Bs(
          e,
          e.pendingProps.children
        ), t.flags |= 2, e.memoizedState = null, t;
      }
      function Fu(t, e, l) {
        t.lanes |= e;
        var o = t.alternate;
        o !== null && (o.lanes |= e), ha(t.return, e, l);
      }
      function Us(t, e, l, o, u, m) {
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
      function Iu(t, e, l) {
        var o = e.pendingProps, u = o.revealOrder, m = o.tail;
        o = o.children;
        var _ = It.current, O = (_ & 2) !== 0;
        if (O ? (_ = _ & 1 | 2, e.flags |= 128) : _ &= 1, C(It, _), de(t, e, o, l), o = Ct ? Vl : 0, !O && t !== null && (t.flags & 128) !== 0)
          t: for (t = e.child; t !== null; ) {
            if (t.tag === 13)
              t.memoizedState !== null && Fu(t, l, e);
            else if (t.tag === 19)
              Fu(t, l, e);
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
              t = l.alternate, t !== null && Ar(t) === null && (u = l), l = l.sibling;
            l = u, l === null ? (u = e.child, e.child = null) : (u = l.sibling, l.sibling = null), Us(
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
              if (t = u.alternate, t !== null && Ar(t) === null) {
                e.child = u;
                break;
              }
              t = u.sibling, u.sibling = l, l = u, u = t;
            }
            Us(
              e,
              !0,
              l,
              null,
              m,
              o
            );
            break;
          case "together":
            Us(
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
      function _n(t, e, l) {
        if (t !== null && (e.dependencies = t.dependencies), ta |= e.lanes, (l & e.childLanes) === 0)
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
          throw Error(s(153));
        if (e.child !== null) {
          for (t = e.child, l = En(t, t.pendingProps), e.child = l, l.return = e; t.sibling !== null; )
            t = t.sibling, l = l.sibling = En(t, t.pendingProps), l.return = e;
          l.sibling = null;
        }
        return e.child;
      }
      function qs(t, e) {
        return (t.lanes & e) !== 0 ? !0 : (t = t.dependencies, !!(t !== null && ga(t)));
      }
      function Yh(t, e, l) {
        switch (e.tag) {
          case 3:
            ut(
              e,
              e.stateNode.containerInfo
            ), Ot(e, Yt, t.memoizedState.cache), Ae();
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
              return e.flags |= 128, hs(e), null;
            break;
          case 13:
            var o = e.memoizedState;
            if (o !== null)
              return o.dehydrated !== null ? (Vn(e), e.flags |= 128, null) : (l & e.child.childLanes) !== 0 ? $u(
                t,
                e,
                l
              ) : (Vn(e), t = _n(
                t,
                e,
                l
              ), t !== null ? t.sibling : null);
            Vn(e);
            break;
          case 19:
            var u = (t.flags & 128) !== 0;
            if (o = (l & e.childLanes) !== 0, o || (Hn(
              t,
              e,
              l,
              !1
            ), o = (l & e.childLanes) !== 0), u) {
              if (o)
                return Iu(
                  t,
                  e,
                  l
                );
              e.flags |= 128;
            }
            if (u = e.memoizedState, u !== null && (u.rendering = null, u.tail = null, u.lastEffect = null), C(It, It.current), o) break;
            return null;
          case 22:
            return e.lanes = 0, Ku(
              t,
              e,
              l,
              e.pendingProps
            );
          case 24:
            Ot(e, Yt, t.memoizedState.cache);
        }
        return _n(t, e, l);
      }
      function Pu(t, e, l) {
        if (t !== null)
          if (t.memoizedProps !== e.pendingProps)
            ee = !0;
          else {
            if (!qs(t, l) && (e.flags & 128) === 0)
              return ee = !1, Yh(
                t,
                e,
                l
              );
            ee = (t.flags & 131072) !== 0;
          }
        else
          ee = !1, Ct && (e.flags & 1048576) !== 0 && j(e, Vl, e.index);
        switch (e.lanes = 0, e.tag) {
          case 16:
            t: {
              var o = e.pendingProps;
              if (t = Ee(e.elementType), e.type = t, typeof t == "function")
                no(t) ? (o = ya(t, o), e.tag = 1, e = Ju(
                  null,
                  e,
                  t,
                  o,
                  l
                )) : (e.tag = 0, e = Os(
                  null,
                  e,
                  t,
                  o,
                  l
                ));
              else {
                if (t != null) {
                  var u = t.$$typeof;
                  if (u === oo) {
                    e.tag = 11, e = Gu(
                      null,
                      e,
                      t,
                      o,
                      l
                    );
                    break t;
                  } else if (u === fo) {
                    e.tag = 14, e = Yu(
                      null,
                      e,
                      t,
                      o,
                      l
                    );
                    break t;
                  }
                }
                throw e = v(t) || t, Error(s(306, e, ""));
              }
            }
            return e;
          case 0:
            return Os(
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
            ), Ju(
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
              u = e.memoizedState, o = u.element, ds(t, e), Cl(e, m, null, l);
              var _ = e.memoizedState;
              if (m = _.cache, Ot(e, Yt, m), m !== u.cache && kl(
                e,
                [Yt],
                l,
                !0
              ), Tl(), m = _.element, xe && u.isDehydrated)
                if (u = {
                  element: m,
                  isDehydrated: !1,
                  cache: _.cache
                }, e.updateQueue.baseState = u, e.memoizedState = u, e.flags & 256) {
                  e = Wu(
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
                  ), pa(o), e = Wu(
                    t,
                    e,
                    m,
                    l
                  );
                  break t;
                } else
                  for (xe && (Gt = n0(
                    e.stateNode.containerInfo
                  ), me = e, Ct = !0, Fn = null, Ze = !0), l = zf(
                    e,
                    null,
                    m,
                    l
                  ), e.child = l; l; )
                    l.flags = l.flags & -3 | 4096, l = l.sibling;
              else {
                if (Ae(), m === o) {
                  e = _n(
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
            if (nn)
              return Lr(t, e), t === null ? (l = mf(
                e.type,
                null,
                e.pendingProps,
                null
              )) ? e.memoizedState = l : Ct || (e.stateNode = C0(
                e.type,
                e.pendingProps,
                $n.current,
                e
              )) : e.memoizedState = mf(
                e.type,
                t.memoizedProps,
                e.pendingProps,
                t.memoizedState
              ), null;
          case 27:
            if (re)
              return St(e), t === null && re && Ct && (o = e.stateNode = yf(
                e.type,
                e.pendingProps,
                $n.current,
                fe.current,
                !1
              ), me = e, Ze = !0, Gt = r0(
                e.type,
                o,
                Gt
              )), de(
                t,
                e,
                e.pendingProps.children,
                l
              ), Lr(t, e), t === null && (e.flags |= 4194304), e.child;
          case 5:
            return t === null && Ct && (N0(
              e.type,
              e.pendingProps,
              fe.current
            ), (u = o = Gt) && (o = i0(
              o,
              e.type,
              e.pendingProps,
              Ze
            ), o !== null ? (e.stateNode = o, me = e, Gt = e0(o), Ze = !1, u = !0) : u = !1), u || bt(e)), St(e), u = e.type, m = e.pendingProps, _ = t !== null ? t.memoizedProps : null, o = m.children, Ir(u, m) ? o = null : _ !== null && Ir(u, _) && (e.flags |= 32), e.memoizedState !== null && (u = bs(
              t,
              e,
              Rh,
              null,
              null,
              l
            ), Nn ? Sa._currentValue = u : Sa._currentValue2 = u), Lr(t, e), de(t, e, o, l), e.child;
          case 6:
            return t === null && Ct && (z0(
              e.pendingProps,
              fe.current
            ), (t = l = Gt) && (l = s0(
              l,
              e.pendingProps,
              Ze
            ), l !== null ? (e.stateNode = l, me = e, Gt = null, t = !0) : t = !1), t || bt(e)), null;
          case 13:
            return $u(t, e, l);
          case 4:
            return ut(
              e,
              e.stateNode.containerInfo
            ), o = e.pendingProps, t === null ? e.child = Ca(
              e,
              null,
              o,
              l
            ) : de(t, e, o, l), e.child;
          case 11:
            return Gu(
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
            return o = e.pendingProps, Ot(e, e.type, o.value), de(
              t,
              e,
              o.children,
              l
            ), e.child;
          case 9:
            return u = e.type._context, o = e.pendingProps.children, dn(e), u = Zt(u), o = o(u), e.flags |= 1, de(t, e, o, l), e.child;
          case 14:
            return Yu(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 15:
            return Vu(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 19:
            return Iu(
              t,
              e,
              l
            );
          case 31:
            return Gh(t, e, l);
          case 22:
            return Ku(
              t,
              e,
              l,
              e.pendingProps
            );
          case 24:
            return dn(e), o = Zt(Yt), t === null ? (u = El(), u === null && (u = Ht, m = Un(), u.pooledCache = m, m.refCount++, m !== null && (u.pooledCacheLanes |= l), u = m), e.memoizedState = {
              parent: o,
              cache: u
            }, us(e), Ot(e, Yt, u)) : ((t.lanes & l) !== 0 && (ds(t, e), Cl(e, null, null, l), Tl()), u = t.memoizedState, m = e.memoizedState, u.parent !== o ? (u = { parent: o, cache: o }, e.memoizedState = u, e.lanes === 0 && (e.memoizedState = e.updateQueue.baseState = u), Ot(e, Yt, o)) : (o = m.cache, Ot(e, Yt, o), o !== u.cache && kl(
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
      function Pe(t) {
        t.flags |= 4;
      }
      function Yr(t) {
        pn && (t.flags |= 8);
      }
      function td(t, e) {
        if (t !== null && t.child === e.child) return !1;
        if ((e.flags & 16) !== 0) return !0;
        for (t = e.child; t !== null; ) {
          if ((t.flags & 8218) !== 0 || (t.subtreeFlags & 8218) !== 0)
            return !0;
          t = t.sibling;
        }
        return !1;
      }
      function Ls(t, e, l, o) {
        if (ye)
          for (l = e.child; l !== null; ) {
            if (l.tag === 5 || l.tag === 6)
              po(t, l.stateNode);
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
          for (var u = e.child; u !== null; ) {
            if (u.tag === 5) {
              var m = u.stateNode;
              l && o && (m = of(
                m,
                u.type,
                u.memoizedProps
              )), po(t, m);
            } else if (u.tag === 6)
              m = u.stateNode, l && o && (m = cf(
                m,
                u.memoizedProps
              )), po(t, m);
            else if (u.tag !== 4) {
              if (u.tag === 22 && u.memoizedState !== null)
                m = u.child, m !== null && (m.return = u), Ls(t, u, !0, !0);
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
      function ed(t, e, l, o) {
        var u = !1;
        if (pn)
          for (var m = e.child; m !== null; ) {
            if (m.tag === 5) {
              var _ = m.stateNode;
              l && o && (_ = of(
                _,
                m.type,
                m.memoizedProps
              )), rf(t, _);
            } else if (m.tag === 6)
              _ = m.stateNode, l && o && (_ = cf(
                _,
                m.memoizedProps
              )), rf(t, _);
            else if (m.tag !== 4) {
              if (m.tag === 22 && m.memoizedState !== null)
                u = m.child, u !== null && (u.return = m), ed(t, m, !0, !0), u = !0;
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
      function nd(t, e) {
        if (pn && td(t, e)) {
          t = e.stateNode;
          var l = t.containerInfo, o = lf();
          ed(o, e, !1, !1), t.pendingChildren = o, Pe(e), Wg(l, o);
        }
      }
      function Gs(t, e, l, o) {
        if (ye)
          t.memoizedProps !== o && Pe(e);
        else if (pn) {
          var u = t.stateNode, m = t.memoizedProps;
          if ((t = td(t, e)) || m !== o) {
            var _ = fe.current;
            m = Jg(
              u,
              l,
              m,
              o,
              !t,
              null
            ), m === u ? e.stateNode = u : (Yr(e), Pd(
              m,
              l,
              o,
              _
            ) && Pe(e), e.stateNode = m, t && Ls(m, e, !1, !1));
          } else e.stateNode = u;
        }
      }
      function Ys(t, e, l, o, u) {
        if ((t.mode & 32) !== 0 && (l === null ? wg(e, o) : _g(e, l, o))) {
          if (t.flags |= 16777216, (u & 335544128) === u || ho(e, o))
            if (ef(t.stateNode, e, o))
              t.flags |= 8192;
            else if (Td()) t.flags |= 8192;
            else
              throw Ta = ci, To;
        } else t.flags &= -16777217;
      }
      function ad(t, e) {
        if (A0(e)) {
          if (t.flags |= 16777216, !vf(e))
            if (Td()) t.flags |= 8192;
            else
              throw Ta = ci, To;
        } else t.flags &= -16777217;
      }
      function Vr(t, e) {
        e !== null && (t.flags |= 4), t.flags & 16384 && (e = t.tag !== 22 ? Q() : 536870912, t.lanes |= e, ol |= e);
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
      function Ut(t) {
        var e = t.alternate !== null && t.alternate.child === t.child, l = 0, o = 0;
        if (e)
          for (var u = t.child; u !== null; )
            l |= u.lanes | u.childLanes, o |= u.subtreeFlags & 65011712, o |= u.flags & 65011712, u.return = t, u = u.sibling;
        else
          for (u = t.child; u !== null; )
            l |= u.lanes | u.childLanes, o |= u.subtreeFlags, o |= u.flags, u.return = t, u = u.sibling;
        return t.subtreeFlags |= o, t.childLanes = l, e;
      }
      function Vh(t, e, l) {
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
            return Ut(e), null;
          case 1:
            return Ut(e), null;
          case 3:
            return l = e.stateNode, o = null, t !== null && (o = t.memoizedState.cache), e.memoizedState.cache !== o && (e.flags |= 2048), Fe(Yt), ft(), l.pendingContext && (l.context = l.pendingContext, l.pendingContext = null), (t === null || t.child === null) && (be(e) ? Pe(e) : t === null || t.memoizedState.isDehydrated && (e.flags & 256) === 0 || (e.flags |= 1024, un())), nd(t, e), Ut(e), null;
          case 26:
            if (nn) {
              var u = e.type, m = e.memoizedState;
              return t === null ? (Pe(e), m !== null ? (Ut(e), ad(
                e,
                m
              )) : (Ut(e), Ys(
                e,
                u,
                null,
                o,
                l
              ))) : m ? m !== t.memoizedState ? (Pe(e), Ut(e), ad(
                e,
                m
              )) : (Ut(e), e.flags &= -16777217) : (m = t.memoizedProps, ye ? m !== o && Pe(e) : Gs(
                t,
                e,
                u,
                o
              ), Ut(e), Ys(
                e,
                u,
                m,
                o,
                l
              )), null;
            }
          case 27:
            if (re) {
              if ($t(e), l = $n.current, u = e.type, t !== null && e.stateNode != null)
                ye ? t.memoizedProps !== o && Pe(e) : Gs(t, e, u, o);
              else {
                if (!o) {
                  if (e.stateNode === null)
                    throw Error(s(166));
                  return Ut(e), null;
                }
                t = fe.current, be(e) ? on(e, t) : (t = yf(
                  u,
                  o,
                  l,
                  t,
                  !0
                ), e.stateNode = t, Pe(e));
              }
              return Ut(e), null;
            }
          case 5:
            if ($t(e), u = e.type, t !== null && e.stateNode != null)
              Gs(t, e, u, o);
            else {
              if (!o) {
                if (e.stateNode === null)
                  throw Error(s(166));
                return Ut(e), null;
              }
              if (m = fe.current, be(e))
                on(e, m), x0(
                  e.stateNode,
                  u,
                  o,
                  m
                ) && (e.flags |= 64);
              else {
                var _ = mg(
                  u,
                  o,
                  $n.current,
                  m,
                  e
                );
                Yr(e), Ls(_, e, !1, !1), e.stateNode = _, Pd(
                  _,
                  u,
                  o,
                  m
                ) && Pe(e);
              }
            }
            return Ut(e), Ys(
              e,
              e.type,
              t === null ? null : t.memoizedProps,
              e.pendingProps,
              l
            ), null;
          case 6:
            if (t && e.stateNode != null)
              l = t.memoizedProps, ye ? l !== o && Pe(e) : pn && (l !== o ? (t = $n.current, l = fe.current, Yr(e), e.stateNode = tf(
                o,
                t,
                l,
                e
              )) : e.stateNode = t.stateNode);
            else {
              if (typeof o != "string" && e.stateNode === null)
                throw Error(s(166));
              if (t = $n.current, l = fe.current, be(e)) {
                if (!xe) throw Error(s(176));
                if (t = e.stateNode, l = e.memoizedProps, o = null, u = me, u !== null)
                  switch (u.tag) {
                    case 27:
                    case 5:
                      o = u.memoizedProps;
                  }
                d0(
                  t,
                  l,
                  e,
                  o
                ) || bt(e, !0);
              } else
                Yr(e), e.stateNode = tf(
                  o,
                  t,
                  l,
                  e
                );
            }
            return Ut(e), null;
          case 31:
            if (l = e.memoizedState, t === null || t.memoizedState !== null) {
              if (o = be(e), l !== null) {
                if (t === null) {
                  if (!o) throw Error(s(318));
                  if (!xe) throw Error(s(556));
                  if (t = e.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(s(557));
                  f0(t, e);
                } else
                  Ae(), (e.flags & 128) === 0 && (e.memoizedState = null), e.flags |= 4;
                Ut(e), t = !1;
              } else
                l = un(), t !== null && t.memoizedState !== null && (t.memoizedState.hydrationErrors = l), t = !0;
              if (!t)
                return e.flags & 256 ? (Oe(e), e) : (Oe(e), null);
              if ((e.flags & 128) !== 0)
                throw Error(s(558));
            }
            return Ut(e), null;
          case 13:
            if (o = e.memoizedState, t === null || t.memoizedState !== null && t.memoizedState.dehydrated !== null) {
              if (u = be(e), o !== null && o.dehydrated !== null) {
                if (t === null) {
                  if (!u) throw Error(s(318));
                  if (!xe) throw Error(s(344));
                  if (u = e.memoizedState, u = u !== null ? u.dehydrated : null, !u) throw Error(s(317));
                  m0(u, e);
                } else
                  Ae(), (e.flags & 128) === 0 && (e.memoizedState = null), e.flags |= 4;
                Ut(e), u = !1;
              } else
                u = un(), t !== null && t.memoizedState !== null && (t.memoizedState.hydrationErrors = u), u = !0;
              if (!u)
                return e.flags & 256 ? (Oe(e), e) : (Oe(e), null);
            }
            return Oe(e), (e.flags & 128) !== 0 ? (e.lanes = l, e) : (l = o !== null, t = t !== null && t.memoizedState !== null, l && (o = e.child, u = null, o.alternate !== null && o.alternate.memoizedState !== null && o.alternate.memoizedState.cachePool !== null && (u = o.alternate.memoizedState.cachePool.pool), m = null, o.memoizedState !== null && o.memoizedState.cachePool !== null && (m = o.memoizedState.cachePool.pool), m !== u && (o.flags |= 2048)), l !== t && l && (e.child.flags |= 8192), Vr(e, e.updateQueue), Ut(e), null);
          case 4:
            return ft(), nd(t, e), t === null && bg(e.stateNode.containerInfo), Ut(e), null;
          case 10:
            return Fe(e.type), Ut(e), null;
          case 19:
            if (k(It), o = e.memoizedState, o === null) return Ut(e), null;
            if (u = (e.flags & 128) !== 0, m = o.rendering, m === null)
              if (u) Ol(o, !1);
              else {
                if (Wt !== 0 || t !== null && (t.flags & 128) !== 0)
                  for (t = e.child; t !== null; ) {
                    if (m = Ar(t), m !== null) {
                      for (e.flags |= 128, Ol(o, !1), t = m.updateQueue, e.updateQueue = t, Vr(e, t), e.subtreeFlags = 0, t = l, l = e.child; l !== null; )
                        Yd(l, t), l = l.sibling;
                      return C(
                        It,
                        It.current & 1 | 2
                      ), Ct && G(e, o.treeForkCount), e.child;
                    }
                    t = t.sibling;
                  }
                o.tail !== null && ze() > Fl && (e.flags |= 128, u = !0, Ol(o, !1), e.lanes = 4194304);
              }
            else {
              if (!u)
                if (t = Ar(m), t !== null) {
                  if (e.flags |= 128, u = !0, t = t.updateQueue, e.updateQueue = t, Vr(e, t), Ol(o, !0), o.tail === null && o.tailMode === "hidden" && !m.alternate && !Ct)
                    return Ut(e), null;
                } else
                  2 * ze() - o.renderingStartTime > Fl && l !== 536870912 && (e.flags |= 128, u = !0, Ol(o, !1), e.lanes = 4194304);
              o.isBackwards ? (m.sibling = e.child, e.child = m) : (t = o.last, t !== null ? t.sibling = m : e.child = m, o.last = m);
            }
            return o.tail !== null ? (t = o.tail, o.rendering = t, o.tail = t.sibling, o.renderingStartTime = ze(), t.sibling = null, l = It.current, C(
              It,
              u ? l & 1 | 2 : l & 1
            ), Ct && G(e, o.treeForkCount), t) : (Ut(e), null);
          case 22:
          case 23:
            return Oe(e), ps(), o = e.memoizedState !== null, t !== null ? t.memoizedState !== null !== o && (e.flags |= 8192) : o && (e.flags |= 8192), o ? (l & 536870912) !== 0 && (e.flags & 128) === 0 && (Ut(e), e.subtreeFlags & 6 && (e.flags |= 8192)) : Ut(e), l = e.updateQueue, l !== null && Vr(e, l.retryQueue), l = null, t !== null && t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), o = null, e.memoizedState !== null && e.memoizedState.cachePool !== null && (o = e.memoizedState.cachePool.pool), o !== l && (e.flags |= 2048), t !== null && k(za), null;
          case 24:
            return l = null, t !== null && (l = t.memoizedState.cache), e.memoizedState.cache !== l && (e.flags |= 2048), Fe(Yt), Ut(e), null;
          case 25:
            return null;
          case 30:
            return null;
        }
        throw Error(s(156, e.tag));
      }
      function Kh(t, e) {
        switch (at(e), e.tag) {
          case 1:
            return t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 3:
            return Fe(Yt), ft(), t = e.flags, (t & 65536) !== 0 && (t & 128) === 0 ? (e.flags = t & -65537 | 128, e) : null;
          case 26:
          case 27:
          case 5:
            return $t(e), null;
          case 31:
            if (e.memoizedState !== null) {
              if (Oe(e), e.alternate === null)
                throw Error(s(340));
              Ae();
            }
            return t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 13:
            if (Oe(e), t = e.memoizedState, t !== null && t.dehydrated !== null) {
              if (e.alternate === null)
                throw Error(s(340));
              Ae();
            }
            return t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 19:
            return k(It), null;
          case 4:
            return ft(), null;
          case 10:
            return Fe(e.type), null;
          case 22:
          case 23:
            return Oe(e), ps(), t !== null && k(za), t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 24:
            return Fe(Yt), null;
          case 25:
            return null;
          default:
            return null;
        }
      }
      function ld(t, e) {
        switch (at(e), e.tag) {
          case 3:
            Fe(Yt), ft();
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
            e.memoizedState !== null && Oe(e);
            break;
          case 13:
            Oe(e);
            break;
          case 19:
            k(It);
            break;
          case 10:
            Fe(e.type);
            break;
          case 22:
          case 23:
            Oe(e), ps(), t !== null && k(za);
            break;
          case 24:
            Fe(Yt);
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
      function Qn(t, e, l) {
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
                  var Z = l, P = O;
                  try {
                    P();
                  } catch (nt) {
                    Mt(
                      u,
                      Z,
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
      function rd(t) {
        var e = t.updateQueue;
        if (e !== null) {
          var l = t.stateNode;
          try {
            Ic(e, l);
          } catch (o) {
            Mt(t, t.return, o);
          }
        }
      }
      function id(t, e, l) {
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
      function mn(t, e) {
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
      function sd(t) {
        var e = t.type, l = t.memoizedProps, o = t.stateNode;
        try {
          Hg(o, e, l, t);
        } catch (u) {
          Mt(t, t.return, u);
        }
      }
      function Vs(t, e, l) {
        try {
          Ug(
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
      function od(t) {
        return t.tag === 5 || t.tag === 3 || (nn ? t.tag === 26 : !1) || (re ? t.tag === 27 && Xa(t.type) : !1) || t.tag === 4;
      }
      function Ks(t) {
        t: for (; ; ) {
          for (; t.sibling === null; ) {
            if (t.return === null || od(t.return)) return null;
            t = t.return;
          }
          for (t.sibling.return = t.return, t = t.sibling; t.tag !== 5 && t.tag !== 6 && t.tag !== 18; ) {
            if (re && t.tag === 27 && Xa(t.type) || t.flags & 2 || t.child === null || t.tag === 4) continue t;
            t.child.return = t, t = t.child;
          }
          if (!(t.flags & 2)) return t.stateNode;
        }
      }
      function Qs(t, e, l) {
        var o = t.tag;
        if (o === 5 || o === 6)
          t = t.stateNode, e ? Lg(l, t, e) : Dg(l, t);
        else if (o !== 4 && (re && o === 27 && Xa(t.type) && (l = t.stateNode, e = null), t = t.child, t !== null))
          for (Qs(t, e, l), t = t.sibling; t !== null; )
            Qs(t, e, l), t = t.sibling;
      }
      function Kr(t, e, l) {
        var o = t.tag;
        if (o === 5 || o === 6)
          t = t.stateNode, e ? qg(l, t, e) : Rg(l, t);
        else if (o !== 4 && (re && o === 27 && Xa(t.type) && (l = t.stateNode), t = t.child, t !== null))
          for (Kr(t, e, l), t = t.sibling; t !== null; )
            Kr(t, e, l), t = t.sibling;
      }
      function cd(t, e, l) {
        t = t.containerInfo;
        try {
          sf(t, l);
        } catch (o) {
          Mt(e, e.return, o);
        }
      }
      function ud(t) {
        var e = t.stateNode, l = t.memoizedProps;
        try {
          O0(
            t.type,
            l,
            e,
            t
          );
        } catch (o) {
          Mt(t, t.return, o);
        }
      }
      function Qh(t, e) {
        for (dg(t.containerInfo), ce = e; ce !== null; )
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
                  (e & 1024) !== 0 && ye && Zg(t.stateNode.containerInfo);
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
      function dd(t, e, l) {
        var o = l.flags;
        switch (l.tag) {
          case 0:
          case 11:
          case 15:
            kn(t, l), o & 4 && Rl(5, l);
            break;
          case 1:
            if (kn(t, l), o & 4)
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
            o & 64 && rd(l), o & 512 && Dl(l, l.return);
            break;
          case 3:
            if (kn(t, l), o & 64 && (o = l.updateQueue, o !== null)) {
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
                Ic(o, t);
              } catch (_) {
                Mt(l, l.return, _);
              }
            }
            break;
          case 27:
            re && e === null && o & 4 && ud(l);
          case 26:
          case 5:
            if (kn(t, l), e === null) {
              if (o & 4) sd(l);
              else if (o & 64) {
                t = l.type, e = l.memoizedProps, u = l.stateNode;
                try {
                  g0(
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
            kn(t, l);
            break;
          case 31:
            kn(t, l), o & 4 && md(t, l);
            break;
          case 13:
            kn(t, l), o & 4 && pd(t, l), o & 64 && (o = l.memoizedState, o !== null && (o = o.dehydrated, o !== null && (l = Ih.bind(
              null,
              l
            ), Fg(o, l))));
            break;
          case 22:
            if (o = l.memoizedState !== null || Mn, !o) {
              e = e !== null && e.memoizedState !== null || ne, u = Mn;
              var m = ne;
              Mn = o, (ne = e) && !m ? Sn(
                t,
                l,
                (l.subtreeFlags & 8772) !== 0
              ) : kn(t, l), Mn = u, ne = m;
            }
            break;
          case 30:
            break;
          default:
            kn(t, l);
        }
      }
      function fd(t) {
        var e = t.alternate;
        e !== null && (t.alternate = null, fd(e)), t.child = null, t.deletions = null, t.sibling = null, t.tag === 5 && (e = t.stateNode, e !== null && xg(e)), t.stateNode = null, t.return = null, t.dependencies = null, t.memoizedProps = null, t.memoizedState = null, t.pendingProps = null, t.stateNode = null, t.updateQueue = null;
      }
      function tn(t, e, l) {
        for (l = l.child; l !== null; )
          Xs(
            t,
            e,
            l
          ), l = l.sibling;
      }
      function Xs(t, e, l) {
        if (He && typeof He.onCommitFiberUnmount == "function")
          try {
            He.onCommitFiberUnmount(Yl, l);
          } catch {
          }
        switch (l.tag) {
          case 26:
            if (nn) {
              ne || mn(l, e), tn(
                t,
                e,
                l
              ), l.memoizedState ? hf(l.memoizedState) : l.stateNode && bf(l.stateNode);
              break;
            }
          case 27:
            if (re) {
              ne || mn(l, e);
              var o = ae, u = Te;
              Xa(l.type) && (ae = l.stateNode, Te = !1), tn(
                t,
                e,
                l
              ), xf(l.stateNode), ae = o, Te = u;
              break;
            }
          case 5:
            ne || mn(l, e);
          case 6:
            if (ye) {
              if (o = ae, u = Te, ae = null, tn(
                t,
                e,
                l
              ), ae = o, Te = u, ae !== null)
                if (Te)
                  try {
                    Yg(ae, l.stateNode);
                  } catch (m) {
                    Mt(
                      l,
                      e,
                      m
                    );
                  }
                else
                  try {
                    Gg(ae, l.stateNode);
                  } catch (m) {
                    Mt(
                      l,
                      e,
                      m
                    );
                  }
            } else
              tn(
                t,
                e,
                l
              );
            break;
          case 18:
            ye && ae !== null && (Te ? k0(
              ae,
              l.stateNode
            ) : _0(ae, l.stateNode));
            break;
          case 4:
            ye ? (o = ae, u = Te, ae = l.stateNode.containerInfo, Te = !0, tn(
              t,
              e,
              l
            ), ae = o, Te = u) : (pn && cd(
              l.stateNode,
              l,
              lf()
            ), tn(
              t,
              e,
              l
            ));
            break;
          case 0:
          case 11:
          case 14:
          case 15:
            Qn(2, l, e), ne || Qn(4, l, e), tn(
              t,
              e,
              l
            );
            break;
          case 1:
            ne || (mn(l, e), o = l.stateNode, typeof o.componentWillUnmount == "function" && id(
              l,
              e,
              o
            )), tn(
              t,
              e,
              l
            );
            break;
          case 21:
            tn(
              t,
              e,
              l
            );
            break;
          case 22:
            ne = (o = ne) || l.memoizedState !== null, tn(
              t,
              e,
              l
            ), ne = o;
            break;
          default:
            tn(
              t,
              e,
              l
            );
        }
      }
      function md(t, e) {
        if (xe && e.memoizedState === null && (t = e.alternate, t !== null && (t = t.memoizedState, t !== null))) {
          t = t.dehydrated;
          try {
            v0(t);
          } catch (l) {
            Mt(e, e.return, l);
          }
        }
      }
      function pd(t, e) {
        if (xe && e.memoizedState === null && (t = e.alternate, t !== null && (t = t.memoizedState, t !== null && (t = t.dehydrated, t !== null))))
          try {
            y0(t);
          } catch (l) {
            Mt(e, e.return, l);
          }
      }
      function Xh(t) {
        switch (t.tag) {
          case 31:
          case 13:
          case 19:
            var e = t.stateNode;
            return e === null && (e = t.stateNode = new Mf()), e;
          case 22:
            return t = t.stateNode, e = t._retryCache, e === null && (e = t._retryCache = new Mf()), e;
          default:
            throw Error(s(435, t.tag));
        }
      }
      function Qr(t, e) {
        var l = Xh(t);
        e.forEach(function(o) {
          if (!l.has(o)) {
            l.add(o);
            var u = Ph.bind(null, t, o);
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
                    if (re) {
                      if (Xa(O.type)) {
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
              if (ae === null) throw Error(s(160));
              Xs(m, _, u), ae = null, Te = !1;
            } else Xs(m, _, u);
            m = u.alternate, m !== null && (m.return = null), u.return = null;
          }
        if (e.subtreeFlags & 13886)
          for (e = e.child; e !== null; )
            hd(e, t), e = e.sibling;
      }
      function hd(t, e) {
        var l = t.alternate, o = t.flags;
        switch (t.tag) {
          case 0:
          case 11:
          case 14:
          case 15:
            ve(e, t), ke(t), o & 4 && (Qn(3, t, t.return), Rl(3, t), Qn(5, t, t.return));
            break;
          case 1:
            ve(e, t), ke(t), o & 512 && (ne || l === null || mn(l, l.return)), o & 64 && Mn && (t = t.updateQueue, t !== null && (o = t.callbacks, o !== null && (l = t.shared.hiddenCallbacks, t.shared.hiddenCallbacks = l === null ? o : l.concat(o))));
            break;
          case 26:
            if (nn) {
              var u = an;
              if (ve(e, t), ke(t), o & 512 && (ne || l === null || mn(l, l.return)), o & 4) {
                o = l !== null ? l.memoizedState : null;
                var m = t.memoizedState;
                l === null ? m === null ? t.stateNode === null ? t.stateNode = T0(
                  u,
                  t.type,
                  t.memoizedProps,
                  t
                ) : gf(
                  u,
                  t.type,
                  t.stateNode
                ) : t.stateNode = pf(
                  u,
                  m,
                  t.memoizedProps
                ) : o !== m ? (o === null ? l.stateNode !== null && bf(l.stateNode) : hf(o), m === null ? gf(
                  u,
                  t.type,
                  t.stateNode
                ) : pf(
                  u,
                  m,
                  t.memoizedProps
                )) : m === null && t.stateNode !== null && Vs(
                  t,
                  t.memoizedProps,
                  l.memoizedProps
                );
              }
              break;
            }
          case 27:
            if (re) {
              ve(e, t), ke(t), o & 512 && (ne || l === null || mn(l, l.return)), l !== null && o & 4 && Vs(
                t,
                t.memoizedProps,
                l.memoizedProps
              );
              break;
            }
          case 5:
            if (ve(e, t), ke(t), o & 512 && (ne || l === null || mn(l, l.return)), ye) {
              if (t.flags & 32) {
                u = t.stateNode;
                try {
                  af(u);
                } catch (tt) {
                  Mt(t, t.return, tt);
                }
              }
              o & 4 && t.stateNode != null && (u = t.memoizedProps, Vs(
                t,
                u,
                l !== null ? l.memoizedProps : u
              )), o & 1024 && (Do = !0);
            } else
              pn && t.alternate !== null && (t.alternate.stateNode = t.stateNode);
            break;
          case 6:
            if (ve(e, t), ke(t), o & 4 && ye) {
              if (t.stateNode === null)
                throw Error(s(162));
              o = t.memoizedProps, l = l !== null ? l.memoizedProps : o, u = t.stateNode;
              try {
                Bg(u, l, o);
              } catch (tt) {
                Mt(t, t.return, tt);
              }
            }
            break;
          case 3:
            if (nn ? (M0(), u = an, an = vo(e.containerInfo), ve(e, t), an = u) : ve(e, t), ke(t), o & 4) {
              if (ye && xe && l !== null && l.memoizedState.isDehydrated)
                try {
                  b0(e.containerInfo);
                } catch (tt) {
                  Mt(t, t.return, tt);
                }
              if (pn) {
                o = e.containerInfo, l = e.pendingChildren;
                try {
                  sf(o, l);
                } catch (tt) {
                  Mt(t, t.return, tt);
                }
              }
            }
            Do && (Do = !1, gd(t));
            break;
          case 4:
            nn ? (l = an, an = vo(
              t.stateNode.containerInfo
            ), ve(e, t), ke(t), an = l) : (ve(e, t), ke(t)), o & 4 && pn && cd(
              t.stateNode,
              t,
              t.stateNode.pendingChildren
            );
            break;
          case 12:
            ve(e, t), ke(t);
            break;
          case 31:
            ve(e, t), ke(t), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, Qr(t, o)));
            break;
          case 13:
            ve(e, t), ke(t), t.child.flags & 8192 && t.memoizedState !== null != (l !== null && l.memoizedState !== null) && (vi = ze()), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, Qr(t, o)));
            break;
          case 22:
            u = t.memoizedState !== null;
            var _ = l !== null && l.memoizedState !== null, O = Mn, Z = ne;
            if (Mn = O || u, ne = Z || _, ve(e, t), ne = Z, Mn = O, ke(t), o & 8192 && (e = t.stateNode, e._visibility = u ? e._visibility & -2 : e._visibility | 1, u && (l === null || _ || Mn || ne || xa(t)), ye)) {
              t: if (l = null, ye)
                for (e = t; ; ) {
                  if (e.tag === 5 || nn && e.tag === 26) {
                    if (l === null) {
                      _ = l = e;
                      try {
                        m = _.stateNode, u ? Vg(m) : Qg(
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
                        u ? Kg(P) : Xg(P, _.memoizedProps);
                      } catch (tt) {
                        Mt(_, _.return, tt);
                      }
                    }
                  } else if (e.tag === 18) {
                    if (l === null) {
                      _ = e;
                      try {
                        var nt = _.stateNode;
                        u ? S0(nt) : E0(_.stateNode);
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
            o & 4 && (o = t.updateQueue, o !== null && (l = o.retryQueue, l !== null && (o.retryQueue = null, Qr(t, l))));
            break;
          case 19:
            ve(e, t), ke(t), o & 4 && (o = t.updateQueue, o !== null && (t.updateQueue = null, Qr(t, o)));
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
              if (od(o)) {
                l = o;
                break;
              }
              o = o.return;
            }
            if (ye) {
              if (l == null) throw Error(s(160));
              switch (l.tag) {
                case 27:
                  if (re) {
                    var u = l.stateNode, m = Ks(t);
                    Kr(t, m, u);
                    break;
                  }
                case 5:
                  var _ = l.stateNode;
                  l.flags & 32 && (af(_), l.flags &= -33);
                  var O = Ks(t);
                  Kr(t, O, _);
                  break;
                case 3:
                case 4:
                  var Z = l.stateNode.containerInfo, P = Ks(t);
                  Qs(
                    t,
                    P,
                    Z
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
      function gd(t) {
        if (t.subtreeFlags & 1024)
          for (t = t.child; t !== null; ) {
            var e = t;
            gd(e), e.tag === 5 && e.flags & 1024 && Eg(e.stateNode), t = t.sibling;
          }
      }
      function kn(t, e) {
        if (e.subtreeFlags & 8772)
          for (e = e.child; e !== null; )
            dd(t, e.alternate, e), e = e.sibling;
      }
      function xa(t) {
        for (t = t.child; t !== null; ) {
          var e = t;
          switch (e.tag) {
            case 0:
            case 11:
            case 14:
            case 15:
              Qn(4, e, e.return), xa(e);
              break;
            case 1:
              mn(e, e.return);
              var l = e.stateNode;
              typeof l.componentWillUnmount == "function" && id(
                e,
                e.return,
                l
              ), xa(e);
              break;
            case 27:
              re && xf(e.stateNode);
            case 26:
            case 5:
              mn(e, e.return), xa(e);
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
      function Sn(t, e, l) {
        for (l = l && (e.subtreeFlags & 8772) !== 0, e = e.child; e !== null; ) {
          var o = e.alternate, u = t, m = e, _ = m.flags;
          switch (m.tag) {
            case 0:
            case 11:
            case 15:
              Sn(
                u,
                m,
                l
              ), Rl(4, m);
              break;
            case 1:
              if (Sn(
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
                  var Z = u.shared.hiddenCallbacks;
                  if (Z !== null)
                    for (u.shared.hiddenCallbacks = null, u = 0; u < Z.length; u++)
                      Fc(Z[u], O);
                } catch (P) {
                  Mt(o, o.return, P);
                }
              }
              l && _ & 64 && rd(m), Dl(m, m.return);
              break;
            case 27:
              re && ud(m);
            case 26:
            case 5:
              Sn(
                u,
                m,
                l
              ), l && o === null && _ & 4 && sd(m), Dl(m, m.return);
              break;
            case 12:
              Sn(
                u,
                m,
                l
              );
              break;
            case 31:
              Sn(
                u,
                m,
                l
              ), l && _ & 4 && md(u, m);
              break;
            case 13:
              Sn(
                u,
                m,
                l
              ), l && _ & 4 && pd(u, m);
              break;
            case 22:
              m.memoizedState === null && Sn(
                u,
                m,
                l
              ), Dl(m, m.return);
              break;
            case 30:
              break;
            default:
              Sn(
                u,
                m,
                l
              );
          }
          e = e.sibling;
        }
      }
      function Zs(t, e) {
        var l = null;
        t !== null && t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), t = null, e.memoizedState !== null && e.memoizedState.cachePool !== null && (t = e.memoizedState.cachePool.pool), t !== l && (t != null && t.refCount++, l != null && qn(l));
      }
      function Js(t, e) {
        t = null, e.alternate !== null && (t = e.alternate.memoizedState.cache), e = e.memoizedState.cache, e !== t && (e.refCount++, t != null && qn(t));
      }
      function en(t, e, l, o) {
        if (e.subtreeFlags & 10256)
          for (e = e.child; e !== null; )
            bd(
              t,
              e,
              l,
              o
            ), e = e.sibling;
      }
      function bd(t, e, l, o) {
        var u = e.flags;
        switch (e.tag) {
          case 0:
          case 11:
          case 15:
            en(
              t,
              e,
              l,
              o
            ), u & 2048 && Rl(9, e);
            break;
          case 1:
            en(
              t,
              e,
              l,
              o
            );
            break;
          case 3:
            en(
              t,
              e,
              l,
              o
            ), u & 2048 && (t = null, e.alternate !== null && (t = e.alternate.memoizedState.cache), e = e.memoizedState.cache, e !== t && (e.refCount++, t != null && qn(t)));
            break;
          case 12:
            if (u & 2048) {
              en(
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
              } catch (Z) {
                Mt(e, e.return, Z);
              }
            } else
              en(
                t,
                e,
                l,
                o
              );
            break;
          case 31:
            en(
              t,
              e,
              l,
              o
            );
            break;
          case 13:
            en(
              t,
              e,
              l,
              o
            );
            break;
          case 23:
            break;
          case 22:
            m = e.stateNode, _ = e.alternate, e.memoizedState !== null ? m._visibility & 2 ? en(
              t,
              e,
              l,
              o
            ) : Bl(
              t,
              e
            ) : m._visibility & 2 ? en(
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
            )), u & 2048 && Zs(_, e);
            break;
          case 24:
            en(
              t,
              e,
              l,
              o
            ), u & 2048 && Js(e.alternate, e);
            break;
          default:
            en(
              t,
              e,
              l,
              o
            );
        }
      }
      function La(t, e, l, o, u) {
        for (u = u && ((e.subtreeFlags & 10256) !== 0 || !1), e = e.child; e !== null; ) {
          var m = t, _ = e, O = l, Z = o, P = _.flags;
          switch (_.tag) {
            case 0:
            case 11:
            case 15:
              La(
                m,
                _,
                O,
                Z,
                u
              ), Rl(8, _);
              break;
            case 23:
              break;
            case 22:
              var nt = _.stateNode;
              _.memoizedState !== null ? nt._visibility & 2 ? La(
                m,
                _,
                O,
                Z,
                u
              ) : Bl(
                m,
                _
              ) : (nt._visibility |= 2, La(
                m,
                _,
                O,
                Z,
                u
              )), u && P & 2048 && Zs(
                _.alternate,
                _
              );
              break;
            case 24:
              La(
                m,
                _,
                O,
                Z,
                u
              ), u && P & 2048 && Js(_.alternate, _);
              break;
            default:
              La(
                m,
                _,
                O,
                Z,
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
                Bl(l, o), u & 2048 && Zs(
                  o.alternate,
                  o
                );
                break;
              case 24:
                Bl(l, o), u & 2048 && Js(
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
            vd(
              t,
              e,
              l
            ), t = t.sibling;
      }
      function vd(t, e, l) {
        switch (t.tag) {
          case 26:
            if (wa(
              t,
              e,
              l
            ), t.flags & il)
              if (t.memoizedState !== null)
                j0(
                  l,
                  an,
                  t.memoizedState,
                  t.memoizedProps
                );
              else {
                var o = t.stateNode, u = t.type;
                t = t.memoizedProps, ((e & 335544128) === e || ho(u, t)) && nf(l, o, u, t);
              }
            break;
          case 5:
            wa(
              t,
              e,
              l
            ), t.flags & il && (o = t.stateNode, u = t.type, t = t.memoizedProps, ((e & 335544128) === e || ho(u, t)) && nf(l, o, u, t));
            break;
          case 3:
          case 4:
            nn ? (o = an, an = vo(
              t.stateNode.containerInfo
            ), wa(
              t,
              e,
              l
            ), an = o) : wa(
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
      function yd(t) {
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
              ce = o, wd(
                o,
                t
              );
            }
          yd(t);
        }
        if (t.subtreeFlags & 10256)
          for (t = t.child; t !== null; )
            xd(t), t = t.sibling;
      }
      function xd(t) {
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
            t.memoizedState !== null && e._visibility & 2 && (t.return === null || t.return.tag !== 13) ? (e._visibility &= -3, Xr(t)) : Hl(t);
            break;
          default:
            Hl(t);
        }
      }
      function Xr(t) {
        var e = t.deletions;
        if ((t.flags & 16) !== 0) {
          if (e !== null)
            for (var l = 0; l < e.length; l++) {
              var o = e[l];
              ce = o, wd(
                o,
                t
              );
            }
          yd(t);
        }
        for (t = t.child; t !== null; ) {
          switch (e = t, e.tag) {
            case 0:
            case 11:
            case 15:
              Qn(8, e, e.return), Xr(e);
              break;
            case 22:
              l = e.stateNode, l._visibility & 2 && (l._visibility &= -3, Xr(e));
              break;
            default:
              Xr(e);
          }
          t = t.sibling;
        }
      }
      function wd(t, e) {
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
                var o = l.memoizedState.cachePool.pool;
                o != null && o.refCount++;
              }
              break;
            case 24:
              qn(l.memoizedState.cache);
          }
          if (o = l.child, o !== null) o.return = l, ce = o;
          else
            t: for (l = t; ce !== null; ) {
              o = ce;
              var u = o.sibling, m = o.return;
              if (fd(o), o === l) {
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
      function Ws(t) {
        var e = gg(t);
        if (e != null) {
          if (typeof e.memoizedProps["data-testname"] != "string")
            throw Error(s(364));
          return e;
        }
        if (t = Tg(t), t === null) throw Error(s(362));
        return t.stateNode.current;
      }
      function $s(t, e) {
        var l = t.tag;
        switch (e.$$typeof) {
          case mi:
            if (t.type === e.value) return !0;
            break;
          case pi:
            t: {
              for (e = e.value, t = [t, 0], l = 0; l < t.length; ) {
                var o = t[l++], u = o.tag, m = t[l++], _ = e[m];
                if (u !== 5 && u !== 26 && u !== 27 || !Gl(o)) {
                  for (; _ != null && $s(o, _); )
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
          case hi:
            if ((l === 5 || l === 26 || l === 27) && Ag(t.stateNode, e.value))
              return !0;
            break;
          case bi:
            if ((l === 5 || l === 6 || l === 26 || l === 27) && (t = Mg(t), t !== null && 0 <= t.indexOf(e.value)))
              return !0;
            break;
          case gi:
            if ((l === 5 || l === 26 || l === 27) && (t = t.memoizedProps["data-testname"], typeof t == "string" && t.toLowerCase() === e.value.toLowerCase()))
              return !0;
            break;
          default:
            throw Error(s(365));
        }
        return !1;
      }
      function Fs(t) {
        switch (t.$$typeof) {
          case mi:
            return "<" + (v(t.value) || "Unknown") + ">";
          case pi:
            return ":has(" + (Fs(t) || "") + ")";
          case hi:
            return '[role="' + t.value + '"]';
          case bi:
            return '"' + t.value + '"';
          case gi:
            return '[data-testname="' + t.value + '"]';
          default:
            throw Error(s(365));
        }
      }
      function _d(t, e) {
        var l = [];
        t = [t, 0];
        for (var o = 0; o < t.length; ) {
          var u = t[o++], m = u.tag, _ = t[o++], O = e[_];
          if (m !== 5 && m !== 26 && m !== 27 || !Gl(u)) {
            for (; O != null && $s(u, O); )
              _++, O = e[_];
            if (_ === e.length) l.push(u);
            else
              for (u = u.child; u !== null; )
                t.push(u, _), u = u.sibling;
          }
        }
        return l;
      }
      function Is(t, e) {
        if (!Ll) throw Error(s(363));
        t = Ws(t), t = _d(t, e), e = [], t = Array.from(t);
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
      function Re() {
        return (Nt & 2) !== 0 && Tt !== 0 ? Tt & -Tt : mt.T !== null ? Sl() : vg();
      }
      function kd() {
        if (Ge === 0)
          if ((Tt & 536870912) === 0 || Ct) {
            var t = ti;
            ti <<= 1, (ti & 3932160) === 0 && (ti = 262144), Ge = t;
          } else Ge = 536870912;
        return t = qe.current, t !== null && (t.flags |= 32), Ge;
      }
      function Ne(t, e, l) {
        (t === Ht && (Rt === 2 || Rt === 9) || t.cancelPendingCommit !== null) && (Ga(t, 0), Xn(
          t,
          Tt,
          Ge,
          !1
        )), I(t, l), ((Nt & 2) === 0 || t !== Ht) && (t === Ht && ((Nt & 2) === 0 && (Aa |= l), Wt === 4 && Xn(
          t,
          Tt,
          Ge,
          !1
        )), Ke(t));
      }
      function Sd(t, e, l) {
        if ((Nt & 6) !== 0) throw Error(s(327));
        var o = !l && (e & 127) === 0 && (e & t.expiredLanes) === 0 || N(t, e), u = o ? Wh(t, e) : to(t, e, !0), m = o;
        do {
          if (u === 0) {
            sl && !o && Xn(t, e, 0, !1);
            break;
          } else {
            if (l = t.current.alternate, m && !Zh(l)) {
              u = to(t, e, !1), m = !1;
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
                  u = $l;
                  var Z = xe && O.current.memoizedState.isDehydrated;
                  if (Z && (Ga(O, _).flags |= 256), _ = to(
                    O,
                    _,
                    !1
                  ), _ !== 2) {
                    if (Bo && !Z) {
                      O.errorRecoveryDisabledLanes |= m, Aa |= m, u = 4;
                      break t;
                    }
                    m = Ce, Ce = u, m !== null && (Ce === null ? Ce = m : Ce.push.apply(
                      Ce,
                      m
                    ));
                  }
                  u = _;
                }
                if (m = !1, u !== 2) continue;
              }
            }
            if (u === 1) {
              Ga(t, 0), Xn(t, e, 0, !0);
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
                  Xn(
                    o,
                    e,
                    Ge,
                    !Pn
                  );
                  break t;
                case 2:
                  Ce = null;
                  break;
                case 3:
                case 5:
                  break;
                default:
                  throw Error(s(329));
              }
              if ((e & 62914560) === e && (u = vi + 300 - ze(), 10 < u)) {
                if (Xn(
                  o,
                  e,
                  Ge,
                  !Pn
                ), L(o, 0, !0) !== 0) break t;
                jn = e, o.timeoutHandle = pg(
                  Ed.bind(
                    null,
                    o,
                    l,
                    Ce,
                    yi,
                    Uo,
                    e,
                    Ge,
                    Aa,
                    ol,
                    Pn,
                    m,
                    "Throttled",
                    -0,
                    0
                  ),
                  u
                );
                break t;
              }
              Ed(
                o,
                l,
                Ce,
                yi,
                Uo,
                e,
                Ge,
                Aa,
                ol,
                Pn,
                m,
                null,
                -0,
                0
              );
            }
          }
          break;
        } while (!0);
        Ke(t);
      }
      function Ed(t, e, l, o, u, m, _, O, Z, P, nt, tt, it, xt) {
        if (t.timeoutHandle = ka, tt = e.subtreeFlags, tt & 8192 || (tt & 16785408) === 16785408) {
          tt = kg(), vd(
            e,
            m,
            tt
          );
          var pe = (m & 62914560) === m ? vi - ze() : (m & 4194048) === m ? Af - ze() : 0;
          if (pe = Sg(
            tt,
            pe
          ), pe !== null) {
            jn = m, t.cancelPendingCommit = pe(
              Rd.bind(
                null,
                t,
                e,
                m,
                l,
                o,
                u,
                _,
                O,
                Z,
                nt,
                tt,
                null,
                it,
                xt
              )
            ), Xn(t, m, _, !P);
            return;
          }
        }
        Rd(
          t,
          e,
          m,
          l,
          o,
          u,
          _,
          O,
          Z
        );
      }
      function Zh(t) {
        for (var e = t; ; ) {
          var l = e.tag;
          if ((l === 0 || l === 11 || l === 15) && e.flags & 16384 && (l = e.updateQueue, l !== null && (l = l.stores, l !== null)))
            for (var o = 0; o < l.length; o++) {
              var u = l[o], m = u.getSnapshot;
              u = u.value;
              try {
                if (!Ue(m(), u)) return !1;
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
      function Xn(t, e, l, o) {
        e &= ~Ho, e &= ~Aa, t.suspendedLanes |= e, t.pingedLanes &= ~e, o && (t.warmLanes |= e), o = t.expirationTimes;
        for (var u = e; 0 < u; ) {
          var m = 31 - Be(u), _ = 1 << m;
          o[m] = -1, u &= ~_;
        }
        l !== 0 && h(t, l, e);
      }
      function Nd() {
        return (Nt & 6) === 0 ? (je(0), !1) : !0;
      }
      function Ps() {
        if (zt !== null) {
          if (Rt === 0)
            var t = zt.return;
          else
            t = zt, Tn = Ea = null, xs(t), el = null, Xl = 0, t = zt;
          for (; t !== null; )
            ld(t.alternate, t), t = t.return;
          zt = null;
        }
      }
      function Ga(t, e) {
        var l = t.timeoutHandle;
        l !== ka && (t.timeoutHandle = ka, hg(l)), l = t.cancelPendingCommit, l !== null && (t.cancelPendingCommit = null, l()), jn = 0, Ps(), Ht = t, zt = l = En(t.current, null), Tt = e, Rt = 0, Le = null, Pn = !1, sl = N(t, e), Bo = !1, ol = Ge = Ho = Aa = ta = Wt = 0, Ce = $l = null, Uo = !1, (e & 8) !== 0 && (e |= e & 32);
        var o = t.entangledLanes;
        if (o !== 0)
          for (t = t.entanglements, o &= e; 0 < o; ) {
            var u = 31 - Be(o), m = 1 << u;
            e |= t[u], o &= ~m;
          }
        return An = e, Tr(), l;
      }
      function zd(t, e) {
        wt = null, mt.H = Jl, e === tl || e === oi ? (e = Pt(), Rt = 3) : e === To ? (e = Pt(), Rt = 4) : Rt = e === Oo ? 8 : e !== null && typeof e == "object" && typeof e.then == "function" ? 6 : 1, Le = e, zt === null && (Wt = 1, Ur(
          t,
          q(e, t.current)
        ));
      }
      function Td() {
        var t = qe.current;
        return t === null ? !0 : (Tt & 4194048) === Tt ? We === null : (Tt & 62914560) === Tt || (Tt & 536870912) !== 0 ? t === We : !1;
      }
      function Cd() {
        var t = mt.H;
        return mt.H = Jl, t === null ? Jl : t;
      }
      function Md() {
        var t = mt.A;
        return mt.A = Z0, t;
      }
      function Zr() {
        Wt = 4, Pn || (Tt & 4194048) !== Tt && qe.current !== null || (sl = !0), (ta & 134217727) === 0 && (Aa & 134217727) === 0 || Ht === null || Xn(
          Ht,
          Tt,
          Ge,
          !1
        );
      }
      function to(t, e, l) {
        var o = Nt;
        Nt |= 2;
        var u = Cd(), m = Md();
        (Ht !== t || Tt !== e) && (yi = null, Ga(t, e)), e = !1;
        var _ = Wt;
        t: do
          try {
            if (Rt !== 0 && zt !== null) {
              var O = zt, Z = Le;
              switch (Rt) {
                case 8:
                  Ps(), _ = 6;
                  break t;
                case 3:
                case 2:
                case 9:
                case 6:
                  qe.current === null && (e = !0);
                  var P = Rt;
                  if (Rt = 0, Le = null, Ya(t, O, Z, P), l && sl) {
                    _ = 0;
                    break t;
                  }
                  break;
                default:
                  P = Rt, Rt = 0, Le = null, Ya(t, O, Z, P);
              }
            }
            Jh(), _ = Wt;
            break;
          } catch (nt) {
            zd(t, nt);
          }
        while (!0);
        return e && t.shellSuspendCounter++, Tn = Ea = null, Nt = o, mt.H = u, mt.A = m, zt === null && (Ht = null, Tt = 0, Tr()), _;
      }
      function Jh() {
        for (; zt !== null; ) Ad(zt);
      }
      function Wh(t, e) {
        var l = Nt;
        Nt |= 2;
        var o = Cd(), u = Md();
        Ht !== t || Tt !== e ? (yi = null, Fl = ze() + 500, Ga(t, e)) : sl = N(
          t,
          e
        );
        t: do
          try {
            if (Rt !== 0 && zt !== null) {
              e = zt;
              var m = Le;
              e: switch (Rt) {
                case 1:
                  Rt = 0, Le = null, Ya(t, e, m, 1);
                  break;
                case 2:
                case 9:
                  if (_t(m)) {
                    Rt = 0, Le = null, jd(e);
                    break;
                  }
                  e = function() {
                    Rt !== 2 && Rt !== 9 || Ht !== t || (Rt = 7), Ke(t);
                  }, m.then(e, e);
                  break t;
                case 3:
                  Rt = 7;
                  break t;
                case 4:
                  Rt = 5;
                  break t;
                case 7:
                  _t(m) ? (Rt = 0, Le = null, jd(e)) : (Rt = 0, Le = null, Ya(t, e, m, 7));
                  break;
                case 5:
                  var _ = null;
                  switch (zt.tag) {
                    case 26:
                      _ = zt.memoizedState;
                    case 5:
                    case 27:
                      var O = zt, Z = O.type, P = O.pendingProps;
                      if (_ ? vf(_) : ef(O.stateNode, Z, P)) {
                        Rt = 0, Le = null;
                        var nt = O.sibling;
                        if (nt !== null) zt = nt;
                        else {
                          var tt = O.return;
                          tt !== null ? (zt = tt, Jr(tt)) : zt = null;
                        }
                        break e;
                      }
                  }
                  Rt = 0, Le = null, Ya(t, e, m, 5);
                  break;
                case 6:
                  Rt = 0, Le = null, Ya(t, e, m, 6);
                  break;
                case 8:
                  Ps(), Wt = 6;
                  break t;
                default:
                  throw Error(s(462));
              }
            }
            $h();
            break;
          } catch (it) {
            zd(t, it);
          }
        while (!0);
        return Tn = Ea = null, mt.H = o, mt.A = u, Nt = l, zt !== null ? 0 : (Ht = null, Tt = 0, Tr(), Wt);
      }
      function $h() {
        for (; zt !== null && !B0(); )
          Ad(zt);
      }
      function Ad(t) {
        var e = Pu(
          t.alternate,
          t,
          An
        );
        t.memoizedProps = t.pendingProps, e === null ? Jr(t) : zt = e;
      }
      function jd(t) {
        var e = t, l = e.alternate;
        switch (e.tag) {
          case 15:
          case 0:
            e = Zu(
              l,
              e,
              e.pendingProps,
              e.type,
              void 0,
              Tt
            );
            break;
          case 11:
            e = Zu(
              l,
              e,
              e.pendingProps,
              e.type.render,
              e.ref,
              Tt
            );
            break;
          case 5:
            xs(e);
          default:
            ld(l, e), e = zt = Yd(e, An), e = Pu(l, e, An);
        }
        t.memoizedProps = t.pendingProps, e === null ? Jr(t) : zt = e;
      }
      function Ya(t, e, l, o) {
        Tn = Ea = null, xs(e), el = null, Xl = 0;
        var u = e.return;
        try {
          if (Lh(
            t,
            u,
            e,
            l,
            Tt
          )) {
            Wt = 1, Ur(
              t,
              q(l, t.current)
            ), zt = null;
            return;
          }
        } catch (m) {
          if (u !== null) throw zt = u, m;
          Wt = 1, Ur(
            t,
            q(l, t.current)
          ), zt = null;
          return;
        }
        e.flags & 32768 ? (Ct || o === 1 ? t = !0 : sl || (Tt & 536870912) !== 0 ? t = !1 : (Pn = t = !0, (o === 2 || o === 9 || o === 3 || o === 6) && (o = qe.current, o !== null && o.tag === 13 && (o.flags |= 16384))), Od(e, t)) : Jr(e);
      }
      function Jr(t) {
        var e = t;
        do {
          if ((e.flags & 32768) !== 0) {
            Od(
              e,
              Pn
            );
            return;
          }
          t = e.return;
          var l = Vh(
            e.alternate,
            e,
            An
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
        Wt === 0 && (Wt = 5);
      }
      function Od(t, e) {
        do {
          var l = Kh(t.alternate, t);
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
        Wt = 6, zt = null;
      }
      function Rd(t, e, l, o, u, m, _, O, Z) {
        t.cancelPendingCommit = null;
        do
          Ul();
        while (ie !== 0);
        if ((Nt & 6) !== 0) throw Error(s(327));
        if (e !== null) {
          if (e === t.current)
            throw Error(s(177));
          if (m = e.lanes | e.childLanes, m |= Co, w(
            t,
            l,
            m,
            _,
            O,
            Z
          ), t === Ht && (zt = Ht = null, Tt = 0), cl = e, na = t, jn = l, qo = m, Lo = u, jf = o, (e.subtreeFlags & 10256) !== 0 || (e.flags & 10256) !== 0 ? (t.callbackNode = null, t.callbackPriority = 0, tg(wo, function() {
            return qd(), null;
          })) : (t.callbackNode = null, t.callbackPriority = 0), o = (e.flags & 13878) !== 0, (e.subtreeFlags & 13878) !== 0 || o) {
            o = mt.T, mt.T = null, u = zn(), oe(2), _ = Nt, Nt |= 4;
            try {
              Qh(t, e, l);
            } finally {
              Nt = _, oe(u), mt.T = o;
            }
          }
          ie = 1, Dd(), Bd(), Hd();
        }
      }
      function Dd() {
        if (ie === 1) {
          ie = 0;
          var t = na, e = cl, l = (e.flags & 13878) !== 0;
          if ((e.subtreeFlags & 13878) !== 0 || l) {
            l = mt.T, mt.T = null;
            var o = zn();
            oe(2);
            var u = Nt;
            Nt |= 4;
            try {
              hd(e, t), fg(t.containerInfo);
            } finally {
              Nt = u, oe(o), mt.T = l;
            }
          }
          t.current = e, ie = 2;
        }
      }
      function Bd() {
        if (ie === 2) {
          ie = 0;
          var t = na, e = cl, l = (e.flags & 8772) !== 0;
          if ((e.subtreeFlags & 8772) !== 0 || l) {
            l = mt.T, mt.T = null;
            var o = zn();
            oe(2);
            var u = Nt;
            Nt |= 4;
            try {
              dd(t, e.alternate, e);
            } finally {
              Nt = u, oe(o), mt.T = l;
            }
          }
          ie = 3;
        }
      }
      function Hd() {
        if (ie === 4 || ie === 3) {
          ie = 0, H0();
          var t = na, e = cl, l = jn, o = jf;
          (e.subtreeFlags & 10256) !== 0 || (e.flags & 10256) !== 0 ? ie = 5 : (ie = 0, cl = na = null, Ud(t, t.pendingLanes));
          var u = t.pendingLanes;
          if (u === 0 && (ea = null), A(l), e = e.stateNode, He && typeof He.onCommitFiberRoot == "function")
            try {
              He.onCommitFiberRoot(
                Yl,
                e,
                void 0,
                (e.current.flags & 128) === 128
              );
            } catch {
            }
          if (o !== null) {
            e = mt.T, u = zn(), oe(2), mt.T = null;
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
          (jn & 3) !== 0 && Ul(), Ke(t), u = t.pendingLanes, (l & 261930) !== 0 && (u & 42) !== 0 ? t === Go ? Il++ : (Il = 0, Go = t) : Il = 0, xe && w0(), je(0);
        }
      }
      function Ud(t, e) {
        (t.pooledCacheLanes &= e) === 0 && (e = t.pooledCache, e != null && (t.pooledCache = null, qn(e)));
      }
      function Ul() {
        return Dd(), Bd(), Hd(), qd();
      }
      function qd() {
        if (ie !== 5) return !1;
        var t = na, e = qo;
        qo = 0;
        var l = A(jn), o = 32 > l ? 32 : l;
        l = mt.T;
        var u = zn();
        try {
          oe(o), mt.T = null, o = Lo, Lo = null;
          var m = na, _ = jn;
          if (ie = 0, cl = na = null, jn = 0, (Nt & 6) !== 0)
            throw Error(s(331));
          var O = Nt;
          if (Nt |= 4, xd(m.current), bd(
            m,
            m.current,
            _,
            o
          ), Nt = O, je(0, !1), He && typeof He.onPostCommitFiberRoot == "function")
            try {
              He.onPostCommitFiberRoot(Yl, m);
            } catch {
            }
          return !0;
        } finally {
          oe(u), mt.T = l, Ud(t, e);
        }
      }
      function Ld(t, e, l) {
        e = q(l, e), e = js(t.stateNode, e, 2), t = Yn(t, e, 2), t !== null && (I(t, 2), Ke(t));
      }
      function Mt(t, e, l) {
        if (t.tag === 3)
          Ld(t, t, l);
        else
          for (; e !== null; ) {
            if (e.tag === 3) {
              Ld(
                e,
                t,
                l
              );
              break;
            } else if (e.tag === 1) {
              var o = e.stateNode;
              if (typeof e.type.getDerivedStateFromError == "function" || typeof o.componentDidCatch == "function" && (ea === null || !ea.has(o))) {
                t = q(l, t), l = qu(2), o = Yn(e, l, 2), o !== null && (Lu(
                  l,
                  o,
                  e,
                  t
                ), I(o, 2), Ke(o));
                break;
              }
            }
            e = e.return;
          }
      }
      function eo(t, e, l) {
        var o = t.pingCache;
        if (o === null) {
          o = t.pingCache = new J0();
          var u = /* @__PURE__ */ new Set();
          o.set(e, u);
        } else
          u = o.get(e), u === void 0 && (u = /* @__PURE__ */ new Set(), o.set(e, u));
        u.has(l) || (Bo = !0, u.add(l), t = Fh.bind(null, t, e, l), e.then(t, t));
      }
      function Fh(t, e, l) {
        var o = t.pingCache;
        o !== null && o.delete(e), t.pingedLanes |= t.suspendedLanes & l, t.warmLanes &= ~l, Ht === t && (Tt & l) === l && (Wt === 4 || Wt === 3 && (Tt & 62914560) === Tt && 300 > ze() - vi ? (Nt & 2) === 0 && Ga(t, 0) : Ho |= l, ol === Tt && (ol = 0)), Ke(t);
      }
      function Gd(t, e) {
        e === 0 && (e = Q()), t = va(t, e), t !== null && (I(t, e), Ke(t));
      }
      function Ih(t) {
        var e = t.memoizedState, l = 0;
        e !== null && (l = e.retryLane), Gd(t, l);
      }
      function Ph(t, e) {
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
        o !== null && o.delete(e), Gd(t, l);
      }
      function tg(t, e) {
        return ni(t, e);
      }
      function eg(t, e, l, o) {
        this.tag = t, this.key = l, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.refCleanup = this.ref = null, this.pendingProps = e, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = o, this.subtreeFlags = this.flags = 0, this.deletions = null, this.childLanes = this.lanes = 0, this.alternate = null;
      }
      function no(t) {
        return t = t.prototype, !(!t || !t.isReactComponent);
      }
      function En(t, e) {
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
      function Yd(t, e) {
        t.flags &= 65011714;
        var l = t.alternate;
        return l === null ? (t.childLanes = 0, t.lanes = e, t.child = null, t.subtreeFlags = 0, t.memoizedProps = null, t.memoizedState = null, t.updateQueue = null, t.dependencies = null, t.stateNode = null) : (t.childLanes = l.childLanes, t.lanes = l.lanes, t.child = l.child, t.subtreeFlags = 0, t.deletions = null, t.memoizedProps = l.memoizedProps, t.memoizedState = l.memoizedState, t.updateQueue = l.updateQueue, t.type = l.type, e = l.dependencies, t.dependencies = e === null ? null : {
          lanes: e.lanes,
          firstContext: e.firstContext
        }), t;
      }
      function Wr(t, e, l, o, u, m) {
        var _ = 0;
        if (o = t, typeof t == "function") no(t) && (_ = 1);
        else if (typeof t == "string")
          _ = nn && re ? ff(t, l, fe.current) ? 26 : wf(t) ? 27 : 5 : nn ? ff(
            t,
            l,
            fe.current
          ) ? 26 : 5 : re && wf(t) ? 27 : 5;
        else
          t: switch (t) {
            case mo:
              return t = r(31, l, e, u), t.elementType = mo, t.lanes = m, t;
            case Ka:
              return _a(
                l.children,
                u,
                m,
                e
              );
            case Wd:
              _ = 8, u |= 24;
              break;
            case so:
              return t = r(12, l, e, u | 2), t.elementType = so, t.lanes = m, t;
            case co:
              return t = r(13, l, e, u), t.elementType = co, t.lanes = m, t;
            case uo:
              return t = r(19, l, e, u), t.elementType = uo, t.lanes = m, t;
            default:
              if (typeof t == "object" && t !== null)
                switch (t.$$typeof) {
                  case Zn:
                    _ = 10;
                    break t;
                  case $d:
                    _ = 9;
                    break t;
                  case oo:
                    _ = 11;
                    break t;
                  case fo:
                    _ = 14;
                    break t;
                  case Jn:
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
      function ao(t, e, l) {
        return t = r(6, t, null, e), t.lanes = l, t;
      }
      function Vd(t) {
        var e = r(18, null, null, 0);
        return e.stateNode = t, e;
      }
      function lo(t, e, l) {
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
      function ng(t, e, l, o, u, m, _, O, Z) {
        this.tag = 1, this.containerInfo = t, this.pingCache = this.current = this.pendingChildren = null, this.timeoutHandle = ka, this.callbackNode = this.next = this.pendingContext = this.context = this.cancelPendingCommit = null, this.callbackPriority = 0, this.expirationTimes = J(-1), this.entangledLanes = this.shellSuspendCounter = this.errorRecoveryDisabledLanes = this.expiredLanes = this.warmLanes = this.pingedLanes = this.suspendedLanes = this.pendingLanes = 0, this.entanglements = J(0), this.hiddenUpdates = J(null), this.identifierPrefix = o, this.onUncaughtError = u, this.onCaughtError = m, this.onRecoverableError = _, this.pooledCache = null, this.pooledCacheLanes = 0, this.formState = Z, this.incompleteTransitions = /* @__PURE__ */ new Map();
      }
      function Kd(t, e, l, o, u, m, _, O, Z, P, nt, tt) {
        return t = new ng(
          t,
          e,
          l,
          _,
          Z,
          P,
          nt,
          tt,
          O
        ), e = 1, m === !0 && (e |= 24), m = r(3, null, null, e), t.current = m, m.stateNode = t, e = Un(), e.refCount++, t.pooledCache = e, e.refCount++, m.memoizedState = {
          element: o,
          isDehydrated: l,
          cache: e
        }, us(m), t;
      }
      function Qd(t) {
        return t ? (t = Ja, t) : Ja;
      }
      function Xd(t) {
        var e = t._reactInternals;
        if (e === void 0)
          throw typeof t.render == "function" ? Error(s(188)) : (t = Object.keys(t).join(","), Error(s(268, t)));
        return t = d(e), t = t !== null ? p(t) : null, t === null ? null : ql(t.stateNode);
      }
      function Zd(t, e, l, o, u, m) {
        u = Qd(u), o.context === null ? o.context = u : o.pendingContext = u, o = Gn(e), o.payload = { element: l }, m = m === void 0 ? null : m, m !== null && (o.callback = m), l = Yn(t, o, e), l !== null && (Ne(l, t, e), zl(l, t, e));
      }
      function Jd(t, e) {
        if (t = t.memoizedState, t !== null && t.dehydrated !== null) {
          var l = t.retryLane;
          t.retryLane = l !== 0 && l < e ? l : e;
        }
      }
      function ro(t, e) {
        Jd(t, e), (t = t.alternate) && Jd(t, e);
      }
      var Et = {}, ag = Sb, De = sp(), io = Object.assign, lg = Symbol.for("react.element"), $r = Symbol.for("react.transitional.element"), Va = Symbol.for("react.portal"), Ka = Symbol.for("react.fragment"), Wd = Symbol.for("react.strict_mode"), so = Symbol.for("react.profiler"), $d = Symbol.for("react.consumer"), Zn = Symbol.for("react.context"), oo = Symbol.for("react.forward_ref"), co = Symbol.for("react.suspense"), uo = Symbol.for("react.suspense_list"), fo = Symbol.for("react.memo"), Jn = Symbol.for("react.lazy"), mo = Symbol.for("react.activity"), rg = Symbol.for("react.memo_cache_sentinel"), Fd = Symbol.iterator, ig = Symbol.for("react.client.reference"), Fr = Array.isArray, mt = ag.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, sg = a.rendererVersion, og = a.rendererPackageName, Id = a.extraDevToolsConfig, ql = a.getPublicInstance, cg = a.getRootHostContext, ug = a.getChildHostContext, dg = a.prepareForCommit, fg = a.resetAfterCommit, mg = a.createInstance;
      a.cloneMutableInstance;
      var po = a.appendInitialChild, Pd = a.finalizeInitialChildren, Ir = a.shouldSetTextContent, tf = a.createTextInstance;
      a.cloneMutableTextInstance;
      var pg = a.scheduleTimeout, hg = a.cancelTimeout, ka = a.noTimeout, Nn = a.isPrimaryRenderer;
      a.warnsIfNotActing;
      var ye = a.supportsMutation, pn = a.supportsPersistence, xe = a.supportsHydration, gg = a.getInstanceFromNode;
      a.beforeActiveInstanceBlur;
      var bg = a.preparePortalMount;
      a.prepareScopeUpdate, a.getInstanceFromScope;
      var oe = a.setCurrentUpdatePriority, zn = a.getCurrentUpdatePriority, vg = a.resolveUpdatePriority;
      a.trackSchedulerEvent, a.resolveEventType, a.resolveEventTimeStamp;
      var yg = a.shouldAttemptEagerTransition, xg = a.detachDeletedInstance;
      a.requestPostPaintCallback;
      var wg = a.maySuspendCommit, _g = a.maySuspendCommitOnUpdate, ho = a.maySuspendCommitInSyncRender, ef = a.preloadInstance, kg = a.startSuspendingCommit, nf = a.suspendInstance;
      a.suspendOnActiveViewTransition;
      var Sg = a.waitForCommitToBeReady;
      a.getSuspendedCommitReason;
      var Qa = a.NotPendingTransition, Sa = a.HostTransitionContext, Eg = a.resetFormInstance;
      a.bindToConsole;
      var Ng = a.supportsMicrotasks, zg = a.scheduleMicrotask, Ll = a.supportsTestSelectors, Tg = a.findFiberRoot, Cg = a.getBoundingRect, Mg = a.getTextContent, Gl = a.isHiddenSubtree, Ag = a.matchAccessibilityRole, jg = a.setFocusIfFocusable, Og = a.setupIntersectionObserver, Rg = a.appendChild, Dg = a.appendChildToContainer, Bg = a.commitTextUpdate, Hg = a.commitMount, Ug = a.commitUpdate, qg = a.insertBefore, Lg = a.insertInContainerBefore, Gg = a.removeChild, Yg = a.removeChildFromContainer, af = a.resetTextContent, Vg = a.hideInstance, Kg = a.hideTextInstance, Qg = a.unhideInstance, Xg = a.unhideTextInstance;
      a.cancelViewTransitionName, a.cancelRootViewTransitionName, a.restoreRootViewTransitionName, a.cloneRootViewTransitionContainer, a.removeRootViewTransitionClone, a.measureClonedInstance, a.hasInstanceChanged, a.hasInstanceAffectedParent, a.startViewTransition, a.startGestureTransition, a.stopViewTransition, a.getCurrentGestureOffset, a.createViewTransitionInstance;
      var Zg = a.clearContainer;
      a.createFragmentInstance, a.updateFragmentInstanceFiber, a.commitNewChildToFragmentInstance, a.deleteChildFromFragmentInstance;
      var Jg = a.cloneInstance, lf = a.createContainerChildSet, rf = a.appendChildToContainerChildSet, Wg = a.finalizeContainerChildren, sf = a.replaceContainerChildren, of = a.cloneHiddenInstance, cf = a.cloneHiddenTextInstance, go = a.isSuspenseInstancePending, bo = a.isSuspenseInstanceFallback, $g = a.getSuspenseInstanceFallbackErrorDetails, Fg = a.registerSuspenseInstanceRetry, Ig = a.canHydrateFormStateMarker, Pg = a.isFormStateMarkerMatching, uf = a.getNextHydratableSibling, t0 = a.getNextHydratableSiblingAfterSingleton, e0 = a.getFirstHydratableChild, n0 = a.getFirstHydratableChildWithinContainer, a0 = a.getFirstHydratableChildWithinActivityInstance, l0 = a.getFirstHydratableChildWithinSuspenseInstance, r0 = a.getFirstHydratableChildWithinSingleton, i0 = a.canHydrateInstance, s0 = a.canHydrateTextInstance, o0 = a.canHydrateActivityInstance, c0 = a.canHydrateSuspenseInstance, u0 = a.hydrateInstance, d0 = a.hydrateTextInstance, f0 = a.hydrateActivityInstance, m0 = a.hydrateSuspenseInstance, p0 = a.getNextHydratableInstanceAfterActivityInstance, h0 = a.getNextHydratableInstanceAfterSuspenseInstance, g0 = a.commitHydratedInstance, b0 = a.commitHydratedContainer, v0 = a.commitHydratedActivityInstance, y0 = a.commitHydratedSuspenseInstance, x0 = a.finalizeHydratedChildren, w0 = a.flushHydrationEvents;
      a.clearActivityBoundary;
      var _0 = a.clearSuspenseBoundary;
      a.clearActivityBoundaryFromContainer;
      var k0 = a.clearSuspenseBoundaryFromContainer, S0 = a.hideDehydratedBoundary, E0 = a.unhideDehydratedBoundary, df = a.shouldDeleteUnhydratedTailInstances;
      a.diffHydratedPropsForDevWarnings, a.diffHydratedTextForDevWarnings, a.describeHydratableInstanceForDevWarnings;
      var N0 = a.validateHydratableInstance, z0 = a.validateHydratableTextInstance, nn = a.supportsResources, ff = a.isHostHoistableType, vo = a.getHoistableRoot, mf = a.getResource, pf = a.acquireResource, hf = a.releaseResource, T0 = a.hydrateHoistable, gf = a.mountHoistable, bf = a.unmountHoistable, C0 = a.createHoistableInstance, M0 = a.prepareToCommitHoistables, A0 = a.mayResourceSuspendCommit, vf = a.preloadResource, j0 = a.suspendResource, re = a.supportsSingletons, yf = a.resolveSingletonInstance, O0 = a.acquireSingletonInstance, xf = a.releaseSingletonInstance, wf = a.isHostSingletonType, Xa = a.isSingletonScope, yo = [], Za = -1, Ja = {}, Be = Math.clz32 ? Math.clz32 : E, R0 = Math.log, D0 = Math.LN2, Pr = 256, ti = 262144, ei = 4194304, ni = De.unstable_scheduleCallback, xo = De.unstable_cancelCallback, B0 = De.unstable_shouldYield, H0 = De.unstable_requestPaint, ze = De.unstable_now, _f = De.unstable_ImmediatePriority, U0 = De.unstable_UserBlockingPriority, wo = De.unstable_NormalPriority, q0 = De.unstable_IdlePriority, L0 = De.log, G0 = De.unstable_setDisableYieldValue, Yl = null, He = null, Ue = typeof Object.is == "function" ? Object.is : F, kf = typeof reportError == "function" ? reportError : function(t) {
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
      }, Y0 = Object.prototype.hasOwnProperty, _o, Sf, ko = !1, Ef = /* @__PURE__ */ new WeakMap(), Wa = [], $a = 0, ai = null, Vl = 0, Qe = [], Xe = 0, Wn = null, hn = 1, gn = "", fe = b(null), Kl = b(null), $n = b(null), li = b(null), me = null, Gt = null, Ct = !1, Fn = null, Ze = !1, So = Error(s(519)), ri = b(null), Ea = null, Tn = null, V0 = typeof AbortController < "u" ? AbortController : function() {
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
      }, K0 = De.unstable_scheduleCallback, Q0 = De.unstable_NormalPriority, Yt = {
        $$typeof: Zn,
        Consumer: null,
        Provider: null,
        _currentValue: null,
        _currentValue2: null,
        _threadCount: 0
      }, ii = null, Fa = null, Eo = !1, si = !1, No = !1, Na = 0, Ql = null, zo = 0, Ia = 0, Pa = null, Nf = mt.S;
      mt.S = function(t, e) {
        Af = ze(), typeof e == "object" && e !== null && typeof e.then == "function" && ss(t, e), Nf !== null && Nf(t, e);
      };
      var za = b(null), tl = Error(s(460)), To = Error(s(474)), oi = Error(s(542)), ci = { then: function() {
      } }, Ta = null, el = null, Xl = 0, Ca = Wc(!0), zf = Wc(!1), Je = [], nl = 0, Co = 0, In = !1, Mo = !1, al = b(null), ui = b(0), qe = b(null), We = null, It = b(0), Cn = 0, wt = null, Bt = null, te = null, di = !1, ll = !1, Ma = !1, fi = 0, Zl = 0, rl = null, X0 = 0, Jl = {
        readContext: Zt,
        use: Or,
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
      var Tf = {
        readContext: Zt,
        use: Or,
        useCallback: function(t, e) {
          return _e().memoizedState = [
            t,
            e === void 0 ? null : e
          ], t;
        },
        useContext: Zt,
        useEffect: xu,
        useImperativeHandle: function(t, e, l) {
          l = l != null ? l.concat([t]) : null, Dr(
            4194308,
            4,
            Su.bind(null, e, t),
            l
          );
        },
        useLayoutEffect: function(t, e) {
          return Dr(4194308, 4, t, e);
        },
        useInsertionEffect: function(t, e) {
          Dr(4, 2, t, e);
        },
        useMemo: function(t, e) {
          var l = _e();
          e = e === void 0 ? null : e;
          var o = t();
          if (Ma) {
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
            var u = l(e);
            if (Ma) {
              H(!0);
              try {
                l(e);
              } finally {
                H(!1);
              }
            }
          } else u = e;
          return o.memoizedState = o.baseState = u, t = {
            pending: null,
            lanes: 0,
            dispatch: null,
            lastRenderedReducer: t,
            lastRenderedState: u
          }, o.queue = t, t = t.dispatch = qh.bind(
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
          t = Ss(t);
          var e = t.queue, l = Ou.bind(
            null,
            wt,
            e
          );
          return e.dispatch = l, [t.memoizedState, l];
        },
        useDebugValue: zs,
        useDeferredValue: function(t, e) {
          var l = _e();
          return Ts(l, t, e);
        },
        useTransition: function() {
          var t = Ss(!1);
          return t = Cu.bind(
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
            if (l = e(), Ht === null)
              throw Error(s(349));
            (Tt & 127) !== 0 || lu(o, e, l);
          }
          u.memoizedState = l;
          var m = { value: l, getSnapshot: e };
          return u.queue = m, xu(iu.bind(null, o, m, t), [
            t
          ]), o.flags |= 2048, qa(
            9,
            { destroy: void 0 },
            ru.bind(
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
          var t = _e(), e = Ht.identifierPrefix;
          if (Ct) {
            var l = gn, o = hn;
            l = (o & ~(1 << 32 - Be(o) - 1)).toString(32) + l, e = "_" + e + "R_" + l, l = fi++, 0 < l && (e += "H" + l.toString(32)), e += "_";
          } else
            l = X0++, e = "_" + e + "r_" + l.toString(32) + "_";
          return t.memoizedState = e;
        },
        useHostTransitionStatus: Cs,
        useFormState: hu,
        useActionState: hu,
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
          return e.queue = l, e = Ms.bind(
            null,
            wt,
            !0,
            l
          ), l.dispatch = e, [t, e];
        },
        useMemoCache: ws,
        useCacheRefresh: function() {
          return _e().memoizedState = Uh.bind(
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
      }, Ao = {
        readContext: Zt,
        use: Or,
        useCallback: Nu,
        useContext: Zt,
        useEffect: Ns,
        useImperativeHandle: Eu,
        useInsertionEffect: _u,
        useLayoutEffect: ku,
        useMemo: zu,
        useReducer: Rr,
        useRef: yu,
        useState: function() {
          return Rr(wn);
        },
        useDebugValue: zs,
        useDeferredValue: function(t, e) {
          var l = Ft();
          return Tu(
            l,
            Bt.memoizedState,
            t,
            e
          );
        },
        useTransition: function() {
          var t = Rr(wn)[0], e = Ft().memoizedState;
          return [
            typeof t == "boolean" ? t : Ml(t),
            e
          ];
        },
        useSyncExternalStore: au,
        useId: Au,
        useHostTransitionStatus: Cs,
        useFormState: gu,
        useActionState: gu,
        useOptimistic: function(t, e) {
          var l = Ft();
          return cu(l, Bt, t, e);
        },
        useMemoCache: ws,
        useCacheRefresh: ju
      };
      Ao.useEffectEvent = wu;
      var Cf = {
        readContext: Zt,
        use: Or,
        useCallback: Nu,
        useContext: Zt,
        useEffect: Ns,
        useImperativeHandle: Eu,
        useInsertionEffect: _u,
        useLayoutEffect: ku,
        useMemo: zu,
        useReducer: ks,
        useRef: yu,
        useState: function() {
          return ks(wn);
        },
        useDebugValue: zs,
        useDeferredValue: function(t, e) {
          var l = Ft();
          return Bt === null ? Ts(l, t, e) : Tu(
            l,
            Bt.memoizedState,
            t,
            e
          );
        },
        useTransition: function() {
          var t = ks(wn)[0], e = Ft().memoizedState;
          return [
            typeof t == "boolean" ? t : Ml(t),
            e
          ];
        },
        useSyncExternalStore: au,
        useId: Au,
        useHostTransitionStatus: Cs,
        useFormState: vu,
        useActionState: vu,
        useOptimistic: function(t, e) {
          var l = Ft();
          return Bt !== null ? cu(l, Bt, t, e) : (l.baseState = t, [t, l.queue.dispatch]);
        },
        useMemoCache: ws,
        useCacheRefresh: ju
      };
      Cf.useEffectEvent = wu;
      var jo = {
        enqueueSetState: function(t, e, l) {
          t = t._reactInternals;
          var o = Re(), u = Gn(o);
          u.payload = e, l != null && (u.callback = l), e = Yn(t, u, o), e !== null && (Ne(e, t, o), zl(e, t, o));
        },
        enqueueReplaceState: function(t, e, l) {
          t = t._reactInternals;
          var o = Re(), u = Gn(o);
          u.tag = 1, u.payload = e, l != null && (u.callback = l), e = Yn(t, u, o), e !== null && (Ne(e, t, o), zl(e, t, o));
        },
        enqueueForceUpdate: function(t, e) {
          t = t._reactInternals;
          var l = Re(), o = Gn(l);
          o.tag = 2, e != null && (o.callback = e), e = Yn(t, o, l), e !== null && (Ne(e, t, l), zl(e, t, l));
        }
      }, Oo = Error(s(461)), ee = !1, Ro = {
        dehydrated: null,
        treeContext: null,
        retryLane: 0,
        hydrationErrors: null
      }, Mn = !1, ne = !1, Do = !1, Mf = typeof WeakSet == "function" ? WeakSet : Set, ce = null, ae = null, Te = !1, an = null, il = 8192, Z0 = {
        getCacheForType: function(t) {
          var e = Zt(Yt), l = e.data.get(t);
          return l === void 0 && (l = t(), e.data.set(t, l)), l;
        },
        cacheSignal: function() {
          return Zt(Yt).controller.signal;
        }
      }, mi = 0, pi = 1, hi = 2, gi = 3, bi = 4;
      if (typeof Symbol == "function" && Symbol.for) {
        var Wl = Symbol.for;
        mi = Wl("selector.component"), pi = Wl("selector.has_pseudo_class"), hi = Wl("selector.role"), gi = Wl("selector.test_id"), bi = Wl("selector.text");
      }
      var J0 = typeof WeakMap == "function" ? WeakMap : Map, Nt = 0, Ht = null, zt = null, Tt = 0, Rt = 0, Le = null, Pn = !1, sl = !1, Bo = !1, An = 0, Wt = 0, ta = 0, Aa = 0, Ho = 0, Ge = 0, ol = 0, $l = null, Ce = null, Uo = !1, vi = 0, Af = 0, Fl = 1 / 0, yi = null, ea = null, ie = 0, na = null, cl = null, jn = 0, qo = 0, Lo = null, jf = null, Il = 0, Go = null;
      return Et.attemptContinuousHydration = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var e = va(t, 67108864);
          e !== null && Ne(e, t, 67108864), ro(t, 67108864);
        }
      }, Et.attemptHydrationAtCurrentPriority = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var e = Re();
          e = S(e);
          var l = va(t, e);
          l !== null && Ne(l, t, e), ro(t, e);
        }
      }, Et.attemptSynchronousHydration = function(t) {
        switch (t.tag) {
          case 3:
            if (t = t.stateNode, t.current.memoizedState.isDehydrated) {
              var e = M(t.pendingLanes);
              if (e !== 0) {
                for (t.pendingLanes |= 2, t.entangledLanes |= 2; e; ) {
                  var l = 1 << 31 - Be(e);
                  t.entanglements[1] |= l, e &= ~l;
                }
                Ke(t), (Nt & 6) === 0 && (Fl = ze() + 500, je(0));
              }
            }
            break;
          case 31:
          case 13:
            e = va(t, 2), e !== null && Ne(e, t, 2), Nd(), ro(t, 2);
        }
      }, Et.batchedUpdates = function(t, e) {
        return t(e);
      }, Et.createComponentSelector = function(t) {
        return { $$typeof: mi, value: t };
      }, Et.createContainer = function(t, e, l, o, u, m, _, O, Z, P) {
        return Kd(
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
          Z,
          P
        );
      }, Et.createHasPseudoClassSelector = function(t) {
        return { $$typeof: pi, value: t };
      }, Et.createHydrationContainer = function(t, e, l, o, u, m, _, O, Z, P, nt, tt, it, xt) {
        return t = Kd(
          l,
          o,
          !0,
          t,
          u,
          m,
          O,
          xt,
          Z,
          P,
          nt,
          tt
        ), t.context = Qd(null), l = t.current, o = Re(), o = S(o), u = Gn(o), u.callback = e ?? null, Yn(l, u, o), e = o, t.current.lanes = e, I(t, e), Ke(t), t;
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
        return { $$typeof: hi, value: t };
      }, Et.createTestNameSelector = function(t) {
        return { $$typeof: gi, value: t };
      }, Et.createTextSelector = function(t) {
        return { $$typeof: bi, value: t };
      }, Et.defaultOnCaughtError = function(t) {
        console.error(t);
      }, Et.defaultOnRecoverableError = function(t) {
        kf(t);
      }, Et.defaultOnUncaughtError = function(t) {
        kf(t);
      }, Et.deferredUpdates = function(t) {
        var e = mt.T, l = zn();
        try {
          return oe(32), mt.T = null, t();
        } finally {
          oe(l), mt.T = e;
        }
      }, Et.discreteUpdates = function(t, e, l, o, u) {
        var m = mt.T, _ = zn();
        try {
          return oe(2), mt.T = null, t(e, l, o, u);
        } finally {
          oe(_), mt.T = m, Nt === 0 && (Fl = ze() + 500);
        }
      }, Et.findAllNodes = Is, Et.findBoundingRects = function(t, e) {
        if (!Ll) throw Error(s(363));
        e = Is(t, e), t = [];
        for (var l = 0; l < e.length; l++)
          t.push(Cg(e[l]));
        for (e = t.length - 1; 0 < e; e--) {
          l = t[e];
          for (var o = l.x, u = o + l.width, m = l.y, _ = m + l.height, O = e - 1; 0 <= O; O--)
            if (e !== O) {
              var Z = t[O], P = Z.x, nt = P + Z.width, tt = Z.y, it = tt + Z.height;
              if (o >= P && m >= tt && u <= nt && _ <= it) {
                t.splice(e, 1);
                break;
              } else if (o !== P || l.width !== Z.width || it < m || tt > _) {
                if (!(m !== tt || l.height !== Z.height || nt < o || P > u)) {
                  P > o && (Z.width += P - o, Z.x = o), nt < u && (Z.width = u - P), t.splice(e, 1);
                  break;
                }
              } else {
                tt > m && (Z.height += tt - m, Z.y = m), it < _ && (Z.height = _ - tt), t.splice(e, 1);
                break;
              }
            }
        }
        return t;
      }, Et.findHostInstance = Xd, Et.findHostInstanceWithNoPortals = function(t) {
        return t = d(t), t = t !== null ? g(t) : null, t === null ? null : ql(t.stateNode);
      }, Et.findHostInstanceWithWarning = function(t) {
        return Xd(t);
      }, Et.flushPassiveEffects = Ul, Et.flushSyncFromReconciler = function(t) {
        var e = Nt;
        Nt |= 1;
        var l = mt.T, o = zn();
        try {
          if (oe(2), mt.T = null, t)
            return t();
        } finally {
          oe(o), mt.T = l, Nt = e, (Nt & 6) === 0 && je(0);
        }
      }, Et.flushSyncWork = Nd, Et.focusWithin = function(t, e) {
        if (!Ll) throw Error(s(363));
        for (t = Ws(t), e = _d(t, e), e = Array.from(e), t = 0; t < e.length; ) {
          var l = e[t++], o = l.tag;
          if (!Gl(l)) {
            if ((o === 5 || o === 26 || o === 27) && jg(l.stateNode))
              return !0;
            for (l = l.child; l !== null; )
              e.push(l), l = l.sibling;
          }
        }
        return !1;
      }, Et.getFindAllNodesFailureDescription = function(t, e) {
        if (!Ll) throw Error(s(363));
        var l = 0, o = [];
        t = [Ws(t), 0];
        for (var u = 0; u < t.length; ) {
          var m = t[u++], _ = m.tag, O = t[u++], Z = e[O];
          if ((_ !== 5 && _ !== 26 && _ !== 27 || !Gl(m)) && ($s(m, Z) && (o.push(Fs(Z)), O++, O > l && (l = O)), O < e.length))
            for (m = m.child; m !== null; )
              t.push(m, O), m = m.sibling;
        }
        if (l < e.length) {
          for (t = []; l < e.length; l++)
            t.push(Fs(e[l]));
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
          version: sg,
          rendererPackageName: og,
          currentDispatcherRef: mt,
          reconcilerVersion: "19.2.0"
        };
        if (Id !== null && (t.rendererConfig = Id), typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u") t = !1;
        else {
          var e = __REACT_DEVTOOLS_GLOBAL_HOOK__;
          if (e.isDisabled || !e.supportsFiber) t = !0;
          else {
            try {
              Yl = e.inject(t), He = e;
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
        t = Is(t, e);
        var u = Og(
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
        var u = Mu(t).queue;
        Cu(
          t,
          u,
          e,
          Qa,
          l === null ? i : function() {
            var m = Mu(t);
            return m.next === null && (m = t.alternate.memoizedState), Al(
              t,
              m.next.queue,
              {},
              Re()
            ), l(o);
          }
        );
      }, Et.updateContainer = function(t, e, l, o) {
        var u = e.current, m = Re();
        return Zd(
          u,
          m,
          t,
          e,
          l,
          o
        ), m;
      }, Et.updateContainerSync = function(t, e, l, o) {
        return Zd(
          e.current,
          2,
          t,
          e,
          l,
          o
        ), 2;
      }, Et;
    }, n.exports.default = n.exports, Object.defineProperty(n.exports, "__esModule", { value: !0 });
  })(Qo)), Qo.exports;
}
var Qf;
function zb() {
  return Qf || (Qf = 1, Ko.exports = Nb()), Ko.exports;
}
var Tb = zb();
const op = /* @__PURE__ */ Hc(Tb);
var Cb = sp(), Jo = { exports: {} }, On = {};
/**
 * @license React
 * react-reconciler-constants.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Xf;
function Mb() {
  return Xf || (Xf = 1, On.ConcurrentRoot = 1, On.ContinuousEventPriority = 8, On.DefaultEventPriority = 32, On.DiscreteEventPriority = 2, On.IdleEventPriority = 268435456, On.LegacyRoot = 0, On.NoEventPriority = 0), On;
}
var Zf;
function Ab() {
  return Zf || (Zf = 1, Jo.exports = Mb()), Jo.exports;
}
var hl = Ab();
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
const cp = ["accent", "panel-bg", "surface-0", "surface-1", "surface-dim", "overlay-0", "overlay-1", "text", "subtext-0", "mauve", "green", "yellow", "red", "blue", "teal", "peach", "backdrop", "card-bg"], uc = 16, ns = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active"]), jb = [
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
], Jf = {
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
}, Ob = /* @__PURE__ */ new Set([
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
]), up = {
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
}, dp = {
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
}, dc = ["font-size", "color", ...new Set([...Object.keys(up), ...Object.keys(dp)].filter((n) => n !== "font-size" && n !== "color"))], Rb = new Set(dc);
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
function fc(n, a, r = 0) {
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
    const p = n.slice(c + 4, d - 1), g = ge(p, ","), y = g[0].trim(), v = g.length > 1 ? p.slice(p.indexOf(",") + 1).trim() : null;
    let b = a(y);
    if ((b == null || b === "initial") && (b = v), b == null) return null;
    const k = fc(b, a, r + 1);
    if (k === null) return null;
    i += k, s = d;
  }
}
function Db(n) {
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
  const r = Db(n.trim().replace(/env\(\s*safe-area-inset-(?:top|right|bottom|left)\s*(?:,[^()]*)?\)/gi, "0px"));
  if (!r) return null;
  let i = 0;
  const s = ({ num: b, unit: k }) => {
    switch (k) {
      case "":
        return { px: 0, pct: 0, num: b, unitless: !0 };
      case "px":
        return { px: b, pct: 0, num: 0 };
      case "rem":
        return { px: b * uc, pct: 0, num: 0 };
      case "em":
        return { px: b * (a.fontSize ?? uc), pct: 0, num: 0 };
      case "%":
        return { px: 0, pct: b, num: 0 };
      case "vh":
      case "dvh":
      case "svh":
      case "lvh":
        return { px: b / 100 * (a.viewport?.height ?? 800), pct: 0, num: 0 };
      case "vw":
      case "dvw":
      case "svw":
      case "lvw":
        return { px: b / 100 * (a.viewport?.width ?? 1e3), pct: 0, num: 0 };
      case "pt":
        return { px: b * (4 / 3), pct: 0, num: 0 };
      default:
        return null;
    }
  }, c = (b, k, C) => b && k ? { px: b.px + C * k.px, pct: b.pct + C * k.pct, num: b.num + C * k.num, unitless: b.unitless && k.unitless } : null, f = (b, k) => b ? { px: b.px * k, pct: b.pct * k, num: b.num * k, unitless: b.unitless } : null, d = (b) => b && b.unitless;
  function p() {
    const b = r[i++];
    if (!b) return null;
    if (b.num !== void 0) return s(b);
    if (b.op === "(") {
      const k = y();
      return r[i]?.op !== ")" ? null : (i++, k);
    }
    if (b.op === "-" || b.op === "+") {
      const k = p();
      return b.op === "-" ? f(k, -1) : k;
    }
    if (b.fn) {
      const k = [];
      for (; ; ) {
        k.push(y());
        const M = r[i++];
        if (!M) return null;
        if (M.op === ")") break;
        if (M.op !== ",") return null;
      }
      if (k.some((M) => !M)) return null;
      if (b.fn === "calc") return k[0];
      if (!(k.every((M) => !M.pct) || k.every((M) => !M.px && !M.num))) return null;
      const E = (M) => M.px + M.pct + M.num;
      return b.fn === "min" ? k.reduce((M, L) => E(L) < E(M) ? L : M) : b.fn === "max" ? k.reduce((M, L) => E(L) > E(M) ? L : M) : b.fn === "clamp" && k.length === 3 ? E(k[1]) < E(k[0]) ? k[0] : E(k[1]) > E(k[2]) ? k[2] : k[1] : null;
    }
    return null;
  }
  function g() {
    let b = p();
    for (; r[i] && (r[i].op === "*" || r[i].op === "/"); ) {
      const k = r[i++].op, C = p();
      if (!b || !C) return null;
      k === "*" ? b = d(C) ? f(b, C.num) : d(b) ? f(C, b.num) : null : b = d(C) && C.num !== 0 ? f(b, 1 / C.num) : null;
    }
    return b;
  }
  function y() {
    let b = g();
    for (; r[i] && (r[i].op === "+" || r[i].op === "-"); ) {
      const k = r[i++].op;
      b = c(b, g(), k === "-" ? -1 : 1);
    }
    return b;
  }
  const v = y();
  return i !== r.length || !v ? null : v;
}
function mc(n, a) {
  const r = n.trim().toLowerCase();
  if (/^(auto|none|normal|fit-content|max-content|min-content|medium|thin|thick)$/.test(r))
    return r === "thin" ? { px: 1 } : r === "medium" ? { px: 3 } : r === "thick" ? { px: 5 } : r;
  const i = da(r, a);
  return i ? i.unitless ? i.num === 0 ? { px: 0 } : { expr: n.trim() } : i.pct && (i.px || i.num) ? { expr: n.trim() } : i.pct ? { pct: i.pct } : { px: Bb(i.px) } : { expr: n.trim() };
}
const Bb = (n) => Number.isFinite(n) ? n : n > 0 ? 34e37 : -34e37, wi = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0"), Hb = ([n, a, r, i]) => `#${wi(n)}${wi(a)}${wi(r)}${wi(i * 255)}`;
function Wf(n) {
  const a = n.slice(1), r = a.length <= 4 ? a.split("").map((s) => s + s).join("") : a;
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(r)) return null;
  const i = (s) => parseInt(r.slice(s, s + 2), 16);
  return [i(0), i(2), i(4), r.length === 8 ? i(6) / 255 : 1];
}
function Yi(n, a) {
  const r = n.trim().toLowerCase();
  if (r === "currentcolor") return "currentcolor";
  const i = /^perchtoken\(([a-z0-9-]+)\)$/.exec(r);
  if (i) {
    const g = a(i[1]), y = g && Wf(g);
    return y ? { rgba: y, token: i[1] } : null;
  }
  if (r.startsWith("#")) {
    const g = Wf(r);
    return g ? { rgba: g, token: null } : null;
  }
  if (Jf[r]) return { rgba: [...Jf[r]], token: null };
  const s = /^(rgba?|color-mix)\((.*)\)$/s.exec(r);
  if (!s) return null;
  if (s[1] === "color-mix") {
    const g = ge(s[2], ",");
    if (g.length !== 3 || !/^in\s+(srgb|srgb-linear|oklab|lab|oklch|lch|hsl|xyz)/.test(g[0])) return null;
    const y = (H) => {
      const F = ge(H), $ = F.findIndex((K) => /%$/.test(K)), T = $ >= 0 ? parseFloat(F[$]) / 100 : null;
      return { color: Yi(F.filter((K, q) => q !== $).join(" "), a), pct: T };
    }, v = y(g[1]), b = y(g[2]);
    if (!v.color || !b.color || v.color === "currentcolor" || b.color === "currentcolor") return null;
    let k = v.pct, C = b.pct;
    k === null && C === null ? (k = 0.5, C = 0.5) : k === null ? k = 1 - C : C === null && (C = 1 - k);
    const E = k + C, M = E < 1 ? E : 1;
    k /= E, C /= E;
    const [L, N, D, Q] = v.color.rgba, [J, I, w, h] = b.color.rgba, x = Q * k + h * C, z = (H, F) => x === 0 ? 0 : (H * Q * k + F * h * C) / x, S = [z(L, J), z(N, I), z(D, w), x * M], A = h === 0 ? v.color.token : Q === 0 ? b.color.token : null;
    return { rgba: S, token: A };
  }
  const c = s[2].includes(",") ? ge(s[2], ",") : ge(s[2].replace("/", " / ")).filter((g) => g !== "/");
  if (c.length < 3) return null;
  const f = (g) => g.endsWith("%") ? parseFloat(g) / 100 * 255 : parseFloat(g), d = c[3] === void 0 ? 1 : c[3].endsWith("%") ? parseFloat(c[3]) / 100 : parseFloat(c[3]), p = [f(c[0]), f(c[1]), f(c[2]), d];
  return p.some((g) => Number.isNaN(g)) ? null : { rgba: p, token: null };
}
const rr = ["top", "right", "bottom", "left"], Ub = ["top-left", "top-right", "bottom-right", "bottom-left"], _i = (n) => [n[0], n[1] ?? n[0], n[2] ?? n[0], n[3] ?? n[1] ?? n[0]], $f = /* @__PURE__ */ new Set(["none", "hidden", "solid", "dashed", "dotted", "double", "groove", "ridge", "inset", "outset"]);
function pc(n, a) {
  const r = a.trim(), i = () => ge(r);
  switch (n) {
    case "padding":
    case "margin": {
      const s = _i(i());
      return rr.map((c, f) => [`${n}-${c}`, s[f]]);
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
      const s = _i(i());
      return rr.map((c, f) => [c, s[f]]);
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
      const s = n.split("-")[1], c = _i(i());
      return rr.map((f, d) => [`border-${f}-${s}`, c[d]]);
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
      const s = n === "border" ? rr : n === "border-inline" ? ["left", "right"] : n === "border-block" ? ["top", "bottom"] : n === "border-inline-start" ? ["left"] : n === "border-inline-end" ? ["right"] : [n.slice(7)];
      let c = "medium", f = "none", d = "currentcolor";
      if (r !== "none" && r !== "0")
        for (const p of i())
          $f.has(p) ? f = p : /^(thin|medium|thick|-?[\d.]|calc\()/.test(p) ? c = p : d = p;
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
      const s = _i(ge(r.split("/")[0]));
      return Ub.map((c, f) => [`border-${c}-radius`, s[f]]);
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
      return r === "none" ? [["background-color", "transparent"], ["background-image", "none"]] : Yi(r, () => "#000000") ? [["background-color", r], ["background-image", "none"]] : [["background-color", "transparent"], ["background-image", r]];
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
      return pc("gap", r);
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
        $f.has(d) || d === "auto" ? c = d : /^(thin|medium|thick|-?[\d.]|calc\()/.test(d) ? s = d : f = d;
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
function qb(n, a) {
  return n ? ge(n, ",").some((r) => {
    let i = r.trim().toLowerCase(), s = !1;
    i.startsWith("not ") && (s = !0, i = i.slice(4)), i.startsWith("only ") && (i = i.slice(5));
    const c = i.split(/\s+and\s+/).every((f) => {
      if (f = f.trim(), f === "all" || f === "screen") return !0;
      if (f === "print") return !1;
      const d = /^\((.+)\)$/.exec(f);
      if (!d) return !1;
      const p = d[1].trim(), g = /^([a-z-]+)\s*:\s*(.+)$/.exec(p);
      if (g) {
        const [, v, b] = g, k = (C) => {
          const E = mc(C, { viewport: a });
          return typeof E == "object" && "px" in E ? E.px : NaN;
        };
        switch (v) {
          case "min-width":
            return a.width >= k(b);
          case "max-width":
            return a.width <= k(b);
          case "min-height":
            return a.height >= k(b);
          case "max-height":
            return a.height <= k(b);
          case "hover":
          case "any-hover":
            return b.trim() === "hover";
          case "pointer":
          case "any-pointer":
            return b.trim() === "fine";
          case "prefers-reduced-motion":
            return b.trim() === "no-preference";
          case "prefers-color-scheme":
            return b.trim() === (a.dark === !1 ? "light" : "dark");
          default:
            return !1;
        }
      }
      const y = /^(width|height)\s*(>=|<=|>|<|=)\s*(.+)$/.exec(p);
      if (y) {
        const v = y[1] === "width" ? a.width : a.height, b = mc(y[3], { viewport: a }), k = typeof b == "object" && "px" in b ? b.px : NaN;
        switch (y[2]) {
          case ">=":
            return v >= k;
          case "<=":
            return v <= k;
          case ">":
            return v > k;
          case "<":
            return v < k;
          default:
            return v === k;
        }
      }
      return !1;
    });
    return s ? !c : c;
  }) : !0;
}
function Lb(n, a) {
  const r = a[a.length - 1].compound;
  return Uc(r)[0] ?? n;
}
function Gb(n) {
  const a = (r) => r.some((i) => ns.has(i.name) || (i.list ?? []).some((s) => s.some(({ compound: c }) => a(c.pseudos))));
  return a(n[n.length - 1].compound.pseudos);
}
function Yb(n) {
  const a = /* @__PURE__ */ new Set(), r = /* @__PURE__ */ new Set(), i = (s, c) => {
    s.forEach(({ compound: f }, d) => {
      const p = c && d === s.length - 1;
      for (const g of f.pseudos)
        if (ns.has(g.name) && (p ? a : r).add(g.name), g.list && g.name !== "not") for (const y of g.list) i(y, p);
    });
  };
  return i(n, !0), { subject: a, ancestor: r };
}
function Uc(n) {
  const a = [...n.classes];
  for (const r of n.pseudos)
    if (!(r.name !== "is" && r.name !== "where"))
      for (const i of r.list) i.length === 1 && a.push(...Uc(i[0].compound));
  return a;
}
function Vb(n, a) {
  const r = (i, s) => {
    i.forEach(({ compound: c }, f) => {
      const d = s && f === i.length - 1, p = c.pseudos.filter((g) => ns.has(g.name)).map((g) => g.name);
      if (!d) for (const g of p) for (const y of Uc(c)) a.add(`${g}:${y}`);
      for (const g of c.pseudos) if (g.list && g.name !== "not") for (const y of g.list) r(y, d);
    });
  };
  r(n, !0);
}
class Kb {
  constructor(a) {
    this.properties = a.properties ?? {}, this.rules = [], this.skipped = 0, this.index = /* @__PURE__ */ new Map(), this.trackedStates = /* @__PURE__ */ new Set(), this.dependsCache = /* @__PURE__ */ new Map(), this.candidateCache = /* @__PURE__ */ new Map(), this.selectorAttrs = /* @__PURE__ */ new Set(), this.subjectAttrs = /* @__PURE__ */ new Set();
    const r = (c, f) => {
      const d = f[f.length - 1].compound;
      for (const g of d.attrs) this.subjectAttrs.add(g.name);
      const p = d.classes.length ? `.${d.classes[0]}` : d.tag && d.tag !== "*" ? d.tag : "*";
      this.index.has(p) || this.index.set(p, []), this.index.get(p).push(c);
    };
    let i = 0;
    const s = (c, f) => {
      for (const [d, p, g, y] of c)
        for (const v of Rc(d)) {
          let b;
          try {
            b = Dc(v);
          } catch (M) {
            if (M instanceof he) {
              this.skipped++;
              continue;
            }
            throw M;
          }
          const k = Yb(b);
          pp(b, this.selectorAttrs), Vb(b, this.trackedStates);
          const C = b[b.length - 1].compound.pseudoElement, E = { steps: b, media: p, layer: g, origin: f, order: i++, specificity: Fm(b), decls: y, states: k, pseudo: C, own: Jb(b), assumed: Gb(b), above: Xb(b), source: f === 0 ? `ua:${b[b.length - 1].compound.tag ?? "*"}` : Lb(v, b) };
          this.rules.push(E), r(E, b);
        }
    };
    s(jb.map(([c, f]) => [c, null, 0, Object.entries(f)]), 0), s(a.rules, 1);
  }
  /** Rules that may match `element` (by its classes, its tag, and the universal ones), or its `pseudo` box
   * (`before`, `after`). */
  candidates(a, r = null, i = null) {
    const s = `${a.tagName} ${a.className}|${r ?? ""}|${i ?? ""}`, c = this.candidateCache.get(s);
    if (c) return c;
    if (i !== null) {
      const y = this.candidates(a, r).filter((v) => {
        const b = v.reads ??= hc(v.steps);
        return (b.has || b.focusWithin) === i;
      });
      return this.candidateCache.set(s, y), y;
    }
    const f = [], d = /* @__PURE__ */ new Set(), p = new Set(a.classList), g = (y) => {
      if (y) for (const v of y) !d.has(v) && v.pseudo === r && (d.add(v), fp(v.steps[v.steps.length - 1].compound, a.tagName, p) && f.push(v));
    };
    for (const y of a.classList) g(this.index.get(`.${y}`));
    return g(this.index.get(a.tagName)), g(this.index.get("*")), this.candidateCache.set(s, f), f;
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
        if (c.has(p) || !p.steps[p.steps.length - 1].compound.attrs.every((y) => r(y.name))) continue;
        c.add(p);
        const g = p.reads ??= hc(p.steps);
        s.anc ||= g.anc, s.pos ||= g.pos, s.nth ||= g.nth, s.ancPos ||= g.ancPos, s.has ||= g.has, s.focusWithin ||= g.focusWithin;
      }
    };
    for (const d of a.classList) f(this.index.get(`.${d}`));
    return f(this.index.get(a.tagName)), f(this.index.get("*")), this.dependsCache.set(i, s), s;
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
function fp(n, a, r) {
  if (n.tag && n.tag !== "*" && n.tag !== a) return !1;
  for (const i of n.classes) if (!r.has(i)) return !1;
  for (const i of n.pseudos) {
    if (i.name === "has") return !0;
    if (i.name === "root" && a !== "html" || (i.name === "where" || i.name === "is") && i.list.every((s) => s.length === 1 && !fp(s[0].compound, a, r))) return !1;
  }
  return !0;
}
const Qb = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "nth-child"]);
function Xb(n) {
  const a = [];
  for (let r = n.length - 1; r > 0 && !(n[r].combinator !== " " && n[r].combinator !== ">"); r--)
    a.push(...n[r - 1].compound.classes);
  return a;
}
function mp(n) {
  const a = n.parentElement;
  if (!a) return Zb;
  const r = mp(a), i = n.aboveCache;
  if (i && i.parent === a && i.name === a.className && i.base === r) return i.set;
  const s = a.classSet, c = s.size === 0 ? r : /* @__PURE__ */ new Set([...r, ...s]);
  return n.aboveCache = { parent: a, name: a.className, base: r, set: c }, c;
}
const Zb = /* @__PURE__ */ new Set();
function Jb(n) {
  if (n.length !== 1) return !1;
  const { compound: a } = n[0];
  return !a.id && !a.attrs.length && a.pseudos.every((r) => ns.has(r.name) && r.name !== "focus-within");
}
function pp(n, a) {
  for (const { compound: r } of n) {
    for (const i of r.attrs) a.add(i.name);
    for (const i of r.pseudos) for (const s of i.list ?? []) pp(s, a);
  }
}
function hc(n, a = !0, r = { anc: !1, pos: !1, nth: !1, ancPos: !1, has: !1, focusWithin: !1 }) {
  return n.forEach((i, s) => {
    const c = a && s === n.length - 1;
    c || (r.anc = !0);
    for (const f of i.compound.pseudos)
      if (Qb.has(f.name) && (c ? r.pos = !0 : r.ancPos = !0, f.name === "nth-child" && c && (r.nth = !0)), f.name === "has" && (r.has = !0), f.name === "focus-within" && (r.focusWithin = !0), f.list && f.name !== "has") for (const d of f.list) hc(d, c, r);
  }), r;
}
const Wb = /* @__PURE__ */ new Set(["opacity", "z-index", "flex-grow", "flex-shrink", "font-weight", "line-height", "flex", "order", "-webkit-line-clamp", "zoom"]);
function Ff(n) {
  if (!n || typeof n != "object") return [];
  const a = [];
  for (const [r, i] of Object.entries(n)) {
    if (i == null || i === "" || typeof i == "boolean") continue;
    const s = r.startsWith("--") ? r : r.replace(/[A-Z]/g, (f) => `-${f.toLowerCase()}`).replace(/^(webkit|moz|ms)-/, "-$1-"), c = typeof i == "number" && i !== 0 && !Wb.has(s) && !s.startsWith("--") ? `${i}px` : String(i);
    a.push([s, c]);
  }
  return a;
}
const $b = { className: "class", htmlFor: "for", tabIndex: "tabindex" };
function If(n) {
  if (n.tagName !== "svg") return [];
  const a = [];
  for (const r of ["width", "height"]) {
    const i = n.getAttribute(r);
    i !== null && a.push([r, /^[\d.]+$/.test(i) ? `${i}px` : i]);
  }
  return a;
}
const Fb = (n, a) => n.important - a.important || n.origin - a.origin || n.layer - a.layer || n.specificity[0] - a.specificity[0] || n.specificity[1] - a.specificity[1] || n.specificity[2] - a.specificity[2] || n.order - a.order;
class Ib {
  constructor(a, { theme: r, viewport: i }) {
    this.sheet = a, this.theme = r, this.viewport = i, this.parsed = /* @__PURE__ */ new Map(), this.computed = /* @__PURE__ */ new WeakMap(), this.rootComputed = /* @__PURE__ */ new Map(), this.media = /* @__PURE__ */ new Map(), this.ownMatches = /* @__PURE__ */ new Map(), this.pass = null, this.matched = /* @__PURE__ */ new Map(), this.signatures = /* @__PURE__ */ new Map(), this.nextSignature = 0;
  }
  mediaHolds(a) {
    if (!a.media) return !0;
    for (const r of a.media) {
      let i = this.media.get(r);
      if (i === void 0 && this.media.set(r, i = qb(r, this.viewport)), !i) return !1;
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
    const i = a.parentElement, s = this.sheet.depends(a), c = (b) => {
      let k = b.parentElement.kidsIn;
      return (!k || k.pass !== this.pass) && (b.parentElement.kidsIn = k = { pass: this.pass, list: b.parentElement.children }), `${k.list.indexOf(b)}/${k.list.length}.`;
    };
    let f = s.pos && i ? c(a) : "";
    if (s.ancPos) for (let b = i; b?.parentElement; b = b.parentElement) f += c(b);
    let d = "";
    for (const b in a.props ?? {}) {
      const k = $b[b] ?? b;
      if (!this.sheet.selectorAttrs.has(k)) continue;
      const C = a.getAttribute(k);
      C !== null && (d += `${k}=${C}`);
    }
    a.tagName === "details" && !("open" in (a.props ?? {})) && this.sheet.selectorAttrs.has("open") && a.getAttribute("open") !== null && (d += "open=");
    const p = a.state, g = a.props ?? {}, y = `${this.signature(i)}\0${a.tagName} ${a.className}#${a.getAttribute?.("id") ?? ""}[${d}]${+!!p?.hover}${+!!p?.focus}${+!!p?.active}${+!!p?.pointerFocus}${+!!g.disabled}${+!!g.checked}${+!!a.isDocumentRoot}@${f}`;
    let v = this.signatures.get(y);
    return v === void 0 && this.signatures.set(y, v = this.nextSignature++), a.signatureIn = { pass: this.pass, id: v }, v;
  }
  /** Everything of `element` its own style is computed from, its parent's style aside (`signature`, presentational
   * attributes, inline style, `hidden`): elements with equal keys under one parent style compute alike. */
  partKey(a) {
    const r = If(a), i = Ff(a.inlineStyle ?? a.props?.style);
    return `${this.signature(a)}|${r.length ? JSON.stringify(r) : ""}|${i.length ? JSON.stringify(i) : ""}|${+!!a.hidden}`;
  }
  /** `matching` without the memo; with `live` true only the rules that read descendants or focus, false the others. */
  match(a, r, i = null, s = null, c = null) {
    const d = { state: (E, M, L) => {
      if (M === "disabled") return !!E.props?.disabled && ["button", "input", "select", "textarea", "fieldset"].includes(E.tagName);
      if (M === "enabled") return !E.props?.disabled && ["button", "input", "select", "textarea"].includes(E.tagName);
      if (M === "checked") return !!E.props?.checked;
      if (r === "*") return !0;
      if (M === "focus-within") {
        const N = E.ownerDocument?.activeElement;
        return !!N && N !== E.ownerDocument.body && typeof E.contains == "function" && E.contains(N);
      }
      return L ? r.has(M) : M === "focus-visible" ? !!E.state?.focus && !E.state?.pointerFocus : !!E.state?.[M];
    }, pseudo: i }, p = c === null ? this.sheet.candidates(a, i) : this.sheet.candidates(a, i, c), g = `${a.tagName} ${a.className}|${i ?? ""}|${c ?? ""}|${r === "*" ? "*" : [...r].sort().join(",")}`;
    let y = this.ownMatches.get(g);
    y || (y = new Set(p.filter((E) => E.own && this.mediaHolds(E) && rc(a, E.steps, d))), this.ownMatches.set(g, y));
    let v = null;
    const b = (E) => E.above.length ? (v ??= mp(a), E.above.every((M) => v.has(M))) : !0, k = s && r !== "*" ? s[i ?? ""] ??= /* @__PURE__ */ new Map() : null, C = (E) => this.mediaHolds(E) && b(E) && rc(a, E.steps, d);
    return p.filter((E) => {
      if (E.own) return y.has(E);
      if (!k || E.assumed) return C(E);
      let M = k.get(E);
      return M === void 0 && k.set(E, M = C(E)), M;
    });
  }
  /** `element`'s computed style, or with `pseudo` (`before`, `after`) that of its pseudo-element's box, whose parent
   * is the element (pass the element's own computed style as `parent`). */
  compute(a, r, i = /* @__PURE__ */ new Set(), s = null, c = null) {
    const f = this.matching(a, i, s, c), d = s ? [] : If(a), p = s ? [] : Ff(a.inlineStyle ?? a.props?.style);
    let g = this.rootComputed;
    r && (g = this.computed.get(r.values), g || this.computed.set(r.values, g = /* @__PURE__ */ new Map()));
    const y = `${f.map((b) => b.order).join(",")}|${d.length ? JSON.stringify(d) : ""}|${p.length ? JSON.stringify(p) : ""}`;
    let v = g.get(y);
    return v || g.set(y, v = this.cascade(f, d, p, r)), { ...v, rules: f, element: a, shared: v };
  }
  /** The computed style from the matched `rules`, presentational `attrs`, `inline` declarations and the parent's. */
  cascade(a, r, i, s) {
    const c = [];
    for (const w of a)
      for (const [h, x, z] of w.decls) c.push({ prop: h, value: x, important: z ? 1 : 0, origin: w.origin === 0 ? 0 : 2, layer: w.layer, specificity: w.specificity, order: w.order, source: w.source });
    for (const [w, h] of r) c.push({ prop: w, value: h, important: 0, origin: 1, layer: 0, specificity: [0, 0, 0], order: 0, source: `attr:${w}` });
    for (const [w, h] of i) c.push({ prop: w, value: h, important: 0, origin: 3, layer: 0, specificity: [1, 0, 0], order: 0, source: "style" });
    c.sort(Fb);
    const f = this.sheet.properties, d = Object.create(s?.customs ?? null), p = /* @__PURE__ */ new Map(), g = /* @__PURE__ */ new Map();
    for (const w of c) w.prop.startsWith("--") && g.set(w.prop, w.value);
    if (!s && this.theme) for (const w of cp) this.theme[w] && g.set(`--${w}`, `perchtoken(${w})`);
    const y = (w) => {
      if (p.has(w)) return p.get(w);
      const h = f[w];
      return h && !h.inherits ? h.initial ?? null : w in d ? d[w] : h?.initial ?? null;
    }, v = /* @__PURE__ */ new Set(), b = (w) => {
      if (!g.has(w)) return y(w);
      if (v.has(w)) return null;
      v.add(w);
      const h = fc(g.get(w), b);
      return v.delete(w), g.delete(w), p.set(w, h), (!f[w] || f[w].inherits) && (d[w] = h), h;
    };
    for (const w of [...g.keys()]) b(w);
    const k = /* @__PURE__ */ new Map();
    for (const w of c) {
      if (w.prop.startsWith("--")) continue;
      const h = fc(w.value, y);
      if (h === null) {
        for (const [x] of pc(w.prop, "unset")) k.set(x, { value: "unset", source: w.source, origin: w.origin });
        continue;
      }
      for (const [x, z] of pc(w.prop, h)) k.set(x, { value: z, source: w.source, origin: w.origin });
    }
    const C = {}, E = {}, M = /* @__PURE__ */ new Set(), L = /* @__PURE__ */ new Set(), N = s?.values, D = { fontSize: N?.["font-size"] ?? uc, viewport: this.viewport }, Q = (w, h) => {
      if (/currentcolor/i.test(h)) return this.parseValue(w, h, D, C, N);
      const x = `${w}\0${h}\0${D.fontSize}`;
      let z = this.parsed.get(x);
      return z === void 0 && this.parsed.set(x, z = this.parseValue(w, h, D, C, N)), z;
    }, J = k.size ? [...dc, ...[...k.keys()].filter((w) => !Rb.has(w))] : dc;
    for (const w of J) {
      const h = k.get(w);
      let x = h?.value;
      const z = Ob.has(w);
      if ((x === void 0 || x === "unset" || x === "revert" || x === "revert-layer") && (x = z ? "inherit" : "initial"), h && (E[w] = h.source, h.origin !== 0 && M.add(w)), x === "inherit" && N && w in N) {
        C[w] = N[w], L.add(w);
        continue;
      }
      (x === "inherit" || x === "initial") && (x = z ? dp[w] : up[w]), C[w] = Q(w, x), w === "font-size" && (D.fontSize = C["font-size"]);
    }
    for (const w of rr) {
      const h = C[`border-${w}-style`];
      (h === "none" || h === "hidden") && (C[`border-${w}-width`] = { px: 0 });
    }
    C["outline-style"] === "none" && (C["outline-width"] = { px: 0 });
    const I = N?.display;
    return (I === "flex" || I === "inline-flex" || I === "grid" || I === "inline-grid") && C.position !== "absolute" && C.position !== "fixed" && (C.display = Pf(C.display)), (C.position === "absolute" || C.position === "fixed") && (C.display = Pf(C.display)), { values: C, sources: E, own: M, inherited: L, customs: d };
  }
  parseValue(a, r, i, s, c) {
    const f = String(r).trim();
    switch (a) {
      case "font-size": {
        const d = f.toLowerCase(), p = { "xx-small": 9, "x-small": 10, small: 13, medium: 16, large: 18, "x-large": 24, "xx-large": 32 };
        if (p[d]) return p[d];
        if (d === "smaller") return i.fontSize / 1.2;
        if (d === "larger") return i.fontSize * 1.2;
        const g = da(d, { fontSize: i.fontSize, viewport: i.viewport });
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
        const d = Yi(f, (p) => this.themeHex(p));
        return d === "currentcolor" || !d ? c?.color ?? { rgba: [0, 0, 0, 1], token: null } : d;
      }
      case "background-color":
      case "border-top-color":
      case "border-right-color":
      case "border-bottom-color":
      case "border-left-color":
      case "outline-color": {
        const d = Yi(f, (p) => this.themeHex(p));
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
        return mc(f, i);
      default:
        return f.toLowerCase().startsWith("var(") ? f : /^[a-z-]+$/i.test(f) ? f.toLowerCase() : f;
    }
  }
}
function Pf(n) {
  return n === "inline" || n === "inline-block" || n === "contents" ? "block" : n === "inline-flex" ? "flex" : n === "inline-grid" ? "grid" : n;
}
const Vi = (n) => n && n.rgba ? { value: Hb(n.rgba), token: n.token ?? null } : null, Pb = { 9.28: 11, 9.92: 12, 10.4: 12, 10.88: 13, 11: 13, 11.2: 13, 11.52: 13, 12: 15, 12.5: 15, 13: 16, 14: 17, 16: 19 };
function tv(n, a) {
  const r = a?.(n);
  if (Number.isFinite(r)) return r;
  const i = Math.round(n * 100) / 100;
  return Pb[i] ?? Math.round(n * 1.2);
}
function sr(n, a) {
  const r = n["line-height"], i = n["font-size"];
  return r.normal ? tv(i, a) : r.factor !== void 0 ? r.factor * i : r.px;
}
const ev = (n) => ge(n, ",").map((a) => a.trim().replace(/^["']|["']$/g, "")).join(", ");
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
const nv = "perch-native-description/1", Ye = Symbol("display"), Ki = {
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
}, av = ["w", "h", "min_w", "min_h", "max_w", "max_h", "top", "right", "bottom", "left", "pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "gap_x", "gap_y", "border_t", "border_r", "border_b", "border_l", "rounded_tl", "rounded_tr", "rounded_br", "rounded_bl"];
for (const n of av) Ki[n] = /^(w|h|min_|max_|top|right|bottom|left)/.test(n) ? "auto" : 0;
Ki.rounded = 0;
const lv = /* @__PURE__ */ new Set([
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
]), rv = /(-apple-system|blinkmacsystemfont|system-ui|segoe ui|sans-serif|times)/i, iv = /(ui-monospace|sfmono|sf mono|menlo|monospace)/i, sv = /^\s*["']?(ui-monospace|sfmono-regular|sf mono)["']?\s*(,|$)/i, ov = (n) => sv.test(n ?? "") ? ".AppleSystemUIFontMonospaced" : iv.test(n) ? "Menlo" : /^\s*system-ui\s*$/i.test(n ?? "") ? ".AppleSystemUIFont" : rv.test(n) ? ".SystemUIFont" : ev(n).split(",")[0].trim(), hp = {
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
}, tm = Object.keys(hp), em = Object.fromEntries(Object.entries(hp).flatMap(([n, a], r) => a.map((i) => [i, 1 << r]))), nm = { pointerdown: "mouse_down", mousedown: "mouse_down", click: "click", keydown: "key_down", pointerup: "mouse_up", mouseup: "mouse_up" }, gr = (n) => {
  const a = n.props["data-testid"];
  if (a) return `${n.tagName}[data-testid="${a}"]`;
  if (n.props.id) return `${n.tagName}#${n.props.id}`;
  const r = n.classList.find((s) => !s.includes(":") && !s.includes("[")) ?? n.classList[0];
  if (r) return `${n.tagName}.${r}`;
  const i = n.parentElement;
  return i && i.tagName !== "body" ? `${gr(i)} > ${n.tagName}` : n.tagName;
};
class cv {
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
const Dn = (n) => {
  if (n != null) {
    if (typeof n == "string") return n === "auto" || n === "none" || n === "normal" ? "auto" : void 0;
    if ("px" in n) return Math.round(Math.min(Math.max(n.px, -9999), 9999) * 100) / 100;
    if ("pct" in n) return `${Math.round(n.pct * 1e3) / 1e3}%`;
  }
}, Wo = /^(text|search|url|email|tel|password|number)$/, uv = 162.13 / 12.8;
function dv(n, a) {
  const r = typeof n == "object" && /^min\((.*)\)$/.exec(String(n?.expr ?? "").trim());
  if (!r) return;
  const i = ge(r[1], ",").map((s) => da(s.trim(), { fontSize: a })).filter((s) => s && !s.pct && !s.num).map((s) => s.px);
  return i.length ? Math.min(...i) : void 0;
}
function fv(n, a) {
  if (typeof n != "object" || !n?.expr) return !1;
  const r = da(n.expr, { fontSize: a["font-size"] }), i = (a["margin-left"]?.px ?? NaN) + (a["margin-right"]?.px ?? NaN);
  return !!r && !r.num && r.pct === 100 && Math.abs(r.px + i) < 0.01;
}
function gp(n) {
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
function am(n, a, r, i = !1) {
  const s = n.values, c = gp(s);
  if (c?.length === 0) return;
  const f = s.transform && s.transform !== "none" ? "transform" : "translate", d = { fontSize: s["font-size"] }, p = (v, b) => {
    const k = da(v, d);
    if (!(!k || k.unitless && k.num))
      return k.pct ? typeof b == "number" ? k.px + k.pct / 100 * b : void 0 : k.px;
  }, g = c ? p(c[0], a.w) : void 0, y = c ? p(c[1], a.h) : void 0;
  if (g === void 0 || y === void 0) {
    const v = !i && c ? c.map((b) => da(b, d)) : null;
    if (v?.every((b) => b && !(b.unitless && b.num))) {
      a[bp] = v.map((b) => [b.px, b.pct ?? 0]);
      return;
    }
    r("unsupported", f, s[f], n.sources[f]);
    return;
  }
  if (i) {
    g && (a.left = g), y && (a.top = y);
    return;
  }
  g && (a.ml = (a.ml ?? 0) + g), y && (a.mt = (a.mt ?? 0) + y);
}
const bp = Symbol("perch.shift");
function mv(n, a, r) {
  const i = n.ownerDocument, s = i?.measure?.(n) ?? null;
  if (s) {
    const [[f, d], [p, g]] = r, y = f + d / 100 * s.width, v = p + g / 100 * s.height;
    y && (a.ml = (typeof a.ml == "number" ? a.ml : 0) + y), v && (a.mt = (typeof a.mt == "number" ? a.mt : 0) + v);
  }
  const c = s ? `${s.width}x${s.height}` : "";
  c === n.shiftSeen ? n.shiftTries = 0 : (n.shiftTries ?? 0) < np && i?.retries && (n.shiftSeen = c, n.shiftTries = (n.shiftTries ?? 0) + 1, i.retries.push(() => i.afterCommit?.()));
}
function Qi(n, a, r = null) {
  const i = n.values, s = {}, c = (D) => n.sources[D], f = (D) => n.sources[D] !== void 0, d = i.display;
  d === "none" ? s.display = "hidden" : d === "flex" || d === "inline-flex" ? s.display = "flex" : (d === "grid" || d === "inline-grid") && (s.display = "flex", s.flex_direction = "col", a("approximated", "display", d, c("display"), "one-column flex column"), i["grid-template-columns"] && i["grid-template-columns"] !== "none" && a("unsupported", "grid-template-columns", i["grid-template-columns"], c("grid-template-columns"))), n.element.hidden && (s.display = "hidden");
  const p = s.display === "flex";
  if (p && s.flex_direction !== "col") {
    const D = { row: "row", column: "col", "row-reverse": "row_reverse", "column-reverse": "col_reverse" }[i["flex-direction"]] ?? "row";
    s.flex_direction = D;
  }
  if (p) {
    (i["flex-wrap"] === "wrap" || i["flex-wrap"] === "wrap-reverse") && (s.flex_wrap = "wrap");
    const D = d === "grid" || d === "inline-grid", Q = { "flex-start": "start", start: "start", "self-start": "start", "flex-end": "end", end: "end", "self-end": "end", center: "center", baseline: "baseline", "first baseline": "baseline" }[i["align-items"]];
    Q && (s.items = Q);
    let J = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", "space-between": "between", "space-around": "around", "space-evenly": "evenly" }[i["justify-content"]];
    if (D) {
      const h = { center: "center", end: "end", "flex-end": "end", start: "start", "flex-start": "start" }[i["justify-items"]];
      h && (s.items = h), i["align-items"] === "center" && (J = "center");
    }
    J && (s.justify = J);
    const I = Dn(i["row-gap"]), w = Dn(i["column-gap"]);
    typeof I == "number" && I && (s.gap_y = I), typeof w == "number" && w && !D && (s.gap_x = w);
  }
  i["flex-grow"] && (s.flex_grow = i["flex-grow"]), i["flex-shrink"] !== 1 && (s.flex_shrink = i["flex-shrink"]);
  const g = Dn(i["flex-basis"]);
  g !== void 0 && g !== "auto" && (s.flex_basis = g);
  const y = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", baseline: "baseline", stretch: "stretch" }[i["align-self"]];
  y && (s.self = y);
  for (const [D, Q] of [["w", "width"], ["h", "height"], ["min_w", "min-width"], ["min_h", "min-height"], ["max_w", "max-width"], ["max_h", "max-height"]]) {
    const J = i[Q], I = Dn(J);
    if (I === void 0 && Q === "width" && fv(J, i)) {
      s.self = "stretch", a("approximated", Q, J.expr, c(Q), "stretched across its parent, inside its margins");
      continue;
    }
    const w = I === void 0 && /^max-/.test(Q) ? dv(J, i["font-size"]) : void 0;
    if (w !== void 0) {
      s[D] = w, a("approximated", Q, J.expr, c(Q), "the fixed bound of min()");
      continue;
    }
    if (I === void 0) {
      typeof J == "object" && J.expr ? a("unsupported", Q, J.expr, c(Q), "no calc() in the engine") : typeof J == "string" && !["auto", "none"].includes(J) && a("unsupported", Q, J, c(Q));
      continue;
    }
    I !== "auto" && (s[D] = I);
  }
  const v = ["top", "right", "bottom", "left"];
  for (const D of v) {
    const Q = D[0];
    for (const [J, I] of [["p", "padding"], ["m", "margin"]]) {
      const w = i[`${I}-${D}`], h = Dn(w);
      if (h === void 0) {
        w?.expr && a("unsupported", `${I}-${D}`, w.expr, c(`${I}-${D}`), "no calc() in the engine");
        continue;
      }
      h !== 0 && (s[`${J}${Q}`] = h);
    }
  }
  const b = i.position;
  if (b === "absolute" || b === "fixed") {
    s.position = "absolute", b === "fixed" && a("approximated", "position", "fixed", c("position"), "absolute in the overlay layer");
    for (const D of v) {
      const Q = Dn(i[D]);
      Q !== void 0 && Q !== "auto" && (s[D] = Q);
    }
    if (b === "fixed" && r && s.w === void 0 && s.right === void 0 && typeof s.left == "number") {
      const D = r.width - s.left - (typeof s.ml == "number" ? s.ml : 0) - (typeof s.mr == "number" ? s.mr : 0);
      s.max_w = typeof s.max_w == "number" ? Math.min(s.max_w, D) : D;
    }
    am(n, s, a);
  } else b === "sticky" ? a("unsupported", "position", "sticky", c("position")) : gp(i)?.length !== 0 && (s.position = "relative", am(n, s, a, !0));
  i["z-index"] !== "auto" && f("z-index") && a("unsupported", "z-index", i["z-index"], c("z-index"), "paint order is tree order");
  for (const [D, Q] of [["overflow_x", "overflow-x"], ["overflow_y", "overflow-y"]]) {
    const J = i[Q];
    J === "hidden" || J === "clip" ? s[D] = "hidden" : (J === "auto" || J === "scroll") && (s[D] = "scroll");
  }
  (i.visibility === "hidden" || i.visibility === "collapse") && (s.visibility = "invisible");
  const k = i["background-color"];
  k?.unreadable ? a("unsupported", "background-color", k.unreadable, c("background-color")) : k?.rgba && k.rgba[3] > 0 && (s.bg = Vi(k)), i["background-image"] && i["background-image"] !== "none" && a("unsupported", "background-image", i["background-image"], c("background-image"));
  const C = v.map((D) => Dn(i[`border-${D}-width`]) || 0), E = [];
  v.forEach((D, Q) => {
    if (!C[Q]) return;
    s[`border_${D[0]}`] = C[Q];
    const J = i[`border-${D}-style`];
    J !== "solid" && a("approximated", `border-${D}-style`, J, c(`border-${D}-style`), "drawn solid");
    const I = Vi(i[`border-${D}-color`]);
    I && E.push(I);
  }), E.length && (s.border_color = E[0], E.some((D) => D.value !== E[0].value) && a("approximated", "border-color", E.map((D) => D.value).join(" "), c("border-top-color"), "one border colour"));
  const M = (D) => {
    const Q = Dn(i[`border-${D}-radius`]) || 0;
    if (typeof Q != "string") return Q;
    const J = parseFloat(Q) / 100, I = [s.w, s.h].filter((w) => typeof w == "number");
    return Q === "auto" || !(J > 0) ? 0 : I.length ? Math.round(Math.min(J, 0.5) * Math.min(...I) * 100) / 100 : 9999;
  }, L = ["top-left", "top-right", "bottom-right", "bottom-left"].map(M);
  L.every((D) => D === L[0]) ? L[0] && (s.rounded = L[0]) : ["tl", "tr", "br", "bl"].forEach((D, Q) => {
    L[Q] && (s[`rounded_${D}`] = L[Q]);
  }), i.opacity !== 1 && (s.opacity = Math.round(i.opacity * 1e3) / 1e3);
  const N = i["box-shadow"];
  if (N && N !== "none" && ge(N, ",").some((D) => !/^0(px)?\s+0(px)?\s+(0(px)?\s+)?(0(px)?\s+)?(#0000|transparent|rgba?\(0,\s*0,\s*0,\s*0\))/.test(D.trim())) && (s.shadow = "lg", a("approximated", "box-shadow", N, c("box-shadow"), "the engine's large shadow preset")), i.cursor && i.cursor !== "auto" && !n.inherited.has("cursor")) {
    const D = { pointer: "pointer", default: "default", text: "text", move: "move", "not-allowed": "not_allowed", grab: "move", grabbing: "move" }[i.cursor];
    D ? s.cursor = D : a("unsupported", "cursor", i.cursor, c("cursor"));
  }
  return i["text-overflow"] === "ellipsis" && (s.text_ellipsis = !0), i["text-decoration-line"] === "underline" ? s.underline = !0 : i["text-decoration-line"] && i["text-decoration-line"] !== "none" && a("unsupported", "text-decoration-line", i["text-decoration-line"], c("text-decoration-line")), s;
}
const pv = { "tabular-nums": "tnum", "proportional-nums": "pnum", "lining-nums": "lnum", "oldstyle-nums": "onum", "slashed-zero": "zero", "diagonal-fractions": "frac", "stacked-fractions": "afrc", ordinal: "ordn" };
function vp(n) {
  if (!n || n === "normal") return "";
  const a = String(n).trim().split(/\s+/).map((r) => pv[r]);
  return a.every(Boolean) ? a.join(",") : null;
}
function Xi(n, a) {
  const r = n.values, i = r["line-height"];
  return {
    text_color: Vi(r.color),
    text_size: Math.round(r["font-size"] * 1e3) / 1e3,
    font_features: vp(r["font-variant-numeric"]) ?? "",
    font_weight: r["font-weight"],
    line_height: i.factor !== void 0 ? { factor: i.factor } : { px: Math.round(sr(r, a) * 1e3) / 1e3 },
    font_family: ov(r["font-family"]),
    italic: r["font-style"] === "italic" || r["font-style"] === "oblique",
    whitespace: r["white-space"] === "nowrap" || r["white-space"] === "pre" ? "nowrap" : "normal",
    text_align: { center: "center", right: "right", end: "right" }[r["text-align"]] ?? "left"
  };
}
const lm = (n, a) => n.factor !== void 0 ? n.factor * a : n.px, qc = (n, a) => JSON.stringify(n) === JSON.stringify(a);
function Zi(n, a, r) {
  const i = {}, s = (d, p) => p.some((g) => !n.inherited.has(g));
  for (const [d, p] of [["text_color", ["color"]], ["text_size", ["font-size"]], ["font_weight", ["font-weight"]], ["font_family", ["font-family"]], ["italic", ["font-style"]], ["whitespace", ["white-space"]], ["text_align", ["text-align"]], ["font_features", ["font-variant-numeric"]]])
    (s(d, p) || !qc(a[d], r[d])) && (i[d] = a[d]);
  const c = lm(a.line_height, a.text_size), f = r.line_height ? lm(r.line_height, a.text_size) : NaN;
  return (s("line_height", ["line-height"]) || !(Math.abs(c - f) <= 1e-3)) && (i.line_height = a.line_height), i;
}
const hv = (n, a) => ({ ...n, ...a });
function Ji(n, a) {
  const r = {};
  for (const [i, s] of Object.entries(n))
    s && typeof s == "object" && "value" in s ? (r[i] = s.value, s.token && (a[i] = s.token)) : i === "line_height" ? r[i] = s.factor !== void 0 ? Math.round(s.factor * 1e3) / 1e3 : `${s.px}px` : i === "italic" ? s && (r.italic = !0) : r[i] = s;
  return r.italic === !1 && delete r.italic, r;
}
function yp(n, a) {
  const r = {};
  for (const i of /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)])) {
    const s = n[i], c = a[i];
    qc(s, c) || (r[i] = c === void 0 ? i in Ki ? Ki[i] : null : c);
  }
  return r;
}
function rm(n, a) {
  const r = n.values;
  for (const [i, s] of Object.entries(n.sources)) {
    if (i.startsWith("--") || lv.has(i) || s.startsWith("ua:")) continue;
    const c = r[i];
    switch (i) {
      case "letter-spacing":
        c !== "normal" && c?.px !== 0 && a("approximated", i, c?.px !== void 0 ? `${Math.round(c.px * 1e3) / 1e3}px` : c, s, c?.px < 0 ? "the run's box is as wide as with the spacing (the glyphs reach past it; where the element clips, the run is drawn smaller to fit)" : "the run is as wide as with the spacing (room after it), the letters are not spread");
        break;
      case "font-variant-numeric":
        c !== "normal" && vp(c) === null && a("unsupported", i, c, s);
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
        r["outline-style"] !== "none" && i === "outline-style" && a("unsupported", "outline", `${Dn(r["outline-width"])}px ${r["outline-style"]} ${Vi(r["outline-color"])?.value ?? ""}`.trim(), s, "no outline in the engine (no focus ring)");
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
        c && c !== "none" && c !== "auto" && c !== "normal" && c !== "initial" && a("unsupported", i, c, s);
        break;
    }
  }
}
function gv(n, a, r, i) {
  const s = i.cascade.sheet.depends(n), c = n.ownerDocument?.activeElement, f = !!c && c !== n.ownerDocument.body;
  if (s.has || s.focusWithin && f || !i.cascade.pass) {
    const b = sm(n, a, r, i), k = im(n);
    return b.meta = k.meta, k.events.length && (b.extra.events = k.events), b;
  }
  const d = i.cascade.parts ??= /* @__PURE__ */ new Map(), p = `${i.cascade.partKey(n)}|${a ? or(a.values) : ""}|${r ? or(r) : ""}`;
  let g = d.get(p);
  g || (d.size > 2e4 && d.clear(), g = sm(n, a, r, i), g.computed = { ...g.computed, element: { hidden: !!n.hidden } }, d.set(p, g));
  const y = { ...g.extra };
  y.group && (y.group = Wi(n)), y.group_hover && (y.group_hover = y.group_hover.map((b, k) => {
    let C = n;
    for (let E = 0; E < g.groupsUp[k]; E++) C = C.parentNode;
    return { ...b, group: Wi(C) };
  }));
  const v = im(n);
  return v.events.length && (y.events = v.events), {
    ...g,
    extra: y,
    meta: v.meta,
    reports: g.reports.length ? g.reports.map(([b, k, C, E, , M]) => [b, k, C, E, gr(n), M]) : g.reports
  };
}
function im(n) {
  const a = n.props, r = {};
  let i = 0;
  for (const c in a) {
    const f = a[c];
    if (typeof f == "function") {
      i |= em[c] ?? 0;
      continue;
    }
    if (_p.has(c) || f === void 0 || f === null || typeof f == "object") continue;
    const d = c.startsWith("aria-") || c.startsWith("data-");
    if (f === !1 && !d) continue;
    const p = c === "htmlFor" ? "for" : c === "tabIndex" ? "tabindex" : c;
    r[p] = typeof f == "boolean" ? d ? String(f) : "" : String(f);
  }
  const s = [];
  if (i) for (let c = 0; c < tm.length; c++) i & 1 << c && s.push(tm[c]);
  return !(i & em.onClick) && (cc(n) || n.tagName === "summary" && n.parentElement?.tagName === "details") && s.push("click"), { meta: { tag: n.tagName, get classes() {
    return n.classList;
  }, attrs: r }, events: s };
}
function sm(n, a, r, i) {
  const s = gr(n), c = {}, f = i.cascade.compute(n, a, /* @__PURE__ */ new Set(), null, c), d = i.cascade.matching(n, "*").filter((N) => N.states.subject.size), p = [];
  for (const [N, D] of bv)
    d.some((Q) => D.some((J) => Q.states.subject.has(J))) && p.push([N, i.cascade.compute(n, a, new Set(D), null, c)]);
  const g = `${or(f.shared)}|${or(r)}|${+!!f.element.hidden}|${p.map(([N, D]) => `${N}${or(D.shared)}`).join(",")}`;
  let y = (i.cascade.styled ??= /* @__PURE__ */ new Map()).get(g);
  y || i.cascade.styled.set(g, y = yv(f, p, r, i));
  const { style: v, tokens: b, shift: k, childText: C } = y, E = y.reports.map(([N, D, Q, J, I]) => [N, D, Q, J, s, I]), M = { ...y.extra }, L = [];
  if (i.cascade.sheet.tracks(n, "hover") && (M.group = Wi(n), M.track_hover = !0), i.cascade.sheet.readsAncestor(n, "hover"))
    for (let N = n.parentNode, D = 1; N?.state; N = N.parentNode, D++) {
      if (!i.cascade.sheet.tracks(N, "hover")) continue;
      const Q = N.state.hover;
      N.state.hover = !0;
      let J;
      const I = i.cascade.pass;
      i.cascade.pass = null;
      try {
        J = i.cascade.compute(n, a);
      } finally {
        N.state.hover = Q, i.cascade.pass = I;
      }
      const w = {}, h = Ji({ ...Qi(J, () => {
      }), ...Zi(J, Xi(J, i.measure), r) }, w), x = yp(v, h);
      if (!Object.keys(x).length) continue;
      const z = Object.fromEntries(Object.entries(w).filter(([S]) => S in x));
      (M.group_hover ??= []).push({ group: Wi(N), style: x, ...Object.keys(z).length ? { tokens: z } : {} }), L.push(D);
    }
  if (/tabular/.test(String(f.values["font-variant-numeric"] ?? "")) && (M.tabular = !0), /^(anywhere|break-word)$/.test(String(f.values["overflow-wrap"] ?? "")) && (M.break_anywhere = !0), y.scrolls) {
    const N = Number.parseFloat(f.customs?.["--scrollbar-size"] ?? "");
    N > 0 && (M.scrollbar = N);
  }
  return f.values["pointer-events"] !== "none" && a?.values["pointer-events"] === "none" && (M.blocks_pointer = !0), f.values["pointer-events"] === "none" && (M.pointer_none = !0), { computed: f, style: v, tokens: b, extra: M, reports: E, childText: C, shift: k, groupsUp: L };
}
const bv = [["hover", ["hover"]], ["focus", ["focus", "focus-visible"]], ["active", ["active", "hover"]]], om = /* @__PURE__ */ new WeakMap();
let vv = 0;
function or(n) {
  let a = om.get(n);
  return a === void 0 && om.set(n, a = ++vv), a;
}
function yv(n, a, r, i) {
  const s = [], c = (b, k, C, E, M) => s.push([b, k, C, E ?? "(user agent)", M]), f = {}, d = Qi(n, c, i.viewport);
  rm(n, c);
  const p = Xi(n, i.measure), g = Zi(n, p, r), y = Ji({ ...d, ...g }, f), v = {};
  for (const [b, k] of a) {
    const C = {}, E = Ji({ ...Qi(k, () => {
    }), ...Zi(k, Xi(k, i.measure), r) }, C);
    b === "focus" && rm(k, c);
    const M = yp(y, E);
    if (Object.keys(M).length) {
      v[b] = M;
      const L = Object.fromEntries(Object.entries(C).filter(([N]) => N in M));
      Object.keys(L).length && (v[`${b}_tokens`] = L);
    }
  }
  return { style: y, tokens: f, shift: d[bp], childText: hv(r, g), extra: v, scrolls: d.overflow_y === "scroll", reports: s };
}
function xv(n, a, r, i) {
  const s = { before: null, after: null };
  for (const c of ["before", "after"]) {
    if (!i.cascade.matching(n, /* @__PURE__ */ new Set(), c).length) continue;
    const f = i.cascade.compute(n, a, /* @__PURE__ */ new Set(), c), d = String(f.values.content ?? "none").trim();
    if (d === "none" || d === "normal") continue;
    const p = /^(["'])(.*)\1$/.exec(d)?.[2] ?? "", g = (C, E, M, L, N) => i.add(C, E, M, L ?? "(user agent)", `${gr(n)}::${c}`, N), y = {}, v = Qi(f, g, i.viewport), k = { kind: "div", style: Ji({ ...v, ...Zi(f, Xi(f, i.measure), r) }, y), tokens: y, children: p ? [{ kind: "text", text: p }] : [] };
    Object.defineProperty(k, Ye, { value: f.values.display }), s[c] = k;
  }
  return s;
}
function wv(n, a, r) {
  if (!r.cascade.matching(n, /* @__PURE__ */ new Set(), "before").length) return null;
  const i = r.cascade.compute(n, a, /* @__PURE__ */ new Set(), "before").values;
  if (["none", "normal", void 0].includes(String(i.content).trim())) return null;
  const s = (M) => i[M]?.px ?? 0, c = /^rotate\((-?[\d.]+)deg\)$/.exec(String(i.transform ?? "").trim()), f = s("width"), d = s("border-right-width");
  if (!c || !f || !d || d !== s("border-bottom-width") || s("border-top-width") || s("border-left-width")) return null;
  const p = f / 2, g = p - d / 2, y = Number(c[1]) * Math.PI / 180, v = [[g, -g], [g, g], [-g, g]].map(([M, L]) => [M * Math.cos(y) - L * Math.sin(y), M * Math.sin(y) + L * Math.cos(y)]), b = p * Math.SQRT2 + d, k = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-b} ${-b} ${2 * b} ${2 * b}" fill="none" stroke="currentColor" stroke-width="${d}" stroke-linejoin="miter"><polyline points="${v.map(([M, L]) => `${+M.toFixed(3)},${+L.toFixed(3)}`).join(" ")}"/></svg>`, C = b - p, E = { kind: "svg", markup: k, tokens: {}, meta: { tag: "::before", classes: [], attrs: {} }, style: { w: 2 * b, h: 2 * b, ml: -C, mr: -C, flex_shrink: 0 } };
  return Object.defineProperty(E, Ye, { value: "block" }), E;
}
const Wi = (n) => `~g${n.id}`, _v = ["pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "border_t", "border_r", "border_b", "border_l", "bg"];
function kv(n) {
  return n.kind === "div" && n[Ye] === "inline" && !n.events?.length && !n.meta?.attrs?.["data-testid"] && !_v.some((a) => n.style?.[a]) && n.children?.every((a) => a.kind === "text");
}
function ki(n, a) {
  const r = n[a], i = { ...r, style: { ...r.style } };
  return Object.defineProperty(i, Ye, { value: r[Ye] }), n[a] = i, i;
}
function Sv(n) {
  const a = [];
  for (let r = n.parentElement; r?.parentElement; r = r.parentElement) {
    const i = r.parentElement.children;
    a.push(`${+(i[0] === r)}${+(i[i.length - 1] === r)}`);
  }
  return a.join("");
}
function xp(n, a, r, i, s = 0, c = !0, f = !0, d = 0) {
  const p = i.cascade.sheet.depends(n), g = p.pos ? `${+c}${+f}${p.nth ? `:${d}` : ""}` : "", y = p.ancPos ? Sv(n) : "";
  let v = i.cache.get(n);
  const b = v && v.version === n.version && v.parentValues === a?.values && v.inheritedText === r && v.pos === g && v.ancPos === y && (!p.anc || s <= v.at);
  if (b && v.node && v.stamp === n.stamp && !v.volatile && (!v.subAnc || s <= v.subAt)) {
    for (const M of v.log) i.add(...M);
    return v.node;
  }
  if (!b) {
    const M = gv(n, a, r, i);
    v && qc(v.part.childText, M.childText) && (M.childText = v.part.childText), v = { version: n.version, parentValues: a?.values, inheritedText: r, pos: g, ancPos: y, at: i.now, part: M }, i.cache.set(n, v);
  }
  const k = i.log.length, C = { volatile: !!v.part.shift || p.ancPos, subAnc: p.anc }, E = Ev(n, v, i, Math.max(s, n.attrStamp), C);
  return Object.assign(v, { node: E, stamp: n.stamp, subAt: i.now, log: i.log.slice(k), volatile: C.volatile, subAnc: C.subAnc }), E;
}
function Ev(n, a, r, i, s) {
  const { computed: c, tokens: f, extra: d, reports: p, childText: g } = a.part;
  for (const S of p) r.add(...S);
  const y = (S, A, H, F, $) => r.add(S, A, H, F, gr(n), $), v = { ...a.part.style };
  a.part.shift && mv(n, v, a.part.shift);
  const b = { kind: "div", id: n.id, style: v, tokens: f, meta: a.part.meta, ...d };
  Object.defineProperty(b, Ye, { value: c.values.display }), n.measured && n.ownerDocument?.measureKey && (b.measure = n.ownerDocument.measureKey(n));
  const k = n.tagName;
  if (n.props["data-perch-engine"] != null)
    return b.kind = "engine", b.engine = String(n.props["data-perch-engine"]), b.key = String(n.props["data-perch-key"] ?? ""), b;
  if (k === "svg")
    return b.kind = n.props["data-perch-image"] ? "image" : "svg", b.markup = Cv(n), b;
  if (k === "input" || k === "textarea" || k === "select") {
    b.kind = "input", b.input_type = k === "input" ? String(n.props.type ?? "text") : k;
    for (const H of ["placeholder", "checked", "disabled"]) n.props[H] !== void 0 && (b[H] = n.props[H]);
    if (/^(checkbox|radio)$/.test(b.input_type) && (b.checked = n.checked), k !== "select" && (b.value = n.value), v.cursor === void 0 && !n.props.disabled && (k === "textarea" || Wo.test(b.input_type)) && (v.cursor = "text"), n.state.focus && (k === "textarea" || Wo.test(b.input_type)) && !n.props.disabled && !n.props.readOnly && (b.caret = !0), k === "input" && Wo.test(b.input_type) && (b.field_w = uv * c.values["font-size"]), k === "textarea" && v.h === void 0) {
      const H = c.values, F = (R) => R && typeof R == "object" && "px" in R ? R.px : 0, $ = (R) => H[`border-${R}-style`] === "none" ? 0 : F(H[`border-${R}-width`]), T = Number(n.props.rows) > 0 ? Math.floor(Number(n.props.rows)) : 2;
      v.h = T * sr(H, r.measure) + F(H["padding-top"]) + F(H["padding-bottom"]) + $("top") + $("bottom");
    }
    const { before: S, after: A } = xv(n, c, g, r);
    return S || A ? b.children = [S, A].filter(Boolean) : b.checked && /^(checkbox|radio)$/.test(b.input_type) && (b.children = [{ kind: "div", style: { w: 12, text_size: 10, font_weight: 700, text_align: "center", line_height: "12px" }, tokens: {}, children: [{ kind: "text", text: "✓" }] }]), b;
  }
  if (k === "img") {
    b.kind = "image", b.src = n.props.src ?? null;
    for (const [S, A] of [["width", "w"], ["height", "h"]]) {
      const H = Number(n.props[S]);
      v[A] === void 0 && n.props[S] != null && Number.isFinite(H) && (v[A] = H);
    }
    return b;
  }
  const C = c.values["text-transform"], E = [];
  let M = !1, L = !1;
  const N = n.childNodes.reduce((S, A) => S + (A instanceof le ? 1 : 0), 0);
  let D = 0;
  const Q = k === "details" && !n.open ? n.children.find((S) => S.tagName === "summary") ?? null : void 0;
  for (const S of n.childNodes) {
    if (Q !== void 0 && S !== Q) continue;
    if (S instanceof es) {
      if (S.hidden || S.data === "") continue;
      M = !0;
      const $ = E[E.length - 1];
      if ($?.kind === "text")
        $.source = ($.source ?? $.text) + S.data, $.text = um($.source, C), $.text === $.source && delete $.source;
      else {
        const T = um(S.data, C);
        E.push(T === S.data ? { kind: "text", text: T } : { kind: "text", text: T, source: S.data });
      }
      continue;
    }
    if (!(S instanceof le)) continue;
    const A = xp(S, c, g, r, i, D === 0, D === N - 1, D);
    D++;
    const H = r.cache.get(S);
    s.volatile ||= H.volatile, s.subAnc ||= H.subAnc;
    const F = A[Ye];
    F === "inline" || F === "inline-block" || F === "inline-flex" ? M = !0 : F !== "none" && (L = !0), E.push(A);
  }
  if (k === "summary" && c.values.display === "list-item" && !/\bnone\b/.test(String(c.values["list-style-type"] ?? c.values["list-style"] ?? ""))) {
    const S = c.values["font-size"], A = { kind: "div", style: { w: Math.round((mr * S * 2 / 3 + 1) / 2 * 100) / 100 + 9, flex_shrink: 0, text_size: S * 0.6 }, tokens: {}, children: [{ kind: "text", text: n.parentElement?.open ? "▼" : "▶" }] };
    Object.defineProperty(A, Ye, { value: "inline-block" }), E.unshift(A), M = !0;
  }
  if (k === "summary") {
    const S = wv(n, c, r);
    S && E.unshift(S);
  }
  if (/(^|\s)inline-flex(\s|$)/.test(String(n.props?.className ?? "")) && v.w === void 0) {
    for (let S = 0; S < E.length; S++)
      if (E[S].style?.flex_grow && E[S].style.min_w === 0 && E[S].style.overflow_x === "hidden") {
        const A = ki(E, S);
        delete A.style.flex_grow, delete A.style.flex_basis;
      }
  }
  const J = v.whitespace === "nowrap" || v.flex_shrink === 0, I = (S) => kv(S) && !(J && S.style?.text_color !== void 0);
  if (!v.display && M && E.some((S) => S.kind !== "text") && E.every((S) => S.kind === "text" || I(S))) {
    const S = E.map((A) => A.kind === "text" ? A.text : A.children.map((H) => H.text).join("")).join("");
    y("approximated", "display", "inline text elements in a line of text", "(inline formatting)", "their text joined to the line, in its font"), E.splice(0, E.length, { kind: "text", text: S });
  }
  const w = E.some((S) => S.kind !== "text");
  let h = E.length === 1 && E[0].kind !== "text" && /^inline-(block|flex)$/.test(E[0][Ye]) ? E[0] : null;
  if (!v.display && h) {
    h = ki(E, 0);
    const S = r.cache.get(n.childNodes.find((H) => H.id === h.id))?.part.computed, A = S ? cr(c.values, r.measure) - cm(S.values, r.measure, h) : 0;
    v.display = "flex", v.flex_direction = "col", v.items = "start", A > 0 && (h.style.mt = Math.round(((h.style.mt ?? 0) + A) * 100) / 100), y("approximated", "display", `${c.values.display} holding one ${h[Ye]} box`, "(inline formatting)", "a column, the box lowered to the line's baseline");
  } else if (!v.display && E.length === 1 && (E[0].kind === "svg" || E[0].kind === "image") && E[0][Ye] === "inline" && typeof E[0].style.h == "number") {
    const S = ki(E, 0), A = cr(c.values, r.measure), H = sr(c.values, r.measure) - A, F = ($) => Math.round($ * 100) / 100;
    v.display = "flex", v.flex_direction = "col", v.items = "start", A > S.style.h && (S.style.mt = F((S.style.mt ?? 0) + A - S.style.h)), H > 0 && (S.style.mb = F((S.style.mb ?? 0) + H)), y("approximated", "display", `${c.values.display} holding one inline image`, "(inline formatting)", "a column, the image on the line's baseline");
  } else if (!v.display && M && w) {
    if (v.display = "flex", v.flex_direction = L ? "col" : "row", !L) v.items = "baseline";
    else {
      const S = (A) => E[A] && (E[A].kind === "text" || !/^(block|flex|grid|table|list-item)$/.test(E[A][Ye] ?? "block"));
      for (let A = 0; A < E.length; A++) {
        if (E[A].kind === "text" || !/^inline-(block|flex)$/.test(E[A][Ye])) continue;
        const H = ki(E, A);
        if (H.style.self ??= "start", S(A - 1) || S(A + 1)) continue;
        const F = r.cache.get(n.childNodes.find((T) => T.id === H.id))?.part.computed, $ = F ? cr(c.values, r.measure) - cm(F.values, r.measure, H) : 0;
        $ > 0 && (H.style.mt = Math.round(((H.style.mt ?? 0) + $) * 100) / 100);
      }
    }
    y("approximated", "display", `${c.values.display} with inline content`, "(inline formatting)", L ? "a column of its children" : "a row on the text baseline");
  }
  const x = c.values["letter-spacing"]?.px, z = c.values["overflow-x"] !== "visible";
  if (x)
    for (let S = 0; S < E.length; S++) {
      const A = E[S];
      if (A.kind !== "text") continue;
      const H = Math.round(x * [...A.text].length * 1e3) / 1e3;
      if (x > 0 || !z) {
        E[S] = { kind: "div", style: { pr: H }, tokens: {}, children: [A] };
        continue;
      }
      const F = c.values["font-size"], $ = Math.max(0.8, 1 + x / (0.55 * F)), T = Math.round(sr(c.values, r.measure) * 1e3) / 1e3;
      E[S] = { kind: "div", style: { text_size: Math.round(F * $ * 1e3) / 1e3, line_height: `${T}px` }, tokens: {}, children: [A] };
    }
  return b.children = E, b;
}
function Nv(n, a) {
  if (!a) return null;
  let i = (a.self ? n : a.closest ? tp(n, a.closest) : a.find ? fr(n, a.find)[0] : null)?.getAttribute(a.attr) ?? null;
  return i && a.strip && i.startsWith(a.strip) && (i = i.slice(a.strip.length)), i;
}
function zv(n, a, r) {
  const i = a.map((f) => [f, ts(f.selector)]), s = /* @__PURE__ */ new Map(), c = (f) => {
    for (const d of f.children) {
      const p = r.get(d.id);
      if (p)
        for (const [g, y] of i) {
          const v = g.textRange ? "range_name" : "name";
          if (g.textRange && p[v] != null || !y.some((E) => rc(d, E))) continue;
          const b = Nv(d, g.key), k = b == null ? s.get(g.name) ?? 0 : 0;
          b == null && s.set(g.name, k + 1);
          const C = b != null ? `${g.name}:${b}` : k ? `${g.name}@${k}` : g.name;
          p[v] == null ? p[v] = C : (p.also ??= []).push(C);
        }
      c(d);
    }
  };
  c(n.documentElement);
}
const mr = 0.9521, wp = 0.2256, cr = (n, a) => (sr(n, a) - (mr + wp) * n["font-size"]) / 2 + mr * n["font-size"];
function cm(n, a, r) {
  const i = (p) => p && typeof p == "object" && "px" in p ? p.px : 0, s = n["border-top-style"] === "none" ? 0 : i(n["border-top-width"]), c = r?.children ?? [], f = c.length === 1 && (c[0].kind === "svg" || c[0].kind === "image") && typeof c[0].style.h == "number" ? c[0] : null, d = f ? Math.max(cr(n, a), (f.style.mt ?? 0) + f.style.h) : cr(n, a);
  return i(n["padding-top"]) + s + d;
}
const um = (n, a) => a === "uppercase" ? n.toUpperCase() : a === "lowercase" ? n.toLowerCase() : a === "capitalize" ? n.replace(/\b\p{L}/gu, (r) => r.toUpperCase()) : n, _p = /* @__PURE__ */ new Set(["children", "style", "className", "key", "ref", "dangerouslySetInnerHTML"]), Tv = (n) => n === "className" ? "class" : /^(viewBox|preserveAspectRatio|gradientUnits|gradientTransform|patternUnits|xmlns)$/.test(n) ? n : n.replace(/[A-Z]/g, (a) => `-${a.toLowerCase()}`), dm = (n) => String(n).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
function Cv(n) {
  if (n.props["data-perch-markup"]) return String(n.props["data-perch-markup"]);
  const a = (r) => {
    const i = [];
    for (const [c, f] of Object.entries(r.props))
      _p.has(c) || typeof f == "function" || f === void 0 || f === null || f === !1 || typeof f == "object" || c.startsWith("data-") || c.startsWith("aria-") || c === "focusable" || c === "role" || c === "title" || i.push(`${Tv(c)}="${dm(f === !0 ? "" : f)}"`);
    r.tagName === "svg" && !r.props.xmlns && i.unshift('xmlns="http://www.w3.org/2000/svg"');
    const s = r.childNodes.map((c) => c instanceof es ? dm(c.data) : a(c)).join("");
    return `<${r.tagName}${i.length ? ` ${i.join(" ")}` : ""}>${s}</${r.tagName}>`;
  };
  return a(n);
}
function Mv(n) {
  const a = n.theme?.() ?? {}, r = {};
  for (const i of cp) a[i] && (r[i] = a[i]);
  return r;
}
const Av = { font_features: "" }, fm = /* @__PURE__ */ new WeakMap();
function jv(n, a, r, i) {
  const s = fm.get(n);
  if (s?.look === a) return s.cascade;
  const c = new Ib(n, { theme: r, viewport: i });
  return fm.set(n, { look: a, cascade: c }), c;
}
function Ov(n, a, r, i = {}, s = null) {
  const c = Mv(a), f = a.viewport?.() ?? { width: 1e3, height: 800 }, d = JSON.stringify([c, f]);
  (i.look !== d || i.sheet !== r) && Object.assign(i, { look: d, sheet: r, cache: /* @__PURE__ */ new WeakMap(), cascade: jv(r, d, c, f), top: null });
  const { cascade: p, cache: g } = i, y = new cv(), v = [], k = { cascade: p, cache: g, viewport: f, findings: y, log: v, add: (...M) => {
    v.push(M), y.add(...M);
  }, now: sc(), measure: a.lineHeight ? (M) => a.lineHeight(M) : null };
  i.top ??= p.compute(n.body, p.compute(n.documentElement, null));
  const C = n.body.children;
  p.pass = {};
  let E;
  try {
    E = C.map((M, L) => xp(M, i.top, Av, k, 0, L === 0, L === C.length - 1, L));
  } finally {
    p.pass = null;
  }
  if (s?.length) {
    const M = /* @__PURE__ */ new Map(), L = (N) => {
      N.id && (M.set(N.id, N), delete N.name, delete N.range_name, delete N.also);
      for (const D of N.children ?? []) L(D);
    };
    E.forEach(L), zv(n, s, M);
  }
  return { schema: nv, root: E[0] ?? null, overlays: E.slice(1), document_events: kp(n), unsupported: k.findings.list() };
}
function kp(n) {
  const a = /* @__PURE__ */ new Set();
  for (const r of [n, n.defaultView])
    for (const { type: i } of r?.listeners ?? []) nm[i] && a.add(nm[i]);
  return [...a].sort();
}
const ul = { layers: ["properties", "theme", "base", "utilities"], properties: { "--tw-translate-x": { inherits: !1, initial: "0" }, "--tw-translate-y": { inherits: !1, initial: "0" }, "--tw-translate-z": { inherits: !1, initial: "0" }, "--tw-rotate-x": { inherits: !1, initial: null }, "--tw-rotate-y": { inherits: !1, initial: null }, "--tw-rotate-z": { inherits: !1, initial: null }, "--tw-skew-x": { inherits: !1, initial: null }, "--tw-skew-y": { inherits: !1, initial: null }, "--tw-space-y-reverse": { inherits: !1, initial: "0" }, "--tw-border-style": { inherits: !1, initial: "solid" }, "--tw-leading": { inherits: !1, initial: null }, "--tw-font-weight": { inherits: !1, initial: null }, "--tw-tracking": { inherits: !1, initial: null }, "--tw-ordinal": { inherits: !1, initial: null }, "--tw-slashed-zero": { inherits: !1, initial: null }, "--tw-numeric-figure": { inherits: !1, initial: null }, "--tw-numeric-spacing": { inherits: !1, initial: null }, "--tw-numeric-fraction": { inherits: !1, initial: null }, "--tw-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-shadow-color": { inherits: !1, initial: null }, "--tw-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-inset-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-inset-shadow-color": { inherits: !1, initial: null }, "--tw-inset-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-ring-color": { inherits: !1, initial: null }, "--tw-ring-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-inset-ring-color": { inherits: !1, initial: null }, "--tw-inset-ring-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-ring-inset": { inherits: !1, initial: null }, "--tw-ring-offset-width": { inherits: !1, initial: "0" }, "--tw-ring-offset-color": { inherits: !1, initial: "#fff" }, "--tw-ring-offset-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-outline-style": { inherits: !1, initial: "solid" }, "--tw-blur": { inherits: !1, initial: null }, "--tw-brightness": { inherits: !1, initial: null }, "--tw-contrast": { inherits: !1, initial: null }, "--tw-grayscale": { inherits: !1, initial: null }, "--tw-hue-rotate": { inherits: !1, initial: null }, "--tw-invert": { inherits: !1, initial: null }, "--tw-opacity": { inherits: !1, initial: null }, "--tw-saturate": { inherits: !1, initial: null }, "--tw-sepia": { inherits: !1, initial: null }, "--tw-drop-shadow": { inherits: !1, initial: null }, "--tw-drop-shadow-color": { inherits: !1, initial: null }, "--tw-drop-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-drop-shadow-size": { inherits: !1, initial: null }, "--tw-backdrop-blur": { inherits: !1, initial: null }, "--tw-backdrop-brightness": { inherits: !1, initial: null }, "--tw-backdrop-contrast": { inherits: !1, initial: null }, "--tw-backdrop-grayscale": { inherits: !1, initial: null }, "--tw-backdrop-hue-rotate": { inherits: !1, initial: null }, "--tw-backdrop-invert": { inherits: !1, initial: null }, "--tw-backdrop-opacity": { inherits: !1, initial: null }, "--tw-backdrop-saturate": { inherits: !1, initial: null }, "--tw-backdrop-sepia": { inherits: !1, initial: null }, "--tw-duration": { inherits: !1, initial: null }, "--tw-ease": { inherits: !1, initial: null }, "--tw-content": { inherits: !1, initial: '""' } }, rules: [[":root, :host", null, 2, [["--spacing", ".25rem"], ["--text-xs", ".75rem"], ["--text-xs--line-height", "calc(1 / .75)"], ["--text-sm", ".875rem"], ["--text-sm--line-height", "calc(1.25 / .875)"], ["--font-weight-normal", "400"], ["--font-weight-medium", "500"], ["--font-weight-semibold", "600"], ["--font-weight-bold", "700"], ["--tracking-normal", "0em"], ["--tracking-wide", ".025em"], ["--leading-tight", "1.25"], ["--leading-relaxed", "1.625"], ["--ease-out", "cubic-bezier(0, 0, .2, 1)"], ["--animate-pulse", "pulse 2s cubic-bezier(.4, 0, .6, 1) infinite"], ["--blur-xl", "24px"], ["--default-transition-duration", ".15s"], ["--default-transition-timing-function", "cubic-bezier(.4, 0, .2, 1)"], ["--animate-toast-in", "toast-in .2s cubic-bezier(.22, 1, .36, 1)"], ["--animate-host-pulse", "host-connecting-pulse 1.4s ease-in-out infinite"], ["--animate-drop-zone", "drop-zone-in .14s ease-out, drop-zone-pulse 1.2s ease-in-out .14s infinite"]]], ["::selection", null, 3, [["background", "var(--accent)"], ["color", "var(--panel-bg)"]]], [":where(input, textarea)::placeholder", null, 3, [["color", "var(--subtext-0)"], ["opacity", "1"]]], [":where(button, input, select, textarea)", null, 3, [["border", "0"]]], [':where(button, a[href], select, summary, [role="button"], [role="menuitem"]):focus-visible', null, 3, [["outline", "2px solid var(--accent)"], ["outline-offset", "-2px"]]], ["::-webkit-scrollbar", null, 3, [["width", "var(--scrollbar-size)"], ["height", "var(--scrollbar-size)"]]], ["::-webkit-scrollbar-track", null, 3, [["background", "none"]]], ["::-webkit-scrollbar-corner", null, 3, [["background", "none"]]], ["::-webkit-scrollbar-thumb", null, 3, [["background", "var(--text)"]]], ["::-webkit-scrollbar-thumb", null, 3, [["background", "color-mix(in srgb, var(--text) 20%, transparent)"]]], ["::-webkit-scrollbar-thumb", null, 3, [["border-radius", "var(--scrollbar-size)"]]], ["::-webkit-scrollbar-thumb:hover", null, 3, [["background", "var(--text)"]]], ["::-webkit-scrollbar-thumb:hover", null, 3, [["background", "color-mix(in srgb, var(--text) 40%, transparent)"]]], [".xterm .xterm-scrollable-element > .xterm-scrollbar > .xterm-slider", null, 3, [["border-radius", "var(--scrollbar-size)"]]], [".\\@container, .\\[container-type\\:inline-size\\]", null, 4, [["container-type", "inline-size"]]], [".pointer-events-auto", null, 4, [["pointer-events", "auto"]]], [".pointer-events-none", null, 4, [["pointer-events", "none"]]], [".collapse", null, 4, [["visibility", "collapse"]]], [".invisible", null, 4, [["visibility", "hidden"]]], [".visible", null, 4, [["visibility", "visible"]]], [".sr-only", null, 4, [["clip-path", "inset(50%)"], ["white-space", "nowrap"], ["border-width", "0"], ["width", "1px"], ["height", "1px"], ["margin", "-1px"], ["padding", "0"], ["position", "absolute"], ["overflow", "hidden"]]], [".absolute", null, 4, [["position", "absolute"]]], [".fixed", null, 4, [["position", "fixed"]]], [".relative", null, 4, [["position", "relative"]]], [".static", null, 4, [["position", "static"]]], [".sticky", null, 4, [["position", "sticky"]]], [".inset-0", null, 4, [["inset", "0"]]], [".inset-x-0", null, 4, [["inset-inline", "0"]]], [".inset-x-2", null, 4, [["inset-inline", "calc(var(--spacing) * 2)"]]], [".-top-1", null, 4, [["top", "calc(var(--spacing) * -1)"]]], [".-top-1\\.5", null, 4, [["top", "calc(var(--spacing) * -1.5)"]]], [".top-0", null, 4, [["top", "0"]]], [".top-1", null, 4, [["top", "var(--spacing)"]]], [".top-1\\.5", null, 4, [["top", "calc(var(--spacing) * 1.5)"]]], [".top-1\\/2", null, 4, [["top", "50%"]]], [".top-2", null, 4, [["top", "calc(var(--spacing) * 2)"]]], [".top-4", null, 4, [["top", "calc(var(--spacing) * 4)"]]], [".top-\\[0\\.1rem\\]", null, 4, [["top", ".1rem"]]], [".top-\\[7px\\]", null, 4, [["top", "7px"]]], [".top-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-top\\)\\)\\]", null, 4, [["top", "max(.75rem, env(safe-area-inset-top))"]]], [".top-full", null, 4, [["top", "100%"]]], [".top-px", null, 4, [["top", "1px"]]], [".-right-1", null, 4, [["right", "calc(var(--spacing) * -1)"]]], [".-right-1\\.5", null, 4, [["right", "calc(var(--spacing) * -1.5)"]]], [".right-0", null, 4, [["right", "0"]]], [".right-1", null, 4, [["right", "var(--spacing)"]]], [".right-3", null, 4, [["right", "calc(var(--spacing) * 3)"]]], [".right-4", null, 4, [["right", "calc(var(--spacing) * 4)"]]], [".right-\\[0\\.8rem\\]", null, 4, [["right", ".8rem"]]], [".right-\\[0\\.25rem\\]", null, 4, [["right", ".25rem"]]], [".right-\\[1\\.6rem\\]", null, 4, [["right", "1.6rem"]]], [".right-\\[3px\\]", null, 4, [["right", "3px"]]], [".right-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-right\\)\\)\\]", null, 4, [["right", "max(.75rem, env(safe-area-inset-right))"]]], [".right-full", null, 4, [["right", "100%"]]], [".-bottom-\\[4px\\]", null, 4, [["bottom", "-4px"]]], [".bottom-0", null, 4, [["bottom", "0"]]], [".bottom-2", null, 4, [["bottom", "calc(var(--spacing) * 2)"]]], [".bottom-3", null, 4, [["bottom", "calc(var(--spacing) * 3)"]]], [".bottom-\\[0\\.8rem\\]", null, 4, [["bottom", ".8rem"]]], [".bottom-full", null, 4, [["bottom", "100%"]]], [".-left-8", null, 4, [["left", "calc(var(--spacing) * -8)"]]], [".-left-\\[2px\\]", null, 4, [["left", "-2px"]]], [".-left-\\[3px\\]", null, 4, [["left", "-3px"]]], [".left-0", null, 4, [["left", "0"]]], [".left-2", null, 4, [["left", "calc(var(--spacing) * 2)"]]], [".left-\\[0\\.1rem\\]", null, 4, [["left", ".1rem"]]], [".left-\\[3px\\]", null, 4, [["left", "3px"]]], [".left-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["left", "max(.75rem, env(safe-area-inset-left))"]]], [".left-full", null, 4, [["left", "100%"]]], [".left-px", null, 4, [["left", "1px"]]], [".isolate", null, 4, [["isolation", "isolate"]]], [".z-4", null, 4, [["z-index", "4"]]], [".z-5", null, 4, [["z-index", "5"]]], [".z-10", null, 4, [["z-index", "10"]]], [".z-20", null, 4, [["z-index", "20"]]], [".z-30", null, 4, [["z-index", "30"]]], [".z-40", null, 4, [["z-index", "40"]]], [".z-50", null, 4, [["z-index", "50"]]], [".z-\\[2\\]", null, 4, [["z-index", "2"]]], [".z-\\[3\\]", null, 4, [["z-index", "3"]]], [".z-\\[5\\]", null, 4, [["z-index", "5"]]], [".z-\\[1000\\]", null, 4, [["z-index", "1000"]]], [".z-\\[2000\\]", null, 4, [["z-index", "2000"]]], [".z-\\[2100\\]", null, 4, [["z-index", "2100"]]], [".z-\\[2200\\]", null, 4, [["z-index", "2200"]]], [".z-\\[3000\\]", null, 4, [["z-index", "3000"]]], [".z-\\[3100\\]", null, 4, [["z-index", "3100"]]], [".z-\\[4000\\]", null, 4, [["z-index", "4000"]]], [".z-\\[9998\\]", null, 4, [["z-index", "9998"]]], [".z-\\[9999\\]", null, 4, [["z-index", "9999"]]], [".z-\\[10000\\]", null, 4, [["z-index", "10000"]]], [".z-auto", null, 4, [["z-index", "auto"]]], [".order-last", null, 4, [["order", "9999"]]], [".col-\\[1\\/-1\\]", null, 4, [["grid-column", "1 / -1"]]], [".container", null, 4, [["width", "100%"]]], [".container", ["(min-width: 40rem)"], 4, [["max-width", "40rem"]]], [".container", ["(min-width: 48rem)"], 4, [["max-width", "48rem"]]], [".container", ["(min-width: 64rem)"], 4, [["max-width", "64rem"]]], [".container", ["(min-width: 80rem)"], 4, [["max-width", "80rem"]]], [".container", ["(min-width: 96rem)"], 4, [["max-width", "96rem"]]], [".m-0", null, 4, [["margin", "0"]]], [".m-2", null, 4, [["margin", "calc(var(--spacing) * 2)"]]], [".m-auto", null, 4, [["margin", "auto"]]], [".mx-0", null, 4, [["margin-inline", "0"]]], [".mx-0\\.5", null, 4, [["margin-inline", "calc(var(--spacing) * .5)"]]], [".mx-2", null, 4, [["margin-inline", "calc(var(--spacing) * 2)"]]], [".mx-3", null, 4, [["margin-inline", "calc(var(--spacing) * 3)"]]], [".mx-\\[0\\.3rem\\]", null, 4, [["margin-inline", ".3rem"]]], [".mx-\\[0\\.7rem\\]", null, 4, [["margin-inline", ".7rem"]]], [".mx-\\[0\\.65rem\\]", null, 4, [["margin-inline", ".65rem"]]], [".mx-\\[3px\\]", null, 4, [["margin-inline", "3px"]]], [".mx-\\[11px\\]", null, 4, [["margin-inline", "11px"]]], [".mx-auto", null, 4, [["margin-inline", "auto"]]], [".my-0\\.5", null, 4, [["margin-block", "calc(var(--spacing) * .5)"]]], [".my-1", null, 4, [["margin-block", "var(--spacing)"]]], [".my-2", null, 4, [["margin-block", "calc(var(--spacing) * 2)"]]], [".my-\\[0\\.2rem\\]", null, 4, [["margin-block", ".2rem"]]], [".my-\\[0\\.3rem\\]", null, 4, [["margin-block", ".3rem"]]], [".my-\\[0\\.6rem\\]", null, 4, [["margin-block", ".6rem"]]], [".my-\\[0\\.28rem\\]", null, 4, [["margin-block", ".28rem"]]], [".my-\\[0\\.45rem\\]", null, 4, [["margin-block", ".45rem"]]], [".my-\\[0\\.55rem\\]", null, 4, [["margin-block", ".55rem"]]], [".my-\\[3px\\]", null, 4, [["margin-block", "3px"]]], [".-mt-\\[2px\\]", null, 4, [["margin-top", "-2px"]]], [".mt-0", null, 4, [["margin-top", "0"]]], [".mt-0\\.5", null, 4, [["margin-top", "calc(var(--spacing) * .5)"]]], [".mt-1", null, 4, [["margin-top", "var(--spacing)"]]], [".mt-1\\.5", null, 4, [["margin-top", "calc(var(--spacing) * 1.5)"]]], [".mt-2", null, 4, [["margin-top", "calc(var(--spacing) * 2)"]]], [".mt-3", null, 4, [["margin-top", "calc(var(--spacing) * 3)"]]], [".mt-4", null, 4, [["margin-top", "calc(var(--spacing) * 4)"]]], [".mt-\\[0\\.1rem\\]", null, 4, [["margin-top", ".1rem"]]], [".mt-\\[0\\.2rem\\]", null, 4, [["margin-top", ".2rem"]]], [".mt-\\[0\\.3rem\\]", null, 4, [["margin-top", ".3rem"]]], [".mt-\\[0\\.4rem\\]", null, 4, [["margin-top", ".4rem"]]], [".mt-\\[0\\.5rem\\]", null, 4, [["margin-top", ".5rem"]]], [".mt-\\[0\\.15rem\\]", null, 4, [["margin-top", ".15rem"]]], [".mt-\\[0\\.35rem\\]", null, 4, [["margin-top", ".35rem"]]], [".-mr-1", null, 4, [["margin-right", "calc(var(--spacing) * -1)"]]], [".mr-1", null, 4, [["margin-right", "var(--spacing)"]]], [".mr-1\\.5", null, 4, [["margin-right", "calc(var(--spacing) * 1.5)"]]], [".mr-\\[0\\.3rem\\]", null, 4, [["margin-right", ".3rem"]]], [".mr-\\[0\\.7rem\\]", null, 4, [["margin-right", ".7rem"]]], [".mr-auto", null, 4, [["margin-right", "auto"]]], [".mb-0", null, 4, [["margin-bottom", "0"]]], [".mb-0\\.5", null, 4, [["margin-bottom", "calc(var(--spacing) * .5)"]]], [".mb-1", null, 4, [["margin-bottom", "var(--spacing)"]]], [".mb-1\\.5", null, 4, [["margin-bottom", "calc(var(--spacing) * 1.5)"]]], [".mb-2", null, 4, [["margin-bottom", "calc(var(--spacing) * 2)"]]], [".mb-3", null, 4, [["margin-bottom", "calc(var(--spacing) * 3)"]]], [".mb-4", null, 4, [["margin-bottom", "calc(var(--spacing) * 4)"]]], [".mb-8", null, 4, [["margin-bottom", "calc(var(--spacing) * 8)"]]], [".mb-\\[0\\.2rem\\]", null, 4, [["margin-bottom", ".2rem"]]], [".mb-\\[0\\.3rem\\]", null, 4, [["margin-bottom", ".3rem"]]], [".mb-\\[0\\.4rem\\]", null, 4, [["margin-bottom", ".4rem"]]], [".mb-\\[0\\.6rem\\]", null, 4, [["margin-bottom", ".6rem"]]], [".mb-\\[0\\.7rem\\]", null, 4, [["margin-bottom", ".7rem"]]], [".mb-\\[0\\.9rem\\]", null, 4, [["margin-bottom", ".9rem"]]], [".mb-\\[0\\.15rem\\]", null, 4, [["margin-bottom", ".15rem"]]], [".mb-\\[0\\.35rem\\]", null, 4, [["margin-bottom", ".35rem"]]], [".mb-\\[0\\.45rem\\]", null, 4, [["margin-bottom", ".45rem"]]], [".mb-\\[0\\.55rem\\]", null, 4, [["margin-bottom", ".55rem"]]], [".mb-\\[1\\.1rem\\]", null, 4, [["margin-bottom", "1.1rem"]]], [".-ml-0\\.5", null, 4, [["margin-left", "calc(var(--spacing) * -.5)"]]], [".-ml-1", null, 4, [["margin-left", "calc(var(--spacing) * -1)"]]], [".-ml-2", null, 4, [["margin-left", "calc(var(--spacing) * -2)"]]], [".ml-1", null, 4, [["margin-left", "var(--spacing)"]]], [".ml-2", null, 4, [["margin-left", "calc(var(--spacing) * 2)"]]], [".ml-\\[0\\.3rem\\]", null, 4, [["margin-left", ".3rem"]]], [".ml-\\[0\\.4rem\\]", null, 4, [["margin-left", ".4rem"]]], [".ml-\\[0\\.5rem\\]", null, 4, [["margin-left", ".5rem"]]], [".ml-\\[0\\.9rem\\]", null, 4, [["margin-left", ".9rem"]]], [".ml-\\[0\\.35rem\\]", null, 4, [["margin-left", ".35rem"]]], [".ml-\\[0\\.55rem\\]", null, 4, [["margin-left", ".55rem"]]], [".ml-\\[1\\.15rem\\]", null, 4, [["margin-left", "1.15rem"]]], [".ml-\\[1\\.45rem\\]", null, 4, [["margin-left", "1.45rem"]]], [".ml-\\[1\\.375rem\\]", null, 4, [["margin-left", "1.375rem"]]], [".ml-\\[2\\.025rem\\]", null, 4, [["margin-left", "2.025rem"]]], [".ml-\\[2\\.375rem\\]", null, 4, [["margin-left", "2.375rem"]]], [".ml-\\[6\\.1rem\\]", null, 4, [["margin-left", "6.1rem"]]], [".ml-auto", null, 4, [["margin-left", "auto"]]], [".box-border", null, 4, [["box-sizing", "border-box"]]], [".\\!hidden", null, 4, [["display", "none", 1]]], [".\\[display\\:-webkit-box\\]", null, 4, [["display", "-webkit-box"]]], [".\\[display\\:var\\(--pane-grip\\,flex\\)\\]", null, 4, [["display", "var(--pane-grip, flex)"]]], [".block", null, 4, [["display", "block"]]], [".contents", null, 4, [["display", "contents"]]], [".flex", null, 4, [["display", "flex"]]], [".grid", null, 4, [["display", "grid"]]], [".hidden", null, 4, [["display", "none"]]], [".inline", null, 4, [["display", "inline"]]], [".inline-block", null, 4, [["display", "inline-block"]]], [".inline-flex", null, 4, [["display", "inline-flex"]]], [".table", null, 4, [["display", "table"]]], [".size-1", null, 4, [["width", "var(--spacing)"], ["height", "var(--spacing)"]]], [".size-1\\.5", null, 4, [["width", "calc(var(--spacing) * 1.5)"], ["height", "calc(var(--spacing) * 1.5)"]]], [".size-2", null, 4, [["width", "calc(var(--spacing) * 2)"], ["height", "calc(var(--spacing) * 2)"]]], [".size-3", null, 4, [["width", "calc(var(--spacing) * 3)"], ["height", "calc(var(--spacing) * 3)"]]], [".size-5", null, 4, [["width", "calc(var(--spacing) * 5)"], ["height", "calc(var(--spacing) * 5)"]]], [".size-6", null, 4, [["width", "calc(var(--spacing) * 6)"], ["height", "calc(var(--spacing) * 6)"]]], [".size-7", null, 4, [["width", "calc(var(--spacing) * 7)"], ["height", "calc(var(--spacing) * 7)"]]], [".size-8", null, 4, [["width", "calc(var(--spacing) * 8)"], ["height", "calc(var(--spacing) * 8)"]]], [".size-11", null, 4, [["width", "calc(var(--spacing) * 11)"], ["height", "calc(var(--spacing) * 11)"]]], [".size-14", null, 4, [["width", "calc(var(--spacing) * 14)"], ["height", "calc(var(--spacing) * 14)"]]], [".size-20", null, 4, [["width", "calc(var(--spacing) * 20)"], ["height", "calc(var(--spacing) * 20)"]]], [".size-\\[0\\.6rem\\]", null, 4, [["width", ".6rem"], ["height", ".6rem"]]], [".size-\\[1\\.2rem\\]", null, 4, [["width", "1.2rem"], ["height", "1.2rem"]]], [".size-\\[5px\\]", null, 4, [["width", "5px"], ["height", "5px"]]], [".size-\\[14px\\]", null, 4, [["width", "14px"], ["height", "14px"]]], [".size-\\[calc\\(14px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["width", "calc(14px * var(--zoom, 1))"], ["height", "calc(14px * var(--zoom, 1))"]]], [".size-full", null, 4, [["width", "100%"], ["height", "100%"]]], [".h-1", null, 4, [["height", "var(--spacing)"]]], [".h-1\\.5", null, 4, [["height", "calc(var(--spacing) * 1.5)"]]], [".h-2", null, 4, [["height", "calc(var(--spacing) * 2)"]]], [".h-3", null, 4, [["height", "calc(var(--spacing) * 3)"]]], [".h-4", null, 4, [["height", "calc(var(--spacing) * 4)"]]], [".h-5", null, 4, [["height", "calc(var(--spacing) * 5)"]]], [".h-6", null, 4, [["height", "calc(var(--spacing) * 6)"]]], [".h-7", null, 4, [["height", "calc(var(--spacing) * 7)"]]], [".h-8", null, 4, [["height", "calc(var(--spacing) * 8)"]]], [".h-9", null, 4, [["height", "calc(var(--spacing) * 9)"]]], [".h-11", null, 4, [["height", "calc(var(--spacing) * 11)"]]], [".h-12", null, 4, [["height", "calc(var(--spacing) * 12)"]]], [".h-44", null, 4, [["height", "calc(var(--spacing) * 44)"]]], [".h-\\[1\\.1rem\\]", null, 4, [["height", "1.1rem"]]], [".h-\\[1\\.3rem\\]", null, 4, [["height", "1.3rem"]]], [".h-\\[1\\.4rem\\]", null, 4, [["height", "1.4rem"]]], [".h-\\[1\\.25rem\\]", null, 4, [["height", "1.25rem"]]], [".h-\\[2px\\]", null, 4, [["height", "2px"]]], [".h-\\[5px\\]", null, 4, [["height", "5px"]]], [".h-\\[14px\\]", null, 4, [["height", "14px"]]], [".h-\\[18px\\]", null, 4, [["height", "18px"]]], [".h-\\[26px\\]", null, 4, [["height", "26px"]]], [".h-\\[43px\\]", null, 4, [["height", "43px"]]], [".h-\\[calc\\(100\\%-max\\(0\\.5rem\\,env\\(safe-area-inset-top\\)\\)\\)\\]", null, 4, [["height", "calc(100% - max(.5rem, env(safe-area-inset-top)))"]]], [".h-full", null, 4, [["height", "100%"]]], [".h-px", null, 4, [["height", "1px"]]], [".max-h-24", null, 4, [["max-height", "calc(var(--spacing) * 24)"]]], [".max-h-40", null, 4, [["max-height", "calc(var(--spacing) * 40)"]]], [".max-h-48", null, 4, [["max-height", "calc(var(--spacing) * 48)"]]], [".max-h-56", null, 4, [["max-height", "calc(var(--spacing) * 56)"]]], [".max-h-72", null, 4, [["max-height", "calc(var(--spacing) * 72)"]]], [".max-h-\\[8rem\\]", null, 4, [["max-height", "8rem"]]], [".max-h-\\[13rem\\]", null, 4, [["max-height", "13rem"]]], [".max-h-\\[30\\%\\]", null, 4, [["max-height", "30%"]]], [".max-h-\\[30vh\\]", null, 4, [["max-height", "30vh"]]], [".max-h-\\[35vh\\]", null, 4, [["max-height", "35vh"]]], [".max-h-\\[40\\%\\]", null, 4, [["max-height", "40%"]]], [".max-h-\\[40vh\\]", null, 4, [["max-height", "40vh"]]], [".max-h-\\[50dvh\\]", null, 4, [["max-height", "50dvh"]]], [".max-h-\\[50vh\\]", null, 4, [["max-height", "50vh"]]], [".max-h-\\[60\\%\\]", null, 4, [["max-height", "60%"]]], [".max-h-\\[70\\%\\]", null, 4, [["max-height", "70%"]]], [".max-h-\\[85vh\\]", null, 4, [["max-height", "85vh"]]], [".max-h-\\[90\\%\\]", null, 4, [["max-height", "90%"]]], [".max-h-\\[190px\\]", null, 4, [["max-height", "190px"]]], [".max-h-\\[240px\\]", null, 4, [["max-height", "240px"]]], [".max-h-\\[260px\\]", null, 4, [["max-height", "260px"]]], [".max-h-\\[calc\\(85vh-4rem\\)\\]", null, 4, [["max-height", "calc(85vh - 4rem)"]]], [".max-h-\\[calc\\(100dvh_-_4rem\\)\\]", null, 4, [["max-height", "calc(100dvh - 4rem)"]]], [".max-h-\\[min\\(420px\\,calc\\(100dvh_-_16vh_-_2rem\\)\\)\\]", null, 4, [["max-height", "min(420px, 100dvh - 16vh - 2rem)"]]], [".max-h-\\[min\\(480px\\,calc\\(100dvh_-_16vh_-_2rem\\)\\)\\]", null, 4, [["max-height", "min(480px, 100dvh - 16vh - 2rem)"]]], [".max-h-full", null, 4, [["max-height", "100%"]]], [".min-h-0", null, 4, [["min-height", "0"]]], [".min-h-6", null, 4, [["min-height", "calc(var(--spacing) * 6)"]]], [".min-h-7", null, 4, [["min-height", "calc(var(--spacing) * 7)"]]], [".min-h-8", null, 4, [["min-height", "calc(var(--spacing) * 8)"]]], [".min-h-9", null, 4, [["min-height", "calc(var(--spacing) * 9)"]]], [".min-h-10", null, 4, [["min-height", "calc(var(--spacing) * 10)"]]], [".min-h-11", null, 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".min-h-20", null, 4, [["min-height", "calc(var(--spacing) * 20)"]]], [".min-h-40", null, 4, [["min-height", "calc(var(--spacing) * 40)"]]], [".min-h-\\[1\\.5em\\]", null, 4, [["min-height", "1.5em"]]], [".min-h-\\[1\\.8rem\\]", null, 4, [["min-height", "1.8rem"]]], [".min-h-\\[2\\.5rem\\]", null, 4, [["min-height", "2.5rem"]]], [".min-h-\\[3\\.2rem\\]", null, 4, [["min-height", "3.2rem"]]], [".min-h-\\[3\\.25rem\\]", null, 4, [["min-height", "3.25rem"]]], [".min-h-\\[6rem\\]", null, 4, [["min-height", "6rem"]]], [".min-h-\\[8rem\\]", null, 4, [["min-height", "8rem"]]], [".min-h-\\[10rem\\]", null, 4, [["min-height", "10rem"]]], [".min-h-\\[12rem\\]", null, 4, [["min-height", "12rem"]]], [".min-h-\\[13rem\\]", null, 4, [["min-height", "13rem"]]], [".min-h-\\[32px\\]", null, 4, [["min-height", "32px"]]], [".min-h-\\[44px\\]", null, 4, [["min-height", "44px"]]], [".min-h-\\[60px\\]", null, 4, [["min-height", "60px"]]], [".min-h-\\[100dvh\\]", null, 4, [["min-height", "100dvh"]]], [".min-h-\\[calc\\(22px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["min-height", "calc(22px * var(--zoom, 1))"]]], [".min-h-full", null, 4, [["min-height", "100%"]]], [".w-2", null, 4, [["width", "calc(var(--spacing) * 2)"]]], [".w-2\\.5", null, 4, [["width", "calc(var(--spacing) * 2.5)"]]], [".w-3", null, 4, [["width", "calc(var(--spacing) * 3)"]]], [".w-3\\.5", null, 4, [["width", "calc(var(--spacing) * 3.5)"]]], [".w-4", null, 4, [["width", "calc(var(--spacing) * 4)"]]], [".w-5", null, 4, [["width", "calc(var(--spacing) * 5)"]]], [".w-7", null, 4, [["width", "calc(var(--spacing) * 7)"]]], [".w-8", null, 4, [["width", "calc(var(--spacing) * 8)"]]], [".w-9", null, 4, [["width", "calc(var(--spacing) * 9)"]]], [".w-10", null, 4, [["width", "calc(var(--spacing) * 10)"]]], [".w-11", null, 4, [["width", "calc(var(--spacing) * 11)"]]], [".w-20", null, 4, [["width", "calc(var(--spacing) * 20)"]]], [".w-40", null, 4, [["width", "calc(var(--spacing) * 40)"]]], [".w-44", null, 4, [["width", "calc(var(--spacing) * 44)"]]], [".w-60", null, 4, [["width", "calc(var(--spacing) * 60)"]]], [".w-\\[0\\.7rem\\]", null, 4, [["width", ".7rem"]]], [".w-\\[0\\.9rem\\]", null, 4, [["width", ".9rem"]]], [".w-\\[1\\.1rem\\]", null, 4, [["width", "1.1rem"]]], [".w-\\[1\\.4rem\\]", null, 4, [["width", "1.4rem"]]], [".w-\\[1\\.5rem\\]", null, 4, [["width", "1.5rem"]]], [".w-\\[1\\.6rem\\]", null, 4, [["width", "1.6rem"]]], [".w-\\[1\\.25rem\\]", null, 4, [["width", "1.25rem"]]], [".w-\\[2\\.4rem\\]", null, 4, [["width", "2.4rem"]]], [".w-\\[2\\.25rem\\]", null, 4, [["width", "2.25rem"]]], [".w-\\[3\\.6rem\\]", null, 4, [["width", "3.6rem"]]], [".w-\\[5\\.2rem\\]", null, 4, [["width", "5.2rem"]]], [".w-\\[6rem\\]", null, 4, [["width", "6rem"]]], [".w-\\[11rem\\]", null, 4, [["width", "11rem"]]], [".w-\\[15rem\\]", null, 4, [["width", "15rem"]]], [".w-\\[16rem\\]", null, 4, [["width", "16rem"]]], [".w-\\[17rem\\]", null, 4, [["width", "17rem"]]], [".w-\\[18px\\]", null, 4, [["width", "18px"]]], [".w-\\[100cqi\\]", null, 4, [["width", "100cqi"]]], [".w-\\[calc\\(\\(100\\%-0\\.875rem\\)\\/8\\)\\]", null, 4, [["width", "calc(12.5% - .109375rem)"]]], [".w-\\[calc\\(100\\%_-_0\\.6rem\\)\\]", null, 4, [["width", "calc(100% - .6rem)"]]], [".w-\\[calc\\(100\\%_-_1rem\\)\\]", null, 4, [["width", "calc(100% - 1rem)"]]], [".w-\\[min\\(22rem\\,calc\\(100vw-3rem\\)\\)\\]", null, 4, [["width", "min(22rem, 100vw - 3rem)"]]], [".w-\\[min\\(26rem\\,80vw\\)\\]", null, 4, [["width", "min(26rem, 80vw)"]]], [".w-\\[min\\(26rem\\,100\\%\\)\\]", null, 4, [["width", "min(26rem, 100%)"]]], [".w-\\[min\\(28rem\\,calc\\(100vw-2\\.5rem\\)\\)\\]", null, 4, [["width", "min(28rem, 100vw - 2.5rem)"]]], [".w-\\[min\\(30rem\\,92vw\\)\\]", null, 4, [["width", "min(30rem, 92vw)"]]], [".w-\\[min\\(32rem\\,100\\%\\)\\]", null, 4, [["width", "min(32rem, 100%)"]]], [".w-\\[min\\(340px\\,calc\\(100vw-16px\\)\\)\\]", null, 4, [["width", "min(340px, 100vw - 16px)"]]], [".w-\\[min\\(360px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(360px, 100vw - 2rem)"]]], [".w-\\[min\\(420px\\,calc\\(100vw_-_16px\\)\\)\\]", null, 4, [["width", "min(420px, 100vw - 16px)"]]], [".w-\\[min\\(480px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(480px, 100vw - 2rem)"]]], [".w-\\[min\\(560px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(560px, 100vw - 2rem)"]]], [".w-\\[var\\(--sidebar-width\\,240px\\)\\]", null, 4, [["width", "var(--sidebar-width, 240px)"]]], [".w-\\[var\\(--tools-width\\)\\]", null, 4, [["width", "var(--tools-width)"]]], [".w-auto", null, 4, [["width", "auto"]]], [".w-full", null, 4, [["width", "100%"]]], [".w-px", null, 4, [["width", "1px"]]], [".max-w-24", null, 4, [["max-width", "calc(var(--spacing) * 24)"]]], [".max-w-32", null, 4, [["max-width", "calc(var(--spacing) * 32)"]]], [".max-w-\\[9rem\\]", null, 4, [["max-width", "9rem"]]], [".max-w-\\[10rem\\]", null, 4, [["max-width", "10rem"]]], [".max-w-\\[11rem\\]", null, 4, [["max-width", "11rem"]]], [".max-w-\\[12rem\\]", null, 4, [["max-width", "12rem"]]], [".max-w-\\[14rem\\]", null, 4, [["max-width", "14rem"]]], [".max-w-\\[16rem\\]", null, 4, [["max-width", "16rem"]]], [".max-w-\\[24rem\\]", null, 4, [["max-width", "24rem"]]], [".max-w-\\[25\\%\\]", null, 4, [["max-width", "25%"]]], [".max-w-\\[26rem\\]", null, 4, [["max-width", "26rem"]]], [".max-w-\\[28rem\\]", null, 4, [["max-width", "28rem"]]], [".max-w-\\[35\\%\\]", null, 4, [["max-width", "35%"]]], [".max-w-\\[38\\%\\]", null, 4, [["max-width", "38%"]]], [".max-w-\\[40\\%\\]", null, 4, [["max-width", "40%"]]], [".max-w-\\[45\\%\\]", null, 4, [["max-width", "45%"]]], [".max-w-\\[46rem\\]", null, 4, [["max-width", "46rem"]]], [".max-w-\\[50\\%\\]", null, 4, [["max-width", "50%"]]], [".max-w-\\[55\\%\\]", null, 4, [["max-width", "55%"]]], [".max-w-\\[56rem\\]", null, 4, [["max-width", "56rem"]]], [".max-w-\\[85\\%\\]", null, 4, [["max-width", "85%"]]], [".max-w-\\[140px\\]", null, 4, [["max-width", "140px"]]], [".max-w-\\[320px\\]", null, 4, [["max-width", "320px"]]], [".max-w-\\[min\\(22rem\\,calc\\(100\\%-1\\.5rem\\)\\)\\]", null, 4, [["max-width", "min(22rem, 100% - 1.5rem)"]]], [".max-w-\\[min\\(30rem\\,calc\\(100\\%-1\\.6rem\\)\\)\\]", null, 4, [["max-width", "min(30rem, 100% - 1.6rem)"]]], [".max-w-\\[min\\(34rem\\,calc\\(100\\%-1\\.5rem\\)\\)\\]", null, 4, [["max-width", "min(34rem, 100% - 1.5rem)"]]], [".max-w-\\[min\\(42rem\\,calc\\(100cqi-6\\.9rem\\)\\)\\]", null, 4, [["max-width", "min(42rem, 100cqi - 6.9rem)"]]], [".max-w-\\[min\\(320px\\,calc\\(100vw_-_24px\\)\\)\\]", null, 4, [["max-width", "min(320px, 100vw - 24px)"]]], [".max-w-full", null, 4, [["max-width", "100%"]]], [".max-w-none", null, 4, [["max-width", "none"]]], [".min-w-0", null, 4, [["min-width", "0"]]], [".min-w-6", null, 4, [["min-width", "calc(var(--spacing) * 6)"]]], [".min-w-8", null, 4, [["min-width", "calc(var(--spacing) * 8)"]]], [".min-w-11", null, 4, [["min-width", "calc(var(--spacing) * 11)"]]], [".min-w-12", null, 4, [["min-width", "calc(var(--spacing) * 12)"]]], [".min-w-24", null, 4, [["min-width", "calc(var(--spacing) * 24)"]]], [".min-w-36", null, 4, [["min-width", "calc(var(--spacing) * 36)"]]], [".min-w-\\[1\\.25rem\\]", null, 4, [["min-width", "1.25rem"]]], [".min-w-\\[3\\.5rem\\]", null, 4, [["min-width", "3.5rem"]]], [".min-w-\\[4\\.5rem\\]", null, 4, [["min-width", "4.5rem"]]], [".min-w-\\[4\\.75rem\\]", null, 4, [["min-width", "4.75rem"]]], [".min-w-\\[5\\.5rem\\]", null, 4, [["min-width", "5.5rem"]]], [".min-w-\\[7rem\\]", null, 4, [["min-width", "7rem"]]], [".min-w-\\[8rem\\]", null, 4, [["min-width", "8rem"]]], [".min-w-\\[9rem\\]", null, 4, [["min-width", "9rem"]]], [".min-w-\\[13rem\\]", null, 4, [["min-width", "13rem"]]], [".min-w-\\[14px\\]", null, 4, [["min-width", "14px"]]], [".min-w-\\[200px\\]", null, 4, [["min-width", "200px"]]], [".min-w-max", null, 4, [["min-width", "max-content"]]], [".flex-1", null, 4, [["flex", "1"]]], [".flex-\\[0_0_5rem\\]", null, 4, [["flex", "0 0 5rem"]]], [".flex-\\[0_0_8px\\]", null, 4, [["flex", "0 0 8px"]]], [".flex-\\[0_1_40\\%\\]", null, 4, [["flex", "0 40%"]]], [".flex-\\[1_1_100\\%\\]", null, 4, [["flex", "100%"]]], [".flex-\\[2\\]", null, 4, [["flex", "2"]]], [".flex-initial", null, 4, [["flex", "0 auto"]]], [".flex-none", null, 4, [["flex", "none"]]], [".shrink", null, 4, [["flex-shrink", "1"]]], [".shrink-0", null, 4, [["flex-shrink", "0"]]], [".shrink-\\[0\\.001\\]", null, 4, [["flex-shrink", ".001"]]], [".shrink-\\[2\\]", null, 4, [["flex-shrink", "2"]]], [".grow", null, 4, [["flex-grow", "1"]]], [".basis-0", null, 4, [["flex-basis", "0"]]], [".basis-\\[14rem\\]", null, 4, [["flex-basis", "14rem"]]], [".-translate-y-1\\/2", null, 4, [["--tw-translate-y", "calc(calc(1 / 2 * 100%) * -1)"], ["translate", "var(--tw-translate-x) var(--tw-translate-y)"]]], [".\\[transform\\:translateY\\(-50\\%\\)\\]", null, 4, [["transform", "translateY(-50%)"]]], [".transform", null, 4, [["transform", "var(--tw-rotate-x, ) var(--tw-rotate-y, ) var(--tw-rotate-z, ) var(--tw-skew-x, ) var(--tw-skew-y, )"]]], [".animate-drop-zone", null, 4, [["animation", "var(--animate-drop-zone)"]]], [".animate-host-pulse", null, 4, [["animation", "var(--animate-host-pulse)"]]], [".animate-pulse", null, 4, [["animation", "var(--animate-pulse)"]]], [".animate-toast-in", null, 4, [["animation", "var(--animate-toast-in)"]]], [".cursor-col-resize", null, 4, [["cursor", "col-resize"]]], [".cursor-default", null, 4, [["cursor", "default"]]], [".cursor-grab", null, 4, [["cursor", "grab"]]], [".cursor-grabbing", null, 4, [["cursor", "grabbing"]]], [".cursor-pointer", null, 4, [["cursor", "pointer"]]], [".cursor-row-resize", null, 4, [["cursor", "row-resize"]]], [".touch-none", null, 4, [["touch-action", "none"]]], [".resize", null, 4, [["resize", "both"]]], [".resize-none", null, 4, [["resize", "none"]]], [".resize-y", null, 4, [["resize", "vertical"]]], [".\\[scrollbar-width\\:none\\]", null, 4, [["scrollbar-width", "none"]]], [".list-disc", null, 4, [["list-style-type", "disc"]]], [".list-none", null, 4, [["list-style-type", "none"]]], [".appearance-none", null, 4, [["appearance", "none"]]], [".grid-cols-8", null, 4, [["grid-template-columns", "repeat(8, minmax(0, 1fr))"]]], [".grid-cols-\\[1fr_auto_1fr\\]", null, 4, [["grid-template-columns", "1fr auto 1fr"]]], [".grid-cols-\\[2\\.5rem_2\\.5rem_0\\.9rem_minmax\\(0\\,1fr\\)\\]", null, 4, [["grid-template-columns", "2.5rem 2.5rem .9rem minmax(0, 1fr)"]]], [".grid-cols-\\[minmax\\(4rem\\,10rem\\)_1fr_auto\\]", null, 4, [["grid-template-columns", "minmax(4rem, 10rem) 1fr auto"]]], [".grid-cols-\\[repeat\\(2\\,minmax\\(0\\,1fr\\)\\)\\]", null, 4, [["grid-template-columns", "repeat(2, minmax(0, 1fr))"]]], [".grid-cols-\\[repeat\\(auto-fit\\,minmax\\(8rem\\,1fr\\)\\)\\]", null, 4, [["grid-template-columns", "repeat(auto-fit, minmax(8rem, 1fr))"]]], [".flex-col", null, 4, [["flex-direction", "column"]]], [".flex-row", null, 4, [["flex-direction", "row"]]], [".flex-wrap", null, 4, [["flex-wrap", "wrap"]]], [".place-items-center", null, 4, [["place-items", "center"]]], [".content-center", null, 4, [["align-content", "center"]]], [".items-baseline", null, 4, [["align-items", "baseline"]]], [".items-center", null, 4, [["align-items", "center"]]], [".items-end", null, 4, [["align-items", "flex-end"]]], [".items-start", null, 4, [["align-items", "flex-start"]]], [".items-stretch", null, 4, [["align-items", "stretch"]]], [".justify-between", null, 4, [["justify-content", "space-between"]]], [".justify-center", null, 4, [["justify-content", "center"]]], [".justify-end", null, 4, [["justify-content", "flex-end"]]], [".justify-start", null, 4, [["justify-content", "flex-start"]]], [".justify-items-center", null, 4, [["justify-items", "center"]]], [".justify-items-start", null, 4, [["justify-items", "start"]]], [".gap-0", null, 4, [["gap", "0"]]], [".gap-0\\.5", null, 4, [["gap", "calc(var(--spacing) * .5)"]]], [".gap-1", null, 4, [["gap", "var(--spacing)"]]], [".gap-1\\.5", null, 4, [["gap", "calc(var(--spacing) * 1.5)"]]], [".gap-2", null, 4, [["gap", "calc(var(--spacing) * 2)"]]], [".gap-3", null, 4, [["gap", "calc(var(--spacing) * 3)"]]], [".gap-4", null, 4, [["gap", "calc(var(--spacing) * 4)"]]], [".gap-6", null, 4, [["gap", "calc(var(--spacing) * 6)"]]], [".gap-\\[0\\.1rem\\]", null, 4, [["gap", ".1rem"]]], [".gap-\\[0\\.2rem\\]", null, 4, [["gap", ".2rem"]]], [".gap-\\[0\\.3rem\\]", null, 4, [["gap", ".3rem"]]], [".gap-\\[0\\.4rem\\]", null, 4, [["gap", ".4rem"]]], [".gap-\\[0\\.05rem\\]", null, 4, [["gap", ".05rem"]]], [".gap-\\[0\\.6rem\\]", null, 4, [["gap", ".6rem"]]], [".gap-\\[0\\.8rem\\]", null, 4, [["gap", ".8rem"]]], [".gap-\\[0\\.15rem\\]", null, 4, [["gap", ".15rem"]]], [".gap-\\[0\\.16rem\\]", null, 4, [["gap", ".16rem"]]], [".gap-\\[0\\.32rem\\]", null, 4, [["gap", ".32rem"]]], [".gap-\\[0\\.35rem\\]", null, 4, [["gap", ".35rem"]]], [".gap-\\[0\\.45rem\\]", null, 4, [["gap", ".45rem"]]], [".gap-\\[0\\.55rem\\]", null, 4, [["gap", ".55rem"]]], [".gap-\\[0\\.65rem\\]", null, 4, [["gap", ".65rem"]]], [".gap-\\[0\\.85rem\\]", null, 4, [["gap", ".85rem"]]], [".gap-\\[2px\\]", null, 4, [["gap", "2px"]]], [".gap-\\[3px\\]", null, 4, [["gap", "3px"]]], [".gap-\\[7px\\]", null, 4, [["gap", "7px"]]], [".gap-\\[13px\\]", null, 4, [["gap", "13px"]]], [":where(.space-y-0\\.5 > :not(:last-child))", null, 4, [["--tw-space-y-reverse", "0"], ["margin-block-start", "calc(calc(var(--spacing) * .5) * var(--tw-space-y-reverse))"], ["margin-block-end", "calc(calc(var(--spacing) * .5) * calc(1 - var(--tw-space-y-reverse)))"]]], [".gap-x-2", null, 4, [["column-gap", "calc(var(--spacing) * 2)"]]], [".gap-x-4", null, 4, [["column-gap", "calc(var(--spacing) * 4)"]]], [".gap-x-\\[0\\.4rem\\]", null, 4, [["column-gap", ".4rem"]]], [".gap-y-1", null, 4, [["row-gap", "var(--spacing)"]]], [".gap-y-\\[0\\.3rem\\]", null, 4, [["row-gap", ".3rem"]]], [".self-center", null, 4, [["align-self", "center"]]], [".self-end", null, 4, [["align-self", "flex-end"]]], [".self-start", null, 4, [["align-self", "flex-start"]]], [".self-stretch", null, 4, [["align-self", "stretch"]]], [".justify-self-start", null, 4, [["justify-self", "flex-start"]]], [".truncate", null, 4, [["text-overflow", "ellipsis"], ["white-space", "nowrap"], ["overflow", "hidden"]]], [".overflow-auto", null, 4, [["overflow", "auto"]]], [".overflow-hidden", null, 4, [["overflow", "hidden"]]], [".overflow-visible", null, 4, [["overflow", "visible"]]], [".overflow-x-auto", null, 4, [["overflow-x", "auto"]]], [".overflow-x-hidden", null, 4, [["overflow-x", "hidden"]]], [".overflow-y-auto", null, 4, [["overflow-y", "auto"]]], [".overflow-y-hidden", null, 4, [["overflow-y", "hidden"]]], [".overscroll-contain", null, 4, [["overscroll-behavior", "contain"]]], [".overscroll-x-contain", null, 4, [["overscroll-behavior-x", "contain"]]], [".rounded, .rounded-\\[0\\.25rem\\]", null, 4, [["border-radius", ".25rem"]]], [".rounded-\\[1\\.5rem\\]", null, 4, [["border-radius", "1.5rem"]]], [".rounded-\\[2px\\]", null, 4, [["border-radius", "2px"]]], [".rounded-\\[3px\\]", null, 4, [["border-radius", "3px"]]], [".rounded-\\[12px\\]", null, 4, [["border-radius", "12px"]]], [".rounded-\\[50\\%\\]", null, 4, [["border-radius", "50%"]]], [".rounded-\\[999px\\]", null, 4, [["border-radius", "999px"]]], [".rounded-\\[calc\\(var\\(--radius\\)\\*2\\)\\]", null, 4, [["border-radius", "calc(var(--radius) * 2)"]]], [".rounded-\\[var\\(--card-radius\\,8px\\)\\]", null, 4, [["border-radius", "var(--card-radius, 8px)"]]], [".rounded-\\[var\\(--card-radius\\,12px\\)\\]", null, 4, [["border-radius", "var(--card-radius, 12px)"]]], [".rounded-full", null, 4, [["border-radius", "3.40282e38px"]]], [".rounded-none", null, 4, [["border-radius", "0"]]], [".rounded-soft", null, 4, [["border-radius", "var(--radius-pane)"]]], [".rounded-ui", null, 4, [["border-radius", "var(--radius)"]]], [".rounded-t-\\[12px\\]", null, 4, [["border-top-left-radius", "12px"], ["border-top-right-radius", "12px"]]], [".rounded-t-none", null, 4, [["border-top-left-radius", "0"], ["border-top-right-radius", "0"]]], [".rounded-br-\\[3px\\]", null, 4, [["border-bottom-right-radius", "3px"]]], [".rounded-bl-\\[3px\\]", null, 4, [["border-bottom-left-radius", "3px"]]], [".rounded-bl-\\[6px\\]", null, 4, [["border-bottom-left-radius", "6px"]]], [".border", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "1px"]]], [".border-0", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "0"]]], [".border-\\[1\\.5px\\]", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "1.5px"]]], [".border-t", null, 4, [["border-top-style", "var(--tw-border-style)"], ["border-top-width", "1px"]]], [".border-r", null, 4, [["border-right-style", "var(--tw-border-style)"], ["border-right-width", "1px"]]], [".border-b", null, 4, [["border-bottom-style", "var(--tw-border-style)"], ["border-bottom-width", "1px"]]], [".border-l", null, 4, [["border-left-style", "var(--tw-border-style)"], ["border-left-width", "1px"]]], [".border-l-\\[3px\\]", null, 4, [["border-left-style", "var(--tw-border-style)"], ["border-left-width", "3px"]]], [".border-solid", null, 4, [["--tw-border-style", "solid"], ["border-style", "solid"]]], [".border-accent", null, 4, [["border-color", "var(--accent)"]]], [".border-overlay-0", null, 4, [["border-color", "var(--overlay-0)"]]], [".border-overlay-1", null, 4, [["border-color", "var(--overlay-1)"]]], [".border-red", null, 4, [["border-color", "var(--red)"]]], [".border-subtext-0", null, 4, [["border-color", "var(--subtext-0)"]]], [".border-surface-1", null, 4, [["border-color", "var(--surface-1)"]]], [".border-teal", null, 4, [["border-color", "var(--teal)"]]], [".border-yellow", null, 4, [["border-color", "var(--yellow)"]]], [".border-l-accent", null, 4, [["border-left-color", "var(--accent)"]]], [".border-l-green", null, 4, [["border-left-color", "var(--green)"]]], [".border-l-red", null, 4, [["border-left-color", "var(--red)"]]], [".border-l-yellow", null, 4, [["border-left-color", "var(--yellow)"]]], [".bg-\\[\\#161616\\]", null, 4, [["background-color", "#161616"]]], [".bg-\\[\\#fff\\]", null, 4, [["background-color", "#fff"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_8\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_8\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 8%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 12%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 15%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_22\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_22\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 22%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--blue\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--blue)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--blue\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--blue) 15%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--green\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--green)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--green\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--green) 9%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_7\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--red)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_7\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--red) 7%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--red)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--red) 9%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_42\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_42\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--surface-1) 42%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_70\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_70\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--surface-1) 70%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--text)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--text) 10%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_8\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--yellow)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_8\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--yellow) 8%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--yellow)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--yellow) 15%,transparent)"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["background-color", "#00000080"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.7\\)\\]", null, 4, [["background-color", "#000000b3"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.55\\)\\]", null, 4, [["background-color", "#0000008c"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.62\\)\\]", null, 4, [["background-color", "#0000009e"]]], [".bg-\\[var\\(--accent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[var\\(--backdrop\\)\\]", null, 4, [["background-color", "var(--backdrop)"]]], [".bg-\\[var\\(--bg\\)\\]", null, 4, [["background-color", "var(--bg)"]]], [".bg-\\[var\\(--card-bg\\)\\]", null, 4, [["background-color", "var(--card-bg)"]]], [".bg-\\[var\\(--picker-bg\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--picker-bg, var(--panel-bg))"]]], [".bg-\\[var\\(--surface-1\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[var\\(--workspace-tools-bg\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--workspace-tools-bg, var(--panel-bg))"]]], [".bg-accent, .bg-accent\\/10", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/10", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 10%, transparent)"]]], [".bg-accent\\/35", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/35", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 35%, transparent)"]]], [".bg-fg", null, 4, [["background-color", "var(--text)"]]], [".bg-green, .bg-green\\/15", null, 4, [["background-color", "var(--green)"]]], [".bg-green\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--green) 15%, transparent)"]]], [".bg-overlay-0", null, 4, [["background-color", "var(--overlay-0)"]]], [".bg-overlay-1", null, 4, [["background-color", "var(--overlay-1)"]]], [".bg-panel-bg", null, 4, [["background-color", "var(--panel-bg)"]]], [".bg-red, .bg-red\\/15", null, 4, [["background-color", "var(--red)"]]], [".bg-red\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--red) 15%, transparent)"]]], [".bg-subtext-0", null, 4, [["background-color", "var(--subtext-0)"]]], [".bg-surface-0", null, 4, [["background-color", "var(--surface-0)"]]], [".bg-surface-1, .bg-surface-1\\/30", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/30", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 30%, transparent)"]]], [".bg-surface-1\\/60", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/60", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 60%, transparent)"]]], [".bg-surface-1\\/70", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/70", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 70%, transparent)"]]], [".bg-transparent", null, 4, [["background-color", "#0000"]]], [".bg-yellow", null, 4, [["background-color", "var(--yellow)"]]], [".object-contain", null, 4, [["object-fit", "contain"]]], [".object-cover", null, 4, [["object-fit", "cover"]]], [".p-0", null, 4, [["padding", "0"]]], [".p-0\\.5", null, 4, [["padding", "calc(var(--spacing) * .5)"]]], [".p-1", null, 4, [["padding", "var(--spacing)"]]], [".p-2", null, 4, [["padding", "calc(var(--spacing) * 2)"]]], [".p-3", null, 4, [["padding", "calc(var(--spacing) * 3)"]]], [".p-4", null, 4, [["padding", "calc(var(--spacing) * 4)"]]], [".p-5", null, 4, [["padding", "calc(var(--spacing) * 5)"]]], [".p-6", null, 4, [["padding", "calc(var(--spacing) * 6)"]]], [".p-\\[0\\.2rem\\]", null, 4, [["padding", ".2rem"]]], [".p-\\[0\\.4rem\\]", null, 4, [["padding", ".4rem"]]], [".p-\\[0\\.5rem\\]", null, 4, [["padding", ".5rem"]]], [".p-\\[0\\.9rem\\]", null, 4, [["padding", ".9rem"]]], [".p-\\[0\\.35rem\\]", null, 4, [["padding", ".35rem"]]], [".p-\\[0\\.45rem\\]", null, 4, [["padding", ".45rem"]]], [".p-\\[0\\.55rem\\]", null, 4, [["padding", ".55rem"]]], [".p-\\[0\\.65rem\\]", null, 4, [["padding", ".65rem"]]], [".p-\\[2px\\]", null, 4, [["padding", "2px"]]], [".px-0", null, 4, [["padding-inline", "0"]]], [".px-1", null, 4, [["padding-inline", "var(--spacing)"]]], [".px-1\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 1.5)"]]], [".px-2", null, 4, [["padding-inline", "calc(var(--spacing) * 2)"]]], [".px-2\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 2.5)"]]], [".px-3", null, 4, [["padding-inline", "calc(var(--spacing) * 3)"]]], [".px-3\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 3.5)"]]], [".px-4", null, 4, [["padding-inline", "calc(var(--spacing) * 4)"]]], [".px-8", null, 4, [["padding-inline", "calc(var(--spacing) * 8)"]]], [".px-\\[0\\.2rem\\]", null, 4, [["padding-inline", ".2rem"]]], [".px-\\[0\\.3rem\\]", null, 4, [["padding-inline", ".3rem"]]], [".px-\\[0\\.4rem\\]", null, 4, [["padding-inline", ".4rem"]]], [".px-\\[0\\.5rem\\]", null, 4, [["padding-inline", ".5rem"]]], [".px-\\[0\\.6rem\\]", null, 4, [["padding-inline", ".6rem"]]], [".px-\\[0\\.7rem\\]", null, 4, [["padding-inline", ".7rem"]]], [".px-\\[0\\.8rem\\]", null, 4, [["padding-inline", ".8rem"]]], [".px-\\[0\\.9rem\\]", null, 4, [["padding-inline", ".9rem"]]], [".px-\\[0\\.26rem\\]", null, 4, [["padding-inline", ".26rem"]]], [".px-\\[0\\.28rem\\]", null, 4, [["padding-inline", ".28rem"]]], [".px-\\[0\\.35rem\\]", null, 4, [["padding-inline", ".35rem"]]], [".px-\\[0\\.42rem\\]", null, 4, [["padding-inline", ".42rem"]]], [".px-\\[0\\.45rem\\]", null, 4, [["padding-inline", ".45rem"]]], [".px-\\[0\\.48rem\\]", null, 4, [["padding-inline", ".48rem"]]], [".px-\\[0\\.55rem\\]", null, 4, [["padding-inline", ".55rem"]]], [".px-\\[0\\.65rem\\]", null, 4, [["padding-inline", ".65rem"]]], [".px-\\[0\\.75rem\\]", null, 4, [["padding-inline", ".75rem"]]], [".px-\\[0\\.85rem\\]", null, 4, [["padding-inline", ".85rem"]]], [".px-\\[1\\.4rem\\]", null, 4, [["padding-inline", "1.4rem"]]], [".px-\\[3px\\]", null, 4, [["padding-inline", "3px"]]], [".px-\\[10px\\]", null, 4, [["padding-inline", "10px"]]], [".py-0", null, 4, [["padding-block", "0"]]], [".py-0\\.5", null, 4, [["padding-block", "calc(var(--spacing) * .5)"]]], [".py-1", null, 4, [["padding-block", "var(--spacing)"]]], [".py-1\\.5", null, 4, [["padding-block", "calc(var(--spacing) * 1.5)"]]], [".py-2", null, 4, [["padding-block", "calc(var(--spacing) * 2)"]]], [".py-3", null, 4, [["padding-block", "calc(var(--spacing) * 3)"]]], [".py-4", null, 4, [["padding-block", "calc(var(--spacing) * 4)"]]], [".py-8", null, 4, [["padding-block", "calc(var(--spacing) * 8)"]]], [".py-\\[0\\.1rem\\]", null, 4, [["padding-block", ".1rem"]]], [".py-\\[0\\.2rem\\]", null, 4, [["padding-block", ".2rem"]]], [".py-\\[0\\.3rem\\]", null, 4, [["padding-block", ".3rem"]]], [".py-\\[0\\.4rem\\]", null, 4, [["padding-block", ".4rem"]]], [".py-\\[0\\.05rem\\]", null, 4, [["padding-block", ".05rem"]]], [".py-\\[0\\.6rem\\]", null, 4, [["padding-block", ".6rem"]]], [".py-\\[0\\.8rem\\]", null, 4, [["padding-block", ".8rem"]]], [".py-\\[0\\.12rem\\]", null, 4, [["padding-block", ".12rem"]]], [".py-\\[0\\.14rem\\]", null, 4, [["padding-block", ".14rem"]]], [".py-\\[0\\.15rem\\]", null, 4, [["padding-block", ".15rem"]]], [".py-\\[0\\.18rem\\]", null, 4, [["padding-block", ".18rem"]]], [".py-\\[0\\.25rem\\]", null, 4, [["padding-block", ".25rem"]]], [".py-\\[0\\.28rem\\]", null, 4, [["padding-block", ".28rem"]]], [".py-\\[0\\.32rem\\]", null, 4, [["padding-block", ".32rem"]]], [".py-\\[0\\.35rem\\]", null, 4, [["padding-block", ".35rem"]]], [".py-\\[0\\.42rem\\]", null, 4, [["padding-block", ".42rem"]]], [".py-\\[0\\.45rem\\]", null, 4, [["padding-block", ".45rem"]]], [".py-\\[0\\.55rem\\]", null, 4, [["padding-block", ".55rem"]]], [".py-\\[0\\.65rem\\]", null, 4, [["padding-block", ".65rem"]]], [".py-\\[2px\\]", null, 4, [["padding-block", "2px"]]], [".py-\\[3px\\]", null, 4, [["padding-block", "3px"]]], [".py-\\[6px\\]", null, 4, [["padding-block", "6px"]]], [".py-px", null, 4, [["padding-block", "1px"]]], [".pt-1", null, 4, [["padding-top", "var(--spacing)"]]], [".pt-2", null, 4, [["padding-top", "calc(var(--spacing) * 2)"]]], [".pt-2\\.5", null, 4, [["padding-top", "calc(var(--spacing) * 2.5)"]]], [".pt-3", null, 4, [["padding-top", "calc(var(--spacing) * 3)"]]], [".pt-4", null, 4, [["padding-top", "calc(var(--spacing) * 4)"]]], [".pt-5", null, 4, [["padding-top", "calc(var(--spacing) * 5)"]]], [".pt-\\[0\\.2rem\\]", null, 4, [["padding-top", ".2rem"]]], [".pt-\\[0\\.4rem\\]", null, 4, [["padding-top", ".4rem"]]], [".pt-\\[0\\.6rem\\]", null, 4, [["padding-top", ".6rem"]]], [".pt-\\[0\\.85rem\\]", null, 4, [["padding-top", ".85rem"]]], [".pt-\\[2px\\]", null, 4, [["padding-top", "2px"]]], [".pt-\\[12vh\\]", null, 4, [["padding-top", "12vh"]]], [".pt-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-top\\)\\)\\]", null, 4, [["padding-top", "max(.5rem, env(safe-area-inset-top))"]]], [".pr-0\\.5", null, 4, [["padding-right", "calc(var(--spacing) * .5)"]]], [".pr-1", null, 4, [["padding-right", "var(--spacing)"]]], [".pr-1\\.5", null, 4, [["padding-right", "calc(var(--spacing) * 1.5)"]]], [".pr-2", null, 4, [["padding-right", "calc(var(--spacing) * 2)"]]], [".pr-3", null, 4, [["padding-right", "calc(var(--spacing) * 3)"]]], [".pr-12", null, 4, [["padding-right", "calc(var(--spacing) * 12)"]]], [".pr-\\[0\\.3rem\\]", null, 4, [["padding-right", ".3rem"]]], [".pr-\\[0\\.6rem\\]", null, 4, [["padding-right", ".6rem"]]], [".pr-\\[0\\.35rem\\]", null, 4, [["padding-right", ".35rem"]]], [".pr-\\[0\\.45rem\\]", null, 4, [["padding-right", ".45rem"]]], [".pr-\\[0\\.55rem\\]", null, 4, [["padding-right", ".55rem"]]], [".pr-\\[3px\\]", null, 4, [["padding-right", "3px"]]], [".pr-\\[env\\(safe-area-inset-right\\)\\]", null, 4, [["padding-right", "env(safe-area-inset-right)"]]], [".pr-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-right\\)\\)\\]", null, 4, [["padding-right", "max(.5rem, env(safe-area-inset-right))"]]], [".pb-1", null, 4, [["padding-bottom", "var(--spacing)"]]], [".pb-2", null, 4, [["padding-bottom", "calc(var(--spacing) * 2)"]]], [".pb-3", null, 4, [["padding-bottom", "calc(var(--spacing) * 3)"]]], [".pb-4", null, 4, [["padding-bottom", "calc(var(--spacing) * 4)"]]], [".pb-8", null, 4, [["padding-bottom", "calc(var(--spacing) * 8)"]]], [".pb-\\[0\\.3rem\\]", null, 4, [["padding-bottom", ".3rem"]]], [".pb-\\[0\\.4rem\\]", null, 4, [["padding-bottom", ".4rem"]]], [".pb-\\[0\\.25rem\\]", null, 4, [["padding-bottom", ".25rem"]]], [".pb-\\[0\\.35rem\\]", null, 4, [["padding-bottom", ".35rem"]]], [".pb-\\[0\\.55rem\\]", null, 4, [["padding-bottom", ".55rem"]]], [".pb-\\[1\\.4rem\\]", null, 4, [["padding-bottom", "1.4rem"]]], [".pb-\\[calc\\(1\\.5rem\\+env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "calc(1.5rem + env(safe-area-inset-bottom))"]]], [".pb-\\[calc\\(1rem\\+env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "calc(1rem + env(safe-area-inset-bottom))"]]], [".pb-\\[env\\(safe-area-inset-bottom\\)\\]", null, 4, [["padding-bottom", "env(safe-area-inset-bottom)"]]], [".pb-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "max(.5rem, env(safe-area-inset-bottom))"]]], [".pl-1", null, 4, [["padding-left", "var(--spacing)"]]], [".pl-1\\.5", null, 4, [["padding-left", "calc(var(--spacing) * 1.5)"]]], [".pl-2", null, 4, [["padding-left", "calc(var(--spacing) * 2)"]]], [".pl-3", null, 4, [["padding-left", "calc(var(--spacing) * 3)"]]], [".pl-4", null, 4, [["padding-left", "calc(var(--spacing) * 4)"]]], [".pl-5", null, 4, [["padding-left", "calc(var(--spacing) * 5)"]]], [".pl-6", null, 4, [["padding-left", "calc(var(--spacing) * 6)"]]], [".pl-\\[0\\.4rem\\]", null, 4, [["padding-left", ".4rem"]]], [".pl-\\[0\\.45rem\\]", null, 4, [["padding-left", ".45rem"]]], [".pl-\\[0\\.75rem\\]", null, 4, [["padding-left", ".75rem"]]], [".pl-\\[0\\.85rem\\]", null, 4, [["padding-left", ".85rem"]]], [".pl-\\[1\\.2rem\\]", null, 4, [["padding-left", "1.2rem"]]], [".pl-\\[1\\.55rem\\]", null, 4, [["padding-left", "1.55rem"]]], [".pl-\\[1\\.075rem\\]", null, 4, [["padding-left", "1.075rem"]]], [".pl-\\[1\\.525rem\\]", null, 4, [["padding-left", "1.525rem"]]], [".pl-\\[1\\.875rem\\]", null, 4, [["padding-left", "1.875rem"]]], [".pl-\\[85px\\]", null, 4, [["padding-left", "85px"]]], [".pl-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["padding-left", "max(.5rem, env(safe-area-inset-left))"]]], [".pl-\\[max\\(0\\.25rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["padding-left", "max(.25rem, env(safe-area-inset-left))"]]], [".text-center", null, 4, [["text-align", "center"]]], [".text-left", null, 4, [["text-align", "left"]]], [".text-right", null, 4, [["text-align", "right"]]], [".\\[font-family\\:inherit\\]", null, 4, [["font-family", "inherit"]]], [".\\[font-family\\:ui-monospace\\,SFMono-Regular\\,Menlo\\,monospace\\]", null, 4, [["font-family", "ui-monospace, SFMono-Regular, Menlo, monospace"]]], [".\\[font-family\\:var\\(--font-mono\\)\\], .font-mono", null, 4, [["font-family", "var(--font-mono)"]]], [".text-sm", null, 4, [["font-size", "var(--text-sm)"], ["line-height", "var(--tw-leading, var(--text-sm--line-height))"]]], [".text-xs", null, 4, [["font-size", "var(--text-xs)"], ["line-height", "var(--tw-leading, var(--text-xs--line-height))"]]], [".\\[font-size\\:inherit\\]", null, 4, [["font-size", "inherit"]]], [".text-\\[0\\.6rem\\]", null, 4, [["font-size", ".6rem"]]], [".text-\\[0\\.7rem\\]", null, 4, [["font-size", ".7rem"]]], [".text-\\[0\\.8em\\]", null, 4, [["font-size", ".8em"]]], [".text-\\[0\\.8rem\\]", null, 4, [["font-size", ".8rem"]]], [".text-\\[0\\.9em\\]", null, 4, [["font-size", ".9em"]]], [".text-\\[0\\.9rem\\]", null, 4, [["font-size", ".9rem"]]], [".text-\\[0\\.54rem\\]", null, 4, [["font-size", ".54rem"]]], [".text-\\[0\\.58rem\\]", null, 4, [["font-size", ".58rem"]]], [".text-\\[0\\.62rem\\]", null, 4, [["font-size", ".62rem"]]], [".text-\\[0\\.63rem\\]", null, 4, [["font-size", ".63rem"]]], [".text-\\[0\\.64rem\\]", null, 4, [["font-size", ".64rem"]]], [".text-\\[0\\.65rem\\]", null, 4, [["font-size", ".65rem"]]], [".text-\\[0\\.66rem\\]", null, 4, [["font-size", ".66rem"]]], [".text-\\[0\\.66rem\\]\\!", null, 4, [["font-size", ".66rem", 1]]], [".text-\\[0\\.68rem\\]", null, 4, [["font-size", ".68rem"]]], [".text-\\[0\\.72rem\\]", null, 4, [["font-size", ".72rem"]]], [".text-\\[0\\.74rem\\]", null, 4, [["font-size", ".74rem"]]], [".text-\\[0\\.75rem\\]", null, 4, [["font-size", ".75rem"]]], [".text-\\[0\\.76rem\\]", null, 4, [["font-size", ".76rem"]]], [".text-\\[0\\.77rem\\]", null, 4, [["font-size", ".77rem"]]], [".text-\\[0\\.78rem\\]", null, 4, [["font-size", ".78rem"]]], [".text-\\[0\\.82rem\\]", null, 4, [["font-size", ".82rem"]]], [".text-\\[0\\.83rem\\]", null, 4, [["font-size", ".83rem"]]], [".text-\\[0\\.85rem\\]", null, 4, [["font-size", ".85rem"]]], [".text-\\[0\\.88rem\\]", null, 4, [["font-size", ".88rem"]]], [".text-\\[0\\.95rem\\]", null, 4, [["font-size", ".95rem"]]], [".text-\\[0\\.875rem\\]", null, 4, [["font-size", ".875rem"]]], [".text-\\[1\\.1rem\\]", null, 4, [["font-size", "1.1rem"]]], [".text-\\[1\\.4em\\]", null, 4, [["font-size", "1.4em"]]], [".text-\\[1\\.6rem\\]", null, 4, [["font-size", "1.6rem"]]], [".text-\\[1\\.15rem\\]", null, 4, [["font-size", "1.15rem"]]], [".text-\\[1rem\\]", null, 4, [["font-size", "1rem"]]], [".text-\\[2\\.4rem\\]", null, 4, [["font-size", "2.4rem"]]], [".text-\\[9px\\]", null, 4, [["font-size", "9px"]]], [".text-\\[10px\\]", null, 4, [["font-size", "10px"]]], [".text-\\[11px\\]", null, 4, [["font-size", "11px"]]], [".text-\\[12\\.5px\\]", null, 4, [["font-size", "12.5px"]]], [".text-\\[12px\\]", null, 4, [["font-size", "12px"]]], [".text-\\[13px\\]", null, 4, [["font-size", "13px"]]], [".text-\\[14px\\]", null, 4, [["font-size", "14px"]]], [".text-\\[calc\\(0\\.95rem\\*var\\(--chat-font-scale\\,1\\)\\)\\]", null, 4, [["font-size", "calc(.95rem * var(--chat-font-scale, 1))"]]], [".text-\\[length\\:calc\\(11px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["font-size", "calc(11px * var(--zoom, 1))"]]], [".text-\\[length\\:calc\\(13px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["font-size", "calc(13px * var(--zoom, 1))"]]], [".leading-4", null, 4, [["--tw-leading", "calc(var(--spacing) * 4)"], ["line-height", "calc(var(--spacing) * 4)"]]], [".leading-\\[1\\.1\\]", null, 4, [["--tw-leading", "1.1"], ["line-height", "1.1"]]], [".leading-\\[1\\.2\\]", null, 4, [["--tw-leading", "1.2"], ["line-height", "1.2"]]], [".leading-\\[1\\.3\\]", null, 4, [["--tw-leading", "1.3"], ["line-height", "1.3"]]], [".leading-\\[1\\.4\\]", null, 4, [["--tw-leading", "1.4"], ["line-height", "1.4"]]], [".leading-\\[1\\.5\\]", null, 4, [["--tw-leading", "1.5"], ["line-height", "1.5"]]], [".leading-\\[1\\.6\\]", null, 4, [["--tw-leading", "1.6"], ["line-height", "1.6"]]], [".leading-\\[1\\.45\\]", null, 4, [["--tw-leading", "1.45"], ["line-height", "1.45"]]], [".leading-\\[18px\\]", null, 4, [["--tw-leading", "18px"], ["line-height", "18px"]]], [".leading-none", null, 4, [["--tw-leading", "1"], ["line-height", "1"]]], [".leading-relaxed", null, 4, [["--tw-leading", "var(--leading-relaxed)"], ["line-height", "var(--leading-relaxed)"]]], [".leading-tight", null, 4, [["--tw-leading", "var(--leading-tight)"], ["line-height", "var(--leading-tight)"]]], [".\\[line-height\\:inherit\\]", null, 4, [["line-height", "inherit"]]], [".font-bold", null, 4, [["--tw-font-weight", "var(--font-weight-bold)"], ["font-weight", "var(--font-weight-bold)"]]], [".font-medium", null, 4, [["--tw-font-weight", "var(--font-weight-medium)"], ["font-weight", "var(--font-weight-medium)"]]], [".font-normal", null, 4, [["--tw-font-weight", "var(--font-weight-normal)"], ["font-weight", "var(--font-weight-normal)"]]], [".font-semibold", null, 4, [["--tw-font-weight", "var(--font-weight-semibold)"], ["font-weight", "var(--font-weight-semibold)"]]], [".\\[font-weight\\:inherit\\]", null, 4, [["font-weight", "inherit"]]], [".tracking-\\[-0\\.02em\\]", null, 4, [["--tw-tracking", "-.02em"], ["letter-spacing", "-.02em"]]], [".tracking-\\[0\\.03em\\]", null, 4, [["--tw-tracking", ".03em"], ["letter-spacing", ".03em"]]], [".tracking-\\[0\\.04em\\]", null, 4, [["--tw-tracking", ".04em"], ["letter-spacing", ".04em"]]], [".tracking-\\[0\\.06em\\]", null, 4, [["--tw-tracking", ".06em"], ["letter-spacing", ".06em"]]], [".tracking-\\[0\\.08em\\]", null, 4, [["--tw-tracking", ".08em"], ["letter-spacing", ".08em"]]], [".tracking-\\[0\\.09em\\]", null, 4, [["--tw-tracking", ".09em"], ["letter-spacing", ".09em"]]], [".tracking-\\[0\\.22em\\]", null, 4, [["--tw-tracking", ".22em"], ["letter-spacing", ".22em"]]], [".tracking-normal", null, 4, [["--tw-tracking", "var(--tracking-normal)"], ["letter-spacing", "var(--tracking-normal)"]]], [".tracking-wide", null, 4, [["--tw-tracking", "var(--tracking-wide)"], ["letter-spacing", "var(--tracking-wide)"]]], [".\\[overflow-wrap\\:anywhere\\]", null, 4, [["overflow-wrap", "anywhere"]]], [".break-words", null, 4, [["overflow-wrap", "break-word"]]], [".\\[word-break\\:break-word\\]", null, 4, [["word-break", "break-word"]]], [".text-ellipsis", null, 4, [["text-overflow", "ellipsis"]]], [".whitespace-normal", null, 4, [["white-space", "normal"]]], [".whitespace-nowrap", null, 4, [["white-space", "nowrap"]]], [".whitespace-pre", null, 4, [["white-space", "pre"]]], [".whitespace-pre-wrap", null, 4, [["white-space", "pre-wrap"]]], [".\\[tab-size\\:2\\]", null, 4, [["tab-size", "2"]]], [".text-\\[color\\:var\\(--git-muted\\)\\]", null, 4, [["color", "var(--git-muted)"]]], [".text-\\[var\\(--subtext-0\\)\\]", null, 4, [["color", "var(--subtext-0)"]]], [".text-\\[var\\(--text\\)\\]", null, 4, [["color", "var(--text)"]]], [".text-accent", null, 4, [["color", "var(--accent)"]]], [".text-blue", null, 4, [["color", "var(--blue)"]]], [".text-current", null, 4, [["color", "currentColor"]]], [".text-fg", null, 4, [["color", "var(--text)"]]], [".text-green", null, 4, [["color", "var(--green)"]]], [".text-inherit", null, 4, [["color", "inherit"]]], [".text-mauve", null, 4, [["color", "var(--mauve)"]]], [".text-overlay-0", null, 4, [["color", "var(--overlay-0)"]]], [".text-overlay-1", null, 4, [["color", "var(--overlay-1)"]]], [".text-panel-bg", null, 4, [["color", "var(--panel-bg)"]]], [".text-peach", null, 4, [["color", "var(--peach)"]]], [".text-red", null, 4, [["color", "var(--red)"]]], [".text-red\\!", null, 4, [["color", "var(--red)", 1]]], [".text-subtext-0", null, 4, [["color", "var(--subtext-0)"]]], [".text-yellow", null, 4, [["color", "var(--yellow)"]]], [".capitalize", null, 4, [["text-transform", "capitalize"]]], [".normal-case", null, 4, [["text-transform", "none"]]], [".uppercase", null, 4, [["text-transform", "uppercase"]]], [".italic", null, 4, [["font-style", "italic"]]], [".not-italic", null, 4, [["font-style", "normal"]]], [".tabular-nums", null, 4, [["--tw-numeric-spacing", "tabular-nums"], ["font-variant-numeric", "var(--tw-ordinal, ) var(--tw-slashed-zero, ) var(--tw-numeric-figure, ) var(--tw-numeric-spacing, ) var(--tw-numeric-fraction, )"]]], [".line-through", null, 4, [["text-decoration-line", "line-through"]]], [".no-underline", null, 4, [["text-decoration-line", "none"]]], [".underline", null, 4, [["text-decoration-line", "underline"]]], [".opacity-0", null, 4, [["opacity", "0"]]], [".opacity-40", null, 4, [["opacity", ".4"]]], [".opacity-60", null, 4, [["opacity", ".6"]]], [".opacity-70", null, 4, [["opacity", ".7"]]], [".opacity-75", null, 4, [["opacity", ".75"]]], [".opacity-80", null, 4, [["opacity", ".8"]]], [".opacity-100", null, 4, [["opacity", "1"]]], [".opacity-\\[0\\.72\\]", null, 4, [["opacity", ".72"]]], [".shadow", null, 4, [["--tw-shadow", "0 1px 3px 0 var(--tw-shadow-color, #0000001a), 0 1px 2px -1px var(--tw-shadow-color, #0000001a)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_1px_4px_rgba\\(0\\,0\\,0\\,0\\.4\\)\\]", null, 4, [["--tw-shadow", "0 1px 4px var(--tw-shadow-color, #0006)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_2px_8px_rgba\\(0\\,0\\,0\\,0\\.4\\)\\]", null, 4, [["--tw-shadow", "0 2px 8px var(--tw-shadow-color, #0006)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_2px_8px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 2px 8px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_6px_20px_rgba\\(0\\,0\\,0\\,0\\.3\\)\\]", null, 4, [["--tw-shadow", "0 6px 20px var(--tw-shadow-color, #0000004d)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_24px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 8px 24px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_24px_rgba\\(0\\,0\\,0\\,0\\.45\\)\\]", null, 4, [["--tw-shadow", "0 8px 24px var(--tw-shadow-color, #00000073)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_32px_rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["--tw-shadow", "0 8px 32px var(--tw-shadow-color, #00000080)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_32px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 8px 32px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_12px_32px_rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["--tw-shadow", "0 12px 32px var(--tw-shadow-color, #00000080)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_16px_48px_rgba\\(0\\,0\\,0\\,0\\.55\\)\\]", null, 4, [["--tw-shadow", "0 16px 48px var(--tw-shadow-color, #0000008c)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[inset_0_0_24px_var\\(--accent\\)\\]", null, 4, [["--tw-shadow", "inset 0 0 24px var(--tw-shadow-color, var(--accent))"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-lg", null, 4, [["--tw-shadow", "0 10px 15px -3px var(--tw-shadow-color, #0000001a), 0 4px 6px -4px var(--tw-shadow-color, #0000001a)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".ring", null, 4, [["--tw-ring-shadow", "var(--tw-ring-inset, ) 0 0 0 calc(1px + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".\\[box-shadow\\:0_1px_2px_rgba\\(0\\,0\\,0\\,0\\.3\\)\\]", null, 4, [["box-shadow", "0 1px 2px #0000004d"]]], [".\\[box-shadow\\:0_4px_14px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["box-shadow", "0 4px 14px #00000059"]]], [".\\[box-shadow\\:none\\]", null, 4, [["box-shadow", "none"]]], [".\\[outline\\:none\\]", null, 4, [["outline", "none"]]], [".outline, .outline-1", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".outline-2", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "2px"]]], [".outline-accent", null, 4, [["outline-color", "var(--accent)"]]], [".blur", null, 4, [["--tw-blur", "blur(8px)"], ["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".\\!filter", null, 4, [["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )", 1]]], [".\\[filter\\:drop-shadow\\(0_6px_10px_rgba\\(0\\,0\\,0\\,0\\.45\\)\\)\\]", null, 4, [["filter", "drop-shadow(0 6px 10px #00000073)"]]], [".filter", null, 4, [["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".backdrop-blur-xl", null, 4, [["--tw-backdrop-blur", "blur(var(--blur-xl))"], ["-webkit-backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"], ["backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"]]], [".backdrop-saturate-150", null, 4, [["--tw-backdrop-saturate", "saturate(150%)"], ["-webkit-backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"], ["backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"]]], [".transition", null, 4, [["transition-property", "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from, --tw-gradient-via, --tw-gradient-to, opacity, box-shadow, transform, translate, scale, rotate, filter, -webkit-backdrop-filter, backdrop-filter, display, content-visibility, overlay, pointer-events"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".transition-\\[left\\,top\\,width\\,height\\]", null, 4, [["transition-property", "left, top, width, height"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".transition-opacity", null, 4, [["transition-property", "opacity"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".duration-150", null, 4, [["--tw-duration", ".15s"], ["transition-duration", ".15s"]]], [".ease-out", null, 4, [["--tw-ease", "var(--ease-out)"], ["transition-timing-function", "var(--ease-out)"]]], [".outline-none", null, 4, [["--tw-outline-style", "none"], ["outline-style", "none"]]], [".outline-solid", null, 4, [["--tw-outline-style", "solid"], ["outline-style", "solid"]]], [".select-none", null, 4, [["-webkit-user-select", "none"], ["user-select", "none"]]], [".select-text", null, 4, [["-webkit-user-select", "text"], ["user-select", "text"]]], [".\\[--panel-bg\\:var\\(--surface-dim\\)\\]", null, 4, [["--panel-bg", "var(--surface-dim)"]]], [".\\[--picker-bg\\:var\\(--surface-0\\)\\]", null, 4, [["--picker-bg", "var(--surface-0)"]]], [".\\[--radius\\:var\\(--radius-pane\\)\\]", null, 4, [["--radius", "var(--radius-pane)"]]], [".\\[--workspace-tools-bg\\:transparent\\]", null, 4, [["--workspace-tools-bg", "transparent"]]], [".\\[-webkit-box-orient\\:vertical\\]", null, 4, [["-webkit-box-orient", "vertical"]]], [".\\[-webkit-line-clamp\\:3\\]", null, 4, [["-webkit-line-clamp", "3"]]], [".\\[-webkit-touch-callout\\:none\\]", null, 4, [["-webkit-touch-callout", "none"]]], [".\\[background\\:none\\]", null, 4, [["background", "none"]]], [".\\[border-left\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-left", "1px solid var(--git-border)"]]], [".\\[border-top\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-top", "1px solid var(--git-border)"]]], [".\\[border\\:0\\]", null, 4, [["border", "0"]]], [".\\[border\\:none\\]", null, 4, [["border", "none"]]], [".\\[font\\:1\\.15rem\\/1_var\\(--font-mono\\)\\]", null, 4, [["font", "1.15rem/1 var(--font-mono)"]]], [".\\[font\\:1rem\\/1\\.2_var\\(--font-mono\\)\\]", null, 4, [["font", "1rem/1.2 var(--font-mono)"]]], [".\\[font\\:inherit\\]", null, 4, [["font", "inherit"]]], [".\\[transition\\:background_0\\.1s_ease\\]", null, 4, [["transition", "background .1s"]]], [".\\[transition\\:background_0\\.12s_ease\\]", null, 4, [["transition", "background .12s"]]], [".\\[transition\\:background_0\\.15s_ease\\]", null, 4, [["transition", "background .15s"]]], [".\\[transition\\:color_0\\.1s_ease\\,background_0\\.1s_ease\\]", null, 4, [["transition", "color .1s, background .1s"]]], [".\\[transition\\:color_0\\.12s_ease\\,background_0\\.12s_ease\\]", null, 4, [["transition", "color .12s, background .12s"]]], [".\\[transition\\:color_0\\.15s_ease\\]", null, 4, [["transition", "color .15s"]]], [".\\[transition\\:opacity_0\\.12s_ease\\]", null, 4, [["transition", "opacity .12s"]]], [".\\[transition\\:transform_0\\.15s_ease\\,background_0\\.15s_ease\\]", null, 4, [["transition", "transform .15s, background .15s"]]], [".not-has-\\[\\[data-setting-row\\]\\]\\:hidden:not(:has([data-setting-row]))", null, 4, [["display", "none"]]], [".group-focus-within\\:flex:is(:where(.group):focus-within *)", null, 4, [["display", "flex"]]], [".group-focus-within\\/row\\:opacity-100:is(:where(.group\\/row):focus-within *)", null, 4, [["opacity", "1"]]], [".group-hover\\:flex:is(:where(.group):hover *)", null, 4, [["display", "flex"]]], [".group-hover\\:opacity-100:is(:where(.group):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/line\\:opacity-90:is(:where(.group\\/line):hover *)", null, 4, [["opacity", ".9"]]], [".group-hover\\/ph\\:opacity-100:is(:where(.group\\/ph):hover *), .group-hover\\/row\\:opacity-100:is(:where(.group\\/row):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/submenu\\:block:is(:where(.group\\/submenu):hover *)", null, 4, [["display", "block"]]], [".group-hover\\/tab\\:opacity-0:is(:where(.group\\/tab):hover *)", null, 4, [["opacity", "0"]]], [".group-hover\\/tab\\:opacity-100:is(:where(.group\\/tab):hover *)", null, 4, [["opacity", "1"]]], [".group-focus\\/tree\\:ring-1:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-shadow", "var(--tw-ring-inset, ) 0 0 0 calc(1px + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".group-focus\\/tree\\:ring-overlay-1:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-color", "var(--overlay-1)"]]], [".group-focus\\/tree\\:ring-inset:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-inset", "inset"]]], ['.group-aria-checked\\:\\[transform\\:translateX\\(1\\.1rem\\)\\]:is(:where(.group)[aria-checked="true"] *)', null, 4, [["transform", "translateX(1.1rem)"]]], ['.group-aria-checked\\:border-accent:is(:where(.group)[aria-checked="true"] *)', null, 4, [["border-color", "var(--accent)"]]], ['.group-aria-checked\\:bg-accent:is(:where(.group)[aria-checked="true"] *)', null, 4, [["background-color", "var(--accent)"]]], ['.group-aria-checked\\:bg-panel-bg:is(:where(.group)[aria-checked="true"] *)', null, 4, [["background-color", "var(--panel-bg)"]]], ['.group-aria-checked\\:text-accent:is(:where(.group)[aria-checked="true"] *), .group-aria-\\[checked\\=false\\]\\:text-accent:is(:where(.group)[aria-checked="false"] *)', null, 4, [["color", "var(--accent)"]]], [".placeholder\\:text-subtext-0::placeholder", null, 4, [["color", "var(--subtext-0)"]]], [".before\\:absolute:before", null, 4, [["content", "var(--tw-content)"], ["position", "absolute"]]], [".before\\:top-\\[0\\.15rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["top", ".15rem"]]], [".before\\:left-\\[0\\.15rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["left", ".15rem"]]], [".before\\:h-\\[0\\.95rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["height", ".95rem"]]], [".before\\:w-\\[0\\.95rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["width", ".95rem"]]], [".before\\:rounded-full:before", null, 4, [["content", "var(--tw-content)"], ["border-radius", "3.40282e38px"]]], [".before\\:bg-fg:before", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--text)"]]], [".before\\:content-\\[\\'\\'\\]:before", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".before\\:\\[transition\\:transform_0\\.12s_ease\\]:before", null, 4, [["content", "var(--tw-content)"], ["transition", "transform .12s"]]], [".after\\:absolute:after", null, 4, [["content", "var(--tw-content)"], ["position", "absolute"]]], [".after\\:inset-0:after", null, 4, [["content", "var(--tw-content)"], ["inset", "0"]]], [".after\\:inset-x-0:after", null, 4, [["content", "var(--tw-content)"], ["inset-inline", "0"]]], [".after\\:-inset-y-2:after", null, 4, [["content", "var(--tw-content)"], ["inset-block", "calc(var(--spacing) * -2)"]]], [".after\\:m-auto:after", null, 4, [["content", "var(--tw-content)"], ["margin", "auto"]]], [".after\\:h-8:after", null, 4, [["content", "var(--tw-content)"], ["height", "calc(var(--spacing) * 8)"]]], [".after\\:h-12:after", null, 4, [["content", "var(--tw-content)"], ["height", "calc(var(--spacing) * 12)"]]], [".after\\:h-\\[3px\\]:after", null, 4, [["content", "var(--tw-content)"], ["height", "3px"]]], [".after\\:w-8:after", null, 4, [["content", "var(--tw-content)"], ["width", "calc(var(--spacing) * 8)"]]], [".after\\:w-\\[3px\\]:after", null, 4, [["content", "var(--tw-content)"], ["width", "3px"]]], [".after\\:rounded-full:after", null, 4, [["content", "var(--tw-content)"], ["border-radius", "3.40282e38px"]]], [".after\\:bg-transparent:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "#0000"]]], [".after\\:content-\\[\\'\\'\\]:after", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".last\\:border-b-0:last-child", null, 4, [["border-bottom-style", "var(--tw-border-style)"], ["border-bottom-width", "0"]]], [".checked\\:bg-accent:checked", null, 4, [["background-color", "var(--accent)"]]], [".checked\\:before\\:translate-x-\\[1rem\\]:checked:before", null, 4, [["content", "var(--tw-content)"], ["--tw-translate-x", "1rem"], ["translate", "var(--tw-translate-x) var(--tw-translate-y)"]]], [".checked\\:before\\:bg-panel-bg:checked:before", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--panel-bg)"]]], [".focus-within\\:bg-surface-1:focus-within", null, 4, [["background-color", "var(--surface-1)"]]], [".focus-within\\:outline:focus-within, .focus-within\\:outline-1:focus-within", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus-within\\:outline-fg:focus-within", null, 4, [["outline-color", "var(--text)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 12%,transparent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 15%,transparent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]:hover", null, 4, [["background-color", "var(--text)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--text) 10%,var(--panel-bg))"]]], [".hover\\:bg-\\[var\\(--surface-0\\)\\]:hover", null, 4, [["background-color", "var(--surface-0)"]]], [".hover\\:bg-accent:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-overlay-0:hover", null, 4, [["background-color", "var(--overlay-0)"]]], [".hover\\:bg-panel-bg:hover", null, 4, [["background-color", "var(--panel-bg)"]]], [".hover\\:bg-surface-0:hover", null, 4, [["background-color", "var(--surface-0)"]]], [".hover\\:bg-surface-1:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".hover\\:bg-transparent:hover", null, 4, [["background-color", "#0000"]]], [".hover\\:text-accent:hover", null, 4, [["color", "var(--accent)"]]], [".hover\\:text-fg:hover", null, 4, [["color", "var(--text)"]]], [".hover\\:text-inherit:hover", null, 4, [["color", "inherit"]]], [".hover\\:text-overlay-0:hover", null, 4, [["color", "var(--overlay-0)"]]], [".hover\\:text-panel-bg:hover", null, 4, [["color", "var(--panel-bg)"]]], [".hover\\:text-red:hover", null, 4, [["color", "var(--red)"]]], [".hover\\:text-subtext-0:hover", null, 4, [["color", "var(--subtext-0)"]]], [".hover\\:text-yellow:hover", null, 4, [["color", "var(--yellow)"]]], [".hover\\:underline:hover", null, 4, [["text-decoration-line", "underline"]]], [".hover\\:opacity-60:hover", null, 4, [["opacity", ".6"]]], [".hover\\:opacity-100\\!:hover", null, 4, [["opacity", "1", 1]]], [".hover\\:opacity-\\[0\\.85\\]:hover", null, 4, [["opacity", ".85"]]], [".hover\\:brightness-110:hover", null, 4, [["--tw-brightness", "brightness(110%)"], ["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".hover\\:\\[filter\\:brightness\\(1\\.08\\)\\]:hover", null, 4, [["filter", "brightness(1.08)"]]], [".hover\\:after\\:bg-overlay-1:hover:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--overlay-1)"]]], [".focus\\:\\[outline\\:1px_solid_var\\(--accent\\)\\]:focus", null, 4, [["outline", "1px solid var(--accent)"]]], [".focus\\:outline-none:focus", null, 4, [["--tw-outline-style", "none"], ["outline-style", "none"]]], [".focus-visible\\:bg-accent:focus-visible", null, 4, [["background-color", "var(--accent)"]]], [".focus-visible\\:bg-surface-0:focus-visible", null, 4, [["background-color", "var(--surface-0)"]]], [".focus-visible\\:bg-surface-1:focus-visible", null, 4, [["background-color", "var(--surface-1)"]]], [".focus-visible\\:text-accent:focus-visible", null, 4, [["color", "var(--accent)"]]], [".focus-visible\\:text-fg:focus-visible", null, 4, [["color", "var(--text)"]]], [".focus-visible\\:text-panel-bg:focus-visible", null, 4, [["color", "var(--panel-bg)"]]], [".focus-visible\\:text-red:focus-visible", null, 4, [["color", "var(--red)"]]], [".focus-visible\\:text-yellow:focus-visible", null, 4, [["color", "var(--yellow)"]]], [".focus-visible\\:underline:focus-visible", null, 4, [["text-decoration-line", "underline"]]], [".focus-visible\\:opacity-100:focus-visible", null, 4, [["opacity", "1"]]], [".focus-visible\\:\\[outline\\:1px_solid_var\\(--accent\\)\\]:focus-visible", null, 4, [["outline", "1px solid var(--accent)"]]], [".focus-visible\\:\\[outline\\:1px_solid_var\\(--overlay-1\\)\\]:focus-visible", null, 4, [["outline", "1px solid var(--overlay-1)"]]], [".focus-visible\\:\\[outline\\:2px_solid_var\\(--accent\\)\\]:focus-visible", null, 4, [["outline", "2px solid var(--accent)"]]], [".focus-visible\\:outline:focus-visible, .focus-visible\\:outline-1:focus-visible", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus-visible\\:\\[outline-offset\\:-1px\\]:focus-visible", null, 4, [["outline-offset", "-1px"]]], [".focus-visible\\:\\[outline-offset\\:-2px\\]:focus-visible", null, 4, [["outline-offset", "-2px"]]], [".focus-visible\\:\\[outline-offset\\:2px\\]:focus-visible", null, 4, [["outline-offset", "2px"]]], [".focus-visible\\:outline-offset-1:focus-visible", null, 4, [["outline-offset", "1px"]]], [".focus-visible\\:outline-fg:focus-visible", null, 4, [["outline-color", "var(--text)"]]], [".focus-visible\\:after\\:bg-accent:focus-visible:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--accent)"]]], [".active\\:cursor-grabbing:active", null, 4, [["cursor", "grabbing"]]], [".active\\:bg-surface-1:active", null, 4, [["background-color", "var(--surface-1)"]]], [".active\\:text-fg:active", null, 4, [["color", "var(--text)"]]], [".active\\:after\\:bg-accent:active:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--accent)"]]], [".enabled\\:hover\\:bg-surface-1:enabled:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".enabled\\:hover\\:text-fg:enabled:hover", null, 4, [["color", "var(--text)"]]], [".disabled\\:cursor-default:disabled", null, 4, [["cursor", "default"]]], [".disabled\\:cursor-not-allowed:disabled", null, 4, [["cursor", "not-allowed"]]], [".disabled\\:cursor-not-allowed\\!:disabled", null, 4, [["cursor", "not-allowed", 1]]], [".disabled\\:cursor-wait:disabled", null, 4, [["cursor", "wait"]]], [".disabled\\:bg-transparent:disabled", null, 4, [["background-color", "#0000"]]], [".disabled\\:text-fg:disabled", null, 4, [["color", "var(--text)"]]], [".disabled\\:opacity-40:disabled", null, 4, [["opacity", ".4"]]], [".disabled\\:opacity-50:disabled", null, 4, [["opacity", ".5"]]], [".disabled\\:opacity-60:disabled", null, 4, [["opacity", ".6"]]], [".disabled\\:opacity-\\[0\\.45\\]:disabled", null, 4, [["opacity", ".45"]]], [".disabled\\:opacity-\\[0\\.55\\]:disabled", null, 4, [["opacity", ".55"]]], [":where(.app--mac-desktop) .in-\\[\\.app--mac-desktop\\]\\:pl-\\[84px\\]", null, 4, [["padding-left", "84px"]]], [".has-\\[\\:checked\\]\\:bg-surface-0:has(:checked)", null, 4, [["background-color", "var(--surface-0)"]]], [".has-\\[\\:checked\\]\\:text-fg:has(:checked)", null, 4, [["color", "var(--text)"]]], [".has-\\[\\:focus-visible\\]\\:bg-surface-0:has(:focus-visible)", null, 4, [["background-color", "var(--surface-0)"]]], ['.aria-disabled\\:cursor-not-allowed[aria-disabled="true"]', null, 4, [["cursor", "not-allowed"]]], ['.aria-disabled\\:opacity-40[aria-disabled="true"]', null, 4, [["opacity", ".4"]]], ['.aria-expanded\\:bg-surface-1[aria-expanded="true"]', null, 4, [["background-color", "var(--surface-1)"]]], ['.aria-expanded\\:opacity-100[aria-expanded="true"]', null, 4, [["opacity", "1"]]], ['.aria-pressed\\:bg-surface-0[aria-pressed="true"]', null, 4, [["background-color", "var(--surface-0)"]]], ['.aria-pressed\\:text-fg[aria-pressed="true"]', null, 4, [["color", "var(--text)"]]], [".motion-reduce\\:animate-none", ["(prefers-reduced-motion: reduce)"], 4, [["animation", "none"]]], [".max-\\[900px\\]\\:hidden", ["not all and (min-width: 900px)"], 4, [["display", "none"]]], [".max-\\[700px\\]\\:hidden", ["not all and (min-width: 700px)"], 4, [["display", "none"]]], [".max-\\[700px\\]\\:size-11", ["not all and (min-width: 700px)"], 4, [["width", "calc(var(--spacing) * 11)"], ["height", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:h-9", ["not all and (min-width: 700px)"], 4, [["height", "calc(var(--spacing) * 9)"]]], [".max-\\[700px\\]\\:h-12", ["not all and (min-width: 700px)"], 4, [["height", "calc(var(--spacing) * 12)"]]], [".max-\\[700px\\]\\:min-h-9", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 9)"]]], [".max-\\[700px\\]\\:min-h-11", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:w-24", ["not all and (min-width: 700px)"], 4, [["width", "calc(var(--spacing) * 24)"]]], [".max-\\[700px\\]\\:min-w-11", ["not all and (min-width: 700px)"], 4, [["min-width", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:flex-1", ["not all and (min-width: 700px)"], 4, [["flex", "1"]]], [".max-\\[700px\\]\\:flex-\\[1_1_6rem\\]", ["not all and (min-width: 700px)"], 4, [["flex", "6rem"]]], [".max-\\[700px\\]\\:flex-\\[1_1_100\\%\\]", ["not all and (min-width: 700px)"], 4, [["flex", "100%"]]], [".max-\\[700px\\]\\:basis-56", ["not all and (min-width: 700px)"], 4, [["flex-basis", "calc(var(--spacing) * 56)"]]], [".max-\\[700px\\]\\:basis-full", ["not all and (min-width: 700px)"], 4, [["flex-basis", "100%"]]], [".max-\\[700px\\]\\:flex-wrap", ["not all and (min-width: 700px)"], 4, [["flex-wrap", "wrap"]]], [".max-\\[700px\\]\\:gap-y-2", ["not all and (min-width: 700px)"], 4, [["row-gap", "calc(var(--spacing) * 2)"]]], [".min-\\[701px\\]\\:left-auto", ["(min-width: 701px)"], 4, [["left", "auto"]]], [".min-\\[701px\\]\\:my-\\[3px\\]", ["(min-width: 701px)"], 4, [["margin-block", "3px"]]], [".min-\\[701px\\]\\:block", ["(min-width: 701px)"], 4, [["display", "block"]]], [".min-\\[701px\\]\\:hidden", ["(min-width: 701px)"], 4, [["display", "none"]]], [".min-\\[701px\\]\\:min-h-6", ["(min-width: 701px)"], 4, [["min-height", "calc(var(--spacing) * 6)"]]], [".min-\\[701px\\]\\:w-80", ["(min-width: 701px)"], 4, [["width", "calc(var(--spacing) * 80)"]]], [".min-\\[701px\\]\\:rounded-ui", ["(min-width: 701px)"], 4, [["border-radius", "var(--radius)"]]], [".min-\\[701px\\]\\:px-3", ["(min-width: 701px)"], 4, [["padding-inline", "calc(var(--spacing) * 3)"]]], [".min-\\[701px\\]\\:px-4", ["(min-width: 701px)"], 4, [["padding-inline", "calc(var(--spacing) * 4)"]]], [".min-\\[701px\\]\\:pr-\\[3px\\]", ["(min-width: 701px)"], 4, [["padding-right", "3px"]]], [".min-\\[701px\\]\\:pl-4", ["(min-width: 701px)"], 4, [["padding-left", "calc(var(--spacing) * 4)"]]], [".min-\\[701px\\]\\:text-\\[0\\.62rem\\]", ["(min-width: 701px)"], 4, [["font-size", ".62rem"]]], [".min-\\[701px\\]\\:text-\\[12\\.5px\\]", ["(min-width: 701px)"], 4, [["font-size", "12.5px"]]], [".min-\\[701px\\]\\:text-\\[12px\\]", ["(min-width: 701px)"], 4, [["font-size", "12px"]]], [".min-\\[701px\\]\\:font-medium", ["(min-width: 701px)"], 4, [["--tw-font-weight", "var(--font-weight-medium)"], ["font-weight", "var(--font-weight-medium)"]]], [".min-\\[701px\\]\\:font-semibold", ["(min-width: 701px)"], 4, [["--tw-font-weight", "var(--font-weight-semibold)"], ["font-weight", "var(--font-weight-semibold)"]]], [".min-\\[701px\\]\\:tracking-\\[0\\.045em\\]", ["(min-width: 701px)"], 4, [["--tw-tracking", ".045em"], ["letter-spacing", ".045em"]]], [".min-\\[701px\\]\\:text-subtext-0", ["(min-width: 701px)"], 4, [["color", "var(--subtext-0)"]]], [".min-\\[701px\\]\\:uppercase", ["(min-width: 701px)"], 4, [["text-transform", "uppercase"]]], [".min-\\[900px\\]\\:inline", ["(min-width: 900px)"], 4, [["display", "inline"]]], [".\\@max-\\[460px\\]\\:mx-1", ["not (min-width: 460px)"], 4, [["margin-inline", "var(--spacing)"]]], [".\\@max-\\[460px\\]\\:hidden", ["not (min-width: 460px)"], 4, [["display", "none"]]], [".\\@min-\\[461px\\]\\:flex", ["(min-width: 461px)"], 4, [["display", "flex"]]], [".pointer-coarse\\:opacity-100", ["(pointer: coarse)"], 4, [["opacity", "1"]]], [".max-\\[700px\\]\\:\\[\\&_button\\]\\:min-h-11 button", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".\\[\\&_pre\\]\\:m-\\[0\\.2rem_0_0\\.3rem_1\\.2rem\\] pre", null, 4, [["margin", ".2rem 0 .3rem 1.2rem"]]], [".\\[\\&_pre\\]\\:max-h-72 pre", null, 4, [["max-height", "calc(var(--spacing) * 72)"]]], [".\\[\\&_pre\\]\\:overflow-auto pre", null, 4, [["overflow", "auto"]]], [".\\[\\&_pre\\]\\:rounded-ui pre", null, 4, [["border-radius", "var(--radius)"]]], [".\\[\\&_pre\\]\\:bg-surface-0 pre", null, 4, [["background-color", "var(--surface-0)"]]], [".\\[\\&_pre\\]\\:p-2 pre", null, 4, [["padding", "calc(var(--spacing) * 2)"]]], [".\\[\\&_pre\\]\\:text-\\[0\\.78rem\\] pre", null, 4, [["font-size", ".78rem"]]], [".\\[\\&_pre\\]\\:\\[overflow-wrap\\:anywhere\\] pre", null, 4, [["overflow-wrap", "anywhere"]]], [".\\[\\&_pre\\]\\:whitespace-pre-wrap pre", null, 4, [["white-space", "pre-wrap"]]], [".\\[\\&_pre\\]\\:text-fg pre, .\\[\\&_strong\\]\\:text-fg strong", null, 4, [["color", "var(--text)"]]], [".\\[\\&_summary\\]\\:cursor-pointer summary", null, 4, [["cursor", "pointer"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:bg-surface-1:hover:not(:disabled)", null, 4, [["background-color", "var(--surface-1)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-accent:hover:not(:disabled)", null, 4, [["color", "var(--accent)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-fg:hover:not(:disabled)", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-red:hover:not(:disabled)", null, 4, [["color", "var(--red)"]]], [".\\[\\&\\:not\\(\\:has\\(\\[data-setting-row\\]\\)\\)\\>\\[data-none\\]\\]\\:block:not(:has([data-setting-row])) > [data-none]", null, 4, [["display", "block"]]], [".\\[\\&\\>\\*\\]\\:min-h-0 > *", null, 4, [["min-height", "0"]]], [".\\[\\&\\>\\*\\]\\:min-w-0 > *", null, 4, [["min-width", "0"]]], [".\\[\\&\\>\\*\\]\\:flex-1 > *", null, 4, [["flex", "1"]]], [".\\[\\&\\>\\*\\]\\:shrink-0 > *", null, 4, [["flex-shrink", "0"]]], [".\\[\\&\\>li\\]\\:text-\\[0\\.85rem\\] > li", null, 4, [["font-size", ".85rem"]]], [".\\[\\&\\>li\\]\\:leading-\\[1\\.5\\] > li", null, 4, [["--tw-leading", "1.5"], ["line-height", "1.5"]]], [".\\[\\&\\>li\\]\\:text-fg > li", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\>summary\\]\\:flex > summary", null, 4, [["display", "flex"]]], [".\\[\\&\\>summary\\]\\:cursor-pointer > summary", null, 4, [["cursor", "pointer"]]], [".\\[\\&\\>summary\\]\\:list-none > summary", null, 4, [["list-style-type", "none"]]], [".\\[\\&\\>summary\\]\\:items-center > summary", null, 4, [["align-items", "center"]]], [".\\[\\&\\>summary\\]\\:gap-\\[0\\.4rem\\] > summary", null, 4, [["gap", ".4rem"]]], [".\\[\\&\\>summary\\]\\:rounded-ui > summary", null, 4, [["border-radius", "var(--radius)"]]], [".\\[\\&\\>summary\\]\\:px-\\[0\\.4rem\\] > summary", null, 4, [["padding-inline", ".4rem"]]], [".\\[\\&\\>summary\\]\\:py-\\[0\\.25rem\\] > summary", null, 4, [["padding-block", ".25rem"]]], [".\\[\\&\\>summary\\]\\:select-none > summary", null, 4, [["-webkit-user-select", "none"], ["user-select", "none"]]], [".\\[\\&\\>summary\\]\\:before\\:inline-block > summary:before", null, 4, [["content", "var(--tw-content)"], ["display", "inline-block"]]], [".\\[\\&\\>summary\\]\\:before\\:size-\\[0\\.4rem\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["width", ".4rem"], ["height", ".4rem"]]], [".\\[\\&\\>summary\\]\\:before\\:shrink-0 > summary:before", null, 4, [["content", "var(--tw-content)"], ["flex-shrink", "0"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[transform\\:rotate\\(-45deg\\)\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transform", "rotate(-45deg)"]]], [".\\[\\&\\>summary\\]\\:before\\:content-\\[\\'\\'\\] > summary:before", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[border-bottom\\:1\\.3px_solid_currentColor\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["border-bottom", "1.3px solid"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[border-right\\:1\\.3px_solid_currentColor\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["border-right", "1.3px solid"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[transition\\:transform_0\\.15s_ease\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transition", "transform .15s"]]], [".\\[\\&\\>summary\\:hover\\]\\:bg-surface-1 > summary:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".\\[\\&\\>summary\\:hover\\]\\:text-fg > summary:hover", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\[open\\]\\>summary\\]\\:before\\:\\[transform\\:rotate\\(45deg\\)\\][open] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transform", "rotate(45deg)"]]], [".app--mobile .\\[\\.app--mobile_\\&\\]\\:min-h-11", null, 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".app--mobile .\\[\\.app--mobile_\\&\\]\\:min-h-\\[44px\\]", null, 4, [["min-height", "44px"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-h-11", ["(max-width: 460px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-h-\\[2\\.5rem\\]", ["(max-width: 460px)"], 4, [["min-height", "2.5rem"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:max-w-full", ["(max-width: 460px)"], 4, [["max-width", "100%"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-w-0", ["(max-width: 460px)"], 4, [["min-width", "0"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-\\[1_1_9rem\\]", ["(max-width: 460px)"], 4, [["flex", "9rem"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-\\[1_1_100\\%\\]", ["(max-width: 460px)"], 4, [["flex", "100%"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:grid-cols-\\[1fr\\]", ["(max-width: 460px)"], 4, [["grid-template-columns", "1fr"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-col", ["(max-width: 460px)"], 4, [["flex-direction", "column"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-wrap", ["(max-width: 460px)"], 4, [["flex-wrap", "wrap"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:items-start", ["(max-width: 460px)"], 4, [["align-items", "flex-start"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:\\[border-right\\:none\\]", ["(max-width: 460px)"], 4, [["border-right", "none"]]], [".\\[\\@container\\(max-width\\:700px\\)\\]\\:ml-\\[5\\.2rem\\]", ["(max-width: 700px)"], 4, [["margin-left", "5.2rem"]]], [".\\[\\@container\\(max-width\\:700px\\)\\]\\:grid-cols-\\[2\\.1rem_2\\.1rem_0\\.8rem_minmax\\(0\\,1fr\\)\\]", ["(max-width: 700px)"], 4, [["grid-template-columns", "2.1rem 2.1rem .8rem minmax(0, 1fr)"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:opacity-60", ["(hover: none)"], 4, [["opacity", ".6"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:opacity-100", ["(hover: none)"], 4, [["opacity", "1"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:h-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["height", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:min-h-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["min-height", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:w-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["width", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:min-w-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["min-width", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:px-\\[0\\.65rem\\]", ["(max-width: 700px)"], 4, [["padding-inline", ".65rem"]]], ["div:hover > .\\[div\\:hover\\>\\&\\]\\:opacity-100", null, 4, [["opacity", "1"]]], [":root", null, 1e3, [["color-scheme", "dark"], ["--scrollbar-size", "6px"], ["--accent", "#c8c8c8"], ["--panel-bg", "#161616"], ["--surface-0", "#262626"], ["--surface-1", "#333"], ["--surface-dim", "#1c1c1c"], ["--backdrop", "#050505"], ["--overlay-0", "#3a3a3a"], ["--overlay-1", "#9b9b9b"], ["--text", "#d8d8d8"], ["--subtext-0", "#9b9b9b"], ["--mauve", "#a993c9"], ["--green", "#7fb685"], ["--yellow", "#d3b46a"], ["--red", "#df8c8c"], ["--blue", "#7aa2d7"], ["--teal", "#7fb8b8"], ["--peach", "#d39a6a"], ["--bg", "var(--panel-bg)"], ["--surface", "var(--surface-0)"], ["--surface-alt", "var(--surface-1)"], ["--border", "var(--overlay-0)"], ["--muted", "var(--subtext-0)"], ["--danger", "var(--red)"], ["--radius", "8px"], ["--radius-pane", "8px"], ["accent-color", "var(--accent)"], ["--font-ui", '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'], ["--font-mono", `ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono",
    monospace`], ["font-family", "var(--font-ui)"]]], ["code, pre, kbd, samp", null, 1e3, [["font-family", "var(--font-mono)"]]], ["*", null, 1e3, [["box-sizing", "border-box"]]], ["html, body, #root", null, 1e3, [["height", "100%"], ["margin", "0"]]], ["html", null, 1e3, [["overscroll-behavior", "none"], ["--shell-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--shell-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--shell-bg", "color-mix(in srgb, var(--panel-bg) 86%, transparent)"]]], ["html", null, 1e3, [["--backdrop-bg", "var(--backdrop)"], ["--card-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--backdrop-bg", "var(--backdrop)"]]], ["html[data-glass]", null, 1e3, [["--backdrop-bg", "color-mix(in srgb, var(--backdrop) 86%, transparent)"]]], ["html[data-glass]", null, 1e3, [["--card-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--card-bg", "color-mix(in srgb, var(--panel-bg) 86%, transparent)"]]], ['body:has(.app--cards, .app--mobile), .app--cards .dock-area:has([data-testid="split-canvas"]:not([data-split="0"]))', null, 1e3, [["background", "var(--backdrop-bg)"]]], ["body", null, 1e3, [["background", "var(--shell-bg)"], ["color", "var(--text)"], ["overscroll-behavior", "none"], ["-webkit-tap-highlight-color", "transparent"], ["line-height", "1.3"]]], [".app", null, 1e3, [["flex-direction", "column"], ["height", "100dvh"], ["display", "flex"]]], [".app--mobile", null, 1e3, [["inset", "var(--visible-top, 0px) 0 auto 0"], ["height", "var(--visible-height, 100dvh)"], ["position", "fixed"]]], [".mobile-drawer-backdrop", null, 1e3, [["animation", ".15s ease-out mobile-fade"]]], [".mobile-drawer--left", null, 1e3, [["animation", ".2s cubic-bezier(.2, .8, .2, 1) mobile-slide-left"]]], [".mobile-drawer--right", null, 1e3, [["animation", ".2s cubic-bezier(.2, .8, .2, 1) mobile-slide-right"]]], [".mobile-sheet", null, 1e3, [["animation", ".22s cubic-bezier(.2, .8, .2, 1) mobile-rise"]]], [".mobile-drawer-backdrop, .mobile-drawer, .mobile-sheet", ["(prefers-reduced-motion: reduce)"], 1e3, [["animation", "none"]]], [".layout-drawer", null, 1e3, [["transform", "translateX(var(--float-hide, 0))"], ["transition", "transform .18s"]]], [".layout-drawer:hover, .layout-drawer:focus-within", null, 1e3, [["--float-hide", "0px"]]], [".dockview-theme-perch", null, 1e3, [["--dv-color-abyss-dark", "var(--panel-bg)"], ["--dv-color-abyss", "var(--surface-0)"], ["--dv-color-abyss-light", "var(--surface-1)"], ["--dv-color-abyss-lighter", "var(--overlay-0)"], ["--dv-color-abyss-accent", "var(--accent)"], ["--dv-color-abyss-primary-text", "var(--text)"], ["--dv-color-abyss-secondary-text", "var(--subtext-0)"], ["--dv-group-view-background-color", "var(--panel-bg)"], ["--dv-tabs-and-actions-container-background-color", "var(--surface-0)"], ["--dv-activegroup-visiblepanel-tab-background-color", "var(--panel-bg)"], ["--dv-activegroup-hiddenpanel-tab-background-color", "var(--surface-0)"], ["--dv-inactivegroup-visiblepanel-tab-background-color", "var(--panel-bg)"], ["--dv-inactivegroup-hiddenpanel-tab-background-color", "var(--surface-0)"], ["--dv-tab-divider-color", "var(--overlay-0)"], ["--dv-activegroup-visiblepanel-tab-color", "var(--text)"], ["--dv-activegroup-hiddenpanel-tab-color", "var(--subtext-0)"], ["--dv-inactivegroup-visiblepanel-tab-color", "var(--subtext-0)"], ["--dv-inactivegroup-hiddenpanel-tab-color", "var(--subtext-0)"], ["--dv-separator-border", "var(--overlay-0)"], ["--dv-paneview-header-border-color", "var(--overlay-0)"], ["--dv-tabs-and-actions-container-font-size", ".82rem"], ["--dv-tabs-and-actions-container-height", "2.1rem"]]], [".dockview-theme-perch .dv-tabs-and-actions-container", null, 1e3, [["z-index", "1"], ["position", "relative"]]], [".pane-tab", null, 1e3, [["align-items", "center"], ["width", "100%"], ["height", "100%"], ["display", "flex"]]], [".pane-tab__agent-badge", null, 1e3, [["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["flex-shrink", "0"], ["margin-right", ".4rem"], ["font-size", ".78em"]]], ['.pane-tab[data-testid="pane-tab-chat"] .dv-default-tab-action', null, 1e3, [["display", "none"]]], [".dockview-group-action", null, 1e3, [["border-radius", "var(--radius)"], ["width", "1.5rem"], ["height", "1.5rem"], ["color", "var(--subtext-0)"], ["cursor", "pointer"], ["background", "none"], ["border", "none"], ["justify-content", "center"], ["align-self", "center"], ["align-items", "center"], ["margin", "0 .15rem"], ["font-size", "1rem"], ["line-height", "1"], ["transition", "color .1s, background .1s"], ["display", "flex"]]], [".dockview-group-action:hover", null, 1e3, [["color", "var(--text)"], ["background", "var(--surface-1)"]]], [".dockview-theme-perch .dv-view-container > .dv-view:has(.dv-inactive-group)", ["(max-width: 700px)"], 1e3, [["display", "none"]]], [".dockview-theme-perch .dv-view-container > .dv-view:has(.dv-active-group)", ["(max-width: 700px)"], 1e3, [["width", "100%", 1], ["left", "0", 1]]], [".chat", null, 1e3, [["isolation", "isolate"], ["flex-direction", "column"], ["flex", "1"], ["height", "100%"], ["min-height", "0"], ["display", "flex"]]], [".message__markdown p", null, 1e3, [["margin", "0 0 .5em"]]], [".message__markdown p:last-child", null, 1e3, [["margin-bottom", "0"]]], [".message__markdown h1, .message__markdown h2, .message__markdown h3, .message__markdown h4", null, 1e3, [["margin", ".6em 0 .3em"], ["line-height", "1.25"]]], [".message__markdown h1", null, 1e3, [["font-size", "1.25em"]]], [".message__markdown h2", null, 1e3, [["font-size", "1.12em"]]], [".message__markdown h3", null, 1e3, [["font-size", "1em"]]], [".message__markdown > * + *", null, 1e3, [["margin-top", ".5em"]]], [".message__markdown table, .md-table", null, 1e3, [["border-collapse", "separate"], ["border-spacing", "0"], ["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["max-width", "100%"], ["margin", ".5em 0"], ["font-size", ".92em"], ["display", "block"], ["overflow-x", "auto"]]], [".md-table", null, 1e3, [["width", "100%"], ["margin", "0"], ["display", "table"]]], [".message__markdown th, .message__markdown td, .md-table th, .md-table td", null, 1e3, [["text-align", "left"], ["vertical-align", "top"], ["border-bottom", "1px solid var(--surface-1)"], ["padding", ".35em .75em"]]], [".message__markdown th, .md-table th", null, 1e3, [["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["background", "var(--surface-1)"], ["font-weight", "600"]]], [".message__markdown tbody tr:last-child td, .md-table tbody tr:last-child td", null, 1e3, [["border-bottom", "0"]]], [".message__markdown tbody tr:hover td, .md-table tbody tr:hover td", null, 1e3, [["background", "var(--surface-1)"]]], [".md-table caption", null, 1e3, [["text-align", "left"], ["color", "var(--subtext-0)"], ["padding", ".4em .75em"]]], [".md-code", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["overflow", "hidden"]]], [".md-code__bar", null, 1e3, [["color", "var(--subtext-0)"], ["background", "var(--surface-1)"], ["justify-content", "space-between"], ["align-items", "center"], ["padding", ".1rem .4rem .1rem .75rem"], ["font-size", ".75em"], ["display", "flex"]]], [".message__markdown .md-code pre", null, 1e3, [["background", "none"], ["border-radius", "0"], ["margin", "0"]]], [".hl-keyword", null, 1e3, [["color", "var(--mauve)"]]], [".hl-string", null, 1e3, [["color", "var(--green)"]]], [".hl-number", null, 1e3, [["color", "var(--peach)"]]], [".hl-function", null, 1e3, [["color", "var(--blue)"]]], [".hl-type", null, 1e3, [["color", "var(--yellow)"]]], [".hl-tag", null, 1e3, [["color", "var(--teal)"]]], [".hl-comment", null, 1e3, [["color", "var(--overlay-1)"], ["font-style", "italic"]]], [".message__markdown ul, .message__markdown ol", null, 1e3, [["margin", ".3em 0 .5em 1.3em"], ["padding", "0"]]], [".message__markdown li", null, 1e3, [["margin-bottom", ".2em"]]], [".message__markdown code", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", ".25rem"], ["padding", ".1em .35em"], ["font-family", "ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace"], ["font-size", ".88em"]]], [".message__markdown pre", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["margin", ".4em 0"], ["padding", ".6rem .75rem"], ["position", "relative"], ["overflow-x", "auto"]]], [".message__markdown pre code", null, 1e3, [["background", "none"], ["border", "none"], ["padding", "0"], ["font-size", ".85em"]]], [".message__markdown a", null, 1e3, [["color", "var(--accent)"], ["text-decoration", "underline"]]], [".message__markdown blockquote", null, 1e3, [["border-left", "3px solid var(--overlay-0)"], ["color", "var(--subtext-0)"], ["margin", ".4em 0"], ["padding", ".1em .6em"]]], [".message__markdown hr", null, 1e3, [["border", "none"], ["border-top", "1px solid var(--overlay-0)"], ["margin", ".75em 0"]]], [".file-markdown", null, 1e3, [["overflow-wrap", "anywhere"]]], [".file-markdown img", null, 1e3, [["max-width", "100%"]]], [".file-markdown table", null, 1e3, [["border-collapse", "collapse"], ["margin", ".4em 0"], ["display", "block"], ["overflow-x", "auto"]]], [".file-markdown th, .file-markdown td", null, 1e3, [["border", "1px solid var(--overlay-0)"], ["padding", ".2em .5em"]]], [".file-markdown .md-placeholder", null, 1e3, [["color", "var(--subtext-0)"], ["border", "1px dashed var(--overlay-0)"], ["border-radius", ".25rem"], ["padding", ".05em .35em"], ["font-size", ".9em"]]], [".terminal", null, 1e3, [["min-width", "0"], ["min-height", "0"], ["padding", "var(--terminal-padding, 0)"], ["opacity", "var(--terminal-opacity, 1)"], ["flex", "1"], ["display", "flex"], ["position", "relative"]]], [".terminal__surface", null, 1e3, [["flex", "1"], ["min-width", "0"], ["min-height", "0"], ["overflow", "hidden"]]], [".terminal__surface .xterm", null, 1e3, [["height", "100%"]]], [".terminal__surface .xterm:not(.allow-transparency) .xterm-viewport", null, 1e3, [["background-color", "#0000"]]], [".terminal__surface .xterm-scrollable-element", null, 1e3, [["position", "static", 1]]], [".terminal__surface .xterm-decoration-overview-ruler, .no-pane-scrollbars .terminal__surface .xterm-scrollable-element > .xterm-scrollbar", null, 1e3, [["display", "none"]]], [".terminal--persistent", null, 1e3, [["flex-direction", "column"]]], [".terminal__toolbar", null, 1e3, [["color", "var(--subtext-0)"], ["align-items", "center"], ["gap", ".5rem"], ["padding", ".25rem 1.5rem .25rem .5rem"], ["font-size", ".8rem"], ["display", "flex"]]], [".terminal__toolbar button", null, 1e3, [["border-radius", "var(--radius)"], ["min-height", "32px"], ["color", "var(--text)"], ["background", "var(--surface-0)"], ["border", "0"], ["padding", ".25rem .5rem"]]], [".terminal__toolbar--overlay", null, 1e3, [["z-index", "2"], ["border-radius", "var(--radius)"], ["background", "var(--surface-1)"], ["padding", ".2rem .3rem .2rem .6rem"], ["position", "absolute"], ["top", ".4rem"], ["right", ".9rem"], ["box-shadow", "0 2px 8px #00000040"]]], [".terminal__connection", null, 1e3, [["margin-right", "auto"]]], [".terminal__toolbar button:disabled", null, 1e3, [["opacity", ".5"]]], [".terminal__notice", null, 1e3, [["color", "var(--subtext-0)"], ["padding", ".75rem"], ["font-size", ".85rem"]]], [".app--mobile .terminal__toolbar button", null, 1e3, [["min-height", "44px"]]], [".app--mobile .terminal__connection", null, 1e3, [["display", "none"]]], [".app--mobile .terminal__toolbar", null, 1e3, [["padding-right", ".5rem"]]], [".terminal__exited", null, 1e3, [["background", "var(--surface-1)"], ["border-radius", "var(--radius)"], ["color", "var(--subtext-0)"], ["padding", ".35rem .75rem"], ["font-size", ".85rem"], ["position", "absolute"], ["bottom", ".75rem"], ["left", "50%"], ["transform", "translateX(-50%)"]]], [".terminal__exited--cli", null, 1e3, [["background", "var(--panel-bg)"], ["flex-direction", "column"], ["align-items", "center"], ["gap", ".6rem"], ["padding", ".9rem 1.1rem"], ["display", "flex"], ["top", "50%"], ["bottom", "auto"], ["transform", "translate(-50%, -50%)"], ["box-shadow", "0 6px 24px #00000059"]]], [".terminal__exited-actions", null, 1e3, [["gap", ".5rem"], ["display", "flex"]]], [".terminal__cli-error", null, 1e3, [["background", "var(--red)"], ["position", "absolute"], ["bottom", ".75rem"], ["left", "50%"], ["transform", "translateX(-50%)"]]], [".terminal__cli-error", null, 1e3, [["background", "color-mix(in srgb, var(--red) 20%, var(--panel-bg))"]]], [".terminal__cli-error", null, 1e3, [["border-radius", "var(--radius)"], ["color", "var(--red)"], ["text-align", "center"], ["white-space", "pre-wrap"], ["word-break", "break-word"], ["max-width", "90%"], ["padding", ".35rem .75rem"], ["font-size", ".85rem"]]], [".mobile-pane-shell__content > .chat, .mobile-pane-shell__content > .terminal, .mobile-pane-shell__content > .workspace-files, .mobile-pane-shell__content > .workspace-git", null, 1e3, [["flex", "1"], ["width", "100%"], ["min-width", "0"], ["height", "100%"], ["min-height", "0"]]], [".terminal__host", null, 1e3, [["width", "100%"], ["height", "100%"], ["overflow", "hidden"]]], [".workspace-git", null, 1e3, [["--git-border", "var(--overlay-0)"]]], [".workspace-git", null, 1e3, [["--git-border", "color-mix(in srgb, var(--overlay-0) 72%, transparent)"]]], [".workspace-git", null, 1e3, [["--git-muted", "var(--subtext-0)"], ["width", "100%"], ["min-width", "0"], ["height", "100%"], ["min-height", "0"], ["color", "var(--text)"], ["background", "var(--workspace-tools-bg, var(--panel-bg))"], ["flex-direction", "column"], ["font-size", ".78rem"], ["display", "flex"], ["position", "relative"], ["overflow", "hidden"], ["container-type", "inline-size"]]], [".workspace-git button, .workspace-git input, .workspace-git textarea", null, 1e3, [["font", "inherit"]]], [".workspace-git button", null, 1e3, [["cursor", "pointer"]]], ['.workspace-git button:focus-visible, .workspace-git input:focus-visible, .workspace-git textarea:focus-visible, .workspace-git [role="button"]:focus-visible', null, 1e3, [["outline", "2px solid var(--accent)"], ["outline-offset", "1px"]]], [".workspace-git__diff", null, 1e3, [["container-type", "inline-size"]]], [".workspace-git__line-comment-thread", null, 1e3, [["max-width", "max(0px, min(42rem, 100cqi - 6.9rem))"], ["position", "sticky"], ["left", "0"]]], [".workspace-git__comment-composer", null, 1e3, [["max-width", "max(0px, 100cqi - 1.4rem)"], ["position", "sticky"], ["left", "0"]]], [".workspace-git__line-comment-thread", ["(max-width: 700px)"], 1e3, [["max-width", "max(0px, 100cqi - 5.6rem)"]]], [".dockview-group-action--split-session", null, 1e3, [["font-size", "13px"]]], [".session-split-popover", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["background", "var(--surface-1)"], ["border-radius", "var(--radius)"], ["box-shadow", "0 8px 24px rgba(0, 0, 0, 0.45)"], ["padding", "4px"], ["font-size", "12.5px"], ["color", "var(--text)"], ["overflow", "hidden"]]], [".session-split-popover__header", null, 1e3, [["padding", "6px 8px 4px"], ["font-size", "11px"], ["text-transform", "uppercase"], ["letter-spacing", "0.04em"], ["color", "var(--subtext-0)"]]], [".session-split-popover__empty", null, 1e3, [["padding", "8px"], ["color", "var(--subtext-0)"]]], [".session-split-popover__list", null, 1e3, [["overflow-y", "auto"]]], [".session-split-popover__item", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["align-items", "flex-start"], ["gap", "1px"], ["width", "100%"], ["padding", "6px 8px"], ["border", "none"], ["border-radius", "4px"], ["background", "transparent"], ["color", "inherit"], ["text-align", "left"], ["cursor", "grab"]]], [".session-split-popover__item:hover", null, 1e3, [["background", "var(--surface-0)"]]], [".session-split-popover__item-title", null, 1e3, [["font-weight", "500"], ["white-space", "nowrap"], ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["max-width", "100%"]]], [".session-split-popover__item-cwd", null, 1e3, [["font-size", "11px"], ["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["max-width", "100%"]]], [".session-split-popover__item-badge", null, 1e3, [["align-self", "flex-end"], ["font-size", "10px"], ["color", "var(--accent)"], ["margin-top", "-14px"]]], [".inactive-session-pane", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["align-items", "center"], ["justify-content", "center"], ["gap", "10px"], ["height", "100%"], ["padding", "24px"], ["text-align", "center"], ["color", "var(--subtext-0)"]]], [".inactive-session-pane__title", null, 1e3, [["font-size", "14px"], ["font-weight", "500"], ["color", "var(--text)"]]], [".inactive-session-pane__cwd", null, 1e3, [["font-size", "12px"], ["color", "var(--subtext-0)"], ["word-break", "break-all"]]], [".inactive-session-pane__note", null, 1e3, [["font-size", "12px"], ["max-width", "320px"], ["line-height", "1.5"]]], [".inactive-session-pane__switch", null, 1e3, [["margin-top", "4px"], ["padding", "6px 14px"], ["border-radius", "var(--radius)"], ["border", "0"], ["background", "var(--surface-0)"], ["color", "var(--text)"], ["cursor", "pointer"], ["font-size", "12.5px"]]], [".inactive-session-pane__switch:hover", null, 1e3, [["background", "var(--surface-1)"]]]], skipped: { "@supports evaluated false": 2, "@keyframes": 9 }, digest: "d644ee68c9463e59" };
//! The app's compiled stylesheet as a table (`build.mjs` writes it from Vite + Tailwind's output and bundles it as
//! `virtual:perch-css-table`), parsed once on first use.
const dl = globalThis[Symbol.for("perch.styleSheets")] ??= /* @__PURE__ */ new Map();
let nr = null;
function Rv() {
  return nr || (nr = ul.digest && dl.get(ul.digest) || new Kb(ul), ul.digest && !dl.has(ul.digest) && (dl.size >= 4 && dl.delete(dl.keys().next().value), dl.set(ul.digest, nr)), nr);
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
let ua = hl.NoEventPriority;
function Dv(n, a) {
  const r = /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)]);
  for (const i of r) {
    if (i === "children") continue;
    const s = n[i], c = a[i];
    if (!(s === c || typeof s == "function" && typeof c == "function") && !(i === "style" && s && c && typeof s == "object" && typeof c == "object" && [.../* @__PURE__ */ new Set([...Object.keys(s), ...Object.keys(c)])].every((d) => s[d] === c[d])))
      return !0;
  }
  return !1;
}
const Bv = (n) => !n.props.disabled && (/^(button|input|select|textarea)$/.test(n.tagName) || n.tagName === "a" && n.props.href != null || n.props.tabIndex != null);
function mm(n, a) {
  for (const r of sb(a.dangerouslySetInnerHTML?.__html, n.ownerDocument) ?? []) n.appendChild(r);
  return n;
}
const Sp = {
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
  createInstance: (n, a, r) => mm(new le(n, a, r.ownerDocument), a),
  createTextInstance: (n, a) => new es(n),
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
      mm(n, i);
    }
    r.open !== i.open && delete n.opened, Dv(r, i) && n.touch();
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
let Se = op(Sp), gc = 0;
function pm() {
  Se.isAlreadyRendering() && (Cb.unstable_recoverFromCut?.(), Se = op(Sp), gc += 1, ua = hl.NoEventPriority);
}
const br = (n, a, r = null) => Se.createPortal(n, a, null, r), Hv = {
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
}, hm = (n, a) => ({
  files: n,
  items: n.map((r) => ({ kind: "file", type: r.type, getAsFile: () => r })),
  types: [...n.length ? ["Files"] : [], ...a ? ["text/plain"] : []],
  getData: (r) => /^text(\/plain)?$/i.test(r) ? a : ""
}), Uv = /* @__PURE__ */ new Set(["click", "dblclick", "mousedown", "mouseup"]), qv = /* @__PURE__ */ new Set(["button", "input", "select", "textarea", "fieldset"]), Lv = (n) => {
  for (let a = n; a instanceof le; a = a.parentNode) if (a.props.disabled && qv.has(a.tagName)) return !0;
  return !1;
};
class gm {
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
function la(n, a, r) {
  a.currentTarget = n;
  for (const { type: i, listener: s, capture: c } of [...n.listeners ?? []])
    i === a.type && c === r && s.call(n, a);
  if (n instanceof le) {
    const i = Hv[a.type], s = i && n.props[r ? `${i}Capture` : i];
    typeof s == "function" && s(a);
  }
}
function Q2(n, a, r = {}) {
  const { document: i, window: s, globals: c } = fb(n), f = new le("div", { id: "root", style: r.container ?? {} }, i);
  i.body.appendChild(f);
  const d = [];
  let p = null;
  const g = () => [i, s].map((h) => h.listeners.map((x) => `${x.type}:${x.capture}`).sort().join(",")).join("|");
  let y = "";
  const v = {}, b = `m${Math.random().toString(36).slice(2, 10)}:`;
  let k = 0, C = -1;
  i.measureKey = (h) => b + h.id, i.stale = () => C !== k, i.computed = (h) => {
    if (!v.cascade || !v.top) return null;
    const x = [];
    for (let S = h; S instanceof le && S !== i.body; S = S.parentNode) x.unshift(S);
    let z = v.top;
    for (const S of x) z = v.cascade.compute(S, z);
    return z.values;
  };
  const E = () => (k += 1, p = Ov(i, n, Rv(), v, r.names), y = g(), n.render?.(p), p);
  pm();
  const M = gc, L = () => (pm(), M === gc), N = () => {
    L() && (Se.flushPassiveEffects(), Se.flushSyncWork(), g() !== y && (y = g(), p.document_events = kp(i)));
  };
  i.afterCommit = E, i.chooseFiles = (h) => {
    h.props.disabled || Promise.resolve(i.perch?.pickFiles?.()).then((x) => {
      if (!(!x?.length || !L())) {
        h.picked = x;
        try {
          w.dispatch(h, "change", {});
        } finally {
          delete h.picked;
        }
      }
    }, (x) => {
      L() && n.error?.(x);
    });
  };
  const D = (h) => {
    d.push(h), n.error?.(h);
  }, Q = Se.createContainer(f, hl.ConcurrentRoot, null, !1, null, "", D, D, D, null);
  Se.updateContainerSync(B.createElement(a, r.props ?? {}), Q, null, null), Se.flushSyncWork(), N();
  const J = (h) => {
    const x = (z) => {
      if (z.id === h) return z;
      for (const S of z.children) {
        const A = x(S);
        if (A) return A;
      }
      return null;
    };
    return x(i.documentElement);
  }, I = (h) => {
    if (!L()) return;
    const x = ua;
    ua = hl.DiscreteEventPriority;
    try {
      return h();
    } finally {
      ua = x, Se.flushSyncWork(), N();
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
    describe: E,
    /** Runs a DOM event of `type` at node `id`; false when the node is gone. */
    dispatch(h, x, z = {}) {
      const S = typeof h == "string" ? J(h) : h;
      if (!S || Uv.has(x) && Lv(S)) return !1;
      const A = new gm(x, z, S), H = [];
      for (let T = S; T; T = x === "scroll" ? null : T.parentNode) H.push(T);
      const F = [...H, i, s];
      I(() => {
        for (let T = F.length - 1; T > 0 && !A.propagationStopped; T--) la(F[T], A, !0);
        A.propagationStopped || (la(S, A, !0), A.propagationStopped || la(S, A, !1));
        for (let T = 1; T < F.length && !A.propagationStopped; T++) la(F[T], A, !1);
      });
      const $ = x === "click" && !A.defaultPrevented ? cc(S) : null;
      if ($ && w.dispatch($, "submit", {}), x === "click" && !A.defaultPrevented) {
        const T = S.closest?.("summary"), R = T?.parentElement;
        R?.tagName === "details" && R.children.find((K) => K.tagName === "summary") === T && (R.opened = !R.open, R.touch(), E());
      }
      if (x === "click" && !A.defaultPrevented)
        for (let T = S; T; T = T.parentNode) {
          if (T.tagName !== "a") continue;
          const R = T.props?.href;
          typeof R == "string" && /^https:\/\/\S+$/.test(R) && n.openLink?.(R);
          break;
        }
      return !A.defaultPrevented;
    },
    /** A press outside an overlay, as the page's document and window hear it: `id` (else the body) is the event's
     * target, but only listeners on `document` and `window` run. The element's own handlers wait for its own press,
     * which follows (GPUI calls an outside listener first), so they run once. */
    dispatchOutside(h, x, z = {}) {
      const S = new gm(x, z, (typeof h == "string" ? J(h) : h) ?? i.body);
      I(() => {
        la(s, S, !0), S.propagationStopped || la(i, S, !0), S.propagationStopped || la(i, S, !1), S.propagationStopped || la(s, S, !1);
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
      const S = h.key === "Enter" && !h.isComposing ? cc(x, !0) : null;
      if (S)
        return w.dispatch(S, "submit", {}), !0;
      if (!rp(x) || x.props.disabled || x.props.readOnly) return !1;
      if ((h.ctrlKey || h.metaKey) && !h.altKey && !h.shiftKey && h.key.toLowerCase() === "a")
        return x.selectedAll = !0, !0;
      const A = (h.ctrlKey || h.metaKey) && !h.altKey && !h.shiftKey && h.key.toLowerCase() === "v", H = A ? i.perch?.pasteData?.() : null;
      if (A && !H) return !1;
      if (H && (!w.dispatch(x, "paste", { clipboardData: hm(H.files ?? [], H.text ?? "") }) || !H.text)) return !0;
      if (!H && (h.ctrlKey || h.metaKey)) return !1;
      const F = x.selectedAll;
      x.selectedAll = !1;
      const $ = x.value, T = h.key === "Backspace" || F && h.key === "Delete", R = H ? x.tagName === "textarea" ? H.text : H.text.replace(/\r?\n/g, "") : [...h.key].length === 1 ? h.key : null, K = T ? F ? "" : $.slice(0, -1) : R !== null ? (F ? "" : $) + R : $;
      return K === $ ? !1 : (x.value = K, w.dispatch(x, "input", { data: R ?? h.key }), w.dispatch(x, "change", {}), x.props.value !== void 0 && delete x.edit, x.touch(), E(), !0);
    },
    /** Files dropped from outside on node `id` (absolute `paths`): a `drop` event whose `dataTransfer` holds them as
     * `File`s (`perch.droppedFiles`). */
    drop(h, x) {
      const z = i.perch?.droppedFiles?.(x) ?? [];
      z.length && w.dispatch(h, "drop", { dataTransfer: hm(z, "") });
    },
    /** The id of the innermost element whose last known box (measured, or recorded at a press) holds the window
     * point (`x`, `y`), or null. A press outside an overlay reaches the document before the element beneath it is
     * pressed (GPUI calls an outside listener first), so this is how the document's press names its target. */
    targetAt(h, x) {
      let z = null, S = 1 / 0;
      const A = i.perch?.bounds, H = ($) => ($.measured && typeof A == "function" && i.measureKey ? A(i.measureKey($)) : null) ?? $.bounds, F = ($) => {
        const T = H($);
        T && T.width > 0 && T.height > 0 && h >= T.x && h < T.x + T.width && x >= T.y && x < T.y + T.height && T.width * T.height <= S && (z = $, S = T.width * T.height);
        for (const R of $.children ?? []) F(R);
      };
      return F(i.documentElement), z?.id ?? null;
    },
    /** The engine's box for node `id` (window coordinates, logical px), for `getBoundingClientRect`. */
    setBounds(h, x) {
      const z = J(h);
      z && (z.bounds = { x: x.x, y: x.y, width: x.width, height: x.height });
    },
    /** A click on a check box or radio button (`id`): the `click` event, then, unless the source prevented it, the
     * box ticked as a browser ticks it (a radio button only on), with `input` and `change` events. */
    toggle(h) {
      const x = J(h);
      if (!x || x.props.disabled || !w.dispatch(h, "click", { button: 0, detail: 1 })) return;
      const z = x.props.type === "radio";
      z && x.checked || (x.checked = z ? !0 : !x.checked, w.dispatch(h, "input", {}), w.dispatch(h, "change", {}), x.props.checked !== void 0 && delete x.ticked, x.touch(), E());
    },
    /** A left click as the engine reports one: press then release on the same node. */
    click(h, x = {}) {
      const z = { button: 0, buttons: 1, pointerType: "mouse", ...x };
      for (const S of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) w.dispatch(h, S, z);
    },
    /** The pointer entered (`on`) or left node `id` (one the description marks `track_hover`): its `:hover` state,
     * which a descendant's group variant reads. The element's own `hover:` styles are the engine's hover style. */
    /** Whether the pointer is over node `id`, as `hover` last said. */
    hovered: (h) => !!J(h)?.state.hover,
    hover(h, x) {
      const z = J(h);
      !z || z.state.hover === x || (z.state.hover = x, z.touch(), E());
    },
    focus(h) {
      const x = J(h);
      x && (I(() => {
        const z = i.activeElement;
        z && z !== x && z !== i.body && w.dispatch(z, "blur"), i.focus(x), w.dispatch(x, "focus");
      }), E());
    },
    /** The keyboard left the screen (a press on a terminal): its focused element loses the focus and gets `blur`, as
     * a page's field does when the focus moves out of it, so a field that ends on blur (a rename) ends. */
    blur() {
      const h = i.activeElement;
      !h || h === i.body || (I(() => {
        w.dispatch(h, "blur"), i.blur(h);
      }), E());
    },
    /** A press at node `id` that nothing prevented: the browser's default focuses the element pressed. Only an element
     * that listens for keys (`onKeyDown`) is focused, so a press elsewhere leaves the keyboard where it was; the focus
     * is not `:focus-visible`, as after a pointer press in a browser. */
    // ponytail: a browser focuses every focusable element pressed; here only one with its own key handler, so a
    // screen's ordinary buttons do not take the keyboard from a terminal.
    pressFocus(h) {
      let z = typeof h == "string" ? J(h) : h;
      for (; z && !(z instanceof le && typeof z.props.onKeyDown == "function" && Bv(z)); ) z = z.parentNode;
      !z || z === i.activeElement || (w.focus(z.id), z.state.pointerFocus = !0, z.touch(), E());
    },
    /** The engine is drawing the latest description: the boxes measured in this frame's layout are the tree's.
     * Returns whether effects wait for that layout (`measured`); run them with `retry` once the frame is drawn. */
    drawing() {
      return C = k, i.retries.length > 0;
    },
    /** Runs the effects that waited for a fresh layout. */
    retry() {
      const h = i.retries.splice(0);
      for (const x of h) x();
    },
    /** Runs effects React has scheduled (the engine calls it after a frame). */
    flush: N,
    /** React was replaced since this tree was mounted (`fresh`): the tree is to be mounted again. */
    dead: () => !L(),
    update(h) {
      L() && (Se.updateContainerSync(B.createElement(a, h ?? {}), Q, null, null), Se.flushSyncWork(), N());
    },
    unmount() {
      L() && (Se.updateContainerSync(null, Q, null, null), Se.flushSyncWork(), Se.flushPassiveEffects()), i.afterCommit = null, i.retries.length = 0, n.forgetBounds?.(b);
    }
  };
  return w;
}
//! `react-dom` for a screen on the native renderer: `createPortal` (into `document.body`, the overlay layer) and
//! `flushSync`. Nothing of the browser renderer.
const as = (n) => Se.flushSyncFromReconciler(n), Gv = { createPortal: br, flushSync: as }, X2 = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  createPortal: br,
  default: Gv,
  flushSync: as
}, Symbol.toStringTag, { value: "Module" }));
function Ep(n) {
  var a, r, i = "";
  if (typeof n == "string" || typeof n == "number") i += n;
  else if (typeof n == "object") if (Array.isArray(n)) {
    var s = n.length;
    for (a = 0; a < s; a++) n[a] && (r = Ep(n[a])) && (i && (i += " "), i += r);
  } else for (r in n) n[r] && (i && (i += " "), i += r);
  return i;
}
function Np() {
  for (var n, a, r = 0, i = "", s = arguments.length; r < s; r++) (n = arguments[r]) && (a = Ep(n)) && (i && (i += " "), i += a);
  return i;
}
const Yv = (n, a) => {
  const r = new Array(n.length + a.length);
  for (let i = 0; i < n.length; i++)
    r[i] = n[i];
  for (let i = 0; i < a.length; i++)
    r[n.length + i] = a[i];
  return r;
}, Vv = (n, a) => ({
  classGroupId: n,
  validator: a
}), zp = (n = /* @__PURE__ */ new Map(), a = null, r) => ({
  nextPart: n,
  validators: a,
  classGroupId: r
}), $i = "-", bm = [], Kv = "arbitrary..", Qv = (n) => {
  const a = Zv(n), {
    conflictingClassGroups: r,
    conflictingClassGroupModifiers: i
  } = n;
  return {
    getClassGroupId: (f) => {
      if (f.startsWith("[") && f.endsWith("]"))
        return Xv(f);
      const d = f.split($i), p = d[0] === "" && d.length > 1 ? 1 : 0;
      return Tp(d, p, a);
    },
    getConflictingClassGroupIds: (f, d) => {
      if (d) {
        const p = i[f], g = r[f];
        return p ? g ? Yv(g, p) : p : g || bm;
      }
      return r[f] || bm;
    }
  };
}, Tp = (n, a, r) => {
  if (n.length - a === 0)
    return r.classGroupId;
  const s = n[a], c = r.nextPart.get(s);
  if (c) {
    const g = Tp(n, a + 1, c);
    if (g) return g;
  }
  const f = r.validators;
  if (f === null)
    return;
  const d = a === 0 ? n.join($i) : n.slice(a).join($i), p = f.length;
  for (let g = 0; g < p; g++) {
    const y = f[g];
    if (y.validator(d))
      return y.classGroupId;
  }
}, Xv = (n) => n.slice(1, -1).indexOf(":") === -1 ? void 0 : (() => {
  const a = n.slice(1, -1), r = a.indexOf(":"), i = a.slice(0, r);
  return i ? Kv + i : void 0;
})(), Zv = (n) => {
  const {
    theme: a,
    classGroups: r
  } = n;
  return Jv(r, a);
}, Jv = (n, a) => {
  const r = zp();
  for (const i in n) {
    const s = n[i];
    Lc(s, r, i, a);
  }
  return r;
}, Lc = (n, a, r, i) => {
  const s = n.length;
  for (let c = 0; c < s; c++) {
    const f = n[c];
    Wv(f, a, r, i);
  }
}, Wv = (n, a, r, i) => {
  if (typeof n == "string") {
    $v(n, a, r);
    return;
  }
  if (typeof n == "function") {
    Fv(n, a, r, i);
    return;
  }
  Iv(n, a, r, i);
}, $v = (n, a, r) => {
  const i = n === "" ? a : Cp(a, n);
  i.classGroupId = r;
}, Fv = (n, a, r, i) => {
  if (Pv(n)) {
    Lc(n(i), a, r, i);
    return;
  }
  a.validators === null && (a.validators = []), a.validators.push(Vv(r, n));
}, Iv = (n, a, r, i) => {
  const s = Object.entries(n), c = s.length;
  for (let f = 0; f < c; f++) {
    const [d, p] = s[f];
    Lc(p, Cp(a, d), r, i);
  }
}, Cp = (n, a) => {
  let r = n;
  const i = a.split($i), s = i.length;
  for (let c = 0; c < s; c++) {
    const f = i[c];
    let d = r.nextPart.get(f);
    d || (d = zp(), r.nextPart.set(f, d)), r = d;
  }
  return r;
}, Pv = (n) => "isThemeGetter" in n && n.isThemeGetter === !0, t1 = (n) => {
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
}, bc = "!", vm = ":", e1 = [], ym = (n, a, r, i, s) => ({
  modifiers: n,
  hasImportantModifier: a,
  baseClassName: r,
  maybePostfixModifierPosition: i,
  isExternal: s
}), n1 = (n) => {
  const {
    prefix: a,
    experimentalParseClassName: r
  } = n;
  let i = (s) => {
    const c = [];
    let f = 0, d = 0, p = 0, g;
    const y = s.length;
    for (let E = 0; E < y; E++) {
      const M = s[E];
      if (f === 0 && d === 0) {
        if (M === vm) {
          c.push(s.slice(p, E)), p = E + 1;
          continue;
        }
        if (M === "/") {
          g = E;
          continue;
        }
      }
      M === "[" ? f++ : M === "]" ? f-- : M === "(" ? d++ : M === ")" && d--;
    }
    const v = c.length === 0 ? s : s.slice(p);
    let b = v, k = !1;
    v.endsWith(bc) ? (b = v.slice(0, -1), k = !0) : (
      /**
       * In Tailwind CSS v3 the important modifier was at the start of the base class name. This is still supported for legacy reasons.
       * @see https://github.com/dcastil/tailwind-merge/issues/513#issuecomment-2614029864
       */
      v.startsWith(bc) && (b = v.slice(1), k = !0)
    );
    const C = g && g > p ? g - p : void 0;
    return ym(c, k, b, C);
  };
  if (a) {
    const s = a + vm, c = i;
    i = (f) => f.startsWith(s) ? c(f.slice(s.length)) : ym(e1, !1, f, void 0, !0);
  }
  if (r) {
    const s = i;
    i = (c) => r({
      className: c,
      parseClassName: s
    });
  }
  return i;
}, a1 = (n) => {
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
}, l1 = (n) => ({
  cache: t1(n.cacheSize),
  parseClassName: n1(n),
  sortModifiers: a1(n),
  postfixLookupClassGroupIds: r1(n),
  ...Qv(n)
}), r1 = (n) => {
  const a = /* @__PURE__ */ Object.create(null), r = n.postfixLookupClassGroups;
  if (r)
    for (let i = 0; i < r.length; i++)
      a[r[i]] = !0;
  return a;
}, i1 = /\s+/, s1 = (n, a) => {
  const {
    parseClassName: r,
    getClassGroupId: i,
    getConflictingClassGroupIds: s,
    sortModifiers: c,
    postfixLookupClassGroupIds: f
  } = a, d = [], p = n.trim().split(i1);
  let g = "";
  for (let y = p.length - 1; y >= 0; y -= 1) {
    const v = p[y], {
      isExternal: b,
      modifiers: k,
      hasImportantModifier: C,
      baseClassName: E,
      maybePostfixModifierPosition: M
    } = r(v);
    if (b) {
      g = v + (g.length > 0 ? " " + g : g);
      continue;
    }
    let L = !!M, N;
    if (L) {
      const w = E.substring(0, M);
      N = i(w);
      const h = N && f[N] ? i(E) : void 0;
      h && h !== N && (N = h, L = !1);
    } else
      N = i(E);
    if (!N) {
      if (!L) {
        g = v + (g.length > 0 ? " " + g : g);
        continue;
      }
      if (N = i(E), !N) {
        g = v + (g.length > 0 ? " " + g : g);
        continue;
      }
      L = !1;
    }
    const D = k.length === 0 ? "" : k.length === 1 ? k[0] : c(k).join(":"), Q = C ? D + bc : D, J = Q + N;
    if (d.indexOf(J) > -1)
      continue;
    d.push(J);
    const I = s(N, L);
    for (let w = 0; w < I.length; ++w) {
      const h = I[w];
      d.push(Q + h);
    }
    g = v + (g.length > 0 ? " " + g : g);
  }
  return g;
}, o1 = (...n) => {
  let a = 0, r, i, s = "";
  for (; a < n.length; )
    (r = n[a++]) && (i = Mp(r)) && (s && (s += " "), s += i);
  return s;
}, Mp = (n) => {
  if (typeof n == "string")
    return n;
  let a, r = "";
  for (let i = 0; i < n.length; i++)
    n[i] && (a = Mp(n[i])) && (r && (r += " "), r += a);
  return r;
}, c1 = (n, ...a) => {
  let r, i, s, c;
  const f = (p) => {
    const g = a.reduce((y, v) => v(y), n());
    return r = l1(g), i = r.cache.get, s = r.cache.set, c = d, d(p);
  }, d = (p) => {
    const g = i(p);
    if (g)
      return g;
    const y = s1(p, r);
    return s(p, y), y;
  };
  return c = f, (...p) => c(o1(...p));
}, u1 = [], se = (n) => {
  const a = (r) => r[n] || u1;
  return a.isThemeGetter = !0, a.themeKey = n, a;
}, Ap = /^\[(?:(\w[\w-]*):)?(.+)\]$/i, jp = /^\((?:(\w[\w-]*):)?(.+)\)$/i, d1 = /^\d+(?:\.\d+)?\/\d+(?:\.\d+)?$/, f1 = /^(\d+(\.\d+)?)?(xs|sm|md|lg|xl)$/, m1 = /\d+(%|px|r?em|[sdl]?v([hwib]|min|max)|pt|pc|in|cm|mm|cap|ch|ex|r?lh|cq(w|h|i|b|min|max))|\b(calc|min|max|clamp)\(.+\)|^0$/, p1 = /^(rgba?|hsla?|hwb|(ok)?(lab|lch)|color-mix|color|light-dark)\(.+\)$/, h1 = /^(inset_)?-?((\d+)?\.?(\d+)[a-z]+|0)_-?((\d+)?\.?(\d+)[a-z]+|0)/, g1 = /^(url|image|image-set|cross-fade|element|(repeating-)?(linear|radial|conic)-gradient)\(.+\)$/, ra = (n) => d1.test(n), kt = (n) => !!n && !Number.isNaN(Number(n)), bn = (n) => !!n && Number.isInteger(Number(n)), $o = (n) => n.endsWith("%") && kt(n.slice(0, -1)), Rn = (n) => f1.test(n), Op = () => !0, b1 = (n) => (
  // `colorFunctionRegex` check is necessary because color functions can have percentages in them which which would be incorrectly classified as lengths.
  // For example, `hsl(0 0% 0%)` would be classified as a length without this check.
  // I could also use lookbehind assertion in `lengthUnitRegex` but that isn't supported widely enough.
  m1.test(n) && !p1.test(n)
), Gc = () => !1, v1 = (n) => h1.test(n), y1 = (n) => g1.test(n), x1 = (n) => !st(n) && !ot(n), w1 = (n) => n.startsWith("@container") && (n[10] === "/" && n[11] !== void 0 || n[11] === "s" && n[16] !== void 0 && n.startsWith("-size/", 10) || n[11] === "n" && n[18] !== void 0 && n.startsWith("-normal/", 10)), _1 = (n) => fa(n, Bp, Gc), st = (n) => Ap.test(n), Oa = (n) => fa(n, Hp, b1), xm = (n) => fa(n, M1, kt), k1 = (n) => fa(n, qp, Op), S1 = (n) => fa(n, Up, Gc), wm = (n) => fa(n, Rp, Gc), E1 = (n) => fa(n, Dp, y1), Si = (n) => fa(n, Lp, v1), ot = (n) => jp.test(n), ar = (n) => Ha(n, Hp), N1 = (n) => Ha(n, Up), _m = (n) => Ha(n, Rp), z1 = (n) => Ha(n, Bp), T1 = (n) => Ha(n, Dp), Ei = (n) => Ha(n, Lp, !0), C1 = (n) => Ha(n, qp, !0), fa = (n, a, r) => {
  const i = Ap.exec(n);
  return i ? i[1] ? a(i[1]) : r(i[2]) : !1;
}, Ha = (n, a, r = !1) => {
  const i = jp.exec(n);
  return i ? i[1] ? a(i[1]) : r : !1;
}, Rp = (n) => n === "position" || n === "percentage", Dp = (n) => n === "image" || n === "url", Bp = (n) => n === "length" || n === "size" || n === "bg-size", Hp = (n) => n === "length", M1 = (n) => n === "number", Up = (n) => n === "family-name", qp = (n) => n === "number" || n === "weight", Lp = (n) => n === "shadow", A1 = () => {
  const n = se("color"), a = se("font"), r = se("text"), i = se("font-weight"), s = se("tracking"), c = se("leading"), f = se("breakpoint"), d = se("container"), p = se("spacing"), g = se("radius"), y = se("shadow"), v = se("inset-shadow"), b = se("text-shadow"), k = se("drop-shadow"), C = se("blur"), E = se("perspective"), M = se("aspect"), L = se("ease"), N = se("animate"), D = () => ["auto", "avoid", "all", "avoid-page", "page", "left", "right", "column"], Q = () => [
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
  ], J = () => [...Q(), ot, st], I = () => ["auto", "hidden", "clip", "visible", "scroll"], w = () => ["auto", "contain", "none"], h = () => [ot, st, p], x = () => [ra, "full", "auto", ...h()], z = () => [bn, "none", "subgrid", ot, st], S = () => ["auto", {
    span: ["full", bn, ot, st]
  }, bn, ot, st], A = () => [bn, "auto", ot, st], H = () => ["auto", "min", "max", "fr", ot, st], F = () => ["start", "end", "center", "between", "around", "evenly", "stretch", "baseline", "center-safe", "end-safe"], $ = () => ["start", "end", "center", "stretch", "center-safe", "end-safe"], T = () => ["auto", ...h()], R = () => [ra, "auto", "full", "dvw", "dvh", "lvw", "lvh", "svw", "svh", "min", "max", "fit", ...h()], K = () => [d, ra, "screen", "full", "dvw", "lvw", "svw", "min", "max", "fit", ...h()], q = () => [ra, "screen", "full", "lh", "dvh", "lvh", "svh", "min", "max", "fit", ...h()], G = () => [n, ot, st], j = () => [...Q(), _m, wm, {
    position: [ot, st]
  }], W = () => ["no-repeat", {
    repeat: ["", "x", "y", "space", "round"]
  }], at = () => ["auto", "cover", "contain", z1, _1, {
    size: [ot, st]
  }], lt = () => [$o, ar, Oa], ut = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    "full",
    g,
    ot,
    st
  ], ft = () => ["", kt, ar, Oa], St = () => ["solid", "dashed", "dotted", "double"], $t = () => ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"], bt = () => [kt, $o, _m, wm], on = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    C,
    ot,
    st
  ], cn = () => ["none", kt, ot, st], be = () => ["none", kt, ot, st], Ae = () => [kt, ot, st], un = () => [ra, "full", ...h()];
  return {
    cacheSize: 500,
    theme: {
      animate: ["spin", "ping", "pulse", "bounce"],
      aspect: ["video"],
      blur: [Rn],
      breakpoint: [Rn],
      color: [Op],
      container: [Rn],
      "drop-shadow": [Rn],
      ease: ["in", "out", "in-out"],
      font: [x1],
      "font-weight": ["thin", "extralight", "light", "normal", "medium", "semibold", "bold", "extrabold", "black"],
      "inset-shadow": [Rn],
      leading: ["none", "tight", "snug", "normal", "relaxed", "loose"],
      perspective: ["dramatic", "near", "normal", "midrange", "distant", "none"],
      radius: [Rn],
      shadow: [Rn],
      spacing: ["px", kt],
      text: [Rn],
      "text-shadow": [Rn],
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
      "container-named": [w1],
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
        z: [bn, "auto", ot, st]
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
        order: [bn, "first", "last", "none", ot, st]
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
        justify: [...F(), "normal"]
      }],
      /**
       * Justify Items
       * @see https://tailwindcss.com/docs/justify-items
       */
      "justify-items": [{
        "justify-items": [...$(), "normal"]
      }],
      /**
       * Justify Self
       * @see https://tailwindcss.com/docs/justify-self
       */
      "justify-self": [{
        "justify-self": ["auto", ...$()]
      }],
      /**
       * Align Content
       * @see https://tailwindcss.com/docs/align-content
       */
      "align-content": [{
        content: ["normal", ...F()]
      }],
      /**
       * Align Items
       * @see https://tailwindcss.com/docs/align-items
       */
      "align-items": [{
        items: [...$(), {
          baseline: ["", "last"]
        }]
      }],
      /**
       * Align Self
       * @see https://tailwindcss.com/docs/align-self
       */
      "align-self": [{
        self: ["auto", ...$(), {
          baseline: ["", "last"]
        }]
      }],
      /**
       * Place Content
       * @see https://tailwindcss.com/docs/place-content
       */
      "place-content": [{
        "place-content": F()
      }],
      /**
       * Place Items
       * @see https://tailwindcss.com/docs/place-items
       */
      "place-items": [{
        "place-items": [...$(), "baseline"]
      }],
      /**
       * Place Self
       * @see https://tailwindcss.com/docs/place-self
       */
      "place-self": [{
        "place-self": ["auto", ...$()]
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
        m: T()
      }],
      /**
       * Margin Inline
       * @see https://tailwindcss.com/docs/margin
       */
      mx: [{
        mx: T()
      }],
      /**
       * Margin Block
       * @see https://tailwindcss.com/docs/margin
       */
      my: [{
        my: T()
      }],
      /**
       * Margin Inline Start
       * @see https://tailwindcss.com/docs/margin
       */
      ms: [{
        ms: T()
      }],
      /**
       * Margin Inline End
       * @see https://tailwindcss.com/docs/margin
       */
      me: [{
        me: T()
      }],
      /**
       * Margin Block Start
       * @see https://tailwindcss.com/docs/margin
       */
      mbs: [{
        mbs: T()
      }],
      /**
       * Margin Block End
       * @see https://tailwindcss.com/docs/margin
       */
      mbe: [{
        mbe: T()
      }],
      /**
       * Margin Top
       * @see https://tailwindcss.com/docs/margin
       */
      mt: [{
        mt: T()
      }],
      /**
       * Margin Right
       * @see https://tailwindcss.com/docs/margin
       */
      mr: [{
        mr: T()
      }],
      /**
       * Margin Bottom
       * @see https://tailwindcss.com/docs/margin
       */
      mb: [{
        mb: T()
      }],
      /**
       * Margin Left
       * @see https://tailwindcss.com/docs/margin
       */
      ml: [{
        ml: T()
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
        font: [i, C1, k1]
      }],
      /**
       * Font Stretch
       * @see https://tailwindcss.com/docs/font-stretch
       */
      "font-stretch": [{
        "font-stretch": ["ultra-condensed", "extra-condensed", "condensed", "semi-condensed", "normal", "semi-expanded", "expanded", "extra-expanded", "ultra-expanded", $o, st]
      }],
      /**
       * Font Family
       * @see https://tailwindcss.com/docs/font-family
       */
      "font-family": [{
        font: [N1, S1, a]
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
        "line-clamp": [kt, "none", ot, xm]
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
        decoration: [kt, "from-font", "auto", ot, Oa]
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
        tab: [bn, ot, st]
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
          }, bn, ot, st],
          radial: ["", ot, st],
          conic: ["", bn, ot, st]
        }, T1, E1]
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
        "outline-offset": [kt, ot, st]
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
          y,
          Ei,
          Si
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
        "inset-shadow": ["none", v, Ei, Si]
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
        "ring-offset": [kt, Oa]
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
        "text-shadow": ["none", b, Ei, Si]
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
        opacity: [kt, ot, st]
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
        "mask-radial": [ot, st]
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
        "mask-radial-at": Q()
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
          Ei,
          Si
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
        ease: ["linear", "initial", L, ot, st]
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
        animate: ["none", N, ot, st]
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
        perspective: [E, ot, st]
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
        skew: Ae()
      }],
      /**
       * Skew X
       * @see https://tailwindcss.com/docs/skew
       */
      "skew-x": [{
        "skew-x": Ae()
      }],
      /**
       * Skew Y
       * @see https://tailwindcss.com/docs/skew
       */
      "skew-y": [{
        "skew-y": Ae()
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
        translate: un()
      }],
      /**
       * Translate X
       * @see https://tailwindcss.com/docs/translate
       */
      "translate-x": [{
        "translate-x": un()
      }],
      /**
       * Translate Y
       * @see https://tailwindcss.com/docs/translate
       */
      "translate-y": [{
        "translate-y": un()
      }],
      /**
       * Translate Z
       * @see https://tailwindcss.com/docs/translate
       */
      "translate-z": [{
        "translate-z": un()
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
        zoom: [bn, ot, st]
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
        fill: ["none", ...G()]
      }],
      /**
       * Stroke Width
       * @see https://tailwindcss.com/docs/stroke-width
       */
      "stroke-w": [{
        stroke: [kt, ar, Oa, xm]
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
}, j1 = /* @__PURE__ */ c1(A1);
function Dt(...n) {
  return j1(Np(n));
}
function O1(n, a, r) {
  return n.filter((i, s) => s !== a && (i.start + i.end) / 2 < r).length;
}
function R1(n, a, r, i) {
  const s = n.map(() => 0), c = n[a];
  if (!c) return s;
  const f = n[a + 1], d = n[a - 1], p = c.end - c.start + (f ? f.start - c.end : d ? c.start - d.end : 0);
  return n.forEach((g, y) => {
    a < r && y > a && y <= r ? s[y] = -p : r < a && y >= r && y < a && (s[y] = p);
  }), s[a] = Math.min(Math.max(i, n[0].start - c.start), n[n.length - 1].end - c.end), s;
}
const km = ["transform", "transition", "zIndex", "filter", "pointerEvents", "position"];
function D1(n, a) {
  for (let r = n.parentElement; r; r = r.parentElement) {
    const i = getComputedStyle(r)[a === "x" ? "overflowX" : "overflowY"];
    if ((i === "auto" || i === "scroll") && (a === "x" ? r.scrollWidth > r.clientWidth : r.scrollHeight > r.clientHeight)) return r;
  }
  return null;
}
function B1(n, a, r, i) {
  const s = n[a] ? D1(n[a], r) : null, c = () => s ? r === "x" ? s.scrollLeft : s.scrollTop : 0, f = (M) => (r === "x" ? M.clientX : M.clientY) + c(), d = f(i), p = c(), g = n.map((M) => {
    const L = M.getBoundingClientRect();
    return r === "x" ? { start: L.left + p, end: L.right + p } : { start: L.top + p, end: L.bottom + p };
  }), y = n.map((M) => km.map((L) => M.style[L])), v = typeof matchMedia == "function" && matchMedia("(prefers-reduced-motion: reduce)").matches, b = r === "x" ? "translateX" : "translateY";
  let k = !1;
  const C = { to: a };
  n.forEach((M, L) => {
    if (M.style.pointerEvents = "none", L !== a) {
      v || (M.style.transition = "transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)");
      return;
    }
    getComputedStyle(M).position === "static" && (M.style.position = "relative"), M.style.zIndex = "30", M.style.filter = "drop-shadow(0 6px 10px rgba(0, 0, 0, 0.45))";
  });
  const E = (M, L) => {
    C.to = M, R1(g, a, M, L).forEach((N, D) => {
      n[D].style.transform = N ? `${b}(${N}px)` : "";
    });
  };
  return {
    from: a,
    get to() {
      return C.to;
    },
    slot: (M) => O1(g, a, f(M)),
    apply: (M, L) => {
      k || E(M, f(L) - d);
    },
    rest: () => {
      k || E(a, 0);
    },
    end: () => {
      k || (k = !0, n.forEach((M, L) => km.forEach((N, D) => {
        M.style[N] = y[L][D];
      })));
    }
  };
}
const H1 = 5;
let Fo = !1;
function U1(n, a) {
  if (n.button !== 0 || Fo) return;
  const r = { clientX: n.clientX, clientY: n.clientY }, i = n.currentTarget, s = n.pointerId;
  let c = null, f, d = !1;
  const p = { cursor: document.body.style.cursor, userSelect: document.body.style.userSelect }, g = (C) => {
    if (d) return;
    d = !0, window.removeEventListener("pointermove", y), window.removeEventListener("pointerup", v), window.removeEventListener("pointercancel", b), window.removeEventListener("keydown", k, !0), window.removeEventListener("blur", b), i.removeEventListener("lostpointercapture", b);
    try {
      i.releasePointerCapture(s);
    } catch {
    }
    if (!c) return;
    Fo = !1, document.body.style.cursor = p.cursor, document.body.style.userSelect = p.userSelect, c.end();
    const E = (M) => M.stopPropagation();
    window.addEventListener("click", E, { capture: !0, once: !0 }), setTimeout(() => window.removeEventListener("click", E, !0), 0), f?.(), a.onEnd(C, c);
  }, y = (C) => {
    if (!c) {
      if (Math.hypot(C.clientX - r.clientX, C.clientY - r.clientY) < H1) return;
      const E = a.items();
      c = B1(E, a.from(E), a.axis, r), Fo = !0, document.body.style.cursor = "grabbing", document.body.style.userSelect = "none";
      try {
        i.setPointerCapture(s);
      } catch {
      }
      i.addEventListener("lostpointercapture", b);
      const M = a.onStart?.();
      f = typeof M == "function" ? M : void 0;
    }
    a.onMove(C, c);
  }, v = () => g(!0), b = () => g(!1), k = (C) => {
    C.key === "Escape" && (C.stopPropagation(), g(!1));
  };
  window.addEventListener("pointermove", y), window.addEventListener("pointerup", v), window.addEventListener("pointercancel", b), window.addEventListener("keydown", k, !0), window.addEventListener("blur", b);
}
const Gp = typeof navigator < "u" && /Mac/i.test(navigator.platform), Fi = {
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
for (let n = 1; n <= 12; n++) Fi[`f${n}`] = `F${n}`;
const q1 = Object.fromEntries(Object.entries(Fi).map(([n, a]) => [a, n])), L1 = {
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
function G1(n) {
  const a = /^Key([A-Z])$/.exec(n) ?? /^Digit(\d)$/.exec(n);
  return a ? a[1].toLowerCase() : q1[n];
}
const Sm = /* @__PURE__ */ new Map();
function Yp(n, a = Gp) {
  const r = `${a}|${n}`, i = Sm.get(r);
  if (i) return i;
  const s = { cmd: !1, ctrl: !1, shift: !1, alt: !1, code: "" };
  for (const c of n.split("+"))
    if (c === "mod")
      a ? s.cmd = !0 : (s.ctrl = !0, s.shift = !0);
    else if (c === "cmd" || c === "ctrl" || c === "shift" || c === "alt") s[c] = !0;
    else if (/^[a-z]$/.test(c))
      s.code = `Key${c.toUpperCase()}`, s.letter = c;
    else if (/^[0-9]$/.test(c)) s.code = `Digit${c}`;
    else if (Fi[c]) s.code = Fi[c];
    else throw new Error(`unknown key "${c}" in "${n}"`);
  if (!s.code) throw new Error(`no key in "${n}"`);
  return Sm.set(r, s), s;
}
new Set(["cmd+q", "cmd+h", "cmd+alt+h", "cmd+m", "cmd+ctrl+f", "cmd+z", "cmd+shift+z", "cmd+x", "cmd+c", "cmd+v", "cmd+a"].map((n) => {
  const a = Yp(n, !0);
  return [a.cmd && "cmd", a.ctrl && "ctrl", a.alt && "alt", a.shift && "shift", a.code].filter(Boolean).join("+");
}));
function Y1(n, a = Gp) {
  const r = Yp(n, a), i = V1(G1(r.code) ?? "");
  return a ? `${r.ctrl ? "⌃" : ""}${r.alt ? "⌥" : ""}${r.shift ? "⇧" : ""}${r.cmd ? "⌘" : ""}${i}` : [r.ctrl && "Ctrl", r.alt && "Alt", r.shift && "Shift", i].filter(Boolean).join("+");
}
const V1 = (n) => L1[n] ?? n.toUpperCase(), Em = (n) => typeof n == "boolean" ? `${n}` : n === 0 ? "0" : n, Nm = Np, ls = (n, a) => (r) => {
  var i;
  if (a?.variants == null) return Nm(n, r?.class, r?.className);
  const { variants: s, defaultVariants: c } = a, f = Object.keys(s).map((g) => {
    const y = r?.[g], v = c?.[g];
    if (y === null) return null;
    const b = Em(y) || Em(v);
    return s[g][b];
  }), d = r && Object.entries(r).reduce((g, y) => {
    let [v, b] = y;
    return b === void 0 || (g[v] = b), g;
  }, {}), p = a == null || (i = a.compoundVariants) === null || i === void 0 ? void 0 : i.reduce((g, y) => {
    let { class: v, className: b, ...k } = y;
    return Object.entries(k).every((C) => {
      let [E, M] = C;
      return Array.isArray(M) ? M.includes({
        ...c,
        ...d
      }[E]) : {
        ...c,
        ...d
      }[E] === M;
    }) ? [
      ...g,
      v,
      b
    ] : g;
  }, []);
  return Nm(n, f, p, r?.class, r?.className);
}, K1 = ls(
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
), Q1 = ls(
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
function X1({ className: n, ...a } = {}) {
  return Dt(Q1(a), n);
}
const Vp = "shrink-0 cursor-pointer rounded-ui bg-transparent px-[0.2rem] py-[0.1rem] text-[0.8rem] leading-none text-subtext-0 [font-family:inherit] [border:none] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-accent", vr = "cursor-pointer rounded-ui bg-transparent text-subtext-0 [border:0] [font-family:inherit] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg disabled:cursor-not-allowed disabled:opacity-40", Z1 = ls(`${vr} shrink-0 focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:-2px]`, {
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
function J1({ className: n, ...a } = {}) {
  return Dt(Z1(a), n);
}
const yr = "overflow-hidden rounded-ui bg-surface-1 py-[0.3rem] shadow-[0_8px_24px_rgba(0,0,0,0.45)]", vc = ls(
  "pane-context-menu__item block w-full cursor-pointer bg-transparent px-[0.9rem] py-[0.45rem] text-left text-[0.82rem] [border:none] [font-family:inherit] [transition:background_0.1s_ease] hover:bg-surface-0 disabled:cursor-not-allowed disabled:bg-transparent disabled:opacity-40",
  { variants: { danger: { true: "text-red", false: "text-fg" } }, defaultVariants: { danger: !1 } }
), W1 = "my-1 h-px bg-overlay-0";
function $1({ size: n = 14, className: a }) {
  return /* @__PURE__ */ V.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true", children: [
    /* @__PURE__ */ V.jsx("circle", { cx: "3.5", cy: "8", r: "1.1" }),
    /* @__PURE__ */ V.jsx("circle", { cx: "8", cy: "8", r: "1.1" }),
    /* @__PURE__ */ V.jsx("circle", { cx: "12.5", cy: "8", r: "1.1" })
  ] });
}
function F1({ size: n = 16, className: a }) {
  return /* @__PURE__ */ V.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ V.jsx("path", { d: "M6.6 1.8h2.8l.4 1.6 1.1.6 1.5-.6 1.4 2.4-1.2 1.1v1.3l1.2 1.1-1.4 2.4-1.5-.6-1.1.6-.4 1.6H6.6l-.4-1.6-1.1-.6-1.5.6-1.4-2.4 1.2-1.1V7.3L2.2 6.2l1.4-2.4 1.5.6 1.1-.6z" }),
    /* @__PURE__ */ V.jsx("circle", { cx: "8", cy: "8", r: "2" })
  ] });
}
function I1({ size: n = 14, className: a }) {
  return /* @__PURE__ */ V.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ V.jsx("path", { d: "M3.5 3.5l9 9M12.5 3.5l-9 9" }) });
}
function Kp({ size: n = 14, className: a }) {
  return /* @__PURE__ */ V.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ V.jsx("path", { d: "M8 2.5v11M2.5 8h11" }) });
}
function P1({ size: n = 14, className: a }) {
  return /* @__PURE__ */ V.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ V.jsx("rect", { x: "5.5", y: "5.5", width: "8", height: "8", rx: "1.5" }),
    /* @__PURE__ */ V.jsx("path", { d: "M10.5 3.5V3A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" })
  ] });
}
function ty({ size: n = 14, className: a }) {
  return /* @__PURE__ */ V.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ V.jsx("path", { d: "M3 8.5l3.2 3.2L13 4.5" }) });
}
const zm = {
  connected: "host-state--connected bg-accent",
  connecting: "host-state--connecting animate-host-pulse bg-yellow",
  error: "host-state--error bg-red",
  disabled: "host-state--disabled bg-subtext-0"
};
function ey({ state: n, error: a }) {
  return /* @__PURE__ */ V.jsx(
    "span",
    {
      className: Dt("host-state inline-block h-2 w-2 shrink-0 rounded-[50%]", zm[n] ?? zm.disabled),
      title: n === "error" && a ? a : n
    }
  );
}
function ny({ title: n, onClose: a, children: r, testId: i }) {
  return br(
    /* @__PURE__ */ V.jsx(
      "div",
      {
        className: "fixed inset-0 z-[2100] flex items-center justify-center bg-[rgba(0,0,0,0.55)]",
        onMouseDown: (s) => {
          s.target === s.currentTarget && a();
        },
        onKeyDown: (s) => {
          s.key === "Escape" && a();
        },
        children: /* @__PURE__ */ V.jsxs(
          "div",
          {
            className: "grid max-h-[85vh] w-[min(30rem,92vw)] gap-[0.6rem] overflow-y-auto rounded-ui bg-panel-bg p-4 shadow-[0_8px_32px_rgba(0,0,0,0.5)]",
            role: "dialog",
            "aria-modal": "true",
            "aria-label": n,
            "data-testid": i,
            children: [
              /* @__PURE__ */ V.jsx("h2", { className: "m-0 text-[0.9rem] font-semibold text-fg", children: n }),
              r
            ]
          }
        )
      }
    ),
    document.body
  );
}
const ay = ["claude", "codex", "pi", "omp"].map((n) => ({ value: n, label: n })), ly = "rounded-ui bg-surface-1 px-2 py-1 text-inherit [border:0] [font:inherit]", ry = "Another view holds this terminal's input. Take control of the terminal to answer these.";
function iy(n) {
  return [n.agent, n.model, n.effort ? `effort ${n.effort}` : void 0, n.worktree ? "own worktree" : void 0].filter(Boolean).join(" · ");
}
function sy(n) {
  return [n.fromProvider, n.fromLabel && `“${n.fromLabel}”`].filter(Boolean).join(" ") || "another session";
}
function oy(n) {
  return n.task.trim().split(`
`)[0] || "Task";
}
function cy(n) {
  return n.flatMap((a) => a.items.filter((r) => r.state === "pending").map((r) => ({ card: a, item: r })));
}
function uy({ card: n, item: a, canAct: r, back: i, run: s, here: c }) {
  const f = n.efforts ?? {}, [d, p] = B.useState(a.agent), [g, y] = B.useState(a.model ?? ""), [v, b] = B.useState(a.effort ?? ""), [k, C] = B.useState(a.worktree);
  return /* @__PURE__ */ V.jsxs("div", { className: "grid gap-2 text-[0.8rem]", "data-testid": "native-cli-suggestion-details", children: [
    /* @__PURE__ */ V.jsx("div", { className: "max-h-48 overflow-y-auto whitespace-pre-wrap rounded-ui bg-surface-0 p-2", "data-testid": "native-cli-suggestion-task", children: a.task }),
    /* @__PURE__ */ V.jsxs("div", { className: "flex flex-wrap items-center gap-2", "data-testid": "native-cli-suggestion-options-form", children: [
      /* @__PURE__ */ V.jsxs("label", { className: "flex items-center gap-1", children: [
        "Agent",
        /* @__PURE__ */ V.jsx(Tc, { value: d, ariaLabel: "Agent", testId: "native-cli-suggestion-agent", onChange: p, options: ay })
      ] }),
      /* @__PURE__ */ V.jsxs("label", { className: "flex items-center gap-1", children: [
        "Model",
        /* @__PURE__ */ V.jsx("input", { type: "text", value: g, placeholder: "the agent's default", "aria-label": "Model", "data-testid": "native-cli-suggestion-model", onChange: (E) => y(E.target.value), className: Dt(ly, "w-40") })
      ] }),
      f[d] ? /* @__PURE__ */ V.jsxs("label", { className: "flex items-center gap-1", children: [
        "Effort",
        /* @__PURE__ */ V.jsx(
          Tc,
          {
            value: f[d].includes(v) ? v : "",
            ariaLabel: "Effort",
            testId: "native-cli-suggestion-effort",
            onChange: b,
            options: [{ value: "", label: "the agent's default" }, ...f[d].map((E) => ({ value: E, label: E }))]
          }
        )
      ] }) : /* @__PURE__ */ V.jsxs("span", { className: "text-subtext-0", "data-testid": "native-cli-suggestion-no-effort", children: [
        d,
        " has no effort setting"
      ] }),
      /* @__PURE__ */ V.jsxs("label", { className: "flex items-center gap-1", children: [
        /* @__PURE__ */ V.jsx("input", { type: "checkbox", checked: k, "aria-label": "Own git worktree", "data-testid": "native-cli-suggestion-worktree", onChange: (E) => C(E.target.checked) }),
        "Own worktree"
      ] })
    ] }),
    /* @__PURE__ */ V.jsxs("div", { className: "flex justify-end gap-2", children: [
      /* @__PURE__ */ V.jsx("button", { type: "button", "data-testid": "native-cli-suggestion-back", onClick: i, className: Me({ size: "sm" }), children: "Back" }),
      c && /* @__PURE__ */ V.jsx("button", { type: "button", disabled: !r, "data-testid": "native-cli-suggestion-here", onClick: c, className: Me({ size: "sm" }), children: "Do it here" }),
      /* @__PURE__ */ V.jsx("button", { type: "button", disabled: !r, "data-testid": "native-cli-suggestion-cancel", onClick: () => s({ action: "dismiss" }), className: Me({ size: "sm" }), children: "Cancel" }),
      /* @__PURE__ */ V.jsx("button", { type: "button", disabled: !r, "data-testid": "native-cli-suggestion-approve", onClick: () => s({ action: "start", agent: d, model: g.trim(), effort: f[d]?.includes(v) ? v : "", worktree: k }), className: Me({ size: "sm", variant: "soft" }), children: "Approve" })
    ] })
  ] });
}
function dy({ held: n, canAct: a, act: r, onOpen: i }) {
  const [s, c] = B.useState(!1), [f, d] = B.useState(""), p = !a || s, g = async (y) => {
    c(!0), d("");
    try {
      const v = await r(y);
      v.outcome === "refused" && d(v.reason || "Perch refused");
    } finally {
      c(!1);
    }
  };
  return /* @__PURE__ */ V.jsxs("section", { "aria-label": "Messages waiting for you", className: "grid gap-1", "data-testid": "native-cli-inbound", children: [
    /* @__PURE__ */ V.jsx("h3", { className: "m-0 text-[0.8rem] font-semibold text-subtext-0", children: "Messages waiting for you" }),
    /* @__PURE__ */ V.jsx("ul", { className: "m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0", children: n.map((y) => /* @__PURE__ */ V.jsxs("li", { className: "grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]", "data-testid": "native-cli-held", "data-held": y.id, children: [
      /* @__PURE__ */ V.jsxs("div", { className: "flex items-center gap-2", children: [
        /* @__PURE__ */ V.jsx("span", { className: "min-w-0 flex-1 truncate text-subtext-0", "data-testid": "native-cli-held-from", children: sy(y) }),
        /* @__PURE__ */ V.jsx("button", { type: "button", "data-testid": "native-cli-held-open", onClick: () => i(y.fromSessionId), className: Me({ size: "sm" }), children: "Open" }),
        /* @__PURE__ */ V.jsx("button", { type: "button", disabled: p, "data-testid": "native-cli-held-deliver", onClick: () => void g({ action: "deliver", messageId: y.id }), className: Me({ size: "sm", variant: "soft" }), children: "Deliver" }),
        /* @__PURE__ */ V.jsx("button", { type: "button", disabled: p, "data-testid": "native-cli-held-discard", onClick: () => void g({ action: "discard", messageId: y.id }), className: Me({ size: "sm" }), children: "Discard" })
      ] }),
      /* @__PURE__ */ V.jsxs("p", { className: "m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]", "data-testid": "native-cli-held-text", children: [
        y.text,
        y.truncated ? " …" : ""
      ] })
    ] }, y.id)) }),
    f && /* @__PURE__ */ V.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-inbound-note", children: f }),
    n.length > 1 && /* @__PURE__ */ V.jsxs("div", { className: "flex justify-end gap-2", children: [
      /* @__PURE__ */ V.jsx("button", { type: "button", disabled: p, "data-testid": "native-cli-held-discard-all", onClick: () => void g({ action: "discard_all" }), className: Me({ size: "sm" }), children: "Discard all" }),
      /* @__PURE__ */ V.jsxs("button", { type: "button", disabled: p, "data-testid": "native-cli-held-deliver-all", onClick: () => void g({ action: "deliver_all" }), className: Me({ size: "sm", variant: "soft" }), children: [
        "Deliver all (",
        n.length,
        ")"
      ] })
    ] })
  ] });
}
function fy({ cards: n, canAct: a, onAct: r, onClose: i, inbound: s, onSendHere: c }) {
  const [f, d] = B.useState(!1), [p, g] = B.useState({}), [y, v] = B.useState(null), b = B.useRef([]), k = cy(n), C = k.find((I) => I.item.id === y), E = s?.state.held ?? [], M = k.length + E.length;
  gt(() => {
    M || i();
  }, [M, i]);
  const L = !a || f, N = (I, w) => {
    const h = w.outcome === "started" || w.outcome === "dismissed" || w.outcome === "handed";
    g((x) => ({ ...x, [I]: h ? "" : w.reason || (w.outcome === "partial" ? "Some tasks were not started" : "Perch refused") }));
  }, D = async (I, w, h) => {
    d(!0);
    try {
      N(I, await r(w, h));
    } finally {
      d(!1);
    }
  }, Q = async (I) => {
    d(!0);
    try {
      let w = "";
      for (const h of new Set(k.map((x) => x.card))) {
        const x = await r(h.id, I);
        !(x.outcome === "started" || x.outcome === "dismissed" || x.outcome === "handed") && !w && (w = x.reason || "Perch refused");
      }
      g((h) => ({ ...h, all: w }));
    } finally {
      d(!1);
    }
  }, J = async (I, w) => {
    if (c) {
      d(!0);
      try {
        const h = await c(w.task);
        h.ok ? N(w.id, await r(I, { action: "handed", suggestionId: w.id })) : g((x) => ({ ...x, [w.id]: h.reason || "The message was not sent" }));
      } finally {
        d(!1);
      }
    }
  };
  return /* @__PURE__ */ V.jsxs(yh, { title: C ? "Pending decision" : `Pending decisions (${M})`, onClose: i, testId: "terminal-decisions", children: [
    !a && /* @__PURE__ */ V.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-lease", children: ry }),
    C ? /* @__PURE__ */ V.jsxs(V.Fragment, { children: [
      p[C.item.id] && /* @__PURE__ */ V.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: p[C.item.id] }),
      /* @__PURE__ */ V.jsx(
        uy,
        {
          card: C.card,
          item: C.item,
          canAct: !L,
          back: () => v(null),
          run: (I) => void D(C.item.id, C.card.id, { ...I, suggestionId: C.item.id }),
          here: c ? () => void J(C.card.id, C.item) : void 0
        },
        C.item.id
      )
    ] }) : /* @__PURE__ */ V.jsxs(V.Fragment, { children: [
      k.length > 0 && /* @__PURE__ */ V.jsxs(V.Fragment, { children: [
        /* @__PURE__ */ V.jsx("ul", { className: "m-0 grid max-h-[50vh] list-none gap-1 overflow-y-auto p-0", "aria-label": "Pending decisions", children: k.map(({ card: I, item: w }, h) => /* @__PURE__ */ V.jsxs(
          "li",
          {
            ref: (x) => {
              b.current[h] = x;
            },
            tabIndex: 0,
            autoFocus: h === 0,
            "data-testid": "native-cli-suggestion",
            "data-suggestion": w.id,
            className: "flex items-center gap-2 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem] focus-visible:outline focus-visible:outline-1 focus-visible:outline-fg",
            onKeyDown: (x) => {
              x.nativeEvent.isComposing || (x.key === "Enter" && x.target === x.currentTarget && !L ? (x.preventDefault(), D(w.id, I.id, { action: "start", suggestionId: w.id })) : x.key === "ArrowDown" ? (x.preventDefault(), b.current[h + 1]?.focus()) : x.key === "ArrowUp" && (x.preventDefault(), b.current[h - 1]?.focus()));
            },
            children: [
              /* @__PURE__ */ V.jsxs("button", { type: "button", title: w.task, "data-testid": "native-cli-suggestion-open", onClick: () => v(w.id), className: "grid min-w-0 flex-1 gap-0.5 text-left text-inherit [background:none] [border:0] [font:inherit]", children: [
                /* @__PURE__ */ V.jsx("span", { className: "truncate", "data-testid": "native-cli-suggestion-name", children: oy(w) }),
                p[w.id] ? /* @__PURE__ */ V.jsx("span", { className: "truncate text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: p[w.id] }) : /* @__PURE__ */ V.jsx("span", { className: "truncate text-subtext-0", "data-testid": "native-cli-suggestion-options", children: iy(w) })
              ] }),
              /* @__PURE__ */ V.jsx("button", { type: "button", disabled: L, "data-testid": "native-cli-suggestion-approve", onClick: () => void D(w.id, I.id, { action: "start", suggestionId: w.id }), className: Me({ size: "sm", variant: "soft" }), children: "Approve" }),
              /* @__PURE__ */ V.jsx("button", { type: "button", disabled: L, "data-testid": "native-cli-suggestion-cancel", onClick: () => void D(w.id, I.id, { action: "dismiss", suggestionId: w.id }), className: Me({ size: "sm" }), children: "Cancel" })
            ]
          },
          w.id
        )) }),
        p.all && /* @__PURE__ */ V.jsx("div", { className: "text-[0.8rem] text-yellow", role: "status", "data-testid": "native-cli-suggestion-note", children: p.all }),
        /* @__PURE__ */ V.jsxs("div", { className: "flex justify-end gap-2", children: [
          /* @__PURE__ */ V.jsx("button", { type: "button", disabled: L, "data-testid": "native-cli-suggestion-cancel-all", onClick: () => void Q({ action: "dismiss" }), className: Me({ size: "sm" }), children: "Cancel all" }),
          /* @__PURE__ */ V.jsx("button", { type: "button", disabled: L, "data-testid": "native-cli-suggestion-approve-all", onClick: () => void Q({ action: "start_all" }), className: Me({ size: "sm", variant: "soft" }), children: "Approve all" })
        ] })
      ] }),
      s && E.length > 0 && /* @__PURE__ */ V.jsx(dy, { held: E, canAct: a, act: s.act, onOpen: s.onOpen })
    ] })
  ] });
}
//! markdown.mjs: how much of a Markdown file the preview renders, cut where the web cuts it (`renderFilePreview` in
//! `packages/web/src/markdown.ts`). The document itself is drawn by the window's Markdown engine (`MarkdownPreview` in
//! `sdk.mjs`, `perch-markdown`).
const Di = 2e5;
function my(n) {
  if (n.length <= Di) return { source: n, truncated: !1 };
  const a = n.lastIndexOf(`
`, Di);
  return { source: n.slice(0, a > 0 ? a : Di), truncated: !0 };
}
function py(n) {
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
let Bi = null;
const hy = (n) => {
  Bi = n;
};
function dt() {
  const n = (typeof Bi == "function" ? Bi() : Bi) ?? globalThis.perch;
  if (!n) throw new Error("@perch/sdk: no perch host (globalThis.perch) is set");
  return n;
}
const Ni = 4, ia = 8, gy = "flex w-full cursor-pointer items-center justify-between gap-3 px-[0.9rem] py-[0.4rem] text-left text-[0.82rem] text-fg max-[700px]:min-h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-40", Tm = (n) => n.text ?? (typeof n.label == "string" ? n.label : n.value);
function by({ value: n, onChange: a, options: r, className: i, ariaLabel: s, testId: c, id: f, title: d, disabled: p, placeholder: g, freeText: y, onKeyDown: v }) {
  const b = B.useId(), [k, C] = B.useState(!1), [E, M] = B.useState(-1), [L, N] = B.useState(!1), D = B.useRef(null), Q = B.useRef(null), [J, I] = B.useState({}), w = B.useRef({ text: "", at: 0 }), h = y && L && n ? r.filter((q) => Tm(q).toLowerCase().includes(n.toLowerCase()) || q.value.toLowerCase().includes(n.toLowerCase())) : r, x = r.find((q) => q.value === n), z = (q) => `${b}-${q}`;
  function S(q) {
    p || (M(q), C(!0));
  }
  function A() {
    C(!1), N(!1), M(-1);
  }
  function H(q) {
    !q || q.disabled || (a(q.value), A());
  }
  function F(q, G) {
    for (let j = 1; j <= h.length; j++) {
      const W = (q + G * j + h.length * j) % h.length;
      if (!h[W].disabled) return W;
    }
    return q;
  }
  const $ = () => h.findIndex((q) => !q.disabled), T = () => h.length - 1 - [...h].reverse().findIndex((q) => !q.disabled);
  Ba(() => {
    if (!k || !D.current) {
      I((at) => at.left === void 0 ? at : {});
      return;
    }
    const q = D.current.getBoundingClientRect(), G = window.innerHeight - q.bottom - Ni - ia, j = q.top - Ni - ia, W = G < 160 && j > G;
    I({
      position: "fixed",
      left: Math.min(Math.max(ia, q.left), Math.max(ia, window.innerWidth - q.width - ia)),
      // As wide as its longest label (a session title, a path), never wider than the window.
      width: "max-content",
      minWidth: q.width,
      maxWidth: window.innerWidth - 2 * ia,
      maxHeight: Math.min(W ? j : G, 320),
      ...W ? { bottom: window.innerHeight - q.top + Ni } : { top: q.bottom + Ni },
      overflowY: "auto"
    });
  }, [k, h.length]), Ba(() => {
    const q = Q.current;
    if (!k || !q || J.left === void 0) return;
    const G = q.getBoundingClientRect().right, j = window.innerWidth - ia;
    G > j && I((W) => ({ ...W, left: Math.max(ia, Number(W.left) - (G - j)) }));
  }, [k, J]), gt(() => {
    if (!k) return;
    const q = (G) => {
      const j = G.target;
      (j === document || j instanceof Node && D.current && j.contains(D.current)) && A();
    };
    return window.addEventListener("resize", A), window.addEventListener("scroll", q, !0), () => {
      window.removeEventListener("resize", A), window.removeEventListener("scroll", q, !0);
    };
  }, [k]), gt(() => {
    const q = k && E >= 0 ? document.getElementById(z(E)) : null, G = Q.current;
    !q || !G || (q.offsetTop < G.scrollTop ? G.scrollTop = q.offsetTop : q.offsetTop + q.offsetHeight > G.scrollTop + G.clientHeight && (G.scrollTop = q.offsetTop + q.offsetHeight - G.clientHeight));
  }, [k, E]), Zp(k, (q) => {
    q || A();
  }, D, Q);
  function R(q) {
    if (q.nativeEvent.isComposing) return;
    const G = () => {
      q.preventDefault(), q.stopPropagation();
    }, { key: j } = q;
    if (k) {
      if (j === "Escape") {
        G(), A();
        return;
      } else if (j === "Tab")
        A();
      else if (j === "ArrowDown" || j === "ArrowUp") {
        G(), h.length && M(E < 0 ? j === "ArrowDown" ? $() : T() : F(E, j === "ArrowDown" ? 1 : -1));
        return;
      } else if (j === "Home" && !y) {
        G(), M($());
        return;
      } else if (j === "End" && !y) {
        G(), M(T());
        return;
      } else if (j === "Enter" || j === " " && !y) {
        if (E >= 0 && h[E]) {
          G(), H(h[E]);
          return;
        }
        if (!y) {
          G(), A();
          return;
        }
      } else if (!y && j.length === 1 && !q.metaKey && !q.ctrlKey && !q.altKey) {
        const W = Date.now();
        w.current = { text: (W - w.current.at > 600 ? "" : w.current.text) + j.toLowerCase(), at: W };
        const at = Math.max(E, 0), lt = [...h.slice(at + (w.current.text.length === 1 ? 1 : 0)), ...h.slice(0, at + 1)].find((ut) => !ut.disabled && Tm(ut).toLowerCase().startsWith(w.current.text));
        lt && (G(), M(h.indexOf(lt)));
        return;
      }
    } else if (j === "ArrowDown" || j === "ArrowUp" || !y && (j === "Enter" || j === " ")) {
      G(), S(Math.max(0, h.findIndex((W) => W.value === n)));
      return;
    }
    v?.(q);
  }
  const K = {
    ref: (q) => {
      D.current = q;
    },
    id: f,
    title: d,
    disabled: p,
    "aria-label": s,
    "aria-expanded": k,
    "aria-controls": k ? b : void 0,
    "aria-activedescendant": k && E >= 0 ? z(E) : void 0,
    "data-testid": c,
    onKeyDown: R
  };
  return /* @__PURE__ */ V.jsxs(V.Fragment, { children: [
    y ? /* @__PURE__ */ V.jsx(
      "input",
      {
        ...K,
        type: "text",
        role: "combobox",
        "aria-autocomplete": "list",
        autoComplete: "off",
        placeholder: g,
        className: i,
        value: n,
        onChange: (q) => {
          a(q.target.value), N(!0), k ? M(-1) : (M(-1), C(!0));
        },
        onBlur: () => A()
      }
    ) : /* @__PURE__ */ V.jsxs(
      "button",
      {
        ...K,
        type: "button",
        role: "combobox",
        "aria-haspopup": "listbox",
        "data-value": n,
        className: Dt("inline-flex items-center justify-between gap-2 text-left [font-family:inherit] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50", i),
        onClick: () => k ? A() : S(Math.max(0, h.findIndex((q) => q.value === n))),
        children: [
          /* @__PURE__ */ V.jsx("span", { className: "min-w-0 flex-1 truncate", children: x ? x.label : g ?? "" }),
          /* @__PURE__ */ V.jsx(Kc, { open: !0, className: "shrink-0 text-subtext-0" })
        ]
      }
    ),
    k && h.length > 0 && br(
      /* @__PURE__ */ V.jsx(
        "div",
        {
          ref: Q,
          id: b,
          role: "listbox",
          "aria-label": s,
          className: Dt("z-[9999]", yr),
          style: J,
          onMouseDown: (q) => {
            q.preventDefault(), q.stopPropagation();
          },
          onClick: (q) => q.stopPropagation(),
          children: h.map((q, G) => /* @__PURE__ */ V.jsxs(
            "div",
            {
              id: z(G),
              role: "option",
              "aria-selected": q.value === n,
              "aria-disabled": q.disabled || void 0,
              "data-value": q.value,
              className: Dt(gy, G === E && !q.disabled && "bg-surface-0"),
              onMouseEnter: () => {
                q.disabled || M(G);
              },
              onClick: () => H(q),
              children: [
                /* @__PURE__ */ V.jsx("span", { className: "min-w-0 truncate", children: q.label }),
                q.value === n && /* @__PURE__ */ V.jsx("span", { "aria-hidden": "true", className: "shrink-0 text-accent", children: "✓" })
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
const Cm = 230, vy = 370;
function yy({ x: n, y: a, readOnly: r, canUndo: i, canRedo: s, hasSelection: c, onClose: f, actions: d }) {
  const p = B.useRef(null);
  gt(() => {
    const b = (C) => {
      p.current?.contains(C.target) || f();
    }, k = (C) => {
      C.key === "Escape" && (C.preventDefault(), f());
    };
    return document.addEventListener("mousedown", b), document.addEventListener("keydown", k), window.addEventListener("blur", f), window.addEventListener("resize", f), () => {
      document.removeEventListener("mousedown", b), document.removeEventListener("keydown", k), window.removeEventListener("blur", f), window.removeEventListener("resize", f);
    };
  }, [f]);
  const g = (b, k) => zc(mh ? b : k), y = (b, k, C, E, M = !1) => /* @__PURE__ */ V.jsxs("button", { type: "button", className: Dt(ph(), "flex items-center justify-between gap-6"), "data-testid": C, disabled: M, onClick: k, children: [
    /* @__PURE__ */ V.jsx("span", { children: b }),
    /* @__PURE__ */ V.jsx("span", { className: "text-[0.72rem] text-subtext-0", children: E })
  ] }), v = d.askAgent;
  return br(
    /* @__PURE__ */ V.jsxs(
      "div",
      {
        ref: p,
        className: yr,
        "data-testid": "editor-context-menu",
        style: {
          position: "fixed",
          top: Math.max(8, Math.min(a, window.innerHeight - vy - 8)),
          left: Math.max(8, Math.min(n, window.innerWidth - Cm - 8)),
          zIndex: 9999,
          minWidth: Cm
        },
        onContextMenu: (b) => b.preventDefault(),
        children: [
          v && /* @__PURE__ */ V.jsxs(V.Fragment, { children: [
            y(c ? "Ask agent about selection…" : "Ask agent about file…", v, "editor-menu-ask-agent", ""),
            /* @__PURE__ */ V.jsx("div", { className: qi })
          ] }),
          y("Undo", d.undo, "editor-menu-undo", g("cmd+z", "ctrl+z"), r || !i),
          y("Redo", d.redo, "editor-menu-redo", g("cmd+shift+z", "ctrl+y"), r || !s),
          /* @__PURE__ */ V.jsx("div", { className: qi }),
          y("Cut", d.cut, "editor-menu-cut", g("cmd+x", "ctrl+x"), r || !c),
          y("Copy", d.copy, "editor-menu-copy", g("cmd+c", "ctrl+c"), !c),
          y("Paste", d.paste, "editor-menu-paste", g("cmd+v", "ctrl+v"), r),
          y("Select All", d.selectAll, "editor-menu-select-all", g("cmd+a", "ctrl+a")),
          /* @__PURE__ */ V.jsx("div", { className: qi }),
          y("Find…", d.find, "editor-menu-find", g("cmd+f", "ctrl+f")),
          !r && y("Replace…", d.replace, "editor-menu-replace", g("cmd+alt+f", "ctrl+h")),
          y("Go to Line…", d.gotoLine, "editor-menu-goto", zc("ctrl+g"))
        ]
      }
    ),
    document.body
  );
}
const xy = "box-border min-h-[44px] cursor-pointer rounded-ui bg-transparent px-[0.7rem] py-[0.45rem] text-subtext-0 no-underline [border:0] [font-family:inherit] [font-weight:inherit] [line-height:inherit] text-[0.85rem] hover:bg-surface-1 hover:text-fg focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:2px] disabled:cursor-default disabled:opacity-[0.55]", wy = "m-0 mt-[0.4rem] text-[0.78rem] text-subtext-0", _y = "m-0 mb-2 text-[0.82rem] text-subtext-0", Qp = "rounded-ui bg-surface-1 text-fg [font-family:inherit]", Yc = `${Qp} px-2 py-[0.3rem] text-[0.8rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, ky = `${Yc} min-w-[5.5rem] shrink-0`, Vc = `${Qp} min-w-0 px-[0.55rem] py-[0.35rem] text-[0.82rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, Sy = `${Vc} flex-1 max-[700px]:flex-[1_1_100%]`, Ey = `${Vc} w-20 flex-[0_0_5rem] max-[700px]:w-24 max-[700px]:flex-[1_1_6rem]`, Ny = `${Vc} flex-[1_1_100%]`, zy = "flex flex-wrap items-center gap-[0.4rem]", Ty = "m-0 mb-2 flex list-none flex-col gap-[0.3rem] p-0", Cy = "flex items-center gap-2 max-[700px]:flex-wrap rounded-ui bg-surface-1 px-2 py-[0.35rem] text-[0.82rem]", My = `settings-modal__host-row ${Cy}`, Ay = "min-w-0 overflow-hidden font-semibold text-ellipsis whitespace-nowrap text-fg", jy = "min-w-0 flex-1 max-[700px]:basis-full overflow-hidden text-[0.78rem] text-ellipsis whitespace-nowrap text-subtext-0", Xp = "shrink-0 cursor-pointer rounded-ui px-[0.7rem] py-[0.35rem] max-[700px]:min-h-11 text-[0.82rem] font-semibold text-panel-bg [border:none] [font-family:inherit] [transition:opacity_0.12s_ease] hover:opacity-[0.85]", Oy = `${Xp} bg-accent`, Ry = `${Xp} ml-auto bg-red`;
function Kc({ open: n, size: a = 12, className: r }) {
  return /* @__PURE__ */ V.jsx("svg", { className: r, width: a, height: a, viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ V.jsx("path", { d: n ? "M2.5 4.5 6 8l3.5-3.5" : "M4.5 2.5 8 6l-3.5 3.5" }) });
}
function Dy({ label: n, items: a, testId: r, side: i = "right", up: s = !1, maxHeight: c = 320 }) {
  const [f, d] = B.useState(!1), [p, g] = B.useState(!1), y = B.useRef(null), v = B.useRef(null), b = () => [...v.current?.querySelectorAll('[role="menuitem"]') ?? []];
  gt(() => {
    f && p && (b()[0]?.focus(), g(!1));
  }, [f, p]);
  const k = () => {
    d(!0), g(!0);
  }, C = (M) => {
    (M.key === "ArrowRight" || M.key === "Enter" || M.key === " ") && (M.preventDefault(), k());
  }, E = (M) => {
    const L = b(), N = L.findIndex((D) => D === document.activeElement);
    M.key === "ArrowDown" || M.key === "ArrowUp" ? (M.preventDefault(), L[(N + (M.key === "ArrowDown" ? 1 : L.length - 1)) % L.length]?.focus()) : (M.key === "ArrowLeft" || M.key === "Escape") && (M.preventDefault(), M.stopPropagation(), d(!1), y.current?.focus());
  };
  return /* @__PURE__ */ V.jsxs("div", { className: "group/submenu relative", children: [
    /* @__PURE__ */ V.jsxs(
      "button",
      {
        ref: y,
        type: "button",
        role: "menuitem",
        "aria-haspopup": "menu",
        "aria-expanded": f,
        className: Dt(vc(), "flex items-center justify-between gap-2"),
        "data-testid": r,
        onClick: () => f ? d(!1) : k(),
        onKeyDown: C,
        children: [
          /* @__PURE__ */ V.jsx("span", { className: "truncate", children: n }),
          /* @__PURE__ */ V.jsx(Kc, { open: !1, size: 10 })
        ]
      }
    ),
    /* @__PURE__ */ V.jsx(
      "div",
      {
        ref: v,
        role: "menu",
        "aria-label": n,
        className: Dt(
          yr,
          "absolute z-10 w-60 overflow-y-auto",
          i === "right" ? "left-full" : "right-full",
          s ? "bottom-0" : "top-0",
          f ? "block" : "hidden group-hover/submenu:block"
        ),
        style: { maxHeight: c },
        onKeyDown: E,
        children: a.map((M) => /* @__PURE__ */ V.jsx("button", { type: "button", role: "menuitem", className: vc(), "data-testid": M.testId, onClick: M.onSelect, children: /* @__PURE__ */ V.jsx("span", { className: "block truncate", children: M.label }) }, M.key))
      }
    )
  ] });
}
function By(n) {
  return n.blocked && !n.stale ? "blocked" : n.status === "running" && !n.stale ? "working" : n.unseen ? "done" : "idle";
}
const yc = {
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
function xc(n, a) {
  return !!n.parentSessionId && n.parentSessionId !== n.id && a.some((r) => r.id === n.parentSessionId);
}
function Hy(n) {
  const a = /* @__PURE__ */ new Map();
  for (const r of n)
    xc(r, n) && a.set(r.parentSessionId, [...a.get(r.parentSessionId) ?? [], r]);
  return a.size ? n.filter((r) => !xc(r, n)).flatMap((r) => [r, ...a.get(r.id) ?? []]) : n;
}
const zi = 6, Mm = 8;
function Uy(n, a = {}) {
  const { minWidth: r = 220, align: i = "right", minSpaceAbove: s = 100 } = a, c = n.getBoundingClientRect(), f = window.innerWidth, d = window.innerHeight, p = i === "right" ? { right: Math.max(0, f - c.right) } : { left: Math.max(0, c.left) }, g = c.top - zi - Mm, y = d - c.bottom - zi - Mm;
  return g >= s ? {
    position: "fixed",
    bottom: d - c.top + zi,
    ...p,
    minWidth: r,
    maxHeight: Math.min(g, d * 0.75),
    overflowY: "auto"
  } : {
    position: "fixed",
    top: c.bottom + zi,
    ...p,
    minWidth: r,
    maxHeight: Math.min(y, d * 0.75),
    overflowY: "auto"
  };
}
function Zp(n, a, r, i) {
  gt(() => {
    if (!n) return;
    function s(f) {
      const d = f.target, p = r.current?.contains(d) ?? !1, g = i.current?.contains(d) ?? !1;
      !p && !g && a(!1);
    }
    function c(f) {
      f.key === "Escape" && a(!1);
    }
    return document.addEventListener("mousedown", s), document.addEventListener("keydown", c), () => {
      document.removeEventListener("mousedown", s), document.removeEventListener("keydown", c);
    };
  }, [n]);
}
function qy({ icon: n, fallback: a }) {
  const [r, i] = B.useState(!1);
  return gt(() => i(!1), [n]), !n || r ? /* @__PURE__ */ V.jsx(V.Fragment, { children: a }) : /* @__PURE__ */ V.jsx("img", { src: n, alt: "", width: 14, height: 14, className: "size-[14px] rounded-[2px] object-contain", referrerPolicy: "no-referrer", onError: () => i(!0) });
}
const Ly = ["application/zip", "application/x-tar", "application/gzip"];
function Jp(n) {
  const a = n ?? "";
  if (a.startsWith("image/")) return "image";
  if (a.startsWith("video/")) return "video";
  if (a.startsWith("audio/")) return "audio";
  if (a === "application/pdf") return "pdf";
  if (Ly.includes(a)) return "archive";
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
const Gy = 50 * 1024 * 1024, Am = 1.25, Yy = 0.05, Vy = 16384, Ky = "inline-flex items-center justify-center", Ti = Dt(vr, Ky, "min-h-8 min-w-8 px-2 text-[0.75rem] max-[700px]:min-h-11 max-[700px]:min-w-11"), Io = Dt(vr, "inline-flex min-h-8 items-center px-2"), Qy = { pdf: "PDF document", audio: "Audio", video: "Video" };
let Xy = 0;
function Zy(n) {
  return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
function Jy(n, a, r) {
  const i = a ? Math.min(8, Vy / Math.max(a.width, a.height)) : 1, s = r === "in" ? n * Am : r === "out" ? n / Am : 1;
  return Math.min(i, Math.max(Math.min(Yy, i), s));
}
function Wy(n, a) {
  return typeof n != "string" || !n.startsWith("/") ? null : `${n.replace(/\/+$/, "")}/${a.replace(/^\/+/, "")}`;
}
function $y({ media: n, workspaceId: a, metadata: r, onFail: i }) {
  const s = B.useMemo(() => `media-${++Xy}`, []), [c, f] = B.useState(null), [d, p] = B.useState("fit");
  gt(() => {
    let C = !0;
    return n.open(s, { workspaceId: a, path: r.path, mediaType: r.mediaType ?? "", size: r.size }).then((E) => {
      C && f(E ?? { width: 0, height: 0 });
    }, (E) => {
      C && i(String(E?.message ?? E));
    }), () => {
      C = !1, n.release(s);
    };
  }, [s]), gt(() => {
    n.setZoom(s, d === "fit" ? null : d);
  }, [s, d]);
  const g = c !== null && c.width > 0 && c.height > 0, y = () => d !== "fit" ? d : n.fitScale(s) ?? 1, v = (C) => p(Jy(y(), c, C)), b = (C) => {
    if (!(C.metaKey || C.ctrlKey || C.altKey || !g)) {
      if (C.key === "+" || C.key === "=") v("in");
      else if (C.key === "-") v("out");
      else if (C.key === "0") v("actual");
      else return;
      C.preventDefault();
    }
  }, k = d === "fit" ? "Fit" : `${Math.round(d * 100)}%`;
  return B.createElement(
    "div",
    { className: "flex min-h-0 min-w-0 flex-1 flex-col", "data-testid": "workspace-image-viewer" },
    B.createElement(
      "div",
      { className: "flex shrink-0 flex-wrap items-center gap-1 px-3 py-1 text-[0.72rem] text-subtext-0", role: "toolbar", "aria-label": "Image view" },
      B.createElement("button", { type: "button", className: Ti, "aria-label": "Zoom out", title: "Zoom out (-)", disabled: !g, onClick: () => v("out") }, "−"),
      B.createElement("button", { type: "button", className: Ti, "aria-label": "Zoom in", title: "Zoom in (+)", disabled: !g, onClick: () => v("in") }, "+"),
      B.createElement("button", { type: "button", className: Dt(Ti, d === "fit" && "text-fg"), "aria-pressed": d === "fit", onClick: () => p("fit") }, "Fit"),
      B.createElement("button", { type: "button", className: Dt(Ti, d === 1 && "text-fg"), "aria-pressed": d === 1, title: "Actual size (0)", disabled: !g, onClick: () => v("actual") }, "100%"),
      B.createElement("span", { role: "status", className: "px-1", "data-testid": "workspace-image-info" }, g ? `${c.width} × ${c.height} · ${k}` : "")
    ),
    B.createElement("div", {
      className: "flex min-h-0 min-w-0 flex-1",
      tabIndex: 0,
      "aria-label": `${r.name} image. Plus and minus zoom, 0 shows actual size, arrow keys pan.`,
      onKeyDown: b
    }, c === null ? B.createElement("span", { className: "m-auto text-[0.8rem] text-subtext-0", role: "status" }, "Loading…") : B.createElement("div", { className: "relative min-h-0 min-w-0 flex-1", "data-perch-engine": "image", "data-perch-key": s, "data-testid": "workspace-file-image" }))
  );
}
function Fy({ workspaceId: n, metadata: a, perch: r }) {
  const [i, s] = B.useState(!1), c = r.mediaFile?.(n, a.path) ?? { root: null, extraction: null }, f = c.extraction, d = Jp(a.mediaType), p = Wy(c.root, a.path), g = p === null, y = d === "archive", v = d === "image" && a.size > Gy, b = d !== void 0 && !y && !g && !v;
  let k = "Open this file in Quick Look or its default app.";
  g ? k = "Use your SSH tools to download this file. Perch will not open a remote path on this machine." : y && (k = "Extract into a new folder beside this archive. Existing files are never overwritten.");
  let C = "No preview for this file type";
  g ? C = "Remote media is not available yet" : y ? C = "Compressed archive" : v ? (C = "Image too large to preview", k = `This image is ${Math.round(a.size / 1048576)} MB. Open it in Quick Look or its default app.`) : i && (C = "Preview unavailable", d === "image" && (k = "The image may be corrupt or in a format Perch cannot decode. Open it in Quick Look or its default app."));
  const E = (L) => {
    try {
      r.media[L](p);
    } catch (N) {
      console.error(`perch-media ${L}: ${N?.message ?? N}`);
    }
  }, M = d === "pdf" || d === "audio" || d === "video";
  return B.createElement(
    "section",
    { className: "flex min-h-0 min-w-0 flex-1 flex-col", "aria-label": `Previewing ${a.path}`, "data-testid": "workspace-file-asset" },
    B.createElement(
      "header",
      { className: "flex shrink-0 flex-wrap items-center gap-2 px-3 py-2 text-[0.75rem]" },
      B.createElement("strong", { className: "min-w-0 flex-1 truncate", title: a.path }, a.path),
      y && B.createElement(
        "button",
        { type: "button", className: Io, disabled: f?.state === "loading", onClick: () => r.command("files.extract", { workspaceId: n, path: a.path }) },
        f?.state === "loading" ? "Extracting…" : "Extract"
      ),
      !g && B.createElement("button", { type: "button", className: Io, onClick: () => E("quickLook") }, "Quick Look"),
      !g && B.createElement("button", { type: "button", className: Io, onClick: () => E("openDefault") }, "Open with Default App")
    ),
    f?.state === "ready" && B.createElement("p", { role: "status", className: "m-0 px-3 py-2 text-[0.75rem] text-subtext-0" }, `Extracted to ${f.destination}. Find it in the file tree.`),
    f?.state === "error" && B.createElement("p", { role: "alert", className: "m-0 px-3 py-2 text-[0.75rem] text-red" }, f.error),
    !b || i ? B.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0" },
      B.createElement("strong", { className: "text-fg" }, C),
      B.createElement("span", null, k)
    ) : d === "image" ? B.createElement($y, { media: r.media, workspaceId: n, metadata: a, onFail: () => s(!0) }) : M && B.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0", "data-testid": "workspace-file-card" },
      B.createElement("strong", { className: "text-fg" }, a.name),
      B.createElement("span", null, `${Qy[d]} · ${Zy(a.size)}`),
      B.createElement("span", null, "Perch does not play or render this file. Open it in Quick Look or its default app.")
    )
  );
}
function Iy(n, a = !1) {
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
const Py = {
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
function tx({ name: n, directory: a = !1, open: r = !1 }) {
  const { kind: i, tone: s, text: c } = Iy(n, a);
  return /* @__PURE__ */ V.jsxs("svg", { className: Dt("size-[calc(14px*var(--zoom,1))] shrink-0", s), "data-file-icon": i, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.25", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    i === "react" ? /* @__PURE__ */ V.jsxs(V.Fragment, { children: [
      /* @__PURE__ */ V.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5" }),
      /* @__PURE__ */ V.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(60 8 8)" }),
      /* @__PURE__ */ V.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(120 8 8)" }),
      /* @__PURE__ */ V.jsx("circle", { cx: "8", cy: "8", r: "1" })
    ] }) : c ? /* @__PURE__ */ V.jsx("text", { x: "8", y: "11", textAnchor: "middle", fill: "currentColor", stroke: "none", fontSize: "8", fontWeight: "600", fontFamily: "var(--font-mono)", children: c }) : /* @__PURE__ */ V.jsx("path", { d: i === "folder" && r ? "M2 5V3h4l2 2h5v2M2 7h13l-2 6H2z" : Py[i] }),
    i === "branch" && /* @__PURE__ */ V.jsxs(V.Fragment, { children: [
      /* @__PURE__ */ V.jsx("circle", { cx: "4", cy: "3", r: "1.5" }),
      /* @__PURE__ */ V.jsx("circle", { cx: "4", cy: "13", r: "1.5" }),
      /* @__PURE__ */ V.jsx("circle", { cx: "12", cy: "3", r: "1.5" })
    ] }),
    i === "image" && /* @__PURE__ */ V.jsx("circle", { cx: "10.5", cy: "5", r: "1" })
  ] });
}
const ex = { unmodified: "", modified: "M", added: "A", deleted: "D", renamed: "R", copied: "C", typeChanged: "T", untracked: "U", ignored: "I", conflicted: "!" }, jm = (n) => typeof n == "string" ? ex[n] ?? "?" : "?", Om = (n) => typeof n == "string" ? n === "unmodified" ? "unmodified" : n === "typeChanged" ? "type changed" : n : `unknown (${n.unknown})`;
function Wp(n) {
  const a = jm(n.index), r = jm(n.worktree), i = a === "!" || r === "!", s = i ? "!" : n.staged && n.unstaged ? `${a || "?"}/${r || "?"}` : n.staged ? a : r || a, c = `Git · Index: ${Om(n.index)}; working tree: ${Om(n.worktree)}${n.originalPath ? `; from ${n.originalPath}` : ""}`, f = i || s.includes("D") ? "text-red" : s === "U" || s === "A" || s === "C" ? "text-green" : s.includes("?") || s === "I" ? "text-subtext-0" : "text-yellow";
  return { label: s, title: c, tone: f };
}
function nx(n) {
  const a = /* @__PURE__ */ new Map();
  for (const r of n) {
    const i = r.path.replace(/\/+$/, "");
    if (a.set(i, { ...a.get(i), entry: r }), !Wp(r).label || r.index === "ignored" || r.worktree === "ignored") continue;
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
function ax({ decoration: n, directory: a = !1 }) {
  if (!n) return null;
  if (a && n.containsChanges) return /* @__PURE__ */ V.jsx("span", { className: Dt("ml-1 size-1 shrink-0 rounded-full", n.conflicted ? "bg-red" : "bg-yellow"), role: "img", "aria-label": n.conflicted ? "Contains Git conflicts" : "Contains Git changes", title: n.conflicted ? "Contains Git conflicts" : "Contains Git changes", "data-testid": "file-git-summary" });
  if (!n.entry) return null;
  const { label: r, title: i, tone: s } = Wp(n.entry);
  return r ? /* @__PURE__ */ V.jsx("span", { className: Dt("ml-1 shrink-0 text-[10px] tabular-nums [font-family:var(--font-mono)]", s), "aria-label": i, title: i, "data-testid": "file-git-marker", children: r }) : null;
}
const lx = "mode-switch group ml-auto flex items-center gap-[0.4rem] bg-transparent p-[0.2rem] [border:none] [font-family:inherit]", $p = "text-[0.72rem] font-semibold tracking-[0.03em] text-overlay-1 uppercase [transition:color_0.15s_ease]", rx = `${$p} group-aria-[checked=false]:text-accent`, ix = `${$p} group-aria-checked:text-accent`, sx = "relative h-[1.3rem] w-[2.4rem] shrink-0 rounded-[999px] border border-overlay-0 bg-surface-1 [transition:background_0.15s_ease] group-aria-checked:border-accent group-aria-checked:bg-panel-bg", ox = "absolute top-px left-px h-[1.1rem] w-[1.1rem] rounded-[50%] bg-fg [box-shadow:0_1px_2px_rgba(0,0,0,0.3)] [transition:transform_0.15s_ease,background_0.15s_ease] group-aria-checked:bg-accent group-aria-checked:[transform:translateX(1.1rem)]";
function cx({
  mode: n,
  onChange: a,
  testId: r = "mode-switch",
  disabled: i = !1
}) {
  const s = n === "cli";
  return /* @__PURE__ */ V.jsxs(
    "button",
    {
      type: "button",
      className: lx,
      "data-testid": r,
      role: "switch",
      "aria-checked": s,
      "aria-label": "Toggle UI / CLI mode",
      disabled: i,
      onClick: () => a(s ? "ui" : "cli"),
      children: [
        /* @__PURE__ */ V.jsx("span", { className: Dt("mode-switch__label mode-switch__label--ui", rx), children: "UI" }),
        /* @__PURE__ */ V.jsx("span", { className: Dt("mode-switch__track", sx), children: /* @__PURE__ */ V.jsx("span", { className: Dt("mode-switch__thumb", ox) }) }),
        /* @__PURE__ */ V.jsx("span", { className: Dt("mode-switch__label mode-switch__label--cli", ix), children: "CLI" })
      ]
    }
  );
}
const _l = function(n, a) {
  let s = n;
  const c = ir[a];
  let f = null, d = 0, p = null;
  const g = [], y = {}, v = function(w, h) {
    d = s * 4 + 17, f = (function(x) {
      const z = new Array(x);
      for (let S = 0; S < x; S += 1) {
        z[S] = new Array(x);
        for (let A = 0; A < x; A += 1)
          z[S][A] = null;
      }
      return z;
    })(d), b(0, 0), b(d - 7, 0), b(0, d - 7), E(), C(), L(w, h), s >= 7 && M(w), p == null && (p = Q(s, c, g)), N(p, h);
  }, b = function(w, h) {
    for (let x = -1; x <= 7; x += 1)
      if (!(w + x <= -1 || d <= w + x))
        for (let z = -1; z <= 7; z += 1)
          h + z <= -1 || d <= h + z || (0 <= x && x <= 6 && (z == 0 || z == 6) || 0 <= z && z <= 6 && (x == 0 || x == 6) || 2 <= x && x <= 4 && 2 <= z && z <= 4 ? f[w + x][h + z] = !0 : f[w + x][h + z] = !1);
  }, k = function() {
    let w = 0, h = 0;
    for (let x = 0; x < 8; x += 1) {
      v(!0, x);
      const z = oa.getLostPoint(y);
      (x == 0 || w > z) && (w = z, h = x);
    }
    return h;
  }, C = function() {
    for (let w = 8; w < d - 8; w += 1)
      f[w][6] == null && (f[w][6] = w % 2 == 0);
    for (let w = 8; w < d - 8; w += 1)
      f[6][w] == null && (f[6][w] = w % 2 == 0);
  }, E = function() {
    const w = oa.getPatternPosition(s);
    for (let h = 0; h < w.length; h += 1)
      for (let x = 0; x < w.length; x += 1) {
        const z = w[h], S = w[x];
        if (f[z][S] == null)
          for (let A = -2; A <= 2; A += 1)
            for (let H = -2; H <= 2; H += 1)
              A == -2 || A == 2 || H == -2 || H == 2 || A == 0 && H == 0 ? f[z + A][S + H] = !0 : f[z + A][S + H] = !1;
      }
  }, M = function(w) {
    const h = oa.getBCHTypeNumber(s);
    for (let x = 0; x < 18; x += 1) {
      const z = !w && (h >> x & 1) == 1;
      f[Math.floor(x / 3)][x % 3 + d - 8 - 3] = z;
    }
    for (let x = 0; x < 18; x += 1) {
      const z = !w && (h >> x & 1) == 1;
      f[x % 3 + d - 8 - 3][Math.floor(x / 3)] = z;
    }
  }, L = function(w, h) {
    const x = c << 3 | h, z = oa.getBCHTypeInfo(x);
    for (let S = 0; S < 15; S += 1) {
      const A = !w && (z >> S & 1) == 1;
      S < 6 ? f[S][8] = A : S < 8 ? f[S + 1][8] = A : f[d - 15 + S][8] = A;
    }
    for (let S = 0; S < 15; S += 1) {
      const A = !w && (z >> S & 1) == 1;
      S < 8 ? f[8][d - S - 1] = A : S < 9 ? f[8][15 - S - 1 + 1] = A : f[8][15 - S - 1] = A;
    }
    f[d - 8][8] = !w;
  }, N = function(w, h) {
    let x = -1, z = d - 1, S = 7, A = 0;
    const H = oa.getMaskFunction(h);
    for (let F = d - 1; F > 0; F -= 2)
      for (F == 6 && (F -= 1); ; ) {
        for (let $ = 0; $ < 2; $ += 1)
          if (f[z][F - $] == null) {
            let T = !1;
            A < w.length && (T = (w[A] >>> S & 1) == 1), H(z, F - $) && (T = !T), f[z][F - $] = T, S -= 1, S == -1 && (A += 1, S = 7);
          }
        if (z += x, z < 0 || d <= z) {
          z -= x, x = -x;
          break;
        }
      }
  }, D = function(w, h) {
    let x = 0, z = 0, S = 0;
    const A = new Array(h.length), H = new Array(h.length);
    for (let R = 0; R < h.length; R += 1) {
      const K = h[R].dataCount, q = h[R].totalCount - K;
      z = Math.max(z, K), S = Math.max(S, q), A[R] = new Array(K);
      for (let at = 0; at < A[R].length; at += 1)
        A[R][at] = 255 & w.getBuffer()[at + x];
      x += K;
      const G = oa.getErrorCorrectPolynomial(q), W = pr(A[R], G.getLength() - 1).mod(G);
      H[R] = new Array(G.getLength() - 1);
      for (let at = 0; at < H[R].length; at += 1) {
        const lt = at + W.getLength() - H[R].length;
        H[R][at] = lt >= 0 ? W.getAt(lt) : 0;
      }
    }
    let F = 0;
    for (let R = 0; R < h.length; R += 1)
      F += h[R].totalCount;
    const $ = new Array(F);
    let T = 0;
    for (let R = 0; R < z; R += 1)
      for (let K = 0; K < h.length; K += 1)
        R < A[K].length && ($[T] = A[K][R], T += 1);
    for (let R = 0; R < S; R += 1)
      for (let K = 0; K < h.length; K += 1)
        R < H[K].length && ($[T] = H[K][R], T += 1);
    return $;
  }, Q = function(w, h, x) {
    const z = Rm.getRSBlocks(w, h), S = Dm();
    for (let H = 0; H < x.length; H += 1) {
      const F = x[H];
      S.put(F.getMode(), 4), S.put(F.getLength(), oa.getLengthInBits(F.getMode(), w)), F.write(S);
    }
    let A = 0;
    for (let H = 0; H < z.length; H += 1)
      A += z[H].dataCount;
    if (S.getLengthInBits() > A * 8)
      throw "code length overflow. (" + S.getLengthInBits() + ">" + A * 8 + ")";
    for (S.getLengthInBits() + 4 <= A * 8 && S.put(0, 4); S.getLengthInBits() % 8 != 0; )
      S.putBit(!1);
    for (; !(S.getLengthInBits() >= A * 8 || (S.put(236, 8), S.getLengthInBits() >= A * 8)); )
      S.put(17, 8);
    return D(S, z);
  };
  y.addData = function(w, h) {
    h = h || "Byte";
    let x = null;
    switch (h) {
      case "Numeric":
        x = ux(w);
        break;
      case "Alphanumeric":
        x = dx(w);
        break;
      case "Byte":
        x = fx(w);
        break;
      case "Kanji":
        x = mx(w);
        break;
      default:
        throw "mode:" + h;
    }
    g.push(x), p = null;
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
        const h = Rm.getRSBlocks(w, c), x = Dm();
        for (let S = 0; S < g.length; S++) {
          const A = g[S];
          x.put(A.getMode(), 4), x.put(A.getLength(), oa.getLengthInBits(A.getMode(), w)), A.write(x);
        }
        let z = 0;
        for (let S = 0; S < h.length; S++)
          z += h[S].dataCount;
        if (x.getLengthInBits() <= z * 8)
          break;
      }
      s = w;
    }
    v(!1, k());
  }, y.createTableTag = function(w, h) {
    w = w || 2, h = typeof h > "u" ? w * 4 : h;
    let x = "";
    x += '<table style="', x += " border-width: 0px; border-style: none;", x += " border-collapse: collapse;", x += " padding: 0px; margin: " + h + "px;", x += '">', x += "<tbody>";
    for (let z = 0; z < y.getModuleCount(); z += 1) {
      x += "<tr>";
      for (let S = 0; S < y.getModuleCount(); S += 1)
        x += '<td style="', x += " border-width: 0px; border-style: none;", x += " border-collapse: collapse;", x += " padding: 0px; margin: 0px;", x += " width: " + w + "px;", x += " height: " + w + "px;", x += " background-color: ", x += y.isDark(z, S) ? "#000000" : "#ffffff", x += ";", x += '"/>';
      x += "</tr>";
    }
    return x += "</tbody>", x += "</table>", x;
  }, y.createSvgTag = function(w, h, x, z) {
    let S = {};
    typeof arguments[0] == "object" && (S = arguments[0], w = S.cellSize, h = S.margin, x = S.alt, z = S.title), w = w || 2, h = typeof h > "u" ? w * 4 : h, x = typeof x == "string" ? { text: x } : x || {}, x.text = x.text || null, x.id = x.text ? x.id || "qrcode-description" : null, z = typeof z == "string" ? { text: z } : z || {}, z.text = z.text || null, z.id = z.text ? z.id || "qrcode-title" : null;
    const A = y.getModuleCount() * w + h * 2;
    let H, F, $, T, R = "", K;
    for (K = "l" + w + ",0 0," + w + " -" + w + ",0 0,-" + w + "z ", R += '<svg version="1.1" xmlns="http://www.w3.org/2000/svg"', R += S.scalable ? "" : ' width="' + A + 'px" height="' + A + 'px"', R += ' viewBox="0 0 ' + A + " " + A + '" ', R += ' preserveAspectRatio="xMinYMin meet"', R += z.text || x.text ? ' role="img" aria-labelledby="' + J([z.id, x.id].join(" ").trim()) + '"' : "", R += ">", R += z.text ? '<title id="' + J(z.id) + '">' + J(z.text) + "</title>" : "", R += x.text ? '<description id="' + J(x.id) + '">' + J(x.text) + "</description>" : "", R += '<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>', R += '<path d="', $ = 0; $ < y.getModuleCount(); $ += 1)
      for (T = $ * w + h, H = 0; H < y.getModuleCount(); H += 1)
        y.isDark($, H) && (F = H * w + h, R += "M" + F + "," + T + K);
    return R += '" stroke="transparent" fill="black"/>', R += "</svg>", R;
  }, y.createDataURL = function(w, h) {
    w = w || 2, h = typeof h > "u" ? w * 4 : h;
    const x = y.getModuleCount() * w + h * 2, z = h, S = x - h;
    return bx(x, x, function(A, H) {
      if (z <= A && A < S && z <= H && H < S) {
        const F = Math.floor((A - z) / w), $ = Math.floor((H - z) / w);
        return y.isDark($, F) ? 0 : 1;
      } else
        return 1;
    });
  }, y.createImgTag = function(w, h, x) {
    w = w || 2, h = typeof h > "u" ? w * 4 : h;
    const z = y.getModuleCount() * w + h * 2;
    let S = "";
    return S += "<img", S += ' src="', S += y.createDataURL(w, h), S += '"', S += ' width="', S += z, S += '"', S += ' height="', S += z, S += '"', x && (S += ' alt="', S += J(x), S += '"'), S += "/>", S;
  };
  const J = function(w) {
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
    const x = y.getModuleCount() * 1 + w * 2, z = w, S = x - w;
    let A, H, F, $, T;
    const R = {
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
    let q = "";
    for (A = 0; A < x; A += 2) {
      for (F = Math.floor((A - z) / 1), $ = Math.floor((A + 1 - z) / 1), H = 0; H < x; H += 1)
        T = "█", z <= H && H < S && z <= A && A < S && y.isDark(F, Math.floor((H - z) / 1)) && (T = " "), z <= H && H < S && z <= A + 1 && A + 1 < S && y.isDark($, Math.floor((H - z) / 1)) ? T += " " : T += "█", q += w < 1 && A + 1 >= S ? K[T] : R[T];
      q += `
`;
    }
    return x % 2 && w > 0 ? q.substring(0, q.length - x - 1) + Array(x + 1).join("▀") : q.substring(0, q.length - 1);
  };
  return y.createASCII = function(w, h) {
    if (w = w || 1, w < 2)
      return I(h);
    w -= 1, h = typeof h > "u" ? w * 2 : h;
    const x = y.getModuleCount() * w + h * 2, z = h, S = x - h;
    let A, H, F, $;
    const T = Array(w + 1).join("██"), R = Array(w + 1).join("  ");
    let K = "", q = "";
    for (A = 0; A < x; A += 1) {
      for (F = Math.floor((A - z) / w), q = "", H = 0; H < x; H += 1)
        $ = 1, z <= H && H < S && z <= A && A < S && y.isDark(F, Math.floor((H - z) / w)) && ($ = 0), q += $ ? T : R;
      for (F = 0; F < w; F += 1)
        K += q + `
`;
    }
    return K.substring(0, K.length - 1);
  }, y.renderTo2dContext = function(w, h) {
    h = h || 2;
    const x = y.getModuleCount();
    for (let z = 0; z < x; z++)
      for (let S = 0; S < x; S++)
        w.fillStyle = y.isDark(z, S) ? "black" : "white", w.fillRect(S * h, z * h, h, h);
  }, y;
};
_l.stringToBytes = function(n) {
  const a = [];
  for (let r = 0; r < n.length; r += 1) {
    const i = n.charCodeAt(r);
    a.push(i & 255);
  }
  return a;
};
_l.createStringToBytes = function(n, a) {
  const r = (function() {
    const s = hx(n), c = function() {
      const p = s.read();
      if (p == -1) throw "eof";
      return p;
    };
    let f = 0;
    const d = {};
    for (; ; ) {
      const p = s.read();
      if (p == -1) break;
      const g = c(), y = c(), v = c(), b = String.fromCharCode(p << 8 | g), k = y << 8 | v;
      d[b] = k, f += 1;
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
}, ir = {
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
    let d = pr([1], 0);
    for (let p = 0; p < f; p += 1)
      d = d.multiply(pr([1, ca.gexp(p)], 0));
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
    for (let v = 0; v < d; v += 1)
      for (let b = 0; b < d; b += 1) {
        let k = 0;
        const C = f.isDark(v, b);
        for (let E = -1; E <= 1; E += 1)
          if (!(v + E < 0 || d <= v + E))
            for (let M = -1; M <= 1; M += 1)
              b + M < 0 || d <= b + M || E == 0 && M == 0 || C == f.isDark(v + E, b + M) && (k += 1);
        k > 5 && (p += 3 + k - 5);
      }
    for (let v = 0; v < d - 1; v += 1)
      for (let b = 0; b < d - 1; b += 1) {
        let k = 0;
        f.isDark(v, b) && (k += 1), f.isDark(v + 1, b) && (k += 1), f.isDark(v, b + 1) && (k += 1), f.isDark(v + 1, b + 1) && (k += 1), (k == 0 || k == 4) && (p += 3);
      }
    for (let v = 0; v < d; v += 1)
      for (let b = 0; b < d - 6; b += 1)
        f.isDark(v, b) && !f.isDark(v, b + 1) && f.isDark(v, b + 2) && f.isDark(v, b + 3) && f.isDark(v, b + 4) && !f.isDark(v, b + 5) && f.isDark(v, b + 6) && (p += 40);
    for (let v = 0; v < d; v += 1)
      for (let b = 0; b < d - 6; b += 1)
        f.isDark(b, v) && !f.isDark(b + 1, v) && f.isDark(b + 2, v) && f.isDark(b + 3, v) && f.isDark(b + 4, v) && !f.isDark(b + 5, v) && f.isDark(b + 6, v) && (p += 40);
    let g = 0;
    for (let v = 0; v < d; v += 1)
      for (let b = 0; b < d; b += 1)
        f.isDark(b, v) && (g += 1);
    const y = Math.abs(100 * g / d / d - 50) / 5;
    return p += y * 10, p;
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
})(), pr = function(n, a) {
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
    return pr(c, 0);
  }, i.mod = function(s) {
    if (i.getLength() - s.getLength() < 0)
      return i;
    const c = ca.glog(i.getAt(0)) - ca.glog(s.getAt(0)), f = new Array(i.getLength());
    for (let d = 0; d < i.getLength(); d += 1)
      f[d] = i.getAt(d);
    for (let d = 0; d < s.getLength(); d += 1)
      f[d] ^= ca.gexp(ca.glog(s.getAt(d)) + c);
    return pr(f, 0).mod(s);
  }, i;
}, Rm = (function() {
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
      case ir.L:
        return n[(s - 1) * 4 + 0];
      case ir.M:
        return n[(s - 1) * 4 + 1];
      case ir.Q:
        return n[(s - 1) * 4 + 2];
      case ir.H:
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
    for (let g = 0; g < d; g += 1) {
      const y = f[g * 3 + 0], v = f[g * 3 + 1], b = f[g * 3 + 2];
      for (let k = 0; k < y; k += 1)
        p.push(a(v, b));
    }
    return p;
  }, r;
})(), Dm = function() {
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
}, ux = function(n) {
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
}, dx = function(n) {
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
}, fx = function(n) {
  const a = we.MODE_8BIT_BYTE, r = _l.stringToBytes(n), i = {};
  return i.getMode = function() {
    return a;
  }, i.getLength = function(s) {
    return r.length;
  }, i.write = function(s) {
    for (let c = 0; c < r.length; c += 1)
      s.put(r[c], 8);
  }, i;
}, mx = function(n) {
  const a = we.MODE_KANJI, r = _l.stringToBytes;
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
}, Fp = function() {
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
}, px = function() {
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
}, hx = function(n) {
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
}, gx = function(n, a) {
  const r = n, i = a, s = new Array(n * a), c = {};
  c.setPixel = function(g, y, v) {
    s[y * r + g] = v;
  }, c.write = function(g) {
    g.writeString("GIF87a"), g.writeShort(r), g.writeShort(i), g.writeByte(128), g.writeByte(0), g.writeByte(0), g.writeByte(0), g.writeByte(0), g.writeByte(0), g.writeByte(255), g.writeByte(255), g.writeByte(255), g.writeString(","), g.writeShort(0), g.writeShort(0), g.writeShort(r), g.writeShort(i), g.writeByte(0);
    const y = 2, v = d(y);
    g.writeByte(y);
    let b = 0;
    for (; v.length - b > 255; )
      g.writeByte(255), g.writeBytes(v, b, 255), b += 255;
    g.writeByte(v.length - b), g.writeBytes(v, b, v.length - b), g.writeByte(0), g.writeString(";");
  };
  const f = function(g) {
    const y = g;
    let v = 0, b = 0;
    const k = {};
    return k.write = function(C, E) {
      if (C >>> E)
        throw "length over";
      for (; v + E >= 8; )
        y.writeByte(255 & (C << v | b)), E -= 8 - v, C >>>= 8 - v, b = 0, v = 0;
      b = C << v | b, v = v + E;
    }, k.flush = function() {
      v > 0 && y.writeByte(b);
    }, k;
  }, d = function(g) {
    const y = 1 << g, v = (1 << g) + 1;
    let b = g + 1;
    const k = p();
    for (let N = 0; N < y; N += 1)
      k.add(String.fromCharCode(N));
    k.add(String.fromCharCode(y)), k.add(String.fromCharCode(v));
    const C = Fp(), E = f(C);
    E.write(y, b);
    let M = 0, L = String.fromCharCode(s[M]);
    for (M += 1; M < s.length; ) {
      const N = String.fromCharCode(s[M]);
      M += 1, k.contains(L + N) ? L = L + N : (E.write(k.indexOf(L), b), k.size() < 4095 && (k.size() == 1 << b && (b += 1), k.add(L + N)), L = N);
    }
    return E.write(k.indexOf(L), b), E.write(v, b), E.flush(), C.toByteArray();
  }, p = function() {
    const g = {};
    let y = 0;
    const v = {};
    return v.add = function(b) {
      if (v.contains(b))
        throw "dup key:" + b;
      g[b] = y, y += 1;
    }, v.size = function() {
      return y;
    }, v.indexOf = function(b) {
      return g[b];
    }, v.contains = function(b) {
      return typeof g[b] < "u";
    }, v;
  };
  return c;
}, bx = function(n, a, r) {
  const i = gx(n, a);
  for (let d = 0; d < a; d += 1)
    for (let p = 0; p < n; p += 1)
      i.setPixel(p, d, r(p, d));
  const s = Fp();
  i.write(s);
  const c = px(), f = s.toByteArray();
  for (let d = 0; d < f.length; d += 1)
    c.writeByte(f[d]);
  return c.flush(), "data:image/gif;base64," + c;
};
_l.stringToBytes;
function vx({ text: n }) {
  const { size: a, path: r } = B.useMemo(() => {
    const i = _l(0, "M");
    i.addData(n), i.make();
    const s = i.getModuleCount();
    let c = "";
    for (let f = 0; f < s; f++)
      for (let d = 0; d < s; d++) i.isDark(f, d) && (c += `M${d} ${f}h1v1h-1z`);
    return { size: s, path: c };
  }, [n]);
  return /* @__PURE__ */ V.jsxs(
    "svg",
    {
      viewBox: `-4 -4 ${a + 8} ${a + 8}`,
      shapeRendering: "crispEdges",
      role: "img",
      "aria-label": "Pairing QR code",
      "data-testid": "pair-qr",
      className: "h-44 w-44 shrink-0 rounded-ui",
      children: [
        /* @__PURE__ */ V.jsx("rect", { x: -4, y: -4, width: a + 8, height: a + 8, fill: "#fff" }),
        /* @__PURE__ */ V.jsx("path", { d: r, fill: "#000" })
      ]
    }
  );
}
const hr = B.createContext(""), wc = (n, a) => typeof n == "string" && n.toLowerCase().includes(a);
function yx({ title: n, children: a, testId: r, ariaLabel: i }) {
  const s = B.useContext(hr), c = s !== "" && wc(n, s);
  return (
    // While searching, a group with no matching row (and no matching title) hides itself.
    /* @__PURE__ */ V.jsxs("section", { className: s && !c ? "mb-8 not-has-[[data-setting-row]]:hidden" : "mb-8", "data-testid": r, "aria-label": i, children: [
      n && /* @__PURE__ */ V.jsx("h3", { className: "m-0 mb-3 text-[0.9rem] font-medium text-fg", children: n }),
      /* @__PURE__ */ V.jsx("div", { className: "rounded-ui bg-surface-0 px-4", children: /* @__PURE__ */ V.jsx(hr.Provider, { value: c ? "" : s, children: a }) })
    ] })
  );
}
function xx({ title: n, description: a, children: r, testId: i }) {
  const s = B.useContext(hr);
  return s && !wc(n, s) && !wc(a, s) ? null : /* @__PURE__ */ V.jsxs("div", { "data-setting-row": !0, "data-testid": i, className: "flex items-center justify-between gap-6 py-[0.8rem] max-[700px]:flex-wrap max-[700px]:gap-y-2", children: [
    /* @__PURE__ */ V.jsxs("div", { className: "min-w-0 max-[700px]:flex-1 max-[700px]:basis-56", children: [
      /* @__PURE__ */ V.jsx("div", { className: "text-[0.85rem] text-fg", children: n }),
      a && /* @__PURE__ */ V.jsx("div", { className: "mt-[0.15rem] text-[0.75rem] text-subtext-0", children: a })
    ] }),
    r && /* @__PURE__ */ V.jsx("div", { className: "flex shrink-0 items-center gap-2", children: r })
  ] });
}
function wx({ checked: n, onChange: a, testId: r, label: i }) {
  return /* @__PURE__ */ V.jsx(
    "input",
    {
      type: "checkbox",
      role: "switch",
      "aria-label": i,
      "data-testid": r,
      checked: n,
      onChange: (s) => a(s.target.checked),
      className: "relative h-[1.25rem] w-[2.25rem] shrink-0 cursor-pointer appearance-none rounded-full bg-overlay-0 [transition:background_0.12s_ease] before:absolute before:top-[0.15rem] before:left-[0.15rem] before:h-[0.95rem] before:w-[0.95rem] before:rounded-full before:bg-fg before:content-[''] before:[transition:transform_0.12s_ease] checked:bg-accent checked:before:translate-x-[1rem] checked:before:bg-panel-bg focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:2px]"
    }
  );
}
//! The Settings pages' shared parts for `@perch/sdk` 1.8 (`sdk.ts` re-exports and lists them). Each wraps the host
//! component or class string the pages are drawn with and owns no state. `SettingsGroup` and `SettingRow` are the
//! host's own, so the Settings search (`SettingsQuery`) filters a copy's rows exactly as it filters Perch's.
const _x = () => B.useContext(hr), kx = {
  select: Yc,
  selectHost: ky,
  input: Sy,
  inputPort: Ey,
  inputWide: Ny,
  addRow: zy,
  list: Ty,
  hostRow: My,
  name: Ay,
  addr: jy,
  muted: wy,
  empty: _y,
  primary: Oy,
  danger: Ry,
  catalogToggle: xy
};
//! State the host keeps for a resource rather than for one view of it (`useResourceState`, `@perch/sdk` 1.4): a
//! review's unsent commit message and comment, its pending batch and its operation id, keyed by the screen's
//! own name for the resource (`review:<workspace>:commit`). Every view and copy that names the same key shares the
//! value, and it outlives a reload or swap of the screen's code, a released hidden copy and the phone/desktop
//! layouts trading places. In memory: a page reload starts empty (durable drafts live in their own services).
const Sx = 512, yn = globalThis.__perchResources ??= /* @__PURE__ */ new Map(), ur = /* @__PURE__ */ new Map();
function Ip(n, a) {
  yn.delete(n), yn.set(n, a);
  for (const r of yn.keys()) {
    if (yn.size <= Sx) break;
    ur.get(r)?.size || yn.delete(r);
  }
}
function Ex(n, a) {
  return yn.has(n) ? yn.get(n) : a;
}
function Nx(n, a, r) {
  const i = Ex(n, r), s = typeof a == "function" ? a(i) : a;
  if (!(yn.has(n) && Object.is(s, i))) {
    Ip(n, s);
    for (const c of [...ur.get(n) ?? []]) c();
  }
}
function zx(n, a) {
  if (typeof n != "string" || !n) throw new Error("useResourceState needs a non-empty key.");
  yn.has(n) || Ip(n, a);
  const r = B.useCallback((c) => {
    const f = ur.get(n) ?? /* @__PURE__ */ new Set();
    return ur.set(n, f), f.add(c), () => {
      f.delete(c), f.size || ur.delete(n);
    };
  }, [n]), i = B.useSyncExternalStore(r, () => yn.get(n)), s = B.useCallback((c) => Nx(n, c, a), [n]);
  return [i, s];
}
const Tx = "[--radius:var(--radius-pane)] rounded-soft bg-surface-1/70 shadow-[0_6px_20px_rgba(0,0,0,0.3)] backdrop-blur-xl backdrop-saturate-150", Cx = "hover:bg-transparent hover:text-subtext-0 active:bg-surface-1 active:text-fg";
function Mx(n, a = 48, r) {
  const i = r?.replace(/\/+$/, ""), s = i && n === i ? "~" : i && n.startsWith(`${i}/`) ? `~${n.slice(i.length)}` : n;
  if (s.length <= a) return s;
  const [c = "", ...f] = s.split("/"), d = [f.pop() ?? ""];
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
const _c = /* @__PURE__ */ new Set(), Bm = /* @__PURE__ */ new Set(), Ax = (n) => n.type.startsWith("agent.ui.") || Object.hasOwn(n, "generation");
function kc(n) {
  for (const a of [..._c])
    try {
      a(n);
    } catch (r) {
      console.error(`chat: ${r?.message ?? r}`);
    }
}
async function Qc(n) {
  const a = await dt().chatExchange(n.sessionId ?? "", n, Ax(n));
  return a && typeof a == "object" && n.requestId !== void 0 ? { ...a, requestId: n.requestId } : a;
}
const Qt = {
  send(n) {
    Qc(n).then(kc, (a) => {
      n.requestId !== void 0 && kc({ type: "error", requestId: n.requestId, message: String(a?.message ?? a) });
    });
  },
  onMessage(n) {
    return _c.add(n), () => _c.delete(n);
  },
  // ponytail: the window's connection drops are not told here; a request the core never answers times out as the
  // web's does. Tell these listeners from `chatStore().connected` if a module needs the drop itself.
  onConnectionChange(n) {
    return Bm.add(n), () => Bm.delete(n);
  }
};
//! The native `store` for the web's chat modules: the parts of the web's Zustand store they read (`usePerchStore`),
//! from the window's own data (`perch.chatStore()`), plus the composer's commands (`commands.list`) asked here.
let dr = {};
const Po = /* @__PURE__ */ new Set(), Sc = /* @__PURE__ */ new Set(), jx = () => {
  for (const n of [...Sc]) n();
};
function Ox(n) {
  !n || Po.has(n) || (Po.add(n), Qc({ type: "commands.list", sessionId: n }).then((a) => {
    a?.type === "commands.list" && (dr = { ...dr, [n]: { claude: a.claude ?? [], codex: a.codex ?? [], pi: a.pi ?? [], omp: a.omp ?? [] } }, jx());
  }, () => Po.delete(n)));
}
const Rx = (n) => {
  dt().command("session.open", { id: n });
};
let Ci = null;
function Pp() {
  const n = dt().chatStore();
  if (Ci?.window === n && Ci.commands === dr) return Ci.state;
  const a = {
    connected: n.connected,
    sessions: n.sessions,
    activeHostId: "local",
    workspaceProjects: n.workspaceProjects,
    serverInfo: { capabilities: n.capabilities },
    workspaceCapabilitiesByHost: n.hostCapabilities,
    sessionCommands: dr,
    fetchCommands: Ox,
    switchSession: Rx
  };
  return Ci = { window: n, commands: dr, state: a }, a;
}
function Dx(n) {
  Sc.add(n);
  const a = dt().subscribe(n);
  return () => {
    Sc.delete(n), a();
  };
}
function qt(n) {
  return B.useSyncExternalStore(Dx, () => n(Pp()));
}
qt.getState = Pp;
//! The native `agentTerminals.ts`: the chat does not open a terminal of its own. It rides on the one its tab already
//! attached (`perch.chatView`: attached, who holds the input), so switching between the tab's Chat and Terminal opens,
//! releases and resizes nothing, and typing in either is one input lease (the window fills a frame's `generation`).
function Bx(n) {
  return dt().chatView(n)?.controlling ? null : void 0;
}
function Hx(n, a, r, i, s, c, f) {
  let d = !1, p = !1, g = null, y = !1, v;
  const b = new Promise((E) => {
    v = E;
  }), k = () => {
    if (d) return;
    const E = dt().chatView(n);
    E !== g && (g = E, as(() => {
      !p && E.live && (p = !0, s(n, E.lifecycle ?? {}, ""), v()), p && f(E.lifecycle, E.controlling, !1);
    }), E.exited && !y && kc({ type: "terminal.exit", terminalId: n }), y = E.exited);
  }, C = dt().subscribe(k);
  return k(), {
    ready: b,
    release: () => {
      d = !0, C();
    },
    takeControl: async (E = !1) => {
      const M = dt().chatView(n);
      d || M.controlling || E && M.inputElsewhere || dt().chatTakeControl(n);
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
class Hi extends Error {
  constructor(a, r = !1) {
    super(a), this.uncertain = r;
  }
}
function Hm(n, a, r, i, s) {
  const c = i.filter(([f, d]) => s.get(f)?.[0] !== d).map(([f]) => f);
  if (c.length) for (const [f, d, p] of dt().chatParts(n, a, r, c)) s.set(f, [d, p]);
  if (s.size > i.length) {
    const f = new Set(i.map(([d]) => d));
    for (const d of s.keys()) f.has(d) || s.delete(d);
  }
  return i.map(([f]) => s.get(f)?.[1]).filter((f) => f !== void 0);
}
function Ux(n, a, r) {
  const i = /* @__PURE__ */ new Map(), s = /* @__PURE__ */ new Map();
  let c = null, f = !1;
  const d = () => {
    if (f) return;
    const g = dt().chatFeed(n, a);
    if (!g || g.revision === c) return;
    c = g.revision;
    const y = { ...g.head, messages: Hm(n, a, "messages", g.messages, i) };
    g.head.transcript && (y.transcript = { ...g.head.transcript, blocks: Hm(n, a, "blocks", g.blocks, s) }), as(() => r(y));
  }, p = dt().subscribe(d);
  return d(), () => {
    f = !0, p();
  };
}
const qx = 15e3;
let tc = 0;
function Bn(n) {
  return tc >= 32 ? Promise.reject(new Error("Too many pending actions. Wait for the CLI to respond.")) : (tc++, new Promise((a, r) => {
    const i = setTimeout(() => r(new Hi("The CLI has not confirmed this action. Reconnect to inspect the conversation before sending again.", !0)), qx);
    Qc(n).then((s) => {
      s?.type === "error" ? r(new Hi(s.message, s.code === "native_ui_delivery_unconfirmed")) : s?.sessionId !== n.sessionId || s.type === "agent.ui.snapshot" && s.providerId !== n.providerId ? r(new Error("Unexpected native CLI response")) : a(s);
    }, (s) => {
      const c = String(s?.message ?? s);
      r(new Hi(c, !c.includes("Nothing was sent")));
    }).finally(() => {
      clearTimeout(i), tc--;
    });
  }));
}
const Lx = "perch.sendWhileWorking", Gx = () => {
  try {
    return localStorage.getItem(Lx) === "queue" ? "queue" : "steer";
  } catch {
    return "steer";
  }
};
let Yx = Gx();
const Um = /* @__PURE__ */ new Set(), Vx = () => B.useSyncExternalStore((n) => (Um.add(n), () => {
  Um.delete(n);
}), () => Yx), Kx = (n, a) => a ? n === "steer" ? "queue" : "steer" : n;
function Kt() {
  if (typeof crypto < "u" && typeof crypto.randomUUID == "function")
    return crypto.randomUUID();
  const n = new Uint8Array(16);
  crypto.getRandomValues(n), n[6] = n[6] & 15 | 64, n[8] = n[8] & 63 | 128;
  const a = Array.from(n, (r) => r.toString(16).padStart(2, "0")).join("");
  return `${a.slice(0, 8)}-${a.slice(8, 12)}-${a.slice(12, 16)}-${a.slice(16, 20)}-${a.slice(20)}`;
}
const Qx = "perch.viewerId";
let Xx;
function Zx() {
  try {
    return sessionStorage.getItem(Qx) ?? void 0;
  } catch {
    return;
  }
}
const Jx = () => Xx ??= Zx() ?? Kt(), th = (n) => `${n}@${Jx()}`;
function Wx(n, a) {
  return `
${n}
`.includes(`
${a}
`) ? n : n ? `${n}
${a}` : a;
}
const eh = "perch.nativeDrafts", $x = 50, Fx = 168 * 36e5;
function nh(n) {
  try {
    const a = JSON.parse(localStorage.getItem(th(eh)) ?? "{}");
    return !a || typeof a != "object" ? {} : Object.fromEntries(Object.entries(a).filter(([, r]) => typeof r?.text == "string" && n - r.at < Fx));
  } catch {
    return {};
  }
}
function Ix(n, a = Date.now()) {
  const r = nh(a)[n];
  return { text: r?.text ?? "", ...typeof r?.operationId == "string" && r.operationId ? { operationId: r.operationId } : {} };
}
function ah(n, a, r = Date.now(), i) {
  const s = nh(r);
  a.trim() ? s[n] = { text: a, at: r, ...i ? { operationId: i } : {} } : delete s[n];
  const c = Object.entries(s).sort((f, d) => d[1].at - f[1].at).slice(0, $x);
  try {
    localStorage.setItem(th(eh), JSON.stringify(Object.fromEntries(c)));
  } catch {
  }
}
function qm(n, a, r) {
  const i = n.slice(0, Math.max(0, Math.min(a, n.length))), s = i.lastIndexOf(r);
  if (s === -1) return null;
  const c = i.slice(s + r.length);
  return /\s/.test(c) || s > 0 && !/\s/.test(i[s - 1]) ? null : { start: s, query: c };
}
const Px = 200;
function tw(n, a) {
  const r = a.toLowerCase(), i = [], s = [];
  for (const f of n) {
    const d = f.name.toLowerCase();
    r === "" || d.startsWith(r) ? i.push(f) : d.includes(r) && s.push(f);
  }
  const c = (f, d) => f.name.localeCompare(d.name);
  return i.sort(c), s.sort(c), [...i, ...s].slice(0, Px);
}
function ew(n, a, r, i) {
  const s = n.slice(0, a.start), c = n.slice(a.start + r.length + a.query.length), f = `${r}${i} `;
  return { text: `${s}${f}${c}`, caret: s.length + f.length };
}
const nw = { claude: ["/"], codex: ["/", "$"], pi: ["/"], omp: ["/"] };
function aw(n, a, r) {
  return n !== "codex" ? !0 : a === "$" ? r === "skill" : r !== "skill";
}
function lh(n, a, r) {
  const i = qm(n, a, "@");
  let s = null;
  for (const c of nw[r] ?? []) {
    const f = qm(n, a, c);
    f && (c !== "/" || f.start === 0) && (!s || f.start > s.token.start) && (s = { kind: "command", sigil: c, token: f });
  }
  return i && (!s || i.start > s.token.start) ? { kind: "file", sigil: "@", token: i } : s;
}
function lw(n) {
  return /\s/.test(n) ? `"${n}"` : n;
}
function rw(n, a, r) {
  return ew(n, a.token, a.sigil, a.kind === "file" ? lw(r) : r);
}
function iw(n, a) {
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
const sw = 128, ow = 64 * 1024, fl = /* @__PURE__ */ new Map(), Ui = /* @__PURE__ */ new Map(), cw = (n, a) => JSON.stringify([n, a]), Lm = (n, a) => n?.messages.filter((r) => r.role === "user" && r.text.trim() === a.trim()).length ?? 0;
function xn(n) {
  let a = fl.get(n);
  if (!a) {
    const r = Ix(n);
    for (a = { draft: { text: r.text, operationId: r.operationId ?? Kt(), images: [] }, outbox: null, receipts: [], error: null }, fl.set(n, a); fl.size > sw; ) {
      const i = [...fl].find(([, s]) => !s.outbox || s.outbox.phase !== "sending")?.[0];
      if (!i || i === n) break;
      fl.delete(i);
    }
  }
  return a;
}
function sn(n, a) {
  fl.set(n, { ...xn(n), ...a });
  for (const r of [...Ui.get(n) ?? []]) r();
}
function uw(n) {
  const a = B.useCallback((r) => {
    const i = Ui.get(n) ?? /* @__PURE__ */ new Set();
    return Ui.set(n, i), i.add(r), () => {
      i.delete(r), i.size || Ui.delete(n);
    };
  }, [n]);
  return B.useSyncExternalStore(a, () => xn(n));
}
function rh(n, a, r = xn(n).draft.images) {
  if (new TextEncoder().encode(a).length > ow) return !1;
  const i = Kt();
  return sn(n, { draft: { text: a, operationId: i, images: r }, error: null }), ah(n, a, void 0, i), !0;
}
function Gm(n, a) {
  xn(n).draft.operationId === a && (sn(n, { draft: { text: "", operationId: Kt(), images: [] } }), ah(n, ""));
}
async function dw(n, a) {
  const { draft: r, outbox: i } = xn(n);
  if (i?.phase === "sending" || !r.text.trim() && !r.images.length) return { kind: "busy" };
  const s = iw(r.text, r.images.map((d) => d.path)), c = { operationId: r.operationId, text: s, draft: { text: r.text, images: r.images }, phase: "sending", baseline: a.baseline(s) };
  sn(n, { outbox: c, error: null });
  const f = () => xn(n).outbox?.operationId === c.operationId;
  try {
    const d = await Bn({
      type: "agent.ui.prompt",
      requestId: Kt(),
      sessionId: a.sessionId,
      providerId: a.providerId,
      generation: a.generation,
      operationId: r.operationId,
      text: s,
      ...a.delivery ? { delivery: a.delivery } : {},
      ...a.replaces ? { replaces: a.replaces } : {}
    });
    if (d.type !== "agent.ui.result" || !d.accepted) throw new Error("The CLI did not accept this action.");
    return Gm(n, r.operationId), d.command ? (f() && sn(n, { outbox: null }), { kind: "command", command: r.text.trim() }) : (f() && sn(n, { outbox: { ...c, phase: "delivered" } }), { kind: "sent" });
  } catch (d) {
    const p = d.message;
    return d instanceof Hi && d.uncertain ? (Gm(n, r.operationId), f() && sn(n, { outbox: { ...c, phase: "unconfirmed" }, error: p }), { kind: "unconfirmed", error: p }) : (sn(n, { ...f() ? { outbox: null } : {}, error: p }), { kind: "failed", error: p });
  }
}
function ec(n, a) {
  const { outbox: r } = xn(n);
  r && (!a || r.operationId === a) && sn(n, { outbox: null });
}
function fw(n) {
  const { outbox: a } = xn(n);
  return !a || a.phase !== "unconfirmed" ? !1 : (rh(n, a.draft.text, a.draft.images), sn(n, { outbox: null, error: null }), !0);
}
const mw = (n) => {
  xn(n).error !== null && sn(n, { error: null });
};
function pw(n, a) {
  sn(n, { receipts: [...xn(n).receipts, a].slice(-20) });
}
function hw(n, a, r) {
  const [i, s] = B.useState([]);
  return gt(() => {
    if (!r || !n || a === null) {
      s([]);
      return;
    }
    const c = Kt();
    let f = !1;
    const d = Qt.onMessage((g) => {
      f || !("requestId" in g) || g.requestId !== c || (f = !0, s(g.type === "fs.search.result" ? g.entries.filter((y) => y.kind === "file") : []));
    }), p = setTimeout(() => Qt.send({ type: "fs.search", requestId: c, workspaceId: n, query: a }), 120);
    return () => {
      f = !0, clearTimeout(p), d();
    };
  }, [n, a, r]), i;
}
const gw = 20;
function bw({ text: n, caret: a, sessionId: r, providerId: i, enabled: s }) {
  const c = s ? lh(n, a, i) : null, [f, d] = B.useState(null), [p, g] = B.useState(0);
  gt(() => {
    c || d(null);
  }, [c]);
  const y = c && f !== c.token.start ? c : null, v = qt((Q) => Q.sessions.find((J) => J.id === r)), b = qt((Q) => Q.sessionCommands[r]), k = qt((Q) => Q.fetchCommands), C = v?.hostId ?? "local", E = qt((Q) => C === "local" ? Q.serverInfo?.capabilities : Q.workspaceCapabilitiesByHost[C]);
  gt(() => {
    y?.kind === "command" && k(r);
  }, [y?.kind, r, k]);
  const M = y?.token.query ?? "", L = hw(v?.workspaceId, y?.kind === "file" && M !== "" ? M : null, E?.includes("fs.search") === !0), N = B.useMemo(() => {
    if (!y) return [];
    if (y.kind === "file") return L.slice(0, gw).map((J) => ({ key: J.path, label: J.path }));
    const Q = (b?.[i] ?? []).filter((J) => aw(i, y.sigil, J.kind));
    return tw(Q, M).map((J) => {
      const I = [J.argumentHint, J.description].filter(Boolean).join("  ");
      return { key: J.name, label: `${y.sigil}${J.name}`, ...I ? { detail: I } : {} };
    });
  }, [y, L, b, i, M]);
  return gt(() => {
    g(0);
  }, [y?.kind, M, N.length]), {
    open: y !== null && N.length > 0,
    items: N,
    active: p,
    setActive: g,
    label: y?.kind === "file" ? "Files" : "Commands",
    dismiss: () => {
      c && d(c.token.start);
    },
    move: (Q) => g((J) => (J + Q + N.length) % N.length),
    /** The text after picking item `index`, or null when no menu is open. */
    pick: (Q) => y && N[Q] ? rw(n, y, N[Q].key) : null
  };
}
//! The native `gitReviewStore.ts` for the chat: only whether a workspace's Git can be asked (`useLastTurnChanges`).
function vw(n, a = qt.getState()) {
  const r = a.sessions.find((s) => s.workspaceId === n)?.hostId ?? "local", i = r === "local" ? a.serverInfo?.capabilities : a.workspaceCapabilitiesByHost[r];
  return a.connected && i?.includes("git.status") === !0;
}
function yw(n, a, r, i) {
  const [s, c] = B.useState(null);
  return gt(() => {
    if (i || c(null), !n || !i || !vw(n)) return;
    const f = Kt();
    let d = !1;
    const p = Qt.onMessage((y) => {
      if (d || !("requestId" in y) || y.requestId !== f) return;
      if (d = !0, y.type !== "git.status.result") {
        c(null);
        return;
      }
      const v = y.lastAgentTurn ?? null;
      c(v && v.sessionId === a && (v.state ?? "complete") === "complete" && v.afterRef && v.changedPaths.length ? v : null);
    }), g = setTimeout(() => Qt.send(ih({ type: "git.status", requestId: f, workspaceId: n, sessionId: a }, r)), 600);
    return () => {
      d = !0, clearTimeout(g), p();
    };
  }, [n, a, r, i]), s;
}
function ih(n, a) {
  return a !== "local" ? { ...n, hostId: a } : n;
}
const xw = 600;
function ww({ sessionId: n, providerId: a, available: r, list: i, revision: s }) {
  const [c, f] = B.useState(null), [d, p] = B.useState(!1), [g, y] = B.useState(!1), v = B.useRef(!1), b = B.useRef(null), k = B.useRef(void 0), C = `${n}:${a}`;
  gt(() => {
    y(!1);
  }, [C]), gt(() => () => window.clearTimeout(k.current), []);
  const E = B.useCallback(() => {
    if (v.current) return;
    v.current = !0, p(!0);
    const D = i.current;
    b.current = D ? { height: D.scrollHeight, top: D.scrollTop } : null, Bn({ type: "agent.ui.older", requestId: Kt(), sessionId: n, providerId: a }).then((Q) => {
      Q.type === "agent.ui.older.result" && ((Q.outcome === "failed" || Q.outcome === "unchanged") && y(!0), window.clearTimeout(k.current), k.current = window.setTimeout(() => {
        b.current = null;
      }, 3e3));
    }).catch(() => {
      y(!0), b.current = null;
    }).finally(() => {
      v.current = !1, p(!1);
    });
  }, [i, n, a]);
  Ba(() => {
    const D = b.current, Q = i.current;
    !D || !Q || Q.scrollHeight === D.height || (Q.scrollTop = D.top + Q.scrollHeight - D.height, b.current = null);
  }, [s, i]);
  const L = typeof IntersectionObserver < "u" && !g, N = L && r && !d;
  return gt(() => {
    const D = i.current;
    if (!N || !c || !D) return;
    const Q = new IntersectionObserver((J) => {
      J.at(-1)?.isIntersecting && E();
    }, { root: D, rootMargin: `${xw}px 0px 0px 0px` });
    return Q.observe(c), () => Q.disconnect();
  }, [N, c, i, E, s]), { sentinelRef: f, loading: d, auto: L, loadNow: () => {
    y(!1), E();
  } };
}
function _w(n, a, r, i, s) {
  const [c, f] = B.useState([]);
  return gt(() => {
    if (!s || !r?.trim()) {
      f([]);
      return;
    }
    let d = !0;
    const p = setTimeout(() => {
      Bn({ type: "agent.ui.find", requestId: Kt(), sessionId: n, providerId: a, query: r }).then((g) => {
        d && g.type === "agent.ui.found" && f(g.blocks);
      }).catch(() => {
        d && f([]);
      });
    }, 150);
    return () => {
      d = !1, clearTimeout(p);
    };
  }, [n, a, r, i, s]), c;
}
const kw = "inbound.v1", Sw = 5e3, Ew = 3e4, Ym = { mode: "accept", held: [] }, gl = /* @__PURE__ */ new Map(), Ec = /* @__PURE__ */ new Set(), bl = /* @__PURE__ */ new Map(), sh = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look again before trying twice." };
Qt.onMessage((n) => {
  if (n.type === "inbound.state") {
    const a = n.mode === "hold" || n.mode === "refuse" ? n.mode : "accept";
    gl.get(n.requestId)?.(n.error ? null : { mode: a, held: n.held }), gl.delete(n.requestId);
  } else if (n.type === "inbound.changed")
    for (const a of Ec) a(n.sessionId);
  else n.type === "inbound.act.result" && (bl.get(n.requestId)?.({ outcome: n.outcome, reason: n.reason, count: n.count }), bl.delete(n.requestId));
});
Qt.onConnectionChange((n) => {
  if (!n) {
    for (const [a, r] of gl)
      r(null), gl.delete(a);
    for (const [a, r] of bl)
      bl.delete(a), r(sh);
  }
});
function Nw(n) {
  const a = Kt();
  return new Promise((r) => {
    gl.set(a, r), setTimeout(() => {
      gl.delete(a) && r(null);
    }, Sw), Qt.send({ type: "inbound.get", requestId: a, sessionId: n });
  });
}
function zw(n) {
  const a = Kt();
  return new Promise((r) => {
    bl.set(a, r), setTimeout(() => {
      bl.delete(a) && r(sh);
    }, Ew), Qt.send({ type: "inbound.act", requestId: a, ...n });
  });
}
function Tw() {
  return qt((n) => n.serverInfo?.capabilities?.includes(kw) === !0);
}
function Cw(n) {
  const a = qt((g) => g.connected), r = qt((g) => (g.sessions.find((y) => y.id === n)?.hostId ?? "local") === "local"), i = Tw(), [s, c] = B.useState({ sessionId: n, state: Ym }), f = a && r && i, d = B.useRef(!0);
  gt(() => (d.current = !0, () => {
    d.current = !1;
  }), []);
  const p = B.useCallback(() => {
    f && Nw(n).then((g) => {
      d.current && g && c({ sessionId: n, state: g });
    });
  }, [f, n]);
  return gt(() => {
    p();
  }, [p]), gt(() => {
    if (!f) return;
    const g = (y) => {
      y === n && p();
    };
    return Ec.add(g), () => {
      Ec.delete(g);
    };
  }, [f, n, p]), { state: f && s.sessionId === n ? s.state : Ym, refresh: p };
}
const Mw = "crew.v1", Aw = 250, jw = 5e3, Ow = 5e3, vl = /* @__PURE__ */ new Map();
Qt.onMessage((n) => {
  n.type === "crew.state" && (vl.get(n.requestId)?.(n.error ? null : n.rows), vl.delete(n.requestId));
});
Qt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of vl)
    r(null), vl.delete(a);
});
function nc(n) {
  const a = Kt();
  return new Promise((r) => {
    vl.set(a, r), setTimeout(() => {
      vl.delete(a) && r(null);
    }, jw), Qt.send({ type: "crew.get", requestId: a, sessionId: n });
  });
}
const Rw = 45e3, yl = /* @__PURE__ */ new Map(), oh = { outcome: "not_confirmed", reason: "Perch did not hear back, so it cannot say what happened" };
Qt.onMessage((n) => {
  if (n.type !== "crew.act.result") return;
  const a = n, r = yl.get(a.requestId);
  if (!r) return;
  const i = { outcome: a.outcome, ...a.reason ? { reason: a.reason } : {} };
  a.done ? (yl.delete(a.requestId), r.settle(i)) : r.progress(i);
});
Qt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of yl)
    yl.delete(a), r.settle(oh);
});
function Dw(n, a = () => {
}) {
  const r = Kt();
  return new Promise((i) => {
    yl.set(r, { progress: a, settle: i }), setTimeout(() => {
      yl.delete(r) && i(oh);
    }, Rw), Qt.send({ type: "crew.act", requestId: r, ...n });
  });
}
function Bw(n, a) {
  const i = n.find((s) => s.id === a)?.parentSessionId ?? a;
  return JSON.stringify(n.filter((s) => s.id === i || s.parentSessionId === i).map((s) => [s.id, s.status, s.blocked ?? !1, s.unseen ?? !1, s.title]));
}
function Hw(n) {
  const a = qt((v) => v.connected), r = qt((v) => (v.sessions.find((b) => b.id === n)?.hostId ?? "local") === "local"), i = qt((v) => v.serverInfo?.capabilities?.includes(Mw) === !0), s = qt((v) => v.sessions), c = B.useMemo(() => Bw(s, n), [s, n]), [f, d] = B.useState({ sessionId: n, rows: [] }), p = a && r && i, g = B.useRef(!0);
  gt(() => (g.current = !0, () => {
    g.current = !1;
  }), []);
  const y = B.useCallback(() => {
    p && nc(n).then((v) => {
      g.current && v && d({ sessionId: n, rows: v });
    });
  }, [p, n]);
  return gt(() => {
    if (!p) return;
    let v = !0, b;
    const k = setTimeout(() => {
      nc(n).then((C) => {
        !v || !C || (d({ sessionId: n, rows: C }), C.some((E) => E.branch && !E.pr) && (b = setTimeout(() => void nc(n).then((E) => {
          v && E && d({ sessionId: n, rows: E });
        }), Ow)));
      });
    }, Aw);
    return () => {
      v = !1, clearTimeout(k), clearTimeout(b);
    };
  }, [p, n, c]), { rows: p && f.sessionId === n ? f.rows : [], refresh: y };
}
const Uw = "suggestions.v1", qw = 150, Lw = 5e3, Gw = 12e4, xl = /* @__PURE__ */ new Map(), Nc = /* @__PURE__ */ new Set();
Qt.onMessage((n) => {
  if (n.type === "suggestions.state")
    xl.get(n.requestId)?.(n.error ? null : n.cards), xl.delete(n.requestId);
  else if (n.type === "suggestions.changed")
    for (const a of Nc) a(n.sessionId);
});
Qt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of xl)
    r(null), xl.delete(a);
});
function Vm(n) {
  const a = Kt();
  return new Promise((r) => {
    xl.set(a, r), setTimeout(() => {
      xl.delete(a) && r(null);
    }, Lw), Qt.send({ type: "suggestions.get", requestId: a, sessionId: n });
  });
}
const wl = /* @__PURE__ */ new Map(), ch = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look at the card before trying again." };
Qt.onMessage((n) => {
  n.type === "suggestion.act.result" && (wl.get(n.requestId)?.({ outcome: n.outcome, reason: n.reason, results: n.results }), wl.delete(n.requestId));
});
Qt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of wl)
    wl.delete(a), r(ch);
});
function Yw(n) {
  const a = Kt();
  return new Promise((r) => {
    wl.set(a, r), setTimeout(() => {
      wl.delete(a) && r(ch);
    }, Gw), Qt.send({ type: "suggestion.act", requestId: a, ...n });
  });
}
function Vw(n) {
  const a = qt((y) => y.connected), r = qt((y) => (y.sessions.find((v) => v.id === n)?.hostId ?? "local") === "local"), i = qt((y) => y.serverInfo?.capabilities?.includes(Uw) === !0), s = qt((y) => JSON.stringify(y.sessions.filter((v) => v.parentSessionId === n).map((v) => [v.id, v.status, v.blocked ?? !1]))), [c, f] = B.useState({ sessionId: n, cards: [] }), d = a && r && i, p = B.useRef(!0);
  gt(() => (p.current = !0, () => {
    p.current = !1;
  }), []);
  const g = B.useCallback(() => {
    d && Vm(n).then((y) => {
      p.current && y && f({ sessionId: n, cards: y });
    });
  }, [d, n]);
  return gt(() => {
    if (!d) return;
    let y = !0;
    const v = setTimeout(() => {
      Vm(n).then((b) => {
        y && b && f({ sessionId: n, cards: b });
      });
    }, qw);
    return () => {
      y = !1, clearTimeout(v);
    };
  }, [d, n, s]), gt(() => {
    if (!d) return;
    const y = (v) => {
      v === n && g();
    };
    return Nc.add(y), () => {
      Nc.delete(y);
    };
  }, [d, n, g]), { cards: d && c.sessionId === n ? c.cards : [], refresh: g };
}
//! The native `attachments.ts`: a file the window handed the screen (a paste or a drop, `chat_files.rs`) is staged
//! by the window, which posts it to the core's `upload` endpoint as the web does (`perch.chatUpload`), and comes back
//! as the absolute path `chat.send`'s prompt carries.
const lr = /* @__PURE__ */ new Map();
function Kw(n) {
  const [a, r] = B.useState(() => lr.get(n));
  return gt(() => {
    if (lr.has(n)) {
      r(lr.get(n));
      return;
    }
    r(void 0);
    let i = !0;
    return dt().chatPicture(n).then((s) => {
      lr.set(n, s), i && r(s);
    }, () => {
      lr.set(n, null), i && r(null);
    }), () => {
      i = !1;
    };
  }, [n]), a;
}
async function Qw(n, a) {
  if (typeof a?.path != "string") throw new Error(`${a?.name ?? "This file"} cannot be attached: the window has no copy of it.`);
  const r = await dt().chatUpload(n, a.path);
  return { path: r.path, name: r.name || a.name, id: `${Date.now()}-${Math.random().toString(36).slice(2)}` };
}
function Xw(n) {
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
async function Km(n, a) {
  const r = await n;
  if (r.type !== "agent.ui.result" || !r.accepted) throw new Error(a);
}
function Zw({ sessionId: n, providerId: a, terminalProviderId: r = a, caret: i = 0, listRef: s, find: c = null }) {
  const f = qt((rt) => rt.connected), d = Vx(), p = cw(n, a), g = uw(p), { text: y, images: v } = g.draft, b = g.outbox, [k, C] = B.useState(0), E = B.useRef(y);
  E.current = y;
  const M = B.useRef(v);
  M.current = v;
  const L = B.useRef(null), N = B.useRef(null), D = qt((rt) => rt.sessions.find((yt) => yt.id === n)), Q = qt((rt) => rt.activeHostId), J = D?.hostId ?? Q, I = D?.workspaceId, w = D?.cwd, h = qt((rt) => D?.cwd ? rt.workspaceProjects.some((_t) => _t.id === D.projectId && Xw(_t)) ? "Quickchat" : D.cwd.replace(/\/+$/, "").split("/").pop() || D.cwd : ""), x = qt((rt) => J === "local" ? rt.serverInfo?.capabilities : rt.workspaceCapabilitiesByHost[J]), z = x?.includes("fs.links") === !0, S = x?.includes("agent.ui.options") === !0, { rows: A, refresh: H } = Hw(n), F = qt((rt) => rt.serverInfo?.capabilities?.includes("crew.actions.v1") === !0), { cards: $ } = Vw(n), { state: T } = Cw(n), R = B.useMemo(() => z && I ? { workspaceId: I, hostId: J } : void 0, [z, I, J]), [K, q] = B.useState(null), [G, j] = B.useState(null), [W, at] = B.useState(!1), [lt, ut] = B.useState(!1), [ft, St] = B.useState(!1), [$t, bt] = B.useState(!1), [on, cn] = B.useState(!1), be = B.useRef(null);
  be.current = K;
  const [Ae, un] = B.useState(null), pa = Ae ?? g.error, Ot = B.useCallback((rt) => {
    un(rt), rt === null && mw(p);
  }, [p]), [Fe, ha] = B.useState(null), [kl, Hn] = B.useState(0), [ga, dn] = B.useState(!1), Zt = B.useRef(null), fn = B.useRef(null), Ie = () => fn.current ? Bx(fn.current) : void 0;
  gt(() => {
    if (!f) {
      at(!1);
      return;
    }
    let rt = !1, yt = !1;
    q(null), Ot(null), at(!1), ut(!1), St(!1), dn(!1);
    const _t = Ux(n, a, (Pt) => {
      rt || q(Pt);
    }), Lt = Hx(
      n,
      r,
      80,
      24,
      (Pt, Ln) => {
        fn.current = Pt, yt = !Ln.inputOwner;
      },
      () => {
      },
      (Pt, Ln) => {
        rt || (j(Pt), at(Ln));
      }
    );
    Zt.current = Lt;
    const Ee = Qt.onMessage((Pt) => {
      Pt.type === "terminal.exit" && Pt.terminalId === fn.current && !rt && (dn(!0), at(!1), q(null), Ot("The CLI exited. Switch to CLI view to restart it."));
    });
    return Lt.ready.then(async () => {
      if (rt) return;
      const Pt = Bn({ type: "agent.ui.get", requestId: Kt(), sessionId: n, providerId: a });
      yt && await Lt.takeControl().catch((Ln) => {
        rt || Ot(Ln.message);
      }), await Pt;
    }).catch((Pt) => {
      rt || Ot(Pt.message);
    }), () => {
      rt = !0, _t(), Ee(), Lt.release(), Zt.current = null, fn.current = null;
    };
  }, [f, n, a, r, kl, Ot]), gt(() => {
    b && b.phase !== "sending" && Lm(K, b.text) > b.baseline && ec(p, b.operationId);
  }, [K, b, p]), gt(() => {
    if (b?.phase !== "delivered") return;
    const rt = setTimeout(() => ec(p, b.operationId), 8e3);
    return () => clearTimeout(rt);
  }, [b, p]);
  const Un = B.useCallback((rt, yt = M.current) => {
    rh(p, rt, yt) && (E.current = rt, M.current = yt);
  }, [p]), qn = W && !!K && !K.running && !K.blocked;
  gt(() => {
    !qn || N.current === p || (N.current = p, L.current = null, Bn({ type: "agent.ui.draft", requestId: Kt(), sessionId: n, providerId: a }).then((rt) => {
      if (rt.type !== "agent.ui.drafted" || !rt.text) return;
      L.current = rt.text;
      const yt = Wx(E.current, rt.text);
      yt !== E.current && Un(yt);
    }).catch(() => {
    }));
  }, [qn, p, n, a, Un]);
  const Ua = bw({ text: y, caret: i, sessionId: n, providerId: a, enabled: f && W && !!K }), Ke = !!K && !K.running && K.messages.length > 0, je = yw(I, n, J, Ke), xr = B.useCallback((rt) => new Promise((yt, _t) => {
    if (!je || !I) {
      _t(new Error("No turn to compare."));
      return;
    }
    const Lt = Kt(), Ee = Qt.onMessage((Pt) => {
      !("requestId" in Pt) || Pt.requestId !== Lt || (Ee(), Pt.type === "git.diff.result" ? yt(Pt.files) : _t(new Error("This change could not be loaded.")));
    });
    Qt.send(ih({ type: "git.diff", requestId: Lt, workspaceId: I, target: { kind: "compare", base: je.beforeRef, ...je.afterRef ? { head: je.afterRef } : {} }, path: rt }, J));
  }), [je, I, J]), wr = B.useRef(null), _r = ww({ sessionId: n, providerId: a, available: !!K?.canLoadOlder, list: s ?? wr, revision: K?.revision }), kr = _w(n, a, c, K?.revision, !!K?.transcript);
  async function Sr(rt) {
    if (rt.length) {
      if (J !== "local") {
        Ot("Attachments work for sessions on this computer only.");
        return;
      }
      Ot(null), C((yt) => yt + rt.length);
      for (const yt of rt)
        try {
          const _t = await Qw(n, yt);
          Un(E.current, [...M.current, { ..._t, file: yt }]);
        } catch (_t) {
          Ot(_t.message);
        } finally {
          C((_t) => _t - 1);
        }
    }
  }
  async function is() {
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
  async function Sl(rt = !1) {
    const yt = Ie();
    if (yt === void 0 || lt || b?.phase === "sending" || !f || k || !E.current.trim() && !M.current.length) return;
    Ot(null), ha(null);
    const _t = await dw(p, {
      sessionId: n,
      providerId: a,
      generation: yt,
      baseline: (Lt) => Lm(be.current, Lt),
      ...be.current?.running ? { delivery: Kx(d, rt) } : {},
      ...L.current ? { replaces: L.current } : {}
    });
    (_t.kind === "sent" || _t.kind === "command" || _t.kind === "unconfirmed") && (L.current = null), _t.kind === "command" && ha(_t.command);
  }
  async function ss(rt) {
    const yt = Ie();
    if (yt === void 0 || !f) return { ok: !1, reason: "Take control of this chat first" };
    try {
      const _t = await Bn({ type: "agent.ui.prompt", requestId: Kt(), sessionId: n, providerId: a, generation: yt, operationId: Kt(), text: rt });
      return _t.type === "agent.ui.result" && _t.accepted ? { ok: !0 } : { ok: !1, reason: "The CLI did not accept the message" };
    } catch (_t) {
      return { ok: !1, reason: _t.message };
    }
  }
  async function Er(rt) {
    const yt = be.current?.request, _t = Ie();
    if (!(!yt || _t === void 0 || $t || !f)) {
      bt(!0), Ot(null);
      try {
        await Km(Bn({ type: "agent.ui.answer", requestId: Kt(), sessionId: n, providerId: a, generation: _t, promptId: yt.id, key: rt }), "The CLI did not accept this answer."), pw(p, { id: `${yt.id}:${Date.now()}`, title: yt.title, label: yt.options.find((Lt) => Lt.key === rt)?.label ?? rt });
      } catch (Lt) {
        Ot(Lt.message);
      } finally {
        bt(!1);
      }
    }
  }
  async function os(rt, yt) {
    const _t = Ie();
    if (!(_t === void 0 || on || !f)) {
      cn(!0), Ot(null);
      try {
        const Lt = await Bn({ type: "agent.ui.option", requestId: Kt(), sessionId: n, providerId: a, generation: _t, option: rt, value: yt });
        if (Lt.type !== "agent.ui.option.result") throw new Error("The CLI did not answer.");
        Lt.outcome === "unconfirmed" && Ot("Sent, but the CLI did not show the change. Check it in CLI view.");
      } catch (Lt) {
        Ot(Lt.message);
      } finally {
        cn(!1);
      }
    }
  }
  async function El() {
    const rt = Ie();
    if (!(rt === void 0 || ft || !f)) {
      St(!0), Ot(null);
      try {
        await Km(Bn({ type: "agent.ui.cancel", requestId: Kt(), sessionId: n, providerId: a, generation: rt }), "The CLI did not accept this action.");
      } catch (yt) {
        Ot(yt.message);
      } finally {
        St(!1);
      }
    }
  }
  const ba = { outcome: "refused", reason: "Take control of this chat first" };
  return {
    connected: f,
    controlling: W,
    exited: ga,
    snapshot: K,
    error: pa,
    setError: Ot,
    inputElsewhere: !!G?.inputOwner && !W,
    canTakeControl: !!G && f && !lt && !ga,
    takingControl: lt,
    reconnect: () => Hn((rt) => rt + 1),
    hostId: J,
    workspaceId: I,
    folder: w ? { path: w, name: h } : null,
    fileLinks: R,
    whileWorking: d,
    draft: { text: y, images: v },
    outbox: b,
    receipts: g.receipts,
    uploading: k > 0,
    edit: Un,
    send: Sl,
    attach: Sr,
    restoreUnconfirmed: () => fw(p) ? (Ot(null), !0) : !1,
    dismissOutbox: (rt) => ec(p, rt),
    ranCommand: Fe,
    dismissRanCommand: () => ha(null),
    takeControl: is,
    answer: Er,
    answering: $t,
    stop: El,
    stopping: ft,
    options: S ? { changing: on, change: os } : void 0,
    menu: { ...Ua, slashCommands: lh("/", 1, a) !== null },
    family: {
      rows: A,
      refresh: H,
      act: F ? (rt, yt, _t, Lt) => {
        const Ee = Ie();
        return Ee === void 0 ? Promise.resolve(ba) : Dw({ sessionId: n, childSessionId: rt, action: yt, generation: Ee, ..._t ? { text: _t } : {} }, Lt);
      } : void 0
    },
    suggestions: {
      cards: $,
      sendHere: ss,
      act: (rt, yt) => {
        const _t = Ie();
        return _t === void 0 ? Promise.resolve(ba) : Yw({ sessionId: n, cardId: rt, generation: _t, ...yt });
      }
    },
    // Deliver and discard go under this chat's input lease, like typing in it; the mode needs none.
    inbound: { state: T, act: (rt) => zw({ sessionId: n, ...rt, generation: Ie() }) },
    lastTurn: je,
    loadTurnDiff: xr,
    older: _r,
    findHits: kr,
    openSession: (rt) => qt.getState().switchSession(rt)
  };
}
const Jw = 1500;
function Ww({ text: n, className: a, label: r = "Copy message", testId: i = "copy-message" }) {
  const [s, c] = B.useState(!1), f = B.useRef(void 0);
  gt(() => () => window.clearTimeout(f.current), []);
  const d = s ? "Copied" : r;
  return /* @__PURE__ */ V.jsx(
    "button",
    {
      type: "button",
      "data-testid": i,
      "aria-label": d,
      title: d,
      onClick: () => {
        navigator.clipboard?.writeText(n).then(() => {
          c(!0), window.clearTimeout(f.current), f.current = window.setTimeout(() => c(!1), Jw);
        }, () => {
        });
      },
      className: Dt("flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-ui bg-transparent text-subtext-0 [border:0] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg", s && "text-green", a),
      children: s ? /* @__PURE__ */ V.jsx(ty, {}) : /* @__PURE__ */ V.jsx(P1, {})
    }
  );
}
const uh = "flex w-full cursor-pointer flex-col items-start gap-[0.1rem] px-[0.75rem] py-[0.35rem] text-left [border:none] [transition:background_0.1s_ease] hover:bg-surface-0", $w = `${uh} bg-surface-0`, Fw = `${uh} bg-transparent`, dh = "text-[0.82rem] [font-family:var(--font-mono)]", Iw = `${dh} text-accent`, Pw = `${dh} text-fg`, t4 = "text-[0.72rem] text-subtext-0";
function e4({ items: n, active: a, label: r, optionId: i, onPick: s, onHover: c }) {
  const f = B.useRef(null);
  return gt(() => {
    f.current?.scrollIntoView({ block: "nearest" });
  }, [a]), /* @__PURE__ */ V.jsx("div", { role: "listbox", "aria-label": r, "data-testid": "native-cli-menu", className: Dt("absolute inset-x-2 bottom-full z-10 mb-1 max-h-56 overflow-y-auto", yr), children: n.map((d, p) => /* @__PURE__ */ V.jsxs(
    "button",
    {
      id: i(p),
      ref: p === a ? f : void 0,
      type: "button",
      role: "option",
      "aria-selected": p === a,
      className: p === a ? $w : Fw,
      onMouseDown: (g) => {
        g.preventDefault(), s(p);
      },
      onMouseEnter: () => c(p),
      children: [
        /* @__PURE__ */ V.jsx("span", { className: p === a ? Iw : Pw, children: d.label }),
        d.detail && /* @__PURE__ */ V.jsx("span", { className: t4, children: d.detail })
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
const n4 = "1.3.0", fh = (n) => dt().subscribe?.(n) ?? (() => {
}), a4 = Uy;
function l4() {
  return typeof globalThis.crypto?.randomUUID == "function" ? globalThis.crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (n) => {
    const a = Math.floor(Math.random() * 16);
    return (n === "x" ? a : a & 3 | 8).toString(16);
  });
}
const mh = globalThis.perch?.isMac !== !1, zc = (n) => Y1(n, dt().isMac !== !1), r4 = (n) => K1(n), i4 = ({ className: n, ...a } = {}) => Dt(X1(a), n), Me = J1, ph = (n) => vc(n), qi = W1, s4 = vr, o4 = Vp, c4 = (n) => yc[n].color, u4 = (n, a) => dt().shortcutFor?.(n, a) ?? null, hh = (n) => dt().shortcutLabel?.(n) ?? null, d4 = (n, a) => {
  const r = hh(a);
  return r ? `${n} (${r})` : n;
};
function f4(n) {
  const a = Xc(), r = a?.quickchat?.path;
  return r?.startsWith("/") && (n === void 0 || n === a.hostId) ? r : void 0;
}
const rs = (n, a) => dt().command(n, a ?? {}) !== !1, m4 = (n, a, r) => dt().startSession?.(n, a, r), p4 = globalThis.perch?.pickFolder ? (n) => dt().pickFolder(n) : null;
function Xt(n) {
  const a = B.useRef(n);
  return a.current = n, B.useSyncExternalStore(fh, () => a.current(dt()));
}
const Xc = (n = {}) => Xt((a) => a.navigation({ showTerminals: !!n.showTerminals, sortByAttention: !!n.sortByAttention })), h4 = () => Xt((n) => n.hosts()), g4 = () => Xt((n) => n.sessionFolders());
function b4() {
  const n = Xt((a) => a.addProject?.() ?? v4);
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
const v4 = Object.freeze({ status: "idle" }), gh = "perch.lastAgentChoice", y4 = Object.freeze({ connected: !1, discovery: !1, state: "ready", choices: [] }), x4 = () => {
  const n = dt().storage?.getItem(gh);
  return n === "claude" || n === "codex" ? n : "claude";
}, w4 = Object.freeze({ items: [] });
function _4() {
  const n = Xt((a) => a.notifications?.() ?? w4);
  return B.useMemo(() => ({
    items: n.items ?? [],
    open: (a) => dt().command("notification.open", { id: a }),
    dismiss: (a) => dt().command("notification.dismiss", { id: a })
  }), [n]);
}
function k4(n) {
  const a = Xt((s) => s.agentChoices?.(n) ?? y4), [r, i] = B.useState(x4);
  return B.useMemo(() => ({
    connected: !!a.connected,
    discovery: !!a.discovery,
    choices: a.choices ?? [],
    lastChoice: r,
    state: a.state ?? "ready",
    error: a.state === "error" ? a.error : void 0,
    rememberChoice: (s) => {
      s !== "claude" && s !== "codex" || (dt().storage?.setItem(gh, s), i(s));
    },
    manage: () => dt().command("agents.manage", {})
  }), [a, r]);
}
function S4(n) {
  gt(() => dt().onRequest?.("add-project", n) ?? void 0, [n]);
}
function E4(n) {
  const a = n.map((r) => ({ id: r.id, parentSessionId: r.parentId, session: r }));
  return Hy(a).map((r) => ({ session: r.session, nested: xc(r, a) }));
}
function N4({ id: n, plain: a, className: r }) {
  const i = Xt((g) => g.session(n));
  if (!i) return null;
  const s = i.state ?? By(i), c = yc[s]?.color ?? yc.unknown.color, f = i.provider, d = f === "claude" || f === "claude-agent-teams" || f === "omp", p = a ? Dt("agent-mark", "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full leading-none", r) : Dt("agent-status-dot", `agent-status-dot--${s}`, "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] bg-panel-bg leading-none", r);
  return B.createElement(
    "span",
    { className: p, style: a ? void 0 : { borderColor: c }, "data-provider": f ?? "unknown", title: a ? f ?? "Agent" : `${f ?? "Agent"} · ${s}`, "aria-hidden": "true" },
    B.createElement("span", { className: Dt("inline-flex text-fg", d && "rounded-full bg-[#161616]") }, B.createElement(bh, { provider: f, size: 14 }))
  );
}
function bh({ provider: n, size: a = 14 }) {
  const r = dt().agentIcon?.(n, a) ?? null, i = r?.markup ?? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="currentColor"/></svg>';
  return B.createElement("svg", { width: a, height: a, "aria-hidden": "true", "data-agent-icon": n ?? "unknown", "data-perch-markup": i, ...r && r.tint === !1 ? { "data-perch-image": "true" } : {} });
}
const z4 = ({ children: n }) => B.createElement(B.Fragment, null, n);
function T4(n, a) {
  const r = B.useRef(a);
  return r.current = a, gt(() => {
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
  return T4(n, r);
}, C4 = ma("session-menu"), M4 = ma("new-session-menu"), A4 = ma("confirm");
let vh = null;
const j4 = (n) => {
  vh = n;
};
function O4(n) {
  return B.createElement(vh ?? A4, n);
}
function Tc({ className: n = Yc, ...a }) {
  return B.createElement(by, { ...a, className: n });
}
let Cc = null;
const R4 = (n) => {
  Cc = n;
}, D4 = ma("folder-browser");
function B4(n) {
  return Cc ? B.createElement(Cc, { ...n, browse: (a) => dt().browse(n.hostId, a) }) : B.createElement(D4, n);
}
const H4 = ma("instructions"), U4 = ma("memory"), yh = ny, q4 = fy;
let Zc = null;
const L4 = (n) => {
  Zc = n;
};
function G4(n) {
  if (Zc) return B.createElement(V4, n);
  const { hostId: a, path: r, className: i } = n, s = B.useRef(null);
  return B.createElement(
    "button",
    {
      type: "button",
      ref: s,
      className: Dt("worktree-menu__btn", Vp, i),
      "data-testid": `worktree-menu-${a}-${r}`,
      title: "New workspace (a git worktree)",
      "aria-label": "New workspace",
      "aria-expanded": !1,
      onClick: () => dt().openOverlay?.("worktree", { hostId: a, cwd: r, anchor: s.current?.getBoundingClientRect() })
    },
    B.createElement(Kp, null)
  );
}
const xh = "Perch did not answer.";
function Mi(n) {
  return n ? n.type === "worktree.error" ? { error: n.message, dirty: !!n.dirty } : n.error ? { error: String(n.error) } : {} : { error: xh };
}
function Y4(n, a, r = dt()) {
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
const Qm = 5 * 6e4;
function wh(n, a, r, i = dt()) {
  const s = Date.now() + Qm;
  let c = !1, f = () => {
  };
  const d = () => {
    c = !0, f(), clearTimeout(g);
  }, p = () => {
    if (!c) {
      if (Date.now() >= s) return d();
      Y4(n, a, i) && (d(), i.startSession?.(n, a, r));
    }
  }, g = setTimeout(d, Qm);
  f = i.subscribe?.(p) ?? (() => {
  }), p();
}
function V4({ hostId: n, path: a, className: r, worktrees: i, request: s, parentChoices: c, emptyAgent: f, ...d }) {
  const [p, g] = B.useState(i), y = (z) => !!dt().coreCan?.(z, n), v = Xc(), b = `${n}:${a}`, k = B.useMemo(() => {
    if (Array.isArray(c)) return c;
    if (!y("workspace.nest")) return [];
    const z = v?.projects?.find((H) => H.hostId === n && H.repoPath === a), S = [], A = (H, F) => {
      for (const $ of H ?? [])
        F && S.push({ id: $.id, name: $.name, path: $.path }), A($.children, !0);
    };
    return A(z?.workspaces, !1), S;
  }, [c, v, n, a]), C = n === "local" && y("worktree.job"), E = d.deleteSupported ?? y("worktree.delete"), M = d.startFromSupported ?? y("worktree.startFrom"), L = Xt((z) => z.emptyWorkspaceAgent?.() ?? void 0), N = f ?? L ?? void 0, D = Xt((z) => z.worktreeMenuRequest?.() ?? null), Q = D?.projectKey === b ? D.nonce : null, J = B.useMemo(() => s ?? (Q == null ? null : D), [s, Q]), [I, w] = B.useState(J);
  gt(() => {
    J && w(J);
  }, [J]);
  const h = B.useRef({});
  h.current = { background: C, deleteSupported: E };
  const x = B.useMemo(() => {
    const z = (S, A) => dt().ask(S, { hostId: n, repoPath: a, ...A });
    return {
      list: async () => {
        const S = await z("worktree.list", {});
        return S?.type === "worktree.list.result" && g({ worktrees: S.worktrees ?? [], defaultRoot: S.defaultRoot ?? "", baseRef: S.baseRef, refs: S.refs ?? [] }), Mi(S);
      },
      create: async ({ branch: S, newBranch: A, path: H, extra: F, agent: $ }) => {
        const T = { branch: S, newBranch: !!A, path: H ?? null, name: F?.name ?? null, startFrom: F?.startFrom ?? null, parentWorkspaceId: F?.parentWorkspaceId ?? null }, { background: R } = h.current, K = await z(R ? "worktree.job.start" : "worktree.create", T), q = R ? "worktree.job.started" : "worktree.done";
        if (K?.type !== q) return { error: Mi(K).error ?? xh };
        const G = R ? K.job?.path : K.path;
        return $ && G && wh(n, G, $), { background: R };
      },
      remove: async (S, A) => {
        const H = await z("worktree.remove", { path: S, force: !!A, deleteBranch: h.current.deleteSupported });
        return { ...Mi(H), preservedBranch: H?.type === "worktree.done" ? H.preservedBranch ?? void 0 : void 0 };
      },
      deleteBranch: async (S, A) => Mi(await z("worktree.branch.delete", { branch: S, expectedHead: A })),
      open: (S) => dt().startSession?.(n, S, "terminal"),
      // The window forgets the request; the screen keeps it until a newer one, as clearing it would re-run (and so
      // cancel) the screen's effect that a measurement put off until the next frame (`measured`).
      takeRequest: () => dt().takeWorktreeRequest?.()
    };
  }, [n, a]);
  return B.createElement(Zc, {
    hostId: n,
    cwd: a,
    projectKey: b,
    className: r,
    worktrees: p,
    background: C,
    startFromSupported: M,
    deleteSupported: E,
    parentChoices: k,
    emptyAgent: N,
    request: I,
    actions: x
  });
}
const K4 = (n, a) => {
  if (!dt().followPointer?.(n)) return;
  const r = a.items();
  for (const i of r) i.getBoundingClientRect();
  r[0]?.parentElement?.getBoundingClientRect(), U1(n, a);
}, Q4 = () => Xt((n) => n.workspaceTabs());
let X4 = 0;
function Z4({ text: n }) {
  const a = dt().markdown, r = B.useMemo(() => `chat-markdown-${++X4}`, []);
  Ba(() => {
    a?.show(r, n ?? "");
  }, [r, n]), gt(() => () => a?.release(r), [r]);
  const { top: i, bottom: s } = py(n);
  return B.createElement("div", { className: "message__markdown min-w-0", "data-testid": "chat-markdown", "data-perch-engine": "chat-markdown", "data-perch-key": r, style: i || s ? { marginTop: `${i}em`, marginBottom: `${s}em` } : void 0 });
}
let J4 = 0;
function W4({ path: n, content: a }) {
  const { source: r, truncated: i } = my(a ?? ""), s = dt().markdown, c = B.useMemo(() => `markdown-${++J4}`, []);
  return Ba(() => {
    s?.show(c, r);
  }, [c, r]), gt(() => () => s?.release(c), [c]), B.createElement(
    "div",
    { className: "min-h-0 min-w-0 flex-1 overflow-auto px-4 py-3 text-[0.8rem]", style: { display: "flex", flexDirection: "column" }, tabIndex: 0, role: "region", "aria-label": `Rendered preview of ${n}`, "data-testid": "workspace-markdown-preview" },
    i && B.createElement(
      "p",
      { role: "status", className: "mt-0 text-[0.7rem] text-yellow", "data-testid": "workspace-markdown-truncated" },
      `This document is large: only the first ${Di.toLocaleString()} characters are rendered. Switch to Source to see all of it.`
    ),
    B.createElement(
      "div",
      { className: "message__markdown file-markdown", style: { display: "flex", flexDirection: "column", flex: "1 1 0%", minHeight: 0 } },
      B.createElement("div", { "data-perch-engine": "markdown", "data-perch-key": c, className: "min-h-0 min-w-0 flex-1" })
    )
  );
}
const $4 = ma("file-menu"), F4 = /* @__PURE__ */ new Map(), I4 = ["requestTree", "searchFiles", "openFile", "reloadFile", "requestPreview", "updateDraft", "saveFile", "overwriteFile", "setWrap"];
function P4(n, a = {}) {
  const r = Xt((b) => b.workspaceFiles(n)), i = !!a.git, s = r.git?.entries, c = B.useMemo(() => i && s?.length ? nx(s) : F4, [s, i]), f = r.trees?.[""]?.state === "ready", { isGit: d, ready: p } = r.git ?? {};
  gt(() => {
    i && d && p && f && dt().gitReview?.(n)?.statusState !== "loading" && dt().gitDo("refreshStatus", n).catch(() => {
    });
  }, [i, d, p, f, n]);
  const g = B.useMemo(() => Object.fromEntries(I4.map((b) => [b, (...k) => (dt().filesDo(b, n, ...k), null)])), [n]), y = Xt((b) => !!b.contextBridgeAvailable?.(n)), v = B.useMemo(() => y ? (b) => {
    if (b.kind !== "editor") return dt().askAgent(n, b);
    const k = dt().workspaceFiles(n)?.documents?.[b.path];
    return dt().askAgent(n, { ...b, dirty: k?.content !== k?.savedContent });
  } : void 0, [y, n]);
  return B.useMemo(() => ({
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
const t2 = () => Xt((n) => n.statusLine()), e2 = () => Xt((n) => n.zoom()), n2 = () => Xt((n) => n.paneLook()), a2 = () => Xt((n) => n.keybindings?.() ?? []), l2 = Object.freeze({ usage: Object.freeze([]), updatedAt: 0, spend: null, redeemResult: null });
function r2(n) {
  const a = !!n?.keepFresh, r = Xt((s) => s.statusLine?.().connected ?? !1), i = Xt((s) => s.planUsage?.() ?? l2);
  return gt(() => {
    if (!a || !r) return;
    let s;
    const c = () => {
      dt().command("usage.get"), s = setTimeout(c, 18e4);
    };
    return c(), () => clearTimeout(s);
  }, [a, r]), i;
}
const i2 = () => dt().command("usage.get", { force: !0 }), s2 = (n) => dt().command("usage.redeemReset", { accountId: n }), o2 = () => rs("app.zoom_reset"), c2 = {
  focused: "bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] hover:bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] text-fg font-semibold",
  visible: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg",
  hidden: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg"
}, u2 = (n, a, r) => dt().beginTabDrag?.(n, a, r);
function d2(n) {
  gt(() => dt().onRequest?.("new-tab", n) ?? void 0, [n]);
}
const f2 = (n) => rs("browser.open", { workspaceId: n }), m2 = (n, a) => rs("file.open", { workspaceId: n, path: a }), p2 = () => null, h2 = () => null, g2 = ma("new-file"), b2 = [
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
], v2 = /* @__PURE__ */ new Set(["discardPreview", "commitPreview", "previewBatch", "sendBatch"]);
function y2(n) {
  const a = {};
  for (const r of b2)
    a[r] = (...i) => {
      const s = dt().gitDo(r, n, ...i);
      return v2.has(r) ? s.then((c) => c ?? null, () => null) : (s.catch?.((c) => console.error(`perch: ${r}: ${c?.message ?? c}`)), null);
    };
  return a;
}
function x2(n) {
  const a = Xt((i) => i.gitReview(n)), r = B.useMemo(() => y2(n), [n]);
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
function _h(n) {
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
    composer: n.selection && n.onSubmitComment ? { body: n.commentBody ?? "", target: n.commentTarget ?? null, canAsk: !!n.onAskLines } : null
  });
  const c = Xt((p) => p.gitReview(a)).comments ?? [], f = B.useSyncExternalStore(fh, () => i.diff.seq(r)), d = B.useRef(n);
  return d.current = n, gt(() => {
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
  }, [f, r]), B.createElement("div", { "data-perch-engine": "diff", "data-perch-key": r, "data-testid": "git-diff", className: n.className ?? "min-h-0 flex-1" });
}
_h.splitLayout = !0;
function w2(n) {
  return B.createElement(Fy, { ...n, perch: dt() });
}
function _2(n, a) {
  const r = n.selection(a);
  if (r) return r;
  const i = n.value(a), s = i.split(`
`).length - (i.endsWith(`
`) && i.length ? 1 : 0);
  return { text: i, startLine: 1, endLine: Math.max(1, s) };
}
function k2({ onGo: n, onClose: a }) {
  const [r, i] = B.useState(""), s = (c) => {
    c?.preventDefault?.();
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
      onChange: (c) => i(c.target.value),
      onKeyDown: (c) => {
        c.key === "Escape" ? (c.preventDefault(), a()) : c.key === "Enter" && s(c);
      }
    }),
    B.createElement("button", { type: "button", className: vr, onClick: s }, "OK")
  );
}
function S2({ value: n, onChange: a, onSave: r, onCaret: i, readOnly: s, wrap: c, label: f, path: d, docKey: p, onAskAgent: g, ref: y }) {
  const v = dt().editor, b = B.useRef(null);
  b.current = { onChange: a, onSave: r, onCaret: i, onAskAgent: g };
  const [k, , C] = String(p).split("\0"), E = !!v && C !== void 0 && /^\d+$/.test(C), M = Xt((x) => E ? x.workspaceFiles(k)?.carets?.[p] ?? null : null);
  gt(() => {
    M && b.current.onCaret?.({ line: M.line, col: M.col });
  }, [M?.line, M?.col]);
  const L = B.useRef(n), [N, D] = B.useState(null), [Q, J] = B.useState(!1), I = () => {
    if (!v || !b.current.onAskAgent) return;
    const { text: x, startLine: z, endLine: S } = _2(v, p);
    b.current.onAskAgent(x, z, S);
  };
  if (B.useImperativeHandle(y, () => ({
    openGoto: () => J(!0),
    focus: () => v?.focus(p),
    askAgent: I
  }), [p]), Ba(() => {
    if (!v) return;
    v.open(p, { path: d, value: n, readonly: !!s, wrap: !!c, label: f }), L.current = n;
    const x = v.watch(p, (z) => {
      for (const S of z)
        if (S.type === "change") {
          const A = v.value(p);
          L.current = A, b.current.onChange?.(A);
        } else S.type === "caret" ? b.current.onCaret?.({ line: S.line, col: S.col }) : S.type === "save" ? b.current.onSave?.() : S.type === "goto" ? J(!0) : S.type === "contextmenu" && D({ x: S.x, y: S.y });
    });
    return () => {
      x(), v.park(p);
    };
  }, [p]), gt(() => {
    !v || E || n === L.current || (L.current = n, v.setValue(p, n, { external: !0 }));
  }, [p, n]), gt(() => {
    v?.setReadonly(p, !!s);
  }, [p, s]), gt(() => {
    v?.setWrap(p, !!c);
  }, [p, c]), !v)
    return B.createElement("textarea", { className: "h-full min-h-0 w-full flex-1 bg-transparent font-mono text-text", "aria-label": f, value: n, readOnly: s, onChange: (x) => a?.(x.target.value) });
  const w = (x) => () => {
    D(null), x(), v.focus(p);
  }, h = N ? !!v.selection(p) : !1;
  return B.createElement(
    "div",
    { className: "relative flex h-full min-h-0 min-w-0 flex-1 flex-col", "aria-label": f },
    Q && B.createElement(k2, {
      onGo: (x, z) => {
        J(!1), v.goTo(p, x, z), v.focus(p);
      },
      onClose: () => {
        J(!1), v.focus(p);
      }
    }),
    B.createElement("div", { "data-perch-engine": "editor", "data-perch-key": p, className: "min-h-0 min-w-0 flex-1" }),
    N && B.createElement(yy, {
      x: N.x,
      y: N.y,
      readOnly: !!s,
      canUndo: v.canUndo(p),
      canRedo: v.canRedo(p),
      hasSelection: h,
      onClose: () => D(null),
      actions: {
        undo: w(() => v.undo(p)),
        redo: w(() => v.redo(p)),
        cut: w(() => v.cut(p)),
        copy: w(() => v.copy(p)),
        paste: w(() => v.paste(p)),
        selectAll: w(() => v.selectAll(p)),
        find: w(() => v.openSearch(p, !1)),
        replace: w(() => v.openSearch(p, !0)),
        gotoLine: () => {
          D(null), J(!0);
        },
        ...g ? { askAgent: () => {
          D(null), I();
        } } : {}
      }
    })
  );
}
const E2 = Object.freeze({ pages: [], shownId: null, tabCount: 0 });
function N2(n) {
  const a = Xt((r) => r.browserPages?.(n) ?? E2);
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
function z2({ pageId: n, active: a }) {
  const r = `drawer
${n}`;
  return gt(() => {
    a && dt().command("browser.focus", { key: r });
  }, [a, r]), B.createElement("div", {
    "data-perch-engine": "browser",
    "data-perch-key": r,
    "data-testid": "browser-page",
    style: { display: "flex", flex: "1 1 0%", minHeight: 0, minWidth: 0 }
  });
}
const Z2 = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  AgentIcon: bh,
  BrowserPage: z2,
  Chevron: Kc,
  CloseIcon: I1,
  CodeEditor: S2,
  ConfirmDialog: O4,
  CopyButton: Ww,
  DecisionsDialog: q4,
  Dialog: yh,
  DiffView: _h,
  EllipsisIcon: $1,
  FileAsset: w2,
  FileEntryMenu: $4,
  FileIcon: tx,
  FolderBrowser: B4,
  GearIcon: F1,
  GitMarker: ax,
  HostStateDot: ey,
  InstructionsDialog: H4,
  Markdown: Z4,
  MarkdownPreview: W4,
  MemoryDialog: U4,
  ModeSwitch: cx,
  NewFilePrompt: g2,
  NewSessionMenu: M4,
  PageIcon: qy,
  PlusIcon: Kp,
  QrCode: vx,
  Select: Tc,
  SessionDot: N4,
  SessionMenu: C4,
  SettingRow: xx,
  SettingsGroup: yx,
  SettingsQuery: hr,
  SlashPopover: e4,
  Slot: z4,
  Submenu: Dy,
  Switch: wx,
  TabDragLayer: h2,
  TabMenu: p2,
  WorktreeMenu: G4,
  agentStateColor: c4,
  anchoredPopoverStyle: a4,
  assetKind: Jp,
  beginReorderDrag: K4,
  beginTabDrag: u2,
  bindHost: hy,
  buttonClass: Me,
  cn: Dt,
  drawConfirmationsInPlace: j4,
  drawFolderBrowserInPlace: R4,
  drawWorktreeInPlace: L4,
  formatPath: Mx,
  ghostButton: s4,
  glassClass: Tx,
  iconButton: o4,
  isMac: mh,
  keyLabel: zc,
  menuDividerClass: qi,
  menuItemClass: ph,
  menuPanel: yr,
  nestSessions: E4,
  newId: l4,
  openBrowserTab: f2,
  openFileTab: m2,
  pickFolder: p4,
  redeemUsageReset: s2,
  refreshUsage: i2,
  resetZoom: o2,
  rowActionClass: i4,
  runCommand: rs,
  segmentClass: r4,
  settingsClass: kx,
  shortcutFor: u4,
  shortcutLabel: hh,
  startPaneWhenReady: wh,
  startSession: m4,
  tabStateClass: c2,
  tapButtonClass: Cx,
  tip: d4,
  useAddProject: b4,
  useAddProjectRequest: S4,
  useAgentChoices: k4,
  useAttachmentPreview: Kw,
  useBrowserPages: N2,
  useDismissOnOutsideClick: Zp,
  useGitReview: x2,
  useHome: f4,
  useHostSnapshot: Xt,
  useHosts: h4,
  useKeybindings: a2,
  useNativeChat: Zw,
  useNavigation: Xc,
  useNewTabRequest: d2,
  useNotifications: _4,
  usePaneLook: n2,
  usePlanUsage: r2,
  useResourceState: zx,
  useSessionFolders: g4,
  useSettingsQuery: _x,
  useStatusLine: t2,
  useWorkspaceFiles: P4,
  useWorkspaceTabs: Q4,
  useZoom: e2,
  version: n4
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
const Jc = {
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
  Jc[n] = (a, r) => a[n](r);
const J2 = Object.keys(Jc);
function ac(n, a) {
  for (const [r, i] of Object.entries(a)) {
    const s = Jc[r];
    if (!s) throw new Error(`the description key ${r} has no GPUI builder`);
    i != null && (n = s(n, i));
  }
  return n;
}
const Ra = (n) => ({ clientX: n?.position?.x ?? 0, clientY: n?.position?.y ?? 0 }), Mc = /* @__PURE__ */ new WeakSet(), Li = /* @__PURE__ */ new WeakSet(), Gi = /* @__PURE__ */ new WeakSet();
function Xm(n, a, r) {
  const i = n.pressed, s = Ra(r);
  return i && i.x === s.clientX && i.y === s.clientY ? i.id : a;
}
function T2(n, a, r, i) {
  if (n.name) return n.name;
  if (!(a.size || n.hover || n.focus || n.active || n.track_hover && Ii.has(n.group) || r || i)) return null;
  const s = n.meta?.attrs["data-testid"];
  return s ? `~${n.id}:${s}` : `~${n.id}`;
}
const kh = (n) => (n.children ?? []).some((a) => a.kind === "text" ? String(a.text ?? "").trim() !== "" : kh(a));
function C2(n) {
  const a = n.meta?.attrs;
  return a && (a.title || (n.meta.tag === "button" && a["aria-label"] && !kh(n) ? a["aria-label"] : "") || a["data-overflow-title"]) || "";
}
const Sh = (n, a = !1) => (n.children ?? []).some((r) => r.kind === "text" ? !a || /\s/.test(String(r.text ?? "").trim()) : r.kind === "div" && r.style?.flex_direction !== "row" && r.style?.whitespace !== "nowrap" && Sh(r, !0)), Ve = (n) => n.style?.display !== "hidden";
let Ii = /* @__PURE__ */ new Set(), ml = null, Zm = null, Jm = "nearest";
const W2 = 8;
let M2 = 0;
function A2(n, a, r) {
  const i = n.scrolls ?? (n.scroll ? [n.scroll] : []);
  if (!i.length) return null;
  const s = a.areas ??= /* @__PURE__ */ new Map();
  let c = s.get(r);
  if (!c) {
    const d = new Set([...s.values()].map((g) => g.scroll));
    let p = i.find((g) => !d.has(g));
    if (!p) {
      const [g, y] = [...s].reduce((v, b) => b[1].seen < v[1].seen ? b : v);
      s.delete(g), p = y.scroll, p.set_scroll_top?.(0);
    }
    c = { scroll: p, ids: [], seen: 0 }, s.set(r, c);
  }
  c.seen = ++M2;
  const f = a.document;
  return f.scrollArea || (f.itemBounds = (d) => {
    for (const p of s.values()) {
      const g = p.ids.indexOf(d);
      if (g >= 0) return p.scroll.item_bounds?.(g) ?? null;
    }
    return null;
  }, f.scrollArea = (d) => {
    const p = s.get(d)?.scroll.scroll_top?.();
    return p?.height ? p : null;
  }), c;
}
function Eh(n, a) {
  for (const r of n.children ?? []) {
    if (r.kind === "text") continue;
    if (r.id === a) return [r];
    const i = Eh(r, a);
    if (i.length) return [r, ...i];
  }
  return [];
}
let Ac = null;
const Wm = /* @__PURE__ */ new WeakMap();
function Nh(n, a = /* @__PURE__ */ new Set()) {
  let r = Wm.get(n);
  if (!r) {
    r = /* @__PURE__ */ new Set();
    for (const { group: i, style: s } of n.group_hover ?? []) "display" in s && r.add(i);
    for (const i of n.children ?? []) if (i.kind !== "text") for (const s of Nh(i)) r.add(s);
    Wm.set(n, r);
  }
  for (const i of r) a.add(i);
  return a;
}
let vn = null;
const j2 = (n, a, r, i, s, c, f) => `${+a}|${r}|${i.text_size}|${i.line_height}|${i.whitespace}|${i.text_ellipsis}|${+s}|${c ? `${c.group}|${c.color}` : ""}|${+Mc.has(n)}|${+Li.has(n)}|${+Gi.has(n)}|${f.get(n)?.flex_basis ?? ""}`, $m = /* @__PURE__ */ new WeakMap();
function zh(n) {
  let a = $m.get(n);
  return a === void 0 && (a = n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll" || (n.children ?? []).some((r) => r.kind !== "text" && zh(r)), $m.set(n, a)), a;
}
function Th(n, a, r, i) {
  let s = O2(a.get(n), r.get(n));
  if (n.kind === "text") return s;
  for (const c of n.children ?? []) Th(c, a, r, i) || (s = !1);
  return s && i.add(n), s;
}
function O2(n, a) {
  if (n === a) return !0;
  if (!n || !a) return !1;
  const r = Object.keys(n);
  if (r.length !== Object.keys(a).length) return !1;
  for (const i of r) if (n[i] !== a[i]) return !1;
  return !0;
}
function jc(n, a, r, i, s = !1, c = !1, f = null, d = {}, p = !1, g = /* @__PURE__ */ new Map(), y = null) {
  if (n.kind === "text") return g.get(n)?.text ?? n.text;
  const v = vn && !s && !zh(n) && !ml?.has(n.id) ? j2(n, c, f, d, p, y, g) : null;
  if (v !== null && vn.clean.has(n)) {
    const k = vn.from.get(n), C = k?.key === v ? a.reuse(k.id, vn.generation) : null;
    if (C)
      return vn.next.set(n, { id: C.__id, key: v }), C;
  }
  const b = R2(n, a, r, i, s, c, f, d, p, g, y);
  return v !== null && vn.next.set(n, { id: b.__id, key: v }), b;
}
function R2(n, a, r, i, s, c, f, d, p, g, y) {
  const v = Mc.has(n);
  c ||= n.style.opacity === 0 || n.style.visibility === "invisible" || n.style.display === "hidden";
  const b = c && !!n.name;
  c && (n.name || n.range_name) && (n = { ...n, range_name: void 0, also: void 0 }), n.style.text_color !== void 0 && (y = null), f = n.style.text_color ?? f;
  const k = !!n.hover?.text_color && jh(n), C = n.group ?? (k ? `~g${n.id}` : null);
  k && (y = { group: C, color: n.hover.text_color }), d = { ...d };
  for (const T of ["text_size", "line_height", "whitespace", "text_ellipsis"]) n.style[T] !== void 0 && (d[T] = n.style[T]);
  const E = new Set(n.events ?? []), M = s ? { count: 0, hits: /* @__PURE__ */ new Set(), at: null } : !c && !n.pointer_none && n.style.position === "absolute" ? Ac : null, L = M ? M.count++ : -1;
  s && (Ac = M);
  let N;
  if (n.kind === "image" && !n.markup ? N = a.image(n.src) : N = a.div(), n.kind === "engine" && (N = N.child(i.engine ? i.engine(n.engine, n.key) : a.div())), n.markup && n.kind === "svg" && y && y.color !== f) {
    const { group: T, color: R } = y, K = () => a.div().absolute().top(0).left(0).size_full();
    N = N.child(K().group_hover(T, (q) => q.invisible()).child(i.icon(`~icon-${n.id}`, n.markup, f))).child(K().invisible().group_hover(T, (q) => q.visible()).child(i.icon(`~icon-${n.id}-hover`, n.markup, R)));
  } else n.markup && (N = N.child(i.icon(`~icon-${n.id}`, n.markup, n.kind === "svg" ? f : "")));
  const D = c ? "" : C2(n), Q = T2(n, E, !!M, !!D);
  if (Q && (N = N.id(Q)), b && N.unprobed && (N = N.unprobed()), D && (N = N.tooltip(D, !n.meta.attrs.title && D === n.meta.attrs["data-overflow-title"])), n.measure && (N = N.measure(n.measure)), ml?.has(n.id) && !(n.children ?? []).some((T) => ml.has(T.id)) && (ml = null, N = N.reveal_in(Zm, Jm)), n.name && N.also_named) for (const T of n.also ?? []) N = N.also_named(T);
  N = ac(N, { ...n.style, ...g.get(n) });
  const J = d.whitespace !== "nowrap" && !d.text_ellipsis;
  p && J && n.style.flex_shrink !== 0 && n.style.min_w === void 0 && Sh(n) && (N = N.min_w(0));
  for (const T of ["hover", "focus", "active"]) n[T] && (N = N[T]((R) => ac(R, n[T])));
  C && (N = N.group(C));
  for (const { group: T, style: R } of n.group_hover ?? []) {
    const { display: K, ...q } = R;
    Object.keys(q).length && (N = N.group_hover(T, (G) => ac(G, q)));
  }
  const I = (n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll") && r.document ? A2(a, r, n.id) : null;
  if (I) {
    const { scroll: T } = I, R = r.document.scrollTarget;
    (R ? (n.children ?? []).filter(Ve).findIndex((G) => Ah(G, R.id)) : -1) >= 0 && (r.document.scrollTarget = null, ml = new Set(Eh(n, R.id).map((G) => G.id)), Zm = T, Jm = r.document.scrollBlock), N = N.track_scroll(T), I.ids = (n.children ?? []).filter(Ve).map((G) => G.id);
    const q = r.document.scrollTo;
    q?.id === n.id && T.set_scroll_top && (r.document.scrollTo = null, T.set_scroll_top(q.top));
  }
  const w = n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll";
  n.style.overflow_x === "scroll" && n.meta.attrs["data-edge-fades"] !== void 0 && (N = N.edge_fades());
  const h = s && !n.pointer_none || n.blocks_pointer;
  if ((w && Li.has(n) || h) && (N = N.on_scroll_wheel((T, R) => R.stop_propagation?.())), w && E.has("scroll") && (N = N.on_scroll_wheel((T, R) => {
    r.dispatch(n.id, "scroll", {}), R.notify();
  })), w || Li.has(n)) for (const T of n.children ?? []) T.kind !== "text" && Li.add(T);
  n.kind === "input" && !n.disabled && (N = N.on_mouse_down("left", (T, R) => {
    T.bounds && r.setBounds(n.id, T.bounds), r.focus(n.id), R.notify();
  }));
  const x = n.kind === "input" ? n : n.meta?.tag === "label" ? Mh(n) : null;
  x && !x.disabled && /^(checkbox|radio)$/.test(x.input_type) && (N = N.on_click((T, R) => {
    R.stop_propagation?.(), r.toggle(x.id), R.notify();
  }));
  const z = ["click", "double_click", "context_menu", "mouse_down", "mouse_up"].some((T) => E.has(T));
  if (z || v) for (const T of n.children ?? []) T.kind !== "text" && Mc.add(T);
  if (z && (N = N.on_mouse_down("left", (T, R) => {
    R.stop_propagation?.(), T.bounds && r.setBounds(n.id, T.bounds);
    const K = { ...Ra(T), button: 0, buttons: 1, detail: T.click_count }, q = Xm(r, n.id, T);
    r.pressed = null, r.dispatch(q, "pointerdown", { ...K, pointerType: "mouse" }), r.dispatch(q, "mousedown", K) && r.pressFocus?.(q), R.notify();
  }), N = N.on_mouse_down("right", (T, R) => {
    R.stop_propagation?.(), T.bounds && r.setBounds(n.id, T.bounds);
    const K = Xm(r, n.id, T);
    r.pressed = null, r.dispatch(K, "contextmenu", { ...Ra(T), button: 2 }), R.notify();
  }), N = N.on_mouse_up("left", (T, R) => {
    R.stop_propagation?.();
    const K = { ...Ra(T), button: 0 };
    r.dispatch(n.id, "pointerup", { ...K, pointerType: "mouse" }), r.dispatch(n.id, "mouseup", K), R.notify();
  }), N = N.on_click((T, R) => {
    r.dispatch(n.id, T.click_count === 2 && E.has("double_click") ? "dblclick" : "click", { detail: T.click_count, button: 0 }), R.notify();
  })), n.blocks_pointer && !z)
    for (const T of ["left", "right"]) N = N.on_mouse_down(T, (R, K) => K.stop_propagation?.());
  else if (v && !z)
    for (const T of ["left", "right"])
      N = N.on_mouse_down(T, (R) => {
        const K = Ra(R);
        (r.pressed?.x !== K.clientX || r.pressed?.y !== K.clientY) && (r.pressed = { id: n.id, x: K.clientX, y: K.clientY });
      });
  if (E.has("drop") || Gi.has(n)) for (const T of n.children ?? []) T.kind !== "text" && Gi.add(T);
  if ((E.has("drop") || z && Gi.has(n)) && (N = N.on_drop((T, R) => {
    r.drop(n.id, T.paths ?? []), R.notify();
  })), E.has("mouse_move") && (N = N.on_mouse_move((T) => {
    r.dispatch(n.id, "pointermove", { ...Ra(T), pointerType: "mouse" });
  })), n.track_hover && Ii.has(n.group) && (N = N.on_hover((T, R) => {
    r.hover(n.id, T), R.notify();
  })), M && (N = N.on_mouse_down_out((T, R) => {
    const K = Ra(T), q = `${K.clientX},${K.clientY}`;
    if (M.at !== q && (M.at = q, M.hits = /* @__PURE__ */ new Set()), M.hits.add(L), M.hits.size < M.count) return;
    M.at = null;
    const G = r.targetAt?.(K.clientX, K.clientY), j = G ? r.dispatchOutside : r.dispatch;
    j(G ?? r.document.body.id, "pointerdown", { ...K, pointerType: "mouse" }), j(G ?? r.document.body.id, "mousedown", K), R.notify();
  })), n.kind === "input" && !/^(checkbox|radio|range|color|file|select)$/.test(n.input_type)) {
    const T = n.value ? String(n.value) : String(n.placeholder ?? "");
    let R = a.div().whitespace_nowrap().overflow_x_hidden();
    const K = Da(d);
    K && (R = R.h(K)), !n.value && f && (R = R.text_color(B2(f)));
    const q = n.input_type === "password" && n.value ? "•".repeat([...T].length) : T;
    if (n.caret) {
      const G = a.div().w(1).flex_none().bg(f ?? "#ffffff").loop("opacity", { from: 1, to: 0, period: 800, easing: "linear" });
      R = R.flex().flex_row(), R = n.value ? R.child(q).child(G) : T ? R.child(G.mr(-1)).child(T) : R.child(G.h(K ?? Math.round((d.text_size ?? 13) * 1.2))), N = N.child(R);
    } else T && (N = N.child(R.child(q)));
    n.field_w && (N = N.child(a.div().w(n.field_w).h(0))), n.input_type !== "textarea" && (N = N.flex().flex_col().justify_center());
  }
  const A = d.whitespace === "nowrap" ? Da(d) : null, H = n.style.display === "flex" && !String(n.style.flex_direction ?? "row").startsWith("col");
  let F = !n.range_name;
  const $ = n.style.display === "flex" && String(n.style.flex_direction ?? "row").startsWith("col") && (n.style.h === void 0 || n.style.h === "auto") && typeof n.style.max_h == "number";
  for (const T of (n.children ?? []).filter(Ve)) {
    const R = T.style?.flex_basis;
    $ && T.style.flex_grow > 0 && (R === 0 || typeof R == "string" && R.endsWith("%")) && g.set(T, { ...g.get(T), flex_basis: "auto" });
    let K = jc(T, a, r, i, !1, c, f, d, H && T.style?.position !== "absolute", g, y);
    const q = !F && (T.kind === "text" || !T.meta), G = T.kind === "text" ? g.get(T)?.h ?? A : null, j = T.kind === "text" ? g.get(T)?.w : void 0;
    if (q || G || j !== void 0) {
      let W = a.div();
      q && (W = W.id(n.range_name)), q && !H && n.style.display === "flex" && (W = W[`self_${D2[d.text_align] ?? "start"}`]().max_w("100%")), G && (W = W.h(G)), j !== void 0 && (W = W.w(j).flex_none().whitespace_nowrap()), K = W.child(K), F ||= q;
    }
    N = N.child(K);
  }
  return N;
}
const D2 = { center: "center", right: "end", end: "end" };
function B2(n) {
  const a = String(n);
  if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(a)) return n;
  const r = a.length === 9 ? Number.parseInt(a.slice(7), 16) : 255;
  return `${a.slice(0, 7)}${Math.round(r / 2).toString(16).padStart(2, "0")}`;
}
const Ch = /^(?:[!-,.-~]+|\S)$/u, Mh = (n) => {
  for (const a of n.children ?? []) {
    if (a.kind === "input" && /^(checkbox|radio)$/.test(a.input_type)) return a;
    const r = a.kind === "text" ? null : Mh(a);
    if (r) return r;
  }
  return null;
}, Ah = (n, a) => n.id === a || (n.children ?? []).some((r) => r.kind !== "text" && Ah(r, a)), jh = (n) => !!n.markup || (n.children ?? []).some((a) => a.kind !== "text" && jh(a));
function Da(n) {
  const a = n.line_height;
  return typeof a == "string" && a.endsWith("px") ? Number.parseFloat(a) : typeof a == "number" && typeof n.text_size == "number" ? a * n.text_size : null;
}
function $2(n, a, r, i, s = 0, c = !1) {
  const f = [n.root, ...n.overlays];
  Ii = /* @__PURE__ */ new Set(), Ac = null;
  for (const k of f) Nh(k, Ii);
  const d = /* @__PURE__ */ new Map();
  i.measure && q2(f, i.measure, d);
  const p = s > 0 ? V2(f, s, d) : /* @__PURE__ */ new Map();
  s > 0 && i.measure && H2(f, s, i.measure, p), G2(f, p), L2(f, p);
  for (const [k, C] of d) p.set(k, { ...p.get(k), ...C });
  const g = a.reuse && a.renderGeneration ? r.retained ??= { built: /* @__PURE__ */ new Map(), overrides: /* @__PURE__ */ new Map(), generation: -1 } : null, y = new Map(p);
  g && n.root && (vn = { from: g.built, generation: g.generation, clean: /* @__PURE__ */ new Set(), next: /* @__PURE__ */ new Map() }, Th(n.root, p, g.overrides, vn.clean));
  let v;
  try {
    v = a.div().relative().size_full().child(jc(n.root, a, r, i, !1, !1, null, {}, !1, p)), g && Object.assign(g, { built: vn?.next ?? /* @__PURE__ */ new Map(), overrides: y, generation: a.renderGeneration() ?? -1 });
  } finally {
    vn = null, ml = null;
  }
  let b = c && n.overlays.length ? a.div().relative().size_full().window_layer() : v;
  for (const k of n.overlays) b = b.child(jc(k, a, r, i, !0, !1, null, {}, !1, p));
  return b === v ? v : v.child(b);
}
function H2(n, a, r, i) {
  (Ai.scale !== a || Ai.measure !== r) && (Ai = { scale: a, measure: r, widths: /* @__PURE__ */ new WeakMap(), fonts: /* @__PURE__ */ new WeakMap(), keys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap() });
  const { widths: s, fonts: c, keys: f, visits: d } = Ai, p = [], g = (N, D) => i.set(N, { ...i.get(N), ...D }), y = (N, D) => {
    p.push(N, D), g(N, D);
  }, v = ["text_size", "font_weight", "font_family", "italic", "whitespace", "text_ellipsis"];
  function b(N, D, Q) {
    if (N.kind === "text") {
      if (!(D.whitespace === "nowrap" || Ch.test(N.text)) || D.text_ellipsis || Q || typeof D.text_size != "number") return NaN;
      const A = r(N.text, { size: D.text_size, weight: D.font_weight ?? 400, family: D.font_family ?? ".SystemUIFont", italic: !!D.italic });
      return Number.isFinite(A) ? A : NaN;
    }
    if (!Ve(N) || N.kind === "input" || N.kind === "engine" || N.markup) return k(N);
    const J = `${D.text_size}|${D.font_weight}|${D.font_family}|${D.italic}|${D.whitespace}|${D.text_ellipsis}|${+Q}`;
    if (f.get(N) === J && s.has(N)) return s.get(N);
    f.set(N, J);
    const I = { ...D };
    for (const S of v) N.style[S] !== void 0 && (I[S] = N.style[S]);
    I.text_ellipsis = !!N.style.text_ellipsis, c.set(N, I);
    const w = N.style, h = (N.children ?? []).filter(rn), x = h.map((S) => b(S, I, Q || !!N.tabular));
    let z = k(N);
    if (!Number.isFinite(z) && w.w === void 0) {
      const S = h.map((H, F) => x[F] + (H.kind === "text" ? 0 : ct(H.style.ml) + ct(H.style.mr)));
      let A;
      h.length ? $e(N) ? A = h.some((H) => H.kind !== "text" && H.style.flex_grow > 0) || w.flex_wrap === "wrap" ? NaN : S.reduce((H, F) => H + F, 0) + ct(w.gap_x) * (h.length - 1) : A = Math.max(...S) : A = 0, z = A + ct(w.pl) + ct(w.pr) + ct(w.border_l) + ct(w.border_r), typeof w.min_w == "number" && (z = Math.max(z, w.min_w)), typeof w.max_w == "number" && (z = Math.min(z, w.max_w));
    }
    return s.set(N, z), z;
  }
  const k = (N) => typeof N.style?.w == "number" ? N.style.w : NaN, C = () => ({ exact: 0, laid: 0 }), E = (N, D) => {
    if (!Number.isFinite(D))
      return Object.assign(N, C()), NaN;
    N.exact += D;
    const Q = Math.round(N.exact * a + 1e-9) / a, J = Q - N.laid;
    return N.laid = Q, J;
  }, M = (N) => $e(N) && N.style.flex_wrap !== "wrap" && (N.style.justify ?? "start") === "start";
  function L(N) {
    if (!N || N.kind === "text" || !Ve(N)) return;
    const D = f.get(N), Q = d.get(N);
    if (Q && D !== void 0 && Q.key === D) {
      for (let w = 0; w < Q.log.length; w += 2)
        p.push(Q.log[w], Q.log[w + 1]), g(Q.log[w], Q.log[w + 1]);
      return;
    }
    const J = p.length, I = (N.children ?? []).filter(rn);
    if (M(N) && I.length > 1) {
      const w = ct(N.style.gap_x), h = C(), x = !(w && I.some((z) => z.kind === "text" || !Number.isFinite(ct(z.style.ml))));
      y(N, { border_l: E(h, ct(N.style.border_l)), pl: E(h, ct(N.style.pl)) }), x && w && y(N, { gap_x: 0 }), I.forEach((z, S) => {
        const A = (S && x ? w : 0) + (z.kind === "text" ? 0 : ct(z.style.ml));
        if (z.kind === "text")
          A && Object.assign(h, C());
        else {
          const T = E(h, A);
          Number.isFinite(T) && y(z, { ml: T });
        }
        const H = z.kind === "text" ? c.get(N) ?? {} : null, F = z.kind === "text" ? b(z, H, !!N.tabular) : s.get(z);
        if ((z.kind === "text" || !(z.style.flex_grow > 0)) && Number.isFinite(F)) {
          const T = { w: E(h, F) };
          z.kind !== "text" && typeof z.style.w != "number" && z.style.min_w === void 0 && (T.whitespace = "nowrap", T.flex_shrink = 0), y(z, T);
        } else Object.assign(h, C());
        if (z.kind !== "text") {
          const T = E(h, ct(z.style.mr));
          Number.isFinite(T) && y(z, { mr: T });
        }
      });
    }
    for (const w of N.children ?? []) w.kind !== "text" && L(w);
    D !== void 0 && d.set(N, { key: D, log: p.slice(J) });
  }
  for (const N of n)
    N && (b(N, {}, !1), L(N));
}
let Ai = { scale: 0, measure: null };
const U2 = /(?<= +)(?=[^ ])|(?<=[\p{L}\p{N}]-)(?=[\p{L}\p{N}])/u;
function q2(n, a, r) {
  const i = ["text_size", "font_weight", "font_family", "italic", "line_height"], s = (y) => typeof y == "number" ? y : 0, c = (y, v) => v && Pi(v) && !$e(v) && y.style.position !== "absolute" && !["start", "center", "end"].includes(y.style.self) && !["start", "center", "end"].includes(v.style.items);
  ji.measure !== a && (ji = { measure: a, walks: /* @__PURE__ */ new WeakMap() });
  const f = [], d = (y, v) => {
    f.push(y, v), r.set(y, { ...r.get(y), ...v });
  }, p = (y, v, b, k) => {
    if (!y || y.kind === "text" || !Ve(y)) return;
    const C = `${b}|${+c(y, v)}|${k.text_size}|${k.font_weight}|${k.font_family}|${k.italic}|${k.line_height}`, E = ji.walks.get(y);
    if (E?.key === C) {
      for (let L = 0; L < E.log.length; L += 2) d(E.log[L], E.log[L + 1]);
      return;
    }
    const M = f.length;
    g(y, v, b, k), ji.walks.set(y, { key: C, log: f.slice(M) });
  }, g = (y, v, b, k) => {
    const C = y.style;
    let E = typeof C.w == "number" ? C.w : C.w === "100%" ? b : c(y, v) ? b - s(C.ml) - s(C.mr) : NaN;
    typeof C.max_w == "number" && (E = Math.min(E, C.max_w));
    const M = E - s(C.pl) - s(C.pr) - s(C.border_l) - s(C.border_r), L = { ...k };
    for (const D of i) C[D] !== void 0 && (L[D] = C[D]);
    const N = y.children ?? [];
    if (y.break_anywhere && Number.isFinite(M) && M > 0 && typeof L.text_size == "number" && N.length && N.every((D) => D.kind === "text")) {
      const D = { size: L.text_size, weight: L.font_weight ?? 400, family: L.font_family ?? ".SystemUIFont", italic: !!L.italic }, Q = (w) => a(w.trimEnd(), D) <= M + 0.01;
      let J = 0;
      for (const w of N) {
        const h = [];
        for (const z of w.text.split(`
`)) {
          let S = "";
          for (const A of z.split(U2)) {
            if (Q(S + A)) {
              S += A;
              continue;
            }
            S && h.push(S.trimEnd()), S = "";
            for (const H of A)
              S && !Q(S + H) && (h.push(S), S = ""), S += H;
          }
          h.push(S.trimEnd());
        }
        const x = h.join(`
`);
        h.every((z) => !z || Q(z)) ? x !== w.text && d(w, { text: x }) : J = NaN, J += h.length;
      }
      const I = Da(L);
      Number.isFinite(J) && I && C.h === void 0 && N.length === 1 && d(y, { h: J * I + s(C.pt) + s(C.pb) + s(C.border_t) + s(C.border_b) });
    }
    for (const D of N) p(D, y, $e(y) ? NaN : M, L);
  };
  for (const y of n) p(y, null, NaN, {});
}
let ji = { measure: null };
function L2(n, a) {
  const r = (i, s) => {
    if (!i || i.kind === "text" || !Ve(i)) return;
    const c = i.style, f = c.position === "absolute" ? c.w === void 0 && (c.left === void 0 || c.right === void 0) : s && typeof c.w != "number";
    if (f && $e(i))
      for (const d of i.children ?? []) {
        const p = d.kind === "text" ? void 0 : d.style.flex_basis;
        d.kind !== "text" && d.style.flex_grow > 0 && (p === 0 || typeof p == "string" && p.endsWith("%")) && a.set(d, { ...a.get(d), flex_basis: "auto" });
      }
    for (const d of i.children ?? []) r(d, f);
  };
  for (const i of n) r(i, !1);
}
function G2(n, a) {
  const r = a.heights ?? /* @__PURE__ */ new Map(), i = (p) => r.get(p), s = (p) => {
    const g = i(p);
    if (Number.isFinite(g)) return g;
    if (p.kind === "text" || !Ve(p)) return 0;
    const y = p.style, v = typeof y.min_h == "number" ? y.min_h : 0, b = (p.children ?? []).filter(rn), k = b.map((M) => s(M) + (M.kind === "text" ? 0 : Math.max(0, ct(M.style.mt) || 0) + Math.max(0, ct(M.style.mb) || 0))), C = b.length ? $e(p) ? Math.max(...k) : k.reduce((M, L) => M + L, 0) + (y.display === "flex" ? (ct(y.gap_y) || 0) * (b.length - 1) : 0) : 0, E = [y.pt, y.pb, y.border_t, y.border_b].reduce((M, L) => M + (ct(L) || 0), 0);
    return Math.max(v, C + E);
  }, c = (p) => !(p.children ?? []).filter(rn).length || $e(p) ? NaN : s({ ...p, style: { ...p.style, h: void 0, max_h: void 0, min_h: void 0 } }), f = (p, g) => {
    const y = p.style;
    if (typeof y.h == "number") return y.h;
    if (typeof y.max_h == "number") return y.max_h;
    if (!g || !Pi(g) || $e(g)) return NaN;
    const v = g.style, b = typeof v.h == "number" ? v.h : typeof v.max_h == "number" ? v.max_h : NaN, k = (g.children ?? []).filter(rn);
    let C = 0;
    for (const M of k) {
      if (M === p) continue;
      const L = i(M);
      if (!Number.isFinite(L)) return NaN;
      C += L + (M.kind === "text" ? 0 : ct(M.style.mt) + ct(M.style.mb));
    }
    const E = v.display === "flex" ? ct(v.gap_y) * Math.max(0, k.length - 1) : 0;
    return b - ct(v.pt) - ct(v.pb) - ct(v.border_t) - ct(v.border_b) - C - E - ct(y.mt) - ct(y.mb);
  }, d = (p, g) => {
    if (!(!p || p.kind === "text" || !Ve(p))) {
      if (p.scrollbar > 0 && p.style.overflow_y === "scroll") {
        const y = c(p), v = f(p, g);
        Number.isFinite(y) && Number.isFinite(v) && y > v + 0.01 && a.set(p, { ...a.get(p), pr: ct(p.style.pr) + p.scrollbar });
      }
      for (const y of p.children ?? []) d(y, p);
    }
  };
  for (const p of n) d(p, null);
}
const Y2 = ["text_size", "line_height", "whitespace", "text_ellipsis"], ct = (n) => n == null ? 0 : typeof n == "number" ? n : NaN, Pi = (n) => n.style.display === "flex" ? n.style.flex_direction === "col" : !0, $e = (n) => n.style.display === "flex" && (n.style.flex_direction ?? "row") === "row", rn = (n) => n.kind === "text" || Ve(n) && n.style.position !== "absolute";
function V2(n, a, r = /* @__PURE__ */ new Map()) {
  const i = [...r.values()].map((h) => h.h ?? "").join(",");
  (Oi.scale !== a || Oi.brokenKey !== i) && (Oi = { ...Oh(a), brokenKey: i });
  const { heights: s, texts: c, textKeys: f, visits: d, places: p } = Oi, g = /* @__PURE__ */ new Map(), y = [], v = (h, x) => {
    const z = g.get(h);
    g.set(h, z ? { ...z, ...x } : x);
  }, b = (h, x) => {
    let z = null;
    for (const S in x)
      Number.isFinite(x[S]) && ((z ??= {})[S] = x[S]);
    z && (y.push(h, z), v(h, z));
  }, k = (h) => {
    for (let x = 0; x < h.length; x += 2)
      y.push(h[x], h[x + 1]), v(h[x], h[x + 1]);
  };
  function C(h, x) {
    if (h.kind === "text") return x.whitespace === "nowrap" || Ch.test(h.text) ? Da(x) ?? NaN : NaN;
    const z = `${x.text_size}|${x.line_height}|${x.whitespace}|${x.text_ellipsis}`;
    if (f.get(h) === z && s.has(h)) return s.get(h);
    let S = x;
    for (const T of Y2) h.style[T] !== void 0 && h.style[T] !== S[T] && (S === x && (S = { ...x }), S[T] = h.style[T]);
    f.set(h, z), c.set(h, S);
    const A = h.style, H = (h.children ?? []).filter(rn), F = H.map((T) => C(T, S));
    let $;
    if (r.get(h)?.h !== void 0) $ = r.get(h).h;
    else if (A.h !== void 0 && A.h !== "auto") $ = ct(A.h);
    else if (h.kind === "engine") $ = NaN;
    else if (h.kind === "input")
      $ = (h.input_type === "textarea" || h.input_type === "select" ? NaN : Da(S) ?? NaN) + ct(A.pt) + ct(A.pb) + ct(A.border_t) + ct(A.border_b), A.min_h !== void 0 && ($ = Math.max($, ct(A.min_h)));
    else {
      const T = H.map((K, q) => (K.kind === "text" ? 0 : ct(K.style.mt) + ct(K.style.mb)) + F[q]);
      let R;
      if ($e(h)) R = A.flex_wrap === "wrap" ? NaN : A.items === "baseline" ? M(H, F, S) : Math.max(0, ...T);
      else if (Pi(h)) {
        const K = H.some((G) => G.kind !== "text" && (G.style.flex_grow > 0 || G.style.flex_basis !== void 0)), q = A.display !== "flex" && H.some((G) => G.kind !== "text" && (ct(G.style.mt) || ct(G.style.mb)));
        R = K || q ? NaN : T.reduce((G, j) => G + j, 0) + (A.display === "flex" ? ct(A.gap_y) * Math.max(0, H.length - 1) : 0);
      } else R = NaN;
      $ = R + ct(A.pt) + ct(A.pb) + ct(A.border_t) + ct(A.border_b), A.min_h !== void 0 && ($ = Math.max($, ct(A.min_h))), A.max_h !== void 0 && ($ = Math.min($, ct(A.max_h)));
    }
    return s.set(h, $), $;
  }
  const E = (h) => (Da(h) - (mr + wp) * h.text_size) / 2 + mr * h.text_size;
  function M(h, x, z) {
    let S = 0, A = 0;
    for (const [H, F] of h.entries()) {
      const $ = F.kind === "text" ? z : c.get(F);
      if (!(F.kind === "text" || (F.children ?? []).filter(rn).every((q) => q.kind === "text")) || !Number.isFinite(x[H]) || typeof $.text_size != "number") return NaN;
      const R = F.kind === "text" ? {} : F.style, K = ct(R.mt) + ct(R.border_t) + ct(R.pt) + E($);
      S = Math.max(S, K), A = Math.max(A, ct(R.mt) + x[H] + ct(R.mb) - K);
    }
    return S + A;
  }
  const L = () => ({ exact: 0, laid: 0 }), N = (h, x) => {
    if (!Number.isFinite(x))
      return Object.assign(h, L()), NaN;
    h.exact += x;
    const z = Math.round(h.exact * a + 1e-9) / a, S = z - h.laid;
    return h.laid = z, S;
  };
  function D(h) {
    if (h.kind === "text" || !Ve(h)) return;
    const x = f.get(h), z = d.get(h);
    if (z && x !== void 0 && z.key === x) return k(z.log);
    const S = y.length;
    for (const A of (h.children ?? []).filter((H) => H.kind !== "text" && Ve(H) && H.style.position === "absolute")) D(A);
    if (Pi(h) && !$e(h)) {
      const A = L();
      b(h, { border_t: N(A, ct(h.style.border_t)), pt: N(A, ct(h.style.pt)) }), Q(h, A);
    } else for (const A of (h.children ?? []).filter(rn)) A.kind !== "text" && D(A);
    x !== void 0 && d.set(h, { key: x, log: y.slice(S) });
  }
  function Q(h, x) {
    const z = (h.children ?? []).filter(rn), S = h.style.display === "flex" ? ct(h.style.gap_y) : 0;
    if (S && z.some((A) => A.kind === "text")) {
      for (const A of z) A.kind !== "text" && D(A);
      return !1;
    }
    return S && b(h, { gap_y: 0 }), z.forEach((A, H) => {
      if (A.kind === "text") {
        const F = C(A, c.get(h) ?? {});
        Number.isFinite(F) ? b(A, { h: N(x, F) }) : Object.assign(x, L());
        return;
      }
      if (b(A, { mt: N(x, (H ? S : 0) + ct(A.style.mt)) }), Number.isFinite(s.get(A))) I(A, x);
      else if (J(A)) {
        const F = A.style;
        b(A, { border_t: N(x, ct(F.border_t)), pt: N(x, ct(F.pt)) }), b(A, { pb: N(x, ct(F.pb)), border_b: N(x, ct(F.border_b)) });
      } else
        D(A), Object.assign(x, L());
      b(A, { mb: N(x, ct(A.style.mb)) });
    }), !0;
  }
  function J(h) {
    const x = h.style, z = (h.children ?? []).filter(rn), S = Da(c.get(h) ?? {});
    return h.kind === "div" && !$e(h) && z.length > 0 && z.every((A) => A.kind === "text") && Number.isInteger(S) && [x.h, x.min_h, x.max_h].every((A) => A === void 0 || A === "auto");
  }
  function I(h, x) {
    const z = `${f.get(h)}|${Math.round((x.exact - x.laid) * 1e6)}`, S = p.get(h);
    if (S && S.key === z) {
      k(S.log), x.exact += S.exact, x.laid += S.laid;
      return;
    }
    const A = y.length, [H, F] = [x.exact, x.laid];
    w(h, x), p.set(h, { key: z, log: y.slice(A), exact: x.exact - H, laid: x.laid - F });
  }
  function w(h, x) {
    const z = h.style;
    for (const $ of (h.children ?? []).filter((T) => T.kind !== "text" && Ve(T) && T.style.position === "absolute")) D($);
    const S = x.laid, A = x.exact;
    b(h, { border_t: N(x, ct(z.border_t)), pt: N(x, ct(z.pt)) });
    const H = z.h !== void 0 && z.h !== "auto" || r.get(h)?.h !== void 0, F = s.get(h) - ct(z.pt) - ct(z.pb) - ct(z.border_t) - ct(z.border_b);
    if (h.kind === "input")
      H || N(x, F);
    else if ($e(h) || H && (z.justify ?? "start") !== "start") {
      for (const $ of (h.children ?? []).filter(rn)) $.kind !== "text" && D($);
      H || N(x, F);
    } else !Q(h, x) && !H && N(x, F);
    if (H) {
      x.exact = A + s.get(h), x.laid = Math.round(x.exact * a + 1e-9) / a, b(h, { h: x.laid - S });
      return;
    }
    b(h, { pb: N(x, ct(z.pb)), border_b: N(x, ct(z.border_b)) }), b(h, { h: x.laid - S });
  }
  for (const h of n)
    C(h, {}), D(h);
  return Object.defineProperty(g, "heights", { value: s }), g;
}
const Oh = (n) => ({ scale: n, heights: /* @__PURE__ */ new WeakMap(), texts: /* @__PURE__ */ new WeakMap(), textKeys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap(), places: /* @__PURE__ */ new WeakMap() });
let Oi = Oh(0);
const F2 = { sidebar: [{ name: "sidebar-root", selector: "aside.sidebar" }, { name: "sidebar-content", selector: "aside.sidebar > div:first-child" }, { name: "host-switcher", selector: '[data-testid="host-switcher"]' }, { name: "host-chip", selector: '[data-testid="host-switcher"] > div' }, { name: "host-badge", selector: ".sidebar__env-badge" }, { name: "host-name", selector: ".sidebar__env-host" }, { name: "host-meta", selector: '[data-testid="host-switcher"] > div > div:first-child > span:nth-child(3)' }, { name: "host-line", selector: ".sidebar__env-cwd" }, { name: "host-caret", selector: '[data-testid="host-switcher"] > span[aria-hidden="true"]' }, { name: "new-session-button", selector: 'button[data-testid^="new-session-"]', key: { self: !0, attr: "data-testid", strip: "new-session-" } }, { name: "new-session-icon", selector: 'button[data-testid^="new-session-"] > svg' }, { name: "new-session-label", selector: 'button[data-testid^="new-session-"]', textRange: !0 }, { name: "new-session-shortcut", selector: 'button[data-testid^="new-session-"] > span' }, { name: "overview", selector: '[data-testid="workspace-overview"]' }, { name: "overview-header", selector: '[data-testid="workspace-overview"] > div:first-child' }, { name: "overview-title", selector: '[data-testid="workspace-overview"] > div:first-child > div:first-child > span:first-child' }, { name: "needs-you-button", selector: '[data-testid="workspace-needs-you"]' }, { name: "organize-button", selector: '[data-testid="workspace-organize"]' }, { name: "organize-icon", selector: '[data-testid="workspace-organize"] > svg' }, { name: "add-project-button", selector: '[data-testid="workspace-add-project"]' }, { name: "add-project-icon", selector: '[data-testid="workspace-add-project"] > svg' }, { name: "add-project-label", selector: '[data-testid="workspace-add-project"]', textRange: !0 }, { name: "project-list", selector: '[data-testid="project-list"]' }, { name: "project", selector: ".workspace-project", key: { self: !0, attr: "data-testid", strip: "workspace-project-" } }, { name: "project-header", selector: ".workspace-project > div:first-child", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-toggle", selector: '[data-testid^="project-toggle-"]', key: { self: !0, attr: "data-testid", strip: "project-toggle-" } }, { name: "project-chevron", selector: '[data-testid^="project-toggle-"] > svg:not([data-testid])', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-folder-icon", selector: '[data-testid="project-folder-icon"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-name", selector: '[data-testid^="project-toggle-"] strong', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-branch", selector: '[data-testid^="project-toggle-"] > span.whitespace-nowrap', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-dirty-mark", selector: '[data-testid^="project-toggle-"] > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-rollup", selector: '[data-testid^="project-rollup-"]', key: { self: !0, attr: "data-testid", strip: "project-rollup-" } }, { name: "project-rollup-badge", selector: '[data-testid^="project-rollup-"] > span', key: { closest: '[data-testid^="project-rollup-"]', attr: "data-testid", strip: "project-rollup-" } }, { name: "project-menu-button", selector: '[data-testid^="workspace-project-menu-"]', key: { self: !0, attr: "data-testid", strip: "workspace-project-menu-" } }, { name: "project-add-button", selector: ".workspace-project > div:first-child .worktree-menu__btn", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-workspaces", selector: ".workspace-project__workspaces", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "workspace", selector: '[data-testid="workspace-tree-root"] [data-testid^="workspace-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-button", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-icon", selector: '[data-testid="workspace-tree-root"] [data-testid="workspace-checkout-icon"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-name", selector: '[data-testid="workspace-tree-root"] strong[title="Double-click to rename"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-branch", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.items-baseline > span', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-dirty-mark", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-pinned-label", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.shrink-0:not([title])', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "hidden-worktrees-button", selector: '[data-testid^="workspace-hidden-"]', key: { self: !0, attr: "data-testid", strip: "workspace-hidden-" } }, { name: "session-row", selector: 'div[class~="group/row"]', key: { find: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-button", selector: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', key: { self: !0, attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark", selector: ".agent-mark", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark-icon", selector: ".agent-mark > span > *", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-title", selector: 'button[data-testid^="workspace-session-"] > span.whitespace-nowrap', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-title", selector: "button[data-session] span.truncate:not([data-testid])", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-detail", selector: '[data-testid="status-row-detail"]', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-state-badge", selector: '[data-testid^="session-state-"]', key: { self: !0, attr: "data-testid", strip: "session-state-" } }, { name: "session-menu-button", selector: '[data-testid^="session-menu-button-"]', key: { self: !0, attr: "data-testid", strip: "session-menu-button-" } }, { name: "session-fold-button", selector: '[data-testid^="session-fold-"]', key: { self: !0, attr: "data-testid", strip: "session-fold-" } }, { name: "session-elbow", selector: '[data-testid^="session-elbow-"]', key: { self: !0, attr: "data-testid", strip: "session-elbow-" } }, { name: "session-rollup", selector: '[data-testid^="session-rollup-"]', key: { self: !0, attr: "data-testid", strip: "session-rollup-" } }, { name: "chats", selector: '[data-testid="workspace-chats"]' }, { name: "chats-header", selector: '[data-testid="workspace-chats"] > div:first-child' }, { name: "chats-toggle", selector: '[data-testid="workspace-chats-collapse"]' }, { name: "chats-label", selector: '[data-testid="workspace-chats-collapse"]', textRange: !0 }, { name: "chats-chevron", selector: '[data-testid="workspace-chats-collapse"] > svg' }, { name: "chats-menu-button", selector: '[data-testid="workspace-chats-menu"]' }, { name: "chats-new-button", selector: '[data-testid="workspace-chats-new"]' }, { name: "chats-new-icon", selector: '[data-testid="workspace-chats-new"] > svg' }, { name: "status-view", selector: '[data-testid="workspace-status-view"]' }, { name: "status-section", selector: '[data-testid^="status-section-"]:not([data-testid^="status-section-title-"])', key: { self: !0, attr: "data-testid", strip: "status-section-" } }, { name: "status-heading", selector: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', key: { self: !0, attr: "data-testid" } }, { name: "status-heading-dot", selector: '[data-testid^="status-section-title-"] > span:first-child, [data-testid="status-no-sessions-title"] > span:first-child', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-label", selector: '[data-testid^="status-section-title-"] > span:nth-child(2), [data-testid="status-no-sessions-title"] > span:nth-child(2)', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-count", selector: '[data-testid^="status-section-title-"] > span[aria-label], [data-testid="status-no-sessions-title"] > span[aria-label]', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-note", selector: '[data-testid^="status-section-title-"] > span.truncate, [data-testid="status-no-sessions-title"] > span.truncate', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-project", selector: 'div[data-testid^="status-project-"]', key: { self: !0, attr: "data-testid", strip: "status-project-" } }, { name: "status-project-header", selector: 'div[data-testid^="status-project-"] > div:first-child', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-icon", selector: 'div[data-testid^="status-project-"] > div:first-child > svg', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-title", selector: '[data-testid="status-project-title"]', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-empty-project", selector: '[data-testid^="status-empty-project-"]', key: { self: !0, attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-icon", selector: '[data-testid^="status-empty-project-"] > button:first-child > svg', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-title", selector: '[data-testid^="status-empty-project-"] > button > span.whitespace-nowrap', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "settings-bar", selector: "aside.sidebar > div:last-child" }, { name: "settings-gear", selector: '[data-testid="settings-gear"]' }, { name: "settings-gear-icon", selector: '[data-testid="settings-gear"] > svg' }], tabs: [{ name: "tab-strip", selector: '[data-testid="tab-bar"]' }, { name: "tab-slot", selector: "[data-tab-entry]", key: { self: !0, attr: "data-tab-entry" } }, { name: "tab-separator", selector: '[data-testid="tab-separator"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab", selector: "button.tab-bar__tab", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon", selector: 'button.tab-bar__tab > span[aria-hidden="true"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon-glyph", selector: 'button.tab-bar__tab > span[aria-hidden="true"] > *', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-label", selector: "button.tab-bar__tab span.truncate", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-dirty", selector: 'button.tab-bar__tab span[aria-label="unsaved changes"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-stack-count", selector: '[data-testid^="tab-stack-count-"]', key: { self: !0, attr: "data-testid", strip: "tab-stack-count-" } }, { name: "tab-close", selector: '[data-tab-entry] > button[aria-label^="Close"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-close-glyph", selector: '[data-tab-entry] > button[aria-label^="Close"] > svg', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-new", selector: '[data-testid="tab-new"]' }, { name: "tab-new-glyph", selector: '[data-testid="tab-new"] > svg' }], status: [{ name: "status-bar", selector: "footer.status-bar" }, { name: "status-location", selector: ".status-bar__location" }, { name: "status-dot", selector: ".status-bar__location > span:first-child" }, { name: "status-host", selector: '[data-testid="status-host"]' }, { name: "status-cwd", selector: ".status-item--cwd" }, { name: "status-branch", selector: ".status-bar__branch" }, { name: "status-branch-icon", selector: ".status-bar__branch > svg" }, { name: "status-branch-name", selector: ".status-bar__branch > span" }, { name: "status-details", selector: ".status-bar__details" }, { name: "zoom-indicator", selector: '[data-testid="zoom-indicator"]' }, { name: "status-detail", selector: ".status-bar__details > span" }, { name: "status-usage", selector: ".status-bar__usage" }, { name: "usage-summary", selector: '[data-testid="usage-summary"]' }, { name: "usage-unavailable", selector: '[data-testid="usage-summary"] > span:only-child' }, { name: "usage-account", selector: '[data-testid="usage-summary"] > span.flex' }, { name: "usage-account-name", selector: '[data-testid="usage-summary"] > span.flex > span:first-child' }, { name: "usage-window", selector: '[data-testid="usage-summary"] > span.flex > span:not(:first-child)' }, { name: "status-connection", selector: '[data-testid="status-connection"]' }, { name: "status-connection-glyph", selector: '[data-testid="status-connection"] > svg' }], navigator: [{ name: "navigator-scrim", selector: "body > div.fixed.inset-0" }, { name: "navigator-panel", selector: '[data-testid="navigator"]' }, { name: "navigator-input", selector: '[data-testid="navigator-input"]' }, { name: "navigator-chips", selector: '[data-testid="navigator"] > div:nth-child(2)' }, { name: "navigator-chip", selector: '[data-testid^="navigator-filter-"]', key: { self: !0, attr: "data-testid", strip: "navigator-filter-" } }, { name: "navigator-list", selector: '[data-testid="navigator"] > div:nth-child(3)' }, { name: "navigator-notice", selector: '[data-testid="navigator"] > div:nth-child(3) > p[role]' }, { name: "navigator-empty", selector: '[data-testid="navigator"] div.text-center' }, { name: "navigator-command", selector: '[data-testid^="navigator-command-"]', key: { self: !0, attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-title", selector: '[data-testid^="navigator-command-"] > span:first-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-detail", selector: '[data-testid^="navigator-command-"] > span:last-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-row", selector: '[data-testid^="navigator-row-"]', key: { self: !0, attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-dot", selector: '[data-testid^="navigator-row-"] > :first-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-title", selector: '[data-testid^="navigator-row-"] > span:nth-child(2)', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-detail", selector: '[data-testid^="navigator-row-"] > span:last-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-note", selector: '[data-testid="navigator"] > p:last-child' }], "pane-menu": [{ name: "pane-menu", selector: '[data-testid="pane-context-menu"]' }, { name: "pane-menu-item", selector: '[data-testid="pane-context-menu"] > button', key: { self: !0, attr: "data-testid", strip: "pane-menu-" } }, { name: "pane-menu-divider", selector: '[data-testid="pane-context-menu"] > div.h-px' }, { name: "pane-menu-rename-row", selector: '[data-testid="pane-context-menu"] > div.flex' }, { name: "pane-menu-rename-input", selector: '[data-testid="pane-menu-rename-input"]' }, { name: "pane-menu-rename-confirm", selector: '[data-testid="pane-menu-rename-confirm"]' }], confirm: [{ name: "confirm-scrim", selector: "body > div.fixed.inset-0" }, { name: "confirm-panel", selector: '[data-testid="confirm-dialog"]' }, { name: "confirm-message", selector: ".confirm-dialog__message" }, { name: "confirm-extra", selector: '[data-testid="confirm-dialog"] > :not(.confirm-dialog__message):not(div.flex)' }, { name: "confirm-buttons", selector: '[data-testid="confirm-dialog"] > div.flex' }, { name: "close-guard-stop-sub-sessions", selector: '[data-testid="close-guard-stop-sub-sessions"]' }, { name: "confirm-cancel", selector: '[data-testid="confirm-cancel"]' }, { name: "confirm-accept", selector: '[data-testid="confirm-accept"]' }], dialog: [{ name: "dialog-scrim", selector: "body > div.fixed.inset-0" }, { name: "dialog-panel", selector: '[data-testid="file-name-dialog"]' }, { name: "dialog-title", selector: '[data-testid="file-name-dialog"] > h2' }, { name: "dialog-input", selector: '[data-testid="file-name-input"]' }, { name: "dialog-hint", selector: '[data-testid="file-name-dialog"] > p:not([role])' }, { name: "dialog-error", selector: '[data-testid="file-name-dialog"] > p[role="alert"]' }, { name: "dialog-buttons", selector: '[data-testid="file-name-dialog"] > div.flex' }, { name: "dialog-cancel", selector: '[data-testid="file-name-dialog"] > div.flex > button:first-child' }, { name: "dialog-confirm", selector: '[data-testid="file-name-confirm"]' }], toast: [{ name: "toast-stack", selector: '[data-testid="toast"]' }, { name: "toast-card", selector: '[data-testid="toast"] .animate-toast-in' }, { name: "toast-open", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"])' }, { name: "toast-mark", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > :first-child' }, { name: "toast-heading", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:first-child' }, { name: "toast-detail", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:nth-child(2)' }, { name: "toast-dismiss", selector: '[data-testid^="toast-dismiss-"]' }, { name: "toast-dismiss-glyph", selector: '[data-testid^="toast-dismiss-"] > svg' }], "pane-header": [{ name: "pane-header", selector: '[data-testid^="pane-header-"]', key: { self: !0, attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid])', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon-glyph", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid]) > *', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-name", selector: '[data-testid^="pane-header-"] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state", selector: '[data-testid^="pane-header-"] > span.flex[title]', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-dot", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.rounded-full', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-word", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-controls", selector: '[data-testid^="tile-controls-"]', key: { self: !0, attr: "data-testid", strip: "tile-controls-" } }, { name: "pane-expand", selector: '[data-testid^="tile-expand-"]', key: { self: !0, attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-expand-glyph", selector: '[data-testid^="tile-expand-"] > svg', key: { closest: '[data-testid^="tile-expand-"]', attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-close", selector: '[data-testid^="tile-close-"]', key: { self: !0, attr: "data-testid", strip: "tile-close-" } }, { name: "pane-close-glyph", selector: '[data-testid^="tile-close-"] > svg', key: { closest: '[data-testid^="tile-close-"]', attr: "data-testid", strip: "tile-close-" } }, { name: "pane-corner", selector: "div.pointer-events-auto.absolute" }], "new-session": [{ name: "launcher", selector: ".new-session-popover" }, { name: "launcher-filter", selector: '[data-testid="new-tab-filter"]' }, { name: "launcher-list", selector: "#new-tab-launcher-list" }, { name: "launcher-option", selector: '[role="option"]', key: { self: !0, attr: "data-testid" } }, { name: "launcher-option-icon", selector: '[role="option"] > :first-child:not(span.flex-1):not(kbd)', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-label", selector: '[role="option"] > span.flex-1', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-key", selector: '[role="option"] > kbd', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-note", selector: ".new-session-popover p[role]" }, { name: "agent-select", selector: '[data-testid="new-session-popover-agent"]' }, { name: "agent-manage", selector: ".new-session-popover > div:first-child > button:not([data-testid])" }, { name: "project-option", selector: '[data-testid^="project-option-"]', key: { self: !0, attr: "data-testid", strip: "project-option-" } }, { name: "project-option-name", selector: '[data-testid^="project-option-"]', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" }, textRange: !0 }, { name: "project-option-path", selector: '[data-testid^="project-option-"] > span', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" } }], "tab-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }, { name: "tab-menu-rename-form", selector: '[data-testid="tab-split-menu"] > form' }, { name: "tab-menu-rename-input", selector: '[data-testid="tab-menu-rename-input"]' }, { name: "tab-menu-rename-save", selector: '[data-testid="tab-split-menu"] > form > button' }], select: [{ name: "select-field", selector: '[data-testid="select-demo"]' }, { name: "select-field-label", selector: '[data-testid="select-demo"] > span.truncate' }, { name: "select-chevron", selector: '[data-testid="select-demo"] > svg' }, { name: "select-list", selector: '[role="listbox"]' }, { name: "select-option", selector: '[role="listbox"] > [role="option"]', key: { self: !0, attr: "data-value" } }, { name: "select-option-label", selector: '[role="listbox"] > [role="option"] > span.truncate', key: { closest: '[role="option"]', attr: "data-value" } }, { name: "select-option-check", selector: '[role="listbox"] > [role="option"] > span[aria-hidden]', key: { closest: '[role="option"]', attr: "data-value" } }], "keybind-help": [{ name: "keybind-help-scrim", selector: "body > div.fixed.inset-0" }, { name: "keybind-help-panel", selector: '[data-testid="keybind-help"]' }, { name: "keybind-help-header", selector: '[data-testid="keybind-help"] > div:first-child' }, { name: "keybind-help-title", selector: '[data-testid="keybind-help"] h2' }, { name: "keybind-help-close", selector: '[aria-label="Close keybind help"]' }, { name: "keybind-help-close-glyph", selector: '[aria-label="Close keybind help"] > svg' }, { name: "keybind-help-search", selector: '[data-testid="keybind-help-search"]' }, { name: "keybind-help-list", selector: '[data-testid="keybind-help"] > div:last-child' }, { name: "keybind-help-empty", selector: '[data-testid="keybind-help"] div.text-center' }, { name: "keybind-help-group", selector: '[data-testid="keybind-help"] section' }, { name: "keybind-help-group-title", selector: '[data-testid="keybind-help"] section > h3' }, { name: "keybind-help-row", selector: '[data-testid="keybind-help"] li' }, { name: "keybind-help-keys", selector: '[data-testid="keybind-help"] li > kbd' }, { name: "keybind-help-description", selector: '[data-testid="keybind-help"] li > span' }], launcher: [{ name: "launcher-scrim", selector: "body > div.fixed.inset-0" }, { name: "launcher-panel", selector: '[data-testid="new-session-dialog"]' }, { name: "launcher-title", selector: '[data-testid="new-session-dialog"] > p' }, { name: "launcher-filter", selector: '[data-testid="new-session-filter"]' }, { name: "launcher-list", selector: "#new-session-list" }, { name: "launcher-row", selector: '[data-testid^="new-session-row-"]', key: { self: !0, attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-icon", selector: '[data-testid^="new-session-row-"] > :first-child:not(span):not(kbd)', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-label", selector: '[data-testid^="new-session-row-"] > span.shrink-0', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-detail", selector: '[data-testid^="new-session-row-"] > span.ml-auto', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-key", selector: '[data-testid^="new-session-row-"] > kbd', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-note", selector: "#new-session-list > p" }], "session-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }], "tab-drag": [{ name: "tab-drag-layer", selector: '[data-testid="tab-drag-layer"]' }, { name: "tab-drag-pane", selector: '[data-testid="tab-drag-layer"] > div.bg-surface-1\\/30' }, { name: "tab-drop-zone", selector: '[data-testid="tab-drop-zone"]', key: { self: !0, attr: "data-zone" } }, { name: "tab-drop-label", selector: '[data-testid="tab-drop-zone"] > span' }, { name: "tab-drag-ghost", selector: '[data-testid="tab-drag-ghost"]' }], start: [{ name: "start-panel", selector: '[data-testid="no-session-panel"], [data-testid="cli-start-panel"]' }, { name: "start-column", selector: '[data-testid$="-panel"] > div' }, { name: "start-logo", selector: '[data-testid="no-session-panel"] img' }, { name: "start-name", selector: '[data-testid$="-panel"] h1, [data-testid="no-session-panel"] h1, [data-testid="no-session-panel"] h2' }, { name: "start-hint", selector: '[data-testid$="-panel"] p' }, { name: "start-target", selector: '[data-testid="workspace-start-target"], [data-testid="cli-start-target"]' }, { name: "start-action", selector: '[data-testid="home-add-project"], [data-testid="no-session-create"], [data-testid^="workspace-start-"]:not([data-testid="workspace-start-target"]), [data-testid^="cli-start-agent-"]', key: { self: !0, attr: "data-testid" } }, { name: "start-status", selector: '[role="status"], [role="alert"]' }, { name: "start-status-action", selector: '[role="status"] > button, [role="alert"] > button' }, { name: "start-link", selector: '[data-testid$="-panel"] button.text-subtext-0' }, { name: "start-shortcut-row", selector: '[data-testid="no-session-panel"] dl > div' }, { name: "start-shortcut-label", selector: '[data-testid="no-session-panel"] dl dt' }, { name: "start-shortcut-key", selector: '[data-testid="no-session-panel"] dl kbd' }], "folder-browser": [{ name: "folder-browser", selector: '[data-testid="dir-browser"]' }, { name: "folder-browser-mode-toggle", selector: '[data-testid="dir-browser-mode-toggle"]' }, { name: "folder-browser-up", selector: '[data-testid="dir-browser-up"]' }, { name: "folder-browser-crumbs", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1' }, { name: "folder-browser-crumb", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1 button' }, { name: "folder-browser-filter", selector: '[data-testid="dir-browser-filter"]' }, { name: "folder-browser-list", selector: '[data-testid="dir-browser"] div.overflow-y-auto' }, { name: "folder-browser-entry", selector: '[data-testid^="dir-browser-entry-"]', key: { self: !0, attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-entry-name", selector: '[data-testid^="dir-browser-entry-"] > span:first-child', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-git", selector: '[data-testid^="dir-browser-entry-"] > span:last-child:not(:first-child)', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-note", selector: '[data-testid="dir-browser"] div.overflow-y-auto > div' }, { name: "folder-browser-use", selector: '[data-testid="dir-browser-use"]' }, { name: "folder-browser-path-input", selector: '[data-testid="project-path-input"]' }], instructions: [{ name: "instructions-scrim", selector: "body > div.fixed.inset-0" }, { name: "instructions-panel", selector: '[data-testid="instructions-dialog"]' }, { name: "instructions-title", selector: '[data-testid="instructions-dialog"] > h2' }, { name: "instructions-intro", selector: '[data-testid="instructions-dialog"] > p' }, { name: "instructions-label", selector: '[data-testid="instructions-dialog"] > label > span:first-child' }, { name: "instructions-count", selector: '[data-testid="instructions-count"]' }, { name: "instructions-text", selector: '[data-testid="instructions-text"]' }, { name: "instructions-folders", selector: '[data-testid="instructions-folders"]' }, { name: "instructions-error", selector: '[data-testid="instructions-error"]' }, { name: "instructions-cancel", selector: '[data-testid="instructions-dialog"] > div.flex.justify-end > button:first-child' }, { name: "instructions-save", selector: '[data-testid="instructions-save"]' }], memory: [{ name: "memory-scrim", selector: "body > div.fixed.inset-0", key: { self: !0, attr: "data-testid" } }, { name: "memory-panel", selector: '[data-testid="memory-dialog"]' }, { name: "memory-title", selector: '[data-testid="memory-dialog"] > h2' }, { name: "memory-intro", selector: '[data-testid="memory-dialog"] > p' }, { name: "memory-caps", selector: '[data-testid="memory-caps"]' }, { name: "memory-new", selector: '[data-testid="memory-new"]' }, { name: "memory-enabled", selector: '[data-testid="memory-enabled"]' }, { name: "memory-enabled-label", selector: '[data-testid="memory-dialog"] > label.flex > span' }, { name: "memory-note", selector: '[data-testid="memory-dialog"] > span.text-subtext-0' }, { name: "memory-row", selector: '[data-testid^="memory-row-"]', key: { self: !0, attr: "data-testid", strip: "memory-row-" } }, { name: "memory-open", selector: '[data-testid^="memory-open-"]', key: { self: !0, attr: "data-testid", strip: "memory-open-" } }, { name: "memory-file-title", selector: '[data-testid^="memory-row-"] button > span:first-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-summary", selector: '[data-testid^="memory-row-"] button > span.truncate', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-meta", selector: '[data-testid^="memory-row-"] button > span:last-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-delete", selector: '[data-testid^="memory-delete-"]', key: { self: !0, attr: "data-testid", strip: "memory-delete-" } }, { name: "memory-error", selector: '[data-testid="memory-error"]' }, { name: "memory-close", selector: '[data-testid="memory-dialog"] > div.flex.justify-end > button' }, { name: "memory-file-name", selector: '[data-testid="memory-file-name"]' }, { name: "memory-name", selector: '[data-testid="memory-name"]' }, { name: "memory-count", selector: '[data-testid="memory-count"]' }, { name: "memory-text", selector: '[data-testid="memory-text"]' }, { name: "memory-conflict", selector: '[data-testid="memory-conflict"]' }, { name: "memory-reload", selector: '[data-testid="memory-reload"]' }, { name: "memory-back", selector: '[data-testid="memory-back"]' }, { name: "memory-save", selector: '[data-testid="memory-save"]' }, { name: "memory-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "memory-confirm-message", selector: ".confirm-dialog__message" }], worktree: [{ name: "worktree-plus", selector: '[data-testid^="worktree-menu-"]' }, { name: "worktree-popover", selector: '[role="dialog"][aria-label="Git worktrees"]' }, { name: "worktree-heading", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:first-child' }, { name: "worktree-project", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:last-child' }, { name: "worktree-list", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto' }, { name: "worktree-note", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto > div:not(.worktree-menu__entry)' }, { name: "worktree-entry", selector: '[data-testid^="worktree-entry-"]', key: { self: !0, attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-branch", selector: ".worktree-menu__entry-branch", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-badge", selector: '[data-testid^="worktree-entry-"] .worktree-menu__entry-branch > span', key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-path", selector: ".worktree-menu__entry-path", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-open", selector: '[data-testid^="worktree-open-"]', key: { self: !0, attr: "data-testid", strip: "worktree-open-" } }, { name: "worktree-remove", selector: '[data-testid^="worktree-remove-"]', key: { self: !0, attr: "data-testid", strip: "worktree-remove-" } }, { name: "worktree-error", selector: '[data-testid="worktree-error"]' }, { name: "worktree-new", selector: '[data-testid="worktree-new"]' }, { name: "worktree-name-input", selector: '[data-testid="worktree-name-input"]' }, { name: "worktree-start-input", selector: '[data-testid="worktree-start-input"]' }, { name: "worktree-branch-input", selector: '[data-testid="worktree-branch-input"]' }, { name: "worktree-parent-select", selector: '[data-testid="worktree-parent-select"]' }, { name: "worktree-new-branch", selector: '[data-testid="worktree-new-branch"]' }, { name: "worktree-path-input", selector: '[data-testid="worktree-path-input"]' }, { name: "worktree-agent-select", selector: '[data-testid="worktree-agent-select"]' }, { name: "worktree-create-cancel", selector: '[data-testid="worktree-create-cancel"]' }, { name: "worktree-create-submit", selector: '[data-testid="worktree-create-submit"]' }, { name: "worktree-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "worktree-confirm-message", selector: ".confirm-dialog__message" }, { name: "worktree-confirm-accept", selector: '[data-testid="confirm-accept"]' }, { name: "worktree-confirm-cancel", selector: '[data-testid="confirm-cancel"]' }], "terminal-search": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "term-search", selector: '[data-testid="term-search"]' }, { name: "term-search-input", selector: '[data-testid="term-search-input"]' }, { name: "term-search-button", selector: '[data-testid="term-search"] > button', key: { self: !0, attr: "title" } }], "agent-control": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "agent-control-chip", selector: '[data-testid="agent-control-chip"]' }, { name: "agent-control-label", selector: '[data-testid="agent-control-chip"] > span' }, { name: "agent-control-button", selector: '[data-testid="agent-control-chip"] > button' }, { name: "agent-control-error", selector: ".terminal__cli-error" }, { name: "agent-control-ended", selector: ".terminal__exited", key: { self: !0, attr: "data-testid" } }, { name: "agent-control-ended-text", selector: ".terminal__exited-text" }, { name: "agent-control-ended-button", selector: ".terminal__exited-actions > button", key: { self: !0, attr: "data-testid" } }], "phone-size": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "phone-size-notice", selector: '[data-testid="phone-size-notice"]' }, { name: "phone-size-chip", selector: '[data-testid="phone-size-chip"]' }, { name: "phone-size-heading", selector: '[data-testid="phone-size-notice"] span.font-semibold' }, { name: "phone-size-text", selector: '[data-testid="phone-size-notice"] span:not(.font-semibold)' }, { name: "phone-size-fold", selector: '[aria-label="Keep phone size and hide this"]' }, { name: "phone-size-button", selector: '[data-testid="phone-size-notice"] div.flex.flex-wrap > button, [data-testid="phone-size-chip"] > button' }], window: [{ name: "sidebar-card", selector: '[data-testid="sidebar-card"]' }, { name: "main-card", selector: '[data-testid="main-card"]' }, { name: "tools-card", selector: '[data-testid="tools-card"]' }, { name: "sidebar-toggle", selector: '[data-testid="sidebar-collapse-toggle"]' }, { name: "drawer-toggle", selector: '[data-testid="workspace-tools-toggle"]' }, { name: "resize-sidebar", selector: '[data-testid="resize-sidebar"]' }, { name: "resize-tools", selector: '[data-testid="resize-tools"]' }, { name: "tools-tab", selector: 'nav[aria-label="Files, Git and Browser"] > button' }, { name: "status-bar", selector: "footer.status-bar" }], settings: [{ name: "settings-modal", selector: '[data-testid="settings-modal"]' }, { name: "settings-nav-card", selector: '[data-testid="settings-modal"] > nav' }, { name: "settings-close", selector: '[data-testid="settings-close"]' }, { name: "settings-nav", selector: 'nav [data-testid^="settings-nav-"]', key: { self: !0, attr: "data-testid", strip: "settings-nav-" } }, { name: "settings-main-card", selector: '[data-testid="settings-modal"] > main' }, { name: "settings-search", selector: '[data-testid="settings-search"]' }, { name: "settings-title", selector: '[data-testid="settings-modal"] > main h1' }, { name: "settings-body", selector: '[data-testid="settings-modal"] .settings-modal__body' }, { name: "settings-group-title", selector: '[data-testid="settings-modal"] > main h3' }, { name: "settings-group-card", selector: '[data-testid="settings-modal"] > main section > div.rounded-ui' }, { name: "settings-row", selector: '[data-testid="settings-modal"] [data-setting-row]' }, { name: "settings-row-title", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:first-child' }, { name: "settings-row-description", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:nth-child(2)' }, { name: "settings-result-title", selector: '[data-testid^="settings-result-"] > h2' }], files: [{ name: "files-explorer", selector: '[data-testid="workspace-files-view"]' }, { name: "files-tree", selector: '[data-testid="workspace-file-tree-scroll"]' }, { name: "files-refresh", selector: '[aria-label="Refresh file tree"]' }, { name: "files-entry", selector: '[data-testid^="workspace-file-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-icon", selector: '[data-testid^="workspace-file-entry-"] > svg[data-file-icon]', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-name", selector: '[data-testid^="workspace-file-entry-"] > span.flex-1', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-pane", selector: '[data-testid="workspace-file-pane"]' }, { name: "files-file-title", selector: ".workspace-files__file-title > span:first-child" }, { name: "files-dirty", selector: '.workspace-files__file-title > span[title="Unsaved changes"]' }, { name: "files-save", selector: ".workspace-files__save" }, { name: "files-markdown-view", selector: '[aria-label="Markdown view"]' }, { name: "files-markdown-preview-button", selector: '[aria-label="Markdown view"] > button:last-child' }, { name: "files-markdown-preview", selector: '[data-testid="workspace-markdown-preview"]' }, { name: "files-conflict", selector: '[data-testid="workspace-file-conflict"]' }, { name: "files-conflict-title", selector: '[data-testid="workspace-file-conflict"] > strong' }, { name: "files-conflict-action", selector: '[data-testid="workspace-file-conflict"] button' }, { name: "files-editor", selector: '[data-testid="workspace-file-editor-area"]' }, { name: "editor-text", selector: '[data-testid="workspace-file-editor-area"] .cm-scroller' }, { name: "files-asset", selector: '[data-testid="workspace-file-asset"]' }, { name: "files-asset-header", selector: '[data-testid="workspace-file-asset"] > header' }, { name: "files-asset-title", selector: '[data-testid="workspace-file-asset"] > header > strong' }, { name: "files-image-viewer", selector: '[data-testid="workspace-image-viewer"]' }, { name: "files-image-toolbar", selector: '[data-testid="workspace-image-viewer"] > [role="toolbar"]' }, { name: "files-image-status", selector: '[data-testid="workspace-image-info"]' }], review: [{ name: "review-root", selector: '[data-testid="workspace-git-review"]' }, { name: "git-refresh", selector: '[data-testid="git-refresh"]' }, { name: "git-header", selector: '[data-testid="git-header"]' }, { name: "git-status-pill", selector: '[data-testid="git-status-pill"]' }, { name: "git-open-tab", selector: '[data-testid="git-open-tab"]' }, { name: "git-toolbar", selector: '[data-testid="git-toolbar"]' }, { name: "git-diff-target", selector: '[data-testid="git-diff-target"]' }, { name: "git-turn-session", selector: '[data-testid="git-turn-session"]' }, { name: "git-status", selector: '[data-testid="git-status"]' }, { name: "git-change", selector: '[data-testid^="git-change-"]', key: { self: !0, attr: "data-testid", strip: "git-change-" } }, { name: "git-dir", selector: '[data-testid^="git-dir-"]', key: { self: !0, attr: "data-testid", strip: "git-dir-" } }, { name: "git-rail-toggle", selector: '[data-testid="git-rail-toggle"]' }, { name: "git-changes", selector: '[role="tree"][aria-label="Changed paths"]' }, { name: "git-diff", selector: '[data-testid="git-diff"]' }, { name: "git-diff-empty", selector: '[data-testid="git-diff-empty"]' }, { name: "git-file-header", selector: '[data-testid="git-diff"] article > header' }, { name: "git-hunk-header", selector: '[data-testid="git-diff"] section > div:first-child' }, { name: "git-diff-line", selector: '[data-testid="git-diff-line"]' }, { name: "git-line-comments", selector: '[data-testid="git-line-comments"]' }, { name: "git-comment-composer", selector: '[data-testid="git-comment-composer"]' }], chat: [{ name: "chat-root", selector: '[data-testid="native-cli-chat"]' }, { name: "chat-list", selector: ".chat__list" }, { name: "chat-empty", selector: ".chat__list > div > p" }, { name: "chat-user", selector: ".message--user" }, { name: "chat-assistant", selector: ".message--assistant" }, { name: "chat-markdown", selector: '[data-testid="chat-markdown"]' }, { name: "chat-run", selector: '[data-testid="native-cli-run"]' }, { name: "chat-run-summary", selector: '[data-testid="native-cli-run"] > summary' }, { name: "chat-run-label", selector: '[data-testid="native-cli-run"] > summary', textRange: !0 }, { name: "chat-run-step", selector: '[data-testid="native-cli-run"] [data-native-step]' }, { name: "chat-diff-card", selector: '[data-testid="native-cli-diff-card"]' }, { name: "chat-diff-toggle", selector: '[data-testid="native-cli-diff-card"] button[aria-expanded]' }, { name: "chat-diff-rows", selector: '[data-testid="native-cli-diff-rows"]' }, { name: "chat-diff-row", selector: '[data-testid="native-cli-diff-rows"] > div' }, { name: "chat-turn-rollup", selector: '[data-testid="native-cli-turn-rollup"]' }, { name: "chat-changed-files", selector: '[data-testid="native-cli-changed-files"]' }, { name: "chat-changed-file", selector: '[data-testid="native-cli-changed-files"] summary' }, { name: "chat-now", selector: '[data-testid="native-cli-now"]' }, { name: "chat-working", selector: '[data-testid="native-cli-working"]' }, { name: "chat-request", selector: '[data-testid="native-cli-request"]' }, { name: "chat-request-detail", selector: '[data-testid="native-cli-request-detail"]' }, { name: "chat-request-option", selector: '[data-testid^="native-cli-request-option-"]', key: { self: !0, attr: "data-testid", strip: "native-cli-request-option-" } }, { name: "chat-outbox", selector: "[data-native-outbox]" }, { name: "chat-sender-card", selector: '[data-testid="native-cli-sender-card"]' }, { name: "chat-sender-title", selector: '[data-testid="native-cli-sender-title"]' }, { name: "chat-sender-preview", selector: '[data-testid="native-cli-sender-preview"]' }, { name: "chat-sender-body", selector: '[data-testid="native-cli-sender-body"]' }, { name: "chat-rail", selector: '[data-testid="native-cli-rail"]' }, { name: "chat-rail-tick", selector: '[data-testid="native-cli-rail"] > button' }, { name: "chat-find", selector: '[data-testid="native-cli-find"]' }, { name: "chat-find-field", selector: '[aria-label="Find in chat"]' }, { name: "chat-find-count", selector: '[data-testid="native-cli-find-count"]' }, { name: "chat-chips", selector: '[data-testid="native-cli-chips"]' }, { name: "chat-tasks", selector: '[data-testid="native-cli-tasks"]' }, { name: "chat-tasks-chip", selector: '[data-testid="native-cli-tasks-chip"]' }, { name: "chat-decisions-chip", selector: '[data-testid="native-cli-decisions-chip"]' }, { name: "chat-control-bar", selector: '[data-testid="native-cli-control-bar"]' }, { name: "chat-composer-box", selector: ".chat__input" }, { name: "chat-composer", selector: '[data-testid="native-cli-composer"]' }, { name: "chat-add", selector: '[data-testid="native-cli-add"]' }, { name: "chat-folder", selector: '[data-testid="native-cli-folder"]' }, { name: "chat-mode", selector: '[data-testid="native-cli-permission-mode"]' }, { name: "chat-model", selector: ".native-cli-chat__model" }, { name: "chat-context", selector: '[data-testid="native-cli-context"]' }, { name: "chat-send", selector: '.chat__input button[type="submit"]' }, { name: "chat-menu", selector: '[data-testid="native-cli-menu"]' }, { name: "chat-menu-option", selector: '[data-testid="native-cli-menu"] > [role="option"]' }] };
export {
  F2 as NAMED_ELEMENTS,
  xb as React,
  nv as SCHEMA,
  W2 as SCROLL_AREAS,
  J2 as STYLE_KEYS,
  $2 as describeToGpui,
  K2 as jsxRuntime,
  Q2 as mount,
  X2 as reactDom,
  Z2 as sdk
};
