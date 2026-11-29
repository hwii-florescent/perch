# Adversarial review, round 8: open-decisions-on-main

**MERGE — 0 blockers, 1 should-fix, 0 nits.** The hub rejects older hosts before sending a Run question, so they cannot retain the invisible approval from round 7.

Reviewed `70f29a5b` against the November 28 decisions. Same-account escalation and threats already accepted in DECISIONS were out of scope.

## SHOULD-FIX

1. **The web can offer Run on a host the hub will refuse.** The hub still publishes `workspace.run.v2` without requiring `workspace.run.cancel.v2` (`crates/perch-core/src/hub.rs:124–142`), and the web Navigator and `askRun` check only `workspace.run.v2` (`packages/web/src/components/Navigator.tsx:40–41`, `packages/web/src/runs.ts:45–58`). On a peer with the first capability but not the second, the person can choose Run and get `remote_unavailable` from an otherwise connected host. Nothing is sent or run. This is narrow: no `workspace.run.cancel.v1` build was released or installed, and the web tests currently model this unsupported pairing as a working remote (`packages/web/src/runs.test.ts:14–17,84–90`). **Fix:** Only publish relayed Run support when both capabilities are present. Update the web fixtures to include both for a supported remote and cover the partial-capability case.

## Round 7 disposition and checks

- The round 7 blocker is fixed. The hub requires both capabilities for `workspace.run.ask` and `workspace.run` before forwarding (`crates/perch-core/src/hub/runtime.rs:575–587`). The legacy-peer regression checks that an ask returns `remote_unavailable` without emitting a frame (`crates/perch-core/src/hub/runtime.rs:1503–1527`). The current receiver reserves the slot before starting folder resolution, so a cancel removes either the reservation or the completed approval (`crates/perch-core/src/server/terminal.rs:821–845,899–909,948–957`; `crates/perch-core/src/server/dispatch.rs:554–556`). The hub tests verify that cancel is sent before the reply and that a reply arriving after the hub has forgotten the request does not reopen the question.
- `git diff --check` passed. In the existing clean worktree at `70f29a5b`, 17 focused Rust tests and 15 focused web tests passed. No product source changed, and no installed daemon or live agent turns were used.
- Real-system Tauri/WKWebView keyboard hand-off, Finder, and RTL rendering remain unverified and out of scope. The platform gate stays open.

**MERGE.**
