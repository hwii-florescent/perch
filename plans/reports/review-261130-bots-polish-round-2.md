Two important edge cases remain: a stale request can bring back “Connecting to CLI…” after reconnect, and refreshing an empty project list can send a former bot session back to its workspace’s start picker.

1. **Important — `packages/web/src/inbound.ts:122`: A request from the old connection can settle the new one.** I reproduced this with the native chat bundle. Open a stopped bot’s chat, disconnect while its first `inbound.get` is pending, then reconnect. If the old request times out before the new reply arrives, the chat changes from `checking` to `connecting` and shows “Connecting to CLI…” before the stopped text. The reconnect test expires the old request *before* disconnecting, so it misses this race.
2. **Important — `packages/web/src/store/index.ts:1729`: Refreshing a known-empty project list makes it look unknown again.** On a host with no listed projects, refresh the workspace snapshot while viewing a deleted bot’s former session. Close its last tab with no file open before the refresh replies. The refresh changes the status from `ready` to `loading` without clearing the cached workspace, so closing lands on the bot workspace’s start picker instead of the app home. The test covers an empty `ready` list and a never-loaded list, but not a refresh.
3. **Nit — `crates/perch-native/tests/mods_terminal_suggestions_window.rs:705`: The retry test would pass if switching tabs broke retries again.** The code now retries for a previously shown tab whose cards are cached, but the test keeps Night visible throughout. Reverting the timer guard to visible tabs only would not fail this test.

The sidebar now reserves the Bots heading on native cold start without adding an empty heading on web. The close test checks that the open file stays selected, and the native window test covers recovery from a returned `inbound.get` error. `protocol.rs` and `protocol.ts` are unchanged and compatible: missing stop evidence is not treated as stopped, and the new checking state does not imply exit.

`git diff --check`, generated JavaScript syntax checks, and six native React runtime tests passed. I did not run Cargo or Vitest under the read-only constraint.

VERDICT: REQUEST_CHANGES


## Outcome of round 2

| # | Outcome |
| --- | --- |
| 1 | Fixed: a request is tied to the connection it was asked in (`useInbound`); one that fails after a reconnect is ignored. The test fails without it. |
| 2 | Fixed: a snapshot that has a revision (also while it loads again) is a known list. Tested. |
| 3 | Fixed: the window test leaves the tab before the first failure is read and returns after the retries; it fails when the retry asks only for a shown tab. |
