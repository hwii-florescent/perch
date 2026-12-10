# Perch architecture

Current implementation reference. Core sections were refreshed against `8dae768`;
the sub-session sections were added through `3aa0afb` (2026-11-07).
[ROADMAP](ROADMAP.md) tracks what remains; [PUBLIC-ALPHA](PUBLIC-ALPHA.md)
defines acceptance evidence. Source presence is not a release certification.

## Process and data ownership

```text
React / Zustand / Dockview / xterm              GPUI + libghostty-vt
  browser, paired phone/PWA, iPhone app (ios/),   perch-native (macOS, opt-in build)
  or Tauri webview                                │
                      │ HTTP + WebSocket ─────────┘
perch-core: axum, Rust domain services, SQLite
       │ private socket              │ OpenSSH
perchd: PTYs, history, VT state       remote perch-core / direct tmux host
       │
shells, real agent CLIs
```

- **Core** owns domain logic, authorization, projects/workspaces, files/drafts,
  Git/review, agent lifecycle and attention. Server adapters dispatch to domain
  services rather than implementing another model in React.
- **Desktop** runs the same core in-process and adds narrow OS integration,
  notifications and native child browser webviews. On macOS it registers the
  `perch://` scheme: `perch://open?place=<files|changes|browser|chat|settings>[&session=<id>]`
  (`open_url.rs`, `openRequest.ts`) only navigates to a place on a session the
  window already knows, and carries no credential, path or command. The native
  app, which declares the scheme in its own
  `Info.plist`, reads the same grammar itself (`handoff::parse_link`, `Workspace::open_link`). A link that launches the app arrives before
  the page listens, so the shell holds the latest one until the page claims it
  (`open_ready`), and the page waits for its session to be listed.
- **Native client** (`crates/perch-native`, GPUI) is another view of the same core: it finds a
  running headless core through the `core.json` it writes and speaks the same protocol. Each
  terminal is its own libghostty-vt fed the same bytes as xterm.js (output and the daemon's repaint);
  there is no cell stream. A workspace's strip is its sessions from the core plus its file, review
  and browser tabs; the strip and its splits are the core's shared tabs (below), the active tab is
  the window's ([NATIVE](NATIVE.md)). It attaches a session by its saved launch provider, never the one seen
  running, and never attaches one whose launch provider is unknown. A blank session lists the launch
  choices in its tab, as the web's `startCli` does. Closing a tab ends its session as the web does
  (`session.delete`, the tab going only when the core confirms; `warnCloseAgent` asks first).
  Chrome (sidebar, tabs, files, Git, review, settings) is the web's stock screens run on a native
  React runtime; Files, the editor, diffs and the browser are native engines under them. It is the
  installed perch.app since 2026-11-18 and starts its bundled headless core ([NATIVE](NATIVE.md)). Agent rules: `crates/perch-native/AGENTS.md`.
- **Web** renders WS-driven state and owns view-local presentation. Do not
  confuse focus/layout with runtime authority.
- **Stock screens** (`packages/web/src/stock-ui/<id>/`) are presentation only and
  import nothing of the app but `@perch/sdk` (`src/perch-sdk.d.ts`, implemented in
  `src/sdk.ts`; [guide](MOD-SDK.md)). `npm run build` exports them to plain JS in
  the web build (`dist/stock-ui/`, `packages/web/scripts/export-stock-ui.mjs` run by the Vite
  build, so the service worker precaches them with the shell); the page loads
  them from its own origin through the package loader (`mod-runtime.ts`,
  `components/mod-root.tsx`), mods on or off. The core only lists and clones them
  (`mods::stock`, `mods::clone_stock`) from the web build it serves, as
  `stock:<id>`; a core without one has none. Stores, services and sanitizers
  (`markdown.ts`, `SafeHtml`, `uiBlocks`) stay app-owned and are not cloned.
  The status bar, tab strip and split panes' headers are stock screens
  (`StockView` in `App.tsx`, `LayoutRoot.tsx`, `SplitCanvas.tsx`); the canvas,
  its terminals, sizes, drag grips, focus and the tab drag engine stay in the
  app, and a screen acts on them only through SDK hooks and the typed command
  registry with explicit tab ids (`modCommands.ts`). The sidebar is one too: its
  data and rules (which sessions are listed, order, attention, the chat held in
  Done) live in `navigation.ts` behind the SDK's navigation hooks, its actions
  are typed commands naming their target, and the phone's switcher renders the
  same source compiled in, so it does not follow `use`. `layout-state.json` `use`
  (`layouts::uses`) names a person's package to show in a stock screen's place.
  The Git review is one as well (`stock:review`, on `useGitReview` over
  `gitReviewStore`); the phone's Git pane renders its source compiled in.
- **Phones run only their own screens.** `phoneMods.ts` decides, for every
  person's package (`usePersonCode` in `mod-root.tsx`, `ModView`, `ModsHost`,
  `useStockChoice`): a phone (`responsive.ts`: narrow, a touch phone on its side, or any relay page) runs a copy only
  for a `stock:mobile-*` screen, and only after "Phone screens from my packages"
  is on in that device's storage; never a desktop screen's copy, a layout, or a
  docked, hidden or overlay package. A page that loses its pairing clears the
  choice (`App.tsx`). The phone's shell (`MobileHeader`, `MobileSwitcher`,
  `MobilePaneShell`, `MobileFiles`, `MobileKeyBar`) is thin host routes over
  those five stock screens.
- **Terminal and dock chrome are screens; authority is not.** The shell
  toolbar, the agent control chip and sleeping banner (`stock:agent-control`, drawn as
  `top` and `bottom` parts so the banner stays over the surface), a docked
  pane's tab and group buttons and the browser toolbar are stock screens whose
  buttons call Perch's actions: lease moves (`takeControl`), process start/stop,
  dockview and the dock controller, the browser engine and its address draft
  stay in the host files.
- **Unsent work is host-owned, never a screen's.** Code that can be reloaded,
  swapped for a clone or released while hidden must not own a draft, an
  operation id or a send in flight: the native chat composer's draft, retry id,
  outbox and receipts live per chat in `chatComposer.ts` (which also runs the
  send), and a screen's own drafts and pending operations go in
  `resourceState.ts` (`useResourceState`), keyed by resource. Terminal, layout
  and focus queries (`terminalRecords`, `layoutTree`, `focusInfo`,
  `readTerminalAt`, `sendTerminalAt` in `modApp.ts`) read the owning services
  and the terminal keeper, not the screen's DOM, and take host-qualified
  `<host>/<session>` targets. The same holds for files (`useWorkspaceFiles`
  over `filesystemStore`), the native chat (`useNativeChat` in
  `chatSession.ts`) and the drawer's pages (`drawerBrowsers.ts`); Markdown
  reaches a screen only through the fixed `ChatMarkdown`/
  `WorkspaceMarkdownPreview` sanitizers.
