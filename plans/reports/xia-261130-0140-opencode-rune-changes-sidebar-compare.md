# Feature Comparison: Git changes view, file views, sidebar structure and design

**Scope update (owner, 2026-11-30): native app only.** The Tauri/web client is not built. Rows below that say
"both clients" or "web" apply to the native app alone; the web-only items (split view in `GitDiffView.tsx`, Lezer syntax
colour) drop out, and syntax colour uses the native app's syntect highlighter.

Mode: `--compare` first; it feeds the `--improve` and `--copy` plan (`plans/261130-0140-opencode-rune-changes-sidebar-port/`).

## Source

- Repository: `anomalyco/opencode-rune`, default branch, commit `6ec2a9936d0c9cc140e4fa421a06d0f06a0b75ff` (2026-11-30).
- Licence: MIT ("Copyright (c) 2026 Anomaly"). Copying code needs the notice; copying layout, metrics and behaviour does not.
- Stack: Rust on the Rune GPU UI engine, with built-in Luau plugins. Nothing transplants into Perch as code, because Perch's
  review, files and sidebar are React stock screens that run on both the web and the native QuickJS runtime.
  "Copy" in this report means copying layout, measurements, interaction and the small pure rules (sorting, rollups,
  wrap-around navigation).
- Read: `plugins/review/{init,kinds,panel}.luau`, `features/review/src/lib.rs`, `crates/opencode-ui/src/panel_chrome.rs`,
  `plugins/file/*`, `features/files/src/viewer.rs`, `apps/desktop/src/shell/view/sidebar.rs` and `sidebar/*`,
  `apps/desktop/src/shell/tabs/sections/*`, and the screenshots `docs/assets/app-hero-dark.png` and `showcase-terminal.png`.

## Local project

Perch at `7a13a00c`: `packages/web/src/stock-ui/review/review.tsx`, `packages/web/src/components/GitDiffView.tsx`,
`crates/perch-native/src/diff/{rows,element}.rs`, `packages/web/src/stock-ui/files/files.tsx`,
`packages/web/src/stock-ui/sidebar/{content,overview,parts}.tsx`, the core's `git.diff` request, and
`docs/DECISIONS.md` entries of 2026-10-25, 2026-11-08, 2026-11-15, 2026-11-16 and 2026-11-18.

## Head-to-head: Git changes view

