# What remains

Current planning entry point, audited 2026-12-10 against `main` at `2e9eb2fc` (source, `git log v0.0.5..main` and doc
inspection, not a fresh acceptance run; version 0.0.5 was published 2026-12-01). Update this file when a gap closes; do
not keep another build order in architecture, research or the parity inventory. Done slices are described by the code
(module `//!` headers) and ARCHITECTURE, not here. Older plan text moved to [archive/](archive/).

## Goal and reading map

**A lightweight, terminal-led workspace that brings back the same terminals,
files, changes and decisions—locally and remotely—without replacing your CLI
or editor.** Useful without an agent or Git; optional worktrees, no task ceremony.

| Document | Purpose |
|---|---|
| [ARCHITECTURE](ARCHITECTURE.md) | Current ownership, continuity and safety contracts. [Sub-sessions and messages](ARCHITECTURE-AGENTS.md) and [agents in the browser](ARCHITECTURE-BROWSER-AGENTS.md) have their own files. |
| [TESTING](TESTING.md) | Check commands, isolated probes and limitations. |
| [DECISIONS](DECISIONS.md) | Approved product choices; newest decision wins. Superseded entries: [archive](archive/DECISIONS-archive.md). |
| [PUBLIC-ALPHA](PUBLIC-ALPHA.md) | Bounded release contract and candidate evidence gates. |
| [PRODUCT-STRATEGY](PRODUCT-STRATEGY.md) | Long-term rationale and the 2026-11 competitor update; the 2026-10 research is [archived](archive/PRODUCT-STRATEGY-2026-10.md). |
| [UI-UX-DIRECTION](UI-UX-DIRECTION.md) | Interaction principles and shared UI conventions, not a ship-status list. |
| [NATIVE](NATIVE.md) | The native (GPUI) client's cross-module contracts, including the keyboard focus contract. |
| [CONTEXT-BRIDGE](CONTEXT-BRIDGE.md) | Implemented context handoff and safety limits. |
| [CONNECTING-BOTS](CONNECTING-BOTS.md) | How to connect a bot to Telegram, Slack, GitHub or Linear. |
| [PROJECTS-WORKER-GUIDE](PROJECTS-WORKER-GUIDE.md) | Rules for the next slice, choices not to reverse, and what is not verified live. |
| [NATIVE-UI-PARITY](NATIVE-UI-PARITY.md) | Row-by-row checklist for the Chat view over the real CLI. |
| [BROWSER-INTEGRATION](BROWSER-INTEGRATION.md) | Plan for passkeys and the rest of the browser's own features (the everyday ones are built). Passkeys are not scheduled. |
| [SHELL-AGENT-STATUS](SHELL-AGENT-STATUS.md), [IME-MULTICHAR-INPUT](IME-MULTICHAR-INPUT.md) | Agents typed in Terminal tabs; multi-character IME input. |
| [MACOS-PERMISSIONS](MACOS-PERMISSIONS.md), [THEMES](THEMES.md) | Focused platform/theme references. |
| [evidence/](evidence/) | Dated research and probe records behind decisions. |
| [ORCA-PARITY](ORCA-PARITY.md) | Optional comparison, not requirements or priorities. |
| [archive/](archive/) | Moved, unchanged: superseded decisions, the 2026-10 research and proposals, the 2026-11 roadmap text. |

## Next things to do

Ordered by what unblocks something, not a dependency chain. The remote workspace and alpha evidence below
("Remaining alpha work", "Release evidence still owed") stay the release gates.

