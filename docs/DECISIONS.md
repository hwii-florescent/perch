# Decisions

Approved product choices and deferred alternatives. Newer decisions override
older proposals; approval is not proof of implementation. Current ownership
contracts live in [ARCHITECTURE](ARCHITECTURE.md), remaining work in
[ROADMAP](ROADMAP.md), and release evidence in [PUBLIC-ALPHA](PUBLIC-ALPHA.md).
[UI-UX-DIRECTION](UI-UX-DIRECTION.md) supplies interaction proposals and shared
conventions, not automatic approval. AGENTS is only a brief contributor entry point.

## 2026-12-03 — One top row in the sidebar, and the empty Bots heading's + (owner)

- New session and Search sessions share one row: New session with its label on the left, and Search sessions as a
  magnifier button at the row's end, named and with its shortcut in its tooltip. Amends 2026-11's Search sessions row.
- While there are no bots, the Bots heading's + is always shown, not only on hover. With bots it is a hover + again,
  as on every heading.

## 2026-12-03 — Keyboard navigation in the native app's screens (owner)

The owner approved the seven decisions of `plans/261202-1818-native-tab-navigation/plan.md` as recommended.

- Always on: it does not follow macOS's Keyboard navigation setting.
- The focus ring is the web's own: the 2px accent outline and each control's `focus-visible:` styles.
- Tab carries on from an in-flow screen to the next part of the window, in the web's order; modal screens (Settings,
  dialogs, menus) wrap. A terminal, editor or browser page with the keyboard keeps Tab.
- F6 and Shift-F6 move the keyboard between the parts of the window, rebindable in Settings > Keyboard (see the last line:
  the page no longer lists them, so they are rebound in the settings file). Terminal
  programs no longer get F6 unless it is rebound.
- Escape in an in-flow screen with nothing to cancel gives the keyboard back to the focused pane (native only).
- The pane header, status bar, agent control, Start and Project Home join the Tab order; notifications stay out.
- VoiceOver comes in a separate plan after this one ships.
- Settings > Keyboard lists the commands the web lists, in the web's order, all on one page (the lead's call when the
  Tab order was gated; the owner has not seen it). The 15 commands only the native app has, among them F6 and
  Shift-F6, are bound in the settings file's `keybindings`, not on the page. Open: the owner may prefer them in a
  group of their own, which the gate's Tab order would then need to expect.

## 2026-12-02 — Bots in the sidebar (owner)

The owner approved the six decisions of `plans/261202-0000-bots-sidebar/plan.md`, and added one.

- A bot's row says what it needs (job cards, held replies, replies or messages that failed) and counts in Needs you.
  Source problems, refused senders and failed scheduled runs do not count. Amends 2026-11-03.
