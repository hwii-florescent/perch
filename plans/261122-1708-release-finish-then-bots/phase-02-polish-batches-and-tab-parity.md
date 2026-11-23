---
phase: 2
title: "Polish batches, open ledger rows and the tab strip parity"
status: pending
priority: P1
effort: "1.5-2d (sub-sessions) + review"
dependencies: [1]
---

# Phase 2: Polish batches, open ledger rows and the tab strip parity

Contract: [release plan phase 3](../261121-1519-macos-release-readiness/phase-03-ledger-fixes.md). Each item gets a
proven root cause, one fix at the shared place, one regression test, and its ledger row updated to `fixed <commit>`
or `deferred: <reason>`.

## Goal

No open ledger row and no unaccepted parity failure stands between HEAD and the release build.

## Scout pass first (deep mode)

Before spawning, re-read each row against HEAD: several screens changed since the audit (`56a0fe69`), so a row may
already be fixed or moved. Check `git status` for files other sessions are editing and keep batches off them.

## Open rows at 32b25478

| Batch | Rows | Owner files (expected) | Test | Notes |
|---|---|---|---|---|
| A sidebar | P6 (QUICKCHAT header 6 px right of PROJECTS), P9b (light theme Quickchat glyph is a filled square) | `packages/web/src/stock-ui/sidebar/` | jsdom of the header padding; parity `sidebar` light | P7 already fixed (77e23f96) |
| B editor | P1 (Ask agent… 6 px high, path label cut), P2 (wide lines clipped with no cue) | `stock-ui/files/files.tsx:647`; `crates/perch-native/src/editor/` | window test at 300 px drawer | P2 may need a product call (scrollbar vs fade); stop and ask if so |
| C review | P3 (natural sort), P4 (icon-only buttons, whitespace glyph) | `stock-ui/review/review.tsx` | jsdom of the rail order | P4's glyph change is visible UX: check DECISIONS first |
| D small screens | P5 (launcher hover vs selection both filled), P9a (Back to app centred), P10 (⌘P and ⌘K both "Open Navigator") | `stock-ui/launcher/`, `stock-ui/settings*`, `stock-ui/keybind-help/` | jsdom each | P10 is wording only; P9a's "Back to app" text was not found by grep at HEAD [UNVERIFIED], scout it |
| E tab strip | parity `tabs/overflow` dark and light (strip 46.5 px native vs 44 px web, fails at HEAD) | `stock-ui/tabs/main.tsx`, the kit `edge_fades` patch | `tab_strip_overflow_window`, parity gate | root cause first: chevron or fade box taller than the strip? |
| F confirm | V12 (stale worktree row in the owner's sidebar), V13 (split from a Quickchat session never happened) | `src/sidebar/navigation.rs`, `src/workspace.rs` | a window test that splits a Quickchat terminal | confirm without focus (offscreen or test mode); fix only if reproduced |

**Not to change without the owner:**

- **P8** (the stack's open count "−" next to "×"): `deferred: approved design` (owner kept it 2026-11-22; DECISIONS
  2026-11-18 "One order"). <!-- Updated: Validation Session 1 - P8 kept -->
- **V14** (`perch mod status|shot|dom` against the native window): the CLI now says why it gets no answer; answering
  natively is a feature. Propose `deferred: after release` for the owner to accept.

## Execution

1. Spawn at most 4 at once (this run's limit, `perch guide`), Sonnet high, `--quiet-after 30`. Batches A to E touch
   disjoint files; F is Opus medium because it may cross the workspace and core listing.
2. Each task text names: rows, files it may edit, files it must not touch (others' working-tree files), the test to
   add, the ledger row edit, `perch report` at the end, never push.
3. Review each report: read commits, run the batch's tests and `cargo test -p perch-native --lib`, `npm test` on the
   clean worktree; then the full parity gate once per wave:
   `cargo test -p perch-native --test mods_chrome_capture`, `(cd e2e && npm run parity:web)`,
   `node e2e/native-parity/compare.mjs --web-dir e2e/artifacts-native-parity/web --native-dir e2e/artifacts-native-parity/native`.
4. Stop each sub-session after review; reinstall once per wave (phase 1 procedure).

## Success criteria

- Every row above is `fixed <commit>` with a test or `deferred: <reason>` the owner accepted.
- The parity gate exits 0 with `accepted-failures.json` unchanged or shorter.
- No new clippy warnings; the installed app runs the last reviewed commit.

## Risks

- Parity fixes in shared stock screens shift other states. Mitigation: full gate per wave, not per batch only.
- A batch drifts into a layout change. Mitigation: task text says stop and report for a product decision.
