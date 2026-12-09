// The page-world hook (DECISIONS 2026-11-30 and 2026-12-02), for agents' `perch browser console` and `network`. A window
// runs it at document start in the page's own world, main frame only, and on a local page only (localhost, 127.0.0.0/8,
// ::1), the only pages agents read: every other site keeps its own console, `fetch` and `XMLHttpRequest` untouched. It
// wraps `console.error`, `console.warn` and `console.log`
// and hands each message, as text of at most 2048 characters, to Perch's isolated world (`capture.js`) in a
// `__perch_console` event, which that world only appends to the page's ring. It calls nothing of Perch's and answers
// nothing; past 100 messages a second it only counts what it drops, and hands the count over when the second ends.
// It reads nothing of the page's objects (a read may run the page's getters or a Proxy's traps) but an Error's own
// name and message, without a getter, and a DOMException's through its interface's own getters. An Error is told by
// its brand (`Error.isError`), which runs no Proxy trap where `instanceof` would ask a Proxy for its prototype; a
// WebKit without it names an Error like any object. An Error of a page's own class that names itself only on its
// prototype shows as `Error` with its message: that prototype may be a Proxy, and is not read. The page can see and undo it, and can send such events itself: what arrives is the page's own
// console, untrusted like the rest of the page.
(function () {
  "use strict";
  const host = location.hostname;
  const local = (location.protocol === "http:" || location.protocol === "https:") &&
    (host === "localhost" || host.endsWith(".localhost") || host === "[::1]" || /^127(\.\d{1,3}){3}$/.test(host));
  if (!local) return;
  const MAX_TEXT = 2048;
  const RATE = 100;
  // Taken before any page script runs, so a page that replaces them later changes nothing here.
  const apply = Reflect.apply;
  const dispatch = EventTarget.prototype.dispatchEvent;
  const Custom = CustomEvent;
  const stringify = JSON.stringify;
  const isArray = Array.isArray;
  const ErrorType = Error;
  const isError = typeof Error.isError === "function" ? Error.isError : null;
  const describe = Object.getOwnPropertyDescriptor;
  const protoOf = Object.getPrototypeOf;
  const hasOwn = Object.prototype.hasOwnProperty;
  // A DOMException's (AbortError, NotAllowedError) name and message getters: they run no page code and throw for
  // anything else, a Proxy included.
  const domGetter = (key) => {
    const found = typeof DOMException === "function" ? describe(DOMException.prototype, key) : undefined;
    return found && typeof found.get === "function" ? found.get : null;
  };
  const domName = domGetter("name");
  const domMessage = domGetter("message");
  // The built-in kinds' names, for an Error with no own name of its own.
  const kinds = [Error, EvalError, RangeError, ReferenceError, SyntaxError, TypeError, URIError, AggregateError]
    .map((kind) => [kind.prototype, kind.name]);
  // A clock that never goes back, so a changed system time cannot stall the rate.
  const clock = performance;
  const elapsed = Performance.prototype.now;
  const now = () => apply(elapsed, clock, []);
  const later = setTimeout;
  const toText = String;
  let second = -Infinity;
  let sent = 0;
  let dropped = 0;
  let counting = false;
  let busy = false;

  // `object`'s own data property `key`, read without running a getter; undefined otherwise.
  function own(object, key) {
    const found = describe(object, key);
    return found && apply(hasOwn, found, ["value"]) ? found.value : undefined;
  }

  // A short form of one value: an object is named only by its kind.
  function short(value) {
    if (typeof value === "string") return value;
    if (typeof value === "function") return "[function]";
    if (value === null || typeof value !== "object") return toText(value);
    if (isArray(value)) return "[array]";
    if (domName && domMessage) {
      try {
        return toText(apply(domName, value, [])) + ": " + toText(apply(domMessage, value, []));
      } catch (e) { /* Not a DOMException. */ }
    }
    if (isError && apply(isError, ErrorType, [value])) {
      // A real Error, never a Proxy, so reading its own properties and prototype runs no trap.
      let name = own(value, "name");
      if (typeof name !== "string") {
        const proto = protoOf(value);
        name = "Error";
        for (let i = 0; i < kinds.length; i++) if (kinds[i][0] === proto) name = kinds[i][1];
      }
      const message = own(value, "message");
      return name + ": " + (typeof message === "string" ? message : "");
    }
    return "[object]";
  }

  function send(detail) {
    apply(dispatch, window, [new Custom("__perch_console", { detail: stringify(detail) })]);
  }

  // What was dropped this second, said when it ends even if the page logs nothing more.
  function flush() {
    counting = false;
    if (dropped > 0) {
      const count = dropped;
      dropped = 0;
      send({ dropped: count });
    }
  }

  function hand(level, args) {
    const time = now();
    if (time - second >= 1000) {
      second = time;
      sent = 0;
    }
    if (sent >= RATE) {
      dropped += 1;
      if (!counting) {
        counting = true;
        apply(later, window, [flush, 1000 - (time - second)]);
      }
      return;
    }
    sent += 1;
    let text = "";
    for (let i = 0; i < args.length && text.length <= MAX_TEXT; i++) {
      let part;
      try { part = short(args[i]); } catch (e) { part = "(a value Perch could not read)"; }
      text += (i ? " " : "") + part;
    }
    send({ level, text: text.slice(0, MAX_TEXT), dropped });
    dropped = 0;
  }

  // The page's own requests (DECISIONS 2026-12-02): `fetch` and `XMLHttpRequest`, each handed over as method, address,
  // status and time, never a header, a body or a cookie, and never read from the page's own objects but a request's
  // method (an own data property of the init object, found without running a getter, or the brand-checked getter of a
  // `Request`) and its address (a string, a `URL`'s or a `Request`'s own getter). A page that passes a Proxy as `init`
  // sees one `getOwnPropertyDescriptor` trap per level of its prototype chain, as it would from any analytics wrapper.
  // The wrapped `fetch` answers the page with a promise that settles as the page's own would, with the same response or
  // the same error (it adds one microtask), so a stream, an abort and an error behave as before; an unhandled rejection
  // is still reported once, for the promise the page was given. The page can see and undo the wrappers and can send such
  // events itself: what arrives is what the page claims.
  const Url = URL;
  const Request_ = typeof Request === "function" ? Request : null;
  const Response_ = typeof Response === "function" ? Response : null;
  const getter = (type, key) => {
    const found = type ? describe(type.prototype, key) : undefined;
    return found && typeof found.get === "function" ? found.get : null;
  };
  const hrefOf = getter(Url, "href");
  const requestUrl = getter(Request_, "url");
  const requestMethod = getter(Request_, "method");
  const responseStatus = getter(Response_, "status");
  const xhrStatus = getter(typeof XMLHttpRequest === "function" ? XMLHttpRequest : null, "status");
  const xhrReadyState = getter(typeof XMLHttpRequest === "function" ? XMLHttpRequest : null, "readyState");
  const thenOf = Promise.prototype.then;
  const addListener = EventTarget.prototype.addEventListener;
  const removeListener = EventTarget.prototype.removeEventListener;
  const requestLimit = { second: -Infinity, sent: 0, dropped: 0, counting: false };

  function sendRequest(detail) {
    apply(dispatch, window, [new Custom("__perch_request", { detail: stringify(detail) })]);
  }

  function flushRequests() {
    requestLimit.counting = false;
    if (requestLimit.dropped > 0) {
      const count = requestLimit.dropped;
      requestLimit.dropped = 0;
      sendRequest({ dropped: count });
    }
  }

  // One finished request. Past 100 a second only the count goes over.
  function handRequest(row) {
    const time = now();
    if (time - requestLimit.second >= 1000) {
      requestLimit.second = time;
      requestLimit.sent = 0;
    }
    if (requestLimit.sent >= RATE) {
      requestLimit.dropped += 1;
      if (!requestLimit.counting) {
        requestLimit.counting = true;
        apply(later, window, [flushRequests, 1000 - (time - requestLimit.second)]);
      }
      return;
    }
    requestLimit.sent += 1;
    row.dropped = requestLimit.dropped;
    requestLimit.dropped = 0;
    sendRequest(row);
  }

  function absolute(text) {
    try { return apply(hrefOf, new Url(text, document.baseURI || location.href), []).slice(0, 2048); } catch (e) { return ""; }
  }

  // `init.method` as `fetch` will read it, when no getter stands in the way; `null` when one does.
  function methodOf(init) {
    let found = init;
    for (let depth = 0; depth < 8 && found !== null && found !== undefined; depth++) {
      const own_ = describe(found, "method");
      if (own_) return apply(hasOwn, own_, ["value"]) ? own_.value : null;
      found = protoOf(found);
    }
    return undefined;
  }

  function fetchInfo(args) {
    let method = "GET";
    let url = "";
    const input = args[0];
    if (typeof input === "string") {
      url = absolute(input);
    } else if (typeof input === "object" && input !== null) {
      try { url = apply(requestUrl, input, []); } catch (e) {
        try { url = apply(hrefOf, input, []); } catch (f) { url = ""; }
      }
      try { method = apply(requestMethod, input, []); } catch (e) { /* Not a Request. */ }
    }
    const init = args[1];
    if (typeof init === "object" && init !== null) {
      const given = methodOf(init);
      if (typeof given === "string") method = given;
      else if (given === null) method = "";
    }
    return { method: toText(method).slice(0, 16), url: url.slice(0, 2048) };
  }

  const aborted = (error) => {
    try { return apply(domName, error, []) === "AbortError"; } catch (e) { return false; }
  };

  const originalFetch = typeof fetch === "function" ? fetch : null;
  if (originalFetch && responseStatus && domName) {
    window.fetch = {
      fetch(...args) {
        let info = { method: "", url: "" };
        try { info = fetchInfo(args); } catch (e) { /* The request still goes. */ }
        const start = now();
        const promise = apply(originalFetch, this, args);
        const done = (status, failed, stopped) => {
          try {
            handRequest({ type: "fetch", method: info.method, url: info.url, status, failed, aborted: stopped,
              at: start, duration: now() - start });
          } catch (e) { /* The page's request is not Perch's to break. */ }
        };
        return apply(thenOf, promise, [
          (response) => {
            let status = 0;
            try { status = apply(responseStatus, response, []); } catch (e) { /* Not a Response. */ }
            done(status, false, false);
            return response;
          },
          (error) => {
            done(0, true, aborted(error));
            throw error;
          },
        ]);
      },
    }.fetch;
  }

  const Xhr = typeof XMLHttpRequest === "function" ? XMLHttpRequest : null;
  if (Xhr && xhrStatus && xhrReadyState) {
    const known = new WeakMap();
    // The requests whose own events this hook already listens to (each once, whatever the page reuses it for).
    const listening = new WeakSet();
    const originalOpen = Xhr.prototype.open;
    const originalSend = Xhr.prototype.send;
    Xhr.prototype.open = {
      open(...args) {
        const result = apply(originalOpen, this, args);
        try {
          // A request cancelled by opening again has no end: its listener goes with it.
          const before_ = known.get(this);
          if (before_ && before_.ended && before_.status === undefined) apply(removeListener, this, ["loadend", before_.ended, true]);
          const text = typeof args[1] === "string" ? absolute(args[1]) : "";
          let url = text;
          if (typeof args[1] === "object" && args[1] !== null) url = apply(hrefOf, args[1], []).slice(0, 2048);
          known.set(this, { method: typeof args[0] === "string" ? args[0].slice(0, 16) : "", url,
            sync: args[2] === false, start: 0, aborted: false, status: undefined });
        } catch (e) { /* Not recorded. */ }
        return result;
      },
    }.open;
    Xhr.prototype.send = {
      send(...args) {
        const info = known.get(this);
        if (info) info.start = now();
        const result = apply(originalSend, this, args);
        if (info) {
          const finish = () => {
            try {
              const status = info.status === undefined ? 0 : info.status;
              handRequest({ type: "xmlhttprequest", method: info.method, url: info.url, status,
                failed: status === 0, aborted: info.aborted, at: info.start, duration: now() - info.start });
            } catch (e) { /* The page's request is not Perch's to break. */ }
          };
          if (info.sync) { info.status = apply(xhrStatus, this, []); finish(); }
          else {
            // The status is read when the response is complete (readyState 4) and the abort noted when it comes, in
            // the capture phase: it runs before the page's own listeners on the same request, so one that sends again
            // from its own load or loadend has not reopened it yet. A request that finishes while the page's handler
            // has already sent the next one does not take that one's end for its own.
            if (!listening.has(this)) {
              listening.add(this);
              apply(addListener, this, ["readystatechange", () => {
                const now_ = known.get(this);
                if (now_ && now_.status === undefined && apply(xhrReadyState, this, []) === 4) now_.status = apply(xhrStatus, this, []);
              }, true]);
              apply(addListener, this, ["abort", () => { const now_ = known.get(this); if (now_) now_.aborted = true; }, true]);
            }
            const ended = () => {
              if (info.status === undefined) return;
              apply(removeListener, this, ["loadend", ended, true]);
              finish();
            };
            info.ended = ended;
            apply(addListener, this, ["loadend", ended, true]);
          }
        }
        return result;
      },
    }.send;
  }

  // Said once both scripts have run: from here the recorder takes the page's own requests from this hook, and not
  // from Resource Timing, which gives no method or status.
  if ((originalFetch && responseStatus && domName) || (Xhr && xhrStatus)) {
    apply(later, window, [() => sendRequest({ hooked: true }), 0]);
  }

  for (const level of ["error", "warn", "log"]) {
    const original = console[level];
    if (typeof original !== "function") continue;
    console[level] = function (...args) {
      if (!busy) {
        busy = true;
        try { hand(level, args); } catch (e) { /* The page's console still works. */ } finally { busy = false; }
      }
      return apply(original, this, args);
    };
  }
})();
