# Owned remote runtimes: design and phased build plan

Status: design only, read-only trace of `main` on 2026-11-23. Feeds lane 6b of
[plan.md](plan.md). Out of scope: consent-based remote install/update and the
real-host D3 proof (stays **unproven**; loopback and localhost-SSH evidence is not D3).

Scope (from [ROADMAP item 1](../../docs/ROADMAP.md) and
[PUBLIC-ALPHA §4C/§5](../../docs/PUBLIC-ALPHA.md)):

1. Persistent owned remote shells and provider runtimes through the remote core and its
   perchd, with runtime incarnations and reconciliation of uncertain start/stop on
   reconnect. No blind mutation retry, no queued keystrokes, no duplicate launch, no local
   fallback; a lost save acknowledgement is tested.
2. Relay remote background worktree jobs.
3. Bounded, authenticated remote media/download transport (OS-default opening stays local).
4. Remote Run (`workspace.run.v1`) on top of (1).

## 1. What exists today (evidence)

### Federation transport

- One WS per enabled `perch`-mode host, over `ssh -A -L` (or `directUrl`), with the remote's
  local token in a header: `hub.rs:451-650` (`connection_task`), `hub.rs:776`
  (`setup_ssh_tunnel`), `hub.rs:1952-1990` (token from remote `core.json`).
- The hub forwards raw JSON with `forward()` (`hub.rs:1763-1771`): an **unbounded** mpsc to a
  sink task; when the host is not connected it only logs a warning and drops the message,
  so the sender gets no reply at all.
- On disconnect the hub removes the connection and fails only the qualified workspace
  requests (`hub.rs:613-615` → `hub/workspace.rs:458-466`, code `remote_outcome_unknown`).
  Legacy `pending_unicast` slots, `remote_terminals` and terminal subscriptions are left as
  they are.
- Capabilities a remote advertises reach browsers only through the `RELAYED_CAPABILITIES`
  allow-list (`hub.rs:76-104`): no `terminal.open`, `agent.terminal.*`, `agent.lifecycle.get`,
  `agent.control.*`, `workspace.run.v1`, `worktree.job` or media family.

### The qualified workspace relay (the pattern to reuse)

`hub/workspace.rs`: browser-facing ids are `remote:["host","id"]` (`qualify`/`split`, :11-25);
`route_workspace_request` (:274-445) validates identities, checks the capability
(`capability()` :76-115), rewrites the request id per connection (:395), bounds pending
requests by count (128), bytes (32 MiB semaphore, :44) and time (30 s → unknown, :436), and
never queues a mutation for reconnect (:409-431). Replies are matched only to the same host
(:469-520). Tests: `same_browser_request_id_is_isolated_and_disconnect_is_unknown_not_retried`
(:557), `unavailable_or_malformed_remote_requests_never_fall_through` (:592).

### Remote sessions and terminals today (legacy path only)

- `session.create` with a host forwards a stripped message (`server/session.rs:597-622`); no
  request id, no correlation.
