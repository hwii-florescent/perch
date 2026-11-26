# Final review: remote runtimes (c510a52b..main)

Scope: the paths in the task brief, reviewed at high effort against AGENTS.md, docs/ARCHITECTURE.md
("Remote and network boundaries") and the DECISIONS entries dated 2026-11-23. I checked each finding
against the source. Read-only: nothing was edited.

**Verdict: not clean.** There are 0 critical, 4 medium and 3 low findings. None breaks the hard
invariants. Nothing relaunches on uncertainty, nothing falls back to local execution, and no
destructive cleanup happens before a confirmed stop. `protocol.rs` and `protocol.ts` match field for
field, and their new fields are optional. The findings are UI state that misleads the person and
remote resources that leak.

## Checks run

- `cargo test -p perch-core --lib -- hub:: workspace_terminals daemon:: stops_check_the_incarnation`: 33 passed.
- `cargo test -p perchd --test daemon a_reused_id`: 1 passed.
- `npx vitest run` on agentTerminals, PersistentTerminal, DockviewShell, filesystemStore and runs: 39 passed.
- Not run: `e2e/remote-*.spec.ts` (two live cores) and `scripts/remote-runtime-over-real-ssh.sh`
  (starts sshd). The ignored test `remote_runtime_ssh.rs` runs only under that script.

## Medium

### M1. After a reconnect, a shell view keeps the old process id and uses it for other panes
`packages/web/src/views/PersistentTerminal.tsx:114`, `:149`, `:191`

`reattach()` stores `attach.incarnation` for the whole component, and nothing clears it. Later, the
view factory passes it to every new `ShellView`, whatever `selected` is.

**Failure scenario:**
1. A remote host drops and comes back. The pane reattaches: `attach.incarnation = I1`.
2. The person presses New (undocked, `setSelected(newId())`) or picks a listed shell this page has not kept yet.
3. `terminal.open` goes out with `expectedIncarnation: I1` for that other pane. The remote refuses it:
   - a new pane gets `runtime_exited` ("This terminal was closed; it was not reopened");
   - an existing pane gets `runtime_incarnation_changed`.
4. That shell cannot be opened from this panel until the component remounts.

**Fix:** store `{ paneId, incarnation }`, and pass the incarnation only when `paneId === selected`
(or clear it when the selection changes). Add a test: reattach, then open another pane, and check
that no `expectedIncarnation` is sent.

### M2. When a second browser takes control, the first one still shows that it controls the agent
`crates/perch-core/src/hub/runtime.rs:333` (acquire), `:823` (lease record); remote side `crates/perch-core/src/agent_fleet.rs:1839-1842`

The remote sees the hub as one client. When the same client acquires again, `acquire_control`
returns the same lease with the same generation. So when browser B takes over from browser A:
- the hub moves its lease record to B;
- nothing changes at the remote, so no `agent.lifecycle.changed` goes out;
- A's `view.leases.input` stays, and A's label still says it controls the agent.

A's keystrokes are then refused at the hub with `agent_control_required`. That error has no
requestId, so the store drops it (`packages/web/src/store/index.ts:2449`). A types into a terminal
that silently drops every key. Nothing unsafe happens.

The unit test `only_the_connection_granted_a_lease_may_type_resize_or_stop` covers a refusal
while A holds the lease. It never covers B taking over.

**Fix:** when `leases.insert` replaces a different connection's lease, send that connection an
`agent.control` with `lease: None` (or a lifecycle status without its lease) for the key. Add a
test for the takeover.

### M3. The outcome of a remote stop never reaches the person
`packages/web/src/agentTerminals.ts:190-198`

`stopAgent` sends a correlated `terminal.kill` with a fresh `requestId`, but registers nothing for it.
- Nothing in `packages/web` handles `terminal.kill.result`.
- The possible errors (`stop_unconfirmed`, `runtime_incarnation_changed`, `runtime_state_unknown`,
  `remote_outcome_unknown`, `agent_control_required`) match no registry in the store's `error`
  case and are dropped (`store/index.ts:2449`).
- The comment at `agentTerminals.ts:193` says the refusal "reaches the chat's error line". It does not.

**Failure scenario:** the host drops while a Stop is in flight. The hub answers
`remote_outcome_unknown`, and the person sees nothing: no "not confirmed", no retry hint. The agent
may still be running. Nothing is cleaned up, so no invariant breaks, but an unknown outcome is
hidden.