1. **The owner's check of keyboard navigation in the native screens.** Built and merged 2026-12-03/04: Tab, Shift-Tab,
   Return, Space, F6 and Shift-F6 between the parts of the window, Escape giving the keyboard back, the web's focus ring,
   the Tab order gated against the web's (`e2e/native-parity`). Waiting for the owner to try it on a real keyboard,
   including Settings > Keyboard, which lists the web's commands in the web's order on one page with the 15 native-only
   commands in a last group, "Only in this app" (the lead's call; the owner has not seen it). Contract and measured costs:
   [NATIVE](NATIVE.md#keyboard-focus). Next after the check: VoiceOver, in its own plan.
2. **The `perch browser do` verb**, several known steps in one call, built together with `perch computer do` after the
   owner's computer-use run ([DECISIONS](DECISIONS.md) 2026-12-02: the five computer-use points come first, then `do`).
   Computer use itself (`perch computer`) is a proposed plan with no code yet; `perch browser` has no `do` today.
3. **Frames of another origin stay a closed box to agents.** An agent reads, points at and acts in frames of a page's own
   origin, but another port of the same local site (for example `localhost:3000` inside `localhost:5173`) is another
   origin, so its content is not read and real input never enters it (`ARCHITECTURE-BROWSER-AGENTS`, frames). A follow-up
   would ask each frame through its own `WKFrameInfo` (`evaluateJavaScript(_:in:contentWorld:)`), with refs and a grant
   per frame. The owner chose to skip it for now (2026-12-10).
4. **Browser plan, parts not built:** the Tauri and web-client parity of agents' browser verbs (the plan's phase 5), the
   phone's read-only "browsing" card and its answers to consent cards (decided 2026-12-02; the core takes an answer only
   from the signed Mac app today, so the phone's path is its own phase) and agents' browser verbs on remote hosts.
5. **Two apps, in this order** ([DECISIONS](DECISIONS.md) 2026-12-01): remove the Tauri desktop app
   (`crates/perch-desktop`), then the browser web client; a native mobile app follows, and it starts and stops bots as the
   desktop app does (nothing is built for that now; `ios/` is a spike).
6. **Public release work:** a root README, security and privacy guidance, a notarized build and a clean-account install
   ([PUBLIC-ALPHA](PUBLIC-ALPHA.md) section 11). The 0.0.6 notes are drafted in
   [plans/reports/release-notes-v0.0.6.md](../plans/reports/release-notes-v0.0.6.md).

## Built since 0.0.5

Each line was checked against `git log v0.0.5..main` and the code. These are implementation facts, not acceptance runs.

- **Bots in the sidebar.** A Bots group above Projects (always drawn in the desktop app, with its +); every saved bot has a
  row, and a stopped one reads Stopped (its row opens Settings > Bots at that bot, and its pending items can still be answered); Start, Stop and a new bot are in the sidebar;
  a bot waiting for its person is one Needs you item; its jobs show under the bot; Bots, Projects and Quickchat fold; closing
  a bot's tab keeps the bot running. New session and Search sessions share one top row.
- **Keyboard navigation in the native screens** (see item 1 above).
- **Browser for agents (`perch browser`).** Read verbs (`tabs`, `snapshot`, `text`, `shot`), the consent cards and
  action verbs, a page's console, requests and PDF, Design mode and notes, waits and small reads with one error shape, pages
  that work as background tabs with one Allow for a Project's local pages, real clicks, drags and keys with the dialogs they
  raise, and (phase 10D) a local page's own requests, frames of its own origin, element styles, popups and download names.
  Consent is answered only by the signed Mac app. Phases and decisions: [DECISIONS](DECISIONS.md) 2026-11-30 to 2026-12-02;
  contracts: [ARCHITECTURE-BROWSER-AGENTS](ARCHITECTURE-BROWSER-AGENTS.md).
- **Everyday browsing in the native app.** Failed loads with Retry, Find, page zoom, popups and downloads; web links open in
  Perch by default and Cmd-click opens the system browser, in terminals and every screen (a phone's browser opens them in the system
  browser; a terminal program that reports the mouse keeps the plain click); profiles with their own logins; a
  page drawn at a size of its own.
- **Chat visuals.** `perch show` puts pictures and SVG into the chat; Mermaid diagrams and display math are drawn by
  perch-core; an agent's HTML page shows as a card and opens beside the chat (in the native app with no network at all; on the web and the phone in
  a sandboxed frame, DECISIONS 2026-12-01); `perch-ui` blocks draw natively.
