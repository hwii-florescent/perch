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
  the web build (`dist/stock-ui/`, `scripts/export-stock-ui.mjs` run by the Vite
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
  served with its own single policy, `visuals::HTML_CSP` (scripts in an opaque-origin sandbox, no network), each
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
[CONTEXT-BRIDGE](CONTEXT-BRIDGE.md); direct send is currently Claude-only.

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
`relay/host.rs` and `relay/transport.ts`). The relay's address is the `relayUrl` setting, changed only from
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

**Sub-sessions** (`sub_sessions.rs` rules, `db/sub_sessions.rs` records, `server/sub_sessions.rs`
routes `/agent/spawn`, `list`, `stop`). A lead starts children in its own Workspace with `perch spawn`;
the core, not the agent, decides:

- *Admission before dispatch*, in one transaction that also writes the child's session row
  (`sessions.parent_session_id`) and its record (`sub_sessions`): not a child itself (depth 1),
  at most `live` live children (`RunLimits`, below; no per-run total), and the key (`--key`, else one per
  invocation) names the spawn, so a retry returns the first child and starts nothing. A refusal
  creates nothing and names the limit and where it is set.
- *Runs go on without a person's prompt* (owner decision 2026-11-08). Spawn, steer and interrupt need
  no turn a person opened: any turn of the lead may use them, including one a delivered message
  started, so the core no longer tracks who opened a turn (the in-memory origin mark and its
  listeners are gone). What bounds a run is `RunLimits` (`sub_sessions.rs`), every counter **per run**
  and never reset by a person's message: live sub-sessions 4, messages 50,
  interrupts per sub-session 3, waiting suggestion cards 10. Automatic lead notifications have no
  per-run delivery limit (owner decision 2026-11-09). The remaining limits are the
  person's settings (Settings > Sub-sessions; `Settings.run_limits`, flat optional `max_*` fields on
  the wire `Settings`/`SettingsPatch`), validated on update (each 1 to its ceiling: 16, 1000,
  20, 50) and repaired to the defaults if a stored file is out of range. The
  core holds them in `HistoryDb::limits()`, set at boot and on every settings update, and each
  admission rule reads them there. A limit reached refuses with the reason (and, for spawn, a 409
  naming Settings > Sub-sessions); nothing is queued silently. Unchanged: depth 1, a message is
  information and never approval, holds and refusals, and a person can stop anything.
- *The child* is launched like any session (same registration, Instructions pin, own token and
  native bridge) with nobody viewing it, and its first message is the task: the last argument of
  its command line, so no input lease is taken and nothing is typed into a prompt. Provider flags go
  before it and parse after it (checked on all four CLIs).
- *Unknown is not exit.* A launch not confirmed either way is `start_unknown`; a stop not confirmed
  is `stop_unknown`; both, and `starting`/`stopping`, still count against the limits. Only a
  perchd-confirmed exit settles a record (`exited`, or `stopped` after a stop). A launch in flight
  when the core stopped becomes `start_unknown` at boot. A child confirmed never to have started
  leaves nothing behind.
- *Stop* is by the lead for its own children only. The record goes `stopping`, the core terminates the
  process and confirms it is gone (`stop_confirmed`, like session delete), and only then records
  `stopped`. A person stopping a lead (`terminal.kill`, after the close guard's question when it has
  children) stops the lead first (`sub_sessions::stop_lead`); with `stopSubSessions` its live children
  are stopped the same way once the lead's stop is confirmed (its exit does not promote them meanwhile),
  otherwise they are promoted. If the lead's stop fails, its children keep running as its children.
- *A confirmed stop closes the child* like a person's Close (`session::close_stopped_child`): its
  agents and shells end, its runtime records and saved snapshot go (so no restart restores it as
  `reconnecting`), and `session.deleted` reaches every window, which drops its tabs and sidebar row.
  Its session row, report, title and sub-session record stay; the record's `stopped` state keeps it
  out of every session list (`SESSION_VISIBILITY_FILTER`), and `perch list` shows it `exited`. The
  same applies when `stop_unknown` later settles to `stopped`. An unconfirmed stop changes nothing. On
  start, a `stopped` child that still has a runtime record or a shell (stopped by an older build) is
  closed by the same rule; nothing else is touched. A `session.delete` of a lead with
  `stopSubSessions` (the close guard's "Close all sub-sessions"; archiving its Workspace, removing a
  project and purging archived sessions always) first stops its live children, each confirmed; if one
  cannot be shown stopped (a stop not confirmed, a launch still in flight) the delete is refused and the
  lead and its records are kept. Its closed children are deleted with it. Without it (the default, and an
  older client) the live children are promoted (`promote_children_of`): their records go, their
  `parent_session_id` is cleared and they take the lead's place in the chat order, running on as
  ordinary sessions; a lead whose agent exits on its own promotes them the same way. Children that
  exited on their own remain as ordinary sessions without a parent. Deleting a child drops its record.
  **Esc in the chat is not a stop:** it interrupts the lead's own turn (a keystroke into its prompt), and
  its children keep running; only a terminal kill, a delete and `perch stop` stop them.
