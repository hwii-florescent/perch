---
title: "Native Files, editor, Git and review"
description: "Files, Git and review run as the web's React stock screens on the native mod engine, with host-owned native engines for the editor and the diff, a lazy wry view for browser panes only, and Quick Look for media."
status: done
priority: P1
effort: 9-12 weeks (one engineer); phases 3 and 4 can overlap after phase 2
branch: feat/native-mods
tags: [native, gpui, editor, files, git, review, mods]
blockedBy: []
blocks: []
created: 2026-11-15
---

# Native Files, editor, Git and review

Agreed direction (owner, 2026-11-15, `../261113-0037-native-terminal-fixes-and-mod-engine/next-steps.md` last
section, `editor-research.md` option C): Files, Git and review stay React stock screens on the native mod engine; a
native GPUI editor (vendored `gpui-base` editor) fills CodeMirror's host-owned slot; a wry web view only for browser
panes, loaded lazily; PDF, audio and video open in Quick Look or the default app; the editor engine stays host-owned.
Preview tabs (`tabs.keepOpen`, Cmd+Alt+Enter) are in scope.

Input: `../261113-0037-native-terminal-fixes-and-mod-engine/editor-plan/measurements.md` (prototype `nm/editor-measure`
at `9fa4bb13`, never merged). What the numbers changed in this plan:

1. **The review's diff cannot be React rows natively at any useful size.** 500 lines take 1.9 s to open and 41 ms
   per scroll step, and do not load at all under the shipped 50 ms render budget; 5,000 lines take 20 s and 1.3 GB
   and exceed the 256 MB script heap. A native diff element is a precondition for shipping review, not a later
   optimisation (phase 4).
2. **The editor core is fast; its highlighter is not.** Without highlighting a 50,000-line file opens in 76 ms and
   types at 1.8 ms per key. The vendored syntect adapter reparses the whole file on every key on the UI thread
   (1,000 lines: 131 ms per key; 10,000: 1.3 s). An incremental, off-thread highlighter is the first task (phase 1).
3. **A web view costs as much as the client.** Idle child WKWebView: +86 MB over 115 MB; with a 10,000-line file in
   CodeMirror +109 MB. Browser panes only, created on first use, destroyed with the last pane (phase 6).

## Phases

