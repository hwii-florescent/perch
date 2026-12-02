Round 12: The native window no longer evaluates JavaScript supplied in `browser.command.script`, and it checks the consent listener’s audit token and PID. The browser WebSocket is still outside that trust boundary.

1. **Blocker — A fake core can open a page with no Allow.** `crates/perch-native/src/workspace/browser_consent.rs:316`; `crates/perch-native/src/workspace/browsing.rs:195`. `BrowserAgentOpen` records a URL without checking a local grant. If the same WebSocket puts that tab beside the active terminal in the shared layout, rendering creates a WebKit view and loads the URL. The request and the site’s scripts run without ever reaching `Consent::permits`. The window test exercises `browser.command`, not this open path.

2. **Blocker — A replacement core can reuse a previous connection’s Allow.** `crates/perch-native/src/client.rs:1938`; `crates/perch-native/src/workspace/browser_consent.rs:327`; `crates/perch-native/src/workspace/browsing.rs:260`. When the WebSocket ends, its consent socket is dropped without emitting `ConsentLost`. The next `ServerInfo` clears `linked` but retains `given`, and command authorization checks only the session ID, not the connection or run incarnation. After a genuine Allow and a reconnect, a fake core can act on the approved site under that session ID without a new Allow, even when its consent listener fails verification. The window test injects messages directly and never exercises reconnect.

3. **Blocker — A fake core can read a non-local page during navigation without an Allow.** `crates/perch-native/src/workspace/browsing.rs:260`; `crates/perch-native/src/browser/mod.rs:156`. Authorization uses the last polled address, and only action scripts check the origin in WebKit. If a local fixture redirects to a signed-in external page, a `text` command after the redirect commits but before the next poll is authorized as local and returns the external page’s text to the WebSocket. The genuine core’s output checks do not protect against a fake core, and the window test uses a fixed URL.

4. **Important — The client still accepts consent messages over the WebSocket.** `crates/perch-native/src/client.rs:2065`; `crates/perch-native/src/workspace/browser_consent.rs:468`. A fake core can display its own host-owned card despite failing the listener check. Clicking it installs a local grant even though there is no verified recipient for the answer. The signature test checks the listener in isolation; it does not verify that the native client rejects a card received on the wrong transport.

5. **Important — A legitimate Allow can leave the run stuck.** `crates/perch-core/src/server/browser_agent.rs:346`; `crates/perch-core/src/server/agent_consent.rs:301`. If the person answers in window A while the selected page lives in window B, the core grants the run, B returns `no_window_grant`, and retries skip the card because the core already has a grant. A consent-socket reconnect can cause the same dead end by clearing local grants while preserving the core’s grants. The current tests do not take a real grant through either scenario.

6. **Important — The signature requirement is not a one-shot, signer-required startup pin.** `crates/perch-core/src/server/agent_consent.rs:38`; `crates/perch-core/src/peer_signature.rs:30`. An unsuccessful startup read is retried on later connections, so a bundle unavailable at boot can become the pinned bundle without a restart. An ad hoc core also omits the signer clause instead of refusing consent. The signed-core swap test does not cover either case. For a certificate-signed core with a successful startup read, the old refresh path is gone.

7. **Important — Settle checks the last paint, not the activation click.** `crates/perch-native/src/workspace/browser_consent.rs:468`; `crates/perch-native/src/workspace/browser_consent.rs:581`. If a settled card’s window loses and regains activation before an inactive frame paints, the first click can use the cached active placement. The unit test explicitly supplies an inactive paint; the window test always sets `first_mouse: false`.

8. **Important — The documented live validation cannot reach the card.** `plans/reports/browser-p2-report-261201.md:103`; `plans/261130-2054-browser-agent-integration/phase-02-consent-and-action-verbs.md:80`. The documented `cargo run` launches an unbundled app, which the signature gate refuses. Neither required live model run nor the memory-budget probe is evidenced, and the phase explicitly records that the trusted-input spike was not run.

The new Rust and TypeScript wire fields match by inspection, including the optional command `sessionId` and `args.call`. I ran `git diff main...HEAD` and `git diff --check main...HEAD`; the latter was clean. I did not run builds or tests under the read-only constraint.

VERDICT: REQUEST_CHANGES

## Resolution (implementer)

All 8 findings are addressed in 0c68f942. For 6, the ad hoc core binding only the cdhash is kept, as the lead's
round 11 review specified. For 8, the live runs, the memory budget and the trusted-input spike stay with the owner.