- *`--worktree`*: after the child is recorded, the core makes a new checkout of the lead's repository
  (checkout and branch named from `--name`, else the task's first line), registers it under the lead's
  Workspace in the same Project, **hidden** (no sidebar row while it only hosts the sub-session; a person
  can show it), points the child's record at it and starts the child there. The child's session stays in
  the lead's Workspace, so it nests under the lead and joins the lead's tabs like any sub-session; its
  `cwd` is the checkout, which the sidebar marks with the branch. A worktree is not deleted while a
  session runs in it. Any failure discards the child, which never started.
- *Placement:* a new sub-session goes right after its lead and the lead's earlier children in the chat
  order, when it already lists the lead; clients nest it under its lead in the sidebar and the strip
  anyway, and a person may reorder it only among its lead's sub-sessions.
- *Reports are claims.* `perch list` returns lifecycle, whether the agent needs a person (Perch's own
  blocked state, never something the agent said), the dispatch record, and a report: the child's own
  `perch report` of its latest turn (kept per run, outliving it), else the running summary a cheap model
  wrote ("Cheap-model reporter", below), else the first 400 characters of its last assistant message,
  labelled a fallback. None marks anything done.
- Local only; a lead on a remote host cannot spawn.

**Messages** (`agent_mail.rs` rules, `db/agent_mail.rs` queue, `server/agent_mail.rs` routes `/agent/send`,
`inbox`, `cancel` and the delivery loop). Written before the code, slice 5; the behaviour below is the
contract the tests hold it to.

- *Who and what.* The members of a run are a lead and its children; a member may message any other
  member of its run, never itself, never another run, and only one with a live identity (its
  incarnation is recorded on the message). A body is at most 64 KiB without control characters; up to
  2,000 characters it travels whole, a longer one is written to a private file under the run's notes folder
  (`/tmp/perch-native-<uid>/notes/<run>/`, 0700/0600) and the receiver gets a 300-character preview and the
  path. Two kinds exist: `message` (an agent's `perch send`) and `note` (Perch's own status line from a
  child to its lead, below). 50 messages per run (notes do not count), 32 pending per receiver, and a key
  (`--key`, else one per invocation) per sender: the same key returns the first message and queues nothing.
  All of it is decided in one transaction before anything is queued; a refusal queues nothing.
- *Receipts.* `queued` (with the reason it is still waiting), `delivered`, `unconfirmed`, `undelivered`
  (with a reason). `delivered` only when the receiver's own bridge or hook confirmed it took the text
  (Claude: the `UserPromptSubmit` event; Pi, OMP, Codex: the bridge's acknowledgement). Bytes written
  without that proof are `unconfirmed`, never `delivered` and never `undelivered`: unknown is not failure.
  *Hand-off (owner decision, 2026-11-08).* A `delivered` receipt also says how the text reached the agent,
  as the optional `handoff` word (`agent_mail::Handoff`, column `agent_mail.handoff`, `CrewLatest.handoff`,
  `perch send`/`inbox` JSON; absent from an older core): none = it started a turn ("delivered"),
  `queued_in_agent` = it sits in the CLI's own follow-up queue for after the running turn ("queued in
  the agent"), `steered` = it joined the running turn: a `steer` row (`perch steer`, derived from the
  kind), or a message to a busy Claude or Codex (stored on the row).
  The agent's acknowledgement confirms it took the text, not that the follow-up has started; Perch records
  the hand-off from the state it re-read under the lock, so a Pi/OMP turn that ended between that read and
  the extension's own `isIdle()` shows `queued_in_agent` although it started a turn.
- *Messages reach the receiving agent at once.* A CLI with no follow-up queue (Claude, Codex) gets a
  message that arrives during a turn as a steer into the running turn (owner decision 2026-11-08,
  amended), through the paths `perch steer` uses (see "Family strip actions"); `perch steer` itself stays
  the explicit action. `agent_mail::route(facts)` decides, over: the recorded incarnation
  is still its live one; its runtime is alive and its native bridge has reported; nothing is blocked and
  no question or approval is open (that always waits, with the reason); and then
  1. **idle** (lifecycle Idle or Done, the bridge says no turn runs) → the message **starts a turn**, for
     a lead too: an idle lead gets each report at once, whatever its other children are doing (owner,
     2026-11-15; an earlier rule held it until no child worked, so one long child silenced the rest);
  2. **a turn is running** and the CLI has a follow-up queue (`has_followup_queue`: Pi, OMP) → it goes into
     that queue (`QueuedInAgent`);
  3. **a turn is running** and the CLI has none but Perch can steer it (Codex, Claude: `can_steer`) → the
     message **steers** the running turn (`Steered`, receipt "steered");
  4. **a turn is running** and the CLI is neither (anything else) → it waits for idle and the receipt's
     reason says so ("... Perch cannot put a message into a running opencode turn, so it gets this when its
     turn ends");
  5. anything else (state unreadable, lifecycle not provably idle) is not idle and waits.
  In 1 to 3 the input line must also be readable and empty (a person's draft, a dialog or an overlay is
  not empty). Automatic deliveries to the lead have no per-run count limit.
  Otherwise nothing is written and the message stays `queued` with the reason. The loop runs the moment
  something is queued (`mail_notify`), so "at once" is one pass, not a poll. Nothing wakes a sleeping
  session, relaunches an exited one or restarts a process.
- *Per provider.* Pi and OMP: the bridge's `prompt`, which the extension turns into
  `sendUserMessage(text, {deliverAs: "followUp"})` when a turn runs and a plain start when idle
  (`pi-extension.test.mjs` checks both). Codex: `turn/start` through the bridge when idle; when a turn
  runs, `enqueue_steer` (`turn/steer` with the turn the bridge saw), the call `perch steer` makes, with no
  PTY write. Claude: the bridge's prompt plus a paste into a verified empty prompt, idle or not: when a
  turn runs, Claude's prompt queue feeds the text into it at its next step (the behaviour `perch steer`
  uses). Its `UserPromptSubmit` hook confirms it took the text; then, off the delivery loop, its transcript
  is read as for `perch steer` (`crew_actions::wait_absorbed`, up to 25 s) and, if the text is not seen
  joining the turn, the delivered receipt gains that caveat (`note_delivered_mail`). A message that
  steers or queues behind a running turn leaves the running turn's change record alone. Every provider
  goes through one critical section (`dispatch_under_current_lease`, under
  `agent_operation_lock` and the runtime's authority lock, the one every PTY write and lease change takes):
  the PTY has heard no input from any client for 2 s, the receiver's state is re-read (idle, or busy with a
  follow-up queue or a steer, nothing open), its
  input line is empty (Claude: its real PID and empty prompt, `claude::prepare_input`; the others: nothing
  typed, no dialog or overlay, `typed::input_ready`), then claim, enqueue the confirmation with the bridge
  and, for Claude only, paste. Typed into a shell (`terminal` provider) cannot receive messages.
- *Lease contention (owner decision, 2026-11-07).* **Any open chat or terminal view of a session takes and
  keeps its input lease while attached** (seen live: a first version that refused to write while a view
  held it never delivered to a lead someone was watching). So delivery writes **under the holder's current
  lease**: the same client and generation, nothing taken, released, recorded or flipped (no "Take control"
  button appears), checked by a unit test. With no holder the core's own client borrows the lease for the
  one call and gives it back before the lock is released. The extra guard is a quiet window: no input bytes
  from any client reached that PTY in the last 2 s (the core stamps every client write at the one place
  input is prepared; a terminal's own reports count; a session never heard from since the core started is
  *recent*, not quiet, until the core is 2 s old). Any failed check leaves the message `queued` with its
  reason ("someone is typing in its terminal, or did a moment ago") and the next pass, every 2 s while
  mail waits, tries again; nothing loops tightly. **Chat composer drafts live in the browser, not the PTY**,
  so a half-typed chat message is invisible to the core and is not protected: a delivery can open a turn
  while the person is mid-sentence in the composer (their draft stays in the box and sends as the next
  message). **Residual risk:** a keystroke typed into the terminal in the same instant between the checks
  and the paste (the lock covers the 250 ms between paste and Enter, so a later keystroke waits behind it
  but is not read first). Confirmation is only Claude's `UserPromptSubmit` (or the bridge's own answer);
  an unconfirmed write is `unconfirmed` and never repeated.
- *Why a message waits is logged.* A receipt keeps only the latest reason, so the delivery loop also logs
  (`info`, "queued mail is waiting") each change of a receiver's reason. A Pi or OMP extension that last said
  "running" looks again every second until the turn is over, so a missed settle event cannot leave an idle
  prompt reading as working.
- *Duplicates and restarts.* The claim is one atomic `queued` to `delivering` update before any byte or
  bridge call, so a message is attempted at most once. A core that stops with a message `delivering` finds
  it `unconfirmed` at boot and never retries it blindly. Queued messages survive restarts; before any
  attempt the incarnation is checked again, so a message is never handed to a later launch of the session
  it was not addressed to (the receiver restarted: `undelivered`, "addressed to its previous run").
  A delivery failure before the claim leaves the message queued; after it, `unconfirmed`.
- *Cancel.* The sender may cancel its own message while it is `queued` (`perch cancel <id>`): `undelivered`,
  "cancelled by sender". Once `delivering` it cannot be taken back. Receivers that end (identity revoked on
  a confirmed exit, session deleted) turn their queued mail `undelivered`; deleting a lead deletes the
  run's mail with it (its children become ordinary sessions, like their records).
- *Envelope and neutralising.* The prompt always begins with Perch's own header naming the sender (name,
  provider, session, kind); the body follows as a quoted block, every line prefixed, so a leading `/`, `!`
  or `#` can never be a command or a mode switch (the prompt starts with a `────` rule line, never a
  character from the sender). The standing disclaimer sentence under the header was dropped (owner,
  2026-11-15); `parse_envelope` still reads banners written with it. Peer text is data; the guide tells agents the
  same. A message never answers a dialog and never approves anything: delivery refuses while one is open.
