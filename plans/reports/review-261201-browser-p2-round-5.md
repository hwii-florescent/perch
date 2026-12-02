# Browser phase 2, review round 5

pi failed: "Codex error: The usage limit has been reached". The fallback reviewer was Claude's `code-review` skill at high effort on main...HEAD (common.md step 4).

Verdict: REQUEST_CHANGES (3 important, 5 nits). All 8 were fixed after the review, each with a test, in the commit after this report. Finding 3 was narrower than stated: a ref to a secret field is already refused when the ref is looked up, so the gap was a key sent to the agent's focus once it sat on a secret field. The WebKit probe written for finding 5 also found that shot and PDF replies dropped the `closed` count, so the core would have refused every picture and PDF of a page that is not local; that is fixed too.

## Important

1. crates/perch-native/src/workspace/browser_consent.rs:85. After a Stop, a re-allowed session's first command can be refused as `stopped`. `Consents::answer` wakes the verb before `handle_answer` broadcasts grants (confirmed: server/agent_consent.rs:71-72), and the command goes straight to the outbox, so it can overtake the grants. Proposed fix: add a session to `stopped` only on this window's own Stop, and clear it on the first grants update that lacks it (the core's revoke broadcast, which arrives after every command sent before the revoke).
2. crates/perch-core/src/browser_agent_page.js:631. `goto` with an explicit default port or an IDN host answers `bad_request`: Rust `origin()` keeps the authority as written (confirmed: browser_agent.rs:701-711), while the page compares WebKit's normalized origin. Fix: drop default ports, and refuse or punycode non-ASCII hosts in Rust.
3. crates/perch-core/src/browser_agent_page.js:573. On a non-local page, `press` still dispatches key events to a secret field (it only skips inserting text). Fix: refuse `secret_field` before any key unless secretOk (Tab may stay allowed). Not yet verified.

## Nits (not yet verified)

4. page.js:581. Shift+Tab with no agent focus lands on the second-to-last element (index -1).
5. page.js:397. `closedShadows` treats `display: contents` children as no layout, and fails closed on light-DOM custom elements. The lead asked for this fail-closed rule; the `display: contents` part should be fixed.
6. agent_consent.rs:467. `stops` never shrinks (every entry is at least 1). Keeping only live incarnations is safe because `run_live` is also checked before each send.
7. server/browser_agent.rs:1180. A Stop during settle reports a changed address and a new document even when the page did not move.
8. guide.rs:472. The guide says "without --element", but `type` and `press` take a positional ref.
