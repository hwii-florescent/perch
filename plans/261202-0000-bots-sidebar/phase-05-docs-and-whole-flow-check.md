---
phase: 5
title: "Docs and whole-flow check"
status: pending
priority: P2
effort: "0.5-1d"
dependencies: [4]
---

# Phase 5: Docs and whole-flow check

## Goal

The decisions are recorded as the owner made them, and the whole flow is seen working in the native app.

## Files to modify

- `docs/DECISIONS.md`: one dated entry with the owner's answers, and an "Amended" line at each entry it changes: 2026-11-30
  (close guard), 2026-11-26 (one row per bot, the deferred row), 2026-11-20 (exit), 2026-11-18 (placement and one order).
- `docs/ARCHITECTURE.md`: "Only Start in Settings > Bots…", "Closing a lead stops its bot", the Sidebar paragraph, and the
  derived attention event.
- `docs/NATIVE.md` if it describes closing a tab; `docs/ROADMAP.md` if it lists this work.

## Steps

1. Write only what was decided. If the owner answered no to a recommendation, its part must be out of the code too.
2. Walk acceptance 1 to 5 of [plan.md](./plan.md) on an isolated native build: `PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR` and
   `PERCH_SETTINGS` in a temporary folder, never the installed app's daemon. Use a bot on `claude-haiku-4-5` with Chat in
   Perch and a schedule, so no outside account is needed. Make the failed and held replies by the engine's local mocks
   (`server/bot_engine/tests`), not a live service. Ask the owner before a window takes focus.
3. Take before and after pictures of the sidebar for the owner.
4. Stop every process started for the check.

## Verification

- `cargo test -p perch-core`, `cargo test -p perch-native`, `npm run build`, `npm test`, `cargo fmt --check`,
  `cargo clippy --workspace --all-targets` with no new warnings.
- The pictures, and a line per acceptance point that says what was seen.

## Risk and rollback

Docs only. Revert with the phase they describe.
