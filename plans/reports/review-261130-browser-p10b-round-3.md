Phase 10B is not ready to merge. Stop can leave Project consent active, and the four-page cap and `close` safeguards have gaps.

1. **Blocker — `crates/perch-native/src/workspace/browser_consent.rs:757`: Global Stop can leave a Project grant active.** Allow a Project, let its last run end, then press global Stop. With no run grants or cards, the window clears its local copy but sends no revoke. The core still grants the next run local access, and the window allows local reads without a local grant. The tests do not cover Stop after the last run exits.

2. **Blocker — `crates/perch-core/src/server/browser_agent.rs:2200`: An in-flight `open` can start loading after Stop.** If window A has acknowledged the open and the person presses Stop in window B after the final core check, A can receive the shared-tab update before the revocation and start loading with its cached grant. Removing the tab afterward cannot undo the request. The new test at `crates/perch-core/src/server/browser_agent.rs:3495` checks that the tab is removed, not that the first load was prevented.

3. **Important — `crates/perch-core/src/server/browser_agent.rs:2052`: `close` treats a missing safety acknowledgment as approval.** If a window with unsaved form input does not answer before the timeout, the core still removes the shared tab and reports success. The test at `crates/perch-core/src/server/browser_agent.rs:3728` explicitly expects closure on silence, so it enforces the unsafe behavior rather than catching it.

4. **Important — `crates/perch-core/src/server/browser_agent.rs:635`: A live page can fall out of the four-page count.** If one of four counted pages changes to a title over 4,096 bytes, the core drops its report at line 210, but the view stays live. Once the grace period expires, another `open` adds a fifth view without closing the first. The cap tests keep reporting every live page and miss this case.

5. **Important — `crates/perch-native/src/workspace/browser_consent.rs:651`: Project consent does not carry across windows.** Allow the Project in window A, then have a later run click a local page shown only in window B. The core inherits the grant, but B refuses because it did not record the answer; the next attempt asks again. The tests verify inheritance in one window, not the phase’s promise across windows.

6. **Important — `plans/261130-2054-browser-agent-integration/phase-10b-background-pages.md:92`: The required signed-app Haiku run is still unverified.** The fake-window test and WebKit probe check individual behaviors, but neither verifies that a real agent can get Project consent, operate and close the background tab, and leave the person’s foreground keystrokes uninterrupted.

7. **Nit — `plans/261130-2054-browser-agent-integration/phase-10b-background-pages.md:85`: The core validation command does not run as written.** `cargo test` accepts a single positional test filter; passing both `browser_agent` and `agent_consent` causes an argument error. List two commands.

I reviewed `git diff main...HEAD` and both plan files. `git diff --check main...HEAD` passed. The Rust and TypeScript wire fields match by inspection, and older windows are not sent the Project fields or fresh-page open messages. I did not run builds, test suites, or live probes under the read-only constraint.

VERDICT: REQUEST_CHANGES