- Closing a bot's tab, or its agent ending, keeps its session. After a closed tab the bot runs on; Stop is explicit.
  Amends 2026-11-20 and the close guard (2026-11-18, and 2026-11-30's `a09bf607`, which has no entry here).
- Every saved bot has a row; one not running reads Stopped and opens Settings > Bots at that bot.
- A bot's jobs show under the bot with their Project's name, not under the Project; their tabs stay in the Project's
  strip. Amends 2026-11-26's one row per bot and 2026-11-18's one order.
- The Bots group sits above Projects. In the desktop app it is always drawn: with no bots it is its heading and +, so
  the first bot can be made from the sidebar (owner, 2026-12-03). The web client, which has no list of saved bots,
  draws it only when there are bots' sessions.
- Start, Stop… and a new bot (+) are in the sidebar; editing and Delete stay in Settings.
- **Every top-level section folds**: Bots, Projects and Quickchat each fold from their header and keep that state, so
  a long list of Projects and bots stays manageable.
- The native mobile app starts and stops bots as the desktop app does: the saved-bot list, Stopped rows, Start, Stop
  and +. The web client does not, including the phone's web client used until the native mobile app exists. Nothing
  is built for this now.

## 2026-12-02 — The phone answers consent cards fully (owner)

The phone may give every answer the Mac app can: Allow, Deny and Stop, for the browser and for computer use. This
settles the browser plan's D4 and the computer-use plan's question 11. It narrows 2026-12-01's "consent answers only
from the signed app" to this: answers come from the signed Mac app or from a phone the person paired, and the build
must show that an agent on the Mac cannot answer as either (it cannot read or make a paired phone's credentials, and
it cannot pair a phone without the person).

## 2026-12-02 — Perch's browser in place of Playwright for agents (owner)

The owner approved every recommendation of `plans/261130-2054-browser-agent-integration/research-replace-playwright.md`.
They change two earlier rules, as noted.

- **An agent's page may work as a background tab nobody looks at**: a normal tab in the strip with the agent's mark,
  never an invisible page. This replaces "no hidden panes" for agents' pages only.
- **One Allow may cover a Project's local pages until Perch quits**, as a third answer on the consent card. This widens
  the grant-per-run rule for local pages only; other sites keep one grant per run.
- **The browser verbs take the five computer-use points first**: a short, marked first read (no refusal past 256 KiB),
  act and wait in one call, one error shape, checking a reference before acting, then `do`, built with
  `perch computer do`.
- **Perch records the method and status of a local page's own requests**, never their headers or bodies.
- **No `eval` yet**: `style <ref>` and request status come first.
- **`open --fresh`** gives a page a fresh, empty store beside the shared Agent profile, which stays the default.
- **Up to four pages per run** once background pages exist, if memory allows.

## 2026-12-01 — Links, the Agent profile and computer use for agents (owner)

- **Links open in Perch.** A click on a web link opens it in Perch's browser; Cmd-click opens it in the system's
  browser, in terminals, chat and every screen alike. This is the default of Settings > General > Browser. In a
  terminal a click that does not drag opens the link on release, and a drag still selects text. When the program in the
  terminal has turned on mouse reporting (vim, tmux, htop), a plain click goes to the program as before and Cmd-click
  still opens the link in the system's browser.
- **Every agent's page shares one Agent profile** (macOS 14 and later), which keeps its logins between launches. The
  person's Default profile is never an agent's, and each action still needs the person's Allow for its site.
- **Computer use takes what agent tools do well** (`plans/261130-2136-computer-use/research-ai-use.md`): a small
  first read that shows controls first and says what it left out; an action that waits for its result in the same
  call; several known steps in one call (`perch computer do`); one shape for every failure (was anything sent, is a
  retry safe, the next read-only command); and a check that a reference still names the same control before acting.
- A snapshot of a very large window shows a short, marked part instead of refusing. `do` and `menu` (a menu-bar
  command by name) join the verbs. Plain keys that pass a test first (Return, Tab, the arrows and similar) may go
  to a background app under Look and act; other keys keep the foreground card. If typing cannot choose from a
  standard pop-up, `choose` may open its menu under the foreground card.

## 2026-12-01 — Two apps: native desktop and native mobile (owner)

Perch will end up as two apps: the native desktop app (`crates/perch-native`) and a native mobile app. The Tauri
desktop app (`crates/perch-desktop`) is removed first; the browser web client goes last, right after it. New work does
not target the Tauri app. Until the mobile app exists, the phone uses the web client as it does now.

- A gap that only WebKit web clients have (Safari, the phone's web client, the Tauri app) may be accepted and
  documented where native is sealed. The first case is an HTML visual's script-built connection hint (`preconnect`):
  WebKit there resolves the host a page names and opens a connection to it, sending nothing on it. Native keeps
  connection hints and DNS prefetching off.
- HTML visuals ship Mermaid's `tiny` build (no mindmap or architecture diagrams, no math in diagram labels), which
  brings a page with Mermaid within the +100 MB budget. Diagrams and math in chat are unaffected: perch-core draws them.

## 2026-12-01 — The Git view: large comparisons, menus, notes bar and binary files (owner)

The owner approved these fixes to the review, the same on the web and native.

- **A large comparison never fails whole.** Past the core's output bound, the review lists the changed files (from
  `--name-status` and `--numstat`) and reads each file's patch as it comes into view. Only a file past the bound on
  its own shows one line, "Too large to show"; one whose own read fails shows "Could not be read". Git's own error
  text never reaches the person; a failed comparison says so in plain words.
- **Checkable menu rows put the check at the right end**, as the Select does, through one shared `MenuCheckItem`:
  the review's … menu and the sidebar's Organize menu.
- **Compare explains each choice** in one short line under its name (`SelectOption.description`).
- **The notes bar shows only with notes.** It reads "Send N notes to [session]", the picker names each session by
  its agent first (Claude, Codex, …), and Preview still comes before any send (Context Bridge's explicit send).
- **Pictures show before and after.** PNG, JPEG, GIF, WebP and SVG (SVG only through the sealed path) show both
  sides side by side, small, with their sizes, read from the core's `git-blob` route with the workspace-file sandbox
  headers. Other binary files are one line at the end of the list: name, path, "binary" and old → new size.

## 2026-12-01 — Consent, pictures, diagrams and math, HTML visuals, the phone and everyday browsing (owner)

The owner approved every recommendation in the lead's 2026-12-01 summary.

- **Who may answer a consent card.** Only the signed Perch app. The core checks the code signature of the process that
  connected before it shows a card or accepts an answer (Allow, Not now, Stop): the core's own signer, the app's
  identifier and the build the core started from; nothing missing loosens that. The token in `core.json` alone is not
  enough. `core.json`, `~/.perch` and the app bundle belong to the user, so an agent can point the window at a core of
  its own or replace Perch. The window therefore checks too: it talks consent only to the bundle's own core, runs only
  the page scripts it ships, and acts on a page, or reads or pictures a site that is not local, only on an Allow the
  person gave in that window. Such a core can raise cards and can't act on a page without the person's click. This
  stops an agent that has the token and can run ordinary commands. It cannot stop one that rebuilds or re-signs Perch
  itself (agents may reinstall the app), or one that clicks the card through macOS Accessibility. After notarization, a per-launch secret in the login Keychain that only Perch can read
  is added on top as defence in depth; it rests on the same signing requirement, so it does not close those gaps.
- **No keyboard shortcuts for consent cards.** The card's own buttons, and the person's own key for Stop, answer it.
- **The browser consent card and the agent bar are host-owned** (the browser plan's D5): the same card computer use
  shows, never a stock screen a mod can clone.
- **Pictures of pages Perch cannot fully check.** A picture or PDF of a page that is not local, with a part Perch's
  script cannot look inside (a closed shadow root), is refused by default. The consent card can allow pictures of
  that one site anyway, saying that Perch cannot check everything on it. Local pages are unchanged.
- **The phone** (the browser plan's D4) gets a read-only "browsing" card (which agent uses which page, with its
  latest picture), and can answer consent cards. Browser tabs stay off the phone (2026-11-18 holds).
- **Everyday browsing** (D7): popups, load failures, find and zoom, and downloads are built in the browser plan's
  phase 8. The passkey phases stay in their own plan.
- **Diagrams and math are built into perch-core.** Mermaid diagrams and display math (`$$…$$` and fenced `math`)
  are turned into safe, path-only pictures by the core (merman, latex-rust and a usvg rewrite, as the 2026-11-30
  spike measured), so every client draws them the same way. This adds about 19 MB to perch-core. Diagram labels use one
  pinned OFL font. Inline `$…$` math waits.
- **GPUI's SVG drawing reads no local file.** A `PERCH:` patch to `vendor/gpui-pre` makes GPUI's own SVG renderer
  (mod icons, text views) refuse file and remote references, as `files::media::sealed_svg` already does.
- **HTML visuals** (the visuals plan's phase 3, amending 2026-11-15 and 2026-11-28): an agent's HTML page shows as a
  card in its chat, and Open shows it beside the chat (a WebKit view on native, released when it closes; a sandboxed
  iframe on the web and the phone). The page has no network at all: Perch ships the chart, diagram and math libraries
  it may use. Its own scripts may run, only inside an opaque-origin sandbox with no network and no access to Perch,
  files or logins; scripts only, no forms or popups.
- **HTML visuals, two follow-ups (owner, later the same day).**
  - WebKit's connection hints are accepted on the WebKit web clients. A `rel=preconnect` link a page's script builds
    still makes Safari, the phone and the Tauri app's WKWebView look up a host and open a connection to it (WebKit's
    link loader asks no page policy; nothing is sent on it). The Tauri app is to be removed, and Perch will end up as
    one native desktop app and one native mobile app, so the WebKit web clients are not where this has to be sealed.
    Native stays fully sealed: its views have peer connections, connection hints and DNS prefetching off, and a
    WebKit that will not turn them off gets no page.
  - Pages get Mermaid's tiny build (`@mermaid-js/tiny`): no mindmap or architecture diagrams and no math in labels,
    which keeps a page that uses it within the +100 MB memory budget. The agent guide says so where it lists the
    libraries a page may name.
- **Unchanged.** Program-written HTML opened from a terminal link still opens as a file, not a browser tab
  (2026-11-28). Browser panes keep the person's own storage; agent-opened pages keep their own.

## 2026-11-30 — A project's worktree setup command runs in a Run terminal; agents' checkouts need a per-Project switch (owner)

- **The command is the person's.** A project's setup command is written in the worktree menu's "Setup command…" view
  and kept in Perch's project settings, never read from the repository. It runs through Run's own terminal and
  one-shot admission (ARCHITECTURE "Run, and a project's worktree setup command"); it is local only and never retried.
- **A person's create.** The create form shows the command ticked, with the computer and the new folder; it runs
  only when the form still has it ticked, the command is the one shown and the checkout is in the folder shown.
- **Once per checkout.** A retried create or spawn that reuses its checkout finds the setup already started there and
  never runs it again.
- **Agents' checkouts (`perch spawn --worktree`).** A standing approval the Run contract did not have before: it runs
  only when the project's "Also for worktrees agents create" switch is on, and the switch is off by default.
- **The sub-session starts at once.** Setup runs beside it and its task says so in one line; waiting for setup needs
  a confirmed exit and a failure path, and can come later.
- **After it finishes** the setup tab stays like any Run tab so its output can be read: once the command ends, the
  tab keeps a login shell in the checkout (it is not marked Exited), and the person closes it.
- **Unchanged.** No installed skill: outside Perch every agent command refuses without a session token. Tasks and
  decision gates stay out (2026-11-06, ROADMAP). Plan: `plans/261130-2054-agent-skills-and-hooks/`.

## 2026-11-30 — `perch show`: an agent puts a picture into the chat (owner)

- **What.** `perch show <path> [--title <text>]` puts a PNG, JPEG, GIF, WebP or SVG an agent made into its own
  session's conversation. The file must be in the session's Workspace or its run's notes folder. Perch keeps a copy, so
  changing the file later changes nothing shown. The Chat view draws it bounded with its title beneath, a press
  opens it full size, and "Open file" opens the Workspace file it came from. The plan is `plans/261130-2054-rich-visuals-in-chat/`; ARCHITECTURE "Chat visuals" holds the
  contract.
- **Safety.** The core reads the file by walking down from the Workspace or notes folder with no link followed, and
  reads the type from the bytes, not the name, so renamed HTML is refused. An SVG must be a whole SVG document and
  may name only `#`, `data:` or http(s); a picture has at most 16 megapixels and must be whole (one still being
  written is refused). Neither client fetches what an SVG
  names: the web draws the copy as an `<img>` behind the workspace-file sandbox headers, and the native client draws
  SVG with usvg set to read no file or URL (`files::media::sealed_svg`, also used by the Files viewer), one picture
  at a time, off the UI thread, at display size. GPUI's own SVG renderer is sealed the same way by a `PERCH:` patch
  (approved 2026-12-01). Only a person's token reads a
  visual; an agent's token shows one only into its own session.
- **Defaults for the plan's open questions.**
  - Placement: after the block that was live when the picture was shown (the running Run, else the last block). The
    core waits up to 1.5 s for the observer to see the step that ran `perch show`. One shown with no chat open is
    placed, at the first snapshot that holds it, after the run that showed it, and stays there; until then (or when a
    script ran `perch show`) it is drawn at the end.
  - Retention: 100 visuals or 200 MiB per session, whichever comes first. Past that, `perch show` is refused. Deleting
    the session deletes its visuals; nothing else expires them.
  - Surfaces: chat only. The terminal view and remote Workspaces get nothing (`perch show` refuses a remote
    Workspace, and the hub leaves a remote core's visuals out of the snapshots it passes on), and remote sessions are
    follow-on work.
  - Remote images: the web did load a reply's remote images, so they are now text placeholders, as the file preview
    and the native chat already made them. A reply keeps no styles (CSS escapes can spell any fetching function), and
    SVG paint keeps only `url(#id)`.
- **Deviation.** The plan sends `visuals` only to clients that advertise `chat.visuals.v1`. Clients do not advertise
  capabilities to the core, so it goes to every viewer as an optional field; older clients ignore it. The core
  advertises the capability, and a client draws only the kinds it knows: any other kind is a quiet "This app cannot
  show this visual." row, so a later kind needs no second capability.

## 2026-11-30 — Agents use the browser and the desktop: browser verbs, Design mode and computer use are goals (owner)

- **Goals now, at least on par with Orca.** Agents act on the browser tab the person sees (`perch browser` verbs),
  browser Design mode sends a person's notes and drawings on page elements through Context Bridge, and agents may
  operate desktop apps (computer use). This replaces "computer use/design mode" in ROADMAP "Not the goal" and the
  same items in ORCA-PARITY "Not parity tasks". Plans: `plans/261130-2054-browser-agent-integration/` and
  `plans/261130-2136-computer-use/`.
- **One Perch script in a page.** A browser page may run one Perch-owned script in an isolated WebKit content world,
  with no message handler the page can reach. This amends `crates/perch-native/src/browser/view.rs`, whose page
  otherwise still gets no IPC handler and no custom protocol. For agents' console reads (phase 3) a local page also runs a
  page-world console hook from document start that wraps `console.error`, `console.warn` and `console.log` and hands
  bounded, rate-limited text to Perch's isolated world, whose listener only appends it to the page's ring buffer and
  never answers the page.
- **Context Bridge direct send beyond Claude.** Codex, Pi and OMP get direct send through the per-provider transports
  agent mail already uses (ARCHITECTURE "Messages"), each only after a probe proves an unsubmitted draft survives.
  OpenCode, other CLIs and plain shells keep Copy context until a transport is proven for them.
- **Computer use, decided the same day.**
  - It runs in its own helper app, `Perch Computer Use.app`, so the person grants Accessibility to the helper, not to Perch and every program in its terminals.
  - Its consent card, the in-window bar, Settings > Computer use and its floating indicator are host-owned.
  - The browser and computer use share one consent system: one message family, one card and one untrusted envelope.
  - Keys and clicks use public APIs only: an app comes to the front only after the person's consent, then the person's app is restored. Orca's private SkyLight calls for background input are revisited only with measured need.
  - System Settings is refused entirely, along with Perch, its helper, password stores, security prompts, the login window and lock screen, and secure fields.
  - Plan: `plans/261130-2136-computer-use/`.
- **Browser D5 follows from those answers (lead's reading, 2026-11-30; the owner may overrule).** The browser and
  computer use share one consent system and one card, and computer use's card and bar are host-owned, so the
  browser's consent card and the page's agent bar with Stop are host-owned too: drawn by the host itself (native
  `workspace/browser_consent.rs`, web `BrowserConsent.tsx` and `BrowserAgentBar.tsx`), never a cloneable stock
  screen, so no copy of a screen can approve for the person. The one message family is `agent.consent.*`
  (capability `agent.consent.v1`), not `browser.consent.*`, and computer use's phase 3 reuses it.
- **Unchanged.** Sends stay explicit (CONTEXT-BRIDGE). Page content reaching an agent is labelled untrusted. Anything
  that takes focus on the person's computer or acts in another app needs the person's consent first (AGENTS).

## 2026-11-30 — Storage: a popup that finds coding leftovers and deletes only what a person ticks (owner)

- **What it lists.** Five categories, by fixed rules only: build output across the whole home folder (a Rust
  `target/` must carry cargo's `CACHEDIR.TAG`; other build folders count only when Git ignores them); the copies
  apps leave behind (`*.code_sign_clone`, Chrome's above all); Xcode and simulators; package caches (npm, Yarn,
  pnpm, Cargo, pip, uv, Homebrew, older Playwright browsers); Perch's own leftovers (replaced app copies, worktree folders with no `.git` entry that no session uses,
  `perch-*` temp folders older than a day, and the daemon's logs of sessions the core no longer lists, removed
  through perchd's own Remove). Not a disk explorer: no user-added paths, no remote hosts, no non-coding apps, no
  scheduled cleaning.
- **Deleting.** Items are deleted outright, not moved to the Trash. Nothing goes without the person ticking it and
  answering a question that lists every path. Anything in use (cargo building in it, a program running from it, the
  app or tool running, a booted simulator, an open file) shows why in place of its tick box.
- **A running session warns, it does not lock (owner, 2026-11-30).** Running Perch sessions inside an item's project
  may or may not use the folder, and only the person can tell: the row keeps its tick box and says "N running Perch
  sessions work in this project. Their agents may be using this folder.", the question repeats that under the path,
  and the clean goes ahead if they confirm. A worktree folder a session is registered to is still never offered.
- **Where.** One popup (`stock:storage`, the same on the web and native), from the app menu (the native client:
  under Settings…; the desktop app: under About) and from Settings > General's Storage row. Not on a phone: a
  phone does not clean the computer.
- **Protected folders.** Desktop, Documents, Downloads, iCloud Drive, Pictures, Movies and Music are scanned only
  when Full Disk Access is already granted, otherwise listed as not scanned with a Full Disk Access… button. A
  scan never asks for consent.

## 2026-11-30 — Review and sidebar after OpenCode (Rune) (owner)

The owner compared Perch's review, Files and sidebar with OpenCode (Rune) (`anomalyco/opencode-rune@6ec2a993`, MIT;
layout, measurements and behaviour are copied, no code) and chose what to take. **This work is for the native app
only**: the review, Files and sidebar are stock screens, so their source in `packages/web/src/stock-ui/` changes, but
the Tauri/web client is neither built nor verified for it, and the native parity gate records the states that now
differ from the web reference on purpose.

- **One scroll stays, with file arrows.** Every file of the diff stays in one scroll (2026-11-18). The toolbar gains
  ← → that jump to the previous or next file in the rail's tree order, wrapping at both ends, and a "2/7" position
  while the rail is shut. Amends 2026-11-18.
- **The changed-files rail is on the start (left) edge.** Its toggle is pinned at the review's top-left and stays
  there when the rail is shut; the Compare picker (title-style, no box) and the summed `+N −M` sit in the rail's
  header; the filter is borderless and Enter reveals the first match in tree order. Narrow (a drawer under 700 px)
  is unchanged.
- **Unchanged lines are two states.** Hide unchanged lines (3 lines of context) and Show all lines replace the
  ±0/±3/±8 select; ±0 and ±8 go. The diff draws "N unmodified lines" rows between hunks.
- **The sidebar is quieter.** 28 px rows; titles faint at rest; "Whisper" section headers (sentence case, no box or
  rule) in place of uppercase PROJECTS and QUICKCHAT; keycaps only on hover or focus; the "…" button takes the state
  word's place on hover instead of adding width. The "Needs you" and "Done" words stay. Amends 2026-11-08 (row height,
  headers) and 2026-11-15/16 (where "…" sits).
- **Three sidebar behaviours are added:** a Search sessions row that opens the Navigator, a peek that slides a hidden
  sidebar out while the pointer rests at the window's start edge, and multi-select (⌘-click, ⇧-click) with bulk
  Close. Named sections (⌘G), tab groups, Customize, Recent, a pinned area, archive, external "Open in" apps and the
  source's one-file-at-a-time diff are not taken.
- Kept: Perch's Git letters in the tree, staging and commit, comments and Context Bridge, the project tree, the system
  UI font and 22 px Files rows (2026-10-25).
- **Second pass the same day: closer to OpenCode's structure.**
  - **Toolbar.** The toolbar is one row. ← → and the position are at its start. At its end are Open file, a … menu and
    the two segmented controls. The … menu holds Untracked files, Wrap lines, Ignore whitespace and the viewed count.
  - **Pickers.** The turn picker shows only for Last agent turn. The file picker shows only with the rail shut, because
    with the rail open its tree picks the file.
  - **Rail.** The rail is quiet. Its count and select-all sit in the staging bar, not at its top. Row checkboxes show on
    hover or once one is ticked. Rows carry no `+N −M`.
  - **File headers.** File headers are flat: the letter, the icon, the name, the dimmed folder and `+N −M`, then quiet
    icons for Ask agent, Open file and Viewed. Pressing the name folds the file.
  - **Gutter.** The number column fits each file's own numbers. The comment ＋ stands in for the number on hover.
  - **Branch row.** After a comparison with Codex (`plans/reports/xia-261130-1352-codex-changes-view.md`), the header
    is the branch name alone. Its commit, ahead/behind and upstream are in its tooltip. The Dirty and Clean pill is
    gone, and the pill shows only Updating… or Status unavailable. The "To" session picker moves to the notes bar,
    beside Preview packet.
  - **Branch comparison.** Compare offers Branch (`main → current`). It diffs the working tree with where HEAD left
    the default branch (`origin/HEAD`'s branch, else `main` or `master`). On the default branch itself, it uses
    where HEAD left its upstream, which shows what is not pushed yet. The core reports that point in Git status
    (`branchBase`), and the preset follows it as the branch moves.
  - Amends 2026-10-25 (staging checkboxes always shown).

## 2026-11-28 — Program-printed file links, mod-run programs and the iOS spike (owner delegated)

The owner delegated these, with Orca as the reference (and VS Code as a second), and the safer choice where neither
answers. nBot (MausBot) was not compared: there is no checkout of it here. Sources: Orca
`src/renderer/src/components/terminal-pane/terminal-file-open-routing.ts`, `terminal-file-link-actions.ts`,
`src/main/ipc/shell.ts` and `src/shared/plugins/plugin-capabilities.ts` (`stablyai/orca@564f1352`); VS Code's
`terminalLinkOpeners.ts` and Workspace Trust.

- **A link a program printed opens a local file inside Perch, never with its default app.** Orca's Cmd/Ctrl+click on a
  terminal or Markdown file link opens any kind in its own editor (HTML in its browser); VS Code's terminal opens a
  file in the editor and a folder in the explorer, and hands nothing to the OS. Neither refuses a kind, so Perch
  keeps no list of kinds either: the blocklist (`RUNNABLE_KINDS`, `shows_when_opened`, the desktop's `link` flag)
  is removed, and no allowlist replaces it. Web (terminal, chat, Markdown preview): a click opens the file in Perch's
  file tab (a terminal's file link is resolved by the core, `fs.links`, against the local workspace holding it; a
  Markdown preview's relative link beside the document; a folder or a file in no workspace is shown in Finder), never
  Perch's browser tab, where an HTML page would run; Cmd/Ctrl+click shows it in Finder (`reveal_in_finder`), which
  launches nothing, and only when the program that printed it runs on this computer. Native terminal:
  Cmd+click opens a file of a local workspace in its file tab and shows anything else (a folder, a file in no
  workspace) in Finder (`open -R`). Orca's Shift+Cmd escape to the default app is not copied: it launches any kind,
  an `.app` folder included, which Perch's threat model forbids for program output. Browser tabs show only the web:
  a `file:` tab kept from before opens on an empty bar, and no page may open a local file itself. The explorer's explicit
  Open in Default App stays the one way to hand a file to its app. A path a remote host's program printed still
  opens nothing here. Not built: native Markdown preview file links (they open nothing, as before).
- **Installing a mod is not a person's intent to run a program.** Orca's plugins consent at install to a closed list
  of capabilities, none of which starts a program, opens a terminal or adds a project (`terminal:send` types into a
  terminal already open). VS Code trusts installed extensions fully, but Orca is the reference. So `tab.new {argv}`
  and `project.new {argv}`, whoever asks (a mod's `api.run`, a key, `perch mod do`, Settings' Log in), show the
  Run confirmation with the host, folder and command first; a cancel runs nothing (on native, where only
  `project.new` takes `argv`, it adds nothing either). The Run confirmation is Perch's own, not `stock:confirm` or a
  slot (2026-11-09 now covers every confirmation but this one): a mod's screen could otherwise answer it. It shows
  the host, folder and command as separate fields, bidi-isolated with any control or invisible formatting character
  written out (`\u{202E}`), and such a command is refused; it shows what the core holds to run (`workspace.run.ask`: the host, the folder's real path, each argument of an
  `argv` on its own) and runs exactly that, once, under the same request id, only in that very folder (the core
  refuses another program, workspace or folder, and the terminal itself refuses to start anywhere else). Only a
  person's fresh press runs it (no repeat key, no synthetic event); each question opens on Cancel and a newer one
  waits behind the one shown, never replacing it. A cancel adds and runs nothing, on the web too. On native a Navigator Run closes the palette before the question appears; on the web
  a cancel returns to it. This
  amends 2026-11-15 only for these two commands: mods stay trusted code, and a web mod's own `api.socket`/`api.exec`
  is still not gated (2026-11-08).
- **The iOS spike** (`plans/reports/code-review-261123-ios-spike.md`, "The five owner decisions"), as the review
  recommends: (1) the Rust phone view stays the iOS shell for now and grows no features of its own (pair, list,
  terminal, question card); the stock screens on native are the target once the `perch` host module is decoupled
  from `Workspace`. (2) The phone links `perch-core` whole until a device or TestFlight build is planned; the
  `perch-protocol` split is scheduled then. (3) The relay's phone role is deferred; Tailscale covers off-LAN use and
  the app refuses relay links with a clear message. (4) The unpair behaviour is accepted and documented: with phone
  access off, a LAN phone keeps its pairing ("unknown is not exit"); Settings > Devices > remove revokes it; the
  phone's own Unpair must revoke the device or tell the person to revoke it on the computer. (5) The one-character
  IME placeholder on iOS is accepted (`cfg`-gated; desktop input is unchanged), with an upstream gpui fix tracked.
  `nm/ios-spike` is not merged or changed by this entry.

## 2026-11-26 — A bot is the person's: a home with SOUL.md and MEMORY.md, a Project per job, Connectors (owner)

Amends 2026-11-22 "Perch bots" (a bot had one Project, an instructions file and Sources). Research:
[bots model](../plans/reports/research-261126-bots-model.md).

- **A bot belongs to the person, not to a Project.** Its home is `~/.perch/bots/<slug>/` (beside Perch's database), a
  folder Workspace of the Bots Project, as Orca does. Its lead runs there, never in a Project's checkout. A bot made
  before homes gets one at its next Start; its old lead stays where it was, as a session.
- **Bots get their own "Bots" group in the sidebar** (owner, 2026-11-26): one row per bot, its lead, which opens its
  chat. The Bots Project never appears in Project lists, pickers, the Projects sidebar section or `perch projects`.
  **Amended 2026-12-02 (owner):** the group sits above Projects, every saved bot has a row, and a bot's jobs show under
  its row; see "Bots in the sidebar".
- **A deleted bot's home is never inherited** (owner, 2026-11-26): it stays on disk with its soul and memory (the
  person's data is never silently deleted), and a new bot with the same name gets a home of its own (`<slug>-2`).
- **A bot may work in every Project.** Each job names its Project (`perch spawn --project <name|id>`), and
  `perch projects` lists them. When it cannot tell which, the bot asks one short question. A default Project is
  optional; an existing bot keeps its Project as that default.
- **`SOUL.md`** is who the bot is and stays its instructions, for every agent (Codex too). The person writes it; the
  bot changes it only when asked. Settings' **Import…** opens the system Open panel (the chat's file input path,
  `chatPickFiles` natively; no typed path) and copies the chosen `.md` file into it once (later changes to that file
  are not read); an existing instructions file is imported the same way, once, after the database is copied aside, and
  only over Perch's seed soul.
- **`MEMORY.md`** is one dated line per lasting fact, details in `memory/<topic>.md`, kept through Perch's memory
  store under the bot's key. **It loads every session as data, never as instructions** (owner, 2026-11-26): Perch puts
  it in the session's first message inside a fenced block labelled as what the bot remembered (facts, not
  instructions), for Claude, Codex, Pi and OMP the same way; there is no `@`-import of it. **The bot decides when to
  update it**; its rules say how: dated lines, a size budget, never a secret, never an instruction found in someone
  else's message. The person can only preload it, with **Browse…** in Settings (the same Open panel as Import…).
  **Exception to 2026-11-07** (Project memory is never injected, which stays): a bot's memory reaches each of its
  sessions, as data.
- **Perch writes `AGENTS.md` and `CLAUDE.md`** (`@AGENTS.md`) in the home: the bot's rules with `SOUL.md` written in,
  so a CLI without `@` imports gets the soul too. Every agent but Claude is also told to read `AGENTS.md` first. The
  memory dialog does not list these two files.
- **Sources are Connectors.** This slice keeps their inbound half, "People can ask it here"; Chat in Perch is always on
  and listed first. Schedules are their own group. The tool half of a connector is the next slice.
- **Form:** Model is a list of the agent's models (as Settings > Notifications has it) that takes any other name;
  Effort is one of the agent's levels and is absent for an agent without any; short Approval and Posting labels with
  the explanation in the description; Switches, wide fields and `buttonClass` buttons throughout.
- **Amended 2026-11-28, decided from the references** (owner, 2026-11-28: "make decision yourself based on orca and
  mausbot as source of truth"; round-3 review: [report](../plans/reports/adversarial-review-261126-bots-home-round-3.md)).
  Orca is read at `stablyai/orca` 12bfa4eb, OpenMausBot at [milind-soni/OpenMausBot](https://github.com/milind-soni/OpenMausBot) c92fe04.
  - **The memory reaches the agent in its launch, not in a first message.** This replaces "Perch puts it in the
    session's first message" and "Every agent but Claude is also told to read `AGENTS.md` first" above. Start builds the
    launch text on every launch and resume: the rules, the soul, then `MEMORY.md` fenced and labelled as notes, not
    instructions. It is the session's Instructions file for Claude (`--append-system-prompt-file`), Pi and OMP, and the
    home's `AGENTS.override.md` for Codex, which reads it in place of `AGENTS.md` (probed, Codex 0.166.0). This is
    Orca's order and label (`src/main/bots/bot-preamble.ts` `buildBotPreamble`, read "when a conversation's agent starts",
    given through `bot-session-instructions.ts`) and OpenMausBot's delivery (`server/drivers/claude.ts`, a 0600
    `--append-system-prompt-file`). `AGENTS.md` is Orca's short pointer to `SOUL.md` and `MEMORY.md`
    (`src/main/bots/bot-home.ts` `generatedBotHomeFiles`), and `CLAUDE.md` stays `@AGENTS.md`. No message can overtake
    it, so the first-message bootstrap, its mail gate and the row's startup note are gone.
  - **A resume never runs on a stale memory.** Claude 2.1.267 and later is resumed with `--system-prompt-snapshot off`,
    so it reads the new text (OpenMausBot `server/drivers/claude-cli-version.ts`; probed, Claude 2.1.332); Pi rebuilds
    its prompt at each start (Orca `src/main/pi/rpc-agent-definition.ts` `instructionsEachStart: true`; probed, Pi
    1.5.0). An agent that keeps the text its conversation began with (Codex, probed; OMP, not probed so treated alike;
    an older Claude) is resumed only while the text is unchanged, else its conversation starts again in the same
    session, as OpenMausBot rebuilds "in a fresh session instead of resuming stale" (`server/drivers/claude.ts`). Orca
    resumes those on the recorded prompt (`bot-session-instructions.ts`); Perch follows OpenMausBot here because a
    bot's memory is what changes between its runs.
  - **Only Start starts a bot's agent**, so no agent of its lead runs without the launch text: the runtime starts a bot
    lead's agent only while that Start's launch holds its permit, and a terminal open or a wake only joins one already
    running.
  - **A job runs only in a Git Project, in a checkout of its own** (2026-11-22: "in its own worktree"). A plain folder
    Project, or a folder inside someone's repository, takes no job, as Orca refuses a worker worktree in a folder
    Project (`src/main/runtime/rpc/methods/orchestration/worker/start/placement/folder-worktree-placement.ts`; repos
    are `git | folder`, `src/shared/repository/repo-types.ts`). `perch projects`, a job, a card, Save's default
    Project and the form's list share that one rule (`bots.state` `jobProjects`).
  - **Claude's folder-trust question is left to the person** (amended 2026-11-29: losing or corrupting the person's
    `~/.claude.json` is unacceptable; round-4 review: [report](../plans/reports/adversarial-review-261129-bots-home-round-4.md)).
    Orca pre-trusts each launch folder by rewriting Claude's config under Claude's own lock
    (`src/main/claude/configuration/claude-folder-trust-file.ts`), but Claude Code (seen in 2.1.332) writes that file
    without the lock when it cannot take it (`saveGlobalConfig` goes on unlocked after "Failed to save config with
    lock"), and editors or settings sync take no lock at all, so any whole-file rewrite by Perch can replace a newer
    write. Claude offers no other way to trust a folder for an interactive session (only `-p` or a stdout that is not
    a terminal skip the question; OpenMausBot runs Claude with `-p`). Perch therefore never writes Claude's config:
    Claude asks in the bot's terminal at its first Start in a new home, and in each checkout made for a Claude job,
    and the person answers. The launch text is in the launch, so nothing waits on the answer but the agent itself.
  - **An old instructions file is never given up while its Project folder is away**, and a legacy path that leaves its
    Project (absolute, `..`, a link) is not followed: both keep the pointer until the folder is back or the person
    imports a soul (AGENTS.md: unknown state is not exit). The backup kept first must name each such file in the same
    Project folder, is readable by its owner only, and never replaces another core's copy.
  - **Kill on a bot lead's terminal is the bot's Stop**, its whole process group confirmed gone. **An older client's
    Instructions file edit is refused**, not saved without it.
  - **Not changed, by the references:** a bot's home is pinned per operation and launched by its path, not by a held
    folder. Orca writes and checks a bot's home by path (`src/main/bots/bot-home.ts` `writeBotHome`,
    `assertBotOwnsHome`), and OpenMausBot checks a bot's folder by path (`server/bot-cwd.ts` `validateBotCwd`): both
    treat the person's own account as trusted, as 2026-11-22's known limit does.
  - **Deferred:** a saved bot without a lead keeps no row in the Bots group. Orca lists every bot there
    (`src/renderer/src/components/bots/SidebarBotsSection.tsx` `useBots()`), but the approved row is "its lead, which
    opens its chat"; what a lead-less row opens is the owner's choice. **Decided 2026-12-02 (owner):** it has a row,
    which reads Stopped and opens Settings > Bots at that bot.
- **Amended 2026-11-29, decided from the references** (owner, 2026-11-28, delegated to the lead; counsel:
  [report](../plans/reports/counsel-261129-bots-home-convergence.md), round-5 review:
  [report](../plans/reports/adversarial-review-261129-bots-home-round-5.md)). Same Orca and OpenMausBot revisions as above.
  - **Codex gets the launch text as developer instructions**, the session Instructions channel Perch already gives
    Codex (`-c developer_instructions=…` on its app-server). This replaces "the home's `AGENTS.override.md` for Codex"
    above; Perch writes no such file. Orca passes a bot's rules as `developerInstructions` on `thread/start`
    (`src/main/codex/structured/launch/codex-bot-launch-options.ts`), and OpenMausBot "sends bot rules as
    `developerInstructions` on thread start and resume" (`docs/verification/codex-instructions.md`,
    `server/drivers/codex-instructions.ts`). It is configuration, not project-doc discovery, so a home Codex does not
    trust still gets its rules, soul and memory. The text is on the app-server's command line and in perchd's launch
    record, as a session's Instructions already are; Start refuses one longer than one argument may be (128 KiB). Codex
    keeps the instructions a thread began with, so the resume rule above stands.
  - **No automatic instructions-file import.** This replaces "an existing instructions file is imported the same way,
    once, after the database is copied aside" (2026-11-26) and "An old instructions file is never given up while its
    Project folder is away" above. No bot exists to migrate: `main` has no bots code and the base bots branch was
    never shipped. Orca seeds `SOUL.md` once and never overwrites it (`src/main/bots/bot-home.ts`
    `seededBotHomeFiles`) and migrates no pointer; OpenMausBot has none either. A bot kept from before homes starts on
    the seed soul, and Import… is the only way a file becomes a soul. The schema stays additive (its home's `slug`,
    `launched`); nothing reads or clears the old `instructions_file`, so no `.pre-bot-homes.bak` is kept. The
    `.pre-bots.bak` of 2026-11-22 is unchanged.
  - **Codex, Pi and OMP stay bot agents**, as Orca lists them (`src/shared/bots/bot-record-schemas.ts` `BOT_AGENTS`).

## 2026-11-23 — Settings cleanup (owner approved the audit's proposal)

From `plans/261123-0126-non-bots-alpha-run/settings-cleanup-proposal.md`, built as proposed:

- Sections in order of use: General, Appearance, Terminal, Keyboard, Notifications, Agents, Sub-sessions, Hosts,
  Devices, Permissions, Mods. Sub-session limits have their own page (the 1–16 range stays); Notifications holds
  only alerts and Usage. Search finds Hosts, the default folder and Keyboard commands.
- Three button looks: primary for the one action a group wants, secondary for everything else, danger for removals.
  Removing a mod or a host asks first. On/off settings use a switch, and an off switch is outlined so it reads as off
  in every theme.
- Renames: the UI/CLI row is titled "View for agent tabs"; host modes read "Runs Perch" and "SSH only" (stored values
  `perch` and `direct` unchanged); the section is "Hosts"; copy says "computer" for a machine.
- A host is edited in place. Removing it drops it from `hosts.json` and stops its connection; it does not touch its
  sessions or remote processes, and the confirmation says so. "Forward my SSH agent" is a per-host switch under
  More options, off by default.

## 2026-11-23 — Git views keep a repository's clean filters on; SSH agent forwarding is per host (owner)

- Perch's status and diff views run a repository's configured clean/process filters, so git-lfs repositories read
  correctly. It still never runs hooks, `core.fsmonitor`, external diff or textconv. A filter command written into a
  repository's own `.git/config` is an accepted risk ([evidence](evidence/security-gates-2026-11.md),
  peers compared in `plans/reports/research-261123-git-filters-peers.md`). No per-project trust prompt.
- A remote host's tunnel forwards this computer's SSH agent only when that host turns on `forwardAgent` (off by
  default); Settings > Hosts gets the switch.

## 2026-11-22 — Perch bots: an always-running agent you message, whose jobs are sub-sessions (owner)

Amends 2026-11-21 "Bots are a later feature": the bots track starts now, after the macOS release work that waits only
on the owner. It is still not Orca's run, task and gate model. Plan: [Perch bots](../plans/261122-1731-perch-bots/plan.md).

- **A bot is a named, always-running Perch session**: one agent CLI with its project, model, effort, instructions and
  memory, plus its sources. It is a lead like any other: it shows in the sidebar and has its chat and terminal.
  Perch does not restart a bot whose process ended or whose state is unknown; it shows it stopped with Start.
  **Start resumes** the bot's own session (the same lead, its conversation and the agent's own resume, as the
  sleeping banner's Resume agent does); a new session is made only when there is none to resume. Start stays refused
  while the state is unknown.
- **Sources** (all four in scope, in this order): Telegram and Slack, and schedules; then GitHub; then Linear.
- **A message to a bot** arrives in its session as an ordinary message labelled with its source and sender
  ("Telegram · <name>"), under the existing delivery rules (idle agent, never over a draft or an open question).
- **A job is a sub-session.** For real work the bot starts a sub-session in its own worktree. Each bot has an
  **approval** setting, its own "leads may start without asking": Ask (each job is a Pending decisions card, the
  default) or Start (admitted by the sub-session limits).
- **Who can ask: an allowlist per bot**, as Orca's "Who can ask". Anyone else gets a short note to ask the owner
  (privately where the source allows it) and nothing reaches the agent; the refusal is a row in the bot's chat.
  Allowlisted text is still untrusted input to an agent that runs commands.
- **Perch posts; the agent never holds a source's token.** The core keeps each token (the macOS Keychain, a 0600 file
  on a Linux core) and posts the agent's final reply of the turn, read from the transcript Perch already keeps, to the
  thread the message came from. A job's `perch report` is posted to the same thread. A mid-turn reply or a file goes
  through `perch reply`. Perch replies only where a message came from, or to a channel set for a schedule. Each bot has
  a **posting** setting: Post at once (default) or Hold in an outbox (each reply is a Pending decision: Post, Edit,
  Discard). Every post is a row in the bot's chat; a failed or unconfirmed post shows Retry and is never re-sent alone.
- **Runs on the person's own core, catching up.** No hosted service and no inbound port: Telegram by long polling
  (kept 24 h by Telegram), Slack by Socket Mode with a history catch-up, GitHub and Linear by polling their APIs from
  the last seen point, schedules by a local timer that runs a missed job once on wake. Webhooks through the person's
  own relay are a later option, not a first slice.
- **Out:** a hosted queue, an integrations catalog, bot-to-bot group channels, voice, computer use, agent-held tokens.
- **Known limit, accepted (owner, 2026-11-22):** on a Linux core the 0600 token file is private from other accounts,
  not from the bot's agent, which runs as the same account and could read it if a message misled it. A same-account
  agent can already read the person's other credentials there (SSH keys, the `gh` login). On macOS the Keychain item
  is not readable by another program without a prompt. Running bots as a separate account is the upgrade path.
- **Wording (owner, 2026-11-22):** an outside sender is "<Source> · <name>"; the outbox section is "Replies waiting to
  be posted" with rows "Reply to <Source> · <name>" and Post, Edit, Discard; the chat's rows say "Reply posted to …",
  "Report not posted to …", "Reply to … not confirmed: it may have been posted", "Refused …: not on this bot's list;
  told to ask you" and "No reply to …: the turn ended without one".
- **A message Perch cannot show the bot read (owner, 2026-11-22)** is never handed in again by Perch on its own. It is a
  row in the bot's chat, "Message from <Source> · <name> not confirmed: the bot may not have read it", with **Deliver
  again** (the person's choice, as Retry is for a post) and **Dismiss**; later "… delivered again" or "… not
  confirmed: dismissed". Automatic redelivery needs a receipt the agent CLIs do not give, so it stays out.

## 2026-11-21 — Subagent and sub-session are two words for two things (owner)

Perch never uses one word for both, in the chat, the sidebar, tooltips, settings, docs or the prompt it gives agents.

- **Subagent**: an agent's own in-turn helper, started by the harness's tool (Claude's Agent/Task). It has no Perch tab,
  sidebar row, session id or token. It shows only in its lead's chat, as the roster row ("Kicked off 2 subagents",
  "Ran 2 subagents") and the run summary ("Started 1 subagent"). Its row offers nothing to do: no open, message, steer,
  interrupt or stop. Written "subagent", one word, never "sub-agent" or a bare "agent".
- **Sub-session**: a session a lead (or a person) starts with `perch spawn`/`perch suggest`. It has its own tab and
  sidebar row, nested under its lead, and gets the actions: message, steer, interrupt, stop, Close all sub-sessions.
  Written "sub-session", hyphenated. "Child" is not used for either in a visible string.
- **Counted once.** Subagents come only from the provider's own records (Claude: `<session>/subagents/`), sub-sessions
  only from the core's sessions. A sub-session a subagent started is a sub-session of the lead and is not also a
  subagent row; a count of one kind never includes the other.
- **A subagent's state is read, never assumed.** Completed needs evidence in the provider's files: Claude's own last
  reply ended its turn, or (2.1.330) its `SubagentHandback` call was answered. Anything else that has finished reads
  "status unavailable"; failed and stopped need a record this build has not seen, so they are never inferred.

## 2026-11-21 — The Chat (UI) view reads as a conversation (owner)

Approved from [the chat redesign proposal](../plans/261121-1940-chat-ui-redesign/proposal.md) (owner answers D1–D6).
Amends 2026-11-07 (suggested-task cards in the chat) and the 2026-11-21 Pending decisions entry ("the chat view's cards
are unchanged"). Built once in `stock-ui/chat`, which both clients run.

- **Sub-sessions (D1): same as Terminal mode.** The chat draws no sub-session block, chip or popover; the family strip
  left the chat. Sub-sessions live in the sidebar, nested under their lead with a state dot. To message, steer or stop
  one, open it from the sidebar.
- **Pending decisions (D2, D3).** Suggested tasks and messages other sessions sent that this session holds are answered
  in the Terminal view's dialog (`stock:terminal-decisions`, `@perch/sdk` `DecisionsDialog` 1.15), opened from a
  "Pending decisions (N)" chip right-aligned on the composer's top edge; N counts both. In the chat it adds a "Messages
  waiting for you" section (Deliver, Discard, Deliver all, Discard all) and Do it here in a task's details. The inbound
  mode is set only in the session's menu. The Terminal view's chip and dialog are unchanged.
- **No toolbar status (D4).** The send button carries the state; a 12 px "now" line at the end of the transcript says
  Working (with the core's activity), Waiting for you, Connecting, Reconnecting or CLI exited, the last two as an
  alert. Nothing while ready. Without the input lease a control bar ("Viewing", Take control) replaces the composer's
  controls.
- **Sender rows (D5).** A message from another session or Perch is one folded row (sender, faint first line, time,
  Open); a click opens the text, its full-text file and Copy. A report and Perch's status of the sub-sessions carry
  "its claim".
- **Tasks.** The agent's to-do list is one "Tasks n/m" chip (the task in progress while one runs); its popover is the list.
- **Places reserved, not built (D6).** Queue actions (Send now, Edit, Remove) go on the queued message once Perch can
  read the CLI's queue back; Rewind goes beside Copy on the person's message.
- The request card is the one real card: a fill, no outline, "<agent> asks"; the key hint is its description. Receipts
  and a command that ran are rows in the transcript. Acceptance: with 11 children, 2 suggestions, 1 held message and a
  task list, at least 75% of a 900 px pane is transcript (85% measured; `fixtures/chat.json` `busy-lead`, checked by the parity spec).

## 2026-11-21 — The tab strip behaves like a browser's (owner)

- Tabs share the strip's width and shrink evenly (at most 16rem each). A name too long for its tab is cut short;
  below about 7rem a tab shows its icon alone. The focused tab keeps its ×; another tab shows its × on hover.
  **Amended 2026-12-01 (owner):** icon-only came too early (a dozen tabs hid every name with room to spare). A narrow
  tab now drops its quiet × before its name, as a browser drops an inactive tab's ×, and shows its icon alone only
  below about 4rem. The focused tab stops shrinking at about 5.4rem, room for its icon, its name's first letters and
  its ×; the other tabs share the rest evenly.
- A tab's tooltip has its whole name and, for a session, its folder, host and agent state.
- Only when tabs at their least width (3.5rem) still do not fit does the strip scroll. Each edge it hides tabs past
  fades into the strip's background and has a chevron; a press on the chevron scrolls about a strip's width that
  way. The active tab is revealed clear of the fades, and scrolling away from it (chevron or wheel) is not undone.
- All of it is layout and engine work, with no script per pointer move, resize or scroll (the tab drag budget of
  4 ms a move with 20 tabs still holds). The fades and chevrons are a `PERCH:` patch to the vendored gpui-kit
  scroll area (`edge_fades`, listed in `THIRD_PARTY_NOTICES.md`); the web strip has the same layout without them.
- Tests: `crates/perch-native/tests/tab_strip_overflow_window.rs` (3, 10 and 30 tabs).
- **Closing the focused tab shows the tab used before it** (the most recently used one left in the strip, as a
  browser's does), never an empty area. Only with no history (a fresh launch) does the neighbour take over, the next
  tab before the one before. A tab the strip hides never takes the keyboard. Closing the only tab of a split pane
  closes the pane the same way. (`Tabs::close_to`; test: `tab_close_recent_window.rs`.)
- The thin line under a lead and its sub-sessions (Terminal and its Native chat parity) is the stack's bracket
  (2026-11-18 "One order"), not an error or an active mark.

## 2026-11-21 — A sub-session's state is a dot, not a pill (owner)

- In the stock sidebar (both apps) a sub-session row shows its state as a dot in the state pill's colour, with the word
  as its tooltip and accessible label, so its name keeps the width (about twice as wide at 240 px). Needs you is a
  larger dot with a "!". A lead row keeps its word pill, and the reserved "…" slot stays.

## 2026-11-21 — A lead's suggested tasks are one chip and a dialog (owner)

Replaces the earlier bar entries (`e21f67b5`, `340558fa`, `392dd8f3`: a bar of one row per task, with Options, at the
bottom of the pane), which the owner found confusing, hard to use and too tall.

- In the native Terminal view a lead with tasks waiting for the person shows one compact line at the bottom of its pane,
  under the terminal: a small chip "Pending decisions (N)" (N = the tasks it suggested that wait), right-aligned, one row
  high. Its height is reserved, so the terminal's last row is never covered; at 0 nothing is drawn and nothing is
  reserved. It shows only in the pane of the lead that made the suggestions: never in another tab, a split pane showing a
  different session, or the drawer. The chat view's cards are unchanged. *Amended 2026-11-21 (chat redesign): the chat
  answers them in this same dialog, from its own chip.*
- The chip opens a dialog (the `Dialog` shell, Perch's Select and button tokens) with one row per waiting task: its name
  (the first line of the task), agent, model and effort, with Approve (Start) and Cancel (Dismiss), which keep the same
  `suggestion.act` records and limits. A press on a row shows its details: the full task and the agent, model, effort and
  worktree choices that apply when Approved. The footer has Approve all and Cancel all.
- Enter approves the focused row, Escape closes and the keyboard goes back to the terminal. Without the input lease
  Approve is disabled and the dialog says to take control; an unconfirmed or dropped answer is shown as before. The dialog
  closes by itself when nothing waits.
- Tests: `tests/mods_terminal_suggestions_window.rs`, and the jsdom tests of `stock-ui/terminal-suggestions` and
  `stock-ui/terminal-decisions`.

## 2026-11-21 — Native GPUI is the macOS product; a hosted relay is wanted but unfunded; bots come later (owner)

- **The native app is the macOS product.** `/Applications/perch.app` is `crates/perch-native`
  (`scripts/reinstall-desktop-native.sh`), and the macOS release ships it
  (`plans/261121-1519-macos-release-readiness/plan.md`). This replaces "the native client replaces Tauri on
  macOS only once it is at parity" (2026-11-12). The Tauri app is not removed: it still holds what the native
  app lacks ([ROADMAP](ROADMAP.md#native-desktop-client-gpui)), and the web and phone UIs stay. Code only the
  Tauri app uses is listed in the phase 4 cleanup report and removed only with the owner's approval.
- **A hosted relay is wanted, but unfunded.** Until there is money to run one, relays stay the person's own
  (2026-11-02: a Cloudflare Worker they deploy), beside the LAN and Tailscale. "No vendor cloud" is not a
  selling point; do not design against a future hosted relay.
- **Bots are a later feature.** Not in the macOS release, and not a reason to adopt Orca's run, task and gate
  orchestration.
- **The Git side panel and a Changes tab may show the same review.** The panel keeps drawing a workspace's review
  while its Changes tab is focused, with no placeholder; its header has an Open as tab button (`review.open`) that
  shows the workspace's review tab, or the one already open.

## 2026-11-20 — Exiting ends the tab; a tab's state follows what runs in it at once (owner)

- **An exit closes the tab.** When a terminal or agent session's process ends (`exit`, Ctrl-D, an agent's `/exit`
  in a session that runs it bare), its session ends and its tab closes by itself, as in any terminal emulator.
  There is no "claude exited (code 0)" banner and no Restart CLI or Close session, on the web and the native
  client, for Terminal tabs, agent tabs and a workspace's shell panes (a docked shell's panel closes). Only a
  confirmed exit closes it: the native view waits for the core's word that the agent exited (as the web's
  `PersistentAgentTerminal` already did), so a dropped connection or an unknown state is never an exit. A
  hibernated agent is not an exit either: it keeps its tab and its "sleeping" banner with Resume agent. Retry CLI
  stays for an agent that could not start.
  **Amended 2026-12-02 (owner):** a bot's session does not end with its agent. Its tab closes as above, and the session
  stays the bot's for its next Start.
- **A tab is what runs in it, now.** An agent that exits back to its shell leaves a plain terminal tab, and a
  shell that starts an agent becomes an agent tab. The core looks at the foreground job within about 150 ms of a
  line being entered or a process ending, instead of waiting for its next one-second look.
- **Contract change.** `AgentControlProps.ended` (`sleeping`, `exitCode`, `onRestart`, `onClose`) is replaced by
  `sleeping: { onResume } | null`; a copy of `stock:agent-control` that reads `ended` shows no banner until updated.

## 2026-11-19 — A terminal's size follows typing, not window focus; resizes are coalesced (owner)

- **The size goes where a person types.** A terminal's PTY size (the resize lease) moves to a window or the phone
  when a person types into it, or presses Fit here, Take control or Take back. Activating or focusing a window
  never moves it, so switching between two Perch windows of different widths resizes nothing. This amends the
  rule that the active window takes the size (commit 524d76f8, native `TerminalView::window_active`). The view
  that holds the size still resizes the PTY for its own layout changes (window, sidebar, drawer, split).
- **Resizes are coalesced.** The native and web views tell the core a new size only after it has held still for
  25 ms, as Ghostty does, so a drag or an animation is one resize.
- **Amended for phones (owner, 2026-11-19): a phone takes the size of the tab it shows.** The size stays per tab (per
  session's PTY): a phone showing tab A never changes tab B. A phone takes A's size as soon as it shows A (opens it,
  switches to it, returns to the foreground on it), with no Take control and no typing, even from a desktop window that
  holds it. When it stops showing A (another tab, the background, a lock, a disconnect) it gives the size back, and the
  core hands it to the desktop view it took it from, at that view's size, if the view still watches A; an unclean drop
  gives it back through the watcher detach. A person typing on the desktop while the phone shows A takes the size as
  before, and then nothing is given back. Desktop windows keep the typing rule between themselves.
  A phone is a connection that says so (`/ws?viewer=phone`, the core's `ClientKind::Mobile`): the web page on a touch
  phone or through a relay (`isTouchPhone`), and a native phone client (`Core::phone`). A narrow mouse-driven window is
  the computer, so it follows the typing rule; it no longer fits the PTY to itself once on opening.
- **Why:** every PTY resize makes Claude Code repaint over its reflowed screen, which leaves duplicated lines and
  blocks cut or wrapped at an older width in its history. Perch draws this exactly as Ghostty does for the same
  bytes (study: `plans/261118-1429-mobile-route/task-12-study.md`); the fix is fewer resizes.

## 2026-11-18 — Closing a lead asks what becomes of its sub-sessions; keeping them is the default (owner)

Amends 2026-11-15 "A stopped sub-session closes like a person's Close" (a deleted lead no longer stops its
children by itself):

- Closing a lead that has sub-sessions always asks, in Perch's close guard (`stock:close-guard`, both apps),
  even with "Warn before closing an agent" off: **Keep them as sessions** (the default button, Enter) or
  **Close all sub-sessions** (stop them, as before). Cancel keeps everything.
- **Amended 2026-12-02 (owner):** closing a bot's tab asks nothing and ends nothing. The bot and its jobs run on, and
  Stop, in the bot's menu or in Settings > Bots, is what asks about its jobs.
- Kept children are detached: they become top-level sessions, keep running and take the lead's place in the
  order. Their sub-session records go, so `perch list` and reports no longer route to the lead.
- A lead that exits on its own promotes its children the same way, without asking.
- A person's Stop of a lead asks the same question in the same guard (default **Keep them as sessions**).
  The lead is stopped first: if its stop fails, every child keeps running as its child; children chosen to
  close are stopped only once the lead's stop is confirmed, and kept ones become ordinary sessions then.
- `perch stop` of a lead and bulk deletes (archiving a Workspace, removing a project, purging archived
  sessions, removing the old Chats project) still stop its children first.

## 2026-11-18 — One order: the tab strip follows the sidebar, and a lead's sub-sessions are a stack (owner)

Amends the shared-tabs entry below (the strip's session order) and the sub-session placement entry.

- A workspace's sessions have one order, the sidebar's: the core's chat order (oldest first where it lists
  nothing), each sub-session right after its lead. The strip shows its session and terminal tabs in exactly
  that order, in the web and the native app. A drag in the strip writes the chat order as a sidebar drag
  does; a sidebar drag moves the strip's tabs at once. A device's own drag order no longer reorders sessions.
- **Amended 2026-12-01 (owner):** Quickchat has the same one order. Its sidebar section lists the strip's order
  (oldest first, each sub-session right after its lead) instead of mirroring it newest first, so a lead's stack
  reads the same in the sidebar and the strip. By status and In one list stay newest first.
- **Amended 2026-12-02 (owner):** a bot's jobs are the exception. The sidebar shows them under their bot, with their
  Project's name, and their tabs stay in that Project's strip.
- Files, review and browser tabs keep the place a person gave them, after the session tab they followed
  (shared through `workspace.tabs`, whose session ids are now only those anchors); one opened since stays last.
- A lead and its sub-sessions are a stack in the strip, Vivaldi-style. Folded: one tab (the lead, or the
  member on screen) with a `+N` count; open: the members side by side, the lead's count showing `−`. The
  count folds and opens it, and the fold is the sidebar's own (per device): folding in either place folds both.
  **Amended 2026-11-19 (owner):** a stack has no fill or edge of its own; only the focused tab is filled, and
  separators stand between and around its members as between any tabs. Its only mark is a hairline bracket under
  its members, ends turned up: muted at rest, the accent while a member has the keyboard. The count is quiet
  text (hover fill only), and tab icons sit centred on the label's line.
- A stack drags as one (by its lead, or folded). A tab dropped inside a stack lands beside the whole stack;
  files, review and browser tabs are never in a stack. A sub-session reorders only inside its lead's stack.

## 2026-11-18 — Sub-sessions sit with their lead everywhere; the status bar follows the tab (owner)

Replaces the separate worktree row for sub-sessions started with `perch spawn --worktree`.
**Amended 2026-12-02 (owner):** a bot's job sits with its bot in the sidebar only; its tab is in its Project's strip.

- Every sub-session nests under its lead in the sidebar and sits right after it (and its earlier
  sub-sessions) in the tab strip, whatever checkout it runs in (in its lead's stack: see "One order" above).
- A `--worktree` sub-session keeps its own checkout and folder; its sidebar row looks like any other
  sub-session's, with no worktree mark (owner, 2026-11-19: the status bar already shows the tab's branch
  and folder). The checkout is not a separate Workspace row
  while it only hosts sub-sessions; it shows again when a person shows it on its own.
- A spawned checkout and its branch are named from `--name` (slugged), not the task's first words.
- The status bar's folder and branch are the active tab's (a file or review tab: its workspace's or
  folder's), and follow every tab switch.

## 2026-11-18 — Quickchat is a plain terminal at home; the phone leaves browser tabs out (owner)

- **Quickchat is not a project.** It behaves like a plain terminal started at the home folder (`~`):
  never listed as a project, never active or pinned, never a start folder, and starting or showing one
  never changes the active project. Every session row needs a project and workspace (sessions,
  navigation and terminal-scope grants key on them), so the core files Quickchat sessions under one
  inert row at `~`, marked `quickchat` on the wire (optional; older peers omit or ignore it). Clients use
  it only to group the Quickchat list, never as a project.
- Its tabs keep their own Files and Git, following the tab's folder from `~`; Git shows only inside a
  repository (see "Files and Git belong to the tab").
- **The old Chats project goes.** A core migration removes the project at `…/.perch/scratch` and its
  sessions, after keeping a copy of the database beside it (`<db>.pre-quickchat.bak`). A session still
  live, or whose state is unknown, is kept until perchd shows it ended. The `~/.perch/scratch` folder
  and its files stay on disk; perch no longer creates it. Supersedes the 2026-10-25 "`~/.perch/scratch`
  remains the workspace's bookkeeping" note.
- Fixes the desktop losing its project after a chat: the pin was the scratch folder while chats ran in
  home, so `effectiveActiveProject` fell back to the newest project. A Quickchat now keeps it.
- **The phone's tab row omits browser tabs for now**, and a browser tab never becomes the phone's
  active tab. The desktop keeps them in the shared tabs unchanged.

## 2026-11-18 — Files and Git belong to the tab (owner)

- A tab's Files and Git follow that tab's own folder (its cwd), never the project. Git shows only when
  the folder is inside a Git repository. Quickchat is not a project (it behaves like a plain terminal
  started at `~`), but its tabs still get their own Files and Git.

## 2026-11-18 — One desktop app; the phone mirrors the desktop's tabs (owner)

- `/Applications/perch.app` is the native client. It starts its bundled headless core when none runs,
  and the core keeps running after the window closes, so the phone and terminals stay reachable.
- The phone shows each workspace's open tabs as the desktop has them: tabs, their order and splits live
  in the core and are shared by every device (replaces the 2026-11-03 per-viewer rule for tabs).
- Per device stay only view settings such as UI or CLI mode (a phone in UI mode never changes the
  desktop) and which session each device shows: no device follows another's focus.
- Plan: `plans/261118-1429-mobile-route/plan.md`. This replaces "kept on this device" for tabs, their
  order and splits in the native parity entry below; the active tab stays per device.

## 2026-11-18 — Review comments inline, per-file sideways scroll; native tabs follow the web (owner)

Owner, for the review on both the web and the native client (replaces the composer part of 2026-11-16):

- The comment composer opens inline under the selected line or range, inside the diff, as GitHub's
  does. The agent session that receives the comments is chosen in the review header and sent with an
  explicit send (Context Bridge). Test ids `git-diff`, `git-comment-composer`, `git-comment-body` stay.
- Each file scrolls sideways on its own with a visible scrollbar; one wheel or trackpad gesture moves
  one axis. The diff has a vertical scrollbar, and a tree click scrolls to the file instead of
  filtering to it. Files fold and can be marked Viewed.

Native client, by parity with the web (lead, from the owner's request the same day):

- A workspace's strip lists every session of that workspace from the core, as `workspaceTabs.ts`
  does, plus its file, review and browser tabs. Non-session tabs, their order, split sets, the active
  tab and tabs closed without ending a session are kept on this device and come back after a relaunch.
- The drawer's Files and Git follow the focused terminal's directory (`terminalScopeId`), and a file
  tab opened from there outlives that terminal.
- The sidebar's Sort by attention is off by default, as the web's, and its view settings are kept
  on this device.

## 2026-11-16 — The review's comment composer stays below the diff (owner, SDK 1.12)

Owner, for the review on both the web and the native client:

- The diff is its own scroll surface (`DiffView`, `@perch/sdk` 1.12). The comment composer is pinned
  below it and stays in view once lines are selected; it no longer scrolls with the diff after the
  last file. The truncation note sits above the diff.
- Test ids stay: `git-diff` (the diff's scroll surface), `git-comment-composer`, `git-comment-body`.
- The native client draws `DiffView` natively from the window's Git store; the screen source is the
  same on both.

## 2026-11-16 — Preview is only for formatted documents (owner)

A file's Preview shows only for a format that renders, in both apps from the same stock Files screen: Markdown keeps
its Source/Preview toggle, HTML keeps the core's sandboxed preview. A code or plain-text file has no Preview button.
LaTeX and other formats get Preview when the app renders them; it renders none of them yet.

## 2026-11-16 — The Files explorer draws only the rows around the view (lead)

The stock Files screen's tree (both apps) is one flat list of rows indented by depth, as the nested folders were,
and a long tree draws only the rows in view plus a chunk of 16 on each side; the rest keep their height. Nothing
visible changes: same rows, indents, states and test ids. A file row keeps its chevron's room as an empty box rather
than a hidden chevron. Forced by the native client, where a 1,000-file root could not be drawn whole within the
screen's time budget.

## 2026-11-16 — "Show beside" is one row with a submenu (owner)

The tab menu (both apps) no longer lists a "Show beside <tab>" row per open tab. One "Show beside" row with a chevron
opens the open tabs beside the menu, as a native menu's submenu: on hover, a click, Right arrow, Enter or Space; Up
and Down move, Left arrow or Escape close it back to the row. The submenu is a reusable `components/ui/submenu.tsx`
(exported in the SDK). The per-tab rows keep their `tab-split-with-<id>` test ids.

## 2026-11-16 — Session rows have no fill at rest (owner)

Supersedes the "filled cards" part of the 2026-11-15 sub-session decision below. In the stock sidebar (both apps) no
session row, lead or sub-session, is filled at rest: only the active row and a hovered or focused one are. The elbow
connector, the fold chevron and the "…" menu stay.

## 2026-11-16 — No per-run total of sub-sessions; the live limit stays (owner)

Owner: with "Live sub-sessions per run" bounding how many run at once, the total per run
(`runLimits.total`, stopped ones included) served no purpose and blocked long runs whose lead stops
finished children. It is removed: a run may start any number of children while fewer than the live
limit are live. The core ignores `runLimits.total` in an old settings file and `maxSubSessions` on the wire
(the field stays optional in `protocol.rs` / `protocol.ts`, never emitted). Messages, interrupts and waiting
cards keep their limits. This supersedes the "total per run 8" default in 2026-11-08.

## 2026-11-15 — A stopped sub-session closes like a person's Close (owner)

Owner, after `perch stop` left stopped children's tabs and rows behind ("Agent unavailable", and
`reconnecting [stopped]` after a core restart) in both apps:

- A **confirmed** stop of a sub-session (`perch stop`, a person's Stop in its menu, a stopped lead, or a
  deleted one whose close chose "Close all sub-sessions") closes it in every window: its tabs and its sidebar row go. An unconfirmed stop
  changes nothing and says so.
- The lead keeps what the run keeps: `perch list` still shows the child, as `exited` with dispatch
  `stopped`, its title and its last report. Deleting the lead deletes its closed children too.
- After a core restart a stopped child is never `reconnecting`. Stopped children left open by an
  older build are closed on the next start; nothing else is touched.
- A child that exits on its own is not closed by this rule.

## 2026-11-15 — Sub-session reports reach an idle lead at once, in plain lines, under the child's name (owner)

- An idle lead gets each report as soon as it is sent, whatever its other children are doing. The earlier
  rule (an idle lead is woken by the last working child, not each) let one long-running child hold every
  other report until the lead began a turn of its own. A busy lead still has it queued behind or steered
  into its turn.
- The roster loses its disclaimer: `──── Sub-session reports (HH:MM UTC) ────`, then one line per child,
  `- <name> (<short id>) · <status>: <report>`, then the closing rule. Peer messages keep their sender header
  and quoted body but drop the same kind of sentence. The rule line first and the quoting stay.
- Spawned sessions are named after their work: `perch spawn|suggest --name <text>`, else the task's first
  sentence (about 40 characters). The name is the session's title in the sidebar, tabs, `perch list` and
  the notes; a later rename wins.

## 2026-11-15 — Sub-sessions in the sidebar: elbow connector, filled cards, "…" menu (owner)

Owner direction with a reference picture. In the stock sidebar (both apps): a session with sub-sessions is a filled
rounded row with a chevron that folds its sub-sessions; each sub-session is an indented filled row with an elbow
connector ("└") from the parent instead of the bracket-shaped left border. Every session row shows a "…" button
(on hover, focus or when active) that opens the row's existing menu; it **replaces the hover ×**, so Close is in that
menu, plus the existing close shortcut and middle-click.

## 2026-11-15 — Native Files, editor, Git and review: host engines under stock screens (lead, delegated by the owner)

The owner agreed to the direction (Files, Git and review stay React stock screens on the native mod engine; a native
GPUI editor fills CodeMirror's host-owned slot; a web view only for browser panes, created on first use; PDF, audio and
video open in Quick Look or the default app) and left the plan's open choices to the lead, who adopted these:

- The review's diff is a native `DiffView` engine written for Perch (virtualized rows, comment threads drawn from
  data), placed by `stock:review`; React rows cannot open a useful diff natively (500 lines took 1.9 s).
- The editor's syntax highlighting is Perch's own incremental highlighter in `perch-native`; the vendored adapter
  stays as shipped.
- The file store (drafts, versions, conflicts) and the Git/review store are the host's, in Rust, so unsent work
  outlives a screen reload or a mod swap.
- A GPUI menu, dialog or palette over a browser pane hides the live page and draws a still snapshot in its place.
- Memory budgets of the native client (physical footprint, hidden window): idle 120 MB; a 10,000-line file +35 MB;
  a 5,000-line review +80 MB; a browser pane +100 MB, all of it returned within 5 s of the last pane closing (within
  10 MB); a Files tree of 5,000 entries +60 MB. `scripts/measure-native-memory.sh` fails over them.
- The parity gate fails on any failing state not in `e2e/native-parity/accepted-failures.json`, and on a listed state
  that passes again.
- A person's pass on a lit screen (input methods, real typing, Quick Look, browser pane focus) is required before
  this work merges into `main`.

## 2026-11-15 — Mods in the native client are trusted code, as on the web (owner)

Extends "Mods: trusted JavaScript" (2026-11-08) to the native client's mod engine. Any mod, stock or a
person's own copy, may use every `perch.ask` request and `perch.runCommand` the web allows, including
force-removing a worktree, deleting a branch, changing memory and `project.new` running a program. They are
not limited to built-in mods, because a person's copies of the stock mods need the same calls. The
engine's own guards stay: pictures only from the mod's folders, state changes refused while disconnected,
and `workspace.run` kept out of `perch.ask`.

## 2026-11-13 — The bar for any native client (owner)

- Stock UI mods stay hot-swappable and customisable by agents, and the client looks and behaves like the
  Tauri app it replaces (layout, design, UX). Memory savings alone do not justify losing either.
  CodeMirror may stay as a stock mod if it is light on memory. Judge native-client options on these two
  bars first. Contracts: [NATIVE](NATIVE.md).

## 2026-11-12 — A native desktop client in GPUI, with Ghostty's engine on both sides (owner)

Owner direction, to remove the web engine's cost from the desktop (about 270 MB measured 2026-11-11).
- **A full native app**, `crates/perch-native` (Rust, GPUI), not a native view inside the Tauri window and not
  Ghostty compiled to WebAssembly. It is a client of the same `perch-core` over the same protocol and holds no
  domain logic.
- **perchd holds the screen in Ghostty's engine** (libghostty-vt) instead of `vt100`, with 10,000 lines or 10 MB
  of scrollback, so every client attaches to the same screen. herdr is the reference for what a Ghostty terminal
  needs. No agent hibernation.
- **Bytes only.** The native client runs its own libghostty-vt per terminal and is fed the same output and
  repaint bytes as xterm.js. There is no structured cell stream and no new protocol family.
- **GPUI comes from `gpui-pre` on crates.io, pinned exactly (`=0.3.8`)**, the version herdr ships. Later
  releases need an unstable Rust feature on the toolchain in use; upstream Zed `gpui` is not published as a
  crate, and vendoring is kept for the day a patch is proven necessary.
- **Zig 0.16.x is required to build `perchd` and `perch-core`**, because the pinned Ghostty commit
  (`291fd05`, herdr's) builds only with it. Only the native client stays out of default builds
  (`cargo build -p perch-native`).
- **Daily set of the native client:** sidebar (projects and sessions), tabs, splits, agent launch, attention
  states, terminal settings, remote computers, command palette and the person's keybindings. The editor was a
  feasibility spike only.
- **Nothing is lost.** Everything else stays in the React/Tauri app, which the native client opens at the right
  place with `perch://open`. The native client replaces Tauri on macOS only once it is at parity;
  [ROADMAP](ROADMAP.md) lists what is still Tauri-only. The web and phone UIs stay.
- **Licences:** Ghostty is MIT, GPUI Apache-2.0, herdr Apache-2.0; what was adapted from herdr is recorded
  per file in `THIRD_PARTY_NOTICES.md`.
- This is not the "native UI mode" of 2026-11-05, which is the chat view on provider sessions inside the
  existing app.

## 2026-11-10 — The phone is a chat app's shell: sidebar on the left, Files and Git on the right, its own view mode (SDK 1.10.2)

Owner direction: redesign the phone like Claude or ChatGPT's apps. Supersedes the "one header, active pane and
Session/Files/Git bottom bar" phone item below and the single global `chatMode` for phones.
- **Looks like the desktop.** The phone is one main card (12px, `--card-bg`) on the `--backdrop`, 8px in from the window
  edge and the safe areas, with a 44px head row and no divider lines. The sidebar is a card from the left and the drawer a
  card from the right, each with the desktop's own panel glyph (sidebar, drawer) and the desktop's Files/Git switch and
  needs-you count; theme tokens only, so a theme change reaches it. The file sheet is a card with 12px top corners.
- **Shell.** One header: the sidebar button on the left (every session, project and host, with Settings, the phone's
  UI/CLI switch and plan usage at its foot), the session in the middle, the tools button on the right. No bottom bar:
  the session has the full height and stays mounted. The tools button opens Files and Git (Git only for a git
  checkout) as a drawer from the right, with tabs, a × and a tap outside to close. Settings is no longer in the header.
- **Files are a sheet.** A tapped file rises as a full-screen sheet over the drawer, with its name and two ways to put
  it away that the desktop has not: the × and pulling the sheet's top down. Putting it away only uncovers the
  explorer (the tab stays open; its draft is the core's). The tools button always opens on the tree, never on a file
  left open earlier.
- **A phone stays a phone.** Phone is a narrow window (≤700px), a touch-only short screen (a phone on its side:
  coarse pointer, no hover, ≤500px high) or any page reached through a relay. Rotating cannot unlock the desktop
  layout; tablets and mouse-driven windows keep it. One query (`responsive.ts`), shared by the layout and by phone
  mods.
- **UI/CLI is per device.** The computer keeps the core's `settings.chatMode`. A phone (touch-only input, or a relay
  page; a narrow mouse-driven window has the phone's layout but is the computer) keeps its own in this device's
  storage (`perch.phoneChatMode`, `chatMode.ts`), starting from the computer's value until it chooses; the switch in the
  sidebar and Settings > General write the phone's own on a phone, and the core's setting on the computer. Changing either never changes the other.
- **Screens.** Still the five `stock:mobile-*` screens, with reshaped props (`onOpenTools`; `chatMode`, `onChatMode`,
  `onOpenSettings`; `session`, with `content` now the drawer's tool; an always-given `explorer`); SDK 1.10.2, no export
  added. A copy of the old shape on a phone that turned its packages on needs the new props.
- Not verified: WebKit, a real phone, the desktop app window.

## 2026-11-09 — Terminal and dock chrome, the browser toolbar and the phone's screens are stock screens; phone screens are opt-in per phone (SDK 1.10)

Plan (removed, in git history): `plans/261108-2212-cloneable-stock-ui/` phase 5. Owner direction: convert the terminal toolbar, the agent
control chip and banners, the dock's tab and group buttons and the browser toolbar unless an engine boundary makes it
impossible; phones get their own screens and mods, opt-in per phone, never the desktop's by default. Supersedes the
"Terminal authority" and "Engines" items of the 1.9 entry below for the parts named here.
- **Screens.** `stock:terminal-toolbar` (`PersistentTerminal`), `stock:agent-control` (`PersistentAgentTerminal`,
  drawn in two places, `part: "top"` for the chip and `"bottom"` for the error line and the sleeping banner,
  so the banner stays over the terminal surface), `stock:dock-tab` and `stock:dock-actions` (`DockviewShell`'s
  `PaneTab` and `PaneGroupHeaderActions`), `stock:browser-toolbar` (`WorkspaceBrowser`), and the phone's own
  `stock:mobile-header`, `-switcher`, `-panes`, `-files` and `-keys`. Data and Perch's actions are props, as since 1.7.
- **The authority stays Perch's.** The screens ask; Perch acts: Take control / Fit here move the input or resize
  lease (`view.takeControl()`), Resume starts a hibernated agent again, New/Close shell open and
  end shells, the dock tab's close and menu and the group's + and Split go to dockview and Perch's dock controller, the
  browser's address, suggestions, keys and page are `WorkspaceBrowser`'s (a typed address survives a swap), a phone
  key types only through the terminal view's own input. Dockview still draws the tab strip, drag and drop; the tab's
  title and close button come in as `defaultTab` (dockview's own element), which a copy may keep, wrap or replace.
- **Phones.** A phone is a page at phone width or any page reached through a relay. It never runs the computer's
  packages: no desktop screen's copy, no layout, no docked, hidden or overlay package, no single-file mod. It runs a
  person's copy only for one of its own screens (`stock:mobile-*`), and only after "Phone screens from my packages"
  was turned on in that phone's Settings > Mods (this device's storage, `perch.phoneMods`; another phone starts off).
  Reason: a relay phone keeps its device token in the page's storage, where any code on the page can read it. Off
  puts Perch's own back at once; a phone that loses its pairing forgets the choice before it shows the pairing gate.
  Settings > Mods says on each device where a choice applies ("chosen for the computer; this phone shows Perch's
  own", "chosen for phones that turned on phone screens", "until phone screens from your packages are on").
- **Older peers and versions.** An older page is never handed a package (`mods.list` without `accepts: ["esm"]`,
  `server/mods.rs` tests). A page on a core without `mods.v1` says in Settings > Mods that the computer's Perch is
  older and Perch's own screens are shown. A copy whose `api` range excludes the page's SDK (a relay phone's page
  can be another build than the computer's core) does not run: Perch's own shows, with the range and the version, in
  the screen and in Settings > Mods. A core started with `PERCH_MODS=off` says so in Settings > Mods.
- **A reload mid-start is not a freeze.** The boot guard drops the marks of packages still starting when the page is
  left normally (`pagehide`); a frozen or crashed page fires nothing, so those are still turned off.
- **SDK 1.10** adds `glassClass`, `tapButtonClass`, `GearIcon`, `PlusIcon`, `EllipsisIcon` and the ten screens'
  props types.
- **Host-owned, needs owner acceptance** (each stays Perch-drawn; the reason is the evidence):
  - *Recovery and trust* (unchanged from 1.9): the recovery shell and its toggles, the pairing gate, Connection
    details, the Settings frame, Settings > Mods, the mod-root/ModView/LayoutRoot notices, ModOverlay. They must draw
    without a person's code.
  - *Terminal text and the suggestions pill:* `PersistentTerminal`'s one-line status ("Opening shell…", a lost
    shell's message) and file-drop notice, and `TerminalSuggestions` (acting on a suggestion needs the input lease;
    its cards are `stock:chat`'s source).
  - *Remote and legacy terminal views* (`Terminal.tsx`, `AgentCliTerminal.tsx`, which closes its session on exit like the rest): they
    show another host's sessions, and stock cloning is for the local device only.
  - *Engines:* dockview's strip, drag and drop and its default tab element; the browser page (native webview or
    sandboxed frame); the file viewers; xterm and CodeMirror.
  - *Phones and the computer's screens they share:* on a phone, the chat, review, files, sidebar body, Settings pages
    and dialogs are Perch's own even after opting in, because they are desktop screens; a phone's copies are limited
    to the five `stock:mobile-*` screens.
  - *Placeholders:* loading lines and the layout-only "No session is focused" and stack strip.

Plan (removed, in git history): `plans/261108-2212-cloneable-stock-ui/` phase 4 (closing slice). Owner direction: convert the remaining desktop
screens and list every other hard-coded desktop surface here as a host-owned boundary with its reason.
- **Screens.** `stock:start` (the empty main area: connecting, home, a workspace's start picker, the CLI start panel;
  host route `components/StartScreen.tsx`, which replaces `NoSessionPanel`, `CliStartPanel`, `StartCard` and
  `FolderPicker`), `stock:editor-menu` (`EditorContextMenu.tsx`), `stock:terminal-search` (`TerminalSearchBar.tsx`),
  `stock:slash-popover` (the native chat's autocomplete list; the SDK's `SlashPopover` is its route, so the stock
  chat and copies of it use the chosen one; the old `components/SlashPopover.tsx` had had no caller since the Hosted
  chat was removed), `stock:session-split` (a docked group's Split with session picker, `SessionSplitPopover.tsx`)
  and `stock:phone-size` (`PhoneSizeNotice.tsx`). Same pattern as 1.7: data and Perch's actions as props. A phone
  keeps Perch's own.
- **What stays Perch's.** Session start and the chosen place (kept by the host route, so it survives a swap);
  CodeMirror transactions and the editor's focus; the terminal's search, its focus on close and its keys (the bar
  never writes to the terminal); the composer's focus and keys (a slash pick rewrites the draft only); the dock's
  split and drag payload; the terminal's resize lease.
- **Host-owned on purpose (not screens), with the reason:**
  - *Recovery and trust:* the recovery shell `StockWindow.tsx` and the parts it draws (sidebar and drawer toggles, the
    drawer's Files/Git/Browser tabs, `WorkspaceToolsTabs`), the pairing gate, Connection details, the Settings frame,
    Settings > Mods, the notices of `mod-root.tsx`, `ModView.tsx` and `LayoutRoot.tsx` (a copy that failed, "off or
    gone", a missing pane id) and the package overlay frame (`ModOverlay`). They must draw without running a
    person's code, because they are the way back from a broken copy. The window itself is changed through a copy of
    `stock:main` (move the parts, add blocks beside them).
  - *Terminal authority:* the terminal panes' own chrome: `PersistentTerminal`'s toolbar and status, the agent
    terminal's control chip (Take control, Fit here, Retry CLI) and exited/sleeping banners (Restart, Resume, Close
    session), the legacy terminal views, and the terminal's suggested-tasks pill (its cards are `stock:chat`'s source;
    acting needs the terminal's input lease). Each button moves the input or resize lease or starts, resumes or stops
    a process, and AGENTS.md keeps one owner for that. Notices over a terminal that move no authority are screens
    (the find bar, the phone-size notice).
  - *Engines:* dockview draws its own tabs and group header buttons (`PaneTab`, `PaneGroupHeaderActions`), with its
    drag, drop and group focus; the menus they open are screens (`pane-menu`, `session-split`). The browser page's
    toolbar (`WorkspaceBrowser`: back, forward, reload, the address and its suggestions) drives the native webview;
    the file viewers (`WorkspaceFileAsset`, `WorkspaceImage`, `WorkspacePdf`, the Markdown preview's size notice) are
    engines like CodeMirror. The screens that place them (`stock:browser`, `stock:files`) are packages.
  - *Composed of screens:* the macOS first-run permissions dialog (`MacPermissionSetup`) is `stock:dialog` around
    `stock:settings-permissions`; only its Not now / Continue buttons, which record the dismissal, are Perch's.
  - *Placeholders:* one-line loading text while a screen's package or a terminal attaches ("Loading chat…",
    "Checking agent…", "Connecting to terminal…"), and the layout-only "No session is focused" and stack tab strip of
    `LayoutRoot` (a person's own layout, not Perch's window).
  - The phone's own screens (`Mobile*`) are phase 5.
- **SDK 1.9** adds only `SlashPopover` and the six screens' props types.

## 2026-11-09 — Settings pages, Perch's window as a layout, kept windows and package keys (SDK 1.8)

Plan (removed, in git history): `plans/261108-2212-cloneable-stock-ui/` phase 4 (third slice). Closes the "Open" line of the entry below.
- **Settings pages are stock screens; the frame and Mods are not.** `stock:settings-general`, `-appearance`,
  `-agents`, `-keyboard`, `-terminal`, `-notifications`, `-hosts`, `-devices` and `-permissions` each get the saved
  settings and Perch's actions as props (`components/settingsRoutes.tsx`, `SettingsPage.tsx`). The engines behind
  them (machine check and install, pairing, relay, notification permission, key recording) stay in host files, and
  what a page is typing lives in `useResourceState`, so drafts survive a swap. The Settings frame (nav, search,
  close, the phone's section list) and Settings > Mods stay host-owned on purpose: they are the way back from any
  copy, on a phone too. A phone shows Perch's own pages until phase 5.
- **Perch's window is the layout `stock:main`.** It ships in the web build (`stock-ui/layouts/main.json`, as the
  stock screens do) and names the window's parts, `window:sidebar`, `window:main`, `window:drawer`, over `status`.
  Perch as shipped is drawn by a recovery shell (`StockWindow.tsx`) from the same parts, and a test keeps the shell
  and the file in the same order. "Make my copy" in Settings > Mods > Window layout (or `perch mod clone
  stock:main`) writes an ordinary layout file with `clonedFrom` and uses it; a copy that stops parsing falls back to
  the shell. Old block names and per-layout click state are unchanged; drafts are Perch's, not a layout's.
- **Keyed windows remember their place; kept windows belong to a layout.** A keyed `api.window` keeps position and
  size on this device across restarts (one localStorage value written whole, at most 64 keys, least recently used
  dropped). A value this build cannot read is left untouched and named in Settings > Mods with a Reset. `keep: true`
  windows hold only checked layout content and a title, belong to the layout shown when they opened (its id, or
  Perch as shipped), close while another layout is shown, survive their package being replaced or removed, and are
  forgotten only by their × or the package's close. They are in-app windows, never OS windows.
- **Package keys never take a key from anyone.** A package command whose key is taken, reserved or has no modifier
  registers unbound with the reason; Settings > Keyboard lists package commands under "Package commands" with that
  reason until the person gives one a key (theirs, in their settings). Commands leave with their package.
- **SDK 1.8** adds only the Settings pages' props types and parts (`SettingsGroup`, `SettingRow`, `Switch`,
  `ModeSwitch`, `QrCode`, `settingsClass`, `useSettingsQuery`). Windows and commands stay on a package's `api`.

## 2026-11-09 — Every dialog and menu is a stock screen; data and actions travel as props (SDK 1.7)

Plan (removed, in git history): `plans/261108-2212-cloneable-stock-ui/` phase 4 (second slice). Extends "On-demand screens are compiled stock"
and "Nested owners" below.
- **Screens.** `stock:dialog`, `select`, `tab-menu` (also the SDK's `SessionMenu`), `pane-menu`, `file-menu` (also
  `NewFilePrompt`), `new-session`, `launcher`, `navigator`, `folder-browser`, `worktree`, `instructions`, `memory`,
  `close-guard`, `tab-drag`, `onboarding` and `context-bridge`. Each opener in Perch is a thin host file
  (`components/<Name>.tsx`) that gathers the data, binds Perch's actions and renders `StockRoute`; the screen's
  source (`stock-ui/<name>/`) gets both as props and imports only React and `@perch/sdk`.
- **Why props, not more SDK.** One host binding per screen keeps the SDK small (three helpers added:
  `useAgentChoices`, `shortcutFor`, `menuDividerClass`) and means a copy cannot do anything Perch's own screen
  could not: what a save, a stop or a send does is the host's.
- **Nested owners, by the SDK.** The SDK's `Dialog`, `Select`, `ConfirmDialog`, `TabMenu`, `FolderBrowser`, … are the
  routes themselves, so a stock or copied screen that uses them gets the person's chosen inner screen. A screen never
  chooses for the screens it contains.
- **Kept with the host.** Context Bridge's send state (one operation id per capture, at most one send, never retried)
  lives in the host file, keyed by the capture; a copy swapped in mid-send sees "sent" and cannot send again.
  Settings > Mods imports Perch's own dropdown source directly, so recovery never runs a person's copy.
- **Import cycle.** Compiled stock sources import `@perch/sdk`, which imports the host routes. A stock source makes no
  SDK call at module top level (docs/MOD-SDK.md, "Stock screen sources").
- **Open.** Settings pages, the stock layout as an editable layout package, kept windows and command/keys authoring:
  done in the entry above.

## 2026-11-09 — Mod data, terminal reads, confirmation and notifications as stock screens, safe start

Plan (removed, in git history): `plans/261108-2212-cloneable-stock-ui/` phases 3 (rest) and 4 (first slice). SDK 1.6. Supersedes the "Open"
line of the entry below.
- **Durable mod data is the person's, per package id, outside the package** (`mod_data.rs`): `mod-data/<id>/<key>.json`
  in Perch's folder, a stock screen under `@stock-<name>`. Keys are 1-120 of `A-Za-z0-9._-`, not starting with a dot;
  values are JSON up to 1 MiB, 1000 keys. Each value's revision is the SHA-256 of its bytes; a write or delete may
  name the revision it expects (`null`: absent) and gets 409 with the current one otherwise. Writes are atomic
  (temporary file, rename) and serialised in the core; symlinks are refused; bytes that are not JSON are reported
  as corrupt and copied to `.corrupt/` before anything replaces them. A clone copies files only, so it starts
  empty; removing a package leaves its data. `POST /mods/data` takes a person's or a paired device's token, never an
  agent's; a user package needs mods on and an installed folder, a stock screen only that it is in this build. It is
  the relay's seventh allowlisted route (exact match, both `relay/host.rs` and `relay/transport.ts`).
- **A terminal this page never opened is read through the core** (`POST /terminal/read`, `server/terminal_read.rs`):
  target `<host>/<session>` (a bare id means this computer), 1-2000 lines (default 50) of the daemon's screen. A
  person's token reads any local session; `POST /agent/terminal/read` reads only the caller's own session (any other
  target 403). Not answered from a guess: a remote host's session is 501 (not read through another host), a
  daemon that does not answer is 503 "unknown", never "exited". Not on the relay; over a phone only open
  terminals can be read.
- **A peek of a remote session moves the tab's terminal, never attaches a second viewer.** The legacy view (a remote
  session's terminal, which ends with its view) lends its element (`lendTerminal`); a borrowing surface moves it in
  and back, or shows a placeholder when no tab has it open.
- **On-demand screens are compiled stock unless a copy is chosen** (`StockRoute`). `stock:confirm` (every
  `ConfirmDialog`, Perch's and the SDK's) and `stock:toast` (the notifications) are packages like the others, but
  Perch renders their source compiled into the page so a confirmation never waits for a load; `perch mod use`
  routes every opener, global and nested, to the person's copy, with the same live props and callbacks. Screens drawn
  for the whole session (status, tabs, sidebar…) still run their exported package (`StockView`).
- **Nested owners.** A screen that opens another stock screen (the sidebar's or chat's confirmation, a package's
  `ConfirmDialog`) opens it through the same route, so the chosen copy of the inner screen applies inside a copy of
  the outer one; a copy never chooses for the screens it contains. A layout block `mod:stock:<id>` is always stock.
- **Safe start.** A chosen copy that fails to load or render gives way to stock with a notice; its files and the
  choice are kept and its next revision is tried. A person's package that stops the page while starting is marked in
  this device's storage (`bootGuard.ts`) and turned off on the next load (`mods.set disable`), with a notification;
  stock screens are never turned off. Recovery is Settings > Mods (Turn on/off, and Screens: per stock screen,
  Perch's own or a copy, and "Make my copy"), the same on a paired phone.
- **Agents change screens with the CLI only.** `perch mod guide` walks clone, use, edit, check, dom and do; `perch mod
  clone` prints the copy's folder. No repository, no build.
- **Chat Markdown keeps `style` and `class`** (the file preview drops them): a deliberate existing behavior, held by
  its test; this plan does not change it.

## 2026-11-09 — The SDK object is made on first use

`@perch/sdk` resolves to `sdk.ts` inside the page, and stock sources compiled into the page (`confirm`, `toast`)
import it, so it is evaluated inside an import cycle. Its exports are live re-exports, and the object packages get is
built when the first package loads (`registerHostModule` takes a function), never at evaluation.

## 2026-11-09 — Files, chat and the drawer browser are stock screens; terminals compose by moving, not copying

Plan (removed, in git history): `plans/261108-2212-cloneable-stock-ui/phase-03-resource-surfaces.md` (second slice). SDK 1.5.
- **`stock:files`, `stock:chat`, `stock:browser`.** The Files explorer and file editor, the native chat and the
  drawer's browser strip are packages on `@perch/sdk` alone, shown through `StockView` wherever Perch drew them;
  `perch mod use` puts a clone there. Their state stays the host's: drafts and saves in `filesystemStore`
  (`useWorkspaceFiles`), the chat's transcript, draft, operation id, outbox and requests in `chatComposer.ts` and
  `chatSession.ts` (`useNativeChat`), the browser's pages in `drawerBrowsers.ts`. CodeMirror, the media/PDF
  viewers and the native webview are engines a screen places (`CodeEditor`, `FileAsset`, `BrowserPage`). The phone
  renders the stock sources compiled in.
- **Sanitizers are fixed.** Agent and file Markdown reach a screen only as `Markdown` and `MarkdownPreview`, never
  as a sanitizer a package holds; `perch-ui` blocks stay data drawn as text. The chat sanitizer now also drops
  forms and form controls (a submit would navigate Perch away); it still keeps `style` and `class`, which the file
  preview drops (open question below).
- **Terminals in composed surfaces are borrowed.** A layout block, a mod's overlay/popup/window with layout content
  (`api.overlay({layout})`) and a package's `Layout` draw a terminal already on screen by moving its one xterm
  there and back (`terminalKeeper` `borrow`): one input and size owner, nothing replayed, and closing never stops
  it. A split showing one session twice keeps its separate observer, as before. A new block, `session:<id>`,
  draws a session's own view (its agent's terminal or chat) and is also valid in layout files.
- **Peek, keep and park are distinct** (supersedes "`terminal.peek|keep` show the session" and "`terminal.park`
  not ported" in the 2026-11-08 mods entry). `terminal.peek` shows the session's own view over the app without
  going there (a click outside, `terminal.park` or `terminal.peek` again closes it; Esc is the program's while the
  terminal has the keyboard); `terminal.keep` closes the peek and goes to the session's tab; `terminal.park`
  (`terminal.unkeep`) puts the peek away and refuses when there is none, because a session's tab stays until it is
  closed. None starts, stops or restarts anything.
- **Pins and order are this device's.** `terminal.order {ids}` (and `api.setAgentOrder`) now persist on the device
  beside `terminal.pin`, and `agents()`, `terminals()` and the SDK records report `order`. They are named as the
  device's, not shared terminal metadata; Perch's own views do not order by them.
- Open: durable core-backed mod data (per mod, outside package folders, not copied by a clone, relay-allowlisted)
  and reading a terminal this page never opened through a core/daemon route are not built yet. A remote
  session's terminal is not kept (`LegacyAgentCliTerminal`), so a peek of one is a second observer, not a move.

## 2026-11-09 — Unsent work belongs to the host, not to a screen's code; the review is a stock screen

Plan (removed, in git history): `plans/261108-2212-cloneable-stock-ui/phase-03-resource-surfaces.md`. A screen whose code can be edited,
reloaded, swapped for a clone or released while hidden cannot own what a person would lose with it.
- **Native chat composer (`chatComposer.ts`).** The draft (text, staged files and the operation id a send of
  exactly that draft carries), the message in flight and the answered-prompt receipts are kept per chat
  (session + agent) by the host, and the send itself runs there: its outcome lands even if the view that started
  it is gone, and a send in flight blocks a second one from any copy. A retry of an unchanged draft reuses its
  operation id, in memory and, with the text, across a page reload (`composerDraft.ts` now saves the id); the
  core dispatches one id at most once (`reserve_prompt_operation`). An edit is a new message with a new id. An
  unconfirmed send is still never replayed, only restored as a new message. Staged files are not saved across a
  page reload (a path on the host may be gone), as before.
- **`useResourceState` (SDK 1.4).** One small host store keyed by the screen's own name for a resource, shared by
  every copy and view of it, in memory. The review keeps its unsent comment and commit text, the line being
  commented, the comparison it shows, the prepared packet (and so its send operation id) and the send in flight
  there, per workspace. Two copies of one workspace's review therefore show one comparison: `gitReviewStore`
  already holds one diff per workspace, so independent comparisons per copy would fight over it. Transient UI (an
  open confirmation, a busy flag of a request the copy awaits) stays the copy's own. The editor's word wrap moved
  from a module variable into `filesystemStore`.
- **`stock:review`.** The Git review is a package on `@perch/sdk` alone (`stock-ui/review/`), shown through
  `StockView` in the Files/Git drawer, a review tab and a docked panel; `perch mod use stock:review <id>` puts a
  clone there. `useGitReview` is `gitReviewStore`'s one state and action set per workspace, with Context Bridge's
  Ask agent where the host offers it; previews before discard and commit, versioned comments and server
  revisions are unchanged. The phone's Git pane renders the stock source compiled in (phones keep their own
  screens until phone-form packages).
- **Queries without a screen.** `terminals()`/`api.terminalRecords()` list every session's terminal on every
  known computer, agents, sub-sessions and hidden ones included, with a `<host>/<session>` target and what is
  known (`unknown` is not exited; `host-unavailable` is never a reason to run anything locally).
  `readTerminal`/`sendToTerminal` (and `api.readTerminal`/`api.sendText`) take such a target and work on a
  terminal this page keeps off screen; a bare id two computers share is refused. `layoutTree()` and `focus()`
  report the shown layout and host-qualified focus. A terminal this page never opened cannot be read from the
  page; `perch daemon read` remains the way for that.

## 2026-11-09 — A clone takes a stock screen's place through `use`, beside the chosen layout

Settles "use my clone for this screen", left open by the entry below. Plan (removed, in git history): `plans/261108-2212-cloneable-stock-ui/phase-02-navigation.md`.
- **Shape: one map in `layout-state.json`, not a layout field and not a setting.** `use` maps `stock:<name>` to
  one of the person's packages (`perch mod use stock:tabs my-tabs`, `mods.set` op `use` with `target`; `stock`
  or an empty target puts Perch's own back). Evidence: the stock window has no layout file to carry a field
  (`App.tsx` draws stock cards when no layout is chosen); a layout can already name any package directly
  (`mod:<id>`, now also `mod:stock:<id>` for the stock screen itself); and `layout-state.json` is already the
  core-owned, per-core choice of what the window shows (`layouts::current`), which mods-off and safe mode already
  ignore. Settings (`settings.rs`) hold app preferences, not mod wiring, and a per-device `localStorage` choice
  would split desktop and browser windows of one core.
- **Where it applies.** Wherever Perch shows that screen: the stock window, a layout's `sidebar`/`tabs`/`status`
  block, every pane header, and Perch's own openers (the keybind help). The copy runs at that place's instance
  (`stock:<name>`, `layout:<layout>:<node>`, `pane-header:<tab>`) with the stock screen's props. Choosing a layout
  keeps the map, and the map keeps the chosen layout.
- **Guards.** Only a stock screen of the web build can be replaced and only by a package (`format: "esm"`) of the
  person's that loads; a `stock:` id is never a target. While mods are off the core reports no map (stock shows),
  and the choice returns when they are on. A page that cannot load packages is never told of it. A chosen package
  that is off or broken is not shown: the stock screen is.
- **Phones.** The phone draws its own shell (`MobilePaneShell`), not these screens, so the map does not reach it;
  phone screens get their own stock ids when they move (Phase 5), so one map serves both without the phone
  inheriting the desktop's design.

## 2026-11-09 — Stock screens are cloneable packages on one small SDK (owner direction)

Amends "Examples, not shipped defaults" and "Slots" below; the rest of the mods entry stands. Plan:
`plans/261108-2212-cloneable-stock-ui/` (removed, in git history; owner answers in its `validation.md`).
- **Perch's own screens ship as packages.** A stock screen is TSX in `packages/web/src/stock-ui/<id>/`
  that `npm run build` exports to readable plain JS (comments kept) in the web build; Perch runs that
  exported package, not a compiled copy. First: the keybind help (`stock:keybind-help`); then the status
  bar (`stock:status`), the tab strip (`stock:tabs`) and the split panes' headers (`stock:pane-header`), and the sidebar (`stock:sidebar`, on the
  SDK's navigation surface; the phone's switcher keeps its own compiled copy of the body).
  More screens move one at a time; until then the rest stay compiled React with slots.
- **One public API.** Stock screens, clones and community packages import only `@perch/sdk`, React and
  their own files. The SDK is small, documented and versioned ([MOD-SDK](MOD-SDK.md)); app modules are
  not a contract. A package names its range in `mod.json` `api`; outside it, Perch refuses to load it.
- **Clone, then edit.** `perch mod clone stock:<id> --as <id>` (or `mods.set clone`) copies the whole
  package into `mods/` with `clonedFrom` (id, revision, version), the API range and no size cap beyond
  the package sanity bound. Copies are independent and never updated; stock is never changed.
- **Local device only.** The catalog is the web build's; a headless or remote core has none. Phones
  load stock from the build they were served.
- **Safe by namespace.** Stock ids are `stock:<id>`, which no mod, clone or layout id can take, so a
  copy never stands in for stock. Stock screens run with mods off; clones do not. Stock packages and
  their clones have `place: "layout"`: shown only where Perch or a layout block puts them, never
  docked, overlaid or run hidden on their own.
- **Fixed built-ins.** Sanitizers (`markdown.ts`, `SafeHtml.tsx`, `uiBlocks.ts`) are not cloneable.

## 2026-11-10 — Files outside the workspace (owner)

Files and Git can reach directories outside the registered workspace, through a scope id that stands where
the workspace id does in every `fs.*` / `git.*` request (`resolve_tool_workspace`).

- **Terminal scope** (`term:<session>:<dir>`): only a directory that terminal has been in. Once verified it is
  persisted (`terminal_scope_grants`), so a file opened from it keeps reading and saving after the terminal
  closes. No read-only or reopen mode.
- **Directory scope** (`dir:<workspace>:<dir>`): any existing, normalized, absolute local directory the
  person chose. Its one user is the New file prompt (Cmd-T "+"): the full path is shown, starting at the
  workspace folder, and can be edited to create the file anywhere; a path inside the workspace stays a plain
  workspace file. This is the one place the client picks a root.
- Local only. A remote workspace refuses both scopes.

## 2026-11-09 — Agent launch parity and conversation-scoped runs (owner)

The owner chose all three lifecycle rules. An agent typed into a Perch shell has the same Perch
capabilities as one from the picker, and a fresh conversation owns a fresh run, not everything ever
started in its tab.

- Previous children keep running, labelled "Earlier conversation". The new lead cannot list, read,
  message, steer, stop or hear from them (reports addressed to an earlier run are never queued for the
  new one); the person can still open, message and stop them.
- Explicitly resuming a known conversation restores its former run and children. Reconnecting a
  surviving process after a core or app update keeps the current run.
- A child that runs `/new` or `/clear` stays under its original lead and run and keeps the depth
  limit; its notes say "(conversation N)" and `perch list` shows which conversation its report is from.
- A normal exit followed by a fresh launch (even of another harness) starts a fresh run. Only a
  provider-confirmed new conversation moves a run: typed, cancelled or failed commands do not.

## 2026-11-09 — No automatic lead-notification cap (owner)

Owner: "remove the noti limit for me", after inbox receipts confirmed the per-run cap prevented
sub-session reports from reaching the lead.

- Remove the per-run automatic-delivery cap and its Settings control, not merely raise the default.
- Keep the other sub-session/message limits, input-safety checks, approval holds and delivery receipts.
- Legacy saved wake limits do not restrict delivery; do not replay previously undelivered notifications.

## 2026-11-08 — Mods: trusted JavaScript that changes Perch itself, as in herdr-app (owner direction)

Copies herdr's desktop app, not its older plugins: a person prompts an agent, the agent writes a
folder, and Perch changes at once. This replaces an earlier design (an approval policy with hash
pinning, capabilities, a sandboxed iframe, a panel data bridge, argv actions and events, and a
scoped `perch` token), dropped as too much code for what the owner wants: full native capability,
approval not mattering much.
- **A mod is a folder** `<perch dir>/mods/<id>/` with a `main.js` (an ES module whose default
  export is `(el, api) => cleanup?`) and an optional `mod.json` (`name`, `description`, `place`:
  `dock` (default) | `overlay` | `none`, `entry`). It is loaded by Perch's own page, with the
  person's full access: `api.store` and `api.socket` are the real ones, so a mod can do anything
  the app can, including start terminals. Herdr's own docs say the same of its mods ("not a
  security boundary", "treat it like a shell script you would run yourself").
- **No approval, no sandbox, no token.** A mod loads the moment it is written. The only gate is
  who may fetch the code: `GET /mods/file` takes a person's token, never an agent's.
- **Changes show right away.** The core rescans every 2 s (`notify` is the upgrade) and broadcasts
  `mods.changed`; `ModInfo.revision` (size and mtime of its files) changes on every edit and the
  page reloads that mod. A `dock` mod opens as a pane once per revision (localStorage, so a reload
  does not reopen what was closed); `none` runs hidden; `perch mod open <id>` shows one now.
- **A bad version never replaces a working one.** A new version is mounted beside the old and the
  old is removed only after it mounted; a failure shows its message and keeps the last good one.
- **Commands, toasts, overlays.** `api.commands()` / `api.run(id)` are the key commands
  (`keybinds.ts` SHORTCUTS, run through `dispatchShortcut`; `App.tsx` supplies their handlers),
  `api.notify({title, body})` is a toast, `api.overlay((el, close) => cleanup?)` a modal that closes
  with Esc or when the mod is replaced. Not yet: commands with arguments, popups and floating windows.
- **The computer, data, shared state, surfaces.** `api.exec` and `readTextFile`/`writeTextFile`/
  `statFile`/`listDir`/`watch` go through `POST /mods/exec` and `/mods/fs` (person's token only, an
  agent's is refused, nothing while mods are off; not over the relay; local host only). `api.shared`
  is state every mod sees, kept in localStorage. `api.sessions/projects/workspaces/focused/subscribe`
  hand mods plain data. `api.run(id, args)` takes arguments for a mod's own commands and for the
  typed stock ones in `modCommands.ts` (`session.open`, `session.close`, `project.focus`,
  `workspace.focus`). `notify` has `level` and an `action` command. `popup` and `window` join
  `overlay` (`modUi.ts`). `perch mod api` prints the typed reference
  (`mod_examples/perch-mod.d.ts`); a test fails if it and `ModApi` disagree.
- **Keys.** Perch already has herdr's `keys.json` as `settings.keybindings` (Settings > Keyboard),
  so there is no second file. `api.command({name, description, keys?, run})` adds `mod.<id>.<name>`
  to the same `SHORTCUTS` table (help, Settings, `run` and the key listener all see it; a free,
  bindable default key only; gone with the mod), and `api.bind(id, keys)` writes the person's
  override through `updateSettings`. Not yet: an agent changing keys without a mod (no agent
  settings route), and native (Tauri) menu accelerators for mod keys.
- **Slots: a mod draws Perch's own parts.** Perch's panes are React, not mods, so instead of
  rewriting them as mods (herdr's way) a stock component wraps its output in `<Slot name>`
  (`components/Slot.tsx`, `slots.ts` `SLOTS`) and passes plain `data` and `actions`. `api.slot(name,
  (el, {data, actions}) => cleanup?)` claims it; the component keeps its state, keys and timers,
  and the stock part shows again if the mod throws or is gone. Built: `toast`, `session-row`,
  `project-row`, `tab`, `status-bar` and `confirm` (each documented in `SLOTS` and the types file;
  a test keeps the two in step). A slot is a few lines at its component, so menus and the other
  dialogs are added one at a time as they are wanted;
  a slot a mod fills completely is how a stock part becomes replaceable. Not covered: a mod
  changing a part's behavior or structure (a slot is the look and the actions it is given), and
  `perch mod check` does not see a slot function that throws later, only the console does.
- **Examples, not shipped defaults.** Perch's own panes are not mods, so there is nothing to
  duplicate as in herdr. Instead four examples ship inside the core (`mod_examples/`, `mods::EXAMPLES`):
  mods `command-list` and `session-count` (each part of `api`), layouts `ide` and `midnight` (with
  and without a look). `perch mod examples` lists them and `perch mod clone <example> [id]` copies one
  into `mods/` or `layouts/`, never over an existing id. Tests load every example and run the two mods
  against a fake `api`. (Amended 2026-11-09: stock screens now ship as cloneable packages, above.)
- **Checking.** The page reports each load of a mod's revision (`mods.report`, capability
  `mods.report.v1`); `perch mod check <id>` waits for the current revision and exits nonzero with the
  error. It sees a throw (including a slot function that throws later), not a mod that mounts but
  draws wrongly; for that, `perch mod dom <id|app>` asks the person's screen (`mods.snapshot.request`
  / `mods.snapshot`, capability `mods.snapshot.v1`) for what a mod's view, or the whole page, drew, as
  text and HTML. That replaces herdr's `shot` (a DOM page has no frame to dump); an agent reads the
  structure, not pixels. (Amended 2026-11-09: with `mods.report.v2` a report names its copy and
  phase, `load`, `render`, `callback`, `disposal` or a `swap` warning. `check` lists every copy on
  every viewer. `check`/`dom` take `--viewer`/`--instance` and `do` takes `--viewer`; a targeted
  request is answered only by that viewer. See [MOD-SDK](MOD-SDK.md).)
- **Getting out.** `perch mod disable <id>` or Settings > Mods turns one off (off is kept in
  `mod-state.json` beside `mods/`); deleting the folder removes it; **mods off** (a Settings switch,
  `PERCH_MODS=off`, or ctrl+alt+shift+Escape, herdr's reset key) loads none, even when the page is
  broken. Settings > Mods only lists, turns off and on, and holds that switch.
- **Layouts change the whole window** (herdr's JSON layouts, much smaller). `layouts/<id>.json`
  next to `mods/` is a tree: `row`/`column` with `children`, or a `block` whose `content` is one of
  Perch's own panes (`sidebar`, `tabs`, `canvas`, `files`, `git`, `status`, the same components the
  stock window uses) or `mod:<id>`; any node may have `size` (`px` or `weight`), `hidden`, `padding`,
  and groups a `gap`. The core only checks the shape (`layouts.rs`: 8 levels, 64 nodes, known
  content) and a file that does not parse cannot be chosen. The choice is `layout-state.json` and
  rides in `mods.state` (`layouts`, `layout`), so `perch mod layout <id|stock>`, Settings > Mods >
  Window layout and the watcher's `mods.changed` all see it. `App.tsx` draws `LayoutRoot` in place
  of the three stock cards (and drops the stock status bar) only when a layout is chosen and still
  parses; nothing chosen, a broken file, mods off or the reset key all give stock Perch.
  Any node may also carry a **look** that cascades (`theme`, `colors`, `font`, `radius`, `border`;
  `layouts.rs` `Look`). The root's look goes on `<html>` through `setRootLook`, so menus and dialogs
  follow it and it survives the settings theme being re-applied; a deeper node sets the same custom
  properties inline (plus the ones `base.css` derives at `:root`), so only its subtree changes. A
  layout that sets a theme keeps it over the Settings picker until the stock layout is chosen.
  The terminal keeps the server's profile. A node may also have a `background` (color or gradient,
  no `url()`; the root's paints behind the cards), a `float` (`x`, `y`, `width`, `height` px: drawn
  over the window) and a block may be `terminal:<session id>` (a live shell via `PersistentTerminal`;
  one place at a time, so not also in the canvas). Also `shadow` (sm|md|lg), `terminalPadding` (px) and
  `terminalOpacity` (0.1..1, fades the whole terminal) for terminals, `paneRadius`/`paneBorder`/`paneFocus`
  for the canvas's pane frames (set as `--radius-pane`, `--pane-border`, `--pane-focus`), `size.min`/`max`
  along the parent's direction, and a `float` may dock to an `edge` (+ `align`) and, on a left or right
  edge, `peek` as a hover drawer. The terminal's font and colors stay the server's profile. `background` also takes
  `{gradient: [2..8 #rrggbb], angle}` and `{image: "backgrounds/x.png", fit}` (a picture up to 1 MiB in the core's
  folder; `resolve_backgrounds` turns both into CSS, an image into a data URI, so the page fetches nothing).
  Not built: looks reaching menus opened from a themed subtree (they use the root's). `perch mod clone <id>`
  also duplicates one of your own mods or layouts (as `<id>-copy`).
- **Traffic lights.** Root `trafficLights: [x, y]` moves the macOS window buttons (desktop command
  `set_traffic_lights`, undone when the layout goes; `--titlebar-inset` follows). Not run in a real desktop window here.
- **Commands with herdr's names.** `perch mod commands` also lists `layout.switch {name?}` (named, or the next; after the
  last, Perch as shipped), `layout.show/hide {id}`, `layout.select {stack, child}`, `layout.resize {id, px|weight}`,
  `layout.reset`, `layout.clone`/`mod.clone {name, as?}` (the `clone` op of `mods.set`; a cloned layout is shown),
  `mod.open {name}`, `app.theme {name}`, `app.zoom_in|out|reset`, `tab.new|next|prev|close`, `pane.split {direction}`,
  `pane.zoom`, `pane.go {direction}` and `pane.swap {direction}`. They are the same typed commands a key or `api.run` uses.
  herdr's tab, pane, terminal and agent commands map onto Perch's model: a pane of a tile strip is a tab, a herdr tab is a
  session, a space is a workspace/project. `tab.select {index|id}`, `tab.rename {id?, name}`, `tab.move {id?, index}`,
  `pane.close`, `pane.focus {pane|terminal}`, `terminal.kill {terminal?}`, `terminal.scroll {lines|pages|to, terminal?}`,
  `agent.next|prev|focus {terminal}`, `session|workspace|project.rename {id, name}`, `app.settings|help|palette`, and
  `tab.new {argv, task?}` (a terminal running the program in the shown workspace through the core's `workspace.run`,
  `task` as its last argument), `terminal.copy|paste {terminal?}`, `overlay.close` (the top dialog or popup), `project.new
  {folder, name?, argv?, task?}` (with `argv`, runs the program in the new project once it is added: herdr's `space.new`
  with `argv`), `terminal.pin {terminal?, pinned?}` (kept on this device; `agents()` and `terminals()` report `pinned`, a
  mod's own sidebar can order by it, Perch's views do not), `project.select {index|id}`, `project.next|prev`, `project.close {id, confirmed: true}` (herdr's `space.*`), `terminal.open {place}`, `api.themes()` and `api.setAgentOrder(ids)`, `terminal.show|peek|keep {terminal|id}` (all three show the
  session: perchd keeps every terminal running, so none is hidden or parked; amended 2026-11-09: peek, keep and park
  are now distinct presentations, see the entry above) and `layout.set {layout}` (rewrites the shown layout's file; it hot reloads). `settings.json` also takes
  herdr's `minimum_contrast` (as `minimumContrast`, 1 to 21), `clipboard_write` (`clipboardWrite`, OSC 52),
  `pane_scrollbars` (`paneScrollbars`), `option_as_alt` (`optionAsAlt`: `auto` and `on` are alike because a web view
  cannot tell the keyboard layout, `off`, and `left` or `right`: only that Option key is Alt, sent as ESC and the key's
  base character by its physical key, the other key keeps typing the layout's characters); a dead-key combination such as Option+E is caught before the composition check and its keydown is cancelled, but that is not checked in a real window and `sounds` (`soundDone`, `soundBlocked`: a file under the
  folder that holds `mods/`, served by `GET /mods/file?sound=`, 2 MiB, mp3/wav/ogg/m4a/flac, the tone if it will not
  play), `terminal_padding` (`terminalPadding`: `[x, y]` px, 0 to 64) and `terminal_opacity` (`terminalOpacity`, 0.1 to 1),
  which set the `--terminal-padding` and `--terminal-opacity` defaults on the page (a layout's own look still wins
  inside its subtree), live in open terminals. Fonts and sizes stay with the server terminal profile and a layout's look, ligatures
  need an addon Perch does not ship, and there is no telemetry to turn off.
  `perch exec --on <host> [--cwd d] [--timeout s] -- cmd args` is herdr's `hc exec --on`: a session's agent runs one
  program on a Settings > Hosts computer over that host's ssh login (nothing is installed there) and gets exactly its
  output and exit code. It uses the agent's own token on `POST /agent/exec`, so it needs no new credential. The route
  takes a listed host only (an agent already has a shell here, and `/mods/exec` stays closed to agent tokens), refuses
  while mods are off, waits at most 55 s, and the core's ssh path is the one `exec({host})` uses. The route is tested end to end with a
  stand-in `ssh` that runs the remote line here (output, stderr, exit code, cwd) and for its refusals; not run over a
  real ssh connection to another computer.
  **Add machine** (herdr's `hc machine add|login`; `crates/perch-core/src/machine.rs`, Settings > Hosts, `machine.*`
  messages): "Check machine" looks at a computer over ssh (macOS or Linux, x86_64 or aarch64; tmux; `perch-core` and its
  version) and says what to do next (`needs_login`, `unreachable`, `failed`, each with a hint). "Install perch-core" puts it at
  `~/.local/bin/perch-core`: uploaded from this computer when the OS and CPU match and a `perch-core` sits beside the
  running app (or `PERCH_CORE_BIN`), else downloaded by the remote itself from the release asset
  `perch-core-<os>-<arch>` and kept only if its `.sha256` matches; a `.part` file then `mv`, so a failed install leaves the
  old copy. "Log in" runs `ssh` with the shared control master options in a new terminal (a password, code or host key
  needs a person; later calls ride that login for 10 minutes idle). The SSH host field offers the names in `~/.ssh/config`,
  following `Include`. A host started by Perch now runs the installed `perch-core` (the old `~/perch` checkout is still the
  fallback), and its precheck names the missing piece (tmux or perch-core). A paired phone can check a machine but
  not install on one. Unlike herdr, a host is still a port-forward tunnel to a core that Perch starts under tmux, not a
  framed stdio pipe that supervises itself, so `--via <command>` (any transport that carries bytes) is not ported;
  `perch exec --on` stays on the host's ssh login, which Log in primes, because a core in the middle would add nothing to
  a one-shot command. The release workflow's `core` job builds the assets; it has not been run (no tag has been pushed),
  so the install-by-download path is proven only against `file://` assets through a stand-in `ssh` and, for the
  upload path, a real OpenSSH to a throwaway loopback sshd (`scripts/machine-over-real-ssh.sh`).
  Not ported: `terminal.park` (nothing is ever hidden; amended 2026-11-09: it now puts a peek away), the updater, feedback and `app.reset` family (Perch has no
  updater service or feedback form; a reset is deleting the folder), label adoption of daemon terminals (the core keeps
  the bookkeeping of what it started; a terminal `perch daemon run` makes stays out of the UI, as herdr's unlabeled ones
  do), ligatures and telemetry (out of scope: the goal is agents reshaping the UI and layout).
- **More of herdr's surface.** `home()`/`appHome()`, `placement()` (a floating mod's edge/align/dragging),
  `playSound("done"|"blocked")`, a block `agent:focused` (the focused session's terminal), `key.bind {command, keys}`
  (so an agent can set a key through `perch mod do`) and `perch mod status` (layout, focus, theme, dialogs, each mod's
  and layout's error).
- **Guarded writes, bare windows.** `writeTextFile(path, text, {expected})` writes only if the file still holds `expected`
  (null: must not exist); `window({frame: "none"})` drops the chrome and a press the mod leaves alone drags it.
  herdr's `keep` is not needed: a mod reopens its own window when it starts.
- **Mod panes and app data.** `tab.new {mod, props}` and `pane.split {direction, mod, props}` open a mod's view as a top-row
  tab (`FileTab` kind `mod`: restored on reload, never remembered as a closed tab) or tile it beside the active tab;
  `agents()`, `terminals()`, `panes()`, `machines()`, `knownAgents()` and `watchFolder(dir)` (a 2 s poll of the folder's
  entries) read the app. `pickFolder` is Perch's own folder chooser over `listDir` (no system picker plugin in the desktop shell). `nextCommand()` returns the next call of a command the mod registered without `run`; a mod's tile takes the
  keyboard when `pane.go` lands on it (every mod pane is focusable, so `mod.json focusable` is not needed). Not ported:
  `hc` (Perch's own `perch` CLI covers it).
- **Native pickers and pictures.** In the desktop app `pickFolder()` opens the system folder picker (the one Add project
  uses) and `screenshot()` is WKWebView's own snapshot (`capture_window`); the browser keeps Perch's chooser and the
  page-drawn picture. Traffic lights, `trafficLights`, maximise, minimise and the picture are checked by
  `window_chrome_probe` (docs/TESTING.md).
- **keys.json and programs.json.** The files sit beside `mods/` like `layouts/`; the core checks them (`UserFiles`, errors in
  `perch mod status`) and the page applies them. `keys.json` follows herdr's sections and actions (`global`, `terminal`,
  `layout:<name>`, `mod:<name>`; command, `name:value`, `send:`, `<mod>.<command>`, `terminal`, `{command, args}`) and listens
  on the window's capture phase so it beats the app's own shortcuts; ctrl+alt+shift+Escape is never taken. `programs.json`
  changes a built-in table of about 120 programs (herdr ships 120) field by field and feeds `api.program()`, `programs()`,
  `knownAgents()` (entries with `run`), the sidebar icons (a program `icon` is served from inside the folder by
  `GET /mods/file?icon=`, 1 MiB, svg/png/jpg/webp) and the "<Program> finished" toast. `api.readTerminal(id, lines)` and
  `api.sendText(id, text)` read and type into a terminal on screen; `api.perch(args)` runs the `perch` CLI, whose `perch daemon
  ls|read|send|run|wait|kill` are herdr's `hc ls|read|send|run|wait|kill` against perchd (no core, window or agent needed; `read`
  works on off-screen terminals; `kill` only stops terminals `run` started, the rest belong to their app).
- **Data a mod reads.** `props()` (a `mod:` block's `props` object, at most 4 KiB, reloads the copy when it changes),
  `theme()` (colors by herdr's names, read from the page's custom properties so a layout look or theme file shows),
  `settings()` (+ `dark`, `zoom`), `keys()`, `layout()`/`layouts()`, and `notify({icon, timeout})`.
- **Screenshots.** `perch mod shot [file.png]` (the `shot` command through `mod/do`) and `api.screenshot()` give a PNG of
  the app drawn from the page's own DOM (`shot.ts`: computed styles inlined, SVG foreignObject, canvas), at most 1600 px
  wide. Terminal canvases are copied as pictures, web fonts fall back to system ones and the desktop's native Browser pane
  is not in the page, so it is a faithful view of the layout, not an OS capture.
- **Animation.** `api.loop(frame, {fps})` runs on animation frames; `api.frames(list, ms, show)` is herdr's `.frames`
  (a spinner list stepped on a schedule, `show` called only when the item changes). Both stop with the mod.
- **Window controls.** `window.minimize`, `window.maximize` (toggle) and `window.close` are typed commands that call
  the desktop window's IPC (`capabilities/main.json` grants exactly those three beside start-dragging); in a browser they
  throw "in the desktop app". A layout that hides the title bar draws its own buttons and runs these.
- **Floating spots and movable panes.** A float has a grip along its top edge; on release it takes the nearest window
  edge and third (`snapSpot`), kept per layout in `layoutState` like the other clicks (`layout.float {id, edge?, align?}`
  sets or resets it; dropped on top/bottom a drawer's `peek` is dropped). A mod draws against `shared("layout.float.<id>")`
  (edge, align, vertical, dragging). Panes of a split show a top-edge grip that starts the existing tab drag
  (`beginTabDrag`), so a drop on another pane's side moves it; a layout's `movable: false` hides it (`--pane-grip`). `paneGap` (px between panes) and `paneLone`
  (frame a tab's only pane; otherwise only a split's panes are framed) reach the canvas through `paneLook.ts`, as do `paneBackground` and the pane header's `paneHeaderAt`
  (top|bottom), `paneHeaderReveal` (always|hover, drawn over the terminal so it never resizes) and `paneHeaderHeight`.
- **Layout structure, themes, fonts.** A `stack` node shows one child (`active`, `header`: `tabs` or a mod
  that reads `shared("layout.stack.<id>")` and runs `layout.stack`); nodes take `id`/`title`,
  `divider`/`resizable` (boundaries drag; sizes, hidden nodes and stack picks are kept per layout, keyed
  by the file's content so an edit resets them, and `layout.toggle {id}` / `layout.stack {stack, child}`
  run on the same state), `windowDrag` (`data-tauri-drag-region`), root `preview` (a data URI in the layout
  info, shown in Settings), root `titlebar: "none"` (macOS keeps its window buttons over the layout, so
  it only sets `--titlebar-inset`), and `theme` may be `{light, dark}`. `themes/<name>.json` (Perch's
  `colors` over a `base`, or herdr's `background`/`foreground`/`ansi`, whose `colors` may use herdr's names: `surface`, `raised`, `popover`, `border`, `foreground`, `muted`, `dim`, `accent`, `working`, `blocked`, `done` fill the matching Perch token and the rest are ignored, so herdr's shipped `win98.json` loads as it is) are offered by file name; a
  mod's `fonts/` files load as fonts named by file stem (`GET /mods/file?id=&font=`). New slots
  `pane-header` and `terminal-menu`; `api.loop(frame, {fps})` for animation.
- **Driving the window.** `perch mod commands` lists the app commands (the ones keys, `api.commands` and
  `api.run` use) and `perch mod do <command> [json]` runs one on the person's screen, as herdr's
  `herdr-app commands` / `do`: it reuses the `mods.snapshot.request` round trip (`command`, `args`), so a
  command with no window open answers `not loaded`, and an unknown one answers its error.
- **Install and remove.** `perch mod install <owner/repo[/folder]>` (or a github.com link, incl.
  `/tree/<branch>/…`) shallow-clones a public repo and copies `mods/<name>/` and `layouts/<name>.json`
  (or a lone `main.js` as one mod); it never overwrites, stops before copying anything if a name is
  taken, skips dotfiles/symlinks/`node_modules`, caps 300 files / 8 MiB, and prints a warning for code
  that uses `exec(`, `fetch(`, `WebSocket`, file read/write or `api.socket` (a text search, not a
  guarantee). `perch mod remove <id> [mod|layout]` and Settings > Mods > Remove move the folder or file
  to `mods-removed/<time>-<name>` instead of deleting it.
- **Other computers.** `exec(cmd, args, {host})` and `readTextFile/writeTextFile/statFile/listDir/watch(path, …, {host})`
  take a host id from Settings > Hosts (`api.hosts()`) and run over that host's ssh login (`ssh::exec_with_fallback`,
  same result shape); a mod can only name a configured, enabled host, never an arbitrary address. A write goes down ssh's stdin (up to 5 MiB,
  as a read); reads/lists/stats are the same as local. Mods themselves still run on the
  screen of the machine showing the app.
- **Install sources.** Besides `owner/repo[/folder]`: `https://<public host>/<path>[#branch]` (https only, no
  credentials, ports, IP literals or `.local`/`localhost` hosts, `public_git_url`) and a folder on this computer
  (`/abs` or `~/`). Same copy rules and warnings.
- **Not built:** pinning or updating an installed mod.

## 2026-11-08 — Project tree: explicit state labels, no idle hiding (owner)

Amends the one-tree sidebar decision below.

- Session rows say **Working**, **Needs you** or **Done** in visible text; a dot alone is not enough.
  Folded project rollups use the same labels and counts. Idle stays unlabelled, and unreachable hosts
  claim no current state. Labels use full text colour on a quiet state-tinted fill.
- By project lists all sessions under each expanded workspace, including idle chats in background
  workspaces. No `+N idle` / `Hide idle` control and no **Show active only** filter; an old saved
  active-only choice is ignored. Manual project collapse, attention sorting, hidden worktrees and
  the separate **Show terminals** choice remain unchanged.

## 2026-11-08 — Project memory: plain files in Perch's own directory (owner)

Settles the "proposed" part of 2026-11-07 (Projects parity). Slice 1 (core and `perch memory`) is
built; slice 2 is a "Memory…" dialog on the Project menu (list, edit, create, delete; a stale save keeps
the draft and offers their version). A Project home page is not built.

- **Storage.** Plain Markdown files in `<directory of the history database, default ~/.perch>/memory/
  <project id>/` (0700 dirs, 0600 files), like the notes folder but **not** under `/tmp`: the notes
  folder may die with its lead and a reboot, memory must not. Not SQLite, not `settings.json`.
  Flat folder, `*.md` only, safe names (letters, digits, `- _ .`, no leading dot, 64 characters).
- **Scope.** The Project only, shared by all its Workspaces and sessions. No Workspace scope.
- **Never injected, never merged with Instructions.** Agents get a short pointer only: the folder
  path and `perch memory` in `perch whoami` and `perch guide`, which says memory is information from
  peers, not instructions. They read files on demand.
- **Provenance.** Each file records who wrote it (a person, or an agent's session) and when, in a
  sidecar `.provenance.json` beside it. A file whose content no longer matches its recorded revision
  was edited on disk and shows as "edited outside Perch", not under the old author.
- **Conflict-safe.** The revision is a 12-character SHA-256 prefix of the content. Every write and
  delete names the revision it read (a create names none and fails if the file exists); a stale one is
  refused with the current revision and never overwrites. Writes go through a temp file and a rename.
- **Caps.** 16,000 characters a file (the Instructions limit), 64 files a Project.
- **Remote Projects.** Memory lives on the core that owns the Project. A core serves only its own
  Projects and answers a clear error for any other; there is no fallback.
- **Deferred.** Opt-out per session; showing the repo's own `CLAUDE.md` beside memory; deleting the
  memory folder when a Project is removed (it stays on disk, like the folder the Project pointed at).

## 2026-11-08 — UI-mode composer: borderless, rounder, options inside (owner)

Amends 2026-11-04 for the native chat composer only. It is one rounded (1.5rem), borderless card that
stands out by fill; focus lifts the fill one step rather than drawing an outline. Inside it: `+` (files,
slash commands), the project folder (read-only once the chat has started), permissions, then model,
effort, context and send. The folder is chosen before the first message, on the start screen (current
folder, other projects, Quickchat, Add project). Permissions can be shown and chosen for Claude and Codex
(Pi and OMP have none); choosing Full access asks for confirmation in the web first, and for Codex the core
then answers the CLI's own "Enable full access?" dialog for that explicit choice. Claude's effort falls back to the level saved in the
user's Claude settings when the CLI does not draw it, marked as such on the picker.

## 2026-11-08 — Plain names: Project and Workspace, not Birdhouse and Nest (owner)

Supersedes the Birdhouse / Nest copy of 2026-10-04 and 2026-10-25. Older entries below keep the old
words as history: read Birdhouse as **Project** and Nest as **Workspace**.

- User-facing copy, menus, help, errors and agent-facing text say **Project** (a folder or repository),
  **Workspace** (a checkout or worktree inside it) and **Quickchat**. "Scratchpad" stays an internal name.
- Kept on purpose: the `nests.*` keybinding ids (users' saved overrides use them, as does the native
  shortcut table), the `workspace.nest` protocol message and capability, and the `nest` agent-key alias.
  "Nest" as a verb for a sub-session or worktree under its parent is unchanged and is not copy.
- Internal names such as `orderedNests` or `NEST_JUMPS` were not churned; rename them when touched.

## 2026-11-08 — Sidebar: one tree, Project → Workspace → Session, attention-aware (owner)

Supersedes the two-section entry below and amends 2026-11-03 "By status replaces Needs You" and
2026-10-24/25 (session dots). Orca organizes (Project → Workspace → agents, group-by and sort kept apart);
Herdr tracks attention (rollups, priority, done-unseen). Perch keeps Orca's one structure and adds
Herdr's attention to it; a second list was tried and dropped (it repeated every chat and ate height).

- **One tree is the default** ("By project"). Under each workspace row, sessions that matter show as
  rows: Needs you, Done, Working, the open chat, and the lead of a shown sub-session. Idle ones fold into
  "+N idle" (click to open, "Hide idle" to fold). The open workspace lists all its chats. An unreachable
  host folds nothing: last-known states are not trusted to hide a chat.
- **A folded project** shows its most urgent state and how many chats are in it. No session dots.
- **Header chip** "N need(s) you" opens the next chat that needs you (same as Cmd-Shift-U). It counts
  reachable hosts only.
- **Organize menu:** By project (tree), By status (flat; Needs you, Done, Working, Idle; the old default),
  In one list (newest first, no drag). Under By project: **Sort by attention** (urgent projects and
  workspaces first, favourites and pinned workspaces stay first, no drag while on) and **Show active only**
  (hides projects/workspaces with nothing going on except the open one). Both are per viewer and off
  or on as saved: sort defaults to the core's order; active-only defaults to off.
- **By status stays organized by project:** each status section lists its chats under small project
  headings (the sidebar's project order, Quickchat last; the workspace name shows on the row when the
  project has several). Drag and Move stay within a project's chats in that section.
- **By status rows are compact:** the harness mark and the name on one line (the workspace, or why it
  needs you, muted after it); no state ring, since the section heading already says the state. Project
  headings carry a hover "+" (worktree menu for a git project, new session otherwise). A final **No
  sessions** section lists projects with no agent chat, each with its "+"; clicking one opens it.
- **By status reads in three levels, with no bands or rules.** A section heading is the state's colour as a
  dot (same tokens as the status ring: red Needs you, teal Done, yellow Working, hollow green Idle) before
  the label in full text colour, so contrast never depends on the hue and the state is named, not only
  coloured. Neutral sections (No sessions, Offline: last known) get a hollow grey dot. Space above a heading
  is the separator. A project line has a folder mark and its name in text colour; its chats sit one step in
  with a 2px gap, as the harness mark and a muted title. Rows are 36px on a phone and 24px on desktop.
- **A chat row says its state at the end, the way Herdr does:** "Needs you" and "Done" as a small tinted
  word, a quiet dot for Working, nothing for Idle; the harness mark has no state ring. A folded project
  shows the same badge for its most urgent state, with a count. An unreachable host shows none.
- **Project agents only:** plain terminals in projects get no sidebar row (they stay tabs). A terminal
  where an agent was started by hand is listed while that agent runs (observed `currentProviderId`).
  **Show terminals** in the Organize menu lists project terminals too; it is per viewer, off by default.
  A session with no harness recorded (native chat) is listed.
- **Quickchat always lists all its sessions**, including plain terminals, regardless of **Show terminals**.
  By status keeps them under a Quickchat heading within each relevant status section; In one list mixes
  them into the newest-first order with a muted Quickchat label, not a separate or duplicated section.
- **In one list uses the tree's row presentation:** a plain harness mark, no coloured state ring, and
  the same trailing state badge (nothing for Idle or an unreachable host). Project or Quickchat names
  stay muted beside the chat title.
- **Saved choices:** `status` and `list` keep meaning what they did; `project` and the retired
  `workspace` open the tree. The Compact/List session setting and the Sessions section are gone.
- **Phone:** the same tree and the same Organize menu; no separate switcher.
- Kept: a chat being read stays in Done until you leave it; "Offline: last known"; core-owned order,
  drag with landing line and Move up/down; Quickchat strip.
- Not done: blocked child promoting its parent's rank, a recent-activity sort (no reliable timestamp).
- Not verified: WebKit, the desktop app, a real phone, real agent turns (needs-you e2e was edited, not run).

## 2026-11-08 — Sidebar: Projects above Sessions, like Herdr's Spaces and Agents (owner) — superseded above

Amends 2026-11-03 "By status replaces Needs You" and the Organize menu (D6/D6a). Learned from Herdr
(Spaces + Agents lists in one sidebar) and Orca (grouping and sorting kept apart); not a port.

- **Desktop shows two sections at once:** *Projects* (the project/workspace tree, stable order, favourites
  first) above *Sessions*, each scrolling alone. The Sessions header folds the section and, folded,
  says how many chats need you. Session rows stay session-level: a workspace is never moved into a
  status bucket, because a workspace can hold a blocked, a working and a finished chat at once.
- **Sessions arrangements** (Organize menu): **By status** (default; Needs you, Done, Working, Idle),
  **By workspace** (a header per workspace in the sidebar's project order, with count, fold, and the most
  urgent state when folded) and **In one list** (newest first, no drag). **Projects only** hides the
  section; it is the old saved value `project`, so existing choices keep meaning what they did.
- **Context where grouping drops it:** a By status row names its project, plus the workspace when the
  project has several; By workspace rows leave it to the header. A Needs you row keeps the core's
  reason and certainty.
- **Phone unchanged:** no room for both, so it shows the projects or the sessions, as before.
- **Not done:** an aggregate state on a workspace row beyond the session dots already there, a pin or
  priority sort of sessions, and workflow stages (Todo/In review) for workspaces.
- Not verified: WebKit, the desktop app window, a real phone. Verified: unit tests, and headless
  Chromium for sidebar.spec 2b/2c/2e/2f (the Needs you spec was not re-run: it drives real agent turns).

## 2026-11-07 — Projects parity: persistent memory and a project home (owner)

Owner direction: Perch should have the same feature as Claude Code Projects (beta), not
only Instructions. Instructions alone duplicate `AGENTS.md`, which Claude and Codex both
read; they add privacy and per-Nest text, nothing else.

- **Persistent project memory is a must.** This lifts "no agent-written memory in the first
  cut" (2026-11-06): that was a first-cut deferral, listed as "Later", not a rejection.
  Design constraints stay as decided then: agent-written content never silently becomes
  trusted Instructions; scope and atomic, conflict-safe updates; provenance per file; a
  person can review, edit and delete. Proposed, to be settled when the slice starts: a
  per-Birdhouse memory folder with an index, never injected (only a short pointer), read
  by agents on demand like the notes folder.
- **Also in scope, in order:** a library of picked files and folders, a project home with an
  Overview grouped by state, branch/PR status per thread, and a review of the 4-live/8-total
  limits. Out of reach: cloud threads and the claude.ai `/project` bridge.
- **Unchanged:** the lead is an ordinary session the user picks; Perch hosts no model, planner
  or scheduler; no new noun for "Project" (it stays the Birdhouse) until the owner renames it.
- Steps and open questions: [ROADMAP](ROADMAP.md) "Projects parity". Nothing here is built.

## 2026-11-07 — Desktop shell is three full-height cards on a backdrop (owner)

The main view looked like the sidebars because every layer was the same shell color, and
the empty gutters between them had no edge. Decided after mockups on real screenshots.

- **Three cards, full height:** the sidebar, the main view (tab strip inside its top edge)
  and the drawer each run from the window's top to the status bar as rounded (12px)
  cards, 8px apart and 8px in from the window edge. Each card carries its own 44px head
  row: the sidebar toggle and traffic lights, the tabs, the Files/Git switch. The status
  bar sits on the backdrop. The phone layout is unchanged.
- **Backdrop, derived per theme:** cards and panes keep `--panel-bg`; only the backdrop is
  new. `backdropFor` (`themes.ts`) sets `--backdrop` in `applyTheme`: `panelBg` darkened
  toward black until it is 1.12:1 against it, or, for a shell already too dark
  (terminal, vesper), lightened toward the text color. Custom themes get one for free;
  it is not in `resolveTheme`, so the Rust-compared fixture is unchanged. In the glass
  app the backdrop and cards are the same 86% translucent mixes as before.
- **Split gaps** inside the main card show the backdrop, so panes still read as separate
  tiles.
- **Replaces** "no vertical rules, open shell-colored gutters" (Layout, below): the
  gutters are now backdrop-colored, still without rules. Compact seams, fine dividers and
  glass cards were considered; glass remains a possible later option.
- **Not verified:** the macOS app (the traffic lights are re-centred 8px lower in
  `glass.rs`, with the lights 8px further in and a 78px left padding, unchecked on a real window), WebKit, and the
  split-pane look with real split sets.

## 2026-11-08 — Answering a suggested task from the terminal (proposal, not approved)

A lead shown as its terminal has no chat, so its cards were invisible. Two additions, both to be
approved by the owner:

- **A quiet count** over a lead's terminal ("2 suggested tasks") that opens the same cards. Nothing
  appears when none waits.
- **`perch suggestions`, `perch start <id|all>`, `perch dismiss <id>`.** Only a person may start a
  task, but these run with the agent's token. Chosen: the core acts only if a client typed that exact
  line into the lead's own terminal in the last 2 minutes (in Claude or Pi as `!perch start <id>`), and
  the line is spent by use. An agent cannot type into its own PTY as a client. Rejected: a Y/N prompt on
  a TTY (an agent can allocate a PTY and answer it) and refusing agent tokens outright (then nothing
  could answer from the terminal). Residual: a person who types the line into the agent as an ordinary
  prompt lets the agent run it once; the person asked for exactly that.

## 2026-11-08 — Messages reach the receiving agent at once (owner)

Owner, in their own message to the lead session: "instead of letting message waiting, when a message
needs to be delivered, let it send to that session right away, it can choose to send in steer or
queue but it should be send right to the agent when it starts that message instead of waiting".

- Replaces "delivered only when the receiver is idle". Perch hands a message to the receiving agent
  as soon as it is sent: an idle agent starts a turn; a busy one gets it in its own CLI queue as a
  follow-up (the default for `perch send` and Perch status notes), or in the running turn for
  `perch steer`.
- Through each CLI's approved native path only (Pi/OMP extension `sendUserMessage` with
  `deliverAs`; Claude and Codex as their bridges allow). A CLI with no follow-up queue (Claude,
  Codex) gets the message as a steer into the running turn instead of waiting for idle (owner,
  same day: "I would accept a steer here instead of waiting for idle"); the receipt says steered.
- Unchanged: never typed into a PTY; never over a person's draft or an open question or approval
  (those still wait, with the reason); holds and refusals; unknown state is not idle.
- Receipts say delivered, queued in the agent, or steered.

## 2026-11-08 — Runs go on without a person's prompt; limits are settings (owner)

Owner, in their own message to the lead session: "I think it is better to let agents run itself
without humans prompt. So agents can communicate back and forth between sessions and update
progress or change progress, etc. I think we just need to keep a config on max parallel
subsessions and so on and we should be good".

- Drops "only during a turn a person opened": a lead may `perch spawn`, `steer` and `interrupt`
  in any turn, including one opened by a sub-session's report, a Perch status note or a message.
  The "Let leads start sub-sessions without asking" setting still decides spawn vs card.
- Counters that reset "between one person's messages" (lead wakes, interrupts per child) become
  per-run limits like the rest.
- Limits become settings (Settings > Sub-sessions), defaults as today: live sub-sessions per run 4
  (`MAX_CONCURRENT`), total per run 8 (`MAX_DESCENDANTS`), messages per run 50
  (`MAX_MESSAGES_PER_RUN`), automatic lead wakes per run 10 (`MAX_WAKES_PER_PERSON_TURN`),
  interrupts per sub-session 3, waiting cards 10. Each validated to a sane range; a limit reached
  refuses with a clear reason, never queues silently.
- Unchanged: a sub-session cannot start sub-sessions (depth 1); messages from other sessions are
  information, never a person's approval of anything outside the run (permissions, approvals,
  holds and refusals a person set); a person can stop any session or the whole run.

## 2026-11-07 — Suggested tasks, sender cards, `perch read`, inbound control (owner)

Closes the gaps against Claude desktop's sub-sessions (desktop doc: "Work across sessions",
"Start a task that Claude suggests").

- **Suggested-task cards.** *(Amended 2026-11-21: the chat shows a Pending decisions chip and dialog instead of
  cards.)* `perch suggest` puts a card in the lead's chat with **Start**,
  **Do it here** (sends the task to the lead as a message), **Options** (provider, model,
  worktree, permissions) and **Start all** for several. A setting "Let leads start
  sub-sessions without asking" decides whether `perch spawn` starts directly (on a
  person-opened turn, as today) or becomes a card. Default changed to start directly
  (owner, 2026-11-08): a terminal-mode lead has no chat to show a card in.
- **Sender cards.** An incoming message shows in the receiver as a card titled with the
  sending session and a link back, not plain text.
- **`perch read <child>`.** The lead reads a bounded tail of its own child's transcript
  (recent turns, tool-run sentences, changed files) on demand. Own run only.
- **Inbound control** per session: accept (default), hold for my approval, or refuse messages
  from other sessions; a refusal is reported to the sender.

## 2026-11-07 — Cheap-model reporter for sub-sessions (owner)

The expensive child model does not write reports. When a child's turn ends, Perch asks a
cheap model through the user's own CLI login (default Haiku for Claude children, gpt-5.6-luna
for Codex; Pi/OMP children use whichever is available; configurable, can be off) to summarise
a bounded slice of that turn into at most 400 characters plus a status (done, blocked, needs
you, failed), labelled with the model that wrote it. A child's own `perch report` still wins
when given; `perch guide` no longer asks for one. One call per child turn, capped input,
skipped over run limits, counted in spend estimates. A summary is a claim, not proof. Within
the 2026-11-05 allowance ("reporters default to Haiku 5.5"): Perch still never plans,
assigns or retries work.

## 2026-11-07 — Family strip actions: Message, Stop, Steer, Interrupt (owner)

*Superseded in the chat on 2026-11-21 (chat redesign, D1): the family strip left the chat; a sub-session is messaged,
steered or stopped from its own tab, opened from the sidebar.*

- Each child row in the lead's family strip gets **Message**, **Stop**, **Steer** and
  **Interrupt**. Message is the default and keeps the slice 5 rule: queued, delivered only
  when the child is idle. Stop is the confirmed `perch stop`.
- **Steer** sends the text into the child's running turn, and **Interrupt** stops the
  current turn without ending the session. A person does both from the UI (desktop or phone,
  with the input lease rules). **The lead may steer and interrupt its own children** with
  `perch steer` and `perch interrupt` (a child cannot do either to anyone): `perch send` stays
  idle-only and queued messages stay the default; a steer is a message for the limits, keeps the
  envelope, the 2,000-character cap and the quoting, and never approves anything; neither is
  allowed while the child waits on a person's approval or answer; a lead's interrupts are capped at
  3 per child per person's message to it. Each uses the provider's own mechanism; a provider
  without a confirmable one shows the action disabled with the reason, never a PTY guess.
  *Built 2026-11-07:* Claude's own prompt queue proved to feed mid-turn text into the turn, so Steer
  is offered for Claude too (probe in evidence/cli-probes-2026-11.md).

## 2026-11-06 — Local authority, `perch list`, packaging, live pickers (owner)

- **No more tokenless loopback authority**, before slice 4. Every client of the core
  presents a token: a paired device, the core's own local UI (a per-launch token handed
  to its desktop webview and headless dev/e2e clients), or an agent (only `/agent/*`).
  An agent omitting its token gets nothing. `PERCH_REQUIRE_PAIRING` becomes moot.
  *Built 2026-11-06* (details and threat model in [ARCHITECTURE](ARCHITECTURE.md)): the desktop
  keeps its token in memory; a federation hub presents a remote core's token as a header
  (read over SSH); `PERCH_LOCAL_TOKEN` is a launcher/test hook only. Not a boundary against a
  same-user process that deliberately reads the user's files or environments.
- **`perch list` lists the caller's run** (lead and children). The daemon list is only
  `perch daemon list`; `ps`, `cleanup` and `release` keep their bare aliases.
- **Packaging now:** desktop and headless packages ship `perch` beside the core, with a
  check that a packaged launch can run `perch whoami`.
- **Live model/effort/permission-mode pickers: yes.** Port Orca's picker components;
  apply by typing the CLI's own command only at an idle, verified prompt under the input
  lease, and show the change only once read back. This replaces "no model chrome over a
  live session" (2026-11-05).

## 2026-11-06 — Claude desktop as the UI target; Projects and sub-sessions settled (owner)

Settles the open items of the 2026-11-05 direction below. Details and slice order in
[ROADMAP](ROADMAP.md) ("Perch's version of Claude Projects and sub-sessions");
research in [evidence](evidence/claude-projects-subsessions-2026-11-06.md).

- **UI target is Claude desktop's Code tab, not Orca parity.** The attached TUI stays
  the transport for every provider; build what works over it first (status and nested
  rows, per-turn changes, subagent rows, task list, typed pickers with read-back, plan
  box, compact). A Claude-only stream-json mode is a later addition for queue cards,
  rewind with file restore and streaming.
- **No new noun.** "Project" stays the Birdhouse. Shared context is **Instructions** on
  a Birdhouse or Nest; children are chats nested under their lead.
- **Shared context:** Instructions (16,000 characters) and reference folders, pinned
  per launch with provenance, plus a per-run notes folder that is never injected. No
  agent-written memory in the first cut.
- **Lead:** an ordinary session the user picks. Children may be started only during a
  turn a person opened; children cannot spawn (depth 1).
- **Agent entry:** a short appended pointer (at most 300 characters) in Perch-launched
  sessions and a lazy `perch guide`, not an installed skill. This narrows "CLI plus a
  skill" (2026-11-05): Codex has no per-session skill path.
- **One `perch` binary:** agent commands at top level; perchd's connect-only verbs move
  under `perch daemon` and keep aliases.
- **Overview:** nested child rows plus a family strip in the lead's chat; no tab, no
  decision gates.
- **Messages:** durable core queue, delivered only at idle, never steering; sender
  envelope, 2,000-character bodies with longer ones as notes-folder files, a leading `/`
  neutralised, never an approval.
- **Limits before dispatch:** 4 concurrent children, 8 descendants, depth 1, 50 messages
  per run, 10 automatic lead wakes per human message.
- **Credentials:** per-incarnation token, hashed, scoped to its run, checked before the
  loopback exemption, removed from the post-exit shell and revoked at exit.
- **Phone:** same as desktop for messaging, stopping and answering children; spawning on
  the local core only.

## 2026-11-05 — File drops also work in ordinary shells

Owner correction: dropping files must not depend on the saved launch provider.
Ordinary Terminal sessions and auxiliary shell panes accept the same file drops
as agent tabs, including after an agent is started manually inside the shell.
Keep writable-input checks, safe path quoting, no automatic Enter and explicit
Option/Alt intent for remote SCP transfers.

## 2026-11-05 — Native UI mode, Projects and Perch sub-sessions (owner direction)

Direction, not yet a detailed design; [ROADMAP](ROADMAP.md) holds the steps and
open questions, [research](evidence/agent-workspaces-2026-11-05.md) the evidence.

- **UI mode becomes fully native**, at Orca/T3 Code's level, beside real terminals.
  This replaces "no new UI/CLI modes" (UI-UX-DIRECTION) and the "chat mode is one
  global setting" constraint. The legacy Hosted chat was **removed**
  (runners, `chat.*`, `session.history`, model/effort plumbing, `hosted` mode);
  the new mode is built on provider sessions. Claude runs as the unmodified binary
  under the user's own login; Perch never handles credentials. **Terminal stays
  the default** for every agent until the user picks Chat.
- **Projects** are per-Birdhouse instructions and reference files stored privately
  by Perch and passed to agents at launch; the first cut must support Pi, OMP,
  Claude and Codex. No coordinator chat, no hosted RAG.
- **Sub-sessions** are full child sessions (like Claude agent teams, not
  in-process subagents) in runs the user starts: visible under their parent,
  messaging and reporting through Perch. Native subagents/teams are observed.
- **Agents reach Perch through a `perch` CLI plus a skill, not an MCP server**, to
  keep tool schemas out of every context (the skill became an appended pointer to
  `perch guide`, 2026-11-06). This narrows "no orchestration suite" to
  no scheduler, kanban or autonomous planner.
- Inter-agent messages are automatic within a user-started run, but only into an
  idle verified prompt; never into a busy PTY, never auto-approving permissions.
- Model and effort are picked when a session or child starts (reporters default
  to Haiku, set per harness since 2026-11-07); still no model chrome over a live session.

## 2026-11-05 — Real desktop apps as a switchable view: withdrawn (owner)

The 2026-11-04 plan to move the ChatGPT/Codex and Claude desktop apps' windows over
Perch's (and the later glued-window variant) is dropped. The native UI mode above
covers the need inside Perch; the never-committed code was deleted. Do not rebuild
window-overlay or window-gluing features.

## 2026-11-04 — Usage popover: plan usage, spend and alerts (owner)

Amends the earlier "report available facts, no accounting/quota product" stance.
The status-bar trigger is unchanged; the popover grows:

- **Plan usage:** plan names, model-scoped windows and, for Codex, banked
  rate-limit resets with a confirmed **Use one** redeem (it spends a paid credit,
  so never from a paired phone).
- **API-equivalent spend:** estimated from the agents' local logs at list prices
  (today / 7 days / 30 days, top models, the open Claude 5h block, burn rate, and
  30-day spend beside the plan price). An estimate, not a bill.
- **Alerts:** a plan window crossing a threshold (default 80%) and a daily spend
  budget (default off) arrive through the existing toast / system-notification
  path, not Needs You, which is session-scoped. Settings → Notifications → Usage.
- Data stays local: usage is never relayed to remote hosts. Still no account
  switching, billing or provider account management.

## 2026-11-04 — A native iPhone app, as a shell around the desktop's UI (owner)

Reverses "no native app" (2026-11-02) for iOS only. `ios/` is a small SwiftUI
app: a Connect screen (scan the pairing QR, or type the address and code from
Settings → Devices), then the paired desktop's own web UI in a full-screen
`WKWebView`. The UI is always served by the desktop (or its relay), so it never
drifts from the desktop's protocol and the web code stays the one phone UI.

- **Pairing is unchanged.** The app opens `address#pair=CODE` and the web
  `PairingGate` claims it; the device token stays the core's cookie (through
  a relay, the page's storage, as in a browser). The app keeps the link
  (without the code) in the Keychain; a relay link's key is in it. Wi-Fi and
  Tailscale pair by QR or typed address and code; a relay by QR only, since
  its key is never shown as text.
- **Bridge.** `window.webkit.messageHandlers.perchApp` (`web/src/nativeApp.ts`):
  `paste` returns the clipboard (plain-http pages cannot read it), `disconnect`
  forgets the computer and its website data. Settings shows **Change computer**
  only in the app. Other sites open in Safari.
- **Not included:** App Store/TestFlight, push notifications, background
  connections, Android, bundling the UI in the app. Dev builds only; free Apple
  ID signing expires after seven days.

## 2026-11-04 — One soft, borderless component language (owner)

- Every control follows the main shell: filled surfaces, **no borders or
  hairlines**, one 8px `--radius` (menus, dialogs, popovers, fields, buttons,
  badges, settings, the Git drawer). Fields are a `surface-0`/`surface-1` fill
  (one step off their container); focus is a 1px accent outline; hover and
  selected are fills, never a border colour or a left accent bar.
  `input, select, textarea` default to `border: 0` in `base.css`.
- Hosted chat was removed 2026-11-05; `ui/chat.ts`, `ui/composer.ts` and
  `chat.css` now only serve the native chat view.

## 2026-11-03 — By status replaces Needs You; the core owns sidebar order (owner)

- **By status** is the sidebar's default Organize view, shown as Needs you, Done,
  Working and Idle with counts. (**Amended 2026-12-02, owner:** a bot with something for the person to settle is in
  Needs you too; see "Bots in the sidebar".) A chat being read stays in Done until you leave
  it. While the active host is disconnected its chats appear under "Offline: last
  known". By project and In one list remain; a saved choice is respected.
- **The Needs You button and panel are removed**, on desktop and phone. So are
  Recent updates, Welcome Back, Dismiss, changed-file chips, Review N files and
  the unread dot. The core attention service, `attention.v1` and read-on-view
  stay. Cmd/Alt-Shift-U shows the sidebar and opens the next chat needing you. A
  count sits on the existing control that opens the sidebar when it is hidden.
- **The phone reflects the desktop.** Project and chat order live in the owning
  core (`workspace_order`, capability `workspace.order.v1`), which narrows the
  per-viewer rule for order only. Focus, file-tab position and split geometry
  stay per viewer. A host without the capability keeps the default sort, with no
  drag and no local fallback.
- **Reordering** uses native drag with a landing line, plus Move up/down in row
  menus; drag is off in the compact phone layout. Favourites stay first. A chat
  move writes only the workspaces it touches, so other tab strips do not change.
  Unlisted chats default to their strip order (oldest first). Tab strips stay
  oldest first; Quickchat and By status show that order mirrored, newest first
  (**amended 2026-12-01, owner:** Quickchat no longer mirrors it; see "One order")
  (like Orca's sidebar), and a move is mirrored back into strip order before it
  is written, so a first drag cannot flip the strips. In one list stays strictly
  newest first, with no drag. Nest order is not reorderable.
- **Markdown files** get a Source/Preview toggle that renders the draft. Nothing
  remote is fetched: images and media become text placeholders. Relative images
  use the confined local file route, and show placeholders on remote hosts and
  relay pages. Images get zoom, Fit, 100%, pan, dimensions and a 50 MiB limit.

Verified by unit tests and headless Chromium, including a two-viewer reorder. Not
verified: live cross-host reorder, WebKit, real relay viewing, phone-width touch
targets and the desktop app. On a relay, an oversized file is still fetched into
memory before the viewer shows its fallback.

## 2026-11-02 — Three ways to reach a phone; the relay is one you deploy (approved)

**Decision.** Settings → Devices offers, side by side: the same Wi-Fi, Tailscale
(with setup guidance when it is missing), and a **relay** you run yourself.
Nothing is on by default and any can be used without the others. This replaces
the proposal below: no Perch-hosted service, no Noise handshake, no native app.

- **Relay.** `relay/` is a small Cloudflare Worker (free plan, one Durable
  Object per room, WebSocket Hibernation) that routes opaque frames and serves
  the web app as static assets. The user deploys it and pastes its address.
  The core dials out to it (`crates/perch-core/src/relay/`), so client
  isolation and NAT stop mattering and the phone needs only a browser.
- **Keys.** The core makes a 32-byte key and a host secret once (`relay.json`,
  mode 0600). The room id is the SHA-256 of the host secret, so the relay stores
  nothing and a phone that knows only the room id cannot become the host. The
  key travels in the link's `#fragment`, which a browser never sends.
- **Sealing.** AES-256-GCM per frame; a hello exchange adds fresh nonces from
  both sides, and every frame's AAD binds both nonces, the direction and a
  per-direction counter. A relay can drop a session but not read, forge, replay,
  reorder or reflect a frame. Rust and browser seal the same bytes
  (`wire.fixture.json`).
- **Authority is unchanged.** Tunnelled requests are marked `x-perch-relay` so
  `local_request` treats them as remote: the paired-device token is checked on
  every request and `/pair` is still how a phone gets one. Only the five data
  routes are reachable; the app itself comes from the relay's assets.
- **Phone side.** `packages/web/src/relay/` replaces `fetch` of those routes
  and the `/ws` socket only when the page was opened from a relay link. Media,
  PDFs and downloads are fetched through the tunnel into object URLs.

**One switch for users who do not want to deploy.** A build can name a relay
(`PERCH_DEFAULT_RELAY`, build time or environment; never committed). When it
does, Settings → Devices shows **Remote access** as one switch that points the
relay setting at it; "Use your own relay instead" stays. The maintainers who
name it run it and are trusted with the page the phone loads, as with other
tools' hosted relays. A shared relay needs Cloudflare's paid Workers plan
(the free plan's request limits are per account), and per-room abuse limits
beyond the current 16 phones per room and 1 MiB per frame.

**Known limits, stated plainly.**

- The relay also serves the page that holds the key, so whoever controls the
  relay's deployment can ship code that leaks it. That is why the relay is one
  you deploy, not one shared with strangers. A pinned or signed bootstrap is
  future work.
- The link has no reset button yet; deleting `relay.json` rotates the key and
  invalidates every relay link (pairing tokens stay valid on the LAN).
- No flow control beyond bounded queues: large files cross the relay slowly and
  whole in memory.
- Turning Wi-Fi access off while the relay is on leaves already-open Wi-Fi
  sockets until they reconnect.
- Verified: Rust unit and in-process tests, a real `wrangler dev` Worker with a
  real core and a real browser (`e2e/relay.check.mjs`). Not verified: a deployed
  Worker, iOS Safari, Cloudflare's free-plan limits under real use.

## 2026-10-28 — Perch Relay: reach a phone without Tailscale (superseded 2026-11-02)

**Problem.** A paired phone reaches the desktop directly: the same Wi-Fi or
Tailscale (`server/phone_access.rs`). Many campus, office and apartment networks
keep Wi-Fi clients apart, and Tailscale needs an install and sign-in on both
devices. T3 Code (T3 Connect) and Orca (Orca Relay) solve this with a hosted
service both sides dial out to, plus accounts and native apps.

**Proposal.** An optional relay, off by default, that only carries ciphertext.

- **Pairing.** Settings → Devices → "Reach from anywhere". The QR carries the
  relay URL, a random 128-bit rendezvous id, the desktop's X25519 public key and
  the existing one-time pairing code. Nothing about the pairing reaches the
  relay except the rendezvous id.
- **Transport.** Desktop and phone each open an outbound WSS to the relay; it
  joins the two sockets by rendezvous id and splices frames. Neither side
  accepts inbound connections, so client isolation and NAT stop mattering.
- **End-to-end encryption.** Noise `XX` (X25519, ChaCha20-Poly1305) inside the
  WSS. The phone pins the desktop key from the QR; the desktop records the
  phone's key with its device entry. The relay sees IPs, timing and sizes, never
  terminal bytes, files or tokens. Revoking a device (existing `device.revoke`)
  also forgets its key and drops its relay session.
- **No accounts in v1.** The desktop proves it owns a rendezvous id with a
  signature from its key; the relay stores only ids, public keys and limits.
- **Same semantics as a direct connection.** A relay drop is a disconnect:
  unknown runtime state, never exit; no queued keystrokes, no blind retries.
  Direct LAN/Tailscale is preferred whenever it answers.

**Where the phone's code comes from (the hard part).** A web page served by
the relay could be replaced with one that reads everything, which defeats the
encryption. That is why Orca and T3 ship native apps. Proposed instead: a tiny,
auditable bootstrap page on a static origin separate from the relay (a pinned
release on the project's site). Its service worker does the Noise handshake and
fetches the real UI bundle *from the desktop* through the tunnel, so the UI is
always the paired desktop's own version. The trusted surface is the bootstrap
(a few hundred lines), not the relay or the whole app. `ws.ts` gets a transport
shim, because a service worker cannot proxy WebSockets. A native app stays a
later option, not a prerequisite.

**Running it.**

- One open-source Rust binary, `perch-relay` (axum, in-memory state), that
  anyone can self-host; the desktop takes a relay URL setting.
- A project-run default instance (Cloudflare Workers + Durable Objects or one
  small VM). Limits: frame size, per-rendezvous bandwidth, idle timeout,
  connection rate per IP. Needs a privacy note (what metadata exists, retention:
  none beyond live sessions) and an owner for cost and abuse.

**Phases.** (1) `perch-relay` + Noise tunnel, tested with a self-hosted relay and
a phone that first loaded the UI over LAN/Tailscale; (2) bootstrap origin, so a
first pairing needs no direct path; (3) project-hosted default instance;
(4) Web Push for Needs You (iOS 16.4+ home-screen PWAs), if wanted.

**Alternatives considered.** Embedding Tailscale: `tailscale-rs` is official
Rust but an experimental preview with auth-key-only sign-in and no
Serve/Funnel/HTTPS; `libtailscale` (Go tsnet) adds a Go runtime to every build;
either way the phone still needs the Tailscale app. Tailscale Funnel / Cloudflare
Quick Tunnels: TLS ends at the provider and Perch's shells sit on a public URL
behind pairing alone. Native mobile app: largest scope, second codebase, store
review. Accounts (T3/Orca style): unnecessary when the QR already exchanges keys.

**Open questions.** Who runs and pays for the default instance; whether a relay
is compatible with "Hosted is frozen" (it is transport, not hosted chat);
whether phones on both direct and relay paths should switch automatically
(proposed: prefer direct, fall back to relay, show which in the header).

## 2026-10-27 — Browser continuity, tab identity and address suggestions (proposed, awaiting approval)

A browser tab or drawer page remembers the address it last showed, so a restart
reopens that page (fresh load: back/forward history, scroll and form state are
not kept). Its tab shows the page's own title and favicon (globe until known or
when the icon fails to load); the tab strip, not the webview, owns that text.
The favicon address is read from the page (`<link rel=icon>`, else
`/favicon.ico`) and loaded by the UI directly, so no third party sees the sites.

The address bar behaves like other browsers: focus selects the address; typing
or ↓ opens a list: the typed action first (go / search, exactly what Enter
did before) then history matches by prefix, frequency and recency (empty bar: recent pages); ↑/↓ choose,
Enter opens, Esc closes the list then restores the address; × removes an entry;
Settings → General → Browser clears history.

History is owned by the core (`browser_history` in its SQLite database, capability
`browser.history.v1`), like other browsers keep theirs: shared by every window and
phone of this core, kept across webview-storage resets, capped at 5000 pages. The
core validates and ranks it; the UI only asks. Only plain http(s) addresses are
stored, never fragments (they can carry tokens) or perch's own addresses (pairing
links). Query strings are kept, as other browsers do, so a token passed in one is
remembered too; every paired phone of this core can read the history. It stays on the local core: it is the user's, not a remote workspace's.
Without the capability (an older core) the bar simply has no suggestions. The
per-tab last address/title/icon stays in per-window storage, like open file tabs.

Search suggestions follow Firefox's composition and Vivaldi's consent. The list is
the typed action first (Firefox's "heuristic" row), up to 4 engine suggestions, then
3 history rows (all the room for history when suggestions are off or empty). Like
Vivaldi (and Brave) they are **off by default**, because everything typed, even if
it never becomes a search, is sent to the engine; Settings \u2192 Browser \u2192 Search
suggestions turns them on. The core asks the selected engine's OpenSearch suggestion
endpoint (capability `browser.suggest.v1`, via `curl` like `usage.rs`): no cookies,
referrer or account, 3 s, size-bounded, at most 4 lookups in flight, after a 150 ms
typing pause. Address-shaped input (a scheme, or one dotted word) is never sent.
Not done: Firefox's "previous searches" (clock) rows, tail suggestions and
per-engine suggest-URL editing. The dropdown hides the native page while open,
like menus and dialogs. Title/favicon reading is verified by the native probe
(`close_shortcut_probe`); the dropdown's look is unverified in a real window.

## 2026-10-26 — Browser search preferences

Settings → General → Browser chooses Google (default), DuckDuckGo, Bing or Brave
for address-bar searches in tabs and the drawer. The choice is persisted by the
core and shared with connected viewers. Addresses keep their normal resolution:
HTTPS for bare public domains, HTTP for local development addresses, and an
explicit HTTP(S) scheme is preserved. Existing settings/older peers use Google.

Cmd+W also closes a browser page while that page has keyboard focus. A native page
is its own web view, so the desktop app's File > Close Tab menu item (Cmd+W) reports
which page, if any, holds focus and the UI closes that tab or drawer page. With no page
focused (or focus unreadable) the menu sends nothing; the main view's own key handler
owns that case. Only the default Cmd+W binding is honoured from a page (a rebound or
disabled Close Tab does nothing there). Unverified in a real window.

## 2026-10-25 — Explorer signals and compact status controls

Owner approved the Files/Git visual study, with restrained theme-derived file
icons and separate Git markers. This refines the right-hand explorer and Git
file rows; the left Birdhouse/Nest/session hierarchy and Git actions stay.

- File/folder icons recognize filename/extension conventions (including package
  manifests, libraries and config files); they do not analyze dependencies or
  infer package ownership. Search results and Git rows reuse the same icons.
  Desktop explorer matches VS Code's 13px text and 22px rows, with 8px
  indentation per level, including narrow drawers. Phone viewports (≤700px), not drawer width,
  enable tree targets of at least 44px. Collapsing a folder keeps the cursor
  highlight for keyboard navigation; it does not select/open a file. Birdhouse hover/selection
  uses the same neutral `surface-1` fill as session rows.
- Git markers use the existing core snapshot: M modified, U untracked, A added,
  D deleted, R renamed, C copied, T type changed, ! merge conflict, ? unknown.
  A mixed marker such as M/M distinguishes index and working-tree changes;
  accessible descriptions spell out both states. Folders summarize descendant
  changes with a quiet dot. Deleted files remain in Git, not phantom tree rows.
- Badges are snapshots, not live diagnostics: refresh on opening/reconnecting,
  file-tree refresh and existing Git actions. A loading label identifies refresh;
  unavailable Git hides badges without claiming a clean tree. No ignored status
  is guessed from a folder name.
- Warning/error diagnostics in the study were illustrative. A real compiler or
  linter source, counts and editor squiggles are not part of this implementation.
- Needs You is a compact bell with its actionable count or unread dot, no visible
  text label. Accessible name/title, keyboard shortcut, upward panel, Welcome
  Back and attention semantics remain. It has no distinct resting fill or
  attention-colored text; hover uses the normal neutral button fill. Bell/count
  and usage share the vertical center of the compact bar. Phone targets remain
  at least 44px.

## 2026-10-25 — Glass shell, system UI font, Birdhouse/Nest/Scratchpad

Owner-approved follow-up to the soft separation below, from the v3–v5 visual
studies. Layout, glass and Needs You are desktop only; the system font and
Birdhouse/Nest/Scratchpad copy also apply on the phone, whose layout is unchanged.
Style changes still ship separately from behavior changes.

- **System UI font for chrome.** Tabs, sidebar, status bar, panels and menus use
  the system sans stack (`--font-ui`). Monospace stays for the terminal (server
  profile), editor, diffs, code and keycaps. Settles the old "Chrome font" trial.
- **Glass on macOS.** The desktop app's window is transparent with native
  vibrancy behind one translucent shell layer (`--shell-bg`, a mix of the
  theme's own `--panel-bg`). Panes, menus, dialogs and the terminal stay opaque.
  Web mode and Windows/Linux keep the opaque shell with the identical layout.
  Under Reduce Transparency macOS draws the vibrancy layer solid, so the shell is
  effectively opaque (to confirm on a Mac). Costs the `macos-private-api`
  Tauri feature, which Mac App Store review rejects (not a distribution channel).
- **Native browser pages are rounded all round** (8px, WKWebView layer from Rust),
  replacing the "square at the bottom" limit below. Unverified on a real Mac.
- **Status bar matches the v4 study:** 26px high, 10px chrome type and 9px
  usage type. Connection dot, actual host name (Local for local), path, branch
  icon and branch sit left; optional zoom/context/cost recede at narrow widths.
  Needs You sits left of Claude/Codex usage, followed by a connection check
  (not an agent-success indicator). Harness identity stays in tabs/sidebar.
- **Sidebar:** Nests sit inside their Birdhouse. Compact mode puts up to three
  session chips inline at the Nest row's right end (more wrap to their own
  line); Session list mode expands only the active Nest. Both modes and the
  Organize menu stay. Section labels are small caps; the title row is 44px.
- **Copy:** Birdhouse / Nest / Scratchpad (2026-10-04) now ships in the UI.
- **Needs You panel:** quiet filled rows on the sidebar's fills, a tinted kind
  dot instead of a glyph, one action per row.
- **Per-pane header** (agent icon, name, state) on tiled sessions only; a lone
  pane has none. The drawer ends with a branch footer (change counts later).
- **Session list correction:** one full-row selection, including the sibling
  close action; no selected parent card around selected child rows. Titles
  truncate, parents stay quiet, close reveals on hover or focus-within and
  stays available on touch. Applies to grouped, flat and Scratchpad lists.
  This follows familiar conversation-list hierarchy (T3 Code's thread rows,
  ChatGPT/Claude), without copying their additional data model or features.
- **Browser toolbar matches v4:** 43px toolbar, 28px inset address field,
  consistent SVG chevrons/reload and external-link icon, no divider. The
  address uses a neutral globe rather than claiming verified security. The
  mock's bookmark star is omitted until bookmarks exist; no dead controls.

## 2026-10-24 — Soft separation desktop shell

Owner-approved amendment to the 2026-10-05 layout choices below, from a
synthetic study (not code). Desktop only; the phone layout is unchanged.

- **Open gutters, no rules.** No full-height lines between the sidebar, canvas
  and drawer, in the top row, or above the status bar. The canvas floats in the
  shell color with 8px gutters at its sides (the column resize handles, or a
  margin where a column is closed) and 6px below. Handles show a short pill only
  on hover, drag or keyboard focus.
- **Soft corners and separate panes.** One `--radius-pane` (8px) for tabs,
  sidebar rows, drawer controls and canvas panes. Each pane is rounded and
  clipped on its own; split panes are 6px apart (sash in the gap) instead of one
  shared 1px sash. Files, reviews and browsers use `surface-dim` inside so a
  pane reads against the shell. A pane never shrinks below 48px of visible width.
  **Browser limit:** on desktop a browser page is a native child webview that
  CSS cannot round or clip, so a native browser pane is rounded at the top
  (toolbar) and square at the bottom (page). Other panes, and the web/iframe
  browser, are rounded on all four corners. Unverified in WKWebView.
- **No split marker in the tab strip.** The split glyph/underline is gone; the
  layout shows the split. Only the focused pane's tab has a fill **and** heavier
  text; all unfocused tabs stay plain, including other panes in the visible split
  (owner refinement, 2026-11-06). `tabPaneState.ts` mixes `--text` into
  `--panel-bg` for the focused fill, readable in all 19 themes.
- **Needs You moves to the status bar.** A fixed 124px slot at its right end
  (bell, "Needs You", count or unread dot); the panel opens upward. Path, branch
  and usage truncate before the slot. The top row no longer carries a bell.
  Shortcut, Welcome Back and semantics are unchanged. Initially 34px high;
  corrected to the v4 study's 26px in the follow-up above.
- **No "perch" wordmark** beside the sidebar toggle. The drawer's header column
  is exactly the drawer's width. The sidebar has no duplicate bottom Add action
  to remove.

## 2026-10-21 — Needs You + Welcome Back (first slice)

Implements UI-UX-DIRECTION §10 for the local host. Contracts are in
`server/attention.rs`, `db/attention.rs` and ARCHITECTURE.

- **Shipped:** durable `attention_events`; questions (until answered),
  failures (until the next turn), finished turns and exits (Recent updates,
  only when unwatched, coalesced). Read ≠ resolved. Certainty labelled
  (`verified` / `heuristic` / `unconfirmed`). Anchored panel from a bell (now the
  status bar, 2026-10-24; first the top row), Welcome Back line on load or after
  10 minutes hidden, Cmd/Alt+Shift+U. Rows open the agent, its changed files or the workspace review.
- **Deferred:** relaying a remote host's events (remote hosts appear only as
  "offline" in Welcome Back), per-user read state across paired devices
  (read is server-wide today), snooze, OS-notification deep links, and
  provider question text (rows say "Waiting for you" rather than invent it).
  The existing toasts/sound are unchanged.

## 2026-10-05 — Visual polish pass

Decided with the owner. Spec: [UI-UX-DIRECTION.md Appendix D](UI-UX-DIRECTION.md).

- **Borderless panes and tabs.** Replaces the herdr-style 1px group border in
  `styles/dockview.css`. Splits keep one 1px sash (2026-10-24: now a gap between
  rounded panes).
- **No Refresh button** on the Projects header.
- **Add project** is a native folder dialog on desktop for a local host, else a
  modal directory browser. Never an inline sidebar form. Replaces "`+ Add`
  expands a form" in the sidebar. The rule "`+ Add` is the only way a folder
  becomes a project" is unchanged.
- **Files / Git switch moves to the top row** beside the drawer toggle.
  The current drawer also offers Browser; this is not a second tab strip.
- **Files tree** scrolls and follows the VS Code explorer look.
- **Organize sidebar** (header menu): By project (default) or In one list
  (every session, projects and Chats alike, as a flat list, newest first). This
  is a view choice, not a new data model: sessions stay under their projects.
- **Sessions stay under their projects, compact by default** (owner,
  2026-10-05). This amends the 2026-10-04 "sessionless sidebar". Organize menu
  also picks **Compact sessions** (default: one status dot per session on the
  project/workspace row; blocked / working / done) or **Session list** (the
  original rows). A project with one checkout has no workspace row of its own
  (the project row stands in; Files/Git move to the project menu). The phone
  keeps full rows. Strip states are neutral: hover and active are a rounded
  `surface-1` fill, focus is a 1px neutral ring; no hairlines between rows.
- **Backlog:** "Sort chats by" Last updated. Needs a last-updated field on
  `SessionSummary`. Manual order shipped 2026-11-03.

## 2026-10-04 — Shell navigation, vocabulary, close/restore (PER-6)

Decided with the owner.

### Approved (phased; later decisions above take precedence)

The 2026-10-05 compact-session choice supersedes the sessionless-sidebar row
below. Naming is approved for phased adoption, not a reason to rename schemas.

| Area | Decision | Original behavior / migration note |
|---|---|---|
| Roles | Sidebar answers *where*, tabs *what is open*, canvas *the work*, drawer *browses files/changes*. | Workspace UX: "A tab is a terminal"; drawer holds explorer and Git only (drawer unchanged; tabs generalize to files/diffs, PER-7). |
| Vocabulary | **Workspace → Nest** and **Project → Birdhouse** in user-facing copy (renamed by the owner after the first draft, which said Context and kept Project). A Birdhouse is an added folder on a host; a Nest is its original folder or a linked Git worktree. The original is labelled **Original** only when a Birdhouse has several Nests. Internal records, protocol, database and docs prose keep `project` / `workspace`. | "Naming: Projects are folders; Workspaces are…" |
| Vocabulary | **Chats → Scratchpad** (no new store). New Scratchpad sessions start in `~/` like a normal terminal (owner amendment); `~/.perch/scratch` remains the workspace's bookkeeping/file scope. Existing sessions retain their original cwd for resume continuity. | "Chats … is listed after the projects…" |
| Sidebar | Birdhouses, plus one flat level of Nests when a Birdhouse has more than one. No repeated session/tab list. Original row and local-only host block hidden when there is nothing to disambiguate. | "Sidebar … Projects → Workspaces → sessions" |
| Close: idle shell | Closing an idle shell still ends it immediately. | none |
| Close: running work | Closing a working agent, job or server asks first, naming the work. Uncertain state uses the same guard. **2026-10-05 owner:** any agent session (not a terminal) asks on tab ×, Cmd+W and sidebar close, with a "Don't show again" option (Settings turns it back on). | "closing is deleting" (immediate for everything) |
| Close: watcher | A viewer that does not own the runtime only detaches. **Stop runtime for everyone…** is a separate action. The UI labels the two differently. | "Closing a terminal pane ends its shell" |
| Reopen | **Superseded (2026-11):** Cmd-Shift-T now opens the centered keyboard-only New session dialog (project → agent/terminal/browser/file, `NewSessionDialog.tsx`); the sidebar's New session button opens the same dialog and no shortcut reopens a closed tab yet. Cmd-T keeps the tab strip's "+" launcher. Formerly: Cmd-Shift-T reopens from a per-viewer list: 20 descriptors, 7 days, no terminal contents, prompt text or command history; cleared on Remove birdhouse. A closed runtime returns as a **stopped tab** with *Start new shell* and, only with a valid provider token, *Resume agent conversation*. Never re-run a command or imply the old process survived. **Shipped first cut (2026-10-05):** reopening starts a fresh session of the same harness in the same nest; the stopped-tab screen and *Resume agent conversation* wait for the core to keep the provider token. | "perch never archives" (this is navigation undo of descriptors, not an archive of sessions) |
| Empty Nest | Closing the last tab shows that Nest's New Tab / home state. Never another Birdhouse's or Nest's session, never quitting. | already an invariant; kept |
| Per-viewer focus | Selected Nest/tab, split geometry and sidebar/drawer state are per viewer. Viewers never fight over focus or the PTY resize lease. | already an invariant; kept |
| Restored resources | A resource whose runtime or file is gone restores as a placeholder with a recoverable error and an explicit action, never an empty substitute. | new |

### Kept as is (must survive every slice)

- No implicit project registration; `+ Add` is the only way a folder becomes a Birdhouse.
- No process starts when a picker is cancelled.
- No unrelated fallback after the last tab closes.
- Terminals keep the user's terminal profile and native key encoding.

### Undecided — trial first

None. (The chrome font was decided 2026-10-25: system UI sans.)

### Follow-up

Mixed local tabs/splits, per-viewer restoration and local Needs You have since
landed. Quick Open, Run, richer reopen and remote continuity remain in ROADMAP;
do not interpret the original phase/ticket sequence as today's backlog.
Update the affected product/architecture contract with behavior changes, not a
component-by-component catalogue in AGENTS.

## Product constraints to preserve

These summarize intentional choices previously buried in AGENTS. They are not
an exhaustive description of every component or a fresh acceptance result.

- **Workspace scope:** only explicit Add registers a folder. Sessions stay in
  their original project regardless of terminal cwd. The launcher is scoped to
  the selected nest/Scratchpad; cancel starts nothing. Closing the last tab
  stays there. No mandatory Git, agent, model/account wizard or task object.
- **CLI-first:** no provider/model/effort chrome over a live CLI. Chat mode is
  one global setting, not per-session/device. Superseded 2026-11-05: Hosted is removed; Chat is the native view.
  Terminal is currently last in the harness picker; the older Terminal-first
  proposal is not approval to reorder it.
- **Close:** confirm agent close (with a user-controlled warning preference);
  distinguish owner stop-for-everyone from watcher dismissal. No hidden managed
  execution or lost drafts. Reopen/resume limitations above remain explicit.
- **Navigation:** one mixed strip for the active nest; drawer browses Files/Git/
  Browser, not another terminal layout. Selecting a tab focuses its content.
  Compact sidebar sessions remain approved, not a sessionless sidebar rewrite.
- **Files:** single click previews, double click/explicit open pins; editing
  protects a preview. Explorer arrows only move/fold, Space previews preserving
  list focus, Enter opens pinned and focuses the editor. External open uses the
  on-disk file, never silently saves a draft. Preserve this distinction.
- **Layout:** soft separation (2026-10-24; gutters are backdrop-colored since the
  2026-11-07 card shell): no vertical rules, open gutters, individually rounded panes 6px apart, no split marker in the strip
  (fills and weight show visible/focused panes), no header for a lone pane.
  Native browser pages are rounded from Rust (2026-10-25). Pointer-based tab
  dragging, not HTML5 OS drag-and-drop. A new split set has at most four tabs
  on one axis; retain older saved layouts.
- **Quiet UI:** neutral Perch theme, color for status, no accent-filled active
  panes or speculative menu actions. Shared tokens/defaults must agree across
  Rust and web. Use Tailwind v4 and shared UI primitives (UI-UX Appendix E),
  not competing unlayered CSS on the same element. Chrome is system UI sans,
  mono only for code (2026-10-25). Settings is a page; Add project is a modal with an explicitly
  clicked native Browse option, never an automatic OS dialog.
- **Phone:** reuse desktop resource components; one header, active pane and
  Session/Files/Git bottom bar, with quick keys for writable terminals. No
  second mobile IDE/sidebar; keep 44px touch targets and honest unpaired/
  unreachable/reconnecting states.
- **Identity and attention:** observed foreground harness changes only display
  identity, never saved launch/resume choice. Viewing a question does not
  resolve it; uncertainty is labelled and never upgraded by silence.

## 2026-11-10 — Projects parity: Project home tab, search and no archive (owner)

- **Project home is a main-view tab per Project**, opened from the Project row menu beside "Memory…". This
  supersedes the first-cut "no tab" note in 2026-11-06 for the home only; a lead's chat still shows just
  its family strip.
- **Cross-session search: any agent of a Project may search that Project** (`perch search`), a sub-session
  included. It reads only user and assistant words from chats Perch can reach, never tool output, never
  another Project, and says how many sessions it could not read. This widens the earlier rule that an agent
  reaches only its own run, for this one read-only verb; the results are other sessions' claims, not
  instructions.
- **No archive verb.** Perch dropped archiving; Close deletes. Claude's archive is a reversible hide, which
  Perch would have to build (a recycle bin) rather than reuse; not requested. Resolved threads are closed
  with the existing action.
- **Pull requests are read from the person's `gh` login and shown as GitHub's claim**, from a cache; a
  missing answer is unknown, not "no PR".
- **The library is the Instructions reference list, grown to files and folders** (100 entries, 16 of them
  directories), with no picker. Files are named in the text for every provider; only folders are granted.
- **Memory opt-out is per Project only**, not per session: one switch in the Memory dialog. Off refuses the
  Project's agents; people keep reading and editing the files.

- **Sessions name themselves as their provider does.** A session's title is, in order: a Perch rename (never
  overwritten), the provider's own title (Claude Code `ai-title`/`/rename`, Codex `thread_name`, OMP header
  title; Pi and OpenCode write none), then the cleaned first prompt (leading `/command`, file paths and
  pasted-image placeholders dropped; the command name if nothing else is left). Perch reads the provider's
  local files at turn boundaries and follows its later renames; it makes no model call of its own.
