# Roadmap archive: native UI mode, Projects and sub-sessions (2026-11)

Moved out of [ROADMAP](../ROADMAP.md) on 2026-12-10, unchanged: the plan and slice-by-slice record of the native UI mode
(Chat over the attached CLI), Instructions, subagent rows, Perch sub-sessions and orchestration, "Perch's version of Claude
Projects and sub-sessions" and "Projects parity". It was written between 2026-11-05 and 2026-11-11 and describes what was
built or open then. Several "Not yet" lines are done since (prompt recall, subagent rows, the Chat view of the native
app, Project home); the code, [ARCHITECTURE](../ARCHITECTURE.md), [ARCHITECTURE-AGENTS](../ARCHITECTURE-AGENTS.md) and
[NATIVE-UI-PARITY](../NATIVE-UI-PARITY.md) are current, and ROADMAP lists what is open today. `NativeCliChat.tsx` and
`WorkspaceFiles.tsx` named below no longer exist.


## Next: native UI mode, then Projects and sub-sessions

Owner direction 2026-11-05 ([decision](../DECISIONS.md),
[research](../evidence/agent-workspaces-2026-11-05.md)). Order: polish UI mode first;
each later step builds on it. Terminal stays the default for every agent; Chat
is opt-in per agent until the user changes it.

### 0. Native UI mode at Claude desktop's level (first)

**Target changed 2026-11-06 ([decision](../DECISIONS.md)): Claude desktop's Code tab, not
Orca parity.** The transport stays the attached TUI for every provider. The desktop's
competence is mostly product design that works over it; a Claude-only stream-json
mode comes later, only for what needs it (queue cards with Send now, rewind with file
restore, streaming, context breakdown). Ranked gaps that work over the PTY
([evidence](../evidence/claude-projects-subsessions-2026-11-06.md)): status and nested
child rows; per-turn changes card; subagent rows (SubagentStart/Stop hooks plus
sidechain transcripts); docked task list (TodoWrite/TaskCreate); permission-mode and
model/effort pickers sent as typed commands with a read-back; plan box; `/compact` and
compaction markers; fork (`--resume --fork-session`).

**Working list: [NATIVE-UI-PARITY.md](../NATIVE-UI-PARITY.md)**, a row-by-row
checklist with Orca source files named (Orca stays the code reference for the
terminal-backed rows). Pick rows from it; the bullets below are the summary.

`NativeCliChat.tsx` renders hook/transcript snapshots and types into a verified
empty prompt. Learn from Orca's Chat UI and T3 Code:

- **Transport (decided 2026-11-05): attach to the user's real TUI.** UI mode
  reads and drives the same PTY process as Terminal (Claude hooks, Codex private
  app-server, Pi/OMP extension), so switching is instant and lossless and
  extension dialogs keep working. A headless stream-json/RPC chat (T3 Code's
  design, switch by resuming) is a possible later mode for Claude and Codex only;
  Perch never sees or stores credentials either way.
- **Composer.** Enter queues as reorderable cards while a turn runs; Steer sends
  into the turn where supported; Stop; Rewind to a message (idle only); `/compact`;
  one slash/skill picker; `@file`; image paste; prompt recall. Claude's model, effort and
  permission-mode pickers type the CLI's own command at an idle, verified prompt and show only what the
  CLI reads back (landed 2026-11-06; Codex, Pi and OMP have none yet, see [cli-probes](../evidence/cli-probes-2026-11.md)).
- **Send states.** Sending / Not sent (Retry) / unconfirmed after a restart,
  settled from the transcript; never resend a steer or an unproven message.
- **Approvals and questions in the UI.** Claude permission prompt tool and
  `AskUserQuestion`; Codex `requestApproval`. Number keys answer choices; answered
  cards stay as receipts. Phones answer exactly like desktop (decided 2026-11-05).
- **Transcript.** Collapsed tool/thinking runs, inline diff cards, per-turn
  changed files (reuse `agent_change_snapshots`), context-use ring, message rail,
  find, a background-task strip, and subagent child rows (step 2).
