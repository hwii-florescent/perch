---
phase: 3
title: "Ledger fixes in batches"
status: pending
owner: sonnet sub-sessions, one batch each
depends_on: [1]
---

# Phase 3: ledger fixes in batches

## Method

- Take batches from the ledger's proposed order. One batch = one shared cause or one screen,
  small enough to review in one sitting.
- At most three batches run at once, and only when their files do not overlap (check the ledger's
  owner files and phase 2/4 ownership first).
- Each item: root cause, one fix at the shared place, one regression test, a commit per batch.
  Update the ledger row to `fixed <commit>` or `deferred: <reason>`.
- A fix that needs a product decision (layout change, removed control, new shortcut) stops and is
  listed for the owner instead of guessed.

## Done when

Every blocker and visible item is fixed or deferred with a reason the owner accepted; polish items
are fixed or listed for after release.
