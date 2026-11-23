# Review: nm/shared-tabs (260ea555...)

I read the code only: I did not build or run any tests, and I did not build each native commit. a4807074's stray native lines are self-contained (they add a State field, a Store field and the snapshot field), so that commit very likely compiles; only the order of its imports would fail cargo fmt there.

## MEDIUM
1. **Web drops tab changes made while offline; native keeps them.** `packages/web/src/sharedTabs.ts` (`onConnectionChange`) clears bases/latest/sent on disconnect, so after a reconnect base = local projection and the core wins. Scenario: the phone's socket blips (or a close lands in the 400 ms debounce before the drop) and the user closes a file tab. On reconnect remoteRemoved brings it back; a tab opened offline is closed. Native keeps `shared_base` across reconnects (`workspace.rs` take_shared_tabs), so it three-way merges instead: the two clients treat the same case differently. Fix: keep bases across a reconnect, as native does.
2. **Native can lose a write for good.** In `workspace.rs` share_tabs and take_shared_tabs, `shared_sent` is cleared only when a new revision arrives. If a frame is sent while `store.connected` is still true but the socket has already dropped, the core never gets it. On reconnect the core resends the same revision, so take_shared_tabs skips, and share_tabs builds the same body and suppresses it. Other devices keep the old strip until some later change. Error and Unchanged replies never clear `shared_sent` either. Fix: clear `shared_sent` on disconnect (as the web does) or on any workspace.tabs answer.
3. **The sets "changed" test is unreliable on both clients.** Native (`tabs.rs` merge: `own != base.sets`) compares sets after its own `Node::to_set` rewrite, which adds `dir:"row"`, turns sizes into f32 (0.3 becomes 0.30000001192092896), and makes nested sizes equal. A base still in the web's form therefore looks "changed". Scenario: native adopts web rev r (split W) and writes N (its rewritten W) against r. Meanwhile the web unsplits (rev r+1). Native's write conflicts and it merges with base r: own N != W counts as a local change, local sets win, and native puts back the split the web just removed. The web (`mergeTabs`) compares JSON strings, so key order counts there but not in native's Value `==`. The two clients disagree. Fix: compare sets after both sides go through the same rewrite, or by member ids and rounded sizes.

## LOW
4. **A connection can miss one change.** `server/mod.rs` sends the tabs snapshot (~2441) before `hub_rx` subscribes (2556). A write landing between the two leaves that client on rev r until it writes itself; that write conflicts and it then catches up. workspace.order has the same gap already.
5. **A failed session lookup drops the session.** In `shared_tabs.rs` set(), if the DB lookup fails, `is_ok_and` reads it as "no such session" and drops the session from the strip. The tab cleanup is not destructive, but this treats unknown state as an ended session. Separately, a session id is never checked to belong to the workspace, so any live session id can sit in any workspace's row.
6. **Seeding can bring back stale tabs.** In `shared_tabs.rs` seed(), if the newest legacy layout cleans to an empty strip, seeding falls back to an older viewer's layout. Seeded rows also keep ended sessions, because seed skips the session filter that set() applies.
7. **A close from another device lands in this device's reopen history.** applyTabs calls `useFileTabs.close`, which runs `recordClosedFile`. A remote close of a dirty draft is refused by surface.close, the tab comes back, and it is written back to every device. Drafts are safe; the tab is resurrected by design.
8. **Doc comments moved to the wrong variants.** In `protocol.rs`, the new variants were inserted between WorkspaceOrderSet/WorkspaceOrder and their doc comments. Those comments now sit on the Tabs variants, and the Order variants have none.

## Checked, no issue
- Merge rules agree between web and native: session removals, reorder detection, insert-after.
- Per-device state stays per device: the active tab is kept on both clients, and UI/CLI mode and zoom are not touched.
- The hub drops workspace.tabs from remote hosts, and both clients skip non-local workspaces.
- An older web client ignores the new message; an older core leaves the capability unset.
- The migration only adds a table (CREATE IF NOT EXISTS) and never writes legacy rows.
- Revision 0 on a first write correctly conflicts with a seeded row.
- serde_json is built with preserve_order (through indexmap), so key order survives the round trip through the core.

Status: DONE_WITH_CONCERNS