- *Notes from children.* When a child's turn ends, it becomes blocked, or its exit is confirmed, Perch
  queues a `note` for its lead: status words, whether it is waiting on a person (Perch's own state), and
  the first 400 characters of its own `perch report`, else the cheap model's summary (`summary by <model>`),
  else of its last message (a finished turn is noted even when the child said and reported nothing:
  "nothing reported"). Each is one line: the child's session name and short id, its status, then what it
  said (`Editor research (0407a72d) · reported: ...`). The summary is kept before the note is queued, so a slow or
  absent model only delays a note, never changes what it can say. A
  newer note from the same child replaces one still queued. Queued notes of a lead go in **one** delivery
  (a roster headed `──── Sub-session reports (HH:MM UTC) ────`, one line per child, with no disclaimer:
  owner, 2026-11-15); messages go one per delivery.
- *Sub-session names.* A spawned or suggested child gets a name: `perch spawn|suggest --name`, else the
  task's first sentence cut to about 40 characters (`sub_sessions::session_name`). It is written as the
  session's auto-title (`cli_title`), so the sidebar, tabs, `perch list` and the notes show it and a
  person's rename (`title_override`) still wins. A suggestion keeps its name until Start.
- *Effort and what started.* `perch spawn|suggest --effort` (and the Start card's Options) set the
  reasoning effort at launch from each harness's own list (`sub_sessions::effort_levels`: Claude Code
  2.1.330 `--effort`, codex-cli 0.166.0 `-c model_reasoning_effort`, Pi 1.5.0 and OMP 19.1.0
  `--thinking`); a level the harness does not take, or a harness with none, is refused, never dropped,
  and only a listed level reaches argv. The request is kept (`sub_sessions.effort`, `suggestions.effort`);
  `perch list` and the family strip show `requested` beside `effective` (the provider's own report;
  unreported fields stay empty).
- *`perch report --outcome|--files`* are kept with the report and shown as the agent's claim.
  *`perch open <path>[:line]|--diff`* is scoped to the agent's Workspace (`server/agent_open.rs`) and
  broadcast as `open.request` (`open.v1`); the native window opens a preview or review tab without
  raising the app (the line is carried, the editor cannot take it yet).
- *The guide* (`perchd/src/guide.rs`) is a core under 120 lines plus `perch guide <topic>`
  (`commands`, `memory`, `mods`, `showing`). `perch mod dom|status|shot|check|do` are answered only by the
  Tauri app's page, not by the native window.
- *No wake cap* (owner decision 2026-11-09). Reports and quiet-child notes keep reaching the lead
  throughout a run, subject to the existing process and input checks. The legacy
  `runLimits.wakes` / `maxLeadWakesPerRun` setting and historical delivery counts no longer gate
  delivery. The wire field is retained for compatibility but no longer emitted, and Settings shows no
  wake-limit control. Notifications already marked `undelivered` remain so; an update never replays them.

**Family strip and notes folder** (`crew.rs` read model, `server/crew.rs`, `packages/web/src/crew.ts`,
slice 6). The read model sends, stops and approves nothing. Since 2026-11-21 the chat draws no strip: sub-sessions
live in the sidebar, nested under their lead with a state dot, as in Terminal mode, and `useNativeChat().family` keeps
the rows for a clone. The actions (next section) stay the core's, with no button in the chat.

- *Protocol.* `crew.get {sessionId}` answered by `crew.state {rows}` (capability `crew.v1`, local
  sessions only; the hub does not relay it), and the optional `SessionSummary.parentSessionId` that the
  sidebar nests by. A session in no run, or a lead with no children, gets no rows.
- *Rows.* A lead sees each child as a `worker`; a child sees its lead as the `manager` and a sibling as a
  `peer` only once they exchanged a message or the sibling is waiting on a person. Rows with the newest
  message come first, the rest in run order. **What a member is doing is four separate records, never one
  status word:** `lifecycle` (Perch's runtime state; unreadable is `unknown`, never idle) with the child's
  `dispatch` record, `needsYou` (a pending approval or question from Perch's own blocked state and
  request, never an agent's claim), the newest message with its delivery `receipt` and reason, and the
  agent's `report` with its source (`report`, or `summary` with the `model` that wrote it; none when there is neither, and the
  child's last message is never shown in their place). The strip's headline counts working, waiting on you
  and reported (a report or a summary).
- *Branch and pull request* (`thread_pr.rs`, capability `crew.pr.v1`; optional `CrewRow.branch` and `pr`). The
  branch is read from the member's Workspace (`.git/HEAD`), local sessions only. The pull request is whatever
  the person's own `gh` login answers for that branch (`gh pr view`, read only, 4 s limit, `https` links only). A
  request reads the cache only (60 s); a miss starts one background lookup per branch and the strip and
  overview ask once more after 5 s. Absent `pr` means unknown or none, never "no PR": no `gh`, no login, no remote, a timeout or
  unreadable output all show nothing. The strip words it as a claim from GitHub, not as Perch verifying the work.
- *Project overview* (`overview.rs` rules, `server/overview.rs`, `project.overview.get` / `project.overview`, capability
  `project.overview.v1`, `packages/web/src/projectOverview.ts`). A Project's threads are the sub-sessions of its
  leads; each comes with the same row the strip shows and sits in one group: Needs you, Working, Ready for
  review, Landing, Idle, State unknown, Resolved. Groups come from Perch's records only: a pending approval,
  the lifecycle, the dispatch record and the PR state `gh` reports. A report only suggests review, and a
  thread whose start, stop or lifecycle is unknown is never Idle or Resolved. Local Projects only. The Project
  home tab shows it (`stock:project-home`, bound by `components/ProjectHomeTab.tsx`; opened by the command
  `project.home`, one tab per Project): the screen only draws the core's groups.
- *Freshness.* The strip asks again when a family member's session updates. Mail receipts change without
  one, so the mail code calls `notify_session_updated` for both ends when a message is queued, cancelled
  or settled. No polling.
- *Sidebar.* A sub-session's row sits under its lead's wherever both are listed together (By project, in
  compact dots its dot follows its lead's and is set in; By status within one section; Quickchat); in another section it is an ordinary row, so Needs you stays
  complete. "In one list" stays purely chronological. No panel, tab or drawer. A lead with sub-sessions is a filled
  row whose chevron folds them (the folded ids are a per-device list, `perch.sidebar.foldedSessions`, and a folded
  lead shows the most urgent state among the hidden ones); each sub-session is a filled row as wide as any
  other, its content set in behind an elbow connector drawn from the lead's icon. Every session row's "…" button
  (hover, focus, or the open row) opens the row menu, where Close is; a saved bot's has Start or Stop and its settings
  instead.
- *Bots in the sidebar.* By project has a Bots group above Projects: each bot's session
  by the bot's name, then its jobs with their Project's name, which are then in no Project's list (`navigation.ts`,
  native `sidebar/navigation.rs`). The native client also keeps the saved bots (`bots.list`, asked on connect and on
  `bots.changed`), so there every bot has a row, Stopped or Unknown when it does not run, and a menu with Start or Stop.
  The group is always drawn there, as its heading and + with no bots and no empty-state text (owner, 2026-12-03); it is drawn
  where the client has the saved list (`navigation.savedBots`), and from the first frame while that core lists them and has not yet
  (`navigation.savedBotsPending`), so the Projects header below it does not move when the list arrives. The web and the phone list the bots that have a session,
  and draw the group only when there are some. A bot's session is in By status and the Needs you count whatever runs in it; the filter for plain terminals does not apply to it. Bots, Projects and Quickchat fold from their
  headers into the per-device list that also keeps folded projects (`perch.sidebar.collapsedProjects`; native `.sidebar.json`).
- *Notes folder.* One per run under the private native directory (`/tmp/perch-native-<uid>/notes/<lead
  session id>/`, 0700), created on first use and removed when the lead is deleted. `perch whoami` and the
  end of `perch guide` give the path; the guide says what it is for. Nothing in it is ever injected into a
  prompt, and an agent reading it treats it as a peer's text. (Project memory, above, is the durable
  counterpart: same pointer, different folder and lifetime.)
- *Open* goes to that child's chat, where typing needs the input lease like any chat. The phone gets the
  same strip because it is part of the same chat view.

**Family strip actions** (`crew_actions.rs` rules, `server/crew_actions.rs`, `/agent/steer`, `/agent/interrupt`,
`crew.act`; slice 7). Each worker row of a lead's strip offers Message (default), Steer, Interrupt and Stop.

- *Who.* A **person** at the lead's chat (desktop or phone) sends `crew.act` (capability `crew.actions.v1`)
  with the chat's input-lease `generation`, exactly as typing in it needs; without the lease the core
  refuses and sends nothing. The **lead** may steer and interrupt its own children with `perch steer` and
  `perch interrupt` (agent token). A child cannot do either to anyone (403), and a lead cannot reach a
  session that is not its child (404). `perch send` never steers (it starts a turn or
  queues behind the running one, per "Messages"), and a person's Message is the only queued text with a
  person as sender.
- *One engine.* `crew_actions::availability(action, actor, facts)` decides, with the reason shown on the
  disabled item and in a refusal, and the core decides again under the locks mail delivery uses
  (`agent_operation_lock`, `dispatch_under_current_lease`) before anything is handed to a provider. The
  rows of `crew.state` carry the person's `actions` with each reason. The strip asks again while its menu
  is open, since what can be sent changes with the child's turn without a session update.
- *Message* (person only): the slice 5 queue with sender `person` (`record_person_mail`): same limits
  except that it does not count toward the run's message limit and spends no wake;
  the banner names the person, still opens with Perch's rule line and leaves the person's words unquoted.
- *Steer* (person or lead): only while a turn runs and never while the child waits on a person's approval
  or answer (a steer cannot answer or approve anything). A `steer` row in `agent_mail` is claimed as it is
  sent (never queued): it gives the receipt and the idempotency key, and counts toward a lead's 50
  messages (a person's does not). Text up to 2,000 characters, control characters refused, never moved to a
  notes file; a lead's steer is quoted under Perch's header like any peer's. Per provider: Codex
  `turn/steer` with `expectedTurnId` (the turn the bridge saw), Pi and OMP `deliverAs: "steer"` through the
  extension, Claude through its own prompt queue: written into a verified empty prompt after 2 s of PTY
  quiet, confirmed by its `UserPromptSubmit` hook and then by its transcript showing the text absorbed
  into the running turn (`queue-operation remove` / `absorbed_mid_turn`, probed 2.1.319); not seen joining
  within 25 s is `not confirmed`.
- *Interrupt*: the chat's Stop path (`queue_cancel`: Claude's Esc into a verified process, Codex
  `turn/interrupt`, Pi/OMP abort), confirmed only when the provider answers **and** reports the turn over.
  A lead's is refused while the child waits on a person and capped per child for the run (3 by default, a
  setting; `agent_interrupts`, never reset; counted when sent, confirmed or not), refused with the limit
  and where to change it.
  A person's may also stop a turn that waits on a prompt (as the chat's Stop does).
