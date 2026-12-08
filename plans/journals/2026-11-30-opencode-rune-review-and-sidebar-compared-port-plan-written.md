---
title: OpenCode (Rune) review and sidebar compared; port plan written
date: 2026-11-30
summary: "Compared Rune changes view and sidebar with Perch; owner chose one-scroll diff with arrows, left rail, 28px rows; 8-phase plan"
---

# OpenCode (Rune) review and sidebar compared; port plan written

## What happened
Compared OpenCode (Rune) (anomalyco/opencode-rune @ 6ec2a99, MIT; Rust on Rune with Luau plugins) against Perch's
stock review, Files and sidebar screens. No code transplants: Perch's screens are React stock screens run on the web and
the native QuickJS runtime, so "copy" means layout, measurements, interaction and small pure rules.

Perch already beats the source on compare targets, staging/commit, comments and Git letters. The source is ahead on
the diff's presentation: split on the web (Perch's web DiffView is unified only), "N unmodified lines" gaps, word
emphasis, syntax colour, file arrows, and clear empty/no-Git/failed states.

## Decision
Owner answers (2026-11-30): keep the one-scroll diff and add ← → file arrows; move the rail to the left; take the
source's 28 px rows and Whisper headers while keeping the "Needs you"/"Done" words; add hover peek, multi-select with
bulk close and a Search sessions row. Tab groups, Customize, Recent and named sections are out.

## Next steps
Plan: plans/261130-0140-opencode-rune-changes-sidebar-port/plan.md (8 phases, ~41h). Open: whether to drop the
±0/±8 context options, and whether syntax colour (phase 7) may differ between web and native in the parity gate.
Native click modifiers in stock screens are unproven; phase 6 checks them first.
