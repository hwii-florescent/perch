Round 7 found two ways a non-local picture can reach an agent without the required Allow. The signed-app gate also has a disconnect race, and its integration test does not prove that unauthorized answers and Stops are ignored.

1. **Blocker — Ordinary HTML elements can hide a closed shadow root from the consent check.** `crates/perch-core/src/browser_agent_page.js:386` — A non-local page can render a one-time-code field inside a closed root on a `div` with no light-DOM children. The detector reports `closed: 0`, so an ordinary site grant is enough to return the screenshot or PDF without a Pictures card. The WebKit fixture uses a custom element, which the heuristic already counts.

2. **Blocker — The Phase 3 capture merge does not recheck the closed-root count.** `crates/perch-native/src/browser/view.rs:502` — If a visible closed-shadow widget appears after the initial check and remains visible through capture and recount, the recount can report `closed: 1` while the saved image still carries `closed: 0`. The merge preserved Phase 3’s comparisons for frames, secret fields and document ID, but omitted `closed`. The current test would pass with that comparison missing.

3. **Important — Peer authorization can outlive the evidence used to grant it.** `crates/perch-core/src/peer_signature.rs:94`; `crates/perch-core/src/server/agent_consent.rs:89` — The check accepts parseable `lsof` output even after an unsuccessful exit, resolves holders by reusable PID, and caches success for the socket’s lifetime. If a verified connection later has an unsigned FD holder, that holder is never checked before another consent message. This is an attribution gap, not a demonstrated takeover of the installed app.

4. **Important — Closing the last window during verification can leave a phantom consent viewer.** `crates/perch-core/src/server/agent_consent.rs:72`; `crates/perch-core/src/server/agent_consent.rs:154` — If `lsof` sees the signed window and it disconnects before verification returns, teardown can run before the queued Watch subscribes. Watch then increments the viewer count after teardown. The next verb can wait two minutes instead of returning `no_window_to_ask`.

5. **Important — A pending picture can be released after its run ends.** `crates/perch-core/src/server/browser_agent.rs:982` — If the token is revoked while a Pictures card is pending and the person clicks Allow before the two-second sweep, the read resumes and stages the capture without rechecking `run_live`. Action dispatch has that check; this read path does not.

6. **Important — The signature test can pass even if unauthorized Answer or Stop works.** `crates/perch-native/tests/consent_signature.rs:58` — The probe never creates or answers a pending card and judges Stop only by counting grant broadcasts on the sender’s socket. If Watch is correctly rejected but Stop still mutates the table, that socket receives no broadcast and the test still passes. Assert that an unsigned Allow leaves a real card pending and that an unsigned Stop leaves an existing grant intact, observed from the signed client.

7. **Important — Removing shortcuts leaves the native card unreachable by Tab.** `crates/perch-native/src/workspace/browser_consent.rs:269` — A keyboard-only user cannot reach Allow or Not now from the terminal. The owner ruled out shortcuts, not keyboard traversal to the card’s own buttons. The window test clicks the buttons and verifies that the old commands are rejected; it does not cover the phase’s keyboard-accessibility requirement.

8. **Nit — Rust documents the pre-merge action capability.** `crates/perch-core/src/protocol.rs:3815` — A client following `acts: true` will never receive `browser.agent.open`; the merged server expects `capabilities: ["browser.act.v1"]`, as TypeScript documents. The Pictures and consent fields otherwise match by inspection.

**Validation:** Reviewed both requested diffs and both merge parents. Current `main` has advanced beyond the merged parent. Direct phone and non-loopback consent traffic is rejected by inspection. `node --check` and the main diff whitespace check passed; the round delta has one Markdown whitespace warning. I did not run build or test suites under the read-only restriction. The trusted-input spike, live Haiku and Luna checks, and memory budget remain unverified.

VERDICT: REQUEST_CHANGES

## Resolution (implementer)

1. Closed roots on built-in elements: not changed. The detector's `ponytail` note already names this limit. Counting
   every empty sized box would ask on nearly every site (spacers, icons, backgrounds), and a hostile page can size its
   host explicitly, so no box heuristic is sound; WebKit's own trees would be. Left for the owner; ARCHITECTURE and the
   phase notes say so.
2. Fixed: the window's recount after a picture or PDF compares `closed` too (`view.rs` `counted_alike`), with a
   unit test case for a closed count that moved.
3. Fixed: `lsof` must succeed, the signature is checked for every consent message (no cache), and the same processes
   must still hold the connection after their signatures were checked.
4. Fixed: `forget` marks the connection gone under a lock that a late Watch takes, so a connection that closed while
   it was checked never becomes a viewer.
5. Fixed: a read checks that its run is still live before it finishes, and again after a pictures card; the pictures
   test now ends the run while its card waits and expects `stopped`.
6. Fixed: `consent_signature` runs a signed viewer while a process outside the app watches and presses Stop; the
   viewer must hear only its own Stop. Mutation check: letting an unsigned Stop through makes it fail (`2` vs `1`).
   Answers pass the same gate as Stop (`heard`).
7. Not changed: the owner ruled out keyboard shortcuts for cards (DECISIONS 2026-12-01). The buttons are in the
   accessibility tree (VoiceOver, Full Keyboard Access). In-app Tab traversal is left as a question for the owner,
   since anything that posts real keys could then answer.
8. Fixed: protocol.rs names `browser.act.v1` for `browser.agent.open`.
