# Perch: a browser for development work

## Status and scope

**Dated interaction proposal, not a current implementation checklist.**

[DECISIONS.md](DECISIONS.md) records approval and overrides: the sidebar is one tree
(Project, Workspace, Session; 2026-11-08), the names are Project and Workspace (not Birdhouse or Nest), and chrome
uses the system UI font (2026-10-25). The sections that described the 2026-10 baseline and the original window, sidebar,
tab, file and agent proposals are in [archive/UI-UX-DIRECTION-2026-10.md](archive/UI-UX-DIRECTION-2026-10.md). [ROADMAP.md](ROADMAP.md) tracks remaining work;
[ARCHITECTURE.md](ARCHITECTURE.md) describes current behavior. Mixed local tabs/
splits, per-viewer restoration, rich file viewing, Context Bridge, browser tabs
and local Needs You have landed since the research below.

For the full product/technical proposal, read [PRODUCT-STRATEGY.md](PRODUCT-STRATEGY.md).
For what must actually ship before the differentiated public alpha, read
[PUBLIC-ALPHA.md](PUBLIC-ALPHA.md). This document supplies interaction detail;
not every viewer, visual change or later UX feature here is an alpha requirement.
The owner has directed that differentiation precede launch, not that every
specific interaction proposal below is already approved.

Research baseline: Perch commit `82eb210a438932f54fd3445fb2364fb0e1541b6b`, inspected on 2026-10-03. Orca reference checkout: `564f1352`. External documentation describes the versions available during this research; it is not a version-pinned compatibility guarantee.

This specification covers desktop interactions, with constraints for browser and phone. Hosted chat was removed on 2026-11-05; the native UI mode replaces it. Proposed departures from current behavior require explicit approval in DECISIONS and an update to the affected contract; AGENTS is a brief contributor entry point, not the detailed UX spec.

### The decision in one paragraph

Perch is **a project browser with development capabilities**. Pick a project, open things in tabs, and return to them later. A terminal is a first-class tab; an agent is a terminal with useful, trustworthy metadata. Files and reviews are equally first-class. Isolated work is available when requested, not imposed on every task. The left sidebar answers **where**, the tab strip answers **what is open**, the canvas shows **the work**, and a small Needs You queue answers **what requires a decision**. None of these should become a dashboard.

### Original proposals at a glance

These are not all approved. In particular, sessionless sidebar, system-sans
chrome, Terminal-first launcher and new Cmd-P/Cmd-K behavior must not override
newer decisions or current bindings merely because they appear here.

| Question | Decision |
|---|---|
| Project | An explicitly added folder, Git repository or not, on a specific execution host. |
| Workspace | Keep the internal record; remove the word from primary user-facing UI. |
| Worktree | A Git-backed isolated context, revealed through an explicit action. |
| Context | Optional named place within a project; normally invisible when only the original folder is in use. |
| Session | An execution/conversation implementation detail, never the main navigation noun. |
| Tab / Surface | Users see **Tab**. Internally a surface presents a resource or runtime. |
| Sidebar | Projects and, when needed, one flat level of contexts. No repeated session/tab tree. |
| Tabs | One horizontal mixed-type strip for the active context. |
| Agents | Real CLI terminals, enhanced with identity and status; a native UI mode per agent is approved (DECISIONS 2026-11-05). |
| Cmd-K | Contextual actions and navigation to already-open work. |
| Cmd-P | Files and folders in the current context. |
| Cmd-J | No separate surface or default binding. |
| Dashboard | Do not build. Build a small Needs You queue. |
| Splits | Link existing tabs into a bounded split view; do not create tabs-inside-tabs. |
| Pins | Keep important tabs at the front and protect against casual closing. Not a persistence tier. |
| Persistence | All regular tabs restore. A live process, a resumable conversation and a reopened tab are different promises. |
| Explorer / Git | Optional right drawer for browsing and triage; full files and diffs use the canvas. |
| Visual identity | Neutral, quiet, system-sans chrome; authentic terminal typography inside terminals. |

---

## 1. Evidence, baseline and diagnosis

Moved to [archive/UI-UX-DIRECTION-2026-10.md](archive/UI-UX-DIRECTION-2026-10.md): what Perch did at the 2026-10-03 research baseline and the diagnosis drawn from it.

## 2. Product UX principles

### 1. Open things; do not configure a workflow first

The first successful action is opening a folder, file or terminal. No required worktree, model, account, orchestration or Git setup wizard. Detect installed agents, but do not make agents prerequisites for using Perch.