| Aspect | Source (Review tab) | Perch (`stock:review`) | Recommendation |
| --- | --- | --- | --- |
| Where it lives | A side-panel tab whose title counts the changed files ("Files Changed 4"); a Changes view in narrow windows | Files/Git drawer, a review tab and a docked panel; the header says "Git and review" | Keep Perch's placements. Copy the count into the tab title. |
| Layout | A file sidebar on the start edge (it can move to the end), its toggle pinned top-left, a 48 px header, width clamped to 60% of the panel (200–480 px) | A 272 px rail on the right with its toggle in the header | Copy, pending the owner's answer: rail on the start edge, toggle pinned top-left, a clamped width. |
| What is compared | A title-style picker: Uncommitted, Branch, Last turn | A Compare select (working tree, staged, HEAD, workspace start, last agent turn, another ref) plus a turn-session select | Keep Perch's options and show them in the source's title-style picker inside the rail header. |
| Totals | `+N −M` in the rail header | Count of changed paths; per-file line counts in the tree | Copy the header totals. |
| Filter | Borderless field with a magnifier; Enter opens the first match | "Filter files…" input that filters the tree | Copy Enter-opens-first-match and the field's look. |
| Tree | Folders before files, sorted by name; file-type icons; marks only Added and Deleted (every row is a change); 28 px rows | Folders before files, natural sort; Git letters M/A/D/R/C/T/!/? with line counts; selection checkboxes; drawn around the view | Keep Perch's letters (owner, 2026-10-25) and staging checkboxes. |
| Staging and commit | Not in the panel | Stage, unstage, discard with preview, commit with preview | Keep Perch's. |
| Which files show | One file at a time (the picked one, else the newest); ← → wrap around; "2/7" when the sidebar is shut | Every file in one scroll; a tree click scrolls to the file (owner, 2026-11-18); a file select narrows to one; fold and Viewed per file | Conflicts with an owner decision. Recommend keeping one scroll and copying the arrows as jump to previous/next file with the "2/7" position. |
| Unified or split | Segmented control with two icons; split by default; kept per user | Native: Auto/Unified/Split select. Web: unified only | Improve: split view on the web too, and a segmented icon control in both clients. |
| Unchanged lines | Segmented Show all lines / Hide unchanged lines; gaps drawn as "N unmodified lines" rows | Context select ±0/±3/±8 | Improve: the segmented control plus gap rows. "Show all lines" can reuse `git.diff`'s `contextLines` with a very large value, so no protocol change. |
| Colour in the diff | Syntax highlighting and word-level emphasis inside changed lines | Line tint only, plain monospace (no highlighting in `GitDiffView.tsx` or `diff/element.rs`) | Improve: word-level emphasis first (the web already has the `diff` package; the same rule in `rows.rs` natively). Syntax colour second (native: the editor's syntect highlighter; web: the installed `@lezer/highlight`), within the memory budget of 2026-11-15. |
| File header | Status letter, file icon, bold name with dimmed folder, `+13 −1` | Fold triangle, path, status word, Viewed box | Copy the letter, icon, name/folder split and counts; keep fold and Viewed. |
| Open the file | "Open in" an external app | Not offered from the review | Improve: an Open file button that opens Perch's own file tab. No external apps. |
| Empty, no Git, failed | Centred icon, title and description; a failed read keeps the last changes and offers Retry; a separate no-Git state | Plain lines ("Working tree is clean.", red error text) | Copy all three states, Retry included. |
| Comments | Line comments from a separate annotations feature | Inline composer, Ask agent, packets sent by Context Bridge, resolve | Keep Perch's. |

## Head-to-head: file views

| Aspect | Source (Files) | Perch (`stock:files`) | Recommendation |
| --- | --- | --- | --- |
| Frame | Shares Review's frame: 48 px header, toggle top-left, borderless filter, 28 px rows | Its own header and search; 22 px rows, 13 px text, 8 px indent (owner, 2026-10-25) | Share the review's header and filter look; keep 22 px rows. |
| Change marks | Read from the review's changes | Git letters from the core's snapshot | Keep Perch's. |
| Previews | Markdown, HTML, CSV/TSV table, Mermaid, image, video, Office | Markdown, HTML, media and PDF | Out of scope: the request names the changes view, and Preview is only for formats that render (owner, 2026-11-16). |
| Editing | Read-only viewer with find and wrap | CodeMirror on the web, the native editor natively | Keep Perch's. |

## Head-to-head: sidebar structure and design

| Aspect | Source | Perch (`stock:sidebar`) | Recommendation |
| --- | --- | --- | --- |
| Structure | A flat list of open sessions as side tabs. Experimental extras: named sections (⌘G), tab groups with coloured rails, a Customize view (group by project or server, sort, filters), Recent, a pinned area | One tree, Project → Workspace → Session (owner, 2026-11-08); By status; In one list; Quickchat | Keep Perch's tree. The source's extras manage tab overload that Perch's tree already handles. |
| Top rows | Home, Search sessions, New session; 28 pt rows; shortcut keycaps only on hover | Host chip, New session with ⇧⌘T always shown | Copy hover-only keycaps; add a Search sessions row only if a sessions search command already exists. |
| Row metrics | 28 pt, 13 px medium, faint at rest and full ink when open, 6 px radius, filled when active | 24 px on desktop for By status (owner, 2026-11-08), harness mark, filled only when active or hovered (owner, 2026-11-16) | Design change; ask the owner. |
| State at a row's end | A 20 pt slot outside the flow, 4 pt from the end, holding a busy glyph or a 7 pt dot; titles lose no width | Words "Needs you"/"Done" (owner, 2026-11-08) that shorten titles; "…" appears on hover | Conflicts with an owner decision. Recommend keeping the words and having "…" take their place on hover rather than add width. |
| Section headers | "Whisper" headers: a faint label without box or rule; the disclosure triangle hangs in the gutter on hover; a folded header shows its count and state | Uppercase PROJECTS / QUICKCHAT labels with a chevron | Design change; ask the owner. |
| Multi-select | ⌘-click and ⇧-click, then act on all: close, archive, group | None | New feature; ask the owner. |
| Collapsed sidebar | Slides out when the pointer rests at the window's edge (6 px zone, 80 ms rest, 0.18 s in, 0.13 s out); fades under Reduce Motion | Toggle only (⌘B) | Copy. It is behaviour only and conflicts with nothing. |
| Width | 240 default, 136–640 | Per Perch's layout | Keep Perch's. |
| Font | Inter, bundled | System UI font (owner, 2026-10-25) | Keep the system font. |

## Risk

Medium, 6 of 10. Every visible change must land the same in the web and the native client (parity gate), stock-screen
renders must stay under the 50 ms QuickJS budget, the native diff is about 2,000 lines of GPUI code, and four rows above
touch decisions the owner approved.

## Recommendation

Copy the review's frame (rail header with picker and totals, top-left toggle, file arrows with position, segmented
controls, empty, no-Git and failed states, file header) and the collapsed-sidebar peek. Improve the diff (split on the
web, gap rows with Show all lines, word-level emphasis, then syntax colour). Keep Perch's tree, staging, comments and
Git letters. Ask the owner before changing the one-scroll diff, the rail's side, sidebar row metrics, the state words,
section headers, or adding multi-select.
