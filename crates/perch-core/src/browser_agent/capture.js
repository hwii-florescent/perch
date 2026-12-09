// Perch's record of a page's console and requests, for agents' `perch browser console` and `network`
// (`browser_agent/capture.rs`; DECISIONS 2026-11-30). A window runs it at document start in the main frame, in the
// isolated content world `perch-agent`, the world of `browser_agent_page.js`, which reads what it keeps. The page can
// neither see nor call it, and it never answers the page.
//
// It keeps, per document, two rings of at most 500 entries and 64 KiB (as UTF-8 JSON) each, the oldest going first and
// counted as dropped: the console (uncaught errors, unhandled rejections, and the text the page-world hook
// `console_hook.js` hands over as `__perch_console` events, which it only appends) and the requests (Resource
// Timing's entries, elements that failed to load and, on a local page, the method, status and time of the page's own
// `fetch` and `XMLHttpRequest`, which the hook hands over as `__perch_request` events and which replace those two
// kinds of Resource Timing entry: WebKit gives no method or status for a request). It never reads
// headers, cookies, storage or bodies. A new document starts empty, and nothing outlives the view.
(function () {
  "use strict";
  if (Object.prototype.hasOwnProperty.call(globalThis, "__perchCapture")) return;
  const MAX_ENTRIES = 500;
  const MAX_BYTES = 64 * 1024;
  const MAX_TEXT = 2048;
  const MAX_URL = 4096;
  const ring = () => ({ entries: [], sizes: [], bytes: 0, dropped: 0 });
  const capture = { console: ring(), network: ring() };
  // Whether the page-world hook said it records the page's own fetch and XMLHttpRequest (`__perch_request` `hooked`).
  let hooked = false;
  Object.defineProperty(globalThis, "__perchCapture", { value: capture });

  const clip = (text, max) => {
    const flat = String(text);
    return flat.length > max ? flat.slice(0, max - 1) + "\u2026" : flat;
  };
  const at = () => Math.round(performance.now());

  // Bytes, not characters: outside ASCII a character is two to four of them.
  const encoder = new TextEncoder();
  function push(into, entry) {
    const size = encoder.encode(JSON.stringify(entry)).length;
    into.entries.push(entry);
    into.sizes.push(size);
    into.bytes += size;
    while (into.entries.length > MAX_ENTRIES || into.bytes > MAX_BYTES) {
      into.entries.shift();
      into.bytes -= into.sizes.shift();
      into.dropped += 1;
    }
  }

  // What a thrown value says: a page's object may run its own code when read, so every read may throw.
  function said(value) {
    try {
      if (value !== null && typeof value === "object") {
        const message = value.name !== undefined && value.message !== undefined ? value.name + ": " + value.message : String(value);
        return typeof value.stack === "string" && value.stack ? message + "\n" + value.stack : message;
      }
      return String(value);
    } catch (e) {
      return "(a value Perch could not read)";
    }
  }

  // An uncaught error (its target is the window), or an element that failed to load (caught on its way down).
  addEventListener("error", (event) => {
    try {
      if (event.target === window || !(event.target instanceof Element)) {
        let text = String(event.message || "error");
        if (event.error !== undefined && event.error !== null) {
          const stack = said(event.error).split("\n").slice(1).join("\n");
          if (stack) text += "\n" + stack;
        }
        push(capture.console, { level: "exception", text: clip(text, MAX_TEXT), source: clip(event.filename || "", MAX_URL),
          line: Number(event.lineno) || 0, at: at() });
        return;
      }
      const el = event.target;
      push(capture.network, { type: el.localName, url: clip(el.currentSrc || el.src || el.href || "", MAX_URL),
        failed: true, at: at() });
    } catch (e) { /* An event Perch cannot read is left out. */ }
  }, true);

  addEventListener("unhandledrejection", (event) => {
    let reason;
    try { reason = event.reason; } catch (e) { reason = undefined; }
    push(capture.console, { level: "rejection", text: clip("Unhandled rejection: " + said(reason), MAX_TEXT), at: at() });
  });

  addEventListener("__perch_console", (event) => {
    let message = null;
    try {
      if (typeof event.detail === "string" && event.detail.length > 4 * MAX_TEXT) {
        // Too long to read (a hook's message of control characters, say): counted, not kept.
        capture.console.dropped += 1;
        return;
      }
      if (typeof event.detail === "string") message = JSON.parse(event.detail);
    } catch (e) { message = null; }
    if (!message || typeof message !== "object") return;
    // What the hook dropped past its rate, alone at the end of a second or with the next message.
    if (Number.isInteger(message.dropped) && message.dropped > 0) {
      capture.console.dropped += Math.min(message.dropped, 1e9);
    }
    if (typeof message.text !== "string") return;
    const level = ["error", "warn", "log"].includes(message.level) ? message.level : "log";
    push(capture.console, { level, text: clip(message.text, MAX_TEXT), at: at() });
  });

  // The hook runs on local pages only; what another page dispatches under its name is not taken for it.
  const localPage = (location.protocol === "http:" || location.protocol === "https:") &&
    (location.hostname === "localhost" || location.hostname.endsWith(".localhost") || location.hostname === "[::1]" ||
      /^127(\.\d{1,3}){3}$/.test(location.hostname));
  addEventListener("__perch_request", (event) => {
    if (!localPage) return;
    let row = null;
    try {
      if (typeof event.detail === "string" && event.detail.length <= 4 * MAX_URL) row = JSON.parse(event.detail);
      else capture.network.dropped += 1;
    } catch (e) { row = null; }
    if (!row || typeof row !== "object") return;
    if (row.hooked === true) { hooked = true; return; }
    if (Number.isInteger(row.dropped) && row.dropped > 0) capture.network.dropped += Math.min(row.dropped, 1e9);
    if (typeof row.url !== "string") return;
    const entry = { type: row.type === "xmlhttprequest" ? "xmlhttprequest" : "fetch", url: clip(row.url, MAX_URL),
      method: clip(typeof row.method === "string" ? row.method : "", 16), at: Math.round(Number(row.at)) || 0 };
    const status = Number(row.status);
    if (Number.isInteger(status) && status >= 100 && status <= 999) entry.status = status;
    const duration = Number(row.duration);
    if (Number.isFinite(duration) && duration >= 0) entry.duration = Math.round(duration);
    if (row.failed === true) entry.failed = true;
    if (row.aborted === true) entry.aborted = true;
    push(capture.network, entry);
  });

  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (hooked && (entry.initiatorType === "fetch" || entry.initiatorType === "xmlhttprequest")) continue;
        push(capture.network, { type: clip(entry.initiatorType || "other", 24), url: clip(entry.name, MAX_URL),
          size: Math.round(entry.encodedBodySize) || 0, duration: Math.round(entry.duration), at: Math.round(entry.startTime) });
      }
    }).observe({ type: "resource", buffered: true });
  } catch (e) { /* No Resource Timing: requests are not recorded. */ }
})();
