---
phase: 4
title: "Entry points"
status: completed
priority: P2
effort: "3h"
dependencies: [3]
---

# Phase 4: Entry points

## Goal
The popup opens from the app menu (top left, under Settings…) on both desktop clients, and from Settings > General on every client.

## Files to Create / Modify
- `crates/perch-native/src/main.rs`: add `OpenStorage` to `actions!` and `MenuItem::action("Storage…", OpenStorage)` after "Settings…".
  It runs the command `global.storage`.
- `crates/perch-native/src/keymap.rs`: register `global.storage` ("Open Storage", no default key).
- `crates/perch-native/src/workspace.rs`: `global.storage` opens the `storage` screen as a dialog, the way the memory dialog opens.
- `crates/perch-desktop/src/menu.rs`: a custom "Storage…" item under About. It emits an event, and the web calls `setStorageOpen(true)`.
- `packages/web/src/stock-ui/settings-general/main.tsx`: a `SettingRow` "Storage" ("Find build output and caches you can
  delete") with an "Open…" button. Mobile: hidden. The phone can't clean the computer in v1.

## Tasks & Steps
1. Add the menu items and the command. Check that "Settings…" and Cmd+, still work.
2. Add the General row.
3. Native test: the command opens the dialog headless (`PERCH_NATIVE_TEST=1`, `SHOT=<dir>`). No focus taken.

## Verification
- `cargo test -p perch-native --lib keymap`
- `cargo test -p perch-native --test <dialog harness>`
- `npm test -- settings-general`
