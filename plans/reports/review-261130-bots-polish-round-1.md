The four fixes cover the common paths, but reconnects, cold startup, and tab switches still miss the requested behavior.

1. **Important — `packages/web/src/inbound.ts:134`: A previous connection’s answer is treated as current.** I reproduced this with the native chat bundle: if the bot was last seen stopped, reconnecting shows “This bot is stopped” while the new `inbound.get` is still pending. If it was last seen running and stopped during the disconnect, the chat flashes “Connecting to CLI…” before showing stopped. The chat tests mount each state separately, so they miss both transitions.

2. **Important — `crates/perch-native/src/workspace/suggestions.rs:213`: Switching tabs can permanently skip the retry.** If `suggestions.get` succeeds and `inbound.get` fails, switch away until the retry timer fires, then return. The timer skips the hidden pane, and the cached suggestions entry prevents reopening it from fetching again. The new window test keeps the pane visible throughout.

3. **Important — `crates/perch-native/src/workspace/suggestions.rs:189`: An unanswered request never reaches the retry.** If `suggestions.get` succeeds but the core never replies to `inbound.get` and the socket stays open, the raw receiver has no deadline. The session stays marked as asking, so even a change notification cannot start a fresh request. The test returns `Err` immediately rather than leaving the reply pending.

4. **Important — `crates/perch-native/src/sidebar/navigation.rs:1373`: The Bots heading still appears late on a slow cold start.** If the native sidebar draws before `server.info`, the default model has no `bots.v1` capability, so the heading is absent and Projects shifts when capabilities arrive. The Rust test starts after `server.info`, and the UI test supplies `savedBotsPending` directly. The web client correctly gains no empty Bots heading.

5. **Important — `packages/web/src/store/index.ts:1729`: A known-empty project list is mistaken for an unknown list.** With a completed snapshot containing the former bot’s workspace but no listed projects, closing its last session without files still lands on the bot workspace’s start picker. The test hard-codes `[]` as unknown instead of distinguishing it from an empty, ready snapshot.

6. **Nit — `packages/web/src/closeGuard.test.tsx:94`: The file test bypasses the real deletion path.** Its stub calls `leaveSession` without `deletingSessionIds`, so `fileTabs` clears the active file while the test still passes. Exercise the real close path and assert which file remains selected.

`protocol.rs` and `protocol.ts` remain compatible: the wire format is unchanged, and `stopped` still requires an explicit affirmative reply. `git diff --check`, generated JavaScript syntax checks, and both native React chat tests passed. I did not run the Cargo or Vitest suites under the read-only constraint.

VERDICT: REQUEST_CHANGES


## Outcome of round 1

| # | Outcome |
| --- | --- |
| 1 | Fixed: the answer is dropped while the connection is away (`useInbound`), so a new connection waits for its own; tested. |
| 2 | Fixed: the retry also asks for a session whose cards are kept (shown before), as `suggestions.changed` does. |
| 3 | Rejected: `suggestions.get` has no deadline either and is awaited first, so a core that never answers stalls both exactly as before this change (`ask_suggestions`); a lost connection cancels both. The task is a failed `inbound.get`. |
| 4 | Fixed: before `server.info` the heading is drawn, and dropped once the core says it keeps no bots; tested in `sidebar.rs`. |
| 5 | Fixed: a ready snapshot (`workspaceSnapshotByHost`) counts as a known list, even an empty one; tested. |
| 6 | Fixed: the test's stub now marks the deletion as the store does, and asserts the file that stays selected. |
