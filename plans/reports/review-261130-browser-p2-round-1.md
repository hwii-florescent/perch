Phase 2 is not ready to merge. Upload approval can apply to the wrong origin, Stop does not cancel actions waiting to retry, and older windows can execute actions without the new safeguards.

### Blockers

1. **Upload consent is not bound to the receiving origin.** `crates/perch-core/src/server/browser_agent.rs:865–913` — The card names the origin from the window’s last report, but the upload script is bound to the origin returned by the later `where` check. If the page moves from A to B while the card is pending and the run already has a general grant for B, the file can reach B even though the person approved A. Conversely, approving an upload without a pre-existing general grant fails with `origin_changed` even on the named origin. The consent-table test checks that an upload grants nothing permanently; it does not exercise the transfer.

2. **Stop does not stop an action waiting for quiet.** `crates/perch-core/src/server/browser_agent.rs:882–943` — If a click gets `person_is_using_page` and the person presses Stop during the retry delay, the core can still send the click when the page becomes quiet. It checks the grant before entering the loop, not before each dispatch. The revoke and quiet-window tests exercise these paths separately.

3. **Mixed-version windows can bypass action safeguards.** `crates/perch-core/src/server/browser_agent.rs:293`; `crates/perch-core/src/server/mod.rs:2462–2466` — A window from `main` already sends `browser.pages`, so it receives the new `browser.agent.open` frame. It can also be selected for an action approved in a newer window. Its generic `browser.command` handler evaluates the action script without the new quiet-window or keyboard protections. The frame test checks serialization, not whether older peers are excluded.

4. **An agent can take the terminal’s keyboard.** `crates/perch-core/src/browser_agent_page.js:468–470`; `crates/perch-native/src/browser/mod.rs:745–758` — Agent `focus` and emulated Tab can make WebKit first responder while the person is typing in the terminal. Giving the keyboard back later does not satisfy the requirement that it never move. The probe explicitly waits for recovery before checking, so it passes despite the transfer (`crates/perch-native/tests/browser_webkit.rs:699–713`).

### Important

5. **A stale ref can act on a different element.** `crates/perch-core/src/server/browser_agent.rs:907–913` — The script gets the document ID from the latest `where` response, not the run’s last snapshot. If a second run snapshots a replacement document where `e3` names a different button, the first run’s old `click e3` can hit that button instead of returning `navigated`. The WebKit probe passes the snapshot’s document ID directly, bypassing the faulty server path.

6. **The first `open` in a terminal-only window loses its URL.** `crates/perch-native/src/workspace/browsing.rs:176–194`; `crates/perch-core/src/server/browser_agent.rs:1091–1108` — With no browser tab or drawer open, the native window has not sent `browser.pages`. The core filters out the one-shot URL announcement, then adds a shared tab whose key contains no URL. The result is a blank tab rather than the requested page. The LRU test uses a fake host that reports each new page immediately, so it misses this startup path.

7. **`--expect-url` can pass after the page has moved, and the CLI drops the refusal details.** `crates/perch-native/src/browser/mod.rs:716–739`; `crates/perchd/src/agent_cli.rs:263–266` — If the page changes between `where` and a queued `reload`, the native check can accept the old cached URL and reload the new page. If the core does refuse a mismatch, `--json` still discards `code` and `mayHaveStarted`. The existing test only checks a mismatch already visible to the first `where` call.

8. **Action effects miss real downloads and can exceed the one-second budget.** `crates/perch-core/src/server/browser_agent.rs:952–986` — A click that starts a download replaces the native baseline with the script’s nested `before`, which has no download count. The test supplies that count in the nested fixture, so it passes while the real click reports zero. If a post-click `where` call stalls, it gets a ten-second timeout before the settle loop checks its one-second budget.

9. **The native consent controls are not keyboard-reachable as shipped.** `crates/perch-native/src/workspace/browser_consent.rs:192–242`; `crates/perch-native/src/mods/perch.rs:1624–1668` — A keyboard-only user cannot tab to the native buttons or find the consent commands in the palette. The window test calls `run_command` directly, so it passes without proving that a person can reach those commands.

10. **Activity and Stop are incomplete in the native UI.** `crates/perch-core/src/server/browser_agent.rs:770–788`; `crates/perch-native/src/workspace/browsing.rs:433–471`; `crates/perch-native/src/workspace/browser_consent.rs:113–149` — `tabs` emits no activity, the drawer browser has no agent bar, and the tab bar displays only the latest entry. A person watching an agent act in the drawer cannot see the action or stop the run from that page.

### Nit

11. **The grant frame’s required fields differ across languages.** `packages/shared/src/protocol.ts:3818–3821`; `crates/perch-core/src/protocol.rs:3672–3673` — TypeScript accepts an `agent.consent.grants` frame with no `grants` field; Rust rejects it. An empty grant set should be represented consistently as `grants: []`.

**Validation:** `git diff --check main...HEAD` and `node --check` passed. I did not run build or test suites under the read-only restriction. The documented `browser_agent::consent` filter misses the matrix tests in `agent_consent::tests` (`phase-02-consent-and-action-verbs.md:69`). The phase notes also record that the trusted-input spike and both live agent runs were not done; the memory budget remains unverified in this review.

VERDICT: REQUEST_CHANGES