- Restore open chats after a restart; offer to resume interrupted ones.

Done so far (2026-11-05): Hosted chat removed, one global Chat/Terminal switch
(Terminal default); composer's one round button (Send, Queue while working, Stop
in its place when the draft is empty, Esc stops, disabled reason as title) and
honest send states (pending copy in the transcript; an unconfirmed send is never
replayed and returns to the composer as a new message); one autocomplete menu
(`/command` at the start of a Claude message, `$skill` for Codex, `@file` for
every provider, from `commands.list` and `fs.search`); attach button, paste and
drop stage files on this computer and send their paths with the message (remote
sessions: not yet). Commands and skills come only from Claude and Codex today.
Live-checked on Claude, Codex, Pi and OMP with cheap models
(`e2e/native-composer.spec.ts`): `@file` mention, image path and the command or
skill menu reach the agent. Found and fixed: Claude swallowed Enter when an image
path was pasted (Enter is now a separate write), and Codex 0.166 skills never
listed (the parser matched prose naming the heading).
Approvals and questions: the provider's own events say a turn is blocked (Claude
hooks, Codex app-server, OMP `ask`/approval events, Pi 1.5 `ui_prompt_start`,
which also covers dialogs from extensions the user installed). While blocked the
PTY screen is read (`native_ui/dialog.rs`) for a known choice list: numbered
(Claude, Codex, Pi extensions that copy Claude's dialog; one digit) or radio rows
in a box (OMP `ask`; arrow keys then Enter). The card's buttons or number keys
write those keys under the input lease, only if the screen still shows the same
prompt (`agent.ui.answer`, fingerprint `promptId`). Answered cards stay as
receipts. Typed answers, multi-select and any dialog shape not listed show
"waiting for you, switch to Terminal"; a new extension dialog needs one more
known shape in `dialog.rs`, never a guess. Orca does the same for Pi (state only,
no choices) and answers OMP plan reviews through an extension channel; T3 Code
owns Pi in RPC mode, which this attach-to-the-TUI design does not have.
Live-checked: Claude `AskUserQuestion`, Codex command approval, OMP `ask`, Pi
`ask_user_question` (when installed). Perch launches Claude and Codex with
approvals bypassed, so only questions appear by default. Claude's plan review
(ExitPlanMode) is a card with the plan (live-checked 2026-11-06); OMP tool approvals and
plan reviews are not yet shaped. Phones answer like desktop (decided
2026-11-05); they need the input lease like any other client.
Transcript: runs of thinking, tool calls and results fold into one expandable row
(open while the agent works); the last complete turn's changed files list under the
transcript with a lazy inline diff (`useLastTurnChanges`, `git.status` `lastAgentTurn`
plus `git.diff` compare); Cmd/Ctrl+F finds across messages and run contents; a
prompt rail jumps between user messages. Also fixed: a plain Claude launch read as
`claude-agent-teams` (same executable, last catalog entry won), which dropped its
native bridge.
Context ring (toolbar, amber from 70%, red from 90%, tooltip with tokens) for
Claude, Codex, Pi and OMP via `NativeUiSnapshot.context`: Codex reports it
(`thread/tokenUsage/updated`, `last.totalTokens` over `modelContextWindow`), Pi and
OMP report it through `ctx.getContextUsage()`, Claude gives only per-response usage
in its transcript, so its window is judged from the model id (200k for the older families, else 1M) and
the tooltip says "about". OpenCode has no source yet. Live-checked on Claude; the
Pi/OMP/Codex paths are unit-tested and wait on a run when their accounts are
under the usage limit.
Not yet: background-task strip (Orca feeds it from Claude hooks and structured
child work, the same SubagentStart/SubagentStop source step 2 needs, so it lands
there), queue cards, Steer, Rewind, `/compact` shortcut, prompt recall, Claude
stream-json (not needed for approvals now).

### 1. Instructions: Project and Workspace instructions and files

**Done 2026-11-06 for local Projects and Workspaces** (slice 1 below; ARCHITECTURE).
Not done: the read-only view of the repo's own `CLAUDE.md`/`AGENTS.md`, and remote
Projects. Claude and Codex both read `AGENTS.md`, so Instructions add only
privacy (not in the repo) and per-Workspace text; the missing half of Claude Projects
is persistent memory ("Projects parity" below).

Claude-classic-Projects style, stored **privately by Perch** per Project (and
Quickchat), not in the repo: shared instructions plus reference files/folders that
every new agent session there receives at launch. **Must work for Pi, OMP,
Claude and Codex** in the first cut; label other providers unsupported. Launch
flags (from each installed CLI's `--help`, 2026-11-05; recheck per version):

| Agent | Instructions (appended, never replacing the default prompt) | Reference folders |
|---|---|---|
| Claude | `--append-system-prompt-file <file>` (checked live 2026-11-06; 2.1.319 `--help` names it under `--bare`, and `--append-system-prompt <text>` works too; Claude also pins the prompt on resume, `--system-prompt-snapshot`) | `--add-dir` |
| Pi | `--append-system-prompt <file>` (text or file contents) | none: list paths in the instructions |
| OMP | `--append-system-prompt=<file>` | `--add-dir=` |
| Codex | `-c developer_instructions=…` (not `model_instructions_file`, which replaces the base prompt), passed to the shared app-server that builds each thread | none: the TUI refuses `--add-dir` with `--remote` (0.166), so list paths in the instructions |

Codex's Instructions text travels in argv (`-c developer_instructions=…`), so a local `ps`
can read it. Accepted: Instructions are shared context, not secrets (never put a credential
in them).

Only appended flags; never `--system-prompt` or `--no-context-files`, so repo
`AGENTS.md`/`CLAUDE.md` keep loading. Show the repo's own
`CLAUDE.md`/`AGENTS.md` and Claude memory beside it, read-only. No hosted
knowledge search. Remote Projects keep theirs on the owning core.

### 2. Observe native subagents and teams

Done for Claude's native subagents as roster rows (2026-11-06, `native_ui/subagents.rs`): read from Claude's per-session `subagents/`
files, not from hooks. Still open below: a read-only child transcript, Codex, Pi/OMP, teams.

Child rows under a session, with status, description, model and a read-only
transcript: Claude `SubagentStart`/`SubagentStop` hooks plus
`<session>/subagents/agent-*.jsonl` and `.meta.json` (undocumented; best effort);
Codex `parentThreadId`; Claude agent teams via `TeammateIdle`/`Task*` hooks and
`~/.claude/{teams,tasks}` when the user enabled them. Worktree subagents link to
their diff. Stop a child only where the provider offers it (Codex app-server,
Claude structured session).

### 3. Perch sub-sessions and orchestration

What Claude agent teams do, across providers: full sessions, not in-process
subagents, that a lead and the user can see, message and stop.

- **Runs you start.** A Perch-owned run graph: lead session, child sessions
  (any provider/model, same Workspace or a new worktree), a shared task list, messages
  and reports. Children are ordinary Perch sessions shown under their parent.
- **Child session from here.** User-started, optionally seeded through the
  Context Bridge (explicit send).
- **Agents take part through a `perch` CLI, not an MCP server** (no tool schemas in
  every context). They learn about it from a short appended pointer, not a skill
  (decided 2026-11-06; see the plan below). Built: `spawn`, `suggest`, `list`, `read`,
  `stop`, `send`, `inbox`, `cancel`, `steer`, `interrupt`, `report`, `guide`, `whoami`
  (not built, and not planned: `wait`, `tasks`). Authority is a per-session token in the
  launched environment, checked by the core; it only reaches its own run.
- **Reports.** Built as slice 8: a cheap model (Claude `haiku`, Codex `gpt-6-luna`)
  summarizes each finished child turn through the provider's own CLI and the user's
  login; the child's own `perch report` wins, else the last message.
- **Delivery.** Automatic within a run the user started, only into an idle,
  verified-empty prompt (or queued until idle); logged in both transcripts and
  the run view; pause/stop the run at any time. Never paste into a busy PTY,
  never auto-approve a permission. Bounded children, depth and messages per run.
- **Workstream changes:** one combined changed-files view across a run.

Start: `crates/perch-core/src/native_ui/`, `agent_fleet.rs`,
`server/agent_history.rs`, `context_bridge.rs`, `packages/web/src/views/NativeCliChat.tsx`.

#### Perch's version of Claude Projects and sub-sessions (decided 2026-11-06)

Anthropic's Claude Code Projects (public beta, claude.ai/code and the desktop app, not
the CLI; read from `code.claude.com/docs/en/claude-projects`) is a coordinator
conversation that starts a thread per task. Each thread is a separate session, usually
in the cloud on its own branch, optionally on your machine through Remote Control. Shared
instructions and memory, a file library and an Overview of what finished, what is ready
and what needs you sit around it. Its sub-sessions (desktop) let one session list, read,
message and archive others. Both live on Anthropic's side; Perch cannot drive them without
account credentials, and neither crosses providers. Perch builds its own version on its
own sessions, so Claude, Codex, Pi and OMP can work together. Steps 1 to 3 above are this
version; the slices below replace their implied order.

**Decided** (2026-11-05, settled 2026-11-06: [decision](../DECISIONS.md),
[evidence](../evidence/claude-projects-subsessions-2026-11-06.md))

- **No new noun.** "Project" stays the repository. Shared context is
  **Instructions** on a Project or Workspace; children are chats nested under their lead.
- **Coordinator: an ordinary lead session the user picks**, any provider. Perch never
  splits, assigns, retries or summarises work and hosts no model (no coordinator chat,
  scheduler, kanban or planner).
- **Built on ordinary Perch sessions** and the attached TUI, not structured/RPC chat.
- **Shared context, first cut (since extended: reference files, Project memory, see Projects parity below):**
  Instructions (16,000-character cap, Anthropic's limit) plus reference folders, a snapshot pinned per launch
  with its provenance; a per-run notes folder of plain files that agents read on demand and that is never
  injected.
- **Agent entry: an appended pointer, not a skill.** Each Perch-launched session gets
  at most 300 characters through the same append flags as Instructions ("You are in
  Perch session X; run `perch guide` for coordination"); `perch guide` serves the full,
  version-matched text lazily. Only Perch sessions pay; nothing is installed into user
  skill folders. Codex has no per-session skill path, so a skill would need a global
  install. A skill may come later as an opt-in for agents started outside Perch.
- **One `perch` binary.** Agent commands at top level (`whoami`, `guide`, `spawn`,
  `list`, `send`, `inbox`, `report`, `stop`); perchd's current connect-only verbs move
  under `perch daemon …` and stay as aliases.
- **Who may spawn:** any turn of a lead (owner decision 2026-11-08; the person-opened-turn
  rule was dropped), bounded by per-run limits that are settings. Children cannot spawn
  (depth 1).
- **Same Workspace by default**; a child gets a worktree only with `perch spawn --worktree`.
- **Reports are claims, not proof.** Separate records for lifecycle (perchd/provider
  events), "needs you" (pending approval or question, never a model claim), delivery
  receipts, and the agent's own `perch report`. A Stop-hook last message (first 400
  characters) is a labelled fallback. Unknown or disconnected state stays unknown.
- **Messages:** a durable core queue; handed to the receiver at once: an idle one
  starts a turn (Pi/OMP prompt, Codex `turn/start`, for Claude an input-lease take plus
  verified-empty prompt in one step); a busy Pi/OMP takes it in its own follow-up queue;
  a busy Codex or Claude (no follow-up queue) gets it as a steer into the running turn
  (the paths `perch steer` uses). Receipts: delivered / queued in the agent / steered. The envelope names the sender and origin; bodies up to 2,000
  characters, longer ones go to the notes folder with a pointer; a leading `/` is
  neutralised so a message cannot run a command. A message never approves anything.
  Re-validated at delivery (incarnation, scope, cancellation); survives a restart
  without duplicating.
- **Credentials:** a token per session incarnation, stored hashed (like device tokens),
  allowed only operations on its own run, checked before any other credential; the
  core address comes from a 0600 discovery file. Unset in the post-exit login shell,
  revoked when the agent exits; a child never inherits its parent's. That agent's
  subprocesses can read it: scope, not secrecy, is the protection.
- **Limits, enforced in the core before dispatch:** 4 concurrent children, 8
  descendants per run, depth 1, 50 messages per run, 10 automatic wakes of the lead per
  human message.
- **Overview, first cut:** children nest under their lead in the sidebar (By status
  still shows Needs you), and the lead's chat has a compact family strip (state, waiting
  on you, last report). No tab or drawer, no decision gates: a lead asks in its own chat.
- **Phone:** the same as desktop for viewing, messaging, stopping and answering a child
  (with the input lease). Spawning runs only on the local core; remote spawning is not built.
- **Provider terms:** recheck each release; allow the Codex app-server only on checked
  versions. A later Claude stream-json mode uses the user's own CLI and login, like the
  desktop app.

The ten questions these settle (as posed 2026-11-05; answers above):


1. **Who coordinates.** A normal session of any provider the user picks as lead
   (leaning yes; Perch never assigns, retries or summarises work), or a Perch-run
   coordinator chat (reverses "no coordinator chat"). Being an ordinary session does not
   by itself keep the old decision: the line is behavioural. A user-chosen session that
   spawns and messages children is fine; Perch deciding what to split, retrying or
   synthesising is not.
2. **What a Project holds.** Instructions only (as step 1), or also reference files, a
   shared memory file and a library. Memory needs a scope and atomic, conflict-safe
   updates, and agent-written memory or documents must never silently become trusted
   instructions. Size limit (Anthropic's is reportedly 16,000 characters; unconfirmed).
   One per Project or also per Workspace; can a session opt out.
3. **Naming.** "Project" already means a repository in the sidebar.
4. **Overview.** A drawer, a tab, or only child rows plus Needs You; whether a lead can
   ask the user a question (decision gates) in the first cut.
5. **Reports are claims, not proof.** An agent's `perch report` or a Stop-hook last
   message does not show the work finished, tests passed or a PR is ready. Keep lifecycle,
   task disposition, delivery receipts and reports as separate records; label the hook and
   last-message paths as fallbacks; unknown or disconnected state stays unknown.
6. **Message authority.** Agent-originated sends are not Context Bridge's reviewed,
   explicit send, so they need their own provenance and authorisation. Prefer a
   provider's own queue (Pi, Codex and OMP through the bridge) over typing into a PTY. For
   Claude, checking the prompt and taking the input lease must be one step, not two.
   Queued messages are re-validated at delivery for session incarnation, scope,
   cancellation and authority, and survive a restart without duplicating.
7. **Credentials.** A token per session incarnation, bound to explicit operations and
   targets; a child never inherits its parent's. Environment delivery is not isolation from
   that agent's subprocesses. Audit propagation through the launch bootstrap (it snapshots
   the core environment by default), tmux, resumed sessions, logs and remote launches.
8. **Limits.** Children, depth, descendants, messages and turns are capped and enforced
   before dispatch; usage reported afterwards cannot stop runaway cost.
9. Remote and phone: may a phone approve, message or stop a child? Remote spawning is
   not built.
10. Codex app-server and Claude structured sessions: re-check provider terms each release;
    Anthropic paused, not dropped, SDK subscription changes.

**Slices, in order.** Source policy, checks and choices not to reverse:
[PROJECTS-WORKER-GUIDE](../PROJECTS-WORKER-GUIDE.md).
One at a time; each ends with its check passing, docs updated and a local commit. Live turns only on `claude-haiku-4-5` or `gpt-5.6-luna`. Claude-desktop
UI rows from step 0 continue between slices.

0. **Feasibility spike. Done 2026-11-06** (table in the
   [evidence](../evidence/claude-projects-subsessions-2026-11-06.md)). The pointer reaches
   all four models (Claude and Pi by text or file, OMP by file, Codex by
   `-c developer_instructions` on the TUI and the app-server); every `PERCH_*` name,
   `_TOKEN` included, reaches the agent's shell tool (Claude 2.1.319 did not scrub);
   Pi/OMP follow-ups queue until the turn ends; Codex does **not** refuse a busy
   `turn/start`, it joins the running turn, so idle delivery is the core's check alone.
   Nothing contradicted the plan.
1. **Instructions injection. Done 2026-11-06** (local Projects and Workspaces; remote ones
   and the read-only view of the repo's own `CLAUDE.md`/`AGENTS.md` are not done).
   Store per Project/Workspace, pin a snapshot
   per launch, record provenance; apply on wake/resume, the shell shim and the Codex
   app-server. Check: Rust unit tests for argv per provider and the snapshot; a live
   haiku/luna turn per provider quoting a marker from the instructions; repo
   `AGENTS.md`/`CLAUDE.md` still load.
2. **UI rows sub-sessions need:** status with nested child rows, subagent rows from
   SubagentStart/Stop hooks, docked task list. Check: unit tests on the Rust projection;
   e2e with a native Claude subagent and a TodoWrite turn.
3. **Identity and authority. Done 2026-11-06**: session
   incarnation, scoped hashed token in `PERCH_TOKEN`, discovery file `core.json`, the merged
   `perch` binary with `whoami`, `guide`, `report` and `perch daemon …` (old verbs still
   work), the pointer appended to every launch. Tests: a token cannot act outside its run
   or on any other route, a stale incarnation is refused, the post-exit shell has no
   token; live `perch whoami` from all four providers.
   **3a. Done 2026-11-06 — no tokenless local authority:** every route needs a device token,
   the core's local UI token (the desktop keeps it in memory and signs its webview in with a
   one-use code; headless/dev cores publish it in the 0600 `core.json`) or, on `/agent/*`
   only, an agent token; `PERCH_REQUIRE_PAIRING` is a no-op. Federation sends the remote's
   token as a header (SSH hosts read the remote `core.json`). Limit, written in ARCHITECTURE:
   not a boundary against a same-user process that reads the user's files or another
   process's environment (needs an OS sandbox); a federated desktop-app core is unreachable
   over SSH. **3b. Done 2026-11-06 — `perch` ships in the desktop bundle** (macOS and the Linux
   deb/rpm/AppImage `files` in `tauri.conf.json`; release workflow and `reinstall-desktop.sh`
   build it first; `e2e/packaged-perch.check.mjs`). Not done: there is no headless package to
   put it in (open question for the owner), and the Linux packages were not built here. Slice 4
   makes `perch list` the caller's run (decided); the daemon list becomes `perch daemon list`.
4. **Spawn, list, stop and reports. Done 2026-11-06**:
   `perch spawn|list|stop`, parent link (`sessions.parent_session_id`) and `sub_sessions`
   records, limits (4 live, depth 1; since 2026-11-08 per-run settings, no person-turn rule) admitted in one
   transaction before anything starts, an idempotency key, stop confirmed by perchd, reports
   as labelled claims with a last-message fallback, bare `list`/`serve`/`connect` aliases
   gone, `perch guide` extended. Live: a haiku lead spawned a haiku child, read its report and
   stopped it. **Not verified:** a luna Codex child end to end (its quota was spent after it
   started) and `--worktree` live (Rust test only). Deleting a lead stops its live children first;
   Esc in the chat does not (it is not a stop).
5. **Messaging. Done 2026-11-07** (ARCHITECTURE "Messages"):
   `perch send|inbox|cancel`, the durable `agent_mail` queue, idle-only delivery per
   provider, receipts (queued / delivered / unconfirmed / undelivered with a reason),
   the 50-message and 10-wake caps, children's status notes to the lead. Live: a haiku
   lead (chat open) and a haiku child exchanged messages both ways. Delivery rides the
   input lease an open view holds, unchanged, after the idle, empty-prompt and 2 s PTY-quiet
   checks (owner decision 2026-11-07; a composer draft is browser-side and not protected).
   **Not verified live:** delivery to Codex, Pi or OMP receivers.
6. **Family strip and notes folder. Done 2026-11-07** (ARCHITECTURE
   "Family strip"): `crew.get`/`crew.state` (capability `crew.v1`), `parentSessionId` on sessions,
   children nested under their lead in the sidebar, a strip above the lead's composer (state, waiting on
   you, the last message's receipt, the agent's own report, newest traffic first), the run's notes folder
   named in `perch guide`. Live: the strip and the nested row beside a real haiku lead and child; working
   / waiting on you / reported are unit-tested, **"waiting on you" and the phone layout not run live**.