| # | Phase | Status | Depends on | Effort |
| --- | --- | --- | --- | --- |
| 1 | [Editor engine: incremental highlighter and the host editor API](phase-01-editor-engine-and-api.md) | done | - | 2 weeks |
| 2 | [Engine slots in the React runtime; the editor in `stock:files`' slot; typing rules](phase-02-engine-slot-and-typing.md) | done | 1 | 1.5 weeks |
| 3 | [Files: host file store, `stock:files`, file tabs and preview tabs](phase-03-files-store-and-tabs.md) | done (1a150946) | 2 | 3 weeks |
| 4 | [Review and Git: host Git store, native diff element, `stock:review`](phase-04-review-diff-and-git.md) | done (43831f82) | 2 | 2.5 weeks |
| 5 | [Media: images natively, PDF/audio/video in Quick Look or the default app](phase-05-media-quick-look.md) | done (c90ba7ea) | 2, 3 | 0.5 week |
| 6 | [Browser panes on a lazy wry child view](phase-06-browser-panes-wry.md) | done | 2, 3 (tabs) | 2.5 weeks |
| 7 | [Parity gate, memory budgets and acceptance](phase-07-parity-gate-and-budgets.md) | done (final check 2026-11-16; owner's pass outstanding) | 3, 4, 5, 6 | 1 week |

Deep mode: phase 1 is planned in detail; phases 2-7 are outlined and each gets its own scout pass (read the named
files and trace callers again) before it starts, because the branch moves underneath them.

## Architecture

```text
 React stock screens (QuickJS, mods/react-runtime)          host (Rust, perch-native)                    core
 ┌──────────────────────────────┐   props + events   ┌──────────────────────────────────┐  protocol  ┌─────────┐
 │ stock:files  (files.tsx)     │◄──────────────────►│ file store  (fs.tree/read/buffer/ │◄──────────►│ fs.*    │
 │   <CodeEditor> engine slot ──┼── engine node ────►│   write; drafts, conflicts)       │            │         │
 │ stock:review (review.tsx)    │                    │ git/review store (git.*, review.*)│◄──────────►│ git.*   │
 │   <DiffView> engine slot   ──┼── engine node ────►│ engines: Editor (gpui-base +      │            │ review.*│
 │ tabs, pane-header, keybind…  │                    │   incremental highlighter),       │            └─────────┘
 └──────────────────────────────┘                    │   DiffView (virtualized list),    │
                                                     │   BrowserPage (wry, lazy),        │
                                                     │   Quick Look / default app        │
                                                     └──────────────────────────────────┘
```

- Screens stay cloneable mods; engines are Perch's and are placed by a screen through an `engine` node the runtime
  maps to a native element, keyed so state survives re-renders (as the web's `CodeEditor` parks its state by
  `docKey`).
- Domain state (drafts, versions, conflicts, Git status, diffs, comments) is the host's, in Rust, so it outlives a
  screen reload or a clone swap (DECISIONS 2026-11-09, "Unsent work belongs to the host"). The core already keeps
  durable buffers (`fs.buffer.*`) and expected versions on write; no protocol change is planned. If one turns out
  necessary, it follows AGENTS.md: optional fields, capability-gated families, `protocol.rs` and `protocol.ts` in step.

## Editor timing budgets (release, headless; `PERCH_BUDGET_STRICT=1` holds them exactly, the default allows twice)

| Measure | Budget |
| --- | --- |
| Typing, highlighted 1,000-line file | 4 ms per key and frame |
| Typing, highlighted 10,000-line file | 8 ms per key and frame |
| Lines on screen coloured | in the first frame (strict: no frame late; default: one) |
| Every line of a 10,000-line file coloured (off the UI thread) | 500 ms (lead, 2026-11-16; was 300 ms; 328 ms measured quiet) |

Judged only on runs with a quiet machine; `tests/editor_engine.rs` checks them.

## Memory budgets (native client, physical footprint, measured as in `measurements.md`)

| State | Budget | Measured today |
| --- | --- | --- |
| Idle, one window, no web view | 120 MB | 115 MB |
| + one 10,000-line file open (highlighted) | +35 MB editor memory (highlighting, editor, store, gpui input), plus the per-view line below for its tab's files view (lead, 2026-11-16) | +14 MB plain, +33 MB with today's syntect; offscreen 2026-11-16: +44 to +55 MB in all, about 23 MB of it the editor's (allocation profile) |
| Per mod view JS: each extra view of a stock screen (its module parsed and compiled per view) | +15 MB per view; the cost belongs to the screen engine (lead, 2026-11-16) | about +9 to +15 MB for the file tab's files view (allocation profile) |
| + review of 5,000 diff lines | +80 MB | +623 MB on React rows (not shippable) |
| + one browser pane | +100 MB; WebContent process gone within 5 s of the last pane closing, at most +40 MB left after the last page, client plus helpers (WebKit keeps its GPU and Networking processes for the app's life, as in Tauri; the client keeps WebKit's in-process state) | +86 MB idle page |
| Files tree, 5,000 visible entries | +60 MB | not measured (phase 3 measures it first) |

## Red team (folded in)

- **Assumption: `stock:files` runs on the runtime as is.** `files.tsx` uses `@container` queries, `Suspense` and a
  lazy `CodeEditor`; runtime coverage is unverified. Phase 3 starts by mounting it with a fixture store and listing
  what the runtime refuses, before any store work.
- **Assumption: the files tree is fine as React rows.** The review numbers say each row costs about 4 ms to mount and
  0.08 ms per frame. A large expanded tree may need windowing in the stock screen (web too) or a native tree engine.
  Phase 3 measures 1,000 and 5,000 entries first and decides.
- **Failure: highlighter results arrive for an older text.** The highlighter tags results with the buffer revision
  and drops stale ones; tested by typing during a slow parse.
- **Failure: a web view steals keys or covers GPUI overlays.** Browser panes hide the native view while any GPUI
  overlay intersects them (phase 6) and route focus explicitly; never assumed.
- **Scope:** no tree-sitter, no LSP, no native PDF viewer, no editor replaceable by mods, no Linux/Windows web view
  work, no phone or web UI change beyond what a shared stock screen needs (and those must keep passing their tests).
- **Security:** the browser pane loads arbitrary pages: no `ipc` handler and no initialization script are installed
  on browser panes, cookies are not shared with the core's origin, and `file://` pages open as the shipped desktop app allows (local files an agent printed). The
  prototype's cookie script is measurement-only and never ported.

## Validation checks (every phase)

`cargo test -p perch-native` (alone, never with `-p perch-core`), `cargo test -p perch-core` when the core is touched,
`npm test` when a stock screen or the runtime changes, `npm run build:mods-runtime -- --check`, `cargo fmt --check`,
`cargo clippy --workspace --all-targets` (no new warnings), the parity gate (`node e2e/native-parity/compare.mjs`)
for the states a phase adds. Headless only, isolated per `docs/TESTING.md`, no focus, no paid agent turns.

## Decisions (adopted 2026-11-15)

The owner left plan approval to the lead, who adopted every recommendation below: native `DiffView` with comment
threads, written for Perch; Perch's own incremental highlighter in `perch-native`; file and Git stores in Rust; a
snapshot in place of a browser pane under GPUI overlays; the memory budgets above.


1. **Diff element and comments.** Recommended: a native `DiffView` engine (virtualized rows on `gpui-base`'s list,
   written for Perch, about 1,500 lines, or vendored from `gpui-component =0.7.2` `diff`, Apache-2.0, 8,118 lines)
   that also draws comment threads from data, while composers and the file list stay in `stock:review`. Alternative:
   window the React rows inside `stock:review` (keeps every line cloneable, changes the web screen too, and still costs
   about 4 ms per newly shown row, so fast scrolling hitches).
2. **Write or vendor the diff element?** Recommended: write it (smaller, our tokens, no second GPUI-dependent crate to
   pin); vendor only if phase 4's spike shows the written one would exceed two weeks.
3. **Highlighter home.** Recommended: Perch's own incremental syntect highlighter in `perch-native`, installed through
   `set_highlighter_factory`, leaving the vendored adapter untouched for herdr parity. Alternative: patch the vendored
   `gpui-shell/src/syntax.rs` (smaller, but a lasting divergence from herdr).
4. **File and Git stores in Rust.** Recommended: host stores in Rust mirroring `filesystemStore.ts` and
   `gitReviewStore.ts` contracts (domain logic in Rust per AGENTS.md; drafts survive a mod reload). Alternative:
   bundle the TypeScript stores into the runtime (less code now, but drafts then live in a screen's script heap).
5. **Browser pane under GPUI overlays.** Recommended: hide the web view while a GPUI menu, dialog or palette overlaps it
   and show a still snapshot in its place. Alternative: accept that overlays draw under the page.
6. **The memory budgets above.**
