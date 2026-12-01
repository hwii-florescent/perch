---
phase: 5
title: "Sidebar design"
status: completed
priority: P2
effort: "5h"
dependencies: []
---

# Phase 5: Sidebar design

## Goal
The native app's sidebar takes the source's row and header design while keeping Perch's tree and its state words.

## Files to Create / Modify
- Modify: `packages/web/src/stock-ui/sidebar/parts.tsx` (row and heading tokens, `SectionHeading`, `StateBadge`)
- Modify: `packages/web/src/stock-ui/sidebar/overview.tsx`, `content.tsx`
- Modify: `packages/web/src/stock-ui/sidebar/parts.test.tsx`, `content.test.tsx`
- Re-exported: `crates/perch-native/mods/sidebar/`

## Tasks & Steps
1. Rows: 28 px on desktop for project, workspace and session rows (phones keep 36/44 px); 8 px side padding, 8 px gap,
   6 px radius; titles in the faint text colour at rest and full text colour when active or hovered; filled only when active
   or hovered (2026-11-16 stays).
2. State words keep their colours and text. On hover or keyboard focus the "…" button takes the word's place in the same
   end slot instead of adding its own width; an active row keeps "…" shown and hides the word. The fold chevron and elbow
   connector stay.
3. Section headers: PROJECTS and QUICKCHAT become Whisper headers: sentence case, faint, no box or rule, aligned with the
   rows' icons, the disclosure triangle in the gutter before the label shown on hover or while folded; a folded header
   shows its count and most urgent state where a row's word sits. Their buttons (organize, Add, new chat) show on hover or
   focus. By status's section headings keep their coloured dots (2026-11-08).
4. New session row: 28 px action row; ⇧⌘T shows only on hover or keyboard focus, and the label shortens for it.
5. Accessibility: every control that appears on hover is also reachable by keyboard and shown on focus; contrast of faint
   titles meets the theme's muted-text contrast in light and dark.

## Verification
- `npm test -- sidebar`; `npm run build`; the native `sidebar.*` captures (by-project, by-status, family, needs-you,
  offline-host, folded-rollup; light and dark) with `SHOT=<dir>`, looked at.
- `cargo test -p perch-native --test mods_responsive` (hover stays script-free).
