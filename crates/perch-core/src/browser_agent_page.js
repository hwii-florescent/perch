// The one Perch script a browser page runs (DECISIONS 2026-11-30), in the isolated WebKit content world
// `perch-agent`: the page can neither see its globals nor call it, and it has no message handler to reach Perch.
// The core (`browser_agent.rs`) sends it with every command and checks, bounds and labels what it returns; this
// script reads, and acts only for `act` (the core asked the person first). It never reads `document.cookie`, storage,
// or the value of a password, hidden, card or one-time-code field, and types into one only on a local page.
//
// Refs: a `WeakMap` from node to `e<n>` in this world, so a node keeps its ref across snapshots for as long as it
// exists. A new document starts a new world global, so refs start fresh with it; `doc` names the document, and a
// ref from an earlier one answers `navigated`.
//
// The core appends `(<request JSON>)`: { verb: "snapshot" | "text" | "box" | "console" | "network" | "style", doc?, within?, ref?,
// depth?, interactive?, element?, whole?, until? } (`until`: one look of a wait, `until_script`), { verb: "where" },
// { verb: "act", action, ref?, said?, ... } (`action_script`), or
// for the person's own Design mode picker (`browser_notes::picker_script`, never an agent's verb)
// { verb: "point", x, y } | { verb: "focusable", element?, back? } | { verb: "details", element }.
// The answer is a JSON string: { ok, doc, url, title, ... } or { ok: false, error }.
(function (request) {
  "use strict";
  const MAX_NODES = 20000;
  // Nodes walked, skipped ones included: bounds the time a snapshot takes, as MAX_NODES bounds what it returns.
  const MAX_VISITED = 400000;
  const MAX_TEXT = 256 * 1024;
  const CLIP = 200;
  // Only this world's own property: an element with id="__perchAgent" shows through the window's named properties.
  const own = Object.prototype.hasOwnProperty.call(globalThis, "__perchAgent");
  const state = own ? globalThis.__perchAgent : (globalThis.__perchAgent = {
    doc: Math.random().toString(36).slice(2, 10),
    next: 1,
    refs: new WeakMap(),
    byRef: new Map(),
  });
  // Every string well formed: half a surrogate pair (an emoji cut at a bound) would not reach the core intact.
  const whole = (key, value) =>
    typeof value === "string"
      ? value.replace(/[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g, (c) => (c.length === 2 ? c : "\ufffd"))
      : value;
  const reply = (fields) =>
    JSON.stringify(Object.assign({ doc: state.doc, url: location.href, title: document.title }, fields), whole);
  const fail = (error) => reply({ ok: false, error });

  function refOf(node) {
    let id = state.refs.get(node);
    if (!id) {
      id = "e" + state.next++;
      state.refs.set(node, id);
      state.byRef.set(id, new WeakRef(node));
    }
    return id;
  }
  // Refs of nodes that are gone, dropped once a command (never once a ref) when there are many.
  if (state.byRef.size > 50000) {
    for (const [key, weak] of state.byRef) if (!weak.deref()) state.byRef.delete(key);
  }

  // A ref's node, or an error: `navigated` for a ref of an earlier document, `stale_ref` for one that is gone.
  function lookup(ref) {
    if (request.doc && request.doc !== state.doc) return { error: "navigated" };
    const weak = state.byRef.get(ref);
    const node = weak && weak.deref();
    return node && node.isConnected ? { node } : { error: "stale_ref" };
  }

  function root() {
    const within = request.within;
    if (!within) return { node: document.body || document.documentElement };
    const found = lookup(String(within));
    if (found.error) return found;
    // Never start inside a secret field: what the walk down never reads, a start there must not either.
    for (let at = found.node; at; at = at.parentNode || at.host) {
      if (at.nodeType === 1 && secret(at)) return { error: "secret_field" };
    }
    return found;
  }

  // Frames (DECISIONS 2026-12-02). A frame whose document this script can read and whose origin is the page's own is part
  // of the page: its elements are listed, read and acted on like any other, with their boxes in the page's viewport.
  // One it cannot read (another origin, or none) stays a closed box: a script has no way into a frame of another
  // origin, the same site on another port included. ponytail: same-origin frames only, at most 3 deep. The upgrade is
  // native: `evaluateJavaScript:inFrame:inContentWorld:` with the `WKFrameInfo` of each frame (the navigation delegate
  // is given one for every frame that loads), the page script installed in every frame, refs per frame, a frame's
  // origin checked against the run's grants, and a click's coordinates added up through the frame elements.
  const MAX_FRAME_DEPTH = 3;
  function frameDoc(el) {
    if (el.localName !== "iframe") return null;
    try {
      const inner = el.contentDocument;
      const view = inner && inner.defaultView;
      if (!view || view.origin !== window.origin) return null;
      let depth = 0;
      for (let w = view; w && w !== window && depth <= MAX_FRAME_DEPTH; w = w.parent) depth++;
      return depth <= MAX_FRAME_DEPTH ? inner : null;
    } catch (e) { return null; }
  }
  // The window of a node's own document: its events, its styles, its constructors.
  const viewOf = (node) => ((node.nodeType === 9 ? node : node.ownerDocument) || document).defaultView;
  const computed = (el) => viewOf(el).getComputedStyle(el);
  // Where a frame's document starts in the page's viewport: each frame element's content box, up the chain.
  function offsetOf(doc) {
    let x = 0, y = 0;
    for (let view = doc.defaultView; view && view !== window; view = view.parent) {
      const frame = view.frameElement;
      if (!frame) break;
      const r = frame.getBoundingClientRect();
      const style = viewOf(frame).getComputedStyle(frame);
      x += r.left + frame.clientLeft + (parseFloat(style.paddingLeft) || 0);
      y += r.top + frame.clientTop + (parseFloat(style.paddingTop) || 0);
    }
    return { x, y };
  }
  // The element holding the focus, through the frames it is in.
  function activeOf(doc) {
    let at = doc.activeElement;
    for (let depth = 0; at && at.localName === "iframe" && depth <= MAX_FRAME_DEPTH; depth++) {
      const inner = frameDoc(at);
      if (!inner || !inner.activeElement || inner.activeElement === inner.body && !inner.hasFocus()) break;
      at = inner.activeElement;
    }
    return at;
  }

  const clip = (text, max = CLIP) => {
    const flat = String(text).replace(/\s+/g, " ").trim();
    return flat.length > max ? flat.slice(0, max - 1) + "\u2026" : flat;
  };

  const SKIP = new Set(["script", "style", "noscript", "template", "head", "meta", "link", "title", "base"]);
  // What `--interactive` lists (the core's `Kind::Control`).
  const INTERACTIVE = new Set([
    "link", "button", "textbox", "searchbox", "checkbox", "radio", "combobox", "listbox", "option",
    "slider", "spinbutton", "switch", "tab", "menuitem", "menuitemcheckbox", "menuitemradio", "treeitem",
  ]);
  // Roles whose name is their text: the text is said once, in the name, not again as text lines.
  const FROM_CONTENT = new Set([
    "link", "button", "heading", "option", "cell", "columnheader", "rowheader", "menuitem",
    "menuitemcheckbox", "menuitemradio", "tab", "treeitem", "switch", "tooltip",
  ]);

  // A field whose value no agent may read: the script never touches it, and the core drops it again.
  function secret(el) {
    const tag = el.localName;
    if (tag !== "input" && tag !== "textarea" && tag !== "select") return false;
    const type = (el.getAttribute("type") || "").toLowerCase();
    const auto = (el.getAttribute("autocomplete") || "").toLowerCase();
    return (
      type === "password" ||
      type === "hidden" ||
      /(^|\s)cc-/.test(auto) ||
      /(^|\s)(one-time-code|current-password|new-password)(\s|$)/.test(auto)
    );
  }

  function inputRole(el) {
    switch ((el.getAttribute("type") || "text").toLowerCase()) {
      case "button": case "submit": case "reset": case "image": case "file": return "button";
      case "checkbox": return "checkbox";
      case "radio": return "radio";
      case "range": return "slider";
      case "number": return "spinbutton";
      case "search": return "searchbox";
      case "hidden": return "";
      default: return "textbox";
    }
  }

  function landmark(el, role) {
    return el.parentElement && el.parentElement.closest("article,aside,main,nav,section") ? "" : role;
  }

  function roleOf(el) {
    // An explicit role in any case; one that is not a role's shape (`menu_item`, `tab1`) falls back to the implicit one.
    const explicit = (el.getAttribute("role") || "").trim().split(/\s+/)[0].toLowerCase();
    if (/^[a-z]+(-[a-z]+)*$/.test(explicit)) return explicit === "presentation" ? "none" : explicit;
    const tag = el.localName;
    switch (tag) {
      case "a": case "area": return el.hasAttribute("href") ? "link" : "";
      case "button": case "summary": return "button";
      case "input": return inputRole(el);
      case "textarea": return "textbox";
      case "select": return el.multiple || el.size > 1 ? "listbox" : "combobox";
      case "option": return "option";
      case "h1": case "h2": case "h3": case "h4": case "h5": case "h6": return "heading";
      case "img": return el.getAttribute("alt") === "" ? "none" : "img";
      case "ul": case "ol": case "menu": return "list";
      case "li": return "listitem";
      case "nav": return "navigation";
      case "main": return "main";
      case "header": return landmark(el, "banner");
      case "footer": return landmark(el, "contentinfo");
      case "aside": return "complementary";
      case "form": return el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") ? "form" : "";
      case "section": return el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") ? "region" : "";
      case "article": return "article";
      case "table": return "table";
      case "tr": return "row";
      case "td": return "cell";
      case "th": return el.getAttribute("scope") === "row" ? "rowheader" : "columnheader";
      case "dialog": return "dialog";
      case "p": return "paragraph";
      case "fieldset": case "details": return "group";
      case "progress": return "progressbar";
      case "meter": return "meter";
      case "hr": return "separator";
      case "iframe": return "iframe";
      case "blockquote": return "blockquote";
    }
    return el.isContentEditable && el.getAttribute("contenteditable") !== null ? "textbox" : "";
  }

  // Text a label shows, without the content of the fields inside it: a textarea's text is its value (a secret
  // one's included), a select's options are its choices.
  // Hidden parts (`hidden`, `aria-hidden`, not displayed or not visible) are left out: the person does not see them.
  function labelText(node) {
    if (node.nodeType === 3) return node.data;
    if (node.nodeType !== 1 || ["textarea", "select", "script", "style", "template"].includes(node.localName)) return "";
    if (node.hidden || node.getAttribute("aria-hidden") === "true") return "";
    const style = node.ownerDocument.defaultView.getComputedStyle(node);
    if (style.display === "none" || style.visibility !== "visible") return "";
    return Array.from(node.childNodes, labelText).join("");
  }

  // The text an element shows. `innerText` of an element without boxes falls back to all of its text, a
  // textarea's included: such an element's text is read as a label's instead.
  function shownText(el) {
    return el.getClientRects().length && el.innerText !== undefined ? el.innerText : labelText(el);
  }

  // The text of `start` and, after it, that of each frame inside it this script can read, each under a line naming it.
  function pageText(start) {
    const parts = [start.nodeType === 1 ? shownText(start) : labelText(start)];
    if (start.nodeType !== 1) return parts[0];
    let seen = 0;
    const visit = (root) => {
      for (const frame of root.querySelectorAll("iframe")) {
        if (++seen > 50) return;
        const inner = frameDoc(frame);
        const content = inner && (inner.body || inner.documentElement);
        if (!content || computed(frame).display === "none" || computed(frame).visibility === "hidden" || !frame.getClientRects().length || frame.getBoundingClientRect().width < 1 || frame.getBoundingClientRect().height < 1) continue;
        parts.push("\n[frame " + refOf(frame) + (frame.title ? ": " + clip(frame.title, 80) : "") + "]\n" + shownText(content));
        visit(content);
      }
    };
    visit(start);
    return parts.join("\n");
  }

  function nameOf(el, role) {
    const by = el.getAttribute("aria-labelledby");
    if (by) {
      const text = by
        .split(/\s+/)
        .map((id) => el.ownerDocument.getElementById(id))
        .filter(Boolean)
        .map(labelText)
        .join(" ");
      if (text.trim()) return clip(text);
    }
    const label = el.getAttribute("aria-label");
    if (label && label.trim()) return clip(label);
    const tag = el.localName;
    if (el.labels && el.labels.length) {
      const text = Array.from(el.labels, labelText).join(" ");
      if (text.trim()) return clip(text);
    }
    if (tag === "img" || tag === "area" || (tag === "input" && el.type === "image")) {
      return clip(el.getAttribute("alt") || el.getAttribute("title") || "");
    }
    if (tag === "input" && ["button", "submit", "reset"].includes(el.type)) {
      return clip(el.value || (el.type === "submit" ? "Submit" : el.type === "reset" ? "Reset" : ""));
    }
    if (tag === "fieldset") {
      const legend = el.querySelector(":scope > legend");
      if (legend) return clip(labelText(legend));
    }
    if (tag === "table" && el.caption) return clip(labelText(el.caption));
    if (tag === "iframe") return clip(el.getAttribute("title") || "");
    if (FROM_CONTENT.has(role)) {
      const text = shownText(el);
      if (text && text.trim()) return clip(text);
    }
    return clip(el.getAttribute("placeholder") || el.getAttribute("title") || "");
  }

  function valueOf(el, role) {
    if (secret(el)) return undefined;
    const tag = el.localName;
    if (tag === "input") {
      if (["checkbox", "radio", "button", "submit", "reset", "image", "file"].includes(el.type)) return undefined;
      return clip(el.value);
    }
    if (tag === "textarea") return clip(el.value);
    if (tag === "select") return clip(Array.from(el.selectedOptions, (o) => o.textContent).join(", "));
    const now = el.getAttribute("aria-valuenow");
    if (now !== null && (role === "slider" || role === "spinbutton" || role === "progressbar")) return clip(now);
    if (tag === "progress" || tag === "meter") return clip(String(el.value));
    return undefined;
  }

  function statesOf(el, role) {
    const states = [];
    const aria = (name) => el.getAttribute("aria-" + name);
    if (disabled(el)) states.push("disabled");
    if (el.checked === true || aria("checked") === "true") states.push("checked");
    else if (el.indeterminate === true || aria("checked") === "mixed") states.push("mixed");
    if ((role === "option" && el.selected === true) || aria("selected") === "true") states.push("selected");
    const expanded = aria("expanded");
    if (expanded === "true" || (el.localName === "details" && el.open)) states.push("expanded");
    else if (expanded === "false" || (el.localName === "details" && !el.open)) states.push("collapsed");
    if (aria("pressed") === "true") states.push("pressed");
    if (el.required || aria("required") === "true") states.push("required");
    if (el.readOnly === true || aria("readonly") === "true") states.push("readonly");
    if (aria("invalid") === "true") states.push("invalid");
    if (el === el.ownerDocument.activeElement) states.push("focused");
    if (role === "iframe") states.push(frameDoc(el) ? "open" : "closed");
    if (role === "heading") {
      const level = aria("level") || (/^h[1-6]$/.test(el.localName) ? el.localName.slice(1) : "");
      if (level) states.push("level=" + level);
    }
    if (secret(el)) states.push("secret");
    return states;
  }

  // Whether a subtree is out of the page's accessibility tree by its attributes: `hidden` or `aria-hidden`.
  function gone(el) {
    if (el.hidden || el.getAttribute("aria-hidden") === "true") return true;
    return el.localName === "input" && (el.getAttribute("type") || "").toLowerCase() === "hidden";
  }

  // A node's box in viewport pixels; a text node's is its range's.
  function box(node) {
    let r;
    if (node.nodeType === 3) {
      const range = node.ownerDocument.createRange();
      range.selectNodeContents(node);
      r = range.getBoundingClientRect();
    } else {
      r = node.getBoundingClientRect();
    }
    const at = node.ownerDocument === document ? { x: 0, y: 0 } : offsetOf(node.ownerDocument);
    return [Math.round(r.x + at.x), Math.round(r.y + at.y), Math.round(r.width), Math.round(r.height)];
  }

  function snapshot(start) {
    const nodes = [];
    let seen = 0;
    const limit = Number.isInteger(request.depth) ? request.depth : Infinity;
    // For `--interactive` the rest only says which control is which: past the bound, controls alone are still read.
    const flat = request.interactive === true;
    const most = flat ? 2 * MAX_NODES : MAX_NODES;
    const room = (role) => nodes.length < MAX_NODES || (flat && INTERACTIVE.has(role));
    let skipped = false;
    // The origin of the frame being read, for the rows inside it (the core checks it against the page's).
    let inFrame = null;
    const fits = (role) => room(role) || !(skipped = true);
    // `level`: what `depth` is counted in, for `--interactive` the controls around a node alone. `visible`: the parent's
    // computed visibility, which a text node shows by.
    function visit(node, depth, level, quiet, visible) {
      if (++seen > MAX_VISITED || nodes.length >= most) return false;
      if (node.nodeType === 3) {
        if (quiet || level >= limit || !visible || !fits("text")) return true;
        const text = clip(node.data);
        if (text) nodes.push(Object.assign({ ref: refOf(node), role: "text", name: text, depth }, inFrame ? { frame: inFrame } : {}));
        return true;
      }
      if (node.nodeType !== 1 && node.nodeType !== 11) return true;
      let next = depth;
      let deeper = level;
      let hush = quiet;
      let inside = visible;
      if (node.nodeType === 1) {
        if (SKIP.has(node.localName) || gone(node)) return true;
        const style = computed(node);
        if (style.display === "none") return true;
        const role = roleOf(node);
        const shown = style.visibility === "visible";
        inside = shown;
        if (role && role !== "none" && role !== "generic" && shown) {
          if (level < limit && fits(role)) {
            const entry = { ref: refOf(node), role, name: nameOf(node, role), states: statesOf(node, role),
              box: box(node), depth };
            const value = valueOf(node, role);
            if (value !== undefined && value !== "") entry.value = value;
            if (inFrame) entry.frame = inFrame;
            if (role === "link" && node.href) entry.url = String(node.href);
            const tag = node.localName;
            if (tag === "input" || tag === "textarea" || tag === "select") {
              entry.input = { type: (node.getAttribute("type") || "").toLowerCase(),
                autocomplete: (node.getAttribute("autocomplete") || "").toLowerCase() };
            }
            nodes.push(entry);
          }
          next = depth + 1;
          if (!flat || INTERACTIVE.has(role)) deeper = level + 1;
          hush = quiet || FROM_CONTENT.has(role);
        }
        // A frame the script can read is read in turn (its rows say whose they are); a textarea's text is its value, read
        // above (or not, for a secret one), nor is anything inside a secret field (a card select's chosen option).
        if (node.localName === "iframe") {
          const inner = shown && frameDoc(node);
          const content = inner && (inner.body || inner.documentElement);
          if (!content) return true;
          const saved = inFrame;
          inFrame = inner.defaultView.origin;
          try { return visit(content, next, deeper, hush, inside); } finally { inFrame = saved; }
        }
        if (node.localName === "textarea" || secret(node)) return true;
      }
      if (deeper > limit) return true;
      for (const child of node.childNodes) if (!visit(child, next, deeper, hush, inside)) return false;
      if (node.shadowRoot) {
        for (const child of node.shadowRoot.childNodes) if (!visit(child, next, deeper, hush, inside)) return false;
      }
      return true;
    }
    // Past the bounds above, what was read so far, marked: the core says there is more. `skipped`: controls alone were
    // read from some point on.
    // Rows inside a frame say whose they are, whether the walk began in one (`--within`) or came to it.
    if (start.ownerDocument && start.ownerDocument !== document) inFrame = start.ownerDocument.defaultView.origin;
    const cut = !visit(start, 0, 0, false, true);
    return reply({ ok: true, nodes, cut, skipped });
  }

  // What a snapshot calls a node: its role and name, as `nodes` carry them.
  const callOf = (node) => {
    if (node.nodeType === 3) return ["text", clip(node.data)];
    const role = roleOf(node);
    return [role, nameOf(node, role)];
  };
  // Whether a node still reads as the agent was shown it (`said`: { role, name }, as the core got them).
  const reads = (node, said) => {
    const [role, name] = callOf(node);
    return role === said.role && whole("", name) === said.name;
  };
  const parentOf = (node) => node.parentElement || (node.parentNode && node.parentNode.host) ||
    (node.parentNode && node.parentNode.nodeType === 9 && node.ownerDocument.defaultView.frameElement) || null;
  // A node's own element: a text's is the one it is in (through a shadow root, its host).
  const elementOf = (node) => (node.nodeType === 1 ? node : parentOf(node));
  // Whether a snapshot of the page would list the node: visible, and nothing it is in hidden. Not whether it has a box:
  // the options of a closed select have none.
  function shows(node) {
    const el = elementOf(node);
    if (!el || computed(el).visibility !== "visible") return false;
    for (let at = el; at; at = parentOf(at)) if (gone(at) || computed(at).display === "none") return false;
    return true;
  }
  // The one shown element that reads as `said`, or null when there is none or more than one.
  function onlyOne(said) {
    let only = null;
    let seen = 0;
    const visit = (root) => {
      for (const el of root.querySelectorAll("*")) {
        if (++seen > MAX_NODES) return false;
        if (el.shadowRoot && !visit(el.shadowRoot)) return false;
        if (el.localName === "iframe") {
          const inner = frameDoc(el);
          if (inner && !visit(inner)) return false;
        }
        if (roleOf(el) !== said.role || !reads(el, said) || !shows(el)) continue;
        if (only) return false;
        only = el;
      }
      return true;
    };
    return visit(document) && only ? refOf(only) : null;
  }
  const disabled = (el) => el.matches(":disabled") || el.getAttribute("aria-disabled") === "true";

  // One look of a wait. Text is searched in what `text` shows, in any case, with white space as one space, and answered
  // as the words around each place it was found: the core looks again in them once they are redacted, so a wait tells
  // nothing that a read would not.
  function until(want) {
    if (typeof want.text === "string") {
      const text = pageText(document.body || document.documentElement).replace(/\s+/g, " ");
      const wanted = new RegExp(want.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu");
      const found = [];
      for (const match of text.matchAll(wanted)) {
        const start = text.lastIndexOf(" ", match.index) + 1;
        const end = text.indexOf(" ", match.index + match[0].length);
        const around = text.slice(start, end < 0 ? text.length : end);
        if (around.length <= 4096) found.push(around);
        if (found.length >= 100) break;
      }
      return { found };
    }
    if (want.gone) {
      const found = lookup(String(want.gone));
      return { gone: Boolean(found.error) || !shows(found.node) || !reads(found.node, want.said || {}) };
    }
    if (want.ref) {
      const found = lookup(String(want.ref));
      if (found.error) return found;
      return { ready: shows(found.node) && !disabled(elementOf(found.node)) };
    }
    return {};
  }

  // Whether rect `b` shows inside `area` by more than the pixel rounding a box gets: a neighbour on the same
  // line only touches it.
  function overlaps(b, area) {
    return b.right > area[0] + 1 && b.bottom > area[1] + 1 && b.left < area[0] + area[2] - 1 &&
      b.top < area[1] + area[3] - 1;
  }

  // Frames whose document this page cannot read (another origin, or none at all) that show inside `area`: a
  // picture of them would show another site. Readable frames are searched in turn, whatever their position.
  // A frame or secret field inside a closed shadow root is out of any script's reach and not counted, here or in
  // `secretFields`, and no script can tell reliably that a page has one: so every picture or PDF of a page that is not
  // local waits for the person's Allow for that site (`Class::Pictures`).
  function foreignFrames(doc, area) {
    let count = 0;
    const visit = (root) => {
      for (const el of root.querySelectorAll("*")) {
        if (el.shadowRoot) visit(el.shadowRoot);
        if (!["iframe", "frame", "object", "embed"].includes(el.localName)) continue;
        const b = el.getBoundingClientRect();
        if (b.width < 1 || b.height < 1 || computed(el).visibility !== "visible") continue;
        let inner = null;
        try { inner = el.contentDocument; } catch (e) { inner = null; }
        if (inner) { count += foreignFrames(inner, null); continue; }
        if (area && !overlaps(b, area)) continue;
        count += 1;
      }
    };
    visit(doc);
    return count;
  }

  // Secret fields that show inside `area` as typed (a password field shows dots), in this document or a frame it
  // can read: a picture would show their value. Counted without reading it.
  function secretFields(doc, area) {
    let count = 0;
    const visit = (root) => {
      for (const el of root.querySelectorAll("*")) {
        if (el.shadowRoot) visit(el.shadowRoot);
        const frame = ["iframe", "frame", "object"].includes(el.localName);
        if (!frame && !secret(el)) continue;
        const b = el.getBoundingClientRect();
        const style = el.ownerDocument.defaultView.getComputedStyle(el);
        if (b.width < 1 || b.height < 1 || style.visibility !== "visible") continue;
        // A password field shows dots, unless the page unmasked it.
        if (!frame && el.localName === "input" && el.type === "password" && (style.webkitTextSecurity || "disc") !== "none") continue;
        if (area && !overlaps(b, area)) continue;
        if (!frame) { count += 1; continue; }
        let inner = null;
        try { inner = el.contentDocument; } catch (e) { inner = null; }
        if (inner) count += secretFields(inner, null);
      }
    };
    visit(doc);
    return count;
  }

  // Console errors the capture script kept (it keeps the latest, so this can fall when old ones go).
  // ponytail: counted from the ring; a running total in `capture.js` would never fall.
  function consoleErrors() {
    const kept = Object.getOwnPropertyDescriptor(globalThis, "__perchCapture");
    if (!kept || !kept.value) return undefined;
    return kept.value.console.entries.filter((e) => ["error", "exception", "rejection"].includes(e.level)).length;
  }
  const where = () => ({ doc: state.doc, url: location.href, title: document.title, ready: document.readyState,
    errors: consoleErrors() });
  if (request.verb === "where") return reply(Object.assign({ ok: true }, where()));

  // One action by ref, with the DOM's own events (`synthetic`: a page that checks `isTrusted` may ignore them).
  // Nothing here calls `focus()`: WebKit hands the page the window's keyboard when a script focuses an element
  // (measured), and the person's keyboard stays where it is. `focus` and Tab move an agent's own focus, kept in this
  // world for the document, with the focus events a real move fires; `type` and `press` without a ref go to it.
  // `KeyboardEvent.code` and the legacy `keyCode` of a key name or a character (US layout), as WebKit reports them.
  const CODES = { "-": "Minus", "=": "Equal", "[": "BracketLeft", "]": "BracketRight", "\\": "Backslash", ";": "Semicolon",
    "'": "Quote", ",": "Comma", ".": "Period", "/": "Slash", "`": "Backquote", " ": "Space" };
  const KEYCODES = { Backspace: 8, Tab: 9, Enter: 13, Escape: 27, " ": 32, PageUp: 33, PageDown: 34, End: 35, Home: 36,
    ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Delete: 46, ";": 186, "=": 187, ",": 188, "-": 189,
    ".": 190, "/": 191, "`": 192, "[": 219, "\\": 220, "]": 221, "'": 222 };
  const codeOf = (name) => {
    if (/^[a-z]$/i.test(name)) return "Key" + name.toUpperCase();
    if (/^[0-9]$/.test(name)) return "Digit" + name;
    if (CODES[name]) return CODES[name];
    return /^(Enter|Tab|Escape|Backspace|Delete|Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown|F([1-9]|1[0-2]))$/.test(name) ? name : "";
  };
  const keyCodeOf = (name) => {
    if (KEYCODES[name] !== undefined) return KEYCODES[name];
    const f = /^F([1-9]|1[0-2])$/.exec(name);
    if (f) return 111 + Number(f[1]);
    return /^[a-z0-9]$/i.test(name) ? name.toUpperCase().charCodeAt(0) : 0;
  };

  // A navigation checks where the page is and goes in the same step.
  function act() {
    const before = where();
    const refuse = (error, more) => reply(Object.assign({ ok: false, error, mayHaveStarted: false }, more));
    const bare = (url) => String(url).split("#")[0];
    if (request.origin && location.origin !== request.origin) return refuse("origin_changed");
    if (request.expectHref && bare(location.href) !== bare(request.expectHref)) return refuse("expected_url_mismatch");
    let el = null;
    if (request.ref) {
      const found = lookup(String(request.ref));
      const said = request.said;
      const match = () => (said ? { match: onlyOne(said) } : {});
      if (found.error) return refuse(found.error, found.error === "stale_ref" ? match() : {});
      el = found.node;
      // The element is there and reads something else (a list that reuses its rows, say): not what the agent chose.
      if (said && !reads(el, said)) {
        const [role, name] = callOf(el);
        return refuse("stale_ref", Object.assign({ now: { role, name } }, match()));
      }
      // Words are acted on through the element they are in.
      el = elementOf(el);
    }
    // Where `drag` lets go: found and checked as the first element is.
    let to = null;
    if (request.to) {
      const found = lookup(String(request.to));
      if (found.error) return refuse(found.error);
      to = elementOf(found.node);
      if (request.saidTo && !reads(found.node, request.saidTo)) return refuse("stale_ref");
    }
    const done = (emulated) => reply({ ok: true, synthetic: true, before, emulated });
    let view = document.defaultView;
    const center = (node) => {
      const b = node.getBoundingClientRect();
      return { clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 };
    };
    const modifiers = (list) => ({ shiftKey: list.includes("Shift"), ctrlKey: list.includes("Control"),
      altKey: list.includes("Alt"), metaKey: list.includes("Meta") });
    // `at`: a point of the page's own (a drag's, a click's); else the middle of the element.
    const mouse = (node, type, extra, at) => {
      const Kind = type.startsWith("pointer") ? view.PointerEvent || view.MouseEvent : view.MouseEvent;
      const button = extra && extra.button || 0;
      node.dispatchEvent(new Kind(type, Object.assign({ bubbles: !type.endsWith("enter"), cancelable: true,
        composed: true, view, button, buttons: type.endsWith("down") ? (button === 2 ? 2 : 1) : 0 }, at || center(node),
        extra)));
    };
    // What is on top at a point, through open shadow roots.
    // `x`, `y`: in the page's viewport; what is there, through open shadow roots and the frames this script reads.
    const topAt = (x, y) => {
      let doc = document, ox = 0, oy = 0, hit = null;
      for (let depth = 0; depth <= MAX_FRAME_DEPTH + 1; depth++) {
        const px = x - ox, py = y - oy;
        hit = doc.elementFromPoint(px, py);
        for (let inner = hit && hit.shadowRoot && hit.shadowRoot.elementFromPoint(px, py); inner && inner !== hit;
          inner = hit.shadowRoot && hit.shadowRoot.elementFromPoint(px, py)) hit = inner;
        const next = hit && frameDoc(hit);
        if (!next) break;
        const at = offsetOf(next);
        ox = at.x; oy = at.y; doc = next;
      }
      return hit;
    };
    const inside = (node, outer) => {
      for (let n = node; n; n = n.parentNode || n.host || (n.nodeType === 9 && n.defaultView && n.defaultView.frameElement)) {
        if (n === outer) return true;
      }
      return false;
    };
    // Where a click on `node` lands: its middle, scrolled into view, with what covers it named when it is not the
    // element or something inside it. A box too small to click (a hidden checkbox) is clicked through its label.
    const aim = (node) => {
      const hidden = node.localName === "input" && ["checkbox", "radio"].includes((node.type || "").toLowerCase());
      const label = hidden && node.labels && node.labels[0];
      const target = label && (node.offsetWidth < 4 || node.offsetHeight < 4 || computed(node).opacity === "0")
        ? label : node;
      target.scrollIntoView({ block: "nearest", inline: "nearest" });
      const box = Array.from(target.getClientRects()).find((r) => r.width > 0 && r.height > 0);
      if (!box) return { error: "not_in_view" };
      const left = Math.max(box.left, 0), right = Math.min(box.right, view.innerWidth);
      const top = Math.max(box.top, 0), bottom = Math.min(box.bottom, view.innerHeight);
      if (right <= left || bottom <= top) return { error: "not_in_view" };
      const x = (left + right) / 2, y = (top + bottom) / 2;
      // In the page's viewport, which a frame's is inside of: the frame itself may show only part of it.
      const at = target.ownerDocument === document ? { x: 0, y: 0 } : offsetOf(target.ownerDocument);
      const tx = x + at.x, ty = y + at.y;
      if (tx < 0 || ty < 0 || tx > innerWidth || ty > innerHeight) return { error: "not_in_view" };
      const hit = topAt(tx, ty);
      const owner = hit && hit.closest && hit.closest("label");
      if (hit && !inside(hit, target) && !(owner && owner.control === node)) {
        const [role, name] = callOf(hit);
        return { error: "covered", covering: { role, name } };
      }
      return { x, y, tx, ty, hit, target };
    };
    // Whether real input would do what a person's would and nothing more: no menu, picker or drag session opens.
    const plainHit = (node, hit) => {
      for (let n = hit || node; n && n.nodeType === 1; n = n.parentNode || n.host) {
        const tag = n.localName, type = (n.type || "").toLowerCase();
        if (["select", "option", "audio", "video", "object", "embed"].includes(tag)) return false;
        // A frame this script cannot read is a closed box: real input is not aimed into it.
        if ((tag === "iframe" || tag === "frame") && !frameDoc(n)) return false;
        if (tag === "input" && ["file", "color", "date", "time", "datetime-local", "month", "week"].includes(type)) return false;
        if (tag === "a" && n.hasAttribute("href") && n.target && n.target !== "_self") return false;
        if (tag === "input" && n.hasAttribute("list")) return false;
        // A label opens what it is for: a picker too.
        if (tag === "label" && n.control && n.control !== node && !plainHit(n.control, null)) return false;
      }
      return true;
    };
    // A page that swaps what is under a checked point for a picker before the window's real click lands gets no
    // pop-up: its default action is stopped for a moment, in the capture phase, for what opens one.
    // ponytail: best effort (a page's own earlier capture listener can stop ours); the file chooser is denied in the window.
    const guardPickers = () => {
      const stop = (event) => {
        const node = event.target;
        // Only the real input's own events: a page's script that clicks its own file field goes on to the window's denial.
        if (event.isTrusted && node && node.nodeType === 1 && !plainHit(node, null)) event.preventDefault();
      };
      const types = ["mousedown", "click", "keydown"];
      for (const type of types) view.addEventListener(type, stop, true);
      setTimeout(() => { for (const type of types) view.removeEventListener(type, stop, true); }, 2000);
    };
    const dragsNatively = (node) => !!node.closest("[draggable='true'],a[href],img,svg image");
    const mouseKinds = ["pointerover", "pointerenter", "mouseover", "pointerdown", "mousedown", "pointerup", "mouseup"];
    const fire = (node, type, init) => node.dispatchEvent(type === "input" || type === "beforeinput"
      ? new view.InputEvent(type, Object.assign({ bubbles: true, cancelable: type === "beforeinput", composed: true }, init))
      : new view.Event(type, { bubbles: true }));
    const fileInput = (node) => node && node.localName === "input" && (node.type || "").toLowerCase() === "file";
    const editable = (node) => {
      if (!node || node.nodeType !== 1) return false;
      if (node.isContentEditable) return true;
      if (node.localName === "textarea") return !node.readOnly && !node.disabled;
      return node.localName === "input" && !node.readOnly && !node.disabled &&
        !["checkbox", "radio", "file", "button", "submit", "reset", "image", "range", "color", "hidden"]
          .includes((node.type || "").toLowerCase());
    };
    const setValue = (node, value) => {
      const proto = node.localName === "textarea" ? view.HTMLTextAreaElement.prototype : view.HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(node, value);
    };
    // Text into a field at its caret, as typing would put it.
    const insert = (node, text) => {
      if (node.isContentEditable) {
        // No caret without focus: the text goes at the end, as an input event says.
        node.append(text);
        fire(node, "input", { inputType: "insertText", data: text });
        return;
      }
      fire(node, "beforeinput", { inputType: "insertText", data: text });
      let start = node.value.length, end = start;
      try { start = node.selectionStart ?? start; end = node.selectionEnd ?? end; } catch (e) { /* no caret (email) */ }
      setValue(node, node.value.slice(0, start) + text + node.value.slice(end));
      try { node.setSelectionRange(start + text.length, start + text.length); } catch (e) { /* no caret */ }
      fire(node, "input", { inputType: "insertText", data: text });
    };
    const key = (node, type, name, mods) => node.dispatchEvent(new view.KeyboardEvent(type, Object.assign({ key: name,
      code: codeOf(name), keyCode: keyCodeOf(name), which: keyCodeOf(name), bubbles: true, cancelable: true,
      composed: true }, mods)));
    const focusable = (doc) => Array.from(doc.querySelectorAll(
      "a[href],button,input,select,textarea,[tabindex],[contenteditable='true']"))
      .filter((n) => !disabled(n) && n.tabIndex >= 0 && n.getClientRects().length);
    const kept = state.agentFocus && state.agentFocus.deref();
    const focused = kept && kept.isConnected ? kept : activeOf(document);
    const target = el || focused;
    // What events and constructors are the element's own window's: a frame's.
    view = viewOf(target || document);
    const moveFocus = (next) => {
      if (focused && focused !== next && focused !== focused.ownerDocument.body) {
        focused.dispatchEvent(new view.FocusEvent("blur", { relatedTarget: next }));
        focused.dispatchEvent(new view.FocusEvent("focusout", { bubbles: true, relatedTarget: next }));
      }
      state.agentFocus = new WeakRef(next);
      next.dispatchEvent(new view.FocusEvent("focus", { relatedTarget: focused }));
      next.dispatchEvent(new view.FocusEvent("focusin", { bubbles: true, relatedTarget: focused }));
    };
    const went = () => reply({ ok: true, synthetic: false, before });
    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const shownNode = (n) => n.getClientRects().length > 0 && computed(n).visibility !== "hidden";
    // A list that is not a <select>: opened with the page's own click, the option found by its text and chosen, or
    // nothing chosen and the list closed again. Async: the page draws its list when it likes.
    async function chooseCustom() {
      const values = (request.values || []).map(String);
      const popup = el.hasAttribute("aria-haspopup") || el.hasAttribute("aria-expanded") ||
        ["combobox", "listbox", "menu", "menubutton"].includes((el.getAttribute("role") || "").toLowerCase());
      if (!popup) return refuse("not_a_select");
      if (disabled(el)) return refuse("disabled");
      if (secret(el) && !request.secretOk) return refuse("secret_field");
      if (values.length !== 1) return refuse("no_option");
      // Lists already showing before the click are another widget's (a sidebar with the same words), not this one's.
      const baseline = new Set();
      const lists = () => {
        const ids = (el.getAttribute("aria-controls") || el.getAttribute("aria-owns") || "").split(/\s+/)
          .map((id) => id && el.ownerDocument.getElementById(id)).filter(Boolean);
        if (ids.length) return ids;
        const own = (el.getAttribute("role") || "") === "listbox" ? [el] : [];
        return own.concat(Array.from(el.ownerDocument.querySelectorAll("[role=listbox],[role=menu]")))
          .filter((list) => !baseline.has(list));
      };
      const optionsNow = () => {
        const found = [];
        for (const list of lists()) {
          if (!shownNode(list)) continue;
          let options = Array.from(list.querySelectorAll("[role=option],[role=menuitem],[role=menuitemradio],[role=menuitemcheckbox]"));
          if (!options.length) options = Array.from(list.querySelectorAll("li"));
          for (const option of options) if (shownNode(option) && !found.includes(option)) found.push(option);
        }
        return found;
      };
      const label = (o) => (o.getAttribute("aria-label") || o.textContent || "").trim().replace(/\s+/g, " ");
      const press = (node, flags) => {
        const at = center(node);
        for (const type of mouseKinds.slice(3)) mouse(node, type, flags, at);
        mouse(node, "click", flags, at);
      };
      // A combobox that does not say it is open is opened by clicking it, whatever else is on the page.
      const opened = el.getAttribute("aria-expanded") !== "true";
      if (opened) {
        for (const list of el.ownerDocument.querySelectorAll("[role=listbox],[role=menu]")) if (shownNode(list)) baseline.add(list);
        press(el);
        for (let tries = 0; tries < 20 && !optionsNow().length; tries++) await pause(50);
      }
      const options = optionsNow();
      const wanted = values[0].trim().replace(/\s+/g, " ");
      const choice = options.find((o) => label(o) === wanted || o.getAttribute("data-value") === wanted)
        || options.find((o) => label(o).toLowerCase() === wanted.toLowerCase());
      if (!choice || disabled(choice)) {
        const names = options.map(label).filter(Boolean).slice(0, 30);
        // A list that was open already is left as found, and said to be.
        if (!opened) return reply({ ok: false, error: choice ? "disabled" : "no_option", mayHaveStarted: false, options: names, open: true });
        if (opened) {
          key(el, "keydown", "Escape", {}); key(el, "keyup", "Escape", {});
          await pause(100);
          if (el.getAttribute("aria-expanded") === "true" || optionsNow().length) { press(el); await pause(100); }
          // A list that closes only on a click elsewhere: that too.
          if (el.getAttribute("aria-expanded") === "true" || optionsNow().length) { press(el.ownerDocument.body); await pause(100); }
          // A list that stays open is said so: the page was changed and the agent must look.
          if (el.getAttribute("aria-expanded") === "true" || optionsNow().length) {
            return reply({ ok: false, error: choice ? "disabled" : "no_option", mayHaveStarted: true, options: names, open: true });
          }
        }
        return refuse(choice ? "disabled" : "no_option", { options: names });
      }
      choice.scrollIntoView({ block: "nearest", inline: "nearest" });
      press(choice);
      await pause(100);
      return done();
    }

    switch (request.action) {
      case "click": {
        if (disabled(el)) return refuse("disabled");
        // A file field, or a label for one (a click inside it activates the field).
        const label = el.closest("label");
        if (fileInput(el) || (label && fileInput(label.control))) return refuse("file_chooser");
        const mods = Array.isArray(request.modifiers) ? request.modifiers : [];
        // The second click of a double click, asked after the window sent the first: once the page has handled that
        // one, the same element must be under the same point and still plain; else nothing more is sent (a page that
        // swapped in a picker gets no click). Async: the first click reaches the page when it does.
        // ponytail: a page that swaps the element later than its own click handler (a timer) is not seen.
        if (request.recheck) {
          return (async () => {
            for (let tries = 0; tries < 30 && !state.first; tries++) await pause(50);
            const there = request.recheck;
            const again = state.first ? aim(el) : { error: "moved" };
            if (!request.native || again.error || !plainHit(el, again.hit) ||
                Math.abs(again.tx - there.x) > 1 || Math.abs(again.ty - there.y) > 1) {
              return reply({ ok: false, error: "moved", mayHaveStarted: true });
            }
            guardPickers();
            return reply({ ok: true, plan: { kind: "click", x: again.tx, y: again.ty, clicks: 2, from: 2, modifiers: mods }, before });
          })();
        }
        const aimed = aim(el);
        if (aimed.error) return refuse(aimed.error, aimed);
        const clicks = request.clicks === 2 ? 2 : 1;
        const right = request.button === "right";
        // Real input (the window's, when it has it): a menu a right click or Control-click opens, a picker or a
        // new window (Meta) would open over the person's screen, so those stay the page's own events.
        const real = request.native && !right && !mods.includes("Control") && !mods.includes("Meta") &&
          plainHit(el, aimed.hit);
        if (real) {
          guardPickers();
          if (clicks === 2) {
            // What the second click waits for: the page's own handling of the first (a real one, `isTrusted`).
            state.first = 0;
            const mark = (event) => { if (event.isTrusted) { state.first = 1; view.removeEventListener("click", mark, true); } };
            view.addEventListener("click", mark, true);
            setTimeout(() => view.removeEventListener("click", mark, true), 3000);
          }
          return reply({ ok: true, plan: { kind: "click", x: aimed.tx, y: aimed.ty, clicks, modifiers: mods }, before });
        }
        const flags = modifiers(mods), at = { clientX: aimed.x, clientY: aimed.y };
        const pressed = (n) => {
          for (const type of n === 1 ? mouseKinds : mouseKinds.slice(3)) {
            const step = type.endsWith("down") || type.endsWith("up") ? { button: right ? 2 : 0, detail: n } : { detail: n };
            mouse(aimed.target, type, Object.assign(step, flags), at);
          }
        };
        if (right) {
          pressed(1);
          mouse(aimed.target, "contextmenu", Object.assign({ button: 2 }, flags), at);
          return done();
        }
        for (let n = 1; n <= clicks; n++) {
          pressed(n);
          if (n === 1 && clicks === 1 && !mods.length) el.click();
          else mouse(aimed.target, "click", Object.assign({ detail: n }, flags), at);
        }
        if (clicks === 2) mouse(aimed.target, "dblclick", Object.assign({ detail: 2 }, flags), at);
        return done();
      }
      case "drag": {
        if (!to) return refuse("bad_request");
        if (disabled(el)) return refuse("disabled");
        const from = aim(el);
        if (from.error) return refuse(from.error, from);
        // Scrolling to the destination can move the source: it must still be under the point it was measured at.
        const target = aim(to);
        if (target.error) return refuse(target.error, target);
        const still = topAt(from.tx, from.ty);
        if (!still || !inside(still, from.target)) return refuse("not_in_view");
        // Real input drags what a page follows with mouse moves; a link, an image or a draggable element would start
        // WebKit's own drag session, which has no place to be shown here, so those get the DOM's drag events.
        if (request.native && !dragsNatively(el) && plainHit(el, from.hit)) {
          return reply({ ok: true, plan: { kind: "drag", from: { x: from.tx, y: from.ty }, to: { x: target.tx, y: target.ty } }, before });
        }
        // The page's own events need both ends in one document.
        if (el.ownerDocument !== to.ownerDocument) return refuse("not_in_view");
        const offx = from.tx - from.x, offy = from.ty - from.y;
        const a = { clientX: from.x, clientY: from.y }, b = { clientX: target.x, clientY: target.y };
        if (el.closest("[draggable='true']")) {
          const data = new view.DataTransfer();
          const dragEvent = (node, type, at) => node.dispatchEvent(new view.DragEvent(type, Object.assign({ bubbles: true,
            cancelable: true, composed: true, view, dataTransfer: data }, at)));
          mouse(from.target, "pointerdown", {}, a); mouse(from.target, "mousedown", {}, a);
          dragEvent(from.target, "dragstart", a);
          dragEvent(target.target, "dragenter", b);
          dragEvent(target.target, "dragover", b);
          dragEvent(target.target, "drop", b);
          dragEvent(from.target, "dragend", b);
          mouse(target.target, "pointerup", {}, b); mouse(target.target, "mouseup", {}, b);
          return done();
        }
        mouse(from.target, "pointerdown", {}, a); mouse(from.target, "mousedown", {}, a);
        for (let step = 1; step <= 8; step++) {
          const along = { clientX: a.clientX + (b.clientX - a.clientX) * step / 8, clientY: a.clientY + (b.clientY - a.clientY) * step / 8 };
          const over = topAt(along.clientX + offx, along.clientY + offy) || target.target;
          mouse(over, "pointermove", { buttons: 1 }, along); mouse(over, "mousemove", { buttons: 1 }, along);
        }
        mouse(target.target, "pointerup", {}, b); mouse(target.target, "mouseup", {}, b);
        return done();
      }
      case "hover":
        for (const type of ["pointerover", "pointerenter", "mouseover", "mouseenter", "pointermove", "mousemove"]) mouse(el, type);
        return done();
      case "focus":
        if (disabled(el) || !(el.tabIndex >= 0 || editable(el))) return refuse("not_focusable");
        el.scrollIntoView({ block: "nearest", inline: "nearest" });
        moveFocus(el);
        return done("focus");
      case "fill": {
        if (!editable(el)) return refuse("not_editable");
        if (secret(el) && !request.secretOk) return refuse("secret_field");
        if (el.isContentEditable) {
          el.textContent = String(request.text);
          fire(el, "input", { inputType: "insertReplacementText", data: String(request.text) });
        } else {
          setValue(el, String(request.text));
          fire(el, "input", { inputType: "insertReplacementText", data: String(request.text) });
          fire(el, "change");
        }
        return done();
      }
      case "type": {
        if (!target || target === target.ownerDocument.body || target === target.ownerDocument.documentElement) return refuse("nothing_focused");
        if (!editable(target)) return refuse("not_editable");
        if (secret(target) && !request.secretOk) return refuse("secret_field");
        let emulated;
        const at = location.href;
        let typed = 0;
        // The page's own handlers run on every key: one may send it elsewhere (a single-page route), remove the field
        // or make it a secret one. Before each key and each write, nothing is typed into what it became.
        const stop = (error) => reply({ ok: false, error, mayHaveStarted: true, typed });
        const changed = () => location.href !== at || !target.isConnected ? "navigated"
          : !editable(target) ? "not_editable" : secret(target) && !request.secretOk ? "secret_field" : null;
        for (const ch of String(request.text)) {
          if (typed > 0 && changed()) return stop(changed());
          typed++;
          const name = ch === "\n" ? "Enter" : ch;
          if (!key(target, "keydown", name, {})) continue;
          if (changed()) return stop(changed());
          if (ch === "\n" && target.localName === "input") {
            if (target.form) { target.form.requestSubmit(); emulated = "submit"; }
          } else {
            insert(target, ch);
          }
          key(target, "keyup", name, {});
        }
        if (!target.isContentEditable) fire(target, "change");
        return done(emulated);
      }
      case "press": {
        // Modifiers, then the key; "+" itself is the key of "+" and "Shift++".
        const spec = String(request.key);
        const plus = spec === "+" || spec.endsWith("++");
        const parts = (plus ? spec.slice(0, -1) : spec).split("+").filter(Boolean);
        let name = plus ? "+" : parts.pop();
        if (name === "Space") name = " ";
        const mods = { shiftKey: parts.includes("Shift"), ctrlKey: parts.includes("Control"), altKey: parts.includes("Alt"),
          metaKey: parts.includes("Meta") };
        const node = target || document.body;
        const plain = !mods.ctrlKey && !mods.metaKey && !mods.altKey;
        // On a page that is not local, a secret field hears no key but Tab, which only moves on.
        if (secret(node) && !request.secretOk && !(plain && name === "Tab")) return refuse("secret_field");
        // Real keys (the window's, when it has them) move carets and sliders as a person's do. Tab moves the page's own
        // focus here and stays the DOM's: the window's key view loop must not leave the page.
        // Never with Control or Meta (the pasteboard and the browser's own shortcuts), nor at what opens a menu or picker.
        if (request.native && name !== "Tab" && !mods.ctrlKey && !mods.metaKey && node !== node.ownerDocument.body &&
            node !== node.ownerDocument.documentElement && plainHit(node, null)) {
          if (node !== node.ownerDocument.activeElement) node.focus({ preventScroll: true });
          // The key goes to whatever holds the focus: only when that is the element checked, and as plain.
          if (node.ownerDocument.activeElement === node) {
            guardPickers();
          return reply({ ok: true, plan: { kind: "press", key: name, modifiers: parts }, before });
          }
        }
        let emulated;
        if (key(node, "keydown", name, mods)) {
          if (plain && name === "Enter" && node.localName === "input" && node.form) {
            node.form.requestSubmit(); emulated = "submit";
          } else if (plain && (name === "Enter" || name === " ") && ["button", "a", "summary"].includes(node.localName)) {
            node.click(); emulated = "click";
          } else if (plain && name === "Tab") {
            const all = focusable(node.ownerDocument);
            const at = all.indexOf(node);
            const next = at < 0 ? all[mods.shiftKey ? all.length - 1 : 0]
              : all[(at + (mods.shiftKey ? all.length - 1 : 1)) % all.length];
            if (next) { moveFocus(next); emulated = "focus"; }
          } else if (plain && name === "Backspace" && editable(node) && !node.isContentEditable && node.value) {
            setValue(node, node.value.slice(0, -1)); fire(node, "input", { inputType: "deleteContentBackward" });
            emulated = "delete";
          } else if (plain && [...name].length === 1 && editable(node)) {
            insert(node, mods.shiftKey ? name.toUpperCase() : name); emulated = "insert";
          }
        }
        key(node, "keyup", name, mods);
        return done(emulated);
      }
      case "select": {
        if (el.localName !== "select") return chooseCustom();
        if (disabled(el)) return refuse("disabled");
        if (secret(el) && !request.secretOk) return refuse("secret_field");
        const values = (request.values || []).map(String);
        if (!el.multiple && values.length !== 1) return refuse("no_option");
        const options = Array.from(el.options);
        const chosen = values.map((v) => options.find((o) => o.value === v) || options.find((o) => o.label.trim() === v.trim()));
        if (chosen.some((o) => !o || o.disabled)) return refuse("no_option");
        for (const option of options) option.selected = chosen.includes(option);
        fire(el, "input"); fire(el, "change");
        return done();
      }
      case "check": case "uncheck": {
        const want = request.action === "check";
        const native = el.localName === "input" && ["checkbox", "radio"].includes((el.type || "").toLowerCase());
        const role = (el.getAttribute("role") || "").toLowerCase();
        if (!native && !["checkbox", "switch", "radio", "menuitemcheckbox"].includes(role)) return refuse("not_checkable");
        if (!want && ((native && el.type.toLowerCase() === "radio") || role === "radio")) return refuse("not_checkable");
        if (disabled(el)) return refuse("disabled");
        const checked = native ? el.checked : el.getAttribute("aria-checked") === "true";
        if (checked !== want) el.click();
        return done();
      }
      case "scroll": {
        if (!request.direction) { el.scrollIntoView({ block: "center", inline: "nearest" }); return done(); }
        const scroller = el || document.scrollingElement || document.documentElement;
        const across = request.direction === "left" || request.direction === "right";
        const step = request.pixels || Math.round((across ? innerWidth : innerHeight) * 0.8);
        const sign = request.direction === "up" || request.direction === "left" ? -1 : 1;
        scroller.scrollBy(across ? { left: sign * step } : { top: sign * step });
        return done();
      }
      case "goto": {
        let url;
        try { url = new URL(String(request.url)); } catch (e) { return refuse("bad_request"); }
        if (url.protocol !== "http:" && url.protocol !== "https:") return refuse("bad_request");
        if (url.origin !== request.destination) return refuse("bad_request");
        location.assign(url.href);
        return went();
      }
      // The window sets the size and appearance; nothing happens in the page (its effects are what moved).
      case "viewport": return reply({ ok: true, synthetic: false, before });
      case "back": history.back(); return went();
      case "forward": history.forward(); return went();
      case "reload": location.reload(); return went();
      case "upload": {
        if (!fileInput(el)) return refuse("not_a_file_input");
        if (disabled(el)) return refuse("disabled");
        const list = Array.isArray(request.files) ? request.files : request.file ? [request.file] : [{}];
        if (list.length > 1 && !el.multiple) return refuse("not_multiple");
        const transfer = new view.DataTransfer();
        for (const file of list) {
          const raw = atob(String(file.data || ""));
          const bytes = new Uint8Array(raw.length);
          for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
          transfer.items.add(new view.File([bytes], String(file.name || "file"), { type: String(file.type || "") }));
        }
        el.files = transfer.files;
        fire(el, "input"); fire(el, "change");
        return done();
      }
    }
    return refuse("bad_request");
  }
  if (request.verb === "act") return act();

  // A read the window pinned to the site it showed (`at`; "null" for none): a page that went elsewhere since, a
  // redirect the window has not seen yet, is not read.
  if (typeof request.at === "string" && location.origin !== request.at) return fail("origin_changed");

  // What the capture script (`browser_agent/capture.js`) kept in this same world since the document started; a window
  // that runs none (an older Perch) has nothing.
  if (request.verb === "console" || request.verb === "network") {
    const kept = Object.getOwnPropertyDescriptor(globalThis, "__perchCapture");
    if (!kept || !kept.value) return fail("no_capture");
    const ring = kept.value[request.verb];
    return reply({ ok: true, entries: ring.entries.slice(), dropped: ring.dropped });
  }
  // `whole`: what a PDF of the whole page would show, frames and secret fields anywhere in it.
  if (request.verb === "box" && request.whole === true) {
    return reply({ ok: true, foreign: foreignFrames(document, null), secrets: secretFields(document, null) });
  }
  if (request.verb === "box") {
    const viewport = [innerWidth, innerHeight];
    let area = [0, 0, innerWidth, innerHeight];
    // `area`: a window counting again over the box it pictured.
    if (Array.isArray(request.area)) area = request.area.slice(0, 4).map(Number);
    else if (request.element) {
      const found = lookup(String(request.element));
      if (found.error) return fail(found.error);
      area = box(found.node);
    }
    return reply({ ok: true, box: area, viewport, foreign: foreignFrames(document, area),
      secrets: secretFields(document, area) });
  }
  // Design mode (browser notes): the person points at the page's still picture while the page view is hidden, so the
  // page gets no event at all. The window asks which element is at a point (`point`), walks focusable elements with
  // Tab (`focusable`), and reads what a note keeps of the picked one (`details`). The core checks it all again
  // (`browser_notes::check_element`).
  const NOTE_STYLES = ["display", "position", "width", "height", "margin", "padding", "color", "background-color",
    "font-family", "font-size", "font-weight", "line-height", "text-align", "border", "border-radius", "box-shadow",
    "opacity", "z-index", "gap", "flex-direction", "justify-content", "align-items"];
  const NOTE_ATTRIBUTES = new Set(["id", "class", "name", "type", "role", "href", "src", "alt", "title", "placeholder",
    "for", "rel", "target", "lang", "dir", "tabindex", "width", "height", "colspan", "rowspan", "disabled", "checked",
    "selected", "readonly", "required", "autocomplete", "data-testid", "data-test", "data-cy",
    "data-inspector-relative-path", "data-inspector-line", "data-inspector-column", "data-v-inspector"]);
  // A first pass only: the core's `secret_name` (browser_notes.rs) is the authority, with a longer word list.
  const SECRET_NAME = /token|secret|passw|auth|session|csrf|xsrf|nonce|api.?key|signature|credential/;

  const SECRET_KEEPS = new Set(["id", "name", "type", "autocomplete", "data-testid", "data-test", "data-cy"]);
  function noteAttributes(el) {
    const out = {};
    for (const attribute of el.attributes) {
      const name = attribute.name.toLowerCase();
      if (!(NOTE_ATTRIBUTES.has(name) || /^aria-[a-z-]+$/.test(name)) || SECRET_NAME.test(name)) continue;
      if (name === "value") continue;
      // A secret field keeps only what names it: any other attribute can mirror its value (aria-valuetext).
      if (secret(el) && !SECRET_KEEPS.has(name)) continue;
      out[name] = attribute.value.slice(0, 300);
    }
    return out;
  }

  // A selector a person (or agent) can find the element by: its id when that is unique, else up to five steps of
  // tag and position.
  function selectorOf(el) {
    const steps = [];
    for (let at = el; at && at.nodeType === 1 && steps.length < 5; at = at.parentElement) {
      if (at.id && /^[A-Za-z][\w-]*$/.test(at.id) && document.querySelectorAll("#" + at.id).length === 1) {
        steps.unshift("#" + at.id);
        break;
      }
      let step = at.localName;
      const same = at.parentElement ? [...at.parentElement.children].filter((c) => c.localName === at.localName) : [];
      if (same.length > 1) step += ":nth-of-type(" + (same.indexOf(at) + 1) + ")";
      steps.unshift(step);
    }
    return steps.join(" > ").slice(0, 300);
  }

  // The element's HTML with only note attributes, three levels deep and 2 KiB at most; a secret field's contents,
  // scripts and styles are left out.
  function noteHtml(el) {
    let out = "";
    const quote = (text) => String(text).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    const visit = (node, depth) => {
      if (out.length > 2048) return;
      if (node.nodeType === 3) { out += quote(clip(node.data)); return; }
      if (node.nodeType !== 1 || SKIP.has(node.localName)) return;
      const attributes = noteAttributes(node);
      out += "<" + node.localName;
      for (const name in attributes) out += " " + name + '="' + quote(attributes[name]) + '"';
      out += ">";
      if (depth < 3 && !secret(node) && node.localName !== "textarea") {
        for (const child of node.childNodes) visit(child, depth + 1);
      } else if (node.childNodes.length) {
        out += "\u2026";
      }
      out += "</" + node.localName + ">";
    };
    visit(el, 0);
    return out.length > 2048 ? out.slice(0, 2047) + "\u2026" : out;
  }

  // The element under a viewport point, inside open shadow roots; a text node's parent.
  function elementAt(x, y) {
    let el = document.elementFromPoint(x, y);
    while (el && el.shadowRoot) {
      const inner = el.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === el) break;
      el = inner;
    }
    return el;
  }

  // Elements Tab reaches, in document order (open shadow roots too), that show.
  // ponytail: document order, not the tab order positive tabindex values make; the picker only needs to reach them.
  function focusables() {
    const found = [];
    const query = 'a[href],button,input,select,textarea,summary,[tabindex],[contenteditable=""],[contenteditable="true"]';
    const visit = (root) => {
      for (const el of root.querySelectorAll("*")) {
        if (el.shadowRoot) visit(el.shadowRoot);
        if (!el.matches(query) || el.disabled || el.getAttribute("tabindex") === "-1" || gone(el)) continue;
        const b = el.getBoundingClientRect();
        if (b.width < 1 || b.height < 1 || getComputedStyle(el).visibility !== "visible") continue;
        found.push(el);
        if (found.length >= 5000) return;
      }
    };
    visit(document);
    return found;
  }

  function picked(el) {
    const role = roleOf(el) || "";
    const hidden = secret(el);
    return { ref: refOf(el), box: box(el), tag: el.localName, role, secret: hidden,
      name: hidden ? "" : clip(nameOf(el, role) || "") };
  }

  if (request.verb === "point") {
    const el = elementAt(Number(request.x), Number(request.y));
    if (!el || el === document.documentElement) return reply({ ok: true, element: null });
    return reply({ ok: true, element: picked(el) });
  }
  if (request.verb === "focusable") {
    const all = focusables();
    if (!all.length) return reply({ ok: true, element: null });
    let at = -1;
    if (request.element) {
      const found = lookup(String(request.element));
      if (!found.error) at = all.indexOf(found.node);
    }
    const step = request.back ? -1 : 1;
    const next = at < 0 ? (request.back ? all.length - 1 : 0) : (at + step + all.length) % all.length;
    return reply({ ok: true, element: picked(all[next]) });
  }
  // An element's computed styles, for an agent's `style` (the fixed list the picker keeps). A secret field gives its
  // layout only: no colour, font, border or shadow of a field that holds a password, and never a custom property.
  const LAYOUT_STYLES = ["display", "position", "width", "height", "margin", "padding", "z-index", "gap",
    "flex-direction", "justify-content", "align-items"];
  if (request.verb === "style") {
    const found = lookup(String(request.ref || ""));
    if (found.error) return fail(found.error);
    const el = elementOf(found.node);
    if (!el) return fail("stale_ref");
    const hidden = secret(el);
    const style = el.ownerDocument.defaultView.getComputedStyle(el);
    const styles = {};
    for (const name of hidden ? LAYOUT_STYLES : NOTE_STYLES) styles[name] = style.getPropertyValue(name).slice(0, 200);
    const out = { ok: true, tag: el.localName, role: roleOf(el) || "", secret: hidden, styles };
    if (["input", "textarea", "select"].includes(el.localName)) {
      out.input = { type: (el.getAttribute("type") || "").toLowerCase(),
        autocomplete: (el.getAttribute("autocomplete") || "").toLowerCase() };
    }
    return reply(out);
  }
  if (request.verb === "details") {
    const found = lookup(String(request.element || ""));
    if (found.error) return fail(found.error);
    const el = found.node.nodeType === 1 ? found.node : found.node.parentElement;
    if (!el) return fail("stale_ref");
    const role = roleOf(el) || "";
    const hidden = secret(el);
    const style = getComputedStyle(el);
    const styles = {};
    for (const name of NOTE_STYLES) styles[name] = style.getPropertyValue(name).slice(0, 200);
    // `ref`: the element the picker pictures next (`box`).
    return reply({ ok: true, element: { ref: String(request.element), tag: el.localName, role, secret: hidden,
      name: hidden ? "" : clip(nameOf(el, role) || ""),
      text: hidden ? "" : clip(shownText(el), 500),
      selector: selectorOf(el), html: hidden ? "" : noteHtml(el), styles,
      attributes: noteAttributes(el), box: box(el) } });
  }

  const start = root();
  if (start.error) return fail(start.error);
  if (request.verb === "snapshot") return snapshot(start.node);
  if (request.verb === "text") {
    if (request.until) {
      const look = until(request.until);
      return look.error ? fail(look.error) : reply({ ok: true, ready: document.readyState, until: look });
    }
    const raw = pageText(start.node);
    const text = raw.replace(/\n{3,}/g, "\n\n").trim();
    return reply({ ok: true, text: text.slice(0, MAX_TEXT), size: text.length });
  }
  return fail("bad_request");
})
