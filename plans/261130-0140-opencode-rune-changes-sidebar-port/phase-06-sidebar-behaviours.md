---
phase: 6
title: "Sidebar behaviours: search row, peek, multi-select"
status: completed
priority: P2
effort: "7h"
dependencies: [5]
---

# Phase 6: Sidebar behaviours: search row, peek, multi-select

## Goal
In the native app: a Search sessions row, a hover peek of a hidden sidebar, and multi-select with bulk close.

## Files to Create / Modify
- Modify: `packages/web/src/stock-ui/sidebar/content.tsx`, `overview.tsx`, `parts.tsx` and their tests (the stock screen the native app runs)
- Modify: `crates/perch-native/src/workspace.rs` (peek, near `shown_sidebar`)
- Modify, only if step 1 finds a gap: `crates/perch-native/mods/react-runtime/host.js` source and `crates/perch-native/src/mods/react_host.rs`

## Tasks & Steps
1. Check first that a click in a native stock screen carries `metaKey`, `ctrlKey` and `shiftKey` (today only key events are
   shown to pass them in `host.js`). If not, pass them for pointer events the same way, with a test in `tests/`.
2. Search sessions row under New session: magnifier, "Search sessions", the Navigator's key on hover; runs
   `runCommand("app.palette")`. If the Navigator takes a starting filter, open it on sessions.
3. Multi-select: ⌘-click toggles a session row; ⇧-click selects the run from the anchor in listed order; a plain click or
   Esc clears. Selected rows get a soft accent wash. A pure `selectRows(state, id, mods, order)` helper holds the rules,
   with tests. Selection is this screen's transient state and drops ids that leave the list.
4. While two or more rows are selected, a small bar at the sidebar's foot shows "N selected", Close and Clear. A right-click
   on a selected row offers "Close N sessions". Close asks once with `ConfirmDialog` (naming how many run agents) and then
   runs `session.close` for each id; a failure is reported per session and the others still close.
5. Peek in `workspace.rs`: with the sidebar hidden (⌘B), resting the pointer 80 ms within 6 px of the window's start edge
   slides the sidebar over the content (0.18 s in, 0.13 s out); leaving it, Esc or a choice closes it; under Reduce Motion
   it fades. It never takes keyboard focus, never moves the content, and runs no script render per pointer move.

## Verification
- `npm test -- sidebar`: selection rules (toggle, range both ways, clear, ids leaving the list).
- `cargo test -p perch-native --lib` and `--test mods_responsive`; a native peek test that counts zero script renders during the pointer rest.
- A real two-session close in an isolated core (`PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR`, `PERCH_SETTINGS`, `HOME` isolated), plain shells, no agent turns.
