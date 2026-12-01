---
phase: 5
title: "Checks, docs and decisions"
status: completed
priority: P2
effort: "3h"
dependencies: [1, 2, 3, 4]
---

# Phase 5: Checks, docs and decisions

## Goal
Prove the acceptance list on this Mac and record the UX and the contract.

## Files to Create / Modify
- `docs/DECISIONS.md`: the owner-approved Storage popup (entry points, categories, delete not Trash, person-only).
- `docs/ARCHITECTURE.md`: one short entry. `storage.rs` owns the rules and recheck; the client sends ids only.
- `docs/ROADMAP.md`: mark built, and list what is left (remote hosts, the test temp-folder leak).

## Tasks & Steps
1. Run the checks in the Verification list below.
2. Live probe with an isolated `PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR` and `PERCH_SETTINGS` (docs/TESTING.md).
   Scan the real home folder read-only and compare totals with `du -sk`. Then delete one throwaway `target/` made for the test.
   Never clean the owner's real items during the probe.
3. Native parity: the capture tests, then `node e2e/native-parity/compare.mjs`.
4. After the lead's review, rebuild and relaunch `/Applications/perch.app` (docs/NATIVE.md), and say so in the report.

## Verification
- `cargo test -p perch-core`
- `cargo test -p perch-native`
- `npm run build && npm test`
- `cargo fmt --check`
- `cargo clippy --workspace --all-targets` (no new warnings)

## Result (2026-11-30)
- `cargo test -p perch-core`: 969 passed. `npm run build && npm test`: 1484 passed. `check:stock-ui` and the
  mods-runtime `--check` pass. `cargo fmt --check` and `cargo clippy`: nothing new (the leftovers are in files this
  branch does not touch).
- `cargo test -p perch-native`: storage passes in `mods_chrome_screens_window`; that test then fails at its later
  worktree step, which fails the same way on the base commit. `drawer_scroll_window` is flaky with either runtime.
- Parity: storage 12 of 12 states pass. The full compare also fails sidebar, tabs, terminal-search, files and review
  states this branch does not touch; render-budget interrupts under a load average of 80-180 made a clean base run
  impossible.
- Live probe: a read-only scan of the real home (sizes within 1.5% of `du`), then an isolated core (HOME, PERCH_DB,
  PERCH_HOSTS, PERCHD_DIR, PERCH_SETTINGS) found a throwaway `target/` (1,032,192 bytes, as `du -sk`), cleaned it by
  id, freed exactly that, dropped it without a rescan and kept the project.
- Daemon history is offered only for sessions the core no longer lists, removed through perchd's own `Remove`.
- Not done here: rebuilding `/Applications/perch.app` waits for the lead's review.
