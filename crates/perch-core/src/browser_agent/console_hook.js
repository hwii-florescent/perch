// The page-world console hook (DECISIONS 2026-11-30), for agents' `perch browser console`. A window runs it at
// document start in the page's own world, main frame only. It wraps `console.error`, `console.warn` and `console.log`
// and hands each message, as text of at most 2048 characters, to Perch's isolated world (`capture.js`) in a
// `__perch_console` event, which that world only appends to the page's ring. It calls nothing of Perch's and answers
// nothing; past 100 messages a second it only counts what it drops. The page can see and undo it, and can send such
// events itself: what arrives is the page's own console, untrusted like the rest of the page.
(function () {
  "use strict";
  const MAX_TEXT = 2048;
  const RATE = 100;
  // Taken before any page script runs, so a page that replaces them later changes nothing here.
  const apply = Reflect.apply;
  const dispatch = EventTarget.prototype.dispatchEvent;
  const Custom = CustomEvent;
  const stringify = JSON.stringify;
  const keys = Object.keys;
  const isArray = Array.isArray;
  const ErrorType = Error;
  const now = Date.now;
  const toText = String;
  let second = 0;
  let sent = 0;
  let dropped = 0;
  let busy = false;

  // A short form of one value: an object shows at most ten of its own keys, one level deep.
  function short(value, deep) {
    if (typeof value === "string") return value;
    if (typeof value === "function") return "function " + (value.name || "");
    if (value === null || typeof value !== "object") return toText(value);
    if (value instanceof ErrorType) return value.name + ": " + value.message;
    if (isArray(value)) return "Array(" + value.length + ")";
    if (!deep) return "{\u2026}";
    const names = keys(value);
    const shown = [];
    for (let i = 0; i < names.length && i < 10; i++) {
      const inner = value[names[i]];
      shown.push(names[i] + ": " + (typeof inner === "string" ? stringify(inner.slice(0, 100)) : short(inner, false)));
    }
    return "{" + shown.join(", ") + (names.length > 10 ? ", \u2026" : "") + "}";
  }

  function hand(level, args) {
    const time = now();
    if (time - second >= 1000) {
      second = time;
      sent = 0;
    }
    if (sent >= RATE) {
      dropped += 1;
      return;
    }
    sent += 1;
    let text = "";
    for (let i = 0; i < args.length && text.length <= MAX_TEXT; i++) {
      let part;
      try { part = short(args[i], true); } catch (e) { part = "(a value Perch could not read)"; }
      text += (i ? " " : "") + part;
    }
    const detail = stringify({ level, text: text.slice(0, MAX_TEXT), dropped });
    dropped = 0;
    apply(dispatch, window, [new Custom("__perch_console", { detail })]);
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