- **The Git view** shows big comparisons in parts, has a clearer Compare menu and shows pictures before and after.
- **A Project's setup command** runs once in a new local worktree's own Run terminal when the create form has it ticked (for agents'
  checkouts only with the Project's switch on; a remote workspace does not run it).
- **Agent identity fix.** A macOS temp cleanup of an agent's launch marker no longer revokes a live agent's token, a token is
  revived only for the very process it was issued to, and Perch keeps a run's private files from the cleaning.
- **A cheaper script heap check.** The collection between native frames reads the script heap's size from the allocator's
  count instead of walking the heap (a Tab press in a 300-file Review went from 7 ms of check to under 1 ms), and the idle
  native client and core stop polling.
- **Release tooling:** `scripts/install-desktop-native-clone.sh` installs the native client as a separate clone beside the
  real app; `scripts/bench-peers.sh` benchmarks Perch against its Electron peers; and a size budget for perch-core in the release workflow (`scripts/check-core-size.sh`).

## Already implemented: extend, do not rebuild

- Local detached PTYs; attach-only recovery, tri-state liveness, fail-closed
  persistent launch, bounded output stages and disclosed history gaps/failures.
- Mixed terminal/file/review strip, bounded splits, per-viewer local restoration,
  canonical Terminal/File/Diff descriptors and idempotent legacy import.
- Confined filesystem, durable drafts/conflicts, CodeMirror editing and drawer
  search; image/PDF/audio/video viewing, archive extraction and downloads.
- Local desktop Open in Default App / Reveal in Finder.
- Git/review/commit/push, anchored feedback packets, worktree lifecycle guards.
- Local attention (By status sidebar view) and bounded Context Bridge (direct send to Claude, Codex, Pi and OMP
  when their prompt is empty, otherwise Copy; [CONTEXT-BRIDGE](CONTEXT-BRIDGE.md)).
- Browser tabs/drawer and desktop native child webviews; phone/PWA pairing and
  shared CLI input; terminal search, kitty keyboard, OSC 52, imported profiles,
  plan usage, spend estimates and usage alerts.

These are implementation facts, **not** a claim that D1–D3 or all failure,
security, performance and packaged-install gates have passed. Start with the
existing code/tests linked below; don't infer missing features from unchecked
release checkboxes.

## Remaining alpha work

Priority recommendation: the remote workspace first, with browsing, resource and
attention completion alongside it. This is not a dependency chain; safety fixes
land whenever needed.

### 1. Finish the managed remote workspace path

- Consent-based compatible-runtime install/update; preserve running execution.
- Prove D3 on an explicitly authorized actual Linux host, including cleanup.
  No host means blocked evidence, not a loopback or localhost-SSH substitute.
- Relay attention (item 4).
- Show each relayed mutation reconciling a lost reply (Git stage/commit, review edits,
  `fs.mutate`, project and worktree create/remove): today it is only answered unknown.
- Behind a hub every browser shares the remote's one client id, so a view that lost the
  resize lease can take it back locally and its resizes are then dropped (input is not
  affected; `packages/web/src/agentTerminals.ts`).

Start: `crates/perch-core/src/hub.rs`, `hub/runtime.rs`, `ssh.rs`,
`packages/web/src/surfaceSync.ts`, `e2e/remote-runtime.spec.ts`.

### 2. Session-free browsing and native Navigator gaps

- Finish session-free connect/browsing. Canonical files need no session parent,
  but today's WS client still resumes/creates a session when connecting.
- Native Navigator takes its workspace from the active session only, so with a file tab
  focused it has no file search, recent files, Run or saved commands.
- Native Run and saved commands on a remote workspace (the web has both).

Start: `packages/web/src/ws.ts`, `crates/perch-native/src/workspace.rs` (`navigator_props`).
Do not silently rebind existing shortcuts; Cmd-P currently opens Navigator, not a file finder.

### Also landed: owned remote runtimes

First slice implemented: host-qualified inventory and workspaces/worktrees, text
files/durable drafts/search, Git/review and canonical file/diff surfaces with
per-viewer presentation now route to their owning core. In-flight resource
requests fail with an unknown outcome on disconnect; drafts reconcile by
reading before retrying. Remote inventory stays visibly stale while offline.
An actual Linux resource/core-restart probe passed; this is **not full D3**
([evidence](evidence/remote-workspace-2026-10-23.md)).

Owned remote runtimes landed too: persistent shells, provider terminals, their leases and Run
run in the remote's perchd, relayed by the hub only to a host that advertises `runtime.relay.v1`.
Mutations go once, keys are never queued, a reconnect re-attach names the incarnation it expects
and can only attach, and an uncertain close or stop is settled by a read. Remote background
worktree jobs and remote media/downloads (`fs.content.v1`) relay per host; a lost save
acknowledgement is settled by reading the file. Loopback: `e2e/remote-runtime.spec.ts` RR1-RR7.
Over real OpenSSH (a localhost sshd, macOS at both ends) the tunnel, auto-start, a dropped
tunnel, a hub restart and an in-flight close were probed; the probe found and fixed a tunnel that
never stayed up on a macOS host ([evidence](evidence/remote-runtime-2026-11.md)).

### Also landed: Quick Open

Implemented: typing in Navigator (Cmd-P) searches filenames in the selected workspace through `fs.search`
(debounced, superseded searches cancel, local and relayed remote cores). The core ranks hits fuzzily
(`filesystem/search.rs`: a match in the file name beats one in a folder, contiguous runs and word starts
beat gaps), honours `.gitignore` files (root and nested) and `.git/info/exclude`, and still skips VCS,
dependency and build folders, with the 200-hit/20k-entry/2s bounds. The walk is a bounded breadth-first
scan, not an index; a tracked file that a .gitignore pattern matches is hidden too. Recent files are
per viewer (`recentFiles.ts` on the web, the window's own state file natively, never a server table): they break ranking ties
and, with `fs.search.recent.v1`, an empty query lists the ones that still exist. Navigator freezes its
workspace, folders and capabilities when it opens, and its open, run and save operations are the shared
definitions in `workspaceActions.ts`; the explorer's file menu and the tab menu open and run through the
same definitions with the target frozen when the menu opens. The core validates each (`fs.read`,
`workspace.run.v2`, `project.commands.v1`). The native client runs the same stock Navigator: file search
(`useWorkspaceFiles`) and the window's recent files as the workspace's core advertises them, saved commands
and Run on local workspaces only (`tests/navigator_run_window.rs`).

Start: `packages/web/src/components/Navigator.tsx`, `workspaceActions.ts`, `keybinds.ts`,
`crates/perch-core/src/filesystem.rs`.

### Also landed: explicit Run in a new owned terminal

Contract: show host, cwd and command, run only on explicit confirmation, give execution a
visible terminal owner, and never paste into a busy agent or shell, auto-run repository
configuration or infer commands from filenames. A scheduler is not needed for alpha.

Implemented, locally and on a remote workspace: `> command` in Navigator confirms host,
folder and command as the core holds them (`workspace.run.ask`), then `workspace.run.v2` starts a NEW owned terminal (the
command is one positional argument of a wrapper shell, never PTY input). The
request id is a durable one-shot admission (`workspace_runs`), so a lost reply,
core crash or deleted tab never re-runs it; an unknown outcome is reported, not
retried. On a remote workspace the hub forwards the request id unchanged, so the host's own
admission makes it one-shot there too, and a lost reply is settled by the host's session list;
`remote-runtime.spec.ts` RR6 checks the one-shot rule through a loopback hub.
Saved project commands live in the project's `settings.commands` (`project.commands`,
`project.commands.v1`; at most 20, each a Run-valid line): `>` lists them, Enter asks the same
confirmation, and nothing runs until it is accepted. `SessionSummary.runState` is `running`
only while the lifecycle confirms a `run-*` terminal's process, `exited` only on a confirmed exit and
`unknown` otherwise (reconnecting, error, no snapshot); Navigator labels each Running, Exited or Unknown. Remote Run
over a real host is D3's to prove.
A project's worktree setup command (DECISIONS 2026-11-30) goes through the same admission and terminal: the person
writes it in the worktree menu's "Setup command…" view, the create form shows it ticked with the computer and the
folder, and it runs once in the new checkout; worktrees agents create run it only when the project's switch is on.
It is local only, never read from the repository and never retried (ARCHITECTURE "Run, and a project's worktree
setup command"). Waiting for setup before a sub-session starts is not built: the sub-session starts at once.

### Also landed: place history and command marks

- Back/Forward (`navHistory.ts`): per-window, in-memory history of sessions,
  files, changes and pages. Ctrl-- / Ctrl-Shift-- on a Mac, Alt-Shift-Left/Right
  elsewhere, and mouse buttons 4/5. Closed places are skipped; it never starts or
  relaunches anything. Not persisted across reloads.
- OSC 133 command marks (`commandMarks.ts`): jump to the previous/next command
  and a scrollbar tick per failed one. Observe-only. Perch does **not** inject
  shell integration, so marks appear only for shells that already emit OSC 133
  and for a confirmed Run; opt-in zsh/bash/fish integration is the open follow-up.

### Also landed: three ways to reach a phone

Settings → Devices: same Wi-Fi, Tailscale (guided setup), and a relay you deploy
(`relay/`, free Cloudflare Worker; end-to-end sealed, phone needs only a browser
— [decision](DECISIONS.md)). Not yet verified: a deployed Worker, iOS Safari and
the PWA/home-screen path, real Cloudflare free-plan limits. A build can name a relay
(`PERCH_DEFAULT_RELAY`) to offer it as one "Remote access" switch; no hosted
relay is deployed yet. Open: a key-reset
button, flow control for big files, a pinned bootstrap so the relay operator
cannot swap the page, relay-aware push notifications.

### 3. Finish resource actions, not a full editor

- Markdown preview and image zoom/dimensions/limits landed
  ([decision](DECISIONS.md)); still owed: real relay viewing and skipping the
  relay fetch for oversized files. Remaining: useful unknown-file fallbacks.
- Internal Open With / viewer choice beyond the existing OS-default opener.
- Explicit remote external-open (download/local copy or a remote-aware editor).
- Recheck source/draft distinctions, conflicts, trust boundaries and accessibility
  across existing viewers. Preserve the shipped Context Bridge.

Start: `packages/web/src/components/WorkspaceFileAsset.tsx`, `FileEntryMenu.tsx`,
`crates/perch-core/src/filesystem.rs`, `crates/perch-native/mods/files/`.

### 4. Extend attention across hosts

Local first slice is done. Remaining alpha work is verified remote question
navigation, host-disconnect/reconnect dedupe and honest unsupported states.
Per-user read state across devices, OS-notification deep links, provider question
text and snooze are deferred, not forgotten requirements of the first local slice.

Start: `crates/perch-core/src/server/attention.rs`, `db/attention.rs`,
`packages/web/src/attention.ts`, `e2e/needs-you.spec.ts`.

## Next: native UI mode, then Projects and sub-sessions

Owner direction 2026-11-05 ([decision](DECISIONS.md), [research](evidence/agent-workspaces-2026-11-05.md)). Built since
then, each described by its module header and [ARCHITECTURE](ARCHITECTURE.md) / [ARCHITECTURE-AGENTS](ARCHITECTURE-AGENTS.md):
the Chat view over the attached CLI (in the native app, `stock-ui/chat` over the tab's own terminal connection),
Instructions and reference files per Project, Claude's native subagent rows, the `perch` CLI with sub-sessions, messages,
reports and suggested tasks, Project memory and Project home. The plan and the slice-by-slice record, written 2026-11-05 to
2026-11-11, is in [archive/ROADMAP-2026-11.md](archive/ROADMAP-2026-11.md); its "Not yet" lines predate the chat redesign
(2026-11-21) and are not a list of what is open. The row-by-row list for the Chat view is [NATIVE-UI-PARITY](NATIVE-UI-PARITY.md).

Still open as that record left it (copied, **not rechecked against the code on 2026-12-10**; the open rows of the Chat view are
marked in [NATIVE-UI-PARITY](NATIVE-UI-PARITY.md)):

- Chat: queue cards, Steer and Rewind for the attached CLI, a `/compact` shortcut, Claude's stream-json mode (only for what
  needs it), a background-task strip.
- Subagents: a read-only child transcript, Codex, Pi and OMP subagent rows, Claude agent teams.
- Instructions: a read-only view of a repo's own `CLAUDE.md`/`AGENTS.md`, and Instructions for remote Projects.
- Sub-sessions: spawning on remote hosts and a combined changed-files view across a run (`perch wait` and `perch tasks` are not
  planned).

#### Perch's version of Claude Projects and sub-sessions (decided 2026-11-06)

Perch builds its own version of Anthropic's Claude Projects and sub-sessions on its own sessions, so Claude, Codex, Pi and OMP
work together: an ordinary lead session the user picks, children that are ordinary Perch sessions nested under it, a `perch`
CLI instead of an MCP server, reports that are claims and never proof, and limits enforced in the core (a live-children limit and a per-run message limit, set in Settings > Sub-sessions,
and depth 1; the 2026-11-06 plan's total of 8 and wake cap were removed later). The decisions, the ten questions they settle and the
slices are in the [archive](archive/ROADMAP-2026-11.md); the contracts are in [ARCHITECTURE-AGENTS](ARCHITECTURE-AGENTS.md) and the
choices not to reverse in [PROJECTS-WORKER-GUIDE](PROJECTS-WORKER-GUIDE.md).

#### Projects parity (owner direction 2026-11-07; items 1-4 and 6 built, 7 not planned)

The same feature set as Claude Code Projects, across providers ([DECISIONS](DECISIONS.md) 2026-11-07, 2026-11-10;
[evidence](evidence/claude-projects-subsessions-2026-11-06.md)):

1. **Persistent project memory:** built (`memory.rs`, `perch memory`, the Memory dialog, a per-Project opt-out, cleanup when a
   Project is removed). Not built: showing the repo's own `CLAUDE.md` memory beside it. Ran live once with a haiku lead; other
   providers and a second session reading are not run.
2. **Library:** built as the Instructions reference list (files and folders, up to 100 entries). Not built: a file picker and
   showing the list on Project home.
3. **Project home:** built as a tab (`stock:project-home`) with the Overview grouped by state. Not built: the reference list on
   it, a search box and a per-thread PR refresh button.
4. **Branch and PR status per thread:** built (`thread_pr.rs`; the Landing and Ready for review groups use it). No refresh button.
5. **Limits:** a live-children limit (4 by default) and a per-run message limit (50 by default), both set in Settings > Sub-sessions; the per-run total and the wake
   cap were removed (DECISIONS 2026-11-09 and the later change to the live limit only). Due for a look now that memory and Project home exist.
6. **Cross-session search:** built as `perch search`. Not built: a person's search box on Project home.
7. **Archive:** not planned. Close deletes, and Perch has no recycle bin ([DECISIONS](DECISIONS.md) 2026-11-10).

Out of reach: cloud threads and the claude.ai `/project` bridge (they need a claude.ai login Perch cannot drive).
Later: Claude stream-json mode; remote runs.

## Native desktop client (GPUI)

The macOS product ([decided 2026-11-21](DECISIONS.md)); not the "native UI mode" above, which is the chat
view. Since 2026-11-18 `scripts/reinstall-desktop-native.sh` installs `crates/perch-native` as
`/Applications/perch.app` with the bundled core, the `perch` CLI and the web build, and the owner uses it
daily ([NATIVE](NATIVE.md#the-installed-app)). Measured 2026-11-12 with one terminal shown: 44 MB (58 MB with
its headless core) against an estimated 231 MB for the Tauri app. Memory budgets for files, review and
browser panes are enforced by `scripts/measure-native-memory.sh`.

- **Shell:** sidebar by project and by status, tabs shared through the core with splits, tab drag, tab menu
  and rename, the window's layout kept across relaunches (`.window.json`), command palette, `keys.json`,
  agent launch, attention states, sub-sessions beside their lead, system notifications and sounds, plan usage
  in the status bar, remote computers, `perch://open` links.
- **Terminal:** Ghostty's engine with the person's profile, selection, search, links, IME, OSC 52, kitty
  keyboard and graphics, input ownership and shared typing. The [parity checklist](../plans/261113-0037-native-terminal-fixes-and-mod-engine/terminal-parity-checklist.md)
  has only proposed deferrals left.
- **Files, Git and review:** the web's `files` and `review` stock screens over native engines: file store
  with drafts and conflicts (`src/files`), a native editor with Perch's highlighter (`src/editor`), rendered
  Markdown, images, Quick Look for PDF, audio and video, a native diff with inline comments (`src/diff`)
  and the Git store (`src/git`). Files and Git follow the tab's folder.
- **Browser:** WebKit panes and drawer pages (`src/browser`), created on first use.
- **Chat:** an agent tab in UI mode (Settings > General) shows `stock-ui/chat` in its pane (`mods/chat`,
  `workspace/chat.rs`) over the tab's own terminal connection, so Chat and Terminal share one PTY and input lease.
  The transcript stays in Rust (`mods/chat_feed.rs`): the screen reads only the entries that changed, and the list
  draws the newest 60 blocks, more on Show earlier. Budget: `PERCH_MEASURE=chat` in `tests/screen_engine_measure.rs`.
- **Project home:** `stock-ui/project-home` from the sidebar's Project menu and `project.home`.
- **Bots:** the sidebar's Bots group (Start, Stop, +, folding, Needs you), Settings > Bots, and a bot's chat that says it is stopped and how to start it.
- **Browser for agents:** `perch browser` over the window's WebKit panes, consent cards and the agent bar (see "Built since 0.0.5").
- **Settings:** General, Appearance, Agents, Keyboard, Terminal, Sub-sessions, Notifications, Hosts and Devices (phone
  pairing) are the web's own sections. Memory and instructions screens run too.

- **Keyboard navigation in the stock screens:** built, waiting for the owner's check on the real app (steps in
  `plans/261202-1818-native-tab-navigation/reports/phase-05-report.md`; [contract](NATIVE.md#keyboard-focus)). Follow-ups:
  VoiceOver (the stock screens expose no role, label or focus to AccessKit; its own plan), and a Tab press in a
  300-file Review at 16 ms (about 20 ms now).

**Still Tauri-only:** Settings > Mods and Settings > Permissions as pages (natively they say where the
app keeps them). The Tauri app is to be removed, then the browser web client ([DECISIONS](DECISIONS.md) 2026-12-01). Neither app
updates itself: a new version is a new download.

**Before a notarized macOS release** ([plan](../plans/261121-1519-macos-release-readiness/plan.md)): the UX ledger
fixes (in progress), a real cloud remote (blocked on a VM), a README, and a signed and
notarized build installed on a clean account. The releases so far are ad-hoc signed, not notarized (0.0.5, a pre-release on GitHub,
published 2026-12-01). Not in it: closed-tab history and Reopen, Linux and Windows
builds of the native client (untried), highlighting in Git review diffs.

- **Decided 2026-11-12:** graphemes cluster from the start (the phone's browser view, on xterm.js, can
  differ on emoji sequences until the phone has its own app); closing a tab ends its session, asking
  first for an agent when the warning is on; copy on select is a setting, on by default; the grid is
  centred vertically; Command with Left, Right and Backspace edit the line; Option as Alt honours Left
  and Right (not yet tried on a real keyboard); the size is taken back from a phone for one tab or all.

## Later, bounded additions

- **Honest reopen/resume:** stopped-tab UI and retained provider conversation ID.
  Reopening a closed tab (no shortcut since Cmd-Shift-T became New session) starts a fresh harness, not the previous conversation.
  The provider ID part is needed by step 0 (move/resume) and fork.
- From peers ([research](evidence/agent-workspaces-2026-11-05.md)): mark unread and
  a Dock badge; listening ports per Workspace; "why this state" from the evidence
  source Perch already records; sleep idle Workspaces; review size/activity before
  worktree cleanup.
- **Thin PR workflow:** open PR, status/checks through existing tools, not a
  Git hosting or issue-management suite.
- **Scoped CLI beyond sub-sessions:** open/notify and other authorized mutations through
  core (`perch` already covers sessions, messages and reports), not another runtime or
  orchestration engine.
- **Editor syntax colors** (landed, `editorSyntax.ts`): the manual desktop/WebKit and IME
  pass and refreshed visual baselines were never done; Git review diffs are not highlighted.
- Structured JSON/CSV/log viewers where useful; workspace-associated
  port forwarding/remote app preview; phone wide-terminal and delivery polish.
- Sort chats by last updated; chrome font trial remains undecided.
- **Storage** (built 2026-11-30, [decision](DECISIONS.md)): the popup, rules and rechecked clean are done. Not
  built: remote hosts, user-added paths, and the Perch tests that leave `perch-*` temp folders behind (a separate
  bug; Storage only offers to delete them).

## Release evidence still owed

[PUBLIC-ALPHA](PUBLIC-ALPHA.md) owns the actual gates: D1 mixed restored canvas,
D2 resource/action workflow, D3 real remote continuity, fault/security checks,
measured performance, differentiation with target users, and clean packaged
install/upgrade. Existing tests are starting points, not candidate certification.

Open from the November 2026 runs:

- Performance ([evidence](evidence/perf-2026-11.md)): only the project/tree/file/Git
  timings gate is ticked. A viewer about 2 MiB behind is still disconnected (the core's
  2,048-message queue, `ws_outbox.rs`; reconnect replays); strict `files_timing`, two
  offscreen native memory budgets and perchd's 20-terminal memory target are missed;
  real-window, real-remote and some baseline comparisons are unmeasured. The attach hang
  during a flood is fixed.
- Security ([evidence](evidence/security-gates-2026-11.md)): project-open, Run/external-open,
  Markdown/HTML/SVG, untrusted web content and remote installer gates are open.

Public README/demo and security/privacy/retention/support guidance remain work (0.0.5 has release notes on GitHub; the 0.0.6 draft is
[plans/reports/release-notes-v0.0.6.md](../plans/reports/release-notes-v0.0.6.md)). GPL-3.0-only and THIRD_PARTY_NOTICES already exist; review
distribution obligations rather than reopening license selection. Resolve the
npm/pnpm contributor workflow deliberately; do not delete a lockfile here.

**Cloneable stock UI (SDK 1.10):** the local device's screens, terminal and dock
chrome, browser toolbar and phone screens are clonable `stock:` packages with
regressions (`e2e/stock-ui-clones.spec.ts`, `e2e/relay.check.mjs`). Still owed:
owner acceptance of the host-owned boundary listed in [DECISIONS](DECISIONS.md)
(2026-11-09), a registry (future; manifests already record id, publisher,
version, API range, SHA-256 and install source). Fault injection (bad assets,
blocked storage, bad mod data, a revision dropped or expired mid-load, a core
restart mid-swap, a relay drop mid-fetch, throwing cleanups) and 100 edits of a
package holding a terminal, a draft, timers and tracked work are regressions;
one of each stays live. The page's module cache grows by one copy of a package's
modules per edited revision (4 per edit in that test) until the page reloads;
reloading is the accepted response ([MOD-SDK](MOD-SDK.md)). Not covered: a
throwing class `componentWillUnmount`, and a retry of the stock catalog fetch.

## Not the goal

No parity chase, agent kanban, floating terminal, third navigation palette,
Hosted chat revival, full IDE/debugger, account switching / provider account manager,
scheduler or autonomous planner (orchestration is runs the user starts, above),
issue-tracker clone or speculative frontend rewrite. (Computer use and browser design mode became goals
on 2026-11-30; see [DECISIONS](DECISIONS.md).)
Do not remove working features/data just because they are off the critical path.