- **Terminal engines** (`PersistentTerminal`, `PersistentAgentTerminal`) are
  host code a package places, never package source. Under `BorrowTerminals`
  (`LayoutContent` in mod surfaces, the SDK's `Layout`, a peek) the keeper moves
  the one kept view into the new place and back on release (`showTerminal`
  `borrow`), so there is never a second input or resize owner and releasing
  never stops a process; elsewhere a second view of an on-screen terminal is a
  separate, unkept observer, as before.
- **Package copies** are instances in the page's table (`mod-runtime.ts`), keyed
  by place (`layout:<layout>:<node>`, `pane:<tab>`, …). The instance, not the
  React view, owns the generation (component and `ModApi`), its tracked
  operations, its held state, and its revision's CSS and asset object URLs. A
  layout copy is parked while hidden and released when `LayoutRoot` drops its
  node. A new revision disposes the old `ModApi` before the new tree mounts.
  Over the relay, package files go only through the sealed tunnel, at most 8 at
  a time. The core keeps load reports per viewer (its connection id), instance
  and revision (`server/mods.rs`, `ModDiagnostics`, bounded, oldest out). A
  targeted `perch mod dom/do` is answered only by that viewer.
- **Mod data** (`mod_data.rs`, `POST /mods/data`) is the person's: JSON values
  per package id in `mod-data/<id>/`, outside every package folder, so a clone
  or reinstall never copies or loses it. Revisions are content hashes; writes
  are atomic and serialised, conflicts are 409, unreadable bytes are kept aside.
  Agent tokens are refused.
- **Terminal reads** for a terminal the page never opened go through the core
  (`server/terminal_read.rs`): `POST /terminal/read` (person, any local session)
  and `POST /agent/terminal/read` (an agent, its own session only), target
  `<host>/<session>`, from perchd's snapshot. A remote host's session is refused
  (501) and an unreachable daemon is "unknown" (503), never "exited".
- **Safe start**: `bootGuard.ts` marks a person's package in device storage
  while it starts; a mark left by a page that never finished turns that package
  off on the next load (a page left normally, `pagehide`, clears its own marks
  first). A chosen copy that fails falls back to stock with a
  notice (`useStockChoice` in `mod-root.tsx`). The dialogs and menus
  (`confirm`, `toast`, `dialog`, `select`, the tab/pane/file menus, launcher,
  Navigator, worktree, instructions, memory, …) are compiled stock unless a
  copy is chosen (`StockRoute`); their host files keep the data and actions.
  So are the Settings pages (`components/settingsRoutes.tsx`), whose engines
  (machine check, pairing, relay, notification permission, key recording) stay
  in host files; the Settings frame and Settings > Mods are host-owned, the
  recovery path. Perch's window is the layout `stock:main` (web build
  `stock-ui/layouts/main.json`, listed and cloned by `layouts::stock` and
  `layouts::clone_stock`); Perch as shipped is drawn by the recovery shell
  `StockWindow.tsx` from the same `window:*` parts, so a broken layout copy
  always falls back to it. Keyed and kept mod windows (`modUi.ts`) are
  device-local, bounded, and a kept window belongs to the layout shown when it
  opened (`setWindowOwner` from `App.tsx`).
- **perchd** is detached from core lifetime. Core starts it as
  `<exe> __perchd serve`; a standalone binary is also built for remote use.
  It does not own project/filesystem/Git/agent-product semantics.
- SQLite metadata defaults to `~/.perch/history.sqlite`; settings/hosts are
  atomic JSON files under `~/.perch`. Actual files remain on disk.
- `crates/perch-core/src/usage/` feeds the status-bar usage popover, local-only
  (never relayed to remote hosts): `mod.rs` plan usage through the `claude` /
  `codex` CLIs with an HTTP fallback, `spend.rs` an in-memory ledger of the
  agents' local logs, `prices.rs` the bundled price list, `alerts.rs` in-memory
  threshold/budget alert state, `redeem.rs` the confirmed Codex reset redeem.
- Every protocol change updates Rust and TypeScript together. Optional/default
  fields and capability negotiation preserve older clients and federated peers.

Read module `//!` headers for local details, not a duplicate directory catalogue.

## Terminal continuity and authority

Local persistent launches require perchd. Daemon failure is visible, not an
in-process fallback or permission to launch a duplicate. Core distinguishes
Alive / Exited / Unknown; Unknown cannot authorize restart or cleanup.
A panic in perchd fails one request (or drops one session's screen), never
the daemon: locks do not poison, requests wait at most 5 s for a lock and then
answer "busy", input is written by a per-session thread outside any lock, and
every panic is logged with a backtrace to `daemon.log`. A watchdog logs any
lock held over 10 s with its holder; Health reports those as `stuck`, and the
core announces a host that is stuck or misses a 10 s health check as
`daemon.health` (shown in the app). Nothing is restarted over it.
Boot/reconnect attaches to surviving execution, preserving dimensions; it does
not restart a conversation. Idle hibernation is off unless
`PERCH_HIBERNATE_AFTER_SECS` is set; explicit wake is a new launch.

Execution survives an **app/core** restart while perchd lives, not daemon death,
reboot or explicit stop. Dead-daemon descriptors/history are retained for seven
days. History is bounded (8 MiB, compacted to its newest half), not an unlimited
transcript or an fsync-per-write guarantee. Replay includes retained output and
a repaint; gaps and storage failures are disclosed. The repaint
(`perchd::screen`) comes from Ghostty's terminal engine (libghostty-vt, built
by `crates/ghostty-sys` from the pinned `third_party/ghostty` submodule, with
Perch's changes from `crates/ghostty-sys/patches/` applied to a copy in the
build output; the submodule stays clean, and a patch that stops applying after a
pin bump fails the build). The one patch so far makes reflow treat cells an
erase left with only a background as blank, as xterm.js does. It
starts with a terminal reset and carries the scrollback the screen holds (up to
10,000 lines or 10 MB; an attach sends at most 4 MiB and drops the oldest rows
first), both screens, cursor, modes, keyboard stacks and a half-received escape
sequence, so it replaces the replayed tail on the client. A screen that
never saw output (a session reloaded after a daemon restart) sends no repaint.
Deleting a session in the core removes its terminals from perchd (screen, history
and metadata) once their stop is confirmed (`daemon::forget`); an exited session
the core still lists keeps its own, so its tab and Resume still work.

Released-only cleanup is daemon-authoritative (`released-cleanup.v1`). New
runtimes are retained; legacy/restored ownership is unknown. Only an explicit
owner lifecycle release makes a live runtime eligible. Focus, visibility, age,
resource use, disconnect and core death never release it. Attach/input/resize
reclaims a released runtime and invalidates old previews. Cleanup rechecks its
incarnation/revision and reserves that session before signalling its pinned
process group; it preserves history. Known escaped groups require manual review.
This is not a general orphan PID sweep or a production session-close migration.

