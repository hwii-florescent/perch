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
import Reconciler from "react-reconciler";
import { unstable_recoverFromCut } from "scheduler";
import { ConcurrentRoot, DefaultEventPriority, DiscreteEventPriority, NoEventPriority } from "react-reconciler/constants";
import { createElement } from "react";
import { HostElement, HostText, focusable, fromMarkup, installGlobals, isTextField, radioForm, readStatesWith, submits, tabbables } from "./dom.mjs";
import { describe, documentEvents } from "./describe.mjs";
import { styleSheet } from "./sheet.mjs";

// A state change restyles what lies below the element only when the app's rules may read that state on it.
readStatesWith((element, states) => styleSheet().readsStateAbove(element, states));

let currentPriority = NoEventPriority;

/** Whether new props can change what is described: a re-render passes new handler functions every time, which
 * dispatch reads live, so only a value, a `style` entry or a handler appearing or going counts. */
function styleRelevantChange(before, after) {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of keys) {
    if (key === "children") continue;
    const a = before[key], b = after[key];
    if (a === b || (typeof a === "function" && typeof b === "function")) continue;
    if (key === "style" && a && b && typeof a === "object" && typeof b === "object") {
      const styleKeys = new Set([...Object.keys(a), ...Object.keys(b)]);
      if ([...styleKeys].every((k) => a[k] === b[k])) continue;
    }
    return true;
  }
  return false;
}

/** `element` holding the nodes its `dangerouslySetInnerHTML` copies, when that is the shim's own markup (an element's
 * `outerHTML`, `dom.mjs`); other HTML is not drawn. */
function withMarkup(element, props) {
  for (const node of fromMarkup(props.dangerouslySetInnerHTML?.__html, element.ownerDocument) ?? []) element.appendChild(node);
  return element;
}

const hostConfig = {
  rendererPackageName: "perch-native",
  rendererVersion: "1.0.0",
  supportsMutation: true,
  supportsPersistence: false,
  supportsHydration: false,
  supportsMicrotasks: true,
  supportsResources: false,
  supportsSingletons: false,
  supportsTestSelectors: false,
  isPrimaryRenderer: true,
  noTimeout: -1,
  NotPendingTransition: null,
  HostTransitionContext: null,
  scheduleTimeout: (fn, ms) => setTimeout(fn, ms),
  cancelTimeout: (id) => clearTimeout(id),
  scheduleMicrotask: (fn) => queueMicrotask(fn),

  // React works on one root at a time, whichever screen's call it runs in: the host runs it as that root's screen.
  getRootHostContext: (container) => { container.ownerDocument?.perch?.enter?.(); return null; },
  getChildHostContext: (parent) => parent,
  getPublicInstance: (instance) => instance,
  prepareForCommit: (container) => { container.ownerDocument?.perch?.enter?.(); return null; },
  resetAfterCommit: (container) => container.ownerDocument?.afterCommit?.(),
  preparePortalMount: () => {},
  createInstance: (type, props, root) => withMarkup(new HostElement(type, props, root.ownerDocument), props),
  createTextInstance: (text, root) => new HostText(text),
  appendInitialChild: (parent, child) => { parent.appendChild(child); },
  // `autoFocus` focuses the element once it is in the tree, as React DOM does.
  finalizeInitialChildren: (instance, type, props) => !!props.autoFocus,
  shouldSetTextContent: () => false,
  appendChild: (parent, child) => { parent.appendChild(child); },
  appendChildToContainer: (container, child) => { container.appendChild(child); },
  insertBefore: (parent, child, before) => { parent.insertBefore(child, before); },
  insertInContainerBefore: (container, child, before) => { container.insertBefore(child, before); },
  removeChild: (parent, child) => { parent.removeChild(child); },
  removeChildFromContainer: (container, child) => { container.removeChild(child); },
  clearContainer: (container) => { for (const child of [...container.childNodes]) container.removeChild(child); },
  commitUpdate: (instance, type, oldProps, newProps) => {
    instance.props = newProps;
    // A property the source sets again replaces what was written to `element.style`, as React DOM's write does.
    if (instance.inline) for (const key of Object.keys(instance.inline)) if (oldProps.style?.[key] !== newProps.style?.[key]) delete instance.inline[key];
    if (oldProps.dangerouslySetInnerHTML?.__html !== newProps.dangerouslySetInnerHTML?.__html) {
      for (const child of [...instance.childNodes]) instance.removeChild(child);
      withMarkup(instance, newProps);
    }
    // A `<details>` whose `open` prop changed shows that, as React DOM writes the attribute again.
    if (oldProps.open !== newProps.open) delete instance.opened;
    if (styleRelevantChange(oldProps, newProps)) instance.touch();
  },
  commitTextUpdate: (text, oldText, newText) => { text.data = String(newText); },
  commitMount: (instance) => { instance.focus(); },
  resetTextContent: () => {},
  hideInstance: (instance) => { instance.hidden = true; instance.touch(); },
  unhideInstance: (instance) => { instance.hidden = false; instance.touch(); },
  hideTextInstance: (text) => { text.hidden = true; },
  unhideTextInstance: (text) => { text.hidden = false; },
  detachDeletedInstance: () => {},
  beforeActiveInstanceBlur: () => {},
  afterActiveInstanceBlur: () => {},
  getInstanceFromNode: () => null,
  getInstanceFromScope: () => null,
  prepareScopeUpdate: () => {},
  setCurrentUpdatePriority: (priority) => { currentPriority = priority; },
  getCurrentUpdatePriority: () => currentPriority,
  resolveUpdatePriority: () => (currentPriority !== NoEventPriority ? currentPriority : DefaultEventPriority),
  resolveEventType: () => null,
  resolveEventTimeStamp: () => -1.1,
  shouldAttemptEagerTransition: () => false,
  trackSchedulerEvent: () => {},
  requestPostPaintCallback: () => {},
  maySuspendCommit: () => false,
  maySuspendCommitOnUpdate: () => false,
  maySuspendCommitInSyncRender: () => false,
  preloadInstance: () => true,
  startSuspendingCommit: () => null,
  suspendInstance: () => {},
  waitForCommitToBeReady: () => null,
  getSuspendedCommitReason: () => null,
  resetFormInstance: () => {},
  bindToConsole: (method, args) => Function.prototype.bind.call(console[method], console, ...args),
};