### 2. Give each region one question to answer

- Sidebar: Where does this work belong?
- Tabs: What have I left open here?
- Canvas: What am I using now?
- Drawer: What can I browse in this context?
- Needs You: What requires my action?

Do not repeat the full same inventory in two places.

### 3. Persistence is a promise, not an option users must discover

Switching projects and quitting the app preserve open work. Pins organize; they do not decide which work survives. Do not auto-archive, auto-settle or silently kill neglected tabs.

### 4. Never confuse observation with certainty

A quiet terminal is not necessarily idle. A finished turn is not necessarily successful. A disconnected host is not an exited process. Surface the uncertainty rather than inventing reassurance.

### 5. Reveal complexity at the point of benefit

Explain worktrees when the user asks for isolated work. Show Git when a repository exists. Show remote identity when execution is remote. Reveal advanced controls inside the relevant action, not in a permanent global toolbar.

### 6. Reading is safe; execution and destruction are deliberate

Opening a script must not run it. Previewing HTML must not grant it Perch's privileges. Dragging a file must not submit a prompt. Closing a live job must make the consequence legible. Recovery must never replay commands automatically.

### 7. Quiet does not mean undiscoverable

Neutral chrome, clear labels, keyboard access and contextual actions replace decoration—not usability. Every right-click action also exists through a visible menu or Cmd-K. Status always has a non-color meaning.

---

## 3 to 8. Information architecture, main window, sidebar, tabs, files and agents

Moved to [archive/UI-UX-DIRECTION-2026-10.md](archive/UI-UX-DIRECTION-2026-10.md) (sections 3 to 8): the 2026-10 proposals for the hierarchy, window layouts, sidebar rows, tab system, file experience and agent UX. The approved and current versions are in [DECISIONS](DECISIONS.md) and [ARCHITECTURE](ARCHITECTURE.md).

## 9. Command system and keyboard navigation

### Two surfaces, not three

**Cmd-K: “What can I do, or where was I working?”**

Opens one action/navigation palette. The current selection is explicit in a small header: `Actions for checkout.ts`, `Actions for Claude`, or `atlas`.

Empty-query sections:

1. Applicable actions for the focused/selected item.
2. A small number of recent open tabs/contexts.
3. Global actions such as Open project, New tab, Needs You and Settings.

Typed input searches command names and already-open tabs/projects/contexts. Results are grouped and typed; a destructive command is never the default merely because it fuzzy-matches. Do not also crawl all files here. **Open file…** switches to Cmd-P's source in the same palette shell.

**Cmd-P: “Find something in this context.”**

Fuzzy filename/path search, current context clearly labeled. Empty query shows recent files. Prefer an existing open surface over a duplicate. Enter opens a regular tab; modified Enter offers Open to the side. Arrow selection never executes a file. Support path + line when meaningful. Ignored files use an explicit **Include ignored** second pass, with bounded results; never make a large hidden dependency tree the default search corpus.

**Cmd-J: no default action.** Neither a third jump palette nor a hidden terminal drawer is needed. Terminals are tabs; Cmd-K already switches work. Preserve user-defined bindings through migration, but do not promote another overlapping surface.

### One action vocabulary

Right-click, `⋯`, Cmd-K and shortcut labels call the same commands with the same target, enabled state and destructive guard. Right-clicking a background tab does not activate it, clear unread or change the palette's eventual execution target by accident.

Commands freeze the selected target when opened and revalidate on execution. Incoming events may update state but must not reorder a list underneath keyboard selection. Escape returns focus to the exact invoking element.

### Default desktop macOS shortcuts

| Shortcut | Action |
|---|---|
| Cmd-T | New tab launcher. |
| Cmd-W | Close active tab; pinned/dirty/running guards apply. In a modal, dismiss the modal first. |
| Cmd-Shift-T | New session dialog (project → harness/file). Reopen-closed-tab is unbound. |
| Cmd-1…8 / Cmd-9 | Nth / last tab in visible strip order, including mixed types. |
| Cmd-Shift-[ / ] | Previous/next tab in strip order. |
| Cmd-K | Actions and open-work navigation. |
| Cmd-P | Quick Open files/folders. |
| Cmd-Shift-P | Optional familiar alias to command-only filtering in the same Cmd-K shell. |
| Cmd-O | Open resource picker; folder selection explicitly offers Open as project. |
| Cmd-Shift-O | Open project folder. |
| Cmd-B | Toggle project sidebar. |
| Cmd-Shift-E | Open/focus Files drawer. |
| Cmd-Shift-G | Open/focus Changes, when Git is available. |
| Cmd-Shift-U | Open next actionable Needs You item; no-op feedback when empty. |
| Cmd-\ | Split with…; no silent process duplication. |
| Cmd-Option-Arrows | Focus neighboring split pane. |
| Cmd-F | Find within focused surface. |
| Cmd-S | Save focused editable file. |
| Cmd-, | Settings. |
| Ctrl-Space, ? | Shortcut help; existing leader remains available. |