Output budgets exist across daemon subscribers, client attachments, core WS
outbox and xterm parser writes. A stalled viewer disconnects and replays rather
than growing memory indefinitely. Exact budgets live in those modules; candidate
fault/performance checks still gate release.

Terminal-specific contracts:
- Always use `xtermSetup.ts::createPerchTerminal`; `convertEol` stays false.
  Font/theme come from the server's `terminalProfile`, not UI tokens.
- Production uses visibility-scoped WebGL when available, with bounded context-
  loss retries; unsupported/repeatedly failing GPUs can fall back to DOM.
  WebDriver uses DOM so e2e text assertions work. Parked/inactive views release
  GPU contexts.
- A terminal outlives its mounted pane; switching parks it. Do not let caches
  retain disposed xterm/view callbacks.
- One resize lease owns the PTY dimensions. Other views follow, never fit.
  The lease moves to the view a person types into (or that presses Fit here,
  Take control or Take back), never on window focus; its holder sends a size
  only after 25 ms without change (`RESIZE_QUIET` in the native view,
  `RESIZE_QUIET_MS` in `agentTerminals.ts`). Every resize makes a TUI repaint.
  A phone (a connection made with `?viewer=phone`, `ClientKind::Mobile`) takes
  the lease of the terminal it shows, without typing, and releases it when it
  stops showing it or goes to the background (`showOnPhone`). The core
  remembers the desktop holder and PTY size it took the lease from and, on the
  phone's release or detach, grants that view a new lease and restores the size
  (`AgentRuntimeAdapter::give_size_back`); the view adopts a lease naming its
  own client id (web `agentTerminals.ts`, native `Terminal::follow_owners`).
  `terminal.resize` checks the runtime's current lease, not one cached per
  connection. A lease taken or handed back is broadcast at once, so the view
  that lost it stops answering terminal queries. Leases are per terminal, so
  other tabs never move.
  Shared CLI input does not acquire stop authority. Only the resize
  owner answers terminal queries; replay must not replay live side effects.
- Agent and ordinary shell terminals accept user-dropped files/images up to 1 GiB per file on
  direct connections (64 MiB through the buffered phone relay). Core authorizes
  before reading, streams to disk with a 60-second idle / one-hour total receive
  limit, and removes incomplete local copies. Local paths stay under
  `~/.perch/uploads/<sessionId>/` with the existing 24-hour stale-directory sweep.
  Remote drops require explicit Option/Alt-drop, `upload.scp.v1` on the serving
  core, a configured SSH host and verified session ownership. System SCP/SFTP
  uses the existing SSH config/multiplexing and a private per-drop remote folder;
  only completed paths are pasted. Failed/cancelled transfers attempt bounded
  remote cleanup; successful remote files are retained (no remote sweep), and
  a core crash may leave partial remote staging. Never overwrite project files
  or fall back locally when the remote is unavailable.
  The same `upload` route answers `GET ?path=` with a picture the core staged (under
  `~/.perch/uploads` or `~/.perch/clipboard-images` after symlinks and `..` resolve; PNG, JPEG, GIF,
  WebP or BMP up to 10 MiB, never SVG; 404 for anything else): it is a sent message's thumbnail in the
  Chat (`NativeUiMessage.attachments`, which the core fills only when Claude's own `[Image: source:]`
  row names a file there for every image of the prompt).
- **Chat visuals** (`perch show`, capability `chat.visuals.v1`; `visuals.rs`, `db/visuals.rs`,
  `server/visuals.rs`). `POST agent/show` takes an agent token for its own session, a local
  Workspace only, and a path inside that Workspace or the run's notes folder after symlinks and `..`
  resolve. The core reads the file once (walking down from that folder with no symlink followed at any
  step, so a folder swapped for a link after the check reads nothing; a regular file, at most
  10 MiB), sniffs its type from the bytes (a whole PNG, JPEG, GIF or WebP of at most 16 megapixels, or a
  well-formed SVG document of at most 2 MiB in the SVG namespace whose every `href` is `#`,
  `data:` or http(s), with no internal DOCTYPE subset), and keeps a 0600 copy beside the database
  (`<db dir>/visuals/<session>/<id>`, its SHA-256 in table `chat_visuals`); a later change to the
  source changes nothing shown. A title is plain text, at most 120 characters, control and
  bidirectional characters written out. A session keeps at most 100 visuals and 200 MiB; past
  that `perch show` is refused. Each visual is anchored to the block of its agent's own conversation that was live when it
  was shown (the running Run, waiting up to 1.5 s for the observer to see it, else the last block), refused
  if the session was deleted meanwhile, and listed in `NativeUiTranscript.visuals`; an
  anchor no longer in a truncated snapshot is left out. One shown while the chat had no snapshot is anchored, and
  kept, at its first snapshot that holds the run whose `perch show` names its file or title (only the conversation
  that ran it does); until then it is drawn at the end. `GET visual?id=` (a person's token, never an
  agent's) serves the copy only while its hash matches, with the workspace-file headers (sandbox
  CSP, `nosniff`, same-origin CORP, `no-store`). A page (kind `html`: at most 512 KiB of UTF-8 that names no
  script but Perch's libraries, `<script src="perch:chart.js|mermaid.js|katex.js">` (Mermaid's tiny build: no mindmap or
  architecture diagrams, no math in labels), and no stylesheet but `data:`) is
  served with its own single policy, `visuals::HTML_CSP` (scripts in an opaque-origin sandbox; no network in the native client's view, and on the web and the phone only WebKit's accepted connection-hint exception, DECISIONS 2026-12-01), each
  library inlined once, and a bootstrap before any byte of the page: the same policy as a `<meta>`, the theme's
  colours as CSS variables, and a script that reports the page's height and asks for a pressed web link. It is also
  at `GET visual/<id>`, the address a frame policy can name exactly. Clients show a page as a card; Open shows it
  beside the chat in a tab that is the window's own (`\0visual\n<id>`, never shared): the web and the phone in a
  sandboxed frame inside a document with no script (`VisualFrame.tsx`), native in a WebKit view of its own with a
  non-persistent store and the `perch-visual:` scheme (`browser/visual.rs`), made when the tab is first drawn and
  dropped when it closes. Evidence: docs/evidence/security-gates-2026-11.md. Deleting the session deletes its rows and copies;
  nothing else expires them. `visuals` goes to every viewer as an optional field: clients do not
  advertise capabilities to the core, and an older one ignores it. The hub leaves a remote core's
  `visuals` out of the snapshots it passes on: their copies are served only by that core. The native client draws an SVG
  (a visual, or a file in the Files viewer) through `files::media::sealed_svg`: usvg reading no
  file or URL the SVG names, only inline raster `data:` pictures.
