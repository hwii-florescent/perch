---
phase: 7
title: "Docs and decisions"
status: pending
priority: P2
effort: "4h"
dependencies: [each phase]
---

# Phase 7: Docs and decisions

The docs say what was built and decided, each phase updating its own part in the same commit as its code, and this
phase reconciling them at the end.

## Files to touch

- `docs/DECISIONS.md`: one entry with the owner's answers to D1 to D4 and the unresolved questions, under the
  2026-11-30 entry "Agents use the browser and the desktop".
- `docs/ARCHITECTURE.md`: the computer-use contract (the helper and its identity, consent, refusals, labels, the
  indicator, idle exit), next to the browser agent contract and in "Agent observations and attention".
- `docs/ORCA-PARITY.md`: a computer-use row.
- `docs/ROADMAP.md`: a computer-use section with what shipped and what is left (emulators, D3 if deferred).
- `docs/TESTING.md`: `PERCH_AX_PROBE=1`, the owner's yes before each probe, the fixture app, and the idle check.
- `docs/NATIVE.md`: the helper inside the installed app and the indicator panel.
- `crates/perchd/src/guide.rs`: the `computer` topic matches the shipped verbs and errors.

## Steps

1. After each phase, update the owning doc in the same commit as the code.
2. At the end, read every changed doc against the code and the tests, and fix claims that drifted.
3. List what was not verified (apps outside the spike's matrix, macOS versions not tested, a real phone) in each doc
   that makes a claim.

## Validation

- Every link in the changed docs resolves (a link check over `docs/`).
- `cargo test -p perchd` passes, including the guide text tests.

## Risks

- Docs drifting from code across seven phases; each phase owns its doc change.