Do not globally steal bare letters, Escape, Ctrl-F, Ctrl-K, Ctrl-J, Ctrl-P or Ctrl-Tab from a terminal/TUI. If an MRU switcher is offered on Ctrl-Tab, it is outside terminal focus unless explicitly remapped by the user. Preserve kitty keyboard encoding and native Ctrl/Shift-Enter behavior.

### Desktop Linux and hosted web

Browser tabs own Cmd/Ctrl-T, W, Shift-T and often numbered tab keys. A webpage cannot reliably override them. Advertise browser-style shortcuts in Tauri only where supported; **do not claim them as universal web shortcuts**.

**Update (2026-10):** `keybinds.ts` now has direct browser-tab / iTerm2-style shortcuts (Cmd on macOS, Ctrl+Shift elsewhere; see its `SHORTCUTS` table and the `?` help). perch is a desktop app, never a web page, so browser-reserved keys do not apply; the leader remains for rarer actions. Original text: use the existing Ctrl-Space leader as the reliable cross-client namespace: `c` New Tab, `x` Close, `g` Actions, plus documented chords for Quick Open and Reopen. Bare Ctrl combinations in Linux terminals continue to reach the PTY; terminal-safe Ctrl-Shift alternatives may be offered where nonconflicting. Every action also has pointer access. Display platform/client-specific bindings, and test rather than assuming a PWA can reclaim browser-reserved keys.

### Accessibility

Roving focus for tabs; selected and focused are separate. Tree semantics for the sidebar/explorer. Arrow/Home/End behavior, Escape dismissal, visible focus and predictable focus restoration. Announce a new actionable event politely once, not every streamed output update. Menus must be fully operable without hover/right-click. Respect reduced motion, text zoom, high contrast and 44px touch targets in narrow/touch layouts.

---

## 10. Needs You: a queue, not a dashboard

### The question

**“What requires me right now?”** Not “What are all my agents doing?”