- **Chat diagrams** (capability `chat.diagrams.v1`; `diagrams.rs`, `server/diagrams.rs`). `GET
  diagram?lang=mermaid|math&theme=light|dark&source=` (a person's token, never an agent's; relayed for the phone)
  draws a Mermaid fenced block (merman, 11 common types, no ELK) or a TeX display formula (LaTeX-Rust, STIX Two Math)
  as a path-only SVG, labels measured and drawn with the pinned Inter. The sanitizer is the rewrite: usvg parses the
  converter's SVG with a resolver that refuses every image and file and writes it back with text as paths, and the
  core refuses any output that still holds script, links, `foreignObject`, images, text, styles or event handlers.
  Sources over 16 KiB, a layout past 2 s, a picture over 16,384 pt a side or over 2 MiB, and an unknown diagram type
  are refused with 422 and a reason; one conversion runs at a time, the last 64 answers (at most 8 MiB), refusals
  included (one that ran out of time for 10 minutes only), are cached by source hash. A label with a character the
  bundled Inter lacks (CJK, emoji) is refused, so the block stays code. The same workspace-file headers as a visual. Every client sends only the fence's text: the web
  (`ChatDiagram`) and the native chat (`ChatDiagram` in `@perch/sdk`, the `chat-diagram` engine, decoded
  through `sealed_svg` at most 2 MP a picture) draw a Mermaid fence and `$$` or `math` display math
  (`displayMath.ts`) as the core's picture once its fence closes (one left open stays code), and a block the core
  refuses (any final 4xx) as the code it is; neither asks for a block over 16 KiB, which stays code. A load that failed is asked
  again after 10 s (native by itself, the web once), and the web draws for the side of the look the diagram sits in. A request waits
  its turn for the converter without holding a thread; a cached answer is served at once. Inline math is text. A core without the capability gets the old Markdown.
  Settings → Terminal can switch dropped paths from safe single quotes to safe
  double quotes; both escape shell expansion. Dropping never submits a turn.
  This gesture uses native xterm paste, not Context Bridge delivery. Support
  does not depend on the launch provider: agents started manually in a shell
  accept the same drops. Agent file/image permissions still apply;
  losing writable input or changing host/terminal during an upload must not
  insert paths into a different terminal.
- Preserve xterm's native input (including kitty keyboard); do not guess or
  re-encode keystrokes. Shortcuts belong in `keybinds.ts::SHORTCUTS`, not
  scattered handlers; plain Ctrl letters must still reach the PTY.
- **Run, and a project's worktree setup command.** Run (`workspace.run.v2`, `server/terminal.rs`
  `handle_workspace_run`) starts a NEW owned terminal `run-<requestId>` whose program is one argument of a wrapper
  shell that re-checks the folder's device and inode (`agent_runtime::run_launch`); the request id is a durable
  one-shot admission (`workspace_runs`), and an unknown outcome is reported, never retried. `start_owned_run` is
  that path, shared by Run and setup. A project's setup command is the person's: saved only by `project.setup` into
  `settings.worktreeSetup {command, forAgents}` (`project.setup.v1`, local projects only), never read from the
  repository. After `workspace::register_created` (`worktree.create`, `worktree.job.start` and
  `perch spawn --worktree` all pass there), `start_worktree_setup_with` runs it once per checkout: its admission is
  named by the workspace and the checkout folder's device and inode, so a retried create or spawn finds it and runs
  nothing, and the setting is read, checked and claimed in one hold of the foundation lock. For a person's create it
  runs only when the form sent `runSetup` equal to the saved command and `setupFolder` naming the checkout's folder
  (the form showed it ticked, with the computer and the folder; a checkout the server put elsewhere, as a taken name
  gets `-2`, runs none and the answer says where it went); for an agent's checkout only when `forAgents` is on
  (off by default); never on a remote workspace. Its outcome (`started`, `skipped` or `unknown`, with the terminal or the reason) is
  `worktree.done.setup`, a `done` background job's `setup` and the spawn answer's `setup`. A sub-session starts at
  once: its setup is admitted first (its first message names the command), the child is launched, and only then does
  the setup terminal open. As in every Run tab, the wrapper hands the terminal to a login shell in the folder once
  the command ends, so the tab stays running until the person closes it.
  On the native client only the worktree menu's own copies may ask `project.setup` or a create with `runSetup`
  (`mods/perch.rs` `runs_setup`), as no mod asks `workspace.run`.

## Resources, drafts and lifecycle

`surfaces.rs` gives Terminal/File/Diff host-qualified identities and per-viewer
presentation (`surface.v1`). Legacy import is idempotent and retains originals.
The web's tab/split stores remain live and `surfaceSync.ts` mirrors/restores
workspace presentation locally and through the hub for compatible remote cores.
Remote file/diff surfaces use the owning core; layouts stay opaque and are
stored there, not imported into the hub's local DB.
Browser tabs exist separately; do not imply they are canonical surface kinds.

