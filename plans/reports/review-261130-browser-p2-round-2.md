Phase 2 is not ready to merge. Navigation can reach a different origin from the one approved, page scripts can still take the terminal’s keyboard, and Stop can revoke the wrong run.

### Blockers

1. **Navigation consent can apply to the wrong origin.** `crates/perch-core/src/browser_agent.rs:664` parses the authority by hand, but `crates/perch-core/src/browser_agent_page.js:580` navigates with the browser’s URL parser. For an HTTP URL with a backslash before an `@`, the core can classify the name after `@` as a loopback host while WebKit treats the earlier, external host as the destination. A local grant can therefore authorize a nonlocal navigation. The destination used for consent and the destination sent to WebKit must come from the same canonical parse.

2. **The keyboard guard restores focus after it has already been taken.** `crates/perch-native/src/browser/mod.rs:722` — If a button’s click handler focuses an input, WebKit can become first responder before the host checks and restores focus. A keystroke in that interval can go to the page instead of the terminal. The WebKit probe samples the responder after actions on a fixture that does not do this; it does not prove that the responder never changed.

3. **The agent bar can display one agent and stop another.** `crates/perch-native/src/workspace/browser_consent.rs:132` — If Claude and Codex both have grants for a page and Codex acted last, the bar names Codex but sends Stop for whichever grant appears first. Codex can keep acting after the person presses Stop. The native window test supplies only one grant.

### Important

4. **`press` can modify a protected field on a nonlocal page.** `crates/perch-core/src/browser_agent_page.js:538` — Backspace reads and rewrites a populated password or one-time-code field without checking `secretOk`. The grant-matrix test checks the pure rules, not this action path.

5. **A ref need not come from the caller’s snapshot.** `crates/perch-core/src/server/browser_agent.rs:945` and `crates/perch-core/src/browser_agent_page.js:52` — If one run snapshots an entire page and another snapshots only a subtree of the same document, the second run can act on refs allocated by the first but absent from its own snapshot. The existing test checks the document ID, not membership in the caller’s snapshot.

6. **An action with an unknown outcome can be reported as not started.** `crates/perch-core/src/server/browser_agent.rs:1007` — If a click submits a form but WebKit loses the evaluation result during navigation, the native client can return `engine_error`. The core marks it `mayHaveStarted: false`, making a retry look safe. The unanswered-command test covers silence, not an engine error after dispatch.

7. **An agent-opened tab loses its URL in a new window.** `crates/perch-core/src/server/browser_agent.rs:1159` and `crates/perch-native/src/workspace/browsing.rs:187` — The URL is sent once to connected windows and is not replayed. A person who opens the shared background tab in a window created later sees a blank tab, and `wait --shown` cannot observe the intended page there. The core’s LRU test reports each new page immediately through a fake host.

8. **The one-second effects budget excludes the follow-up snapshot.** `crates/perch-core/src/server/browser_agent.rs:1093` — After `where` responds on the same document, a stalled snapshot adds a full command timeout. The timing test stalls `where`, so it never reaches this path.

9. **The native consent controls are not keyboard-reachable by default.** `crates/perch-native/src/keymap.rs:119` — With a fresh keymap and no native Tab traversal, a keyboard-only user cannot Allow, decline, or Stop. The window test invokes `run_command` directly, bypassing keyboard routing.

### Nit

10. **The protocol comments understate the `browser.agent.open` gate.** `crates/perch-core/src/protocol.rs:3642` and `packages/shared/src/protocol.ts:3825` — A client implementing the documented `browser.pages` subscription without `acts: true` will not receive the frame. The Rust and TypeScript wire fields otherwise agree, including the optional/defaulted `acts` and `grants` fields.

**Validation:** `git diff --check main...HEAD` and `node --check` passed. I did not run build or test suites under the read-only restriction. The phase notes record the trusted-input spike and both live agent runs as not done, and `viewport` as deferred. The memory budget remains unverified.

VERDICT: REQUEST_CHANGES
