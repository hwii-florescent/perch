---
title: "Review, file views and sidebar after OpenCode (Rune)"
description: "Copy OpenCode (Rune)'s changes-view frame and sidebar design into the native app, and improve its diff (unchanged-line gaps, word emphasis, syntax colour), within the owner's decisions."
status: completed
priority: P2
effort: 34h
branch: main
tags: [frontend, feature, native]
blockedBy: []
blocks: []
created: 2026-11-30
---

# Review, file views and sidebar after OpenCode (Rune)

Modes: `--copy` (layout, measurements and interaction taken as the source has them) and `--improve` (adapted to Perch's
stock screens, the native app and the owner's decisions). Comparison:
[xia-261130-0140-opencode-rune-changes-sidebar-compare.md](../reports/xia-261130-0140-opencode-rune-changes-sidebar-compare.md).

## Outcome

In the native app (`crates/perch-native`, `/Applications/perch.app`), the review reads like the source's changes view
(rail on the left with its picker and totals, file arrows, segmented controls, a clear file header, proper empty states)
and its diff gains "N unmodified lines" gaps, word emphasis and syntax colour. The sidebar takes the source's quieter
row and header design and three behaviours (Search sessions row, hover peek, multi-select with bulk close).

**Native app only (owner, 2026-11-30).** The Tauri/web client is neither built nor verified for this work. The review,
Files and sidebar are stock screens whose source lives in `packages/web/src/stock-ui/`; that source is the native app's
code (exported into `crates/perch-native/mods/` by `npm run build`), so it is edited there. Web-only code
(`GitDiffView.tsx`, `StockWindow.tsx`, `WorkspaceTools.tsx`) is not touched.

## Owner decisions (2026-11-30, this session)

| Question | Answer |
| --- | --- |
| Which files the diff shows | Keep every file in one scroll (2026-11-18 stands). Add ← → that jump to the previous/next file and a "2/7" position. |
| Rail side | The changed-files rail moves to the left (start) edge, its toggle pinned top-left, the compare picker and `+N −M` in its header. |
| Sidebar look | 28 px rows, titles faint at rest, quiet "Whisper" section headers instead of uppercase PROJECTS/QUICKCHAT, keycaps only on hover, "…" takes the state word's place on hover. The "Needs you"/"Done" words stay. |
| Sidebar behaviours | Hover peek, multi-select with bulk actions, Search sessions row. Named sections (⌘G) are out. |
| Which client | The native app only; no Tauri/web work or checks. |
| Context lines | Hide unchanged lines / Show all lines replace the ±0/±3/±8 select; ±0 and ±8 go. |

## Constraints

- Change stock screens in `packages/web/src/stock-ui/<id>/` and re-export with `npm run build`; never fork inside `crates/perch-native/mods/`.
- Native-only pieces (the diff element, the peek, the Git tab label) live in `crates/perch-native/src/`.
- The parity gate compares the native app with the web reference. Native-only changes make some review and sidebar states
  differ on purpose: record each in `e2e/native-parity/accepted-failures.json` with the reason "native app only, 2026-11-30"
  rather than changing the web to match.
- Stock-screen renders stay under the 50 ms QuickJS budget; hover, peek and drag motion run on the host side, with zero script renders per pointer move.
- `@perch/sdk` additions are optional fields (clones of `stock:review` keep working); `protocol.rs`/`protocol.ts` do not change.
- Test ids that tests rely on stay: `git-diff`, `git-comment-composer`, `git-comment-body`, `git-rail-toggle`, `git-status`, `git-toolbar`, `workspace-session-*`, `settings-gear`.
- Keep Perch's Git letters, staging and commit, comments and Context Bridge, the project tree, the system UI font, and 22 px Files rows.

## Non-goals

Any Tauri/web client work or verification; one-file-at-a-time diff; the source's tab groups, Customize, Recent, pinned area and named sections; external "Open in"
apps; CSV, Mermaid and Office previews; archiving sessions (Perch has no archive action, so bulk actions are close only).

## Phases

| # | Phase | Mode | Effort | Depends on | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | [Review rail, header and states](phase-01-review-rail-and-states.md) | copy | 4h | – | completed |
| 2 | [Review toolbar and file header](phase-02-review-toolbar-and-file-header.md) | copy + improve | 4h | 1 | completed |
| 3 | [Diff body: gaps and word emphasis](phase-03-diff-body.md) | improve | 5h | 2 | completed |
| 4 | [Files explorer chrome](phase-04-files-explorer-chrome.md) | copy | 2h | – | completed |
| 5 | [Sidebar design](phase-05-sidebar-design.md) | copy | 5h | – | completed |
| 6 | [Sidebar behaviours: search row, peek, multi-select](phase-06-sidebar-behaviours.md) | copy | 7h | 5 | completed |
| 7 | [Syntax colour in the diff](phase-07-diff-syntax-colour.md) | improve | 4h | 3 | completed |
| 8 | [Verify, document and install](phase-08-verify-document-install.md) | – | 3h | 1–6 | completed |

Lanes that touch no file in common: review (1 → 2 → 3 → 7), Files (4), sidebar (5 → 6).

## Source manifest

- `anomalyco/opencode-rune` at `6ec2a9936d0c9cc140e4fa421a06d0f06a0b75ff`, MIT. Nothing is copied as code; if a phase copies a
  rule verbatim, add the source's MIT notice to `THIRD_PARTY_NOTICES.md` in that phase.
- Paths: `plugins/review/{init,kinds,panel}.luau`, `features/review/src/lib.rs`, `crates/opencode-ui/src/panel_chrome.rs`,
  `apps/desktop/src/shell/view/sidebar.rs`, `sidebar/rows.rs`, `sidebar/sections/{row,header,bar}.rs`,
  `apps/desktop/src/shell/tabs/sections/select.rs`, `docs/assets/app-hero-dark.png`, `docs/assets/showcase-terminal.png`.

## Source anatomy (what is copied)

- Review panel: rail (header 48 px with title-style source picker and `+N −M`, borderless filter where Enter opens the first
  match, tree), toolbar (← → wrapping through files in tree order, "i/n" when the rail is shut, segmented
  Show all lines / Hide unchanged lines, segmented Unified / Split, 12 px between groups), diff, and three states
  (no changes: icon, "No file changes yet", "Project changes will appear here"; no Git; failed read with Retry that keeps
  the last changes shown). Rail width capped at 60% of the panel, between 200 and 480 px.
- Diff: split pairs a run of deletions with the additions after it; "N unmodified lines" rows between hunks; changed
  spans emphasised inside paired lines; file header with status letter, file icon, bold name and dimmed folder, counts.
- Sidebar: top action rows 28 pt (`px 8`, `gap 8`, 6 pt radius, faint until hovered, keycaps on hover only); session rows
  28 pt with an end slot outside the flow so a title loses no width; Whisper headers (faint label on the rows' spine, the
  disclosure triangle in the gutter on hover or when folded, a folded header shows count and state); multi-select
  (⌘/Ctrl-click toggles, ⇧-click takes the run from the anchor, plain click or Esc clears) with a foot bar counting the
  selection; peek of a hidden sidebar (6 px edge zone, 80 ms rest, 0.18 s in, 0.13 s out, fade under Reduce Motion).

## Dependency matrix

| Source piece | Perch equivalent | Status |
| --- | --- | --- |
| Rail, picker, filter, tree order (`kinds.sorted`) | `review.tsx` rail, Compare select, `treeRows` | EXISTS: restyle and move |
| Totals `+N −M` | `lineCounts` in `review.tsx` | EXISTS data, NEW display |
| File arrows and position | `DiffView` `reveal` prop | NEW, on an existing mechanism |
| Segmented controls | `segmentClass` in `@perch/sdk` | EXISTS |
| Empty, no-Git, failed + Retry | `EmptyDiffState`, `actions.refreshStatus` | EXISTS: extend |
| Add/Delete-only marks, one-file view | Git letters (2026-10-25), one scroll (2026-11-18) | CONFLICT: keep Perch's |
| Split diff | native `rows.rs`/`element.rs` | EXISTS |
| Unchanged-line gaps, Show all lines | `git.diff` `contextLines` (core caps at 1000) | NEW display, EXISTS request |
| Word emphasis | none | NEW, native `rows.rs` |
| Syntax colour | native syntect (the editor's highlighter) | NEW, reuse |
| Open in | Perch file tabs (`workspace.files`) | NEW button, EXISTS command |
| Sidebar rows and headers | `stock-ui/sidebar/parts.tsx`, `overview.tsx`, `content.tsx` | EXISTS: restyle |
| Search sessions | Navigator (`app.palette`) | EXISTS command, NEW row |
| Multi-select, selection bar | none; `session.close` exists | NEW |
| Peek | `shown_sidebar` in `workspace.rs` | NEW |

## Decision matrix

| Decision | Source's way | Perch's way | Plan |
| --- | --- | --- | --- |
| Files in the diff | One at a time | One scroll | One scroll + arrows (owner) |
| Rail side | Start edge | Right | Start edge (owner) |
| Tree marks | Added/Deleted only | All Git letters | Keep letters |
| Unchanged lines | Two states | Context ±0/±3/±8 | Two states plus gap rows; ±0 and ±8 go (owner) |
| Session state at row end | Dot or glyph | Words | Words, "…" takes their place on hover (owner) |
| Row height | 28 pt | 24 px desktop | 28 px (owner) |
| Sidebar structure | Flat tabs + extras | Project tree | Keep tree; add search row, peek, multi-select (owner) |

## Risk

Medium, 5 of 10: the 50 ms script budget, a 2,000-line native diff element, native click modifiers in the stock-screen
runtime not yet proven (phase 6 checks first), and the memory budget for syntax colour.

## Rollback

No protocol, database or core change. Each phase lands as its own commits; revert them and run `npm run build` to
re-export the stock screens, then rebuild `perch-native`. Settings this plan adds (review expand mode, peek) are
per-device keys that an older build ignores.

## Open questions

None.