- *Stop*: `stop_child` unchanged: confirmed by perchd, otherwise `Stop not confirmed`.
- *Receipts, never retried.* `crew.act.result` carries `queued`, `sent` (the provider has it, answer
  awaited), `confirmed`, `not_confirmed` (it may have taken effect) or `refused` (nothing was done). The
  same request id again returns the first result and sends nothing twice; a restart leaves a `delivering`
  steer `unconfirmed`. A lead reads the same words from `perch steer` and `perch interrupt`. Nothing here
  is ever relaunched or typed into a shell, and a provider with no confirmable mechanism has the action
  disabled with the reason.

**Cheap-model reporter** (`reporter.rs` rules, `server/reporter.rs`, `db/reporter.rs`; slice 8). A child's
finished turn is summarised by a small model so the expensive one never writes a report.

- *When.* Once per turn end of a child (never a lead), from the same transition that queues the lead's note,
  after the transcript has caught up with the hook. No timer and no model call between turns: the live
  "working" line is `transcript.rs`'s and costs nothing.
- *Running notes, not history.* The model is shown the child's **previous summary** (at most 400 characters,
  `session_summaries`) and **only the turn that just ended**: the message that opened it, one line per run of
  tool calls (`transcript.rs`'s run sentence), the files its landed edits changed (`turn_diffs`), any question
  it waits on and the last thing it said, at most 12,000 characters in all, never a tool's output or a file's
  contents. What one summary costs therefore stays flat however long the child runs.
- *Which model.* One setting per harness, each run through that harness's own CLI in one-shot mode under the
  user's login, the prompt on stdin, cwd the child's Workspace, 60 s: `claude -p --model <m> --tools ""
  --no-session-persistence --disable-slash-commands --strict-mcp-config --setting-sources ""` with Perch's own
  system prompt; `codex exec -m <m> -s read-only --ephemeral --ignore-user-config --ignore-rules --disable
  shell_tool …`; `pi --print --mode json --model <m> --thinking off --no-session --no-tools --no-extensions
  --no-skills --no-prompt-templates --no-context-files --no-mcp --offline`; `omp --print --mode json --model <m>
  --thinking off --no-session --no-tools --no-extensions --no-skills --no-rules --no-context-files --no-lsp
  --no-title` (the last two read the answer and the usage from the JSON event stream's final assistant
  message). A child is summarised by its own harness when that harness has a reporter, else by the first that
  has one, in the order Claude, Codex, Pi, OMP. A harness has one when its CLI is installed and its model is
  set: defaults are `haiku` (Claude's alias for the current Haiku) and `gpt-6-luna`; **Pi and OMP have no
  default** (`provider/model`, e.g. an OpenRouter model, empty = none). Settings `reporterEnabled`,
  `reporterClaudeModel`, `reporterCodexModel`, `reporterPiModel`, `reporterOmpModel` (Settings,
  Notifications). Nothing runs for a CLI that is not installed, and a signed-out CLI fails like any failed call. (Probed live, Claude Code 2.1.319: a haiku call
  with these flags is about 540 input tokens; Codex 0.166 gpt-5.6-luna about 1,900 in total, mostly its own
  prompt.)
- *Output.* `{status, text}` with status `done`, `blocked`, `needs_you` or `failed`; the object is found in
  the answer (a code fence or a line of talk is tolerated), a bad status or an empty text is refused, a text
  over 160 characters (one short sentence) is cut and marked. Refused or failed, or a turn with no events to
  summarise: nothing is written and the earlier notes stay.
- *Precedence.* The child's own `perch report` made since the notes were last written (that is, during this
  turn) wins and is stored as the notes without asking a model; else the model's summary; else nothing
  (`sub_sessions::choose_report`). A finished turn wakes no lead: the lead is woken only by a child's
  explicit `perch report` (`server/agent_mail.rs` `note_report`) or by a child going quiet (working with no
  output past its lead's `--quiet-after`, default 10 minutes; one note per stall, re-armed when it speaks
  again: `tell_leads_of_quiet_children`), and reads the summary and the `QUIET` marker with `perch list`.
  The first message asks a child to report when it is done or blocked.
- *Guards.* One call per child at a time (`reporter_in_flight`; a turn that ends meanwhile keeps the earlier
  notes), none for a child that is stopping or stopped, none once the run's agents sent 50 messages, none
  with the setting off, none without a runnable CLI. Never blocks the child. Each call is a `reporter_runs`
  row, counted in the usage popover's spend estimate as "Perch reporter" (`usage::spend::spend_with`; the
  CLIs are run without a saved session, so no agent log holds them). Codex gives one total, counted as input.
- *Not verified:* a summary is the model's reading of a transcript slice, no more than a report is.

**Suggested tasks** (`suggestions.rs` rules, `db/suggestions.rs`, `server/suggestions.rs`, route `/agent/suggest`,
WebSocket `suggestions.get|state|changed` and `suggestion.act|act.result`, capability `suggestions.v1`; slice 9a).
A lead puts tasks in front of the person instead of starting them; nothing starts until a person clicks.

- *Records.* One `suggestions` row per task, grouped by `card_id`; the lead's key names the card, so a retry
  returns it and adds nothing. At most 5 tasks per card and 10 waiting per lead, checked with the insert in one
  transaction. A task is plain text that cannot begin with `/`, `!` or `#`, because Do it here sends it to the
  lead as the person's own message. A sub-session cannot suggest (depth 1, as for spawn); local leads only.
- *`perch spawn` becomes a card* while the setting "Let leads start sub-sessions without asking"
  (`leadsStartWithoutAsking`, default **off**) is off: the same request is stored as a card of one and the verb
  says nothing was started. With it on, `perch spawn` is exactly as before (the person-opened-turn rule).
- *A stopped bot* (`bots::while_stopped`). No view can hold the input of an agent that does not run, so while a bot is
  confirmed stopped its session takes **Dismiss** here, and `inbound.act` on the bot's posts, without the lease. The bot's
  lock is held meanwhile, so a Start waits for the answer or the answer is refused; an unknown state is not stopped.
  Everything that types into the agent or starts one still needs the lease. `inbound.state.stopped` tells the clients.
- *Person's actions* (`suggestion.act`, under the lead chat's input lease, as typing in it): **Start** takes
  `pending` to `starting` once (a second click finds it taken), then runs `sub_sessions::start` with the click
  standing for the person-opened turn: the same depth, limit (4 live), key (`suggestion-<id>`),
  worktree and launch as `perch spawn`, and a refusal puts the task back to `pending` with the core's reason.
  A launch that left a record (`start_unknown`) keeps the card following that sub-session; it is never started
  a second time. **Start all** does the same for every waiting task in order, each refusal named. **Options**
  are Start with an agent, model or worktree chosen. **Do it here** is sent by the chat to the lead as the
  person's message through the composer's path, and only then recorded (`handed`); a task that did not reach
  the lead stays on the card. **Dismiss** answers one task or the card. A Start in flight when the core stops
  is `started` at boot if its sub-session was recorded, else waits again.
