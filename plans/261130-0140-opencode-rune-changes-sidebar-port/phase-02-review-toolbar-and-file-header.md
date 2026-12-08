---
phase: 2
title: "Review toolbar and file header"
status: completed
priority: P2
effort: "4h"
dependencies: [1]
---

# Phase 2: Review toolbar and file header

## Goal
In the native app: file arrows with a position, segmented layout and unchanged-line controls, and the source's file header.

## Files to Create / Modify
- Modify: `packages/web/src/stock-ui/review/review.tsx`, `review.test.ts` (the stock screen the native app runs)
- Modify: `crates/perch-native/src/diff/element.rs` (file header, Open file event)
- Modify: `packages/web/src/perch-sdk.d.ts` and `docs/MOD-SDK.md` for the new optional `DiffViewProps` callback (`onOpenFile`)

## Tasks & Steps
1. A pure helper `stepFile(order, active, by)` returning the next path in tree order, wrapping at both ends, plus the 1-based
   position. ← → buttons (36 × 28, 16 px arrows, faint and inert without files) call it and set `reveal` so the one-scroll
   diff scrolls to that file; tooltips "Previous file ←" / "Next file →". With the rail shut, the toolbar's start shows
   the picker, totals and "i/n".
2. Replace the layout Select with a segmented control of two icons (Unified, Split), kept per workspace as now.
3. Replace the context Select with a segmented control: Hide unchanged lines (context 3) and Show all lines (context 1000,
   the core's cap), and remove the ±0/±3/±8 select (owner, 2026-11-30). Keep the choice in `useResourceState` under the
   existing `contextLines` key so a reload keeps it; a saved 0 or 8 reads as Hide unchanged lines.
4. Toolbar order, as the source: start (picker, totals, position when shut, arrows), spacer, then the lines control and the
   layout control, 12 px apart. Keep the untracked, wrap and whitespace toggles and the viewed count before them.
5. File header in `element.rs`: status letter coloured as `GitMarker` does, the file icon, the name in medium weight and the
   folder dimmed after it, `+N −M` at the end, and an Open file button (none for a deleted file). Keep the fold triangle and
   the Viewed box.
6. Open file: the element raises an event, the screen's `onOpenFile(path)` runs `runCommand("workspace.files", …)`; confirm the
   arguments it takes in `packages/web/src/modCommands.ts` first.

## Verification
- `npm test -- review`: `stepFile` wraps both ways, a single file stays put, no files returns nothing.
- `cargo test -p perch-native --lib diff` and the review capture harness (`SHOT=<dir>`).
- Script render cost of the review under 50 ms on the 5,000-line fixture (`tests/screen_engine_measure.rs`).
