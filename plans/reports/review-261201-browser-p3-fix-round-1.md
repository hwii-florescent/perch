# Browser phase 3 review fixes, review round 1 (fallback)

pi failed: `Codex error: The usage limit has been reached` (2026-12-01 10:03 UTC). Fallback: Claude's `code-review` skill, high effort, on main...HEAD (commit e6a77cf3).

1. **Important**: crates/perch-core/src/browser_agent.rs:429 `redact_relative`. A word that is not a path keeps its fragment and splits only after the first `?`/`#`: `#/auth/callback?code=s3cret` and `cb?page=2#access_token=t0k` leak. The guide now overstates this.
2. **Important**: console_hook.js:58. Errors whose name and message are prototype getters (DOMException: AbortError, NotAllowedError) and subclasses naming themselves on the prototype now show `Error: ` instead of `AbortError: ...`.
3. **Important**: view.rs:518. An element picture's second count recomputes the element's box; after a scroll it may count a different area than the one pictured.
4. **Important**: console_hook.js:26. On a WebKit without `Error.isError`, every Error is `[object]`, and the probe's expected text fails there.
5. Pre-existing: capture.js:44 `said()` reads name/message/stack of thrown values with [[Get]].
6. Pre-existing: a secret inside a nested address value (`?next=/cb?code=abc`) is not redacted.
7. Nit: server/browser_agent.rs:273. An older window showing the page plus a current one holding it off screen answers `not_on_screen` for pdf instead of `no_capture`.

VERDICT: REQUEST_CHANGES (not yet addressed: the session's usage limit was reached)