The control (left of usage in the desktop status bar's right cluster; the phone header otherwise) opens a compact anchored panel, about 380–440px wide. At zero there is no count; the action remains in Cmd-K/app menu. The panel has **Needs You** and a collapsed **Recent updates** section—not a kanban board.

### Event admission

| Event | Queue policy | Delivery default |
|---|---|---|
| Agent question | Needs You until answered/resolved. | In-app marker; OS banner if away from Perch. |
| Permission request | Needs You until resolved. | Same, with non-sensitive wording. |
| Agent's actionable error | Needs You. | In-app; OS banner if away. |
| Perch-owned user-launched command failure | Needs You when action remains. | One event for the run. |
| Arbitrary nonzero shell command | No automatic inbox item without integration/user opt-in. | Terminal remains source of truth. |
| Failed command inside an agent's active repair loop | Usually no event; agent may recover. | Escalate only when the agent stops/asks. |
| Finished turn | Recent updates, unread if not viewed. | Silent by default; completion notifications opt-in. |
| Explicit review-ready artifact | Needs You only if user requested review notification; otherwise Recent updates. | Silent by default. |
| Dirty worktree | No queue entry. | Changes marker. |
| Host disconnected | One deduplicated reconnect item. | No storm of “agent errors.” |
| File conflict / failed save | Inline blocking feedback plus recoverable queue item if left unresolved. | Never hidden behind a transient toast. |

### Row contract

`reason glyph · concise reason · tab title` followed by `Project / Context`, age and one primary **Open** action. Open deep-links to the exact resource/pane and visible request. When exact prompt location cannot be identified, focus the terminal and say so; do not fabricate a question excerpt.

Order unresolved questions/permissions first, actionable failures next, requested reviews last; oldest first within each class. Do not reorder while the panel is being navigated. New items can show a small “New items” affordance.

### Read is not resolved

- Focusing the relevant surface acknowledges its unread event, not its underlying request.
- A question remains until the provider reports an answer/resolution.
- Opening the project is not equivalent to viewing every agent inside it.
- Restoring a background tab does not count as reading it.
- Recent completion clears unread when explicitly viewed.
- **Dismiss update** is available for informational events. Do not present “Mark done” as if it answers a live permission prompt.
- Optional **Remind me later** snoozes the notification, not execution state; snoozed unresolved work remains visibly waiting on its tab and appears in a small snoozed count.
- Dismissed/repeated events deduplicate by runtime + request/turn identity, not notification text alone.

Rust stores the event facts and resolution. Read/snooze state belongs to the user identity, shared across their paired clients; it is not cleared by background subscriptions. Native notifications deep-link back to the same event. At delivery time revalidate whether it already resolved. Prompt text is omitted from lock-screen notifications by default. No sound by default, no automatic window focus, no duplicate toast plus OS banner for the same visible event.

---

## 11. Design system

### Direction: quiet, not tiny

Preserve Perch's neutral palette. Change the chrome's monospace default to a platform system-sans stack. This is the main visual departure: the frame should feel like a lightweight desktop browser, while the terminal retains its own authentic personality.

| Token / behavior | Recommendation |
|---|---|
| Top row | 38px default, accommodating native title-bar requirements. |
| Tab control height | 30px within that row; no pill-card appearance. |
| Sidebar | 224px default; resizable roughly 180–320px. |
| Drawer | 304px default; resizable roughly 240–480px, limited by usable canvas width. |
| Project/context row | 30px; file tree row 26–28px. |
| Spacing | 4px base rhythm; 8px control gaps; 12–16px panel padding. |
| UI font | System sans, 13px normal; 12px secondary; 14px palette items. Avoid 9–10px operational labels. |
| Reading view | 15–16px, line height around 1.55, comfortable bounded measure. |
| Code | Monospace 13–14px default; independent editor preference. |
| Terminal | User terminal profile; never overwritten by UI fonts/colors. |
| Radius | 4px controls/tabs; 6–8px popovers/dialogs; no rounded panel-card grid. |
| Border | One subtle 1px separator where regions meet; no nested boxes around every item. |
| Shadow | Only floating menus/popovers/dialogs; none on permanent rails. |
| Hover | Neutral fill, no layout shift or extra borders changing geometry. |
| Active | Slightly stronger neutral fill and clear label weight. |
| Focus | Visible 2px contrasting ring/outline; never color alone. |
| Motion | 100–150ms opacity/position feedback; no startup spectacle, pulsing statuses or springy list reorder. Respect reduced motion. |
| Icons | One consistent 16px line-icon family. No emoji action buttons. |

Starting dark palette: keep `#161616` canvas/chrome family, subtle `#1c1c1c` surfaces, `#262626` hover, `#333333` selected, `#3a3a3a` separators, `#d8d8d8` primary text. Secondary interactive text needs measured contrast; today's `#7a7a7a` is not automatically acceptable on every surface. Target WCAG AA text contrast and 3:1 meaningful non-text contrast. Light/system themes use the same semantic roles, not a low-contrast inversion.

### Color semantics

- Neutral: selection, idle, ordinary working, paths, project identity.
- Amber: input/approval needed, recoverable warning.
- Red: failure, destructive confirmation and unresolved conflict.
- Muted cool marker: unread informational update if necessary; shape also identifies it.
- Green: brief successful operation or Git addition, not every idle terminal.
- Diff red/green stays inside diff content with +/- markers.

Provider brands, branch colors and arbitrary project colors must not dominate chrome. Content may have color; the application frame does not compete with it.

### What disappears unless needed

Host selector on local-only installations; Original context row; idle/ready labels; zero counters; branch/path subtitles; pane headers for a single view; drawer; empty Needs You badge; model/effort controls; permanent Find input; version hashes; disabled Git affordances in non-Git folders; global connection-success light; token/cost metrics.

### Status bar decision

No persistent global bar of repeated cwd/branch/status. Each active surface may show a compact 22px local status line only when relevant:

- Editor: line/column, language/encoding, unsaved/conflict state.
- Remote terminal: host and connection/control state; cwd on request.
- Media/document: page/zoom or dimensions where useful.
- Review: comparison base and stale-snapshot warning.

Reported token/cost data lives in agent details, not an always-on dashboard. Never show estimates as measured facts. Connection loss must remain visible even with all optional bars hidden.

---

## 12 and 13. Component architecture, migration and verification

Moved to [archive/UI-UX-DIRECTION-2026-10.md](archive/UI-UX-DIRECTION-2026-10.md): the 2026-10 refactor and migration plan, written against components that have since been replaced by stock screens.

## 14. What not to build

| Inspiration | Explicit non-goal for Perch |
|---|---|
| Orca | Feature parity as a roadmap; nested worktree/task trees; orchestration consoles; browser design mode/computer use; issue-system drawers; account/rate-limit dashboards; floating terminal; multiple overlapping jump surfaces. |
| Cursor | Another IDE with every editing/debugging feature, a mandatory assistant side panel, a second agent chat implementation, or a provider/model control surface duplicated above the CLI. |
| Warp | Reinterpreting ordinary terminal input into a separate composer; adopting command blocks as the core terminal model; cloud/shared workflow libraries as default navigation. Copy the ergonomic actions, not a new shell interaction contract. |
| Emdash | A task object required before opening a shell/file; worktree per tab by default; permanent Skills/MCP/automation/account chrome. |
| Conductor | Repository/worktree provisioning as mandatory onboarding; chat as the only central surface; forced task → PR → archive lifecycle. |
| Vivaldi | Its configuration breadth, stacked second tab row, colored groups, toolbar editors, gestures and rule engines. Borrow scope and tiling, not every organization mechanism at once. |
| Arc | Automatic archival of active development work; Favorites + Pins + Today as three mandatory persistence tiers; icon-only global essentials for context-bound terminals. |
| Zen | A separate browser-profile/container model projected onto every project; always-hidden controls that make first use guesswork. |
| cmux | A permanent stream of branch/PR/port/notification metadata on every row; attention rings around whole panes as the default; treating restoration of metadata as proof a process survived. |
| Linear | A project-management system, configurable workflow states, labels, assignees and inbox-zero work for ordinary agent completions. |
| Raycast | An extension marketplace or system-wide launcher. Perch's command context ends at its authorized work. |
| GitButler / GitKraken | Branch lanes, commit graph, stacked-branch model or full repository history as the default home. Use explicit comparison and safe context operations without requiring Git expertise. |
| VS Code / Zed | Activity-bar forests, duplicate Open Editors inventories, arbitrary nested editor groups, settings knobs for every visual decision, full LSP/debugger platform before the browsing/terminal experience is solved. |

Also do not build: automatic LLM tab naming as infrastructure; auto-running dropped files; recursive automatic agent attachments; a proprietary document store; a new PTY/layout engine; or generalized extension APIs merely because tabs may eventually host more types.

**Browser-like:** opening/closing/reopening tabs, scoped spaces, pins, mixed resources, history inside navigable resources, drop-to-split, restoration and simple empty states.

**Remain development-tool-like:** terminal fidelity, file buffers and conflict handling, explicit execution host/cwd, Git comparison bases, command execution trust, process lifetime and safe destructive operations.

---

## Appendices A to C

Moved to [archive/UI-UX-DIRECTION-2026-10.md](archive/UI-UX-DIRECTION-2026-10.md): product research (adopt, adapt, avoid), the six-flow comparison and the research references.

## Appendix D. Visual polish pass (2026-10-05)

Findings from a screenshot review of the shipped app. Each item says whether the
doc already specified it (a deviation to fix) or is new. Decisions are in
[DECISIONS.md](DECISIONS.md) (2026-10-05). These are historical findings, not
proof that a deviation is still present; update affected contracts with changes.

| # | Finding | Status | Spec |
|---|---|---|---|
| D1 | Panes and tabs are boxed: every Dockview group has a 1px border and the active tab is a bordered pill. | Deviation from §11 ("one subtle 1px separator", "no pill-card"). | Groups are borderless. A single 1px sash separates split groups; the active group is marked by tab/header weight or fill, never a border. The active tab is a neutral fill with label weight, no outline. The terminal and the strip share one surface. |
| D2 | Workspace rows showed a branch subtitle, a `dirty` label and an indented session list. | Original diagnosis; the later D6a decision keeps compact sessions. | Quiet row anatomy; do not remove compact sessions based on the superseded sessionless proposal. |
| D3 | Local host card (`LOCAL`, hostname, OS, path) and a full-width `+ New session` button sit above the projects. | Deviation from §11 ("What disappears") and §5 inventory. | Hidden on local-only installs. New work starts from a project's menu or the tab strip `+`. |
| D4 | `Chats ⌄` sits on a different baseline from its `✎` glyph; the glyph is a text/emoji icon. | Alignment is new; icon is a deviation from §11 ("no emoji action buttons"). | Header row is one flex line, vertically centred, with a 16px line icon. |
| D5 | The `↻` Refresh button on the Projects header. | New. Refresh is not a user task (the snapshot is pushed). | Removed. Replaced by a view/sort control (see D6). |
| D6 | Organize the sidebar. | New. Decided with the owner 2026-10-05. | A header menu, **Organize sidebar**: **By project** (default; projects, then Chats) or **In one list** (every session on the host, projects and Chats alike, newest first, with the project name as a muted suffix). A **Sort chats by** menu (Last updated / Manual order) is backlog: sessions have no last-updated field yet and manual order needs drag-and-drop. |
| D6a | Sessions under projects, compact view. | New. Decided with the owner 2026-10-05; amends the sessionless sidebar. | Organize menu: **Compact sessions** (default; one status dot per session on the row: needs you / running / done) or **Session list**. One-checkout projects drop the duplicate workspace row. Hover/active = rounded `surface-1` fill; focus = 1px neutral ring; no row hairlines. |
| D7 | `+ Add` expands a folder browser inside the sidebar. | Partly §4A (native picker on desktop, host browser on web). | Desktop with a local host: native folder dialog. Otherwise (web, remote host): the directory browser in a modal dialog, never inline. The empty-state "Register folder" and Home "Add project" use the same flow. |
| D8 | Files / Git switch lives inside the drawer, below the top row. | New. | Files and Git move to the top row, in the drawer-toggle section, so the drawer is only content. Phone/compact keeps its own controls. |
| D9 | The Files tree does not scroll. | Bug against §7 (lazy-loaded tree). | The tree is the scroll container (`min-h-0` + `overflow-y-auto`). |
| D10 | Files tree styling. | New. | VS Code explorer: 22px rows, chevrons, indent guides, quiet file-type icons, selection fill, no per-row borders. |

Chrome font: decided 2026-10-25 (system UI sans, mono for code only; DECISIONS.md).

---

## Appendix E. Shared UI components and conventions

One look per control. Each lives in `packages/web/src/components/ui/`; call
sites use it rather than restyling.

| Component | Rule |
|---|---|
| `Chevron` | The only disclosure arrow, down when open and right when collapsed, in `currentColor`. Used by Chats, project headers and the Files tree. Never a text glyph (`⌄`, `›`, `▾`). |
| Collapsible header | The **whole row** toggles, not just the chevron. The chevron sits right after the label. Row actions (`⋯`, `+`) are separate buttons at the end and never toggle. |
| `menuPanel` / `menuItem` | Every popup menu. The panel is the hover fill (`surface-1`), **no border**, a shadow. Items hover one step lighter. Never an accent or white border. |
| `GHOST_BUTTON` | Text and icon buttons (`+ Add`, sort/organize, header actions). No fill and no border of its own and no accent colour; the hover fill is the only affordance. A filled button is reserved for the single primary action of a dialog. |
| `button()` | The text button helper (`ui/button.ts`), built on `GHOST_BUTTON`: `variant` ghost (default) / `soft` (resting fill, empty-state actions) / `primary` (the one filled action), `size` xs–lg, `tone` danger/warn (label colour only). Never a per-file bordered `BTN`/`ACTION` const or `hover:border-accent`. |
| `Dialog` | Modal shell for forms and pickers: dimmed backdrop, one borderless panel, Escape or backdrop closes. Add project, and later any picker, use it. Confirmations use `ConfirmDialog`. |
| Add project | Orca/VS Code pattern: a dialog, not an inline form. The desktop app adds an explicit "Browse folder…" button that opens the OS dialog; nothing opens an OS dialog automatically. |
| Glyphs | 16px line SVG icons only; no emoji or text glyphs as icons. |
| Settings | A full-window **page**, not a popup (`SettingsPage`): a section list on the left (General, Appearance, Terminal, Keyboard, Notifications, Agents, Sub-sessions, Hosts, Devices, Permissions, Mods), the chosen section on the right as quiet headings above rounded cards. The app stays mounted underneath so terminals keep running. Escape or "Back to app" returns. |
| `SettingsGroup` / `SettingRow` / `Switch` | One setting is a row: label and description left, control right, hairline between rows; booleans are a `Switch` (a real checkbox underneath). New settings use these, never a bare checkbox or ad-hoc section markup. |
| Add project host | The Add project dialog shows a **Host** select (This machine, then each enabled SSH host; unreachable hosts are disabled) once any host exists. A local-only install shows no select. After a successful add the sidebar follows the project to its host. |