export let reconciler = Reconciler(hostConfig);
/** How many times React was replaced (`fresh`): a tree mounted on an earlier one is dead. */
let generation = 0;

/** A call into React that the engine cut past its time budget never unwinds (the cut cannot be caught and `finally`
 * does not run), so React stays mid-render: from then on it renders nothing and says nothing, and every screen drawn
 * by it stays as the cut left it (the Files drawer stayed blank, opened again or not). Before each call from outside
 * React, a React left so is replaced by a fresh one; the trees mounted on it are dead (`handle.dead()`) and their
 * screens mount them again. */
function fresh() {
  if (!reconciler.isAlreadyRendering()) return;
  // The cut may have stopped the scheduler's loop as well (`perch-scheduler-cut` in `build.mjs`).
  unstable_recoverFromCut?.();
  reconciler = Reconciler(hostConfig);
  generation += 1;
  currentPriority = NoEventPriority;
}
export const createPortal = (children, container, key = null) => reconciler.createPortal(children, container, null, key);

/** React's prop for a DOM event type (`click` is `onClick`, `dblclick` `onDoubleClick`). */
const PROP = {
  click: "onClick", dblclick: "onDoubleClick", contextmenu: "onContextMenu", mousedown: "onMouseDown", mouseup: "onMouseUp", mousemove: "onMouseMove",
  mouseenter: "onMouseEnter", mouseleave: "onMouseLeave",
  pointerdown: "onPointerDown", pointerup: "onPointerUp", pointermove: "onPointerMove", pointercancel: "onPointerCancel",
  pointerenter: "onPointerEnter", pointerleave: "onPointerLeave",
  keydown: "onKeyDown", keyup: "onKeyUp", focus: "onFocus", blur: "onBlur", input: "onInput", change: "onChange",
  submit: "onSubmit", scroll: "onScroll", paste: "onPaste", drop: "onDrop",
};

/** A `DataTransfer` as a paste's `clipboardData` and a drop's `dataTransfer` are read: its `File`s (made by the window,
 * `chat_files.rs`), `types` and `getData` for its text. */