- *The card* is read from these rows (a card whose tasks are all answered and whose sub-sessions are not live
  leaves). The chat answers them in its Pending decisions dialog (`DecisionsDialog`, the `stock:terminal-decisions`
  source, with Do it here), opened from the chip on the composer's edge. It is not in the
  provider's transcript. Cards go with their lead when it is deleted.
- *A lead shown as its terminal* has no chat on screen, so `PersistentAgentTerminal` draws
  `nativeChat/TerminalSuggestions.tsx`: nothing when no task waits, else a small count over the terminal that
  opens the same `SuggestionCards` (Start, Start all, Dismiss, Options) and acts under the terminal's input
  lease through the same `suggestion.act`. The count is `waitingCount` in `suggestions.ts`; no domain logic is new.
  A bot's session counts the bot's waiting posts and held messages too, and opens the Pending decisions dialog.
- *In the native window* a lead shown as its terminal carries one chip, "Pending decisions (N)" (`stock:terminal-suggestions`,
  `stock-ui/terminal-suggestions`, one copy per agent terminal on screen, `terminal-suggestions#<tab id>`), right-aligned
  in one reserved row under the terminal at the bottom of its pane while a task waits, and only in the pane of the lead
  whose cards they are. The terminal's grid shrinks once when the chip comes and once when it goes. Pressing it opens
  `stock:terminal-decisions`, a modal screen over the window listing each waiting task with Approve and Cancel, its
  details, and Approve all / Cancel all; Escape returns the keyboard to the terminal. `workspace/suggestions.rs` asks
  `suggestions.get` on the window's connection (again on `suggestions.changed`), keeps the open dialog's props current, and
  puts a click, as `suggestion.act`, on the terminal's own connection, the one holding the input lease (the attach task
  fills in its generation); a terminal without the lease refuses, and the dialog's buttons are disabled with the reason.
  A bot's terminal counts and lists the bot's posts and held messages too (`inbound.get`, again on `inbound.changed`);
  while the bot is stopped its answers go on the window's own connection.
- *`perch suggestions`, `perch start <id|all>`, `perch dismiss <id>`* (routes `/agent/suggestions`, `/agent/answer`).
  The list is read-only. The two answers run with the agent's token, so they are **person-only by proof, not by
  trust**: the core does one only if a client typed that exact line (with or without Claude's and Pi's leading `!`)
  and Enter into the caller's own terminal in the last 2 minutes (`typed_lines.rs`, fed from
  `AgentRuntimeAdapter::prepare_input`, the one place a view's keystrokes and pastes reach the PTY; edits and
  escape sequences are applied or skipped; a line proves one request and is then spent). Perch's own writes, a
  delivered message and everything an agent runs from its shell never pass there, so an agent cannot make the
  proof true. The answer is then the same `act` as a click: same limits, key and launch. Without the proof the
  verb is refused (403) and nothing changes. An id may be shortened to six or more characters naming one waiting
  task. Not a defence against a process that speaks the WebSocket as a viewer: that is as open for the card's own
  buttons today.

**Inbound control** (`agent_mail::{InboundMode, gate}`, `sessions.inbound_mode`, `db/agent_mail.rs`, `server/inbound.rs`,
`inbound.get|state|act|act.result|changed`, capability `inbound.v1`, the chat's Pending decisions dialog, the session row menu; slice
9d). Each session says what it does with messages other sessions send it: **accept** (default), **hold** for its
person's approval, or **refuse**. It is the person's setting, in the session's row menu; held messages wait in the chat's Pending decisions dialog
(Deliver, Discard, Deliver all), counted in its chip.

- *Where it applies.* An agent's `perch send` and `perch steer` to the session. **Never** a person's own text through
  the family strip (any kind), and not Perch's status notes from a child to its lead (Perch's own words, not an
  agent's message), and not `perch interrupt` (no text). `agent_mail::gate(mode, kind, from_person)` is the rule.
- *Hold.* The message is admitted as `held` (a seventh receipt, beside `queued`, `delivering`, `delivered`,
  `unconfirmed`, `undelivered`): the delivery engine never sees it, it counts against the receiver's 32 waiting, and
  the sender's receipt says it waits for the receiving person. The sender may still `perch cancel` it. The person's
  chat shows a card (sender, text, **Deliver**, **Discard**, and all of them at once). Deliver moves it to `queued`
  and it is delivered like any other message, at once (the hand-off rules of "Messages" apply);
  Discard makes it `undelivered: discarded by the person using that session`. Both need the chat's input lease
  (they decide text that would be typed into the session); both are done once, so a second click does nothing.
- *Refuse.* The message gets a row at once, `undelivered`, reason `refused: that session does not accept messages
  from other sessions`, so the sender's `perch send` and `perch inbox` say so. It counts toward the run's 50 like
  any message the agent sent.
- *Steers.* A steer is only worth anything while the turn it corrects runs, so it is never held: under Hold or
  Refuse it is refused with words that say which, and nothing is recorded or sent.
- *Changing the mode* applies it to what already waits in one transaction: Hold holds each agent message still
  `queued`; Refuse turns each one away; Accept changes nothing already held (the person still decides it). A message
  already `delivering` or settled is untouched. Setting the mode a session already has moves nothing. Setting a mode
  is a setting, not a keystroke, so it needs no input lease (the sidebar can do it).
- *Hidden from the receiving agent.* `perch inbox` lists what was sent to a session without any held, refused or
  discarded message: what the person holds back or turned away is not for the agent to read. Nothing is hidden
  from the person or from the sender's own view.
- *Not changed:* the delivery rules ("Messages"), quoting, the envelope, limits, receipts' retry rules.

**Searching a Project's sessions** (`session_search.rs` rules, `server/session_search.rs`, route `/agent/search`,
`perch search <text> [--limit N]`; owner decision 2026-11-10). Any agent of a Project, a sub-session included,
may search the other sessions of that Project: literal, case-insensitive, 3 to 200 characters, newest message
first, 1 to 10 matches (default 5), a 240-character snippet each. Only user and assistant words are read, from
the conversation each session's native bridge holds, never a tool's output or a file's contents and never
another Project's. Sessions on another computer or whose chat is not connected are counted as `unreadable`,
not silently skipped. The caller's own session is not searched. A hit is another session's claim, labelled
so, and never an instruction. Unlike `perch read` this is not limited to the caller's own sub-sessions.

**Reading a sub-session** (`child_read.rs` rules, `sub_sessions::read`, route `/agent/read`, `perch read <session>
[--turns N]`; slice 9c). A lead reads a bounded tail of its own child's conversation, on demand, with no model call:
the last N turns (default 2, at most 5) from the snapshot the child's native bridge holds, through the same
`transcript::project` the chat and the reporter use. Per turn: what opened it (a delivered message reads as who
sent it), one sentence per run of tool calls, the files its landed edits changed with their line counts, the
last thing the agent said, and a pending question or "still running". **Never** a tool's output or a file's
contents; at most 8,000 characters in all, dropping the oldest turn first (the newest is kept, and a single turn is
cut with a marker). Only a lead may ask, and only about a session it started (`parent_session_id` matches);
another session or a non-existent one is `not one of your sub-sessions`, a sub-session asking is refused, and a
child whose bridge Perch cannot reach (not connected, or after a core restart) says so instead of guessing. It
changes nothing and is not counted against any limit. The text is the child's own account of its work: the CLI
says so and that it is not checked.

