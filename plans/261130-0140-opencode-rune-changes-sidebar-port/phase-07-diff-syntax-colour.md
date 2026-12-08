---
phase: 7
title: "Syntax colour in the diff"
status: completed
priority: P3
effort: "4h"
dependencies: [3]
---

# Phase 7: Syntax colour in the diff

## Goal
Native diff lines are syntax-coloured under the line tint and the word emphasis, within the memory budget.

## Files to Create / Modify
- Modify: `crates/perch-native/src/diff/element.rs` (and `rows.rs` if spans are cached there)
- Reuse: `crates/perch-native/src/editor/highlight.rs` (syntect setup and theme mapping); no new dependency

## Tasks & Steps
1. Pick the syntax from the file's path as the editor does. Highlight each file's lines on a background thread, drawing them
   plain until ready, and cache the spans per diff revision so painting and scrolling do no highlighting.
2. Highlight the old and new sides separately (a deletion is coloured from the old text, an addition from the new), since a
   line's colour depends on the lines before it.
3. Take colours from the theme's existing editor tokens so light and dark follow the theme.

## Verification
- `cargo test -p perch-native --lib diff`: spans for a small Rust and TS file; a deletion and an addition coloured from their own side.
- `scripts/measure-native-memory.sh` within +80 MB for the 5,000-line review; the review capture shows colour in light and dark.
