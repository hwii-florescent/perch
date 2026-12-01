---
phase: 1
title: "Review rail, header and states"
status: completed
priority: P2
effort: "4h"
dependencies: []
---

# Phase 1: Review rail, header and states

## Goal
In the native app, the review's changed-files rail sits on the left with the source's header, filter and empty/no-Git/failed states.

## Files to Create / Modify
- Modify: `docs/DECISIONS.md` (new entry first)
- Modify: `packages/web/src/stock-ui/review/review.tsx`
- Modify: `packages/web/src/stock-ui/review/review.test.ts`
- Modify: the native drawer's Git tab label (find where `"Git"` is drawn in `crates/perch-native/src`)
- Re-exported: `crates/perch-native/mods/review/` (by `npm run build`)

## Tasks & Steps
1. Add a DECISIONS entry "2026-11-30 — Review and sidebar after OpenCode (Rune) (owner)" with the four answers in `plan.md`.
   Say what it amends: 2026-11-18 (gains file arrows; one scroll stays), 2026-11-08 (28 px rows, Whisper headers),
   2026-11-15/16 ("…" takes the state word's place). Say that this work is for the native app only and the Tauri/web
   client is not built or verified for it.
2. Move the wide rail before the diff (`{!narrow && rail}` goes first) and change its border to the end side. Narrow layout is unchanged.
3. Pin the rail toggle (`git-rail-toggle`) at the review's top-left. When the rail is shut the toggle stays there and the
   toolbar starts past it (source: 46 px inset).
4. Cap the rail width at `min(272, 60% of the review's width)`, never under 200 px. The review already measures its own width for `narrow`; reuse that.
5. Rail header: the Compare select restyled as a title-style picker (label + chevron, no box) and `+N −M` from the summed
   `lineCounts`, green and red, 11 px, tabular figures. Keep "N changed paths" and the All checkbox on the line under it.
6. Filter: borderless field with a magnifier glyph; Enter selects and reveals the first file in tree order that matches
   (case-insensitive substring), as the source's `filter.Submitted` does.
7. States in `EmptyDiffState`: no changes (review icon, "No file changes yet", "Project changes will appear here"); not a Git
   repository (its own copy); a failed read keeps the last diff shown when there is one and otherwise shows what failed and a
   Retry button that runs `actions.refreshStatus()`.
8. Native tab label: "Git" gains the changed-path count once there are changes ("Git 4"), from the window's Git store.

## Verification
- `npm test -- review`: new cases for first-match-on-Enter and the totals sum.
- `npm run build` (re-exports the screen), then the native review capture harness with `SHOT=<dir>`; look at the PNGs.
- Test ids `git-diff`, `git-rail-toggle`, `git-status`, `git-toolbar` still present.