const transfer = (files, text) => ({
  files, items: files.map((file) => ({ kind: "file", type: file.type, getAsFile: () => file })),
  types: [...(files.length ? ["Files"] : []), ...(text ? ["text/plain"] : [])],
  getData: (type) => (/^text(\/plain)?$/i.test(type) ? text : ""),
});

const MOUSE_BUTTON_EVENTS = new Set(["click", "dblclick", "mousedown", "mouseup"]);
const NO_BUBBLE = new Set(["scroll", "mouseenter", "mouseleave", "pointerenter", "pointerleave"]);
const CONTROLS = new Set(["button", "input", "select", "textarea", "fieldset"]);
/** Whether `node` is a disabled form control or inside one. */
const insideDisabled = (node) => {
  let via = null;
  for (let n = node; n instanceof HostElement; via = n, n = n.parentNode) {
    if (!n.props.disabled || !CONTROLS.has(n.tagName)) continue;
    // A disabled fieldset leaves its first legend's controls enabled.
    if (n.tagName === "fieldset" && via?.tagName === "legend" && n.children.find((c) => c.tagName === "legend") === via) continue;
    return true;
  }
  return false;
};

/** A DOM-shaped event: what a handler in the source reads (`clientX`, `key`, `pointerType`, `currentTarget`). */
class HostEvent {
  constructor(type, init, target) {
    Object.assign(this, { clientX: 0, clientY: 0, button: 0, buttons: 0, pointerType: "mouse", key: "", code: "", shiftKey: false, metaKey: false, ctrlKey: false, altKey: false, repeat: false, isComposing: false, keyCode: 0 }, init);
    this.type = type;
    this.target = target;
    this.currentTarget = null;
    this.defaultPrevented = false;
    this.propagationStopped = false;
    this.timeStamp = Date.now();
  }
  get nativeEvent() { return this; }
  preventDefault() { this.defaultPrevented = true; }
  stopPropagation() { this.propagationStopped = true; }
  stopImmediatePropagation() { this.propagationStopped = true; }
  isDefaultPrevented() { return this.defaultPrevented; }
  isPropagationStopped() { return this.propagationStopped; }
  persist() {}
}

function fire(node, event, capture) {
  event.currentTarget = node;
  for (const { type, listener, capture: own } of [...(node.listeners ?? [])]) {
    if (type === event.type && own === capture) listener.call(node, event);
  }
  if (node instanceof HostElement) {
    const prop = PROP[event.type];
    const handler = prop && node.props[capture ? `${prop}Capture` : prop];
    if (typeof handler === "function") handler(event);
  }
}

/**
 * Mounts `Component` for the `perch` host and returns the engine's handle. `options.container` is the inline style
 * of the box the engine gives the screen (the card it sits on); `options.props` the component's props.
 */
