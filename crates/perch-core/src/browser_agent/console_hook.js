// The page-world console hook (DECISIONS 2026-11-30), for agents' `perch browser console`. A window runs it at
// document start in the page's own world, main frame only, and on a local page only (localhost, 127.0.0.0/8, ::1), the
// only pages agents read: every other site keeps its own console untouched. It wraps `console.error`, `console.warn` and `console.log`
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
