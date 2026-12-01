---
phase: 4
title: "Files explorer chrome"
status: completed
priority: P3
effort: "2h"
dependencies: []
---

# Phase 4: Files explorer chrome

## Goal
In the native app, the Files explorer's header and search field match the review rail from phase 1, so the two panels read as one family.

## Files to Create / Modify
- Modify: `packages/web/src/stock-ui/files/files.tsx`
- Re-exported: `crates/perch-native/mods/files/`

## Tasks & Steps
1. Search field (`workspace-files-search`): borderless with the same magnifier glyph and placeholder style as the review's filter.
2. Explorer header: the same height and title treatment as the rail header; keep the Git state label (`explorer-git-state`) and its role.
3. Keep 22 px rows, 13 px text and 8 px indent (2026-10-25), the tree window and every test id.

## Verification
- `npm test -- files explorerNav`; `npm run build`; the native Files capture (`SHOT=<dir>`) shows the new header.