7. **Family strip actions. Done 2026-11-07** (ARCHITECTURE "Family strip
   actions"): Message (default, idle-only, from the person), Steer, Interrupt and Stop on each worker row,
   `crew.act` / `crew.act.result` (capability `crew.actions.v1`) under the lead chat's input lease, receipts
   (`sent` / `confirmed` / `not confirmed`) never retried; the lead may steer and interrupt its own children
   (`perch steer`, `perch interrupt`; refused while the child waits on a person, interrupts capped at 3 per
   child per person's message). Claude steer is offered: its own queue feeds mid-turn text into the turn
   (probed, transcript-confirmed). Live: haiku lead and child, all four actions. **Not run live:** Codex,
   Pi, OMP, a lead's own steer or interrupt, the phone layout.

8. **Cheap-model reporter. Done 2026-11-07** (ARCHITECTURE "Cheap-model
   reporter"): when a child's turn ends, haiku (Claude children; Codex children use `gpt-5.6-luna`; Pi/OMP use
   whichever is installed) writes a 400-character summary from the child's **previous summary plus only that
   turn's events**, so cost stays flat; no periodic model call. A child's own `perch report` of the turn wins,
   else the summary, else the last message; the lead's note and the strip say `Summary by <model>`; settings
   to turn it off or change the models; counted in the spend estimate. Live: haiku lead and child, summary by
   haiku in the note and on the strip. **Not run live:** the Codex runner, Pi/OMP children.
   **8b. Done 2026-11-07** (`reporter.rs`): the model is a setting per harness, each run through
   that harness's own one-shot mode: Claude `haiku`, Codex `gpt-6-luna`, Pi and OMP `provider/model` with no
   default (unset: their children use Claude or Codex when installed, else the last message). Probed Pi and OMP
   with one haiku and one luna call each; the Codex and Claude defaults were checked without spending tokens.

9. **Suggested tasks, sender cards, `perch read`, inbound control** (DECISIONS 2026-11-07).
   **9a. Done 2026-11-07** (ARCHITECTURE "Suggested tasks"): `perch suggest` and, by default, `perch spawn` put a
   card in the lead's chat (Start, Do it here, Options, Start all, Dismiss); a person's click starts the
   sub-session through the same limits and checks as spawn. Setting "Let leads start sub-sessions without asking"
   (default off).
   **9b. Done 2026-11-07** (ARCHITECTURE "Sender cards"): a delivered banner in a user row is a card titled with
   the sender and a link back, for all four providers (parsed in Rust from the snapshot).
   **9c. Done 2026-11-07** (ARCHITECTURE "Reading a sub-session"): `perch read <child> [--turns N]`, lead only, own
   children only, default 2 and at most 5 turns, 8,000 characters, never tool output or file contents.
   **9d. Done 2026-11-07** (ARCHITECTURE "Inbound control"): per session accept / hold / refuse for messages and
   steers from other sessions (row menu and a card in the chat); held ones wait for Deliver or Discard, refused
   ones are `undelivered: refused`; a person's own messages and Perch's notes are never affected. Unit, HTTP and
   jsdom tests only; **no live run**. 9a-9c ran live once (`e2e/suggestions.spec.ts`, haiku lead and child): suggest,
   Start by click, sender card, `perch read`. Not run live: Do it here, Options, Start all, non-Claude receivers.

#### Projects parity (owner direction 2026-11-07; items 1-4 and 6 built as noted, 7 not planned)

Goal: the same feature set as Claude Code Projects (beta), built on Perch sessions and
across providers ([DECISIONS](../DECISIONS.md) 2026-11-07, compared in the
[evidence](../evidence/claude-projects-subsessions-2026-11-06.md)). Gaps, in order:

1. **Persistent project memory (a must).** Agent-written files plus an index, scoped to
   a Project, surviving the lead session (the per-run notes folder dies with its lead).
   Constraints carried over from the earlier decisions: separate from Instructions and
   never merged into the trusted prompt; contents not injected, only a short pointer or
   index (agents read files on demand); each file records who wrote it and when; people
   can review, edit and delete; atomic writes with a revision check so concurrent
   writers conflict instead of overwriting; what an agent reads there is information from
   a peer, not instructions. **Slice 1 built (2026-11-08):** `memory.rs`, `memory.*` messages
   (`memory.v1`), `perch memory list|read|write|delete`, tests; storage, scope, caps and
   conflict rules settled in [DECISIONS](../DECISIONS.md) 2026-11-08. **Memory dialog built** (Project menu: list, edit, create, delete). **Not built:**
   showing the repo's own `CLAUDE.md` memory beside it. **Ran live 2026-11-11:** a haiku
   lead wrote and read a file (`e2e/memory-live.spec.ts`); other providers and a second session reading are not run. **Opt-out built 2026-11-11 (per Project, not per session):** a switch in the Memory dialog; off refuses the Project's agents, people keep editing. **Cleanup built 2026-11-10:** removing a Project removes its memory folder
   (`memory::remove_project`, from `project.remove`; the startup purge of legacy archived Projects does not).
2. **Library.** Pickable files and folders for a project (Claude: 100 files per pick, 10
   folders). **Built 2026-11-11 (as a list, not a picker):** Instructions' reference list takes files and
   folders, up to 100 entries (16 directories); files are listed in the text for every provider, folders also
   granted with `--add-dir` where the provider can. **Not built:** a file picker and showing the list on Project home.
3. **Project home.** (Layout decided 2026-11-10: a main-view tab per Project. **Built 2026-11-11:** the tab (`stock:project-home`, sidebar Project menu "Project home", command
   `project.home`) with the Overview grouped by state (Ready for review, Waiting on you, Working, Landing, Idle,
   Resolved), plus Instructions and Memory buttons. **Not built:** the reference list shown on the tab, a search
   box, a per-thread PR refresh button.) "No new noun" still holds unless the owner renames it.
4. **Branch/PR status per thread** (Claude's Landing state). **Built 2026-11-10/11:** `thread_pr.rs`,
   `CrewRow.branch`/`pr` (`crew.pr.v1`), shown on the family strip; the Overview's Ready for review and Landing groups
   use it (an exit with an open PR lands, merged or closed resolves). Lookups are cached; no refresh button. Overlaps "Thin PR workflow".
5. **Limits.** Claude allows 500 new threads a day; Perch caps a lead at 4 live and 8 in
   total. Memory and the Project home now exist, so the limits are due for a look; unchanged.

6. **Cross-session search. Built 2026-11-10:** `perch search` (any agent of a Project, user and assistant words only;
   [DECISIONS](../DECISIONS.md) 2026-11-10). Not built: a person's search box on the Project home.
7. **Archive.** Not planned: Close deletes, and Perch has no recycle bin ([DECISIONS](../DECISIONS.md) 2026-11-10).

Out of reach: cloud threads and the claude.ai `/project` bridge (needs a claude.ai
login Perch cannot drive); remote runs are not built.

Later: Claude stream-json mode (queue cards, rewind, streaming); remote runs.

**Probed live first (2026-11-06):** see slice 0 above and the evidence table; nothing
there changed the plan.