**Fix:** register the request id (as with `pendingAgentRuntimeRequests`) and show the refusal or
unknown outcome on the agent's pane or as a toast. Add a web test that a `remote_outcome_unknown`
answer to a stop is shown.

### M4. Remote views and leases leak when a browser leaves, or a reply times out, before the remote answers
`crates/perch-core/src/hub/runtime.rs:965-970`, `:774`

`unregister_runtime_connection` drops the pending entries of the connection that left, and the
30 s timeout drops them too. When the remote's reply then arrives (`terminal.opened`,
`agent.terminal.opened`, `agent.control` with a lease), `relay_runtime_message` returns false and
the legacy unicast drops it. The remote keeps:
- a viewer that the hub never releases (`MAX_VIEWERS = 32` per shell, `workspace_terminals.rs:15`), and keeps sending its frames;
- or a lease held by the hub's client that no hub connection has.

**Failure scenario:** over a slow SSH link, a few reloads during opens use up a shell's 32 viewer
slots. Every later open then fails with "terminal viewer limit reached" until the tunnel drops.
Someone at the remote machine sees the agent "controlled by another view".

**Fix:** keep a short-lived record of abandoned ids (with their `remote_view`, agent key or
channel). When their reply lands, send `terminal.release`, `agent.terminal.release` or
`agent.control.release`. Add a unit test: unregister the connection, deliver the late
`terminal.opened`, and assert that a release is forwarded.

## Low

### L1. The list of unconfirmed stops is written but never read or cleared
`crates/perch-core/src/hub/runtime.rs:171`, `:602-612`; `docs/ARCHITECTURE.md:403`

`outcome_unknown` adds an entry for every lost close or stop. Only a unit test calls
`unconfirmed_stops`, and nothing removes entries. ARCHITECTURE says closes and stops stay
unconfirmed "until a read settles them", but no read settles them. The web does its own settling
(PersistentTerminal's `closeUnknown`, DockviewShell). So this list is dead bookkeeping that grows
for the hub's lifetime, and the test only checks that it is written.

**Fix:** either remove it and say in the docs that the browser settles a lost close by reading, or
prune entries when a `terminal.list` shows the terminal gone or a different incarnation.

### L2. Disabling or deleting a host leaves its in-flight workspace requests waiting
`crates/perch-core/src/hub.rs:646-650`

The shutdown branch now calls `fail_runtime_requests`, but not `fail_workspace_requests`. The
disconnect branch at `:657-658` calls both. Workspace requests in flight when a host is disabled
wait out the 30 s timeout instead of getting `remote_outcome_unknown` at once. This was already
true for workspace requests; the lane that added the runtime call missed it.

**Fix:** call `fail_workspace_requests` there too.

### L3. Input can overtake close, kill or resize on the way to the remote
`crates/perch-core/src/hub.rs:611-617`

The sink's `tokio::select!` has no `biased;`, so when both channels have frames ready it picks one
at random. A key typed just before a close can reach the remote after the close and be lost. A
resize can also land between keystrokes. This is harmless for safety.

**Fix:** add `biased;` with `ws_rx` first, or document that the two channels are not ordered.

## Checked and found sound

- No local fallback: an unqualified id or no `hostId` stays local. A local handler refuses a remote
  session (`terminal_remote_unsupported` and the `open_agent_terminal` check) and a foreign
  `hostId` (`refuse_foreign_host`).
- Attach-only opens cannot launch: `expect_incarnation`, `attach_existing`,
  `attach_cli_existing_with_ready`, `RequiresWake` refused, and the incarnation re-checked after attach.
- Closes and stops check the incarnation, and treat an unknown daemon state as a refusal.
- Disconnect answers unknown and never resends. Input has a budget and is never queued.
- Run's one-shot UUID is kept, and its creation-view replies do not settle the Run.
- Saving a file never writes again after a lost acknowledgement.
- Worktree job ids are qualified per host.
- `unlistedSessionIds` routes those sessions without listing them.
- The tunnel's `cat` keeps stdin open.
- The probe script isolates `PERCH_*` and `HOME`, and its cleanup only matches its own temp directory.
- `vendor/` changes in this range are outside the paths I was given and were not reviewed for `PERCH:` marks.

## Unresolved questions

- After a hub restart, can a browser see the host as connected before the hub has handled the
  host's `session.list`? If so, a stale view's read gets `invalid_remote_identity`. The view then
  stays read-only until the next host transition, because the reconcile effect does not re-run.
  I did not reproduce this; the SSH probe covers a hub restart, but not this order.