**Reading browser pages** (`browser_agent.rs` rules, `browser_agent_page.js` page script, `server/browser_agent.rs`
registry and route `/agent/browser`, `perch browser tabs|snapshot|text|shot`; capability `browser.agent.v1`;
[DECISIONS](DECISIONS.md) 2026-11-30). A native window reports its live pages (`browser.pages`, whole on every
change and again each time its checked consent link opens, over that link only); the core names each page by a short
id derived from its key and lists and targets only the calling agent's Workspace. A command goes to one connection
(`browser.command`: the view on screen, else the latest focused), is answered through a oneshot channel
(`browser.result`), and after 10 s is `unconfirmed` and never resent. The window runs the page script in the
isolated content world `perch-agent`, which the page can neither see nor call. A window that says
`browser.own-scripts.v1` (the native one) runs only the page script it ships: the core sends it the verb and the
script's JSON call (`args.call`), never code, and it refuses `bad_request` a call that does not fit the verb; a page the
person opened that has no live view answers `page_not_shown` and no view is made for it (an agent's own page has one from
the start, see below). The script never reads cookies, storage or secret fields' values, and
the core drops them again. A `snapshot` or `text` shows about 20,000 characters and is cut and marked past that, never
refused for its size (`console` and `network` print all that was kept, up to 256 KiB): `complete: false`, what was left out by kind and the next command. A cut `snapshot` shows the focused control, an
open dialog, the controls and headings, then the rest while there is room; `--find` keeps matches with their row, and
`--full` writes the whole to `~/.perch/browser-reads/` (this user only, 24 h). Links are
redacted, and everything is wrapped in the shared untrusted envelope (`untrusted.rs`, which computer use reuses).
Reading a page needs the person's grant for its origin (below); a picture or PDF that would show a frame the page
cannot read (another origin) is refused with `needs_consent`, since no grant of the page's origin covers it. A picture that would show a typed card,
one-time-code or shown password field answers `secret_field`. Each command is broadcast to
viewers as `browser.activity`.

**One answer shape for browser and computer use** (`agent_answer.rs`, pure, beside `untrusted.rs`, with no word of pages
or apps in it; [DECISIONS](DECISIONS.md) 2026-12-02). A failure has `code`, one sentence, `sent` (`no`, `yes`, `unknown`:
whether anything that can change the page or app was delivered), `retry` (`safe` only for `no`, else `look_first`),
`next` (one command, always a read, made only of ids Perch checked) and, when the page has something to say, `shows`
inside the envelope. An action told what to expect answers `expect`: `met`, `already_true` or `not_met`. The module also
picks what a cut read of any tree shows. `mayHaveStarted` stays in the JSON for older callers.

**Waits** (`perch browser wait --text|--gone|--ref|--url|--load`, and `--expect…` on every action). The core looks
through the window's `text` read, every 250 ms and after 5 s every second, for 10 s by default and 120 s at most, with a
read's grant for the site, the run and its Stops checked at every look; a page on a site without a grant is looked at
again and nothing of it is told. Text is searched in what `text` shows; the page answers with the words around each
match and the core looks again in the redacted words, so a wait cannot guess a secret one letter at a time. An action's
condition is checked just before it too (`already_true`), and the action is not sent when that cannot be told; one that
navigates counts only once the page moved, and what held before counts only in another document. The action is sent once whatever comes of the wait, and a Stop or a lost window during it answers `sent: yes`.