`shared_tabs.rs` (`workspace.tabs`, capability `workspace.tabs.v1`, local workspaces
only) keeps one strip per workspace: tab ids (session ids and the web's `fileTabKey`s)
in order and split sets, written by the web (`sharedTabs.ts`) and native alike and
broadcast to every connection. A write carries the revision it was made against; a
stale one is refused to its writer alone, who merges (same rule in `sharedTabs.ts`
and native `tabs::merge`, checked against the shared cases in
`packages/shared/fixtures/shared-tabs-merge.json`; split sets compare in one canonical
form) and writes again. A client keeps the state it last merged across a reconnect, so
what changed while away is merged, and writes again whatever an unanswered write may
have lost. Session ids only mark places: the strip's sessions are always shown in the
sidebar's order (the chat order, each sub-session in its lead's stack; web `followSessions`,
native `Tabs::follow`; a bot's job, which the sidebar lists under its bot, keeps its place here), and each other tab follows the session it was after, never inside a
stack. A client never removes a session id, the core drops
ended ones and ones of another workspace (one it cannot look up stays). Mod tabs and
terminal-scoped tabs stay on their device. A workspace with no row is seeded once from
its newest per-viewer presentation alone, without ended sessions; that presentation is
left as it was.

Viewer focus (the active tab) is independent across windows and devices. Files/reviews have no
session parent in the resource model, but the current WS client still resumes
or creates a session on connect. Session-free browsing remains unfinished.

FileService owns confined, bounded access and versioned saves. Durable buffers,
save intents/receipts and external-change conflicts protect drafts. Never save
a truncated preview over the original or bypass confinement for a new viewer.
Context Bridge's bounded copy/explicit delivery rules live in
[CONTEXT-BRIDGE](CONTEXT-BRIDGE.md); direct send covers Claude, Codex, Pi and OMP when their prompt is empty.

Instructions (`instructions.rs`, `db/instructions.rs`) are private text and reference
files and folders on a Project or Nest (the stored list is still `folders`; an entry may be a file),
capped at 16,000 characters combined, 100 entries, at most 16 of them directories. A folder is added to
a provider as a directory where it can be (`--add-dir`) and listed in the text otherwise; a file is
listed in the text for every provider and grants nothing beyond the agent's own permission. A session pins
its composed snapshot (with source revisions and a hash) at first launch; wake and
resume reuse the pin, never the current text. Launch paths reach providers only
through append flags (`agent_runtime::with_instructions`, the shell shim, the Codex
app-server launcher); a failed lookup refuses the launch.

Project memory (`memory.rs`, `server/memory.rs`, `/agent/memory/*`, `perch memory`; capability
`memory.v1`) is a flat folder of `*.md` files per Project under `<history database directory>/memory/
<project id>/` (0700/0600), not under `/tmp`. `memory.rs` is pure file work: name and size checks (16,000
characters a file, 64 files), a short content-hash revision, a sidecar `.provenance.json` (author, time,
revision per file) and one process-wide lock. Safety contract: contents are never injected into a prompt
or merged into Instructions, and agents get only a pointer (`perch whoami`, `perch guide`) and the
instruction to treat what they read as peer information; every write and delete carries the revision it
read and a stale one is refused, never overwritten; writes are a temp file plus rename; a file edited on
disk is reported as edited outside Perch; only regular files count (symlinks are skipped, and every read,
temporary file and rename goes through the folder opened from the root with no link followed, leaves opened
without blocking before they are checked). An agent reaches only its own session's Project; a person reaches any local Project through
`memory.list/get/set/delete`. A core serves only Projects whose host is `local` and refuses the rest.
Removing a Project removes its memory folder (`memory::remove_project`, from `project.remove`; the startup
purge of legacy archived Projects does not). A Project's memory can be turned off for its agents
(`memory.enable`, capability `memory.off.v1`): a `.off` marker in the folder (never an entry, since names
cannot start with a dot) makes every `/agent/memory/*` call answer 403 and `perch whoami` name no folder,
while a person still lists and edits the files; `memory.state` carries `off` and an older core's absence means on.

A bot's home (`server/bots.rs`, `db/bots.rs`; [DECISIONS](DECISIONS.md) 2026-11-26) is the exception: its
`MEMORY.md` goes into each of its sessions as fenced data. Only a person's Start, in Settings > Bots or in the
bot's menu in the native client's sidebar, starts a bot's agent: the runtime starts a bot lead's agent only while
that Start's launch holds its permit (`AppState::bot_launches`), and any other attach (a terminal open, a wake) only joins one already running. Start builds the launch text
(`bots::launch_text`: rules, soul, then the memory fenced as data) on every launch and resume and gives it in the
launch itself, so no message reaches the agent before it: Claude, Pi and OMP read it from the session's
Instructions file, Codex as its app-server's developer instructions (one argument; Start refuses a longer text). Claude 2.1.267 and later rereads it on resume
(`--system-prompt-snapshot off`) and Pi rebuilds its prompt at each start; an agent that keeps the text its
conversation began with (Codex, OMP, an older Claude) is resumed only while the text's digest (`bots.launched`)
is unchanged, else its conversation starts again in the same session. The memory is data by framing only.
A bot's job runs only in a Git Project, in a checkout Perch makes (`server/bots.rs` `takes_jobs`, one rule for
`perch projects`, jobs, cards, Save and `bots.state` `jobProjects`). Perch never writes Claude's config: Claude's
folder-trust question in a new home or checkout is the person's to answer (DECISIONS 2026-11-26, amended 2026-11-29).
Perch takes out the bot's own Source tokens it knows of (soul, memory and imported files); any other secret in them
is not detected. A bot keeps its session: `session.delete` of a lead is refused, so closing its tab or its agent's
own exit closes only the tab, and Start takes up the same session. Once the bot is deleted it is an ordinary session. A lead whose helper is alive is neither
deleted nor started again.

Storage (`storage.rs`, `server/storage.rs`, `stock:storage`; capability `storage.v1`) owns finding and deleting
rebuildable leftovers. The core scans by fixed rules (no client-given paths) on one volume, never inside a found
folder or `~/Library` beyond the named tool locations, and measures with hard links counted once; the person's
client sends only ids from the latest scan. Each item is checked again right before deletion: the same
(device, inode), canonical path unchanged, not a symlink, strictly inside its rule's root, and its lock (cargo's
`.cargo-lock`, a program running from it, a running app or tool, a booted simulator, an open file, a worktree
folder that gained a `.git`) checked again; a failed check refuses that item with its reason. Running Perch sessions
in an item's project only add a `warning` (`StorageItem.warning`): the item stays tickable and the clean never
refuses on it. Tool-owned items go through the tool (`xcrun simctl`, `brew cleanup`), daemon
history through perchd's `Remove`. Only a person cleans: the WebSocket refuses agent tokens and the handlers
refuse phone connections. `storage.state` is host-private (the hub drops it). Protected folders are read only
when Full Disk Access is already granted.

Switching/quitting is different from explicit close:
- A global session close stops and deletes it; a watcher only dismisses its
  observation. Keep execution discoverable and confirm stop before forgetting it.
- Closing the final tab leaves the same workspace, never unrelated work.
  Removing a project leaves its folder and provider-owned transcripts on disk.
- Worktree deletion, including force, refuses open work, durable drafts, live
  daemon processes and unknown daemon state; it rechecks before deletion.
  Untransmitted edits from a disconnected viewer cannot be checked by core.
  These are refusal guards, not a distributed edit/delete transaction.
- Reopen currently creates a fresh harness session; it does not resume the old
  conversation. See [DECISIONS](DECISIONS.md) and [ROADMAP](ROADMAP.md).

## Agent observations and attention

CLI harness availability requires a real executable on the owning host; Perch’s
private shell wrappers (including symlinks to them) never count as installations.
Enabling a missing harness in Settings asks for confirmation and offers its setup
instructions when available. This does not run an installer or make the harness
launchable: after installing it on that host, Refresh must detect it first.

`agent_fleet::AgentLifecycleRegistry` is the lifecycle authority, persisted by
`agent_persistence.rs`. Native bridges, configured markers, OSC titles and
fallback output heuristics have different confidence. The transition bridge
`spawn_agent_turn_state_task` projects lifecycle into sidebar running/blocked
sets; do not add a competing state machine.

