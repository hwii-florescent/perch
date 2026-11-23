---
title: Lead takeover plan; focus moves to bots
date: 2026-11-22
summary: Deep plan for the remaining macOS release work; owner deferred signing and VM and moved focus to bots
---

# Lead takeover plan; focus moves to bots

Deep plan for the remaining macOS release work; owner deferred signing and VM and moved focus to bots

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.

## What happened
Took over as Perch lead from plans/handoffs/perch-lead-release-then-bots-20261122-1205.md and wrote a deep-mode plan:
plans/261122-1708-release-finish-then-bots/ (6 phases: land in-flight chat work, polish batches and tabs/overflow
parity, cloud VM test, signed native DMG/README/notes, iOS branch review, bots brainstorm).

Scouting found: the only signing identity is Apple Development (no Developer ID, so no notarization yet);
.github/workflows/release.yml:52 still builds the Tauri app for macOS; the scroll-jump sub-session aa0ee13a belongs
to the previous lead's run and cannot be read by this one; ledger P8 would reverse an approved design.

## Decision
Owner, 2026-11-22: another session reviews aa0ee13a's work; signing waits until the Apple Developer Program is paid;
the cloud VM test is skipped for now; P8 is kept. Focus moves to bots in a separate worktree.

## Next steps
Bots brainstorm with the owner in /Users/hwiii/.perch/worktrees/perch/bots (branch nm/bots from 32b25478), then a
DECISIONS entry and a bots plan. No bot code before approval.
