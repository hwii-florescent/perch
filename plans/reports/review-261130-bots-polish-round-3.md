The round-two fixes address the reported reconnect, workspace-refresh, and hidden-tab retry cases. Two other stopped-chat cases still fail.

1. **Important — `packages/web/src/stock-ui/chat/chat.tsx:196`: A cached transcript can hide a confirmed stop.** Open a bot’s chat while it is working, stop it, then reopen the chat in the same native window. The window retains the last transcript snapshot, and the chat only checks `stopped` when there is no snapshot. I reproduced `data-state="working"` and “Working” even after `inbound.state` returned `stopped: true`. The stopped-chat test supplies no snapshot, so it misses this.
2. **Important — `packages/web/src/inbound.ts:126`: An older failed request can end the wait while a newer request is still pending.** Open a stopped bot’s chat, let `inbound.changed` trigger a second request, then fail the first request before the second confirms the stop. I reproduced both “Connecting to CLI…” and `data-state="connecting"` in that gap. The reconnect test covers requests from different connections, not overlapping requests on the same connection.
3. **Nit — `packages/web/src/closeGuard.test.tsx:97`: The close test replaces the production deletion path.** It checks navigation and file selection through a stub that supplies its own `deletingSessionIds` marker. If the real `deleteSession` stopped setting that marker, closing the former bot’s last tab could clear the selected file while this test stayed green.

The native sidebar reserves the Bots heading on the first local frame without adding an empty heading on web. The web close logic handles a known-empty project list during refresh, and the native retry now reaches a previously shown tab after a returned `inbound.get` error. `protocol.rs` and `protocol.ts` are unchanged and compatible: missing stop evidence does not imply stopped or exited.

`git diff --check`, generated JavaScript syntax checks, and six native React tests passed. I reproduced both chat findings against the generated native bundle; I did not run Cargo or Vitest under the read-only constraint.

VERDICT: REQUEST_CHANGES


## Outcome of round 3

Round 3 was the last round: these were fixed afterwards and not reviewed again.

| # | Outcome |
| --- | --- |
| 1 | Fixed: a bot the core says is stopped is not ready, so its stopped line and data-state win over a transcript kept from while it worked (`chat.tsx`). The test fails without it. |
| 2 | Fixed: a failure of an older `inbound.get` is ignored while a newer one is out (`inbound.ts`). The test fails without it. |
| 3 | Fixed: the close test uses the store's own `deleteSession` and counts the `session.delete` it sends. |
