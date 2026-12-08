Phase 10B is not ready to merge. Revocation can still race a background page’s first load, and overlapping opens can exceed the four-page cap.

1. **Blocker — `crates/perch-core/src/server/browser_agent.rs:2186`: Stop can arrive before the first load and still let it happen.** If window A has acknowledged an `open` and the person presses global Stop in window B after the core’s final grant check, the shared-tab update can reach A before the revocation does. A then starts the view using its cached grant (`crates/perch-native/src/workspace/browsing.rs:270`). The new Stop test revokes before an acknowledgment, not between the final check and the first load.

2. **Important — `crates/perch-core/src/server/browser_agent.rs:629`: A fifth concurrent open can leave five live pages.** If four opens have reserved slots but the oldest has not added its tab yet, a fifth `open --fresh` can select that pending slot. Closing it finds no tab and succeeds; the original request can still add its tab afterward. The concurrency test checks that two replacements select different keys, not that pending opens cannot exceed the cap.

3. **Important — `crates/perch-native/src/workspace/browser_consent.rs:215`: “Allow local pages in this Project” does not carry across windows.** Allow the Project in window A, then have a later run click a local page shown only in window B. The core inherits the grant, but B refuses the action because it has no local record of the answer. The next attempt asks again, contrary to the phase’s promise. The tests cover inheritance in the granting window, not this handoff.

4. **Important — `crates/perch-core/src/server/browser_agent.rs:2014`: `close` checks one window but removes the tab from every window.** If the person is typing in one copy and another copy ranks higher, the idle copy can approve the close and the shared removal destroys both views. The close tests exercise only one reporting window.

5. **Important — `plans/261130-2054-browser-agent-integration/phase-10b-background-pages.md:92`: The required signed-app Haiku run is still unverified.** The automated tests do not establish that a real run can answer the Project card, operate and close the background tab, and leave keystrokes in the foreground tab throughout.

6. **Nit — `crates/perch-core/tests/protocol_parity.rs:103`: The parity suite does not check the new `ConsentProject` payload.** The Rust and TypeScript fields match by inspection, but renaming `ConsentProject.name` on one side would leave the parity test green. The older-window serialization test does check that Project fields are omitted.

I ran `git diff main...HEAD` and `git diff --check main...HEAD`; the whitespace check passed. I did not run builds, test suites, or live probes under the read-only constraint.

VERDICT: REQUEST_CHANGES
