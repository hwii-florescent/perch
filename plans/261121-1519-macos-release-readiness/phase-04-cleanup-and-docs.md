---
phase: 4
title: "Cleanup scan and docs truth"
status: pending
owner: opus sub-session
---

# Phase 4: cleanup scan and docs truth

## 4a. Scan (report first, then delete)

Produce `plans/261121-1519-macos-release-readiness/cleanup-report.md` listing, with evidence:

- Dead code: unused exports and modules (`npx ts-prune` or `knip` if already installed, otherwise
  grep), `#[allow(dead_code)]`, Rust items with no callers, stock screens or mods nobody loads.
- Tauri-only paths now unused because the native app is the macOS product. Do not remove the Tauri
  app itself; list what only it uses and ask the owner before deleting.
- Duplicated logic between `packages/web` and `crates/perch-native` that should live in core.
- Stale branches and tags (`backup/*`, `way1-*`) and the untracked `plans/` clutter: list, do not delete.
- Features half-built per `docs/ROADMAP.md` that the release would expose (finish, hide or document).

Then delete only what is clearly dead, in small commits, with the checks green after each.

## 4b. Docs truth

- `docs/ROADMAP.md` § "Native desktop client (GPUI)": it still says no person has used it, it is
  not packaged and files, Git, browser and settings are Tauri-only. Rewrite from what the installed
  app does today (`scripts/reinstall-desktop-native.sh`, `crates/perch-native/src/{files,git,diff,editor,browser}`).
- `docs/NATIVE.md`, `docs/ORCA-PARITY.md` (Orca now has a chat mode, a coordinator, bots and
  automations; refresh the table, keep "not parity tasks"), `docs/PRODUCT-STRATEGY.md` §3 with the
  2026-11 competitor table from the research report.
- Record in `docs/DECISIONS.md`: native GPUI is the macOS product; hosted relay is wanted but
  unfunded, user-deployed relays meanwhile; bots are a later feature.

## Done when

The cleanup report is written, clear dead code is removed with checks green, and every listed doc
matches the code. Coordinate with phase 2: do not touch `stock-ui/review`, `stock-ui/select` or
`components/ui/select*` until it lands.
