---
phase: 3
title: "Diff body: gaps and word emphasis"
status: completed
priority: P2
effort: "5h"
dependencies: [2]
---

# Phase 3: Diff body: gaps and word emphasis

## Goal
The native diff draws "N unmodified lines" gap rows and emphasises the changed part of paired lines, in unified and split.

## Files to Create / Modify
- Modify: `crates/perch-native/src/diff/rows.rs` (gap and emphasis rows, with tests)
- Modify: `crates/perch-native/src/diff/element.rs` (drawing, press on a gap)
- Modify: `packages/web/src/stock-ui/review/review.tsx` (handles the gap press) and `perch-sdk.d.ts` (optional `onShowAllLines`)

## Tasks & Steps
1. Gap rows: from each hunk's `oldStart`/`newStart` and the previous hunk's end, add "N unmodified lines" rows with the
   expand glyph before the first hunk and between hunks (after the last only when the file's length is known). A press
   raises an event; the screen switches to Show all lines. Mark it `ponytail:` (ceiling: expands every file, not one gap;
   upgrade: per-file context in the Git store). With Show all lines and a gap over 1,000 lines, the gap row stays.
2. Word emphasis on paired deletion/addition lines (split pairs, and in unified a deletion run followed by an addition run
   of equal length): the common prefix and suffix stay plain, the middle is tinted stronger (red or green at about 25%).
   Mark it `ponytail:` (ceiling: several separate edits in one line read as one span; upgrade: a token diff).
3. Keep row virtualization: gap and emphasis data are computed in `rows::build` once per diff revision, never per paint.

## Verification
- `cargo test -p perch-native --lib diff`: gaps (first, middle, adjacent hunks, none before a hunk at line 1), emphasis
  (single edit, insert-only, delete-only, identical lines, multibyte characters).
- The review capture harness in unified and split; `scripts/measure-native-memory.sh` stays within the 5,000-line review budget (+80 MB).