- The browser shows a remote agent with `LegacyAgentCliTerminal` because the persistent view
  is gated to `hostId === "local"` (`packages/web/src/views/AgentCliTerminal.tsx:210`). That
  sends `terminal.create` + `agentAttach`, forwarded by `server/terminal.rs:733-754` with a
  placeholder `PendingKey::Terminal(session_id)` that `swap_session_to_terminal_key`
  (`hub.rs:1657-1712`) resolves by heuristic ("any Terminal key not yet in
  `remote_terminals`"). Data/exit relay by terminal id (`hub.rs:1398-1415`); input, resize,
  kill forward raw (`server/terminal.rs:1015-1026, 1178-1189, 1232-1235`).
- On the remote this is `AgentTerminalRegistry::attach` (`terminal.rs:860`); a later
  attach of an exited session launches `claude --resume` again (`server/terminal.rs:900-1000`).
  (Correction found while building: `attach_inner` already refuses when perchd is
  unreachable; there is no in-process fallback left on `main`.)
  Re-attaching after a reconnect is therefore a **launch**, not an attach.
- `federation.spec.ts` E8 (:350) creates a remote Claude session over the protocol and peeks
  it; E2/E4 drive the picker and `/exit` (paid Haiku turns, main config). DECISIONS:603 names
  the legacy remote view "a remote session's terminal, which ends with its view".
- `session.delete` of a remote session is forwarded fire-and-forget (`server/session.rs:796-799`);
  offline it is silently dropped by `forward()`.

### Explicit refusals that mark the missing work

| Refusal | Evidence |
|---|---|
| Persistent agent views on a remote host | `server/terminal.rs:40-43` |
| Persistent shells on a remote host | `server/terminal.rs:470-480` (`terminal_remote_unsupported`) |
| Run on a remote host | `server/terminal.rs:623-627`; web `Navigator.tsx:31` |
| Remote media/download | `server/fs.rs:481-491` (HTTP 501); `workspace_file_service` `fs.rs:91-110` |
| Remote background worktree jobs | `server/worktree_jobs.rs:14`; replies dropped at `hub.rs:1571-1573` |

### Runtime identity that already exists locally

- perchd creates a random `CleanupState.incarnation` per `Create` (`perchd/src/server.rs:1147`),
  reported in `SessionInfo.cleanup` (`perchd/src/proto.rs:232-261`) and checked by
  `Release`/`Cleanup` (`server.rs:946-960, 1056-1066`). `Created` returns only `pid`
  (`server.rs:1279`); `Attached` has no incarnation (`proto.rs:204-219`).
- perch-core never reads it: `daemon.rs` has no `incarnation`; it exposes tri-state
  `RuntimeState::{Alive, Exited, Unknown}` (`daemon.rs:371-382`, Unknown on any client error).
  `TerminalRuntimeIdentity` is `{session_id, terminal_id, process_id, daemon_session}`
  (`terminal.rs:224-230`).
- Persistent shells: DB-owned pane rows, `state` = starting/running/exited/lost
  (`workspace_terminals.rs:34-49`); an absent process after a possible launch becomes `lost`,
  never a fresh shell (:173-180); close deletes the row only after perchd confirms the stop
  (:385-410). Persistent agents: `AgentRuntimeAdapter::stop_confirmed`/`stop`
  (`agent_runtime.rs:1976-2012`) and boot recovery that only observes (`server/recover.rs:1-12`).
- Run: `workspace_runs` one-shot admission keyed by the UUID request id
  (`db/mod.rs:176`, `db/sessions.rs:179`), session id `run-<requestId>` (`server/terminal.rs:620`).
- The agent-process token "incarnation" (`agent_identity.rs`) is a different concept; the new
  field is named `runtimeIncarnation` to keep them apart.

### Saves

The hub reports `remote_outcome_unknown` on disconnect; the web reads the durable buffer
before resubmitting a draft (`filesystemStore.test.ts:486-500`, a lost `fs.buffer.set` ack).
A lost **`fs.write`** ack (explicit Save applied remotely, reply lost) has no test and no
special handling: the next Save sends the old `expectedVersion` and the user sees a false
"File changed on disk" conflict (`filesystemStore.ts:302-313`, `:1027`).

### Test harnesses

- `e2e/remote-workspace.config.ts`: hub :7794 + remote :7795, isolated `PERCH_*`, no paid
  turns; specs `remote-workspace.spec.ts` (RW1-RW6) and `remote-git.spec.ts` (RG1-RG4).
  RW2 asserts the 501 for remote `workspace-file` (:126-129).
- `scripts/machine-over-real-ssh.sh`: user-mode sshd on 127.0.0.1 with temp HOMEs, drives the
  ignored `tests/machine_install.rs` through `PERCH_SSH`. The hub's tunnel ignores
  `PERCH_SSH`: it runs `Command::new("ssh")` (`hub.rs:874`) while `ssh.rs:231-234` honours it.

## 2. Design

### 2.1 Principles

- The remote core and its perchd own execution and its truth. The hub routes, bounds and
  correlates; it stores no runtime state durably and never decides liveness.
- Every new relayed family uses **qualified ids or an explicit `hostId` that must agree with
  the hub's route**, so a request can never fall through to a local handler.
- Mutations are sent once. After an uncertain outcome the only automatic follow-up is a
  **read** (`terminal.list`, `agent.lifecycle.get`, `session.list`, `worktree.jobs`, `fs.read`).
- A reconnect re-attach names the incarnation it expects. An open that names an incarnation
  can only attach; it never launches.
- Unknown is not exit and not success. A view on a disconnected host is read-only and says
  the state is unknown; a close in flight at disconnect stays visibly unconfirmed.

### 2.2 Capability gating

Remote advertises (in `foundation_capabilities`, `server/mod.rs:2770`):

| Capability | Meaning on the advertising core |
|---|---|
| `runtime.relay.v1` | persistent shell views stamp `viewId` on their stream frames; `WorkspaceTerminal` and `AgentLifecycleStatus` carry `runtimeIncarnation`/`runtimeState`; opens and closes honour `expectedIncarnation`; `terminal.kill` with `requestId` replies `terminal.kill.result`; local handlers refuse a request naming another `hostId` (`invalid_remote_identity`) |
| `fs.content.v1` | `fs.content.read` chunked confined reads |
| `worktree.job` (exists) | background jobs (unchanged on the remote) |

The hub relays to browsers, per host, only what it can route end to end. It adds
`terminal.open`, `terminal.list`, `terminal.release`, `terminal.close`, `agent.terminal.open`,
`agent.terminal.release`, `agent.lifecycle.get`, `agent.control.acquire`, `agent.control.release`,
`terminal.sharedInput` and `workspace.run.v1` to `RELAYED_CAPABILITIES` **only when the remote
also lists `runtime.relay.v1`** (a derived rule in `relayed_capabilities`, `hub.rs:106`), plus
`worktree.job` and `fs.content.v1`. The web gates on the **host's** relayed list, not on the
local `serverInfo` (fixes `AgentCliTerminal.tsx:210`, `Navigator.tsx:31`). A remote without
`runtime.relay.v1` keeps today's legacy view, unchanged.

### 2.3 Protocol changes

`protocol.rs` and `packages/shared/src/protocol.ts` change together; `tests/protocol_parity.rs`
covers parity. Every new field is optional (`#[serde(default, skip_serializing_if = ...)]`, TS
`?`), so old peers and old browsers are unaffected.

Changed (all optional additions):

| Message / type | Field | Notes |
|---|---|---|
| `WorkspaceTerminal` | `runtimeIncarnation?: string`, `hostId?: string` | perchd incarnation; hub fills `hostId` |
| `AgentLifecycleStatus` | `runtimeIncarnation?: string`, `runtimeState?: "alive"\|"exited"\|"unknown"` | `unknown` when perchd does not answer |
| `terminal.open`, `agent.terminal.open` | `expectedIncarnation?: string`, `hostId?: string` | attach-only when set |
| `terminal.list`, `agent.terminal.release` | `hostId?: string` | session-scoped; the hub checks the route as for opens |
| `terminal.close` | `expectedIncarnation?: string`, `hostId?` | refuse a different process |
| `terminal.kill` | `requestId?: string`, `expectedIncarnation?: string` | correlated stop when `requestId` set |
| `terminal.data`, `terminal.exit` | `viewId?: string` | the one shell view a frame is for; agent frames carry none (see 2.6) |
| `terminal.input`, `terminal.resize` | none | hub checks the lease generation it granted |
| `workspace.run` | none | `workspaceId` may be qualified |
| `WorktreeJob` | `hostId?: string` | `jobId` qualified by the hub |
| `worktree.jobs` | `hostId?: string` | one list per host; web merges by host |

New:

| Message | Shape | Capability |
|---|---|---|
| `terminal.kill.result` | `{requestId, terminalId, outcome: "stopped"\|"alreadyExited"}` | `runtime.relay.v1` |
| `fs.content.read` | `{requestId, workspaceId, path, offset, length (≤1 MiB), expectedVersion?}` | `fs.content.v1` |
| `fs.content.chunk` | `{requestId, workspaceId, path, offset, size, version, mediaType?, data (base64), eof}` | `fs.content.v1` |

`fs.content` versions are `size-mtime-inode` of the open file, not a content hash: hashing a
256 MiB file for every 1 MiB chunk is too costly, and a rewrite or replace changes the stat.
A stale `expectedVersion` is `fs.error` `conflict`.

New error codes (existing `error`/`fs.error` shapes): `runtime_exited` (with exit code in the
message), `runtime_incarnation_changed`, `runtime_state_unknown`, `daemon_unavailable`,
`stop_unconfirmed`, `input_not_delivered`, `remote_outcome_unknown` (exists),
`remote_unavailable` (exists).

perchd wire (`perchd/src/proto.rs`): add `incarnation: Option<String>` (serde default) to
`Created` and `Attached`. An older daemon omits it; the remote core then reports no
`runtimeIncarnation` and refuses relayed opens with `runtime_state_unknown` (an incarnation
it cannot read cannot be certified). `List` already carries it.

### 2.4 Where incarnation ids live

1. **Authority: perchd.** `CleanupState.incarnation`, minted per `Create`. A later process
   reusing the same key (after `Remove`) gets a new one.
2. **Remote core, in memory.** `AgentTerminalEntry` stores it from `Created`/`Attached`;
   `TerminalRuntimeIdentity` gains `incarnation: Option<String>`. `daemon.rs` gains
   `session_info(key) -> (RuntimeState, Option<String>)` from `List`, used when no entry is
   attached (after a remote core restart, before recovery attaches).
3. **Wire.** `WorkspaceTerminal.runtimeIncarnation` (filled on `terminal.opened`/`terminal.list.result`)
   and `AgentLifecycleStatus.runtimeIncarnation` (every lifecycle snapshot).
4. **Browser, per view.** The view keeps the incarnation it is showing and sends it as
   `expectedIncarnation` on re-attach, close and stop.
5. **Hub, in memory only.** `hub/runtime.rs` keeps, per host: browser-view → remote-view map,
   granted lease generations, and **unconfirmed stops** `{target, expectedIncarnation, since}`.
   ponytail: in-memory pending stops are lost on a local core restart; nothing is then
   claimed, the browser re-reads truth on reconnect. Upgrade path: a `remote_runtime_intents`
   table if a person must see an old pending close across a hub restart.

No durable remote admission table is added for agent launches: the remote's per-session
singleton (`agent_operation_lock` + registry key, `server/terminal.rs:31`) already blocks a
concurrent duplicate, and the only source of a sequential duplicate is a resend, which the
attach-only rule removes. Run keeps its existing durable admission.

### 2.5 Remote-core semantics (the owner)

`terminal.open` / `agent.terminal.open` with `expectedIncarnation = E`:

| perchd state of the key | Reply |
|---|---|
| Alive, incarnation E | attach, normal `terminal.opened` / `agent.terminal.opened` with replay |
| Alive, other incarnation | `runtime_incarnation_changed`; nothing attached |
| Exited | `runtime_exited`; never relaunch (shell row stays `exited`/`lost`) |
| Unknown (daemon unreachable, no incarnation) | `runtime_state_unknown`, retryable as a read |

Without `expectedIncarnation` the open behaves as today (it may launch). For a relayed
connection (`runtime.relay.v1` honoured) a launch without a reachable perchd fails
`daemon_unavailable` instead of the in-process fallback.

`terminal.close` / `terminal.kill{requestId}` with `expectedIncarnation = E`: revalidate under the
operation lock; a different incarnation → `runtime_incarnation_changed`, nothing stopped;
exited → `alreadyExited` (row removed as today); stop not confirmed by perchd →
`stop_unconfirmed`, row kept (today's `workspace_terminals.rs:395-398` behaviour). Success only
after perchd confirms.

Stream frames for persistent views carry `viewId` (the remote-side view id). Leases stay
remote-authoritative (`agent.control.*`, generation checks in `server/terminal.rs:1186-1210`); when the
hub connection drops, the remote clears that client's leases (`agent_runtime.rs:1549`), so any
generation from before the drop is stale after it.

### 2.6 Hub runtime relay (`hub/runtime.rs`, new)

Entry: `HubManager::route_runtime_request(conn, tx, msg, raw) -> bool`, called from
`server/dispatch.rs` before local handling, beside `route_workspace_request`.

- **Routing.** Session-scoped requests carry `hostId`; the hub requires
  `route_for_session(sessionId) == hostId` (a mismatch or unknown session is
  `invalid_remote_identity`, never local). Terminal ids from remote replies are qualified
  (`remote:["host","terminalId"]`) before reaching the browser; input/resize/close/kill with a
  qualified id route only to that host and are refused when it is not connected.
- **Views.** Browser `viewId` → remote view id `r<8 hex of conn>-<viewId>` (≤128, no `:`, the
  remote's own checks at `server/terminal.rs:482`). Shell frames carry `viewId` (the remote
  keeps one viewer per view) and go to exactly that browser view. Agent frames carry none:
  the remote's agent registry keeps one viewer per *connection*, and the hub is one
  connection, so each chunk arrives once for all hub views of that terminal; the hub sends it
  to every browser view it opened on that qualified terminal id. Frames for a terminal with
  no hub view are dropped (no broadcast). (Changed while building: a per-view stamp on agent
  frames would have named only the first view.)
- **Correlation.** Request ids rewritten per connection as in `hub/workspace.rs:395`, except
  `workspace.run` (2.9). Pending requests reuse the same budgets (count, bytes, 30 s timeout).
- **Leases.** On `agent.control` reply the hub records `(host, terminal, channel, generation) →
  conn`. `terminal.input`/`resize` from a connection that was not granted that generation is
  refused at the hub. This is required because every browser behind the hub is the **same
  client** to the remote (one WS, `connection_client_identity`).
- **Input is never queued.** `terminal.input` uses a per-host bounded byte budget (256 KiB
  in the sink channel, permit released when the sink writes). Over budget, or host not
  connected → `input_not_delivered` to the sender; nothing is held for later. On disconnect
  the sink task is aborted (`hub.rs:612`) and what it held is discarded, not resent.
- **Disconnect.** Extend `hub.rs:613-615` to call `fail_runtime_requests(host)`: every pending
  runtime request gets `remote_outcome_unknown`; every pending close/kill is recorded as an
  unconfirmed stop; view and lease maps for the host are cleared. No re-open is sent by the hub.
- **`forward()` stops dropping silently**: the legacy session paths it serves
  (`session.delete`, `commands.list`, subscribe) get `host_unavailable` when not connected
  (one guard in `forward` returning `bool`, callers fail on `false`).
  (Corrections found while building: the relay refuses a disconnected or non-relaying host
  with `remote_unavailable`, the code the workspace relay already uses; `host_unavailable` is
  only the legacy `forward()` path. Only `server/session.rs` callers fail on `false` in this
  lane; the legacy callers in `server/terminal.rs`, `agents.rs`, `fs.rs`, `workspace.rs` and
  `mod.rs` belong to other lanes and still ignore it. A relayed `terminal.kill` needs a
  `requestId` and a view of that terminal on the same browser connection, as well as the lease.)

### 2.7 Reconnect reconciliation (web-driven reads, remote-decided)

On `host.info` going back to `connected` (or on page load), each remote persistent view:

1. Reads: `terminal.list{sessionId, hostId}` for shells, `agent.lifecycle.get` for agents.
2. Compares with the incarnation it shows:
   - same incarnation, alive → `terminal.open`/`agent.terminal.open` with `expectedIncarnation`
     (attach-only); the replay replaces the screen (repaint semantics, ARCHITECTURE "Terminal
     continuity");
   - exited → "Exited (code)" as for a local runtime; no Start offered automatically;
   - different incarnation → "A different process now runs here"; attaching is a person's click
     (a fresh open without `expectedIncarnation` is still attach, since the process is alive);
   - unknown → stays read-only "State unknown", re-read on the next host event.
3. An unconfirmed stop (hub list or the view's own record) is resolved by the same read: row
   gone or exited → show closed; same incarnation alive → "Close was not confirmed. Close
   again?" (a person's click sends one new close); different incarnation → the intent is
   void, the new process is never stopped by it.
4. Input stays disabled until a new `agent.control.acquire` succeeds.

A close/stop **while disconnected** is refused at once (`remote_unavailable`); the tab stays.
A remote **core** restart with perchd alive: the remote's `recover.rs` reattaches, incarnations
are unchanged, so step 2 attaches. Remote **perchd** death: exited/unknown, never relaunched.
A local **hub core** restart: browsers reconnect; `session.list` from the remote repopulates
`remote_sessions`; views run the same reads. Explicit new-runtime opens are refused until the
host's session list has arrived (the route check above).

### 2.8 Lost save acknowledgement

- Hub: unchanged semantics (`fs.write` in flight at disconnect → `remote_outcome_unknown`).
- Web `filesystemStore.ts`: on `remote_outcome_unknown` for an `fs.write`, mark the document
  `saveUnconfirmed` with the content it sent. On reconnect send only `fs.read`: if disk content
  equals the sent content, adopt the returned `version` as saved (no write); else show the
  normal conflict with both versions. No automatic `fs.write`.

### 2.9 Remote Run

- Web: `> command` on a remote workspace is offered when the host relays `workspace.run.v1`
  (`Navigator.tsx:31`); the confirmation names the host, as today.
- Hub: `workspace.run` with a qualified `workspaceId` routes to its host; the **request id is
  forwarded unchanged** because it is the remote's durable one-shot key (`claim_workspace_run`).
  ponytail: a browser that reuses another browser's UUID is refused "already admitted" by the
  remote, never run twice; isolation by id derivation would need uuid's `v5` feature.
- Remote: unchanged `handle_workspace_run` (its `host_id == "local"` check holds on the owner).
  The reply registers `run-<requestId>` in `remote_sessions` and relays `workspace.run.started`
  (removed from the drop list at `hub.rs:1571`).
- Lost reply: `remote_outcome_unknown`; reconcile by looking for session `run-<requestId>` in the
  host's `session.list` (deterministic, `server/terminal.rs:620`). Found → open its tab
  attach-only; absent → "Not started; nothing ran". Never resent.

### 2.10 Remote background worktree jobs

- `worktree.job.start` routes by qualified `parentWorkspaceId` or explicit `hostId` through the
  workspace relay (add to `route_workspace_request` match and `capability()` →
  `worktree.job`); `cancel`/`retry`/`dismiss` take a qualified `jobId`. Retry and cancel are
  person actions only, refused while disconnected.
- Replies/events: `worktree.job.started` correlated as usual; `worktree.jobs` (sent by the
  remote on connect, `server/mod.rs:2507`, and on change) is tagged `hostId`, its `jobId`s
  qualified, cached per host like `remote_orders` and replayed to new browser connections.
  Web keeps one list per host. While the host is offline its rows stay, labelled offline.
- Lost `job.start` reply: unknown; reconcile from the next `worktree.jobs` (a job or a
  workspace at that path). Remote core restart drops its in-memory jobs (`worktree_jobs.rs:7`);
  an interrupted checkout is found by worktree discovery, as locally.

### 2.11 Remote media/download transport

- Transport: chunked `fs.content.read` over the existing authenticated hub WS (no new HTTP
  client dependency, no second credential path). Remote handler reuses
  `FileService::open_content` (`server/fs.rs:494-497`), confined and symlink-safe as locally.
- Hub `workspace-file` (`server/fs.rs:467`): after `authorize_request` (unchanged), a qualified id
  whose host is connected and relays `fs.content.v1` streams the body by sequential 1 MiB
  chunk requests through the workspace relay; one chunk in flight per download, at most 4
  downloads per host, 256 MiB per response (413 above), 30 s per chunk. `Range` maps to
  offset/length. Every chunk pins `expectedVersion` from the first; a change aborts the
  stream, so a mixed file is never served. A failure after headers truncates the body (the
  browser sees a network error), never a silent partial file.
- Not connected / unsupported → 503 "Remote unavailable; no local file was read". Never a local
  path.
- Headers as the local route plus `Content-Security-Policy: sandbox`; SVG and unknown types are
  `attachment`; `?download=1` forces `attachment`. Relay phones get it through the existing
  `workspace-file` relay route, with its 64 MiB limit.
- OS-default open / Reveal stay local-only; for a remote file the UI offers Download (a local
  copy by explicit action).
- ponytail: base64 over JSON costs about 33% and one round trip per MiB. Upgrade path: binary
  WS frames between hub and remote.
- (As built: a fifth concurrent download from one host is refused with 429, not queued. SVG is
  now `attachment` on the local route too; `<img>` still renders it, so only navigation to the
  file changes.)

## 3. Guarantees and their tests

No paid turns anywhere below: remote agents use the generic shell provider
(`agent_fleet::TERMINAL_PROVIDER`) through `agent.terminal.open`.

| # | Guarantee | Cargo (focused) | Loopback Playwright (`remote-workspace.config.ts`) | localhost-SSH probe |
|---|---|---|---|---|
| G1 | No local fallback | `hub/runtime.rs`: qualified terminal/session ids never reach local handlers; unknown session refused | RR1: open a remote shell; the hub's `PERCHD_DIR` daemon lists no session | hub-side daemon untouched |
| G2 | No blind mutation retry | close/kill in flight + `fail_runtime_requests` → unknown; remote rx empty after reconnect | RR4: close in flight, disable, enable → only `terminal.list` sent (WS spy) | tunnel kill mid-close |
| G3 | No queued keystrokes | input while disconnected and over budget → `input_not_delivered`; remote rx empty after reconnect | RR2: disable host, type, enable → typed text absent from the remote screen | type during tunnel loss |
| G4 | No duplicate launch | remote side: open with `expectedIncarnation` on an exited runtime → `runtime_exited`, perchd `List` count unchanged | RR2: after reconnect `echo $$` prints the same pid; remote daemon session count unchanged | after hub restart, same pid and incarnation |
| G5 | Incarnation tells reuse from reattach | perchd: same id created twice (after Remove) → different incarnations; core: old `expectedIncarnation` → `runtime_incarnation_changed`, close refused | RR3: kill the remote shell, open a new one in the pane, stale close refused | |
| G6 | Lost save ack | hub: `fs.write` forwarded then disconnect → unknown, no resend | vitest `filesystemStore.test.ts`: unknown `fs.write` → reconnect sends only `fs.read`; equal content adopts version; different content → conflict | |
| G7 | Offline close never reports success | `forward()` returns false → `host_unavailable` | RR4: disabled host, close tab → refused, tab and pane stay | |
| G8 | Lease isolation behind the hub | input with a generation granted to another browser conn → refused at the hub | RR5: two pages on one remote shell; only the lease holder's input lands | |
| G9 | Remote Run one-shot | hub forwards the browser UUID unchanged; reply registers `run-<id>` | RR6: run `echo run-ok`, output in a new tab; resend same id → "already admitted" | run once over ssh |
| G10 | Remote jobs relay | job list tagged/qualified per host; cancel on a qualified id routes to its host only | RR7: start a job on the remote fixture, row shows the host, completes; cancel removes the checkout on the remote | |
| G11 | Bounded authenticated media | proxy: no token 401; disconnected host 503 without opening a same-named local file; Range; 256 MiB cap; version change aborts; SVG attachment | RW2 updated: 200 with bytes when `fs.content.v1` is relayed; RR8: `../` refused, disabled host 503 | download over ssh |

Loopback spec: new `e2e/remote-runtime.spec.ts`, added to `testMatch` in
`remote-workspace.config.ts`; it reuses that spec's `configure(HOST, enabled)` disable/enable
helper. A hub-core restart is not in loopback (fixed `webServer`); the probe covers it.

localhost-SSH probe: `scripts/remote-runtime-over-real-ssh.sh` (copy of the
`machine-over-real-ssh.sh` pattern: user-mode sshd, temp HOMEs, cleanup trap) driving an ignored
`crates/perch-core/tests/remote_runtime_ssh.rs`. It installs the built `perch-core` into the
temp remote HOME, starts a hub core with isolated `PERCH_DB`/`PERCH_HOSTS`/`PERCHD_DIR`/
`PERCH_SETTINGS` and a host pointing at `box`, then over the hub WS: open a shell and a
terminal-provider agent, record pid + incarnation; kill the tunnel ssh (disconnect); type
(refused); wait for reconnect; reattach (same pid/incarnation); restart the hub core with the
same DB; reattach again; Run once; download a file; close both (confirmed); assert the remote
perchd lists no Perch session; cleanup stops the remote core and perchd under the temp HOME, the
ssh control master and sshd. Prerequisite: the tunnel uses `ssh::ssh_program()` (`hub.rs:874`,
one-line fix), so `PERCH_SSH` reaches it. Needs `tmux` locally (present at
`/opt/homebrew/bin/tmux`) because hub auto-start runs through tmux.

## 4. Phases (disjoint file ownership)

All protocol edits are in phase A, so later phases do not touch the two protocol files.

| Phase | Owns | Depends on | Delivers |
|---|---|---|---|
| A. Wire + owner semantics | `protocol.rs`, `shared/src/protocol.ts`, `tests/protocol_parity.rs`, `perchd/src/proto.rs`, `perchd/src/server.rs`, `perch-core/src/daemon.rs`, `terminal.rs`, `workspace_terminals.rs`, `agent_runtime.rs`, `server/terminal.rs`, `server/mod.rs` (capabilities), `server/fs.rs` (`fs.content.read` handler only) | none | 2.3, 2.4, 2.5 on the remote side; G4/G5 remote tests |
| B. Hub runtime relay | `hub/runtime.rs` (new), `hub.rs` (allow-list rule, drop list, disconnect hook, `forward` guard, tunnel `ssh_program`), `server/dispatch.rs`, `server/session.rs` (forward-false handling), `ssh.rs` (`pub(crate)`) | A | 2.6, 2.9 hub part; G1-G3, G7-G9 cargo |
| C. Web runtime views + reconcile | `views/AgentCliTerminal.tsx`, `views/PersistentAgentTerminal.tsx`, `views/PersistentTerminal.tsx`, `workspaceTerminals.ts`, `agentTerminals.ts`, `filesystemStore.ts` (+ test), `components/Navigator.tsx`, `e2e/remote-runtime.spec.ts`, `e2e/remote-workspace.config.ts` | A, B | 2.7, 2.8, 2.9 web; G6 vitest; RR1-RR6 |
| D. Remote worktree jobs | `hub/workspace.rs` (job routing, qualification, cache), web worktree-jobs store/row (`components/` file that renders `worktree.jobs`), RR7 in `remote-runtime.spec.ts` (coordinate with C: separate `test.describe`) | A | 2.10; G10 |
| E. Remote media | `server/fs.rs` (`file_content` proxy branch), `hub/workspace.rs` (`fs.content.read` capability; after D or same agent), `components/WorkspaceFiles.tsx` (download affordance, remove the 501 explanation when relayed), RW2 update | A, (D for `hub/workspace.rs`) | 2.11; G11 |
| F. Probe + docs | `scripts/remote-runtime-over-real-ssh.sh`, `tests/remote_runtime_ssh.rs`, `docs/ARCHITECTURE.md` (remote section), `docs/ROADMAP.md` item 1/3, `docs/PUBLIC-ALPHA.md` §4C ticks that are proven, `docs/TESTING.md`, `docs/evidence/remote-runtime-2026-11.md` | B, C, D, E | G-probe; D3 stays unproven |

Parallelism: after A, B and D can run at once (B owns `hub.rs`, D owns `hub/workspace.rs`); E
follows D in `hub/workspace.rs` or is done by the same agent; C follows B. Checks per phase:
`cargo test -p perch-core`, `cargo test -p perchd` (A), `npm test` (C/D/E), `cargo fmt --check`,
`cargo clippy --workspace --all-targets`, and `cd e2e && npx playwright test -c
remote-workspace.config.ts` (C onward).

## 5. Risks

1. **One remote client behind the hub.** All browsers share one remote client identity, so lease
   isolation is the hub's map (2.6). A bug there lets one browser type into another's lease.
   Mitigation: G8 tests at both cargo and Playwright level; the remote still rejects stale
   generations.
2. **Legacy remote agent path relaunches on re-attach** (`terminal.create`+`agentAttach`, 1.). It
   stays for remotes without `runtime.relay.v1`; it is not an owned runtime and must not be
   cited as one. Retiring it is a follow-up.
3. **Version skew.** A new hub with an old remote: no `runtime.relay.v1`, so legacy behaviour
   and the existing refusals. An old perchd without `incarnation` in `Created`/`Attached`:
   relayed opens refused `runtime_state_unknown` until perchd is updated (update is out of
   scope; the message must say so).
4. **Silent drops in `forward()`** affect every legacy remote family today; changing it to
   report `host_unavailable` may surface errors in UI paths that relied on silence (E2/E4/E8
   main-config specs should be rerun once, paid Haiku, only when the lead approves).
5. **Replay size and timeouts.** An agent attach replay is up to 4 MiB (ARCHITECTURE "Terminal
   continuity"); it fits the 32 MiB relay budget, but a slow tunnel can hit the 30 s timeout
   and report unknown for an attach that succeeded. Attach is a read, so the view may re-read;
   it must not loop (one automatic attempt per host event).
6. **Route map before `session.list`.** After a hub restart `remote_sessions` is empty until the
   remote's list arrives; legacy raw-id requests in that window fall to local handlers, which
   fail because the session is unknown locally. The new families require `hostId` and fail
   closed instead.
7. **Agent forwarding.** The tunnel always passes `-A` (`hub.rs:876`), while PUBLIC-ALPHA §5
   wants forwarding opt-in. Not in this scope; record it in the findings file.
8. **Base64 media cost** (2.11) and in-memory pending stops (2.4) are accepted ceilings, marked
   `ponytail:` in code.
9. **Loopback is not D3.** The localhost-SSH probe proves the SSH plumbing and reconnect logic
   on one machine (macOS both ends). The Linux host, remote platform and real network remain
   unproven.

## 6. Unresolved questions

- Should a "different process now runs here" pane offer attach at all, or only show the new
  process as a new tab? This design attaches only on a person's click.
- Is 256 MiB the right per-download ceiling for remote media (the local route has none)?
