# Browser phase 3 review fixes, review round 1 (fallback)

pi failed: `Codex error: The usage limit has been reached` (2026-12-01 10:03 UTC). Fallback: Claude's `code-review` skill, high effort, on main...HEAD (commit e6a77cf3).

1. **Important**: crates/perch-core/src/browser_agent.rs:429 `redact_relative`. A word that is not a path keeps its fragment and splits only after the first `?`/`#`: `#/auth/callback?code=s3cret` and `cb?page=2#access_token=t0k` leak. The guide now overstates this.
2. **Important**: console_hook.js:58. Errors whose name and message are prototype getters (DOMException: AbortError, NotAllowedError) and subclasses naming themselves on the prototype now show `Error: ` instead of `AbortError: ...`.
3. **Important**: view.rs:518. An element picture's second count recomputes the element's box; after a scroll it may count a different area than the one pictured.
4. **Important**: console_hook.js:26. On a WebKit without `Error.isError`, every Error is `[object]`, and the probe's expected text fails there.
5. Pre-existing: capture.js:44 `said()` reads name/message/stack of thrown values with [[Get]].
6. Pre-existing: a secret inside a nested address value (`?next=/cb?code=abc`) is not redacted.
7. Nit: server/browser_agent.rs:273. An older window showing the page plus a current one holding it off screen answers `not_on_screen` for pdf instead of `no_capture`.

VERDICT: REQUEST_CHANGES

## Disposition (round 2 commit)

1. Fixed: `redact_pairs` ends a pair at `&`, `?` and `#`, so hash routes, secrets after a fragment and addresses inside a value are redacted; the guide says what a non-path word keeps. Test cases added; they fail with the old split.
2. Fixed for DOMException: its name and message come from `DOMException.prototype`'s own getters, which WebKit brand-checks natively (a Proxy throws, no trap runs). Kept: a page's own Error class named only on its prototype shows as `Error` with its message, because that prototype may be a Proxy and the hook must run no trap the original call would not. The probe logs a DOMException and a Proxy whose handler counts every trap looked up.
3. Fixed: the second count must also find the element box the picture used, so a scroll or move answers `page_changed`. Unit test added; it fails without the box comparison.
4. Partly: no trap-free way to tell an Error exists without `Error.isError`, so such a WebKit still names one `[object]` (uncaught errors keep their text through the recorder, and DOMException is named on every version). The probe's expectation now follows `typeof Error.isError`.
5. Not changed (pre-existing, outside this scope): in the isolated world WebKit hands `ErrorEvent.error` over as a serialized copy for another world; a rejection's reason was not checked.
6. Fixed with 1: `next=/cb?code=abc` loses `abc`, relative or absolute.
7. Not changed (nit): the fallback to a capable window is the lead's instruction; that window answers `not_on_screen` truthfully for itself.