Local attention persists `attention_events` and feeds the sidebar's By status view. Viewing reads,
never resolves, a question. Silence is not completion; uncertainty stays
labelled. Failures and finished/exited events are distinct. A bot with jobs to approve, replies held, not sent or not
confirmed, or a message that may not have arrived is one more event (`bot:<id>`, kind `bot`) under its session. It has no
row: every snapshot works it out (`db::bots_waiting`), and a question or failure of the bot's agent goes first.
What waits for the person is listed before newer updates (`list_attention`), and snapshots are sent in the order they
were read. Remote event relay,
per-user read state and notification deep links remain deferred.

Desktop macOS system alerts use `UNUserNotificationCenter`, not the notification
plugin’s unconditional desktop permission grant. Settings → Notifications reads
real authorization and banner settings, requests consent only on explicit opt-in,
and offers System Settings, Refresh and a test alert. Sending never asks for
permission; rejected sends fall back to an in-app toast. Sound is independent.
The retained native delegate presents foreground alerts for other sessions and
opens the session on click; the focused, viewed session stays quiet. Usage/test
alerts only raise Perch. Unbundled developer runs cannot impersonate Terminal.
Focus and notification summaries can still hide an OS-accepted banner.

The view is `chatMode`: `ui` or `cli` (default `cli`; a legacy `hosted` value
reads as `ui`). The computer has one global setting; a touch phone (or relay
page) keeps its own in its device storage (`chatMode.ts`, `useChatMode`), so neither changes the other.
`AgentPane` routes every session by it:
Terminal (`AgentCliTerminal`) by default, or the native chat view
(`NativeCliChat`) when the agent has a native UI. The Hosted chat runners,
`chat.*`/`session.history`/`session.mode*` messages, model catalogues and
detached runs were removed on 2026-11-05; the native view reads provider
sessions, never a Perch-owned transcript.

## Remote and network boundaries

Remote calls go through `ssh.rs` and the OpenSSH CLI, not an SSH crate.
Every call runs `BatchMode=yes` with the user's own host-key checking; nothing turns it off. The
hub's tunnel forwards the SSH agent (`-A`) only for a host whose `hosts.json` entry sets
`forwardAgent: true` (Settings > Hosts > Edit > Forward my SSH agent, off by default), and only then links `~/.ssh/perch_auth_sock` for
the auto-started core (`ssh::tunnel_args`). On a `direct` host the same setting applies to the agent tab's
`ssh -tt` (`ssh::attach_args`), on a connection of its own so forwarding ends with it; Perch's background
calls (browse, probe, upload, cleanup) never forward.
Mode `perch` (Settings > Hosts shows it as "Runs Perch") federates with a remote core; `direct` ("SSH only")
is reduced SSH/tmux compatibility. The stored values stay `perch` and `direct`. The hub relays project/workspace metadata, bounded text filesystem/draft/search
operations, canonical file/diff surfaces and presentation, and selected
worktree/Git/review families. Browser-facing remote project/workspace IDs are
`remote:` plus a JSON `[stableHostId, owningCoreId]` pair; paths are never routed
by resemblance. These opaque IDs keep cloned remote DB identities separate.
`hub/workspace.rs` validates/decodes at the boundary, stamps authenticated
origins, rewrites request IDs per connection/host and relays metadata events
without another viewer's correlation ID. Pending resource requests are bounded
by count/bytes/time; disconnect reports an unknown outcome, never a retry.
Remote cores retain their own UUIDs and own all resource authorization/storage.

Owned remote runtimes (`hub/runtime.rs`): persistent shells, provider terminals, their
control leases and Run run in the remote core's perchd. The hub relays them only to a host that
advertises `runtime.relay.v1` (and `workspace.run.v2` for Run and its question, which only the browser that asked may answer), routed by a `hostId` that must
match the session's route or by a qualified `remote:` terminal/workspace id, never to a local
handler. Mutations are sent once. Input is never queued: a per-host 256 KiB budget, and
`input_not_delivered` past it or while the host is away. A disconnect answers in-flight requests
`remote_outcome_unknown`; the browser settles a lost close or stop by reading the terminal's state,
and nothing is resent. A late reply to a request whose browser left, or that timed out, releases the
view or lease it grants at the remote. Input is never overtaken by a frame queued after it. A reconnect re-attach names the perchd incarnation it expects and can only attach
(`runtime_exited`, `runtime_incarnation_changed`), so it never launches. Every browser behind
the hub is one client to the remote, so the hub keeps views and leases per browser connection.
The hub learns a remote session's route from the host's `session.list`; it asks with
`withUnlisted`, so the reply also names sessions not listed yet (neither messages nor CLI
activity), which the hub routes after a reconnect or restart but shows to no one. Background worktree jobs relay per host (`worktree.job`, qualified job ids);
remote media and downloads stream through the hub as 1 MiB `fs.content.read` chunks
(`fs.content.v1`, 256 MiB per response, pinned to the first chunk's version), and OS-default
opening stays local-only. Attention is not relayed. File tabs remain open on an unconfirmed
canonical close; a lost save acknowledgement is settled by reading the file, never by writing
again. The tunnel's remote command is `cat` on a stdin the hub holds open, so it ends with
the tunnel (sshd closes a dropped session's stdin but sends no hangup to a command without a pty). Loopback and localhost-SSH checks cover this
([evidence](evidence/remote-runtime-2026-11.md)); a real Linux host (D3) is unproven. Nothing
remote may fall back locally.
`perchd connect` exists, but alone is not a remote workspace service.
`machine.rs` (Settings > Hosts "Check machine" / "Install perch-core") probes a computer over the same ssh path and installs the
headless core at `~/.local/bin/perch-core`; the hub's auto-start runs it. See DECISIONS "Add machine".
`perch daemon service install|status|uninstall [--port N] [--core PATH] [--dry-run]` (`perchd/src/service.rs`) instead keeps
that core running without the hub: a systemd user unit on Linux (it needs `loginctl enable-linger` to outlive a
logout, which the verb says and does not run) or a LaunchAgent on macOS, restarted when it exits. Each verb is a plan
of steps (write, run, remove) that `--dry-run` prints and a real run performs, stopping at the first failure; the core
is the one beside `perch`, else `~/.local/bin/perch-core`, and a `--core` that is not a file is refused.

Desktop serves loopback by default. Enabling Phone access opens a second
network listener and enables paired tokens; disabling it closes remote access
and device sockets. Headless core is always network-enabled. Proxy headers or
a non-loopback Host are remote even from a loopback socket. Real Tailscale Serve
has not been verified. See `server/phone_access.rs`.

**Nobody is tokenless, loopback included** (`local_ui.rs`, `server::authorize_request`; slice 3a).
Every data route (`/ws`, `workspace-file`, `clipboard-image`, `upload`, `visual`, `git-blob`) needs a paired device's
token or the core's own **local UI token**, accepted only from this machine (loopback peer,
loopback Host, no proxy header, no foreign `Origin`); `/agent/*` needs an agent token and nothing
else. `/pair` stays open by design, and the static app shell stays public so a phone can load the
pairing screen. The desktop mints its token in memory and never writes it to a file or an
environment variable: its webview signs in by redeeming a single-use, ten-minute code at
`GET {base}local-login` (the core answers with an `HttpOnly`, `SameSite=Strict` `perch_local`
cookie and a redirect, and the code never appears in a log). A headless or development core
(`LocalUi::standalone`) writes the token into the 0600 `core.json` as `localToken` and, when its
stdout is a terminal, prints a one-use `local-login` link; a launcher or test may choose the
token in `PERCH_LOCAL_TOKEN` (32 to 256 cookie-safe characters; read once, removed from the
core's environment and from every child's). `PERCH_REQUIRE_PAIRING` is accepted and does nothing:
it existed to cover proxies that rewrite Host to loopback, which now still need a token they
cannot have. **Threat model:** this stops agents and other local processes from getting core
authority by default or by ordinary tool use, and stops other OS users and the network
entirely. It is **not** a boundary against an unsandboxed process of the same user that
deliberately reads that user's files (`core.json` of a headless core, `devices.json`,
`~/.perch/history.sqlite`) or another process's initial environment (`ps eww`); that needs an OS
sandbox. Federation: the hub presents a remote core's local token as a bearer header on the
WebSocket upgrade. For an SSH host it reads the remote `core.json` over the SSH it already
runs, on every (re)connect, and uses it only when the file names the forwarded port; a
`directUrl` host carries whatever `?token=` its user wrote (hidden from logs). **Version skew:**
a newer remote refuses an older hub (401, shown as a host error); a newer hub talking to an
older remote works, since that remote still exempts loopback. A remote **desktop** core
publishes no token, so the hub cannot reach it over SSH: run headless `perch-core` there, or
pair.

