---
phase: 8
title: "Verify, document and install"
status: completed
priority: P2
effort: "3h"
dependencies: [1, 2, 3, 4, 5, 6, 7]
---

# Phase 8: Verify, document and install

## Goal
The native app's checks pass, docs say what changed, and the installed native app runs the result. The Tauri/web client
is not built or verified.

## Files to Create / Modify
- Modify: `docs/MOD-SDK.md` (the new optional `DiffView` callbacks)
- Modify: `docs/NATIVE.md` (the peek's behaviour contract)
- Modify: `e2e/native-parity/accepted-failures.json` (native-only differences, each with the reason "native app only, 2026-11-30")

## Tasks & Steps
1. Run the checks below and fix regressions instead of weakening tests.
2. Run the parity gate; every state that now differs from the web reference because of native-only work goes into
   `accepted-failures.json` with its reason. Any other failure is a regression to fix.
3. Confirm the DECISIONS entry from phase 1 matches what shipped.
4. After the lead has reviewed the commits and the checks are green, rebuild and relaunch `/Applications/perch.app` as
   `docs/NATIVE.md#the-installed-app` says, and say so in the report. Do not build or reinstall the Tauri app. Do not push.

## Verification
```sh
export ZIG=/opt/homebrew/opt/zig@0.16/bin/zig
npm run build                                   # re-exports the stock screens into crates/perch-native/mods
npm test -- review sidebar files explorerNav    # the stock screens' own logic
cargo test -p perch-native
cargo fmt --check
cargo clippy -p perch-native --all-targets      # no new warnings
node e2e/native-parity/compare.mjs
scripts/measure-native-memory.sh
```