export function mount(perch, Component, options = {}) {
  const { document, window, globals } = installGlobals(perch);
  const container = new HostElement("div", { id: "root", style: options.container ?? {} }, document);
  document.body.appendChild(container);
  const errors = [];
  let description = null;
  const listening = () => [document, window].map((target) => target.listeners.map((l) => `${l.type}:${l.capture}`).sort().join(",")).join("|");
  let described = "";
  const kept = {};
  // Layout readback (`HostDocument.measure`): a measured element's box is kept under this tree's prefix and its id.
  // The boxes are as fresh as the tree when the last description handed to the engine (`drawing`) is the latest.
  const prefix = `m${Math.random().toString(36).slice(2, 10)}:`;
  let version = 0;
  let drawn = -1;
  document.measureKey = (element) => prefix + element.id;
  document.stale = () => drawn !== version;
  // `getComputedStyle`: the cascade the last description used, from the body down to `element`.
  document.computed = (element) => {
    if (!kept.cascade || !kept.top) return null;
    const chain = [];
    for (let node = element; node instanceof HostElement && node !== document.body; node = node.parentNode) chain.unshift(node);
    let style = kept.top;
    for (const node of chain) style = kept.cascade.compute(node, style);
    return style.values;
  };
  let describes = 0;
  const render = () => {
    version += 1;
    describes += 1;
    // Before describing: a change made while describing (a measured element) still queues another pass.
    document.dirty = false;
    description = describe(document, perch, styleSheet(), kept, options.names);
    described = listening();
    perch.render?.(description);
    return description;
  };
  /** Runs pending effects; when they changed what the source listens for on document/window (a menu's outside-press
   * listener), the description's `document_events` follows. */
  fresh();
  const born = generation;
  /** Whether this tree's React is the current one (`fresh`); a dead tree takes no more calls. */
  const alive = () => { fresh(); return born === generation; };
  const settle = () => {
    if (!alive()) return;
    reconciler.flushPassiveEffects();
    reconciler.flushSyncWork();
    // Only the description's `document_events` reads them: the tree is not described again. A row's drag adds and
    // removes window listeners on every press and release, and describing a sidebar is tens of milliseconds.
    if (listening() !== described) {
      described = listening();
      description.document_events = documentEvents(document);
    }
  };
  document.afterCommit = render;
  /** A file input was clicked: the window's picker (`perch.pickFiles`), then the `change` a browser fires with the chosen
   * `File`s in `target.files`. Nothing chosen, or the screen gone meanwhile, fires nothing. */
  document.chooseFiles = (input) => {
    if (input.props.disabled) return;
    // A single-file input (no `multiple`) gets one file, as in a browser.
    Promise.resolve(document.perch?.pickFiles?.(!!input.props.multiple)).then((files) => {
      if (!files?.length || !alive()) return;
      input.picked = files;
      try { handle.dispatch(input, "change", {}); } finally { delete input.picked; }
    }, (error) => { if (alive()) perch.error?.(error); });
  };
  const report = (error) => { errors.push(error); perch.error?.(error); };
  const root = reconciler.createContainer(container, ConcurrentRoot, null, false, null, "", report, report, report, null);
  reconciler.updateContainerSync(createElement(Component, options.props ?? {}), root, null, null);
  reconciler.flushSyncWork();
  settle();

  const byId = (id) => {
    const walk = (node) => {
      if (node.id === id) return node;
      for (const child of node.children) { const hit = walk(child); if (hit) return hit; }
      return null;
    };
    return walk(document.documentElement);
  };
  // Nested events (a blur inside a focus move) commit together, once, when the outermost one is done.
  let depth = 0;
  const discrete = (fn) => {
    if (!alive()) return undefined;
    const previous = currentPriority;
    currentPriority = DiscreteEventPriority;
    depth++;
    try { return fn(); } finally {
      currentPriority = previous;
      if (--depth === 0) {
        reconciler.flushSyncWork();
        settle();
      }
    }
  };
  /** The id of the element the keyboard last left (`blur`), for `focusEdge("restore")`. */
  let lastFocused = null;
  /** Focuses tab stop `next`, scrolled into view: one description, whatever the source does on focus. */
  const moveTo = (next, stops, back) => {
    next.scrollIntoView({ block: "nearest" });
    handle.focus(next.id);
    // The blur this move caused may have removed the stop it moved to: the one now in its place has the focus instead.
    if (stops && !document.documentElement.contains(next)) {
      const fresh = tabbables(document, description);
      const at = stops.indexOf(next);
      const instead = fresh[Math.max(0, Math.min(back ? at - 1 : at, fresh.length - 1))];
      if (instead) moveTo(instead); else document.activeElement = document.body;
    }
  };
  /** Tab or Shift-Tab from `from`, as a browser moves it. At either end the screen wraps (`options.tabs` `"wrap"`) or
   * reports the edge (`"edge-next"`, `"edge-prev"`: the window moves the keyboard on). */
  const tab = (from, back) => {
    const stops = tabbables(document, description);
    const at = stops.indexOf(from);
    let next;
    if (at >= 0) next = stops[at + (back ? -1 : 1)];
    else if (from === document.body || !stops.order.has(from)) next = back ? stops.at(-1) : stops[0];
    else {
      // Not a stop (`tabIndex={-1}`, an engine slot): the next stop after it in document order.
      const place = stops.order.get(from);
      const plain = stops.filter((s) => Number(s.props.tabIndex ?? 0) <= 0);
      next = back ? plain.reverse().find((s) => stops.order.get(s) < place) : plain.find((s) => stops.order.get(s) > place);
    }
    if (next) { moveTo(next, stops, back); return true; }
    if ((options.tabs ?? "wrap") === "wrap") {
      const wrapped = back ? stops.at(-1) : stops[0];
      if (!wrapped) return false;
      // The same stop again still shows its ring when a press had hidden it (`focus` does nothing else for it).
      moveTo(wrapped, stops, back);
      return true;
    }
    return back ? "edge-prev" : "edge-next";
  };
  /** Return and Space on a focused control press it, as a browser's do. */
  // ponytail: a browser presses a button on key up (Space) and the engine reports only key down, so a press fires on
  // key down and a held key is ignored (`repeat`); a key pressed and dragged away cannot cancel.
  const press = (target, key) => {
    if (!(target instanceof HostElement) || target.props.disabled) return false;
    const tag = target.tagName;
    const click = () => { handle.dispatch(target, "click", { detail: 0, button: 0 }); return true; };
    if (key === "Enter" && (tag === "button" || tag === "summary" || (tag === "a" && target.props.href != null))) return click();
    if (key === " ") {
      if (tag === "button" || tag === "summary" || target.props.role === "button") return click();
      if (tag === "input" && /^(checkbox|radio)$/.test(target.props.type)) { handle.toggle(target.id, 0); return true; }
    }
    return false;
  };
  const handle = {
    document,
    window,
    /** What `window`, `document` and `localStorage` read while this screen runs (`dom.mjs`'s `GLOBALS`). */
    globals,
    container,
    errors,
    /** The latest description (after the last commit or state change). */
    get description() { return description; },
    /** How many times the tree was described (a Tab press costs one). */
    get describes() { return describes; },
    describe: render,
    /** Runs a DOM event of `type` at node `id`; false when the node is gone. */
    dispatch(id, type, init = {}) {
      const target = typeof id === "string" ? byId(id) : id;
      if (!target) return false;
      if (type === "pointerdown" || type === "mousedown") document.lastInput = "pointer";
      // A browser sends no click or mouse button event to a disabled control, or to what is inside one.
      if (MOUSE_BUTTON_EVENTS.has(type) && insideDisabled(target)) return false;
      const event = new HostEvent(type, init, target);
      const chain = [];
      // A scroll, enter or leave is that element's alone: it does not bubble (React's `onScroll` and
      // `onMouseEnter` neither).
      for (let node = target; node; node = NO_BUBBLE.has(type) ? null : node.parentNode) chain.push(node);
      const path = [...chain, document, window];
      discrete(() => {
        for (let i = path.length - 1; i > 0 && !event.propagationStopped; i--) fire(path[i], event, true);
        if (!event.propagationStopped) { fire(target, event, true); if (!event.propagationStopped) fire(target, event, false); }
        for (let i = 1; i < path.length && !event.propagationStopped; i++) fire(path[i], event, false);
      });
      // A browser's default action: a click on a form's submit button submits the form.
      const form = type === "click" && !event.defaultPrevented ? submits(target) : null;
      if (form) handle.dispatch(form, "submit", {});
      // ... and a click on a `<details>`'s summary (or in it) opens or closes it.
      if (type === "click" && !event.defaultPrevented) {
        const summary = target.closest?.("summary");
        const details = summary?.parentElement;
        if (details?.tagName === "details" && details.children.find((c) => c.tagName === "summary") === summary) {
          details.opened = !details.open;
          details.touch();
          render();
        }
      }
      // ... and a click on a link (or in one) to an http(s) address opens it outside, as the web's `_blank` does.
      if (type === "click" && !event.defaultPrevented) {
        for (let node = target; node; node = node.parentNode) {
          if (node.tagName !== "a") continue;
          const href = node.props?.href;
          if (typeof href === "string" && /^https?:\/\/\S+$/.test(href)) perch.openLink?.(href, event);
          break;
        }
      }
      return !event.defaultPrevented;
    },
    /** A press outside an overlay, as the page's document and window hear it: `id` (else the body) is the event's
     * target, but only listeners on `document` and `window` run. The element's own handlers wait for its own press,
     * which follows (GPUI calls an outside listener first), so they run once. */
    dispatchOutside(id, type, init = {}) {
      const event = new HostEvent(type, init, (typeof id === "string" ? byId(id) : id) ?? document.body);
      discrete(() => {
        fire(window, event, true);
        if (!event.propagationStopped) fire(document, event, true);
        if (!event.propagationStopped) fire(document, event, false);
        if (!event.propagationStopped) fire(window, event, false);
      });
    },
    /** Whether the source listens for `type` on `window` or `document` (a page recording a key press does). */
    listensFor: (type) => [document, window].some((target) => target.listeners.some((l) => l.type === type)),
    /** A key pressed while the screen has the keyboard (`init`: the DOM's `key`, modifiers, `repeat`), at the
     * focused element. When nothing prevented it and that element is a text field, the key edits the field as a
     * browser would: a character is typed at the end (or replaces the text when all of it is selected), Backspace
     * deletes the last one, and the field gets `input` and `change` events with its new `value`. Returns whether the
     * source took the key (prevented it, or a field changed). An in-flow screen's Tab past its last or first stop
     * answers `"edge-next"` / `"edge-prev"`, and its Escape with nothing to cancel `"escape"`: the window moves the
     * keyboard. */
    key(init) {
      depth = 0; // a key is a host entry: a handler cut short by the budget cannot have left a nested event open
      // A focused element the source removed no longer has the keyboard (a closed confirmation's button): the body does.
      const active = document.activeElement;
      const target = active && active !== document.body && document.documentElement.contains(active) ? active : document.body;
      document.lastInput = "key";
      const describesBefore = describes;
      const typed = handle.dispatch(target, "keydown", init);
      if (!typed) return true;
      // A keydown handler may have removed the control: no default action (a submit, an edit, a press) is left for it.
      const live = target === document.body || document.documentElement.contains(target);
      if (!live && init.key !== "Tab") return false;
      const form = init.key === "Enter" && !init.isComposing ? submits(target, true) : null;
      if (form) { handle.dispatch(form, "submit", {}); return true; }
      // What a browser does with a key the source left alone: Tab moves the focus, Return and Space press a control.
      if (init.key === "Tab" && !init.ctrlKey && !init.metaKey && !init.altKey) return tab(target, !!init.shiftKey);
      if (!init.repeat && !init.ctrlKey && !init.metaKey && !init.altKey && !init.isComposing && press(target, init.key)) return true;
      // Escape with nothing to cancel, in a screen that shares the window's keyboard (an in-flow one: it reports its tab
      // order's edges too): the window gives the keyboard back to the focused pane. A text field keeps its Escape.
      // A handler that closed something (a menu) without preventing the key changed the tree: it had something to cancel.
      if (init.key === "Escape" && !init.repeat && (options.tabs ?? "wrap") !== "wrap" && !isTextField(target) && describes === describesBefore) return "escape";
      if (!isTextField(target) || target.props.disabled || target.props.readOnly) return false;
      // Cmd/Ctrl+A selects the whole field: the next character replaces it, Backspace or Delete clears it.
      if ((init.ctrlKey || init.metaKey) && !init.altKey && !init.shiftKey && init.key.toLowerCase() === "a") {
        target.selectedAll = true;
        return true;
      }
      // Cmd/Ctrl+V: a `paste` event with what the clipboard holds (`perch.pasteData`: files copied in Finder or a
      // picture, and text); unless the source prevented it, the text is typed at the end, as one edit.
      const pasting = (init.ctrlKey || init.metaKey) && !init.altKey && !init.shiftKey && init.key.toLowerCase() === "v";
      const pasted = pasting ? document.perch?.pasteData?.() : null;
      if (pasting && !pasted) return false;
      if (pasted && (!handle.dispatch(target, "paste", { clipboardData: transfer(pasted.files ?? [], pasted.text ?? "") }) || !pasted.text)) return true;
      if (!pasted && (init.ctrlKey || init.metaKey)) return false;
      // ponytail: the caret is always at the end and the only selection is all of it, not drawn; a field that edits
      // in the middle or shows a selection needs the engine's input element.
      const all = target.selectedAll;
      target.selectedAll = false;
      const before = target.value;
      const erase = init.key === "Backspace" || (all && init.key === "Delete");
      const insert = pasted ? (target.tagName === "textarea" ? pasted.text : pasted.text.replace(/\r?\n/g, "")) : [...init.key].length === 1 ? init.key : null;
      const after = erase ? (all ? "" : before.slice(0, -1)) : insert !== null ? (all ? "" : before) + insert : before;
      if (after === before) return false;
      target.value = after;
      handle.dispatch(target, "input", { data: insert ?? init.key });
      handle.dispatch(target, "change", {});
      // A controlled field shows its props' value from now on; an uncontrolled one keeps what was typed.
      if (target.props.value !== undefined) delete target.edit;
      target.touch();
      render();
      return true;
    },
    /** Files dropped from outside on node `id` (absolute `paths`): a `drop` event whose `dataTransfer` holds them as
     * `File`s (`perch.droppedFiles`). */
    drop(id, paths) {
      const files = document.perch?.droppedFiles?.(paths) ?? [];
      if (files.length) handle.dispatch(id, "drop", { dataTransfer: transfer(files, "") });
    },
    /** The id of the innermost element whose last known box (measured, or recorded at a press) holds the window
     * point (`x`, `y`), or null. A press outside an overlay reaches the document before the element beneath it is
     * pressed (GPUI calls an outside listener first), so this is how the document's press names its target. */
    targetAt(x, y) {
      let best = null;
      let area = Infinity;
      // Boxes already known, read without asking for more: asking marks an element to be measured every frame.
      const read = document.perch?.bounds;
      const boxOf = (node) => (node.measured && typeof read === "function" && document.measureKey ? read(document.measureKey(node)) : null) ?? node.bounds;
      const walk = (node) => {
        const box = boxOf(node);
        if (box && box.width > 0 && box.height > 0 && x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height && box.width * box.height <= area) {
          best = node;
          area = box.width * box.height;
        }
        for (const child of node.children ?? []) walk(child);
      };
      walk(document.documentElement);
      return best?.id ?? null;
    },
    /** The engine's box for node `id` (window coordinates, logical px), for `getBoundingClientRect`. */
    setBounds(id, box) {
      const node = byId(id);
      if (node) node.bounds = { x: box.x, y: box.y, width: box.width, height: box.height };
    },
    /** A click on a check box or radio button (`id`): the `click` event, then, unless the source prevented it, the
     * box ticked as a browser ticks it (a radio button only on), with `input` and `change` events. */
    toggle(id, detail = 1) {
      const target = byId(id);
      if (!target || target.props.disabled || !handle.dispatch(id, "click", { button: 0, detail })) return;
      const radio = target.props.type === "radio";
      if (radio && target.checked) return;
      const peers = [];
      target.checked = radio ? true : !target.checked;
      // A radio button turns the rest of its group off (same form, same name), as in a browser.
      if (radio && target.props.name) {
        for (const peer of document.querySelectorAll('input[type="radio"]')) {
          if (peer !== target && peer.checked && peer.props.name === target.props.name && radioForm(peer) === radioForm(target)) { peer.checked = false; peers.push(peer); }
        }
      }
      handle.dispatch(id, "input", {});
      handle.dispatch(id, "change", {});
      // A controlled box shows its props' state from now on; an uncontrolled one keeps the tick.
      if (target.props.checked !== undefined) delete target.ticked;
      for (const peer of peers) { if (peer.props.checked !== undefined) delete peer.ticked; peer.touch(); }
      target.touch();
      render();
    },
    /** A left click as the engine reports one: press then release on the same node. */
    click(id, init = {}) {
      const at = { button: 0, buttons: 1, pointerType: "mouse", ...init };
      for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) handle.dispatch(id, type, at);
    },
    /** The pointer entered (`on`) or left node `id` (one the description marks `track_hover`): its `:hover` state,
     * which a descendant's group variant reads. The element's own `hover:` styles are the engine's hover style. */
    /** Whether the pointer is over node `id`, as `hover` last said. */
    hovered: (id) => !!byId(id)?.state.hover,
    hover(id, on) {
      const node = byId(id);
      if (!node || node.state.hover === on) return;
      node.state.hover = on;
      node.touchState(["hover"]);
      render();
    },
    focus(id) {
      const node = byId(id);
      if (!node) return;
      // A control that has the focus already gets no `focus` event again, as in a browser.
      const again = document.activeElement === node && node.state.focus;
      discrete(() => {
        const previous = document.activeElement;
        if (previous && previous !== node && previous !== document.body) handle.dispatch(previous, "blur");
        document.focus(node);
        if (!again) handle.dispatch(node, "focus");
      });
      // A commit the focus caused has described the tree already.
      if (document.dirty) render();
    },
    /** Moves the focus to the first (`"first"`) or last (`"last"`) tab stop, or back to the one the keyboard last left
     * (`"restore"`, else the first): how the window hands the keyboard to a screen. The stop shows its ring even when the
     * last input here was a press. Returns whether a stop was focused. */
    focusEdge(edge) {
      const stops = tabbables(document, description);
      const lost = edge === "restore" && lastFocused ? stops.find((s) => s.id === lastFocused) : null;
      const next = lost ?? (edge === "last" ? stops.at(-1) : stops[0]);
      if (!next) return false;
      document.lastInput = "key";
      moveTo(next);
      return true;
    },
    /** Where the focus is, for tests that probe: the key of the focused element (`data-testid`, else its parity name,
     * else `<tag>:<label>`; null for the body), the keys of the tab stops in order, and how many times the tree was
     * described. */
    focusReport() {
      const names = new Map();
      const read = (node) => { if (!node) return; if (node.id && node.name) names.set(node.id, node.name); for (const c of node.children ?? []) read(c); };
      read(description?.root);
      for (const overlay of description?.overlays ?? []) read(overlay);
      const keyOf = (el) => el.props["data-testid"] ?? (typeof names.get(el.id) === "string" ? names.get(el.id) : null)
        ?? `${el.tagName}:${String(el.props["aria-label"] ?? el.textContent ?? "").trim().slice(0, 40)}`;
      const active = document.activeElement;
      return { active: active && active !== document.body ? keyOf(active) : null, order: tabbables(document, description).map(keyOf), describes };
    },
    /** The keyboard left the screen (a press on a terminal): its focused element loses the focus and gets `blur`, as
     * a page's field does when the focus moves out of it, so a field that ends on blur (a rename) ends. */
    blur() {
      const previous = document.activeElement;
      if (!previous || previous === document.body) return;
      lastFocused = previous.id;
      discrete(() => {
        handle.dispatch(previous, "blur");
        document.blur(previous);
      });
      render();
    },
    /** A press at node `id` that nothing prevented: the browser's default focuses the element pressed. Only an element
     * that listens for keys (`onKeyDown`) is focused, so a press elsewhere leaves the keyboard where it was; the focus
     * is not `:focus-visible`, as after a pointer press in a browser. */
    // ponytail: a browser focuses every focusable element pressed; here only one with its own key handler, so a
    // screen's ordinary buttons do not take the keyboard from a terminal.
    pressFocus(id) {
      const pressed = typeof id === "string" ? byId(id) : id;
      let node = pressed;
      while (node && !(node instanceof HostElement && typeof node.props.onKeyDown === "function" && focusable(node))) node = node.parentNode;
      // A press hides the ring of the control that has the focus (a click shows none, as in a browser), unless it is a
      // field, which keeps its look.
      const active = document.activeElement;
      if (active && active !== document.body && !active.state.pointerFocus && !isTextField(active) && (!node || node === active)) {
        active.state.pointerFocus = true;
        active.touchState(["focus-visible"]);
        render();
      }
      if (!node || node === active) return;
      handle.focus(node.id);
      node.state.pointerFocus = true;
      node.touchState(["focus-visible"]);
      render();
    },
    /** The engine is drawing the latest description: the boxes measured in this frame's layout are the tree's.
     * Returns whether effects wait for that layout (`measured`); run them with `retry` once the frame is drawn. */
    drawing() {
      drawn = version;
      return document.retries.length > 0;
    },
    /** Runs the effects that waited for a fresh layout. */
    retry() {
      const waiting = document.retries.splice(0);
      for (const run of waiting) run();
    },
    /** Runs effects React has scheduled (the engine calls it after a frame). */
    flush: settle,
    /** React was replaced since this tree was mounted (`fresh`): the tree is to be mounted again. */
    dead: () => !alive(),
    update(props) {
      if (!alive()) return;
      reconciler.updateContainerSync(createElement(Component, props ?? {}), root, null, null);
      reconciler.flushSyncWork();
      settle();
    },
    unmount() {
      if (alive()) {
        reconciler.updateContainerSync(null, root, null, null);
        reconciler.flushSyncWork();
        reconciler.flushPassiveEffects();
      }
      document.afterCommit = null;
      document.retries.length = 0;
      perch.forgetBounds?.(prefix);
    },
  };
  return handle;
}