The relay (`relay/`, `crates/perch-core/src/relay/`, `packages/web/src/relay/`)
is a third way in. The core dials out to a user-deployed Worker and serves each
phone as an end-to-end sealed session (key in the link fragment, AES-256-GCM,
nonces and counters bound into every frame). Tunnelled requests reach the same
router and `/ws` marked `x-perch-relay`, so they are remote and need a paired
token; only `pair`, `ws`, `workspace-file`, `clipboard-image`, `upload`, `visual`, `diagram`, `git-blob`,
`mods/package` and `mods/data` are carried (exact match, `ROUTES` in
`crates/perch-core/src/relay/host.rs` and `packages/web/src/relay/transport.ts`). The relay's address is the `relayUrl` setting, changed only from
the computer itself. `relay.json` beside `devices.json` holds its identity.
`wire.rs` and `wire.ts` must change together (`wire.fixture.json`).

Agents are a fourth caller, and the narrowest. Four things are kept apart: the terminal owner
(perchd's runtime key), the process credential, the provider conversation and the family *run*.
An incarnation and a bearer token (`PERCH_TOKEN`, with `PERCH_SESSION`) are issued to each agent
process; the core stores only the SHA-256 (`agent_identity.rs`, `db/agent_identity.rs`). A picker's
agent gets its token at launch. A shell holds no agent token: it holds a *launcher*
(`PERCH_LAUNCH`, hash only, `perch_agent_launch_…`) that opens only `/agent/launch`. The shell's agent
shims run `perch __launch`, which asks the core for the identity of the process it is about to
`exec` into; the core issues it only to the pid its own launch marker names, descended from that
shell, once per pid (an agent or tool asking again gets nothing), and the token reaches the agent
only in its environment (never argv, output or a shell's `eval`). `in_shell` keeps the launcher out
of a picker agent's environment and returns it to the login shell. A confirmed invocation end
(`refresh_current_providers`), a newer launch, a confirmed runtime exit, session deletion and the
boot check (by the tab's own runtime key, `owner_provider_id`) end an identity; the launcher ends
with the shell runtime. A reattach never mints, and shells started before this keep the terminal-level
token they hold. A shell agent ends only when its process is seen gone or replaced,
never because its launch marker is missing, unreadable or names another process: macOS deletes temp files
idle for days, and a long-lived agent's marker goes with them. The core then keeps the agent it knows and
writes the marker back (the shim reads it to refuse a second foreground agent), unless the marker names a
process that still runs, such as a nested launch. An agent that left the foreground but still runs
(Ctrl-Z, `bg`) keeps its identity until its process is gone. After a core restart an adopted agent has
its tab's newest identity reinstated when it was issued to that very process: the same pid, a start time
no later than the issue time (a reused pid started later; an unknown start is asked again).
`/tmp/perch-native-<uid>` files of a live runtime (settings, sockets, hook events, Instructions, the shell
wrapper and its marker, the run's notes) are touched when the runtime appears and hourly
(`keep_private_files`) so that cleaning leaves them; hook events get their access time only, since the
bridge orders them by modification time. A reattach rewrites the shell wrappers. Limits: with the core
down, `perchd` keeps agents alive but nothing keeps their files; a typed Codex, whose issued pid is its
shim, is not reinstated; an agent that exits while the core is down keeps a valid token nobody holds.
The token opens `/agent/*`
(`server/agent.rs`) for its own session and nothing else: `authorize_request` refuses it on every other route, loopback included. A launch is a new run.

A **run** (`db/agent_runs.rs`) is the family of children, mail, suggestions and notes a conversation
owns. The lead's first run is named by its session id (no row, so old rows stay valid); every
later run is a uuid in `agent_runs`, current in `sessions.run_id`. A child is bound to the run it
was started in (`sub_sessions.parent_run_id`, spawn keys unique within it) however its own
conversation resets; `db.owns_child` and `run_of` are the single authorization path used by list,
read, stop, steer, interrupt, send, report notes, suggestions and the delivery pass. A run begins at a
launch (`issue`, `issue_for_launch`) and at a provider-confirmed new conversation:
`server/native_ui.rs::observe_run_boundary` feeds the adapters' conversation ids to
`HistoryDb::observe_conversation` (the first one since a launch joins its run; an unseen one in a
session that had one begins a fresh run; a known one restores its own run; another session's is
ignored). An unrecognized conversation on a legacy tab without a recorded launch starts a fresh
run, even on its first snapshot: the tab-id fallback is not evidence that it owns the old family.
Old children and reports remain intact for the person; already known conversation resumes still
restore their recorded run. Nothing is inferred from typed input; an adapter with no id gives no
boundary. A person's strip still lists every child of the tab, marking earlier runs (`previousRun`).
This does not reclassify conversations already bound before the fix; a fresh conversation leaves that
old association. Changing the schema makes `<db>.pre-run-identity.bak` first (`VACUUM INTO`);
`sub_sessions` is rebuilt once.
Limits: a stale snapshot of an old conversation arriving after a newer one would read as a resume
(adapters publish the latest only); a provider that gives a resumed conversation a new id reads as a
fresh conversation (fail closed). An agent that omits its token gets nothing from
any route. The `perch`
command finds the core through `<daemon dir>/core.json` (0600, read on every call). It reaches
the agent through a `perch` entry in the session's private shim directory that `exec`s the real
binary by absolute path; **a packaged build must ship `perch` beside the core**, or agents get
neither identity nor pointer. The desktop bundle does (`bundle.macOS.files` and the Linux
`deb`/`rpm`/`appimage` `files` in `crates/perch-desktop/tauri.conf.json` copy
`target/release/perch` next to the app executable, so build it first: the release workflow and
`scripts/reinstall-desktop.sh` do). There is no separate headless package yet; a headless build
has `perch` beside `perch-core` in `target/<profile>/` once `cargo build --workspace` has run, and
any future headless archive must keep the two together (`e2e/packaged-perch.check.mjs`).

**Sub-sessions, messages and the family strip** moved to [ARCHITECTURE-AGENTS](ARCHITECTURE-AGENTS.md): Sub-sessions,
Messages, Family strip and notes folder, Family strip actions, Cheap-model reporter, Suggested tasks, Inbound control,
Searching a Project's sessions, Reading a sub-session, and Sender cards. Module headers that cite "ARCHITECTURE" for
these mean that file.

**Agents in Perch's browser** moved to [ARCHITECTURE-BROWSER-AGENTS](ARCHITECTURE-BROWSER-AGENTS.md): Reading browser
pages, One answer shape for browser and computer use, Waits, A page's console, requests and PDF, Frames, styles, popups
and downloads of a local page, Agents acting on pages and consent, An agent's page nobody looks at, Local pages for a
whole Project, Who may answer a card, and Browser notes.

Adding or opening a project runs nothing it carries. Git reads go through
`source_control::GitService`, which passes `-c core.fsmonitor=false` and, for diffs,
`--no-ext-diff --no-textconv`. A diff past the output bound is never refused whole: its files are listed (`--name-status`,
`--numstat`, `deferred`) and each is read alone as the review shows it, one still past the bound listed as
`tooLarge`; a changed picture's two sides are served by `GET git-blob` (local workspaces, image types only, the
workspace-file sandbox headers). A repository's configured clean filter still runs when Git
compares worktree content (git-lfs depends on it), which is an open decision. A link a program
printed (terminal, agent chat, Markdown) opens a local file inside Perch (its file tab, never the browser
tab) or shows it in Finder, never with its default app, so no kind of file is refused or launched
(DECISIONS 2026-11-28). A browser tab shows only the web: the web UI never asks a tab for a local file (one kept from before
opens empty), a page in the desktop's child browser can go itself only to http(s) and `about:` documents
(`browser::may_navigate`), and the native child browser refuses `file:` for pages, frames, popups and
kept pages (`browser::navigable`). A page opens a popup (`window.open`, `target=_blank`) only from a click (WebKit's
`javaScriptCanOpenWindowsAutomatically` is off for every page, `browser/webkit.rs`, set with the download watch before
a page's first load) and only while Perch is the app in front (making a view brings the app forward); the popup comes
forward with the keyboard only while its window is the key one and the page that opened it still has the keyboard,
goes only where its page may, may open one more and no deeper, and keeps `window.opener`. In the native client it is
a new tab of its opener's workspace (one opened from elsewhere, an agent's script say, waits there without switching
workspace); one sent to an address is a tab, and kept, only once it shows a document or fails to load one, so one
sent to a file never is (until then it closes with its opener). A page an agent opened makes a popup of the agent's own kind (its key is an agent's, so it
is in the agents' store and never the person's tab; see the frames paragraph above). The desktop app gets a window, not a webview, from Tauri for it, so there it is a window of
its own kept on its screen, titled by the document it shows (none before its first), with no IPC, that closes with
the tab that opened it (`perch-desktop/src/everyday.rs`); it never comes forward on Linux, where the opener's own
view's focus is not known. A download goes only directly into Downloads under a new name, keeps or gets the
quarantine attribute and is never opened (the desktop app does this on macOS, each tab's and popup's watch in before
its first load; elsewhere it leaves downloads to its engine, as before). Evidence:
[security gates](evidence/security-gates-2026-11.md).

A web link a program printed (terminal, agent chat, Markdown) opens where Settings > General > Browser says
(`browserLinks`: Perch by default, or the system browser); Cmd or Ctrl with the click opens it in the system browser,
Shift in the other place than Settings say (`workspace/browsing.rs` `open_web_link`, the web's `links.ts`
`openWebLink`). A native screen's anchor click sends its Cmd, Ctrl and Shift in `link.open` (`meta`, `ctrl`,
`shift`); `link.open` takes http and https links and refuses every other scheme. A terminal follows the same rule
(`terminal/view.rs`, xterm's link handler in `xtermSetup.ts`): a click that does not drag opens the link on release,
and a drag still selects. A program that reports the mouse (vim, tmux, htop) keeps the plain click, which goes to it as
usual; Cmd-click then still opens the link in the system browser and is not reported to the program. In Perch it shows the workspace's tab
for that address if there is one, else takes the place of the browser page on screen (that page stays a tab), else
opens beside the active tab. A page's viewport draws it at a size of its own (a preset or `<w>x<h>`, each side 200 to
4096 CSS pixels), centred in its pane and scaled down by page zoom when it does not fit, so `innerWidth` is the width
chosen, and light or dark through the view's `NSAppearance` (`browser/everyday.rs` `fit`; the desktop lays it out
in `WorkspaceBrowser` and sets the appearance with `browser_appearance`). The toolbar's viewport row sets it, as does
`perch browser viewport`, an action like the others (a grant, then the window checks the size again and sets it
itself; the page's script only says where it is). It is not kept between launches.

A page's profile is the WebKit data store it uses (`browser/everyday.rs`): Default (the person's), Agent (every agent's
page; a person may put a page of theirs there too, to sign in for agents; before macOS 14 each agent's page has its own
non-persistent store) or one the person made in Settings > General > Browser (`browserProfiles`, capability
`browser.profiles.v1`; the core gives each an id that names its store in every client; named stores need macOS 14).
The toolbar's profile row moves a person's page (its view is made again in the other store, at the address it shows)
and clears a profile's cookies and site data after a confirm in the same row; a mod's `run` does neither outside the
person's own click or key, and no agent verb changes a profile. A page keeps its profile between launches; one on a
profile no longer listed is on Default, and a profile removed while an app runs loses its store there. The desktop app
offers its made profiles (no Agent: it has no agents' pages) and never clears Default, whose store also holds Perch's
own window's data.

Active web content must stay outside privileged app DOM/Tauri authority.
The existing desktop browser uses native child webviews, not an iframe;
its existence is not evidence that every alpha security gate has passed.
