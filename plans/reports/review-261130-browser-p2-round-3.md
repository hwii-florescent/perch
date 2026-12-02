Phase 2 is not ready to merge. Browser actions can still take the terminal’s keyboard, and an in-flight command can outlive the run that authorized it.

1. **Blocker — The keyboard guard expires while the page can still take focus.** `crates/perch-native/src/browser/keys.rs:48` — If an agent clicks a control that focuses an input after a slow request, a response arriving more than three seconds later can move AppKit’s first responder to WebKit. The next terminal keystroke then goes to the page. The probe at `crates/perch-native/tests/browser_webkit.rs:1003` focuses immediately and explicitly expects the page to take focus temporarily; it does not prove the plan’s “first responder never changes” criterion.

2. **Blocker — A revoked run can still dispatch an action.** `crates/perch-core/src/server/browser_agent.rs:1026` — A click waiting for quiet checks the cached grant, not whether the run’s token is still valid. If the token is revoked and the page becomes quiet before the two-second sweep (`crates/perch-core/src/server/agent_consent.rs:202`), the old click can still submit the form. The end-of-run test calls `retain_runs` directly, so it cannot catch this gap.

3. **Important — A refused `open` can change what another window loads.** `crates/perch-core/src/server/browser_agent.rs:445` — At the two-page cap, a third `open` replaces the URL used for replay before the guarded navigation runs. If the navigation is then refused because the person is using the page, a newly connected window still receives the replacement URL and loads it when the person shows that tab. The reuse test only covers successful navigation.

4. **Important — `--expect-url` is checked only once for a multi-step action.** `crates/perch-core/src/browser_agent_page.js:504` — If the first keystroke makes a single-page app change its URL without replacing the input, `type` still inserts the remaining characters on the new route and reports success. The existing mismatch tests move the page before the command starts, not during it.

5. **Important — The CLI can time out while valid consent cards are still pending.** `crates/perchd/src/agent_cli.rs:60` — A `goto` between two ungranted origins can ask twice, sequentially, for up to 120 seconds each. If the person takes 100 seconds to answer each card, the 180-second CLI timeout fires before the second valid answer. The parser tests do not exercise the HTTP deadline.

6. **Important — The core can accept an expired consent card.** `crates/perch-core/src/agent_consent.rs:343` — An Allow that arrives after `expiresAt` but before the timeout task removes the card still creates a grant. The expiry test explicitly removes the card first, so it would pass even if late answers remained valid.

7. **Important — Native consent controls are not keyboard-reachable by default.** `crates/perch-native/src/keymap.rs:120` — With a fresh keymap and no native Tab traversal, a keyboard-only user cannot Allow, decline, or Stop. The window test calls `run_command` directly (`crates/perch-native/tests/browser_consent_window.rs:196`), bypassing keyboard routing.

8. **Nit — The new Stop frame is not gated for older cores.** `crates/perch-native/src/workspace/browser_consent.rs:221` — A user who binds the Stop shortcut and connects to a `main`-era core can send `agent.consent.revoke` even though that core did not advertise `agent.consent.v1`. The Rust and TypeScript wire fields otherwise match by inspection; the frame test does not exercise this mixed-version path.

**Validation:** `git diff --check main...HEAD` and `node --check` passed. I did not run builds or test suites under the read-only restriction. The phase notes record the trusted-input spike and both live agent runs as not done, defer `viewport`, and omit the activity event for `tabs` despite step 11. The memory budget remains unverified.

VERDICT: REQUEST_CHANGES