**A page's console, requests and PDF** (`browser_agent/capture.rs` rules with `capture.js` and `console_hook.js`,
native `browser/capture.rs`, `perch browser console|network|pdf`; capability `browser.capture.v1`, riding
`browser.command` and sent only to a window whose `browser.pages` names that capability). Every native page runs the core's recorder from document start in `perch-agent`, and a local page a console hook
in its own world that hands bounded, rate-limited text to the recorder as DOM events; no native handler is
reachable from the page. The rings (500 entries and 64 KiB each, main frame only) live in the page and go with
its document. A wrapper around wry's navigation delegate adds the main document's HTTP status and its failed loads;
WebKit gives no method or status for a page's own requests, so on a local page the hook also wraps the page's own `fetch` and
`XMLHttpRequest` and posts only method, address, status and time (never a header, body or cookie; `fetch` returns the
page's own promise's outcome and the same errors, which the probe checks against an unwrapped frame's), and the recorder
lists those rows, which are what the page's script says it did, in place of Resource Timing's for the same calls;
`network --failed` keeps a request with an error or a status of 400 and over. Answers are checked, redacted (console text included),
capped at 256 KiB and refused rather than cut, and labelled like reads. The hook reads nothing of a logged object (a
read may run the page's getters or a Proxy's traps) and counts what its rate drops. A PDF loses its link annotations
(PDFKit), whose addresses no read may show unredacted; like a picture it is refused when it would show another site's
frame or a typed secret field (both count them again once WebKit made it, and answer `page_changed` on a change), and is made only of a page on screen or one an agent opened. Safari's Web Inspector attaches
only when the person turns on Settings > General > Browser (`browserWebInspector`, macOS 13.3 and later).

**Frames, styles, popups and downloads of a local page** (`browser_agent_page.js`, `browser_agent/local.rs`; capability
`browser.local.v1` for `style`; `perch browser style <ref>`). The page script reads a frame whose document it can
reach and whose origin is the page's own (`contentDocument`, depth 3): its rows say whose they are (`frame`), `snapshot`
and `text` list them, boxes are in the page's viewport, and a click, key or drag finds its element through the frames and
goes to the page as real input at top-level coordinates; the core drops any row said to be from another origin than the
page's. A frame of another origin (the same site on another port too) is a closed box: a script has no way
into it. Reaching one is native work not done yet: `evaluateJavaScript:inFrame:inContentWorld:` with the `WKFrameInfo` the
navigation delegate is given for each frame, the page script in every frame, refs and grants per frame. `style` returns the
fixed list Design mode keeps, and a secret field's layout only (the core checks it again). A popup of a page an agent opened
(`window.open`, `target=_blank`) is a tab of the agent's own kind in its opener's store: the window reports it with its
`opener`, the core adds it to the run's pages (so it counts towards `OPEN_MAX`, `--page` reaches it, and the action's
effects name its id; the newest beyond the limit are closed again at the run's next action and the effects say so), and a download's file name, as the page's server gave it, goes in the effects inside the envelope.

**Agents acting on pages, and consent** (`agent_consent.rs` grant rules and card table, `server/agent_consent.rs`
viewers, answers and the sweep, `server/browser_agent.rs` actions; `perch browser open|goto|back|forward|reload|
click|drag|fill|type|press|select|check|uncheck|hover|scroll|focus|upload|viewport|wait`; capability `agent.consent.v1`, shared
with computer use; [DECISIONS](DECISIONS.md) 2026-11-30). Every verb but `tabs` and `wait --shown` needs a grant held by the
agent's run (one incarnation): every loopback page of the Workspace, or one origin; `upload` needs that grant and asks
every time too, naming the file and the origin, and the file goes only to that origin. Without a grant the core holds
a card for the run and target and sends it to every connection that watches consent (the signed app's window, below); the
first answer wins and closes it everywhere, an unanswered card ends after 2 minutes (`not_answered`), and with no
window to ask the verb answers `no_window_to_ask` at once. A waiting card counts as the session being blocked in the
sidebar's By status view. Grants end when the run's token is revoked (a 2 s sweep of the identity table) and at once
on the agent bar's Stop (`agent.consent.revoke`, for every run that may use that page, whichever the bar names). The
core checks the run's token, its Stops and its grants again right before each send (ahead of the sweep), so an action
that waited for the person's quiet or for a card, an upload's included, is never sent after a Stop, and an approval
given before a Stop never counts after it; `open` checks them again after its card. A window that pressed Stop
runs no command of those sessions still on its way (`stopped`) until `browser.stopped` for them arrives: the core
tells it to every window that acts, on the link the commands come on, under the lock each send's last check
holds, so every command sent before the Stop comes first and none is sent after it (grants come on the same link as
the core's events, in no order with the commands).
An answer after a card's time is up grants nothing.
The card and the bar are host-owned: the native client draws them itself and neither ever takes focus. Only the card's
own buttons answer a card; Stop is also the person's own key, `agent.consent.stop` (`run_key`, no default key), which
a mod's `run`, its screens' results and its notifications' actions cannot reach (`run_command` refuses every
`agent.consent.*`) ([DECISIONS](DECISIONS.md) 2026-12-01). Nor does a mod load an address in the person's own pages
on its own, since an agent can write a user mod: its `run` of `browser.open` with an address, `browser.addressKey`
or `browser.choose` is refused outside the person's own click or key that mod is handling, as browsers' user
activation (the stock toolbar acts on those). ponytail: typing in the address field (`browser.addressChange`) comes
as the text input's change, which carries no gesture yet; it only sets the draft that Enter loads. An agent's `open` counts every page it opened
until the person closes it, whether or not a window has made it yet. Actions go only to a window that says it `acts` (`browser.pages`); an
older window only reads, and an action for its page answers `window_too_old`. Before acting the core asks the page
`where` it is and refuses `expected_url_mismatch` (`--expect-url`) or `origin_changed` with `sent: no`;
`goto`, `back` and `forward` need a grant for the destination too (for `back` and `forward`, the entry in the
window's own history, which `where` tells the core only; `no_history` when there is none, and the page must still be
where it was asked about), and an agent's address is one every parser reads alike (no user name,
backslash or escaped host, and an international host in its `xn--` form; its origin is written as WebKit's parser
writes it, without a default port; the page script also checks it goes to the origin consent was asked for). A ref names an
element the run was shown in that document, by any read (`stale_ref`, `navigated`), and the action sends along the role
and name it was last shown with: the page compares them in the step that acts, and an element that reads something else
does nothing and answers `stale_ref` with what it reads now and the one element that reads as it did. Only a window that
says `browser.checks.v1` is sent an action on a ref or a wait that reads the page (`window_too_old`). A failure the window reports
after it was handed the script says `sent: unknown`. The window refuses an action within 2 s of the person's own input to that page
(`person_is_using_page`) and the core retries for up to 5 s. Actions, navigations included, run in `perch-agent`, which
checks the address and origin in the same step. A window that says `browser.input.v1` (`browser/input.rs`) sends a plain click, a
double or modifier (Shift, Alt) click, a drag between two refs and a key as the `NSEvent`s of a person's hand to the page's
own `WKWebView` (never to the window or the app): the page script plans them in the page's CSS pixels (`plan`), the
window checks and sends them, and the answer says `synthetic: false`. That works in a window never shown, and the pointer
and the person's keyboard never move (`tests/browser_webkit.rs`); a page view parked outside the window needs WebKit's
first-responder switch on, which it has, and a shown page has it on after an action until the person's own mouse or key input goes to that page (a field the page focuses later never takes the keyboard). A double click sends its second click only after the page was asked again, once it had handled the first, whether the same plain element is still under the point; else `moved` and nothing more is sent.
A file chooser or a camera/microphone prompt that an agent's click raises is denied on every page, unless the person used the page just before. Everything that would open native UI over the person's screen is never sent that
way but as the DOM's own events with `synthetic: true` (a page that checks `isTrusted` may ignore them): a right click or
Control- or Meta-click (a context menu or new window), hover, an HTML5 drag-and-drop (it starts WebKit's drag session), a
click or key at a `select`, a colour/date/time field, a field with a `datalist`, a file field or a link that opens elsewhere,
and keys with Control or Meta (the pasteboard and shortcuts). The page script refuses a click on an element another one
covers (`covered`, naming what covers it, in the envelope; nothing is sent). `select` on a custom list opens it, finds the option
by its text and chooses it, or answers `no_option` with the options and the list closed again, or says it is still open (the window awaits the script's promise
with `callAsyncJavaScript`). `upload` takes up to 10 files (10 MiB together): the card names every file, one answer covers that
upload, and the page gets them as one `FileList`. A dialog (`alert`, `confirm`, `prompt`) is answered by the window's UI delegate
(`unseen.rs`) as the action's `--dialog` says (dismissed by default) only while that action settles (its settle window, 1.5 s) and while the
person has not used the page since; a later dialog is dismissed, never another action's answer, and is listed in the effects of the next action ("after an earlier action had settled"); the window counts them and the core reports the new ones in the effects, the page's text clipped and
redacted inside the envelope. A dialog the person's own input raises goes where it went before. Only a window with
`browser.input.v1` is sent what needs it (`window_too_old`), and the CLI asks the core (`tabs --json` says `input`) before sending a click flag, drag, dialog answer or several files, so an older core is refused, never turned into a plain click; a plain click, a key and one file need nothing new. Nothing calls `focus()`, since WebKit then hands the page the window's keyboard
(measured): `focus` and Tab move an agent focus kept in `perch-agent` with the events a real move fires, and `type` and
`press` without a ref go to it; on a page that is not local, a secret field the agent's focus is on hears no key but
Tab (`secret_field`). If a page's own script focuses something, at once or later, WebKit gives it the keyboard;
a page an agent acted on keeps it only when the person gave it the keyboard since it last went without (a press in it,
picking it, Enter in its bar; a scroll is use and gives nothing). Otherwise the key monitor hands a key meant for it to
the window before AppKit delivers it, and the window takes the keyboard back on its next page event or frame.
`type` and `select` check the field again before each write. `type` stops, saying `navigated` and `sent: unknown`, if a key it typed sent the page elsewhere. After an action the
core waits at most 1 s, its snapshot included, for the page to settle and reports what changed (address, title, a download the window counted,
new console errors, changed snapshot lines). `open` adds a browser tab through the shared tabs, split beside the
agent's session when that is on screen, in the agents' WebKit data store, which holds none of the person's logins; only
windows that act are told its address (one that reports later is told then), so with none `open` answers `no_window`. A run keeps at most 4 such pages and a
further `open` reuses the least recently used; `close` ends one the run opened (the window that holds it agrees first, and refuses while the person uses it), and no other. `upload` reads the file through FileService inside the agent's
Workspace (at most 5 MiB), and its card names the file's path there. Agent pages are never written to the window's
saved state, so a client that restores it does not open them with the person's logins. On a page that is not local,
every picture or PDF waits on a card for that site before anything is pictured ([DECISIONS](DECISIONS.md) 2026-12-01):
no page script can tell reliably whether a page has a closed shadow root, which can hide another site's frame or a
secret field from the counts above. An Allow covers that site's pictures and PDFs for the rest of the run (grant
`pictures`, which reaches no page by itself); a picture of a page that moved to another site meanwhile, or for a run
that ended or was stopped meanwhile, is given nothing. Local pages are pictured as before. What changed after an action is filtered by the run's grants at that moment.

**An agent's page nobody looks at** (native `Browsers::background`, `browser/unseen.rs`, `keep_agent_pages`; capability
`browser.background.v1` in `browser.pages`; [DECISIONS](DECISIONS.md) 2026-12-02). A page an agent opened is a normal tab
in the strip with the agent's mark, and the window makes its view as the tab arrives, whether or not anything is drawn:
`open` answers once the page is `live` in `browser.pages` and says whether it is on screen. It never takes the keyboard,
the front tab or the app's activation (wry activates the app for each view it makes; that is held back for these, and a
parked page's scripts cannot take the window's keyboard: WebKit's own switch). The Allow is checked again just before the
tab is added and before the window makes the view, so a Stop while `open` waits opens nothing; one that comes before the
page is live takes the tab out again and answers `stopped`, `sent: unknown`, as for any command that was already sent
when the Stop came. A run opens one page at a time, so opens at once keep to the cap. `close` asks every window that has
the page whether the person uses it there; a window that does not answer in time (it hangs, or went) does not keep it. When
its tab leaves every strip the page ends, so nothing runs that the person cannot find. A page the person opened still
gets its view when it is first shown. Off screen, the view is parked past the window's edge and not hidden, with WebKit's
occlusion check off for it, because WebKit slows a hidden page's timers to about one a second and stops its animation
frames. Parked, it runs at full speed while the window is on the screen, even fully covered; with the window hidden or
minimised no animation frame runs and timers are slower, which `perch guide browser` says. Pictures
and PDFs of it pass the same checks as any page's. A file panel, the microphone or the camera opens for it only within 2 s
of the person's own input there. `open --fresh` gives the page a non-persistent store of its own (its key says so:
`blank:agent-fresh-<hex>`), and its address travels as `fresh` without a `url`, so an older core opens nothing; other agents' pages share the Agent profile. ponytail: the cap is per run, and the pages of a
run that ended stay live until somebody closes them; end them with the run if their memory is ever felt. Each costs about
20 MB for a simple page, and 25 MB once for WebKit's helpers.

