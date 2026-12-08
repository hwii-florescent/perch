---
phase: 9
title: "Docs and decisions"
status: pending
priority: P2
effort: "4h"
dependencies: [each phase, 10A to 10D included]
---

# Phase 9: Docs and decisions

The docs say what was built and decided, each phase updating its own part, and this phase reconciling them at the end.

## Files to touch

- `docs/DECISIONS.md`: one entry for the owner's 2026-11-30 direction and the answers to D1 to D7.
- `docs/ARCHITECTURE.md`: the browser agent contract (registry, routing, consent, labels, redaction, the isolated
  world), next to "Active web content must stay outside privileged app DOM".
- `docs/CONTEXT-BRIDGE.md`: the browser source and the providers with direct send.
- `docs/ORCA-PARITY.md`: the Browser row and the "Not parity tasks" sentence.
- `docs/ROADMAP.md`: a browser section; the "Not the goal" line keeps computer use and drops design mode (D1).
- `docs/BROWSER-INTEGRATION.md`: which slices moved here (D7).
- `docs/TESTING.md`: the new probes and their environment variables.
- `crates/perchd/src/guide.rs`: the `browser` topic matches the shipped verbs.

## Steps

1. After each phase, update the owning doc in the same commit as the code (documentation rule: docs follow behaviour).
2. At the end, read every changed doc against the code and the tests, and fix claims that drifted.
3. List what was not verified (real windows, a real phone, a real remote host) in each doc that makes a claim.

## Validation

- Every link in the changed docs resolves (a link check over `docs/`).
- `cargo test -p perchd` passes, including the guide text tests.

## Risks

- Docs drifting from code across nine phases; each phase owns its doc change.