**Local pages for a whole Project** (capability `agent.consent.project.v1` in `agent.consent.watch`). A card for local pages
names the run's Project, and a window that offers it has a third answer, "Allow local pages in this Project until Perch
quits" (`allow_project`); an older window is told of no Project and its `allow_project` is ignored. The card says that
local means every port on this Mac. The answer is kept in memory twice, by the core (`Consents`: a run of that Project,
sub-sessions too, is given the local pages grant as it first needs it, `enter`) and by the window that answered, which
gives the sessions it lists in that Project the same grant (`admit`) and so checks every command as for any other Allow. A
card that only another window shows is answered there, and a page that only another window has asks once more there: no
window acts on an answer it did not see the person give, whatever the core says (as for every Allow). It never covers
an upload, another site, a site's pictures or another Project. It ends when the window that gave it goes or loses its
link, on Stop for any run of the Project or for all (also with none left), and by "Ask again" in Settings > General > Browser (`agent.consent.revoke` with
`projectId`), with every grant it gave. Computer use asks through the same table and cards; this answer is for local pages
only, and an app's "for this Project" answer would be another `Allowed` there, not a second store.

**Who may answer a card** (`peer_signature.rs`, `server/agent_consent.rs`; [DECISIONS](DECISIONS.md) 2026-12-01). Only
this exact build of the signed Perch app, over the consent socket: `consent.sock` in the core's daemon directory
beside `core.json` (the directory 0700, the socket 0600). The WebSocket carries no consent message at all, so the web
UI, the Tauri app, remote cores, the phone and relay connections answer nothing (the phone's path is its own phase).
When the core accepts a connection on the socket it reads the audit token of the process that connected
(`LOCAL_PEERTOKEN`) and asks the system whether that process image meets the designated requirement of the app bundle
the core runs from, signed by the core's own signer (its leaf certificate; an ad hoc core has none, so only the cdhash
binds) and pinned to the cdhash of that bundle's main executable, all read once when the core starts; otherwise it
closes the connection. Nothing missing loosens the requirement: a read that fails passes nobody until the core
restarts. The token names the process as it connected, so handing the socket to another
process or exec-ing another program later carries no pass over, and a binary signed again with the same identity and
identifier has another cdhash. The bundled `perch` CLI and `perch-core` have identifiers of their own, the clone app's
main executable is its launcher (so its window answers nothing), and a development build has no bundle. A viewer is a
socket connection that sent `agent.consent.watch`; only a viewer answers or stops, in the order it sent them. A window
opens its socket connection once its WebSocket hears that the core takes consent; a card needed in that moment is
refused `no_window_to_ask`. When the link closes while the WebSocket stays, the window drops its cards and grants
(commands it holds since a Stop stay held) and opens it again after a second, waiting twice as long each time the
core closed it at once (at most a minute). A build installed while the core runs answers once the core restarts from it,
which both install scripts do. It never removes a socket another core still listens on,
removes its own when it stops, and logs a refused connection at most once a minute. A release build ignores every test-mode variable (`PERCH_NATIVE_TEST`), so the signed app
cannot be started hidden and scripted; measurement builds opt in with the `test-mode` feature. The card's buttons
ignore clicks for a second after it appears, moves or was covered where the pointer is (a menu over it), counted
from when its window last became the active one, and the click that brings Perch to the front (AppKit's first mouse)
answers nothing, as browsers' permission prompts do.

The window checks its side too (`client::listener_is_core`, `workspace/browser_consent.rs`), since `core.json`,
`~/.perch` and the app bundle belong to the user and an agent can point the window at a core of its own. Before it
watches, it reads the listener's audit token: it must be the process `core.json` names, running the bundle's own
`perch-core` signed by the window's signer with the cdhash the window found at launch. Everything of agents' browser
channel rides that link, never its WebSocket: it takes cards, grants, agents' commands, Stop's marker, the pages
agents open and what they did only from it, and sends its pages and answers only over it, so a process relaying the
WebSocket port can neither send commands nor hide them (`agent_consent::link` on the core's side, which keeps the
link's window as the registry's). It keeps the grants the person
gave in it by Allow (per run and site, as the card's target says; an upload's is one upload) until the core no
longer lists one it listed, the card closes otherwise, Stop, or the link goes, and refuses `no_window_grant` any
action, any read or picture of a site that is not local, and any upload without one; a page an agent opens loads only
on one for its site. Its own disconnect clears them, with its cards and grants, before the next connection says
anything (that may be another core), and so does a new connection's `server.info`; while the link is down an Allow
records nothing and nothing acts, not even a read of a local page. When a window refuses `no_window_grant`, the core
forgets the run's grants for that page (`no_window_grant_destination`: for where a navigation goes, the goto's
address or the history entry), so the agent's next try asks the person again on a card. A card about a page shows
only in the window holding it, so the Allow is given where the page is; the same question about a page elsewhere
joins it and shows it in every window, and so does that window's link closing (it may come back under another name).
Back or Forward to a blank history entry needs no site's Allow. Each window that acts answers an agent's
`open` (`browser.agent.open` carries a request id): it makes only a page of the agent form
(`{workspace}\n\0browser\nblank:agent-<hex>`, so never one of the person's own in their logged-in store), at an
address the person allowed that run in it, and otherwise says why; when no window will, nothing opens and the run's
grant for the site is forgotten. It takes no picture or PDF of a page, local or not, that shows another site's frame
or a secret field (`needs_consent`, `secret_field`), as the core refuses them. A read is pinned to the site the window shows (`at`), so a page that moved on before the window saw it is
not read. It sets an action's site, its
destination and whether a secret field may take keys (local pages only) from the page it shows, and checks where
Back and Forward go in WebKit's history. Stop clears these grants before the core hears it. While the link to a
checked core is down, the agent bar says Stop can't reach the core and nothing acts on the window's pages. So a core
that isn't the real one can raise cards, and can't act on a page without the person's click. What this stops: an
agent that has the token and can run ordinary commands. What it cannot stop: one that rebuilds or re-signs Perch itself and
installs it (agents may reinstall the app), or one that clicks the card through macOS Accessibility. After
notarization a per-launch secret in the login Keychain goes on top as defence in depth; it rests on the same
requirement.

**Browser notes** (`browser_notes.rs` model and packet text, `db/browser_notes.rs`, `server/browser_notes.rs`; native
`browser/design.rs` picker and `workspace/browser_notes.rs`; stock screen `browser-notes`; capabilities
`browser.notes.v1` and `context.bridge.browser.v1`; [Context Bridge](CONTEXT-BRIDGE.md#browser-notes)). Design mode
is the native window's: while it picks, its key monitor (`browser/keys.rs`) takes every mouse event over the page and the
picking keys before AppKit dispatches them, so the page gets none. It asks the page script in `perch-agent` for the
element at a point, the next control and a picked element's details. It draws the highlight as its own view over the
page and takes the element's picture with WebKit's snapshot. These requests are named `design\n…` and answered in the
window, never to the core. The window saves each pick at once (`browser.notes.save`). The core checks and cleans the
element, keeps the picture, adds source hints and redraws the strokes onto a flattened copy when the person edits the
note. Notes are sent only as Context Bridge's `browser` source (one page's notes, read by the core, so a screen cannot
change them after preview), or read by agents with `perch browser notes` once shared. A send marks them sent; an
edit after it does not stay sent.

**Sender cards** (`agent_mail::parse_envelope`, `native_ui/transcript.rs`, web `SenderCard.tsx`; slice 9b). A
message Perch delivered reaches the receiver as a banner in an ordinary user row (see "Messages"). When the
core projects the transcript it reads that row back: a user row whose text is exactly a banner this module
wrote (header, standing sentence, a closing hint naming the same session, the closing rule, every body line
quoted) gets `sender` on its `message` block, and the chat draws a card (title "Message from codex “title”",
time, the text, a link that opens the sending session, the file a long body went to) instead of the row's
text. Anything that is not exactly that, including an assistant row quoting one, stays plain text. The same
holds for the person's text through the family strip ("You, from the family strip") and a lead's roster of
status notes. It is done in Rust once for all four providers because it reads the snapshot's user rows, which
every bridge produces; nothing about a provider's own transcript format is parsed. Find and the prompt rail
use the card's title; the banner is still what the agent was shown.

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
